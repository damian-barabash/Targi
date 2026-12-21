// Tekst sformatowany. W polu treści może być:
//  • zwykły tekst z prostymi znacznikami (*wyróżnienie*, **pogrubienie**, „## ”, „- ”) — tak jak dotąd,
//  • HTML z edytora (krój, rozmiar, kolor, linki, zdjęcia…) — zawsze przechodzi przez cleanHtml (lista dozwolonych znaczników).
// Plik działa tak samo przy budowaniu strony (bez DOM) i w przeglądarce.
import { fontName, fontStack } from './fonts'

const TAGS = 'p|br|h[2-4]|ul|ol|li|blockquote|hr|strong|b|em|i|u|s|a|span|img|div'
const HTML = new RegExp(`<\\/?(?:${TAGS})(?:\\s[^<>]*)?\\/?>`, 'i')
export const isHtml = (s: unknown): boolean => typeof s === 'string' && s.includes('<') && HTML.test(s)
export const hasBlocks = (s: string) => /<(p|h[2-4]|ul|ol|blockquote|hr|div)[\s>]/i.test(s)

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }
export const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
  })
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sam tekst bez formatowania (tytuły w Google, opisy alt, listy w panelu). */
export function plain(s: string | undefined | null): string {
  if (!s) return ''
  if (!isHtml(s)) return s
  return decode(s.replace(/<(br|hr)\s*\/?>|<\/(p|h[2-4]|li|blockquote|div)>/gi, '\n').replace(/<[^>]*>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* ───────── oczyszczanie ───────── */
const COLOR = /^(#[\da-f]{3,8}|rgba?\([\d\s.,%/]+\)|[a-z]{3,20})$/i
const num = (v: string, lo: number, hi: number) => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null
}
/** Duże litery z komputera zmniejszają się płynnie na telefonie. */
export const fluid = (px: number) => (px <= 20 ? `${px}px` : `clamp(${Math.max(18, Math.round(px * 0.5))}px,${Math.round((px / 11) * 100) / 100}vw,${px}px)`)

function style(raw: string, store: boolean): string {
  const out: string[] = []
  for (const part of decode(raw).split(';')) {
    const i = part.indexOf(':')
    if (i < 0) continue
    const k = part.slice(0, i).trim().toLowerCase()
    const v = part.slice(i + 1).trim()
    if ((k === 'color' || k === 'background-color') && COLOR.test(v)) out.push(`${k}:${v.replace(/\s+/g, '')}`)
    else if (k === 'font-size' && /^[\d.]+px$/.test(v)) {
      const n = num(v, 8, 240)
      if (n) out.push(`font-size:${store ? `${n}px` : fluid(n)}`)
    } else if (k === 'font-family') {
      const f = store ? fontName(v) : fontStack(v)
      if (f) out.push(`font-family:${f}`)
    } else if (k === 'text-align' && /^(left|center|right|justify)$/.test(v)) out.push(`text-align:${v}`)
    else if (k === 'line-height' && /^[\d.]+$/.test(v)) out.push(`line-height:${num(v, 0.7, 3)}`)
  }
  return out.join(';')
}

const ATTR = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
const attrs = (s: string) => {
  const o: Record<string, string> = {}
  for (const m of s.matchAll(ATTR)) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ''
  return o
}
const SAFE = /^(https?:\/\/|mailto:|tel:|#|\/(?!\/)|page:)/i
export const safeHref = (h: string) => {
  // znaki sterujące w adresie potrafią ukryć „javascript:”
  const x = [...decode(h)].filter((c) => c.charCodeAt(0) > 31).join('').trim()
  return SAFE.test(x) ? x : ''
}
const REF = /^(media:[\da-f-]{36}|[\w-]{1,80})$/i

const BLOCK = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'div'])
const MARK = new Set(['strong', 'em', 'i', 'u', 's', 'a', 'span'])
const RENAME: Record<string, string> = { b: 'strong', strike: 's', del: 's', ins: 'u', h1: 'h2', h5: 'h4', h6: 'h4' }

export type CleanOpts = {
  /** bez znaczników blokowych (akapity → nowe linie) */
  inline?: boolean
  /** tekst leży w większym linku — linki w środku są zabronione */
  nolink?: boolean
  /** adres strony z panelu („page:tickets”) → adres w serwisie */
  href?: (h: string) => string
  img?: (ref: string) => { src: string; srcset?: string; w?: number; h?: number }
}

/** Bez `href`/`img` = postać do zapisu; z nimi = postać do pokazania na stronie. */
export function cleanHtml(html: string, o: CleanOpts = {}): string {
  const store = !o.href && !o.img
  const src = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|svg|math|template|noscript|title|textarea)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
  let out = ''
  const stack: { tag: string; keep: boolean }[] = []
  let br = false
  const text = (s: string) => {
    if (br && s.trim()) {
      if (out) out += '<br>'
      br = false
    }
    out += s.replace(/&(?!(?:#\d+|#x[\da-f]+|\w+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  const closeTop = () => {
    const t = stack.pop()!
    if (t.keep) out += `</${t.tag}>`
  }
  const re = /<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+|</gi
  for (const m of src.matchAll(re)) {
    if (!m[2]) {
      text(m[0])
      continue
    }
    const close = m[1] === '/'
    const raw = m[2].toLowerCase()
    const tag = RENAME[raw] ?? raw
    if (tag === 'br') {
      if (!close) out += '<br>'
      continue
    }
    if (close) {
      if (o.inline && BLOCK.has(tag)) {
        br = true
        // znaczniki otwarte wewnątrz akapitu kończą się razem z nim
        continue
      }
      const i = stack.map((x) => x.tag).lastIndexOf(tag)
      if (i >= 0) while (stack.length > i) closeTop()
      continue
    }
    const a = attrs(m[3])
    if (tag === 'img') {
      const ref = a['data-ref'] ?? ''
      if (!REF.test(ref)) continue
      if (br && out) out += '<br>'
      br = false
      const w = num(a['data-w'] ?? '', 10, 100) ?? 100
      const al = /^(left|center|right)$/.test(a['data-al'] ?? '') ? a['data-al'] : 'center'
      const alt = esc(decode(a.alt ?? ''))
      const base = `<img data-ref="${ref}" data-w="${w}" data-al="${al}" alt="${alt}"`
      if (o.img) {
        const r = o.img(ref)
        out += `${base} class="rt-img" style="--w:${w}%" src="${esc(r.src)}"${r.srcset ? ` srcset="${esc(r.srcset)}" sizes="(max-width: 700px) 100vw, ${Math.round(w * 0.7)}vw"` : ''}${r.w && r.h ? ` width="${r.w}" height="${r.h}"` : ''} loading="lazy" decoding="async">`
      } else out += `${base}>`
      continue
    }
    if (tag === 'hr') {
      if (!o.inline) out += '<hr>'
      continue
    }
    if (tag === 'div') {
      const h = num(a['data-sp'] ?? '', 4, 400)
      const keep = h !== null && !o.inline
      if (keep) out += `<div data-sp="${h}"${store ? '' : ` style="height:${fluid(h!)}"`}>`
      if (!/\/\s*$/.test(m[3])) stack.push({ tag, keep })
      continue
    }
    if (BLOCK.has(tag)) {
      if (o.inline) continue
      // akapit w akapicie: zamknij poprzedni
      if (tag !== 'li' && tag !== 'ul' && tag !== 'ol') {
        const i = stack.map((x) => x.tag).lastIndexOf('p')
        if (i >= 0) while (stack.length > i) closeTop()
      }
      const st = style(a.style ?? '', store)
      const check = tag === 'ul' && /prose-list--check/.test(a.class ?? '')
      out += `<${tag}${check ? ' class="prose-list--check"' : ''}${st ? ` style="${esc(st)}"` : ''}>`
      stack.push({ tag, keep: true })
      continue
    }
    if (!MARK.has(tag)) continue
    if (br) {
      if (out) out += '<br>'
      br = false
    }
    if (tag === 'a') {
      const h = safeHref(a.href ?? '')
      const keep = Boolean(h) && !o.nolink && !stack.some((x) => x.tag === 'a' && x.keep)
      if (keep) {
        const to = o.href ? o.href(h) : h
        const ext = /^https?:/i.test(to)
        out += `<a href="${esc(to)}"${ext && !store ? ' target="_blank" rel="noopener"' : ''}>`
      }
      stack.push({ tag, keep })
    } else if (tag === 'span') {
      const st = style(a.style ?? '', store)
      if (st) out += `<span style="${esc(st)}">`
      stack.push({ tag, keep: Boolean(st) })
    } else {
      out += `<${tag}>`
      stack.push({ tag, keep: true })
    }
  }
  while (stack.length) closeTop()
  return out
}

/* ───────── proste znaczniki ↔ HTML ───────── */
/** Punkt listy: „- ”, „• ”, „* ”, „✅ ”, „✔ ”. Zwraca [czy „ptaszek”, tekst] albo null. */
const LI = /^\s*(?:[-–•*·]|✅|✔️?|☑️?)\s*\t?\s*(.+)$/u
export function listItem(line: string): [boolean, string] | null {
  if (/^\s*\*\S/.test(line) || /^\s*[-–]\S/.test(line)) return null // *wyróżnienie*, **pogrubienie** i „-10%” to nie lista
  const m = line.match(LI)
  return m ? [/^\s*(✅|✔|☑)/u.test(line), m[1]] : null
}

/** Adresy WWW i e-maile w zwykłym tekście. */
export const URL_RE = /(https?:\/\/[^\s<>]+[^\s<>.,:;!?"”')\]]|www\.[^\s<>]+[^\s<>.,:;!?"”')\]]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g
export const urlHref = (u: string) => (/^https?:/i.test(u) ? u : /^www\./i.test(u) ? `https://${u}` : `mailto:${u}`)

/** Jedna linia (lub kilka): *wyróżnienie*, **pogrubienie**, nowe linie, opcjonalnie adresy → linki. */
export function inlineHtml(s: string, links = false): string {
  const em = (x: string) => x.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  const h = esc(s)
    .split(/\*\*([^*]+)\*\*/g)
    .map((p, i) => (i % 2 ? `<strong>${p}</strong>` : em(p)))
    .join('')
    .replace(/\n/g, '<br>')
  return links ? h.replace(URL_RE, (u) => `<a href="${urlHref(u)}">${u}</a>`) : h
}

/** Dłuższy tekst: akapity, śródtytuły i listy → HTML (to samo, co rysuje Paras). */
export function mdHtml(s: string, links = false): string {
  const out: string[] = []
  const chunk = (text: string) => {
    let para: string[] = []
    let list: [boolean, string][] = []
    const flush = () => {
      if (para.length) out.push(`<p>${inlineHtml(para.join('\n'), links)}</p>`)
      if (list.length) out.push(`<ul${list.every(([c]) => c) ? ' class="prose-list--check"' : ''}>${list.map(([, x]) => `<li><p>${inlineHtml(x, links)}</p></li>`).join('')}</ul>`)
      para = []
      list = []
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      const li = listItem(line)
      if (li) {
        if (para.length) flush()
        list.push(li)
      } else {
        if (list.length) flush()
        para.push(line)
      }
    }
    flush()
  }
  for (const x of s.split(/\n{2,}/).filter((y) => y.trim())) {
    const [first, ...rest] = x.split('\n')
    if (first.startsWith('## ') || first.startsWith('### ')) {
      const n = first.startsWith('### ') ? 3 : 2
      out.push(`<h${n}>${inlineHtml(first.slice(n + 1))}</h${n}>`)
      if (rest.length) chunk(rest.join('\n'))
    } else chunk(x)
  }
  return out.join('')
}

/** HTML → prosty tekst ze znacznikami (dla asystenta SEO i zapisu bez zbędnego HTML). Kolory, kroje i zdjęcia przepadają. */
export function htmlMd(html: string): string {
  if (!isHtml(html)) return html
  return decode(
    html
      .replace(/<li[^>]*>\s*<p[^>]*>/gi, '<li>')
      .replace(/<\/p>\s*<\/li>/gi, '</li>')
      .replace(/<ul class="prose-list--check">([\s\S]*?)<\/ul>/gi, (_, x: string) => `<ul>${x.replace(/<li>/g, '<li>✅ ')}</ul>`)
      .replace(/<li[^>]*>(?!✅ )/gi, '- ')
      .replace(/<li>/gi, '')
      .replace(/<\/li>/gi, '\n')
      .replace(/<h2[^>]*>/gi, '## ')
      .replace(/<h[34][^>]*>/gi, '### ')
      .replace(/<(strong|b)>/gi, '**')
      .replace(/<\/(strong|b)>/gi, '**')
      .replace(/<\/?em>/gi, '*')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h[2-4]|ul|ol|blockquote|div)>/gi, '\n\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Wielkość najdłuższego słowa (w em) — do dopasowania ogromnych tytułów, żeby słowo nigdy się nie łamało. */
export function wordEm(s: string): number {
  let max = 0
  for (const w of plain(s).replace(/\*/g, '').split(/[\s-]+/)) {
    let n = 0
    for (const c of w) n += /[mwMW]/.test(c) ? 0.9 : c !== c.toLowerCase() ? 0.68 : /[iljt.,'!]/.test(c) ? 0.34 : 0.57
    max = Math.max(max, n)
  }
  return Math.round(Math.max(1, max) * 100) / 100
}

/** Nowy tekst bez formatowania + zdjęcia ze starej treści, wstawione mniej więcej w tych samych miejscach. */
export function keepImages(old: string, md: string): string {
  const imgs = isHtml(old) ? [...old.matchAll(/<img[^>]*>/gi)] : []
  if (!imgs.length) return md
  const parts = mdHtml(md, true).match(/<(p|h[2-4]|ul)[\s>][\s\S]*?<\/\1>/g) ?? []
  const n = parts.length
  ;[...imgs].reverse().forEach((m) => {
    let i = Math.round((m.index / old.length) * n)
    if (i > 0 && parts[i - 1]?.startsWith('<h')) i++
    parts.splice(Math.min(i, n), 0, m[0])
  })
  return parts.join('')
}

/* ───────── tłumaczenie ───────── */
const LIMIT = 4500
/** Dzieli tekst na części (granice akapitów) i zamienia znaczniki HTML na krótkie [[n]], żeby model ich nie ruszał. */
export function forTranslation(s: string): { parts: string[]; join: (out: string[]) => string; segments: () => { texts: string[]; join: (out: string[]) => string } } {
  const html = isHtml(s)
  const blocks = html ? s.split(/(?<=<\/(?:p|h[2-4]|ul|ol|blockquote)>)(?!<\/)/) : s.split(/(?<=\n\n)/)
  const raw: string[] = []
  for (const b of blocks) {
    if (raw.length && raw[raw.length - 1].length + b.length <= LIMIT) raw[raw.length - 1] += b
    else raw.push(b)
  }
  const tags: string[] = []
  const parts = html ? raw.map((p) => p.replace(/<[^>]*>/g, (t) => `[[${tags.push(t) - 1}]]`)) : raw
  return {
    parts,
    join: (out) => {
      if (!html) return out.map((x, i) => x.trim() + (parts[i].match(/\n+$/)?.[0] ?? '')).join('')
      const t = out.join('')
      const ids = [...t.matchAll(/\[\[(\d+)\]\]/g)].map((m) => Number(m[1]))
      // brakuje znacznika albo zmieniła się kolejność → nie ryzykujemy, tłumaczymy sam tekst między znacznikami
      if (ids.length !== tags.length || ids.some((x, i) => x !== i)) throw new Error('tags')
      return cleanHtml(t.replace(/<[^>]*>/g, '').replace(/\[\[(\d+)\]\]/g, (_, i) => tags[Number(i)]))
    },
    segments: () => {
      const pieces = s.split(/(<[^>]*>)/)
      const idx = pieces.map((_, i) => i).filter((i) => i % 2 === 0 && /\p{L}/u.test(decode(pieces[i])))
      return {
        texts: idx.map((i) => decode(pieces[i])),
        join: (out) => {
          const p = [...pieces]
          idx.forEach((i, k) => (p[i] = `${/^\s/.test(pieces[i]) ? ' ' : ''}${esc(out[k].trim())}${/\s$/.test(pieces[i]) ? ' ' : ''}`))
          return cleanHtml(p.join(''))
        },
      }
    },
  }
}
