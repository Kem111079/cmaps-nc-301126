/* CASUR Maps · GPS, detección de lote, visita/recorrido unificados, lista del día, pantalla encendida y mapas sin señal. */
'use strict';
const PERFILES = {
  preciso: {txt: 'Punto fijo', radio: 25, autoAcc: 10, empate: 8, estables: 2, rapido: 2.5},
  campo: {txt: 'Caminando', radio: 50, autoAcc: 22, empate: 12, estables: 3, rapido: 4.0},
  vehiculo: {txt: 'Vehículo', radio: 75, autoAcc: 30, empate: 18, estables: 3, rapido: 5.5}
};
const FIJADO_KEY = 'casur_maps_fijado_v2', LISTA_KEY = 'casur_maps_lista_v2', LISTA_FECHA_KEY = 'casur_maps_lista_fecha_v2', AVISO_UBIC_KEY = 'casur_maps_aviso_ubicacion_v1';
/* bloqueado: el navegador negó la ubicación · inicioT: cuándo se pidió el GPS · utilT: última lectura útil (±40 m)
   fueraN / salio / descartado: salida del lote que abrió el GPS y tarjeta que el usuario cerró a mano. */
const GPS = {watch: null, fix: null, siguiendo: true, lote: '', autoSel: '', cands: [], fijado: leerLS(FIJADO_KEY, ''), marcador: null, circulo: null, rumbo: null, candKey: '', candN: 0, estado: 'apagado', detalle: '',
  bloqueado: false, inicioT: 0, utilT: 0, fueraN: 0, salio: '', descartado: ''};
/* Límites de una lectura válida para la visita: más rápido o más impreciso que esto es un salto del GPS. */
const VEL_MAX = 120 / 3.6, ACC_MAX = 40;
let tileErrores = 0, capaRuta = null, rutaLinea = null;

function gpsIcono() {
  const h = Number.isFinite(GPS.rumbo) ? GPS.rumbo : null;
  // El icono vive dentro del mapa girado: su giro es el rumbo real y la pantalla lo muestra relativo al mapa.
  return L.divIcon({className: 'gps-ico', html: `<div class="gps-flecha${h === null ? ' sin-rumbo' : ''}" style="transform:rotate(${h || 0}deg)"><span></span></div>`, iconSize: [36, 36], iconAnchor: [18, 18]});
}
function gpsBoton() {
  if (GPS.watch === null) return iniciarGps();
  if (GPS.fix) { GPS.siguiendo = true; panorama = null; pintarPanorama(); map.setView([GPS.fix.lat, GPS.fix.lng], Math.max(map.getZoom(), 17)); GPS.centro = {lat: GPS.fix.lat, lng: GPS.fix.lng}; orientar(true); pintarGpsBtn(); }
}
/* Rumbo arriba: con seguimiento activo el mapa gira para que el sentido de avance quede hacia arriba. */
/* Giro del mapa (rumbo arriba). El mapa solo gira con avance real y sostenido, usando el rumbo del tramo
   recorrido y no el de cada lectura, que a baja velocidad es ruidoso. La flecha azul sí muestra el rumbo al instante. */
