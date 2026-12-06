import type { Locale } from '../i18n'
import { S } from '../content/site'
import type { Face, Post, Zone } from '../content/types'

const pre = (l: Locale) => (l === 'pl' ? '' : l)
const join = (...parts: (string | undefined)[]) => '/' + parts.filter(Boolean).join('/')

/** Adres strony po jej id (strony systemowe i własne). */
export function pageHref(l: Locale, id: string): string {
  const p = S.pages.find((x) => x.id === id)
  return join(pre(l), p?.slug[l])
}
export const ZONE_PREFIX = { pl: 'strefy', en: 'zones' }
export const zoneHref = (l: Locale, z: Zone) => join(pre(l), ZONE_PREFIX[l], z.slug[l])
export const FACE_PREFIX = { pl: 'twarze', en: 'faces' }
const slugify = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const faceSlug = (f: Face) => slugify(f.slug || f.name)
/** Osoba ma własną podstronę, jeśli ma biogram. */
export const faceHasPage = (f: Face) => Boolean(f.bio?.pl?.trim() || f.bio?.en?.trim())
export const faceHref = (l: Locale, f: Face) => join(pre(l), FACE_PREFIX[l], faceSlug(f))
/** Podstrona osoby po imieniu i nazwisku (np. prowadzący masterclass). */
export function faceByName(name: string): Face | undefined {
  const n = slugify(name || '')
  return n ? S.faces.find((f) => slugify(f.name) === n && faceHasPage(f)) : undefined
}
export const postHref = (l: Locale, p: Post) => join(pre(l), S.pages.find((x) => x.id === 'news')?.slug[l], p.slug)

/** Rozwija odnośnik z treści: "page:tickets?t=day#kup" → "/bilety?t=day#kup"; reszta bez zmian. */
export function link(l: Locale, v: string | undefined): string {
  if (!v) return ''
  if (!v.startsWith('page:')) return v
  const m = /^page:([^?#]*)(.*)$/.exec(v)!
  return pageHref(l, m[1]) + m[2]
}
