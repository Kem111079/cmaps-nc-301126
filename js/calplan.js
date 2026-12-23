/* ── Plan de muestreo de la despoblación ──
   Cuántas muestras, de qué largo y dónde, para que el resultado tenga validez estadística sin medir de más.
   - Cuántas: 4 por hectárea en lotes chicos (como el instructivo) y, de ahí en adelante, el tope estadístico: el tamaño
     de muestra para estimar el % del lote con 95 % de confianza y un margen de ± 2,5 puntos, suponiendo una variación de
     7 puntos entre muestras (n₀ ≈ 30, con corrección por población finita: las muestras de 100 m que caben en el lote).
   - Reparto: proporcional al área de cada tablón (restos mayores); todo tablón de 0,5 ha o más lleva al menos una.
   - Surcos cortos: si en un tablón no caben los 100 m (lado largo del rectángulo que lo encierra), sus muestras son más
     cortas y son más, para evaluar al menos los mismos metros.
   - Dónde: los puntos se reparten parejo dentro de cada tablón (k-medias sobre una malla, lejos del borde). El cálculo no
     usa azar: el mismo lote da siempre los mismos puntos, en todos los teléfonos (equipo) y en la 1.ª y la 2.ª evaluación.
   La evaluación guarda en «Datos» la marca del plan (cab.plan = «1|muestras|metros|regla|cortos»); las anteriores, sin
   la marca, siguen con la regla de antes (4 por hectárea, tope de 100). */
const PL_Z = 1.96, PL_SD = 7, PL_E = 2.5, PL_SURCO = 1.5, PL_N0 = (PL_Z * PL_SD / PL_E) ** 2, PL_MAX = 100;
const PL = {memo: {}, tick: 0};

/* Muestras de 100 m para un área: 4 por ha hasta llegar al tope estadístico. */
function plN(area) {
  if (!(area > 0)) return 4;
  const ha4 = Math.min(PL_MAX, Math.ceil(area * 4)), pob = area * 1e4 / PL_SURCO / 100, tope = Math.ceil(PL_N0 / (1 + PL_N0 / pob));
  return Math.max(Math.min(ha4, tope), Math.min(4, ha4));
}
const plTope = area => area > 0 && Math.ceil(PL_N0 / (1 + PL_N0 / (area * 1e4 / PL_SURCO / 100))) < Math.min(PL_MAX, Math.ceil(area * 4));

