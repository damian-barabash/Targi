// Powiadomienia z Przelewy24 (urlStatus) + ponawianie z crona (?sweep=1). Bez JWT: chroni podpis P24 (CRC) albo HOOK_SECRET.
import { service } from '../_shared/auth.ts'
import { fulfilPaid } from '../_shared/issue.ts'
import { p24cfg, p24noteOk, type P24Note } from '../_shared/p24.ts'
import { grosze, settle } from '../_shared/pay.ts'

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 })
  const db = service()
  try {
    if (new URL(req.url).searchParams.get('sweep')) {
      const secret = Deno.env.get('HOOK_SECRET')
      if (!secret || req.headers.get('x-hook-secret') !== secret) return new Response('forbidden', { status: 403 })
      const { data, error } = await db.from('orders').select('id').eq('kind', 'sale').eq('status', 'paid').or('issued_at.is.null,emailed_at.is.null').lt('attempts', 300).order('attempts').limit(10)
      if (error) throw error
      for (const o of data ?? []) await fulfilPaid(db, o.id).catch((e) => console.error('sweep', o.id, e))
      return new Response('ok')
    }

    if (!p24cfg().ready) return new Response('not configured', { status: 503 })
    const n = (await req.json().catch(() => null)) as P24Note | null
    if (!n?.sessionId || !(await p24noteOk(n))) return new Response('bad sign', { status: 403 })
    const { data: o, error } = await db.from('orders').select('id,status,total,session_id,expires_at').eq('session_id', n.sessionId).maybeSingle()
    if (error) throw error
    if (!o) return new Response('unknown session', { status: 404 })
    if (n.currency !== 'PLN' || n.amount !== grosze(o.total)) {
      console.error('p24 amount mismatch', o.id, n.amount, o.total)
      return new Response('amount', { status: 400 })
    }
    return (await settle(db, o, n.orderId)) ? new Response('OK') : new Response('verify failed', { status: 502 })
  } catch (e) {
    console.error(e)
    return new Response('error', { status: 500 }) // P24 ponowi powiadomienie
  }
})
