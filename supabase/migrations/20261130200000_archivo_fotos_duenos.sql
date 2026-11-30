-- Cuando el dueño quita una foto, se archiva (no se borra). Puede archivar solo las de su negocio.
drop policy if exists imagenes_archivo_duenos on public."imagenesComercios_archivo";
create policy imagenes_archivo_duenos on public."imagenesComercios_archivo" for insert to authenticated
  with check (public.fn_puede_editar_comercio("idComercio"));
grant insert on public."imagenesComercios_archivo" to authenticated;

select policyname, cmd, roles::text from pg_policies where tablename = 'imagenesComercios_archivo';
