/* ── Informe técnico en PDF, mapa de estaciones con interpolación y KML/KMZ ──
   Todo se genera en el teléfono, sin internet: el PDF se escribe directamente (fuentes Helvetica del propio PDF, mapas como
   imagen JPEG), el mapa se dibuja en un canvas con el polígono del lote y el KMZ es un ZIP con el KML adentro.
   El mapa interpola cada variable entre las estaciones con inverso de la distancia ponderada (IDW, potencia 2), recortado al
   polígono del lote: muestra la tendencia entre estaciones, no una medición. */

/* Un botón que genera un archivo: queda en «Generando…» mientras tanto y un error se avisa en vez de perderse. */
async function calConEspera(btn, f) {
  if (btn && btn.disabled) return; const html = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Generando…'; }
  await new Promise(r => setTimeout(r, 30)); // que se vea el «Generando…» antes del trabajo pesado
  try { return await f(); } catch (err) { console.error(err); toast('No se pudo generar el archivo: ' + (err && err.message || err), {tipo: 'mal'}); return null; }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
}

/* ── Variables por estación (lo que se dibuja en el mapa) ──
   Cada una: {k, t, u, filas: [{n, lat, lng, acc, val}], min, max} con min/max = parámetro (vacíos: informativa). */
const rgNum = x => { const n = typeof x === 'number' ? x : parseFloat(x); return isFinite(n) ? n : null; };
/* Muestra medida con GPS: su línea, del inicio al final del surco ([[lat, lng], [lat, lng]]); sin ella, null. */
function rgLin(r) {
  const m = r && r.med, a = m && m.ini, b = m && m.fin; if (!a || !b) return null;
  const xs = [a.lat, a.lng, b.lat, b.lng].map(rgNum); return xs.every(x => x !== null) ? [[xs[0], xs[1]], [xs[2], xs[3]]] : null;
}
/* Distancia² del punto (x, y) al segmento (a, b)–(c, d), en píxeles. */
function rgSeg2(x, y, a, b, c, d) { const dx = c - a, dy = d - b, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / L)) : 0, px = a + t * dx - x, py = b + t * dy - y; return px * px + py * py; }
function calMapaVars(e) {
  const out = [], P = e.fmt ? fichaPar(e) : null, c = e.cab || {};
  const de = (k, t, u, sec, f, min, max, extra) => {
    const filas = (sec === 'pts' ? e.puntos || [] : est(sec)).map((r, i) => r && (sec === 'pts' || filaCon(r)) ? {n: i + 1, lat: rgNum(r.lat), lng: rgNum(r.lng), acc: rgNum(r.acc), lin: rgLin(r), val: (() => { const v = f(r, i); return typeof v === 'number' && isFinite(v) ? v : null; })()} : null)
      .filter(x => x && x.lat !== null && x.lng !== null && x.val !== null);
    if (filas.length) out.push(Object.assign({k, t, u, sec, filas, min: min == null ? null : min, max: max == null ? null : max}, extra || {}));
  };
  const est = k => (e.est || {})[k] || [], segEst = (k, s) => ((((e.seg || {})[k] || {}).est || {})[s || 'est']) || [];
  if (e.fmt === 'siembra' || e.fmt === 'resiembra') {
    const re = e.fmt === 'resiembra', largo = r => re ? fV(r, 'dist') : (calNum(c.largo) || 10);
    de('yv', 'Yemas viables por metro lineal', 'yemas/m', 'est', r => { const y = fV(r, 'yemas'), m = largo(r); return y !== null && m > 0 ? (y - Math.min(sDan(r), y)) / m : null; }, P.yemasMin, null);
    de('dan', 'Yemas dañadas', '%', 'est', r => { const y = fV(r, 'yemas'); return y > 0 ? Math.min(sDan(r), y) / y * 100 : null; }, null, P.danoMax);
    [['g30', 'Germinación a 30 días', P.germ30], ['g60', 'Germinación a 45–60 días', P.germ60]].forEach(([k, t, min]) => {
      if (!(e.seg || {})[k]) return; const gs = segEst(k);
      de(k, t, '%', 'est', (r, i) => { const y = fV(r, 'yemas'), g = gs[i] ? fV(gs[i], 'germ') : null; return y > 0 && g !== null && g <= y ? g / y * 100 : null; }, min, null); });
  } else if (e.fmt === 'herbicida') {
    de('mal', 'Malezas al aplicar', 'por m²', 'est', r => MALEZAS.some(([q]) => fV(r, q) !== null) ? fSum(MALEZAS.map(([q]) => fV(r, q) || 0)) : null, null, null, {menos: true});
    [['s10', 'a 10 días'], ['s30', 'a 30 días']].forEach(([k, nom]) => {
      if (!(e.seg || {})[k]) return; const gs = segEst(k);
      de(k, 'Efectividad del herbicida ' + nom, '%', 'est', (r, i) => { if (!herbConteo(gs[i])) return null; const a = fSum(MALEZAS.map(([q]) => fV(r, q) || 0)), b = fSum(MALEZAS.map(([q]) => fV(gs[i], q) || 0)); return a > 0 ? (a - b) / a * 100 : null; }, P.efecMin, null);
      if (gs.some(g => fV(g, 'canaD') !== null)) de(k + 'd', 'Caña dañada ' + nom, '%', 'est', (r, i) => { const a = fV(r, 'cana'), b = filaCon(gs[i]) ? fV(gs[i], 'canaD') || 0 : null; return a > 0 && b !== null && b <= a ? b / a * 100 : null; }, null, P.danoMax);
    });
  } else if (e.fmt === 'riego') {
    de('lam', 'Lámina aplicada', 'mm', 'mue', riegoLamina, P.lamMin, P.lamMax);
    de('ef', 'Agua que llega al lote', '%', 'mue', riegoEf, P.efMin, null);
  } else if (e.fmt === 'fert') {
    const plan = calNum(c.plan), tol = P.dosisTol, r0 = plan && tol != null ? [plan * (1 - tol / 100), plan * (1 + tol / 100)] : [null, null];
    de('dos', 'Dosis en estático', 'qq/ha', 'estat', r => { const m = fertMuestra(r, c); return m ? m.qq : null; }, r0[0], r0[1]);
    // Cada medición cuenta sola frente al parámetro: la muestra se muestra con su cincel más alejado (si uno no cumple, la muestra no cumple)
    const peor = (xs, min, max) => { xs = xs.filter(x => x !== null); if (!xs.length) return null;
      const sc = x => min != null && x < min ? min - x : max != null && x > max ? x - max : -Math.min(min == null ? Infinity : x - min, max == null ? Infinity : max - x);
      return xs.reduce((a, x) => sc(x) > sc(a) ? x : a); };
    const nota = {nota: 'cada muestra con su cincel más alejado del parámetro: si uno no cumple, la muestra no cumple'};
    de('prof', 'Profundidad del cincel', 'cm', 'prof', r => peor(['t1a', 't1b', 't2a', 't2b'].map(k => fV(r, k)), P.profMin, P.profMax), P.profMin, P.profMax, nota);
    de('dist', 'Distancia del cincel al surco', 'cm', 'prof', r => peor(['t1ad', 't1bd', 't2ad', 't2bd'].map(k => fV(r, k)), P.distMin, P.distMax), P.distMin, P.distMax, nota);
  } else if (e.fmt === 'despob') {
    de('desp', 'Despoblación', '%', 'mue', r => { const v = fV(r, 'v'); return v === null ? null : v / despLargo(r, c) * 100; }, null, P.despMax);
    // Mapa por zonas (calplan.js): cuatro niveles; las muestras medidas con GPS entran por tramos de 20 m con sus vacíos
    if (out.length && typeof dpTramos === 'function') { const v = out[out.length - 1], tr = dpTramos(e).filter(t => v.filas.some(f => f.n === t.n)); v.cortes = dpCortes(P); if (tr.length) v.fuentes = tr; }
  } else if (!e.fmt) {
    const s = calSub(e.labor, e.sub), vs = s ? s.vars.filter(v => !v.unaVez) : [];
    if (vs.length) de('cump', 'Cumplimiento del punto', '%', 'pts', p => { const xs = vs.map(v => calCumple(v, (p.v || {})[v.k])).filter(x => x !== null); return xs.length ? xs.filter(Boolean).length / xs.length * 100 : null; }, 90, null, {nota: 'variables del punto dentro de su meta (Bueno ≥ 90 %)'});
    vs.filter(v => v.tipo === 'num').forEach(v => de(v.k, v.t, v.uc || v.u, 'pts', p => calValor(v, (p.v || {})[v.k]), v.min === undefined ? null : v.min, v.max === undefined ? null : v.max));
  }
  return out;
}
/* Filas con ubicación de una evaluación (estaciones, muestras o puntos), para la tabla, el mapa sin variable y el KML. */
function calFilasGeo(e) {
  const F = e.fmt ? FICHAS[e.fmt] : null, out = [];
  if (F) F.secs.filter(s => s.tipo === 'est').forEach(s => ((e.est || {})[s.k] || []).forEach((r, i) => { if (r && filaCon(r) && rgNum(r.lat) !== null && rgNum(r.lng) !== null) out.push({sec: s, n: i + 1, r, lat: rgNum(r.lat), lng: rgNum(r.lng), acc: rgNum(r.acc)}); }));
  else (e.puntos || []).forEach((p, i) => { if (p && rgNum(p.lat) !== null && rgNum(p.lng) !== null) out.push({sec: {k: 'pts', uno: 'Punto', t: 'Puntos de muestreo'}, n: i + 1, r: p, lat: rgNum(p.lat), lng: rgNum(p.lng), acc: rgNum(p.acc)}); });
  // Con dos secciones (fertilización: estático y profundidad) el nombre dice de cuál es cada muestra
  const varias = new Set(out.map(g => g.sec.k)).size > 1;
  out.forEach(g => { g.nom = (varias ? (g.sec.c || g.sec.t) + ' · ' : '') + `${g.sec.uno || 'Estación'} ${g.n}`; });
  return out;
}
const rgFilaDe = (v, g) => v.sec === g.sec.k ? v.filas.find(x => x.n === g.n) || null : null;
/* ¿Cumple su parámetro? true / false / null (informativa). */
const rgCumple = (v, x) => v.min === null && v.max === null ? null : (v.min === null || x >= v.min - 1e-9) && (v.max === null || x <= v.max + 1e-9);
const rgMeta = v => fMeta(v.min, v.max, v.u) || 'informativo';
const rgVal = (v, x) => x === null || x === undefined ? '—' : `${nf.format(v.u === '%' ? Math.round(x * 10) / 10 : calRed(x))}${v.u ? ' ' + v.u : ''}`;

