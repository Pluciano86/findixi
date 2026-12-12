-- 12 dic 2026 (aprobado por Peter). Ya aplicado en producción con el conector de Supabase.

-- 1) Proyecciones: solo las usa la función de Netlify con llave de servidor
alter table public.projections enable row level security;
alter table public.projection_settings enable row level security;
alter table public.projection_months enable row level security;
revoke all on public.projections, public.projection_settings, public.projection_months from anon, authenticated;

-- 2) Tablas sin uso y respaldos vacíos: movidas a un esquema privado (no se ve por la API)
create schema if not exists archivo;
revoke all on schema archivo from public, anon, authenticated;
alter table public."Subcategorias_Limpias" enable row level security;
alter table public.subcategoria_i18n_staging enable row level security;
alter table public.subcategoria_i18n_staging_v2 enable row level security;
alter table public.eventos_update_descripcion enable row level security;
alter table public._bak_eventofechas_20260512 enable row level security;
alter table public."Subcategorias_Limpias" set schema archivo;
alter table public.subcategoria_i18n_staging set schema archivo;
alter table public.subcategoria_i18n_staging_v2 set schema archivo;
alter table public.eventos_update_descripcion set schema archivo;
alter table public._bak_eventofechas_20260512 set schema archivo;
alter table public._bak_evento_fechas_20260512 set schema archivo;
alter table public._bak_eventos_20260512 set schema archivo;
alter table public._bak_eventos_boleterias_20260512 set schema archivo;
alter table public._bak_eventos_municipios_20260512 set schema archivo;
alter table public."_bak_favoritosLugares_20260515_r2" set schema archivo;
alter table public."_bak_horariosLugares_20260515_r2" set schema archivo;
alter table public."_bak_imagenesLugares_20260515_r2" set schema archivo;
revoke all on all tables in schema archivo from anon, authenticated;

-- 3) Historial de cambios de playas (lo llena un trigger; quién y fuente vía set_config)
create table if not exists public.playas_cambios_log (
  id bigserial primary key,
  playa_id integer not null,
  campo text not null,
  valor_antes text,
  valor_despues text,
  fuente text,
  fecha timestamptz not null default now(),
  hecho_por text
);
create index if not exists playas_cambios_log_playa_idx on public.playas_cambios_log (playa_id, fecha desc);
alter table public.playas_cambios_log enable row level security;
revoke all on public.playas_cambios_log from anon, authenticated;

create or replace function public.fn_log_cambios_playas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  campos text[] := array['nombre','municipio','descripcion','acceso','estacionamiento','servicios','costo',
                         'advertencias','ideal_para','tipo_agua','mejor_momento','consejo_local','activo','imagen'];
  c text; antes text; despues text;
  quien text := coalesce(nullif(current_setting('app.hecho_por', true), ''), current_user);
  fuente text := nullif(current_setting('app.fuente', true), '');
begin
  foreach c in array campos loop
    execute format('select ($1).%I::text, ($2).%I::text', c, c) into antes, despues using old, new;
    if antes is distinct from despues then
      insert into public.playas_cambios_log (playa_id, campo, valor_antes, valor_despues, fuente, hecho_por)
      values (new.id, c, antes, despues, fuente, quien);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.fn_log_cambios_playas() from public, anon, authenticated;

drop trigger if exists trg_log_cambios_playas on public.playas;
create trigger trg_log_cambios_playas after update on public.playas
for each row execute function public.fn_log_cambios_playas();

-- Nota: public.spatial_ref_sys es de PostGIS y su dueño es supabase_admin; no se le puede
-- poner RLS ni quitarle permisos desde aquí.
