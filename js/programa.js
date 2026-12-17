/* ── Programa de cosecha (fase 1): programa diario por frente, molienda del día y reprogramación automática ──
   El Coordinador de cosecha cambia el programa; los cambios se guardan como registros (eventos) en Supabase
   (docs/supabase_v7_programa.sql) y todos los teléfonos con Cosecha arman el mismo programa a partir de ellos.
   Sin internet, los cambios del coordinador esperan en este teléfono y se envían solos al volver la señal.
   Programa = cola de lotes de cada frente (orden de la secuencia del plan, o el que ponga el coordinador), cortada día a día
   con la capacidad del frente (t/día). Lo que cambia (lote terminado, movido, fuera de programa, capacidad, día sin corte)
   recorre las fechas de los lotes que siguen. La semana del plan original queda como base para medir atraso o adelanto. */
const PROG_EV = 'casur_prog_ev', PROG_COLA = 'casur_prog_cola', PROG_RECH = 'casur_prog_rech', META_PPTO = 4800;
const MOTIVOS_FUERA = ['Lluvia', 'Acceso o camino', 'Madurez', 'Quema', 'Decisión del ingenio', 'Otro'];
const MOTIVOS_SIN_CORTE = ['Lluvia', 'Ingenio parado', 'Domingo o feriado', 'Falta de transporte', 'Mantenimiento', 'Otro'];
/* Causas de tiempo perdido: lista base; el coordinador agrega las de la lista oficial y quita las que no usen. */
const CAUSAS_BASE = ['Lluvia', 'Cosechadora dañada', 'Falta de transporte (camiones o rastras)', 'Quema', 'Ingenio parado', 'Falta de personal', 'Camino o acceso', 'Otra'];
const leerJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (_) { return def; } };
const grabarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
let _progVer = 1, _progMemo = null, _progSync = {en: false, at: 0, intento: 0, err: '', t: null, tanda: 300};
/* Registro de la nube: vive en memoria y se guarda en IndexedDB (sin el límite de ~5 MB de localStorage).
   Las versiones anteriores lo guardaban en localStorage: se pasa solo la primera vez. */
const servOk = x => x && typeof x === 'object' && Array.isArray(x.ev);
let _progServ = (() => { const x = leerJSON(PROG_EV, null); return servOk(x) ? x : {n: 0, ev: []}; })(), _progListo = false, _progEnLS = false;
const progServ = () => _progServ;
async function progGuardarServ() {
  if (await kvSet(PROG_EV, _progServ)) { if (_progEnLS) { try { localStorage.removeItem(PROG_EV); } catch (_) {} _progEnLS = false; } return true; }
  if (grabarJSON(PROG_EV, _progServ)) { _progEnLS = true; return true; }
  return false;
}
async function progCargar() {
  const ls = _progServ, enLS = ls.ev.length > 0, idb = await kvGet(PROG_EV, null);
  if (servOk(idb) && (idb.n || 0) >= (ls.n || 0)) { _progServ = idb; if (enLS) { try { localStorage.removeItem(PROG_EV); } catch (_) {} } }
  else if (enLS) { _progEnLS = true; await progGuardarServ(); }
  _progListo = true; _progVer++;
  if (COSECHA) { progRefrescar(); progSincronizar(); }
}
const progCola = () => leerJSON(PROG_COLA, []);
const progUid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

/* ── Fechas como texto AAAA-MM-DD (sin horas: el programa es por día) ── */
const isoHoy = () => fechaLocalTxt(new Date());
const masDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const difDias = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(a) - p(b)) / 864e5); };
const lunesDe = iso => { const [y, m, d] = iso.split('-').map(Number), w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return masDias(iso, -((w + 6) % 7)); };
const diaTxt = (iso, largo = false) => { const d = parseISO(iso); if (!d) return '—'; const t = d.toLocaleDateString('es-NI', largo ? {weekday: 'long', day: 'numeric', month: 'long'} : {weekday: 'short', day: 'numeric', month: 'short'}); return t.charAt(0).toUpperCase() + t.slice(1); };
const sumaT = xs => xs.reduce((s, x) => s + x.t, 0);
const secNum = s => { const m = /\.(\d+)$/.exec(String(s || '')); return m ? Number(m[1]) : 9999; };

/* ── Registro de cambios ── */
/* Los cambios se aplican por la hora en que se hicieron (gana el último), no por el orden en que llegaron a la nube:
   un teléfono que estuvo sin señal no pisa lo que otro cambió después. Con la misma hora, queda el orden de llegada. */
function progEventos() {
  const s = progServ(), vistos = new Set(s.ev.map(e => e.u));
  const xs = coordOk() ? s.ev.concat(progCola().filter(e => !vistos.has(e.u))) : s.ev; // sin permiso, lo que quedó en cola no cuenta
  return xs.map((e, i) => [typeof e.ts === 'string' ? e.ts : '', i, e]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]).map(x => x[2]);
}
/* Revisión de cada cambio antes de aplicarlo: fechas reales, lotes y frentes del plan, horas HH:MM y números.
   Un cambio con datos raros (de una versión vieja o metido a mano en la nube) se ignora en vez de romper el programa. */
const isoOk = s => { if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d)); return y >= 2000 && y <= 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
const horaOk = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const loteOk = c => typeof c === 'string' && ((!!COSECHA && Object.prototype.hasOwnProperty.call(COSECHA.lotes, c)) || (typeof LOTES !== 'undefined' && Object.prototype.hasOwnProperty.call(LOTES, c))); // fuera del plan (Montelimar): solo «Lote cosechado»
const frenteOk = (f, todos) => typeof f === 'string' && ((todos && f === '*') || frentesPlan().includes(f));
const numOk = v => v != null && v !== '' && Number.isFinite(Number(v));
const txtOk = (v, n = 80) => typeof v === 'string' && v.length <= n;
function progEvOk(e) {
  const d = e && e.d; if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  switch (e.t) {
    case 'meta': return ['t', 'horas', 'tv'].every(k => d[k] == null || numOk(d[k])) && (d.fecha == null || isoOk(d.fecha));
    case 'cap': return frenteOk(d.f) && (d.t == null || numOk(d.t)) && (d.fecha == null || isoOk(d.fecha));
    case 'dia': return frenteOk(d.f, true) && isoOk(d.fecha) && (d.t == null || numOk(d.t)) && (d.motivo == null || txtOk(d.motivo));
    case 'inicio': return frenteOk(d.f) && (d.fecha == null || d.fecha === '' || isoOk(d.fecha));
    case 'bascula': return loteOk(d.cod) && isoOk(d.fecha) && (d.t == null || numOk(d.t)) && (d.v == null || numOk(d.v));
    case 'parada': return txtOk(d.id, 64) && !!d.id && (d.borrar || (isoOk(d.fecha) && frenteOk(d.f, true) && txtOk(d.causa) && numOk(d.horas) && (d.ini == null || horaOk(d.ini)) && (d.fin == null || horaOk(d.fin)) && (d.nota == null || txtOk(d.nota, 300))));
    case 'causa': return txtOk(d.nombre) && !!d.nombre.trim();
    case 'lote': return loteOk(d.cod) && (d.ord == null || numOk(d.ord)) && (d.ton == null || numOk(d.ton)) && (d.fin == null || isoOk(d.fin)) && (d.frente == null || frenteOk(d.frente)) && (d.motivo == null || txtOk(d.motivo)) && (d.fuera == null || typeof d.fuera === 'boolean') && (d.areaC == null || (numOk(d.areaC) && d.areaC > 0)) && (d.tonC == null || (numOk(d.tonC) && d.tonC > 0));
    default: return false;
  }
}
const CAMPOS_LOTE = ['ord', 'fin', 'frente', 'fuera', 'motivo', 'ton', 'areaC', 'tonC']; // areaC/tonC: lo cosechado según el coordinador
/* Día desde el que rige un cambio de meta o capacidad: el que eligió el coordinador o el día en que lo hizo.
   Así cambiar la meta o la capacidad hoy no cambia lo programado ni la meta de los días que ya pasaron. */
const rigeDesde = e => isoOk(e.d.fecha) ? e.d.fecha : (() => { const t = new Date(e.ts); return isNaN(t) ? '' : fechaLocalTxt(t); })();
/* Valor vigente un día: el del último cambio (por hora) que rige desde ese día o antes. */
const vigente = (hist, fecha, def) => { let v = def; for (const h of hist || []) if (h.desde <= fecha) v = h.t; return v; };
const metaEn = (E, fecha) => vigente(E.metaH, fecha, META_PPTO);
const capEn = (E, f, fecha) => vigente(E.capH[f], fecha, null);
/* Estado del programa a partir de los registros, en orden. Un valor null borra el ajuste. */
function progEstado() {
  const M = () => Object.create(null);
  const E = {meta: META_PPTO, horas: 24, tv: 0, cap: M(), capH: M(), metaH: [], dia: M(), inicio: M(), lote: M(), bas: M(), par: M(), causas: M(), malos: 0, _ini: M()};
  for (const e of progEventos()) {
    if (!progEvOk(e)) { E.malos++; continue; }
    const d = e.d;
    if (e.t === 'meta') { if (d.t > 0) E.metaH.push({desde: rigeDesde(e), t: Number(d.t)}); if (d.horas > 0 && d.horas <= 24) E.horas = Number(d.horas); if ('tv' in d) E.tv = Number(d.tv) > 0 ? Number(d.tv) : 0; }
    else if (e.t === 'bascula') { const k = d.fecha + '|' + d.cod; if (Number(d.t) > 0) E.bas[k] = {fecha: d.fecha, cod: d.cod, t: Number(d.t), f: frenteOk(d.f) ? d.f : '', v: Number(d.v) > 0 ? Math.round(Number(d.v)) : 0}; else delete E.bas[k]; }
    else if (e.t === 'parada') { if (d.borrar) delete E.par[d.id]; else E.par[d.id] = {id: d.id, fecha: d.fecha, f: d.f, causa: d.causa, ini: d.ini || null, fin: d.fin || null, horas: Math.min(24, Math.max(0, Number(d.horas))), nota: d.nota || null}; }
    else if (e.t === 'causa') E.causas[d.nombre] = !d.quitar;
    else if (e.t === 'cap') (E.capH[d.f] || (E.capH[d.f] = [])).push({desde: rigeDesde(e), t: d.t > 0 ? Number(d.t) : null});
    else if (e.t === 'dia') { const k = d.f + '|' + d.fecha; if (d.t == null) delete E.dia[k]; else E.dia[k] = {t: Math.max(0, Number(d.t) || 0), motivo: d.motivo || ''}; }
    else if (e.t === 'inicio') { if (d.fecha) E.inicio[d.f] = d.fecha; else delete E.inicio[d.f]; }
    else if (e.t === 'lote') { const x = E.lote[d.cod] || (E.lote[d.cod] = {}); CAMPOS_LOTE.forEach(k => { if (!(k in d)) return; const v = d[k]; if (v === null || v === '') delete x[k]; else x[k] = v; }); }
  }
  const hoy = isoHoy(); E.meta = metaEn(E, hoy); // valores que rigen hoy (los días pasados usan metaEn y capEn)
  Object.keys(E.capH).forEach(f => { const c = capEn(E, f, hoy); if (c > 0) E.cap[f] = c; });
  return E;
}
const progCausas = E => CAUSAS_BASE.filter(c => E.causas[c] !== false).concat(Object.keys(E.causas).filter(c => E.causas[c] && !CAUSAS_BASE.includes(c)));
/* Guardar un cambio del coordinador: queda en la cola, se aplica de inmediato y se envía cuando haya internet. */
/* El administrador principal también cambia el programa (p. ej. «Lote cosechado»). Sin el permiso de Coordinador en este
   teléfono, la nube acepta sus cambios con la clave del panel: si todavía no está guardada aquí, se pide antes de anotar nada. */
function progPuedeEnviar() {
  if (coordPermitido() || clavePanelGuardada()) return true;
  toast('Como administrador, abra una vez el panel de Usuarios con su clave: así sus cambios del programa llegan a todos. Luego repita el cambio.', {tipo: 'mal', ms: 12000, accion: 'Abrir panel', alAccion: () => abrirPanelUsuarios()});
  return false;
}
function progCambio(t, d) {
  if (!coordOk()) { toast('Solo el Coordinador de cosecha puede cambiar el programa.'); return false; }
  if (!progPuedeEnviar()) return false;
  const c = progCola(); c.push({u: progUid(), t, d, ts: new Date().toISOString(), por: S.tecnico || ''});
  if (!grabarJSON(PROG_COLA, c)) { toast('No se pudo guardar el cambio en este teléfono.', {tipo: 'mal'}); return false; }
  _progVer++; progRefrescar(); progSincronizar(true);
  return true;
}
function progCambios(lista) { // varios cambios juntos (por ejemplo, subir un lote = cambiar el orden de dos)
  if (!coordOk()) { toast('Solo el Coordinador de cosecha puede cambiar el programa.'); return false; }
  if (!progPuedeEnviar()) return false;
  const c = progCola(), ts = new Date().toISOString(); lista.forEach(([t, d]) => c.push({u: progUid(), t, d, ts, por: S.tecnico || ''}));
  if (!grabarJSON(PROG_COLA, c)) { toast('No se pudo guardar el cambio en este teléfono.', {tipo: 'mal'}); return false; }
  _progVer++; progRefrescar(); progSincronizar(true);
  return true;
}

/* ── Sincronización con Supabase ── */
const clavePanelGuardada = () => { try { return localStorage.getItem('casur_panel_clave') || null; } catch (_) { return null; } };
/* Envía la cola (en tandas; más chicas si la señal es lenta) y siempre lee lo nuevo de la nube, aunque el envío falle.
   Un cambio enviado sin error que no aparece en la nube después de leerla completa fue rechazado por el servidor:
   sale de la cola para no trabarla y queda en «Rechazados» para que el coordinador lo vea.
   Devuelve false si no corrió (sin internet, sin nube o ya estaba corriendo). */