/* ── Colores ── */
const RG = {verde: [30, 132, 73], verdeC: [169, 223, 191], naranja: [243, 156, 18], rojo: [192, 57, 43], azul: [0, 47, 95], azulC: [214, 234, 248], gris: [91, 103, 115], texto: [31, 41, 51], linea: [213, 221, 228], suave: [242, 246, 249], bien: [10, 107, 49], bienF: [223, 245, 230], medio: [138, 83, 0], medioF: [255, 239, 199], mal: [163, 20, 15], malF: [255, 225, 222], blanco: [255, 255, 255], lote: [11, 96, 49]};
const rgMez = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * Math.max(0, Math.min(1, t))));
const rgRgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const rgResCol = r => r === 'Bueno' || r === 'Cumple' ? [RG.bien, RG.bienF] : r === 'Regular' || r === 'Parcial' ? [RG.medio, RG.medioF] : r === 'Malo' || r === 'No cumple' ? [RG.mal, RG.malF] : [RG.gris, RG.suave];
/* Escala de una variable: con parámetro, verde donde cumple (más oscuro cuanto más holgado) y de naranja a rojo donde no
   (más rojo cuanto más lejos); sin parámetro, de celeste a azul. «span»: cuánto es «lejos» (20 % del parámetro o un cuarto del rango). */
function rgEscala(v) {
  const xs = v.filas.map(f => f.val), lo = Math.min(...xs), hi = Math.max(...xs), ref = Math.max(Math.abs(v.min === null ? 0 : v.min), Math.abs(v.max === null ? 0 : v.max));
  const span = Math.max(ref * 0.2, (hi - lo) / 4, 1e-6);
  if (v.min === null && v.max === null) return {info: true, lo, hi, col: x => rgMez(RG.azulC, RG.azul, hi > lo ? (x - lo) / (hi - lo) : .5)};
  const s = x => { // > 0 cumple (holgura), < 0 no cumple (distancia)
    if (v.min !== null && x < v.min) return -(v.min - x) / span; if (v.max !== null && x > v.max) return -(x - v.max) / span;
    const m = Math.min(v.min === null ? Infinity : x - v.min, v.max === null ? Infinity : v.max - x); return Math.min(1, m / span) || 0;
  };
  return {span, lo, hi, s, col: x => { const k = s(x); return k >= 0 ? rgMez(RG.verdeC, RG.verde, k) : rgMez(RG.naranja, RG.rojo, -k); }};
}

/* Rango de valores y las estaciones más alejadas del parámetro (las zonas más afectadas del lote), para el texto del mapa. */
function rgPeores(v, F) {
  const sec = F ? F.secs.find(s => s.k === v.sec) || {} : {}, uno = String(F ? sec.uno || 'Estación' : 'Punto').toLowerCase(), varios = uno === 'muestra' ? 'las muestras' : uno === 'punto' ? 'los puntos' : 'las estaciones';
  const xs = v.filas.map(f => f.val), rango = `Valores en ${varios}: de ${rgVal(v, Math.min(...xs))} a ${rgVal(v, Math.max(...xs))}. `;
  if (v.min === null && v.max === null) return rango;
  const esc0 = rgEscala(v), malas = v.filas.filter(f => rgCumple(v, f.val) === false).sort((a, b) => esc0.s(a.val) - esc0.s(b.val)).slice(0, 5);
  return rango + (malas.length ? `Más alejados del parámetro (zonas más afectadas): ${malas.map(f => `${uno} ${f.n} (${rgVal(v, f.val)})`).join(', ')}. ` : '');
}
/* ── Mapa: lote, interpolación IDW recortada al lote y estaciones numeradas ── */
function rgPoligonos(cod) {
  const l = LOTES[codKey(cod || '')]; if (!l || !l.feats || !l.feats.length) return [];
  return l.feats.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
}
/* Radio de influencia de la interpolación (m): 3 veces la distancia típica (mediana) entre una estación y la más cercana,
   y al menos 30 m. Más lejos de toda estación no se estima. */
function rgRadio(v) {
  const lat0 = v.filas[0].lat, mx = 111320 * Math.cos(lat0 * Math.PI / 180), my = 110574;
  // La vecina más cercana en otro lugar: dos estaciones con la misma lectura del GPS no achican el radio
  const nn = v.filas.map(a => Math.min(...v.filas.map(b => Math.hypot((a.lng - b.lng) * mx, (a.lat - b.lat) * my)).filter(d => d > 0.5))).filter(isFinite).sort((a, b) => a - b);
  return Math.max(30, 3 * (nn.length ? nn[Math.floor(nn.length / 2)] : 30));
}
/* Dibuja el mapa en un canvas (W×H píxeles). v: la variable (o null: solo las estaciones). Devuelve el canvas. */
function rgMapaCanvas(e, v, W = 1600, H = 1100) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const polys = rgPoligonos(e.cod), pts = v ? v.filas : calFilasGeo(e).map(f => ({n: f.n, lat: f.lat, lng: f.lng, lin: rgLin(f.r), val: null}));
  const todos = polys.flatMap(p => p[0]).map(c => [c[0], c[1]]).concat(pts.flatMap(p => (p.lin || [[p.lat, p.lng]]).map(([a, b]) => [b, a])));
  g.fillStyle = '#eef2f0'; g.fillRect(0, 0, W, H);
  if (!todos.length) return cv;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; todos.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  const lat0 = (y0 + y1) / 2, mx = 111320 * Math.cos(lat0 * Math.PI / 180), my = 110574; // metros por grado
  const wm = Math.max((x1 - x0) * mx, 40), hm = Math.max((y1 - y0) * my, 40), pad = 70, esc = Math.min((W - 2 * pad) / wm, (H - 2 * pad - 30) / hm); // píxeles por metro
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, X = lng => W / 2 + (lng - cx) * mx * esc, Y = lat => (H - 30) / 2 - (lat - cy) * my * esc;
  const camino = () => { g.beginPath(); polys.forEach(p => p.forEach(r => r.forEach(([a, b], i) => i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))))); };
  // El lote (o, sin polígono, un área alrededor de las estaciones)
  if (polys.length) { camino(); g.fillStyle = '#ffffff'; g.fill('evenodd'); }
  const idw = v && v.filas.length >= 3, esc0 = v ? rgEscala(v) : null;
  if (idw) {
    // Cada muestra pesa una vez: la de GPS con su distancia a la línea (el surco medido), la puntual con su distancia al punto
    const colDe = v.cortes ? x => DP_COL[dpClase(x, v.cortes)] : esc0.col; // despoblación: zonas en cuatro niveles
    const P = (v.fuentes || v.filas).map(f => f.lin ? [X(f.lin[0][1]), Y(f.lin[0][0]), f.val, X(f.lin[1][1]), Y(f.lin[1][0])] : [X(f.lng), Y(f.lat), f.val]), cel = 4, R = rgRadio(v) * esc, R2 = R * R; cv.radio = rgRadio(v);
    // La grilla se calcula en baja resolución y se amplía suavizada: los bordes de color no quedan en escalones
    const gw = Math.ceil(W / cel), gh = Math.ceil(H / cel), red = document.createElement('canvas'); red.width = gw; red.height = gh;
    const gr = red.getContext('2d'), img = gr.createImageData(gw, gh), gris = [223, 228, 232];
    g.save();
    if (polys.length) { camino(); g.clip('evenodd'); }
    else { const xs = P.map(p => p[0]), ys = P.map(p => p[1]), m = 60; g.beginPath(); g.rect(Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 2 * m); g.clip(); }
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const qx = (i + .5) * cel, qy = (j + .5) * cel; let sw = 0, sv = 0, exacto = null, cerca = Infinity;
      for (const [a, b, val, c, e2] of P) { const d2 = c === undefined ? (qx - a) * (qx - a) + (qy - b) * (qy - b) : rgSeg2(qx, qy, a, b, c, e2); if (d2 < cerca) cerca = d2; if (d2 < 1) { exacto = val; break; } const w = 1 / d2; sw += w; sv += w * val; }
      // Lejos de toda estación no se estima: queda en gris
      const c = exacto === null && cerca > R2 ? gris : colDe(exacto !== null ? exacto : sv / sw), o = (j * gw + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    gr.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(red, 0, 0, gw * cel, gh * cel);
    g.restore();
  }
  if (polys.length) { camino(); g.lineWidth = 5; g.strokeStyle = rgRgb(RG.lote); g.lineJoin = 'round'; g.stroke(); }
  // Estaciones: círculo con su número; el color dice si cumple (verde), no cumple (rojo) o informativa (azul)
  const ptCol = p => !v ? RG.azul : (() => { const k = rgCumple(v, p.val); return k === null ? RG.azul : k ? RG.verde : RG.rojo; })();
  // Las muestras medidas con GPS se dibujan como su línea (el surco medido), con el número en el medio
  g.lineCap = 'round'; pts.forEach(p => { if (!p.lin) return; const [[a, b], [c, d]] = p.lin;
    (v && v.cortes ? [[11, '#fff'], [5, rgRgb(ptCol(p))]] : [[18, '#fff'], [10, rgRgb(ptCol(p))]]).forEach(([w, s]) => { g.beginPath(); g.moveTo(X(b), Y(a)); g.lineTo(X(d), Y(c)); g.lineWidth = w; g.strokeStyle = s; g.stroke(); }); });
  pts.forEach(p => {
    const x = X(p.lng), y = Y(p.lat), c = ptCol(p);
    const zn = !!(v && v.cortes); // mapa por zonas: marcas más chicas, para que se vean los colores
    g.beginPath(); g.arc(x, y, zn ? 16 : 22, 0, 7); g.fillStyle = rgRgb(c); g.fill(); g.lineWidth = zn ? 3.5 : 5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${zn ? 17 : 22}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(p.n), x, y + 1);
  });
  // El valor de cada estación (p. ej. «18 %» de despoblación) debajo de su círculo, encima de todo para que ninguno lo tape
  if (v && !(v.cortes && pts.length > 12)) pts.forEach(p => { if (p.val === null) return;
    const x = X(p.lng), y = Y(p.lat), t = rgVal(v, p.val), mal = rgCumple(v, p.val) === false;
    g.font = 'bold 20px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineJoin = 'round';
    g.strokeText(t, x, y + 40); g.fillStyle = rgRgb(mal ? RG.mal : RG.texto); g.fillText(t, x, y + 40);
  });
  // Norte y escala
  g.save(); g.translate(W - 70, 80); g.fillStyle = '#1f2933'; g.beginPath(); g.moveTo(0, -38); g.lineTo(16, 10); g.lineTo(0, 0); g.lineTo(-16, 10); g.closePath(); g.fill();
  g.font = 'bold 26px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, 40); g.restore();
  const metros = (() => { const objetivo = (W * 0.22) / esc, p10 = Math.pow(10, Math.floor(Math.log10(objetivo))); return [1, 2, 5, 10].map(k => k * p10).filter(m => m <= objetivo).pop() || p10; })(), lx = metros * esc;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(28, H - 78, lx + 44, 56); g.fillStyle = '#1f2933'; g.fillRect(50, H - 44, lx, 8);
  g.fillStyle = '#fff'; g.fillRect(50 + lx / 2, H - 42, lx / 2 - 2, 4); g.fillStyle = '#1f2933'; g.font = '22px Arial, Helvetica, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(metros >= 1000 ? `${nf.format(metros / 1000)} km` : `${nf0.format(metros)} m`, 50, H - 52);
  return cv;
}
const rgJpeg = (cv, q = 0.88) => { const s = atob(cv.toDataURL('image/jpeg', q).split(',')[1]), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

/* ── Escritor de PDF (carta, Helvetica, texto WinAnsi, imágenes JPEG) ──
   Coordenadas en puntos desde arriba a la izquierda (se pasan a las del PDF al escribir). */
// Anchos de Helvetica y Helvetica-Bold (1/1000 del tamaño), caracteres 32 a 126.
const PDF_AN = [
  '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584',
  '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'].map(s => s.split(',').map(Number));
// WinAnsi fuera de Latin-1 y sus anchos [normal, negrita]
const PDF_WIN = {'€': [0x80, 556, 556], '‚': [0x82, 222, 278], '„': [0x84, 333, 500], '…': [0x85, 1000, 1000], '‘': [0x91, 222, 278], '’': [0x92, 222, 278], '“': [0x93, 333, 500], '”': [0x94, 333, 500], '•': [0x95, 350, 350], '–': [0x96, 556, 556], '—': [0x97, 1000, 1000], '™': [0x99, 1000, 1000]};
const PDF_L1 = {'¡': [333, 333], '¿': [611, 611], '«': [556, 556], '»': [556, 556], '·': [278, 278], '°': [400, 400], 'ª': [370, 370], 'º': [365, 365], '±': [584, 584], '²': [333, 333], '³': [333, 333], '×': [584, 584], '÷': [584, 584], '¼': [834, 834], '½': [834, 834], '¾': [834, 834], ' ': [278, 278], '§': [556, 556], '©': [737, 737], '®': [737, 737], 'µ': [556, 611], 'í': [278, 278], 'ì': [278, 278], 'î': [278, 278], 'ï': [278, 278], 'Í': [278, 278], 'Ì': [278, 278], 'Î': [278, 278], 'Ï': [278, 278]};
const PDF_SUST = {'→': '->', '←': '<-', '≥': '>=', '≤': '<=', '≈': '~', '⚠': '!', '✓': 'v', '✗': 'x', '−': '-', ' ': ' ', ' ': ' ', ' ': ' ', '△': '^', '⇄': '<>'};
const pdfLimpio = s => String(s === null || s === undefined ? '' : s).replace(/[→←≥≤≈⚠✓✗−   △⇄]/g, c => PDF_SUST[c]).replace(/[\r\t]/g, ' ');
function pdfAncho(txt, sz, b) {
  let w = 0; const t = pdfLimpio(txt), k = b ? 1 : 0;
  for (const ch of t) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) w += PDF_AN[k][c - 32];
    else if (PDF_WIN[ch]) w += PDF_WIN[ch][1 + k];
    else if (PDF_L1[ch]) w += PDF_L1[ch][k];
    else { const base = ch.normalize('NFD')[0], bc = base.charCodeAt(0); w += bc >= 32 && bc <= 126 ? PDF_AN[k][bc - 32] : 556; }
  }
  return w * sz / 1000;
}
const pdfCad = s => { let o = ''; for (const ch of pdfLimpio(s)) { const c = ch.charCodeAt(0); let b = c < 128 ? c : PDF_WIN[ch] ? PDF_WIN[ch][0] : c >= 160 && c <= 255 ? c : 63;
  o += b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 32 ? ' ' : String.fromCharCode(b); } return '(' + o + ')'; };
