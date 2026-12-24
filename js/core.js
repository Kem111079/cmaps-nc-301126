/* CASUR Maps · núcleo: utilidades, ajustes, almacenamiento local y carga de datos con caché. */
'use strict';
const APP_VERSION = 'V241226A';
const DATA_FILES = {
  geo: './data/poligonos_casur.geojson',
  metricas: './data/metricas_lote.json',
  resumen: './data/aforo_resumen.json',
  cortes: './data/cortes_zafra.json',
  renov: './data/renovacion.json',
  cosecha: './data/cosecha_zafra.json',
  inter: './data/intercambio.json',
  meta: './data/metadata.json'
};
const DATOS_OPC = ['cortes', 'renov', 'cosecha', 'inter']; // si faltan, la app sigue funcionando
const HIST_URL = './data/produccion_historica_lote.json';
const DATA_CACHE = 'casur-data-v1';
/* Registro de teléfonos (Supabase): solo para que el administrador vea cuántos usan la app.
   Cada teléfono manda un aviso anónimo al abrir y cada 2 minutos con la app a la vista. La clave publicable
   solo permite llamar a las funciones de los scripts de docs/supabase_*.sql (latido, panel, programa, errores y avisos); las tablas están cerradas. */
const NUBE = {url: 'https://wgagfaoownpcmudgqtic.supabase.co', key: 'sb_publishable_f_WWMzBxr4tSFeQ_kRj7Dw_-NNJeKnx'};
const nubeLista = () => !!(NUBE.url && NUBE.key);
async function nubeRpc(fn, args, ms = 12000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`${NUBE.url}/rest/v1/rpc/${fn}`, {method: 'POST', signal: ctl.signal, headers: {'Content-Type': 'application/json', apikey: NUBE.key}, body: JSON.stringify(args)});
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) { if (r.ok) throw e; } // un error del servidor puede no venir en JSON
    if (!r.ok) throw Object.assign(new Error((j && (j.message || j.hint)) || 'HTTP ' + r.status), {status: r.status, code: (j && typeof j.code === 'string' && j.code) || ''});
    return j;
  } finally { clearTimeout(t); }
}
function idDispositivo() {
  let id = ''; try { id = localStorage.getItem('casur_dispositivo') || ''; } catch (_) {}
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)); try { localStorage.setItem('casur_dispositivo', id); } catch (_) {} }
  return id;
}
function plataforma() {
  const u = navigator.userAgent;
  return /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone|iPod/.test(u) ? 'iPhone' : /Android/.test(u) ? (/Mobile/.test(u) ? 'Android' : 'Android tableta') : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Otro';
}
let _latidoT = null;
async function latido(apertura = false) {
  if (!nubeLista() || !navigator.onLine || document.visibilityState === 'hidden' || navigator.webdriver) return; // las pruebas automáticas no cuentan como usuarios
  const inst = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const base = {p_id: idDispositivo(), p_tecnico: S.tecnico || null, p_instalada: inst, p_version: APP_VERSION, p_plataforma: plataforma(), p_escenario: S.escenario || 'opt', p_apertura: apertura};
  try {
    const r = await nubeRpc('latido', Object.assign({p_cargo: S.cargo || null}, base), 8000);
    if (r && typeof r.bloqueado === 'boolean') aplicarBloqueo(r.bloqueado);
    if (r && 'alcance' in r) aplicarAlcance(r.alcance); // base de datos con la v4
    if (r && 'cosecha' in r) aplicarCosecha(r.cosecha); // base de datos con la v5
    if (r && 'calidad' in r) aplicarCalidad(r.calidad); // base de datos con la v6
    if (r && 'coordinador' in r) aplicarCoord(r.coordinador); // base de datos con la v7
    if (r && 'calidad_admin' in r) aplicarCalAdm(r.calidad_admin); // base de datos con la v12
    if (r && 'topografia' in r) aplicarTopo(r.topografia); // base de datos con la v18
    enviarErrores(); avisosRevisar();
    if (typeof calParNube === 'function') calParNube(); // parámetros de calidad confirmados (v11)
    if (typeof qtLatido === 'function') qtLatido(); // evaluaciones de Calidad en línea, en curso y tablero (v13 y v14)
  } catch (e) { if (/latido|function|PGRST202|404/i.test(e.message)) nubeRpc('latido', base, 8000).catch(() => {}); } // base de datos aún sin la v2
}
/* ── Errores en campo: se anotan en el teléfono (sin datos de lotes ni textos del técnico) y se mandan con el aviso de uso
   para que el administrador los vea en el panel de Usuarios (docs/supabase_v9_errores.sql). ── */