async function progSincronizar(forzar = false) {
  if (!_progListo || !nubeLista() || !navigator.onLine || _progSync.en || !COSECHA) return false;
  if (!forzar && (Date.now() - _progSync.intento < 15000 || (!progCola().length && Date.now() - _progSync.at < 60000))) return false;
  _progSync.en = true; _progSync.intento = Date.now(); let cambio = false, errEnv = null, errLeer = null, errMem = false, completo = false, enviados = [];
  const args = {p_id: idDispositivo(), p_clave: clavePanelGuardada()};
  try {
    const cola0 = progCola();
    if (cola0.length && coordOk()) {
      const lote = cola0.slice(0, _progSync.tanda);
      try {
        await nubeRpc('cos_enviar', Object.assign({p_eventos: lote.map(e => ({uid: e.u, tipo: e.t, datos: Object.assign({}, e.d, {ts: e.ts, por: e.por})}))}, args), 20000);
        enviados = lote; _progSync.tanda = Math.min(300, _progSync.tanda * 2);
      } catch (e) { errEnv = e; if (/tiempo|time|abort|network|fetch/i.test(e.message)) _progSync.tanda = Math.max(20, Math.floor(_progSync.tanda / 2)); }
    }
    try {
      for (let pag = 0; pag < 40; pag++) {
        const s = _progServ, filas = await nubeRpc('cos_leer', Object.assign({p_desde: s.n || 0}, args), 20000) || [];
        if (filas.length) {
          const vistos = new Set(s.ev.map(e => e.u));
          filas.forEach(f => {
            if (!vistos.has(f.uid)) {
              const d = Object.assign({}, f.datos), cr = String(f.creado || ''), ts0 = typeof d.ts === 'string' ? d.ts : '';
              const ts = ts0 && (!cr || new Date(ts0) <= new Date(cr)) ? ts0 : cr || ts0; // un reloj adelantado no gana: nunca después de llegar a la nube
              const por = typeof d.por === 'string' ? d.por : ''; delete d.ts; delete d.por;
              s.ev.push({u: f.uid, t: f.tipo, d, ts, por, n: f.n}); vistos.add(f.uid);
            }
            s.n = Math.max(s.n || 0, Number(f.n) || 0);
          });
          cambio = true;
        }
        if (filas.length < 5000) { completo = true; break; }
      }
    } catch (e) { errLeer = e; }
    if (cambio && !await progGuardarServ()) errMem = true;
    const enNube = new Set(_progServ.ev.map(e => e.u)), cola = progCola();
    let resta = cola.filter(e => !enNube.has(e.u));
    if (completo && enviados.length) {
      const envU = new Set(enviados.map(e => e.u)), rech = resta.filter(e => envU.has(e.u));
      if (rech.length) {
        resta = resta.filter(e => !envU.has(e.u));
        grabarJSON(PROG_RECH, progRech().concat(rech).slice(-500));
        toast(`La nube rechazó ${rech.length} cambio${rech.length === 1 ? '' : 's'} con datos no válidos. Véalos en «Rechazados».`, {tipo: 'mal', ms: 8000});
      }
    }
    if (resta.length !== cola.length) { grabarJSON(PROG_COLA, resta); cambio = true; }
    if (!errEnv && !errLeer && resta.length && coordOk()) setTimeout(() => progSincronizar(true), 400); // quedan cambios (importación grande o hechos durante el envío): sigue
    const e = errEnv || errLeer;
    _progSync.err = errMem ? 'memoria del teléfono llena: libere espacio (fotos, visitas viejas)'
      : !e ? '' : /cos_leer|cos_enviar|PGRST202|function|404/i.test(e.message) ? 'falta ejecutar el script v7 en Supabase'
      : /coordinador/i.test(e.message) ? 'este teléfono no tiene permiso de Coordinador en la nube'
      : /permiso de cosecha/i.test(e.message) ? 'este teléfono no tiene permiso de Cosecha en la nube' : 'sin conexión con la nube';
    if (!errLeer) _progSync.at = Date.now();
  } finally {
    _progSync.en = false;
    if (cambio) _progVer++;
    progRefrescar(!cambio);
  }
  return true;
}
const progRech = () => { const x = leerJSON(PROG_RECH, []); return Array.isArray(x) ? x : []; };
/* Acciones de la línea de estado de la nube (vista Programa y Avance). */
async function progNubeAccion(a) {
  if (a === 'sync') {
    if (!navigator.onLine) { toast('Sin internet: el programa se actualiza solo cuando vuelva la señal.'); return; }
    if (_progSync.en) { toast('Ya se está actualizando…'); return; }
    if (!await progSincronizar(true)) { toast(nubeLista() ? 'Todavía cargando el programa; intente en un momento.' : 'Sin nube configurada.'); return; }
    toast(_progSync.err ? 'No se pudo: ' + _progSync.err + '.' : 'Programa actualizado.', {tipo: _progSync.err ? 'mal' : 'bien'});
  } else if (a === 'descartar') {
    const n = progCola().length;
    if (!await preguntar(`¿Descartar ${n} cambio${n === 1 ? '' : 's'} sin enviar?`, 'Este teléfono ya no es Coordinador de cosecha: esos cambios no se pueden enviar. Se borran de este teléfono.', 'Descartar', 'Cancelar')) return;
    grabarJSON(PROG_COLA, []); _progVer++; progRefrescar(); toast('Cambios descartados.');
  } else if (a === 'rech') progHojaRech();
}
const TIPO_EV = {meta: 'Meta', cap: 'Capacidad de frente', dia: 'Ajuste del día', inicio: 'Inicio de frente', lote: 'Lote', bascula: 'Báscula', parada: 'Tiempo perdido', causa: 'Causa'};
const CAMPO_EV = {cod: 'lote', f: 'frente', fecha: 'fecha', t: 't', v: 'viajes', ord: 'orden', fin: 'terminado', fuera: 'fuera', motivo: 'motivo', ton: 't estimadas', areaC: 'ha cosechadas', tonC: 't cosechadas', horas: 'horas', ini: 'desde', causa: 'causa', nota: 'nota', nombre: 'nombre', tv: 't por viaje', frente: 'frente'};
function progHojaRech() {
  const xs = progRech();
  abrirHojaProg('Cambios rechazados', `<p class="pie">La nube no aceptó estos cambios porque traían datos no válidos (fecha, lote o número). No se aplicaron. Vuelva a hacerlos desde la app si todavía hacen falta.</p>
    <div class="lista-lotes">${xs.slice().reverse().map(e => `<div class="fila-us"><span><b>${esc(TIPO_EV[e.t] || e.t)}</b><small>${esc(Object.entries(e.d || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${CAMPO_EV[k] || k}: ${v === true ? 'sí' : v}`).join(' · ').slice(0, 160))}</small></span><em>${esc(String(e.ts || '').slice(0, 16).replace('T', ' '))}</em></div>`).join('') || '<p class="vacio">Ninguno.</p>'}</div>
    <div class="acciones"><button type="button" class="btn peligro" id="prBorrar">${ico('trash')} Borrar la lista</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cerrar</button></div>`, 'rech|');
  $('prBorrar').addEventListener('click', () => { grabarJSON(PROG_RECH, []); soltarHojaProg(); cerrarHoja(); progRefrescar(true); });
}
function progIniciar() {
  progCargar();
  window.addEventListener('online', () => progSincronizar(true));
  clearInterval(_progSync.t);
  _progSync.t = setInterval(() => { if (document.visibilityState === 'visible' && cosechaOk() && (document.body.dataset.tab === 'cosecha' || progCola().length || S.colorear === 'programa')) progSincronizar(true); }, 120000);
}

/* ── Cálculo del programa ── */
function progFrentes() { return frentesPlan(); }
function inicioFrente(f, E) {
  if (E.inicio[f]) return E.inicio[f];
  if (E._ini && E._ini[f]) return E._ini[f]; // se calcula una vez por frente (antes recorría todo el plan en cada día)
  const fs = Object.values(COSECHA.lotes).filter(p => p.frente === f && p.fecha).map(p => p.fecha).sort();
  let ini = fs.length ? lunesDe(fs[0]) : COSECHA.inicio;
  if (COSECHA.inicio && ini < COSECHA.inicio) ini = COSECHA.inicio;
  if (E._ini) E._ini[f] = ini;
  return ini;
}
/* Capacidad normal de un frente en un día (sin el ajuste de ese día): la que regía ese día, o la del lote o del frente en el plan. */
function capNormal(f, fecha, E, lote) { return capEn(E, f, fecha) || (lote && lote.p.cap) || (COSECHA.frentes[f] || {}).cap || 0; }
/* Capacidad de un frente en un día: ajuste del día (frente o todos), si no la capacidad normal. */
function capDelDia(f, fecha, E, lote) {
  const x = E.dia[f + '|' + fecha] || E.dia['*|' + fecha];
  return x ? x.t : capNormal(f, fecha, E, lote);
}
function progCalcular() {
  if (!COSECHA) return null;
  const hoy = isoHoy();
  if (_progMemo && _progMemo.v === _progVer && _progMemo.hoy === hoy) return _progMemo;
  const E = progEstado(), desde = COSECHA.inicio && hoy < COSECHA.inicio ? COSECHA.inicio : hoy;
  const lotes = {}, colas = {}, dias = {}, fin = {}, real = {}, iniReal = {}, ultReal = {}, realDia = {};
  Object.values(E.bas).forEach(b => { real[b.cod] = (real[b.cod] || 0) + b.t; if (!iniReal[b.cod] || b.fecha < iniReal[b.cod]) iniReal[b.cod] = b.fecha; if (!ultReal[b.cod] || b.fecha > ultReal[b.cod]) ultReal[b.cod] = b.fecha; });
  Object.entries(COSECHA.lotes).forEach(([cod, p]) => {
    const x = E.lote[cod] || {}, f = x.frente || p.frente; if (!f) return;
    const ton = x.ton > 0 ? Number(x.ton) : Number(p.ton) || 0, r = real[cod] || 0;
    const L = {cod, p, f, ord: x.ord != null ? Number(x.ord) : secNum(p.sec), ton, real: r, iniReal: iniReal[cod] || '', ultReal: ultReal[cod] || '', pend: x.fin ? 0 : Math.max(0, ton - r), fin: x.fin || '', areaC: x.fin && x.areaC > 0 ? Number(x.areaC) : 0, tonC: x.fin && x.tonC > 0 ? Number(x.tonC) : 0, fuera: !!x.fuera, motivo: x.motivo || '', movido: !!x.frente && x.frente !== p.frente, ini: '', finP: '', dias: []};
    L.enCorte = r > 0 && !L.fin && !L.fuera;
    const sem = p.fecha ? lunesDe(p.fecha) : ''; L.semIni = sem; L.semFin = sem ? masDias(sem, 6) : '';
    lotes[cod] = L; (colas[f] || (colas[f] = [])).push(L);
  });
  Object.values(E.bas).forEach(b => { const f = b.f || (lotes[b.cod] && lotes[b.cod].f) || ''; ((realDia[b.fecha] || (realDia[b.fecha] = {}))[f] || (realDia[b.fecha][f] = [])).push({cod: b.cod, t: b.t, v: b.v}); });
  // Los lotes con báscula y sin terminar van primero: el frente los termina antes de seguir con la cola.
  Object.values(colas).forEach(c => c.sort((a, b) => (b.enCorte - a.enCorte) || a.ord - b.ord || a.cod.localeCompare(b.cod, 'es', {numeric: true})));
  Object.entries(colas).forEach(([f, cola]) => {
    let dia = inicioFrente(f, E); if (dia < desde) dia = desde;
    let resto = null, vueltas = 0;
    for (const L of cola) {
      if (L.fuera || L.pend <= 0) continue;
      let falta = L.pend;
      while (falta > 0.5) {
        if (resto === null) { resto = capDelDia(f, dia, E, L); if (dia === hoy) resto -= sumaT((realDia[hoy] || {})[f] || []); } // hoy: lo que falta después de la báscula
        if (resto <= 0.5) { dia = masDias(dia, 1); resto = null; if (++vueltas > 730) break; continue; }
        const t = Math.min(falta, resto);
        ((dias[dia] || (dias[dia] = {}))[f] || (dias[dia][f] = [])).push({cod: L.cod, t});
        if (!L.ini) L.ini = dia; L.finP = dia; L.dias.push(dia); falta -= t; resto -= t;
      }
      if (vueltas > 730) break;
    }
    fin[f] = cola.reduce((m, L) => L.finP > m ? L.finP : m, '');
  });
  // Último día con trabajo de cada frente: el fin proyectado o, si ya no le queda nada, su última entrega o lote terminado.
  // Después de ese día el frente no tiene nada programado (antes seguía mostrando su capacidad con báscula 0).
  const acabo = {};
  Object.entries(colas).forEach(([f, cola]) => { acabo[f] = fin[f] || cola.reduce((m, L) => [L.fin, L.ultReal].reduce((a, x) => x > a ? x : a, m), '') || masDias(inicioFrente(f, E), -1); });
  Object.values(lotes).forEach(L => { // atraso o adelanto contra la semana del plan original (con el inicio real si ya empezó)
    const ini = L.iniReal || L.ini; L.inicio = ini;
    L.atraso = !L.fin && ini && L.semFin && ini > L.semFin ? difDias(ini, L.semFin) : 0; // cosechado: ya no hay desfase
    L.adelanto = !L.fin && ini && L.semIni && ini < L.semIni ? difDias(L.semIni, ini) : 0;
    if (L.fin && !L.finP) L.finP = L.fin;
  });
  const ultimo = Object.keys(dias).sort().pop() || desde;
  const fechasReal = Object.keys(realDia).sort(), ini0 = COSECHA.inicio && COSECHA.inicio <= hoy ? COSECHA.inicio : desde;
  const min = [desde, ini0, fechasReal[0] || desde].sort()[0];
  _progMemo = {v: _progVer, hoy, E, desde, lotes, colas, dias, fin, acabo, ultimo, realDia, min};
  return _progMemo;
}
const progDia = (R, fecha) => R.dias[fecha] || {};
const realDe = (R, fecha, f) => (R.realDia[fecha] || {})[f] || [];
/* Toneladas programadas de un frente en un día (para comparar con la báscula): ajuste del día o capacidad que regía ese día.
   normal: sin el ajuste del día (capacidad con la que se miden los tiempos perdidos, aunque ese día se marcara sin corte). */
function progProgDia(R, f, fecha, normal = false) {
  const E = R.E; if (fecha < inicioFrente(f, E)) return 0;
  const aj = normal ? null : E.dia[f + '|' + fecha] || E.dia['*|' + fecha]; if (aj) return aj.t;
  const rd = realDe(R, fecha, f), pr = progDia(R, fecha)[f] || [];
  if (!rd.length && !pr.length && R.acabo && R.acabo[f] && fecha > R.acabo[f]) return 0;
  const x = rd[0] || pr[0], L = x ? R.lotes[x.cod] : null;
  return normal ? capNormal(f, fecha, E, L) : capDelDia(f, fecha, E, L);
}
/* Frentes que una parada de «todos los frentes» alcanza: los que ese día tenían capacidad (aunque se marcara sin corte) o báscula. */
const frenteParado = (R, p, f) => p.f === f || (p.f === '*' && (progProgDia(R, f, p.fecha, true) > 0 || realDe(R, p.fecha, f).length > 0));
/* Horas y toneladas perdidas de una parada (toneladas = horas × capacidad normal del frente por hora). */
function perdidaDe(R, p) {
  const fs = p.f === '*' ? progFrentes().filter(f => frenteParado(R, p, f)) : [p.f];
  const h = Number(p.horas) || 0; // hf = horas por frente: una parada de todos los frentes cuenta en cada frente que cortaba
  return {h, hf: p.f === '*' ? h * Math.max(1, fs.length) : h, t: fs.reduce((s, f) => s + h * progProgDia(R, f, p.fecha, true) / (R.E.horas || 24), 0)};
}
/* Transporte: carga promedio por viaje (t) de un frente según la báscula con viajes; si hay pocos datos, la de todos los frentes o la carga estándar. */
function cargaViaje(R, f) {
  const k = f || '*'; if (R._cv && k in R._cv) return R._cv[k];
  let t = 0, v = 0, tt = 0, vt = 0;
  Object.values(R.E.bas).forEach(b => { if (!(b.v > 0)) return; tt += b.t; vt += b.v; if (f && (b.f || (R.lotes[b.cod] || {}).f) === f) { t += b.t; v += b.v; } });
  const r = v >= 3 ? {t: t / v, real: true} : vt >= 3 ? {t: tt / vt, real: true} : R.E.tv > 0 ? {t: R.E.tv, real: false} : vt ? {t: tt / vt, real: true} : null;
  (R._cv || (R._cv = {}))[k] = r; return r;
}
const viajesDe = xs => xs.reduce((s, x) => s + (x.v || 0), 0);
const tConViajes = xs => xs.reduce((s, x) => s + (x.v ? x.t : 0), 0);
function paradasDia(R, fecha) { // índice por día, armado una vez por cálculo
  if (!R._par) { R._par = {}; Object.values(R.E.par).forEach(p => (R._par[p.fecha] || (R._par[p.fecha] = [])).push(p)); Object.values(R._par).forEach(xs => xs.sort((a, b) => String(a.ini || '').localeCompare(String(b.ini || '')))); }
  return R._par[fecha] || [];
}
/* Estado de un lote en el programa (tarjeta del lote y capa del mapa). */
function progLote(cod) {
  if (!COSECHA || !cosechaOk()) return null;
  const R = progCalcular(); return R ? R.lotes[cod] || null : null;
}

/* ── Vista «Programa» en la pestaña Cosecha ── */
let progFecha = '';
function progEstadoNube() {
  const n = progCola().length, rech = progRech().length, hora = _progSync.at ? new Date(_progSync.at).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit'}) : '';
  if (!nubeLista()) return `<p class="prog-nube">${ico('alert')} Sin nube: el programa solo vive en este teléfono.</p>`;
  const est = _progSync.en ? ico('rotate') + ' Actualizando…' : _progSync.err ? `${ico('alert')} No se pudo actualizar: ${esc(_progSync.err)}.` : hora ? `${ico('check')} Programa al día (${hora})` : `${ico('rotate')} Aún sin actualizar desde la nube`;
  const pend = !n ? '' : ` · <b>${n} cambio${n === 1 ? '' : 's'} ${coordOk() ? 'por enviar' : 'sin enviar (ya no es Coordinador)'}</b>`;
  const acc = (n && !coordOk() ? '<button type="button" class="enlace" data-pa="descartar">Descartar</button>' : '')
    + (rech ? `<button type="button" class="enlace" data-pa="rech">${rech} rechazado${rech === 1 ? '' : 's'}</button>` : '') + '<button type="button" class="enlace" data-pa="sync">Actualizar</button>';
  return `<p class="prog-nube${(_progSync.err && !/conexión/.test(_progSync.err)) || rech || (n && !coordOk()) ? ' mal' : ''}"><span class="pn-txt">${est}${pend}</span><span class="pn-acc">${acc}</span></p>`;
}
function filaProg(x, fecha, R) {
  const L = R.lotes[x.cod], p = L.p, l = LOTES[x.cod], ini = L.ini === fecha && !L.real, termina = L.finP === fecha;
  const fase = ini && termina ? 'inicia y termina' : ini ? 'inicia' : termina ? 'termina' : 'continúa';
  const pct = L.ton ? Math.round(x.t / L.ton * 100) : 0;
  const chip = L.atraso ? `<em class="chip est-mal">${L.atraso} d atraso</em>` : L.adelanto ? `<em class="chip est-bien">${L.adelanto} d adelanto</em>` : '';
  return `<button type="button" class="prog-lote" data-cod="${esc(x.cod)}">
    <span class="pl-nom"><b>${esc(x.cod)}</b> ${esc(p.hac || (l && l.hac) || '')}${esInterCod(x.cod) ? ' <em class="chip inter">Intercambio</em>' : ''}${L.movido ? ' <em class="chip est-info">movido</em>' : ''}
      <small>${fase}${pct && pct < 100 ? ` · ${pct} % del lote` : ''}${L.real ? ` · báscula ${nfT.format(L.real)} de ${nfT.format(L.ton)} t` : ''} · ${esc([p.tipo, p.cond].filter(Boolean).join(' · '))}</small></span>
    <span class="pl-t"><b>${nfT.format(x.t)}</b><small>t</small>${chip}</span></button>`;
}
/* Entrega de báscula de un lote en un día (lo real). */
function filaReal(x, fecha, R) {
  const L = R.lotes[x.cod], p = L ? L.p : {}, l = LOTES[x.cod], term = L && L.fin === fecha;
  const tch = term && L.real && p.area ? L.real / p.area : null;
  return `<button type="button" class="prog-lote real" data-cod="${esc(x.cod)}" data-bas="${esc(fecha)}">
    <span class="pl-nom"><b>${esc(x.cod)}</b> ${esc(p.hac || (l && l.hac) || '')}${term ? ' <em class="chip est-bien">terminado</em>' : ''}
      <small>báscula${x.v ? ` · ${x.v} viaje${x.v === 1 ? '' : 's'}` : ''}${L ? ` · acumulado ${nfT.format(L.real)} de ${nfT.format(L.ton)} t` : ''}${tch ? ` · TCH real ${nfTch.format(tch)} (plan ${nfTch.format(p.tch || 0)})` : ''}</small></span>
    <span class="pl-t"><b>${nfT.format(x.t)}</b><small>t</small></span></button>`;
}
function filaParada(R, p, coord) {
  const q = perdidaDe(R, p);
  return `<button type="button" class="prog-par" data-par="${esc(p.id)}" ${coord ? '' : 'disabled'}>${ico('clock')}<span><b>${esc(p.causa || 'Sin causa')}</b><small>${p.f === '*' ? 'Todos los frentes' : esc(nomFrente(p.f))}${p.ini ? ` · ${esc(p.ini)}${p.fin ? '–' + esc(p.fin) : ''}` : ''}${p.nota ? ' · ' + esc(p.nota) : ''}</small></span><em>${nf.format(q.h)} h<small>≈ ${nfT.format(q.t)} t</small></em></button>`;
}
function vistaPrograma() {
  const R = progCalcular(); if (!R) return '<p class="vacio">Sin plan de cosecha.</p>';
  const coord = coordOk(), E = R.E, hoy = isoHoy();
  if (!progFecha) progFecha = R.desde;
  if (progFecha < R.min) progFecha = R.min;
  if (progFecha > R.ultimo && progFecha > hoy) progFecha = R.ultimo > hoy ? R.ultimo : hoy;
  const fecha = progFecha, pasado = fecha < R.desde, conReal = fecha <= hoy, D = pasado ? {} : progDia(R, fecha), fs = progFrentes();
  const realTot = fs.reduce((s, f) => s + sumaT(realDe(R, fecha, f)), 0) + sumaT(realDe(R, fecha, ''));
  const progTot = pasado ? fs.reduce((s, f) => s + progProgDia(R, f, fecha), 0) : fs.reduce((s, f) => s + sumaT(D[f] || []), 0) + (fecha === hoy ? realTot : 0);
  const meta = metaEn(E, fecha), principal = pasado ? realTot : progTot, pct = meta ? principal / meta * 100 : 0, pctR = meta ? realTot / meta * 100 : 0;
  const todos = E.dia['*|' + fecha], pars = paradasDia(R, fecha);
  const frentes = fs.map(f => {
    const xs = D[f] || [], rd = realDe(R, fecha, f), real = sumaT(rd), aj = E.dia[f + '|' + fecha] || todos;
    const prog = pasado ? progProgDia(R, f, fecha) : sumaT(xs) + (fecha === hoy ? real : 0);
    const cap = aj ? aj.t : pasado ? prog : capDelDia(f, fecha, E, xs[0] ? R.lotes[xs[0].cod] : null);
    const antes = fecha < inicioFrente(f, E), acabo = R.acabo[f] && fecha > R.acabo[f];
    const pf = pars.filter(p => frenteParado(R, p, f));
    const vacio = !xs.length && !rd.length;
    const estado = aj && aj.t === 0 ? `<p class="prog-sin">${ico('stop')} Sin corte${aj.motivo ? ': ' + esc(aj.motivo) : ''}</p>` : vacio ? `<p class="prog-sin">${antes ? `Inicia el ${esc(diaTxt(inicioFrente(f, E)))}` : acabo ? 'Terminó su cola de lotes' : pasado ? 'Sin báscula registrada' : 'Sin lotes este día'}</p>` : '';
    const cab = pasado ? `<b>${nfT.format(real)}</b> t báscula<small>prog. ${nfT.format(prog)} t${prog ? ' · ' + nf0.format(real / prog * 100) + ' %' : ''}</small>`
      : fecha === hoy ? `<b>${nfT.format(prog)}</b> t prog.<small>báscula ${nfT.format(real)} t</small>`
      : `<b>${nfT.format(prog)}</b> t${cap ? ` de ${nfT.format(cap)}` : ''}${aj && aj.t > 0 ? ' <em class="chip est-medio">ajustado</em>' : ''}`;
    return `<section class="prog-frente" style="--fc:${colorFrente(f)}">
      <header><i></i><b>${esc(nomFrente(f))}</b><span>${cab}</span>${coord && !pasado ? `<button type="button" class="btn-texto" data-pa="frente" data-f="${esc(f)}" aria-label="Ajustar ${esc(nomFrente(f))}">${ico('edit')}</button>` : ''}</header>
      ${estado}${rd.length && xs.length ? '<h5 class="pf-sub">Báscula</h5>' : ''}${rd.map(x => filaReal(x, fecha, R)).join('')}
      ${rd.length && xs.length ? '<h5 class="pf-sub">Por cortar</h5>' : ''}${xs.map(x => filaProg(x, fecha, R)).join('')}
      ${pf.map(p => filaParada(R, p, coord)).join('')}
      ${coord && conReal ? `<div class="pf-acc"><button type="button" class="btn-texto" data-pa="bascula" data-f="${esc(f)}">${ico('plus')} Báscula</button><button type="button" class="btn-texto" data-pa="parada" data-f="${esc(f)}">${ico('clock')} Tiempo perdido</button></div>` : ''}</section>`;
  }).join('');
  const sinFrente = realDe(R, fecha, '');
  const d0 = fecha > R.desde ? fecha : R.desde;
  const prox = Array.from({length: 7}, (_, i) => masDias(d0, i)).filter(d => d <= R.ultimo).map(d => { const Dd = progDia(R, d), t = fs.reduce((s, f) => s + sumaT(Dd[f] || []), 0) + (d === hoy ? sumaT(Object.values(R.realDia[hoy] || {}).flat()) : 0); return {d, t}; });
  const maxP = Math.max(meta, ...prox.map(x => x.t), 1);
  const fuera = Object.values(R.lotes).filter(L => L.fuera && !L.fin), atr = Object.values(R.lotes).filter(L => L.atraso && L.inicio && !L.fin), enCorte = Object.values(R.lotes).filter(L => L.enCorte);
  const hP = pars.reduce((s, p) => s + perdidaDe(R, p).hf, 0), tP = pars.reduce((s, p) => s + perdidaDe(R, p).t, 0);
  // Transporte del día: viajes necesarios = toneladas del frente / carga promedio por viaje
  const trans = pasado ? [] : fs.map(f => { const rd = fecha === hoy ? realDe(R, fecha, f) : [], t = sumaT(D[f] || []) + sumaT(rd), c = cargaViaje(R, f); return {f, t, c, v: c && c.t ? Math.ceil(t / c.t) : 0, hechos: viajesDe(rd)}; }).filter(x => x.t > 0.5);
  const transHtml = !trans.length ? '' : trans.some(x => x.c) ? `<h3 class="cos-fh">Transporte necesario</h3>
    <div class="tabla compacta prog-trans"><table><thead><tr><th>Frente</th><th>Toneladas</th><th>t/viaje</th><th>Viajes</th></tr></thead><tbody>${trans.map(x => `<tr><td>${esc(nomFrente(x.f))}</td><td>${nfT.format(x.t)}</td><td>${x.c ? nfTch.format(x.c.t) + (x.c.real ? '' : '*') : '—'}</td><td><b>${x.v ? nf0.format(x.v) : '—'}</b>${x.hechos ? ` <small>(${x.hechos} hechos)</small>` : ''}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td>${nfT.format(trans.reduce((s, x) => s + x.t, 0))}</td><td></td><td><b>${nf0.format(trans.reduce((s, x) => s + x.v, 0))}</b></td></tr></tbody></table></div>
    <p class="pie">t/viaje: promedio real de la báscula con viajes${trans.some(x => x.c && !x.c.real) ? ' · * carga estándar (Meta diaria y transporte)' : ''}.</p>`
    : coord ? `<p class="pie">${ico('truck')} Para calcular los viajes del día, anote los viajes en la báscula o ponga la carga por viaje en «Meta diaria y transporte».</p>` : '';
  return `${progEstadoNube()}
    <div class="prog-dia">
      <button type="button" class="btn ter" data-pa="dia" data-d="-1" ${fecha > R.min ? '' : 'disabled'} aria-label="Día anterior">${ico('chevLeft')}</button>
      <label><span>${fecha === hoy ? 'Hoy' : fecha === masDias(hoy, 1) ? 'Mañana' : fecha === masDias(hoy, -1) ? 'Ayer' : 'Día'}</span><input type="date" id="progFecha" value="${esc(fecha)}" min="${esc(R.min)}" max="${esc(R.ultimo > hoy ? R.ultimo : hoy)}"></label>
      <button type="button" class="btn ter" data-pa="dia" data-d="1" ${fecha < R.ultimo ? '' : 'disabled'} aria-label="Día siguiente">${ico('chevRight')}</button>
    </div>
    <p class="prog-diatxt">${esc(diaTxt(fecha, true))}${COSECHA.inicio && fecha >= COSECHA.inicio ? ` · día ${difDias(fecha, COSECHA.inicio) + 1} de zafra` : ''}</p>
    <div class="prog-molienda${pct < 95 ? ' bajo' : ''}">
      <span class="pm-tit">${pasado ? 'Molienda real (báscula)' : fecha === hoy ? 'Molienda del día' : 'Molienda programada'}</span>
      <span class="pm-t"><b>${nfT.format(principal)}</b> t <small>de ${nfT.format(meta)} t de meta · ${nf0.format(pct)} %${pasado ? ` · programado ${nfT.format(progTot)} t` : ''}</small></span>
      <span class="pm-barra"><i style="width:${Math.min(100, pct).toFixed(1)}%"></i></span>
      ${fecha === hoy ? `<span class="pm-real">Báscula hasta ahora: <b>${nfT.format(realTot)} t</b> (${nf0.format(pctR)} % de la meta)</span><span class="pm-barra r"><i style="width:${Math.min(100, pctR).toFixed(1)}%"></i></span>` : ''}
      ${hP ? `<span class="pm-real">${ico('clock')} Tiempo perdido: <b>${nf.format(hP)} h</b> · ≈ ${nfT.format(tP)} t</span>` : ''}
      ${todos && todos.t === 0 ? `<span class="pm-aviso">${ico('stop')} Día sin corte en todos los frentes${todos.motivo ? ': ' + esc(todos.motivo) : ''}</span>` : ''}
      <span class="acciones">${conReal && COSECHA.inicio && fecha >= R.min ? `<button type="button" class="btn pri" data-pa="parte">${ico('file')} Parte diario</button>` : ''}${coord && !pasado ? `<button type="button" class="btn sec" data-pa="meta">${ico('edit')} Meta y transporte</button><button type="button" class="btn ter" data-pa="todos">${todos ? 'Quitar ajuste del día' : 'Día sin corte (todos)'}</button>` : ''}</span>
    </div>
    ${frentes}
    ${transHtml}
    ${sinFrente.length ? `<section class="prog-frente"><header><i></i><b>Sin frente</b><span><b>${nfT.format(sumaT(sinFrente))}</b> t báscula</span></header>${sinFrente.map(x => filaReal(x, fecha, R)).join('')}</section>` : ''}
    ${pars.filter(p => p.f !== '*' && !fs.includes(p.f)).map(p => filaParada(R, p, coord)).join('')}
    ${coord && conReal ? `<div class="acciones"><button type="button" class="btn sec" data-pa="parada" data-f="*">${ico('clock')} Tiempo perdido en todos los frentes</button><button type="button" class="btn sec" data-pa="importar">${ico('upload')} Importar báscula (Excel o CSV)</button></div>` : ''}
    <button type="button" class="btn sec ancho" data-pa="mapa">${ico('map')} Ver los lotes de este día en el mapa</button>
    <h3 class="cos-fh">Próximos 7 días</h3>
    <div class="prog-prox">${prox.map(x => `<button type="button" data-pa="ir" data-d="${x.d}" class="${x.d === fecha ? 'activo' : ''}"><span>${esc(diaTxt(x.d))}</span><span class="pp-barra"><i style="width:${(x.t / maxP * 100).toFixed(1)}%"></i><em style="left:${(meta / maxP * 100).toFixed(1)}%"></em></span><b>${nfT.format(x.t)}</b></button>`).join('')}</div>
    <div class="prog-res">
      <button type="button" data-pa="lista" data-l="corte"><b>${nf0.format(enCorte.length)}</b><span>lotes en corte</span></button>
      <button type="button" data-pa="lista" data-l="atraso"><b>${nf0.format(atr.length)}</b><span>atrasados vs plan</span></button>
      <button type="button" data-pa="lista" data-l="fuera"><b>${nf0.format(fuera.length)}</b><span>fuera de programa</span></button>
      <button type="button" data-pa="lista" data-l="fin"><b>${esc(fechaCortaDM(Object.values(R.fin).sort().pop()))}</b><span>fin de zafra proyectado</span></button>
    </div>
    <button type="button" class="btn sec ancho" data-pa="excel">${ico('download')} Excel del programa y avance</button>
    <p class="pie">${coord ? 'Usted es <b>Coordinador de cosecha</b>: registre la báscula y los tiempos perdidos de cada frente; toque un lote o el lápiz de un frente para ajustar el programa. ' : ''}La báscula descuenta lo cortado de cada lote y el programa se recalcula con lo que falta. Atraso = el lote empieza después de su semana en el plan original.</p>`;
}
function enlazarPrograma(el) {
  const f = el.querySelector('#progFecha'); if (f) f.addEventListener('change', e => { if (e.target.value) { progFecha = e.target.value; renderCosecha(); } });
  el.querySelectorAll('[data-pa]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.pa;
    if (a === 'dia') { progFecha = masDias(progFecha, Number(b.dataset.d)); renderCosecha(); }
    else if (a === 'ir') { progFecha = b.dataset.d; renderCosecha(); }
    else if (a === 'sync' || a === 'descartar' || a === 'rech') progNubeAccion(a);
    else if (a === 'frente') progHojaFrente(b.dataset.f);
    else if (a === 'meta') progHojaMeta();
    else if (a === 'todos') progDiaTodos();
    else if (a === 'mapa') { const R = progCalcular(), cods = [...new Set(Object.values(progDia(R, progFecha)).flat().concat(Object.values(R.realDia[progFecha] || {}).flat()).map(x => x.cod))]; if (!cods.length) { toast('No hay lotes ese día.'); return; } verLotesCosecha(`Programa · ${diaTxt(progFecha)}`, cods); }
    else if (a === 'bascula') progHojaBascula(progFecha, b.dataset.f);
    else if (a === 'parada') progHojaParada(progFecha, b.dataset.f);
    else if (a === 'parte') progParte(progFecha);
    else if (a === 'lista') progHojaLista(b.dataset.l);
    else if (a === 'excel') excelPrograma();
    else if (a === 'importar') progImportar();
  }));
  el.querySelectorAll('.prog-lote').forEach(b => b.addEventListener('click', () => b.dataset.bas && coordOk() ? progHojaBascula(b.dataset.bas, '', b.dataset.cod) : progHojaLote(b.dataset.cod)));
  el.querySelectorAll('.prog-par').forEach(b => b.addEventListener('click', () => { if (coordOk()) progHojaParada(progFecha, '', b.dataset.par); }));
}
/* Repinta lo que muestra el programa (pestaña, tarjeta, capa del mapa). soloEstado: solo la línea de la nube. */
function progRefrescar(soloEstado = false) {
  if (!soloEstado) progAplicarCosechados();
  if (document.body.dataset.tab === 'cosecha' && typeof cosVista !== 'undefined' && (cosVista === 'programa' || cosVista === 'avance')) {
    if (soloEstado) { const p = document.querySelector('#tabCosecha .prog-nube'); if (p) { p.outerHTML = progEstadoNube(); document.querySelectorAll('#tabCosecha .prog-nube [data-pa]').forEach(b => b.addEventListener('click', () => progNubeAccion(b.dataset.pa))); } }
    else { const el = $('tabCosecha'), y = el.scrollTop; renderCosecha(); el.scrollTop = y; }
  }
  if (soloEstado) return;
  const hp = hojaProgAbierta(); if (hp.startsWith('parte|')) { const y = $('hojaBody').scrollTop; progParte(hp.slice(6)); $('hojaBody').scrollTop = y; }
  else if (hp.startsWith('lote|')) progHojaLote(hp.slice(5), true);
  else if (hp.startsWith('monte|')) progHojaMonte(hp.slice(6), true);
  if (S.colorear === 'programa' && typeof prepararTema === 'function' && capaLotes) { prepararTema(); restilar(); pintarLeyenda(); }
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
}

/* ── Hojas del coordinador ── */
let _progHoja = null; // hoja del programa abierta (para repintarla si llegan cambios)
function abrirHojaProg(titulo, html, clave) { abrirHoja(titulo, html, 'alta'); _progHoja = {clave, titulo, html}; }
/* Repintar una hoja abierta porque llegaron cambios de la nube: si no cambió nada no se toca (no se pierde lo que el
   coordinador está eligiendo); si cambió, se conservan los campos que ya había tocado y el desplazamiento.
   Devuelve false si no hizo falta repintar. */
function repintarHojaProg(titulo, html, clave) {
  if (_progHoja && _progHoja.clave === clave && _progHoja.titulo === titulo && _progHoja.html === html) return false;
  const body = $('hojaBody'), y = body.scrollTop, act = document.activeElement && body.contains(document.activeElement) ? document.activeElement.id : '', guard = {};
  body.querySelectorAll('input[id], select[id], textarea[id]').forEach(el => {
    const cambio = el.type === 'checkbox' ? el.checked !== el.defaultChecked : el.tagName === 'SELECT' ? el.value !== ((Array.from(el.options).find(o => o.defaultSelected) || el.options[0] || {}).value) : el.value !== el.defaultValue;
    if (cambio) guard[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  });
  abrirHojaProg(titulo, html, clave);
  Object.entries(guard).forEach(([id, v]) => { const el = $(id); if (!el) return;
    if (el.type === 'checkbox') el.checked = v; else if (el.tagName !== 'SELECT' || Array.from(el.options).some(o => o.value === v)) el.value = v; });
  body.scrollTop = y; if (act && $(act)) try { $(act).focus({preventScroll: true}); } catch (_) {}
  return true;
}
function soltarHojaProg() { _progHoja = null; }
const hojaProgAbierta = () => _progHoja && $('hoja').classList.contains('abierta') && $('hojaTitulo').textContent === _progHoja.titulo ? _progHoja.clave : '';
function progHojaLote(cod, refresco = false) {
  const R = progCalcular(), L = R.lotes[cod]; if (!L) return;
  const p = L.p, l = LOTES[cod], coord = coordOk(), cola = (R.colas[L.f] || []).filter(x => !x.fuera && x.pend > 0), i = cola.indexOf(L);
  const nc = cola.filter(x => !x.enCorte), iN = L.enCorte ? -1 : nc.indexOf(L); // los lotes en corte van primero y no se reordenan
  const kvs = `<div class="kvs">${kv('Frente', nomFrente(L.f) + (L.movido ? ` (en el plan: ${nomFrente(p.frente)})` : ''))}${kv('Plan original', `Semana ${p.sem || '—'} · ${L.semIni ? fechaCortaDM(L.semIni) + ' a ' + fechaCortaDM(L.semFin) : '—'} · secuencia ${p.sec || '—'}`)}
    ${kv('Toneladas', `${nfT.format(L.ton)} t${L.ton !== Number(p.ton) ? ` (plan ${nfT.format(p.ton)} t)` : ''} · ${nfHa.format(p.area || 0)} ha`)}
    ${L.fin ? kv('Estado', `Cosechado el ${fechaCorta(L.fin)}`) : L.fuera ? kv('Estado', 'Fuera de programa' + (L.motivo ? ': ' + L.motivo : '')) : kv('Programa ajustado', L.ini ? `${diaTxt(L.ini)}${L.finP !== L.ini ? ' a ' + diaTxt(L.finP) : ''} · ${L.dias.length} día${L.dias.length === 1 ? '' : 's'}` : 'sin fecha')}
    ${L.atraso ? kv('Contra el plan', `${L.atraso} día${L.atraso === 1 ? '' : 's'} de atraso`) : L.adelanto ? kv('Contra el plan', `${L.adelanto} día${L.adelanto === 1 ? '' : 's'} de adelanto`) : L.ini ? kv('Contra el plan', 'a tiempo') : ''}
    ${!L.fin && !L.fuera && i >= 0 ? kv('Lugar en la cola', `${i + 1} de ${cola.length} en ${nomFrente(L.f)}`) : ''}
    ${L.real ? kv('Báscula', `${nfT.format(L.real)} t de ${nfT.format(L.ton)} (${nf0.format(L.ton ? L.real / L.ton * 100 : 0)} %) · desde ${fechaCortaDM(L.iniReal)}`) : ''}
    ${L.fin ? cosComparar(L) : L.real && p.area ? kv('TCH a la fecha', `${nfTch.format(L.real / p.area)} t/ha (estimado ${nfTch.format(L.ton / p.area)})`) : ''}
    ${L.real && !L.fin && L.real >= L.ton ? kv('Aviso', 'La báscula ya supera lo estimado: márquelo terminado o corrija las toneladas.') : ''}</div>
    ${L.real ? `<h4>Entregas de báscula</h4><div class="prog-bas">${Object.values(R.E.bas).filter(b => b.cod === cod).sort((a, b) => a.fecha.localeCompare(b.fecha)).map(b => `<button type="button" data-plb="${esc(b.fecha)}" ${coord ? '' : 'disabled'}><span>${esc(diaTxt(b.fecha))}</span><b>${nfT.format(b.t)} t</b></button>`).join('')}</div>` : ''}`;
  const ops = progFrentes().filter(f => f !== L.f).map(f => `<option value="${esc(f)}">${esc(nomFrente(f))}</option>`).join('');
  const ctrl = !coord ? '' : L.fin ? `<h4>Corregir lo cosechado</h4>${formCosechado(L, R)}<div class="acciones"><button type="button" class="btn sec" data-pl="reabrir">${ico('rotate')} Reabrir (no está cosechado)</button></div>`
    : `<h4>Ajustar el programa</h4>
      ${L.fuera ? `<div class="acciones"><button type="button" class="btn pri" data-pl="volver">${ico('play')} Volver al programa</button></div>` : `
      <div class="acciones prog-orden"><button type="button" class="btn sec" data-pl="primero" ${iN > 0 ? '' : 'disabled'}>${ico('chevUp')} Cortar a continuación</button><button type="button" class="btn ter" data-pl="subir" ${iN > 0 ? '' : 'disabled'}>Subir uno</button><button type="button" class="btn ter" data-pl="bajar" ${iN >= 0 && iN < nc.length - 1 ? '' : 'disabled'}>Bajar uno</button></div>
      ${L.enCorte ? '<p class="pie">Este lote ya tiene báscula: el frente lo termina antes de seguir con la cola.</p>' : ''}
      <h4>Lote cosechado</h4>${formCosechado(L, R)}
      <label class="campo">Mover a otro frente<span class="prog-fila"><select id="plFrente"><option value="" selected disabled>Elija el frente…</option>${ops}</select><button type="button" class="btn sec" data-pl="mover">Mover</button></span><small class="ayuda">Entra a ese frente a continuación de lo que corta hoy.</small></label>
      <label class="campo">Sacar del programa<span class="prog-fila"><select id="plMotivo">${MOTIVOS_FUERA.map(m => `<option>${m}</option>`).join('')}</select><button type="button" class="btn ter" data-pl="sacar">Sacar</button></span><small class="ayuda">El frente sigue con el próximo lote; vuelve cuando lo reincorpore.</small></label>`}
      <label class="campo">Toneladas estimadas (re-aforo)<span class="prog-fila"><input id="plTon" type="number" inputmode="decimal" min="0" step="1" value="${Math.round(L.ton)}"><button type="button" class="btn sec" data-pl="ton">Guardar</button></span>${L.ton !== Number(p.ton) ? `<button type="button" class="enlace" data-pl="tonplan">Volver a las del plan (${nfT.format(p.ton)} t)</button>` : ''}</label>`;
  const tit = `Lote ${cod} · ${p.hac || (l && l.hac) || ''}`, html = `${kvs}
    <div class="acciones">${coord ? `<button type="button" class="btn pri" data-pl="bascula">${ico('plus')} Registrar báscula</button>` : ''}${l && l.nPoly ? `<button type="button" class="btn sec" data-pl="mapa">${ico('map')} Ver en el mapa</button>` : ''}</div>${ctrl}`;
  if (refresco) { if (!repintarHojaProg(tit, html, 'lote|' + cod)) return; } else abrirHojaProg(tit, html, 'lote|' + cod);
  $('hojaBody').querySelectorAll('[data-plb]').forEach(b => b.addEventListener('click', () => progHojaBascula(b.dataset.plb, '', cod)));
  enlazarHojaLote(cod);
}
/* Lote cosechado: el coordinador anota la fecha, el área cosechada y las toneladas; la app compara con lo estimado
   (TCH estimado = toneladas estimadas del lote / área del plan). Sin toneladas anotadas usa la báscula. */
function cosCalc(L, a, t) {
  const aP = Number(L.p.area) || 0, aU = a > 0 ? a : aP, tU = t > 0 ? t : L.real || 0, tchE = aP ? L.ton / aP : 0;
  return {aP, aU, tU, tchE, tchR: aU && tU ? tU / aU : 0, tEstA: tchE * aU, deT: t > 0 ? 'anotadas' : L.real ? 'báscula' : ''};
}
const difTxt = (x, y, nf) => { const d = x - y, pc = y ? d / y * 100 : 0; return `${d >= 0 ? '+' : '−'}${nf.format(Math.abs(d))} (${d >= 0 ? '+' : '−'}${nf0.format(Math.abs(pc))} %)`; };
const difCls = (x, y) => !y ? 'est-neutro' : x / y >= 1 ? 'est-bien' : x / y >= 0.9 ? 'est-medio' : 'est-mal';
function cosCmpHtml(L, a, t) {
  const c = cosCalc(L, a, t);
  if (!c.tU || !c.aU) return '<p class="pie">Escriba el área y las toneladas cosechadas para compararlas con lo estimado.</p>';
  const fila = (nom, real, est, nf, u) => `<div class="prog-cmp-f"><span>${nom}</span><b>${nf.format(real)} ${u}</b><small>${est ? `estimado ${nf.format(est)} ${u}` : 'sin estimado'}</small>${est ? `<em class="chip ${difCls(real, est)}">${difTxt(real, est, nf)}</em>` : ''}</div>`;
  return `<div class="prog-cmp">${fila('TCH real', c.tchR, c.tchE, nfTch, 't/ha')}${fila('Toneladas', c.tU, L.ton, nfT, 't')}${c.aU !== c.aP ? fila('Área', c.aU, c.aP, nfHaTab, 'ha') : ''}</div>
    ${c.aU !== c.aP ? `<p class="pie">Para las ${nfHaTab.format(c.aU)} ha cosechadas se estimaban ${nfT.format(c.tEstA)} t.</p>` : ''}`;
}
function cosComparar(L) {
  const c = cosCalc(L, L.areaC, L.tonC);
  return `${kv('Área cosechada', `${nfHaTab.format(c.aU)} ha${L.areaC ? '' : ' (la del plan)'}`)}${c.tU ? kv('Toneladas cosechadas', `${nfT.format(c.tU)} t${c.deT === 'báscula' || Math.abs(c.tU - L.real) < 0.5 ? ' (báscula)' : L.real ? ` (báscula ${nfT.format(L.real)} t)` : ' (anotadas)'}`) : ''}</div>${cosCmpHtml(L, L.areaC, L.tonC)}<div class="kvs">`;
}
function formCosechado(L, R) {
  const fe = L.fin || (L.ultReal && L.ultReal < R.hoy ? L.ultReal : R.hoy), a = L.areaC || Number(L.p.area) || '', t = L.tonC || (L.real ? Math.round(L.real * 10) / 10 : '');
  return `<div class="prog-cos">
      <label class="campo">Fecha de cosecha<input id="plCosF" type="date" max="${esc(R.hoy)}" value="${esc(fe)}"></label>
      <label class="campo">Área cosechada (ha)<input id="plCosA" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(a)}"></label>
      <label class="campo">Toneladas cosechadas<input id="plCosT" type="number" inputmode="decimal" min="0" step="0.1" value="${esc(t)}" placeholder="${L.real ? '' : 'sin báscula'}"></label>
    </div><div id="plCosCmp">${cosCmpHtml(L, Number(a), Number(t))}</div>
    ${!L.fin && L.ultReal && L.ultReal < R.hoy ? `<p class="pie">La fecha propuesta es la de su última báscula (${esc(diaTxt(L.ultReal).toLowerCase())}), para que cuente en su semana.</p>` : ''}
    <div class="acciones"><button type="button" class="btn pri" data-pl="terminar">${ico('check')} ${L.fin ? 'Guardar cambios' : 'Lote cosechado'}</button></div>`;
}
function leerCosechado(L, R) {
  const fe = $('plCosF').value, a = $('plCosA').value === '' ? 0 : Number($('plCosA').value), t = $('plCosT').value === '' ? 0 : Number($('plCosT').value), aP = Number(L.p.area) || 0;
  if (!isoOk(fe) || fe > R.hoy) { toast('Elija la fecha de cosecha (hoy o antes).'); return null; }
  if (!(a >= 0) || !(t >= 0)) { toast('El área y las toneladas deben ser números positivos.'); return null; }
  if (aP && a > aP * 1.5) { toast(`El área cosechada (${nfHaTab.format(a)} ha) es mucho mayor que la del lote (${nfHaTab.format(aP)} ha): revísela.`, {tipo: 'mal'}); return null; }
  const tch = t / (a || aP); if (t && tch > 250) { toast(`Da ${nf0.format(tch)} t/ha: revise el área o las toneladas.`, {tipo: 'mal'}); return null; }
  return {fe, a: Math.round(a * 100) / 100, t: Math.round(t * 10) / 10};
}
/* Lo marcado «Lote cosechado» (plan de CASUR o Montelimar) se ve en el mapa como cosechado y deja de salir vencido.
   Si el lote ya trae su corte de los datos de la zafra, manda ese. Devuelve true si algo cambió. */
function progAplicarCosechados(redibujar = true) {
  if (typeof LOTES === 'undefined' || !LOTES) return false;
  const E = progEstado(); let cambio = false;
  Object.values(LOTES).forEach(l => {
    if (!l._cosFeed) l._cosFeed = {c: !!l.cosechado, f: l.fCorte || ''};
    const x = E.lote[l.cod], fin = x && x.fin && !l._cosFeed.c ? x.fin : '', antes = l.cosApp ? l.cosApp.fin : '';
    if (fin) { l.cosechado = true; l.fCorte = fin; l.cosApp = {fin, areaC: Number(x.areaC) || 0, tonC: Number(x.tonC) || 0}; }
    else if (l.cosApp) { l.cosechado = l._cosFeed.c; l.fCorte = l._cosFeed.f; delete l.cosApp; }
    if (antes !== fin) cambio = true;
  });
  if (cambio && redibujar) {
    if (typeof calcularSemanas === 'function') calcularSemanas();
    if (typeof capaLotes !== 'undefined' && capaLotes && typeof restilar === 'function') { if (typeof prepararTema === 'function') prepararTema(); restilar(); if (typeof pintarLeyenda === 'function') pintarLeyenda(); }
    if (typeof selCod !== 'undefined' && selCod && $('card') && !$('card').classList.contains('oculta') && typeof renderCard === 'function') renderCard();
  }
  return cambio;
}
/* Desde la tarjeta del lote en el mapa: la hoja del programa (lote del plan) o la de Montelimar. */
function abrirCosechaLote(cod) { const l = LOTES[cod]; if (!l) return; if (COSECHA && COSECHA.lotes[cod]) progHojaLote(cod); else progHojaMonte(cod); }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-cosh]'); if (b) abrirCosechaLote(b.dataset.cosh); });
/* Lote de Montelimar (fuera del plan de CASUR): fecha programada y «Lote cosechado» con área y toneladas contra el aforo. */
function progHojaMonte(cod, refresco = false) {
  const l = LOTES[cod]; if (!l) return;
  const x = progEstado().lote[cod] || {}, coord = coordOk(), hoy = isoHoy(), area = l.areaAforo || l.areaShape || 0, fin = l._cosFeed && l._cosFeed.c ? '' : x.fin || '';
  const L = {cod, p: {area}, ton: l.tonEst > 0 ? l.tonEst : 0, real: 0, ultReal: '', fin, areaC: fin && x.areaC > 0 ? Number(x.areaC) : 0, tonC: fin && x.tonC > 0 ? Number(x.tonC) : 0}, d = l.fProg ? diasPara(l.fProg) : null;
  const estado = l._cosFeed && l._cosFeed.c ? `Cosechado el ${fechaCorta(l._cosFeed.f)} (datos de la zafra)` : fin ? `Cosechado el ${fechaCorta(fin)}` : d === null ? 'Sin fecha programada' : d < 0 ? `Vencido: programado el ${fechaCorta(l.fProg)} (hace ${-d} día${d === -1 ? '' : 's'})` : `Programado el ${fechaCorta(l.fProg)}`;
  const kvs = `<div class="kvs">${kv('Cosecha', 'Montelimar (fuera del plan de CASUR)')}${kv('Zona', l.zona || '')}${kv('Área', `${nfHaTab.format(area)} ha`)}${kv('Toneladas estimadas (aforo)', L.ton ? `${nfT.format(L.ton)} t · ${nfTch.format(L.ton / (area || 1))} t/ha` : '')}${kv('Estado', estado)}
    ${fin ? cosComparar(L) : ''}</div>`;
  const ctrl = !coord || (l._cosFeed && l._cosFeed.c) ? '' : `<h4>${fin ? 'Corregir lo cosechado' : 'Lote cosechado'}</h4>${formCosechado(L, {hoy})}${fin ? `<div class="acciones"><button type="button" class="btn sec" data-pl="reabrir">${ico('rotate')} Reabrir (no está cosechado)</button></div>` : ''}`;
  const tit = `Lote ${cod} · ${l.hac || ''}`, html = `${kvs}<div class="acciones">${l.nPoly ? `<button type="button" class="btn sec" data-pl="mapa">${ico('map')} Ver en el mapa</button>` : ''}</div>${ctrl}`;
  if (refresco) { if (!repintarHojaProg(tit, html, 'monte|' + cod)) return; } else abrirHojaProg(tit, html, 'monte|' + cod);
  const cmp = () => { if ($('plCosCmp')) $('plCosCmp').innerHTML = cosCmpHtml(L, Number($('plCosA').value), Number($('plCosT').value)); };
  ['plCosA', 'plCosT'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', cmp); });
  $('hojaBody').querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.pl;
    if (a === 'mapa') { soltarHojaProg(); cerrarHoja(); mostrarTab('mapa'); seleccionarLote(cod, {zoom: true}); }
    else if (a === 'terminar') { const v = leerCosechado(L, {hoy}); if (!v) return; const nuevo = !fin;
      if (progCambio('lote', {cod, fin: v.fe, areaC: v.a || null, tonC: v.t || null})) toast(nuevo ? `Lote ${cod} (Montelimar) cosechado el ${diaTxt(v.fe).toLowerCase()}.` : `Lote ${cod}: datos de cosecha guardados.`, {tipo: 'bien'}); }
    else if (a === 'reabrir') progCambio('lote', {cod, fin: null, areaC: null, tonC: null});
  }));
}
/* Orden de la cola: el número «ord» de cada lote. Para poner L en la posición pos de la lista (lotes sin báscula del frente,
   ya ordenados) basta un cambio con el punto medio entre sus nuevos vecinos; si los vecinos tienen el mismo número, se renumera. */