/* Parte un texto en líneas que caben en «w» puntos. */
function pdfLineas(txt, w, sz, b) {
  const corte = l => { let lo = 1, hi = l.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pdfAncho(l.slice(0, m), sz, b) <= w) lo = m; else hi = m - 1; } return lo; }; // lo más que cabe de una palabra larga
  const out = []; String(txt === null || txt === undefined ? '' : txt).split('\n').forEach(par => {
    let l = ''; par.split(/ +/).forEach(p => {
      const prueba = l ? l + ' ' + p : p; if (pdfAncho(prueba, sz, b) <= w || !l) { l = prueba; while (pdfAncho(l, sz, b) > w && l.length > 1) { const k = corte(l); out.push(l.slice(0, k)); l = l.slice(k); } }
      else { out.push(l); l = p; }
      while (pdfAncho(l, sz, b) > w && l.length > 1) { const k = corte(l); out.push(l.slice(0, k)); l = l.slice(k); } // una palabra más larga que el ancho
    }); out.push(l);
  });
  return out;
}
function pdfNuevo(titulo) {
  const W = 612, H = 792, M = 40, pags = [], imgs = []; let ops = null;
  const n3 = x => (Math.round(x * 100) / 100).toString(), col = c => c.map(x => n3(x / 255)).join(' ');
  const d = {W, H, M, y: M, ancho: W - 2 * M, titulo, pie: '',
    pagina() { ops = []; pags.push(ops); d.y = M; if (d.alAbrir) d.alAbrir(); return d; },
    texto(x, y, t, o = {}) { const sz = o.sz || 10, b = o.b, w = pdfAncho(t, sz, b), xx = o.al === 'd' ? x - w : o.al === 'c' ? x - w / 2 : x;
      ops.push(`BT /${b ? 'F2' : 'F1'} ${n3(sz)} Tf ${col(o.col || RG.texto)} rg ${n3(xx)} ${n3(H - y)} Td ${pdfCad(t)} Tj ET`); return w; },
    rect(x, y, w, h, o = {}) { ops.push(`${o.fill ? col(o.fill) + ' rg ' : ''}${o.stroke ? col(o.stroke) + ' RG ' + n3(o.lw || 0.6) + ' w ' : ''}${n3(x)} ${n3(H - y - h)} ${n3(w)} ${n3(h)} re ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'}`); },
    linea(x1, y1, x2, y2, o = {}) { ops.push(`${col(o.col || RG.linea)} RG ${n3(o.lw || 0.6)} w ${n3(x1)} ${n3(H - y1)} m ${n3(x2)} ${n3(H - y2)} l S`); },
    jpeg(u8, w, h) { imgs.push({u8, w, h}); return imgs.length; },
    imagen(id, x, y, w, h) { ops.push(`q ${n3(w)} 0 0 ${n3(h)} ${n3(x)} ${n3(H - y - h)} cm /Im${id} Do Q`); },
    // Flujo: si no cabe «h» en esta página, sigue en otra
    cabe(h) { if (d.y + h > H - M - 18) { d.pagina(); return false; } return true; },
    parrafo(t, o = {}) { const sz = o.sz || 10, lh = sz * 1.32, ls = pdfLineas(t, o.w || d.ancho, sz, o.b); ls.forEach(l => { d.cabe(lh); d.texto(o.x || M, d.y + sz, l, o); d.y += lh; }); d.y += o.tras === undefined ? 4 : o.tras; },
    bytes() {
      const enc = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }, partes = [], offs = [];
      let pos = 0; const put = u => { partes.push(u); pos += u.length; }, obj = (n, cuerpo) => { offs[n] = pos; put(enc(`${n} 0 obj\n`)); (Array.isArray(cuerpo) ? cuerpo : [cuerpo]).forEach(c => put(typeof c === 'string' ? enc(c) : c)); put(enc('\nendobj\n')); };
      // Pie de cada página: documento, número de página y cuándo se generó
      pags.forEach((p, i) => { const y = H - 22; p.push(`${col(RG.linea)} RG 0.6 w ${M} ${n3(H - y + 10)} m ${W - M} ${n3(H - y + 10)} l S`);
        p.push(`BT /F1 7.5 Tf ${col(RG.gris)} rg ${M} ${n3(H - y)} Td ${pdfCad(d.pie)} Tj ET`);
        const t = `Página ${i + 1} de ${pags.length}`; p.push(`BT /F1 7.5 Tf ${col(RG.gris)} rg ${n3(W - M - pdfAncho(t, 7.5))} ${n3(H - y)} Td ${pdfCad(t)} Tj ET`); });
      put(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
      const nImg = imgs.length, base = 5, pag0 = base + nImg; // 1 catálogo, 2 páginas, 3 y 4 fuentes, luego imágenes, páginas y contenidos
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, `<< /Type /Pages /Count ${pags.length} /Kids [${pags.map((_, i) => `${pag0 + 2 * i} 0 R`).join(' ')}] >>`);
      obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      imgs.forEach((m, i) => obj(base + i, [`<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.u8.length} >>\nstream\n`, m.u8, '\nendstream']));
      const xo = nImg ? `/XObject << ${imgs.map((_, i) => `/Im${i + 1} ${base + i} 0 R`).join(' ')} >> ` : '';
      pags.forEach((p, i) => { const c = enc(p.join('\n')), np = pag0 + 2 * i;
        obj(np, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xo}>> /Contents ${np + 1} 0 R >>`);
        obj(np + 1, [`<< /Length ${c.length} >>\nstream\n`, c, '\nendstream']); });
      const nInfo = pag0 + 2 * pags.length, f = new Date(), dd = x => String(x).padStart(2, '0');
      const u16 = t => '<FEFF' + Array.from(String(t), c => c.charCodeAt(0)).map(c => c > 0xffff ? '' : c.toString(16).padStart(4, '0')).join('') + '>';
      obj(nInfo, `<< /Title ${u16(titulo)} /Producer (CASUR Maps ${typeof APP_VERSION === 'string' ? APP_VERSION : ''}) /CreationDate (D:${f.getFullYear()}${dd(f.getMonth() + 1)}${dd(f.getDate())}${dd(f.getHours())}${dd(f.getMinutes())}${dd(f.getSeconds())}) >>`);
      const xref = pos, n = nInfo + 1; let x = `xref\n0 ${n}\n0000000000 65535 f \n`; for (let i = 1; i < n; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
      put(enc(x + `trailer\n<< /Size ${n} /Root 1 0 R /Info ${nInfo} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
      const out = new Uint8Array(pos); let o = 0; partes.forEach(u => { out.set(u, o); o += u.length; }); return out;
    }};
  return d;
}
/* ── Piezas del informe ── */
let _rgLogo;
async function rgLogo(d) { // el logo de CASUR como JPEG (sobre blanco)
  if (_rgLogo === undefined) {
    _rgLogo = null;
    try { const im = new Image(); im.src = './assets/logo_casur.png'; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0); _rgLogo = {u8: rgJpeg(cv, 0.92), w: cv.width, h: cv.height}; } catch (_) {}
  }
  return _rgLogo ? d.jpeg(_rgLogo.u8, _rgLogo.w, _rgLogo.h) : 0;
}
/* Título de un informe: nombra la labor analizada («Informe de despoblación», «Informe de riego por gravedad»). */
const rgTitulo = t => { t = String(t || '').trim(); return t ? `Informe de ${t.charAt(0).toLowerCase()}${t.slice(1)}` : 'Informe de control de calidad'; };
function rgCabeza(d, logo, titulo, sub, der) { // banda de encabezado de la primera página
  const M = d.M; let x = M;
  if (logo) { const h = 34, w = h * _rgLogo.w / _rgLogo.h; d.imagen(logo, M, d.y, w, h); x = M + w + 12; }
  // El título se achica si la labor es larga, para no montarse sobre el lote (a la derecha)
  const libre = d.W - M - x - (der ? Math.max(pdfAncho(der[0], 15, true), pdfAncho(der[1] || '', 9)) + 14 : 0); let sz = 15; while (sz > 9.5 && pdfAncho(titulo, sz, true) > libre) sz -= 0.5;
  d.texto(x, d.y + 15, titulo, {sz, b: 1, col: RG.azul}); d.texto(x, d.y + 30, sub, {sz: 9, col: RG.gris});
  if (der) { d.texto(d.W - M, d.y + 15, der[0], {sz: 15, b: 1, col: RG.azul, al: 'd'}); if (der[1]) d.texto(d.W - M, d.y + 30, der[1], {sz: 9, col: RG.gris, al: 'd'}); }
  d.y += 42; d.rect(M, d.y, d.ancho, 2.2, {fill: RG.lote}); d.y += 14;
}
function rgSeccion(d, t, nota, junto = 0) { d.cabe(80 + junto); // el título nunca queda solo al pie: viaja con lo que sigue
  d.y += 8; d.texto(d.M, d.y + 11, t, {sz: 12, b: 1, col: RG.azul}); if (nota) d.texto(d.W - d.M, d.y + 11, nota, {sz: 8, col: RG.gris, al: 'd'}); d.y += 16; d.linea(d.M, d.y, d.W - d.M, d.y, {col: RG.azul, lw: 1}); d.y += 7; }
