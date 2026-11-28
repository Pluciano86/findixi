-- Findixi · Traducción de la ficha completa y reportes de sargazo / aguas vivas (27 nov 2026)

-- 1) Traducciones: además de descripción y acceso, los campos de la ficha.
--    fuente_hash guarda una huella del texto en español; si la ficha cambia, se vuelve a traducir.
alter table playas_traducciones
  add column if not exists ideal_para text,
  add column if not exists tipo_agua text,
  add column if not exists costo text,
  add column if not exists mejor_momento text,
  add column if not exists servicios text,
  add column if not exists consejo_local text,
  add column if not exists advertencias text,
  add column if not exists fuente_hash text;

-- 2) Reportes de la gente: sargazo y aguas vivas. Anónimos (sin cuenta).
--    Solo el servidor (Netlify, con la llave de servicio) lee y escribe: RLS activo sin políticas públicas.
--    "huella" es un código anónimo (hash) para evitar reportes repetidos; no guarda la IP.
create table if not exists playas_reportes (
  id bigserial primary key,
  idplaya integer not null references playas(id) on delete cascade,
  tipo text not null check (tipo in ('sargazo', 'aguas_vivas')),
  huella text not null,
  creado_en timestamptz not null default now()
);
create index if not exists playas_reportes_playa_fecha on playas_reportes (idplaya, creado_en desc);
create index if not exists playas_reportes_huella on playas_reportes (huella, idplaya, tipo, creado_en desc);
alter table playas_reportes enable row level security;

select 'listo' as estado,
  (select count(*) from information_schema.columns where table_name='playas_traducciones' and column_name in ('ideal_para','fuente_hash')) as columnas_nuevas,
  to_regclass('public.playas_reportes')::text as tabla_reportes;
