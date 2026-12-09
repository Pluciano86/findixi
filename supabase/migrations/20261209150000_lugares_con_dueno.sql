-- Lugares con dueño (decididos por Peter en la hoja "Lugares con dueño", 2026-12-09):
-- los privados pasan a Comercios (por reclamar) en Pa' Divertirse; el resto de la hoja se archiva.
-- Nada se borra: el lugar queda inactivo, con una nota de adónde fue.

-- Tipos nuevos en Pa' Divertirse
insert into public."subCategoria" (nombre, "idCategoria", activo)
select t, 19, true from unnest(array['Haciendas y fincas', 'Tours']) t
where not exists (select 1 from public."subCategoria" s where s.nombre = t and s."idCategoria" = 19);

do $$
declare
  r record;
  l record;
  nuevo bigint;
  idsub bigint;
begin
  for r in select * from (values
    -- id_lugar, categoría, tipo, comercio que ya existe (null = crear)
    (12310, 19, 'Aventura', 1194), (11752, 19, 'Aventura', null), (12034, 19, 'Aventura', 20250),
    (13923, 19, 'Aventura', null), (12256, 19, 'Aventura', 741), (14376, 19, 'Aventura', null),
    (12441, 19, 'Aventura', null), (17512, 19, 'Aventura', null), (13288, 19, 'Aventura', null),
    (17521, 19, 'Aventura', null), (17211, 19, null, null),
    (17224, 19, 'Tours', null), (11781, 19, 'Tours', null),
    (12042, 19, 'Parques acuáticos', null), (17550, 19, 'Parques acuáticos', 544), (12213, 19, 'Parques acuáticos', null),
    (12386, 19, 'Para niños', null), (12388, 19, 'Para niños', null),
    (17287, 19, 'Haciendas y fincas', 14184), (17288, 19, 'Haciendas y fincas', null), (17289, 19, 'Haciendas y fincas', 6542),
    (17290, 19, 'Haciendas y fincas', null), (17386, 19, 'Haciendas y fincas', null), (17557, 19, 'Haciendas y fincas', null),
    (17589, 19, 'Haciendas y fincas', null), (17528, 19, 'Haciendas y fincas', null), (17529, 19, 'Haciendas y fincas', null),
    (17530, 19, 'Haciendas y fincas', null), (14001, 19, 'Haciendas y fincas', null), (11963, 19, 'Haciendas y fincas', null),
    (12463, 1, null, 5811)
  ) v(id_lugar, cat, tipo, existente)
  loop
    select * into l from public."LugaresTuristicos" where id = r.id_lugar;
    if not found or l.notas_editoriales like '%Movido a Comercios%' then continue; end if;

    -- Surf 'N Fun puede estar ya como comercio con otro nombre
    if r.existente is null and r.id_lugar = 12042 then
      select id into r.existente from public."Comercios" where nombre ilike '%surf%fun%' and coalesce(estado_listing, '') <> 'archivado' order by activo desc, id limit 1;
    end if;

    nuevo := r.existente;
    if nuevo is null then
      insert into public."Comercios" (nombre, telefono, direccion, "idMunicipio", municipio, latitud, longitud, "idArea", area,
        descripcion, webpage, facebook, instagram, categoria, "subCategorias", portada, activo)
      values (l.nombre, l.telefono, l.direccion, l."idMunicipio", l.municipio, l.latitud, l.longitud, l."idArea", l.area,
        l.descripcion, l.web, l.facebook, l.instagram,
        case r.cat when 19 then 'Pa'' Divertirse' else 'Restaurantes' end, r.tipo,
        case when l.tiene_foto_real then l.imagen end, false)
      returning id into nuevo;
    end if;

    insert into public."ComercioCategorias" ("idComercio", "idCategoria") values (nuevo, r.cat) on conflict do nothing;
    if r.tipo is not null then
      select id into idsub from public."subCategoria" where nombre = r.tipo and "idCategoria" = r.cat;
      if idsub is not null then
        insert into public."ComercioSubcategorias" ("idComercio", "idSubcategoria") values (nuevo, idsub) on conflict do nothing;
      end if;
    end if;

    update public."LugaresTuristicos"
      set activo = false, visible_publico = false,
          notas_editoriales = concat_ws(E'\n', notas_editoriales, 'Movido a Comercios #' || nuevo || ' (2026-12-09, decisión de Peter)')
      where id = r.id_lugar;
  end loop;
end $$;

-- Archivados (repetidos, fuera de Puerto Rico, veterinario, tienda de mascotas, cerrados)
update public."LugaresTuristicos"
  set activo = false, visible_publico = false,
      notas_editoriales = concat_ws(E'\n', notas_editoriales, 'Archivado 2026-12-09 (hoja Lugares con dueño, decisión de Peter)')
  where id in (11655, 11656, 12143, 17536, 12442, 12443, 12444, 16477, 12462, 12396, 12399, 14118, 12401, 12415, 11946)
    and coalesce(notas_editoriales, '') not like '%Archivado 2026-12-09%';

select
  (select count(*) from public."LugaresTuristicos" where notas_editoriales like '%Movido a Comercios%') as movidos,
  (select count(*) from public."LugaresTuristicos" where notas_editoriales like '%Archivado 2026-12-09%') as archivados,
  (select count(*) from public."ComercioCategorias" where "idCategoria" = 19) as en_pa_divertirse;