/* Tabla: cols [{t, w (fracción), al}], filas [[celda]] con celda texto o {v, b, col, fill}. El encabezado se repite en cada página. */
function rgTabla(d, cols, filas, o = {}) {
  const M = d.M, tw = d.ancho, ws = cols.map(c => c.w * tw), sz = o.sz || 8.5, lh = sz * 1.25, padX = 4, padY = 3.5;
  const xs = ws.reduce((a, w, i) => (a.push(i ? a[i - 1] + ws[i - 1] : M), a), []);
  const cab = () => { const ls = cols.map((c, i) => pdfLineas(c.t, ws[i] - 2 * padX, sz, true)), h = Math.max(...ls.map(l => l.length)) * lh + 2 * padY;
    d.rect(M, d.y, tw, h, {fill: RG.azul}); ls.forEach((l, i) => l.forEach((t, k) => d.texto(cols[i].al === 'd' ? xs[i] + ws[i] - padX : cols[i].al === 'c' ? xs[i] + ws[i] / 2 : xs[i] + padX, d.y + padY + (k + 1) * lh - 2, t, {sz, b: 1, col: RG.blanco, al: cols[i].al}))); d.y += h; };
  d.cabe(40); cab();
  filas.forEach((f, j) => {
    const cs = f.map(c => c && typeof c === 'object' ? c : {v: c}), ls = cs.map((c, i) => pdfLineas(c.v === null || c.v === undefined ? '' : String(c.v), ws[i] - 2 * padX, sz, c.b)), nL = Math.max(1, ...ls.map(l => l.length)), fin = () => d.H - d.M - 18;
    // Sin filas viudas: si las 2-3 últimas no caben, pasan juntas a la página siguiente
    const resto = filas.length - j, alto = r => Math.max(1, ...r.map((c, i) => pdfLineas(String(c && typeof c === 'object' ? c.v ?? '' : c ?? ''), ws[i] - 2 * padX, sz, c && c.b).length)) * lh + 2 * padY;
    const viuda = j > 1 && resto <= 3 && resto > 1 && d.y + filas.slice(j).reduce((a, r) => a + alto(r), 0) > fin();
    if (viuda || d.y + nL * lh + 2 * padY > fin()) { d.pagina(); cab(); }
    // Una fila más alta que la página (un texto muy largo) sigue en la siguiente, con el encabezado repetido
    for (let k0 = 0; k0 < nL;) {
      let cab0 = Math.floor((fin() - d.y - 2 * padY) / lh); if (cab0 < 1) { d.pagina(); cab(); cab0 = Math.floor((fin() - d.y - 2 * padY) / lh); }
      const k1 = Math.min(nL, k0 + Math.max(1, cab0)), h = (k1 - k0) * lh + 2 * padY;
      if (j % 2) d.rect(M, d.y, tw, h, {fill: RG.suave});
      cs.forEach((c, i) => { if (c.fill) d.rect(xs[i] + 1, d.y + 1, ws[i] - 2, h - 2, {fill: c.fill}); ls[i].slice(k0, k1).forEach((t, k) => d.texto(cols[i].al === 'd' ? xs[i] + ws[i] - padX : cols[i].al === 'c' ? xs[i] + ws[i] / 2 : xs[i] + padX, d.y + padY + (k + 1) * lh - 2, t, {sz, b: c.b, col: c.col, al: cols[i].al})); });
      d.y += h; k0 = k1; if (k0 < nL) { d.pagina(); cab(); }
    }
    d.linea(M, d.y, M + tw, d.y);
  });
  d.y += 6;
}
function rgPares(d, pares) { // datos generales en dos columnas
  const M = d.M, cw = d.ancho / 2, xs = pares.filter(p => p[1] !== '' && p[1] !== null && p[1] !== undefined);
  for (let i = 0; i < xs.length; i += 2) {
    const fila = xs.slice(i, i + 2), ls = fila.map(p => pdfLineas(p[1], cw - 12, 9.5, true)), h = Math.max(...ls.map(l => l.length)) * 12 + 14;
    d.cabe(h); fila.forEach((p, k) => { const x = M + k * cw; d.texto(x, d.y + 8, p[0], {sz: 7.5, col: RG.gris}); ls[k].forEach((l, j) => d.texto(x, d.y + 19 + j * 12, l, {sz: 9.5, b: 1})); });
    d.y += h; d.linea(M, d.y - 3, M + d.ancho, d.y - 3);
  }
  d.y += 4;
}
/* ── Fotos: se vuelven a comprimir para el PDF (tamaño razonable) y llevan su pie con fecha, hora y ubicación ── */
async function rgFoto(id, max, q) {
  let r; try { r = await fotoGet(id); } catch (_) { return null; }
  if (!r || !r.data_url) return null;
  try {
    const im = new Image(); im.src = r.data_url; await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
    return {u8: rgJpeg(cv, q), w: cv.width, h: cv.height, r};
  } catch (_) { return null; }
}
const rgFotoDonde = r => r.fuera ? 'tomada fuera del lote (sin coordenadas)' : rgNum(r.lat) !== null && rgNum(r.lng) !== null
  ? `${(+r.lat).toFixed(6)}, ${(+r.lng).toFixed(6)}${rgNum(r.precision_m) !== null ? ` (± ${nf0.format(+r.precision_m)} m)` : ''}` : 'sin coordenadas';
