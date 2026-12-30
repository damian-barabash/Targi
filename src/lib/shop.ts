// Sprzedaż na stronie: dostępność miejsc (jedno małe zapytanie na wizytę) i funkcja checkout (Przelewy24).
import { useEffect, useState } from 'react'
import type { Masterclass } from '../content/types'
import { rpcPublic } from './supabase'

export const CART_KEY = 'bhe-cart-v1'
export const ORDER_KEY = 'bhe-order-v1'

export type Availability = { /** sprzedaż online włączona */ pay: boolean; /** ile zostało, tylko rodzaje z limitem */ left: Record<string, number> }
let cached: Promise<Availability | null> | null = null
export function useAvailability(): Availability | null {
  const [a, setA] = useState<Availability | null>(null)
  useEffect(() => {
    let on = true
    cached ??= rpcPublic<Availability>('ticket_availability', {}).catch(() => ((cached = null), null))
    cached.then((v) => on && setA(v))
    return () => {
      on = false
    }
  }, [])
  return a
}
/** Wolne miejsca na warsztacie: na żywo, a zanim przyjdzie odpowiedź — z opublikowanej treści. */
export const mcLeft = (m: Masterclass, a: Availability | null) => a?.left[`mc-${m.id}`] ?? m.left

export class ShopError extends Error {
  constructor(public code: string, public info: { ref?: string; left?: number } = {}) {
    super(code)
  }
}
export async function checkout<R>(body: Record<string, unknown>): Promise<R> {
  const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/checkout`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new ShopError('network')
  }
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new ShopError(j.error ?? 'server', j)
  return j as R
}
