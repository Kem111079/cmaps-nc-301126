/* ── Reporte gerencial de calidad (solo Administrador de Calidad) ──
   Un indicador global ponderado por el área de cada lote, la cobertura (qué parte del área tiene evaluación), el detalle
   por zona y por finca, el cruce zona × labor y las fincas que requieren atención. Sale en pantalla, en PDF y en Excel.
   Trabaja con el resumen de cada evaluación (lote, finca, zona, labor, fecha y cumplimiento): no necesita bajar el detalle. */
const repRes = p => p === null || p === undefined ? '' : calResDe(Math.round(p));
const repPct = p => p === null || p === undefined ? '—' : `${nf0.format(Math.round(p))} %`;
const repHa = x => nf.format(Math.round(x * 10) / 10);
const repPl = (n, uno, varios) => `${nf0.format(n)} ${n === 1 ? uno : varios}`;
const repNomOrden = (a, b) => a.nom.localeCompare(b.nom, 'es', {numeric: true});
const repAsc = (a, b) => (a.pct === null) - (b.pct === null) || a.pct - b.pct || b.n - a.n || repNomOrden(a, b);
const repTitulo = tipo => tipo ? `Reporte gerencial de ${tipo.t.charAt(0).toLowerCase()}${tipo.t.slice(1)}` : 'Reporte gerencial de calidad';
const repPer = D => !D.desde ? '' : D.desde === D.hasta ? fechaCorta(D.desde) : `del ${fechaCorta(D.desde)} al ${fechaCorta(D.hasta)}`;
const repSoloAdm = () => { if (calAdminOk()) return true; toast('El reporte gerencial lo genera solo el Administrador de Calidad.', {tipo: 'mal'}); return false; };

/* Los números del reporte. o: {zona: solo esa zona (para la cobertura), atras: seguimientos atrasados}. */
function repDatos(es, o = {}) {
  const haZ = new Map(), haF = new Map(); let haTot = 0;
  Object.values(LOTES).forEach(l => { if (!l || !(l.area > 0)) return; const z = l.zona || 'Sin zona', f = l.hac || 'Sin finca'; if (o.zona && z !== o.zona) return;
    haTot += l.area; haZ.set(z, (haZ.get(z) || 0) + l.area); haF.set(f, (haF.get(f) || 0) + l.area); });
  const cob = (ha, tot) => tot > 0 ? Math.min(100, ha / tot * 100) : null, cuenta = (xs, r) => xs.filter(e => e.res === r).length;
  const grupo = (nom, xs, tot, extra) => { const lot = new Map(), mal = new Set(); xs.forEach(e => { const k = codKey(e.cod); lot.set(k, calPeso(e) || 0); if (e.res === 'Malo') mal.add(k); });
    let ha = 0, haC = 0; lot.forEach((a, k) => { ha += a; const l = LOTES[k]; if (l && l.area > 0) haC += l.area; }); // la cobertura solo cuenta los lotes del mapa
    return Object.assign({nom, xs, n: xs.length, lotes: lot.size, lotesMal: mal.size, ha, haTot: tot || 0, cob: cob(haC, tot), buenos: cuenta(xs, 'Bueno'), regulares: cuenta(xs, 'Regular'), malos: cuenta(xs, 'Malo'), pct: calProm(xs)}, extra); };
  const por = clave => { const m = new Map(); es.forEach(e => { const k = String(clave(e)); (m.get(k) || m.set(k, []).get(k)).push(e); }); return [...m]; };
  const zonas = por(calZonaDe).map(([k, xs]) => grupo(k, xs, haZ.get(k))).sort(repAsc);
  const fincas = por(calFincaDe).map(([k, xs]) => grupo(k, xs, haF.get(k), {zona: calZonaDe(xs[0])})).sort(repAsc);
  const labores = calAgrGrupos(es, 'labor', 0).map(L => ({k: L.k, nom: L.nom, n: L.n, pct: L.pct}));
  const matriz = zonas.slice().sort(repNomOrden).map(z => ({zona: z.nom, pct: z.pct, n: z.n, c: labores.map(L => { const xs = z.xs.filter(e => String(calClaveLabor(e)) === L.k); return xs.length ? {n: xs.length, pct: calProm(xs)} : null; })}));
  const aten = fincas.filter(f => f.pct !== null && Math.round(f.pct) < 90).map(f => Object.assign({}, f, {labs: calAgrGrupos(f.xs, 'labor', 0).filter(L => L.pct !== null && Math.round(L.pct) < 90).sort((a, b) => a.pct - b.pct).map(L => L.nom)}));
  const fs = es.map(e => e.fecha).filter(Boolean).sort();
  return {G: grupo('Global', es, haTot), zonas, fincas, labores, matriz, aten, desde: fs[0] || '', hasta: fs[fs.length - 1] || '', atras: o.atras || 0, o};
}
/* Las evaluaciones del reporte, según dónde está el administrador: el tablero en línea (todos los teléfonos) o este teléfono. */
function repFuente() {
  if (typeof qtEnLinea === 'function' && qtEnLinea()) { const u = qtUi(), F = qtDelFiltro();
    return {es: qtDelPeriodo(F, qtDesde()), o: {linea: true, zona: u.zona, labor: u.labor, atras: qtSegs(F).filter(p => p.x.estado === 'atrasado').length}}; }
  const es = calFiltradasBase();
  return {es, o: {labor: calFil.labor, atras: calSegsPorHacerDe(es).filter(p => p.x.estado === 'atrasado').length}};
}

