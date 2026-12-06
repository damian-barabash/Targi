// Mailingi: szkice i wysłane kampanie e-mail. Tekst → AI układa go w szablonie strony → wybór nadawcy i odbiorców
// (grupy z CRM, adresy wpisane ręcznie, plik CSV / XLSX) → test → wysyłka partiami (funkcja Edge `mailing`).
import { useEffect, useMemo, useRef, useState } from 'react'
import { db, fmtDate, ago, fn, rpc } from '../api'
import { fail, toast, useStore } from '../store'
import { Badge, Btn, Card, Empty, Icon, PageHead, Spinner, Tabs, ask } from '../ui'
import { BLOCK_LABEL, HEROES, autoLayout, renderMailing, type MBlock, type MDoc } from '../../../supabase/functions/_shared/mailing'
import { COMPANY_KIND, SEGMENT, STAGE, tagLabel } from '../crm/data'
import { EMAIL_RE, dedupe, parseManual, readRecipientsFile, type FileRow } from './recipients'

type Crm = { all?: boolean; newsletter?: boolean; tags?: string[]; stages?: string[]; segments?: string[]; kinds?: string[] }
type Audience = { crm?: Crm; manual?: string; file?: { name: string; rows: FileRow[] } | null }
export type Mailing = {
  id: string
  created_at: string
  updated_at: string
  name: string
  subject: string
  preheader: string
  sender: string
  sender_name: string
  locale: 'pl' | 'en'
  source: string
  doc: MDoc
  audience: Audience
  status: 'draft' | 'sending' | 'sent' | 'partial'
  recipients_count: number
  sent_count: number
  failed_count: number
  test_sent_at: string | null
  started_at: string | null
  sent_at: string | null
  last_error: string | null
}
const STATUS: Record<Mailing['status'], [string, 'gray' | 'amber' | 'green' | 'red']> = {
  draft: ['Szkic', 'gray'],
  sending: ['Wysyłanie…', 'amber'],
  partial: ['Wstrzymany', 'red'],
  sent: ['Wysłany', 'green'],
}
const COLS = 'id,created_at,updated_at,name,subject,preheader,sender,sender_name,locale,status,recipients_count,sent_count,failed_count,sent_at,test_sent_at'

/** Adresy nadawcy: e-maile @ohtargi.pl z „Dane wydarzenia” (np. karina@, patrycja@). */
function useSenders(): string[] {
  const emails = useStore((s) => (s.site.event as any)?.emails ?? {})
  return useMemo(() => [...new Set(Object.values(emails as Record<string, string>).map((x) => String(x).toLowerCase().trim()).filter((e) => /@ohtargi\.pl$/.test(e)))], [emails])
}

export default function Mailings({ id }: { id?: string }) {
  return id ? <Editor key={id} id={id} /> : <List />
}

