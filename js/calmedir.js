/* ── Medir la muestra con GPS (Despoblación) ──
   Sin cinta métrica: el técnico se para al inicio del surco y toca «Medir la muestra con GPS». La app fija el inicio con
   varias lecturas (quieto unos segundos), mide en línea recta desde ahí mientras camina y avisa al faltar 10 m y al llegar
   al largo de la muestra (100 m, o el de «Datos»). Al llegar se anotan los vacíos y la muestra queda con su tramo.
   - La distancia es siempre desde el inicio (no se suman pasos): el ruido del GPS no se acumula y una pausa del GPS
     (pantalla apagada, llamada) no pierde lo caminado.
   - Si el surco termina antes, «Llegué aquí» deja la muestra con sus metros reales (el % se calcula con ellos).
   - El estado (inicio, llegada) vive en el borrador (calB.medir): una recarga vuelve a la misma medición.
   - Todo funciona sin internet: el GPS no necesita datos. */
const MED_ACC_INI = 15;    // precisión para fijar el inicio (m)
const MED_ACC_IGUAL = 25;  // con señal regular, después de 20 s se puede fijar igual
const MED_ACC_LECT = 30;   // lecturas peores no cambian la distancia
const MED_DISP = 8;        // las lecturas del inicio deben estar juntas (m)
const MED_IGUAL_S = 20;    // segundos de espera antes de ofrecer «Marcar el inicio igual»
const MED = {lect: [], dS: null, okN: 0, ultReloj: 0, ac: null, on: false, pide: 0, volvio: 0, flash: 0, otro: false, otroTxt: ''};
/* Vacíos que se anotan mientras se camina (medidos con cinta): un botón por valor, de 20 en 20 cm, y «Otro valor».
   Cada vacío queda como [metros, metros desde el inicio, lat, lng] (lat y lng con 5 decimales ≈ 1 m; sin lectura del GPS, sin ellos). */
const MED_VAC = [1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8];
const MED_VAC_MAX = 80;    // vacíos por muestra (tope del servidor en equipo)
const medR2 = x => Math.round(x * 100) / 100;
const medVacs = m => (m && Array.isArray(m.vac) ? m.vac : []);
const medVacSum = m => medR2(medVacs(m).reduce((s, x) => s + (Number(x[0]) || 0), 0));
const medVacN = m => { const n = medVacs(m).length; return n ? `${n} · suma ${medVacSum(m).toFixed(2)} m` : 'Ninguno todavía'; };
const medVacVa = m => { const d = MED.dS === null ? 0 : MED.dS, n = medVacs(m).length; return n && d >= 5 ? `${nf.format(Math.round(medVacSum(m) / d * 1000) / 10)} % en ${medM(d)} m` : ''; };
const medVacUlt = m => { const v = medVacs(m); return v.length ? `Deshacer (${v[v.length - 1][0].toFixed(2)} m)` : 'Deshacer'; };

