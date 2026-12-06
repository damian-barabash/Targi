// Szablon mailingu w stylu strony v7 (ciepła biel, grafit, bordo tylko w logo, przyciskach i stopce).
// Plik bez importów: używa go funkcja Edge `mailing` (Deno) i podgląd w panelu (Vite).

export type MBlock =
  | { t: 'title'; text: string }
  | { t: 'facts'; items: string[] }
  | { t: 'h'; text: string }
  | { t: 'h3'; text: string }
  | { t: 'p'; text: string }
  | { t: 'list'; items: string[] }
  | { t: 'check'; items: string[] }
  | { t: 'quote'; text: string }
  | { t: 'cta'; label: string; href: string }
  | { t: 'img'; src: string; alt?: string; href?: string }
  | { t: 'divider' }

export type MDoc = { hero: string; blocks: MBlock[] }

export type MEvent = { dates: string; venue: string; city: string; organizer: string }

export const BLOCK_LABEL: Record<MBlock['t'], string> = {
  title: 'Tytuł główny',
  facts: 'Data i miejsce',
  h: 'Śródtytuł',
  h3: 'Podtytuł',
  p: 'Akapit',
  list: 'Lista punktów',
  check: 'Lista z ptaszkami',
  quote: 'Wyróżnienie',
  cta: 'Przycisk',
  img: 'Zdjęcie',
  divider: 'Linia oddzielająca',
}

/** Grafiki na górę wiadomości (pliki w public/mail/, JPG — działają też w Outlooku). */
export const HEROES: { key: string; label: string; w: number; h: number }[] = [
  { key: 'kampania', label: 'Baner kampanii „Spotkajmy się w Rzeszowie”', w: 1200, h: 400 },
  { key: 'ambasador', label: 'Ambasador na scenie', w: 1200, h: 600 },
  { key: 'widownia', label: 'Pełna widownia', w: 1200, h: 600 },
  { key: 'scena', label: 'Scena z ekranem', w: 1200, h: 600 },
  { key: 'pokaz', label: 'Pokaz makijażu na żywo', w: 1200, h: 600 },
  { key: 'backstage', label: 'Backstage z modelką', w: 1200, h: 600 },
]

const C = { bg: '#faf7f2', paper: '#ffffff', sand: '#f2ece4', ink: '#2b2725', ink2: '#5a524d', mute: '#8a817a', line: '#e8e0d6', wine: '#80122f', cream: '#fff2e9' }
const SANS = "'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif"

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** **pogrubienie**, *kursywa*, linki http(s) i e-maile. */
function inline(s: string) {
  let h = esc(s)
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong style="font-weight:700;color:' + C.ink + '">$1</strong>')
  h = h.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  h = h.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, `<a href="$1" style="color:${C.ink};text-decoration:underline">$1</a>`)
  h = h.replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.-]+\w)/g, `$1<a href="mailto:$2" style="color:${C.ink};text-decoration:underline">$2</a>`)
  return h.replace(/\n/g, '<br>')
}

const P = (inner: string, extra = '') => `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:1.62;color:${C.ink2};${extra}">${inner}</p>`

