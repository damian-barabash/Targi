-- Ramka twarzy w mapie mediów: [x%, y%, szerokość/wysokość, rodzaj, [x1, y1, x2, y2] | null].
-- Strona kadruje miniatury tak, żeby twarze z tej ramki były całe w każdej proporcji (ai.box liczy panel).
create or replace function public.media_meta() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(id::text, jsonb_build_array(
    round(coalesce(focus_x, 50)::numeric, 1),
    round(coalesce(focus_y, 50)::numeric, 1),
    round((width::numeric / greatest(height, 1)), 3),
    kind,
    case when kind = 'photo' and jsonb_typeof(ai -> 'box') = 'array' then ai -> 'box' else 'null'::jsonb end
  )), '{}'::jsonb)
  from public.media
$$;
grant execute on function public.media_meta() to authenticated;

notify pgrst, 'reload schema';
