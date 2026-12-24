/* CASUR Maps · Topografía: curvas de nivel en el mapa (solo los teléfonos a los que el administrador les da el permiso).
   Las curvas vienen de data/topo/ (tools/convertir_topografia.py): un índice y un archivo por cuadro de 0.02° (unos 2.2 km).
   El teléfono baja solo los cuadros que tiene a la vista y los guarda para usarlos sin señal. Se dibujan en un lienzo
   propio, encima de los lotes y sin estorbar los toques: las maestras (cada 0.5 m) con su cota y, al acercarse, las de 0.1 m. */
const TOPO_DIR = './data/topo/', TOPO_CACHE = 'casur-topo-v1', TOPO_ZMIN = 14, TOPO_ZMED = 15, TOPO_ZFINO = 16, TOPO_MARGEN = 0.25, TOPO_MAX = 40;
const TOPO_OPS = [['no', 'Apagadas'], ['m', 'Cada 0.5 m'], ['f', 'Cada 0.1 m']];
let _tpIdx = null, _tpIdxP = null, _tpCapa = null, _tpEstado = '', _tpT = 0;
const _tpC = new Map(); // cuadro → {e: 'baja' | 'ok' | 'mal', cs: curvas, ox, oy}
const topoModo = () => topoOk() && TOPO_OPS.some(o => o[0] === S.topo) ? S.topo : 'no';
const topoPlgOps = () => TOPO_OPS.map(([k, t]) => [k, t, topoModo() === k]);
const topoCotaTxt = cm => (cm / 100).toFixed(cm % 10 ? 2 : 1);

/* Mercator a píxeles del acercamiento 0 (el mundo mide 256): con eso, un punto en pantalla es (x · 2^z − origen). */
const tpX = lng => (lng + 180) / 360 * 256;
const tpY = lat => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256; };
/* Un trazo codificado → deltas enteros (el formato «polyline» de Google). */
function tpDecodifica(txt) {
  const out = []; let i = 0, n = txt.length;
  while (i < n) { let r = 0, s = 0, b; do { b = txt.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20 && i < n); out.push(r & 1 ? ~(r >> 1) : r >> 1); }
  return out;
}
/* Un cuadro bajado → curvas listas para dibujar: puntos en píxeles del acercamiento 0, relativos a la esquina del cuadro
   (así caben en 32 bits sin perder precisión), con su caja para descartar rápido las que no están a la vista. */
function tpArma(d, idx) {
  const cel = idx.cel, esc = idx.esc, lat0 = d.y * cel, lng0 = d.x * cel, ox = tpX(lng0), oy = tpY(lat0), cs = [];
  (d.c || []).forEach(c => {
    const v = tpDecodifica(c[1]), n = v.length >> 1; if (n < 2) return;
    const p = new Float32Array(n * 2); let la = 0, lo = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < n; k++) { la += v[2 * k]; lo += v[2 * k + 1]; const x = tpX(lng0 + lo / esc) - ox, y = tpY(lat0 + la / esc) - oy; p[2 * k] = x; p[2 * k + 1] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    cs.push({z: c[0], p, x0, y0, x1, y1});
  });
  return {e: 'ok', cs, ox, oy};
}
/* Lo guardado en el teléfono primero; si no está, internet (y se guarda). Una versión nueva reemplaza a la anterior. */
async function tpBaja(nombre, v) {
  const url = TOPO_DIR + nombre + (v ? '?v=' + encodeURIComponent(v) : ''); let c = null;
  try { c = 'caches' in window ? await caches.open(TOPO_CACHE) : null; } catch (_) {}
  if (c && v) { const h = await c.match(url).catch(() => null); if (h) return h.json(); }
  try {
    const r = await fetch(url, {cache: 'no-cache'}); if (!r.ok) throw new Error('http ' + r.status);
    if (c) { const copia = r.clone(); try { for (const k of await c.keys()) if (new URL(k.url).pathname.endsWith('/' + nombre) && k.url !== new URL(url, location.href).href) await c.delete(k); await c.put(url, copia); } catch (_) {} }
    return r.json();
  } catch (e) { // sin señal: sirve la copia que haya, aunque sea de otra versión
    const h = c ? await c.match(TOPO_DIR + nombre, {ignoreSearch: true}).catch(() => null) : null; if (h) return h.json(); throw e;
  }
}
function topoIndice() {
  if (_tpIdx) return Promise.resolve(_tpIdx);
  if (!_tpIdxP) _tpIdxP = tpBaja('indice.json', '').then(x => { if (!x || !x.cuadros || !(x.cel > 0)) throw new Error('índice'); _tpIdx = x; return x; }).finally(() => { _tpIdxP = null; });
  return _tpIdxP;
}
function tpCuadro(k) {
  let q = _tpC.get(k); if (q) return q;
  q = {e: 'baja', cs: [], ox: 0, oy: 0}; _tpC.set(k, q);
  tpBaja(`c_${k}.json`, _tpIdx.v).then(d => { Object.assign(q, tpArma(d, _tpIdx)); }).catch(() => { q.e = 'mal'; q.t = Date.now(); }).finally(() => topoRepinta(60));
  if (_tpC.size > TOPO_MAX) { const vis = _tpCapa ? _tpCapa._vis : null; for (const [kk, x] of _tpC) { if (_tpC.size <= TOPO_MAX) break; if (x.e !== 'baja' && !(vis && vis.has(kk))) _tpC.delete(kk); } } // memoria: se sueltan los que no están a la vista
  return q;
}
function topoRepinta(ms = 0) { clearTimeout(_tpT); _tpT = setTimeout(() => { if (_tpCapa) _tpCapa._pinta(); }, ms); }