/* Largo de la muestra que se va a medir: el del tablón donde está (surcos cortos, calplan.js) o el de «Datos». */
const medLargoAqui = b => typeof plLargoAqui === 'function' ? plLargoAqui(b) : despLargo(null, b.cab);
const medDe = (b, sk) => b && b.medir && b.medir.sk === sk ? b.medir : null;
const medActivo = () => typeof calB !== 'undefined' && !!calB && !!calB.medir && typeof calVista !== 'undefined' && calVista === 'form' && document.body.dataset.tab === 'calidad';
const medDist = (a, p) => haversineM(a.lng, a.lat, p.lng, p.lat);
const medR1 = x => Math.round(x * 10) / 10;
const medM = x => nf0.format(Math.max(0, Math.round(x)));
/* Promedio de lecturas pesado por su precisión (las más precisas pesan más). */
function medProm(xs) {
  let w = 0, la = 0, ln = 0; xs.forEach(x => { const k = 1 / Math.max(x.acc, 2) ** 2; w += k; la += x.lat * k; ln += x.lng * k; });
  return {lat: la / w, lng: ln / w, acc: Math.round(xs.reduce((s, x) => s + x.acc, 0) / xs.length), n: xs.length};
}
const medPunto = p => ({lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), acc: Math.round(p.acc)});
/* Posición actual: la mediana de las 3 últimas lecturas útiles de los últimos 4,5 s (una lectura que salta no la mueve). */
const medMed3 = v => v.slice().sort((a, b) => a - b)[1];
function medPos() {
  const ahora = Date.now(), xs = MED.lect.filter(x => ahora - x.reloj < 4500 && x.acc <= MED_ACC_LECT).slice(-3); if (!xs.length) return null;
  if (xs.length < 3) return medProm(xs);
  return {lat: medMed3(xs.map(x => x.lat)), lng: medMed3(xs.map(x => x.lng)), acc: medMed3(xs.map(x => x.acc)), n: 3};
}
const medFixEdad = () => typeof GPS !== 'undefined' && GPS.fix ? Math.round((Date.now() - (GPS.fix.reloj || 0)) / 1000) : null;

/* ── Sonido, vibración y destello (el iPhone no vibra: sonido y pantalla verde) ── */
function medAudio() {
  try {
    if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; // iPhone: que suene aunque esté en silencio
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    if (!MED.ac) MED.ac = new A(); if (MED.ac.state === 'suspended') MED.ac.resume().catch(() => {});
  } catch (_) {}
}
function medPitido(n = 1, hz = 880) {
  if (!S.medSonido) return;
  try { if (!MED.ac) medAudio(); const ac = MED.ac; if (!ac) return; if (ac.state === 'suspended') ac.resume().catch(() => {});
    for (let i = 0; i < n; i++) { const t0 = ac.currentTime + i * 0.28, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.6, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.22); }
  } catch (_) {}
}
/* Tras una recarga el navegador no deja sonar hasta que se toque la pantalla: se ofrece un botón. */
const medSinSonido = () => !!S.medSonido && (!MED.ac || MED.ac.state !== 'running');
function medVibrar(p) { if (S.vibrar && navigator.vibrate) { try { navigator.vibrate(p); } catch (_) {} } }
function medDestello() { document.body.classList.add('med-llego'); clearTimeout(MED.flash); MED.flash = setTimeout(() => document.body.classList.remove('med-llego'), 2600); }

