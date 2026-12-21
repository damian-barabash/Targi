// Edycja „na miejscu”: na stronie publicznej E/Im renderują zwykły tekst i zdjęcie,
// w podglądzie panelu (EditCtx) tekst jest edytowalny, a kliknięcie zdjęcia otwiera bibliotekę mediów.
import { Fragment, createContext, useContext, useEffect, useRef, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { S } from '../content/site'
import type { Locale, T } from '../i18n'
import type { Block } from '../content/types'
import { getIn } from '../lib/path'
import { builtinAr, facePosition, imgMeta, imgSet, imgSrc } from '../lib/img'
import { link } from '../lib/link'
import { URL_RE, cleanHtml, hasBlocks, isHtml, listItem, urlHref, wordEm } from '../lib/rt'
import { useLocale } from '../components/ui'

export type TextKind = 'plain' | 'inline' | 'block'
export type EditTextProps = { as: Tag; className?: string; style?: CSSProperties; role?: string; value: string; kind: TextKind; nolink?: boolean; at: string; save: (v: string) => void }
export type EditApi = {
  set: (path: string, value: unknown) => void
  /** ramka bloku w podglądzie panelu */
  wrap?: (block: Block, index: number, el: ReactNode) => ReactNode
  /** rodzaj pola: bez formatowania / jedna linia / dłuższy tekst */
  kind: (path: string) => TextKind
  /** edytor tekstu na miejscu (tylko w panelu, żeby nie obciążał strony) */
  Text: ComponentType<EditTextProps>
}
export const EditCtx = createContext<EditApi | null>(null)
export const useEdit = () => useContext(EditCtx)

/** Nowe linie → <br>, opcjonalnie adresy WWW i e-maile → linki. */
function lines(s: string, links: boolean, k = ''): ReactNode {
  if (!s.includes('\n') && !(links && s.match(URL_RE))) return s
  return s.split('\n').map((x, i) => (
    <Fragment key={`${k}${i}`}>
      {i > 0 && <br />}
      {links ? x.split(URL_RE).map((u, j) => (j % 2 ? <a key={j} href={urlHref(u)} {...(u.includes('@') && !u.includes('/') ? {} : { target: '_blank', rel: 'noopener' })}>{u}</a> : u)) : x}
    </Fragment>
  ))
}

/** Proste znaczniki: *tekst* → wyróżnienie (akcent w nagłówkach), **tekst** → pogrubienie. */
export function rich(s: string, links = false): ReactNode {
  if (!s.includes('*')) return lines(s, links)
  return s.split(/\*\*([^*]+)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i}>{part}</strong> : part.includes('*') ? <Fragment key={i}>{part.split(/\*([^*]+)\*/g).map((x, j) => (j % 2 ? <em key={j}>{x}</em> : <Fragment key={j}>{lines(x, links)}</Fragment>))}</Fragment> : <Fragment key={i}>{lines(part, links)}</Fragment>,
  )
}

/** HTML z edytora → bezpieczny HTML do pokazania (adresy stron, zdjęcia z biblioteki). */
export function showHtml(s: string, l: Locale, o: { inline?: boolean; nolink?: boolean } = {}): string {
  return cleanHtml(s, {
    ...o,
    href: (h) => link(l, h) || '#',
    img: (ref) => {
      const ar = imgMeta(ref)?.ar || builtinAr(ref)
      return { src: imgSrc(ref), srcset: imgSet(ref), w: ar ? 1600 : undefined, h: ar ? Math.round(1600 / ar) : undefined }
    },
  })
}

/** Krótki tekst wewnątrz przycisku, linku, kafla — z formatowaniem, bez linków w środku. */
export function Rt({ v }: { v: T | string | undefined }) {
  const l = useLocale()
  const s = typeof v === 'string' ? v : (v?.[l] ?? '')
  if (!isHtml(s)) return <>{rich(s)}</>
  return <span dangerouslySetInnerHTML={{ __html: showHtml(s, l, { inline: true, nolink: true }) }} />
}

