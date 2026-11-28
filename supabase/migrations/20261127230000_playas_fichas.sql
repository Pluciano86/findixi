-- Findixi · campos nuevos para las fichas de playas (27 nov 2026)
-- Solo añade columnas; no cambia ni borra nada de lo que ya existe.
alter table public.playas add column if not exists ideal_para      text;  -- "Familias, nenes, snorkel"
alter table public.playas add column if not exists tipo_agua       text;  -- "Llana", "Oleaje", "Rocosa"
alter table public.playas add column if not exists servicios       text;  -- baños, salvavidas, kioscos…
alter table public.playas add column if not exists costo           text;  -- entrada, estacionamiento, lancha
alter table public.playas add column if not exists mejor_momento   text;
alter table public.playas add column if not exists consejo_local   text;
alter table public.playas add column if not exists advertencias    text;  -- "Ojo": resaca, sin sombra…
alter table public.playas add column if not exists fuentes         text;
alter table public.playas add column if not exists verificado_en   date;
