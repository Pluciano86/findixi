-- Findixi · limpieza de playas (27 nov 2026): 49 duplicadas desactivadas + 21 municipios corregidos
create table if not exists public.playas_respaldo_20261127 as
  select * from public.playas where id in (319,367,399,400,402,403,404,408,409,410,411,412,415,420,421,422,423,424,425,431,432,435,439,440,441,442,443,450,454,456,459,460,462,468,469,476,478,479,482,483,487,488,489,491,492,494,495,508,510,515,519,521,523,524,526,528,536,537,539,543,544,545,547,548,550,553,559,568,569,570);

begin;
update public.playas set activo = false where id in (319,399,400,402,403,404,408,411,420,424,431,432,435,439,440,441,442,443,454,459,460,462,468,469,476,482,483,488,492,494,495,508,519,523,524,526,528,536,537,539,543,544,545,547,548,550,553,559,570);

with c(id, muni) as (values
  (367, 'Carolina'),
  (409, 'Cabo Rojo'),
  (410, 'Manatí'),
  (412, 'Culebra'),
  (415, 'Isabela'),
  (421, 'Naguabo'),
  (422, 'Naguabo'),
  (423, 'Cabo Rojo'),
  (425, 'Yabucoa'),
  (450, 'Guánica'),
  (456, 'Luquillo'),
  (478, 'Culebra'),
  (479, 'Yabucoa'),
  (487, 'Fajardo'),
  (489, 'Salinas'),
  (491, 'Guánica'),
  (510, 'Luquillo'),
  (515, 'Luquillo'),
  (521, 'Río Grande'),
  (568, 'Santa Isabel'),
  (569, 'Naguabo'))
update public.playas p
   set municipio = c.muni,
       "idMunicipio" = m.id,
       costa = coalesce((select q.costa from public.playas q
                          where q.municipio = c.muni and q.id <> p.id and q.costa is not null limit 1), p.costa)
  from c join public."Municipios" m on m.nombre = c.muni
 where p.id = c.id;
commit;

select count(*) filter (where activo = false) as desactivadas,
       count(*) filter (where id in (367,409,410,412,415,421,422,423,425,450,456,478,479,487,489,491,510,515,521,568,569)) as revisadas
  from public.playas where id in (319,367,399,400,402,403,404,408,409,410,411,412,415,420,421,422,423,424,425,431,432,435,439,440,441,442,443,450,454,456,459,460,462,468,469,476,478,479,482,483,487,488,489,491,492,494,495,508,510,515,519,521,523,524,526,528,536,537,539,543,544,545,547,548,550,553,559,568,569,570);

-- DESHACER:
-- update public.playas p set activo=r.activo, municipio=r.municipio, "idMunicipio"=r."idMunicipio", costa=r.costa
--   from public.playas_respaldo_20261127 r where p.id = r.id;
