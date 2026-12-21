import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Ruch na stronie bez obciążania przeglądarki (2026-11-28, optymalizacja):
 * • przewijanie natywne (bez Lenis) — kompozytor przewija płynnie nawet przy zajętym wątku JS;
 * • paralaksa tylko w CSS (animation-timeline: view(), liczy ją kompozytor) — bez pętli rAF;
 * • odsłanianie kadrów: opacity + transform (bez clip-path, który przemalowywał zdjęcia co klatkę);
 * • nieskończone animacje (pasek logotypów, ruchome napisy) działają tylko, gdy są na ekranie.
 */
const FOLLOW =
  '.bk[data-hb=magnet] :is(.btn, .hdr__cta):not([data-fx]), .btn[data-fx=magnet], ' +
  '.bk[data-hc=tilt] :is(.ticket, .pack, .offer__item, .tile, .zcard, .zone, .poster, .person, .mc2, .who__item, .hl__item, .logo, .exh, .spost, .amb__media, .split2__media, .phero6__media, .hero3__photo)'
export default function Motion() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.documentElement.classList.add('js')

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in')
            reveal.unobserve(e.target)
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    )
    const h = window.innerHeight
    document.querySelectorAll<HTMLElement>('.tile__media, .split2__media, .feed__tile, .phero__media').forEach((f) => {
      if (f.getBoundingClientRect().top < h) f.classList.add('is-in')
      else reveal.observe(f)
    })

    // animacje w pętli zatrzymane poza ekranem
    const live = new IntersectionObserver(
      (entries) => {
        for (const e of entries) e.target.classList.toggle('is-live', e.isIntersecting)
      },
      { rootMargin: '100px 0px' },
    )
    document.querySelectorAll<HTMLElement>('.lrun, .marq').forEach((el) => live.observe(el))

    // „magnes” (przyciski) i „przechył 3D” (karty): jeden nasłuch na całą stronę, tylko mysz
    let last: HTMLElement | null = null
    const clear = () => {
      for (const k of ['--mx', '--my', '--rx', '--ry']) last?.style.removeProperty(k)
      last = null
    }
    const move = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(FOLLOW) ?? null
      if (el !== last) clear()
      if (!el) return
      last = el
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width - 0.5
      const y = (e.clientY - r.top) / r.height - 0.5
      if (el.matches('.btn, .hdr__cta')) {
        el.style.setProperty('--mx', `${(x * 16).toFixed(1)}px`)
        el.style.setProperty('--my', `${(y * 12).toFixed(1)}px`)
      } else {
        el.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`)
        el.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`)
      }
    }
    const mouse = window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches
    if (mouse) document.addEventListener('pointermove', move, { passive: true })

    return () => {
      document.removeEventListener('pointermove', move)
      clear()
      reveal.disconnect()
      live.disconnect()
    }
  }, [pathname])

  return null
}