/* ── Estados: fijando → midiendo → llego ── */
function medAbrir(sk) {
  const b = calB, sec = calSec(b, sk); if (!b || !sec || !sec.medir) return;
  if (calBloq(b)) { toast('La medición empieza dentro del lote: así la muestra queda en él.', {tipo: 'mal'}); return; }
  if ((b.est[sk] || []).length >= (sec.max || 40)) { toast(`Ya tiene ${sec.max || 40} ${calVarios(sec.uno)}.`); return; }
  medAudio(); delete b.eRap;
  const pend0 = (b.rapPend || {})[sk]; if (b.rapPend) delete b.rapPend[sk]; // lo anotado con cinta no se mezcla con la muestra medida
  b.medir = {sk, largo: medLargoAqui(b), est: 'fijando', t0: Date.now()}; if (pend0) b.medir.pend0 = pend0;
  MED.lect = []; MED.dS = null; MED.okN = 0;
  if (typeof GPS !== 'undefined' && GPS.watch === null && typeof iniciarGps === 'function') iniciarGps(false);
  calGuardarBor(); pintarFormCal(); medEncender(); medLeer();
}
function medEmpezar(b, p) {
  const m = b.medir; m.ini = Object.assign(medPunto(p), {n: p.n}); m.est = 'midiendo'; m.av10 = false; delete m.t0;
  MED.dS = 0; MED.okN = 0; medPitido(1, 660); medVibrar(60);
  calGuardarBor(); pintarFormCal();
  const el = document.querySelector('#tabCalidad .med'); if (el && el.scrollIntoView) el.scrollIntoView({block: 'start'}); // el medidor y los botones de los vacíos, a la vista
}
function medLlego(b, p, corto) {
  const m = b.medir, d = medDist(m.ini, p);
  m.fin = medPunto(p); m.d = medR1(d); m.est = 'llego';
  if (corto) { m.corto = true; m.largo = Math.max(5, Math.round(d)); }
  medPitido(3, 1320); medVibrar([300, 120, 300, 120, 300]); medDestello(); MED.otro = false; MED.otroTxt = '';
  if (medVacs(m).length && medAuto(b, m)) return; // con vacíos anotados la muestra se guarda sola
  calGuardarBor(); pintarFormCal();
  const n = document.querySelector('#tabCalidad input[data-rap]'); if (n && !n.disabled) n.focus({preventScroll: true});
}
/* Llegó con vacíos anotados: suma ÷ metros caminados, sin volver a medir. Si no se puede agregar, la suma queda en la casilla. */
function medAuto(b, m) {
  const sec = calSec(b, m.sk), s = medVacSum(m), k = medVacs(m).length, lg = m.largo, n = calRapSig(b, b.est[m.sk] || []);
  (b.rapPend || (b.rapPend = {}))[m.sk] = String(s);
  if (!calRapAdd(m.sk, String(s))) return false;
  toast(`${sec.uno} ${n} guardada: ${k} vacío${k === 1 ? '' : 's'} · ${s.toFixed(2)} m en ${medM(lg)} m = ${nf.format(Math.round(s / lg * 1000) / 10)} %.`, {tipo: 'bien', ms: 6000});
  return true;
}
/* Anotar un vacío mientras se camina: con el punto del GPS de ese momento y los metros que lleva. */
function medVacAdd(b, v) {
  const m = b && b.medir; if (!m || m.est !== 'midiendo') return false;
  if (!(v >= 1)) { toast('Solo se anotan los espacios vacíos de 1 m o más.', {tipo: v > 0 ? 'mal' : ''}); return false; }
  if (medVacs(m).length >= MED_VAC_MAX) { toast(`Ya anotó ${MED_VAC_MAX} vacíos en esta muestra.`); return false; }
  if (medVacSum(m) + v > m.largo + 1e-9) { toast(`Los vacíos no pueden sumar más que los ${medM(m.largo)} m de la muestra.`, {tipo: 'mal'}); return false; }
  const ult = MED.lect[MED.lect.length - 1], p = medPos() || (ult && Date.now() - ult.reloj < 10000 && ult.acc <= MED_ACC_LECT ? ult : null);
  m.vac = medVacs(m).concat([[medR2(v), Math.round(MED.dS || 0)].concat(p ? [Number(p.lat.toFixed(5)), Number(p.lng.toFixed(5))] : [])]);
  medVibrar(40); calGuardarBor(); medPintar(); return true;
}
/* La muestra se agregó: el tramo queda en ella (su punto es el medio del tramo, que representa mejor la muestra). */
function medFila(b, m) {
  const mid = {lat: (m.ini.lat + m.fin.lat) / 2, lng: (m.ini.lng + m.fin.lng) / 2};
  return {lat: Number(mid.lat.toFixed(6)), lng: Number(mid.lng.toFixed(6)), acc: Math.max(m.ini.acc, m.fin.acc), ge: calBloq(b) ? 'borde' : calGeoDe(b).est, largo: m.largo,
    med: Object.assign({ini: {lat: m.ini.lat, lng: m.ini.lng, acc: m.ini.acc}, fin: m.fin, d: m.d}, m.corto ? {corto: true} : {}),
    ...(medVacs(m).length ? {vac: medVacs(m)} : {})};
}
function medTerminar(b) { delete b.medir; MED.lect = []; MED.dS = null; MED.okN = 0; MED.otro = false; MED.otroTxt = ''; medApagar(); }

