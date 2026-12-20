/* CASUR Maps · medir un área caminando con GPS (Mapa › Capas y herramientas), para todos los usuarios.
   Se camina el borde: cada lectura buena (±15 m o mejor) que se aleja 3 m del punto anterior se suma al contorno.
   El recorrido se guarda en el teléfono a cada punto: sobrevive a recargar la app y funciona sin internet.
   Al cerrar se elige qué área es (pendiente de corte, de siembra…) y queda en la Bitácora como «Área medida»,
   dibujada en el mapa con el color de su leyenda. */
'use strict';
const AG_KEY = 'casur_area_gps_v1';
const AG_ACC = 15;       // m: lecturas peores no entran al contorno
const AG_PASO = 3;       // m mínimos entre puntos
const AG_VMAX = 15;      // m/s: un salto más rápido es ruido del GPS (se acepta solo si 3 lecturas seguidas coinciden allá)
const AG_CIERRE = 30;    // m: más lejos del inicio se pregunta antes de cerrar con una recta
const AG_VENCE = 24 * 3600 * 1000; // una medición a medias se ofrece retomar durante 24 h
const AG_CAT = 'Área medida';
const AG_LEY = [
  {k: 'corte', t: 'Pendiente de corte', c: '#ea580c'},
  {k: 'siembra', t: 'Pendiente de siembra', c: '#16a34a'},
  {k: 'resiembra', t: 'Pendiente de resiembra', c: '#0891b2'},
  {k: 'quemada', t: 'Quemada', c: '#dc2626'},
  {k: 'danada', t: 'Encharcada / dañada', c: '#7c3aed'},
  {k: 'otra', t: 'Otra', c: '#e6007e'}
];
const AG = {est: '', pts: [], t0: 0, desde: 0, res: null, ley: '', otra: '', nota: '', cand: null, capa: null}; // desde: solo cuentan lecturas posteriores (al empezar o seguir)
const agLey = k => AG_LEY.find(x => x.k === k) || AG_LEY[AG_LEY.length - 1];
const agActivo = () => AG.est === 'midiendo' || AG.est === 'pausa';
const agValida = o => !!(o && o.area && Array.isArray(o.area.pts) && o.area.pts.length >= 3 && Number.isFinite(Number(o.area.ha)));
const agMay = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
/* Nombre corto (etiqueta del mapa y leyenda) y nombre completo («Área pendiente de corte»). */
const agCorto = (ley, otra) => ley === 'otra' ? agMay(String(otra || '').trim()) || 'Otra área' : ley ? agLey(ley).t : 'Área medida';
const agNombre = (ley, otra) => ley === 'otra' ? agCorto(ley, otra) : ley ? 'Área ' + agLey(ley).t.toLowerCase() : 'Área medida';
const agPct = (ha, cod) => { const l = LOTES[cod], a = l && l.area; return a > 0 ? Math.round(ha / a * 100) : null; };
function agResumen(ha, cod, ley, otra) {
  const pct = agPct(ha, cod);
  return `${agNombre(ley, otra)}: ${nf.format(ha)} ha${cod ? ' en el lote ' + cod : ''}${pct !== null ? ` (${pct} % del lote)` : ''}`;
}

/* ── Estado guardado en el teléfono ── */
function agGuardar() { escribirLS(AG_KEY, agActivo() || AG.est === 'listo' ? {est: AG.est, pts: AG.pts, t0: AG.t0, ley: AG.ley, otra: AG.otra, nota: AG.nota} : null); }
function agReiniciar() { Object.assign(AG, {est: '', pts: [], t0: 0, res: null, ley: '', otra: '', nota: '', cand: null}); agGuardar(); agApagar(); agPintar(); histPedir(); }
function agRestaurar() {
  const g = leerLS(AG_KEY, null);
  if (!g || !Array.isArray(g.pts) || !g.est || Date.now() - (g.t0 || 0) > AG_VENCE) { if (g) escribirLS(AG_KEY, null); return; }
  Object.assign(AG, {est: g.est === 'listo' && g.pts.length >= 3 ? 'listo' : 'pausa', pts: g.pts.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)), t0: g.t0, ley: g.ley || '', otra: g.otra || '', nota: g.nota || ''});
  if (AG.est === 'listo') AG.res = agResultado();
  agPintar(); histPedir();
  toast(AG.est === 'listo' ? 'Hay un área medida con GPS sin guardar.' : 'Hay una medición con GPS a medias (en pausa).', {ms: 8000, accion: AG.est === 'listo' ? 'Ver resultado' : 'Seguir', alAccion: () => AG.est === 'listo' ? agHoja() : agPausa()});
}

