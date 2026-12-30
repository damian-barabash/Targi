// Powrót z Przelewy24 (/zamowienie/?k=KLUCZ): czekamy na potwierdzenie wpłaty i pokazujemy bilety. Strona nieindeksowana.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Head } from 'vite-react-ssg'
import { S } from '../content/site'
import { useLocale } from '../components/ui'
import { price } from '../lib/format'
import { pageHref } from '../lib/link'
import { CART_KEY, ORDER_KEY, ShopError, checkout } from '../lib/shop'
import './ticket.css'

type O = { number: string; status: 'pending' | 'paid' | 'cancelled'; total: number; email: string; tickets: { code: string; type_name: string }[]; emailed: boolean; expired: boolean }
const TRIES = 24 // ok. 2 minuty

export default function OrderPage() {
  const l = useLocale()
  const pl = l === 'pl'
  const [o, setO] = useState<O | null>(null)
  const [err, setErr] = useState<'missing' | 'network' | ''>('')
  const [waiting, setWaiting] = useState(true)

  useEffect(() => {
    const key = new URLSearchParams(location.search).get('k')
    if (!key) return setErr('missing')
    let n = 0
    let timer = 0
    let on = true
    const tick = async () => {
      n++
      try {
        // co trzecie pytanie sprawdza wpłatę bezpośrednio w Przelewy24
        const r = await checkout<O>({ action: 'status', key, check: n % 3 === 2 })
        if (!on) return
        setO(r)
        setErr('')
        if (r.status === 'paid')
          try {
            localStorage.removeItem(CART_KEY)
            localStorage.removeItem(ORDER_KEY)
          } catch {
            /* tryb prywatny */
          }
        if (r.status === 'cancelled' || (r.status === 'paid' && r.tickets.length)) return setWaiting(false)
      } catch (e) {
        if (!on) return
        if (e instanceof ShopError && e.code === 'not_found') return setErr('missing')
        setErr('network')
      }
      if (n < TRIES) timer = window.setTimeout(tick, n < 4 ? 2000 : 6000)
      else setWaiting(false)
    }
    tick()
    return () => {
      on = false
      clearTimeout(timer)
    }
  }, [])

  const paid = o?.status === 'paid'
  const shop = `${pageHref(l, 'tickets')}#koszyk`
  return (
    <main className="tk">
      <Head>
        <title>{pl ? 'Twoje zamówienie' : 'Your order'} · {S.event.brand}</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className="tk__card" aria-live="polite">
        <div className="tk__head">
          <p className="tk__mark">Beauty &amp; Hair</p>
          <p className="tk__ed">{o ? `${pl ? 'Zamówienie' : 'Order'} ${o.number}` : `Expo · ${S.event.edition}`}</p>
        </div>
        {!o && !err && <p className="tk__msg">{pl ? 'Sprawdzamy płatność…' : 'Checking your payment…'}</p>}
        {!o && err === 'missing' && <p className="tk__msg">{pl ? 'Nie znaleźliśmy takiego zamówienia.' : 'Order not found.'}</p>}
        {!o && err === 'network' && <p className="tk__msg">{pl ? 'Brak połączenia. Jeśli płatność się udała, bilety i tak przyjdą na e-mail.' : 'No connection. If your payment went through, the tickets will still arrive by e-mail.'}</p>}
        {o && paid && (
          <div className="tk__body">
            <h1 className="tk__type">{pl ? 'Dziękujemy! Płatność przyjęta' : 'Thank you! Payment received'}</h1>
            <p className="tk__txt">
              {o.emailed ? (pl ? 'Bilety z kodami QR wysłaliśmy na ' : 'We have sent your QR tickets to ') : pl ? 'Bilety z kodami QR wyślemy za chwilę na ' : 'Your QR tickets will shortly be sent to '}
              <strong>{o.email}</strong>. {pl ? 'Jeśli ich nie widzisz, zajrzyj do folderu spam.' : 'If you cannot see them, check your spam folder.'}
            </p>
            <ul className="tk__list">
              {o.tickets.map((x) => (
                <li key={x.code}>
                  <a href={`${pl ? '/bilet/' : '/en/ticket/'}?k=${x.code}`}>
                    <span>{x.type_name}</span>
                    <b>{pl ? 'Otwórz bilet' : 'Open ticket'} →</b>
                  </a>
                </li>
              ))}
              {!o.tickets.length && <li>{pl ? 'Przygotowujemy bilety…' : 'Preparing your tickets…'}</li>}
            </ul>
            <p className="tk__hint">
              {pl ? 'Zapłacono' : 'Paid'}: {price(o.total, l)}
            </p>
          </div>
        )}
        {o && !paid && (
          <div className="tk__body">
            <h1 className="tk__type">{waiting ? (pl ? 'Czekamy na potwierdzenie płatności' : 'Waiting for payment confirmation') : pl ? 'Nie mamy jeszcze tej płatności' : 'We have not received this payment yet'}</h1>
            <p className="tk__txt">
              {waiting
                ? pl ? 'Zwykle trwa to kilka sekund. Nie zamykaj tej strony.' : 'This usually takes a few seconds. Please keep this page open.'
                : pl ? 'Jeśli zapłacono, bilety przyjdą na e-mail, gdy tylko bank potwierdzi wpłatę. Nie płać wtedy drugi raz. Jeśli płatność została przerwana, koszyk nadal czeka.' : 'If you have paid, your tickets will arrive by e-mail as soon as the bank confirms it, so please do not pay twice. If the payment was interrupted, your basket is still saved.'}
            </p>
            {(!waiting || o.expired) && (
              <Link className="btn btn--gold" to={shop}>
                <span>{pl ? 'Wróć do koszyka' : 'Back to basket'}</span>
              </Link>
            )}
            <p className="tk__hint">
              {pl ? 'Pomoc' : 'Help'}: <a href={`mailto:${S.event.emails.bilety}`}>{S.event.emails.bilety}</a>
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
