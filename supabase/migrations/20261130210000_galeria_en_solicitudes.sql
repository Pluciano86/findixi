-- Fotos de galería rechazadas por la AI se guardan como solicitud para que el dueño pueda apelar.
-- Solo se añade 'galeria' a los tipos de solicitud permitidos.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.solicitudes_cambio_comercio'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%campo%'
  loop
    execute format('alter table public.solicitudes_cambio_comercio drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.solicitudes_cambio_comercio
  add constraint solicitudes_cambio_comercio_campo_check
  check (campo in ('nombre', 'coordenadas', 'logo', 'verificacion_contacto_social', 'galeria'));

-- Verificación
select pg_get_constraintdef(oid) as regla from pg_constraint
where conrelid = 'public.solicitudes_cambio_comercio'::regclass and conname = 'solicitudes_cambio_comercio_campo_check';
