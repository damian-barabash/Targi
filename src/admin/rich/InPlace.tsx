// Edycja tekstu wprost na stronie (podgląd w edytorze). Do pierwszego kliknięcia to zwykły HTML, edytor powstaje dopiero wtedy.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import type { Editor } from '@tiptap/core'
import { useLocale } from '../../components/ui'
import { showHtml, type EditTextProps } from '../../blocks/edit'
import { hasBlocks, inlineHtml, isHtml, mdHtml } from '../../lib/rt'
import Bubble from './Bubble'
import { createEditor, fromEditor, onFlush, type Kind } from './core'
import './rich.css'

export default function InPlace(p: EditTextProps) {
  return p.kind === 'plain' ? <PlainText {...p} /> : <RichText {...p} kind={p.kind} />
}

/** Pola bez formatowania (imię, kwota, nazwa używana w e-mailach). */
function PlainText({ as: T, className = '', style, role, value, save }: EditTextProps) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el && el.innerText !== value) el.innerText = value
  }, [value])
  return (
    <T
      ref={ref as never}
      className={`${className} e-txt e-multi`}
      style={style}
      data-r={role}
      data-ph="Wpisz tekst"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={() => {
        const v = (ref.current?.innerText ?? '').replace(/\n+$/, '')
        if (v !== value) save(v)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          ref.current?.blur()
        }
        if (e.key === ' ' && T === 'summary') e.stopPropagation()
      }}
    />
  )
}

type Spot = { a: { left: number; top: number }; b?: { left: number; top: number } } | null

function RichText({ as: T, className = '', style, role, value, kind, nolink, save }: EditTextProps & { kind: Kind }) {
  const l = useLocale()
  const [spot, setSpot] = useState<Spot | 'key'>(null)
  const [mine, setMine] = useState<string | null>(null)
  const shown = mine ?? value
  useEffect(() => setMine(null), [value])
  const block = kind === 'block'

  if (spot)
    return (
      <Live
        key="live"
        tag={T}
        className={className}
        style={style}
        role={role}
        value={shown}
        kind={kind}
        nolink={nolink}
        spot={spot}
        save={(v) => {
          setMine(v)
          save(v)
        }}
        done={() => setSpot(null)}
      />
    )
  const html = isHtml(shown) ? showHtml(shown, l, { inline: !block, nolink }) : block ? mdHtml(shown, true) : inlineHtml(shown)
  const start = (e: MouseEvent) => {
    // zaznaczenie myszą od razu przechodzi do edytora
    const s = window.getSelection()
    const r = s && !s.isCollapsed && s.rangeCount ? [...s.getRangeAt(0).getClientRects()] : []
    const f = r[0], z = r[r.length - 1]
    setSpot(f && z ? { a: { left: f.left + 1, top: f.top + f.height / 2 }, b: { left: z.right - 1, top: z.top + z.height / 2 } } : { a: { left: e.clientX, top: e.clientY } })
  }
  return (
    <T
      key="static"
      className={`${className} e-txt ${block && (isHtml(shown) ? hasBlocks(shown) : true) ? 'rt' : ''}`}
      style={style}
      data-r={role}
      data-ph="Wpisz tekst"
      tabIndex={0}
      onClick={start}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault()
          setSpot('key')
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function Live({ tag: T, className, style, role, value, kind, nolink, spot, save, done }: { tag: EditTextProps['as']; className: string; style?: CSSProperties; role?: string; value: string; kind: Kind; nolink?: boolean; spot: Exclude<Spot, null> | 'key'; save: (v: string) => void; done: () => void }) {
  const host = useRef<HTMLElement>(null)
  const [ed, setEd] = useState<Editor | null>(null)
  const last = useRef(value)
  const cb = useRef({ save, done })
  cb.current = { save, done }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let alive = true
    const flush = () => {
      clearTimeout(timer)
      const v = fromEditor(e.getHTML(), kind)
      if (v === last.current) return
      last.current = v
      cb.current.save(v)
    }
    const e = createEditor({
      el: host.current!,
      value,
      kind,
      nolink,
      onChange: () => {
        clearTimeout(timer)
        timer = setTimeout(flush, 250)
      },
      onBlur: flush,
    })
    // koniec edycji: kliknięcie poza tekstem i poza paskiem narzędzi
    const out = (x: PointerEvent) => {
      const t = x.target as Element
      if (host.current?.contains(t) || t.closest?.('[data-rte-ui]')) return
      flush()
      cb.current.done()
    }
    const esc = (x: KeyboardEvent) => {
      if (x.key !== 'Escape' || x.defaultPrevented) return
      flush()
      cb.current.done()
    }
    document.addEventListener('pointerdown', out, true)
    document.addEventListener('keydown', esc)
    const off = onFlush(flush)
    setEd(e)
    requestAnimationFrame(() => {
      if (!alive) return
      const at = (p: { left: number; top: number }) => e.view.posAtCoords(p)?.pos
      const a = spot === 'key' ? undefined : at(spot.a)
      const b = spot === 'key' || !spot.b ? undefined : at(spot.b)
      if (a === undefined) e.commands.focus('end', { scrollIntoView: false })
      else e.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(b !== undefined && b > a ? { from: a, to: b } : a).run()
    })
    return () => {
      alive = false
      flush()
      off()
      document.removeEventListener('pointerdown', out, true)
      document.removeEventListener('keydown', esc)
      e.destroy()
    }
  }, [])

  return (
    <>
      <T ref={host as never} className={`${className} e-txt e-live e-live--${kind} ${T === 'span' ? 'e-live--in' : ''}`} style={style} data-r={role} onKeyDown={(e) => T === 'summary' && e.stopPropagation()} />
      {ed && <Bubble ed={ed} kind={kind} nolink={nolink} always />}
    </>
  )
}
