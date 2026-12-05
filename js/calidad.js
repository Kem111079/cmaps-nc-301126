/* ── Control de calidad agrícola ──
   Dos clases de evaluación, las dos por lote y guardadas en el teléfono (como la Bitácora):
   · Fichas (js/fichas.js): los formatos de CASUR digitales — siembra, resiembra, riego por gravedad, herbicida manual,
     fertilización mecanizada y despoblación — con estaciones, cálculos y seguimientos.
   · Listas: cosecha y otras labores, con puntos de muestreo de 10 m y una meta por variable.
   En las dos, la calificación es el % de mediciones dentro de los parámetros: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %.
   Se entregan en Excel (js/informe.js). Solo con el módulo activado por el administrador. */
const CAL_DATOS = 'casur_calidad_v1', CAL_BOR = 'casur_calidad_borrador', CAL_PUNTOS = 5;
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
const calNom = e => { if (e.fmt) return (FICHAS[e.fmt] || {t: e.fmt}).t; const L = calLabor(e.labor), s = calSub(e.labor, e.sub); return !L ? e.labor || '' : s && s.t !== L.t ? (L.k === 'cosecha' ? L.t + ' · ' : '') + s.t : L.t; };
function metaTxt(v) {
  if (v.tipo === 'si') return 'Sí'; if (v.tipo === 'no') return 'No'; if (v.tipo === 'opc') return v.ok.join(' / ');
  const u = ' ' + (v.uc || v.u), f = n => nf.format(n);
  return v.min !== undefined && v.max !== undefined ? `${f(v.min)} a ${f(v.max)}${u}` : v.max !== undefined ? `≤ ${f(v.max)}${u}` : `≥ ${f(v.min)}${u}`;
}
/* Valor comparable con la meta (convertido si hace falta) y si cumple; null = sin dato. */
const calValor = (v, x) => v.tipo === 'num' ? (calNum(x) === null ? null : calNum(x) * (v.conv || 1)) : (x || null);
function calCumple(v, x) {
  const c = calValor(v, x); if (c === null) return null;
  if (v.tipo === 'si') return c === 'Sí'; if (v.tipo === 'no') return c === 'No'; if (v.tipo === 'opc') return v.ok.includes(c);
  return (v.min === undefined || c >= v.min - 1e-9) && (v.max === undefined || c <= v.max + 1e-9);
}
const calResDe = pct => pct === null ? '' : pct >= 90 ? 'Bueno' : pct >= 75 ? 'Regular' : 'Malo';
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

/* ── Guardado en el teléfono ── */
function calTodas() { try { return JSON.parse(localStorage.getItem(CAL_DATOS) || '[]'); } catch (_) { return []; } }
let _calUlt = null;
function calGuardarTodas(a) {
  try { localStorage.setItem(CAL_DATOS, JSON.stringify(a)); _calUlt = null; return true; }
  catch (e) { toast('No se pudo guardar en el teléfono: ' + e.message, {tipo: 'mal'}); return false; }
}
const calOrden = (a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.creado || 0) - (a.creado || 0);
function calUltimaDe(cod) {
  if (!_calUlt) { _calUlt = {}; calTodas().slice().sort(calOrden).forEach(e => { if (!_calUlt[e.cod]) _calUlt[e.cod] = e; }); }
  return _calUlt[cod] || null;
}
let calB = null, calVista = 'lista', _calBorT = null;
const calFil = (() => { try { return Object.assign({labor: '', dias: 90}, JSON.parse(localStorage.getItem('casur_calidad_fil') || '{}')); } catch (_) { return {labor: '', dias: 90}; } })();
function calLeerBor() { // un borrador de la versión anterior no trae los campos de las fichas
  try { const b = JSON.parse(localStorage.getItem(CAL_BOR) || 'null'); if (!b || typeof b !== 'object') return null;
    return Object.assign({modo: 'nueva', tipo: b.fmt ? '' : calTipo(b), fmt: '', puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: [], informado: '', obs: '', fotos: ['', '']}, b); } catch (_) { return null; }
}
function calGuardarBor() { clearTimeout(_calBorT); try { if (calB) localStorage.setItem(CAL_BOR, JSON.stringify(calB)); else localStorage.removeItem(CAL_BOR); } catch (_) {} }
const calGuardarBorLuego = () => { clearTimeout(_calBorT); _calBorT = setTimeout(calGuardarBor, 400); };
const calClon = x => JSON.parse(JSON.stringify(x));
const calHay = x => x !== '' && x !== null && x !== undefined;
const filaCon = r => !!r && Object.values(r.v || {}).some(calHay);

/* Botón, capa y bloque de la tarjeta: solo con el módulo activado (o para el administrador). */
function pintarAccesoCalidad() {
  if (calidadOk()) return;
  if (document.body.dataset.tab === 'calidad') mostrarTab('mapa');
  if (S.colorear === 'calidad') { if (capaLotes) setColorear('ninguno'); else S.colorear = 'ninguno'; }
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
}