const ERR_KEY = 'casur_errores';
let _errSinV9 = false, _errEnvio = false;
const erroresAnotados = () => { try { const x = JSON.parse(localStorage.getItem(ERR_KEY) || '[]'); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
function anotarError(msg, donde) {
  try {
    const m = String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 300), w = String(donde || '').slice(0, 200);
    if (!m || /ResizeObserver loop|^Script error\.?$/i.test(m)) return; // ruido del navegador, sin información
    const xs = erroresAnotados(), x = xs.find(e => e.m === m && e.w === w && e.v === APP_VERSION);
    if (x) x.n = Math.min(100000, (x.n || 1) + 1); else xs.push({m, w, v: APP_VERSION, n: 1});
    localStorage.setItem(ERR_KEY, JSON.stringify(xs.slice(-30)));
  } catch (_) {}
}
const lugarError = (archivo, l, c) => archivo ? `${String(archivo).split('/').pop().split('?')[0]}:${l || 0}:${c || 0}` : '';
/* Solo los errores de la app. El navegador interno de otras aplicaciones (al abrir el enlace desde un chat o una red social)
   inyecta sus propios scripts en la página: sus errores (p. ej. «WebViewJavascriptBridge is not defined») no se pueden corregir
   aquí. Se reconocen por el nombre del puente de esa aplicación o porque vienen de un archivo de otro sitio (o de una extensión).
   Los de los botones de la app (onclick en la página) sí se anotan: llegan con la dirección de la página. */
const errAjeno = (msg, archivo) => {
  if (/WebViewJavascriptBridge|WeixinJSBridge|AlipayJSBridge|__gCrWeb|webkit\.messageHandlers|ReactNativeWebView|_AutofillCallbackHandler|TTJSBridge|FlutterChannel|zaloJSV2|instantSearchSDKJSBridge/i.test(String(msg || ''))) return true;
  if (!archivo) return false;
  try { return new URL(archivo, location.href).origin !== location.origin; } catch (_) { return true; }
};
window.addEventListener('error', e => { if (!errAjeno(e.message || (e.error && e.error.message), e.filename)) anotarError(e.message || (e.error && e.error.message), lugarError(e.filename, e.lineno, e.colno)); });
window.addEventListener('unhandledrejection', e => { const r = e.reason; anotarError('Promesa sin atender: ' + ((r && r.message) || String(r)), r && r.stack ? String(r.stack).split('\n').slice(0, 2).join(' ').slice(0, 200) : ''); });
async function enviarErrores() {
  if (_errSinV9 || _errEnvio || !nubeLista() || !navigator.onLine) return;
  const env = erroresAnotados().slice(0, 20); if (!env.length) return;
  _errEnvio = true;
  try {
    await nubeRpc('app_errores_enviar', {p_id: idDispositivo(), p_errores: env}, 8000);
    // Se quita lo enviado; lo que se anotó mientras tanto queda para la próxima.
    const resto = erroresAnotados().map(x => { const y = env.find(e => e.m === x.m && e.w === x.w && e.v === x.v); return y ? Object.assign({}, x, {n: (x.n || 1) - (y.n || 1)}) : x; }).filter(x => x.n > 0);
    try { localStorage.setItem(ERR_KEY, JSON.stringify(resto)); } catch (_) {}
  } catch (e) { if (/app_errores|function|PGRST202|404/i.test(e.message)) _errSinV9 = true; } // base de datos aún sin la v9: no se insiste
  finally { _errEnvio = false; }
}
/* ── Avisos del administrador (docs/supabase_v10_avisos.sql): llegan con el aviso de uso, cada 2 minutos con la app abierta,
   y quedan a la vista hasta que el técnico toca «Leído». Se guardan en el teléfono para poder releerlos en Ajustes.
   Cada uno: {id, t: texto, c: fecha de envío, l: cuándo se leyó (0 = sin leer), e: 1 si la nube ya sabe que se leyó}. ── */
const AVISOS_KEY = 'casur_avisos';
let _avSinV10 = false, _avOcupado = false;
const avisosGuardados = () => { try { const x = JSON.parse(localStorage.getItem(AVISOS_KEY) || '[]'); return Array.isArray(x) ? x.filter(a => a && a.id !== undefined) : []; } catch (_) { return []; } };
const avisosGuardar = xs => { try { localStorage.setItem(AVISOS_KEY, JSON.stringify(xs.filter(a => !a.l).concat(xs.filter(a => a.l).slice(-30)))); } catch (_) {} };
const avisosSinLeer = () => avisosGuardados().filter(a => !a.l).sort((a, b) => String(a.c).localeCompare(String(b.c)));
function avisoCuando(c) { const d = new Date(c); return isNaN(d) ? '' : d.toLocaleString('es-NI', {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'}); }
async function avisosRevisar() {
  if (_avSinV10 || _avOcupado || !nubeLista() || !navigator.onLine) return;
  _avOcupado = true;
  try {
    // Lo que se marcó leído sin internet se avisa primero, para que la nube no lo devuelva como pendiente.
    const pend = avisosGuardados().filter(a => a.l && !a.e).map(a => a.id);
    if (pend.length) { await nubeRpc('avisos_leido', {p_id: idDispositivo(), p_avisos: pend}, 8000); avisosGuardar(avisosGuardados().map(a => pend.includes(a.id) ? Object.assign(a, {e: 1}) : a)); }
    const rs = await nubeRpc('avisos_leer', {p_id: idDispositivo()}, 8000) || [], ids = new Set(rs.map(r => r.id));
    const xs = avisosGuardados().filter(a => a.l || ids.has(a.id)); // un aviso que el administrador quitó deja de mostrarse
    let nuevos = 0;
    rs.forEach(r => { if (!xs.some(a => a.id === r.id)) { xs.push({id: r.id, t: String(r.texto || '').slice(0, 500), c: r.creado, l: 0, e: 0}); nuevos++; } });
    avisosGuardar(xs); pintarAviso(); if (nuevos) vibrar(250);
  } catch (e) { if (/avisos_le|function|PGRST202|404/i.test(e.message)) _avSinV10 = true; } // base de datos aún sin la v10: no se insiste
  finally { _avOcupado = false; }
}
/* La tarjeta del aviso sin leer más antiguo, arriba de la pantalla y por encima de todo lo demás. */
function pintarAviso() {
  const pend = avisosSinLeer(); let el = $('avisoAdm');
  if (!pend.length) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('section'); el.id = 'avisoAdm'; el.className = 'aviso-adm'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Aviso del administrador'); document.body.appendChild(el); }
  const a = pend[0];
  if (el.dataset.id === String(a.id) && el.dataset.n === String(pend.length)) return; // el mismo aviso: no se redibuja mientras se lee
  el.dataset.id = a.id; el.dataset.n = pend.length;
  el.innerHTML = `<div class="aviso-cab">${ico('megafono')}<b>Aviso del administrador</b><small>${esc(avisoCuando(a.c))}${pend.length > 1 ? ` · 1 de ${pend.length}` : ''}</small></div><p>${esc(a.t)}</p><button type="button" class="btn pri ancho" id="avisoLeido">${ico('check')} Leído</button>`;
  $('avisoLeido').onclick = () => avisoLeido(a.id);
}
function avisoLeido(id) {
  avisosGuardar(avisosGuardados().map(a => a.id === id ? Object.assign(a, {l: Date.now()}) : a)); pintarAviso();
  if (nubeLista() && navigator.onLine) nubeRpc('avisos_leido', {p_id: idDispositivo(), p_avisos: [id]}, 8000)
    .then(() => avisosGuardar(avisosGuardados().map(a => a.id === id ? Object.assign(a, {e: 1}) : a))).catch(() => {}); // sin internet se avisa en la próxima revisión
}
/* ── Acceso suspendido por el administrador: se borra la copia de los datos de este teléfono y se muestra el aviso.
   Queda marcado para que, aun sin internet, la app no vuelva a abrir; al desbloquearlo se recupera sola. ── */
const BLOQ_KEY = 'casur_bloqueado';
const estaBloqueado = () => { try { return localStorage.getItem(BLOQ_KEY) === '1'; } catch (_) { return false; } };
async function aplicarBloqueo(b) {
  if (b && !estaBloqueado()) {
    try { localStorage.setItem(BLOQ_KEY, '1'); } catch (_) {}
    try { const c = await caches.open(DATA_CACHE), base = new URL('./', location.href).href; for (const k of await c.keys()) if (k.url.startsWith(base)) await c.delete(k); } catch (_) {}
    pantallaBloqueo();
  } else if (!b && estaBloqueado()) { try { localStorage.removeItem(BLOQ_KEY); } catch (_) {} location.reload(); }
}
function pantallaBloqueo() {
  let el = document.getElementById('bloqueo'); if (el) return;
  el = document.createElement('div'); el.id = 'bloqueo'; el.className = 'pantalla-total';
  el.innerHTML = `<div><div class="pt-ic">${ico('lock')}</div><h1>Acceso suspendido</h1><p>El administrador suspendió el acceso de este teléfono a CASUR Maps. Si es un error, comuníquese con el Departamento de Negocios de Caña.</p></div>`;
  document.body.appendChild(el);
}
/* ── Qué zonas y fincas ve este teléfono: lo elige el administrador en el panel de Usuarios (sin límite = todo).
   Los lotes fuera del alcance no se cargan: no aparecen en el mapa, la búsqueda, el Resumen ni las exportaciones.
   El administrador (PIN desbloqueado) siempre ve todo. ── */
const ALC_KEY = 'casur_alcance';
const normAlcance = a => a && typeof a === 'object' && ((a.zonas || []).length || (a.fincas || []).length) ? {zonas: (a.zonas || []).map(String), fincas: (a.fincas || []).map(String)} : null;
function alcanceGuardado() { try { return normAlcance(JSON.parse(localStorage.getItem(ALC_KEY) || 'null')); } catch (_) { return null; } }
const alcanceActivo = () => typeof adminOk === 'function' && adminOk() ? null : alcanceGuardado();
function textoAlcance(a) {
  if (!a) return 'Todo';
  const p = [];
  if (a.zonas.length) p.push((a.zonas.length === 1 ? 'Zona ' : 'Zonas ') + a.zonas.join(', '));
  if (a.fincas.length) p.push(a.fincas.length <= 2 ? a.fincas.join(', ') : a.fincas.length + ' fincas');
  return p.join(' · ');
}
function aplicarAlcance(a) {
  const n = normAlcance(a), nuevo = n ? JSON.stringify(n) : '';
  let viejo = ''; try { viejo = localStorage.getItem(ALC_KEY) || ''; } catch (_) {}
  if (nuevo === viejo) return;
  try { if (nuevo) localStorage.setItem(ALC_KEY, nuevo); else localStorage.removeItem(ALC_KEY); localStorage.setItem('casur_alcance_aviso', '1'); } catch (_) {}
  if (typeof adminOk === 'function' && adminOk()) return; // el administrador sigue viendo todo
  // Se aplica recargando, salvo que esté llenando algo: entonces al volver a abrir la app.
  const ocupado = (document.getElementById('hoja') && document.getElementById('hoja').classList.contains('abierta')) || (typeof calFormAbierto === 'function' && calFormAbierto()) || (typeof AG !== 'undefined' && !!AG.est); // no se recarga en medio de una evaluación ni de una medición con GPS
  if (!ocupado) location.reload(); else toast('El administrador cambió las zonas y fincas que puede ver. Se aplicará al volver a abrir la app.', {fijo: true, accion: 'Aplicar', alAccion: () => location.reload()});
}
/* ── Módulo Cosecha: oculto salvo para el administrador y los teléfonos a los que él se lo activa en el panel de Usuarios.
   Sin la v5 en Supabase la respuesta no trae «cosecha» y el módulo queda solo para el administrador. ── */
/* Igual para el módulo Control de calidad (v6). */
const COS_KEY = 'casur_cosecha', CALP_KEY = 'casur_calidad_ok', COORD_KEY = 'casur_coord', CALADM_KEY = 'casur_calidad_adm', TOPO_KEY = 'casur_topo';
const permitidoModulo = k => { try { return localStorage.getItem(k) === '1'; } catch (_) { return false; } };
const cosechaPermitida = () => permitidoModulo(COS_KEY), calidadPermitida = () => permitidoModulo(CALP_KEY);
const coordPermitido = () => permitidoModulo(COORD_KEY); // Coordinador de cosecha (v7): cambia el programa y ve Cosecha
const coordOk = () => (typeof adminOk === 'function' && adminOk()) || coordPermitido();
const cosechaOk = () => (typeof adminOk === 'function' && adminOk()) || cosechaPermitida() || coordPermitido();
const calidadOk = () => (typeof adminOk === 'function' && adminOk()) || calidadPermitida();
function aplicarModulo(k, ok, nombre) {
  const v = ok === true; if (v === permitidoModulo(k)) return;
  try { if (v) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch (_) {}
  if (typeof ajustarNav === 'function') ajustarNav();
  if (!(typeof adminOk === 'function' && adminOk())) toast(v ? `El administrador le activó el módulo ${nombre}.` : `El administrador quitó el módulo ${nombre} de este teléfono.`, {tipo: v ? 'bien' : ''});
}
const aplicarCosecha = ok => aplicarModulo(COS_KEY, ok, 'Cosecha'), aplicarCalidad = ok => aplicarModulo(CALP_KEY, ok, 'Control de calidad');
/* Topografía (v18): curvas de nivel en el mapa, para los teléfonos a los que el administrador les da el permiso (topo.js). */
const topoPermitida = () => permitidoModulo(TOPO_KEY), topoOk = () => (typeof adminOk === 'function' && adminOk()) || topoPermitida();
function aplicarTopo(ok) { const antes = topoPermitida(); aplicarModulo(TOPO_KEY, ok, 'Topografía'); if (antes === topoPermitida()) return; if (!topoOk() && typeof topoSinPermiso === 'function') topoSinPermiso(); else if (typeof topoAplicar === 'function') topoAplicar(); }
/* Administrador de Calidad (v12): un teléfono al que el administrador le da el permiso en el panel de Usuarios. Cambia los
   parámetros de calidad sin la clave del panel; no ve el panel de Usuarios ni nada fuera de Control de calidad.
   Internet lo vuelve a revisar en cada guardado: la marca del teléfono solo decide qué se muestra. */
const calAdmRol = () => permitidoModulo(CALADM_KEY) && calidadPermitida();
const calAdminOk = () => (typeof adminOk === 'function' && adminOk()) || calAdmRol();
function aplicarCalAdm(ok) {
  const v = ok === true; if (v === permitidoModulo(CALADM_KEY)) return;
  try { if (v) localStorage.setItem(CALADM_KEY, '1'); else localStorage.removeItem(CALADM_KEY); } catch (_) {}
  if (!(typeof adminOk === 'function' && adminOk())) toast(v ? 'Ahora es Administrador de Calidad: puede cambiar los parámetros de calidad.' : 'Este teléfono ya no es Administrador de Calidad.', {tipo: v ? 'bien' : ''});
  if (!v && typeof calParSinPermiso === 'function') calParSinPermiso(); // lo que no había enviado ya no se puede enviar
  if (!v && !calAdminOk() && typeof qtOlvidar === 'function') qtOlvidar(); // lo que bajó del tablero en línea se borra de este teléfono
  if (document.body.dataset.tab === 'calidad' && typeof renderCalidad === 'function') renderCalidad();
  // Si la hoja de Parámetros está abierta (no solo en la página) y ya no puede editar, vuelve a solo lectura
  if (!v && !calAdminOk() && $('parGuardar') && $('hoja').classList.contains('abierta') && typeof abrirParCal === 'function') abrirParCal();
}
/* Código corto del teléfono (sale de su identificador, que nunca se muestra): el técnico lo lee en Ajustes → Estado de la app
   y el administrador lo compara en el panel de Usuarios antes de dar un permiso, para no dárselo a otro con el mismo nombre. */
function codigoTelefono(id = idDispositivo()) {
  let h = 0x811c9dc5; const s = 'casur:' + id;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = '';
  for (let i = 0; i < 6; i++) { c += A[h & 31]; h = (h >>> 5) | ((h & 31) << 27); }
  return c.slice(0, 3) + '-' + c.slice(3);
}
const aplicarCoord = ok => { aplicarModulo(COORD_KEY, ok, 'Coordinador de cosecha'); if (typeof progRefrescar === 'function' && COSECHA) progRefrescar(); };
function zonaPrincipalFincas(pares) {
  const c = {}; pares.forEach(([h, z]) => { if (!h || !z) return; const o = c[h] || (c[h] = {}); o[z] = (o[z] || 0) + 1; });
  const r = {}; Object.entries(c).forEach(([h, o]) => { r[h] = Object.entries(o).sort((a, b) => b[1] - a[1])[0][0]; }); return r;
}
/* Registro obligatorio: sin nombre y apellido no se muestra la app. */
function pedirRegistro() {
  return new Promise(res => {
    const el = document.createElement('div'); el.id = 'registro'; el.className = 'pantalla-total claro';
    el.innerHTML = `<form id="regForm" autocomplete="on" novalidate>
      <img src="./assets/logo_casur.png" alt="CASUR">
      <h1>Bienvenido a CASUR Maps</h1>
      <p>Para usar la app, registre su nombre. Queda asociado a este teléfono.</p>
      <label class="campo">Nombre y apellido<input id="regNombre" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="go" required minlength="5" placeholder="Ej.: Juan Pérez"></label>
      <p id="regErr" class="campo-error" hidden></p>
      <button type="submit" class="btn pri ancho grande">Entrar</button>
      <small class="reg-nota">La app registra de forma anónima el uso de este teléfono (versión y última apertura) y no sigue por dónde anda. Con el módulo Control de calidad, las evaluaciones terminadas se guardan también en línea para la gerencia agrícola, con la ubicación de sus estaciones y sin las fotos; mientras se llenan, se ve en línea el lote, la labor, cuántas estaciones llevan y el resultado parcial (sin las mediciones ni la ubicación).</small>
    </form>`;
    document.body.appendChild(el);
    setTimeout(() => { const i = document.getElementById('regNombre'); if (i) i.focus(); }, 300);
    el.querySelector('form').addEventListener('submit', ev => {
      ev.preventDefault();
      const n = document.getElementById('regNombre').value.trim().replace(/\s+/g, ' '), err = document.getElementById('regErr');
      if (n.length < 5 || n.split(' ').length < 2) { err.hidden = false; err.textContent = 'Escriba su nombre y apellido.'; return; }
      S.tecnico = n.slice(0, 60); guardarAjustes(); el.remove(); res();
    });
  });
}
let _latidosOn = false;
function iniciarLatidos() {
  if (!nubeLista() || _latidosOn) return; _latidosOn = true;
  pintarAviso(); // un aviso sin leer sigue a la vista aunque se abra la app sin internet
  latido(true); clearInterval(_latidoT); _latidoT = setInterval(() => latido(false), 120000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') latido(false); });
}

let DATA = null, META = {}, RESUMEN = {}, LOTES = {}, FINCAS = {}, HIST = null, COSECHA = null, INTER = null;

const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('es-NI', {maximumFractionDigits: 2});
const nf0 = new Intl.NumberFormat('es-NI', {maximumFractionDigits: 0});
/* Formateadores únicos de cifras (Resumen, tarjeta, finca y renovación):
   TCH, t/ha y edad con 1 decimal fijo (61.6 · 79.0); ha y toneladas agregadas sin decimales (9,102 ha · 560,673 t);
   área de un lote o tablón con 1 decimal fijo (12.4 ha); variaciones con signo (+16.5 · −3.0 · +812). */
const nfTch = new Intl.NumberFormat('es-NI', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const nfHa = nf0, nfT = nf0, nfHaLote = nfTch;
const fmtTch = v => num(v) === null ? '—' : nfTch.format(Number(v));
const fmtHaLote = v => num(v) === null ? '—' : nfHaLote.format(Number(v)) + ' ha';
// Área de un tablón: dos decimales fijos (3.47 ha).
const nfHaTab = new Intl.NumberFormat('es-NI', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const fmtHaTab = v => num(v) === null ? '—' : nfHaTab.format(Number(v)) + ' ha';
const signo = (v, f = nfTch) => { const t = f.format(Math.abs(v)); return (/[1-9]/.test(t) ? (v > 0 ? '+' : '−') : '') + t; };
const conUnidad = (valor, u) => `${valor}<small>${u}</small>`; // unidad pequeña dentro de una cifra KPI
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[m]));
const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const fmtN = (v, suf = '', f = nf) => num(v) === null ? '—' : f.format(Number(v)) + suf;
const codKey = v => String(v ?? '').trim().toUpperCase();
const sinTildes = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const hoyLocal = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
function parseISO(s) {
  if (!s) return null;
  const p = String(s).slice(0, 10).split('-').map(Number);
  if (p.length < 3 || !p[0] || !p[1] || !p[2]) return null;
  const d = new Date(p[0], p[1] - 1, p[2]);
  return Number.isNaN(d.getTime()) ? null : d;
}
function fechaCortaDM(iso) { const d = parseISO(iso); return d ? `${String(d.getDate()).padStart(2, '0')} ${MES_CORTO_C[d.getMonth()]}` : '—'; }
const MES_CORTO_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fechaCorta(iso) { const d = parseISO(iso); return d ? d.toLocaleDateString('es-NI', {day: '2-digit', month: 'short', year: 'numeric'}) : '—'; }
function diasDesde(iso) { const d = parseISO(iso); return d ? Math.max(0, Math.round((hoyLocal() - d) / 86400000)) : null; }
function fmtDur(ms) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : (m ? `${m} min` : `${s} s`); }
function fmtDist(m) { return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`; }
function haversineM(lon1, lat1, lon2, lat2) {
  const R = 6371008.8, r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/* ── Iconos de línea propios (mismo trazo en todos los teléfonos; reemplazan a los emojis) ── */
const ICONOS = {
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevUp: '<path d="M6 15l6-6 6 6"/>', flag: '<path d="M5 21V4m0 1h11l-2 4 2 4H5"/>', megafono: '<path d="M4 10v4h3l8 4V6l-8 4H4z"/><path d="M7 14l1 5h2.5"/><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5"/>', users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/>', heli: '<path d="M4 4h16M12 4v3.5"/><path d="M10 7.5h3.5A5.5 5.5 0 0 1 19 13v1a2 2 0 0 1-2 2h-5.5A3.5 3.5 0 0 1 8 12.5V9.5a2 2 0 0 1 2-2z"/><path d="M8 11 2.5 10M2.5 8v4"/><path d="M13.5 7.6v3.9H19"/><path d="M8 19.5h11M11 16v3.5M16 16v3.5"/>', chevDown: '<path d="M6 9l6 6 6-6"/>', chevLeft: '<path d="M15 6l-6 6 6 6"/>', chevRight: '<path d="M9 6l6 6-6 6"/>',
  nav: '<path d="M20.5 3.5 3.5 10.6l7 2.9 2.9 7z"/>', pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.3"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>', starFill: '<path fill="currentColor" d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  listPlus: '<path d="M4 7h10M4 12h10M4 17h6M17 14v6M14 17h6"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  zoomIn: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3M11 8.5v5M8.5 11h5"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>', trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>', rotate: '<path d="M5 9a8 8 0 1 1-1 5M5 4v5h5"/>',
  home: '<path d="M4 11l8-7 8 7M6 10v10h12V10"/>', lot: '<rect x="5" y="5" width="14" height="14" rx="2"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  file: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>', route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', play: '<path d="M8 5l11 7-11 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>', ruler: '<path d="M4 16L16 4l4 4L8 20zM8 12l2 2M11 9l2 2M14 6l2 2"/>',
  hexagon: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>', map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>', download: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  swap: '<path d="M4 8h14M15 5l3 3-3 3M20 16H6M9 13l-3 3 3 3"/>', layers: '<path d="M12 3 2 8.5 12 14l10-5.5L12 3z"/><path d="m2 13 10 5.5L22 13"/>', undo: '<path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2"/>',
  board: '<rect x="4" y="4" width="7" height="9" rx="1.5"/><rect x="13" y="4" width="7" height="5" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/><rect x="4" y="15" width="7" height="5" rx="1.5"/>',
  leaf: '<path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l8-8"/>', bug: '<ellipse cx="12" cy="14" rx="4" ry="5"/><path d="M12 9V7M9 5l1.5 2.5M15 5l-1.5 2.5M8 12H4M20 12h-4M8 16l-3 2M16 16l3 2"/>',
  droplet: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  sparse: '<path d="M4 20V9M9 20v-5M20 20V7"/><path stroke-dasharray="1.5 3" d="M14.5 20v-9"/>', barrier: '<path d="M4 9h16v5H4zM7 14v6M17 14v6M8 9l-3 5M13 9l-3 5M18 9l-3 5"/>',
  calidad: '<path d="M9 3h6v3H9z"/><path d="M9 4.5H6V21h12V4.5h-3"/><path d="m9 13.5 2 2 4-4"/>',
  car: '<path d="M2.5 16.5v-5h8l1.8-4h4.4l2 4h1.8a1 1 0 0 1 1 1v4h-2.2M6.8 16.5h8.4"/><path d="M10.5 11.5h8.2"/><circle cx="5" cy="17" r="1.9"/><circle cx="17.2" cy="17" r="1.9"/>',
  walk: '<circle cx="13" cy="4.2" r="1.9"/><path d="M9.5 21l2-5.2-1.6-2.6 1.3-5 3.2 2.6 3 .9M11.2 8.2 8 9.8l-1 3.4M11.5 15.8l3.2 2 1 3.2"/>',
  truck: '<path d="M3 7h10v9H3zM13 10h4l3 3v3h-7z"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>', eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  sprout: '<path d="M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2.5-5 6-5 0 3-2.5 5-6 5z"/>', flask: '<path d="M10 3h4M10.5 3v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4A1.5 1.5 0 0 0 19 19L13.5 9V3M8 15h8"/>',
  dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ICONOS.lot}</svg>`;
const ICONO_CAT = {Seguimiento: 'eye', Siembra: 'sprout', Madurante: 'flask', Maleza: 'leaf', Plaga: 'bug', 'Sequía': 'sun', 'Despoblación': 'sparse', Riego: 'droplet', Acceso: 'barrier', Cosecha: 'truck', Otro: 'dots'};

const urlLlegar = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}&travelmode=driving`;
/* Enlace "Llegar" para las listas donde se elige a qué lote ir. */
function llegarHtml(cod, lat, lng) {
  if (lat === undefined || lat === '' || lat === null) { const c = centroideLote(LOTES[cod]); if (!c) return ''; lat = c[0]; lng = c[1]; }
  return `<a class="llegar" href="${urlLlegar(lat, lng)}" target="_blank" rel="noopener" aria-label="Cómo llegar al lote ${esc(cod)}">${ico('nav')}</a>`;
}

/* ── Avisos no bloqueantes (reemplazan a alert) ──
   Snackbar abajo, sobre la barra de navegación o la tarjeta, sin tapar chips, botones flotantes ni la X de las hojas.
   Se ve uno a la vez: un aviso nuevo reemplaza al pasajero que hubiera; los fijos (con acción pendiente o progreso)
   quedan en cola detrás, con un contador «+N», y se cierran con ✕ o deslizándolos de lado.
   opts: tipo ('bien' | 'mal'), accion + alAccion, accion2 + alAccion2 (segundo botón), ms, fijo, clave (un aviso con la misma clave no se repite: se actualiza). */
function toast(msg, opts = {}) {
  const box = $('toasts'); if (!box) return;
  colaAvisos(box);
  if (opts.clave) { const ya = [...box.children].find(t => t.dataset.clave === opts.clave); if (ya) ya.remove(); }
  box.querySelectorAll('.toast:not(.fijo)').forEach(t => t.remove()); // un aviso a la vez: no tapar la pantalla
  // Duración: los avisos importantes (de error o que antes quedaban fijos con un botón) se ven 15 s; el resto, máximo 5 s.
  // Solo quedan fijos los de progreso (descargas), que se cierran solos al terminar.
  const progreso = opts.fijo && !opts.accion && opts.tipo !== 'mal';
  const dur = progreso ? 0 : (opts.tipo === 'mal' || opts.fijo) ? 15000 : Math.min(opts.ms || (opts.accion ? 5000 : 3200), 5000);
  if (!progreso) opts = Object.assign({}, opts, {fijo: false});
  const el = document.createElement('div');
  el.className = 'toast ' + (opts.tipo || '') + (progreso ? ' fijo' : '') + (opts.accion && opts.accion2 ? ' dos-acc' : '');
  el.setAttribute('role', opts.tipo === 'mal' ? 'alert' : 'status');
  if (opts.clave) el.dataset.clave = opts.clave;
  // Los botones van juntos (t-btns): si no caben junto al texto, bajan los dos a una segunda fila, a la derecha.
  const btns = (opts.accion ? `<button type="button" class="t-acc">${esc(opts.accion)}</button>` : '') +
    (opts.accion && opts.accion2 ? `<button type="button" class="t-acc2">${esc(opts.accion2)}</button>` : '') +
    (progreso || dur === 15000 ? `<button type="button" class="t-x" aria-label="Cerrar aviso">${ico('x')}</button>` : '');
  el.innerHTML = `<span>${esc(msg)}</span>` + (btns ? `<span class="t-btns">${btns}</span>` : '');
  box.appendChild(el);
  const cerrar = () => el.remove();
  if (opts.accion) el.querySelector('.t-acc').addEventListener('click', () => { cerrar(); opts.alAccion && opts.alAccion(); });
  if (opts.accion && opts.accion2) el.querySelector('.t-acc2').addEventListener('click', () => { cerrar(); opts.alAccion2 && opts.alAccion2(); });
  const x = el.querySelector('.t-x'); if (x) x.addEventListener('click', cerrar);
  deslizarAviso(el, cerrar);
  if (!progreso) setTimeout(cerrar, dur);
  return el;
}
/* Deslizar de lado (más de 70 px o un gesto rápido) descarta el aviso; si no, vuelve a su sitio. */
function deslizarAviso(el, cerrar) {
  let x0 = null, t0 = 0, dx = 0;
  el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; x0 = e.clientX; t0 = Date.now(); dx = 0; el.style.transition = 'none'; try { el.setPointerCapture(e.pointerId); } catch (_) {} });
  el.addEventListener('pointermove', e => { if (x0 === null) return; dx = e.clientX - x0; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(Math.max(.2, 1 - Math.abs(dx) / 220)); });
  const fin = () => {
    if (x0 === null) return; x0 = null; el.style.transition = '';
    if (Math.abs(dx) > 70 || (Math.abs(dx) > 30 && Date.now() - t0 < 250)) { el.style.transform = `translateX(${dx > 0 ? 120 : -120}%)`; el.style.opacity = '0'; setTimeout(cerrar, 160); }
    else { el.style.transform = ''; el.style.opacity = ''; }
  };
  el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', fin);
}
/* Cola: solo el último aviso se ve; el contador dice cuántos fijos esperan detrás. --aviso-h deja sitio a la leyenda. */
let _colaObs = null;
function colaAvisos(box) {
  if (_colaObs) return;
  const pintar = () => {
    const ts = [...box.children].filter(t => t.classList.contains('toast')), ult = ts[ts.length - 1];
    ts.forEach(t => { t.hidden = t !== ult; const c = t.querySelector('.t-mas'); if (c && t !== ult) c.remove(); });
    if (ult) {
      let c = ult.querySelector('.t-mas');
      if (ts.length > 1) { if (!c) { c = document.createElement('em'); c.className = 't-mas'; ult.insertBefore(c, ult.children[1] || null); } c.textContent = '+' + (ts.length - 1); c.title = (ts.length - 1) + ' aviso(s) más'; }
      else if (c) c.remove();
    }
    document.body.classList.toggle('con-aviso', !!ult);
    ubicarAvisos();
  };
  _colaObs = new MutationObserver(pintar); _colaObs.observe(box, {childList: true});
  window.addEventListener('resize', ubicarAvisos);
}
/* Con la tarjeta del lote abierta el aviso va sobre ella; si ahí ya no cabe bajo el buscador y los chips (teléfono
   pequeño, letra grande o aviso largo), baja junto a la barra de navegación, como con la tarjeta completa. */
function ubicarAvisos() {
  const box = $('toasts'); if (!box) return;
  const ult = [...box.children].filter(t => t.classList.contains('toast') && !t.hidden).pop(), b = document.body;
  let bajo = false;
  if (ult && b.dataset.tab === 'mapa' && b.classList.contains('con-card') && !b.classList.contains('card-full')) {
    b.classList.remove('aviso-bajo');
    const tope = Math.max($('arriba').getBoundingClientRect().bottom, $('chips').getBoundingClientRect().bottom);
    bajo = ult.getBoundingClientRect().top < tope + 20; // 20 px: margen y la animación de entrada
  }
  b.classList.toggle('aviso-bajo', bajo);
  const h = ult ? Math.round(ult.getBoundingClientRect().height) + 'px' : '0px';
  if (b.style.getPropertyValue('--aviso-h') !== h) { b.style.setProperty('--aviso-h', h); if (typeof etiquetasDebounce === 'function') setTimeout(etiquetasDebounce, 260); } // la leyenda se mueve: recolocar etiquetas
}
function vibrar(ms = 60) { if (S.vibrar && navigator.vibrate && !(typeof VUELO !== 'undefined' && VUELO.on)) { try { navigator.vibrate(ms); } catch (_) {} } }

/* ── Ajustes persistentes ── */
const AJUSTES_KEY = 'casur_maps_ajustes_v2';
const S = Object.assign({
  tecnico: '', cargo: '', gpsPerfil: 'vehiculo', tema: 'campo', pantalla: true, vibrar: true, medSonido: true,
  colorear: 'zona', etiquetas: true, base: 'claro', selModo: 'lote', orientacion: 'rumbo', gpsAuto: true, verRegistros: true, letra: 'normal', tableroAbrir: false, giro: 'suave', etqNc: true, escenario: 'opt'
}, leerLS(AJUSTES_KEY, {}));
if (!S.capaDef) { if (S.colorear === 'ninguno') S.colorear = 'zona'; S.capaDef = 1; } // V041226N: el mapa abre coloreado por zona; quien después elija «Sin color» lo conserva
if (!('giro' in leerLS(AJUSTES_KEY, {})) && S.orientacion === 'norte') S.giro = 'sin'; // quien ya usaba norte arriba lo conserva
S.orientacion = S.giro === 'sin' ? 'norte' : 'rumbo';
function guardarAjustes() { escribirLS(AJUSTES_KEY, S); }
function leerLS(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch (_) { return def; } }
function escribirLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Almacenamiento lleno: exporte y limpie la bitácora.', {tipo: 'mal'}); return false; } }
/* Tema "auto": alto contraste de día y oscuro de noche (19:00 a 05:30), por hora y no por el ajuste del teléfono,
   para que la app nunca quede oscura bajo el sol. */
function temaEfectivo() {
  if (S.tema !== 'auto') return S.tema || 'campo';
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
  return h >= 19 || h < 5.5 ? 'oscuro' : 'campo';
}
function aplicarTema() { const e = document.documentElement; e.dataset.tema = temaEfectivo(); e.dataset.letra = S.letra || 'normal'; }
setInterval(() => { if (S.tema === 'auto' && document.documentElement.dataset.tema !== temaEfectivo()) { aplicarTema(); if (typeof capaLotes !== 'undefined' && capaLotes) { capaLotes.setStyle(estiloFeat); pintarSeleccion(); } } }, 60000);
/* Confirmación visual breve al guardar. */
function confirmar(txt) {
  const el = document.createElement('div'); el.className = 'confirma';
  el.innerHTML = `<div><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l8 8 15-17"/></svg><b>${esc(txt)}</b></div>`;
  document.body.appendChild(el); setTimeout(() => el.classList.add('fuera'), 900); setTimeout(() => el.remove(), 1250);
}

/* Pregunta con dos botones dentro de la app (confirm() del navegador se ve ajeno y bloquea la página).
   Devuelve una promesa: true con «si», false con «no», el fondo, Escape o Atrás. El botón seguro queda enfocado. */
let _pregunta = null;
function preguntar(titulo, texto, si = 'Aceptar', no = 'Cancelar') {
  cerrarPregunta(false);
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'pregunta-fondo';
    el.innerHTML = `<div class="pregunta" role="alertdialog" aria-modal="true" aria-labelledby="pregTit"${texto ? ' aria-describedby="pregTxt"' : ''}><b id="pregTit">${esc(titulo)}</b>${texto ? `<p id="pregTxt">${esc(texto)}</p>` : ''}<div class="acciones"><button type="button" class="btn ter" data-r="0">${esc(no)}</button><button type="button" class="btn peligro" data-r="1">${esc(si)}</button></div></div>`;
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) cerrarPregunta(b.dataset.r === '1'); else if (e.target === el) cerrarPregunta(false); });
    document.body.appendChild(el); _pregunta = {el, res};
    el.querySelector('[data-r="0"]').focus({preventScroll: true});
  });
}
function cerrarPregunta(v) { const p = _pregunta; if (!p) return false; _pregunta = null; p.el.remove(); p.res(v); return true; }

