-- "Ropa y Accesorios" pasa a llamarse "Shopping" (misma categoría por dentro: id 18), con tipos.
update public."Categorias" set nombre = 'Shopping', nombre_es = 'Shopping', nombre_en = 'Shopping', nombre_fr = 'Shopping', nombre_pt = 'Compras',
  nombre_de = 'Shopping', nombre_it = 'Shopping', nombre_zh = '购物', nombre_ko = '쇼핑', nombre_ja = 'ショッピング', activa = true
where id = 18;
update public."Comercios" set categoria = 'Shopping' where categoria in ('Ropa y Accesorios', 'Ropa & Accesorios');

insert into public."subCategoria" (nombre, "idCategoria", activo)
select t, 18, true from unnest(array['Ropa','Zapatos','Joyería y accesorios','Regalos','Artesanías','Deportes','Playa y surf']) t
where not exists (select 1 from public."subCategoria" s where s.nombre = t and s."idCategoria" = 18);

-- A cada tienda que no tenga tipo se le pone uno según su nombre (Ropa si no se sabe)
with sin_tipo as (
  select c.id, lower(unaccent(c.nombre)) as n from public."Comercios" c
  join public."ComercioCategorias" cc on cc."idComercio" = c.id and cc."idCategoria" = 18
  where c.estado_listing is distinct from 'archivado'
    and not exists (select 1 from public."ComercioSubcategorias" cs join public."subCategoria" s on s.id = cs."idSubcategoria"
                    where cs."idComercio" = c.id and s."idCategoria" = 18)
)
insert into public."ComercioSubcategorias" ("idComercio", "idSubcategoria")
select id, (select s.id from public."subCategoria" s where s."idCategoria" = 18 and s.nombre =
  case when n ~ '(zapat|shoe|sneaker|calzado|tenis)' then 'Zapatos'
       when n ~ '(joyer|jewel|accesori|bisuter|reloj|watch|gold|oro|plata|silver)' then 'Joyería y accesorios'
       when n ~ '(regalo|gift|souvenir|detalles|flores|florister|novedades)' then 'Regalos'
       when n ~ '(artesan|craft|handmade|hecho a mano)' then 'Artesanías'
       when n ~ '(sport|deport|athlet|fitness|golf|tennis|bike|bicicl)' then 'Deportes'
       when n ~ '(surf|beach|playa|swim|bikini|bano)' then 'Playa y surf'
       else 'Ropa' end)
from sin_tipo;

select s.nombre, count(cs.*) from public."subCategoria" s left join public."ComercioSubcategorias" cs on cs."idSubcategoria" = s.id
where s."idCategoria" = 18 group by s.nombre order by 2 desc;