/** Akapit z treści: zwykłe linie → <p>, kolejne punkty → <ul>. */
function Chunk({ text, className }: { text: string; className?: string }) {
  const out: ReactNode[] = []
  let para: string[] = []
  let list: [boolean, string][] = []
  const flush = () => {
    if (para.length) out.push(<p key={out.length} className={className} data-r="text">{rich(para.join('\n'), true)}</p>)
    if (list.length)
      out.push(
        <ul key={out.length} data-r="text" className={`prose-list ${list.every(([c]) => c) ? 'prose-list--check' : ''}`}>
          {list.map(([, x], i) => <li key={i}>{rich(x, true)}</li>)}
        </ul>,
      )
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
  return <>{out}</>
}

export type Tag = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'div' | 'li' | 'dt' | 'dd' | 'summary' | 'strong'

/** Rola tekstu (tytuł, tytuł pozycji, tekst, nadtytuł) — do niej odnoszą się suwaki w zakładce „Wygląd”. */
export function roleOf(at: string, className = ''): string | undefined {
  if (/(^|\s)band__text/.test(className)) return 'title'
  const k = at.split('.').filter((x) => !/^\d+$/.test(x)).at(-1) ?? ''
  const nested = !at.startsWith('pages.') || /\.props\.\w+\.\d+\./.test(at)
  if (/^(title|headline|ambassadorTitle|othersTitle|quoteTitle)$/.test(k)) return nested ? 'item' : 'title'
  if (/^(name|host|q|k|value|brand)$/.test(k)) return 'item'
  if (/^(eyebrow|kicker|role|hostRole|badge|tier|noteKicker)$/.test(k)) return 'kick'
  if (/^(text|lead|body|bio|desc|hostBio|a|v|othersText|perks|list|note|noteText|caption|meta|claim|excerpt|quoteText|category|badgeSub)$/.test(k)) return 'text'
  return undefined
}

/** Tekst z treści pod ścieżką `at` (pole dwujęzyczne lub zwykły napis). `nolink` = leży w większym linku. */
export function E({ at, as: T = 'span', className, nolink = false }: { at: string; as?: Tag; className?: string; nolink?: boolean }) {
  const l = useLocale()
  const ed = useEdit()
  const raw = getIn(S, at)
  const isT = raw !== null && typeof raw === 'object'
  const text: string = String((isT ? raw[l] : raw) ?? '')
  const r = roleOf(at, className)
  const style = r === 'title' ? ({ '--n': wordEm(/amb__big/.test(className ?? '') ? text.toUpperCase() : text) } as CSSProperties) : undefined
  if (ed) {
    const kind = isT ? ed.kind(at) : 'plain'
    const heading = /^(h\d|summary|strong)$/.test(T)
    const block = kind === 'block' && !heading
    return <ed.Text as={block && (T === 'p' || T === 'span') ? 'div' : T} className={className} style={style} role={r} value={text} kind={kind === 'block' && heading ? 'inline' : kind} nolink={nolink} at={at} save={(v) => ed.set(isT ? `${at}.${l}` : at, v)} />
  }
  if (!text) return null
  if (!isHtml(text)) return <T className={className} style={style} data-r={r}>{rich(text)}</T>
  const block = hasBlocks(text) && !/^(h\d|summary|strong)$/.test(T)
  const Tg = block && (T === 'p' || T === 'span') ? 'div' : T
  return <Tg className={`${className ?? ''}${block ? ' rt' : ''}`.trim() || undefined} style={style} data-r={r} dangerouslySetInnerHTML={{ __html: showHtml(text, l, { inline: !block, nolink }) }} />
}

/** Jeden wspólny obserwator rozmiaru: zdjęcia z ramką twarzy dostają kadr liczony do faktycznej ramki. */
let fitRO: ResizeObserver | null = null
function fitObserver() {
  if (!fitRO && typeof ResizeObserver !== 'undefined')
    fitRO = new ResizeObserver((entries) => {
      for (const e of entries) {
        const img = e.target as HTMLImageElement
        const ar = Number(img.dataset.ar)
        const box = img.dataset.box?.split(' ').map(Number) as [number, number, number, number] | undefined
        const { width, height } = e.contentRect
        if (ar && box?.length === 4 && width && height) img.style.objectPosition = facePosition(ar, box, width, height)
      }
    })
  return fitRO
}

/**
 * Zdjęcie z treści pod ścieżką `at`.
 * • zdjęcia z biblioteki z wykrytymi twarzami kadrują się tak, żeby twarze były całe w każdej proporcji ramki;
 * • `natural` — bez przycinania: zdjęcie w proporcji oryginału (np. zdjęcie artykułu).
 */
export function Im({ at, sizes = '(max-width: 800px) 100vw, 50vw', className, eager = false, alt = '', wide = false, natural = false }: { at: string; sizes?: string; className?: string; eager?: boolean; alt?: string; wide?: boolean; natural?: boolean }) {
  const ed = useEdit()
  const ref = String(getIn(S, at) ?? '')
  const el = useRef<HTMLImageElement>(null)
  const m = ref ? imgMeta(ref) : null
  const fit = !natural && !m?.logo && !!m?.box && m.ar > 0
  useEffect(() => {
    const img = el.current
    const ro = fit && img ? fitObserver() : null
    if (!img || !ro) return
    ro.observe(img)
    return () => ro.unobserve(img)
  }, [fit, ref, m?.box?.join(' ')])
  if (!ref) return ed ? <span className="e-noimg" data-im={at}>Dodaj zdjęcie</span> : null
  // punkt kadru (twarz) z asystenta zdjęć; logotypy dostają proporcję do wyrównania optycznej wielkości
  const style: CSSProperties | undefined = natural
    ? m?.ar
      ? ({ '--ar': m.ar } as CSSProperties)
      : undefined
    : m
      ? m.logo
        ? ({ '--ar': m.ar } as CSSProperties)
        : { objectPosition: `${m.x}% ${m.y}%` }
      : undefined
  return (
    <img
      ref={el}
      className={`${className ?? ''}${m?.logo ? ' is-logo' : ''}${natural ? ' is-natural' : ''}`.trim() || undefined}
      style={style}
      src={imgSrc(ref)}
      srcSet={imgSet(ref, wide)}
      sizes={sizes}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      decoding="async"
      data-ar={fit ? m!.ar : undefined}
      data-box={fit ? m!.box!.join(' ') : undefined}
      data-im={ed ? at : undefined}
    />
  )
}

/** Dłuższy tekst: akapity rozdzielone pustą linią albo treść z edytora. */
export function Paras({ at, className }: { at: string; className?: string }) {
  const l = useLocale()
  const ed = useEdit()
  const v = getIn(S, at)
  const s: string = String((v !== null && typeof v === 'object' ? v[l] : v) ?? '')
  if (ed) return <ed.Text as="div" className={className} role="text" value={s} kind="block" at={at} save={(x) => ed.set(`${at}.${l}`, x)} />
  if (isHtml(s)) return <div className={`rt ${className ?? ''}`.trim()} data-r="text" dangerouslySetInnerHTML={{ __html: showHtml(s, l) }} />
  return (
    <>
      {s
        .split(/\n{2,}/)
        .filter((x) => x.trim())
        .map((x, i) => {
          const [first, ...rest] = x.split('\n')
          if (first.startsWith('## ') || first.startsWith('### '))
            return (
              <Fragment key={i}>
                {first.startsWith('### ') ? <h3 className="prose-h3">{rich(first.slice(4))}</h3> : <h2 className="h3 prose-h2">{rich(first.slice(3))}</h2>}
                {rest.length > 0 && <Chunk text={rest.join('\n')} className={className} />}
              </Fragment>
            )
          return <Chunk key={i} text={x} className={className} />
        })}
    </>
  )
}