/* ── Datos de campo que solo viven en este teléfono ──
   Se pide al navegador que no los borre si le falta espacio (almacenamiento persistente) y se anota cuándo se exportó
   cada módulo, para avisar cuando hay registros que todavía no salieron del teléfono. */
const EXP_KEY = 'casur_exportado';
let _persistente = null; // true, false o null (el navegador no lo informa)
async function pedirPersistencia() {
  try { if (!navigator.storage || !navigator.storage.persist) return null; _persistente = await navigator.storage.persisted() || await navigator.storage.persist(); }
  catch (_) { _persistente = null; }
  return _persistente;
}
const exportados = () => { try { const x = JSON.parse(localStorage.getItem(EXP_KEY) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (_) { return {}; } };
function marcarExportado(k) { const x = exportados(); x[k] = new Date().toISOString(); try { localStorage.setItem(EXP_KEY, JSON.stringify(x)); } catch (_) {} }
/* fechas: lista de fechas (ISO o ms) de los registros. Devuelve cuántos son posteriores a la última exportación y los días del más viejo. */
function sinExportar(k, fechas) {
  const e = exportados()[k], t0 = e ? new Date(e).getTime() : 0, xs = fechas.map(f => new Date(f).getTime()).filter(t => Number.isFinite(t) && t > t0);
  return {n: xs.length, dias: xs.length ? Math.floor((Date.now() - Math.min(...xs)) / 864e5) : 0, nunca: !e};
}
/* Aviso cuando hay registros sin exportar desde hace 3 días o más (o 20 o más): ofrece exportar en ese momento. */
function avisoExportarHtml(se, [uno, varios, fem], boton) {
  if (!se.n || (se.dias < 3 && se.n < 20)) return '';
  return `<div class="nota est-medio aviso-exp">${ico('alert')} <span><b>${nf0.format(se.n)} ${se.n === 1 ? uno : varios} sin exportar</b>${se.dias ? ` (${se.n === 1 ? '' : fem ? 'la más vieja, ' : 'el más viejo, '}de hace ${se.dias} día${se.dias === 1 ? '' : 's'})` : ''}. Solo ${se.n === 1 ? 'está' : 'están'} en este teléfono: si se pierde o se borra el navegador, se ${se.n === 1 ? 'pierde' : 'pierden'}. ${boton}</span></div>`;
}

/* ── IndexedDB: clave/valor para visitas y recorrido (sin el límite de ~5 MB de localStorage) ── */
let _kvDb = null;
function kvDb() {
  if (_kvDb) return _kvDb;
  _kvDb = new Promise((res, rej) => {
    const r = indexedDB.open('casur_maps_v2', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { const db = r.result; db.onclose = () => { _kvDb = null; }; db.onversionchange = () => { db.close(); _kvDb = null; }; res(db); };
    r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('base bloqueada'));
  });
  _kvDb.catch(() => { _kvDb = null; }); // si falla, el próximo intento vuelve a abrir la base
  return _kvDb;
}
async function kvGet(k, def = null) {
  try { const db = await kvDb(); return await new Promise((res, rej) => { const tx = db.transaction('kv'), q = tx.objectStore('kv').get(k); q.onsuccess = () => res(q.result ?? def); q.onerror = () => rej(q.error); tx.onabort = () => rej(tx.error || new Error('abortada')); }); }
  catch (e) { _kvDb = null; console.warn('[CASUR] kvGet', e); return def; }
}
async function kvSet(k, v) {
  try { const db = await kvDb(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('abortada')); }); return true; }
  catch (e) { _kvDb = null; console.warn('[CASUR] kvSet', e); return false; }
}

