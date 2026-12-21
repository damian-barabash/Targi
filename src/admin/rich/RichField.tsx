// Pole tekstowe w formularzach panelu: pasek narzędzi na górze + dymek nad zaznaczeniem.
import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import Bubble from './Bubble'
import Toolbar from './Toolbar'
import { createEditor, flushAll, fromEditor, onFlush, toEditor, type Kind } from './core'
import './rich.css'

export default function RichField({ value, onChange, kind, nolink, placeholder, editable = true, label }: { value: string; onChange: (v: string) => void; kind: Kind; nolink?: boolean; placeholder?: string; editable?: boolean; label?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [ed, setEd] = useState<Editor | null>(null)
  const [focus, setFocus] = useState(false)
  const last = useRef(value)
  const cb = useRef(onChange)
  cb.current = onChange

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => {
      if (timer === undefined) return
      clearTimeout(timer)
      timer = undefined
      const v = fromEditor(e.getHTML(), kind)
      if (v === last.current) return
      last.current = v
      cb.current(v)
    }
    const e = createEditor({
      el: host.current!,
      value: last.current,
      kind,
      nolink,
      label,
      onChange: () => {
        clearTimeout(timer)
        timer = setTimeout(flush, 200)
      },
      onBlur: flush,
    })
    const off = onFlush(flush)
    setEd(e)
    return () => {
      flush()
      off()
      e.destroy()
      setEd(null)
    }
  }, [kind, nolink])

  // zmiana z zewnątrz: język, tłumaczenie, cofnięcie, asystent SEO
  useEffect(() => {
    if (!ed || value === last.current) return
    last.current = value
    ed.commands.setContent(toEditor(value, kind), { emitUpdate: false, parseOptions: { preserveWhitespace: true } })
  }, [value, ed, kind])
  useEffect(() => void ed?.setEditable(editable, false), [ed, editable])

  return (
    <div
      className={`rf rf--${kind} ${focus ? 'rf--on' : ''}`}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) return
        flushAll()
        setFocus(false)
      }}
    >
      {ed && editable && (kind === 'block' || focus) && <Toolbar ed={ed} kind={kind} nolink={nolink} />}
      <div className="rf__in">
        {!value && placeholder && <span className="rf__ph">{placeholder}</span>}
        <div ref={host} className="rf__host" />
      </div>
      {ed && editable && <Bubble ed={ed} kind={kind} nolink={nolink} />}
    </div>
  )
}