function ordEn(lista, L, pos) {
  const xs = lista.filter(x => x !== L), a = xs[pos - 1], b = xs[pos];
  const ord = !a && !b ? 1 : !a ? b.ord - 1 : !b ? a.ord + 1 : a.ord < b.ord ? (a.ord + b.ord) / 2 : null;
  if (ord != null) return [['lote', {cod: L.cod, ord}]];
  xs.splice(pos, 0, L);
  return xs.map((x, k) => [x, k + 1]).filter(([x, o]) => x === L || x.ord !== o).map(([x, o]) => ['lote', {cod: x.cod, ord: o}]);
}
/* «A continuación»: después del último lote sin báscula que el frente tiene programado hoy (o primero de la cola, tras los que están en corte). */
function posTrasHoy(R, f, nc, L) {
  const hoyD = (progDia(R, R.desde)[f] || []).map(x => R.lotes[x.cod]).filter(x => x && x !== L && nc.includes(x));
  const xs = nc.filter(x => x !== L), ult = hoyD.length ? hoyD.reduce((m, x) => xs.indexOf(x) > xs.indexOf(m) ? x : m) : null;
  return ult ? xs.indexOf(ult) + 1 : 0;
}
function enlazarHojaLote(cod) {
  const cmp = () => { const L = progCalcular().lotes[cod]; if (L && $('plCosCmp')) $('plCosCmp').innerHTML = cosCmpHtml(L, Number($('plCosA').value), Number($('plCosT').value)); };
  ['plCosA', 'plCosT'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', cmp); });
  $('hojaBody').querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => {
    const R = progCalcular(), L = R.lotes[cod], a = b.dataset.pl, cola = (R.colas[L.f] || []).filter(x => !x.fuera && x.pend > 0), i = cola.indexOf(L);
    if (a === 'mapa') { soltarHojaProg(); cerrarHoja(); irLoteCosecha(cod); }
    else if (a === 'bascula') progHojaBascula(progFecha && progFecha <= isoHoy() ? progFecha : isoHoy(), '', cod, true);
    else if (a === 'primero') { if (L.enCorte) return; const nc = cola.filter(x => !x.enCorte);
      if (progCambios(ordEn(nc, L, posTrasHoy(R, L.f, nc, L)))) toast(`El lote ${cod} se corta a continuación en ${nomFrente(L.f)}.`, {tipo: 'bien'}); }
    else if (a === 'subir' || a === 'bajar') { if (L.enCorte) return; const nc = cola.filter(x => !x.enCorte), iN = nc.indexOf(L), pos = iN + (a === 'subir' ? -1 : 1);
      if (iN < 0 || pos < 0 || pos > nc.length - 1) return; progCambios(ordEn(nc, L, pos)); }
    else if (a === 'terminar') { const v = leerCosechado(L, R); if (!v) return; const nuevo = !L.fin;
      if (progCambio('lote', {cod, fin: v.fe, areaC: v.a || null, tonC: v.t || null})) toast(nuevo ? `Lote ${cod} cosechado el ${diaTxt(v.fe).toLowerCase()}. El frente sigue con el próximo lote.` : `Lote ${cod}: datos de cosecha guardados.`, {tipo: 'bien'}); }
    else if (a === 'reabrir') progCambio('lote', {cod, fin: null, areaC: null, tonC: null});
    else if (a === 'mover') { const f = $('plFrente').value; if (!f) { toast('Elija a qué frente pasa el lote.'); return; } if (f === L.f) return; const nc = (R.colas[f] || []).filter(x => !x.fuera && x.pend > 0 && !x.enCorte);
      const lista = ordEn(nc, L, posTrasHoy(R, f, nc, L)), yo = lista.find(([, d]) => d.cod === cod); yo[1].frente = f === L.p.frente ? null : f;
      if (progCambios(lista)) toast(`Lote ${cod} pasa a ${nomFrente(f)}.`, {tipo: 'bien'}); }
    else if (a === 'sacar') progCambio('lote', {cod, fuera: true, motivo: $('plMotivo').value});
    else if (a === 'volver') progCambio('lote', {cod, fuera: null, motivo: null});
    else if (a === 'ton') { const t = Number($('plTon').value); if (!(t > 0)) { toast('Escriba las toneladas estimadas.'); return; } progCambio('lote', {cod, ton: Math.round(t)}); toast('Toneladas guardadas: el programa se recalculó.', {tipo: 'bien'}); }
    else if (a === 'tonplan') progCambio('lote', {cod, ton: null});
  }));
}
function progHojaFrente(f) {
  const R = progCalcular(), E = R.E, fecha = progFecha, aj = E.dia[f + '|' + fecha], plan = (COSECHA.frentes[f] || {}).cap, cap0 = capEn(E, f, fecha) || 0;
  abrirHojaProg(`${nomFrente(f)} · ajustes`, `
    <label class="campo">Capacidad normal del frente (t/día)<input id="pfCap" type="number" inputmode="decimal" min="0" step="10" value="${cap0 || ''}" placeholder="${plan ? 'Plan: ' + nfT.format(plan) + ' t/día (o la de cada lote)' : ''}"><small class="ayuda">Vacío = la capacidad del plan para cada lote. Rige desde el ${esc(diaTxt(fecha))}: los días anteriores quedan con la que tenían.</small></label>
    <h4>Solo el ${esc(diaTxt(fecha, true))}</h4>
    <label class="campo">Toneladas a cortar ese día<input id="pfDia" type="number" inputmode="decimal" min="0" step="10" value="${aj && aj.t > 0 ? aj.t : ''}" placeholder="Vacío = la capacidad normal"></label>
    <label class="interruptor"><input type="checkbox" id="pfSin" ${aj && aj.t === 0 ? 'checked' : ''}><span>Sin corte ese día</span></label>
    <label class="campo">Motivo<select id="pfMot">${['', ...MOTIVOS_SIN_CORTE].map(m => `<option value="${m}" ${aj && aj.motivo === m ? 'selected' : ''}>${m || 'Sin motivo'}</option>`).join('')}</select></label>
    <label class="campo">Fecha de inicio del frente<input id="pfIni" type="date" value="${esc(inicioFrente(f, E))}"></label>
    <div class="acciones"><button type="button" class="btn pri" id="pfOk">${ico('check')} Guardar</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`, 'frente|' + f);
  $('pfOk').addEventListener('click', () => {
    const lista = [], cap = Number($('pfCap').value) || 0, t = Number($('pfDia').value) || 0, sin = $('pfSin').checked, mot = $('pfMot').value, ini = $('pfIni').value;
    if (cap0 !== cap) lista.push(['cap', {f, t: cap || null, fecha}]);
    const nuevo = sin ? {t: 0, motivo: mot} : t > 0 ? {t, motivo: mot} : null;
    if (JSON.stringify(nuevo) !== JSON.stringify(aj || null)) lista.push(['dia', nuevo ? Object.assign({f, fecha}, nuevo) : {f, fecha, t: null}]);
    if (ini && ini !== inicioFrente(f, E)) lista.push(['inicio', {f, fecha: ini}]);
    soltarHojaProg(); cerrarHoja();
    if (lista.length && progCambios(lista)) toast('Ajustes guardados: el programa se recalculó.', {tipo: 'bien'});
  });
}
function progHojaMeta() {
  const R = progCalcular(), E = R.E, cr = cargaViaje(R, ''), hoy = isoHoy(), d0 = progFecha && progFecha > hoy ? progFecha : hoy, m0 = metaEn(E, d0);
  abrirHojaProg('Meta diaria y transporte', `<label class="campo">Meta de molienda (t por día)<input id="pmMeta" type="number" inputmode="decimal" min="1" step="50" value="${m0}"><small class="ayuda">Presupuesto: ${nfT.format(META_PPTO)} t/día.</small></label>
    <label class="campo">La meta rige desde<input id="pmDesde" type="date" value="${esc(d0)}" min="${esc(masDias(COSECHA.inicio || hoy, -30))}"><small class="ayuda">Los días anteriores conservan la meta que tenían. Ponga una fecha pasada solo para corregir una meta mal puesta.</small></label>
    <label class="campo">Carga estándar por viaje (t)<input id="pmTv" type="number" inputmode="decimal" min="0" step="0.5" value="${E.tv || ''}" placeholder="Ejemplo: 30"><small class="ayuda">Toneladas promedio por camión o rastra, para calcular los viajes del día. ${cr && cr.real ? `Promedio real de la báscula: ${nfTch.format(cr.t)} t por viaje (la app usa el real cuando hay viajes registrados).` : 'Cuando la báscula tenga viajes, la app usa el promedio real.'}</small></label>
    <div class="acciones"><button type="button" class="btn pri" id="pmOk">${ico('check')} Guardar</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`, 'meta|');
  $('pmOk').addEventListener('click', () => { const t = Number($('pmMeta').value), tv = Number($('pmTv').value) || 0, desde = $('pmDesde').value || d0; if (!(t > 0)) { toast('Escriba la meta en toneladas.'); return; }
    if (!isoOk(desde)) { toast('Elija desde qué día rige la meta.'); return; } soltarHojaProg(); cerrarHoja();
    if (Math.round(t) !== m0 || desde !== d0 || tv !== (E.tv || 0)) progCambio('meta', {t: Math.round(t), tv: tv > 0 ? Math.round(tv * 10) / 10 : null, fecha: desde}); });
}
async function progDiaTodos() {
  const R = progCalcular(), fecha = progFecha, aj = R.E.dia['*|' + fecha];
  if (aj) { progCambio('dia', {f: '*', fecha, t: null}); return; }
  abrirHojaProg(`Sin corte · ${diaTxt(fecha)}`, `<p>Ningún frente corta ese día; todo el programa se corre un día.</p>
    <label class="campo">Motivo<select id="pdMot">${MOTIVOS_SIN_CORTE.map(m => `<option>${m}</option>`).join('')}</select></label>
    <div class="acciones"><button type="button" class="btn pri" id="pdOk">${ico('stop')} Día sin corte</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`, 'todos|');
  $('pdOk').addEventListener('click', () => { const m = $('pdMot').value; soltarHojaProg(); cerrarHoja(); progCambio('dia', {f: '*', fecha, t: 0, motivo: m}); });
}
function progHojaLista(tipo) {
  const R = progCalcular(), xs = Object.values(R.lotes);
  const sel = tipo === 'fuera' ? xs.filter(L => L.fuera && !L.fin) : tipo === 'atraso' ? xs.filter(L => L.atraso && L.inicio && !L.fin).sort((a, b) => b.atraso - a.atraso) : tipo === 'corte' ? xs.filter(L => L.enCorte).sort((a, b) => a.f.localeCompare(b.f, 'es', {numeric: true})) : [];
  if (tipo === 'fin') {
    abrirHojaProg('Fin proyectado por frente', `<div class="kvs">${progFrentes().map(f => kv(nomFrente(f), R.fin[f] ? `${fechaCorta(R.fin[f])} · ${nfT.format((R.colas[f] || []).filter(L => !L.fuera).reduce((s, L) => s + L.pend, 0))} t por cortar` : '—')).join('')}</div>
      <p class="pie">Al ritmo de la capacidad de cada frente, desde hoy y sin días sin corte adicionales.</p>`, 'fin|'); return;
  }
  const det = L => tipo === 'fuera' ? esc(L.motivo || 'sin motivo') : tipo === 'corte' ? `báscula ${nfT.format(L.real)} de ${nfT.format(L.ton)} t · desde ${esc(diaTxt(L.iniReal))}` : `${L.atraso} d de atraso · ${L.iniReal ? 'inició' : 'inicia'} ${esc(diaTxt(L.inicio))} · plan sem. ${L.p.sem}`;
  abrirHojaProg(tipo === 'fuera' ? 'Lotes fuera de programa' : tipo === 'corte' ? 'Lotes en corte' : 'Lotes atrasados contra el plan', sel.length ? `<div class="cos-lista">${sel.map(L => `<button type="button" class="cos-fila" data-cod="${esc(L.cod)}"><span class="cos-sec">${esc(L.f)}</span><span class="cos-nom"><b>${esc(L.cod)}</b> ${esc(L.p.hac || '')}<small>${det(L)} · faltan ${nfT.format(L.pend)} t</small></span>${ico('chevRight')}</button>`).join('')}</div>` : '<p class="vacio">Ninguno.</p>', 'lista|' + tipo);
  $('hojaBody').querySelectorAll('.cos-fila').forEach(b => b.addEventListener('click', () => progHojaLote(b.dataset.cod)));
}

