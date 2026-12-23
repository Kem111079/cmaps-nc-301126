/* ── Control de calidad agrícola ──
   Dos clases de evaluación, las dos por lote y guardadas en el teléfono (como la Bitácora):
   · Fichas (js/fichas.js): los formatos de CASUR digitales — siembra, resiembra, riego por gravedad, herbicida manual,
     fertilización mecanizada y despoblación — con estaciones, cálculos y seguimientos.
   · Listas: cosecha y otras labores, con puntos de muestreo de 10 m y una meta por variable.
   Calificación: en las fichas, el % de parámetros que cumplen (cada resultado total frente a su parámetro, como el instructivo);
   en las listas, el % de mediciones dentro de la meta. En las dos: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %.
   Se entregan en Excel (js/informe.js). Solo con el módulo activado por el administrador. */
const CAL_DATOS = 'casur_calidad_v1', CAL_BOR = 'casur_calidad_borrador', CAL_BORS = 'casur_calidad_borradores', CAL_PAPEL = 'casur_calidad_papelera', CAL_PUNTOS = 5;
const vPerd = max => ({k: 'perdidas', t: 'Caña dejada en campo', tipo: 'num', u: 'kg en 10 m', conv: 1 / 1.5, uc: 't/ha', max, ayuda: 'Pese la caña que quedó en 10 m de surco; se convierte a t/ha (surcos a 1.50 m).'});
const vToc = max => ({k: 'tocon', t: 'Altura de tocón', tipo: 'num', u: 'cm', max, ayuda: 'Promedio de 10 tocones del punto.'});
const vDesp = {k: 'despunte', t: 'Tallos mal despuntados', tipo: 'num', u: '%', max: 5, ayuda: 'De 20 tallos del punto, qué porcentaje quedó mal despuntado.'};
const vMat = max => ({k: 'materia', t: 'Materia extraña (muestra)', tipo: 'num', u: '%', max, unaVez: true});
const vQuema = {k: 'quema', t: 'Calidad de la quema', tipo: 'opc', ops: ['Buena', 'Regular', 'Mala'], ok: ['Buena'], unaVez: true};
const vDosis = {k: 'dosis', t: 'Dosis real frente a la programada', tipo: 'num', u: '%', min: 95, max: 105, unaVez: true, ayuda: 'Producto aplicado ÷ producto programado para el área × 100.'};
const vCob = {k: 'cobertura', t: 'Cobertura correcta en el punto', tipo: 'si'};
const vCal = {k: 'calibrado', t: 'Equipo calibrado y viento adecuado', tipo: 'si', unaVez: true};
/* «viejo»: tipos que ahora se evalúan con su ficha; se conservan para leer las evaluaciones ya guardadas. */
const CAL_LABORES = [
  {k: 'cosecha', t: 'Cosecha', ico: 'truck', subs: [
    {k: 'manual', t: 'Corte manual', vars: [vPerd(1.5), vToc(3), vDesp, vMat(3), vQuema]},
    {k: 'mecanica', t: 'Corte mecánico', vars: [vPerd(2.5), vToc(5), vDesp, {k: 'cepas', t: 'Cepas arrancadas', tipo: 'num', u: 'cepas', max: 1}, vMat(5), vQuema]}]},
  {k: 'siembra', t: 'Siembra', ico: 'sprout', subs: [
    {k: 'siembra', t: 'Siembra', viejo: true, vars: [{k: 'yemas', t: 'Yemas viables por metro', tipo: 'num', u: 'yemas/m', min: 12}, {k: 'fallas', t: 'Fallas mayores de 50 cm', tipo: 'num', u: 'fallas', max: 1},
      {k: 'prof', t: 'Profundidad del surco', tipo: 'num', u: 'cm', min: 25, max: 35}, {k: 'tapado', t: 'Tapado de la semilla', tipo: 'num', u: 'cm', min: 5, max: 8}, {k: 'dist', t: 'Distancia entre surcos', tipo: 'num', u: 'm', min: 1.45, max: 1.55}]},
    {k: 'germinacion', t: 'Germinación (30–45 días)', viejo: true, vars: [{k: 'germ', t: 'Germinación', tipo: 'num', u: '%', min: 70}]}]},
  {k: 'aplic', t: 'Aplicaciones', ico: 'droplet', subs: [
    {k: 'fertilizacion', t: 'Fertilización', viejo: true, vars: [vDosis, vCob, {k: 'ubicacion', t: 'Bien ubicado e incorporado', tipo: 'si', ayuda: 'A 10–15 cm de la cepa y a 5–10 cm de profundidad.'}, {k: 'dano', t: 'Daño al cultivo', tipo: 'no'}, vCal]},
    {k: 'herbicida', t: 'Herbicida', viejo: true, vars: [vDosis, vCob, {k: 'control', t: 'Control de malezas a 15–30 días', tipo: 'num', u: '%', min: 85}, {k: 'dano', t: 'Daño al cultivo o deriva', tipo: 'no'}, vCal]},
    {k: 'madurante', t: 'Madurante', vars: [vDosis, vCob, {k: 'dano', t: 'Deriva o daño fuera del lote', tipo: 'no'}, vCal]}]},
  {k: 'suelo', t: 'Suelo, riego y malezas', ico: 'leaf', subs: [
    {k: 'preparacion', t: 'Preparación de suelo', vars: [{k: 'subsuelo', t: 'Profundidad del subsuelo', tipo: 'num', u: 'cm', min: 40}, {k: 'terrones', t: 'Terrones de más de 10 cm', tipo: 'num', u: '%', max: 20}]},
    {k: 'riego', t: 'Riego', viejo: true, vars: [{k: 'lamina', t: 'Lámina aplicada frente a la programada', tipo: 'num', u: '%', min: 90, max: 110, unaVez: true}, {k: 'llega', t: 'El agua llega al final del surco', tipo: 'si'}, {k: 'encharc', t: 'Encharcamiento o erosión', tipo: 'no'}]},
    {k: 'malezas', t: 'Control de malezas', vars: [{k: 'cobmal', t: 'Cobertura de malezas', tipo: 'num', u: '%', max: 10}]}]}
];
/* Lo que se elige al evaluar y por lo que se filtra: las seis fichas, cosecha y las otras labores. */
const CAL_TIPOS = Object.keys(FICHAS).map(k => ({k, t: FICHAS[k].corto || FICHAS[k].t, ico: FICHAS[k].ico, f: k})).concat([
  {k: 'cosecha', t: 'Cosecha', ico: 'truck', subs: [['cosecha', 'manual'], ['cosecha', 'mecanica']]},
  {k: 'otras', t: 'Otras labores', ico: 'dots', subs: [['aplic', 'madurante'], ['suelo', 'preparacion'], ['suelo', 'malezas']]}]);
const calTipo = e => e.fmt ? e.fmt : e.labor === 'cosecha' ? 'cosecha' : e.labor === 'siembra' ? 'siembra' : e.sub === 'fertilizacion' ? 'fert' : e.sub === 'herbicida' ? 'herbicida' : e.sub === 'riego' ? 'riego' : e.labor ? 'otras' : '';
const calTipoDef = k => CAL_TIPOS.find(x => x.k === k) || null;
const calLabor = k => CAL_LABORES.find(x => x.k === k) || null;
const calSub = (l, s) => { const L = calLabor(l); return L ? L.subs.find(x => x.k === s) || null : null; };
const calNom = e => { if (e.fmt) { const t = (FICHAS[e.fmt] || {t: e.fmt}).t, n = String((e.cab || {}).nEval || ''); return e.fmt === 'despob' && /^[12]\.ª/.test(n) ? `${t} · ${n.slice(0, 3)}` : t; } const L = calLabor(e.labor), s = calSub(e.labor, e.sub); return !L ? e.labor || '' : s && s.t !== L.t ? (L.k === 'cosecha' ? L.t + ' · ' : '') + s.t : L.t; };
function metaTxt(v) {
  if (v.tipo === 'si') return 'Sí'; if (v.tipo === 'no') return 'No'; if (v.tipo === 'opc') return v.ok.join(' / ');
  const u = ' ' + (v.uc || v.u), f = n => nf.format(n);
  return v.min !== undefined && v.max !== undefined ? `${f(v.min)} a ${f(v.max)}${u}` : v.max !== undefined ? `≤ ${f(v.max)}${u}` : `≥ ${f(v.min)}${u}`;
}
/* Valor comparable con la meta (convertido si hace falta) y si cumple; null = sin dato. */
const calValor = (v, x) => v.tipo === 'num' ? (calNum(x) === null || calNum(x) < 0 ? null : calNum(x) * (v.conv || 1)) : (x || null); // un número negativo no es una medición
function calCumple(v, x) {
  const c = calValor(v, x); if (c === null) return null;
  if (v.tipo === 'si') return c === 'Sí'; if (v.tipo === 'no') return c === 'No'; if (v.tipo === 'opc') return v.ok.includes(c);
  return (v.min === undefined || c >= v.min - 1e-9) && (v.max === undefined || c <= v.max + 1e-9);
}
const calCls = r => r === 'Bueno' ? 'bien' : r === 'Regular' ? 'medio' : r === 'Malo' ? 'mal' : 'neutro';
function calificar(e) {
  if (e.fmt) return fichaRes(e);
  const s = calSub(e.labor, e.sub); let ok = 0, tot = 0;
  if (s) s.vars.forEach(v => (v.unaVez ? [(e.unaVez || {})[v.k]] : (e.puntos || []).map(p => p.v[v.k])).forEach(x => { const c = calCumple(v, x); if (c === null) return; tot++; if (c) ok++; }));
  const pct = tot ? ok / tot * 100 : null;
  return {ok, tot, pct, res: calResDe(pct)};
}
/* Resumen por variable: promedio (numéricas) o cuántos «Sí»/opción, y cuántas mediciones cumplen. */
function calPorVariable(e) {
  const s = calSub(e.labor, e.sub); if (!s) return [];
  return s.vars.map(v => {
    const xs = (v.unaVez ? [(e.unaVez || {})[v.k]] : (e.puntos || []).map(p => p.v[v.k])).filter(x => calValor(v, x) !== null);
    const ok = xs.filter(x => calCumple(v, x)).length;
    let val = '';
    if (xs.length && v.tipo === 'num') val = nf.format(calRed(xs.reduce((a, x) => a + calValor(v, x), 0) / xs.length)) + ' ' + (v.uc || v.u) + (xs.length > 1 ? ' (prom.)' : '');
    else if (xs.length) { const c = {}; xs.forEach(x => { c[x] = (c[x] || 0) + 1; }); val = Object.entries(c).map(([k, n]) => xs.length > 1 ? `${k} ${n}` : k).join(' · '); }
    return {v, n: xs.length, ok, val};
  });
}

/* ── Guardado en el teléfono ──
   Las evaluaciones se leen una vez y quedan en memoria hasta que se guardan (aquí o en otra pestaña).
   Quien cambie un objeto de la lista tiene que guardarla con calGuardarTodas, que también limpia la memoria si falla. */
let _calMemo = null, _calUlt = null;
function calTodas() {
  if (!_calMemo) { try { const a = JSON.parse(localStorage.getItem(CAL_DATOS) || '[]'); _calMemo = Array.isArray(a) ? a : []; } catch (_) { return []; } }
  return _calMemo.slice();
}
const calOlvidar = () => { _calMemo = null; _calUlt = null; };
function calGuardarTodas(a) {
  const antes = typeof qtAlGuardar === 'function' ? calTodas().map(e => e && e.id) : null; // para avisar a internet de lo que se elimina
  try { localStorage.setItem(CAL_DATOS, JSON.stringify(a)); _calMemo = a.slice(); _calUlt = null; if (antes) qtAlGuardar(antes, a); return true; }
  catch (e) { calOlvidar(); toast('No se pudo guardar en el teléfono: ' + e.message, {tipo: 'mal'}); return false; }
}
window.addEventListener('storage', ev => {
  if (ev.key === CAL_DATOS || ev.key === null) calOlvidar();
  if ((ev.key === CAL_BORS || ev.key === null) && _calBors) { // otra ventana de la app cambió las evaluaciones en curso
    calBorFusionar(); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); if ($('clCaja')) pintarCalLote();
  }
});
const calOrden = (a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.creado || 0) - (a.creado || 0);
/* La última evaluación calificada de cada lote (la que colorea el mapa): una sin calificar no lo pinta de rojo. */
function calUltimaDe(cod) {
  if (!_calUlt) { _calUlt = {}; calTodas().sort(calOrden).forEach(e => { if (!_calUlt[e.cod] && e.res) _calUlt[e.cod] = e; }); }
  return _calUlt[cod] || null;
}
/* El mapa coloreado por Calidad se vuelve a pintar al guardar, eliminar o recalificar. */
function calRepintarCapa() { if (S.colorear === 'calidad' && typeof prepararTema === 'function') { prepararTema(); restilar(); pintarLeyenda(); } }
let calB = null, calVista = 'lista', _calBorT = null;
const calFil = (() => { const d = {labor: '', dias: 90, zona: '', finca: '', res: '', agr: 'labor'}; try { const x = Object.assign(d, JSON.parse(localStorage.getItem('casur_calidad_fil') || '{}')); ['zona', 'finca', 'res', 'agr'].forEach(k => { if (typeof x[k] !== 'string') x[k] = k === 'agr' ? 'labor' : ''; }); return x; } catch (_) { return d; } })();
const calClon = x => JSON.parse(JSON.stringify(x));
const calHay = x => x !== '' && x !== null && x !== undefined;

/* ── Evaluaciones en curso (borradores) ──
   Puede haber varias a la vez, una por lote: no hace falta descartar una para evaluar otro lote. calB es la que está
   abierta en el formulario. Todo lo anotado se guarda en el teléfono al escribir (con una pausa de 0,4 s), al tocar y al
   salir de la app, y además en una copia de seguridad (IndexedDB): si la memoria de localStorage se llena o se borra,
   al abrir la app se recupera la copia más nueva. Lo que se descarta pasa a la papelera de Calidad (30 días). */
let _calBors = null, _calBorId = null, _calBorErr = false, _calBorT0 = 0, _calBorLS = new Set();
let _calBorYa = new Set(), _calBorQuit = new Set(), _calBorCopia = Promise.resolve(); // las que había al escribir, las que se quitaron aquí y la cola de la copia
function calBorNorm(b) { // un borrador de la versión anterior no trae los campos de las fichas ni el paso
  if (!b || typeof b !== 'object' || !b.id) return null;
  if (b.modo !== 'seg' && !b.fmt && !(b.labor && b.sub)) return null; // sin labor elegida (versión anterior): ahora se empieza desde el lote
  return herbProdsAlBorrador(Object.assign({modo: 'nueva', tipo: b.fmt ? '' : calTipo(b), fmt: '', puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: [], informado: '', obs: '', fotos: ['', ''], paso: 0}, b));
}
function calBorMapa() {
  if (_calBors) return _calBors;
  let m = {};
  try { const x = JSON.parse(localStorage.getItem(CAL_BORS) || 'null'); if (x && x.m && typeof x.m === 'object') { m = x.m; _calBorT0 = x.t || 0; } } catch (_) {}
  _calBorLS = new Set(Object.keys(m));
  try { const v = JSON.parse(localStorage.getItem(CAL_BOR) || 'null'); if (v && typeof v === 'object' && v.id && !m[v.id]) m[v.id] = v; } catch (_) {} // el borrador único de versiones anteriores
  _calBors = {};
  Object.values(m).forEach(b => { const n = calBorNorm(b); if (n) _calBors[n.id] = n; });
  _calBorYa = new Set(Object.keys(_calBors));
  return _calBors;
}
/* Todas las evaluaciones en curso, la más reciente primero (la abierta, con lo último que se escribió). */
const calBorLista = () => { const m = calBorMapa(); if (calB && calB.id) m[calB.id] = calB; return Object.values(m).sort((a, b) => (b.mod || b.creado || 0) - (a.mod || a.creado || 0)); };
const calBorDe = cod => calBorLista().find(b => codKey(b.cod || '') === codKey(cod || '')) || null;
/* Otra ventana de la app (la app instalada y una pestaña del navegador) también escribe las evaluaciones en curso.
   Antes de escribir, y cuando la otra escribe, se toma lo suyo: las que empezó o siguió allá se agregan y las que terminó
   o descartó allá se quitan. La abierta aquí no se toca (una acción en curso la está usando); si allá ya se guardó,
   aquí no se vuelve a guardar (calYaGuardada). Así ninguna borra lo de la otra. */
function calBorFusionar() {
  const m = _calBors; if (!m) return;
  let x = null; try { x = JSON.parse(localStorage.getItem(CAL_BORS) || 'null'); } catch (_) {}
  const ls = x && x.m && typeof x.m === 'object' ? x.m : {}, abierta = calB ? calB.id : null;
  Object.entries(ls).forEach(([id, b]) => {
    const mia = m[id];
    if (mia ? id !== abierta && (b.mod || 0) > (mia.mod || 0) : !_calBorLS.has(id)) { const n = calBorNorm(b); if (n) m[id] = n; } // la empezó o la siguió la otra (si no está y ya estaba, se quitó aquí)
  });
  Object.keys(m).forEach(id => { if (!(id in ls) && _calBorLS.has(id) && id !== abierta) { delete m[id]; _calBorQuit.add(id); } }); // la terminó o la descartó la otra
  _calBorLS = new Set(Object.keys(ls));
}
/* Escribe las evaluaciones en curso. Da false si el teléfono no tuvo espacio (entonces quedan solo en la copia de seguridad). */
function calBorEscribir() {
  calBorFusionar();
  const m = calBorMapa(), t = Date.now(); let ok = true;
  _calBorYa.forEach(id => { if (!(id in m)) _calBorQuit.add(id); }); Object.keys(m).forEach(id => _calBorQuit.delete(id)); _calBorYa = new Set(Object.keys(m));
  try { localStorage.setItem(CAL_BORS, JSON.stringify({t, m})); localStorage.removeItem(CAL_BOR); _calBorT0 = t; _calBorLS = new Set(Object.keys(m)); if (_calBorErr) { _calBorErr = false; calAvisoMemoria(); } }
  catch (e) { ok = false; if (!_calBorErr) { _calBorErr = true; calAvisoMemoria(); toast('El teléfono no tiene espacio para guardar la evaluación en curso: queda en la copia de seguridad. Libere espacio (vacíe la papelera de Calidad o borre registros viejos de la Bitácora) antes de seguir.', {tipo: 'mal'}); } }
  if (typeof kvSet === 'function') { // copia de seguridad: la más nueva de las dos manda al abrir la app
    const c = {t, m: calClon(m)};
    // Lo que a una ventana no le cupo en localStorage está solo en la copia (marcado «solo»): la otra lo conserva al escribir
    // la suya, menos lo quitado aquí. Si hay algo así, la copia queda más nueva y al abrir la app se recupera.
    _calBorCopia = _calBorCopia.then(async () => {
      const v = await kvGet(CAL_BORS, null).catch(() => null), vm = v && v.m && typeof v.m === 'object' ? v.m : {};
      const extra = (v && Array.isArray(v.solo) ? v.solo : []).filter(id => vm[id] && !(id in c.m) && !_calBorQuit.has(id));
      extra.forEach(id => { c.m[id] = vm[id]; });
      c.solo = ok ? extra : Object.keys(c.m).filter(id => !_calBorLS.has(id));
      if (c.solo.length) c.t = Math.max(t, (v && v.t) || 0) + 1;
      await kvSet(CAL_BORS, c);
    }).catch(() => {});
  }
  if (typeof qtCursoCambio === 'function') qtCursoCambio(); // el tablero «En vivo» del Administrador de Calidad (solo el avance)
  return ok;
}
/* Guarda la evaluación abierta. Con calB en null, la que estaba abierta se quita (se guardó, se descartó o se cerró sin datos). */
function calGuardarBor() {
  clearTimeout(_calBorT);
  const m = calBorMapa();
  if (calB) { calB.mod = Date.now(); m[calB.id] = calB; _calBorId = calB.id; }
  else if (_calBorId) { delete m[_calBorId]; _calBorId = null; }
  calBorEscribir(); calMarcarAbierta();
  if (calB && calB.comp && typeof qcCambio === 'function') qcCambio(calB); // en equipo: lo nuevo se manda solo (calcomp.js)
}
/* La evaluación abierta en pantalla queda anotada: si el teléfono recarga la app (cámara, poca memoria, actualización),
   al volver a abrirla sigue en la misma evaluación en vez de quedar en el mapa. */
const CAL_ABIERTA = 'casur_calidad_abierta';
function calMarcarAbierta() { try { if (calB && calVista === 'form') localStorage.setItem(CAL_ABIERTA, calB.id); else localStorage.removeItem(CAL_ABIERTA); } catch (_) {} }
const calFormAbierto = () => !!calB && calVista === 'form';
/* Cierra el formulario sin borrar la evaluación en curso (queda en «Pendientes»). */
function calCerrarBor() { if (calB) calGuardarBor(); calB = null; _calBorId = null; calMarcarAbierta(); }
/* Abre una evaluación en curso en el formulario (la que estaba abierta queda guardada). */
function calAbrirBor(id) {
  const m = calBorMapa(), b = m[id] || (calB && calB.id === id ? calB : null); if (!b) return false;
  if (calB && calB.id !== id) calGuardarBor();
  calB = b; _calBorId = id; calVista = 'form'; irCalidad(); return true;
}
/* Una evaluación nueva, una corrección o un seguimiento: queda abierta y guardada. */
function calNuevoBor(b) { if (calB && calB.id !== b.id) calGuardarBor(); calB = b; calVista = 'form'; calGuardarBor(); irCalidad(); }
/* La evaluación en curso, viva: la abierta o la guardada con ese id (para pegarle una foto que terminó tarde). */
const calBorVivo = id => calB && calB.id === id ? calB : calBorMapa()[id] || null;
/* Al abrir la app: si la copia de seguridad es más nueva que localStorage (se llenó la memoria o se borró), manda la copia. */
async function calBorRecuperar() {
  if (typeof kvGet !== 'function') return 0;
  const c = await kvGet(CAL_BORS, null); calBorMapa();
  if (!c || !c.m || typeof c.m !== 'object' || (c.t || 0) <= _calBorT0 || calB) return 0;
  _calBors = {}; Object.values(c.m).forEach(b => { const n = calBorNorm(b); if (n) _calBors[n.id] = n; });
  calBorEscribir(); return Object.keys(_calBors).length;
}
function calAvisoMemoria() { const q = document.querySelector('#tabCalidad .q-memoria'); if (q) q.hidden = !_calBorErr; }
/* Al salir de la app (o pasarla al fondo) lo anotado se guarda sin esperar. */
document.addEventListener('visibilitychange', () => { if (document.hidden && calB) calGuardarBor(); });
window.addEventListener('pagehide', () => { if (calB) calGuardarBor(); });
const calGuardarBorLuego = () => { clearTimeout(_calBorT); _calBorT = setTimeout(calGuardarBor, 400); };
/* ¿Tiene algo anotado? Una evaluación recién empezada (sin datos) no va a la papelera al descartarla. */
function calBorConDatos(b) {
  if (!b) return false;
  // Una corrección o un seguimiento ya anotado tienen datos solo si cambió algo frente a lo guardado.
  if (b.modo === 'edita') { const e = calTodas().find(x => x.id === b.id), F = FICHAS[b.fmt]; return !e || calDiferencias(e, b, F ? F.secs : [], F ? null : [b.labor, b.sub]).length > 0; }
  const h = b.modo === 'seg' ? ((calPadre(b) || {}).seg || {})[b.k] : null;
  if (h) return calDiferencias(h, b, (calSegDef(b) || {secs: []}).secs).length > 0;
  const def = b._def || [], cab = Object.keys(b.cab || {}).some(k => !def.includes(k) && (k === 'prods' ? herbProds(b.cab).some(p => p.n || calHay(p.d)) : calHay(b.cab[k])));
  return cab || Object.values(b.est || {}).some(rs => (rs || []).some(filaCon)) || (b.puntos || []).length > 0 || Object.values(b.actual || {}).some(calHay) || Object.values(b.unaVez || {}).some(calHay)
    || !!String(b.obs || '').trim() || !!String(b.contratista || '').trim() || !!String(b.informado || '').trim() || (b.fotos || []).some(Boolean) || Object.values(b.rapPend || {}).some(x => String(x || '').trim());
}

/* ── Papelera de Calidad ──
   Lo que se descarta o se elimina (evaluaciones, seguimientos, evaluaciones en curso y la versión anterior de cada corrección)
   queda 30 días, con sus fotos, y se puede restaurar. Pasado ese plazo se borra solo, con las fotos que ya nadie usa. */
const CAL_PAPEL_DIAS = 30;
function calPapel() { try { const a = JSON.parse(localStorage.getItem(CAL_PAPEL) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.obj && x.pid) : []; } catch (_) { return []; } }
function calPapelGuardar(a) {
  try { localStorage.setItem(CAL_PAPEL, JSON.stringify(a)); return true; }
  catch (e) { toast('No se pudo guardar en la papelera de Calidad (¿memoria llena?): ' + e.message, {tipo: 'mal'}); return false; }
}
/* tipo: 'eval' (evaluación eliminada), 'seg' (seguimiento quitado), 'bor' (evaluación en curso descartada), 'version' (antes de una corrección). */
function calAPapelera(tipo, obj, extra) {
  const a = calPapel(), x = Object.assign({pid: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo, t: Date.now(), obj: calClon(obj)}, extra || {});
  a.unshift(x); return calPapelGuardar(a) ? x : null;
}
/* Fotos que algo todavía usa: evaluaciones guardadas, en curso y en la papelera. */
const calFotosUsadas = () => new Set(calTodas().concat(calBorLista(), calPapel().map(x => x.obj)).flatMap(e => (e && e.fotos) || []).filter(Boolean));
async function calFotosSueltas(ids) { const u = calFotosUsadas(); for (const id of (ids || []).filter(Boolean)) if (!u.has(id)) { try { await fotoDel(id); } catch (_) {} } }
async function calPapelPurgar() {
  const a = calPapel(), lim = Date.now() - CAL_PAPEL_DIAS * 864e5, viejos = a.filter(x => (x.t || 0) < lim); if (!viejos.length) return 0;
  if (!calPapelGuardar(a.filter(x => (x.t || 0) >= lim))) return 0;
  await calFotosSueltas(viejos.flatMap(x => x.obj.fotos || [])); return viejos.length;
}

/* Botón, capa y bloque de la tarjeta: solo con el módulo activado (o para el administrador). */
function pintarAccesoCalidad() {
  if (calidadOk()) return;
  if (document.body.dataset.tab === 'calidad') mostrarTab('mapa');
  if (S.colorear === 'calidad') { if (capaLotes) setColorear('ninguno'); else S.colorear = 'ninguno'; }
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
}

/* ── Cerca del lote ──
   Las evaluaciones se hacen dentro del lote. Una estación, un punto o una muestra solo se puede empezar con el teléfono
   dentro del polígono del lote (o en su borde, según la precisión del GPS) y queda con sus coordenadas. Lo ya anotado se
   puede corregir en cualquier lugar. El administrador puede probar el formulario desde fuera: la evaluación queda marcada. */
