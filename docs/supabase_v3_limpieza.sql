-- CASUR Maps · v3: quitar teléfonos de la lista desde el panel y limpiar los registros de pruebas.
-- Pegar completo en Supabase → SQL Editor → Run.

create or replace function public.admin_borrar(p_clave text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not _admin_ok(p_clave) then raise exception 'clave incorrecta'; end if;
  delete from aperturas_dia where id = p_id;
  delete from dispositivos where id = p_id;
end $$;
revoke all on function public.admin_borrar(text, text) from public;
grant execute on function public.admin_borrar(text, text) to anon, authenticated;

-- Limpieza: registros creados por las pruebas automáticas y teléfonos sin nombre.
delete from public.aperturas_dia where id in (select id from public.dispositivos where tecnico is null or tecnico in ('Prueba Automática', 'Juan Pérez'));
delete from public.dispositivos where tecnico is null or tecnico in ('Prueba Automática', 'Juan Pérez');

-- Para revisar lo que queda:
select tecnico, cargo, plataforma, version, ultima from public.dispositivos order by ultima desc;
