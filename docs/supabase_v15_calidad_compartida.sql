-- CASUR Maps · v15: despoblación en equipo (varios fiscales miden la misma evaluación, cada uno con su teléfono).
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez, después de los scripts v1 a v14). Se puede volver a correr sin daño.
-- Qué hace:
--   1. El fiscal que empieza la evaluación (el responsable) pide un código de 6 letras, por ejemplo K7M-Q2P, y lo comparte.
--   2. Los demás se suman con ese código (o desde la hoja de Calidad del lote) y cada uno anota sus muestras. Las muestras
--      de todos le llegan al responsable cuando hay señal; solo él guarda la evaluación, con sus fotos y su cierre.
--   3. Van el valor de cada muestra, su hora, su ubicación y el largo medido. No van fotos ni observaciones.
--   4. Cada teléfono solo cambia o quita sus propias muestras; el responsable además puede excluir una de otro.
--   5. Hasta 6 personas (letras A a F) y 100 muestras por evaluación. El código vence a los 3 días; lo de más de 21 días se borra.
--   6. Límite por teléfono y por día (llamadas, bytes y equipos nuevos) y un tope de 20 códigos equivocados por día, para que
--      nadie adivine códigos. Un código equivocado y uno de un equipo ajeno reciben la misma respuesta.
-- Ningún resultado devuelve el identificador del teléfono: solo el mismo alias de la v13 («tel»).
-- Al final muestra cuántos equipos hay abiertos y revisa que las funciones internas no se puedan llamar desde afuera.

create sequence if not exists public.cal_comp_n;
revoke all on sequence public.cal_comp_n from public, anon, authenticated;

create table if not exists public.cal_comp (
  codigo      text primary key check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'), -- sin I, O, 0 ni 1 (se confunden al dictarlo)
  dueno       text not null,                      -- teléfono del responsable (nunca sale de la base de datos)
  dueno_ant   text,                               -- el responsable anterior, si otro tomó la evaluación
  eval_id     text not null,                      -- identificador de la evaluación en el teléfono del responsable
  cod         text not null,                      -- lote
  fmt         text not null default 'despob',
  neval       text,                               -- 1.ª o 2.ª evaluación
  fecha       date,
  cab         jsonb not null default '{}'::jsonb check (length(cab::text) <= 1500), -- «Datos» del responsable (largo, área…)
  cab_rev     integer not null default 0,
  creada      timestamptz not null default now(),
  t           timestamptz not null default now(), -- último movimiento
  cerrada     timestamptz,                        -- el responsable la guardó o la descartó
  descartada  boolean not null default false,
  eval_final  text,                               -- id de la evaluación guardada
  expira      timestamptz not null default now() + interval '3 days'
);
create unique index if not exists cal_comp_dueno_eval on public.cal_comp (dueno, eval_id);
create index if not exists cal_comp_por_cod on public.cal_comp (cod, t);
alter table public.cal_comp enable row level security;   -- sin políticas: solo por las funciones de abajo
revoke all on public.cal_comp from public, anon, authenticated;

create table if not exists public.cal_comp_miembro (
  codigo      text not null references public.cal_comp (codigo) on delete cascade,
  dispositivo text not null,
  nombre      text not null default '' check (length(nombre) <= 60),
  letra       char(1) not null check (letra in ('A', 'B', 'C', 'D', 'E', 'F')),
  unido       timestamptz not null default now(),
  ult         timestamptz not null default now(), -- último contacto
  pend        smallint not null default 0,        -- muestras que tenía sin enviar
  listo       boolean not null default false,     -- entregó todo o salió del equipo
  tel         text generated always as (left(md5('casur-cal:' || dispositivo), 16)) stored,
  primary key (codigo, dispositivo),
  unique (codigo, letra)
);
alter table public.cal_comp_miembro enable row level security;
revoke all on public.cal_comp_miembro from public, anon, authenticated;

