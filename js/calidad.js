/* ── Control de calidad agrícola ──
   Evaluaciones de labores en campo por lote: cosecha, siembra, aplicaciones y suelo/riego/malezas.
   Cada punto de muestreo es de 10 m de surco y guarda su ubicación GPS. Cada medición se compara con su meta y el
   % de cumplimiento da la calificación: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %.
   Se guardan en el teléfono (como la Bitácora) y se entregan en Excel. Solo con el módulo activado por el administrador. */
const CAL_DATOS = 'casur_calidad_v1', CAL_BOR = 'casur_calidad_borrador', CAL_PUNTOS = 5;
const vPerd = max => ({k: 'perdidas', t: 'Caña dejada en campo', tipo: 'num', u: 'kg en 10 m', conv: 1 / 1.5, uc: 't/ha', max, ayuda: 'Pese la caña que quedó en 10 m de surco; se convierte a t/ha (surcos a 1.50 m).'});
const vToc = max => ({k: 'tocon', t: 'Altura de tocón', tipo: 'num', u: 'cm', max, ayuda: 'Promedio de 10 tocones del punto.'});
const vDesp = {k: 'despunte', t: 'Tallos mal despuntados', tipo: 'num', u: '%', max: 5, ayuda: 'De 20 tallos del punto, qué porcentaje quedó mal despuntado.'};
const vMat = max => ({k: 'materia', t: 'Materia extraña (muestra)', tipo: 'num', u: '%', max, unaVez: true});
const vQuema = {k: 'quema', t: 'Calidad de la quema', tipo: 'opc', ops: ['Buena', 'Regular', 'Mala'], ok: ['Buena'], unaVez: true};
const vDosis = {k: 'dosis', t: 'Dosis real frente a la programada', tipo: 'num', u: '%', min: 95, max: 105, unaVez: true, ayuda: 'Producto aplicado ÷ producto programado para el área × 100.'};
const vCob = {k: 'cobertura', t: 'Cobertura correcta en el punto', tipo: 'si'};
const vCal = {k: 'calibrado', t: 'Equipo calibrado y viento adecuado', tipo: 'si', unaVez: true};
const CAL_LABORES = [
  {k: 'cosecha', t: 'Cosecha', ico: 'truck', subs: [
    {k: 'manual', t: 'Corte manual', vars: [vPerd(1.5), vToc(3), vDesp, vMat(3), vQuema]},
    {k: 'mecanica', t: 'Corte mecánico', vars: [vPerd(2.5), vToc(5), vDesp, {k: 'cepas', t: 'Cepas arrancadas', tipo: 'num', u: 'cepas', max: 1}, vMat(5), vQuema]}]},
  {k: 'siembra', t: 'Siembra', ico: 'sprout', subs: [
    {k: 'siembra', t: 'Siembra', vars: [{k: 'yemas', t: 'Yemas viables por metro', tipo: 'num', u: 'yemas/m', min: 12}, {k: 'fallas', t: 'Fallas mayores de 50 cm', tipo: 'num', u: 'fallas', max: 1},
      {k: 'prof', t: 'Profundidad del surco', tipo: 'num', u: 'cm', min: 25, max: 35}, {k: 'tapado', t: 'Tapado de la semilla', tipo: 'num', u: 'cm', min: 5, max: 8}, {k: 'dist', t: 'Distancia entre surcos', tipo: 'num', u: 'm', min: 1.45, max: 1.55}]},
    {k: 'germinacion', t: 'Germinación (30–45 días)', vars: [{k: 'germ', t: 'Germinación', tipo: 'num', u: '%', min: 70}]}]},
  {k: 'aplic', t: 'Aplicaciones', ico: 'droplet', subs: [
    {k: 'fertilizacion', t: 'Fertilización', vars: [vDosis, vCob, {k: 'ubicacion', t: 'Bien ubicado e incorporado', tipo: 'si', ayuda: 'A 10–15 cm de la cepa y a 5–10 cm de profundidad.'}, {k: 'dano', t: 'Daño al cultivo', tipo: 'no'}, vCal]},
    {k: 'herbicida', t: 'Herbicida', vars: [vDosis, vCob, {k: 'control', t: 'Control de malezas a 15–30 días', tipo: 'num', u: '%', min: 85}, {k: 'dano', t: 'Daño al cultivo o deriva', tipo: 'no'}, vCal]},
    {k: 'madurante', t: 'Madurante', vars: [vDosis, vCob, {k: 'dano', t: 'Deriva o daño fuera del lote', tipo: 'no'}, vCal]}]},
  {k: 'suelo', t: 'Suelo, riego y malezas', ico: 'leaf', subs: [
    {k: 'preparacion', t: 'Preparación de suelo', vars: [{k: 'subsuelo', t: 'Profundidad del subsuelo', tipo: 'num', u: 'cm', min: 40}, {k: 'terrones', t: 'Terrones de más de 10 cm', tipo: 'num', u: '%', max: 20}]},
    {k: 'riego', t: 'Riego', vars: [{k: 'lamina', t: 'Lámina aplicada frente a la programada', tipo: 'num', u: '%', min: 90, max: 110, unaVez: true}, {k: 'llega', t: 'El agua llega al final del surco', tipo: 'si'}, {k: 'encharc', t: 'Encharcamiento o erosión', tipo: 'no'}]},
    {k: 'malezas', t: 'Control de malezas', vars: [{k: 'cobmal', t: 'Cobertura de malezas', tipo: 'num', u: '%', max: 10}]}]}
];
const calLabor = k => CAL_LABORES.find(x => x.k === k) || null;
const calSub = (l, s) => { const L = calLabor(l); return L ? L.subs.find(x => x.k === s) || null : null; };
const calNom = e => { const L = calLabor(e.labor), s = calSub(e.labor, e.sub); return !L ? e.labor || '' : s && s.t !== L.t ? L.t + ' · ' + s.t : L.t; };
const calNum = x => { if (x === '' || x === null || x === undefined) return null; const n = Number(String(x).replace(',', '.')); return isFinite(n) ? n : null; };
const calRed = n => Math.round(n * 100) / 100;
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
function calLeerBor() { try { return JSON.parse(localStorage.getItem(CAL_BOR) || 'null'); } catch (_) { return null; } }
function calGuardarBor() { clearTimeout(_calBorT); try { if (calB) localStorage.setItem(CAL_BOR, JSON.stringify(calB)); else localStorage.removeItem(CAL_BOR); } catch (_) {} }
const calGuardarBorLuego = () => { clearTimeout(_calBorT); _calBorT = setTimeout(calGuardarBor, 400); };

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
  const desde = calFil.dias ? fechaLocalTxt(new Date(Date.now() - calFil.dias * 864e5)) : '', lim = alcanceActivo();
  return calTodas().filter(e => (!calFil.labor || e.labor === calFil.labor) && (!desde || e.fecha >= desde) && (!lim || LOTES[e.cod])).sort(calOrden);
}
function calGrupos(es, clave, nombre) {
  const g = new Map(); es.forEach(e => { const k = clave(e); (g.get(k) || g.set(k, []).get(k)).push(e); });
  return [...g].map(([k, xs]) => ({k, nom: nombre ? nombre(xs[0]) : k, n: xs.length, pct: xs.reduce((s, e) => s + (e.pct || 0), 0) / xs.length, malos: xs.filter(e => e.res === 'Malo').length})).sort((a, b) => b.n - a.n || a.pct - b.pct);
}
const calPctChip = (pct, res) => `<b class="cal-pct est-${calCls(res)}">${pct === null || pct === undefined ? '—' : nf0.format(pct) + ' %'}</b>`;
function pintarListaCal() {
  const es = calFiltradas(), todas = calTodas().length, n = es.length, prom = n ? es.reduce((s, e) => s + (e.pct || 0), 0) / n : null;
  const cuenta = r => es.filter(e => e.res === r).length;
  const fila = g => `<div class="cal-g"><span class="cal-g-nom">${esc(g.nom)}<small>${g.n} evaluaci${g.n === 1 ? 'ón' : 'ones'}${g.malos ? ` · ${g.malos} mala${g.malos === 1 ? '' : 's'}` : ''}</small></span><span class="cal-barra"><i class="est-${calCls(calResDe(g.pct))}" style="width:${Math.max(2, g.pct).toFixed(1)}%"></i></span>${calPctChip(g.pct, calResDe(g.pct))}</div>`;
  $('tabCalidad').innerHTML = `${calCab('Calidad agrícola · registros en este teléfono')}
    <section class="ejec cal">
      ${calB ? `<div class="nota est-medio cal-curso">${ico('rotate')} <span>Evaluación en curso${calB.cod ? ': lote ' + esc(calB.cod) : ''}${calB.labor ? ' · ' + esc(calNom(calB)) : ''} (${(calB.puntos || []).length} punto${(calB.puntos || []).length === 1 ? '' : 's'})</span><button type="button" class="btn pri" id="calSeguir">Continuar</button></div>`
        : `<button type="button" class="btn pri ancho cal-nueva" id="calNueva">${ico('plus')} Nueva evaluación</button>`}
      <div class="chips-fil cal-fil" role="group" aria-label="Labor"><button type="button" data-lab="" class="${calFil.labor ? '' : 'activo'}" aria-pressed="${!calFil.labor}">Todas</button>${CAL_LABORES.map(L => `<button type="button" data-lab="${L.k}" class="${calFil.labor === L.k ? 'activo' : ''}" aria-pressed="${calFil.labor === L.k}">${esc(L.t)}</button>`).join('')}</div>
      <select id="calDias" class="cal-dias" aria-label="Período">${[[30, 'Últimos 30 días'], [90, 'Últimos 90 días'], [365, 'Último año'], [0, 'Todo']].map(([d, t]) => `<option value="${d}" ${Number(calFil.dias) === d ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="cifras c4">${cifra('Evaluaciones', nf0.format(n))}${cifra('Cumplimiento', prom === null ? '—' : conUnidad(nf0.format(prom), ' %'), prom === null ? '' : 'c-est')}${cifra('Buenas', nf0.format(cuenta('Bueno')))}${cifra('Malas', nf0.format(cuenta('Malo')))}</div>
      <p class="pie">Bueno ≥ 90 % de las mediciones dentro de la meta · Regular 75–89 % · Malo &lt; 75 %.</p>
      ${n ? `<h3>Por labor</h3><div class="cal-gs">${calGrupos(es, e => e.labor + '|' + e.sub, calNom).map(fila).join('')}</div>
      <h3>Por contratista, frente o cuadrilla</h3><div class="cal-gs">${calGrupos(es, e => e.contratista || 'Sin dato').map(fila).join('')}</div>
      <h3>Evaluaciones</h3><div class="cos-lista">${es.map(e => `<button type="button" class="cos-fila cal-fila" data-id="${esc(e.id)}">${calPctChip(e.pct, e.res)}
        <span class="cos-nom"><b>Lote ${esc(e.cod)}</b> ${esc(e.hac || '')}<small>${esc(fechaCortaDM(e.fecha))} · ${esc(calNom(e))}${e.contratista ? ' · ' + esc(e.contratista) : ''}</small></span>${ico('chevRight')}</button>`).join('')}</div>`
        : `<p class="vacio">${todas ? 'No hay evaluaciones con este filtro.' : 'Todavía no hay evaluaciones en este teléfono. Toque «Nueva evaluación» o «Evaluar calidad» en la tarjeta de un lote.'}</p>`}
      ${todas ? avisoExportarHtml(sinExportar('cal', calTodas().map(e => e.guardado || e.creado)), ['evaluación', 'evaluaciones', true], '<button type="button" class="enlace" data-calexp="1">Exportar Excel y fotos</button>') : ''}
      ${todas ? `<button type="button" class="btn sec ancho" id="calXl">${ico('download')} Excel de calidad (${nf0.format(n)} evaluaci${n === 1 ? 'ón' : 'ones'})</button>` : ''}
      ${todas && calFiltradas().some(e => (e.fotos || []).some(Boolean)) ? `<button type="button" class="btn ter ancho" id="calZip">${ico('download')} Excel y fotos (ZIP)</button>` : ''}
    </section>`;
}
function calFix() { const f = typeof GPS !== 'undefined' ? GPS.fix : null; return f && Date.now() - (f.reloj || 0) < 30000 ? {lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)), acc: Math.round(f.acc)} : null; }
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
function pintarFormCal() {
  const b = calB, L = calLabor(b.labor), s = calSub(b.labor, b.sub), l = LOTES[b.cod], porPunto = s ? s.vars.filter(v => !v.unaVez) : [], unaVez = s ? s.vars.filter(v => v.unaVez) : [];
  const f = calFix(), ptsRes = p => { const r = calificar({labor: b.labor, sub: b.sub, puntos: [p], unaVez: {}}); return r.tot ? `${r.ok} de ${r.tot} cumplen` : 'sin mediciones'; };
  const contrs = [...new Set(calTodas().map(e => e.contratista).filter(Boolean))].sort((a, c) => a.localeCompare(c, 'es'));
  $('tabCalidad').innerHTML = `${calCab('Nueva evaluación de calidad')}
    <section class="ejec cal-form">
      <label class="campo">Lote<input id="calLote" list="calLotes" value="${esc(b.cod)}" placeholder="Código del lote" autocomplete="off" autocapitalize="characters" enterkeyhint="done"></label>
      <datalist id="calLotes">${Object.values(LOTES).filter(x => x.nPoly).map(x => `<option value="${esc(x.cod)}">${esc(x.hac)}</option>`).join('')}</datalist>
      <p class="pie" id="calLoteInfo">${l ? `${esc(l.hac)}${l.zona ? ' · ' + esc(l.zona) : ''} · ${fmtHaLote(l.areaAforo || l.areaShape)}` : b.cod ? 'No encontré ese lote.' : 'Escriba el código o use el lote donde está.'}</p>
      ${typeof GPS !== 'undefined' && GPS.lote && GPS.lote !== b.cod ? `<button type="button" class="btn ter ancho" id="calGpsLote">${ico('pin')} Usar el lote donde estoy (${esc(GPS.lote)})</button>` : ''}
      <div class="campo">Labor<div class="segmento cal-lab" id="calLabor">${CAL_LABORES.map(x => `<button type="button" data-v="${x.k}" class="${b.labor === x.k ? 'activo' : ''}" aria-pressed="${b.labor === x.k}">${ico(x.ico)}<span>${esc(x.t)}</span></button>`).join('')}</div></div>
      ${L && L.subs.length > 1 ? `<div class="campo">Tipo<div class="segmento" id="calSub" style="grid-template-columns:repeat(${L.subs.length},minmax(0,1fr))">${L.subs.map(x => `<button type="button" data-v="${x.k}" class="${b.sub === x.k ? 'activo' : ''}" aria-pressed="${b.sub === x.k}">${esc(x.t)}</button>`).join('')}</div></div>` : ''}
      <div class="cal-2col"><label class="campo">Fecha<input type="date" id="calFecha" value="${esc(b.fecha)}" max="${fechaLocalTxt(new Date())}"></label>
        <label class="campo">Evaluador<input id="calEval" value="${esc(b.evaluador)}" placeholder="Su nombre"></label></div>
      <label class="campo">Contratista, frente o cuadrilla<input id="calContr" list="calContrs" value="${esc(b.contratista)}" placeholder="Quién hizo la labor"></label>
      <datalist id="calContrs">${contrs.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
      ${!s ? '<p class="vacio">Elija la labor y el tipo para ver qué se mide.</p>' : `
      ${porPunto.length ? `<h3>Puntos de muestreo <small>${b.puntos.length} de ${CAL_PUNTOS} sugeridos · 10 m de surco cada uno</small></h3>
        ${b.puntos.length ? `<div class="cal-pts">${b.puntos.map((p, i) => `<div class="cal-pt"><b>Punto ${i + 1}</b><span>${ptsRes(p)}${p.lat ? ' · GPS ±' + p.acc + ' m' : ' · sin GPS'}</span><button type="button" class="cal-pt-x" data-quitar="${i}" aria-label="Quitar punto ${i + 1}">${ico('x')}</button></div>`).join('')}</div>` : ''}
        <div class="cal-act"><h4>Punto ${b.puntos.length + 1}</h4>${porPunto.map(v => calCampo(v, b.actual[v.k], 'p')).join('')}
          <button type="button" class="btn sec ancho" id="calPtGuardar">${ico('check')} Guardar punto ${b.puntos.length + 1}</button>
          <p class="pie">${f ? `${ico('pin')} El punto se guarda con su ubicación GPS (±${f.acc} m).` : `${ico('alert')} Sin GPS: el punto se guarda sin ubicación. Active el GPS en el mapa para ubicarlo.`}</p></div>` : ''}
      ${unaVez.length ? `<h3>Datos de toda la evaluación</h3>${unaVez.map(v => calCampo(v, b.unaVez[v.k], 'u')).join('')}` : ''}`}
      <label class="campo">Observaciones<textarea id="calObs" rows="3" placeholder="Qué se observó…">${esc(b.obs)}</textarea></label>
      <div class="fotos">${[0, 1].map(i => `<label class="foto${b.fotos[i] ? ' con' : ''}"><input type="file" accept="image/*" capture="environment" data-foto="${i}"><span>${ico('camera')} ${b.fotos[i] ? 'Foto ' + (i + 1) + ' ✓' : 'Foto ' + (i + 1)}</span></label>`).join('')}</div>
      <div id="calRes" class="cal-res"></div>
      <div class="acciones"><button type="button" class="btn pri" id="calFin">${ico('check')} Terminar y guardar</button><button type="button" class="btn ter" id="calDesc">Descartar</button></div>
    </section>`;
  pintarResCal();
}
function pintarResCal() {
  const box = $('calRes'); if (!box || !calB) return;
  const pend = Object.values(calB.actual || {}).some(x => x !== '' && x !== null && x !== undefined);
  const r = calificar({labor: calB.labor, sub: calB.sub, puntos: calB.puntos.concat(pend ? [{v: calB.actual}] : []), unaVez: calB.unaVez});
  box.className = 'cal-res nota est-' + calCls(r.res);
  box.innerHTML = r.tot ? `<b>${r.res}: ${nf0.format(r.pct)} % de cumplimiento</b><span>${r.ok} de ${r.tot} mediciones dentro de la meta${pend ? ' (incluye el punto sin guardar)' : ''}</span>` : '<span>El resultado aparece al anotar las mediciones.</span>';
}
function nuevaEvalCal(cod = '') {
  if (!calidadOk()) return;
  if (calB === null) calB = calLeerBor();
  if (calB) { if (cod && !calB.cod) calB.cod = codKey(cod); calVista = 'form'; calGuardarBor(); toast('Tiene una evaluación en curso: termínela o descártela.'); irCalidad(); return; }
  const l = cod ? LOTES[codKey(cod)] : typeof GPS !== 'undefined' && GPS.lote ? LOTES[GPS.lote] : null;
  calB = {id: 'cal' + Date.now().toString(36), cod: l ? l.cod : '', labor: '', sub: '', fecha: fechaLocalTxt(new Date()), contratista: '', evaluador: S.tecnico || '', puntos: [], actual: {}, unaVez: {}, obs: '', fotos: ['', ''], creado: Date.now()};
  calVista = 'form'; calGuardarBor(); irCalidad();
}
function irCalidad() { if (typeof cerrarHoja === 'function') cerrarHoja(); if (document.body.dataset.tab === 'calidad') renderCalidad(); else mostrarTab('calidad'); $('tabCalidad').scrollTop = 0; }
async function elegirLaborCal(labor, sub) {
  const hay = calB.puntos.length || Object.keys(calB.unaVez).length || Object.values(calB.actual).some(x => x !== '' && x !== null);
  const L = calLabor(labor); if (!L) return;
  if (!sub) sub = L.subs.length === 1 ? L.subs[0].k : labor === 'cosecha' && LOTES[calB.cod] && LOTES[calB.cod].cos && LOTES[calB.cod].cos.tipo === 'Mecánico' ? 'mecanica' : labor === 'cosecha' ? 'manual' : '';
  if (labor === calB.labor && sub === calB.sub) return;
  if (hay && !await preguntar('¿Cambiar la labor?', 'Se borran los puntos y mediciones anotados para la labor anterior.', 'Cambiar', 'Cancelar')) return;
  if (hay) { calB.puntos = []; calB.actual = {}; calB.unaVez = {}; }
  calB.labor = labor; calB.sub = sub; calGuardarBor(); pintarFormCal();
}
function guardarPuntoCal(silencioso = false) {
  const vals = Object.fromEntries(Object.entries(calB.actual).filter(([, x]) => x !== '' && x !== null && x !== undefined));
  if (!Object.keys(vals).length) { if (!silencioso) toast('Anote al menos una medición del punto.'); return false; }
  calB.puntos.push(Object.assign({v: vals, t: Date.now()}, calFix() || {})); calB.actual = {}; calGuardarBor();
  return true;
}
async function terminarEvalCal() {
  const b = calB, l = LOTES[codKey(b.cod)], s = calSub(b.labor, b.sub);
  if (!l) { toast('Indique un lote válido.', {tipo: 'mal'}); $('calLote').focus(); return; }
  if (!s) { toast('Elija la labor y el tipo.', {tipo: 'mal'}); return; }
  if (Object.values(b.actual).some(x => x !== '' && x !== null && x !== undefined)) guardarPuntoCal(true); // el punto a medio llenar también cuenta
  const r = calificar(b);
  if (!r.tot) { toast('Anote al menos una medición.', {tipo: 'mal'}); pintarFormCal(); return; }
  const porPunto = s.vars.some(v => !v.unaVez);
  if (porPunto && b.puntos.length < CAL_PUNTOS && !await preguntar(`¿Guardar con ${b.puntos.length} punto${b.puntos.length === 1 ? '' : 's'}?`, `Se sugieren ${CAL_PUNTOS} puntos por lote para que el resultado represente bien la labor.`, 'Guardar así', 'Seguir midiendo')) { pintarFormCal(); return; }
  const e = {id: b.id, cod: l.cod, hac: l.hac, zona: l.zona || '', labor: b.labor, sub: b.sub, fecha: b.fecha || fechaLocalTxt(new Date()), contratista: (b.contratista || '').trim(), evaluador: (b.evaluador || S.tecnico || '').trim(),
    puntos: b.puntos, unaVez: b.unaVez, obs: (b.obs || '').trim(), fotos: b.fotos.filter(Boolean), creado: b.creado, guardado: Date.now(), ok: r.ok, tot: r.tot, pct: calRed(r.pct), res: r.res};
  const todas = calTodas().filter(x => x.id !== e.id); todas.push(e);
  if (!calGuardarTodas(todas)) return;
  calB = null; calGuardarBor(); calVista = 'lista'; renderCalidad(); $('tabCalidad').scrollTop = 0;
  if (S.colorear === 'calidad' && typeof prepararTema === 'function') { prepararTema(); restilar(); pintarLeyenda(); }
  toast(`Evaluación guardada · lote ${e.cod}: ${e.res} (${nf0.format(e.pct)} %).`, {tipo: e.res === 'Malo' ? 'mal' : 'bien'});
}
async function descartarEvalCal() {
  if (!await preguntar('¿Descartar la evaluación en curso?', 'Se pierden los puntos y mediciones anotados.', 'Descartar', 'Cancelar')) return;
  for (const id of (calB.fotos || []).filter(Boolean)) { try { await fotoDel(id); } catch (_) {} }
  calB = null; calGuardarBor(); calVista = 'lista'; renderCalidad();
}
function enlazarCal(el) {
  el.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'calNueva') return nuevaEvalCal();
    if (t.id === 'calSeguir') { calVista = 'form'; return renderCalidad(); }
    if (t.id === 'calXl') return excelCalidad();
    if (t.id === 'calZip' || t.dataset.calexp) return zipCalidad();
    if (t.dataset.lab !== undefined && t.closest('.cal-fil')) { calFil.labor = t.dataset.lab; try { localStorage.setItem('casur_calidad_fil', JSON.stringify(calFil)); } catch (_) {} return pintarListaCal(); }
    if (t.classList.contains('cal-fila')) return abrirEvalCal(t.dataset.id);
    if (!calB) return;
    if (t.id === 'calGpsLote') { calB.cod = GPS.lote; calGuardarBor(); return pintarFormCal(); }
    if (t.closest('#calLabor')) return elegirLaborCal(t.dataset.v, '');
    if (t.closest('#calSub')) return elegirLaborCal(calB.labor, t.dataset.v);
    if (t.id === 'calPtGuardar') { if (guardarPuntoCal()) { pintarFormCal(); const h = el.querySelector('.cal-act'); if (h) h.scrollIntoView({block: 'start'}); toast(`Punto ${calB.puntos.length} guardado.`, {tipo: 'bien'}); } return; }
    if (t.dataset.quitar !== undefined) { if (await preguntar(`¿Quitar el punto ${Number(t.dataset.quitar) + 1}?`, '', 'Quitar', 'Cancelar')) { calB.puntos.splice(Number(t.dataset.quitar), 1); calGuardarBor(); pintarFormCal(); } return; }
    if (t.id === 'calFin') return terminarEvalCal();
    if (t.id === 'calDesc') return descartarEvalCal();
    const seg = t.closest('.cal-op');
    if (seg) {
      const k = seg.dataset.k, dest = seg.dataset.s === 'u' ? calB.unaVez : calB.actual, v = dest[k] === t.dataset.v ? '' : t.dataset.v;
      if (v) dest[k] = v; else delete dest[k];
      seg.querySelectorAll('button').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('activo', on); x.setAttribute('aria-pressed', on); });
      const vd = calSub(calB.labor, calB.sub).vars.find(x => x.k === k), ok = calCumple(vd, v), cont = seg.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      calGuardarBor(); pintarResCal();
    }
  });
  el.addEventListener('input', e => {
    const t = e.target; if (!calB) return;
    if (t.dataset.k && t.type === 'number') {
      const dest = t.dataset.s === 'u' ? calB.unaVez : calB.actual; if (t.value === '') delete dest[t.dataset.k]; else dest[t.dataset.k] = t.value;
      const vd = calSub(calB.labor, calB.sub).vars.find(x => x.k === t.dataset.k), ok = calCumple(vd, t.value), cont = t.closest('.cal-v');
      if (ok === null) cont.removeAttribute('data-ok'); else cont.dataset.ok = ok ? '1' : '0';
      const cv = cont.querySelector('.cal-conv'); if (cv) cv.textContent = calNum(t.value) === null ? '' : `= ${nf.format(calRed(calValor(vd, t.value)))} ${vd.uc}`;
      pintarResCal();
    } else if (t.id === 'calEval') calB.evaluador = t.value;
    else if (t.id === 'calContr') calB.contratista = t.value;
    else if (t.id === 'calObs') calB.obs = t.value;
    else if (t.id === 'calFecha') calB.fecha = t.value;
    else if (t.id === 'calLote') {
      calB.cod = t.value.trim().toUpperCase(); const l = LOTES[codKey(calB.cod)], i = $('calLoteInfo');
      if (i) i.textContent = l ? `${l.hac}${l.zona ? ' · ' + l.zona : ''}` : calB.cod ? 'No encontré ese lote.' : 'Escriba el código o use el lote donde está.';
    } else return;
    calGuardarBorLuego();
  });
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'calDias') { calFil.dias = Number(t.value); try { localStorage.setItem('casur_calidad_fil', JSON.stringify(calFil)); } catch (_) {} return pintarListaCal(); }
    if (t.dataset.foto !== undefined && t.files && t.files[0] && calB) {
      const i = Number(t.dataset.foto);
      try {
        const data = await comprimirFoto(t.files[0]), id = `${calB.id}_f${i}_${Date.now().toString(36)}`, f = calFix() || {};
        await fotoPut({id, codlote: codKey(calB.cod || ''), created_at: new Date().toISOString(), lat: f.lat || '', lng: f.lng || '', precision_m: f.acc || '', mime: 'image/jpeg', file_name: `calidad_${calB.cod || 'lote'}_${id}.jpg`, data_url: data});
        if (calB.fotos[i]) { try { await fotoDel(calB.fotos[i]); } catch (_) {} }
        calB.fotos[i] = id; calGuardarBor(); pintarFormCal();
      } catch (err) { toast('No se pudo guardar la foto: ' + err.message, {tipo: 'mal'}); }
    }
  });
}
/* Detalle de una evaluación guardada. */
async function abrirEvalCal(id) {
  const e = calTodas().find(x => x.id === id); if (!e) return;
  const s = calSub(e.labor, e.sub), pv = calPorVariable(e), porPunto = s ? s.vars.filter(v => !v.unaVez) : [];
  const celda = (v, x) => { const c = calCumple(v, x); return c === null ? '<td>—</td>' : `<td class="${c ? 'ok' : 'no'}">${esc(v.tipo === 'num' ? nf.format(calNum(x)) : x)}</td>`; };
  abrirHoja(`${calNom(e)} · lote ${e.cod}`, `
    <div class="nota est-${calCls(e.res)} cal-res"><b>${e.res}: ${nf0.format(e.pct)} % de cumplimiento</b><span>${e.ok} de ${e.tot} mediciones dentro de la meta</span></div>
    <div class="kvs">${kv('Fecha', fechaCorta(e.fecha))}${kv('Lote', e.cod + ' · ' + (e.hac || ''))}${kv('Contratista, frente o cuadrilla', e.contratista)}${kv('Evaluador', e.evaluador)}${kv('Puntos de muestreo', String((e.puntos || []).length))}${kv('Zona', e.zona)}</div>
    <h4>Resultado por variable</h4>
    <div class="cal-vars">${pv.map(x => `<div class="${x.n ? (x.ok === x.n ? 'ok' : x.ok / x.n >= .75 ? 'medio' : 'no') : ''}"><span>${esc(x.v.t)}<small>Meta ${esc(metaTxt(x.v))}</small></span><b>${x.n ? esc(x.val) : '—'}<small>${x.n ? `${x.ok} de ${x.n} cumplen` : 'sin dato'}</small></b></div>`).join('')}</div>
    ${porPunto.length && (e.puntos || []).length ? `<h4>Puntos</h4><div class="tabla-cal"><table><thead><tr><th>Punto</th>${porPunto.map(v => `<th>${esc(v.t)}<small>${esc(v.u)}</small></th>`).join('')}</tr></thead><tbody>${e.puntos.map((p, i) => `<tr><th>${i + 1}${p.lat ? ' ' + ico('pin') : ''}</th>${porPunto.map(v => celda(v, p.v[v.k])).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${e.obs ? `<h4>Observaciones</h4><p>${esc(e.obs)}</p>` : ''}
    ${(e.fotos || []).length ? `<div class="cal-fotos" id="calFotos"></div>` : ''}
    <div class="acciones"><button type="button" class="btn sec" id="calVerLote">${ico('map')} Ver lote en el mapa</button><button type="button" class="btn ter" id="calBorrar">${ico('trash')} Eliminar</button></div>`);
  $('calVerLote').onclick = () => { cerrarHoja(); mostrarTab('mapa'); seleccionarLote(e.cod, {zoom: true}); };
  $('calBorrar').onclick = async () => {
    if (!await preguntar('¿Eliminar esta evaluación?', 'Se borra de este teléfono. Si la necesita, descargue antes el Excel.', 'Eliminar', 'Cancelar')) return;
    calGuardarTodas(calTodas().filter(x => x.id !== e.id)); for (const f of e.fotos || []) { try { await fotoDel(f); } catch (_) {} }
    cerrarHoja(); renderCalidad(); if (typeof selCod !== 'undefined' && selCod) renderCard(); toast('Evaluación eliminada.');
  };
  const box = $('calFotos');
  if (box) for (const f of e.fotos) { try { const r = await fotoGet(f); if (r && r.data_url && $('calFotos') === box) { const img = document.createElement('img'); img.src = r.data_url; img.alt = 'Foto de la evaluación'; box.appendChild(img); } } catch (_) {} }
}
/* Tarjeta del lote: últimas evaluaciones y botón para evaluar. */
function calidadLoteHtml(l) {
  if (!calidadOk()) return '';
  const es = calTodas().filter(e => e.cod === l.cod).sort(calOrden).slice(0, 3);
  return `<h4>${ico('calidad')} Control de calidad</h4>
    ${es.length ? `<div class="cos-lista cal-lote">${es.map(e => `<button type="button" class="cos-fila" onclick="abrirEvalCal('${esc(e.id)}')">${calPctChip(e.pct, e.res)}<span class="cos-nom"><b>${esc(calNom(e))}</b><small>${esc(fechaCorta(e.fecha))}${e.contratista ? ' · ' + esc(e.contratista) : ''}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : '<p class="pie">Sin evaluaciones de calidad en este teléfono.</p>'}
    <button type="button" class="btn sec ancho" onclick="nuevaEvalCal('${esc(l.cod)}')">${ico('plus')} Evaluar calidad</button>`;
}
function excelCalidad(soloLibro = false) {
  const es = calFiltradas(); if (!es.length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const fecha = s => parseISO(s) || '';
  const ev = {nombre: 'Evaluaciones', titulo: 'Control de calidad agrícola', sub: subXlsx(`${es.length} evaluaciones · Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %`),
    cols: [{t: 'Fecha', w: 11, f: 'fecha'}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Zona', w: 13}, {t: 'Labor', w: 22}, {t: 'Tipo', w: 22}, {t: 'Contratista, frente o cuadrilla', w: 24}, {t: 'Evaluador', w: 20},
      {t: 'Puntos', w: 8, f: 'int'}, {t: 'Mediciones', w: 11, f: 'int'}, {t: 'Dentro de la meta', w: 11, f: 'int'}, {t: '% cumplimiento', w: 12, f: 'd1'}, {t: 'Resultado', w: 11}, {t: 'Observaciones', w: 40}, {t: 'Fotos', w: 7, f: 'int'}, {t: 'Id', w: 16}],
    filas: es.map(e => [fecha(e.fecha), e.cod, e.hac || '', e.zona || '', (calLabor(e.labor) || {}).t || e.labor, (calSub(e.labor, e.sub) || {}).t || e.sub, e.contratista || '', e.evaluador || '', (e.puntos || []).length, e.tot, e.ok, e.pct, e.res, e.obs || '', (e.fotos || []).length, e.id])};
  const det = [];
  es.forEach(e => { const s = calSub(e.labor, e.sub); if (!s) return;
    const fila = (pt, v, x, p) => { const c = calCumple(v, x); if (c === null) return; const val = calValor(v, x);
      det.push([fecha(e.fecha), e.cod, e.hac || '', calNom(e), e.contratista || '', pt, v.t, v.tipo === 'num' ? calNum(x) : x, v.u, v.tipo === 'num' ? calRed(val) : val, v.uc || (v.tipo === 'num' ? v.u : ''), metaTxt(v), c ? 'Sí' : 'No', p && p.lat ? p.lat : '', p && p.lng ? p.lng : '']); };
    (e.puntos || []).forEach((p, i) => s.vars.filter(v => !v.unaVez).forEach(v => fila(i + 1, v, p.v[v.k], p)));
    s.vars.filter(v => v.unaVez).forEach(v => fila('Evaluación', v, (e.unaVez || {})[v.k], null)); });
  const detalle = {nombre: 'Detalle', titulo: 'Mediciones por punto', sub: subXlsx('una fila por medición · «Valor comparado» es el que se compara con la meta'),
    cols: [{t: 'Fecha', w: 11, f: 'fecha'}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 22}, {t: 'Labor', w: 28}, {t: 'Contratista', w: 20}, {t: 'Punto', w: 11}, {t: 'Variable', w: 30}, {t: 'Valor anotado', w: 12}, {t: 'Unidad', w: 12},
      {t: 'Valor comparado', w: 12}, {t: 'Unidad comparada', w: 12}, {t: 'Meta', w: 16}, {t: 'Cumple', w: 9}, {t: 'Latitud', w: 12, f: 'd6'}, {t: 'Longitud', w: 12, f: 'd6'}], filas: det};
  if (soloLibro) return {libro: crearXlsx([ev, detalle]), es};
  descargarBlob(`calidad_agricola_${fechaLocalTxt(new Date())}.xlsx`, crearXlsx([ev, detalle]));
  if (es.length === calTodas().length) { marcarExportado('cal'); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); }
  toast('Excel de calidad generado.', {tipo: 'bien'});
}
/* Las fotos de Calidad solo viven en este teléfono: el ZIP las saca junto con el Excel (fotos/fecha_lote_labor_id_n.jpg). */
const calFotosUsadas = () => new Set(calTodas().concat(calLeerBor() || []).flatMap(e => e.fotos || []).filter(Boolean));
async function zipCalidad() {
  const x = excelCalidad(true); if (!x) return;
  const hoy = fechaLocalTxt(new Date()), archivos = [{nombre: `calidad_agricola_${hoy}.xlsx`, datos: new Uint8Array(await x.libro.arrayBuffer()), fecha: new Date()}];
  const nombre = new Map(); x.es.forEach(e => (e.fotos || []).filter(Boolean).forEach((id, i) => nombre.set(id, `fotos/${e.fecha}_${String(e.cod).replace(/[^\w-]/g, '')}_${String(e.labor || '').replace(/[^\w-]/g, '')}_${String(e.id).slice(-6)}_${i + 1}.jpg`)));
  (await fotoAll().catch(() => [])).forEach(r => { const n = nombre.get(r.id); if (n && r.data_url) archivos.push({nombre: n, datos: dataUrlBytes(r.data_url), fecha: fechaValida(r.created_at) || new Date()}); });
  descargarBlob(`calidad_agricola_${hoy}.zip`, crearZip(archivos));
  if (x.es.length === calTodas().length) { marcarExportado('cal'); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); } toast(`ZIP generado: Excel y ${archivos.length - 1} foto(s).`, {tipo: 'bien'});
}
