// Bloki, z których składają się strony. Każdy blok czyta swoje pola spod ścieżki `at`
// (np. "pages.0.blocks.3.props") — ta sama ścieżka służy do edycji „na miejscu” w panelu.
import { mcLeft, useAvailability } from '../lib/shop'
import { useEffect, useId, useState, type ComponentType, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { t, ui, type Locale } from '../i18n'
import { S } from '../content/site'
import type { Masterclass } from '../content/types'
import { getIn } from '../lib/path'
import { date, price } from '../lib/format'
import { faceByName, faceHasPage, faceHref, link, pageHref, postHref, zoneHref } from '../lib/link'
import { AdSlot, Arrow, BannerSlot, Btn, Countdown, Img, More, Reveal, bannersFor, useLocale } from '../components/ui'
import { LeadForm, NewsletterForm, leadFields, type LeadKind } from '../components/forms'
import { E, Im, Paras, Rt, useEdit } from './edit'
import { isHtml, plain, wordEm } from '../lib/rt'
import { builtinAr, imgMeta, imgSet, imgSrc } from '../lib/img'
import TicketShop from './TicketShop'

export type BP = { at: string; p: Record<string, any> }

const has = (v: any, l: Locale) => Boolean(v && (typeof v === 'string' ? v : v[l]))

/**
 * Pusta sekcja (np. brak partnerów) znika ze strony sama. W edytorze zostaje ramka z podpowiedzią,
 * żeby było wiadomo, gdzie pojawi się treść po dodaniu pierwszej pozycji.
 */
function Hidden({ what, where }: { what: string; where: string }) {
  return (
    <section className="wrap">
      <div className="e-empty">
        Sekcja „{what}” jest ukryta na stronie — brak pozycji. Dodaj je w panelu: {where}.
      </div>
    </section>
  )
}

/** Logotyp wydarzenia złożony z napisów, jak na grafikach kampanii: Rzeszów 2028 / Beauty & Hair / EXPO. */
export function Logotype({ className = '' }: { className?: string }) {
  const sub = String(S.settings.logoSub ?? '').split('·').map((x) => x.trim()).filter(Boolean)
  const big = sub[0] ?? 'Expo'
  const rest = sub.slice(1).join(' ')
  return (
    <span className={`lt ${className}`}>
      {rest && <span className="lt__sub">{rest}</span>}
      <span className="lt__top">{S.settings.logoText}</span>
      <span className="lt__big">{big}</span>
    </span>
  )
}

/** Zapasowe zdjęcia: blok nigdy nie zostaje pusty, nawet gdy w treści brak zdjęcia. */
const FALLBACK = ['hj-white', 'b-makeup', 'b-hair-color', 'b-nails', 'b-skin', 'b-shadow', 'b-spray', 'b-lips', 'hj-bw', 'b-hair-stage']
export function fallbackImg(seed: string): string {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return FALLBACK[Math.abs(h) % FALLBACK.length]
}

/** Telefon do działu (z „Dane wydarzenia”), jako link tel:. */
function Phone({ k, className = '' }: { k: keyof typeof S.event.emails; className?: string }) {
  const tel = S.event.phones?.[k]
  if (!tel) return null
  return (
    <a className={`tel ${className}`} href={`tel:${tel.replace(/[^+\d]/g, '')}`}>
      {tel}
    </a>
  )
}

/** Przycisk z treści ({ label, link, variant }). W edycji etykietę zmienia się na miejscu. */
function BtnE({ at, variant = 'dark', className = '' }: { at: string; variant?: string; className?: string }) {
  const l = useLocale()
  const ed = useEdit()
  const v = getIn(S, at)
  if (!has(v?.label, l) && !ed) return null
  const kind = (v?.variant || variant) as 'dark'
  const cls = `${v?.size ? className.replace(/btn--lg/g, '') : className}${v?.size ? ` btn--${v.size}` : ''}`.trim()
  if (ed)
    return (
      <span className={`btn btn--${kind} ${cls}`} data-fx={v?.fx || undefined}>
        <E at={`${at}.label`} nolink />
      </span>
    )
  return (
    <Btn to={link(l, v.link)} variant={kind} className={cls} fx={v.fx}>
      <Rt v={v.label} />
    </Btn>
  )
}

function MoreE({ at }: { at: string }) {
  const l = useLocale()
  const ed = useEdit()
  const v = getIn(S, at)
  if (!has(v?.label, l) && !ed) return null
  if (ed)
    return (
      <span className="more">
        <E at={`${at}.label`} nolink />
        <Arrow />
      </span>
    )
  return <More to={link(l, v.link)}><Rt v={v.label} /></More>
}

/** Nagłówek sekcji w duchu brutalizmu: ogromny tytuł na całą szerokość. */
function Head({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const title: string = plain(p.title?.[l])
  if (!title && !has(p.eyebrow, l) && !ed) return null
  return (
    <Reveal className="shead">
      <E at={`${at}.title`} as="h2" className={title.length > 14 ? 'mega mega--md' : 'mega'} />
      <div className="shead__row">
        {has(p.eyebrow, l) || ed ? <E at={`${at}.eyebrow`} as="p" className="kicker" /> : <span />}
        {(has(p.text, l) || has(p.more?.label, l) || ed) && (
          <div className="shead__aside">
            <E at={`${at}.text`} as="p" className="muted" />
            <MoreE at={`${at}.more`} />
          </div>
        )}
      </div>
    </Reveal>
  )
}

/** Czas w przeglądarce (na serwerze null) — do okien sprzedaży. */
function useNow() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => setNow(Date.now()), [])
  return now
}

/* ───────────── Strona główna ───────────── */

