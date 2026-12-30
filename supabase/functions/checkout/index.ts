// Zakup na stronie: wycena z kodem rabatowym (quote), zamówienie + przekierowanie do Przelewy24 (create), stan zamówienia (status).
// Publiczna (bez JWT). Ceny liczy serwer z opublikowanej wersji strony; kwota z przeglądarki służy tylko do porównania.
import { cors, json, service } from '../_shared/auth.ts'
import { planItems, type Item } from '../_shared/issue.ts'
import { p24cfg, p24lookup, p24register } from '../_shared/p24.ts'
import { grosze, settle } from '../_shared/pay.ts'
import { SITE_URL, loadSale, type PromoCode, type Site } from '../_shared/site.ts'

const HOLD_MIN = 25 // tyle ma kupujący na płatność
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
class Bad extends Error {
  constructor(public code: string, public info: Record<string, unknown> = {}) {
    super(code)
  }
}
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

function readItems(site: Site, raw: unknown): Item[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 20) throw new Bad('bad_cart')
  const d = today()
  const items = raw.map((x): Item => {
    const type = String(x?.type ?? '')
    const qty = Number(x?.qty)
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new Bad('bad_cart')
    if (type.startsWith('mc-')) {
      const m = site.masterclasses.find((y) => `mc-${y.id}` === type)
      if (!m || !(m.price > 0) || !(m.seats > 0)) throw new Bad('not_on_sale', { ref: type })
      return { type, qty }
    }
    const t = site.tickets.find((y) => y.id === type)
    if (!t || t.active === false || !(t.price > 0) || (t.saleFrom && d < t.saleFrom) || (t.saleTo && d > t.saleTo)) throw new Bad('not_on_sale', { ref: type })
    if (Number(t.days) !== 2 && !site.ticketDays.some((y) => y.id === x.day)) throw new Bad('bad_cart')
    return { type, qty, day: x.day, catering: Boolean(x.catering) }
  })
  if (items.reduce((s, x) => s + x.qty, 0) > 40) throw new Bad('bad_cart')
  return items
}

async function promo(db: ReturnType<typeof service>, site: Site, raw: unknown, total: number) {
  const code = str(raw, 40).toUpperCase()
  if (!code) return { code: null, discount: 0, limit: 0 }
  const { data } = await db.from('content').select('data').eq('scope', site.editionId ?? '').eq('key', 'promoCodes').maybeSingle()
  const p = ((data?.data ?? []) as PromoCode[]).find((x) => x.code?.trim().toUpperCase() === code)
  const d = today()
  if (!p || p.active === false || !(p.value > 0) || (p.from && d < p.from) || (p.to && d > p.to)) throw new Bad('promo_invalid')
  if (p.limit) {
    const { data: used } = await db.rpc('promo_used', { p_code: code })
    if (Number(used) >= p.limit) throw new Bad('promo_used')
  }
  const off = p.kind === 'percent' ? (total * Math.min(p.value, 100)) / 100 : Math.min(p.value, total)
  return { code, discount: Math.round(off * 100) / 100, limit: p.limit ?? 0 }
}