const GIRO = {
  suave: {vMin: 1.7, base: 13, banda: 12, cada: 2000, accMax: 20, dur: '1s', centrar: 4},
  normal: {vMin: 0.8, base: 5, banda: 5, cada: 900, accMax: 35, dur: '.6s', centrar: 0},
  brujula: {vMin: 1.7, base: 13, banda: 12, cada: 2000, accMax: 20, dur: '.25s', centrar: 0}
};
const giroCfg = () => VUELO.on ? GIRO_VUELO : GIRO[S.giro] || GIRO.suave;
function aplicarGiroCss() { $('map').style.setProperty('--giro-dur', giroCfg().dur); }
function orientar(forzar = false) {
  if (S.giro === 'brujula' && !VUELO.on) { if (BRUJ.h !== null) girarMapa(-BRUJ.h); return; } // gira con el sensor del teléfono
  if (S.giro === 'sin') return; // norte arriba: respeta el giro que el usuario haya hecho a mano
  if (GPS.watch === null) { girarMapa(0); return; }
  if (!GPS.siguiendo || !Number.isFinite(GPS.curso)) return;
  const G = giroCfg(), ahora = Date.now(), dif = Math.abs((((-GPS.curso) - mapRot + 540) % 360) - 180);
  if (!forzar && (GPS.movN < 2 || dif < G.banda || ahora - (GPS.giroT || 0) < G.cada)) return;
  GPS.giroT = ahora; girarMapa(-GPS.curso);
}
function rumboEntre(a, b) {
  const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
/* Botón de la brújula: Norte arriba → Brújula (norte magnético) → Rumbo del GPS → Norte arriba.
   Con norte arriba el mapa se puede girar a mano con dos dedos; si está girado, el primer toque lo devuelve al norte. */
const girado = () => { const n = ((mapRot % 360) + 360) % 360; return Math.min(n, 360 - n) > 1; };
function alternarOrientacion() {
  if (S.giro === 'sin' && girado()) { girarMapa(0); pintarBrujula(); return; }
  ponerGiro(S.giro === 'sin' ? 'brujula' : S.giro === 'brujula' ? (S.giroPrev || 'suave') : 'sin');
}
async function ponerGiro(modo, avisar = true) {
  if (modo === 'brujula' && !await iniciarBrujula()) {
    toast('La brújula del teléfono no está disponible (sin sensor o sin permiso). Se queda norte arriba.', {tipo: 'mal'}); modo = 'sin';
  }
  if (modo !== 'brujula') detenerBrujula();
  if (modo === 'suave' || modo === 'normal') S.giroPrev = modo;
  S.giro = modo; S.orientacion = modo === 'sin' ? 'norte' : 'rumbo'; guardarAjustes(); aplicarGiroCss();
  if (modo === 'sin') girarMapa(0); else orientar(true);
  pintarBrujula();
  const sel = $('ajGiro'); if (sel && sel.value !== modo) { sel.value = modo; sel.dispatchEvent(new Event('change')); }
  if (avisar) toast(modo === 'sin' ? 'Norte arriba. Gire el mapa con dos dedos; toque la brújula para volver al norte.'
    : modo === 'brujula' ? 'Brújula: el mapa gira con el teléfono (norte magnético).' : 'Rumbo del GPS: el mapa gira según su avance.');
}
function pintarBrujula() {
  const b = $('btnBrujula'); if (!b) return;
  b.classList.toggle('rumbo', S.giro !== 'sin' && S.giro !== 'brujula'); b.classList.toggle('mag', S.giro === 'brujula');
  b.dataset.et = S.giro === 'brujula' ? 'MAG' : S.giro === 'sin' ? '' : 'GPS';
  b.querySelector('svg').style.transform = `rotate(${mapRot.toFixed(1)}deg)`;
  b.setAttribute('aria-label', S.giro === 'brujula' ? 'Brújula activa (norte magnético). Tocar para rumbo del GPS'
    : S.giro === 'sin' ? (girado() ? 'Mapa girado a mano. Tocar para norte arriba' : 'Norte arriba. Tocar para brújula') : 'Rumbo del GPS activo. Tocar para norte arriba');
}
/* ── Brújula del teléfono (norte magnético): el mapa gira con el teléfono aunque esté detenido.
   iPhone: webkitCompassHeading (pide permiso con un toque). Android: orientación absoluta (sin permiso). ── */
const BRUJ = {on: false, h: null, ev: '', t: 0};
async function iniciarBrujula() {
  if (BRUJ.on) return true;
  const D = window.DeviceOrientationEvent; if (!D) return false;
  // iPhone pide el permiso; otros navegadores también exponen la función aunque no la necesiten: si llegan lecturas, sirve.
  if (typeof D.requestPermission === 'function') { try { await D.requestPermission(); } catch (_) {} }
  BRUJ.ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  BRUJ.h = null; window.addEventListener(BRUJ.ev, alBrujula); BRUJ.on = true;
  for (let i = 0; i < 30 && BRUJ.h === null; i++) await new Promise(r => setTimeout(r, 100)); // hasta 3 s por la primera lectura
  if (BRUJ.h === null) { detenerBrujula(); return false; }
  return true;
}
function detenerBrujula() { if (BRUJ.on) window.removeEventListener(BRUJ.ev, alBrujula); BRUJ.on = false; BRUJ.h = null; }
function alBrujula(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
  else if ((e.absolute || BRUJ.ev === 'deviceorientationabsolute') && typeof e.alpha === 'number') h = 360 - e.alpha;
  if (h === null || !Number.isFinite(h)) return;
  const giroPant = screen.orientation && Number.isFinite(screen.orientation.angle) ? screen.orientation.angle : Number(window.orientation) || 0;
  h = (h + giroPant + 360) % 360;
  BRUJ.h = BRUJ.h === null ? h : (BRUJ.h + ((((h - BRUJ.h) % 360) + 540) % 360 - 180) * 0.3 + 360) % 360; // suavizado
  const ahora = Date.now();
  if (S.giro !== 'brujula' || VUELO.on || ahora - BRUJ.t < 120) return;
  if (Math.abs(((((-BRUJ.h) - mapRot) % 360) + 540) % 360 - 180) < 2) return;
  BRUJ.t = ahora; girarMapa(-BRUJ.h);
}
/* Al abrir la app con la brújula elegida: Android arranca solo; el iPhone necesita un toque para dar el permiso. */
function arrancarBrujula() {
  if (S.giro !== 'brujula') return;
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') document.addEventListener('touchend', () => iniciarBrujula().then(ok => { if (ok) orientar(true); }), {once: true});
  else iniciarBrujula().then(ok => { if (ok) orientar(true); });
}
function iniciarGps(seguir = true, auto = false) {
  if (!navigator.geolocation) { toast('Este navegador no tiene GPS.', {tipo: 'mal'}); return; }
  if (GPS.watch !== null) return;
  GPS.siguiendo = seguir; GPS.estado = 'buscando'; GPS.detalle = 'Buscando señal GPS…'; GPS.inicioT = Date.now(); pintarGpsChip(); pintarGpsBtn();
  GPS.watch = navigator.geolocation.watchPosition(alPosicion, e => {
    GPS.estado = 'error'; GPS.detalle = e.code === 1 ? 'Permiso de ubicación denegado' : 'GPS sin señal'; pintarGpsChip();
    if (e.code === 1) { GPS.bloqueado = true; const sinVisita = descartarVisitaNueva(); detenerGps(); ubicacionBloqueada(auto, sinVisita); }
  }, {enableHighAccuracy: true, maximumAge: 1000, timeout: 20000});
  revisarGpsVisita(); if (VISITA) pintarProgreso(); // el chip de la visita deja de decir «GPS apagado»
}
function detenerGps() {
  if (GPS.watch !== null) navigator.geolocation.clearWatch(GPS.watch);
  GPS.watch = null; GPS.fix = null; GPS.ancla = null; GPS.curso = null; GPS.movN = 0; GPS.centro = null; GPS.lote = ''; GPS.cands = []; GPS.estado = 'apagado'; GPS.fueraN = 0;
  if (GPS.marcador) { GPS.marcador.remove(); GPS.circulo.remove(); GPS.marcador = GPS.circulo = null; }
  if (S.giro !== 'sin' && S.giro !== 'brujula') girarMapa(0); pintarGpsChip(); pintarGpsBtn(); revisarGpsVisita();
}
/* «Detener GPS» desde la hoja del GPS: con una visita en curso, pide confirmar porque la visita deja de grabar. */
async function pedirDetenerGps() {
  if (VISITA && !await preguntar('¿Detener el GPS?', 'La visita en curso dejará de grabar la ruta, la distancia y los lotes hasta que vuelva a activar el GPS.', 'Detener GPS', 'Seguir grabando')) return;
  if (!VISITA && typeof agActivo === 'function' && agActivo() && !await preguntar('¿Detener el GPS?', 'La medición del área dejará de sumar puntos hasta que vuelva a activar el GPS.', 'Detener GPS', 'Seguir midiendo')) return;
  detenerGps();
}
async function permisoUbicacion() {
  try { return (await navigator.permissions.query({name: 'geolocation'})).state; } catch (_) { return ''; }
}

/* ── Ubicación bloqueada por el navegador ──
   Al tocar GPS o al iniciar una visita se abren los pasos para activarla. Al abrir la app (GPS automático) se avisa
   una sola vez; después, el botón GPS queda tachado y al tocarlo se ven los mismos pasos. */
let _visitaNueva = '', _reintento = false;
/* Una visita recién iniciada que nunca tuvo GPS no se guarda: sin ubicación no hay ruta ni lotes visitados. */
function descartarVisitaNueva() {
  if (!VISITA || VISITA.id !== _visitaNueva || VISITA.pts.length) return false;
  VISITA = null; _visitaNueva = ''; kvSet('visita_activa', null); soltarPantalla(); dibujarRuta(null); pintarProgreso();
  if (document.body.dataset.tab === 'visita') renderVisita();
  return true;
}
function ubicacionBloqueada(auto, sinVisita = false) {
  let motivo = '';
  if (sinVisita) motivo = 'La visita no se inició: hace falta la ubicación para grabar la ruta y los lotes visitados.';
  else if (_reintento) motivo = 'La ubicación sigue bloqueada. Revise los pasos y vuelva a intentarlo.';
  _reintento = false; pintarGpsBtn();
  if (!auto || motivo) { abrirAyudaUbicacion(motivo); return; }
  if (leerLS(AVISO_UBIC_KEY, false)) return;
  escribirLS(AVISO_UBIC_KEY, true);
  toast('Ubicación bloqueada: el GPS y las visitas no funcionan.', {tipo: 'mal', fijo: true, clave: 'ubicacion', accion: 'Cómo activarla', alAccion: () => abrirAyudaUbicacion()});
}
function abrirAyudaUbicacion(motivo = '') {
  quitarAviso('ubicacion');
  abrirHoja('Activar la ubicación', `
    ${motivo ? `<div class="nota est-mal">${esc(motivo)}</div>` : ''}
    <p class="pie">El navegador no le da la ubicación a CASUR Maps. Actívela así y luego toque <b>Reintentar</b>.</p>
    <h4>Android (Chrome)</h4>
    <ol class="pasos">
      <li>Toque el icono a la izquierda de la dirección (candado o ajustes) › <b>Permisos</b> › <b>Ubicación</b> › <b>Permitir</b>.</li>
      <li>Si abre CASUR Maps desde el icono instalado: en Chrome, <b>⋮</b> › <b>Configuración</b> › <b>Configuración de sitios</b> › <b>Ubicación</b>, y quite CASUR Maps de «Bloqueados».</li>
      <li>Revise que la ubicación del teléfono esté encendida en el panel de accesos rápidos.</li>
    </ol>
    <h4>iPhone (Safari)</h4>
    <ol class="pasos">
      <li><b>Ajustes</b> › <b>Privacidad y seguridad</b> › <b>Localización</b>: encendida, y <b>Sitios web de Safari</b> en «Al usar la app».</li>
      <li>En Safari, toque <b>aA</b> junto a la dirección › <b>Configuración del sitio web</b> › <b>Ubicación</b> › <b>Permitir</b>.</li>
    </ol>
    <div class="acciones"><button type="button" class="btn pri" onclick="cerrarHoja();reintentarUbicacion()">${ico('pin')} Reintentar</button><button type="button" class="btn ter" onclick="cerrarHoja()">Ahora no</button></div>`);
}
function reintentarUbicacion() { _reintento = true; quitarAviso('ubicacion'); if (GPS.watch === null) iniciarGps(); }
function quitarAviso(clave) { const box = $('toasts'), t = box && [...box.children].find(x => x.dataset.clave === clave); if (t) t.remove(); }
// Si el usuario permite la ubicación desde los ajustes del navegador, el GPS vuelve solo (con visita en curso o GPS automático).
try {
  navigator.permissions.query({name: 'geolocation'}).then(p => {
    p.addEventListener('change', () => {
      if (p.state !== 'granted' || !GPS.bloqueado) return;
      GPS.bloqueado = false; quitarAviso('ubicacion'); pintarGpsBtn();
      if (GPS.watch === null && (VISITA || S.gpsAuto)) iniciarGps(true, true);
    });
  }).catch(() => {});
} catch (_) {}
function alPosicion(pos) {
  const c = pos.coords, lat = c.latitude, lng = c.longitude, acc = Math.round(c.accuracy || 0), t = pos.timestamp || Date.now(), prev = GPS.fix;
  let v = Number.isFinite(c.speed) && c.speed !== null ? c.speed : null;
  // Sin velocidad del equipo se estima con la lectura anterior, solo si ambas son precisas; un salto no se muestra como velocidad.
  if (v === null && prev && acc <= ACC_MAX && prev.acc <= ACC_MAX) v = haversineM(prev.lng, prev.lat, lng, lat) / Math.max((t - prev.t) / 1000, 0.5);
  const vCruda = v !== null && v <= VEL_MAX_VUELO ? v : null; // para detectar un vuelo aunque en tierra se descarte como salto
  if (v !== null && v > (VUELO.on ? VEL_MAX_VUELO : VEL_MAX)) v = null;
  if (acc <= ACC_MAX) GPS.utilT = Date.now();
  GPS.bloqueado = false;
  let h = Number.isFinite(c.heading) && c.heading !== null && c.heading >= 0 ? c.heading : null;
  if (h === null && prev && haversineM(prev.lng, prev.lat, lng, lat) >= 3) {
    const r = Math.PI / 180, y = Math.sin((lng - prev.lng) * r) * Math.cos(lat * r), x = Math.cos(prev.lat * r) * Math.sin(lat * r) - Math.sin(prev.lat * r) * Math.cos(lat * r) * Math.cos((lng - prev.lng) * r);
    h = (Math.atan2(y, x) / r + 360) % 360;
  }
  if (h !== null) { const d = Number.isFinite(GPS.rumbo) ? ((h - GPS.rumbo + 540) % 360) - 180 : 0; GPS.rumbo = Number.isFinite(GPS.rumbo) ? (Math.abs(d) < 3 ? GPS.rumbo : (GPS.rumbo + d * .3 + 360) % 360) : h; }
  const primera = !GPS.fix, G = giroCfg(), aqui = {lat, lng};
  GPS.fix = {lat, lng, acc, v, t, reloj: Date.now()};
  if (typeof medTick === 'function') medTick(); // Calidad: medir la muestra con GPS
  if (typeof plTick === 'function') plTick(); // Calidad: punto del plan de muestreo más cercano
  if (typeof agTick === 'function') agTick(); // Mapa: medir un área caminando
  // Rumbo estable para el mapa: se recalcula cada vez que se avanza la distancia base con buena precisión.
  GPS.movN = v !== null && v >= G.vMin ? (GPS.movN || 0) + 1 : 0;
  if (acc <= G.accMax) {
    if (!GPS.ancla) GPS.ancla = aqui;
    else if (haversineM(GPS.ancla.lng, GPS.ancla.lat, lng, lat) >= G.base) { GPS.curso = rumboEntre(GPS.ancla, aqui); GPS.ancla = aqui; }
  }
  if (!GPS.marcador) {
    GPS.circulo = L.circle([lat, lng], {radius: acc, color: '#0a66ff', weight: 1, fillOpacity: .08, interactive: false}).addTo(map);
    GPS.marcador = L.marker([lat, lng], {icon: gpsIcono(), interactive: false, zIndexOffset: 1000}).addTo(map);
  } else { GPS.marcador.setLatLng([lat, lng]); GPS.marcador.setIcon(gpsIcono()); GPS.circulo.setLatLng([lat, lng]); GPS.circulo.setRadius(acc); }
  // Solo la primera lectura acerca el mapa; después se respeta el zoom elegido (por ejemplo, la vista de alrededores).
  // El mapa se recentra solo al avanzar unos metros, con desplazamiento suave: quieto, no tiembla con el ruido del GPS.
  vueloLectura(c, vCruda);
  if (VUELO.on) { if (GPS.siguiendo) vueloSeguir(lat, lng, v, primera); orientar(); vueloLote(lng, lat); vueloGrabar(lat, lng, v, acc, t); pintarVueloHud(); pintarGpsChip(); pintarGpsBtn(); return; }
  if (GPS.siguiendo) {
    if (primera) { map.setView([lat, lng], Math.max(map.getZoom(), 17)); GPS.centro = aqui; }
    else if (!GPS.centro || haversineM(GPS.centro.lng, GPS.centro.lat, lng, lat) >= G.centrar) { map.panTo([lat, lng], {animate: true, duration: .9, easeLinearity: .6}); GPS.centro = aqui; }
  }
  orientar();
  const cands = detectarLote();
  revisarSalidaLote(cands);
  visitaPunto(cands);
  if (typeof revisarDestino === 'function') revisarDestino(); // el lote elegido a mano en la Bitácora caduca al entrar a otro lote
  pintarGpsChip(); pintarGpsBtn(); revisarGpsVisita();
  if (typeof calGeoTick === 'function') calGeoTick(); // Calidad: dentro o fuera del lote
}

/* Devuelve los lotes cercanos (uno por código). Confirma el lote solo con precisión suficiente y lecturas estables. */
function detectarLote() {
  const P = PERFILES[S.gpsPerfil] || PERFILES.vehiculo, {lat, lng, acc, v} = GPS.fix;
  const porLote = new Map();
  cercanos(lng, lat, Math.max(P.radio, Math.min(120, acc + P.empate))).forEach(c => { const x = porLote.get(c.cod); if (!x || c.d < x.d) porLote.set(c.cod, c); });
  const cands = [...porLote.values()].sort((a, b) => a.d - b.d), dentro = cands.filter(c => c.inside), rapido = v !== null && v > P.rapido;
  GPS.cands = cands.slice(0, 6);
  if (dentro.length === 1) {
    const c = dentro[0], otros = cands.filter(o => o.cod !== c.cod && o.d <= Math.max(P.empate, Math.min(45, acc + 3)));
    if (acc <= P.autoAcc && !rapido && !otros.length) {
      if (c.cod === GPS.candKey) GPS.candN++; else { GPS.candKey = c.cod; GPS.candN = 1; }
      if (GPS.candN >= P.estables) { GPS.estado = 'dentro'; GPS.detalle = `En lote ${c.cod}`; confirmarLoteGps(c); }
      else { GPS.estado = 'confirmando'; GPS.detalle = `Confirmando ${c.cod}…`; }
    } else { GPS.candKey = ''; GPS.candN = 0; GPS.estado = 'probable'; GPS.detalle = `Probable ${c.cod}` + (rapido ? ' · en movimiento' : otros.length ? ' · borde' : ''); }
  } else {
    GPS.candKey = ''; GPS.candN = 0;
    if (dentro.length > 1 || cands.length > 1 && cands[1].d <= cands[0].d + P.empate) { GPS.estado = 'varios'; GPS.detalle = `${Math.min(cands.length, 6)} lotes cerca · elija`; }
    else if (cands.length) { GPS.estado = 'cerca'; GPS.detalle = `A ${Math.round(cands[0].d)} m de ${cands[0].cod}`; }
    else { GPS.estado = 'fuera'; GPS.detalle = 'Fuera de lotes'; }
  }
  return cands;
}
function confirmarLoteGps(c) {
  if (GPS.lote !== c.cod) { GPS.lote = c.cod; if (GPS.descartado !== c.cod) GPS.descartado = ''; vibrar(70); }
  if (GPS.fijado && GPS.fijado !== c.cod) { GPS.detalle = `Fijado ${GPS.fijado} · GPS en ${c.cod}`; return; }
  // No pisa una selección manual: solo actualiza la tarjeta si está vacía o si la puso el GPS.
  // Si el usuario cerró la tarjeta de este lote, no se vuelve a abrir hasta que entre a otro.
  if ((!selCod || selCod === GPS.autoSel) && selCod !== c.cod && GPS.descartado !== c.cod && document.body.dataset.tab === 'mapa' && !medir.modo && !(typeof AG !== 'undefined' && AG.est) && !$('hoja').classList.contains('abierta')) {
    GPS.autoSel = c.cod; GPS.salio = ''; seleccionarLote(c.cod, {gps: true, feat: c.f, full: false});
  }
}
/* Salida del lote: tras 3 lecturas precisas fuera del lote del GPS, ese lote deja de ser «el lote donde está».
   Si la tarjeta la abrió el GPS, se cierra; si el usuario la amplió para leerla (o está en otra pantalla), se queda
   con el aviso «Ya no está en este lote». Una selección manual o un lote fijado no se tocan. */
function revisarSalidaLote(cands) {
  const cod = GPS.lote || GPS.autoSel;
  if (!cod || GPS.fix.acc > ACC_MAX) return;
  if (cands.some(c => c.inside && c.cod === cod)) {
    GPS.fueraN = 0;
    if (GPS.salio === cod) { GPS.salio = ''; if (selCod === cod) renderCard(); }
    return;
  }
  if (++GPS.fueraN < 3 || GPS.estado === 'confirmando') return; // entrando a otro lote: esa tarjeta reemplazará a esta
  GPS.fueraN = 0; GPS.descartado = '';
  if (GPS.lote === cod) GPS.lote = '';
  if (!selCod || selCod !== GPS.autoSel || selCod !== cod) { if (selCod !== GPS.autoSel) GPS.autoSel = ''; return; }
  if (GPS.fijado === cod || GPS.salio === cod) return;
  if (cardFull || document.body.dataset.tab !== 'mapa' || medir.modo || $('hoja').classList.contains('abierta')) { GPS.salio = cod; renderCard(); return; }
  cerrarCard(); GPS.autoSel = ''; GPS.descartado = '';
}
function fijarLote(cod) {
  GPS.fijado = GPS.fijado === cod ? '' : cod; escribirLS(FIJADO_KEY, GPS.fijado);
  toast(GPS.fijado ? `Lote ${cod} fijado: el GPS no cambiará la tarjeta.` : 'Lote liberado.'); renderCard(); pintarGpsChip();
}
function pintarGpsBtn() {
  const b = $('btnGps'); if (!b) return;
  const bloq = GPS.watch === null && GPS.bloqueado;
  b.className = 'fab ' + (GPS.watch === null ? 'apagado' : GPS.siguiendo ? 'siguiendo' : 'activo') + (bloq ? ' bloqueado' : '');
  b.setAttribute('aria-label', bloq ? 'Ubicación bloqueada. Tocar para ver cómo activarla' : GPS.watch === null ? 'Activar GPS' : 'Centrar en mi posición');
}
function pintarGpsChip() {
  const el = $('chipGps'); if (!el) return;
  if (GPS.estado === 'apagado') { el.hidden = true; return; }
  el.hidden = false;
  const cls = {dentro: 'bien', confirmando: 'medio', probable: 'medio', varios: 'medio', cerca: 'neutro', fuera: 'neutro', error: 'mal', buscando: 'neutro'}[GPS.estado] || 'neutro';
  el.className = 'chip-gps est-' + cls;
  el.innerHTML = `<b>${esc(GPS.detalle)}</b>` + (GPS.fix ? `<small>±${GPS.fix.acc} m${GPS.fix.v !== null && GPS.fix.v > .8 ? ' · ' + (GPS.fix.v * 3.6).toFixed(0) + ' km/h' : ''}</small>` : '');
}
function abrirGps() {
  const f = GPS.fix, P = PERFILES[S.gpsPerfil] || PERFILES.vehiculo;
  const lista = GPS.cands.length ? GPS.cands.map(c => `<button type="button" onclick="cerrarHoja();GPS.autoSel='${esc(c.cod)}';seleccionarLote('${esc(c.cod)}',{gps:true})"><b>${esc(c.cod)}</b><span>${esc((LOTES[c.cod] || {}).hac || '')}</span><i class="chip ${c.inside ? 'est-bien' : 'est-neutro'}">${c.inside ? 'dentro' : Math.round(c.d) + ' m'}</i></button>`).join('') : '<p class="vacio">Sin lotes en el radio de búsqueda.</p>';
  abrirHoja('GPS', `
    <div class="cifras c4">${cifra('Precisión', f ? '±' + f.acc + ' m' : '—')}${cifra('Velocidad', f && f.v !== null ? (f.v * 3.6).toFixed(0) + ' km/h' : '—')}${cifra('Rumbo', Number.isFinite(GPS.rumbo) ? Math.round(GPS.rumbo) + '°' : '—')}${cifra('Perfil', P.txt)}</div>
    ${f && f.acc > 30 ? '<div class="nota est-medio">Precisión baja: elija el lote de la lista o fíjelo desde la tarjeta.</div>' : ''}
    <h4>Lotes cercanos</h4><div class="lista-lotes">${lista}</div>
    <div class="acciones"><button type="button" class="btn ter" onclick="cerrarHoja();pedirDetenerGps()">${ico('stop')} Detener GPS</button>${GPS.fijado ? `<button type="button" class="btn sec" onclick="fijarLote(GPS.fijado);cerrarHoja()">${ico('unlock')} Liberar ${esc(GPS.fijado)}</button>` : ''}</div>`);
}

/* ── Visita de campo (une "visita" y "recorrido"): ruta, distancia y lotes realmente pisados ── */
let VISITA = null, VISITAS = [];
async function cargarVisitas() {
  VISITAS = await kvGet('visitas', null);
  if (!VISITAS) { // migra una sola vez las visitas guardadas por versiones anteriores
    VISITAS = leerLS('casur_maps_visitas_v10', []).map(v => ({id: v.id, inicio: v.start, fin: v.end, dist: v.distance_m || 0,
      pts: (v.points || []).map(p => ({t: p.t, lat: p.lat, lng: p.lng, acc: p.acc, cod: p.codlote || ''})),
      lotes: Object.fromEntries(Object.keys(v.lots || {}).map(c => [c, {seg: 0, cerca: 0, visitado: true}]))}));
    await kvSet('visitas', VISITAS);
  }
  if (VISITAS.some(v => !v.compacta && v.fin && Date.now() - new Date(v.fin) > COMPACTAR_MS)) { VISITAS = VISITAS.map(compactarVisita); await kvSet('visitas', VISITAS); }
  VISITA = await kvGet('visita_activa', null);
  pintarProgreso();
  // La visita guardada se reanuda con el GPS encendido (iniciar() lo activa aunque el GPS automático esté apagado).
  if (VISITA) { dibujarRuta(VISITA); pedirPantalla(); toast('Visita en curso: se sigue grabando.', {accion: 'Ver', alAccion: () => mostrarTab('visita')}); }
}
/* Las visitas de hace más de 60 días guardan la ruta con un punto cada 10 m (más los cortes): el mapa se ve igual
   y el archivo de visitas no crece sin fin. Distancia, lotes, tiempos y cumplimiento no cambian. */
const COMPACTAR_MS = 60 * 864e5;
function compactarVisita(v) {
  if (v.compacta || !v.fin || Date.now() - new Date(v.fin) <= COMPACTAR_MS) return v;
  const pts = v.pts || [], out = [];
  pts.forEach((p, i) => { const u = out[out.length - 1]; if (!u || p.corte || i === pts.length - 1 || haversineM(u.lng, u.lat, p.lng, p.lat) >= 10 || p.cod !== u.cod) out.push(p); });
  return Object.assign({}, v, {pts: out, compacta: true});
}
/* La visita exige GPS: con la ubicación bloqueada no se crea y se muestran los pasos para activarla. */
async function iniciarVisita() {
  if (VISITA) return;
  if (!navigator.geolocation) { toast('Este navegador no tiene GPS: no se puede grabar la visita.', {tipo: 'mal'}); return; }
  if (await permisoUbicacion() === 'denied') { GPS.bloqueado = true; pintarGpsBtn(); abrirAyudaUbicacion('Para iniciar la visita hace falta la ubicación: con ella se graban la ruta y los lotes visitados.'); return; }
  if (VISITA) return;
  const reinicio = listaNuevoDia();
  VISITA = {id: 'VIS-' + Date.now(), inicio: new Date().toISOString(), fin: null, pts: [], lotes: {}, dist: 0, tecnico: S.tecnico || ''};
  _visitaNueva = VISITA.id; _salto = null; _guardadoT = Date.now();
  // Con el GPS ya encendido y una lectura reciente y precisa, esa lectura es el primer punto de la visita
  // (quieto, algunos equipos no vuelven a enviar lecturas) y la cuenta de 30 s sin señal empieza ahora.
  if (GPS.watch !== null) { GPS.inicioT = Date.now(); const f = GPS.fix; if (f && Date.now() - (f.reloj || 0) < 10000 && f.acc <= ACC_MAX) { GPS.utilT = Date.now(); visitaPunto(GPS.cands); } }
  kvSet('visita_activa', VISITA); iniciarGps(); pedirPantalla(); dibujarRuta(VISITA); renderVisita(); pintarProgreso(); confirmar('Visita iniciada');
  if (reinicio) toast(`Lista del día reiniciada: ${LISTA.length} lote${LISTA.length === 1 ? '' : 's'} por visitar.`);
}
/* Finalizar pide confirmar con el resumen; después queda unos segundos «Deshacer» para seguir grabando la misma visita. */
async function pedirFinalizarVisita() {
  if (!VISITA) return;
  const v = VISITA, total = LISTA.length, hechos = LISTA.filter(x => x.hecho).length, n = lotesVisitados(v).length;
  const res = `${total ? `${hechos} de ${total} lotes de la lista` : `${n} lote${n === 1 ? '' : 's'} visitado${n === 1 ? '' : 's'}`} · ${fmtDur(Date.now() - new Date(v.inicio))} · ${fmtDist(v.dist)}.`;
  if (!await preguntar('¿Finalizar la visita?', res + ' Se dejará de grabar la ruta.', 'Finalizar', 'Seguir grabando')) return;
  if (VISITA === v) finalizarVisita();
}
async function finalizarVisita() {
  if (!VISITA) return;
  VISITA.fin = new Date().toISOString(); VISITA.plan = LISTA.map(x => ({cod: x.cod, hecho: !!x.hecho})); VISITAS.push(VISITA);
  // Solo se da por finalizada si quedó guardada: si falla (memoria llena), la visita sigue abierta y nada se pierde.
  if (!await kvSet('visitas', VISITAS)) {
    VISITAS.pop(); VISITA.fin = null; delete VISITA.plan; kvSet('visita_activa', VISITA);
    toast('No se pudo guardar la visita: la memoria del teléfono está llena. Sigue abierta; libere espacio (fotos o visitas viejas) y vuelva a finalizar.', {tipo: 'mal', accion: 'Reintentar', alAccion: finalizarVisita});
    return;
  }
  await kvSet('visita_activa', null);
  const v = VISITA; VISITA = null; _visitaNueva = ''; pintarProgreso(); revisarGpsVisita(); soltarPantalla(); dibujarRuta(null); renderVisita(); if (selCod) renderCard();
  cierreVisita(v);
  toast('Visita finalizada.', {tipo: 'bien', accion: 'Deshacer', ms: 8000, alAccion: () => reanudarVisita(v.id)});
}
async function reanudarVisita(id) {
  const v = VISITAS.find(x => x.id === id); if (VISITA || !v) return;
  if (!await kvSet('visita_activa', Object.assign({}, v, {fin: null, plan: undefined}))) { toast('No se pudo reanudar la visita (memoria llena).', {tipo: 'mal'}); return; }
  VISITAS = VISITAS.filter(x => x !== v); v.fin = null; delete v.plan; VISITA = v; _salto = null; _guardadoT = Date.now();
  await kvSet('visitas', VISITAS);
  if ($('hoja').classList.contains('abierta') && $('hojaTitulo').textContent === 'Visita finalizada') cerrarHoja();
  iniciarGps(); pedirPantalla(); dibujarRuta(VISITA); pintarProgreso(); revisarGpsVisita(); if (document.body.dataset.tab === 'visita') renderVisita(); if (selCod) renderCard();
  toast('Visita reanudada: se sigue grabando.', {tipo: 'bien'});
}
const lotesVisitados = v => Object.keys(v.lotes || {}).filter(c => v.lotes[c].visitado);
/* Filtro de saltos: una lectura con precisión peor de 40 m, o que implique más de 120 km/h desde el último punto,
   no suma distancia, ni tiempo en lotes, ni entra en la ruta. Si 3 lecturas seguidas coinciden en la nueva posición
   (el punto malo era el anterior, o se recuperó la señal lejos), la ruta sigue desde ahí con un corte, sin sumar el tramo. */
let _salto = null, _guardadoT = 0, _avisoMemoria = false;
const HUECO_S = 90, HUECO_M = 60; // más de 90 s sin lecturas y más de 60 m de distancia = hueco (no un rato quieto)
const velEntre = (a, b) => haversineM(a.lng, a.lat, b.lng, b.lat) / Math.max((b.ms - a.ms) / 1000, 1);
function visitaPunto(cands) {
  if (!VISITA) return;
  const f = GPS.fix, ult = VISITA.pts[VISITA.pts.length - 1], dt = ult ? (f.t - ult.ms) / 1000 : 3;
  if (ult && dt < 3) return;
  if (f.acc > ACC_MAX) { VISITA.descartados = (VISITA.descartados || 0) + 1; return; }
  const aqui = {lat: f.lat, lng: f.lng, ms: f.t};
  let corte = false;
  const dHueco = ult ? haversineM(ult.lng, ult.lat, f.lng, f.lat) : 0;
  if (ult && dt > HUECO_S && dHueco > HUECO_M) {
    // Pantalla apagada o GPS pausado: no se sabe por dónde se fue. La ruta se corta y ese tramo no suma distancia.
    const h = VISITA.huecos || (VISITA.huecos = {n: 0, ms: 0, m: 0}); h.n++; h.ms += dt * 1000; h.m += Math.round(dHueco);
    corte = true; _salto = null;
  } else if (ult) {
    if (velEntre(ult, aqui) > VEL_MAX) {
      _salto = _salto && velEntre(_salto, aqui) <= VEL_MAX ? Object.assign(aqui, {n: _salto.n + 1}) : Object.assign(aqui, {n: 1});
      VISITA.saltos = (VISITA.saltos || 0) + 1;
      if (_salto.n < 3) return;
      corte = true; _salto = null;
    } else {
      _salto = null;
      const d = haversineM(ult.lng, ult.lat, f.lng, f.lat); if (d >= 2) VISITA.dist += d;
    }
  }
  if (VISITA.id === _visitaNueva) _visitaNueva = '';
  const c0 = cands[0], cod = c0 && c0.inside ? c0.cod : '';
  VISITA.pts.push(Object.assign({t: new Date(f.t).toISOString(), ms: f.t, lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), acc: f.acc, cod}, corte ? {corte: true} : {}));
  // Un lote cuenta como visitado si se estuvo dentro al menos 8 s, o a menos de 15 m durante 20 s. Pasar por el camino no cuenta.
  const paso = Math.min(dt, 15);
  cands.filter(c => c.inside || c.d <= 15).slice(0, 3).forEach(c => {
    const l = VISITA.lotes[c.cod] || (VISITA.lotes[c.cod] = {seg: 0, cerca: 0, visitado: false});
    if (c.inside) l.seg += paso; else l.cerca += paso;
    if (!l.visitado && (l.seg >= 8 || l.cerca >= 20)) { l.visitado = true; l.hora = new Date().toISOString(); listaMarcar(c.cod, true); }
  });
  if (rutaLinea) { const segs = rutaLinea.getLatLngs(); if (corte && segs[segs.length - 1].length) { segs.push([L.latLng(f.lat, f.lng)]); rutaLinea.setLatLngs(segs); } else rutaLinea.addLatLng([f.lat, f.lng], segs[segs.length - 1]); }
  // Se guarda al menos cada 10 s: una recarga o un cierre de la app pierde como mucho los últimos segundos.
  if (Date.now() - _guardadoT >= 10000) { _guardadoT = Date.now(); const v = VISITA; kvSet('visita_activa', v).then(ok => { if (!ok && !_avisoMemoria) { _avisoMemoria = true; toast('No se pudo guardar la ruta: la memoria del teléfono está llena. Libere espacio para no perder la visita.', {tipo: 'mal'}); } else if (ok) _avisoMemoria = false; }); }
  pintarProgreso();
  if (document.body.dataset.tab === 'visita') renderVisita();
}
function dibujarRuta(v) {
  if (!capaRuta) capaRuta = L.layerGroup().addTo(map);
  capaRuta.clearLayers(); rutaLinea = null;
  if (!v) return;
  rutaLinea = L.polyline(segmentosRuta(v.pts), {color: '#0a66ff', weight: 4, opacity: .85, interactive: false}).addTo(capaRuta);
}
/* Tramos de la ruta: un punto con «corte» (tras un salto descartado) empieza un tramo nuevo, sin unir el salto. */
function segmentosRuta(pts) {
  const segs = [[]];
  (pts || []).forEach(p => { if (p.corte && segs[segs.length - 1].length) segs.push([]); segs[segs.length - 1].push([p.lat, p.lng]); });
  return segs;
}
function verRuta(v) { mostrarTab('mapa'); dibujarRuta(v); if (v && v.pts.length > 1) soltarSeguimiento();
  if (v && v.pts.length > 1) map.fitBounds(L.latLngBounds(v.pts.map(p => [p.lat, p.lng])), margenes(90, 40)); }