create table if not exists public.cal_comp_est (
  codigo      text not null references public.cal_comp (codigo) on delete cascade,
  sid         text not null check (sid ~ '^[a-z0-9]{8,20}$'), -- identificador de la muestra (lo pone el teléfono)
  dispositivo text not null,                      -- quién la anotó
  rv          integer not null default 1,         -- versión: solo entra una más nueva del mismo autor
  fila        jsonb not null check (length(fila::text) <= 700),
  borrada     boolean not null default false,
  quitada     boolean not null default false,     -- la excluyó el responsable
  tarde       boolean not null default false,     -- llegó después de guardada la evaluación
  n           bigint not null default nextval('public.cal_comp_n'), -- orden de llegada: cada teléfono pide «lo nuevo desde n»
  t           timestamptz not null default now(),
  primary key (codigo, sid)
);
create index if not exists cal_comp_est_por_n on public.cal_comp_est (codigo, n);
alter table public.cal_comp_est enable row level security;
revoke all on public.cal_comp_est from public, anon, authenticated;

-- Cuántas llamadas de equipo hizo cada teléfono en el día y cuántos códigos equivocados probó (la tabla es de la v13).
alter table public.cal_cuota add column if not exists comp integer not null default 0;
alter table public.cal_cuota add column if not exists comp_mal integer not null default 0;
alter table public.cal_cuota add column if not exists comp_bytes bigint not null default 0;
-- «Tomar la evaluación» llega con la app que la use (Entrega 3): mientras, nadie puede quedarse con un equipo ajeno.
drop function if exists public.cal_comp_tomar(text, text, text);

-- Uso interno: cuenta una llamada (y los bytes que trae); da true si pasó el tope del día (3000 llamadas u 8 MB).
drop function if exists public._cal_comp_cuenta(text);
drop function if exists public.cal_comp_cerrar(text, text, text, boolean);
create or replace function public._cal_comp_cuenta(p_id text, p_bytes integer default 0)
returns boolean language plpgsql security definer set search_path = public as $$
declare c int; b bigint; hoy date := (now() at time zone 'utc')::date;
begin
  insert into cal_cuota (dispositivo, dia, comp, comp_bytes) values (p_id, hoy, 1, greatest(coalesce(p_bytes, 0), 0))
    on conflict (dispositivo, dia) do update set comp = cal_cuota.comp + 1, comp_bytes = cal_cuota.comp_bytes + greatest(coalesce(p_bytes, 0), 0)
    returning comp, comp_bytes into c, b;
  return c > 3000 or b > 8000000;
end $$;

-- Uso interno: un código equivocado (o de un equipo ajeno). Se cuenta sin «raise», para que el conteo no se deshaga:
-- con 20 en el día, el teléfono ya no puede sumarse a nada hasta mañana. Siempre la misma respuesta: no dice si el código existe.
create or replace function public._cal_comp_mal(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update cal_cuota set comp_mal = comp_mal + 1 where dispositivo = p_id and dia = (now() at time zone 'utc')::date;
  return jsonb_build_object('error', 'codigo');
end $$;

-- Uso interno: deja en la muestra solo lo que se usa (valor, hora, ubicación, largo y medición con GPS). null si no sirve.
create or replace function public._cal_comp_fila(f jsonb, p_letra text)
returns jsonb language plpgsql immutable security definer set search_path = public as $$
declare x jsonb; v text; n numeric;
begin
  if f is null or jsonb_typeof(f) <> 'object' or jsonb_typeof(f -> 'v') <> 'object' then return null; end if;
  v := f -> 'v' ->> 'v';
  if v is null or v !~ '^[0-9]{1,4}([.,][0-9]{1,3})?$' then return null; end if;
  n := replace(v, ',', '.')::numeric; if n < 0 or n > 1000 then return null; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into x from jsonb_each(f)
    where key in ('t', 'lat', 'lng', 'acc', 'ge', 'o', 'largo', 'med');
  x := x || jsonb_build_object('v', jsonb_build_object('v', v), 'de', p_letra);
  if length(x::text) > 700 then return null; end if;
  return x;
end $$;

-- Uso interno: la lista de personas del equipo, con cuántas muestras tiene cada una y hace cuántos segundos dio señales.
create or replace function public._cal_comp_miembros(p_codigo text, p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('nombre', m.nombre, 'letra', m.letra, 'tel', m.tel, 'pend', m.pend, 'listo', m.listo,
      'hace', greatest(0, round(extract(epoch from now() - m.ult)))::int, 'lider', m.dispositivo = c.dueno, 'yo', m.dispositivo = p_id,
      'n', (select count(*) from cal_comp_est e where e.codigo = m.codigo and e.dispositivo = m.dispositivo and not e.borrada))
    order by m.letra), '[]'::jsonb)
  from cal_comp_miembro m join cal_comp c on c.codigo = m.codigo where m.codigo = p_codigo;
$$;

