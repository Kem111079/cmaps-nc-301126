-- CASUR Maps · v2 del registro de teléfonos: cargo, bloqueo por el administrador e historial diario.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después del script anterior). No pide la clave de nuevo.

alter table public.dispositivos add column if not exists cargo text;
alter table public.dispositivos add column if not exists bloqueado boolean default false;

create table if not exists public.aperturas_dia (
  id text not null, dia date not null, aperturas integer default 0,
  primary key (id, dia)
);
alter table public.aperturas_dia enable row level security;

-- El aviso ahora también lleva el cargo y responde si el teléfono está bloqueado.
drop function if exists public.latido(text, text, boolean, text, text, text, boolean);
create or replace function public.latido(p_id text, p_tecnico text, p_cargo text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns json language plpgsql security definer set search_path = public as $$
declare b boolean;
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
  select bloqueado into b from dispositivos where id = p_id;
  return json_build_object('bloqueado', coalesce(b, false));
end $$;

create or replace function public._admin_ok(p_clave text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (select 1 from admin_clave where hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex'));
$$;

-- Bloquear o desbloquear un teléfono (solo con la clave del panel).
create or replace function public.admin_bloquear(p_clave text, p_id text, p_bloquear boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  update dispositivos set bloqueado = coalesce(p_bloquear, false) where id = p_id;
end $$;

-- Historial de los últimos 30 días: teléfonos activos y aperturas por día.
create or replace function public.panel_aperturas(p_clave text)
returns table (dia date, telefonos bigint, aperturas bigint) language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  return query select a.dia, count(*)::bigint, sum(a.aperturas)::bigint from aperturas_dia a
    where a.dia >= (now() at time zone 'America/Managua')::date - 29 group by a.dia order by a.dia;
end $$;

revoke all on function public.latido(text, text, text, boolean, text, text, text, boolean) from public;
revoke all on function public._admin_ok(text) from public;
revoke all on function public.admin_bloquear(text, text, boolean) from public;
revoke all on function public.panel_aperturas(text) from public;
grant execute on function public.latido(text, text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.admin_bloquear(text, text, boolean) to anon, authenticated;
grant execute on function public.panel_aperturas(text) to anon, authenticated;