/* Progreso de la visita sobre el mapa: lotes de la lista ya visitados y tiempo transcurrido. */
function pintarProgreso() {
  const el = $('chipVisita'); if (!el) return;
  if (!VISITA) { el.hidden = true; el.classList.remove('sin-gps'); return; }
  const total = LISTA.length, hechos = LISTA.filter(x => x.hecho).length, n = lotesVisitados(VISITA).length, e = estadoGpsVisita(), sin = gpsVisitaMal(e) ? e : '';
  el.hidden = false; el.classList.toggle('sin-gps', !!sin);
  el.setAttribute('aria-label', sin ? 'Visita en curso sin GPS. Tocar para reactivar el GPS' : 'Visita en curso. Tocar para ver la visita');
  if (sin) { el.innerHTML = `<b>${ico('alert')} Visita en curso sin GPS</b><small>${sin === 'apagado' ? 'GPS apagado' : 'Sin señal precisa'} · no se graba · Tocar para reactivar</small>`; return; }
  el.innerHTML = `<b><span class="rec" aria-hidden="true"></span>Grabando · ${total ? `${hechos} de ${total} lotes` : `${n} lote${n === 1 ? '' : 's'}`}</b><small>${fmtDur(Date.now() - new Date(VISITA.inicio))} · ${fmtDist(VISITA.dist)}</small>${total ? `<i><u style="width:${Math.round(hechos / total * 100)}%"></u></i>` : ''}`;
}
setInterval(() => { if (typeof VISITA !== 'undefined' && VISITA) pintarProgreso(); }, 30000);
function chipVisitaToque() { if (gpsVisitaMal(estadoGpsVisita())) reactivarGpsVisita(); else mostrarTab('visita'); }

