import { RT, S } from '../content/site'

const BASE = import.meta.env.BASE_URL
/** Starsze zdjęcia z niestandardowymi szerokościami. */
const LEGACY_WIDE: Record<string, number[]> = { 'strip-show': [800, 1400, 2800], 'kv-spotkajmy': [800, 1600, 2800], 'kv-partner': [800, 1600, 2800], 'kv-wystawca': [800, 1600, 2800], 'kv-spotkajmy-hj': [800, 1600, 2800], 'hj-stage-wide': [800, 1600, 2400] }

/** ref: nazwa z public/img, "media:<id>" z biblioteki mediów albo pełny adres. */
export function imgSrc(ref: string, w = 1600): string {
  if (!ref) return ''
  if (ref.startsWith('media:')) {
    const id = ref.slice(6)
    return RT.preview ? `${RT.storage}/${id}-${w}.webp` : `${BASE}m/${id}-${w}.webp`
  }
  if (/^(https?:|data:|\/)/.test(ref)) return ref
  // zdjęcia z niestandardowymi szerokościami: najbliższy istniejący plik
  const ws = LEGACY_WIDE[ref]
  if (ws && !ws.includes(w)) w = ws.find((x) => x >= w) ?? ws[ws.length - 1]
  return `${BASE}img/${ref}-${w}.webp`
}

export function imgWidths(ref: string, wide = false): number[] {
  if (ref.startsWith('media:')) return wide ? [800, 1600, 2400] : [800, 1600]
  if (/^(https?:|data:|\/)/.test(ref)) return []
  const legacy = LEGACY_WIDE[ref]
  if (legacy) return wide ? legacy : legacy.filter((x) => x <= 1600)
  return [800, 1600]
}

export function imgSet(ref: string, wide = false): string | undefined {
  const ws = imgWidths(ref, wide)
  return ws.length ? ws.map((w) => `${imgSrc(ref, w)} ${w}w`).join(', ') : undefined
}

/** Punkty kadru wbudowanych zdjęć (x %, y %). */
const BUILTIN_FOCUS: Record<string, [number, number]> = {
  'kvc-harry': [50, 30],
  'kvc-harry-hj': [55, 25],
  'hj-black': [50, 22],
  'hj-stage': [55, 30],
  'hj-backstage': [45, 30],
  'hj-backstage-v': [50, 30],
  'hj-stage-wide': [64, 40],
  'hj-lashes': [55, 35],
  'hj-motion': [50, 20],
  'ev-crowd': [50, 45],
  'news-wash': [50, 54],
  'news-facial': [50, 30],
  'ev-stage': [55, 50],
  'ev-show': [55, 45],
  'reel-poster': [50, 50],
  'kvc-brush-trio': [45, 40],
  'kvc-brush-top': [50, 60],
  'hj-arms': [50, 20],
  'hj-white': [55, 25],
  'hj-white-crop': [40, 30],
  'hj-chin': [20, 30],
  'hj-blue': [45, 25],
  'hj-bw': [50, 25],
  'hj-bw-tee': [50, 25],
  'b-lips': [50, 55],
  'b-makeup': [65, 35],
  'b-hair-stage': [55, 30],
  'b-skin': [60, 50],
  'b-nails': [50, 45],
  'b-spray': [60, 50],
  'a-mascara': [60, 40],
  'a-polish': [70, 50],
  'z-hair': [50, 30],
  'z-makeup': [45, 35],
  'z-nails': [50, 50],
  'z-cosmetology': [40, 50],
  'z-barber': [84, 35],
}

/** Proporcje wbudowanych grafik kampanii (żeby miejsce było zarezerwowane przed wczytaniem). */
const BUILTIN_AR: Record<string, number> = {
  'kv-spotkajmy': 2000 / 667,
  'kv-partner': 2000 / 667,
  'kv-wystawca': 2000 / 667,
  'kv-zarezerwuj': 1122 / 1402,
  'kv-ambasador': 1122 / 1402,
  'kv-spotkajmy-hj': 2800 / 934,
  'kv-ambasador-hj': 1600 / 2000,
  'kv-stoisko': 1122 / 1402,
}
export const builtinAr = (ref: string) => BUILTIN_AR[ref] ?? 0

/** Dane pliku: punkt kadru, proporcja i rodzaj (zdjęcie / logo). */
export type ImgMeta = { x: number; y: number; ar: number; logo: boolean; box?: [number, number, number, number] | null }
export function imgMeta(ref: string): ImgMeta | null {
  if (ref.startsWith('media:')) {
    const m = S.media?.[ref.slice(6)]
    return m ? { x: m[0], y: m[1], ar: m[2], logo: m[3] === 'logo', box: m[4] ?? null } : null
  }
  const f = BUILTIN_FOCUS[ref]
  return f ? { x: f[0], y: f[1], ar: 0, logo: false } : null
}

/**
 * Kadr „po twarzach”: object-position dla zdjęcia o proporcji `ar` w ramce `fw × fh` (object-fit: cover),
 * tak żeby cała ramka twarzy (z zapasem na włosy i podbródek) była w kadrze i możliwie na środku.
 * Gdy twarze nie mieszczą się w kadrze, pierwszeństwo ma górna część (oczy, czoło).
 */
export function facePosition(ar: number, box: [number, number, number, number], fw: number, fh: number): string {
  const [x1, y1, x2, y2] = box
  const bw = x2 - x1
  const bh = y2 - y1
  // zapas: włosy nad czołem, podbródek i szyja, boki
  const t = Math.max(0, y1 - bh * 0.55)
  const b = Math.min(100, y2 + bh * 0.25)
  const l = Math.max(0, x1 - bw * 0.2)
  const r = Math.min(100, x2 + bw * 0.2)
  const frame = fw / Math.max(1, fh)
  // widoczna część obrazu w % (1 wymiar zawsze 100)
  const vw = ar > frame ? (frame / ar) * 100 : 100
  const vh = ar > frame ? 100 : (ar / frame) * 100
  const pos = (lo: number, hi: number, v: number, top: boolean) => {
    if (v >= 99.9) return 50
    let start = (lo + hi) / 2 - v / 2
    if (hi - lo > v) start = top ? lo : (lo + hi) / 2 - v / 2
    start = Math.min(100 - v, Math.max(0, start))
    return Math.round((start / (100 - v)) * 1000) / 10
  }
  return `${pos(l, r, vw, false)}% ${pos(t, b, vh, true)}%`
}
