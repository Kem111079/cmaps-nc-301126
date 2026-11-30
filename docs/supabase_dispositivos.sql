-- CASUR Maps · registro de teléfonos (en línea / instalados) para el administrador.
-- Pegar completo en Supabase → SQL Editor → Run. Antes, cambie MI-CLAVE-ADMIN (última línea) por una clave
-- larga que solo usted conozca: es la que la app pedirá para ver el panel. No es el PIN de la app.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.dispositivos (
  id          text primary key,            -- identificador anónimo y aleatorio de cada teléfono
  tecnico     text,                         -- nombre puesto en Ajustes (si lo puso)
  instalada   boolean default false,        -- abierta como app instalada (pantalla de inicio)
  version     text,
  plataforma  text,                         -- Android, iPhone, iPad, Windows…
  escenario   text,
  primera     timestamptz default now(),    -- primera vez que se vio
  ultima      timestamptz default now(),    -- último aviso (en línea si es reciente)
  aperturas   integer default 1
);
alter table public.dispositivos enable row level security;   -- sin políticas: nadie la lee ni escribe directo

create table if not exists public.admin_clave (hash text primary key);
alter table public.admin_clave enable row level security;

-- Aviso de cada teléfono (cada 2 minutos con la app abierta). Solo puede crear o actualizar su propia fila.
create or replace function public.latido(p_id text, p_tecnico text, p_instalada boolean, p_version text, p_plataforma text, p_escenario text, p_apertura boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_id is null or length(p_id) < 12 or length(p_id) > 64 then return; end if;
  insert into dispositivos (id, tecnico, instalada, version, plataforma, escenario)
  values (p_id, left(p_tecnico, 60), coalesce(p_instalada, false), left(p_version, 20), left(p_plataforma, 30), left(p_escenario, 10))
  on conflict (id) do update set
    tecnico = left(excluded.tecnico, 60), instalada = dispositivos.instalada or excluded.instalada,
    version = excluded.version, plataforma = excluded.plataforma, escenario = excluded.escenario,
    ultima = now(), aperturas = dispositivos.aperturas + case when p_apertura then 1 else 0 end;
end $$;

-- Panel del administrador: devuelve los teléfonos solo con la clave correcta.
create or replace function public.panel_dispositivos(p_clave text)
returns setof dispositivos language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from admin_clave where hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex')) then
    raise exception 'clave incorrecta';
  end if;
  return query select * from dispositivos order by ultima desc;
end $$;

revoke all on function public.latido(text, text, boolean, text, text, text, boolean) from public;
revoke all on function public.panel_dispositivos(text) from public;
grant execute on function public.latido(text, text, boolean, text, text, text, boolean) to anon, authenticated;
grant execute on function public.panel_dispositivos(text) to anon, authenticated;

-- Clave del administrador (cámbiela antes de ejecutar):
insert into public.admin_clave values (encode(extensions.digest('MI-CLAVE-ADMIN', 'sha256'), 'hex')) on conflict do nothing;