/* ── Visita sin GPS ──
   'apagado': el GPS se detuvo o el permiso se negó · 'senal': 30 s sin lecturas útiles (±40 m) ·
   'buscando': recién (re)activado, aún sin lectura útil · '': graba bien.
   Con 'apagado' o 'senal' el chip de la visita queda en rojo y un aviso fijo ofrece «Reactivar».
   Antes de declarar 'senal' se pide una lectura (sondeo): un equipo quieto, sobre todo una tableta o un portátil con
   ubicación por Wi-Fi, no envía lecturas si la posición no cambia. Si la lectura llega con ±40 m o mejor, no se avisa. */
let _sinGps = '', _avisoRojo = false, _sondeo = null; // _sondeo: {ref: inicio del silencio sondeado, fallo}
function estadoGpsVisita() {
  if (!VISITA) return '';
  if (GPS.watch === null) return 'apagado';
  const util = GPS.utilT || 0, ref = Math.max(util, GPS.inicioT || 0), buscando = util < (GPS.inicioT || 0) ? 'buscando' : '';
  if (Date.now() - ref > 30000) {
    if (!_sondeo || _sondeo.ref !== ref) sondearGps(ref);
    return _sondeo.fallo ? 'senal' : buscando;
  }
  return buscando;
}
function sondearGps(ref) {
  const s = _sondeo = {ref, fallo: false}, falla = () => { if (_sondeo === s) { s.fallo = true; revisarGpsVisita(); } };
  try {
    navigator.geolocation.getCurrentPosition(pos => {
      if (_sondeo !== s || GPS.watch === null) return;
      alPosicion(pos); // lectura válida: se procesa como cualquier otra (punto de la visita incluido)
      if (Math.round(pos.coords.accuracy || 0) > ACC_MAX) falla();
    }, falla, {enableHighAccuracy: true, maximumAge: 0, timeout: 10000});
  } catch (_) { falla(); }
}
const gpsVisitaMal = e => e === 'apagado' || e === 'senal';
function revisarGpsVisita() {
  const e = estadoGpsVisita(); if (e === _sinGps) return;
  const antes = _sinGps; _sinGps = e; pintarProgreso();
  if (gpsVisitaMal(e) !== gpsVisitaMal(antes) && document.body.dataset.tab === 'visita') renderVisita();
  if (gpsVisitaMal(e)) {
    _avisoRojo = true; vibrar(250);
    toast(e === 'apagado' ? 'Visita sin GPS: no se graba la ruta.' : 'Visita sin señal GPS: no se graba la ruta.', {tipo: 'mal', fijo: true, clave: 'visitaGps', accion: 'Reactivar', alAccion: reactivarGpsVisita});
    return;
  }
  if (gpsVisitaMal(antes) || !VISITA) quitarAviso('visitaGps');
  if (!e && _avisoRojo) { _avisoRojo = false; if (VISITA) toast('GPS recuperado: la visita sigue grabando.', {tipo: 'bien'}); }
  if (!VISITA) _avisoRojo = false;
}
function reactivarGpsVisita() {
  if (GPS.watch !== null) { navigator.geolocation.clearWatch(GPS.watch); GPS.watch = null; }
  quitarAviso('visitaGps'); iniciarGps(true, false); revisarGpsVisita();
}
setInterval(revisarGpsVisita, 5000);

