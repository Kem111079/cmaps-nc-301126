/* ── Fichas de calidad: los formatos de campo de CASUR, digitales ──
   Siembra (CS-CLA-for-004), Riego por gravedad (005), Herbicida manual (006), Resiembra (007),
   Fertilización mecanizada (008) y Despoblación (014). Cada ficha conserva la lógica del formato de papel
   (estaciones o muestras, fórmulas y evaluaciones de seguimiento), pero el evaluador solo digita lo que mide:
   los totales, promedios y porcentajes se calculan solos y cada resultado se compara con su parámetro, como pide el instructivo.
   Calificación: % de parámetros que cumplen (Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %).
   En el formulario cada sección es un paso («c» es su nombre corto); las de datos generales («cab» o «junto») van en el primero.
   Datos de una ficha: cab {campo: valor} · est {sección: [{v: {campo: valor}, lat, lng, acc}]} · seg {seguimiento: {fecha, cab, est}}. */
const CAL_PAR_KEY = 'casur_calidad_param';
const calNum = x => { if (typeof x === 'number') return isFinite(x) ? x : null; const s = x === null || x === undefined ? '' : String(x).trim(); if (!s) return null; const n = Number(s.replace(',', '.')); return isFinite(n) ? n : null; }; // «  » no es 0
const calRed = n => Math.round(n * 100) / 100;
const fSum = xs => xs.reduce((a, x) => a + x, 0);
const fProm = xs => xs.length ? fSum(xs) / xs.length : null;
const fEn = (x, min, max) => x === null || x === undefined || (min == null && max == null) ? null : (min == null || x >= min - 1e-9) && (max == null || x <= max + 1e-9);
const fMeta = (min, max, u) => min == null && max == null ? '' : (min != null && max != null ? `${nf.format(min)} a ${nf.format(max)}` : max != null ? `≤ ${nf.format(max)}` : `≥ ${nf.format(min)}`) + (u ? ' ' + u : '');
const fFilas = (e, k) => ((e.est || {})[k] || []).filter(r => filaCon(r));
const fV = (r, k) => { const x = r && r.v ? calNum(r.v[k]) : null; return x === null || x < 0 ? null : x; }; // un valor negativo no es una medición
const filaCon = r => !!r && !!r.v && Object.values(r.v).some(x => x !== '' && x !== null && x !== undefined);
const calResDe = pct => pct === null || pct === undefined ? '' : pct >= 90 ? 'Bueno' : pct >= 75 ? 'Regular' : 'Malo';
const fCrudas = (e, k) => ((e.est || {})[k] || []).map(r => r || {v: {}}); // sin filtrar: el seguimiento se empareja por número de estación

/* Parámetros (metas) de cada ficha. Los instructivos piden comparar cada resultado con los parámetros de la gerencia
   agrícola, pero ninguno da valores: estos son valores de partida de la app, sin confirmar. Solo el administrador los cambia
   (Calidad → Parámetros) y llegan a los demás teléfonos por internet. Vacío = sin meta (el dato queda informativo). */
const P_SIEMBRA = [
  {k: 'yemasMin', t: 'Yemas viables por metro lineal, mínimo', u: 'yemas/m', d: 12},
  {k: 'yemasTotMin', t: 'Yemas por metro lineal (totales), mínimo', u: 'yemas/m', d: null},
  {k: 'danoMax', t: 'Yemas dañadas, máximo', u: '%', d: 10},
  {k: 'tapMin', t: 'Profundidad del tapado, mínimo', u: 'cm', d: 5}, {k: 'tapMax', t: 'Profundidad del tapado, máximo', u: 'cm', d: 8},
  {k: 'tapCumpleMin', t: 'Cumplimiento del tapado (puntos entre el mínimo y el máximo), mínimo', u: '%', d: 90},
  {k: 'germ30', t: 'Germinación a 30 días, mínimo', u: '%', d: 60}, {k: 'germ60', t: 'Germinación a 45–60 días, mínimo', u: '%', d: 70},
  {k: 'diasCorte', t: 'Días entre corte de semilla y siembra, máximo', u: 'días', d: null}, {k: 'diasRiego', t: 'Días entre siembra y riego, máximo', u: 'días', d: null}];