/* ── Fotos: misma base que versiones anteriores para conservar lo ya guardado en los teléfonos ── */
function fotoDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('casur_maps_fotos_v18', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('photos')) r.result.createObjectStore('photos', {keyPath: 'id'}); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function fotoTx(modo, fn) {
  const db = await fotoDb();
  return new Promise((res, rej) => { const tx = db.transaction('photos', modo); const q = fn(tx.objectStore('photos')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('abortada')); });
}
const fotoPut = rec => fotoTx('readwrite', s => s.put(rec));
const fotoGet = id => fotoTx('readonly', s => s.get(id));
const fotoDel = id => fotoTx('readwrite', s => s.delete(id));
const fotoAll = () => fotoTx('readonly', s => s.getAll()).then(r => r || []);
/* Reduce la foto a 1600 px y JPEG 80 % (~300 KB) antes de guardarla. */
function comprimirFoto(file, max = 1600, q = 0.8) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No se pudo leer la foto')); };
    img.src = url;
  });
}

/* ── Descargas y ZIP mínimo (sin compresión) para exportar bitácora con fotos ── */
function descargarBlob(nombre, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 800);
}
/* Enviar archivos por WhatsApp (u otra app) con la hoja de compartir del teléfono.
   Chrome (Android, Samsung Internet) solo deja compartir PDF, imágenes y texto: aunque canShare diga que sí, rechaza el
   Excel con NotAllowedError. Por eso ahí el Excel queda en Descargas para adjuntarlo; en iPhone van juntos.
   Si generar tardó y el teléfono ya no cuenta el toque, el aviso trae «Enviar»; si tampoco así se abre, quedan en Descargas. */