/* Cada lectura del GPS (desde alPosicion): fija el inicio o actualiza la distancia, sin redibujar el formulario. */
function medTick() {
  if (!medActivo() || typeof GPS === 'undefined' || !GPS.fix) return;
  const f = GPS.fix; if (f.reloj === MED.ultReloj) return; MED.ultReloj = f.reloj;
  MED.lect.push({lat: f.lat, lng: f.lng, acc: f.acc, reloj: f.reloj}); if (MED.lect.length > 12) MED.lect.shift();
  medLeer();
}
function medLeer() {
  const b = calB, m = b && b.medir; if (!m) return;
  if (m.est === 'fijando') {
    const t0 = m.t0 || 0, xs = MED.lect.filter(x => x.reloj >= t0 && Date.now() - x.reloj < 12000 && x.acc <= MED_ACC_INI).slice(-4);
    if (xs.length >= 3) { const p = medProm(xs); if (xs.every(x => medDist(p, x) <= MED_DISP)) return medEmpezar(b, p); }
  } else if (m.est === 'midiendo' && m.ini) {
    const p = medPos();
    if (p) {
      const D = medDist(m.ini, p);
      // Un salto absurdo del GPS (mucho más lejos que el largo de la muestra) no cuenta: se espera la próxima lectura.
      if (D > m.largo * 1.5 + 30) { MED.okN = 0; return medPintar(); }
      // Sin saltos hacia atrás: quieto, el número no baila con el ruido del GPS (solo baja si retrocede más de 3 m).
      if (MED.dS === null || D > MED.dS || D < MED.dS - 3) MED.dS = D;
      if (!m.av10 && m.largo >= 30 && MED.dS >= m.largo - 10 && MED.dS < m.largo - 1) { m.av10 = true; medPitido(1, 880); medVibrar(120); calGuardarBorLuego(); }
      // Llegada: dos lecturas seguidas en el largo (una sola lectura que salta no cuenta).
      if (MED.dS >= m.largo - 1) { if (++MED.okN >= 2) return medLlego(b, p, false); } else MED.okN = 0;
    }
  }
  medPintar();
}

