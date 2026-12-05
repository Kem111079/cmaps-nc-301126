-- CASUR Maps · v8: refuerzo de seguridad (auditoría de diciembre 2026).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v7). Se puede volver a correr sin daño.
-- Qué hace:
--   1. El aviso de cada teléfono (latido) solo acepta identificadores con letras, números y guiones.
--   2. Borra los registros de teléfonos con identificadores raros (si alguien intentó meter texto o código).
--   3. Los cambios del programa de cosecha se revisan campo por campo antes de guardarlos (fechas, lotes, números, largos).
--   4. Dos envíos al mismo tiempo se guardan en fila (no se mezclan los números de orden).
--   5. Nadie puede llamar la función que revisa la clave del panel ni leer las tablas directo: solo las funciones de la app.
-- Al final muestra cuántas claves de panel hay y si todavía existe la clave de ejemplo «MI-CLAVE-ADMIN» (no la borra: eso lo decide usted).

-- 1. latido: igual que en v7, pero rechaza identificadores con caracteres raros.
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean; a jsonb; c boolean; q boolean; k boolean;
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
  select bloqueado, alcance, cosecha, calidad, coordinador into b, a, c, q, k from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false), 'alcance', a, 'cosecha', coalesce(c, false), 'calidad', coalesce(q, false), 'coordinador', coalesce(k, false));
end $$;

-- 2. Limpieza de identificadores raros (la app siempre usa letras, números y guiones).
delete from public.aperturas_dia where id !~ '^[A-Za-z0-9-]{12,64}$';
delete from public.dispositivos where id !~ '^[A-Za-z0-9-]{12,64}$';

-- 3. Revisión de cada cambio del programa. Devuelve true solo si todos los campos tienen la forma esperada.
create or replace function public._cos_valido(p_tipo text, d jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare k text; v jsonb; tx text;
begin
  if jsonb_typeof(d) <> 'object' then return false; end if;
  for k, v in select key, value from jsonb_each(d) loop
    tx := case when jsonb_typeof(v) = 'string' then v #>> '{}' else null end;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if k in ('fecha') then if coalesce(tx, '') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    elsif k = 'fin' and p_tipo = 'lote' then if coalesce(tx, '') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    elsif k in ('ini', 'fin') then if coalesce(tx, '') !~ '^\d{2}:\d{2}$' then return false; end if;
    elsif k = 'cod' then if coalesce(tx, '') !~ '^[A-Za-z0-9._-]{1,20}$' then return false; end if;
    elsif k in ('f', 'frente') then if coalesce(tx, '') !~ '^[A-Za-z0-9.*_ -]{0,20}$' then return false; end if;
    elsif k in ('t', 'tv', 'horas', 'ton', 'ord', 'v') then if jsonb_typeof(v) <> 'number' then return false; end if;
    elsif k in ('fuera', 'borrar', 'quitar') then if jsonb_typeof(v) <> 'boolean' then return false; end if;
    elsif k = 'id' then if coalesce(tx, '') !~ '^[A-Za-z0-9-]{4,64}$' then return false; end if;
    elsif k in ('motivo', 'causa', 'nombre', 'por') then if tx is null or length(tx) > 80 then return false; end if;
    elsif k = 'nota' then if tx is null or length(tx) > 300 then return false; end if;
    elsif k = 'ts' then if tx is null or length(tx) > 40 then return false; end if;
    else return false; -- campo desconocido
    end if;
  end loop;
  return case p_tipo
    when 'meta' then true
    when 'cap' then d ? 'f'
    when 'dia' then d ? 'f' and d ? 'fecha'
    when 'inicio' then d ? 'f'
    when 'lote' then d ? 'cod'
    when 'bascula' then d ? 'cod' and d ? 'fecha'
    when 'parada' then d ? 'id'
    when 'causa' then d ? 'nombre'
    when 'anular' then true
    else false end;
end $$;

-- 4. cos_enviar: igual que en v7, con la revisión de campos y un candado para que dos envíos no se crucen.
create or replace function public.cos_enviar(p_id text, p_clave text, p_eventos jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare ok boolean; e jsonb; m bigint;
begin
  select coordinador and not bloqueado into ok from dispositivos where id = p_id;
  if not coalesce(ok, false) and not coalesce(_admin_ok(p_clave), false) then raise exception 'sin permiso de coordinador'; end if;
  if p_eventos is null or jsonb_typeof(p_eventos) <> 'array' or jsonb_array_length(p_eventos) > 300 then raise exception 'cambios no válidos'; end if;
  perform pg_advisory_xact_lock(hashtext('casur_cos_eventos'));
  for e in select value from jsonb_array_elements(p_eventos) loop
    if coalesce(e->>'uid', '') ~ '^[A-Za-z0-9-]{8,64}$'
       and e->>'tipo' in ('meta', 'cap', 'dia', 'inicio', 'lote', 'bascula', 'parada', 'causa', 'anular')
       and jsonb_typeof(e->'datos') = 'object' and length((e->'datos')::text) <= 4000
       and _cos_valido(e->>'tipo', e->'datos') then
      insert into cos_eventos (uid, dispositivo, tipo, datos) values (e->>'uid', left(p_id, 64), e->>'tipo', e->'datos') on conflict (uid) do nothing;
    end if;
  end loop;
  select coalesce(max(n), 0) into m from cos_eventos;
  return m;
end $$;

-- 5. Permisos: las tablas y la revisión de la clave solo se usan desde adentro de las funciones.
revoke all on function public._admin_ok(text) from public, anon, authenticated;
revoke all on function public._cos_valido(text, jsonb) from public, anon, authenticated;
revoke all on public.dispositivos from public, anon, authenticated;
revoke all on public.admin_clave from public, anon, authenticated;
revoke all on public.aperturas_dia from public, anon, authenticated;
revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
revoke all on function public.cos_enviar(text, text, jsonb) from public;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.cos_enviar(text, text, jsonb) to anon, authenticated;

-- Revisión (solo lectura): si «tiene_la_de_ejemplo» sale true, ponga una clave propia (como en el primer script) y borre la de ejemplo.
select count(*) as claves,
       coalesce(bool_or(hash = encode(extensions.digest('MI-CLAVE-ADMIN', 'sha256'), 'hex')), false) as tiene_la_de_ejemplo
from public.admin_clave;
