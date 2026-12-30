// Przelewy24 REST API: https://developers.przelewy24.pl (sumy kontrolne SHA-384 z JSON w ustalonej kolejności pól).
const env = (k: string) => (Deno.env.get(k) ?? '').trim()

export function p24cfg() {
  const merchantId = Number(env('P24_MERCHANT_ID'))
  const sandbox = env('P24_SANDBOX') === 'true'
  return {
    merchantId, posId: Number(env('P24_POS_ID')) || merchantId, crc: env('P24_CRC'), apiKey: env('P24_API_KEY'), sandbox,
    base: sandbox ? 'https://sandbox.przelewy24.pl' : 'https://secure.przelewy24.pl',
    ready: Boolean(merchantId && env('P24_CRC') && env('P24_API_KEY')),
  }
}

/** JSON.stringify nie zamienia polskich liter ani „/” na kody, czyli działa jak JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES. */
export async function p24sign(fields: Record<string, unknown>) {
  const h = await crypto.subtle.digest('SHA-384', new TextEncoder().encode(JSON.stringify(fields)))
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function call(method: string, path: string, body?: unknown) {
  const c = p24cfg()
  const res = await fetch(`${c.base}/api/v1${path}`, {
    method,
    headers: { Authorization: `Basic ${btoa(`${c.posId}:${c.apiKey}`)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const j = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, j }
}

export async function p24test() {
  const r = await call('GET', '/testAccess')
  return r.ok && r.j?.data === true ? { ok: true } : { ok: false, error: r.status === 401 ? 'Błędny identyfikator, klucz API albo adres IP nie jest dozwolony w panelu Przelewy24.' : `HTTP ${r.status} ${JSON.stringify(r.j).slice(0, 200)}` }
}

export async function p24register(o: { sessionId: string; amount: number; description: string; email: string; client: string; phone?: string; language: 'pl' | 'en'; urlReturn: string; urlStatus: string; timeLimit: number }) {
  const c = p24cfg()
  const sign = await p24sign({ sessionId: o.sessionId, merchantId: c.merchantId, amount: o.amount, currency: 'PLN', crc: c.crc })
  const r = await call('POST', '/transaction/register', {
    merchantId: c.merchantId, posId: c.posId, sessionId: o.sessionId, amount: o.amount, currency: 'PLN', description: o.description, email: o.email, client: o.client.slice(0, 40),
    country: 'PL', language: o.language, urlReturn: o.urlReturn, urlStatus: o.urlStatus, timeLimit: o.timeLimit, waitForResult: true, encoding: 'UTF-8', sign,
  })
  const token = r.j?.data?.token
  if (!r.ok || !token) throw new Error(`p24 register ${r.status}: ${JSON.stringify(r.j).slice(0, 300)}`)
  return `${c.base}/trnRequest/${token}`
}

export type P24Note = { merchantId: number; posId: number; sessionId: string; amount: number; originAmount: number; currency: string; orderId: number; methodId: number; statement: string; sign: string }

export async function p24noteOk(n: P24Note) {
  const c = p24cfg()
  if (Number(n.merchantId) !== c.merchantId || Number(n.posId) !== c.posId) return false
  const want = await p24sign({ merchantId: n.merchantId, posId: n.posId, sessionId: n.sessionId, amount: n.amount, originAmount: n.originAmount, currency: n.currency, orderId: n.orderId, methodId: n.methodId, statement: n.statement, crc: c.crc })
  return want === n.sign
}

/** Bez udanej weryfikacji P24 nie przekaże pieniędzy sprzedawcy. */
export async function p24verify(sessionId: string, amount: number, orderId: number) {
  const c = p24cfg()
  const sign = await p24sign({ sessionId, orderId, amount, currency: 'PLN', crc: c.crc })
  const r = await call('PUT', '/transaction/verify', { merchantId: c.merchantId, posId: c.posId, sessionId, amount, currency: 'PLN', orderId, sign })
  if (r.ok && r.j?.data?.status === 'success') return true
  // mogła być potwierdzona wcześniej (np. przerwane połączenie przy pierwszej próbie)
  const t = await p24lookup(sessionId)
  if (t?.status === 2 && t.amount === amount && t.currency === 'PLN') return true
  console.error('p24 verify', r.status, JSON.stringify(r.j).slice(0, 300))
  return false
}

/** status: 0 brak wpłaty, 1 wpłata czeka na potwierdzenie, 2 opłacone, 3 zwrócone. */
export async function p24lookup(sessionId: string): Promise<{ status: number; orderId: number; amount: number; currency: string } | null> {
  const r = await call('GET', `/transaction/by/sessionId/${encodeURIComponent(sessionId)}`)
  const d = r.j?.data
  return r.ok && d ? { status: Number(d.status), orderId: Number(d.orderId), amount: Number(d.amount), currency: d.currency } : null
}