/* ── Botones ── */
async function medClic(t) {
  const b = calB, m = b && b.medir, q = t.dataset.medacc;
  medAudio();
  if (q === 'abrir') return medAbrir(t.dataset.sec);
  if (q === 'sonido') { medAudio(); setTimeout(() => { medPitido(1, 660); medPintar(); }, 150); return; }
  if (!m) return;
  if (q === 'vac') return medVacAdd(b, Number(t.dataset.v));
  if (q === 'vacx') { if (m.est === 'midiendo' && medVacs(m).length) { m.vac = m.vac.slice(0, -1); medVibrar(40); calGuardarBor(); medPintar(); } return; }
  if (q === 'otro') { MED.otro = true; pintarFormCal(); const i = document.querySelector('#tabCalidad input[data-medotro]'); if (i) i.focus({preventScroll: true}); return; }
  if (q === 'otrook') return medOtro();
  if (q === 'cero') { if (m.est === 'llego') calRapAdd(m.sk, '0'); return; }
  if (q === 'igual') { // señal regular: fija el inicio con lo que hay
    const xs = MED.lect.filter(x => x.reloj >= (m.t0 || 0) && Date.now() - x.reloj < 8000 && x.acc <= MED_ACC_IGUAL).slice(-4);
    if (!xs.length) return toast('Todavía no hay lecturas del GPS que sirvan: espere a cielo abierto.');
    return medEmpezar(b, medProm(xs));
  }
  if (q === 'llegue') {
    if (m.est !== 'midiendo') return;
    const p = medPos() || (MED.lect.length ? medProm(MED.lect.slice(-1)) : null), d = p ? medDist(m.ini, p) : null;
    if (d === null) return toast('Todavía no hay lectura del GPS: espere unos segundos.');
    const tol = Math.max(3, Math.min(10, p.acc));
    if (d >= m.largo - tol) return medLlego(b, p, false); // dentro del margen del GPS: se toma como el largo completo
    if (d < 5) return toast('Todavía no se ha alejado del inicio: camine por el surco.');
    const r = Math.max(5, Math.round(d));
    if (medVacSum(m) > r) return toast(`Los vacíos anotados (${medVacSum(m).toFixed(2)} m) suman más que los ${r} m caminados: deshaga el último o siga caminando.`, {tipo: 'mal'});
    if (await preguntar(`El GPS marca ${r} m`, `¿El surco terminó antes? La muestra queda de ${r} m y el % de despoblación se calcula con esos metros.`, `Sí, mide ${r} m`, 'Seguir caminando')) {
      if (calB === b && b.medir === m && m.est === 'midiendo') medLlego(b, p, true); }
    return;
  }
  if (q === 'reset') {
    if (m.est !== 'fijando' && !await preguntar('¿Empezar de nuevo?', `Se borra${medVacs(m).length ? 'n los vacíos anotados y' : ''} el inicio marcado. Párese otra vez al inicio del surco.`, 'Empezar de nuevo', 'Cancelar')) return;
    if (calB !== b || b.medir !== m) return;
    b.medir = Object.assign({sk: m.sk, largo: medLargoAqui(b), est: 'fijando', t0: Date.now()}, m.pend0 ? {pend0: m.pend0} : {}); MED.lect = []; MED.dS = null; MED.okN = 0; MED.otro = false; MED.otroTxt = '';
    calGuardarBor(); pintarFormCal(); return;
  }
  if (q === 'cancelar') {
    if (m.est !== 'fijando' && !await preguntar('¿Cancelar la medición?', m.est === 'llego' ? 'La muestra medida no se agrega.' : medVacs(m).length ? 'Se pierden lo medido y los vacíos anotados de esta muestra.' : 'Se pierde lo medido de esta muestra.', 'Cancelar la medición', 'Seguir midiendo')) return;
    if (calB !== b || b.medir !== m) return;
    if (m.pend0) (b.rapPend || (b.rapPend = {}))[m.sk] = m.pend0; else if (b.rapPend) delete b.rapPend[m.sk];
    medTerminar(b); calGuardarBor(); pintarFormCal();
  }
}
/* «Otro valor»: el vacío escrito a mano (Enter o «Anotar»). */
function medOtro() {
  const b = calB, i = document.querySelector('#tabCalidad input[data-medotro]'), v = calNum(i ? i.value : MED.otroTxt);
  if (v === null) { if (i) i.focus(); return toast('Escriba los metros del vacío.'); }
  if (!medVacAdd(b, v)) { if (i) i.focus(); return; }
  MED.otro = false; MED.otroTxt = ''; pintarFormCal();
}
/* Al terminar la evaluación con una medición a medias: se pregunta (la que llegó con los vacíos escritos se agrega sola). */
async function medPendiente(b) {
  const m = b.medir; if (!m) return true;
  const sec = calSec(b, m.sk), paso = calPasos(b).findIndex(x => x.k === m.sk), txt = String((b.rapPend || {})[m.sk] || '').trim();
  if (m.est === 'llego' && txt) return true; // la agrega la pregunta de lo anotado sin agregar
  const n = (b.est[m.sk] || []).length + 1, uno = sec ? sec.uno.toLowerCase() : 'muestra';
  const msg = m.est === 'llego' ? [`La ${uno} ${n} se midió pero no tiene los vacíos`, `Llegó a los ${medM(m.largo)} m y falta anotar los metros vacíos.`] : [`Está midiendo la ${uno} ${n}`, 'La medición con GPS no terminó: si guarda, esa muestra no entra.'];
  if (!await preguntar(msg[0], msg[1], 'Guardar sin ella', 'Revisar')) { calIrPaso(paso); return false; }
  medTerminar(b); calGuardarBor(); return true;
}

