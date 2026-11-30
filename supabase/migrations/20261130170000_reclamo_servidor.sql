-- El reclamo de negocios cambia dueño/verificación SOLO por esta función.
-- La usa únicamente el servidor (service role). Pasa por los candados existentes (I02 / S05).
create or replace function public.fn_reclamo_servidor(
  p_comercio bigint,
  p_cambios jsonb default '{}'::jsonb,
  p_dar_acceso uuid default null,
  p_quitar_acceso uuid default null,
  p_si_owner uuid default null,
  p_si_sin_owner boolean default false,
  p_si_estado text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer := 0;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor de Findixi' using errcode = '42501';
  end if;
  perform set_config('app.findixi_ownership_route', 'S05', true);
  perform set_config('app.findixi_allow_protected_change', 'on', true);

  if p_cambios <> '{}'::jsonb then
    update public."Comercios" c set
      owner_user_id = case when p_cambios ? 'owner_user_id' then (p_cambios->>'owner_user_id')::uuid else c.owner_user_id end,
      estado_propiedad = case when p_cambios ? 'estado_propiedad' then p_cambios->>'estado_propiedad' else c.estado_propiedad end,
      estado_verificacion = case when p_cambios ? 'estado_verificacion' then p_cambios->>'estado_verificacion' else c.estado_verificacion end,
      metodo_verificacion = case when p_cambios ? 'metodo_verificacion' then p_cambios->>'metodo_verificacion' else c.metodo_verificacion end,
      verificado_en = case when p_cambios ? 'verificado_en' then (p_cambios->>'verificado_en')::timestamptz else c.verificado_en end,
      telefono_verificado = case when p_cambios ? 'telefono_verificado' then (p_cambios->>'telefono_verificado')::boolean else c.telefono_verificado end,
      propietario_verificado = case when p_cambios ? 'propietario_verificado' then (p_cambios->>'propietario_verificado')::boolean else c.propietario_verificado end,
      bloqueo_datos_criticos = case when p_cambios ? 'bloqueo_datos_criticos' then (p_cambios->>'bloqueo_datos_criticos')::boolean else c.bloqueo_datos_criticos end,
      google_place_id = case when p_cambios ? 'google_place_id' then p_cambios->>'google_place_id' else c.google_place_id end,
      telefono_referencia_google = case when p_cambios ? 'telefono_referencia_google' then p_cambios->>'telefono_referencia_google' else c.telefono_referencia_google end,
      google_matched_at = case when p_cambios ? 'google_matched_at' then (p_cambios->>'google_matched_at')::timestamptz else c.google_matched_at end
    where c.id = p_comercio
      and (p_si_owner is null or c.owner_user_id = p_si_owner)
      and (not p_si_sin_owner or c.owner_user_id is null)
      and (p_si_estado is null or c.estado_propiedad = p_si_estado);
    get diagnostics n = row_count;
  end if;

  if p_quitar_acceso is not null then
    delete from public."UsuarioComercios" where "idUsuario" = p_quitar_acceso and "idComercio" = p_comercio;
  end if;
  if p_dar_acceso is not null then
    insert into public."UsuarioComercios" ("idUsuario", "idComercio", rol)
    select p_dar_acceso, p_comercio, 'comercio_admin'
    where not exists (select 1 from public."UsuarioComercios" where "idUsuario" = p_dar_acceso and "idComercio" = p_comercio);
  end if;
  return n > 0 or p_cambios = '{}'::jsonb;
end;
$$;

revoke all on function public.fn_reclamo_servidor(bigint, jsonb, uuid, uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.fn_reclamo_servidor(bigint, jsonb, uuid, uuid, uuid, boolean, text) to service_role;
