-- Findixi · segunda ronda de fotos (Openverse: Wikimedia + Flickr), 27 nov 2026
with f(id, img, credito, fuente) as (values
  (315, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Buy%C3%A9%2C_Cabo_Rojo.jpg?width=1280', 'Foto: Jerjes Medina Albino · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=31023884'),
  (317, 'https://commons.wikimedia.org/wiki/Special:FilePath/Balneario_Pico_de_Piedra%2C_Aguada%2C_Puerto_Rico_%282%29.jpg?width=1280', 'Foto: Yarfpr · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=190549196'),
  (323, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Ostiones2%2C_Cabo_Rojo.jpg?width=1280', 'Foto: Jerjes Medina Albino · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=31023909'),
  (353, 'https://commons.wikimedia.org/wiki/Special:FilePath/Isla_Ratones_%28vista_desde_el_Hotel_Ponce_Holiday_Inn%29%2C_Ponce%2C_PR_%28DSC05629%29.jpg?width=1280', 'Foto: Tito Caraballo · CC BY-SA 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=19768157'),
  (342, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Jaboncillo%2C_Gu%C3%A1nica_Puerto_Rico.jpg?width=1280', 'Foto: Caballero1967 · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=72625227'),
  (383, 'https://commons.wikimedia.org/wiki/Special:FilePath/Culebra_-_Playa_de_Tamarindo.jpg?width=1280', 'Foto: thejas · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=15473270'),
  (466, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Los_Tubos%2C_Manat%C3%AD%2C_Puerto_Rico.jpg?width=1280', 'Foto: Yarfpr · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=83321655'),
  (485, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Guardarraya%2C_Patillas%2C_Puerto_Rico.jpg?width=1280', 'Foto: Yarfpr · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=92515102'),
  (515, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_La_Pared_en_Luquillo%2C_Puerto_Rico.jpg?width=1280', 'Foto: The Eloquent Peasant · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=93572889'),
  (527, 'https://commons.wikimedia.org/wiki/Special:FilePath/San_Juan%2C_Condado_beach%2C_Puerto_Rico_%28cropped%29.jpg?width=1280', 'Foto: Tomas Fano · CC BY-SA 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=175891482'),
  (555, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_La_Chiva_Vieques_Puerto_Rico_2021-08-05_12-11-26_1.jpg?width=1280', 'Foto: G. Edward Johnson · CC BY 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/w/index.php?curid=110061572'),
  (302, 'https://live.staticflickr.com/2620/3682912686_ef3547edb5_b.jpg', 'Foto: kx0101 · CC BY-SA 2.0 · Flickr', 'https://www.flickr.com/photos/23944599@N02/3682912686'),
  (474, 'https://live.staticflickr.com/49/250711474_5a8d703863_b.jpg', 'Foto: yasmapaz & ace_heart · CC BY-SA 2.0 · Flickr', 'https://www.flickr.com/photos/59666714@N00/250711474'))
update public.playas p set imagen = f.img, imagen_credito = f.credito, imagen_fuente = f.fuente
  from f where p.id = f.id and p.imagen is null;

select count(*) filter (where imagen is not null) as con_foto, count(*) filter (where activo is distinct from false) as activas from public.playas;