const COMPARTIBLE_CHROME = /\.(pdf|jpe?g|jfif|png|gif|webp|bmp|ico|tiff?|svgz?|txt|text|csv|html?|css|mp3|mp4|m4a|m4v|mpe?g|oga|ogg|opus|wav|weba|webm|flac)$/i;
const navChromium = () => !!navigator.userAgentData || (/Chrome\/|SamsungBrowser/.test(navigator.userAgent) && !/iPhone|iPad|iPod/.test(navigator.userAgent));
async function compartirArchivos(archivos, texto) {
  const fs = archivos.map(a => new File([a.blob], a.nombre, {type: a.blob.type || 'application/octet-stream'})), chrome = navChromium();
  const puede = xs => { try { return !!(navigator.share && navigator.canShare && navigator.canShare({files: xs})) && (!chrome || xs.every(f => COMPARTIBLE_CHROME.test(f.name))); } catch (_) { return false; } };
  const ok = puede(fs) ? fs.map(() => true) : fs.map(f => puede([f])), van = fs.filter((f, i) => ok[i]), quedan = archivos.filter((a, i) => !ok[i]);
  const bajar = xs => xs.forEach((a, i) => setTimeout(() => descargarBlob(a.nombre, a.blob), i * 600));
  const tipo = a => { const x = a.nombre.split('.').pop().toLowerCase(); return x === 'xlsx' ? 'el Excel' : x === 'pdf' ? 'el PDF' : a.nombre; }, tipos = xs => xs.map(tipo).join(' y ');
  const may = t => t[0].toUpperCase() + t.slice(1);
  const nota = quedan.length ? `${may(tipos(quedan))} quedó en Descargas (este teléfono no deja enviarlo desde la app): en el chat de WhatsApp toque el clip → Documento y elíjalo.` : '';
  if (!van.length) { bajar(archivos); toast(`Este teléfono no deja compartir desde la app: ${tipos(archivos)} quedaron en Descargas. En WhatsApp, adjúntelos con el clip → Documento.`, {tipo: 'bien', fijo: true}); return 'descarga'; }
  bajar(quedan);
  const fallo = () => { bajar(archivos.filter((a, i) => ok[i])); toast(`El teléfono no abrió la hoja de compartir: ${tipos(archivos)} quedaron en Descargas. En WhatsApp, adjúntelos con el clip → Documento.`, {tipo: 'mal'}); return 'error'; };
  // reintento: true al tocar «Enviar» (si tampoco así se abre, no se insiste)
  const enviar = async reintento => {
    const conToque = !navigator.userActivation || navigator.userActivation.isActive;
    try { await navigator.share({files: van, text: texto}); if (nota) toast(nota, {fijo: true}); return 'ok'; }
    catch (e) { const n = e && e.name; if (n === 'AbortError') return 'cancelado';
      if (n === 'NotAllowedError' && !reintento && !(navigator.userActivation && conToque)) return 'gesto';
      return fallo(); } };
  // Sin el toque del usuario (generar tardó) la hoja no se abre: se pide de una vez tocar «Enviar»
  const r = navigator.userActivation && !navigator.userActivation.isActive ? 'gesto' : await enviar(false);
  if (r === 'gesto') toast(`Informe listo para enviar.${nota ? ' ' + nota : ''}`, {accion: 'Enviar', fijo: true, alAccion: () => enviar(true)});
  return r;
}
const descargarTexto = (nombre, txt, mime = 'text/plain;charset=utf-8') => descargarBlob(nombre, new Blob([txt], {type: mime}));
const csvLinea = arr => arr.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',');
let _crcT = null;
function crc32(u8) {
  if (!_crcT) { _crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; _crcT[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = _crcT[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/* Fecha y hora locales en formato DOS (el que guarda el ZIP); sin fecha válida se usa la de ahora. */
function fechaDos(f) {
  const d = f instanceof Date && !isNaN(f) ? f : new Date(), y = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  return {hora: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dia: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()};
}
function crearZip(archivos) { // [{nombre, datos: Uint8Array, fecha?: Date, comp?: Uint8Array (datos ya comprimidos con deflate)}]
  const enc = new TextEncoder(), partes = [], central = []; let off = 0;
  const u16 = v => new Uint8Array([v & 255, v >>> 8 & 255]), u32 = v => new Uint8Array([v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255]);
  const cat = arr => { const t = new Uint8Array(arr.reduce((s, a) => s + a.length, 0)); let o = 0; arr.forEach(a => { t.set(a, o); o += a.length; }); return t; };
  archivos.forEach(f => {
    const nom = enc.encode(f.nombre), crc = crc32(f.datos), n = f.datos.length, fd = fechaDos(f.fecha), dat = f.comp || f.datos;
    const comun = [u16(20), u16(0x0800), u16(f.comp ? 8 : 0), u16(fd.hora), u16(fd.dia), u32(crc), u32(dat.length), u32(n), u16(nom.length), u16(0)];
    const local = cat([u32(0x04034b50), ...comun, nom, dat]);
    central.push(cat([u32(0x02014b50), u16(20), ...comun, u16(0), u16(0), u16(0), u32(0), u32(off), nom]));
    partes.push(local); off += local.length;
  });
  const cd = cat(central);
  return new Blob([...partes, cd, cat([u32(0x06054b50), u16(0), u16(0), u16(archivos.length), u16(archivos.length), u32(cd.length), u32(off), u16(0)])], {type: 'application/zip'});
}
/* El mismo ZIP, comprimido cuando el navegador sabe hacerlo (un Excel con muchas filas baja a menos de la décima parte).
   Las fotos ya vienen comprimidas y se guardan tal cual. Sin CompressionStream queda como crearZip. */
async function comprimirBytes(u8) {
  if (typeof CompressionStream !== 'function' || u8.length < 200) return null;
  try { const c = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return c.length < u8.length ? c : null; } catch (_) { return null; }
}
async function crearZipComp(archivos) {
  return crearZip(await Promise.all(archivos.map(async f => /\.(png|jpe?g|xlsx|zip)$/i.test(f.nombre) ? f : Object.assign({}, f, {comp: await comprimirBytes(f.datos)}))));
}
/* ── Excel (.xlsx) sin librerías: hojas con título, encabezado de color, filas alternas, filtros, panel fijo,
   anchos de columna, números con formato y fila de totales. hojas = [{nombre, titulo, sub, cols: [{t, w, f}], filas, total}]
   f (formato): 'txt' · 'int' (#,##0) · 'd1' (#,##0.0) · 'd2' (#,##0.00) · 'd6' (coordenadas) · 'fecha' · 'fh' (fecha y hora) · 'link'. ── */
const XL_FMT = {txt: 0, int: 1, d1: 2, d2: 3, d6: 4, fecha: 5, fh: 6, link: 7};
function xlSerial(d) { return (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569; }
function xlCol(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
const xlEsc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
function crearXlsx(hojas) {
  const enc = new TextEncoder(), ahora = new Date();
  // Estilos: 1 título · 2 subtítulo · 3 encabezado · 4-11 celdas · 12-19 celdas alternas · 20-27 totales
  const numFmts = '<numFmts count="5"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.000000"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/><numFmt numFmtId="167" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="168" formatCode="#,##0.0"/></numFmts>';
  const fmtId = [0, 3, 168, 4, 165, 166, 167, 0];
  const fonts = '<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF002F5F"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF5B6773"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0A66FF"/><name val="Calibri"/></font></fonts>';
  const fills = '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF002F5F"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F6F9"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDE8F2"/></patternFill></fill></fills>';
  const borders = '<borders count="3"><border/><border><bottom style="thin"><color rgb="FFD5DDE4"/></bottom></border><border><top style="medium"><color rgb="FF002F5F"/></top><bottom style="medium"><color rgb="FF002F5F"/></bottom></border></borders>';
  const xf = [], add = x => xf.push(x);
  add('<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>');
  add('<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>');
  add('<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"/>');
  add('<xf numFmtId="0" fontId="3" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>');
  [0, 3].forEach(fill => fmtId.forEach((id, k) => add(`<xf numFmtId="${id}" fontId="${k === 7 ? 5 : 0}" fillId="${fill}" borderId="1" applyNumberFormat="1" applyBorder="1" applyFill="1" applyAlignment="1"><alignment vertical="top"${k === 0 ? ' wrapText="1"' : ''}/></xf>`)));
  fmtId.forEach(id => add(`<xf numFmtId="${id}" fontId="4" fillId="4" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>`));
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts}${fonts}${fills}${borders}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xf.length}">${xf.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const estilo = (f, alt) => 4 + (alt ? 8 : 0) + (XL_FMT[f] ?? 0), estiloTot = f => 20 + (XL_FMT[f] ?? 0);
  const celda = (ref, v, s, f) => {
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${s}"/>`;
    if (f === 'link') { const [url, txt] = Array.isArray(v) ? v : [v, 'Abrir']; return `<c r="${ref}" s="${s}" t="str"><f>HYPERLINK("${xlEsc(url)}","${xlEsc(txt)}")</f><v>${xlEsc(txt)}</v></c>`; }
    if (v instanceof Date) return isNaN(v) ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}"><v>${xlSerial(v)}</v></c>`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xlEsc(v)}</t></is></c>`;
  };
  const hojaXml = h => {
    const nC = h.cols.length, last = xlCol(nC - 1), filas = [];
    filas.push(`<row r="1" ht="22" customHeight="1">${celda('A1', h.titulo || h.nombre, 1)}</row>`);
    filas.push(`<row r="2">${celda('A2', h.sub || '', 2)}</row>`);
    filas.push(`<row r="4" ht="32" customHeight="1">${h.cols.map((c, i) => celda(xlCol(i) + 4, c.t, 3)).join('')}</row>`);
    h.filas.forEach((f, j) => { const r = 5 + j, v = Array.isArray(f) ? f : f.v, tot = !Array.isArray(f) && f.tot; filas.push(`<row r="${r}">${h.cols.map((c, i) => celda(xlCol(i) + r, v[i], tot ? estiloTot(c.f) : estilo(c.f, j % 2), c.f)).join('')}</row>`); });
    const fin = 4 + h.filas.length;
    if (h.total) {
      const r = fin + 1;
      filas.push(`<row r="${r}">${h.cols.map((c, i) => {
        const t = h.total[i], ref = xlCol(i) + r;
        if (t === 'sum' && h.filas.length) return `<c r="${ref}" s="${estiloTot(c.f)}"><f>SUBTOTAL(9,${xlCol(i)}5:${xlCol(i)}${fin})</f></c>`;
        if (t && typeof t === 'object' && t.f) return `<c r="${ref}" s="${estiloTot(c.f)}"><f>${xlEsc(t.f.replace(/\{r\}/g, r).replace(/\{fin\}/g, fin))}</f></c>`;
        return celda(ref, t ?? '', estiloTot(c.f));
      }).join('')}</row>`);
    }
    const cols = `<cols>${h.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w || 12}" customWidth="1"/>`).join('')}</cols>`;
    const vista = '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews>';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${vista}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${filas.join('')}</sheetData>${h.filas.length ? `<autoFilter ref="A4:${last}${fin}"/>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  const nombreHoja = n => String(n).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, i) => `<sheet name="${xlEsc(nombreHoja(h.nombre))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${hojas.map((h, i) => h.filas.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xlEsc(nombreHoja(h.nombre))}'!$A$4:$${xlCol(h.cols.length - 1)}$${4 + h.filas.length}</definedName>` : '').join('')}</definedNames></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const archivos = [['[Content_Types].xml', tipos], ['_rels/.rels', rels], ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', wbRels], ['xl/styles.xml', styles], ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h)])];
  const zip = crearZip(archivos.map(([nombre, txt]) => ({nombre, datos: enc.encode(txt), fecha: ahora})));
  return new Blob([zip], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const subXlsx = extra => `CASUR Maps · generado ${new Date().toLocaleString('es-NI', {dateStyle: 'medium', timeStyle: 'short'})}${S.tecnico ? ' · ' + S.tecnico : ''}${extra ? ' · ' + extra : ''}`;
function dataUrlBytes(d) { const b = atob(String(d).split(',')[1] || ''); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/* ── Carga de datos: primero la copia local, la red solo cuando cambia la versión ── */
function setLoader(msg) { const el = $('loaderText'); if (el) el.textContent = msg; }
async function dataCache() { try { return await caches.open(DATA_CACHE); } catch (_) { return null; } }
async function fetchJson(url, timeoutMs = 60000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), {cache: 'no-store', signal: ctl.signal});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return {json: await r.clone().json(), resp: r};
  } finally { clearTimeout(t); }
}
async function leerCache(cache, url) { if (!cache) return null; try { const r = await cache.match(url); return r ? await r.json() : null; } catch (_) { return null; } }
/* Huella del contenido de un archivo de datos según metadata.json (tools/huellas_datos.py). */
const nomArchivo = url => url.split('/').pop();
const huella = (meta, url) => (meta && meta.archivos && meta.archivos[nomArchivo(url)]) || '';
const mismaHuella = (a, b, url) => !!huella(a, url) && huella(a, url) === huella(b, url);
/* Descarga los datos publicados. Con la copia local de antes (metaLocal), solo baja los archivos cuya huella cambió:
   los demás se leen de la copia (una publicación que cambia un archivo ya no vuelve a bajar los ~6 MB). */
