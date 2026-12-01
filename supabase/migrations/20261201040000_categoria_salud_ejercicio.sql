-- Categoría nueva: Salud / Ejercicio (zumba, yoga, caminatas, clínicas de salud…)
insert into public."categoriaEventos" (id, nombre, icono)
select coalesce(max(id), 0) + 1, 'Salud / Ejercicio', 'fa-heart-pulse' from public."categoriaEventos"
where not exists (select 1 from public."categoriaEventos" where lower(nombre) = lower('Salud / Ejercicio'));

-- El Zumba de San Juan que está por aprobar
update public.eventos_sugeridos
set datos = jsonb_set(datos, '{categoria}', to_jsonb((select id from public."categoriaEventos" where nombre = 'Salud / Ejercicio')))
where id = 16;

select id, nombre from public."categoriaEventos" where nombre = 'Salud / Ejercicio';
