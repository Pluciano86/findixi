-- Datos privados del servidor (ej. el acceso permanente de la página Findixi en Meta).
-- Solo el servidor (service role) puede leerlos: sin políticas ni permisos para nadie más.
create table if not exists public.config_privada (
  clave text primary key,
  valor text not null,
  actualizado timestamptz not null default now()
);
alter table public.config_privada enable row level security;
revoke all on public.config_privada from anon, authenticated;
