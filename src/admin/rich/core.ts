// Edytor tekstu: rozszerzenia, zamiana „zapis ↔ edytor” i most do wyboru zdjęć (inny w panelu, inny w podglądzie strony).
import { Editor, Extension, Mark, Node, mergeAttributes, type Extensions } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { BulletList } from '@tiptap/extension-list'
import Link, { isAllowedUri } from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontFamily, FontSize, LineHeight, TextStyle } from '@tiptap/extension-text-style'
import { Selection } from '@tiptap/extensions'
import { cleanHtml, htmlMd, inlineHtml, isHtml, mdHtml, plain, safeHref } from '../../lib/rt'

export type Kind = 'inline' | 'block'

/* ───────── środowisko: panel albo podgląd w ramce ───────── */
export const env: {
  pickImage: () => Promise<string | null>
  img: (ref: string) => string
  pages: () => { id: string; label: string }[]
  /** skala ramki podglądu: dymek rysujemy w naturalnej wielkości */
  scale: number
} = { pickImage: async () => null, img: (r) => r, pages: () => [], scale: 1 }

const flushers = new Set<() => void>()
export const onFlush = (f: () => void) => (flushers.add(f), () => void flushers.delete(f))
/** Dosyła niezapisane jeszcze znaki (przed „Zapisz”). */
export const flushAll = () => flushers.forEach((f) => f())

/* ───────── zapis ↔ edytor ───────── */
export const toEditor = (v: string, kind: Kind): string => (isHtml(v) ? cleanHtml(v, { inline: kind === 'inline' }) : kind === 'inline' ? inlineHtml(v) : mdHtml(v, true))

/** HTML z edytora → zapis. Jeśli nic nie ginie, zostaje zwykły tekst ze znacznikami (czytelny dla SEO, tłumaczeń i starych pól). */
export function fromEditor(html: string, kind: Kind): string {
  const inline = kind === 'inline'
  const h = cleanHtml(html, { inline })
    .replace(/ {2}/g, ' \u00a0')
    .replace(/ (?=<\/(?:p|h[2-4])>)/g, '')
    .replace(/(?:<p[^>]*><\/p>)+$/, '')
    .replace(/(?:<br>|\s)+$/, '')
  if (!plain(inline ? `<p>${h}</p>` : h).trim() && !/<(img|hr|div)/.test(h)) return ''
  const md = htmlMd(inline ? `<p>${h}</p>` : h)
  if (!isHtml(md) && toEditor(md, kind) === h) return md
  return isHtml(h) ? h : `<p>${h}</p>`
}