/* Cuadrícula de fotos: [{f (de rgFoto), t (título), s (detalle)}], cols por fila, alto máximo de cada foto. */
function rgFotos(d, xs, cols, maxH) {
  const gap = 12, cw = (d.ancho - gap * (cols - 1)) / cols;
  for (let i = 0; i < xs.length; i += cols) {
    const fila = xs.slice(i, i + cols).map(x => { const k = Math.min(cw / x.f.w, maxH / x.f.h); return Object.assign({iw: x.f.w * k, ih: x.f.h * k, ls: pdfLineas(x.s || '', cw, 7.2)}, x); });
    const hImg = Math.max(...fila.map(x => x.ih)), hTxt = Math.max(...fila.map(x => 11 + x.ls.length * 9)), h = hImg + hTxt + 10;
    d.cabe(h);
    fila.forEach((x, k) => {
      const x0 = d.M + k * (cw + gap), id = d.jpeg(x.f.u8, x.f.w, x.f.h), ox = x0 + (cw - x.iw) / 2;
      d.rect(x0, d.y, cw, hImg, {fill: RG.suave}); d.imagen(id, ox, d.y + (hImg - x.ih) / 2, x.iw, x.ih); d.rect(ox, d.y + (hImg - x.ih) / 2, x.iw, x.ih, {stroke: RG.linea});
      d.texto(x0, d.y + hImg + 11, x.t, {sz: 8, b: 1, col: RG.azul}); x.ls.forEach((l, j) => d.texto(x0, d.y + hImg + 20 + j * 9, l, {sz: 7.2, col: RG.gris}));
    });
    d.y += h;
  }
}
function rgCifras(d, cs) { // recuadros de cifras: [{t, v, s (detalle), col, fill}]
  const M = d.M, gap = 6, w = (d.ancho - gap * (cs.length - 1)) / cs.length, h = 50; d.cabe(h + 6);
  cs.forEach((c, i) => { const x = M + i * (w + gap); d.rect(x, d.y, w, h, {fill: c.fill || RG.suave, stroke: RG.linea});
    d.texto(x + 7, d.y + 12, c.t, {sz: 6.8, b: 1, col: RG.gris}); d.texto(x + 7, d.y + 32, String(c.v), {sz: String(c.v).length > 9 ? 11 : 16, b: 1, col: c.col || RG.texto}); if (c.s) d.texto(x + 7, d.y + 44, c.s, {sz: 7, col: RG.gris}); });
  d.y += h + 8;
}
function rgLeyenda(d, v, x, y, w, Z) { // barra de colores con sus rótulos
  if (v.cortes) { // zonas de despoblación: los cuatro niveles, con sus hectáreas si se pudieron estimar
    const x0 = d.M, w0 = d.ancho, n = 4 + (Z && Z.sinHa > 0.05 ? 1 : 0), cw = w0 / n, ha = q => nf.format(Math.round(q * 10) / 10);
    for (let i = 0; i < n; i++) { const xi = x0 + i * cw; d.rect(xi, y, 12, 9, {fill: i < 4 ? DP_COL[i] : [223, 228, 232], stroke: RG.linea});
      d.texto(xi + 16, y + 7.5, i < 4 ? dpClaseTxt(i, v.cortes) : 'sin estimar', {sz: 7.5, b: 1});
      if (Z) d.texto(xi + 16, y + 17, i < 4 ? `${ha(Z.cl[i].ha)} ha · ${nf0.format(Math.round(Z.cl[i].pct))} % del lote` : `${ha(Z.sinHa)} ha · lejos de las muestras`, {sz: 7, col: RG.gris}); }
    return; }
  const esc0 = rgEscala(v), n = 60, bw = w / n, h = 9;
  if (esc0.info) { for (let i = 0; i < n; i++) d.rect(x + i * bw, y, bw + 0.3, h, {fill: esc0.col(esc0.lo + (esc0.hi - esc0.lo) * i / (n - 1))});
    d.texto(x, y + h + 9, rgVal(v, esc0.lo), {sz: 7.5}); d.texto(x + w, y + h + 9, rgVal(v, esc0.hi), {sz: 7.5, al: 'd'}); d.texto(x + w / 2, y + h + 9, v.menos ? 'menos  ->  más (informativo)' : 'informativo, sin parámetro', {sz: 7.5, col: RG.gris, al: 'c'}); return; }
  // De «no cumple, lejos» a «cumple, holgado»
  for (let i = 0; i < n; i++) { const k = -1 + 2 * i / (n - 1); d.rect(x + i * bw, y, bw + 0.3, h, {fill: k >= 0 ? rgMez(RG.verdeC, RG.verde, k) : rgMez(RG.naranja, RG.rojo, -k)}); }
  d.linea(x + w / 2, y - 3, x + w / 2, y + h + 3, {col: RG.texto, lw: 1.2});
  d.texto(x, y + h + 9, 'No cumple (más lejos)', {sz: 7.5, col: RG.mal}); d.texto(x + w, y + h + 9, 'Cumple (más holgado)', {sz: 7.5, col: RG.bien, al: 'd'});
  d.texto(x + w / 2, y + h + 9, `parámetro ${rgMeta(v)}`, {sz: 7.5, b: 1, al: 'c'});
}
const rgFechaHora = (t = Date.now()) => { const f = new Date(t), dd = x => String(x).padStart(2, '0'); return `${dd(f.getDate())}/${dd(f.getMonth() + 1)}/${f.getFullYear()} ${dd(f.getHours())}:${dd(f.getMinutes())}`; };
const rgPie = d => `CASUR · Control de calidad de labores agrícolas · generado el ${rgFechaHora()}${typeof S !== 'undefined' && S.tecnico ? ' por ' + S.tecnico : ''}`;
const rgArchivo = (e, ext) => `calidad_${String(calTipo(e)).replace(/[^\w-]/g, '')}_${String(e.cod).replace(/[^\w-]/g, '')}_${e.fecha}.${ext}`;

