/* ── Mapas sin señal ──
   La imagen satelital de una finca se guarda en el teléfono antes de ir (con señal, mejor con Wi‑Fi), solo la de sus lotes y
   desde la vista de la finca hasta el detalle de un tablón. En el campo, sin señal, el mapa la usa. Se guarda en una caché
   aparte (casur-tiles-fincas-v1) que el teléfono no poda sola: se borra o se actualiza desde Ajustes › Mapas sin señal.
   Solo la imagen satelital: los mapas de calles (OpenStreetMap) no permiten bajarse por adelantado. Los lotes y el GPS ya
   funcionan sin señal. */
const MF_CACHE = 'casur-tiles-fincas-v1';
const MF_KEY = 'casur_mapas_fincas';   // {finca: {t: cuándo se guardó, n: imágenes de la finca, ok: guardadas, bytes}}
const MF_NO = 'casur_mapas_no';        // {finca: hora} en que se tocó «No, gracias» en la tarjeta (no se ofrece por 60 días)
const MF_Z0 = 13, MF_Z1 = 18;          // de la finca entera al tablón (más cerca, el mapa agranda la de 18)
const MF_KB = 25;                      // peso aproximado de una imagen, para el cálculo antes de bajarla
const MF_VIEJA = 30 * 864e5;
const MF_MARGEN = 0.0005;              // unos 55 m alrededor de cada tablón
const mfPuede = () => 'caches' in window && typeof fetch === 'function';
const mfUrl = (z, x, y) => L.Util.template(SAT_URL, {z, x, y});
const mfLeer = (k = MF_KEY) => { try { const o = JSON.parse(localStorage.getItem(k) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; } };
const mfEscribir = (o, k = MF_KEY) => { try { localStorage.setItem(k, JSON.stringify(o)); return true; } catch (_) { return false; } };
const mfMB = b => { const mb = (Number(b) || 0) / 1048576; return mb < 1 ? 'menos de 1 MB' : `${nf0.format(Math.round(mb))} MB`; };
const mfNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const mfLotes = finca => Object.values(LOTES).filter(l => l.hac === finca && l.nPoly && l.bbox);
const mfFincas = () => Array.from(new Set(Object.values(LOTES).filter(l => l.nPoly && l.bbox).map(l => l.hac).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
const mfTablones = finca => mfLotes(finca).reduce((n, l) => n + l.feats.length, 0);
const mfHace = t => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };

/* Las imágenes de una finca: las que tocan cada tablón (con un margen), en cada acercamiento. */
const _mfT = new Map();
function mfTiles(finca) {
  if (_mfT.has(finca)) return _mfT.get(finca);
  const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
  const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
  const ya = new Set(), xs = [];
  mfLotes(finca).forEach(l => l.feats.forEach(f => {
    const b = f.bbox || l.bbox; if (!b) return;
    for (let z = MF_Z0; z <= MF_Z1; z++) {
      const x0 = tx(b[0] - MF_MARGEN, z), x1 = tx(b[2] + MF_MARGEN, z), y0 = ty(b[3] + MF_MARGEN, z), y1 = ty(b[1] - MF_MARGEN, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${z}/${x}/${y}`; if (!ya.has(k)) { ya.add(k); xs.push([z, x, y]); } }
    }
  }));
  _mfT.set(finca, xs); return xs;
}
/* Estado de una finca guardada: 'lista', 'vieja' (más de 30 días) o 'incompleta' (se paró, se cortó la señal o la finca
   tiene lotes nuevos). Solo las que el servidor no tiene (sin imagen) no cuentan como faltantes. */
function mfEstado(m, finca) {
  if (!m) return '';
  const n = Math.max(m.n || 0, finca ? mfTiles(finca).length : 0);
  if (!m.ok || (m.ok || 0) + (m.sin || 0) < n) return 'incompleta';
  return Date.now() - (m.t || 0) > MF_VIEJA ? 'vieja' : 'lista';
}
/* La versión del service worker que controla la app (sin él, o con uno anterior, lo guardado no se lee sin señal). */
function mfSwVersion() {
  return new Promise(res => {
    const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (!c) return res(null);
    const ch = new MessageChannel(), t = setTimeout(() => res(null), 2000);
    ch.port1.onmessage = e => { clearTimeout(t); res(String(e.data || '')); };
    try { c.postMessage('casur-version', [ch.port2]); } catch (_) { clearTimeout(t); res(null); }
  });
}

/* ── Bajar ── */
let _mfBaja = null; // {finca, hechas, total, ok, sin, viejos, bytes, parar, usuario, err}
async function mfGuardar(finca, actualizar = false) {
  if (!finca || !mfTiles(finca).length) return;
  if (_mfBaja) return toast(`Ya se está guardando el mapa de ${_mfBaja.finca}: espere a que termine.`, {tipo: 'mal'});
  if (!mfPuede()) return toast('Este navegador no puede guardar mapas. Instale la app en el teléfono.', {tipo: 'mal'});
  if (!navigator.onLine) return toast('Sin señal: el mapa se guarda con señal (mejor con Wi‑Fi).', {tipo: 'mal'});
  const ts = mfTiles(finca), B = _mfBaja = {finca, hechas: 0, total: ts.length, ok: 0, sin: 0, viejos: 0, bytes: 0, parar: false, usuario: false, err: ''};
  mfPintar();
  if (!window._mfPrueba && !await mfSwVersion()) { // la app sin instalar del todo o con una versión anterior
    _mfBaja = null; mfPintar();
    return toast('Para guardar mapas, cierre y vuelva a abrir la app con señal (o toque «Actualizar» en Ajustes) y vuelva a intentarlo.', {tipo: 'mal', ms: 8000});
  }
  if (typeof pedirPersistencia === 'function') pedirPersistencia(); // que el teléfono no lo borre si le falta espacio
  let c;
  try { c = await caches.open(MF_CACHE); } catch (_) { _mfBaja = null; mfPintar(); return toast('No se pudo guardar el mapa en este teléfono.', {tipo: 'mal'}); }
  // Una finca nueva (o a medias) queda anotada desde el principio: si se cierra la app, queda «a medias» con «Continuar».
  const anotar = () => { if (actualizar) return true; const meta = mfLeer(); meta[finca] = {t: Date.now(), n: ts.length, ok: B.ok, sin: B.sin, bytes: B.bytes}; return mfEscribir(meta); };
  anotar();
  const uno = async ([z, x, y]) => {
    const u = mfUrl(z, x, y);
    if (!actualizar) { const h = await c.match(u); if (h) { B.bytes += Number(h.headers.get('x-casur-bytes')) || MF_KB * 1024; return 'ok'; } }
    for (let k = 0; k < 2; k++) {
      let r;
      try { r = await fetch(u, {mode: 'cors', cache: 'reload'}); } catch (e) { if (!navigator.onLine) throw new Error('red'); continue; }
      if (!r.ok) { if (r.status === 404) return 'sin'; continue; } // 404: el servidor no tiene imagen ahí
      const bl = await r.blob(); if (!bl.size || !/^image\//.test(bl.type)) return 'sin';
      await c.put(u, new Response(bl, {headers: {'Content-Type': bl.type, 'x-casur-bytes': String(bl.size)}})); // sin espacio, lanza
      B.bytes += bl.size; return 'ok';
    }
    if (actualizar) { const h = await c.match(u); if (h) { B.bytes += Number(h.headers.get('x-casur-bytes')) || MF_KB * 1024; return 'viejo'; } }
    return 'mal';
  };
  let i = 0;
  const trabajador = async () => {
    while (i < ts.length && !B.parar) {
      const t = ts[i++]; let r = 'mal';
      try { r = await uno(t); } catch (e) { B.err = e && e.name === 'QuotaExceededError' ? 'espacio' : 'red'; B.parar = true; }
      if (r === 'ok') B.ok++; else if (r === 'sin') B.sin++; else if (r === 'viejo') { B.ok++; B.viejos++; }
      B.hechas++; mfPintarAvance(); if (B.hechas % 50 === 0) anotar();
    }
  };
  await Promise.all(Array.from({length: 4}, trabajador));
  const completa = !B.parar && !B.err && B.ok > 0 && B.ok + B.sin >= ts.length;
  let escrito = true, txt = '', tipo = 'mal';
  if (actualizar) {
    if (completa && !B.viejos) { const meta = mfLeer(); meta[finca] = {t: Date.now(), n: ts.length, ok: B.ok, sin: B.sin, bytes: B.bytes}; escrito = mfEscribir(meta); txt = `Listo: el mapa de ${finca} quedó actualizado (${mfMB(B.bytes)}).`; tipo = 'bien'; }
    else { const m = mfLeer()[finca]; txt = `${B.err === 'espacio' ? 'No hay espacio en el teléfono' : B.usuario ? 'Se paró' : B.err === 'red' ? 'Se cortó la señal' : 'No se pudo bajar todo'}: el mapa de ${finca} sigue como estaba${m ? ` (guardado ${mfHace(m.t)})` : ''}. Vuelva a tocar «Actualizar» con buena señal.`; }
  } else if (!B.ok) {
    const meta = mfLeer(); delete meta[finca]; mfEscribir(meta);
    txt = B.usuario ? `Se paró: no se guardó el mapa de ${finca}.` : B.err === 'espacio' ? 'No hay espacio en el teléfono para guardar mapas: libere espacio y vuelva a intentarlo.' : `No se pudo bajar el mapa de ${finca}: revise la señal (o el Wi‑Fi) y vuelva a intentarlo.`;
  } else {
    escrito = anotar();
    if (completa) { txt = `Listo: el mapa de ${finca} quedó guardado (${mfMB(B.bytes)}). En el campo se ve aunque no haya señal.`; tipo = 'bien'; }
    else txt = B.err === 'espacio' ? `No hay espacio en el teléfono: se guardaron ${nf0.format(B.ok)} de ${nf0.format(B.total)} imágenes de ${finca}. Borre otras fincas o libere espacio y toque «Continuar».`
      : B.err === 'red' ? `Se cortó la señal: quedaron ${nf0.format(B.ok)} de ${nf0.format(B.total)} imágenes de ${finca}. Toque «Continuar» cuando tenga señal.`
      : `Mapa de ${finca} a medias (${nf0.format(B.ok)} de ${nf0.format(B.total)}). Toque «Continuar» para completarlo.`;
  }
  if (!escrito) { txt = 'El teléfono no tiene espacio para anotar el mapa guardado: libere espacio (por ejemplo, exporte y limpie la Bitácora) y vuelva a intentarlo.'; tipo = 'mal'; }
  if (completa && typeof topoGuardarFinca === 'function') topoGuardarFinca(finca).catch(() => {}); // con Topografía, también las curvas de la finca
  _mfBaja = null; mfPintar();
  toast(txt, {tipo, ms: tipo === 'bien' ? 6000 : 9000});
}
async function mfBorrar(finca) {
  if (_mfBaja) return toast(`Espere a que termine de guardarse el mapa de ${_mfBaja.finca}.`, {tipo: 'mal'});
  if (!await preguntar(`¿Borrar el mapa de ${finca}?`, 'Se libera el espacio. Sin señal, el mapa de esa finca ya no se va a ver (los lotes y el GPS siguen funcionando).', 'Borrar', 'Cancelar')) return;
  if (_mfBaja) return toast(`Espere a que termine de guardarse el mapa de ${_mfBaja.finca}.`, {tipo: 'mal'});
  const meta = mfLeer(); delete meta[finca]; mfEscribir(meta);
  // Se quedan solo las imágenes de las otras fincas guardadas (las compartidas con ellas incluidas); lo demás se borra,
  // también lo que quedó de una finca que cambió de nombre o de lotes.
  try {
    if (!Object.keys(meta).length) await caches.delete(MF_CACHE);
    else { const c = await caches.open(MF_CACHE), quedan = new Set(Object.keys(meta).flatMap(f => mfTiles(f).map(t => mfUrl(...t))));
      await Promise.all((await c.keys()).filter(q => !quedan.has(q.url)).map(q => c.delete(q))); }
  } catch (_) {}
  mfPintar(); toast(`Mapa de ${finca} borrado.`, {tipo: 'bien'});
}

/* ── Ajustes › Mapas sin señal ── */
function mfSub() {
  const xs = Object.values(mfLeer()); if (!xs.length) return 'Guarde la imagen de una finca antes de ir';
  return `${xs.length} finca${xs.length === 1 ? '' : 's'} guardada${xs.length === 1 ? '' : 's'} · ${mfMB(xs.reduce((s, m) => s + (m.bytes || 0), 0))}`;
}
function mfFilaHtml(finca, m) {
  const B = _mfBaja && _mfBaja.finca === finca ? _mfBaja : null, nt = mfTablones(finca), est = mfEstado(m, finca), dis = B || _mfBaja || !navigator.onLine ? ' disabled' : '', disB = _mfBaja ? ' disabled' : '';
  if (B) return `<div class="mf-fila bajando" data-mff="${esc(finca)}"><span><b>${esc(finca)}</b><small class="mf-av">${mfAvTxt(B)}</small><i class="mf-barra"><i style="width:${Math.round(100 * B.hechas / (B.total || 1))}%"></i></i></span><button type="button" class="btn ter" data-mf="parar">Parar</button></div>`;
  if (!m) return `<div class="mf-fila"><span><b>${esc(finca)}</b><small>${nf0.format(nt)} tablón${nt === 1 ? '' : 'es'} · unos ${mfMB(mfTiles(finca).length * MF_KB * 1024)}</small></span><button type="button" class="btn pri" data-mf="guardar" data-finca="${esc(finca)}"${dis}>Guardar</button></div>`;
  const sub = est === 'incompleta' ? `A medias: ${nf0.format(m.ok)} de ${nf0.format(Math.max(m.n || 0, mfTiles(finca).length))} imágenes · ${mfMB(m.bytes)}` : `${nf0.format(nt)} tablón${nt === 1 ? '' : 'es'} · ${mfMB(m.bytes)} · guardada ${mfHace(m.t)}`;
  const em = {lista: ['bien', 'Lista'], vieja: ['medio', 'Vieja'], incompleta: ['medio', 'A medias']}[est];
  const accion = est === 'lista' ? `<button type="button" class="btn ter" data-mf="borrar" data-finca="${esc(finca)}"${disB}>Borrar</button>`
    : `<span class="mf-acc"><button type="button" class="btn sec" data-mf="${est === 'vieja' ? 'actualizar' : 'guardar'}" data-finca="${esc(finca)}"${dis}>${est === 'vieja' ? 'Actualizar' : 'Continuar'}</button><button type="button" class="enlace" data-mf="borrar" data-finca="${esc(finca)}"${disB}>Borrar</button></span>`;
  return `<div class="mf-fila"><span><b>${esc(finca)}</b><small>${sub}</small></span>${em ? `<em class="${em[0]}">${em[1]}</em>` : ''}${accion}</div>`;
}
const mfAvTxt = B => `Guardando… ${nf0.format(B.hechas)} de ${nf0.format(B.total)} imágenes · ${mfMB(B.bytes)}`;
/* Fincas para agregar: las que se buscan por nombre o, sin búsqueda, la del lote abierto, la del GPS y las que se ven en el mapa. */
function mfSugeridas(q) {
  const meta = mfLeer(), todas = mfFincas().filter(f => !meta[f] && !(_mfBaja && _mfBaja.finca === f)), n = mfNorm(q);
  if (n) return todas.filter(f => mfNorm(f).includes(n)).slice(0, 12);
  const pri = [];
  const add = f => { if (f && todas.includes(f) && !pri.includes(f)) pri.push(f); };
  if (typeof selCod !== 'undefined' && selCod && LOTES[selCod]) add(LOTES[selCod].hac);
  if (typeof GPS !== 'undefined' && GPS.lote && LOTES[GPS.lote]) add(LOTES[GPS.lote].hac);
  try { const b = map.getBounds(); Object.values(LOTES).forEach(l => { if (pri.length < 6 && l.bbox && l.nPoly && b.intersects(boundsDe(l.bbox))) add(l.hac); }); } catch (_) {}
  return pri;
}
function mfListaHtml(q) {
  const xs = mfSugeridas(q);
  return xs.length ? xs.map(f => mfFilaHtml(f, null)).join('') : `<p class="vacio">${q ? 'No hay fincas con ese nombre (o ya están guardadas).' : 'Escriba el nombre de la finca.'}</p>`;
}
function mfSecHtml() {
  const meta = mfLeer(), guardadas = Object.keys(meta).sort((a, b) => a.localeCompare(b, 'es'));
  if (_mfBaja && !meta[_mfBaja.finca]) guardadas.unshift(_mfBaja.finca);
  return `<p class="nota est-info">${ico('map')} <span>Guarde la imagen satelital de las fincas que va a visitar, <b>con señal</b> (mejor con Wi‑Fi). En el campo, el mapa se ve aunque no haya señal. Los lotes y el GPS ya funcionan sin señal.</span></p>
    ${mfPuede() ? '' : `<p class="nota est-mal">${ico('alert')} Este navegador no puede guardar mapas: instale la app en el teléfono.</p>`}
    <div id="mfRed">${mfRedHtml()}</div>
    <h3 class="aj-grupo">Guardadas en este teléfono</h3>
    <div id="mfGuardadas">${guardadas.length ? guardadas.map(f => mfFilaHtml(f, meta[f])).join('') : '<p class="vacio">Todavía ninguna.</p>'}</div>
    <h3 class="aj-grupo">Agregar una finca</h3>
    <label class="campo"><span class="f-lab">Buscar finca</span><input id="mfBuscar" type="search" autocomplete="off" placeholder="Nombre de la finca" enterkeyhint="search"></label>
    <div id="mfLista">${mfListaHtml('')}</div>
    <div class="aj-filas"><div><span>Espacio de los mapas guardados</span><b id="mfEsp">${mfMB(Object.values(meta).reduce((s, m) => s + (m.bytes || 0), 0))}</b></div></div>
    <p class="pie">Solo la imagen satelital: los mapas de calles no se pueden bajar por adelantado. Imágenes © Esri.</p>`;
}
const mfRedHtml = () => navigator.onLine ? '' : `<p class="nota est-medio">${ico('alert')} Sin señal ahora: los mapas se guardan con señal.</p>`;
/* Repinta lo que esté a la vista (Ajustes y la tarjeta del lote) sin perder lo que se escribe en la búsqueda. */
function mfPintar() {
  if (document.body.dataset.tab === 'ajustes' && typeof ajSec !== 'undefined' && ajSec === 'mapas') {
    const g = $('mfGuardadas'), li = $('mfLista'), q = ($('mfBuscar') || {}).value || '';
    const rd = $('mfRed'); if (rd) rd.innerHTML = mfRedHtml();
    if (g && li) { const meta = mfLeer(), fs = Object.keys(meta).sort((a, b) => a.localeCompare(b, 'es')); if (_mfBaja && !meta[_mfBaja.finca]) fs.unshift(_mfBaja.finca);
      g.innerHTML = fs.length ? fs.map(f => mfFilaHtml(f, meta[f])).join('') : '<p class="vacio">Todavía ninguna.</p>'; li.innerHTML = mfListaHtml(q); mfEspacio(); }
  }
  else if (document.body.dataset.tab === 'ajustes' && typeof ajSec !== 'undefined' && !ajSec && typeof renderAjustes === 'function') renderAjustes(); // el resumen del menú
  const t = $('mfTarjeta'); if (t && typeof selCod !== 'undefined' && selCod && LOTES[selCod]) { t.outerHTML = mfTarjetaHtml(LOTES[selCod]) || '<div id="mfTarjeta" hidden></div>'; if (typeof ajustarCard === 'function') ajustarCard(); }
  if (typeof actualizarRed === 'function') actualizarRed();
}
let _mfAvT = 0;
function mfPintarAvance() { // a lo sumo cada 300 ms: solo la barra y el texto
  if (Date.now() - _mfAvT < 300 && _mfBaja && _mfBaja.hechas < _mfBaja.total) return; _mfAvT = Date.now();
  const B = _mfBaja; if (!B) return;
  document.querySelectorAll('.mf-fila.bajando .mf-av, #mfTarjeta .mf-av').forEach(e => { e.textContent = mfAvTxt(B); });
  document.querySelectorAll('.mf-fila.bajando .mf-barra > i, #mfTarjeta .mf-barra > i').forEach(e => { e.style.width = `${Math.round(100 * B.hechas / (B.total || 1))}%`; });
}
async function mfEspacio() {
  const el = $('mfEsp'); if (!el || !navigator.storage || !navigator.storage.estimate) return;
  try { const e = await navigator.storage.estimate(), libre = (e.quota || 0) - (e.usage || 0), meta = mfLeer(), uso = Object.values(meta).reduce((s, m) => s + (m.bytes || 0), 0);
    if (libre > 0) el.textContent = `${mfMB(uso)} · ${libre > 1073741824 ? new Intl.NumberFormat('es-NI', {maximumFractionDigits: 1}).format(libre / 1073741824) + ' GB' : mfMB(libre)} libres`; } catch (_) {}
}

/* ── Tarjeta del lote: ofrecer guardar la finca ── */
function mfTarjetaHtml(l) {
  if (!l || !l.hac || !mfPuede() || (typeof VUELO !== 'undefined' && VUELO.on)) return '';
  const f = l.hac, B = _mfBaja && _mfBaja.finca === f ? _mfBaja : null, m = mfLeer()[f];
  if (B) return `<div id="mfTarjeta" class="nota est-info mf-tarj">${ico('map')}<span><b>Guardando el mapa de ${esc(f)}</b><small class="mf-av">${mfAvTxt(B)}</small><i class="mf-barra"><i style="width:${Math.round(100 * B.hechas / (B.total || 1))}%"></i></i></span></div>`;
  if (!navigator.onLine || (m && mfEstado(m, f) !== 'incompleta')) return '';
  if (!m && typeof calidadOk === 'function' && !calidadOk()) return ''; // «¿Va sin señal?» solo a quien usa Control de calidad (Ajustes › Mapas sin señal sigue para todos; «quedó a medias» se ve siempre)
  const no = mfLeer(MF_NO)[f]; if (no && Date.now() - no < 60 * 864e5) return '';
  const txt = m ? `El mapa de <b>${esc(f)}</b> quedó a medias.` : `¿Va sin señal? Guarde el mapa de <b>${esc(f)}</b> (unos ${mfMB(mfTiles(f).length * MF_KB * 1024)}).`;
  return `<div id="mfTarjeta" class="nota est-info mf-tarj">${ico('map')}<span><span>${txt}</span></span><button type="button" class="btn sec" data-mf="guardar" data-finca="${esc(f)}"${_mfBaja ? ' disabled' : ''}>${m ? 'Continuar' : 'Guardar'}</button><button type="button" class="mf-no" data-mf="no" data-finca="${esc(f)}" aria-label="No ofrecer para esta finca">${ico('x')}</button></div>`;
}

/* ── Sin señal: qué finca guardada se está viendo ── */
const _mfCaja = new Map();
function mfCajaFinca(f) { // los límites de la finca (con margen), para saber si está a la vista
  if (_mfCaja.has(f)) return _mfCaja.get(f);
  let b = null; mfLotes(f).forEach(l => { const x = l.bbox; b = b ? [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])] : x.slice(); });
  const r = b ? boundsDe([b[0] - MF_MARGEN, b[1] - MF_MARGEN, b[2] + MF_MARGEN, b[3] + MF_MARGEN]) : null; _mfCaja.set(f, r); return r;
}
function mfAlaVista() {
  if (typeof map === 'undefined' || !map) return null;
  let c; try { c = map.getCenter(); } catch (_) { return null; }
  const meta = mfLeer();
  return Object.keys(meta).find(f => { const b = mfCajaFinca(f); return b && b.contains(c); }) || null;
}
/* Texto del aviso de red cuando no hay señal (null = el de siempre). */
function mfChipTxt() {
  const f = mfAlaVista(); if (!f) return null;
  const m = mfLeer()[f];
  if (mfEstado(m, f) === 'incompleta') return S.base === 'satelite' ? `Sin señal · mapa a medias de ${f}` : `Sin señal · toque para ver el mapa a medias de ${f}`;
  return S.base === 'satelite' ? `Sin señal · mapa guardado de ${f} (${mfHace(m.t)})` : `Sin señal · toque para ver el mapa guardado de ${f}`;
}

/* ── Toques ── */
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-mf]'); if (!t) return;
  const q = t.dataset.mf, f = t.dataset.finca;
  if (q === 'guardar') mfGuardar(f);
  else if (q === 'actualizar') mfGuardar(f, true);
  else if (q === 'borrar') mfBorrar(f);
  else if (q === 'parar') { if (_mfBaja) { _mfBaja.parar = true; _mfBaja.usuario = true; } }
  else if (q === 'no') { const no = mfLeer(MF_NO); no[f] = Date.now(); mfEscribir(no, MF_NO); mfPintar(); toast(`No se vuelve a ofrecer para ${f}. Se puede guardar desde Ajustes › Mapas sin señal.`, {ms: 5000}); }
});
document.addEventListener('input', e => { if (e.target && e.target.id === 'mfBuscar') { const li = $('mfLista'); if (li) li.innerHTML = mfListaHtml(e.target.value); } });
(() => {
  const chip = $('chipRed');
  if (chip) chip.addEventListener('click', () => { if (!navigator.onLine && S.base !== 'satelite' && mfAlaVista()) { setBase('satelite'); actualizarRed(); } });
  window.addEventListener('online', () => mfPintar());
  window.addEventListener('offline', () => mfPintar());
  const enMapa = () => { if (typeof map !== 'undefined' && map && map.on) map.on('moveend', () => { if (!navigator.onLine) actualizarRed(); }); else setTimeout(enMapa, 1000); };
  enMapa();
})();
