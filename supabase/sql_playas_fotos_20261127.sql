-- Findixi · fotos de playas desde Wikimedia Commons (27 nov 2026)
-- Las fotos actuales vienen de Google y no se pueden usar legalmente.
-- 1) Respaldo de TODAS las playas (imagen incluida)
create table if not exists public.playas_respaldo_fotos_20261127 as select * from public.playas;

alter table public.playas add column if not exists imagen_credito text;
alter table public.playas add column if not exists imagen_fuente text;

begin;
-- 2) Quitar las fotos de Google
update public.playas set imagen = null, imagen_credito = null, imagen_fuente = null;

-- 3) Poner las 36 fotos verificadas de Wikimedia Commons (licencia libre, con crédito)
with f(id, img, credito, fuente) as (values
  (9, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Blanca%2C_Isla_Caja_de_Muertos%2C_Barrio_Playa%2C_Ponce%2C_PR_%28DSC00492%29.jpg?width=1280', 'Foto: Tito Caraballo · CC BY-SA 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Blanca%2C_Isla_Caja_de_Muertos%2C_Barrio_Playa%2C_Ponce%2C_PR_%28DSC00492%29.jpg'),
  (320, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Combate_-_panoramio.jpg?width=1280', 'Foto: Les & Omy · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Combate_-_panoramio.jpg'),
  (321, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Sucia%2C_Cabo_Rojo%2C_PR_-_panoramio_%281%29.jpg?width=1280', 'Foto: Edgar Torres · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Sucia%2C_Cabo_Rojo%2C_PR_-_panoramio_%281%29.jpg'),
  (322, 'https://commons.wikimedia.org/wiki/Special:FilePath/Sunset_in_Boqueron_-_panoramio.jpg?width=1280', 'Foto: Les & Omy · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sunset_in_Boqueron_-_panoramio.jpg'),
  (336, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Manglillo_-_panoramio_%282%29.jpg?width=1280', 'Foto: ElFamosoRafo · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Manglillo_-_panoramio_%282%29.jpg'),
  (338, 'https://commons.wikimedia.org/wiki/Special:FilePath/Ca%C3%B1a_Gorda_view_from_Mitchell_by_the_Sea_-_panoramio.jpg?width=1280', 'Foto: Les & Omy · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Ca%C3%B1a_Gorda_view_from_Mitchell_by_the_Sea_-_panoramio.jpg'),
  (341, 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Aurora_-_panoramio.jpg?width=1280', 'Foto: Les & Omy · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Cayo_Aurora_-_panoramio.jpg'),
  (450, 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Aurora_-_panoramio.jpg?width=1280', 'Foto: Les & Omy · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Cayo_Aurora_-_panoramio.jpg'),
  (348, 'https://commons.wikimedia.org/wiki/Special:FilePath/Guancha_%28296373596%29.jpg?width=1280', 'Foto: yasmapaz & ace_heart · CC BY-SA 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Guancha_%28296373596%29.jpg'),
  (357, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_La_Poza_del_Obispo_-_Arecibo%2C_Puerto_Rico_-_panoramio.jpg?width=1280', 'Foto: Norma Arbelo Irizarry · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_La_Poza_del_Obispo_-_Arecibo%2C_Puerto_Rico_-_panoramio.jpg'),
  (359, 'https://commons.wikimedia.org/wiki/Special:FilePath/Entrada_a_Cueva_del_Indio%2C_Arecibo%2C_Puerto_Rico.jpg?width=1280', 'Foto: Felix Lopez · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Entrada_a_Cueva_del_Indio%2C_Arecibo%2C_Puerto_Rico.jpg'),
  (369, 'https://commons.wikimedia.org/wiki/Special:FilePath/Atardecer_en_el_Pe%C3%B1on_de_los_Amadores_-_Camuy%2C_Puerto_Rico_-_panoramio.jpg?width=1280', 'Foto: Norma Arbelo Irizarry · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Atardecer_en_el_Pe%C3%B1on_de_los_Amadores_-_Camuy%2C_Puerto_Rico_-_panoramio.jpg'),
  (372, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_de_Isla_Verde.jpg?width=1280', 'Foto: Thank You (23 Millions+) views · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_de_Isla_Verde.jpg'),
  (373, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_de_Isla_Verde.jpg?width=1280', 'Foto: Thank You (23 Millions+) views · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_de_Isla_Verde.jpg'),
  (374, 'https://commons.wikimedia.org/wiki/Special:FilePath/Pi%C3%B1ones_-_panoramio.jpg?width=1280', 'Foto: Edgar Torres · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Pi%C3%B1ones_-_panoramio.jpg'),
  (379, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Los_Machos_%28Ceiba%29_20260501_120844.jpg?width=1280', 'Foto: Josefito123 · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Los_Machos_%28Ceiba%29_20260501_120844.jpg'),
  (382, 'https://commons.wikimedia.org/wiki/Special:FilePath/Flamenco_beach.jpg?width=1280', 'Foto: Bea2017 · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Flamenco_beach.jpg'),
  (389, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Bre%C3%B1as_en_Barrio_Sabana%2C_Vega_Alta%2C_Puerto_Rico.jpg?width=1280', 'Foto: R9 Studios FL · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Bre%C3%B1as_en_Barrio_Sabana%2C_Vega_Alta%2C_Puerto_Rico.jpg'),
  (393, 'https://commons.wikimedia.org/wiki/Special:FilePath/Color%C3%A1_Beach%2C_Fajardo%2C_Puerto_Rico_%28SEV-10-01-10_20%29.jpg?width=1280', 'Foto: Luis Villanueva-Cubero · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Color%C3%A1_Beach%2C_Fajardo%2C_Puerto_Rico_%28SEV-10-01-10_20%29.jpg'),
  (395, 'https://commons.wikimedia.org/wiki/Special:FilePath/Isle_of_Icacos_II.jpg?width=1280', 'Foto: Jeff Gunn · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Isle_of_Icacos_II.jpg'),
  (396, 'https://commons.wikimedia.org/wiki/Special:FilePath/Aerial_view_of_Palomino_Island.JPG?width=1280', 'Foto: Kyle Hawton · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Aerial_view_of_Palomino_Island.JPG'),
  (406, 'https://commons.wikimedia.org/wiki/Special:FilePath/Palmar_en_la_Playa_Sardinera_-_Hatillo%2C_Puerto_Rico_-_panoramio.jpg?width=1280', 'Foto: Norma Arbelo Irizarry · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Palmar_en_la_Playa_Sardinera_-_Hatillo%2C_Puerto_Rico_-_panoramio.jpg'),
  (410, 'https://commons.wikimedia.org/wiki/Special:FilePath/View_from_Las_golondrinas_cave%2C_Manati%2C_PR_-_panoramio.jpg?width=1280', 'Foto: Edgar Torres · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:View_from_Las_golondrinas_cave%2C_Manati%2C_PR_-_panoramio.jpg'),
  (455, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Baciatalega_20260502_113209.jpg?width=1280', 'Foto: Josefito123 · CC BY-SA 4.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Baciatalega_20260502_113209.jpg'),
  (463, 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Mar_Chiquita_-_Manati%2C_Puerto_Rico_-_panoramio.jpg?width=1280', 'Foto: Norma Arbelo Irizarry · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Playa_Mar_Chiquita_-_Manati%2C_Puerto_Rico_-_panoramio.jpg'),
  (465, 'https://commons.wikimedia.org/wiki/Special:FilePath/La_Esperanza_beach%2C_Manati_PR_-_panoramio.jpg?width=1280', 'Foto: Edgar Torres · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:La_Esperanza_beach%2C_Manati_PR_-_panoramio.jpg'),
  (487, 'https://commons.wikimedia.org/wiki/Special:FilePath/El_Convento_Beach.JPG?width=1280', 'Foto: Coalición Pro CEN · CC BY-SA 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:El_Convento_Beach.JPG'),
  (497, 'https://commons.wikimedia.org/wiki/Special:FilePath/Sunset_at_Maria%27s_Beach_in_Rinc%C3%B3n%2C_Puerto_Rico.jpg?width=1280', 'Foto: M S · CC BY-SA 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sunset_at_Maria%27s_Beach_in_Rinc%C3%B3n%2C_Puerto_Rico.jpg'),
  (500, 'https://commons.wikimedia.org/wiki/Special:FilePath/Tres_Palmas_Marine_Reserve_in_Rinc%C3%B3n%2C_Puerto_Rico.jpg?width=1280', 'Foto: USGS · Dominio público · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Tres_Palmas_Marine_Reserve_in_Rinc%C3%B3n%2C_Puerto_Rico.jpg'),
  (525, 'https://commons.wikimedia.org/wiki/Special:FilePath/Western_Ocean_Park%2C_Santurce%2C_Puerto_Rico.jpg?width=1280', 'Foto: Breezy Baldwin · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Western_Ocean_Park%2C_Santurce%2C_Puerto_Rico.jpg'),
  (531, 'https://commons.wikimedia.org/wiki/Special:FilePath/Puerta_de_Tierra%2C_San_Juan%2C_Puerto_Rico_-_panoramio_%2811%29.jpg?width=1280', 'Foto: Андрей Бобровский · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Puerta_de_Tierra%2C_San_Juan%2C_Puerto_Rico_-_panoramio_%2811%29.jpg'),
  (541, 'https://commons.wikimedia.org/wiki/Special:FilePath/View_from_Palo_Seco%2C_Toa_Baja%2C_Puerto_Rico.jpg?width=1280', 'Foto: Arturo Donate · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:View_from_Palo_Seco%2C_Toa_Baja%2C_Puerto_Rico.jpg'),
  (551, 'https://commons.wikimedia.org/wiki/Special:FilePath/Puerto_Nuevo%2C_Vega_Baja_00693%2C_Puerto_Rico_-_panoramio_%281%29.jpg?width=1280', 'Foto: Андрей Бобровский · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Puerto_Nuevo%2C_Vega_Baja_00693%2C_Puerto_Rico_-_panoramio_%281%29.jpg'),
  (554, 'https://commons.wikimedia.org/wiki/Special:FilePath/Red_beach_-1_%28375092274%29.jpg?width=1280', 'Foto: matt from somerville · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Red_beach_-1_%28375092274%29.jpg'),
  (556, 'https://commons.wikimedia.org/wiki/Special:FilePath/Sunbay_beach%2C_Vieques_-_panoramio_%281%29.jpg?width=1280', 'Foto: Edgar Torres · CC BY 3.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sunbay_beach%2C_Vieques_-_panoramio_%281%29.jpg'),
  (565, 'https://commons.wikimedia.org/wiki/Special:FilePath/Lucia_Beach_in_Yabucoa%2C_Puerto_Rico.jpg?width=1280', 'Foto: Pete · CC BY 2.0 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Lucia_Beach_in_Yabucoa%2C_Puerto_Rico.jpg'))
update public.playas p set imagen = f.img, imagen_credito = f.credito, imagen_fuente = f.fuente
  from f where p.id = f.id;
commit;

select count(*) filter (where imagen is not null) as con_foto, count(*) as total from public.playas;

-- DESHACER:
-- update public.playas p set imagen = r.imagen from public.playas_respaldo_fotos_20261127 r where p.id = r.id;
