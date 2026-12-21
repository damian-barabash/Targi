// Strony-szablony: strefa, wpis, 404. Pozostałe strony składają się z bloków (PageView).
import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { S } from '../content/site'
import { date } from '../lib/format'
import { faceHasPage, faceHref, pageHref, zoneHref } from '../lib/link'
import { AdSlot, Btn, Img, Reveal, Seo, useLocale } from '../components/ui'
import { Bio, ExhibitorCard, McCard, NewsGrid, fallbackImg } from '../blocks/blocks'
import { E, Im, Paras } from '../blocks/edit'

function Head({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <Reveal className="shead">
      <h2 className={title.length > 14 ? 'mega mega--md' : 'mega'}>{title}</h2>
      <div className="shead__row">
        <p className="kicker">{eyebrow}</p>
      </div>
    </Reveal>
  )
}

export function ZonePage({ index }: { index: number }) {
  const l = useLocale()
  const pl = l === 'pl'
  const zone = S.zones[index]
  if (!zone) return null
  const at = `zones.${index}`
  return (
    <>
      <Seo title={t(zone.name, l)} description={t(zone.lead, l)} image={zone.img} />
      <section className="phero6">
        <div className="phero6__in wrap">
          <div className="phero6__copy">
            <p className="phero6__ed">
              {S.event.edition} · {S.event.brand}
            </p>
            <E at={`${at}.name`} as="h1" className="phero6__title" />
            <E at={`${at}.lead`} as="p" className="phero6__lead" />
            {zone.partner && (
              <p className="phero6__meta">
                <span>{pl ? 'Partner strefy' : 'Zone partner'}</span>
                <b>{zone.partner}</b>
              </p>
            )}
            <div className="phero__actions">
              <Btn to={pageHref(l, 'tickets')} variant="outline" className="btn--lg">
                {pl ? 'Kup bilet' : 'Buy a ticket'}
              </Btn>
            </div>
          </div>
          <div className="phero6__media" data-sh={zone.shape || undefined}>
            {zone.img ? <Im at={`${at}.img`} eager sizes="(max-width: 800px) 70vw, 34vw" /> : <Img name={fallbackImg(zone.short)} eager sizes="(max-width: 800px) 70vw, 34vw" />}
          </div>
        </div>
      </section>
      <section className="sec wrap">
        <Head eyebrow={pl ? 'Kogo spotkasz' : 'Who you’ll meet'} title={pl ? 'Wystawcy' : 'Exhibitors'} />
        {S.exhibitors.some((e) => e.zone === zone.short) ? (
          <div className="cat">{S.exhibitors.map((e, i) => (e.zone === zone.short ? <ExhibitorCard key={i} i={i} /> : null))}</div>
        ) : (
          <Reveal className="zone-empty">
            <div className="zone-empty__media">
              <Img name="kvc-brush-trio" sizes="(max-width: 800px) 100vw, 40vw" />
            </div>
            <div className="zone-empty__copy">
              <h3 className="h2">{pl ? 'Lista wystawców wkrótce' : 'Exhibitor list coming soon'}</h3>
              <p className="muted">
                {pl
                  ? `Marki tej strefy ogłosimy w najbliższych tygodniach. Chcesz pokazać swoją markę w strefie ${t(zone.name, l)}? Zapytaj o stoisko.`
                  : `We will announce the brands of this zone in the coming weeks. Want to show your brand in the ${t(zone.name, l)}? Ask about a stand.`}
              </p>
              <Btn to={pageHref(l, 'exhibit')} variant="pink">
                {pl ? 'Zapytaj o stoisko' : 'Ask about a stand'}
              </Btn>
            </div>
          </Reveal>
        )}
        <div className="ad-wrap">
          <AdSlot slot="zone" />
        </div>
      </section>
      <section className="sec sec--tint">
        <div className="wrap">
          <Head eyebrow={pl ? 'Zobacz także' : 'See also'} title={pl ? 'Inne strefy' : 'Other zones'} />
          <div className="zone-links">
            {S.zones
              .filter((z) => z.short !== zone.short)
              .map((z) => (
                <Link key={z.short} to={zoneHref(l, z)} className="chip chip--lg">
                  {t(z.name, l)}
                </Link>
              ))}
          </div>
        </div>
      </section>
    </>
  )
}

