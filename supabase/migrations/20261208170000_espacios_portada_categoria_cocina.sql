-- Espacios dentro de un negocio (una barra o terraza con su propio nombre, como Baywatch dentro de Bahías),
-- portada distinta según la categoría, y horario de la cocina.
-- Nada se borra: los espacios se desactivan con activo = false.

-- 1) Espacios
create table if not exists public.comercio_espacios (
  id bigserial primary key,
  "idComercio" bigint not null references public."Comercios"(id),
  nombre text not null check (length(trim(nombre)) > 0),
  descripcion text,
  logo text,
  portada text,
  "idCategoria" bigint references public."Categorias"(id),
  subcategorias bigint[] not null default '{}',
  horario_propio boolean not null default false,
  menu text not null default 'mismo' check (menu in ('mismo', 'propio', 'ninguno')),
  orden int not null default 0,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists comercio_espacios_comercio on public.comercio_espacios ("idComercio") where activo;
create index if not exists comercio_espacios_categoria on public.comercio_espacios ("idCategoria") where activo;

-- 2) Horario de la cocina y de cada espacio (misma forma que "Horarios")
create table if not exists public.horarios_extra (
  id bigserial primary key,
  "idComercio" bigint not null references public."Comercios"(id),
  espacio_id bigint references public.comercio_espacios(id),
  tipo text not null check (tipo in ('cocina', 'espacio')),
  "diaSemana" int not null check ("diaSemana" between 0 and 6),
  apertura time,
  cierre time,
  cerrado boolean not null default false,
  constraint horarios_extra_horas_chk check (cerrado or (apertura is not null and cierre is not null)),
  constraint horarios_extra_espacio_chk check ((tipo = 'espacio') = (espacio_id is not null))
);
create unique index if not exists horarios_extra_unico
  on public.horarios_extra ("idComercio", coalesce(espacio_id, 0), tipo, "diaSemana");

-- 3) Portada por categoría (mismo nombre y logo, otra foto en esa categoría)
create table if not exists public.comercio_portada_categoria (
  "idComercio" bigint not null references public."Comercios"(id),
  "idCategoria" bigint not null references public."Categorias"(id),
  imagen text not null,
  actualizado timestamptz not null default now(),
  primary key ("idComercio", "idCategoria")
);

-- 4) Menú propio de un espacio: sus secciones llevan espacio_id
alter table public.menus add column if not exists espacio_id bigint references public.comercio_espacios(id);
create index if not exists menus_espacio on public.menus (espacio_id) where espacio_id is not null;