async function descargarDatos(cache, meta, metaLocal = null) {
  const out = {meta};
  const claves = Object.keys(DATA_FILES).filter(k => k !== 'meta');
  const res = await Promise.all(claves.map(async k => {
    if (cache && metaLocal && mismaHuella(meta, metaLocal, DATA_FILES[k])) { const j = await leerCache(cache, DATA_FILES[k]); if (j) return {json: j, local: true}; }
    return fetchJson(DATA_FILES[k], 90000).catch(e => { if (DATOS_OPC.includes(k)) return null; throw new Error(nomArchivo(DATA_FILES[k]) + ': ' + (e.name === 'AbortError' ? 'tiempo agotado' : e.message)); });
  }));
  claves.forEach((k, i) => { out[k] = res[i] ? res[i].json : null; });
  out.bajados = claves.filter((k, i) => res[i] && !res[i].local).length;
  if (cache) {
    await Promise.all(claves.map((k, i) => res[i] && !res[i].local ? cache.put(DATA_FILES[k], res[i].resp) : null));
    // El histórico se baja aparte (al abrir un lote): si cambió, se borra la copia para que se baje el nuevo.
    if (metaLocal && !mismaHuella(meta, metaLocal, HIST_URL)) { try { await cache.delete(HIST_URL); } catch (_) {} }
    await cache.put(DATA_FILES.meta, new Response(JSON.stringify(meta), {headers: {'Content-Type': 'application/json'}}));
  }
  return out;
}
/* ¿Lo publicado es distinto de la copia local? Cambió la fecha de los datos o la huella de algún archivo. */
const datosDistintos = (meta, metaLocal) => meta.generated_at !== metaLocal.generated_at || Object.values(DATA_FILES).concat(HIST_URL).some(u => huella(meta, u) !== huella(metaLocal, u));
async function cargarDatos() {
  const cache = await dataCache();
  const metaLocal = await leerCache(cache, DATA_FILES.meta);
  if (metaLocal) {
    const [geo, metricas, resumen, cortes, renov, cosecha, inter] = await Promise.all(['geo', 'metricas', 'resumen', 'cortes', 'renov', 'cosecha', 'inter'].map(k => leerCache(cache, DATA_FILES[k])));
    if (geo && metricas) {
      // Si a la copia local le falta un archivo (por ejemplo, lo descargó una versión anterior de la app que aún no lo conocía), se completa.
      const faltan = Object.entries({resumen, cortes, renov, cosecha, inter}).filter(([, v]) => !v).map(([k]) => k);
      setTimeout(() => buscarActualizacion(cache, metaLocal, false, faltan), 2500);
      return {geo, metricas, resumen, cortes, renov, cosecha, inter, meta: metaLocal, origen: 'local'};
    }
  }
  setLoader('Descargando datos por primera vez…');
  const meta = (await fetchJson(DATA_FILES.meta, 20000)).json;
  return Object.assign(await descargarDatos(cache, meta), {origen: 'red'});
}
function datosListos() { // al abrir, los datos nuevos se aplican solos; si el usuario ya está trabajando, se le avisa
  if (typeof recargaSegura === 'function' && typeof ocupado === 'function' && Date.now() - _abiertaEn < 25000 && !ocupado() && recargaSegura()) return;
  if (typeof actualizacionLista === 'function') actualizacionLista(); else avisoActualizacion();
}
/* Un solo aviso para app nueva y datos nuevos: si llegan los dos, no se repite. */
/* Con una hoja abierta (el formulario de un hallazgo, por ejemplo) el aviso espera a que se cierre: abajo, su botón
   «Aplicar» quedaría sobre los botones de la hoja y un toque equivocado recargaría la app. */
let _actPendiente = false;
function avisoActualizacion() {
  if ($('hoja') && $('hoja').classList.contains('abierta')) { _actPendiente = true; return; }
  _actPendiente = false;
  toast('Actualización lista', {accion: 'Aplicar', fijo: true, tipo: 'bien', clave: 'actualizacion', alAccion: recargarApp});
}
function apartarAvisoActualizacion() { const t = document.querySelector('#toasts .toast[data-clave="actualizacion"]'); if (t) { t.remove(); _actPendiente = true; } }
/* Al cerrar la hoja: si hay un aviso pasajero a la vista (p. ej. «Lo escrito quedó como borrador · Retomar»), se espera a
   que termine para no reemplazarlo. */
let _actT = 0;
function avisoActualizacionPendiente() {
  if (!_actPendiente) return;
  clearTimeout(_actT);
  const intento = () => { if (!_actPendiente) return; if (document.querySelector('#toasts .toast:not(.fijo)')) { _actT = setTimeout(intento, 1000); return; } avisoActualizacion(); };
  _actT = setTimeout(intento, 400);
}
/* Toda recarga por actualización pasa por aquí: guarda la pestaña, el lote abierto y la versión y fecha de datos de antes,
   para volver al mismo sitio y confirmar el resultado al arrancar (avisoTrasActualizar). */
const TRAS_ACT_KEY = 'casur_tras_actualizar';
async function recargarApp() {
  // Nunca se pierde en silencio un hallazgo a medio escribir.
  if (typeof registroSucio === 'function' && registroSucio() &&
    !await preguntar('¿Aplicar la actualización?', 'Se perderá el hallazgo que está escribiendo. Guárdelo primero y aplique la actualización después.', 'Aplicar', 'Seguir escribiendo')) return;
  try {
    const tab = document.body.dataset.tab || 'mapa', cod = typeof selCod !== 'undefined' && $('card') && !$('card').classList.contains('oculta') ? selCod : '';
    sessionStorage.setItem(TRAS_ACT_KEY, JSON.stringify({tab, cod, ver: APP_VERSION, datos: (typeof META !== 'undefined' && META && META.generated_at) || '', t: Date.now()}));
  } catch (_) {}
  location.reload();
}
function avisoTrasActualizar() {
  let a = null; try { a = JSON.parse(sessionStorage.getItem(TRAS_ACT_KEY)); sessionStorage.removeItem(TRAS_ACT_KEY); } catch (_) {}
  if (!a || Date.now() - (a.t || 0) > 120000) return null;
  let cod = '';
  if (a.tab && a.tab !== 'mapa' && document.querySelector(`#nav button[data-tab="${a.tab}"]`)) mostrarTab(a.tab);
  else if (a.cod && LOTES[a.cod] && !selCod) { cod = a.cod; seleccionarLote(cod, {zoom: true}); }
  const datos = !!META.generated_at && META.generated_at !== a.datos, fecha = fechaCorta(META.datos_al || META.generated_at);
  const txt = a.ver !== APP_VERSION ? `App actualizada a ${APP_VERSION}` + (datos ? ` · datos al ${fecha}` : '')
    : datos ? `Datos actualizados al ${fecha}` : `Todo al día: versión ${APP_VERSION} · datos al ${fecha}`;
  toast(txt, {tipo: 'bien', ms: 6000});
  return {cod};
}
async function buscarActualizacion(cache, metaLocal, manual = false, faltan = []) {
  if (!navigator.onLine) { if (manual) toast('Sin señal: se usan los datos guardados.'); return; }
  try {
    const meta = (await fetchJson(DATA_FILES.meta, 8000)).json;
    if (!datosDistintos(meta, metaLocal) && !manual) {
      if (!faltan.length || !cache) return;
      const res = await Promise.all(faltan.map(k => fetchJson(DATA_FILES[k], 30000).catch(() => null)));
      await Promise.all(faltan.map((k, i) => res[i] ? cache.put(DATA_FILES[k], res[i].resp) : null));
      if (res.some(Boolean)) datosListos();
      return;
    }
    const aviso = toast(manual ? 'Descargando los datos publicados…' : 'Descargando datos nuevos…', {fijo: true});
    await descargarDatos(cache, meta, manual ? null : metaLocal);
    aviso && aviso.remove();
    if (manual) recargarApp(); else datosListos();
  } catch (e) { if (manual) toast('No se pudo descargar: ' + (e.message || e), {tipo: 'mal'}); }
}
/* Una sola descarga aunque la pidan a la vez el arranque, la tarjeta y el gráfico. Al tenerlo, completa los lotes. */
let _histProm = null;
function cargarHistorico() {
  if (HIST) return Promise.resolve(HIST);
  if (_histProm) return _histProm;
  _histProm = (async () => {
    const cache = await dataCache();
    let h = await leerCache(cache, HIST_URL);
    if (!h) {
      try { const r = await fetchJson(HIST_URL, 45000); h = r.json; if (cache) await cache.put(HIST_URL, r.resp); }
      catch (_) { throw new Error('Histórico no disponible sin señal'); }
    }
    HIST = h; completarDesdeHist();
    return HIST;
  })().finally(() => { _histProm = null; });
  return _histProm;
}
/* TCH por zafra de un lote en la producción histórica, de la más antigua a la más reciente (todas las zafras). */
function histFilas(cod) {
  const it = HIST && HIST.lotes && HIST.lotes[cod];
  return it ? (it.historial || []).filter(r => Number(r.tch) > 0).sort((a, b) => a.zafra_code - b.zafra_code) : [];
}
/* Cuando a las métricas les falta el TCH de la zafra anterior o el promedio y el máximo históricos, se toman de la
   producción histórica (la misma fuente del gráfico) y se anota la zafra de origen. Solo completa vacíos: nunca
   reemplaza una cifra que ya trae la fuente. El TCH «de la zafra anterior» solo se toma si es de una de las dos
   últimas zafras del histórico; si es más viejo, se guarda aparte como último TCH registrado. La fecha de corte no
   está en el histórico, así que la edad sigue sin calcularse. */
function completarDesdeHist() {
  if (!HIST || !HIST.lotes) return;
  const zs = (HIST.zafras || []).map(z => z.value).sort((a, b) => a - b), recientes = zs.slice(-2);
  Object.values(LOTES).forEach(l => {
    const v = histFilas(l.cod); if (!v.length) return;
    const ult = v[v.length - 1];
    if (l.tchAnt === null && !l.fCorte) {
      if (recientes.includes(ult.zafra_code)) { l.tchAnt = Number(ult.tch); l.zafra = ult.zafra; l.tchAntHist = true; }
      else l.ultHist = {tch: Number(ult.tch), zafra: ult.zafra};
    }
    if (l.histProm === null || l.histMax === null || !l.histN) {
      const t = v.map(r => Number(r.tch));
      l.histProm = t.reduce((a, b) => a + b, 0) / t.length; l.histMax = Math.max(...t); l.histN = t.length; l.histDeHist = true;
    }
  });
}

