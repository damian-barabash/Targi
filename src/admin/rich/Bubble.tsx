// Dymek z narzędziami nad zaznaczonym tekstem (jak w Wordzie).
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/core'
import Toolbar from './Toolbar'
import { env, type Kind } from './core'

/** `always` = pokazuj też bez zaznaczenia (na stronie nie ma stałego paska). */
export default function Bubble({ ed, kind, nolink, always }: { ed: Editor; kind: Kind; nolink?: boolean; always?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [n, tick] = useReducer((x: number) => x + 1, 0)
  const down = useRef(false)

  useEffect(() => {
    const t = () => tick()
    const press = (e: PointerEvent) => {
      down.current = e.type === 'pointerdown' && ed.view.dom.contains(e.target as globalThis.Node)
      if (e.type === 'pointerup') setTimeout(t, 0)
    }
    ed.on('transaction', t)
    ed.on('focus', t)
    ed.on('blur', t)
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('pointerup', press, true)
    window.addEventListener('scroll', t, true)
    window.addEventListener('resize', t)
    return () => {
      ed.off('transaction', t)
      ed.off('focus', t)
      ed.off('blur', t)
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('pointerup', press, true)
      window.removeEventListener('scroll', t, true)
      window.removeEventListener('resize', t)
    }
  }, [ed])

  const inside = Boolean(box.current?.contains(document.activeElement))
  const { from, to, empty } = ed.state.selection
  const show = !ed.isDestroyed && ed.isEditable && (ed.isFocused || inside) && (always || !empty) && !down.current

  useLayoutEffect(() => {
    if (!show || !box.current) return
    const z = 1 / env.scale
    const r = box.current.getBoundingClientRect()
    const a = ed.view.coordsAtPos(from)
    const b = ed.view.coordsAtPos(to)
    const host = ed.view.dom.getBoundingClientRect()
    const top = always && empty ? host.top : Math.min(a.top, b.top)
    const bottom = always && empty ? host.bottom : Math.max(a.bottom, b.bottom)
    const gap = 10 * z
    const cx = empty && always ? host.left + Math.min(host.width, r.width) / 2 : a.top === b.top ? (a.left + b.left) / 2 : host.left + host.width / 2
    const x = Math.max(8, Math.min(window.innerWidth - r.width - 8, cx - r.width / 2))
    const y = top - r.height - gap > 8 ? top - r.height - gap : Math.min(window.innerHeight - r.height - 8, bottom + gap)
    setPos((p) => (p && Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1 ? p : { x, y }))
  }, [show, from, to, empty, n])

  if (!show) return null
  const z = 1 / env.scale
  return createPortal(
    <div ref={box} className="rbub" data-rte-ui style={{ left: pos?.x ?? -9999, top: pos?.y ?? 0, transform: `scale(${z})`, transformOrigin: '0 0' }}>
      <Toolbar ed={ed} kind={kind} nolink={nolink} />
    </div>,
    document.body,
  )
}
