// Pasek narzędzi edytora tekstu (ten sam w panelu i w dymku nad zaznaczeniem).
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import { FONTS, SYSTEM_FONTS, fontName, fontStack } from '../../lib/fonts'
import { env, normalizeUrl, type Kind } from './core'

const ICO: Record<string, string> = {
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h7M7 19h7M14 5l-4 14',
  under: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  strike: 'M4 12h16M16.500 7.500C16 5.600 14.300 4.500 12 4.500c-2.600 0-4.500 1.300-4.500 3.500 0 1.200.6 2.200 2 3M8 16c.5 2 2 3.500 4.300 3.500 2.700 0 4.700-1.300 4.700-3.700 0-.7-.2-1.300-.5-1.800',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.500 9.500h.01',
  ul: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01',
  ol: 'M10 6h10M10 12h10M10 18h10M4 5l1.500-1v4M4 14.500c0-1.500 2.500-1.500 2.500 0 0 1-2.500 2-2.500 3h2.500',
  check: 'M11 6h9M11 12h9M11 18h9M3.500 6l1.500 1.500L7.500 5M3.500 17l1.500 1.500L7.500 16',
  quote: 'M5 7h5v6a4 4 0 0 1-4 4M14 7h5v6a4 4 0 0 1-4 4',
  left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  justify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  clear: 'M6 5h12M12 5l-2 14M4 4l16 16',
  space: 'M4 10v5h16v-5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  down: 'M7 10l5 5 5-5',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
}
const Ico = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICO[d]} />
  </svg>
)
const COLORS = ['#2b2725', '#5a524d', '#847a73', '#ffffff', '#fff2e9', '#80122f', '#a8324f', '#d9a5ad', '#b8892f', '#15803d', '#1d5fae', '#c2281d']
const MARKS = ['#fff2e9', '#f2ece4', '#f6dfe2', '#fdf0b5', '#dcefdc', '#dbe8f7', '#80122f', '#2b2725']
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96, 120]

/** Rozwijane okienko; kliknięcia w środku nie zabierają zaznaczenia z tekstu. */
function Pop({ label, title, on, wide, children }: { label: ReactNode; title: string; on?: boolean; wide?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !box.current?.contains(e.target as globalThis.Node) && setOpen(false)
    document.addEventListener('pointerdown', out, true)
    return () => document.removeEventListener('pointerdown', out, true)
  }, [open])
  return (
    <div
      className="rtb__pop"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button type="button" className={`rtb__b ${wide ? 'rtb__b--wide' : ''} ${on || open ? 'on' : ''}`} title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        {label}
        <Ico d="down" />
      </button>
      {open && <div className="rtb__menu">{children(() => setOpen(false))}</div>}
    </div>
  )
}

