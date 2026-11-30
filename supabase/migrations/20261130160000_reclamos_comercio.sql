-- Reclamo de negocios: código al teléfono de Google + Registro de Comerciante en 14 días.

-- 1) Historial de reclamos (nunca se borra; solo cambia de estado)
create table if not exists public.reclamos_comercio (
  id bigint generated always as identity primary key,
  "idComercio" bigint not null references public."Comercios"(id),
  user_id uuid not null references auth.users(id),
  metodo text not null check (metodo in ('telefono_sms','telefono_llamada','documento')),
  estado text not null default 'provisional'
    check (estado in ('provisional','en_revision','pendiente_revision','aprobado','rechazado','vencido','cancelado')),
  telefono_verificado text,
  registro_path text,
  identificacion_path text,
  documentos_subidos_en timestamptz,
  vence_en timestamptz,
  nota text,
  nota_revision text,
  revisado_por uuid,
  revisado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un solo dueño activo por negocio
create unique index if not exists reclamos_comercio_activo_uq
  on public.reclamos_comercio ("idComercio")
  where estado in ('provisional','en_revision','aprobado');
create index if not exists reclamos_comercio_user_idx on public.reclamos_comercio (user_id);
create index if not exists reclamos_comercio_estado_idx on public.reclamos_comercio (estado);

alter table public.reclamos_comercio enable row level security;
drop policy if exists reclamos_comercio_read on public.reclamos_comercio;
create policy reclamos_comercio_read on public.reclamos_comercio
  for select to authenticated
  using (user_id = auth.uid() or public.fn_is_app_admin(auth.uid()));
-- Escribir solo desde el servidor (Netlify function con service role).

-- 2) Carpeta PRIVADA para Registro de Comerciante e identificación (sin acceso público)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-comercio', 'documentos-comercio', false, 10485760,
        array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false;

-- 3) Candado: nadie (que no sea admin) puede darse un plan, la propiedad ni la verificación.
--    Mientras el acceso es provisional, tampoco nombre, teléfono ni dirección.
create or replace function public.fn_comercios_proteger_campos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Servidor (service role / SQL) y administradores pueden todo
  if auth.uid() is null or public.fn_is_app_admin(auth.uid()) then
    return new;
  end if;

  -- Un usuario que crea un negocio nuevo: empieza apagado, plan gratis y sin verificar
  if tg_op = 'INSERT' then
    new.owner_user_id := auth.uid();
    new.activo := false;
    new.plan_id := null;
    new.plan_nivel := 0;
    new.plan_nombre := null;
    new.plan_status := null;
    new.permite_perfil := false;
    new.permite_menu := false;
    new.permite_especiales := false;
    new.permite_ordenes := false;
    new.aparece_en_cercanos := false;
    new.habilitado_por_admin := false;
    new.propietario_verificado := false;
    new.telefono_verificado := false;
    new.telefono_publico_verificado := false;
    new.verificado_en := null;
    new.estado_propiedad := 'reclamacion_pendiente';
    if new.estado_verificacion not in ('none','otp_pendiente','manual_pendiente','sms_pendiente') then
      new.estado_verificacion := 'manual_pendiente';
    end if;
    return new;
  end if;

  new.owner_user_id := old.owner_user_id;
  new.estado_propiedad := old.estado_propiedad;
  new.estado_verificacion := old.estado_verificacion;
  new.metodo_verificacion := old.metodo_verificacion;
  new.verificado_en := old.verificado_en;
  new.propietario_verificado := old.propietario_verificado;
  new.telefono_verificado := old.telefono_verificado;
  new.telefono_publico_verificado := old.telefono_publico_verificado;
  new.bloqueo_datos_criticos := old.bloqueo_datos_criticos;
  new.plan_id := old.plan_id;
  new.plan_nivel := old.plan_nivel;
  new.plan_nombre := old.plan_nombre;
  new.plan_status := old.plan_status;
  new.permite_perfil := old.permite_perfil;
  new.permite_menu := old.permite_menu;
  new.permite_especiales := old.permite_especiales;
  new.permite_ordenes := old.permite_ordenes;
  new.aparece_en_cercanos := old.aparece_en_cercanos;
  new.habilitado_por_admin := old.habilitado_por_admin;
  new.google_place_id := old.google_place_id;
  new.telefono_referencia_google := old.telefono_referencia_google;

  if exists (
    select 1 from public.reclamos_comercio r
    where r."idComercio" = old.id and r.estado in ('provisional','en_revision')
  ) and (
    new.nombre is distinct from old.nombre
    or new.telefono is distinct from old.telefono
    or new.direccion is distinct from old.direccion
  ) then
    raise exception 'Mientras tu acceso es provisional, el nombre, teléfono y dirección los cambia Findixi. Escríbenos y lo hacemos.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_comercios_proteger_campos on public."Comercios";
create trigger trg_comercios_proteger_campos
  before insert or update on public."Comercios"
  for each row execute function public.fn_comercios_proteger_campos();

-- 4) Precios provisionales de los planes
update public.planes set precio = 65 where nivel = 1;
update public.planes set precio = 95 where nivel = 2;
update public.planes set precio = 155 where nivel = 3;
