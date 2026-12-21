// Zakładka „Wygląd” bloku: szerokość i wielkość tekstu, odstępy, kształt zdjęć, animacje po najechaniu.
import { getIn } from '../lib/path'
import { FONTS, SYSTEM_FONTS, fontStack } from '../lib/fonts'
import { CARD_FX, BTN_FX, BTN_SIZES, ENTER_FX, SHAPES } from './schema'
import { set, useStore } from './store'
import { Btn, Icon } from './ui'

type Opt = { value: string; label: string }

function Slider({ path, label, min, max, step = 1, unit = 'px', hint }: { path: string; label: string; min: number; max: number; step?: number; unit?: string; hint: number }) {
  const v: number | undefined = useStore((s) => getIn(s.site, path))
  const on = typeof v === 'number'
  return (
    <div className={`lk ${on ? 'lk--on' : ''}`}>
      <div className="lk__top">
        <label htmlFor={path}>{label}</label>
        {on ? (
          <>
            <input type="number" className="lk__n" min={min} max={max} value={v} aria-label={`${label}, ${unit}`} onChange={(e) => e.target.value !== '' && set(path, Math.min(max, Math.max(0, Number(e.target.value))))} />
            <span>{unit}</span>
            <button type="button" className="lk__x" title="Wróć do domyślnego" aria-label={`${label}: wróć do domyślnego`} onClick={() => set(path, undefined)}>
              <Icon n="undo" s={14} />
            </button>
          </>
        ) : (
          <span>domyślnie</span>
        )}
      </div>
      <input id={path} type="range" min={min} max={max} step={step} value={v ?? hint} onChange={(e) => set(path, Number(e.target.value))} />
    </div>
  )
}