const FICHA_PAR = {
  siembra: P_SIEMBRA, resiembra: P_SIEMBRA.map(p => p.k === 'diasCorte' ? Object.assign({}, p, {t: 'Días entre corte de semilla y resiembra, máximo'}) : p),
  riego: [{k: 'lamMin', t: 'Lámina aplicada, mínimo', u: 'mm', d: 60}, {k: 'lamMax', t: 'Lámina aplicada, máximo', u: 'mm', d: 120},
    {k: 'efMin', t: 'Agua que llega al lote (recepción ÷ despacho), mínimo', u: '%', d: 70}, {k: 'calMin', t: 'Profundidad húmeda en la calicata, mínimo', u: 'cm', d: 50}],
  herbicida: [{k: 'efecMin', t: 'Efectividad del herbicida, mínimo', u: '%', d: 85}, {k: 'danoMax', t: 'Caña dañada por la aplicación, máximo', u: '%', d: 5}],
  fert: [{k: 'profMin', t: 'Profundidad del cincel, mínimo', u: 'cm', d: 10}, {k: 'profMax', t: 'Profundidad del cincel, máximo', u: 'cm', d: 20},
    {k: 'distMin', t: 'Distancia del cincel al surco, mínimo', u: 'cm', d: 10}, {k: 'distMax', t: 'Distancia del cincel al surco, máximo', u: 'cm', d: 20},
    {k: 'dosisTol', t: 'Dosis frente al plan, variación permitida (±)', u: '%', d: 5}, {k: 'salidaTol', t: 'Cada salida frente a su dosis teórica, variación permitida (±)', u: '%', d: 10}],
  despob: [{k: 'despMax', t: 'Despoblación, máximo', u: '%', d: 10}]
};
function calParGuardados() { try { const x = JSON.parse(localStorage.getItem(CAL_PAR_KEY) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (_) { return {}; } }
function calPar(f) {
  const g = calParGuardados()[f] || {}, P = {};
  (FICHA_PAR[f] || []).forEach(p => { P[p.k] = p.k in g ? (g[p.k] === null ? null : calNum(g[p.k])) : p.d; });
  return P;
}
/* Confirmados: los guardó el administrador (en este teléfono o llegaron por internet). Sin eso son valores de partida. */
const CAL_PAR_META = 'casur_calidad_param_meta';
function calParMeta() { try { const x = JSON.parse(localStorage.getItem(CAL_PAR_META) || 'null'); return x && typeof x === 'object' ? x : null; } catch (_) { return null; } }
const calParConf = () => !!(calParMeta() || {}).t;

/* Un indicador: valor, meta y cuántas mediciones cumplen. «checks» son los valores que se comparan uno por uno
   (por estación o por muestra); sin checks se compara el valor mismo. Sin meta queda informativo (n = 0). */
function fInd(t, val, u, min, max, checks, extra) {
  const xs = (checks || [val]).filter(x => x !== null && x !== undefined && isFinite(x)), con = min != null || max != null;
  const v = val === null || val === undefined || !isFinite(val) ? null : val;
  return Object.assign({t, val: v, u: u || '', meta: fMeta(min, max, u), n: con ? xs.length : 0, ok: con ? xs.filter(x => fEn(x, min, max)).length : 0, kpi: con && v !== null ? fEn(v, min, max) : null}, extra || {});
}
const fInfo = (t, val, u, extra) => Object.assign({t, val: val === undefined ? null : val, u: u || '', meta: '', n: 0, ok: 0, kpi: null}, extra || {});
/* Lista de comprobación: cuántas respuestas son la buena. */
function fLista(t, vals, buena) {
  const xs = vals.filter(x => x !== '' && x !== null && x !== undefined), ok = xs.filter(x => x === buena).length;
  return {t, val: !xs.length ? null : vals.length === 1 ? xs[0] : `${ok} de ${xs.length}`, u: '', meta: buena, n: xs.length, ok, kpi: xs.length ? ok === xs.length : null, txt: true};
}

/* Riego: horas entre dos horas «HH:MM» (si la final es menor, el riego pasó la medianoche). */
function fHoras(a, b) {
  const m = s => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return x ? Number(x[1]) * 60 + Number(x[2]) : null; }, i = m(a), f = m(b);
  if (i === null || f === null) return null; let d = f - i; if (d <= 0) d += 1440; return d / 60;
}
/* Vertedero rectangular (tabla del instructivo de riego): Q (L/s) = 1.838 × (L − 0.2·H) × H^1.5 × 1000, con L y H en metros. */
const caudalVertedero = (Lcm, Hcm) => Lcm > 0 && Hcm > 0 ? 1838 * (Lcm / 100 - 0.2 * Hcm / 100) * Math.pow(Hcm / 100, 1.5) : null;
const riegoLamina = r => { const h = fHoras(r.v.hi, r.v.hf), q = fV(r, 'afR'), a = fV(r, 'area'); return h && q !== null && a > 0 ? h * 3600 * q / (a * 10000) : null; };
const riegoFalta = r => [['afR', 'el aforo de recepción'], ['hi', 'la hora de inicio'], ['hf', 'la hora final'], ['area', 'el área regada']].filter(([k]) => k === 'hi' || k === 'hf' ? !/^\d{1,2}:\d{2}$/.test(String(r.v[k] || '')) : !(fV(r, k) > 0 || (k === 'afR' && fV(r, k) === 0))).map(x => x[1]);
const riegoEf = r => { const d = fV(r, 'afD'), q = fV(r, 'afR'); return d > 0 && q !== null ? q / d * 100 : null; };

/* Fertilización: factor que convierte la descarga en estático a quintales por hectárea (tabla del instructivo).
   El implemento fertiliza 2 surcos; el encallado ensancha la franja (2×1: ×1.5 · 4×1: ×1.25). 1 qq = 100 lb = 45.36 kg. */
const FERT_ENC = {'Caña planta': 1, '2x1': 1.5, '4x1': 1.25};
function fertFactorAuto(c) {
  const d = calNum(c.surco), k = FERT_ENC[c.encalle], dist = calNum(c.distEval) || 100;
  return d > 0 && k ? (c.unidad === 'lb' ? 100 : 220.46) / (dist * 2 * d * k) : null;
}
const fertFactor = c => calNum(c.factor) || fertFactorAuto(c);
/* Descarga neta de una muestra en estático: suma de las salidas menos el peso de los sacos vacíos (repartido entre las salidas pesadas). */
function fertMuestra(r, c) {
  const xs = ['s1', 's2', 's3', 's4'].map(k => fV(r, k)), con = xs.filter(x => x !== null); if (!con.length) return null;
  const saco = (calNum(c.sacos) || 0) / 4, netas = xs.map(x => x === null ? null : Math.max(0, x - saco)), total = fSum(netas.filter(x => x !== null)), f = fertFactor(c);
  return {netas, total, qq: f && con.length === 4 ? total * f : null};
}
/* Eficiencia en salidas: dosis teórica de cada salida (según el plan) frente al promedio real de las muestras. */
function fertSalidas(e) {
  const c = e.cab || {}, f = fertFactor(c), plan = calNum(c.plan), ms = fFilas(e, 'estat').map(r => fertMuestra(r, c)).filter(Boolean);
  const teo = f && plan ? plan / f / 4 : null;
  return [0, 1, 2, 3].map(i => { const xs = ms.map(m => m.netas[i]).filter(x => x !== null), real = fProm(xs), dif = teo !== null && real !== null ? real - teo : null;
    return {nom: `Tolva ${i < 2 ? 1 : 2} · salida ${i % 2 + 1}`, teo, real, dif, pct: dif !== null && teo ? dif / teo * 100 : null}; });
}
const fertConclusion = (pct, tol) => pct === null || tol == null ? '' : Math.abs(pct) <= tol + 1e-9 ? 'Dentro de lo permitido' : pct > 0 ? 'Aplica de más' : 'Aplica de menos'; // sin tolerancia no se concluye

/* ── Cálculo de cada ficha ── */
const DANOS = [['dM', 'Mecánico'], ['dE', 'Enraizado'], ['dD', 'Diatraea'], ['dL', 'Lala'], ['dS', 'Sphenophorus']];
const sDan = r => fSum(DANOS.map(([k]) => fV(r, k) || 0));
function calcSiembra(e, P, re) {
  const c = e.cab || {}, largo = r => re ? fV(r, 'dist') : (calNum(c.largo) || 10), rs = fFilas(e, 'est');
  const conY = rs.filter(r => fV(r, 'yemas') !== null), conM = conY.filter(r => largo(r) > 0);
  const Y = fSum(conM.map(r => fV(r, 'yemas'))), M = fSum(conM.map(largo)), D = fSum(conM.map(r => Math.min(sDan(r), fV(r, 'yemas'))));
  const Yt = fSum(conY.map(r => fV(r, 'yemas'))), Dt = fSum(conY.map(r => Math.min(sDan(r), fV(r, 'yemas'))));
  const tap = rs.flatMap(r => ['t0', 't5', 't10'].map(k => fV(r, k))).filter(x => x !== null), tapOk = tap.filter(x => fEn(x, P.tapMin, P.tapMax) !== false).length;
  const esq = rs.filter(r => fV(r, 'esq') !== null && largo(r) > 0), porTipo = DANOS.map(([k, t]) => [t, fSum(conY.map(r => fV(r, k) || 0))]).filter(x => x[1] > 0);
  const out = [
    fInd('Yemas viables por metro lineal', M ? (Y - D) / M : null, 'yemas/m', P.yemasMin, null, conM.map(r => (fV(r, 'yemas') - Math.min(sDan(r), fV(r, 'yemas'))) / largo(r)), {de: 'estaciones', clave: true, det: 'yemas totales − dañadas, entre los metros evaluados'}),
    fInd('Yemas por metro lineal', M ? Y / M : null, 'yemas/m', P.yemasTotMin, null, conM.map(r => fV(r, 'yemas') / largo(r)), {de: 'estaciones', clave: P.yemasTotMin != null, det: 'total de yemas entre los metros evaluados'}),
    fInd('Yemas dañadas', Yt ? Dt / Yt * 100 : null, '%', null, P.danoMax, conY.filter(r => fV(r, 'yemas') > 0).map(r => Math.min(sDan(r), fV(r, 'yemas')) / fV(r, 'yemas') * 100), {de: 'estaciones', clave: true, det: porTipo.length ? porTipo.map(([t, n]) => `${t} ${nf0.format(n)}`).join(' · ') : ''}),
    // El tapado se mide en cm, pero su resultado es el % de puntos entre el mínimo y el máximo (como en el formato).
    Object.assign(fInd('Cumplimiento del tapado', tap.length ? tapOk / tap.length * 100 : null, '%', P.tapMin, P.tapMax, tap, {de: 'puntos', clave: true, det: tap.length ? `promedio ${nf.format(calRed(fProm(tap)))} cm · puntos entre ${fMeta(P.tapMin, P.tapMax, 'cm')}` : ''}),
      {meta: P.tapCumpleMin == null || (P.tapMin == null && P.tapMax == null) ? '' : `≥ ${nf.format(P.tapCumpleMin)} %`, kpi: tap.length && P.tapCumpleMin != null && (P.tapMin != null || P.tapMax != null) ? tapOk / tap.length * 100 >= P.tapCumpleMin - 1e-9 : null}),
    fInfo('Esquejes por metro lineal', esq.length ? fSum(esq.map(r => fV(r, 'esq'))) / fSum(esq.map(largo)) : null, 'esquejes/m'),
    fLista('Semilla bien colocada', [c.colocada], 'Sí'),
    fInd(re ? 'Días entre corte de semilla y resiembra' : 'Días entre corte de semilla y siembra', calNum(c.diasCorte), 'días', null, P.diasCorte)];
  [['g30', 'a 30 días', P.germ30], ['g60', 'a 45–60 días', P.germ60]].forEach(([k, nom, min]) => {
    const s = (e.seg || {})[k]; if (!s) return;
    // Más germinadas que yemas sembradas es un error de conteo: esa estación no entra en el cálculo.
    const gs = ((s.est || {}).est || []), par = fCrudas(e, 'est').map((r, i) => [fV(r, 'yemas'), gs[i] ? fV(gs[i], 'germ') : null]).filter(([y, g]) => y > 0 && g !== null && g <= y);
    const filas = gs.filter(Boolean), suma = q => { const xs = filas.map(r => fV(r, q)).filter(x => x !== null); return xs.length ? fSum(xs) : null; };
    out.push(fInd('Germinación ' + nom, par.length ? fSum(par.map(x => x[1])) / fSum(par.map(x => x[0])) * 100 : null, '%', min, null, par.map(([y, g]) => g / y * 100), {de: 'estaciones', clave: true, seg: k}));
    out.push(fInfo('Corazones muertos ' + nom, suma('cm'), 'en total', {seg: k}), fInfo('Hijos ' + nom, suma('hijos'), 'en total', {seg: k}));
  });
  // Días entre siembra y riego: un solo dato (se anota en el seguimiento a 30 días; si no, en el de 45–60).
  const sr = ['g30', 'g60'].map(k => (e.seg || {})[k]).find(s => s && calNum((s.cab || {}).diasRiego) !== null);
  if (sr) out.push(fInd(re ? 'Días entre resiembra y riego' : 'Días entre siembra y riego', calNum(sr.cab.diasRiego), 'días', null, P.diasRiego, null, {seg: sr === (e.seg || {}).g30 ? 'g30' : 'g60'}));
  return out;
}
function calcRiego(e, P) {
  const rs = fFilas(e, 'mue'), lam = rs.map(riegoLamina), ef = rs.map(riegoEf), conL = rs.filter((r, i) => lam[i] !== null);
  const vol = fSum(conL.map(r => fHoras(r.v.hi, r.v.hf) * 3600 * fV(r, 'afR'))), areaL = fSum(conL.map(r => fV(r, 'area')));
  const areas = rs.map(r => fV(r, 'area')).filter(x => x !== null), hs = rs.map(r => fHoras(r.v.hi, r.v.hf)).filter(x => x !== null);
  const rend = rs.filter(r => fV(r, 'area') > 0 && fV(r, 'reg') > 0), conE = rs.filter(r => fV(r, 'afD') > 0 && fV(r, 'afR') !== null);
  const out = [
    fInd('Lámina aplicada', areaL ? vol / (areaL * 10000) : null, 'mm', P.lamMin, P.lamMax, lam, {de: 'muestras', clave: true}),
    fInd('Agua que llega al lote', conE.length ? fSum(conE.map(r => fV(r, 'afR'))) / fSum(conE.map(r => fV(r, 'afD'))) * 100 : null, '%', P.efMin, null, ef, {de: 'muestras', clave: true, det: 'suma de aforos de recepción ÷ suma de aforos de despacho'}),
    fLista('Uniformidad horizontal', rs.map(r => r.v.unif), 'Bueno'),
    fInfo('Área regada', areas.length ? fSum(areas) : null, 'ha'), fInfo('Horas de riego', hs.length ? fSum(hs) : null, 'h'),
    fInfo('Área por regador', rend.length ? fSum(rend.map(r => fV(r, 'area'))) / fSum(rend.map(r => fV(r, 'reg'))) : null, 'ha/regador')];
  const s = (e.seg || {}).cal;
  if (s) { const xs = ['c1', 'c2'].map(k => calNum((s.cab || {})[k])).filter(x => x !== null); out.push(fInd('Profundidad húmeda en calicatas', fProm(xs), 'cm', P.calMin, null, xs, {de: 'calicatas', clave: true, seg: 'cal'})); }
  return out;
}
const MALEZAS = [['g', 'Gramínea'], ['h', 'Hoja ancha'], ['c', 'Cyperácea']];
const H_MEZCLA = [['mPh', 'Regulador de pH'], ['mPre', 'Premezcla de gránulos'], ['mVer', 'Vertido de la premezcla en el barril'], ['mLiq', 'Adición de soluciones líquidas'], ['mAdh', 'Adición de adherente'], ['mRes', 'Sin residuos en el barril'], ['mBom', 'Llenado de bombas en medios barriles'], ['mAgi', 'Agitación constante']];
const H_EPP = [['eOve', 'Overol'], ['eCha', 'Chaleco'], ['eGua', 'Guantes'], ['eBot', 'Botas de hule'], ['eMas', 'Mascarilla'], ['eLen', 'Lentes'], ['eVel', 'Velo']];
// Hasta V041226P las dosis iban en estas casillas fijas (y «Otros productos y su dosis» en texto): se siguen leyendo.
const H_DOSIS = [['dPen', 'Pentamin'], ['dDis', 'Disawett'], ['dAme', 'Ametrina'], ['dTer', 'Terbutrina'], ['d24d', '2,4-D'], ['dDiu', 'Diurón'], ['dPend', 'Pendimetalina'], ['dAsu', 'Asulox']];
/* Productos aplicados: el nombre se escribe libre (con sugerencias) y se puede cambiar, porque en campo se usan distintos
   productos según el programa. Estos son los de uso común en CASUR, solo como sugerencia. */
const HERB_PRODUCTOS = ['Pendimentalina 50 EC', 'Atrazina 90 WG', 'Hexazinona 75 WG', 'Diuron 80 WG', 'Merlin 75 WG', 'Indaziflan 50 SC', 'Ametrina 50 SC',
  'Terbutrina 50 SC', '2-4,D 60 SL', 'Envoke 75 WG', 'Asulox 40 SL', 'Halofor 75 WG', 'R-Dureza-Ph-Adhe'];
const HERB_UNID = ['L/ha', 'kg/ha', 'mL/ha', 'g/ha'];
// Gránulos y polvos (WG, WP, SG…) se dosifican en kg; los líquidos (EC, SC, SL…) en litros.
const herbUnidad = n => /(^|[\s\d])(WG|WP|SG|SP|GR|DF|WDG)\b/i.test(String(n || '')) ? 'kg/ha' : 'L/ha';
/* Los productos de una ficha: los de la lista (cab.prods) y, en las fichas anteriores, los de las casillas fijas.
   u '/ha': casilla anterior, sin unidad. */
function herbProds(c) {
  c = c || {};
  const ant = H_DOSIS.filter(([k]) => calHay(c[k])).map(([k, t]) => ({n: t, d: String(c[k]).trim(), u: '/ha'}));
  if (calHay(c.dOtros) && String(c.dOtros).trim()) ant.push({n: String(c.dOtros).trim(), d: '', u: ''});
  const xs = (Array.isArray(c.prods) ? c.prods : []).filter(p => p && (String(p.n || '').trim() || String(p.d === undefined || p.d === null ? '' : p.d).trim()))
    .map(p => ({n: String(p.n || '').trim(), d: String(p.d === undefined || p.d === null ? '' : p.d).trim(), u: p.u || herbUnidad(p.n)}));
  return ant.concat(xs);
}
const herbDosisTxt = p => !p.d ? '—' : calNum(p.d) !== null ? `${nf.format(calNum(p.d))} ${p.u === '/ha' ? 'por ha' : p.u}`.trim() : p.d;
/* El instructivo pide volver a los 30 días cuando se aplicó asulox (la pregunta, o un producto Asulox con dosis). */
// Las fichas del formato anterior (sin la pregunta) conservan el seguimiento a 30 días, salvo que se responda «No».
const herbAsulox = e => { const c = (e && e.cab) || {};
  return c.asulox === 'Sí' || calNum(c.dAsu) > 0 || herbProds(c).some(p => /asulox/i.test(p.n) && calNum(p.d) > 0) || (!!(e && e.herbViejo) && c.asulox !== 'No'); };
/* Efectividad del seguimiento, por tipo de maleza, en las estaciones donde se volvió a contar.
   Una casilla vacía en una estación con conteo vale 0 (no quedó esa maleza), igual que en «Malezas al aplicar». */
const herbConteo = r => filaCon(r) && MALEZAS.some(([q]) => fV(r, q) !== null);
function herbEfect(e, s) {
  const gs = (s.est || {}).est || [], cr = fCrudas(e, 'est'), idx = cr.map((r, i) => i).filter(i => filaCon(cr[i]) && herbConteo(gs[i]));
  return MALEZAS.map(([q, t]) => { const ini = fSum(idx.map(i => fV(cr[i], q) || 0)), fin = fSum(idx.map(i => fV(gs[i], q) || 0)); return {t, ini, fin, pct: ini > 0 ? (ini - fin) / ini * 100 : null}; });
}
/* Caña dañada: si se anotó en alguna estación del seguimiento, en las demás estaciones revisadas una casilla vacía vale 0.
   Más tallos dañados que tallos contados es un error de conteo: esa estación no entra. */
function herbDano(e, s) {
  const gs = (s.est || {}).est || [], cr = fCrudas(e, 'est'), hay = gs.some(g => fV(g, 'canaD') !== null);
  const xs = hay ? cr.map((r, i) => [fV(r, 'cana'), filaCon(gs[i]) ? fV(gs[i], 'canaD') || 0 : null]).filter(([a, b]) => a > 0 && b !== null && b <= a) : [];
  return {cana: fSum(xs.map(x => x[0])), danos: fSum(xs.map(x => x[1])), n: xs.length};
}
function calcHerbicida(e, P) {
  const c = e.cab || {}, rs = fFilas(e, 'est'), n = rs.length;
  const tot = MALEZAS.map(([k]) => fSum(rs.map(r => fV(r, k) || 0))), flor = MALEZAS.map(([k, t]) => [t, rs.filter(r => r.v[k + 'F'] === 'Sí').length]).filter(x => x[1] > 0);
  const cana = rs.map(r => fV(r, 'cana')).filter(x => x !== null);
  const out = [
    fInfo('Malezas al aplicar', n ? fSum(tot) / n : null, 'por m²', {det: n ? MALEZAS.map(([, t], i) => `${t} ${nf.format(calRed(tot[i] / n))}`).join(' · ') : ''}),
    fInfo('Estaciones con maleza florecida', n ? rs.filter(r => MALEZAS.some(([k]) => r.v[k + 'F'] === 'Sí')).length : null, `de ${n}`, {det: flor.map(([t, x]) => `${t} ${x}`).join(' · ')}),
    fLista('Preparación de la mezcla', H_MEZCLA.map(([k]) => c[k]), 'Bueno'), fLista('Equipo de protección personal', H_EPP.map(([k]) => c[k]), 'Sí'),
    fInfo('Caña por metro lineal', cana.length ? fProm(cana) / (e.herbViejo ? 1 : 2) : null, 'tallos/m', {det: cana.length && !e.herbViejo ? 'conteo de 2 surcos ÷ 2' : ''})];
  [['s10', 'a 10 días'], ['s30', 'a 30 días']].forEach(([k, nom]) => {
    const s = (e.seg || {})[k]; if (!s) return;
    const ef = herbEfect(e, s), ini = fSum(ef.map(x => x.ini)), fin = fSum(ef.map(x => x.fin)), dn = herbDano(e, s);
    out.push(fInd('Efectividad del herbicida ' + nom, ini > 0 ? (ini - fin) / ini * 100 : null, '%', P.efecMin, null, ef.map(x => x.pct), {de: 'tipos de maleza', clave: true, seg: k,
      det: ef.filter(x => x.pct !== null).map(x => `${x.t} ${nf0.format(x.pct)} %`).join(' · '), sub: ef.filter(x => x.pct !== null).map(x => ({t: 'Efectividad · ' + x.t, val: x.pct, ok: fEn(x.pct, P.efecMin, null)}))}));
    out.push(fInd('Caña dañada ' + nom, dn.cana > 0 ? dn.danos / dn.cana * 100 : null, '%', null, P.danoMax, null, {clave: true, seg: k, det: dn.cana > 0 ? `${nf0.format(dn.danos)} de ${nf0.format(dn.cana)} tallos` : ''}));
  });
  return out;
}
function calcFert(e, P) {
  const c = e.cab || {}, rs = fFilas(e, 'prof'), plan = calNum(c.plan);
  const prof = rs.flatMap(r => ['t1a', 't1b', 't2a', 't2b'].map(k => fV(r, k))).filter(x => x !== null), dist = rs.flatMap(r => ['t1ad', 't1bd', 't2ad', 't2bd'].map(k => fV(r, k))).filter(x => x !== null);
  const qq = fFilas(e, 'estat').map(r => fertMuestra(r, c)).filter(m => m && m.qq !== null).map(m => m.qq), tol = P.dosisTol;
  const rango = plan && tol != null ? [plan * (1 - tol / 100), plan * (1 + tol / 100)] : [null, null];
  const ha = calNum(c.haApl), ap = calNum(c.qqApl), din = ha > 0 && ap !== null ? ap / ha : null, sal = fertSalidas(e).filter(s => s.pct !== null);
  const t = calNum(c.tiempo), d = calNum(c.distEval) || 100;
  return [
    fInd('Dosis en estático', fProm(qq), 'qq/ha', rango[0], rango[1], qq, {de: 'muestras', clave: true, det: plan && qq.length ? `plan ${nf.format(plan)} qq/ha · variación ${nf.format(calRed((fProm(qq) - plan) / plan * 100))} %` : ''}),
    fInd('Dosis en dinámico', din, 'qq/ha', rango[0], rango[1], null, {clave: true, det: plan && din !== null ? `plan ${nf.format(plan)} qq/ha · variación ${nf.format(calRed((din - plan) / plan * 100))} %` : ''}),
    (() => { const tolS = P.salidaTol, okS = tolS == null ? 0 : sal.filter(s => Math.abs(s.pct) <= tolS + 1e-9).length; // «x de 4 salidas», no un %
      return {t: 'Salidas dentro de su dosis', val: sal.length ? `${okS} de ${sal.length}` : null, u: '', txt: true, de: 'salidas', meta: tolS == null ? '' : `cada salida ± ${nf.format(tolS)} % de su dosis teórica`,
        n: tolS == null ? 0 : sal.length, ok: okS, kpi: sal.length && tolS != null ? okS === sal.length : null, det: sal.length ? `mayor variación ${nf.format(calRed(Math.max(...sal.map(s => Math.abs(s.pct)))))} %` : ''}; })(),
    fInd('Profundidad del cincel', fProm(prof), 'cm', P.profMin, P.profMax, prof, {de: 'mediciones', clave: true}),
    fInd('Distancia del cincel al surco', fProm(dist), 'cm', P.distMin, P.distMax, dist, {de: 'mediciones', clave: true}),
    fInfo('Velocidad medida', t > 0 ? d / t * 3.6 : null, 'km/h', {det: t > 0 ? `${nf.format(d)} m en ${nf.format(t)} s` : ''})];
}
/* Ventana de días de cada evaluación de despoblación: la 1.ª a los 20 ± 3 días del corte; la 2.ª entre 150 y 160. */
const despVentana = n => /^1/.test(n || '') ? [17, 23] : /^2/.test(n || '') ? [150, 160] : null;
/* Largo de una muestra: el suyo (medida con GPS o corregida), o el de «Datos», o 100 m como pide el instructivo. */
const despLargo = (r, c) => { const x = calNum(r && r.largo), y = calNum((c || {}).largo); return x > 0 ? x : y > 0 ? y : 100; };
function calcDespob(e, P) {
  const c = e.cab || {}, rs = fFilas(e, 'mue').filter(r => fV(r, 'v') !== null), xs = rs.map(r => fV(r, 'v')), ls = rs.map(r => despLargo(r, c)), area = calNum(c.area);
  const pl = typeof plResumen === 'function' ? plResumen(e) : null, sug = pl ? pl.n : area > 0 ? Math.min(100, Math.ceil(area * 4)) : null, dias = c.fCorte && e.fecha && parseISO(c.fCorte) && parseISO(e.fecha) ? Math.round((parseISO(e.fecha) - parseISO(c.fCorte)) / 864e5) : null;
  // El resultado es el % de despoblación del lote (suma de vacíos ÷ suma de los metros evaluados) frente al máximo, como en el instructivo.
  // Cada muestra cuenta con su largo: una medida con GPS que terminó antes (surco corto) pesa sus metros reales.
  const pct = xs.length ? fSum(xs) / fSum(ls) * 100 : null, sobre = P.despMax == null ? 0 : xs.filter((x, i) => x / ls[i] * 100 > P.despMax + 1e-9).length, v = despVentana(c.nEval), fuera = v && dias !== null && (dias < v[0] || dias > v[1]);
  const igual = ls.every(l => l === ls[0]), gps = rs.filter(r => r.med).length, mg = typeof dpMargen === 'function' ? dpMargen(e) : null, r1 = x => nf.format(Math.round(x * 10) / 10);
  return [
    fInd('Despoblación del lote', pct, '%', null, P.despMax, null, {de: 'lote', clave: true, det: [xs.length && P.despMax != null ? `${sobre} de ${xs.length} muestra${xs.length === 1 ? '' : 's'} sobre ${nf.format(P.despMax)} %` : '', mg ? `margen ± ${r1(mg.m)} puntos` : ''].filter(Boolean).join(' · ')}),
    fInfo('Margen del resultado (±, 95 % de confianza)', mg ? Math.round(mg.m * 10) / 10 : null, 'puntos', {det: mg ? `la despoblación del lote está entre ${r1(mg.lo)} y ${r1(mg.hi)} %${P.despMax != null && mg.lo <= P.despMax && mg.hi > P.despMax ? ` · el máximo (${nf.format(P.despMax)} %) cae dentro del margen` : ''}` : ''}),
    fInfo('Espacios vacíos por muestra', fProm(xs), igual ? `m en ${nf.format(ls[0] || despLargo(null, c))} m` : 'm por muestra', {det: igual ? '' : `muestras de ${nf.format(Math.min(...ls))} a ${nf.format(Math.max(...ls))} m · ${nf.format(calRed(fSum(ls)))} m evaluados`}),
    fInfo('Muestras tomadas', xs.length || null, sug ? `de ${sug} sugeridas` : '', {det: [pl ? `${pl.tope ? 'tope estadístico: 95 % de confianza, margen ± 2.5 puntos' : '4 muestras de 100 m por hectárea'}${pl.corto ? ' · surcos cortos: más muestras, más cortas' : ''} · ${nf.format(calRed(fSum(ls)))} de ${nf.format(pl.metros)} m` : sug ? (area * 4 > 100 ? '4 por hectárea, con tope de 100 (casillas del formato)' : '4 muestras de 100 m por hectárea') : '', gps ? `${gps} medida${gps === 1 ? '' : 's'} con GPS` : ''].filter(Boolean).join(' · ')}),
    fInfo('Días desde el último corte o la siembra', dias, 'días', {det: fuera ? `fuera de la ventana del instructivo (${v[0]} a ${v[1]} días)` : '', aviso: !!fuera})];
}

/* ── Definición de las fichas: qué se anota en cada una ── */
const cSuelo = {k: 'suelo', t: 'Tipo de suelo', tipo: 'opc', ops: ['Liviano', 'Franco', 'Pesado']};
const cNum = (k, t, u, x) => Object.assign({k, t, u: u || ''}, x || {});
/* Rótulo de un campo en tablas e informes: las fichas de herbicida del formato anterior contaron la caña en 1 surco. */
const fTit = (c, e) => (e && e.herbViejo && c.tViejo) || c.tc || c.t;
const gSiembra = re => [
  {t: 'Yemas y esquejes', campos: [cNum('yemas', 'Yemas totales'), cNum('esq', 'Esquejes')].concat(re ? [cNum('dist', 'Distancia resembrada', 'm')] : [])},
  {t: 'Yemas dañadas, por tipo de daño', pre: 'Dañadas', cls: 'c3', campos: DANOS.map(([k, t]) => cNum(k, t))},
  {t: 'Profundidad del tapado (cm)', pre: 'Tapado', cls: 'c3', campos: (re ? ['Al inicio', 'Al centro', 'Al final'] : ['A 0 m', 'A 5 m', 'A 10 m']).map((t, i) => cNum(['t0', 't5', 't10'][i], t, '', {par: ['tapMin', 'tapMax'], um: 'cm'}))}];
// Los días entre siembra y riego se anotan una vez, en el seguimiento a 30 días.
const segGerm = (k, t, dias, hasta, riego) => ({k, t, dias, hasta, tol: 3, secs: [
  {k: 'est', tipo: 'est', t: 'Estaciones', uno: 'Estación', base: 'est', ref: r => fV(r, 'yemas') !== null ? `${nf0.format(fV(r, 'yemas'))} yemas sembradas` : 'sin conteo de yemas', grupos: [{campos: [cNum('germ', 'Yemas germinadas'), cNum('cm', 'Corazones muertos'), cNum('hijos', 'Hijos')]}],
    deriv: (r, e, i) => { const y = fV(fCrudas(e, 'est')[i], 'yemas'), g = fV(r, 'germ'); return y > 0 && g !== null ? (g > y ? `⚠ ${nf0.format(g)} germinadas y solo ${nf0.format(y)} yemas sembradas: revise el conteo (no se calcula)` : `Germinación ${nf0.format(g / y * 100)} %`) : ''; }}]
  .concat(riego ? [{k: 'cab', tipo: 'campos', t: 'Riego', campos: [cNum('diasRiego', 'Días entre siembra y riego', '')]}] : [])});
const fichaSiembra = re => ({
  cod: re ? 'CS-CLA-for-007' : 'CS-CLA-for-004', t: re ? 'Resiembra' : 'Siembra', ico: re ? 'listPlus' : 'sprout', resp: re ? 'Fiscal de la labor' : 'Fiscal o supervisor de siembra',
  metodo: re ? '10 estaciones al azar de 1 m o más de surco. En cada una: yemas, yemas dañadas y tapado en 3 puntos.' : '10 estaciones al azar de 10 m de surco. En cada una: yemas, yemas dañadas y tapado a 0, 5 y 10 m.',
  secs: [
    {k: 'cab', tipo: 'campos', t: re ? 'Datos de la resiembra' : 'Datos de la siembra', campos: [
      {k: 'origen', t: 'Lote de origen de la semilla', tipo: 'lote', ayuda: 'Hacienda y suerte donde se cortó la semilla.'}, cNum('diasCorte', re ? 'Días entre corte de semilla y resiembra' : 'Días entre corte de semilla y siembra', ''), cSuelo,
      {k: 'colocada', t: 'Semilla bien colocada en el surco', tipo: 'opc', ops: ['Sí', 'No'], meta: 'Sí'}].concat(re ? [] : [cNum('largo', 'Largo de cada estación', 'm', {def: 10})])},
    {k: 'est', tipo: 'est', t: 'Estaciones de muestreo', c: 'Estaciones', uno: 'Estación', n: 10, grupos: gSiembra(re),
      deriv: (r, e, i, P) => { const y = fV(r, 'yemas'), m = re ? fV(r, 'dist') : calNum((e.cab || {}).largo) || 10, d = y !== null ? Math.min(sDan(r), y) : 0, ts = ['t0', 't5', 't10'].map(k => fV(r, k)).filter(x => x !== null);
        const av = [y !== null && sDan(r) > y ? `⚠ las dañadas suman ${nf0.format(sDan(r))} y la estación tiene ${nf0.format(y)} yemas` : '', re && y !== null && !(fV(r, 'dist') > 0) ? '⚠ falta la distancia resembrada' : '', re && fV(r, 'dist') > 0 && fV(r, 'dist') < 1 ? '⚠ la estación mide menos de 1 m' : ''];
        return av.concat([y !== null && m > 0 ? `${nf.format(calRed((y - d) / m))} yemas viables/m` : '', y > 0 ? `${nf0.format(d / y * 100)} % dañadas` : '', ts.length ? `tapado: ${ts.filter(x => fEn(x, P.tapMin, P.tapMax) !== false).length} de ${ts.length} en rango` : '']).filter(Boolean).join(' · '); }}],
  segs: [segGerm('g30', 'Germinación a 30 días', 30, 0, true), segGerm('g60', 'Germinación a 45–60 días', 45, 60)],
  calc: (e, P) => calcSiembra(e, P, re)});
const FICHAS = {
  siembra: fichaSiembra(false), resiembra: fichaSiembra(true),
  riego: {cod: 'CS-CLA-for-005', t: 'Riego por gravedad', corto: 'Riego', ico: 'droplet', resp: 'Responsable de la labor',
    metodo: 'Una muestra por cada tendido evaluado: aforos, horas y área regada. La lámina se calcula sola. Las calicatas se anotan después, como seguimiento.',
    secs: [
      {k: 'cab', tipo: 'campos', t: 'Datos del riego', campos: [{k: 'tipoR', t: 'Tipo de riego', tipo: 'opc', ops: ['Retoño', 'Pre-corte']}, cNum('nRiego', 'Número de riego'), cSuelo]},
      {k: 'mue', tipo: 'est', t: 'Muestras', uno: 'Muestra', n: 1, grupos: [
        {t: 'Agua', campos: [cNum('afD', 'Aforo de despacho', 'L/s', {util: 'vert', ancho: true}), cNum('afR', 'Aforo de recepción', 'L/s', {util: 'vert', ancho: true})]},
        {t: 'Tiempo y área', cls: 'c2', campos: [{k: 'hi', t: 'Hora de inicio', tipo: 'hora'}, {k: 'hf', t: 'Hora final', tipo: 'hora'}, cNum('area', 'Área regada', 'ha', {util: 'area', ancho: true})]},
        {t: 'Regadores y uniformidad', cls: 'c2', campos: [cNum('reg', 'Regadores'), {k: 'unif', t: 'Uniformidad horizontal', tipo: 'opc', ops: ['Bueno', 'Malo'], meta: 'Bueno'}]}],
        deriv: r => { const l = riegoLamina(r), h = fHoras(r.v.hi, r.v.hf), ef = riegoEf(r), falta = riegoFalta(r);
          return [falta.length && filaCon(r) ? `⚠ Falta ${falta.join(', ')}: sin eso no se calcula la lámina` : '', r.v.hi && r.v.hi === r.v.hf ? '⚠ la hora final es igual a la de inicio: se cuentan 24 h; revise' : '',
            fV(r, 'afR') !== null && fV(r, 'afD') > 0 && fV(r, 'afR') > fV(r, 'afD') ? '⚠ la recepción es mayor que el despacho: revise los aforos' : '',
            l !== null ? `Lámina ${nf0.format(l)} mm` : '', h ? `${nf.format(calRed(h))} h de riego` : '', ef !== null ? `llega ${nf0.format(ef)} % del agua` : ''].filter(Boolean).join(' · '); }}],
    // Calicatas: a las 24 h (suelo liviano o franco) o 48 h (pesado). Antes de ese plazo todavía no tocan.
    segs: [{k: 'cal', t: 'Calicatas', dias: e => (e.cab || {}).suelo === 'Pesado' ? 2 : 1, tol: 1, tolAntes: 0, nota: 'Dos calicatas en la parte media del área regada, de 50 cm: a las 24 horas en suelo liviano (el franco se toma como liviano) y a las 48 en suelo pesado.',
      secs: [{k: 'cab', tipo: 'campos', t: 'Profundidad húmeda', campos: [cNum('c1', 'Calicata 1', 'cm', {par: ['calMin', null]}), cNum('c2', 'Calicata 2', 'cm', {par: ['calMin', null]})]}]}],
    calc: calcRiego},
  herbicida: {cod: 'CS-CLA-for-006', t: 'Herbicida manual', corto: 'Herbicida', ico: 'flask', resp: 'Fiscal de la labor',
    metodo: '6 estaciones al azar de 1 m². En cada una: malezas por tipo y caña en 1 m lineal. La efectividad se evalúa en las mismas estaciones a los 10 días, y a los 30 si se aplicó asulox.',
    secs: [
      // En el orden del instructivo: mezcla, protección y dosis (en la aplicación) y después las estaciones.
      {k: 'cab', tipo: 'campos', t: 'Datos de la aplicación', campos: [{k: 'tipoH', t: 'Tipo de herbicida', tipo: 'txt', ops: ['Preemergente', 'Postemergente']}, cSuelo,
        {k: 'asulox', t: '¿Se aplicó asulox?', tipo: 'opc', ops: ['Sí', 'No'], ayuda: 'Con asulox se vuelve a las estaciones a los 10 y a los 30 días; sin asulox, solo a los 10.'}]},
      {k: 'alt', tipo: 'campos', t: 'Altura de la maleza', junto: true, alguno: true, cls: 'c3', campos: [cNum('altG', 'Gramínea', 'cm'), cNum('altH', 'Hoja ancha', 'cm'), cNum('altC', 'Cyperácea', 'cm')]},
      {k: 'mez', tipo: 'campos', t: 'Orden de preparación de la mezcla', c: 'Mezcla', todo: 'Bueno', campos: H_MEZCLA.map(([k, t]) => ({k, t, tipo: 'opc', ops: ['Bueno', 'Malo'], meta: 'Bueno'}))},
      {k: 'epp', tipo: 'campos', t: 'Equipo de protección personal', c: 'Protección', todo: 'Sí', nota: 'Si falta algún equipo, tome una foto como evidencia.', campos: H_EPP.map(([k, t]) => ({k, t, tipo: 'opc', ops: ['Sí', 'No'], meta: 'Sí'}))},
      // Productos y dosis: lista editable (cab.prods), sin casillas fijas.
      {k: 'dos', tipo: 'campos', t: 'Productos y dosis por hectárea', c: 'Dosis', prods: true, campos: []},
      {k: 'est', tipo: 'est', t: 'Estaciones de 1 m²', c: 'Estaciones', uno: 'Estación', n: 6, grupos: [
        {t: 'Malezas en 1 m² (cantidad y si está florecida)', cls: 'par', campos: MALEZAS.flatMap(([k, t]) => [cNum(k, t), {k: k + 'F', t: 'Florecida', tc: t + ' florecida', tipo: 'opc', ops: ['Sí', 'No'], mini: true}])},
        {t: 'Caña', campos: [cNum('cana', 'Tallos de caña en 1 m lineal de 2 surcos (suma)', '', {ayuda: 'Cuente la caña en 1 m lineal de cada uno de los 2 surcos y anote la suma.',
          tViejo: 'Tallos de caña en 1 m lineal (1 surco)', ayudaViejo: 'Ficha del formato anterior: la caña se contó en 1 m lineal de un solo surco.'})]}]}],
    segs: ['s10', 's30'].map((k, i) => ({k, t: `Efectividad a ${i ? 30 : 10} días`, dias: i ? 30 : 10, tol: 3, si: i ? herbAsulox : null, secs: [
      {k: 'est', tipo: 'est', t: 'Estaciones', uno: 'Estación', base: 'est', ref: r => 'al aplicar: ' + MALEZAS.map(([q, t]) => `${t} ${fV(r, q) === null ? '—' : nf0.format(fV(r, q))}`).join(' · ') + (fV(r, 'cana') !== null ? ` · caña ${nf0.format(fV(r, 'cana'))}` : ''),
        grupos: [{t: 'Malezas que quedaron vivas (0 si no quedó ninguna)', pre: 'Vivas', campos: MALEZAS.map(([q, t]) => cNum(q, t))}, {t: 'Daño al cultivo', campos: [cNum('canaD', 'Tallos de caña dañados (mismos 2 surcos)', '', {tViejo: 'Tallos de caña dañados (mismo surco)', ayudaViejo: 'Ficha del formato anterior: cuente el daño en el mismo metro de un solo surco que se contó al aplicar.'})]}],
        deriv: (r, e, i) => { const o = fCrudas(e, 'est')[i], d = fV(r, 'canaD'), c = fV(o, 'cana');
          const ef = herbConteo(r) ? MALEZAS.map(([q, t]) => { const a = fV(o, q) || 0, b = fV(r, q) || 0; return a > 0 ? `${t} ${nf0.format((a - b) / a * 100)} %` : ''; }).filter(Boolean) : [];
          return [d !== null && c !== null && d > c ? `⚠ ${nf0.format(d)} dañados y solo ${nf0.format(c)} tallos contados: revise` : '', ef.length ? 'Efectividad: ' + ef.join(' · ') : ''].filter(Boolean).join(' · '); }}]})),
    calc: calcHerbicida},
  fert: {cod: 'CS-CLA-for-008', t: 'Fertilización mecanizada', corto: 'Fertilización', ico: 'layers', resp: 'Fiscal de la labor',
    metodo: '3 puntos de 100 m (a 20 m de la cabecera): se mide el tiempo, se descarga en estático ese mismo tiempo y se pesa cada salida. 10 muestras de profundidad por cincel.',
    secs: [
      {k: 'cab', tipo: 'campos', t: 'Datos de la aplicación', cls: 'c2', campos: [{k: 'tractor', t: 'Código del tractor', tipo: 'txt'}, {k: 'fert', t: 'Fertilizante aplicado', tipo: 'txt'}, cNum('plan', 'Plan', 'qq/ha'), cNum('vel', 'Velocidad', 'km/h'), cNum('rpm', 'RPM'), Object.assign({}, cSuelo, {ancho: true})]},
      {k: 'cal', tipo: 'campos', t: 'Calibración en estático', c: 'Calibración', cls: 'c2', campos: [
        {k: 'unidad', t: 'La balanza pesa en', tipo: 'opc', ops: ['kg', 'lb'], def: 'kg', ancho: true}, cNum('distEval', 'Distancia evaluada', 'm', {def: 100}), cNum('tiempo', 'Tiempo en recorrerla', 's'),
        cNum('sacos', 'Peso de los 4 sacos vacíos', '', {uf: c => c.unidad || 'kg'}), cNum('surco', 'Distancia entre surcos', 'm', {ops: ['1.40', '1.65', '1.75']}),
        {k: 'encalle', t: 'Encallado', tipo: 'opc', ops: Object.keys(FERT_ENC), ancho: true, ayuda: 'Caña planta = sin residuos.'}, cNum('factor', 'Factor a utilizar', '', {ancho: true, auto: c => fertFactorAuto(c), ayuda: 'Se calcula con la distancia entre surcos y el encallado. Escríbalo solo si usa otro.'})]},
      {k: 'estat', tipo: 'est', t: 'Descarga en estático', c: 'Estático', uno: 'Muestra', n: 3, grupos: [{t: 'Peso de cada salida, de izquierda a derecha', cls: 'c2', campos: [['s1', 'Tolva 1 · salida 1'], ['s2', 'Tolva 1 · salida 2'], ['s3', 'Tolva 2 · salida 1'], ['s4', 'Tolva 2 · salida 2']].map(([k, t]) => cNum(k, t, '', {uf: c => (c.unidad || 'kg') + ', con su saco'}))}],
        deriv: (r, e) => { const c = e.cab || {}, m = fertMuestra(r, c), u = c.unidad || 'kg', saco = (calNum(c.sacos) || 0) / 4;
          const bajo = saco > 0 ? ['s1', 's2', 's3', 's4'].filter(k => fV(r, k) !== null && fV(r, k) < saco).length : 0;
          return m ? (bajo ? `⚠ ${bajo === 1 ? 'una salida pesa' : bajo + ' salidas pesan'} menos que su saco vacío: revise · ` : '') + `Total ${nf.format(calRed(m.total))} ${u}` + (m.qq !== null ? ` · ${nf.format(calRed(m.qq))} qq/ha` : fertFactor(c) ? '' : ' · falta el factor') : ''; }},
      // El instructivo mide la profundidad en la misma pasada; la evaluación dinámica se cierra al terminar el área.
      {k: 'prof', tipo: 'est', t: 'Profundidad de trabajo', c: 'Profundidad', uno: 'Muestra', n: 10, grupos: [1, 2].map(t => ({t: `Tolva ${t}`, pre: `Tolva ${t}`, cls: 'c2', campos: ['a', 'b'].flatMap(x => [cNum(`t${t}${x}`, `Cincel ${x.toUpperCase()} · profundidad`, 'cm', {par: ['profMin', 'profMax']}), cNum(`t${t}${x}d`, `Cincel ${x.toUpperCase()} · distancia al surco`, 'cm', {par: ['distMin', 'distMax']})])}))},
      {k: 'din', tipo: 'campos', t: 'Evaluación dinámica', c: 'Dinámica', cls: 'c2', campos: [cNum('haApl', 'Área aplicada (con GPS)', 'ha'), cNum('qqApl', 'Fertilizante aplicado', 'qq')]}],
    segs: [], calc: calcFert},
  despob: {cod: 'CS-CLA-for-014', t: 'Despoblación', ico: 'sparse', resp: 'Responsable de la finca', compartir: true, // varios fiscales a la vez (calcomp.js)
    metodo: 'Muestras de 100 m de surco repartidas en el lote: 4 por hectárea, con un tope estadístico de unas 30 en lotes grandes (95 % de confianza, margen ± 2.5 puntos). En cada una se suman los metros de los espacios vacíos de 1 m o más.',
    secs: [
      {k: 'cab', tipo: 'campos', t: 'Datos de la evaluación', cls: 'c2', campos: [
        {k: 'nEval', t: 'Evaluación', tipo: 'opc', ops: ['1.ª · 20 días', '2.ª · 150–160 días'], ancho: true, ayuda: 'La primera, 20 días después del corte (± 3). La segunda, entre 150 y 160 días.'},
        {k: 'fCorte', t: 'Fecha del último corte o de la siembra', tipo: 'fecha', lote: l => fechaEdad(l) || null, ayuda: 'Se toma del lote (último corte o siembra); corríjala si no es la del campo.'}, cNum('area', 'Área', 'ha', {lote: l => l.areaAforo || l.areaShape}), Object.assign({}, cSuelo, {ancho: true}),
        cNum('largo', 'Largo de cada muestra', 'm', {def: '100', ops: ['100', '50'], ayuda: 'El instructivo pide 100 m. Con «Medir con GPS» la app le avisa dónde terminan.'})]},
      {k: 'mue', tipo: 'est', modo: 'rapido', medir: true, t: 'Muestras de 100 m', c: 'Muestras', uno: 'Muestra', max: 100, n: e => typeof plSug === 'function' ? plSug(e) : 4,
        grupos: [{campos: [cNum('v', 'Metros vacíos en la muestra', 'm')]}]}],
    segs: [], calc: calcDespob}
};
const fichaDe = e => e && e.fmt ? FICHAS[e.fmt] || null : null;
const fichaPar = e => Object.assign(calPar(e.fmt), e.par || {});
/* Resultado de una ficha, como el instructivo: cada indicador compara su resultado total con su parámetro (Cumple / No cumple)
   y la evaluación es el % de parámetros que cumplen. Las mediciones sueltas («8 de 10 estaciones») quedan como detalle. */
const indConPar = x => !!x.n && (x.kpi === true || x.kpi === false);
function fichaRes(e) {
  const F = fichaDe(e); if (!F) return {ind: [], ok: 0, tot: 0, pct: null, res: ''};
  const ind = F.calc(e, fichaPar(e)), conP = ind.filter(indConPar), ok = conP.filter(x => x.kpi).length, tot = conP.length, pct = tot ? ok / tot * 100 : null;
  return {ind, ok, tot, pct, res: calResDe(pct)};
}
const indNum = x => x.u === '%' ? Math.round(x.val * 10) / 10 : calRed(x.val); // los porcentajes, con un decimal
const indVal = x => x.val === null ? '—' : x.txt ? String(x.val) : `${nf.format(indNum(x))}${x.u ? ' ' + x.u : ''}`;
/* Estado de un indicador: su resultado frente al parámetro. Sin parámetro (o sin dato) queda informativo. */
const indEstado = x => !indConPar(x) ? '' : x.kpi ? 'Cumple' : 'No cumple';
const indCumple = x => indConPar(x) && x.kpi;
/* Seguimientos de una evaluación: cuándo toca cada uno y si ya se hizo. */
function fichaSegs(e) {
  const F = fichaDe(e), base = F ? parseISO(e.fecha) : null; if (!base) return [];
  const hoy = parseISO(fechaLocalTxt(new Date()));
  // Un seguimiento con condición (herbicida a 30 días: solo con asulox) no se pide si no aplica, salvo que ya esté anotado.
  return F.segs.filter(s => !s.si || s.si(e) || (e.seg || {})[s.k]).map(s => {
    const dias = typeof s.dias === 'function' ? s.dias(e) : s.dias, antes = s.tolAntes ?? s.tol ?? 0, dia = n => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
    const toca = dia(dias), desde = dia(dias - antes), hasta = dia((s.hasta || dias) + (s.tol || 0));
    const hecho = (e.seg || {})[s.k] || null, falta = Math.round((toca - hoy) / 864e5), pasa = Math.round((hoy - hasta) / 864e5);
    return {s, dias, toca: fechaLocalTxt(toca), desde: fechaLocalTxt(desde), hasta: fechaLocalTxt(hasta), hecho, falta, estado: hecho ? 'hecho' : pasa > 0 ? 'atrasado' : falta <= antes ? 'toca' : 'espera', atraso: Math.max(0, pasa)};
  });
}
