/* ── Despoblación en equipo (v15) ──
   Varios fiscales miden la misma despoblación, cada uno con su teléfono. El que la empieza es el responsable: pide un código
   (por ejemplo K7M-Q2P) y lo comparte; los demás se suman desde la hoja de Calidad del lote. Cada uno anota sus muestras y,
   cuando hay señal, le llegan al responsable, que ve todas, guarda la evaluación con sus fotos y su cierre. Los ayudantes no
   guardan nada: entregan sus muestras y su copia pasa a la papelera.
   Cada muestra lleva la letra del teléfono y su número («B3»), un identificador (sid) y una versión (rv). Lo enviado se recuerda
   por su huella (comp.env), así cualquier cambio (agregar, corregir, quitar, deshacer) se manda sin marcarlo a mano.
   Sin señal se sigue midiendo igual: lo pendiente se manda solo al volver la señal. */
const QC_V15 = 'casur_calidad_v15';               // hora en que se vio que falta el script v15 (se vuelve a probar a las 6 h)
const QC_CIERRE = 'casur_calidad_comp_cierre';    // cierres que no se pudieron avisar (sin señal): se reintentan
const QC_LOTE = 50;                               // muestras por llamada
const QC_TARDE = 'casur_calidad_comp_tarde';     // evaluaciones en equipo ya guardadas: 3 días se revisa si llegaron muestras tarde (v16)
const QC_TOMAR_S = 2 * 3600;                      // el responsable no se conecta hace 2 h: los demás pueden tomar la evaluación (v16)
const qcCodTxt = c => c ? `${String(c).slice(0, 3)}-${String(c).slice(3)}` : '';
const qcCodNorm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const qcCodOk = c => /^[A-HJ-NP-Z2-9]{6}$/.test(c);
const qcSinV15 = () => { try { return Date.now() - Number(localStorage.getItem(QC_V15) || 0) < 6 * 3600000; } catch (_) { return false; } };
const qcAyuda = b => !!(b && b.comp && b.comp.rol === 'ayuda');
const qcLider = b => !!(b && b.comp && b.comp.rol === 'lider');
const qcSk = b => { const s = typeof calSecs === 'function' && b ? calSecs(b).find(x => x.modo === 'rapido') : null; return s ? s.k : 'mue'; };
/* ¿Se puede trabajar en equipo? Solo una despoblación nueva, con el módulo de Calidad, internet configurado y la v15. */
const qcPuede = b => !!b && !!(FICHAS[b.fmt] || {}).compartir && b.modo === 'nueva' && !b.comp && calidadPermitida() && nubeLista() && !qcSinV15();
const qcNombre = b => String((b && b.evaluador) || S.tecnico || '').trim().slice(0, 60);
const qcLiderNom = b => (b.comp && b.comp.lider && b.comp.lider.nombre) || 'el responsable';
const qcHaceTxt = s => s === null || s === undefined ? '' : s < 60 ? 'ahora' : s < 3600 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h`;

/* Errores del servidor, en palabras: 'v15' (falta el script), 'permiso', 'tope', 'red' o el motivo que mandó la v15. */
function qcErr(e) {
  const m = String((e && e.message) || e || '');
  if (/PGRST202|could not find|cal_comp_|404/i.test(m)) { try { localStorage.setItem(QC_V15, String(Date.now())); } catch (_) {} return 'v15'; }
  if (/sin permiso/i.test(m)) return 'permiso';
  const k = (m.match(/\b(codigo|intentos|cerrada|vencida|lleno|lider_activo|tomada|no_miembro|tope|datos no validos)\b/) || [])[1];
  return k || 'red';
}
const QC_ERR_TXT = {v15: 'Falta correr el script v15 en Supabase para trabajar en equipo.', permiso: 'Este teléfono no tiene permiso de Calidad en internet.',
  tope: 'Se llegó al límite de envíos del día: se sigue mañana.', red: 'Sin señal: se envía solo cuando vuelva.', codigo: 'Ese código no existe: revíselo.',
  intentos: 'Demasiados códigos equivocados hoy: pida el código de nuevo y pruebe mañana.', cerrada: 'Esa evaluación ya se guardó o se descartó.',
  vencida: 'Ese código venció (dura 3 días).', lleno: 'El equipo ya tiene 6 personas.', v16: 'Falta correr el script v16 en Supabase para tomar la evaluación.',
  lider_activo: 'El responsable se conectó hace menos de 2 horas: espere, sus muestras le siguen llegando.', tomada: 'Otro fiscal tomó la evaluación.', no_miembro: 'Este teléfono no está en ese equipo.', 'datos no validos': 'El servidor rechazó los datos.'};
const qcErrTxt = k => QC_ERR_TXT[k] || 'No se pudo: inténtelo de nuevo.';

/* ── Muestras propias y lo que falta enviar ── */
const qcPropias = b => (b.est[qcSk(b)] || []).filter(r => r && !r.rem);
/* Lo que viaja de cada muestra (el servidor también lo filtra). */
function qcFilaEnv(r) {
  const v0 = (r.v || {}).v, n = v0 === undefined || v0 === '' ? NaN : calNum(v0);
  const f = {v: {v: Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : String(v0 === undefined ? '' : v0)}};
  ['t', 'lat', 'lng', 'acc', 'ge', 'o', 'largo'].forEach(k => { if (r[k] !== undefined && r[k] !== null && r[k] !== '') f[k] = r[k]; });
  if (r.med && typeof r.med === 'object') { const p = x => x && typeof x === 'object' ? {lat: x.lat, lng: x.lng, acc: x.acc} : undefined;
    f.med = Object.assign({ini: p(r.med.ini), fin: p(r.med.fin), d: r.med.d}, r.med.corto ? {corto: true} : {}); }
  if (Array.isArray(r.vac) && r.vac.length) f.vac = r.vac.slice(0, 80).filter(Array.isArray).map(x => x.slice(0, 4)); // cada vacío con su punto (requiere la v17 en el servidor; sin ella no viaja)
  return f;
}
const qcHuella = r => typeof qtHash === 'function' ? qtHash(JSON.stringify(qcFilaEnv(r))) : JSON.stringify(qcFilaEnv(r));
/* Cada muestra propia lleva letra y número desde que hay equipo (las anteriores al código también). */
function qcMarcar(b) {
  const C = b.comp; if (!C) return;
  qcPropias(b).forEach(r => { if (!r.sid) r.sid = calSid(); if (!r.de || !r.o) { r.de = C.letra; r.o = C.o = (C.o || 0) + 1; } });
}
/* env: lo que el servidor confirmó ({sid: [huella, rv]}); try: la versión más alta que se intentó mandar (si la respuesta se
   perdió, quizá llegó: la próxima va con una versión mayor y se vuelve a mandar); rech: las que el servidor no aceptó así. */
function qcPendientes(b) {
  const C = b.comp; if (!C) return [];
  const env = C.env || {}, T = C.try || {}, R = C.rech || {}, own = qcPropias(b), xs = [], hay = new Set();
  const sig = sid => Math.max(env[sid] ? env[sid][1] : 0, T[sid] || 0) + 1, duda = sid => (T[sid] || 0) > (env[sid] ? env[sid][1] : 0);
  own.forEach(r => { if (!r.sid || !filaCon(r)) return; hay.add(r.sid); const h = qcHuella(r), e = env[r.sid];
    if (R[r.sid] === h) return; // el servidor la rechazó así: se vuelve a mandar solo si la corrigen
    if (!e || e[0] !== h || duda(r.sid)) xs.push({sid: r.sid, rv: sig(r.sid), fila: qcFilaEnv(r), _h: h}); });
  new Set(Object.keys(env).concat(Object.keys(T))).forEach(sid => { if (hay.has(sid)) return; const e = env[sid]; if (!e || e[0] !== 'x' || duda(sid)) xs.push({sid, rv: sig(sid), borrada: true, _h: 'x'}); });
  if (C.rol === 'lider') (C.quit || []).filter(s => !(C.qok || []).includes(s)).forEach(sid => xs.push({sid, quitar: true}));
  return xs;
}
/* «Datos» del responsable que ven los demás (largo de la muestra, área, suelo, fecha de corte…). */
const qcCab = b => Object.fromEntries(Object.entries(b.cab || {}).filter(([, v]) => calHay(v) && typeof v !== 'object').map(([k, v]) => [k, String(v).slice(0, 120)]));
const qcCabH = b => typeof qtHash === 'function' ? qtHash(JSON.stringify(qcCab(b))) : JSON.stringify(qcCab(b));
/* Muestras propias que el servidor no aceptó (valor no válido, o el equipo ya tiene 100). */
const qcRechN = b => { const R = (b.comp && b.comp.rech) || {}; return qcPropias(b).filter(r => r.sid && R[r.sid] && R[r.sid] === qcHuella(r)).length; };
const qcHayPend = b => !!b.comp && !b.comp.fin && (qcPendientes(b).length > 0 || (qcLider(b) && qcCabH(b) !== b.comp.cabH));
/* El ayudante ve el resultado de todos: sus muestras más las que llegaron de los demás. */
function qcCtx(b) {
  const ctx = calCtx(b); if (!qcAyuda(b) || !ctx) return ctx;
  const sk = qcSk(b); return Object.assign({}, ctx, {est: Object.assign({}, ctx.est, {[sk]: (ctx.est[sk] || []).concat(b.comp.ext || [])})});
}

/* ── Pantalla: tarjeta del equipo en «Muestras» ── */
function qcTiraHtml(b) {
  const C = b.comp, sk = qcSk(b), propias = qcPropias(b).filter(filaCon).length, pend = qcPendientes(b).filter(x => !x.quitar).length;
  const ms = (C.miembros || []).length ? C.miembros : [{nombre: qcNombre(b), letra: C.letra, yo: true, n: propias}];
  const fila = ms.map(m => { const n = m.yo ? propias : m.n || 0, est = m.yo ? '' : m.listo ? ' · entregó' : m.pend > 0 ? ` · ${m.pend} sin enviar` : m.hace !== undefined && m.hace > 300 ? ` · ${qcHaceTxt(m.hace)}` : '';
    return `<span class="${m.yo ? 'yo' : ''}"><b>${esc(m.nombre || 'Sin nombre')}</b> (${esc(m.letra)}) ${n}${esc(est)}</span>`; }).join('');
  const est = C.err ? `${C.err === 'red' ? ico('alert') : ''} ${esc(qcErrTxt(C.err))}${pend ? ` ${pend} muestra${pend === 1 ? '' : 's'} por enviar.` : ''}`
    : pend ? `${pend} muestra${pend === 1 ? '' : 's'} por enviar…` : C.sinc ? `Al día · ${qcHaceTxt(Math.round((Date.now() - C.sinc) / 1000))}` : 'Conectando…';
  let tot = '';
  if (qcAyuda(b)) { const ctx = qcCtx(b), R = ctx ? fichaRes(ctx) : null, n = ((ctx && ctx.est[sk]) || []).filter(filaCon).length;
    tot = `<p class="qe-tot">Entre todos: <b>${n} muestra${n === 1 ? '' : 's'}</b>${R && R.tot && R.pct !== null ? ` · ${esc(R.res)} ${nf0.format(R.pct)} %` : ''}</p>`; }
  const rn = qcRechN(b), rech = rn ? `<small class="qe-est mal">${ico('alert')} ${rn} muestra${rn === 1 ? '' : 's'} no se aceptaron (valor no válido, o el equipo ya tiene 100): corríjala${rn === 1 ? '' : 's'} o quítela${rn === 1 ? '' : 's'}.</small>` : '';
  return `<div class="qe-mi">${fila}</div>${tot}<small class="qe-est${C.err ? ' mal' : ''}">${est}</small>${rech}${qcTomarHtml(b)}`;
}
/* Segundos que el responsable no se conecta, según la última sincronización (null si no toca ofrecer tomar la evaluación). */
function qcLiderAusente(b) {
  const C = b.comp; if (!qcAyuda(b) || C.err || C.fin || C.entregar || C.listo || !C.sinc || !navigator.onLine) return null;
  const desde = (Date.now() - C.sinc) / 1000; if (desde > 600) return null; // lo que se sabe del responsable es de hace poco
  const m = (C.miembros || []).find(x => x && x.lider && !x.yo); if (!m || typeof m.hace !== 'number') return null;
  const s = m.hace + desde; return s >= QC_TOMAR_S ? s : null;
}
const qcLiderMiembro = b => ((b.comp && b.comp.miembros) || []).find(x => x && x.lider && !x.yo) || {};
const qcPrimerNom = s => String(s || '').trim().split(/\s+/)[0] || 'el responsable';
function qcTomarHtml(b) {
  const s = qcLiderAusente(b); if (s === null) return '';
  const nom = qcLiderMiembro(b).nombre || qcLiderNom(b), pri = qcPrimerNom(nom);
  return `<div class="nota est-medio qe-toma">${ico('alert')} <span><b>${esc(nom)} no se conecta ${esc(qcHaceTxt(Math.round(s)))}.</b> Si perdió el teléfono o se quedó sin batería, usted puede seguir como responsable: le llegan las muestras de todos (también las de ${esc(pri)} que ya llegaron).</span>
    <div class="acciones"><button type="button" class="btn sec" data-qc="tomar">${ico('users')} Tomar la evaluación</button></div></div>`;
}
function qcTarjetaHtml(b, sec) {
  if (!(FICHAS[b.fmt] || {}).compartir || b.modo !== 'nueva') return '';
  const C = b.comp;
  if (C && C.rol === 'lider') return `<div class="q-equipo" id="qcCaja"><div class="qe-cab">${ico('users')}<b>En equipo</b><span class="qe-cod" aria-label="Código ${esc(C.codigo.split('').join(' '))}">${esc(qcCodTxt(C.codigo))}</span><button type="button" class="btn sec" data-qc="wa">${ico('share')} Compartir el código</button></div>
    <div id="qcTira">${qcTiraHtml(b)}</div><p class="pie">Los demás se suman desde la hoja de Calidad de este lote, con este código. Toque una muestra de otro para verla o excluirla.</p></div>`;
  if (C) return `<div class="q-equipo ayuda" id="qcCaja"><div class="qe-cab">${ico('users')}<b>Está ayudando a ${esc(qcLiderNom(b))}</b><span class="qe-cod">${esc(qcCodTxt(C.codigo))}</span></div>
    <p class="qe-txt">Sus muestras se le envían solas cuando hay señal. Al terminar, toque «Entregar mis muestras».</p><div id="qcTira">${qcTiraHtml(b)}</div></div>`;
  if (qcPuede(b)) return `<div class="q-equipo invita" id="qcCaja"><div class="qe-cab">${ico('users')}<b>¿Miden varios?</b><button type="button" class="btn sec" data-qc="crear"${navigator.onLine ? '' : ' disabled'}>Trabajar en equipo</button></div>
    <p class="qe-txt">${navigator.onLine ? 'Cada uno anota sus muestras en su teléfono y a usted le llegan todas.' : 'Necesita señal una vez para invitar: después se mide sin señal.'}</p></div>`;
  if (qcSinV15() && typeof calAdminOk === 'function' && calAdminOk()) return `<p class="nota est-medio">${ico('alert')} Para trabajar en equipo falta correr el script v15 en Supabase (docs/supabase_v15_calidad_compartida.sql).</p>`;
  return '';
}
const qcTiraPintar = () => { const el = $('qcTira'); if (el && calB && calB.comp) el.innerHTML = qcTiraHtml(calB); };
/* «Datos» del ayudante: los del responsable, solo para ver (cambian si él los cambia). */
function qcDatosAyudaHtml(b, p) {
  const C = b.comp, l = LOTES[codKey(b.cod)];
  return `<p class="nota est-info">${ico('users')} <span>Está ayudando a <b>${esc(qcLiderNom(b))}</b> (código ${esc(qcCodTxt(C.codigo))}). Estos datos los anota ${esc(qcLiderNom(b))}; si los cambia, aquí cambian solos.</span></p>
    <div class="q-sec"><div class="q-sec-t"><h3>Datos generales</h3></div><div class="kvs">${kv('Lote', `${b.cod}${l ? ' · ' + l.hac : ''}`)}${kv('Fecha', b.fecha ? fechaCorta(b.fecha) : '')}${kv('Responsable', qcLiderNom(b))}</div>
      <div class="f-grid gen"><label class="campo f-c ancho"><span class="f-lab">Su nombre</span><input id="calEval" value="${esc(b.evaluador || '')}" placeholder="Nombre Fiscal Calidad" autocomplete="off" enterkeyhint="done"></label></div></div>
    ${p.secs.map(s => `<div class="q-sec">${fCamposHtml(s, b.cab || {}) || '<p class="vacio">Todavía no llegaron los datos.</p>'}</div>`).join('')}`;
}
/* «Entregar» del ayudante: resultado de todos y salir del equipo. Las fotos y el cierre los hace el responsable. */
function qcCierreAyudaHtml(b) {
  const n = qcPropias(b).filter(filaCon).length, pend = qcPendientes(b).length;
  return `<div class="q-sec"><div class="q-sec-t"><h3>Resultado de todo el equipo</h3></div><div id="calRes" class="cal-resbox"></div></div>
    <div class="q-sec"><div class="q-sec-t"><h3>Entregar</h3></div>
      <p class="nota est-info">${ico('users')} <span>Usted anotó <b>${n} muestra${n === 1 ? '' : 's'}</b>${pend ? `; ${pend} todavía sin enviar` : ''}. Las fotos, las observaciones y el guardado los hace ${esc(qcLiderNom(b))}.</span></p>
      <p class="pie">Al tocar «Entregar mis muestras» se envían (o quedan «por entregar» hasta que haya señal) y esta copia pasa a la papelera de Calidad.</p></div>
    <button type="button" class="enlace q-desc" data-qc="salir">Salir del equipo y dejar mis muestras</button>
    <button type="button" class="enlace q-desc" data-qc="quitar">Salir del equipo y quitar mis muestras</button>`;
}
/* Muestra de otro teléfono abierta por el responsable: solo para ver o excluir. */
function qcRemotaHtml(b, sec, r, i) {
  const c = sec.grupos[0].campos[0], lg = sec.medir ? despLargo(r, b.cab) : 0, otro = sec.medir && lg !== despLargo(null, b.cab), nn = calRapN(b, r, i);
  return `<div class="f-rap f-rem"><p class="nota est-info">${ico('users')} <span><b>${esc(sec.uno)} ${esc(nn)}, de ${esc(r.por || 'otro teléfono')}:</b> ${esc(nf.format(calNum(r.v[c.k]) || 0))} ${esc(c.u)} vacíos${otro ? ` en ${esc(nf.format(lg))} m` : ''}${r.med ? ', medida con GPS' : ''}. Solo ${esc(r.por || 'quien la anotó')} la puede corregir, desde su teléfono.</span></p>
    <div class="acciones f-rap-acc"><button type="button" class="btn ter" data-qc="excluir" data-sec="${esc(sec.k)}">${ico('trash')} Excluir esta muestra</button><button type="button" class="enlace" data-rapcancel="1">Cerrar</button></div></div>`;
}

/* ── Toques ── */
async function qcClic(t) {
  const b = calB, q = t.dataset.qc; if (!b) return;
  if (q === 'crear') return qcCrear();
  if (q === 'wa') return qcCompartir(b);
  if (q === 'salir') return qcSalir(b, false);
  if (q === 'quitar') return qcSalir(b, true);
  if (q === 'excluir') return qcExcluir(b, t.dataset.sec);
  if (q === 'tomar') return qcTomar(b);
}
async function qcCrear() {
  const b = calB; if (!qcPuede(b)) return;
  const nombre = qcNombre(b);
  if (!nombre) { toast('Anote su nombre en «Datos» (Fiscal de calidad): así lo ven los demás del equipo.', {tipo: 'mal'}); calIrPaso(0); const i = $('calEval'); if (i) i.focus(); return; }
  if (!navigator.onLine) return toast('Para invitar hace falta señal una vez. Después se mide sin señal.', {tipo: 'mal'});
  const bt = document.querySelector('[data-qc="crear"]'); if (bt) { bt.disabled = true; bt.textContent = 'Pidiendo el código…'; }
  try {
    const r = await nubeRpc('cal_comp_crear', {p_id: idDispositivo(), p_eval_id: b.id, p_cod: b.cod, p_fmt: b.fmt, p_neval: String(b.cab.nEval || '').slice(0, 30) || null,
      p_fecha: b.fecha || null, p_cab: qcCab(b), p_nombre: nombre}, 15000);
    if (!r || !qcCodOk(r.codigo)) throw new Error('sin respuesta');
    const v = calBorVivo(b.id); if (!v || v.comp) return;
    v.comp = {codigo: r.codigo, rol: 'lider', letra: 'A', lider: {nombre}, n: 0, o: 0, env: {}, quit: [], qok: [], miembros: [], cabH: '', cabRev: 0, sinc: 0, err: ''};
    qcMarcar(v); qcGuardar(v); if (calB === v) pintarFormCal();
    toast(`Listo: el código es ${qcCodTxt(r.codigo)}. Compártalo con los que van a medir.`, {tipo: 'bien', ms: 6000});
    qcSinc(v);
  } catch (e) { const k = qcErr(e); toast(k === 'red' ? 'No se pudo pedir el código: revise la señal e inténtelo de nuevo.' : qcErrTxt(k), {tipo: 'mal'}); if (calB === b) pintarFormCal(); }
}
function qcCompartir(b) {
  const C = b.comp; if (!C) return; const l = LOTES[codKey(b.cod)];
  const txt = `${qcNombre(b) || 'Le'} invita a medir la despoblación del lote ${b.cod}${l ? ' (' + l.hac + ')' : ''} en equipo.\nCódigo: ${qcCodTxt(C.codigo)}\nEn CASUR Maps: abra el lote → Calidad → Sumarme.`;
  if (navigator.share) navigator.share({text: txt}).catch(() => {}); else window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank');
}
async function qcExcluir(b, sk) {
  const i = calRapIdx(b, sk), rows = b.est[sk] || [], r = rows[i]; if (!r || !r.rem || !qcLider(b)) return;
  const sec = calSec(b, sk), nn = calRapN(b, r, i);
  if (!await preguntar(`¿Excluir la ${sec.uno.toLowerCase()} ${nn}?`, `La anotó ${r.por || 'otro teléfono'}. No entra en la evaluación ni vuelve a llegar, aunque la corrijan.`, 'Excluir', 'Cancelar')) return;
  const j = rows.indexOf(r); if (j < 0) return;
  rows.splice(j, 1); const C = b.comp; C.quit = (C.quit || []).concat(r.sid); C.quitN = Object.assign({}, C.quitN, {[r.sid]: nn}); delete b.eRap;
  calGuardarBor(); pintarFormCal(); toast(`${sec.uno} ${nn} excluida.`, {tipo: 'bien'}); qcSinc(b);
}

/* ── Tomar la evaluación (v16): el responsable perdió el teléfono ── */
async function qcTomar(b) {
  if (!qcAyuda(b)) return;
  const nom = qcLiderMiembro(b).nombre || qcLiderNom(b), pri = qcPrimerNom(nom), codigo = b.comp.codigo;
  if (!await preguntar(`¿Tomar la evaluación de ${nom}?`, `Usted pasa a ser el responsable: anota los datos, las fotos y el cierre, y guarda. Hágalo solo si ${pri} perdió el teléfono o se quedó sin batería: si solo está sin señal, espere. Cuando ${pri} vuelva a tener señal, su teléfono le avisa y sus muestras siguen llegando.`, 'Tomar la evaluación', 'Esperar')) return;
  if (!navigator.onLine) return toast('Para tomar la evaluación hace falta señal.', {tipo: 'mal'});
  let r;
  try { r = await nubeRpc('cal_comp_tomar', {p_id: idDispositivo(), p_codigo: codigo}, 15000); if (!r) throw new Error('sin respuesta'); if (r.error) throw new Error(r.error); }
  catch (e) {
    const m = String((e && e.message) || e || ''), k = /PGRST202|could not find|404/i.test(m) ? 'v16' : qcErr(e); // sin la v16 se sigue trabajando en equipo igual
    if (k === 'lider_activo') { toast(`${pri} se conectó hace menos de 2 horas: siga como ayudante, sus muestras le llegan.`, {ms: 6000}); const v = calBorVivo(b.id); if (v && v.comp) qcSinc(v); return; }
    return toast(k === 'red' ? 'No se pudo tomar la evaluación: revise la señal e inténtelo de nuevo.' : qcErrTxt(k), {tipo: 'mal'});
  }
  const v = calBorVivo(b.id); if (!v || !v.comp || v.comp.codigo !== codigo || !qcAyuda(v)) return;
  qcHacerLider(v, r); qcGuardar(v);
  if (calB === v && calFormAbierto()) calIrPaso(0);
  toast(`Ahora usted es el responsable de la evaluación del lote ${v.cod}: le llegan las muestras de todos. Complete los datos, las fotos y el cierre, y guárdela.`, {tipo: 'bien', ms: 8000});
  qcSinc(v);
}
/* El ayudante pasa a responsable: las muestras de los demás (que tenía aparte) entran en las suyas, como de otro teléfono. */
function qcHacerLider(b, r) {
  const C = b.comp, sk = qcSk(b), rows = b.est[sk] || (b.est[sk] = []);
  (C.ext || []).forEach(f => { if (f && f.sid && !rows.some(x => x && x.sid === f.sid)) rows.push(Object.assign({}, f, {rem: 1})); });
  rows.sort((a, z) => (Number(a && a.t) || 0) - (Number(z && z.t) || 0) || String((a && a.sid) || '').localeCompare(String((z && z.sid) || '')));
  delete C.ext; delete C.entregar; delete C.listo; delete b.eRap;
  C.rol = 'lider'; C.lider = {nombre: qcNombre(b) || String(r.lider || '').slice(0, 60)}; C.quit = []; C.qok = [];
  if (r.cab && typeof r.cab === 'object') b.cab = Object.assign({}, r.cab);
  C.cabRev = Number(r.cab_rev) || 0; C.cabH = qcCabH(b);
  if (Array.isArray(r.miembros)) C.miembros = r.miembros;
}
/* Otro tomó la evaluación: el responsable anterior sigue como ayudante. Sus muestras siguen llegando; las de los demás quedan
   aparte (solo para ver el resultado de todos); sus fotos y observaciones se quedan en su copia. */
function qcHacerAyuda(b, r) {
  const C = b.comp, sk = qcSk(b), rows = b.est[sk] || [];
  C.ext = rows.filter(x => x && x.rem); b.est[sk] = rows.filter(x => !(x && x.rem));
  if (b.eRap && !b.est[sk].some(x => x && x.sid === b.eRap.sid)) delete b.eRap;
  const qok = new Set(C.qok || []), QN = C.quitN || {}, sin = (C.quit || []).filter(s => !qok.has(s)).map(s => QN[s] || 'una muestra');
  // Los datos pasan a ser los del nuevo responsable (si cambió alguno sin señal, no llegó: se le avisa).
  const cabSinEnviar = typeof C.cabH === 'string' && qcCabH(b) !== C.cabH;
  C.rol = 'ayuda'; C.quit = []; C.qok = []; delete C.quitN; delete C.cabH; C.cabRev = 0;
  C.lider = {nombre: String(r.lider || '').slice(0, 60)};
  return {sin, cab: cabSinEnviar};
}

/* ── Sincronizar ── */
const _qcEnv = new Map(), _qcOtra = new Map(), _qcT = new Map();
/* Guarda la evaluación en curso (la abierta o una de la lista) sin tocar la pantalla. */
function qcGuardar(b) { if (calB === b) calGuardarBor(); else if (calBorMapa()[b.id] === b) { b.mod = Date.now(); calBorEscribir(); } }
/* Una a la vez por evaluación: si se pide otra mientras va una, sale una sola más al terminar (con lo último). */
let _qcGuarda = ''; // evaluación que el responsable está guardando: no se juntan muestras nuevas (lo guardado es lo que vio)
function qcSinc(b0) {
  const id = b0 && b0.id; if (!id || _qcGuarda === id) return Promise.resolve(false);
  const ya = _qcEnv.get(id);
  if (ya) { if (!_qcOtra.has(id)) _qcOtra.set(id, ya.then(() => { _qcOtra.delete(id); const b = calBorVivo(id); return b && b.comp ? qcSinc(b) : false; })); return _qcOtra.get(id); }
  const p = qcSincYa(id).catch(() => false).finally(() => _qcEnv.delete(id));
  _qcEnv.set(id, p); return p;
}
async function qcSincYa(id) {
  let b = calBorVivo(id); if (!b || !b.comp || b.comp.fin) return false;
  const C0 = b.comp; let lider = C0.rol === 'lider';
  if (C0.alto && Date.now() - C0.alto < 30 * 60000) return false; // tope del día o sin permiso: no insistir
  if (!navigator.onLine) { if (C0.err !== 'red') { C0.err = 'red'; qcRepintar(b, false); } return false; }
  qcMarcar(b);
  const todo = qcPendientes(b), lote = todo.slice(0, QC_LOTE), cabH = lider ? qcCabH(b) : '', cab = lider && cabH !== C0.cabH ? qcCab(b) : null;
  if (lote.some(x => !x.quitar)) { // la versión queda apartada antes de mandar: si la respuesta se pierde, la próxima va con una mayor
    const T = C0.try = C0.try || {}; lote.forEach(x => { if (!x.quitar) T[x.sid] = Math.max(T[x.sid] || 0, x.rv); }); qcGuardar(b); }
  let r;
  try {
    r = await nubeRpc('cal_comp_sinc', {p_id: idDispositivo(), p_codigo: C0.codigo, p_est: lote.map(({_h, ...x}) => x), p_desde: C0.n || 0, p_pend: todo.filter(x => !x.quitar).length,
      p_cab: cab, p_cab_rev: cab ? (C0.cabRev || 0) + 1 : null, p_listo: !!C0.listo || (!!C0.entregar && todo.length <= lote.length)}, 15000);
    if (!r) throw new Error('sin respuesta');
    if (r.error) throw new Error(String(r.error)); // el equipo ya no existe (se borró) o este teléfono no está en él
  } catch (e) {
    const k = qcErr(e), v = calBorVivo(id); if (!v || !v.comp) return false;
    v.comp.err = k; if (k === 'permiso' || k === 'tope') v.comp.alto = Date.now();
    if (k === 'codigo' || k === 'no_miembro') { v.comp.fin = true; v.comp.err = k; } // el equipo ya no existe (se borró a los 21 días) o lo sacaron
    qcGuardar(v); qcRepintar(v, false); return false;
  }
  b = calBorVivo(id); if (!b || !b.comp || b.comp.codigo !== C0.codigo) return false; // se descartó mientras se enviaba
  if (_qcGuarda === id) return false; // el responsable está guardando: lo que llegó no se junta (se vuelve a pedir si no guarda)
  const C = b.comp;
  if ((C.rol === 'lider') !== lider) { qcGuardar(b); qcLuego(id, 500); return false; } // cambió de papel mientras se enviaba (tomó la evaluación): se repite
  if (r.tope) { C.err = 'tope'; C.alto = Date.now(); qcGuardar(b); qcRepintar(b, false); return false; }
  let tomo = '', cambioLider = '', sinExcluir = [], cabPerdida = false;
  const perdio = lider && r.soy_lider === false; // otro tomó la evaluación (v16): sus exclusiones sin enviar ya no valen
  if (perdio) { const h = qcHacerAyuda(b, r); sinExcluir = h.sin; cabPerdida = h.cab; lider = false; tomo = String(r.lider || 'Otro fiscal'); }
  else if (!lider && r.soy_lider === true) { qcHacerLider(b, r); lider = true; } // la tomó desde otra ventana de la app
  else if (!lider && r.lider && C.lider && C.lider.nombre && r.lider !== C.lider.nombre && !r.cerrada) cambioLider = String(r.lider);
  const ok = new Set(r.ok || []), rech = new Set(r.rech || []); C.env = C.env || {}; C.rech = C.rech && typeof C.rech === 'object' ? C.rech : {}; C.try = C.try || {};
  lote.forEach(x => {
    if (x.quitar) { if (!perdio && (ok.has(x.sid) || rech.has(x.sid))) C.qok = (C.qok || []).concat(x.sid); return; }
    if (ok.has(x.sid) || (rech.has(x.sid) && x.borrada)) { C.env[x.sid] = [x._h, x.rv]; delete C.rech[x.sid]; if ((C.try[x.sid] || 0) <= x.rv) delete C.try[x.sid]; }
    else if (rech.has(x.sid)) C.rech[x.sid] = x._h;
  });
  // Muestras propias que llegaron después de que el responsable guardó: no entraron en la evaluación.
  (r.est || []).forEach(x => { if (x && x.mio && x.tarde && !x.borrada && typeof x.sid === 'string') C.tarde = Array.from(new Set((C.tarde || []).concat(x.sid))).slice(-300); });
  const filas = qcFusionar(b, r.est || []);
  C.n = Math.max(C.n || 0, Number(r.n) || 0); C.miembros = Array.isArray(r.miembros) ? r.miembros : C.miembros; C.sinc = Date.now(); C.err = ''; delete C.alto;
  if (r.lider) C.lider = {nombre: String(r.lider).slice(0, 60)};
  let cabCambio = false;
  if (lider && cab && Number(r.cab_rev) >= (C.cabRev || 0) + 1) { C.cabRev = Number(r.cab_rev); C.cabH = cabH; }
  if (!lider && Number(r.cab_rev) > (C.cabRev || 0) && r.cab && typeof r.cab === 'object') { b.cab = Object.assign({}, r.cab); C.cabRev = Number(r.cab_rev); cabCambio = true; }
  if (r.cerrada) {
    if (lider) { delete b.comp; qcSoltar(b); qcGuardar(b); qcRepintar(b, true); toast('El trabajo en equipo de esta evaluación ya se cerró: sigue con las muestras que llegaron.', {ms: 6000}); return true; }
    if (r.descartada) { delete b.comp; qcGuardar(b); qcRepintar(b, true); toast(`${r.lider || 'El responsable'} descartó la evaluación en equipo: sus muestras siguen aquí, como una evaluación suya.`, {ms: 7000}); return true; }
  }
  qcGuardar(b);
  const resta = qcPendientes(b).length;
  if (!lider && resta === 0 && (r.cerrada || (C.entregar && !qcRechN(b))) && !C.listo) { // entregó todo, o el responsable ya guardó (al salir del equipo, qcSalir la quita)
    const nt = qcTardeN(b), quien = r.lider || qcLiderNom(b);
    qcQuitarBor(b, r.cerrada ? `${quien} guardó la evaluación${nt ? ` (${nt} suya${nt === 1 ? '' : 's'} llegaron tarde)` : ''}` : `Muestras entregadas a ${qcLiderNom(b)}`);
    toast(r.cerrada ? (nt ? `${quien} guardó la evaluación del lote ${b.cod} antes de que le llegaran ${nt} muestra${nt === 1 ? '' : 's'} suya${nt === 1 ? '' : 's'}: no entraron, pero a ${quien} le llega un aviso para agregarla${nt === 1 ? '' : 's'}. Su copia, con todas, quedó en la papelera de Calidad.`
      : `${quien} guardó la evaluación del lote ${b.cod}. Su copia pasó a la papelera de Calidad.`) : `Sus muestras le llegaron a ${qcLiderNom(b)}. Su copia pasó a la papelera de Calidad.`, {tipo: nt ? 'mal' : 'bien', ms: nt ? 9000 : 6000});
    return true;
  }
  if (tomo && !r.cerrada) toast(`${tomo} tomó la evaluación del lote ${b.cod}: ahora usted le ayuda. Sus muestras le siguen llegando; sus fotos y observaciones quedan solo en su copia.${sinExcluir.length ? ` Usted había excluido ${qcY(sinExcluir)} sin señal: no se excluy${sinExcluir.length === 1 ? 'ó' : 'eron'}, avísele a ${tomo}.` : ''}${cabPerdida ? ` Lo que cambió en «Datos» sin señal no le llegó: avísele a ${tomo}.` : ''}`, {ms: sinExcluir.length || cabPerdida ? 15000 : 10000});
  else if (cambioLider) toast(`${cambioLider} tomó la evaluación del lote ${b.cod}: sus muestras ahora le llegan a ${cambioLider}.`, {ms: 7000});
  qcRepintar(b, filas || cabCambio || !!tomo);
  if (r.mas || resta > 0 && todo.length > lote.length) qcLuego(id, 800); // quedan más por traer o por mandar
  return true;
}
const qcTardeN = b => { const t = new Set((b.comp && b.comp.tarde) || []); return qcPropias(b).filter(r => r.sid && t.has(r.sid) && filaCon(r)).length; };
/* Junta lo que llegó de los demás: el responsable, en sus muestras; el ayudante, aparte (solo para el resultado de todos). */
function qcFusionar(b, est) {
  const C = b.comp, sk = qcSk(b), lider = C.rol === 'lider', dest = lider ? (b.est[sk] || (b.est[sk] = [])) : (C.ext || (C.ext = []));
  let cambio = false; const quit = new Set(C.quit || []);
  est.forEach(x => {
    if (!x || typeof x.sid !== 'string' || x.mio) return;
    const i = dest.findIndex(r => r && r.sid === x.sid);
    if (x.borrada || quit.has(x.sid) || !x.fila || typeof x.fila !== 'object') { if (i >= 0 && dest[i].rem) { dest.splice(i, 1); cambio = true; if (lider && b.eRap && b.eRap.sid === x.sid) delete b.eRap; } return; }
    if (i >= 0 && (!dest[i].rem || (dest[i].rv || 0) > (x.rv || 0))) return; // nunca se pisa una propia
    const f = Object.assign({}, x.fila, {v: {v: String((x.fila.v || {}).v)}, sid: x.sid, rv: x.rv || 1, de: x.de || x.fila.de || '?', por: String(x.por || '').slice(0, 60), rem: 1}, x.tarde ? {tarde: true} : {});
    if (i >= 0) dest[i] = f; else dest.push(f);
    cambio = true;
  });
  if (cambio) dest.sort((a, z) => (Number(a.t) || 0) - (Number(z.t) || 0) || String(a.sid || '').localeCompare(String(z.sid || '')));
  return cambio;
}
/* Sin equipo, las muestras que llegaron de otros se corrigen como cualquier otra (conservan de quién son, para el rótulo). */
function qcSoltar(b) { Object.values(b.est || {}).forEach(rs => (rs || []).forEach(r => { if (r && r.rem) { delete r.rem; delete r.rv; } })); }
/* Después de sincronizar: si está escribiendo, solo cambia el resultado y la tira del equipo (el teclado no se cierra). */
function qcRepintar(b, filas) {
  if (calB !== b || !calFormAbierto() || document.body.dataset.tab !== 'calidad') { if (calVista === 'lista' && document.body.dataset.tab === 'calidad' && typeof pintarListaCal === 'function') pintarListaCal(); return; }
  const a = document.activeElement, escribe = !!(a && a.closest && a.closest('#tabCalidad') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  if (filas && !escribe && !_pregunta) pintarFormCal(); else { pintarResCal(); qcTiraPintar(); if (filas) _qcLuegoPinta = true; }
}
let _qcLuegoPinta = false;
document.addEventListener('focusout', () => setTimeout(() => {
  if (!_qcLuegoPinta || !calFormAbierto() || document.body.dataset.tab !== 'calidad') return;
  const a = document.activeElement; if (a && a.closest && a.closest('#tabCalidad') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  _qcLuegoPinta = false; if (!_pregunta) pintarFormCal();
}, 300));
function qcLuego(id, ms = 4000) {
  if (navigator.webdriver) return;
  clearTimeout(_qcT.get(id)); _qcT.set(id, setTimeout(() => { _qcT.delete(id); const b = calBorVivo(id); if (b && b.comp) qcSinc(b); }, ms));
}
/* Algo cambió en la evaluación abierta (calGuardarBor): si hay algo para mandar, se manda a los 4 s. */
function qcCambio(b) { if (b && b.comp && !b.comp.fin && qcHayPend(b)) qcLuego(b.id); }
/* Con el latido de la app (y al volver la señal): todas las evaluaciones en equipo y los cierres pendientes. */
function qcLatido() {
  if (!nubeLista()) return;
  qcCierresReintentar(); qcTardeRevisar();
  try { calBorLista().filter(b => b.comp && !b.comp.fin).forEach(b => { if (!(calB === b && calFormAbierto()) || Date.now() - (b.comp.sinc || 0) > 25000) qcSinc(b); }); } catch (_) {}
}
if (!navigator.webdriver) {
  // Con el formulario abierto, cada 30 s (las muestras de los demás llegan solas); las demás, con el latido.
  setInterval(() => { const b = calB; if (!document.hidden && navigator.onLine && b && b.comp && !b.comp.fin && calFormAbierto() && Date.now() - (b.comp.sinc || 0) > 25000) qcSinc(b); }, 30000);
  window.addEventListener('online', () => setTimeout(qcLatido, 2000));
  document.addEventListener('visibilitychange', () => { const b = calB; if (!document.hidden && b && b.comp && navigator.onLine) qcSinc(b); });
}

/* ── Guardar (responsable) ── */
/* Antes de guardar: trae lo último y avisa si alguien tiene muestras sin enviar o sigue midiendo. */
async function qcAntesDeGuardar(b) {
  if (!qcLider(b)) return !qcAyuda(b); // ya no es el responsable (otro tomó la evaluación): no guarda
  if (navigator.onLine) { toast('Revisando las muestras del equipo…'); await qcSinc(b); }
  if (calB !== b || !b.comp) return calB === b; // se cerró el equipo mientras tanto: guarda con lo que tiene
  if (!qcLider(b)) return false; // otro tomó la evaluación (ya se avisó): ahora entrega sus muestras
  const otros = (b.comp.miembros || []).filter(m => !m.yo && !m.listo), C = b.comp;
  if (!navigator.onLine || C.err === 'red') {
    if (!otros.length) return true;
    return qcSigueLider(b, await preguntar('Sin señal', `Se guarda con las ${qcRemotas(b)} muestras de su equipo que ya llegaron. Las que falten no entran (se pueden agregar después, corrigiendo la evaluación).`, 'Guardar así', 'Esperar'));
  }
  const falta = otros.filter(m => m.pend > 0 || (m.hace !== undefined && m.hace < 120 && !m.lider));
  if (!falta.length) return true;
  const txt = falta.map(m => m.pend > 0 ? `${m.nombre || 'Alguien'} tiene ${m.pend} muestra${m.pend === 1 ? '' : 's'} sin enviar` : `${m.nombre || 'Alguien'} envió muestras hace menos de 2 minutos (puede que siga midiendo)`).join('. ');
  return qcSigueLider(b, await preguntar('¿Guardar ya?', `${txt}. Si guarda ahora, lo que llegue después no entra.`, 'Guardar sin ellas', 'Esperar'));
}
/* Mientras estaba abierta la pregunta otro pudo tomar la evaluación: entonces no se guarda. */
const qcSigueLider = (b, si) => !!si && calB === b && (!b.comp || qcLider(b));
const qcRemotas = b => (b.est[qcSk(b)] || []).filter(r => r && r.rem).length;
/* La evaluación guardada recuerda quiénes midieron y cuántas muestras puso cada uno. */
function qcSello(b, e) {
  if (!qcLider(b)) return;
  const sk = qcSk(b), rows = (e.est || {})[sk] || [], C = b.comp, por = {};
  rows.forEach(r => { if (!r || !filaCon(r)) return; const k = r.de || C.letra; por[k] = por[k] || {letra: k, nombre: r.rem ? r.por || '' : qcNombre(b), n: 0}; por[k].n++; delete r.rv; delete r.rem; });
  (C.miembros || []).forEach(m => { if (por[m.letra] && m.nombre) por[m.letra].nombre = m.nombre; });
  e.comp = {codigo: C.codigo, yo: C.letra, part: Object.values(por).sort((a, z) => a.letra.localeCompare(z.letra))}; // yo: la letra del que guardó (no es «A» si tomó la evaluación)
}
/* Al corregir una evaluación hecha en equipo: se vuelve a contar cuántas quedaron de cada uno. */
function qcRecontar(e) {
  const C = e.comp; if (!C || !Array.isArray(C.part)) return;
  const rows = (e.est || {})[qcSk(e)] || [], nom = Object.fromEntries(C.part.map(p => [p.letra, p.nombre])), por = {};
  rows.forEach(r => { if (!r || !filaCon(r)) return; const k = r.de || C.yo || 'A'; por[k] = por[k] || {letra: k, nombre: nom[k] || r.por || '', n: 0}; por[k].n++; });
  e.comp = Object.assign({codigo: C.codigo}, C.yo ? {yo: C.yo} : {}, {part: Object.values(por).sort((a, z) => a.letra.localeCompare(z.letra))});
}
/* «con Juan y Pepe» para el informe (el responsable es el fiscal de la evaluación). */
const qcConTxt = e => { const xs = e && e.comp && Array.isArray(e.comp.part) ? e.comp.part.filter(p => p.letra !== (e.comp.yo || 'A') && p.nombre).map(p => p.nombre) : []; return xs.length ? ` con ${xs.length > 1 ? xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1] : xs[0]}` : ''; };
const qcPartTxt = e => e && e.comp && Array.isArray(e.comp.part) ? e.comp.part.map(p => `${p.nombre || 'Sin nombre'} (${p.letra}) ${p.n}`).join(' · ') : '';
/* Avisa que el equipo se cerró (guardada o descartada). Sin señal queda en cola y se reintenta con el latido. */
async function qcCerrar(codigo, evalId, descartar = false, n = null, quit = []) {
  const x = {codigo, eval: evalId || null, desc: !!descartar, n: Number(n) > 0 ? Number(n) : null};
  if (x.eval && !x.desc) qcTardeVigilar(codigo, x.eval, x.n, quit); // 3 días se revisa si llegan muestras tarde
  try { const r = await nubeRpc('cal_comp_cerrar', {p_id: idDispositivo(), p_codigo: codigo, p_eval_id: x.eval, p_descartar: x.desc, p_n: x.n}, 12000); qcCerrarResp(r, x); return !(r && r.error); }
  catch (e) { if (qcErr(e) === 'red') qcColaCierre(a => a.filter(y => y.codigo !== codigo).concat(x)); return false; }
}
/* Otro tomó la evaluación (v16) antes de que este teléfono la guardara (sin señal): quedan dos evaluaciones del mismo lote. */
function qcCerrarResp(r, x) {
  if (!r || r.error !== 'tomada') return;
  qcTardeEscribir(qcTardeLeer().filter(y => y.codigo !== x.codigo));
  if (x.desc) return;
  const e = x.eval ? calTodas().find(y => y.id === x.eval) : null, quien = String(r.lider || 'otro fiscal');
  toast(`${quien} había tomado la evaluación${e ? ` del lote ${e.cod}` : ''} antes de que usted la guardara: puede que queden dos evaluaciones de ese lote, la suya y la de ${quien}. Pónganse de acuerdo y eliminen la que sobra.`, {tipo: 'mal', ms: 15000});
}
function qcColaCierre(fn) { try { const a = JSON.parse(localStorage.getItem(QC_CIERRE) || '[]'); const n = fn(Array.isArray(a) ? a : []).slice(-20); if (n.length) localStorage.setItem(QC_CIERRE, JSON.stringify(n)); else localStorage.removeItem(QC_CIERRE); } catch (_) {} }
let _qcCierreYa = false;
async function qcCierresReintentar() {
  if (_qcCierreYa || !navigator.onLine) return; let a = []; try { a = JSON.parse(localStorage.getItem(QC_CIERRE) || '[]'); } catch (_) {} if (!Array.isArray(a) || !a.length) return;
  _qcCierreYa = true;
  try { for (const x of a) { try { const r = await nubeRpc('cal_comp_cerrar', {p_id: idDispositivo(), p_codigo: x.codigo, p_eval_id: x.eval, p_descartar: !!x.desc, p_n: Number(x.n) > 0 ? Number(x.n) : null}, 12000); qcColaCierre(b => b.filter(y => y.codigo !== x.codigo)); qcCerrarResp(r, x); }
    catch (e) { if (qcErr(e) !== 'red') qcColaCierre(b => b.filter(y => y.codigo !== x.codigo)); else break; } } } finally { _qcCierreYa = false; }
}

/* ── Muestras que llegaron después de guardar (v16) ──
   El responsable guardó con lo que había llegado (hasta «n»). Durante 3 días su teléfono pregunta, cada 10 minutos y con señal,
   si los demás mandaron muestras después (nuevas, corregidas o quitadas). Si hay, la lista de Calidad lo avisa y con un toque
   se abre la corrección con ellas agregadas, para revisarlas y guardar. */
const qcTardeLeer = () => { try { const a = JSON.parse(localStorage.getItem(QC_TARDE) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.codigo && x.ev) : []; } catch (_) { return []; } };
function qcTardeEscribir(a) { try { if (a.length) localStorage.setItem(QC_TARDE, JSON.stringify(a.slice(-10))); else localStorage.removeItem(QC_TARDE); } catch (_) {} }
function qcTardeVigilar(codigo, ev, n, quit) { // quit: las que excluyó el responsable (no se vuelven a ofrecer aunque las corrijan)
  const no = {}; (Array.isArray(quit) ? quit : []).forEach(s => { if (typeof s === 'string') no[s] = 1e9; });
  qcTardeEscribir(qcTardeLeer().filter(x => x.codigo !== codigo).concat({codigo, ev, n: Number(n) || 0, t: Date.now(), u: 0, lleg: {}, no, av: 0}));
}
/* Se guardó la corrección con lo que llegó tarde: eso queda atendido (si después la corrigen o quitan a mano, no vuelve). */
function qcTardeHecho(tard) {
  if (!tard || !tard.codigo || !tard.rv) return;
  const a = qcTardeLeer(), x = a.find(y => y.codigo === tard.codigo); if (!x) return;
  x.no = x.no || {}; Object.entries(tard.rv).forEach(([sid, rv]) => { x.no[sid] = Math.max(x.no[sid] || 0, Number(rv) || 1); });
  qcTardeEscribir(a); qcTardeCuenta();
}
/* Lo pendiente ya avisado: tras agregar o descartar, el próximo que llegue avisa de nuevo. */
function qcTardeCuenta() { const ps = qcTardePend(), a = qcTardeLeer(); a.forEach(x => { const p = ps.find(y => y.x.codigo === x.codigo); x.av = p ? p.cs.length : 0; }); qcTardeEscribir(a); }
let _qcTardeYa = false;
async function qcTardeRevisar(forzar) {
  if (_qcTardeYa || !navigator.onLine || !nubeLista() || qcSinV15()) return;
  const ahora = Date.now(), ids = new Set(calTodas().map(e => e.id)), a = qcTardeLeer(), vivas = a.filter(x => ahora - (Number(x.t) || 0) < 3 * 864e5 && ids.has(x.ev));
  if (vivas.length !== a.length) qcTardeEscribir(vivas); // pasaron los 3 días o se eliminó la evaluación
  const xs = vivas.filter(x => forzar || ahora - (Number(x.u) || 0) > 10 * 60000); if (!xs.length) return;
  _qcTardeYa = true;
  try {
    for (const x0 of xs) {
      let r = null;
      try { r = await nubeRpc('cal_comp_sinc', {p_id: idDispositivo(), p_codigo: x0.codigo, p_est: [], p_desde: Number(x0.n) || 0, p_pend: 0}, 12000); }
      catch (e) { const k = qcErr(e); if (k === 'red') break; if (k !== 'tope' && k !== 'permiso') r = {error: k}; }
      const b = qcTardeLeer(), x = b.find(y => y.codigo === x0.codigo); if (!x) continue;
      x.u = Date.now();
      if (r && (r.error || r.soy_lider === false)) { qcTardeEscribir(b.filter(y => y !== x)); continue; } // el equipo ya no existe, o otro lo tomó
      if (r && Array.isArray(r.est)) {
        x.lleg = x.lleg && typeof x.lleg === 'object' ? x.lleg : {};
        r.est.forEach(f => { if (!f || f.mio || typeof f.sid !== 'string') return; const p = x.lleg[f.sid]; if (p && (p.rv || 0) > (f.rv || 0)) return;
          x.lleg[f.sid] = {rv: Number(f.rv) || 1, b: !!f.borrada, fila: f.borrada || !f.fila || typeof f.fila !== 'object' ? null : f.fila, de: String(f.de || ''), por: String(f.por || '').slice(0, 60)}; });
        x.n = Math.max(Number(x.n) || 0, Number(r.n) || 0); if (r.mas) x.u = 0; // quedan más: se piden en la próxima vuelta
      }
      qcTardeEscribir(b);
    }
  } finally { _qcTardeYa = false; }
  qcTardeAvisar();
}
/* Lo que llegó tarde y todavía no está en la evaluación guardada (ni se dijo «No agregarlas»). */
const qcTardeFila = (sid, l) => Object.assign({}, l.fila, {v: {v: String((l.fila.v || {}).v)}, sid, de: l.de || l.fila.de || '?', por: l.por || ''});
function qcTardePend() {
  const todas = calTodas();
  return qcTardeLeer().map(x => {
    const e = todas.find(y => y.id === x.ev); if (!e) return null;
    const rows = (e.est || {})[qcSk(e)] || [], cs = [], no = x.no || {};
    Object.entries(x.lleg || {}).forEach(([sid, l]) => {
      if (!l || (no[sid] || 0) >= (l.rv || 0)) return;
      const r = rows.find(y => y && y.sid === sid);
      if (l.b) { if (r && filaCon(r)) cs.push({sid, tipo: 'quitada', l, r}); return; }
      if (!l.fila || typeof l.fila !== 'object') return;
      const f = qcTardeFila(sid, l); if (!filaCon(f)) return;
      if (!r || !filaCon(r)) cs.push({sid, tipo: 'nueva', l, f}); else if (qcHuella(r) !== qcHuella(f)) cs.push({sid, tipo: 'cambio', l, f, r});
    });
    return cs.length ? {x, e, cs} : null;
  }).filter(Boolean);
}
const qcY = xs => xs.length > 1 ? xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1] : xs[0] || '';
const qcNum = r => r && r.de && r.o ? r.de + r.o : 'sin número';
function qcTardeResumen(cs) {
  const n = k => cs.filter(c => c.tipo === k).length, nn = n('nueva'), nc = n('cambio'), nq = n('quitada');
  return {nn, nc, nq, quien: qcY(Array.from(new Set(cs.map(c => c.l.por).filter(Boolean)))),
    det: qcY([nn && `${nn} nueva${nn === 1 ? '' : 's'}`, nc && `${nc} corregida${nc === 1 ? '' : 's'}`, nq && `${nq} quitada${nq === 1 ? '' : 's'}`].filter(Boolean))};
}
/* Aviso una vez por cada cambio nuevo (con la app abierta en cualquier pestaña). */
function qcTardeAvisar() {
  const ps = qcTardePend(), a = qcTardeLeer(); let hay = null;
  a.forEach(x => { const p = ps.find(y => y.x.codigo === x.codigo), n = p ? p.cs.length : 0;
    if (n > (Number(x.av) || 0)) hay = hay || p; x.av = n; });
  qcTardeEscribir(a);
  if (document.body.dataset.tab === 'calidad' && calVista === 'lista' && typeof pintarListaCal === 'function') pintarListaCal();
  if (!hay) return;
  const R = qcTardeResumen(hay.cs), n = hay.cs.length;
  toast(`${n === 1 ? 'Llegó 1 muestra' : `Llegaron ${n} muestras`}${R.quien ? ` de ${R.quien}` : ''} después de guardar la evaluación del lote ${hay.e.cod}: revíselas en Calidad.`, {ms: 9000, accion: 'Ver', alAccion: () => { calVista = 'lista'; calTabV = 'pend'; mostrarTab('calidad'); }});
}
/* Tarjeta arriba de la lista de Calidad. */
function qcTardeHtml() {
  return qcTardePend().map(({x, e, cs}) => {
    const R = qcTardeResumen(cs), n = cs.length, tit = R.nq ? `${n === 1 ? 'Llegó 1 cambio' : `Llegaron ${n} cambios`} después de guardar` : `${n === 1 ? 'Llegó 1 muestra' : `Llegaron ${n} muestras`} después de guardar`;
    return `<div class="q-equipo invita q-tarde"><div class="qe-cab">${ico('users')}<span><b>${esc(tit)}</b><small>${esc([calNom(e), `lote ${e.cod}`, R.quien ? `de ${R.quien}` : ''].filter(Boolean).join(' · '))} (${esc(R.det)})</small></span></div>
      <div class="acciones"><button type="button" class="btn pri" data-qct="sumar" data-codigo="${esc(x.codigo)}">Revisar y agregar</button><button type="button" class="enlace" data-qct="no" data-codigo="${esc(x.codigo)}">No agregarlas</button></div></div>`;
  }).join('');
}
async function qcTardeClic(t) {
  const p = qcTardePend().find(y => y.x.codigo === t.dataset.codigo); if (!p) return pintarListaCal();
  if (t.dataset.qct === 'no') {
    const n = p.cs.length;
    if (!await preguntar(n === 1 ? '¿No agregar este cambio?' : `¿No agregar estos ${n} cambios?`, `La evaluación del lote ${p.e.cod} queda como se guardó. Si después llegan otros, se vuelve a avisar.`, 'No agregarlas', 'Cancelar')) return;
    const a = qcTardeLeer(), x = a.find(y => y.codigo === p.x.codigo);
    if (x) { x.no = x.no || {}; p.cs.forEach(c => { x.no[c.sid] = Math.max(x.no[c.sid] || 0, c.l.rv || 1); }); qcTardeEscribir(a); qcTardeCuenta(); }
    return pintarListaCal();
  }
  corregirEvalCal(p.e.id);
  const b = calB; if (!b || b.modo !== 'edita' || b.id !== p.e.id || b.tard) return; // otra cosa está en curso en ese lote (ya se abrió), o ya se agregaron
  const sk = qcSk(b), rows = b.est[sk] || (b.est[sk] = []), nuevas = [], cambios = [], quitadas = [];
  p.cs.forEach(c => {
    const i = rows.findIndex(y => y && y.sid === c.sid);
    if (c.tipo === 'quitada') { if (i >= 0) { quitadas.push(qcNum(rows[i])); rows.splice(i, 1); } return; }
    const f = Object.assign({}, c.f); delete f.rem; delete f.rv;
    if (i >= 0) { const v0 = (rows[i].v || {}).v, v1 = (f.v || {}).v; cambios.push(String(v0) !== String(v1) ? `${qcNum(f)} cambió de ${v0} a ${v1}` : `${qcNum(f)} cambió`); rows[i] = Object.assign(f, rows[i]._ant ? {_ant: 1} : {}); }
    else { nuevas.push(qcNum(f)); rows.push(f); }
  });
  const R = qcTardeResumen(p.cs), n = p.cs.length, que = quitadas.length ? (n === 1 ? 'el cambio' : `los ${n} cambios`) : n === 1 ? 'la muestra' : `las ${n} muestras`;
  const txt = [nuevas.length && `${qcY(nuevas)} ${nuevas.length === 1 ? 'es nueva' : 'son nuevas'}`, ...cambios, quitadas.length && `${qcY(quitadas)} se quit${quitadas.length === 1 ? 'ó' : 'aron'}`].filter(Boolean);
  b.tard = {codigo: p.x.codigo, rv: Object.fromEntries(p.cs.map(c => [c.sid, c.l.rv || 1])), sids: p.cs.filter(c => c.tipo !== 'quitada').map(c => c.sid), nota: `Se agregaron ${que}${R.quien ? ` de ${R.quien}` : ''} que llegaron tarde: ${qcY(txt)}. Revíselas y toque «Terminar y guardar».`};
  calGuardarBor(); calIrPaso(Math.max(0, calPasos(b).findIndex(x => x.k === sk)));
}
/* Nota de la corrección con lo que llegó tarde. */
const qcTardeNotaHtml = b => b && b.tard && b.modo === 'edita' ? `<p class="nota est-info q-tarde-nota">${ico('users')} <span>${esc(b.tard.nota || '')}</span></p>` : '';

/* ── Entregar o salir (ayudante) ── */
/* Quita la copia del ayudante: pasa a la papelera sin el equipo (si se restaura, queda como una evaluación suya). */
function qcQuitarBor(b, txt) {
  const c = calClon(b); delete c.comp;
  const x = calBorConDatos(c) ? calAPapelera('bor', c, {cod: b.cod, txt: `${txt} · ${calBorSub(c)}`}) : null;
  if (calB && calB.id === b.id) { calB = null; _calBorId = b.id; calGuardarBor(); } else { delete calBorMapa()[b.id]; calBorEscribir(); }
  if (calVista === 'form' && !calB) calVista = 'lista';
  if (document.body.dataset.tab === 'calidad') renderCalidad();
  if ($('clCaja') && typeof pintarCalLote === 'function') pintarCalLote();
  if (typeof selCod !== 'undefined' && selCod && typeof renderCard === 'function') renderCard();
  return x;
}
async function qcEntregar(b) {
  if (!qcAyuda(b)) return;
  if (!await calRapPendientes(b)) return;
  const n = qcPropias(b).filter(filaCon).length;
  if (!n && !await preguntar('No anotó muestras', `¿Salir del equipo de ${qcLiderNom(b)} sin entregar nada?`, 'Salir', 'Cancelar')) return;
  b.comp.entregar = true; calGuardarBor();
  if (navigator.onLine) { toast('Enviando sus muestras…'); await qcSinc(b); }
  const v = calBorVivo(b.id); if (!v || !v.comp) return; // ya se entregó (o el responsable descartó: sigue como suya)
  const pend = qcPendientes(v).length, rn = qcRechN(v);
  if (!pend && rn) { // todo lo demás llegó; estas no las aceptó el servidor
    if (!await preguntar(`${rn} muestra${rn === 1 ? '' : 's'} no se aceptaron`, `El servidor no aceptó ${rn === 1 ? 'una muestra suya' : `${rn} muestras suyas`} (valor no válido, o el equipo ya tiene 100). Puede corregirla${rn === 1 ? '' : 's'} o entregar sin ella${rn === 1 ? '' : 's'}.`, 'Entregar así', 'Revisar')) {
      const w = calBorVivo(b.id); if (w && w.comp) { delete w.comp.entregar; qcGuardar(w); if (calB === w) pintarFormCal(); } return; }
    const w = calBorVivo(b.id); if (!w || !w.comp) return;
    qcQuitarBor(w, `Muestras entregadas a ${qcLiderNom(w)}`);
    return toast(`Sus otras muestras le llegaron a ${qcLiderNom(w)}. Su copia pasó a la papelera de Calidad.`, {tipo: 'bien', ms: 6000});
  }
  if (calB === v) calCerrarBor(); calVista = 'lista'; renderCalidad();
  toast(`${pend} muestra${pend === 1 ? '' : 's'} por entregar a ${qcLiderNom(v)}: se envían solas cuando haya señal. Queda en «En curso» como «por entregar».`, {ms: 7000});
}
async function qcSalir(b, quitar) {
  if (!qcAyuda(b)) return;
  const C = b.comp, n = qcPropias(b).filter(filaCon).length, env = Object.values(C.env || {}).filter(e => e[0] !== 'x').length;
  if (quitar) {
    if (!await preguntar('¿Salir y quitar sus muestras?', `Se le quitan a ${qcLiderNom(b)} las ${env} muestras suyas que ya le llegaron${n > env ? ` (y no se envían las otras ${n - env})` : ''}. Si ya guardó la evaluación, no cambia.`, 'Salir y quitarlas', 'Cancelar')) return;
    if (env && !navigator.onLine) return toast('Sin señal no se pueden quitar las muestras que ya llegaron: inténtelo cuando haya señal, o salga dejándolas.', {tipo: 'mal'});
    const sk = qcSk(b), viejas = (b.est[sk] || []).slice(); b.est[sk] = []; delete b.eRap; C.listo = true; calGuardarBor();
    let ok = true; // de a 50 por llamada: se repite hasta mandar todas
    for (let k = 0; k < 8 && ok; k++) { const w = calBorVivo(b.id); if (!w || !w.comp || !qcPendientes(w).length) break; ok = await qcSinc(w); }
    const v = calBorVivo(b.id); if (!v) return; ok = ok && (!v.comp || qcPendientes(v).length === 0);
    v.est[sk] = viejas; // vuelven en la copia (para la papelera, o porque no se pudieron quitar)
    if (!v.comp) { qcGuardar(v); if (calB === v) pintarFormCal(); return; } // el responsable descartó la evaluación: siguen como suyas
    if (!ok) { delete v.comp.listo; qcGuardar(v); if (calB === v) pintarFormCal(); return toast('No se pudieron quitar: inténtelo de nuevo con señal.', {tipo: 'mal'}); }
    qcQuitarBor(v, `Salió del equipo de ${qcLiderNom(v)}`);
    return toast(`Salió del equipo de ${qcLiderNom(b)}: sus muestras se quitaron. Lo anotado quedó en la papelera de Calidad.`, {tipo: 'bien'});
  }
  if (!await preguntar(`¿Salir del equipo de ${qcLiderNom(b)}?`, `Las muestras que ya le llegaron se quedan con ${qcLiderNom(b)}.${n > env ? ` ${n - env} todavía no se enviaron: ${navigator.onLine ? 'se envían ahora' : 'sin señal no se envían'}.` : ''} Su copia pasa a la papelera de Calidad.`, 'Salir y dejar mis muestras', 'Cancelar')) return;
  C.listo = true; calGuardarBor();
  for (let k = 0; k < 8 && navigator.onLine; k++) { const w = calBorVivo(b.id); if (!w || !w.comp || !qcPendientes(w).length || !await qcSinc(w)) break; }
  const v = calBorVivo(b.id); if (!v) return;
  if (!v.comp) { if (calB === v) pintarFormCal(); return; } // el responsable descartó la evaluación: siguen como suyas
  const pend = qcPendientes(v).length;
  if (pend) { // no se pudieron mandar todas: queda «por entregar» y se mandan solas con señal (después pasa a la papelera)
    delete v.comp.listo; v.comp.entregar = true; qcGuardar(v);
    if (calB === v) calCerrarBor(); calVista = 'lista'; renderCalidad();
    return toast(`${pend} muestra${pend === 1 ? '' : 's'} todavía sin enviar a ${qcLiderNom(v)}: se envían solas cuando haya señal. Queda en «En curso» como «por entregar».`, {ms: 7000});
  }
  qcQuitarBor(v, `Salió del equipo de ${qcLiderNom(v)}`);
  toast(`Salió del equipo de ${qcLiderNom(b)}. Su copia quedó en la papelera de Calidad.`, {tipo: 'bien'});
}

/* ── Sumarse (hoja de Calidad del lote) ── */
let _qcBus = {cod: '', t: 0, xs: [], err: ''}, _qcBusYa = false;
function qcLoteHtml(cod) {
  if (!calidadPermitida() || !nubeLista() || qcSinV15()) return '';
  const xs = _qcBus.cod === cod ? _qcBus.xs.filter(x => !x.soy_lider) : [];
  return `<div class="q-equipo-lote">${xs.map(x => `<div class="q-equipo invita"><div class="qe-cab">${ico('users')}<span><b>${esc(x.lider || 'Un fiscal')} tiene una despoblación en equipo</b><small>${esc([x.neval, `${x.personas} persona${x.personas === 1 ? '' : 's'}`, `${x.muestras} muestra${x.muestras === 1 ? '' : 's'}`, qcHaceTxt(x.hace)].filter(Boolean).join(' · '))}</small></span></div>
      <div class="acciones"><button type="button" class="btn pri" data-qcl="unir" data-cod="${esc(x.codigo)}">${x.yo ? 'Volver al equipo' : 'Sumarme'}</button><button type="button" class="enlace" data-qcl="aparte" data-cod="${esc(x.codigo)}">Hacer una aparte</button></div></div>`).join('')}
    <details class="aforo-det q-unir"><summary>${ico('users')} Sumarme con un código</summary><div class="f-rap"><label class="campo f-c"><span class="f-lab">Código que le compartieron</span><input id="qcCod" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7M-Q2P" enterkeyhint="go"></label><button type="button" class="btn sec" data-qcl="codigo">Sumarme</button></div></details></div>`;
}
/* Busca equipos abiertos del lote (a lo sumo cada 45 s) y repinta la hoja si hay algo nuevo. */
async function qcLoteBuscar(cod) {
  if (_qcBusYa || !navigator.onLine || !calidadPermitida() || !nubeLista() || qcSinV15() || navigator.webdriver && !window._qcPrueba) return;
  if (_qcBus.cod === cod && Date.now() - _qcBus.t < 45000) return;
  _qcBusYa = true;
  try {
    const r = await nubeRpc('cal_comp_buscar', {p_id: idDispositivo(), p_cod: cod}, 10000), xs = (r && Array.isArray(r.equipos) ? r.equipos : []).filter(x => x && qcCodOk(x.codigo) && !_qcAparte.has(x.codigo));
    const firma = a => a.map(x => [x.codigo, x.personas, x.muestras, x.yo, x.soy_lider].join()).join('|');
    const antes = firma(_qcBus.cod === cod ? _qcBus.xs : []); _qcBus = {cod, t: Date.now(), xs, err: ''};
    const inp = $('qcCod'), escribe = !!(inp && (inp.value || document.activeElement === inp));
    if (firma(xs) !== antes && !escribe) { const c = $('clCaja'); if (c && c.dataset.cod === cod) pintarCalLote(); }
  } catch (e) { const k = qcErr(e); _qcBus = {cod, t: Date.now(), xs: [], err: k}; if (k === 'v15') { const c = $('clCaja'); if (c && c.dataset.cod === cod) pintarCalLote(); } }
  finally { _qcBusYa = false; }
}
const _qcAparte = new Set();
async function qcLoteClic(t, cod) {
  const q = t.dataset.qcl;
  if (q === 'aparte') { _qcAparte.add(t.dataset.cod); _qcBus.xs = _qcBus.xs.filter(x => x.codigo !== t.dataset.cod); return pintarCalLote(); }
  if (q === 'unir') return qcUnir(cod, t.dataset.cod);
  if (q === 'codigo') { const c = qcCodNorm(($('qcCod') || {}).value); if (!qcCodOk(c)) { toast('El código tiene 6 letras y números, por ejemplo K7M-Q2P.', {tipo: 'mal'}); const i = $('qcCod'); if (i) i.focus(); return; } return qcUnir(cod, c); }
}
async function qcUnir(cod, codigo) {
  const l = LOTES[codKey(cod || '')]; if (!l || !calidadOk() || calOcupado(l.cod)) return;
  if (!navigator.onLine) return toast('Para sumarse hace falta señal una vez. Después se mide sin señal.', {tipo: 'mal'});
  const per = await calPermiso(l.cod, 'sumarse a la evaluación'); if (!per) return;
  const nombre = String(S.tecnico || '').trim().slice(0, 60);
  let r;
  try { r = await nubeRpc('cal_comp_unir', {p_id: idDispositivo(), p_codigo: codigo, p_nombre: nombre}, 15000); if (!r) throw new Error('sin respuesta'); if (r.error) throw new Error(r.error); }
  catch (e) { const k = qcErr(e); return toast(k === 'red' ? 'No se pudo sumar: revise la señal e inténtelo de nuevo.' : qcErrTxt(k), {tipo: 'mal'}); }
  if (r.soy_lider) return toast('Ese código es de una evaluación que empezó usted en este teléfono.', {tipo: 'mal'});
  if (r.cod && codKey(r.cod) !== codKey(l.cod)) return toast(`Ese código es de una evaluación del lote ${r.cod}: súmese desde ese lote.`, {tipo: 'mal'});
  if (calOcupado(l.cod)) return;
  const b = {id: 'cal' + Date.now().toString(36), modo: 'nueva', cod: l.cod, tipo: '', fmt: FICHAS[r.fmt] ? r.fmt : 'despob', labor: '', sub: '', fecha: /^\d{4}-\d{2}-\d{2}$/.test(r.fecha || '') ? r.fecha : fechaLocalTxt(new Date()),
    contratista: '', evaluador: nombre, informado: '', puntos: [], actual: {}, unaVez: {}, cab: Object.assign({}, r.cab || {}), est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], creado: Date.now(), paso: 1,
    comp: {codigo: r.codigo, rol: 'ayuda', letra: r.letra, lider: {nombre: String(r.lider || '').slice(0, 60)}, n: 0, o: Number(r.o) || 0, env: {}, quit: [], qok: [], miembros: [], cabRev: Number(r.cab_rev) || 0, ext: [], sinc: 0, err: ''}};
  if (per.libre) b.libre = true;
  calNuevoBor(b);
  toast(`Se sumó al equipo de ${r.lider || 'la evaluación'} como «${r.letra}». Anote sus muestras: le llegan solas.`, {tipo: 'bien', ms: 6000});
  qcSinc(b);
}
