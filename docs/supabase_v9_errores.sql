-- CASUR Maps · v9: errores de la app en campo (auditoría de diciembre 2026).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v8). Se puede volver a correr sin daño.
-- Qué hace:
--   1. Crea la tabla app_errores: cuando la app falla en un teléfono, anota el mensaje y lo manda junto con el aviso de uso.
--   2. Solo los teléfonos registrados (y no suspendidos) pueden mandar errores, hasta 100 por día cada uno.
--   3. El panel de Usuarios muestra los errores de los últimos 7 días (con la clave del panel).
--   4. Los errores de más de 60 días se borran solos.
-- No guarda datos de los lotes ni lo que escriben los técnicos: solo el texto del error, en qué parte de la app y la versión.

create table if not exists public.app_errores (
  id bigserial primary key,
  dispositivo text not null,
  tecnico text,
  version text,
  mensaje text not null,
  donde text,
  veces int not null default 1,
  creado timestamptz not null default now()
);
create index if not exists app_errores_creado on public.app_errores (creado);
create index if not exists app_errores_disp on public.app_errores (dispositivo, creado);
alter table public.app_errores enable row level security;
revoke all on public.app_errores from public, anon, authenticated;

-- Recibir los errores de un teléfono: [{m: mensaje, w: dónde, v: versión, n: veces}], hasta 20 por envío.
create or replace function public.app_errores_enviar(p_id text, p_errores jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare e jsonb; n int := 0; dia int; tec text; ok boolean;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9-]{12,64}$' then return 0; end if;
  if p_errores is null or jsonb_typeof(p_errores) <> 'array' then return 0; end if;
  select not bloqueado, tecnico into ok, tec from dispositivos where id = p_id;
  if not coalesce(ok, false) then return 0; end if;
  select count(*) into dia from app_errores where dispositivo = p_id and creado > now() - interval '1 day';
  for e in select value from jsonb_array_elements(p_errores) limit 20 loop
    exit when dia >= 100;
    if jsonb_typeof(e) = 'object' and jsonb_typeof(e->'m') = 'string' and length(e->>'m') > 0 then
      insert into app_errores (dispositivo, tecnico, version, mensaje, donde, veces)
      values (p_id, left(tec, 60), left(case when jsonb_typeof(e->'v') = 'string' then e->>'v' end, 20), left(e->>'m', 300),
        left(case when jsonb_typeof(e->'w') = 'string' then e->>'w' end, 200),
        case when jsonb_typeof(e->'n') = 'number' then least(greatest((e->>'n')::numeric, 1), 100000)::int else 1 end);
      n := n + 1; dia := dia + 1;
    end if;
  end loop;
  delete from app_errores where creado < now() - interval '60 days';
  return n;
end $$;

-- Errores de los últimos días agrupados por mensaje (solo con la clave del panel).
create or replace function public.panel_errores(p_clave text, p_dias int default 7)
returns table (mensaje text, donde text, version text, telefonos bigint, veces bigint, ultimo timestamptz, tecnicos text)
language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  return query
    select e.mensaje, e.donde, max(e.version), count(distinct e.dispositivo), sum(e.veces)::bigint, max(e.creado),
           left(string_agg(distinct coalesce(e.tecnico, 'Sin nombre'), ', '), 200)
    from app_errores e
    where e.creado > now() - make_interval(days => least(greatest(coalesce(p_dias, 7), 1), 60))
    group by e.mensaje, e.donde
    order by max(e.creado) desc
    limit 100;
end $$;

revoke all on function public.app_errores_enviar(text, jsonb) from public;
revoke all on function public.panel_errores(text, int) from public;
grant execute on function public.app_errores_enviar(text, jsonb) to anon, authenticated;
grant execute on function public.panel_errores(text, int) to anon, authenticated;