/* La capa: un lienzo del tamaño del mapa (con margen) que se vuelve a dibujar al terminar de mover o acercar. */
function tpCrearCapa() {
  const Capa = L.Layer.extend({
    onAdd(m) {
      if (!m.getPane('topo')) { const p = m.createPane('topo'); p.style.zIndex = 405; p.style.pointerEvents = 'none'; }
      this._cv = L.DomUtil.create('canvas', 'topo-cv leaflet-zoom-hide', m.getPane('topo')); this._vis = new Set();
      m.on('moveend zoomend resize', this._pinta, this); this._pinta();
    },
    onRemove(m) { m.off('moveend zoomend resize', this._pinta, this); L.DomUtil.remove(this._cv); this._cv = null; },
    _pinta() {
      const m = this._map, cv = this._cv; if (!m || !cv) return;
      const tam = m.getSize(), mx = Math.round(tam.x * TOPO_MARGEN), my = Math.round(tam.y * TOPO_MARGEN), w = tam.x + 2 * mx, h = tam.y + 2 * my, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
      L.DomUtil.setPosition(cv, m.containerPointToLayerPoint([-mx, -my]));
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); this._vis.clear();
      const z = m.getZoom(), modo = topoModo(), fin = e => { _tpEstado = e; topoChip(); };
      if (modo === 'no') return fin('');
      if (z < TOPO_ZMIN) return fin('lejos');
      if (!_tpIdx) { topoIndice().then(() => topoRepinta(), () => { fin('sin'); }); return fin('baja'); }
      const esc = Math.pow(2, z), o = m.project(m.containerPointToLatLng([-mx, -my]), z), X0 = o.x, Y0 = o.y, cel = _tpIdx.cel;
      const a = m.containerPointToLatLng([-mx, h - my]), b = m.containerPointToLatLng([w - mx, -my]); // esquinas suroeste y noreste de lo dibujado
      const paso = z >= TOPO_ZFINO ? (modo === 'f' ? 0 : 50) : z >= TOPO_ZMED ? 50 : 100; // qué curvas entran: todas, cada 0.5 m o cada 1 m
      const sat = S.base === 'satelite', finas = [], maestras = [], rot = [];
      let bajan = 0, mal = 0, hay = 0;
      for (let ix = Math.floor(a.lng / cel); ix <= Math.floor(b.lng / cel); ix++) for (let iy = Math.floor(a.lat / cel); iy <= Math.floor(b.lat / cel); iy++) {
        const k = `${ix}_${iy}`; if (!_tpIdx.cuadros[k]) continue; hay++; this._vis.add(k);
        let q = tpCuadro(k); if (q.e === 'mal' && navigator.onLine && Date.now() - q.t > 15000) { _tpC.delete(k); q = tpCuadro(k); }
        if (q.e === 'baja') { bajan++; continue; } if (q.e === 'mal') { mal++; continue; }
        const bx = q.ox * esc - X0, by = q.oy * esc - Y0;
        for (const c of q.cs) {
          if (paso && c.z % paso) continue;
          if (c.x1 * esc + bx < 0 || c.x0 * esc + bx > w || c.y1 * esc + by < 0 || c.y0 * esc + by > h) continue;
          (c.z % 50 ? finas : maestras).push([c, bx, by]);
        }
      }
      const traza = (lista, ancho, color) => { if (!lista.length) return; g.beginPath();
        for (const [c, bx, by] of lista) { const p = c.p, n = p.length; let ux = p[0] * esc + bx, uy = p[1] * esc + by; g.moveTo(ux, uy);
          for (let i = 2; i < n; i += 2) { const x = p[i] * esc + bx, y = p[i + 1] * esc + by; if (i < n - 2 && Math.abs(x - ux) + Math.abs(y - uy) < 1.5) continue; g.lineTo(x, y); ux = x; uy = y; } }
        g.lineWidth = ancho; g.strokeStyle = color; g.lineJoin = 'round'; g.stroke(); };
      if (sat) { traza(maestras, 3.4, 'rgba(0,0,0,.45)'); traza(finas, .9, 'rgba(255,233,176,.8)'); traza(maestras, 1.8, '#ffb020'); }
      else { traza(finas, .8, 'rgba(138,84,28,.7)'); traza(maestras, 1.7, '#7a4310'); }
      // Cotas: una por curva maestra a la vista, sin amontonar (una por casilla de 110 px)
      if (z >= TOPO_ZMED) { const ocup = new Set(); g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const [c, bx, by] of maestras) { if (z < TOPO_ZFINO && c.z % 100) continue; const p = c.p, n = p.length >> 1;
          for (const f of [.5, .3, .7]) { const i = Math.floor(n * f) * 2, x = p[i] * esc + bx, y = p[i + 1] * esc + by; if (x < mx + 30 || x > w - mx - 30 || y < my + 20 || y > h - my - 20) continue;
            const kk = Math.floor(x / 110) + '_' + Math.floor(y / 110); if (ocup.has(kk)) break; ocup.add(kk); rot.push([x, y, topoCotaTxt(c.z)]); break; } }
        const giro = typeof mapRot === 'number' ? -mapRot * Math.PI / 180 : 0; // el mapa puede ir girado (rumbo arriba): las cotas se escriben derechas
        for (const [x, y, t] of rot) { const tw = g.measureText(t).width + 10; g.save(); g.translate(x, y); if (giro) g.rotate(giro);
          g.fillStyle = sat ? 'rgba(20,20,20,.82)' : 'rgba(255,255,255,.9)'; g.beginPath(); if (g.roundRect) g.roundRect(-tw / 2, -8, tw, 16, 8); else g.rect(-tw / 2, -8, tw, 16); g.fill();
          g.fillStyle = sat ? '#ffd27a' : '#6b3a0c'; g.fillText(t, 0, .5); g.restore(); } }
      this._n = finas.length + maestras.length; this._rot = rot.length;
      fin(bajan ? 'baja' : !hay ? 'nada' : mal && !this._n ? 'sin' : paso === 0 ? 'f' : paso === 50 ? 'm' : 'u');
    }
  });
  return new Capa();
}
/* Poner o quitar la capa según el permiso y lo elegido en «Capas». */
function topoAplicar() {
  if (typeof map === 'undefined' || !map || typeof L === 'undefined') return;
  const on = topoModo() !== 'no';
  if (on && !_tpCapa) { _tpCapa = tpCrearCapa(); _tpCapa.addTo(map); }
  else if (!on && _tpCapa) { map.removeLayer(_tpCapa); _tpCapa = null; _tpEstado = ''; }
  else if (_tpCapa) _tpCapa._pinta();
  topoChip();
}
function topoPoner(modo) { S.topo = TOPO_OPS.some(o => o[0] === modo) ? modo : 'no'; guardarAjustes(); topoAplicar(); }
/* El aviso sobre el mapa: qué curvas se ven o por qué no se ven. Al tocarlo abre «Capas» en Curvas de nivel. */
const TOPO_TXT = {lejos: 'Curvas: acérquese para verlas', baja: 'Curvas: cargando…', nada: 'Sin curvas de nivel en esta zona', sin: 'Sin señal: curvas no guardadas aquí', f: 'Curvas cada 0.1 m', m: 'Curvas cada 0.5 m', u: 'Curvas cada 1 m'};
function topoChip() {
  const el = $('chipTopo'); if (!el) return; const t = topoModo() === 'no' ? '' : TOPO_TXT[_tpEstado] || '';
  el.hidden = !t; if (t && el.textContent !== t) el.textContent = t; el.classList.toggle('aviso', _tpEstado === 'sin' || _tpEstado === 'nada');
}
/* Sin permiso: se apaga la capa y se borra lo que el teléfono había guardado. */
function topoSinPermiso() { topoAplicar(); _tpC.clear(); _tpIdx = null; if ('caches' in window) caches.delete(TOPO_CACHE).catch(() => {}); }
/* Guardar para usar sin señal las curvas de una caja (límites de Leaflet). Devuelve cuántos cuadros quedaron guardados. */
async function topoGuardarCaja(b) {
  if (!topoOk() || !b) return 0; let idx; try { idx = await topoIndice(); } catch (_) { return 0; }
  const cel = idx.cel, ks = [];
  for (let ix = Math.floor(b.getWest() / cel); ix <= Math.floor(b.getEast() / cel); ix++) for (let iy = Math.floor(b.getSouth() / cel); iy <= Math.floor(b.getNorth() / cel); iy++) if (idx.cuadros[`${ix}_${iy}`]) ks.push(`${ix}_${iy}`);
  let ok = 0; for (const k of ks) { try { await tpBaja(`c_${k}.json`, idx.v); ok++; } catch (_) {} }
  return ok;
}
const topoGuardarFinca = finca => typeof mfCajaFinca === 'function' ? topoGuardarCaja(mfCajaFinca(finca)) : Promise.resolve(0);
