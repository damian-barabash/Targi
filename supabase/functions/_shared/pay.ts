// Wspólne dla checkout i p24: potwierdzenie wpłaty w Przelewy24 → zamówienie opłacone → bilety.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2.118.0'
import { fulfilPaid } from './issue.ts'
import { p24verify } from './p24.ts'

export const grosze = (zl: number | string) => Math.round(Number(zl) * 100)

/** false = wpłata nie została potwierdzona. */
export async function settle(db: SupabaseClient, o: { id: string; status: string; total: number | string; session_id: string; expires_at: string | null }, p24OrderId: number) {
  if (o.status !== 'paid') {
    if (!(await p24verify(o.session_id, grosze(o.total), p24OrderId))) return false
    const late = o.expires_at && new Date(o.expires_at).getTime() < Date.now()
    const { error } = await db.from('orders').update({ status: 'paid', paid_at: new Date().toISOString(), payment_ref: String(p24OrderId), ...(late ? { note: 'Wpłata przyszła po czasie rezerwacji: sprawdź, czy limit miejsc nie jest przekroczony.' } : {}) }).eq('id', o.id).neq('status', 'paid')
    if (error) throw error
  }
  await fulfilPaid(db, o.id)
  return true
}
