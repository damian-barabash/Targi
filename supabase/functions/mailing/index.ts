// Mailingi z panelu: układ tekstu przez AI, wiadomość testowa, wysyłka partiami przez Resend.
//   format → {subject, preheader, hero, blocks, ai}: AI tylko oznacza rolę każdej linii (tytuł, śródtytuł, punkt…),
//            tekst trafia do wiadomości dosłownie; gdy model nie odpowiada — układ automatyczny (autoLayout).
//   test   → {id, to[]}: wiadomość z dopiskiem [TEST] na podane adresy.
//   send   → {id}: przy pierwszym wywołaniu zbiera odbiorców (CRM + ręcznie + plik, bez wypisanych),
//            potem wysyła kolejną partię (do 50) i zwraca postęp. Panel woła, dopóki pending > 0.
// Uprawnienia: admin i marketing. Sekrety: RESEND_API_KEY, HOOK_SECRET (podpis linku wypisu), AI_* (jak `translate`).
import { caller, cors, json, service } from '../_shared/auth.ts'
import { HEROES, autoLayout, cleanBlocks, renderMailing, renderText, type MBlock, type MDoc, type MEvent } from '../_shared/mailing.ts'
import { SITE_URL, loadSite, tr } from '../_shared/site.ts'

const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$/
const SECRET = Deno.env.get('HOOK_SECRET') ?? ''
const NOTIFY_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1/notify`
const BATCH = 50

async function sign(v: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`optout:${v}`)))
  return Array.from(s.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}
const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unsubUrl = async (email: string) => `${NOTIFY_URL}?o=${b64u(email)}&s=${await sign(email)}`

/* ───────── AI: rola każdej linii ───────── */
const CODES: Record<string, string> = { T: 'tytuł główny (zwykle pierwsza linia)', F: 'data / miejsce / godzina (krótkie fakty, często z emoji 📅 📍)', H: 'śródtytuł sekcji', S: 'podtytuł wewnątrz sekcji', P: 'zwykły tekst akapitu', L: 'punkt listy (wyliczenie, często po linii kończącej się dwukropkiem)', C: 'punkt z ptaszkiem (linia zaczyna się od ✅ lub ✔)', Q: 'ważne zdanie do wyróżnienia (najwyżej 1-2 w całym tekście)', X: 'pomiń (pusty ozdobnik, sam emoji)' }

async function aiLayout(text: string, locale: string) {
  const key = Deno.env.get('AI_API_KEY')
  const base = (Deno.env.get('AI_BASE_URL') ?? '').replace(/\/$/, '')
  const model = Deno.env.get('AI_MAIL_MODEL') || Deno.env.get('AI_MODEL')
  if (!key || !base || !model) throw new Error('AI nie jest skonfigurowane')
  const lines = text.replace(/\r/g, '').split('\n')
  const numbered = lines.map((l, i) => (l.trim() ? `${i}: ${l.trim().slice(0, 400)}` : '')).filter(Boolean).join('\n')
  const links = [`${SITE_URL}/bilety/ (bilety)`, `${SITE_URL}/zostan-wystawca/ (dla wystawców)`, `${SITE_URL}/partnerzy/ (partnerzy)`, `${SITE_URL}/program/ (program)`, `${SITE_URL}/kontakt/ (kontakt)`, `${SITE_URL}/ (strona główna)`]
  const system =
    'Jesteś redaktorem newslettera targów Beauty & Hair Expo Rzeszów 2028 (19-20 lutego 2028, ZEN.COM Expo, Jasionka). ' +
    'Dostajesz tekst mailingu z numerami linii. NIE przepisujesz tekstu: tylko oznaczasz rolę każdej niepustej linii jedną literą:\n' +
    Object.entries(CODES).map(([k, v]) => `${k} = ${v}`).join('\n') +
    '\n\nDodatkowo proponujesz: temat wiadomości (do 60 znaków, chwytliwy, bez emoji, w języku tekstu), preheader (zdanie widoczne w skrzynce obok tematu, 60-110 znaków), ' +
    `grafikę na górę (jedno z: ${HEROES.map((h) => `${h.key} = ${h.label}`).join('; ')}) oraz jeden przycisk na końcu (krótki napis 2-4 słowa i adres z listy: ${links.join(', ')}). ` +
    'NIGDY nie używaj długich myślników (— ani –) w temacie, preheaderze i napisie przycisku.\n' +
    'Odpowiedz WYŁĄCZNIE jednym obiektem JSON, bez markdown: {"roles":{"<numer linii>":"<litera>",...},"subject":"...","preheader":"...","hero":"<klucz>","cta":{"label":"...","href":"..."}}'
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 75_000)
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: `Język tekstu: ${locale === 'en' ? 'angielski' : 'polski'}.\n\n${numbered}` }] }),
    })
    if (!res.ok) throw new Error(`AI ${res.status}`)
    const out: string = (await res.json()).choices?.[0]?.message?.content ?? ''
    const m = out.replace(/<think>[\s\S]*?<\/think>/g, '').match(/\{[\s\S]*\}/)
    if (!m) throw new Error('AI zwróciło nieoczekiwaną odpowiedź')
    const j = JSON.parse(m[0])
    return { lines, roles: (j.roles ?? {}) as Record<string, string>, subject: String(j.subject ?? ''), preheader: String(j.preheader ?? ''), hero: String(j.hero ?? ''), cta: j.cta }
  } finally {
    clearTimeout(timer)
  }
}

const strip = (l: string) => l.replace(/^[\s\p{Extended_Pictographic}️]+/u, '').trim()
const stripMark = (l: string) => l.replace(/^\s*(✅|✔️?|☑️?|[-–•·*]|\d+[.)])\s*/u, '').trim()

/** Bloki z oryginalnych linii według ról z AI. Kolejne linie P w tym samym akapicie (bez pustej linii) łączą się. */
function build(lines: string[], roles: Record<string, string>): MBlock[] {
  const out: MBlock[] = []
  let prevBlank = true
  lines.forEach((raw, i) => {
    const l = raw.trim()
    if (!l) {
      prevBlank = true
      return
    }
    const r = String(roles[String(i)] ?? 'P').toUpperCase().slice(0, 1)
    const last = out[out.length - 1]
    if (r === 'X') return
    if (r === 'T') out.push({ t: 'title', text: strip(l) })
    else if (r === 'H') out.push({ t: 'h', text: strip(l) })
    else if (r === 'S') out.push({ t: 'h3', text: strip(l) })
    else if (r === 'Q') out.push({ t: 'quote', text: strip(l) })
    else if (r === 'F') last?.t === 'facts' ? last.items.push(strip(l)) : out.push({ t: 'facts', items: [strip(l)] })
    else if (r === 'C') last?.t === 'check' ? last.items.push(stripMark(strip(l))) : out.push({ t: 'check', items: [stripMark(strip(l))] })
    else if (r === 'L') {
      const item = stripMark(l).replace(/[,;.]$/, '')
      last?.t === 'list' ? last.items.push(item) : out.push({ t: 'list', items: [item] })
    } else if (last?.t === 'p' && !prevBlank && !/[:]$/.test(last.text)) last.text += ` ${l}`
    else out.push({ t: 'p', text: l })
    prevBlank = false
  })
  return out
}

/* ───────── odbiorcy ───────── */
type Rcpt = { email: string; name: string; contact_id: string | null }

function parseManual(s: string): Rcpt[] {
  const out: Rcpt[] = []
  for (const part of String(s ?? '').split(/[\n,;]+/)) {
    const m = part.match(/([^\s<>"]+@[^\s<>"]+)/)
    if (!m) continue
    const email = m[1].toLowerCase().replace(/[.)]+$/, '')
    const name = part.replace(m[0], '').replace(/[<>"]/g, '').trim()
    if (EMAIL.test(email)) out.push({ email, name, contact_id: null })
  }
  return out
}

async function collect(db: ReturnType<typeof service>, aud: any): Promise<{ list: Rcpt[]; skipped: number }> {
  const map = new Map<string, Rcpt>()
  const add = (r: Rcpt) => {
    const k = r.email.toLowerCase()
    if (!EMAIL.test(k)) return
    const ex = map.get(k)
    if (!ex) map.set(k, { ...r, email: k })
    else {
      if (!ex.name && r.name) ex.name = r.name
      if (!ex.contact_id && r.contact_id) ex.contact_id = r.contact_id
    }
  }
  const crm = aud?.crm ?? {}
  const anyCrm = crm.all || crm.newsletter || ['tags', 'stages', 'segments', 'kinds'].some((k) => Array.isArray(crm[k]) && crm[k].length)
  if (anyCrm) {
    const { data, error } = await db.rpc('mailing_crm_audience', { p: crm })
    if (error) throw new Error(`CRM: ${error.message}`)
    for (const r of (data ?? []) as Rcpt[]) add(r)
  }
  for (const r of parseManual(aud?.manual ?? '')) add(r)
  for (const r of (aud?.file?.rows ?? []) as { email: string; name?: string }[]) add({ email: String(r.email ?? ''), name: String(r.name ?? ''), contact_id: null })
  // wypisani nie dostają nic, także z listy ręcznej i z pliku
  const all = [...map.values()]
  const { data: outs } = await db.from('mail_optouts').select('email').in('email', all.map((r) => r.email).slice(0, 10000))
  const blocked = new Set((outs ?? []).map((o: { email: string }) => o.email))
  // karty CRM dla adresów spoza grup (żeby wysyłka trafiła do historii klienta)
  const noId = all.filter((r) => !r.contact_id && !blocked.has(r.email)).map((r) => r.email)
  for (let i = 0; i < noId.length; i += 500) {
    const { data: cs } = await db.from('crm_contacts').select('id,email').in('email', noId.slice(i, i + 500))
    for (const c of cs ?? []) {
      const r = map.get(String(c.email).toLowerCase())
      if (r) r.contact_id = c.id
    }
  }
  return { list: all.filter((r) => !blocked.has(r.email)), skipped: all.filter((r) => blocked.has(r.email)).length }
}

function eventOf(site: Awaited<ReturnType<typeof loadSite>>, l: 'pl' | 'en'): MEvent {
  return { dates: tr(site.event.dates, l), venue: site.event.venue, city: tr(site.event.city, l), organizer: site.event.organizer }
}

async function senders(db: ReturnType<typeof service>, site: Awaited<ReturnType<typeof loadSite>>): Promise<string[]> {
  const { data } = await db.from('content').select('data').eq('key', 'event').eq('scope', site.editionId ?? '').maybeSingle()
  const emails = Object.values((data?.data as any)?.emails ?? {}).map((x) => String(x).toLowerCase().trim())
  return [...new Set(emails.filter((e) => /@ohtargi\.pl$/.test(e)))]
}

/* ───────── wysyłka ───────── */
async function resendBatch(mails: Record<string, unknown>[]): Promise<{ ids?: string[]; error?: string; status?: number }> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) return { error: 'Brak klucza RESEND_API_KEY' }
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(mails),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) return { error: j?.message ?? `HTTP ${res.status}`, status: res.status }
  return { ids: ((j?.data ?? []) as { id: string }[]).map((x) => x.id) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const me = await caller(req)
    if (!me.role || !['admin', 'marketing'].includes(me.role)) return json({ error: 'Mailingi wysyła administrator albo marketing.' }, 403)
    const b = await req.json()
    const db = service()

    if (b.mode === 'format') {
      const text = String(b.text ?? '').slice(0, 30000)
      if (!text.trim()) return json({ error: 'Wpisz najpierw tekst mailingu.' }, 400)
      try {
        const r = await aiLayout(text, b.locale)
        const blocks = cleanBlocks(build(r.lines, r.roles))
        if (r.cta?.label && r.cta?.href) blocks.push(...cleanBlocks([{ t: 'cta', label: r.cta.label, href: r.cta.href }]))
        const noDash = (s: string) => s.replace(/\s*[—–]\s+/g, ', ').trim()
        return json({ ai: true, blocks, subject: noDash(r.subject).slice(0, 120), preheader: noDash(r.preheader).slice(0, 200), hero: HEROES.some((h) => h.key === r.hero) ? r.hero : 'kampania' })
      } catch (e) {
        console.error('ai layout', e)
        return json({ ai: false, reason: String((e as Error).message ?? e), blocks: autoLayout(text) })
      }
    }

    const { data: m } = await db.from('mailings').select('*').eq('id', b.id).maybeSingle()
    if (!m) return json({ error: 'Nie ma takiego mailingu.' }, 404)
    const site = await loadSite(db)
    const l: 'pl' | 'en' = m.locale === 'en' ? 'en' : 'pl'
    const ev = eventOf(site, l)
    const allowed = await senders(db, site)
    const sender = String(m.sender || '').toLowerCase()
    if (!allowed.includes(sender)) return json({ error: `Wybierz nadawcę z listy: ${allowed.join(', ') || 'brak adresów @ohtargi.pl w „Dane wydarzenia”'}.` }, 400)
    if (!m.subject?.trim()) return json({ error: 'Wpisz temat wiadomości.' }, 400)
    const doc: MDoc = { hero: m.doc?.hero ?? '', blocks: cleanBlocks(m.doc?.blocks) }
    if (!doc.blocks.length) return json({ error: 'Mailing jest pusty: dopasuj tekst do szablonu.' }, 400)
    const from = `${(m.sender_name || 'Beauty & Hair Expo').replace(/[<>"]/g, '')} <${sender}>`

    if (b.mode === 'test') {
      const to = [...new Set(((b.to ?? []) as string[]).map((x) => String(x).toLowerCase().trim()).filter((x) => EMAIL.test(x)))].slice(0, 5)
      if (!to.length) return json({ error: 'Podaj adres do testu.' }, 400)
      const mails = await Promise.all(
        to.map(async (email) => {
          const u = await unsubUrl(email)
          return { from, to: [email], reply_to: sender, subject: `[TEST] ${m.subject}`, html: renderMailing(doc, { subject: m.subject, preheader: m.preheader, locale: l, base: SITE_URL, unsubUrl: u, event: ev }), text: renderText(doc, { unsubUrl: u, event: ev }) }
        }),
      )
      const r = await resendBatch(mails)
      if (r.error) return json({ error: `Resend: ${r.error}` }, 502)
      await db.from('mailings').update({ test_sent_at: new Date().toISOString() }).eq('id', m.id)
      return json({ sent: to.length })
    }

    if (b.mode === 'send') {
      if (m.status === 'sent') return json({ done: true, sent: m.sent_count, failed: m.failed_count, pending: 0 })
      // 1. zebranie odbiorców (tylko raz)
      if (m.status === 'draft') {
        const { list, skipped } = await collect(db, m.audience)
        if (!list.length) return json({ error: 'Brak odbiorców: wybierz grupę z CRM, wpisz adresy albo dodaj plik.' }, 400)
        if (list.length > 20000) return json({ error: 'Za dużo odbiorców naraz (limit 20 000).' }, 400)
        for (let i = 0; i < list.length; i += 500) {
          const { error } = await db.from('mailing_recipients').upsert(list.slice(i, i + 500).map((r) => ({ mailing_id: m.id, email: r.email, name: r.name.slice(0, 160), contact_id: r.contact_id })), { onConflict: 'mailing_id,email', ignoreDuplicates: true })
          if (error) return json({ error: error.message }, 500)
        }
        await db.from('mailings').update({ status: 'sending', recipients_count: list.length, started_at: new Date().toISOString(), last_error: null }).eq('id', m.id)
        await db.from('audit_log').insert({ user_id: me.id, user_email: me.email, action: 'create', entity: 'mailing', entity_key: m.id, summary: `Wysyłka mailingu „${m.subject}” do ${list.length} osób (pominięto wypisanych: ${skipped})` })
      }
      // 2. kolejna partia
      const { data: batch } = await db.from('mailing_recipients').select('email,name,contact_id').eq('mailing_id', m.id).eq('status', 'pending').order('email').limit(BATCH)
      const rows = (batch ?? []) as Rcpt[]
      if (rows.length) {
        const mails = await Promise.all(
          rows.map(async (r) => {
            const u = await unsubUrl(r.email)
            return {
              from,
              to: [r.email],
              reply_to: sender,
              subject: m.subject,
              html: renderMailing(doc, { subject: m.subject, preheader: m.preheader, locale: l, base: SITE_URL, unsubUrl: u, event: ev, name: r.name }),
              text: renderText(doc, { unsubUrl: u, event: ev, name: r.name }),
              headers: { 'List-Unsubscribe': `<${u}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
            }
          }),
        )
        const res = await resendBatch(mails)
        if (res.error) {
          // limit dzienny / chwilowy: odbiorcy zostają „w kolejce”, wysyłkę można wznowić później
          const quota = res.status === 429 || /quota|limit/i.test(res.error)
          await db.from('mailings').update({ status: 'partial', last_error: quota ? `Limit wysyłki Resend: ${res.error}` : res.error }).eq('id', m.id)
          return json({ error: quota ? `Osiągnięto limit wysyłki (${res.error}). Pozostałe osoby czekają w kolejce: wznów wysyłkę jutro albo po zwiększeniu planu Resend.` : `Resend: ${res.error}`, paused: true }, 429)
        }
        const now = new Date().toISOString()
        await Promise.all(rows.map((r, i) => db.from('mailing_recipients').update({ status: 'sent', resend_id: res.ids?.[i] ?? null, sent_at: now }).eq('mailing_id', m.id).eq('email', r.email)))
        const acts = rows.filter((r) => r.contact_id).map((r) => ({ contact_id: r.contact_id, type: 'email', body: `Mailing: ${m.subject}`, ref: `mailing:${m.id}` }))
        if (acts.length) await db.from('crm_activities').insert(acts)
      }
      const count = async (status: string) => (await db.from('mailing_recipients').select('email', { count: 'exact', head: true }).eq('mailing_id', m.id).eq('status', status)).count ?? 0
      const [sent, failed, pending] = await Promise.all([count('sent'), count('failed'), count('pending')])
      const done = pending === 0
      await db.from('mailings').update({ sent_count: sent, failed_count: failed, status: done ? 'sent' : 'sending', sent_at: done ? new Date().toISOString() : null, last_error: null }).eq('id', m.id)
      return json({ done, sent, failed, pending, total: m.recipients_count || sent + failed + pending })
    }

    return json({ error: 'unknown mode' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: String((e as Error).message ?? e) }, 500)
  }
})
