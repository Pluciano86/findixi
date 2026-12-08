-- Categoría nueva "Pa' Divertirse" (parques acuáticos, paintball, go-karts, boleras...).
-- Playgrounds pasa a ser un tipo dentro de ella. Nada se borra: Playgrounds queda desactivada.
insert into public."Categorias" (nombre, slug, nombre_es, nombre_en, nombre_zh, nombre_fr, nombre_pt, nombre_de, nombre_it, nombre_ko, nombre_ja,
  imagen, icono, tipo_perfil, orden, activa)
select 'Pa'' Divertirse', 'pa-divertirse', 'Pa'' Divertirse', 'Fun & Activities', '娱乐活动', 'Loisirs', 'Diversão', 'Freizeit & Spaß', 'Divertimento', '즐길 거리', 'アクティビティ',
  (select imagen from public."Categorias" where id = 10), 'fas fa-ticket', 'menu', 4, true
where not exists (select 1 from public."Categorias" where slug = 'pa-divertirse');

-- Tipos
insert into public."subCategoria" (nombre, "idCategoria", activo)
select t, (select id from public."Categorias" where slug = 'pa-divertirse'), true
from unnest(array['Parques acuáticos','Paintball','Go-karts','Boleras','Trampolines','Escape rooms','Mini golf','Arcades',
                  'Aventura','Cines','Para niños']) t
where not exists (select 1 from public."subCategoria" s where s.nombre = t and s."idCategoria" = (select id from public."Categorias" where slug = 'pa-divertirse'));

-- Playgrounds -> Pa' Divertirse (tipo "Para niños")
insert into public."ComercioCategorias" ("idComercio", "idCategoria")
select cc."idComercio", (select id from public."Categorias" where slug = 'pa-divertirse')
from public."ComercioCategorias" cc where cc."idCategoria" = 10
on conflict do nothing;
insert into public."ComercioSubcategorias" ("idComercio", "idSubcategoria")
select cc."idComercio", (select s.id from public."subCategoria" s join public."Categorias" c on c.id = s."idCategoria" where c.slug = 'pa-divertirse' and s.nombre = 'Para niños')
from public."ComercioCategorias" cc where cc."idCategoria" = 10
on conflict do nothing;
update public."Comercios" set categoria = 'Pa'' Divertirse' where categoria = 'Playgrounds';
update public."subCategoria" set "idCategoria" = (select id from public."Categorias" where slug = 'pa-divertirse') where "idCategoria" = 10;
delete from public."ComercioCategorias" where "idCategoria" = 10;
update public."Categorias" set activa = false where id = 10;

select id, nombre, (select count(*) from public."ComercioCategorias" where "idCategoria" = c.id) as comercios from public."Categorias" c where slug = 'pa-divertirse';