/* ── Pantalla del medidor ── */
const medGps = () => {
  const f = typeof GPS !== 'undefined' ? GPS.fix : null, e = medFixEdad();
  if (typeof GPS !== 'undefined' && GPS.watch === null) return ['neutro', 'GPS apagado'];
  if (!f || e > 30) return ['neutro', 'Sin señal GPS'];
  return f.acc <= 8 ? ['bien', `GPS ±${f.acc} m`] : f.acc <= MED_ACC_INI ? ['medio', `GPS ±${f.acc} m`] : ['mal', `GPS débil ±${f.acc} m`];
};
function medVista(b, m) {
  const n = typeof calRapSig === 'function' ? calRapSig(b, b.est[m.sk] || []) : (b.est[m.sk] || []).length + 1, e = medFixEdad(), apagado = typeof GPS !== 'undefined' && GPS.watch === null;
  if (m.est === 'fijando') {
    const t = Math.round((Date.now() - (m.t0 || Date.now())) / 1000), f = typeof GPS !== 'undefined' ? GPS.fix : null;
    const igual = t >= MED_IGUAL_S && f && e <= 8 && f.acc <= MED_ACC_IGUAL;
    return {n, num: 'Fijando el inicio…', sub: apagado ? 'Active el GPS para medir.' : !f || e > 8 ? 'Esperando la señal del GPS: a cielo abierto llega en unos segundos.' : f.acc > MED_ACC_IGUAL ? `El GPS todavía es impreciso (±${f.acc} m): espere a cielo abierto.` : 'Quédese quieto en el inicio del surco unos segundos.',
      igual: igual ? f.acc : 0, pct: 0, aviso: ''};
  }
  const d = MED.dS === null ? 0 : MED.dS, falta = m.largo - d, pct = Math.max(0, Math.min(100, d / m.largo * 100));
  const aviso = MED.volvio && Date.now() - MED.volvio < 10000 ? 'El GPS se pausó con la pantalla apagada: la distancia se mide desde el inicio, no se perdió lo caminado.'
    : e !== null && e > 8 ? `Sin lectura del GPS hace ${e} s: siga caminando, no se pierde lo avanzado.`
    : typeof GPS !== 'undefined' && GPS.fix && GPS.fix.acc > MED_ACC_LECT ? `Señal débil (±${GPS.fix.acc} m): se mantiene la última distancia.` : '';
  return {n, num: falta <= 10 && falta > 1 ? `Ya casi: faltan ${medM(falta)} m` : `Faltan ${medM(falta)} m`, sub: `lleva ${medM(d)} de ${medM(m.largo)} m · aprox.`, pct, aviso, casi: falta <= 10};
}
function medHtml(b, sec, m) {
  const v = medVista(b, m), [cls, gps] = medGps(), fij = m.est === 'fijando', apagado = typeof GPS !== 'undefined' && GPS.watch === null;
  return `<div class="med${v.casi ? ' casi' : ''}${fij ? '' : ' mid'}" data-medv="1">
    <div class="med-top"><b>${esc(sec.uno)} ${v.n} · ${medM(m.largo)} m</b><span class="q-gps est-${cls}" data-med="gps"><i></i>${esc(gps)}</span></div>
    <div class="med-num" data-med="num" aria-live="polite">${esc(v.num)}</div>
    <p class="med-sub" data-med="sub">${esc(v.sub)}</p>
    ${apagado ? '<button type="button" class="btn sec ancho" data-gpson="1">Activar GPS</button>' : ''}
    ${fij ? `<button type="button" class="btn sec ancho" data-medacc="igual" data-med="igual"${v.igual ? '' : ' hidden'}>Marcar el inicio igual${v.igual ? ` (±${v.igual} m)` : ''}</button>
      <p class="nota">Párese en el inicio del surco (la cabecera). Cuando el inicio quede fijado, camine por el surco y toque cada vacío que mida.</p>`
    : `<div class="med-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v.pct)}"><i data-med="barra" style="width:${v.pct.toFixed(1)}%"></i></div>
      <p class="med-aviso est-medio" data-med="aviso"${v.aviso ? '' : ' hidden'}>${esc(v.aviso)}</p>
      <button type="button" class="btn sec ancho" data-medacc="sonido" data-med="son"${medSinSonido() ? '' : ' hidden'}>${ico('megafono')} Activar el sonido del aviso</button>
      <div class="med-vac"><h4>Anotar un vacío <i>metros</i></h4>
        <div class="med-vacs">${MED_VAC.map(x => `<button type="button" data-medacc="vac" data-v="${x}" aria-label="Vacío de ${x.toFixed(2)} metros">${x.toFixed(2)}</button>`).join('')}${MED.otro
          ? `<span class="med-otro"><input ${NUM_ATTR} enterkeyhint="done" data-medotro="1" placeholder="m" aria-label="Otro valor, en metros" value="${esc(MED.otroTxt)}"><button type="button" class="btn pri" data-medacc="otrook">Anotar</button></span>`
          : '<button type="button" class="med-otro-b" data-medacc="otro">Otro valor…</button>'}</div>
        <div class="med-vf" aria-live="polite"><span>Vacíos: <b data-med="vacn">${esc(medVacN(m))}</b></span><b data-med="vacp">${esc(medVacVa(m))}</b></div>
        <div class="med-fin"><button type="button" class="btn sec" data-medacc="vacx" data-med="vacx"${medVacs(m).length ? '' : ' disabled'}>${esc(medVacUlt(m))}</button><button type="button" class="btn med-ok" data-medacc="llegue">${ico('flag')} El surco terminó aquí</button></div></div>
      <p class="nota">${ico('walk')} Camine por el surco y toque cada vacío que mida con la cinta: la app los suma y, al llegar, guarda la muestra sola. Le avisa al faltar 10 m y al llegar, con sonido${navigator.vibrate ? ' y vibración' : ' y la pantalla en verde'}.</p>`}
    <div class="acciones med-acc"><button type="button" class="btn ter" data-medacc="reset">${ico('rotate')} Empezar de nuevo</button><button type="button" class="btn ter" data-medacc="cancelar">${ico('x')} Cancelar</button></div>
    <p class="pie">La distancia es en línea recta desde el inicio. El GPS del teléfono tiene un margen de 3 a 10 m (más bajo caña alta o árboles).</p></div>`;
}
/* Llegó: aviso grande y, debajo, la casilla de los vacíos de siempre (el tramo se guarda al tocar «Agregar»). */
const medLlegoHtml = (b, sec, m) => `<div class="med-llego-caja" role="status"><b>${ico('check')} ${m.corto ? `Muestra de ${medM(m.largo)} m` : `¡Llegó a los ${medM(m.largo)} m!`}</b>
  <span>${m.corto ? 'El surco terminó antes: el % se calcula con esos metros.' : `El GPS midió ${medM(m.d)} m desde el inicio. Puede detenerse aquí.`} Anote los metros vacíos y toque «Agregar».</span>
  <button type="button" class="btn sec" data-medacc="cero">No hubo vacíos: guardar 0 m</button>
  <button type="button" class="enlace" data-medacc="cancelar">No agregar esta medición</button></div>`;
