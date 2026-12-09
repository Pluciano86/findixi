-- Auditoría de fuentes (dic 2026): las reglas de Google solo dejan guardar el place_id.
-- Se vacían las copias de teléfono, dirección y coordenadas de Google que guardaba el registro
-- de comercios. El teléfono para el código de verificación ahora se busca en vivo.
-- (Operación de servidor autorizada por Peter el 9 dic 2026, igual que fn_reclamo_servidor.)
do $$
begin
  -- Igual que cuando lo hace el servidor de Findixi (service role)
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('app.findixi_ownership_route', 'S05', true);
  perform set_config('app.findixi_allow_protected_change', 'on', true);
  update public."Comercios"
  set telefono_referencia_google = null,
      direccion_google = null,
      latitud_google = null,
      longitud_google = null
  where telefono_referencia_google is not null
     or direccion_google is not null
     or latitud_google is not null
     or longitud_google is not null;
end $$;