const CAL_ACC = 50, CAL_BORDE = [10, 30];
function calFix() { const f = typeof GPS !== 'undefined' ? GPS.fix : null; return f && Date.now() - (f.reloj || 0) < 30000 ? {lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)), acc: Math.round(f.acc)} : null; }
const calDistTxt = d => d >= 1000 ? `${nf.format(Math.round(d / 100) / 10)} km` : `${nf0.format(Math.max(1, Math.round(d)))} m`;
function calGeo(cod) {
  const l = LOTES[codKey(cod || '')], G = typeof GPS !== 'undefined' ? GPS : null, f = G && G.fix && Date.now() - (G.fix.reloj || 0) < 30000 ? G.fix : null;
  const r = (est, ok, cls, corto, largo, x) => Object.assign({est, ok, cls, corto, largo}, x);
  if (!l || !(l.feats || []).length) return r('sinmapa', false, 'neutro', 'Sin polígono', 'Este lote no tiene polígono en el mapa: no se puede comprobar que usted está dentro.');
  if (!f) return !G || G.watch === null ? r('apagado', false, 'neutro', 'GPS apagado', 'El GPS está apagado.') : r('sinfix', false, 'neutro', 'Sin señal GPS', 'Todavía no hay señal de GPS: espere unos segundos a cielo abierto.');
  const acc = Math.round(f.acc);
  if (f.acc > CAL_ACC) return r('impreciso', false, 'medio', `GPS ±${acc} m`, `El GPS todavía es impreciso (±${acc} m): espere a que baje de ±${CAL_ACC} m.`, {acc});
  if (l.feats.some(x => contiene(x, f.lng, f.lat))) return r('dentro', true, 'bien', 'En el lote', `Está dentro del lote · GPS ±${acc} m`, {acc, d: 0});
  const d = Math.min(...l.feats.map(x => distFeatM(x, f.lng, f.lat)));
  if (d <= Math.max(CAL_BORDE[0], Math.min(CAL_BORDE[1], f.acc))) return r('borde', true, 'bien', 'En el borde', `Está en el borde del lote · GPS ±${acc} m`, {acc, d});
  return r('fuera', false, 'medio', 'A ' + calDistTxt(d), `Está a ${calDistTxt(d)} del lote.`, {acc, d});
}
const CAL_GEO_LIBRE = {est: 'libre', ok: true, cls: 'info', corto: 'Prueba', largo: 'Prueba del administrador: no se comprueba la ubicación.'};
const calGeoDe = b => b && b.libre ? CAL_GEO_LIBRE : calGeo(b ? b.cod : '');
/* Con la cerca cerrada no se empiezan estaciones, puntos ni muestras. */
const calBloq = (b = calB) => !!b && !b.libre && !calGeo(b.cod).ok;
const calPildora = (g, cod) => `<span class="q-gps est-${g.cls}" data-geo="${esc(cod)}" data-k="${g.cls}|${esc(g.corto)}"><i></i>${esc(g.corto)}</span>`;
/* Lote donde está el teléfono, para la pestaña Calidad: el que confirmó el GPS o el más cercano que pasa la cerca. */
function calLoteAqui() {
  const f = calFix(); if (!f || typeof cercanos !== 'function') return '';
  if (GPS.lote && calGeo(GPS.lote).ok) return GPS.lote;
  const c = cercanos(f.lng, f.lat, CAL_BORDE[1]).filter(x => LOTES[x.cod] && calGeo(x.cod).ok).sort((a, b) => (b.inside ? 1 : 0) - (a.inside ? 1 : 0) || a.d - b.d)[0];
  return c ? c.cod : '';
}
/* Con cada lectura del GPS (y cada 5 s, por si deja de llegar): píldoras, hoja del lote, formulario y pestaña. */
function calGeoTick() {
  if (typeof calidadOk !== 'function' || !calidadOk()) return;
  document.querySelectorAll('.q-gps[data-geo]').forEach(p => { const g = p.dataset.geo === '*' ? calGeoDe(calB) : calGeo(p.dataset.geo), k = g.cls + '|' + g.corto; if (p.dataset.k !== k) { p.dataset.k = k; p.className = 'q-gps est-' + g.cls; p.innerHTML = '<i></i>' + esc(g.corto); } });
  const caja = $('clCaja'); if (caja && $('hoja').classList.contains('abierta')) calLoteGeoTick(caja);
  if (document.body.dataset.tab !== 'calidad') return;
  const f = document.querySelector('#tabCalidad .q-form');
  if (f && calB) {
    const bl = calBloq(calB), a = document.activeElement, t = f.querySelector('[data-bloqtxt]');
    if (f.dataset.bloq !== (bl ? '1' : '0')) { if (!(a && f.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) pintarFormCal(); }
    else if (t && bl) t.textContent = calGeo(calB.cod).largo;
    calDistEst();
    return;
  }
  const q = $('calAquiCaja'); if (q && q.dataset.k !== calAquiClave()) q.outerHTML = calAquiHtml();
}
/* Quieto en una estación, el teléfono puede dejar de dar lecturas y la cerca se cerraría sola a los 30 s:
   con el formulario o la hoja del lote a la vista, si la última lectura tiene más de 12 s se le pide otra. */
let _calSondeoT = 0;
function calSondear() {
  const G = typeof GPS !== 'undefined' ? GPS : null; if (!G || G.watch === null || !navigator.geolocation || !calidadOk()) return;
  const caja = $('clCaja'), usa = (caja && $('hoja').classList.contains('abierta')) || (document.body.dataset.tab === 'calidad' && calB && calVista === 'form' && !calB.libre);
  if (!usa || (G.fix && Date.now() - (G.fix.reloj || 0) < 12000) || Date.now() - _calSondeoT < 12000) return;
  _calSondeoT = Date.now();
  try { navigator.geolocation.getCurrentPosition(pos => { if (GPS.watch !== null) alPosicion(pos); }, () => {}, {enableHighAccuracy: true, maximumAge: 0, timeout: 10000}); } catch (_) {}
}
setInterval(() => { if (!document.hidden) { calSondear(); calGeoTick(); } }, 5000);

/* ── Pestaña Calidad: lo pendiente, el historial y el resumen ── */
let calTabV = '';
function renderCalidad() {
  const el = $('tabCalidad'); if (!el) return; el.classList.remove('qt-on');
  if (!calidadOk()) { el.innerHTML = ''; mostrarTab('mapa'); return; }
  if (calVista === 'form' && calB) pintarFormCal(); else { calVista = 'lista'; pintarListaCal(); }
  calMarcarAbierta();
  if (!el.dataset.enlazado) { el.dataset.enlazado = '1'; enlazarCal(el); }
}
/* De dónde salen los informes: de este teléfono o, mientras el tablero en línea arma uno, de las evaluaciones que bajó. */
let _calFuente = null; // {es, todas, desde, labor, linea}
const calRepEs = () => _calFuente ? _calFuente.es.slice() : calFiltradas();
const calRepUna = id => calTodas().find(x => x.id === id) || (_calFuente && _calFuente.es.find(x => x.id === id)) || (typeof qtEvalDe === 'function' && qtEvalDe(id)) || null;
const calRepOcupado = () => { if (_calFuente) toast('Se está generando un informe del tablero en línea: espere a que termine.'); return !!_calFuente; };
async function calConFuente(f, fn) { if (calRepOcupado()) return null; _calFuente = f; try { return await fn(); } finally { _calFuente = null; } }
const calCab = sub => `<div class="marca"><img src="./assets/logo_casur.png" alt="CASUR"><div><b>Control de calidad</b><span>${esc(sub)}</span></div></div>`;
function calFiltradas(todas, sinFecha) {
  const desde = calFil.dias && !sinFecha ? fechaLocalTxt(new Date(Date.now() - calFil.dias * 864e5)) : '', lim = alcanceActivo(), tipo = calTipoDef(calFil.labor) ? calFil.labor : '';
  return (todas || calTodas()).filter(e => (!tipo || calTipo(e) === tipo) && (!desde || e.fecha >= desde) && (!lim || LOTES[e.cod])
    && (!calFil.zona || calZonaDe(e) === calFil.zona) && (!calFil.finca || calFincaDe(e) === calFil.finca) && (!calFil.res || (calFil.res === 'sin' ? !e.res : e.res === calFil.res))).sort(calOrden);
}
/* Grupos «por labor»: la 1.ª y la 2.ª evaluación de despoblación son filas distintas (cada una con su nombre). */
const calClaveLabor = e => e.fmt === 'despob' ? 'despob|' + calNom(e) : e.fmt || e.labor + '|' + e.sub;
/* ── Evaluaciones agrupadas: por labor (› zona › finca), por zona (› finca) o por finca (› labor) ──
   Cada grupo dice cuántas evaluaciones tiene, las hectáreas de sus lotes, cuántas salieron malas y su cumplimiento.
   Solo se dibujan las filas de los grupos abiertos (el tablero en línea puede traer miles). */
const CAL_AGR = [['labor', 'Labor'], ['zona', 'Zona'], ['finca', 'Finca'], ['fecha', 'Fecha']];
const calZonaDe = e => e.zona || (LOTES[codKey(e.cod)] || {}).zona || 'Sin zona';
const calFincaDe = e => e.hac || (LOTES[codKey(e.cod)] || {}).hac || 'Sin finca';
/* Área que representa una evaluación: la del lote (o la anotada en «Datos»). null si no se conoce. */
const calPeso = e => { const l = LOTES[codKey(e.cod)], a = l && l.area > 0 ? l.area : calNum((e.cab || {}).area); return a > 0 ? a : null; };
const CAL_NIV = {labor: [[calClaveLabor, calNom], [calZonaDe], [calFincaDe]], zona: [[calZonaDe], [calFincaDe]], finca: [[calFincaDe], [calClaveLabor, calNom]]};
const _calAbre = new Set(); let _calAbreDe = '', _calBus = '';
const calAgrOrden = (modo, niv) => { const f = CAL_NIV[modo][niv][0]; return f === calClaveLabor ? (a, b) => CAL_TIPOS.findIndex(L => L.k === calTipo(a.xs[0])) - CAL_TIPOS.findIndex(L => L.k === calTipo(b.xs[0])) || a.nom.localeCompare(b.nom, 'es', {numeric: true}) : (a, b) => a.nom.localeCompare(b.nom, 'es', {numeric: true}); };
function calAgrGrupos(es, modo, niv) {
  const [clave, nombre] = CAL_NIV[modo][niv], g = new Map(); es.forEach(e => { const k = String(clave(e)); (g.get(k) || g.set(k, []).get(k)).push(e); });
  return [...g].map(([k, xs]) => { const ha = new Map(); xs.forEach(e => { const p = calPeso(e); if (p) ha.set(codKey(e.cod), p); });
    return {k, xs, nom: nombre ? nombre(xs[0]) : k, n: xs.length, ha: [...ha.values()].reduce((s, x) => s + x, 0), malos: xs.filter(e => e.res === 'Malo').length, pct: calProm(xs)}; }).sort(calAgrOrden(modo, niv));
}
const calAgrSub = (g, extra) => `${g.n} evaluaci${g.n === 1 ? 'ón' : 'ones'}${g.ha ? ` · ${nf.format(Math.round(g.ha * 10) / 10)} ha` : ''}${g.malos ? ` · ${g.malos} mala${g.malos === 1 ? '' : 's'}` : ''}${extra ? ' · ' + extra : ''}`;
/* La lista agrupada. fila(e, modo): la fila de una evaluación; todo: abrir todos los grupos (al buscar). */
function calAgrHtml(es, modo, fila, todo) {
  if (!es.length) return '';
  if (!CAL_NIV[modo]) return `<div class="cos-lista">${es.map(e => fila(e, modo)).join('')}</div>`;
  if (_calAbreDe !== modo) { _calAbre.clear(); _calAbreDe = modo; }
  todo = todo || es.length <= 8; // con pocas evaluaciones se ven todas de una vez
  const niveles = CAL_NIV[modo].length, g1 = calAgrGrupos(es, modo, 0), sola = g1.length === 1, chip = g => { const p = g.pct === null ? null : Math.round(g.pct); return calPctChip(p, calResDe(p)); };
  const cab = (g, k, cls, ab, extra) => `<button type="button" class="ag-h ${cls}" data-agk="${esc(k)}" aria-expanded="${ab}"><span class="ag-n"><b>${esc(g.nom)}</b><small>${esc(calAgrSub(g, extra))}</small></span>${chip(g)}${ico(ab ? 'chevDown' : 'chevRight')}</button>`;
  const hojas = (xs, niv, pref) => niv >= niveles ? `<div class="ag-filas">${xs.slice().sort(calOrden).map(e => fila(e, modo)).join('')}</div>`
    : niv === 2 ? calAgrGrupos(xs, modo, niv).map(g => `<div class="ag-f"><span><b>${esc(g.nom)}</b><small>${esc(calAgrSub(g))}</small></span>${chip(g)}</div>${hojas(g.xs, niv + 1, '')}`).join('') // tercer nivel: rótulo fijo
    : calAgrGrupos(xs, modo, niv).map((g, _i, gs) => { const k = pref + '¦' + g.k, ab = todo || gs.length === 1 || _calAbre.has(k); return `<div class="ag-s${ab ? ' abierto' : ''}">${cab(g, k, 'ag-h2', ab)}${ab ? hojas(g.xs, niv + 1, k) : ''}</div>`; }).join('');
  return `<div class="ag">${g1.map(g => { const ab = todo || sola || _calAbre.has(g.k);
    return `<div class="ag-g${ab ? ' abierto' : ''}">${cab(g, g.k, 'ag-h1', ab, modo === 'finca' ? calZonaDe(g.xs[0]) : '')}${ab ? hojas(g.xs, 1, g.k) : ''}</div>`; }).join('')}</div>`;
}
const calAgrSelHtml = (sel, attr) => `<p class="ag-rot">Agrupar por</p><div class="segmento ag-sel" role="group" aria-label="Agrupar las evaluaciones">${CAL_AGR.map(([k, t]) => `<button type="button" ${attr}="${k}" class="${sel === k ? 'activo' : ''}" aria-pressed="${sel === k}">${t}</button>`).join('')}</div>`;
const calAgrFila = (e, modo) => `<button type="button" class="cos-fila cal-fila" data-id="${esc(e.id)}">${calPctChip(e.pct, e.res)}
  <span class="cos-nom"><b>Lote ${esc(e.cod)}${modo === 'labor' || modo === 'finca' ? '' : ' · ' + esc(calNom(e))}</b><small>${esc(fechaCortaDM(e.fecha))}${modo === 'fecha' && e.hac ? ' · ' + esc(e.hac) : ''}${e.contratista ? ' · ' + esc(e.contratista) : ''}${e.evaluador && modo !== 'fecha' ? ' · ' + esc(e.evaluador) : ''}${e.fuera ? ' · fuera del lote' : ''}</small></span>${ico('chevRight')}</button>`;
const calBusca = (es, q) => { q = String(q || '').trim().toLowerCase(); return q ? es.filter(e => [e.cod, e.hac, e.contratista, e.evaluador, calNom(e), calZonaDe(e)].join(' ').toLowerCase().includes(q)) : es; };
function calListaAgrHtml(es) { const xs = calBusca(es, _calBus); return xs.length ? calAgrHtml(xs, calFil.agr, calAgrFila, !!_calBus.trim()) + `<p class="pie">${xs.length} evaluaci${xs.length === 1 ? 'ón' : 'ones'}${xs.length < es.length ? ` de ${es.length}` : ''}.</p>` : '<p class="vacio">Ninguna evaluación coincide con la búsqueda.</p>'; }
function calGrupos(es, clave, nombre) {
  const g = new Map(); es.forEach(e => { const k = clave(e); (g.get(k) || g.set(k, []).get(k)).push(e); });
  return [...g].map(([k, xs]) => ({k, nom: nombre ? nombre(xs[0]) : k, n: xs.length, lotes: new Set(xs.map(e => e.cod)).size, pct: calProm(xs),
    buenos: xs.filter(e => e.res === 'Bueno').length, regulares: xs.filter(e => e.res === 'Regular').length, malos: xs.filter(e => e.res === 'Malo').length})).sort((a, b) => b.n - a.n || (a.pct ?? 101) - (b.pct ?? 101));
}
/* Cumplimiento de un grupo de evaluaciones: promedio ponderado por el área del lote (un lote de 30 ha pesa más que uno de
   2 ha). Solo las calificadas (una sin parámetros no cuenta como 0 %); la que no tiene área conocida pesa como el promedio. */
function calProm(xs) {
  const c = xs.filter(e => typeof e.pct === 'number' && e.res); if (!c.length) return null;
  const ws = c.map(calPeso), con = ws.filter(Boolean), med = con.length ? con.reduce((s, x) => s + x, 0) / con.length : 1; let sw = 0, sv = 0;
  c.forEach((e, i) => { const w = ws[i] || med; sw += w; sv += w * e.pct; });
  return Math.round(sv / sw * 1e6) / 1e6; // sin ruido de la división: 90 % justo es «Bueno»
}
const calPctChip = (pct, res) => `<b class="cal-pct est-${calCls(res)}">${pct === null || pct === undefined ? '—' : nf0.format(pct) + ' %'}</b>`;
/* Seguimientos que tocan pronto, hoy o ya se pasaron (hasta 30 días de atraso; después solo desde la evaluación). */
function calPendientes(es) {
  const xs = (es || calTodas()).filter(e => e.fmt && FICHAS[e.fmt] && (!alcanceActivo() || LOTES[e.cod]));
  return xs.flatMap(e => fichaSegs(e).concat(calDesp2(e, xs)).filter(x => x.estado === 'toca' || (x.estado === 'atrasado' && x.atraso <= 30) || (x.estado === 'espera' && x.falta <= 7)).map(x => ({e, x})))
    .sort((a, b) => a.x.toca.localeCompare(b.x.toca));
}
/* Despoblación: tras la 1.ª evaluación, la 2.ª toca entre 150 y 160 días después del corte. No es un seguimiento de la
   misma ficha sino una evaluación nueva del lote; deja de pedirse cuando hay una 2.ª con fecha posterior al corte. */
function calDesp2(e, es) {
  const c = e.cab || {}, f = parseISO(c.fCorte || ''); if (e.fmt !== 'despob' || !/^1/.test(c.nEval || '') || !f) return [];
  if (es.some(x => x.fmt === 'despob' && x.cod === e.cod && /^2/.test((x.cab || {}).nEval || '') && x.fecha >= c.fCorte)) return [];
  const dia = n => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n), hoy = parseISO(fechaLocalTxt(new Date())), toca = dia(150), hasta = dia(160);
  const falta = Math.round((toca - hoy) / 864e5), pasa = Math.round((hoy - hasta) / 864e5);
  return [{s: {k: 'desp2', t: '2.ª evaluación de despoblación'}, nueva: true, dias: 150, toca: fechaLocalTxt(toca), desde: fechaLocalTxt(toca), hasta: fechaLocalTxt(hasta), hecho: null, falta,
    estado: pasa > 0 ? 'atrasado' : falta <= 0 ? 'toca' : 'espera', atraso: Math.max(0, pasa)}];
}
const segCuando = x => x.estado === 'hecho' ? 'Hecho' : x.estado === 'atrasado' ? `Atrasado ${x.atraso} día${x.atraso === 1 ? '' : 's'}` : x.falta > 0 ? `En ${x.falta} día${x.falta === 1 ? '' : 's'}` : x.falta === 0 ? 'Toca hoy' : 'Toca ya';
const segCls = x => x.estado === 'hecho' ? 'bien' : x.estado === 'atrasado' ? 'mal' : x.estado === 'toca' ? 'medio' : 'neutro';
const calSegFila = ({e, x}, conLote) => `<button type="button" class="cos-fila" ${x.nueva ? `data-nueva="${esc(e.cod)}|${x.s.k}|${esc(e.id)}"` : `data-seg="${esc(e.id)}|${x.s.k}"`}><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b>
  <span class="cos-nom"><b>${conLote ? `Lote ${esc(e.cod)} · ` : ''}${esc(x.s.t)}</b><small>${x.nueva ? `Entre el ${esc(fechaCortaDM(x.toca))} y el ${esc(fechaCortaDM(x.hasta))} · 1.ª del ${esc(fechaCortaDM(e.fecha))}` : `${esc(calNom(e))} del ${esc(fechaCortaDM(e.fecha))}`}${conLote && e.hac ? ' · ' + esc(e.hac) : ''}</small></span>${ico('chevRight')}</button>`;
const calEvalFila = (e, conLote) => `<button type="button" class="cos-fila cal-fila" data-id="${esc(e.id)}">${calPctChip(e.pct, e.res)}
  <span class="cos-nom"><b>${conLote ? `Lote ${esc(e.cod)} · ` : ''}${esc(calNom(e))}</b><small>${esc(fechaCortaDM(e.fecha))}${conLote && e.hac ? ' · ' + esc(e.hac) : ''}${e.contratista ? ' · ' + esc(e.contratista) : ''}${e.fuera ? ' · fuera del lote' : ''}</small></span>${ico('chevRight')}</button>`;
/* En qué va la evaluación en curso: estaciones, muestras o puntos anotados. */
/* Avance de una evaluación en curso: [anotadas, sugeridas, «estaciones» | «muestras» | «puntos»]. Suma todas las secciones
   de estaciones de la ficha (Fertilización lleva dos); null si la ficha no lleva estaciones. */
