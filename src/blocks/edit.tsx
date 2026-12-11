// Edycja „na miejscu”: na stronie publicznej E/Im renderują zwykły tekst i zdjęcie,
// w podglądzie panelu (EditCtx) tekst jest edytowalny, a kliknięcie zdjęcia otwiera bibliotekę mediów.
import { Fragment, createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { S } from '../content/site'
import type { Block } from '../content/types'
import { getIn } from '../lib/path'
import { facePosition, imgMeta, imgSet, imgSrc } from '../lib/img'
import { useLocale } from '../components/ui'

export type EditApi = {
  set: (path: string, value: unknown) => void
  /** ramka bloku w podglądzie panelu */
  wrap?: (block: Block, index: number, el: ReactNode) => ReactNode
}
export const EditCtx = createContext<EditApi | null>(null)
export const useEdit = () => useContext(EditCtx)

/** *tekst* → kursywa (akcent w nagłówkach). */
export function rich(s: string): ReactNode {
  if (!s.includes('*')) return s
  // **pogrubienie**, potem *wyróżnienie*
  return s.split(/\*\*([^*]+)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i}>{part}</strong> : part.includes('*') ? <Fragment key={i}>{part.split(/\*([^*]+)\*/g).map((x, j) => (j % 2 ? <em key={j}>{x}</em> : x))}</Fragment> : part,
  )
}

/** Punkt listy: „- ”, „• ”, „* ”, „✅ ”, „✔ ”. Zwraca [czy „ptaszek”, tekst] albo null. */
const LI = /^\s*(?:[-–•*·]|✅|✔️?|☑️?)\s*\t?\s*(.+)$/u
function listItem(line: string): [boolean, string] | null {
  if (/^\s*\*\S/.test(line) || /^\s*[-–]\S/.test(line)) return null // *wyróżnienie*, **pogrubienie** i „-10%” to nie lista
  const m = line.match(LI)
  return m ? [/^\s*(✅|✔|☑)/u.test(line), m[1]] : null
}

/** Akapit z treści: zwykłe linie → <p>, kolejne punkty → <ul>. */
function Chunk({ text, className }: { text: string; className?: string }) {
  const out: ReactNode[] = []
  let para: string[] = []
  let list: [boolean, string][] = []
  const flush = () => {
    if (para.length) out.push(<p key={out.length} className={className}>{rich(para.join('\n'))}</p>)
    if (list.length)
      out.push(
        <ul key={out.length} className={`prose-list ${list.every(([c]) => c) ? 'prose-list--check' : ''}`}>
          {list.map(([, x], i) => <li key={i}>{rich(x)}</li>)}
        </ul>,
      )
    para = []
    list = []
  }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const li = listItem(line)
    if (li) {
      if (para.length) {
        const p = para
        para = []
        out.push(<p key={out.length} className={className}>{rich(p.join('\n'))}</p>)
      }
      list.push(li)
    } else {
      if (list.length) flush()
      para.push(line)
    }
  }
  flush()
  return <>{out}</>
}

type Tag = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'div' | 'li' | 'dt' | 'dd' | 'summary' | 'strong'

/** Tekst z treści pod ścieżką `at` (pole dwujęzyczne lub zwykły napis). */
export function E({ at, as: T = 'span', className, multiline = false }: { at: string; as?: Tag; className?: string; multiline?: boolean }) {
  const l = useLocale()
  const ed = useEdit()
  const raw = getIn(S, at)
  const isT = raw !== null && typeof raw === 'object'
  const text: string = String((isT ? raw[l] : raw) ?? '')
  if (!ed) return text ? <T className={className}>{rich(text)}</T> : null
  return <Editable T={T} className={className} text={text} multiline={multiline} at={at} save={(v) => ed.set(isT ? `${at}.${l}` : at, v)} />
}

function Editable({ T, className, text, multiline, at, save }: { T: Tag; className?: string; text: string; multiline: boolean; at: string; save: (v: string) => void }) {
  // *wyróżnienie* widać jako kursywę, a podczas pisania — jako gwiazdki
  const [raw, setRaw] = useState(false)
  return (
    <T
      className={`${className ?? ''} e-txt`}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      data-ph="Wpisz tekst…"
      data-e={at}
      onFocus={() => text.includes('*') && setRaw(true)}
      onBlur={(e) => {
        const v = e.currentTarget.innerText.replace(/\u00a0/g, ' ').trim()
        setRaw(false)
        if (v !== text) save(v)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !multiline)) {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === 'Enter') {
          e.preventDefault()
          document.execCommand('insertLineBreak')
        }
      }}
      onPaste={(e) => {
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
      }}
    >
      {raw || multiline ? text : rich(text)}
    </T>
  )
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

/** Dłuższy tekst: akapity rozdzielone pustą linią. */
export function Paras({ at, className }: { at: string; className?: string }) {
  const l = useLocale()
  const ed = useEdit()
  const v = getIn(S, at)
  const s: string = String((v !== null && typeof v === 'object' ? v[l] : v) ?? '')
  if (ed) return <E at={at} as="div" className={`${className ?? ''} e-multi`} multiline />
  return (
    <>
      {s
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((x, i) => {
          const [first, ...rest] = x.split('\n')
          if (first.startsWith('## ') || first.startsWith('### '))
            return (
              <Fragment key={i}>
                {first.startsWith('### ') ? <h3 className="prose-h3">{first.slice(4)}</h3> : <h2 className="h3 prose-h2">{first.slice(3)}</h2>}
                {rest.length > 0 && <Chunk text={rest.join('\n')} className={className} />}
              </Fragment>
            )
          return <Chunk key={i} text={x} className={className} />
        })}
    </>
  )
}