/* ── Fase 2: báscula, tiempos perdidos y parte diario ── */
/* Registrar o corregir la báscula de un lote en un día (toneladas entregadas ese día; una entrada por lote y día). */
function progHojaBascula(fecha, f = '', cod = '', desdeLote = false) {
  if (!coordOk()) return;
  const R = progCalcular(), E = R.E, hoy = isoHoy(); if (fecha > hoy) fecha = hoy;
  const sug = []; const D = progDia(R, fecha);
  (f ? [f] : progFrentes()).forEach(ff => (D[ff] || []).forEach(x => { if (!sug.includes(x.cod)) sug.push(x.cod); }));
  Object.values(R.lotes).filter(L => L.enCorte && (!f || L.f === f)).forEach(L => { if (!sug.includes(L.cod)) sug.push(L.cod); });
  const ya = Object.values(E.bas).filter(b => b.fecha === fecha && (!f || (b.f || (R.lotes[b.cod] || {}).f) === f));
  const act = cod ? E.bas[fecha + '|' + cod] : null, L0 = cod ? R.lotes[cod] : null;
  const ops = progFrentes().map(x => `<option value="${esc(x)}" ${(act ? act.f : L0 ? L0.f : f) === x ? 'selected' : ''}>${esc(nomFrente(x))}</option>`).join('');
  abrirHojaProg(`Báscula${f ? ' · ' + nomFrente(f) : ''}`, `
    <label class="campo">Día<input id="pbFecha" type="date" value="${esc(fecha)}" min="${esc(masDias(COSECHA.inicio || hoy, -30))}" max="${hoy}"></label>
    ${sug.length && !cod ? `<p class="pie">Lotes del programa${f ? ' de este frente' : ''}:</p><div class="prog-sug">${sug.slice(0, 12).map(c => `<button type="button" class="chip-btn" data-sug="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <label class="campo">Lote<input id="pbLote" type="text" list="pbLotes" inputmode="text" autocomplete="off" value="${esc(cod)}" placeholder="Código del lote"></label>
    <datalist id="pbLotes">${Object.keys(R.lotes).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <p class="pie" id="pbInfo"></p>
    <div class="prog-2"><label class="campo">Toneladas entregadas ese día<input id="pbTon" type="number" inputmode="decimal" min="0" step="0.01" value="${act ? act.t : ''}"></label>
      <label class="campo">Viajes (camiones)<input id="pbViajes" type="number" inputmode="numeric" min="0" step="1" value="${act && act.v ? act.v : ''}" placeholder="Opcional"></label></div>
    <label class="campo">Frente que lo cortó<select id="pbFrente">${ops}</select></label>
    <label class="interruptor"><input type="checkbox" id="pbFin" ${L0 && L0.fin === fecha ? 'checked' : ''}><span>Con esta entrega el lote quedó terminado</span></label>
    <div class="acciones"><button type="button" class="btn pri" id="pbOk">${ico('check')} Guardar</button>${act ? `<button type="button" class="btn peligro" id="pbBorrar">${ico('trash')} Borrar</button>` : ''}<button type="button" class="btn ter" id="pbNo">Cancelar</button></div>
    ${ya.length ? `<h4>Ya registrado ese día</h4><div class="prog-bas">${ya.map(b => `<button type="button" data-ya="${esc(b.cod)}"><span>${esc(b.cod)} · ${esc(nomFrente(b.f || (R.lotes[b.cod] || {}).f || ''))}</span><b>${nfT.format(b.t)} t</b></button>`).join('')}</div>` : ''}`, 'bascula|' + fecha);
  const info = () => { const c = $('pbLote').value.trim().toUpperCase(), L = R.lotes[c] || R.lotes[$('pbLote').value.trim()], el = $('pbInfo'); if (!el) return;
    if (!L) { el.textContent = c ? 'Ese código no está en el plan de cosecha.' : ''; return; }
    el.textContent = `${L.p.hac || ''} · ${nomFrente(L.f)} · estimado ${nfT.format(L.ton)} t · báscula acumulada ${nfT.format(L.real)} t${L.fin ? ' · terminado' : ''}`;
    if (!act) $('pbFrente').value = L.f; };
  $('pbLote').addEventListener('input', info); info();
  $('hojaBody').querySelectorAll('[data-sug]').forEach(b => b.addEventListener('click', () => { $('pbLote').value = b.dataset.sug; info(); $('pbTon').focus(); }));
  $('hojaBody').querySelectorAll('[data-ya]').forEach(b => b.addEventListener('click', () => progHojaBascula(fecha, f, b.dataset.ya)));
  $('pbNo').addEventListener('click', () => { soltarHojaProg(); if (desdeLote && cod) progHojaLote(cod); else cerrarHoja(); });
  if ($('pbBorrar')) $('pbBorrar').addEventListener('click', async () => {
    if (!await preguntar(`¿Borrar la báscula del lote ${cod}?`, `${nfT.format(act.t)} t del ${diaTxt(fecha)}.`, 'Borrar', 'Cancelar')) return;
    const lista = [['bascula', {fecha, cod, t: null}]]; if (L0 && L0.fin === fecha) lista.push(['lote', {cod, fin: null}]);
    soltarHojaProg(); cerrarHoja(); progCambios(lista); toast('Báscula borrada.');
  });
  $('pbOk').addEventListener('click', () => {
    const fe = $('pbFecha').value || fecha, raw = $('pbLote').value.trim(), c = R.lotes[raw] ? raw : R.lotes[raw.toUpperCase()] ? raw.toUpperCase() : '', t = Number($('pbTon').value), v = Math.round(Number($('pbViajes').value) || 0), ff = $('pbFrente').value, fin = $('pbFin').checked;
    if (!c) { toast('Escriba un lote del plan de cosecha.'); $('pbLote').focus(); return; }
    if (!(t > 0)) { toast('Escriba las toneladas de báscula.'); $('pbTon').focus(); return; }
    if (!isoOk(fe) || fe > hoy) { toast('La báscula no puede ser de un día que no ha llegado.'); return; }
    if (fe < masDias(COSECHA.inicio || hoy, -30)) { toast('Esa fecha es de antes de la zafra.'); return; }
    const lista = [];
    if (act && (fe !== fecha || c !== cod)) lista.push(['bascula', {fecha, cod, t: null}]); // cambió el día o el lote
    lista.push(['bascula', Object.assign({fecha: fe, cod: c, t: Math.round(t * 100) / 100, f: ff}, v > 0 ? {v} : {})]);
    const L = R.lotes[c];
    if (fin && L.fin !== fe) lista.push(['lote', {cod: c, fin: fe}]); else if (!fin && L.fin === fe) lista.push(['lote', {cod: c, fin: null}]);
    else if (!fin && L.fin && L.fin < fe) lista.push(['lote', {cod: c, fin: fe}]); // entrega después de «terminado»: termina ese día
    if (L.fuera) lista.push(['lote', {cod: c, fuera: null, motivo: null}]);
    soltarHojaProg(); cerrarHoja();
    if (progCambios(lista)) toast(`Báscula guardada: ${c} · ${nfT.format(t)} t${v > 0 ? ` · ${v} viajes` : ''}${fin ? ' · lote terminado' : ''}.`, {tipo: 'bien'});
  });
}
const horasEntre = (a, b) => { if (!a || !b) return 0; const m = s => { const [h, mi] = s.split(':').map(Number); return h * 60 + mi; }; let d = m(b) - m(a); if (d < 0) d += 1440; return Math.round(d / 6) / 10; };
/* Registrar un tiempo perdido: frente (o todos), causa de la lista oficial, horas y nota. */
function progHojaParada(fecha, f = '', id = '') {
  if (!coordOk()) return;
  const R = progCalcular(), E = R.E, p = id ? E.par[id] : null, causas = progCausas(E), ff = p ? p.f : f || '*';
  abrirHojaProg('Tiempo perdido', `
    <label class="campo">Frente<select id="ppFrente"><option value="*" ${ff === '*' ? 'selected' : ''}>Todos los frentes</option>${progFrentes().map(x => `<option value="${esc(x)}" ${ff === x ? 'selected' : ''}>${esc(nomFrente(x))}</option>`).join('')}</select></label>
    <label class="campo">Causa<select id="ppCausa">${causas.map(c => `<option ${p && p.causa === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}${p && p.causa && !causas.includes(p.causa) ? `<option selected>${esc(p.causa)}</option>` : ''}<option value="__nueva">+ Agregar otra causa…</option></select></label>
    <label class="campo" id="ppNuevaC" hidden>Nueva causa (queda en la lista)<input id="ppNueva" type="text" maxlength="60" placeholder="Nombre de la causa"></label>
    <div class="prog-horas"><label class="campo">Desde<input id="ppIni" type="time" value="${esc(p && p.ini || '')}"></label><label class="campo">Hasta<input id="ppFin" type="time" value="${esc(p && p.fin || '')}"></label><label class="campo">Horas<input id="ppHoras" type="number" inputmode="decimal" min="0" max="24" step="0.25" value="${esc(p ? p.horas : '')}"></label></div>
    <p class="pie" id="ppPerd"></p>
    <label class="campo">Nota<input id="ppNota" type="text" maxlength="140" value="${esc(p && p.nota || '')}" placeholder="Opcional: qué pasó"></label>
    <div class="acciones"><button type="button" class="btn pri" id="ppOk">${ico('check')} Guardar</button>${p ? `<button type="button" class="btn peligro" id="ppBorrar">${ico('trash')} Borrar</button>` : ''}<button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>
    <button type="button" class="enlace" id="ppCausas">Lista de causas</button>`, 'parada|' + fecha);
  const calc = () => { const h = horasEntre($('ppIni').value, $('ppFin').value); if (h) $('ppHoras').value = h; const q = perdidaDe(R, {fecha, f: $('ppFrente').value, horas: Number($('ppHoras').value) || 0}); $('ppPerd').textContent = q.h ? `≈ ${nfT.format(q.t)} t que se dejaron de cortar (capacidad de ${E.horas} h por día).` : ''; };
  ['ppIni', 'ppFin'].forEach(k => $(k).addEventListener('change', calc)); $('ppHoras').addEventListener('input', calc); $('ppFrente').addEventListener('change', calc); calc();
  $('ppCausa').addEventListener('change', e => { $('ppNuevaC').hidden = e.target.value !== '__nueva'; if (!$('ppNuevaC').hidden) $('ppNueva').focus(); });
  $('ppCausas').addEventListener('click', progHojaCausas);
  if ($('ppBorrar')) $('ppBorrar').addEventListener('click', () => { soltarHojaProg(); cerrarHoja(); progCambio('parada', {id, borrar: true}); toast('Tiempo perdido borrado.'); });
  $('ppOk').addEventListener('click', () => {
    let causa = $('ppCausa').value; const lista = [], h = Number($('ppHoras').value) || horasEntre($('ppIni').value, $('ppFin').value);
    if (causa === '__nueva') { causa = $('ppNueva').value.trim().replace(/\s+/g, ' '); if (!causa) { toast('Escriba el nombre de la causa.'); return; } if (!progCausas(E).includes(causa)) lista.push(['causa', {nombre: causa}]); }
    if (!(h > 0) || h > 24) { toast('Escriba las horas perdidas (o la hora de inicio y fin).'); return; }
    lista.push(['parada', {id: id || progUid(), fecha, f: $('ppFrente').value, causa, ini: $('ppIni').value || null, fin: $('ppFin').value || null, horas: h, nota: $('ppNota').value.trim() || null}]);
    soltarHojaProg(); cerrarHoja();
    if (progCambios(lista)) toast(`Tiempo perdido guardado: ${nf.format(h)} h · ${causa}.`, {tipo: 'bien'});
  });
}
function progHojaCausas() {
  const E = progCalcular().E, act = progCausas(E), quitadas = Object.keys(E.causas).filter(c => E.causas[c] === false).concat(CAUSAS_BASE.filter(c => E.causas[c] === false)).filter((c, i, a) => a.indexOf(c) === i);
  abrirHojaProg('Causas de tiempo perdido', `<p class="pie">Lista oficial: agregue las causas desde «Tiempo perdido» → «Agregar otra causa». Quitar una causa no borra los registros que ya la usan.</p>
    <div class="prog-bas">${act.map(c => `<button type="button" data-qc="${esc(c)}"><span>${esc(c)}</span><b>Quitar</b></button>`).join('')}</div>
    ${quitadas.length ? `<h4>Quitadas</h4><div class="prog-bas">${quitadas.map(c => `<button type="button" data-rc="${esc(c)}"><span>${esc(c)}</span><b>Volver a usar</b></button>`).join('')}</div>` : ''}
    <label class="campo">Agregar causa<span class="prog-fila"><input id="pcNueva" type="text" maxlength="60" placeholder="Nombre de la causa"><button type="button" class="btn sec" id="pcOk">Agregar</button></span></label>`, 'causas|');
  $('hojaBody').querySelectorAll('[data-qc]').forEach(b => b.addEventListener('click', () => { progCambio('causa', {nombre: b.dataset.qc, quitar: true}); progHojaCausas(); }));
  $('hojaBody').querySelectorAll('[data-rc]').forEach(b => b.addEventListener('click', () => { progCambio('causa', {nombre: b.dataset.rc}); progHojaCausas(); }));
  $('pcOk').addEventListener('click', () => { const c = $('pcNueva').value.trim().replace(/\s+/g, ' '); if (!c) return; progCambio('causa', {nombre: c}); progHojaCausas(); });
}
/* Datos del parte diario de cosecha de un día. */
function datosParte(F) {
  const R = progCalcular(), E = R.E, fs = progFrentes(), pars = paradasDia(R, F);
  const frentes = fs.map(f => { const rd = realDe(R, F, f), real = sumaT(rd), prog = progProgDia(R, f, F), pf = pars.filter(p => frenteParado(R, p, f));
    const h = pf.reduce((s, p) => s + (Number(p.horas) || 0), 0), tp = pf.reduce((s, p) => s + (p.f === '*' ? (Number(p.horas) || 0) * progProgDia(R, f, F, true) / (E.horas || 24) : perdidaDe(R, p).t), 0);
    return {f, real, prog, pct: prog ? real / prog * 100 : null, h, tp, lotes: rd, v: viajesDe(rd), tv: tConViajes(rd), causas: [...new Set(pf.map(p => p.causa))]}; }).filter(x => x.real || x.prog || x.h);
  const sf = sumaT(realDe(R, F, ''));
  const real = frentes.reduce((s, x) => s + x.real, 0) + sf, prog = frentes.reduce((s, x) => s + x.prog, 0);
  const ini = COSECHA.inicio && COSECHA.inicio <= F ? COSECHA.inicio : R.min, nd = difDias(F, ini) + 1;
  let realAc = 0, progAc = 0, metaAc = 0; Object.values(E.bas).forEach(b => { if (b.fecha <= F) realAc += b.t; });
  for (let d = ini; d <= F; d = masDias(d, 1)) { metaAc += metaEn(E, d); fs.forEach(f => { progAc += progProgDia(R, f, d); }); }
  const planTot = Object.values(R.lotes).reduce((s, L) => s + L.ton, 0);
  const term = Object.values(R.lotes).filter(L => L.fin === F), termAc = Object.values(R.lotes).filter(L => L.fin && L.fin <= F).length;
  const causas = {}; pars.forEach(p => { const q = perdidaDe(R, p); const c = causas[p.causa] || (causas[p.causa] = {h: 0, t: 0}); c.h += q.hf; c.t += q.t; });
  const viajes = frentes.reduce((s, x) => s + x.v, 0), tViajes = frentes.reduce((s, x) => s + x.tv, 0);
  return {F, E, frentes, real, prog, meta: metaEn(E, F), pars, causas, viajes, tViajes, sinFrente: sf, dia: nd, realAc, progAc, metaAc, planTot, term, termAc,
    hP: pars.reduce((s, p) => s + perdidaDe(R, p).hf, 0), tP: pars.reduce((s, p) => s + perdidaDe(R, p).t, 0)};
}
function progParte(F) {
  const P = datosParte(F), pct = (a, b) => b ? nf0.format(a / b * 100) + ' %' : '—';
  abrirHojaProg(`Parte diario · ${diaTxt(F)}`, `
    <p class="pie">${esc(diaTxt(F, true))} · día ${P.dia} de zafra</p>
    <div class="cifras c4">${cifra('Molienda real', conUnidad(nfT.format(P.real), ' t'))}${cifra('Meta', conUnidad(nfT.format(P.meta), ' t'))}${cifra('Cumplimiento meta', pct(P.real, P.meta), 'c-est')}${cifra('Programado', conUnidad(nfT.format(P.prog), ' t'))}</div>
    <h4>Por frente</h4>
    <div class="tabla compacta"><table><thead><tr><th>Frente</th><th>Prog.</th><th>Báscula</th><th>%</th><th>h perd.</th>${P.viajes ? '<th>Viajes</th>' : ''}</tr></thead><tbody>
      ${P.frentes.map(x => `<tr><td>${esc(nomFrente(x.f))}</td><td>${nfT.format(x.prog)}</td><td><b>${nfT.format(x.real)}</b></td><td>${x.pct === null ? '—' : nf0.format(x.pct)}</td><td>${x.h ? nf.format(x.h) : ''}</td>${P.viajes ? `<td>${x.v || ''}</td>` : ''}</tr>`).join('')}
      ${P.sinFrente ? `<tr><td>Sin frente</td><td></td><td><b>${nfT.format(P.sinFrente)}</b></td><td></td><td></td>${P.viajes ? '<td></td>' : ''}</tr>` : ''}
      <tr class="total"><td>Total</td><td>${nfT.format(P.prog)}</td><td><b>${nfT.format(P.real)}</b></td><td>${P.prog ? nf0.format(P.real / P.prog * 100) : '—'}</td><td>${P.hP ? nf.format(P.hP) : ''}</td>${P.viajes ? `<td>${nf0.format(P.viajes)}</td>` : ''}</tr></tbody></table></div>
    ${P.viajes ? `<p class="pie">${ico('truck')} Transporte: ${nf0.format(P.viajes)} viajes · ${nfTch.format(P.tViajes / P.viajes)} t por viaje en promedio.</p>` : ''}
    ${P.frentes.some(x => x.lotes.length) ? `<h4>Lotes cortados</h4><p class="pie">${P.frentes.filter(x => x.lotes.length).map(x => `<b>${esc(nomFrente(x.f))}:</b> ${x.lotes.map(l => `${esc(l.cod)} (${nfT.format(l.t)} t)`).join(', ')}`).join('<br>')}</p>` : ''}
    ${P.term.length ? `<h4>Lotes terminados (${P.term.length})</h4><p class="pie">${P.term.map(L => `${esc(L.cod)}: ${nfT.format(L.real)} t${L.p.area ? ` · TCH real ${nfTch.format(L.real / L.p.area)} (plan ${nfTch.format(L.p.tch || 0)})` : ''}`).join('<br>')}</p>` : ''}
    <h4>Tiempos perdidos</h4>${P.pars.length ? `<div class="tabla compacta envuelve"><table><thead><tr><th>Causa</th><th>Horas</th><th>t perdidas</th></tr></thead><tbody>${Object.entries(P.causas).sort((a, b) => b[1].h - a[1].h).map(([c, v]) => `<tr><td>${esc(c)}</td><td>${nf.format(v.h)}</td><td>${nfT.format(v.t)}</td></tr>`).join('')}<tr class="total"><td>Total</td><td>${nf.format(P.hP)}</td><td>${nfT.format(P.tP)}</td></tr></tbody></table></div>` : '<p class="vacio">Sin tiempos perdidos registrados.</p>'}
    ${P.pars.some(p => p.f === '*') ? '<p class="pie">Horas por frente: una parada de todos los frentes cuenta en cada frente que cortaba.</p>' : ''}
    <h4>Acumulado de zafra</h4>
    <div class="kvs">${kv('Molienda real', `${nfT.format(P.realAc)} t`)}${kv('Programado', `${nfT.format(P.progAc)} t · ${pct(P.realAc, P.progAc)}`)}${kv('Meta acumulada', `${nfT.format(P.metaAc)} t · ${pct(P.realAc, P.metaAc)}`)}${kv('Avance del plan', `${pct(P.realAc, P.planTot)} de ${nfT.format(P.planTot)} t`)}${kv('Lotes terminados', nf0.format(P.termAc))}</div>
    <button type="button" class="btn pri ancho grande" id="ptImg">${ico('share')} Enviar parte por WhatsApp</button>
    <div class="acciones"><button type="button" class="btn sec" id="ptXls">${ico('download')} Excel del programa y avance</button></div>`, 'parte|' + F);
  $('ptImg').addEventListener('click', async () => { const b = await imagenParte(P); if (b) compartirImagen(b, `parte_cosecha_${F}.jpg`); });
  $('ptXls').addEventListener('click', excelPrograma);
}
/* Imagen del parte diario para compartir. */
function imagenParte(P) {
  const W = 1080, fr = P.frentes, cs = Object.entries(P.causas).sort((a, b) => b[1].h - a[1].h).slice(0, 8);
  const H = 520 + fr.length * 58 + 70 + (cs.length ? 90 + cs.length * 50 : 70) + 300 + (P.viajes ? 50 : 0), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), az = '#002f5f', gris = '#4b5563';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = az; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#fff'; x.font = '800 46px Arial'; x.fillText('Parte diario de cosecha', 60, 78);
  x.font = '600 28px Arial'; x.fillText(`${diaTxt(P.F, true)} · día ${P.dia} de zafra`, 60, 122);
  let y = 230; x.fillStyle = gris; x.font = '700 26px Arial'; x.fillText('MOLIENDA REAL (BÁSCULA)', 60, y);
  y += 72; x.fillStyle = P.real >= P.meta ? '#0a6b31' : '#8a5300'; x.font = '800 76px Arial'; const tr = nfT.format(P.real) + ' t'; x.fillText(tr, 60, y);
  x.fillStyle = gris; x.font = '600 30px Arial'; x.fillText(`de ${nfT.format(P.meta)} t de meta · ${P.meta ? nf0.format(P.real / P.meta * 100) : 0} % · programado ${nfT.format(P.prog)} t`, 60, y + 48);
  y += 76; x.fillStyle = '#e5e7eb'; x.fillRect(60, y, W - 120, 22); x.fillStyle = P.real >= P.meta ? '#0a6b31' : '#d97706'; x.fillRect(60, y, (W - 120) * Math.min(1, P.meta ? P.real / P.meta : 0), 22);
  y += 70; const col = [60, 360, 560, 760, 900];
  x.fillStyle = az; x.fillRect(40, y - 40, W - 80, 56); x.fillStyle = '#fff'; x.font = '700 26px Arial'; ['Frente', 'Programado', 'Báscula', '%', 'h perd.'].forEach((t, i) => x.fillText(t, col[i], y - 2));
  y += 58; x.font = '600 28px Arial';
  fr.forEach((f, i) => { if (i % 2) { x.fillStyle = '#f2f6f9'; x.fillRect(40, y - 40, W - 80, 58); } x.fillStyle = '#111'; [nomFrente(f.f), nfT.format(f.prog), nfT.format(f.real), f.pct === null ? '—' : nf0.format(f.pct), f.h ? nf.format(f.h) : ''].forEach((t, j) => { x.font = (j === 2 ? '800 ' : '600 ') + '28px Arial'; x.fillText(t, col[j], y); }); y += 58; });
  x.fillStyle = '#dde8f2'; x.fillRect(40, y - 40, W - 80, 58); x.fillStyle = '#111'; x.font = '800 28px Arial'; ['Total', nfT.format(P.prog), nfT.format(P.real), P.prog ? nf0.format(P.real / P.prog * 100) : '—', P.hP ? nf.format(P.hP) : ''].forEach((t, j) => x.fillText(t, col[j], y));
  if (P.viajes) { y += 60; x.fillStyle = '#111'; x.font = '600 28px Arial'; x.fillText(`Transporte: ${nf0.format(P.viajes)} viajes · ${nfTch.format(P.tViajes / P.viajes)} t por viaje`, 60, y); y -= 10; }
  y += 90; x.fillStyle = gris; x.font = '700 26px Arial'; x.fillText('TIEMPOS PERDIDOS', 60, y); y += 50; x.font = '600 28px Arial'; x.fillStyle = '#111';
  if (!cs.length) { x.fillText('Sin tiempos perdidos registrados.', 60, y); y += 50; }
  cs.forEach(([cn, v]) => { x.fillText(cn.length > 40 ? cn.slice(0, 39) + '…' : cn, 60, y); x.fillText(`${nf.format(v.h)} h · ≈ ${nfT.format(v.t)} t`, 700, y); y += 50; });
  y += 40; x.fillStyle = gris; x.font = '700 26px Arial'; x.fillText('ACUMULADO DE ZAFRA', 60, y); y += 50; x.fillStyle = '#111'; x.font = '600 28px Arial';
  [[`Molienda real: ${nfT.format(P.realAc)} t`, `Meta: ${nfT.format(P.metaAc)} t (${P.metaAc ? nf0.format(P.realAc / P.metaAc * 100) : 0} %)`], [`Programado: ${nfT.format(P.progAc)} t`, `Avance del plan: ${P.planTot ? nf.format(P.realAc / P.planTot * 100) : 0} %`], [`Lotes terminados: ${nf0.format(P.termAc)}`, '']].forEach(([a, b]) => { x.fillText(a, 60, y); x.fillText(b, 560, y); y += 46; });
  x.fillStyle = '#64748b'; x.font = '600 22px Arial'; x.fillText('Generado por CASUR Maps · ' + new Date().toLocaleString('es-NI'), 60, H - 40);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

/* ── Excel del programa ── */
function excelPrograma() {
  const R = progCalcular(); if (!R) return;
  const fs = progFrentes(), fechas = Object.keys(R.dias).sort(), fx = s => parseISO(s) || '';
  const diario = [], resumen = [];
  fechas.forEach(d => { const D = R.dias[d]; let tot = 0;
    const porF = fs.map(f => { const xs = D[f] || []; xs.forEach(x => { const L = R.lotes[x.cod]; diario.push([fx(d), nomFrente(f), x.cod, L.p.hac || '', esInterCod(x.cod) ? 'Caña Intercambio' : 'CASUR', x.t, L.ini === d ? (L.finP === d ? 'Inicia y termina' : 'Inicia') : L.finP === d ? 'Termina' : 'Continúa', L.atraso || '']); }); const t = sumaT(xs); tot += t; return t; });
    const mt = metaEn(R.E, d); resumen.push([fx(d), ...porF, tot, mt, mt ? tot / mt * 100 : '']); });
  const sorted = Object.values(R.lotes).sort((a, b) => a.f.localeCompare(b.f, 'es', {numeric: true}) || (a.inicio || '9').localeCompare(b.inicio || '9') || a.ord - b.ord);
  const porLote = sorted.map(L => [nomFrente(L.f), L.cod, L.p.hac || '', L.p.sem || '', fx(L.semIni), L.ton, L.pend, fx(L.ini), fx(L.finP), L.dias.length || '', L.atraso || '', L.adelanto || '', L.fin ? 'Cosechado' : L.fuera ? 'Fuera de programa' : L.ini ? 'Programado' : '', L.motivo || '', L.movido ? 'Sí (plan: ' + nomFrente(L.p.frente) + ')' : '']);
  porLote.forEach((f, i) => { const L = sorted[i]; const c = L.fin ? cosCalc(L, L.areaC, L.tonC) : null; f.splice(7, 0, L.real || '', c ? c.aU || '' : '', c ? c.tU || '' : '', c && c.tchR ? c.tchR : L.real && L.p.area ? L.real / L.p.area : '', c && c.tchR && c.tchE ? (c.tchR / c.tchE - 1) * 100 : '', fx(L.iniReal), fx(L.fin)); });
  const bas = Object.values(R.E.bas).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.cod.localeCompare(b.cod, 'es', {numeric: true})).map(b => { const L = R.lotes[b.cod]; return [fx(b.fecha), nomFrente(b.f || (L && L.f) || ''), b.cod, L ? L.p.hac || '' : '', b.t, b.v || '', b.v ? b.t / b.v : '', L && L.fin === b.fecha ? 'Sí' : '']; });
  const par = Object.values(R.E.par).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.ini || '').localeCompare(String(b.ini || ''))).map(p => { const q = perdidaDe(R, p); return [fx(p.fecha), p.f === '*' ? 'Todos' : nomFrente(p.f), p.causa || '', p.ini || '', p.fin || '', q.h, q.t, p.nota || '']; });
  const avance = []; const fBas = Object.keys(R.realDia).concat(Object.values(R.E.par).map(p => p.fecha)).sort(), d0 = fBas[0];
  if (d0) for (let d = d0 < (COSECHA.inicio || d0) ? d0 : COSECHA.inicio || d0; d <= R.hoy; d = masDias(d, 1)) fs.forEach(f => { const real = sumaT(realDe(R, d, f)), prog = progProgDia(R, f, d), pf = paradasDia(R, d).filter(p => frenteParado(R, p, f)), h = pf.reduce((s, p) => s + (Number(p.horas) || 0), 0); const v = viajesDe(realDe(R, d, f)); if (real || prog || h) avance.push([fx(d), nomFrente(f), prog, real, prog ? real / prog * 100 : '', h || '', v || '', pf.map(p => p.causa).filter(Boolean).join(', ')]); });
  const sub = subXlsx(`meta ${nfT.format(R.E.meta)} t/día · capacidad de cada frente · desde ${fechaCorta(R.desde)}`);
  descargarBlob(`programa_cosecha_${fechaLocalTxt(new Date())}.xlsx`, crearXlsx([
    {nombre: 'Molienda diaria', titulo: 'Molienda programada por día', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, ...fs.map(f => ({t: nomFrente(f) + ' (t)', w: 11, f: 'int'})), {t: 'Total (t)', w: 11, f: 'int'}, {t: 'Meta (t)', w: 10, f: 'int'}, {t: '% de la meta', w: 10, f: 'd1'}], filas: resumen},
    {nombre: 'Programa diario', titulo: 'Programa diario por frente y lote', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, {t: 'Frente', w: 11}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Categoría', w: 15}, {t: 'Toneladas del día', w: 12, f: 'int'}, {t: 'Fase', w: 14}, {t: 'Días de atraso', w: 9, f: 'int'}], filas: diario},
    {nombre: 'Programa por lote', titulo: 'Programa ajustado por lote contra el plan', sub, cols: [{t: 'Frente', w: 11}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Semana plan', w: 8, f: 'int'}, {t: 'Inicio semana plan', w: 12, f: 'fecha'}, {t: 'Toneladas estimadas', w: 12, f: 'int'}, {t: 'Toneladas pendientes', w: 12, f: 'int'}, {t: 'Báscula (t)', w: 11, f: 'int'}, {t: 'Área cosechada (ha)', w: 10, f: 'd2'}, {t: 'Toneladas cosechadas', w: 11, f: 'int'}, {t: 'TCH real', w: 9, f: 'd1'}, {t: 'TCH real vs estimado (%)', w: 11, f: 'd1'}, {t: 'Inicio real', w: 12, f: 'fecha'}, {t: 'Cosechado', w: 12, f: 'fecha'}, {t: 'Inicio programado', w: 12, f: 'fecha'}, {t: 'Fin programado', w: 12, f: 'fecha'}, {t: 'Días de corte', w: 8, f: 'int'}, {t: 'Días de atraso', w: 8, f: 'int'}, {t: 'Días de adelanto', w: 8, f: 'int'}, {t: 'Estado', w: 15}, {t: 'Motivo', w: 16}, {t: 'Cambió de frente', w: 16}], filas: porLote},
    {nombre: 'Avance diario', titulo: 'Avance diario: programado contra báscula por frente', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, {t: 'Frente', w: 11}, {t: 'Programado (t)', w: 12, f: 'int'}, {t: 'Báscula (t)', w: 12, f: 'int'}, {t: '% cumplimiento', w: 11, f: 'd1'}, {t: 'Horas perdidas', w: 10, f: 'd1'}, {t: 'Viajes', w: 8, f: 'int'}, {t: 'Causas', w: 30}], filas: avance},
    {nombre: 'Semanas', titulo: 'Avance por semana: plan original, programado y báscula', sub, cols: [{t: 'Semana de zafra', w: 9, f: 'int'}, {t: 'Lunes', w: 12, f: 'fecha'}, {t: 'Domingo', w: 12, f: 'fecha'}, {t: 'Plan original (t)', w: 12, f: 'int'}, {t: 'Programado (t)', w: 12, f: 'int'}, {t: 'Meta (t)', w: 11, f: 'int'}, {t: 'Báscula (t)', w: 12, f: 'int'}, {t: '% del programado', w: 10, f: 'd1'}, {t: '% de la meta', w: 10, f: 'd1'}, {t: 'Horas perdidas', w: 10, f: 'd1'}, {t: 'Viajes', w: 8, f: 'int'}, {t: 'Lotes terminados', w: 9, f: 'int'}], filas: filasSemanas(R)},
    {nombre: 'Báscula', titulo: 'Báscula por lote y día', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, {t: 'Frente', w: 11}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Toneladas', w: 11, f: 'd1'}, {t: 'Viajes', w: 8, f: 'int'}, {t: 't por viaje', w: 9, f: 'd1'}, {t: 'Terminó el lote', w: 10}], filas: bas},
    {nombre: 'Tiempos perdidos', titulo: 'Tiempos perdidos', sub: subXlsx(`toneladas perdidas = horas × capacidad del frente / ${R.E.horas} h`), cols: [{t: 'Fecha', w: 12, f: 'fecha'}, {t: 'Frente', w: 11}, {t: 'Causa', w: 26}, {t: 'Desde', w: 8}, {t: 'Hasta', w: 8}, {t: 'Horas', w: 8, f: 'd1'}, {t: 'Toneladas perdidas', w: 12, f: 'int'}, {t: 'Nota', w: 30}], filas: par}
  ]));
  toast('Excel del programa generado.', {tipo: 'bien'});
}

/* ── Tarjeta del lote y capa del mapa ── */
function progLoteHtml(l) {
  const L = progLote(l.cod); if (!L) return '';
  const bas = L.real ? ` · báscula ${nfT.format(L.real)} de ${nfT.format(L.ton)} t` : '';
  const cc = L.fin ? cosCalc(L, L.areaC, L.tonC) : null, txt = L.fin ? `Cosechado el ${fechaCorta(L.fin)}${cc.tchR ? ` · TCH real ${nfTch.format(cc.tchR)} (estimado ${nfTch.format(cc.tchE)})` : ''}` : L.enCorte ? `En corte desde ${diaTxt(L.iniReal)}${bas}${L.finP ? ' · termina ' + diaTxt(L.finP) : ''}` : L.fuera ? `Fuera de programa${L.motivo ? ': ' + L.motivo : ''}` : L.ini ? `${nomFrente(L.f)} · ${diaTxt(L.ini)}${L.finP !== L.ini ? ' a ' + diaTxt(L.finP) : ''}` : 'Sin fecha en el programa';
  const vs = L.atraso ? ` · ${L.atraso} d de atraso` : L.adelanto ? ` · ${L.adelanto} d de adelanto` : '';
  return kv('Programa ajustado', txt + vs);
}
function claseProg(l) {
  const L = progLote(l.cod); if (!L) return null;
  if (L.fin) return 4; if (L.fuera) return 5; if (L.enCorte) return 0; if (!L.ini) return null;
  const hoy = isoHoy(), d = difDias(L.ini, hoy);
  if (L.ini <= hoy && L.finP >= hoy) return 0;
  if (d >= 0 && d <= 7) return 1;
  return L.atraso ? 3 : 2;
}

progIniciar();
