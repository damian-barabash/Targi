// Kroje do edytora tekstu: kopiuje pliki woff2 (latin + latin-ext, czyli polskie znaki) z pakietów Fontsource
// do public/fonts i zapisuje opis w src/lib/fonts.gen.json.
// Użycie: node tools/build-fonts.mjs <katalog node_modules z pakietami @fontsource(-variable)>
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
const src = process.argv[2]
if (!src) throw new Error('podaj katalog node_modules z pakietami @fontsource')
// [pakiet, nazwa, grupa, kursywa?]
const LIST = [
  ['inter', 'Inter', 'sans'], ['roboto', 'Roboto', 'sans'], ['open-sans', 'Open Sans', 'sans'], ['montserrat', 'Montserrat', 'sans'], ['poppins', 'Poppins', 'sans'],
  ['lato', 'Lato', 'sans'], ['raleway', 'Raleway', 'sans'], ['nunito', 'Nunito', 'sans'], ['work-sans', 'Work Sans', 'sans'], ['dm-sans', 'DM Sans', 'sans'],
  ['josefin-sans', 'Josefin Sans', 'sans'], ['oswald', 'Oswald', 'sans'], ['bebas-neue', 'Bebas Neue', 'sans'],
  ['playfair-display', 'Playfair Display', 'serif', true], ['merriweather', 'Merriweather', 'serif'], ['lora', 'Lora', 'serif', true], ['cormorant-garamond', 'Cormorant Garamond', 'serif', true],
  ['bodoni-moda', 'Bodoni Moda', 'serif', true], ['libre-baskerville', 'Libre Baskerville', 'serif'], ['cinzel', 'Cinzel', 'serif'],
  ['dancing-script', 'Dancing Script', 'cursive'], ['great-vibes', 'Great Vibes', 'cursive'], ['caveat', 'Caveat', 'cursive'],
]
rmSync('public/fonts', { recursive: true, force: true })
mkdirSync('public/fonts', { recursive: true })
const out = []
let range = {}
for (const [id, name, cat, it] of LIST) {
  const vf = existsSync(`${src}/@fontsource-variable/${id}`)
  const dir = `${src}/${vf ? '@fontsource-variable' : '@fontsource'}/${id}`
  const faces = []
  let w
  if (vf) {
    const css = readFileSync(`${dir}/wght.css`, 'utf8')
    w = /font-weight: (\d+ \d+)/.exec(css)[1]
    if (id === 'lora') for (const s of ['latin', 'latin-ext']) range[s] = new RegExp(`/\\* lora-${s}-wght-normal \\*/[\\s\\S]*?unicode-range: ([^;]+);`).exec(css)[1]
  }
  const styles = it ? ['normal', 'italic'] : ['normal']
  for (const s of ['latin', 'latin-ext'])
    for (const st of styles)
      for (const x of vf ? ['wght'] : ['400', '700']) {
        const f = `${dir}/files/${id}-${s}-${x}-${st}.woff2`
        if (!existsSync(f)) continue
        const file = `${id}-${s === 'latin' ? 'l' : 'e'}${x === 'wght' ? '' : `-${x}`}${st === 'italic' ? '-i' : ''}.woff2`
        copyFileSync(f, `public/fonts/${file}`)
        faces.push([file, s === 'latin' ? 0 : 1, vf ? w : x, st === 'italic' ? 1 : 0])
      }
  out.push({ name, cat, faces })
}
writeFileSync('src/lib/fonts.gen.json', JSON.stringify({ ranges: [range['latin'], range['latin-ext']], fonts: out }))
console.log(out.map((f) => `${f.name}:${f.faces.length}`).join(' '))