/* ── Pestaña Calidad ── */
function renderCalidad() {
  const el = $('tabCalidad'); if (!el) return;
  if (!calidadOk()) { el.innerHTML = ''; mostrarTab('mapa'); return; }
  if (calB === null) calB = calLeerBor();
  if (calVista === 'form' && calB) pintarFormCal(); else { calVista = 'lista'; pintarListaCal(); }
  if (!el.dataset.enlazado) { el.dataset.enlazado = '1'; enlazarCal(el); }
}
const calCab = sub => `<div class="marca"><img src="./assets/logo_casur.png" alt="CASUR"><div><b>Control de calidad</b><span>${esc(sub)}</span></div></div>`;
function calFiltradas() {
  const desde = calFil.dias ? fechaLocalTxt(new Date(Date.now() - calFil.dias * 864e5)) : '', lim = alcanceActivo(), tipo = calTipoDef(calFil.labor) ? calFil.labor : '';
  return calTodas().filter(e => (!tipo || calTipo(e) === tipo) && (!desde || e.fecha >= desde) && (!lim || LOTES[e.cod])).sort(calOrden);
}
function calGrupos(es, clave, nombre) {
  const g = new Map(); es.forEach(e => { const k = clave(e); (g.get(k) || g.set(k, []).get(k)).push(e); });
  return [...g].map(([k, xs]) => ({k, nom: nombre ? nombre(xs[0]) : k, n: xs.length, lotes: new Set(xs.map(e => e.cod)).size, pct: xs.reduce((s, e) => s + (e.pct || 0), 0) / xs.length,
    buenos: xs.filter(e => e.res === 'Bueno').length, regulares: xs.filter(e => e.res === 'Regular').length, malos: xs.filter(e => e.res === 'Malo').length})).sort((a, b) => b.n - a.n || a.pct - b.pct);
}
const calPctChip = (pct, res) => `<b class="cal-pct est-${calCls(res)}">${pct === null || pct === undefined ? '—' : nf0.format(pct) + ' %'}</b>`;
/* Seguimientos que tocan pronto, hoy o ya se pasaron (hasta 30 días de atraso; después solo desde la evaluación). */
function calPendientes(es) {
  return (es || calTodas()).filter(e => e.fmt && FICHAS[e.fmt] && (!alcanceActivo() || LOTES[e.cod])).flatMap(e => fichaSegs(e).filter(x => x.estado === 'toca' || (x.estado === 'atrasado' && x.atraso <= 30) || (x.estado === 'espera' && x.falta <= 7)).map(x => ({e, x})))
    .sort((a, b) => a.x.toca.localeCompare(b.x.toca));
}
const segCuando = x => x.estado === 'hecho' ? 'Hecho' : x.estado === 'atrasado' ? `Atrasado ${x.atraso} día${x.atraso === 1 ? '' : 's'}` : x.falta > 0 ? `En ${x.falta} día${x.falta === 1 ? '' : 's'}` : x.falta === 0 ? 'Toca hoy' : 'Toca ya';
const segCls = x => x.estado === 'hecho' ? 'bien' : x.estado === 'atrasado' ? 'mal' : x.estado === 'toca' ? 'medio' : 'neutro';
function pintarListaCal() {
  const es = calFiltradas(), todas = calTodas().length, n = es.length, prom = n ? es.reduce((s, e) => s + (e.pct || 0), 0) / n : null, pend = calPendientes();
  const cuenta = r => es.filter(e => e.res === r).length;
  const fila = g => `<div class="cal-g"><span class="cal-g-nom">${esc(g.nom)}<small>${g.n} evaluaci${g.n === 1 ? 'ón' : 'ones'}${g.malos ? ` · ${g.malos} mala${g.malos === 1 ? '' : 's'}` : ''}</small></span><span class="cal-barra"><i class="est-${calCls(calResDe(g.pct))}" style="width:${Math.max(2, g.pct).toFixed(1)}%"></i></span>${calPctChip(g.pct, calResDe(g.pct))}</div>`;
  const enCurso = b => b.modo === 'seg' ? `Seguimiento en curso: lote ${esc(b.cod)} · ${esc(((FICHAS[b.fmt] || {segs: []}).segs.find(s => s.k === b.k) || {t: ''}).t)}` : `Evaluación en curso${b.cod ? ': lote ' + esc(b.cod) : ''}${b.fmt || b.labor ? ' · ' + esc(calNom(b)) : ''}`;
  $('tabCalidad').innerHTML = `${calCab('Calidad agrícola · registros en este teléfono')}
    <section class="ejec cal">
      ${calB ? `<div class="nota est-medio cal-curso">${ico('rotate')} <span>${enCurso(calB)}</span><button type="button" class="btn pri" id="calSeguir">Continuar</button></div>`
        : `<button type="button" class="btn pri ancho cal-nueva" id="calNueva">${ico('plus')} Nueva evaluación</button>`}
      ${pend.length ? `<h3>Seguimientos que tocan <small>germinación, efectividad y calicatas</small></h3><div class="cos-lista cal-segs">${pend.map(({e, x}) => `<button type="button" class="cos-fila" data-seg="${esc(e.id)}|${x.s.k}"><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b>
        <span class="cos-nom"><b>Lote ${esc(e.cod)}</b> ${esc(e.hac || '')}<small>${esc(x.s.t)} · ${esc(calNom(e).toLowerCase())} del ${esc(fechaCortaDM(e.fecha))}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : ''}
      <div class="chips-fil cal-fil" role="group" aria-label="Labor"><button type="button" data-lab="" class="${calTipoDef(calFil.labor) ? '' : 'activo'}" aria-pressed="${!calTipoDef(calFil.labor)}">Todas</button>${CAL_TIPOS.map(L => `<button type="button" data-lab="${L.k}" class="${calFil.labor === L.k ? 'activo' : ''}" aria-pressed="${calFil.labor === L.k}">${esc(L.t)}</button>`).join('')}</div>
      <select id="calDias" class="cal-dias" aria-label="Período">${[[30, 'Últimos 30 días'], [90, 'Últimos 90 días'], [365, 'Último año'], [0, 'Todo']].map(([d, t]) => `<option value="${d}" ${Number(calFil.dias) === d ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="cifras c4">${cifra('Evaluaciones', nf0.format(n))}${cifra('Cumplimiento', prom === null ? '—' : conUnidad(nf0.format(prom), ' %'), prom === null ? '' : 'c-est')}${cifra('Buenas', nf0.format(cuenta('Bueno')))}${cifra('Malas', nf0.format(cuenta('Malo')))}</div>
      <p class="pie">Bueno ≥ 90 % de las mediciones dentro de los parámetros · Regular 75–89 % · Malo &lt; 75 %.</p>
      ${n ? `<h3>Por labor</h3><div class="cal-gs">${calGrupos(es, e => e.fmt || e.labor + '|' + e.sub, calNom).map(fila).join('')}</div>
      <h3>Por responsable de la labor</h3><div class="cal-gs">${calGrupos(es, e => e.contratista || 'Sin dato').map(fila).join('')}</div>
      <h3>Evaluaciones</h3><div class="cos-lista">${es.map(e => `<button type="button" class="cos-fila cal-fila" data-id="${esc(e.id)}">${calPctChip(e.pct, e.res)}
        <span class="cos-nom"><b>Lote ${esc(e.cod)}</b> ${esc(e.hac || '')}<small>${esc(fechaCortaDM(e.fecha))} · ${esc(calNom(e))}${e.contratista ? ' · ' + esc(e.contratista) : ''}</small></span>${ico('chevRight')}</button>`).join('')}</div>`
        : `<p class="vacio">${todas ? 'No hay evaluaciones con este filtro.' : 'Todavía no hay evaluaciones en este teléfono. Toque «Nueva evaluación» o «Evaluar calidad» en la tarjeta de un lote.'}</p>`}
      ${todas ? avisoExportarHtml(sinExportar('cal', calTodas().map(e => e.guardado || e.creado)), ['evaluación', 'evaluaciones', true], '<button type="button" class="enlace" data-calexp="1">Exportar Excel y fotos</button>') : ''}
      ${todas ? `<button type="button" class="btn sec ancho" id="calXl">${ico('download')} Informe en Excel (${nf0.format(n)} evaluaci${n === 1 ? 'ón' : 'ones'})</button>` : ''}
      ${todas && es.some(e => (e.fotos || []).some(Boolean)) ? `<button type="button" class="btn ter ancho" id="calZip">${ico('download')} Excel y fotos (ZIP)</button>` : ''}
      <button type="button" class="btn ter ancho" id="calPar">${ico('ruler')} Parámetros de calidad</button>
    </section>`;
}
function calFix() { const f = typeof GPS !== 'undefined' ? GPS.fix : null; return f && Date.now() - (f.reloj || 0) < 30000 ? {lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)), acc: Math.round(f.acc)} : null; }

/* ── Formulario: campos de las listas (cosecha y otras labores) ── */
function calCampo(v, val, scope) {
  const meta = `<small class="cal-meta">Meta ${esc(metaTxt(v))}</small>`, ok = calCumple(v, val), est = ok === null ? '' : ok ? ' data-ok="1"' : ' data-ok="0"';
  const ayuda = v.ayuda ? `<span class="ayuda">${esc(v.ayuda)}</span>` : '';
  if (v.tipo === 'num') {
    const conv = v.conv && calNum(val) !== null ? `= ${nf.format(calRed(calValor(v, val)))} ${v.uc}` : '';
    return `<label class="campo cal-v"${est}><span class="cal-t">${esc(v.t)} <span class="u">(${esc(v.u)})</span></span>${meta}<input type="number" inputmode="decimal" step="any" min="0" data-k="${v.k}" data-s="${scope}" value="${val === undefined || val === null ? '' : esc(String(val))}">${v.conv ? `<span class="cal-conv">${conv}</span>` : ''}${ayuda}</label>`;
  }
  const ops = v.tipo === 'opc' ? v.ops : ['Sí', 'No'];
  return `<div class="campo cal-v"${est}><span class="cal-t">${esc(v.t)}</span>${meta}<div class="segmento cal-op" style="grid-template-columns:repeat(${ops.length},minmax(0,1fr))" data-k="${v.k}" data-s="${scope}">${ops.map(o => `<button type="button" data-v="${esc(o)}" class="${val === o ? 'activo' : ''}" aria-pressed="${val === o}">${esc(o)}</button>`).join('')}</div>${ayuda}</div>`;
}
function calListaHtml(b) {
  const s = calSub(b.labor, b.sub), porPunto = s ? s.vars.filter(v => !v.unaVez) : [], unaVez = s ? s.vars.filter(v => v.unaVez) : [], f = calFix();
  const ptsRes = p => { const r = calificar({labor: b.labor, sub: b.sub, puntos: [p], unaVez: {}}); return r.tot ? `${r.ok} de ${r.tot} cumplen` : 'sin mediciones'; };
  if (!s) return '<p class="vacio">Elija el tipo para ver qué se mide.</p>';
  return `${porPunto.length ? `<h3>Puntos de muestreo <small>${b.puntos.length} de ${CAL_PUNTOS} sugeridos · 10 m de surco cada uno</small></h3>
      ${b.puntos.length ? `<div class="cal-pts">${b.puntos.map((p, i) => `<div class="cal-pt"><b>Punto ${i + 1}</b><span>${ptsRes(p)}${p.lat ? ' · GPS ±' + p.acc + ' m' : ' · sin GPS'}</span><button type="button" class="cal-pt-x" data-quitar="${i}" aria-label="Quitar punto ${i + 1}">${ico('x')}</button></div>`).join('')}</div>` : ''}
      <div class="cal-act"><h4>Punto ${b.puntos.length + 1}</h4>${porPunto.map(v => calCampo(v, b.actual[v.k], 'p')).join('')}
        <button type="button" class="btn sec ancho" id="calPtGuardar">${ico('check')} Guardar punto ${b.puntos.length + 1}</button>
        <p class="pie">${f ? `${ico('pin')} El punto se guarda con su ubicación GPS (±${f.acc} m).` : `${ico('alert')} Sin GPS: el punto se guarda sin ubicación. Active el GPS en el mapa para ubicarlo.`}</p></div>` : ''}
    ${unaVez.length ? `<h3>Datos de toda la evaluación</h3>${unaVez.map(v => calCampo(v, b.unaVez[v.k], 'u')).join('')}` : ''}`;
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
const fOk = (c, v, P) => c.par && P ? fEn(calNum(v), P[c.par[0]], P[c.par[1]]) : c.meta && calHay(v) ? v === c.meta : null;
const okAttr = ok => ok === null ? '' : ok ? ' data-ok="1"' : ' data-ok="0"';
function fCampoHtml(c, val, s, b, P) {
  const v = calHay(val) ? String(val) : '', at = `data-f="${c.k}" data-s="${s}"`, cls = `campo f-c${c.ancho ? ' ancho' : ''}${c.mini ? ' mini' : ''}`, ok = okAttr(fOk(c, v, P));
  const lab = `<span class="f-lab">${esc(c.t)}${c.u ? ` <i>${esc(c.u)}</i>` : ''}</span>`, ay = c.ayuda ? `<span class="ayuda">${esc(c.ayuda)}</span>` : '';
  if (c.tipo === 'opc') return `<div class="${cls}"${ok}>${lab}<div class="segmento f-op" style="grid-template-columns:repeat(${c.ops.length},minmax(0,1fr))" ${at}>${c.ops.map(o => `<button type="button" data-v="${esc(o)}" class="${v === o ? 'activo' : ''}" aria-pressed="${v === o}">${esc(o)}</button>`).join('')}</div>${ay}</div>`;
  const num = !c.tipo, tipo = c.tipo === 'hora' ? 'time' : c.tipo === 'fecha' ? 'date' : num ? 'number' : 'text', lista = c.tipo === 'lote' ? 'calLotes' : c.ops ? 'fl_' + c.k : '', auto = c.auto ? c.auto(b.cab) : null;
  const inp = `<input type="${tipo}" ${num ? 'inputmode="decimal" step="any" min="0"' : c.tipo === 'lote' ? 'autocapitalize="characters" autocomplete="off"' : ''} ${at}${lista ? ` list="${lista}"` : ''}${c.auto ? ` data-auto="1" placeholder="${auto ? esc(nf4(auto)) : ''}"` : ''}${c.tipo === 'fecha' ? ` max="${fechaLocalTxt(new Date())}"` : ''} value="${esc(v)}">`;
  return `<label class="${cls}"${ok}>${lab}${c.util ? `<span class="f-util">${inp}<button type="button" class="btn ter" data-util="${c.util}" ${at}>${ico('ruler')}<span>Calcular</span></button></span>` : inp}${c.ops && c.tipo !== 'lote' ? `<datalist id="${lista}">${c.ops.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>` : ''}${ay}</label>`;
}
const calGpsTxt = r => r && r.lat ? `${ico('pin')} GPS ±${r.acc} m` : calFix() ? `${ico('pin')} se ubica al anotar` : 'sin GPS';
function fSecHtml(sec, b, P) {
  const nota = sec.nota ? `<p class="pie">${esc(sec.nota)}</p>` : '';
  if (sec.tipo === 'campos') return `<h3>${esc(sec.t)}</h3>${nota}${sec.todo ? `<button type="button" class="btn ter f-todo" data-todo="${sec.k}">${ico('check')} Marcar todo «${esc(sec.todo)}»</button>` : ''}<div class="f-grid ${sec.cls || ''}">${sec.campos.map(c => fCampoHtml(c, b.cab[c.k], 'c', b, P)).join('')}</div>`;
  const rows = b.est[sec.k] || (b.est[sec.k] = []), base = sec.base ? fCrudas(calPadre(b) || {}, sec.base) : null, con = rows.filter(filaCon).length;
  const sug = base ? base.length : typeof sec.n === 'function' ? sec.n(b) : sec.n || 1, max = base ? base.length : sec.max || 40, uno = sec.uno.toLowerCase();
  if (base && !base.length) return `<h3>${esc(sec.t)}</h3><p class="vacio">La evaluación no tiene ${uno}s con datos.</p>`;
  const cab = `<h3>${esc(sec.t)} <small><span data-con="${sec.k}">${con}</span> de ${sug} ${base ? '' : 'sugeridas '}con datos</small></h3>${nota}`;
  if (sec.modo === 'rapido') { const c = sec.grupos[0].campos[0];
    return `${cab}<div class="f-rap"><label class="campo f-c"><span class="f-lab">${esc(c.t)} ${rows.length + 1} <i>${esc(c.u)}</i></span><input type="number" inputmode="decimal" step="any" min="0" enterkeyhint="done" data-rap="${sec.k}" ${rows.length >= max ? 'disabled' : ''}></label><button type="button" class="btn sec" data-rapadd="${sec.k}" ${rows.length >= max ? 'disabled' : ''}>${ico('plus')} Agregar</button></div>
      ${rows.length ? `<div class="f-raps">${rows.map((r, i) => `<button type="button" data-rapx="${i}" data-sec="${sec.k}" aria-label="${esc(sec.uno)} ${i + 1}: ${esc(String(r.v[c.k]))} ${esc(c.u)}. Tocar para quitar"><small>${i + 1}</small><b>${esc(nf.format(calNum(r.v[c.k]) || 0))}</b></button>`).join('')}</div><p class="pie">Toque una muestra para quitarla.</p>` : ''}`; }
  const cur = Math.min(b.cur[sec.k] || 0, max - 1), tot = base ? base.length : Math.min(max, Math.max(sug, rows.length, cur + 1)), r = rows[cur] || {v: {}};
  return `${cab}<div class="f-chips" role="group" aria-label="${esc(sec.t)}">${Array.from({length: tot}, (_, i) => `<button type="button" data-ir="${i}" data-sec="${sec.k}" class="${i === cur ? 'activo' : ''}${filaCon(rows[i]) ? ' con' : ''}" aria-pressed="${i === cur}" aria-label="${esc(sec.uno)} ${i + 1}${filaCon(rows[i]) ? ', con datos' : ''}">${i + 1}</button>`).join('')}${!base && tot < max ? `<button type="button" data-ir="${tot}" data-sec="${sec.k}" aria-label="Agregar ${uno}">${ico('plus')}</button>` : ''}</div>
    <div class="f-card" data-sec="${sec.k}"><div class="f-card-t"><b>${esc(sec.uno)} ${cur + 1}</b><span data-gps="${sec.k}">${calGpsTxt(r)}</span></div>
      ${base && sec.ref ? `<p class="f-ref">${esc(sec.ref(base[cur]))}</p>` : ''}
      ${sec.grupos.map(g => `<div class="f-grupo">${g.t ? `<b>${esc(g.t)}</b>` : ''}<div class="f-grid ${g.cls || ''}">${g.campos.map(c => fCampoHtml(c, r.v[c.k], 'e:' + sec.k, b, P)).join('')}</div></div>`).join('')}
      <p class="f-deriv" data-deriv="${sec.k}"></p>
      <div class="f-nav">${cur > 0 ? `<button type="button" class="btn ter" data-ir="${cur - 1}" data-sec="${sec.k}">Anterior</button>` : '<span></span>'}${cur + 1 < max ? `<button type="button" class="btn sec" data-ir="${cur + 1}" data-sec="${sec.k}">Siguiente ${uno}</button>` : ''}</div>
      ${filaCon(r) ? `<button type="button" class="enlace f-limpiar" data-limpiar="${sec.k}">Borrar los datos de esta ${uno}</button>` : ''}</div>`;
}
function fIndsHtml(ind) {
  const xs = ind.filter(x => x.val !== null);
  return xs.length ? `<div class="cal-vars">${xs.map(x => `<div class="${{Cumple: 'ok', Parcial: 'medio', 'No cumple': 'no'}[indEstado(x)] || ''}"><span>${esc(x.t)}<small>${x.meta ? 'Parámetro: ' + esc(x.meta) : 'Informativo'}${x.det ? ' · ' + esc(x.det) : ''}</small></span><b>${esc(indVal(x))}<small>${!x.n ? '' : x.n > 1 && !x.txt ? `${x.ok} de ${x.n} ${x.de || ''} cumplen` : x.n > 1 ? '' : x.ok ? 'cumple' : 'no cumple'}</small></b></div>`).join('')}</div>` : '';
}
function fertSalidasHtml(e) {
  const P = fichaPar(e), xs = fertSalidas(e).filter(s => s.real !== null), u = (e.cab || {}).unidad || 'kg'; if (!xs.length) return '';
  const f = x => x === null ? '—' : nf.format(calRed(x));
  return `<h4>Eficiencia en salidas</h4><div class="tabla-cal"><table><thead><tr><th>Salida</th><th>Dosis teórica<small>${u}</small></th><th>Real<small>${u}</small></th><th>Variación<small>${u}</small></th><th>Variación<small>%</small></th><th>Conclusión</th></tr></thead><tbody>${xs.map(s => `<tr><th>${esc(s.nom)}</th><td>${f(s.teo)}</td><td>${f(s.real)}</td><td>${f(s.dif)}</td><td class="${s.pct === null || P.salidaTol == null ? '' : Math.abs(s.pct) <= P.salidaTol ? 'ok' : 'no'}">${f(s.pct)}</td><td>${esc(fertConclusion(s.pct, P.salidaTol))}</td></tr>`).join('')}</tbody></table></div>`;
}
function calFichaHtml(b) {
  const F = FICHAS[b.fmt], P = fichaPar(calCtx(b) || b);
  return `<p class="nota est-info f-metodo">${ico('file')} <span>${esc(b.modo === 'seg' ? (calSegDef(b) || {}).nota || 'Vuelva a las mismas estaciones de la evaluación y anote lo que encuentra en cada una.' : F.metodo)}</span></p>${calSecs(b).map(s => fSecHtml(s, b, P)).join('')}`;
}
const calLoteInfo = l => `${l.hac}${l.zona ? ' · ' + l.zona : ''} · ${fmtHaLote(l.areaAforo || l.areaShape)}`;
function pintarFormCal() {
  const b = calB, T = b.fmt ? calTipoDef(b.fmt) : calTipoDef(b.tipo), l = LOTES[codKey(b.cod)], F = FICHAS[b.fmt], seg = b.modo === 'seg', p = seg ? calPadre(b) : null;
  const contrs = [...new Set(calTodas().map(e => e.contratista).filter(Boolean))].sort((a, c) => a.localeCompare(c, 'es')), el = $('tabCalidad'), sc = el.scrollTop;
  if (seg && !p) { calB = null; calGuardarBor(); calVista = 'lista'; toast('La evaluación de este seguimiento ya no está en el teléfono.', {tipo: 'mal'}); return pintarListaCal(); }
  const subs = T && T.subs ? T.subs.map(([lab, sub]) => ({v: lab + '|' + sub, t: calSub(lab, sub).t})) : [];
  el.innerHTML = `${calCab(seg ? calSegDef(b).t : b.modo === 'edita' ? 'Corregir evaluación' : 'Nueva evaluación de calidad')}
    <section class="ejec cal-form">
      <datalist id="calLotes">${Object.values(LOTES).filter(x => x.nPoly).map(x => `<option value="${esc(x.cod)}">${esc(x.hac)}</option>`).join('')}</datalist>
      ${seg ? `<div class="f-enc"><b>Lote ${esc(p.cod)} · ${esc(p.hac || '')}</b><span>${esc(calNom(p))} del ${esc(fechaCorta(p.fecha))}${p.contratista ? ' · ' + esc(p.contratista) : ''}</span></div>` : `
      <label class="campo">Lote<input id="calLote" list="calLotes" value="${esc(b.cod)}" placeholder="Código del lote" autocomplete="off" autocapitalize="characters" enterkeyhint="done"></label>
      <p class="pie" id="calLoteInfo">${l ? esc(calLoteInfo(l)) : b.cod ? 'No encontré ese lote.' : 'Escriba el código o use el lote donde está.'}</p>
      ${typeof GPS !== 'undefined' && GPS.lote && GPS.lote !== b.cod ? `<button type="button" class="btn ter ancho" id="calGpsLote">${ico('pin')} Usar el lote donde estoy (${esc(GPS.lote)})</button>` : ''}
      ${T ? `<div class="f-enc f-tipo">${ico(T.ico)}<div><b>${esc(F ? F.t : T.t)}</b>${F ? `<span>Formato ${esc(F.cod)}</span>` : ''}</div>${b.modo === 'edita' ? '' : '<button type="button" class="btn ter" id="calCambiar">Cambiar</button>'}</div>`
        : `<div class="campo">¿Qué labor va a evaluar?<div class="segmento cal-lab" id="calLabor">${CAL_TIPOS.map(x => `<button type="button" data-v="${x.k}">${ico(x.ico)}<span>${esc(x.t)}</span></button>`).join('')}</div></div>`}
      ${subs.length ? `<div class="campo">Tipo<div class="segmento" id="calSub" style="grid-template-columns:repeat(${Math.min(subs.length, 2)},minmax(0,1fr))">${subs.map(x => `<button type="button" data-v="${x.v}" class="${b.labor + '|' + b.sub === x.v ? 'activo' : ''}" aria-pressed="${b.labor + '|' + b.sub === x.v}">${esc(x.t)}</button>`).join('')}</div></div>` : ''}`}
      ${!T && !seg ? '' : `<div class="cal-2col"><label class="campo">Fecha<input type="date" id="calFecha" value="${esc(b.fecha)}" max="${fechaLocalTxt(new Date())}"></label>
        <label class="campo">${F ? 'Fiscal de calidad' : 'Evaluador'}<input id="calEval" value="${esc(b.evaluador)}" placeholder="Su nombre"></label></div>
      ${seg ? '' : `<label class="campo">${F ? esc(F.resp) : 'Contratista, frente o cuadrilla'}<input id="calContr" list="calContrs" value="${esc(b.contratista)}" placeholder="Quién hizo la labor"></label>
      <datalist id="calContrs">${contrs.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>`}
      ${F ? calFichaHtml(b) : calListaHtml(b)}
      <h3>Cierre</h3>
      <label class="campo">Observaciones<textarea id="calObs" rows="3" placeholder="Qué se observó…">${esc(b.obs)}</textarea></label>
      ${seg ? '' : `<label class="campo">Resultados informados a<input id="calInf" value="${esc(b.informado || '')}" placeholder="Nombre de quien recibió el resultado"><span class="ayuda">Reemplaza la firma del formato: a quién se le dieron a conocer los resultados.</span></label>
      <div class="fotos">${[0, 1].map(i => `<label class="foto${b.fotos[i] ? ' con' : ''}"><input type="file" accept="image/*" capture="environment" data-foto="${i}"><span>${ico('camera')} ${b.fotos[i] ? 'Foto ' + (i + 1) + ' ✓' : 'Foto ' + (i + 1)}</span></label>`).join('')}</div>`}
      <div id="calRes" class="cal-resbox"></div>
      <div class="acciones"><button type="button" class="btn pri" id="calFin">${ico('check')} ${seg ? 'Guardar seguimiento' : 'Terminar y guardar'}</button><button type="button" class="btn ter" id="calDesc">Descartar</button></div>`}
    </section>`;
  el.scrollTop = sc; pintarResCal();
}
/* Resultado en vivo y cálculos de la estación abierta; no toca los campos (el teclado no se cierra). */
function pintarResCal() {
  const box = $('calRes'), b = calB; if (!box || !b) return;
  if (b.fmt) {
    const ctx = calCtx(b); if (!ctx) return; const R = fichaRes(ctx), P = fichaPar(ctx), ind = b.modo === 'seg' ? R.ind.filter(x => x.seg === b.k) : R.ind;
    box.innerHTML = `<div class="nota est-${calCls(R.res)} cal-res">${R.tot ? `<b>${R.res}: ${nf0.format(R.pct)} % de cumplimiento</b><span>${R.ok} de ${R.tot} mediciones dentro de los parámetros${b.modo === 'seg' ? ' (toda la evaluación)' : ''}</span>` : '<span>El resultado aparece al anotar las mediciones.</span>'}</div>${fIndsHtml(ind)}${b.fmt === 'fert' ? fertSalidasHtml(ctx) : ''}`;
    document.querySelectorAll('#tabCalidad [data-deriv]').forEach(p => { const sec = calSec(b, p.dataset.deriv), r = calFila(b, p.dataset.deriv); p.textContent = sec && sec.deriv && filaCon(r) ? sec.deriv(r, ctx, b.cur[sec.k] || 0, P) : ''; });
    document.querySelectorAll('#tabCalidad input[data-auto]').forEach(i => { const c = calCampoDef(b, 'c', i.dataset.f), a = c && c.auto ? c.auto(b.cab) : null; i.placeholder = a ? nf4(a) : ''; });
    return;
  }
  const pend = Object.values(b.actual || {}).some(calHay);
  const r = calificar({labor: b.labor, sub: b.sub, puntos: (b.puntos || []).concat(pend ? [{v: b.actual}] : []), unaVez: b.unaVez});
  box.innerHTML = `<div class="nota est-${calCls(r.res)} cal-res">${r.tot ? `<b>${r.res}: ${nf0.format(r.pct)} % de cumplimiento</b><span>${r.ok} de ${r.tot} mediciones dentro de la meta${pend ? ' (incluye el punto sin guardar)' : ''}</span>` : '<span>El resultado aparece al anotar las mediciones.</span>'}</div>`;
}
function nuevaEvalCal(cod = '') {
  if (!calidadOk()) return;
  if (calB === null) calB = calLeerBor();
  if (calB) { if (cod && !calB.cod && calB.modo !== 'seg') calB.cod = codKey(cod); calVista = 'form'; calGuardarBor(); toast('Tiene una evaluación en curso: termínela o descártela.'); irCalidad(); return; }
  const l = cod ? LOTES[codKey(cod)] : typeof GPS !== 'undefined' && GPS.lote ? LOTES[GPS.lote] : null;
  calB = {id: 'cal' + Date.now().toString(36), modo: 'nueva', cod: l ? l.cod : '', tipo: '', fmt: '', labor: '', sub: '', fecha: fechaLocalTxt(new Date()), contratista: '', evaluador: S.tecnico || '', informado: '',
    puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], creado: Date.now()};
  calVista = 'form'; calGuardarBor(); irCalidad();
}
function irCalidad() { if (typeof cerrarHoja === 'function') cerrarHoja(); if (document.body.dataset.tab === 'calidad') renderCalidad(); else mostrarTab('calidad'); $('tabCalidad').scrollTop = 0; }
const calBorHay = b => (b.puntos || []).length || Object.keys(b.unaVez || {}).length || Object.values(b.actual || {}).some(calHay) || Object.values(b.est || {}).some(rs => rs.some(filaCon)) || Object.entries(b.cab || {}).some(([k, x]) => calHay(x) && !b._def.includes(k));
/* Valores de partida de una ficha y datos que ya trae el lote (fecha del último corte, área). */
function calPrellenar(b) {
  const l = LOTES[codKey(b.cod)]; b._def = b._def || [];
  calSecs(b).filter(s => s.tipo === 'campos').flatMap(s => s.campos).forEach(c => {
    const libre = !calHay(b.cab[c.k]) || b._def.includes(c.k), v = c.lote && l ? c.lote(l) : c.def;
    if (libre && calHay(v)) { b.cab[c.k] = typeof v === 'number' ? calRed(v) : v; if (!b._def.includes(c.k)) b._def.push(c.k); }
  });
}
async function elegirTipoCal(k, sub) {
  const b = calB, T = calTipoDef(k); if (!T) return;
  if (!sub && T.subs && k === 'cosecha') { const c = LOTES[codKey(b.cod)] && LOTES[codKey(b.cod)].cos; sub = c && c.tipo === 'Mecánico' ? 'cosecha|mecanica' : 'cosecha|manual'; }
  const [labor, s] = sub ? sub.split('|') : ['', ''];
  if ((b.fmt || b.tipo) === k && b.labor === labor && b.sub === s) return;
  b._def = b._def || [];
  if (calBorHay(b)) { if (!await preguntar('¿Cambiar la labor?', 'Se borran las mediciones anotadas para la labor anterior.', 'Cambiar', 'Cancelar')) return; }
  Object.assign(b, {tipo: T.f ? '' : k, fmt: T.f || '', labor, sub: s, puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: []});
  if (b.fmt) calPrellenar(b);
  calGuardarBor(); pintarFormCal();
}
function guardarPuntoCal(silencioso = false) {
  const vals = Object.fromEntries(Object.entries(calB.actual).filter(([, x]) => calHay(x)));
  if (!Object.keys(vals).length) { if (!silencioso) toast('Anote al menos una medición del punto.'); return false; }
  calB.puntos.push(Object.assign({v: vals, t: Date.now()}, calFix() || {})); calB.actual = {}; calGuardarBor();
  return true;
}
/* Fotos al corregir: las de la evaluación guardada no se borran hasta que la corrección se guarda. */
async function calFotosLimpiar(quedan, estaban) { for (const id of estaban.filter(x => x && !quedan.includes(x))) { try { await fotoDel(id); } catch (_) {} } }
function calTrasGuardar(e, msg) {
  calB = null; calGuardarBor(); calVista = 'lista'; renderCalidad(); $('tabCalidad').scrollTop = 0;
  if (S.colorear === 'calidad' && typeof prepararTema === 'function') { prepararTema(); restilar(); pintarLeyenda(); }
  toast(msg || `Evaluación guardada · lote ${e.cod}: ${e.res || 'sin calificar'}${e.pct === null || e.pct === undefined ? '' : ` (${nf0.format(e.pct)} %)`}.`, {tipo: e.res === 'Malo' ? 'mal' : 'bien'});
}
async function terminarEvalCal() {
  const b = calB;
  if (b.modo === 'seg') {
    const todas = calTodas(), p = todas.find(x => x.id === b.de); if (!p) return;
    if (!Object.values(b.cab).some(calHay) && !Object.values(b.est).some(rs => rs.some(filaCon))) { toast('Anote al menos un dato del seguimiento.', {tipo: 'mal'}); return; }
    Object.values(b.est).forEach(rs => { for (let i = 0; i < rs.length; i++) if (!rs[i]) rs[i] = {v: {}}; });
    p.seg = Object.assign({}, p.seg, {[b.k]: {fecha: b.fecha || fechaLocalTxt(new Date()), evaluador: (b.evaluador || '').trim(), cab: b.cab, est: b.est, obs: (b.obs || '').trim(), guardado: Date.now()}});
    const r = fichaRes(p); Object.assign(p, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res, guardado: Date.now()});
    if (!calGuardarTodas(todas)) return;
    return calTrasGuardar(p, `${calSegDef(b).t} guardada · lote ${p.cod}: ${p.res} (${nf0.format(p.pct)} %).`);
  }
  const l = LOTES[codKey(b.cod)], F = FICHAS[b.fmt], s = calSub(b.labor, b.sub);
  if (!l) { toast('Indique un lote válido.', {tipo: 'mal'}); $('calLote').focus(); return; }
  if (!F && !s) { toast('Elija la labor y el tipo.', {tipo: 'mal'}); return; }
  if (!F && Object.values(b.actual).some(calHay)) guardarPuntoCal(true); // el punto a medio llenar también cuenta
  const antes = b.modo === 'edita' ? calTodas().find(x => x.id === b.id) : null;
  const comun = {id: b.id, cod: l.cod, hac: l.hac, zona: l.zona || '', fecha: b.fecha || fechaLocalTxt(new Date()), contratista: (b.contratista || '').trim(), evaluador: (b.evaluador || S.tecnico || '').trim(), informado: (b.informado || '').trim(),
    obs: (b.obs || '').trim(), fotos: b.fotos.filter(Boolean), creado: b.creado, guardado: Date.now()};
  let e;
  if (F) {
    const conSeg = antes && Object.keys(antes.seg || {}).length, est = {};
    Object.entries(b.est).forEach(([k, rs]) => { est[k] = conSeg ? rs.map(r => r || {v: {}}) : rs.filter(filaCon); }); // con seguimientos no se compacta: las estaciones conservan su número
    e = Object.assign(comun, {fmt: b.fmt, cab: Object.fromEntries(Object.entries(b.cab).filter(([, x]) => calHay(x))), est, seg: antes ? antes.seg || {} : {}, par: antes && antes.par ? antes.par : calPar(b.fmt)});
    const r = fichaRes(e);
    if (!r.ind.some(x => x.val !== null)) { toast('Anote al menos una medición.', {tipo: 'mal'}); return; }
    const corta = F.secs.filter(x => x.tipo === 'est').map(x => [x, typeof x.n === 'function' ? x.n(e) : x.n || 1, (est[x.k] || []).filter(filaCon).length]).find(([, sug, hay]) => hay < sug);
    if (corta && !await preguntar(`¿Guardar con ${corta[2]} de ${corta[1]} ${corta[0].uno.toLowerCase()}s?`, `En «${corta[0].t}» el instructivo pide ${corta[1]}, para que el resultado represente bien la labor.`, 'Guardar así', 'Seguir midiendo')) return;
    Object.assign(e, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res});
  } else {
    const r = calificar(b);
    if (!r.tot) { toast('Anote al menos una medición.', {tipo: 'mal'}); pintarFormCal(); return; }
    if (s.vars.some(v => !v.unaVez) && b.puntos.length < CAL_PUNTOS && !await preguntar(`¿Guardar con ${b.puntos.length} punto${b.puntos.length === 1 ? '' : 's'}?`, `Se sugieren ${CAL_PUNTOS} puntos por lote para que el resultado represente bien la labor.`, 'Guardar así', 'Seguir midiendo')) { pintarFormCal(); return; }
    e = Object.assign(comun, {labor: b.labor, sub: b.sub, puntos: b.puntos, unaVez: b.unaVez, ok: r.ok, tot: r.tot, pct: calRed(r.pct), res: r.res});
  }
  const todas = calTodas().filter(x => x.id !== e.id); todas.push(e);
  if (!calGuardarTodas(todas)) return;
  if (antes) await calFotosLimpiar(e.fotos, antes.fotos || []);
  calTrasGuardar(e);
}
async function descartarEvalCal() {
  const b = calB, edita = b.modo === 'edita', seg = b.modo === 'seg';
  if (!await preguntar(seg ? '¿Descartar el seguimiento en curso?' : edita ? '¿Descartar la corrección?' : '¿Descartar la evaluación en curso?', edita ? 'La evaluación queda como estaba guardada.' : 'Se pierde lo anotado.', 'Descartar', 'Cancelar')) return;
  const guardada = edita ? calTodas().find(x => x.id === b.id) : null;
  await calFotosLimpiar(guardada ? guardada.fotos || [] : [], (b.fotos || []).filter(Boolean));
  calB = null; calGuardarBor(); calVista = 'lista'; renderCalidad();
}
/* Corregir una evaluación guardada o anotar uno de sus seguimientos: se abre como borrador. */
function calOcupado() { if (calB === null) calB = calLeerBor(); if (!calB) return false; toast('Tiene una evaluación en curso: termínela o descártela primero.'); calVista = 'form'; irCalidad(); return true; }
function corregirEvalCal(id) {
  const e = calTodas().find(x => x.id === id); if (!e || calOcupado()) return;
  calB = Object.assign({puntos: [], unaVez: {}, cab: {}, est: {}, informado: ''}, calClon(e), {modo: 'edita', tipo: e.fmt ? '' : calTipo(e), fmt: e.fmt || '', actual: {}, cur: {}, _def: [], fotos: [(e.fotos || [])[0] || '', (e.fotos || [])[1] || '']});
  calVista = 'form'; calGuardarBor(); irCalidad();
}
function seguimientoCal(id, k) {
  const e = calTodas().find(x => x.id === id), F = e && FICHAS[e.fmt], s = F && F.segs.find(x => x.k === k); if (!s || calOcupado()) return;
  const h = (e.seg || {})[k];
  calB = {id: 'seg' + Date.now().toString(36), modo: 'seg', de: id, k, fmt: e.fmt, cod: e.cod, fecha: h ? h.fecha : fechaLocalTxt(new Date()), evaluador: h ? h.evaluador : S.tecnico || e.evaluador || '', cab: h ? calClon(h.cab || {}) : {}, est: h ? calClon(h.est || {}) : {}, cur: {}, obs: h ? h.obs || '' : '', fotos: ['', ''], _def: []};
  calVista = 'form'; calGuardarBor(); irCalidad();
}

/* ── Calculadoras del formulario de riego: aforo con vertedero y área regada ── */
const _util = {L: 60, dist: ''};
function abrirUtilCal(util, k, s) {
  const b = calB, usar = v => { calFila(b, s.slice(2), true).v[k] = String(calRed(v)); calGuardarBor(); cerrarHoja(); pintarFormCal(); };
  const campo = (id, t, u, v = '') => `<label class="campo f-c"><span class="f-lab">${t} <i>${u}</i></span><input type="number" inputmode="decimal" step="any" min="0" id="${id}" value="${esc(String(v))}"></label>`;
  if (util === 'vert') {
    abrirHoja('Aforo con vertedero', `<p class="pie">Vertedero rectangular. La carga (H) es la diferencia entre la lectura en el vertedero y la lectura en el pelo de agua; el caudal sale de la misma fórmula de la tabla del instructivo.</p>
      <div class="campo">Ancho del vertedero (L), en cm<div class="segmento c4" id="uvL">${[60, 70, 80, 90, 100, 120, 400].map(x => `<button type="button" data-v="${x}" class="${_util.L === x ? 'activo' : ''}">${x}</button>`).join('')}</div></div>
      <div class="f-grid c2">${campo('uvA', 'Lectura en el vertedero', 'cm')}${campo('uvB', 'Lectura en el pelo de agua', 'cm')}</div>
      <div class="nota est-info" id="uvRes">Anote las dos lecturas.</div>
      <div class="acciones"><button type="button" class="btn pri" id="uvUsar" disabled>${ico('check')} Usar este aforo</button></div>`);
    const calc = () => { const a = calNum($('uvA').value), c = calNum($('uvB').value), H = a !== null && c !== null ? Math.abs(a - c) : null, q = H ? caudalVertedero(_util.L, H) : null;
      $('uvRes').textContent = q ? `Carga H = ${nf.format(calRed(H))} cm → ${nf.format(calRed(q))} L/s` : 'Anote las dos lecturas.'; $('uvUsar').disabled = !q; return q; };
    $('uvL').onclick = ev => { const t = ev.target.closest('button'); if (!t) return; _util.L = Number(t.dataset.v); $('uvL').querySelectorAll('button').forEach(x => x.classList.toggle('activo', x === t)); calc(); };
    $('uvA').oninput = $('uvB').oninput = calc; $('uvUsar').onclick = () => { const q = calc(); if (q) usar(q); };
  } else {
    abrirHoja('Área regada', `<p class="pie">Largo del surco × surcos regados × distancia entre surcos.</p>
      <div class="f-grid c2">${campo('uaL', 'Largo del surco', 'm')}${campo('uaN', 'Surcos regados', '')}${campo('uaD', 'Distancia entre surcos', 'm', _util.dist)}</div>
      <div class="nota est-info" id="uaRes">Anote los tres datos.</div>
      <div class="acciones"><button type="button" class="btn pri" id="uaUsar" disabled>${ico('check')} Usar esta área</button></div>`);
    const calc = () => { const L = calNum($('uaL').value), n = calNum($('uaN').value), d = calNum($('uaD').value), a = L > 0 && n > 0 && d > 0 ? L * n * d / 10000 : null;
      $('uaRes').textContent = a ? `${nf.format(calRed(a))} ha` : 'Anote los tres datos.'; $('uaUsar').disabled = !a; return a; };
    ['uaL', 'uaN', 'uaD'].forEach(id => { $(id).oninput = calc; }); $('uaUsar').onclick = () => { const a = calc(); if (a) { _util.dist = $('uaD').value; usar(a); } };
  }
}

/* ── Parámetros de la gerencia agrícola ── */
function abrirParCal() {
  abrirHoja('Parámetros de calidad', `<p class="pie">Son las metas con las que se califica cada ficha. Los instructivos remiten a «los parámetros indicados por la gerencia agrícola»: revise estos valores de partida y ajústelos. Un parámetro vacío no se califica (el dato queda informativo).</p>
    ${Object.keys(FICHAS).map(k => { const P = calPar(k); return `<h4>${esc(FICHAS[k].t)}</h4><div class="f-grid c2 f-par">${FICHA_PAR[k].map(p => `<label class="campo f-c"><span class="f-lab">${esc(p.t)} <i>${esc(p.u)}</i></span><input type="number" inputmode="decimal" step="any" data-pf="${k}" data-pk="${p.k}" value="${P[p.k] === null || P[p.k] === undefined ? '' : P[p.k]}" placeholder="sin meta"></label>`).join('')}</div>`; }).join('')}
    <div class="acciones"><button type="button" class="btn pri" id="parGuardar">${ico('check')} Guardar parámetros</button><button type="button" class="btn ter" id="parDef">Volver a los valores de partida</button></div>`, 'alta');
  const aplicar = async g => {
    try { if (g) localStorage.setItem(CAL_PAR_KEY, JSON.stringify(g)); else localStorage.removeItem(CAL_PAR_KEY); } catch (_) {}
    const todas = calTodas(), fichas = todas.filter(e => e.fmt && FICHAS[e.fmt]);
    if (fichas.length && await preguntar('¿Recalificar también las evaluaciones guardadas?', `Hay ${fichas.length} ficha${fichas.length === 1 ? '' : 's'} en este teléfono calificada${fichas.length === 1 ? '' : 's'} con los parámetros anteriores.`, 'Recalificar', 'Solo las nuevas')) {
      fichas.forEach(e => { e.par = calPar(e.fmt); const r = fichaRes(e); Object.assign(e, {ok: r.ok, tot: r.tot, pct: r.pct === null ? null : calRed(r.pct), res: r.res}); }); calGuardarTodas(todas);
      if (S.colorear === 'calidad' && typeof prepararTema === 'function') { prepararTema(); restilar(); pintarLeyenda(); }
    }
    cerrarHoja(); renderCalidad(); toast('Parámetros guardados.', {tipo: 'bien'});
  };
  $('parGuardar').onclick = () => { const g = {}; document.querySelectorAll('#hojaBody input[data-pf]').forEach(i => { (g[i.dataset.pf] || (g[i.dataset.pf] = {}))[i.dataset.pk] = calNum(i.value); }); aplicar(g); };
  $('parDef').onclick = async () => { if (await preguntar('¿Volver a los valores de partida?', 'Se pierden los parámetros que usted ajustó en este teléfono.', 'Volver', 'Cancelar')) aplicar(null); };
}

/* ── Toques y escritura en la pestaña ── */
function calUbicar(b, sk) { const r = calFila(b, sk); if (filaCon(r) && !r.lat) { const f = calFix(); if (f) Object.assign(r, f, {t: Date.now()}); } }
function calRapAdd(sk) {
  const b = calB, sec = calSec(b, sk), inp = document.querySelector(`#tabCalidad input[data-rap="${sk}"]`), v = inp ? calNum(inp.value) : null, c = sec.grupos[0].campos[0], rows = b.est[sk] || (b.est[sk] = []);
  if (v === null || v < 0) { toast('Anote los metros vacíos de la muestra (0 si no hay).'); if (inp) inp.focus(); return; }
  const largo = calNum(b.cab.largo) || 100; if (v > largo) { toast(`Una muestra de ${nf.format(largo)} m no puede tener más de ${nf.format(largo)} m vacíos.`, {tipo: 'mal'}); return; }
  if (rows.length >= (sec.max || 40)) return;
  rows.push(Object.assign({v: {[c.k]: String(v)}, t: Date.now()}, calFix() || {})); calGuardarBor(); pintarFormCal();
  const n = document.querySelector(`#tabCalidad input[data-rap="${sk}"]`); if (n && !n.disabled) n.focus({preventScroll: true});
}
function enlazarCal(el) {
  el.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'calNueva') return nuevaEvalCal();
    if (t.id === 'calSeguir') { calVista = 'form'; return renderCalidad(); }
    if (t.id === 'calXl') return excelCalidad();
    if (t.id === 'calZip' || t.dataset.calexp) return zipCalidad();
    if (t.id === 'calPar') return abrirParCal();
    if (t.dataset.seg) { const [id, k] = t.dataset.seg.split('|'); return seguimientoCal(id, k); }
    if (t.dataset.lab !== undefined && t.closest('.cal-fil')) { calFil.labor = t.dataset.lab; try { localStorage.setItem('casur_calidad_fil', JSON.stringify(calFil)); } catch (_) {} return pintarListaCal(); }
    if (t.classList.contains('cal-fila')) return abrirEvalCal(t.dataset.id);
    const b = calB; if (!b) return;
    if (t.id === 'calGpsLote') { b.cod = GPS.lote; if (b.fmt) calPrellenar(b); calGuardarBor(); return pintarFormCal(); }
    if (t.closest('#calLabor')) return elegirTipoCal(t.dataset.v, '');
    if (t.closest('#calSub')) return elegirTipoCal(b.tipo, t.dataset.v);
    if (t.id === 'calCambiar') {
      b._def = b._def || [];
      if (calBorHay(b) && !await preguntar('¿Cambiar la labor?', 'Se borran las mediciones anotadas para la labor anterior.', 'Cambiar', 'Cancelar')) return;
      Object.assign(b, {tipo: '', fmt: '', labor: '', sub: '', puntos: [], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, _def: []}); calGuardarBor(); return pintarFormCal();
    }
    if (t.id === 'calPtGuardar') { if (guardarPuntoCal()) { pintarFormCal(); const h = el.querySelector('.cal-act'); if (h) h.scrollIntoView({block: 'start'}); toast(`Punto ${b.puntos.length} guardado.`, {tipo: 'bien'}); } return; }
    if (t.dataset.quitar !== undefined) { if (await preguntar(`¿Quitar el punto ${Number(t.dataset.quitar) + 1}?`, '', 'Quitar', 'Cancelar')) { b.puntos.splice(Number(t.dataset.quitar), 1); calGuardarBor(); pintarFormCal(); } return; }
    if (t.id === 'calFin') return terminarEvalCal();
    if (t.id === 'calDesc') return descartarEvalCal();
    if (t.dataset.ir !== undefined) { // otra estación: la que se deja queda con su GPS
      const sk = t.dataset.sec; calUbicar(b, sk); b.cur[sk] = Number(t.dataset.ir); calGuardarBor(); pintarFormCal();
      const c = el.querySelector(`.f-card[data-sec="${sk}"]`); if (c) { c.scrollIntoView({block: 'start'}); el.scrollTop = Math.max(0, el.scrollTop - 64); }
      return;
    }
    if (t.dataset.limpiar) { const sk = t.dataset.limpiar, sec = calSec(b, sk), i = b.cur[sk] || 0;
      if (await preguntar(`¿Borrar los datos de la ${sec.uno.toLowerCase()} ${i + 1}?`, '', 'Borrar', 'Cancelar')) { b.est[sk][i] = {v: {}}; calGuardarBor(); pintarFormCal(); } return; }
    if (t.dataset.todo) { const sec = calSec(b, t.dataset.todo); sec.campos.forEach(c => { b.cab[c.k] = sec.todo; }); calGuardarBor(); return pintarFormCal(); }
    if (t.dataset.util) return abrirUtilCal(t.dataset.util, t.dataset.f, t.dataset.s);
    if (t.dataset.rapadd) return calRapAdd(t.dataset.rapadd);
    if (t.dataset.rapx !== undefined) { const sk = t.dataset.sec, i = Number(t.dataset.rapx), sec = calSec(b, sk), c = sec.grupos[0].campos[0];
      if (await preguntar(`¿Quitar la ${sec.uno.toLowerCase()} ${i + 1}?`, `Tiene ${b.est[sk][i].v[c.k]} ${c.u} vacíos.`, 'Quitar', 'Cancelar')) { b.est[sk].splice(i, 1); calGuardarBor(); pintarFormCal(); } return; }
    const op = t.closest('.f-op');
    if (op) { // opción de una ficha: tocar la elegida la quita
      const s = op.dataset.s, k = op.dataset.f, dest = s === 'c' ? b.cab : calFila(b, s.slice(2), true).v, v = dest[k] === t.dataset.v ? '' : t.dataset.v;
      if (v) dest[k] = v; else delete dest[k];
      if (s === 'c') b._def = (b._def || []).filter(x => x !== k); else calMarcarFila(el, b, s.slice(2));
      op.querySelectorAll('button').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('activo', on); x.setAttribute('aria-pressed', on); });
      const c = calCampoDef(b, s, k), ok = c ? fOk(c, v, null) : null, cont = op.closest('.f-c');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      calGuardarBor(); return pintarResCal();
    }
    const seg = t.closest('.cal-op');
    if (seg) {
      const k = seg.dataset.k, dest = seg.dataset.s === 'u' ? b.unaVez : b.actual, v = dest[k] === t.dataset.v ? '' : t.dataset.v;
      if (v) dest[k] = v; else delete dest[k];
      seg.querySelectorAll('button').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('activo', on); x.setAttribute('aria-pressed', on); });
      const vd = calSub(b.labor, b.sub).vars.find(x => x.k === k), ok = calCumple(vd, v), cont = seg.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      calGuardarBor(); pintarResCal();
    }
  });
  el.addEventListener('input', e => {
    const t = e.target, b = calB; if (!b) return;
    if (t.dataset.f) { // campo de una ficha: va directo al borrador
      const s = t.dataset.s, k = t.dataset.f, c = calCampoDef(b, s, k), dest = s === 'c' ? b.cab : calFila(b, s.slice(2), true).v, v = c && c.tipo === 'lote' ? t.value.trim().toUpperCase() : t.value;
      if (v === '') delete dest[k]; else dest[k] = v;
      if (s === 'c') b._def = (b._def || []).filter(x => x !== k); else calMarcarFila(el, b, s.slice(2));
      const ok = c ? fOk(c, v, fichaPar(calCtx(b) || b)) : null, cont = t.closest('.f-c');
      if (cont) { if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0'; }
      pintarResCal(); return calGuardarBorLuego();
    }
    if (t.dataset.k && t.type === 'number') {
      const dest = t.dataset.s === 'u' ? b.unaVez : b.actual; if (t.value === '') delete dest[t.dataset.k]; else dest[t.dataset.k] = t.value;
      const vd = calSub(b.labor, b.sub).vars.find(x => x.k === t.dataset.k), ok = calCumple(vd, t.value), cont = t.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      const cv = cont.querySelector('.cal-conv'); if (cv) cv.textContent = calNum(t.value) === null ? '' : `= ${nf.format(calRed(calValor(vd, t.value)))} ${vd.uc}`;
      pintarResCal();
    } else if (t.id === 'calEval') b.evaluador = t.value;
    else if (t.id === 'calContr') b.contratista = t.value;
    else if (t.id === 'calInf') b.informado = t.value;
    else if (t.id === 'calObs') b.obs = t.value;
    else if (t.id === 'calFecha') { b.fecha = t.value; pintarResCal(); }
    else if (t.id === 'calLote') {
      b.cod = t.value.trim().toUpperCase(); const l = LOTES[codKey(b.cod)], i = $('calLoteInfo');
      if (i) i.textContent = l ? calLoteInfo(l) : b.cod ? 'No encontré ese lote.' : 'Escriba el código o use el lote donde está.';
    } else return;
    calGuardarBorLuego();
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.rap) { e.preventDefault(); calRapAdd(e.target.dataset.rap); } });
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'calDias') { calFil.dias = Number(t.value); try { localStorage.setItem('casur_calidad_fil', JSON.stringify(calFil)); } catch (_) {} return pintarListaCal(); }
    if (t.id === 'calLote' && calB && calB.fmt && LOTES[codKey(calB.cod)]) { calPrellenar(calB); calGuardarBor(); return pintarFormCal(); } // el lote trae su área y su último corte
    if (t.dataset.foto !== undefined && t.files && t.files[0] && calB) {
      const i = Number(t.dataset.foto), guardada = calB.modo === 'edita' ? (calTodas().find(x => x.id === calB.id) || {}).fotos || [] : [];
      try {
        const data = await comprimirFoto(t.files[0]), id = `${calB.id}_f${i}_${Date.now().toString(36)}`, f = calFix() || {};
        await fotoPut({id, codlote: codKey(calB.cod || ''), created_at: new Date().toISOString(), lat: f.lat || '', lng: f.lng || '', precision_m: f.acc || '', mime: 'image/jpeg', file_name: `calidad_${calB.cod || 'lote'}_${id}.jpg`, data_url: data});
        if (calB.fotos[i] && !guardada.includes(calB.fotos[i])) { try { await fotoDel(calB.fotos[i]); } catch (_) {} }
        calB.fotos[i] = id; calGuardarBor(); pintarFormCal();
      } catch (err) { toast('No se pudo guardar la foto: ' + err.message, {tipo: 'mal'}); }
    }
  });
}
/* La estación que recibe su primer dato toma la ubicación GPS y su número queda marcado. */
function calMarcarFila(el, b, sk) {
  const r = calFila(b, sk), i = b.cur[sk] || 0; if (!r) return;
  if (!r.lat && filaCon(r)) { const f = calFix(); if (f) Object.assign(r, f, {t: Date.now()}); }
  const chip = el.querySelector(`.f-chips button[data-sec="${sk}"][data-ir="${i}"]`); if (chip) chip.classList.toggle('con', filaCon(r));
  const n = el.querySelector(`[data-con="${sk}"]`), g = el.querySelector(`[data-gps="${sk}"]`); if (n) n.textContent = (b.est[sk] || []).filter(filaCon).length; if (g) g.innerHTML = calGpsTxt(r);
}

