-- Revisión de logos y fotos con AI: cambiar el estado de una solicitud de logo o foto.
-- Las solicitudes nacen "pendiente" (regla S03) y solo el servidor de Findixi cambia su estado:
--   * la AI, justo después de crearla (aprobada / rechazada, nota 'AI')
--   * un admin en Moderación (aprobar, rechazar, o quitar un logo ya aprobado)
create or replace function public.fn_imagen_transicion(p_id uuid, p_estado text, p_actor uuid, p_nota text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s record;
  rol text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor de Findixi' using errcode = '42501';
  end if;

  select * into s from public.solicitudes_cambio_comercio where id = p_id for update;
  if not found then raise exception 'La solicitud no existe'; end if;
  if s.campo not in ('logo', 'galeria') then raise exception 'Solo para logos y fotos'; end if;

  if p_actor is null then
    -- decisión de la AI: solo sobre una solicitud nueva, sin apelación
    if p_nota is distinct from 'AI' or s.estado <> 'pendiente' or s.motivo is not null
       or p_estado not in ('aprobada', 'rechazada') then
      raise exception 'Decisión de AI inválida';
    end if;
  else
    select lower(trim(coalesce(raw_app_meta_data->>'rol_app', ''))) into rol from auth.users where id = p_actor;
    if coalesce(rol in ('admin','superadmin','app_admin','app_superadmin','owner','app_owner'), false) is not true then
      raise exception 'Requiere administrador' using errcode = '42501';
    end if;
    if not ((s.estado = 'pendiente' and p_estado in ('aprobada', 'rechazada'))
         or (s.estado = 'aprobada' and p_estado = 'cancelada' and s.campo = 'logo')) then
      raise exception 'Cambio de estado inválido';
    end if;
  end if;

  perform set_config('app.findixi_s03_transition', 'on', true);
  update public.solicitudes_cambio_comercio
     set estado = p_estado, revisado_por = p_actor, revisado_en = now(), nota_revision = p_nota
   where id = p_id;
end;
$$;

revoke all on function public.fn_imagen_transicion(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.fn_imagen_transicion(uuid, text, uuid, text) to service_role;

-- Verificación
select proname, proacl::text from pg_proc where proname = 'fn_imagen_transicion';
