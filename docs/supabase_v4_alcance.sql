-- CASUR Maps · v4: zonas y fincas que puede ver cada teléfono (lo elige el administrador en el panel de Usuarios).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1, v2 y v3).
-- alcance = null → ve todo. alcance = {"zonas": ["1-Sur"], "fincas": ["San Jerónimo"]} → solo esas zonas y fincas.

alter table public.dispositivos add column if not exists alcance jsonb;

-- El aviso de cada teléfono ahora responde también qué puede ver.
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean; a jsonb;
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
  select bloqueado, alcance into b, a from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false), 'alcance', a);
end $$;

-- El panel devuelve también la columna nueva.
create or replace function public.panel_dispositivos(p_clave text)
returns setof dispositivos language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  return query select * from dispositivos order by ultima desc;
end $$;

-- Guardar lo que puede ver un teléfono (solo con la clave del panel). null o vacío = todo.
create or replace function public.admin_alcance(p_clave text, p_id text, p_alcance jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  update dispositivos set alcance = case
    when p_alcance is null or jsonb_typeof(p_alcance) <> 'object'
      or (coalesce(jsonb_array_length(p_alcance->'zonas'), 0) = 0 and coalesce(jsonb_array_length(p_alcance->'fincas'), 0) = 0) then null
    else jsonb_build_object('zonas', coalesce(p_alcance->'zonas', '[]'::jsonb), 'fincas', coalesce(p_alcance->'fincas', '[]'::jsonb)) end
  where id = p_id;
end $$;

revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
revoke all on function public.panel_dispositivos(text) from public;
revoke all on function public.admin_alcance(text, text, jsonb) from public;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.panel_dispositivos(text) to anon, authenticated;
grant execute on function public.admin_alcance(text, text, jsonb) to anon, authenticated;