function block(b: MBlock, base: string): string {
  switch (b.t) {
    case 'title':
      return `<h1 style="margin:0 0 18px;font-family:${SANS};font-size:34px;line-height:1.08;font-weight:800;letter-spacing:-0.8px;color:${C.ink}">${inline(b.text)}</h1>`
    case 'facts':
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr>${b.items
        .filter(Boolean)
        .map((x) => `<td style="padding:0 8px 8px 0"><span style="display:inline-block;padding:8px 14px;border-radius:999px;background:${C.sand};font-family:${SANS};font-size:14px;font-weight:700;color:${C.ink};white-space:nowrap">${esc(x)}</span></td>`)
        .join('')}</tr></table>`
    case 'h':
      return `<h2 style="margin:30px 0 12px;font-family:${SANS};font-size:24px;line-height:1.15;font-weight:800;letter-spacing:-0.4px;color:${C.ink}">${inline(b.text)}</h2>`
    case 'h3':
      return `<h3 style="margin:22px 0 8px;font-family:${SANS};font-size:18px;line-height:1.25;font-weight:700;color:${C.ink}">${inline(b.text)}</h3>`
    case 'p':
      return P(inline(b.text))
    case 'list':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${b.items
        .filter(Boolean)
        .map((x) => `<tr><td width="22" style="vertical-align:top;padding:9px 0 0 4px"><div style="width:7px;height:7px;border-radius:50%;background:${C.ink}"></div></td><td style="padding:2px 0 6px;font-family:${SANS};font-size:16px;line-height:1.55;color:${C.ink2}">${inline(x)}</td></tr>`)
        .join('')}</table>`
    case 'check':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;background:${C.sand};border-radius:14px"><tr><td style="padding:18px 20px 10px">${b.items
        .filter(Boolean)
        .map((x) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td width="34" style="vertical-align:top"><div style="width:22px;height:22px;border-radius:50%;background:${C.ink};color:#fff;font-family:${SANS};font-size:13px;line-height:22px;text-align:center;font-weight:700">&#10003;</div></td><td style="font-family:${SANS};font-size:16px;line-height:1.45;color:${C.ink};font-weight:600;padding-top:1px">${inline(x)}</td></tr></table>`)
        .join('')}</td></tr></table>`
    case 'quote':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 22px"><tr><td style="padding:20px 22px;border-radius:14px;background:${C.sand};font-family:${SANS};font-size:19px;line-height:1.4;font-weight:700;color:${C.ink}">${inline(b.text)}</td></tr></table>`
    case 'cta':
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:12px;background:${C.wine}"><a href="${esc(b.href || 'https://ohtargi.pl')}" style="display:inline-block;padding:15px 28px;font-family:${SANS};font-size:16px;font-weight:700;color:${C.cream};text-decoration:none;border-radius:12px">${esc(b.label || 'Zobacz')}</a></td></tr></table>`
    case 'img': {
      const src = /^https?:/.test(b.src) ? b.src : `${base}/${b.src.replace(/^\//, '')}`
      const img = `<img src="${esc(src)}" alt="${esc(b.alt ?? '')}" width="528" style="display:block;width:100%;max-width:528px;height:auto;border:0;border-radius:14px">`
      return `<div style="margin:6px 0 22px">${b.href ? `<a href="${esc(b.href)}">${img}</a>` : img}</div>`
    }
    case 'divider':
      return `<div style="height:1px;background:${C.line};margin:26px 0"></div>`
  }
  return ''
}

