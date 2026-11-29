-- Subcategorías repetidas: se unen en la original y las copias se apagan (no se borran).
-- Ya aplicado en producción el 2026-11-29. Registro: subcategorias_fusion_log.
alter table public."subCategoria" add column if not exists activo boolean not null default true;
create table if not exists public.subcategorias_fusion_log (id bigserial primary key, relacion_id bigint, comercio_id bigint, sub_origen bigint, sub_destino bigint, accion text, creado timestamptz default now());
alter table public.subcategorias_fusion_log enable row level security;
-- Copias -> original: 144->2 (Criolla), 156->3 (Brunch), 153->7 (Café), 146->14 (Pasta), 192->95 (Tapas), 157->57 (Panadería), 148,158->69 (Repostería)
-- 1) Enlaces comercio-subcategoría repetidos exactos: se quitó la copia (1815 filas).
-- 2) Si el comercio ya tenía la original, se quitó el enlace a la copia (1).
-- 3) El resto se movió a la original (3).
-- 4) update "subCategoria" set activo = false where id in (144,156,153,146,192,157,148,158);