/* ── Pantalla encendida mientras se camina ── */
function agEncender() { if (typeof pedirPantalla === 'function') pedirPantalla(); }
function agApagar() { if (typeof soltarPantalla === 'function' && !(typeof VISITA !== 'undefined' && VISITA) && !(typeof VUELO !== 'undefined' && VUELO.on) && !(typeof MED !== 'undefined' && MED.on)) soltarPantalla(); }

/* ── Recorrido ── */
const agPt = (f, esq) => ({lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)), acc: Math.round(f.acc), t: Date.now(), ...(esq ? {e: 1} : {})});
const agFixReciente = () => typeof GPS !== 'undefined' && GPS.fix && Date.now() - (GPS.fix.reloj || 0) < 15000 ? GPS.fix : null;
function agIniciar() {
  if (AG.est) { agPintar(); if (AG.est === 'listo') agHoja(); else toast('Ya hay una medición con GPS en curso.'); return; }
  if (!navigator.geolocation) { toast('Este teléfono no da la ubicación: no se puede medir con GPS.', {tipo: 'mal'}); return; }
  if (medir.modo) medirCerrar();
  if (typeof cerrarEstacionesCal === 'function') cerrarEstacionesCal();
  cerrarCard(); if (typeof leyPlegar === 'function') leyPlegar(true); // la leyenda de zonas no tapa el recorrido
  Object.assign(AG, {est: 'midiendo', pts: [], t0: Date.now(), desde: Date.now(), res: null, ley: '', otra: '', nota: '', cand: null});
  if (GPS.watch === null) iniciarGps(true); else { GPS.siguiendo = true; pintarGpsBtn(); if (GPS.fix) map.panTo([GPS.fix.lat, GPS.fix.lng]); }
  agGuardar(); agEncender(); agTick(); agPintar(); histPedir();
  toast('Camine por el borde del área. Al volver al punto verde, toque «Cerrar y calcular».', {ms: 7000});
}
/* Cada lectura del GPS (desde alPosicion). */
function agTick() {
  if (!agActivo()) return;
  const f = agFixReciente();
  if (AG.est === 'midiendo' && f && f.acc <= AG_ACC && (f.reloj || 0) >= AG.desde) { // una lectura de antes de tocar el botón no es el inicio
    // El salto se mide contra el último punto aceptado, con el tiempo topado a 5 s: quedarse quieto no vuelve «lento» un salto.
    // Un salto solo entra si 3 lecturas seguidas coinciden allá (se perdió la señal caminando); una lectura buena lo descarta.
    const u = AG.pts[AG.pts.length - 1], d = u ? haversineM(u.lng, u.lat, f.lng, f.lat) : Infinity, dt = u ? Math.min(Math.max((Date.now() - u.t) / 1000, 1), 5) : 1;
    const paso = Math.max(AG_PASO, Math.min(f.acc / 2, 8)); // con señal regular, más distancia entre puntos: el temblor del GPS no suma
    let entra = !u;
    if (u && d / dt > AG_VMAX) {
      const c = AG.cand;
      AG.cand = c && haversineM(c.lng, c.lat, f.lng, f.lat) <= Math.max(10, f.acc) ? {lat: f.lat, lng: f.lng, n: c.n + 1} : {lat: f.lat, lng: f.lng, n: 1};
      entra = AG.cand.n >= 3;
    } else { AG.cand = null; entra = entra || d >= paso; }
    if (entra) {
      AG.cand = null; AG.pts.push(agPt(f)); agGuardar();
      if (AG.pts.length === 1) { vibrar(60); toast('Punto de inicio marcado (punto verde).', {tipo: 'bien', ms: 2500}); }
    }
  }
  agPintar();
}
function agPausa() {
  if (AG.est === 'midiendo') { AG.est = 'pausa'; toast('Medición en pausa: lo caminado no se pierde.', {ms: 3500}); }
  else if (AG.est === 'pausa') { AG.est = 'midiendo'; AG.cand = null; AG.desde = Date.now(); if (GPS.watch === null) iniciarGps(true); agEncender(); toast('Midiendo otra vez: siga por el borde.', {ms: 3000}); }
  else return;
  agGuardar(); agTick(); agPintar();
}
function agEsquina() {
  if (!agActivo()) return;
  const f = agFixReciente();
  if (!f) { if (GPS.watch === null) iniciarGps(true); toast('Esperando señal GPS…'); return; }
  if (f.acc > AG_ACC) { toast(`Señal débil (±${f.acc} m): espere unos segundos y marque otra vez.`, {tipo: 'mal', ms: 4000}); return; }
  const u = AG.pts[AG.pts.length - 1];
  if (u && haversineM(u.lng, u.lat, f.lng, f.lat) < 1.5) u.e = 1; else AG.pts.push(agPt(f, true));
  agGuardar(); vibrar(40); agPintar(); toast(AG.pts.length === 1 ? 'Punto de inicio marcado (punto verde).' : 'Esquina marcada.', {tipo: 'bien', ms: 1800});
}
async function agCancelar() {
  if (AG.pts.length >= 3 && !(await preguntar('¿Descartar la medición?', `Se perderá lo caminado (${AG.pts.length} puntos).`, 'Descartar', 'Seguir midiendo'))) return;
  if (!AG.est) return;
  agReiniciar(); toast('Medición descartada.');
}
async function agCerrar() {
  if (!agActivo()) return;
  const p = AG.pts;
  if (p.length < 3) { toast('Faltan puntos: camine el borde del área con buena señal (al menos 3 puntos).', {tipo: 'mal', ms: 5000}); return; }
  const u = p[p.length - 1], dIni = haversineM(u.lng, u.lat, p[0].lng, p[0].lat);
  if (dIni > AG_CIERRE && !(await preguntar('¿Cerrar la figura aquí?', `Está a ${fmtDist(dIni)} del punto de inicio. La figura se cerrará con una línea recta hasta el punto verde.`, 'Cerrar y calcular', 'Seguir caminando'))) return;
  if (!agActivo()) return;
  const r = agResultado();
  if (r.ha * 10000 < 20) { toast('El área es muy pequeña para medirla con GPS. Siga caminando el borde.', {tipo: 'mal', ms: 5000}); return; }
  AG.est = 'listo'; AG.res = r; agGuardar(); agApagar(); agPintar(); vibrar([60, 60, 60]); agHoja();
}
/* Contorno simplificado (Douglas-Peucker a 1 m; las esquinas marcadas se conservan) y sus cifras. */
function agSimplificar(p, tol = 1) {
  if (p.length < 4) return p.slice();
  const lat0 = p[0].lat * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110574, xy = p.map(q => [q.lng * kx, q.lat * ky]), keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1; p.forEach((q, i) => { if (q.e) keep[i] = 1; });
  const pila = [[0, p.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop(); let dm = 0, im = -1;
    const [ax, ay] = xy[a], [bx, by] = xy[b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = xy[i]; let t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy)); if (d > dm) { dm = d; im = i; }
    }
    if (im > 0 && dm > tol) { keep[im] = 1; pila.push([a, im], [im, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
function agLoteDe(pts) {
  const cnt = {}, paso = Math.max(1, Math.floor(pts.length / 40));
  for (let i = 0; i < pts.length; i += paso) cercanos(pts[i].lng, pts[i].lat, 1).forEach(c => { if (c.inside) cnt[c.cod] = (cnt[c.cod] || 0) + 1; });
  const ce = pts.reduce((s, q) => [s[0] + q.lat / pts.length, s[1] + q.lng / pts.length], [0, 0]);
  cercanos(ce[1], ce[0], 1).forEach(c => { if (c.inside) cnt[c.cod] = (cnt[c.cod] || 0) + 3; }); // el centro pesa más
  const mejor = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  if (mejor && LOTES[mejor[0]]) return mejor[0];
  const c = cercanos(ce[1], ce[0], 150)[0];
  return c && LOTES[c.cod] ? c.cod : '';
}
function agResultado() {
  const accM = AG.pts.reduce((s, q) => s + (q.acc || 0), 0) / AG.pts.length;
  const p = agSimplificar(AG.pts, Math.max(2.5, Math.min(6, accM * 0.6))), n = p.length; // el zigzag del GPS no alarga el perímetro
  let per = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; per += haversineM(a.lng, a.lat, b.lng, b.lat); }
  const acc = Math.round(accM);
  return {ha: areaM2(p.map(q => L.latLng(q.lat, q.lng))) / 10000, per, n: AG.pts.length, acc, cod: agLoteDe(AG.pts), pts: p.map(q => [q.lat, q.lng])};
}

/* ── Dibujo y barra durante la medición ── */
let _agDib = null;
function agPintar() {
  if (typeof map === 'undefined' || !map) return;
  if (!_agDib) _agDib = L.layerGroup().addTo(map);
  _agDib.clearLayers();
  const bar = $('agBar'); if (bar) bar.hidden = !AG.est;
  document.body.classList.toggle('ag-on', !!AG.est);
  if (!AG.est) return;
  const p = AG.pts.map(q => [q.lat, q.lng]), c = '#e6007e';
  if (AG.est === 'listo' && AG.res) L.polygon(AG.res.pts, {color: c, weight: 3, fillColor: c, fillOpacity: .22, interactive: false}).addTo(_agDib);
  else if (p.length >= 2) {
    if (p.length >= 3) L.polygon(p, {stroke: false, fillColor: c, fillOpacity: .12, interactive: false}).addTo(_agDib);
    L.polyline(p, {color: '#fff', weight: 7, opacity: .85, interactive: false}).addTo(_agDib);
    L.polyline(p, {color: c, weight: 4, interactive: false}).addTo(_agDib);
    L.polyline([p[p.length - 1], p[0]], {color: c, weight: 2.5, dashArray: '6 7', interactive: false}).addTo(_agDib); // línea de cierre
  }
  AG.pts.forEach((q, i) => { if (q.e && i) L.circleMarker([q.lat, q.lng], {radius: 5, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1, interactive: false}).addTo(_agDib); });
  if (p.length) L.circleMarker(p[0], {radius: 9, color: '#fff', weight: 3, fillColor: '#16a34a', fillOpacity: 1, interactive: false}).addTo(_agDib);
  agPintarBarra();
}
function agPintarBarra() {
  const t = $('agTxt'); if (!t || !AG.est) return;
  const p = AG.pts, f = agFixReciente();
  let d = 0; for (let i = 1; i < p.length; i++) d += haversineM(p[i - 1].lng, p[i - 1].lat, p[i].lng, p[i].lat);
  const ha = AG.est === 'listo' && AG.res ? AG.res.ha : p.length >= 3 ? areaM2(p.map(q => L.latLng(q.lat, q.lng))) / 10000 : 0;
  const lote = AG.res ? AG.res.cod : (typeof GPS !== 'undefined' && GPS.lote) || '';
  const sen = typeof GPS !== 'undefined' && GPS.watch === null && AG.est !== 'listo' ? '<em class="mal">GPS apagado</em> <button type="button" class="enlace" onclick="iniciarGps(true)">Encender</button>' : !f ? '<em class="mal">Esperando señal GPS…</em>' : f.acc > AG_ACC ? `<em class="mal">Señal débil ±${f.acc} m · espere</em>` : `GPS ±${f.acc} m`;
  const vIni = f && p.length >= 3 ? haversineM(f.lng, f.lat, p[0].lng, p[0].lat) : null;
  const est = AG.est === 'listo' ? '● Área lista' : AG.est === 'pausa' ? '❚❚ En pausa' : '● Midiendo con GPS';
  t.innerHTML = `<b class="ag-est ${AG.est}">${est}${lote ? ' · Lote ' + esc(lote) : ''}</b>
    <span class="ag-cif"><b>${nf.format(ha)} ha</b> · ${fmtDist(d)} caminados · ${sen}</span>
    <small>${AG.est === 'listo' ? 'Toque «Ver resultado» para elegir qué área es y guardarla.' : AG.est === 'pausa' ? 'Toque «Seguir» para continuar por el borde.' : !p.length ? 'Párese en una esquina del área: el primer punto con buena señal es el inicio.' : vIni !== null && vIni <= AG_CIERRE ? `Está a ${fmtDist(vIni)} del inicio: toque «Cerrar y calcular».` : 'Camine por el borde. Al volver al punto verde, toque «Cerrar y calcular».'}</small>`;
  const lst = AG.est === 'listo';
  $('agPausa').hidden = lst; $('agEsquina').hidden = lst; $('agCerrar').hidden = lst; $('agVer').hidden = !lst;
  $('agPausa').innerHTML = AG.est === 'pausa' ? `${ico('play')} Seguir` : `${ico('pause')} Pausar`;
  document.body.style.setProperty('--ag-h', Math.round($('agBar').getBoundingClientRect().height) + 'px');
}

/* ── Resultado ── */
function agHoja() {
  const r = AG.res; if (!r) return;
  const l = LOTES[r.cod], pct = agPct(r.ha, r.cod);
  abrirHoja('Área medida con GPS', `
    <div class="ag-cifras"><div><b>${nf.format(r.ha)}</b><small>ha</small></div><div><b>${nf.format(r.ha / 0.704225)}</b><small>manzanas</small></div><div><b>${fmtDist(r.per)}</b><small>perímetro</small></div></div>
    <p class="ag-info">${l ? `Lote ${esc(r.cod)} · ${esc(l.hac || '')}` : 'Fuera de los lotes'} · ${nf0.format(r.n)} puntos · GPS ±${r.acc} m${pct !== null ? ` · ${pct} % del lote` : ''}</p>
    <h4>¿Qué área es?</h4>
    <div class="ag-chips" role="radiogroup" aria-label="¿Qué área es?">${AG_LEY.map(x => `<button type="button" role="radio" class="ag-chip${AG.ley === x.k ? ' sel' : ''}" aria-checked="${AG.ley === x.k}" data-ley="${x.k}"><i style="background:${x.c}"></i>${esc(x.t)}${x.k === 'otra' ? '…' : ''}</button>`).join('')}</div>
    <label class="campo" id="agOtraCampo" ${AG.ley === 'otra' ? '' : 'hidden'}>¿Qué área es?<input id="agOtra" type="text" maxlength="50" placeholder="Ej.: Área con maleza" value="${esc(AG.otra)}"></label>
    <label class="campo">Nota (opcional)<textarea id="agNota" rows="2" maxlength="300" placeholder="Ej.: falta cortar la orilla del canal">${esc(AG.nota)}</textarea></label>
    <p class="ag-res" id="agRes"></p>
    ${l ? '' : '<p class="pie">El área no cae dentro de un lote: se puede compartir, pero no guardar en la Bitácora.</p>'}
    <div class="acciones"><button type="button" class="btn pri" id="agGuardarBtn" ${l ? '' : 'disabled'}>${ico('check')} Guardar</button><button type="button" class="btn sec" id="agWa">${ico('share')} WhatsApp</button></div>
    <div class="acciones"><button type="button" class="btn ter" id="agSeguirBtn">${ico('walk')} Seguir midiendo</button><button type="button" class="btn ter" id="agDescartarBtn">${ico('trash')} Descartar</button></div>`, 'hoja-ag');
  const pintarRes = () => { const box = $('agRes'); if (box) { const x = AG.ley ? agLey(AG.ley) : null; box.innerHTML = `<i style="background:${x ? x.c : '#94a3b8'}"></i>${esc(agResumen(r.ha, r.cod, AG.ley, AG.otra))}`; } };
  pintarRes();
  $('hojaBody').querySelector('.ag-chips').addEventListener('click', e => {
    const b = e.target.closest('[data-ley]'); if (!b || hojaRecien(e)) return;
    AG.ley = b.dataset.ley; agGuardar();
    $('hojaBody').querySelectorAll('.ag-chip').forEach(x => { const s = x === b; x.classList.toggle('sel', s); x.setAttribute('aria-checked', String(s)); });
    $('agOtraCampo').hidden = AG.ley !== 'otra'; if (AG.ley === 'otra') $('agOtra').focus();
    pintarRes();
  });
  $('agOtra').addEventListener('input', e => { AG.otra = e.target.value; agGuardar(); pintarRes(); });
  $('agNota').addEventListener('input', e => { AG.nota = e.target.value; agGuardar(); });
  $('agGuardarBtn').addEventListener('click', agGuardarArea);
  $('agWa').addEventListener('click', () => agCompartir({ha: r.ha, per: r.per, cod: r.cod, ley: AG.ley, txt: AG.otra, pts: r.pts, acc: r.acc}));
  $('agSeguirBtn').addEventListener('click', () => { AG.est = 'midiendo'; AG.res = null; AG.cand = null; AG.desde = Date.now(); agGuardar(); cerrarHoja(); if (GPS.watch === null) iniciarGps(true); agEncender(); agPintar(); toast('Siga por el borde; lo ya caminado se conserva.', {ms: 3500}); });
  $('agDescartarBtn').addEventListener('click', async () => { if (!(await preguntar('¿Descartar el área medida?', 'No se guardará en la Bitácora.', 'Descartar', 'Volver'))) return; cerrarHoja(); agReiniciar(); toast('Medición descartada.'); });
}
function agGuardarArea() {
  const r = AG.res; if (!r || AG.est !== 'listo') return;
  const l = LOTES[r.cod];
  if (!l) { toast('El área no cae dentro de un lote: compártala por WhatsApp.', {tipo: 'mal'}); return; }
  if (!AG.ley) { toast('Elija qué área es (por ejemplo, «Pendiente de corte»).', {tipo: 'mal'}); const c = $('hojaBody').querySelector('.ag-chip'); if (c) c.focus(); return; }
  if (AG.ley === 'otra' && !AG.otra.trim()) { toast('Escriba qué área es.', {tipo: 'mal'}); $('agOtra').focus(); return; }
  const ahora = Date.now(), nota = AG.nota.trim(), arr = obsTodas();
  const o = {id: 'OBS-' + ahora, fecha_hora: new Date(ahora).toISOString(), codlote: r.cod, hacienda_productor: l.hac, tablon: '', categoria: AG_CAT, severidad: 'Baja',
    nota: agResumen(r.ha, r.cod, AG.ley, AG.otra) + (nota ? '. ' + nota : ''), lat: r.pts[0][0], lng: r.pts[0][1], precision_m: r.acc, pos_fuente: 'gps', usuario: S.tecnico || 'CASUR Maps',
    photo_id: '', photo_name: '', photo_id2: '',
    area: {ha: Math.round(r.ha * 10000) / 10000, per: Math.round(r.per), ley: AG.ley, txt: AG.ley === 'otra' ? AG.otra.trim() : '', n: r.n, pts: r.pts}};
  arr.push(o); if (!obsGuardar(arr)) return;
  cerrarHoja(); agReiniciar(); refrescarVistas(); vibrar(40);
  confirmar(`${agCorto(o.area.ley, o.area.txt)} · ${nf.format(o.area.ha)} ha`);
  toast(`Guardado en la Bitácora: ${o.nota}`, {tipo: 'bien', ms: 7000, accion: 'Ver Bitácora', alAccion: () => mostrarTab('bitacora')});
}

/* ── Imagen para WhatsApp (la misma de «Medir área», con la leyenda) ── */
async function agCompartir(a, fecha) {
  const x = a.ley ? agLey(a.ley) : null, pct = agPct(a.ha, a.cod);
  const blob = await imagenMedicion({pts: a.pts.map(q => L.latLng(q[0], q[1])), color: x ? x.c : '#e6007e', titulo: 'CASUR Maps · ' + agNombre(a.ley, a.txt),
    linea: `${nf.format(a.ha / 0.704225)} mz · perímetro ${fmtDist(a.per)}${a.cod ? ` · lote ${a.cod}${pct !== null ? ` (${pct} %)` : ''}` : ''}`,
    pie: ` · medido con GPS${a.acc ? ' ±' + a.acc + ' m' : ''}`, fecha}).catch(() => null);
  if (!blob) { toast('No se pudo generar la imagen.', {tipo: 'mal'}); return; }
  await compartirImagen(blob, `area_gps_${a.cod || 'medida'}_${new Date(fecha || Date.now()).toISOString().slice(0, 10)}.jpg`);
}
function agCompartirObs(id) {
  const o = obsTodas().find(x => x.id === id); if (!agValida(o)) return;
  agCompartir({...o.area, cod: codKey(o.codlote), acc: o.precision_m}, o.fecha_hora);
}

/* ── Áreas guardadas: en el mapa, en la Bitácora y su resumen por finca ── */
function agPintarAreas() {
  if (typeof map === 'undefined' || !map) return;
  if (!AG.capa) { AG.capa = L.layerGroup().addTo(map); map.on('zoomend', agZoom); agZoom(); }
  AG.capa.clearLayers();
  if (S.verAreas === false) return;
  obsTodas().forEach(o => {
    if (!agValida(o)) return;
    const x = agLey(o.area.ley), pol = L.polygon(o.area.pts, {color: x.c, weight: 3, fillColor: x.c, fillOpacity: .28});
    pol.bindTooltip(`<span>${esc(agCorto(o.area.ley, o.area.txt))} · ${nf.format(o.area.ha)} ha</span>`, {permanent: true, direction: 'center', className: 'ag-etq', interactive: false});
    pol.on('click', e => { L.DomEvent.stopPropagation(e); if (e.originalEvent) e.originalEvent._lote = true; if (medir.modo) { medirPunto(e.latlng); return; } if (AG.est) return; agVerArea(o.id); });
    pol.on('contextmenu', e => { L.DomEvent.stop(e); if (medir.modo || AG.est) return; const c = cercanos(e.latlng.lng, e.latlng.lat, 1).find(x => x.inside); if (c && typeof menuLote === 'function') menuLote(c.f); }); // toque largo: el menú del lote de abajo
    pol.addTo(AG.capa);
  });
}
function agZoom() { const c = map.getContainer(); c.classList.toggle('ag-lejos', map.getZoom() < 15); }
function agFinca(o) { const l = LOTES[codKey(o.codlote)] || {}; return o.hacienda_productor || l.hac || ''; }
function agResumenFinca(fin) {
  const sum = new Map();
  obsTodas().forEach(z => { if (!agValida(z) || agFinca(z) !== fin) return; const k = agCorto(z.area.ley, z.area.txt), s = sum.get(k) || {ha: 0, n: 0, c: agLey(z.area.ley).c}; s.ha += Number(z.area.ha); s.n++; sum.set(k, s); });
  return [...sum.entries()].sort((a, b) => b[1].ha - a[1].ha);
}
function agResumenHtml(fin) {
  const filas = agResumenFinca(fin); if (!filas.length) return '';
  return `<div class="ag-leyenda"><b>Áreas medidas · ${esc(fin)}</b>${filas.map(([k, s]) => `<div><i style="background:${s.c}"></i><span>${esc(k)}${s.n > 1 ? ` <small>(${s.n})</small>` : ''}</span><b>${nf.format(s.ha)} ha</b></div>`).join('')}</div>`;
}
function agVerArea(id) {
  const o = obsTodas().find(x => x.id === id); if (!agValida(o)) return;
  const a = o.area, x = agLey(a.ley), cod = codKey(o.codlote), pct = agPct(Number(a.ha), cod), extra = String(o.nota || '').split('. ').slice(1).join('. ');
  abrirHoja(agNombre(a.ley, a.txt), `
    <div class="ag-cifras" style="--ag-c:${x.c}"><div><b>${nf.format(a.ha)}</b><small>ha</small></div><div><b>${nf.format(a.ha / 0.704225)}</b><small>manzanas</small></div><div><b>${fmtDist(a.per || 0)}</b><small>perímetro</small></div></div>
    <p class="ag-info">Lote ${esc(cod)} · ${esc(agFinca(o))}${pct !== null ? ` · ${pct} % del lote` : ''} · ${esc(fechaHora(o.fecha_hora))}${o.usuario && o.usuario !== 'CASUR Maps' ? ' · ' + esc(o.usuario) : ''}</p>
    ${extra ? `<p>${esc(extra)}</p>` : ''}
    ${agResumenHtml(agFinca(o))}
    <div class="acciones"><button type="button" class="btn sec" onclick="agCompartirObs('${esc(o.id)}')">${ico('share')} WhatsApp</button><button type="button" class="btn ter" onclick="cerrarHoja();seleccionarLote('${esc(cod)}')">${ico('lot')} Ver el lote</button></div>
    <div class="acciones"><button type="button" class="btn ter" onclick="cerrarHoja();obsBorrar('${esc(o.id)}')">${ico('trash')} Borrar</button></div>`, 'hoja-ag');
}
function agIrA(id) {
  const o = obsTodas().find(x => x.id === id); if (!agValida(o)) return;
  if (document.body.dataset.tab !== 'mapa') mostrarTab('mapa');
  if (typeof soltarSeguimiento === 'function') soltarSeguimiento();
  if (S.verAreas === false) { S.verAreas = true; guardarAjustes(); agPintarAreas(); }
  setTimeout(() => map.fitBounds(L.latLngBounds(o.area.pts), {padding: [60, 60], maxZoom: 18}), 50);
}
/* Fila de la Bitácora para un área medida. */
function agFilaHtml(o) {
  const a = o.area, x = agLey(a.ley), extra = String(o.nota || '').split('. ').slice(1).join('. ');
  return `<div class="obs sev-baja ag-obs"><div class="obs-cab"><b><i class="ag-pt" style="background:${x.c}"></i>${esc(agCorto(a.ley, a.txt))} · ${nf.format(a.ha)} ha</b><small>${esc(fechaHora(o.fecha_hora))}</small></div>
    <p>${esc(AG_CAT)} con GPS · ${nf.format(a.ha / 0.704225)} mz · perímetro ${fmtDist(a.per || 0)}${extra ? ' · ' + esc(extra) : ''}</p>
    <div class="obs-acc"><button type="button" onclick="agIrA('${esc(o.id)}')">${ico('map')} Ver en el mapa</button><button type="button" onclick="agCompartirObs('${esc(o.id)}')">${ico('share')} Compartir</button><button type="button" onclick="obsBorrar('${esc(o.id)}')" aria-label="Borrar">${ico('trash')}</button></div></div>`;
}

/* Arranque: los botones de la barra y una medición que quedó a medias. */
function agArrancar() {
  const b = $('agBar'); if (!b) return;
  $('agPausa').addEventListener('click', agPausa); $('agEsquina').addEventListener('click', agEsquina); $('agCerrar').addEventListener('click', agCerrar);
  $('agVer').addEventListener('click', agHoja); $('agCancelar').addEventListener('click', agCancelar);
  agPintarAreas(); agRestaurar();
}
