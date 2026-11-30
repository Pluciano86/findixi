-- URGENTE: categorías, subcategorías, amenidades y fotos de los negocios se podían
-- crear, cambiar o BORRAR sin cuenta. Ahora solo: admin, el dueño o quien tenga acceso al negocio.
-- Leer sigue igual (público).

create or replace function public.fn_puede_editar_comercio(p_comercio bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.fn_is_app_admin(auth.uid())
    or exists (select 1 from public."Comercios" c where c.id = p_comercio and c.owner_user_id = auth.uid())
    or exists (select 1 from public."UsuarioComercios" uc where uc."idComercio" = p_comercio and uc."idUsuario" = auth.uid())
  );
$$;
grant execute on function public.fn_puede_editar_comercio(bigint) to anon, authenticated;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['ComercioCategorias','ComercioSubcategorias','comercioAmenidades','imagenesComercios'] loop
    -- quitar todas las reglas de escritura que hay hoy
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and cmd <> 'SELECT' loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.fn_puede_editar_comercio("idComercio"))', t || '_crear', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.fn_puede_editar_comercio("idComercio")) with check (public.fn_puede_editar_comercio("idComercio"))', t || '_cambiar', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.fn_puede_editar_comercio("idComercio"))', t || '_borrar', t);
  end loop;
end $$;

-- Verificación: cómo quedaron las reglas
select tablename, cmd, roles::text, policyname
from pg_policies
where tablename in ('ComercioCategorias','ComercioSubcategorias','comercioAmenidades','imagenesComercios')
order by 1, 2;
