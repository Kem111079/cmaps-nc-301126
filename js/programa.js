/* ── Programa de cosecha (fase 1): programa diario por frente, molienda del día y reprogramación automática ──
   El Coordinador de cosecha cambia el programa; los cambios se guardan como registros (eventos) en Supabase
   (docs/supabase_v7_programa.sql) y todos los teléfonos con Cosecha arman el mismo programa a partir de ellos.
   Sin internet, los cambios del coordinador esperan en este teléfono y se envían solos al volver la señal.
   Programa = cola de lotes de cada frente (orden de la secuencia del plan, o el que ponga el coordinador), cortada día a día
   con la capacidad del frente (t/día). Lo que cambia (lote terminado, movido, fuera de programa, capacidad, día sin corte)
   recorre las fechas de los lotes que siguen. La semana del plan original queda como base para medir atraso o adelanto. */
const PROG_EV = 'casur_prog_ev', PROG_COLA = 'casur_prog_cola', META_PPTO = 4800;
const MOTIVOS_FUERA = ['Lluvia', 'Acceso o camino', 'Madurez', 'Quema', 'Decisión del ingenio', 'Otro'];
const MOTIVOS_SIN_CORTE = ['Lluvia', 'Ingenio parado', 'Domingo o feriado', 'Falta de transporte', 'Mantenimiento', 'Otro'];
const leerJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (_) { return def; } };
const grabarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
let _progVer = 1, _progMemo = null, _progSync = {en: false, at: 0, err: '', t: null};
const progServ = () => leerJSON(PROG_EV, {n: 0, ev: []});
const progCola = () => leerJSON(PROG_COLA, []);
const progUid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

/* ── Fechas como texto AAAA-MM-DD (sin horas: el programa es por día) ── */
const isoHoy = () => fechaLocalTxt(new Date());
const masDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const difDias = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(a) - p(b)) / 864e5); };
const lunesDe = iso => { const [y, m, d] = iso.split('-').map(Number), w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return masDias(iso, -((w + 6) % 7)); };
const diaTxt = (iso, largo = false) => { const d = parseISO(iso); if (!d) return '—'; const t = d.toLocaleDateString('es-NI', largo ? {weekday: 'long', day: 'numeric', month: 'long'} : {weekday: 'short', day: 'numeric', month: 'short'}); return t.charAt(0).toUpperCase() + t.slice(1); };
const secNum = s => { const m = /\.(\d+)$/.exec(String(s || '')); return m ? Number(m[1]) : 9999; };

/* ── Registro de cambios ── */
function progEventos() {
  const s = progServ(), vistos = new Set(s.ev.map(e => e.u));
  return s.ev.concat(progCola().filter(e => !vistos.has(e.u)));
}
/* Estado del programa a partir de los registros, en orden. Un valor null borra el ajuste. */
function progEstado() {
  const E = {meta: META_PPTO, cap: {}, dia: {}, inicio: {}, lote: {}};
  for (const e of progEventos()) {
    const d = e.d || {};
    if (e.t === 'meta') { if (d.t > 0) E.meta = Number(d.t); }
    else if (e.t === 'cap' && d.f) { if (d.t > 0) E.cap[d.f] = Number(d.t); else delete E.cap[d.f]; }
    else if (e.t === 'dia' && d.f && d.fecha) { const k = d.f + '|' + d.fecha; if (d.t == null) delete E.dia[k]; else E.dia[k] = {t: Math.max(0, Number(d.t) || 0), motivo: d.motivo || ''}; }
    else if (e.t === 'inicio' && d.f) { if (d.fecha) E.inicio[d.f] = d.fecha; else delete E.inicio[d.f]; }
    else if (e.t === 'lote' && d.cod) { const x = E.lote[d.cod] || (E.lote[d.cod] = {}); Object.entries(d).forEach(([k, v]) => { if (k === 'cod') return; if (v === null || v === '') delete x[k]; else x[k] = v; }); }
  }
  return E;
}
/* Guardar un cambio del coordinador: queda en la cola, se aplica de inmediato y se envía cuando haya internet. */
function progCambio(t, d) {
  if (!coordOk()) { toast('Solo el Coordinador de cosecha puede cambiar el programa.'); return false; }
  const c = progCola(); c.push({u: progUid(), t, d, ts: new Date().toISOString(), por: S.tecnico || ''});
  if (!grabarJSON(PROG_COLA, c)) { toast('No se pudo guardar el cambio en este teléfono.', {tipo: 'mal'}); return false; }
  _progVer++; progRefrescar(); progSincronizar();
  return true;
}
function progCambios(lista) { // varios cambios juntos (por ejemplo, subir un lote = cambiar el orden de dos)
  if (!coordOk()) { toast('Solo el Coordinador de cosecha puede cambiar el programa.'); return false; }
  const c = progCola(), ts = new Date().toISOString(); lista.forEach(([t, d]) => c.push({u: progUid(), t, d, ts, por: S.tecnico || ''}));
  if (!grabarJSON(PROG_COLA, c)) { toast('No se pudo guardar el cambio en este teléfono.', {tipo: 'mal'}); return false; }
  _progVer++; progRefrescar(); progSincronizar();
  return true;
}