/* En pantalla */
function repHtml(es, o = {}) {
  if (!calAdminOk()) return '';
  if (!es.length) return '<p class="vacio">No hay evaluaciones en este período: el reporte gerencial se arma con las evaluaciones guardadas.</p>';
  const D = repDatos(es, o), G = D.G, r = repRes(G.pct), chip = p => calPctChip(p === null ? null : Math.round(p), repRes(p));
  const kpi = (v, t, cls) => `<div class="rep-k${cls ? ' ' + cls : ''}"><b>${v}</b><span>${t}</span></div>`;
  const barra = z => `<div class="cal-g"><span class="cal-g-nom">${esc(z.nom)}<small>${repPl(z.n, 'evaluación', 'evaluaciones')}${z.cob === null ? '' : ` · cobertura ${nf0.format(z.cob)} %`}${z.malos ? ` · ${repPl(z.malos, 'mala', 'malas')}` : ''}</small></span><span class="cal-barra"><i class="est-${calCls(repRes(z.pct))}" style="width:${Math.max(2, z.pct || 0).toFixed(1)}%"></i></span>${chip(z.pct)}</div>`;
  const celda = c => c ? `<td class="c-${calCls(repRes(c.pct))}" title="${repPl(c.n, 'evaluación', 'evaluaciones')}">${c.pct === null ? '·' : nf0.format(Math.round(c.pct))}</td>` : '<td class="c-nada">—</td>';
  const mx = `<div class="rep-mx-w"><table class="rep-mx"><thead><tr><th>Zona</th>${D.labores.map(L => `<th>${esc(L.nom)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${D.matriz.map(f => `<tr><th>${esc(f.zona)}</th>${f.c.map(celda).join('')}${celda({n: f.n, pct: f.pct}).replace('<td class="', '<td class="c-tot ')}</tr>`).join('')}</tbody></table></div>`;
  const fila = (f, sub) => `<div class="rep-f"><span><b>${esc(f.nom)}</b><small>${esc(sub)}</small></span>${chip(f.pct)}</div>`;
  const aten = D.aten.length ? `<div class="rep-fs">${D.aten.slice(0, 8).map(f => fila(f, `${f.zona} · ${repPl(f.n, 'evaluación', 'evaluaciones')}${f.labs.length ? ' · ' + f.labs.slice(0, 3).join(', ').toLowerCase() : ''}`)).join('')}</div>${D.aten.length > 8 ? `<p class="pie">Y ${repPl(D.aten.length - 8, 'finca más', 'fincas más')}: salen todas en el PDF y en el Excel.</p>` : ''}`
    : `<p class="vacio">${ico('check')} Ninguna finca por debajo de 90 % en este período.</p>`;
  const todas = `<div class="rep-fs">${D.fincas.map(f => fila(f, `${f.zona} · ${repPl(f.n, 'evaluación', 'evaluaciones')} · ${repHa(f.ha)} ha${f.cob === null ? '' : ` · cobertura ${nf0.format(f.cob)} %`}${f.malos ? ` · ${repPl(f.malos, 'mala', 'malas')}` : ''}`)).join('')}</div>`;
  return `<div class="rep">
    <div class="rep-g g-${calCls(r)}"><b>${G.pct === null ? '—' : nf0.format(Math.round(G.pct))}<small>%</small></b><span><strong>Indicador global de calidad</strong><small>${r ? r + ' · ' : ''}ponderado por área · ${repPl(G.n, 'evaluación', 'evaluaciones')} · ${repPl(G.lotes, 'lote', 'lotes')} · ${repHa(G.ha)} ha · ${o.linea ? 'todos los teléfonos' : 'este teléfono'}</small></span></div>
    <div class="rep-ks">${kpi(G.cob === null ? '—' : `${nf0.format(G.cob)} %`, 'cobertura (área evaluada)')}${kpi(nf0.format(G.lotesMal), 'lotes con resultado malo', G.lotesMal ? 'k-mal' : '')}${kpi(nf0.format(D.atras), 'seguimientos vencidos', D.atras ? 'k-medio' : '')}</div>
    <h3>Por zona <small>de menor a mayor cumplimiento</small></h3><div class="cal-gs">${D.zonas.map(barra).join('')}</div>
    <h3>Zona × labor <small>% de cumplimiento</small></h3>${mx}
    <h3>Fincas que requieren atención <small>por debajo de 90 %</small></h3>${aten}
    ${calDet('Todas las fincas', repPl(D.fincas.length, 'finca', 'fincas') + ', de menor a mayor', todas, 'home')}
    <div class="q-exp"><button type="button" class="btn pri" data-rep="pdf">${ico('download')} Reporte gerencial en PDF</button><button type="button" class="btn sec" data-rep="xl">${ico('download')} Excel con todas las fincas</button></div>
    <p class="pie">Este reporte lo ve y lo genera solo el Administrador de Calidad. Cobertura: área de los lotes con al menos una evaluación en el período, frente al área de todos los lotes${o.zona ? ' de la zona' : ''}. Bueno ≥ 90 % · Regular 75–89 % · Malo &lt; 75 %.</p></div>`;
}
function repClic(t) { const k = t.dataset.rep; if (!k) return false; if (!repSoloAdm() || calRepOcupado()) return true; calConEspera(t, () => k === 'pdf' ? pdfRepGer() : xlRepGer()); return true; }

/* PDF */
async function pdfRepGer(soloBytes) {
  if (!repSoloAdm()) return null;
  const {es, o} = repFuente(); if (!es.length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const D = repDatos(es, o), G = D.G, res = repRes(G.pct), per = repPer(D), tipo = calTipoDef(o.labor), [cc, cf] = rgResCol(res);
  const d = pdfNuevo(`${repTitulo(tipo)} · ${per}`); d.pie = rgPie(d) + ` · ${per}`; d.pagina();
  const logo = await rgLogo(d);
  rgCabeza(d, logo, repTitulo(tipo), `Control de calidad · ${per}${o.linea ? ' · todos los teléfonos' : ' · evaluaciones de este teléfono'}${o.zona ? ' · zona ' + o.zona : ''}`, [repPl(G.n, 'evaluación', 'evaluaciones'), repPl(G.lotes, 'lote', 'lotes')]);
  rgCifras(d, [{t: 'INDICADOR GLOBAL', v: repPct(G.pct), s: res || 'sin calificar', col: cc, fill: cf}, {t: 'COBERTURA', v: G.cob === null ? '—' : `${nf0.format(G.cob)} %`, s: `${repHa(G.ha)} de ${nf0.format(G.haTot)} ha`},
    {t: 'LOTES EN MALO', v: G.lotesMal, s: repPl(G.malos, 'evaluación mala', 'evaluaciones malas'), col: RG.mal}, {t: 'REGULARES', v: G.regulares, s: '75–89 %', col: RG.medio}, {t: 'SEGUIMIENTOS', v: D.atras, s: 'vencidos'}]);
  const peorZ = D.zonas.filter(z => z.pct !== null)[0], mejorZ = D.zonas.filter(z => z.pct !== null).slice(-1)[0], peorL = D.labores.filter(L => L.pct !== null).sort((a, b) => a.pct - b.pct)[0];
  d.parrafo(`En el período se hicieron ${repPl(G.n, 'evaluación', 'evaluaciones')} en ${repPl(G.lotes, 'lote', 'lotes')} (${repHa(G.ha)} ha)${G.cob === null ? '' : `, que cubren el ${nf0.format(G.cob)} % del área`}. `
    + (G.pct === null ? '' : `El indicador global de calidad, ponderado por el área de cada lote, es ${repPct(G.pct)} (${res}). `)
    + (peorZ && D.zonas.length > 1 ? `La zona con menor cumplimiento es ${peorZ.nom} (${repPct(peorZ.pct)}) y la de mayor, ${mejorZ.nom} (${repPct(mejorZ.pct)}). ` : '')
    + (peorL && D.labores.length > 1 ? `La labor con menor cumplimiento es ${peorL.nom} (${repPct(peorL.pct)}). ` : '')
    + (D.aten.length ? `${repPl(D.aten.length, 'finca está', 'fincas están')} por debajo de 90 %.` : 'Ninguna finca está por debajo de 90 %.'), {sz: 9.5});
  const cPct = p => { const [c1, c2] = rgResCol(repRes(p)); return {v: repPct(p), b: 1, col: c1, fill: p === null ? null : c2}; }, cCob = c => c === null ? '—' : `${nf0.format(c)} %`, cMal = m => ({v: m || '', b: !!m, col: RG.mal});
  rgSeccion(d, 'Indicador por zona', 'de menor a mayor cumplimiento');
  rgTabla(d, [{t: 'Zona', w: .24}, {t: 'Evaluaciones', w: .13, al: 'c'}, {t: 'Lotes', w: .09, al: 'c'}, {t: 'Ha evaluadas', w: .14, al: 'd'}, {t: 'Cobertura', w: .12, al: 'c'}, {t: 'Malas', w: .1, al: 'c'}, {t: 'Cumplimiento', w: .18, al: 'c'}],
    D.zonas.map(z => [{v: z.nom, b: 1}, z.n, z.lotes, repHa(z.ha), cCob(z.cob), cMal(z.malos), cPct(z.pct)]));
  const labs = D.labores.map((L, i) => ({L, i})).sort((a, b) => b.L.n - a.L.n).slice(0, 7).sort((a, b) => a.i - b.i), wL = .62 / Math.max(1, labs.length); // las 7 labores con más evaluaciones caben en la hoja
  rgSeccion(d, 'Zona × labor', '% de cumplimiento' + (D.labores.length > labs.length ? ` · las ${labs.length} labores con más evaluaciones; todas en el Excel` : ''));
  rgTabla(d, [{t: 'Zona', w: .22}].concat(labs.map(x => ({t: x.L.nom, w: wL, al: 'c'})), [{t: 'Total', w: .16, al: 'c'}]),
    D.matriz.map(f => [{v: f.zona, b: 1}].concat(labs.map(x => { const c = f.c[x.i]; if (!c) return '—'; const [c1, c2] = rgResCol(repRes(c.pct)); return {v: c.pct === null ? '·' : nf0.format(Math.round(c.pct)), col: c1, fill: c.pct === null ? null : c2}; }), [cPct(f.pct)])), {sz: 8});
  rgSeccion(d, 'Fincas que requieren atención', 'por debajo de 90 %, de menor a mayor');
  if (D.aten.length) rgTabla(d, [{t: 'Finca', w: .27}, {t: 'Zona', w: .15}, {t: 'Eval.', w: .07, al: 'c'}, {t: 'Malas', w: .07, al: 'c'}, {t: 'Cumpl.', w: .1, al: 'c'}, {t: 'Labores por debajo de 90 %', w: .34}],
    D.aten.map(f => [{v: f.nom, b: 1}, f.zona, f.n, cMal(f.malos), cPct(f.pct), f.labs.join(', ')]));
  else d.parrafo('Ninguna finca quedó por debajo de 90 % en el período.', {sz: 9, col: RG.bien});
  rgSeccion(d, 'Indicador por finca', `${repPl(D.fincas.length, 'finca', 'fincas')}, de menor a mayor cumplimiento`);
  rgTabla(d, [{t: 'Finca', w: .28}, {t: 'Zona', w: .15}, {t: 'Eval.', w: .08, al: 'c'}, {t: 'Lotes', w: .08, al: 'c'}, {t: 'Ha evaluadas', w: .13, al: 'd'}, {t: 'Cobertura', w: .1, al: 'c'}, {t: 'Malas', w: .07, al: 'c'}, {t: 'Cumpl.', w: .11, al: 'c'}],
    D.fincas.map(f => [{v: f.nom, b: 1}, f.zona, f.n, f.lotes, repHa(f.ha), cCob(f.cob), cMal(f.malos), cPct(f.pct)]));
  d.y += 4; d.parrafo('Indicador: promedio del cumplimiento de las evaluaciones, ponderado por el área de cada lote. Cobertura: área de los lotes con al menos una evaluación en el período, frente al área de todos los lotes. Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %.', {sz: 7.5, col: RG.gris});
  const bytes = d.bytes(); if (soloBytes) return bytes;
  descargarBlob(`reporte_gerencial_calidad_${fechaLocalTxt(new Date())}.pdf`, new Blob([bytes], {type: 'application/pdf'})); toast('Reporte gerencial en PDF generado.', {tipo: 'bien'});
  return bytes;
}

/* Excel: «Reporte» (para imprimir), «Zona x labor», «Fincas» y «Evaluaciones» (para filtrar) */
function repHoja(nombre, titulo, sub, cols, rows) {
  const filas = [{h: 24, c: [xc(titulo, {b: 1, sz: 15, col: XC.azul}, Math.min(cols.length, 8))]}, {h: 16, c: [xc(subXlsx(sub), {i: 1, sz: 9.5, col: XC.gris}, Math.min(cols.length, 12))]}, {h: 6, c: []}, {h: 30, c: cols.map(c => xc(c[0], rpTh()))}];
  rows.forEach((r, i) => filas.push({c: r.map((v, k) => { const o = v && typeof v === 'object' && !(v instanceof Date) ? v : {v};
    return xc(o.v, rpTd(i, Object.assign({v: 't', h: typeof o.v === 'number' || o.v instanceof Date ? 'c' : 'l'}, o.v instanceof Date ? {fmt: 'dd/mm/yyyy'} : cols[k][2] && typeof o.v === 'number' ? {fmt: cols[k][2]} : {}, o.s || {}))); })}));
  return {nombre, cols: cols.map(c => c[1]), filas, congelar: 4, filtro: [4, cols.length - 1, Math.max(4, 4 + rows.length)], repetir: 4};
}
async function xlRepGer(soloLibro) {
  if (!repSoloAdm()) return null;
  const {es, o} = repFuente(); if (!es.length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const D = repDatos(es, o), G = D.G, res = repRes(G.pct), per = repPer(D), tipo = calTipoDef(o.labor), P = {fmt: '0" %"'}, H = {fmt: '#,##0.0'};
  const xPct = p => p === null ? {v: '—'} : {v: Math.round(p), s: Object.assign({b: 1, col: rpCol(repRes(p))[0]}, P)}, xCob = c => c === null ? {v: '—'} : {v: Math.round(c), s: P}, xMal = m => ({v: m || '', s: {col: XC.mal, b: 1}});
  const filas = [];
  rpCabeza(filas, repTitulo(tipo), `${per}${o.linea ? ' · todos los teléfonos' : ' · evaluaciones de este teléfono'}${o.zona ? ' · zona ' + o.zona : ''}`);
  rpCifras(filas, [{t: 'EVALUACIONES', v: G.n, d: `en ${repPl(G.lotes, 'lote', 'lotes')}`}, {t: 'INDICADOR GLOBAL', v: G.pct === null ? '—' : Math.round(G.pct), fmt: '0" %"', d: res || 'sin calificar', col: rpCol(res)[0], bg: rpCol(res)[1], span: 2},
    {t: 'COBERTURA', v: G.cob === null ? '—' : Math.round(G.cob), fmt: '0" %"', d: `${repHa(G.ha)} de ${nf0.format(G.haTot)} ha`, span: 2}, {t: 'LOTES EN MALO', v: G.lotesMal, d: repPl(G.malos, 'evaluación mala', 'evaluaciones malas'), col: XC.mal, span: 2},
    {t: 'REGULARES', v: G.regulares, d: '75–89 %', col: XC.medio, span: 2}, {t: 'SEGUIMIENTOS', v: D.atras, d: 'vencidos', span: 2}]);
  rpSeccion(filas, 'Indicador por zona', 'de menor a mayor cumplimiento');
  rpTabla(filas, [{t: 'Zona', h: 'l'}, {t: 'Evaluaciones'}, {t: 'Lotes'}, {t: 'Ha evaluadas', span: 2}, {t: 'Cobertura'}, {t: 'Cumplimiento', span: 2}, {t: '', span: 2, h: 'l'}, {t: 'Malas'}],
    D.zonas.map(z => [{v: z.nom, s: {b: 1}}, {v: z.n}, {v: z.lotes}, {v: Math.round(z.ha * 10) / 10, s: H}, xCob(z.cob), xPct(z.pct), {v: rpBarra(z.pct), s: {fn: 'Arial', sz: 8, col: rpCol(repRes(z.pct))[0]}}, xMal(z.malos)]));
  rpSeccion(filas, 'Indicador por labor');
  rpTabla(filas, [{t: 'Labor', h: 'l'}, {t: 'Evaluaciones', span: 2}, {t: 'Cumplimiento', span: 2}, {t: '', span: 6, h: 'l'}],
    D.labores.map(L => [{v: L.nom, s: {b: 1}}, {v: L.n}, xPct(L.pct), {v: rpBarra(L.pct), s: {fn: 'Arial', sz: 8, col: rpCol(repRes(L.pct))[0]}}]));
  rpSeccion(filas, 'Fincas que requieren atención', 'por debajo de 90 %, de menor a mayor');
  if (D.aten.length) rpTabla(filas, [{t: 'Finca', h: 'l'}, {t: 'Zona', span: 2, h: 'l'}, {t: 'Evaluaciones'}, {t: 'Malas'}, {t: 'Cumpl.'}, {t: 'Labores por debajo de 90 %', span: 5, h: 'l'}],
    D.aten.map(f => [{v: f.nom, s: {b: 1}}, {v: f.zona}, {v: f.n}, xMal(f.malos), {v: Math.round(f.pct), s: Object.assign(rpChip(repRes(f.pct)), P)}, {v: f.labs.join(', '), s: {sz: 8.5, wrap: 1}}]), 27);
  else filas.push({h: 18, c: [xc('Ninguna finca quedó por debajo de 90 % en el período.', {sz: 10, col: XC.bien}, RP_N)]});
  filas.push({h: 10, c: []}, {h: 36, c: [xc('Indicador: promedio del cumplimiento de las evaluaciones, ponderado por el área de cada lote. Cobertura: área de los lotes con al menos una evaluación en el período, frente al área de todos los lotes. Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %. El detalle de todas las fincas está en la hoja «Fincas».', {sz: 8.5, col: XC.gris, wrap: 1, v: 't'}, RP_N)]});
  const hRep = {nombre: 'Reporte', cols: RP_COLS, filas, vertical: true, logo: {w: 150, h: 50}};
  const hMx = repHoja('Zona x labor', `${repTitulo(tipo)} · zona × labor`, `% de cumplimiento · ${per}`, [['Zona', 20]].concat(D.labores.map(L => [L.nom, 16, '0" %"']), [['Zona (todas las labores)', 16, '0" %"']]),
    D.matriz.map(f => [{v: f.zona, s: {b: 1}}].concat(f.c.map(c => !c ? '' : c.pct === null ? '·' : {v: Math.round(c.pct), s: {b: 1, col: rpCol(repRes(c.pct))[0], bg: rpCol(repRes(c.pct))[1]}}), [xPct(f.pct)])));
  const hFin = repHoja('Fincas', `${repTitulo(tipo)} · indicador por finca`, `${repPl(D.fincas.length, 'finca', 'fincas')} · ${per}`,
    [['Zona', 16], ['Finca', 30], ['Evaluaciones', 13], ['Lotes evaluados', 12], ['Ha evaluadas', 12, '#,##0.0'], ['Ha de la finca', 12, '#,##0.0'], ['Cobertura', 11, '0" %"'], ['Buenas', 9], ['Regulares', 10], ['Malas', 9], ['Cumplimiento', 13, '0" %"'], ['Resultado', 12]],
    D.fincas.map(f => [f.zona, {v: f.nom, s: {b: 1}}, f.n, f.lotes, Math.round(f.ha * 10) / 10, f.haTot ? Math.round(f.haTot * 10) / 10 : '', f.cob === null ? '' : Math.round(f.cob), f.buenos || '', f.regulares || '', xMal(f.malos), xPct(f.pct), {v: repRes(f.pct) || 'Sin calificar', s: rpChip(repRes(f.pct))}]));
  const hEv = repHoja('Evaluaciones', `${repTitulo(tipo)} · evaluaciones del período`, `${repPl(es.length, 'evaluación', 'evaluaciones')} · ${per}`,
    [['Fecha', 11, 'dd/mm/yyyy'], ['Zona', 14], ['Finca', 26], ['Lote', 9], ['Área (ha)', 10, '#,##0.0'], ['Labor', 24], ['Responsable de la labor', 24], ['Fiscal de calidad', 22], ['Cumplimiento', 13, '0" %"'], ['Resultado', 12]],
    es.slice().sort(calOrden).map(e => [parseISO(e.fecha) || '', calZonaDe(e), calFincaDe(e), String(e.cod), calPeso(e) === null ? '' : Math.round(calPeso(e) * 10) / 10, calNom(e), e.contratista || '', typeof qtFiscal === 'function' ? qtFiscal(e) : e.evaluador || '',
      typeof e.pct === 'number' && e.res ? {v: Math.round(e.pct), s: {b: 1, col: rpCol(e.res)[0]}} : '', {v: e.res || 'Sin calificar', s: rpChip(e.res)}]));
  const libro = await xlsxPro([hRep, hMx, hFin, hEv], await calLogo());
  if (soloLibro) return {libro, D};
  descargarBlob(`reporte_gerencial_calidad_${fechaLocalTxt(new Date())}.xlsx`, libro); toast('Reporte gerencial en Excel generado: hojas «Reporte», «Zona x labor», «Fincas» y «Evaluaciones».', {tipo: 'bien'});
  return {libro, D};
}