/* ── Lista de trabajo del día ── */
/* La lista guarda el día en que se armó (fecha local). Al día siguiente la pestaña Visita ofrece pasar los pendientes,
   reutilizarla o vaciarla; si se inicia una visita otro día, los lotes marcados como hechos vuelven a pendientes. */
const diaClave = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let LISTA = leerLS(LISTA_KEY, []), LISTA_FECHA = leerLS(LISTA_FECHA_KEY, '');
if (LISTA.length && !LISTA_FECHA) { LISTA_FECHA = diaClave(); escribirLS(LISTA_FECHA_KEY, LISTA_FECHA); } // listas de versiones anteriores
const listaTiene = cod => LISTA.some(x => x.cod === cod);
const listaVieja = () => LISTA.length > 0 && !!LISTA_FECHA && LISTA_FECHA < diaClave();
function listaGuardar() {
  if (!LISTA.length) LISTA_FECHA = ''; else if (!LISTA_FECHA) LISTA_FECHA = diaClave();
  escribirLS(LISTA_FECHA_KEY, LISTA_FECHA); escribirLS(LISTA_KEY, LISTA); pintarLista(); pintarProgreso(); if (document.body.dataset.tab === 'visita') { const q = $('planQ') ? $('planQ').value : ''; renderVisita(); if (q) { $('planQ').value = q; planBuscar(q); } } if (selCod) renderCard(); }
