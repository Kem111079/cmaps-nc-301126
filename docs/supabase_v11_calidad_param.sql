-- CASUR Maps · v11: parámetros de Control de Calidad confirmados por el administrador.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v10). Se puede volver a correr sin daño.
-- Qué hace:
--   1. El administrador guarda los parámetros de calidad en Calidad → Parámetros (con la clave del panel): quedan confirmados.
--   2. Cada teléfono con el módulo de Calidad los baja junto con el aviso de uso (cada 10 minutos como mucho) y recalifica
--      las fichas que se calificaron con los valores de partida sin confirmar.
-- Solo se guarda una fila (los parámetros vigentes). Los teléfonos solo pueden leerlos; escribir pide la clave del panel.

create table if not exists public.calidad_param (
  id int primary key default 1 check (id = 1),
  param jsonb not null,
  actualizado timestamptz not null default now(),
  por text
);
alter table public.calidad_param add column if not exists por text; -- qué teléfono los guardó
alter table public.calidad_param enable row level security;
revoke all on public.calidad_param from public, anon, authenticated;

-- Guardar los parámetros (solo con la clave del panel). Devuelve la hora en que quedaron confirmados.
-- p_base es la hora de los parámetros de internet que tenía el teléfono cuando el administrador los cambió: si en internet
-- hay otros más nuevos (confirmados después desde otro teléfono), no se pisan y el teléfono baja esos.
-- p_id es el teléfono que los envía: si la fila la escribió ese mismo teléfono (una subida cuya respuesta no llegó),
-- el reintento la reemplaza en vez de tomarla por un cambio de otro.
drop function if exists public.admin_calidad_param(text, jsonb);
drop function if exists public.admin_calidad_param(text, jsonb, timestamptz);
create or replace function public.admin_calidad_param(p_clave text, p_param jsonb, p_base timestamptz default null, p_id text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz := now();
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  if p_param is null or jsonb_typeof(p_param) <> 'object' or length(p_param::text) > 20000 then raise exception 'parámetros no válidos'; end if;
  -- Una sola sentencia: la condición se revisa sobre la fila ya bloqueada, también si dos teléfonos guardan a la vez.
  insert into calidad_param as c (id, param, actualizado, por) values (1, p_param, t, p_id)
    on conflict (id) do update set param = excluded.param, actualizado = excluded.actualizado, por = excluded.por
    where (p_base is not null and c.actualizado <= p_base) or (p_id is not null and c.por = p_id);
  if not found then raise exception 'hay parámetros más nuevos'; end if;
  return t;
end $$;

-- Los parámetros vigentes, para cualquier teléfono: {param, t, mio}. mio: los guardó el teléfono p_id (una subida suya
-- cuya respuesta no llegó: lo que tenga pendiente no se descarta). Sin parámetros guardados devuelve null.
drop function if exists public.calidad_param_leer();
create or replace function public.calidad_param_leer(p_id text default null)
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('param', c.param, 't', c.actualizado, 'mio', p_id is not null and c.por is not distinct from p_id) from calidad_param c where c.id = 1;
$$;

revoke all on function public.admin_calidad_param(text, jsonb, timestamptz, text) from public;
revoke all on function public.calidad_param_leer(text) from public;
grant execute on function public.admin_calidad_param(text, jsonb, timestamptz, text) to anon, authenticated;
grant execute on function public.calidad_param_leer(text) to anon, authenticated;
