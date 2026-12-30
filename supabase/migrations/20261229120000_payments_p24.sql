-- Płatności online (Przelewy24): rezerwacja miejsc na czas płatności, limity, kody rabatowe, ponawianie wystawienia biletów.

alter table public.orders
  add column if not exists session_id text unique,          -- sessionId w Przelewy24
  add column if not exists access_key uuid unique,          -- klucz strony /zamowienie/?k=…
  add column if not exists cart jsonb not null default '[]'::jsonb,  -- [{ref, qty}] do liczenia miejsc
  add column if not exists plan jsonb not null default '[]'::jsonb,  -- bilety do wystawienia po wpłacie (ceny i nazwy z chwili zakupu)
  add column if not exists discount numeric(10,2) not null default 0,
  add column if not exists promo_code text,
  add column if not exists sandbox boolean not null default false,
  add column if not exists expires_at timestamptz,          -- do kiedy trzymamy miejsca
  add column if not exists terms_at timestamptz,            -- akceptacja regulaminu
  add column if not exists ip_hash text,
  add column if not exists issued_at timestamptz,
  add column if not exists issue_lock timestamptz,
  add column if not exists attempts int not null default 0;
create index if not exists orders_open_idx on public.orders (status, expires_at);

insert into public.app_settings (key, value) values ('payments', '{"enabled": false}'::jsonb) on conflict (key) do nothing;

-- Ile sztuk danego rodzaju jest zajętych: ważne bilety + trwające płatności + opłacone, jeszcze niewystawione.
create or replace function public.seats_used(p_edition uuid, p_ref text) returns int
language sql stable security definer set search_path = public as $$
  select (
    (select count(*) from public.tickets t join public.orders o on o.id = t.order_id
      where t.type_id = p_ref and t.status = 'valid' and o.status = 'paid' and not o.sandbox and o.edition_id is not distinct from p_edition)
    + (select coalesce(sum((i->>'qty')::int), 0) from public.orders o, jsonb_array_elements(o.cart) i
      where i->>'ref' = p_ref and not o.sandbox and o.edition_id is not distinct from p_edition
        and ((o.status = 'pending' and o.expires_at > now()) or (o.status = 'paid' and o.issued_at is null)))
  )::int
$$;
revoke all on function public.seats_used(uuid, text) from public, anon, authenticated;