/* ── Modelo por lote: une métricas, aforo y cortes de la zafra en curso ── */
function construirLotes(geo, metricas, cortes, renov, cosecha = null, inter = null) {
  const RV = (renov || {}).lotes || {};
  const C = (cortes || {}).lotes || {}, zafraFeed = (cortes || {}).zafra || '26/27';
  // Caña Intercambio (Sucuya): sus campos entran al mapa como lotes, marcados para no mezclarse con CASUR.
  const M = Object.assign({}, (metricas || {}).lotes || {});
  if (inter && inter.lotes) Object.entries(inter.lotes).forEach(([k, v]) => { M[codKey(k)] = v; });
  if (inter && inter.features && geo && !geo._conInter) { geo.features = (geo.features || []).concat(inter.features); geo._conInter = true; }
  COSECHA = cosecha && cosecha.lotes ? cosecha : null; INTER = inter && inter.lotes ? inter : null;
  const P = COSECHA ? COSECHA.lotes : {};
  LOTES = {}; FINCAS = {};
  const A = alcanceActivo(), zs = new Set(A ? A.zonas : []), fs = new Set(A ? A.fincas : []);
  // Un lote sin zona cuenta en la zona principal de su finca (la de más lotes).
  const zf = A ? zonaPrincipalFincas(Object.values(M).map(m => [m.hacienda_productor, m.zona])) : {};
  const permitido = m => !A || !!(m && (zs.has(m.zona || zf[m.hacienda_productor] || '') || fs.has(m.hacienda_productor || '')));
  const nuevo = (cod, m = {}) => {
    const c = C[cod], rv = RV[cod] || {};
    const l = {
      cod, hac: m.hacienda_productor || 'Sin dato', codFinca: m.cod_finca || '', zona: m.zona || '', variedad: m.variedad || '',
      riego: m.riego || '', tenencia: m.tenencia || '', destino: m.destino || '', clas: m.clasificacion || '', nc: m.nc || '',
      areaAforo: num(m.area_total_ha), areaShape: 0, nPoly: 0,
      tchAnt: num(m.tch_ultima_zafra), fCorte: m.fecha_ultimo_corte || '', fSiembra: m.fecha_siembra || '', zafra: m.ultima_zafra_label || '',
      tchPrev: m.ultima_zafra_label === '25/26' ? num(m.tch_ultima_zafra) : null, // TCH 25/26 para comparar, aunque llegue el corte real de 26/27
      fProg: m.fecha_cosecha_prog || '', grCorte: rv.gr_corte || '', renovar: typeof rv.renovar === 'boolean' ? rv.renovar : null, histProm: num(rv.hist_prom), histMax: num(rv.hist_max), histN: rv.hist_n || 0,
      tchEst: num(m.aforo_actTCH_2627), tonEst: num(m.aforo_toneladas_2627), tchOpt: num(m.aforo_tch_opt_2627), tonOpt: num(m.aforo_toneladas_opt_2627),
      conAforo: m.aforo_actTCH_2627 !== undefined, cosechado: false, feats: [], bbox: null,
      inter: !!m.intercambio, interInfo: m.intercambio ? m : null
    };
    // Plan de cosecha: su fecha manda. Molienda de CASUR fuera del plan = la cosecha Montelimar (conserva su fecha).
    const p = P[cod];
    if (p) {
      l.cos = p; if (p.fecha) l.fProg = p.fecha;
      if (l.inter) { // Intercambio: el TCH y las toneladas salen del plan de cosecha
        if (p.variedad) l.variedad = p.variedad;
        if (p.tch > 0) { l.tchEst = l.tchOpt = p.tch; l.tonEst = l.tonOpt = p.ton || p.tch * (p.area || 0); l.areaAforo = p.area || l.areaAforo; l.conAforo = true; }
      }
    } else if (COSECHA && !l.inter && /^molienda$/i.test(l.clas)) l.montelimar = true;
    // El grupo de corte es más reciente que el NC del cronológico: si no coinciden, manda el grupo.
    if (l.grCorte) { const g = /^planta/i.test(l.nc) ? 'Planta' : Number(l.nc) > 5 ? 'Mayor a 5' : l.nc ? 'Corte ' + l.nc : ''; if (g !== l.grCorte) l.nc = l.grCorte === 'Planta' ? 'Planta' : l.grCorte === 'Mayor a 5' ? '>5' : l.grCorte.replace('Corte ', ''); }
    // Corte de la zafra en curso: manda sobre la fecha anterior y, si trae TCH real, sobre el TCH de la última zafra.
    if (c && c.fecha_corte && (!l.fCorte || c.fecha_corte > l.fCorte)) {
      l.fCorte = c.fecha_corte; l.cosechado = true; l.zafra = zafraFeed;
      if (num(c.tch) !== null) l.tchAnt = num(c.tch);
    }
    return (LOTES[cod] = l);
  };
  (geo.features || []).forEach((f, i) => {
    f._i = i;
    const p = f.properties || {}, cod = codKey(p.CodSuerte);
    if (!cod || !permitido(M[cod])) return;
    const l = LOTES[cod] || nuevo(cod, M[cod]);
    l.feats.push(f); l.nPoly++; l.areaShape += Number(p.Area_Ha) || 0;
    const b = f.bbox || bboxDe(f); f.bbox = b; f._cod = cod;
    if (b) l.bbox = l.bbox ? [Math.min(l.bbox[0], b[0]), Math.min(l.bbox[1], b[1]), Math.max(l.bbox[2], b[2]), Math.max(l.bbox[3], b[3])] : b.slice();
  });
  Object.keys(M).forEach(cod => { if (!LOTES[cod] && permitido(M[cod])) nuevo(cod, M[cod]); });
  aplicarEscenario(false); if (typeof progAplicarCosechados === 'function') progAplicarCosechados(false); calcularSemanas(); calcularRenovacion(); // lo marcado «Lote cosechado» en la app
  Object.values(LOTES).forEach(l => {
    l.area = l.areaAforo !== null && l.areaAforo > 0 ? l.areaAforo : l.areaShape;
    l.principal = l.feats.slice().sort((a, b) => (b.properties.Area_Ha || 0) - (a.properties.Area_Ha || 0))[0] || null;
    const f = FINCAS[l.hac] || (FINCAS[l.hac] = {nombre: l.hac, lotes: [], bbox: null});
    f.lotes.push(l.cod);
    if (l.bbox) f.bbox = f.bbox ? [Math.min(f.bbox[0], l.bbox[0]), Math.min(f.bbox[1], l.bbox[1]), Math.max(f.bbox[2], l.bbox[2]), Math.max(f.bbox[3], l.bbox[3])] : l.bbox.slice();
  });
}
function bboxDe(f) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const scan = c => { if (typeof c[0] === 'number') { if (c[0] < x0) x0 = c[0]; if (c[1] < y0) y0 = c[1]; if (c[0] > x1) x1 = c[0]; if (c[1] > y1) y1 = c[1]; } else c.forEach(scan); };
  if (f.geometry && f.geometry.coordinates) scan(f.geometry.coordinates);
  return x0 < Infinity ? [x0, y0, x1, y1] : null;
}
/* Edad del cultivo: desde la fecha más reciente entre el último corte y la siembra
   (una plantilla sembrada después del corte cuenta desde la siembra). */
