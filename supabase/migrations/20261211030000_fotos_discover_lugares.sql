-- Fotos de Discover Puerto Rico para 54 lugares (licencia limitada de Discover PR), aprobadas por Peter el 2026-12-10.
-- Fotos en el sitio: /img/lugares/discover/<id>-<n>.webp (1280 px) y /img/lugares/discover/t/<id>-<n>.webp (480 px).
-- Todo queda con fuente = 'Discover Puerto Rico'. No se borra nada: la galería vieja queda sin portada y la imagen anterior en el respaldo.

begin;

drop table if exists _fl2;
create temp table _fl2 as
select c.id::bigint, 'https://test.findixi.com/img/lugares/discover/'||c.id||'-'||n||'.webp' as url, n = 1 as portada, n as orden
from (values (12031,10),(14180,8),(17200,8),(12338,10),(11588,5),(17423,2),(12249,4),(11722,10),(11821,5),(12119,4),(11706,4),(12194,3),(11965,4),(15728,5),(11770,5),(12102,8),(12343,10),(11718,7),(16095,2),(12655,6),(11649,5),(11603,7),(11668,4),(11584,3),(11785,3),(11715,2),(11605,2),(11725,10),(12011,4),(11777,5),(12496,4),(11844,10),(12484,9),(14159,10),(17584,7),(11665,8),(11621,10),(11616,3),(12669,10),(17548,1),(17356,3),(17552,3),(17283,8),(11835,10),(11566,10),(17236,5),(11627,4),(12339,10),(17543,10),(17578,5),(12357,6),(14110,9),(17555,4),(13707,10)) c(id, total), generate_series(1, c.total) n;

insert into public.respaldo_imagenes_discover (tipo, id, imagen, imagen_fuente, imagen_credito)
select 'lugar', l.id, l.imagen, l.imagen_fuente, l.imagen_credito from public."LugaresTuristicos" l
where l.id in (select distinct id from _fl2) on conflict do nothing;

update public."imagenesLugares" set portada = false
where "idLugar" in (select distinct id from _fl2) and coalesce(fuente,'') <> 'Discover Puerto Rico';

insert into public."imagenesLugares" ("idLugar", imagen, portada, fuente)
select f.id, f.url, f.portada, 'Discover Puerto Rico' from _fl2 f
where not exists (select 1 from public."imagenesLugares" i where i.imagen = f.url)
order by f.id, f.orden;

update public."LugaresTuristicos" l set imagen = f.url, imagen_fuente = 'Discover Puerto Rico', imagen_credito = 'Foto: Discover Puerto Rico'
from _fl2 f where f.id = l.id and f.portada;

commit;

select (select count(*) from public."imagenesLugares" where fuente = 'Discover Puerto Rico') fotos_lugares,
  (select count(*) from public."LugaresTuristicos" where imagen_fuente = 'Discover Puerto Rico') lugares_con_portada;
