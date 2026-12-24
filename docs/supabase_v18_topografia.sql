-- CASUR Maps · v18: permiso de Topografía (curvas de nivel en el mapa).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v17). Se puede volver a correr sin daño.
-- Qué hace:
--   1. En el panel de Usuarios se le puede dar «Topografía» a un teléfono (con la clave del panel).
--   2. Ese teléfono ve en «Capas» la opción «Curvas de nivel». Los demás no la ven ni descargan las curvas.
-- No cambia nada de Cosecha ni de Calidad. Al final muestra cuántos teléfonos tienen Topografía.

alter table public.dispositivos add column if not exists topografia boolean not null default false;

-- Dar o quitar Topografía (solo con la clave del panel).
create or replace function public.admin_topografia(p_clave text, p_id text, p_valor boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  update dispositivos set topografia = coalesce(p_valor, false) where id = p_id;
end $$;

-- latido: igual que en v12, y además le dice al teléfono si tiene Topografía.
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean; a jsonb; c boolean; q boolean; k boolean; qa boolean; tp boolean;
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
  select bloqueado, alcance, cosecha, calidad, coordinador, calidad_admin, topografia into b, a, c, q, k, qa, tp from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false), 'alcance', a, 'cosecha', coalesce(c, false), 'calidad', coalesce(q, false),
    'coordinador', coalesce(k, false), 'calidad_admin', coalesce(qa, false) and not coalesce(b, false),
    'topografia', coalesce(tp, false) and not coalesce(b, false));
end $$;

revoke all on function public.admin_topografia(text, text, boolean) from public;
revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
grant execute on function public.admin_topografia(text, text, boolean) to anon, authenticated;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.dispositivos where topografia) as telefonos_con_topografia,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
