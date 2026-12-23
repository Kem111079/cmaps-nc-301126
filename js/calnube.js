/* CASUR Maps · Calidad en línea (docs/supabase_v13_calidad_evals.sql y docs/supabase_v14_calidad_vivo.sql).
   1. Cada teléfono con el módulo Control de calidad sube solo, sin que nadie toque nada, una copia de sus evaluaciones
      terminadas (con las coordenadas de las estaciones; las fotos no salen del teléfono).
   2. El Administrador de Calidad las ve en el «Tablero en línea»: indicadores, lista de evaluaciones e informes.
   3. «En vivo»: cada teléfono avisa en qué van sus evaluaciones en curso (lote, labor, avance y resultado parcial; sin
      mediciones ni coordenadas) y el tablero las muestra mientras se llenan.
   Lo que llega de internet lo escribió otro teléfono: aquí se revisa y se limpia antes de mostrarlo. */
const QT_SYNC = 'casur_calidad_sync', QT_UI = 'casur_calidad_tablero', QT_ESPEJO = 'cal_tablero_v1', QT_V = '1', QT_CURSO = 'casur_calidad_curso';

/* ── 1. Subida: qué tiene ya internet (huella de cada evaluación) y qué se eliminó aquí ── */
let _qtSync = null, _qtSucio = true, _qtCambios = 0, _qtSubiendo = false, _qtAlto = '', _qtAltoT = 0, _qtProg = 0;
function qtSync() {
  if (!_qtSync) {
    try { const x = JSON.parse(localStorage.getItem(QT_SYNC) || 'null'); if (x && typeof x === 'object' && x.h && typeof x.h === 'object' && !Array.isArray(x.h)) _qtSync = x; } catch (_) {}
    if (!_qtSync) _qtSync = {h: {}, del: []};
    if (!Array.isArray(_qtSync.del)) _qtSync.del = [];
  }
  return _qtSync;
}
const qtSyncGuardar = () => { if (!_qtSync) return; try { localStorage.setItem(QT_SYNC, JSON.stringify(_qtSync)); } catch (_) {} };
window.addEventListener('storage', ev => { if (ev.key === QT_SYNC || ev.key === null) { _qtSync = null; _qtSucio = true; } _qtHuellas = new WeakMap(); if (ev.key === QT_UI || ev.key === null) _qtUi = null; });
/* Huella del contenido (FNV-1a de 32 bits y el largo): si no cambia, la evaluación no se vuelve a subir. */
function qtHash(s) {
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0') + (s.length % 46656).toString(36).padStart(3, '0');
}
const qtIdOk = id => typeof id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(id), qtFechaOk = f => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f);
/* Textos que internet no acepta (un carácter nulo o medio emoji suelto, por ejemplo al cortar un texto): se quitan. */
const qtBien = s => s.replace(/\u0000/g, '').replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, m => m.length === 2 ? m : '');
/* La evaluación que se sube: completa, sin las fotos (solo cuántas tiene). */
function qtDatos(e) { const d = Object.assign({}, e), n = (e.fotos || []).filter(Boolean).length; delete d.fotos; if (n) d.nFotos = n; return d; }
/* Lo que se sube de una evaluación y su huella; se calcula una vez y se guarda hasta el siguiente guardado. */
let _qtHuellas = new WeakMap(); // por evaluación en memoria: si otra ventana guarda, las evaluaciones se releen y la huella se recalcula
function qtHuella(e) {
  let x = _qtHuellas.get(e); if (x) return x;
  const lim = (k, v) => typeof v === 'string' ? qtBien(v) : v; let d = qtDatos(e), js = JSON.stringify(d, lim);
  if (js.length > 58000 && d.correcciones) { delete d.correcciones; js = JSON.stringify(d, lim); } // muy larga: va sin el historial de correcciones
  x = {h: qtHash(QT_V + js), js, grande: js.length > 58000}; _qtHuellas.set(e, x); return x;
}
/* Resumen para el tablero: lo justo para los indicadores, sin las estaciones. */
function qtFila(e) {
  const t = (s, n) => qtBien(String(s === null || s === undefined ? '' : s).slice(0, n)), num = x => typeof x === 'number' && isFinite(x) ? x : null;
  const f = {cod: t(e.cod, 24), hac: t(e.hac, 60), zona: t(e.zona, 40), fecha: e.fecha, contratista: t(e.contratista, 80), evaluador: t(e.evaluador, 60),
    ok: num(e.ok), tot: num(e.tot), pct: num(e.pct), res: t(e.res, 10), creado: num(e.creado), guardado: num(e.guardado)};
  if (e.fmt) { const c = e.cab || {}; f.fmt = t(e.fmt, 24); if (c.nEval) f.nEval = t(c.nEval, 30); if (c.fCorte) f.fCorte = t(c.fCorte, 10); f.parSin = e.parSin !== false; }
  else { f.labor = t(e.labor, 24); f.sub = t(e.sub, 24); }
  if (e.fuera) f.fuera = true;
  if (e.comp && e.comp.codigo) { f.comp = t(e.comp.codigo, 8); const p = typeof qcPartTxt === 'function' ? qcPartTxt(e) : ''; if (p) f.part = t(p, 240); } // medida en equipo
  const nf = (e.fotos || []).filter(Boolean).length; if (nf) f.nFotos = nf;
  try { const g = typeof calFilasGeo === 'function' ? calFilasGeo(e).length : 0; if (g) f.geo = g; } catch (_) {}
  try { const d = typeof calDesvio === 'function' ? t(calDesvio(e), 220) : ''; if (d) f.desv = d; } catch (_) {}
  try {
    if (e.fmt && FICHAS[e.fmt]) { const s = fichaSegs(e).concat(calDesp2(e, [])).filter(x => !x.hecho).slice(0, 6).map(x => ({k: t(x.s.k, 24), t: t(x.s.t, 60), d: x.desde, c: x.toca, h: x.hasta})); if (s.length) f.segs = s; }
  } catch (_) {}
  return f;
}
/* Al guardar la lista de evaluaciones: lo que salió de la lista y ya estaba en internet se avisa como eliminado. */
function qtAlGuardar(antes, a) {
  try {
    const ya = new Set(a.map(e => e && e.id)), s = qtSync(); let c = false;
    antes.forEach(id => { if (!ya.has(id) && qtIdOk(id) && !s.del.includes(id)) { s.del.push(id); c = true; } }); // aunque su subida no esté confirmada: pudo llegar
    const d = s.del.filter(id => !ya.has(id)); if (d.length !== s.del.length) { s.del = d; c = true; } // se restauró de la papelera
    if (c) qtSyncGuardar();
  } catch (_) {}
  _qtHuellas = new WeakMap(); _qtSucio = true; _qtCambios++; qtProgramar(); qtCursoCambio(true);
}
/* Las subidas automáticas no corren en las pruebas (allí se llama a qtSubir a mano). */
function qtProgramar(ms = 4000) { if (navigator.webdriver) return; clearTimeout(_qtProg); _qtProg = setTimeout(() => { qtSubir(); }, ms); }
const qtPuedeSubir = () => typeof nubeLista === 'function' && nubeLista() && typeof calidadPermitida === 'function' && calidadPermitida();
/* Sube lo que falta, por tandas. Devuelve cuántas evaluaciones quedaron confirmadas en esta pasada. */
async function qtSubir(manual = false) {
  if (_qtSubiendo || !qtPuedeSubir() || !navigator.onLine) return 0;
  if (_qtAlto && !manual && Date.now() - _qtAltoT < 30 * 60000) return 0; // sin permiso, sin la v13 o tope del día: no insistir
  if (!_qtSucio && !manual) return 0;
  _qtSubiendo = true; _qtAlto = ''; let n = 0; const c0 = _qtCambios;
  try {
    let s = qtSync(); const todas = calTodas(), pend = [];
    for (const e of todas) {
      if (!e || !qtIdOk(e.id) || !qtFechaOk(e.fecha)) continue;
      const {h, js, grande} = qtHuella(e);
      if (s.h[e.id] === h || s.h[e.id] === '!' + h) continue;
      if (grande) { s.h[e.id] = '!' + h; continue; }
      pend.push({id: e.id, h, fecha: e.fecha, fila: qtFila(e), datos: JSON.parse(js), tam: js.length});
    }
    const ids = new Set(todas.map(e => e && e.id)); s.del.filter(id => !ids.has(id) && qtIdOk(id)).forEach(id => pend.push({id, borrar: true, tam: 60}));
    let tandas = 0, max = 20;
    while (pend.length && tandas++ < 80) {
      const lote = []; let tam = 0, r;
      while (pend.length && lote.length < max && (!lote.length || tam + pend[0].tam <= 250000)) { tam += pend[0].tam; lote.push(pend.shift()); }
      try { r = await nubeRpc('cal_subir', {p_id: idDispositivo(), p_evals: lote.map(x => x.borrar ? {id: x.id, borrar: true} : {id: x.id, h: x.h, fecha: x.fecha, fila: x.fila, datos: x.datos})}, 30000) || {}; }
      catch (err) { // internet no aceptó el contenido de alguna: se reintenta de una en una y la que falle no tranca a las demás
        if (!(err && err.status === 400 && /^(22P02|22P05|PGRST102)$/.test(err.code || ''))) throw err; // solo si internet dice que el contenido no es válido; una caída del servicio no marca nada
        s = qtSync();
        if (lote.length > 1) { pend.unshift(...lote); max = 1; continue; }
        if (!lote[0].borrar) { s.h[lote[0].id] = '!' + lote[0].h; qtSyncGuardar(); }
        continue;
      }
      s = qtSync(); // otra ventana de la app pudo cambiarlo mientras se subía
      const de = id => lote.find(x => x.id === id), rech = Array.isArray(r.rech) ? r.rech : [];
      (Array.isArray(r.ok) ? r.ok : []).forEach(o => { const x = de(o && o.id); if (!x) return; if (x.borrar) { delete s.h[x.id]; s.del = s.del.filter(i => i !== x.id); } else s.h[x.id] = x.h; n++; });
      rech.forEach(o => { const x = de(o && o.id); if (x && !x.borrar && o.motivo !== 'tope') s.h[x.id] = '!' + x.h; }); // no se reintenta hasta que cambie
      qtSyncGuardar();
      if (rech.some(o => o && o.motivo === 'tope')) { _qtAlto = 'tope'; break; }
    }
    if (!pend.length && !_qtAlto && _qtCambios === c0) _qtSucio = false;
  } catch (e) {
    const m = String(e && e.message || e);
    _qtAlto = /sin permiso/i.test(m) ? 'permiso' : /PGRST202|could not find|cal_subir|404/i.test(m) ? 'v13' : '';
  } finally { _qtSubiendo = false; if (_qtAlto) _qtAltoT = Date.now(); }
  if (n && document.body.dataset.tab === 'calidad' && typeof calVista !== 'undefined' && calVista === 'lista' && !qtEnLinea()) { const x = $('qtResp'); if (x) x.outerHTML = qtRespaldoHtml(); }
  return n;
}
/* Cuántas evaluaciones de este teléfono ya están en internet. */
function qtRespaldo() {
  const s = qtSync(), todas = calTodas().filter(e => e && qtIdOk(e.id)); let si = 0;
  todas.forEach(e => { if (qtFechaOk(e.fecha) && s.h[e.id] === qtHuella(e).h) si++; }); // solo cuenta si lo que hay en línea es lo de ahora
  return {tot: todas.length, si, falta: todas.length - si};
}
function qtRespaldoHtml() {
  if (!qtPuedeSubir()) return '';
  const r = qtRespaldo(); if (!r.tot || !r.si) return ''; // hasta la primera subida confirmada no se promete nada
  const t = !r.falta ? `${ico('check')} ${r.tot === 1 ? 'Su evaluación ya está' : `Sus ${nf0.format(r.tot)} evaluaciones ya están`} en línea para la gerencia agrícola (sin las fotos).`
    : `${nf0.format(r.si)} de ${nf0.format(r.tot)} evaluaciones en línea. ${r.falta === 1 ? 'La que falta se envía sola' : 'Las que faltan se envían solas'} cuando haya internet.`;
  return `<p class="pie qt-resp" id="qtResp">${t}</p>`;
}
/* ── 1b. En curso: en qué van las evaluaciones que se están llenando en este teléfono (v14) ──
   Va un resumen corto de cada una, no lo anotado: lote, labor, fiscal, cuántas estaciones lleva y el resultado parcial.
   Se manda la lista completa; internet quita las que ya no vienen (se guardaron o se descartaron). */
