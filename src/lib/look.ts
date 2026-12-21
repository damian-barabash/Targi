// Wygląd bloku (zakładka „Wygląd” w edytorze): szerokość i wielkość tekstu, odstępy, kształt zdjęć, animacje.
// Zapis: block.look. Puste pole = wygląd domyślny.
import { createContext, useContext, type CSSProperties } from 'react'
import { S } from '../content/site'
import { fontStack } from './fonts'
import { fluid } from './rt'

export type Look = {
  /** szerokość tekstu (px), udział kolumny tekstu (%), odstęp tekstu w poziomie / pionie (px), wyrównanie */
  tw?: number
  cols?: number
  px?: number
  py?: number
  al?: 'left' | 'center' | 'right'
  /** odstęp nad / pod blokiem (px) */
  pt?: number
  pb?: number
  /** wielkości: tytuł, tytuły pozycji, tekst, nadtytuł (px) */
  ts?: number
  is?: number
  xs?: number
  ks?: number
  /** kroje: tytuły, teksty */
  tf?: string
  xf?: string
  /** zdjęcia: kształt, szerokość (%), zaokrąglenie (px) */
  sh?: string
  iw?: number
  ir?: number
  /** przyciski: wielkość; animacje: przyciski, karty i zdjęcia, wejście na ekran */
  bs?: string
  hb?: string
  hc?: string
  en?: string
}
export const LookCtx = createContext<Look>({})
export const useLook = () => useContext(LookCtx)

const pad = (px: number) => (px <= 24 ? `${px}px` : `clamp(${Math.round(px * 0.35)}px,${Math.round((px / 12) * 100) / 100}vw,${px}px)`)

/** Atrybuty i zmienne CSS na opakowaniu bloku (reguły: src/styles/look.css). */
export function lookProps(l: Look = {}) {
  const d: Record<string, string> = {}
  const v: Record<string, string> = {}
  const size = (k: 'ts' | 'is' | 'xs' | 'ks') => l[k] && ((d[`data-${k}`] = ''), (v[`--l-${k}`] = fluid(Number(l[k]))))
  ;(['ts', 'is', 'xs', 'ks'] as const).forEach(size)
  for (const k of ['px', 'py', 'pt', 'pb'] as const) if (typeof l[k] === 'number') (d[`data-${k}`] = ''), (v[`--l-${k}`] = l[k] ? pad(l[k]!) : '0px')
  if (l.tw) (d['data-tw'] = ''), (v['--l-tw'] = `${l.tw}px`)
  if (l.cols) (d['data-cols'] = ''), (v['--l-a'] = `${l.cols}fr`), (v['--l-b'] = `${100 - l.cols}fr`)
  if (l.iw) (d['data-iw'] = ''), (v['--l-iw'] = `${l.iw}%`)
  if (typeof l.ir === 'number') (d['data-ir'] = ''), (v['--l-ir'] = `${l.ir}px`)
  if (l.tf && fontStack(l.tf)) (d['data-tf'] = ''), (v['--l-tf'] = fontStack(l.tf)!)
  if (l.xf && fontStack(l.xf)) (d['data-xf'] = ''), (v['--l-xf'] = fontStack(l.xf)!)
  if (l.al) d['data-al'] = l.al
  if (l.sh) d['data-sh'] = l.sh
  if (l.bs) d['data-bs'] = l.bs
  const g = S.settings
  d['data-hb'] = l.hb || g.fxBtn || 'grow'
  d['data-hc'] = l.hc || g.fxCard || 'lift'
  d['data-en'] = l.en || g.fxIn || 'rise'
  return { className: 'bk', style: v as CSSProperties, ...d }
}
