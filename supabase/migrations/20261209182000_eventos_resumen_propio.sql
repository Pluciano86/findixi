-- Auditoría de fuentes (dic 2026): las descripciones de eventos copiadas de PRticket, Ticketera y Pietix
-- dejan de publicarse. Findixi muestra un resumen propio con el enlace a la ticketera.
-- El texto original se guarda en una tabla privada (sin acceso público) solo para clasificar eventos.

create table if not exists public.eventos_texto_fuente (
  evento_id bigint primary key references public.eventos(id) on delete cascade,
  descripcion text not null,
  fuente text,
  updated_at timestamptz not null default now()
);

alter table public.eventos_texto_fuente enable row level security;
revoke all on public.eventos_texto_fuente from anon, authenticated;

comment on table public.eventos_texto_fuente is
  'Texto original de la ticketera. Privado (solo service role). No se publica: los eventos muestran un resumen propio.';

-- 1) Guardar el texto original de los eventos de ticketeras
with fuente as (
  select distinct on (b.evento_id) b.evento_id, b.source, b.source_display
  from public.eventos_boleterias b
  where b.source in ('prticket', 'ticketera', 'pietix')
  order by b.evento_id, coalesce(b.prioridad, 10), b.id
)
insert into public.eventos_texto_fuente (evento_id, descripcion, fuente)
select e.id, e.descripcion, f.source
from public.eventos e
join fuente f on f.evento_id = e.id
where e.descripcion is not null and btrim(e.descripcion) <> ''
on conflict (evento_id) do update set descripcion = excluded.descripcion, fuente = excluded.fuente, updated_at = now();

-- 2) Reemplazar la descripción pública por el resumen propio
with fuente as (
  select distinct on (b.evento_id) b.evento_id, b.source_display
  from public.eventos_boleterias b
  where b.source in ('prticket', 'ticketera', 'pietix')
  order by b.evento_id, coalesce(b.prioridad, 10), b.id
)
update public.eventos e
set descripcion = case
      when nullif(btrim(e.lugar), '') is not null then 'Evento en ' || btrim(e.lugar) || '.'
      else 'Evento en Puerto Rico.'
    end || ' Fecha, hora, precios y boletos en ' || coalesce(f.source_display, 'la ticketera') || '.'
from fuente f
where f.evento_id = e.id;
