// Wystawienie zamówienia z biletami: zapis w bazie → CRM → e-mail z PDF i QR → powiadomienie zespołu.
// Używa tego panel (sprzedaż ręczna, zaproszenia), a przy sprzedaży na stronie funkcje checkout i p24 (Przelewy24).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2.118.0'
import { FROM, send, staffMail, ticketMail, type MailOrder, type MailTicket } from './mail.ts'
import { ticketsPdf } from './pdf.ts'
import { b64, qrPng } from './qr.ts'
import { PANEL_URL, SITE_URL, isoDate, loadNotify, loadSite, money, tr, type Site } from './site.ts'

export type Buyer = { name: string; email: string; phone?: string; company?: string; nip?: string }
export type Item = { type: string; day?: string; catering?: boolean; qty: number; holders?: string[] }
export type IssueInput = { buyer: Buyer; items: Item[]; kind: 'sale' | 'manual' | 'invitation'; locale?: 'pl' | 'en'; note?: string; paymentRef?: string; send?: boolean; createdBy?: string | null }

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(10))
  const s = Array.from(r, (b) => ALPHA[b % ALPHA.length]).join('')
  return `${s.slice(0, 5)}-${s.slice(5)}`
}

type Line = { label: string; qty: number; sum: number }
type TicketRow = { type_id: string; type_name: string; valid_dates: string[]; catering: boolean; reentry: boolean; holder_name: string | null; price: number }

/** Pozycje zamówienia → wiersze rachunku i bilety do wystawienia. `mc-<id>` = masterclass. */
export function planItems(site: Site, items: Item[], l: 'pl' | 'en', free = false) {
  const lines: Line[] = []
  const rows: TicketRow[] = []
  for (const it of items) {
    const qty = Math.max(1, Math.min(50, Math.floor(it.qty || 1)))
    let name: string, label: string, dates: string[], unit: number, catering = false, reentry = true
    if (it.type.startsWith('mc-')) {
      const m = site.masterclasses.find((x) => `mc-${x.id}` === it.type)
      if (!m) throw new Error(`Nieznany warsztat: ${it.type}`)
      const day = site.ticketDays.find((d) => d.label.pl.trim().toLowerCase() === (m.day?.pl ?? '').trim().toLowerCase())
      dates = (day ? [day] : site.ticketDays).map((d) => isoDate(d.date))
      const when = [day ? tr(day.label, l) : tr(m.day, l), m.time].filter(Boolean).join(' ')
      name = label = `Masterclass: ${tr(m.title, l)}${when ? ` · ${when}` : ''}`.replace(/\s+/g, ' ')
      unit = free ? 0 : m.price
    } else {
      const type = site.tickets.find((x) => x.id === it.type)
      if (!type) throw new Error(`Nieznany rodzaj biletu: ${it.type}`)
      let dayLabel = ''
      if (Number(type.days) === 2) dates = site.ticketDays.map((d) => isoDate(d.date))
      else {
        const d = site.ticketDays.find((x) => x.id === it.day) ?? site.ticketDays[0]
        if (!d) throw new Error('Brak dni targów w danych wydarzenia.')
        dates = [isoDate(d.date)]
        dayLabel = tr(d.label, l)
      }
      const extra = Boolean(it.catering && !type.cateringIncluded)
      catering = Boolean(type.cateringIncluded || it.catering)
      reentry = type.reentry !== false
      unit = free ? 0 : type.price + (extra ? site.catering.pricePerDay * dates.length : 0)
      name = tr(type.name, l) + (dayLabel ? ` · ${dayLabel}` : '')
      label = name + (extra ? ` + ${tr(site.catering.name, l)}` : '')
    }
    lines.push({ label, qty, sum: unit * qty })
    for (let i = 0; i < qty; i++) rows.push({ type_id: it.type, type_name: name, valid_dates: dates, catering, reentry, holder_name: it.holders?.[i]?.trim() || null, price: unit })
  }
  return { lines, rows, total: lines.reduce((s, x) => s + x.sum, 0) }
}

/** Panel: sprzedaż ręczna i zaproszenia (od razu opłacone). */
export async function issueOrder(db: SupabaseClient, input: IssueInput) {
  const site = await loadSite(db)
  const l = input.locale === 'en' ? 'en' : 'pl'
  const email = input.buyer.email.trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Nieprawidłowy e-mail kupującego.')
  if (!input.items?.length) throw new Error('Brak biletów w zamówieniu.')
  const { lines, rows, total } = planItems(site, input.items, l, input.kind === 'invitation')

  const { data: order, error } = await db
    .from('orders')
    .insert({
      edition_id: site.editionId, status: 'paid', kind: input.kind, buyer_name: input.buyer.name?.trim() ?? '', buyer_email: email,
      buyer_phone: input.buyer.phone?.trim() || null, company: input.buyer.company?.trim() || null, nip: input.buyer.nip?.replace(/[^0-9A-Za-z]/g, '') || null,
      total, items: lines, plan: rows, locale: l, payment_ref: input.paymentRef ?? null, paid_at: new Date().toISOString(), note: input.note?.slice(0, 1000) || null, created_by: input.createdBy ?? null,
    })
    .select('*')
    .single()
  if (error) throw error
  return await fulfil(db, order, input.send !== false)
}