/** Cała wiadomość HTML. base = adres strony (np. https://ohtargi.pl), z którego idą grafiki. */
export function renderMailing(
  doc: MDoc,
  o: { subject: string; preheader?: string; locale?: 'pl' | 'en'; base: string; unsubUrl?: string; event: MEvent; name?: string },
): string {
  const pl = (o.locale ?? 'pl') === 'pl'
  const base = o.base.replace(/\/$/, '')
  const hero = HEROES.find((h) => h.key === doc.hero)
  const first = (o.name ?? '').trim().split(/\s+/)[0] ?? ''
  const body = (doc.blocks ?? []).map((b) => block(personal(b, first), base)).join('\n')
  const pre = o.preheader || ''
  return `<!doctype html><html lang="${pl ? 'pl' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(o.subject)}</title>
<style>
body{margin:0;padding:0}
a{color:${C.ink}}
@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:22px!important;padding-right:22px!important}h1{font-size:28px!important}.foot td{display:block!important;width:100%!important;text-align:left!important}}
</style></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(pre)}${'&#8203;&nbsp;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:26px 12px 36px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px">
<tr><td class="pad" style="padding:4px 36px 20px">
  <a href="https://ohtargi.pl" style="text-decoration:none;font-family:${SANS};font-size:30px;line-height:1;font-weight:800;letter-spacing:-1px;color:${C.wine}">oh!targi<span style="font-weight:500">.pl</span></a>
  <div style="font-family:${SANS};font-size:11px;letter-spacing:2.6px;text-transform:uppercase;color:${C.ink2};padding-top:8px;font-weight:600">Beauty &amp; Hair Expo · Rzeszów 2028</div>
</td></tr>
<tr><td style="background:${C.paper};border-radius:18px;overflow:hidden">
${hero ? `<img src="${base}/mail/${hero.key}.jpg" width="600" alt="Beauty &amp; Hair Expo" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:18px 18px 0 0">` : ''}
<div class="pad" style="padding:${hero ? 30 : 38}px 36px 22px">
${body}
</div></td></tr>
<tr><td style="padding-top:18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.wine};border-radius:18px"><tr><td class="pad" style="padding:26px 36px">
  <div style="font-family:${SANS};font-size:22px;line-height:1;font-weight:800;letter-spacing:-0.6px;color:${C.cream}">oh!targi<span style="font-weight:500">.pl</span></div>
  <table role="presentation" class="foot" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr>
    <td style="font-family:${SANS};font-size:14px;line-height:1.55;color:${C.cream};font-weight:700">${esc(o.event.dates)}<br><span style="font-weight:400">${esc(o.event.venue)}, ${esc(o.event.city)}</span></td>
    <td align="right" style="font-family:${SANS};font-size:14px;line-height:1.55;vertical-align:bottom"><a href="https://ohtargi.pl" style="color:${C.cream};font-weight:700;text-decoration:none">ohtargi.pl &rarr;</a></td>
  </tr></table>
</td></tr></table>
</td></tr>
<tr><td class="pad" style="padding:18px 36px 0;font-family:${SANS};font-size:12px;line-height:1.65;color:${C.mute}">
  ${pl ? 'Organizator' : 'Organiser'}: ${esc(o.event.organizer)}.<br>
  ${
    o.unsubUrl
      ? `${pl ? 'Nie chcesz dostawać takich wiadomości?' : 'Don’t want these e-mails?'} <a href="${esc(o.unsubUrl)}" style="color:${C.mute};text-decoration:underline">${pl ? 'Wypisz się jednym kliknięciem' : 'Unsubscribe in one click'}</a>.`
      : ''
  }
</td></tr>
</table></td></tr></table></body></html>`
}

/** {{imie}} → imię odbiorcy (albo nic, razem z przecinkiem przed nim). */
function personal(b: MBlock, first: string): MBlock {
  const f = (s: string) => (first ? s.replace(/\{\{\s*imi[eę]\s*\}\}/gi, first) : s.replace(/,?\s*\{\{\s*imi[eę]\s*\}\}/gi, ''))
  if ('text' in b) return { ...b, text: f(b.text) }
  if ('items' in b) return { ...b, items: b.items.map(f) }
  return b
}

/** Wersja tekstowa (dla programów pocztowych bez HTML i filtrów antyspamowych). */
export function renderText(doc: MDoc, o: { unsubUrl?: string; event: MEvent; name?: string }) {
  const first = (o.name ?? '').trim().split(/\s+/)[0] ?? ''
  const clean = (s: string) => s.replace(/\*\*?([^*]+)\*\*?/g, '$1')
  const lines = (doc.blocks ?? []).map((raw) => {
    const b = personal(raw, first)
    switch (b.t) {
      case 'title':
        return clean(b.text).toUpperCase()
      case 'h':
        return `\n${clean(b.text).toUpperCase()}`
      case 'h3':
        return `\n${clean(b.text)}`
      case 'facts':
        return b.items.join(' · ')
      case 'list':
        return b.items.map((x) => `• ${clean(x)}`).join('\n')
      case 'check':
        return b.items.map((x) => `✓ ${clean(x)}`).join('\n')
      case 'cta':
        return `${b.label}: ${b.href}`
      case 'img':
        return ''
      case 'divider':
        return '———'
      default:
        return clean(b.text)
    }
  })
  return `${lines.filter(Boolean).join('\n\n')}\n\nBeauty & Hair Expo · ${o.event.dates} · ${o.event.venue}\nhttps://ohtargi.pl${o.unsubUrl ? `\n\nWypisz się: ${o.unsubUrl}` : ''}`
}

/* ───────── układ bez AI (zapasowy, gdy model nie odpowiada) ───────── */

const isCheck = (l: string) => /^\s*(✅|✔️?|☑️?)/u.test(l)
const isBullet = (l: string) => /^\s*([-–•·*]\s+|\d+[.)]\s+)/.test(l)
const stripMark = (l: string) => l.replace(/^\s*(✅|✔️?|☑️?|[-–•·*]|\d+[.)])\s*/u, '').trim()
const isFact = (l: string) => /^\s*(📅|📍|🗓️?|⏰|🕙|📌)/u.test(l)
const stripEmoji = (l: string) => l.replace(/^[\s\p{Extended_Pictographic}️]+/u, '').trim()

