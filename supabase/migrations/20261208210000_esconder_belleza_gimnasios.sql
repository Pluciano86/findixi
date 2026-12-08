-- Findixi se enfoca en salir (comer, jangueo, pa' divertirse, shopping). Belleza y gimnasios dejan de salir.
-- Nada se borra: las categorías se desactivan y los BORRADORES que solo eran de esas categorías se archivan.
-- Lo publicado o con dueño se queda como está (por ejemplo ZG Studio).
update public."Comercios" c set estado_listing = 'archivado'
where c.activo = false and c.owner_user_id is null and c.estado_listing is distinct from 'archivado'
  and exists (select 1 from public."ComercioCategorias" cc where cc."idComercio" = c.id and cc."idCategoria" in (12, 13, 14, 15, 16))
  and not exists (select 1 from public."ComercioCategorias" cc where cc."idComercio" = c.id and cc."idCategoria" not in (12, 13, 14, 15, 16));
update public."Categorias" set activa = false where id in (12, 13, 14, 15, 16);
select (select count(*) from public."Comercios" where estado_listing = 'archivado') as archivados_total,
       (select string_agg(nombre || ':' || activa, ', ') from public."Categorias" where id in (12,13,14,15,16)) as categorias;
