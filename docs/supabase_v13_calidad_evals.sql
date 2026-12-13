-- CASUR Maps · v13: evaluaciones de Calidad en línea (tablero del Administrador de Calidad).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v12). Se puede volver a correr sin daño.
-- Qué hace:
--   1. Cada teléfono con el módulo Control de calidad guarda en línea una copia de sus evaluaciones terminadas
--      (con las coordenadas de las estaciones; las fotos NO se suben, quedan en el teléfono).
--   2. Los Administradores de Calidad (y quien tenga la clave del panel) las leen para el tablero y los reportes en línea.
--      Nadie más las puede leer. Los teléfonos no se identifican entre sí: cada uno aparece con un alias, no con su identificador.
--   3. Si una evaluación se corrige o se elimina en el teléfono, en línea queda la versión nueva y se conservan las 3 anteriores.
--   4. Límites por teléfono y por día, para que un error no llene la base de datos.
-- Al final muestra cuántas evaluaciones hay en línea y revisa que las funciones internas no se puedan llamar desde afuera.

create sequence if not exists public.cal_evals_n;
create table if not exists public.cal_evals (
  dispositivo text not null,                     -- teléfono que la hizo (nunca sale de la base de datos)
  id          text not null,                     -- identificador de la evaluación en ese teléfono
  rev         integer not null default 1,        -- versión: sube con cada corrección
  n           bigint not null,                   -- orden de cambio: el tablero pide «lo que cambió desde n»
  h           text not null,                     -- huella del contenido: si no cambió, no se vuelve a guardar
  fecha       date not null,                     -- fecha de la evaluación
  fila        jsonb not null,                    -- resumen para el tablero (lote, labor, resultado…)
  datos       jsonb not null,                    -- la evaluación completa, sin fotos
  borrada     boolean not null default false,    -- eliminada en el teléfono
  creada      timestamptz not null default now(),
  t           timestamptz not null default now(),
  tel         text generated always as (left(md5('casur-cal:' || dispositivo), 16)) stored, -- alias del teléfono
  primary key (dispositivo, id)
);
create unique index if not exists cal_evals_por_n on public.cal_evals (n);
create index if not exists cal_evals_por_tel on public.cal_evals (tel, id);
alter table public.cal_evals enable row level security;   -- sin políticas: solo por las funciones de abajo
revoke all on public.cal_evals from public, anon, authenticated;
revoke all on sequence public.cal_evals_n from public, anon, authenticated;

create table if not exists public.cal_evals_hist (
  dispositivo text not null, id text not null, rev integer not null, h text, fecha date, datos jsonb, borrada boolean, t timestamptz,
  guardada timestamptz not null default now(),
  primary key (dispositivo, id, rev)
);
alter table public.cal_evals_hist enable row level security;
revoke all on public.cal_evals_hist from public, anon, authenticated;

create table if not exists public.cal_cuota (
  dispositivo text not null, dia date not null, cambios integer not null default 0, bytes bigint not null default 0,
  primary key (dispositivo, dia)
);
alter table public.cal_cuota enable row level security;
revoke all on public.cal_cuota from public, anon, authenticated;