let _qtCurT = 0, _qtCurUlt = 0, _qtCurEnv = false, _qtCurOtra = false, _qtCurAlto = '', _qtCurAltoT = 0;
function qtCursoFila(b) {
  const t = (s, n) => qtBien(String(s === null || s === undefined ? '' : s).slice(0, n)), ent = x => Math.max(0, Math.min(999, Math.round(Number(x) || 0)));
  const l = (typeof LOTES !== 'undefined' && LOTES[codKey(b.cod || '')]) || {}, modo = ['edita', 'seg'].includes(b.modo) ? b.modo : 'nueva';
  const f = {cod: t(b.cod, 24), hac: t(l.hac || b.hac, 60), zona: t(l.zona || b.zona, 40), fecha: qtFechaOk(b.fecha) ? b.fecha : '', contratista: t(b.contratista, 80), evaluador: t(b.evaluador, 60), modo,
    act: Math.floor((b.mod || b.creado || 0) / 300000)}; // en qué tramo de 5 minutos se tocó por última vez: así se sabe si sigue activa
  if (b.fmt) { f.fmt = t(b.fmt, 24); const n = (b.cab || {}).nEval; if (n) f.nEval = t(n, 30); } else { f.labor = t(b.labor, 24); f.sub = t(b.sub, 24); }
  if (modo === 'seg') { const d = calSegDef(b); f.seg = t(d ? d.t : 'Seguimiento', 60); }
  if (b.comp && b.comp.codigo) { f.comp = t(b.comp.codigo, 8); f.np = ent((b.comp.miembros || []).length || 1); } // en equipo: cuántas personas
  try { const a = calAvance(b); if (a) { f.h = ent(a[0]); f.de = ent(a[1]); f.u = t(a[2], 20); } } catch (_) {}
  try {
    let r = null;
    if (b.fmt) { const ctx = calCtx(b); r = ctx ? fichaRes(ctx) : null; } else r = calificar({labor: b.labor, sub: b.sub, puntos: b.puntos || [], unaVez: b.unaVez || {}});
    if (r && r.tot && r.pct !== null && isFinite(r.pct)) f.pct = calRed(r.pct);
  } catch (_) {}
  return f;
}
/* Algo cambió en las evaluaciones en curso: se avisa con calma (a lo sumo cada 45 s; al guardar una, a los pocos segundos). */
function qtCursoCambio(pronto) {
  if (navigator.webdriver) return;
  const ms = pronto ? 7000 : Math.max(6000, 45000 - (Date.now() - _qtCurUlt));
  if (_qtCurT && !pronto) return;
  clearTimeout(_qtCurT); _qtCurT = setTimeout(() => { _qtCurT = 0; qtCursoSubir(); }, ms);
}
async function qtCursoSubir() {
  if (_qtCurEnv) { _qtCurOtra = true; return false; } // hay un aviso en camino: al terminar se manda lo nuevo
  if (!qtPuedeSubir() || !navigator.onLine || typeof calBorLista !== 'function') return false;
  if (_qtCurAlto && Date.now() - _qtCurAltoT < 30 * 60000) return false; // sin permiso, sin la v14 o tope del día: no insistir
  let lista = [], ant = '';
  try { lista = calBorLista().filter(b => b && qtIdOk(b.id) && !(b.comp && b.comp.rol === 'ayuda')).slice(0, 30).map(b => { const fila = qtCursoFila(b); return {id: b.id, h: qtHash(JSON.stringify(fila)), fila, edad: Math.max(0, Math.min(1209600, Math.round((Date.now() - (b.mod || b.creado || Date.now())) / 1000)) || 0)}; }); } catch (_) { return false; } // edad: segundos desde que se tocó por última vez
  const hh = lista.length ? qtHash(lista.map(x => x.id + ':' + x.h).sort().join('|')) : '';
  try { ant = localStorage.getItem(QT_CURSO) || ''; } catch (_) {}
  if (hh === ant) return false; // internet ya tiene esto mismo (o nunca hubo nada en curso)
  _qtCurEnv = true;
  try {
    const r = await nubeRpc('cal_curso_subir', {p_id: idDispositivo(), p_curso: lista}, 15000) || {};
    _qtCurAlto = r.tope ? 'tope' : '';
    if (!r.tope) { try { if (hh) localStorage.setItem(QT_CURSO, hh); else localStorage.removeItem(QT_CURSO); } catch (_) {} }
    return !r.tope;
  } catch (e) {
    const m = String(e && e.message || e);
    _qtCurAlto = /sin permiso/i.test(m) ? 'permiso' : /PGRST202|could not find|cal_curso_subir|404/i.test(m) ? 'v14' : '';
    if (!_qtCurAlto) { try { localStorage.setItem(QT_CURSO, '?'); } catch (_) {} } // no se sabe si llegó: lo siguiente se manda aunque la lista quede vacía
    return false;
  } finally { _qtCurEnv = false; _qtCurUlt = Date.now(); if (_qtCurAlto) _qtCurAltoT = Date.now(); if (_qtCurOtra) { _qtCurOtra = false; qtCursoCambio(true); } }
}
function qtLatido() {
  if (_qtAlto === 'permiso') _qtAltoT = 0; qtSubir(); if (qtVisible()) qtBajar();
  if (_qtCurAlto === 'permiso') _qtCurAltoT = 0; qtCursoSubir();
  if (typeof qcLatido === 'function') qcLatido(); // evaluaciones en equipo y cierres pendientes (v15)
  if (!qtPuede() && (_qtE || !_qtLimpiado)) { _qtLimpiado = true; qtOlvidar(); } // venció el PIN o ya no tiene el permiso: no queda nada bajado
}
window.addEventListener('online', () => { qtProgramar(3000); qtCursoCambio(); if (typeof qtVisible === 'function' && qtVisible() && !navigator.webdriver) setTimeout(() => { if (qtVisible()) qtBajar(); }, 1500); });
if (!navigator.webdriver) { setTimeout(() => { qtSubir(); }, 9000); setTimeout(() => { qtCursoSubir(); }, 13000); }

