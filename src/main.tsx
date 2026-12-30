import { ViteReactSSG } from 'vite-react-ssg'
// Archivo (oś szerokości): ciężki grotesk z grafik kampanii + tekst; kursywa tylko w znaku oh!targi.pl
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/archivo/wdth-italic.css'
import './styles/global.css'
import './styles/theme.css'
import './styles/light.css'
import './styles/look.css'
import { routes } from './routes'

// Strona nie ma loaderów: pusty manifest = bez zbędnego pobierania i bez ekranu błędu, gdy plik się nie wczyta.
if (typeof window !== 'undefined') {
  const w = window as unknown as { __VITE_REACT_SSG_STATIC_LOADER_MANIFEST__?: Record<string, string> }
  w.__VITE_REACT_SSG_STATIC_LOADER_MANIFEST__ ??= {}
}

export const createRoot = ViteReactSSG({
  routes,
  basename: import.meta.env.BASE_URL,
})
