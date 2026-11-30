-- 1) URGENTE: archivos (fotos, logos, banners). Hoy cualquiera sin cuenta puede subir
--    y BORRAR fotos de negocios y banners. Ahora:
--    - Admin: todo.
--    - Dueños de negocios: subir a galeriacomercios, productos y galeriaeventos; cambiar o
--      borrar solo lo que ellos subieron.
--    - Usuarios: su foto de perfil (imagenesusuarios), y cambiar/borrar solo la suya.
--    - Ver fotos sigue igual. El servidor (service role) no cambia.

create or replace function public.fn_tiene_algun_comercio()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    exists (select 1 from public."UsuarioComercios" uc where uc."idUsuario" = auth.uid())
    or exists (select 1 from public."Comercios" c where c.owner_user_id = auth.uid())
  );
$$;
grant execute on function public.fn_tiene_algun_comercio() to authenticated;

do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE')
      and policyname not like 'allow_service_role%'
      and policyname not like 'findixi_categorias_%'
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

create policy fx_archivos_admin_subir on storage.objects for insert to authenticated
  with check (public.fn_is_app_admin(auth.uid()));
create policy fx_archivos_admin_cambiar on storage.objects for update to authenticated
  using (public.fn_is_app_admin(auth.uid())) with check (public.fn_is_app_admin(auth.uid()));
create policy fx_archivos_admin_borrar on storage.objects for delete to authenticated
  using (public.fn_is_app_admin(auth.uid()));

create policy fx_archivos_negocios_subir on storage.objects for insert to authenticated
  with check (bucket_id in ('galeriacomercios', 'productos', 'galeriaeventos') and public.fn_tiene_algun_comercio());
create policy fx_archivos_usuario_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'imagenesusuarios');
create policy fx_archivos_propios_cambiar on storage.objects for update to authenticated
  using (bucket_id in ('galeriacomercios', 'productos', 'galeriaeventos', 'imagenesusuarios') and owner_id = auth.uid()::text);
create policy fx_archivos_propios_borrar on storage.objects for delete to authenticated
  using (bucket_id in ('galeriacomercios', 'productos', 'galeriaeventos', 'imagenesusuarios') and owner_id = auth.uid()::text);

-- 2) Días especiales (feriados): el dueño también puede manejar los de su negocio
drop policy if exists comercio_horario_especial_duenos on public.comercio_horario_especial;
create policy comercio_horario_especial_duenos on public.comercio_horario_especial for all to authenticated
  using (public.fn_puede_editar_comercio(comercio_id))
  with check (public.fn_puede_editar_comercio(comercio_id));

-- 3) Pedidos de cambio (nombre, ubicación, logo): solo para negocios a los que uno tiene acceso
drop policy if exists fx010_case_insert on public.solicitudes_cambio_comercio;
create policy fx010_case_insert on public.solicitudes_cambio_comercio for insert to authenticated
  with check (user_id = auth.uid() and public.fn_puede_editar_comercio("idComercio"));

-- Verificación
select policyname, cmd, roles::text from pg_policies
where (schemaname = 'storage' and tablename = 'objects') or tablename in ('comercio_horario_especial', 'solicitudes_cambio_comercio')
order by tablename, cmd, policyname;