create or replace function public.promo_used(p_code text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.orders
  where promo_code = p_code and not sandbox and (status = 'paid' or (status = 'pending' and expires_at > now()))
$$;
revoke all on function public.promo_used(text) from public, anon, authenticated;

-- Zapis zamówienia z rezerwacją miejsc. Jedna transakcja naraz, więc dwie osoby nie kupią ostatniego miejsca.
-- p_caps: {"ref": limit}. Kody błędów: sold_out:<ref>:<ile zostało>, promo_used, too_many.
create or replace function public.order_reserve(p jsonb, p_caps jsonb, p_promo_limit int, p_prev uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders; r record; v_left int; v_ed uuid := (p->>'edition_id')::uuid;
begin
  perform pg_advisory_xact_lock(778801);
  -- kupujący wrócił i zaczyna jeszcze raz: poprzednia próba nie blokuje mu miejsc
  if p_prev is not null then
    update public.orders set expires_at = now() where access_key = p_prev and status = 'pending' and expires_at > now();
  end if;
  if (select count(*) from public.orders where ip_hash = p->>'ip_hash' and status = 'pending' and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'too_many';
  end if;
  for r in select i->>'ref' as ref, sum((i->>'qty')::int)::int as qty from jsonb_array_elements(p->'cart') i group by 1 loop
    if p_caps ? r.ref then
      v_left := (p_caps->>r.ref)::int - public.seats_used(v_ed, r.ref);
      if v_left < r.qty then raise exception 'sold_out:%:%', r.ref, greatest(v_left, 0); end if;
    end if;
  end loop;
  if p_promo_limit > 0 and public.promo_used(p->>'promo_code') >= p_promo_limit then raise exception 'promo_used'; end if;

  insert into public.orders (edition_id, status, kind, buyer_name, buyer_email, buyer_phone, company, nip, total, discount, promo_code, items, cart, plan, locale, session_id, access_key, sandbox, expires_at, terms_at, ip_hash)
  values (v_ed, 'pending', 'sale', p->>'buyer_name', p->>'buyer_email', p->>'buyer_phone', p->>'company', p->>'nip', (p->>'total')::numeric, (p->>'discount')::numeric, p->>'promo_code',
    p->'items', p->'cart', p->'plan', p->>'locale', p->>'session_id', (p->>'access_key')::uuid, coalesce((p->>'sandbox')::boolean, false), (p->>'expires_at')::timestamptz, now(), p->>'ip_hash')
  returning * into o;
  return o;
end $$;
revoke all on function public.order_reserve(jsonb, jsonb, int, uuid) from public, anon, authenticated;

-- Wyłączność na wystawianie: webhook, strona powrotu i cron nie wystawią biletów dwa razy.
create or replace function public.order_claim(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set issue_lock = now(), attempts = attempts + 1
  where id = p_id and status = 'paid' and (issued_at is null or emailed_at is null)
    and (issue_lock is null or issue_lock < now() - interval '3 minutes');
  return found;
end $$;
revoke all on function public.order_claim(uuid) from public, anon, authenticated;

grant execute on function public.seats_used(uuid, text), public.promo_used(text), public.order_reserve(jsonb, jsonb, int, uuid), public.order_claim(uuid) to service_role;

-- Dla strony: czy sprzedaż online działa i ile zostało (tylko rodzaje z limitem).
create or replace function public.ticket_availability() returns jsonb
language sql stable security definer set search_path = public as $$
  with ed as (select id from public.editions where is_current limit 1),
  s as (select data->'tickets' as t, data->'masterclasses' as m from public.snapshots order by id desc limit 1),
  caps as (
    select x->>'id' as ref, (x->>'limit')::int as cap from s, jsonb_array_elements(coalesce(s.t, '[]')) x where coalesce((x->>'limit')::int, 0) > 0
    union all
    select 'mc-' || (x->>'id'), least(coalesce((x->>'left')::int, 0), coalesce((x->>'seats')::int, 0)) from s, jsonb_array_elements(coalesce(s.m, '[]')) x
  )
  select jsonb_build_object(
    'pay', coalesce((select (value->>'enabled')::boolean from public.app_settings where key = 'payments'), false),
    'left', coalesce((select jsonb_object_agg(ref, greatest(cap - public.seats_used((select id from ed), ref), 0)) from caps), '{}'::jsonb)
  )
$$;
revoke all on function public.ticket_availability() from public;
grant execute on function public.ticket_availability() to anon, authenticated, service_role;

-- Co 5 minut: opłacone zamówienia bez biletów albo bez wysłanego e-maila → funkcja p24 ponawia. Zwykle nic nie wysyła.
create or replace function public.tickets_sweep() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare h private.hook;
begin
  if not exists (select 1 from public.orders where kind = 'sale' and status = 'paid' and (issued_at is null or emailed_at is null)
    and attempts < 300 and (issue_lock is null or issue_lock < now() - interval '3 minutes')) then return; end if;
  select * into h from private.hook where id = 1;
  if h.url is null then return; end if;
  perform net.http_post(url := regexp_replace(h.url, '/notify/?$', '/p24') || '?sweep=1', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', h.secret), timeout_milliseconds := 20000);
end $$;
revoke all on function public.tickets_sweep() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('tickets-sweep', '*/5 * * * *', 'select public.tickets_sweep()');
select cron.schedule('cron-log-clean', '12 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);

notify pgrst, 'reload schema';