/* ── Sincronización con Supabase ── */
const clavePanelGuardada = () => { try { return localStorage.getItem('casur_panel_clave') || null; } catch (_) { return null; } };
async function progSincronizar(forzar = false) {
  if (!nubeLista() || !navigator.onLine || _progSync.en || !COSECHA) return;
  if (!forzar && !progCola().length && Date.now() - _progSync.at < 60000) return;
  _progSync.en = true; let cambio = false;
  try {
    const cola = progCola(), args = {p_id: idDispositivo(), p_clave: clavePanelGuardada()};
    if (cola.length && coordOk()) await nubeRpc('cos_enviar', Object.assign({p_eventos: cola.slice(0, 300).map(e => ({uid: e.u, tipo: e.t, datos: Object.assign({}, e.d, {ts: e.ts, por: e.por})}))}, args), 15000);
    const s = progServ(), filas = await nubeRpc('cos_leer', Object.assign({p_desde: s.n || 0}, args), 15000) || [];
    if (filas.length) {
      const vistos = new Set(s.ev.map(e => e.u));
      filas.forEach(f => { if (!vistos.has(f.uid)) { const d = Object.assign({}, f.datos); const ts = d.ts || f.creado, por = d.por || ''; delete d.ts; delete d.por; s.ev.push({u: f.uid, t: f.tipo, d, ts, por, n: f.n}); } s.n = Math.max(s.n || 0, Number(f.n) || 0); });
      grabarJSON(PROG_EV, s); cambio = true;
    }
    const enNube = new Set(progServ().ev.map(e => e.u)), resta = progCola().filter(e => !enNube.has(e.u));
    if (resta.length !== progCola().length) { grabarJSON(PROG_COLA, resta); cambio = true; }
    _progSync.err = ''; _progSync.at = Date.now();
    if (filas.length >= 5000) setTimeout(() => progSincronizar(true), 500);
  } catch (e) {
    _progSync.err = /cos_leer|cos_enviar|PGRST202|function|404/i.test(e.message) ? 'falta ejecutar el script v7 en Supabase'
      : /coordinador/i.test(e.message) ? 'este teléfono no tiene permiso de Coordinador en la nube'
      : /permiso de cosecha/i.test(e.message) ? 'este teléfono no tiene permiso de Cosecha en la nube' : 'sin conexión con la nube';
  } finally {
    _progSync.en = false;
    if (cambio) _progVer++;
    progRefrescar(!cambio);
  }
}
function progIniciar() {
  window.addEventListener('online', () => progSincronizar(true));
  clearInterval(_progSync.t);
  _progSync.t = setInterval(() => { if (document.visibilityState === 'visible' && cosechaOk() && (document.body.dataset.tab === 'cosecha' || progCola().length || S.colorear === 'programa')) progSincronizar(true); }, 120000);
}

/* ── Cálculo del programa ── */
function progFrentes() { return frentesPlan(); }
function inicioFrente(f, E) {
  if (E.inicio[f]) return E.inicio[f];
  const fs = Object.values(COSECHA.lotes).filter(p => p.frente === f && p.fecha).map(p => p.fecha).sort();
  const ini = fs.length ? lunesDe(fs[0]) : COSECHA.inicio;
  return COSECHA.inicio && ini < COSECHA.inicio ? COSECHA.inicio : ini;
}
function capFrente(f, E) { const d = COSECHA.frentes[f] || {}; return E.cap[f] || d.cap || 0; }
/* Capacidad de un frente en un día: ajuste del día (frente o todos), si no la capacidad del frente o la del lote en el plan. */
function capDelDia(f, fecha, E, lote) {
  const x = E.dia[f + '|' + fecha] || E.dia['*|' + fecha];
  if (x) return x.t;
  if (E.cap[f]) return E.cap[f];
  return (lote && lote.p.cap) || capFrente(f, E);
}
function progCalcular() {
  if (!COSECHA) return null;
  const hoy = isoHoy();
  if (_progMemo && _progMemo.v === _progVer && _progMemo.hoy === hoy) return _progMemo;
  const E = progEstado(), desde = COSECHA.inicio && hoy < COSECHA.inicio ? COSECHA.inicio : hoy;
  const lotes = {}, colas = {}, dias = {}, fin = {};
  Object.entries(COSECHA.lotes).forEach(([cod, p]) => {
    const x = E.lote[cod] || {}, f = x.frente || p.frente; if (!f) return;
    const ton = x.ton > 0 ? Number(x.ton) : Number(p.ton) || 0;
    const L = {cod, p, f, ord: x.ord != null ? Number(x.ord) : secNum(p.sec), ton, pend: x.fin ? 0 : ton, fin: x.fin || '', fuera: !!x.fuera, motivo: x.motivo || '', movido: !!x.frente && x.frente !== p.frente, ini: '', finP: '', dias: []};
    const sem = p.fecha ? lunesDe(p.fecha) : ''; L.semIni = sem; L.semFin = sem ? masDias(sem, 6) : '';
    lotes[cod] = L; (colas[f] || (colas[f] = [])).push(L);
  });
  Object.values(colas).forEach(c => c.sort((a, b) => a.ord - b.ord || a.cod.localeCompare(b.cod, 'es', {numeric: true})));
  Object.entries(colas).forEach(([f, cola]) => {
    let dia = inicioFrente(f, E); if (dia < desde) dia = desde;
    let resto = null, vueltas = 0;
    for (const L of cola) {
      if (L.fuera || L.pend <= 0) continue;
      let falta = L.pend;
      while (falta > 0.5) {
        if (resto === null) resto = capDelDia(f, dia, E, L);
        if (resto <= 0.5) { dia = masDias(dia, 1); resto = null; if (++vueltas > 730) break; continue; }
        const t = Math.min(falta, resto);
        ((dias[dia] || (dias[dia] = {}))[f] || (dias[dia][f] = [])).push({cod: L.cod, t});
        if (!L.ini) L.ini = dia; L.finP = dia; L.dias.push(dia); falta -= t; resto -= t;
      }
      if (vueltas > 730) break;
    }
    fin[f] = cola.reduce((m, L) => L.finP > m ? L.finP : m, '');
  });
  Object.values(lotes).forEach(L => { // atraso o adelanto contra la semana del plan original
    L.atraso = L.ini && L.semFin && L.ini > L.semFin ? difDias(L.ini, L.semFin) : 0;
    L.adelanto = L.ini && L.semIni && L.ini < L.semIni ? difDias(L.semIni, L.ini) : 0;
  });
  const ultimo = Object.keys(dias).sort().pop() || desde;
  _progMemo = {v: _progVer, hoy, E, desde, lotes, colas, dias, fin, ultimo};
  return _progMemo;
}
const progDia = (R, fecha) => R.dias[fecha] || {};
const sumaT = xs => xs.reduce((s, x) => s + x.t, 0);
/* Estado de un lote en el programa (tarjeta del lote y capa del mapa). */
function progLote(cod) {
  if (!COSECHA || !cosechaOk()) return null;
  const R = progCalcular(); return R ? R.lotes[cod] || null : null;
}

