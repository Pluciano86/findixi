-- Eventos que vienen de Instagram: en la tarjeta sale el logo de Instagram y la @cuenta,
-- en el mismo lugar donde va el logo de la boletería.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.eventos_boleterias'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%source%'
  loop
    execute format('alter table public.eventos_boleterias drop constraint %I', c);
  end loop;
end $$;
alter table public.eventos_boleterias
  add constraint eventos_boleterias_source_check check (source in ('ticketera', 'pietix', 'prticket', 'instagram'));

-- El admin puede poner la fuente Instagram al publicar desde "Eventos por aprobar"
drop policy if exists eventos_boleterias_admin on public.eventos_boleterias;
create policy eventos_boleterias_admin on public.eventos_boleterias for all
  using (fn_is_app_admin(auth.uid())) with check (fn_is_app_admin(auth.uid()));
grant insert, update on public.eventos_boleterias to authenticated;

-- Los que ya se publicaron desde Instagram
insert into public.eventos_boleterias (evento_id, source, source_display, logo_key, url_evento, prioridad)
select s.evento_id, 'instagram', '@' || f.usuario, 'instagram', s.permalink, 200
from public.eventos_sugeridos s
join public.fuentes_eventos f on f.id = s.fuente_id
where s.estado = 'publicado' and s.evento_id is not null and s.permalink is not null
on conflict do nothing;

select count(*) as eventos_con_instagram from public.eventos_boleterias where source = 'instagram';
