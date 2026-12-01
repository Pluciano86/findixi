-- Eventos sin hora (ej. fiestas de pueblo de varios días): la hora puede quedar vacía.
-- Las páginas ya manejan una fecha sin hora (no enseñan hora).
alter table public."eventoFechas" alter column horainicio drop not null;