/* ── Vista «Programa» en la pestaña Cosecha ── */
let progFecha = '';
function progEstadoNube() {
  const n = progCola().length, hora = _progSync.at ? new Date(_progSync.at).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit'}) : '';
  if (!nubeLista()) return `<p class="prog-nube">${ico('alert')} Sin nube: el programa solo vive en este teléfono.</p>`;
  return `<p class="prog-nube${_progSync.err && !/conexión/.test(_progSync.err) ? ' mal' : ''}">${_progSync.en ? ico('rotate') + ' Actualizando…' : _progSync.err ? `${ico('alert')} No se pudo actualizar: ${esc(_progSync.err)}.` : hora ? `${ico('check')} Programa al día (${hora})` : `${ico('rotate')} Aún sin actualizar desde la nube`}${n ? ` · <b>${n} cambio${n === 1 ? '' : 's'} por enviar</b>` : ''} <button type="button" class="enlace" data-pa="sync">Actualizar</button></p>`;
}
function filaProg(x, fecha, R) {
  const L = R.lotes[x.cod], p = L.p, l = LOTES[x.cod], ini = L.ini === fecha, termina = L.finP === fecha;
  const fase = ini && termina ? 'inicia y termina' : ini ? 'inicia' : termina ? 'termina' : 'continúa';
  const pct = L.ton ? Math.round(x.t / L.ton * 100) : 0;
  const chip = L.atraso ? `<em class="chip est-mal">${L.atraso} d atraso</em>` : L.adelanto ? `<em class="chip est-bien">${L.adelanto} d adelanto</em>` : '';
  return `<button type="button" class="prog-lote" data-cod="${esc(x.cod)}">
    <span class="pl-nom"><b>${esc(x.cod)}</b> ${esc(p.hac || (l && l.hac) || '')}${esInterCod(x.cod) ? ' <em class="chip inter">Intercambio</em>' : ''}${L.movido ? ' <em class="chip est-info">movido</em>' : ''}
      <small>${fase}${pct && pct < 100 ? ` · ${pct} % del lote` : ''} · ${[p.tipo, p.cond].filter(Boolean).join(' · ')}</small></span>
    <span class="pl-t"><b>${nfT.format(x.t)}</b><small>t</small>${chip}</span></button>`;
}
function vistaPrograma() {
  const R = progCalcular(); if (!R) return '<p class="vacio">Sin plan de cosecha.</p>';
  const coord = coordOk(), E = R.E;
  if (!progFecha || progFecha < R.desde) progFecha = R.desde;
  if (progFecha > R.ultimo) progFecha = R.ultimo;
  const fecha = progFecha, D = progDia(R, fecha), fs = progFrentes();
  const tot = fs.reduce((s, f) => s + sumaT(D[f] || []), 0), meta = E.meta, pct = meta ? tot / meta * 100 : 0;
  const todos = E.dia['*|' + fecha];
  const frentes = fs.map(f => {
    const xs = D[f] || [], t = sumaT(xs), aj = E.dia[f + '|' + fecha] || todos, cap = aj ? aj.t : capDelDia(f, fecha, E, xs[0] ? R.lotes[xs[0].cod] : null);
    const antes = fecha < inicioFrente(f, E), acabo = R.fin[f] && fecha > R.fin[f];
    const estado = aj && aj.t === 0 ? `<p class="prog-sin">${ico('stop')} Sin corte${aj.motivo ? ': ' + esc(aj.motivo) : ''}</p>` : !xs.length ? `<p class="prog-sin">${antes ? `Inicia el ${esc(diaTxt(inicioFrente(f, E)))}` : acabo ? 'Terminó su cola de lotes' : 'Sin lotes este día'}</p>` : '';
    return `<section class="prog-frente" style="--fc:${colorFrente(f)}">
      <header><i></i><b>${esc(nomFrente(f))}</b><span><b>${nfT.format(t)}</b> t${cap ? ` de ${nfT.format(cap)}` : ''}${aj && aj.t > 0 ? ' <em class="chip est-medio">ajustado</em>' : ''}</span>${coord ? `<button type="button" class="btn-texto" data-pa="frente" data-f="${esc(f)}" aria-label="Ajustar ${esc(nomFrente(f))}">${ico('edit')}</button>` : ''}</header>
      ${estado}${xs.map(x => filaProg(x, fecha, R)).join('')}</section>`;
  }).join('');
  const prox = Array.from({length: 7}, (_, i) => masDias(fecha, i)).filter(d => d <= R.ultimo).map(d => { const Dd = progDia(R, d), t = fs.reduce((s, f) => s + sumaT(Dd[f] || []), 0); return {d, t}; });
  const maxP = Math.max(meta, ...prox.map(x => x.t), 1);
  const fuera = Object.values(R.lotes).filter(L => L.fuera && !L.fin), atr = Object.values(R.lotes).filter(L => L.atraso && L.ini);
  return `${progEstadoNube()}
    <div class="prog-dia">
      <button type="button" class="btn ter" data-pa="dia" data-d="-1" ${fecha > R.desde ? '' : 'disabled'} aria-label="Día anterior">${ico('chevLeft')}</button>
      <label><span>${fecha === isoHoy() ? 'Hoy' : fecha === masDias(isoHoy(), 1) ? 'Mañana' : 'Día'}</span><input type="date" id="progFecha" value="${fecha}" min="${R.desde}" max="${R.ultimo}"></label>
      <button type="button" class="btn ter" data-pa="dia" data-d="1" ${fecha < R.ultimo ? '' : 'disabled'} aria-label="Día siguiente">${ico('chevRight')}</button>
    </div>
    <p class="prog-diatxt">${esc(diaTxt(fecha, true))}${COSECHA.inicio && fecha >= COSECHA.inicio ? ` · día ${difDias(fecha, COSECHA.inicio) + 1} de zafra` : ''}</p>
    <div class="prog-molienda${pct < 95 ? ' bajo' : ''}">
      <span class="pm-tit">Molienda programada</span>
      <span class="pm-t"><b>${nfT.format(tot)}</b> t <small>de ${nfT.format(meta)} t de meta · ${nf0.format(pct)} %</small></span>
      <span class="pm-barra"><i style="width:${Math.min(100, pct).toFixed(1)}%"></i></span>
      ${todos && todos.t === 0 ? `<span class="pm-aviso">${ico('stop')} Día sin corte en todos los frentes${todos.motivo ? ': ' + esc(todos.motivo) : ''}</span>` : ''}
      ${coord ? `<span class="acciones"><button type="button" class="btn sec" data-pa="meta">${ico('edit')} Meta diaria</button><button type="button" class="btn ter" data-pa="todos">${todos ? 'Quitar ajuste del día' : 'Día sin corte (todos)'}</button></span>` : ''}
    </div>
    ${frentes}
    <button type="button" class="btn sec ancho" data-pa="mapa">${ico('map')} Ver los lotes de este día en el mapa</button>
    <h3 class="cos-fh">Próximos 7 días</h3>
    <div class="prog-prox">${prox.map(x => `<button type="button" data-pa="ir" data-d="${x.d}" class="${x.d === fecha ? 'activo' : ''}"><span>${esc(diaTxt(x.d))}</span><span class="pp-barra"><i style="width:${(x.t / maxP * 100).toFixed(1)}%"></i><em style="left:${(meta / maxP * 100).toFixed(1)}%"></em></span><b>${nfT.format(x.t)}</b></button>`).join('')}</div>
    <div class="prog-res">
      <button type="button" data-pa="lista" data-l="atraso"><b>${nf0.format(atr.length)}</b><span>lotes atrasados vs plan</span></button>
      <button type="button" data-pa="lista" data-l="fuera"><b>${nf0.format(fuera.length)}</b><span>fuera de programa</span></button>
      <button type="button" data-pa="lista" data-l="fin"><b>${esc(fechaCortaDM(Object.values(R.fin).sort().pop()))}</b><span>fin de zafra proyectado</span></button>
    </div>
    <button type="button" class="btn sec ancho" data-pa="excel">${ico('download')} Excel del programa</button>
    <p class="pie">${coord ? 'Usted es <b>Coordinador de cosecha</b>: toque un lote o el lápiz de un frente para ajustar el programa. ' : ''}El programa corta la cola de lotes de cada frente con su capacidad diaria; cualquier cambio recorre las fechas de los lotes que siguen. Atraso = el lote empieza después de su semana en el plan original.</p>`;
}
function enlazarPrograma(el) {
  const f = el.querySelector('#progFecha'); if (f) f.addEventListener('change', e => { if (e.target.value) { progFecha = e.target.value; renderCosecha(); } });
  el.querySelectorAll('[data-pa]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.pa;
    if (a === 'dia') { progFecha = masDias(progFecha, Number(b.dataset.d)); renderCosecha(); }
    else if (a === 'ir') { progFecha = b.dataset.d; renderCosecha(); }
    else if (a === 'sync') progSincronizar(true).then(() => toast(_progSync.err ? 'No se pudo: ' + _progSync.err + '.' : 'Programa actualizado.', {tipo: _progSync.err ? 'mal' : 'bien'}));
    else if (a === 'frente') progHojaFrente(b.dataset.f);
    else if (a === 'meta') progHojaMeta();
    else if (a === 'todos') progDiaTodos();
    else if (a === 'mapa') { const D = progDia(progCalcular(), progFecha), cods = Object.values(D).flat().map(x => x.cod); if (!cods.length) { toast('No hay lotes programados ese día.'); return; } verLotesCosecha(`Programa · ${diaTxt(progFecha)}`, cods); }
    else if (a === 'lista') progHojaLista(b.dataset.l);
    else if (a === 'excel') excelPrograma();
  }));
  el.querySelectorAll('.prog-lote').forEach(b => b.addEventListener('click', () => progHojaLote(b.dataset.cod)));
}
/* Repinta lo que muestra el programa (pestaña, tarjeta, capa del mapa). soloEstado: solo la línea de la nube. */
function progRefrescar(soloEstado = false) {
  if (document.body.dataset.tab === 'cosecha' && typeof cosVista !== 'undefined' && cosVista === 'programa') {
    if (soloEstado) { const p = document.querySelector('#tabCosecha .prog-nube'); if (p) { p.outerHTML = progEstadoNube(); const n = document.querySelector('#tabCosecha .prog-nube [data-pa=sync]'); if (n) n.addEventListener('click', () => progSincronizar(true)); } }
    else { const el = $('tabCosecha'), y = el.scrollTop; renderCosecha(); el.scrollTop = y; }
  }
  if (soloEstado) return;
  const hp = hojaProgAbierta(); if (hp.startsWith('lote|')) { const y = $('hojaBody').scrollTop; progHojaLote(hp.slice(5)); $('hojaBody').scrollTop = y; }
  if (S.colorear === 'programa' && typeof prepararTema === 'function' && capaLotes) { prepararTema(); restilar(); pintarLeyenda(); }
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
}