/* Enviar por WhatsApp: el informe PDF y el Excel de una evaluación (id) o del período filtrado (sin id). */
async function calEnviarWa(id) {
  const e = id ? calRepUna(id) : null; if (id && !e) return null;
  if (!id && !calRepEs().length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const pdf = e ? await pdfEvalCal(id, true) : await pdfCalidad(true); if (!pdf) return null;
  // El fiscal manda solo el PDF; el administrador, el PDF y el Excel
  const xl = !calAdminOk() ? null : e ? await excelEvalCal(id, true) : ((await excelCalidad(true)) || {}).libro;
  const base = e ? rgArchivo(e, '').slice(0, -1) : `calidad_agricola_${fechaLocalTxt(new Date())}`, es = e ? [e] : calRepEs();
  const fs = es.map(x => x.fecha).filter(Boolean).sort(), per = fs[0] === fs[fs.length - 1] ? fechaCorta(fs[0]) : `del ${fechaCorta(fs[0])} al ${fechaCorta(fs[fs.length - 1])}`;
  const texto = e ? `Informe de control de calidad · ${calNom(e)} · lote ${e.cod}${e.hac ? ' ' + e.hac : ''} · ${fechaCorta(e.fecha)}${e.res ? ' · ' + e.res + (typeof e.pct === 'number' ? ` (${nf0.format(e.pct)} %)` : '') : ''}`
    : `Informe de control de calidad agrícola · ${es.length} evaluaci${es.length === 1 ? 'ón' : 'ones'} · ${per}`;
  return compartirArchivos([{nombre: base + '.pdf', blob: new Blob([pdf], {type: 'application/pdf'})}].concat(xl ? [{nombre: base + '.xlsx', blob: xl}] : []), texto);
}

/* ── Informe técnico de una evaluación ── */
/* Informe de una evaluación: UNA sola hoja con los datos generales, los resultados y el mapa.
   Lo complementario (coordenadas, correcciones, fotos, método) queda en la app, el Excel y el KMZ del administrador. */
const RG_FIN = 792 - 40 - 18; // donde termina lo escrito en la hoja (antes del pie)
function rgCorto(t, w, sz, b, n = 1) { const ls = pdfLineas(t, w, sz, b); if (ls.length <= n) return ls; const x = ls.slice(0, n); let u = x[n - 1]; while (u && pdfAncho(u + '…', sz, b) > w) u = u.slice(0, -1); x[n - 1] = u.replace(/\s+$/, '') + '…'; return x; }
function rgDatos(d, xs, cols = 4) { // datos generales en una cuadrícula compacta (un renglón por dato)
  xs = xs.filter(p => p[1] !== '' && p[1] !== null && p[1] !== undefined); const cw = d.ancho / cols;
  for (let i = 0; i < xs.length; i += cols) { xs.slice(i, i + cols).forEach((p, k) => { const x = d.M + k * cw;
    d.texto(x, d.y + 8, p[0], {sz: 7, col: RG.gris}); d.texto(x, d.y + 19, rgCorto(String(p[1]), cw - 10, 9, true)[0], {sz: 9, b: 1}); });
    d.y += 25; d.linea(d.M, d.y - 2, d.M + d.ancho, d.y - 2); }
  d.y += 3;
}
async function pdfEvalCal(id, soloBytes) {
  const e = calRepUna(id); if (!e) return null;
  const F = e.fmt ? FICHAS[e.fmt] : null, R = F ? fichaRes(e) : calificar(e), l = LOTES[codKey(e.cod)] || {}, vars = calMapaVars(e), geo = calFilasGeo(e);
  const d = pdfNuevo(`Informe de calidad · ${calNom(e)} · lote ${e.cod} · ${fechaCorta(e.fecha)}`); d.pie = rgPie(d) + ` · ${calNom(e)} · lote ${e.cod}`; d.pagina();
  d.cabe = () => true; // una sola hoja: nada pasa a otra página (los tamaños se calculan para que quepa)
  const logo = await rgLogo(d);
  rgCabeza(d, logo, rgTitulo(calNom(e)), `Control de calidad${F ? ' · formato ' + F.cod : ''} · ${fechaCorta(e.fecha)}`, [`Lote ${e.cod}`, e.hac || '']);
  const [cc, cf] = rgResCol(R.res), nM = F ? Object.values(e.est || {}).reduce((a, r) => a + (r || []).filter(filaCon).length, 0) : (e.puntos || []).length;
  rgCifras(d, [{t: 'RESULTADO', v: (R.res || 'Sin calificar').toUpperCase(), col: cc, fill: cf}, {t: 'CUMPLIMIENTO', v: R.pct === null || R.pct === undefined ? '—' : `${nf0.format(R.pct)} %`, s: F ? 'de los parámetros cumplen' : 'de las mediciones en la meta', col: cc},
    {t: F ? 'PARÁMETROS' : 'MEDICIONES', v: R.tot ? `${R.ok} de ${R.tot}` : '—', s: 'cumplen'}, {t: F ? (F.secs.some(x => x.medir) ? 'MUESTRAS' : 'ESTACIONES') : 'PUNTOS', v: String(nM), s: geo.length ? `${geo.length} con ubicación GPS` : 'sin ubicación GPS'}]);
  rgSeccion(d, 'Datos generales');
  rgDatos(d, [['Lote', `${e.cod}${e.hac ? ' · ' + e.hac : ''}`], ['Zona', e.zona || l.zona || ''], ['Fecha', fechaCorta(e.fecha)], ['Variedad', l.variedad || ''],
    [F ? F.resp : 'Contratista, frente o cuadrilla', e.contratista || ''], [F ? 'Fiscal de calidad' : 'Evaluador', (e.evaluador || '') + (e.comp && typeof qcConTxt === 'function' ? qcConTxt(e) : '')], ['Área del lote', l.area ? `${nf.format(calRed(l.area))} ha` : ''], ['Resultados informados a', e.informado || '']]);
  // Resultados: los indicadores frente a su parámetro (máximo 10 renglones; si hay más, una línea los resume)
  let filas = F ? R.ind.filter(x => x.val !== null).map(x => { const st = indEstado(x), [c1, c2] = rgResCol(st); return {mal: st === 'No cumple', f: [{v: x.t}, {v: indVal(x), b: 1, col: st ? c1 : RG.texto}, x.meta || 'informativo', x.n > 1 && !x.txt ? `${x.ok} de ${x.n}` : '', {v: st || '—', b: 1, col: c1, fill: st ? c2 : null}]}; })
    : calPorVariable(e).filter(x => x.n).map(x => { const st = x.ok === x.n ? 'Cumple' : x.ok / x.n >= .75 ? 'Parcial' : 'No cumple', [c1, c2] = rgResCol(st); return {mal: st === 'No cumple', f: [x.v.t, {v: x.val, b: 1, col: c1}, metaTxt(x.v), `${x.ok} de ${x.n}`, {v: st, b: 1, col: c1, fill: c2}]}; });
  // Notas (abajo): fuera del lote y el próximo seguimiento primero; la observación se corta si es larga
  const sig = F ? fichaSegs(e).find(x => !x.hecho) : null;
  const notas = [e.fuera ? 'Hecha fuera del lote (prueba del administrador).' : '', sig ? `Próximo seguimiento: ${sig.s.t}, toca el ${fechaCorta(sig.toca)}.` : '', e.obs ? 'Observaciones: ' + e.obs : ''].filter(Boolean).join(' ');
  const v = vars[0] || null, bajo = geo.length ? (v ? 8 + 26 + 21 : 8) + 31 : 40, altoFirmas = 50, MAPA_MIN = geo.length ? 150 : 0, FILA = 8.5 * 1.25 + 7;
  let lsN = notas ? rgCorto(notas, d.ancho, 8.5, false, 3) : [];
  const altoNotas = () => lsN.length ? lsN.length * 11.2 + 6 : 0;
  // Cuántas filas de resultados caben dejando lugar al mapa (mínimo 150 pt), las notas y las firmas
  const libre = () => RG_FIN - d.y - 31 - 29 - 6 - 13 - bajo - MAPA_MIN - altoNotas() - altoFirmas;
  if (Math.floor(libre() / FILA) < Math.min(filas.length, 4) && lsN.length > 1) lsN = rgCorto(notas, d.ancho, 8.5, false, 1);
  const MAXF = Math.max(3, Math.min(10, Math.floor(libre() / FILA))), resto = filas.slice(MAXF); filas = filas.slice(0, MAXF);
  rgSeccion(d, 'Resultados de la evaluación', F ? 'cada resultado frente a su parámetro' : `${(e.puntos || []).length} puntos de muestreo`);
  const fs = filas.map(x => x.f.map((c, k) => k ? c : Object.assign({}, typeof c === 'object' ? c : {v: c}, {v: rgCorto(typeof c === 'object' ? c.v : c, d.ancho * .38 - 8, 8.5, false)[0]})));
  if (fs.length) rgTabla(d, [{t: F ? 'Indicador' : 'Variable', w: .38}, {t: 'Resultado', w: .15, al: 'd'}, {t: F ? 'Parámetro' : 'Meta', w: .17}, {t: F ? 'Mediciones dentro' : 'Cumplen', w: .14, al: 'c'}, {t: 'Estado', w: .16, al: 'c'}], fs);
  else d.parrafo('Sin resultados calculados.', {sz: 9, col: RG.gris});
  if (resto.length) { const m = resto.filter(x => x.mal).length; d.y -= 2; d.parrafo(`Y ${resto.length} indicador${resto.length === 1 ? '' : 'es'} más: ${m ? `${m} no cumple${m === 1 ? '' : 'n'}` : 'todos cumplen o son informativos'} (detalle en la app).`, {sz: 8, col: RG.gris}); }
  // El mapa ocupa lo que queda de la hoja, a todo el ancho
  const altoN = altoNotas();
  if (geo.length) {
    rgSeccion(d, v ? (v.cortes ? 'Mapa de despoblación por zonas' : `Mapa · ${v.t}`) : 'Mapa de las estaciones', v ? `${v.filas.length} ${F ? (F.secs.some(x => x.medir) ? 'muestras' : 'estaciones') : 'puntos'} con dato y ubicación` : `${geo.length} con ubicación`);
    const alto = Math.max(60, Math.min(d.ancho * 1100 / 1600, RG_FIN - d.y - (bajo - 31) - altoN - altoFirmas));
    const cv = rgMapaCanvas(e, v, 1600, Math.round(1600 * alto / d.ancho)), im = d.jpeg(rgJpeg(cv), cv.width, cv.height);
    d.imagen(im, d.M, d.y, d.ancho, alto); d.rect(d.M, d.y, d.ancho, alto, {stroke: RG.linea}); d.y += alto + 8;
    const Z = v && v.cortes && typeof dpZonas === 'function' ? dpZonas(e) : null;
    if (v) { rgLeyenda(d, v, d.M + 60, d.y, d.ancho - 120, Z); d.y += 26;
      const bien = v.filas.filter(f => rgCumple(v, f.val) === true).length, mal = v.filas.filter(f => rgCumple(v, f.val) === false).length;
      const r1 = q => nf.format(Math.round(q * 10) / 10);
      const txt = Z ? `Zonas estimadas entre las muestras${Z.tramos ? ` (tramos de ${DP_TRAMO} m con los vacíos anotados)` : ''}; ${bien} de ${v.filas.length} muestras cumplen (${rgMeta(v)}). `
          + (Z.tabs.length > 1 ? 'Por tablón, del más al menos despoblado: ' + Z.tabs.filter(q => q.est !== null).sort((a, b) => b.est - a.est).map(q => `${q.tab || '—'}: ${r1(q.est)} %`).join(' · ') + '.' : rgPeores(v, F))
        : (v.min === null && v.max === null ? 'Variable informativa (sin parámetro). ' : `${bien} de ${v.filas.length} cumplen el parámetro (${rgMeta(v)})${mal ? `; ${mal} no` : ''}. `) + rgPeores(v, F)
        + (v.filas.some(f => f.lin) ? 'Las líneas son las muestras medidas con GPS.' : '');
      rgCorto(txt, d.ancho, 8, false, 2).forEach(t => { d.texto(d.M, d.y + 8, t, {sz: 8, col: RG.gris}); d.y += 10.5; }); }
  } else { rgSeccion(d, 'Mapa'); d.parrafo('Las estaciones de esta evaluación no tienen ubicación GPS: no hay mapa.', {sz: 9, col: RG.gris}); }
  if (lsN.length) { d.y += 4; lsN.forEach(t => { d.texto(d.M, d.y + 9, t, {sz: 8.5}); d.y += 11.2; }); }
  // Firmas, al pie de la hoja
  const fy = Math.min(Math.max(d.y + 30, RG_FIN - 22), RG_FIN - 22), fw = (d.ancho - 60) / 2; // nunca sobre el pie de la hoja
  [[e.evaluador || '', F ? 'Fiscal de calidad' : 'Evaluador'], [e.contratista || '', F ? F.resp : 'Responsable de la labor']].forEach(([n, t], i) => { const x = d.M + i * (fw + 60);
    d.linea(x, fy, x + fw, fy, {col: RG.texto, lw: .8}); d.texto(x + fw / 2, fy + 11, n, {sz: 9, b: 1, al: 'c'}); d.texto(x + fw / 2, fy + 21, t, {sz: 7.5, col: RG.gris, al: 'c'}); });
  const bytes = d.bytes(); if (soloBytes) return bytes;
  descargarBlob(rgArchivo(e, 'pdf'), new Blob([bytes], {type: 'application/pdf'})); toast('Informe PDF generado: una hoja con los resultados y el mapa.', {tipo: 'bien'});
  return bytes;
}

/* ── Informe técnico del período filtrado ── */
async function pdfCalidad(soloBytes) {
  const es = calRepEs(); if (!es.length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const n = es.length, prom = calProm(es), res = calResDe(prom), cuenta = r => es.filter(e => e.res === r).length, fs = es.map(e => e.fecha).filter(Boolean).sort(), lotes = new Set(es.map(e => e.cod)).size;
  const per = fs[0] === fs[fs.length - 1] ? fechaCorta(fs[0]) : `del ${fechaCorta(fs[0])} al ${fechaCorta(fs[fs.length - 1])}`, tipo = calTipoDef(_calFuente ? _calFuente.labor : calFil.labor);
  const d = pdfNuevo(`Informe de calidad · ${per}`); d.pie = rgPie(d) + ` · ${per}`; d.pagina();
  d.cabe = () => true; // una sola hoja ejecutiva: las tablas se acortan para que quepa
  const logo = await rgLogo(d);
  rgCabeza(d, logo, rgTitulo(tipo ? tipo.t : ''), `${tipo ? 'Control de calidad' : 'Labores agrícolas'} · ${per}${_calFuente && _calFuente.linea ? ' · tablero en línea' : ''}`, [`${n} evaluaci${n === 1 ? 'ón' : 'ones'}`, `${lotes} lote${lotes === 1 ? '' : 's'}`]);
  const [cc, cf] = rgResCol(res), porHacer = calSegsPorHacerDe(es);
  rgCifras(d, [{t: 'CUMPLIMIENTO', v: prom === null ? '—' : `${nf0.format(prom)} %`, s: res || 'sin calificar', col: cc, fill: cf}, {t: 'BUENAS', v: cuenta('Bueno'), s: '≥ 90 %', col: RG.bien}, {t: 'REGULARES', v: cuenta('Regular'), s: '75–89 %', col: RG.medio},
    {t: 'MALAS', v: cuenta('Malo'), s: '< 75 %', col: RG.mal}, {t: 'SEGUIMIENTOS', v: porHacer.filter(p => p.x.estado !== 'espera').length, s: 'ya tocan'}]);
  // Conclusión en palabras
  const gL = calGrupos(es, calClaveLabor, calNom), peor = gL.filter(g => g.pct !== null).sort((a, b) => a.pct - b.pct)[0], malos = es.filter(e => e.res === 'Malo');
  d.parrafo(`En el período se evaluaron ${n} labor${n === 1 ? '' : 'es'} en ${lotes} lote${lotes === 1 ? '' : 's'}${prom !== null ? `, con un cumplimiento promedio de ${nf0.format(prom)} % (${res})` : ''}. `
    + (malos.length ? `${malos.length} evaluaci${malos.length === 1 ? 'ón quedó' : 'ones quedaron'} en Malo. ` : 'Ninguna evaluación quedó en Malo. ')
    + (peor && gL.length > 1 ? `La labor con menor cumplimiento fue ${peor.nom} (${nf0.format(peor.pct)} %).` : ''), {sz: 9.5});
  // Tablas de un renglón por fila, con tope de filas según el espacio; lo que no cabe se resume en una línea
  const FILA = 8.5 * 1.25 + 7, tabla = (t, nota, cols, filas, tope, resto) => { if (!filas.length) return;
    const caben = Math.min(tope, Math.floor((RG_FIN - 40 - d.y - 31 - 16 - 8) / FILA)), xs = filas.slice(0, caben); if (caben < 1) return; // sin espacio, la tabla no va
    rgSeccion(d, t, nota);
    rgTabla(d, cols, xs.map(f => f.map((c, i) => { const o = c && typeof c === 'object' ? c : {v: c}; return Object.assign({}, o, {v: rgCorto(String(o.v ?? ''), cols[i].w * d.ancho - 8, 8.5, o.b)[0]}); })));
    if (filas.length > caben) { d.y -= 2; d.parrafo(resto(filas.length - caben), {sz: 8, col: RG.gris}); } };
  const filaG = g => { const r = calResDe(g.pct), [c1, c2] = rgResCol(r); return [{v: g.nom, b: 1}, g.n, g.lotes, {v: g.pct === null ? '—' : `${nf0.format(g.pct)} %`, b: 1, col: c1, fill: g.pct === null ? null : c2}, g.buenos || '', g.regulares || '', {v: g.malos || '', b: !!g.malos, col: RG.mal}]; };
  const colsG = rot => [{t: rot, w: .32}, {t: 'Evaluaciones', w: .12, al: 'c'}, {t: 'Lotes', w: .09, al: 'c'}, {t: 'Cumplimiento', w: .14, al: 'd'}, {t: 'Buenas', w: .11, al: 'c'}, {t: 'Regulares', w: .11, al: 'c'}, {t: 'Malas', w: .11, al: 'c'}];
  tabla('Resumen por labor', '', colsG('Labor'), gL.map(filaG), 8, k => `Y ${k} labor${k === 1 ? '' : 'es'} más.`);
  const aten = es.filter(e => e.res === 'Malo' || e.res === 'Regular').sort((a, b) => (a.pct || 0) - (b.pct || 0));
  tabla('Lotes que requieren atención', 'regulares y malas, de menor a mayor cumplimiento', [{t: 'Lote y finca', w: .2}, {t: 'Fecha', w: .1}, {t: 'Labor', w: .18}, {t: 'Cumpl.', w: .1, al: 'c'}, {t: 'Principal desviación', w: .42}],
    aten.map(e => { const [c1, c2] = rgResCol(e.res); return [{v: `${e.cod} · ${e.hac || ''}`, b: 1}, fechaCortaDM(e.fecha), calNom(e), {v: typeof e.pct === 'number' ? `${nf0.format(e.pct)} %` : '—', b: 1, col: c1, fill: c2}, calDesvio(e)]; }), 12, k => `Y ${k} evaluaci${k === 1 ? 'ón' : 'ones'} más en Regular o Malo.`);
  if (!aten.length) { rgSeccion(d, 'Lotes que requieren atención'); d.parrafo('Ninguna evaluación del período quedó en Regular ni en Malo.', {sz: 9, col: RG.bien}); }
  const gR = calGrupos(es, calResp).sort((a, b) => (a.pct === null) - (b.pct === null) || a.pct - b.pct);
  tabla('Por responsable de la labor', 'de menor a mayor cumplimiento', colsG('Responsable'), gR.map(filaG), 6, k => `Y ${k} responsable${k === 1 ? '' : 's'} más.`);
  tabla('Por finca', 'de menor a mayor cumplimiento', colsG('Finca'), calGrupos(es, e => e.hac || 'Sin finca').sort((a, b) => (a.pct === null) - (b.pct === null) || a.pct - b.pct).map(filaG), 6, k => `Y ${k} finca${k === 1 ? '' : 's'} más.`);
  d.texto(d.M, RG_FIN - 4, rgCorto('Calificación: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %. El detalle y el mapa de cada evaluación están en su propio informe PDF.', d.ancho, 7.5, false)[0], {sz: 7.5, col: RG.gris});
  const bytes = d.bytes(); if (soloBytes) return bytes;
  descargarBlob(`calidad_agricola_${fechaLocalTxt(new Date())}.pdf`, new Blob([bytes], {type: 'application/pdf'})); toast('Informe PDF del período generado: una hoja.', {tipo: 'bien'});
  return bytes;
}

/* ── KML / KMZ (Google Earth) ── */
const kmlEsc = s => String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kmlCol = c => 'ff' + [c[2], c[1], c[0]].map(x => x.toString(16).padStart(2, '0')).join(''); // aabbggrr
/* Los datos anotados de una fila, con su nombre: [[nombre, valor]] */
function calFilaDatos(e, g) {
  if (g.sec.k === 'pts') { const s = calSub(e.labor, e.sub); return (s ? s.vars.filter(v => !v.unaVez) : []).map(v => [v.t + (v.u ? ` (${v.u})` : ''), (g.r.v || {})[v.k]]).filter(x => calHay(x[1])); }
  return (g.sec.grupos || []).flatMap(gr => gr.campos.map(c => [`${gr.pre ? gr.pre + ' · ' : ''}${fTit(c, e)}${fU(c, e.cab) ? ` (${fU(c, e.cab)})` : ''}`, (g.r.v || {})[c.k]])).filter(x => calHay(x[1]));
}
function kmlEval(e) {
  const vars = calMapaVars(e), geo = calFilasGeo(e), v0 = vars[0], polys = rgPoligonos(e.cod), F = e.fmt ? FICHAS[e.fmt] : null, nom = `${calNom(e)} · lote ${e.cod} · ${fechaCorta(e.fecha)}`;
  const anillo = r => `<LinearRing><coordinates>${r.map(c => `${c[0]},${c[1]},0`).join(' ')}</coordinates></LinearRing>`;
  const lote = polys.length ? `<Placemark><name>Lote ${kmlEsc(e.cod)}</name><styleUrl>#lote</styleUrl><MultiGeometry>${polys.map(p => `<Polygon><outerBoundaryIs>${anillo(p[0])}</outerBoundaryIs>${p.slice(1).map(r => `<innerBoundaryIs>${anillo(r)}</innerBoundaryIs>`).join('')}</Polygon>`).join('')}</MultiGeometry></Placemark>` : '';
  const marcas = geo.map(g => {
    const calc = vars.map(v => { const f = rgFilaDe(v, g); return f ? [v.t + ` (${v.u})`, rgVal(v, f.val).replace(' ' + v.u, ''), rgCumple(v, f.val)] : null; }).filter(Boolean);
    const datos = calFilaDatos(e, g), k = v0 ? (() => { const f = rgFilaDe(v0, g); return f ? rgCumple(v0, f.val) : undefined; })() : undefined;
    const est = k === true ? 'cumple' : k === false ? 'nocumple' : 'info';
    const filas = [['Evaluación', nom], ['Resultado de la evaluación', e.res ? `${e.res} (${nf0.format(e.pct)} %)` : 'Sin calificar'], [F ? F.resp : 'Responsable', e.contratista || ''], [F ? 'Fiscal de calidad' : 'Evaluador', e.evaluador || '']]
      .concat(calc.map(c => [c[0], c[1] + (c[2] === true ? ' · cumple' : c[2] === false ? ' · no cumple' : '')]), datos, e.fmt === 'despob' ? [['Largo de la muestra', `${nf.format(despLargo(g.r, e.cab))} m${g.r.med ? ` · medida con GPS (${nf.format(g.r.med.d)} m en línea recta)` : ''}`]] : [], [['Latitud', g.lat.toFixed(6)], ['Longitud', g.lng.toFixed(6)], ['Precisión GPS', g.acc !== null ? `± ${nf0.format(g.acc)} m` : '—'], ['Hora de toma', g.r.t ? rgFechaHora(g.r.t) : '—']]);
    return `<Placemark><name>${kmlEsc(g.nom)}</name>`
      + `<description><![CDATA[<table>${filas.map(([a, b]) => `<tr><td><b>${kmlEsc(a)}</b></td><td>${kmlEsc(b)}</td></tr>`).join('')}</table>]]></description><styleUrl>#${est}</styleUrl>`
      + `<ExtendedData>${filas.map(([a, b]) => `<Data name="${kmlEsc(a)}"><value>${kmlEsc(b)}</value></Data>`).join('')}</ExtendedData>`
      + (rgLin(g.r) ? `<MultiGeometry><Point><coordinates>${g.lng},${g.lat},0</coordinates></Point><LineString><tessellate>1</tessellate><coordinates>${g.r.med.ini.lng},${g.r.med.ini.lat},0 ${g.r.med.fin.lng},${g.r.med.fin.lat},0</coordinates></LineString></MultiGeometry></Placemark>`
        : `<Point><coordinates>${g.lng},${g.lat},0</coordinates></Point></Placemark>`);
  }).join('');
  // Despoblación: los tramos de 20 m de las muestras medidas con GPS, con el color de su nivel
  const trs = e.fmt === 'despob' && v0 && v0.fuentes ? v0.fuentes.filter(t => t.lin) : [];
  const tramos = trs.length ? `<Folder><name>Tramos de ${DP_TRAMO} m</name><description>${kmlEsc('Color por nivel de despoblación: ' + [0, 1, 2, 3].map(i => dpClaseTxt(i, v0.cortes)).join(' · '))}</description>${trs.map(t => `<Placemark><name>${kmlEsc(`Muestra ${t.n} · tramo ${t.j + 1}: ${nf.format(Math.round(t.val * 10) / 10)} %`)}</name><styleUrl>#dz${dpClase(t.val, v0.cortes)}</styleUrl><LineString><tessellate>1</tessellate><coordinates>${t.lin[0][1]},${t.lin[0][0]},0 ${t.lin[1][1]},${t.lin[1][0]},0</coordinates></LineString></Placemark>`).join('')}</Folder>` : '';
  return `<Folder><name>${kmlEsc(nom)}</name><description>${kmlEsc(`${e.hac || ''} · ${e.res ? e.res + ' ' + nf0.format(e.pct) + ' %' : 'Sin calificar'}${v0 ? ` · color de las estaciones: ${v0.t} (parámetro ${rgMeta(v0)})` : ''}`)}</description>${lote}${marcas}${tramos}</Folder>`;
}
function kmlDoc(nombre, cuerpo) {
  const est = (id, c) => `<Style id="${id}"><IconStyle><color>${kmlCol(c)}</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle><LineStyle><color>${kmlCol(c)}</color><width>5</width></LineStyle></Style>`; // la línea de una muestra medida con GPS, del color de su resultado
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${kmlEsc(nombre)}</name>`
    + `<description>${kmlEsc('CASUR · Control de calidad · ' + rgFechaHora() + '. Verde: cumple el parámetro · rojo: no cumple · azul: sin parámetro.')}</description>`
    + est('cumple', RG.verde) + est('nocumple', RG.rojo) + est('info', RG.azul)
    + (typeof DP_COL !== 'undefined' ? DP_COL.map((c, i) => `<Style id="dz${i}"><LineStyle><color>${kmlCol(c)}</color><width>9</width></LineStyle></Style>`).join('') : '')
    + `<Style id="lote"><LineStyle><color>${kmlCol(RG.lote)}</color><width>2.5</width></LineStyle><PolyStyle><color>33${kmlCol(RG.lote).slice(2)}</color></PolyStyle></Style>`
    + cuerpo + '</Document></kml>';
}
async function kmzDe(nombre, kml) {
  const datos = new TextEncoder().encode(kml), comp = typeof comprimirBytes === 'function' ? await comprimirBytes(datos) : null;
  return crearZip([Object.assign({nombre: 'doc.kml', datos, fecha: new Date()}, comp ? {comp} : {})]);
}
async function kmzEvalCal(id, soloKml) {
  const e = calRepUna(id); if (!e) return null;
  if (!calFilasGeo(e).length) { toast('Esta evaluación no tiene estaciones con ubicación GPS: no hay nada que llevar a Google Earth.', {tipo: 'mal'}); return null; }
  const kml = kmlDoc(`${calNom(e)} · lote ${e.cod} · ${fechaCorta(e.fecha)}`, kmlEval(e)); if (soloKml) return kml;
  descargarBlob(rgArchivo(e, 'kmz'), await kmzDe('', kml)); toast('KMZ generado: ábralo con Google Earth.', {tipo: 'bien'});
  return kml;
}
async function kmzCalidad(soloKml) {
  const es = calRepEs().filter(e => calFilasGeo(e).length); if (!es.length) { toast('Ninguna evaluación de este filtro tiene estaciones con ubicación GPS.', {tipo: 'mal'}); return null; }
  const kml = kmlDoc(`Control de calidad · ${es.length} evaluaci${es.length === 1 ? 'ón' : 'ones'}`, es.map(kmlEval).join('')); if (soloKml) return kml;
  descargarBlob(`calidad_agricola_${fechaLocalTxt(new Date())}.kmz`, await kmzDe('', kml)); toast(`KMZ generado con ${es.length} evaluaci${es.length === 1 ? 'ón' : 'ones'}: ábralo con Google Earth.`, {tipo: 'bien'});
  return kml;
}

/* ── Ver las estaciones en el mapa de la app ── */
let _rgCapa = null;
function verEstacionesCal(id) {
  const e = calRepUna(id); if (!e) return;
  const geo = calFilasGeo(e), vars = calMapaVars(e), v0 = vars[0];
  if (!geo.length) { toast('Esta evaluación no tiene estaciones con ubicación GPS.', {tipo: 'mal'}); return; }
  if (typeof cerrarHoja === 'function') cerrarHoja();
  mostrarTab('mapa'); if (typeof cerrarCard === 'function') cerrarCard(true);
  if (!_rgCapa) _rgCapa = L.layerGroup().addTo(map); _rgCapa.clearLayers();
  // Despoblación: las zonas de color debajo de las muestras (su propia capa, encima de los lotes)
  const Z = e.fmt === 'despob' && typeof dpZonas === 'function' ? dpZonas(e) : null, pn = Z ? {pane: 'dpE'} : {};
  if (Z) { if (!map.getPane('dpZ')) { const p = map.createPane('dpZ'); p.style.zIndex = 420; p.style.pointerEvents = 'none'; map.createPane('dpE').style.zIndex = 430; }
    const im = dpImagen(Z); L.imageOverlay(im.cv.toDataURL(), im.bounds, {pane: 'dpZ', opacity: .88, interactive: false}).addTo(_rgCapa);
    L.geoJSON({type: 'FeatureCollection', features: (LOTES[codKey(e.cod)] || {feats: []}).feats}, {pane: 'dpE', interactive: false, style: {color: '#1c2733', weight: 1.5, opacity: .8, fill: false}}).addTo(_rgCapa); }
  geo.forEach(g => {
    const f = v0 ? rgFilaDe(v0, g) : null, k = f ? rgCumple(v0, f.val) : null, c = k === true ? RG.verde : k === false ? RG.rojo : RG.azul;
    const datos = vars.map(v => { const x = rgFilaDe(v, g); return x ? `<b>${esc(v.t)}:</b> ${esc(rgVal(v, x.val))}${rgCumple(v, x.val) === false ? ' <span class="est-no">no cumple</span>' : ''}` : ''; }).filter(Boolean);
    const md = g.r.med; // muestra medida con GPS: su tramo, del inicio al final
    const pop = `<b>${esc(g.nom)}</b><br>${datos.join('<br>') || calFilaDatos(e, g).slice(0, 6).map(([a, b]) => `${esc(a)}: ${esc(b)}`).join('<br>')}${md && rgLin(g.r) ? `<br>Muestra medida con GPS: ${esc(nf.format(md.d))} m` : ''}<br><small>${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}${g.acc !== null ? ` · ± ${nf0.format(g.acc)} m` : ''}</small>`;
    const lin = rgLin(g.r); // muestra medida con GPS: su línea, del inicio al final del surco
    if (lin) { L.polyline(lin, Object.assign({color: '#fff', weight: Z ? 7 : 11, lineCap: 'round', interactive: false}, pn)).addTo(_rgCapa); L.polyline(lin, Object.assign({color: rgRgb(c), weight: Z ? 3.5 : 6, lineCap: 'round'}, pn)).bindPopup(pop).addTo(_rgCapa); }
    L.circleMarker([g.lat, g.lng], Object.assign({radius: lin ? 9 : 11, color: '#fff', weight: 2.5, fillColor: rgRgb(c), fillOpacity: 1}, pn))
      .bindTooltip(String(g.n), {permanent: true, direction: 'center', className: 'est-num'})
      .bindPopup(pop)
      .addTo(_rgCapa);
  });
  let bar = $('estBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'estBar'; bar.className = 'medir est-bar'; ($('medirBar') || {}).parentNode ? $('medirBar').parentNode.appendChild(bar) : document.body.appendChild(bar); }
  bar.hidden = false;
  bar.innerHTML = `<span><b>${esc(calNom(e))} · lote ${esc(e.cod)}</b><small>${geo.length} ${e.fmt ? 'estaciones' : 'puntos'}${v0 ? ` · ${esc(v0.t)}: <i class="est-si">verde cumple</i>, <i class="est-no">rojo no cumple</i>` : ''}</small>${Z ? `<small class="dz-chips">${Z.cl.map((x, i) => `<span><em style="background:${dpRgb(DP_COL[i])}"></em>${esc(dpClaseTxt(i, Z.cor))}: <b>${nf.format(Math.round(x.ha * 10) / 10)} ha</b></span>`).join('')}</small>` : ''}</span><button type="button" class="btn sec" id="estBarDet">Ver la evaluación</button><button type="button" class="btn pri" id="estBarFin">Cerrar</button>`;
  $('estBarFin').onclick = cerrarEstacionesCal; $('estBarDet').onclick = () => { cerrarEstacionesCal(); abrirEvalCal(id); };
  if (typeof leyPlegar === 'function') leyPlegar(true); // la leyenda de zonas no tapa las estaciones
  if (typeof soltarSeguimiento === 'function') soltarSeguimiento(); // el GPS no se lleva el mapa a otra parte
  bar.style.bottom = typeof medir !== 'undefined' && medir.modo && !$('medirBar').hidden ? ($('medirBar').offsetHeight + 26) + 'px' : $('agBar') && !$('agBar').hidden ? ($('agBar').offsetHeight + 26) + 'px' : ''; // una medición en curso queda visible abajo
  if (typeof histPedir === 'function') histPedir(); // Atrás la cierra
  const lote = LOTES[codKey(e.cod)], b = L.latLngBounds(geo.flatMap(g => rgLin(g.r) || [[g.lat, g.lng]])); if (lote && lote.bbox) b.extend(boundsDe(lote.bbox));
  const zs = map.options.zoomSnap; if (Z) map.options.zoomSnap = 0.25; // zonas: encuadre fino (con pasos enteros el lote puede quedar a la mitad del tamaño)
  try { map.fitBounds(b, Object.assign(margenes(90, bar.offsetHeight + 30, Z ? 18 : 30), {maxZoom: 18}, Z ? {animate: false} : {})); } finally { map.options.zoomSnap = zs; }
}
function cerrarEstacionesCal() { if (_rgCapa) _rgCapa.clearLayers(); const b = $('estBar'); if (b && !b.hidden) { b.hidden = true; if (typeof histPedir === 'function') histPedir(); } }
