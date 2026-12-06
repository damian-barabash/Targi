// Odbiorcy mailingu z pliku: CSV / TXT / XLSX (bez bibliotek — XLSX to ZIP z XML, rozpakowany przez DecompressionStream).
export type FileRow = { email: string; name: string }

export const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$/
const FIND = /[^\s,;<>"'()[\]]+@[^\s,;<>"'()[\]]+\.[a-z]{2,}/i

/* ───────── CSV ───────── */
function csvRows(text: string): string[][] {
  const first = text.split('\n').slice(0, 5).join('\n')
  const d = [';', '\t', ','].map((c) => [c, (first.match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) ?? []).length] as const).sort((a, b) => b[1] - a[1])[0]
  const sep = d[1] ? d[0] : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

/* ───────── XLSX ───────── */
async function unzip(buf: ArrayBuffer): Promise<Map<string, string>> {
  const v = new DataView(buf)
  const u8 = new Uint8Array(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) throw new Error('To nie jest plik .xlsx')
  const n = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  const out = new Map<string, string>()
  const dec = new TextDecoder()
  for (let k = 0; k < n; k++) {
    const method = v.getUint16(p + 10, true)
    const csize = v.getUint32(p + 20, true)
    const nlen = v.getUint16(p + 28, true)
    const xlen = v.getUint16(p + 30, true)
    const clen = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen))
    p += 46 + nlen + xlen + clen
    if (!/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(name)) continue
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
    const data = u8.subarray(start, start + csize)
    if (method === 0) out.set(name, dec.decode(data))
    else if (method === 8) {
      const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      out.set(name, await new Response(s).text())
    }
  }
  return out
}

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const colIdx = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1

async function xlsxRows(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf)
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))
  const sheet = [...files.keys()].filter((k) => k.includes('worksheets')).sort()[0]
  if (!sheet) throw new Error('Plik nie ma arkusza')
  const rows: string[][] = []
  for (const r of (files.get(sheet) ?? '').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = []
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1] ?? ''
      const type = attrs.match(/t="(\w+)"/)?.[1]
      const inner = c[2] ?? ''
      let val = ''
      if (type === 's') val = shared[Number(inner.match(/<v>(\d+)<\/v>/)?.[1] ?? -1)] ?? ''
      else if (type === 'inlineStr') val = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''))
      else val = unxml(inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '')
      row[ref ? colIdx(ref) : row.length] = val
    }
    rows.push(Array.from(row, (x) => x ?? ''))
  }
  return rows.filter((r) => r.some((x) => x && x.trim()))
}

/* ───────── wiersze → odbiorcy ───────── */
function toRecipients(rows: string[][]): FileRow[] {
  if (!rows.length) return []
  const width = Math.max(...rows.map((r) => r.length))
  // kolumna z największą liczbą adresów
  let ec = -1
  let best = 0
  for (let c = 0; c < width; c++) {
    const n = rows.filter((r) => FIND.test(r[c] ?? '')).length
    if (n > best) [best, ec] = [n, c]
  }
  const head = rows[0].map((x) => (x ?? '').toLowerCase().trim())
  const hasHead = !FIND.test(rows[0][ec] ?? '')
  const find = (re: RegExp) => (hasHead ? head.findIndex((h) => re.test(h)) : -1)
  const full = find(/^(imi[eę] i nazwisko|nazwa|osoba|name|full ?name|kontakt)/)
  const fn = find(/^(imi[eę]|first ?name)$/)
  const ln = find(/^(nazwisko|last ?name|surname)$/)
  const out: FileRow[] = []
  for (const r of hasHead ? rows.slice(1) : rows) {
    const cells = ec >= 0 ? [r[ec] ?? ''] : r
    for (const cell of cells) {
      const m = cell.match(FIND)
      if (!m) continue
      const email = m[0].toLowerCase().replace(/[.)]+$/, '')
      if (!EMAIL_RE.test(email)) continue
      const name = full >= 0 ? r[full] ?? '' : [fn >= 0 ? r[fn] : '', ln >= 0 ? r[ln] : ''].filter(Boolean).join(' ')
      out.push({ email, name: (name ?? '').trim().slice(0, 160) })
    }
  }
  return out
}

export async function readRecipientsFile(f: File): Promise<FileRow[]> {
  const ext = f.name.toLowerCase().split('.').pop()
  if (ext === 'xls') throw new Error('Stary format .xls: zapisz plik w Excelu jako .xlsx albo .csv i dodaj ponownie.')
  if (ext === 'xlsx') return dedupe(toRecipients(await xlsxRows(await f.arrayBuffer())))
  const text = await f.text()
  if (ext === 'csv' || ext === 'tsv') return dedupe(toRecipients(csvRows(text)))
  // TXT i inne: każdy znaleziony adres
  return dedupe([...text.matchAll(new RegExp(FIND.source, 'gi'))].map((m) => ({ email: m[0].toLowerCase(), name: '' })).filter((r) => EMAIL_RE.test(r.email)))
}

export function dedupe(rows: FileRow[]): FileRow[] {
  const m = new Map<string, FileRow>()
  for (const r of rows) if (!m.has(r.email) || (!m.get(r.email)!.name && r.name)) m.set(r.email, r)
  return [...m.values()]
}

/** „Anna Kowalska <anna@firma.pl>”, „anna@firma.pl”, jeden lub kilka w linii. */
export function parseManual(s: string): FileRow[] {
  const out: FileRow[] = []
  for (const part of s.split(/[\n,;]+/)) {
    const m = part.match(FIND)
    if (!m) continue
    const email = m[0].toLowerCase().replace(/[.)]+$/, '')
    if (EMAIL_RE.test(email)) out.push({ email, name: part.replace(m[0], '').replace(/[<>"]/g, '').trim() })
  }
  return dedupe(out)
}