/* ── Hojas del coordinador ── */
let _progHoja = null; // hoja del programa abierta (para repintarla si llegan cambios)
function abrirHojaProg(titulo, html, clave) { abrirHoja(titulo, html, 'alta'); _progHoja = {clave, titulo}; }
function soltarHojaProg() { _progHoja = null; }
const hojaProgAbierta = () => _progHoja && $('hoja').classList.contains('abierta') && $('hojaTitulo').textContent === _progHoja.titulo ? _progHoja.clave : '';
function progHojaLote(cod) {
  const R = progCalcular(), L = R.lotes[cod]; if (!L) return;
  const p = L.p, l = LOTES[cod], coord = coordOk(), cola = (R.colas[L.f] || []).filter(x => !x.fuera && x.pend > 0), i = cola.indexOf(L);
  const kvs = `<div class="kvs">${kv('Frente', nomFrente(L.f) + (L.movido ? ` (en el plan: ${nomFrente(p.frente)})` : ''))}${kv('Plan original', `Semana ${p.sem || '—'} · ${L.semIni ? fechaCortaDM(L.semIni) + ' a ' + fechaCortaDM(L.semFin) : '—'} · secuencia ${p.sec || '—'}`)}
    ${kv('Toneladas', `${nfT.format(L.ton)} t${L.ton !== Number(p.ton) ? ` (plan ${nfT.format(p.ton)} t)` : ''} · ${nfHa.format(p.area || 0)} ha`)}
    ${L.fin ? kv('Estado', `Terminado el ${fechaCorta(L.fin)}`) : L.fuera ? kv('Estado', 'Fuera de programa' + (L.motivo ? ': ' + L.motivo : '')) : kv('Programa ajustado', L.ini ? `${diaTxt(L.ini)}${L.finP !== L.ini ? ' a ' + diaTxt(L.finP) : ''} · ${L.dias.length} día${L.dias.length === 1 ? '' : 's'}` : 'sin fecha')}
    ${L.atraso ? kv('Contra el plan', `${L.atraso} día${L.atraso === 1 ? '' : 's'} de atraso`) : L.adelanto ? kv('Contra el plan', `${L.adelanto} día${L.adelanto === 1 ? '' : 's'} de adelanto`) : L.ini ? kv('Contra el plan', 'a tiempo') : ''}
    ${!L.fin && !L.fuera && i >= 0 ? kv('Lugar en la cola', `${i + 1} de ${cola.length} en ${nomFrente(L.f)}`) : ''}</div>`;
  const ops = progFrentes().filter(f => f !== L.f).map(f => `<option value="${esc(f)}">${esc(nomFrente(f))}</option>`).join('');
  const ctrl = !coord ? '' : L.fin ? `<div class="acciones"><button type="button" class="btn sec" data-pl="reabrir">${ico('rotate')} Reabrir (no está terminado)</button></div>`
    : `<h4>Ajustar el programa</h4>
      ${L.fuera ? `<div class="acciones"><button type="button" class="btn pri" data-pl="volver">${ico('play')} Volver al programa</button></div>` : `
      <div class="acciones prog-orden"><button type="button" class="btn sec" data-pl="primero" ${i > 0 ? '' : 'disabled'}>${ico('chevUp')} Cortar a continuación</button><button type="button" class="btn ter" data-pl="subir" ${i > 0 ? '' : 'disabled'}>Subir uno</button><button type="button" class="btn ter" data-pl="bajar" ${i >= 0 && i < cola.length - 1 ? '' : 'disabled'}>Bajar uno</button></div>
      <div class="acciones"><button type="button" class="btn pri" data-pl="terminar">${ico('check')} Marcar terminado hoy</button></div>
      <label class="campo">Mover a otro frente<span class="prog-fila"><select id="plFrente">${ops}</select><button type="button" class="btn sec" data-pl="mover">Mover</button></span><small class="ayuda">Entra a ese frente a continuación de lo que corta hoy.</small></label>
      <label class="campo">Sacar del programa<span class="prog-fila"><select id="plMotivo">${MOTIVOS_FUERA.map(m => `<option>${m}</option>`).join('')}</select><button type="button" class="btn ter" data-pl="sacar">Sacar</button></span><small class="ayuda">El frente sigue con el próximo lote; vuelve cuando lo reincorpore.</small></label>`}
      <label class="campo">Toneladas estimadas (re-aforo)<span class="prog-fila"><input id="plTon" type="number" inputmode="decimal" min="0" step="1" value="${Math.round(L.ton)}"><button type="button" class="btn sec" data-pl="ton">Guardar</button></span>${L.ton !== Number(p.ton) ? `<button type="button" class="enlace" data-pl="tonplan">Volver a las del plan (${nfT.format(p.ton)} t)</button>` : ''}</label>`;
  abrirHojaProg(`Lote ${cod} · ${p.hac || (l && l.hac) || ''}`, `${kvs}
    <div class="acciones">${l && l.nPoly ? `<button type="button" class="btn sec" data-pl="mapa">${ico('map')} Ver en el mapa</button>` : ''}</div>${ctrl}`, 'lote|' + cod);
  enlazarHojaLote(cod);
}
function enlazarHojaLote(cod) {
  $('hojaBody').querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => {
    const R = progCalcular(), L = R.lotes[cod], a = b.dataset.pl, cola = (R.colas[L.f] || []).filter(x => !x.fuera && x.pend > 0), i = cola.indexOf(L);
    if (a === 'mapa') { soltarHojaProg(); cerrarHoja(); irLoteCosecha(cod); }
    else if (a === 'primero') { const hoyD = progDia(R, R.desde)[L.f] || [], ult = hoyD.length ? R.lotes[hoyD[hoyD.length - 1].cod] : null, base = ult && ult !== L ? ult : null;
      const j = base ? cola.indexOf(base) : -1, sig = cola[j + 1] === L ? cola[j + 2] : cola[j + 1];
      const ord = base ? (sig ? (base.ord + sig.ord) / 2 : base.ord + 1) : cola[0].ord - 1;
      progCambio('lote', {cod, ord}); toast(`El lote ${cod} se corta a continuación en ${nomFrente(L.f)}.`, {tipo: 'bien'}); }
    else if (a === 'subir' || a === 'bajar') { const o = cola[i + (a === 'subir' ? -1 : 1)]; if (!o) return; progCambios([['lote', {cod, ord: o.ord}], ['lote', {cod: o.cod, ord: L.ord}]]); }
    else if (a === 'terminar') { progCambio('lote', {cod, fin: isoHoy()}); toast(`Lote ${cod} terminado. El frente sigue con el próximo lote.`, {tipo: 'bien'}); }
    else if (a === 'reabrir') progCambio('lote', {cod, fin: null});
    else if (a === 'mover') { const f = $('plFrente').value; if (!f) return; const R2 = progCalcular(), hoyD = progDia(R2, R2.desde)[f] || [], c2 = (R2.colas[f] || []).filter(x => !x.fuera && x.pend > 0);
      const ult = hoyD.length ? R2.lotes[hoyD[hoyD.length - 1].cod] : null, j = ult ? c2.indexOf(ult) : -1, sig = c2[j + 1];
      const ord = ult ? (sig ? (ult.ord + sig.ord) / 2 : ult.ord + 1) : c2.length ? c2[0].ord - 1 : 1;
      progCambio('lote', {cod, frente: f === L.p.frente ? null : f, ord}); toast(`Lote ${cod} pasa a ${nomFrente(f)}.`, {tipo: 'bien'}); }
    else if (a === 'sacar') progCambio('lote', {cod, fuera: true, motivo: $('plMotivo').value});
    else if (a === 'volver') progCambio('lote', {cod, fuera: null, motivo: null});
    else if (a === 'ton') { const t = Number($('plTon').value); if (!(t > 0)) { toast('Escriba las toneladas estimadas.'); return; } progCambio('lote', {cod, ton: Math.round(t)}); toast('Toneladas guardadas: el programa se recalculó.', {tipo: 'bien'}); }
    else if (a === 'tonplan') progCambio('lote', {cod, ton: null});
  }));
}
function progHojaFrente(f) {
  const R = progCalcular(), E = R.E, fecha = progFecha, aj = E.dia[f + '|' + fecha], plan = (COSECHA.frentes[f] || {}).cap;
  abrirHojaProg(`${nomFrente(f)} · ajustes`, `
    <label class="campo">Capacidad normal del frente (t/día)<input id="pfCap" type="number" inputmode="decimal" min="0" step="10" value="${E.cap[f] || ''}" placeholder="${plan ? 'Plan: ' + nfT.format(plan) + ' t/día (o la de cada lote)' : ''}"><small class="ayuda">Vacío = la capacidad del plan para cada lote.</small></label>
    <h4>Solo el ${esc(diaTxt(fecha, true))}</h4>
    <label class="campo">Toneladas a cortar ese día<input id="pfDia" type="number" inputmode="decimal" min="0" step="10" value="${aj && aj.t > 0 ? aj.t : ''}" placeholder="Vacío = la capacidad normal"></label>
    <label class="interruptor"><input type="checkbox" id="pfSin" ${aj && aj.t === 0 ? 'checked' : ''}><span>Sin corte ese día</span></label>
    <label class="campo">Motivo<select id="pfMot">${['', ...MOTIVOS_SIN_CORTE].map(m => `<option value="${m}" ${aj && aj.motivo === m ? 'selected' : ''}>${m || 'Sin motivo'}</option>`).join('')}</select></label>
    <label class="campo">Fecha de inicio del frente<input id="pfIni" type="date" value="${inicioFrente(f, E)}"></label>
    <div class="acciones"><button type="button" class="btn pri" id="pfOk">${ico('check')} Guardar</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`, 'frente|' + f);
  $('pfOk').addEventListener('click', () => {
    const lista = [], cap = Number($('pfCap').value) || 0, t = Number($('pfDia').value) || 0, sin = $('pfSin').checked, mot = $('pfMot').value, ini = $('pfIni').value;
    if ((E.cap[f] || 0) !== cap) lista.push(['cap', {f, t: cap || null}]);
    const nuevo = sin ? {t: 0, motivo: mot} : t > 0 ? {t, motivo: mot} : null;
    if (JSON.stringify(nuevo) !== JSON.stringify(aj || null)) lista.push(['dia', nuevo ? Object.assign({f, fecha}, nuevo) : {f, fecha, t: null}]);
    if (ini && ini !== inicioFrente(f, E)) lista.push(['inicio', {f, fecha: ini}]);
    soltarHojaProg(); cerrarHoja();
    if (lista.length && progCambios(lista)) toast('Ajustes guardados: el programa se recalculó.', {tipo: 'bien'});
  });
}
function progHojaMeta() {
  const E = progCalcular().E;
  abrirHojaProg('Meta diaria de molienda', `<label class="campo">Toneladas por día<input id="pmMeta" type="number" inputmode="decimal" min="1" step="50" value="${E.meta}"><small class="ayuda">Presupuesto: ${nfT.format(META_PPTO)} t/día.</small></label>
    <div class="acciones"><button type="button" class="btn pri" id="pmOk">${ico('check')} Guardar</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`, 'meta|');
  $('pmOk').addEventListener('click', () => { const t = Number($('pmMeta').value); if (!(t > 0)) { toast('Escriba la meta en toneladas.'); return; } soltarHojaProg(); cerrarHoja(); if (t !== E.meta) progCambio('meta', {t: Math.round(t)}); });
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
  const sel = tipo === 'fuera' ? xs.filter(L => L.fuera && !L.fin) : tipo === 'atraso' ? xs.filter(L => L.atraso && L.ini).sort((a, b) => b.atraso - a.atraso) : [];
  if (tipo === 'fin') {
    abrirHojaProg('Fin proyectado por frente', `<div class="kvs">${progFrentes().map(f => kv(nomFrente(f), R.fin[f] ? `${fechaCorta(R.fin[f])} · ${nfT.format((R.colas[f] || []).filter(L => !L.fuera).reduce((s, L) => s + L.pend, 0))} t por cortar` : '—')).join('')}</div>
      <p class="pie">Al ritmo de la capacidad de cada frente, desde hoy y sin días sin corte adicionales.</p>`, 'fin|'); return;
  }
  abrirHojaProg(tipo === 'fuera' ? 'Lotes fuera de programa' : 'Lotes atrasados contra el plan', sel.length ? `<div class="cos-lista">${sel.map(L => `<button type="button" class="cos-fila" data-cod="${esc(L.cod)}"><span class="cos-sec">${esc(String(L.f).replace(/^F/, 'F'))}</span><span class="cos-nom"><b>${esc(L.cod)}</b> ${esc(L.p.hac || '')}<small>${tipo === 'fuera' ? esc(L.motivo || 'sin motivo') : `${L.atraso} d de atraso · inicia ${esc(diaTxt(L.ini))} · plan sem. ${L.p.sem}`} · ${nfT.format(L.pend)} t</small></span>${ico('chevRight')}</button>`).join('')}</div>` : '<p class="vacio">Ninguno.</p>', 'lista|' + tipo);
  $('hojaBody').querySelectorAll('.cos-fila').forEach(b => b.addEventListener('click', () => progHojaLote(b.dataset.cod)));
}