function listaToggle(cod) { if (listaTiene(cod)) LISTA = LISTA.filter(x => x.cod !== cod); else LISTA.push({cod, hecho: false}); listaGuardar(); toast(listaTiene(cod) ? `Lote ${cod} agregado a la lista del día.` : `Lote ${cod} quitado de la lista.`); }
function listaMarcar(cod, hecho) { const x = LISTA.find(i => i.cod === cod); if (x && x.hecho !== hecho) { x.hecho = hecho; listaGuardar(); if (hecho) toast(`Lote ${cod} visitado.`, {tipo: 'bien'}); } }
function listaVaciar() {
  if (!LISTA.length) return;
  const antes = LISTA.map(x => Object.assign({}, x)), fecha = LISTA_FECHA;
  LISTA = []; listaGuardar();
  toast(`Lista vaciada (${antes.length} lote${antes.length === 1 ? '' : 's'}).`, {accion: 'Deshacer', ms: 7000, alAccion: () => { if (LISTA.length) return; LISTA = antes; LISTA_FECHA = fecha; listaGuardar(); toast('Lista recuperada.', {tipo: 'bien'}); }});
}
/* Lista de otro día: «pendientes» deja solo lo no hecho; «toda» la reutiliza con todo por visitar. */
function listaUsarHoy(modo) {
  if (modo === 'pendientes') LISTA = LISTA.filter(x => !x.hecho);
  LISTA.forEach(x => { x.hecho = false; }); LISTA_FECHA = LISTA.length ? diaClave() : '';
  listaGuardar(); toast(LISTA.length ? `Lista de hoy: ${LISTA.length} lote${LISTA.length === 1 ? '' : 's'} por visitar.` : 'Lista vacía.', {tipo: 'bien'});
}
/* Al iniciar una visita otro día, los hechos se reinician. Devuelve true si cambió algo. */
function listaNuevoDia() {
  if (!listaVieja()) return false;
  LISTA.forEach(x => { x.hecho = false; }); LISTA_FECHA = diaClave(); listaGuardar(); return true;
}
function listaFechaTxt() {
  const d = new Date(LISTA_FECHA + 'T12:00:00'), dias = Math.round((new Date(diaClave() + 'T12:00:00') - d) / 86400000);
  return dias === 1 ? 'de ayer' : 'del ' + d.toLocaleDateString('es-NI', {weekday: 'long', day: 'numeric', month: 'short'});
}
function pintarLista() {
  if (!capaLista) return;
  capaLista.clearLayers();
  LISTA.forEach((x, i) => { const c = centroideLote(LOTES[x.cod]); if (c) L.marker(c, {icon: L.divIcon({className: 'pin-lista' + (x.hecho ? ' hecho' : ''), html: `<span>${x.hecho ? ico('check') : i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15]}), zIndexOffset: 500}).on('click', () => seleccionarLote(x.cod)).addTo(capaLista); });
}

/* ── Pantalla encendida durante la visita ── */
let _wake = null;
async function pedirPantalla() { if (!S.pantalla || !(VISITA || VUELO.on || (typeof medActivo === 'function' && medActivo()) || (typeof agActivo === 'function' && agActivo())) || !('wakeLock' in navigator) || _wake) return; try { _wake = await navigator.wakeLock.request('screen'); _wake.addEventListener('release', () => { _wake = null; }); } catch (_) {} }
function soltarPantalla() { if (typeof agActivo === 'function' && agActivo()) return; /* caminando un área: la pantalla sigue encendida */ if (_wake) { _wake.release().catch(() => {}); _wake = null; } }
// Al volver a primer plano el GPS tarda unos segundos en dar lecturas: se da ese margen antes de avisar «sin señal».
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (GPS.watch !== null) GPS.inicioT = Date.now(); pedirPantalla(); } else if (VISITA) kvSet('visita_activa', VISITA); });

/* ── Conectividad y mapas sin señal ── */
/* Dos estados distintos: «Sin internet» (el teléfono no tiene conexión; los lotes y registros siguen funcionando con lo guardado)
   y «Mapa de fondo no disponible» (hay conexión, pero los cuadros de Calles o Satélite no cargan). Un cuadro que carga reinicia la cuenta. */
function actualizarRed() {
  const el = $('chipRed'); if (!el) return;
  const txt = !navigator.onLine ? (typeof mfChipTxt === 'function' && mfChipTxt()) || 'Sin internet' : tileErrores > 8 ? 'Mapa de fondo no disponible' : '';
  el.hidden = !txt; if (txt && el.textContent !== txt) el.textContent = txt;
  el.classList.toggle('accion', !navigator.onLine && /toque/.test(txt)); // sin señal y en Calles: tocar pasa a Satélite
}
window.addEventListener('online', () => { tileErrores = 0; actualizarRed(); });
window.addEventListener('offline', actualizarRed);
async function guardarZonaOffline() {
  cerrarHoja();
  const capa = baseLayers[S.base];
  if (!capa || !capa._url) { toast('Elija "Calles" o "Satélite" para guardar el mapa base.'); return; }
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) { toast('Instale o recargue la app una vez con señal para poder guardar mapas.', {tipo: 'mal'}); return; }
  const b = map.getBounds(), z0 = Math.round(map.getZoom()), zMax = Math.min(z0 + 2, capa.options.maxNativeZoom || 18), urls = [];
  const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z), ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
  for (let z = z0; z <= zMax; z++) for (let x = tx(b.getWest(), z); x <= tx(b.getEast(), z); x++) for (let y = ty(b.getNorth(), z); y <= ty(b.getSouth(), z); y++)
    urls.push(L.Util.template(capa._url, {s: capa._getSubdomain({x, y}), x, y, z, r: ''}));
  if (urls.length > 700) { toast(`Zona muy amplia (${urls.length} cuadros). Acérquese más y repita.`, {tipo: 'mal'}); return; }
  const aviso = toast(`Guardando mapa: 0 / ${urls.length}`, {fijo: true}); let ok = 0, i = 0;
  const trabajador = async () => { while (i < urls.length) { const u = urls[i++]; try { const r = await fetch(u, {mode: 'cors'}); if (r.ok) ok++; } catch (_) {} if (aviso) aviso.firstChild.textContent = `Guardando mapa: ${ok} / ${urls.length}`; } };
  await Promise.all(Array.from({length: 6}, trabajador));
  aviso && aviso.remove();
  if (typeof topoGuardarCaja === 'function') topoGuardarCaja(b).catch(() => {}); // con Topografía, también las curvas de la zona
  toast(`Zona guardada: ${ok} de ${urls.length} cuadros hasta zoom ${zMax}.`, {tipo: ok ? 'bien' : 'mal'});
}


/* ── Modo vuelo (helicóptero) ──
   Altura aproximada sobre el punto de despegue (altitud GPS menos la de referencia tomada en tierra), velocidad y rumbo;
   el lote que está debajo sin confirmación ni tarjetas; mapa que se aleja según la velocidad y deja ver lo que viene. */
const VEL_MAX_VUELO = 350 / 3.6;
const GIRO_VUELO = {vMin: 5, base: 40, banda: 6, cada: 1200, accMax: 30, dur: '1s', centrar: 0};
const VUELO = {on: false, base: null, alts: [], alt: null, altAcc: null, lote: '', rapidoT: 0, sugerido: false, zoomT: 0};
/* Cada lectura: guarda la altitud de referencia mientras está en tierra (quieto o lento) y sugiere el modo al detectar vuelo. */
function vueloLectura(c, v) {
  const alt = Number.isFinite(c.altitude) && c.altitude !== null ? c.altitude : null;
  VUELO.alt = alt; VUELO.altAcc = Number.isFinite(c.altitudeAccuracy) ? c.altitudeAccuracy : null;
  if (alt !== null && !VUELO.on && (v === null || v < 3) && (c.accuracy || 99) <= 30) { VUELO.alts.push(alt); if (VUELO.alts.length > 15) VUELO.alts.shift(); VUELO.base = mediana(VUELO.alts); }
  if (VUELO.on || VUELO.sugerido) return;
  const sube = alt !== null && VUELO.base !== null && alt - VUELO.base > 60;
  if (v !== null && v > 22 && (sube || v > 33)) { if (!VUELO.rapidoT) VUELO.rapidoT = Date.now(); else if (Date.now() - VUELO.rapidoT > 15000) { VUELO.sugerido = true; toast('Va a más de 80 km/h. ¿Está en vuelo?', {accion: 'Activar', ms: 12000, alAccion: () => activarVuelo(true)}); } }
  else VUELO.rapidoT = 0;
}
const mediana = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function alturaVuelo() { return VUELO.alt === null ? null : VUELO.base !== null ? VUELO.alt - VUELO.base : null; }
/* ── Modo de recorrido: vuelo, vehículo (por defecto) o caminando ──
   Un solo selector de iconos, en el mapa (junto al botón de capas) y arriba de la hoja de capas.
   Vehículo y caminando son los perfiles del GPS (Ajustes > Ubicación); «Punto fijo» solo se elige en Ajustes. */
const MODOS = {
  vuelo: {ico: 'heli', t: 'Vuelo', d: 'altura, velocidad, rumbo y el lote que sobrevuela'},
  vehiculo: {ico: 'car', t: 'Vehículo', d: 'detecta el lote desde el camino'},
  campo: {ico: 'walk', t: 'Caminando', d: 'detecta el lote al entrar a pie'}
};
let modoAbierto = false, modoT = 0;
function modoActual() { return VUELO.on ? 'vuelo' : PERFILES[S.gpsPerfil] ? S.gpsPerfil : 'vehiculo'; }
function modoInfo(m) { return MODOS[m] || {ico: 'pin', t: 'Punto fijo', d: 'para marcar sin moverse (se eligió en Ajustes)'}; }
async function ponerModo(m) {
  if (!MODOS[m]) return;
  if (m === modoActual()) { pintarModo(); return; }
  if (m === 'vuelo') { activarVuelo(true); return; }
  if (VUELO.on) {
    if (!await preguntar('¿Terminar el vuelo?', `Se guarda el recorrido y la app pasa a modo ${MODOS[m].t.toLowerCase()}.`, 'Terminar', 'Seguir volando')) { pintarModo(); return; }
    S.gpsPerfil = m; guardarAjustes(); activarVuelo(false); return;
  }
  S.gpsPerfil = m; guardarAjustes(); pintarModo();
  toast(`Modo ${MODOS[m].t.toLowerCase()}: ${MODOS[m].d}.`, {ms: 3000, clave: 'modo'});
}
/* Selector de la hoja de capas: tres iconos; solo el activo lleva su nombre, debajo. */
function modoSelHtml() {
  const m = modoActual(), i = modoInfo(m);
  return `<div id="opModo" class="modo-sel"><div class="modo-ops" role="group" aria-label="Cómo recorre el campo">${Object.entries(MODOS).map(([k, x]) =>
    `<button type="button" class="${k === m ? 'act' : ''}" data-modo="${k}" aria-pressed="${k === m}" aria-label="Modo ${x.t.toLowerCase()}" title="${x.t}" onclick="ponerModo('${k}')">${ico(x.ico)}</button>`).join('')}</div>
    <p><span><b>${i.t}</b> · ${i.d}</span>${VUELO.on ? `<button type="button" class="modo-prep" onclick="pedirSalirVuelo()">Aterrizar</button>` : `<button type="button" class="modo-prep" onclick="prepararVuelo()">${ico('download')} Preparar vuelo</button>`}</p></div>`;
}
/* Botón del mapa: muestra el modo actual; al tocarlo se abren los tres iconos y se cierra solo al elegir o a los 8 s. */
function pintarModo() {
  const caja = $('modoCaja'), m = modoActual();
  const b = (k, ab) => { const i = modoInfo(k); return `<button type="button" class="modo-b${k === m ? ' act' : ''}" data-modo="${k}" title="${i.t}" ${ab ? `aria-pressed="${k === m}" aria-label="Modo ${i.t.toLowerCase()}"` : `aria-expanded="false" aria-label="Modo de recorrido: ${i.t}. Tocar para cambiar"`}>${ico(i.ico)}</button>`; };
  if (caja) {
    const foco = caja.contains(document.activeElement);
    caja.classList.toggle('abierta', modoAbierto); caja.dataset.modo = m;
    caja.innerHTML = modoAbierto ? Object.keys(MODOS).map(k => b(k, true)).join('') : b(m, false);
    if (foco) { const f = caja.querySelector('.act') || caja.querySelector('.modo-b'); if (f) f.focus({preventScroll: true}); }
  }
  const sel = $('opModo'); if (sel) sel.outerHTML = modoSelHtml();
}
function abrirModos(on) { modoAbierto = !!on; clearTimeout(modoT); if (on) modoT = setTimeout(() => abrirModos(false), 8000); pintarModo(); }
function iniciarModo() {
  const caja = $('modoCaja'); if (!caja) return;
  caja.addEventListener('click', e => { const b = e.target.closest('.modo-b'); if (!b) return; if (!modoAbierto) { abrirModos(true); return; } const m = b.dataset.modo; abrirModos(false); ponerModo(m); });
  caja.addEventListener('keydown', e => { if (e.key === 'Escape' && modoAbierto) { e.stopPropagation(); abrirModos(false); } });
  document.addEventListener('pointerdown', e => { if (modoAbierto && !e.target.closest('#modoCaja')) abrirModos(false); }, true);
  pintarModo();
}
function activarVuelo(on, retomar = false) {
  if (on === VUELO.on && !retomar) return;
  VUELO.on = on; document.body.classList.toggle('vuelo', on); cerrarHoja();
  if (on && !retomar) { VUELO_REG = {id: 'VUE-' + Date.now(), inicio: new Date().toISOString(), tecnico: S.tecnico || '', pts: [], lotes: {}, marcas: [], dist: 0, altMax: null}; kvSet('vuelo_activo', VUELO_REG); }
  if (!on) cerrarVueloReg();
  if (on) {
    mostrarTab('mapa'); if (selCod) cerrarCard(); if (typeof quitarModoFinca === 'function') quitarModoFinca();
    if (retomar && VUELO_REG && VUELO_REG.base !== null && VUELO_REG.base !== undefined) VUELO.base = VUELO_REG.base; // tras recargar, la misma referencia del despegue
    if (VUELO.base === null && VUELO.alt !== null) VUELO.base = VUELO.alt; // sin referencia previa: se toma la altitud actual
    if (VUELO_REG) VUELO_REG.base = VUELO.base;
    if (GPS.watch === null) iniciarGps(true); else { GPS.siguiendo = true; }
    GPS.ancla = null; VUELO.zoomT = 0; VUELO.lote = ''; aplicarGiroCss(); pedirPantalla(); leyPlegar(true);
    toast(retomar ? 'Se retomó el vuelo en curso.' : 'Modo vuelo activo: se graba el recorrido. Altura aproximada (GPS), sobre el punto de despegue.', {tipo: 'bien', ms: 5000});
  } else { soltarPantalla(); pedirPantalla(); aplicarGiroCss(); GPS.ancla = null; }
  pintarVueloHud(); pintarModo(); etiquetasDebounce();
}
/* Zoom según la velocidad y la altura; el punto propio queda en el tercio inferior para ver lo que viene adelante. */
function zoomVuelo(v) {
  const kmh = v === null ? null : v * 3.6, h = alturaVuelo();
  let z = kmh === null ? map.getZoom() : kmh < 40 ? 16 : kmh < 90 ? 15 : kmh < 150 ? 14.5 : 14;
  if (h !== null && h > 400) z -= 0.5;
  return Math.max(12, Math.min(17, z));
}
function vueloSeguir(lat, lng, v, primera) {
  let z = map.getZoom(); const zt = zoomVuelo(v);
  if (primera || (Math.abs(zt - z) >= 0.5 && Date.now() - VUELO.zoomT > 8000)) { z = zt; VUELO.zoomT = Date.now(); }
  const curso = Number.isFinite(GPS.curso) ? GPS.curso : Number.isFinite(GPS.rumbo) ? GPS.rumbo : null;
  let centro = L.latLng(lat, lng);
  if (curso !== null && v !== null && v > 5) {
    const H = $('vistaMapa').clientHeight, adelante = H * 0.25, r = curso * Math.PI / 180, P = map.project(centro, z);
    centro = map.unproject(L.point(P.x + Math.sin(r) * adelante, P.y - Math.cos(r) * adelante), z);
  }
  map.setView(centro, z, {animate: true, duration: .9, easeLinearity: .6});
}
/* Lote que está debajo (dentro del polígono); si no, el más cercano a menos de 150 m. */
function vueloLote(lng, lat) {
  const c = cercanos(lng, lat, 150), dentro = c.find(x => x.inside);
  VUELO.lote = dentro ? dentro.cod : ''; VUELO.cerca = !dentro && c.length ? c.sort((a, b) => a.d - b.d)[0] : null;
}
const CARDINAL = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
/* Datos ejecutivos del lote sobrevolado: área, rendimiento, toneladas, corte y fecha programada. */
function vueloLoteHtml(l, sem, f) {
  const marcar = `<button type="button" class="vh-marcar" data-acc="marcar" aria-label="Marcar el lote de abajo">${ico('pin')} Marcar</button>`;
  if (!l) return `<div class="vh-lote est-neutro"><span class="vh-fuera">${VUELO.cerca ? `Fuera de lotes · ${esc(VUELO.cerca.cod)} a ${nf0.format(VUELO.cerca.d)} m` : f ? 'Fuera de lotes' : 'Buscando señal GPS…'}</span>${marcar}</div>`;
  const est = esMolienda(l) && l.tchEst > 0 ? l.tchEst : null, area = l.conAforo && l.areaAforo ? l.areaAforo : l.areaShape, ton = est !== null ? (l.tonEst || est * (l.areaAforo || 0)) : null, ed = edadMeses(l);
  const k = (b, s) => `<span><b>${b}</b><small>${s}</small></span>`, ks = [];
  if (area > 0) ks.push(k(nfHaLote.format(area), 'ha'));
  if (est !== null) { ks.push(k(nfTch.format(est), 't/ha')); if (ton > 0) ks.push(k(nf0.format(ton), 't')); }
  if (l.nc || ed !== null) ks.push(k(ncCorto(l) || nf0.format(ed) + ' m', l.nc && ed !== null ? nf0.format(ed) + ' meses' : l.nc ? 'corte' : 'edad'));
  if (l.cosechado) ks.push(k(ico('check'), 'cortado')); else if (l.fProg) ks.push(k(fechaCortaDM(l.fProg), 'se corta'));
  const det = [l.hac, est === null && l.clas ? rotulo(l.clas) : '', l.variedad].filter(Boolean).map(esc).join(' · ');
  return `<div class="vh-lote est-${sem ? sem.cls : 'neutro'}"><button type="button" class="vh-info" data-acc="ver" aria-label="Ver la ficha del lote ${esc(l.cod)}"><i></i><b class="vh-cod">${esc(l.cod)}</b><span class="vh-nom">${det}</span>${sem && sem.cls !== 'neutro' && sem.txt ? `<em>${esc(sem.txt)}</em>` : ''}</button>${marcar}
    ${ks.length ? `<div class="vh-kpi" data-acc="ver">${ks.join('')}</div>` : ''}</div>`;
}
/* El panel se redibuja con cada lectura del GPS: la acción se toma al apoyar el dedo para que un toque no se pierda en medio. */
const VUELO_ACC = {salir: () => pedirSalirVuelo(), marcar: () => marcarDesdeAire(), ver: () => { if (VUELO.lote) seleccionarLote(VUELO.lote); }};
function pintarVueloHud() {
  let el = $('vueloHud');
  if (!VUELO.on) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'vueloHud'; el.className = 'vuelo-hud'; el.setAttribute('role', 'status'); $('vistaMapa').appendChild(el);
    let acc = '', accT = 0, ax = 0, ay = 0;
    el.addEventListener('pointerdown', e => { const b = e.target.closest('[data-acc]'); acc = b ? b.dataset.acc : ''; accT = Date.now(); ax = e.clientX; ay = e.clientY; });
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-acc]'), mismo = Date.now() - accT < 1500 && Math.hypot(e.clientX - ax, e.clientY - ay) < 24;
      const a = b ? b.dataset.acc : mismo ? acc : ''; acc = ''; if (VUELO_ACC[a]) VUELO_ACC[a]();
    });
  }
  el.hidden = false;
  const f = GPS.fix, v = f && f.v !== null ? f.v * 3.6 : null, h = alturaVuelo(), rumbo = Number.isFinite(GPS.rumbo) ? GPS.rumbo : Number.isFinite(GPS.curso) ? GPS.curso : null;
  const l = VUELO.lote ? LOTES[VUELO.lote] : null, sem = l ? semaforoLote(l) : null;
  const dato = (b, s) => `<div><b>${b}</b><small>${s}</small></div>`;
  const R = VUELO_REG, grab = R ? `<em class="vh-rec"><span class="rec"></span>${fmtDur(Date.now() - new Date(R.inicio))} · ${fmtDist(R.dist)} · ${Object.keys(R.lotes).length} lotes</em>` : '';
  el.innerHTML = `<div class="vh-cab"><span>${ico('heli')} Modo vuelo</span>${grab}<button type="button" data-acc="salir">Aterrizar</button></div>
    <div class="vh-datos">${dato(h !== null ? nf0.format(h) + ' m' : VUELO.alt !== null ? nf0.format(VUELO.alt) + ' m' : '—', h !== null ? 'altura aprox.' : VUELO.alt !== null ? 'sobre el mar' : 'altura sin dato')}${dato(v !== null ? nf0.format(v) : '—', 'km/h')}${dato(rumbo !== null ? nf0.format(rumbo) + '° ' + CARDINAL[Math.round(rumbo / 45) % 8] : '—', 'rumbo')}</div>
    ${vueloLoteHtml(l, sem, f)}`;
}
/* Antes de despegar: guarda el mapa base de toda la zona de lotes (vista general hasta acercamiento medio) para tenerlo sin señal. */
async function prepararVuelo() {
  cerrarHoja();
  const capa = baseLayers[S.base];
  if (!capa || !capa._url) { toast('Elija "Calles" o "Satélite" como mapa base para guardarlo.'); return; }
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) { toast('Instale o recargue la app una vez con señal para poder guardar mapas.', {tipo: 'mal'}); return; }
  const b = capaLotes.getBounds().pad(0.08), tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z), ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
  const urls = []; let zMax = 10;
  for (let z = 10; z <= Math.min(15, capa.options.maxNativeZoom || 18); z++) {
    const nivel = [];
    for (let x = tx(b.getWest(), z); x <= tx(b.getEast(), z); x++) for (let y = ty(b.getNorth(), z); y <= ty(b.getSouth(), z); y++) nivel.push(L.Util.template(capa._url, {s: capa._getSubdomain({x, y}), x, y, z, r: ''}));
    if (urls.length + nivel.length > 2200) break;
    urls.push(...nivel); zMax = z;
  }
  const aviso = toast(`Preparando vuelo: 0 / ${urls.length}`, {fijo: true}); let ok = 0, i = 0;
  const trabajador = async () => { while (i < urls.length) { const u = urls[i++]; try { const r = await fetch(u, {mode: 'cors'}); if (r.ok) ok++; } catch (_) {} if (aviso && i % 10 === 0) aviso.firstChild.textContent = `Preparando vuelo: ${ok} / ${urls.length}`; } };
  await Promise.all(Array.from({length: 6}, trabajador));
  aviso && aviso.remove();
  toast(ok ? `Mapa guardado para el vuelo: ${ok} cuadros hasta acercamiento ${zMax}. Los lotes ya están en el teléfono.` : 'No se pudo guardar el mapa (¿sin señal?).', {tipo: ok ? 'bien' : 'mal', ms: 7000});
}

/* ── Grabación del vuelo: recorrido con altura, lotes sobrevolados y marcas desde el aire ── */
let VUELO_REG = null, VUELOS = [], _vueloGuardT = 0, capaVuelo = null;
function vueloGrabar(lat, lng, v, acc, t) {
  const R = VUELO_REG; if (!R || acc > 60) return;
  const h = alturaVuelo(), u = R.pts[R.pts.length - 1];
  if (u) { const d = haversineM(u.lng, u.lat, lng, lat); if (d < 25 && t - u.t < 10000) return; if (d > VEL_MAX_VUELO * Math.max((t - u.t) / 1000, 1) + 200) return; R.dist += d; } // salto imposible del GPS: no entra a la ruta
  if (VUELO.lote && !R.lotes[VUELO.lote]) R.lotes[VUELO.lote] = new Date(t).toISOString();
  R.pts.push({lat, lng, t, h: h === null ? null : Math.round(h), v: v === null ? null : Math.round(v * 3.6)});
  if (h !== null && (R.altMax === null || h > R.altMax)) R.altMax = Math.round(h);
  if (Date.now() - _vueloGuardT > 15000) { _vueloGuardT = Date.now(); kvSet('vuelo_activo', R); }
}
async function cargarVuelos() {
  VUELOS = (await kvGet('vuelos')) || [];
  const act = await kvGet('vuelo_activo');
  if (act && act.pts && Date.now() - new Date(act.inicio) < 12 * 3600000) { VUELO_REG = act; activarVuelo(true, true); }
  else if (act) kvSet('vuelo_activo', null);
}
async function pedirSalirVuelo() {
  if (!await preguntar('¿Terminar el vuelo?', 'Se guarda el recorrido y se muestra el resumen.', 'Terminar', 'Seguir volando')) return;
  activarVuelo(false);
}
function cerrarVueloReg() {
  const R = VUELO_REG; VUELO_REG = null; kvSet('vuelo_activo', null);
  if (!R) return;
  R.fin = new Date().toISOString();
  if (R.pts.length < 2 && !R.marcas.length) { toast('Modo vuelo desactivado. No se grabó recorrido.'); return; }
  VUELOS.push(R); if (VUELOS.length > 60) VUELOS = VUELOS.slice(-60); kvSet('vuelos', VUELOS);
  if (document.body.dataset.tab === 'visita') renderVisita();
  cierreVuelo(R);
}
const vueloPorId = id => VUELOS.find(x => x.id === id);
/* Lotes del recorrido: «sobrevolados» = el recorrido pasa por dentro; «a la vista» = a 100 m o menos del recorrido.
   Se calcula también desde los puntos guardados, así sirve para vuelos anteriores. */
const VISTA_M = 100, TIERRA_M = 30;
function datosVuelo(R) {
  if (!R._lotes) {
    const dentro = new Set(Object.keys(R.lotes || {}).filter(c => LOTES[c])), vista = new Set();
    R.pts.forEach(p => cercanos(p.lng, p.lat, VISTA_M).forEach(c => { if (!LOTES[c.cod]) return; if (c.inside) dentro.add(c.cod); else vista.add(c.cod); }));
    dentro.forEach(c => vista.delete(c));
    Object.defineProperty(R, '_lotes', {value: {dentro: [...dentro], vista: [...vista]}, enumerable: false, configurable: true});
  }
  const lotes = R._lotes.dentro, vista = R._lotes.vista, haDe = ls => ls.reduce((s, c) => s + (LOTES[c].area || 0), 0);
  const fincas = {}; [...lotes, ...vista].forEach(c => { const f = LOTES[c].hac; fincas[f] = (fincas[f] || 0) + 1; });
  const hs = R.pts.map(p => p.h).filter(x => x !== null), vs = R.pts.map(p => p.v).filter(x => x !== null);
  return {lotes, vista, ha: haDe(lotes), haVista: haDe(vista), fincas: Object.entries(fincas).sort((a, b) => b[1] - a[1]), dur: new Date(R.fin || Date.now()) - new Date(R.inicio),
    hProm: hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null, vMax: vs.length ? Math.max(...vs) : null, tierra: R.altMax === null || R.altMax < TIERRA_M};
}
function cierreVuelo(R) {
  if (!R) return; const d = datosVuelo(R);
  abrirHoja(d.tierra ? 'Recorrido en tierra' : 'Vuelo finalizado', `
    <div class="cifras c4">${cifra('Duración', fmtDur(d.dur))}${cifra('Distancia', fmtDist(R.dist || 0))}${cifra(d.tierra ? 'Lotes recorridos' : 'Sobrevolados', nf0.format(d.lotes.length), '', `<small class="kpi-d">${nfHa.format(d.ha)} ha</small>`)}${cifra('A la vista', nf0.format(d.vista.length), '', `<small class="kpi-d">≤ ${VISTA_M} m · ${nfHa.format(d.haVista)} ha</small>`)}</div>
    <p class="pie">${d.tierra ? 'En tierra (sin altura de vuelo)' : `Altura máx. ${nf0.format(R.altMax)} m${d.hProm !== null ? ` · prom. ${nf0.format(d.hProm)} m` : ''}`}${d.vMax !== null ? ` · vel. máx. ${nf0.format(d.vMax)} km/h` : ''}</p>
    ${d.fincas.length ? `<p class="pie">${d.fincas.slice(0, 12).map(([f, n]) => `${esc(f)} ${n}`).join(' · ')}${d.fincas.length > 12 ? ' …' : ''}</p>` : '<p class="vacio">El recorrido no pasó cerca de ningún lote.</p>'}
    ${R.marcas.length ? `<h4>Marcas desde el aire (${R.marcas.length})</h4>${R.marcas.map(m => `<div class="hist-fila"><b>Lote ${esc(m.cod)}</b><span>${new Date(m.t).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit'})}${m.h !== null ? ' · ' + nf0.format(m.h) + ' m' : ''}</span></div>`).join('')}` : ''}
    <button type="button" class="btn pri ancho grande" onclick="compartirVuelo('${esc(R.id)}')">${ico('share')} Compartir imagen del vuelo</button>
    <div class="acciones"><button type="button" class="btn sec" onclick="verRutaVuelo(vueloPorId('${esc(R.id)}'))">${ico('map')} Ver ruta</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cerrar</button></div>`, 'alta');
}
function verRutaVuelo(R) {
  if (!R) return; cerrarHoja(); mostrarTab('mapa'); soltarSeguimiento();
  if (capaVuelo) map.removeLayer(capaVuelo);
  const d = datosVuelo(R), fe = ls => ({type: 'FeatureCollection', features: ls.flatMap(c => (LOTES[c] || {feats: []}).feats)});
  capaVuelo = L.layerGroup([L.geoJSON(fe(d.vista), {interactive: false, style: {color: '#7aa7e6', weight: 1.5, fillColor: '#0a66ff', fillOpacity: .08}}), L.geoJSON(fe(d.lotes), {interactive: false, style: {color: '#0a66ff', weight: 2, fillColor: '#0a66ff', fillOpacity: .22}}),
    L.polyline(R.pts.map(p => [p.lat, p.lng]), {color: '#fff', weight: 7, opacity: .9, interactive: false}), L.polyline(R.pts.map(p => [p.lat, p.lng]), {color: '#e6007e', weight: 3.5, interactive: false}),
    ...R.marcas.map(m => L.circleMarker([m.lat, m.lng], {radius: 7, color: '#fff', weight: 2.5, fillColor: '#d4a017', fillOpacity: 1, interactive: false}))]).addTo(map);
  if (R.pts.length > 1) map.fitBounds(L.latLngBounds(R.pts.map(p => [p.lat, p.lng])), margenes(90, 40));
  toast('Ruta del vuelo', {accion: 'Quitar', ms: 10000, alAccion: () => { if (capaVuelo) { map.removeLayer(capaVuelo); capaVuelo = null; } }});
}
async function borrarVuelo(id) { if (!await preguntar('¿Borrar este vuelo?', '', 'Borrar', 'Cancelar')) return; VUELOS = VUELOS.filter(x => x.id !== id); await kvSet('vuelos', VUELOS); renderVisita(); }
function imagenVuelo(R) {
  const d = datosVuelo(R), W = 1080, H = 1320, c = document.createElement('canvas'), ctx = c.getContext('2d'); c.width = W; c.height = H;
  const pts = R.pts; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const ext = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  pts.forEach(p => ext(p.lng, p.lat)); [...d.lotes, ...d.vista].forEach(cd => LOTES[cd].feats.forEach(f => { ext(f.bbox[0], f.bbox[1]); ext(f.bbox[2], f.bbox[3]); }));
  R.marcas.forEach(m => ext(m.lng, m.lat));
  if (x0 === Infinity) { ext(-85.84, 11.48); ext(-85.83, 11.49); }
  { const px = Math.max((x1 - x0) * .15, .002), py = Math.max((y1 - y0) * .15, .002); x0 -= px; x1 += px; y0 -= py; y1 += py; } // margen: se ven los lotes de alrededor
  const k = Math.cos((y0 + y1) / 2 * Math.PI / 180), mw = Math.max((x1 - x0) * k, 1e-5), mh = Math.max(y1 - y0, 1e-5), top = 430, alto = H - top - 90, es = Math.min((W - 120) / mw, alto / mh);
  const ox = (W - mw * es) / 2, oy = top + (alto - mh * es) / 2, X = x => ox + (x - x0) * k * es, Y = y => oy + (y1 - y) * es;
  ctx.fillStyle = '#f4f7f5'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#0b7f3a'); g.addColorStop(1, '#005baa'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 210);
  ctx.fillStyle = '#fff'; ctx.font = '700 34px Arial'; ctx.fillText(d.tierra ? 'CASUR Maps · Recorrido en tierra' : 'CASUR Maps · Vuelo de reconocimiento', 60, 70);
  ctx.font = '900 54px Arial'; ctx.fillText(new Date(R.inicio).toLocaleDateString('es-NI', {day: 'numeric', month: 'long', year: 'numeric'}), 60, 140);
  ctx.font = '600 28px Arial'; ctx.fillText(`${new Date(R.inicio).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit'})} a ${new Date(R.fin || Date.now()).toLocaleTimeString('es-NI', {hour: '2-digit', minute: '2-digit'})}${R.tecnico ? ' · ' + R.tecnico : ''}`, 60, 186);
  [['DURACIÓN', fmtDur(d.dur)], ['DISTANCIA', fmtDist(R.dist || 0)], [d.tierra ? 'RECORRIDOS' : 'SOBREVOLADOS', `${d.lotes.length} · ${nfHa.format(d.ha)} ha`], d.tierra ? ['A LA VISTA', `${d.vista.length} ${d.vista.length === 1 ? 'lote' : 'lotes'}`] : ['ALTURA MÁX.', nf0.format(R.altMax) + ' m']].forEach((b, i) => {
    const x = 40 + i * 252; ctx.fillStyle = '#fff'; ctx.fillRect(x, 240, 236, 100); ctx.fillStyle = '#64748b'; ctx.font = '800 20px Arial'; ctx.fillText(b[0], x + 16, 274); ctx.fillStyle = '#0f172a'; ctx.font = '900 30px Arial'; ctx.fillText(b[1], x + 16, 318); });
  ctx.fillStyle = '#334155'; ctx.font = '600 24px Arial'; ctx.fillText(d.fincas.slice(0, 5).map(([f, n]) => `${f} ${n}`).join(' · ').slice(0, 80), 40, 390);
  ctx.save(); ctx.beginPath(); ctx.rect(0, top - 10, W, alto + 20); ctx.clip();
  const dentro = new Set(d.lotes), vista = new Set(d.vista), etq = [];
  DATA.features.forEach(f => { const b = f.bbox; if (!b || b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0) return;
    const tipo = dentro.has(f._cod) ? 2 : vista.has(f._cod) ? 1 : 0;
    (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(pg => { ctx.beginPath(); pg.forEach(r => { r.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.closePath(); });
      ctx.fillStyle = ['rgba(61,107,153,.08)', 'rgba(10,102,255,.12)', 'rgba(10,102,255,.28)'][tipo]; ctx.fill(); ctx.strokeStyle = ['#b6c0ca', '#7aa7e6', '#2f6fd6'][tipo]; ctx.lineWidth = tipo ? 1.8 : 1.2; ctx.stroke(); });
    if (tipo && !etq.includes(f._cod)) etq.push(f._cod); });
  ctx.font = '800 22px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = '#0b3a66';
  etq.forEach(cd => { const ce = centroideLote(LOTES[cd]); if (ce) ctx.fillText(cd, X(ce[1]), Y(ce[0]) + 8); }); ctx.textAlign = 'left';
  if (pts.length > 1) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p.lng), Y(p.lat)) : ctx.moveTo(X(p.lng), Y(p.lat))); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.lineJoin = 'round'; ctx.stroke(); ctx.strokeStyle = '#e6007e'; ctx.lineWidth = 5; ctx.stroke(); }
  R.marcas.forEach(m => { ctx.beginPath(); ctx.arc(X(m.lng), Y(m.lat), 12, 0, 7); ctx.fillStyle = '#d4a017'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); });
  ctx.restore();
  ctx.fillStyle = '#64748b'; ctx.font = '600 24px Arial'; ctx.fillText(`${d.tierra ? 'Sin altura de vuelo' : 'Altura aprox. por GPS sobre el despegue'} · azul: ${d.tierra ? 'recorridos' : 'sobrevolados'} · celeste: a la vista (≤ ${VISTA_M} m)${R.marcas.length ? ` · ${R.marcas.length} marca(s)` : ''}`, 40, H - 40);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
}
async function compartirVuelo(id) { const R = vueloPorId(id); if (!R) return; const b = await imagenVuelo(R); if (b) compartirImagen(b, `vuelo_${R.inicio.slice(0, 10)}.jpg`); }
/* Marca desde el aire: queda en la Bitácora como «Seguimiento · Media» del lote de abajo (o del que se tocó en el mapa),
   con la posición del helicóptero, la altura y la velocidad. Luego se le agrega nota o foto. */
function marcarDesdeAire(cod) {
  cod = cod || VUELO.lote || (VUELO.cerca && VUELO.cerca.cod) || '';
  const f = GPS.fix, l = LOTES[cod];
  if (!l) { toast('No hay un lote debajo. Toque un lote en el mapa y use «Marcar desde el aire».', {ms: 6000}); return; }
  if (!f) { toast('Esperando señal GPS…'); return; }
  const h = alturaVuelo(), kmh = f.v !== null ? Math.round(f.v * 3.6) : null, ahora = Date.now(), arr = obsTodas();
  const o = {id: 'OBS-' + ahora, fecha_hora: new Date(ahora).toISOString(), codlote: cod, hacienda_productor: l.hac, tablon: '', categoria: 'Seguimiento', severidad: 'Media',
    nota: `Desde el aire${h !== null ? ' · ' + nf0.format(h) + ' m' : ''}${kmh !== null ? ' · ' + kmh + ' km/h' : ''}${cod !== VUELO.lote ? ' · lote visto a distancia' : ''}`,
    lat: f.lat, lng: f.lng, precision_m: f.acc, pos_fuente: 'vuelo', usuario: S.tecnico || 'CASUR Maps', photo_id: '', photo_name: '', photo_id2: ''};
  arr.push(o); if (!obsGuardar(arr)) return;
  if (VUELO_REG) { VUELO_REG.marcas.push({id: o.id, cod, lat: f.lat, lng: f.lng, t: ahora, h: h === null ? null : Math.round(h)}); kvSet('vuelo_activo', VUELO_REG); }
  if (typeof refrescarVistas === 'function') refrescarVistas();
  toast(`Marca en lote ${cod}.`, {tipo: 'bien', ms: 8000, accion: 'Deshacer', alAccion: () => { if (VUELO_REG) VUELO_REG.marcas = VUELO_REG.marcas.filter(m => m.id !== o.id); deshacerRapido(o.id); }, accion2: 'Nota / foto', alAccion2: () => abrirRegistro(cod, o.id)});
  pintarVueloHud();
}
