-- Buscar negocios por nombre sin importar acentos ni ñ ("cafe" encuentra "Café", "pena" encuentra "Peña").
-- Solo para administradores (Admin › Usuarios › darle acceso a un negocio).
-- unaccent ya está instalada (en el esquema public)
create extension if not exists unaccent;

create or replace function public.fn_buscar_comercios_admin(p_texto text, p_limite int default 40)
returns table (id bigint, nombre text, municipio text, activo boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.nombre::text, c.municipio::text, c.activo
  from public."Comercios" c
  where public.fn_is_app_admin(auth.uid())
    and length(trim(coalesce(p_texto, ''))) >= 2
    and public.unaccent(lower(c.nombre)) like '%' || public.unaccent(lower(trim(p_texto))) || '%'
  order by c.activo desc nulls last, c.nombre
  limit least(greatest(coalesce(p_limite, 40), 1), 100);
$$;

revoke all on function public.fn_buscar_comercios_admin(text, int) from public, anon;
grant execute on function public.fn_buscar_comercios_admin(text, int) to authenticated;

-- Verificación: deben salir los negocios con "Peña" en el nombre
select id, nombre from public."Comercios" where public.unaccent(lower(nombre)) like '%pena%' limit 5;
