-- Repetidos: un comercio se puede ARCHIVAR (no se borra). Archivado = no sale en los listados.
alter table public."Comercios" drop constraint if exists comercios_estado_listing_chk;
alter table public."Comercios" add constraint comercios_estado_listing_chk check (estado_listing = any (array['borrador', 'publicado', 'archivado']));

create or replace function public.buscar_comercios_filtrados(p_texto text, p_municipio text, p_categoria bigint, p_subcategoria bigint, p_activo boolean, p_latitud double precision, p_longitud double precision, p_radio double precision, p_limit integer, p_offset integer, p_abierto_ahora boolean)
 returns table(id bigint, nombre text, municipio text, telefono text, descripcion text, logo text, portada text, latitud double precision, longitud double precision, activo boolean, abierto_ahora boolean, categoria text[], subcategoria text[], espacio_id bigint, dentro_de text)
 language plpgsql
as $function$BEGIN
RETURN QUERY
WITH base AS (
  SELECT c.*
  FROM "Comercios" c
  WHERE (p_activo IS NULL OR c.activo = p_activo)
    AND c.estado_listing IS DISTINCT FROM 'archivado'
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

-- Repetidos del piloto de Ponce (importados el 8 dic): se archivan, queda uno de cada uno
update public."Comercios" set estado_listing = 'archivado', bandera_posible_duplicado = true
where id in (7789, 7793, 7833, 7803, 7869, 7977, 7968) and activo = false and owner_user_id is null;
-- Hard Rock Cafe: es restaurante con barra, no coffee shop
update public."Comercios" set categoria = 'Restaurantes' where id = 7788;
delete from public."ComercioCategorias" where "idComercio" = 7788 and "idCategoria" = 4;
insert into public."ComercioCategorias" ("idComercio", "idCategoria")
select 7788, c from unnest(array[1, 11]) c
where not exists (select 1 from public."ComercioCategorias" x where x."idComercio" = 7788 and x."idCategoria" = c);
