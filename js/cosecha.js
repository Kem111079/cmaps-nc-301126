/* ── Cosecha: plan de cosecha de la zafra (Excel de logística, data/cosecha_zafra.json) ──
   Lo de CASUR y lo de Caña Intercambio se cuentan por separado. La molienda de CASUR que no está en el plan
   la cosecha Montelimar: conserva su fecha programada y se lista aparte. Un lote repetido en el plan cuenta una vez. */
/* Botón, capa «Frente de cosecha» y bloque de la tarjeta: solo con el módulo activado (o para el administrador). */
function pintarAccesoCosecha() {
  if (cosechaOk()) return;
  if (document.body.dataset.tab === 'cosecha') mostrarTab('mapa');
  if (S.colorear === 'frente' || S.colorear === 'programa') { if (capaLotes) setColorear('ninguno'); else S.colorear = 'ninguno'; }
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
}
const COS_VISTAS = [['programa', 'Programa'], ['avance', 'Avance'], ['semana', 'Semana'], ['frentes', 'Frentes'], ['calendario', 'Calendario'], ['montelimar', 'Montelimar']];
let cosVista = (() => { try { return localStorage.getItem('casur_cos_vista') || 'programa'; } catch (_) { return 'semana'; } })(), cosSem = null;
const esInterCod = cod => !!(INTER && INTER.lotes && INTER.lotes[cod]) || !!(LOTES[cod] && LOTES[cod].inter);
const sumaDe = (xs, f) => xs.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const ordenSec = (a, b) => String(a.p.sec || '').localeCompare(String(b.p.sec || ''), 'es', {numeric: true}) || a.cod.localeCompare(b.cod, 'es', {numeric: true});
/* Lotes del plan que ve este teléfono (con alcance limitado, solo los suyos). */
function planFilas() {
  if (!COSECHA) return [];
  const lim = alcanceActivo();
  return Object.entries(COSECHA.lotes).filter(([cod]) => !lim || LOTES[cod]).map(([cod, p]) => { const l = LOTES[cod] || null; return {cod, p, l, inter: esInterCod(cod), cos: !!(l && l.cosechado)}; });
}
const lotesMontelimar = () => Object.values(LOTES).filter(l => l.montelimar).sort((a, b) => String(a.fProg || '9').localeCompare(String(b.fProg || '9')) || a.cod.localeCompare(b.cod, 'es', {numeric: true}));
/* Semanas de zafra del plan: la fecha media de corte cae en jueves; la semana va de lunes a domingo. */
function semanasPlan(F) {
  const m = new Map();
  F.forEach(x => { const s = x.p.sem; if (!s) return; const w = m.get(s) || m.set(s, {sem: s, fecha: '', filas: []}).get(s); w.filas.push(x); if (x.p.fecha && (!w.fecha || x.p.fecha < w.fecha)) w.fecha = x.p.fecha; });
  return [...m.values()].sort((a, b) => a.sem - b.sem).map(w => {
    const d = parseISO(w.fecha), ini = d ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7) : null;
    return Object.assign(w, {ini, fin: ini ? new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 6) : null});
  });
}
const rangoSemZafra = w => !w.ini ? '' : w.ini.getMonth() === w.fin.getMonth() ? `${w.ini.getDate()}–${w.fin.getDate()} ${MES_CORTO[w.fin.getMonth()]}` : `${w.ini.getDate()} ${MES_CORTO[w.ini.getMonth()]} – ${w.fin.getDate()} ${MES_CORTO[w.fin.getMonth()]}`;
function semanaActual(W) {
  if (!W.length) return 0;
  const h = hoyLocal(), i = W.findIndex(w => w.ini && h >= w.ini && h <= w.fin);
  return i >= 0 ? i : W[0].ini && h < W[0].ini ? 0 : W.length - 1;
}
const colorFrente = f => { const i = frentesPlan().indexOf(f); return i < 0 ? COLOR_OTRAS : FRENTE_COL[i % FRENTE_COL.length]; };
const nOk = n => n === 1 ? '1 lote' : nf0.format(n) + ' lotes';
function filaCos(x, conFecha = false) {
  const p = x.p, det = [nbsp(nfHa.format(p.area || 0) + ' ha'), p.ton ? nbsp(nfT.format(p.ton) + ' t') : '', conFecha && p.fecha ? nbsp(fechaCortaDM(p.fecha)) : '', esc([p.tipo, p.cond].filter(Boolean).join(' · '))].filter(Boolean).join(' · ');
  return `<button type="button" class="cos-fila${x.cos ? ' hecho' : ''}" data-cod="${esc(x.cod)}"${x.l && x.l.nPoly ? '' : ' data-sinmapa="1"'}>
    <span class="cos-sec">${esc(String(p.sec || '').replace(/^F[\d.]*?\.(?=\d+$)/, '') || '—')}</span>
    <span class="cos-nom"><b>${esc(x.cod)}</b> ${esc(p.hac || (x.l && x.l.hac) || '')}${x.inter ? ' <em class="chip inter">Intercambio</em>' : ''}<small>${det}</small></span>
    ${x.cos ? `<span class="cos-ok">${ico('check')}</span>` : ico('chevRight')}</button>`;
}
function vistaSemana(W) {
  if (!W.length) return '<p class="vacio">El plan no trae semanas de zafra.</p>';
  if (cosSem === null || cosSem >= W.length) cosSem = semanaActual(W);
  const w = W[cosSem], act = semanaActual(W), C = w.filas.filter(x => !x.inter);
  const grupos = frentesPlan().concat(['']).map(f => ({f, xs: w.filas.filter(x => (x.p.frente || '') === f).sort(ordenSec)})).filter(g => g.xs.length);
  return `<div class="cos-semsel"><button type="button" class="btn ter" data-sem="-1" ${cosSem ? '' : 'disabled'} aria-label="Semana anterior">${ico('chevLeft')}</button>
      <select id="cosSem" aria-label="Semana de zafra">${W.map((x, i) => `<option value="${i}" ${i === cosSem ? 'selected' : ''}>Sem. ${x.sem} · ${rangoSemZafra(x)}${i === act ? ' · actual' : ''}</option>`).join('')}</select>
      <button type="button" class="btn ter" data-sem="1" ${cosSem < W.length - 1 ? '' : 'disabled'} aria-label="Semana siguiente">${ico('chevRight')}</button></div>
    <p class="cos-tot"><b>${nOk(w.filas.length)}</b> · ${nfHa.format(sumaDe(w.filas, x => x.p.area))} ha · ${nfT.format(sumaDe(w.filas, x => x.p.ton))} t · fecha media ${fechaCorta(w.fecha)}${C.length < w.filas.length ? `<br><small>CASUR ${nfT.format(sumaDe(C, x => x.p.ton))} t · Intercambio ${nfT.format(sumaDe(w.filas.filter(x => x.inter), x => x.p.ton))} t</small>` : ''}</p>
    <button type="button" class="btn sec ancho" id="cosSemMapa">${ico('map')} Ver esta semana en el mapa</button>
    ${grupos.map(g => { const f = COSECHA.frentes[g.f] || {};
      return `<h3 class="cos-fh"><i style="background:${colorFrente(g.f)}"></i>${esc(g.f ? nomFrente(g.f) : 'Sin frente')}<small>${nOk(g.xs.length)} · ${nfT.format(sumaDe(g.xs, x => x.p.ton))} t${f.cap ? ' · ' + nf0.format(f.cap) + ' t/día' : ''}</small></h3>
      <div class="cos-lista">${g.xs.map(x => filaCos(x)).join('')}</div>`; }).join('')}`;
}
function vistaFrentes(F) {
  const fs = frentesPlan().map(f => { const xs = F.filter(x => x.p.frente === f), d = COSECHA.frentes[f] || {}, fe = xs.map(x => x.p.fecha).filter(Boolean).sort();
    return {f, xs, cap: d.cap, ton: sumaDe(xs, x => x.p.ton), area: sumaDe(xs, x => x.p.area), ini: fe[0], fin: fe[fe.length - 1], inter: xs.filter(x => x.inter).length, cos: xs.filter(x => x.cos).length}; }).filter(x => x.xs.length);
  const max = Math.max(...fs.map(x => x.ton), 1);
  return `<p class="pie">Toneladas del plan por frente. Toque un frente para verlo en el mapa.</p><div class="cos-frentes">${fs.map(x => `<button type="button" class="cos-frente" data-f="${esc(x.f)}">
    <span class="cf-cab"><i style="background:${colorFrente(x.f)}"></i><b>${esc(nomFrente(x.f))}</b><small>${x.cap ? nf0.format(x.cap) + ' t/día' : ''}</small></span>
    <span class="cf-barra"><i style="width:${(x.ton / max * 100).toFixed(1)}%;background:${colorFrente(x.f)}"></i></span>
    <span class="cf-dat">${nOk(x.xs.length)} · ${nfHa.format(x.area)} ha · <b>${nfT.format(x.ton)} t</b></span>
    <span class="cf-dat">${x.ini ? fechaCortaDM(x.ini) + ' a ' + fechaCortaDM(x.fin) : ''}${x.cap ? ` · ≈ ${nf0.format(Math.ceil(x.ton / x.cap))} días de corte` : ''}${x.inter ? ` · ${x.inter} de Intercambio` : ''}${x.cos ? ` · ${x.cos} cosechados` : ''}</span></button>`).join('')}</div>`;
}
function vistaCalendario(W) {
  const fs = frentesPlan(), act = semanaActual(W), tons = W.map(w => sumaDe(w.filas, x => x.p.ton)), max = Math.max(...tons, 1);
  return `<div class="cos-ley">${fs.map(f => `<span><i style="background:${colorFrente(f)}"></i>${esc(nomFrente(f))}</span>`).join('')}</div>
    <div class="cos-cal">${W.map((w, i) => `<button type="button" class="cos-sem${i === act ? ' hoy' : ''}" data-i="${i}" aria-label="Semana ${w.sem}: ${nfT.format(tons[i])} toneladas">
      <span class="cs-nom"><b>S${w.sem}</b><small>${rangoSemZafra(w)}</small></span>
      <span class="cs-barra" style="width:${(tons[i] / max * 100).toFixed(1)}%">${fs.map(f => { const t = sumaDe(w.filas.filter(x => x.p.frente === f), x => x.p.ton); return t ? `<i style="flex:${t};background:${colorFrente(f)}" title="${esc(nomFrente(f))}: ${nfT.format(t)} t"></i>` : ''; }).join('')}</span>
      <span class="cs-t">${nfTch.format(tons[i] / 1000)} mil t</span></button>`).join('')}</div>
    <p class="pie">Toneladas del plan por semana de zafra (CASUR e Intercambio). Toque una semana para ver sus lotes.</p>`;
}
function vistaMontelimar(M) {
  return `<div class="nota est-medio">${ico('truck')} <b>Estos lotes los cosecha Montelimar, no CASUR.</b> No están en el plan de cosecha de CASUR y conservan la fecha programada que ya tenían.</div>
    <p class="cos-tot"><b>${nOk(M.length)}</b> · ${nfHa.format(sumaDe(M, l => l.areaAforo || l.areaShape))} ha${M.some(l => l.tonEst > 0) ? ' · ' + nfT.format(sumaDe(M, l => l.tonEst)) + ' t' : ''}</p>
    ${M.length ? `<button type="button" class="btn sec ancho" id="cosMonteMapa">${ico('map')} Ver en el mapa</button>` : ''}
    <div class="cos-lista">${M.map(l => `<button type="button" class="cos-fila${l.cosechado ? ' hecho' : ''}" data-cod="${esc(l.cod)}"><span class="cos-sec">${l.fProg ? esc(fechaCortaDM(l.fProg)) : '—'}</span>
      <span class="cos-nom"><b>${esc(l.cod)}</b> ${esc(l.hac)}<small>${[l.zona, nbsp(nfHa.format(l.areaAforo || l.areaShape || 0) + ' ha'), l.tonEst > 0 ? nbsp(nfT.format(l.tonEst) + ' t') : ''].filter(Boolean).map(esc).join(' · ')}</small></span>
      ${l.cosechado ? `<span class="cos-ok">${ico('check')}</span>` : ico('chevRight')}</button>`).join('')}</div>`;
}
function renderCosecha() {
  const el = $('tabCosecha'); if (!el) return;
  if (!cosechaOk()) { el.innerHTML = ''; mostrarTab('mapa'); return; }
  const cab = `<div class="marca"><img src="./assets/logo_casur.png" alt="CASUR"><div><b>Cosecha</b><span>${COSECHA ? 'Plan de cosecha · zafra ' + esc(COSECHA.zafra || '26/27') : 'Plan de cosecha'}</span></div></div>`;
  if (!COSECHA) { el.innerHTML = cab + '<section class="ejec"><p class="vacio">Todavía no hay plan de cosecha cargado.</p></section>'; return; }
  const F = planFilas(), C = F.filter(x => !x.inter), I = F.filter(x => x.inter), W = semanasPlan(F), M = lotesMontelimar();
  const aC = sumaDe(C, x => x.p.area), tC = sumaDe(C, x => x.p.ton), ini = parseISO(COSECHA.inicio), faltan = ini ? Math.round((ini - hoyLocal()) / 86400000) : null;
  const aCos = sumaDe(C.filter(x => x.cos), x => x.p.area), aHoy = sumaDe(C.filter(x => { const d = parseISO(x.p.fecha); return d && d <= hoyLocal(); }), x => x.p.area);
  const avance = faltan !== null && faltan > 0
    ? `<p class="cos-ini">${ico('calendar')}<span>La zafra inicia el <b>${fechaCorta(COSECHA.inicio)}</b> · faltan ${faltan} día${faltan === 1 ? '' : 's'}</span></p>`
    : `<div class="avance" role="img" aria-label="Cosechado ${nf0.format(aC ? aCos / aC * 100 : 0)} %"><i class="prog" style="width:${(aC ? Math.min(100, aHoy / aC * 100) : 0).toFixed(1)}%"></i><i class="cos" style="width:${(aC ? Math.min(100, aCos / aC * 100) : 0).toFixed(1)}%"></i></div>
       <p class="avance-txt"><b>${nf0.format(aC ? aCos / aC * 100 : 0)} % cosechado</b> (${nfHa.format(aCos)} de ${nfHa.format(aC)} ha)${aHoy > aCos ? ` · programado a hoy: ${nf0.format(aHoy / aC * 100)} %` : ''}</p>`;
  if (!COS_VISTAS.some(v => v[0] === cosVista)) cosVista = 'programa';
  const cuerpo = cosVista === 'programa' ? vistaPrograma() : cosVista === 'avance' ? vistaAvance() : cosVista === 'frentes' ? vistaFrentes(F) : cosVista === 'calendario' ? vistaCalendario(W) : cosVista === 'montelimar' ? vistaMontelimar(M) : vistaSemana(W);
  el.innerHTML = `${cab}
    <section class="ejec cos">
      <h2>CASUR · zafra ${esc(COSECHA.zafra || '26/27')}</h2>
      <div class="cifras c4">${cifra('Lotes', nf0.format(C.length))}${cifra('Área', conUnidad(nfHa.format(aC), ' ha'))}${cifra('Toneladas plan', conUnidad(nfT.format(tC), ' t'))}${cifra('TCH plan', fmtTch(aC ? tC / aC : null), 'c-est')}</div>
      ${avance}
      <div class="cos-aparte">
        ${I.length ? `<button type="button" class="cos-ap inter" data-ir="inter"><b>Caña Intercambio</b><span>${nOk(I.length)} · ${nfHa.format(sumaDe(I, x => x.p.area))} ha · ${nfT.format(sumaDe(I, x => x.p.ton))} t</span><small>Aparte: no se suma a CASUR</small></button>` : ''}
        ${M.length ? `<button type="button" class="cos-ap monte" data-ir="montelimar"><b>Montelimar</b><span>${nOk(M.length)} · ${nfHa.format(sumaDe(M, l => l.areaAforo || l.areaShape))} ha</span><small>Fuera del plan: la cosecha Montelimar</small></button>` : ''}
      </div>
      <div class="mas-tabs cos-tabs" role="tablist" aria-label="Vistas de cosecha" style="--n:${COS_VISTAS.length}">${COS_VISTAS.map(v => `<button type="button" role="tab" aria-selected="${v[0] === cosVista}" class="${v[0] === cosVista ? 'activo' : ''}" data-v="${v[0]}">${v[1]}</button>`).join('')}</div>
      <div class="cos-cuerpo" role="tabpanel">${cuerpo}</div>
      <button type="button" class="btn sec ancho" id="cosExcel">${ico('download')} Excel del plan de cosecha</button>
      <p class="pie">Fuente: ${esc(COSECHA.fuente || 'plan de cosecha')}${COSECHA.inicio ? ' · inicio ' + fechaCorta(COSECHA.inicio) : ''}${(COSECHA.repetidos || []).length ? ` · lotes repetidos en el plan contados una vez: ${COSECHA.repetidos.map(esc).join(', ')}` : ''}</p>
    </section>`;
  enlazarCosecha(W, M);
  if (cosVista === 'programa') { enlazarPrograma(el.querySelector('.cos-cuerpo')); progSincronizar(); }
  else if (cosVista === 'avance') { enlazarAvance(el.querySelector('.cos-cuerpo')); progSincronizar(); }
}
function verCosechaVista(v) { cosVista = v; try { localStorage.setItem('casur_cos_vista', v); } catch (_) {} renderCosecha(); $('tabCosecha').querySelector('.cos-tabs').scrollIntoView({block: 'nearest'}); }
function irLoteCosecha(cod) {
  const l = LOTES[cod];
  if (!l || !l.nPoly) { toast(`El lote ${cod} no tiene polígono en el mapa.`); return; }
  mostrarTab('mapa'); seleccionarLote(cod, {zoom: true});
}
function verLotesCosecha(titulo, cods) {
  const ls = cods.map(c => LOTES[c]).filter(l => l && l.bbox); if (!ls.length) { toast('Esos lotes no tienen polígono en el mapa.'); return; }
  mostrarTab('mapa'); if (selCod) cerrarCard();
  resaltarLotes(titulo, ls.map(l => l.cod), ico('truck'));
  const bb = ls.reduce((b, l) => [Math.min(b[0], l.bbox[0]), Math.min(b[1], l.bbox[1]), Math.max(b[2], l.bbox[2]), Math.max(b[3], l.bbox[3])], ls[0].bbox.slice());
  soltarSeguimiento(); map.fitBounds(boundsDe(bb), margenes(90, 60));
}
function verFrenteMapa(clase) { mostrarTab('mapa'); setColorear('frente'); filtrarClase(temaLeyenda.some(x => x.txt === clase) ? clase : null); leyPlegar(true); encuadrarFiltro(); avisoFiltro(); }
function enlazarCosecha(W, M) {
  const el = $('tabCosecha');
  el.querySelectorAll('.cos-tabs button').forEach(b => b.addEventListener('click', () => verCosechaVista(b.dataset.v)));
  el.querySelectorAll('.cos-ap').forEach(b => b.addEventListener('click', () => b.dataset.ir === 'inter' ? (mostrarTab('mapa'), verZonaMapa('Caña Intercambio')) : verCosechaVista('montelimar')));
  const s = $('cosSem'); if (s) s.addEventListener('change', e => { cosSem = Number(e.target.value); renderCosecha(); });
  el.querySelectorAll('.cos-semsel [data-sem]').forEach(b => b.addEventListener('click', () => { cosSem = Math.max(0, Math.min(W.length - 1, cosSem + Number(b.dataset.sem))); renderCosecha(); }));
  const sm = $('cosSemMapa'); if (sm) sm.addEventListener('click', () => { const w = W[cosSem]; verLotesCosecha(`Sem. ${w.sem} de zafra · ${rangoSemZafra(w)}`, w.filas.map(x => x.cod)); });
  const mm = $('cosMonteMapa'); if (mm) mm.addEventListener('click', () => verFrenteMapa('Montelimar (no CASUR)'));
  el.querySelectorAll('.cos-frente').forEach(b => b.addEventListener('click', () => verFrenteMapa(nomFrente(b.dataset.f))));
  el.querySelectorAll('.cos-sem').forEach(b => b.addEventListener('click', () => { cosSem = Number(b.dataset.i); verCosechaVista('semana'); }));
  el.querySelectorAll('.cos-fila').forEach(b => b.addEventListener('click', () => cosVista === 'montelimar' && coordOk() ? progHojaMonte(b.dataset.cod) : irLoteCosecha(b.dataset.cod))); // Montelimar: el coordinador lo marca cosechado
  $('cosExcel').addEventListener('click', excelCosecha);
}
function excelCosecha() {
  const F = planFilas().sort((a, b) => (a.p.sem || 99) - (b.p.sem || 99) || String(a.p.frente || '').localeCompare(String(b.p.frente || ''), 'es', {numeric: true}) || ordenSec(a, b)), M = lotesMontelimar();
  const fecha = s => parseISO(s) || '';
  const plan = {nombre: 'Plan de cosecha', titulo: `Plan de cosecha · zafra ${COSECHA.zafra || '26/27'}`, sub: subXlsx(`fuente ${COSECHA.fuente || ''} · CASUR y Caña Intercambio por separado (columna Categoría)`),
    cols: [{t: 'Semana', w: 8, f: 'int'}, {t: 'Fecha media de corte', w: 12, f: 'fecha'}, {t: 'Frente', w: 9}, {t: 'Secuencia', w: 10}, {t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Zona', w: 13}, {t: 'Categoría', w: 16},
      {t: 'Variedad', w: 13}, {t: 'Área (ha)', w: 10, f: 'd2'}, {t: 'TCH plan', w: 9, f: 'd1'}, {t: 'Toneladas plan', w: 12, f: 'int'}, {t: 'Tipo de corte', w: 11}, {t: 'Condición', w: 10}, {t: 'Edad al corte (meses)', w: 10, f: 'd1'}, {t: 'Cosechado', w: 10}],
    filas: F.map(x => [x.p.sem || '', fecha(x.p.fecha), x.p.frente || '', x.p.sec || '', x.cod, x.p.hac || '', x.p.zona || '', x.inter ? 'Caña Intercambio' : 'CASUR', x.p.variedad || '', x.p.area, x.p.tch, x.p.ton, x.p.tipo || '', x.p.cond || '', x.p.edad, x.cos ? 'Sí' : ''])};
  const fr = frentesPlan().map(f => { const xs = F.filter(x => x.p.frente === f), C = xs.filter(x => !x.inter), I = xs.filter(x => x.inter), d = COSECHA.frentes[f] || {};
    return [nomFrente(f), d.cap || '', xs.length, sumaDe(xs, x => x.p.area), sumaDe(C, x => x.p.ton), sumaDe(I, x => x.p.ton), sumaDe(xs, x => x.p.ton), d.cap ? Math.ceil(sumaDe(xs, x => x.p.ton) / d.cap) : '']; });
  const frentes = {nombre: 'Frentes', titulo: 'Plan por frente de cosecha', sub: subXlsx('días de corte = toneladas / capacidad del frente'),
    cols: [{t: 'Frente', w: 12}, {t: 'Capacidad (t/día)', w: 12, f: 'int'}, {t: 'Lotes', w: 8, f: 'int'}, {t: 'Área (ha)', w: 11, f: 'd1'}, {t: 'Toneladas CASUR', w: 13, f: 'int'}, {t: 'Toneladas Intercambio', w: 13, f: 'int'}, {t: 'Toneladas total', w: 13, f: 'int'}, {t: 'Días de corte', w: 10, f: 'int'}], filas: fr};
  const monte = {nombre: 'Montelimar', titulo: 'Lotes que cosecha Montelimar (no CASUR)', sub: subXlsx('molienda fuera del plan de CASUR · conservan su fecha programada'),
    cols: [{t: 'Lote', w: 9}, {t: 'Hacienda', w: 24}, {t: 'Zona', w: 13}, {t: 'Área (ha)', w: 10, f: 'd2'}, {t: 'Fecha programada', w: 12, f: 'fecha'}, {t: 'Toneladas estimadas', w: 12, f: 'int'}, {t: 'Cosechado', w: 10}],
    filas: M.map(l => [l.cod, l.hac, l.zona || '', l.areaAforo || l.areaShape || 0, fecha(l.fProg), l.tonEst > 0 ? l.tonEst : '', l.cosechado ? 'Sí' : ''])};
  descargarBlob(`plan_cosecha_${String(COSECHA.zafra || '').replace('/', '-')}_${fechaLocalTxt(new Date())}.xlsx`, crearXlsx([plan, frentes, monte]));
  toast('Excel del plan de cosecha generado.', {tipo: 'bien'});
}
