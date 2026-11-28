-- Findixi · correcciones por vigilancia de noticias (27 nov 2026)
begin;
update public.playas set
  descripcion = 'Cayo de mangles con playitas de arena y agua cristalina frente a Guánica. Está cerrado oficialmente desde los terremotos de 2020: el muelle se dañó, el cayo perdió terreno y no hay facilidades. Hay quien se acerca en kayak o bote privado, pero no hay aviso oficial de reapertura.',
  acceso = 'Oficialmente cerrado. Solo se puede ver o acercarse en kayak o bote privado; confirmar con el DRNA (Bosque Estatal de Guánica) antes de ir.',
  servicios = 'Ninguno',
  costo = 'No aplica (cerrado)',
  mejor_momento = NULL,
  consejo_local = 'Si quieres agua llanita para nenes en la zona, ve a Caña Gorda o La Jungla.',
  advertencias = 'Cerrado al público desde 2020. Desconfía de ofertas de "lancha a Gilligan''s" y confirma con el DRNA.',
  ideal_para = 'Ver desde kayak',
  nadar = false, snorkeling = false,
  fuentes = 'puertorico.com (2026, estado de Gilligan''s); puertoricodaytrips; Vámonos Tours; Primera Hora (2021)',
  verificado_en = date '2026-11-27'
where id = 341;
update public.playas set
  acceso = 'Solo en bote privado o charter. Las instalaciones del DRNA en la isla están cerradas desde los terremotos de 2020 y el muelle de La Guancha fue removido: confirmar desde dónde salen hoy los botes.',
  servicios = 'Ninguno: las instalaciones del DRNA están cerradas desde 2020',
  advertencias = 'Sin servicios, sin sombra y sin estación de vigilantes en la isla. El tablado accesible hacia Pelícano está en malas condiciones.',
  fuentes = 'El Nuevo Día (marzo y octubre 2026, Caja de Muertos); Metro PR (nov 2026); Wikipedia (Ponce beaches)',
  verificado_en = date '2026-11-27'
where id in (8, 9);
update public.playas set
  descripcion = 'El balneario de la familia ponceña, ahora rehabilitado como "Costa 220": arena blanca de coral y conchas, canchas de arena, salvavidas y alquiler de kayaks, paddleboards, sillas y sombrillas. El viejo parque acuático sigue abandonado.',
  servicios = 'Salvavidas, canchas de arena, alquiler de kayaks, paddleboards, sillas y sombrillas, estacionamiento',
  consejo_local = 'Ideal para beach tennis y para un primer día de paddleboard con el mar tranquilo.',
  advertencias = 'El área del viejo parque acuático está abandonada: no entres ahí.',
  fuentes = 'puertorico.com (2026, cita a Periódico La Perla, 9 oct 2026); Wikipedia (El Tuque)',
  verificado_en = date '2026-11-27'
where id = 12;
update public.playas set
  servicios = 'Salvavidas, área de baño con soga, baños, vestidores y duchas, gazebos, mesas de picnic, cancha de baloncesto, alquiler de sillas, vendedores de comida',
  costo = 'Puede haber un cargo de entrada o estacionamiento (unos $4)',
  advertencias = 'Cerrado lunes y martes; abre de miércoles a domingo (verificar horario).',
  fuentes = 'DRNA (reapertura 2026, vía Radio Isla); Discover Puerto Rico; puertoricodaytrips (ago 2026)',
  verificado_en = date '2026-11-27'
where id = 338;
commit;
select id, nombre, left(acceso, 60) from public.playas where id in (8,9,12,338,341) order by id;
