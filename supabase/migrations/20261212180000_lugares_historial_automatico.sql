-- 12 dic 2026 (aprobado por Peter). Ya aplicado en producción con el conector de Supabase.
-- Historial automático de cambios en LugaresTuristicos (igual que playas_cambios_log).
alter table public.lugares_cambios_log add column if not exists hecho_por text;
create index if not exists lugares_cambios_log_lugar_idx on public.lugares_cambios_log (lugar_id, creado desc);

create or replace function public.fn_log_cambios_lugares() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  campos text[] := array['nombre','descripcion','horario','precioEntrada','telefono','web','direccion','gratis','activo',
                         'abiertoSiempre','cerradoTemporalmente','horario_semanal','estado_operativo','certeza_estado',
                         'certeza_horario','certeza_admision','fe_mensaje_admision','fe_mensaje_horario','fe_mensaje_estado',
                         'imagen','visible_publico'];
  c text; antes text; despues text;
  quien text := coalesce(nullif(current_setting('app.hecho_por', true), ''), current_user);
  fuente text := nullif(current_setting('app.fuente', true), '');
begin
  foreach c in array campos loop
    execute format('select ($1).%I::text, ($2).%I::text', c, c) into antes, despues using old, new;
    if antes is distinct from despues then
      insert into public.lugares_cambios_log (lugar_id, campo, valor_anterior, valor_nuevo, fuente, hecho_por)
      values (new.id, c, antes, despues, fuente, quien);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.fn_log_cambios_lugares() from public, anon, authenticated;

drop trigger if exists trg_log_cambios_lugares on public."LugaresTuristicos";
create trigger trg_log_cambios_lugares after update on public."LugaresTuristicos"
for each row execute function public.fn_log_cambios_lugares();
