# Lote 3 (2026-12-09): descripciones de conocimiento general (sin horario ni precio) para lugares importantes
# que no tenían, esconder fichas que no son lugares, y aviso "confirma antes de ir" en los no verificados.
D = {
 11598: "Museo de arte del Recinto Universitario de Mayagüez de la UPR, con exhibiciones de arte puertorriqueño y obras de su colección.",
 11603: "Museo dedicado a la vida y la obra del educador y pensador mayagüezano Eugenio María de Hostos.",
 11595: "Casa de Federico Degetau, el primer comisionado residente de Puerto Rico en Washington (1900), convertida en museo.",
 11689: "Museo de ciencias interactivo con exhibiciones sobre el clima, la energía y la naturaleza de Puerto Rico, pensado para niños y familias.",
 11690: "Museo de Arte y Diseño de Miramar, dedicado al diseño, la moda y las artes en un edificio histórico de Miramar, en San Juan.",
 11713: "Cueva dentro del Bosque Estatal de Guajataca a la que se llega por un sendero; tiene estalactitas y estalagmitas. Lleva linterna y zapatos cerrados.",
 11725: "Cueva con petroglifos taínos en Las Piedras, rodeada de un parque pasivo municipal.",
 11738: "Parque histórico en Loíza con la cueva donde se encontraron algunos de los restos humanos más antiguos de Puerto Rico.",
 11821: "Formación de roca blanca tallada por el río en Utuado, con pozas para refrescarse. Es peligrosa cuando llueve o sube el río.",
 11875: "Bosque húmedo del carso norteño entre Arecibo y Barceloneta, con senderos para caminar y correr bicicleta de montaña.",
 11887: "Bosque costero del sur administrado por el DRNA, con manglares, salitrales y bosque seco.",
 11936: "Ruinas de un faro de la época española en la costa sur de Vieques, cerca de Esperanza.",
 11945: "Reserva natural en Fajardo con bosque, manglares, lagunas, playas y el faro de Fajardo. Se visita con recorridos guiados de Para la Naturaleza.",
 11952: "Reserva de la Biosfera y uno de los bosques secos costeros mejor conservados del Caribe, con senderos hacia la costa y mucha observación de aves.",
 11975: "Humedal con árboles de palo de pollo (Pterocarpus) de raíces enormes, dentro de la Reserva Natural de Humacao, con paseo tablado.",
 12063: "Bosque estatal del carso norteño, con mogotes, senderos y el aviario donde se trabaja la recuperación de la cotorra puertorriqueña.",
 12066: "Bosque del carso en Vega Alta, con mogotes, senderos y un mariposario municipal.",
 12092: "Bosque estatal de la Cordillera Central donde está el Monte Guilarte, uno de los picos más altos de la isla.",
 12102: "Bosque del carso norteño en Isabela con decenas de kilómetros de veredas, torre de observación y la Cueva del Viento.",
 12104: "Reserva natural con una laguna costera y manglares, buena para ver aves, cerca de los restaurantes de mariscos de Joyuda.",
 12112: "Humedal protegido de la costa norte con bosque de pterocarpus y aves acuáticas.",
 12114: "Reserva marina con arrecifes de coral frente a Rincón: famosa por el surf de Tres Palmas en invierno y por el snorkel en verano.",
 12125: "Bosque urbano de San Juan con veredas para caminar, entre Cupey y Caimito.",
 12138: "Bosque costero del suroeste con manglares, salinas y lagunas, en zonas de Cabo Rojo y Lajas.",
 12146: "Reserva Nacional de Investigación Estuarina de Bahía de Jobos, con manglares, cayos y centro de visitantes.",
 12147: "El manglar más grande de Puerto Rico, entre Loíza y Carolina, con la Laguna de Piñones y el paseo tablado de Piñones.",
 12150: "Reserva natural con la Laguna Tortuguero, la laguna natural de agua dulce más grande de Puerto Rico.",
 12151: "Reserva en Río Grande con el estuario del río Espíritu Santo y sus manglares; buena para kayak.",
 12156: "El humedal más grande de Puerto Rico, entre Arecibo y Barceloneta, refugio de muchas aves.",
 12169: "Cueva costera de Cabo Rojo que la leyenda asocia al pirata Roberto Cofresí.",
 12185: "Humedal urbano de Cataño junto a la bahía de San Juan, refugio de aves.",
 12216: "Refugio que protege cayos y costas de Culebra, zona de anidaje de aves marinas y tortugas.",
 12218: "Reserva marina de Culebra con arrecifes y tortugas, muy buena para snorkel.",
 12220: "Cayos e islas frente a Fajardo, como Icacos y Palomino, con arrecifes; se llega en catamarán o bote.",
 12232: "Bosque estatal entre Sabana Grande y Yauco, sobre suelos de serpentina, con ríos y charcas.",
 12239: "Reserva estuarina de la Laguna del Condado, en San Juan, donde a menudo se ven manatíes; se puede hacer kayak y paddleboard.",
 12328: "Ruinas de un antiguo fortín junto a la playa Puerto Hermina, en Quebradillas.",
 12421: "Refugio nacional de vida silvestre con una laguna de agua dulce, importante para las aves migratorias.",
 14135: "Laguna de agua dulce en Lajas, parte de un refugio nacional de vida silvestre importante para las aves.",
 12634: "Faro activo de Punta Borinquen en Aguadilla; cerca están las ruinas del faro original.",
 12109: "Ruinas del primer faro de Punta Borinquen, en Aguadilla, destruido por el terremoto de 1918.",
 12660: "Ruinas de una antigua central azucarera con su chimenea, muy buscadas para fotos.",
 12892: "Faro de la época española en un cayo frente a la costa de Ponce; se ve desde La Guancha.",
 13309: "Mariposario municipal dentro del Bosque Estatal de Vega, en Vega Alta.",
 14172: "Laguna junto a la playa Flamenco, en Culebra.",
 14247: "Laguna costera de la Reserva Natural Punta Cucharas, en Ponce, con aves.",
 15721: "Paseo tablado y ciclovía de varias millas entre el mar, el manglar y los kioscos de Piñones.",
 15728: "Cueva marina junto al mar en Manatí, muy visitada para fotos al atardecer.",
}
OCULTAR = {12885: "parece un negocio de comida, no un lugar", 12991: "es un negocio de comida", 12989: "parece una propiedad de alquiler",
           12888: "es una iglesia, no un lugar turístico", 12437: "no está claro que sea un lugar para visitar"}