function Pick({ path, label, options, none = 'Domyślnie' }: { path: string; label: string; options: Opt[]; none?: string }) {
  const v: string = useStore((s) => getIn(s.site, path)) ?? ''
  return (
    <div className="lk">
      <label className="ff__l">{label}</label>
      <select className="in" value={v} onChange={(e) => set(path, e.target.value || undefined)}>
        <option value="">{none}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function FontPick({ path, label }: { path: string; label: string }) {
  const v: string = useStore((s) => getIn(s.site, path)) ?? ''
  return (
    <div className="lk">
      <label className="ff__l">{label}</label>
      <select className="in" value={v} style={{ fontFamily: (v && fontStack(v)) || undefined }} onChange={(e) => set(path, e.target.value || undefined)}>
        <option value="">Krój strony (Archivo)</option>
        {[...FONTS, ...SYSTEM_FONTS].map((f) => (
          <option key={f.name} value={f.name} style={{ fontFamily: fontStack(f.name)! }}>
            {f.name}
          </option>
        ))}
      </select>
    </div>
  )
}

const SHAPE_CSS: Record<string, React.CSSProperties> = {
  blob: { borderRadius: '46% 54% 42% 58% / 52% 44% 56% 48%', width: 24, height: 30 },
  circle: { borderRadius: '50%', width: 28, height: 28 },
  oval: { borderRadius: '50%', width: 24, height: 30 },
  arch: { borderRadius: '99px 99px 4px 4px', width: 24, height: 30 },
  square: { borderRadius: 4, width: 28, height: 28 },
  portrait: { borderRadius: 4, width: 24, height: 30 },
  landscape: { borderRadius: 4, width: 36, height: 24 },
}
export function ShapePick({ path, none = 'Jak dotąd' }: { path: string; none?: string }) {
  const v: string = useStore((s) => getIn(s.site, path)) ?? ''
  return (
    <div className="shp">
      {[{ value: '', label: none }, ...SHAPES].map((s) => (
        <button key={s.value} type="button" className={v === s.value ? 'on' : ''} aria-pressed={v === s.value} onClick={() => set(path, s.value || undefined)}>
          <span>{s.value ? <i style={SHAPE_CSS[s.value]} /> : <Icon n="undo" s={16} />}</span>
          {s.label}
        </button>
      ))}
    </div>
  )
}

/** Bloki, w których jest zdjęcie lub karta ze zdjęciem. */
const PHOTO = ['hero', 'pageHero', 'faces', 'split', 'tiles', 'imageCards', 'zones', 'experts', 'masterclasses', 'highlights', 'news', 'exhibitForm', 'feed', 'social', 'posters', 'cta', 'video']
const SHAPED = ['hero', 'pageHero', 'faces', 'split', 'tiles', 'imageCards', 'zones', 'experts', 'masterclasses', 'highlights', 'news', 'exhibitForm']
/** Bloki z układem tekst | zdjęcie. */
const TWO = ['hero', 'pageHero', 'faces', 'split', 'cta', 'masterclasses']
const NO_TEXT = ['photoStrip', 'map', 'ad', 'banners', 'logoRun', 'promo']

export default function LookPanel({ base, type, block }: { base: string; type: string; block: { look?: object } }) {
  const p = (k: string) => `${base}.${k}`
  const al: string = useStore((s) => getIn(s.site, p('al'))) ?? ''
  const used = Object.values(block.look ?? {}).filter((x) => x !== undefined && x !== '').length
  return (
    <div className="lkp">
      <div className="lkp__head">
        <p className="ed__hint">Zmiany widać od razu w podglądzie. Na telefonie duże wielkości same się zmniejszają.</p>
        {used > 0 && (
          <Btn small icon="undo" onClick={() => set(base, undefined)}>
            Przywróć domyślny wygląd ({used})
          </Btn>
        )}
      </div>

      {!NO_TEXT.includes(type) && (
        <>
          <details open>
            <summary>Wielkość tekstu</summary>
            <Slider path={p('ts')} label="Tytuł" min={18} max={200} hint={64} />
            <Slider path={p('is')} label="Tytuły kart, imiona i nazwy" min={12} max={90} hint={26} />
            <Slider path={p('xs')} label="Tekst i opisy" min={10} max={40} hint={16} />
            <Slider path={p('ks')} label="Nadtytuł i role" min={9} max={40} hint={13} />
            <FontPick path={p('tf')} label="Krój tytułów" />
            <FontPick path={p('xf')} label="Krój tekstu" />
            <p className="ff__h">Pojedyncze słowa zmienisz, zaznaczając je w podglądzie.</p>
          </details>
          <details open>
            <summary>Szerokość i marginesy tekstu</summary>
            <Slider path={p('tw')} label="Szerokość tekstu" min={200} max={1400} step={10} hint={640} />
            {TWO.includes(type) && <Slider path={p('cols')} label="Udział kolumny z tekstem" min={25} max={75} unit="%" hint={50} />}
            <Slider path={p('px')} label="Odstęp po bokach tekstu" min={0} max={200} hint={0} />
            <Slider path={p('py')} label="Odstęp nad i pod tekstem" min={0} max={200} hint={0} />
            <div className="lk">
              <span className="ff__l">Wyrównanie</span>
              <div className="seg lk__seg" role="group" aria-label="Wyrównanie tekstu">
                {[['', 'Domyślne'], ['left', 'Lewo'], ['center', 'Środek'], ['right', 'Prawo']].map(([v, n]) => (
                  <button key={v} type="button" className={al === v ? 'on' : ''} onClick={() => set(p('al'), v || undefined)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </details>
        </>
      )}

      <details open={NO_TEXT.includes(type)}>
        <summary>Odstępy bloku</summary>
        <Slider path={p('pt')} label="Miejsce nad blokiem" min={0} max={260} hint={96} />
        <Slider path={p('pb')} label="Miejsce pod blokiem" min={0} max={260} hint={96} />
      </details>

      {PHOTO.includes(type) && (
        <details open>
          <summary>Zdjęcia</summary>
          {SHAPED.includes(type) && (
            <div className="lk">
              <span className="ff__l">Kształt zdjęcia</span>
              <ShapePick path={p('sh')} />
            </div>
          )}
          <Slider path={p('iw')} label="Szerokość zdjęcia" min={20} max={100} unit="%" hint={100} />
          <Slider path={p('ir')} label="Zaokrąglenie rogów" min={0} max={80} hint={18} />
        </details>
      )}

      <details open>
        <summary>Przyciski i animacje</summary>
        <Pick path={p('bs')} label="Wielkość przycisków" options={BTN_SIZES} />
        <Pick path={p('hb')} label="Przycisk po najechaniu myszą" options={BTN_FX} none="Jak w „Ustawieniach strony”" />
        <Pick path={p('hc')} label="Karty i zdjęcia po najechaniu" options={CARD_FX} none="Jak w „Ustawieniach strony”" />
        <Pick path={p('en')} label="Pojawianie się przy przewijaniu" options={ENTER_FX} none="Jak w „Ustawieniach strony”" />
        <p className="ff__h">Najedź myszą na przycisk lub kartę w podglądzie, żeby zobaczyć efekt. Na telefonie efektów najechania nie ma.</p>
      </details>
    </div>
  )
}