/* ── Excel del programa ── */
function excelPrograma() {
  const R = progCalcular(); if (!R) return;
  const fs = progFrentes(), fechas = Object.keys(R.dias).sort(), fx = s => parseISO(s) || '';
  const diario = [], resumen = [];
  fechas.forEach(d => { const D = R.dias[d]; let tot = 0;
    const porF = fs.map(f => { const xs = D[f] || []; xs.forEach(x => { const L = R.lotes[x.cod]; diario.push([fx(d), nomFrente(f), x.cod, L.p.hac || '', esInterCod(x.cod) ? 'Caña Intercambio' : 'CASUR', x.t, L.ini === d ? (L.finP === d ? 'Inicia y termina' : 'Inicia') : L.finP === d ? 'Termina' : 'Continúa', L.atraso || '']); }); const t = sumaT(xs); tot += t; return t; });
    resumen.push([fx(d), ...porF, tot, R.E.meta, R.E.meta ? tot / R.E.meta * 100 : '']); });
  const porLote = Object.values(R.lotes).sort((a, b) => a.f.localeCompare(b.f, 'es', {numeric: true}) || (a.ini || '9').localeCompare(b.ini || '9') || a.ord - b.ord)
    .map(L => [nomFrente(L.f), L.cod, L.p.hac || '', L.p.sem || '', fx(L.semIni), L.ton, L.pend, fx(L.ini), fx(L.finP), L.dias.length || '', L.atraso || '', L.adelanto || '', L.fin ? 'Terminado' : L.fuera ? 'Fuera de programa' : L.ini ? 'Programado' : '', L.motivo || '', L.movido ? 'Sí (plan: ' + nomFrente(L.p.frente) + ')' : '']);
  const sub = subXlsx(`meta ${nfT.format(R.E.meta)} t/día · capacidad de cada frente · desde ${fechaCorta(R.desde)}`);
  descargarBlob(`programa_cosecha_${fechaLocalTxt(new Date())}.xlsx`, crearXlsx([
    {nombre: 'Molienda diaria', titulo: 'Molienda programada por día', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, ...fs.map(f => ({t: nomFrente(f) + ' (t)', w: 11, f: 'int'})), {t: 'Total (t)', w: 11, f: 'int'}, {t: 'Meta (t)', w: 10, f: 'int'}, {t: '% de la meta', w: 10, f: 'd1'}], filas: resumen},
    {nombre: 'Programa diario', titulo: 'Programa diario por frente y lote', sub, cols: [{t: 'Fecha', w: 12, f: 'fecha'}, {t: 'Frente', w: 11}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Categoría', w: 15}, {t: 'Toneladas del día', w: 12, f: 'int'}, {t: 'Fase', w: 14}, {t: 'Días de atraso', w: 9, f: 'int'}], filas: diario},
    {nombre: 'Programa por lote', titulo: 'Programa ajustado por lote contra el plan', sub, cols: [{t: 'Frente', w: 11}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Semana plan', w: 8, f: 'int'}, {t: 'Inicio semana plan', w: 12, f: 'fecha'}, {t: 'Toneladas estimadas', w: 12, f: 'int'}, {t: 'Toneladas pendientes', w: 12, f: 'int'}, {t: 'Inicio programado', w: 12, f: 'fecha'}, {t: 'Fin programado', w: 12, f: 'fecha'}, {t: 'Días de corte', w: 8, f: 'int'}, {t: 'Días de atraso', w: 8, f: 'int'}, {t: 'Días de adelanto', w: 8, f: 'int'}, {t: 'Estado', w: 15}, {t: 'Motivo', w: 16}, {t: 'Cambió de frente', w: 16}], filas: porLote}
  ]));
  toast('Excel del programa generado.', {tipo: 'bien'});
}

/* ── Tarjeta del lote y capa del mapa ── */
function progLoteHtml(l) {
  const L = progLote(l.cod); if (!L) return '';
  const txt = L.fin ? `Terminado el ${fechaCorta(L.fin)}` : L.fuera ? `Fuera de programa${L.motivo ? ': ' + L.motivo : ''}` : L.ini ? `${nomFrente(L.f)} · ${diaTxt(L.ini)}${L.finP !== L.ini ? ' a ' + diaTxt(L.finP) : ''}` : 'Sin fecha en el programa';
  const vs = L.atraso ? ` · ${L.atraso} d de atraso` : L.adelanto ? ` · ${L.adelanto} d de adelanto` : '';
  return kv('Programa ajustado', txt + vs);
}
function claseProg(l) {
  const L = progLote(l.cod); if (!L) return null;
  if (L.fin) return 4; if (L.fuera) return 5; if (!L.ini) return null;
  const hoy = isoHoy(), d = difDias(L.ini, hoy);
  if (L.ini <= hoy && L.finP >= hoy) return 0;
  if (d >= 0 && d <= 7) return 1;
  return L.atraso ? 3 : 2;
}

progIniciar();
