-- Auditoría de fuentes (dic 2026): los teléfonos de los lugares "legacy" se sacaron de Google Places
-- y nunca se confirmaron con una fuente oficial. Se esconden del público moviéndolos a una
-- columna interna (no se borran). Se devuelven a "telefono" cuando se confirmen.

alter table public."LugaresTuristicos"
  add column if not exists telefono_sin_confirmar text;

comment on column public."LugaresTuristicos".telefono_sin_confirmar is
  'Teléfono escondido del público hasta confirmarlo con una fuente oficial (venía de Google Places).';

update public."LugaresTuristicos"
set telefono_sin_confirmar = telefono,
    telefono = null
where origen_registro = 'LugaresTuristicos_legacy'
  and telefono is not null
  and btrim(telefono) <> '';