/** Tekst → bloki: pierwsza linia = tytuł, 📅/📍 = data i miejsce, ✅ = ptaszki, krótkie linie bez kropki = śródtytuły, linie po „:” = lista. */
export function autoLayout(text: string): MBlock[] {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trimEnd())
  const out: MBlock[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push({ t: 'p', text: para.join(' ').replace(/\s+/g, ' ').trim() })
    para = []
  }
  let listMode = false // po linii kończącej się „:” krótkie linie są punktami
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) {
      flush()
      continue
    }
    const last = out[out.length - 1]
    if (!out.length && !para.length) {
      out.push({ t: 'title', text: stripEmoji(l) })
      continue
    }
    if (isFact(l)) {
      flush()
      if (last?.t === 'facts') last.items.push(stripEmoji(l))
      else out.push({ t: 'facts', items: [stripEmoji(l)] })
      continue
    }
    if (isCheck(l)) {
      flush()
      if (last?.t === 'check') last.items.push(stripMark(l))
      else out.push({ t: 'check', items: [stripMark(l)] })
      continue
    }
    const shortItem = l.length < 110 && (/[,;]$|[^.!?:]$/.test(l) || /^\p{Ll}/u.test(l))
    if (isBullet(l) || (listMode && shortItem)) {
      flush()
      const item = stripMark(l).replace(/[,;]$/, '')
      if (last?.t === 'list') last.items.push(item)
      else out.push({ t: 'list', items: [item] })
      // ostatni punkt kończy się kropką → koniec listy
      if (/\.$/.test(l)) {
        listMode = false
        const lb = out[out.length - 1] as { t: 'list'; items: string[] }
        lb.items[lb.items.length - 1] = lb.items[lb.items.length - 1].replace(/\.$/, '')
      }
      continue
    }
    listMode = false
    const next = lines.slice(i + 1).find((x) => x.trim())?.trim() ?? ''
    const looksHead = l.length <= 70 && !/[.,;:!]$/.test(l) && !para.length && (next.length > l.length || isBullet(next) || isCheck(next))
    if (looksHead) {
      flush()
      // tekst zaraz pod spodem, bez pustej linii (np. „Spektakularne pokazy live” w „Co czeka…”) → podtytuł
      const glued = Boolean(lines[i + 1]?.trim())
      out.push({ t: glued && out.some((b) => b.t === 'h') ? 'h3' : 'h', text: l })
      continue
    }
    para.push(l)
    if (/:$/.test(l)) {
      flush()
      listMode = true
    }
  }
  flush()
  return out
}

/** Sprawdza i porządkuje bloki z AI (albo z bazy) — nieznane typy i puste pola wypadają. */
export function cleanBlocks(raw: unknown): MBlock[] {
  if (!Array.isArray(raw)) return []
  const s = (v: unknown) => (typeof v === 'string' ? v.replace(/\s*[—–]\s+/g, ', ').trim() : '').slice(0, 4000)
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(s).filter(Boolean).slice(0, 40) : [])
  const out: MBlock[] = []
  for (const b of raw as any[]) {
    const t = b?.t ?? b?.type
    if (['title', 'h', 'h3', 'p', 'quote'].includes(t)) {
      const text = s(b.text)
      if (text) out.push({ t, text } as MBlock)
    } else if (['facts', 'list', 'check'].includes(t)) {
      const items = arr(b.items)
      if (items.length) out.push({ t, items } as MBlock)
    } else if (t === 'cta') {
      const href = typeof b.href === 'string' && /^(https?:|mailto:)/.test(b.href) ? b.href : 'https://ohtargi.pl'
      const label = s(b.label)
      if (label) out.push({ t: 'cta', label, href })
    } else if (t === 'img' && typeof b.src === 'string' && b.src) out.push({ t: 'img', src: b.src, alt: s(b.alt), href: typeof b.href === 'string' ? b.href : undefined })
    else if (t === 'divider') out.push({ t: 'divider' })
  }
  return out.slice(0, 120)
}