const fechaEdad = l => !l ? '' : (l.fSiembra && (!l.fCorte || l.fSiembra > l.fCorte) ? l.fSiembra : l.fCorte || '');
const edadDesdeSiembra = l => !!l && !!l.fSiembra && fechaEdad(l) === l.fSiembra && l.fSiembra !== l.fCorte;
const edadMeses = l => { const d = diasDesde(fechaEdad(l)); return d === null ? null : d / 30.4375; };
/* ── Cosecha programada ── */
const diasPara = iso => { const d = parseISO(iso); return d ? Math.round((d - hoyLocal()) / 86400000) : null; };
/* Semana calendario ISO (lunes a domingo) de una fecha: {clave: 'AAAA-SS', sem, lunes, domingo}. */
function semanaDe(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()), dia = (x.getDay() + 6) % 7, lunes = new Date(x); lunes.setDate(x.getDate() - dia);
  const jue = new Date(lunes); jue.setDate(lunes.getDate() + 3);
  const sem = 1 + Math.round(((jue - new Date(jue.getFullYear(), 0, 4)) / 86400000 - 3 + ((new Date(jue.getFullYear(), 0, 4).getDay() + 6) % 7)) / 7);
  const dom = new Date(lunes); dom.setDate(lunes.getDate() + 6);
  return {clave: jue.getFullYear() + '-' + String(sem).padStart(2, '0'), sem, lunes, domingo: dom};
}
const rangoSemana = w => `${w.lunes.getDate()}${w.lunes.getMonth() !== w.domingo.getMonth() ? ' ' + w.lunes.toLocaleDateString('es-NI', {month: 'short'}) : ''}–${w.domingo.getDate()} ${w.domingo.toLocaleDateString('es-NI', {month: 'short'})}`;
const corteVencido = l => !!l.fProg && !l.cosechado && diasPara(l.fProg) < 0;
/* Las dos próximas semanas calendario que tienen lotes programados (desde la semana en curso). */
let SEMANAS_PROX = [];
function calcularSemanas() {
  const actual = semanaDe(hoyLocal()).clave, mapa = new Map();
  Object.values(LOTES).forEach(l => { const d = parseISO(l.fProg); if (!d || l.cosechado) return; const w = semanaDe(d); l.semProg = w; if (w.clave >= actual && diasPara(l.fProg) >= 0) mapa.set(w.clave, w); });
  SEMANAS_PROX = [...mapa.values()].sort((a, b) => a.clave.localeCompare(b.clave)).slice(0, 2);
}
/* Clase de corte del lote: 0 vencida · 1 próxima semana · 2 semana siguiente · 3 más adelante · 4 cosechado · null sin fecha. */
function claseCorte(l) {
  if (l.cosechado) return 4;
  if (!l.fProg) return null;
  if (diasPara(l.fProg) < 0) return 0;
  const k = l.semProg ? l.semProg.clave : '';
  return SEMANAS_PROX[0] && k === SEMANAS_PROX[0].clave ? 1 : SEMANAS_PROX[1] && k === SEMANAS_PROX[1].clave ? 2 : 3;
}
/* Número de corte en forma corta para etiquetas: 'C6', o 'PL' si es plantilla. Viene del cronológico; no se calcula. */
const ncCorto = l => !l || !l.nc ? '' : /^planta/i.test(l.nc) ? 'PL' : 'C' + l.nc;
/* Ciclo en palabras: «plantilla» o «soca, corte 5» (mismos nombres que la capa Plantillas y socas). */
const ncLargo = l => !l || !l.nc ? '' : /^planta/i.test(l.nc) ? 'plantilla' : l.nc === '>5' ? 'soca, más de 5 cortes' : 'soca, corte ' + l.nc;
const ncCiclo = l => { const t = ncLargo(l); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
/* ── Renovación: qué esperar ──
   Referencia realista: lo que rinden hoy las plantillas de molienda de la misma zona (TCH estimado, ponderado por área).
   Techo: el máximo histórico del propio lote. Ambos deltas se miden contra el TCH estimado del lote. */
let PLANT_ZONA = {};
function calcularRenovacion() {
  const acc = {};
  Object.values(LOTES).forEach(l => { if (l.grCorte === 'Planta' && esMolienda(l) && l.tchEst > 0 && l.areaAforo > 0) { const z = acc[l.zona] || (acc[l.zona] = [0, 0]); z[0] += l.tchEst * l.areaAforo; z[1] += l.areaAforo; } });
  PLANT_ZONA = Object.fromEntries(Object.entries(acc).map(([z, v]) => [z, v[0] / v[1]]));
}
const deltaEsperado = l => l && l.renovar && PLANT_ZONA[l.zona] !== undefined && l.tchEst !== null ? PLANT_ZONA[l.zona] - l.tchEst : null;
const deltaTecho = l => l && l.histMax !== null && l.tchEst !== null ? l.histMax - l.tchEst : null;
function resumenRenovacion() {
  const grupos = {};
  Object.values(LOTES).filter(l => l.renovar).forEach(l => {
    const a = l.areaAforo || 0, g = grupos[l.zona || 'Sin zona'] || (grupos[l.zona || 'Sin zona'] = {zona: l.zona || 'Sin zona', lotes: [], area: 0, est: 0, prom: 0, aProm: 0, max: 0, aMax: 0});
    g.lotes.push(l); g.area += a; g.est += (l.tchEst || 0) * a;
    if (l.histProm !== null) { g.prom += l.histProm * a; g.aProm += a; }
    if (l.histMax !== null) { g.max += l.histMax * a; g.aMax += a; }
  });
  const filas = Object.values(grupos).map(g => {
    const est = g.area ? g.est / g.area : 0, plant = PLANT_ZONA[g.zona] ?? null, max = g.aMax ? g.max / g.aMax : null;
    return {zona: g.zona, lotes: g.lotes, n: g.lotes.length, area: g.area, est, prom: g.aProm ? g.prom / g.aProm : null, plant, max,
      dEsp: plant === null ? null : plant - est, dTecho: max === null ? null : max - est,
      tonEsp: plant === null ? 0 : (plant - est) * g.area, tonTecho: max === null ? 0 : g.max - g.est * g.aMax / (g.area || 1)};
  }).sort((a, b) => a.zona.localeCompare(b.zona, 'es', {numeric: true}));
  const area = filas.reduce((s, f) => s + f.area, 0), est = area ? filas.reduce((s, f) => s + f.est * f.area, 0) / area : 0;
  const tonEsp = filas.reduce((s, f) => s + f.tonEsp, 0), tonTecho = filas.reduce((s, f) => s + f.tonTecho, 0);
  // Lotes con TCH estimado a validar: se cuentan en los totales (no se excluyen) y se informa cuánto aportan.
  const val = filas.flatMap(f => f.lotes).filter(estValidar), vArea = val.reduce((s, l) => s + (l.areaAforo || 0), 0);
  const vTon = val.reduce((s, l) => s + (deltaEsperado(l) || 0) * (l.areaAforo || 0), 0);
  const validar = {lotes: val, n: val.length, area: vArea, tonEsp: vTon, dEspSin: area - vArea > 0 ? (tonEsp - vTon) / (area - vArea) : null};
  return {filas, n: filas.reduce((s, f) => s + f.n, 0), area, est, tonEsp, tonTecho, dEsp: area ? tonEsp / area : 0, dTecho: area ? tonTecho / area : 0, validar};
}
const esMolienda = l => String(l.clas || '').toLowerCase() === 'molienda';
/* TCH estimado «a validar»: antes se marcaba como posible dato provisional un TCH ≤ 15 t/ha con histórico > 60 t/ha.
   El TCH del aforo cargado es el correcto (confirmado por la gerencia): ya no se marca ninguno. Se deja la función
   (siempre «no») para que los totales, la tarjeta y el ranking sigan iguales sin ese aviso. */
const EST_VALIDAR_MAX = 15, EST_VALIDAR_REF = 60;
const refHistorica = l => l.histProm !== null ? l.histProm : l.tchAnt;
const estValidar = () => false;
/* Por qué un lote no tiene una cifra, en texto corto para mostrar en lugar de «—». */
function motivoSinEstimado(l) {
  if (!l.conAforo) return {txt: 'Sin aforo', det: '26/27'};
  if (l.clas && !esMolienda(l)) return {txt: 'No aplica', det: rotulo(l.clas)};
  return {txt: 'Sin estimado', det: 'en el aforo'};
}
const esSinCana = l => /^sin ca/i.test(String(l.clas || ''));
/* Rótulos para mostrar: corrige tildes y mayúsculas de valores que vienen así de la fuente (no cambia los datos). */
const ROTULOS = {Aspersion: 'Aspersión', 'Mini-Aspersion': 'Miniaspersión', Investigacion: 'Investigación', 'Sin Caña': 'Sin caña',
  VARIEDADES: 'Varias / sin definir', PLATANO: 'Plátano', 'Baja Prod': 'Baja producción'};
const rotulo = v => ROTULOS[v] ?? v;

/* Semáforo agronómico. Mismos umbrales de versiones anteriores; se agregan estados informativos. */
function estadoLote(l) {
  if (!l) return {cls: 'neutro', txt: 'Sin dato'};
  if (l.cosechado) return {cls: 'info', txt: 'Cosechado ' + (l.cosApp ? (COSECHA && COSECHA.zafra) || '' : l.zafra || ''), det: 'Corte ' + fechaCorta(l.fCorte) + (l.cosApp ? ' · anotado en la app' : '')};
  if (l.conAforo && l.clas && !esMolienda(l)) return {cls: 'neutro', txt: rotulo(l.clas), det: 'Fuera del área de molienda'};
  const edad = edadMeses(l);
  if (l.tchAnt === null && edad === null) return l.ultHist
    ? {cls: 'neutro', txt: 'Sin dato reciente', det: `Último TCH registrado: ${nfTch.format(l.ultHist.tch)} t/ha en la zafra ${l.ultHist.zafra}`}
    : {cls: 'neutro', txt: 'Sin histórico', det: 'Sin TCH ni fecha de corte'};
  const origen = l.tchAntHist ? ` (zafra ${l.zafra}, producción histórica)` : '';
  if (l.tchAnt !== null && l.tchAnt < 55) return {cls: 'mal', txt: 'Prioridad alta', det: 'TCH zafra anterior bajo: menos de 55 t/ha' + origen};
  if (edad !== null && edad >= 12) return {cls: 'medio', txt: 'Edad alta', det: 'Validar programación de corte'};
  if (l.tchAnt !== null && l.tchAnt < 70) return {cls: 'medio', txt: 'Revisar', det: 'TCH zafra anterior entre 55 y 70 t/ha, por debajo de lo esperado (70 o más)' + origen};
  return {cls: 'bien', txt: 'Sin alertas', det: 'Sin alertas con los datos disponibles' + origen};
}

/* ── Escenario de producción: optimista (principal) o estimado. ──
   Cada lote guarda los dos valores del aforo (tchEstN/tonEstN y tchOptN/tonOptN); tchEst/tonEst toman el del escenario
   elegido, así toda la app (capa, semáforo, renovación, resumen, análisis) lo sigue sin cambios. Si a un lote le falta
   el optimista, usa su estimado (optFalta). */
const esOpt = () => S.escenario !== 'est';
const escNom = () => esOpt() ? 'optimista' : 'estimado';
const escNomPl = () => esOpt() ? 'optimistas' : 'estimadas';
const tchTit = () => `TCH ${escNom()} 26/27`;
const tonTit = () => `Toneladas ${escNomPl()}`;
function aplicarEscenario(refrescar = true) {
  const opt = esOpt();
  Object.values(LOTES).forEach(l => {
    if (l.tchEstN === undefined) { l.tchEstN = l.tchEst; l.tonEstN = l.tonEst; l.tchOptN = l.tchOpt; l.tonOptN = l.tonOpt; }
    const hayOpt = l.tchOptN > 0;
    l.optFalta = opt && !hayOpt && l.tchEstN > 0;
    l.tchEst = opt && hayOpt ? l.tchOptN : l.tchEstN;
    l.tonEst = opt && hayOpt ? (l.tonOptN > 0 ? l.tonOptN : l.tchOptN * (l.areaAforo || 0)) : l.tonEstN;
  });
  if (!refrescar) return;
  calcularRenovacion();
  if (typeof prepararTema === 'function' && typeof capaLotes !== 'undefined' && capaLotes) { prepararTema(); restilar(); pintarLeyenda(); }
  if (typeof selCod !== 'undefined' && selCod) renderCard();
  const t = document.body.dataset.tab; if (t === 'mas') renderMas(); if (t === 'ajustes') renderAjustes(); if (t === 'cosecha' && typeof renderCosecha === 'function') renderCosecha();
}
function cambiarEscenario(v) {
  if ((v === 'est') === !esOpt()) return;
  S.escenario = v; guardarAjustes(); aplicarEscenario();
  toast(`Escenario ${escNom()}: ${v === 'est' ? 'aforo estimado' : 'aforo optimista'} en toda la app.`, {tipo: 'bien', ms: 3500});
}
/* Totales del aforo (aforo_resumen) según el escenario. */
const resEsc = x => !x ? {} : esOpt() && x.toneladas_opt ? {area: x.area_ha, ton: x.toneladas_opt, tch: x.tch_opt_ponderado} : {area: x.area_ha, ton: x.toneladas, tch: x.tch_ponderado};

/* Semáforo integral del lote para la tarjeta: junta el TCH estimado 26/27, su cambio frente a 25/26, la fecha de
   corte y los datos a validar. Devuelve el color, una palabra y los motivos (el primero es el principal). */
function semaforoLote(l) {
  const m = [], ok = [];
  if (esSinCana(l)) return {cls: 'neutro', txt: 'Sin caña', motivos: ['Lote sin caña: no se estima producción']};
  // Una fecha de corte vencida no cambia el semáforo: es un dato por actualizar del programa (se ve en Ajustes).
  const est = esMolienda(l) && l.tchEst > 0 ? l.tchEst : null, prev = l.tchPrev > 0 ? l.tchPrev : null;
  if (est !== null && estValidar(l)) m.push(['medio', `TCH ${escNom()} ${nfTch.format(est)} t/ha a validar (posible dato provisional)`]);
  else if (est !== null) {
    if (est < 40) m.push(['mal', `TCH ${escNom()} ${nfTch.format(est)} t/ha, bajo 40`]);
    else if (est < 55) m.push(['medio', `TCH ${escNom()} ${nfTch.format(est)} t/ha, entre 40 y 55`]);
    else ok.push(est >= 70 ? `TCH ${escNom()} sobre 70 t/ha` : `TCH ${escNom()} entre 55 y 70 t/ha`);
    if (prev !== null) { const d = (est - prev) / prev;
      if (d <= -0.2) m.push([est < 55 ? 'mal' : 'medio', `Baja ${nf0.format(-d * 100)} % frente a 25/26 (${nfTch.format(prev)} t/ha)`]);
      else if (d <= -0.1) m.push(['medio', `Baja ${nf0.format(-d * 100)} % frente a 25/26 (${nfTch.format(prev)} t/ha)`]);
      else if (d >= 0.05) ok.unshift(`Sube ${nf0.format(d * 100)} % frente a 25/26`);
      else if (d > -0.1) ok.push('Similar a 25/26'); }
  }
  const ed = edadMeses(l); if (!l.fProg && !l.cosechado && ed !== null && ed >= 12) m.push(['medio', `${nf0.format(ed)} meses de edad y sin fecha programada`]);
  if (l.renovar === true) m.push(['info', 'Propuesto para renovar']);
  const peso = {mal: 0, medio: 1, info: 2}, graves = m.filter(x => x[0] !== 'info').sort((a, b) => peso[a[0]] - peso[b[0]]);
  if (graves.length) return {cls: graves[0][0], txt: graves[0][0] === 'mal' ? 'Crítico' : 'Atención', motivos: [...graves, ...m.filter(x => x[0] === 'info')].map(x => x[1])};
  if (est === null) return {cls: 'neutro', txt: 'Sin estimado', motivos: [l.conAforo ? (esMolienda(l) ? 'Sin TCH estimado en el aforo' : `${rotulo(l.clas) || 'Fuera de molienda'}: no se estima producción`) : 'Lote sin aforo 26/27', ...m.map(x => x[1])]};
  return {cls: 'bien', txt: 'Bien', motivos: [...ok, ...m.map(x => x[1])]};
}

/* ── Geometría ── */
function centroideFeat(f) {
  if (!f || !f.geometry) return null;
  let best = null, bestA = 0;
  const ring = r => {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += k; cx += (r[j][0] + r[i][0]) * k; cy += (r[j][1] + r[i][1]) * k; }
    a *= 0.5; if (Math.abs(a) < 1e-14) return;
    if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = [cy / (6 * a), cx / (6 * a)]; }
  };
  const g = f.geometry;
  if (g.type === 'Polygon') ring(g.coordinates[0]); else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => ring(p[0]));
  if (best && contiene(f, best[1], best[0])) return best;
  const b = f.bbox; return best || (b ? [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2] : null);
}
const centroideLote = l => l && l.principal ? centroideFeat(l.principal) : null;
function enAnillo(x, y, r) { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi)) d = !d; } return d; }
function enPoligono(x, y, c) { if (!c || !c.length || !enAnillo(x, y, c[0])) return false; for (let i = 1; i < c.length; i++) if (enAnillo(x, y, c[i])) return false; return true; }
function contiene(f, x, y) {
  const b = f.bbox; if (!b || x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false;
  const g = f.geometry;
  return g.type === 'Polygon' ? enPoligono(x, y, g.coordinates) : g.type === 'MultiPolygon' ? g.coordinates.some(p => enPoligono(x, y, p)) : false;
}
function distSegM(px, py, ax, ay, bx, by) {
  const mx = 111320 * Math.cos(py * Math.PI / 180), my = 110574;
  const pX = px * mx, pY = py * my, aX = ax * mx, aY = ay * my, vx = bx * mx - aX, vy = by * my - aY, c = vx * vx + vy * vy;
  let t = c ? ((pX - aX) * vx + (pY - aY) * vy) / c : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(pX - (aX + t * vx), pY - (aY + t * vy));
}
function distFeatM(f, x, y) {
  let best = Infinity;
  const ring = r => { for (let i = 0; i < r.length - 1; i++) { const d = distSegM(x, y, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]); if (d < best) best = d; } };
  const g = f.geometry;
  if (g.type === 'Polygon') g.coordinates.forEach(ring); else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(ring));
  return best;
}
/* Polígonos dentro de un radio (m) del punto, ordenados por distancia; inside=true si el punto cae dentro. */
function cercanos(x, y, radioM) {
  const dLat = radioM / 110574, dLon = radioM / (111320 * Math.cos(y * Math.PI / 180)), out = [];
  for (const f of DATA.features) {
    const b = f.bbox; if (!b || b[0] > x + dLon || b[2] < x - dLon || b[1] > y + dLat || b[3] < y - dLat) continue;
    const inside = contiene(f, x, y), d = inside ? 0 : distFeatM(f, x, y);
    if (d <= radioM) out.push({f, cod: f._cod, d, inside});
  }
  return out.sort((a, b) => a.d - b.d);
}
