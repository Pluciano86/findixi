-- Una importación vieja copió el mismo negocio local en muchos pueblos (mismo nombre, mismas coordenadas,
-- distinto municipio). Se deja uno por grupo: el activo si lo hay, si no el que su pueblo coincide con el
-- municipio más cercano a sus coordenadas, si no el más viejo. Los demás se archivan (no se borran).
-- Nunca toca comercios activos. Aplicado 2026-12-09 (criterio de Claude, autorizado por Peter): 1,401 archivados en 747 grupos.
with c as (
  select id, nombre, municipio, activo, lower(trim(nombre)) n, round(latitud::numeric,4) la, round(longitud::numeric,4) lo, latitud, longitud
  from "Comercios" where coalesce(estado_listing,'') <> 'archivado' and latitud is not null and longitud is not null
), g as (
  select n, la, lo from c group by n, la, lo having count(*) > 1
), cand as (
  select c.*, (select m.nombre from "Municipios" m where m.latitud is not null
               order by (m.latitud-c.latitud)^2 + ((m.longitud-c.longitud)*0.95)^2 limit 1) as muni_cerca
  from c join g using (n, la, lo)
), rank as (
  select cand.*, row_number() over (partition by n, la, lo order by activo desc, (lower(municipio) = lower(muni_cerca)) desc, id) as rk from cand
)
update "Comercios" x set estado_listing = 'archivado'
from rank r where r.id = x.id and r.rk > 1 and x.activo = false;
