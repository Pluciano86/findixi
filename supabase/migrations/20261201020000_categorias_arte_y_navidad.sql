-- Nuevas categorías de eventos: Arte / Exposiciones y Experiencia Navideña (de temporada).
with nuevas(nombre, icono) as (
  values ('Arte / Exposiciones', 'fa-palette'), ('Experiencia Navideña', 'fa-holly-berry')
),
faltantes as (
  select n.* from nuevas n left join public."categoriaEventos" c on lower(c.nombre) = lower(n.nombre) where c.id is null
),
base as (select coalesce(max(id), 0) as max_id from public."categoriaEventos")
insert into public."categoriaEventos" (id, nombre, icono)
select base.max_id + row_number() over (order by f.nombre), f.nombre, f.icono from faltantes f cross join base;

-- Los 4 eventos de Visit Ponce que ya se publicaron con otra categoría
update public.eventos set categoria = (select id from public."categoriaEventos" where nombre = 'Arte / Exposiciones')
 where id in (694, 696); -- mural Luis Raúl, clase de pintura en Arte 52
update public.eventos set categoria = (select id from public."categoriaEventos" where nombre = 'Experiencia Navideña')
 where id in (692, 693, 695); -- Fiestón Ponceño 2026, Mercadito Navideño de la Atocha, Visita de los Reyes de Juana Díaz

select id, nombre, icono from public."categoriaEventos" order by id;
