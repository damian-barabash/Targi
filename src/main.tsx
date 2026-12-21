import { ViteReactSSG } from 'vite-react-ssg'
// Archivo (oś szerokości): ciężki grotesk z grafik kampanii + tekst; kursywa tylko w znaku oh!targi.pl
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/archivo/wdth-italic.css'
import './styles/global.css'
import './styles/theme.css'
import './styles/light.css'
import './styles/look.css'
import { routes } from './routes'

export const createRoot = ViteReactSSG({
  routes,
  basename: import.meta.env.BASE_URL,
})