function LinkForm({ ed, close }: { ed: Editor; close: () => void }) {
  const cur: string = ed.getAttributes('link').href ?? ''
  const [v, setV] = useState(cur.startsWith('page:') ? '' : cur)
  const [err, setErr] = useState('')
  const pages = env.pages()
  const apply = (href: string) => {
    if (!href) return setErr('Wpisz adres, np. ohtargi.pl, e-mail albo numer telefonu.')
    const c = ed.chain().focus()
    if (ed.state.selection.empty && !cur) c.insertContent({ type: 'text', text: v.trim() || pages.find((p) => href.startsWith(`page:${p.id}`))?.label || href, marks: [{ type: 'link', attrs: { href } }] }).run()
    else c.extendMarkRange('link').setLink({ href }).run()
    close()
  }
  return (
    <div className="rtb__form">
      <label>
        Adres
        <input
          autoFocus
          value={v}
          placeholder="https://… , e-mail lub telefon"
          onChange={(e) => (setV(e.target.value), setErr(''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              apply(normalizeUrl(v))
            }
          }}
        />
      </label>
      {err && <small className="rtb__err">{err}</small>}
      {pages.length > 0 && (
        <label>
          albo strona serwisu
          <select value={cur.startsWith('page:') ? cur.slice(5).replace(/[?#].*/, '') : ''} onChange={(e) => e.target.value && apply(`page:${e.target.value}`)}>
            <option value="">wybierz…</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="rtb__row">
        <button type="button" className="rtb__ok" onClick={() => apply(normalizeUrl(v))}>
          {cur ? 'Zmień link' : 'Wstaw link'}
        </button>
        {cur && (
          <button type="button" className="rtb__no" onClick={() => (ed.chain().focus().extendMarkRange('link').unsetLink().run(), close())}>
            Usuń link
          </button>
        )}
      </div>
    </div>
  )
}

const Swatches = ({ list, cur, set, clear }: { list: string[]; cur: string; set: (c: string) => void; clear: () => void }) => (
  <div className="rtb__sw">
    {list.map((c) => (
      <button key={c} type="button" style={{ background: c }} className={cur === c ? 'on' : ''} title={c} aria-label={`Kolor ${c}`} onClick={() => set(c)} />
    ))}
    <label className="rtb__any" title="Dowolny kolor">
      <input type="color" value={/^#[\da-f]{6}$/i.test(cur) ? cur : '#80122f'} onChange={(e) => set(e.target.value)} />
    </label>
    <button type="button" className="rtb__txt" onClick={clear}>
      Domyślny
    </button>
  </div>
)

const B = ({ i, t, on, f, off }: { i: string; t: string; on?: boolean; f: () => void; off?: boolean }) => (
  <button type="button" className={`rtb__b ${on ? 'on' : ''}`} title={t} aria-label={t} aria-pressed={on} disabled={off} onClick={f}>
    <Ico d={i} />
  </button>
)

export default function Toolbar({ ed, kind, nolink }: { ed: Editor; kind: Kind; nolink?: boolean }) {
  const [, tick] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    ed.on('transaction', tick)
    return () => void ed.off('transaction', tick)
  }, [ed])
  const c = () => ed.chain().focus()
  const st = ed.getAttributes('textStyle')
  // bez własnej wielkości: pokazujemy tę, którą widać
  const px = (() => {
    const own = parseFloat(st.fontSize)
    if (own) return Math.round(own)
    try {
      const n = ed.view.domAtPos(ed.state.selection.from).node
      const el = n.nodeType === 3 ? n.parentElement : (n as HTMLElement)
      return Math.round(parseFloat(getComputedStyle(el!).fontSize)) || 16
    } catch {
      return 16
    }
  })()
  const size = (n: number) => {
    const v = Math.min(240, Math.max(8, Math.round(n)))
    const x = c()
    // bez zaznaczenia zmieniamy cały akapit
    if (ed.state.selection.empty) x.selectParentNode().setFontSize(`${v}px`).setTextSelection(ed.state.selection.from).run()
    else x.setFontSize(`${v}px`).run()
  }
  const step = (d: 1 | -1) => size(d > 0 ? (SIZES.find((x) => x > px) ?? px + 10) : ([...SIZES].reverse().find((x) => x < px) ?? px - 1))
  const font = fontName(st.fontFamily ?? '')
  const pickImage = async () => {
    const ref = await env.pickImage()
    if (ref) c().insertContent({ type: 'rtImage', attrs: { ref, w: kind === 'inline' ? '30' : '100', al: 'center' } }).run()
  }

  if (ed.isActive('rtImage')) {
    const a = ed.getAttributes('rtImage')
    const up = (x: Record<string, string>) => ed.chain().updateAttributes('rtImage', x).run()
    return (
      <div className="rtb" data-rte-ui onMouseDown={(e) => !/INPUT|SELECT/.test((e.target as HTMLElement).tagName) && e.preventDefault()}>
        <span className="rtb__lab">Zdjęcie</span>
        {['25', '33', '50', '75', '100'].map((w) => (
          <button key={w} type="button" className={`rtb__b rtb__b--t ${String(a.w) === w ? 'on' : ''}`} onClick={() => up({ w })}>
            {w}%
          </button>
        ))}
        {kind === 'block' && (
          <>
            <i className="rtb__sep" />
            <B i="left" t="Po lewej, tekst obok" on={a.al === 'left'} f={() => up({ al: 'left' })} />
            <B i="center" t="Na środku" on={a.al === 'center'} f={() => up({ al: 'center' })} />
            <B i="right" t="Po prawej, tekst obok" on={a.al === 'right'} f={() => up({ al: 'right' })} />
          </>
        )}
        <i className="rtb__sep" />
        <input className="rtb__alt" value={a.alt} placeholder="Opis zdjęcia (dla Google)" onChange={(e) => up({ alt: e.target.value })} />
        <B
          i="image"
          t="Zmień zdjęcie"
          f={async () => {
            const ref = await env.pickImage()
            if (ref) up({ ref })
          }}
        />
        <B i="trash" t="Usuń zdjęcie" f={() => c().deleteSelection().run()} />
      </div>
    )
  }

  return (
    <div className="rtb" data-rte-ui onMouseDown={(e) => !/INPUT|SELECT|OPTION/.test((e.target as HTMLElement).tagName) && e.preventDefault()}>
      {kind === 'block' && (
        <Pop title="Styl akapitu" wide label={<span>{ed.isActive('heading', { level: 2 }) ? 'Śródtytuł' : ed.isActive('heading', { level: 3 }) ? 'Mniejszy' : ed.isActive('heading', { level: 4 }) ? 'Mały' : 'Akapit'}</span>}>
          {(close) => (
            <div className="rtb__list">
              <button type="button" onClick={() => (c().setParagraph().run(), close())}>
                Akapit
              </button>
              {([[2, 'Śródtytuł', 20], [3, 'Mniejszy śródtytuł', 17], [4, 'Mały śródtytuł', 15]] as const).map(([l, n, s]) => (
                <button key={l} type="button" style={{ fontSize: s, fontWeight: 700 }} onClick={() => (c().setHeading({ level: l }).run(), close())}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </Pop>
      )}
      <Pop title="Krój pisma" wide on={!!font} label={<span style={{ fontFamily: font ? (fontStack(font) ?? undefined) : undefined }}>{font || 'Krój strony'}</span>}>
        {(close) => (
          <div className="rtb__list rtb__list--fonts">
            <button type="button" className={font ? '' : 'on'} onClick={() => (c().unsetFontFamily().run(), close())}>
              Krój strony (Archivo)
            </button>
            {[...FONTS, ...SYSTEM_FONTS].map((f) => (
              <button key={f.name} type="button" className={font === f.name ? 'on' : ''} style={{ fontFamily: fontStack(f.name)! }} onClick={() => (c().setFontFamily(f.name).run(), close())}>
                {f.name}
              </button>
            ))}
          </div>
        )}
      </Pop>
      <span className="rtb__size">
        <button type="button" className="rtb__b rtb__b--t" title="Mniejszy tekst" aria-label="Mniejszy tekst" onClick={() => step(-1)}>
          A<small>−</small>
        </button>
        <Pop title="Wielkość tekstu" label={<span>{px}</span>} on={Boolean(st.fontSize)}>
          {(close) => (
            <div className="rtb__list rtb__list--n">
              <input type="number" min={8} max={240} defaultValue={px} aria-label="Wielkość w pikselach" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), size(Number(e.currentTarget.value) || px), close())} />
              {SIZES.map((n) => (
                <button key={n} type="button" className={n === px ? 'on' : ''} onClick={() => (size(n), close())}>
                  {n}
                </button>
              ))}
              <button type="button" onClick={() => (c().unsetFontSize().run(), close())}>
                Domyślna
              </button>
            </div>
          )}
        </Pop>
        <button type="button" className="rtb__b rtb__b--t" title="Większy tekst" aria-label="Większy tekst" onClick={() => step(1)}>
          A<small>+</small>
        </button>
      </span>
      <i className="rtb__sep" />
      <B i="bold" t="Pogrubienie (Ctrl/⌘ + B)" on={ed.isActive('bold')} f={() => c().toggleBold().run()} />
      <B i="italic" t="Kursywa (Ctrl/⌘ + I)" on={ed.isActive('italic')} f={() => c().toggleMark('italic').run()} />
      <B i="under" t="Podkreślenie (Ctrl/⌘ + U)" on={ed.isActive('underline')} f={() => c().toggleUnderline().run()} />
      <B i="strike" t="Przekreślenie" on={ed.isActive('strike')} f={() => c().toggleStrike().run()} />
      <Pop title="Kolor tekstu" on={Boolean(st.color)} label={<span className="rtb__ca" style={{ borderColor: st.color || '#1a1a18' }}>A</span>}>
        {(close) => <Swatches list={COLORS} cur={st.color ?? ''} set={(x) => c().setColor(x).run()} clear={() => (c().unsetColor().run(), close())} />}
      </Pop>
      <Pop title="Tło tekstu (zakreślacz)" on={Boolean(st.backgroundColor)} label={<span className="rtb__hl" style={{ background: st.backgroundColor || '#fdf0b5' }}>A</span>}>
        {(close) => <Swatches list={MARKS} cur={st.backgroundColor ?? ''} set={(x) => c().setBackgroundColor(x).run()} clear={() => (c().unsetBackgroundColor().run(), close())} />}
      </Pop>
      <button type="button" className={`rtb__b rtb__b--t ${ed.isActive('accent') ? 'on' : ''}`} title="Akcent: wyróżnienie w kolorze marki" aria-label="Akcent" onClick={() => c().toggleMark('accent').run()}>
        A*
      </button>
      <i className="rtb__sep" />
      {!nolink && (
        <Pop title="Link" on={ed.isActive('link')} label={<Ico d="link" />}>
          {(close) => <LinkForm ed={ed} close={close} />}
        </Pop>
      )}
      <B i="image" t="Wstaw zdjęcie" f={pickImage} />
      {kind === 'block' ? (
        <>
          <Pop title="Wyrównanie i odstęp linii" label={<Ico d={(['center', 'right', 'justify'] as const).find((x) => ed.isActive({ textAlign: x })) ?? 'left'} />}>
            {() => (
              <div className="rtb__form">
                <div className="rtb__row">
                  {([['left', 'Do lewej'], ['center', 'Na środku'], ['right', 'Do prawej'], ['justify', 'Wyjustuj']] as const).map(([a, t]) => (
                    <B key={a} i={a} t={t} on={ed.isActive({ textAlign: a })} f={() => c().setTextAlign(a).run()} />
                  ))}
                </div>
                <label>
                  Odstęp między liniami
                  <select value={st.lineHeight ?? ''} onChange={(e) => (e.target.value ? c().setLineHeight(e.target.value).run() : c().unsetLineHeight().run())}>
                    <option value="">domyślny</option>
                    {['1', '1.15', '1.3', '1.5', '1.75', '2'].map((x) => (
                      <option key={x} value={x}>
                        {x.replace('.', ',')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </Pop>
          <B i="ul" t="Lista punktowana" on={ed.isActive('bulletList', { check: false })} f={() => (ed.isActive('bulletList', { check: true }) ? c().updateAttributes('bulletList', { check: false }).run() : c().toggleBulletList().run())} />
          <B i="check" t="Lista z ptaszkami" on={ed.isActive('bulletList', { check: true })} f={() => (ed.isActive('bulletList', { check: true }) ? c().toggleBulletList().run() : ed.isActive('bulletList') ? c().updateAttributes('bulletList', { check: true }).run() : c().toggleBulletList().updateAttributes('bulletList', { check: true }).run())} />
          <B i="ol" t="Lista numerowana" on={ed.isActive('orderedList')} f={() => c().toggleOrderedList().run()} />
          <B i="quote" t="Wyróżniony cytat" on={ed.isActive('blockquote')} f={() => c().toggleBlockquote().run()} />
          <Pop title="Wstaw odstęp lub linię" label={<Ico d="space" />}>
            {(close) => (
              <div className="rtb__list">
                {([[16, 'Mały odstęp'], [32, 'Średni odstęp'], [64, 'Duży odstęp'], [120, 'Bardzo duży odstęp']] as const).map(([h, n]) => (
                  <button key={h} type="button" onClick={() => (c().insertContent([{ type: 'spacer', attrs: { h } }, { type: 'paragraph' }]).run(), close())}>
                    {n} ({h} px)
                  </button>
                ))}
                <button type="button" onClick={() => (c().setHorizontalRule().run(), close())}>
                  Linia pozioma
                </button>
                <button type="button" onClick={() => (c().insertContent('\u00a0').run(), close())}>
                  Twarda spacja (nie łamie linii)
                </button>
              </div>
            )}
          </Pop>
        </>
      ) : (
        <B i="space" t="Twarda spacja (słowa zostają w jednej linii)" f={() => c().insertContent('\u00a0').run()} />
      )}
      <i className="rtb__sep" />
      <B i="clear" t="Usuń formatowanie" f={() => (kind === 'block' ? c().unsetAllMarks().clearNodes().run() : c().unsetAllMarks().run())} />
      <B i="undo" t="Cofnij" off={!ed.can().undo()} f={() => c().undo().run()} />
      <B i="redo" t="Ponów" off={!ed.can().redo()} f={() => c().redo().run()} />
    </div>
  )
}
