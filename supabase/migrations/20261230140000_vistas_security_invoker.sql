-- 30 dic 2026 (aprobado por Peter). Ya aplicado en producción con el conector de Supabase.
-- Las 5 vistas corrían con permisos de su dueño (saltándose el RLS). Ningún código las usa.
alter view public.vw_comercios_publicos set (security_invoker = true);
alter view public.vw_comercios_cercanos set (security_invoker = true);
alter view public.v_comercios_estado_efectivo set (security_invoker = true);
alter view public.tmp_propuesta_subcats set (security_invoker = true);
alter view public.vw_experience_enabled_playa_activity_eligibility set (security_invoker = true);
revoke all on public.v_comercios_estado_efectivo from anon, authenticated;
revoke all on public.tmp_propuesta_subcats from anon, authenticated;
