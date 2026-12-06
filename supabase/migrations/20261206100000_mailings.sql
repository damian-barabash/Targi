-- Mailingi: szkice i wysłane kampanie e-mail z panelu (zakładka „Mailingi”).
-- Treść: tekst źródłowy + układ bloków (dopasowany przez AI do szablonu w stylu strony).
-- Odbiorcy: grupy z CRM, adresy wpisane ręcznie, adresy z pliku. Wysyłka przez Edge Function `mailing` (Resend).

create table if not exists public.mailings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  name text not null default '' check (char_length(name) <= 200),
  subject text not null default '' check (char_length(subject) <= 300),
  preheader text not null default '' check (char_length(preheader) <= 300),
  sender text not null default '' check (char_length(sender) <= 200),
  sender_name text not null default 'Beauty & Hair Expo' check (char_length(sender_name) <= 120),
  locale text not null default 'pl' check (locale in ('pl','en')),
  source text not null default '' check (char_length(source) <= 60000),
  doc jsonb not null default '{"hero":"","blocks":[]}'::jsonb,
  audience jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','sending','sent','partial')),
  recipients_count int not null default 0,
  sent_count int not null default 0,
  failed_count int not null default 0,
  test_sent_at timestamptz,
  started_at timestamptz,
  sent_at timestamptz,
  last_error text
);
create index if not exists mailings_updated_idx on public.mailings (updated_at desc);

create table if not exists public.mailing_recipients (
  mailing_id uuid not null references public.mailings(id) on delete cascade,
  email text not null,
  name text not null default '',
  contact_id uuid references public.crm_contacts(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  resend_id text,
  error text,
  sent_at timestamptz,
  primary key (mailing_id, email)
);
create index if not exists mailing_recipients_pending_idx on public.mailing_recipients (mailing_id) where status = 'pending';

-- Osoby, które wypisały się z mailingów (link w stopce). Nie dostaną już żadnego mailingu.
create table if not exists public.mail_optouts (
  email text primary key,
  created_at timestamptz not null default now(),
  source text not null default 'link'
);

alter table public.mailings enable row level security;
alter table public.mailing_recipients enable row level security;
alter table public.mail_optouts enable row level security;

create or replace function public.mailing_can_write() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin','marketing')
$$;

drop policy if exists "mailings read" on public.mailings;
create policy "mailings read" on public.mailings for select using (public.is_staff() and public.my_role() <> 'sales');
drop policy if exists "mailings insert" on public.mailings;
create policy "mailings insert" on public.mailings for insert with check (public.mailing_can_write());
drop policy if exists "mailings update" on public.mailings;
create policy "mailings update" on public.mailings for update using (public.mailing_can_write()) with check (public.mailing_can_write());
drop policy if exists "mailings delete" on public.mailings;
create policy "mailings delete" on public.mailings for delete using (public.mailing_can_write() and status = 'draft');

drop policy if exists "mailing recipients read" on public.mailing_recipients;
create policy "mailing recipients read" on public.mailing_recipients for select using (public.is_staff() and public.my_role() <> 'sales');

drop policy if exists "optouts read" on public.mail_optouts;
create policy "optouts read" on public.mail_optouts for select using (public.is_staff());
drop policy if exists "optouts admin" on public.mail_optouts;
create policy "optouts admin" on public.mail_optouts for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- autor i czas zmiany
create or replace function public.mailings_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then
    new.updated_by := auth.uid();
    if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  end if;
  return new;
end $$;
drop trigger if exists mailings_touch on public.mailings;
create trigger mailings_touch before insert or update on public.mailings for each row execute function public.mailings_touch();

-- Odbiorcy z CRM według grup. p: {"all":bool,"tags":[],"stages":[],"segments":[],"kinds":[],"newsletter":bool}
-- Zwraca osoby z e-mailem, bez wypisanych. Warunki w obrębie jednej listy łączy „lub”, różne listy — „lub” (suma grup).
create or replace function public.mailing_crm_audience(p jsonb) returns table (email text, name text, contact_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_tags text[] := array(select jsonb_array_elements_text(coalesce(p->'tags', '[]')));
  v_stages text[] := array(select jsonb_array_elements_text(coalesce(p->'stages', '[]')));
  v_segs text[] := array(select jsonb_array_elements_text(coalesce(p->'segments', '[]')));
  v_kinds text[] := array(select jsonb_array_elements_text(coalesce(p->'kinds', '[]')));
  v_all boolean := coalesce((p->>'all')::boolean, false);
  v_news boolean := coalesce((p->>'newsletter')::boolean, false);
begin
  if not (public.is_staff() or auth.role() = 'service_role') then raise exception 'forbidden'; end if;
  return query
    select distinct on (lower(c.email)) lower(c.email), c.name, c.id
    from public.crm_contacts c
    left join public.crm_companies f on f.id = c.company_id
    where c.email is not null
      and not exists (select 1 from public.mail_optouts o where o.email = lower(c.email))
      and (
        v_all
        or (v_news and c.newsletter)
        or (cardinality(v_tags) > 0 and c.tags && v_tags)
        or (cardinality(v_stages) > 0 and c.stage = any (v_stages))
        or (cardinality(v_segs) > 0 and c.newsletter_segments && v_segs)
        or (cardinality(v_kinds) > 0 and f.kind = any (v_kinds))
      )
    order by lower(c.email), c.updated_at desc;
end $$;
grant execute on function public.mailing_crm_audience(jsonb) to authenticated, service_role;

-- Liczby do kart grup w panelu (ile osób z e-mailem w każdej grupie).
create or replace function public.mailing_groups() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_staff() then jsonb_build_object(
    'all', (select count(*) from public.crm_contacts where email is not null),
    'newsletter', (select count(*) from public.crm_contacts where email is not null and newsletter),
    'tags', coalesce((select jsonb_object_agg(t, n) from (select unnest(tags) t, count(*) n from public.crm_contacts where email is not null group by 1) x), '{}'),
    'stages', coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*) n from public.crm_contacts where email is not null group by 1) x), '{}'),
    'segments', coalesce((select jsonb_object_agg(s, n) from (select unnest(newsletter_segments) s, count(*) n from public.crm_contacts where email is not null group by 1) x), '{}'),
    'kinds', coalesce((select jsonb_object_agg(kind, n) from (select f.kind, count(*) n from public.crm_contacts c join public.crm_companies f on f.id = c.company_id where c.email is not null group by 1) x), '{}'),
    'optouts', (select count(*) from public.mail_optouts)
  ) end
$$;
grant execute on function public.mailing_groups() to authenticated;

-- Wypis z mailingów (wywołuje funkcja `notify` po sprawdzeniu podpisu linku).
create or replace function public.mail_optout(p_email text, p_source text default 'link') returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.mail_optouts (email, source) values (lower(trim(p_email)), p_source) on conflict (email) do nothing;
  update public.crm_contacts set newsletter = false, newsletter_segments = '{}' where lower(email) = lower(trim(p_email));
  delete from public.newsletter_subscribers where lower(email) = lower(trim(p_email));
end $$;
revoke execute on function public.mail_optout(text, text) from public, anon, authenticated;
grant execute on function public.mail_optout(text, text) to service_role;

notify pgrst, 'reload schema';