/** Opłacone zamówienie ze strony. Można wołać wiele razy: blokada w bazie pilnuje, żeby bilety powstały raz. */
export async function fulfilPaid(db: SupabaseClient, id: string) {
  const { data: mine, error } = await db.rpc('order_claim', { p_id: id })
  if (error) throw error
  if (!mine) return
  const { data: order, error: e } = await db.from('orders').select('*').eq('id', id).single()
  if (e) throw e
  await fulfil(db, order, true)
}

/** Bilety → CRM → powiadomienie zespołu → e-mail. Każdy krok pomija to, co już zrobione. */
async function fulfil(db: SupabaseClient, order: any, mail: boolean) {
  const site = await loadSite(db)
  const COLS = 'id,code,type_name,valid_dates,catering,holder_name,price'
  const { data: had, error: e0 } = await db.from('tickets').select(COLS).eq('order_id', order.id)
  if (e0) throw e0
  let tickets = (had ?? []) as (MailTicket & { id: string })[]
  // wszystkie bilety jednym zapisem: albo cały komplet, albo nic (przy kolizji kodu nowa próba)
  for (let a = 0; !tickets.length; a++) {
    const { data, error } = await db.from('tickets').insert((order.plan as TicketRow[]).map((r) => ({ ...r, order_id: order.id, code: newCode() }))).select(COLS)
    if (!error) tickets = data as any
    else if (error.code !== '23505' || a >= 4) throw error
  }

  const lines = order.items as Line[]
  const total = Number(order.total)
  const mo: MailOrder = { number: order.number, kind: order.kind, buyer_name: order.buyer_name, buyer_email: order.buyer_email, total, locale: order.locale, items: lines }
  let cid = order.contact_id as string | null
  if (!order.issued_at) {
    const { error } = await db.from('orders').update({ issued_at: new Date().toISOString() }).eq('id', order.id)
    if (error) throw error
    if (!order.sandbox) {
      const summary = `${order.number}: ${lines.map((x) => `${x.qty} × ${x.label}`).join(', ')}${order.kind === 'invitation' ? ' (zaproszenie)' : ` · ${money(total)}`}`
      const { data } = await db.rpc('crm_record_order', { p_email: order.buyer_email, p_name: order.buyer_name, p_phone: order.buyer_phone, p_company: order.company, p_nip: order.nip, p_total: total, p_ref: order.id, p_summary: summary, p_locale: order.locale })
      cid = data ?? null
      if (cid) await db.from('orders').update({ contact_id: cid }).eq('id', order.id)
    }
    await notifyStaff(db, site, mo, tickets.length, order.id)
  }
  let mailed: { id?: string; error?: string } = {}
  if (mail && !order.emailed_at) mailed = await sendTickets(db, site, mo, tickets, order.id)
  return { order: { ...order, contact_id: cid }, tickets, mailed }
}

export async function sendTickets(db: SupabaseClient, site: Site, o: MailOrder, tickets: MailTicket[], orderId: string) {
  const notify = await loadNotify(db)
  const pdf = await ticketsPdf(site, o, tickets)
  const { subject, html } = ticketMail(site, o, tickets)
  const qrs = await Promise.all(tickets.map(async (t) => ({ filename: `qr-${t.code}.png`, content: b64(await qrPng(`${SITE_URL}/bilet/?k=${t.code}`, 8)), content_id: `qr-${t.code}`, content_type: 'image/png' })))
  const r = await send({
    from: FROM.tickets, to: [o.buyer_email], reply_to: notify.replyTo, subject, html,
    attachments: [{ filename: `${o.locale === 'pl' ? 'bilety' : 'tickets'}-${o.number}.pdf`, content: b64(pdf), content_type: 'application/pdf' }, ...qrs],
  })
  if (r.id) await db.from('orders').update({ emailed_at: new Date().toISOString() }).eq('id', orderId)
  return r
}

async function notifyStaff(db: SupabaseClient, site: Site, o: MailOrder, n: number, orderId: string) {
  const notify = await loadNotify(db)
  if (!notify.ticket.length) return
  const inv = o.kind === 'invitation'
  const m = staffMail(
    site,
    inv ? `Wystawiono zaproszenie: ${o.buyer_name || o.buyer_email}` : `Sprzedano ${n} ${n === 1 ? 'bilet' : n < 5 ? 'bilety' : 'biletów'} · ${money(o.total)}`,
    [
      ['Zamówienie', o.number],
      ['Kupujący', o.buyer_name],
      ['E-mail', o.buyer_email],
      ['Bilety', o.items.map((x) => `${x.qty} × ${x.label}`).join('\n')],
      ['Kwota', inv ? 'zaproszenie (0 zł)' : money(o.total)],
    ],
    { href: `${PANEL_URL}#/orders/${orderId}`, label: 'Zobacz w panelu' },
  )
  await send({ from: FROM.system, to: notify.ticket, ...m })
}
