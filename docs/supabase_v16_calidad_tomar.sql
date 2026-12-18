-- CASUR Maps · v16: tomar una evaluación en equipo cuando el responsable perdió el teléfono.
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después del script v15). Se puede volver a correr sin daño.
-- Qué hace:
--   1. Si el responsable de una despoblación en equipo no se conecta hace 2 horas o más, cualquiera del equipo puede
--      «Tomar la evaluación»: pasa a ser el responsable y le llegan las muestras de todos (también las del anterior).
--   2. Cuando el responsable anterior vuelve a tener señal, su teléfono se entera y sigue como ayudante: sus muestras siguen llegando.
--   3. El responsable anterior ya no puede cerrar ni descartar el equipo: si lo intenta, recibe «tomada» (y su teléfono le avisa).
-- Usa las tablas y los límites de la v15. Ningún resultado devuelve el identificador del teléfono.
-- Al final revisa que las funciones internas no se puedan llamar desde afuera («funciones_internas_abiertas» debe salir 0).

-- Tomar la evaluación: solo un miembro del equipo, con el equipo abierto y el responsable sin conectarse hace 2 horas o más.
create or replace function public.cal_comp_tomar(p_id text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c cal_comp; m cal_comp_miembro; v_ult timestamptz; v_mal int; hoy date := (now() at time zone 'utc')::date;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if _cal_comp_cuenta(p_id) then raise exception 'tope'; end if;
  select comp_mal into v_mal from cal_cuota where dispositivo = p_id and dia = hoy;
  if coalesce(v_mal, 0) >= 20 then return jsonb_build_object('error', 'intentos'); end if;
  -- Un teléfono a la vez por equipo (el mismo candado de la v15): dos que toman al mismo tiempo no quedan los dos de responsable.
  perform pg_advisory_xact_lock(hashtext('casur_cal_comp:' || upper(coalesce(p_codigo, ''))));
  select * into c from cal_comp where codigo = upper(coalesce(p_codigo, ''));
  if not found then return _cal_comp_mal(p_id); end if;
  select * into m from cal_comp_miembro where codigo = c.codigo and dispositivo = p_id;
  if not found then return _cal_comp_mal(p_id); end if; -- igual que un código equivocado: no dice si el equipo existe
  if c.cerrada is not null then return jsonb_build_object('error', 'cerrada'); end if;
  if c.expira < now() then return jsonb_build_object('error', 'vencida'); end if;
  if c.dueno <> p_id then
    select ult into v_ult from cal_comp_miembro where codigo = c.codigo and dispositivo = c.dueno;
    if v_ult is not null and v_ult > now() - interval '2 hours' then
      return jsonb_build_object('error', 'lider_activo', 'hace', greatest(0, round(extract(epoch from now() - v_ult)))::int);
    end if;
    update cal_comp set dueno_ant = c.dueno, dueno = p_id, t = now(), expira = greatest(expira, now() + interval '1 day')
      where codigo = c.codigo returning * into c;
  end if;
  update cal_comp_miembro set ult = now(), listo = false where codigo = c.codigo and dispositivo = p_id;
  return jsonb_build_object('ok', true, 'codigo', c.codigo, 'cab', c.cab, 'cab_rev', c.cab_rev, 'letra', m.letra,
    'lider', (select nombre from cal_comp_miembro where codigo = c.codigo and dispositivo = c.dueno), 'miembros', _cal_comp_miembros(c.codigo, p_id));
end $$;

-- Cerrar (igual que en la v15) y, si otro tomó la evaluación, el responsable anterior recibe «tomada» en vez de cerrar el equipo
-- (antes contaba como código equivocado). Así un descarte del anterior no le cierra el equipo al nuevo responsable.
create or replace function public.cal_comp_cerrar(p_id text, p_codigo text, p_eval_id text default null, p_descartar boolean default false, p_n bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c cal_comp;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_eval_id is not null and p_eval_id !~ '^[A-Za-z0-9_-]{4,40}$' then raise exception 'datos no validos'; end if;
  if _cal_comp_cuenta(p_id) then raise exception 'tope'; end if;
  perform pg_advisory_xact_lock(hashtext('casur_cal_comp:' || upper(coalesce(p_codigo, ''))));
  select * into c from cal_comp where codigo = upper(coalesce(p_codigo, ''));
  if not found then return _cal_comp_mal(p_id); end if;
  if c.dueno <> p_id then
    if exists (select 1 from cal_comp_miembro where codigo = c.codigo and dispositivo = p_id) then
      return jsonb_build_object('error', 'tomada', 'lider', (select nombre from cal_comp_miembro where codigo = c.codigo and dispositivo = c.dueno),
        'cerrada', c.cerrada is not null);
    end if;
    return _cal_comp_mal(p_id); -- solo el responsable
  end if;
  if c.cerrada is null then
    update cal_comp set cerrada = now(), t = now(), descartada = coalesce(p_descartar, false), eval_final = p_eval_id where codigo = c.codigo;
    -- Las que llegaron después de lo último que vio el responsable no entraron en la evaluación: quedan «tarde» y su autor se entera.
    if p_n is not null and not coalesce(p_descartar, false) then
      update cal_comp_est set tarde = true, n = nextval('cal_comp_n') where codigo = c.codigo and n > p_n and not borrada and not tarde and dispositivo <> p_id;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.cal_comp_tomar(text, text) from public;
revoke all on function public.cal_comp_cerrar(text, text, text, boolean, bigint) from public;
grant execute on function public.cal_comp_tomar(text, text) to anon, authenticated;
grant execute on function public.cal_comp_cerrar(text, text, text, boolean, bigint) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.cal_comp where cerrada is null and expira > now()) as equipos_abiertos,
       (select count(*) from public.cal_comp where dueno_ant is not null) as evaluaciones_tomadas,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
