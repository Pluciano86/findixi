-- Registro de lo que se aprueba o descarta en el asistente de IA del admin.
create table if not exists public.admin_asistente_log (
  id bigserial primary key,
  usuario uuid default auth.uid(),
  pedido text,
  propuesta jsonb not null,
  estado text not null check (estado in ('aplicada','descartada','error')),
  detalle text,
  creado timestamptz not null default now()
);
alter table public.admin_asistente_log enable row level security;
drop policy if exists admin_asistente_log_admin on public.admin_asistente_log;
create policy admin_asistente_log_admin on public.admin_asistente_log for all using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));
grant select, insert on public.admin_asistente_log to authenticated;
grant usage on sequence public.admin_asistente_log_id_seq to authenticated;
