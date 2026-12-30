import type { ReactElement } from 'react'
import type { RouteRecord } from 'vite-react-ssg'
import Layout from './components/Layout'
import { Fx } from './components/ui'
import { LOCALES, type Locale } from './i18n'
import { S } from './content/site'
import { faceHasPage, faceHref, pageHref, postHref, zoneHref } from './lib/link'
import PageView from './blocks/PageView'
import { FacePage, NotFound, PostPage, ZonePage } from './pages/Pages'
import OrderPage from './pages/OrderPage'
import TicketPage from './pages/TicketPage'

/**
 * Po nowym wdrożeniu przeglądarka ze starym HTML-em (pamięć CDN ~10 min) może poprosić o nieistniejący
 * plik danych trasy → zamiast białego ekranu przeładowujemy stronę raz, po cichu.
 */
function RouteError() {
  if (typeof window !== 'undefined') {
    const k = 'bhe-reload'
    let once = false
    try {
      once = sessionStorage.getItem(k) === location.pathname
      if (!once) sessionStorage.setItem(k, location.pathname)
    } catch {}
    if (!once) location.reload()
  }
  return (
    <div style={{ padding: '120px 24px', textAlign: 'center', fontFamily: 'Georgia, serif' }}>
      <p>Ładowanie strony nie powiodło się. / The page failed to load.</p>
      <p>
        <a href="/">ohtargi.pl</a>
      </p>
    </div>
  )
}

type Page = { path: (l: Locale) => string; el: ReactElement; plain?: boolean; dark?: boolean }

/** Dawniej: bordowy nagłówek podstrony → jasne litery menu. */
// v7: nagłówki podstron są jasne — jasny pasek menu wszędzie
const darkTop = (_id: string) => false

// Strony z panelu (systemowe i własne) + szablony stref i wpisów.
const pages: Page[] = [
  ...S.pages.map((p): Page => ({ path: (l) => pageHref(l, p.id), el: <PageView id={p.id} />, plain: p.plain, dark: darkTop(p.id) })),
  ...S.zones.map((z, i): Page => ({ path: (l) => zoneHref(l, z), el: <Fx><ZonePage index={i} /></Fx>, dark: false })),
  ...S.faces.map((f, i): Page | null => (faceHasPage(f) ? { path: (l) => faceHref(l, f), el: <Fx><FacePage index={i} /></Fx>, dark: false } : null)).filter((x): x is Page => !!x),
  ...S.posts.map((p, i): Page | null => (p.draft ? null : { path: (l) => postHref(l, p), el: <Fx><PostPage index={i} /></Fx>, plain: true })).filter((x): x is Page => !!x),
]

/** Każda podstrona to osobny, wygenerowany plik HTML (SSG) — bez parametrów w trasach. */
const site: RouteRecord[] = LOCALES.map((l) => {
  const root = l === 'pl' ? '/' : `/${l}`
  return {
    path: root,
    element: <Layout locale={l} />,
    errorElement: <RouteError />,
    children: [
      ...pages.map((p) => {
        const handle = { alt: { pl: p.path('pl'), en: p.path('en') }, plain: p.plain, dark: p.dark }
        const rel = p.path(l).slice(root.length).replace(/^\//, '')
        return rel ? { path: rel, element: p.el, handle } : { index: true as const, element: p.el, handle }
      }),
      // bilet online z kodem QR (link z e-maila i z kodu QR)
      { path: l === 'pl' ? 'bilet' : 'ticket', element: <TicketPage />, handle: { alt: { pl: '/bilet', en: '/en/ticket' }, plain: true } },
      // powrót z Przelewy24 (link z kluczem zamówienia)
      { path: l === 'pl' ? 'zamowienie' : 'order', element: <OrderPage />, handle: { alt: { pl: '/zamowienie', en: '/en/order' }, plain: true } },
      // 404: '404' generuje plik (kopiowany do dist/404.html dla GitHub Pages), '*' łapie resztę w przeglądarce
      ...(l === 'pl' ? [{ path: '404', element: <NotFound />, handle: { alt: { pl: '/', en: '/en' }, plain: true } }] : []),
      { path: '*', element: <NotFound />, handle: { alt: { pl: '/', en: '/en' }, plain: true } },
    ],
  }
})

/** Panel i podgląd edytora ładują się osobno (lazy) — nie obciążają strony publicznej. */
export const routes: RouteRecord[] = [
  { path: '/admin', lazy: () => import('./admin/entry').then((m) => ({ Component: m.AdminPage })) },
  { path: '/admin/preview', lazy: () => import('./admin/Preview').then((m) => ({ Component: m.PreviewPage })) },
  ...site,
]