/* ───────── lista ───────── */
function List() {
  const role = useStore((s) => s.me!.role)
  const senders = useSenders()
  const can = ['admin', 'marketing'].includes(role)
  const [rows, setRows] = useState<Mailing[] | null>(null)
  const [tab, setTab] = useState<'draft' | 'sent'>('draft')
  const load = () =>
    db
      .from('mailings')
      .select(COLS)
      .order('updated_at', { ascending: false })
      .limit(500)
      .then(({ data, error }) => (error ? fail(error) : setRows(data as unknown as Mailing[])))
  useEffect(() => {
    load()
  }, [])
  async function create(from?: Mailing) {
    let base: Partial<Mailing> = { name: 'Nowy mailing', sender: senders[0] ?? '', doc: { hero: 'kampania', blocks: [] }, audience: {} }
    if (from) {
      const { data } = await db.from('mailings').select('*').eq('id', from.id).single()
      const m = data as Mailing
      base = { name: `${m.name || m.subject} (kopia)`, subject: m.subject, preheader: m.preheader, sender: m.sender, sender_name: m.sender_name, locale: m.locale, source: m.source, doc: m.doc, audience: m.audience }
    }
    const { data, error } = await db.from('mailings').insert(base).select('id').single()
    if (error) return fail(error)
    location.hash = `#/mailing/${data.id}`
  }
  const drafts = (rows ?? []).filter((r) => r.status === 'draft')
  const sent = (rows ?? []).filter((r) => r.status !== 'draft')
  const list = tab === 'draft' ? drafts : sent
  return (
    <>
      <PageHead title="Mailingi" desc="Wiadomości e-mail do klientów i gości w stylu strony. Wpisz tekst, AI ułoży go w szablonie, wybierz nadawcę i odbiorców. Każdy mailing zapisuje się sam jako szkic.">
        {can && (
          <Btn kind="primary" icon="plus" onClick={() => create()}>
            Nowy mailing
          </Btn>
        )}
      </PageHead>
      <div className="row row--between row--wrap">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'draft', label: 'Szkice', count: drafts.length },
            { value: 'sent', label: 'Wysłane', count: sent.length },
          ]}
        />
      </div>
      <Card pad={false}>
        {!rows ? (
          <Spinner />
        ) : !list.length ? (
          <Empty icon="mail" title={tab === 'draft' ? 'Brak szkiców' : 'Nic jeszcze nie wysłano'}>
            {tab === 'draft' ? 'Kliknij „Nowy mailing”, wklej tekst i dopasuj go do szablonu.' : 'Wysłane mailingi pojawią się tutaj razem z liczbą odbiorców.'}
          </Empty>
        ) : (
          <div className="tw">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Mailing</th>
                  <th>Nadawca</th>
                  <th style={{ width: 130 }}>Status</th>
                  <th style={{ width: 120 }}>Odbiorcy</th>
                  <th style={{ width: 170 }}>{tab === 'draft' ? 'Zmieniono' : 'Wysłano'}</th>
                  <th style={{ width: 90 }} />
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => (location.hash = `#/mailing/${r.id}`)}>
                    <td className="strong">
                      {r.name || 'Bez nazwy'}
                      <div className="muted-t">{r.subject || 'Bez tematu'}</div>
                    </td>
                    <td>{r.sender || '—'}</td>
                    <td>
                      <Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge>
                    </td>
                    <td>{r.status === 'draft' ? '—' : `${r.sent_count} / ${r.recipients_count}`}</td>
                    <td>{tab === 'draft' ? ago(r.updated_at) : fmtDate(r.sent_at ?? r.updated_at)}</td>
                    <td className="tbl__acts" onClick={(e) => e.stopPropagation()}>
                      {can && <Btn small kind="plain" icon="copy" title="Kopiuj jako nowy szkic" onClick={() => create(r)} />}
                      {can && r.status === 'draft' && (
                        <Btn
                          small
                          kind="plain"
                          icon="trash"
                          title="Usuń szkic"
                          onClick={async () => {
                            if (!(await ask({ title: `Usunąć szkic „${r.name || r.subject}”?`, yes: 'Usuń', danger: true }))) return
                            const { error } = await db.from('mailings').delete().eq('id', r.id)
                            if (error) return fail(error)
                            setRows((x) => x?.filter((y) => y.id !== r.id) ?? null)
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="hint">
        <Icon n="info" s={14} /> Wysyłka idzie przez Resend z domeny ohtargi.pl. Każda wiadomość ma link „Wypisz się”; wypisane osoby są pomijane w kolejnych mailingach.
      </p>
    </>
  )
}

/* ───────── edytor ───────── */
function Editor({ id }: { id: string }) {
  const me = useStore((s) => s.me!)
  const event = useStore((s) => s.site.event)
  const senders = useSenders()
  const can = ['admin', 'marketing'].includes(me.role)
  const [m, setM] = useState<Mailing | null | undefined>(undefined)
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState('')
  const [suggest, setSuggest] = useState<{ subject?: string; preheader?: string } | null>(null)
  const [view, setView] = useState<'desktop' | 'phone'>('desktop')
  const [testTo, setTestTo] = useState(me.email)
  const [progress, setProgress] = useState<{ sent: number; total: number; pending: number } | null>(null)
  const stop = useRef(false)

  useEffect(() => {
    db.from('mailings')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return fail(error)
        if (!data) return setM(null)
        const x = data as Mailing
        x.doc = { hero: x.doc?.hero ?? '', blocks: x.doc?.blocks ?? [] }
        x.audience = x.audience ?? {}
        setM(x)
        setSaved(JSON.stringify(x))
      })
    return () => {
      stop.current = true
    }
  }, [id])

  const locked = !m || m.status !== 'draft' || !can
  const dirty = Boolean(m) && JSON.stringify(m) !== saved

  async function save(quiet = true) {
    if (!m || locked) return
    const { id: _, created_at, updated_at, status, recipients_count, sent_count, failed_count, test_sent_at, started_at, sent_at, last_error, ...patch } = m
    const { data, error } = await db.from('mailings').update(patch).eq('id', m.id).select('updated_at').single()
    if (error) return fail(error)
    const next = { ...m, updated_at: data.updated_at }
    setM(next)
    setSaved(JSON.stringify(next))
    if (!quiet) toast('Szkic zapisany')
  }
  // zapis automatyczny po chwili bez zmian
  useEffect(() => {
    if (!dirty || locked) return
    const t = setTimeout(() => save(), 1200)
    return () => clearTimeout(t)
  }, [m, dirty])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        save(false)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const html = useMemo(
    () =>
      m
        ? renderMailing(m.doc, {
            subject: m.subject,
            preheader: m.preheader,
            locale: m.locale,
            base: location.origin,
            unsubUrl: '#',
            event: { dates: (event.dates as any)?.[m.locale] ?? '', venue: event.venue, city: (event.city as any)?.[m.locale] ?? '', organizer: event.organizer },
          })
        : '',
    [m?.doc, m?.subject, m?.preheader, m?.locale, event],
  )

  if (m === null)
    return (
      <Empty icon="mail" title="Nie ma takiego mailingu">
        <a href="#/mailing">Wróć do listy</a>
      </Empty>
    )
  if (!m) return <Spinner />
  const up = (patch: Partial<Mailing>) => setM((x) => (x ? { ...x, ...patch } : x))
  const setBlocks = (blocks: MBlock[]) => up({ doc: { ...m.doc, blocks } })

  async function format(ai: boolean) {
    if (!m!.source.trim()) return toast('Najpierw wklej tekst mailingu.', 'err')
    if (m!.doc.blocks.length && !(await ask({ title: 'Ułożyć wiadomość od nowa?', text: 'Obecny układ bloków zostanie zastąpiony nowym, zrobionym z tekstu.', yes: 'Ułóż od nowa' }))) return
    if (!ai) {
      setBlocks(autoLayout(m!.source))
      return toast('Ułożono automatycznie, bez AI')
    }
    setBusy('ai')
    try {
      const r = await fn<{ ai: boolean; reason?: string; blocks: MBlock[]; subject?: string; preheader?: string; hero?: string }>('mailing', { mode: 'format', text: m!.source, locale: m!.locale })
      setM((x) => {
        if (!x) return x
        const next = { ...x, doc: { hero: x.doc.hero || r.hero || 'kampania', blocks: r.blocks } }
        if (!x.subject && r.subject) next.subject = r.subject
        if (!x.preheader && r.preheader) next.preheader = r.preheader
        return next
      })
      const s = { subject: r.subject && r.subject !== m!.subject && m!.subject ? r.subject : undefined, preheader: r.preheader && r.preheader !== m!.preheader && m!.preheader ? r.preheader : undefined }
      setSuggest(s.subject || s.preheader ? s : null)
      toast(r.ai ? 'AI ułożyło tekst w szablonie. Sprawdź podgląd.' : `AI nie odpowiedziało (${r.reason ?? 'brak połączenia'}), ułożono automatycznie.`, r.ai ? 'ok' : 'info')
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }

  async function sendTest() {
    const to = testTo.split(/[\s,;]+/).filter((x) => EMAIL_RE.test(x))
    if (!to.length) return toast('Wpisz poprawny adres do testu.', 'err')
    await save()
    setBusy('test')
    try {
      await fn('mailing', { mode: 'test', id: m!.id, to })
      toast(`Test wysłany na ${to.join(', ')}`)
      up({ test_sent_at: new Date().toISOString() })
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }

  async function sendAll(count: number) {
    if (m!.status === 'draft') {
      if (!m!.test_sent_at && !(await ask({ title: 'Nie wysłano jeszcze testu', text: 'Zalecamy najpierw wysłać test na swój adres i sprawdzić wiadomość w skrzynce. Wysłać mimo to?', yes: 'Wyślij mimo to' }))) return
      if (!(await ask({ title: `Wysłać mailing do ${count} ${count === 1 ? 'osoby' : 'osób'}?`, text: `Temat: „${m!.subject}”. Nadawca: ${m!.sender}. Tej operacji nie można cofnąć.`, yes: 'Wyślij teraz' }))) return
      await save()
    }
    setBusy('send')
    stop.current = false
    try {
      for (;;) {
        const r = await fn<{ done: boolean; sent: number; pending: number; total: number }>('mailing', { mode: 'send', id: m!.id })
        setProgress({ sent: r.sent, total: r.total, pending: r.pending })
        setM((x) => (x ? { ...x, status: r.done ? 'sent' : 'sending', sent_count: r.sent, recipients_count: r.total } : x))
        if (r.done || stop.current) break
      }
      if (!stop.current) toast('Mailing wysłany')
    } catch (e) {
      fail(e)
      const { data } = await db.from('mailings').select('*').eq('id', m!.id).single()
      if (data) setM({ ...(data as Mailing) })
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <PageHead
        title={
          <span className="row">
            <a href="#/mailing" className="ml-back" title="Wszystkie mailingi">
              <Icon n="back" s={18} />
            </a>
            {m.name || 'Mailing'}
          </span>
        }
        desc={
          <>
            <Badge tone={STATUS[m.status][1]}>{STATUS[m.status][0]}</Badge>{' '}
            {m.status === 'draft' ? (dirty ? 'Zapisywanie…' : `Zapisano ${ago(m.updated_at)}`) : `Wysłano ${m.sent_count} z ${m.recipients_count}`}
          </>
        }
      >
        {!locked && (
          <Btn icon="check" onClick={() => save(false)} disabled={!dirty}>
            Zapisz szkic
          </Btn>
        )}
      </PageHead>

      <div className="ml">
        <div className="ml__main">
          {m.status !== 'draft' && <SendStatus m={m} busy={busy === 'send'} progress={progress} can={can} onResume={() => sendAll(m.recipients_count)} />}

          <Card title="1. Treść">
            <label className="ff__l">Nazwa (widzi ją tylko zespół)</label>
            <input className="in" value={m.name} disabled={locked} onChange={(e) => up({ name: e.target.value })} placeholder="np. Zaproszenie na targi, grudzień" />
            <label className="ff__l mt">Tekst mailingu</label>
            <textarea
              className="in ml-src"
              value={m.source}
              disabled={locked}
              onChange={(e) => up({ source: e.target.value })}
              placeholder={'Wklej albo napisz tekst. Nie musisz go formatować: AI rozpozna tytuł, śródtytuły, listy i punkty z ✅.\n\nMożesz użyć {{imie}}: w wiadomości pojawi się imię odbiorcy (jeśli je znamy).'}
            />
            {!locked && (
              <div className="row row--wrap mt">
                <Btn kind="primary" icon="sparkle" busy={busy === 'ai'} onClick={() => format(true)}>
                  {busy === 'ai' ? 'AI układa tekst… (30–60 s)' : 'Dopasuj do szablonu (AI)'}
                </Btn>
                <Btn icon="wand" onClick={() => format(false)} disabled={busy === 'ai'} title="Szybko, bez AI: tytuł, śródtytuły i listy rozpoznane automatycznie">
                  Ułóż bez AI
                </Btn>
              </div>
            )}
          </Card>

          <Card title="2. Wygląd wiadomości">
            <label className="ff__l">Temat</label>
            <input className="in" value={m.subject} disabled={locked} maxLength={200} onChange={(e) => up({ subject: e.target.value })} placeholder="Np. Beauty & Hair Expo: zapisz datę 19–20 lutego 2028" />
            {suggest?.subject && (
              <p className="ml-sug">
                Propozycja AI: <b>{suggest.subject}</b>{' '}
                <button type="button" className="linkbtn" onClick={() => (up({ subject: suggest.subject! }), setSuggest({ ...suggest, subject: undefined }))}>
                  Wstaw
                </button>
              </p>
            )}
            <label className="ff__l mt">Zdanie pod tematem (widać je w skrzynce obok tematu)</label>
            <input className="in" value={m.preheader} disabled={locked} maxLength={200} onChange={(e) => up({ preheader: e.target.value })} placeholder="Np. Dwa dni pokazów, masterclass i spotkań z gwiazdami w ZEN.COM Expo." />
            {suggest?.preheader && (
              <p className="ml-sug">
                Propozycja AI: <b>{suggest.preheader}</b>{' '}
                <button type="button" className="linkbtn" onClick={() => (up({ preheader: suggest.preheader! }), setSuggest({ ...suggest, preheader: undefined }))}>
                  Wstaw
                </button>
              </p>
            )}
            <label className="ff__l mt">Grafika na górze</label>
            <div className="ml-heroes">
              <button type="button" disabled={locked} className={`ml-hero ml-hero--none ${!m.doc.hero ? 'on' : ''}`} onClick={() => up({ doc: { ...m.doc, hero: '' } })}>
                Bez grafiki
              </button>
              {HEROES.map((h) => (
                <button key={h.key} type="button" disabled={locked} className={`ml-hero ${m.doc.hero === h.key ? 'on' : ''}`} onClick={() => up({ doc: { ...m.doc, hero: h.key } })} title={h.label}>
                  <img src={`/mail/${h.key}.jpg`} alt={h.label} loading="lazy" />
                </button>
              ))}
            </div>
            <label className="ff__l mt">Układ wiadomości</label>
            <Blocks blocks={m.doc.blocks} locked={locked} onChange={setBlocks} />
          </Card>

          <Card title="3. Nadawca">
            <div className="grid2">
              <div>
                <label className="ff__l">Z jakiego adresu</label>
                <select className="in" value={m.sender} disabled={locked} onChange={(e) => up({ sender: e.target.value })}>
                  {!senders.includes(m.sender) && <option value={m.sender}>{m.sender || 'Wybierz adres'}</option>}
                  {senders.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <p className="muted-t">Adresy z „Dane wydarzenia”. Odpowiedzi trafią na ten sam adres.</p>
              </div>
              <div>
                <label className="ff__l">Podpis nadawcy</label>
                <input className="in" value={m.sender_name} disabled={locked} maxLength={80} onChange={(e) => up({ sender_name: e.target.value })} placeholder="Beauty & Hair Expo" />
                <p className="muted-t">
                  W skrzynce: <b>{m.sender_name || 'Beauty & Hair Expo'}</b> &lt;{m.sender}&gt;
                </p>
              </div>
            </div>
          </Card>

          <AudienceCard m={m} locked={locked} onChange={(audience) => up({ audience })} onSend={sendAll} sendBusy={busy === 'send'} testTo={testTo} setTestTo={setTestTo} sendTest={sendTest} testBusy={busy === 'test'} can={can} />
        </div>

        <aside className="ml__side">
          <div className="ml-prev">
            <div className="row row--between ml-prev__bar">
              <span className="muted-t">Podgląd</span>
              <div className="seg">
                <button className={view === 'desktop' ? 'on' : ''} onClick={() => setView('desktop')}>
                  <Icon n="desktop" s={13} /> Komputer
                </button>
                <button className={view === 'phone' ? 'on' : ''} onClick={() => setView('phone')}>
                  <Icon n="phone" s={13} /> Telefon
                </button>
              </div>
            </div>
            <div className="ml-inbox">
              <span className="ml-inbox__ava">{(m.sender_name || 'B')[0]}</span>
              <div>
                <b>{m.sender_name || 'Beauty & Hair Expo'}</b>
                <div className="ml-inbox__s">{m.subject || 'Temat wiadomości'}</div>
                <div className="muted-t ml-inbox__p">{m.preheader || 'Zdanie pod tematem…'}</div>
              </div>
            </div>
            <div className={`ml-frame ml-frame--${view}`}>
              {m.doc.blocks.length ? <iframe title="Podgląd mailingu" srcDoc={html} /> : <Empty icon="sparkle" title="Tu zobaczysz wiadomość">Wklej tekst i kliknij „Dopasuj do szablonu”.</Empty>}
            </div>
          </div>
        </aside>
      </div>
    </>
  )
}

/* ───────── edycja bloków ───────── */
const ITEMS = new Set(['facts', 'list', 'check'])
const TEXT = new Set(['title', 'h', 'h3', 'p', 'quote'])
function newBlock(t: MBlock['t']): MBlock {
  if (ITEMS.has(t)) return { t, items: [''] } as MBlock
  if (t === 'cta') return { t, label: 'Kup bilet', href: 'https://ohtargi.pl/bilety/' }
  if (t === 'img') return { t, src: 'mail/ambasador.jpg', alt: '' }
  if (t === 'divider') return { t }
  return { t, text: '' } as MBlock
}
function Blocks({ blocks, locked, onChange }: { blocks: MBlock[]; locked: boolean; onChange: (b: MBlock[]) => void }) {
  const [open, setOpen] = useState<number | null>(null)
  const set = (i: number, b: MBlock) => onChange(blocks.map((x, j) => (j === i ? b : x)))
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= blocks.length) return
    const next = [...blocks]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
    setOpen(j)
  }
  const preview = (b: MBlock) => ('text' in b ? b.text : 'items' in b ? b.items.join(' · ') : b.t === 'cta' ? `${b.label} → ${b.href}` : b.t === 'img' ? b.src : '')
  return (
    <div className="ml-blocks">
      {!blocks.length && <p className="muted-t">Bloki pojawią się po dopasowaniu tekstu do szablonu. Możesz też dodać je ręcznie.</p>}
      {blocks.map((b, i) => (
        <div key={i} className={`ml-b ml-b--${b.t} ${open === i ? 'ml-b--open' : ''}`}>
          <div className="ml-b__head" onClick={() => setOpen(open === i ? null : i)}>
            <span className="ml-b__t">{BLOCK_LABEL[b.t]}</span>
            <span className="ml-b__prev">{preview(b)}</span>
            {!locked && (
              <span className="ml-b__acts" onClick={(e) => e.stopPropagation()}>
                <Btn small kind="plain" icon="up" title="Wyżej" onClick={() => move(i, -1)} disabled={i === 0} />
                <Btn small kind="plain" icon="down" title="Niżej" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} />
                <Btn small kind="plain" icon="trash" title="Usuń blok" onClick={() => onChange(blocks.filter((_, j) => j !== i))} />
              </span>
            )}
          </div>
          {open === i && (
            <div className="ml-b__body">
              {!locked && (
                <select
                  className="in in--sm"
                  value={b.t}
                  onChange={(e) => {
                    const t = e.target.value as MBlock['t']
                    const txt = preview(b)
                    const nb = newBlock(t)
                    if ('text' in nb) (nb as any).text = 'items' in b ? b.items.join('\n') : txt
                    if ('items' in nb) (nb as any).items = 'items' in b ? b.items : txt.split('\n')
                    set(i, nb)
                  }}
                >
                  {Object.entries(BLOCK_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              {TEXT.has(b.t) && <textarea className="in" rows={b.t === 'p' ? 5 : 2} disabled={locked} value={(b as any).text} onChange={(e) => set(i, { ...(b as any), text: e.target.value })} />}
              {ITEMS.has(b.t) && (
                <>
                  <textarea className="in" rows={Math.max(3, (b as any).items.length + 1)} disabled={locked} value={(b as any).items.join('\n')} onChange={(e) => set(i, { ...(b as any), items: e.target.value.split('\n') })} />
                  <p className="muted-t">Jeden punkt w linii.</p>
                </>
              )}
              {b.t === 'cta' && (
                <div className="grid2">
                  <input className="in" disabled={locked} value={b.label} placeholder="Napis na przycisku" onChange={(e) => set(i, { ...b, label: e.target.value })} />
                  <input className="in" disabled={locked} value={b.href} placeholder="https://ohtargi.pl/bilety/" onChange={(e) => set(i, { ...b, href: e.target.value })} />
                </div>
              )}
              {b.t === 'img' && (
                <select className="in" disabled={locked} value={b.src} onChange={(e) => set(i, { ...b, src: e.target.value })}>
                  {HEROES.map((h) => (
                    <option key={h.key} value={`mail/${h.key}.jpg`}>
                      {h.label}
                    </option>
                  ))}
                </select>
              )}
              {(b.t === 'p' || ITEMS.has(b.t)) && <p className="muted-t">**pogrubienie**, *kursywa*, {'{{imie}}'} = imię odbiorcy.</p>}
            </div>
          )}
        </div>
      ))}
      {!locked && (
        <select
          className="in in--sm ml-add"
          value=""
          onChange={(e) => {
            if (!e.target.value) return
            onChange([...blocks, newBlock(e.target.value as MBlock['t'])])
            setOpen(blocks.length)
          }}
        >
          <option value="">+ Dodaj blok…</option>
          {Object.entries(BLOCK_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/* ───────── odbiorcy + wysyłka ───────── */
type Groups = { all: number; newsletter: number; tags: Record<string, number>; stages: Record<string, number>; segments: Record<string, number>; kinds: Record<string, number>; optouts: number }

function AudienceCard(p: {
  m: Mailing
  locked: boolean
  can: boolean
  onChange: (a: Audience) => void
  onSend: (n: number) => void
  sendBusy: boolean
  testTo: string
  setTestTo: (s: string) => void
  sendTest: () => void
  testBusy: boolean
}) {
  const { m, locked } = p
  const a = m.audience ?? {}
  const crm = a.crm ?? {}
  const [groups, setGroups] = useState<Groups | null>(null)
  const [crmRows, setCrmRows] = useState<FileRow[] | null>(null)
  const [optouts, setOptouts] = useState<Set<string>>(new Set())
  const [show, setShow] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    rpc<Groups>('mailing_groups').then(setGroups).catch(fail)
    db.from('mail_optouts').select('email').limit(20000).then(({ data }) => setOptouts(new Set((data ?? []).map((x: any) => x.email))))
  }, [])
  const crmKey = JSON.stringify(crm)
  useEffect(() => {
    const any = crm.all || crm.newsletter || ['tags', 'stages', 'segments', 'kinds'].some((k) => ((crm as any)[k] ?? []).length)
    if (!any) return setCrmRows([])
    setCrmRows(null)
    rpc<{ email: string; name: string }[]>('mailing_crm_audience', { p: crm })
      .then((r) => setCrmRows(r.map((x) => ({ email: x.email, name: x.name }))))
      .catch(fail)
  }, [crmKey])
  const manual = useMemo(() => parseManual(a.manual ?? ''), [a.manual])
  const fileRows = a.file?.rows ?? []
  const all = useMemo(() => dedupe([...(crmRows ?? []), ...manual, ...fileRows]), [crmRows, manual, fileRows])
  const final = all.filter((r) => !optouts.has(r.email))
  const blocked = all.length - final.length

  const setCrm = (patch: Crm) => p.onChange({ ...a, crm: { ...crm, ...patch } })
  const toggle = (k: 'tags' | 'stages' | 'segments' | 'kinds', v: string) => {
    const cur = crm[k] ?? []
    setCrm({ [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] })
  }
  const chip = (on: boolean, label: string, n: number | undefined, onClick: () => void) => (
    <button type="button" className={`ml-chip ${on ? 'on' : ''}`} disabled={locked} onClick={onClick}>
      {on && <Icon n="check" s={13} />}
      {label}
      <b>{n ?? 0}</b>
    </button>
  )
  const tagKeys = [...new Set(['newsletter', 'kupujacy', 'wystawca', 'partner', 'media', 'kontakt', 'vip', ...Object.keys(groups?.tags ?? {})])]

  async function onFile(f: File | undefined) {
    if (!f) return
    try {
      const rows = await readRecipientsFile(f)
      if (!rows.length) return toast('W pliku nie znaleziono adresów e-mail.', 'err')
      p.onChange({ ...a, file: { name: f.name, rows: rows.slice(0, 20000) } })
      toast(`Z pliku „${f.name}” wczytano ${rows.length} adresów`)
    } catch (e) {
      fail(e)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <>
      <Card title="4. Odbiorcy" aside={<span className="muted-t">Razem: <b className="ml-total">{final.length}</b></span>}>
        <p className="ff__l">Grupy z CRM {groups && <span className="muted-t">(osoby z adresem e-mail)</span>}</p>
        <div className="ml-chips">
          {chip(Boolean(crm.all), 'Wszyscy w CRM', groups?.all, () => setCrm({ all: !crm.all }))}
          {chip(Boolean(crm.newsletter), 'Zapisani na newsletter', groups?.newsletter, () => setCrm({ newsletter: !crm.newsletter }))}
        </div>
        <p className="muted-t ml-k">Tagi</p>
        <div className="ml-chips">{tagKeys.map((t) => chip((crm.tags ?? []).includes(t), tagLabel(t), groups?.tags[t], () => toggle('tags', t)))}</div>
        <p className="muted-t ml-k">Grupa w newsletterze</p>
        <div className="ml-chips">{Object.entries(SEGMENT).map(([k, l]) => chip((crm.segments ?? []).includes(k), l, groups?.segments[k], () => toggle('segments', k)))}</div>
        <p className="muted-t ml-k">Etap w CRM</p>
        <div className="ml-chips">{Object.entries(STAGE).map(([k, [l]]) => chip((crm.stages ?? []).includes(k), l, groups?.stages[k], () => toggle('stages', k)))}</div>
        <p className="muted-t ml-k">Rodzaj firmy</p>
        <div className="ml-chips">{Object.entries(COMPANY_KIND).map(([k, l]) => chip((crm.kinds ?? []).includes(k), l, groups?.kinds[k], () => toggle('kinds', k)))}</div>

        <div className="grid2 mt">
          <div>
            <label className="ff__l">Wpisz adresy ręcznie</label>
            <textarea className="in" rows={5} disabled={locked} value={a.manual ?? ''} onChange={(e) => p.onChange({ ...a, manual: e.target.value })} placeholder={'anna@salon.pl\nJan Nowak <jan@firma.pl>'} />
            <p className="muted-t">Jeden adres w linii (albo po przecinku). Rozpoznano: {manual.length}</p>
          </div>
          <div>
            <label className="ff__l">Albo dodaj plik</label>
            {a.file ? (
              <div className="ml-file">
                <Icon n="book" s={18} />
                <div className="grow">
                  <b>{a.file.name}</b>
                  <div className="muted-t">{a.file.rows.length} adresów{a.file.rows.some((r) => r.name) ? ', z imionami' : ''}</div>
                </div>
                {!locked && <Btn small kind="plain" icon="x" title="Usuń plik" onClick={() => p.onChange({ ...a, file: null })} />}
              </div>
            ) : (
              <button type="button" className="ml-drop" disabled={locked} onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), onFile(e.dataTransfer.files[0]))}>
                <Icon n="upload" s={20} />
                <span>Excel (.xlsx), CSV albo TXT</span>
                <span className="muted-t">Kliknij albo przeciągnij plik. Kolumnę z e-mailem i imieniem rozpoznam sam.</span>
              </button>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt,.xls" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </div>

        <div className="ml-sum">
          <div>
            <b>{final.length}</b> {final.length === 1 ? 'odbiorca' : 'odbiorców'} po usunięciu powtórek
            <div className="muted-t">
              CRM {crmRows ? crmRows.length : '…'} · ręcznie {manual.length} · plik {fileRows.length}
              {blocked > 0 && ` · pominięto wypisanych: ${blocked}`}
            </div>
          </div>
          {final.length > 0 && (
            <button type="button" className="linkbtn" onClick={() => setShow(!show)}>
              {show ? 'Ukryj listę' : 'Pokaż listę'}
            </button>
          )}
        </div>
        {show && (
          <div className="ml-list">
            {final.slice(0, 300).map((r) => (
              <span key={r.email}>
                {r.name ? `${r.name} · ` : ''}
                {r.email}
              </span>
            ))}
            {final.length > 300 && <span className="muted-t">… i {final.length - 300} więcej</span>}
          </div>
        )}
      </Card>

      {m.status === 'draft' && p.can && (
        <Card title="5. Test i wysyłka">
          <label className="ff__l">Wyślij test na adres</label>
          <div className="row row--wrap">
            <input className="in grow" value={p.testTo} onChange={(e) => p.setTestTo(e.target.value)} placeholder="twój@adres.pl" />
            <Btn icon="send" busy={p.testBusy} onClick={p.sendTest}>
              Wyślij test
            </Btn>
          </div>
          <p className="muted-t">{m.test_sent_at ? `Ostatni test: ${fmtDate(m.test_sent_at)}.` : 'Test ma dopisek [TEST] w temacie. Sprawdź go na telefonie i w komputerze.'}</p>
          <div className="ml-go">
            <div>
              <b>Gotowe?</b>
              <div className="muted-t">
                Od: {m.sender_name || 'Beauty & Hair Expo'} &lt;{m.sender || '?'}&gt; · Temat: {m.subject || '?'}
              </div>
            </div>
            <Btn kind="primary" icon="send" busy={p.sendBusy} disabled={!final.length || !m.subject || !m.doc.blocks.length || !m.sender} onClick={() => p.onSend(final.length)}>
              Wyślij do {final.length} {final.length === 1 ? 'osoby' : 'osób'}
            </Btn>
          </div>
          <p className="hint">
            <Icon n="info" s={14} /> Wysyłka idzie partiami po 50. Darmowy plan Resend pozwala na 100 e-maili dziennie: przy większej liście wysyłka zatrzyma się i będzie można ją wznowić następnego dnia.
          </p>
        </Card>
      )}
    </>
  )
}

function SendStatus({ m, busy, progress, can, onResume }: { m: Mailing; busy: boolean; progress: { sent: number; total: number; pending: number } | null; can: boolean; onResume: () => void }) {
  const total = progress?.total ?? m.recipients_count
  const sent = progress?.sent ?? m.sent_count
  const pct = total ? Math.round((sent / total) * 100) : 0
  return (
    <Card title="Wysyłka">
      <div className="ml-prog">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="row row--between mt">
        <span>
          Wysłano <b>{sent}</b> z <b>{total}</b>
          {m.failed_count ? ` · błędy: ${m.failed_count}` : ''}
        </span>
        <span className="muted-t">{m.sent_at ? `Zakończono ${fmtDate(m.sent_at)}` : m.started_at ? `Start ${fmtDate(m.started_at)}` : ''}</span>
      </p>
      {m.last_error && <p className="ml-err">{m.last_error}</p>}
      {can && (m.status === 'partial' || (m.status === 'sending' && !busy)) && (
        <Btn kind="primary" icon="send" busy={busy} onClick={onResume}>
          Wznów wysyłkę
        </Btn>
      )}
      {busy && <p className="muted-t">Wysyłanie… nie zamykaj tej karty.</p>}
    </Card>
  )
}
