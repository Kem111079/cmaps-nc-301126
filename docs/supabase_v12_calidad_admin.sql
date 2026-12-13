-- CASUR Maps · v12: Administrador de Calidad.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v11). Se puede volver a correr sin daño.
-- Qué hace:
--   1. En el panel de Usuarios se puede nombrar a un teléfono «Administrador de Calidad» (con la clave del panel).
--   2. Ese teléfono puede cambiar los parámetros de calidad sin conocer la clave del panel. No ve el panel de Usuarios
--      ni puede cambiar nada fuera de Control de calidad.
--   3. Cada cambio de parámetros queda en un historial (quién y cuándo), que ven el administrador y los Administradores de Calidad.
--   4. Los parámetros se revisan antes de guardarlos (solo números) y un teléfono no puede guardar más de 20 cambios por día.
--   5. Los parámetros que ya estaban confirmados quedan como primer registro del historial.
-- Al final muestra cuántos Administradores de Calidad hay y revisa que las funciones internas no se puedan llamar desde afuera.

alter table public.dispositivos add column if not exists calidad_admin boolean not null default false;

-- ¿Puede administrar Calidad? Devuelve 'rol' con el permiso del teléfono (y sin estar suspendido), 'clave' con la clave
-- del panel, o null. Con una clave escrita y equivocada avisa «clave incorrecta», para que la app la vuelva a pedir.
drop function if exists public._cal_adm(text, text);
create or replace function public._cal_adm(p_id text, p_clave text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_id is not null and exists (select 1 from dispositivos where id = p_id and calidad_admin and not bloqueado) then return 'rol'; end if;
  if coalesce(p_clave, '') <> '' then
    if coalesce(_admin_ok(p_clave), false) then return 'clave'; end if;
    raise exception 'clave incorrecta';
  end if;
  return null;
end $$;

-- Código corto de un teléfono: el mismo que la app muestra en Ajustes → Estado de la app y en el panel de Usuarios
-- (FNV-1a de 32 bits de su identificador, en 6 letras y números). No permite averiguar el identificador.
create or replace function public._cal_codigo(p_id text)
returns text language plpgsql immutable set search_path = public as $$
declare h bigint := 2166136261; s bytea := convert_to('casur:' || coalesce(p_id, ''), 'UTF8'); a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; i int; k int;
begin
  for i in 0 .. length(s) - 1 loop h := ((h # get_byte(s, i)) * 16777619) & 4294967295; end loop;
  for i in 1 .. 6 loop k := (h & 31)::int; c := c || substr(a, k + 1, 1); h := (h >> 5) | (k::bigint << 27); end loop;
  return substr(c, 1, 3) || '-' || substr(c, 4, 3);
end $$;

-- Dar o quitar el permiso de Administrador de Calidad (solo con la clave del panel). Al darlo también activa el módulo.
create or replace function public.admin_calidad_admin(p_clave text, p_id text, p_valor boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  update dispositivos set calidad_admin = coalesce(p_valor, false), calidad = calidad or coalesce(p_valor, false) where id = p_id;
end $$;

-- Quitar el módulo Control de calidad quita también el permiso de Administrador de Calidad.
create or replace function public.admin_calidad(p_clave text, p_id text, p_calidad boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  update dispositivos set calidad = coalesce(p_calidad, false), calidad_admin = calidad_admin and coalesce(p_calidad, false) where id = p_id;
end $$;

-- latido: igual que en v8, y además le dice al teléfono si es Administrador de Calidad.
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean; a jsonb; c boolean; q boolean; k boolean; qa boolean;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9-]{12,64}$' then return json_build_object('bloqueado', false); end if;
  insert into dispositivos (id, tecnico, cargo, instalada, version, plataforma, escenario)
  values (p_id, left(p_tecnico, 60), left(p_cargo, 60), coalesce(p_instalada, false), left(p_version, 20), left(p_plataforma, 30), left(p_escenario, 10))
  on conflict (id) do update set
    tecnico = coalesce(left(excluded.tecnico, 60), dispositivos.tecnico), cargo = coalesce(left(excluded.cargo, 60), dispositivos.cargo),
    instalada = dispositivos.instalada or excluded.instalada, version = excluded.version, plataforma = excluded.plataforma,
    escenario = excluded.escenario, ultima = now(), aperturas = dispositivos.aperturas + case when p_apertura then 1 else 0 end;
  insert into aperturas_dia (id, dia, aperturas) values (p_id, (now() at time zone 'America/Managua')::date, case when p_apertura then 1 else 0 end)
  on conflict (id, dia) do update set aperturas = aperturas_dia.aperturas + case when p_apertura then 1 else 0 end;
  select bloqueado, alcance, cosecha, calidad, coordinador, calidad_admin into b, a, c, q, k, qa from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false), 'alcance', a, 'cosecha', coalesce(c, false), 'calidad', coalesce(q, false),
    'coordinador', coalesce(k, false), 'calidad_admin', coalesce(qa, false) and not coalesce(b, false));
end $$;

-- Historial de cambios de los parámetros: quién, cuándo, con qué permiso y qué valores quedaron.
-- via: 'clave' (el administrador, con la clave del panel) o 'rol' (un teléfono Administrador de Calidad).
create table if not exists public.calidad_param_hist (
  n bigint generated always as identity primary key,
  t timestamptz not null default now(),
  por text,
  nombre text,
  param jsonb not null,
  via text not null default 'clave'
);
alter table public.calidad_param_hist add column if not exists via text not null default 'clave';
create index if not exists calidad_param_hist_por_t on public.calidad_param_hist (por, t);
alter table public.calidad_param_hist enable row level security;
revoke all on public.calidad_param_hist from public, anon, authenticated;
-- Los parámetros que ya estaban confirmados antes de este script quedan como primer registro (los confirmó el administrador).
insert into public.calidad_param_hist (t, por, nombre, param, via)
  select c.actualizado, c.por, 'Administrador', c.param, 'clave' from public.calidad_param c
  where c.id = 1 and not exists (select 1 from public.calidad_param_hist);

-- Revisión de los parámetros: fichas con letras y números, y dentro solo números (de 0 a un millón) o vacío.
create or replace function public._cal_param_valido(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare f text; x jsonb; k text; v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 20000 then return false; end if;
  for f, x in select key, value from jsonb_each(p) loop
    if f !~ '^[A-Za-z0-9_]{1,24}$' or jsonb_typeof(x) <> 'object' then return false; end if;
    for k, v in select key, value from jsonb_each(x) loop
      if k !~ '^[A-Za-z0-9_]{1,24}$' then return false; end if;
      if jsonb_typeof(v) = 'null' then continue; end if;
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > 1000000 then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

-- Guardar los parámetros: con la clave del panel o desde un teléfono Administrador de Calidad. Lo demás, igual que en v11:
-- p_base es la hora de los parámetros de internet que tenía el teléfono al cambiarlos (no se pisan otros más nuevos) y
-- p_id el teléfono que los envía (un reintento suyo reemplaza su propia subida).
create or replace function public.admin_calidad_param(p_clave text, p_param jsonb, p_base timestamptz default null, p_id text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz; ant jsonb; nom text; via_ text;
begin
  via_ := _cal_adm(p_id, p_clave);
  if via_ is null then raise exception 'sin permiso'; end if;
  if not _cal_param_valido(p_param) then raise exception 'parámetros no válidos'; end if;
  perform pg_advisory_xact_lock(hashtext('casur_calidad_param')); -- de uno en uno: el tope y el historial no se mezclan
  t := clock_timestamp();
  select c.param into ant from calidad_param c where c.id = 1;
  -- El tope cuenta cambios de verdad: reenviar los mismos valores (un reintento) no gasta ni se rechaza.
  if ant is distinct from p_param and p_id is not null
     and (select count(*) from calidad_param_hist h where h.por = p_id and h.t > now() - interval '24 hours') >= 20 then
    raise exception 'demasiados cambios hoy';
  end if;
  -- Una sola sentencia: la condición se revisa sobre la fila ya bloqueada, también si dos teléfonos guardan a la vez.
  insert into calidad_param as c (id, param, actualizado, por) values (1, p_param, t, p_id)
    on conflict (id) do update set param = excluded.param, actualizado = excluded.actualizado, por = excluded.por
    where (p_base is not null and c.actualizado <= p_base) or (p_id is not null and c.por = p_id);
  if not found then raise exception 'hay parámetros más nuevos'; end if;
  if ant is distinct from p_param then
    -- «Administrador» queda reservado para quien guardó con la clave del panel; un Administrador de Calidad sale con el
    -- nombre que registró en su teléfono y, al leer el historial, con el código de ese teléfono.
    if via_ = 'rol' then select nullif(trim(d.tecnico), '') into nom from dispositivos d where d.id = p_id; end if;
    insert into calidad_param_hist (t, por, nombre, param, via)
      values (t, p_id, case when via_ = 'rol' then left(coalesce(nom, 'Sin nombre'), 60) else 'Administrador' end, p_param, via_);
    delete from calidad_param_hist where n <= (select max(n) from calidad_param_hist) - 200; -- se guardan los últimos 200
  end if;
  return t;
end $$;

-- El historial (los últimos 30 cambios, del más nuevo al más viejo), para el administrador y los Administradores de Calidad.
-- No devuelve el identificador de ningún teléfono: el nombre de quien guardó, con qué permiso (via) y, si fue un
-- Administrador de Calidad, el código corto de su teléfono (el nombre lo escribe cada quien; el código no se puede elegir).
create or replace function public.calidad_param_hist_leer(p_id text default null, p_clave text default null)
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if _cal_adm(p_id, p_clave) is null then raise exception 'sin permiso'; end if;
  return (select coalesce(json_agg(json_build_object('t', x.t, 'nombre', x.nombre, 'param', x.param, 'via', x.via,
            'cod', case when x.via = 'rol' and x.por is not null then _cal_codigo(x.por) end, 'mio', p_id is not null and x.por is not distinct from p_id) order by x.n desc), '[]'::json)
          from (select * from calidad_param_hist order by n desc limit 30) x);
end $$;

revoke all on function public._cal_adm(text, text) from public, anon, authenticated;
revoke all on function public._cal_param_valido(jsonb) from public, anon, authenticated;
revoke all on function public._cal_codigo(text) from public, anon, authenticated;
revoke all on function public._admin_ok(text) from public, anon, authenticated;
revoke all on function public.admin_calidad_admin(text, text, boolean) from public;
revoke all on function public.admin_calidad(text, text, boolean) from public;
revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
revoke all on function public.admin_calidad_param(text, jsonb, timestamptz, text) from public;
revoke all on function public.calidad_param_hist_leer(text, text) from public;
grant execute on function public.admin_calidad_admin(text, text, boolean) to anon, authenticated;
grant execute on function public.admin_calidad(text, text, boolean) to anon, authenticated;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.admin_calidad_param(text, jsonb, timestamptz, text) to anon, authenticated;
grant execute on function public.calidad_param_hist_leer(text, text) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0. Si «tiene_la_de_ejemplo» sale true, ponga una clave
-- propia (como en el primer script) y borre la de ejemplo.
select (select count(*) from public.dispositivos where calidad_admin) as administradores_de_calidad,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas,
       (select coalesce(bool_or(hash = encode(extensions.digest('MI-CLAVE-ADMIN', 'sha256'), 'hex')), false) from public.admin_clave) as tiene_la_de_ejemplo;
