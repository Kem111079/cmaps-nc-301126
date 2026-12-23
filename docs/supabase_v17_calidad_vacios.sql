-- CASUR Maps · v17: en la despoblación en equipo, cada muestra viaja con sus vacíos (metros y punto del GPS de cada uno).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después del script v16). Se puede volver a correr sin daño.
-- Qué hace:
--   1. La muestra acepta la lista «vac»: hasta 80 vacíos, cada uno [metros, metros desde el inicio, lat, lng].
--   2. Sube el tamaño permitido de una muestra de 700 a 4000 caracteres (la lista de vacíos ocupa lugar).
--      Lo demás de la muestra sigue con el límite de 700; una lista de vacíos que no sirve se quita y la muestra entra igual.
-- Sin este script el equipo funciona como antes: llega el total de vacíos de cada muestra, pero no el punto de cada vacío.
-- Al final revisa que las funciones internas no se puedan llamar desde afuera («funciones_internas_abiertas» debe salir 0).

alter table public.cal_comp_est drop constraint if exists cal_comp_est_fila_check;
alter table public.cal_comp_est add constraint cal_comp_est_fila_check check (length(fila::text) <= 4000);

-- Uso interno: deja en la muestra solo lo que se usa (valor, hora, ubicación, largo, medición con GPS y vacíos). null si no sirve.
create or replace function public._cal_comp_fila(f jsonb, p_letra text)
returns jsonb language plpgsql immutable security definer set search_path = public as $$
declare x jsonb; v text; n numeric; vac jsonb;
begin
  if f is null or jsonb_typeof(f) <> 'object' or jsonb_typeof(f -> 'v') <> 'object' then return null; end if;
  v := f -> 'v' ->> 'v';
  if v is null or v !~ '^[0-9]{1,4}([.,][0-9]{1,3})?$' then return null; end if;
  n := replace(v, ',', '.')::numeric; if n < 0 or n > 1000 then return null; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into x from jsonb_each(f)
    where key in ('t', 'lat', 'lng', 'acc', 'ge', 'o', 'largo', 'med');
  x := x || jsonb_build_object('v', jsonb_build_object('v', v), 'de', p_letra);
  if length(x::text) > 700 then return null; end if;
  -- Los vacíos: una lista de hasta 80, cada uno una lista corta de números. Si no cumple, la muestra entra sin ellos.
  vac := f -> 'vac';
  if vac is not null and jsonb_typeof(vac) = 'array' and jsonb_array_length(vac) between 1 and 80 and length(vac::text) <= 3200
     and not exists (select 1 from jsonb_array_elements(vac) e where jsonb_typeof(e) <> 'array' or jsonb_array_length(e) not between 2 and 4
                       or exists (select 1 from jsonb_array_elements(e) y where jsonb_typeof(y) <> 'number')) then
    x := x || jsonb_build_object('vac', vac);
  end if;
  return x;
end $$;
revoke all on function public._cal_comp_fila(jsonb, text) from public, anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.cal_comp_est where fila ? 'vac') as muestras_con_vacios,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