-- Equipos abiertos en un lote (de los últimos 3 días, hasta 5), para ofrecer «Sumarme» en la hoja de Calidad del lote.
create or replace function public.cal_comp_buscar(p_id text, p_cod text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_cod is null or length(p_cod) > 24 then raise exception 'datos no validos'; end if;
  if _cal_comp_cuenta(p_id) then return jsonb_build_object('tope', true, 'equipos', '[]'::jsonb); end if;
  return jsonb_build_object('equipos', coalesce((select jsonb_agg(q.j order by q.t desc) from (
    select c.t, jsonb_build_object('codigo', c.codigo, 'neval', c.neval, 'fecha', c.fecha, 'soy_lider', c.dueno = p_id,
      'yo', exists (select 1 from cal_comp_miembro m where m.codigo = c.codigo and m.dispositivo = p_id),
      'lider', (select m.nombre from cal_comp_miembro m where m.codigo = c.codigo and m.dispositivo = c.dueno),
      'personas', (select count(*) from cal_comp_miembro m where m.codigo = c.codigo),
      'muestras', (select count(*) from cal_comp_est e where e.codigo = c.codigo and not e.borrada),
      'hace', greatest(0, round(extract(epoch from now() - c.t)))::int) as j
    from cal_comp c
    where upper(c.cod) = upper(p_cod) and c.cerrada is null and c.expira > now() and c.creada > now() - interval '3 days'
    order by c.t desc limit 5) q), '[]'::jsonb));
end $$;

-- El responsable pide el código. Si ya lo pidió para esta evaluación, devuelve el mismo. {codigo, letra: 'A', expira, cerrada}
create or replace function public.cal_comp_crear(p_id text, p_eval_id text, p_cod text, p_fmt text, p_neval text, p_fecha text, p_cab jsonb, p_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare alf text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_cod text; v_ok text; c cal_comp; v_fecha date; i int; j int;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_eval_id is null or p_eval_id !~ '^[A-Za-z0-9_-]{4,40}$' or p_cod is null or length(p_cod) not between 1 and 24
     or coalesce(p_fmt, '') <> 'despob' or length(coalesce(p_neval, '')) > 30 or length(coalesce(p_nombre, '')) > 60
     or p_cab is null or jsonb_typeof(p_cab) <> 'object' or length(p_cab::text) > 1500 then raise exception 'datos no validos'; end if;
  if p_fecha ~ '^\d{4}-\d{2}-\d{2}$' then begin v_fecha := p_fecha::date; exception when others then v_fecha := null; end; end if;
  if _cal_comp_cuenta(p_id) then raise exception 'tope'; end if;
  delete from cal_comp where creada < now() - interval '21 days' or (cerrada is null and expira < now() - interval '10 days');
  if (select count(*) from cal_comp where dueno = p_id and creada > now() - interval '1 day' and eval_id <> p_eval_id) >= 30 then raise exception 'tope'; end if;
  select * into c from cal_comp where dueno = p_id and eval_id = p_eval_id;
  if not found then
    for i in 1..10 loop
      v_cod := ''; for j in 1..6 loop v_cod := v_cod || substr(alf, 1 + floor(random() * length(alf))::int, 1); end loop;
      insert into cal_comp (codigo, dueno, eval_id, cod, fmt, neval, fecha, cab)
        values (v_cod, p_id, p_eval_id, p_cod, p_fmt, nullif(p_neval, ''), v_fecha, p_cab)
        on conflict do nothing returning codigo into v_ok;
      exit when v_ok is not null;
      select * into c from cal_comp where dueno = p_id and eval_id = p_eval_id; -- la pidió otra llamada al mismo tiempo
      exit when found;
    end loop;
    if v_ok is null and c.codigo is null then raise exception 'sin codigo'; end if;
    if v_ok is not null then select * into c from cal_comp where codigo = v_ok; end if;
  end if;
  insert into cal_comp_miembro (codigo, dispositivo, nombre, letra) values (c.codigo, p_id, coalesce(p_nombre, ''), 'A')
    on conflict (codigo, dispositivo) do update set nombre = excluded.nombre, ult = now();
  return jsonb_build_object('codigo', c.codigo, 'letra', 'A', 'expira', c.expira, 'cerrada', c.cerrada is not null);
end $$;

-- Sumarse con el código. Devuelve los datos de la evaluación y la letra de este teléfono (la misma si ya estaba).
-- Errores (sin «raise», para que el intento quede contado): {error: codigo | intentos (20 códigos equivocados hoy) | cerrada | vencida | lleno (ya son 6)}.
create or replace function public.cal_comp_unir(p_id text, p_codigo text, p_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')); c cal_comp; v_letra text; v_mal int; v_o int;
  hoy date := (now() at time zone 'utc')::date;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if length(coalesce(p_nombre, '')) > 60 then raise exception 'datos no validos'; end if;
  if _cal_comp_cuenta(p_id) then raise exception 'tope'; end if; -- deja tomada la fila del día: los intentos al mismo tiempo esperan
  select comp_mal into v_mal from cal_cuota where dispositivo = p_id and dia = hoy;
  if coalesce(v_mal, 0) >= 20 then return jsonb_build_object('error', 'intentos'); end if;
  select * into c from cal_comp where codigo = v_cod;
  if not found then return _cal_comp_mal(p_id); end if;
  perform pg_advisory_xact_lock(hashtext('casur_cal_comp:' || c.codigo));
  select * into c from cal_comp where codigo = v_cod;
  select letra into v_letra from cal_comp_miembro where codigo = c.codigo and dispositivo = p_id;
  if v_letra is null then
    if c.cerrada is not null then return jsonb_build_object('error', 'cerrada'); end if;
    if c.expira < now() then return jsonb_build_object('error', 'vencida'); end if;
    select l into v_letra from unnest(array['A', 'B', 'C', 'D', 'E', 'F']) l
      where l not in (select letra from cal_comp_miembro where codigo = c.codigo) order by l limit 1;
    if v_letra is null then return jsonb_build_object('error', 'lleno'); end if;
    insert into cal_comp_miembro (codigo, dispositivo, nombre, letra) values (c.codigo, p_id, coalesce(p_nombre, ''), v_letra);
  else
    update cal_comp_miembro set nombre = coalesce(nullif(p_nombre, ''), nombre), ult = now(), listo = false where codigo = c.codigo and dispositivo = p_id;
  end if;
  select coalesce(max(case when (e.fila ->> 'o') ~ '^\d{1,4}$' then (e.fila ->> 'o')::int end), 0) into v_o
    from cal_comp_est e where e.codigo = c.codigo and e.dispositivo = p_id;
  return jsonb_build_object('codigo', c.codigo, 'cod', c.cod, 'fmt', c.fmt, 'neval', c.neval, 'fecha', c.fecha, 'cab', c.cab, 'cab_rev', c.cab_rev,
    'lider', (select nombre from cal_comp_miembro where codigo = c.codigo and dispositivo = c.dueno), 'letra', v_letra, 'o', v_o,
    'soy_lider', c.dueno = p_id, 'cerrada', c.cerrada is not null);
end $$;

-- Sincronizar: manda las muestras propias que cambiaron (hasta 50: {sid, rv, fila}, {sid, rv, borrada: true} o, solo el
-- responsable, {sid, quitar: true}) y trae lo que llegó desde «p_desde». El responsable manda además sus «Datos» (p_cab).
-- Devuelve {ok, rech, est, n, mas, cerrada, descartada, soy_lider, cab, cab_rev, miembros}. Con el tope del día, {tope: true};
-- con un código que no existe o de un equipo ajeno, {error: 'codigo'} (contado como código equivocado).
create or replace function public.cal_comp_sinc(p_id text, p_codigo text, p_est jsonb, p_desde bigint, p_pend integer,
  p_cab jsonb default null, p_cab_rev integer default null, p_listo boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c cal_comp; m cal_comp_miembro; x jsonb; v_sid text; v_rv int; v_f jsonb; e cal_comp_est; ok text[] := '{}'; rech text[] := '{}';
  v_est jsonb; v_n bigint; v_mas boolean; lider boolean; hay boolean;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_est is null or jsonb_typeof(p_est) <> 'array' or jsonb_array_length(p_est) > 50 then raise exception 'datos no validos'; end if;
  if _cal_comp_cuenta(p_id, length(p_est::text) + coalesce(length(p_cab::text), 0)) then return jsonb_build_object('tope', true); end if;
  -- Un teléfono a la vez por equipo: así «n» sigue el orden en que quedan escritas y nadie se salta una muestra.
  perform pg_advisory_xact_lock(hashtext('casur_cal_comp:' || upper(coalesce(p_codigo, ''))));
  select * into c from cal_comp where codigo = upper(coalesce(p_codigo, ''));
  if not found then return _cal_comp_mal(p_id); end if;
  select * into m from cal_comp_miembro where codigo = c.codigo and dispositivo = p_id;
  if not found then return _cal_comp_mal(p_id); end if;
  lider := c.dueno = p_id;
  for x in select * from jsonb_array_elements(p_est) loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    v_sid := x ->> 'sid';
    if v_sid is null or jsonb_typeof(x -> 'sid') <> 'string' or v_sid !~ '^[a-z0-9]{8,20}$' then continue; end if;
    v_rv := case when jsonb_typeof(x -> 'rv') = 'number' then least(greatest(round((x ->> 'rv')::numeric), 1), 100000)::int else 1 end;
    select * into e from cal_comp_est where codigo = c.codigo and sid = v_sid; hay := found;
    if (x -> 'quitar') = 'true'::jsonb then -- el responsable excluye una muestra (de cualquiera)
      if not lider then rech := rech || v_sid; continue; end if;
      if hay then update cal_comp_est set borrada = true, quitada = true, n = nextval('cal_comp_n'), t = now() where codigo = c.codigo and sid = v_sid; end if;
      ok := ok || v_sid; continue;
    end if;
    if hay and e.dispositivo <> p_id then rech := rech || v_sid; continue; end if; -- solo el autor la cambia
    if (x -> 'borrada') = 'true'::jsonb then
      -- Solo una versión más nueva: un borrado viejo (que llegó tarde) no pisa una muestra que volvió (deshacer).
      if hay and v_rv > e.rv then
        if e.borrada then update cal_comp_est set rv = v_rv where codigo = c.codigo and sid = v_sid;
        else update cal_comp_est set borrada = true, rv = v_rv, n = nextval('cal_comp_n'), t = now() where codigo = c.codigo and sid = v_sid; end if;
      elsif not hay and (select count(*) < 300 from cal_comp_est where codigo = c.codigo) then
        -- Se borró una que quizá no llegó: queda la marca, así si la llegada se atrasa no revive.
        insert into cal_comp_est (codigo, sid, dispositivo, rv, fila, borrada) values (c.codigo, v_sid, p_id, v_rv, '{}'::jsonb, true);
      end if;
      ok := ok || v_sid; continue;
    end if;
    v_f := _cal_comp_fila(x -> 'fila', m.letra);
    if v_f is null then rech := rech || v_sid; continue; end if;
    if hay then
      if v_rv > e.rv and e.borrada and not e.quitada -- vuelve una que se había quitado (deshacer): cuenta para el tope de 100
         and (select count(*) from cal_comp_est where codigo = c.codigo and not borrada) >= 100 then rech := rech || v_sid; continue; end if;
      if v_rv > e.rv then
        update cal_comp_est set fila = v_f, rv = v_rv, borrada = e.quitada, n = nextval('cal_comp_n'), t = now(), tarde = e.tarde or c.cerrada is not null
          where codigo = c.codigo and sid = v_sid;
      end if;
      ok := ok || v_sid; -- la misma versión otra vez (no se supo si llegó): ya está
    else
      -- Hasta 100 muestras vivas y 300 en total (contando las quitadas): así quitar y volver a mandar no llena la base de datos.
      if (select count(*) filter (where not borrada) >= 100 or count(*) >= 300 from cal_comp_est where codigo = c.codigo) then rech := rech || v_sid; continue; end if;
      insert into cal_comp_est (codigo, sid, dispositivo, rv, fila, tarde) values (c.codigo, v_sid, p_id, v_rv, v_f, c.cerrada is not null);
      ok := ok || v_sid;
    end if;
  end loop;
  if lider and p_cab is not null and jsonb_typeof(p_cab) = 'object' and length(p_cab::text) <= 1500 and coalesce(p_cab_rev, 0) > c.cab_rev and c.cerrada is null then
    update cal_comp set cab = p_cab, cab_rev = p_cab_rev where codigo = c.codigo returning * into c;
  end if;
  update cal_comp_miembro set ult = now(), pend = least(greatest(coalesce(p_pend, 0) - coalesce(array_length(ok, 1), 0), 0), 999),
    listo = coalesce(p_listo, false) where codigo = c.codigo and dispositivo = p_id;
  if coalesce(array_length(ok, 1), 0) > 0 or lider then update cal_comp set t = now(), expira = greatest(expira, now() + interval '1 day') where codigo = c.codigo and cerrada is null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sid', q.sid, 'rv', q.rv, 'fila', q.fila, 'borrada', q.borrada, 'tarde', q.tarde, 'n', q.n,
      'mio', q.dispositivo = p_id, 'de', mm.letra, 'por', mm.nombre, 'tel', mm.tel) order by q.n), '[]'::jsonb), max(q.n), count(*) = 300
    into v_est, v_n, v_mas
    from (select * from cal_comp_est where codigo = c.codigo and n > coalesce(p_desde, 0) order by n limit 300) q
    left join cal_comp_miembro mm on mm.codigo = q.codigo and mm.dispositivo = q.dispositivo;
  return jsonb_build_object('ok', to_jsonb(ok), 'rech', to_jsonb(rech), 'est', v_est, 'n', coalesce(v_n, p_desde, 0), 'mas', coalesce(v_mas, false),
    'cerrada', c.cerrada is not null, 'descartada', c.descartada, 'soy_lider', lider, 'cab', c.cab, 'cab_rev', c.cab_rev,
    'lider', (select nombre from cal_comp_miembro where codigo = c.codigo and dispositivo = c.dueno), 'miembros', _cal_comp_miembros(c.codigo, p_id));
end $$;

-- El responsable guardó (p_eval_id) o descartó (p_descartar) la evaluación: el equipo se cierra y los demás lo ven.
create or replace function public.cal_comp_cerrar(p_id text, p_codigo text, p_eval_id text default null, p_descartar boolean default false, p_n bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c cal_comp;
begin
  if not _cal_sube(p_id) then raise exception 'sin permiso'; end if;
  if p_eval_id is not null and p_eval_id !~ '^[A-Za-z0-9_-]{4,40}$' then raise exception 'datos no validos'; end if;
  if _cal_comp_cuenta(p_id) then raise exception 'tope'; end if;
  perform pg_advisory_xact_lock(hashtext('casur_cal_comp:' || upper(coalesce(p_codigo, ''))));
  select * into c from cal_comp where codigo = upper(coalesce(p_codigo, ''));
  if not found or c.dueno <> p_id then return _cal_comp_mal(p_id); end if; -- solo el responsable
  if c.cerrada is null then
    update cal_comp set cerrada = now(), t = now(), descartada = coalesce(p_descartar, false), eval_final = p_eval_id where codigo = c.codigo;
    -- Las que llegaron después de lo último que vio el responsable no entraron en la evaluación: quedan «tarde» y su autor se entera.
    if p_n is not null and not coalesce(p_descartar, false) then
      update cal_comp_est set tarde = true, n = nextval('cal_comp_n') where codigo = c.codigo and n > p_n and not borrada and not tarde and dispositivo <> p_id;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._cal_comp_cuenta(text, integer) from public, anon, authenticated;
revoke all on function public._cal_comp_mal(text) from public, anon, authenticated;
revoke all on function public._cal_comp_fila(jsonb, text) from public, anon, authenticated;
revoke all on function public._cal_comp_miembros(text, text) from public, anon, authenticated;
revoke all on function public.cal_comp_buscar(text, text) from public;
revoke all on function public.cal_comp_crear(text, text, text, text, text, text, jsonb, text) from public;
revoke all on function public.cal_comp_unir(text, text, text) from public;
revoke all on function public.cal_comp_sinc(text, text, jsonb, bigint, integer, jsonb, integer, boolean) from public;
revoke all on function public.cal_comp_cerrar(text, text, text, boolean, bigint) from public;
grant execute on function public.cal_comp_buscar(text, text) to anon, authenticated;
grant execute on function public.cal_comp_crear(text, text, text, text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.cal_comp_unir(text, text, text) to anon, authenticated;
grant execute on function public.cal_comp_sinc(text, text, jsonb, bigint, integer, jsonb, integer, boolean) to anon, authenticated;
grant execute on function public.cal_comp_cerrar(text, text, text, boolean, bigint) to anon, authenticated;

-- Revisión (solo lectura). «funciones_internas_abiertas» debe salir 0.
select (select count(*) from public.cal_comp where cerrada is null and expira > now()) as equipos_abiertos,
       (select count(*) from public.cal_comp_est where not borrada) as muestras_en_equipos,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public' and p.proname like '\_%'
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as funciones_internas_abiertas;