/** Podstrona osoby (ambasador, prowadzący masterclass, gość): duży portret, pełny biogram, jej warsztaty. */
export function FacePage({ index }: { index: number }) {
  const l = useLocale()
  const pl = l === 'pl'
  const f = S.faces[index]
  if (!f) return null
  const at = `faces.${index}`
  const norm = (x: string) => x.trim().toLowerCase()
  const mcs = S.masterclasses.map((m, i) => ({ m, i })).filter(({ m }) => norm(m.host) === norm(f.name))
  const others = S.faces.filter((x) => x !== f && faceHasPage(x))
  const bio = f.bio ? t(f.bio, l) : ''
  const fem = /a$/i.test(f.name.split(' ')[0])
  return (
    <>
      <Seo title={`${f.name} · ${t(f.role, l)}`} description={bio.replace(/\s+/g, ' ').slice(0, 155)} image={f.img} />
      <section className="amb amb--page">
        <div className="amb__in wrap">
          <Reveal className="amb__media" shape={f.shape}>
            <Im at={`${at}.img`} eager sizes="(max-width: 860px) 90vw, 40vw" alt={f.name} />
          </Reveal>
          <Reveal className="amb__copy" delay={80}>
            <p className="person-page__k">
              <Link to={pageHref(l, 'program')}>{pl ? 'Program' : 'Programme'}</Link>
              <span aria-hidden="true"> / </span>
              {f.ambassador ? (pl ? 'Ambasador' : 'Ambassador') : mcs.length ? (pl ? (fem ? 'Prowadząca masterclass' : 'Prowadzący masterclass') : 'Masterclass host') : pl ? 'Twarze targów' : 'Faces of the expo'}
            </p>
            <E at={`${at}.name`} as="h1" className="amb__name" />
            <E at={`${at}.role`} as="p" className="amb__role" />
            <Bio at={`${at}.bio`} clamp={false} />
            <div className="btn-row">
              {mcs.length > 0 ? (
                <Btn to="#warsztaty" variant="pink">
                  {pl ? 'Zobacz masterclass' : 'See the masterclass'}
                </Btn>
              ) : (
                <Btn to={pageHref(l, 'tickets')} variant="pink">
                  {pl ? 'Kup bilet' : 'Buy a ticket'}
                </Btn>
              )}
            </div>
          </Reveal>
        </div>
      </section>
      {mcs.length > 0 && (
        <section className="sec wrap" id="warsztaty">
          <Head eyebrow={pl ? `Prowadzi ${f.name}` : `Led by ${f.name}`} title="Masterclass" />
          <div className="mc2-list">
            {mcs.map(({ m, i }) => (
              <McCard key={m.id} i={i} onPerson />
            ))}
          </div>
        </section>
      )}
      {others.length > 0 && (
        <section className="sec sec--tint">
          <div className="wrap">
            <Head eyebrow={pl ? 'Zobacz także' : 'See also'} title={pl ? 'Twarze targów' : 'Faces of the expo'} />
            <div className="zone-links">
              {others.map((x) => (
                <Link key={x.name} to={faceHref(l, x)} className="chip chip--lg">
                  {x.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}

export function PostPage({ index }: { index: number }) {
  const l = useLocale()
  const pl = l === 'pl'
  const post = S.posts[index]
  if (!post) return null
  const at = `posts.${index}`
  return (
    <>
      <Seo title={t(post.title, l)} description={t(post.excerpt, l)} image={post.img} />
      <article className="article article--top">
        <div className="article__media wrap">
          <Im at={`${at}.img`} eager sizes="(max-width: 1200px) 100vw, 1200px" wide natural />
        </div>
        <header className="article__head wrap">
          <Link to={pageHref(l, 'news')} className="link">
            ← Beauty Blog
          </Link>
          <time dateTime={post.date}>{date(post.date, l)}</time>
          <E at={`${at}.title`} as="h1" />
          <E at={`${at}.excerpt`} as="p" className="article__lead" />
        </header>
        <div className="article__body wrap">
          <Paras at={`${at}.body`} />
          <div className="ad-wrap">
            <AdSlot slot="article" />
          </div>
        </div>
      </article>
      <section className="sec sec--tint">
        <div className="wrap">
          <Head eyebrow={pl ? 'Czytaj także' : 'Read next'} title={pl ? 'Czytaj dalej' : 'Read next'} />
          <NewsGrid limit={3} />
        </div>
      </section>
    </>
  )
}

export function NotFound() {
  const l = useLocale()
  return (
    <section className="nf wrap">
      <Seo title="404" description="404" />
      <p className="nf__code">404</p>
      <h1>{l === 'pl' ? 'Nie ma takiej strony' : 'Page not found'}</h1>
      <Btn to={pageHref(l, 'home')}>{l === 'pl' ? 'Strona główna' : 'Home'}</Btn>
    </section>
  )
}