-- ¿Este teléfono puede subir evaluaciones? Con el módulo Control de calidad y sin estar suspendido.
create or replace function public._cal_sube(p_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_id is not null and p_id ~ '^[A-Za-z0-9-]{12,64}$'
     and exists (select 1 from dispositivos where id = p_id and (calidad or calidad_admin) and not bloqueado);
$$;

-- Subir evaluaciones terminadas de este teléfono (hasta 25 por llamada). Cada una: {id, h, fecha, fila, datos}; para avisar
-- que se eliminó: {id, borrar: true}. Devuelve {ok: [{id, rev}], rech: [{id, motivo}]}.
-- Una evaluación que no cambió (misma huella) no se vuelve a guardar. Topes por teléfono y día: 1500 cambios y 15 MB.
create or replace function public.cal_subir(p_id text, p_evals jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x jsonb; existe boolean; v_id text; v_h text; v_f date; v_fila jsonb; v_datos jsonb; v_tam int; v_rev int; r record;
  ok jsonb := '[]'::jsonb; rech jsonb := '[]'::jsonb; c_cambios int; c_bytes bigint; hoy date := (now() at time zone 'utc')::date;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_evals is null or jsonb_typeof(p_evals) <> 'array' then raise exception 'datos no validos'; end if;
  if jsonb_array_length(p_evals) > 25 then raise exception 'demasiadas evaluaciones'; end if;
  -- Una subida a la vez: así el orden «n» es el mismo en que quedan guardadas y el tablero, que pide «lo que cambió
  -- desde n», no se salta ninguna. Son llamadas cortas (hasta 25 evaluaciones).
  perform pg_advisory_xact_lock(hashtext('casur_cal_evals_n'));
  delete from cal_cuota where dia < hoy - 7;
  select cambios, bytes into c_cambios, c_bytes from cal_cuota where dispositivo = p_id and dia = hoy;
  c_cambios := coalesce(c_cambios, 0); c_bytes := coalesce(c_bytes, 0);
  for x in select * from jsonb_array_elements(p_evals) loop
    if jsonb_typeof(x) <> 'object' then rech := rech || jsonb_build_object('id', null, 'motivo', 'invalida'); continue; end if;
    v_id := x ->> 'id';
    if v_id is null or jsonb_typeof(x -> 'id') <> 'string' or v_id !~ '^[A-Za-z0-9_-]{4,40}$' then
      rech := rech || jsonb_build_object('id', left(v_id, 40), 'motivo', 'invalida'); continue;
    end if;
    select e.rev, e.h, e.borrada into r from cal_evals e where e.dispositivo = p_id and e.id = v_id;
    existe := found;
    -- Eliminada en el teléfono: en línea queda marcada (los datos se conservan).
    if x -> 'borrar' = 'true'::jsonb then
      if not existe or r.borrada then ok := ok || jsonb_build_object('id', v_id, 'rev', coalesce(r.rev, 0)); continue; end if;
      if c_cambios >= 1500 then rech := rech || jsonb_build_object('id', v_id, 'motivo', 'tope'); continue; end if;
      update cal_evals e set borrada = true, rev = e.rev + 1, n = nextval('cal_evals_n'), t = now() where e.dispositivo = p_id and e.id = v_id returning e.rev into v_rev;
      c_cambios := c_cambios + 1;
      ok := ok || jsonb_build_object('id', v_id, 'rev', v_rev); continue;
    end if;
    v_h := x ->> 'h'; v_fila := x -> 'fila'; v_datos := x -> 'datos';
    begin v_f := case when (x ->> 'fecha') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (x ->> 'fecha')::date end; exception when others then v_f := null; end;
    if v_h is null or jsonb_typeof(x -> 'h') <> 'string' or v_h !~ '^[a-z0-9]{4,16}$' or v_f is null or v_f < date '2020-01-01' or v_f > hoy + 2
       or v_fila is null or jsonb_typeof(v_fila) <> 'object' or v_datos is null or jsonb_typeof(v_datos) <> 'object' then
      rech := rech || jsonb_build_object('id', v_id, 'motivo', 'invalida'); continue;
    end if;
    -- La fecha revisada manda: queda igual en el resumen y en la evaluación (así ninguna entra al tablero con otra fecha)
    v_fila := v_fila || jsonb_build_object('fecha', to_char(v_f, 'YYYY-MM-DD')); v_datos := v_datos || jsonb_build_object('fecha', to_char(v_f, 'YYYY-MM-DD'));
    v_tam := length(v_datos::text) + length(v_fila::text);
    -- El teléfono manda hasta 58 000 caracteres sin espacios; aquí el texto lleva espacios tras «:» y «,» (hasta 1,5 veces más)
    if length(v_fila::text) > 4500 or length(v_datos::text) > 90000 then rech := rech || jsonb_build_object('id', v_id, 'motivo', 'grande'); continue; end if;
    if existe and r.h = v_h and not r.borrada then ok := ok || jsonb_build_object('id', v_id, 'rev', r.rev); continue; end if; -- sin cambios
    if c_cambios >= 1500 or c_bytes + v_tam > 15000000 then rech := rech || jsonb_build_object('id', v_id, 'motivo', 'tope'); continue; end if;
    if existe then
      insert into cal_evals_hist (dispositivo, id, rev, h, fecha, datos, borrada, t)
        select e.dispositivo, e.id, e.rev, e.h, e.fecha, e.datos, e.borrada, e.t from cal_evals e where e.dispositivo = p_id and e.id = v_id
        on conflict (dispositivo, id, rev) do nothing;
      delete from cal_evals_hist k where k.dispositivo = p_id and k.id = v_id and k.rev <= r.rev - 3; -- quedan las 3 anteriores
      update cal_evals e set rev = e.rev + 1, n = nextval('cal_evals_n'), h = v_h, fecha = v_f, fila = v_fila, datos = v_datos, borrada = false, t = now()
        where e.dispositivo = p_id and e.id = v_id returning e.rev into v_rev;
    else
      insert into cal_evals (dispositivo, id, n, h, fecha, fila, datos) values (p_id, v_id, nextval('cal_evals_n'), v_h, v_f, v_fila, v_datos) returning rev into v_rev;
    end if;
    c_cambios := c_cambios + 1; c_bytes := c_bytes + v_tam;
    ok := ok || jsonb_build_object('id', v_id, 'rev', v_rev);
  end loop;
  insert into cal_cuota (dispositivo, dia, cambios, bytes) values (p_id, hoy, c_cambios, c_bytes)
    on conflict (dispositivo, dia) do update set cambios = excluded.cambios, bytes = excluded.bytes;
  return jsonb_build_object('ok', ok, 'rech', rech);
end $$;

-- Tablero: lo que cambió después de «p_n» (0 = desde el principio), en orden y por páginas. Solo el Administrador de Calidad
-- o la clave del panel. Con «p_desde», solo evaluaciones de esa fecha en adelante. Cada fila: {tel, id, rev, n, t, nombre, f}
-- (o {tel, id, n, b: true} si se eliminó). «tel» es un alias: el identificador del teléfono no sale nunca.
create or replace function public.cal_lista(p_id text default null, p_clave text default null, p_desde date default null, p_n bigint default 0, p_lim integer default 500)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lim int := least(greatest(coalesce(p_lim, 500), 1), 1000); filas jsonb; ult bigint; cuantas int;
begin
  if _cal_adm(p_id, p_clave) is null then raise exception 'sin permiso'; end if;
  select coalesce(jsonb_agg(q.j order by q.n), '[]'::jsonb), max(q.n), count(*) into filas, ult, cuantas from (
    select e.n, case when e.borrada then jsonb_build_object('tel', e.tel, 'id', e.id, 'n', e.n, 'b', true)
                     else jsonb_build_object('tel', e.tel, 'id', e.id, 'rev', e.rev, 'n', e.n, 't', e.t, 'nombre', d.tecnico, 'f', e.fila) end as j
    from cal_evals e left join dispositivos d on d.id = e.dispositivo
    where e.n > coalesce(p_n, 0) and (p_desde is null or e.borrada or e.fecha >= p_desde)
    order by e.n limit lim) q;
  return jsonb_build_object('filas', filas, 'n', coalesce(ult, coalesce(p_n, 0)), 'mas', cuantas >= lim, 'ahora', now(),
    'tope', (select coalesce(max(n), 0) from cal_evals)); -- si es menor que lo que ya bajó un teléfono, la base se reinició: vuelve a bajar todo
end $$;

-- Evaluaciones completas (con coordenadas, sin fotos) para ver el detalle o armar un reporte: hasta 40 por llamada.
-- «p_refs»: [{tel, id}]. Solo el Administrador de Calidad o la clave del panel.
create or replace function public.cal_detalle(p_id text default null, p_clave text default null, p_refs jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if _cal_adm(p_id, p_clave) is null then raise exception 'sin permiso'; end if;
  if p_refs is null or jsonb_typeof(p_refs) <> 'array' or jsonb_array_length(p_refs) > 40 then raise exception 'datos no validos'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('tel', e.tel, 'id', e.id, 'rev', e.rev, 't', e.t, 'nombre', d.tecnico, 'd', e.datos))
    from jsonb_array_elements(p_refs) x
    join cal_evals e on e.tel = x ->> 'tel' and e.id = x ->> 'id' and not e.borrada
    left join dispositivos d on d.id = e.dispositivo), '[]'::jsonb);
end $$;

revoke all on function public._cal_sube(text) from public, anon, authenticated;
revoke all on function public.cal_subir(text, jsonb) from public;
revoke all on function public.cal_lista(text, text, date, bigint, integer) from public;
revoke all on function public.cal_detalle(text, text, jsonb) from public;
grant execute on function public.cal_subir(text, jsonb) to anon, authenticated;
grant execute on function public.cal_lista(text, text, date, bigint, integer) to anon, authenticated;
grant execute on function public.cal_detalle(text, text, jsonb) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.cal_evals where not borrada) as evaluaciones_en_linea,
       (select count(distinct dispositivo) from public.cal_evals) as telefonos_que_subieron,
       (select count(*) from public.dispositivos where calidad_admin) as administradores_de_calidad,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
