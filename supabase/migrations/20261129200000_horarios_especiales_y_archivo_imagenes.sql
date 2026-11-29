-- Horarios especiales (feriados, cierres y horarios distintos por fecha) y archivo de imágenes reemplazadas.

create table if not exists public.comercio_horario_especial (
  id bigserial primary key,
  comercio_id bigint not null references public."Comercios"(id),
  fecha date not null,
  cerrado boolean not null default true,
  apertura time,
  cierre time,
  motivo text,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  constraint comercio_horario_especial_horas_chk check (cerrado or (apertura is not null and cierre is not null))
);
create unique index if not exists comercio_horario_especial_unico on public.comercio_horario_especial (comercio_id, fecha) where activo;
create index if not exists comercio_horario_especial_fecha on public.comercio_horario_especial (fecha) where activo;
alter table public.comercio_horario_especial enable row level security;
drop policy if exists comercio_horario_especial_lectura on public.comercio_horario_especial;
create policy comercio_horario_especial_lectura on public.comercio_horario_especial for select using (activo);
drop policy if exists comercio_horario_especial_admin on public.comercio_horario_especial;
create policy comercio_horario_especial_admin on public.comercio_horario_especial for all using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));
grant select on public.comercio_horario_especial to anon, authenticated;
grant insert, update on public.comercio_horario_especial to authenticated;
grant usage on sequence public.comercio_horario_especial_id_seq to authenticated;

create table if not exists public."imagenesComercios_archivo" (
  id bigint,
  "idComercio" bigint,
  imagen text,
  portada boolean,
  logo boolean,
  ruta text,
  motivo text,
  archivado_en timestamptz not null default now(),
  archivado_por uuid default auth.uid()
);
alter table public."imagenesComercios_archivo" enable row level security;
drop policy if exists imagenes_archivo_admin on public."imagenesComercios_archivo";
create policy imagenes_archivo_admin on public."imagenesComercios_archivo" for all using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));
grant select, insert on public."imagenesComercios_archivo" to authenticated;

-- ¿Está abierto el comercio en este momento (hora de Puerto Rico)? Respeta horarios especiales.
create or replace function public.fn_comercio_abierto_ahora(p_id bigint, p_ts timestamptz default now())
returns boolean
language sql
stable
set search_path = public
as $$
  with ahora as (select (p_ts at time zone 'America/Puerto_Rico') as l),
  esp as (
    select e.cerrado, e.apertura, e.cierre
    from comercio_horario_especial e, ahora
    where e.comercio_id = p_id and e.activo and e.fecha = ahora.l::date
    limit 1
  )
  select case
    when exists (select 1 from esp) then coalesce((
      select not e.cerrado and case
        when e.apertura < e.cierre then a.l::time between e.apertura and e.cierre
        when e.apertura > e.cierre then a.l::time >= e.apertura or a.l::time <= e.cierre
        else false end
      from esp e, ahora a), false)
    else exists (
      select 1 from "Horarios" h, ahora a
      where h."idComercio" = p_id
        and h."diaSemana" = extract(dow from a.l)
        and h.cerrado = false
        and case
          when h.apertura < h.cierre then a.l::time between h.apertura and h.cierre
          when h.apertura > h.cierre then a.l::time >= h.apertura or a.l::time <= h.cierre
        end)
  end
$$;
grant execute on function public.fn_comercio_abierto_ahora(bigint, timestamptz) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.buscar_comercios_filtrados(p_texto text, p_municipio text, p_categoria bigint, p_subcategoria bigint, p_activo boolean, p_latitud double precision, p_longitud double precision, p_radio double precision, p_limit integer, p_offset integer, p_abierto_ahora boolean)
 RETURNS TABLE(id bigint, nombre text, municipio text, telefono text, descripcion text, logo text, portada text, latitud double precision, longitud double precision, activo boolean, abierto_ahora boolean, categoria text[], subcategoria text[])
 LANGUAGE plpgsql
AS $function$BEGIN
RETURN QUERY
SELECT
  c.id, c.nombre, c.municipio, c.telefono, c.descripcion, c.logo, c.portada,
  c.latitud::double precision, c.longitud::double precision, c.activo,
  public.fn_comercio_abierto_ahora(c.id) AS abierto_ahora,
  ARRAY_AGG(DISTINCT cat.nombre) AS categoria,
  ARRAY_AGG(DISTINCT sub.nombre) AS subcategoria
FROM "Comercios" c
LEFT JOIN "ComercioCategorias" cc ON cc."idComercio" = c.id
LEFT JOIN "Categorias" cat ON cat.id = cc."idCategoria"
LEFT JOIN "ComercioSubcategorias" cs ON cs."idComercio" = c.id
LEFT JOIN "subCategoria" sub ON sub.id = cs."idSubcategoria"
WHERE
  (p_activo IS NULL OR c.activo = p_activo)
  AND c.latitud IS NOT NULL
  AND c.longitud IS NOT NULL
  AND (
    p_municipio IS NULL
    OR LOWER(unaccent(c.municipio)) = LOWER(unaccent(p_municipio))
    OR ((p_municipio ~ '^[0-9]+$') AND c."idMunicipio" = CAST(p_municipio AS bigint))
  )
  AND (p_categoria IS NULL OR EXISTS (SELECT 1 FROM "ComercioCategorias" cc2 WHERE cc2."idComercio" = c.id AND cc2."idCategoria" = p_categoria))
  AND (p_subcategoria IS NULL OR EXISTS (SELECT 1 FROM "ComercioSubcategorias" cs2 WHERE cs2."idComercio" = c.id AND cs2."idSubcategoria" = p_subcategoria))
  AND (
    p_texto IS NULL
    OR LOWER(unaccent(c.nombre)) LIKE LOWER(unaccent('%' || p_texto || '%'))
    OR LOWER(unaccent(c.descripcion)) LIKE LOWER(unaccent('%' || p_texto || '%'))
  )
  AND (
    p_municipio IS NOT NULL
    OR p_latitud IS NULL OR p_longitud IS NULL
    OR (
      6371 * ACOS(
        COS(RADIANS(p_latitud)) * COS(RADIANS(c.latitud::double precision)) *
        COS(RADIANS(c.longitud::double precision) - RADIANS(p_longitud)) +
        SIN(RADIANS(p_latitud)) * SIN(RADIANS(c.latitud::double precision))
      ) <= COALESCE(NULLIF(p_radio, 0), 50)
    )
  )
  AND (p_abierto_ahora IS NULL OR p_abierto_ahora = FALSE OR public.fn_comercio_abierto_ahora(c.id))
GROUP BY c.id, c.nombre, c.municipio, c.telefono, c.descripcion, c.logo, c.portada, c.latitud, c.longitud, c.activo
ORDER BY c.activo DESC, c.id DESC
LIMIT p_limit OFFSET p_offset;
END;$function$;