function calAvance(b) {
  if (!b.fmt) return [(b.puntos || []).length, CAL_PUNTOS, 'puntos'];
  const ss = calSecs(b).filter(x => x.tipo === 'est'); if (!ss.length) return null;
  let h = 0, de = 0;
  ss.forEach(s => { h += ((b.est || {})[s.k] || []).filter(filaCon).length; de += calSug(s, b, s.base ? fCrudas(calPadre(b) || {}, s.base) : null); });
  return [h, de, calVarios(ss[0].uno)];
}
function calAvanceTxt(b) { const a = calAvance(b); return a ? `${a[0]} de ${a[1]} ${a[2]}` : ''; }
const calBorTit = b => b.comp && b.comp.rol === 'ayuda' ? `Ayudando a ${(b.comp.lider || {}).nombre || 'otro fiscal'}${b.comp.entregar ? ' · por entregar' : ''}` : b.modo === 'seg' ? `${(calSegDef(b) || {t: 'Seguimiento'}).t} en curso` : b.modo === 'edita' ? 'Corrección en curso' : 'Evaluación en curso';
const calBorSub = b => `Lote ${b.cod}${b.modo === 'seg' ? '' : ' · ' + calNom(b)}${calAvanceTxt(b) ? ' · ' + calAvanceTxt(b) : ''}`;
const calAquiClave = () => calLoteAqui() || (calFix() ? 'fuera' : typeof GPS !== 'undefined' && GPS.watch !== null ? 'busca' : 'apagado');
function calAquiHtml() {
  const k = calAquiClave(), l = LOTES[k];
  if (l) return `<div class="q-aqui dentro" id="calAquiCaja" data-k="${esc(k)}">${ico('pin')}<span><b>Está en el lote ${esc(l.cod)}</b><small>${esc(l.hac)}</small></span><button type="button" class="btn pri" id="calAqui" data-cod="${esc(l.cod)}">Evaluar aquí</button></div>`;
  return `<div class="q-aqui" id="calAquiCaja" data-k="${k}">${ico('pin')}<span><b>Las evaluaciones se hacen en el lote</b><small>${k === 'apagado' ? 'Active el GPS, vaya al lote y tóquelo en el mapa.' : 'Vaya al lote, tóquelo en el mapa y elija «Calidad».'}</small></span><button type="button" class="btn sec" id="calMapa">${ico('map')} Ir al mapa</button></div>`;
}
/* Una evaluación en curso en las listas: continuar o descartar (a la papelera). */
const calCursoHtml = b => `<div class="q-curso" data-borid="${esc(b.id)}">${ico('rotate')}<span><b>${esc(calBorTit(b))}</b><small>${esc(calBorSub(b))}${b.mod ? ' · ' + esc(calHaceTxt(b.mod)) : ''}</small></span><button type="button" class="btn pri" data-borir="${esc(b.id)}">Continuar</button><button type="button" class="enlace" data-bordesc="${esc(b.id)}">Descartar</button></div>`;
const calHaceTxt = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} día${Math.round(m / 1440) === 1 ? '' : 's'}`; };
/* Las evaluaciones del período y la labor elegidos, sin los filtros de zona, finca ni resultado (para el reporte gerencial y las listas de filtros). */
function calFiltradasBase(todas) { const z = calFil.zona, f = calFil.finca, r = calFil.res; calFil.zona = calFil.finca = calFil.res = ''; try { return calFiltradas(todas); } finally { calFil.zona = z; calFil.finca = f; calFil.res = r; } }
function pintarListaCal() {
  if (typeof qtEnLinea === 'function' && qtEnLinea()) return qtPinta(); // Administrador de Calidad: tablero en línea
  $('tabCalidad').classList.remove('qt-on');
  const bors = calBorLista(), todasA = calTodas(), todas = todasA.length, es = calFiltradas(todasA), n = es.length, pend = calPendientes(todasA), nPend = pend.length + bors.length, papel = calPapel().length;
  const prom = calProm(es), cuenta = r => es.filter(e => e.res === r).length, sinCal = es.filter(e => !e.res).length;
  const adm = calAdminOk(); // los informes del período y el reporte gerencial son solo del administrador; el fiscal: el PDF y el WhatsApp de cada evaluación
  const aviso = todas && adm ? avisoExportarHtml(sinExportar('cal', todasA.map(e => e.guardado || e.creado)), ['evaluación', 'evaluaciones', true], '<button type="button" class="enlace" data-calexp="1">Exportar Excel y fotos</button>') : '';
  if (!['pend', 'eval', 'res'].concat(adm ? ['rep'] : []).includes(calTabV)) calTabV = nPend || !todas ? 'pend' : 'eval';
  const v = calTabV, vista = (k, t, c) => `<button type="button" data-vista="${k}" class="${v === k ? 'activo' : ''}" aria-pressed="${v === k}">${t}${c ? `<i>${c}</i>` : ''}</button>`;
  const barra = g => `<div class="cal-g"><span class="cal-g-nom">${esc(g.nom)}<small>${g.n} evaluaci${g.n === 1 ? 'ón' : 'ones'}${g.malos ? ` · ${g.malos} mala${g.malos === 1 ? '' : 's'}` : ''}</small></span><span class="cal-barra"><i class="est-${calCls(calResDe(g.pct))}" style="width:${Math.max(2, g.pct || 0).toFixed(1)}%"></i></span>${calPctChip(g.pct, calResDe(g.pct))}</div>`;
  const base = calFiltradasBase(todasA); // las del período y la labor: de ahí salen las zonas y fincas que se pueden elegir
  const uniq = xs => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'es', {numeric: true})), zonas = uniq(base.map(calZonaDe)), fincas = uniq(base.filter(e => !calFil.zona || calZonaDe(e) === calFil.zona).map(calFincaDe));
  const opc = (vals, sel) => vals.concat(sel && !vals.includes(sel) ? [sel] : []).map(x => `<option value="${esc(x)}" ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const fil2 = `<label><span>Zona</span><select id="calFilZona"><option value="">Todas las zonas</option>${opc(zonas, calFil.zona)}</select></label>
    <label><span>Finca</span><select id="calFilFinca"><option value="">Todas las fincas</option>${opc(fincas, calFil.finca)}</select></label>`;
  const rb = (k, t) => `<button type="button" data-calres="${k}" class="${calFil.res === k ? 'activo' : ''}" aria-pressed="${calFil.res === k}">${t}</button>`;
  const filRes = `<div class="qt-chips qt-res q-res" role="group" aria-label="Resultado">${rb('', 'Todas')}${rb('Malo', 'Malas')}${rb('Regular', 'Regulares')}${rb('Bueno', 'Buenas')}</div>`;
  const filLP = `<label><span>Labor</span><select id="calFilLab"><option value="">Todas las labores</option>${CAL_TIPOS.map(L => `<option value="${L.k}" ${calFil.labor === L.k ? 'selected' : ''}>${esc(L.t)}</option>`).join('')}</select></label>
    <label><span>Período</span><select id="calDias">${[[30, 'Últimos 30 días'], [90, 'Últimos 90 días'], [365, 'Último año'], [0, 'Todo']].map(([d, t]) => `<option value="${d}" ${Number(calFil.dias) === d ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`, fil = `<div class="q-fil">${filLP}${fil2}</div>${filRes}`;
  const exp = !todas ? '' : adm ? `<div class="q-exp"><button type="button" class="btn pri" id="calBase">${ico('download')} Base de datos y tableros (Excel)</button><button type="button" class="btn sec" id="calXl">${ico('download')} Informe en Excel (${nf0.format(n)})</button><button type="button" class="btn sec" id="calPdf">${ico('download')} Informe PDF (${nf0.format(n)})</button><button type="button" class="btn sec cal-wa" id="calWa">${ico('share')} Enviar por WhatsApp</button>${es.some(e => calFilasGeo(e).length) ? `<button type="button" class="btn ter" id="calKmz">${ico('download')} Estaciones en KMZ</button>` : ''}${es.some(e => (e.fotos || []).some(Boolean)) ? `<button type="button" class="btn ter" id="calZip">${ico('download')} Excel y fotos (ZIP)</button>` : ''}</div>`
    : `<p class="nota q-solo-adm">${ico('file')} El informe de cada evaluación (PDF y WhatsApp) se saca al abrirla. Los informes del período y el reporte gerencial los genera el Administrador de Calidad.</p>`;
  const sinFiltro = `<p class="vacio">${todas ? 'No hay evaluaciones con este filtro.' : 'Todavía no hay evaluaciones en este teléfono.'}</p>`;
  const cuerpo = v === 'pend' ? `
      ${bors.length ? `<h3>En curso${bors.length > 1 ? ` <small>${bors.length} evaluaciones sin terminar, una por lote</small>` : ''}</h3>${bors.map(calCursoHtml).join('')}` : ''}
      ${pend.length ? `<h3>Seguimientos que tocan <small>germinación, calicatas, efectividad y 2.ª despoblación</small></h3><div class="cos-lista cal-segs">${pend.map(p => calSegFila(p, true)).join('')}</div>` : ''}
      ${aviso}${typeof qtRespaldoHtml === 'function' ? qtRespaldoHtml() : ''}
      ${nPend || aviso ? '' : todas ? `<p class="vacio">${ico('check')} Nada pendiente: no hay evaluaciones en curso ni seguimientos por anotar.</p>` : `<h3>Cómo se evalúa</h3><ol class="q-guia"><li><b>Vaya al lote.</b> Con el GPS encendido, la app reconoce el lote donde está.</li><li><b>Toque el lote en el mapa</b> y elija «Calidad» en su tarjeta.</li><li><b>Elija la labor y anote.</b> Cada estación queda con su ubicación; el resultado se calcula solo.</li></ol>${CAL_MANUAL}`}`
    : v === 'eval' ? `${calAgrSelHtml(calFil.agr, 'data-calagr')}${fil}${n ? `<div class="qt-bus"><input type="search" id="calBus" placeholder="Buscar lote, finca, responsable o fiscal" value="${esc(_calBus)}" autocomplete="off" aria-label="Buscar evaluaciones"></div><div id="calLista">${calListaAgrHtml(es)}</div>` : sinFiltro}${exp}${papel ? `<button type="button" class="btn ter ancho" id="calPapel">${ico('trash')} Papelera de Calidad (${papel})</button>` : ''}`
    : v === 'rep' ? `<div class="q-fil">${filLP}</div>${todas ? repHtml(base, repFuente().o) : sinFiltro}<button type="button" class="btn ter ancho" id="calPar">${ico('ruler')} Parámetros de calidad</button>`
    : `${fil}<div class="cifras c4">${cifra('Evaluaciones', nf0.format(n))}${cifra('Cumplimiento', prom === null ? '—' : conUnidad(nf0.format(prom), ' %'), prom === null ? '' : 'c-est')}${cifra('Buenas', nf0.format(cuenta('Bueno')))}${cifra('Malas', nf0.format(cuenta('Malo')))}</div>
      ${n ? `<h3>Por labor</h3><div class="cal-gs">${calGrupos(es, calClaveLabor, calNom).map(barra).join('')}</div>
      ${calDet('Por responsable de la labor', 'contratistas, frentes y cuadrillas', `<div class="cal-gs">${calGrupos(es, e => e.contratista || 'Sin dato').map(barra).join('')}</div>`, 'users')}` : sinFiltro}
      ${calDet('Cómo se calcula', 'Bueno, Regular y Malo', `<p>Fichas: % de parámetros que cumplen. Cosecha y otras labores: % de mediciones dentro de la meta. Bueno ≥ 90 % · Regular 75–89 % · Malo &lt; 75 %. El cumplimiento de un grupo (labor, zona, finca o período) es el promedio de sus evaluaciones ponderado por el área de cada lote.${sinCal ? ` ${sinCal} evaluaci${sinCal === 1 ? 'ón' : 'ones'} sin calificar (sin parámetros) no entra${sinCal === 1 ? '' : 'n'} en el promedio.` : ''}</p>`, 'ruler')}
      ${exp}<button type="button" class="btn ter ancho" id="calPar">${ico('ruler')} Parámetros de calidad</button>${CAL_MANUAL}`;
  $('tabCalidad').innerHTML = `${calCab('Calidad agrícola · registros en este teléfono')}
    ${typeof qtModoHtml === 'function' ? qtModoHtml() : ''}${calAquiHtml()}${typeof qcTardeHtml === 'function' ? qcTardeHtml() : ''}
    <div class="segmento q-vistas" role="group" aria-label="Vista">${vista('pend', 'Pendientes', nPend)}${vista('eval', 'Historial')}${vista('res', 'Resumen')}${adm ? vista('rep', 'Reporte') : ''}</div>
    <section class="ejec cal">${cuerpo}</section>`;
  const bus = $('calBus'); if (bus) bus.oninput = () => { _calBus = bus.value; const l = $('calLista'); if (l) l.innerHTML = calListaAgrHtml(calFiltradas()); };
}

/* ── Formulario: campos de las listas (cosecha y otras labores) ── */
/* Un número mal escrito (o negativo) se marca en rojo en el formulario, pero no cuenta como medición. */
const calMalNum = x => calHay(x) && (calNum(x) === null || calNum(x) < 0);
const calOkUi = (v, x) => v && v.tipo === 'num' && calMalNum(x) ? false : v ? calCumple(v, x) : null;
const NUM_ATTR = 'type="text" inputmode="decimal" autocomplete="off" data-num="1"';
function calCampo(v, val, scope, dis) {
  const meta = `<small class="cal-meta">Meta ${esc(metaTxt(v))}</small>`, ok = calOkUi(v, val), est = ok === null ? '' : ok ? ' data-ok="1"' : ' data-ok="0"', d = dis ? ' disabled' : '';
  const ayuda = v.ayuda ? `<span class="ayuda">${esc(v.ayuda)}</span>` : '';
  if (v.tipo === 'num') {
    const cv = v.conv ? calValor(v, val) : null, conv = cv !== null ? `= ${nf.format(calRed(cv))} ${v.uc}` : ''; // un negativo o un texto no se convierte
    return `<label class="campo cal-v"${est}><span class="cal-t">${esc(v.t)} <span class="u">(${esc(v.u)})</span></span>${meta}<input ${NUM_ATTR} enterkeyhint="next" data-k="${v.k}" data-s="${scope}" value="${val === undefined || val === null ? '' : esc(String(val))}"${d}>${v.conv ? `<span class="cal-conv">${conv}</span>` : ''}${ayuda}</label>`;
  }
  const ops = v.tipo === 'opc' ? v.ops : ['Sí', 'No'];
  return `<div class="campo cal-v"${est}><span class="cal-t">${esc(v.t)}</span>${meta}<div class="segmento q-op cal-op" role="group" aria-label="${esc(v.t)}" data-k="${v.k}" data-s="${scope}">${ops.map(o => `<button type="button" data-v="${esc(o)}" class="${val === o ? 'activo' : ''}" aria-pressed="${val === o}"${d}>${esc(o)}</button>`).join('')}</div>${ayuda}</div>`;
}
/* Paso «Puntos» de las listas: cada punto se guarda con su ubicación, dentro del lote. Un punto guardado se puede corregir
   en cualquier lugar (sus valores), pero su ubicación no cambia. */
function calPuntosHtml(b) {
  const s = calSub(b.labor, b.sub), porPunto = s ? s.vars.filter(v => !v.unaVez) : [], bloq = calBloq(b), n = b.puntos.length, ed = Number.isInteger(b.ePt) && b.puntos[b.ePt] ? b.ePt : -1;
  const ptsRes = p => { const r = calificar({labor: b.labor, sub: b.sub, puntos: [p], unaVez: {}}); return r.tot ? `${r.ok} de ${r.tot} cumplen` : 'sin mediciones'; };
  const edita = ed >= 0 ? `<div class="f-card f-edita"><div class="f-card-t"><b>Corregir el punto ${ed + 1}</b><span>${calGpsTxt(b.puntos[ed], false)}</span></div>
        <p class="pie">Puede corregir los valores en cualquier lugar; la ubicación del punto no cambia.</p>
        <div class="f-grupo cal-act">${porPunto.map(v => calCampo(v, b.puntos[ed].v[v.k], 'q')).join('')}</div>
        <button type="button" class="btn pri ancho" id="calPtListo">${ico('check')} Listo</button></div>` : '';
  return `<div class="q-sec"><div class="q-sec-t"><h3>Puntos de muestreo</h3><span class="q-cuenta"><b>${n}</b> de ${CAL_PUNTOS}</span></div><p class="pie q-nota">10 m de surco en cada punto, repartidos en el lote.</p>
      ${n ? `<div class="cal-pts">${b.puntos.map((p, i) => `<div class="cal-pt${i === ed ? ' activo' : ''}"><b>Punto ${i + 1}</b><span>${ptsRes(p)}${p.lat ? ' · GPS' + calAccTxt(p).replace(' · ', ' ') : ' · sin ubicación'}</span><button type="button" class="cal-pt-e" data-editpt="${i}" aria-label="Corregir el punto ${i + 1}">${ico('edit')}</button><button type="button" class="cal-pt-x" data-quitar="${i}" aria-label="Quitar punto ${i + 1}">${ico('x')}</button></div>`).join('')}</div>` : ''}
      ${edita || `<div class="f-card${bloq ? ' bloq' : ''}"><div class="f-card-t"><b>Punto ${n + 1}</b><span>${calGpsTxt(null, bloq, bloq)}</span></div>
        ${bloq ? calBloqHtml(b, 'anotar este punto') : ''}
        <div class="f-grupo cal-act">${porPunto.map(v => calCampo(v, b.actual[v.k], 'p', bloq)).join('')}</div>
        <button type="button" class="btn sec ancho" id="calPtGuardar"${bloq ? ' disabled' : ''}>${ico('check')} Guardar punto ${n + 1}</button></div>`}</div>`;
}

/* ── Formulario: fichas ── */
const calPadre = b => b && b.modo === 'seg' ? calTodas().find(x => x.id === b.de) || null : null;
/* Evaluación con la que se calcula mientras se llena: el borrador, o la evaluación con el seguimiento que se está anotando. */
function calCtx(b = calB) {
  if (!b || !b.fmt) return null; if (b.modo !== 'seg') return b;
  const p = calPadre(b); return p ? Object.assign({}, p, {seg: Object.assign({}, p.seg, {[b.k]: {fecha: b.fecha, cab: b.cab, est: b.est}})}) : null;
}
const calSegDef = b => ((FICHAS[b.fmt] || {segs: []}).segs.find(s => s.k === b.k) || null);
const calSecs = b => { const F = FICHAS[b.fmt]; return !F ? [] : b.modo === 'seg' ? (calSegDef(b) || {secs: []}).secs : F.secs; };
const calSec = (b, k) => calSecs(b).find(s => s.k === k) || null;
function calCampoDef(b, s, k) {
  const cs = s === 'c' ? calSecs(b).filter(x => x.tipo === 'campos').flatMap(x => x.campos) : ((calSec(b, s.slice(2)) || {}).grupos || []).flatMap(g => g.campos);
  return cs.find(c => c.k === k) || null;
}
function calFila(b, sk, crear) { const rows = b.est[sk] || (b.est[sk] = []), i = b.cur[sk] || 0; if (crear) while (rows.length <= i) rows.push({v: {}}); return rows[i] || null; }
const nf4 = x => String(Number(Number(x).toFixed(4)));
const fOk = (c, v, P) => !c.tipo && calMalNum(v) ? false : c.par && P ? fEn(calNum(v), P[c.par[0]], P[c.par[1]]) : c.meta && calHay(v) ? v === c.meta : null;
const fU = (c, cab) => c.uf ? c.uf(cab || {}) : c.u; // unidad que depende de los datos (kg o lb de la balanza)
const okAttr = ok => ok === null ? '' : ok ? ' data-ok="1"' : ' data-ok="0"';
/* Ocupa toda la fila: los campos con ayuda o calculadora y las opciones que no caben en media fila. */
const fAncho = c => !!(c.ancho || c.ayuda || c.util || (c.tipo === 'opc' && !c.mini && (c.ops.length > 2 || c.ops.join('').length > 6)));
const fOps = (c, v, at, dis) => `<div class="segmento q-op f-op" role="group" aria-label="${esc(c.t)}" ${at}>${c.ops.map(o => `<button type="button" data-v="${esc(o)}" class="${v === o ? 'activo' : ''}" aria-pressed="${v === o}"${dis ? ' disabled' : ''}>${esc(o)}</button>`).join('')}</div>`;
function fCampoHtml(c, val, s, b, P, dis, sola) {
  const v = calHay(val) ? String(val) : '', at = `data-f="${c.k}" data-s="${s}"`, cls = `campo f-c${sola || fAncho(c) ? ' ancho' : ''}${c.mini ? ' mini' : ''}`, ok = okAttr(fOk(c, v, P)), d = dis ? ' disabled' : '';
  const viejo = !!(b.herbViejo && c.tViejo), ayT = (b.herbViejo && c.ayudaViejo) || c.ayuda;
  const u = fU(c, b.cab), lab = `<span class="f-lab">${esc(viejo ? c.tViejo : c.t)}${u ? ` <i>${esc(u)}</i>` : ''}</span>`, ay = ayT ? `<span class="ayuda">${esc(ayT)}</span>` : '';
  if (c.tipo === 'opc') return `<div class="${cls}"${ok}>${lab}${fOps(c, v, at, dis)}${ay}</div>`;
  const num = !c.tipo, tipo = c.tipo === 'hora' ? 'time' : c.tipo === 'fecha' ? 'date' : 'text', lista = c.tipo === 'lote' ? 'calLotes' : c.ops ? 'fl_' + c.k : '', auto = c.auto ? c.auto(b.cab) : null;
  const inp = `<input type="${tipo}" ${num ? 'inputmode="decimal" autocomplete="off" data-num="1"' : c.tipo === 'lote' ? 'autocapitalize="characters" autocomplete="off"' : ''} enterkeyhint="next" ${at}${lista ? ` list="${lista}"` : ''}${c.auto ? ` data-auto="1" placeholder="${auto ? esc(nf4(auto)) : ''}"` : ''}${c.tipo === 'fecha' ? ` max="${fechaLocalTxt(new Date())}"` : ''} value="${esc(v)}"${d}>`;
  return `<label class="${cls}"${ok}>${lab}${c.util ? `<span class="f-util">${inp}<button type="button" class="btn ter" data-util="${c.util}" ${at}${d}>${ico('ruler')}<span>Calcular</span></button></span>` : inp}${c.ops && c.tipo !== 'lote' ? `<datalist id="${lista}">${c.ops.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>` : ''}${ay}</label>`;
}
/* Dos campos por fila: el que quedaría solo en la suya (antes de uno ancho o al final) la ocupa entera. */
function fCamposGrid(campos, cls, pinta) {
  const solos = new Set(); let n = 0;
  if (cls !== 'c3' && cls !== 'par') campos.forEach((c, i) => { if (fAncho(c)) { n = 0; return; } n++; if (n % 2 && (!campos[i + 1] || fAncho(campos[i + 1]))) solos.add(c.k); });
  return `<div class="f-grid ${cls || ''}">${campos.map(c => pinta(c, solos.has(c.k))).join('')}</div>`;
}
/* Lista de comprobación: una fila por punto, con el nombre a la izquierda y la respuesta a la derecha. */
const fChkHtml = (c, val) => { const v = calHay(val) ? String(val) : ''; return `<div class="f-chk f-c"${okAttr(fOk(c, v, null))}><span class="f-lab">${esc(c.t)}</span>${fOps(c, v, `data-f="${c.k}" data-s="c"`)}</div>`; };
/* lk: la fila no se puede anotar (vacía y fuera del lote); fuera: el teléfono está fuera (una fila con datos sin ubicación ya no la toma). */
const calAccTxt = r => r && r.acc !== undefined && r.acc !== null && r.acc !== '' ? ` · ±${r.acc} m` : '';
const calGpsTxt = (r, lk, fuera) => r && r.lat ? `${ico('pin')} Ubicada${calAccTxt(r)}` : lk ? `${ico('lock')} Fuera del lote` : fuera ? 'Sin ubicación: se ubica dentro del lote' : calFix() ? `${ico('pin')} Se ubica al anotar` : 'Sin GPS';
/* Una fila se puede anotar o corregir fuera del lote si ya tiene datos o ya quedó ubicada (aunque se hayan borrado sus datos). */
const calFilaAbierta = r => !!r && (!!r.lat || !!r._ant || filaCon(r)); // _ant: ya estaba anotada al abrir la corrección
/* Al abrir una corrección: las estaciones ya anotadas quedan marcadas (_ant) para corregirlas fuera del lote aunque se vacíen
   un momento; la marca no se guarda en la evaluación. */
const calMarcarAnt = est => { Object.values(est || {}).forEach(rs => (rs || []).forEach(r => { if (r && filaCon(r)) r._ant = 1; })); return est; };
const calSinAnt = rs => (rs || []).map(r => { const x = Object.assign({v: {}}, r || {}); delete x._ant; return x; });
/* La ubicación de una fila solo se toma dentro del lote (o en la prueba del administrador) y nunca se cambia. */
function calUbicarFila(b, r) { if (!r || r.lat || !filaCon(r) || calBloq(b)) return; const f = calFix(); if (f) Object.assign(r, f, {t: Date.now(), ge: calGeoDe(b).est}); }
/* Qué falta para poder anotar, según lo que diga el GPS. */
const calFalta = (g, que) => g.est === 'apagado' ? `Actívelo y entre al lote para ${que}.` : g.est === 'sinfix' || g.est === 'impreciso' ? `Dentro del lote podrá ${que}.` : `Entre al lote para ${que}.`;
function calBloqHtml(b, que) {
  const g = calGeo(b.cod);
  return `<div class="q-bloq" role="status">${ico('lock')}<span><b data-bloqtxt="1">${esc(g.largo)}</b> ${calFalta(g, que)} Así queda con su ubicación.</span>${g.est === 'apagado' ? '<button type="button" class="btn sec" data-gpson="1">Activar GPS</button>' : ''}</div>`;
}
const calVarios = uno => uno === 'Estación' ? 'estaciones' : uno.toLowerCase() + 's';
const calSug = (sec, b, base) => base ? base.length : typeof sec.n === 'function' ? sec.n(b) : sec.n || 1;
const calBase = (sec, b) => sec.base ? fCrudas(calPadre(b) || {}, sec.base) : null;
/* Seguimiento: a qué distancia y rumbo está la estación de la evaluación (quedó con su GPS). */
function calDistEstTxt(r) {
  if (!r || !r.lat) return 'Esta estación no quedó con ubicación: búsquela por su número.';
  const f = calFix(); if (!f) return 'La estación tiene ubicación: con el GPS encendido verá a qué distancia está.';
  const d = haversineM(f.lng, f.lat, r.lng, r.lat);
  return d <= Math.max(5, f.acc || 0) ? `Está en la estación (GPS ±${Math.round(f.acc)} m).` : `La estación está a ${calDistTxt(d)} hacia el ${CARDINAL[Math.round(rumboEntre(f, r) / 45) % 8]}.`;
}
function calDistEst() {
  const b = calB; if (!b || b.modo !== 'seg') return;
  document.querySelectorAll('#tabCalidad [data-dist]').forEach(q => { const sec = calSec(b, q.dataset.dist), base = sec ? calBase(sec, b) : null, t = base ? calDistEstTxt(base[b.cur[sec.k] || 0]) : ''; if (q.textContent !== t) q.textContent = t; });
}
/* Ventana del seguimiento según el instructivo, y cuántos días van desde la evaluación. */
function calSegVentana(pa, k, fecha) {
  const x = pa ? fichaSegs(pa).find(y => y.s.k === k) : null, a = parseISO(pa ? pa.fecha : ''), f = parseISO(fecha || ''); if (!x || !a || !f) return null;
  return {dias: Math.round((f - a) / 864e5), desde: x.desde, hasta: x.hasta, toca: x.toca, fuera: fecha < x.desde || fecha > x.hasta};
}
const calVentanaTxt = (b, pa) => { const v = calSegVentana(pa, b.k, b.fecha || fechaLocalTxt(new Date())); return v ? `Toca el ${fechaCorta(v.toca)} · se anota del ${fechaCortaDM(v.desde)} al ${fechaCortaDM(v.hasta)}` : ''; };
/* Cuántas estaciones se muestran: las sugeridas, las que ya tienen datos y la que está abierta. */
function calTot(sec, b, base) {
  const max = base ? base.length : sec.max || 40;
  return base ? base.length : Math.min(max, Math.max(calSug(sec, b, base), (b.est[sec.k] || []).length, Math.min(b.cur[sec.k] || 0, max - 1) + 1));
}
/* Manual de uso (HTML con imágenes y su PDF): se abre en el navegador, fuera de la app. Al abrirlo con señal queda guardado
   para leerlo sin internet (service-worker.js, caché casur-manual-v1). */
const CAL_MANUAL = `<a class="btn ter ancho" id="calManual" href="./docs/manual/calidad.html" target="_blank" rel="noopener">${ico('file')} Manual de uso</a>`;
/* Herbicida: lista de productos aplicados (nombre libre con sugerencias, dosis y unidad). */
/* Sugerencias: la lista de productos de CASUR y los nombres que ya se escribieron en este teléfono (no los de las casillas
   fijas de las fichas anteriores, que repetían los mismos productos con nombres incompletos). */
const herbCatalogo = () => [...new Set(HERB_PRODUCTOS.concat(calTodas().filter(e => e.fmt === 'herbicida' && Array.isArray((e.cab || {}).prods))
  .flatMap(e => e.cab.prods.filter(p => p && p.u !== '/ha').map(p => String(p.n || '').trim())).filter(n => n && n.length <= 60)))];
const herbFilas = b => Array.isArray(b.cab.prods) && b.cab.prods.length ? b.cab.prods : [{n: '', d: '', u: ''}];
function fProdsHtml(sec, b) {
  const rows = herbFilas(b);
  const unid = (p, i) => { const u = p.u || herbUnidad(p.n), us = HERB_UNID.includes(u) ? HERB_UNID : HERB_UNID.concat([u]);
    return `<select data-prod="${i}" data-pk="u" aria-label="Unidad del producto ${i + 1}">${us.map(x => `<option value="${esc(x)}"${x === u ? ' selected' : ''}>${esc(x === '/ha' ? 'por ha' : x)}</option>`).join('')}</select>`; };
  return `<div class="q-sec"><div class="q-sec-t"><h3>${esc(sec.t)}</h3></div>
    <p class="pie q-nota">Anote cada producto que se aplicó con su dosis y su unidad. Al escribir el nombre aparecen sugerencias; puede escribir cualquier otro, cambiarlo, quitarlo o agregar más productos.</p>
    <div class="f-prods">${rows.map((p, i) => { const mal = calMalNum(p.d);
      return `<div class="f-prod"><label class="campo f-c f-prod-n"><span class="f-lab">Producto ${i + 1}</span><input type="text" list="herbProdsL" autocomplete="off" enterkeyhint="next" data-prod="${i}" data-pk="n" value="${esc(p.n || '')}" placeholder="Nombre del producto"></label>
        <label class="campo f-c f-prod-d"${mal ? ' data-ok="0"' : ''}><span class="f-lab">Dosis</span><input ${NUM_ATTR} enterkeyhint="next" data-prod="${i}" data-pk="d" value="${esc(p.d === undefined || p.d === null ? '' : String(p.d))}"></label>
        <label class="campo f-c f-prod-u"><span class="f-lab">Unidad</span>${unid(p, i)}</label>
        <button type="button" class="btn ter f-prod-x" data-prodx="${i}" aria-label="Quitar el producto ${i + 1}">${ico('trash')}</button></div>`; }).join('')}</div>
    <button type="button" class="btn sec f-prod-mas" data-prodadd="1">${ico('plus')} Agregar producto</button>
    <datalist id="herbProdsL">${herbCatalogo().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>`;
}
/* Las dosis en casillas fijas (fichas anteriores) pasan a la lista al corregir la ficha. */
function herbProdsAlBorrador(b) {
  if (!b || b.fmt !== 'herbicida' || b.modo === 'seg' || !b.cab) return b;
  const c = b.cab, ant = H_DOSIS.filter(([k]) => calHay(c[k])), otros = calHay(c.dOtros) && String(c.dOtros).trim();
  if (!ant.length && !otros) return b;
  const xs = ant.map(([k, t]) => ({n: t, d: String(c[k]).trim(), u: '/ha'})).concat(otros ? [{n: String(c.dOtros).trim(), d: '', u: '/ha'}] : []);
  H_DOSIS.forEach(([k]) => delete c[k]); delete c.dOtros;
  c.prods = xs.concat(Array.isArray(c.prods) ? c.prods : []);
  return b;
}
function fSecHtml(sec, b, P) {
  const nota = sec.nota ? `<p class="pie q-nota">${esc(sec.nota)}</p>` : '';
  if (sec.prods) return fProdsHtml(sec, b);
  if (sec.tipo === 'campos') return `<div class="q-sec"><div class="q-sec-t"><h3>${esc(sec.t)}</h3>${sec.todo ? `<button type="button" class="btn ter f-todo" data-todo="${sec.k}">${ico('check')} Todo «${esc(sec.todo)}»</button>` : ''}</div>${nota}
    ${sec.todo ? `<div class="f-chks">${sec.campos.map(c => fChkHtml(c, b.cab[c.k])).join('')}</div>` : fCamposGrid(sec.campos, sec.cls, (c, sola) => fCampoHtml(c, b.cab[c.k], 'c', b, P, false, sola))}</div>`;
  if (sec.medir && typeof plFijar === 'function') plFijar(b); // el plan de muestreo al día con el área y el largo de «Datos»
  const rows = b.est[sec.k] || (b.est[sec.k] = []), base = calBase(sec, b), con = rows.filter(filaCon).length, sug = calSug(sec, b, base), max = base ? base.length : sec.max || 40, uno = sec.uno.toLowerCase(), bloq = calBloq(b);
  if (base && !base.length) return `<div class="q-sec"><div class="q-sec-t"><h3>${esc(sec.t)}</h3></div><p class="vacio">La evaluación no tiene ${calVarios(sec.uno)} con datos.</p></div>`;
  const tit = sec.medir ? `Muestras de ${nf.format(despLargo(null, b.cab))} m` : sec.t;
  const equipo = sec.modo === 'rapido' && typeof qcTarjetaHtml === 'function' ? qcTarjetaHtml(b, sec) + qcTardeNotaHtml(b) : ''; // en equipo, o lo que llegó tarde (corrección)
  const cab = `<div class="q-sec-t"><h3>${esc(tit)}</h3><span class="q-cuenta"><b data-con="${sec.k}">${con}</b> de ${sug}</span></div>${nota}${sec.medir && typeof plHtml === 'function' ? plHtml(b) : ''}${equipo}`;
  if (sec.modo === 'rapido') { const m = sec.medir && typeof medDe === 'function' ? medDe(b, sec.k) : null, llego = !!m && m.est === 'llego';
    // La muestra que se corrige se busca por su identificador (en equipo llegan muestras de otros y los números cambian).
    const c = sec.grupos[0].campos[0], no = rows.length >= max || (bloq && !llego), ei = m ? -1 : calRapIdx(b, sec.k), er = ei >= 0 ? rows[ei] : null, ed = er && !calRem(b, er) ? ei : -1;
    const pend = ((b.rapPend || {})[sec.k]) || '', lgBase = sec.medir ? despLargo(null, b.cab) : 0, nn = ed >= 0 ? calRapN(b, rows[ed], ed) : '', sig = calRapSig(b, rows);
    // Midiendo con GPS: el medidor ocupa el lugar de la casilla (llegó: queda la casilla de los vacíos, con el aviso de llegada).
    if (m && !llego) return `<div class="q-sec">${cab}${medHtml(b, sec, m)}</div>`;
    // Corregir una muestra: su valor se cambia en cualquier lugar; la ubicación no cambia. La de otro teléfono solo se ve (o se excluye).
    const caja = calRem(b, er) && typeof qcRemotaHtml === 'function' ? qcRemotaHtml(b, sec, er, ei) : ed >= 0 ? `<div class="f-rap f-edita"><label class="campo f-c"><span class="f-lab">Corregir la ${esc(sec.uno.toLowerCase())} ${esc(nn)} <i>(${esc(c.u)})</i></span><input ${NUM_ATTR} enterkeyhint="done" data-rapedit="${sec.k}" value="${esc(String(b.eRap.v !== undefined ? b.eRap.v : rows[ed].v[c.k] ?? ''))}"></label><button type="button" class="btn pri" data-rapsave="${sec.k}">${ico('check')} Guardar</button></div>
        ${sec.medir ? `<label class="campo f-c f-raplargo"><span class="f-lab">Largo de la ${esc(sec.uno.toLowerCase())} ${esc(nn)} <i>m</i></span><input ${NUM_ATTR} enterkeyhint="done" data-raplargo="${sec.k}" value="${esc(String(b.eRap.l !== undefined ? b.eRap.l : despLargo(rows[ed], b.cab)))}"><span class="ayuda">${rows[ed].med ? `Medida con GPS: ${esc(nf.format(rows[ed].med.d))} m en línea recta.` : 'Cámbielo solo si la muestra no midió lo de «Datos» (por ejemplo, un surco corto).'}</span></label>` : ''}
        <div class="acciones f-rap-acc"><button type="button" class="btn ter" data-rapx="${ed}" data-sec="${sec.k}">${ico('trash')} Quitar la ${esc(sec.uno.toLowerCase())} ${esc(nn)}</button><button type="button" class="enlace" data-rapcancel="1">Cancelar</button></div>`
      : `${llego ? medLlegoHtml(b, sec, m) : `${bloq ? calBloqHtml(b, 'agregar muestras') : ''}${sec.medir && !no ? medBotonHtml(b, sec, sig) : ''}`}<div class="f-rap"><label class="campo f-c"><span class="f-lab">${esc(c.t)} ${esc(sig)} <i>${esc(c.u)}</i></span><input ${NUM_ATTR} enterkeyhint="done" data-rap="${sec.k}" value="${esc(pend)}" ${no ? 'disabled' : ''}></label><button type="button" class="btn sec" data-rapadd="${sec.k}" ${no ? 'disabled' : ''}>${ico('plus')} Agregar</button></div>
        ${pend && bloq && !llego ? `<p class="nota est-medio">${ico('alert')} La ${esc(sec.uno.toLowerCase())} ${esc(sig)} (${esc(pend)} ${esc(c.u)}) quedó anotada sin agregar: se agrega dentro del lote, con su ubicación.</p>` : ''}`;
    return `<div class="q-sec">${cab}${caja}
      ${rows.length ? `<div class="f-raps">${rows.map((r, i) => { const lg = sec.medir ? despLargo(r, b.cab) : 0, otro = sec.medir && lg !== lgBase, n = calRapN(b, r, i);
        return `<button type="button" data-rapsel="${i}" data-sid="${esc(r.sid || '')}" data-sec="${sec.k}" class="${i === ei ? 'activo' : ''}${r.med ? ' gps' : ''}${calRem(b, r) ? ' rem' : ''}${b.tard && (b.tard.sids || []).includes(r.sid) ? ' tarde' : ''}" aria-label="${esc(sec.uno)} ${esc(n)}${calRem(b, r) ? `, de ${esc(r.por || 'otro teléfono')}` : ''}: ${esc(String(r.v[c.k]))} ${esc(c.u)}${otro ? ` en ${esc(nf.format(lg))} m` : ''}${r.med ? ', medida con GPS' : ''}. Tocar para ${calRem(b, r) ? 'verla' : 'corregir o quitar'}"><small>${esc(n)}${otro ? ` · ${esc(nf.format(lg))} m` : ''}</small><b>${esc(nf.format(calNum(r.v[c.k]) || 0))}</b></button>`; }).join('')}</div><p class="pie">${rows.some(r => r.med) ? '<i class="gps-pt"></i> = medida con GPS. ' : ''}${rows.some(r => calRem(b, r)) ? 'Con borde = de otro teléfono. ' : ''}Toque una muestra para corregirla o quitarla.</p>` : ''}</div>`; }
  const cur = Math.min(b.cur[sec.k] || 0, max - 1), tot = calTot(sec, b, base), r = rows[cur] || {v: {}}, lk = bloq && !calFilaAbierta(r);
  return `<div class="q-sec">${cab}<div class="f-chips" role="group" aria-label="${esc(sec.t)}">${Array.from({length: tot}, (_, i) => `<button type="button" data-ir="${i}" data-sec="${sec.k}" class="${i === cur ? 'activo' : ''}${filaCon(rows[i]) ? ' con' : ''}" aria-pressed="${i === cur}" aria-label="${esc(sec.uno)} ${i + 1}${filaCon(rows[i]) ? ', con datos' : ''}">${i + 1}</button>`).join('')}${!base && tot < max ? `<button type="button" class="mas" data-ir="${tot}" data-sec="${sec.k}" aria-label="Agregar ${uno}">${ico('plus')}</button>` : ''}</div>
    <div class="f-card${lk ? ' bloq' : ''}" data-sec="${sec.k}"><div class="f-card-t"><b>${esc(sec.uno)} ${cur + 1}</b><span data-gps="${sec.k}">${calGpsTxt(r, lk, bloq)}</span></div>
      ${lk ? calBloqHtml(b, `anotar esta ${uno}`) : ''}
      ${base && sec.ref ? `<p class="f-ref">${esc(sec.ref(base[cur]))}</p>` : ''}${base ? `<p class="f-ref f-dist" data-dist="${sec.k}">${calDistEstTxt(base[cur])}</p>` : ''}
      ${sec.grupos.map(g => `<div class="f-grupo">${g.t ? `<b>${esc(g.t)}</b>` : ''}${fCamposGrid(g.campos, g.cls, (c, sola) => fCampoHtml(c, r.v[c.k], 'e:' + sec.k, b, P, lk, sola))}</div>`).join('')}
      <p class="f-deriv" data-deriv="${sec.k}"></p>
      ${filaCon(r) ? `<button type="button" class="enlace f-limpiar" data-limpiar="${sec.k}">Borrar los datos de esta ${uno}</button>` : ''}</div></div>`;
}
/* Cada resultado frente a su parámetro: Cumple / No cumple. Las mediciones sueltas («8 de 10 estaciones») quedan como detalle. */
function fIndsHtml(ind) {
  const xs = ind.filter(x => x.val !== null);
  return xs.length ? `<div class="cal-vars">${xs.map(x => { const st = indEstado(x), med = st && x.n > 1 && !x.txt ? ` · ${x.ok} de ${x.n} ${x.de || 'mediciones'} dentro` : '';
    return `<div class="${st === 'Cumple' ? 'ok' : st ? 'no' : ''}"><span>${esc(x.t)}<small>${x.meta ? 'Parámetro: ' + esc(x.meta) : 'Informativo, sin parámetro'}${x.det ? ' · ' + esc(x.det) : ''}${med}</small></span><b>${esc(indVal(x))}<small>${st ? st.toLowerCase() : ''}</small></b></div>`; }).join('')}</div>` : '';
}
/* Texto del resultado: en las fichas cuenta parámetros; en las listas, mediciones. */
const calResTxt = (R, ficha) => `${R.ok} de ${R.tot} ${ficha ? `parámetro${R.tot === 1 ? '' : 's'} cumple${R.ok === 1 ? '' : 'n'}` : 'mediciones dentro de la meta'}`;
const calParSinHtml = e => e && e.fmt && e.parSin !== false ? `<p class="nota est-medio">${ico('alert')} Calificada con los valores de partida de la app, <b>sin confirmar</b> por la gerencia agrícola: el resultado puede cambiar cuando el administrador los confirme.</p>` : '';
function fertSalidasHtml(e) {
  const P = fichaPar(e), xs = fertSalidas(e).filter(s => s.real !== null), u = (e.cab || {}).unidad || 'kg'; if (!xs.length) return '';
  const f = x => x === null ? '—' : nf.format(calRed(x));
  return `<h4>Eficiencia en salidas</h4><div class="tabla-cal"><table><thead><tr><th>Salida</th><th>Dosis teórica<small>${u}</small></th><th>Real<small>${u}</small></th><th>Variación<small>${u}</small></th><th>Variación<small>%</small></th><th>Conclusión</th></tr></thead><tbody>${xs.map(s => `<tr><th>${esc(s.nom)}</th><td>${f(s.teo)}</td><td>${f(s.real)}</td><td>${f(s.dif)}</td><td class="${s.pct === null || P.salidaTol == null ? '' : Math.abs(s.pct) <= P.salidaTol ? 'ok' : 'no'}">${f(s.pct)}</td><td>${esc(fertConclusion(s.pct, P.salidaTol))}</td></tr>`).join('')}</tbody></table></div>`;
}
/* ── Formulario por pasos ──
   Datos → una pantalla por sección de la ficha (estaciones, listas de comprobación…) → Cierre.
   Arriba, el lote, la labor y el estado del GPS; abajo, un solo botón que lleva a lo que sigue. */
function calPasos(b) {
  const F = FICHAS[b.fmt], ps = [{k: 'datos', t: 'Datos', tipo: 'datos', secs: []}];
  if (F) calSecs(b).forEach(s => { if (s.tipo === 'campos' && (s.k === 'cab' || s.junto)) ps[0].secs.push(s); else ps.push({k: s.k, t: s.c || s.t, tipo: s.tipo === 'est' ? 'est' : 'campos', secs: [s]}); });
  else { const s = calSub(b.labor, b.sub); if (s && s.vars.some(v => !v.unaVez)) ps.push({k: 'pts', t: 'Puntos', tipo: 'pts', secs: []}); }
  ps.push({k: 'cierre', t: b.comp && b.comp.rol === 'ayuda' ? 'Entregar' : 'Cierre', tipo: 'cierre', secs: []});
  return ps;
}
/* Avance de un paso: cuántas estaciones lleva y si ya está completo. */
function calPasoInfo(b, p) {
  const llenos = s => s.prods ? herbProds(b.cab).some(x => x.n && calNum(x.d) !== null) : s.alguno ? s.campos.some(c => calHay(b.cab[c.k])) : s.campos.filter(c => !c.auto && c.tipo !== 'txt').every(c => calHay(b.cab[c.k]));
  if (p.tipo === 'est') { const s = p.secs[0], base = calBase(s, b), con = (b.est[s.k] || []).filter(filaCon).length, sug = calSug(s, b, base); return {n: `${con}/${sug}`, ok: sug > 0 && con >= sug}; }
  if (p.tipo === 'pts') return {n: `${b.puntos.length}/${CAL_PUNTOS}`, ok: b.puntos.length >= CAL_PUNTOS};
  if (p.tipo === 'campos') return {n: '', ok: llenos(p.secs[0])};
  if (p.tipo === 'datos') return {n: '', ok: !!b.fecha && !!String(b.evaluador || '').trim() && (b.modo === 'seg' || (b.comp && b.comp.rol === 'ayuda') || !!(b.contratista || '').trim()) && p.secs.every(llenos)};
  return {n: '', ok: false};
}
function calDatosHtml(b, p, P) {
  if (b.comp && b.comp.rol === 'ayuda' && typeof qcDatosAyudaHtml === 'function') return qcDatosAyudaHtml(b, p); // en equipo: los datos son del responsable
  const F = FICHAS[b.fmt], seg = b.modo === 'seg', pa = seg ? calPadre(b) : null, s = F ? null : calSub(b.labor, b.sub), unaVez = s ? s.vars.filter(v => v.unaVez) : [];
  const contrs = [...new Set(calTodas().map(e => e.contratista).filter(Boolean))].sort((a, c) => a.localeCompare(c, 'es'));
  const metodo = seg ? (calSegDef(b) || {}).nota || 'Vuelva a las mismas estaciones de la evaluación y anote lo que encuentra en cada una.' : F ? F.metodo : `${CAL_PUNTOS} puntos de muestreo de 10 m de surco, repartidos en el lote.`;
  return `<p class="nota est-info f-metodo">${ico('file')} <span>${esc(metodo)}</span></p>
    ${seg ? `<div class="f-enc"><b>${esc(calNom(pa))} del ${esc(fechaCorta(pa.fecha))}</b>${pa.contratista ? `<span>${esc(pa.contratista)}</span>` : ''}${calVentanaTxt(b, pa) ? `<span>${esc(calVentanaTxt(b, pa))}</span>` : ''}</div>` : ''}
    <div class="q-sec"><div class="q-sec-t"><h3>${seg ? 'Datos del seguimiento' : 'Datos generales'}</h3>${F ? `<span class="q-cuenta">Formato ${esc(F.cod)}</span>` : ''}</div><div class="f-grid gen">
      <label class="campo f-c"><span class="f-lab">Fecha</span><input type="date" id="calFecha" value="${esc(b.fecha)}"${pa ? ` min="${esc(pa.fecha)}"` : ''} max="${fechaLocalTxt(new Date())}"></label>
      <label class="campo f-c"><span class="f-lab">${F ? 'Fiscal de calidad' : 'Evaluador'}</span><input id="calEval" value="${esc(b.evaluador || '')}" placeholder="${F ? 'Nombre Fiscal Calidad' : 'Nombre del evaluador'}" autocomplete="off" enterkeyhint="next"></label>
      ${seg ? '' : `<label class="campo f-c ancho"><span class="f-lab">${F ? esc(F.resp) : 'Contratista, frente o cuadrilla'}</span><input id="calContr" list="calContrs" value="${esc(b.contratista)}" placeholder="Quién hizo la labor" enterkeyhint="next"></label>
      <datalist id="calContrs">${contrs.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>`}</div></div>
    ${p.secs.map(x => fSecHtml(x, b, P)).join('')}
    ${F ? '<p class="f-deriv f-avisos" data-avisos="1"></p>' : ''}
    ${unaVez.length ? `<div class="q-sec"><div class="q-sec-t"><h3>Datos de toda la evaluación</h3></div>${unaVez.map(v => calCampo(v, b.unaVez[v.k], 'u')).join('')}</div>` : ''}`;
}
function calCierreHtml(b) {
  if (b.comp && b.comp.rol === 'ayuda' && typeof qcCierreAyudaHtml === 'function') return qcCierreAyudaHtml(b);
  const seg = b.modo === 'seg', ya = seg && !!((calPadre(b) || {}).seg || {})[b.k];
  return `<div class="q-sec"><div class="q-sec-t"><h3>Resultado</h3></div><div id="calRes" class="cal-resbox"></div></div>
    <div class="q-sec"><div class="q-sec-t"><h3>Cierre</h3></div>
      <label class="campo">Observaciones<textarea id="calObs" rows="3" placeholder="Qué se observó…">${esc(b.obs)}</textarea></label>
      <label class="campo">Resultados informados a<input id="calInf" value="${esc(b.informado || '')}" placeholder="Nombre de quien recibió el resultado"><span class="ayuda">Reemplaza la firma del formato: a quién se le dieron a conocer los resultados.</span></label>
      ${seg ? '' : `<div class="fotos">${[0, 1].map(i => `<label class="foto${b.fotos[i] ? ' con' : ''}"><input type="file" accept="image/*" capture="environment" data-foto="${i}"><span>${ico('camera')} ${b.fotos[i] ? 'Foto ' + (i + 1) + ' ✓' : 'Foto ' + (i + 1)}</span></label>`).join('')}</div>`}</div>
    ${b.modo === 'edita' ? '<p class="pie">Al guardar la corrección queda anotado en la evaluación quién la corrigió, cuándo, dónde y qué cambió; la versión anterior queda 30 días en la papelera de Calidad.</p>' : ''}
    <button type="button" class="enlace q-desc" id="calDesc">${seg ? (ya ? 'Descartar los cambios del seguimiento' : 'Descartar el seguimiento') : b.modo === 'edita' ? 'Descartar la corrección' : 'Descartar la evaluación'}</button>
    ${ya ? '<button type="button" class="enlace q-desc" id="calSegQuitar">Quitar este seguimiento de la evaluación</button>' : ''}`;
}
function pintarFormCal() {
  const b = calB, el = $('tabCalidad'), F = FICHAS[b.fmt], seg = b.modo === 'seg', sc = el.scrollTop, l = LOTES[codKey(b.cod)];
  if (seg && !calPadre(b)) { // su evaluación se eliminó: lo anotado queda en la papelera, junto a ella
    const con = calBorConDatos(b), x = con ? calAPapelera('bor', b, {cod: b.cod, txt: calBorTit(b)}) : null;
    const ev = calPapel().some(y => y.tipo === 'eval' && y.obj && y.obj.id === b.de) ? ' (está en la papelera de Calidad)' : '';
    calVista = 'lista';
    if (con && !x) { // sin espacio en la papelera: no se borra, sigue en curso hasta que se libere espacio o se descarte
      calCerrarBor(); toast(`La evaluación de este seguimiento ya no está en el historial${ev} y no hay espacio en la papelera para lo anotado: libere espacio y vuelva a abrirlo, o descártelo.`, {tipo: 'mal'}); return pintarListaCal(); }
    calB = null; calGuardarBor(); toast(`La evaluación de este seguimiento ya no está en el historial${ev}${x ? ': lo anotado quedó en la papelera de Calidad' : ''}.`, {tipo: 'mal'}); return pintarListaCal(); }
  const ps = calPasos(b), i = b.paso = Math.max(0, Math.min(ps.length - 1, b.paso || 0)), p = ps[i], P = F ? fichaPar(calCtx(b) || b) : null, bloq = calBloq(b);
  const est = p.tipo === 'est' && p.secs[0].modo !== 'rapido' ? p.secs[0] : null, cur = est ? b.cur[est.k] || 0 : 0, tot = est ? calTot(est, b, calBase(est, b)) : 0;
  const sig = est && cur + 1 < tot ? `${est.uno} ${cur + 2}` : i + 1 < ps.length ? ps[i + 1].t : '';
  const cuerpo = p.tipo === 'datos' ? calDatosHtml(b, p, P) : p.tipo === 'pts' ? calPuntosHtml(b) : p.tipo === 'cierre' ? calCierreHtml(b) : fSecHtml(p.secs[0], b, P);
  el.innerHTML = `<div class="q-form" data-paso="${p.k}" data-bloq="${bloq ? 1 : 0}">
    <header class="q-cab"><div class="q-top"><button type="button" class="q-atras" id="calAtras" aria-label="Volver a Calidad. La evaluación queda en curso">${ico('chevLeft')}</button>
      <div class="q-tit"><b>${esc(seg ? calSegDef(b).t : calNom(b))}</b><span>Lote ${esc(b.cod)}${l ? ' · ' + esc(l.hac) : ''}${b.modo === 'edita' ? ' · corrección' : ''}</span></div>${calPildora(calGeoDe(b), '*')}</div>
      <nav class="q-pasos" aria-label="Pasos de la evaluación">${ps.map((x, n) => { const inf = calPasoInfo(b, x); return `<button type="button" data-paso="${n}" class="${n === i ? 'activo' : ''}${inf.ok ? ' ok' : ''}"${n === i ? ' aria-current="step"' : ''}><i>${inf.ok ? ico('check') : n + 1}</i><span>${esc(x.t)}</span>${inf.n ? `<small data-pn="${x.k}">${inf.n}</small>` : ''}</button>`; }).join('')}</nav></header>
    <div class="q-cuerpo"><p class="nota est-mal q-memoria"${_calBorErr ? '' : ' hidden'}>${ico('alert')} <span><b>El teléfono no tiene espacio para guardar esta evaluación.</b> Lo anotado queda en la copia de seguridad, pero libere espacio antes de seguir: vacíe la papelera de Calidad o borre registros viejos de la Bitácora (exporte antes lo que necesite).</span></p><datalist id="calLotes">${p.secs.some(x => (x.campos || []).some(c => c.tipo === 'lote')) ? Object.values(LOTES).filter(x => x.nPoly).map(x => `<option value="${esc(x.cod)}">${esc(x.hac)}</option>`).join('') : ''}</datalist>${cuerpo}</div>
    <footer class="q-pie">${i > 0 || cur > 0 ? `<button type="button" class="btn ter q-ant" data-nav="-1" aria-label="Anterior">${ico('chevLeft')}</button>` : ''}
      <button type="button" class="q-pill" id="calPill" aria-label="Ver el resultado"></button>
      ${p.tipo === 'cierre' ? `<button type="button" class="btn pri" id="calFin">${ico('check')} ${seg ? 'Guardar seguimiento' : b.comp && b.comp.rol === 'ayuda' ? 'Entregar mis muestras' : 'Terminar y guardar'}</button>` : `<button type="button" class="btn pri q-sig" data-nav="1"><span>${esc(sig)}</span>${ico('chevRight')}</button>`}</footer></div>`;
  el.scrollTop = sc; pintarResCal();
  const nav = el.querySelector('.q-pasos'), act = nav && nav.querySelector('.activo'); if (act) nav.scrollLeft = act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2;
}
/* Resultado en vivo, avance de los pasos y cálculos de la estación abierta; no toca los campos (el teclado no se cierra). */
function pintarResCal() {
  const b = calB, pill = $('calPill'), box = $('calRes'); if (!b || !pill) return;
  let r;
  if (b.fmt) {
    const ctx = typeof qcCtx === 'function' ? qcCtx(b) : calCtx(b); if (!ctx) return; const R = fichaRes(ctx), P = fichaPar(ctx), ind = b.modo === 'seg' ? R.ind.filter(x => x.seg === b.k) : R.ind; r = R;
    const fuera = R.ind.some(x => indConPar(x) && !x.kpi);
    if (box) box.innerHTML = `<div class="nota est-${calCls(R.res)} cal-res">${R.tot ? `<b>${R.res}: ${nf0.format(R.pct)} % de cumplimiento</b><span>${calResTxt(R, true)}${b.modo === 'seg' ? ' (toda la evaluación)' : ''}</span>` : '<span>El resultado aparece al anotar las mediciones que tienen parámetro.</span>'}</div>${calParConf() ? '' : '<p class="pie">Parámetros: valores de partida de la app, sin confirmar por la gerencia agrícola.</p>'}${fIndsHtml(ind)}${b.fmt === 'fert' ? fertSalidasHtml(ctx) : ''}${fuera ? `<p class="nota est-medio">${ico('alert')} Hay resultados fuera de parámetro: infórmelos al responsable de la labor y anote abajo a quién.</p>` : ''}`;
    const marca = (q, tx) => { q.textContent = tx; q.classList.toggle('aviso', tx.includes('⚠')); };
    document.querySelectorAll('#tabCalidad [data-deriv]').forEach(q => { const sec = calSec(b, q.dataset.deriv), f = calFila(b, q.dataset.deriv); marca(q, sec && sec.deriv && filaCon(f) ? sec.deriv(f, ctx, b.cur[sec.k] || 0, P) : ''); });
    document.querySelectorAll('#tabCalidad [data-avisos]').forEach(q => marca(q, R.ind.filter(x => x.aviso && x.det).map(x => `⚠ ${x.t}: ${x.det}`).join(' · ')));
    document.querySelectorAll('#tabCalidad input[data-auto]').forEach(i => { const c = calCampoDef(b, 'c', i.dataset.f), a = c && c.auto ? c.auto(b.cab) : null; i.placeholder = a ? nf4(a) : ''; });
  } else {
    const pend = !calBloq(b) && Object.values(b.actual || {}).some(calHay); // con la cerca cerrada el punto sin guardar no cuenta
    r = calificar({labor: b.labor, sub: b.sub, puntos: (b.puntos || []).concat(pend ? [{v: b.actual}] : []), unaVez: b.unaVez});
    if (box) box.innerHTML = `<div class="nota est-${calCls(r.res)} cal-res">${r.tot ? `<b>${r.res}: ${nf0.format(r.pct)} % de cumplimiento</b><span>${r.ok} de ${r.tot} mediciones dentro de la meta${pend ? ' (incluye el punto sin guardar)' : ''}</span>` : '<span>El resultado aparece al anotar las mediciones.</span>'}</div>`;
  }
  pill.className = 'q-pill est-' + calCls(r.res) + (r.tot ? '' : ' vacia'); pill.innerHTML = r.tot ? `<b>${nf0.format(r.pct)} %</b><span>${r.res}</span>` : '';
  pintarPasosCal();
}
/* Al dejar un paso: la estación abierta queda con su GPS y el punto a medio llenar se guarda. */
function calSalirPaso() {
  const b = calB, p = calPasos(b)[b.paso || 0]; if (!p) return;
  if (p.tipo === 'est' && p.secs[0].modo !== 'rapido') calUbicar(b, p.secs[0].k);
  if (p.tipo === 'pts' && Object.values(b.actual || {}).some(calHay) && !calBloq(b) && guardarPuntoCal(true)) toast(`Punto ${b.puntos.length} guardado.`, {tipo: 'bien'});
}
function calIrPaso(n) { const b = calB; b.paso = Math.max(0, Math.min(calPasos(b).length - 1, n)); calGuardarBor(); pintarFormCal(); $('tabCalidad').scrollTop = 0; }
function calIrEst(sk, i) {
  const b = calB, el = $('tabCalidad'); calUbicar(b, sk); b.cur[sk] = i; calGuardarBor(); pintarFormCal();
  const c = el.querySelector(`.f-card[data-sec="${sk}"]`), h = el.querySelector('.q-cab');
  if (c) el.scrollTop = Math.max(0, c.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - (h ? h.offsetHeight : 0) - 10);
}
/* El botón de abajo: a la estación que sigue y, tras la última, al paso que sigue. */
function calMover(d) {
  const b = calB, i = b.paso || 0, p = calPasos(b)[i], est = p.tipo === 'est' && p.secs[0].modo !== 'rapido' ? p.secs[0] : null;
  if (est) { const cur = b.cur[est.k] || 0; if (d > 0 && cur + 1 < calTot(est, b, calBase(est, b))) return calIrEst(est.k, cur + 1); if (d < 0 && cur > 0) return calIrEst(est.k, cur - 1); }
  calSalirPaso(); calIrPaso(i + d);
}
/* ── Empezar, guardar y descartar ── */
function irCalidad() { if (typeof cerrarHoja === 'function') cerrarHoja(); if (document.body.dataset.tab === 'calidad') renderCalidad(); else mostrarTab('calidad'); $('tabCalidad').scrollTop = 0; }
/* ¿Puede empezar aquí? Dentro del lote, sí. Fuera, solo el administrador y como prueba: queda marcada «fuera del lote». */
async function calPermiso(cod, que) {
  const g = calGeo(cod), adm = typeof adminOk === 'function' && adminOk(); if (g.ok) return {libre: false};
  if (!adm) { toast(`${g.largo} ${calFalta(g, que)}`, {tipo: 'mal'}); return null; }
  return await preguntar('No está dentro del lote', `${g.largo} Como administrador puede ${que} desde aquí para probar: queda marcada «fuera del lote».`, 'Probar', 'Cancelar') ? {libre: true} : null;
}
/* Una evaluación nueva: siempre de un lote y de una labor, elegidos en la hoja de Calidad del lote. */
async function iniciarEvalCal(cod, tipo, sub = '', pre = null) {
  const l = LOTES[codKey(cod || '')], T = calTipoDef(tipo); if (!calidadOk() || !l || !T || calOcupado(l.cod)) return;
  if (T.f === 'riego' && l.riego && !/gravedad/i.test(l.riego) && !await preguntar(`El lote ${l.cod} figura con riego «${rotulo(l.riego)}»`, 'La ficha de riego es para riego por gravedad (aforos en surcos y calicatas). ¿Evaluarlo igual?', 'Evaluar igual', 'Cancelar')) return;
  const per = await calPermiso(l.cod, 'empezar la evaluación'); if (!per) return;
  if (!sub && T.subs) sub = T.subs[0].join('|');
  const [labor, s] = sub ? sub.split('|') : ['', ''];
  // El fiscal de calidad se escribe en cada evaluación (no se llena con el nombre del teléfono).
  const b = {id: 'cal' + Date.now().toString(36), modo: 'nueva', cod: l.cod, tipo: T.f ? '' : tipo, fmt: T.f || '', labor, sub: s, fecha: fechaLocalTxt(new Date()), contratista: '', evaluador: String(S.tecnico || '').trim(), informado: '',
    puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], creado: Date.now(), paso: 0};
  if (per.libre) b.libre = true;
  if (b.fmt === 'herbicida') b.herbViejo = false; // formato nuevo (la migración solo marca borradores sin esta clave)
  if (b.fmt) calPrellenar(b);
  if (pre) Object.assign(b.cab, pre);
  if (b.fmt === 'despob' && typeof plFijar === 'function') { b.cab.plan = '1'; plFijar(b); } // plan de muestreo con tope estadístico (calplan.js)
  calNuevoBor(b);
}
/* Valores de partida de una ficha y datos que ya trae el lote (fecha del último corte, área). */
function calPrellenar(b) {
  const l = LOTES[codKey(b.cod)]; b._def = b._def || [];
  calSecs(b).filter(s => s.tipo === 'campos').flatMap(s => s.campos).forEach(c => {
    const libre = !calHay(b.cab[c.k]) || b._def.includes(c.k), v = c.lote && l ? c.lote(l) : c.def;
    if (libre && calHay(v)) { b.cab[c.k] = typeof v === 'number' ? calRed(v) : v; if (!b._def.includes(c.k)) b._def.push(c.k); }
  });
}
function guardarPuntoCal(silencioso = false) {
  if (calBloq(calB)) { if (!silencioso) toast('El punto se guarda dentro del lote.', {tipo: 'mal'}); return false; }
  const vals = Object.fromEntries(Object.entries(calB.actual).filter(([, x]) => calHay(x)));
  if (!Object.keys(vals).length) { if (!silencioso) toast('Anote al menos una medición del punto.'); return false; }
  const f = calFix();
  calB.puntos.push(Object.assign({v: vals, t: Date.now()}, f ? Object.assign(f, {ge: calGeoDe(calB).est}) : {})); calB.actual = {}; calGuardarBor();
  return true;
}
const calResCorto = e => `${e.res || 'sin calificar'}${typeof e.pct === 'number' && e.res ? ` (${nf0.format(e.pct)} %)` : ''}`;
function calTrasGuardar(e, msg, deshacer) {
  calB = null; calGuardarBor(); calVista = 'lista'; calTabV = 'eval'; renderCalidad(); $('tabCalidad').scrollTop = 0;
  calRepintarCapa();
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
  toast(msg || `Evaluación guardada · lote ${e.cod}: ${calResCorto(e)}.`, Object.assign({tipo: e.res === 'Malo' ? 'mal' : 'bien'}, deshacer ? {accion: 'Deshacer', alAccion: deshacer} : {}));
}

/* ── Registro de correcciones ──
   Al guardar una corrección (de la evaluación o de un seguimiento) queda anotado quién la hizo (el técnico del teléfono),
   cuándo, dónde estaba (dentro, en el borde o fuera del lote) y cada dato que cambió (antes → después).
   La versión anterior queda en la papelera de Calidad por 30 días. Las coordenadas de las estaciones nunca cambian. */
const calTxtV = x => x === undefined || x === null ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x).trim();
function calEtiquetas(secs) { // clave del dato → nombre que se ve en la ficha
  const m = {};
  (secs || []).forEach(s => { if (s.tipo === 'campos') (s.campos || []).forEach(c => { m['c:' + c.k] = {t: c.t, c}; });
    else (s.grupos || []).forEach(g => g.campos.forEach(c => { m[s.k + ':' + c.k] = {t: (g.pre ? g.pre + ' · ' : '') + c.t, c, sec: s}; })); });
  return m;
}
/* Empareja las filas de antes y de ahora (muestras o puntos) para comparar cada una con la suya: quitar una no cambia las demás.
   Se emparejan por la hora en que se tomaron (t, no cambia al corregir); las filas sin hora (versiones viejas) o con una hora
   repetida (no identifica a ninguna) se emparejan por valores iguales y, entre ellas, por orden.
   Devuelve [[i, j], …]: i en antes, j en ahora; null si no tiene pareja. */
function calEmparejar(xa, xn, val) {
  const pares = [], porT = new Map(), usadas = new Set(), sa = [], sn = [];
  const cuenta = xs => xs.reduce((m, r) => (r && r.t ? m.set(r.t, (m.get(r.t) || 0) + 1) : m), new Map()), ca = cuenta(xa), cn = cuenta(xn);
  const unica = r => !!(r && r.t) && (ca.get(r.t) || 0) <= 1 && (cn.get(r.t) || 0) <= 1;
  xn.forEach((r, j) => { if (unica(r)) porT.set(r.t, j); });
  xa.forEach((r, i) => { if (!unica(r)) return void sa.push(i); const j = porT.get(r.t);
    if (j !== undefined) { usadas.add(j); pares.push([i, j]); } else pares.push([i, null]); });
  xn.forEach((r, j) => { if (!usadas.has(j)) { if (unica(r)) pares.push([null, j]); else sn.push(j); } });
  // Sin hora: subsecuencia común más larga por valor; entre las iguales, las que cambiaron se emparejan por orden.
  const A = sa.map(i => val(xa[i])), B = sn.map(j => val(xn[j])), L = A.map(() => new Array(B.length + 1).fill(0)).concat([new Array(B.length + 1).fill(0)]);
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, ga = [], gb = [];
  const vaciar = () => { for (let k = 0; k < Math.max(ga.length, gb.length); k++) pares.push([k < ga.length ? sa[ga[k]] : null, k < gb.length ? sn[gb[k]] : null]); ga = []; gb = []; };
  while (i < A.length || j < B.length) {
    if (i < A.length && j < B.length && A[i] === B[j]) { vaciar(); pares.push([sa[i], sn[j]]); i++; j++; }
    else if (j >= B.length || (i < A.length && L[i + 1][j] >= L[i][j + 1])) ga.push(i++);
    else gb.push(j++);
  }
  vaciar();
  // En el orden de ahora; cada quitada, justo después de la que la precedía (la que sigue y estaba antes de ella).
  const sigue = pares.filter(([a, b]) => a !== null && b !== null), pos = ([a, b]) => b !== null ? b : sigue.reduce((m, [p, q]) => p < a ? Math.max(m, q) : m, -1) + 0.5;
  return pares.sort((x, y) => pos(x) - pos(y) || (x[0] === null ? 0 : x[0]) - (y[0] === null ? 0 : y[0]));
}
/* «Muestra 3», o «Muestra 3 (ahora 2)» si al quitar otra cambió su número. */
const calNumero = (uno, i, j) => i === null ? `${uno} ${j + 1}` : j === null || i === j ? `${uno} ${i + 1}` : `${uno} ${i + 1} (ahora ${j + 1})`;
/* Diferencias entre dos versiones: [{q: 'Estación 3 · Yemas', de: '150', a: '120'}]. secs: secciones de la ficha o del seguimiento. */
function calDiferencias(a, n, secs, labor) {
  const out = [], lab = calEtiquetas(secs), dif = (q, x, y) => { const s1 = calTxtV(x), s2 = calTxtV(y); if (s1 !== s2) out.push({q, de: s1 || '(vacío)', a: s2 || '(vacío)'}); };
  dif('Fecha', a.fecha, n.fecha); dif(labor ? 'Evaluador' : 'Fiscal de calidad', a.evaluador, n.evaluador);
  if ('contratista' in n) dif('Responsable de la labor', a.contratista, n.contratista);
  dif('Resultados informados a', a.informado, n.informado); dif('Observaciones', a.obs, n.obs);
  const ca = a.cab || {}, cn = n.cab || {};
  [...new Set(Object.keys(ca).concat(Object.keys(cn)))].forEach(k => {
    if (k === 'prods') { const t = c => herbProds(c).map(p => `${p.n || 'sin nombre'} ${herbDosisTxt(p)}`).join('; '); return dif('Productos y dosis', t(ca), t(cn)); }
    if (k.startsWith('_') || H_DOSIS.some(([x]) => x === k) || k === 'dOtros') return;
    dif((lab['c:' + k] || {t: k}).t, ca[k], cn[k]);
  });
  const ea = a.est || {}, en = n.est || {};
  [...new Set(Object.keys(ea).concat(Object.keys(en)))].forEach(sk => {
    const ra = ea[sk] || [], rn = en[sk] || [], sec = (secs || []).find(s => s.k === sk), uno = sec ? sec.uno : 'Fila';
    if (sec && sec.modo === 'rapido') { // muestras rápidas: cada una se empareja con la suya, aunque se haya quitado otra
      const c = sec.grupos[0].campos[0], fa = ra.filter(filaCon), fn = rn.filter(filaCon), val = r => calTxtV(r.v[c.k]);
      if (fa.length !== fn.length) dif(`Cantidad de ${calVarios(uno)}`, String(fa.length), String(fn.length));
      calEmparejar(fa, fn, val).forEach(([i, j]) => { dif(`${calNumero(uno, i, j)} · ${c.t}`, i === null ? '(no estaba)' : val(fa[i]), j === null ? '(se quitó)' : val(fn[j]));
        if (sec.medir && i !== null && j !== null) dif(`${calNumero(uno, i, j)} · Largo (m)`, String(despLargo(fa[i], a.cab)), String(despLargo(fn[j], n.cab))); });
      return;
    }
    for (let i = 0; i < Math.max(ra.length, rn.length); i++) {
      const va = (ra[i] || {}).v || {}, vn = (rn[i] || {}).v || {};
      [...new Set(Object.keys(va).concat(Object.keys(vn)))].forEach(k => dif(`${uno} ${i + 1} · ${(lab[sk + ':' + k] || {t: k}).t}`, va[k], vn[k]));
    }
  });
  if (labor) { // listas: puntos y datos de toda la evaluación
    const s = calSub(labor[0], labor[1]), nom = k => ((s ? s.vars : []).find(v => v.k === k) || {t: k}).t, pa = (a.puntos || []).filter(Boolean), pn = (n.puntos || []).filter(Boolean);
    const vals = p => Object.entries(p.v || {}).map(([k, x]) => `${nom(k)} ${calTxtV(x)}`).join(' · ') || 'sin datos';
    if (pa.length !== pn.length) dif('Cantidad de puntos', String(pa.length), String(pn.length));
    calEmparejar(pa, pn, p => JSON.stringify(p.v || {})).forEach(([i, j]) => {
      if (i === null || j === null) return dif(calNumero('Punto', i, j), i === null ? '(no estaba)' : vals(pa[i]), j === null ? '(se quitó)' : vals(pn[j]));
      const va = pa[i].v || {}, vn = pn[j].v || {};
      [...new Set(Object.keys(va).concat(Object.keys(vn)))].forEach(k => dif(`${calNumero('Punto', i, j)} · ${nom(k)}`, va[k], vn[k]));
    });
    const ua = a.unaVez || {}, un = n.unaVez || {}; [...new Set(Object.keys(ua).concat(Object.keys(un)))].forEach(k => dif(nom(k), ua[k], un[k]));
  }
  const fa = (a.fotos || []).filter(Boolean), fn = (n.fotos || []).filter(Boolean);
  if (JSON.stringify(fa) !== JSON.stringify(fn)) out.push({q: 'Fotos', de: `${fa.length} foto${fa.length === 1 ? '' : 's'}`, a: `${fn.length} foto${fn.length === 1 ? '' : 's'}${fa.length && fn.length ? ' (cambiadas)' : ''}`});
  return out;
}
/* La memoria no alcanza (para guardar, o para dejar la versión anterior en la papelera): no se guarda y sigue en curso, nada se pierde. */
const calSinEspacio = (que, btn = 'Terminar y guardar') => toast(`No hay espacio en el teléfono para guardar ${que}: no se guardó, pero sigue en curso y no se perdió nada. Vacíe la papelera de Calidad o borre registros viejos de la Bitácora y vuelva a tocar «${btn}».`, {tipo: 'mal'});
const calPapelQuitar = x => { if (x) calPapelGuardar(calPapel().filter(y => y.pid !== x.pid)); };
/* Nota de la corrección: quién, cuándo, dónde y qué cambió (hasta 80 cambios, con el total). */
function calNotaCorr(b, cambios, seg) {
  const g = calGeoDe(b), x = {t: Date.now(), por: String((typeof S !== 'undefined' && S.tecnico) || '').trim() || 'Este teléfono', geo: g.est, n: cambios.length, cambios: cambios.slice(0, 80)};
  if (typeof g.d === 'number' && g.est === 'fuera') x.d = Math.round(g.d);
  if (seg) x.seg = seg;
  return x;
}
const CAL_GEO_TXT = {dentro: 'dentro del lote', borde: 'en el borde del lote', fuera: 'fuera del lote', libre: 'prueba del administrador', apagado: 'con el GPS apagado', sinfix: 'sin señal GPS', impreciso: 'con GPS impreciso', sinmapa: 'lote sin polígono'};
const calCorrDonde = x => (CAL_GEO_TXT[x.geo] || x.geo || '') + (x.geo === 'fuera' && x.d ? ` (a ${calDistTxt(x.d)})` : '');
const calCorrFecha = t => { const d = new Date(t); return `${fechaCorta(fechaLocalTxt(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function calCorrHtml(e) {
  const xs = (e.correcciones || []).slice().reverse(); if (!xs.length) return '';
  const segT = k => ((FICHAS[e.fmt] || {segs: []}).segs.find(s => s.k === k) || {t: 'Seguimiento'}).t;
  return `<h4>Registro de correcciones <small>${xs.length}</small></h4><div class="cal-corrs">${xs.map(x => `<details class="cal-corr"><summary><b>${esc(calCorrFecha(x.t))}</b><span>${esc(x.seg ? segT(x.seg) + ' · ' : '')}${esc(x.por || '')} · ${esc(calCorrDonde(x))} · ${x.n} cambio${x.n === 1 ? '' : 's'}</span></summary>
    <ul>${(x.cambios || []).map(c => `<li><b>${esc(c.q)}:</b> ${esc(c.de)} → ${esc(c.a)}</li>`).join('')}${x.n > (x.cambios || []).length ? `<li>… y ${x.n - x.cambios.length} más</li>` : ''}</ul></details>`).join('')}</div>`;
}
const calCalificar = e => { const r = fichaRes(e); Object.assign(e, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res}); return r; };
/* Con la app en dos ventanas: una evaluación nueva que ya se guardó allá no se vuelve a guardar aquí (pisaría la de allá). */
function calYaGuardada(b) {
  if (b.modo === 'edita' || b.modo === 'seg' || !calTodas().some(x => x.id === b.id)) return false;
  toast('Esta evaluación ya se guardó en otra ventana de la app: ábrala desde el historial para corregirla o descarte esta copia.', {tipo: 'mal'}); return true;
}
async function terminarEvalCal() {
  try { return await calTerminar(); } finally { if (typeof _qcGuarda !== 'undefined') _qcGuarda = ''; }
}
async function calTerminar() {
  const b = calB;
  if (b.comp && b.comp.rol === 'ayuda' && typeof qcEntregar === 'function') return qcEntregar(b); // en equipo, el ayudante entrega; guarda el responsable
  if (calYaGuardada(b)) return;
  if (!String(b.evaluador || '').trim()) { // el nombre del fiscal es obligatorio (empieza con el registrado en el teléfono y se puede cambiar)
    toast(`Anote el nombre del ${b.fmt ? 'fiscal de calidad' : 'evaluador'} en el paso «Datos».`, {tipo: 'mal'}); calIrPaso(0);
    const i = $('calEval'); if (i) i.focus(); return;
  }
  if (!await calRapPendientes(b)) return;
  if (b.comp && typeof qcAntesDeGuardar === 'function' && !await qcAntesDeGuardar(b)) return; // trae las últimas muestras del equipo
  if (b.comp && b.comp.rol !== 'lider') return; // otro tomó la evaluación mientras se preguntaba: ahora entrega (no guarda)
  if (b.comp && b.comp.rol === 'lider' && typeof _qcGuarda !== 'undefined') _qcGuarda = b.id; // desde aquí se guarda lo que ya llegó
  if (b.modo === 'seg') {
    const p0 = calPadre(b); if (!p0) return;
    if (!Object.values(b.cab).some(calHay) && !Object.values(b.est).some(rs => rs.some(filaCon))) { const pe = calPasos(b).find(x => x.tipo === 'est') || calPasos(b)[0]; toast(`Anote al menos un dato del seguimiento, en el paso «${pe ? pe.t : 'Datos'}».`, {tipo: 'mal'}); return; }
    const fecha = b.fecha || fechaLocalTxt(new Date());
    if (fecha < p0.fecha) { toast(`La fecha del seguimiento no puede ser anterior a la de la evaluación (${fechaCorta(p0.fecha)}).`, {tipo: 'mal'}); return calIrPaso(0); }
    const v = calSegVentana(p0, b.k, fecha);
    if (v && v.fuera && !await preguntar('¿Guardar fuera de la ventana?', `El instructivo pide «${calSegDef(b).t}» entre el ${fechaCorta(v.desde)} y el ${fechaCorta(v.hasta)}. La fecha anotada es el ${fechaCorta(fecha)} (${v.dias} días después de la evaluación): queda marcado.`, 'Guardar así', 'Revisar la fecha')) return calIrPaso(0);
    // Se guarda sobre la evaluación de ahora (la otra ventana de la app pudo cambiarla mientras estaba abierta la pregunta).
    const todas = calTodas(), p = todas.find(x => x.id === b.de);
    if (!p) { toast('La evaluación de este seguimiento se eliminó mientras se guardaba: lo anotado sigue en curso.', {tipo: 'mal'}); return; }
    const estH = Object.fromEntries(Object.entries(b.est).map(([k, rs]) => [k, calSinAnt(rs)]));
    const h0 = (p.seg || {})[b.k], previa = h0 ? calClon(p) : null; // corregir un seguimiento ya anotado: queda registrado
    const h = Object.assign({fecha, evaluador: (b.evaluador || '').trim(), informado: (b.informado || '').trim(), cab: b.cab, est: estH, obs: (b.obs || '').trim(), dias: v ? v.dias : null, guardado: Date.now()},
      v && v.fuera ? {fueraVentana: true} : {}, b.libre || (h0 && h0.fuera) ? {fuera: true} : {});
    const cambios = h0 ? calDiferencias(h0, h, calSegDef(b).secs) : [];
    const prev = previa && cambios.length ? calAPapelera('version', previa, {cod: p.cod, k: b.k, txt: `${calNom(p)} · antes de corregir «${calSegDef(b).t}»`}) : null;
    if (previa && cambios.length && !prev) return calSinEspacio(`la corrección de «${calSegDef(b).t}» con su versión anterior`, 'Guardar seguimiento');
    p.seg = Object.assign({}, p.seg, {[b.k]: h});
    if (cambios.length) p.correcciones = (p.correcciones || []).concat([calNotaCorr(b, cambios, b.k)]);
    calCalificar(p); p.guardado = Date.now();
    if (!calGuardarTodas(todas)) { calPapelQuitar(prev); return calSinEspacio(`«${calSegDef(b).t}»`, 'Guardar seguimiento'); }
    return calTrasGuardar(p, `Seguimiento «${calSegDef(b).t}» ${h0 ? (cambios.length ? `corregido (${cambios.length} cambio${cambios.length === 1 ? '' : 's'})` : 'guardado sin cambios') : 'guardado'} · lote ${p.cod}: ${calResCorto(p)}.`);
  }
  const l = LOTES[codKey(b.cod)], F = FICHAS[b.fmt], s = calSub(b.labor, b.sub);
  if (!l) { toast(`El lote ${b.cod} ya no está entre sus lotes: no se puede guardar.`, {tipo: 'mal'}); return; }
  if (!F && !s) return;
  if (!F && Object.values(b.actual).some(calHay)) { // el punto a medio llenar también cuenta, si está dentro del lote
    if (!calBloq(b)) guardarPuntoCal(true);
    // El punto pendiente no entra en la evaluación; se pierde solo si el guardado termina (calTrasGuardar borra el borrador).
    else if (!await preguntar('El punto que está anotando no se puede guardar', `${calGeo(b.cod).largo} Un punto solo se guarda dentro del lote, con su ubicación.`, 'Descartarlo y guardar', 'Seguir midiendo')) return;
  }
  const antes = b.modo === 'edita' ? calTodas().find(x => x.id === b.id) : null;
  if (b.modo === 'edita' && !antes) { toast('La evaluación que está corrigiendo ya no está en el historial: restáurela desde la papelera de Calidad o descarte esta corrección.', {tipo: 'mal'}); return; }
  const comun = {id: b.id, cod: l.cod, hac: l.hac, zona: l.zona || '', fecha: b.fecha || fechaLocalTxt(new Date()), contratista: (b.contratista || '').trim(), evaluador: (b.evaluador || '').trim(), informado: (b.informado || '').trim(),
    obs: (b.obs || '').trim(), fotos: b.fotos.filter(Boolean), creado: b.creado, guardado: Date.now()};
  if (b.libre || b.fuera) comun.fuera = true;
  if (antes && antes.correcciones) comun.correcciones = antes.correcciones;
  if (antes && antes.comp) comun.comp = antes.comp; // quiénes midieron en equipo
  let e;
  if (F) {
    // Las estaciones conservan su número (los seguimientos se emparejan por número): no se compactan; solo se quitan las vacías del final.
    const est = {};
    Object.entries(b.est).forEach(([k, rs]) => { const xs = calSinAnt(rs); while (xs.length && !filaCon(xs[xs.length - 1])) xs.pop(); est[k] = xs; });
    const conPar = !!(antes && antes.par);
    e = Object.assign(comun, {fmt: b.fmt, cab: Object.fromEntries(Object.entries(b.cab).filter(([, x]) => calHay(x))), est, seg: antes ? antes.seg || {} : {}, par: conPar ? antes.par : calPar(b.fmt), parSin: conPar ? antes.parSin !== false : !calParConf()},
      b.fmt === 'herbicida' ? {herbViejo: antes ? calHerbViejoDe(antes) : !!b.herbViejo} : {}); // herbViejo: formato anterior (caña de 1 surco)
    if (!conPar) calParSello(e); else if (antes.parLote) e.parLote = antes.parLote;
    if (b.comp && typeof qcSello === 'function') qcSello(b, e); else if (e.comp && typeof qcRecontar === 'function') qcRecontar(e);
    if (b.fmt === 'herbicida' && Array.isArray(e.cab.prods)) { // productos: sin filas vacías y con su unidad
      const ps = e.cab.prods.map(p => ({n: String((p && p.n) || '').trim(), d: String(p && p.d !== undefined && p.d !== null ? p.d : '').trim(), u: (p && p.u) || herbUnidad(p && p.n)})).filter(p => p.n || p.d);
      if (ps.length) e.cab.prods = ps; else delete e.cab.prods;
      // El número es el de la pantalla (las filas vacías también se cuentan ahí)
      const sin = herbFilas(b).findIndex(p => p && !String(p.n || '').trim() && String(p.d === undefined || p.d === null ? '' : p.d).trim());
      if (sin >= 0) { toast(`El producto ${sin + 1} tiene dosis pero no nombre: anótelo o quítelo.`, {tipo: 'mal'}); return calIrPaso(calPasos(b).findIndex(x => x.k === 'dos')); }
    }
    const r = fichaRes(e);
    if (!r.ind.some(x => x.val !== null)) { const pe = calPasos(b).find(x => x.tipo === 'est'); toast(`Anote al menos una medición${pe ? ` en el paso «${pe.t}»` : ''}.`, {tipo: 'mal'}); return; }
    const corta = F.secs.filter(x => x.tipo === 'est').map(x => [x, typeof x.n === 'function' ? x.n(e) : x.n || 1, (est[x.k] || []).filter(filaCon).length]).find(([, sug, hay]) => hay < sug);
    if (corta && !await preguntar(`¿Guardar con ${corta[2]} de ${corta[1]} ${calVarios(corta[0].uno)}?`, `En «${corta[0].t}» el instructivo pide ${corta[1]}, para que el resultado represente bien la labor.`, 'Guardar así', 'Seguir midiendo')) return;
    if (b.fmt === 'riego' && !fFilas(e, 'mue').some(x => riegoLamina(x) !== null) && !await preguntar('¿Guardar sin lámina aplicada?', 'Para calcular la lámina hacen falta el aforo de recepción, las horas de inicio y final y el área regada. Sin eso la lámina no se califica.', 'Guardar así', 'Completar')) return;
    const av = r.ind.find(x => x.aviso && x.det);
    if (av && !await preguntar('¿Guardar así?', `${av.t}: ${av.det}. Revise la fecha del último corte o la evaluación elegida.`, 'Guardar así', 'Revisar')) return calIrPaso(0);
    Object.assign(e, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res});
  } else {
    const r = calificar(b);
    if (!r.tot) { toast(`Anote al menos una medición${s.vars.some(v => !v.unaVez) ? ' en el paso «Puntos»' : ''}.`, {tipo: 'mal'}); pintarFormCal(); return; }
    if (s.vars.some(v => !v.unaVez) && b.puntos.length < CAL_PUNTOS && !await preguntar(`¿Guardar con ${b.puntos.length} punto${b.puntos.length === 1 ? '' : 's'}?`, `Se sugieren ${CAL_PUNTOS} puntos por lote para que el resultado represente bien la labor.`, 'Guardar así', 'Seguir midiendo')) { pintarFormCal(); return; }
    e = Object.assign(comun, {labor: b.labor, sub: b.sub, puntos: b.puntos, unaVez: b.unaVez, ok: r.ok, tot: r.tot, pct: calRed(r.pct), res: r.res});
  }
  if (!e.contratista && !await preguntar(`¿Guardar sin «${F ? F.resp : 'Contratista, frente o cuadrilla'}»?`, 'Sin ese dato la evaluación queda como «Sin dato» en el resumen por responsable de la labor.', 'Guardar así', 'Anotarlo')) return calIrPaso(0);
  if (calYaGuardada(b)) return;
  if (antes) { const ya = calTodas().find(x => x.id === b.id); // la evaluación cambió (otra ventana) mientras estaban abiertas las preguntas
    if (!ya) { toast('La evaluación que está corrigiendo se eliminó mientras se guardaba: restáurela desde la papelera de Calidad o descarte esta corrección.', {tipo: 'mal'}); return; }
    if (ya.guardado !== antes.guardado) { toast('La evaluación se guardó en otra ventana de la app mientras se guardaba esta corrección: vuelva a tocar «Terminar y guardar» (los cambios se comparan con la de ahora).', {tipo: 'mal'}); return; } }
  // Mientras estaban abiertas las preguntas pudo terminar de procesarse una foto o llegar los parámetros confirmados.
  e.fotos = b.fotos.filter(Boolean);
  if (F && e.parLote && e.parLote === _calParRech) { e.parSin = true; delete e.parLote; } // su lote se rechazó mientras se guardaba
  if (F && e.parSin !== false && calParConf()) calRecalificar(e);
  // Corrección: lo que cambió queda registrado y la versión anterior (con sus fotos) pasa a la papelera.
  const cambios = antes ? calDiferencias(antes, e, F ? F.secs : [], F ? null : [b.labor, b.sub]) : [];
  if (cambios.length) e.correcciones = (antes.correcciones || []).concat([calNotaCorr(b, cambios)]);
  const prev = antes && cambios.length ? calAPapelera('version', antes, {cod: e.cod, txt: `${calNom(antes)} · antes de la corrección`}) : null;
  if (antes && cambios.length && !prev) return calSinEspacio('la corrección con su versión anterior');
  const todas = calTodas().filter(x => x.id !== e.id); todas.push(e);
  if (!calGuardarTodas(todas)) { calPapelQuitar(prev); return calSinEspacio(antes ? 'la corrección' : 'la evaluación'); }
  const comp = !antes && b.comp && b.comp.rol === 'lider' ? b.comp.codigo : '', compN = comp ? b.comp.n || 0 : 0, compQ = comp ? (b.comp.quit || []).slice() : [];
  if (b.tard && typeof qcTardeHecho === 'function') qcTardeHecho(b.tard); // lo que llegó tarde y se agregó queda atendido
  calTrasGuardar(e, antes ? `Corrección guardada · lote ${e.cod}: ${cambios.length ? `${cambios.length} cambio${cambios.length === 1 ? '' : 's'}` : 'sin cambios'} · ${calResCorto(e)}.` : ''); // primero se cierra la evaluación, así una foto que termine tarde ya no se pega a ella
  if (comp && typeof qcCerrar === 'function') qcCerrar(comp, e.id, false, compN, compQ); // el equipo se cierra: a los demás les llega «guardó la evaluación»
  if (antes && !cambios.length) await calFotosSueltas(antes.fotos);
}
/* Muestras rápidas escritas sin tocar «Agregar»: antes de guardar se agregan (dentro del lote) o se avisa que quedan fuera. */
async function calRapPendientes(b) {
  const er = b.eRap, sr = er && calSec(b, er.sk), ri = sr ? calRapIdx(b, er.sk) : -1, rr = ri >= 0 ? b.est[er.sk][ri] : null, rn = rr ? calRapN(b, rr, ri) : '';
  if (sr && rr && !calRem(b, rr) && (er.v !== undefined || er.l !== undefined)) { // corrección de una muestra ya agregada (se puede en cualquier lugar)
    const c = sr.grupos[0].campos[0], v = calNum(er.v !== undefined ? er.v : rr.v[c.k]), uno = sr.uno.toLowerCase(), paso = calPasos(b).findIndex(x => x.k === er.sk);
    const lg0 = sr.medir ? despLargo(rr, b.cab) : null, lg = sr.medir && er.l !== undefined ? calNum(er.l) : lg0;
    if ((v !== null && String(v) !== String(rr.v[c.k])) || lg !== lg0) {
      if (!await preguntar(`¿Guardar la corrección de la ${uno} ${rn}?`, lg !== lg0 && String(v) === String(rr.v[c.k]) ? `Escribió un largo de ${nf.format(lg)} m (antes ${nf.format(lg0)} m) sin tocar «Guardar».` : `Escribió ${v} ${c.u} (antes ${rr.v[c.k]}) sin tocar «Guardar».`, 'Guardarla y seguir', 'Revisar')) { calIrPaso(paso); return false; }
      const err = (sr.medir ? calLargoErr(lg) : '') || calRapErr(b, v, sr.medir ? lg : undefined); if (err) { toast(err, {tipo: 'mal'}); calIrPaso(paso); return false; }
      if (v !== null) rr.v[c.k] = String(v); if (sr.medir && lg !== lg0) rr.largo = lg;
    }
    delete b.eRap; calGuardarBor();
  }
  if (b.medir && typeof medPendiente === 'function' && !await medPendiente(b)) return false; // una muestra que se está midiendo con GPS
  for (const [sk, v] of Object.entries(b.rapPend || {})) {
    const sec = calSec(b, sk), txt = String(v || '').trim(); if (!sec || !txt) continue;
    const n = calRapSig(b, b.est[sk] || []), c = sec.grupos[0].campos[0], uno = sec.uno.toLowerCase(), paso = calPasos(b).findIndex(x => x.k === sk);
    const ml = sec.medir && typeof medDe === 'function' ? medDe(b, sk) : null; // una muestra medida que ya llegó se agrega aunque esté en la orilla
    if (!calBloq(b) || (ml && ml.est === 'llego')) {
      if (!await preguntar(`¿Agregar la ${uno} ${n}?`, `Tiene ${txt} ${c.u} anotados en la ${uno} ${n} sin tocar «Agregar».`, 'Agregarla y seguir', 'Revisar')) { calIrPaso(paso); return false; }
      if (!calRapAdd(sk, txt)) { calIrPaso(paso); return false; }
    } else if (!await preguntar(`La ${uno} ${n} no se agregó`, `Tiene ${txt} ${c.u} anotados sin agregar. Fuera del lote no se puede agregar (quedaría sin ubicación): si guarda, esa ${uno} no entra.`, 'Guardar sin ella', 'Revisar')) { calIrPaso(paso); return false; }
  }
  return true;
}
/* Descartar una evaluación en curso (la abierta o una de la lista): si tiene algo anotado, pasa a la papelera. */
async function descartarEvalCal(id) {
  const b = id ? calBorLista().find(x => x.id === id) : calB; if (!b) return;
  if (b.comp && b.comp.rol === 'ayuda' && typeof qcSalir === 'function') return qcSalir(b, false); // en equipo, el ayudante sale del equipo
  const equipo = b.comp && b.comp.rol === 'lider' ? b.comp.codigo : '';
  const edita = b.modo === 'edita', seg = b.modo === 'seg', ya = seg && !!((calPadre(b) || {}).seg || {})[b.k], con = calBorConDatos(b);
  const enPapel = (con ? ' Lo anotado queda 30 días en la papelera de Calidad.' : '') + (equipo ? ' Su equipo deja de enviarle muestras.' : '');
  if (!await preguntar(ya ? '¿Descartar los cambios del seguimiento?' : seg ? '¿Descartar el seguimiento en curso?' : edita ? '¿Descartar la corrección?' : '¿Descartar la evaluación en curso?', (edita ? 'La evaluación queda como estaba guardada.' : ya ? 'El seguimiento queda como estaba guardado.' : con ? '' : 'No tiene nada anotado.') + enPapel, 'Descartar', 'Cancelar')) return;
  const x = con ? calAPapelera('bor', b, {cod: b.cod, txt: `${calBorTit(b)} · ${calBorSub(b)}`}) : null;
  const que = edita ? 'la corrección' : seg ? (ya ? 'los cambios del seguimiento' : 'el seguimiento') : 'la evaluación en curso';
  // La memoria está llena y no cabe en la papelera: se puede descartar definitivamente (así se libera espacio).
  if (con && !x && !await preguntar('No cabe en la papelera', `El teléfono no tiene espacio para dejar lo anotado en la papelera de Calidad. ¿Descartar ${que} definitivamente? No se podrá recuperar.`, 'Descartar definitivamente', 'Cancelar')) return;
  if (calB && calB.id === b.id) { calB = null; _calBorId = b.id; calGuardarBor(); } else { delete calBorMapa()[b.id]; calBorEscribir(); }
  if (!x) await calFotosSueltas(b.fotos);
  if (equipo && typeof qcCerrar === 'function') qcCerrar(equipo, null, true);
  calVista = 'lista'; calTabV = ''; renderCalidad();
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
  if ($('clCaja')) pintarCalLote();
  if (x) toast(`${edita ? 'Corrección descartada' : seg ? 'Seguimiento descartado' : 'Evaluación descartada'}: quedó en la papelera de Calidad.`, {accion: 'Deshacer', alAccion: () => calPapelRestaurar(x.pid, true)});
  else if (con) toast(`${edita ? 'Corrección descartada' : seg ? 'Seguimiento descartado' : 'Evaluación descartada'} definitivamente.`, {tipo: 'bien'});
}
/* Quitar un seguimiento ya guardado (se anotó por error): la evaluación se recalifica sin él y vuelve a quedar pendiente. */
async function quitarSegCal() {
  const b = calB; if (!b || b.modo !== 'seg') return;
  const t = (calSegDef(b) || {t: 'el seguimiento'}).t;
  // Se lee de nuevo después de cada pregunta: mientras estaba abierta, otra ventana de la app pudo cambiar la evaluación.
  const leer = () => { const todas = calTodas(), p = todas.find(x => x.id === b.de); return p && (p.seg || {})[b.k] ? {todas, p} : null; };
  const yaNo = () => toast(`«${t}» ya no está en la evaluación: se quitó, o la evaluación se eliminó, en otra ventana de la app.`, {tipo: 'mal'});
  if (!leer()) return;
  if (!await preguntar(`¿Quitar «${t}»?`, 'La evaluación se vuelve a calificar sin él y volverá a aparecer como pendiente. Lo anotado queda 30 días en la papelera de Calidad.', 'Quitar', 'Cancelar')) return;
  let r = leer(); if (!r) return yaNo();
  const x = calAPapelera('seg', r.p.seg[b.k], {de: r.p.id, k: b.k, cod: r.p.cod, txt: `${t} · ${calNom(r.p)} del ${fechaCortaDM(r.p.fecha)}`});
  if (!x) { if (!await preguntar('No cabe en la papelera', `El teléfono no tiene espacio para dejar «${t}» en la papelera de Calidad. ¿Quitarlo definitivamente? No se podrá recuperar.`, 'Quitar definitivamente', 'Cancelar')) return;
    if (!(r = leer())) return yaNo(); }
  const {todas, p} = r;
  const seg = Object.assign({}, p.seg); delete seg[b.k]; p.seg = seg; calCalificar(p); p.guardado = Date.now();
  if (!calGuardarTodas(todas)) { calPapelQuitar(x); return; }
  calTrasGuardar(p, `Seguimiento «${t}» quitado${x ? '' : ' definitivamente'} · lote ${p.cod}: ${calResCorto(p)}.`, x ? () => calPapelRestaurar(x.pid, true) : null);
}
/* Una por lote: si el lote ya tiene una evaluación en curso (nueva, corrección o seguimiento), se abre esa. */
function calOcupado(cod, pide) {
  const b = calBorDe(cod); if (!b) return false;
  if (!pide || Object.keys(pide).some(k => b[k] !== pide[k])) { // es otra cosa: se dice cuál se abrió
    const seg = b.modo === 'seg', d = seg ? calSegDef(b) : null, p = seg ? calPadre(b) : null, del = e => e && e.fecha ? ` del ${fechaCortaDM(e.fecha)}` : '';
    const que = b.modo === 'edita' ? `una corrección (${calNom(b)}${del(b)})` : seg ? `el seguimiento «${d ? d.t : 'Seguimiento'}»${p ? ` (${calNom(p)}${del(p)})` : ''}` : `una evaluación (${calNom(b)}${del(b)})`;
    toast(`En el lote ${b.cod} está en curso ${que}: se abrió. ${seg ? 'Termínelo o descártelo' : 'Termínela o descártela'} para empezar otra cosa en ese lote.`, {ms: 5000});
  }
  calAbrirBor(b.id); return true;
}
/* Corregir una evaluación guardada: se abre como evaluación en curso. Se corrige en cualquier lugar; las coordenadas no cambian. */
function corregirEvalCal(id) {
  const e = calTodas().find(x => x.id === id); if (!e || calOcupado(e.cod, {modo: 'edita', id})) return;
  const b = Object.assign({puntos: [], unaVez: {}, cab: {}, est: {}, informado: ''}, calClon(e), {modo: 'edita', tipo: e.fmt ? '' : calTipo(e), fmt: e.fmt || '', actual: {}, cur: {}, _def: [], paso: 0, fotos: [(e.fotos || [])[0] || '', (e.fotos || [])[1] || '']});
  delete b.correcciones; delete b.mod; delete b.comp; calMarcarAnt(b.est);
  calHerbFijar(b); herbProdsAlBorrador(b); // ficha de herbicida sin migrar: rótulos del formato anterior; dosis a la lista
  calNuevoBor(b);
}
/* El seguimiento se anota en las mismas estaciones: también dentro del lote. Corregir uno ya anotado se puede en cualquier lugar. */
async function seguimientoCal(id, k) {
  const e = calTodas().find(x => x.id === id), F = e && FICHAS[e.fmt], s = F && F.segs.find(x => x.k === k); if (!s || calOcupado(e.cod, {modo: 'seg', de: id, k})) return;
  const h = (e.seg || {})[k], x = h ? null : fichaSegs(e).find(y => y.s.k === k);
  if (x && x.estado === 'espera' && !await preguntar('Todavía no toca', `«${s.t}» toca el ${fechaCorta(x.toca)}; el instructivo lo pide desde el ${fechaCorta(x.desde)}. Si lo anota antes, queda marcado fuera de la ventana.`, 'Anotarlo igual', 'Cancelar')) return;
  // Corregir uno ya anotado no pide permiso: lo anotado se corrige en cualquier lugar, pero sin la cerca abierta (como al corregir una evaluación).
  const per = h ? {} : await calPermiso(e.cod, 'anotar el seguimiento'); if (!per) return;
  const b = {id: 'seg' + Date.now().toString(36), modo: 'seg', de: id, k, fmt: e.fmt, cod: e.cod, fecha: h ? h.fecha : fechaLocalTxt(new Date()), evaluador: h ? h.evaluador || '' : String(S.tecnico || '').trim(), informado: h ? h.informado || '' : '', cab: h ? calClon(h.cab || {}) : {}, est: h ? calMarcarAnt(calClon(h.est || {})) : {}, cur: {}, obs: h ? h.obs || '' : '', fotos: ['', ''], _def: [], paso: 0, creado: Date.now()};
  if (per.libre) b.libre = true;
  if (e.fmt === 'herbicida') b.herbViejo = calHerbViejoDe(e); // formato anterior: el daño se cuenta en el mismo surco
  calNuevoBor(b);
}
/* ── Papelera: ver, restaurar y borrar ── */
const CAL_PAPEL_TIT = {eval: 'Evaluación eliminada', seg: 'Seguimiento quitado', bor: 'Evaluación en curso descartada', version: 'Versión anterior'};
/* Cambiar la evaluación del historial (todas[i]) por otra versión suya que estaba en la papelera (o). Nada se pierde: la de hoy pasa
   a la papelera y el cambio queda en el registro de correcciones (quién, cuándo, dónde y qué cambió).
   k: la versión viene de corregir ese seguimiento, así que solo vuelve ese seguimiento. Una versión vieja de la evaluación
   vuelve con los seguimientos de hoy (esos se corrigen aparte); completa: una evaluación eliminada vuelve completa. */
function calVolverA(todas, i, o, k, completa) {
  const hoy = todas[i], F = FICHAS[hoy.fmt];
  const bor = calBorLista().find(b => (b.modo === 'edita' && b.id === hoy.id) || b.de === hoy.id), ed = bor && bor.modo === 'edita';
  if (bor) { toast(`Esa evaluación tiene ${ed ? 'una corrección' : 'un seguimiento'} en curso: ${ed ? 'termínela o descártela' : 'termínelo o descártelo'} antes.`, {tipo: 'mal'}); return null; }
  let n, cambios, d;
  if (k) {
    d = F && F.segs.find(s => s.k === k); n = calClon(hoy); n.seg = Object.assign({}, n.seg);
    if ((o.seg || {})[k]) n.seg[k] = calClon(o.seg[k]); else delete n.seg[k];
    cambios = calDiferencias((hoy.seg || {})[k] || {}, n.seg[k] || {}, d ? d.secs : []);
  } else {
    n = calClon(o);
    if (!completa) { if (hoy.seg) n.seg = calClon(hoy.seg); else delete n.seg; }
    cambios = calDiferencias(hoy, n, F ? F.secs : [], F ? null : [hoy.labor, hoy.sub]);
    if (completa && F) // vuelve completa: los seguimientos que cambian también quedan en el registro
      [...new Set(Object.keys(hoy.seg || {}).concat(Object.keys(n.seg || {})))].forEach(sk => {
        const ds = F.segs.find(s => s.k === sk), t = ds ? ds.t : sk, sa = (hoy.seg || {})[sk], sn = (n.seg || {})[sk];
        if (!sa || !sn) return void cambios.push({q: t, de: sa ? 'anotado' : '(no estaba)', a: sn ? 'anotado' : '(se quitó)'});
        calDiferencias(sa, sn, ds ? ds.secs : []).forEach(c => cambios.push(Object.assign(c, {q: `${t} · ${c.q}`})));
      });
  }
  const vistas = new Set(), regs = (hoy.correcciones || []).concat(o.correcciones || []).filter(c => c && !vistas.has(c.t) && vistas.add(c.t)).sort((a, b) => a.t - b.t);
  const cuando = e => !e ? '(sin anotar)' : e.guardado || e.creado ? `la del ${calCorrFecha(e.guardado || e.creado)}` : 'la anterior';
  n.correcciones = regs.concat([calNotaCorr({cod: hoy.cod}, [{q: k && d ? `Versión de «${d.t}»` : 'Versión', de: cuando(k ? (hoy.seg || {})[k] : hoy), a: `${cuando(k ? (o.seg || {})[k] : o)}, restaurada desde la papelera`}].concat(cambios), k || undefined)]);
  if (F) calCalificar(n); n.guardado = Date.now();
  const pv = calAPapelera('version', hoy, Object.assign({cod: hoy.cod, txt: `${calNom(hoy)} · antes de restaurar otra versión`}, k ? {k} : {}));
  if (!pv) return null;
  todas[i] = n; return pv; // lo que entró a la papelera: si al final no se guarda, se saca
}
function calPapelRestaurar(pid, deshacer) {
  const a = calPapel(), x = a.find(y => y.pid === pid); if (!x) { toast('Ya no está en la papelera.'); return false; }
  const todas = calTodas(), o = calClon(x.obj), quitar = () => calPapelGuardar(calPapel().filter(y => y.pid !== pid));
  if (x.tipo === 'eval' || x.tipo === 'version') {
    // Si esa evaluación ya está en el historial (otra versión), se cambia: la de hoy pasa a la papelera y el cambio queda en el registro.
    const i = todas.findIndex(e => e.id === o.id);
    let pv = null;
    if (i < 0) todas.push(o); else if (!(pv = calVolverA(todas, i, o, x.tipo === 'version' ? x.k : null, x.tipo === 'eval'))) return false;
    if (!calGuardarTodas(todas)) { calPapelQuitar(pv); return false; }
  } else if (x.tipo === 'seg') {
    const p = todas.find(e => e.id === x.de); if (!p) { toast('Su evaluación ya no está en el historial: restáurela primero desde la papelera.', {tipo: 'mal'}); return false; }
    if ((p.seg || {})[x.k]) { toast('Esa evaluación ya tiene ese seguimiento anotado: quítelo antes para restaurar este.', {tipo: 'mal'}); return false; }
    p.seg = Object.assign({}, p.seg, {[x.k]: o}); calCalificar(p); p.guardado = Date.now(); if (!calGuardarTodas(todas)) return false;
  } else if (x.tipo === 'bor') {
    const otra = calBorDe(o.cod) || calBorVivo(o.id); if (otra) { toast(`El lote ${o.cod} ya tiene ${otra.modo === 'edita' ? 'una corrección' : otra.modo === 'seg' ? 'un seguimiento' : 'una evaluación'} sin terminar: ${otra.modo === 'seg' ? 'termínelo o descártelo' : 'termínela o descártela'} antes.`, {tipo: 'mal'}); return false; }
    if (o.modo === 'seg' && !todas.some(e => e.id === o.de)) { toast('La evaluación de ese seguimiento ya no está en el historial: restáurela primero.', {tipo: 'mal'}); return false; }
    if (o.modo === 'edita' && !todas.some(e => e.id === o.id)) { toast('La evaluación de esa corrección ya no está en el historial: restáurela primero.', {tipo: 'mal'}); return false; }
    if (o.modo !== 'edita' && o.modo !== 'seg' && todas.some(e => e.id === o.id)) { toast('Esa evaluación ya está guardada en el historial (se terminó en otra ventana de la app): ábrala desde ahí para corregirla.', {tipo: 'mal'}); return false; }
    const n = calBorNorm(o); if (!n) return false; calBorMapa()[n.id] = n;
    if (!calBorEscribir()) { // sin espacio: no se saca de la papelera (quedaría solo en la copia de seguridad)
      delete calBorMapa()[n.id]; calBorEscribir();
      toast(`No hay espacio en el teléfono para restaurar${o.modo === 'seg' ? 'lo' : 'la'}: sigue en la papelera. Vacíe la papelera de Calidad o borre registros viejos de la Bitácora y vuelva a intentarlo.`, {tipo: 'mal'}); return false;
    }
  }
  quitar(); calRepintarCapa(); if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
  if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal();
  if ($('papelCaja')) pintarPapelCal();
  if ($('clCaja')) pintarCalLote();
  toast(deshacer ? 'Listo: se deshizo.' : `${CAL_PAPEL_TIT[x.tipo] || 'Elemento'} restaurad${x.tipo === 'seg' ? 'o' : 'a'}.`, {tipo: 'bien'});
  return true;
}
function abrirPapelCal() { abrirHoja('Papelera de Calidad', '<div id="papelCaja"></div>', 'alta'); pintarPapelCal(); }
function pintarPapelCal() {
  const caja = $('papelCaja'); if (!caja) return;
  const a = calPapel(), dias = x => Math.max(0, CAL_PAPEL_DIAS - Math.floor((Date.now() - (x.t || 0)) / 864e5));
  caja.innerHTML = `<p class="pie">Lo que se elimina o se descarta en Calidad queda aquí ${CAL_PAPEL_DIAS} días, con sus fotos, y se puede restaurar. También la versión anterior de cada evaluación corregida. Después se borra solo.</p>
    ${a.length ? `<div class="cal-papel">${a.map(x => `<div class="cal-papel-f"><span><b>${esc(CAL_PAPEL_TIT[x.tipo] || 'Elemento')}</b><small>${esc(x.txt || '')}${x.cod && !(x.txt || '').includes('lote') ? ' · lote ' + esc(x.cod) : ''} · ${esc(calCorrFecha(x.t))} · se borra en ${dias(x)} día${dias(x) === 1 ? '' : 's'}</small></span>
      <button type="button" class="btn sec" data-prest="${esc(x.pid)}">${ico('rotate')} Restaurar</button><button type="button" class="enlace" data-pbor="${esc(x.pid)}">Borrar</button></div>`).join('')}</div>
      <button type="button" class="btn ter ancho" id="papelVaciar">${ico('trash')} Vaciar la papelera</button>` : '<p class="vacio">La papelera está vacía.</p>'}`;
  caja.onclick = async e => {
    const t = e.target.closest('button'); if (!t || hojaRecien(e)) return;
    if (t.dataset.prest) return calPapelRestaurar(t.dataset.prest);
    const borrar = async xs => { if (!calPapelGuardar(calPapel().filter(y => !xs.some(z => z.pid === y.pid)))) return; await calFotosSueltas(xs.flatMap(z => z.obj.fotos || [])); pintarPapelCal(); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); };
    if (t.dataset.pbor) { const x = calPapel().find(y => y.pid === t.dataset.pbor); if (x && await preguntar('¿Borrar definitivamente?', `${CAL_PAPEL_TIT[x.tipo] || 'Elemento'}: ${x.txt || ''}. No se podrá recuperar.`, 'Borrar', 'Cancelar')) await borrar([x]); return; }
    if (t.id === 'papelVaciar') { const xs = calPapel(); if (xs.length && await preguntar('¿Vaciar la papelera?', `Se borran definitivamente ${xs.length} elemento${xs.length === 1 ? '' : 's'}, con sus fotos.`, 'Vaciar', 'Cancelar')) await borrar(xs); }
  };
}
/* Al abrir la app: recupera la copia de seguridad si hace falta, limpia la papelera vieja y avisa si hay evaluaciones sin terminar. */
async function calAlAbrir() {
  try { await calBorRecuperar(); } catch (_) {}
  try { await calPapelPurgar(); } catch (_) {}
  if (!calidadOk()) return;
  let ab = null; try { ab = localStorage.getItem(CAL_ABIERTA); } catch (_) {}
  if (ab && !calB) { if (calAbrirBor(ab)) { toast('Siguió en la evaluación que estaba llenando: lo anotado está guardado.', {tipo: 'bien'}); return; } calMarcarAbierta(); }
  const xs = calBorLista(); if (!xs.length || calB) return;
  if (typeof _borradorAviso !== 'undefined' && _borradorAviso) return; // ya hay un aviso de la Bitácora: Calidad lo muestra en «Pendientes»
  calTrasAvisos(() => {
  const xs = calBorLista(); if (!xs.length || calB) return; // al cerrarse el otro aviso pudo haber abierto ya la evaluación
  const b = xs[0];
  toast(xs.length === 1 ? `Tiene ${b.modo === 'edita' ? 'una corrección' : b.modo === 'seg' ? 'un seguimiento' : 'una evaluación'} de Calidad sin terminar en el lote ${b.cod}.` : `Tiene ${xs.length} evaluaciones de Calidad sin terminar.`,
    {accion: 'Continuar', fijo: true, clave: 'calBor', alAccion: () => { if (xs.length === 1) calAbrirBor(b.id); else { calTabV = 'pend'; calVista = 'lista'; irCalidad(); } }});
  });
}
/* Muestra un aviso cuando no hay otro a la vista (se ve uno a la vez): así no tapa «App actualizada» ni los demás avisos de inicio. */
function calTrasAvisos(fn) {
  const box = $('toasts'), hay = () => !!box && [...box.children].some(t => t.classList.contains('toast') && !t.classList.contains('fijo')); // los de progreso (descargas) no cuentan
  if (!hay()) return fn();
  const o = new MutationObserver(() => { if (!hay()) { o.disconnect(); fn(); } }); o.observe(box, {childList: true});
  setTimeout(() => o.disconnect(), 120000); // si los avisos siguen más de 2 minutos, queda solo en «Pendientes»
}

/* ── Calculadoras del formulario de riego: aforo con vertedero y área regada ── */
const _util = {L: 60, dist: ''};
function abrirUtilCal(util, k, s) {
  const b = calB, sk = String(s).slice(2), usar = v => {
    if (calBloq(b) && !calFilaAbierta(calFila(b, sk))) { cerrarHoja(); calAvisoBloq(b); return; } // fuera del lote no se empieza una estación nueva
    const r = calFila(b, sk, true); r.v[k] = String(calRed(v)); calUbicarFila(b, r); calGuardarBor(); cerrarHoja(); pintarFormCal(); };
  // Las lecturas que se escriben en la calculadora quedan en la evaluación en curso (por estación): si se cierra, no se pierden.
  const clave = `${util}|${s}|${(b.cur || {})[String(s).slice(2)] || 0}|${k}`, mem = (b._util || {})[clave] || {};
  const recordar = () => { const o = {}; document.querySelectorAll('#hojaBody input[id^="u"]').forEach(i => { if (i.value.trim()) o[i.id] = i.value.trim(); }); b._util = Object.assign({}, b._util, {[clave]: o}); calGuardarBorLuego(); };
  const campo = (id, t, u, v = '') => `<label class="campo f-c"><span class="f-lab">${t} <i>${u}</i></span><input type="text" inputmode="decimal" autocomplete="off" id="${id}" value="${esc(String(mem[id] !== undefined ? mem[id] : v))}"></label>`;
  if (util === 'vert') {
    abrirHoja('Aforo con vertedero', `<p class="pie">Vertedero rectangular. La carga (H) es la diferencia entre la lectura en el vertedero y la lectura en el pelo de agua; el caudal sale de la misma fórmula de la tabla del instructivo.</p>
      <div class="campo">Ancho del vertedero (L), en cm<div class="segmento c4" id="uvL">${[60, 70, 80, 90, 100, 120, 400].map(x => `<button type="button" data-v="${x}" class="${_util.L === x ? 'activo' : ''}">${x}</button>`).join('')}</div></div>
      <div class="f-grid c2">${campo('uvA', 'Lectura en el vertedero', 'cm')}${campo('uvB', 'Lectura en el pelo de agua', 'cm')}</div>
      <div class="nota est-info" id="uvRes">Anote las dos lecturas.</div>
      <div class="acciones"><button type="button" class="btn pri" id="uvUsar" disabled>${ico('check')} Usar este aforo</button></div>`);
    // La tabla del instructivo va de 2 a 30 cm de carga: fuera de eso se avisa (la fórmula sigue, pero conviene revisar las lecturas).
    const calc = () => { const a = calNum($('uvA').value), c = calNum($('uvB').value), H = a !== null && c !== null ? Math.abs(a - c) : null, q0 = H ? caudalVertedero(_util.L, H) : null, q = q0 > 0 ? q0 : null;
      $('uvRes').textContent = q ? `Carga H = ${nf.format(calRed(H))} cm → ${nf.format(calRed(q))} L/s${H < 2 || H > 30 ? ' · ⚠ la carga está fuera de la tabla del instructivo (2 a 30 cm): revise las lecturas' : ''}` : H ? 'Con esa carga no sale un caudal válido para este ancho: revise las lecturas.' : 'Anote las dos lecturas.';
      $('uvRes').className = 'nota ' + (q && H >= 2 && H <= 30 ? 'est-info' : H ? 'est-medio' : 'est-info'); $('uvUsar').disabled = !q; return q; };
    $('uvL').onclick = ev => { const t = ev.target.closest('button'); if (!t) return; _util.L = Number(t.dataset.v); $('uvL').querySelectorAll('button').forEach(x => x.classList.toggle('activo', x === t)); calc(); };
    $('uvA').oninput = $('uvB').oninput = () => { calc(); recordar(); }; $('uvUsar').onclick = () => { const q = calc(); if (q) usar(q); }; calc();
  } else {
    abrirHoja('Área regada', `<p class="pie">Largo del surco × surcos regados × distancia entre surcos.</p>
      <div class="f-grid c2">${campo('uaL', 'Largo del surco', 'm')}${campo('uaN', 'Surcos regados', '')}${campo('uaD', 'Distancia entre surcos', 'm', _util.dist)}</div>
      <div class="nota est-info" id="uaRes">Anote los tres datos.</div>
      <div class="acciones"><button type="button" class="btn pri" id="uaUsar" disabled>${ico('check')} Usar esta área</button></div>`);
    const calc = () => { const L = calNum($('uaL').value), n = calNum($('uaN').value), d = calNum($('uaD').value), a = L > 0 && n > 0 && d > 0 ? L * n * d / 10000 : null;
      $('uaRes').textContent = a ? `${nf.format(calRed(a))} ha` : 'Anote los tres datos.'; $('uaUsar').disabled = !a; return a; };
    ['uaL', 'uaN', 'uaD'].forEach(id => { $(id).oninput = () => { calc(); recordar(); }; }); $('uaUsar').onclick = () => { const a = calc(); if (a) { _util.dist = $('uaD').value; usar(a); } }; calc();
  }
}

/* ── Parámetros de la gerencia agrícola ──
   Solo los cambia el administrador o un teléfono Administrador de Calidad (docs/supabase_v12_calidad_admin.sql). Al guardarlos quedan confirmados y llegan a los demás teléfonos por internet
   (docs/supabase_v11_calidad_param.sql); mientras nadie los confirme son los valores de partida de la app, «sin confirmar». */
const CAL_PAR_PARES = [['tapMin', 'tapMax'], ['lamMin', 'lamMax'], ['profMin', 'profMax'], ['distMin', 'distMax']];
/* Solo fichas y parámetros conocidos, con números (o null = sin meta): lo que llega de internet no se usa a ciegas. */
function calParLimpio(g) {
  const out = {}; if (!g || typeof g !== 'object') return out;
  Object.keys(FICHA_PAR).forEach(f => { const x = g[f]; if (!x || typeof x !== 'object') return; out[f] = {}; FICHA_PAR[f].forEach(p => { if (p.k in x) out[f][p.k] = x[p.k] === null ? null : calNum(x[p.k]); }); });
  return out;
}
function calParValidar(g) {
  for (const f of Object.keys(FICHA_PAR)) {
    const P = g[f] || {}, t = k => (FICHA_PAR[f].find(p => p.k === k) || {t: k}).t;
    for (const p of FICHA_PAR[f]) { const x = P[p.k]; if (x === null || x === undefined) continue;
      if (x < 0) return `${FICHAS[f].t}: «${p.t}» no puede ser negativo.`;
      if (x > 1e6) return `${FICHAS[f].t}: «${p.t}» no puede pasar de 1 000 000.`; // el mismo tope que revisa internet (v12)
      if (p.u === '%' && x > 100) return `${FICHAS[f].t}: «${p.t}» no puede pasar de 100 %.`; }
    for (const [a, c] of CAL_PAR_PARES) if (P[a] != null && P[c] != null && P[a] > P[c]) return `${FICHAS[f].t}: «${t(a)}» es mayor que «${t(c)}».`;
  }
  return '';
}
/* Una ficha se califica con los parámetros vigentes; si no están confirmados queda marcada «sin confirmar».
   Con parámetros del administrador que todavía no se subieron, la ficha lleva su «lote» (parLote): si internet los
   rechaza por haber otros más nuevos, esas fichas vuelven a «sin confirmar» y se recalifican con los que se bajen. */
const calParSello = e => { const m = calParMeta(); e.parSin = !calParConf(); if (m && m.pend && m.lote) e.parLote = m.lote; else delete e.parLote; return e; };
/* Herbicida del formato anterior (caña en 1 surco): las fichas de antes de V041226P no tienen parSin. */
const calHerbViejoDe = e => e.herbViejo !== undefined ? !!e.herbViejo : e.parSin === undefined;
const calHerbFijar = e => { if (e && e.fmt === 'herbicida' && e.herbViejo === undefined) e.herbViejo = calHerbViejoDe(e); return e; };
const calRecalificar = e => { calHerbFijar(e); e.par = calPar(e.fmt); calParSello(e); calCalificar(e); };
let _calParRech = ''; // lote pendiente que internet rechazó en esta sesión
function calParDescartar(m, perm = false) {
  const todas = calTodas(); let n = 0;
  if (m && m.lote) todas.forEach(e => { if (e.fmt && e.parLote === m.lote) { e.parSin = true; delete e.parLote; n++; } });
  if (n) calGuardarTodas(todas);
  _calParRech = (m && m.lote) || '';
  // rech: el aviso al administrador sale cuando se bajen los de internet (aunque la lectura falle ahora)
  // perm: no se enviaron porque el teléfono dejó de ser Administrador de Calidad (no porque hubiera otros más nuevos)
  try { localStorage.setItem(CAL_PAR_META, JSON.stringify(perm ? {por: 'admin', pend: false, rech: true, perm: true} : {por: 'admin', pend: false, rech: true})); } catch (_) {}
}
/* El teléfono dejó de ser Administrador de Calidad con parámetros sin enviar: internet ya no los va a aceptar. Se descartan
   (no quedan como «confirmados» solo en este teléfono), sus fichas se recalifican y se bajan los de internet.
   Con el PIN del administrador no se descartan: esperan la clave del panel, como siempre. */
function calParSinPermiso() {
  const m = calParMeta(); if (!m || !m.pend || calParAdm()) return false;
  calParDescartar(m, true); try { localStorage.removeItem(CAL_PAR_KEY); } catch (_) {}
  const todas = calTodas(); let n = 0;
  todas.forEach(e => { if (e.fmt && FICHAS[e.fmt] && e.parSin !== false) { calRecalificar(e); n++; } });
  if (n) calGuardarTodas(todas);
  if (typeof calRepintarCapa === 'function') calRepintarCapa();
  calParNube(true, true); return true;
}
function calParGuardar(g, t, pend) {
  // base: la hora de los parámetros de internet que tenía el teléfono al cambiarlos (no se pisan otros más nuevos).
  // lote: identifica la tanda de cambios pendientes (del primer cambio sin subir).
  const ant = calParMeta(), sigue = !!(pend && ant && ant.pend), base = pend ? (sigue ? ant.base || null : ant && ant.t || null) : null;
  const meta = {t, por: 'admin', pend: !!pend, base}; if (pend) meta.lote = sigue && ant.lote || t;
  try { localStorage.setItem(CAL_PAR_KEY, JSON.stringify(g)); localStorage.setItem(CAL_PAR_META, JSON.stringify(meta)); }
  catch (_) { toast('No se pudieron guardar los parámetros en el teléfono.', {tipo: 'mal'}); return -1; }
  const todas = calTodas(); let n = 0;
  todas.forEach(e => { if (e.fmt && FICHAS[e.fmt] && e.parSin !== false) { calRecalificar(e); n++; } }); // las calificadas con valores sin confirmar pasan a los confirmados
  return n && !calGuardarTodas(todas) ? 0 : n;
}
const calParClave = () => { try { return localStorage.getItem(CLAVE_PANEL) || ''; } catch (_) { return ''; } };
/* Quién puede enviar parámetros a internet: el teléfono Administrador de Calidad (sin clave: internet revisa su permiso)
   o el administrador que ya entró al panel de Usuarios con la clave. Con el PIN pero sin la clave se guardan en el teléfono y esperan. */
const calParRol = () => typeof calAdmRol === 'function' && calAdmRol();
const calParAdm = () => (typeof adminOk === 'function' && adminOk()) || calParRol();
const calParClaveEnv = () => typeof adminOk === 'function' && adminOk() ? calParClave() : '';
const calParPuedeSubir = () => calParRol() || !!calParClaveEnv();
/* Sube los parámetros que guardó el administrador. Devuelve 'ok', 'luego' (sin internet), 'v11' (falta el script), 'clave',
   'permiso' (el teléfono ya no es Administrador de Calidad: lo pendiente se descarta), 'tope' (demasiados cambios en un día),
   'invalido' (internet no aceptó algún valor)
   o 'nueva' (en internet hay otros más nuevos, confirmados desde otro teléfono: no se pisan y se descarta lo pendiente). */
let _calParSubiendo = null;
const calParSubir = () => _calParSubiendo || (_calParSubiendo = calParSubirYa().finally(() => { _calParSubiendo = null; }));
async function calParSubirYa() {
  const m = calParMeta(); if (!m || !m.pend) return 'ok';
  const clave = calParClaveEnv();
  if (!calParPuedeSubir()) return 'clave';
  if (!nubeLista() || !navigator.onLine) return 'luego';
  const g = calParGuardados(), enviado = JSON.stringify(g);
  try {
    const t = await nubeRpc('admin_calidad_param', {p_clave: clave, p_param: g, p_base: m.base || null, p_id: idDispositivo()});
    const a = calParMeta();
    // Si mientras subía lo pendiente dejó de existir (se descartó al perder el permiso, o llegaron otros de internet),
    // no se escribe nada: manda lo que quedó en el teléfono.
    if (!a || !a.pend) return a && a.perm ? 'permiso' : 'ok';
    // Si mientras subía se guardó otro cambio, se sube también (con esta subida como base).
    if (a && a.pend && (a.t !== m.t || JSON.stringify(calParGuardados()) !== enviado)) {
      try { localStorage.setItem(CAL_PAR_META, JSON.stringify(Object.assign({}, a, {base: t || a.base || null}))); } catch (_) {}
      return calParSubirYa();
    }
    try { localStorage.setItem(CAL_PAR_META, JSON.stringify({t: t || m.t, por: 'admin', pend: false, base: null})); } catch (_) {}
    return 'ok';
  } catch (e) {
    const s = String((e && e.message) || '');
    if (/PGRST202|could not find the function|does not exist|HTTP 404/i.test(s)) return 'v11';
    if (/más nuevos/i.test(s)) { calParDescartar(calParMeta() || m); return 'nueva'; }
    if (/clave incorrecta/i.test(s)) { try { localStorage.removeItem(CLAVE_PANEL); } catch (_) {} return 'clave'; } // como el panel de Usuarios: se vuelve a pedir
    // Le quitaron el permiso: lo pendiente se descarta (calParSinPermiso). Con el PIN del administrador no: espera la clave.
    if (/sin permiso/i.test(s)) { if (typeof aplicarCalAdm === 'function') aplicarCalAdm(false); return (calParMeta() || {}).pend ? 'clave' : 'permiso'; }
    if (/demasiados cambios/i.test(s)) return 'tope';
    if (/no válidos/i.test(s)) return 'invalido';
    return 'luego';
  }
}
/* Con el aviso de uso (cada 10 minutos como mucho): baja los parámetros confirmados si son más nuevos que los del teléfono,
   o sube los del administrador si quedaron pendientes. */
let _calParT = 0;
async function calParNube(forzar = false, rechazo = false) {
  if (!calidadOk() || !nubeLista() || !navigator.onLine || (!forzar && Date.now() - _calParT < 600000)) return;
  _calParT = Date.now();
  let m = calParMeta(), rech = rechazo || !!(m && m.rech); const perm = !!(m && m.perm);
  if (m && m.pend && calParPuedeSubir()) { // lo del administrador manda hasta que se sube
    const r = await calParSubir(); if (r !== 'nueva') return;
    rech = true; m = calParMeta();
  }
  // Sin sesión de administrador (o sin la clave) lo pendiente se queda pendiente, hasta que se suba o lo reemplacen
  // unos confirmados después de los que el teléfono tenía cuando se cambiaron (base).
  let r; try { r = await nubeRpc('calidad_param_leer', {p_id: idDispositivo()}, 8000); } catch (_) { return; }
  if (JSON.stringify(calParMeta()) !== JSON.stringify(m)) return; // el administrador guardó mientras tanto: lo suyo manda
  const ref = m && (m.pend ? m.base : m.t);
  // Descartó lo suyo al perder el permiso y en internet no hay parámetros: vuelve a los valores de partida, sin confirmar
  if (m && m.perm && !m.pend && (!r || !r.t)) { try { localStorage.removeItem(CAL_PAR_META); } catch (_) {} return; }
  if (!r || !r.t || !r.param || typeof r.param !== 'object' || (ref && new Date(ref) >= new Date(r.t))) return;
  if (m && m.pend && r.mio) return; // lo de internet lo subió este teléfono (la respuesta no llegó): lo pendiente se sube después
  if (m && m.pend) { calParDescartar(m); rech = true; }
  const n = calParGuardar(calParLimpio(r.param), r.t, false); if (n < 0) return;
  calRepintarCapa(); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal();
  const nf_ = n > 0 ? `: ${n} ficha${n === 1 ? '' : 's'} recalificada${n === 1 ? '' : 's'}` : '';
  if (rech && perm) toast(`Este teléfono ya no es Administrador de Calidad: los parámetros que no había enviado se descartaron y se usan los de internet${nf_}.`, {tipo: 'mal', ms: 9000});
  else if (rech) toast(`En internet había parámetros de calidad más nuevos, confirmados desde otro teléfono: se usan esos y no los que este teléfono no había subido${nf_}. Revíselos en Parámetros de calidad.`, {tipo: 'mal', ms: 9000});
  else toast(`Llegaron los parámetros de calidad confirmados por el administrador${nf_}.`, {tipo: 'bien'});
}
/* Historial de cambios de los parámetros (v12): quién los guardó, cuándo y qué valores cambió. Lo ven el administrador
   y los Administradores de Calidad. Lo que llega de internet se limpia (solo números) y los nombres se escapan. */
const calParTxtV = (v, u) => v === null || v === undefined ? 'sin meta' : nf.format(v) + (u ? ' ' + u : '');
function calParDif(nuevo, viejo) {
  const out = [], val = (g, f, p) => g && g[f] && p.k in g[f] ? g[f][p.k] : p.d;
  Object.keys(FICHA_PAR).forEach(f => FICHA_PAR[f].forEach(p => { const a = val(viejo, f, p), b = val(nuevo, f, p);
    if (a !== b) out.push(`<li><span>${esc(FICHAS[f].t)} · ${esc(p.t)}</span><b>${esc(calParTxtV(a, p.u))} → ${esc(calParTxtV(b, p.u))}</b></li>`); }));
  return out;
}
async function abrirParHist() {
  const volver = `<div class="acciones"><button type="button" class="btn sec" id="parHistVolver">${ico('chevLeft')} Volver a Parámetros</button></div>`;
  const pinta = h => { if (!$('parHistCaja')) return; $('parHistCaja').innerHTML = h; };
  abrirHoja('Historial de parámetros', `<div id="parHistCaja"><p class="pie">Buscando el historial en internet…</p></div>${volver}`, 'alta');
  $('parHistVolver').onclick = () => abrirParCal();
  if (!navigator.onLine) return pinta('<p class="nota est-medio">Sin internet: el historial se consulta en línea.</p>');
  let h;
  try { h = await nubeRpc('calidad_param_hist_leer', {p_id: idDispositivo(), p_clave: calParClaveEnv()}, 10000); }
  catch (e) { const s = String((e && e.message) || '');
    return pinta(`<p class="nota est-medio">${/PGRST202|could not find the function|does not exist|HTTP 404/i.test(s) ? 'Falta ejecutar el script v12 en Supabase para guardar el historial.' : /sin permiso|clave incorrecta/i.test(s) ? 'Este teléfono no tiene permiso para ver el historial.' : 'No se pudo consultar el historial. Revise la señal e intente de nuevo.'}</p>`); }
  h = (Array.isArray(h) ? h : []).filter(x => x && x.t && x.param && typeof x.param === 'object').map(x => ({t: x.t, nombre: String(x.nombre || 'Sin nombre').slice(0, 60), rol: x.via === 'rol', clave: x.via === 'clave', cod: /^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(x.cod || '') ? x.cod : '', mio: x.mio === true, g: calParLimpio(x.param)}));
  if (!h.length) return pinta('<p class="vacio">Todavía no hay cambios registrados. Los cambios quedan anotados desde ahora.</p>');
  pinta(`<p class="pie">Del más reciente al más antiguo. Cada cambio muestra el valor anterior → el nuevo.</p>` + h.map((x, i) => {
    const ant = h[i + 1], d = ant ? calParDif(x.g, ant.g) : h.length < 30 ? calParDif(x.g, null) : null, f = new Date(x.t);
    const cuando = isNaN(f) ? '' : f.toLocaleString('es-NI', {day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'});
    return `<div class="par-hist"><b>${esc(cuando)}</b><small>${x.clave ? 'Administrador · con la clave del panel' : `${esc(x.nombre)}${x.rol ? ' · Adm. de Calidad' : ''}${x.cod ? ` · código ${x.cod}` : ''}`}${x.mio ? ' · este teléfono' : ''}${!ant && d ? ' · respecto a los valores de partida' : ''}</small>${d === null ? '' : d.length ? `<ul>${d.join('')}</ul>` : '<p class="pie">Confirmó los mismos valores.</p>'}</div>`; }).join(''));
}
function abrirParCal() {
  const adm = calParAdm(), m = calParMeta(), conf = calParConf(), d = adm ? '' : ' disabled';
  const fechaM = conf ? fechaCorta(fechaLocalTxt(new Date(m.t))) : '';
  const pend = !conf || !m.pend ? '' : adm && calParPuedeSubir() ? ' Todavía no se subieron a internet: se suben solos cuando haya señal.' : adm ? ' Todavía no se subieron a internet: entre al panel de Usuarios con la clave para enviarlos.' : ' Todavía no se subieron a internet.';
  const rech = m && m.rech && m.perm && !calParRol() ? `<p class="nota est-medio">${ico('alert')} <span><b>Los que guardó en este teléfono no se enviaron:</b> este teléfono ya no es Administrador de Calidad. Se usan los de internet, que se bajan solos cuando haya señal.</span></p>`
    : m && m.rech ? `<p class="nota est-medio">${ico('alert')} <span><b>Los que guardó en este teléfono no se enviaron:</b> en internet hay otros más nuevos, confirmados desde otro teléfono. Se bajan solos cuando haya señal; después revíselos y vuelva a guardar si hace falta.</span></p>` : '';
  const estado = rech || (conf ? `<p class="nota est-bien">${ico('check')} <span><b>Confirmados por el administrador el ${esc(fechaM)}.</b>${pend}</span></p>`
    : `<p class="nota est-medio">${ico('alert')} <span><b>Valores de partida, sin confirmar.</b> Los instructivos no traen los valores (el de siembra remite a «los parámetros indicados por la gerencia agrícola»): son los de la app hasta que el administrador los revise y los guarde.</span></p>`);
  abrirHoja('Parámetros de calidad', `${estado}<p class="pie">Cada resultado de una ficha se compara con su parámetro (cumple o no cumple) y la ficha se califica con el % de parámetros que cumplen. Un parámetro vacío no se califica: el dato queda informativo.${adm ? '' : ' <b>Solo el administrador o un Administrador de Calidad puede cambiarlos.</b>'}</p>
    ${Object.keys(FICHAS).map(k => { const P = calPar(k); return `<h4>${esc(FICHAS[k].t)}</h4><div class="f-pars">${FICHA_PAR[k].map(p => `<label class="f-parf"><span>${esc(p.t)} <i>${esc(p.u)}</i></span><input type="text" inputmode="decimal" autocomplete="off" data-pf="${k}" data-pk="${p.k}" data-def="${p.d === null ? '' : p.d}" value="${P[p.k] === null || P[p.k] === undefined ? '' : P[p.k]}" placeholder="sin meta"${d}></label>`).join('')}</div>`; }).join('')}
    ${adm ? `<div class="acciones"><button type="button" class="btn pri" id="parGuardar">${ico('check')} Guardar y confirmar</button><button type="button" class="btn ter" id="parDef">Poner los valores de partida</button></div><p class="pie">«Poner los valores de partida» solo llena las casillas: no se guarda hasta tocar «Guardar y confirmar».</p>${calParPuedeSubir() && nubeLista() ? `<button type="button" class="btn ter ancho" id="parHist">${ico('clock')} Historial de cambios</button>` : ''}` : ''}`, 'alta');
  if (!adm) return;
  // El historial reemplaza esta hoja: si hay casillas cambiadas sin guardar, pregunta antes de perderlas.
  const escrito = () => [...document.querySelectorAll('#hojaBody input[data-pf]')].some(i => { const v = calPar(i.dataset.pf)[i.dataset.pk]; return i.value.trim() !== (v === null || v === undefined ? '' : String(v)); });
  if ($('parHist')) $('parHist').onclick = async () => { if (escrito() && !await preguntar('¿Ver el historial sin guardar?', 'Cambió casillas y no las ha guardado: al abrir el historial se pierden.', 'Ver historial', 'Seguir aquí')) return; abrirParHist(); };
  const g0 = JSON.stringify(calParGuardados()); // los valores que muestra la hoja
  $('parDef').onclick = () => { document.querySelectorAll('#hojaBody input[data-pf]').forEach(i => { i.value = i.dataset.def; }); toast('Casillas con los valores de partida: revise y toque «Guardar y confirmar».'); };
  $('parGuardar').onclick = async () => {
    if (!calParAdm()) { toast('Este teléfono ya no puede cambiar los parámetros de calidad.', {tipo: 'mal'}); return abrirParCal(); } // le quitaron el permiso con la hoja abierta
    const g = {}; let mal = '';
    document.querySelectorAll('#hojaBody input[data-pf]').forEach(i => { const v = i.value.trim(), n = calNum(v); if (v && n === null && !mal) mal = `«${i.closest('label').querySelector('span').textContent.trim()}» no es un número.`; (g[i.dataset.pf] || (g[i.dataset.pf] = {}))[i.dataset.pk] = n; });
    mal = mal || calParValidar(g); if (mal) { toast(mal, {tipo: 'mal'}); return; }
    // Si mientras editaba llegaron otros de internet (o se descartaron los pendientes), la hoja muestra valores viejos: no se pisan.
    // Que este mismo teléfono termine de subir los suyos no cambia los valores: eso no frena el guardado.
    const a = calParMeta();
    if (JSON.stringify(calParGuardados()) !== g0 || (a && a.rech && !(m && m.rech))) { toast('Mientras editaba cambiaron los parámetros de calidad (llegaron otros de internet): revíselos y vuelva a guardar.', {tipo: 'mal', ms: 9000}); return abrirParCal(); }
    const otras = calTodas().filter(e => e.fmt && FICHAS[e.fmt] && e.parSin === false).length;
    if (calParGuardar(g, new Date().toISOString(), true) < 0) return;
    const lote = (calParMeta() || {}).lote;
    if (otras && await preguntar('¿Recalificar también las fichas ya confirmadas?', `${otras} ficha${otras === 1 ? '' : 's'} de este teléfono se calificaron con parámetros confirmados antes. Las que tenían valores sin confirmar ya se recalificaron.`, 'Recalificar', 'Dejarlas')) {
      const todas = calTodas(); todas.forEach(e => { if (e.fmt && FICHAS[e.fmt]) calRecalificar(e); }); calGuardarTodas(todas);
    }
    calRepintarCapa(); cerrarHoja(); renderCalidad();
    // Mientras estaba abierta la pregunta, el envío en segundo plano pudo encontrar otros más nuevos y descartar estos.
    const r = lote && _calParRech === lote ? 'nueva' : await calParSubir();
    if (r === 'nueva') { toast('No se enviaron: en internet hay parámetros más nuevos, confirmados desde otro teléfono. Se bajan esos; revíselos y vuelva a guardar si hace falta.', {tipo: 'mal', ms: 9000}); return calParNube(true, true); }
    toast(r === 'ok' ? 'Parámetros confirmados y enviados a los teléfonos.' : r === 'v11' ? 'Parámetros guardados en este teléfono (falta ejecutar el script v11 en Supabase para enviarlos).' : r === 'clave' ? 'Parámetros guardados en este teléfono; no se enviaron: vuelva a entrar al panel de Usuarios con la clave.' : r === 'permiso' ? 'No se guardaron: este teléfono ya no es Administrador de Calidad. Se siguen usando los parámetros de internet.' : r === 'invalido' ? 'Parámetros guardados en este teléfono, pero internet no aceptó algún valor: revíselos y vuelva a guardar.' : r === 'tope' ? 'Parámetros guardados en este teléfono. Hoy ya se enviaron 20 cambios desde aquí: se enviarán solos mañana.' : 'Parámetros guardados; se enviarán a los teléfonos cuando haya internet.', {tipo: r === 'ok' ? 'bien' : 'medio'});
  };
}

/* ── Toques y escritura en la pestaña ── */
function calUbicar(b, sk) { calUbicarFila(b, calFila(b, sk)); }
/* Muestra rápida (metros vacíos): el valor que se agrega o se corrige. Devuelve el aviso, o '' si sirve. */
function calRapErr(b, v, largo = despLargo(null, b.cab)) {
  if (v === null || v < 0) return 'Anote los metros vacíos de la muestra (0 si no hay).';
  if (v > 0 && v < 1) return 'Solo se suman los espacios vacíos de 1 m o más: anote 0 si no hay ninguno.';
  return v > largo ? `Una muestra de ${nf.format(largo)} m no puede tener más de ${nf.format(largo)} m vacíos.` : '';
}
/* Largo de una muestra que se corrige a mano: entre 5 y 300 m. */
const calLargoErr = x => x === null || !(x >= 5 && x <= 300) ? 'El largo de la muestra va de 5 a 300 m.' : '';
/* Identificador de cada muestra nueva: no cambia aunque se quiten otras (sirve para juntar muestras de varios teléfonos). */
const calSid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6).padEnd(4, '0');
/* La muestra que se está corrigiendo (b.eRap): por su identificador; las de versiones anteriores, por su lugar. */
function calRapIdx(b, sk) { const e = b && b.eRap, rows = (b && b.est[sk]) || []; if (!e || e.sk !== sk) return -1; if (e.sid) return rows.findIndex(r => r && r.sid === e.sid); return rows[e.i] ? e.i : -1; }
/* Número que se ve: en equipo, la letra del teléfono y su número («B3»); si no, el lugar. */
/* Muestra de otro teléfono: solo mientras el responsable tiene el equipo abierto (después se corrige como cualquiera). */
const calRem = (b, r) => !!(r && r.rem && b && b.comp && b.comp.rol === 'lider');
const calRapN = (b, r, i) => b && (b.comp || b.tard) && r && r.de && r.o ? r.de + r.o : String(i + 1);
const calRapSig = (b, rows) => b && b.comp ? b.comp.letra + ((b.comp.o || 0) + 1) : String(rows.length + 1);
/* Agregar una muestra: solo dentro del lote, con su ubicación. Lo escrito sin agregar queda guardado (rapPend). */
function calRapAdd(sk, valor) {
  const b = calB, sec = calSec(b, sk), inp = document.querySelector(`#tabCalidad input[data-rap="${sk}"]`), txt = valor !== undefined ? valor : inp ? inp.value : (b.rapPend || {})[sk];
  const v = calNum(txt), c = sec.grupos[0].campos[0], rows = b.est[sk] || (b.est[sk] = []);
  // Una muestra medida con GPS que empezó dentro del lote se agrega aunque su final quede en la orilla (queda en el medio del tramo).
  const m = sec.medir && typeof medDe === 'function' && medDe(b, sk), med = m && m.est === 'llego' ? m : null;
  if (calBloq(b) && !med) { toast('Las muestras se agregan dentro del lote, con su ubicación. Lo anotado queda guardado sin agregar.', {tipo: 'mal'}); return false; }
  const err = calRapErr(b, v, med ? med.largo : sec.medir && typeof plLargoAqui === 'function' ? plLargoAqui(b) : undefined); if (err) { toast(err, {tipo: v === null ? '' : 'mal'}); if (inp) inp.focus(); return false; }
  if (rows.length >= (sec.max || 40)) { toast(`Ya tiene ${sec.max || 40} ${calVarios(sec.uno)}.`); return false; }
  const f = calFix(), fila = {v: {[c.k]: String(v)}, t: Date.now(), sid: calSid()};
  if (b.comp) Object.assign(fila, {de: b.comp.letra, o: b.comp.o = (b.comp.o || 0) + 1}); // en equipo: «B3» (letra del teléfono y su número)
  if (med) Object.assign(fila, medFila(b, med)); else if (f) Object.assign(fila, f, {ge: calGeoDe(b).est});
  if (!med && sec.medir && typeof plLargoAqui === 'function') { const lg = plLargoAqui(b); if (lg !== despLargo(null, b.cab)) fila.largo = lg; } // con cinta en un tablón de surcos cortos: su largo
  rows.push(fila);
  if (med) medTerminar(b);
  if (b.rapPend) delete b.rapPend[sk];
  calGuardarBor(); pintarFormCal();
  const n = document.querySelector(`#tabCalidad input[data-rap="${sk}"]`); if (n && !n.disabled) n.focus({preventScroll: true});
  return true;
}
/* Corregir una muestra ya agregada: cambia el valor en cualquier lugar; su ubicación no cambia. */
function calRapGuardar(sk) {
  const b = calB, sec = calSec(b, sk), rows = b.est[sk] || [], i = calRapIdx(b, sk); if (!sec || !rows[i] || calRem(b, rows[i])) return;
  const c = sec.grupos[0].campos[0], inp = document.querySelector(`#tabCalidad input[data-rapedit="${sk}"]`), v = calNum(inp ? inp.value : b.eRap.v);
  const il = document.querySelector(`#tabCalidad input[data-raplargo="${sk}"]`), lg0 = sec.medir ? despLargo(rows[i], b.cab) : null, lg = sec.medir ? calNum(il ? il.value : b.eRap.l !== undefined ? b.eRap.l : lg0) : null;
  if (sec.medir) { const el = calLargoErr(lg); if (el) { toast(el, {tipo: 'mal'}); if (il) il.focus(); return; } }
  const err = calRapErr(b, v, sec.medir ? lg : undefined);
  if (err) { toast(err, {tipo: v === null ? '' : 'mal'}); if (inp) inp.focus(); return; }
  const antes = rows[i].v[c.k]; rows[i].v[c.k] = String(v); if (sec.medir && lg !== lg0) rows[i].largo = lg; delete b.eRap; calGuardarBor(); pintarFormCal();
  const cambios = [String(antes) === String(v) ? '' : `${antes} → ${v} ${c.u}`, sec.medir && lg !== lg0 ? `largo ${nf.format(lg0)} → ${nf.format(lg)} m` : ''].filter(Boolean);
  const nn = calRapN(b, rows[i], i); toast(cambios.length ? `${sec.uno} ${nn}: ${cambios.join(' · ')}.` : `${sec.uno} ${nn} sin cambios.`, {tipo: 'bien'});
}
/* Deshacer en el formulario: deshace solo esa operación (vuelve el punto, la muestra o el producto a su lugar, o los datos
   de la estación), sin tocar lo que se escribió o las fotos que llegaron después. */
function calDeshacerOp(id, fn) {
  return () => { const b = calBorVivo(id); if (!b) { toast('Esa evaluación ya no está en curso.'); return; }
    fn(b);
    if (b === calB) { calGuardarBor(); if (calVista === 'form' && document.body.dataset.tab === 'calidad') { pintarFormCal(); pintarPasosCal(); } } else { b.mod = Date.now(); calBorEscribir(); } // más nueva: la otra ventana la toma
    toast('Listo: se deshizo.', {tipo: 'bien'}); };
}
/* Vuelve a poner una fila quitada en su lugar (si no volvió ya: misma hora de toma). Da el lugar donde quedó, o -1. */
const calMeter = (xs, i, x) => { if (x.t && xs.some(y => y && y.t === x.t)) return -1; const j = Math.min(i, xs.length); xs.splice(j, 0, x); return j; };
/* Deshacer «quitar punto»: si se está corrigiendo un punto que sigue, su número sube con él. */
const calMeterPt = (i, x) => y => { const j = calMeter(y.puntos, i, x); if (j >= 0 && typeof y.ePt === 'number' && y.ePt >= j) y.ePt++; };
const calGuardarFil = () => { try { localStorage.setItem('casur_calidad_fil', JSON.stringify(calFil)); } catch (_) {} };
function enlazarCal(el) {
  el.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (typeof qtClic === 'function' && calVista === 'lista' && qtClic(t)) return;
    if (t.dataset.rep && typeof repClic === 'function') return repClic(t); // reporte gerencial (calrep.js)
    if (t.dataset.vista) { calTabV = t.dataset.vista; return pintarListaCal(); }
    if (t.dataset.agk !== undefined && $('calLista') && $('calLista').contains(t)) { _calAbre.has(t.dataset.agk) ? _calAbre.delete(t.dataset.agk) : _calAbre.add(t.dataset.agk); $('calLista').innerHTML = calListaAgrHtml(calFiltradas()); return; }
    if (t.dataset.calagr) { calFil.agr = CAL_AGR.some(x => x[0] === t.dataset.calagr) ? t.dataset.calagr : 'labor'; calGuardarFil(); return pintarListaCal(); }
    if (t.dataset.calres !== undefined) { calFil.res = t.dataset.calres; calGuardarFil(); return pintarListaCal(); }
    if (t.dataset.qct && typeof qcTardeClic === 'function') return qcTardeClic(t); // muestras del equipo que llegaron tarde (calcomp.js)
    if (t.id === 'calAqui') return abrirCalLote(t.dataset.cod);
    if (t.id === 'calMapa') return mostrarTab('mapa');
    if (t.dataset.borir) return calAbrirBor(t.dataset.borir);
    if (t.dataset.bordesc) return descartarEvalCal(t.dataset.bordesc);
    if (t.id === 'calPapel') return abrirPapelCal();
    if (['calXl', 'calPdf', 'calWa', 'calKmz', 'calZip'].includes(t.id) || t.dataset.calexp) { if (calRepOcupado()) return; }
    if (['calBase', 'calXl', 'calPdf', 'calWa', 'calKmz', 'calZip'].includes(t.id) || t.dataset.calexp) { if (!calAdminOk()) return; } // los informes del período son solo del administrador
    if (t.id === 'calBase') return calBaseDialogo(false);
    if (t.id === 'calXl') return excelCalidad();
    if (t.id === 'calPdf') return calConEspera(t, () => pdfCalidad());
    if (t.id === 'calWa') return calConEspera(t, () => calEnviarWa());
    if (t.id === 'calKmz') return calConEspera(t, () => kmzCalidad());
    if (t.id === 'calZip' || t.dataset.calexp) return zipCalidad();
    if (t.id === 'calPar') return abrirParCal();
    if (t.dataset.seg) { const [id, k] = t.dataset.seg.split('|'); return seguimientoCal(id, k); }
    if (t.dataset.nueva) return calNuevaPend(t.dataset.nueva);
    if (t.classList.contains('cal-fila')) return abrirEvalCal(t.dataset.id);
    if (t.dataset.gpson) { if (typeof iniciarGps === 'function') iniciarGps(false); return; }
    const b = calB; if (!b || calVista !== 'form') return;
    if (t.id === 'calAtras') { calSalirPaso(); calCerrarBor(); calVista = 'lista'; calTabV = 'pend'; renderCalidad(); el.scrollTop = 0; return; }
    if (t.dataset.nav) return calMover(Number(t.dataset.nav));
    if (t.dataset.paso !== undefined) { calSalirPaso(); return calIrPaso(Number(t.dataset.paso)); }
    if (t.id === 'calPill') { calSalirPaso(); return calIrPaso(99); }
    if (t.id === 'calPtGuardar') { if (guardarPuntoCal()) { pintarFormCal(); const h = el.querySelector('.cal-act'); if (h) h.scrollIntoView({block: 'center'}); toast(`Punto ${b.puntos.length} guardado.`, {tipo: 'bien'}); } return; }
    if (t.dataset.quitar !== undefined) { const i = Number(t.dataset.quitar);
      if (await preguntar(`¿Quitar el punto ${i + 1}?`, b.puntos[i] && b.puntos[i].lat ? 'Se quitan sus mediciones y su ubicación.' : '', 'Quitar', 'Cancelar')) { const [x] = b.puntos.splice(i, 1); delete b.ePt; delete b.ePtV; calGuardarBor(); pintarFormCal();
        if (x) toast(`Punto ${i + 1} quitado.`, {accion: 'Deshacer', alAccion: calDeshacerOp(b.id, calMeterPt(i, x))}); } return; }
    if (t.dataset.editpt !== undefined) { b.ePt = Number(t.dataset.editpt); b.ePtV = calClon((b.puntos[b.ePt] || {}).v || {}); calGuardarBor(); pintarFormCal(); const c = el.querySelector('.f-edita'); if (c) c.scrollIntoView({block: 'center'}); return; }
    if (t.id === 'calPtListo') { const i = b.ePt, p = b.puntos[i];
      if (p && !Object.values(p.v || {}).some(calHay)) { const x = calClon(Object.assign({}, p, {v: b.ePtV || p.v})); // Deshacer lo devuelve con lo que tenía antes de corregirlo
        if (!await preguntar(`El punto ${i + 1} quedó sin mediciones`, '¿Quitarlo de la evaluación?', 'Quitarlo', 'Seguir corrigiendo')) return;
        b.puntos.splice(i, 1); delete b.ePt; delete b.ePtV; calGuardarBor(); pintarFormCal(); toast(`Punto ${i + 1} quitado.`, {accion: 'Deshacer', alAccion: calDeshacerOp(b.id, calMeterPt(i, x))}); return; }
      delete b.ePt; delete b.ePtV; calGuardarBor(); pintarFormCal(); if (p) toast(`Punto ${i + 1} corregido.`, {tipo: 'bien'}); return; }
    if (t.id === 'calFin') return terminarEvalCal();
    if (t.id === 'calDesc') return descartarEvalCal();
    if (t.id === 'calSegQuitar') return quitarSegCal();
    if (t.dataset.ir !== undefined) return calIrEst(t.dataset.sec, Number(t.dataset.ir)); // otra estación: la que se deja queda con su GPS
    if (t.dataset.limpiar) { const sk = t.dataset.limpiar, sec = calSec(b, sk), i = b.cur[sk] || 0;
      const r = b.est[sk][i] || {}, antes = calClon(r);
      if (await preguntar(`¿Borrar los datos de la ${sec.uno.toLowerCase()} ${i + 1}?`, r.lat ? 'Su ubicación se conserva: es la que se tomó en el lote.' : '', 'Borrar', 'Cancelar')) {
        // La ubicación es la que se tomó en el lote: borrar los datos no la cambia.
        b.est[sk][i] = Object.assign({v: {}}, ...['lat', 'lng', 'acc', 't', 'ge', '_ant'].filter(k => r[k] !== undefined).map(k => ({[k]: r[k]})));
        calGuardarBor(); pintarFormCal(); toast(`Datos de la ${sec.uno.toLowerCase()} ${i + 1} borrados.`, {accion: 'Deshacer', alAccion: calDeshacerOp(b.id, y => { const rs = y.est[sk] || (y.est[sk] = []); rs[i] = Object.assign({}, antes, {v: Object.assign({}, antes.v, (rs[i] || {}).v)}); })}); } return; }
    if (t.dataset.todo) { // solo llena lo que está vacío: lo ya marcado no se pisa
      const sec = calSec(b, t.dataset.todo), otros = sec.campos.filter(c => calHay(b.cab[c.k]) && b.cab[c.k] !== sec.todo), puestos = [];
      sec.campos.forEach(c => { if (!calHay(b.cab[c.k])) { b.cab[c.k] = sec.todo; puestos.push(c.k); } }); const n = puestos.length; calGuardarBor(); pintarFormCal();
      const des = calDeshacerOp(b.id, y => puestos.forEach(k => { if (y.cab[k] === sec.todo) delete y.cab[k]; })); // los que se cambiaron después se dejan
      if (n || otros.length) toast(`${n} marcado${n === 1 ? '' : 's'} «${sec.todo}»${otros.length === 1 ? '; 1 con otra respuesta se dejó como estaba' : otros.length ? `; ${otros.length} con otra respuesta se dejaron como estaban` : ''}.`, n ? {accion: 'Deshacer', alAccion: des} : {});
      return; }
    if (t.dataset.util) return abrirUtilCal(t.dataset.util, t.dataset.f, t.dataset.s);
    if (t.dataset.prodadd) { b.cab.prods = herbFilas(b).concat([{n: '', d: '', u: ''}]); calGuardarBor(); pintarFormCal();
      const xs = document.querySelectorAll('#tabCalidad input[data-pk="n"]'); if (xs.length) xs[xs.length - 1].focus(); return; }
    if (t.dataset.prodx !== undefined) { const i = Number(t.dataset.prodx), xs = herbFilas(b).slice(), p = xs[i] || {};
      const con = (p.n || '').trim() || calHay(p.d), quitado = calClon(p);
      if (con && !await preguntar(`¿Quitar ${(p.n || '').trim() || `el producto ${i + 1}`}?`, '', 'Quitar', 'Cancelar')) return;
      xs.splice(i, 1); b.cab.prods = xs; calGuardarBor(); pintarFormCal(); pintarPasosCal();
      if (con) toast(`${(p.n || '').trim() || 'Producto'} quitado.`, {accion: 'Deshacer', alAccion: calDeshacerOp(b.id, y => { const ps = (Array.isArray(y.cab.prods) ? y.cab.prods : []).slice(); ps.splice(Math.min(i, ps.length), 0, quitado); y.cab.prods = ps; })}); return; }
    if (t.closest('[data-medacc]') && typeof medClic === 'function') return medClic(t.closest('[data-medacc]'));
    if (t.closest('[data-plan]') && typeof plClic === 'function') return plClic(t.closest('[data-plan]'));
    if (t.dataset.rapadd) return calRapAdd(t.dataset.rapadd);
    if (t.dataset.qc && typeof qcClic === 'function') return qcClic(t); // trabajar en equipo (calcomp.js)
    if (t.dataset.rapsel !== undefined) { const sk = t.dataset.sec, rows = b.est[sk] || [], i = t.dataset.sid ? rows.findIndex(r => r && r.sid === t.dataset.sid) : Number(t.dataset.rapsel), r = rows[i]; if (!r) return;
      if (typeof medDe === 'function' && medDe(b, sk)) return toast('Termine o cancele la medición con GPS para corregir otra muestra.');
      if (!r.sid) r.sid = calSid();
      if (calRapIdx(b, sk) === i) delete b.eRap; else b.eRap = {sk, sid: r.sid}; calGuardarBor(); pintarFormCal();
      const x = el.querySelector(`input[data-rapedit="${sk}"]`); if (x) { x.focus({preventScroll: true}); x.select(); } return; }
    if (t.dataset.rapsave) return calRapGuardar(t.dataset.rapsave);
    if (t.dataset.rapcancel) { delete b.eRap; calGuardarBor(); return pintarFormCal(); }
    if (t.dataset.rapx !== undefined) { const sk = t.dataset.sec, i0 = calRapIdx(b, sk), sec = calSec(b, sk), c = sec.grupos[0].campos[0], r = (b.est[sk] || [])[i0]; if (!r || calRem(b, r)) return;
      const nn = calRapN(b, r, i0);
      if (await preguntar(`¿Quitar la ${sec.uno.toLowerCase()} ${nn}?`, `Tiene ${r.v[c.k]} ${c.u} vacíos.${b.comp ? '' : ' Las que siguen cambian de número.'}`, 'Quitar', 'Cancelar')) {
        const i = (b.est[sk] || []).indexOf(r); if (i < 0) return; // mientras estaba abierta la pregunta pudieron llegar muestras del equipo
        const [x] = b.est[sk].splice(i, 1); delete b.eRap; calGuardarBor(); pintarFormCal();
        toast(`${sec.uno} ${nn} quitada.`, {accion: 'Deshacer', alAccion: calDeshacerOp(b.id, y => { const j = calMeter(y.est[sk] || (y.est[sk] = []), i, x); if (j >= 0 && y.eRap && y.eRap.sk === sk && y.eRap.i >= j) y.eRap.i++; })}); } return; }
    const op = t.closest('.f-op');
    if (op) { // opción de una ficha: tocar la elegida la quita
      const s = op.dataset.s, k = op.dataset.f;
      if (s !== 'c' && calBloq(b) && !calFilaAbierta(calFila(b, s.slice(2)))) return calAvisoBloq(b);
      const dest = s === 'c' ? b.cab : calFila(b, s.slice(2), true).v, v = dest[k] === t.dataset.v ? '' : t.dataset.v;
      if (v) dest[k] = v; else delete dest[k];
      if (s === 'c') b._def = (b._def || []).filter(x => x !== k); else calMarcarFila(el, b, s.slice(2));
      if (s === 'c' && k === 'unidad') { calGuardarBor(); return pintarFormCal(); } // cambia la unidad de los pesos
      op.querySelectorAll('button').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('activo', on); x.setAttribute('aria-pressed', on); });
      const c = calCampoDef(b, s, k), ok = c ? fOk(c, v, null) : null, cont = op.closest('.f-c');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      calGuardarBor(); return pintarResCal();
    }
    const seg = t.closest('.cal-op');
    if (seg) {
      const k = seg.dataset.k, dest = calDestVar(b, seg.dataset.s); if (!dest) return; const v = dest[k] === t.dataset.v ? '' : t.dataset.v;
      if (v) dest[k] = v; else delete dest[k];
      seg.querySelectorAll('button').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('activo', on); x.setAttribute('aria-pressed', on); });
      const vd = calSub(b.labor, b.sub).vars.find(x => x.k === k), ok = calCumple(vd, v), cont = seg.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      calGuardarBor(); pintarResCal();
    }
  });
  el.addEventListener('input', e => {
    const t = e.target, b = calB; if (!b) return;
    if (t.dataset.prod !== undefined) { // producto del herbicida: nombre, dosis o unidad
      const i = Number(t.dataset.prod), k = t.dataset.pk, xs = b.cab.prods = herbFilas(b).map(x => Object.assign({}, x)), p = xs[i] || (xs[i] = {n: '', d: '', u: ''});
      const antes = p.n; p[k] = k === 'd' ? t.value.trim() : t.value;
      if (k === 'n' && !p.uSel && (!p.u || p.u === herbUnidad(antes))) { p.u = herbUnidad(p.n); const u = el.querySelector(`select[data-prod="${i}"]`); if (u && [...u.options].some(o => o.value === p.u)) u.value = p.u; }
      if (k === 'u') p.uSel = true; // la unidad elegida a mano no cambia al escribir el nombre
      if (k === 'd') { const c = t.closest('.f-c'); if (calMalNum(p.d)) c.dataset.ok = '0'; else c.removeAttribute('data-ok'); }
      pintarPasosCal(); return calGuardarBorLuego();
    }
    if (t.dataset.f) { // campo de una ficha: va directo al borrador
      const s = t.dataset.s, k = t.dataset.f, c = calCampoDef(b, s, k);
      if (s !== 'c' && calBloq(b) && !calFilaAbierta(calFila(b, s.slice(2)))) { t.value = ''; return calAvisoBloq(b); }
      const dest = s === 'c' ? b.cab : calFila(b, s.slice(2), true).v, v = c && c.tipo === 'lote' ? t.value.trim().toUpperCase() : c && !c.tipo ? t.value.trim() : t.value; // los números, sin espacios
      if (v === '') delete dest[k]; else dest[k] = v;
      if (s === 'c') b._def = (b._def || []).filter(x => x !== k); else calMarcarFila(el, b, s.slice(2));
      const ok = c ? fOk(c, v, fichaPar(calCtx(b) || b)) : null, cont = t.closest('.f-c');
      if (cont) { if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0'; }
      pintarResCal(); return calGuardarBorLuego();
    }
    if (t.dataset.medotro && typeof MED !== 'undefined') { MED.otroTxt = t.value.trim(); return; }
    if (t.dataset.rap) { b.rapPend = b.rapPend || {}; if (t.value.trim()) b.rapPend[t.dataset.rap] = t.value.trim(); else delete b.rapPend[t.dataset.rap]; return calGuardarBorLuego(); }
    if (t.dataset.rapedit) { if (b.eRap) b.eRap.v = t.value.trim(); return calGuardarBorLuego(); }
    if (t.dataset.raplargo) { if (b.eRap) b.eRap.l = t.value.trim(); return calGuardarBorLuego(); }
    if (t.dataset.k && t.dataset.num) {
      const dest = calDestVar(b, t.dataset.s); if (!dest) return; const tv = t.value.trim(); if (tv === '') delete dest[t.dataset.k]; else dest[t.dataset.k] = tv;
      const vd = calSub(b.labor, b.sub).vars.find(x => x.k === t.dataset.k), ok = calOkUi(vd, t.value), cont = t.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      const cv = cont.querySelector('.cal-conv'); if (cv) cv.textContent = calNum(t.value) === null || calNum(t.value) < 0 ? '' : `= ${nf.format(calRed(calValor(vd, t.value)))} ${vd.uc}`;
      pintarResCal();
    } else if (t.id === 'calEval') b.evaluador = t.value;
    else if (t.id === 'calContr') { b.contratista = t.value; pintarPasosCal(); }
    else if (t.id === 'calInf') b.informado = t.value;
    else if (t.id === 'calObs') b.obs = t.value;
    else if (t.id === 'calFecha') { b.fecha = t.value; pintarResCal(); const enc = b.modo === 'seg' ? el.querySelector('.f-enc span:last-child') : null, pa = enc ? calPadre(b) : null; if (enc && pa && calVentanaTxt(b, pa)) enc.textContent = calVentanaTxt(b, pa); }
    else return;
    calGuardarBorLuego();
  });
  /* Intro: en la muestra rápida agrega; en los demás campos pasa al siguiente (o cierra el teclado en el último). */
  el.addEventListener('keydown', e => {
    const t = e.target; if (e.key !== 'Enter' || !t || t.tagName !== 'INPUT') return;
    if (t.dataset.medotro && typeof medOtro === 'function') { e.preventDefault(); return medOtro(); }
    if (t.dataset.rap) { e.preventDefault(); return calRapAdd(t.dataset.rap); }
    if (t.dataset.rapedit) { e.preventDefault(); return calRapGuardar(t.dataset.rapedit); }
    if (t.dataset.raplargo) { e.preventDefault(); return calRapGuardar(t.dataset.raplargo); }
    if (!t.closest('.q-cuerpo') || t.type === 'file') return;
    e.preventDefault();
    const xs = [...el.querySelectorAll('.q-cuerpo input:not([disabled]):not([type=file]), .q-cuerpo textarea')], n = xs[xs.indexOf(t) + 1];
    if (n) n.focus(); else t.blur();
  });
  el.addEventListener('change', async e => {
    const t = e.target;
    if (typeof qtCambio === 'function' && qtCambio(t)) return;
    if (t.id === 'calDias') { calFil.dias = Number(t.value); calGuardarFil(); return pintarListaCal(); }
    if (t.id === 'calFilLab') { calFil.labor = t.value; calGuardarFil(); return pintarListaCal(); }
    if (t.id === 'calFilZona') { calFil.zona = t.value; calFil.finca = ''; calGuardarFil(); return pintarListaCal(); }
    if (t.id === 'calFilFinca') { calFil.finca = t.value; calGuardarFil(); return pintarListaCal(); }
    if (t.dataset.foto !== undefined && t.files && t.files[0] && calB) {
      // La foto tarda en comprimirse: si mientras tanto la evaluación se guardó o se descartó, no se pega a otra.
      // Fuera del lote la foto no lleva coordenadas (no son las del lote). La que se reemplaza se borra solo si nada más la usa.
      const i = Number(t.dataset.foto), b0 = calB, fuera = calBloq(b0);
      try {
        const data = await comprimirFoto(t.files[0]), id = `${b0.id}_f${i}_${Date.now().toString(36)}`, f = fuera ? {} : calFix() || {};
        await fotoPut(Object.assign({id, codlote: codKey(b0.cod || ''), created_at: new Date().toISOString(), lat: f.lat || '', lng: f.lng || '', precision_m: f.acc || '', mime: 'image/jpeg', file_name: `calidad_${b0.cod || 'lote'}_${id}.jpg`, data_url: data}, fuera ? {fuera: true} : {}));
        const b = calBorVivo(b0.id); // la evaluación sigue en curso (abierta o en la lista)
        if (!b) { try { await fotoDel(id); } catch (_) {} toast('La foto terminó de procesarse después de cerrar la evaluación: no se agregó.', {tipo: 'mal'}); return; }
        const vieja = b.fotos[i]; b.fotos[i] = id;
        if (b === calB) calGuardarBor(); else { b.mod = Date.now(); calBorMapa()[b.id] = b; calBorEscribir(); }
        if (vieja) await calFotosSueltas([vieja]);
        if (calB === b && calVista === 'form' && document.body.dataset.tab === 'calidad') pintarFormCal();
      } catch (err) { toast('No se pudo guardar la foto: ' + err.message, {tipo: 'mal'}); }
    }
  });
}
/* Marca de «completo» de cada paso, sin redibujar el formulario. */
function pintarPasosCal() {
  const b = calB; if (!b) return;
  calPasos(b).forEach((p, n) => { const bt = document.querySelector(`#tabCalidad .q-pasos button[data-paso="${n}"]`); if (!bt) return; const inf = calPasoInfo(b, p), i = bt.querySelector('i');
    if (bt.classList.contains('ok') !== inf.ok) { bt.classList.toggle('ok', inf.ok); i.innerHTML = inf.ok ? ico('check') : String(n + 1); }
    const s = bt.querySelector('[data-pn]'); if (s) s.textContent = inf.n; });
}
/* La estación que recibe su primer dato toma la ubicación GPS y su número queda marcado. */
function calMarcarFila(el, b, sk) {
  const r = calFila(b, sk), i = b.cur[sk] || 0; if (!r) return;
  calUbicarFila(b, r);
  const chip = el.querySelector(`.f-chips button[data-sec="${sk}"][data-ir="${i}"]`); if (chip) chip.classList.toggle('con', filaCon(r));
  const n = el.querySelector(`[data-con="${sk}"]`), g = el.querySelector(`[data-gps="${sk}"]`); if (n) n.textContent = (b.est[sk] || []).filter(filaCon).length; if (g) g.innerHTML = calGpsTxt(r, false, calBloq(b));
}
/* Destino de una medición de las listas: el punto que se está anotando, el que se corrige o los datos de toda la evaluación. */
const calDestVar = (b, s) => s === 'u' ? b.unaVez : s === 'q' ? (b.puntos[b.ePt] || {}).v || null : b.actual;
/* Con la cerca cerrada no se empieza una estación: se avisa (sin borrar en silencio lo que se escribió). */
function calAvisoBloq(b) { const g = calGeoDe(b); toast(`${g.largo} Lo ya anotado se puede corregir aquí; una estación nueva se empieza dentro del lote.`, {tipo: 'mal', clave: 'calBloq'}); pintarFormCal(); }

