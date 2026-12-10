-- Fotos de Discover Puerto Rico para playas y 2 lugares (licencia limitada de Discover PR).
-- Las fotos viven en el sitio: /img/playas/discover/<id>-<n>.webp y /img/lugares/discover/<id>-<n>.webp
-- Todo queda marcado con fuente = 'Discover Puerto Rico' para poder quitarlo de una vez si Discover lo pide.
-- No se borra nada: las fotos anteriores quedan en la galería (sin portada) y en una tabla de respaldo.

begin;

alter table public."imagenesPlayas" add column if not exists fuente text;
alter table public."imagenesLugares" add column if not exists fuente text;

create table if not exists public.respaldo_imagenes_discover (
  tipo text not null, id bigint not null, imagen text, imagen_fuente text, imagen_credito text,
  guardado_en timestamptz not null default now(), primary key (tipo, id)
);
alter table public.respaldo_imagenes_discover enable row level security;
revoke all on public.respaldo_imagenes_discover from anon, authenticated;

drop table if exists _fp; drop table if exists _fl;
create temp table _fp as
select c.id::bigint, 'https://test.findixi.com/img/playas/discover/'||c.id||'-'||n||'.webp' as url, n = 1 as portada, n as orden
from (values (372,2),(579,4),(391,4),(315,6),(302,5),(359,7),(312,2),(334,2),(375,8),(357,4),(307,6),(330,3),(305,4),(376,5),(580,7),(339,4),(322,5),(363,4),(358,2),(393,4),(549,5),(320,3),(487,3),(526,6),(362,2),(510,3),(566,4),(314,2),(528,3),(426,3),(515,3),(456,3),(364,3),(366,2),(507,2),(525,5),(323,4),(365,4),(370,4),(374,10),(303,1),(325,2),(331,7),(435,2),(430,4),(321,4),(422,2),(455,10),(309,8),(327,4),(529,3),(310,10),(313,10),(328,5),(392,2),(514,3),(382,4),(383,9),(555,4),(586,4),(587,3),(588,2),(589,2),(590,2),(591,3),(592,2),(593,7),(594,3),(595,2),(596,4)) c(id, total), generate_series(1, c.total) n;
create temp table _fl as
select c.id::bigint, 'https://test.findixi.com/img/lugares/discover/'||c.id||'-'||n||'.webp' as url, n = 1 as portada, n as orden
from (values (12183,3),(17551,3)) c(id, total), generate_series(1, c.total) n;

-- Respaldo de la imagen que tenía cada ficha
insert into public.respaldo_imagenes_discover (tipo, id, imagen, imagen_fuente, imagen_credito)
select 'playa', p.id, p.imagen, p.imagen_fuente, p.imagen_credito from public.playas p
where p.id in (select distinct id from _fp) on conflict do nothing;
insert into public.respaldo_imagenes_discover (tipo, id, imagen, imagen_fuente, imagen_credito)
select 'lugar', l.id, l.imagen, l.imagen_fuente, l.imagen_credito from public."LugaresTuristicos" l
where l.id in (select distinct id from _fl) on conflict do nothing;

-- Playas: la galería vieja deja de ser portada; entran las de Discover en orden
update public."imagenesPlayas" set portada = false
where "idPlaya" in (select distinct id from _fp) and coalesce(fuente,'') <> 'Discover Puerto Rico';
insert into public."imagenesPlayas" ("idPlaya", imagen, portada, fuente)
select f.id, f.url, f.portada, 'Discover Puerto Rico' from _fp f
where not exists (select 1 from public."imagenesPlayas" i where i.imagen = f.url)
order by f.id, f.orden;
update public.playas p set imagen = f.url, imagen_fuente = 'Discover Puerto Rico', imagen_credito = 'Foto: Discover Puerto Rico'
from _fp f where f.id = p.id and f.portada;

-- Lugares
update public."imagenesLugares" set portada = false
where "idLugar" in (select distinct id from _fl) and coalesce(fuente,'') <> 'Discover Puerto Rico';
insert into public."imagenesLugares" ("idLugar", imagen, portada, fuente)
select f.id, f.url, f.portada, 'Discover Puerto Rico' from _fl f
where not exists (select 1 from public."imagenesLugares" i where i.imagen = f.url)
order by f.id, f.orden;
update public."LugaresTuristicos" l set imagen = f.url, imagen_fuente = 'Discover Puerto Rico', imagen_credito = 'Foto: Discover Puerto Rico'
from _fl f where f.id = l.id and f.portada;

commit;

select (select count(*) from public."imagenesPlayas" where fuente = 'Discover Puerto Rico') fotos_playas,
  (select count(*) from public."imagenesLugares" where fuente = 'Discover Puerto Rico') fotos_lugares,
  (select count(*) from public.playas where imagen_fuente = 'Discover Puerto Rico') playas_con_portada,
  (select count(*) from public."LugaresTuristicos" where imagen_fuente = 'Discover Puerto Rico') lugares_con_portada;
