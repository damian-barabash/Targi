// Kształt treści strony. Ten sam JSON: wersja robocza w panelu → migawka po publikacji → build.
import type { T } from '../i18n'
import type { Look } from '../lib/look'

export type Btn = { label: T; link: string; variant?: 'dark' | 'light' | 'outline' | 'gold' | 'pink'; /** wielkość i animacja (puste = jak w bloku) */ size?: string; fx?: string }

export type EventInfo = {
  brand: string
  edition: string
  startsAt: string
  dates: T
  datesShort: string
  hours: string
  venue: string
  city: T
  address: string
  organizer: string
  emails: Record<'kontakt' | 'wystawcy' | 'bilety' | 'partnerzy' | 'media' | 'vip', string>
  /** telefony działów (puste = nie pokazujemy) */
  phones?: Partial<Record<'kontakt' | 'wystawcy' | 'bilety' | 'partnerzy' | 'media' | 'vip', string>>
}

export type TicketType = {
  id: string
  name: T
  price: number
  note: T
  perks: T[]
  featured?: boolean
  /** ile dni obejmuje bilet (1 = wybór dnia w konfiguratorze) */
  days: 1 | 2
  cateringIncluded?: boolean
  /** czy skaner wpuszcza ponownie tego samego dnia (domyślnie tak) */
  reentry?: boolean
  active?: boolean
  /** limit sztuk i okno sprzedaży — egzekwowane po podłączeniu płatności */
  limit?: number
  saleFrom?: string
  saleTo?: string
}
export type TicketDay = { id: string; label: T; date: string }
export type Catering = { pricePerDay: number; name: T; desc: T }
export type PromoCode = { code: string; kind: 'percent' | 'amount'; value: number; limit?: number; from?: string; to?: string; active?: boolean }
/** Osoba wydarzenia. ambassador = duża sekcja „Ambasador” z biogramem; reszta = artyści, prelegenci, gwiazdy. */
export type Face = { name: string; role: T; img: string; bio?: T; ambassador?: boolean; /** adres podstrony osoby, np. anna-zielinska (puste = z imienia) */ slug?: string; /** kształt zdjęcia (puste = jak w bloku) */ shape?: string }
export type Zone = { slug: T; name: T; short: string; img: string; lead: T; partner: string; shape?: string }
export type Masterclass = {
  id: string; title: T; host: string; day: T; time: string; price: number; seats: number; left: number; img: string
  /** opis warsztatu (pusta linia = akapit) */ desc?: T
  /** kim jest prowadzący (biogram) */ hostBio?: T
  /** krótka rola prowadzącego, np. „Makeup artist” */ hostRole?: T
}
export type Expert = { name: string; role: T; img: string; bio?: T }
export type ProgramItem = { time: string; title: T; stage: T; host?: string; zone?: string }
export type ProgramDay = { day: T; date: string; items: ProgramItem[] }
export type Exhibitor = { name: string; category: T; stand: string; zone: string; logo?: string; url?: string; desc?: T }
export type PartnerTier = { tier: T; items: { name: string; logo?: string; url?: string }[] }
export type Post = { slug: string; title: T; date: string; img: string; excerpt: T; body: T; draft?: boolean; /** fraza kluczowa (tylko do oceny SEO w panelu) */ keyword?: T }
export type Faq = { q: T; a: T }
export type Stat = { value: string; label: T }

/** Kreacja reklamowa. format: bar = pasek partnera, wide = 1200×300, tile = 600×600, banner = baner z tłem. */
export type Banner = {
  id: string
  brand: string
  format: 'bar' | 'wide' | 'tile' | 'banner'
  style?: 'gold' | 'dark' | 'photo'
  kicker: T
  claim: T
  cta: T
  url: string
  img?: string
  slots: string[]
  from?: string
  to?: string
  active?: boolean
  weight?: number
}

export type NavItem = { label: T; link: string }
export type Nav = {
  left: NavItem[]
  right: NavItem[]
  footer: { title: T; links: NavItem[] }[]
}

export type Settings = {
  logoText: string
  logoSub: string
  logoImg?: string
  ogImage: string
  social: { name: string; url: string }[]
  footerNote: T
  partnerStrip: boolean
  tracking: boolean
  /** animacje domyślne: przyciski, karty i zdjęcia, wejście na ekran */
  fxBtn?: string
  fxCard?: string
  fxIn?: string
}

export type Block = { id: string; type: string; hidden?: boolean; props: Record<string, any>; look?: Look }
export type PageDoc = {
  id: string
  system?: boolean
  slug: T
  title: T
  seo: { title: T; description: T; image?: string }
  plain?: boolean
  order: number
  blocks: Block[]
}

export type SiteData = {
  event: EventInfo
  stats: Stat[]
  tickets: TicketType[]
  ticketDays: TicketDay[]
  catering: Catering
  promoCodes?: PromoCode[]
  faces: Face[]
  zones: Zone[]
  masterclasses: Masterclass[]
  experts: Expert[]
  program: ProgramDay[]
  exhibitors: Exhibitor[]
  partners: PartnerTier[]
  posts: Post[]
  faq: Faq[]
  banners: Banner[]
  nav: Nav
  settings: Settings
  pages: PageDoc[]
  edition?: { id: string; name: string; year: number } | null
  publishedAt?: string
  /** pliki z biblioteki: [punkt kadru x %, y %, szerokość / wysokość, 'photo' | 'logo'] */
  /** id: [punkt kadru x %, y %, szerokość/wysokość, rodzaj, ramka twarzy [x1, y1, x2, y2] w % albo null] */
  media?: Record<string, [number, number, number, string, ([number, number, number, number] | null)?]>
}

/** Sekcje zależne od edycji (reszta jest wspólna). */
export const EDITION_KEYS = ['event', 'stats', 'tickets', 'ticketDays', 'catering', 'promoCodes', 'faces', 'zones', 'masterclasses', 'experts', 'program', 'exhibitors', 'partners'] as const
export const GLOBAL_KEYS = ['posts', 'faq', 'banners', 'nav', 'settings'] as const
