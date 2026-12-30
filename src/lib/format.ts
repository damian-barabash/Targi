import type { Locale } from '../i18n'

/** 129 → „129”, 116,1 → „116,10”. */
const frac = (n: number) => ({ minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
export const price = (n: number, l: Locale) =>
  l === 'pl' ? `${n.toLocaleString('pl-PL', frac(n))} zł` : `PLN ${n.toLocaleString('en-GB', frac(n))}`

export const date = (iso: string, l: Locale) =>
  new Date(iso).toLocaleDateString(l === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