/* ───────── rozszerzenia ───────── */
const InlineDoc = Node.create({ name: 'doc', topNode: true, content: 'paragraph' })
const EnterBreak = Extension.create({
  name: 'enterBreak',
  addKeyboardShortcuts() {
    return { Enter: () => this.editor.commands.setHardBreak() }
  },
})
/** Akcent: w nagłówkach kolor wyróżnienia marki (dawne *gwiazdki*). */
const Accent = Mark.create({ name: 'accent', parseHTML: () => [{ tag: 'em' }], renderHTML: ({ HTMLAttributes }) => ['em', HTMLAttributes, 0] })
const Italic = Mark.create({
  name: 'italic',
  parseHTML: () => [{ tag: 'i' }, { style: 'font-style=italic' }],
  renderHTML: ({ HTMLAttributes }) => ['i', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { 'Mod-i': () => this.editor.commands.toggleMark(this.name) }
  },
})
const CheckList = BulletList.extend({
  addAttributes() {
    return { check: { default: false, parseHTML: (el) => el.classList.contains('prose-list--check'), renderHTML: (a) => (a.check ? { class: 'prose-list--check' } : {}) } }
  },
})
const Spacer = Node.create({
  name: 'spacer',
  group: 'block',
  atom: true,
  addAttributes: () => ({ h: { default: 32, parseHTML: (el) => Number(el.getAttribute('data-sp')) || 32, renderHTML: (a) => ({ 'data-sp': a.h, style: `height:${a.h}px` }) } }),
  parseHTML: () => [{ tag: 'div[data-sp]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes],
})
const image = (inline: boolean) =>
  Node.create({
    name: 'rtImage',
    group: inline ? 'inline' : 'block',
    inline,
    atom: true,
    draggable: true,
    addAttributes() {
      const a = (name: string, def: unknown) => ({ default: def, parseHTML: (el: HTMLElement) => el.getAttribute(name) ?? def, renderHTML: () => ({}) })
      return { ref: a('data-ref', ''), w: a('data-w', '100'), al: a('data-al', 'center'), alt: a('alt', '') }
    },
    parseHTML: () => [{ tag: 'img[data-ref]' }],
    renderHTML: ({ node }) => ['img', mergeAttributes({ 'data-ref': node.attrs.ref, 'data-w': node.attrs.w, 'data-al': node.attrs.al, alt: node.attrs.alt, class: 'rt-img', style: `--w:${node.attrs.w}%`, src: env.img(node.attrs.ref) })],
  })
const SmartLink = Link.extend({ inclusive: false })

export function extensions(kind: Kind, nolink: boolean): Extensions {
  const inline = kind === 'inline'
  const off = false as const
  return [
    StarterKit.configure({
      document: inline ? off : undefined,
      heading: inline ? off : { levels: [2, 3, 4] },
      blockquote: inline ? off : undefined,
      bulletList: off,
      orderedList: inline ? off : undefined,
      listItem: inline ? off : undefined,
      listKeymap: inline ? off : undefined,
      horizontalRule: inline ? off : undefined,
      italic: off,
      link: off,
      code: off,
      codeBlock: off,
      trailingNode: off,
    }),
    ...(inline ? [InlineDoc, EnterBreak] : [CheckList, TextAlign.configure({ types: ['heading', 'paragraph'] }), Spacer]),
    image(inline),
    Accent,
    Italic,
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    BackgroundColor,
    LineHeight,
    Selection,
    ...(nolink ? [] : [SmartLink.configure({ openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', isAllowedUri: (u, c) => /^page:/.test(u) || !!isAllowedUri(u, c.protocols), HTMLAttributes: { target: null, rel: null, class: null } })]),
  ]
}

export function createEditor(o: { el: HTMLElement; value: string; kind: Kind; nolink?: boolean; editable?: boolean; label?: string; onChange: () => void; onBlur?: (e: FocusEvent) => void }) {
  return new Editor({
    element: o.el,
    extensions: extensions(o.kind, Boolean(o.nolink)),
    content: toEditor(o.value, o.kind),
    editable: o.editable ?? true,
    injectCSS: true,
    parseOptions: { preserveWhitespace: true },
    editorProps: {
      attributes: { class: `rte__pm ${o.kind === 'block' ? 'rt' : ''}`, ...(o.label ? { 'aria-label': o.label } : {}), role: 'textbox', 'aria-multiline': 'true' },
      // treść wklejana z Worda czy stron: zostają nagłówki, listy, linki i pogrubienia, bez obcych kolorów i krojów
      transformPastedHTML: (h) => (h.includes('data-pm-slice') ? h : cleanHtml(h, { inline: o.kind === 'inline' }).replace(/<span[^>]*>|<\/span>/g, '').replace(/ style="[^"]*"/g, '')),
    },
    onUpdate: o.onChange,
    onBlur: ({ event }) => o.onBlur?.(event),
  })
}

/** „ohtargi.pl” → https://ohtargi.pl, adres e-mail → mailto:, numer → tel:. */
export function normalizeUrl(v: string): string {
  const s = v.trim()
  if (!s) return ''
  if (/^(https?:|mailto:|tel:|page:|#|\/)/i.test(s)) return safeHref(s)
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(s)) return `mailto:${s}`
  if (/^\+?[\d\s()-]{7,}$/.test(s)) return `tel:${s.replace(/[^\d+]/g, '')}`
  return /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(s) ? `https://${s}` : ''
}
