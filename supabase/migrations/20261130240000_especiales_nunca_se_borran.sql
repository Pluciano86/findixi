-- Especiales: nunca se borran.
--  * "Todas las semanas" (permanente): sale cada semana en su día.
--  * Los demás tienen una fecha: salen ese día y después se archivan (activo = false), no se borran.
--    El dueño los vuelve a usar con un toque desde "Tus especiales".
alter table public."especialesDia" add column if not exists fecha date;
alter table public."especialesDia" add column if not exists archivado_en timestamptz;

-- Los que ya existen y no son de todas las semanas: les toca la próxima vez que llega su día (o hoy)
update public."especialesDia" e
   set fecha = (now() at time zone 'America/Puerto_Rico')::date
             + (((e.diasemana - extract(dow from (now() at time zone 'America/Puerto_Rico'))::int) + 7) % 7)
 where coalesce(e.permanente, false) = false and e.activo = true and e.fecha is null and e.diasemana between 0 and 6;

-- Archiva los que ya pasaron (lo corre el servidor todos los días a las 5:00 AM)
create or replace function public.fn_especiales_archivar()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare n integer;
begin
  update public."especialesDia"
     set activo = false, archivado_en = now()
   where coalesce(permanente, false) = false
     and activo = true
     and fecha is not null
     and fecha < (now() at time zone 'America/Puerto_Rico')::date;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.fn_especiales_archivar() from public, anon, authenticated;
grant execute on function public.fn_especiales_archivar() to service_role;

select public.fn_especiales_archivar() as archivados_ahora;

-- Verificación
select count(*) filter (where permanente) as todas_las_semanas,
       count(*) filter (where not coalesce(permanente,false) and activo) as con_fecha_activos,
       count(*) filter (where not activo) as archivados
from public."especialesDia";
