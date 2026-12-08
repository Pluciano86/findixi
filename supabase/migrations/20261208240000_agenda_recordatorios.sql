-- Mi agenda: eventos guardados con fecha y aviso, canales de aviso (correo / notificación del celular),
-- registro de avisos enviados y la shopping list de productos de tiendas.

-- 1) Eventos guardados: qué día va y cuándo avisarle
alter table public."favoritosEventos" add column if not exists fecha date;
alter table public."favoritosEventos" add column if not exists aviso text not null default 'manana';
do $$ begin
  alter table public."favoritosEventos" add constraint "favoritosEventos_aviso_chk"
    check (aviso in ('manana', 'dia_antes', '2h', 'ninguno'));
exception when duplicate_object then null; end $$;
create unique index if not exists "favoritosEventos_usuario_evento_uq" on public."favoritosEventos" (idusuario, idevento);

-- Los que ya estaban guardados toman su próxima fecha
update public."favoritosEventos" f set fecha = sub.prox
from (
  select em.event_id as evento_id, min(ef.fecha) as prox
  from public.eventos_municipios em
  join public."eventoFechas" ef on ef.evento_municipio_id = em.id
  where ef.fecha >= (now() at time zone 'America/Puerto_Rico')::date
  group by em.event_id
) sub
where sub.evento_id = f.idevento and f.fecha is null;

-- El usuario puede cambiar fecha y aviso de lo suyo
do $$ begin
  create policy "favoritosEventos_update_propio" on public."favoritosEventos"
    for update using (auth.uid() = idusuario) with check (auth.uid() = idusuario);
exception when duplicate_object then null; end $$;

-- 2) Por dónde avisarle
create table if not exists public.avisos_usuario (
  idusuario uuid primary key references auth.users(id) on delete cascade,
  correo boolean not null default true,
  push boolean not null default false,
  actualizado_en timestamptz not null default now()
);
alter table public.avisos_usuario enable row level security;
do $$ begin
  create policy "avisos_usuario_propio" on public.avisos_usuario
    for all using (auth.uid() = idusuario) with check (auth.uid() = idusuario);
exception when duplicate_object then null; end $$;

-- 3) Suscripciones a notificaciones del celular (Web Push)
create table if not exists public.push_suscripciones (
  id bigint generated always as identity primary key,
  idusuario uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  creado_en timestamptz not null default now()
);
alter table public.push_suscripciones enable row level security;
do $$ begin
  create policy "push_suscripciones_propio" on public.push_suscripciones
    for all using (auth.uid() = idusuario) with check (auth.uid() = idusuario);
exception when duplicate_object then null; end $$;

-- 4) Avisos ya enviados (solo el servidor la usa; sin políticas = nadie más la ve)
create table if not exists public.recordatorios_enviados (
  id bigint generated always as identity primary key,
  idusuario uuid not null,
  idevento bigint not null,
  fecha date not null,
  canal text not null,
  enviado_en timestamptz not null default now(),
  unique (idusuario, idevento, fecha, canal)
);
alter table public.recordatorios_enviados enable row level security;

-- 5) Llaves del servidor para notificaciones (las crea la función; nadie más las ve)
create table if not exists public.config_privada (
  clave text primary key,
  valor text not null,
  creado_en timestamptz not null default now()
);
alter table public.config_privada enable row level security;

-- 6) Shopping list: productos de tiendas que el usuario quiere comprar
create table if not exists public."listaCompras" (
  id bigint generated always as identity primary key,
  idusuario uuid not null references auth.users(id) on delete cascade,
  idcomercio bigint not null,
  idproducto bigint not null,
  nombre text not null,
  precio text,
  imagen text,
  detalle text,
  comprado boolean not null default false,
  creado_en timestamptz not null default now(),
  unique (idusuario, idproducto, detalle)
);
alter table public."listaCompras" enable row level security;
do $$ begin
  create policy "listaCompras_propio" on public."listaCompras"
    for all using (auth.uid() = idusuario) with check (auth.uid() = idusuario);
exception when duplicate_object then null; end $$;