/* ── Detalle de una evaluación guardada ── */
const fValTxt = (c, x, cab) => !calHay(x) ? (c.auto && cab && c.auto(cab) ? nf4(c.auto(cab)) + ' (calculado)' : '') : c.tipo === 'fecha' ? fechaCorta(x) : c.tipo ? String(x) : calNum(x) === null ? String(x) : `${nf.format(calNum(x))}${c.u ? ' ' + c.u : ''}`;
function fCamposHtml(sec, cab) {
  if (sec.todo) {
    const xs = sec.campos.filter(c => calHay(cab[c.k])), mal = xs.filter(c => cab[c.k] !== sec.todo); if (!xs.length) return '';
    return `<h4>${esc(sec.t)}</h4><p class="f-lista ${mal.length ? 'no' : 'ok'}">${mal.length ? `${ico('alert')} ${mal.map(c => `${esc(c.t)}: ${esc(cab[c.k])}`).join(' · ')}` : `${ico('check')} Todo «${esc(sec.todo)}» (${xs.length} de ${sec.campos.length} revisados)`}</p>`;
  }
  const kvs = sec.campos.map(c => kv(c.t, fValTxt(c, cab[c.k], cab))).join('');
  return kvs ? `<h4>${esc(sec.t)}</h4><div class="kvs">${kvs}</div>` : '';
}
function fTablaHtml(sec, rows, P) {
  const cs = sec.grupos.flatMap(g => g.campos.map(c => g.pre ? Object.assign({}, c, {t: `${g.pre} · ${c.t}`}) : c)), idx = (rows || []).map((r, i) => i).filter(i => filaCon(rows[i])); if (!idx.length) return '';
  if (sec.modo === 'rapido') return `<h4>${esc(sec.t)}</h4><div class="f-raps solo">${idx.map(i => `<span><small>${i + 1}</small><b>${esc(nf.format(calNum(rows[i].v[cs[0].k]) || 0))}</b></span>`).join('')}</div>`;
  return `<h4>${esc(sec.t)}</h4><div class="tabla-cal"><table><thead><tr><th>${esc(sec.uno)}</th>${cs.map(c => `<th>${esc(c.t)}${c.u || c.um ? `<small>${esc(c.u || c.um)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${idx.map(i => `<tr><th>${i + 1}${rows[i].lat ? ' ' + ico('pin') : ''}</th>${cs.map(c => { const x = rows[i].v[c.k], ok = fOk(c, x, P); return `<td class="${ok === null ? '' : ok ? 'ok' : 'no'}">${calHay(x) ? esc(c.tipo || calNum(x) === null ? String(x) : nf.format(calNum(x))) : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
async function calPintarFotos(e) {
  const box = $('calFotos');
  if (box) for (const f of e.fotos) { try { const r = await fotoGet(f); if (r && r.data_url && $('calFotos') === box) { const img = document.createElement('img'); img.src = r.data_url; img.alt = 'Foto de la evaluación'; box.appendChild(img); } } catch (_) {} }
}
function calAccionesHtml(e) { return `<div class="acciones cal-acc"><button type="button" class="btn sec" id="calVerLote">${ico('map')} Ver lote</button><button type="button" class="btn sec" id="calXlUna">${ico('download')} Excel</button><button type="button" class="btn ter" id="calCorregir">${ico('edit')} Corregir</button><button type="button" class="btn ter" id="calBorrar">${ico('trash')} Eliminar</button></div>`; }
function calAccionesEnlazar(e) {
  $('calVerLote').onclick = () => { cerrarHoja(); mostrarTab('mapa'); seleccionarLote(e.cod, {zoom: true}); };
  $('calXlUna').onclick = () => excelEvalCal(e.id);
  $('calCorregir').onclick = () => corregirEvalCal(e.id);
  $('calBorrar').onclick = async () => {
    if (!await preguntar('¿Eliminar esta evaluación?', 'Se borra de este teléfono, con sus seguimientos. Si la necesita, descargue antes el Excel.', 'Eliminar', 'Cancelar')) return;
    calGuardarTodas(calTodas().filter(x => x.id !== e.id)); for (const f of e.fotos || []) { try { await fotoDel(f); } catch (_) {} }
    cerrarHoja(); renderCalidad(); if (typeof selCod !== 'undefined' && selCod) renderCard(); toast('Evaluación eliminada.');
  };
  calPintarFotos(e);
}
function abrirFichaCal(e) {
  const F = FICHAS[e.fmt], R = fichaRes(e), P = fichaPar(e), segs = fichaSegs(e), cab = e.cab || {};
  abrirHoja(`${F.t} · lote ${e.cod}`, `
    <div class="nota est-${calCls(R.res)} cal-res">${R.tot ? `<b>${R.res}: ${nf0.format(R.pct)} % de cumplimiento</b><span>${R.ok} de ${R.tot} mediciones dentro de los parámetros</span>` : '<span>Sin mediciones con parámetro.</span>'}</div>
    <div class="kvs">${kv('Fecha', fechaCorta(e.fecha))}${kv('Lote', e.cod + ' · ' + (e.hac || ''))}${kv(F.resp, e.contratista)}${kv('Fiscal de calidad', e.evaluador)}${kv('Zona', e.zona)}${kv('Formato', F.cod)}${kv('Resultados informados a', e.informado)}</div>
    <h4>Resultados</h4>${fIndsHtml(R.ind) || '<p class="vacio">Sin resultados.</p>'}
    ${e.fmt === 'fert' ? fertSalidasHtml(e) : ''}
    ${segs.length ? `<h4>Seguimientos</h4><div class="cos-lista">${segs.map(x => `<button type="button" class="cos-fila" data-segk="${x.s.k}"><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b><span class="cos-nom"><b>${esc(x.s.t)}</b><small>${x.hecho ? `Anotado el ${esc(fechaCorta(x.hecho.fecha))} · toque para corregir` : `Toca el ${esc(fechaCorta(x.toca))} · toque para anotarlo`}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : ''}
    ${F.secs.map(s => s.tipo === 'campos' ? fCamposHtml(s, cab) : fTablaHtml(s, (e.est || {})[s.k], P)).join('')}
    ${segs.filter(x => x.hecho).map(x => x.s.secs.map(s => s.tipo === 'campos' ? fCamposHtml(Object.assign({}, s, {t: `${x.s.t} · ${s.t.toLowerCase()}`}), x.hecho.cab || {}) : fTablaHtml(Object.assign({}, s, {t: x.s.t}), (x.hecho.est || {})[s.k], P)).join('') + (x.hecho.obs ? `<p class="pie">${esc(x.hecho.obs)}</p>` : '')).join('')}
    ${e.obs ? `<h4>Observaciones</h4><p>${esc(e.obs)}</p>` : ''}
    ${(e.fotos || []).length ? `<div class="cal-fotos" id="calFotos"></div>` : ''}
    ${calAccionesHtml(e)}`, 'alta');
  document.querySelectorAll('#hojaBody [data-segk]').forEach(b => { b.onclick = () => seguimientoCal(e.id, b.dataset.segk); });
  calAccionesEnlazar(e);
}
function abrirEvalCal(id) {
  const e = calTodas().find(x => x.id === id); if (!e) return;
  if (e.fmt) { if (FICHAS[e.fmt]) abrirFichaCal(e); return; }
  const s = calSub(e.labor, e.sub), pv = calPorVariable(e), porPunto = s ? s.vars.filter(v => !v.unaVez) : [];
  const celda = (v, x) => { const c = calCumple(v, x); return c === null ? '<td>—</td>' : `<td class="${c ? 'ok' : 'no'}">${esc(v.tipo === 'num' ? nf.format(calNum(x)) : x)}</td>`; };
  abrirHoja(`${calNom(e)} · lote ${e.cod}`, `
    <div class="nota est-${calCls(e.res)} cal-res"><b>${e.res}: ${nf0.format(e.pct)} % de cumplimiento</b><span>${e.ok} de ${e.tot} mediciones dentro de la meta</span></div>
    <div class="kvs">${kv('Fecha', fechaCorta(e.fecha))}${kv('Lote', e.cod + ' · ' + (e.hac || ''))}${kv('Contratista, frente o cuadrilla', e.contratista)}${kv('Evaluador', e.evaluador)}${kv('Puntos de muestreo', String((e.puntos || []).length))}${kv('Zona', e.zona)}${kv('Resultados informados a', e.informado)}</div>
    <h4>Resultado por variable</h4>
    <div class="cal-vars">${pv.map(x => `<div class="${x.n ? (x.ok === x.n ? 'ok' : x.ok / x.n >= .75 ? 'medio' : 'no') : ''}"><span>${esc(x.v.t)}<small>Meta ${esc(metaTxt(x.v))}</small></span><b>${x.n ? esc(x.val) : '—'}<small>${x.n ? `${x.ok} de ${x.n} cumplen` : 'sin dato'}</small></b></div>`).join('')}</div>
    ${porPunto.length && (e.puntos || []).length ? `<h4>Puntos</h4><div class="tabla-cal"><table><thead><tr><th>Punto</th>${porPunto.map(v => `<th>${esc(v.t)}<small>${esc(v.u)}</small></th>`).join('')}</tr></thead><tbody>${e.puntos.map((p, i) => `<tr><th>${i + 1}${p.lat ? ' ' + ico('pin') : ''}</th>${porPunto.map(v => celda(v, p.v[v.k])).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${e.obs ? `<h4>Observaciones</h4><p>${esc(e.obs)}</p>` : ''}
    ${(e.fotos || []).length ? `<div class="cal-fotos" id="calFotos"></div>` : ''}
    ${calAccionesHtml(e)}`);
  calAccionesEnlazar(e);
}
/* Tarjeta del lote: últimas evaluaciones, seguimientos que tocan y botón para evaluar. */
function calidadLoteHtml(l) {
  if (!calidadOk()) return '';
  const todas = calTodas().filter(e => e.cod === l.cod), es = todas.slice().sort(calOrden).slice(0, 3), pend = calPendientes(todas).filter(p => p.x.estado !== 'espera');
  return `<h4>${ico('calidad')} Control de calidad</h4>
    ${pend.length ? `<div class="cos-lista cal-lote">${pend.map(({e, x}) => `<button type="button" class="cos-fila" onclick="seguimientoCal('${esc(e.id)}','${x.s.k}')"><b class="cal-pct est-${segCls(x)}">${segCuando(x)}</b><span class="cos-nom"><b>${esc(x.s.t)}</b><small>${esc(calNom(e))} del ${esc(fechaCortaDM(e.fecha))}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : ''}
    ${es.length ? `<div class="cos-lista cal-lote">${es.map(e => `<button type="button" class="cos-fila" onclick="abrirEvalCal('${esc(e.id)}')">${calPctChip(e.pct, e.res)}<span class="cos-nom"><b>${esc(calNom(e))}</b><small>${esc(fechaCorta(e.fecha))}${e.contratista ? ' · ' + esc(e.contratista) : ''}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : '<p class="pie">Sin evaluaciones de calidad en este teléfono.</p>'}
    <button type="button" class="btn sec ancho" onclick="nuevaEvalCal('${esc(l.cod)}')">${ico('plus')} Evaluar calidad</button>`;
}
/* Las fotos de Calidad solo viven en este teléfono: el ZIP las saca junto con el Excel (fotos/fecha_lote_labor_id_n.jpg). */
const calFotosUsadas = () => new Set(calTodas().concat(calLeerBor() || []).flatMap(e => e.fotos || []).filter(Boolean));
async function zipCalidad() {
  const x = await excelCalidad(true); if (!x) return;
  const hoy = fechaLocalTxt(new Date()), archivos = [{nombre: `calidad_agricola_${hoy}.xlsx`, datos: new Uint8Array(await x.libro.arrayBuffer()), fecha: new Date()}];
  const nombre = new Map(); x.es.forEach(e => (e.fotos || []).filter(Boolean).forEach((id, i) => nombre.set(id, `fotos/${e.fecha}_${String(e.cod).replace(/[^\w-]/g, '')}_${String(calTipo(e)).replace(/[^\w-]/g, '')}_${String(e.id).slice(-6)}_${i + 1}.jpg`)));
  (await fotoAll().catch(() => [])).forEach(r => { const n = nombre.get(r.id); if (n && r.data_url) archivos.push({nombre: n, datos: dataUrlBytes(r.data_url), fecha: fechaValida(r.created_at) || new Date()}); });
  descargarBlob(`calidad_agricola_${hoy}.zip`, crearZip(archivos));
  if (x.es.length === calTodas().length) { marcarExportado('cal'); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); } toast(`ZIP generado: Excel y ${archivos.length - 1} foto(s).`, {tipo: 'bien'});
}
