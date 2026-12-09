-- Resumen de eventos escrito con IA (con palabras propias) a partir del texto privado de la ticketera.
-- resumen_hash guarda el md5 del texto que se resumió: si la ticketera cambia el texto, se vuelve a resumir.

alter table public.eventos_texto_fuente
  add column if not exists resumen_hash text,
  add column if not exists resumido_en timestamptz,
  add column if not exists resumen_error text;

create or replace function public.eventos_por_resumir(p_limite integer default 60)
returns table (evento_id bigint, descripcion text, fuente text, nombre text, lugar text, hash text)
language sql
security definer
set search_path = public, pg_temp
as $$
  select t.evento_id, t.descripcion, t.fuente, e.nombre, e.lugar, md5(t.descripcion)
  from public.eventos_texto_fuente t
  join public.eventos e on e.id = t.evento_id
  where t.resumen_hash is distinct from md5(t.descripcion)
    and coalesce(e.activo, true)
    and (t.resumen_error is null or t.resumido_en is null or t.resumido_en < now() - interval '1 day')
  order by t.evento_id desc
  limit greatest(1, least(p_limite, 200));
$$;

revoke all on function public.eventos_por_resumir(integer) from public, anon, authenticated;
grant execute on function public.eventos_por_resumir(integer) to service_role;
