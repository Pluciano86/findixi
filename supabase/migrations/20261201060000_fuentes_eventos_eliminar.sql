-- Cuentas de Instagram que ya no se quieren vigilar: se quitan de la lista (no se borran,
-- así los eventos que ya salieron de ellas siguen sabiendo de dónde vinieron).
alter table public.fuentes_eventos add column if not exists eliminada_en timestamptz;
select 'listo' as resultado;
