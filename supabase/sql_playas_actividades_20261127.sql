-- Findixi · Actividades de cada playa para los filtros del listado (27 nov 2026)
-- Se derivan de las fichas verificadas (ideal_para, servicios) y de nadar/surfear/snorkeling.
-- Valores: nadar, surf, snorkel, kayak, paddle, ninos, tranquila, caminar, atardecer, acampar.

-- Copia de seguridad de los datos que se usan para calcularlas
create table if not exists playas_respaldo_actividades_20261127 as
  select id, nadar, surfear, snorkeling, ideal_para, servicios from playas;

alter table playas add column if not exists actividades text[] not null default '{}';

update playas set actividades = array_remove(array[
  case when nadar then 'nadar' end,
  case when surfear or lower(coalesce(ideal_para,'')) ~ 'surf|bodyboard|skim' then 'surf' end,
  case when snorkeling or lower(coalesce(ideal_para,'')) ~ 'snorkel|buceo' then 'snorkel' end,
  case when lower(coalesce(ideal_para,'') || ' ' || coalesce(servicios,'')) ~ 'kayak' then 'kayak' end,
  case when lower(coalesce(ideal_para,'') || ' ' || coalesce(servicios,'')) ~ 'paddle' then 'paddle' end,
  case when lower(coalesce(ideal_para,'')) ~ 'nenes|familia' then 'ninos' end,
  case when lower(coalesce(ideal_para,'')) ~ 'tranquil|relaj|soledad' then 'tranquila' end,
  case when lower(coalesce(ideal_para,'')) ~ 'camin|pasear|sender' then 'caminar' end,
  case when lower(coalesce(ideal_para,'')) ~ 'atardecer' then 'atardecer' end,
  case when lower(coalesce(ideal_para,'') || ' ' || coalesce(servicios,'')) ~ 'acampar' then 'acampar' end
], null)
where activo is true;

-- Conteo por actividad
select a as actividad, count(*) as playas
from playas, unnest(actividades) a
where activo is true
group by a order by 2 desc;