/* ── Geometría en metros (plano local) ── */
const plAreaAn = r => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(s) / 2; };
const plEnAn = (x, y, r) => { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; };
const plEn = (x, y, e) => plEnAn(x, y, e.r[0]) && !e.r.slice(1).some(h => plEnAn(x, y, h));
function plBorde(x, y, e) {
  let m = Infinity;
  e.r.forEach(r => { for (let i = 0; i < r.length - 1; i++) { const a = r[i], b = r[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } });
  return m;
}
/* Rectángulo mínimo que encierra el tablón: su lado largo ≈ el largo de surco que cabe; su rumbo ordena los puntos. */
function plRect(r) {
  let best = null;
  for (let i = 0; i < r.length - 1; i++) {
    const a = Math.atan2(r[i + 1][1] - r[i][1], r[i + 1][0] - r[i][0]), c = Math.cos(-a), s = Math.sin(-a); if (r[i + 1][0] === r[i][0] && r[i + 1][1] === r[i][1]) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    r.forEach(([x, y]) => { const u = x * c - y * s, v = x * s + y * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; });
    const w = x1 - x0, h = y1 - y0; if (!best || w * h < best.a) best = {a: w * h, largo: Math.max(w, h), ang: w >= h ? a : a + Math.PI / 2};
  }
  return best || {a: 0, largo: 0, ang: 0};
}
/* k puntos repartidos parejo dentro del tablón: k-medias sobre una malla, con inicio determinista (el más lejano). */
function plPuntos(e, k) {
  if (!k) return [];
  const xs = e.r[0].map(p => p[0]), ys = e.r[0].map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const paso = Math.max(3, Math.min(10, Math.sqrt(e.ha * 1e4 / 900))); let c = [];
  for (const mg of [10, 6, 3, 0]) { c = []; for (let x = x0 + paso / 2; x <= x1; x += paso) for (let y = y0 + paso / 2; y <= y1; y += paso) if (plEn(x, y, e) && (!mg || plBorde(x, y, e) >= mg)) c.push([x, y]); if (c.length >= k * 3) break; }
  if (!c.length) { const m = e.r[0].reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map(v => v / e.r[0].length); c = [m]; }
  const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
  let cen = [c[0]];
  while (cen.length < k) { let b = c[0], bd = -1; c.forEach(p => { let d = Infinity; cen.forEach(q => { const x = d2(p, q); if (x < d) d = x; }); if (d > bd) { bd = d; b = p; } }); cen.push(b); }
  for (let it = 0; it < 15; it++) {
    const s = cen.map(() => [0, 0, 0]);
    c.forEach(p => { let bi = 0, bd = Infinity; cen.forEach((q, i) => { const x = d2(p, q); if (x < bd) { bd = x; bi = i; } }); s[bi][0] += p[0]; s[bi][1] += p[1]; s[bi][2]++; });
    cen = cen.map((q, i) => s[i][2] ? [s[i][0] / s[i][2], s[i][1] / s[i][2]] : q);
  }
  const ux = Math.cos(e.ang), uy = Math.sin(e.ang);
  return cen.map(q => c.reduce((b, p) => d2(p, q) < d2(b, q) ? p : b)).sort((a, b) => (a[0] * ux + a[1] * uy) - (b[0] * ux + b[1] * uy));
}

/* El plan de un lote: muestras por tablón, su largo y sus puntos. `area` es la de «Datos»; `base`, el largo de «Datos». */
function plCalc(cod, area, base) {
  const l = typeof LOTES !== 'undefined' ? LOTES[codKey(cod || '')] : null, feats = l ? l.feats || [] : [];
  const c0 = l && l.bbox ? (l.bbox[1] + l.bbox[3]) / 2 : 11.5, kx = 111320 * Math.cos(c0 * Math.PI / 180), ky = 110574;
  let est = [];
  feats.forEach(f => { const g = f.geometry || {}, pols = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    pols.forEach(pol => { const r = pol.filter(a => a && a.length >= 4).map(a => a.map(([x, y]) => [x * kx, y * ky])); if (!r.length) return;
      const ha = (plAreaAn(r[0]) - r.slice(1).reduce((s, h) => s + plAreaAn(h), 0)) / 1e4; if (ha > 0.02) est.push({tab: String((f.properties || {}).Tablon || '').trim(), ha, r}); }); });
  est.sort((a, b) => a.tab.localeCompare(b.tab, 'es', {numeric: true}) || b.ha - a.ha);
  const aPol = est.reduce((s, e) => s + e.ha, 0), a = area > 0 ? area : aPol, n100 = plN(a), meta = n100 * 100, P = {cod: l ? l.cod : '', area: a, base, n100, tope: plTope(a), kx, ky, est, pts: []};
  if (!est.length) return Object.assign(P, {n: n100, metros: n100 * base, corto: false});
  // Reparto proporcional al área (restos mayores); todo tablón de 0,5 ha o más lleva al menos una.
  const cu = est.map(e => e.ha / aPol * n100), as = cu.map(Math.floor); let falta = n100 - as.reduce((x, y) => x + y, 0);
  cu.map((x, i) => [x - as[i], i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).slice(0, falta).forEach(([, i]) => as[i]++);
  est.forEach((e, i) => { if (!as[i] && e.ha >= 0.5) as[i] = 1; });
  // Largo de la muestra en cada tablón: lo que cabe (de 10 en 10 m, mínimo 30), sin pasar del largo de «Datos».
  est.forEach((e, i) => { const q = plRect(e.r[0]); e.surco = q.largo; e.ang = q.ang;
    e.L = Math.min(base, q.largo >= 100 ? 100 : Math.max(30, Math.floor(q.largo * 0.9 / 10) * 10)); e.cuota = e.ha / aPol * meta;
    e.k = e.L >= 100 ? as[i] : Math.max(as[i] ? 1 : 0, Math.round(e.cuota / e.L)); });
  // Con muestras más cortas se agregan hasta evaluar al menos los mismos metros; el total no pasa de las casillas del formato.
  const cortos = () => est.filter(e => e.L < 100 && e.k), suma = () => est.reduce((s, e) => s + e.k * e.L, 0), total = () => est.reduce((s, e) => s + e.k, 0);
  for (let g = 0; g < 200 && cortos().length && suma() < meta && total() < PL_MAX; g++) cortos().sort((x, y) => (y.cuota - y.k * y.L) - (x.cuota - x.k * x.L))[0].k++;
  for (let g = 0; g < 200 && total() > PL_MAX; g++) est.slice().sort((x, y) => y.k - x.k)[0].k--;
  est.forEach((e, i) => { e.i0 = P.pts.length; plPuntos(e, e.k).forEach(q => P.pts.push({lat: Number((q[1] / ky).toFixed(6)), lng: Number((q[0] / kx).toFixed(6)), e: i, L: e.L})); });
  return Object.assign(P, {n: total(), metros: suma(), corto: est.some(e => e.k && e.L < base)});
}
/* El plan de una evaluación (se calcula una vez por lote, área y largo). */
function plDe(e) {
  if (!e || e.fmt !== 'despob' || !e.cab) return null;
  const area = calNum(e.cab.area), base = despLargo(null, e.cab), k = `${codKey(e.cod || '')}|${area || 0}|${base}`;
  if (!PL.memo[k]) { if (Object.keys(PL.memo).length > 12) PL.memo = {}; PL.memo[k] = plCalc(e.cod, area, base); }
  return PL.memo[k];
}
/* Lo que la evaluación guarda del plan: «1|muestras|metros|regla|cortos». Sin marca = regla anterior. */
const plTxt = P => `1|${P.n}|${P.metros}|${P.tope ? 't' : 'h'}|${P.corto ? 1 : 0}`;
function plResumen(e) {
  const s = String(((e || {}).cab || {}).plan || ''); if (!s) return null;
  const x = s.split('|'), n = Number(x[1]), m = Number(x[2]);
  if (n > 0 && m > 0) return {n, metros: m, tope: x[3] === 't', corto: x[4] === '1'};
  const P = plDe(e); return P ? {n: P.n, metros: P.metros, tope: P.tope, corto: P.corto} : null;
}
/* Muestras sugeridas de una evaluación: con plan, las del plan; sin él, 4 por hectárea con tope de 100. */
function plSug(e) { const p = plResumen(e); if (p) return p.n; const a = calNum(((e || {}).cab || {}).area); return a > 0 ? Math.min(PL_MAX, Math.ceil(a * 4)) : 4; }
/* Mantiene al día la marca del plan en el borrador (el ayudante de un equipo usa la del responsable). */
function plFijar(b) {
  if (!b || b.fmt !== 'despob' || !b.cab || !b.cab.plan || b.modo === 'seg' || (b.comp && typeof qcLider === 'function' && !qcLider(b))) return;
  const P = plDe(b), s = P ? plTxt(P) : ''; if (s && b.cab.plan !== s) { b.cab.plan = s; if (typeof calGuardarBorLuego === 'function') calGuardarBorLuego(); }
}

/* ── Avance: qué puntos ya tienen muestra (cada muestra con ubicación toma el punto libre más cercano) ── */
const plPos = r => r && r.med && r.med.ini && Number.isFinite(r.med.ini.lat) ? r.med.ini : r && Number.isFinite(r.lat) && Number.isFinite(r.lng) ? r : null;
function plAvance(b, P) {
  const rows = ((b.est || {}).mue || []).concat((b.comp && b.comp.ext) || []).filter(filaCon), hecho = new Set(); // en equipo, también las de los compañeros
  rows.forEach(r => { const p = plPos(r); if (!p) return; let bi = -1, bd = Infinity;
    P.pts.forEach((q, i) => { if (hecho.has(i)) return; const d = haversineM(p.lng, p.lat, q.lng, q.lat); if (d < bd) { bd = d; bi = i; } }); if (bi >= 0) hecho.add(bi); });
  const metros = rows.reduce((s, r) => s + despLargo(r, b.cab), 0), porEst = P.est.map(() => 0); hecho.forEach(i => porEst[P.pts[i].e]++);
  return {n: rows.length, metros, hecho, porEst};
}
/* Tablón del plan donde está un punto (null fuera de todos). */
const plEstEn = (P, lat, lng) => P.est.find(e => plEn(lng * P.kx, lat * P.ky, e)) || null;
/* Largo de la muestra aquí: en un tablón de surcos cortos, el suyo; si no, el de «Datos». */
function plLargoAqui(b) {
  const base = despLargo(null, (b || {}).cab), P = b && b.cab && b.cab.plan ? plDe(b) : null, f = typeof GPS !== 'undefined' ? GPS.fix : null;
  if (!P || !P.corto || !f) return base;
  const e = plEstEn(P, f.lat, f.lng); return e && e.k ? Math.min(base, e.L) : base;
}
/* El punto sin medir más cercano al teléfono. */
function plCerca(b, P, A) {
  const f = typeof GPS !== 'undefined' && GPS.fix && Date.now() - (GPS.fix.reloj || 0) < 60000 ? GPS.fix : null; if (!f) return null;
  let bi = -1, bd = Infinity; P.pts.forEach((q, i) => { if (A.hecho.has(i)) return; const d = haversineM(f.lng, f.lat, q.lng, q.lat); if (d < bd) { bd = d; bi = i; } });
  return bi < 0 ? null : {i: bi, d: bd};
}
const plTab = e => e.tab ? `Tablón ${e.tab}` : 'Tablón';
function plCercaTxt(b, P, A) {
  if (A.n >= P.n && A.metros >= P.metros) return 'Plan completo: ya tiene las muestras y los metros.';
  const c = plCerca(b, P, A); if (!c) return P.pts.length && A.hecho.size >= P.pts.length ? '' : 'Con el GPS activo le dice cuál es el punto más cercano.';
  const q = P.pts[c.i]; return `Punto más cercano sin medir: el ${c.i + 1} · ${plTab(P.est[q.e])} · a ${nf0.format(Math.round(c.d))} m${q.L < P.base ? ` · muestra de ${nf0.format(q.L)} m` : ''}`;
}

/* ── Tarjeta del plan en «Muestras» ── */
function plHtml(b) {
  if (!b || b.fmt !== 'despob' || !b.cab || !b.cab.plan || b.modo === 'seg') return '';
  const P = plDe(b); if (!P) return '';
  const A = plAvance(b, P), falta = Math.max(0, P.metros - A.metros), pct = Math.max(0, Math.min(100, P.metros ? A.metros / P.metros * 100 : 0)), cerca = plCercaTxt(b, P, A);
  const tabs = P.est.filter(e => e.k), mg = dpMargen({cab: b.cab, est: {mue: ((b.est || {}).mue || []).concat((b.comp && b.comp.ext) || [])}});
  return `<div class="mpl" data-plv="1">
    <div class="mpl-t"><b>${ico('pin')} Plan de muestreo</b><button type="button" class="enlace" data-plan="info">¿Cómo se calcula?</button></div>
    <div class="mpl-n"><b>${nf0.format(P.n)}</b><span>muestras · ${nf0.format(P.metros)} m<small>${P.tope ? 'tope estadístico (95 % de confianza, ± 2.5 puntos)' : '4 por hectárea (lote chico)'}${P.corto ? ' · surcos cortos: más muestras, más cortas' : ''}</small></span></div>
    <div class="mpl-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i style="width:${pct.toFixed(1)}%"></i></div>
    <p class="mpl-av">Lleva <b>${nf0.format(A.n)}</b> de ${nf0.format(P.n)} muestras · <b>${nf0.format(Math.round(A.metros))}</b> de ${nf0.format(P.metros)} m${A.n >= P.n && falta > 0 ? ` · faltan ${nf0.format(Math.round(falta))} m (surcos que terminaron antes)` : ''}</p>
    ${mg ? `<p class="mpl-av">Con lo medido: <b>${nf.format(Math.round(mg.pct * 10) / 10)} % ± ${nf.format(Math.round(mg.m * 10) / 10)}</b> puntos${P.tope ? ` · meta del plan ± ${nf.format(PL_E)}` : ''}</p>` : ''}
    ${cerca ? `<p class="mpl-cerca" data-pl="cerca">${esc(cerca)}</p>` : ''}
    ${P.pts.length ? `<button type="button" class="btn sec ancho" data-plan="mapa">${ico('pin')} Ver los puntos en el mapa</button>` : '<p class="pie">Este lote no tiene polígonos en el mapa: se muestra solo el número de muestras.</p>'}
    ${tabs.length > 1 || P.corto ? `<details class="mpl-det"><summary>Reparto por tablón (${tabs.length})</summary>${tabs.map(e => { const i = P.est.indexOf(e); return `<div class="mpl-f"><span>${esc(plTab(e))} · ${nf.format(Math.round(e.ha * 10) / 10)} ha${e.L < P.base ? ` · surco de unos ${nf0.format(Math.round(e.surco))} m` : ''}</span><b>${nf0.format(Math.min(A.porEst[i], e.k))} de ${nf0.format(e.k)}${e.L < P.base ? ` × ${nf0.format(e.L)} m` : ''}</b></div>`; }).join('')}</details>` : ''}
  </div>`;
}
function plInfo(b) {
  const P = plDe(b); if (!P) return;
  abrirHoja('Plan de muestreo', `<div class="mpl-info">
    <p><b>Cuántas muestras.</b> En lotes chicos, 4 muestras de 100 m por hectárea, como pide el instructivo. En lotes grandes el número ya no crece con el área: llega a un <b>tope estadístico de unas 30</b>, que alcanza para conocer la despoblación del lote con 95 % de confianza y un margen de ± 2.5 puntos.</p>
    <p><b>Dónde.</b> Las muestras se reparten entre los tablones según su área (todo tablón de media hectárea o más lleva al menos una) y, dentro de cada tablón, los puntos quedan repartidos parejo. El mismo lote da siempre los mismos puntos, en todos los teléfonos.</p>
    <p><b>Surcos cortos.</b> Si en un tablón no caben los 100 m, sus muestras son más cortas y son más, para evaluar al menos los mismos metros. El resultado se calcula igual: suma de vacíos ÷ suma de metros caminados.</p>
    <p class="pie">Este lote: ${nf.format(Math.round(P.area * 10) / 10)} ha · ${nf0.format(P.est.length)} tabl${P.est.length === 1 ? 'ón' : 'ones'} · ${nf0.format(P.n)} muestras · ${nf0.format(P.metros)} m. El punto es una guía: empiece la muestra en el surco más cercano.</p></div>`);
}

/* ── Los puntos en el mapa: numerados, en verde los que ya tienen muestra ── */
function plMapa(b) {
  const P = plDe(b), l = LOTES[codKey(b.cod || '')]; if (!P || !l || typeof map === 'undefined' || !map) return;
  const A = plAvance(b, P);
  mostrarTab('mapa'); if (typeof soltarSeguimiento === 'function') soltarSeguimiento(); if (typeof selCod !== 'undefined' && selCod && typeof cerrarCard === 'function') cerrarCard();
  resaltarLotes(`Plan de muestreo · lote ${l.cod}`, [l.cod], ico('pin'), () => mostrarTab('calidad'));
  const el = $('chipFinca'), sm = el && el.querySelector('small'); if (sm) sm.textContent = `${nf0.format(A.n)} de ${nf0.format(P.n)} muestras · toque aquí para volver a la evaluación`;
  P.pts.forEach((q, i) => {
    const h = A.hecho.has(i), m = L.marker([q.lat, q.lng], {icon: L.divIcon({className: 'mpl-pt' + (h ? ' hecho' : ''), html: `<b>${i + 1}</b>`, iconSize: [28, 28], iconAnchor: [14, 14]}), keyboard: false});
    m.bindPopup(`<b>Punto ${i + 1}</b> · ${esc(plTab(P.est[q.e]))}<br>Muestra de ${nf0.format(q.L)} m${h ? ' · ya medida' : ''}`, {closeButton: false, offset: [0, -8]});
    m.on('click', e => { if (e.originalEvent) e.originalEvent._lote = true; });
    if (typeof capaFinca !== 'undefined' && capaFinca) capaFinca.addLayer(m);
  });
  if (l.bbox) setTimeout(() => { map.invalidateSize(); const zs = map.options.zoomSnap; map.options.zoomSnap = 0.25; // encuadre fino: con pasos enteros el lote puede quedar a la mitad del tamaño
    try { map.fitBounds(boundsDe(l.bbox), Object.assign(margenes(150, 50, 22), {maxZoom: 18, animate: false})); } finally { map.options.zoomSnap = zs; } }, 90); // tras mostrar el mapa (su tamaño cambia al cambiar de pestaña)
}
/* Botones de la tarjeta. */
function plClic(t) {
  const b = calB; if (!b) return;
  if (t.dataset.plan === 'info') return plInfo(b);
  if (t.dataset.plan === 'mapa') return plMapa(b);
}
/* Con cada lectura del GPS (a lo sumo una vez por segundo): el punto más cercano, sin redibujar el formulario. */
function plTick() {
  const ahora = Date.now(); if (ahora - PL.tick < 1000) return; PL.tick = ahora;
  if (typeof calB === 'undefined' || !calB || typeof calVista === 'undefined' || calVista !== 'form' || document.body.dataset.tab !== 'calidad') return;
  const n = document.querySelector('#tabCalidad [data-pl="cerca"]'); if (!n) return;
  const P = plDe(calB); if (!P) return; const x = plCercaTxt(calB, P, plAvance(calB, P)); if (x && n.textContent !== x) n.textContent = x;
}

/* ── Mapa de despoblación por zonas y margen del resultado ──
   Cada muestra medida con GPS se parte en tramos de 20 m; cada tramo lleva los vacíos anotados en él (los que se anotaron
   mientras se caminaba traen su distancia desde el inicio). Entre muestras se estima por cercanía (inverso de la distancia²
   al tramo), dentro del lote y hasta un radio de 3 veces la separación típica entre muestras. Las zonas son cuatro niveles
   según el parámetro (máximo): hasta la mitad, hasta el máximo, hasta el doble y más del doble (5, 10 y 20 % con máximo 10). */
const DP_TRAMO = 20, DP_COL = [[39, 145, 80], [244, 208, 63], [230, 126, 34], [192, 57, 43]], DP_GRIS = [176, 184, 192], DPZ = {k: '', z: null};
const dpCortes = P => { const m = P && P.despMax != null && P.despMax > 0 ? P.despMax : 10; return [m / 2, m, m * 2]; };
const dpClase = (x, c) => x <= c[0] + 1e-9 ? 0 : x <= c[1] + 1e-9 ? 1 : x <= c[2] + 1e-9 ? 2 : 3;
const dpClaseTxt = (i, c) => [`hasta ${nf.format(c[0])} %`, `${nf.format(c[0])} a ${nf.format(c[1])} %`, `${nf.format(c[1])} a ${nf.format(c[2])} %`, `más de ${nf.format(c[2])} %`][i];
const dpRgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
/* Los tramos de una evaluación: [{n (muestra), lat, lng (centro), lin ([[lat,lng],[lat,lng]] o null), m (metros), vac (metros vacíos), val (%)}].
   Si el total de la muestra se corrigió a mano, los vacíos anotados se ajustan a ese total; sin vacíos anotados se reparte parejo. */
function dpTramos(e) {
  const c = (e || {}).cab || {}, out = [];
  (((e || {}).est || {}).mue || []).forEach((r, i) => {
    if (!r || !filaCon(r)) return; const v = fV(r, 'v'), L = despLargo(r, c); if (v === null || !(L > 0)) return;
    const lin = rgLin(r), lat = rgNum(r.lat), lng = rgNum(r.lng);
    if (!lin) { if (lat !== null && lng !== null) out.push({n: i + 1, j: 0, lat, lng, lin: null, m: L, vac: v, val: Math.min(100, v / L * 100)}); return; }
    const nT = Math.max(1, Math.round(L / DP_TRAMO)), paso = L / nT, sum = new Array(nT).fill(0);
    const vs = Array.isArray(r.vac) ? r.vac.filter(x => Array.isArray(x) && x[0] > 0) : [], tot = vs.reduce((s, x) => s + x[0], 0);
    if (tot > 0) vs.forEach(x => { const d = Number.isFinite(x[1]) ? x[1] - x[0] / 2 : 0; sum[Math.max(0, Math.min(nT - 1, Math.floor(d / paso)))] += x[0] * v / tot; }); // el vacío se anota al terminar de medirlo: su centro queda medio vacío atrás
    else sum.fill(v / nT);
    const p = t => [lin[0][0] + (lin[1][0] - lin[0][0]) * t, lin[0][1] + (lin[1][1] - lin[0][1]) * t];
    for (let j = 0; j < nT; j++) { const A = p(j / nT), B = p((j + 1) / nT); out.push({n: i + 1, j, lat: (A[0] + B[0]) / 2, lng: (A[1] + B[1]) / 2, lin: [A, B], m: paso, vac: sum[j], val: Math.min(100, sum[j] / paso * 100)}); }
  });
  return out;
}
/* Las zonas de una evaluación (se recuerda la última calculada). null: sin polígono del lote o con menos de 3 muestras con ubicación. */
function dpZonas(e) {
  if (!e || e.fmt !== 'despob' || typeof plDe !== 'function') return null;
  const c = e.cab || {}, k = `${e.id || ''}|${e.cod}|${c.area}|${c.largo}|${JSON.stringify(((e.est || {}).mue || []).map(r => r && [r.v && r.v.v, r.largo, r.lat, r.lng, r.vac || 0, r.med ? [r.med.ini, r.med.fin] : 0]))}`;
  if (DPZ.k !== k) { DPZ.k = k; try { DPZ.z = dpZonasCalc(e); } catch (_) { DPZ.z = null; } }
  return DPZ.z;
}
function dpZonasCalc(e) {
  const pl = plDe(e), tr = dpTramos(e); if (!pl || !pl.est.length) return null;
  const ns = [...new Set(tr.map(t => t.n))]; if (ns.length < 3) return null;
  const kx = pl.kx, ky = pl.ky, cor = dpCortes(fichaPar(e));
  const mid = ns.map(n => { const ts = tr.filter(t => t.n === n); return [ts.reduce((s, t) => s + t.lng, 0) / ts.length * kx, ts.reduce((s, t) => s + t.lat, 0) / ts.length * ky]; });
  const nn = mid.map(a => Math.min(...mid.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])).filter(d => d > 0.5))).filter(isFinite).sort((a, b) => a - b);
  const R = Math.max(30, 3 * (nn.length ? nn[nn.length >> 1] : 30)), R2 = R * R;
  const S = tr.map(t => t.lin ? [t.lin[0][1] * kx, t.lin[0][0] * ky, t.val, t.lin[1][1] * kx, t.lin[1][0] * ky] : [t.lng * kx, t.lat * ky, t.val]);
  const bb = pl.est.map(x => { const xs = x.r[0].map(p => p[0]), ys = x.r[0].map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const x0 = Math.min(...bb.map(b => b[0])), y0 = Math.min(...bb.map(b => b[1])), x1 = Math.max(...bb.map(b => b[2])), y1 = Math.max(...bb.map(b => b[3]));
  const aM2 = pl.est.reduce((s, x) => s + x.ha, 0) * 1e4, cel = Math.max(2.5, Math.sqrt(aM2 / 30000), Math.sqrt((x1 - x0) * (y1 - y0) / 1.5e6)); // unas 30 mil celdas en el lote; la malla nunca pasa de 1,5 millones
  const gw = Math.max(1, Math.ceil((x1 - x0) / cel)), gh = Math.max(1, Math.ceil((y1 - y0) / cel)), val = new Float32Array(gw * gh).fill(NaN);
  const cnt = [0, 0, 0, 0], T = pl.est.map(x => ({tab: x.tab, cel: 0, est: 0, sum: 0, vac: 0, m: 0, ns: new Set()})); let sin = 0, tot = 0;
  for (let j = 0; j < gh; j++) { const y = y0 + (j + .5) * cel;
    for (let i = 0; i < gw; i++) { const x = x0 + (i + .5) * cel; let ti = -1;
      for (let q = 0; q < bb.length; q++) { const b = bb[q]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && plEn(x, y, pl.est[q])) { ti = q; break; } }
      if (ti < 0) continue;
      let sw = 0, sv = 0, exacto = null, cerca = Infinity;
      for (let q = 0; q < S.length; q++) { const s = S[q], d2 = s.length === 3 ? (x - s[0]) * (x - s[0]) + (y - s[1]) * (y - s[1]) : rgSeg2(x, y, s[0], s[1], s[3], s[4]); if (d2 < cerca) cerca = d2; if (d2 < 1) { exacto = s[2]; break; } const w = 1 / d2; sw += w; sv += w * s[2]; }
      const v = exacto !== null ? exacto : cerca > R2 ? -1 : sv / sw; val[j * gw + i] = v; tot++; T[ti].cel++;
      if (v < 0) sin++; else { cnt[dpClase(v, cor)]++; T[ti].est++; T[ti].sum += v; } } }
  if (!tot) return null;
  tr.forEach(t => { const q = pl.est.findIndex(x => plEn(t.lng * kx, t.lat * ky, x)); if (q >= 0) { T[q].vac += t.vac; T[q].m += t.m; T[q].ns.add(t.n); } });
  const f = (pl.area > 0 ? pl.area : aM2 / 1e4) / tot; // hectáreas por celda: las zonas suman el área de «Datos»
  return {cor, R, kx, ky, nM: ns.length, tramos: tr.filter(t => t.lin).length, area: tot * f, sinHa: sin * f, cl: cnt.map(n => ({ha: n * f, pct: n / tot * 100})),
    tabs: T.map(x => ({tab: x.tab, ha: x.cel * f, n: x.ns.size, med: x.m > 0 ? x.vac / x.m * 100 : null, est: x.est ? x.sum / x.est : null})).filter(x => x.ha > 0),
    grid: {x0, y0, cel, gw, gh, val}};
}
/* La imagen de las zonas (una celda por píxel, el norte arriba) y sus límites, para ponerla sobre el mapa. */
function dpImagen(Z) {
  const G = Z.grid, cv = document.createElement('canvas'); cv.width = G.gw; cv.height = G.gh; const g = cv.getContext('2d'), img = g.createImageData(G.gw, G.gh);
  for (let j = 0; j < G.gh; j++) for (let i = 0; i < G.gw; i++) { const v = G.val[j * G.gw + i]; if (v !== v) continue; // fuera del lote: transparente
    const c = v < 0 ? DP_GRIS : DP_COL[dpClase(v, Z.cor)], o = ((G.gh - 1 - j) * G.gw + i) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = v < 0 ? 170 : 225; }
  g.putImageData(img, 0, 0);
  return {cv, bounds: [[G.y0 / Z.ky, G.x0 / Z.kx], [(G.y0 + G.gh * G.cel) / Z.ky, (G.x0 + G.gw * G.cel) / Z.kx]]};
}
/* Margen del resultado (± puntos, 95 % de confianza): estimador de razón (suma de vacíos ÷ suma de metros) con la variación
   real entre las muestras, t de Student y corrección por población finita (las muestras que caben en el lote). */