const medBotonHtml = (b, sec, n) => `<div class="med-ini"><button type="button" class="btn pri grande ancho" data-medacc="abrir" data-sec="${sec.k}">${ico('ruler')} Medir la ${esc(sec.uno.toLowerCase())} ${n} con GPS</button>
  <p class="pie">Párese al inicio del surco (cabecera) y toque el botón: mientras camina anota cada vacío y la app le avisa al llegar a los ${medM(medLargoAqui(b))} m${medLargoAqui(b) < despLargo(null, b.cab) ? ' (tablón de surcos cortos)' : ''}.</p><p class="med-o">o anote una ${esc(sec.uno.toLowerCase())} medida con cinta${medLargoAqui(b) < despLargo(null, b.cab) ? ` (aquí, de ${medM(medLargoAqui(b))} m)` : ''}:</p></div>`;
/* Actualiza solo los números (cada lectura y cada segundo): el teclado y el foco no se tocan. */
function medPintar() {
  const b = calB, m = b && b.medir, el = document.querySelector('#tabCalidad [data-medv]'); if (!m || !el || m.est === 'llego') return;
  const v = medVista(b, m), [cls, gps] = medGps(), put = (k, x) => { const n = el.querySelector(`[data-med="${k}"]`); if (n && n.textContent !== x) n.textContent = x; return n; };
  put('num', v.num); put('sub', v.sub); el.classList.toggle('casi', !!v.casi);
  const g = el.querySelector('[data-med="gps"]'); if (g && g.dataset.k !== cls + gps) { g.dataset.k = cls + gps; g.className = 'q-gps est-' + cls; g.innerHTML = '<i></i>' + esc(gps); }
  const br = el.querySelector('[data-med="barra"]'); if (br) { br.style.width = v.pct.toFixed(1) + '%'; br.parentNode.setAttribute('aria-valuenow', Math.round(v.pct)); }
  const av = put('aviso', v.aviso); if (av) av.hidden = !v.aviso;
  const so = el.querySelector('[data-med="son"]'); if (so) so.hidden = !medSinSonido();
  const ig = el.querySelector('[data-med="igual"]'); if (ig) { ig.hidden = !v.igual; if (v.igual) ig.textContent = `Marcar el inicio igual (±${v.igual} m)`; }
  put('vacn', medVacN(m)); put('vacp', medVacVa(m)); const ux = put('vacx', medVacUlt(m)); if (ux) ux.disabled = !medVacs(m).length;
}