q = lambda v: "'" + str(v).replace("'", "''") + "'"
out = []
for i, t in D.items():
    out.append(f'update "LugaresTuristicos" set descripcion = {q(t)}, "ultimaActualizacion" = now(), notas_editoriales = concat_ws(E\'\\n\', notas_editoriales, \'Descripción añadida 2026-12-09 (lote 3, conocimiento general)\') where id = {i} and coalesce(length(trim(descripcion)),0) < 40;')
for i, r in OCULTAR.items():
    out.append(f'update "LugaresTuristicos" set visible_publico = false, notas_editoriales = concat_ws(E\'\\n\', notas_editoriales, {q("Escondido 2026-12-09: " + r)}) where id = {i};')
out.append('update "LugaresTuristicos" set fe_mensaje_estado = \'Información no verificada en Findixi: confirma horario y acceso antes de ir.\' where activo and visible_publico and coalesce(verification_status,\'\') not like \'verificado%\' and coalesce(fe_mensaje_estado,\'\') in (\'\',\'unknown\',\'desconocido\');')
out.append("select (select count(*) from \"LugaresTuristicos\" where notas_editoriales like '%lote 3%') as con_descripcion, (select count(*) from \"LugaresTuristicos\" where notas_editoriales like '%Escondido 2026-12-09%') as escondidos;")
open('lote3.sql','w').write('\n'.join(out)+'\n')
print(len(D), len(OCULTAR))