const DP_T = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
function dpMargen(e) {
  const c = (e || {}).cab || {}, rs = (((e || {}).est || {}).mue || []).filter(r => r && filaCon(r) && fV(r, 'v') !== null), n = rs.length; if (n < 3) return null;
  const xs = rs.map(r => fV(r, 'v')), ls = rs.map(r => despLargo(r, c)), sl = ls.reduce((a, b) => a + b, 0); if (!(sl > 0)) return null;
  const p = xs.reduce((a, b) => a + b, 0) / sl, lm = sl / n, s2 = xs.reduce((a, x, i) => a + (x - p * ls[i]) ** 2, 0) / (n - 1), area = calNum(c.area), N = area > 0 ? area * 1e4 / PL_SURCO / lm : 0;
  const se = Math.sqrt(s2 / n) / lm * Math.sqrt(N > n ? 1 - n / N : N ? 0 : 1), t = n - 1 <= 30 ? DP_T[n - 2] : 1.96 + 2.5 / (n - 1), m = t * se * 100;
  return {n, pct: p * 100, m, lo: Math.max(0, p * 100 - m), hi: Math.min(100, p * 100 + m)};
}
/* Bloque «Zonas de despoblación» de la hoja de la evaluación. */
function dpHtml(e) {
  const Z = dpZonas(e); if (!Z) return '';
  const ha = x => nf.format(Math.round(x * 10) / 10), tabs = Z.tabs.slice().sort((a, b) => (b.est === null ? -1 : b.est) - (a.est === null ? -1 : a.est));
  return `<h4>Zonas de despoblación <small>estimadas entre las muestras</small></h4>
    <div class="dz-barra">${Z.cl.map((x, i) => x.pct > 0 ? `<i style="width:${x.pct.toFixed(2)}%;background:${dpRgb(DP_COL[i])}"></i>` : '').join('')}${Z.sinHa > 0 ? `<i style="flex:1;background:${dpRgb(DP_GRIS)}"></i>` : ''}</div>
    <div class="dz-ley">${Z.cl.map((x, i) => `<div><i style="background:${dpRgb(DP_COL[i])}"></i><span>${esc(dpClaseTxt(i, Z.cor))}</span><b>${ha(x.ha)} ha</b><small>${nf0.format(Math.round(x.pct))} %</small></div>`).join('')}${Z.sinHa > 0.05 ? `<div><i style="background:${dpRgb(DP_GRIS)}"></i><span>sin estimar (lejos de las muestras)</span><b>${ha(Z.sinHa)} ha</b><small>${nf0.format(Math.round(Z.sinHa / Z.area * 100))} %</small></div>` : ''}</div>
    ${Z.tabs.length > 1 ? `<details class="aforo-det cal-det"><summary>${ico('chart')} Por tablón <small>${Z.tabs.length} tablones · del más al menos despoblado</small></summary><div class="dz-tabs">${tabs.map(x => `<div><span>${esc(plTab(x))} · ${ha(x.ha)} ha<small>${x.n ? `${x.n} muestra${x.n === 1 ? '' : 's'}${x.med !== null ? ` · medido ${nf.format(Math.round(x.med * 10) / 10)} %` : ''}` : 'sin muestras: estimado por las vecinas'}</small></span>${x.est === null ? '<b class="dz-c">—</b>' : `<b class="dz-c" style="background:${dpRgb(DP_COL[dpClase(x.est, Z.cor)])};color:${dpClase(x.est, Z.cor) === 1 ? '#1f2933' : '#fff'}">${nf.format(Math.round(x.est * 10) / 10)} %</b>`}</div>`).join('')}</div></details>` : ''}
    <p class="pie">${Z.tramos ? `Las muestras medidas con GPS se parten en tramos de ${DP_TRAMO} m con los vacíos anotados en cada uno. ` : ''}Entre muestras se estima por cercanía${Z.sinHa > 0.05 ? `; a más de ${nf0.format(Math.round(Z.R))} m de una muestra no se estima` : ''}. El resultado oficial es el del lote (suma de vacíos ÷ metros evaluados).</p>`;
}