/* ── 2. Tablero: lo que se baja queda en el teléfono (espejo) y después solo se piden los cambios ── */
let _qtE = null, _qtEsp = null, _qtBajando = false, _qtErr = '', _qtUi = null, _qtVer = 60, _qtBus = '', _qtIntT = 0, _qtIntMot = '', _qtLimpiado = false;
let _qtV = null, _qtVBaj = false, _qtVErr = '', _qtVIntT = 0, _qtVAltoT = 0; // «En vivo»: evaluaciones en curso que se bajaron, y cuándo
const _qtDet = new Map(); // evaluaciones completas ya bajadas (detalle e informes)
const qtPuede = () => typeof calAdminOk === 'function' && calAdminOk() && typeof nubeLista === 'function' && nubeLista();
const QT_TABS = ['vivo', 'ind', 'eval', 'rep'];
function qtUi() {
  if (!_qtUi) {
    let x = null; try { x = JSON.parse(localStorage.getItem(QT_UI) || 'null'); } catch (_) {}
    const u = Object.assign({modo: 'tel', per: '30', tab: 'vivo', labor: '', zona: '', fiscal: '', res: '', fil: false, agr: 'labor'}, x && typeof x === 'object' ? x : {});
    if (typeof CAL_AGR === 'undefined' || !CAL_AGR.some(a => a[0] === u.agr)) u.agr = 'labor';
    if (x && typeof x === 'object' && !x.v2) u.tab = 'vivo'; u.v2 = 1; // quien venía de la versión anterior también abre en «En vivo»
    if (!['tel', 'linea'].includes(u.modo)) u.modo = 'tel'; if (!['hoy', '7', '30', 'zafra'].includes(u.per)) u.per = '30'; if (!QT_TABS.includes(u.tab)) u.tab = 'vivo';
    ['labor', 'zona', 'fiscal', 'res'].forEach(k => { if (typeof u[k] !== 'string') u[k] = ''; });
    _qtUi = u;
  }
  return _qtUi;
}
const qtUiGuardar = () => { try { localStorage.setItem(QT_UI, JSON.stringify(_qtUi)); } catch (_) {} };
const qtEnLinea = () => qtPuede() && qtUi().modo === 'linea';
const qtVisible = () => document.body.dataset.tab === 'calidad' && typeof calVista !== 'undefined' && calVista === 'lista' && qtEnLinea() && document.visibilityState !== 'hidden';
const qtClave = () => typeof calParClaveEnv === 'function' ? calParClaveEnv() || null : null;
/* Textos y números que llegan de internet: sin etiquetas, con largo máximo y del tipo esperado. */
const qtTxt = (x, n) => qtBien((typeof x === 'string' ? x : typeof x === 'number' && isFinite(x) ? String(x) : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, n)).replace(/</g, '‹').replace(/>/g, '›');
const qtNum = x => typeof x === 'number' && isFinite(x) ? x : null;
const qtFmtOk = k => typeof k === 'string' && Object.prototype.hasOwnProperty.call(FICHAS, k);
function qtLimpio(x, prof = 0) {
  if (x === null || typeof x === 'boolean') return x;
  if (typeof x === 'number') return isFinite(x) ? x : null;
  if (typeof x === 'string') return qtTxt(x, 2000);
  if (typeof x !== 'object' || prof > 8) return null;
  if (Array.isArray(x)) return x.slice(0, 500).map(v => qtLimpio(v, prof + 1));
  const o = {}; Object.keys(x).slice(0, 400).forEach(k => { if (k.length <= 60 && !(k in Object.prototype) && !/[<>"'&]/.test(k)) o[k] = qtLimpio(x[k], prof + 1); }); return o;
}
/* Fila del tablero → evaluación resumida, con los mismos campos que usan los promedios y las listas de Calidad. */
function qtSana(r) {
  const f = r && r.f; if (!r || typeof r.tel !== 'string' || !/^[0-9a-f]{6,16}$/.test(r.tel) || !qtIdOk(r.id) || !f || typeof f !== 'object' || !qtFechaOk(f.fecha) || !parseISO(f.fecha)) return null;
  const p = qtNum(f.pct), pct = p === null ? null : Math.min(100, Math.max(0, p));
  const e = {id: `n:${r.tel}:${r.id}`, _nube: true, _tel: r.tel, _id: r.id, _rev: qtNum(r.rev) || 0, _nombre: qtTxt(r.nombre, 60),
    cod: qtTxt(f.cod, 24), hac: qtTxt(f.hac, 60), zona: qtTxt(f.zona, 40), fecha: f.fecha, contratista: qtTxt(f.contratista, 80), evaluador: qtTxt(f.evaluador, 60),
    ok: qtNum(f.ok), tot: qtNum(f.tot), pct, res: f.res && pct !== null ? calResDe(pct) : '', creado: qtNum(f.creado) || 0, guardado: qtNum(f.guardado) || 0, fotos: [],
    _desv: qtTxt(f.desv, 220), _nFotos: qtNum(f.nFotos) || 0, _geo: qtNum(f.geo) || 0, _segs: []};
  if (typeof f.fmt === 'string' && f.fmt) {
    if (!/^[a-z0-9_]{1,24}$/i.test(f.fmt) || (f.fmt in Object.prototype)) return null;
    e.fmt = f.fmt; e.cab = {nEval: qtTxt(f.nEval, 30), fCorte: qtFechaOk(f.fCorte) ? f.fCorte : ''}; e.parSin = f.parSin !== false;
  } else { e.labor = qtTxt(f.labor, 24); e.sub = qtTxt(f.sub, 24); }
  if (f.fuera === true) e.fuera = true;
  if (Array.isArray(f.segs)) e._segs = f.segs.slice(0, 6).filter(s => s && qtFechaOk(s.d) && qtFechaOk(s.c) && qtFechaOk(s.h)).map(s => ({k: qtTxt(s.k, 24), t: qtTxt(s.t, 60), d: s.d, c: s.c, h: s.h}));
  return e;
}
/* El registro de correcciones de una evaluación de internet, con la forma exacta que esperan el detalle y los informes. */
const qtCorrs = xs => (Array.isArray(xs) ? xs : []).filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 200).map(x => ({t: qtNum(x.t) || 0, por: qtTxt(x.por, 60), geo: qtTxt(x.geo, 20), d: qtNum(x.d), seg: qtTxt(x.seg, 24), n: qtNum(x.n) || 0,
  cambios: (Array.isArray(x.cambios) ? x.cambios : []).filter(c => c && typeof c === 'object' && !Array.isArray(c)).slice(0, 80).map(c => ({q: qtTxt(c.q, 300), de: qtTxt(c.de, 2000), a: qtTxt(c.a, 2000)}))}));
/* Evaluación completa que llegó de internet → evaluación como las de este teléfono (sin fotos), vuelta a calificar aquí. */
function qtEvalSana(r) {
  const d = r && r.d; if (!r || typeof r.tel !== 'string' || !/^[0-9a-f]{6,16}$/.test(r.tel) || !qtIdOk(r.id) || !d || typeof d !== 'object' || Array.isArray(d)) return null;
  try {
    const e = qtLimpio(d); if (!qtFechaOk(e.fecha) || !parseISO(e.fecha)) return null;
    ['cod', 'hac', 'zona', 'contratista', 'evaluador', 'informado', 'obs'].forEach(k => { e[k] = qtTxt(e[k], k === 'obs' ? 2000 : 80); });
    Object.assign(e, {id: `n:${r.tel}:${r.id}`, _nube: true, _tel: r.tel, _id: r.id, _rev: qtNum(r.rev) || 0, _nombre: qtTxt(r.nombre, 60), _nFotos: qtNum(e.nFotos) || 0, fotos: []});
    ['creado', 'guardado'].forEach(k => { e[k] = qtNum(e[k]) || 0; });
    if (e.fmt !== undefined && e.fmt !== '' && e.fmt !== null) {
      if (!qtFmtOk(e.fmt)) return null; // ficha que esta versión de la app no conoce
      ['cab', 'est', 'seg'].forEach(k => { if (!e[k] || typeof e[k] !== 'object' || Array.isArray(e[k])) e[k] = {}; });
      Object.keys(e.est).forEach(k => { e.est[k] = Array.isArray(e.est[k]) ? e.est[k].filter(x => x && typeof x === 'object' && !Array.isArray(x)) : []; });
      if (e.par && (typeof e.par !== 'object' || Array.isArray(e.par))) delete e.par;
      e.correcciones = qtCorrs(e.correcciones); if (!e.correcciones.length) delete e.correcciones;
      calCalificar(e);
    } else {
      delete e.fmt; e.labor = qtTxt(e.labor, 24); e.sub = qtTxt(e.sub, 24);
      e.puntos = (Array.isArray(e.puntos) ? e.puntos : []).filter(p => p && typeof p === 'object' && !Array.isArray(p)).map(p => { if (!p.v || typeof p.v !== 'object' || Array.isArray(p.v)) p.v = {}; return p; });
      if (!e.unaVez || typeof e.unaVez !== 'object' || Array.isArray(e.unaVez)) e.unaVez = {};
      e.correcciones = qtCorrs(e.correcciones); if (!e.correcciones.length) delete e.correcciones;
      if (calSub(e.labor, e.sub)) { const q = calificar(e); Object.assign(e, {ok: q.ok, tot: q.tot, pct: q.pct === null ? null : calRed(q.pct), res: q.res}); }
      else Object.assign(e, {ok: 0, tot: 0, pct: null, res: ''});
    }
    return e;
  } catch (_) { return null; }
}
const qtEvalDe = id => _qtDet.get(id) || null;
async function qtEspejo() {
  if (_qtE) return _qtE;
  if (!_qtEsp) _qtEsp = (async () => {
    const m = {n: 0, t: 0, crudas: new Map(), filas: new Map()};
    try {
      const x = (typeof calAdmRol === 'function' && calAdmRol()) || qtClave() ? await kvGet(QT_ESPEJO) : (kvSet(QT_ESPEJO, null), null); // solo con el PIN no alcanza: internet pide el permiso o la clave
      if (x && x.v === QT_V && x.de === idDispositivo() && Array.isArray(x.filas)) { m.n = qtNum(x.n) || 0; m.t = qtNum(x.t) || 0; x.filas.forEach(r => { const e = qtSana(r); if (e) { const k = `${r.tel}:${r.id}`; m.crudas.set(k, r); m.filas.set(k, e); } }); }
    } catch (_) {}
    _qtE = m; _qtEsp = null; return m;
  })();
  return _qtEsp;
}
/* Sin el permiso, lo que se había bajado se borra de este teléfono. */
function qtOlvidar() { _qtE = null; _qtV = null; _qtVErr = ''; _qtDet.clear(); _qtErr = ''; kvSet(QT_ESPEJO, null); }
const qtDesdeIni = () => fechaLocalTxt(new Date(Date.now() - 400 * 864e5));
async function qtBajar(manual = false) {
  if (_qtBajando || !qtPuede()) return false;
  _qtIntT = Date.now(); _qtIntMot = ''; // un intento que falla no se repite solo al volver a pintar
  if (!(typeof calAdmRol === 'function' && calAdmRol()) && !qtClave()) { _qtIntMot = 'clave'; await qtEspejo(); _qtErr = 'Para ver el tablero con el PIN de administrador, abra antes Ajustes → Usuarios y escriba la clave del panel.'; qtPintaSi(); return false; }
  if (!navigator.onLine) { _qtIntMot = 'red'; _qtErr = 'Sin internet: se muestra lo último que se bajó.'; qtPintaSi(); return false; }
  _qtBajando = true; let bien = false;
  try {
    const m = await qtEspejo(); let pag = 0, mas = true, cambio = false, reinicio = false; if (manual) qtPintaSi();
    while (mas && pag++ < 40) {
      const r = await nubeRpc('cal_lista', {p_id: idDispositivo(), p_clave: qtClave(), p_desde: m.n ? null : qtDesdeIni(), p_n: m.n, p_lim: 500}, 25000);
      if (!r || !Array.isArray(r.filas)) throw new Error('respuesta no válida');
      if (!qtPuede() || m !== _qtE) return false; // perdió el permiso mientras bajaba
      const tope = qtNum(r.tope);
      if (tope !== null && tope < m.n && !reinicio) { reinicio = true; m.n = 0; m.crudas.clear(); m.filas.clear(); _qtDet.clear(); cambio = true; continue; } // la base de datos se reinició: se baja todo de nuevo
      if (r.filas.length) cambio = true;
      r.filas.forEach(x => {
        if (!x || typeof x.tel !== 'string' || typeof x.id !== 'string') return; const k = `${x.tel}:${x.id}`;
        _qtDet.delete(`n:${k}`); // si cambió, el detalle se vuelve a pedir
        const e = x.b ? null : qtSana(x); if (e) { m.crudas.set(k, x); m.filas.set(k, e); } else { m.crudas.delete(k); m.filas.delete(k); }
      });
      const n = qtNum(r.n); if (n !== null && n > m.n) m.n = n; else if (r.filas.length) break; // sin avance: no repetir
      mas = r.mas === true;
    }
    const tAntes = m.t || 0; m.t = Date.now(); _qtErr = ''; bien = true;
    if (_qtVErr === 'permiso') { _qtVErr = ''; _qtVIntT = 0; } // volvió el permiso: lo «en curso» se consulta de una vez
    if (cambio || m.t - tAntes > 10 * 60000) kvSet(QT_ESPEJO, {v: QT_V, de: idDispositivo(), n: m.n, t: m.t, filas: [...m.crudas.values()]}); // sin cambios no se reescribe todo cada dos minutos
  } catch (e) {
    const t = String(e && e.message || e);
    if (/sin permiso|clave incorrecta/i.test(t) && _qtE) { _qtE.crudas.clear(); _qtE.filas.clear(); _qtE.n = 0; _qtE.t = 0; _qtDet.clear(); kvSet(QT_ESPEJO, null); } // internet ya no le da permiso: lo bajado se borra
    if (/sin permiso|clave incorrecta/i.test(t)) { _qtV = null; _qtVErr = 'permiso'; }
    _qtErr = /sin permiso/i.test(t) ? 'Internet no reconoce a este teléfono como Administrador de Calidad. Si se lo acaban de dar, espere dos minutos y toque Actualizar.'
      : /clave incorrecta/i.test(t) ? 'La clave del panel guardada en este teléfono ya no es la correcta: ábralo de nuevo en Ajustes → Usuarios.'
      : /PGRST202|could not find|cal_lista|404/i.test(t) ? 'Falta activar el tablero en la base de datos: el administrador debe correr el script v13 en Supabase.'
      : 'No se pudo actualizar (sin señal o internet lento). Se muestra lo último que se bajó.';
  } finally { _qtBajando = false; }
  qtPintaSi(); return bien;
}
/* Una evaluación en curso que llegó de internet → lo justo para la tarjeta de «En vivo». */
function qtCursoSana(r) {
  const f = r && r.f; if (!r || typeof r.tel !== 'string' || !/^[0-9a-f]{6,16}$/.test(r.tel) || !qtIdOk(r.id) || !f || typeof f !== 'object' || Array.isArray(f)) return null;
  const t = typeof r.t === 'string' ? Date.parse(r.t) : NaN; if (!isFinite(t)) return null;
  const p = qtNum(f.pct), pct = p === null ? null : Math.min(100, Math.max(0, p)), ent = x => { const v = qtNum(x); return v === null ? null : Math.max(0, Math.min(999, Math.round(v))); };
  const e = {id: `c:${r.tel}:${r.id}`, _tel: r.tel, _id: r.id, _nombre: qtTxt(r.nombre, 60), _t: t, cod: qtTxt(f.cod, 24), hac: qtTxt(f.hac, 60), zona: qtTxt(f.zona, 40), contratista: qtTxt(f.contratista, 80), evaluador: qtTxt(f.evaluador, 60),
    pct, res: pct === null ? '' : calResDe(pct), modo: ['edita', 'seg'].includes(f.modo) ? f.modo : 'nueva', seg: qtTxt(f.seg, 60), h: ent(f.h), de: ent(f.de), u: qtTxt(f.u, 20)};
  if (typeof f.fmt === 'string' && f.fmt) { if (!/^[a-z0-9_]{1,24}$/i.test(f.fmt) || (f.fmt in Object.prototype)) return null; e.fmt = f.fmt; e.cab = {nEval: qtTxt(f.nEval, 30)}; }
  else { e.labor = qtTxt(f.labor, 24); e.sub = qtTxt(f.sub, 24); }
  return e;
}
/* Baja las evaluaciones en curso. No se guardan en el teléfono: solo valen mientras son recientes. */
async function qtVivoBajar(manual = false) {
  if (_qtVBaj || !qtPuede()) return false;
  if (!navigator.onLine || (!(typeof calAdmRol === 'function' && calAdmRol()) && !qtClave())) return false;
  _qtVIntT = Date.now(); // un intento que falla no se repite solo al volver a pintar
  if (_qtVErr === 'v14' && !manual && Date.now() - _qtVAltoT < 10 * 60000) return false; // falta el script v14: no preguntar cada minuto
  _qtVBaj = true;
  try {
    const r = await nubeRpc('cal_vivo', {p_id: idDispositivo(), p_clave: qtClave()}, 15000);
    if (!r || !Array.isArray(r.curso)) throw new Error('respuesta no válida');
    if (!qtPuede()) return false; // perdió el permiso mientras bajaba
    const ahora = typeof r.ahora === 'string' ? Date.parse(r.ahora) : NaN;
    _qtV = {t: Date.now(), ahora: isFinite(ahora) ? ahora : Date.now(), curso: r.curso.slice(0, 200).map(qtCursoSana).filter(Boolean)}; _qtVErr = '';
  } catch (e) {
    const m = String(e && e.message || e);
    _qtVErr = /PGRST202|could not find|cal_vivo|404/i.test(m) ? 'v14' : /sin permiso|clave incorrecta/i.test(m) ? 'permiso' : 'red';
    if (_qtVErr !== 'red') _qtV = null;
    if (_qtVErr === 'v14') _qtVAltoT = Date.now();
  } finally { _qtVBaj = false; }
  qtPintaSi(); return !_qtVErr;
}
/* Con «En vivo» a la vista, el tablero se actualiza solo cada minuto. */
if (!navigator.webdriver) setInterval(() => { if (!qtVisible() || qtUi().tab !== 'vivo') return; if (navigator.onLine) { qtBajar(); qtVivoBajar(); } else qtPintaSi(); }, 60000);
window.addEventListener('offline', () => { if (typeof qtVisible === 'function' && qtVisible()) qtPintaSi(); }); // sin internet deja de decir «En vivo»
/* Por qué no hay evaluaciones en curso a la vista: '' (sí hay datos), v14, permiso, clave, sinred, red o consulta. */
const qtVivoEst = () => _qtVErr === 'v14' || _qtVErr === 'permiso' ? _qtVErr : _qtV ? '' : !(typeof calAdmRol === 'function' && calAdmRol()) && !qtClave() ? 'clave' : !navigator.onLine ? 'sinred' : _qtVErr === 'red' ? 'red' : 'consulta';
/* Evaluaciones completas de una lista de resumidas: las que faltan se piden de 40 en 40. */
async function qtDetalles(es) {
  const faltan = es.filter(e => !_qtDet.has(e.id));
  for (let i = 0; i < faltan.length; i += 40) {
    const r = await nubeRpc('cal_detalle', {p_id: idDispositivo(), p_clave: qtClave(), p_refs: faltan.slice(i, i + 40).map(e => ({tel: e._tel, id: e._id}))}, 30000);
    (Array.isArray(r) ? r : []).forEach(x => { const e = qtEvalSana(x); if (e) _qtDet.set(e.id, e); });
  }
  return es.map(e => _qtDet.get(e.id)).filter(Boolean);
}

/* ── 3. Filtros y cálculos del tablero ── */
const qtHoy = () => fechaLocalTxt(new Date());
const qtDia = (iso, n) => { const d = parseISO(iso); return fechaLocalTxt(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const qtDifDias = (a, b) => Math.round((parseISO(a) - parseISO(b)) / 864e5);
/* Desde qué día cuenta el período: hoy, 7 o 30 días, o la zafra (desde el 1 de noviembre). */
function qtDesde(per = qtUi().per) {
  const hoy = qtHoy(); if (per === 'hoy') return hoy; if (per === '7') return qtDia(hoy, -6); if (per === '30') return qtDia(hoy, -29);
  const d = new Date(); return `${d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1}-11-01`;
}
const QT_PER = [['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['zafra', 'Zafra']];
const qtPerTxt = () => ({hoy: 'hoy', 7: 'últimos 7 días', 30: 'últimos 30 días', zafra: 'zafra'})[qtUi().per];
const qtFiscal = e => e.evaluador || e._nombre || 'Sin nombre';
/* Las de fecha futura (más de dos días) no se muestran, pero siguen guardadas: si el reloj de este teléfono estaba atrasado, vuelven solas. */
const qtTodas = () => { if (!_qtE) return []; const tope = qtDia(qtHoy(), 2); return [..._qtE.filas.values()].filter(e => e.fecha <= tope); };
/* Las del filtro (labor, zona y fiscal), sin mirar el período. */
function qtDelFiltro(E = qtTodas()) { const u = qtUi(); return E.filter(e => (!u.labor || calTipo(e) === u.labor) && (!u.zona || e.zona === u.zona) && (!u.fiscal || qtFiscal(e) === u.fiscal)); }
const qtDelPeriodo = (E, desde, hasta) => E.filter(e => e.fecha >= desde && (!hasta || e.fecha <= hasta)).sort(calOrden);
/* Seguimientos por hacer, con el estado de hoy. La 2.ª despoblación deja de pedirse si otro teléfono ya la hizo. */
function qtSegs(E, todas = qtTodas()) {
  const hoy = qtHoy(), out = [];
  E.forEach(e => (e._segs || []).forEach(s => {
    if (s.k === 'desp2' && todas.some(x => x.fmt === 'despob' && x.cod === e.cod && /^2/.test((x.cab || {}).nEval || '') && x.fecha >= ((e.cab || {}).fCorte || ''))) return;
    const pasa = qtDifDias(hoy, s.h), falta = qtDifDias(s.c, hoy);
    out.push({e, x: {s: {k: s.k, t: s.t}, toca: s.c, desde: s.d, hasta: s.h, falta, atraso: Math.max(0, pasa), estado: pasa > 0 ? 'atrasado' : hoy >= s.d ? 'toca' : 'espera'}});
  }));
  return out.filter(p => (p.x.estado === 'atrasado' && p.x.atraso <= 60) || p.x.estado === 'toca' || (p.x.estado === 'espera' && p.x.falta <= 7)).sort((a, b) => a.x.toca.localeCompare(b.x.toca));
}

/* ── 4. Pantalla ── */
const qtModoHtml = () => qtPuede() ? `<div class="segmento qt-modo" role="group" aria-label="Qué evaluaciones se ven"><button type="button" data-qtmodo="linea" class="${qtEnLinea() ? 'activo' : ''}" aria-pressed="${qtEnLinea()}">Tablero en línea</button><button type="button" data-qtmodo="tel" class="${qtEnLinea() ? '' : 'activo'}" aria-pressed="${!qtEnLinea()}">Este teléfono</button></div>` : '';
const qtTarj = (cls, tit, sub, cuerpo) => `<section class="qt-tarj ${cls}"><h3>${tit}${sub ? `<small>${sub}</small>` : ''}</h3>${cuerpo}</section>`;
const qtKpi = (cls, rot, val, pie, pieCls = '') => `<div class="qt-kpi k-${cls}"><span>${rot}</span><b>${val}</b><em class="${pieCls}">${pie}</em></div>`;
const qtResProm = p => p === null || p === undefined ? '' : calResDe(Math.round(p));
const qtPl = (n, uno, varios) => `${nf0.format(n)} ${n === 1 ? uno : varios}`;
const qtBarra = g => `<div class="cal-g"><span class="cal-g-nom">${esc(g.nom)}<small>${qtPl(g.n, 'evaluación', 'evaluaciones')}${g.malos ? ` · ${qtPl(g.malos, 'mala', 'malas')}` : ''}</small></span><span class="cal-barra"><i class="est-${calCls(qtResProm(g.pct))}" style="width:${Math.max(2, Number(g.pct) || 0).toFixed(1)}%"></i></span>${calPctChip(g.pct, qtResProm(g.pct))}</div>`;
const qtEvalFila = (e, conDesv) => `<button type="button" class="cos-fila qt-fila" data-qtid="${esc(e.id)}">${calPctChip(e.pct, e.res)}
  <span class="cos-nom"><b>Lote ${esc(e.cod)} · ${esc(calNom(e))}</b><small>${esc(fechaCortaDM(e.fecha))}${e.hac ? ' · ' + esc(e.hac) : ''}${e.contratista ? ' · ' + esc(e.contratista) : ''}${e.fuera ? ' · fuera del lote' : ''}</small><small>${conDesv && e._desv ? esc(e._desv) : 'Fiscal: ' + esc(qtFiscal(e))}</small></span>${ico('chevRight')}</button>`;
/* Tendencia del cumplimiento: un punto por día (o por semana si el período es largo). */
function qtTendencia(E, desde) {
  const hoy = qtHoy(), ini = qtDifDias(hoy, desde) < 13 ? qtDia(hoy, -13) : desde, dias = qtDifDias(hoy, ini) + 1, sem = dias > 45, paso = sem ? 7 : 1, nb = Math.ceil(dias / paso);
  const cub = Array.from({length: nb}, (_, i) => ({d: qtDia(ini, i * paso), xs: []}));
  E.forEach(e => { if (e.fecha >= ini && e.fecha <= hoy) { const c = cub[Math.min(nb - 1, Math.floor(qtDifDias(e.fecha, ini) / paso))]; if (c) c.xs.push(e); } });
  const pts = cub.map((c, i) => ({i, d: c.d, n: c.xs.length, p: calProm(c.xs)})).filter(p => p.p !== null);
  const sub = sem ? 'por semana' : `últimos ${dias} días`;
  if (pts.length < 2) return qtTarj('o1', 'Tendencia del cumplimiento', sub, `<p class="vacio">${pts.length ? `Solo hay evaluaciones calificadas en ${sem ? 'una semana' : 'un día'} (${esc(fechaCortaDM(pts[0].d))}: ${nf0.format(pts[0].p)} %). La línea aparece cuando haya al menos dos.` : 'Todavía no hay evaluaciones calificadas en estos días.'}</p>`);
  const W = 560, H = 190, x0 = 34, x1 = W - 14, y0 = 14, y1 = H - 26, min = Math.max(0, Math.min(60, Math.floor(Math.min(...pts.map(p => p.p)) / 10) * 10));
  const X = i => nb === 1 ? (x0 + x1) / 2 : x0 + i * (x1 - x0) / (nb - 1), Y = p => y0 + (100 - p) * (y1 - y0) / (100 - min), ult = pts[pts.length - 1];
  const banda = (a, b, c) => a <= min ? '' : `<rect x="${x0}" y="${Y(a).toFixed(1)}" width="${x1 - x0}" height="${(Y(Math.max(b, min)) - Y(a)).toFixed(1)}" fill="var(--${c}-f)"/>`;
  const marcas = [...new Set([min, 75, 90, 100].filter(p => p >= min))], et = [0, Math.round((nb - 1) / 2), nb - 1].filter((v, i, a) => a.indexOf(v) === i);
  const txt = p => `${sem ? 'Semana del ' : ''}${fechaCortaDM(p.d)}: ${nf0.format(p.p)} % · ${qtPl(p.n, 'evaluación', 'evaluaciones')}`;
  return qtTarj('o1', 'Tendencia del cumplimiento', sub, `<svg class="qt-graf" id="qtGraf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumplimiento promedio ${sem ? 'por semana' : 'por día'}. Último dato, ${esc(txt(ult))}." data-pts="${esc(JSON.stringify(pts.map(p => [Number(X(p.i).toFixed(1)), Number(Y(p.p).toFixed(1)), txt(p)])))}">
    ${banda(100, 90, 'bien')}${banda(90, 75, 'medio')}${banda(75, min, 'mal')}
    ${marcas.map(p => `<line x1="${x0}" x2="${x1}" y1="${Y(p).toFixed(1)}" y2="${Y(p).toFixed(1)}" class="qt-g-linea"/><text x="${x0 - 6}" y="${(Y(p) + 4).toFixed(1)}" text-anchor="end">${p}</text>`).join('')}
    <polyline class="qt-g-serie" points="${pts.map(p => `${X(p.i).toFixed(1)},${Y(p.p).toFixed(1)}`).join(' ')}"/>
    ${pts.map(p => `<circle cx="${X(p.i).toFixed(1)}" cy="${Y(p.p).toFixed(1)}" r="${p === ult ? 5.5 : pts.length > 40 ? 2 : 3.5}" class="qt-g-pt${p === ult ? ' ult' : ''}"/>`).join('')}
    <circle id="qtGrafSel" r="7" class="qt-g-sel" cx="${X(ult.i).toFixed(1)}" cy="${Y(ult.p).toFixed(1)}"/>
    ${et.map((i, k) => `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : i === nb - 1 ? 'end' : 'middle'}">${esc(fechaCortaDM(cub[i].d))}</text>`).join('')}</svg>
    <p class="qt-lect" id="qtGrafLect" aria-live="polite">${esc(txt(ult))}</p>
    <p class="qt-ley"><span><i class="est-bien"></i>Bueno ≥ 90 %</span><span><i class="est-medio"></i>Regular 75–89 %</span><span><i class="est-mal"></i>Malo &lt; 75 %</span></p>`);
}
/* Las evaluaciones en curso que se muestran: con el filtro, sin las que ya se guardaron y con «hace cuánto» según la hora de internet. */
function qtVivoLista() {
  if (!_qtV) return [];
  const u = qtUi(), ya = _qtE ? _qtE.filas : new Map(), ahora = _qtV.ahora + (Date.now() - _qtV.t);
  return _qtV.curso.filter(c => !(c.modo === 'nueva' && ya.has(`${c._tel}:${c._id}`)) && ahora - c._t < 24 * 36e5
      && (!u.labor || calTipo(c) === u.labor) && (!u.zona || c.zona === u.zona) && (!u.fiscal || qtFiscal(c) === u.fiscal))
    .map(c => Object.assign({}, c, {min: Math.max(0, Math.round((ahora - c._t) / 6e4))})).sort((a, b) => a.min - b.min);
}
const QT_PAUSA = 15; // minutos sin movimiento para decir «en pausa»
const qtHace = m => m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`;
const qtCursoNom = c => c.modo === 'seg' ? (c.seg || 'Seguimiento') : calNom(c) + (c.modo === 'edita' ? ' · corrección' : '');
function qtCursoHtml(c) {
  const pausa = c.min >= QT_PAUSA, av = c.h !== null && c.u ? (c.de ? `${nf0.format(c.h)} de ${nf0.format(c.de)} ${esc(c.u)}` : `${nf0.format(c.h)} ${esc(c.u)}`) : '', w = c.h !== null && c.de ? Math.min(100, c.h / c.de * 100) : 0;
  return `<div class="qt-cur${pausa ? ' pausa' : ''}"><div class="qt-cur-cab"><i class="qt-punto${pausa ? '' : ' on'}" aria-hidden="true"></i><span><b>Lote ${esc(c.cod)} · ${esc(qtCursoNom(c))}</b><small>${c.hac ? esc(c.hac) + ' · ' : ''}${esc(qtFiscal(c))}</small></span>
    <b class="cal-pct qt-parc est-${c.pct === null ? 'neutro' : calCls(c.res)}">${c.pct === null ? 'sin resultado' : `${nf0.format(c.pct)} % parcial`}</b></div>
    ${av ? `<div class="qt-prog" role="img" aria-label="${av}"><i style="width:${w.toFixed(0)}%"></i></div>` : ''}
    <div class="qt-cur-pie"><span>${av}</span><span>${qtHace(c.min)}${pausa ? ' · en pausa' : ''}</span></div></div>`;
}
const qtHoraDe = t => t ? new Date(t).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit', hour12: false}) : '';
const qtRecFila = e => `<button type="button" class="cos-fila qt-fila qt-rec" data-qtid="${esc(e.id)}">${calPctChip(e.pct, e.res)}
  <span class="cos-nom"><b>Lote ${esc(e.cod)} · ${esc(calNom(e))}</b><small>${e.hac ? esc(e.hac) + ' · ' : ''}${esc(qtFiscal(e))}${e.fuera ? ' · fuera del lote' : ''}</small></span><time>${e.guardado && fechaLocalTxt(new Date(e.guardado)) === e.fecha ? qtHoraDe(e.guardado) : ''}</time></button>`;
/* «En vivo»: lo de hoy, lo que se está llenando ahora y lo recién guardado. */
function qtVivo(F) {
  const hoy = qtHoy(), es = qtDelPeriodo(F, hoy, hoy).sort((a, b) => (b.guardado || 0) - (a.guardado || 0)), n = es.length, prom = calProm(es), res = qtResProm(prom);
  const ve = qtVivoEst(), cur = ve ? [] : qtVivoLista(), act = cur.filter(c => c.min < QT_PAUSA).length, malas = es.filter(e => e.res === 'Malo');
  // Frente a lo habitual: evaluaciones por día (los días con evaluaciones de los 30 anteriores) y cumplimiento de los 7 días anteriores
  const ant = qtDelPeriodo(F, qtDia(hoy, -30), qtDia(hoy, -1)), dias = new Set(ant.map(e => e.fecha)).size, med = dias ? Math.round(ant.length / dias) : null;
  const dN = med === null ? `${qtPl(new Set(es.map(e => e.cod)).size, 'lote', 'lotes')} · ${qtPl(new Set(es.map(qtFiscal)).size, 'fiscal', 'fiscales')}` : n === med ? 'igual al promedio diario' : `${n > med ? '▲' : '▼'} ${nf0.format(Math.abs(n - med))} ${n > med ? 'sobre' : 'bajo'} el promedio diario`;
  const p7 = calProm(qtDelPeriodo(F, qtDia(hoy, -7), qtDia(hoy, -1))); let dP = '', dCls = '';
  if (prom !== null && p7 !== null) { const d = Math.round(prom) - Math.round(p7); dP = d ? ` · ${d > 0 ? '▲' : '▼'} ${Math.abs(d)} punto${Math.abs(d) === 1 ? '' : 's'} frente a 7 días` : ' · igual que en 7 días'; dCls = d > 0 ? 'sube' : d < 0 ? 'baja' : ''; }
  const kpis = `<div class="qt-kpis">${qtKpi('pri', 'Evaluaciones hoy', nf0.format(n), dN, med !== null && n > med ? 'sube' : '')}
    ${qtKpi(prom === null ? 'neutro' : calCls(res), 'Cumplimiento hoy', prom === null ? '—' : `${nf0.format(prom)}<small>%</small>`, prom === null ? 'Sin evaluaciones calificadas' : `${res}${dP}`, dCls)}
    ${qtKpi('bien', 'En curso ahora', ve ? '—' : nf0.format(cur.length), ve ? ({v14: 'Falta activarlo', permiso: 'Sin permiso', clave: 'Falta la clave del panel', sinred: 'Sin internet', red: 'No se pudo consultar'})[ve] || 'Consultando…' : cur.length ? `${qtPl(act, 'activa', 'activas')}${cur.length - act ? ` · ${nf0.format(cur.length - act)} en pausa` : ''}` : 'Nadie evaluando')}
    ${qtKpi(malas.length ? 'mal' : 'neutro', 'Malas hoy', nf0.format(malas.length), malas.length ? `Lote ${esc(malas[0].cod)} · ${esc(calNom(malas[0]))}${malas.length > 1 ? ` y ${nf0.format(malas.length - 1)} más` : ''}` : 'Ninguna')}</div>`;
  const vacioCur = ve === 'v14' ? `<p class="vacio">${ico('alert')} Para ver las evaluaciones en curso falta un paso: el administrador debe correr el script v14 en Supabase.</p>`
    : ve === 'permiso' ? `<p class="vacio">${ico('alert')} Internet no reconoce a este teléfono como Administrador de Calidad, o la clave del panel ya no es la correcta.</p>`
    : ve === 'clave' ? '<p class="vacio">Falta la clave del panel: escríbala en Ajustes → Usuarios para ver lo que está en curso.</p>'
    : ve === 'sinred' ? '<p class="vacio">Sin internet: no se puede ver lo que está en curso.</p>'
    : ve === 'red' ? '<p class="vacio">No se pudo consultar lo que está en curso (sin señal o internet lento). Se reintenta en un minuto.</p>'
    : ve ? '<p class="vacio">Consultando las evaluaciones en curso…</p>'
    : '<p class="vacio">Nadie está evaluando en este momento. Cuando un fiscal empiece una evaluación, aparece aquí.</p>';
  const enCurso = `<section class="qt-tarj qt-vivo"><h3><span><i class="qt-punto${cur.length ? ' on' : ''}" aria-hidden="true"></i>En curso ahora</span>${cur.length ? `<small>${qtPl(cur.length, 'evaluación', 'evaluaciones')}</small>` : ''}</h3>
    ${cur.length ? `<p class="qt-sub">Se van llenando conforme el fiscal anota cada estación.${_qtVErr === 'red' ? ' No se pudo actualizar: se muestra lo último.' : ''}</p>${cur.slice(0, 40).map(qtCursoHtml).join('')}${cur.length > 40 ? `<p class="pie">Y ${nf0.format(cur.length - 40)} más, con menos movimiento.</p>` : ''}` : vacioCur}</section>`;
  const rec = `<section class="qt-tarj"><h3>Recién guardadas<small>hoy · ${nf0.format(n)}</small></h3>
    ${n ? es.slice(0, 12).map(qtRecFila).join('') + (n > 12 ? `<button type="button" class="btn ter ancho" data-qtver="hoy">Ver las ${nf0.format(n)} de hoy</button>` : '') : '<p class="vacio">Hoy todavía no se ha guardado ninguna evaluación.</p>'}</section>`;
  return `${kpis}<div class="qt-vcols"><div>${enCurso}</div><div>${rec}</div></div>`;
}
function qtIndicadores(F, es, desde) {
  const u = qtUi(), n = es.length, prom = calProm(es), res = qtResProm(prom), cuenta = r => es.filter(e => e.res === r).length, b = cuenta('Bueno'), g = cuenta('Regular'), m = cuenta('Malo'), cal = b + g + m, sinCal = n - cal;
  const lotes = new Set(es.map(e => e.cod)).size, fiscales = new Set(es.map(qtFiscal)).size, segs = qtSegs(F), atras = segs.filter(p => p.x.estado === 'atrasado').length;
  let delta = '', dCls = '';
  if (u.per !== 'zafra' && prom !== null) { const dias = qtDifDias(qtHoy(), desde) + 1, ant = calProm(qtDelPeriodo(F, qtDia(desde, -dias), qtDia(desde, -1)));
    if (ant !== null) { const d = Math.round(prom) - Math.round(ant); delta = d ? ` · ${d > 0 ? '▲' : '▼'} ${Math.abs(d)} punto${Math.abs(d) === 1 ? '' : 's'}` : ' · igual que antes'; dCls = d > 0 ? 'sube' : d < 0 ? 'baja' : ''; } }
  const kpis = `<div class="qt-kpis">${qtKpi('pri', 'Evaluaciones', nf0.format(n), `${qtPl(lotes, 'lote', 'lotes')} · ${qtPl(fiscales, 'fiscal', 'fiscales')}`)}
    ${qtKpi(prom === null ? 'pri' : calCls(res), 'Cumplimiento', prom === null ? '—' : `${nf0.format(prom)}<small>%</small>`, prom === null ? 'sin evaluaciones calificadas' : `${res}${delta}`, dCls)}
    ${qtKpi(m ? 'mal' : 'bien', 'Malas', nf0.format(m), cal ? `${nf0.format(m / cal * 100)} % · ${qtPl(g, 'regular', 'regulares')}` : 'sin evaluaciones calificadas')}
    ${qtKpi(atras ? 'medio' : 'info', 'Seguimientos atrasados', nf0.format(atras), segs.length - atras ? `${nf0.format(segs.length - atras)} más por hacer en estos días` : 'ninguno más por hacer')}</div>`;
  if (!n) return kpis + qtTendencia(F, desde) + `<p class="vacio">No hay evaluaciones en línea con este filtro (${esc(qtPerTxt())}). Pruebe con un período más largo.</p>` + qtSegsTarj(segs);
  const pc = x => (x / cal * 100).toFixed(1);
  const dist = qtTarj('o2', 'Resultado de las evaluaciones', `${nf0.format(n)} · ${esc(qtPerTxt())}`, (cal ? `<div class="qt-dist" role="img" aria-label="${b} buenas, ${g} regulares y ${m} malas">${b ? `<i class="est-bien" style="width:${pc(b)}%"></i>` : ''}${g ? `<i class="est-medio" style="width:${pc(g)}%"></i>` : ''}${m ? `<i class="est-mal" style="width:${pc(m)}%"></i>` : ''}</div>` : '')
    + `<p class="qt-ley"><span><i class="est-bien"></i>${qtPl(b, 'buena', 'buenas')}</span><span><i class="est-medio"></i>${qtPl(g, 'regular', 'regulares')}</span><span><i class="est-mal"></i>${qtPl(m, 'mala', 'malas')}</span></p>${sinCal ? `<p class="pie">${qtPl(sinCal, 'evaluación sin calificar no entra', 'evaluaciones sin calificar no entran')} en el promedio.</p>` : ''}`);
  const asc = (x, y) => (x.pct ?? 101) - (y.pct ?? 101) || y.n - x.n;
  const lab = qtTarj('o3', 'Cumplimiento por labor', 'de menor a mayor', `<div class="cal-gs">${calGrupos(es, calClaveLabor, calNom).sort(asc).map(qtBarra).join('')}</div>`);
  const mal = es.filter(e => e.res === 'Malo' || e.res === 'Regular').sort((x, y) => (x.pct ?? 0) - (y.pct ?? 0) || calOrden(x, y));
  const atn = qtTarj('o4', 'Lotes que requieren atención', mal.length ? `${qtPl(mal.length, 'evaluación regular o mala', 'evaluaciones regulares o malas')}` : '', mal.length
    ? `<div class="cos-lista">${mal.slice(0, 6).map(e => qtEvalFila(e, true)).join('')}</div>${mal.length > 6 ? `<button type="button" class="btn ter ancho" data-qtver="mal">Ver las ${nf0.format(mal.length)}</button>` : ''}`
    : `<p class="vacio">${ico('check')} Ninguna evaluación regular ni mala en este período.</p>`);
  const grupos = (clave, max) => { const gs = calGrupos(es, clave).sort(asc); return `<div class="cal-gs">${gs.slice(0, max).map(qtBarra).join('')}</div>${gs.length > max ? `<p class="pie">Y ${qtPl(gs.length - max, 'más', 'más')}: salen todos en el informe.</p>` : ''}`; };
  const resp = qtTarj('o6', 'Por responsable de la labor', 'de menor a mayor', grupos(e => e.contratista || 'Sin dato', 8));
  const fis = qtTarj('o7', 'Por fiscal de calidad', 'quién evaluó', grupos(qtFiscal, 8));
  const inf = `<div class="q-exp qt-inf"><button type="button" class="btn pri" data-qtinf="base">${ico('download')} Base de datos y tableros (Excel)</button><button type="button" class="btn sec" data-qtinf="pdf">${ico('download')} Informe PDF (${nf0.format(n)})</button><button type="button" class="btn sec" data-qtinf="xl">${ico('download')} Informe en Excel (${nf0.format(n)})</button><button type="button" class="btn sec cal-wa" data-qtinf="wa">${ico('share')} Enviar por WhatsApp</button>${es.some(e => e._geo) ? `<button type="button" class="btn ter" data-qtinf="kmz">${ico('download')} Estaciones en KMZ</button>` : ''}</div>`;
  return `${kpis}<div class="qt-cols"><div>${qtTendencia(F, desde)}${lab}${resp}${fis}</div><div>${dist}${atn}${qtSegsTarj(segs)}</div></div>${inf}
    <p class="pie">Fichas: % de parámetros que cumplen. Cosecha y otras labores: % de mediciones dentro de la meta. Bueno ≥ 90 % · Regular 75–89 % · Malo &lt; 75 %. Las fotos quedan en el teléfono de cada fiscal.</p>`;
}
const qtSegsTarj = segs => qtTarj('o5', 'Seguimientos', segs.length ? `${qtPl(segs.length, 'por hacer', 'por hacer')}` : '', segs.length
  ? `<div class="cos-lista">${segs.slice(0, 8).map(({e, x}) => `<button type="button" class="cos-fila qt-fila" data-qtid="${esc(e.id)}"><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b><span class="cos-nom"><b>Lote ${esc(e.cod)} · ${esc(x.s.t)}</b><small>${esc(calNom(e))} del ${esc(fechaCortaDM(e.fecha))} · ${esc(qtFiscal(e))}</small></span>${ico('chevRight')}</button>`).join('')}</div>${segs.length > 8 ? `<p class="pie">Y ${nf0.format(segs.length - 8)} más.</p>` : ''}`
  : `<p class="vacio">${ico('check')} Ningún seguimiento por hacer en estos días.</p>`);
const qtAgrFila = (e, modo) => `<button type="button" class="cos-fila qt-fila" data-qtid="${esc(e.id)}">${calPctChip(e.pct, e.res)}
  <span class="cos-nom"><b>Lote ${esc(e.cod)}${modo === 'zona' ? ' · ' + esc(calNom(e)) : ''}</b><small>${esc(fechaCortaDM(e.fecha))}${e.contratista ? ' · ' + esc(e.contratista) : ''}${e.fuera ? ' · fuera del lote' : ''}</small><small>Fiscal: ${esc(qtFiscal(e))}</small></span>${ico('chevRight')}</button>`;
function qtListaHtml(es) {
  const u = qtUi(), q = _qtBus.trim().toLowerCase(), xs = es.filter(e => (!u.res || (u.res === 'sin' ? !e.res : e.res === u.res)) && (!q || [e.cod, e.hac, e.contratista, qtFiscal(e), calNom(e), e.zona].join(' ').toLowerCase().includes(q)));
  if (xs.length && u.agr !== 'fecha') return calAgrHtml(xs, u.agr, qtAgrFila, !!q) + `<p class="pie">${qtPl(xs.length, 'evaluación', 'evaluaciones')}.</p>`; // agrupadas: solo se dibujan las filas de los grupos abiertos
  return xs.length ? `<div class="cos-lista">${xs.slice(0, _qtVer).map(e => qtEvalFila(e, false)).join('')}</div>${xs.length > _qtVer ? `<button type="button" class="btn ter ancho" data-qtver="mas">Ver más (${nf0.format(xs.length - _qtVer)})</button>` : `<p class="pie">${qtPl(xs.length, 'evaluación', 'evaluaciones')}.</p>`}`
    : '<p class="vacio">No hay evaluaciones en línea con este filtro.</p>';
}
function qtEvaluaciones(es) {
  const u = qtUi(), r = (k, t) => `<button type="button" data-qtres="${k}" class="${u.res === k ? 'activo' : ''}" aria-pressed="${u.res === k}">${t}</button>`;
  return `${calAgrSelHtml(u.agr, 'data-qtagr')}<div class="qt-bus"><input type="search" id="qtBus" placeholder="Buscar lote, finca, responsable o fiscal" value="${esc(_qtBus)}" autocomplete="off" aria-label="Buscar evaluaciones"></div>
    <div class="qt-chips qt-res" role="group" aria-label="Resultado">${r('', 'Todas')}${r('Malo', 'Malas')}${r('Regular', 'Regulares')}${r('Bueno', 'Buenas')}</div>
    <div id="qtLista">${qtListaHtml(es)}</div>`;
}
function qtPinta() {
  const el = $('tabCalidad'), u = qtUi(); if (!el) return; el.classList.add('qt-on');
  if (!_qtE) { qtEspejo().then(() => { qtPintaSi(); qtBajar(); }); }
  else if (!_qtBajando && navigator.onLine && !navigator.webdriver && (_qtIntMot === 'clave' ? !!((typeof calAdmRol === 'function' && calAdmRol()) || qtClave()) // ya escribió la clave del panel
    : _qtIntMot === 'red' || Date.now() - Math.max(_qtE.t || 0, _qtIntT) > 60000)) qtBajar(); // ya volvió la señal, o pasó un minuto
  const vivo = u.tab === 'vivo';
  if (vivo && _qtE && !_qtVBaj && navigator.onLine && !navigator.webdriver && Date.now() - _qtVIntT > 55000) qtVivoBajar();
  const E = qtTodas(), F = qtDelFiltro(E), desde = qtDesde(), es = qtDelPeriodo(F, desde);
  const opc = (vals, sel) => vals.map(v => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join(''), uniq = f => [...new Set(E.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const nFil = [u.labor, u.zona, u.fiscal].filter(Boolean).length;
  const est = _qtBajando ? 'Actualizando…' : _qtE && _qtE.t ? `Actualizado ${fechaLocalTxt(new Date(_qtE.t)) === qtHoy() ? '' : fechaCortaDM(fechaLocalTxt(new Date(_qtE.t))) + ' '}${new Date(_qtE.t).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit', hour12: false})} · ${qtPl(E.length, 'evaluación', 'evaluaciones')} de ${qtPl(new Set(E.map(e => e._tel)).size, 'teléfono', 'teléfonos')}` : _qtE ? 'Todavía no se ha bajado nada.' : 'Cargando…';
  const fil = u.fil ? `<div class="q-fil qt-filtros"><label><span>Labor</span><select id="qtLabor"><option value="">Todas las labores</option>${CAL_TIPOS.map(L => `<option value="${L.k}" ${u.labor === L.k ? 'selected' : ''}>${esc(L.t)}</option>`).join('')}</select></label>
    <label><span>Zona</span><select id="qtZona"><option value="">Todas las zonas</option>${opc(uniq(e => e.zona), u.zona)}</select></label>
    <label><span>Fiscal de calidad</span><select id="qtFiscal"><option value="">Todos los fiscales</option>${opc(uniq(qtFiscal), u.fiscal)}</select></label></div>` : '';
  el.innerHTML = `${calCab('Tablero en línea · evaluaciones de todos los teléfonos')}
    ${qtModoHtml()}
    <div class="qt-estado${vivo ? ' vivo' : ''}">${vivo ? `<b class="qt-envivo${_qtV && navigator.onLine && Date.now() - _qtV.t < 150000 ? ' on' : ''}"><i class="qt-punto" aria-hidden="true"></i>En vivo</b>` : ''}<span>${esc(vivo && _qtV && !_qtBajando ? `Actualizado ${qtHoraDe(_qtV.t)}` : est)}</span><button type="button" id="qtAct" ${_qtBajando || _qtVBaj ? 'disabled' : ''}>${ico('rotate')} Actualizar</button></div>
    ${_qtErr ? `<p class="nota est-medio qt-err">${ico('alert')} ${esc(_qtErr)}</p>` : ''}
    <div class="qt-chips" role="group" aria-label="${vivo ? 'Filtros' : 'Período'}">${vivo ? `<span class="qt-hoy">Hoy · ${esc(fechaCortaDM(qtHoy()))}</span>` : QT_PER.map(([k, t]) => `<button type="button" data-qtper="${k}" class="${u.per === k ? 'activo' : ''}" aria-pressed="${u.per === k}">${t}</button>`).join('')}<button type="button" class="fil${nFil ? ' activo' : ''}" id="qtFil" aria-expanded="${!!u.fil}">Filtros${nFil ? ` (${nFil})` : ''}</button></div>
    ${fil}
    <div class="qt-tabs" role="group" aria-label="Vista del tablero"><button type="button" data-qttab="vivo" class="${vivo ? 'activo' : ''}" aria-pressed="${vivo}">En vivo</button><button type="button" data-qttab="ind" class="${u.tab === 'ind' ? 'activo' : ''}" aria-pressed="${u.tab === 'ind'}">Indicadores</button><button type="button" data-qttab="eval" class="${u.tab === 'eval' ? 'activo' : ''}" aria-pressed="${u.tab === 'eval'}">Evaluaciones${es.length ? ` <i>${nf0.format(es.length)}</i>` : ''}</button><button type="button" data-qttab="rep" class="${u.tab === 'rep' ? 'activo' : ''}" aria-pressed="${u.tab === 'rep'}">Reporte</button></div>
    <div class="qt-cuerpo">${!_qtE ? '<p class="vacio">Cargando el tablero…</p>' : vivo ? qtVivo(F) : u.tab === 'ind' ? qtIndicadores(F, es, desde) : u.tab === 'rep' ? repHtml(es, repFuente().o) : qtEvaluaciones(es)}</div>
    <button type="button" class="btn ter ancho" id="calPar">${ico('ruler')} Parámetros de calidad</button>`;
  const b = $('qtBus'); if (b) b.oninput = () => { _qtBus = b.value; _qtVer = 60; const l = $('qtLista'); if (l) l.innerHTML = qtListaHtml(qtDelPeriodo(qtDelFiltro(), qtDesde())); };
  const g = $('qtGraf'); if (g) { // tocar o pasar el puntero por la gráfica dice el dato de ese día
    let pts = []; try { pts = JSON.parse(g.dataset.pts || '[]'); } catch (_) {}
    const ver = ev => { const r = g.getBoundingClientRect(); if (!r.width || !pts.length) return; const x = (ev.clientX - r.left) * 560 / r.width, p = pts.reduce((a, c) => Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a);
      const s = $('qtGrafSel'), l = $('qtGrafLect'); if (s) { s.setAttribute('cx', p[0]); s.setAttribute('cy', p[1]); } if (l) l.textContent = p[2]; };
    g.addEventListener('pointermove', ver); g.addEventListener('pointerdown', ver);
  }
}
/* Vuelve a pintar el tablero si está a la vista (sin interrumpir a quien escribe en el buscador). */
function qtPintaSi() { if (document.body.dataset.tab === 'calidad' && typeof calVista !== 'undefined' && calVista === 'lista' && qtEnLinea() && document.activeElement !== $('qtBus')) qtPinta(); }
/* Toques dentro de la pestaña Calidad que son del tablero. Devuelve true si lo atendió. */
function qtClic(t) {
  const u = qtUi(), d = t.dataset, listo = () => { qtUiGuardar(); pintarListaCal(); return true; };
  if (d.qtmodo) { if (!qtPuede()) return true; u.modo = d.qtmodo === 'linea' ? 'linea' : 'tel'; if (u.modo === 'tel') $('tabCalidad').classList.remove('qt-on'); return listo(); }
  if (!qtEnLinea()) return false;
  if (d.qtper) { if (QT_PER.some(p => p[0] === d.qtper)) u.per = d.qtper; _qtVer = 60; return listo(); }
  if (d.qttab) { u.tab = QT_TABS.includes(d.qttab) ? d.qttab : 'ind'; _qtVer = 60; return listo(); }
  if (d.qtres !== undefined) { u.res = d.qtres; _qtVer = 60; return listo(); }
  if (d.qtagr) { u.agr = CAL_AGR.some(a => a[0] === d.qtagr) ? d.qtagr : 'labor'; _qtVer = 60; return listo(); }
  if (d.agk !== undefined && $('qtLista') && $('qtLista').contains(t)) { _calAbre.has(d.agk) ? _calAbre.delete(d.agk) : _calAbre.add(d.agk); $('qtLista').innerHTML = qtListaHtml(qtDelPeriodo(qtDelFiltro(), qtDesde())); return true; }
  if (t.id === 'qtFil') { u.fil = !u.fil; return listo(); }
  if (t.id === 'qtAct') { qtBajar(true); if (u.tab === 'vivo') qtVivoBajar(true); return true; }
  if (d.qtver === 'hoy') { u.tab = 'eval'; u.per = 'hoy'; u.res = ''; _qtBus = ''; _qtVer = 60; qtUiGuardar(); pintarListaCal(); $('tabCalidad').scrollTop = 0; return true; }
  if (d.qtver === 'mal') { u.tab = 'eval'; u.res = ''; _qtBus = ''; _qtVer = 60; qtUiGuardar(); pintarListaCal(); $('tabCalidad').scrollTop = 0; return true; }
  if (d.qtver === 'mas') { _qtVer += 120; const l = $('qtLista'); if (l) l.innerHTML = qtListaHtml(qtDelPeriodo(qtDelFiltro(), qtDesde())); return true; }
  if (d.qtid) { qtAbrir(d.qtid, t); return true; }
  if (d.qtinf) { qtInforme(d.qtinf, t); return true; }
  return false;
}
function qtCambio(t) {
  if (!qtEnLinea() || !['qtLabor', 'qtZona', 'qtFiscal'].includes(t.id)) return false;
  const u = qtUi(); u[{qtLabor: 'labor', qtZona: 'zona', qtFiscal: 'fiscal'}[t.id]] = t.value; _qtVer = 60; qtUiGuardar(); pintarListaCal(); return true;
}
/* Detalle de una evaluación del tablero: se baja completa y se muestra como las de este teléfono, sin poder corregirla. */
async function qtAbrir(id, btn) {
  const e0 = qtTodas().find(e => e.id === id); if (!e0) return;
  if (btn) { if (btn.disabled) return; btn.disabled = true; }
  try {
    if (!_qtDet.has(id)) { if (!navigator.onLine) return toast('Sin internet: el detalle de esta evaluación se baja al abrirla.', {tipo: 'mal'}); await qtDetalles([e0]); }
    if (!_qtDet.has(id)) return toast('No se pudo leer esta evaluación: la hizo una versión de la app distinta a la de este teléfono.', {tipo: 'mal'});
    abrirEvalCal(id);
  } catch (err) { toast(/sin permiso|clave/i.test(String(err && err.message)) ? 'Internet no reconoce a este teléfono como Administrador de Calidad.' : 'No se pudo bajar la evaluación (sin señal o internet lento).', {tipo: 'mal'}); }
  finally { if (btn && btn.isConnected) btn.disabled = false; }
}
/* Informes del tablero: baja las evaluaciones completas del filtro y usa los mismos informes de Calidad. */
async function qtInforme(tipo, btn) {
  if (tipo === 'base') return calBaseDialogo(true); // elige fechas y labor; baja de todos los teléfonos
  const u = qtUi(), desde = qtDesde(), es = qtDelPeriodo(qtDelFiltro(), desde).filter(e => tipo !== 'kmz' || e._geo);
  if (!es.length) return toast('No hay evaluaciones con este filtro.');
  if (es.length > 600) return toast(`Son ${nf0.format(es.length)} evaluaciones: es mucho para un solo informe. Acorte el período o filtre por labor.`, {tipo: 'mal'});
  if (!navigator.onLine) return toast('Sin internet: el informe en línea necesita bajar las evaluaciones completas.', {tipo: 'mal'});
  return calConEspera(btn, async () => {
    const llenas = (await qtDetalles(es)).sort(calOrden); if (!llenas.length) throw new Error('no se pudieron bajar las evaluaciones');
    const r = await calConFuente({es: llenas, todas: llenas, desde, labor: u.labor, linea: true}, () => tipo === 'pdf' ? pdfCalidad() : tipo === 'xl' ? excelCalidad() : tipo === 'kmz' ? kmzCalidad() : calEnviarWa());
    if (llenas.length < es.length) toast(`El informe salió con ${nf0.format(llenas.length)} de ${nf0.format(es.length)} evaluaciones: las demás son de otra versión de la app.`, {tipo: 'mal'});
    return r;
  });
}
