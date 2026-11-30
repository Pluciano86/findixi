-- Eventos desde Instagram: cuentas que Findixi vigila y los eventos que la AI
-- encontró en sus posts. Nada sale al público hasta que un admin lo aprueba.
-- Nunca se borra: las cuentas se pausan y los sugeridos se descartan.

create table if not exists public.fuentes_eventos (
  id bigserial primary key,
  plataforma text not null default 'instagram' check (plataforma in ('instagram')),
  usuario text not null,
  nombre text,
  municipio_id bigint,
  activo boolean not null default true,
  ultima_revision timestamptz,
  ultimo_error text,
  total_posts integer,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  unique (plataforma, usuario)
);

create table if not exists public.eventos_sugeridos (
  id bigserial primary key,
  fuente_id bigint references public.fuentes_eventos(id),
  post_id text not null unique,
  permalink text,
  post_fecha timestamptz,
  caption text,
  imagen text,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','publicado','descartado','no_evento','pasado')),
  datos jsonb not null default '{}'::jsonb,
  faltan text[] not null default '{}',
  confianza text check (confianza in ('alta','media','baja')),
  duplicado_evento_id bigint,
  evento_id bigint,
  revisado_por uuid,
  revisado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists eventos_sugeridos_estado_idx on public.eventos_sugeridos (estado, post_fecha desc);

alter table public.fuentes_eventos enable row level security;
alter table public.eventos_sugeridos enable row level security;

drop policy if exists fuentes_eventos_admin on public.fuentes_eventos;
create policy fuentes_eventos_admin on public.fuentes_eventos for all
  using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));
drop policy if exists eventos_sugeridos_admin on public.eventos_sugeridos;
create policy eventos_sugeridos_admin on public.eventos_sugeridos for all
  using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));

grant select, insert, update on public.fuentes_eventos to authenticated;
grant select, update on public.eventos_sugeridos to authenticated;
grant usage on sequence public.fuentes_eventos_id_seq to authenticated;

-- Primera cuenta: Visit Ponce
insert into public.fuentes_eventos (usuario, nombre, municipio_id)
select 'visitponcepr', 'Visit Ponce', m.id from public."Municipios" m where m.nombre = 'Ponce'
on conflict (plataforma, usuario) do nothing;
