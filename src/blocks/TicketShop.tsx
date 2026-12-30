// Konfigurator biletu + koszyk + dane kupującego → płatność w Przelewy24 (funkcja checkout).
// Rodzaje biletów, ceny, dni i catering pochodzą z treści (panel → Bilety).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { t, ui } from '../i18n'
import { S } from '../content/site'
import { price } from '../lib/format'
import { pageHref } from '../lib/link'
import { CART_KEY, ORDER_KEY, ShopError, checkout, mcLeft, useAvailability } from '../lib/shop'
import { useLocale } from '../components/ui'
import { SeatsBar, mcOpen, type BP } from './blocks'
import { E } from './edit'

/** Pozycja w koszyku. Cena nie jest zapisywana: liczymy ją zawsze z aktualnej treści, a serwer sprawdza jeszcze raz. */
type CartLine = {
  key: string
  ticket: string // id z TICKETS lub `mc-<id>`
  day?: string // dla biletu jednodniowego
  catering: boolean
  qty: number
}

function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(CART_KEY)
    return raw ? (JSON.parse(raw) as CartLine[]) : []
  } catch {
    return []
  }
}

export default function TicketShop({ at, p }: BP) {
  const l = useLocale()
  const pl = l === 'pl'
  const TICKETS = S.tickets.filter((x) => x.active !== false)
  const { ticketDays: TICKET_DAYS, catering: CATERING, masterclasses: MASTERCLASSES } = S

  // konfigurator
  const [type, setType] = useState(() => S.tickets.find((x) => x.active !== false)?.id ?? '')
  const [day, setDay] = useState(() => S.ticketDays[0]?.id ?? '')
  const [catering, setCatering] = useState(false)
  const [qty, setQty] = useState(1)
  // koszyk
  const [cart, setCart] = useState<CartLine[]>([])
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('')
  // zakup
  const avail = useAvailability()
  const [test, setTest] = useState('') // ?p24test=<klucz> — próbny zakup w piaskownicy Przelewy24
  const [form, setForm] = useState(false)
  const [invoice, setInvoice] = useState(false)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [promo, setPromo] = useState<{ code: string; discount: number } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  // telefon: przyklejony pasek z sumą, dopóki koszyk nie jest na ekranie
  const sumRef = useRef<HTMLElement>(null)
  const [sumSeen, setSumSeen] = useState(false)
  useEffect(() => {
    const el = sumRef.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setSumSeen(e.isIntersecting), { rootMargin: '0px 0px -80px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    // rodzaje usunięte ze sprzedaży znikają z zapisanego koszyka
    setCart(loadCart().filter((x) => (x.ticket.startsWith('mc-') ? MASTERCLASSES.some((m) => `mc-${m.id}` === x.ticket && mcOpen(m)) : TICKETS.some((y) => y.id === x.ticket))))
    setReady(true)
    setTest(new URLSearchParams(window.location.search).get('p24test') ?? '')
    // powrót przyciskiem „wstecz” z bramki: przeglądarka przywraca stronę z zablokowanym przyciskiem
    const back = () => setBusy(false)
    window.addEventListener('pageshow', back)
    // ?t=day|weekend|vip — wybór z karty biletu na stronie głównej
    const pre = new URLSearchParams(window.location.search).get('t')
    if (pre && TICKETS.some((x) => x.id === pre)) setType(pre)
    return () => window.removeEventListener('pageshow', back)
  }, [])
  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart))
    } catch {
      /* tryb prywatny — koszyk działa bez zapisu */
    }
  }, [cart, ready])

  const tk = TICKETS.find((x) => x.id === type) ?? TICKETS[0]
  const days = tk?.days ?? 1
  const pickDay = days === 1 && TICKET_DAYS.length > 1
  const cateringIncluded = Boolean(tk?.cateringIncluded)
  const unitOf = (x: { ticket: string; catering: boolean }) => {
    if (x.ticket.startsWith('mc-')) return MASTERCLASSES.find((m) => `mc-${m.id}` === x.ticket)?.price ?? 0
    const y = TICKETS.find((z) => z.id === x.ticket)
    return (y?.price ?? 0) + (y && x.catering && !y.cateringIncluded ? CATERING.pricePerDay * y.days : 0)
  }
  const unit = unitOf({ ticket: type, catering })
  /** Powód, dla którego rodzaju nie można teraz kupić (pusty = można). Liczony po wczytaniu, żeby HTML z buildu się zgadzał. */
  const closed = (x: (typeof TICKETS)[number]) => {
    if (!ready) return ''
    const d = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
    if (x.saleFrom && d < x.saleFrom) return pl ? `sprzedaż od ${x.saleFrom.split('-').reverse().join('.')}` : `on sale from ${x.saleFrom.split('-').reverse().join('.')}`
    if (x.saleTo && d > x.saleTo) return pl ? 'sprzedaż zakończona' : 'sale ended'
    return avail?.left[x.id] === 0 ? t(ui.soldOut, l) : ''
  }

  const lineName = (x: CartLine) => {
    if (x.ticket.startsWith('mc-')) {
      const m = MASTERCLASSES.find((mm) => `mc-${mm.id}` === x.ticket)
      return m ? `Masterclass: ${t(m.title, l)}` : x.ticket
    }
    const tt = TICKETS.find((y) => y.id === x.ticket)
    const d = x.day ? TICKET_DAYS.find((dd) => dd.id === x.day) : undefined
    const parts = [tt ? t(tt.name, l) : x.ticket]
    if (d) parts.push(`${t(d.label, l)} ${d.date}`)
    if (tt?.cateringIncluded) parts.push(pl ? 'catering w cenie' : 'catering included')
    else parts.push(x.catering ? (pl ? 'z cateringiem' : 'with catering') : pl ? 'bez cateringu' : 'no catering')
    return parts.join(' · ')
  }

  // każda zmiana koszyka unieważnia policzony rabat
  function add(line: Omit<CartLine, 'key'>) {
    setPromo(null)
    setNotice('')
    const key = [line.ticket, line.day ?? '', line.catering ? 'c' : 'n'].join('|')
    setCart((c) => {
      const ex = c.find((x) => x.key === key)
      if (ex) return c.map((x) => (x.key === key ? { ...x, qty: Math.min(20, x.qty + line.qty) } : x))
      return [...c, { ...line, key }]
    })
  }
  const setLineQty = (key: string, v: number) => {
    setPromo(null)
    setNotice('')
    setCart((c) => (v <= 0 ? c.filter((x) => x.key !== key) : c.map((x) => (x.key === key ? { ...x, qty: Math.min(20, v) } : x))))
  }

  const sum = cart.reduce((s, x) => s + x.qty * unitOf(x), 0)
  const total = Math.round((sum - (promo?.discount ?? 0)) * 100) / 100
  const count = cart.reduce((s, x) => s + x.qty, 0)
  const items = cart.map((x) => ({ type: x.ticket, day: x.day, catering: x.catering, qty: x.qty }))

  function explain(e: unknown) {
    const { code: c, info } = e instanceof ShopError ? e : new ShopError('server')
    const what = info.ref ? cart.find((x) => x.ticket === info.ref) : undefined
    const name = what ? lineName(what) : pl ? 'Ten bilet' : 'This ticket'
    const M: Record<string, [string, string]> = {
      closed: [t(p.payNotice, 'pl'), t(p.payNotice, 'en')],
      sold_out: info.left ? [`${name}: zostało tylko ${info.left}. Zmniejsz liczbę w koszyku.`, `${name}: only ${info.left} left. Please reduce the quantity.`] : [`${name}: wyprzedane. Usuń tę pozycję z koszyka.`, `${name}: sold out. Please remove it from your basket.`],
      not_on_sale: [`${name}: nie jest teraz w sprzedaży. Usuń tę pozycję z koszyka.`, `${name} is not on sale right now. Please remove it.`],
      promo_invalid: ['Ten kod nie działa. Sprawdź pisownię albo zapłać bez kodu.', 'This code is not valid. Check the spelling or pay without it.'],
      promo_used: ['Ten kod został już wykorzystany.', 'This code has already been used up.'],
      price_changed: ['Ceny właśnie się zmieniły. Odśwież stronę, a potem spróbuj ponownie.', 'Prices have just changed. Refresh the page and try again.'],
      bad_email: ['Sprawdź adres e-mail (najwyżej 50 znaków).', 'Check the e-mail address (50 characters at most).'],
      bad_name: ['Podaj imię i nazwisko.', 'Enter your full name.'],
      too_many: ['Za dużo rozpoczętych płatności. Spróbuj ponownie za godzinę.', 'Too many payment attempts. Try again in an hour.'],
      network: ['Brak połączenia. Sprawdź internet i spróbuj ponownie.', 'No connection. Check your internet and try again.'],
    }
    setNotice((M[c] ?? ['Nie udało się rozpocząć płatności. Nic nie zostało pobrane, spróbuj ponownie za chwilę.', 'We could not start the payment. You have not been charged, please try again shortly.'])[pl ? 0 : 1])
  }

  async function applyPromo() {
    setNotice('')
    setPromo(null)
    if (!code.trim() || !count) return
    setBusy(true)
    try {
      const r = await checkout<{ discount: number }>({ action: 'quote', items, promo: code })
      setPromo({ code: code.trim(), discount: r.discount })
    } catch (e) {
      explain(e)
    }
    setBusy(false)
  }

  function openForm() {
    setNotice('')
    if (!avail?.pay && !test) return setNotice(t(p.payNotice, l))
    setForm(true)
    requestAnimationFrame(() => formRef.current?.querySelector('input')?.focus())
  }

  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fd = new FormData(e.currentTarget)
    const v = (k: string) => String(fd.get(k) ?? '').trim()
    setNotice('')
    setBusy(true)
    try {
      let prev: string | null = null
      try {
        prev = localStorage.getItem(ORDER_KEY)
      } catch {
        /* tryb prywatny */
      }
      const r = await checkout<{ url: string; key: string }>({
        action: 'create', items, promo: promo?.code ?? '', expect: total, locale: l, terms: fd.get('terms') === 'on', prev, test,
        buyer: { name: v('name'), email: v('email'), phone: v('phone'), company: v('company'), nip: v('nip') },
      })
      try {
        localStorage.setItem(ORDER_KEY, r.key)
      } catch {
        /* tryb prywatny */
      }
      window.location.assign(r.url)
    } catch (err) {
      explain(err)
      setBusy(false)
    }
  }

  if (!tk) return null

  return (
    <section className="sec wrap" id="kup">
      <div className="buy">
        {/* KONFIGURATOR */}
        <div className="cfg">
          <div className="cfg__step">
            <p className="cfg__k">1 · {pl ? 'Rodzaj biletu' : 'Ticket type'}</p>
            <div className="cfg__opts cfg__opts--3" role="radiogroup">
              {TICKETS.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={type === x.id} disabled={Boolean(closed(x))} className={`opt ${type === x.id ? 'opt--on' : ''}`} onClick={() => setType(x.id)}>
                  <span className="opt__name">{t(x.name, l)}</span>
                  <span className="opt__note">{closed(x) || t(x.note, l)}</span>
                  <span className="opt__price">{price(x.price, l)}</span>
                </button>
              ))}
            </div>
          </div>

          {pickDay && (
            <div className="cfg__step">
              <p className="cfg__k">2 · {pl ? 'Dzień' : 'Day'}</p>
              <div className="cfg__opts" role="radiogroup">
                {TICKET_DAYS.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={day === d.id} className={`opt ${day === d.id ? 'opt--on' : ''}`} onClick={() => setDay(d.id)}>
                    <span className="opt__name">{t(d.label, l)}</span>
                    <span className="opt__note">{d.date}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="cfg__step">
            <p className="cfg__k">
              {pickDay ? 3 : 2} · {t(CATERING.name, l)}
            </p>
            {cateringIncluded ? (
              <p className="cfg__info">{pl ? 'W tym bilecie catering jest w cenie.' : 'Catering is included in this ticket.'}</p>
            ) : (
              <div className="cfg__opts" role="radiogroup">
                <button type="button" role="radio" aria-checked={!catering} className={`opt ${!catering ? 'opt--on' : ''}`} onClick={() => setCatering(false)}>
                  <span className="opt__name">{pl ? 'Bez cateringu' : 'No catering'}</span>
                  <span className="opt__note">{pl ? 'tylko wstęp' : 'entry only'}</span>
                  <span className="opt__price">+{price(0, l)}</span>
                </button>
                <button type="button" role="radio" aria-checked={catering} className={`opt ${catering ? 'opt--on' : ''}`} onClick={() => setCatering(true)}>
                  <span className="opt__name">{pl ? 'Z cateringiem' : 'With catering'}</span>
                  <span className="opt__note">{t(CATERING.desc, l)}</span>
                  <span className="opt__price">
                    +{price(CATERING.pricePerDay * days, l)}
                    {days > 1 && <small> ({price(CATERING.pricePerDay, l)} × {days})</small>}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="cfg__step cfg__add">
            <div>
              <p className="cfg__k">
                {pickDay ? 4 : 3} · {pl ? 'Liczba biletów' : 'Quantity'}
              </p>
              <div className="qty" role="group" aria-label={pl ? 'Liczba biletów' : 'Quantity'}>
                <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="−">
                  −
                </button>
                <output aria-live="polite">{qty}</output>
                <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))} aria-label="+">
                  +
                </button>
              </div>
            </div>
            <div className="cfg__sum">
              <span className="cfg__sum-v">{price(unit * qty, l)}</span>
              <button
                type="button"
                className="btn btn--lg"
                disabled={Boolean(closed(tk))}
                onClick={() => add({ ticket: type, day: pickDay ? day : undefined, catering: cateringIncluded ? true : catering, qty })}
              >
                <span>{pl ? 'Dodaj do koszyka' : 'Add to basket'}</span>
              </button>
            </div>
          </div>

          {/* Masterclass — osobne bilety z limitem miejsc */}
          <div className="cfg__step">
            <p className="cfg__k">{pl ? 'Masterclass: osobne bilety, limit miejsc' : 'Masterclass: separate tickets, limited seats'}</p>
            {MASTERCLASSES.map((m) => (
              <div key={m.id} className="line">
                <div className="line__info">
                  <p className="line__name">{t(m.title, l)}</p>
                  <p className="line__price">
                    {[t(m.day, l), m.time || (pl ? 'termin wkrótce' : 'time TBA'), m.price > 0 ? price(m.price, l) : pl ? 'cena wkrótce' : 'price TBA'].filter(Boolean).join(' · ')}
                  </p>
                  {m.host && <p className="line__price">{pl ? 'Prowadzi' : 'Led by'}: {m.host}</p>}
                  <SeatsBar m={m} />
                </div>
                {!mcOpen(m) ? (
                  <span className="muted">{pl ? 'Zapisy wkrótce' : 'Opens soon'}</span>
                ) : mcLeft(m, avail) > 0 ? (
                  <button type="button" className="btn btn--outline" onClick={() => add({ ticket: `mc-${m.id}`, catering: false, qty: 1 })}>
                    <span>{pl ? 'Dodaj' : 'Add'}</span>
                  </button>
                ) : (
                  <span className="muted">{t(ui.soldOut, l)}</span>
                )}
              </div>
            ))}
          </div>

          <p className="buy__group">
            <E at={`${at}.groupNote`} /> <a href={`mailto:${S.event.emails.bilety}`}>{S.event.emails.bilety}</a>
          </p>
        </div>

        {/* KOSZYK */}
        <aside className="buy__sum" id="koszyk" ref={sumRef}>
          <div className="sum">
            <p className="sum__k">
              {pl ? 'Koszyk' : 'Basket'} {count > 0 && `· ${count}`}
            </p>
            <ul className="sum__lines">
              {cart.map((x) => (
                <li key={x.key} className="sum__line">
                  <span className="sum__name">{lineName(x)}</span>
                  <span className="sum__row">
                    <span className="qty qty--sm">
                      <button type="button" onClick={() => setLineQty(x.key, x.qty - 1)} aria-label="−">
                        −
                      </button>
                      <output>{x.qty}</output>
                      <button type="button" onClick={() => setLineQty(x.key, x.qty + 1)} aria-label="+">
                        +
                      </button>
                    </span>
                    <span>{price(x.qty * unitOf(x), l)}</span>
                  </span>
                </li>
              ))}
              {!cart.length && <li className="sum__empty">{pl ? 'Koszyk jest pusty. Wybierz bilet i kliknij „Dodaj do koszyka”.' : 'Your basket is empty. Configure a ticket.'}</li>}
            </ul>
            <div className="sum__promo">
              <label className="field">
                <span className="field__label">{pl ? 'Kod rabatowy' : 'Promo code'}</span>
                <input
                  name="promo"
                  value={code}
                  autoComplete="off"
                  placeholder={pl ? 'Kod rabatowy' : 'Promo code'}
                  onChange={(e) => (setCode(e.target.value), setPromo(null))}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyPromo())}
                />
              </label>
              {code.trim() && !promo && (
                <button type="button" className="sum__apply" disabled={busy || !count} onClick={applyPromo}>
                  {pl ? 'Zastosuj' : 'Apply'}
                </button>
              )}
            </div>
            {promo && (
              <p className="sum__disc" role="status">
                <span>
                  {pl ? 'Rabat' : 'Discount'} {promo.code.toUpperCase()}
                </span>
                <span>−{price(promo.discount, l)}</span>
              </p>
            )}
            <p className="sum__total">
              <span>{pl ? 'Razem' : 'Total'}</span>
              <strong>{price(total, l)}</strong>
            </p>
            {!form || !count ? (
              <button className="btn btn--gold sum__pay" type="button" disabled={!count} onClick={openForm}>
                <span>{pl ? 'Przejdź do płatności' : 'Go to payment'}</span>
              </button>
            ) : (
              <form ref={formRef} className="sum__form" onSubmit={pay}>
                <label className="field">
                  <span className="field__label">{pl ? 'Imię i nazwisko' : 'Full name'} *</span>
                  <input name="name" required minLength={3} maxLength={160} autoComplete="name" />
                </label>
                <label className="field">
                  <span className="field__label">{pl ? 'E-mail, na który wyślemy bilety' : 'E-mail for your tickets'} *</span>
                  <input name="email" type="email" required maxLength={50} autoComplete="email" />
                </label>
                <label className="field">
                  <span className="field__label">{pl ? 'Telefon' : 'Phone'}</span>
                  <input name="phone" type="tel" maxLength={40} autoComplete="tel" />
                </label>
                <label className="check">
                  <input type="checkbox" checked={invoice} onChange={(e) => setInvoice(e.target.checked)} />
                  <span>{pl ? 'Chcę fakturę na firmę' : 'I need a company invoice'}</span>
                </label>
                {invoice && (
                  <>
                    <label className="field">
                      <span className="field__label">{pl ? 'Nazwa firmy' : 'Company name'} *</span>
                      <input name="company" required maxLength={200} autoComplete="organization" />
                    </label>
                    <label className="field">
                      <span className="field__label">{pl ? 'NIP' : 'Tax ID'} *</span>
                      <input name="nip" required minLength={8} maxLength={20} autoComplete="off" />
                    </label>
                  </>
                )}
                <label className="check">
                  <input type="checkbox" name="terms" required />
                  {pl ? (
                    <span>
                      Akceptuję <Link to={pageHref(l, 'terms')} target="_blank">regulamin sprzedaży biletów</Link> i <Link to={pageHref(l, 'privacy')} target="_blank">politykę prywatności</Link>. *
                    </span>
                  ) : (
                    <span>
                      I accept the <Link to={pageHref(l, 'terms')} target="_blank">ticket sales terms</Link> and the <Link to={pageHref(l, 'privacy')} target="_blank">privacy policy</Link>. *
                    </span>
                  )}
                </label>
                <button className="btn btn--gold sum__pay" type="submit" disabled={busy}>
                  <span>{busy ? (pl ? 'Łączymy z Przelewy24…' : 'Connecting to Przelewy24…') : pl ? `Zamawiam i płacę ${price(total, l)}` : `Order and pay ${price(total, l)}`}</span>
                </button>
              </form>
            )}
            {notice && (
              <p className="sum__notice" role="alert">
                {notice}
              </p>
            )}
            <p className="sum__pay-methods">Przelewy24 · BLIK · {pl ? 'karta' : 'card'} · {pl ? 'szybki przelew' : 'bank transfer'}</p>
          </div>
        </aside>
      </div>
      {count > 0 && !sumSeen && (
        <div className="paybar" role="region" aria-label={pl ? 'Koszyk' : 'Basket'}>
          <p className="paybar__sum" aria-live="polite">
            <span>
              {pl ? 'W koszyku' : 'In basket'}: {count}
            </span>
            <strong>{price(total, l)}</strong>
          </p>
          <a className="btn btn--pink" href="#koszyk">
            <span>{pl ? 'Zobacz koszyk' : 'View basket'}</span>
          </a>
        </div>
      )}
    </section>
  )
}
