-- Decisiones de Peter 2026-12-09:
-- 1) Parque de las Ciencias (lo opera Toroverde, cobra entrada) pasa a Comercios en Pa' Divertirse.
-- 2) Se unen lugares repetidos: queda uno; al otro se le pasan foto/descripción que falten y se desactiva.
do $$
declare l record; nuevo bigint; sub bigint;
begin
  select * into l from "LugaresTuristicos" where id = 17201;
  select id into nuevo from "Comercios" where nombre ilike '%parque de las ciencias%' and coalesce(estado_listing,'') <> 'archivado' order by activo desc, id limit 1;
  if nuevo is null then
    insert into "Comercios" (nombre, telefono, direccion, "idMunicipio", municipio, latitud, longitud, "idArea", area, descripcion, webpage, facebook, instagram, categoria, "subCategorias", portada, activo)
    values ('Parque de las Ciencias by Toroverde', l.telefono, l.direccion, l."idMunicipio", l.municipio, l.latitud, l.longitud, l."idArea", l.area,
      coalesce(nullif(l.descripcion,''), 'Parque de ciencias con planetario, pabellones interactivos, santuario de animales y atracciones para toda la familia, operado por Toroverde.'),
      l.web, l.facebook, l.instagram, 'Pa'' Divertirse', 'Para niños', case when l.tiene_foto_real then l.imagen end, false)
    returning id into nuevo;
  end if;
  insert into "ComercioCategorias" ("idComercio","idCategoria") values (nuevo, 19) on conflict do nothing;
  select id into sub from "subCategoria" where nombre = 'Para niños' and "idCategoria" = 19;
  if sub is not null then insert into "ComercioSubcategorias" ("idComercio","idSubcategoria") values (nuevo, sub) on conflict do nothing; end if;
  update "LugaresTuristicos" set activo = false, visible_publico = false,
    notas_editoriales = concat_ws(E'\n', notas_editoriales, 'Movido a Comercios #' || nuevo || ' (2026-12-09, decisión de Peter: lo opera Toroverde)')
  where id in (17201, 11618);
end $$;

-- Unir repetidos: (se queda, se va)
with pares(queda, va) as (values (17356, 11983), (11960, 12189)),
completa as (
  update "LugaresTuristicos" q set
    descripcion = coalesce(nullif(q.descripcion,''), v.descripcion),
    imagen = case when coalesce(q.tiene_foto_real,false) then q.imagen when coalesce(v.tiene_foto_real,false) then v.imagen else q.imagen end,
    tiene_foto_real = coalesce(q.tiene_foto_real,false) or coalesce(v.tiene_foto_real,false),
    telefono = coalesce(q.telefono, v.telefono), web = coalesce(q.web, v.web)
  from pares p join "LugaresTuristicos" v on v.id = p.va
  where q.id = p.queda
  returning q.id
)
update "LugaresTuristicos" v set activo = false, visible_publico = false,
  notas_editoriales = concat_ws(E'\n', v.notas_editoriales, 'Unido con el lugar #' || p.queda || ' (repetido, 2026-12-09)')
from pares p where v.id = p.va and (select count(*) from completa) >= 0;

select id, nombre, activo, left(notas_editoriales, 80) from "LugaresTuristicos" where id in (17201, 11618, 17356, 11983, 11960, 12189) order by id;
