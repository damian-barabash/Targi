// Kroje pisma do wyboru w edytorze. Pliki leżą na naszej domenie (public/fonts), bez Google Fonts.
// Na stronę trafiają @font-face tylko tych krojów, których naprawdę użyto w treści.
import gen from './fonts.gen.json'
import { S } from '../content/site'

type Gen = { name: string; cat: string; faces: [string, number, string, number][] }
export const FONTS = gen.fonts as unknown as Gen[]
export const SYSTEM_FONTS = [
  { name: 'Arial', cat: 'sans' },
  { name: 'Georgia', cat: 'serif' },
  { name: 'Times New Roman', cat: 'serif' },
]
const ALL = new Map([...FONTS, ...SYSTEM_FONTS].map((f) => [f.name.toLowerCase(), f]))
const FALL: Record<string, string> = { sans: 'system-ui,sans-serif', serif: 'Georgia,serif', cursive: 'cursive' }

/** Nazwa kroju → bezpieczna wartość font-family albo null (krój spoza listy). */
export function fontStack(name: string): string | null {
  const f = ALL.get(name.split(',')[0].replace(/["']/g, '').trim().toLowerCase())
  return f ? `'${f.name}',${FALL[f.cat]}` : null
}
export const fontName = (v: string) => ALL.get(v.split(',')[0].replace(/["']/g, '').trim().toLowerCase())?.name ?? ''

const css = (list: Gen[]) =>
  list
    .flatMap((f) => f.faces.map(([file, r, w, it]) => `@font-face{font-family:'${f.name}';font-style:${it ? 'italic' : 'normal'};font-weight:${w};font-display:swap;src:url(${import.meta.env.BASE_URL}fonts/${file}) format('woff2');unicode-range:${gen.ranges[r]}}`))
    .join('')
export const allFontsCss = () => css(FONTS)

let cache: string | null = null
/** @font-face krojów użytych w opublikowanej treści. */
export function usedFontsCss(): string {
  if (cache !== null) return cache
  const s = JSON.stringify([S.pages, S.posts, S.faces, S.faq, S.masterclasses, S.experts, S.zones, S.tickets, S.program, S.stats, S.exhibitors, S.partners, S.banners])
  cache = css(FONTS.filter((f) => s.includes(`font-family:${f.name}`) || s.includes(`"tf":"${f.name}"`) || s.includes(`"xf":"${f.name}"`)))
  return cache
}
