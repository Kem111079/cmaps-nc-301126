-- CASUR Maps · v10: avisos del administrador a los teléfonos.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v9). Se puede volver a correr sin daño.
-- Qué hace:
--   1. El administrador escribe un aviso en el panel de Usuarios y elige a quién va: a un teléfono, a los que están en línea o a todos.
--   2. Cada teléfono recibe sus avisos junto con el aviso de uso (cada 2 minutos con la app abierta) y los muestra hasta que el técnico toca «Leído».
--   3. El panel muestra cuántos teléfonos recibieron y leyeron cada aviso, y a quién le falta leerlo.
--   4. El administrador puede quitar un aviso; los que no lo habían leído dejan de verlo.
--   5. Los avisos de más de 90 días se borran solos.
-- Los técnicos no pueden responder ni escribirse entre ellos, y ningún teléfono ve la lista de usuarios.

create table if not exists public.avisos (
  id bigserial primary key,
  texto text not null,
  creado timestamptz not null default now()
);
create table if not exists public.avisos_dest (
  aviso bigint not null references public.avisos (id) on delete cascade,
  dispositivo text not null references public.dispositivos (id) on delete cascade,
  entregado timestamptz,   -- el teléfono ya lo bajó
  leido timestamptz,       -- el técnico tocó «Leído»
  primary key (aviso, dispositivo)
);
create index if not exists avisos_dest_pend on public.avisos_dest (dispositivo) where leido is null;
create index if not exists avisos_creado on public.avisos (creado);
alter table public.avisos enable row level security;
alter table public.avisos_dest enable row level security;
revoke all on public.avisos from public, anon, authenticated;
revoke all on public.avisos_dest from public, anon, authenticated;

-- Enviar un aviso a los teléfonos de la lista (solo con la clave del panel). Devuelve a cuántos teléfonos va.
create or replace function public.admin_aviso_enviar(p_clave text, p_ids text[], p_texto text)
returns int language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_texto, '')); a bigint; n int;
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  if length(t) = 0 or length(t) > 500 then raise exception 'el aviso debe tener entre 1 y 500 letras'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 2000 then raise exception 'sin destinatarios'; end if;
  delete from avisos v where v.creado < now() - interval '90 days';
  insert into avisos (texto) values (t) returning avisos.id into a;
  insert into avisos_dest (aviso, dispositivo)
    select a, d.id from dispositivos d where d.id = any (p_ids) and not coalesce(d.bloqueado, false);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'sin destinatarios'; end if;
  return n;
end $$;

-- Quitar un aviso (solo con la clave del panel): los teléfonos que no lo habían leído dejan de verlo.
create or replace function public.admin_aviso_borrar(p_clave text, p_aviso bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  delete from avisos v where v.id = p_aviso;
end $$;

-- Avisos enviados en los últimos 30 días, con cuántos los recibieron y leyeron (solo con la clave del panel).
create or replace function public.panel_avisos(p_clave text)
returns table (id bigint, texto text, creado timestamptz, destinatarios bigint, entregados bigint, leidos bigint, faltan text)
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(_admin_ok(p_clave), false) then raise exception 'clave incorrecta'; end if;
  return query
    select v.id, v.texto, v.creado, count(*)::bigint, count(x.entregado)::bigint, count(x.leido)::bigint,
           left(string_agg(coalesce(d.tecnico, 'Sin nombre'), ', ' order by d.tecnico) filter (where x.leido is null), 300)
    from avisos v join avisos_dest x on x.aviso = v.id join dispositivos d on d.id = x.dispositivo
    where v.creado > now() - interval '30 days'
    group by v.id, v.texto, v.creado
    order by v.creado desc
    limit 30;
end $$;

-- Lo que le toca leer a un teléfono: sus avisos sin leer de los últimos 30 días. Al bajarlos quedan como entregados.
create or replace function public.avisos_leer(p_id text)
returns table (id bigint, texto text, creado timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9-]{12,64}$' then return; end if;
  if not exists (select 1 from dispositivos d where d.id = p_id and not coalesce(d.bloqueado, false)) then return; end if;
  update avisos_dest x set entregado = now() where x.dispositivo = p_id and x.leido is null and x.entregado is null;
  return query
    select v.id, v.texto, v.creado
    from avisos v join avisos_dest x on x.aviso = v.id
    where x.dispositivo = p_id and x.leido is null and v.creado > now() - interval '30 days'
    order by v.creado
    limit 20;
end $$;

-- El técnico tocó «Leído»: un teléfono solo puede marcar sus propios avisos.
create or replace function public.avisos_leido(p_id text, p_avisos bigint[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9-]{12,64}$' or p_avisos is null or coalesce(array_length(p_avisos, 1), 0) > 200 then return 0; end if;
  update avisos_dest x set leido = now(), entregado = coalesce(x.entregado, now())
    where x.dispositivo = p_id and x.aviso = any (p_avisos) and x.leido is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.admin_aviso_enviar(text, text[], text) from public;
revoke all on function public.admin_aviso_borrar(text, bigint) from public;
revoke all on function public.panel_avisos(text) from public;
revoke all on function public.avisos_leer(text) from public;
revoke all on function public.avisos_leido(text, bigint[]) from public;
grant execute on function public.admin_aviso_enviar(text, text[], text) to anon, authenticated;
grant execute on function public.admin_aviso_borrar(text, bigint) to anon, authenticated;
grant execute on function public.panel_avisos(text) to anon, authenticated;
grant execute on function public.avisos_leer(text) to anon, authenticated;
grant execute on function public.avisos_leido(text, bigint[]) to anon, authenticated;