/* ── Detalle de una evaluación guardada ── */
const calFueraHtml = e => e.fuera ? `<p class="nota est-medio">${ico('alert')} Hecha fuera del lote, como prueba del administrador: no se comprobó la ubicación.</p>` : '';
const fValTxt = (c, x, cab) => { if (!calHay(x)) return c.auto && cab && c.auto(cab) ? nf4(c.auto(cab)) + ' (calculado)' : ''; const u = fU(c, cab), l = c.tipo === 'lote' ? LOTES[codKey(String(x))] : null;
  return c.tipo === 'fecha' ? fechaCorta(x) : l ? `${x} · ${l.hac}` : c.tipo ? String(x) : calNum(x) === null ? String(x) : `${nf.format(calNum(x))}${u ? ' ' + u : ''}`; };
function fCamposHtml(sec, cab) {
  if (sec.todo) {
    const xs = sec.campos.filter(c => calHay(cab[c.k])), mal = xs.filter(c => cab[c.k] !== sec.todo); if (!xs.length) return '';
    return `<h4>${esc(sec.t)}</h4><p class="f-lista ${mal.length ? 'no' : 'ok'}">${mal.length ? `${ico('alert')} ${mal.map(c => `${esc(c.t)}: ${esc(cab[c.k])}`).join(' · ')}` : `${ico('check')} Todo «${esc(sec.todo)}» (${xs.length} de ${sec.campos.length} revisados)`}</p>`;
  }
  const kvs = sec.campos.map(c => kv(c.t, fValTxt(c, cab[c.k], cab))).join('');
  if (sec.prods) { const ps = herbProds(cab); if (!kvs && !ps.length) return '';
    return `<h4>${esc(sec.t)}</h4>${kvs ? `<div class="kvs">${kvs}</div>` : ''}${ps.length ? `<div class="tabla-cal"><table><thead><tr><th>Producto</th><th>Dosis</th></tr></thead><tbody>${ps.map(p => `<tr><th>${esc(p.n || 'Producto sin nombre')}</th><td>${esc(herbDosisTxt(p))}</td></tr>`).join('')}</tbody></table></div>` : ''}`; }
  return kvs ? `<h4>${esc(sec.t)}</h4><div class="kvs">${kvs}</div>` : '';
}
function fTablaHtml(sec, rows, P, cab, e) {
  const cs = sec.grupos.flatMap(g => g.campos.map(c => g.pre ? Object.assign({}, c, {t: `${g.pre} · ${c.t}`}, c.tViejo ? {tViejo: `${g.pre} · ${c.tViejo}`} : {}) : c)), idx = (rows || []).map((r, i) => i).filter(i => filaCon(rows[i])); if (!idx.length) return '';
  if (sec.modo === 'rapido') return `<h4>${esc(sec.t)}</h4><div class="f-raps solo">${idx.map(i => `<span><small>${esc(calRapN(e, rows[i], i))}</small><b>${esc(nf.format(calNum(rows[i].v[cs[0].k]) || 0))}</b></span>`).join('')}</div>`;
  return `<h4>${esc(sec.t)}</h4><div class="tabla-cal"><table><thead><tr><th>${esc(sec.uno)}</th>${cs.map(c => `<th>${esc(fTit(c, e))}${fU(c, cab) || c.um ? `<small>${esc(fU(c, cab) || c.um)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${idx.map(i => `<tr><th>${i + 1}${rows[i].lat ? ' ' + ico('pin') : ''}</th>${cs.map(c => { const x = rows[i].v[c.k], ok = fOk(c, x, P); return `<td class="${ok === null ? '' : ok ? 'ok' : 'no'}">${calHay(x) ? esc(c.tipo || calNum(x) === null ? String(x) : nf.format(calNum(x))) : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
async function calPintarFotos(e) {
  const box = $('calFotos');
  if (box) for (const f of e.fotos) { try { const r = await fotoGet(f); if (r && r.data_url && $('calFotos') === box) { const img = document.createElement('img'); img.src = r.data_url; img.alt = 'Foto de la evaluación'; box.appendChild(img); } } catch (_) {} }
}
/* Arriba, lo que usa el fiscal: el informe PDF, enviarlo por WhatsApp y ver las muestras en el mapa.
   Excel y KMZ son solo del administrador (principal o de Calidad); al pie quedan Ver lote, Corregir y Eliminar. */
function calAccionesHtml(e) {
  const adm = calAdminOk(), geo = calFilasGeo(e).length;
  return `${e._nube ? `<p class="nota est-info">${ico('eye')} Evaluación en línea${e._nombre ? ` del teléfono de ${esc(e._nombre)}` : ''}: aquí solo se consulta. Se corrige en el teléfono que la hizo${e._nFotos ? `, donde están sus ${e._nFotos === 1 ? 'foto' : e._nFotos + ' fotos'}` : ''}.</p>` : ''}
    <div class="acciones cal-acc cal-inf"><button type="button" class="btn pri" id="calPdfUna">${ico('download')} Informe PDF</button><button type="button" class="btn sec cal-wa" id="calWaUna">${ico('share')} ${adm ? 'Enviar por WhatsApp' : 'Enviar PDF por WhatsApp'}</button>${geo ? `<button type="button" class="btn sec" id="calEstMapa">${ico('map')} Ver en el mapa</button>` : ''}</div>`;
}
function calAccionesPieHtml(e) {
  const adm = calAdminOk(), geo = calFilasGeo(e).length;
  const xs = (LOTES[codKey(e.cod)] ? `<button type="button" class="btn ter" id="calVerLote">${ico('map')} Ver lote</button>` : '')
    + (adm ? `<button type="button" class="btn ter" id="calXlUna">${ico('download')} Excel</button>${geo ? `<button type="button" class="btn ter" id="calKmzUna">${ico('download')} KMZ (Google Earth)</button>` : ''}` : '')
    + (e._nube ? '' : `<button type="button" class="btn ter" id="calCorregir">${ico('edit')} Corregir</button><button type="button" class="btn ter" id="calBorrar">${ico('trash')} Eliminar</button>`);
  return xs ? `<div class="acciones cal-acc cal-pie">${xs}</div>` : '';
}
/* Un grupo plegado de la hoja de la evaluación (lo que ya está en el PDF): se abre con un toque. */
const calDet = (t, sub, html, ic = 'file') => html ? `<details class="aforo-det cal-det"><summary>${ico(ic)} ${esc(t)}${sub ? ` <small>${esc(sub)}</small>` : ''}</summary>${html}</details>` : '';
const calSinH4 = h => String(h || '').replace(/^\s*<h4>[\s\S]*?<\/h4>/, '');
function calAccionesEnlazar(e) {
  if ($('calVerLote')) $('calVerLote').onclick = () => { cerrarHoja(); mostrarTab('mapa'); seleccionarLote(e.cod, {zoom: true}); };
  const soloAdm = f => () => calAdminOk() ? f() : toast('Solo el administrador descarga el Excel y el KMZ.'); // el permiso pudo quitarse con la hoja abierta
  if ($('calXlUna')) $('calXlUna').onclick = soloAdm(() => excelEvalCal(e.id));
  $('calPdfUna').onclick = () => calConEspera($('calPdfUna'), () => pdfEvalCal(e.id));
  $('calWaUna').onclick = () => calConEspera($('calWaUna'), () => calEnviarWa(e.id));
  if ($('calEstMapa')) $('calEstMapa').onclick = () => verEstacionesCal(e.id);
  if ($('calKmzUna')) $('calKmzUna').onclick = soloAdm(() => calConEspera($('calKmzUna'), () => kmzEvalCal(e.id)));
  if (e._nube) return;
  $('calCorregir').onclick = () => corregirEvalCal(e.id);
  $('calBorrar').onclick = async () => {
    const bor = calBorLista().find(b => (b.modo === 'edita' && b.id === e.id) || b.de === e.id);
    if (bor) { toast(`Esta evaluación tiene ${bor.modo === 'edita' ? 'una corrección' : 'un seguimiento'} en curso: ${bor.modo === 'edita' ? 'termínela o descártela' : 'termínelo o descártelo'} antes de eliminarla.`, {tipo: 'mal'}); return; }
    if (!await preguntar('¿Eliminar esta evaluación?', `Sale del historial, con sus seguimientos y fotos, y queda ${CAL_PAPEL_DIAS} días en la papelera de Calidad, donde se puede restaurar.`, 'Eliminar', 'Cancelar')) return;
    // A la papelera va la de ahora: mientras estaba abierta la pregunta, otra ventana de la app pudo corregirla o eliminarla.
    const ya = calTodas().find(y => y.id === e.id);
    if (!ya) { cerrarHoja(); renderCalidad(); return toast('Esta evaluación ya no está en el historial: se eliminó en otra ventana de la app.'); }
    const x = calAPapelera('eval', ya, {cod: ya.cod, txt: `${calNom(ya)} del ${fechaCortaDM(ya.fecha)} · lote ${ya.cod}`});
    if (!x) { // la memoria está llena: no cabe en la papelera
      if (!await preguntar('No cabe en la papelera', `El teléfono no tiene espacio para dejar la evaluación en la papelera de Calidad. ¿Eliminarla definitivamente, con sus seguimientos y fotos? Si la necesita, ${calAdminOk() ? 'descargue antes su Excel' : 'descargue antes su informe PDF o envíelo por WhatsApp'}.`, 'Eliminar definitivamente', 'Cancelar')) return;
      if (!calGuardarTodas(calTodas().filter(y => y.id !== e.id))) return;
      await calFotosSueltas(ya.fotos); cerrarHoja(); renderCalidad(); calRepintarCapa(); if (typeof selCod !== 'undefined' && selCod) renderCard();
      return toast('Evaluación eliminada definitivamente.', {tipo: 'bien'});
    }
    if (!calGuardarTodas(calTodas().filter(y => y.id !== e.id))) { calPapelQuitar(x); return; }
    cerrarHoja(); renderCalidad(); calRepintarCapa(); if (typeof selCod !== 'undefined' && selCod) renderCard();
    toast('Evaluación eliminada: quedó en la papelera de Calidad.', {accion: 'Deshacer', alAccion: () => calPapelRestaurar(x.pid, true)});
  };
  calPintarFotos(e);
}
function abrirFichaCal(e) {
  const F = FICHAS[e.fmt], R = fichaRes(e), P = fichaPar(e), segs = fichaSegs(e), cab = e.cab || {};
  // Arriba: el resultado, los botones y los seguimientos. Lo demás (ya está en el PDF) queda agrupado y plegado.
  const datos = `<div class="kvs">${kv('Fecha', fechaCorta(e.fecha))}${kv('Lote', e.cod + ' · ' + (e.hac || ''))}${kv(F.resp, e.contratista)}${kv('Fiscal de calidad', e.evaluador)}${e.comp && typeof qcPartTxt === 'function' ? kv('Medida en equipo', qcPartTxt(e)) : ''}${kv('Zona', e.zona)}${kv('Formato', F.cod)}${kv('Resultados informados a', e.informado)}</div>`
    + F.secs.filter(s => s.tipo === 'campos').map(s => fCamposHtml(s, cab)).join('');
  const ests = F.secs.filter(s => s.tipo !== 'campos').map(s => { const n = ((e.est || {})[s.k] || []).filter(filaCon).length;
    return calDet(s.c || s.t, n ? `${n} ${n === 1 ? s.uno.toLowerCase() : calVarios(s.uno)}` : '', calSinH4(fTablaHtml(s, (e.est || {})[s.k], P, cab, e)), 'chart'); }).join('');
  const hechos = segs.filter(x => x.hecho).map(x => { const h = x.hecho, pie = [h.evaluador ? 'Fiscal: ' + h.evaluador : '', h.informado ? 'Resultados informados a ' + h.informado : '', h.fueraVentana ? `Anotado fuera de la ventana del instructivo${typeof h.dias === 'number' ? ` (${h.dias} días después)` : ''}` : '', h.fuera ? 'fuera del lote (prueba)' : '', h.obs || ''].filter(Boolean);
      return x.s.secs.map(s => s.tipo === 'campos' ? fCamposHtml(Object.assign({}, s, {t: `${x.s.t} · ${s.t.toLowerCase()}`}), h.cab || {}) : fTablaHtml(Object.assign({}, s, {t: `${x.s.t} · ${fechaCortaDM(h.fecha)}`}), (h.est || {})[s.k], P, h.cab, e)).join('') + (pie.length ? `<p class="pie">${esc(pie.join(' · '))}</p>` : ''); }).join('');
  const nF = (e.fotos || []).length, obs = `${e.obs ? `<p>${esc(e.obs)}</p>` : ''}${nF ? `<div class="cal-fotos" id="calFotos"></div>` : ''}`, nC = (e.correcciones || []).length;
  abrirHoja(`${F.t} · lote ${e.cod}`, `
    <div class="nota est-${calCls(R.res)} cal-res">${R.tot ? `<b>${R.res}: ${nf0.format(R.pct)} % de cumplimiento</b><span>${calResTxt(R, true)}</span>` : '<span>Sin calificar: ningún resultado tiene parámetro.</span>'}<small>${esc([e.hac, fechaCorta(e.fecha), e.evaluador].filter(Boolean).join(' · '))}</small></div>${calFueraHtml(e)}${calParSinHtml(e)}
    ${calAccionesHtml(e)}
    <h4>Resultados</h4>${fIndsHtml(R.ind) || '<p class="vacio">Sin resultados.</p>'}
    ${e.fmt === 'fert' ? fertSalidasHtml(e) : ''}${e.fmt === 'despob' && typeof dpHtml === 'function' ? dpHtml(e) : ''}
    ${segs.length ? `<h4>Seguimientos</h4><div class="cos-lista">${segs.map(x => `<button type="button" class="cos-fila" ${e._nube ? 'disabled' : `data-segk="${x.s.k}"`}><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b><span class="cos-nom"><b>${esc(x.s.t)}</b><small>${x.hecho ? `Anotado el ${esc(fechaCorta(x.hecho.fecha))}${x.hecho.fueraVentana ? ' · fuera de la ventana' : ''}${e._nube ? '' : ' · toque para corregir'}` : x.estado === 'espera' ? `Toca el ${esc(fechaCorta(x.toca))} · se anota desde el ${esc(fechaCorta(x.desde))}` : `Toca el ${esc(fechaCorta(x.toca))}${e._nube ? '' : ' · toque para anotarlo'}`}</small></span>${e._nube ? '' : ico('chevRight')}</button>`).join('')}</div>` : ''}
    <h4 class="cal-det-t">Detalle <small>también está en el informe PDF</small></h4>
    ${calDet('Datos de la evaluación', [F.resp, 'fiscal', 'zona'].join(', ').toLowerCase(), datos)}
    ${ests}
    ${calDet('Seguimientos anotados', '', hechos, 'calendar')}
    ${calDet('Observaciones y fotos', [e.obs ? '1 observación' : '', nF ? (nF === 1 ? '1 foto' : nF + ' fotos') : ''].filter(Boolean).join(' · '), obs, 'camera')}
    ${calDet('Correcciones', nC ? String(nC) : '', calSinH4(calCorrHtml(e)), 'edit')}
    ${calAccionesPieHtml(e)}`, 'alta');
  document.querySelectorAll('#hojaBody [data-segk]').forEach(b => { b.onclick = () => seguimientoCal(e.id, b.dataset.segk); });
  calAccionesEnlazar(e);
}
function abrirEvalCal(id) {
  const e = calRepUna(id); if (!e) return;
  if (e.fmt) { if (FICHAS[e.fmt]) abrirFichaCal(e); return; }
  const s = calSub(e.labor, e.sub), pv = calPorVariable(e), porPunto = s ? s.vars.filter(v => !v.unaVez) : [];
  const celda = (v, x) => { const c = calOkUi(v, x); return c === null ? '<td>—</td>' : `<td class="${c ? 'ok' : 'no'}">${esc(v.tipo === 'num' && calNum(x) !== null ? nf.format(calNum(x)) : String(x))}</td>`; }; // como el formulario: un negativo o un texto en rojo
  abrirHoja(`${calNom(e)} · lote ${e.cod}`, `
    <div class="nota est-${calCls(e.res)} cal-res">${e.tot ? `<b>${e.res}: ${nf0.format(e.pct)} % de cumplimiento</b><span>${calResTxt(e, false)}</span>` : '<span>Sin calificar.</span>'}<small>${esc([e.hac, fechaCorta(e.fecha), e.evaluador].filter(Boolean).join(' · '))}</small></div>
    ${calFueraHtml(e)}${calAccionesHtml(e)}
    <h4>Resultado por variable</h4>
    <div class="cal-vars">${pv.map(x => `<div class="${x.n ? (x.ok === x.n ? 'ok' : x.ok / x.n >= .75 ? 'medio' : 'no') : ''}"><span>${esc(x.v.t)}<small>Meta ${esc(metaTxt(x.v))}</small></span><b>${x.n ? esc(x.val) : '—'}<small>${x.n ? `${x.ok} de ${x.n} cumplen` : 'sin dato'}</small></b></div>`).join('')}</div>
    <h4 class="cal-det-t">Detalle <small>también está en el informe PDF</small></h4>
    ${calDet('Datos de la evaluación', 'contratista, evaluador, zona', `<div class="kvs">${kv('Fecha', fechaCorta(e.fecha))}${kv('Lote', e.cod + ' · ' + (e.hac || ''))}${kv('Contratista, frente o cuadrilla', e.contratista)}${kv('Evaluador', e.evaluador)}${kv('Puntos de muestreo', String((e.puntos || []).length))}${kv('Zona', e.zona)}${kv('Resultados informados a', e.informado)}</div>`)}
    ${calDet('Puntos', `${(e.puntos || []).length} puntos`, porPunto.length && (e.puntos || []).length ? calSinH4(`<h4>Puntos</h4><div class="tabla-cal"><table><thead><tr><th>Punto</th>${porPunto.map(v => `<th>${esc(v.t)}<small>${esc(v.u)}</small></th>`).join('')}</tr></thead><tbody>${e.puntos.map((p, i) => `<tr><th>${i + 1}${p.lat ? ' ' + ico('pin') : ''}</th>${porPunto.map(v => celda(v, p.v[v.k])).join('')}</tr>`).join('')}</tbody></table></div>`) : '', 'chart')}
    ${calDet('Observaciones y fotos', [e.obs ? '1 observación' : '', (e.fotos || []).length ? ((e.fotos || []).length === 1 ? '1 foto' : (e.fotos || []).length + ' fotos') : ''].filter(Boolean).join(' · '), `${e.obs ? `<p>${esc(e.obs)}</p>` : ''}${(e.fotos || []).length ? `<div class="cal-fotos" id="calFotos"></div>` : ''}`, 'camera')}
    ${calDet('Correcciones', (e.correcciones || []).length ? String((e.correcciones || []).length) : '', calSinH4(calCorrHtml(e)), 'edit')}
    ${calAccionesPieHtml(e)}`);
  calAccionesEnlazar(e);
}
/* ── Calidad en la tarjeta del lote ──
   La tira lleva a la hoja de Calidad del lote: desde ahí se evalúa (con el teléfono dentro del lote),
   se anotan los seguimientos y se ven las evaluaciones anteriores. */
function calidadLoteHtml(l) {
  if (!calidadOk()) return '';
  const todas = calTodas().filter(e => e.cod === l.cod), ult = todas.slice().sort(calOrden)[0], pend = calPendientes(todas).filter(p => p.x.estado !== 'espera').length, bor = calBorDe(l.cod);
  const sub = bor ? calBorTit(bor) : pend ? `${pend} seguimiento${pend === 1 ? '' : 's'} por anotar` : ult ? `Última: ${calNom(ult)}${ult.pct === null || ult.pct === undefined ? '' : ' · ' + nf0.format(ult.pct) + ' %'}` : 'Evaluar una labor en este lote';
  return `<button type="button" class="q-tira" id="calTira" onclick="abrirCalLote('${esc(l.cod)}')">${ico('calidad')}<b>Calidad</b>${calPildora(calGeo(l.cod), l.cod)}<small>${esc(sub)}</small>${ico('chevRight')}</button>`;
}
let _clSub = '';
const calLoteGeoHtml = (g, adm) => `<div class="q-geo est-${g.cls}">${ico(g.ok ? 'pin' : 'lock')}<span><b>${esc(g.largo)}</b>${g.ok ? 'Puede evaluar: cada estación queda con su ubicación.' : 'Las evaluaciones se hacen dentro del lote: así cada estación queda con su ubicación.'}${adm && !g.ok ? ' Como administrador puede probar desde aquí.' : ''}</span>${g.est === 'apagado' ? '<button type="button" class="btn sec" data-gpson="1">Activar GPS</button>' : ''}</div>`;
/* Con cada lectura del GPS solo cambia el aviso de ubicación y si las labores se pueden tocar: la lista no se redibuja. */
function calLoteGeoTick(caja) {
  const g = calGeo(caja.dataset.cod), k = g.est + '|' + g.largo; if (caja.dataset.k === k) return;
  const adm = typeof adminOk === 'function' && adminOk(), q = caja.querySelector('.q-geo'); caja.dataset.k = k;
  if (!q) return pintarCalLote();
  q.outerHTML = calLoteGeoHtml(g, adm); caja.querySelectorAll('.q-labs button').forEach(x => x.classList.toggle('off', !(g.ok || adm)));
}
/* Un pendiente que es una evaluación nueva (la 2.ª de despoblación). */
/* La 2.ª despoblación usa la fecha de corte de la 1.ª (la ventana de 150–160 días se calculó con ella, aunque se haya corregido). */
function calNuevaPend(v) {
  const [cod, k, id] = String(v).split('|'); if (k !== 'desp2') return;
  const e1 = id ? calTodas().find(x => x.id === id) : null, fc = e1 && (e1.cab || {}).fCorte;
  return iniciarEvalCal(cod, 'despob', '', Object.assign({nEval: '2.ª · 150–160 días'}, fc ? {fCorte: fc} : {}));
}
function abrirCalLote(cod) {
  const l = LOTES[codKey(cod || '')]; if (!calidadOk() || !l) return;
  _clSub = ''; abrirHoja(`Calidad · lote ${l.cod}`, `<div id="clCaja" data-cod="${esc(l.cod)}"></div>`, 'alta'); pintarCalLote();
}
function pintarCalLote() {
  const caja = $('clCaja'), l = caja ? LOTES[codKey(caja.dataset.cod)] : null; if (!l) return;
  const g = calGeo(l.cod), bor = calBorDe(l.cod), adm = typeof adminOk === 'function' && adminOk(), puede = g.ok || adm, T = _clSub ? calTipoDef(_clSub) : null;
  const todas = calTodas().filter(e => e.cod === l.cod).sort(calOrden), pend = calPendientes(todas), sug = l.cos && l.cos.tipo === 'Mecánico' ? 'cosecha|mecanica' : 'cosecha|manual';
  caja.dataset.k = g.est + '|' + g.largo;
  caja.innerHTML = `
    ${calLoteGeoHtml(g, adm)}
    ${bor ? `<h4>En curso</h4><div class="q-curso">${ico('rotate')}<span><b>${esc(calBorTit(bor))}</b><small>${esc(calBorSub(bor))}</small></span><button type="button" class="btn pri" id="clSeguir">Continuar</button><button type="button" class="enlace" id="clDesc">Descartar</button></div><p class="pie">En este lote hay ${bor.modo === 'edita' ? 'una corrección' : bor.modo === 'seg' ? 'un seguimiento' : 'una evaluación'} sin terminar: continúe o descarte para empezar otra aquí. Lo anotado está guardado en el teléfono.</p>`
      : T ? `<h4>${esc(T.t)}: elija el tipo</h4><div class="q-labs q-subs">${T.subs.map(x => `<button type="button" data-tipo="${T.k}" data-sub="${x.join('|')}" class="${puede ? '' : 'off'}${x.join('|') === sug ? ' sug' : ''}"><span>${esc(calSub(x[0], x[1]).t)}</span></button>`).join('')}</div><button type="button" class="enlace" data-volver="1">Elegir otra labor</button>`
      : `${typeof qcLoteHtml === 'function' ? qcLoteHtml(l.cod) : ''}<h4>Evaluar una labor</h4><div class="q-labs">${CAL_TIPOS.map(x => `<button type="button" data-tipo="${x.k}" class="${puede ? '' : 'off'}">${ico(x.ico)}<span>${esc(x.t)}</span></button>`).join('')}</div>`}
    ${pend.length ? `<h4>Seguimientos de este lote</h4><div class="cos-lista cal-segs">${pend.map(p => calSegFila(p, false)).join('')}</div>` : ''}
    <h4>Evaluaciones de este lote${todas.length ? ` (${todas.length})` : ''}</h4>
    ${todas.length ? `<div class="cos-lista">${todas.slice(0, 8).map(e => calEvalFila(e, false)).join('')}</div>${todas.length > 8 ? '<p class="pie">Las anteriores están en la pestaña Calidad.</p>' : ''}` : '<p class="vacio">Sin evaluaciones de calidad en este teléfono.</p>'}`;
  caja.onclick = e => {
    const t = e.target.closest('button'); if (!t || hojaRecien(e)) return;
    if (t.dataset.gpson) { if (typeof iniciarGps === 'function') iniciarGps(false); return void setTimeout(pintarCalLote, 400); }
    if (t.dataset.qcl && typeof qcLoteClic === 'function') return qcLoteClic(t, l.cod); // sumarse a una evaluación en equipo
    if (t.id === 'clSeguir') return bor && calAbrirBor(bor.id);
    if (t.id === 'clDesc') return bor && descartarEvalCal(bor.id);
    if (t.dataset.nueva) return calNuevaPend(t.dataset.nueva);
    if (t.dataset.volver) { _clSub = ''; return pintarCalLote(); }
    if (t.dataset.tipo) { const X = calTipoDef(t.dataset.tipo); if (X.subs && !t.dataset.sub) { _clSub = X.k; return pintarCalLote(); } return iniciarEvalCal(l.cod, X.k, t.dataset.sub || ''); }
    if (t.dataset.seg) { const [id, k] = t.dataset.seg.split('|'); return seguimientoCal(id, k); }
    if (t.dataset.id) return abrirEvalCal(t.dataset.id);
  };
  caja.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'qcCod') { e.preventDefault(); const x = caja.querySelector('[data-qcl="codigo"]'); if (x) x.click(); } };
  if (!bor && typeof qcLoteBuscar === 'function') qcLoteBuscar(l.cod); // ¿alguien tiene una despoblación en equipo en este lote?
}
/* Las fotos de Calidad solo viven en este teléfono: el ZIP las saca junto con el Excel (fotos/fecha_lote_labor_id_n.jpg). */
/* Nombre de cada foto dentro del ZIP (el Excel de la evaluación lo cita). */
const calFotoArchivo = (e, i) => `fotos/${e.fecha}_${String(e.cod).replace(/[^\w-]/g, '')}_${String(calTipo(e)).replace(/[^\w-]/g, '')}_${String(e.id).slice(-6)}_${i + 1}.jpg`;
async function zipCalidad() {
  const x = await excelCalidad(true); if (!x) return;
  const hoy = fechaLocalTxt(new Date()), archivos = [{nombre: `calidad_agricola_${hoy}.xlsx`, datos: new Uint8Array(await x.libro.arrayBuffer()), fecha: new Date()}];
  const nombre = new Map(); x.es.forEach(e => (e.fotos || []).filter(Boolean).forEach((id, i) => nombre.set(id, calFotoArchivo(e, i))));
  for (const [id, n] of nombre) { try { const r = await fotoGet(id); if (r && r.data_url) archivos.push({nombre: n, datos: dataUrlBytes(r.data_url), fecha: fechaValida(r.created_at) || new Date()}); } catch (_) {} } // solo las fotos de estas evaluaciones
  descargarBlob(`calidad_agricola_${hoy}.zip`, crearZip(archivos));
  if (x.es.length === calTodas().length) { marcarExportado('cal'); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); } toast(`ZIP generado: Excel y ${archivos.length - 1} foto(s).`, {tipo: 'bien'});
}

/* Desde V041226P las fichas se califican por parámetro (no por medición). Las guardadas antes se recalifican una vez,
   con los parámetros con que se guardaron, y quedan marcadas «sin confirmar» (todavía no había parámetros confirmados).
   Cosecha y otras labores también se recalifican: un espacio ya no vale 0 y un número negativo no es una medición.
   (Regla '3'; la '2' solo la tuvieron teléfonos de prueba: rehacerla no cambia lo ya migrado.) */
const calSinBlancos = o => { if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (typeof o[k] === 'string' && !o[k].trim()) delete o[k]; }); };
const calSinBlancosEst = est => Object.values(est || {}).forEach(rs => (Array.isArray(rs) ? rs : []).forEach(r => r && calSinBlancos(r.v)));
function calMigrarRegla() {
  try {
    const antes = localStorage.getItem('casur_calidad_regla'); if (antes === '3') return;
    const todas = calTodas(); let n = 0;
    todas.forEach(e => {
      calSinBlancos(e.cab); calSinBlancos(e.unaVez); (e.puntos || []).forEach(p => p && calSinBlancos(p.v)); calSinBlancosEst(e.est);
      Object.values(e.seg || {}).forEach(h => { if (h) { calSinBlancos(h.cab); calSinBlancosEst(h.est); } });
      if (e.fmt && FICHAS[e.fmt]) {
        const vieja = e.parSin === undefined; // V041226O no guardaba parSin
        if (!e.par) e.par = calPar(e.fmt); if (vieja) e.parSin = !calParConf();
        if (e.fmt === 'herbicida' && e.herbViejo === undefined) e.herbViejo = vieja; // formato anterior: caña de 1 surco y seguimiento a 30 días siempre
        calCalificar(e); n++;
      } else if (e.labor && calSub(e.labor, e.sub)) { const r = calificar(e); Object.assign(e, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res}); n++; }
    });
    if (n && !calGuardarTodas(todas)) return;
    if (antes !== '2') {
      // Un borrador de herbicida empezado con la versión anterior se anotó con ese formato.
      // Si es un seguimiento o una corrección, sigue a su ficha (ya migrada arriba).
      const bor = JSON.parse(localStorage.getItem(CAL_BOR) || 'null');
      if (bor && bor.fmt === 'herbicida' && bor.herbViejo === undefined) {
        const f = bor.modo === 'seg' || bor.modo === 'edita' ? todas.find(x => x.id === (bor.modo === 'seg' ? bor.de : bor.id)) : null;
        bor.herbViejo = f ? !!f.herbViejo : true; localStorage.setItem(CAL_BOR, JSON.stringify(bor));
      }
      // Hasta V041226O cualquier teléfono podía ajustar los parámetros: desde ahora solo valen los del administrador.
      if (!calParMeta() && !(typeof adminOk === 'function' && adminOk())) localStorage.removeItem(CAL_PAR_KEY);
    }
    localStorage.setItem('casur_calidad_regla', '3');
  } catch (_) {}
}
calMigrarRegla();
/* Fichas que quedaron «sin confirmar» aunque el teléfono ya tiene los parámetros confirmados (p. ej. llegaron mientras se guardaban). */
function calParSinPend() {
  if (!calParConf()) return 0;
  const todas = calTodas(); let n = 0;
  todas.forEach(e => { if (e.fmt && FICHAS[e.fmt] && e.parSin !== false) { calRecalificar(e); n++; } });
  return n && !calGuardarTodas(todas) ? 0 : n;
}
calParSinPend();