async function ipHash(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${Deno.env.get('HOOK_SECRET')}:${ip}`))
  return Array.from(new Uint8Array(h).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function create(req: Request, b: any) {
  const db = service()
  const cfg = p24cfg()
  // tryb testowy tylko dla osób z kluczem: inaczej każdy dostałby ważny bilet za testowe pieniądze
  const testKey = Deno.env.get('P24_TEST_KEY')
  const tester = cfg.sandbox && Boolean(testKey) && b.test === testKey
  const { data: st } = await db.from('app_settings').select('value').eq('key', 'payments').maybeSingle()
  if (!cfg.ready || (cfg.sandbox ? !tester : st?.value?.enabled !== true)) throw new Bad('closed')

  const l = b.locale === 'en' ? 'en' : 'pl'
  const buyer = { name: str(b.buyer?.name, 160), email: str(b.buyer?.email, 200).toLowerCase(), phone: str(b.buyer?.phone, 40), company: str(b.buyer?.company, 200), nip: str(b.buyer?.nip, 20).replace(/[^0-9A-Za-z]/g, '') }
  if (buyer.name.length < 3) throw new Bad('bad_name')
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(buyer.email) || buyer.email.length > 50) throw new Bad('bad_email')
  if (b.terms !== true) throw new Bad('no_terms')

  const site = await loadSale(db)
  const items = readItems(site, b.items)
  const plan = planItems(site, items, l)
  const pr = await promo(db, site, b.promo, plan.total)
  const total = Math.round((plan.total - pr.discount) * 100) / 100
  if (Math.abs(total - Number(b.expect)) > 0.001) throw new Bad('price_changed')
  if (total < 1) throw new Bad('promo_invalid') // darmowe wejściówki wystawia panel

  const caps: Record<string, number> = {}
  for (const t of site.tickets) if (Number(t.limit) > 0) caps[t.id] = Number(t.limit)
  for (const m of site.masterclasses) caps[`mc-${m.id}`] = Math.min(m.left, m.seats)

  const key = crypto.randomUUID()
  const session = `bh-${crypto.randomUUID()}`
  const lines = pr.discount ? [...plan.lines, { label: `${l === 'pl' ? 'Rabat' : 'Discount'} ${pr.code}`, qty: 1, sum: -pr.discount }] : plan.lines
  const { data: o, error } = await db.rpc('order_reserve', {
    p: {
      edition_id: site.editionId, buyer_name: buyer.name, buyer_email: buyer.email, buyer_phone: buyer.phone || null, company: buyer.company || null, nip: buyer.nip || null,
      total, discount: pr.discount, promo_code: pr.code, items: lines, cart: items.map((x) => ({ ref: x.type, qty: x.qty })), plan: plan.rows, locale: l, session_id: session, access_key: key,
      sandbox: cfg.sandbox, expires_at: new Date(Date.now() + (HOLD_MIN + 10) * 60000).toISOString(), ip_hash: await ipHash(req),
    },
    p_caps: caps, p_promo_limit: pr.limit, p_prev: /^[0-9a-f-]{36}$/.test(String(b.prev)) ? b.prev : null,
  })
  if (error) {
    const m = /^(sold_out|promo_used|too_many)(?::([^:]+):(\d+))?/.exec(error.message)
    if (m) throw new Bad(m[1], m[2] ? { ref: m[2], left: Number(m[3]) } : {})
    throw error
  }
  try {
    const url = await p24register({
      sessionId: session, amount: grosze(total), description: `${l === 'pl' ? 'Bilety' : 'Tickets'} Beauty & Hair Expo, ${o.number}`, email: buyer.email, client: buyer.name, language: l,
      urlReturn: `${SITE_URL}${l === 'pl' ? '/zamowienie/' : '/en/order/'}?k=${key}`, urlStatus: `${Deno.env.get('SUPABASE_URL')}/functions/v1/p24`, timeLimit: HOLD_MIN,
    })
    return json({ url, key })
  } catch (e) {
    // bramka nie przyjęła zamówienia: od razu zwalniamy miejsca
    await db.from('orders').update({ status: 'cancelled', expires_at: new Date().toISOString() }).eq('id', o.id)
    throw e
  }
}

async function status(b: any) {
  if (!/^[0-9a-f-]{36}$/.test(String(b.key))) throw new Bad('not_found')
  const db = service()
  const COLS = 'id,number,status,total,buyer_email,session_id,expires_at,issued_at,emailed_at'
  const { data: o0 } = await db.from('orders').select(COLS).eq('access_key', b.key).maybeSingle()
  let o = o0 as any
  if (!o) throw new Bad('not_found')
  // powiadomienie z P24 mogło się spóźnić: pytamy bramkę sami
  if (b.check && (o.status !== 'paid' || !o.issued_at)) {
    try {
      const t = o.status === 'paid' ? null : await p24lookup(o.session_id)
      if (o.status === 'paid' || (t && (t.status === 1 || t.status === 2) && t.amount === grosze(o.total))) {
        await settle(db, o, t?.orderId ?? 0)
        o = (await db.from('orders').select(COLS).eq('id', o.id).single()).data
      }
    } catch (e) {
      console.error('status check', e)
    }
  }
  const { data: ts } = o.status === 'paid' ? await db.from('tickets').select('code,type_name').eq('order_id', o.id).eq('status', 'valid') : { data: [] }
  return json({ number: o.number, status: o.status, total: Number(o.total), email: o.buyer_email, tickets: ts ?? [], emailed: Boolean(o.emailed_at), expired: o.status !== 'paid' && new Date(o.expires_at).getTime() < Date.now() })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const b = await req.json()
    if (b.action === 'create') return await create(req, b)
    if (b.action === 'status') return await status(b)
    if (b.action === 'quote') {
      const db = service()
      const site = await loadSale(db)
      const { total } = planItems(site, readItems(site, b.items), 'pl')
      const p = await promo(db, site, b.promo, total)
      return json({ total: Math.round((total - p.discount) * 100) / 100, discount: p.discount })
    }
    return json({ error: 'unknown action' }, 400)
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.code, ...e.info }, e.code === 'not_found' ? 404 : 409)
    console.error(e)
    return json({ error: 'server' }, 500)
  }
})
