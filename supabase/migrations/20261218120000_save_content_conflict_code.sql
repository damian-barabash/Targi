-- 40001 (serialization_failure) PostgREST ponawia w nieskończoność: konflikt zapisu
-- w panelu zapętlał transakcję po stronie serwera i zajmował całą pulę połączeń
-- (2026-12-18: logowanie do panelu i keep-alive kończyły się 504).
-- Własny kod CF409 nie jest ponawiany i wraca do panelu jako zwykły błąd.
CREATE OR REPLACE FUNCTION public.save_content(p_scope text, p_key text, p_data jsonb, p_summary text DEFAULT NULL::text, p_expected timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_now timestamptz := now(); v_cur timestamptz;
begin
  if not public.can_edit_key(p_key) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_scope <> 'global' and not exists (select 1 from public.editions where id::text = p_scope) then
    raise exception 'unknown scope';
  end if;
  if pg_column_size(p_data) > 900000 then raise exception 'too large'; end if;
  select updated_at into v_cur from public.content where scope = p_scope and key = p_key;
  if p_expected is not null and v_cur is not null and v_cur <> p_expected then
    raise exception 'conflict' using errcode = 'CF409';
  end if;
  insert into public.content (scope, key, data, updated_at, updated_by)
  values (p_scope, p_key, p_data, v_now, auth.uid())
  on conflict (scope, key) do update set data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  perform public.log_action(case when v_cur is null then 'create' else 'update' end, 'content', p_key, p_summary);
  return v_now;
end $function$;