function Hero({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const ev = S.event
  return (
    <section className="hero3">
      <div className="hero3__grid wrap">
        <div className="hero3__copy">
          <p className="ohmark" aria-hidden="true">
            oh<b>!</b>targi.pl
          </p>
          <h1 className="hero3__logo">
            {S.settings.logoImg ? <Im at="settings.logoImg" className="hero3__logo-img" eager alt={ev.brand} sizes="(max-width: 800px) 80vw, 40vw" /> : <Logotype />}
            <span className="sr-only">, {t(ev.dates, l)}</span>
          </h1>
          <span className="rule" aria-hidden="true" />
          {(has(p.headline, l) || ed) && <E at={`${at}.headline`} as="p" className="hero3__headline" />}
          <div className="hero3__cta">
            <BtnE at={`${at}.btn1`} variant="pink" className="btn--lg" />
            <BtnE at={`${at}.btn2`} variant="outline" className="btn--lg" />
          </div>
          <p className="hero3__meta">
            <E at="event.dates" />
            <i aria-hidden="true" />
            <span>
              {ev.venue}, {t(ev.city, l)}
            </span>
          </p>
        </div>
        {(p.img || ed) && (
          <figure className="hero3__media">
            <span className="hero3__photo">
              <Im at={`${at}.img`} eager sizes="(max-width: 860px) 92vw, 46vw" alt={p.imgAlt || ''} />
            </span>
            {(has(p.imgCaption, l) || has(p.imgName, l) || ed) && (
              <figcaption className="hero3__cap">
                <E at={`${at}.imgCaption`} className="hero3__cap-k" />
                <E at={`${at}.imgName`} className="hero3__cap-n" />
              </figcaption>
            )}
          </figure>
        )}
      </div>
      <div className="hero3__count wrap">
        <E at={`${at}.countdownLabel`} className="hero3__count-l" />
        <Countdown
          labels={{
            days: t(ui.days, l),
            hours: t(ui.hours, l),
            minutes: t(ui.minutes, l),
          }}
        />
      </div>
    </section>
  )
}

function PhotoStrip({ at }: BP) {
  return (
    <section className="pband pband--short" aria-hidden="true">
      <div className="pband__media">
        <Im at={`${at}.img`} sizes="100vw" wide />
      </div>
    </section>
  )
}

function Ad({ p }: BP) {
  return (
    <div className="wrap ad-wrap">
      <AdSlot slot={p.slot} format={p.format} />
    </div>
  )
}

function Banners({ p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const any = (p.items ?? []).some((x: any) => bannersFor(x.slot, ['banner']).length)
  if (!any && !ed) return null
  return (
    <section className="wrap banners" aria-label={l === 'pl' ? 'Banery partnerów' : 'Partner banners'}>
      {(p.items ?? []).map((x: any) => (
        <BannerSlot key={x.slot} slot={x.slot} wide={x.wide} />
      ))}
    </section>
  )
}

function Tickets({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const now = useNow()
  if (!S.tickets.some((x) => x.active !== false)) return ed ? <Hidden what="Bilety" where="Bilety" /> : null
  return (
    <section className="sec wrap" id={p.anchor || undefined}>
      <Head at={at} p={p} />
      <div className={`tickets ${p.feat === 'light' ? 'tickets--light' : ''} tickets--n${S.tickets.filter((x) => x.active !== false).length}`}>
        {S.tickets.map((tk, i) => {
          if (tk.active === false) return null
          const soon = now && tk.saleFrom && now < Date.parse(tk.saleFrom)
          const over = now && tk.saleTo && now > Date.parse(tk.saleTo) + 86_400_000
          return (
            <Reveal as="article" key={tk.id} delay={i * 60} className={`ticket ${tk.featured ? 'ticket--featured' : ''}`}>
              <div className="ticket__top">
                <E at={`tickets.${i}.name`} as="h3" className="ticket__name" />
                {tk.featured && <span className="tag">{l === 'pl' ? 'Najczęściej wybierany' : 'Most popular'}</span>}
              </div>
              <E at={`tickets.${i}.note`} as="p" className="ticket__note" />
              <p className="ticket__price">{price(tk.price, l)}</p>
              {ed ? (
                <ul className="ticket__perks">
                  {tk.perks.map((_, j) => (
                    <E key={j} at={`tickets.${i}.perks.${j}`} as="li" />
                  ))}
                </ul>
              ) : (
                <Perks items={tk.perks.map((x) => x[l]).filter(Boolean)} />
              )}
              {soon || over ? (
                <span className="btn btn--outline" aria-disabled="true">
                  <span>{soon ? `${l === 'pl' ? 'Sprzedaż od' : 'On sale from'} ${date(tk.saleFrom!, l)}` : l === 'pl' ? 'Sprzedaż zakończona' : 'Sales closed'}</span>
                </span>
              ) : (
                <Btn to={`${pageHref(l, 'tickets')}?t=${tk.id}#kup`} variant={tk.featured ? 'pink' : 'outline'}>
                  {t(ui.buyTicket, l)}
                </Btn>
              )}
            </Reveal>
          )
        })}
      </div>
    </section>
  )
}

/** Co zawiera pakiet: pierwsze punkty widać od razu, reszta pod strzałką. „Nazwa – opis” → pogrubiona nazwa i opis pod nią. */
const PERKS_SHOWN = 4
function Perks({ items }: { items: string[] }) {
  const l = useLocale()
  const [open, setOpen] = useState(false)
  const id = useId()
  const more = items.length - PERKS_SHOWN
  const fold = more > 1
  const row = (x: string, j: number) => {
    const m = isHtml(x) ? null : x.match(/^(.{3,70}?)\s+[–—-]\s+(.+)$/s)
    return (
      <li key={j} data-r="text" hidden={fold && !open && j >= PERKS_SHOWN ? true : undefined}>
        {m ? (
          <>
            <b className="perk__t">{m[1]}</b>
            <span className="perk__d">{m[2]}</span>
          </>
        ) : (
          <Rt v={x} />
        )}
      </li>
    )
  }
  return (
    <div className="ticket__inc">
      <ul className="ticket__perks" id={id}>
        {items.map(row)}
      </ul>
      {fold && (
        <button type="button" className={`perks__more ${open ? 'is-open' : ''}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)}>
          <span>{open ? (l === 'pl' ? 'Zwiń listę' : 'Show less') : l === 'pl' ? `Co jeszcze zawiera pakiet (+${more})` : `Everything included (+${more})`}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  )
}

/** Opis osoby: kilka linijek, reszta po kliknięciu „Czytaj więcej”. */
export function Bio({ at, clamp = true, short = false }: { at: string; clamp?: boolean; short?: boolean }) {
  const l = useLocale()
  const ed = useEdit()
  const [open, setOpen] = useState(false)
  const v = getIn(S, at)
  const text = plain(String((v && typeof v === 'object' ? v[l] : v) ?? ''))
  if (!text && !ed) return null
  if (short && !ed)
    return (
      <div className="bio">
        <p data-r="text">{text.split(/\n{2,}/)[0]}</p>
      </div>
    )
  const long = clamp && text.length > 220
  return (
    <div className={`bio ${long && !open && !ed ? 'bio--clamp' : ''}`}>
      <Paras at={at} />
      {long && !ed && (
        <button type="button" className="bio__more" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? (l === 'pl' ? 'Zwiń' : 'Show less') : l === 'pl' ? 'Czytaj więcej' : 'Read more'}
        </button>
      )}
    </div>
  )
}

function Faces({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  if (!S.faces.length) return ed ? <Hidden what="Twarze" where="Twarze" /> : null
  const all = S.faces.map((f, i) => ({ f, i }))
  // osoba z zaznaczonym „Ambasador”; dla starszych danych — rola zawierająca „ambasador”
  const flagged = all.filter(({ f }) => f.ambassador)
  const amb = flagged.length ? flagged : all.filter(({ f }) => /ambasad|ambassad/i.test(`${f.role?.pl ?? ''} ${f.role?.en ?? ''}`)).slice(0, 1)
  const rest = all.filter((x) => !amb.includes(x))
  const ambTitle = l === 'pl' ? 'Ambasador' : 'Ambassador'
  return (
    <section className="sec faces6" id={p.anchor || undefined}>
      <div className="wrap">
        <Head at={at} p={p} />
      </div>
      {amb.map(({ f, i }) => (
        <div key={i} className="amb">
          <div className="amb__in wrap">
            <Reveal className="amb__media" shape={f.shape}>
              <Im at={`faces.${i}.img`} sizes="(max-width: 860px) 90vw, 40vw" alt={f.name} />
              {p.sample && <span className="ph__label">{l === 'pl' ? 'Zdjęcie przykładowe' : 'Sample photo'}</span>}
            </Reveal>
            <Reveal className="amb__copy" delay={80}>
              {ed || has(p.ambassadorTitle, l) ? <E at={`${at}.ambassadorTitle`} as="p" className="amb__big" /> : <p className="amb__big" data-r="title" style={{ '--n': wordEm(ambTitle.toUpperCase()) } as CSSProperties}>{ambTitle}</p>}
              <E at={`faces.${i}.name`} as="h3" className="amb__name" />
              <E at={`faces.${i}.role`} as="p" className="amb__role" />
              <span className="rule" aria-hidden="true" />
              <Bio at={`faces.${i}.bio`} clamp={false} />
            </Reveal>
          </div>
        </div>
      ))}
      {rest.length > 0 && (
        <div className="wrap people">
          <Reveal className="people__head">
            {ed || has(p.othersTitle, l) ? <E at={`${at}.othersTitle`} as="h3" className="people__t" /> : <h3 className="people__t">{l === 'pl' ? 'Artyści, prelegenci, gwiazdy' : 'Artists, speakers, stars'}</h3>}
            <E at={`${at}.othersText`} as="p" className="muted" />
          </Reveal>
          <div className="people__grid">
            {rest.map(({ f, i }, n) => (
              <Reveal as="article" key={i} delay={(n % 3) * 70} className="person">
                <div className="person__media" data-sh={f.shape || undefined}>
                  <Im at={`faces.${i}.img`} sizes="(max-width: 700px) 90vw, 30vw" alt={f.name} />
                </div>
                <E at={`faces.${i}.role`} as="p" className="person__role" />
                <E at={`faces.${i}.name`} as="h4" className="person__name" />
                {faceHasPage(f) && !ed ? (
                  <>
                    <Bio at={`faces.${i}.bio`} clamp={false} short />
                    <Link to={faceHref(l, f)} className="mc2__more">
                      {l === 'pl' ? 'Czytaj więcej' : 'Read more'}
                      <span aria-hidden="true">→</span>
                    </Link>
                  </>
                ) : (
                  <Bio at={`faces.${i}.bio`} />
                )}
              </Reveal>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function Tiles({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  if (!p.items?.length && !ed) return null
  return (
    <section className="sec sec--flush wrap">
      <div className="grid4">
        {(p.items ?? []).map((f: any, i: number) => (
          <Reveal key={i} delay={i * 60}>
            <Link to={link(l, f.link) || '#'} className="tile">
              <div className="tile__media tile__media--tall">
                <Im at={`${at}.items.${i}.img`} sizes="(max-width: 800px) 50vw, 25vw" />
              </div>
              <div className="tile__cap">
                <E at={`${at}.items.${i}.name`} className="tile__name" nolink />
                <E at={`${at}.items.${i}.meta`} className="tile__meta" nolink />
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function Split({ at, p }: BP) {
  const copy = (
    <Reveal className="split2__copy" delay={p.reverse ? 80 : 0}>
      <E at={`${at}.kicker`} as="p" className="kicker" />
      <E at={`${at}.title`} as="h2" className="h2" />
      <Paras at={`${at}.text`} className="muted" />
      {p.list?.length > 0 && (
        <ul className="list">
          {p.list.map((_: unknown, i: number) => (
            <E key={i} at={`${at}.list.${i}`} as="li" />
          ))}
        </ul>
      )}
      {p.facts?.length > 0 && (
        <dl className="facts-inline">
          {p.facts.map((_: unknown, i: number) => (
            <div key={i}>
              <E at={`${at}.facts.${i}.k`} as="dt" />
              <E at={`${at}.facts.${i}.v`} as="dd" />
            </div>
          ))}
        </dl>
      )}
      <div className="btn-row">
        <BtnE at={`${at}.btn`} />
        <MoreE at={`${at}.more`} />
      </div>
    </Reveal>
  )
  const media = (
    <Reveal className="split2__media" delay={p.reverse ? 0 : 80}>
      <Im at={`${at}.img`} sizes="(max-width: 800px) 100vw, 55vw" />
    </Reveal>
  )
  return (
    <section className={`split2 ${p.reverse ? 'split2--rev' : ''} wrap`}>
      {p.reverse ? media : copy}
      {p.reverse ? copy : media}
    </section>
  )
}

function Band({ at, p }: BP) {
  const ed = useEdit()
  return (
    <section className={`band ${p.img ? 'band--img' : ''}`}>
      {(p.img || (ed && p.img !== undefined)) && (
        <div className="band__bg" aria-hidden="true">
          <Im at={`${at}.img`} sizes="100vw" />
        </div>
      )}
      <Reveal className="band__inner wrap">
        <E at={`${at}.kicker`} as="p" className="kicker" />
        <E at={`${at}.text`} as="p" className="band__text" />
        <div className="btn-row btn-row--center">
          <BtnE at={`${at}.btn1`} variant="light" className="btn--lg" />
          <BtnE at={`${at}.btn2`} variant="outline" className="btn--lg" />
        </div>
      </Reveal>
    </section>
  )
}

function Stats() {
  const l = useLocale()
  const ed = useEdit()
  if (!S.stats.length) return ed ? <Hidden what="Liczby" where="Liczby" /> : null
  return (
    <section className="stats wrap" aria-label={l === 'pl' ? 'W liczbach' : 'In numbers'}>
      {S.stats.map((_, i) => (
        <Reveal key={i} delay={i * 50} className="stat">
          <E at={`stats.${i}.value`} className="stat__v" />
          <E at={`stats.${i}.label`} className="stat__l" />
        </Reveal>
      ))}
    </section>
  )
}

function Zones({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  if (!S.zones.length) return ed ? <Hidden what="Strefy" where="Strefy" /> : null
  return (
    <section className="sec wrap">
      <Head at={at} p={p} />
      <div className="zones">
        {S.zones.map((z, i) => {
          const name = t(z.name, l)
          const word = name.replace(/^(Strefa|Zone)\s+/i, '').replace(/\s+(Zone|Strefa)$/i, '')
          if (z.img)
            return (
              <Reveal key={z.short} delay={i * 50}>
                <Link to={zoneHref(l, z)} className="zcard">
                  <span className="zcard__media">
                    <Im at={`zones.${i}.img`} sizes="(max-width: 600px) 50vw, (max-width: 1000px) 33vw, 20vw" alt={name} />
                  </span>
                  <span className="zcard__k">
                    {l === 'pl' ? 'Strefa' : 'Zone'} <span>{String(i + 1).padStart(2, '0')}</span>
                  </span>
                  <span className={`zcard__name ${word.length > 8 ? 'zcard__name--long' : ''}`}>{word}</span>
                  {z.partner && (
                    <span className="zcard__meta">
                      {l === 'pl' ? 'partner strefy' : 'zone partner'} <b>{z.partner}</b>
                    </span>
                  )}
                </Link>
              </Reveal>
            )
          return (
            <Reveal key={z.short} delay={i * 50}>
              <Link to={zoneHref(l, z)} className={`zone zone--type ${i % 2 ? 'zone--dark' : ''}`}>
                {z.img && (
                  <span className="zone__media">
                    <Im at={`zones.${i}.img`} sizes="(max-width: 800px) 50vw, 20vw" alt={name} />
                  </span>
                )}
                <span className="zone__top">
                  <span className="ohmark">
                    oh<b>!</b>targi.pl
                  </span>
                  <span className="zone__n">{String(i + 1).padStart(2, '0')}</span>
                </span>
                <span className="zone__body">
                  <span className="zone__k">{l === 'pl' ? 'Strefa' : 'Zone'}</span>
                  <span className={`zone__name ${word.length > 8 ? 'zone__name--long' : ''}`}>{word}</span>
                  <span className="rule" aria-hidden="true" />
                </span>
                {z.partner && (
                  <span className="zone__meta">
                    {l === 'pl' ? 'partner strefy' : 'zone partner'}
                    <b>{z.partner}</b>
                  </span>
                )}
              </Link>
            </Reveal>
          )
        })}
      </div>
    </section>
  )
}

export function SeatsBar({ m }: { m: Masterclass }) {
  const l = useLocale()
  const left = mcLeft(m, useAvailability())
  if (!m.seats) return null
  const pct = Math.round(((m.seats - left) / m.seats) * 100)
  return (
    <div className={`seats ${left === 0 ? 'seats--out' : left <= 5 ? 'seats--low' : ''}`}>
      <div className="seats__bar">
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="seats__txt">{left === 0 ? t(ui.soldOut, l) : `${t(ui.seatsLeft, l)}: ${left}/${m.seats}`}</span>
    </div>
  )
}

/** Czy na warsztat można się już zapisać (jest cena i miejsca). */
export const mcOpen = (m: Masterclass) => m.price > 0 && m.seats > 0

/** Karta warsztatu: zdjęcie prowadzącego, termin, opis, prowadzący (z linkiem do jego podstrony), miejsca i cena. */
export function McCard({ i, onPerson = false }: { i: number; /** karta na podstronie prowadzącego: bez biogramu i linku do niej */ onPerson?: boolean }) {
  const avail = useAvailability()
  const l = useLocale()
  const ed = useEdit()
  const pl = l === 'pl'
  const m = S.masterclasses[i]
  const person = onPerson ? undefined : faceByName(m.host)
  return (
    <Reveal as="article" delay={(i % 3) * 60} className="mc2">
      <div className="mc2__media">
        {person && !ed ? (
          <Link to={faceHref(l, person)} aria-label={`${pl ? 'O prowadzącym' : 'About'}: ${m.host}`} tabIndex={-1}>
            <Im at={`masterclasses.${i}.img`} sizes="(max-width: 800px) 100vw, 40vw" alt={m.host} />
          </Link>
        ) : (
          <Im at={`masterclasses.${i}.img`} sizes="(max-width: 800px) 100vw, 40vw" alt={m.host} />
        )}
      </div>
      <div className="mc2__body">
        <p className="mc2__when">
          {has(m.day, l) && <span>{t(m.day, l)}</span>}
          <span>{m.time || (pl ? 'Termin wkrótce' : 'Time to be announced')}</span>
        </p>
        <E at={`masterclasses.${i}.title`} as="h3" className="mc2__title" />
        {(has(m.desc, l) || ed) && <Bio at={`masterclasses.${i}.desc`} />}
        {(m.host || ed) && (
          <div className="mc2__host">
            <p className="mc2__k">{pl ? 'Prowadzi' : 'Led by'}</p>
            {person && !ed ? (
              <p className="mc2__name">
                <Link to={faceHref(l, person)}>{m.host}</Link>
              </p>
            ) : (
              <E at={`masterclasses.${i}.host`} as="p" className="mc2__name" />
            )}
            {(has(m.hostRole, l) || ed) && <E at={`masterclasses.${i}.hostRole`} as="p" className="mc2__role" />}
            {!onPerson && (has(m.hostBio, l) || ed) && <Bio at={`masterclasses.${i}.hostBio`} clamp={!person} short={Boolean(person)} />}
            {person && !ed && (
              <Link to={faceHref(l, person)} className="mc2__more">
                {pl ? `Poznaj ${/a$/i.test(m.host.split(' ')[0]) ? 'prowadzącą' : 'prowadzącego'}` : 'Meet the host'}
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        )}
        <SeatsBar m={m} />
        <div className="mc__foot">
          <span className="mc__price">{m.price > 0 ? price(m.price, l) : pl ? 'Cena wkrótce' : 'Price coming soon'}</span>
          {!mcOpen(m) ? (
            <span className="muted">{pl ? 'Zapisy wkrótce' : 'Booking opens soon'}</span>
          ) : mcLeft(m, avail) > 0 ? (
            <Btn to={`${pageHref(l, 'tickets')}#kup`} variant="pink">
              {pl ? 'Zapisz się' : 'Book'}
            </Btn>
          ) : (
            <span className="muted">{t(ui.soldOut, l)}</span>
          )}
        </div>
      </div>
    </Reveal>
  )
}

function Masterclasses({ at, p }: BP) {
  const ed = useEdit()
  if (!S.masterclasses.length) return ed ? <Hidden what="Masterclass" where="Masterclass" /> : null
  const body = (
    <>
      <Head at={at} p={p} />
      <div className={`mc2-list ${S.masterclasses.length > 2 ? 'mc2-list--grid' : ''}`}>
        {S.masterclasses.map((m, i) => (
          <McCard key={m.id} i={i} />
        ))}
      </div>
    </>
  )
  return p.tint ? (
    <section className="sec sec--tint" id={p.anchor || undefined}>
      <div className="wrap">{body}</div>
    </section>
  ) : (
    <section className="sec wrap" id={p.anchor || undefined}>
      {body}
    </section>
  )
}

function Experts({ at, p }: BP) {
  const ed = useEdit()
  const list = p.limit > 0 ? S.experts.slice(0, p.limit) : S.experts
  if (!list.length) return ed ? <Hidden what="Eksperci" where="Eksperci" /> : null
  return (
    <section className="sec wrap" id={p.anchor || undefined}>
      <Head at={at} p={p} />
      <div className="grid4">
        {list.map((e, i) => (
          <Reveal as="article" key={i} delay={i * 50} className="tile">
            <div className="tile__media tile__media--tall">
              <Im at={`experts.${i}.img`} sizes="(max-width: 800px) 50vw, 25vw" alt={e.name} />
            </div>
            <div className="tile__cap tile__cap--stack">
              <E at={`experts.${i}.name`} className="tile__name" />
              <E at={`experts.${i}.role`} className="tile__meta" />
            </div>
            <Bio at={`experts.${i}.bio`} />
          </Reveal>
        ))}
      </div>
    </section>
  )
}

/** Logo partnera / wystawcy: przezroczyste tło z asystenta, ta sama optyczna wielkość dla każdego kształtu. */
function LogoCard({ at, x }: { at: string; x: { name: string; logo?: string; url?: string } }) {
  const inner = x.logo ? <Im at={`${at}.logo`} alt={x.name} sizes="240px" className="logo__img" /> : <span className="logo__txt">{x.name}</span>
  return x.url ? (
    <a className="logo" href={x.url} target="_blank" rel="noopener" aria-label={x.name} title={x.name}>
      {inner}
    </a>
  ) : (
    <span className="logo" title={x.name}>
      {inner}
    </span>
  )
}

function Partners({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const [tab, setTab] = useState<number | null>(null)
  const groups = (p.compact ? S.partners.slice(0, 3) : S.partners).map((g, gi) => ({ g, gi })).filter(({ g }) => g.items?.length)
  const total = groups.reduce((n, { g }) => n + g.items.length, 0)
  if (!total) return ed ? <Hidden what="Partnerzy" where="Partnerzy" /> : null
  const tabs = groups.length > 1 && p.filter !== false
  const shown = tab === null ? groups : groups.filter(({ gi }) => gi === tab)
  return (
    <section className="sec wrap" id={p.anchor || undefined}>
      <Head at={at} p={p} />
      {tabs && (
        <div className="ptabs" role="tablist" aria-label={l === 'pl' ? 'Rodzaj partnera' : 'Partner type'}>
          <button role="tab" aria-selected={tab === null} className={`ptab ${tab === null ? 'ptab--on' : ''}`} onClick={() => setTab(null)}>
            {l === 'pl' ? 'Wszyscy' : 'All'} <b>{total}</b>
          </button>
          {groups.map(({ g, gi }) => (
            <button key={gi} role="tab" aria-selected={tab === gi} className={`ptab ${tab === gi ? 'ptab--on' : ''}`} onClick={() => setTab(gi)}>
              {t(g.tier, l)} <b>{g.items.length}</b>
            </button>
          ))}
        </div>
      )}
      <div className="logos">
        {shown.map(({ g, gi }) => (
          <div key={gi} className="logos__group">
            {(!tabs || tab === null) && <E at={`partners.${gi}.tier`} as="p" className="logos__tier" />}
            <div className="logos__row">
              {g.items.map((x, i) => (
                <LogoCard key={i} at={`partners.${gi}.items.${i}`} x={x} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

const livePosts = () => S.posts.filter((x) => !x.draft)

function Feed({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const posts = livePosts()
  if (!posts.length) return ed ? <Hidden what="Aktualności" where="Aktualności" /> : null
  const tile = (i: number) => {
    const post = posts[i]
    if (!post) return null
    return (
      <Link to={postHref(l, post)} className="feed__tile">
        <Im at={`posts.${S.posts.indexOf(post)}.img`} sizes="(max-width: 800px) 50vw, 25vw" />
        <span className="feed__cap"><Rt v={post.title} /></span>
      </Link>
    )
  }
  return (
    <section className="feed wrap">
      <Reveal className="feed__copy">
        <E at={`${at}.kicker`} as="p" className="kicker" />
        <E at={`${at}.title`} as="h2" className="h2" />
        <MoreE at={`${at}.more`} />
      </Reveal>
      <div className="feed__grid">
        {tile(0)}
        <div className="feed__tile feed__tile--text">
          <E at={`${at}.quoteTitle`} as="p" />
          <E at={`${at}.quoteText`} as="p" />
        </div>
        {p.slot && <AdSlot slot={p.slot} format="tile" />}
        {tile(1)}
      </div>
    </section>
  )
}

export function NewsGrid({ limit = 0 }: { limit?: number }) {
  const l = useLocale()
  const posts = livePosts()
  return (
    <div className="grid3">
      {(limit > 0 ? posts.slice(0, limit) : posts).map((post, i) => (
        <Reveal as="article" key={post.slug} delay={i * 60} className="tile">
          <Link to={postHref(l, post)}>
            <div className="tile__media tile__media--wide">
              <Im at={`posts.${S.posts.indexOf(post)}.img`} sizes="(max-width: 800px) 100vw, 33vw" />
            </div>
            <p className="post__date">{date(post.date, l)}</p>
            <h3 className="h3" data-r="item"><Rt v={post.title} /></h3>
            <p className="post__excerpt" data-r="text"><Rt v={post.excerpt} /></p>
          </Link>
        </Reveal>
      ))}
    </div>
  )
}

function News({ p }: BP) {
  const ed = useEdit()
  if (!livePosts().length) return ed ? <Hidden what="Aktualności" where="Aktualności" /> : null
  return (
    <section className="sec wrap">
      <NewsGrid limit={p.limit} />
    </section>
  )
}

function Newsletter({ at }: BP) {
  return (
    <section className="nlb wrap">
      <Reveal className="nlb__copy">
        <p className="kicker">Newsletter</p>
        <E at={`${at}.title`} as="h2" className="h2" />
        <E at={`${at}.text`} as="p" className="muted" />
      </Reveal>
      <Reveal className="nlb__form" delay={80}>
        <NewsletterForm />
      </Reveal>
    </section>
  )
}

/* ───────────── Podstrony ───────────── */

/** Nagłówek podstrony: atłasowe bordo jak na grafikach, duży tytuł i zawsze zdjęcie po prawej. */
function PageHero({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const ev = S.event
  const fb = fallbackImg(String(p.title?.pl ?? at))
  const film = Boolean(p.src || p.film)
  return (
    <section className={`phero6 ${film ? 'phero6--film' : ''}`.trim()}>
      <div className="phero6__in wrap">
        <div className="phero6__copy">
          <p className="phero6__ed">
            {ev.edition}
            <span aria-hidden="true"> · </span>
            {ev.brand}
          </p>
          <E at={`${at}.title`} as="h1" className="phero6__title" />
          {(has(p.eyebrow, l) || ed) && <E at={`${at}.eyebrow`} as="p" className="phero6__eyebrow" />}
          {(has(p.lead, l) || ed) && <E at={`${at}.lead`} as="p" className="phero6__lead" />}
          {(has(p.btn?.label, l) || (ed && p.btn)) && (
            <div className="phero__actions">
              <BtnE at={`${at}.btn`} variant="pink" />
            </div>
          )}
          <p className="phero6__meta">
            <b>{t(ev.dates, l)}</b>
            <span>
              {ev.venue}, {t(ev.city, l)}
            </span>
          </p>
        </div>
        {film ? (
          <Player at={at} p={p} sound={['z dźwiękiem', 'with sound']} className="vid__frame--wide" />
        ) : (
          <div className={`phero6__media ${String(p.img || fb).startsWith('hj-arms') ? 'phero6__media--cut' : ''}`}>
            {p.img || ed ? <Im at={`${at}.img`} eager sizes="(max-width: 800px) 70vw, 34vw" /> : <Img name={fb} eager sizes="(max-width: 800px) 70vw, 34vw" />}
          </div>
        )}
      </div>
    </section>
  )
}

function ImageCards({ at, p }: BP) {
  const ed = useEdit()
  if (!p.items?.length && !ed) return null
  return (
    <section className="sec wrap">
      <Head at={at} p={p} />
      <div className="who">
        {(p.items ?? []).map((_: unknown, i: number) => (
          <Reveal key={i} delay={i * 60} className="who__item">
            <Im at={`${at}.items.${i}.img`} sizes="(max-width: 800px) 50vw, 25vw" />
            <E at={`${at}.items.${i}.title`} as="h3" />
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function FaqBlock({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  if (!S.faq.length) return ed ? <Hidden what="FAQ" where="FAQ" /> : null
  const body = (
    <>
      <Head at={at} p={p} />
      <div className="faq__list">
        {S.faq.map((_, i) => (
          <details key={i} className="faq__item" open={ed ? true : undefined}>
            <E at={`faq.${i}.q`} as="summary" />
            <E at={`faq.${i}.a`} as="p" />
          </details>
        ))}
      </div>
      {(has(p.noteText, l) || has(p.noteKicker, l)) && (
        <Reveal className="faq__note">
          <E at={`${at}.noteKicker`} as="p" className="kicker" />
          <E at={`${at}.noteText`} as="p" />
        </Reveal>
      )}
    </>
  )
  return p.tint ? (
    <section className="sec sec--tint faq">
      <div className="wrap">{body}</div>
    </section>
  ) : (
    <section className="sec wrap faq">{body}</section>
  )
}

function Cards({ at, p }: BP) {
  const ed = useEdit()
  const offer = p.style === 'offer'
  if (!p.items?.length && !ed) return null
  const body = (
    <>
      <Head at={at} p={p} />
      <div className={`${offer ? 'offer' : 'packs'} cards--n${Math.min((p.items ?? []).length, 8)}`}>
        {(p.items ?? []).map((_: unknown, i: number) => (
          <Reveal as="article" key={i} delay={i * 60} className={offer ? 'offer__item' : 'pack'}>
            {offer && <span className="offer__k">{String(i + 1).padStart(2, '0')}</span>}
            <E at={`${at}.items.${i}.title`} as="h3" />
            <E at={`${at}.items.${i}.text`} as="p" />
          </Reveal>
        ))}
      </div>
    </>
  )
  return p.tint ? (
    <section className="sec sec--tint">
      <div className="wrap">{body}</div>
    </section>
  ) : (
    <section className="sec wrap">{body}</section>
  )
}

const MAIL_LABELS: [keyof typeof S.event.emails, { pl: string; en: string }][] = [
  ['kontakt', { pl: 'Kontakt ogólny', en: 'General' }],
  ['wystawcy', { pl: 'Wystawcy', en: 'Exhibitors' }],
  ['bilety', { pl: 'Bilety', en: 'Tickets' }],
  ['partnerzy', { pl: 'Partnerzy', en: 'Partners' }],
  ['media', { pl: 'Media', en: 'Press' }],
  ['vip', { pl: 'Goście VIP', en: 'VIP guests' }],
]

function FormBlock({ at, p }: BP) {
  const l = useLocale()
  const mail = p.email && p.email !== 'all' ? S.event.emails[p.email as 'kontakt'] : ''
  return (
    <section className="sec wrap split">
      <Reveal className="split__copy">
        <E at={`${at}.kicker`} as="p" className="kicker" />
        <E at={`${at}.title`} as="h2" className="split__title" />
        <Paras at={`${at}.text`} />
        {p.email === 'all' && (
          <>
            <ul className="mails">
              {/* ten sam adres dla kilku spraw = jeden wiersz z połączonymi etykietami */}
              {[...new Set(MAIL_LABELS.map(([k]) => S.event.emails[k]).filter(Boolean))].map((mail) => (
                <li key={mail}>
                  <span>
                    {MAIL_LABELS.filter(([k]) => S.event.emails[k] === mail)
                      .map(([, label]) => t(label, l))
                      .join(' · ')}
                  </span>
                  <a href={`mailto:${mail}`}>{mail}</a>
                </li>
              ))}
              {MAIL_LABELS.filter(([k]) => S.event.phones?.[k]).map(([k, label]) => (
                <li key={`tel-${k}`}>
                  <span>
                    {l === 'pl' ? 'Telefon' : 'Phone'} · {t(label, l)}
                  </span>
                  <Phone k={k} />
                </li>
              ))}
            </ul>
            <p className="muted">
              {l === 'pl' ? 'Organizator' : 'Organiser'}: {S.event.organizer}
            </p>
          </>
        )}
        {mail && (
          <p className="contact-line">
            <a href={`mailto:${mail}`}>{mail}</a>
            <Phone k={p.email} />
          </p>
        )}
        <BtnE at={`${at}.btn`} variant="outline" />
      </Reveal>
      <Reveal className="split__form" delay={100}>
        <LeadForm kind={p.kind as LeadKind} fields={leadFields(p.kind)} submitLabel={p.submit} success={p.success} />
      </Reveal>
    </section>
  )
}

function ExhibitForm({ at, p }: BP) {
  const ed = useEdit()
  return (
    <section className="exform wrap" id={p.anchor || undefined}>
      <div className="exform__copy">
        <E at={`${at}.title`} as="h1" className="phero__title" />
        <E at={`${at}.lead`} as="p" className="phero__lead" />
        <p className="exform__mail contact-line">
          <a href={`mailto:${S.event.emails.wystawcy}`}>{S.event.emails.wystawcy}</a>
          <Phone k="wystawcy" />
        </p>
        <div className="exform__media tile__media tile__media--wide">
          {p.img || ed ? <Im at={`${at}.img`} eager sizes="(max-width: 860px) 100vw, 40vw" /> : <Img name="b-nails" eager sizes="(max-width: 860px) 100vw, 40vw" />}
        </div>
      </div>
      <div className="exform__form">
        <LeadForm kind="exhibitor" fields={leadFields('exhibitor')} submitLabel={p.submit} success={p.success} />
      </div>
    </section>
  )
}

function Facts({ at, p }: BP) {
  const ed = useEdit()
  if (!p.items?.length && !ed) return null
  return (
    <section className="sec wrap">
      <div className="facts">
        {(p.items ?? []).map((_: unknown, i: number) => (
          <Reveal key={i} delay={i * 50} className="fact">
            <E at={`${at}.items.${i}.k`} as="h3" />
            <E at={`${at}.items.${i}.v`} as="p" />
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function MapBlock({ p }: BP) {
  const ed = useEdit()
  return (
    <section className="sec wrap">
      <div className="map">{ed ? <div className="e-empty">Mapa (podgląd wyłączony w edytorze)</div> : <iframe title="Mapa" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={p.src} />}</div>
    </section>
  )
}

function TextBlock({ at }: BP) {
  return (
    <section className="legal wrap">
      <E at={`${at}.title`} as="h1" />
      <Paras at={`${at}.body`} className="muted" />
    </section>
  )
}

function Buttons({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  return (
    <section className="sec wrap center">
      <div className="btn-row btn-row--center">
        {(p.items ?? []).map((x: any, i: number) =>
          x.variant === 'link' ? (
            ed ? (
              <span key={i} className="link">
                <E at={`${at}.items.${i}.label`} />
              </span>
            ) : (
              <Link key={i} to={link(l, x.link) || '#'} className="link">
                <Rt v={x.label} />
              </Link>
            )
          ) : (
            <BtnE key={i} at={`${at}.items.${i}`} />
          ),
        )}
      </div>
    </section>
  )
}

/* ───────────── Moduły: program, katalog ───────────── */

function Schedule() {
  const l = useLocale()
  const ed = useEdit()
  const pl = l === 'pl'
  const [day, setDay] = useState(0)
  const [zone, setZone] = useState<string | null>(null)
  const d = Math.min(day, S.program.length - 1)
  const items = (S.program[d]?.items ?? []).map((it, i) => ({ it, i })).filter(({ it }) => !zone || it.zone === zone)
  if (!S.program.some((x) => x.items?.length)) return ed ? <Hidden what="Program" where="Program" /> : null
  return (
    <section className="sec wrap">
      <div className="tabs" role="tablist">
        {S.program.map((x, i) => (
          <button key={i} role="tab" aria-selected={d === i} className={`tab ${d === i ? 'tab--on' : ''}`} onClick={() => setDay(i)}>
            <span className="tab__day">{t(x.day, l)}</span>
            <span className="tab__date">{x.date}</span>
          </button>
        ))}
      </div>
      <div className="filters">
        <button className={`chip ${zone === null ? 'chip--on' : ''}`} onClick={() => setZone(null)}>
          {pl ? 'Wszystko' : 'All'}
        </button>
        {S.zones.map((z) => (
          <button key={z.short} className={`chip ${zone === z.short ? 'chip--on' : ''}`} onClick={() => setZone(z.short)}>
            {z.short}
          </button>
        ))}
      </div>
      <ol className="agenda">
        {items.map(({ it, i }) => (
          <li key={i} className="agenda__item">
            <span className="agenda__time">{it.time}</span>
            <div className="agenda__main">
              <E at={`program.${d}.items.${i}.title`} as="h3" />
              {it.host && <p>{it.host}</p>}
            </div>
            <E at={`program.${d}.items.${i}.stage`} className="agenda__stage" />
          </li>
        ))}
        {!items.length && <li className="agenda__empty">{pl ? 'Brak wydarzeń w tej strefie tego dnia.' : 'No sessions in this zone on this day.'}</li>}
      </ol>
    </section>
  )
}

export function ExhibitorCard({ i }: { i: number }) {
  const l = useLocale()
  const e = S.exhibitors[i]
  const logo = e.logo ? <Im at={`exhibitors.${i}.logo`} alt={e.name} sizes="160px" className="exh__img" /> : e.name
  return (
    <article className="exh">
      {e.url ? (
        <a className="exh__logo" href={e.url} target="_blank" rel="noopener">
          {logo}
        </a>
      ) : (
        <div className="exh__logo">{logo}</div>
      )}
      <div className="exh__meta">
        <E at={`exhibitors.${i}.name`} as="h3" />
        <E at={`exhibitors.${i}.category`} as="p" />
      </div>
      <span className="exh__stand">
        {l === 'pl' ? 'Stoisko' : 'Stand'} {e.stand}
      </span>
    </article>
  )
}

function Catalog({ p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const pl = l === 'pl'
  const [zone, setZone] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const list = S.exhibitors.map((e, i) => ({ e, i })).filter(({ e }) => (!zone || e.zone === zone) && e.name.toLowerCase().includes(q.toLowerCase()))
  if (!S.exhibitors.length) return ed ? <Hidden what="Katalog wystawców" where="Wystawcy" /> : null
  const zones = S.zones.filter((z) => S.exhibitors.some((e) => e.zone === z.short))
  return (
    <section className="sec wrap">
      <div className="cat__tools">
        <input className="cat__search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={pl ? 'Szukaj marki…' : 'Search brands…'} aria-label={pl ? 'Szukaj' : 'Search'} />
        <div className="filters">
          <button className={`chip ${zone === null ? 'chip--on' : ''}`} onClick={() => setZone(null)}>
            {pl ? 'Wszystkie' : 'All'}
          </button>
          {zones.map((z) => (
            <button key={z.short} className={`chip ${zone === z.short ? 'chip--on' : ''}`} onClick={() => setZone(z.short)}>
              {t(z.name, l)} <b>{S.exhibitors.filter((e) => e.zone === z.short).length}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="cat">
        {list.map(({ i }, n) => (
          <div key={i} className="cat__wrap">
            <ExhibitorCard i={i} />
            {n === 5 && p.slot && <AdSlot slot={p.slot} format="tile" />}
          </div>
        ))}
      </div>
    </section>
  )
}


/* ───────────── Grafiki marki, ruchome napisy, social media, atrakcje ───────────── */

/** Link w treści: wewnętrzny (router) albo zewnętrzny. */
function Go({ to, className, children, label }: { to: string; className?: string; children: ReactNode; label?: string }) {
  if (!to) return <div className={className}>{children}</div>
  if (/^(https?:|mailto:|tel:|#)/.test(to))
    return (
      <a className={className} href={to} aria-label={label} target={/^https?:/.test(to) ? '_blank' : undefined} rel={/^https?:/.test(to) ? 'noopener' : undefined}>
        {children}
      </a>
    )
  return (
    <Link className={className} to={to} aria-label={label}>
      {children}
    </Link>
  )
}

/** Gotowe grafiki promocyjne (np. z kampanii): szeroka na komputer, pionowa na telefon. */
function Promo({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const items: any[] = (p.items ?? []).filter((x: any) => x.img || ed)
  if (!items.length) return ed ? <Hidden what="Grafiki promocyjne" where="w tym bloku (pole „Grafiki”)" /> : null
  return (
    <section className={`promo wrap promo--${Math.min(items.length, 3)}`}>
      {has(p.heading, l) && <h1 className="sr-only">{t(p.heading, l)}</h1>}
      {items.map((x, i) => (
        <Reveal
          key={i}
          delay={i * 70}
          className="promo__item"
          style={
            {
              '--ar': builtinAr(x.img) || imgMeta(x.img ?? '')?.ar || undefined,
              '--arm': builtinAr(x.imgMobile) || imgMeta(x.imgMobile ?? '')?.ar || undefined,
            } as CSSProperties
          }
        >
          <Go to={ed ? '' : link(l, x.link)} className="promo__link" label={t(x.alt, l) || undefined}>
            <picture>
              {!ed && x.imgMobile && <source media="(max-width: 700px)" srcSet={imgSet(x.imgMobile, true)} sizes="100vw" />}
              <Im at={`${at}.items.${i}.img`} sizes={items.length > 1 ? `(max-width: 700px) 100vw, ${Math.round(100 / items.length)}vw` : '100vw'} alt={t(x.alt, l)} wide eager={i === 0 && p.heading} />
            </picture>
          </Go>
        </Reveal>
      ))}
    </section>
  )
}

/** Ruchome napisy na tle zdjęcia (np. ambasador z pędzlami). */
function Marquee({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const rows: any[] = p.rows ?? []
  if (!rows.length && !ed) return null
  const speed = Math.max(12, Number(p.speed) || 38)
  return (
    <section className={`marq ${p.img ? 'marq--photo' : ''} ${p.dark ? 'marq--dark' : ''} ${ed ? 'marq--static' : ''}`} aria-label={rows.map((r) => t(r, l)).join(' · ').replace(/\*/g, '')}>
      {(p.img || ed) && (
        <div className="marq__photo">
          <Im at={`${at}.img`} sizes="(max-width: 800px) 100vw, 60vw" />
        </div>
      )}
      <div className="marq__rows" aria-hidden={!ed}>
        {rows.map((r, i) => (
          <div key={i} className={`marq__row marq__row--${i % 3} ${i % 2 ? 'marq__row--rev' : ''}`} style={{ '--d': `${speed + i * 7}s` } as CSSProperties}>
            {ed ? (
              <E at={`${at}.rows.${i}`} className="marq__item" />
            ) : (
              <div className="marq__track">
                {[0, 1].map((k) => (
                  <span key={k} className="marq__chunk">
                    {[0, 1, 2, 3].map((n) => (
                      <span key={n} className="marq__item">
                        <Rt v={r} />
                        <i aria-hidden="true">✦</i>
                      </span>
                    ))}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {(has(p.btn?.label, l) || ed) && (
        <div className="marq__cta">
          <BtnE at={`${at}.btn`} variant="pink" className="btn--lg" />
        </div>
      )}
    </section>
  )
}

const NET_ICON: Record<string, string> = {
  instagram: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm5.3-1.6a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2z',
  facebook: 'M14 8V6.5c0-.8.5-1.5 1.6-1.5H17V2h-2.6C11.6 2 10.6 3.8 10.6 6.2V8H8v3h2.6v11H14V11h2.7l.4-3z',
  tiktok: 'M16.5 2c.3 2.3 1.7 3.9 4 4.1v3.1c-1.5.1-2.8-.4-4-1.2v6.6c0 4-3.3 6.4-6.6 6.4-3.6 0-6.4-2.8-6.4-6.3 0-3.7 3.2-6.6 7.1-6.2v3.3c-1.8-.4-3.6.8-3.6 2.8 0 1.6 1.3 2.9 2.9 2.9 1.8 0 3-1.3 3-3.3V2z',
}
const netIcon = (name: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="sico">
    <path d={NET_ICON[name.toLowerCase()] ?? NET_ICON.instagram} />
  </svg>
)

/** „Zobacz nasze socjale”: przełącznik Instagram / Facebook i wybrane posty (bez widgetów i ciasteczek). */
function Social({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const nets: { n: any; i: number }[] = (p.networks ?? []).map((n: any, i: number) => ({ n, i })).filter(({ n }: any) => n.posts?.length || n.url || ed)
  const [cur, setCur] = useState(0)
  if (!nets.length) return null
  const k = Math.min(cur, nets.length - 1)
  const { n, i } = nets[k]
  const handle = n.handle || n.name
  return (
    <section className="sec wrap social">
      <div className="social__head">
        <Reveal>
          <E at={`${at}.kicker`} as="p" className="kicker" />
          <E at={`${at}.title`} as="h2" className="h2" />
        </Reveal>
        {nets.length > 1 && (
          <div className="sw" role="tablist" aria-label="Social media">
            <button role="tab" aria-selected={k === 0} className={`sw__l ${k === 0 ? 'sw__l--on' : ''}`} onClick={() => setCur(0)}>
              {nets[0].n.name}
            </button>
            <button className={`sw__knob ${k ? 'sw__knob--r' : ''}`} aria-label={l === 'pl' ? 'Przełącz' : 'Switch'} onClick={() => setCur(k ? 0 : 1)}>
              <span />
            </button>
            <button role="tab" aria-selected={k === 1} className={`sw__l ${k === 1 ? 'sw__l--on' : ''}`} onClick={() => setCur(1)}>
              {nets[1].n.name}
            </button>
          </div>
        )}
      </div>
      <div className="social__grid" key={k}>
        {(n.posts ?? []).slice(0, 4).map((x: any, j: number) => (
          <Go key={j} to={ed ? '' : x.link || n.url} className="spost" label={t(x.caption, l) || n.name}>
            <Im at={`${at}.networks.${i}.posts.${j}.img`} sizes="(max-width: 700px) 50vw, 25vw" alt={t(x.caption, l)} />
            <span className="spost__ico">{netIcon(n.name)}</span>
            {has(x.caption, l) && <span className="spost__cap"><Rt v={x.caption} /></span>}
          </Go>
        ))}
        {!n.posts?.length && (
          <div className="spost spost--empty">
            {netIcon(n.name)}
            <span>{l === 'pl' ? 'Zajrzyj na nasz profil' : 'Visit our profile'}</span>
          </div>
        )}
      </div>
      {n.url && !ed && (
        <div className="social__foot">
          <a className="btn btn--outline" href={n.url} target="_blank" rel="noopener">
            {netIcon(n.name)}
            <span>
              {l === 'pl' ? 'Obserwuj' : 'Follow'} {handle}
            </span>
          </a>
        </div>
      )}
    </section>
  )
}

/** „Co przygotowaliśmy”: zdjęcie z zaokrąglonym rogiem, plakietka i opis (jak strefy, studio, networking). */
function Highlights({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const items: any[] = p.items ?? []
  if (!items.length) return ed ? <Hidden what="Atrakcje" where="w tym bloku" /> : null
  return (
    <section className={`sec ${p.tint ? 'sec--tint' : ''}`}>
      <div className="wrap">
        <Head at={at} p={p} />
        <div className="hl">
          {items.map((x, i) => (
            <Reveal as="article" key={i} delay={(i % 2) * 80} className="hl__item">
              <div className="hl__media">
                <Im at={`${at}.items.${i}.img`} sizes="(max-width: 800px) 100vw, 50vw" />
                {(has(x.badge, l) || ed) && (
                  <span className="hl__badge">
                    <span className="hl__dot">{String(i + 1).padStart(2, '0')}</span>
                    <span>
                      <E at={`${at}.items.${i}.badge`} as="strong" />
                      <E at={`${at}.items.${i}.badgeSub`} />
                    </span>
                  </span>
                )}
              </div>
              <E at={`${at}.items.${i}.kicker`} as="p" className="hl__k" />
              <E at={`${at}.items.${i}.title`} as="h3" className="hl__t" />
              <E at={`${at}.items.${i}.text`} as="p" className="hl__x" />
              <MoreE at={`${at}.items.${i}.more`} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}


/** Ruchomy pasek logotypów partnerów: jednolity ton (szary lub różowy), kolor po najechaniu. */
export function LogoRun({ kicker, tone = 'mono', speed = 40, tiers }: { kicker?: ReactNode; tone?: string; speed?: number; tiers?: number }) {
  const items = (tiers ? S.partners.slice(0, tiers) : S.partners).flatMap((g, gi) => (g.items ?? []).map((x, i) => ({ x, at: `partners.${gi}.items.${i}` })))
  if (!items.length) return null
  // krótka lista: powtarzamy, żeby pasek był zawsze pełny
  const loop = Array.from({ length: Math.max(1, Math.ceil(8 / items.length)) }, () => items).flat()
  const dur = Math.max(14, (Number(speed) || 40) * (loop.length / 8))
  return (
    <div className={`lrun lrun--${tone}`}>
      {kicker && <p className="lrun__k">{kicker}</p>}
      <div className="lrun__view">
        <div className="lrun__track" style={{ '--d': `${dur}s` } as CSSProperties}>
          {[0, 1].map((k) => (
            <div key={k} className="lrun__chunk" aria-hidden={k === 1}>
              {loop.map(({ x, at }, i) => {
                const inner = x.logo ? <Im at={`${at}.logo`} alt={k ? '' : x.name} sizes="200px" className="lrun__img" /> : <span className="lrun__txt">{x.name}</span>
                return x.url ? (
                  <a key={i} className="lrun__item" href={x.url} target="_blank" rel="noopener" tabIndex={k ? -1 : undefined} title={x.name}>
                    {inner}
                  </a>
                ) : (
                  <span key={i} className="lrun__item" title={x.name}>
                    {inner}
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function LogoRunBlock({ at, p }: BP) {
  const ed = useEdit()
  const any = S.partners.some((g) => g.items?.length)
  if (!any) return ed ? <Hidden what="Pasek logotypów" where="Partnerzy" /> : null
  return (
    <section className="lrun-sec">
      <LogoRun kicker={<E at={`${at}.kicker`} />} tone={p.tone} speed={p.speed} />
    </section>
  )
}


/** Karty-plakaty w stylu grafik marki: brzoskwiniowe tło, szeryf w kursywie z różowym słowem, różowy przycisk. */
function Posters({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const items: any[] = p.items ?? []
  if (!items.length) return ed ? <Hidden what="Karty w stylu marki" where="w tym bloku" /> : null
  return (
    <section className="sec wrap">
      <Head at={at} p={p} />
      <div className={`posters posters--${Math.min(items.length, 4)}`}>
        {items.map((x, i) => (
          <Reveal key={i} delay={i * 70}>
            <Go to={ed ? '' : link(l, x.link)} className={`poster ${x.dark ? 'poster--dark' : ''} ${x.img ? 'poster--img' : ''}`}>
              {(x.img || (ed && x.img !== undefined)) && (
                <span className="poster__img">
                  <Im at={`${at}.items.${i}.img`} sizes="(max-width: 700px) 100vw, 25vw" />
                </span>
              )}
              <span className="poster__top">
                <span className="ohmark">
                  oh<b>!</b>targi.pl
                </span>
                <span className="poster__n">{String(i + 1).padStart(2, '0')}</span>
              </span>
              <span className="poster__body">
                <span className="rule" aria-hidden="true" />
                <E at={`${at}.items.${i}.title`} as="h3" className="poster__t" nolink />
                <E at={`${at}.items.${i}.text`} as="p" className="poster__x" nolink />
              </span>
              <span className="poster__foot">
                {(has(x.cta, l) || ed) && (
                  <span className="btn btn--pink">
                    <E at={`${at}.items.${i}.cta`} nolink />
                  </span>
                )}
                <E at={`${at}.items.${i}.meta`} className="poster__meta" nolink />
              </span>
            </Go>
          </Reveal>
        ))}
      </div>
    </section>
  )
}


/** Baner w stylu grafik kampanii: bordowy atłas, Rzeszów 2028 / Beauty & Hair / EXPO, hasło, obrysowany przycisk i zdjęcie. */
function CtaBanner({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  const ev = S.event
  if (!has(p.headline, l) && !ed) return null
  return (
    <section className="cta wrap">
      <Reveal className={`cta__in ${p.dark ? 'cta__in--dark on-dark' : ''}`}>
        <div className="cta__copy">
          <Logotype className="lt--cta" />
          <E at={`${at}.headline`} as="h2" className="cta__h" />
          <E at={`${at}.text`} as="p" className="cta__x" />
          <div className="cta__btns">
            <BtnE at={`${at}.btn`} variant="pink" className="btn--lg" />
            <MoreE at={`${at}.more`} />
          </div>
          <p className="cta__meta">
            <span>
              <b>{t(ev.dates, l)}</b>
              {ev.venue}, {t(ev.city, l)}
            </span>
            <i aria-hidden="true" />
            <span className="ohmark">
              oh<b>!</b>targi.pl
            </span>
          </p>
        </div>
        <div className="cta__media">
          {p.img || ed ? <Im at={`${at}.img`} sizes="(max-width: 800px) 100vw, 45vw" alt={p.imgAlt || ''} /> : <Img name="kvc-brush-trio" sizes="(max-width: 800px) 100vw, 45vw" />}
        </div>
      </Reveal>
    </section>
  )
}

const vsrc = (x: string) => (/^(https?:|\/)/.test(x || '') ? x : `${import.meta.env.BASE_URL}${x || ''}`)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * Odtwarzacz: w tle pętla bez dźwięku (gra tylko na ekranie), przycisk „Odtwórz film” włącza wersję z dźwiękiem.
 * `sound` = podpis pod „Odtwórz film”.
 */
function Player({ at, p, sound, className = '' }: BP & { sound?: [string, string]; className?: string }) {
  const l = useLocale()
  const ed = useEdit()
  const pl = l === 'pl'
  const [loop, setLoop] = useState<HTMLVideoElement | null>(null)
  const [film, setFilm] = useState<HTMLVideoElement | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [mode, setMode] = useState<'loop' | 'play' | 'pause' | 'end'>('loop')
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!loop || mode !== 'loop') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) loop.play().catch(() => {})
      else loop.pause()
    }, { threshold: 0.25 })
    io.observe(loop)
    return () => io.disconnect()
  }, [loop, mode])
  // metadane mogły się wczytać przed hydratacją (HTML z SSG) — wtedy onLoadedMetadata już nie przyjdzie
  useEffect(() => {
    if (film && film.readyState >= 1 && film.duration) setDur(film.duration)
  }, [film])
  // film pauzuje się, gdy zniknie z ekranu
  useEffect(() => {
    if (!film || mode !== 'play') return
    const io = new IntersectionObserver(([e]) => !e.isIntersecting && !document.fullscreenElement && film.pause(), { threshold: 0.1 })
    io.observe(film)
    return () => io.disconnect()
  }, [film, mode])
  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const poster = p.poster ? imgSrc(p.poster, 1600) : undefined
  const hasFilm = Boolean(p.film)
  const start = () => {
    loop?.pause()
    setMode('play')
    if (!film) return
    // play() od razu w kliknięciu, inaczej iPhone zablokuje dźwięk
    film.currentTime = 0
    film.muted = muted
    film.play().catch(() => setMode('pause'))
  }
  const toggle = () => {
    if (!film) return
    if (film.paused) film.play().catch(() => {})
    else film.pause()
  }
  const seek = (e: PointerEvent<HTMLDivElement>) => {
    if (!film || !dur) return
    const r = e.currentTarget.getBoundingClientRect()
    film.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur
  }
  const playing = mode === 'play' || mode === 'pause'
  return (
    <Reveal className={`vid__frame vid--${mode} ${className}`.trim()}>
      {ed ? (
        <Im at={`${at}.poster`} sizes="(max-width: 900px) 100vw, 80vw" />
      ) : (
        <div className="vid__box" ref={setBox}>
          {p.src && (
            <video ref={setLoop} className="vid__v vid__loop" src={vsrc(p.src)} poster={poster} muted loop playsInline preload="none" aria-hidden={hasFilm} tabIndex={-1} />
          )}
          {hasFilm && (
            <video
              ref={setFilm}
              className="vid__v vid__film"
              src={vsrc(p.film)}
              poster={poster}
              playsInline
              preload="metadata"
              aria-label={t(p.title, l) || 'Film'}
              onClick={toggle}
              onPlay={() => setMode('play')}
              onPause={(e) => !e.currentTarget.ended && setMode('pause')}
              onEnded={() => setMode('end')}
              onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
              onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
            />
          )}
          {hasFilm && (mode === 'loop' || mode === 'end') && (
            <button type="button" className="vid__start" onClick={start}>
              <span className="vid__play" aria-hidden="true">
                {mode === 'end' ? (
                  <svg viewBox="0 0 24 24" width="30" height="30"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="34" height="34"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                )}
              </span>
              <span className="vid__label">
                <strong>{mode === 'end' ? (pl ? 'Obejrzyj jeszcze raz' : 'Watch again') : pl ? 'Odtwórz film' : 'Play the film'}</strong>
                <span>{sound ? sound[pl ? 0 : 1] : pl ? 'z muzyką' : 'with music'}{dur ? ` · ${mmss(dur)}` : ''}</span>
              </span>
            </button>
          )}
          {hasFilm && playing && (
            <div className="vid__bar">
              <button type="button" className="vid__btn" onClick={toggle} aria-label={mode === 'play' ? (pl ? 'Pauza' : 'Pause') : pl ? 'Odtwórz' : 'Play'}>
                {mode === 'play' ? (
                  <svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                )}
              </button>
              <span className="vid__time">{mmss(cur)} / {mmss(dur)}</span>
              <div
                className="vid__track"
                role="slider"
                tabIndex={0}
                aria-label={pl ? 'Postęp filmu' : 'Progress'}
                aria-valuemin={0}
                aria-valuemax={Math.round(dur)}
                aria-valuenow={Math.round(cur)}
                onPointerDown={seek}
                onKeyDown={(e) => {
                  if (!film) return
                  if (e.key === 'ArrowRight') film.currentTime = Math.min(dur, cur + 2)
                  if (e.key === 'ArrowLeft') film.currentTime = Math.max(0, cur - 2)
                }}
              >
                <span style={{ width: `${dur ? (cur / dur) * 100 : 0}%` }} />
              </div>
              <button
                type="button"
                className="vid__btn"
                onClick={() => {
                  if (!film) return
                  film.muted = !muted
                  setMuted(!muted)
                }}
                aria-label={muted ? (pl ? 'Włącz dźwięk' : 'Unmute') : pl ? 'Wycisz' : 'Mute'}
              >
                {muted ? (
                  <svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
                )}
              </button>
              <button
                type="button"
                className="vid__btn"
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
                  else if (box?.requestFullscreen) box.requestFullscreen().catch(() => {})
                  else (film as any)?.webkitEnterFullscreen?.()
                }}
                aria-label={full ? (pl ? 'Zamknij pełny ekran' : 'Exit full screen') : pl ? 'Pełny ekran' : 'Full screen'}
              >
                <svg viewBox="0 0 24 24" width="20" height="20"><path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
              </button>
            </div>
          )}
        </div>
      )}
    </Reveal>
  )
}

/** Film z tytułem i podpisem, opcjonalnie z logo marki. */
function VideoBlock({ at, p }: BP) {
  const l = useLocale()
  const ed = useEdit()
  if (!p.src && !p.film && !ed) return null
  const logo = p.logo || ed ? <Im at={`${at}.logo`} alt={p.logoAlt || ''} sizes="240px" className="vid__logo-img" /> : null
  return (
    <section className="sec wrap vid" id={p.anchor || undefined}>
      {logo && (
        <Reveal className="vid__logo">
          {p.logoUrl && !ed ? (
            <a href={p.logoUrl} target="_blank" rel="noopener" aria-label={p.logoAlt || undefined}>
              {logo}
            </a>
          ) : (
            logo
          )}
        </Reveal>
      )}
      <Head at={at} p={p} />
      <Player at={at} p={p} />
      {(has(p.caption, l) || ed) && <E at={`${at}.caption`} as="p" className="vid__cap muted" />}
    </section>
  )
}

/** Rejestr bloków: typ → komponent. Opisy pól do panelu są w src/admin/schema.ts. */
export const BLOCKS: Record<string, ComponentType<BP>> = {
  hero: Hero,
  photoStrip: PhotoStrip,
  ad: Ad,
  banners: Banners,
  tickets: Tickets,
  faces: Faces,
  tiles: Tiles,
  split: Split,
  band: Band,
  stats: Stats,
  zones: Zones,
  masterclasses: Masterclasses,
  experts: Experts,
  partners: Partners,
  feed: Feed,
  news: News,
  newsletter: Newsletter,
  pageHero: PageHero,
  imageCards: ImageCards,
  faq: FaqBlock,
  cards: Cards,
  form: FormBlock,
  exhibitForm: ExhibitForm,
  facts: Facts,
  map: MapBlock,
  text: TextBlock,
  buttons: Buttons,
  schedule: Schedule,
  catalog: Catalog,
  ticketShop: TicketShop,
  promo: Promo,
  marquee: Marquee,
  social: Social,
  highlights: Highlights,
  logoRun: LogoRunBlock,
  posters: Posters,
  cta: CtaBanner,
  video: VideoBlock,
}
