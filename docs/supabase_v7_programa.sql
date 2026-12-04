-- CASUR Maps · v7: programa de cosecha compartido. Lo edita el Coordinador de cosecha y lo ven todos los que tienen Cosecha.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v6).
-- coordinador = false (por defecto) → el teléfono solo ve el programa. true → lo puede cambiar (y ve Cosecha).

alter table public.dispositivos add column if not exists cosecha boolean not null default false;
alter table public.dispositivos add column if not exists calidad boolean not null default false;
alter table public.dispositivos add column if not exists coordinador boolean not null default false;

-- Cada cambio del coordinador es un registro: meta, capacidad, día sin corte, orden de un lote, báscula, paradas…
-- La app arma el programa a partir de estos registros. Nadie los lee ni los escribe directo: solo con las funciones de abajo.
create table if not exists public.cos_eventos (
  n bigserial primary key,
  uid text not null unique,
  dispositivo text not null,
  tipo text not null,
  datos jsonb not null,
  creado timestamptz not null default now()
);
alter table public.cos_eventos enable row level security;
revoke all on public.cos_eventos from public, anon, authenticated;

-- El aviso de cada teléfono responde también si es coordinador.
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean; a jsonb; c boolean; q boolean; k boolean;
begin
  if p_id is null or length(p_id) < 12 or length(p_id) > 64 then return json_build_object('bloqueado', false); end if;
  insert into dispositivos (id, tecnico, cargo, instalada, version, plataforma, escenario)
  values (p_id, left(p_tecnico, 60), left(p_cargo, 60), coalesce(p_instalada, false), left(p_version, 20), left(p_plataforma, 30), left(p_escenario, 10))
  on conflict (id) do update set
    tecnico = coalesce(left(excluded.tecnico, 60), dispositivos.tecnico), cargo = coalesce(left(excluded.cargo, 60), dispositivos.cargo),
    instalada = dispositivos.instalada or excluded.instalada, version = excluded.version, plataforma = excluded.plataforma,
    escenario = excluded.escenario, ultima = now(), aperturas = dispositivos.aperturas + case when p_apertura then 1 else 0 end;
  insert into aperturas_dia (id, dia, aperturas) values (p_id, (now() at time zone 'America/Managua')::date, case when p_apertura then 1 else 0 end)
  on conflict (id, dia) do update set aperturas = aperturas_dia.aperturas + case when p_apertura then 1 else 0 end;
  select bloqueado, alcance, cosecha, calidad, coordinador into b, a, c, q, k from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false), 'alcance', a, 'cosecha', coalesce(c, false), 'calidad', coalesce(q, false), 'coordinador', coalesce(k, false));
end $$;

-- El panel devuelve también la columna nueva.
create or replace function public.panel_dispositivos(p_clave text)
returns setof dispositivos language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  return query select * from dispositivos order by ultima desc;
end $$;

-- Dar o quitar el permiso de Coordinador de cosecha (solo con la clave del panel).
create or replace function public.admin_coordinador(p_clave text, p_id text, p_coordinador boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  update dispositivos set coordinador = coalesce(p_coordinador, false) where id = p_id;
end $$;

-- Guardar cambios del programa: solo un teléfono coordinador (no suspendido) o el administrador con la clave del panel.
-- Repetir un envío no duplica nada (cada cambio trae su propio uid).
create or replace function public.cos_enviar(p_id text, p_clave text, p_eventos jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare ok boolean; e jsonb; m bigint;
begin
  select coordinador and not bloqueado into ok from dispositivos where id = p_id;
  if not coalesce(ok, false) and not coalesce(_admin_ok(p_clave), false) then raise exception 'sin permiso de coordinador'; end if;
  if p_eventos is null or jsonb_typeof(p_eventos) <> 'array' or jsonb_array_length(p_eventos) > 300 then raise exception 'cambios no válidos'; end if;
  for e in select value from jsonb_array_elements(p_eventos) loop
    if length(coalesce(e->>'uid', '')) between 8 and 64
       and e->>'tipo' in ('meta', 'cap', 'dia', 'inicio', 'lote', 'bascula', 'parada', 'causa', 'anular')
       and jsonb_typeof(e->'datos') = 'object' and length((e->'datos')::text) <= 4000 then
      insert into cos_eventos (uid, dispositivo, tipo, datos) values (e->>'uid', left(p_id, 64), e->>'tipo', e->'datos') on conflict (uid) do nothing;
    end if;
  end loop;
  select coalesce(max(n), 0) into m from cos_eventos;
  return m;
end $$;

-- Leer los cambios del programa desde el último que tiene el teléfono: teléfonos con Cosecha o Coordinador, o el administrador.
create or replace function public.cos_leer(p_id text, p_clave text, p_desde bigint)
returns table (n bigint, uid text, tipo text, datos jsonb, creado timestamptz) language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  select (d.cosecha or d.coordinador) and not d.bloqueado into ok from dispositivos d where d.id = p_id;
  if not coalesce(ok, false) and not coalesce(_admin_ok(p_clave), false) then raise exception 'sin permiso de cosecha'; end if;
  return query select e.n, e.uid, e.tipo, e.datos, e.creado from cos_eventos e where e.n > coalesce(p_desde, 0) order by e.n limit 5000;
end $$;

revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
revoke all on function public.panel_dispositivos(text) from public;
revoke all on function public.admin_coordinador(text, text, boolean) from public;
revoke all on function public.cos_enviar(text, text, jsonb) from public;
revoke all on function public.cos_leer(text, text, bigint) from public;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.panel_dispositivos(text) to anon, authenticated;
grant execute on function public.admin_coordinador(text, text, boolean) to anon, authenticated;
grant execute on function public.cos_enviar(text, text, jsonb) to anon, authenticated;
grant execute on function public.cos_leer(text, text, bigint) to anon, authenticated;