-- Reglas: todos leen; escriben admin, el dueño o quien tenga acceso al negocio
do $$
declare t text;
begin
  foreach t in array array['comercio_espacios', 'horarios_extra', 'comercio_portada_categoria'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select using (true)', t || '_leer', t);
    execute format('drop policy if exists %I on public.%I', t || '_crear', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.fn_puede_editar_comercio("idComercio"))', t || '_crear', t);
    execute format('drop policy if exists %I on public.%I', t || '_cambiar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.fn_puede_editar_comercio("idComercio")) with check (public.fn_puede_editar_comercio("idComercio"))', t || '_cambiar', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update on public.%I to authenticated', t);
  end loop;
  -- El horario se reemplaza completo al guardar (como "Horarios"), así que ese sí se puede borrar
  drop policy if exists horarios_extra_borrar on public.horarios_extra;
  create policy horarios_extra_borrar on public.horarios_extra for delete to authenticated using (public.fn_puede_editar_comercio("idComercio"));
  grant delete on public.horarios_extra to authenticated;
  -- "Usar la portada principal" quita la portada de esa categoría
  drop policy if exists comercio_portada_categoria_borrar on public.comercio_portada_categoria;
  create policy comercio_portada_categoria_borrar on public.comercio_portada_categoria for delete to authenticated using (public.fn_puede_editar_comercio("idComercio"));
  grant delete on public.comercio_portada_categoria to authenticated;
end $$;
grant usage on sequence public.comercio_espacios_id_seq to authenticated;
grant usage on sequence public.horarios_extra_id_seq to authenticated;

-- ¿Está abierto un espacio ahora? Si no tiene horario propio, va con el del negocio.
create or replace function public.fn_espacio_abierto_ahora(p_espacio bigint, p_ts timestamptz default now())
returns boolean
language sql
stable
set search_path = public
as $$
  with e as (select * from comercio_espacios where id = p_espacio),
  ahora as (select (p_ts at time zone 'America/Puerto_Rico') as l)
  select case
    when not (select horario_propio from e) then public.fn_comercio_abierto_ahora((select "idComercio" from e), p_ts)
    else exists (
      select 1 from horarios_extra h, ahora a
      where h.espacio_id = p_espacio and h.tipo = 'espacio'
        and h."diaSemana" = extract(dow from a.l) and not h.cerrado
        and case
          when h.apertura < h.cierre then a.l::time between h.apertura and h.cierre
          when h.apertura > h.cierre then a.l::time >= h.apertura or a.l::time <= h.cierre
        end)
  end
$$;
grant execute on function public.fn_espacio_abierto_ahora(bigint, timestamptz) to anon, authenticated, service_role;

-- Listado: trae también los espacios de la categoría, cada uno como su propia tarjeta,
-- y usa la portada de la categoría cuando el negocio tiene una.
drop function if exists public.buscar_comercios_filtrados(text, text, bigint, bigint, boolean, double precision, double precision, double precision, integer, integer, boolean);
create function public.buscar_comercios_filtrados(p_texto text, p_municipio text, p_categoria bigint, p_subcategoria bigint, p_activo boolean, p_latitud double precision, p_longitud double precision, p_radio double precision, p_limit integer, p_offset integer, p_abierto_ahora boolean)
 returns table(id bigint, nombre text, municipio text, telefono text, descripcion text, logo text, portada text, latitud double precision, longitud double precision, activo boolean, abierto_ahora boolean, categoria text[], subcategoria text[], espacio_id bigint, dentro_de text)
 language plpgsql
as $function$BEGIN
RETURN QUERY
WITH base AS (
  SELECT c.*
  FROM "Comercios" c
  WHERE (p_activo IS NULL OR c.activo = p_activo)
    AND c.latitud IS NOT NULL AND c.longitud IS NOT NULL
    AND (
      p_municipio IS NULL
      OR LOWER(unaccent(c.municipio)) = LOWER(unaccent(p_municipio))
      OR ((p_municipio ~ '^[0-9]+$') AND c."idMunicipio" = CAST(p_municipio AS bigint))
    )
    AND (
      p_municipio IS NOT NULL OR p_latitud IS NULL OR p_longitud IS NULL
      OR (6371 * ACOS(
            COS(RADIANS(p_latitud)) * COS(RADIANS(c.latitud::double precision)) *
            COS(RADIANS(c.longitud::double precision) - RADIANS(p_longitud)) +
            SIN(RADIANS(p_latitud)) * SIN(RADIANS(c.latitud::double precision))
          ) <= COALESCE(NULLIF(p_radio, 0), 50))
    )
),
negocios AS (
  SELECT
    c.id::bigint, c.nombre::text, c.municipio::text, c.telefono::text, c.descripcion::text, c.logo::text,
    COALESCE((SELECT pc.imagen FROM comercio_portada_categoria pc WHERE pc."idComercio" = c.id AND pc."idCategoria" = p_categoria), c.portada)::text AS portada,
    c.latitud::double precision AS latitud, c.longitud::double precision AS longitud, c.activo,
    public.fn_comercio_abierto_ahora(c.id) AS abierto_ahora,
    ARRAY_AGG(DISTINCT cat.nombre)::text[] AS categoria,
    ARRAY_AGG(DISTINCT sub.nombre)::text[] AS subcategoria,
    NULL::bigint AS espacio_id, NULL::text AS dentro_de
  FROM base c
  LEFT JOIN "ComercioCategorias" cc ON cc."idComercio" = c.id
  LEFT JOIN "Categorias" cat ON cat.id = cc."idCategoria"
  LEFT JOIN "ComercioSubcategorias" cs ON cs."idComercio" = c.id
  LEFT JOIN "subCategoria" sub ON sub.id = cs."idSubcategoria"
  WHERE (p_categoria IS NULL OR EXISTS (SELECT 1 FROM "ComercioCategorias" cc2 WHERE cc2."idComercio" = c.id AND cc2."idCategoria" = p_categoria))
    AND (p_subcategoria IS NULL OR EXISTS (SELECT 1 FROM "ComercioSubcategorias" cs2 WHERE cs2."idComercio" = c.id AND cs2."idSubcategoria" = p_subcategoria))
    AND (p_texto IS NULL
      OR LOWER(unaccent(c.nombre)) LIKE LOWER(unaccent('%' || p_texto || '%'))
      OR LOWER(unaccent(c.descripcion)) LIKE LOWER(unaccent('%' || p_texto || '%')))
  GROUP BY c.id, c.nombre, c.municipio, c.telefono, c.descripcion, c.logo, c.portada, c.latitud, c.longitud, c.activo
),
espacios AS (
  SELECT
    c.id::bigint, e.nombre::text, c.municipio::text, c.telefono::text, COALESCE(e.descripcion, c.descripcion)::text AS descripcion,
    COALESCE(e.logo, c.logo)::text AS logo, COALESCE(e.portada, c.portada)::text AS portada,
    c.latitud::double precision, c.longitud::double precision, c.activo,
    public.fn_espacio_abierto_ahora(e.id) AS abierto_ahora,
    ARRAY[cat.nombre]::text[] AS categoria,
    COALESCE((SELECT ARRAY_AGG(s.nombre) FROM "subCategoria" s WHERE s.id = ANY (e.subcategorias)), '{}')::text[] AS subcategoria,
    e.id AS espacio_id, c.nombre::text AS dentro_de
  FROM comercio_espacios e
  JOIN base c ON c.id = e."idComercio"
  LEFT JOIN "Categorias" cat ON cat.id = e."idCategoria"
  WHERE e.activo
    AND (p_categoria IS NULL OR e."idCategoria" = p_categoria)
    AND (p_subcategoria IS NULL OR p_subcategoria = ANY (e.subcategorias))
    AND (p_texto IS NULL
      OR LOWER(unaccent(e.nombre)) LIKE LOWER(unaccent('%' || p_texto || '%'))
      OR LOWER(unaccent(COALESCE(e.descripcion, ''))) LIKE LOWER(unaccent('%' || p_texto || '%')))
)
SELECT t.* FROM (SELECT * FROM negocios UNION ALL SELECT * FROM espacios) t
WHERE (p_abierto_ahora IS NULL OR p_abierto_ahora = FALSE OR t.abierto_ahora)
ORDER BY t.activo DESC, t.id DESC, t.espacio_id NULLS FIRST
LIMIT p_limit OFFSET p_offset;
END;$function$;
grant execute on function public.buscar_comercios_filtrados(text, text, bigint, bigint, boolean, double precision, double precision, double precision, integer, integer, boolean) to anon, authenticated, service_role;
