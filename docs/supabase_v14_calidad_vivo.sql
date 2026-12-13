-- CASUR Maps · v14: tablero «En vivo» de Calidad (evaluaciones que se están llenando).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v13). Se puede volver a correr sin daño.
-- Qué hace:
--   1. Cada teléfono con el módulo Control de calidad avisa en qué van sus evaluaciones en curso: lote, labor, fiscal,
--      cuántas estaciones lleva y el resultado parcial. No van las mediciones, las coordenadas ni las fotos.
--   2. Los Administradores de Calidad (y quien tenga la clave del panel) lo leen para la pestaña «En vivo» del tablero.
--      Nadie más lo puede leer, y los teléfonos aparecen con un alias, no con su identificador.
--   3. Cuando la evaluación se guarda o se descarta, deja de salir «en curso». Lo que nadie toca en 14 días se borra.
--   4. Límite por teléfono y por día, para que un error no llene la base de datos.
-- Al final muestra cuántas evaluaciones hay en curso y revisa que las funciones internas no se puedan llamar desde afuera.

create table if not exists public.cal_curso (
  dispositivo text not null,                     -- teléfono que la está llenando (nunca sale de la base de datos)
  id          text not null,                     -- identificador de la evaluación en curso en ese teléfono
  h           text not null,                     -- huella del resumen: si no cambió, no se toca la hora
  fila        jsonb not null,                    -- resumen: lote, labor, fiscal, avance y resultado parcial
  inicio      timestamptz not null default now(),-- cuándo llegó por primera vez
  t           timestamptz not null default now(),-- último cambio que llegó
  tel         text generated always as (left(md5('casur-cal:' || dispositivo), 16)) stored, -- el mismo alias de cal_evals
  primary key (dispositivo, id)
);
create index if not exists cal_curso_por_t on public.cal_curso (t);
alter table public.cal_curso enable row level security;   -- sin políticas: solo por las funciones de abajo
revoke all on public.cal_curso from public, anon, authenticated;

-- Cuántos avisos «en curso» mandó cada teléfono en el día (la tabla es de la v13).
alter table public.cal_cuota add column if not exists curso integer not null default 0;

-- El teléfono manda la lista completa de sus evaluaciones en curso (hasta 30): [{id, h, fila, edad}]. Las que ya no vienen en la
-- lista se quitan (se guardaron o se descartaron). Devuelve {ok: cuántas quedaron}; con el tope del día, {ok: 0, tope: true}.
create or replace function public.cal_curso_subir(p_id text, p_curso jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; v_id text; v_h text; v_fila jsonb; v_t timestamptz; ids text[] := '{}'; c int; hoy date := (now() at time zone 'utc')::date;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_curso is null or jsonb_typeof(p_curso) <> 'array' then raise exception 'datos no validos'; end if;
  if jsonb_array_length(p_curso) > 30 then raise exception 'demasiadas evaluaciones'; end if;
  insert into cal_cuota (dispositivo, dia, curso) values (p_id, hoy, 1)
    on conflict (dispositivo, dia) do update set curso = cal_cuota.curso + 1 returning curso into c;
  if c > 3000 then return jsonb_build_object('ok', 0, 'tope', true); end if;
  for x in select * from jsonb_array_elements(p_curso) loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    v_id := x ->> 'id'; v_h := x ->> 'h'; v_fila := x -> 'fila';
    if v_id is null or jsonb_typeof(x -> 'id') <> 'string' or v_id !~ '^[A-Za-z0-9_-]{4,40}$'
       or v_h is null or jsonb_typeof(x -> 'h') <> 'string' or v_h !~ '^[a-z0-9]{4,16}$'
       or v_fila is null or jsonb_typeof(v_fila) <> 'object' or length(v_fila::text) > 2500 or v_id = any(ids) then continue; end if;
    ids := ids || v_id;
    -- «edad»: segundos desde que el fiscal la tocó por última vez; así una vieja que llega tarde no parece recién tocada.
    v_t := now() - make_interval(secs => case when jsonb_typeof(x -> 'edad') = 'number'
      then least(greatest(round((x ->> 'edad')::numeric), 0), 1209600)::double precision else 0 end);
    insert into cal_curso (dispositivo, id, h, fila, t) values (p_id, v_id, v_h, v_fila, v_t)
      on conflict (dispositivo, id) do update set h = excluded.h, fila = excluded.fila, t = excluded.t where cal_curso.h <> excluded.h;
  end loop;
  delete from cal_curso k where k.dispositivo = p_id and not (k.id = any(ids));
  delete from cal_curso k where k.t < now() - interval '14 days';
  return jsonb_build_object('ok', coalesce(array_length(ids, 1), 0));
end $$;

-- Tablero «En vivo»: las evaluaciones en curso con movimiento en las últimas 36 horas, la más reciente primero (hasta 200).
-- Solo el Administrador de Calidad o la clave del panel. Cada una: {tel, id, t, ini, nombre, f}. «ahora» es la hora de la
-- base de datos, para decir «hace 5 min» sin depender del reloj de cada teléfono.
create or replace function public.cal_vivo(p_id text default null, p_clave text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if _cal_adm(p_id, p_clave) is null then raise exception 'sin permiso'; end if;
  return jsonb_build_object('ahora', now(), 'curso', coalesce((select jsonb_agg(q.j order by q.t desc) from (
    select k.t, jsonb_build_object('tel', k.tel, 'id', k.id, 't', k.t, 'ini', k.inicio, 'nombre', d.tecnico, 'f', k.fila) as j
    from cal_curso k join dispositivos d on d.id = k.dispositivo
    where k.t > now() - interval '36 hours' and not d.bloqueado
    order by k.t desc limit 200) q), '[]'::jsonb));
end $$;

revoke all on function public.cal_curso_subir(text, jsonb) from public;
revoke all on function public.cal_vivo(text, text) from public;
grant execute on function public.cal_curso_subir(text, jsonb) to anon, authenticated;
grant execute on function public.cal_vivo(text, text) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.cal_curso where t > now() - interval '36 hours') as evaluaciones_en_curso,
       (select count(*) from public.cal_evals where not borrada) as evaluaciones_en_linea,
       (select count(*) from public.dispositivos where calidad_admin) as administradores_de_calidad,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