/* ── Mientras se mide: pantalla encendida y lecturas frescas (cada segundo se revisa; sin medición no hace nada) ── */
function medEncender() { MED.on = true; if (typeof pedirPantalla === 'function') pedirPantalla(); }
function medApagar() { MED.on = false; if (typeof soltarPantalla === 'function' && !(typeof VISITA !== 'undefined' && VISITA) && !(typeof VUELO !== 'undefined' && VUELO.on)) soltarPantalla(); }
setInterval(() => {
  if (!medActivo()) { if (MED.on) medApagar(); return; }
  if (!MED.on) medEncender();
  const G = typeof GPS !== 'undefined' ? GPS : null, fij = calB.medir.est === 'fijando';
  // Quieto, algunos teléfonos dejan de mandar lecturas: si la última tiene más de 2,5 s se pide otra.
  if (G && G.watch !== null && navigator.geolocation && document.visibilityState === 'visible' && (!G.fix || Date.now() - (G.fix.reloj || 0) > (fij ? 1200 : 2500)) && Date.now() - MED.pide > (fij ? 1500 : 3000)) {
    MED.pide = Date.now();
    try { navigator.geolocation.getCurrentPosition(pos => { if (GPS.watch !== null) alPosicion(pos); }, () => {}, {enableHighAccuracy: true, maximumAge: 0, timeout: 8000}); } catch (_) {}
  }
  if (calB.medir.est === 'fijando') medLeer(); else medPintar();
}, 1000);
// Cualquier toque con una medición abierta habilita el sonido (tras recargar la app no suena hasta tocar algo).
document.addEventListener('pointerdown', () => { if (typeof calB !== 'undefined' && calB && calB.medir && (!MED.ac || MED.ac.state !== 'running')) medAudio(); }, {capture: true, passive: true});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !medActivo()) return;
  MED.lect = []; MED.okN = 0; if (calB.medir.est === 'midiendo') MED.volvio = Date.now(); medAudio();
});
