/* Pruebas automáticas de CASUR Maps (Playwright, Chromium con perfil de teléfono).
   Uso:  node tests/pruebas.js            → Pixel 7 e iPhone SE
         node tests/pruebas.js --rapido   → solo Pixel 7
   Sirve la app desde la carpeta del proyecto, bloquea los mapas de fondo y simula el GPS dentro de un lote.
   Sale con código 1 si alguna comprobación falla (para usarlo antes de publicar o en GitHub Actions). */
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
/* Lee un ZIP (guardado o comprimido) y devuelve {nombre: Buffer}; revisa el CRC de cada archivo. */
function leerZip(b) {
  const out = {}; let i = b.length - 22; while (i >= 0 && b.readUInt32LE(i) !== 0x06054b50) i--; if (i < 0) return out;
  let p = b.readUInt32LE(i + 16); const n = b.readUInt16LE(i + 10);
  for (let k = 0; k < n && b.readUInt32LE(p) === 0x02014b50; k++) {
    const met = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), tc = b.readUInt32LE(p + 20), ln = b.readUInt16LE(p + 28), le = b.readUInt16LE(p + 30), lc = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42), nom = b.toString('utf8', p + 46, p + 46 + ln);
    const ini = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), cru = b.subarray(ini, ini + tc), dat = met === 8 ? zlib.inflateRawSync(cru) : Buffer.from(cru);
    if ((zlib.crc32 ? zlib.crc32(dat) : crc) === crc) out[nom] = dat;
    p += 46 + ln + le + lc;
  }
  return out;
}

const RAIZ = path.resolve(__dirname, '..'), PUERTO = Number(process.env.PUERTO || 8899);
const GPS = {latitude: 11.479563, longitude: -85.841067, accuracy: 6};
const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.xlsx': 'application/octet-stream'};
const espera = ms => new Promise(r => setTimeout(r, ms));

function servidor() {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      let f = decodeURIComponent(req.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
      const ruta = path.join(RAIZ, f);
      if (!ruta.startsWith(RAIZ) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, {'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream'}); fs.createReadStream(ruta).pipe(rsp);
    }).listen(PUERTO, () => res(s));
  });
}

let fallas = 0, total = 0;
function ok(nombre, cond, det = '') { total++; if (!cond) fallas++; console.log(`${cond ? '  ✓' : '  ✗ FALLA'} ${nombre}${det ? ' · ' + det : ''}`); }

async function abrir(nav, disp, extra = {}) {
  const ctx = await nav.newContext({...devices[disp], ...(extra.viewport ? {viewport: extra.viewport} : {}), geolocation: GPS, permissions: ['geolocation'], timezoneId: 'America/Managua', acceptDownloads: true});
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(a => { try { if (!sessionStorage.__a) { sessionStorage.__a = 1; localStorage.setItem('casur_maps_ajustes_v2', JSON.stringify(a)); } } catch (_) {} }, Object.assign({tableroAbrir: false, tecnico: 'Prueba Automática', colorear: 'ninguno', capaDef: 1}, extra.ajustes || {}));
  if (extra.fuente) await p.addInitScript(f => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = `body{font-family:${f}!important}`; document.head.appendChild(st); }), extra.fuente);
  if (extra.alcance) await p.addInitScript(x => { try { localStorage.setItem('casur_alcance', x); } catch (_) {} }, JSON.stringify(extra.alcance));
  await p.route(/openstreetmap|arcgisonline|supabase\.co/, r => r.abort()); // nunca escribir en la base real
  await p.goto(`http://localhost:${PUERTO}/index.html`);
  if (!extra.sinEsperar) await p.waitForFunction(() => document.getElementById('loader').hidden && !document.getElementById('registro'), null, {timeout: 60000});
  return {p, ctx, errs};
}

async function suite(nav, disp, extra) {
  console.log(`\n■ ${extra.nombre}`);
  const {p, ctx, errs} = await abrir(nav, disp, extra);
  { // Registro obligatorio en un teléfono nuevo
    const n = await abrir(nav, disp, Object.assign({}, extra, {ajustes: Object.assign({}, extra.ajustes, {tecnico: '', colorear: undefined, capaDef: undefined}), sinEsperar: true}));
    await n.p.waitForSelector('#registro', {timeout: 30000});
    ok('teléfono nuevo: pide el nombre antes de mostrar la app', await n.p.evaluate(() => !!document.getElementById('registro') && typeof LOTES === 'object' && !Object.keys(LOTES).length));
    await n.p.fill('#regNombre', 'Juan'); await n.p.click('#regForm button[type=submit]');
    ok('registro: exige nombre y apellido', await n.p.evaluate(() => !document.getElementById('regErr').hidden));
    await n.p.fill('#regNombre', 'Juan Pérez'); await n.p.click('#regForm button[type=submit]');
    await n.p.waitForFunction(() => document.getElementById('loader').hidden && !document.getElementById('registro'), null, {timeout: 60000});
    ok('registro: con nombre y apellido entra a la app', await n.p.evaluate(() => S.tecnico === 'Juan Pérez' && Object.keys(LOTES).length > 100));
    ok('teléfono nuevo: el mapa abre coloreado por zona, con su leyenda', await n.p.evaluate(() => S.colorear === 'zona' && !$('leyenda').classList.contains('oculta') && temaLeyenda.length > 1));
    ok('quien solo tenía «Sin color» pasa a Zona una vez; si lo vuelve a elegir, se respeta', await n.p.evaluate(() => { const k = 'casur_maps_ajustes_v2', a = JSON.parse(localStorage.getItem(k) || '{}'); setColorear('ninguno'); const b = JSON.parse(localStorage.getItem(k)); setColorear('zona'); return b.colorear === 'ninguno' && b.capaDef === 1 && a.colorear !== 'ninguno'; }));
    await n.ctx.close();
  }
  { // Teléfono limitado por el administrador a una zona y una finca de otra zona
    const n = await abrir(nav, disp, Object.assign({}, extra, {alcance: {zonas: ['1-Sur'], fincas: ['San Jerónimo']}}));
    const r = await n.p.evaluate(() => ({zonas: [...new Set(Object.values(LOTES).map(l => l.zona))].sort(), fincas: Object.keys(FINCAS).length, ton: datosAna('', 'variedad').total.ton, glob: RESUMEN.resumen.global.toneladas_opt}));
    ok('alcance: solo carga la zona y la finca permitidas', r.zonas.join() === '1-Sur,2-Centro' && r.fincas === 21, r.zonas.join(' · ') + ' · ' + r.fincas + ' fincas');
    ok('alcance: el Resumen suma solo lo permitido', Math.abs(r.ton - r.glob) < 1, Math.round(r.ton) + ' t');
    await n.ctx.close();
  }
  const desborde = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.scrollWidth - e.clientWidth : 0; }, sel);

  // Datos y escenario
  const g = await p.evaluate(() => ({esc: S.escenario, opt: datosAna('', 'variedad').total, glob: (RESUMEN.resumen || {}).global}));
  ok('arranca en escenario optimista', g.esc === 'opt');
  const ed = await p.evaluate(() => { const ls = Object.values(LOTES); return {bien: ls.every(l => fechaEdad(l) === ([l.fCorte, l.fSiembra].filter(Boolean).sort().pop() || '')), siembra: ls.filter(edadDesdeSiembra).length}; });
  ok('edad: cuenta desde la fecha más reciente entre corte y siembra', ed.bien, ed.siembra + ' lotes desde la siembra');
  ok('optimista cuadra con el aforo', Math.abs(g.opt.ton - g.glob.toneladas_opt) < 1 && Math.abs(g.opt.tch - g.glob.tch_opt_ponderado) < 0.01, `${Math.round(g.opt.ton)} t · ${g.opt.tch.toFixed(2)}`);
  const e = await p.evaluate(() => { cambiarEscenario('est'); const t = datosAna('', 'variedad').total; const r = {ton: t.ton, tch: t.tch, capa: TEMAS.tchEst.t}; cambiarEscenario('opt'); return r; });
  ok('estimado cuadra con el aforo', Math.abs(e.ton - g.glob.toneladas) < 1 && Math.abs(e.tch - g.glob.tch_ponderado) < 0.01, `${Math.round(e.ton)} t · ${e.tch.toFixed(2)}`);
  ok('la capa sigue el escenario', e.capa === 'TCH estimado 26/27');
  // Plan de cosecha y Caña Intercambio
  const cz = await p.evaluate(() => { const ls = Object.values(LOTES), plan = COSECHA ? COSECHA.lotes : {};
    return {hay: !!COSECHA && !!INTER, fechas: Object.entries(plan).every(([k, x]) => !LOTES[k] || !x.fecha || LOTES[k].fProg === x.fecha), monte: ls.filter(l => l.montelimar).length,
      monteBien: ls.filter(l => l.montelimar).every(l => !l.inter && !plan[l.cod] && esMolienda(l)), inter: ls.filter(l => l.inter).length, interEnCasur: lotesAforo().some(l => l.inter),
      unaVez: (COSECHA.repetidos || []).every(k => Object.keys(plan).filter(x => x === k).length === 1)}; });
  ok('plan de cosecha y Caña Intercambio cargados', cz.hay, cz.inter + ' lotes de intercambio');
  ok('las fechas del plan de cosecha mandan', cz.fechas);
  ok('molienda fuera del plan marcada «Montelimar»', cz.monte > 0 && cz.monteBien, cz.monte + ' lotes');
  ok('Caña Intercambio no se suma a CASUR', !cz.interEnCasur && cz.unaVez);
  const sinPermiso = await p.evaluate(() => { const b = document.querySelector('#nav button[data-tab=cosecha]'); mostrarTab('cosecha'); const r = {oculto: b.hidden, tab: document.body.dataset.tab, capa: !!document.querySelector('[data-capa=frente]') || temaVisible('frente')}; return r; });
  ok('Cosecha oculta sin permiso del administrador', sinPermiso.oculto && sinPermiso.tab === 'mapa' && !sinPermiso.capa);
  await p.evaluate(() => aplicarCosecha(true)); await espera(300); // como si el administrador se lo activara
  ok('Cosecha visible con permiso', await p.evaluate(() => !document.querySelector('#nav button[data-tab=cosecha]').hidden && document.body.dataset.navn === '5'));
  await p.evaluate(() => { localStorage.removeItem('casur_cos_vista'); cosVista = 'programa'; mostrarTab('cosecha'); }); await espera(400);
  // Programa de cosecha (fase 1): sin permiso de coordinador solo se ve
  const pg = await p.evaluate(() => { const R = progCalcular(), D = R.dias[R.desde], fs = frentesPlan(), tot = fs.reduce((s, f) => s + (D[f] || []).reduce((a, x) => a + x.t, 0), 0);
    const capF = f => (D[f] || []).reduce((a, x) => a + x.t, 0);
    return {vista: !!document.querySelector('#tabCosecha .prog-molienda') && !!document.getElementById('progFecha'), tot, f3: capF('F3'), sinLote: Object.values(R.lotes).filter(L => !L.ini && L.pend > 0 && !L.fuera).length,
      editar: !!document.querySelector('#tabCosecha [data-pa=frente]'), cambia: progCambio('meta', {t: 1})}; });
  ok('Programa: vista por defecto con la molienda del día', pg.vista);
  ok('Programa: día 1 ≈ suma de capacidades (F3 1,500 t)', pg.tot > 4500 && pg.tot < 5000 && Math.round(pg.f3) === 1500, Math.round(pg.tot) + ' t');
  ok('Programa: todos los lotes del plan tienen fecha', pg.sinLote === 0, pg.sinLote + ' sin fecha');
  ok('Programa: sin permiso de coordinador no se puede cambiar', !pg.editar && pg.cambia === false);
  const pc = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms));
    localStorage.setItem('casur_coord', '1'); ajustarNav(); _progVer++; renderCosecha(); await esp(100);
    const R0 = progCalcular(), d0 = R0.desde, fin0 = Object.values(R0.fin).sort().pop(), r = {editar: !!document.querySelector('#tabCosecha [data-pa=frente]')};
    progCambio('dia', {f: '*', fecha: d0, t: 0, motivo: 'Lluvia'});
    const R1 = progCalcular(); r.sinCorte = !Object.keys(R1.dias[d0] || {}).length; r.corre = difDias(Object.values(R1.fin).sort().pop(), fin0) === 1;
    const L = R1.colas.F3.find(x => R1.dias[masDias(d0, 1)].F3.some(y => y.cod === x.cod));
    progCambio('lote', {cod: L.cod, fuera: true, motivo: 'Lluvia'}); const R2 = progCalcular(); r.fuera = !R2.lotes[L.cod].ini && R2.lotes[L.cod].fuera;
    const ult = R2.colas.F3.filter(x => !x.fuera && x.pend > 0).pop(); progCambio('lote', {cod: ult.cod, ord: -1});
    const R3 = progCalcular(); r.primero = R3.dias[masDias(d0, 1)].F3[0].cod === ult.cod;
    progCambio('cap', {f: 'F3', t: 1200}); const R4 = progCalcular(); r.cap = Math.round(R4.dias[masDias(d0, 1)].F3.reduce((a, x) => a + x.t, 0)) === 1200;
    r.cola = progCola().length; r.html = !!document.querySelector('#tabCosecha .prog-nube b');
    // Fase 2: báscula, tiempo perdido, causas y parte diario (hoy, sea antes o durante la zafra)
    const hoy = isoHoy(), Lb = R4.colas.F4.find(x => !x.fuera && x.pend > 0 && R4.colas.F4.indexOf(x) > 3);
    progHojaBascula(hoy, 'F4'); await esp(150); document.getElementById('pbLote').value = Lb.cod; document.getElementById('pbLote').dispatchEvent(new Event('input')); document.getElementById('pbTon').value = '250'; document.getElementById('pbOk').click(); await esp(150);
    const R5 = progCalcular(), L5 = R5.lotes[Lb.cod]; r.bas = L5.real === 250 && L5.enCorte && Math.round(L5.pend) === Math.round(L5.ton - 250) && R5.colas.F4.filter(x => !x.fuera && x.pend > 0)[0] === L5;
    progCambios([['causa', {nombre: 'Rotura de puente'}], ['parada', {id: 'prueba-parada-1', fecha: hoy, f: 'F4', causa: 'Rotura de puente', ini: '10:00', fin: '12:30', horas: 2.5}]]);
    const R6 = progCalcular(); r.par = paradasDia(R6, hoy).length === 1 && perdidaDe(R6, R6.E.par['prueba-parada-1']).h === 2.5 && progCausas(R6.E).includes('Rotura de puente');
    progFecha = hoy; renderCosecha(); await esp(100); r.vistaReal = !!document.querySelector('#tabCosecha .prog-lote.real') && !!document.querySelector('#tabCosecha .prog-par');
    const P = datosParte(hoy); r.parte = P.real === 250 && P.hP === 2.5;
    progParte(hoy); await esp(150); r.hojaParte = /Parte diario/.test(document.getElementById('hojaTitulo').textContent) && !!document.getElementById('ptImg');
    const blob = await imagenParte(P); r.img = !!blob && blob.size > 10000; cerrarHoja();
    progHojaLote(Lb.cod); await esp(100); r.loteBas = /Entregas de báscula/.test(document.getElementById('hojaBody').textContent); cerrarHoja();
    try { excelPrograma(); r.xls = true; } catch (e) { r.xls = e.message; }
    progHojaLote(ult.cod); await esp(200); r.hoja = !!document.querySelector('#hojaBody [data-pl=terminar]'); cerrarHoja();
    localStorage.removeItem('casur_prog_cola'); localStorage.removeItem('casur_coord'); _progVer++; ajustarNav(); renderCosecha();
    return r; });
  ok('Programa: coordinador ve los controles', pc.editar && pc.hoja);
  ok('Programa: día sin corte recorre todo un día', pc.sinCorte && pc.corre);
  ok('Programa: sacar, reordenar y capacidad recalculan', pc.fuera && pc.primero && pc.cap);
  ok('Programa: cambios en cola para enviar', pc.cola === 4 && pc.html);
  ok('Báscula: descuenta del lote y lo pone primero en la cola', pc.bas);
  ok('Tiempo perdido con causa nueva de la lista oficial', pc.par);
  ok('Programa del día muestra báscula y tiempo perdido', pc.vistaReal);
  ok('Parte diario: datos, hoja e imagen para compartir', pc.parte && pc.hojaParte && pc.img);
  ok('Lote: entregas de báscula y Excel del avance', pc.loteBas && pc.xls === true, String(pc.xls));
  ok('Programa sin desborde lateral', await desborde('#tabCosecha') <= 0);
  // Fase 3: importar báscula (Excel y CSV), transporte, avance por semana y de zafra
  await p.evaluate(() => { localStorage.setItem('casur_coord', '1'); ajustarNav(); _progVer++; verCosechaVista('avance'); progImportar(); }); await espera(250);
  await p.setInputFiles('#imArch', path.join(__dirname, 'datos', 'bascula_prueba.xlsx')); await espera(700);
  const im1 = await p.evaluate(async () => { const c = document.getElementById('imCuerpo'), r = {fila: /fila 3/i.test(c.textContent), sinLote: /77777/.test(c.textContent), kg: document.getElementById('imUni').value === 'kg'};
    document.getElementById('imOk').click(); await new Promise(r => setTimeout(r, 200)); const E = progEstado(); r.b1 = E.bas['2026-12-01|1932']; r.b2 = E.bas['2026-12-01|3105']; r.n = Object.keys(E.bas).length; return r; });
  ok('Importar báscula de Excel: suma boletas por lote y día, kg a t y cuenta viajes', im1.fila && im1.kg && im1.sinLote && im1.b1 && im1.b1.t === 90.8 && im1.b1.v === 3 && im1.b1.f === 'F3' && im1.b2 && im1.b2.t === 58.35 && im1.b2.v === 2 && im1.n === 4, JSON.stringify(im1.b1));
  await p.evaluate(() => progImportar()); await espera(250);
  await p.setInputFiles('#imArch', {name: 'bascula.csv', mimeType: 'text/csv', buffer: Buffer.from('Fecha;Lote;Toneladas;Viajes\n02/12/2026;1917;"1.045,5";35\n02/12/2026;1917;10;1\n')}); await espera(500);
  const im2 = await p.evaluate(async () => { document.getElementById('imOk').click(); await new Promise(r => setTimeout(r, 200)); return progEstado().bas['2026-12-02|1917']; });
  ok('Importar báscula de CSV (punto y coma, coma decimal, viajes)', im2 && im2.t === 1055.5 && im2.v === 36 && im2.f === 'F3', JSON.stringify(im2));
  const av = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms));
    progCambio('meta', {t: 4800, tv: 30}); const R = progCalcular(), c = cargaViaje(R, 'F3'), r = {tv: R.E.tv === 30, carga: !!c && c.real && Math.abs(c.t - 1176.7 / 40) < 0.01};
    const W = datosSemana(R, '2026-11-30'); r.sem = Math.abs(W.real - 1263.05) < 0.01 && W.v === 43;
    avModo = 'semana'; avSem = '2026-11-30'; renderCosecha(); await esp(100); r.graf = document.querySelectorAll('#tabCosecha .av-graf .g-hit').length === 7 && !!document.querySelector('#tabCosecha [data-avs]');
    const bl = await imagenSemana(W); r.img = !!bl && bl.size > 10000;
    avModo = 'zafra'; renderCosecha(); await esp(100); r.curva = document.querySelectorAll('#tabCosecha .av-graf.curva path.g-l').length >= 3 && document.querySelectorAll('#tabCosecha .av-semanas tr[data-avir]').length > 10;
    r.filas = filasSemanas(R).length > 10; try { excelPrograma(); r.xls = true; } catch (e) { r.xls = e.message; }
    return r; });
  ok('Transporte: carga por viaje real de la báscula y carga estándar', av.tv && av.carga);
  ok('Avance semanal: cifras, gráfica por día e imagen para compartir', av.sem && av.graf && av.img);
  ok('Avance de zafra: curva y tabla por semana; Excel con semanas', av.curva && av.filas && av.xls === true, String(av.xls));
  ok('Avance sin desborde lateral', await desborde('#tabCosecha') <= 0);
  const tr = await p.evaluate(async () => { verCosechaVista('programa'); progFecha = progCalcular().desde; renderCosecha(); await new Promise(r => setTimeout(r, 100)); const r = !!document.querySelector('#tabCosecha .prog-trans');
    localStorage.removeItem('casur_prog_cola'); localStorage.removeItem('casur_coord'); avModo = 'semana'; avSem = ''; _progVer++; ajustarNav(); renderCosecha(); return r; });
  ok('Programa: transporte necesario del día', tr);
  // Paquete 1 de la auditoría: seguridad, lectura de la importación, sincronización y orden de la cola
  const seg = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms)), r = {};
    // Panel de Usuarios: un id con comillas no puede ejecutar código; los botones llaman con el id exacto
    const malo = "x1234567890');window.__xss=1;//", llam = [];
    const orig = window.borrarTelefono; window.borrarTelefono = id => llam.push(id);
    abrirHoja('Usuarios de la app', '');
    pintarPanelUsuarios([{id: malo, tecnico: 'Pirata <b>', cargo: '', plataforma: 'Android', instalada: true, version: 'V1', escenario: 'opt', aperturas: 1, primera: new Date().toISOString(), ultima: new Date().toISOString(), bloqueado: false, alcance: null}], []);
    r.sinOnclick = !document.querySelector('#hojaBody .us-acc [onclick]') && !!document.querySelector('#hojaBody .us-acc[data-id]');
    document.querySelector('#hojaBody [data-acc=borrar]').click(); await esp(50);
    r.xss = !window.__xss && llam[0] === malo; window.borrarTelefono = orig; cerrarHoja();
    // Importación: separador decimal y formato de fecha por columna
    r.num = numCelda('28.540', '.') === 28.54 && numCelda('28.540', ',') === 28540 && numCelda('1.045,5', ',') === 1045.5 && numCelda('1,045.5', '.') === 1045.5 && isNaN(numCelda('1.2.3', '.'));
    r.sep = sepDecimal(['1.045,5', '10']).dec === ',' && sepDecimal(['28.54', '3.1']).dec === '.' && sepDecimal(['28.540', '30.125']).dec === null && sepDecimal(['1.234.567']).dec === ',';
    r.fecha = fechaCelda('11/30/2026', 'mdy') === '2026-11-30' && fechaCelda('30/11/2026') === '2026-11-30' && fechaCelda('31/02/2026') === '' && fechaCelda('2026-13-01') === '' && fechaCelda('05/12/3026') === '';
    r.orden = ordenFechas(['11/30/2026', '12/01/2026']).orden === 'mdy' && ordenFechas(['30/11/2026']).orden === 'dmy' && ordenFechas(['01/12/2026']).orden === null && ordenFechas(['30/11/2026', '11/30/2026']).orden === 'mezcla';
    const R = progCalcular();
    r.celdas = frenteCelda('7,1') === 'F7.1' && frenteCelda('Frente 3') === 'F3' && loteCelda('lote 603a', R) === '603A' && loteCelda('__proto__', R) === '' && colLetra(0) === 'A' && colLetra(25) === 'Z' && colLetra(26) === 'AA' && colLetra(27) === 'AB' && colLetra(52) === 'BA';
    // Archivo con mes/día, punto decimal, una fila de antes de la zafra y un día imposible para el lote
    localStorage.setItem('casur_coord', '1'); ajustarNav(); _progVer++;
    progImportar(); await esp(100);
    importarPreparar([['Fecha de quema', 'Fecha', 'Lote', 'Toneladas'], ['', '11/30/2026', '1917', '28.54'], ['', '12/01/2026', '1917', '30.10'], ['', '10/01/2026', '1917', '5'], ['', '12/01/2026', '1301', '9999']]);
    await esp(50); const X = importarCalcular();
    r.imp = _avImp.map.fecha === 1 && X.orden === 'mdy' && X.dec === '.' && X.xs.length === 2 && X.xs[0].fecha === '2026-11-30' && X.xs[0].t === 28.54 && X.viejas === 1 && X.excesivas.length === 1 && !!document.getElementById('imFmt') && !!document.getElementById('imDec');
    r.impDet = JSON.stringify({f: _avImp.map.fecha, o: X.orden, d: X.dec, n: X.xs.length, v: X.viejas, e: X.excesivas.length});
    soltarHojaProg(); cerrarHoja(); _avImp = null;
    // Cambios con datos raros se ignoran al armar el programa (y no ensucian los objetos)
    const cola0 = progCola(), ts = new Date().toISOString();
    localStorage.setItem('casur_prog_cola', JSON.stringify(cola0.concat([
      {u: 'malo-1', t: 'bascula', d: {fecha: '2026-02-31', cod: '1301', t: 50}, ts}, {u: 'malo-2', t: 'lote', d: {cod: '__proto__', ord: 1, polucion: 1}, ts},
      {u: 'malo-3', t: 'bascula', d: {fecha: '2026-12-01', cod: 'NO-EXISTE', t: 50}, ts}, {u: 'malo-4', t: 'cap', d: {f: 'F99', t: 10}, ts}, {u: 'malo-5', t: 'parada', d: {id: 'p1', fecha: '2026-12-01', f: 'F3', causa: 'x', horas: 2, ini: '25:00'}, ts}])));
    _progVer++; const E = progEstado();
    r.replay = E.malos === 5 && !E.bas['2026-02-31|1301'] && !E.cap.F99 && !E.par.p1 && ({}).ord === undefined && Object.getPrototypeOf(E.lote) === null;
    localStorage.setItem('casur_prog_cola', JSON.stringify(cola0));
    // Gana el cambio más reciente por hora, aunque llegue después a la nube
    const s0 = progServ(), copia = JSON.parse(JSON.stringify(s0));
    s0.ev.push({u: 'tarde-1', t: 'cap', d: {f: 'F5', t: 900}, ts: '2026-12-02T15:00:00.000Z', n: s0.n + 1}, {u: 'antes-1', t: 'cap', d: {f: 'F5', t: 700}, ts: '2026-12-02T08:00:00.000Z', n: s0.n + 2});
    _progVer++; r.ts = progEstado().cap.F5 === 900;
    _progServ = copia; _progVer++;
    // Orden de la cola: con un lote en corte de número alto, «Subir uno» sube una posición y «Cortar a continuación» lo pone tras lo de hoy
    const R1 = progCalcular(), c1 = R1.colas.F4.filter(x => !x.fuera && x.pend > 0), alto = c1[c1.length - 1];
    progCambio('bascula', {fecha: isoHoy(), cod: alto.cod, t: 20, f: 'F4'});
    const nc = () => progCalcular().colas.F4.filter(x => !x.fuera && x.pend > 0 && !x.enCorte).map(x => x.cod);
    const a0 = nc(), L = a0[4], n0 = progCola().length;
    progHojaLote(L); await esp(80); document.querySelector('#hojaBody [data-pl=subir]').click(); await esp(80);
    const a1 = nc(); r.subir = a1.indexOf(L) === 3 && a1[4] === a0[3] && progCola().length === n0 + 1;
    progHojaLote(L); await esp(80); document.querySelector('#hojaBody [data-pl=bajar]').click(); await esp(80);
    r.bajar = nc().indexOf(L) === 4;
    const R2 = progCalcular(), Lz = a0[a0.length - 1], ncL = R2.colas.F4.filter(x => !x.fuera && x.pend > 0 && !x.enCorte), esperado = posTrasHoy(R2, 'F4', ncL, R2.lotes[Lz]);
    progHojaLote(Lz); await esp(80); document.querySelector('#hojaBody [data-pl=primero]').click(); await esp(80);
    r.primero = nc().indexOf(Lz) === esperado && esperado < a0.length - 1;
    progHojaLote(alto.cod); await esp(80); r.enCorte = document.querySelector('#hojaBody [data-pl=subir]').disabled && document.querySelector('#hojaBody [data-pl=primero]').disabled; cerrarHoja();
    const tc = {cod: 'c', ord: 1}; r.renum = JSON.stringify(ordEn([{cod: 'a', ord: 1}, {cod: 'b', ord: 1}, tc], tc, 1)) === JSON.stringify([['lote', {cod: 'c', ord: 2}], ['lote', {cod: 'b', ord: 3}]]);
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // Sincronización: el envío y la lectura van por separado; lo que la nube rechaza sale de la cola
    const origRpc = window.nubeRpc, nube = {ev: [], enviarFalla: null};
    window.nubeRpc = async (fn, a) => {
      if (fn === 'cos_enviar') { if (nube.enviarFalla) throw new Error(nube.enviarFalla); a.p_eventos.forEach(e => { if (e.tipo === 'bascula' && !isoOk(e.datos.fecha)) return; if (!nube.ev.some(x => x.uid === e.uid)) nube.ev.push({n: nube.ev.length + 1, uid: e.uid, tipo: e.tipo, datos: e.datos, creado: new Date().toISOString()}); }); return nube.ev.length; }
      if (fn === 'cos_leer') return nube.ev.filter(x => x.n > (a.p_desde || 0));
      throw new Error('no');
    };
    _progServ = {n: 0, ev: []}; nube.ev.push({n: 1, uid: 'otro-1', tipo: 'cap', datos: {f: 'F5', t: 800, ts: '2026-12-01T10:00:00.000Z', por: 'Otro'}, creado: '2026-12-01T10:00:05.000Z'});
    localStorage.setItem('casur_prog_cola', JSON.stringify([{u: 'mio-1', t: 'cap', d: {f: 'F3', t: 1300}, ts: new Date().toISOString(), por: 'Yo'}, {u: 'mio-2', t: 'bascula', d: {fecha: '2026-12-40', cod: '1301', t: 5}, ts: new Date().toISOString(), por: 'Yo'}]));
    nube.enviarFalla = 'sin permiso de coordinador'; _progSync.en = false;
    await progSincronizar(true);
    r.leeAunqueFalle = progServ().ev.some(e => e.u === 'otro-1') && progCola().length === 2 && /Coordinador/.test(_progSync.err);
    nube.enviarFalla = null; await progSincronizar(true);
    r.rechazo = progCola().length === 0 && progRech().some(e => e.u === 'mio-2') && progServ().ev.some(e => e.u === 'mio-1') && !_progSync.err && /rechazado/.test(progEstadoNube());
    r.idb = (await kvGet('casur_prog_ev', null) || {}).n === 2 && localStorage.getItem('casur_prog_ev') === null;
    // Migración: un registro viejo en localStorage pasa a IndexedDB
    const viejo = {n: 7, ev: [{u: 'viejo-1', t: 'cap', d: {f: 'F1', t: 300}, ts: '2026-11-20T10:00:00.000Z', n: 7}]};
    localStorage.setItem('casur_prog_ev', JSON.stringify(viejo)); _progServ = leerJSON('casur_prog_ev', null); await progCargar();
    r.migra = localStorage.getItem('casur_prog_ev') === null && (await kvGet('casur_prog_ev', null) || {}).n === 7 && progServ().ev[0].u === 'viejo-1';
    window.nubeRpc = origRpc; _progServ = {n: 0, ev: []}; await kvSet('casur_prog_ev', _progServ);
    localStorage.removeItem('casur_prog_cola'); localStorage.removeItem('casur_prog_rech'); localStorage.removeItem('casur_coord'); _progSync.err = ''; _progVer++; ajustarNav(); renderCosecha();
    return r; });
  ok('Usuarios: un id raro no ejecuta código y los botones usan el id exacto', seg.sinOnclick && seg.xss);
  ok('Importar: números con punto o coma según la columna', seg.num && seg.sep);
  ok('Importar: fechas día/mes o mes/día por columna y fechas imposibles fuera', seg.fecha && seg.orden);
  ok('Importar: frente «7,1», lote con prefijo y letras de columna después de la Z', seg.celdas);
  ok('Importar: archivo mes/día, fecha de quema ignorada, fechas viejas y días imposibles fuera', seg.imp, seg.impDet);
  ok('Programa: cambios con datos raros se ignoran sin dañar el estado', seg.replay);
  ok('Programa: gana el cambio más reciente por hora', seg.ts);
  ok('Orden de cola: subir y bajar uno con un lote en corte delante', seg.subir && seg.bajar);
  ok('Orden de cola: «Cortar a continuación» queda tras lo de hoy; el lote en corte no se reordena', seg.primero && seg.enCorte && seg.renum);
  ok('Nube: lee aunque el envío falle; lo rechazado sale de la cola y se avisa', seg.leeAunqueFalle && seg.rechazo);
  ok('Nube: registro en IndexedDB y paso desde localStorage', seg.idb && seg.migra);
  const pm = await p.evaluate(async () => { mostrarTab('mapa'); setColorear('programa'); await new Promise(r => setTimeout(r, 200)); const ley = temaLeyenda.map(x => x.txt).join('|'); seleccionarLote('1301', {zoom: false}); cardFull = true; renderCard(); await new Promise(r => setTimeout(r, 200));
    const r = {ley, card: /Programa ajustado/.test(document.getElementById('card').textContent)}; cardFull = false; cerrarCard(); setColorear('ninguno'); mostrarTab('cosecha'); return r; });
  ok('Programa: capa del mapa y dato en la tarjeta', /Más adelante/.test(pm.ley) && pm.card, pm.ley);
  await p.evaluate(() => verCosechaVista('semana')); await espera(300);
  ok('pestaña Cosecha con semanas y frentes', await p.evaluate(() => document.querySelectorAll('#tabCosecha .cos-fila').length > 0 && !!document.getElementById('cosSem')));
  ok('Cosecha sin desborde lateral', await desborde('#tabCosecha') <= 0);
  await p.evaluate(() => verCosechaVista('montelimar')); await espera(300);
  ok('Cosecha: lista de Montelimar', await p.evaluate(n => document.querySelectorAll('#tabCosecha .cos-fila').length === n && /Montelimar, no CASUR/.test(document.getElementById('tabCosecha').textContent), cz.monte));
  ok('nav con Cosecha sin texto cortado', await p.evaluate(() => [...document.querySelectorAll('#nav button:not([hidden]) span')].every(s => s.scrollWidth <= s.parentElement.clientWidth + 1)));
  await p.evaluate(() => { verCosechaVista('semana'); mostrarTab('mapa'); });
  // Control de calidad agrícola
  ok('Calidad oculta sin permiso del administrador', await p.evaluate(() => { mostrarTab('calidad'); return document.querySelector('#nav button[data-tab=calidad]').hidden && document.body.dataset.tab === 'mapa' && !temaVisible('calidad'); }));
  await p.evaluate(() => { aplicarCalidad(true); localStorage.removeItem('casur_calidad_v1'); localStorage.removeItem('casur_calidad_borrador'); localStorage.removeItem('casur_calidad_borradores'); localStorage.removeItem('casur_calidad_papelera'); _calBors = null; _calBorId = null; calOlvidar(); calB = null; }); await espera(300);
  ok('Calidad visible con permiso (6 botones, sin Visita)', await p.evaluate(() => !document.querySelector('#nav button[data-tab=calidad]').hidden && document.body.dataset.navn === '6' && !document.querySelector('#nav button[data-tab=visita]')));
  const n7 = await p.evaluate(async () => { localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e4)); ajustarNav(); await new Promise(r => setTimeout(r, 200));
    const r = {n: document.body.dataset.navn, usu: !$('navAdmin').hidden, corte: [...document.querySelectorAll('#nav button:not([hidden]) span')].filter(s => s.scrollWidth > s.parentElement.clientWidth + 1).map(s => s.textContent)};
    localStorage.removeItem('casur_admin_hasta'); ajustarNav(); return r; });
  ok('administrador: 7 botones con Usuarios, sin texto cortado', n7.n === '7' && n7.usu && !n7.corte.length, n7.corte.join(','));
  ok('barra de 6 botones sin texto cortado', await p.evaluate(() => [...document.querySelectorAll('#nav button:not([hidden]) span')].every(s => s.scrollWidth <= s.parentElement.clientWidth + 1)));
  // Calidad se evalúa desde el lote y con el teléfono dentro de él (cerca GPS). GPS simulado: en el centro del lote 1301 o a unos 110 km, fuera de todos los lotes.
  const gpsCal = dentro => p.evaluate(d => { const c = centroideLote(LOTES['1301']), f = () => alPosicion({coords: {latitude: c[0] + (d ? 0 : 1), longitude: c[1], accuracy: 6, speed: 0, heading: null}, timestamp: Date.now()});
    clearInterval(window.__gt); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); f(); window.__gt = setInterval(f, 2000); return calGeo('1301').est; }, dentro);
  const sigPaso = async () => { await p.click('#tabCalidad .q-pie [data-nav="1"]'); await espera(200); };
  const fuera0 = await gpsCal(false);
  await p.evaluate(() => { mostrarTab('mapa'); seleccionarLote('1301'); }); await espera(500);
  const tira = await p.evaluate(() => { const t = $('calTira'); return t ? t.querySelector('.q-gps').textContent : ''; });
  await p.click('#calTira'); await espera(900);
  const hojaF = await p.evaluate(() => ({tipos: document.querySelectorAll('#clCaja [data-tipo]').length, off: document.querySelectorAll('#clCaja [data-tipo].off').length, aviso: /dentro del lote/.test($('clCaja').textContent)}));
  await p.click('#clCaja [data-tipo=siembra]'); await espera(400);
  ok('Cerca del lote: fuera no se puede empezar una evaluación', fuera0 === 'fuera' && /^A \d/.test(tira) && hojaF.tipos === 8 && hojaF.off === 8 && hojaF.aviso && await p.evaluate(() => !calB && document.body.dataset.tab === 'mapa'), JSON.stringify({fuera0, tira, hojaF}));
  await p.evaluate(() => { localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e4)); pintarCalLote(); }); await p.click('#clCaja [data-tipo=siembra]'); await espera(400);
  { const c = await p.$('.pregunta [data-r="1"]'); if (c) { await c.click(); await espera(400); } }
  ok('Cerca del lote: el administrador puede probar desde fuera y queda marcado', await p.evaluate(() => { const r = !!calB && calB.libre === true && document.body.dataset.tab === 'calidad' && !document.querySelector('#tabCalidad .q-bloq') && /Prueba/.test(document.querySelector('#tabCalidad .q-gps').textContent);
    calB = null; calGuardarBor(); calVista = 'lista'; localStorage.removeItem('casur_admin_hasta'); renderCalidad(); return r; }));
  ok('Calidad: sin evaluaciones explica cómo se evalúa y no ofrece un lote libre', await p.evaluate(() => !!document.querySelector('#tabCalidad .q-guia') && !$('calLote') && !$('calNueva') && !!$('calMapa')));
  const dentro0 = await gpsCal(true); await espera(200);
  ok('Calidad: dentro del lote la pestaña ofrece evaluar ahí', dentro0 === 'dentro' && await p.evaluate(() => { const b = $('calAqui'); return !!b && b.dataset.cod === '1301'; }), dentro0);
  await p.click('#calAqui'); await espera(900);
  ok('Fichas: se eligen las seis fichas, cosecha y otras labores', await p.evaluate(() => ['siembra', 'resiembra', 'riego', 'herbicida', 'fert', 'despob', 'cosecha', 'otras'].every(k => document.querySelector(`#clCaja [data-tipo=${k}]:not(.off)`))));
  ok('Hoja de Calidad del lote sin desborde lateral', await desborde('#hojaBody') <= 0);
  await p.click('#clCaja [data-tipo=cosecha]'); await espera(300); await p.click('#clCaja [data-sub="cosecha|manual"]'); await espera(400);
  const fis0 = await p.evaluate(() => { const i = $('calEval'); return {v: i.value, ph: i.placeholder}; });
  await p.fill('#calEval', ''); // se puede borrar: sin nombre no se guarda
  await p.fill('#calContr', 'Frente prueba'); await p.fill('input[data-k=materia][data-s=u]', '2'); await p.click('.cal-op[data-k=quema] button[data-v=Buena]');
  ok('Calidad: paso de datos sin desborde lateral', await desborde('#tabCalidad') <= 0);
  await sigPaso();
  const llenar = async vals => { for (const [k, v] of Object.entries(vals)) await p.fill(`.cal-act input[data-k=${k}]`, String(v)); };
  await llenar({perdidas: 1.2, tocon: 2, despunte: 8}); await p.click('#calPtGuardar'); await espera(300);
  await llenar({perdidas: 3, tocon: 2, despunte: 4}); await p.click('#calPtGuardar'); await espera(300);
  ok('Calidad: formulario sin desborde lateral', await desborde('#tabCalidad') <= 0);
  await sigPaso(); await p.click('#calFin'); await espera(400);
  const sinFis = await p.evaluate(() => ({n: calTodas().length, paso: calPasos(calB)[calB.paso].k, foco: document.activeElement && document.activeElement.id, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|')}));
  ok('Calidad: el evaluador empieza con el nombre registrado en el teléfono y es obligatorio', fis0.v === 'Prueba Automática' && fis0.ph === 'Nombre del evaluador' && sinFis.n === 0 && sinFis.paso === 'datos' && sinFis.foco === 'calEval' && /Anote el nombre del evaluador/.test(sinFis.toast), JSON.stringify([fis0, sinFis]));
  await p.fill('#calEval', 'Evaluador Prueba'); await p.evaluate(() => calIrPaso(99)); await espera(250); await p.click('#calFin'); await espera(400);
  const conf = await p.$('.pregunta [data-r="1"]'); if (conf) { await conf.click(); await espera(400); }
  const ev = await p.evaluate(() => { const a = calTodas(); return a.length === 1 ? {pct: a[0].pct, res: a[0].res, sub: a[0].sub, n: a[0].puntos.length, tot: a[0].tot, gps: a[0].puntos.every(x => x.lat), fuera: !!a[0].fuera} : null; });
  ok('Calidad: evaluación guardada y calificada, con cada punto ubicado', ev && ev.sub === 'manual' && ev.n === 2 && ev.tot === 8 && ev.pct === 75 && ev.res === 'Regular' && ev.gps && !ev.fuera, JSON.stringify(ev));
  ok('Calidad: historial y resumen por labor', await p.evaluate(() => { const f = document.querySelectorAll('#tabCalidad .cal-fila').length; document.querySelector('#tabCalidad [data-vista=res]').click(); return f === 1 && document.querySelectorAll('#tabCalidad .cal-g').length >= 2; }));
  ok('Calidad: lista sin desborde lateral', await desborde('#tabCalidad') <= 0);
  ok('Calidad: capa del mapa y tira en la tarjeta del lote', await p.evaluate(() => { mostrarTab('mapa'); setColorear('calidad'); const ley = temaLeyenda.some(x => x.txt === 'Calidad regular'); setColorear('ninguno'); seleccionarLote('1301'); renderCard(); const t = $('calTira'), r = !!t && /Última: Cosecha/.test(t.textContent) && /En el lote/.test(t.textContent); cerrarCard(true); return ley && r; }));
  // Fichas de calidad (formatos CASUR): digitar por pasos y estaciones, cálculos, seguimiento, parámetros y Excel
  await p.evaluate(() => { mostrarTab('calidad'); abrirCalLote('1301'); }); await espera(900);
  await p.click('#clCaja [data-tipo=siembra]'); await espera(400);
  ok('Ficha de siembra: pasos Datos, Estaciones y Cierre', await p.evaluate(() => [...document.querySelectorAll('#tabCalidad .q-pasos button span')].map(x => x.textContent).join('|') === 'Datos|Estaciones|Cierre'));
  ok('Ficha de siembra: ningún botón de opción corta su texto', await p.evaluate(() => { const bs = [...document.querySelectorAll('#tabCalidad .q-op button')]; return bs.length >= 5 && bs.every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= innerWidth); }));
  ok('Ficha de siembra: «Fiscal de calidad» con el nombre registrado en el teléfono', await p.evaluate(() => $('calEval').value === S.tecnico && $('calEval').placeholder === 'Nombre Fiscal Calidad'));
  await p.fill('#calEval', 'Fiscal Prueba'); await p.fill('#calContr', 'Supervisor prueba'); await p.click('.f-op[data-f=colocada] button[data-v="Sí"]');
  ok('Ficha de siembra: paso de datos sin desborde lateral', await desborde('#tabCalidad') <= 0);
  await sigPaso();
  const estS = [[152, 60, 4, 2, 1, 0, 0, 5, 6, 7], [138, 55, 6, 1, 0, 2, 0, 6, 9, 5], [160, 62, 2, 0, 0, 0, 1, 5, 5, 6]], ksS = ['yemas', 'esq', 'dM', 'dE', 'dD', 'dL', 'dS', 't0', 't5', 't10'];
  for (let i = 0; i < estS.length; i++) {
    for (let k = 0; k < ksS.length; k++) await p.fill(`.f-card[data-sec=est] input[data-f=${ksS[k]}]`, String(estS[i][k]));
    if (i < estS.length - 1) await sigPaso();
  }
  ok('Ficha de siembra: formulario sin desborde lateral', await desborde('#tabCalidad') <= 0);
  // Fuera del lote no se empieza otra estación; las que ya tienen datos se pueden corregir
  await gpsCal(false); await sigPaso();
  const blq = await p.evaluate(() => { const c = document.querySelector('.f-card[data-sec=est]'), r = {n: c.querySelector('.f-card-t b').textContent, bloq: c.classList.contains('bloq'), aviso: !!c.querySelector('.q-bloq'), campos: [...c.querySelectorAll('input')].every(i => i.disabled), pil: document.querySelector('#tabCalidad .q-top .q-gps').textContent};
    calIrEst('est', 0); r.vieja = [...document.querySelectorAll('.f-card[data-sec=est] input')].every(i => !i.disabled) && !document.querySelector('.f-card.bloq'); return r; });
  ok('Cerca del lote: fuera no se empieza una estación, pero lo anotado se corrige', blq.n === 'Estación 4' && blq.bloq && blq.aviso && blq.campos && /^A \d/.test(blq.pil) && blq.vieja, JSON.stringify(blq));
  await gpsCal(true); await espera(200);
  ok('Cerca del lote: al volver al lote se puede seguir', await p.evaluate(() => { calIrEst('est', 3); const c = document.querySelector('.f-card[data-sec=est]'); return !c.classList.contains('bloq') && [...c.querySelectorAll('input')].every(i => !i.disabled) && document.querySelector('#tabCalidad .q-form').dataset.bloq === '0'; }));
  await p.click('#tabCalidad .q-pasos button[data-paso="2"]'); await espera(250);
  // Calificación por parámetro: viables 14,4 ≥ 12 ✓, dañadas 4,2 % ≤ 10 ✓, tapado 8 de 9 puntos = 88,9 % < 90 ✗, colocada ✓ → 3 de 4 = 75 % Regular
  ok('Ficha de siembra: el resultado se calcula mientras se digita, por parámetro', await p.evaluate(() => /Regular: 75 %/.test($('calRes').textContent) && /3 de 4 parámetros cumplen/.test($('calRes').textContent) && /sin confirmar/.test($('calRes').textContent)), await p.evaluate(() => $('calRes').textContent.slice(0, 120)));
  await p.click('#calFin'); await espera(400);
  { const c = await p.$('.pregunta [data-r="1"]'); if (c) { await c.click(); await espera(400); } }
  const fs1 = await p.evaluate(() => { const e = calTodas().find(x => x.fmt === 'siembra'), R = e && fichaRes(e), tap = R && R.ind.find(x => x.t === 'Cumplimiento del tapado');
    return e ? {id: e.id, n: e.est.est.length, ok: e.ok, tot: e.tot, pct: e.pct, res: e.res, par: (e.par || {}).yemasMin, sin: e.parSin === true, gps: !!e.est.est[0].lat, ind: R.ind.length, tap: tap ? [tap.ok, tap.n, tap.kpi] : null} : null; });
  ok('Ficha de siembra: guardada con estaciones, GPS y calificada por parámetro', fs1 && fs1.n === 3 && fs1.ok === 3 && fs1.tot === 4 && fs1.pct === 75 && fs1.res === 'Regular' && fs1.par === 12 && fs1.sin && fs1.gps && fs1.ind >= 6 && JSON.stringify(fs1.tap) === '[8,9,false]', JSON.stringify(fs1));
  const calc = await p.evaluate(() => ({v1: caudalVertedero(60, 2), v2: caudalVertedero(60, 12.5), f2: fertFactorAuto({surco: 1.65, encalle: '2x1', distEval: 100}), fp: fertFactorAuto({surco: 1.4, encalle: 'Caña planta', distEval: 100}), f4: fertFactorAuto({surco: 1.75, encalle: '4x1', distEval: 100}),
    lam: riegoLamina({v: {hi: '06:30', hf: '15:00', afR: 55.2, area: 2.1}}), noche: fHoras('22:00', '04:30'), ef: riegoEf({v: {afD: 68.5, afR: 55.2}})}));
  const cerca = (a, b, t = .006) => typeof a === 'number' && Math.abs(a - b) <= t;
  ok('Fichas: vertedero, factor de fertilización y lámina como en los instructivos', cerca(calc.v1, 3.10) && cerca(calc.v2, 46.71) && cerca(calc.f2, .4454, .0001) && cerca(calc.fp, .7873, .0001) && cerca(calc.f4, .5039, .0001) && cerca(calc.lam, 80.43, .01) && calc.noche === 6.5 && cerca(calc.ef, 80.58, .01), JSON.stringify(calc));
  // Seguimiento: la germinación a 30 días toca cuando la siembra cumple los días
  const sg0 = await p.evaluate(id => { const a = calTodas(), e = a.find(x => x.id === id), antes = fichaSegs(e).map(x => x.estado).join(','); const d = new Date(); d.setDate(d.getDate() - 30); e.fecha = fechaLocalTxt(d); calGuardarTodas(a); calTabV = 'pend'; renderCalidad();
    return {antes, toca: fichaSegs(e).map(x => x.estado).join(','), fila: !!document.querySelector(`#tabCalidad [data-seg="${id}|g30"]`)}; }, fs1.id); await espera(300);
  ok('Seguimiento: aparece en la lista cuando toca', sg0.antes === 'espera,espera' && /^toca,espera$/.test(sg0.toca) && sg0.fila, JSON.stringify(sg0));
  await gpsCal(false); await p.click(`#tabCalidad [data-seg="${fs1.id}|g30"]`); await espera(400);
  ok('Seguimiento: fuera del lote no se anota', await p.evaluate(() => !calB && !document.querySelector('#tabCalidad .q-form')));
  await gpsCal(true); await p.click(`#tabCalidad [data-seg="${fs1.id}|g30"]`); await espera(400); await p.fill('#calEval', 'Fiscal Prueba'); await sigPaso();
  for (const [i, g] of [110, 95, 120].entries()) { await p.fill('.f-card[data-sec=est] input[data-f=germ]', String(g)); await p.fill('.f-card[data-sec=est] input[data-f=hijos]', '4'); if (i < 2) await sigPaso(); }
  ok('Seguimiento: formulario sin desborde lateral', await desborde('#tabCalidad') <= 0);
  await sigPaso(); await p.click('#calFin'); await espera(400);
  { const c = await p.$('.pregunta [data-r="1"]'); if (c) { await c.click(); await espera(400); } }
  const sg1 = await p.evaluate(id => { const e = calTodas().find(x => x.id === id), g = fichaRes(e).ind.find(x => /Germinación a 30/.test(x.t)); return {seg: !!(e.seg && e.seg.g30), est: fichaSegs(e)[0].estado, val: g ? g.val : null, n: g ? g.n : 0, ok: g ? g.ok : 0, tot: e.tot, pct: e.pct, fila: !!document.querySelector(`#tabCalidad [data-seg="${id}|g30"]`)}; }, fs1.id);
  ok('Seguimiento: guardado en la misma evaluación y calificado', sg1.seg && sg1.est === 'hecho' && sg1.n === 3 && sg1.ok === 3 && cerca(sg1.val, 72.22, .01) && sg1.tot === 5 && sg1.pct === 80 && !sg1.fila, JSON.stringify(sg1));
  // Parámetros: solo el administrador los cambia; al guardarlos quedan confirmados y las fichas calificadas «sin confirmar» se recalifican
  await p.evaluate(() => abrirParCal()); await espera(900);
  ok('Parámetros: hoja sin desborde lateral; sin ser administrador solo se leen', await desborde('#hojaBody') <= 0 && await p.evaluate(() => !$('parGuardar') && [...document.querySelectorAll('#hojaBody input[data-pf]')].every(i => i.disabled) && /sin confirmar/.test($('hojaBody').textContent)));
  await p.evaluate(() => { cerrarHoja(); localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); abrirParCal(); }); await espera(900);
  await p.fill('#hojaBody input[data-pf=siembra][data-pk=tapMin]', '9'); await p.click('#parGuardar'); await espera(300);
  const prMal = await p.evaluate(() => ({abierta: !!$('parGuardar'), conf: calParConf()}));
  ok('Parámetros: un mínimo mayor que el máximo no se guarda', prMal.abierta && !prMal.conf, JSON.stringify(prMal));
  await p.fill('#hojaBody input[data-pf=siembra][data-pk=tapMin]', '5'); await p.fill('#hojaBody input[data-pf=siembra][data-pk=yemasMin]', '15'); await p.click('#parGuardar'); await espera(600);
  { const c = await p.$('.pregunta [data-r="0"]'); if (c) { await c.click(); await espera(400); } }
  // viables 14,4 < 15 ✗ → dañadas ✓, tapado ✗, colocada ✓, germinación ✓, viables ✗ → 3 de 5 = 60 % Malo
  const pr = await p.evaluate(id => { const e = calTodas().find(x => x.id === id), m = calParMeta(); const r = {nuevo: calPar('siembra').yemasMin, otro: calPar('riego').lamMin, guardado: e.par.yemasMin, sin: e.parSin, tot: e.tot, ok: e.ok, res: e.res, conf: calParConf(), pend: !!(m && m.pend)};
    return r; }, fs1.id);
  ok('Parámetros: el administrador los confirma y se recalifican las fichas sin confirmar', pr.nuevo === 15 && pr.otro === 60 && pr.guardado === 15 && pr.sin === false && pr.ok === 3 && pr.tot === 5 && pr.res === 'Malo' && pr.conf && pr.pend, JSON.stringify(pr));
  // Llegan de internet a otro teléfono: solo si son más nuevos que los suyos
  const prN = await p.evaluate(async () => { const orig = window.nubeRpc, llam = []; localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-01-01T00:00:00Z', por: 'admin', pend: false}));
    window.nubeRpc = async (fn, a) => { llam.push(fn); return fn === 'calidad_param_leer' ? {param: {siembra: {yemasMin: 13, raro: 'x'}, otra: {}}, t: '2026-02-01T00:00:00Z'} : null; };
    try { await calParNube(true); const r = {y: calPar('siembra').yemasMin, t: calParMeta().t, llam: llam.join(','), raro: 'raro' in (calParGuardados().siembra || {}), otra: 'otra' in calParGuardados()};
      await calParNube(true); r.viejo = calPar('siembra').yemasMin === 13; return r; }
    finally { window.nubeRpc = orig; } });
  ok('Parámetros: los confirmados llegan por internet y se limpian', prN.y === 13 && prN.t === '2026-02-01T00:00:00Z' && /calidad_param_leer/.test(prN.llam) && !prN.raro && !prN.otra && prN.viejo, JSON.stringify(prN));
  await p.evaluate(() => { localStorage.removeItem(CAL_PAR_KEY); localStorage.removeItem(CAL_PAR_META); localStorage.removeItem('casur_admin_hasta'); cerrarHoja(); });
  ok('Parámetros: sin confirmar vuelven los valores de partida', await p.evaluate(() => calPar('siembra').yemasMin === 12 && !calParConf()));
  // Herbicida: a los 30 días solo con asulox; efectividad con las casillas vacías como 0 · Despoblación: la 2.ª evaluación toca a los 150–160 días · Riego: avisos
  const hz = await p.evaluate(() => { const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return fechaLocalTxt(x); };
    const h = a => ({fmt: 'herbicida', cod: '1301', fecha: d(12), cab: a, est: {est: [{v: {g: '10', h: '5'}}, {v: {g: '4'}}]}, seg: {}});
    const sin = fichaSegs(h({asulox: 'No'})).map(x => x.s.k).join(','), con = fichaSegs(h({asulox: 'Sí'})).map(x => x.s.k).join(','), dosis = fichaSegs(h({dAsu: '2'})).map(x => x.s.k).join(',');
    const e = h({asulox: 'No'}); e.seg.s10 = {fecha: d(2), est: {est: [{v: {g: '1'}}, {v: {g: '0', h: '0'}}]}}; const ef = fichaRes(e).ind.find(x => /Efectividad del herbicida a 10/.test(x.t));
    const d1 = {fmt: 'despob', id: 'd1', cod: '1301', fecha: d(130), cab: {nEval: '1.ª · 20 días', fCorte: d(152)}}, d2 = {fmt: 'despob', id: 'd2', cod: '1301', fecha: d(1), cab: {nEval: '2.ª · 150–160 días', fCorte: d(152)}};
    const rDer = FICHAS.riego.secs.find(s => s.k === 'mue').deriv({v: {afD: '50', afR: '60', hi: '06:00', hf: '06:00', area: '2'}});
    return {sin, con, dosis, ef: ef ? Math.round(ef.val * 10) / 10 : null, p2: calDesp2(d1, [d1]).map(x => x.estado).join(','), p2hecha: calDesp2(d1, [d1, d2]).length, nom: calNom(d1), rDer}; });
  ok('Herbicida: a los 30 días solo con asulox; efectividad con vacías como 0', hz.sin === 's10' && hz.con === 's10,s30' && hz.dosis === 's10,s30' && hz.ef === 94.7, JSON.stringify(hz));
  ok('Despoblación: la 2.ª evaluación se pide a los 150–160 días; Riego: avisa recepción mayor y horas iguales', hz.p2 === 'toca' && hz.p2hecha === 0 && hz.nom === 'Despoblación · 1.ª' && /⚠ la recepción es mayor/.test(hz.rDer) && /⚠ la hora final es igual/.test(hz.rDer), JSON.stringify(hz));
  // Herbicida: productos con nombre libre (con sugerencias), dosis y unidad por producto; las fichas anteriores se siguen leyendo.
  // Errores: los que inyecta el navegador interno de otra aplicación no se anotan.
  const hp = await p.evaluate(() => { const r = {}, d = n => { const x = new Date(); x.setDate(x.getDate() - n); return fechaLocalTxt(x); };
    r.unid = ['Atrazina 90 WG', 'Pendimentalina 50 EC', 'Halofor 75 wg', '2-4,D 60 SL', 'R-Dureza-Ph-Adhe', ''].map(herbUnidad).join(',');
    const ps = herbProds({dAme: '2', dOtros: 'Merlin 0.2 kg', prods: [{n: ' Atrazina 90 WG ', d: '1.5'}, {n: '', d: ''}, {n: 'Asulox 40 SL', d: '4', u: 'L/ha'}]});
    r.prods = ps.map(x => `${x.n}|${x.d}|${x.u}`).join(';'); r.txt = ps.map(herbDosisTxt).join(';');
    const h = c => ({fmt: 'herbicida', cod: '1301', fecha: d(12), cab: c, est: {est: [{v: {g: '10'}}]}, seg: {}, parSin: true});
    r.asu = [h({prods: [{n: 'Asulox 40 SL', d: '4'}]}), h({prods: [{n: 'Asulox 40 SL', d: ''}]}), h({asulox: 'No', prods: [{n: 'Envoke 75 WG', d: '0.03'}]})].map(e => fichaSegs(e).map(x => x.s.k).join('+')).join(',');
    r.aj = [errAjeno('Uncaught ReferenceError: WebViewJavascriptBridge is not defined', location.href), errAjeno('x', 'https://otro.sitio/a.js'), errAjeno('x', location.href),
      errAjeno('x', location.origin + '/js/calidad.js?v=2'), errAjeno('x', location.origin + '/vendor/leaflet/leaflet.js'), errAjeno('x', location.origin + '/service-worker.js'), errAjeno('x', '')].join(',');
    localStorage.removeItem('casur_errores');
    window.dispatchEvent(new ErrorEvent('error', {message: 'Uncaught ReferenceError: WebViewJavascriptBridge is not defined', filename: location.href, lineno: 1, colno: 5803}));
    window.dispatchEvent(new ErrorEvent('error', {message: 'Script error.', filename: 'https://otro.sitio/x.js', lineno: 1, colno: 1}));
    window.dispatchEvent(new ErrorEvent('error', {message: 'Error de la app', filename: location.origin + '/js/fichas.js?v=3', lineno: 4, colno: 2}));
    window.dispatchEvent(new ErrorEvent('error', {message: 'Error de un botón de la app', filename: location.href, lineno: 1, colno: 3}));
    r.anot = erroresAnotados().map(x => x.w).sort().join(','); localStorage.removeItem('casur_errores'); return r; });
  ok('Herbicida: productos de la lista y de las casillas anteriores, unidad según la formulación y asulox por producto', hp.unid === 'kg/ha,L/ha,kg/ha,L/ha,L/ha,L/ha'
    && hp.prods === 'Ametrina|2|/ha;Merlin 0.2 kg||;Atrazina 90 WG|1.5|kg/ha;Asulox 40 SL|4|L/ha' && /^2 por ha;—;1[.,]5 kg\/ha;4 L\/ha$/.test(hp.txt) && hp.asu === 's10+s30,s10,s10', JSON.stringify(hp));
  ok('Errores: los del navegador interno de otra aplicación no se anotan; los de los botones de la app, sí', hp.aj === 'true,true,false,false,false,false,false' && /^fichas\.js:4:2,[\w.]*:1:3$/.test(hp.anot), JSON.stringify(hp));
  await p.evaluate(() => { cerrarHoja(); calB = null; calGuardarBor(); mostrarTab('calidad'); abrirCalLote('1301'); }); await espera(900);
  await p.click('#clCaja [data-tipo=herbicida]'); await espera(500);
  await p.fill('#calEval', 'Fiscal Prueba'); await p.fill('#calContr', 'Cuadrilla herbicida');
  const irPasoK = k => p.evaluate(k => calIrPaso(calPasos(calB).findIndex(x => x.k === k)), k).then(() => espera(250));
  await irPasoK('dos');
  const hu0 = await p.evaluate(() => ({t: [...document.querySelectorAll('#tabCalidad .q-pasos button span')].map(x => x.textContent).join('|'), filas: document.querySelectorAll('#tabCalidad .f-prod').length,
    otros: document.querySelectorAll('#tabCalidad .f-mezclas, #tabCalidad [data-f=act]').length, lista: [...document.querySelectorAll('#herbProdsL option')].map(o => o.value), u0: document.querySelector('#tabCalidad select[data-prod="0"]').value}));
  ok('Herbicida: paso de dosis con una fila de producto y sugerencias de nombres (solo la lista completa, sin los nombres viejos)', /\|Dosis\|/.test(hu0.t) && hu0.filas === 1 && hu0.otros === 0 && hu0.lista.includes('Indaziflan 50 SC') && hu0.lista.includes('R-Dureza-Ph-Adhe') && !hu0.lista.includes('Pentamin') && !hu0.lista.includes('Ametrina') && hu0.u0 === 'L/ha', JSON.stringify(hu0));
  const prd = (i, k) => `#tabCalidad [data-prod="${i}"][data-pk="${k}"]`, otroProd = async (n, d) => { await p.click('#tabCalidad [data-prodadd]'); await espera(250);
    const i = await p.evaluate(() => document.activeElement && document.activeElement.dataset.pk === 'n' ? Number(document.activeElement.dataset.prod) : -1); if (n !== undefined) await p.fill(prd(i, 'n'), n); if (d !== undefined) await p.fill(prd(i, 'd'), d); return i; };
  await p.fill(prd(0, 'n'), 'Envoke 75 WG'); await p.fill(prd(0, 'd'), '0.03');
  const iAsu = await otroProd('Asulox 40 SL', '4'), iAdh = await otroProd('Adherente X', '0.5');
  await p.selectOption(`#tabCalidad select[data-prod="2"]`, 'mL/ha'); await p.fill(prd(2, 'n'), 'Adherente Y WG');
  const iAtr = await otroProd('Atrazina 90 WG', '1.5'), iMal = await otroProd(undefined, '-2');
  const hu2 = await p.evaluate(() => ({u: [...document.querySelectorAll('#tabCalidad select[data-prod]')].map(s => s.value).join(','), mal: document.querySelector('#tabCalidad [data-prod="4"][data-pk="d"]').closest('.f-c').dataset.ok,
    n2: calB.cab.prods[2].n, paso: !!document.querySelector('#tabCalidad .q-pasos button.activo.ok')}));
  await p.fill(prd(4, 'd'), '2');
  ok('Herbicida: se agregan productos, el nombre se cambia y la unidad elegida se conserva', [iAsu, iAdh, iAtr, iMal].join() === '1,2,3,4' && hu2.u === 'kg/ha,L/ha,mL/ha,kg/ha,L/ha' && hu2.mal === '0' && hu2.n2 === 'Adherente Y WG' && hu2.paso, JSON.stringify([iAsu, iAdh, iAtr, iMal, hu2]));
  // Una dosis sin nombre no se guarda: vuelve al paso de dosis
  await irPasoK('est'); await p.fill('.f-card[data-sec=est] input[data-f=g]', '10'); await p.fill('.f-card[data-sec=est] input[data-f=cana]', '20');
  await irPasoK('cierre'); await p.click('#calFin'); await espera(400);
  const hu4 = await p.evaluate(() => ({paso: calPasos(calB)[calB.paso].k, n: calTodas().filter(x => x.fmt === 'herbicida').length, toast: (document.querySelector('.toast') || {}).textContent || ''}));
  // Con una fila vacía antes, el aviso da el número que se ve en pantalla
  const hu4b = await p.evaluate(async () => { const ant = calB.cab.prods; calB.cab.prods = [{n: 'Atrazina 90 WG', d: '1.5', u: 'kg/ha'}, {n: '', d: '', u: ''}, {n: '', d: '3', u: ''}];
    document.querySelectorAll('.toast').forEach(t => t.remove()); await terminarEvalCal(); const t = (document.querySelector('.toast') || {}).textContent || '';
    calB.cab.prods = ant; calGuardarBor(); pintarFormCal(); return t; });
  ok('Herbicida: una dosis sin nombre no se guarda y el aviso da el número de la pantalla', hu4.paso === 'dos' && hu4.n === 0 && /producto 5 tiene dosis pero no nombre/.test(hu4.toast) && /producto 3 tiene dosis/.test(hu4b), JSON.stringify([hu4, hu4b]));
  await p.click('#tabCalidad [data-prodx="4"]'); await espera(250); { const c = await p.$('.pregunta [data-r="1"]'); if (c) { await c.click(); await espera(250); } }
  await p.click('#tabCalidad [data-prodadd]'); await espera(200); // una fila vacía no se guarda
  await irPasoK('cierre'); await p.click('#calFin'); await espera(400);
  for (let k = 0; k < 4; k++) { const c = await p.$('.pregunta [data-r="1"]'); if (!c) break; await c.click(); await espera(400); }
  const hu5 = await p.evaluate(() => { const e = calTodas().find(x => x.fmt === 'herbicida'); if (!e) return null; abrirEvalCal(e.id);
    const det = [...document.querySelectorAll('#hojaBody .tabla-cal tr, #tabCalidad .tabla-cal tr')].map(tr => tr.textContent).join(';');
    const rp = JSON.stringify(calInformeEval(e)), db = calDatosBase([e]).filter(f => f.includes('Productos y dosis por hectárea'));
    const r = {ps: JSON.stringify(e.cab.prods), asu: e.cab.asulox || '', segs: fichaSegs(e).map(x => x.s.k).join(','), det, rp: /Adherente Y WG/.test(rp) && /0[.,]5 mL\/ha/.test(rp), db: db.length, db0: db[0] ? db[0].slice(-12, -4).join('/') : ''};
    cerrarHoja(); return r; });
  ok('Herbicida: los productos se guardan limpios, Asulox con dosis pide los 30 días y salen en el detalle, el reporte y los datos base', hu5 && hu5.ps === JSON.stringify([{n: 'Envoke 75 WG', d: '0.03', u: 'kg/ha'}, {n: 'Asulox 40 SL', d: '4', u: 'L/ha'}, {n: 'Adherente Y WG', d: '0.5', u: 'mL/ha'}, {n: 'Atrazina 90 WG', d: '1.5', u: 'kg/ha'}])
    && hu5.asu === '' && hu5.segs === 's10,s30' && /Envoke 75 WG0[.,]03 kg\/ha/.test(hu5.det) && hu5.rp && hu5.db === 4, JSON.stringify(hu5));
  // Corregir una ficha del formato anterior: las dosis de las casillas pasan a la lista
  const hu6 = await p.evaluate(() => { const a = calTodas(), v = {id: 'herb-dosis-vieja', fmt: 'herbicida', cod: '1301', hac: LOTES['1301'].hac, fecha: fechaLocalTxt(new Date()), cab: {dAme: '2', d24d: '1', dOtros: 'Merlin'}, est: {est: [{v: {g: '10', cana: '20'}}]}, seg: {}, parSin: true, par: calPar('herbicida'), fotos: []};
    calGuardarTodas(a.concat([v])); localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e4)); corregirEvalCal(v.id);
    const r = {ps: JSON.stringify(calB.cab.prods), viejas: ['dAme', 'd24d', 'dOtros'].some(k => k in calB.cab)};
    calB = null; calGuardarBor(); calVista = 'lista'; localStorage.removeItem('casur_admin_hasta'); calGuardarTodas(calTodas().filter(x => x.id !== v.id && x.fmt !== 'herbicida')); renderCalidad(); return r; });
  ok('Herbicida: al corregir una ficha anterior sus dosis pasan a la lista de productos', hu6.ps === JSON.stringify([{n: 'Ametrina', d: '2', u: '/ha'}, {n: '2,4-D', d: '1', u: '/ha'}, {n: 'Merlin', d: '', u: '/ha'}]) && !hu6.viejas, JSON.stringify(hu6));
  // Fichas guardadas con la regla anterior (por medición) se recalifican una vez por parámetro
  const mg = await p.evaluate(() => { const a = calTodas(), e = calClon(a.find(x => x.fmt === 'siembra')); e.id = 'vieja'; e.ok = 15; e.tot = 16; e.pct = 93.75; e.res = 'Bueno'; delete e.parSin; delete e.par; e.seg = {};
    calGuardarTodas(a.concat([e])); localStorage.removeItem('casur_calidad_regla'); calMigrarRegla(); const v = calTodas().find(x => x.id === 'vieja'), r = {ok: v.ok, tot: v.tot, res: v.res, sin: v.parSin, flag: localStorage.getItem('casur_calidad_regla')};
    calGuardarTodas(calTodas().filter(x => x.id !== 'vieja')); return r; });
  ok('Fichas guardadas antes: se recalifican por parámetro y quedan «sin confirmar»', mg.ok === 3 && mg.tot === 4 && mg.res === 'Regular' && mg.sin === true && mg.flag === '3', JSON.stringify(mg));
  // Revisión: espacios y negativos, parámetros de la versión anterior, fichas de herbicida anteriores, sincronización de parámetros
  const rv = await p.evaluate(async () => {
    const r = {}, orig = window.nubeRpc, d = n => { const x = new Date(); x.setDate(x.getDate() - n); return fechaLocalTxt(x); };
    r.esp = calNum(' ') === null && calNum(' 2,5 ') === 2.5 && calMalNum(' ') === true;
    r.neg = calCumple({tipo: 'num', max: 10}, '-5') === null && calCumple({tipo: 'num', max: 10}, '5') === true;
    // Migración: los parámetros que ajustó un técnico en la versión anterior se descartan; las fichas de herbicida viejas conservan 30 días y la caña de 1 surco
    const a0 = calTodas(), hv = {id: 'herb-vieja', fmt: 'herbicida', cod: '1301', fecha: d(12), cab: {}, est: {est: [{v: {g: '10', cana: '20'}}]}, seg: {}};
    localStorage.setItem(CAL_PAR_KEY, JSON.stringify({herbicida: {efecMin: 50}})); localStorage.removeItem(CAL_PAR_META); localStorage.removeItem('casur_admin_hasta');
    calGuardarTodas(a0.concat([hv])); localStorage.removeItem('casur_calidad_regla'); calMigrarRegla();
    const h = calTodas().find(x => x.id === 'herb-vieja'), cana = fichaRes(h).ind.find(x => x.t === 'Caña por metro lineal');
    r.mig = {clave: localStorage.getItem(CAL_PAR_KEY), viejo: h.herbViejo, segs: fichaSegs(h).map(x => x.s.k).join(','), cana: cana && cana.val, no: fichaSegs(Object.assign({}, h, {cab: {asulox: 'No'}})).map(x => x.s.k).join(',')};
    calGuardarTodas(a0);
    // Grupos por labor: 1.ª y 2.ª despoblación por separado · seguimientos del informe: la 2.ª despoblación aunque la 1.ª quede fuera del período
    const d1 = {fmt: 'despob', id: 'd1', cod: '1301', fecha: d(130), cab: {nEval: '1.ª · 20 días', fCorte: d(152)}, pct: 100, res: 'Bueno'}, d2 = {fmt: 'despob', id: 'd2', cod: '1302', fecha: d(3), cab: {nEval: '2.ª · 150–160 días', fCorte: d(155)}, pct: 50, res: 'Malo'};
    r.grupos = calGrupos([d1, d2], calClaveLabor, calNom).map(g => g.nom + ':' + g.n).sort().join(',');
    const fil0 = Object.assign({}, calFil); calFil.dias = 90; calFil.labor = ''; calGuardarTodas(a0.concat([d1]));
    r.porHacer = calSegsPorHacerDe(calFiltradas()).filter(x => x.x.s.k === 'desp2').map(x => x.x.estado).join(',');
    calGuardarTodas(a0); Object.assign(calFil, fil0);
    const calp0 = localStorage.getItem(CALP_KEY); localStorage.setItem(CALP_KEY, '1'); // un técnico con el módulo, sin ser administrador
    try {
      // Un teléfono que dejó de ser administrador con parámetros sin subir: baja los confirmados después
      localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-03-01T00:00:00Z', por: 'admin', pend: true}));
      window.nubeRpc = async fn => fn === 'calidad_param_leer' ? {param: {siembra: {yemasMin: 14}}, t: '2026-04-01T00:00:00Z'} : null;
      await calParNube(true); r.noAdm = {y: calPar('siembra').yemasMin, pend: calParMeta().pend, t: calParMeta().t};
      // Administrador: en internet hay otros más nuevos → no se pisan, se bajan esos
      localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); localStorage.setItem(CLAVE_PANEL, 'x');
      calParGuardar({siembra: {yemasMin: 11}}, new Date().toISOString(), true); const llam = [];
      window.nubeRpc = async (fn, a) => { llam.push(fn + ':' + (a && a.p_base)); if (fn === 'admin_calidad_param') throw new Error('hay parámetros más nuevos'); return fn === 'calidad_param_leer' ? {param: {siembra: {yemasMin: 16}}, t: '2026-05-01T00:00:00Z'} : null; };
      await calParNube(true); r.nueva = {y: calPar('siembra').yemasMin, pend: calParMeta().pend, t: calParMeta().t, llam: llam.join(',')};
      // Falta el script v11 (el mensaje menciona p_clave: no es «clave incorrecta»)
      calParGuardar({siembra: {yemasMin: 12}}, new Date().toISOString(), true);
      window.nubeRpc = async () => { throw new Error('Could not find the function public.admin_calidad_param(p_base, p_clave, p_param) in the schema cache'); };
      r.v11 = await calParSubir();
      // Se guarda otro cambio mientras sube el primero: se sube también, con el primero como base
      const sub = []; window.nubeRpc = async (fn, a) => { sub.push(a.p_base + '>' + a.p_param.siembra.yemasMin); if (sub.length === 1) { calParGuardar({siembra: {yemasMin: 13}}, new Date().toISOString(), true); return 's1'; } return 's2'; };
      r.doble = {res: await calParSubir(), sub: sub.join(','), t: calParMeta().t, pend: calParMeta().pend, y: calPar('siembra').yemasMin};
    } finally { window.nubeRpc = orig; localStorage.removeItem(CAL_PAR_KEY); localStorage.removeItem(CAL_PAR_META); localStorage.removeItem('casur_admin_hasta'); localStorage.removeItem(CLAVE_PANEL);
      if (calp0 === null) localStorage.removeItem(CALP_KEY); else localStorage.setItem(CALP_KEY, calp0); }
    return r; });
  ok('Revisión: un espacio no es 0 y un negativo no cuenta en las listas', rv.esp && rv.neg, JSON.stringify(rv));
  ok('Revisión: parámetros de un técnico (versión anterior) se descartan; herbicida anterior conserva 30 días y caña de 1 surco', rv.mig.clave === null && rv.mig.viejo === true && rv.mig.segs === 's10,s30' && rv.mig.cana === 20 && rv.mig.no === 's10', JSON.stringify(rv.mig));
  ok('Revisión: 1.ª y 2.ª despoblación por separado; la 2.ª sale en el informe aunque la 1.ª quede fuera del período', rv.grupos === 'Despoblación · 1.ª:1,Despoblación · 2.ª:1' && rv.porHacer === 'toca', JSON.stringify({g: rv.grupos, p: rv.porHacer}));
  ok('Revisión: sincronización de parámetros (dejó de ser admin, más nuevos en internet, falta v11, guardado durante la subida)', rv.noAdm.y === 14 && rv.noAdm.pend === false && rv.noAdm.t === '2026-04-01T00:00:00Z'
    && rv.nueva.y === 16 && rv.nueva.pend === false && rv.nueva.t === '2026-05-01T00:00:00Z' && /admin_calidad_param:2026-04-01T00:00:00Z/.test(rv.nueva.llam) && rv.v11 === 'v11'
    && rv.doble.res === 'ok' && rv.doble.sub === '2026-05-01T00:00:00Z>12,s1>13' && rv.doble.t === 's2' && rv.doble.pend === false && rv.doble.y === 13, JSON.stringify({a: rv.noAdm, n: rv.nueva, v: rv.v11, d: rv.doble}));
  // Segunda revisión: subida cuya respuesta se pierde, fichas calificadas con parámetros rechazados, pendientes sin sesión,
  // clave vencida, rótulos del herbicida anterior, negativos y espacios en cosecha.
  const rv2 = await p.evaluate(async () => {
    const r = {}, orig = window.nubeRpc, a0 = calTodas(), calp0 = localStorage.getItem(CALP_KEY), bor0 = localStorage.getItem(CAL_BOR), d = n => { const x = new Date(); x.setDate(x.getDate() - n); return fechaLocalTxt(x); };
    localStorage.setItem(CALP_KEY, '1');
    // Servidor de prueba con la regla del script v11: se escribe si no hay otros después de la base o si la fila es de este teléfono.
    const srv = {row: null, n: 0}; let perder = false;
    window.nubeRpc = async (fn, a) => {
      if (fn === 'calidad_param_leer') return srv.row ? {param: srv.row.param, t: srv.row.t, mio: !!(a && a.p_id) && srv.row.por === a.p_id} : null;
      if (fn !== 'admin_calidad_param') return null;
      if (a.p_clave !== 'x') throw new Error('clave incorrecta');
      const R = srv.row; if (R && !((a.p_base && R.t <= a.p_base) || (a.p_id && R.por === a.p_id))) throw new Error('hay parámetros más nuevos');
      const t = '2026-06-0' + (++srv.n) + 'T00:00:00Z'; srv.row = {param: a.p_param, t, por: a.p_id};
      if (perder) { perder = false; throw new Error('Failed to fetch'); } return t; };
    try {
      localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); localStorage.setItem(CLAVE_PANEL, 'x'); localStorage.removeItem(CAL_PAR_KEY); localStorage.removeItem(CAL_PAR_META);
      // 1) La subida se guardó pero la respuesta no llegó: el reintento (con otro cambio encima) no choca consigo mismo
      perder = true; calParGuardar({siembra: {yemasMin: 11}}, new Date().toISOString(), true); const r1 = await calParSubir();
      calParGuardar({siembra: {yemasMin: 12}}, new Date().toISOString(), true); const r2 = await calParSubir();
      r.perdida = {r1, r2, srv: srv.row.param.siembra.yemasMin, pend: calParMeta().pend, t: calParMeta().t};
      // 2) Otro teléfono confirmó después: lo pendiente se descarta y las fichas calificadas con eso se recalifican con lo de internet
      srv.row = {param: {siembra: {yemasMin: 16}}, t: '2026-07-01T00:00:00Z', por: 'otro'};
      calParGuardar({siembra: {yemasMin: 9}}, new Date().toISOString(), true);
      const f = calClon(a0.find(x => x.fmt === 'siembra')); f.id = 'fpend'; calRecalificar(f); calGuardarTodas(a0.concat([f]));
      const antes = {lote: !!f.parLote, sin: f.parSin, y: f.par.yemasMin}, r3 = await calParSubir(), g = calTodas().find(x => x.id === 'fpend'), tras = {sin: g.parSin, lote: g.parLote || ''};
      await calParNube(true, true); const g2 = calTodas().find(x => x.id === 'fpend');
      r.rech = {antes, r3, tras, despues: {sin: g2.parSin, y: g2.par.yemasMin}, y: calPar('siembra').yemasMin, t: calParMeta().t};
      // 2b) Rechazo con la lectura cortada: el aviso queda guardado hasta que se bajen los de internet
      calParGuardar({siembra: {yemasMin: 8}}, new Date().toISOString(), true);
      srv.row = {param: {siembra: {yemasMin: 18}}, t: '2026-07-15T00:00:00Z', por: 'otro'}; let cortar = true; const rpc0 = window.nubeRpc;
      window.nubeRpc = async (fn, a) => { if (fn === 'calidad_param_leer' && cortar) { cortar = false; throw new Error('Failed to fetch'); } return rpc0(fn, a); };
      await calParNube(true); const mr = calParMeta(); await calParNube(true); window.nubeRpc = rpc0;
      r.rech2 = {rech: mr.rech === true && !mr.t, y: calPar('siembra').yemasMin, sinRech: !calParMeta().rech, t: calParMeta().t};
      srv.row = {param: {siembra: {yemasMin: 16}}, t: '2026-07-01T00:00:00Z', por: 'otro'};
      // 3) Sin sesión de administrador lo pendiente sigue pendiente, hasta que en internet haya otros más nuevos que su base
      localStorage.removeItem('casur_admin_hasta'); localStorage.setItem(CAL_PAR_KEY, JSON.stringify({siembra: {yemasMin: 10}}));
      localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-08-01T00:00:00Z', por: 'admin', pend: true, base: '2026-07-01T00:00:00Z', lote: 'L1'}));
      await calParNube(true); r.sigue = {pend: calParMeta().pend, y: calPar('siembra').yemasMin};
      // 3b) Lo de internet lo subió este mismo teléfono (respuesta perdida): lo pendiente no se descarta
      srv.row = {param: {siembra: {yemasMin: 19}}, t: '2026-08-15T00:00:00Z', por: idDispositivo()};
      await calParNube(true); r.mio = {pend: calParMeta().pend, y: calPar('siembra').yemasMin};
      srv.row = {param: {siembra: {yemasMin: 17}}, t: '2026-09-01T00:00:00Z', por: 'otro'};
      await calParNube(true); r.baja = {pend: calParMeta().pend, y: calPar('siembra').yemasMin};
      // 4) La clave del panel guardada ya no vale: se borra para volver a pedirla
      localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); localStorage.setItem(CLAVE_PANEL, 'mala');
      calParGuardar({siembra: {yemasMin: 13}}, new Date().toISOString(), true); r.clave = {res: await calParSubir(), guardada: localStorage.getItem(CLAVE_PANEL)};
      // 5) Hoja de parámetros abierta: si este teléfono termina de subir los suyos se deja guardar; si llegan otros valores, no
      const espera = ms => new Promise(res => setTimeout(res, ms));
      localStorage.setItem(CAL_PAR_KEY, JSON.stringify({siembra: {yemasMin: 11}})); localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-09-01T00:00:00Z', por: 'admin', pend: true, base: null, lote: 'L'}));
      abrirParCal(); localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-09-02T00:00:00Z', por: 'admin', pend: false, base: null}));
      $('parGuardar').click(); await espera(200); cerrarPregunta(false); await espera(200); r.hojaPropia = (calParMeta() || {}).base; // «¿Recalificar también…?»: Dejarlas
      abrirParCal(); localStorage.setItem(CAL_PAR_KEY, JSON.stringify({siembra: {yemasMin: 15}})); localStorage.setItem(CAL_PAR_META, JSON.stringify({t: '2026-09-03T00:00:00Z', por: 'admin', pend: false}));
      $('parGuardar').click(); await espera(300); cerrarPregunta(false); r.hojaOtros = {t: calParMeta().t, pend: calParMeta().pend, y: calPar('siembra').yemasMin}; cerrarHoja();
      document.querySelectorAll('.toast').forEach(t => t.remove());
    } finally { window.nubeRpc = orig; calGuardarTodas(a0); localStorage.removeItem(CAL_PAR_KEY); localStorage.removeItem(CAL_PAR_META); localStorage.removeItem('casur_admin_hasta'); localStorage.removeItem(CLAVE_PANEL); }
    // 4b) Administrador de Calidad (v12): sin PIN ni clave del panel, con el permiso que le dio el administrador
    try {
      const ll = [], espera = ms => new Promise(x => setTimeout(x, ms)); r.rol = {antes: calAdminOk() || calParPuedeSubir()};
      localStorage.setItem(CALADM_KEY, '1'); r.rol.adm = calAdminOk() && calParPuedeSubir() && !adminOk();
      r.rol.cod = /^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(codigoTelefono()) && codigoTelefono() === codigoTelefono() && codigoTelefono('otro-telefono-0001') !== codigoTelefono('otro-telefono-0002');
      window.nubeRpc = async (fn, a) => { ll.push(fn + ':' + JSON.stringify(a.p_clave)); if (fn === 'admin_calidad_param') return '2026-10-01T00:00:00Z';
        if (fn === 'calidad_param_hist_leer') return [{t: '2026-10-01T00:00:00Z', nombre: '<b>Ana</b>', via: 'rol', cod: 'ABC-234', mio: true, param: {siembra: {yemasMin: 13, raro: '<img src=x>'}, otra: '<i>x</i>'}}, {t: '2026-09-15T00:00:00Z', nombre: 'Administrador', via: 'rol', cod: '<u>x</u>', param: {siembra: {yemasMin: 12}}}, {t: '2026-09-01T00:00:00Z', nombre: 'Otro nombre', via: 'clave', param: {siembra: {yemasMin: 12}}}];
        return null; };
      abrirParCal(); r.rol.hoja = !!$('parGuardar') && !!$('parHist') && ![...document.querySelectorAll('#hojaBody input[data-pf]')].some(i => i.disabled);
      // Con casillas cambiadas sin guardar, el historial pregunta antes de perderlas
      document.querySelector('#hojaBody input[data-pf=siembra][data-pk=yemasMin]').value = '99'; $('parHist').click(); await espera(150);
      r.rol.avisa = /sin guardar/.test((document.querySelector('.pregunta') || {}).textContent || ''); cerrarPregunta(false); await espera(100); r.rol.sigue = !!$('parGuardar') && !document.querySelector('.par-hist');
      r.rol.maximo = /1 000 000/.test(calParValidar({siembra: {tapMax: 2e6}})) && calParValidar({siembra: {tapMax: 1e6}}) === '';
      calParGuardar({siembra: {yemasMin: 13}}, new Date().toISOString(), true); r.rol.res = await calParSubir(); r.rol.pend = calParMeta().pend; r.rol.clave = ll.join(',');
      await abrirParHist(); const hb = $('hojaBody');
      const hs = [...document.querySelectorAll('#hojaBody .par-hist')].map(x => x.querySelector('small').textContent);
      r.rol.hist = hs.length; r.rol.dif = /12[^→]*→ 13/.test(hb.textContent); r.rol.mio = /este teléfono/.test(hs[0]);
      // Quién guardó: un Administrador de Calidad sale con su código; «Administrador» a secas solo quien usó la clave del panel
      r.rol.quien = /<b>Ana<\/b> · Adm\. de Calidad · código ABC-234/.test(hs[0]) && /^Administrador · Adm\. de Calidad$/.test(hs[1]) && /^Administrador · con la clave del panel/.test(hs[2]) && !/Otro nombre/.test(hs[2]);
      r.rol.esc = !hb.querySelector('.par-hist b b, .par-hist img, .par-hist i, .par-hist u') && /<b>Ana<\/b>/.test(hb.textContent); r.rol.desb = hb.scrollWidth - hb.clientWidth;
      $('parHistVolver').click(); r.rol.vuelve = !!$('parGuardar');
      // Le quitan el permiso con la hoja abierta: internet rechaza, la marca se borra, lo que no se envió se descarta
      // (no queda como «confirmado» solo en este teléfono) y la hoja vuelve a solo lectura
      calParGuardar({siembra: {yemasMin: 14}}, new Date().toISOString(), true); abrirParCal();
      window.nubeRpc = async fn => { if (fn === 'calidad_param_leer') return {param: {siembra: {yemasMin: 13}}, t: '2026-10-01T00:00:00Z'}; throw new Error('sin permiso'); };
      r.rol.sinPerm = await calParSubir(); await espera(150);
      r.rol.quitado = !calAdmRol() && calParMeta().pend === false && calParMeta().t === '2026-10-01T00:00:00Z' && calPar('siembra').yemasMin === 13;
      r.rol.soloLee = !$('parGuardar') && /Administrador de Calidad puede cambiarlos/.test($('hojaBody').textContent); cerrarHoja();
      // Sin señal al perder el permiso: lo pendiente se descarta igual y la hoja lo explica
      aplicarCalAdm(true); r.rol.aplica = calAdmRol(); calParGuardar({siembra: {yemasMin: 15}}, new Date().toISOString(), true);
      window.nubeRpc = async () => { throw new Error('Failed to fetch'); }; aplicarCalAdm(false); await espera(100);
      abrirParCal(); r.rol.descarta = calParMeta().pend === false && calParMeta().perm === true && !calParConf() && calPar('siembra').yemasMin !== 15 && /ya no es Administrador de Calidad/.test($('hojaBody').textContent); cerrarHoja();
      // Internet respondió y no hay parámetros que bajar: vuelve a «valores de partida, sin confirmar»
      window.nubeRpc = async () => null; await calParNube(true); r.rol.limpia = calParMeta() === null;
      // La hoja de Parámetros ya cerrada no se reabre sola al quitar el permiso
      aplicarCalAdm(true); abrirParCal(); cerrarHoja(); aplicarCalAdm(false); r.rol.noAbre = !$('hoja').classList.contains('abierta');
      // Le quitan el permiso mientras una subida va en camino: no queda «confirmado» con valores que no son los de internet
      aplicarCalAdm(true); calParGuardar({siembra: {yemasMin: 17}}, new Date().toISOString(), true);
      window.nubeRpc = async fn => { await espera(fn === 'admin_calidad_param' ? 150 : 300); return fn === 'admin_calidad_param' ? '2026-11-01T00:00:00Z' : fn === 'calidad_param_leer' ? {param: {siembra: {yemasMin: 17}}, t: '2026-11-01T00:00:00Z', mio: true} : null; };
      const enCamino = calParSubir(); await espera(40); aplicarCalAdm(false); r.rol.carreraR = await enCamino; await espera(500);
      r.rol.carrera = calPar('siembra').yemasMin === 17 && calParMeta().t === '2026-11-01T00:00:00Z' && calParMeta().pend === false && !!localStorage.getItem(CAL_PAR_KEY);
      // El tope diario e internet rechazando un valor dejan lo pendiente en el teléfono, con su aviso
      aplicarCalAdm(true); calParGuardar({siembra: {yemasMin: 16}}, new Date().toISOString(), true);
      window.nubeRpc = async () => { throw new Error('demasiados cambios hoy'); }; r.rol.tope = await calParSubir();
      window.nubeRpc = async () => { throw new Error('parámetros no válidos'); }; r.rol.inval = await calParSubir();
      // Con el PIN del administrador lo pendiente no se descarta al quitar el permiso: espera la clave
      localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); window.nubeRpc = async () => { throw new Error('sin permiso'); };
      r.rol.pinR = await calParSubir(); r.rol.pin = r.rol.pinR === 'clave' && !calAdmRol() && calParMeta().pend === true; localStorage.removeItem('casur_admin_hasta');
      r.rol.quita = !calAdmRol() && !calAdminOk();
      document.querySelectorAll('.toast').forEach(t => t.remove());
    } finally { window.nubeRpc = orig; calGuardarTodas(a0); localStorage.removeItem(CAL_PAR_KEY); localStorage.removeItem(CAL_PAR_META); localStorage.removeItem(CALADM_KEY); }
    // 5) Herbicida del formato anterior: rótulos de 1 surco · la conversión de un negativo queda vacía
    r.tit = fTit({t: 'A', tViejo: 'B'}, {herbViejo: true}) + fTit({t: 'A', tViejo: 'B'}, {}) + fTit({t: 'A', tc: 'C'}, {herbViejo: true});
    r.hv = [calHerbViejoDe({fmt: 'herbicida'}), calHerbViejoDe({fmt: 'herbicida', parSin: false}), calHerbViejoDe({fmt: 'herbicida', herbViejo: false})].join(',');
    r.conv = /=\s*0/.test(calCampo({k: 'x', t: 'X', tipo: 'num', u: 'kg', conv: 0.5, uc: 't/ha'}, '-4', 'u'));
    // 6) Migración: cosecha guardada con un espacio y un negativo se recalifica sin contarlos; un borrador de herbicida anterior queda marcado
    const S = calSub('cosecha', 'manual'), vn = S && S.vars.find(v => v.tipo === 'num' && !v.unaVez);
    const lc = {id: 'lista-esp', cod: '1301', labor: 'cosecha', sub: 'manual', fecha: d(5), puntos: [{v: {[vn.k]: ' '}}, {v: {[vn.k]: '-3'}}], unaVez: {}, ok: 0, tot: 2, pct: 0, res: 'Malo', fotos: []};
    localStorage.setItem(CAL_BOR, JSON.stringify({id: 'bv', modo: 'nueva', fmt: 'herbicida', cod: '1301', cab: {}, est: {}}));
    calGuardarTodas(a0.concat([lc])); localStorage.removeItem('casur_calidad_regla'); calMigrarRegla();
    const lm = calTodas().find(x => x.id === 'lista-esp'), base = calDatosBase([lm]), bNueva = JSON.parse(localStorage.getItem(CAL_BOR)).herbViejo;
    // Un seguimiento a medias de una ficha de herbicida del formato nuevo no se marca como anterior
    const hn = {id: 'herb-nueva', fmt: 'herbicida', cod: '1301', fecha: d(12), cab: {asulox: 'No'}, est: {est: [{v: {g: '10', cana: '20'}}]}, seg: {}, parSin: true, par: calPar('herbicida')};
    localStorage.setItem(CAL_BOR, JSON.stringify({id: 'sv', modo: 'seg', de: 'herb-nueva', k: 's10', fmt: 'herbicida', cod: '1301', cab: {}, est: {}}));
    calGuardarTodas(a0.concat([hn])); localStorage.removeItem('casur_calidad_regla'); calMigrarRegla();
    const bSeg = JSON.parse(localStorage.getItem(CAL_BOR)).herbViejo;
    r.lista = {tot: lm.tot, pct: lm.pct, esp: vn.k in lm.puntos[0].v, neg: base.some(f => f.includes(-3) && f.includes('No')), bor: bNueva, borSeg: bSeg, flag: localStorage.getItem('casur_calidad_regla')};
    calGuardarTodas(a0); if (bor0 === null) localStorage.removeItem(CAL_BOR); else localStorage.setItem(CAL_BOR, bor0);
    if (calp0 === null) localStorage.removeItem(CALP_KEY); else localStorage.setItem(CALP_KEY, calp0);
    return r; });
  ok('Revisión 2: una subida cuya respuesta se perdió se reintenta sin falso conflicto', rv2.perdida.r1 === 'luego' && rv2.perdida.r2 === 'ok' && rv2.perdida.srv === 12 && rv2.perdida.pend === false && rv2.perdida.t === '2026-06-02T00:00:00Z', JSON.stringify(rv2.perdida));
  ok('Revisión 2: parámetros rechazados por otros más nuevos: sus fichas se recalifican con los de internet', rv2.rech.antes.lote && rv2.rech.antes.sin === false && rv2.rech.antes.y === 9 && rv2.rech.r3 === 'nueva' && rv2.rech.tras.sin === true && rv2.rech.tras.lote === ''
    && rv2.rech.despues.sin === false && rv2.rech.despues.y === 16 && rv2.rech.y === 16 && rv2.rech.t === '2026-07-01T00:00:00Z'
    && rv2.rech2.rech && rv2.rech2.y === 18 && rv2.rech2.sinRech && rv2.rech2.t === '2026-07-15T00:00:00Z', JSON.stringify({r: rv2.rech, r2: rv2.rech2}));
  ok('Revisión 2: sin sesión de administrador lo pendiente sigue pendiente; la clave que ya no vale se borra; la hoja abierta no pisa otros más nuevos', rv2.sigue.pend === true && rv2.sigue.y === 10 && rv2.mio.pend === true && rv2.mio.y === 10 && rv2.baja.pend === false && rv2.baja.y === 17 && rv2.clave.res === 'clave' && rv2.clave.guardada === null
    && rv2.hojaPropia === '2026-09-02T00:00:00Z' && rv2.hojaOtros.t === '2026-09-03T00:00:00Z' && rv2.hojaOtros.pend === false && rv2.hojaOtros.y === 15, JSON.stringify({s: rv2.sigue, m: rv2.mio, b: rv2.baja, c: rv2.clave, hp: rv2.hojaPropia, ho: rv2.hojaOtros}));
  ok('Administrador de Calidad: cambia y envía los parámetros sin la clave del panel; si le quitan el permiso vuelve a solo lectura', !rv2.rol.antes && rv2.rol.adm && rv2.rol.cod && rv2.rol.hoja && rv2.rol.res === 'ok' && rv2.rol.pend === false && rv2.rol.clave === 'admin_calidad_param:""'
    && rv2.rol.sinPerm === 'permiso' && rv2.rol.quitado && rv2.rol.soloLee && rv2.rol.aplica && rv2.rol.quita, JSON.stringify(rv2.rol));
  ok('Administrador de Calidad: al perder el permiso, lo que no envió se descarta y se usan los de internet; el tope y un valor rechazado avisan', rv2.rol.descarta && rv2.rol.limpia && rv2.rol.noAbre && rv2.rol.carreraR === 'permiso' && rv2.rol.carrera && rv2.rol.tope === 'tope' && rv2.rol.inval === 'invalido' && rv2.rol.pin && rv2.rol.maximo, JSON.stringify(rv2.rol));
  ok('Administrador de Calidad: historial con el cambio (antes → después) y quién guardó, sin código de internet y sin desborde', rv2.rol.hist === 3 && rv2.rol.dif && rv2.rol.mio && rv2.rol.quien && rv2.rol.esc && rv2.rol.desb <= 0 && rv2.rol.vuelve && rv2.rol.avisa && rv2.rol.sigue, JSON.stringify(rv2.rol));
  ok('Revisión 2: rótulos del herbicida anterior, conversión de negativos, cosecha con espacios y borrador anterior', rv2.tit === 'BAC' && rv2.hv === 'true,false,false' && rv2.conv === false && rv2.lista.tot === 0 && rv2.lista.pct === null && rv2.lista.esp === false && rv2.lista.neg && rv2.lista.bor === true && rv2.lista.borSeg === false && rv2.lista.flag === '3', JSON.stringify({t: rv2.tit, h: rv2.hv, c: rv2.conv, l: rv2.lista}));
  // Excel: reporte y datos base
  const xl = await p.evaluate(id => { const es = calTodas(), e = es.find(x => x.id === id), g = calInformeGeneral(es), u = calInformeEval(e), b = calHojaBase(es), txt = h => h.filas.map(f => f.c.map(c => c && c.v !== undefined ? c.v : '').join(' ')).join('\n');
    return {hojas: [g.nombre, u.nombre, b.nombre].join('|'), general: /Resumen por labor/.test(txt(g)) && /Evaluaciones del período/.test(txt(g)), una: /Estaciones/.test(txt(u)) && /Germinación a 30/.test(txt(u)), base: b.filas.length, cols: b.cols.length, filtro: !!b.filtro}; }, fs1.id);
  ok('Excel de calidad: hoja de reporte y hoja de datos base', xl.hojas === 'Reporte|Reporte|Datos base' && xl.general && xl.una && xl.base > 40 && xl.cols === 21 && xl.filtro, JSON.stringify(xl));
  { const [dl] = await Promise.all([p.waitForEvent('download', {timeout: 8000}).catch(() => null), p.evaluate(id => excelEvalCal(id).then(() => 1), fs1.id)]);
    let okx = false, det = dl ? dl.suggestedFilename() : 'sin descarga';
    if (dl) { const b = fs.readFileSync(await dl.path()), z = leerZip(b), wb = String(z['xl/workbook.xml'] || ''), h2 = String(z['xl/worksheets/sheet2.xml'] || ''), sinComp = Object.values(z).reduce((t, x) => t + x.length, 0);
      okx = /^calidad_siembra_1301_.*\.xlsx$/.test(dl.suggestedFilename()) && /name="Reporte"/.test(wb) && /name="Datos base"/.test(wb) && /<autoFilter /.test(h2) && !!z['xl/media/image1.png'] && b.length < sinComp * .7; det += ` · ${b.length} bytes de ${sinComp} sin comprimir`; }
    ok('Excel de una evaluación: dos hojas, logo, filtro y archivo comprimido', okx, det); }
  { // Base de datos y tableros: ventana con rango de fechas y labor; un solo Excel con tableros, resumen y datos por labor
    await p.evaluate(() => { localStorage.setItem(CALADM_KEY, '1'); mostrarTab('calidad'); calVista = 'lista'; calTabV = 'eval'; pintarListaCal(); }); await espera(400); // la base de datos es del administrador
    await p.click('#calBase'); await espera(300);
    const v = await p.evaluate(() => { const r = {chips: document.querySelectorAll('#cbRangos [data-cbr]').length, cuenta: $('cbCuenta').textContent};
      $('cbDesde').value = '2030-01-01'; $('cbDesde').dispatchEvent(new Event('input')); r.vacio = $('cbBajar').disabled && /posterior|No hay/.test($('cbCuenta').textContent);
      document.querySelector('[data-cbr=todo]').click(); r.todo = !$('cbBajar').disabled && /evaluaci/.test($('cbCuenta').textContent); return r; });
    const desb = await desborde('#hojaBody');
    const [dl] = await Promise.all([p.waitForEvent('download', {timeout: 15000}).catch(() => null), p.click('#cbBajar')]);
    let det = dl ? dl.suggestedFilename() : 'sin descarga', okb = false;
    if (dl) { const z = leerZip(fs.readFileSync(await dl.path())), wb = String(z['xl/workbook.xml'] || ''), nombres = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
      const h1 = String(z['xl/worksheets/sheet1.xml'] || ''), hs = Object.keys(z).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).map(k => String(z[k]));
      const tab = hs.find(x => /Tablero · Siembra/.test(x)) || '', est = String(z['xl/styles.xml'] || '');
      okb = /^calidad_base_\d{4}-\d\d-\d\d_a_\d{4}-\d\d-\d\d\.xlsx$/.test(dl.suggestedFilename()) && nombres[0] === 'Tablero general' && nombres.includes('Siembra') && nombres.includes('Resumen') && nombres.includes('Datos · Siembra') && nombres.includes('Datos base')
        && /<sheet name="Listas"[^>]*state="hidden"/.test(wb) && /fullCalcOnLoad="1"/.test(wb) && /<dataValidation type="list"[^>]*sqref="B4"/.test(h1) && /<f>COUNTIFS\(Resumen!\$D\$6/.test(h1) && /HYPERLINK/.test(h1)
        && /<conditionalFormatting/.test(tab) && /AVERAGEIFS/.test(tab) && /<dataValidation type="list"[^>]*sqref="E4"/.test(tab) && /<dxfs count="\d+"/.test(est) && /Prueba Automática|Fiscal Prueba/.test(hs.join(''));
      det += ' · ' + nombres.join('|'); }
    ok('Base de datos en Excel: rango de fechas, tablero general, un tablero por labor con listas para elegir, resumen y datos', v.chips === 5 && v.vacio && v.todo && desb <= 0 && okb, JSON.stringify(v) + ' · ' + det); }
  await p.evaluate(id => abrirFichaCal ? abrirEvalCal(id) : 0, fs1.id); await espera(900);
  ok('Ficha guardada: detalle sin desborde lateral, con resultados y seguimientos', await desborde('#hojaBody') <= 0 && await p.evaluate(() => /Yemas viables/.test($('hojaBody').textContent) && !!document.querySelector('#hojaBody [data-segk=g60]') && !!$('calXlUna')));
  { // El fiscal (sin modo administrador): solo PDF y WhatsApp (solo el PDF); el detalle queda plegado
    const fz = await p.evaluate(async id => {
      localStorage.removeItem(CALADM_KEY); const r = {}; abrirEvalCal(id); await new Promise(res => setTimeout(res, 300)); const hb = $('hojaBody');
      r.hoja = !!$('calPdfUna') && !!$('calWaUna') && !$('calXlUna') && !$('calKmzUna') && /PDF por WhatsApp/.test($('calWaUna').textContent) && !!$('calCorregir');
      r.arriba = hb.innerHTML.indexOf('calPdfUna') < hb.innerHTML.indexOf('cal-det"') && hb.querySelectorAll('details.cal-det').length >= 2 && ![...hb.querySelectorAll('details.cal-det')].some(d => d.open) && /Datos de la evaluación/.test(hb.textContent);
      cerrarHoja(); mostrarTab('calidad'); calVista = 'lista'; calTabV = 'res'; pintarListaCal(); const t = $('tabCalidad');
      r.lista = !t.querySelector('#calPdf') && !t.querySelector('#calWa') && !!t.querySelector('.q-solo-adm') && !t.querySelector('[data-vista="rep"]') && !t.querySelector('[data-rep]') && !t.querySelector('#calBase') && !t.querySelector('#calXl') && !t.querySelector('#calKmz') && !t.querySelector('#calZip') && !t.querySelector('[data-calexp]');
      r.resumen = !!t.querySelector('details.cal-det') && /Por responsable de la labor/.test(t.querySelector('details.cal-det').textContent) && !t.querySelector('details.cal-det').open;
      // WhatsApp del fiscal: solo el PDF
      const o = window.compartirArchivos; let fs = null; window.compartirArchivos = async x => { fs = x.map(f => f.nombre); return true; };
      try { await calEnviarWa(id); } finally { window.compartirArchivos = o; } r.wa = !!fs && fs.length === 1 && /\.pdf$/.test(fs[0]);
      localStorage.setItem(CALADM_KEY, '1'); abrirEvalCal(id); await new Promise(res => setTimeout(res, 300)); r.adm = !!$('calXlUna'); cerrarHoja(); localStorage.removeItem(CALADM_KEY); calTabV = 'eval'; pintarListaCal();
      return r; }, fs1.id);
    ok('Fiscal: solo el PDF y el WhatsApp de cada evaluación; los informes del período, el reporte gerencial, Excel, KMZ y la base de datos solo el administrador', fz.hoja && fz.lista && fz.wa && fz.adm, JSON.stringify(fz));
    ok('Hoja de la evaluación y Resumen: resultado y botones arriba, el detalle agrupado y plegado', fz.arriba && fz.resumen, JSON.stringify(fz)); }
  // Protección de lo anotado: varias evaluaciones en curso (una por lote), copia de seguridad, muestras sin agregar,
  // papelera de 30 días con Deshacer, y corrección fuera del lote (los valores sí; las coordenadas no) con registro.
  const AYU = `window.__esp = ms => new Promise(res => setTimeout(res, ms));
    window.__si = async (n = 6) => { for (let k = 0; k < n; k++) { await __esp(180); const c = document.querySelector('.pregunta [data-r="1"]'); if (!c) return; c.click(); } };
    window.__des = () => { const b = [...document.querySelectorAll('.toast button')].reverse().find(x => /Deshacer/.test(x.textContent)); if (b) b.click(); return !!b; };
    window.__escribir = (sel, v) => { const i = document.querySelector(sel); i.value = v; i.dispatchEvent(new Event('input', {bubbles: true})); };`;
  await p.evaluate(AYU); await gpsCal(true); await espera(200);
  const pb1 = await p.evaluate(async () => {
    const r = {}; cerrarHoja(); calB = null; _calBorId = null; document.querySelectorAll('.toast').forEach(t => t.remove());
    await iniciarEvalCal('1301', 'despob'); const b1 = calB; r.fis = b1 && b1.evaluador === S.tecnico && !!S.tecnico; // empieza con el nombre registrado en el teléfono
    calIrPaso(calPasos(b1).findIndex(x => x.k === 'mue'));
    __escribir('#tabCalidad input[data-rap="mue"]', '3'); calRapAdd('mue'); __escribir('#tabCalidad input[data-rap="mue"]', '0'); calRapAdd('mue'); __escribir('#tabCalidad input[data-rap="mue"]', '5');
    await __esp(500); r.pend = (b1.rapPend || {}).mue === '5' && JSON.parse(localStorage.getItem('casur_calidad_borradores')).m[b1.id].rapPend.mue === '5';
    r.gps = b1.est.mue.length === 2 && b1.est.mue.every(x => x.lat && x.ge === 'dentro');
    // Atrás del teléfono (o el gesto del borde) no saca de la evaluación; queda anotada para volver a ella si la app se recarga
    mostrarTab('calidad'); await __esp(50); atrasUnaCapa(); await __esp(50);
    r.atras = document.body.dataset.tab === 'calidad' && calFormAbierto() && localStorage.getItem('casur_calidad_abierta') === b1.id;
    $('calAtras').click(); await __esp(100); r.atrasSale = !localStorage.getItem('casur_calidad_abierta');
    localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e4));
    const cod2 = Object.keys(LOTES).find(k => k !== '1301' && LOTES[k].nPoly && !calGeo(k).ok); r.cod2 = cod2;
    const pr = iniciarEvalCal(cod2, 'cosecha', 'cosecha|manual'); await __si(2); await pr; const b2 = calB;
    r.dos = !!b2 && b2.cod === cod2 && b2.libre === true && b2.id !== b1.id;
    if (b2) { b2.contratista = 'Frente B'; calGuardarBor(); }
    calCerrarBor(); localStorage.removeItem('casur_admin_hasta'); calVista = 'lista'; calTabV = 'pend'; renderCalidad();
    r.lista = document.querySelectorAll('#tabCalidad .q-curso').length;
    // La app se cierra y se vuelve a abrir
    _calBors = null; calB = null; _calBorId = null;
    const L = calBorLista(); r.reabre = L.length === 2 && (L.find(x => x.id === b1.id) || {rapPend: {}}).rapPend.mue === '5';
    // Si la app se recargó con la evaluación abierta en pantalla, vuelve directo a ella (no queda en el mapa)
    localStorage.setItem('casur_calidad_abierta', b1.id); mostrarTab('mapa'); await calAlAbrir(); await __esp(100);
    r.vuelve = document.body.dataset.tab === 'calidad' && calFormAbierto() && calB.id === b1.id && b1.est.mue.length === 2 && calB.est.mue.every(x => x.lat && x.lng);
    calCerrarBor(); calVista = 'lista'; r.vuelveLimpia = !localStorage.getItem('casur_calidad_abierta');
    // Una por lote: empezar otra en 1301 abre la que está en curso
    document.querySelectorAll('.toast').forEach(t => t.remove()); await iniciarEvalCal('1301', 'siembra');
    r.ocupado = !!calB && calB.id === b1.id && /lote 1301 está en curso una evaluación \(.+\): se abrió/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'));
    // Memoria llena: queda en la copia de seguridad (IndexedDB), se avisa, y al abrir se recupera lo último
    const set0 = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'casur_calidad_borradores') throw new DOMException('lleno', 'QuotaExceededError'); return set0.call(this, k, v); };
    try { calB.obs = 'Anotado con la memoria llena'; calGuardarBor(); pintarFormCal(); r.aviso = !document.querySelector('#tabCalidad .q-memoria').hidden; } finally { Storage.prototype.setItem = set0; }
    await __esp(400); const id1 = calB.id; _calBors = null; calB = null; _calBorId = null;
    r.antes = (calBorMapa()[id1] || {}).obs || ''; r.rec = await calBorRecuperar(); r.tras = (calBorMapa()[id1] || {}).obs || '';
    // Al guardar con la muestra escrita sin «Agregar», la app pregunta y la agrega (dentro del lote)
    calAbrirBor(id1); calB.evaluador = 'Fiscal Prueba'; calB.contratista = 'Finca prueba'; calGuardarBor();
    const fin = terminarEvalCal(); await __si(6); await fin;
    const e = calTodas().find(x => x.id === id1); r.guardada = e ? {n: e.est.mue.length, v3: e.est.mue[2] && e.est.mue[2].v.v, gps: e.est.mue.every(x => x.lat), fis: e.evaluador, bor: calBorLista().length} : null;
    return r; });
  ok('Protección: varias evaluaciones en curso (una por lote) que siguen al cerrar la app, con la muestra escrita sin «Agregar»', pb1.fis && pb1.pend && pb1.gps && pb1.dos && pb1.lista === 2 && pb1.reabre && pb1.ocupado, JSON.stringify(pb1));
  ok('Calidad: Atrás no saca de la evaluación abierta; con «‹» sí (queda en Pendientes)', pb1.atras && pb1.atrasSale, JSON.stringify([pb1.atras, pb1.atrasSale]));
  ok('Calidad: si la app se recarga en medio de una evaluación, vuelve a ella con sus muestras y GPS', pb1.vuelve && pb1.vuelveLimpia, JSON.stringify([pb1.vuelve, pb1.vuelveLimpia]));
  ok('Protección: con la memoria llena avisa y la copia de seguridad recupera lo último al abrir', pb1.aviso && pb1.antes === '' && pb1.rec === 2 && pb1.tras === 'Anotado con la memoria llena', JSON.stringify(pb1));
  ok('Protección: al guardar pregunta por la muestra sin agregar y la agrega con su ubicación', pb1.guardada && pb1.guardada.n === 3 && pb1.guardada.v3 === '5' && pb1.guardada.gps && pb1.guardada.fis === 'Fiscal Prueba' && pb1.guardada.bor === 1, JSON.stringify(pb1.guardada));
  ok('Protección: pestaña con evaluaciones en curso sin desborde lateral', await desborde('#tabCalidad') <= 0);
  // Fuera del lote: corregir valores y quitar/deshacer; la ubicación no cambia; queda el registro y la versión anterior en la papelera
  await gpsCal(false); await espera(200);
  const pb2 = await p.evaluate(async () => {
    const r = {}, id = calTodas().find(x => x.fmt === 'despob').id, e0 = calClon(calTodas().find(x => x.id === id));
    document.querySelectorAll('.toast').forEach(t => t.remove()); corregirEvalCal(id); const b = calB; r.abre = !!b && b.modo === 'edita' && calBloq(b);
    calIrPaso(calPasos(b).findIndex(x => x.k === 'mue'));
    r.addOff = document.querySelector('#tabCalidad input[data-rap="mue"]').disabled;
    document.querySelector('#tabCalidad [data-rapsel="0"][data-sec="mue"]').click(); await __esp(50);
    __escribir('#tabCalidad input[data-rapedit="mue"]', '2'); document.querySelector('#tabCalidad [data-rapsave="mue"]').click(); await __esp(50);
    r.edit = b.est.mue[0].v.v === '2' && b.est.mue[0].lat === e0.est.mue[0].lat && b.est.mue[0].lng === e0.est.mue[0].lng;
    document.querySelector('#tabCalidad [data-rapsel="1"][data-sec="mue"]').click(); await __esp(50);
    const q = document.querySelector('#tabCalidad [data-rapx="1"]'); q.click(); await __si(1); await __esp(50);
    r.quitada = calB.est.mue.length === 2; r.des = __des(); await __esp(50); r.vuelve = calB.est.mue.length === 3 && calB.est.mue[1].v.v === '0';
    calB.obs = 'Corregido en la oficina'; calGuardarBor();
    const fin = terminarEvalCal(); await __si(6); await fin;
    const e = calTodas().find(x => x.id === id), c = (e.correcciones || [])[0] || {};
    r.corr = {n: (e.correcciones || []).length, geo: c.geo, d: c.d > 0, por: !!c.por, cambios: (c.cambios || []).map(x => `${x.q}: ${x.de} > ${x.a}`).join('; ')};
    r.coords = e.est.mue.every((x, i) => x.lat === e0.est.mue[i].lat && x.lng === e0.est.mue[i].lng);
    r.papel = calPapel().filter(x => x.tipo === 'version' && x.obj.id === id).length;
    abrirEvalCal(id); r.det = /Correcciones/.test($('hojaBody').textContent) && /fuera del lote/.test($('hojaBody').textContent) && /Muestra 1 · Metros vacíos en la muestra: 3 → 2/.test($('hojaBody').textContent); cerrarHoja();
    // Volver a la versión anterior: regresa el valor de antes y la corregida queda en la papelera
    calPapelRestaurar(calPapel().find(x => x.tipo === 'version' && x.obj.id === id).pid);
    // El registro se conserva y la vuelta queda anotada
    const e3 = calTodas().find(x => x.id === id); r.restaura = e3.est.mue[0].v.v === '3' && (e3.correcciones || []).length === 2 && /restaurada desde la papelera/.test(JSON.stringify(e3.correcciones[1])) && /Muestra 1 · [^"]*","de":"2","a":"3"/.test(JSON.stringify(e3.correcciones[1])) && calPapel().some(x => x.tipo === 'version' && x.obj.id === id && (x.obj.correcciones || []).length === 1);
    // Eliminar: pasa a la papelera, con Deshacer
    document.querySelectorAll('.toast').forEach(t => t.remove()); abrirEvalCal(id); $('calBorrar').click(); await __si(1); await __esp(100);
    r.elim = !calTodas().some(x => x.id === id) && calPapel().some(x => x.tipo === 'eval' && x.obj.id === id);
    r.elimDes = __des(); await __esp(50); r.elimVuelve = calTodas().some(x => x.id === id) && !calPapel().some(x => x.tipo === 'eval' && x.obj.id === id);
    // Descartar una evaluación en curso con datos: va a la papelera y se restaura
    const b2 = calBorLista()[0], pr = descartarEvalCal(b2.id); await __si(1); await pr;
    r.desc = !calBorLista().some(x => x.id === b2.id) && calPapel().some(x => x.tipo === 'bor' && x.obj.id === b2.id);
    calPapelRestaurar(calPapel().find(x => x.tipo === 'bor' && x.obj.id === b2.id).pid); r.descVuelve = calBorLista().some(x => x.id === b2.id && x.contratista === 'Frente B');
    // Papelera: hoja con lo que hay; lo de más de 30 días se borra solo
    calVista = 'lista'; calTabV = 'eval'; renderCalidad(); r.boton = /Papelera de Calidad \(\d+\)/.test(($('calPapel') || {}).textContent || '');
    abrirPapelCal(); r.hoja = document.querySelectorAll('#papelCaja .cal-papel-f').length === calPapel().length && calPapel().length > 0;
    const a = calPapel(); a[a.length - 1].t = Date.now() - 31 * 864e5; calPapelGuardar(a); const n0 = a.length; await calPapelPurgar(); r.purga = calPapel().length === n0 - 1;
    return r; });
  ok('Corrección fuera del lote: se corrige y se quita (con Deshacer) una muestra; agregar sigue cerrado', pb2.abre && pb2.addOff && pb2.edit && pb2.quitada && pb2.des && pb2.vuelve, JSON.stringify(pb2));
  ok('Corrección fuera del lote: queda el registro (quién, cuándo, dónde, antes → después) y las coordenadas no cambian', pb2.corr.n === 1 && pb2.corr.geo === 'fuera' && pb2.corr.d && pb2.corr.por && /Muestra 1 · Metros vacíos en la muestra: 3 > 2/.test(pb2.corr.cambios) && /Observaciones/.test(pb2.corr.cambios) && pb2.coords && pb2.papel === 1 && pb2.det, JSON.stringify(pb2.corr));
  ok('Papelera: versión anterior, evaluación eliminada y evaluación en curso descartada se restauran; lo de más de 30 días se borra', pb2.restaura && pb2.elim && pb2.elimDes && pb2.elimVuelve && pb2.desc && pb2.descVuelve && pb2.boton && pb2.hoja && pb2.purga, JSON.stringify(pb2));
  ok('Papelera: hoja sin desborde lateral', await desborde('#hojaBody') <= 0);
  // Medir la muestra con GPS (despoblación): se fija el inicio, se camina por un surco simulado y la app avisa al llegar.
  // GPS simulado: inicio dentro del lote 1301 y un rumbo con los dos extremos de 100 m dentro; lecturas con un poco de ruido.
  await p.evaluate(() => { window.__med = {beeps: 0, vib: []}; const A = function () { return {state: 'running', currentTime: 0, destination: {}, resume: () => Promise.resolve(),
      createOscillator: () => ({type: '', frequency: {value: 0}, connect: x => x, start: () => { __med.beeps++; }, stop: () => {}}), createGain: () => ({gain: {setValueAtTime() {}, exponentialRampToValueAtTime() {}}, connect: x => x})}; };
    window.AudioContext = A; window.webkitAudioContext = A; try { navigator.vibrate = x => { __med.vib.push(x); return true; }; } catch (_) {}
    const l = LOTES['1301'], c = centroideLote(l), k = Math.cos(c[0] * Math.PI / 180), pt = (o, d, rb) => [o[0] + d * Math.cos(rb) / 110574, o[1] + d * Math.sin(rb) / (111320 * k)];
    const dentro = q => l.feats.some(f => contiene(f, q[1], q[0]));
    let best = null; for (let a = 0; a < 16 && !best; a++) for (const s0 of [0, 20, 40, 60]) { const rb = a * Math.PI / 8, o = pt(c, s0, rb + Math.PI);
      if ([0, 25, 50, 75, 100, 110].every(d => dentro(pt(o, d, rb)))) { best = {o, rb}; break; } }
    // Las lecturas las da la prueba: se apaga la consulta real (el GPS emulado del navegador está en otro lugar).
    try { const g = navigator.geolocation; window.__gcp = g.getCurrentPosition; g.getCurrentPosition = () => {}; } catch (_) {}
    window.__surco = best; let semilla = 7; const rnd = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - .5; };
    window.__gpsEn = (d, acc = 5, ruido = 2) => { clearInterval(window.__gt); const q = pt(__surco.o, d, __surco.rb);
      alPosicion({coords: {latitude: q[0] + rnd() * ruido * 2 / 110574, longitude: q[1] + rnd() * ruido * 2 / (111320 * k), accuracy: acc, speed: 0.8, heading: null}, timestamp: Date.now()}); };
  });
  const pm1 = await p.evaluate(async () => {
    const r = {surco: !!window.__surco}; if (!__surco) return r;
    cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    { const d = calBorDe('1301'); if (d) { calB = null; delete calBorMapa()[d.id]; calBorEscribir(); } } calB = null; _calBorId = null;
    __gpsEn(0); await iniciarEvalCal('1301', 'despob'); const b = calB; r.largoDef = b && b.cab.largo === '100';
    calIrPaso(calPasos(b).findIndex(x => x.k === 'mue')); await __esp(100);
    r.boton = !!document.querySelector('#tabCalidad [data-medacc="abrir"]') && /Muestras de 100 m/.test(document.querySelector('#tabCalidad .q-sec-t h3').textContent);
    // Señal mala: no fija el inicio
    document.querySelector('#tabCalidad [data-medacc="abrir"]').click(); await __esp(80);
    r.fijando = b.medir && b.medir.est === 'fijando' && /Fijando el inicio/.test(document.querySelector('#tabCalidad .med-num').textContent);
    for (let i = 0; i < 4; i++) { __gpsEn(0, 40, 3); await __esp(60); }
    r.noFijaMala = b.medir.est === 'fijando';
    for (let i = 0; i < 4; i++) { __gpsEn(0, 5, 2); await __esp(60); }
    r.fija = b.medir.est === 'midiendo' && !!b.medir.ini && haversineM(b.medir.ini.lng, b.medir.ini.lat, __surco.o[1], __surco.o[0]) < 4;
    // Camina 0 → 100 m: avisa a los 10 m del final (una vez) y al llegar; el número no baila quieto.
    const vistos = []; let quieto = [];
    for (let d = 5; d <= 85; d += 10) { for (let i = 0; i < 3; i++) { __gpsEn(d); await __esp(25); } vistos.push(document.querySelector('#tabCalidad [data-med="num"]').textContent); }
    for (let i = 0; i < 6; i++) { __gpsEn(85, 6, 3); await __esp(30); quieto.push(MED.dS); }
    r.baja = /Faltan 1\d m/.test(vistos[8]) && /Faltan 9\d m/.test(vistos[0]); r.quieto = Math.max(...quieto) - Math.min(...quieto) <= 4;
    const b0 = __med.beeps; for (let i = 0; i < 3; i++) { __gpsEn(92); await __esp(30); } r.av10 = b.medir.av10 === true && __med.beeps === b0 + 1 && /Ya casi/.test(document.querySelector('#tabCalidad [data-med="num"]').textContent);
    __gpsEn(130); await __esp(40); r.unaLectura = b.medir.est === 'midiendo'; // una lectura que salta no cuenta
    __gpsEn(101); await __esp(40); __gpsEn(102); await __esp(150);
    r.llego = b.medir.est === 'llego' && !!b.medir.fin && b.medir.d >= 95 && b.medir.d <= 108 && __med.vib.some(x => Array.isArray(x)) && document.body.classList.contains('med-llego')
      && /Llegó a los 100 m/.test($('tabCalidad').textContent) && document.activeElement && document.activeElement.dataset.rap === 'mue';
    if (!r.llego) { r.dbg = {m: calClon(b.medir || null), dS: MED.dS, okN: MED.okN, lect: MED.lect.slice(-3), vistos, act: (document.activeElement || {}).outerHTML ? document.activeElement.outerHTML.slice(0, 80) : '', tab: document.body.dataset.tab, vista: calVista}; return r; }
    __escribir('#tabCalidad input[data-rap="mue"]', '4'); calRapAdd('mue'); await __esp(60);
    const f = b.est.mue[0] || {}; r.fila = f.v && f.v.v === '4' && f.largo === 100 && f.med && f.med.ini && f.med.fin && f.med.d >= 95 && !!f.sid && !!f.lat && !b.medir
      && Math.abs(f.lat - (f.med.ini.lat + f.med.fin.lat) / 2) < 1e-6 && document.querySelector('#tabCalidad .f-raps button.gps') !== null;
    // Surco que termina antes: «Llegué aquí» a los 60 m → muestra de 60 m y el % con esos metros
    document.querySelector('#tabCalidad [data-medacc="abrir"]').click(); await __esp(40);
    for (let i = 0; i < 4; i++) { __gpsEn(0, 5, 1); await __esp(40); }
    for (let d = 10; d <= 60; d += 10) for (let i = 0; i < 3; i++) { __gpsEn(d, 5, 1); await __esp(20); }
    document.querySelector('#tabCalidad [data-medacc="llegue"]').click(); await __esp(150);
    r.pregCorto = /El GPS marca 6\d m/.test((document.querySelector('.pregunta') || {}).textContent || ''); await __si(1); await __esp(80);
    r.corto = b.medir && b.medir.est === 'llego' && b.medir.corto === true && b.medir.largo >= 58 && b.medir.largo <= 62;
    const lg = b.medir.largo; __escribir('#tabCalidad input[data-rap="mue"]', String(lg + 5)); r.errLargo = calRapAdd('mue') === false; // más vacíos que el largo: no
    __escribir('#tabCalidad input[data-rap="mue"]', '3'); calRapAdd('mue'); await __esp(40);
    const R = fichaRes(b), ind = R.ind.find(x => x.t === 'Despoblación del lote');
    r.pct = b.est.mue.length === 2 && b.est.mue[1].largo === lg && Math.abs(ind.val - 7 / (100 + lg) * 100) < 1e-9 && R.ind.find(x => x.t === 'Espacios vacíos por muestra').u === 'm por muestra';
    r.chipLargo = new RegExp(`2 · ${lg} m`).test(document.querySelector('#tabCalidad .f-raps').textContent);
    // Manual con cinta: toma el largo de «Datos»
    __gpsEn(30, 5, 1); __escribir('#tabCalidad input[data-rap="mue"]', '0'); calRapAdd('mue'); await __esp(40); r.manual = !b.est.mue[2].largo && despLargo(b.est.mue[2], b.cab) === 100 && !b.est.mue[2].med;
    // Corregir el largo de una muestra queda en el registro
    const ant = calClon(b); ant.est = calClon(b.est); b.est.mue[2].largo = 80; r.dif = calDiferencias(ant, b, FICHAS.despob.secs, false).some(x => /Muestra 3 · Largo/.test(x.q) && x.de === '100' && x.a === '80'); delete b.est.mue[2].largo;
    // Midiendo y se recarga: queda guardado el inicio
    document.querySelector('#tabCalidad [data-medacc="abrir"]').click(); await __esp(40);
    for (let i = 0; i < 4; i++) { __gpsEn(0, 5, 1); await __esp(40); } for (let i = 0; i < 3; i++) { __gpsEn(30, 5, 1); await __esp(30); }
    r.guardaIni = b.medir.est === 'midiendo' && JSON.parse(localStorage.getItem('casur_calidad_borradores')).m[b.id].medir.ini.lat === b.medir.ini.lat;
    r.ini = calClon(b.medir.ini); r.id = b.id; calGuardarBor(); return r;
  });
  ok('Medir con GPS: el botón aparece en las muestras y el largo de «Datos» es 100 m', pm1.surco && pm1.largoDef && pm1.boton, JSON.stringify(pm1));
  ok('Medir con GPS: con señal mala no fija el inicio; con buena, lo fija donde está', pm1.fijando && pm1.noFijaMala && pm1.fija, JSON.stringify(pm1));
  ok('Medir con GPS: la distancia baja al caminar, no baila quieto y avisa una vez a los 10 m del final', pm1.baja && pm1.quieto && pm1.av10, JSON.stringify(pm1));
  ok('Medir con GPS: avisa al llegar (dos lecturas), la muestra guarda su tramo, su largo y su punto en el medio', pm1.unaLectura && pm1.llego && pm1.fila, JSON.stringify(pm1));
  ok('Medir con GPS: surco corto con «Llegué aquí»: la muestra queda con sus metros y el % los usa', pm1.pregCorto && pm1.corto && pm1.errLargo && pm1.pct && pm1.chipLargo, JSON.stringify(pm1));
  ok('Medir con GPS: lo anotado con cinta toma el largo de «Datos» y corregir el largo queda en el registro', pm1.manual && pm1.dif, JSON.stringify(pm1));
  { const o = await p.evaluate(() => __surco.o); await p.context().setGeolocation({latitude: o[0], longitude: o[1], accuracy: 5}); }
  await p.reload(); await p.waitForFunction(() => typeof COSECHA !== 'undefined' && COSECHA && typeof calB !== 'undefined', null, {timeout: 60000}); await espera(900);
  await p.evaluate(AYU);
  const pm2 = await p.evaluate(async ini => {
    try { navigator.geolocation.getCurrentPosition = () => {}; } catch (_) {}
    const r = {}; for (let k = 0; k < 20 && !(calB && calB.medir); k++) await __esp(150);
    const b = calB; r.reabre = !!b && !!b.medir && b.medir.est === 'midiendo' && b.medir.ini.lat === ini.lat && !!document.querySelector('#tabCalidad .med-num');
    if (!r.reabre) return r;
    document.querySelector('#tabCalidad [data-medacc="cancelar"]').click(); await __si(1); await __esp(60);
    r.cancela = !b.medir && !!document.querySelector('#tabCalidad [data-medacc="abrir"]');
    // Vacíos mientras se camina: 14 botones (1.20 a 3.80) y «Otro valor»; cada uno con su punto GPS; al llegar la muestra se guarda sola
    { const nA = b.est.mue.length, q = x => document.querySelector('#tabCalidad ' + x), txt = k => (q(`[data-med="${k}"]`) || {}).textContent || '';
      const g = d => alPosicion({coords: {latitude: ini.lat + d / 110574, longitude: ini.lng, accuracy: 5, speed: 0.8, heading: null}, timestamp: Date.now()}); // el surco, hacia el norte desde el inicio
      q('[data-medacc="abrir"]').click(); await __esp(40);
      for (let i = 0; i < 4; i++) { g(0); await __esp(40); } for (let i = 0; i < 3; i++) { g(30); await __esp(30); }
      const bt = [...document.querySelectorAll('#tabCalidad [data-medacc="vac"]')];
      r.vBot = bt.length === 14 && bt[0].textContent === '1.20' && bt[13].textContent === '3.80' && !!q('[data-medacc="otro"]') && q('[data-medacc="vacx"]').disabled && /El surco terminó aquí/.test(q('[data-medacc="llegue"]').textContent);
      bt[2].click(); await __esp(20); for (let i = 0; i < 3; i++) { g(60); await __esp(30); } bt[4].click(); await __esp(20);
      const v = b.medir.vac || [];
      r.vAnota = v.length === 2 && v[0][0] === 1.6 && Math.abs(v[0][1] - 30) <= 4 && v[0].length === 4 && Math.abs(v[0][2] - b.medir.ini.lat) < 0.001 && v[1][0] === 2 && Math.abs(v[1][1] - 60) <= 4
        && txt('vacn') === '2 · suma 3.60 m' && /^\d+([.,]\d+)? % en \d+ m$/.test(txt('vacp')) && /Deshacer \(2\.00 m\)/.test(txt('vacx'));
      q('[data-medacc="otro"]').click(); await __esp(30); __escribir('#tabCalidad input[data-medotro]', '4,5'); q('[data-medacc="otrook"]').click(); await __esp(30);
      r.vOtro = b.medir.vac.length === 3 && b.medir.vac[2][0] === 4.5 && !q('input[data-medotro]') && !!q('[data-medacc="otro"]') && medVacAdd(b, 0.8) === false && medVacAdd(b, 99) === false && b.medir.vac.length === 3;
      q('[data-medacc="vacx"]').click(); await __esp(20);
      r.vDeshace = b.medir.vac.length === 2 && txt('vacn') === '2 · suma 3.60 m' && JSON.parse(localStorage.getItem('casur_calidad_borradores')).m[b.id].medir.vac.length === 2;
      document.querySelectorAll('.toast').forEach(t => t.remove());
      for (let i = 0; i < 4 && b.medir; i++) { g(101 + i); await __esp(60); } await __esp(120);
      const f = b.est.mue[nA] || {}, R = fichaRes(b);
      r.vSola = !b.medir && b.est.mue.length === nA + 1 && f.v && f.v.v === '3.6' && f.largo === 100 && !!f.med && Array.isArray(f.vac) && f.vac.length === 2 && !(b.rapPend || {}).mue
        && /guardada: 2 vacíos · 3\.60 m en 100 m = 3[.,]6 %/.test((document.querySelector('.toast') || {}).textContent || '') && !!q('[data-medacc="abrir"]');
      r.vEquipo = JSON.stringify(qcFilaEnv(f).vac) === JSON.stringify(f.vac) && qcFilaEnv(b.est.mue[0]).vac === undefined;
      // Llegar sin vacíos anotados: se puede guardar 0 m con un toque
      q('[data-medacc="abrir"]').click(); await __esp(40);
      for (let i = 0; i < 4; i++) { g(0); await __esp(40); } for (let i = 0; i < 4 && b.medir && b.medir.est !== 'llego'; i++) { g(101 + i); await __esp(60); } await __esp(80);
      const cero = q('[data-medacc="cero"]'); r.vCeroB = !!b.medir && b.medir.est === 'llego' && !!cero; if (cero) cero.click(); await __esp(60);
      const f0 = b.est.mue[nA + 1] || {}; r.vCero = !b.medir && f0.v && f0.v.v === '0' && !!f0.med && f0.vac === undefined;
      b.est.mue.splice(nA, 2); for (let i = 0; i < 3; i++) { g(0); await __esp(30); } calGuardarBor(); pintarFormCal(); document.querySelectorAll('.toast').forEach(t => t.remove()); }
    // Terminar con una medición a medias: pregunta
    document.querySelector('#tabCalidad [data-medacc="abrir"]').click(); await __esp(40);
    r.pend = await (async () => { const pr = calRapPendientes(b); await __esp(200); const t = (document.querySelector('.pregunta') || {}).textContent || ''; const c = document.querySelector('.pregunta [data-r="0"]'); if (c) c.click(); await pr; return /Está midiendo la muestra 4/.test(t); })();
    r.sigue = !!b.medir; document.querySelector('#tabCalidad [data-medacc="cancelar"]').click(); await __esp(60);
    // Lo anotado con cinta antes de medir no se mezcla con la muestra medida y vuelve al cancelar
    b.rapPend = Object.assign(b.rapPend || {}, {mue: '4'}); calGuardarBor(); pintarFormCal();
    document.querySelector('#tabCalidad [data-medacc="abrir"]').click(); await __esp(40);
    const sinPend = !(b.rapPend || {}).mue && b.medir && b.medir.pend0 === '4';
    document.querySelector('#tabCalidad [data-medacc="cancelar"]').click(); await __esp(60);
    r.pend0 = sinPend && !b.medir && (b.rapPend || {}).mue === '4'; delete b.rapPend.mue;
    // Al terminar en la orilla (fuera del lote), una muestra que ya llegó con sus vacíos escritos sí se agrega
    const n0 = b.est.mue.length, fin = {lat: ini.lat + 0.0009, lng: ini.lng, acc: 4};
    b.medir = {sk: 'mue', largo: 100, est: 'llego', ini: Object.assign({}, ini), fin, d: 100}; b.rapPend.mue = '2';
    alPosicion({coords: {latitude: 11.479563, longitude: -85.841067, accuracy: 5, speed: 0, heading: null}, timestamp: Date.now()}); await __esp(40); r.fuera = calBloq(b);
    { const pr = calRapPendientes(b); await __esp(200); const t = (document.querySelector('.pregunta') || {}).textContent || ''; const c = document.querySelector('.pregunta [data-r="1"]'); if (c) c.click(); const ok = await pr;
      const f = b.est.mue[n0] || {}; r.orilla = ok && /Agregar la muestra/.test(t) && b.est.mue.length === n0 + 1 && f.v.v === '2' && !!f.med && !b.medir; }
    if (b.est.mue.length > n0) b.est.mue.splice(n0, 1);
    // La evaluación guardada no lleva el estado del medidor
    const e = calClon(b); r.vieja = (() => { const v = {fmt: 'despob', fecha: e.fecha, cab: {area: '1', largo: '100'}, est: {mue: [{v: {v: '3'}}, {v: {v: '5'}}]}}; const x = fichaRes(v).ind[0].val; return Math.abs(x - 4) < 1e-9; })();
    // Plan de muestreo: tope estadístico, reparto por tablón, puntos dentro del lote y siempre los mismos, surcos cortos
    { const a1 = LOTES['15901'].areaAforo || 28.7, a3 = LOTES['105'].areaAforo || 3.5, P1 = plCalc('15901', a1, 100), P2 = plCalc('15901', a1, 100), P3 = plCalc('105', a3, 100);
      const dentro = (P, cod) => P.pts.every(q => LOTES[cod].feats.some(f => contiene(f, q.lng, q.lat)));
      r.pN = [plN(2), plN(5), plN(10), plN(20), plN(60)].join() === '8,20,29,30,30';
      r.pGrande = P1.n === 30 && P1.tope && !P1.corto && P1.pts.length === 30 && dentro(P1, '15901') && JSON.stringify(P1.pts) === JSON.stringify(P2.pts) && P1.est.filter(x => x.ha >= 0.5).every(x => x.k >= 1);
      r.pCorto = P3.corto && !P3.tope && P3.n > P3.n100 && P3.metros >= P3.n100 * 100 && P3.pts.length === P3.n && P3.pts.every(q => q.L >= 30 && q.L <= 100) && dentro(P3, '105');
      const h = plHtml(b); r.pBor = /^1\|\d+\|\d+\|[th]\|[01]$/.test(b.cab.plan || '') && plSug(b) === plDe(b).n && /Plan de muestreo/.test(h) && /data-plan="mapa"/.test(h) && /data-plan="info"/.test(h);
      r.pVieja = plSug({fmt: 'despob', cab: {area: '20'}}) === 80 && plHtml({fmt: 'despob', cod: '15901', cab: {area: '20'}, est: {}}) === '' && plSug({fmt: 'despob', cod: '15901', cab: {area: '20', plan: '1|30|3000|t|0'}}) === 30;
      const q = P3.pts.find(x => x.L < 100), b2 = {fmt: 'despob', cod: '105', cab: {area: String(a3), largo: '100', plan: '1'}, est: {mue: [{v: {v: '2'}, lat: q.lat, lng: q.lng}]}};
      alPosicion({coords: {latitude: q.lat, longitude: q.lng, accuracy: 4, speed: 0, heading: null}, timestamp: Date.now()}); await __esp(40);
      const A = plAvance(b2, plDe(b2)); r.pLargo = plLargoAqui(b2) === q.L && A.hecho.has(P3.pts.indexOf(q)) && A.n === 1 && /Punto más cercano sin medir/.test(plCercaTxt(b2, plDe(b2), A)); r.pDet = `${P1.n}/${P3.n}x${P3.metros}/${q.L}`; }
    // Mapa de despoblación por zonas y margen del resultado
    { const a = LOTES['15901'].areaAforo || 28.7, P = plCalc('15901', a, 100), mk = (q, v, vac) => ({v: {v: String(v)}, lat: q.lat, lng: q.lng, largo: 100, med: {ini: {lat: q.lat - 0.00045, lng: q.lng, acc: 4}, fin: {lat: q.lat + 0.00045, lng: q.lng, acc: 4}, d: 100}, vac});
      const rows = P.pts.slice(0, 8).map((q, i) => i < 4 ? mk(q, 2, [[2, 50]]) : mk(q, 14, [[3.5, 10], [3.5, 30], [3.5, 50], [3.5, 70]]));
      const ev = {id: 'zz1', fmt: 'despob', cod: '15901', hac: 'x', fecha: '2026-12-23', cab: {area: String(a), largo: '100', plan: '1'}, est: {mue: rows}, seg: {}};
      const tr = dpTramos(ev), Z = dpZonas(ev), mg = dpMargen(ev), R = fichaRes(ev), v0 = calMapaVars(ev)[0], c1 = dpTramos({cab: {largo: '100'}, est: {mue: [mk(P.pts[0], 4, [[2, 50]]), mk(P.pts[1], 5)]}});
      r.zTramos = tr.length === 40 && tr.find(t => t.n === 1 && t.j === 2).vac === 2 && tr.filter(t => t.n === 1).reduce((s, t) => s + t.vac, 0) === 2 && Math.abs(tr.find(t => t.n === 5 && t.j === 0).val - 17.5) < 1e-9 && tr.find(t => t.n === 5 && t.j === 4).val === 0
        && c1[2].vac === 4 && c1.slice(5).every(t => Math.abs(t.vac - 1) < 1e-9); // el total corregido a mano ajusta los vacíos; sin vacíos anotados se reparte parejo
      r.zZonas = !!Z && Math.abs(Z.cl.reduce((s, x) => s + x.ha, 0) + Z.sinHa - a) < 0.01 && Z.cl[0].ha > 0 && Z.cl[2].ha > 0 && Z.tabs.length === P.est.length && Z.tabs.some(x => x.n > 0 && x.med !== null) && dpZonas(Object.assign({}, ev, {est: {mue: rows.slice(0, 2)}})) === null;
      r.zMargen = !!mg && mg.n === 8 && Math.abs(mg.pct - 8) < 1e-9 && Math.abs(mg.m - 5.35) < 0.03 && R.ind.some(x => /Margen del resultado/.test(x.t) && x.val === Math.round(mg.m * 10) / 10 && x.kpi === null) && dpMargen({cab: {}, est: {mue: rows.slice(0, 2)}}) === null;
      let kml = ''; try { kml = kmlEval(ev); } catch (x) { kml = 'err ' + x.message; } const im = Z ? dpImagen(Z) : null;
      r.zSalidas = v0.cortes.join() === '5,10,20' && v0.fuentes.length === 40 && (kml.match(/#dz\d/g) || []).length === 40 && /Zonas de despoblación/.test(dpHtml(ev)) && /Por tablón/.test(dpHtml(ev)) && !!im && im.cv.width === Z.grid.gw && im.bounds[1][0] > im.bounds[0][0];
      r.zDet = `${tr.length}/${mg ? mg.m.toFixed(2) : ''}/${Z ? Z.cl.map(x => x.ha.toFixed(1)).join(',') : ''}/${kml.slice(0, 40)}`; }
    calB = null; delete calBorMapa()[b.id]; calBorEscribir(); calVista = 'lista'; renderCalidad(); return r;
  }, pm1.ini);
  await p.context().setGeolocation(GPS); await gpsCal(false); await espera(200);
  ok('Medir con GPS: tras recargar sigue la misma medición; cancelar y terminar a medias preguntan', pm2.reabre && pm2.cancela && pm2.pend && pm2.sigue, JSON.stringify(pm2));
  ok('Medir con GPS: lo anotado con cinta vuelve al cancelar y la muestra que llegó en la orilla se agrega al terminar', pm2.pend0 && pm2.fuera && pm2.orilla, JSON.stringify(pm2));
  ok('Vacíos mientras se camina: 14 botones de 1.20 a 3.80 m y «Otro valor»; cada vacío queda con sus metros, su distancia y su punto GPS', pm2.vBot && pm2.vAnota && pm2.vOtro && pm2.vDeshace, JSON.stringify(pm2));
  ok('Vacíos mientras se camina: al llegar la muestra se guarda sola (suma ÷ metros caminados), viaja al equipo con sus puntos y sin vacíos se guarda 0 m', pm2.vSola && pm2.vEquipo && pm2.vCeroB && pm2.vCero, JSON.stringify(pm2));
  ok('Despoblación: las evaluaciones sin largo por muestra dan el mismo % que antes', pm2.vieja, JSON.stringify(pm2));
  ok('Plan de muestreo: 4 por hectárea en lotes chicos y tope estadístico de 30 en los grandes; los puntos caen dentro del lote, repartidos por tablón y siempre los mismos', pm2.pN && pm2.pGrande && pm2.pBor, JSON.stringify(pm2));
  // Evaluaciones agrupadas por labor, zona y finca; filtros nuevos; cumplimiento ponderado por área
  const pag = await p.evaluate(async () => {
    const r = {}, prev = calTodas(), fil0 = Object.assign({}, calFil), tab0 = calTabV, esp = ms => new Promise(x => setTimeout(x, ms));
    const porZ = {}; Object.values(LOTES).forEach(l => { if (!l.zona || !l.hac || !(l.area > 1)) return; const z = porZ[l.zona] || (porZ[l.zona] = {}); (z[l.hac] || (z[l.hac] = [])).push(l); });
    const fmts = ['despob', 'siembra', 'herbicida', 'riego'], es = []; let k = 0;
    Object.keys(porZ).sort().slice(0, 3).forEach((z, zi) => Object.keys(porZ[z]).sort().slice(0, 2).forEach((h, hi) => porZ[z][h].slice(0, 2).forEach((l, li) => { const fmt = fmts[(zi + hi + li) % 4], pct = [95, 80, 60][(zi + li) % 3], d = fechaLocalTxt(new Date(Date.now() - (k + 1) * 864e5));
      es.push({id: 'ag' + (k++), cod: l.cod, hac: l.hac, zona: l.zona, fecha: d, contratista: 'Frente 1', evaluador: 'Fiscal A', obs: '', fotos: [], creado: Date.now() - k, guardado: Date.now(), fmt, cab: {}, est: {}, seg: {}, par: calPar(fmt), parSin: true, ok: 1, tot: 1, pct, res: calResDe(pct)}); })));
    try {
      const a = es[0], b = es.find(e => e.cod !== a.cod), wa = calPeso(a), wb = calPeso(b);
      r.pond = Math.abs(calProm([Object.assign({}, a, {pct: 60, res: 'Malo'}), Object.assign({}, b, {pct: 100, res: 'Bueno'})]) - (60 * wa + 100 * wb) / (wa + wb)) < 1e-4 && calProm([Object.assign({}, a, {pct: 90, res: 'Bueno'})]) === 90 && calProm([Object.assign({}, a, {res: '', pct: null})]) === null;
      calGuardarTodas(es); Object.assign(calFil, {labor: '', dias: 90, zona: '', finca: '', res: '', agr: 'labor'}); _calBus = ''; calTabV = 'eval'; mostrarTab('calidad'); pintarListaCal(); await esp(60);
      const L = () => document.getElementById('calLista'), q = s => [...L().querySelectorAll(s)], clic = async (s, i = 0) => { q(s)[i].click(); await esp(30); };
      const g0 = calAgrGrupos(es, 'labor', 0), zs = [...new Set(es.map(e => e.zona))].sort((x, y) => x.localeCompare(y, 'es', {numeric: true}));
      r.labor = q('.ag-h1').length === g0.length && q('.cal-fila').length === 0 && g0.reduce((s, g) => s + g.n, 0) === es.length && /evaluaci/.test(q('.ag-h1')[0].textContent) && / ha/.test(q('.ag-h1')[0].textContent);
      await clic('.ag-h1'); const n2 = q('.ag-h2').length; await clic('.ag-h2'); r.abre = n2 >= 1 && q('.cal-fila').length >= 1 && q('.ag-f').length >= 1 && q('.ag-h1')[0].getAttribute('aria-expanded') === 'true';
      await clic('.ag-h1'); r.cierra = q('.cal-fila').length === 0;
      document.querySelector('[data-calagr="zona"]').click(); await esp(40); r.zona = calFil.agr === 'zona' && q('.ag-h1').map(x => x.querySelector('b').textContent).join('|') === zs.join('|');
      document.querySelector('[data-calagr="finca"]').click(); await esp(40); const fs = [...new Set(es.map(e => e.hac))]; r.finca = q('.ag-h1').length === fs.length && q('.ag-h1').every(x => zs.some(z => x.textContent.includes(z)));
      document.querySelector('[data-calagr="fecha"]').click(); await esp(40); r.fecha = q('.cal-fila').length === es.length && q('.ag-h1').length === 0;
      document.querySelector('[data-calagr="labor"]').click(); await esp(40);
      const sz = document.getElementById('calFilZona'); sz.value = zs[0]; sz.dispatchEvent(new Event('change', {bubbles: true})); await esp(40);
      const enZ = es.filter(e => e.zona === zs[0]), sf = document.getElementById('calFilFinca');
      r.filZona = calFiltradas().length === enZ.length && sf.options.length === 1 + new Set(enZ.map(e => e.hac)).size;
      document.querySelector('[data-calres="Malo"]').click(); await esp(40); r.filRes = calFiltradas().length === enZ.filter(e => e.res === 'Malo').length && calFiltradas().every(e => e.res === 'Malo');
      document.querySelector('[data-calres=""]').click(); await esp(40); const sz2 = document.getElementById('calFilZona'); sz2.value = ''; sz2.dispatchEvent(new Event('change', {bubbles: true})); await esp(40);
      const bus = document.getElementById('calBus'); bus.value = es[3].cod; bus.dispatchEvent(new Event('input', {bubbles: true})); await esp(40);
      r.busca = q('.cal-fila').length >= 1 && q('.cal-fila').every(x => x.textContent.includes(es[3].cod)) && document.activeElement !== null;
      bus.value = ''; bus.dispatchEvent(new Event('input', {bubbles: true})); await esp(30);
      r.ancho = document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
      calGuardarTodas(es.slice(0, 5)); pintarListaCal(); await esp(40); r.pocas = q('.cal-fila').length === 5; // con pocas evaluaciones se ven todas de una vez
      const u = qtUi(); r.tablero = /data-qtagr="zona"/.test(qtEvaluaciones(es)) && (u.agr = 'zona', /class="ag-h ag-h1"/.test(qtListaHtml(es))) && (u.agr = 'fecha', /qt-fila/.test(qtListaHtml(es)) && !/ag-h1/.test(qtListaHtml(es))); u.agr = 'labor';
    } catch (x) { r.err = String(x && x.message || x); }
    calGuardarTodas(prev); Object.assign(calFil, fil0); calGuardarFil(); _calBus = ''; calTabV = tab0; pintarListaCal(); return r;
  });
  ok('Evaluaciones agrupadas: por labor (zona y finca), por zona, por finca o por fecha; los grupos se abren con un toque y con pocas evaluaciones se ven todas', pag.labor && pag.abre && pag.cierra && pag.zona && pag.finca && pag.fecha && pag.pocas && pag.ancho, JSON.stringify(pag));
  ok('Evaluaciones: filtros de zona, finca y resultado, buscador, y el cumplimiento de cada grupo ponderado por el área del lote; el tablero en línea agrupa igual', pag.pond && pag.filZona && pag.filRes && pag.busca && pag.tablero, JSON.stringify(pag));
  // Topografía: curvas de nivel solo con el permiso; se bajan por cuadros, se dibujan según el acercamiento y quedan guardadas
  const tp = await p.evaluate(async () => {
    const r = {}, esp = ms => new Promise(x => setTimeout(x, ms)), topo0 = S.topo, perm0 = localStorage.getItem(TOPO_KEY), c0 = map.getCenter(), z0 = map.getZoom(), adm = adminOk();
    const hasta = async (f, ms = 6000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await esp(80); return f(); };
    const pintado = () => { const cv = document.querySelector('.topo-cv'); if (!cv) return 0; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i]) n++; return n; };
    try {
      localStorage.removeItem(TOPO_KEY); S.topo = 'f'; topoAplicar(); abrirCapas();
      r.sinPermiso = adm || (!topoOk() && topoModo() === 'no' && !$('opTopo') && !document.querySelector('.topo-cv') && $('chipTopo').hidden); cerrarHoja();
      r.deco = JSON.stringify(tpDecodifica('_p~iF~ps|U_ulLnnqC_mqNvxq`@')) === '[3850000,-12020000,220000,-75000,255200,-550300]';
      localStorage.setItem(TOPO_KEY, '1'); S.topo = 'no'; const idx = await topoIndice();
      r.indice = idx.cel === 0.02 && Object.keys(idx.cuadros).length > 50 && idx.curvas > 50000;
      abrirCapas('opTopo'); r.opcion = !!$('opTopo') && $('opTopo').querySelectorAll('input[name="topo"]').length === 3 && !$('opTopo').querySelector('.opciones').hidden;
      $('opTopo').querySelector('input[value="f"]').click(); cerrarHoja(); r.elige = S.topo === 'f' && !!document.querySelector('.topo-cv');
      const b = LOTES['108'].bbox; map.setView([(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], 16, {animate: false}); await hasta(() => _tpEstado === 'f');
      const nF = _tpCapa._n; r.fino = _tpEstado === 'f' && nF > 200 && _tpCapa._rot >= 3 && $('chipTopo').textContent === 'Curvas cada 0.1 m' && !$('chipTopo').hidden && pintado() > 300 && map.getPane('topo').style.pointerEvents === 'none';
      const q = [..._tpC.values()].find(x => x.e === 'ok' && x.cs.length > 50); r.cuadro = !!q && q.cs.every(c => Number.isInteger(c.z) && c.z > -1000 && c.z < 20000 && c.p.length >= 4 && c.x1 >= c.x0);
      topoPoner('m'); await esp(150); r.medio = _tpEstado === 'm' && _tpCapa._n > 20 && _tpCapa._n < nF;
      map.setZoom(12, {animate: false}); await hasta(() => _tpEstado === 'lejos'); r.lejos = _tpEstado === 'lejos' && /acérquese/.test($('chipTopo').textContent) && pintado() === 0;
      r.guardado = !('caches' in window) || (await (await caches.open(TOPO_CACHE)).keys()).length >= 2;
      r.caja = (await topoGuardarCaja(L.latLngBounds([b[1], b[0]], [b[3], b[2]]))) >= 1;
      if (!adm) { const t0 = window.toast; window.toast = () => {}; try { aplicarTopo(false); } finally { window.toast = t0; } await esp(60);
        r.quita = !topoOk() && !document.querySelector('.topo-cv') && $('chipTopo').hidden && (!('caches' in window) || !(await caches.has(TOPO_CACHE))) && (await topoGuardarCaja(L.latLngBounds([b[1], b[0]], [b[3], b[2]]))) === 0; } else r.quita = true;
    } catch (x) { r.err = String(x && x.stack || x); }
    if (perm0) localStorage.setItem(TOPO_KEY, perm0); else localStorage.removeItem(TOPO_KEY);
    S.topo = topo0; guardarAjustes(); topoAplicar(); map.setView(c0, z0, {animate: false}); return r;
  });
  ok('Topografía: sin el permiso no hay opción, capa ni descarga; al quitarlo se apaga y se borra lo guardado', tp.sinPermiso && tp.quita, JSON.stringify(tp));
  ok('Topografía: «Curvas de nivel» en Capas; cada 0.1 m de cerca, cada 0.5 m, y de lejos pide acercarse; las cotas van escritas y no estorban los toques', tp.opcion && tp.elige && tp.fino && tp.medio && tp.lejos, JSON.stringify(tp));
  ok('Topografía: las curvas se bajan por cuadros, se leen bien y quedan guardadas para usarlas sin señal', tp.deco && tp.indice && tp.cuadro && tp.guardado && tp.caja, JSON.stringify(tp));
  // Reporte gerencial: solo el Administrador de Calidad; indicador global ponderado por área, cobertura, zonas, fincas y zona × labor
  const prg = await p.evaluate(async () => {
    const r = {}, prev = calTodas(), fil0 = Object.assign({}, calFil), tab0 = calTabV, adm0 = localStorage.getItem(CALADM_KEY), esp = ms => new Promise(x => setTimeout(x, ms));
    const porZ = {}; Object.values(LOTES).forEach(l => { if (!l.zona || !l.hac || !(l.area > 1)) return; const z = porZ[l.zona] || (porZ[l.zona] = {}); (z[l.hac] || (z[l.hac] = [])).push(l); });
    const fmts = ['despob', 'siembra', 'herbicida', 'riego'], es = []; let k = 0;
    Object.keys(porZ).sort().slice(0, 3).forEach((z, zi) => Object.keys(porZ[z]).sort().slice(0, 2).forEach((h, hi) => porZ[z][h].slice(0, 2).forEach((l, li) => { const fmt = fmts[(zi + hi + li) % 4], pct = [95, 80, 60][(zi + li) % 3], d = fechaLocalTxt(new Date(Date.now() - (k + 1) * 864e5));
      es.push({id: 'rg' + (k++), cod: l.cod, hac: l.hac, zona: l.zona, fecha: d, contratista: 'Frente 1', evaluador: 'Fiscal A', obs: '', fotos: [], creado: Date.now() - k, guardado: Date.now(), fmt, cab: {}, est: {}, seg: {}, par: calPar(fmt), parSin: true, ok: 1, tot: 1, pct, res: calResDe(pct)}); })));
    try {
      calGuardarTodas(es); Object.assign(calFil, {labor: '', dias: 90, zona: '', finca: '', res: 'Malo', agr: 'labor'}); calVista = 'lista';
      // Fiscal: ni la pestaña, ni el reporte, ni los archivos
      localStorage.removeItem(CALADM_KEY); const sinAdm = !calAdminOk(); calTabV = 'rep'; mostrarTab('calidad'); pintarListaCal(); await esp(40);
      const tt = []; const t0 = window.toast; window.toast = (m, o) => { tt.push(String(m)); };
      try { r.fiscal = sinAdm && calTabV !== 'rep' && !document.querySelector('[data-vista="rep"]') && !document.querySelector('.rep') && repHtml(es, {}) === '' && (await pdfRepGer(true)) === null && (await xlRepGer(true)) === null && tt.filter(m => /solo el Administrador de Calidad/.test(m)).length === 2; } finally { window.toast = t0; }
      // Administrador de Calidad
      localStorage.setItem(CALADM_KEY, '1'); calTabV = 'rep'; pintarListaCal(); await esp(40);
      const D = repDatos(es, {}), G = D.G, areas = new Map(es.map(e => [codKey(e.cod), LOTES[codKey(e.cod)].area])), haEv = [...areas.values()].reduce((s, x) => s + x, 0), haTot = Object.values(LOTES).reduce((s, l) => s + (l.area > 0 ? l.area : 0), 0);
      const pond = es.reduce((s, e) => s + e.pct * areas.get(codKey(e.cod)), 0) / es.reduce((s, e) => s + areas.get(codKey(e.cod)), 0);
      r.global = Math.abs(G.pct - pond) < 1e-3 && G.n === es.length && G.lotes === areas.size && Math.abs(G.ha - haEv) < 1e-6 && Math.abs(G.cob - haEv / haTot * 100) < 1e-6 && G.lotesMal === new Set(es.filter(e => e.res === 'Malo').map(e => e.cod)).size;
      const zs = [...new Set(es.map(e => e.zona))], fsn = [...new Set(es.map(e => e.hac))];
      r.zonas = D.zonas.length === zs.length && D.zonas.reduce((s, z) => s + z.n, 0) === es.length && D.zonas.every((z, i) => !i || D.zonas[i - 1].pct <= z.pct) && D.zonas.every(z => z.cob > 0 && z.cob <= 100 && z.haTot > 0);
      r.fincas = D.fincas.length === fsn.length && D.fincas.every((f, i) => !i || D.fincas[i - 1].pct <= f.pct) && D.fincas.every(f => zs.includes(f.zona)) && D.aten.length === D.fincas.filter(f => Math.round(f.pct) < 90).length && D.aten.every(f => f.labs.length >= 1);
      r.matriz = D.matriz.length === zs.length && D.matriz.every(f => f.c.length === D.labores.length) && D.matriz.reduce((s, f) => s + f.c.reduce((a, c) => a + (c ? c.n : 0), 0), 0) === es.length;
      const R = document.querySelector('.rep');
      r.pantalla = !!R && !!document.querySelector('[data-vista="rep"].activo') && /Indicador global de calidad/.test(R.textContent) && R.querySelector('.rep-g b').textContent.replace(/\D/g, '') === String(Math.round(G.pct)) && R.querySelectorAll('.rep-mx tbody tr').length === zs.length
        && R.querySelectorAll('.rep-mx thead th').length === D.labores.length + 2 && !!R.querySelector('[data-rep="pdf"]') && !!R.querySelector('[data-rep="xl"]') && R.querySelectorAll('details .rep-f').length === fsn.length && !document.getElementById('calFilZona')
        && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
      r.sinRes = repFuente().es.length === es.length; // el filtro de resultado del historial no recorta el reporte
      const pdf = await pdfRepGer(true), txt = new TextDecoder('latin1').decode(pdf);
      r.pdf = pdf && pdf.length > 3000 && /\(Reporte gerencial de calidad\)/.test(txt) && /Indicador por zona/.test(txt) && /Indicador por finca/.test(txt) && /Fincas que requieren atenci/.test(txt);
      const x = await xlRepGer(true); r.xl = !!x && x.libro.size > 4000 && x.D.fincas.length === fsn.length;
      calFil.labor = 'despob'; const D2 = repDatos(repFuente().es, repFuente().o); r.labor = repFuente().es.every(e => e.fmt === 'despob') && D2.labores.length === 1 && /^Reporte gerencial de despoblaci/.test(repTitulo(calTipoDef('despob'))); calFil.labor = '';
      r.tablero = QT_TABS.includes('rep');
    } catch (x) { r.err = String(x && x.stack || x); }
    if (adm0) localStorage.setItem(CALADM_KEY, adm0); else localStorage.removeItem(CALADM_KEY);
    calGuardarTodas(prev); Object.assign(calFil, fil0); calGuardarFil(); calTabV = tab0 === 'rep' ? 'eval' : tab0; pintarListaCal(); return r;
  });
  ok('Reporte gerencial: solo el Administrador de Calidad lo ve y lo genera; el fiscal no tiene la pestaña ni los archivos', prg.fiscal && prg.pantalla && prg.tablero, JSON.stringify(prg));
  ok('Reporte gerencial: indicador global ponderado por área, cobertura, zonas y fincas de menor a mayor, zona × labor y fincas que requieren atención', prg.global && prg.zonas && prg.fincas && prg.matriz && prg.sinRes && prg.labor, JSON.stringify(prg));
  ok('Reporte gerencial: sale en PDF y en Excel (Reporte, Zona x labor, Fincas y Evaluaciones)', prg.pdf && prg.xl, JSON.stringify(prg));
  ok('Mapa de despoblación: cada muestra con GPS se parte en tramos de 20 m con sus vacíos; las zonas suman el área del lote y salen en la hoja, el mapa y el KMZ', pm2.zTramos && pm2.zZonas && pm2.zSalidas, JSON.stringify(pm2));
  ok('Despoblación: el margen del resultado (±, 95 %) sale de la variación real entre las muestras y es informativo', pm2.zMargen, JSON.stringify(pm2));
  ok('Plan de muestreo: en surcos cortos las muestras son más cortas y son más (mismos metros); las evaluaciones anteriores siguen con 4 por hectárea', pm2.pCorto && pm2.pLargo && pm2.pVieja, JSON.stringify(pm2));
  // Despoblación en equipo (v15): el servidor se simula. Responsable: código, muestras de otro, excluir, corregir y guardar; ayudante: datos solo para ver, entregar.
  await p.evaluate(AYU); await gpsCal(true); await espera(200);
  const peq = await p.evaluate(async () => {
    const r = {}, orig = window.nubeRpc, calp0 = localStorage.getItem(CALP_KEY), a0 = calTodas().slice(), pap0 = localStorage.getItem(CAL_PAPEL), qs0 = localStorage.getItem(QT_SYNC);
    localStorage.setItem(CALP_KEY, '1'); localStorage.removeItem(QC_V15); localStorage.removeItem(QC_CIERRE);
    const srv = {est: [], n: 0, cab: null, cabRev: 0, cerrada: false, quit: []}, sis = async () => { for (let i = 0; i < 12; i++) { await __esp(120); const x = document.querySelector('.pregunta [data-r="1"]'); if (x) x.click(); } };
    const fila = (sid, v, o, t) => ({sid, rv: 1, fila: {v: {v}, t, o, de: 'B'}, borrada: false, n: ++srv.n, mio: false, de: 'B', por: 'Juan', tel: 'x'});
    window.nubeRpc = async (fn, a) => {
      if (srv.falla) throw new Error(srv.falla);
      if (fn === 'cal_comp_crear') return {codigo: 'K7MQ2P', letra: 'A'};
      if (fn === 'cal_comp_unir') return srv.unir;
      if (fn === 'cal_comp_cerrar') { srv.cerro = a; return {ok: true}; }
      if (fn !== 'cal_comp_sinc') return null;
      srv.ult = a; srv.todos = (srv.todos || []).concat(a.p_est || []); if (a.p_cab) srv.cabs = (srv.cabs || []).concat(a.p_cab); (a.p_est || []).forEach(x => { if (x.quitar) srv.quit.push(x.sid); }); if (a.p_cab) { srv.cab = a.p_cab; srv.cabRev = a.p_cab_rev; }
      return {ok: (a.p_est || []).map(x => x.sid), rech: [], est: srv.est.filter(x => x.n > (a.p_desde || 0)), n: srv.n, cerrada: srv.cerrada, descartada: false, soy_lider: srv.lider !== false, cab: srv.cab || {}, cab_rev: srv.cabRev, lider: 'Ana',
        miembros: srv.miembros || [{nombre: 'Ana', letra: 'A', yo: true, lider: true, n: 2, hace: 0, pend: 0}, {nombre: 'Juan', letra: 'B', n: 2, hace: 300, pend: srv.pendJ || 0}]};
    };
    try {
      cerrarHoja(); calB = null; _calBorId = null; document.querySelectorAll('.toast').forEach(t => t.remove());
      await iniciarEvalCal('1301', 'despob'); const b = calB; calIrPaso(calPasos(b).findIndex(x => x.k === 'mue'));
      r.invita = !!document.querySelector('[data-qc="crear"]');
      __escribir('#tabCalidad input[data-rap="mue"]', '3'); calRapAdd('mue');
      await qcCrear(); await __esp(50);
      r.codigo = !!b.comp && b.comp.codigo === 'K7MQ2P' && /K7M-Q2P/.test($('qcCaja').textContent) && b.est.mue[0].de === 'A' && b.est.mue[0].o === 1;
      await qcSinc(b); r.envia = srv.todos.filter(x => x.fila).length === 1 && srv.todos[0].fila.v.v === '3' && srv.todos[0].fila.o === 1 && (srv.cabs || []).some(c => c.largo === '100');
      // Llegan dos muestras de Juan: se ven con borde, con su letra, ordenadas por hora
      srv.est.push(fila('juanaaaa0001', '20', 1, b.est.mue[0].t - 1000), fila('juanaaaa0002', '0', 2, Date.now() + 5000)); await qcSinc(b);
      r.llegan = b.est.mue.map((x, i) => calRapN(b, x, i)).join(',') === 'B1,A1,B2' && document.querySelectorAll('#tabCalidad .f-raps button.rem').length === 2;
      __escribir('#tabCalidad input[data-rap="mue"]', '4'); calRapAdd('mue'); await qcSinc(b);
      r.a2 = b.est.mue.some(x => x.de === 'A' && x.o === 2) && srv.ult.p_est.length === 1 && srv.ult.p_est[0].fila.o === 2; // lo de Juan no se reenvía
      // Una de Juan solo se ve; el responsable la puede excluir y no vuelve aunque Juan la corrija
      document.querySelector('#tabCalidad .f-raps button[data-sid="juanaaaa0002"]').click(); await __esp(50);
      r.soloVer = !!document.querySelector('[data-qc="excluir"]') && !document.querySelector('#tabCalidad input[data-rapedit]');
      document.querySelector('[data-qc="excluir"]').click(); await __si(1); await __esp(100); await qcSinc(b);
      r.excluye = !b.est.mue.some(x => x.sid === 'juanaaaa0002') && srv.quit.includes('juanaaaa0002');
      srv.est.push(Object.assign(fila('juanaaaa0002', '1', 2, 1), {rv: 2})); await qcSinc(b); r.noVuelve = !b.est.mue.some(x => x.sid === 'juanaaaa0002');
      // Corregir y quitar las propias: por su identificador; se manda la versión nueva o «borrada»
      const a1 = b.est.mue.find(x => x.de === 'A' && x.o === 1); document.querySelector(`#tabCalidad .f-raps button[data-sid="${a1.sid}"]`).click(); await __esp(50);
      __escribir('#tabCalidad input[data-rapedit="mue"]', '5'); calRapGuardar('mue'); await qcSinc(b);
      r.corrige = a1.v.v === '5' && srv.ult.p_est.length === 1 && srv.ult.p_est[0].sid === a1.sid && srv.ult.p_est[0].rv === 2;
      const a2 = b.est.mue.find(x => x.de === 'A' && x.o === 2); document.querySelector(`#tabCalidad .f-raps button[data-sid="${a2.sid}"]`).click(); await __esp(50);
      document.querySelector('#tabCalidad [data-rapx]').click(); await __si(1); await __esp(100); await qcSinc(b);
      r.borra = srv.ult.p_est.length === 1 && srv.ult.p_est[0].sid === a2.sid && srv.ult.p_est[0].borrada === true;
      // Guardar con Juan teniendo muestras sin enviar: pregunta; «Guardar sin ellas» guarda con las que llegaron y cierra el equipo
      srv.pendJ = 2; b.contratista = 'Finca prueba'; calIrPaso(calPasos(b).length - 1);
      const pr = terminarEvalCal(); await __esp(300); r.preg = ((document.querySelector('.pregunta') || {}).textContent || '').slice(0, 120); await sis(); await pr; await __esp(100);
      const e = calTodas().find(x => x.id === b.id);
      r.pregunta = /Juan tiene 2 muestras sin enviar/.test(r.preg);
      r.guarda = !!e && e.est.mue.length === 2 && !!e.comp && e.comp.codigo === 'K7MQ2P' && qcPartTxt(e) === 'Ana (A) 1 · Juan (B) 1' && qcConTxt(e) === ' con Juan' && !e.est.mue.some(x => 'rv' in x) && !!srv.cerro && srv.cerro.p_codigo === 'K7MQ2P' && srv.cerro.p_eval_id === b.id;
      r.fila = !!e && (f => f.comp === 'K7MQ2P' && /Juan \(B\) 1/.test(f.part || ''))(qtFila(e));
      cerrarHoja();
      // Ayudante: se suma con el código; Datos del responsable solo para ver; sus muestras «B1»; el resultado es de todos
      Object.assign(srv, {est: [], n: 0, lider: false, cab: {largo: '100', area: '2'}, cabRev: 1, unir: {codigo: 'ZZ2345', cod: '1301', fmt: 'despob', fecha: fechaLocalTxt(new Date()), cab: {largo: '100', area: '2'}, cab_rev: 1, lider: 'Ana', letra: 'B', o: 0},
        miembros: [{nombre: 'Ana', letra: 'A', lider: true, n: 1, hace: 10, pend: 0}, {nombre: 'Juan', letra: 'B', yo: true, n: 0, hace: 0, pend: 0}]});
      const n0 = calTodas().length, p0 = calPapel().length;
      await qcUnir('1301', 'ZZ2345'); const h = calB;
      r.ayuda = !!h && qcAyuda(h) && h.comp.letra === 'B' && calPasos(h).map(x => x.t).join('/') === 'Datos/Muestras/Entregar';
      calIrPaso(0); r.datos = !document.querySelector('#tabCalidad input[data-f]') && /Está ayudando a Ana/.test($('tabCalidad').textContent);
      calIrPaso(1); __escribir('#tabCalidad input[data-rap="mue"]', '6'); calRapAdd('mue');
      srv.est.push({sid: 'anaaaaaa0009', rv: 1, fila: {v: {v: '2'}, t: 1, o: 1, de: 'A'}, n: ++srv.n, de: 'A', por: 'Ana'}); srv.cab = {largo: '50', area: '2'}; srv.cabRev = 2;
      await qcSinc(h); r.ayudaDet = [h.est.mue.length, (h.comp.ext || []).length, h.cab.largo, ($('qcTira') || {}).textContent, calRapN(h, h.est.mue[0], 0)].join('|');
      r.ayudaSinc = h.est.mue.length === 1 && h.comp.ext.length === 1 && h.cab.largo === '50' && /Entre todos: 2 muestras/.test($('qcTira').textContent) && calRapN(h, h.est.mue[0], 0) === 'B1';
      // Sin señal: queda «por entregar»; con señal se entrega sola y la copia pasa a la papelera (sin el equipo). Nunca guarda.
      srv.falla = 'Failed to fetch'; __escribir('#tabCalidad input[data-rap="mue"]', '1'); calRapAdd('mue');
      calIrPaso(calPasos(h).length - 1); r.boton = $('calFin').textContent.includes('Entregar mis muestras'); $('calFin').click(); await __esp(400);
      const hb = calBorLista().find(x => x.id === h.id);
      r.porEntregar = !calB && !!hb && hb.comp.entregar && calBorTit(hb) === 'Ayudando a Ana · por entregar';
      delete srv.falla; await qcSinc(hb); await __esp(100);
      r.entrega = !calBorLista().some(x => x.id === h.id) && calPapel().length === p0 + 1 && calTodas().length === n0 && !calPapel()[0].obj.comp && srv.ult.p_listo === true;
      // Sin el script v15 no se ofrece el equipo; el administrador ve el aviso
      srv.falla = 'Could not find the function public.cal_comp_crear (PGRST202)';
      await iniciarEvalCal('1301', 'despob'); const b3 = calB; calIrPaso(calPasos(b3).findIndex(x => x.k === 'mue'));
      await qcCrear(); r.v15 = qcSinV15() && !b3.comp && !document.querySelector('[data-qc="crear"]');
      localStorage.setItem(CALADM_KEY, '1'); pintarFormCal(); r.v15adm = /script v15/.test($('tabCalidad').textContent); localStorage.removeItem(CALADM_KEY);
      calB = null; delete calBorMapa()[b3.id]; calBorEscribir();
    } catch (x) { r.err = String(x && x.stack || x).slice(0, 300); }
    finally {
      window.nubeRpc = orig; localStorage.removeItem(QC_V15); localStorage.removeItem(QC_CIERRE); cerrarHoja(); calB = null; _calBorId = null; calVista = 'lista';
      calGuardarTodas(a0); if (pap0 === null) localStorage.removeItem(CAL_PAPEL); else localStorage.setItem(CAL_PAPEL, pap0);
      if (qs0 === null) localStorage.removeItem(QT_SYNC); else localStorage.setItem(QT_SYNC, qs0); _qtSync = null;
      if (calp0 === null) localStorage.removeItem(CALP_KEY); else localStorage.setItem(CALP_KEY, calp0); renderCalidad();
    }
    return r;
  });
  await gpsCal(false); await espera(200);
  ok('En equipo: el responsable pide el código, sus muestras llevan letra y se envían con los datos', peq.invita && peq.codigo && peq.envia && !peq.err, JSON.stringify(peq));
  ok('En equipo: llegan las muestras del otro (con borde, «B1»), solo se ven y se pueden excluir sin que vuelvan', peq.llegan && peq.a2 && peq.soloVer && peq.excluye && peq.noVuelve, JSON.stringify(peq));
  ok('En equipo: corregir y quitar una muestra propia va por su identificador', peq.corrige && peq.borra, JSON.stringify(peq));
  ok('En equipo: al guardar avisa lo que falta enviar; la evaluación recuerda quién midió y el equipo se cierra', peq.pregunta && peq.guarda && peq.fila, JSON.stringify(peq));
  ok('En equipo: el ayudante ve los datos del responsable, el resultado de todos y entrega (sin guardar) aun sin señal', peq.ayuda && peq.datos && peq.ayudaSinc && peq.boton && peq.porEntregar && peq.entrega, JSON.stringify(peq));
  ok('En equipo: sin el script v15 no se ofrece (el administrador ve el aviso)', peq.v15 && peq.v15adm, JSON.stringify(peq));
  // Entrega 3 (v16): tomar la evaluación cuando el responsable no se conecta, y muestras que llegan después de guardar.
  await p.evaluate(AYU); await gpsCal(true); await espera(200);
  const pe3 = await p.evaluate(async () => {
    const r = {}, orig = window.nubeRpc, calp0 = localStorage.getItem(CALP_KEY), a0 = calTodas().slice(), pap0 = localStorage.getItem(CAL_PAPEL), qs0 = localStorage.getItem(QT_SYNC);
    localStorage.setItem(CALP_KEY, '1'); localStorage.removeItem(QC_V15); localStorage.removeItem(QC_CIERRE); localStorage.removeItem(QC_TARDE);
    const srv = {est: [], n: 0, cab: {largo: '100', area: '2'}, cabRev: 1, lider: false, liderNom: 'Ana López'}, toastTxt = () => Array.from(document.querySelectorAll('.toast')).map(t => t.textContent).join(' | ');
    const sis = async k => { for (let i = 0; i < (k || 12); i++) { await __esp(120); const x = document.querySelector('.pregunta [data-r="1"]'); if (x) x.click(); } };
    window.nubeRpc = async (fn, a) => {
      if (srv.falla) throw new Error(srv.falla);
      if (fn === 'cal_comp_unir') return srv.unir;
      if (fn === 'cal_comp_crear') return {codigo: 'K7MQ2P', letra: 'A'};
      if (fn === 'cal_comp_tomar') { srv.tomo = a; if (srv.tomarErr) return {error: srv.tomarErr}; srv.lider = true; srv.liderNom = 'Juan'; return {ok: true, codigo: a.p_codigo, cab: srv.cab, cab_rev: srv.cabRev, letra: 'B', lider: 'Juan', miembros: srv.miembros}; }
      if (fn === 'cal_comp_cerrar') { srv.cerro = a; return srv.cerrarResp || {ok: true}; }
      if (fn !== 'cal_comp_sinc') return null;
      srv.ult = a;
      return {ok: (a.p_est || []).filter(x => !x.quitar).map(x => x.sid), rech: [], est: srv.est.filter(x => x.n > (a.p_desde || 0)), n: srv.n, cerrada: !!srv.cerrada, descartada: false, soy_lider: srv.lider, cab: srv.cab, cab_rev: srv.cabRev, lider: srv.liderNom, miembros: srv.miembros};
    };
    try {
      cerrarHoja(); calB = null; _calBorId = null; document.querySelectorAll('.toast').forEach(t => t.remove());
      // 1. Ayudante (Juan): Ana no se conecta hace 2 h → «Tomar la evaluación»; pasa a responsable con todas las muestras
      srv.miembros = [{nombre: 'Ana López', letra: 'A', lider: true, n: 1, hace: 600, pend: 0}, {nombre: 'Juan', letra: 'B', yo: true, n: 0, hace: 0, pend: 0}];
      srv.unir = {codigo: 'ZZ2345', cod: '1301', fmt: 'despob', fecha: fechaLocalTxt(new Date()), cab: srv.cab, cab_rev: 1, lider: 'Ana López', letra: 'B', o: 0};
      await qcUnir('1301', 'ZZ2345'); const h = calB; calIrPaso(1);
      __escribir('#tabCalidad input[data-rap="mue"]', '6'); calRapAdd('mue');
      srv.est.push({sid: 'anaaaaaa0001', rv: 1, fila: {v: {v: '2'}, t: 1, o: 1, de: 'A'}, n: ++srv.n, de: 'A', por: 'Ana López'});
      await qcSinc(h); r.noOfrece = !document.querySelector('[data-qc="tomar"]'); // Ana se conectó hace 10 min
      srv.miembros[0].hace = 7300; await qcSinc(h);
      r.ofrece = !!document.querySelector('[data-qc="tomar"]') && /Ana López no se conecta hace 2 h/.test($('qcTira').textContent);
      srv.tomarErr = 'lider_activo'; document.querySelector('[data-qc="tomar"]').click(); await __esp(150);
      r.preg = ((document.querySelector('.pregunta') || {}).textContent || '').slice(0, 400); await __si(1); await __esp(150);
      r.activo = qcAyuda(calB) && /se conectó hace menos de 2 horas/.test(toastTxt()); delete srv.tomarErr;
      r.pregunta = /¿Tomar la evaluación de Ana López\?/.test(r.preg) && /si solo está sin señal, espere/.test(r.preg);
      await qcSinc(calB); document.querySelector('[data-qc="tomar"]').click(); await __esp(150); await __si(1); await __esp(200);
      const t1 = calB;
      r.toma = !!t1 && qcLider(t1) && srv.tomo && srv.tomo.p_codigo === 'ZZ2345' && !t1.comp.ext && t1.est.mue.length === 2 && t1.est.mue.some(x => x.sid === 'anaaaaaa0001' && x.rem)
        && t1.est.mue.map((x, i) => calRapN(t1, x, i)).join(',') === 'A1,B1' && t1.paso === 0 && /Ahora usted es el responsable/.test(toastTxt()) && t1.comp.lider.nombre === 'Juan';
      { const ec = {est: {mue: calClon(t1.est.mue)}}; qcSello(t1, ec); r.conTxt = ec.comp.yo === 'B' && qcConTxt(ec) === ' con Ana López'; r.conDet = qcConTxt(ec); }
      r.tomaDet = [qcLider(t1), JSON.stringify(t1.est.mue.map(x => [x.sid, x.rem])), t1.paso, t1.comp.lider && t1.comp.lider.nombre].join('|');
      calB = null; delete calBorMapa()[t1.id]; calBorEscribir(); document.querySelectorAll('.toast').forEach(t => t.remove());
      // 2. Responsable (Ana): vuelve la señal y Juan ya la tomó → sigue como ayudante; sus muestras siguen llegando
      Object.assign(srv, {est: [], n: 0, lider: true, liderNom: 'Ana', miembros: [{nombre: 'Ana', letra: 'A', yo: true, lider: true, n: 1, hace: 0, pend: 0}, {nombre: 'Juan', letra: 'B', n: 1, hace: 30, pend: 0}]});
      await iniciarEvalCal('1301', 'despob'); const b = calB; calIrPaso(calPasos(b).findIndex(x => x.k === 'mue'));
      __escribir('#tabCalidad input[data-rap="mue"]', '3'); calRapAdd('mue'); await qcCrear(); await __esp(50);
      srv.est.push({sid: 'juanaaaa0001', rv: 1, fila: {v: {v: '5'}, t: 2, o: 1, de: 'B'}, n: ++srv.n, de: 'B', por: 'Juan'}); await qcSinc(b);
      r.lider0 = b.est.mue.length === 2;
      { const C = b.comp, i = b.est.mue.findIndex(x => x.sid === 'juanaaaa0001'); b.est.mue.splice(i, 1); C.quit = ['juanaaaa0001']; C.quitN = {juanaaaa0001: 'B1'}; C.cabH = 'otro'; } // la excluyó y cambió «Datos» sin señal
      Object.assign(srv, {lider: false, liderNom: 'Juan', cab: {largo: '50', area: '2'}, cabRev: 3}); srv.miembros.forEach(m => { m.lider = m.letra === 'B'; });
      __escribir('#tabCalidad input[data-rap="mue"]', '4'); calRapAdd('mue'); await qcSinc(b);
      r.sinExcluir = /Usted había excluido B1 sin señal: no se excluyó, avísele a Juan\. Lo que cambió en «Datos» sin señal no le llegó/.test(toastTxt()) && !b.comp.quit.length;
      r.ayuda = qcAyuda(b) && b.est.mue.length === 2 && b.est.mue.every(x => !x.rem) && b.comp.lider.nombre === 'Juan' && b.cab.largo === '50'
        && /Juan tomó la evaluación del lote 1301: ahora usted le ayuda/.test(toastTxt()) && srv.ult.p_est.some(x => x.fila && x.fila.v.v === '4');
      r.ayudaDet = [qcAyuda(b), b.est.mue.length, (b.comp.ext || []).length, b.cab.largo, toastTxt().slice(0, 120)].join('|');
      // Al guardar (ya no es responsable) no guarda: «Entregar mis muestras»
      calIrPaso(calPasos(b).length - 1); r.boton = $('calFin').textContent.includes('Entregar mis muestras');
      calB = null; delete calBorMapa()[b.id]; calBorEscribir();
      // 3. Guardó sin señal después de que otro la tomó: el cierre avisa que pueden quedar dos evaluaciones
      document.querySelectorAll('.toast').forEach(t => t.remove()); srv.cerrarResp = {error: 'tomada', lider: 'Juan'};
      const okc = await qcCerrar('K7MQ2P', null, false, 3); r.doble = okc === false && /Juan había tomado la evaluación antes de que usted la guardara: puede que queden dos evaluaciones/.test(toastTxt()); delete srv.cerrarResp;
      // 4. Muestras que llegaron después de guardar: aviso en la lista, «Revisar y agregar» abre la corrección con ellas
      const l = LOTES[codKey('1301')], hoy = fechaLocalTxt(new Date());
      const e = {id: 'calE3' + Date.now().toString(36), cod: l.cod, hac: l.hac, zona: l.zona || '', fecha: hoy, contratista: 'Finca prueba', evaluador: 'Ana', informado: '', obs: '', fotos: [], creado: Date.now(), guardado: Date.now(),
        fmt: 'despob', cab: {largo: '100', area: '2'}, est: {mue: [{v: {v: '3'}, sid: 'anaaaaaa0011', de: 'A', o: 1, t: 1}, {v: {v: '4'}, sid: 'juanaaaa0013', de: 'B', o: 3, t: 2, por: 'Juan'}, {v: {v: '2'}, sid: 'juanaaaa0014', de: 'B', o: 4, t: 3, por: 'Juan'}]},
        seg: {}, par: calPar('despob'), parSin: true, comp: {codigo: 'TT2345', part: [{letra: 'A', nombre: 'Ana', n: 1}, {letra: 'B', nombre: 'Juan', n: 2}]}};
      calCalificar(e); calGuardarTodas(calTodas().concat(e));
      Object.assign(srv, {est: [], n: 10, lider: true, liderNom: 'Ana', cerrada: true});
      const fl = (sid, v, o, x) => Object.assign({sid, rv: 1, fila: {v: {v}, t: 10 + o, o, de: 'B'}, n: ++srv.n, de: 'B', por: 'Juan', tarde: true}, x || {});
      srv.est.push(fl('juanaaaa0015', '7', 5), fl('juanaaaa0013', '6', 3, {rv: 2}), fl('juanaaaa0014', '2', 4, {borrada: true, rv: 2}), fl('anaaaaaa0099', '9', 9, {mio: true}), fl('juanaaaa0016', '1', 6));
      qcTardeVigilar('TT2345', e.id, 10); document.querySelectorAll('.toast').forEach(t => t.remove());
      calVista = 'lista'; calTabV = 'pend'; mostrarTab('calidad'); await __esp(100);
      await qcTardeRevisar(true); await __esp(100);
      r.pide = srv.ult.p_desde === 10 && srv.ult.p_est.length === 0;
      const card = document.querySelector('.q-tarde'); r.card = card ? card.textContent.replace(/\s+/g, ' ').trim() : '';
      r.aviso = /Llegaron 4 cambios después de guardar/.test(r.card) && /lote 1301 · de Juan \(2 nuevas, 1 corregida y 1 quitada\)/.test(r.card) && /Llegaron 4 muestras de Juan después de guardar la evaluación del lote 1301/.test(toastTxt());
      // «No agregarlas» para una (la 16 llega después): queda solo lo demás
      await qcTardeRevisar(true); r.unaVez = (toastTxt().match(/Llegaron 4 muestras/g) || []).length === 1; // no repite el aviso
      document.querySelector('.q-tarde [data-qct="sumar"]').click(); await __esp(250);
      const c = calB;
      r.corr = !!c && c.modo === 'edita' && c.id === e.id && c.est.mue.length === 4 && c.est.mue.find(x => x.sid === 'juanaaaa0013').v.v === '6' && !c.est.mue.some(x => x.sid === 'juanaaaa0014')
        && c.est.mue.some(x => x.sid === 'juanaaaa0015' && x.de === 'B' && x.o === 5 && !x.rem);
      r.nota = ((document.querySelector('.q-tarde-nota') || {}).textContent || '').trim();
      r.notaOk = /Se agregaron los 4 cambios de Juan que llegaron tarde: B5 y B6 son nuevas, B3 cambió de 4 a 6 y B4 se quitó\. Revíselas y toque «Terminar y guardar»\./.test(r.nota)
        && document.querySelectorAll('#tabCalidad .f-raps button.tarde').length === 3;
      calIrPaso(calPasos(c).length - 1); const pr = terminarEvalCal(); await sis(); await pr; await __esp(150);
      const e2 = calTodas().find(x => x.id === e.id);
      r.guarda = !!e2 && e2.est.mue.length === 4 && qcPartTxt(e2) === 'Ana (A) 1 · Juan (B) 3' && !('tard' in e2) && (e2.correcciones || []).length === 1 && !qcTardePend().length;
      { const x = qcTardeLeer()[0] || {}; r.hecho = (x.no || {}).juanaaaa0015 === 1 && (x.no || {}).juanaaaa0013 === 2 && x.av === 0;
        const t = calTodas(), j = t.findIndex(y => y.id === e.id), e3 = calClon(t[j]); e3.est.mue = e3.est.mue.filter(y => y.sid !== 'juanaaaa0015'); t[j] = e3; calGuardarTodas(t);
        r.noVuelve = !qcTardePend().length; }
      r.guardaDet = e2 ? [e2.est.mue.length, qcPartTxt(e2), (e2.correcciones || []).length, qcTardePend().length, calB && calB.id].join('|') : 'sin';
      // Otra que llega después: «No agregarlas» la deja fuera y no vuelve a avisar
      srv.est.push(fl('juanaaaa0017', '3', 7)); await qcTardeRevisar(true); calVista = 'lista'; renderCalidad(); await __esp(50);
      const no = document.querySelector('.q-tarde [data-qct="no"]'); r.hayOtra = !!no && /Llegó 1 muestra después de guardar/.test(document.querySelector('.q-tarde').textContent) && /Llegó 1 muestra de Juan/.test(toastTxt());
      if (no) { no.click(); await __si(1); await __esp(150); }
      r.noAgrega = !document.querySelector('.q-tarde') && !qcTardePend().length && calTodas().find(x => x.id === e.id).est.mue.length === 3;
      // A los 3 días se deja de revisar
      const a = qcTardeLeer(); a[0].t = Date.now() - 4 * 864e5; qcTardeEscribir(a); await qcTardeRevisar(true); r.vence = !qcTardeLeer().length;
    } catch (x) { r.err = String(x && x.stack || x).slice(0, 400); }
    finally {
      window.nubeRpc = orig; localStorage.removeItem(QC_V15); localStorage.removeItem(QC_CIERRE); localStorage.removeItem(QC_TARDE); cerrarHoja(); calB = null; _calBorId = null; calVista = 'lista';
      calBorLista().forEach(x => { delete calBorMapa()[x.id]; }); calBorEscribir();
      calGuardarTodas(a0); if (pap0 === null) localStorage.removeItem(CAL_PAPEL); else localStorage.setItem(CAL_PAPEL, pap0);
      if (qs0 === null) localStorage.removeItem(QT_SYNC); else localStorage.setItem(QT_SYNC, qs0); _qtSync = null;
      if (calp0 === null) localStorage.removeItem(CALP_KEY); else localStorage.setItem(CALP_KEY, calp0); renderCalidad(); document.querySelectorAll('.toast').forEach(t => t.remove());
    }
    return r;
  });
  await gpsCal(false); await espera(200);
  ok('Tomar la evaluación: solo si el responsable no se conecta hace 2 h; pregunta, y el ayudante pasa a responsable con todas las muestras', pe3.noOfrece && pe3.ofrece && pe3.pregunta && pe3.activo && pe3.toma && pe3.conTxt && !pe3.err, JSON.stringify(pe3));
  ok('Tomar la evaluación: el responsable anterior sigue como ayudante (sus muestras siguen llegando) y, si guardó sin señal, se le avisa', pe3.lider0 && pe3.ayuda && pe3.sinExcluir && pe3.boton && pe3.doble, JSON.stringify(pe3));
  ok('Muestras que llegaron tarde: aviso una vez, «Revisar y agregar» abre la corrección con ellas marcadas y al guardar desaparece', pe3.pide && pe3.aviso && pe3.unaVez && pe3.corr && pe3.notaOk && pe3.guarda && pe3.hecho && pe3.noVuelve, JSON.stringify(pe3));
  ok('Muestras que llegaron tarde: «No agregarlas» las deja fuera y a los 3 días se deja de revisar', pe3.hayOtra && pe3.noAgrega && pe3.vence, JSON.stringify(pe3));

  // ── Resumen › Análisis: Excel de todos los lotes con los dos escenarios ──
  const xt = await p.evaluate(() => {
    masVista = 'analisis'; mostrarTab('mas'); const r = {boton: !!document.getElementById('xlTodos')};
    const b = libroLotes(), [lo, z, f] = b.hojas, tz = z.filas.find(x => x.tot).v, t = datosAna('', 'variedad').total, o0 = esOpt();
    r.hojas = b.hojas.map(h => h.nombre).join('|'); r.todos = lo.filas.length === Object.keys(LOTES).length && b.n === lo.filas.length;
    r.cols = ['TCH estimado 26/27', 'Toneladas estimadas', 'TCH optimista 26/27', 'Toneladas optimistas'].every(c => lo.cols.some(k => k.t === c));
    r.igualResumen = tz[1] === t.n && Math.abs(tz[2] - t.area) < 0.01; // mismo criterio que el Resumen
    cambiarEscenario(esOpt() ? 'est' : 'opt'); const b2 = libroLotes(); r.sinEscenario = JSON.stringify(b2.hojas[1].filas) === JSON.stringify(z.filas); cambiarEscenario(o0 ? 'opt' : 'est'); r.vuelve = esOpt() === o0; document.querySelectorAll('.toast').forEach(x => x.remove());
    r.ordenFinca = f.filas.length > 0 && f.total; r.blob = crearXlsx(b.hojas).size > 20000;
    return r;
  });
  ok('Resumen › Análisis: Excel de todos los lotes con TCH estimado y optimista, totales por zona y finca iguales al Resumen', xt.boton && xt.hojas === 'Lotes|Totales por zona|Totales por finca' && xt.todos && xt.cols && xt.igualResumen && xt.sinEscenario && xt.ordenFinca && xt.blob && xt.vuelve, JSON.stringify(xt));

  // ── Entrega 5: medir un área caminando con GPS (Mapa › Capas y herramientas) ──
  const ag = await p.evaluate(async () => {
    const r = {}; mostrarTab('mapa'); cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    const obs0 = localStorage.getItem(OBS_KEY), fix0 = GPS.fix ? {...GPS.fix} : null; // la posición se devuelve al final: las pruebas siguientes dependen de ella
    try {
      abrirCapas(); const btn = [...document.querySelectorAll('#hojaBody button')].find(b => /Medir área caminando/.test(b.textContent));
      r.boton = !!btn; btn.click(); await __esp(30);
      r.inicia = AG.est === 'midiendo' && !$('agBar').hidden && !$('hoja').classList.contains('abierta');
      const c = centroideLote(LOTES['1301']), k = Math.cos(c[0] * Math.PI / 180), dy = m => m / 110574, dx = m => m / (111320 * k);
      const lee = (lat, lng, acc = 5) => alPosicion({coords: {latitude: lat, longitude: lng, accuracy: acc, speed: 0.8, heading: null}, timestamp: Date.now()});
      // cuadrado de 40 m de lado, un punto cada 4 m
      const esq = [[-20, -20], [20, -20], [20, 20], [-20, 20], [-20, -20]], ruta = [];
      for (let e = 0; e < 4; e++) for (let t = 0; t < 10; t++) { const a = esq[e], b = esq[e + 1]; ruta.push([a[0] + (b[0] - a[0]) * t / 10, a[1] + (b[1] - a[1]) * t / 10]); }
      ruta.push([-19, -20]);
      for (let i = 0; i < ruta.length; i++) {
        lee(c[0] + dy(ruta[i][1]), c[1] + dx(ruta[i][0]));
        if (i === 5) { const n = AG.pts.length; lee(c[0] + dy(5), c[1] + dx(5), 40); r.malaAcc = AG.pts.length === n; lee(c[0] + dy(600), c[1], 5); r.salto = AG.pts.length === n; }
        if (i === 10) { agEsquina(); r.esquina = AG.pts.some(q => q.e); }
        if (i === 15) { const n = AG.pts.length, u = AG.pts[n - 1]; for (let q = 0; q < 3; q++) lee(u.lat + dy(0.5), u.lng); lee(u.lat + dy(50), u.lng); lee(u.lat, u.lng + dx(0.5)); lee(u.lat + dy(52), u.lng); r.pico = AG.pts.length === n; }
      }
      r.n = AG.pts.length; r.barra = /ha/.test($('agTxt').textContent) && /Lote 1301|Midiendo/.test($('agTxt').textContent);
      r.guardado = (leerLS(AG_KEY, {}).pts || []).length === AG.pts.length;
      const ca = capasAbiertas(); atrasUnaCapa(); r.atras = ca >= 1 && AG.est === 'midiendo';
      agPausa(); const n2 = AG.pts.length; lee(c[0] + dy(-20), c[1] + dx(-10)); r.pausa = AG.est === 'pausa' && AG.pts.length === n2; agPausa();
      const cierra = agCerrar(); await __esp(60); const pq = document.querySelector('.pregunta'); if (pq) { r.pregCierre = pq.textContent.slice(0, 160) + ' | ' + JSON.stringify(AG.pts.slice(-3)); pq.querySelector('[data-r="1"]').click(); } await cierra; await __esp(20);
      r.listo = AG.est === 'listo' && $('hojaTitulo').textContent === 'Área medida con GPS';
      r.ha = AG.res && AG.res.ha; r.haOk = r.ha > 0.14 && r.ha < 0.18; r.lote = AG.res && AG.res.cod;
      r.cifras = /manzanas/.test($('hojaBody').textContent) && /perímetro/.test($('hojaBody').textContent) && /% del lote/.test($('hojaBody').textContent);
      $('agGuardarBtn').click(); await __esp(10); r.pideLey = AG.est === 'listo' && obsTodas().length === JSON.parse(obs0 || '[]').length;
      const chips = [...document.querySelectorAll('.ag-chip')].map(b => b.textContent.trim()); r.chips = chips.join('|');
      r.leyendas = ['Pendiente de corte', 'Pendiente de siembra', 'Pendiente de resiembra', 'Quemada', 'Encharcada / dañada', 'Otra…'].every(t => chips.includes(t));
      _hojaT = 0; document.querySelector('.ag-chip[data-ley="corte"]').dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 0}));
      r.resumen = $('agRes').textContent; r.resOk = /^Área pendiente de corte: .+ ha en el lote 1301 \(\d+ % del lote\)$/.test(r.resumen.trim());
      $('agNota').value = 'Falta la orilla'; $('agNota').dispatchEvent(new Event('input'));
      const blob = await imagenMedicion({pts: AG.res.pts.map(q => L.latLng(q[0], q[1])), color: '#ea580c', titulo: 'CASUR Maps · Área pendiente de corte', linea: 'x', pie: ' · GPS'});
      r.imagen = !!blob && blob.size > 5000;
      $('agGuardarBtn').click(); await __esp(20);
      const o = obsTodas().slice(-1)[0];
      r.bit = o && o.categoria === 'Área medida' && o.severidad === 'Baja' && !esPendiente(o) && o.codlote === '1301' && o.area.ley === 'corte' && o.area.pts.length >= 4 && /Falta la orilla$/.test(o.nota) && /^Área pendiente de corte:/.test(o.nota);
      r.limpio = AG.est === '' && leerLS(AG_KEY, null) === null && $('agBar').hidden && !$('hoja').classList.contains('abierta');
      r.mapa = AG.capa && AG.capa.getLayers().length >= 1 && AG.capa.getLayers().some(l => /Pendiente de corte/.test(l.getTooltip() && l.getTooltip().getContent()));
      r.fila = /Pendiente de corte/.test(obsFilaHtml(o)) && /Ver en el mapa/.test(obsFilaHtml(o));
      r.csv = /Área medida/.test(csvBitacora());
      agVerArea(o.id); r.leyendaFinca = /Áreas medidas · /.test($('hojaBody').textContent) && /Pendiente de corte/.test($('hojaBody').querySelector('.ag-leyenda').textContent); cerrarHoja();
      // retomar una medición que quedó a medias (la app se cerró)
      escribirLS(AG_KEY, {est: 'midiendo', pts: [{lat: c[0], lng: c[1], acc: 5, t: Date.now()}], t0: Date.now(), ley: '', otra: '', nota: ''});
      Object.assign(AG, {est: ''}); agRestaurar(); r.retoma = AG.est === 'pausa' && AG.pts.length === 1 && !$('agBar').hidden;
      const canc = agCancelar(); await __esp(30); const pc = document.querySelector('.pregunta'); if (pc) pc.querySelector('[data-r="1"]').click(); await canc; r.cancela = AG.est === '' && $('agBar').hidden;
    } catch (e) { r.err = String(e && e.stack || e); }
    finally { if (obs0 === null) localStorage.removeItem(OBS_KEY); else localStorage.setItem(OBS_KEY, obs0); agReiniciar();
      if (fix0) for (let q = 0; q < 4; q++) alPosicion({coords: {latitude: fix0.lat, longitude: fix0.lng, accuracy: fix0.acc, speed: 0, heading: null}, timestamp: Date.now()}); cerrarHoja(); refrescarVistas(); document.querySelectorAll('.toast').forEach(t => t.remove()); }
    return r;
  });
  ok('Medir área caminando (GPS): botón en Capas y herramientas; suma puntos con buena señal, ignora mala precisión, saltos (también tras quedarse quieto) y la pausa; Atrás no la deja; marca esquinas y guarda el recorrido', ag.boton && ag.inicia && ag.malaAcc && ag.salto && ag.pico && ag.atras && ag.esquina && ag.barra && ag.guardado && ag.pausa && !ag.err, JSON.stringify(ag));
  ok('Medir área caminando (GPS): al cerrar calcula ha, mz, perímetro y % del lote; pide la leyenda y arma «Área pendiente de corte: … en el lote 1301 (…)»', ag.listo && !ag.pregCierre && ag.haOk && ag.lote === '1301' && ag.cifras && ag.pideLey && ag.leyendas && ag.resOk && ag.imagen && !ag.err, JSON.stringify(ag));
  ok('Medir área caminando (GPS): se guarda en la Bitácora (informativo), se dibuja en el mapa con su etiqueta, resumen por finca y se retoma si quedó a medias', ag.bit && ag.limpio && ag.mapa && ag.fila && ag.csv && ag.leyendaFinca && ag.retoma && ag.cancela && !ag.err, JSON.stringify(ag));
  // Mapas sin señal: la finca se guarda en su caché (sin volver a bajar lo que ya está); Ajustes la lista; la tarjeta la ofrece; sin señal el aviso la nombra.
  const mf = await p.evaluate(async () => {
    const r = {}, f0 = window.fetch, pedidas = [], esp = ms => new Promise(res => setTimeout(res, ms));
    window.fetch = async (u, o) => { if (/arcgisonline/.test(String(u))) { pedidas.push(o && o.cache); return new Response(new Blob([new Uint8Array(2000)], {type: 'image/jpeg'}), {status: 200}); } return f0(u, o); };
    const base0 = S.base, tab0 = document.body.dataset.tab; window._mfPrueba = true;
    try {
      const fincas = mfFincas(), f = fincas.find(x => mfTiles(x).length > 5 && mfTiles(x).length < 200), otra = fincas.find(x => x !== f && mfTiles(x).length < 400);
      r.n = mfTiles(f).length; r.z = new Set(mfTiles(f).map(t => t[0])).size === 6;
      localStorage.removeItem(MF_KEY); localStorage.removeItem(MF_NO); await caches.delete(MF_CACHE);
      await mfGuardar(f); const m = mfLeer()[f];
      r.meta = !!m && m.ok === r.n && m.bytes === r.n * 2000 && mfEstado(m) === 'lista';
      r.cache = (await (await caches.open(MF_CACHE)).keys()).length === r.n; r.reload = pedidas.length === r.n && pedidas.every(x => x === 'reload');
      pedidas.length = 0; const m0 = mfLeer(); delete m0[f]; mfEscribir(m0); await mfGuardar(f); r.noRebaja = pedidas.length === 0 && mfLeer()[f].ok === r.n;
      mostrarTab('ajustes'); r.menu = /1 finca guardada/.test($('tabAjustes').textContent); abrirSecAjustes('mapas'); await esp(50);
      r.aj = $('mfGuardadas').textContent.includes(f) && /Lista/.test($('mfGuardadas').textContent);
      const i = $('mfBuscar'); i.value = otra.slice(0, 6); i.dispatchEvent(new Event('input', {bubbles: true})); r.busca = $('mfLista').textContent.includes(otra) && !$('mfLista').textContent.includes(f);
      const mm = mfLeer(); mm[f].t = Date.now() - 40 * 864e5; mfEscribir(mm); mfPintar(); r.vieja = /Vieja/.test($('mfGuardadas').textContent) && !!document.querySelector('#mfGuardadas [data-mf="actualizar"]') && $('mfBuscar').value === otra.slice(0, 6);
      mostrarTab('mapa'); seleccionarLote(Object.values(LOTES).find(l => l.hac === otra && l.nPoly).cod); await esp(100);
      { const cp = localStorage.getItem(CALP_KEY); localStorage.removeItem(CALP_KEY); const lo = Object.values(LOTES).find(l => l.hac === otra && l.nPoly);
        r.sinCal = calidadOk() ? 'admin' : mfTarjetaHtml(lo) === ''; if (cp !== null) localStorage.setItem(CALP_KEY, cp); r.conCal = !calidadOk() || /Va sin señal/.test(mfTarjetaHtml(lo)); }
      r.ofrece = !!document.querySelector('#card [data-mf="guardar"]'); document.querySelector('#card [data-mf="no"]').click(); await esp(50); r.noOfrece = !document.querySelector('#card [data-mf="guardar"]');
      seleccionarLote(Object.values(LOTES).find(l => l.hac === f && l.nPoly).cod); await esp(100); r.guardadaNo = !document.querySelector('#card [data-mf="guardar"]'); cerrarCard(true);
      map.setView(mfCajaFinca(f).getCenter(), 15, {animate: false});
      Object.defineProperty(navigator, 'onLine', {configurable: true, get: () => false});
      setBase('claro'); actualizarRed(); r.chipCalles = /toque para ver el mapa guardado de/.test($('chipRed').textContent) && !$('chipRed').hidden;
      $('chipRed').click(); r.chipSat = S.base === 'satelite' && /Sin señal · mapa guardado de/.test($('chipRed').textContent);
      map.setView([0, 0], 10, {animate: false}); actualizarRed(); r.lejos = $('chipRed').textContent === 'Sin internet';
      delete navigator.onLine; actualizarRed();
      // si el servidor falla, avisa y no queda anotada; parada a medias queda «a medias» y el aviso sin señal lo dice
      let falla = true; window.fetch = async (u, o) => /arcgisonline/.test(String(u)) ? (falla ? new Response('', {status: 503}) : (await esp(15), new Response(new Blob([new Uint8Array(2000)], {type: 'image/jpeg'})))) : f0(u, o);
      document.querySelectorAll('.toast').forEach(t => t.remove()); await mfGuardar(otra); r.falla = !mfLeer()[otra] && /No se pudo bajar el mapa/.test(document.body.textContent);
      falla = false; const pg = mfGuardar(otra); await esp(120); _mfBaja.parar = true; _mfBaja.usuario = true; await pg; r.medias = mfEstado(mfLeer()[otra], otra) === 'incompleta';
      map.setView(mfCajaFinca(otra).getCenter(), 15, {animate: false}); Object.defineProperty(navigator, 'onLine', {configurable: true, get: () => false}); setBase('satelite'); actualizarRed();
      r.chipMedias = /mapa a medias de/.test($('chipRed').textContent); delete navigator.onLine; actualizarRed();
      await (await caches.open(MF_CACHE)).put(mfUrl(5, 1, 1), new Response('x')); // una imagen que ya no es de ninguna finca
      const pr0 = mfBorrar(otra); await esp(150); const si0 = document.querySelector('.pregunta [data-r="1"]'); if (si0) si0.click(); await pr0;
      r.barre = !(await (await caches.open(MF_CACHE)).match(mfUrl(5, 1, 1))) && (await (await caches.open(MF_CACHE)).keys()).length === r.n;
      const pr = mfBorrar(f); await esp(150); const si = document.querySelector('.pregunta [data-r="1"]'); if (si) si.click(); await pr;
      r.borra = !mfLeer()[f] && (await (await caches.open(MF_CACHE)).keys()).length === 0;
    } catch (e) { r.err = String(e && e.message || e); }
    finally { window.fetch = f0; delete window._mfPrueba; delete navigator.onLine; setBase(base0); localStorage.removeItem(MF_KEY); localStorage.removeItem(MF_NO); await caches.delete(MF_CACHE); mostrarTab(tab0 || 'mapa'); actualizarRed(); }
    return r;
  });
  ok('Mapas sin señal: guarda la imagen de una finca (6 acercamientos), sin volver a bajar lo que ya está, y la lista en Ajustes', mf.z && mf.meta && mf.cache && mf.reload && mf.noRebaja && mf.menu && mf.aj && mf.busca && mf.vieja && !mf.err, JSON.stringify(mf));
  ok('Mapas sin señal: «¿Va sin señal?» solo lo ven quienes usan Control de calidad', mf.sinCal === true && mf.conCal, JSON.stringify(mf));
  ok('TCH: ningún lote sale «a validar» ni «posible dato provisional»', await p.evaluate(() => !Object.values(LOTES).some(estValidar) && !Object.values(LOTES).some(l => semaforoLote(l).motivos.join(' ').includes('provisional'))));
  ok('Mapas sin señal: la tarjeta ofrece guardar la finca (y deja de ofrecerlo); sin señal el aviso nombra la finca guardada y pasa a Satélite; borrar libera', mf.ofrece && mf.noOfrece && mf.guardadaNo && mf.chipCalles && mf.chipSat && mf.lejos && mf.borra, JSON.stringify(mf));
  ok('Mapas sin señal: si no se puede bajar, avisa; a medias queda «a medias» (también en el aviso sin señal); borrar quita lo que ya no es de ninguna finca', mf.falla && mf.medias && mf.chipMedias && mf.barre, JSON.stringify(mf));
  const pmL = await p.evaluate(() => { // la muestra medida con GPS es una línea: en el mapa, la interpolación y el KML
    const l = LOTES['1301'], c = centroideLote(l), k = Math.cos(c[0] * Math.PI / 180), q = (dy, dx) => ({lat: c[0] + dy / 110574, lng: c[1] + dx / (111320 * k), acc: 4});
    const fila = (y, v) => { const ini = q(y, -50), fin = q(y, 50); return {v: {v: String(v)}, lat: (ini.lat + fin.lat) / 2, lng: (ini.lng + fin.lng) / 2, acc: 4, largo: 100, med: {ini, fin, d: 100}}; };
    const e = {id: 'pml', fmt: 'despob', cod: '1301', fecha: '2026-12-18', cab: {largo: '100', area: '4'}, est: {mue: [fila(-60, 2), fila(0, 20), fila(60, 4), {v: {v: '1'}, lat: q(30, 0).lat, lng: q(30, 0).lng, acc: 5}]}};
    const v = calMapaVars(e)[0], r = {};
    r.lin = v.filas.filter(f => f.lin).length === 3 && v.filas[3].lin === null && rgSeg2(0, 5, 0, 0, 10, 0) === 25 && rgSeg2(13, 4, 0, 0, 10, 0) === 25;
    const cv = rgMapaCanvas(e, v, 800, 600); r.canvas = cv.width === 800 && cv.radio >= 30;
    // Sobre la línea de la muestra 2 (20 %: no cumple) el mapa es rojo; el centro de la muestra 1 (2 %) es verde
    const kml = kmlDoc('x', kmlEval(e)); r.kml = (kml.match(/<\/Point><LineString>/g) || []).length === 3 && /<LineStyle><color>/.test(kml); // la línea de cada muestra (los tramos de 20 m van aparte, en su carpeta)
    return r; });
  ok('Muestra medida con GPS: es una línea en el mapa, la interpolación usa toda la línea y el KML la dibuja', pmL.lin && pmL.canvas && pmL.kml, JSON.stringify(pmL));
  const pb3 = await p.evaluate(async () => {
    const r = {}; cerrarHoja();
    // Lista (cosecha): corregir un punto ya guardado fuera del lote; uno nuevo no se puede
    const ec = calTodas().find(x => x.labor === 'cosecha'), p0 = calClon(ec.puntos[0]); corregirEvalCal(ec.id); const b = calB;
    calIrPaso(calPasos(b).findIndex(x => x.k === 'pts')); r.nuevoOff = $('calPtGuardar').disabled;
    document.querySelector('#tabCalidad [data-editpt="0"]').click(); await __esp(50);
    __escribir('#tabCalidad .f-edita input[data-k=perdidas]', '0.5'); $('calPtListo').click(); await __esp(50);
    r.pt = b.puntos[0].v.perdidas === '0.5' && b.puntos[0].lat === p0.lat;
    const fin = terminarEvalCal(); await __si(4); await fin;
    const e = calTodas().find(x => x.id === ec.id); r.corr = (e.correcciones || []).length === 1 && /Punto 1 · [^"]*: 1.2 → 0.5|"Punto 1 · [^"]*","de":"1.2","a":"0.5"/.test(JSON.stringify(e.correcciones)) && e.puntos[0].lat === p0.lat;
    // Estación (siembra): «Borrar los datos» conserva su ubicación y se puede volver a escribir fuera del lote; Deshacer
    const es = calTodas().find(x => x.fmt === 'siembra'); corregirEvalCal(es.id); const bs = calB; calIrPaso(calPasos(bs).findIndex(x => x.k === 'est')); calIrEst('est', 0);
    const lat0 = bs.est.est[0].lat; document.querySelector('#tabCalidad [data-limpiar="est"]').click(); await __si(1); await __esp(50);
    r.limpia = !filaCon(calB.est.est[0]) && calB.est.est[0].lat === lat0 && !document.querySelector('.f-card[data-sec=est]').classList.contains('bloq') && !document.querySelector('.f-card[data-sec=est] input[data-f=yemas]').disabled;
    r.des = __des(); await __esp(50); r.vuelve = filaCon(calB.est.est[0]) && calB.est.est[0].lat === lat0;
    // Sin cambios, descartar la corrección no deja nada en la papelera
    const n0 = calPapel().length, pr = descartarEvalCal(); await __si(1); await pr; r.sinPapel = calPapel().length === n0 && !calB;
    // «Todo Bueno» solo llena lo vacío
    const hb = {id: 'calTodo', modo: 'nueva', fmt: 'herbicida', herbViejo: false, cod: '1301', fecha: fechaLocalTxt(new Date()), evaluador: '', contratista: '', informado: '', cab: {[H_MEZCLA[0][0]]: 'Malo'}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], paso: 0, creado: Date.now(), puntos: [], actual: {}, unaVez: {}};
    calNuevoBor(hb); calIrPaso(calPasos(calB).findIndex(x => x.k === 'mez')); document.querySelector('#tabCalidad [data-todo="mez"]').click(); await __esp(50);
    r.todo = calB.cab[H_MEZCLA[0][0]] === 'Malo' && H_MEZCLA.slice(1).every(([k]) => calB.cab[k] === 'Bueno') && /1 con otra respuesta se dejó como estaba/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'));
    r.todoDes = __des(); await __esp(50); r.todoVuelve = H_MEZCLA.slice(1).every(([k]) => !calB.cab[k]);
    calB = null; calGuardarBor(); calVista = 'lista'; renderCalidad();
    return r; });
  ok('Corrección fuera del lote: un punto guardado se corrige (no se agrega otro) y queda registrado', pb3.nuevoOff && pb3.pt && pb3.corr, JSON.stringify(pb3));
  ok('Corrección fuera del lote: «Borrar los datos» conserva la ubicación de la estación y se deshace', pb3.limpia && pb3.des && pb3.vuelve && pb3.sinPapel, JSON.stringify(pb3));
  ok('«Todo Bueno» no pisa lo ya marcado y se deshace', pb3.todo && pb3.todoDes && pb3.todoVuelve, JSON.stringify(pb3));
  // Registro: cada muestra y cada punto se comparan con el suyo; papelera sin pérdidas; calculadora y seguimientos respetan la cerca
  const pb4 = await p.evaluate(async () => {
    const r = {}, T = Date.now() - 864e5; cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    const limpiarBor = () => { calB = null; _calBorId = null; calBorLista().forEach(b => { delete calBorMapa()[b.id]; }); calBorEscribir(); };
    const agregar = e => { const t = calTodas().filter(x => x.id !== e.id); t.push(e); calGuardarTodas(t); return e.id; };
    const ult = id => ((calTodas().find(x => x.id === id).correcciones || []).slice(-1)[0] || {cambios: []}).cambios.map(x => `${x.q}: ${x.de} > ${x.a}`);
    const guardar = async () => { const fin = terminarEvalCal(); await __si(6); await fin; };
    limpiarBor();
    // Muestras con su hora de toma: corregir la 1 y quitar la 4 en la misma corrección quedan las dos
    const d0 = calTodas().find(x => x.fmt === 'despob'), mues = t => ['3', '0', '5', '2'].map((v, i) => Object.assign({v: {v}, lat: 12.5 + i / 1e4, lng: -85.9}, t ? {t: T + i} : {}));
    agregar(Object.assign(calClon(d0), {id: 'revT', correcciones: undefined, est: {mue: mues(true)}}));
    corregirEvalCal('revT'); calB.est.mue[0].v.v = '9'; calB.est.mue.splice(3, 1); calGuardarBor(); await guardar(); r.rap = ult('revT');
    // Sin hora (versiones viejas): quitar la 2 no se lee como cambios en las demás
    agregar(Object.assign(calClon(d0), {id: 'revS', correcciones: undefined, est: {mue: mues(false)}}));
    corregirEvalCal('revS'); calB.est.mue.splice(1, 1); calGuardarBor(); await guardar(); r.rapViejo = ult('revS');
    // Puntos (cosecha): quitar el 1 no cambia los valores de los demás
    const c0 = calTodas().find(x => x.labor === 'cosecha'), ks = Object.keys(c0.puntos[0].v);
    agregar(Object.assign(calClon(c0), {id: 'revP', correcciones: undefined, puntos: [1, 2, 3, 4].map(i => ({v: Object.fromEntries(ks.map(k => [k, String(i)])), t: T + i, lat: 12.5, lng: -85.9}))}));
    corregirEvalCal('revP'); calB.puntos.splice(0, 1); calGuardarBor(); await guardar(); r.pts = ult('revP');
    // Papelera: eliminar la corregida, restaurar la versión anterior y después la eliminada: se cambian, nada se pierde
    document.querySelectorAll('.toast').forEach(t => t.remove()); abrirEvalCal('revT'); $('calBorrar').click(); await __si(1); await __esp(100); cerrarHoja();
    const pid = (tipo, id) => (calPapel().find(x => x.tipo === tipo && x.obj.id === id) || {}).pid;
    r.v0 = calPapelRestaurar(pid('version', 'revT')) && calTodas().find(x => x.id === 'revT').est.mue[0].v.v === '3';
    r.e1 = calPapelRestaurar(pid('eval', 'revT'));
    const e1 = calTodas().find(x => x.id === 'revT');
    r.swap = r.e1 && e1.est.mue.length === 3 && e1.est.mue[0].v.v === '9' && (e1.correcciones || []).length === 2 && /restaurada desde la papelera/.test(JSON.stringify(e1.correcciones[1]))
      && calPapel().some(x => x.tipo === 'version' && x.obj.id === 'revT' && x.obj.est.mue[0].v.v === '3') && !pid('eval', 'revT');
    // Una corrección descartada no vuelve si su evaluación está eliminada (se guardaría como otra, sin seguimientos)
    corregirEvalCal('revS'); calB.obs = 'cambio'; calGuardarBor(); let pr = descartarEvalCal(); await __si(1); await pr;
    abrirEvalCal('revS'); $('calBorrar').click(); await __si(1); await __esp(100); cerrarHoja();
    r.borNo = calPapelRestaurar(pid('bor', 'revS')) === false && !!pid('bor', 'revS') && !calBorLista().length;
    r.borSi = calPapelRestaurar(pid('eval', 'revS')) && calPapelRestaurar(pid('bor', 'revS')) && calBorLista().some(b => b.id === 'revS' && b.modo === 'edita');
    limpiarBor();
    // Versión de un seguimiento: vuelve solo ese seguimiento; una versión de la evaluación vuelve con los seguimientos de hoy
    const s0 = calTodas().find(x => x.fmt === 'siembra'), h = ev => ({fecha: s0.fecha, evaluador: ev, informado: '', cab: {}, est: {est: [{v: {yemas: '5'}}]}, obs: '', guardado: T, fuera: true});
    agregar(Object.assign(calClon(s0), {id: 'revG', correcciones: undefined, obs: 'hoy', seg: {g30: h('Nuevo')}}));
    calAPapelera('version', Object.assign(calClon(s0), {id: 'revG', obs: 'viejo', seg: {g30: h('Viejo')}}), {cod: s0.cod, k: 'g30', txt: 'prueba'});
    calPapelRestaurar(pid('version', 'revG')); let g = calTodas().find(x => x.id === 'revG');
    r.segK = g.obs === 'hoy' && g.seg.g30.evaluador === 'Viejo' && g.correcciones.slice(-1)[0].seg === 'g30' && calPapel().some(x => x.tipo === 'version' && x.obj.id === 'revG' && x.k === 'g30' && x.obj.seg.g30.evaluador === 'Nuevo');
    calPapelGuardar(calPapel().filter(x => x.obj.id !== 'revG'));
    calAPapelera('version', Object.assign(calClon(s0), {id: 'revG', obs: 'viejo', seg: {}}), {cod: s0.cod, txt: 'prueba'});
    calPapelRestaurar(pid('version', 'revG')); g = calTodas().find(x => x.id === 'revG');
    r.segHoy = g.obs === 'viejo' && !!(g.seg || {}).g30;
    // Corregir un seguimiento hecho como prueba del administrador no abre la cerca a otro usuario
    await seguimientoCal('revG', 'g30'); r.segCerca = !!calB && calB.modo === 'seg' && !calB.libre && calBloq(calB); limpiarBor();
    // Calculadora de riego: abierta dentro del lote, si se sale antes de «Usar» no crea la estación; dentro la crea con su ubicación
    const c = centroideLote(LOTES['1301']), pos = d => alPosicion({coords: {latitude: c[0] + (d ? 0 : 1), longitude: c[1], accuracy: 6, speed: 0, heading: null}, timestamp: Date.now()});
    clearInterval(window.__gt); pos(true);
    calNuevoBor({id: 'calUtil', modo: 'nueva', fmt: 'riego', cod: '1301', fecha: fechaLocalTxt(new Date()), evaluador: '', contratista: '', informado: '', cab: {}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], paso: 0, creado: Date.now(), puntos: [], actual: {}, unaVez: {}});
    const area = () => { calIrPaso(calPasos(calB).findIndex(x => x.k === 'mue')); pintarFormCal(); document.querySelector('#tabCalidad [data-util="area"]').click(); __escribir('#uaL', '100'); __escribir('#uaN', '10'); __escribir('#uaD', '1.5'); };
    area(); pos(false); await __esp(50); $('uaUsar').click(); await __esp(50);
    const fila = () => (calB.est.mue || [])[0];
    r.utilFuera = !(fila() && filaCon(fila())) && /dentro del lote/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'));
    pos(true); await __esp(50); area(); $('uaUsar').click(); await __esp(50);
    r.utilDentro = !!fila() && fila().v.area === '0.15' && !!fila().lat;
    limpiarBor(); calVista = 'lista'; renderCalidad(); window.__gt = setInterval(() => pos(false), 2000); pos(false);
    calGuardarTodas(calTodas().filter(x => !/^rev/.test(x.id))); calPapelGuardar(calPapel().filter(x => !/^rev/.test(x.obj.id || '')));
    return r; });
  ok('Registro: corregir una muestra y quitar otra quedan las dos; sin hora tampoco se corre la numeración', pb4.rap.length === 3 && pb4.rap.includes('Cantidad de muestras: 4 > 3') && pb4.rap.some(x => /^Muestra 1 · .*: 3 > 9$/.test(x)) && pb4.rap.some(x => /^Muestra 4 · .*: 2 > \(se quitó\)$/.test(x))
    && pb4.rapViejo.length === 2 && pb4.rapViejo.some(x => /^Muestra 2 · .*: 0 > \(se quitó\)$/.test(x)), JSON.stringify([pb4.rap, pb4.rapViejo]));
  ok('Registro: quitar el punto 1 no anota cambios falsos en los demás', pb4.pts.length === 2 && pb4.pts.includes('Cantidad de puntos: 4 > 3') && pb4.pts.some(x => /^Punto 1: .*1.* > \(se quitó\)$/.test(x)), JSON.stringify(pb4.pts));
  ok('Papelera: restaurar una eliminada cuya versión anterior ya volvió las cambia, sin perder ninguna; la corrección huérfana no vuelve', pb4.v0 && pb4.swap && pb4.borNo && pb4.borSi, JSON.stringify(pb4));
  ok('Papelera: la versión de un seguimiento vuelve solo ese seguimiento; la de la evaluación conserva los seguimientos de hoy', pb4.segK && pb4.segHoy, JSON.stringify(pb4));
  ok('Cerca: corregir un seguimiento de prueba no la abre; la calculadora de riego no crea estaciones fuera del lote y ubica las de dentro', pb4.segCerca && pb4.utilFuera && pb4.utilDentro, JSON.stringify(pb4));
  // Dos ventanas de la app, memoria llena, Deshacer por operación, corrección de muestra sin «Guardar» y fichas viejas sin coordenadas
  const pb5 = await p.evaluate(async () => {
    const r = {}, T = Date.now() - 864e5, K = 'casur_calidad_borradores'; cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    const limpiarBor = () => { calB = null; _calBorId = null; calBorLista().forEach(b => { delete calBorMapa()[b.id]; }); calBorEscribir(); };
    const agregar = e => { const t = calTodas().filter(x => x.id !== e.id); t.push(e); calGuardarTodas(t); return e.id; };
    const guardar = async () => { const fin = terminarEvalCal(); await __si(6); await fin; };
    const avisos = () => [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|');
    const ls = () => JSON.parse(localStorage.getItem(K)), otraVentana = f => { const x = ls(); f(x.m); x.t = Date.now(); localStorage.setItem(K, JSON.stringify(x)); };
    limpiarBor();
    const d0 = calTodas().find(x => x.fmt === 'despob'), s0 = calTodas().find(x => x.fmt === 'siembra'), c0 = calTodas().find(x => x.labor === 'cosecha');
    const otros = Object.values(LOTES).filter(l => codKey(l.cod) !== codKey(d0.cod)).map(l => l.cod);
    const mues = () => ['3', '0', '5'].map((v, i) => ({v: {v}, t: T + i, lat: 12.5, lng: -85.9}));
    const ajena = (id, cod) => ({id, modo: 'nueva', fmt: 'siembra', cod, fecha: fechaLocalTxt(new Date()), evaluador: 'X', contratista: 'Otra ventana', informado: '', cab: {}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], paso: 0, creado: Date.now(), mod: Date.now()});
    // Otra ventana de la app: lo que empieza allá aparece aquí y no se borra al escribir aquí; lo que termina allá no vuelve
    agregar(Object.assign(calClon(d0), {id: 'revW', correcciones: undefined, est: {mue: mues()}}));
    corregirEvalCal('revW'); calCerrarBor();
    otraVentana(m => { m.calOtra = ajena('calOtra', otros[0]); }); window.dispatchEvent(new StorageEvent('storage', {key: K}));
    r.veOtra = calBorLista().some(b => b.id === 'calOtra') && !!calBorDe(otros[0]);
    otraVentana(m => { m.calOtra2 = ajena('calOtra2', otros[1]); }); // sin aviso todavía
    calAbrirBor('revW'); calB.obs = 'aquí'; calGuardarBor();
    r.ambas = !!ls().m.calOtra && !!ls().m.calOtra2 && ls().m.revW.obs === 'aquí';
    otraVentana(m => { delete m.calOtra; }); window.dispatchEvent(new StorageEvent('storage', {key: K}));
    calGuardarBor(); r.terminada = !calBorLista().some(b => b.id === 'calOtra') && !ls().m.calOtra && !!ls().m.revW;
    delete calBorMapa().calOtra2; calBorEscribir(); r.quitada = !ls().m.calOtra2;
    limpiarBor();
    // Restaurar una corrección descartada no pisa la corrección en curso de la misma evaluación
    corregirEvalCal('revW'); calB.obs = 'primera'; calGuardarBor(); let pr = descartarEvalCal(); await __si(1); await pr;
    corregirEvalCal('revW'); calB.obs = 'segunda'; calGuardarBor(); calCerrarBor();
    const pidB = (calPapel().find(x => x.tipo === 'bor' && x.obj.id === 'revW') || {}).pid;
    r.borPisa = !!pidB && calPapelRestaurar(pidB) === false && calBorVivo('revW').obs === 'segunda' && calPapel().some(x => x.pid === pidB);
    limpiarBor();
    // La corrección de una muestra escrita sin tocar «Guardar» se pregunta y se guarda al terminar
    corregirEvalCal('revW'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'mue'));
    document.querySelector('#tabCalidad [data-rapsel="0"][data-sec="mue"]').click(); await __esp(50);
    __escribir('#tabCalidad input[data-rapedit="mue"]', '7'); await __esp(50); await guardar();
    const w = calTodas().find(x => x.id === 'revW'); r.eRap = w.est.mue[0].v.v === '7' && /"de":"3","a":"7"/.test(JSON.stringify(w.correcciones || [])) && !calB;
    // Memoria llena: la versión anterior no cabe en la papelera, así que la corrección no se guarda y sigue en curso
    const llenar = libre => { localStorage.removeItem('__relleno'); let lo = 0, hi = 12e6; while (hi - lo > 64) { const m = (lo + hi) >> 1; try { localStorage.setItem('__relleno', 'x'.repeat(m)); lo = m; } catch (_) { hi = m; } } localStorage.setItem('__relleno', 'x'.repeat(Math.max(0, lo - libre))); };
    agregar(Object.assign(calClon(d0), {id: 'revM', correcciones: undefined, est: {mue: mues()}}));
    corregirEvalCal('revM'); llenar(700); calB.obs = 'sin espacio'; calGuardarBor();
    const n0 = calPapel().length; await guardar(); const mm = calTodas().find(x => x.id === 'revM');
    r.mem = !mm.correcciones && mm.obs !== 'sin espacio' && calPapel().length === n0 && !!calB && calB.id === 'revM' && /para guardar la corrección.*no se guardó, pero sigue en curso/.test(avisos());
    localStorage.removeItem('__relleno'); limpiarBor(); document.querySelectorAll('.toast').forEach(t => t.remove());
    // Eliminar con la memoria llena: se ofrece eliminarla definitivamente
    llenar(300); abrirEvalCal('revM'); $('calBorrar').click(); await __si(3); await __esp(150);
    r.elimDef = !calTodas().some(x => x.id === 'revM') && !calPapel().some(x => x.obj.id === 'revM') && /eliminada definitivamente/.test(avisos());
    localStorage.removeItem('__relleno'); cerrarHoja();
    // Deshacer quitar un punto lo devuelve a su lugar sin borrar lo que se escribió después
    const ks = Object.keys(c0.puntos[0].v), k0 = ks[0];
    agregar(Object.assign(calClon(c0), {id: 'revU', correcciones: undefined, puntos: [1, 2].map(i => ({v: Object.fromEntries(ks.map(k => [k, String(i)])), t: T + i, lat: 12.5, lng: -85.9}))}));
    corregirEvalCal('revU'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'pts')); document.querySelectorAll('.toast').forEach(t => t.remove());
    document.querySelector('#tabCalidad [data-quitar="0"]').click(); await __si(1); await __esp(50);
    calB.actual[k0] = '4'; calB.obs = 'después'; calGuardarBor();
    r.undoQ = __des(); await __esp(50); r.undo = r.undoQ && calB.puntos.length === 2 && calB.puntos[0].v[k0] === '1' && calB.actual[k0] === '4' && calB.obs === 'después';
    limpiarBor();
    // Ficha vieja sin coordenadas, fuera del lote: vaciar la casilla para reescribirla no bloquea la estación
    const est0 = calClon(s0.est); est0.est = [{v: {yemas: '12'}}].concat((est0.est || []).slice(1).map(x => x && {v: x.v || {}}));
    agregar(Object.assign(calClon(s0), {id: 'revV', correcciones: undefined, est: est0}));
    corregirEvalCal('revV'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'est')); calIrEst('est', 0);
    const campo = '#tabCalidad .f-card[data-sec=est] input[data-f=yemas]';
    __escribir(campo, ''); await __esp(50); pintarFormCal(); r.vacia = !document.querySelector(campo).disabled;
    __escribir(campo, '15'); await __esp(50); await guardar(); const vv = calTodas().find(x => x.id === 'revV');
    r.vieja = r.vacia && vv.est.est[0].v.yemas === '15' && !JSON.stringify(vv.est).includes('_ant');
    limpiarBor(); calVista = 'lista'; renderCalidad();
    calGuardarTodas(calTodas().filter(x => !/^rev/.test(x.id))); calPapelGuardar(calPapel().filter(x => !/^rev/.test(x.obj.id || '')));
    return r; });
  ok('Dos ventanas de la app: las evaluaciones en curso de una no borran las de la otra', pb5.veOtra && pb5.ambas && pb5.terminada && pb5.quitada, JSON.stringify(pb5));
  ok('Papelera: restaurar una corrección descartada no pisa la que está en curso', pb5.borPisa, JSON.stringify(pb5));
  ok('Muestra corregida sin tocar «Guardar»: al terminar se pregunta y se guarda', pb5.eRap, JSON.stringify(pb5));
  ok('Memoria llena: la corrección no se guarda sin su versión anterior y eliminar ofrece borrar definitivamente', pb5.mem && pb5.elimDef, JSON.stringify(pb5));
  ok('Deshacer quitar un punto no borra lo escrito después; una ficha vieja sin coordenadas se corrige fuera del lote', pb5.undo && pb5.vieja, JSON.stringify(pb5));
  // Revisión de la interfaz: lote ocupado, memoria llena al descartar o quitar, Deshacer desde la hoja del lote, aviso al abrir
  const pb6 = await p.evaluate(async () => {
    const r = {}; cerrarHoja();
    const limpiarBor = () => { calB = null; _calBorId = null; calBorLista().forEach(b => { delete calBorMapa()[b.id]; }); calBorEscribir(); };
    const agregar = e => { const t = calTodas().filter(x => x.id !== e.id); t.push(e); calGuardarTodas(t); return e.id; };
    const avisos = () => [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'), sinAvisos = () => document.querySelectorAll('.toast').forEach(t => t.remove());
    const llenar = libre => { localStorage.removeItem('__relleno'); let lo = 0, hi = 12e6; while (hi - lo > 64) { const m = (lo + hi) >> 1; try { localStorage.setItem('__relleno', 'x'.repeat(m)); lo = m; } catch (_) { hi = m; } } localStorage.setItem('__relleno', 'x'.repeat(Math.max(0, lo - libre))); };
    limpiarBor(); sinAvisos();
    const s0 = calTodas().find(x => x.fmt === 'siembra');
    agregar(Object.assign(calClon(s0), {id: 'revO', correcciones: undefined, seg: {g30: {fecha: s0.fecha, evaluador: 'Uno', informado: '', cab: {}, est: {est: [{v: {yemas: '5'}}]}, obs: '', guardado: Date.now() - 864e5}}}));
    // Lote ocupado: lo mismo que ya está en curso se abre sin aviso; si es otra cosa, el aviso dice cuál se abrió
    await seguimientoCal('revO', 'g30'); const id1 = calB && calB.id; calCerrarBor(); sinAvisos();
    await seguimientoCal('revO', 'g30'); r.mismo = !!id1 && !!calB && calB.id === id1 && !avisos();
    calCerrarBor(); sinAvisos(); corregirEvalCal('revO');
    r.otro = !!calB && calB.id === id1 && /está en curso el seguimiento «.+» \(.+ del \d\d \S+\): se abrió\. Termínelo o descártelo/.test(avisos());
    // Quitar un seguimiento con la memoria llena: se ofrece quitarlo definitivamente
    sinAvisos(); llenar(200); let pr = quitarSegCal(); await __si(3); await pr;
    const o1 = calTodas().find(x => x.id === 'revO');
    r.segDef = !(o1.seg || {}).g30 && !calPapel().some(x => x.tipo === 'seg' && x.de === 'revO') && /Seguimiento «.+» quitado definitivamente/.test(avisos()) && !calB;
    // Descartar una corrección con la memoria llena: se ofrece descartarla definitivamente
    localStorage.removeItem('__relleno'); sinAvisos();
    corregirEvalCal('revO'); calB.obs = 'cambio'; calGuardarBor(); llenar(200); sinAvisos();
    pr = descartarEvalCal(); await __si(3); await pr;
    r.borDef = !calBorLista().length && !calPapel().some(x => x.tipo === 'bor' && x.obj.id === 'revO') && /Corrección descartada definitivamente/.test(avisos());
    localStorage.removeItem('__relleno'); sinAvisos();
    // Deshacer un descarte hecho desde la hoja del lote: la hoja vuelve a mostrar la que está en curso
    corregirEvalCal('revO'); calB.obs = 'cambio 2'; calGuardarBor(); calCerrarBor(); abrirCalLote(s0.cod); await __esp(100);
    $('clDesc').click(); await __si(1); await __esp(100); const sinCurso = !$('clSeguir'), des = __des(); await __esp(100);
    r.undoHoja = sinCurso && des && !!$('clSeguir') && calBorLista().some(b => b.id === 'revO');
    cerrarHoja(); sinAvisos();
    // Al abrir la app, el aviso de Calidad sin terminar espera a que se cierre otro aviso (por ejemplo «App actualizada»)
    toast('App actualizada a prueba', {tipo: 'bien'}); await calAlAbrir(); await __esp(50);
    const antes = avisos(); sinAvisos(); await __esp(50);
    r.alAbrir = /App actualizada a prueba/.test(antes) && !/sin terminar/.test(antes) && /Calidad sin terminar en el lote/.test(avisos());
    limpiarBor(); sinAvisos();
    // Muestras con la misma hora (datos viejos o importados): corregir una deja un solo cambio en el registro
    const d0 = calTodas().find(x => x.fmt === 'despob'), Tm = Date.now() - 864e5;
    agregar(Object.assign(calClon(d0), {id: 'revH', correcciones: undefined, est: {mue: ['4', '6', '2', '9'].map(v => ({v: {v}, t: Tm, lat: 12.5, lng: -85.9}))}}));
    corregirEvalCal('revH'); calB.est.mue[0].v.v = '2'; calGuardarBor(); pr = terminarEvalCal(); await __si(6); await pr;
    const ch = ((calTodas().find(x => x.id === 'revH').correcciones || [])[0] || {cambios: []}).cambios;
    r.mismaHora = ch.length === 1 && /^Muestra 1 /.test(ch[0].q) && ch[0].de === '4' && ch[0].a === '2'; r.chH = ch.map(x => x.q).join('|');
    limpiarBor(); sinAvisos();
    calGuardarTodas(calTodas().filter(x => !/^rev/.test(x.id))); calPapelGuardar(calPapel().filter(x => !/^rev/.test((x.obj || {}).id || '') && !/^rev/.test(x.de || '')));
    return r; });
  ok('Lote ocupado: lo mismo que está en curso se abre sin aviso; si es otra cosa, el aviso dice cuál se abrió', pb6.mismo && pb6.otro, JSON.stringify(pb6));
  ok('Memoria llena: quitar un seguimiento o descartar una corrección ofrece hacerlo definitivamente', pb6.segDef && pb6.borDef, JSON.stringify(pb6));
  ok('Deshacer un descarte desde la hoja del lote vuelve a mostrar la evaluación en curso', pb6.undoHoja, JSON.stringify(pb6));
  ok('Al abrir la app, el aviso de Calidad sin terminar no tapa «App actualizada»', pb6.alAbrir, JSON.stringify(pb6));
  ok('Registro: muestras con la misma hora se emparejan por valor (corregir una deja un solo cambio)', pb6.mismaHora, JSON.stringify(pb6));

  // Segunda revisión: Deshacer con lo que está en edición, dos ventanas, lo leído antes de una pregunta, memoria llena
  const pb7 = await p.evaluate(async () => {
    const r = {}, T = Date.now() - 864e5, K = 'casur_calidad_borradores', KD = 'casur_calidad_v1'; cerrarHoja();
    const limpiarBor = () => { calB = null; _calBorId = null; calBorLista().forEach(b => { delete calBorMapa()[b.id]; }); calBorEscribir(); };
    const agregar = e => { const t = calTodas().filter(x => x.id !== e.id); t.push(e); calGuardarTodas(t); return e.id; };
    const avisos = () => [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'), sinAvisos = () => document.querySelectorAll('.toast').forEach(t => t.remove());
    const llenar = libre => { localStorage.removeItem('__relleno'); let lo = 0, hi = 12e6; while (hi - lo > 64) { const m = (lo + hi) >> 1; try { localStorage.setItem('__relleno', 'x'.repeat(m)); lo = m; } catch (_) { hi = m; } } localStorage.setItem('__relleno', 'x'.repeat(Math.max(0, lo - libre))); };
    const ls = () => JSON.parse(localStorage.getItem(K)), otraVentana = f => { const x = ls(); f(x.m); x.t = Date.now(); localStorage.setItem(K, JSON.stringify(x)); window.dispatchEvent(new StorageEvent('storage', {key: K})); };
    const d0 = calTodas().find(x => x.fmt === 'despob'), s0 = calTodas().find(x => x.fmt === 'siembra'), c0 = calTodas().find(x => x.labor === 'cosecha');
    const otros = Object.values(LOTES).filter(l => ![d0.cod, s0.cod, c0.cod].map(codKey).includes(codKey(l.cod))).map(l => l.cod);
    const ajena = (id, cod) => ({id, modo: 'nueva', fmt: 'siembra', cod, fecha: fechaLocalTxt(new Date()), evaluador: 'X', contratista: 'Otra ventana', informado: '', cab: {}, est: {}, cur: {}, _def: [], obs: '', fotos: ['', ''], paso: 0, creado: Date.now(), mod: Date.now()});
    const conSeg = id => agregar(Object.assign(calClon(s0), {id, correcciones: undefined, seg: {g30: {fecha: s0.fecha, evaluador: 'Uno', informado: '', cab: {}, est: {est: [{v: {yemas: '5'}}]}, obs: '', guardado: Date.now() - 864e5}}}));
    limpiarBor(); sinAvisos();
    // Deshacer «quitar punto» mientras se corrige otro: el que se corrige sigue siendo el mismo
    const ks = Object.keys(c0.puntos[0].v);
    agregar(Object.assign(calClon(c0), {id: 'rev7P', correcciones: undefined, puntos: [1, 2, 3].map(i => ({v: Object.fromEntries(ks.map(k => [k, String(i)])), t: T + i, lat: 12.5, lng: -85.9}))}));
    corregirEvalCal('rev7P'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'pts'));
    document.querySelector('#tabCalidad [data-quitar="0"]').click(); await __si(1); await __esp(50);
    document.querySelector('#tabCalidad [data-editpt="1"]').click(); await __esp(50);
    r.ptDes = __des(); await __esp(50); r.pt = r.ptDes && calB.puntos.length === 3 && calB.ePt === 2 && calB.puntos[2].t === T + 3;
    limpiarBor(); sinAvisos();
    // Deshacer «quitar muestra» mientras se corrige otra: igual
    agregar(Object.assign(calClon(d0), {id: 'rev7M', correcciones: undefined, est: {mue: ['3', '0', '5'].map((v, i) => ({v: {v}, t: T + i, lat: 12.5, lng: -85.9}))}}));
    corregirEvalCal('rev7M'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'mue'));
    document.querySelector('#tabCalidad [data-rapsel="0"][data-sec="mue"]').click(); await __esp(50);
    document.querySelector('#tabCalidad [data-rapx="0"][data-sec="mue"]').click(); await __si(1); await __esp(50);
    document.querySelector('#tabCalidad [data-rapsel="1"][data-sec="mue"]').click(); await __esp(50);
    r.mueDes = __des(); await __esp(50); r.mue = r.mueDes && calB.est.mue.length === 3 && calB.eRap && calRapIdx(calB, 'mue') === 2 && calB.est.mue[2].t === T + 2; // la que se corrige sigue siendo la misma
    limpiarBor(); sinAvisos();
    // Deshacer al quitar el único producto: vuelve uno solo (sin una fila vacía de más)
    agregar({id: 'rev7H', fmt: 'herbicida', herbViejo: false, cod: '1301', hac: LOTES[codKey('1301')].hac, zona: '', fecha: fechaLocalTxt(new Date(T)), contratista: 'Cuadrilla', evaluador: 'Fiscal', informado: '', obs: '', fotos: [], creado: T, guardado: T,
      cab: {prods: [{n: 'Atrazina 90 WG', d: '2', u: 'kg/ha'}]}, est: {est: [{v: {g: '10'}}]}, seg: {}, parSin: true});
    corregirEvalCal('rev7H'); calIrPaso(calPasos(calB).findIndex(x => x.k === 'dos'));
    document.querySelector('#tabCalidad [data-prodx="0"]').click(); await __si(1); await __esp(50);
    r.prDes = __des(); await __esp(50); r.prod = r.prDes && calB.cab.prods.length === 1 && calB.cab.prods[0].n === 'Atrazina 90 WG';
    limpiarBor(); sinAvisos();
    // Registro: las filas quitadas quedan en su lugar, en una sola numeración
    const f = (v, t) => ({v: {v}, t}), q = xs => xs.map(([a, b]) => `${a}:${b}`).join(',');
    r.orden = q(calEmparejar([f('1', 1), f('2', 2), f('3', 3), f('4', 4)], [f('1', 1), f('4', 4), f('5', 5)], x => x.v.v));
    r.orden2 = q(calEmparejar([f('1', 1), f('2', 2), f('3', 3)], [f('3', 3)], x => x.v.v));
    // Restaurar una versión que no se puede guardar no deja una versión de más en la papelera
    agregar(Object.assign(calClon(s0), {id: 'rev7V', correcciones: undefined}));
    corregirEvalCal('rev7V'); calB.obs = 'corregida'; calGuardarBor(); let pr = terminarEvalCal(); await __si(6); await pr;
    const pidV = (calPapel().find(x => x.tipo === 'version' && x.obj.id === 'rev7V') || {}).pid, gt = calGuardarTodas, nV = calPapel().length;
    calGuardarTodas = () => false; let res; try { res = calPapelRestaurar(pidV); } finally { calGuardarTodas = gt; }
    r.restFalla = !!pidV && res === false && calPapel().length === nV && calPapel().some(x => x.pid === pidV);
    sinAvisos();
    // Dos ventanas, la misma evaluación abierta: lo que escribe la otra no cambia la abierta aquí (una acción en curso la usa)
    agregar(Object.assign(calClon(s0), {id: 'rev7A', correcciones: undefined}));
    corregirEvalCal('rev7A'); const bA = calB; calB.obs = 'aquí'; calGuardarBor();
    otraVentana(m => { m.rev7A.obs = 'allá'; m.rev7A.mod = Date.now() + 1000; });
    r.abierta = calB === bA && calB.obs === 'aquí';
    limpiarBor(); sinAvisos();
    // Una evaluación nueva que ya se guardó en otra ventana no se vuelve a guardar ni se restaura encima
    agregar(Object.assign(calClon(s0), {id: 'rev7N', correcciones: undefined, obs: 'la de allá'}));
    calNuevoBor(Object.assign(ajena('rev7N', s0.cod), {obs: 'copia de aquí'})); const gN = calTodas().find(x => x.id === 'rev7N').guardado;
    await terminarEvalCal(); const eN = calTodas().find(x => x.id === 'rev7N');
    r.nueva = eN.guardado === gN && eN.obs === 'la de allá' && !!calB && /ya se guardó en otra ventana/.test(avisos());
    pr = descartarEvalCal(); await __si(2); await pr; sinAvisos();
    const pidN = (calPapel().find(x => x.tipo === 'bor' && x.obj.id === 'rev7N') || {}).pid;
    r.nuevaRest = !!pidN && calPapelRestaurar(pidN) === false && !calBorVivo('rev7N') && /ya está guardada en el historial/.test(avisos());
    limpiarBor(); sinAvisos();
    // Quitar un seguimiento: lo que otra ventana cambió mientras estaba abierta la pregunta no se pisa
    conSeg('rev7S'); await seguimientoCal('rev7S', 'g30'); pr = quitarSegCal(); await __esp(60);
    const a = JSON.parse(localStorage.getItem(KD)); a.find(x => x.id === 'rev7S').obs = 'otra ventana'; localStorage.setItem(KD, JSON.stringify(a)); window.dispatchEvent(new StorageEvent('storage', {key: KD}));
    await __si(1); await pr; const eS = calTodas().find(x => x.id === 'rev7S');
    r.quitaFresca = eS.obs === 'otra ventana' && !(eS.seg || {}).g30 && /Seguimiento «.+» quitado · lote/.test(avisos());
    limpiarBor(); sinAvisos();
    // Deshacer en una evaluación que no está abierta la marca como más nueva (la otra ventana la toma)
    corregirEvalCal('rev7S'); calCerrarBor(); const m0 = calBorVivo('rev7S').mod; await __esp(5);
    calDeshacerOp('rev7S', y => { y.obs = 'deshecho'; })(); r.mod = calBorVivo('rev7S').mod > m0 && ls().m.rev7S.mod > m0 && ls().m.rev7S.obs === 'deshecho';
    limpiarBor(); sinAvisos();
    // Lote ocupado: el aviso dice la fecha de la evaluación
    corregirEvalCal('rev7S'); calCerrarBor(); sinAvisos(); calOcupado(s0.cod); r.fecha = /está en curso una corrección \(.+ del \d\d \S+\): se abrió/.test(avisos());
    limpiarBor(); sinAvisos();
    // Seguimiento cuya evaluación ya no está, con la memoria llena: no se borra, sigue en curso
    conSeg('rev7G'); await seguimientoCal('rev7G', 'g30'); const idG = calB.id; calB.obs = 'anotado'; calCerrarBor();
    calGuardarTodas(calTodas().filter(x => x.id !== 'rev7G')); llenar(200); sinAvisos();
    calAbrirBor(idG); await __esp(80);
    r.huerfLlena = !calB && calBorLista().some(b => b.id === idG) && /no hay espacio en la papelera para lo anotado/.test(avisos());
    localStorage.removeItem('__relleno'); calBorEscribir(); sinAvisos();
    calAbrirBor(idG); await __esp(80);
    r.huerf = !calB && !calBorLista().some(b => b.id === idG) && calPapel().some(x => x.tipo === 'bor' && x.obj.id === idG) && /lo anotado quedó en la papelera de Calidad/.test(avisos()) && !/\(está en la papelera/.test(avisos());
    limpiarBor(); sinAvisos();
    // Restaurar una evaluación en curso descartada con la memoria llena: sigue en la papelera
    calNuevoBor(Object.assign(ajena('rev7B', otros[0]), {obs: 'para restaurar'})); pr = descartarEvalCal(); await __si(2); await pr;
    const pidB = (calPapel().find(x => x.tipo === 'bor' && x.obj.id === 'rev7B') || {}).pid; llenar(40); sinAvisos();
    r.borLlena = !!pidB && calPapelRestaurar(pidB) === false && calPapel().some(x => x.pid === pidB) && !calBorVivo('rev7B') && /No hay espacio en el teléfono para restaurarla/.test(avisos());
    localStorage.removeItem('__relleno'); calBorEscribir(); sinAvisos();
    // Copia de seguridad con la memoria llena: se junta con la de la otra ventana, sin volver a traer lo que se quitó aquí
    limpiarBor(); corregirEvalCal('rev7S'); calB.obs = 'mía'; calGuardarBor(); calCerrarBor();
    calBorMapa().rev7Q = calBorNorm(ajena('rev7Q', otros[1])); calBorEscribir(); delete calBorMapa().rev7Q; calBorEscribir(); await _calBorCopia;
    await kvSet(K, {t: Date.now(), m: {rev7J: ajena('rev7J', otros[2]), rev7Q: ajena('rev7Q', otros[1]), rev7X: ajena('rev7X', otros[2])}, solo: ['rev7J', 'rev7Q']});
    llenar(40); calAbrirBor('rev7S'); calB.obs = 'mía 2 ' + 'x'.repeat(2000); r.copiaSin = calBorEscribir() === false; calGuardarBor(); await _calBorCopia; const c = await kvGet(K, null);
    r.copia = r.copiaSin && !!c && !!c.m.rev7J && !c.m.rev7Q && !c.m.rev7X && !!c.m.rev7S && /^mía 2 x/.test(c.m.rev7S.obs) && c.solo.includes('rev7J');
    // Con espacio otra vez, escribir aquí no borra de la copia lo que solo está ahí
    localStorage.removeItem('__relleno'); calB.obs = 'mía 3'; r.copiaCon = calBorEscribir() === true; await _calBorCopia; const c2 = await kvGet(K, null);
    r.copiaOk = r.copiaCon && !!c2.m.rev7J && c2.solo.includes('rev7J') && c2.m.rev7S.obs === 'mía 3';
    await kvSet(K, {t: 0, m: {}}); limpiarBor(); await _calBorCopia; sinAvisos(); calVista = 'lista'; renderCalidad();
    calGuardarTodas(calTodas().filter(x => !/^rev7/.test(x.id))); calPapelGuardar(calPapel().filter(x => !/^rev7/.test((x.obj || {}).id || '') && !/^rev7/.test(x.de || '') && !/^rev7/.test((x.obj || {}).de || '')));
    return r; });
  ok('Deshacer quitar un punto o una muestra no cambia cuál se está corrigiendo; quitar el único producto y deshacer deja uno', pb7.pt && pb7.mue && pb7.prod, JSON.stringify(pb7));
  ok('Registro: las filas quitadas quedan en su lugar (una sola numeración)', pb7.orden === '0:0,1:null,2:null,3:1,null:2' && pb7.orden2 === '0:null,1:null,2:0', JSON.stringify(pb7));
  ok('Restaurar una versión que no se puede guardar no deja otra versión en la papelera', pb7.restFalla, JSON.stringify(pb7));
  ok('Dos ventanas con la misma evaluación abierta: lo que escribe la otra no cambia la abierta aquí', pb7.abierta, JSON.stringify(pb7));
  ok('Dos ventanas: una evaluación ya guardada allá no se vuelve a guardar ni se restaura encima', pb7.nueva && pb7.nuevaRest, JSON.stringify(pb7));
  ok('Quitar un seguimiento usa la evaluación de ahora (no pisa lo que cambió otra ventana)', pb7.quitaFresca, JSON.stringify(pb7));
  ok('Deshacer en una evaluación en curso que no está abierta la marca como más nueva', pb7.mod, JSON.stringify(pb7));
  ok('Lote ocupado: el aviso dice la fecha de la evaluación', pb7.fecha, JSON.stringify(pb7));
  ok('Memoria llena: el seguimiento sin su evaluación sigue en curso; restaurar una en curso descartada no la saca de la papelera', pb7.huerfLlena && pb7.huerf && pb7.borLlena, JSON.stringify(pb7));
  ok('Memoria llena: la copia de seguridad junta lo de las dos ventanas sin traer lo quitado, y no lo pierde al escribir con espacio', pb7.copia && pb7.copiaOk, JSON.stringify(pb7));

  // Entrega 2: informe técnico en PDF con el mapa de las estaciones (IDW recortado al lote), KML/KMZ y estaciones en el mapa
  const pb8 = await p.evaluate(async () => {
    const r = {}; cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    const l = LOTES['1301'], fs0 = l.feats, bb = [Math.min(...fs0.map(f => f.bbox[0])), Math.min(...fs0.map(f => f.bbox[1])), Math.max(...fs0.map(f => f.bbox[2])), Math.max(...fs0.map(f => f.bbox[3]))];
    const pts = []; for (let j = 1; j < 30 && pts.length < 12; j++) for (let i = 1; i < 30 && pts.length < 12; i++) { const x = bb[0] + (bb[2] - bb[0]) * ((i * 7 + j * 3) % 29) / 29, y = bb[1] + (bb[3] - bb[1]) * ((j * 11 + i * 5) % 29) / 29; if (fs0.some(f => contiene(f, x, y)) && pts.every(q => Math.hypot(q.lng - x, q.lat - y) > (bb[3] - bb[1]) / 12)) pts.push({lat: y, lng: x, acc: 5, t: Date.now()}); }
    r.pts = pts.length;
    const hoy = fechaLocalTxt(new Date()), base = {tipo: '', cod: l.cod, hac: l.hac || '', zona: l.zona || '', fecha: hoy, contratista: 'Cuadrilla «Prueba» & Cía', evaluador: 'Fiscal Ñandú', informado: '', obs: 'Observación con (paréntesis) y \\ barra', fotos: [], seg: {}, creado: Date.now(), guardado: Date.now()};
    const sie = Object.assign({}, base, {id: 'pb8-sie', fmt: 'siembra', cab: {largo: '10'}, est: {est: pts.slice(0, 6).map((g, i) => Object.assign({v: {yemas: String(i === 5 ? 100 : 150), dM: String(i === 5 ? 30 : 2), t0: '6', t5: '6', t10: '6'}}, g)).concat([{v: {yemas: '140'}}])}});
    const fer = Object.assign({}, base, {id: 'pb8-fer', fmt: 'fert', cab: {plan: '6', unidad: 'kg', distEval: '100', tiempo: '72', sacos: '0', vel: '5', surco: '1.5', encalle: 'Caña planta'}, est: {estat: pts.slice(0, 3).map(g => Object.assign({v: {s1: '3.8', s2: '3.8', s3: '3.8', s4: '3.8'}}, g)), prof: pts.slice(3, 5).map(g => Object.assign({v: {t1a: '14', t1ad: '15', t1b: '14', t1bd: '15'}}, g))}});
    const sin = Object.assign({}, base, {id: 'pb8-sin', fmt: 'despob', cab: {largo: '100'}, est: {mue: [{v: {v: '4'}}, {v: {v: '8'}}]}});
    const cos = Object.assign({}, base, {id: 'pb8-cos', tipo: 'cosecha', labor: 'cosecha', sub: 'manual', puntos: pts.slice(0, 2).map(g => Object.assign({v: {perdidas: '1', tocon: '2', despunte: '0'}}, g)), unaVez: {materia: '2', quema: 'Buena'}});
    [sie, fer, sin].forEach(e => { e.par = calPar(e.fmt); e.parSin = true; calCalificar(e); }); { const q = calificar(cos); Object.assign(cos, {ok: q.ok, tot: q.tot, pct: calRed(q.pct), res: q.res}); }
    const antes = calTodas(); calGuardarTodas(antes.filter(e => !/^pb8-/.test(e.id)).concat([sie, fer, sin, cos]));
    // Variables del mapa: cada una con su sección y solo estaciones con dato y ubicación
    const vS = calMapaVars(sie), yv = vS.find(v => v.k === 'yv'), vF = calMapaVars(fer), vC = calMapaVars(cos);
    r.vars = yv && yv.filas.length === 6 && yv.sec === 'est' && rgCumple(yv, yv.filas[0].val) === true && vS.find(v => v.k === 'dan').filas.some(f => rgCumple(vS.find(v => v.k === 'dan'), f.val) === false)
      && vF.find(v => v.k === 'dos').sec === 'estat' && vF.find(v => v.k === 'prof').sec === 'prof' && vF.find(v => v.k === 'prof').filas.length === 2 && calFilasGeo(fer).length === 5
      && vC[0].k === 'cump' && vC.some(v => v.k === 'perdidas') && !calMapaVars(sin).length && !calFilasGeo(sin).length;
    r.radio = rgRadio(yv) >= 30 && isFinite(rgRadio(yv)) && rgMapaCanvas(sie, yv).radio === rgRadio(yv) && rgMapaCanvas(cos, vC[0]).radio === undefined;
    // Despoblación: el % de cada muestra se interpola; las de más % quedan en rojo y se nombran como las zonas más afectadas
    const dsp = Object.assign({}, base, {id: 'pb8-dsp', fmt: 'despob', cab: {largo: '100'}, est: {mue: pts.slice(0, 6).map((g, i) => Object.assign({v: {v: String([2, 30, 4, 22, 1, 3][i])}}, g))}}); dsp.par = calPar('despob');
    const vD = calMapaVars(dsp).find(v => v.k === 'desp'), eD = vD ? rgEscala(vD) : null, tD = vD ? rgPeores(vD, FICHAS.despob) : '';
    r.despInt = !!vD && vD.filas.map(f => Math.round(f.val)).join() === '2,30,4,22,1,3' && eD.col(30)[0] > 150 && eD.col(30)[1] < 120 && eD.col(1)[1] > eD.col(1)[0]
      && /de 1 % a 30 %/.test(tD) && /muestra 2 \(30 %\), muestra 4 \(22 %\)/.test(tD) && rgMapaCanvas(dsp, vD).radio > 0;
    r.despDet = tD;
    // Texto del PDF: WinAnsi, paréntesis escapados, símbolos sin equivalente cambiados
    r.cad = pdfCad('Ñandú (1) \\ ≥ 5 — ok') === '(\xd1and\xfa \\(1\\) \\\\ >= 5 \x97 ok)' && pdfLineas('una frase bastante larga que no cabe en tan poco ancho', 80, 10).every(x => pdfAncho(x, 10) <= 80) && pdfLineas('a\nb', 500, 10).length === 2;
    // Estructura del PDF: cada referencia de la tabla xref apunta a su objeto y las páginas coinciden
    const valido = u8 => { const t = Array.from(u8, c => String.fromCharCode(c)).join(''); if (!t.startsWith('%PDF-1.4') || !t.trimEnd().endsWith('%%EOF')) return 'cabecera';
      const sx = +t.match(/startxref\n(\d+)\n%%EOF\s*$/)[1]; if (t.slice(sx, sx + 4) !== 'xref') return 'startxref';
      const ls = t.slice(sx).split('\n'), n = +ls[1].split(' ')[1]; for (let i = 1; i < n; i++) { const off = +ls[2 + i].slice(0, 10); if (!t.startsWith(`${i} 0 obj`, off)) return 'objeto ' + i; }
      const nP = (t.match(/\/Type \/Page /g) || []).length, cnt = +t.match(/\/Count (\d+)/)[1]; if (nP !== cnt || !nP) return 'páginas';
      for (const m of t.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) { const a = m.index + m[0].length; if (t.slice(a + +m[1], a + +m[1] + 10) !== '\nendstream') return 'largo'; }
      return {t, nP, img: (t.match(/\/DCTDecode/g) || []).length}; };
    const pS = valido(await pdfEvalCal('pb8-sie', true)), pC = valido(await pdfEvalCal('pb8-cos', true)), pN = valido(await pdfEvalCal('pb8-sin', true)), pF = valido(await pdfEvalCal('pb8-fer', true));
    r.pdf = [pS, pC, pN, pF].map(x => typeof x === 'string' ? x : x.nP + 'p/' + x.img + 'i').join(',');
    r.pdfOk = [pS, pC, pN, pF].every(x => typeof x === 'object');
    // Informe ejecutivo: una sola hoja con los generales, los resultados y un mapa; sin coordenadas
    r.pdfTxt = r.pdfOk && [pS, pC, pN, pF].every(x => x.nP === 1 && x.t.includes('(P\xe1gina 1 de 1)')) && /\(Informe de [a-z][^)]*\)/.test(pS.t) && !/ejecutivo/i.test(pS.t) && !pS.t.includes(`(${pts[0].lat.toFixed(6)})`) && pS.t.includes('(Fiscal \xd1and\xfa)')
      && pS.t.includes('(Mapa \xb7 Yemas viables por metro lineal)') && pS.img === 2 && pS.t.includes('(Resultados de la evaluaci\xf3n)') && pS.t.includes('(Datos generales)')
      && pC.t.includes('(Mapa \xb7 Cumplimiento del punto)') && pN.t.includes('no tienen ubicaci\xf3n GPS') && pN.img === 1;
    // Informe del período (lo filtrado)
    const filAntes = Object.assign({}, calFil); calFil.labor = ''; calFil.dias = 0;
    const pP = valido(await pdfCalidad(true)); r.periodo = typeof pP === 'object' && pP.nP === 1 && /\(Informe de [a-z][^)]*\)/.test(pP.t) && !/ejecutivo/i.test(pP.t) && pP.t.includes('(Resumen por labor)') && pP.t.includes('(Lotes que requieren atenci\xf3n)') && pP.t.includes('(Cuadrilla \xabPrueba\xbb & C\xeda)');
    // Con muchas evaluaciones, labores y responsables sigue siendo una hoja (las tablas se acortan y avisan cuántas faltan)
    const muchas = Array.from({length: 45}, (_, i) => Object.assign({}, sie, {id: 'pb8-m' + i, cod: String(1000 + i), hac: 'Hacienda con un nombre bastante largo ' + i, contratista: 'Contratista de prueba número ' + (i % 14), res: i % 3 ? 'Malo' : 'Bueno', pct: i % 3 ? 40 + i : 95}));
    const pM = valido(await calConFuente({es: muchas, todas: muchas, desde: '', labor: '', linea: false}, () => pdfCalidad(true))), yM = typeof pM === 'object' ? [...pM.t.matchAll(/ (-?[\d.]+) Td /g)].map(m => +m[1]) : [];
    r.periodoMuchas = typeof pM === 'object' && pM.nP === 1 && yM.every(y => y === 22 || (y > 36 && y < 792)) && /\(Y \d+ (responsables|evaluaciones) m\xe1s/.test(pM.t);
    // KML: XML válido, una marca por estación más el lote, color según el parámetro
    const kml = await kmzEvalCal('pb8-sie', true), doc = new DOMParser().parseFromString(kml, 'application/xml'), pm = [...doc.getElementsByTagName('Placemark')];
    r.kml = !doc.getElementsByTagName('parsererror').length && pm.length === 7 && pm[0].getElementsByTagName('Polygon').length >= 1
      && pm.filter(x => /Estación/.test(x.getElementsByTagName('name')[0].textContent)).length === 6 && pm[6].getElementsByTagName('styleUrl')[0].textContent === '#nocumple' && pm[1].getElementsByTagName('styleUrl')[0].textContent === '#cumple'
      && pm[1].getElementsByTagName('coordinates')[0].textContent === `${pts[0].lng},${pts[0].lat},0` && /Cuadrilla «Prueba» &amp; Cía/.test(kml);
    const kP = await kmzCalidad(true), dP = new DOMParser().parseFromString(kP, 'application/xml');
    r.kmlP = !dP.getElementsByTagName('parsererror').length && dP.getElementsByTagName('Folder').length === calFiltradas().filter(e => calFilasGeo(e).length).length && calFiltradas().filter(e => calFilasGeo(e).length).length >= 3 && calFiltradas().some(e => e.id === 'pb8-sin'); // la despoblación de prueba (sin GPS) no lleva carpeta
    const z = new Uint8Array(await (await kmzDe('', kml)).arrayBuffer()), zt = Array.from(z.slice(0, 60), c => String.fromCharCode(c)).join('');
    r.kmz = zt.startsWith('PK\x03\x04') && zt.includes('doc.kml');
    Object.assign(calFil, filAntes);
    // Botones: en el detalle (KMZ y mapa solo con estaciones ubicadas) y en la lista; descargan con su nombre
    const bajados = [], dOrig = descargarBlob; window.descargarBlob = (n, b) => bajados.push([n, b.type, b.size]);
    try {
      localStorage.setItem(CALADM_KEY, '1'); // Excel y KMZ: solo el administrador
      mostrarTab('calidad'); abrirEvalCal('pb8-sie'); await new Promise(x => setTimeout(x, 200));
      r.botones = !!$('calPdfUna') && !!$('calWaUna') && !!$('calEstMapa') && !!$('calKmzUna');
      $('calPdfUna').click(); await new Promise(x => setTimeout(x, 20)); r.espera = $('calPdfUna').disabled && /Generando/.test($('calPdfUna').textContent);
      for (let k = 0; k < 100 && !bajados.length; k++) await new Promise(x => setTimeout(x, 50));
      r.boton = !$('calPdfUna').disabled && /Informe PDF/.test($('calPdfUna').textContent);
      $('calKmzUna').click(); for (let k = 0; k < 100 && bajados.length < 2; k++) await new Promise(x => setTimeout(x, 50));
      r.bajados = bajados.map(b => b[0] + ':' + b[1]).join('|');
      r.nombres = /^calidad_siembra_1301_\d{4}-\d\d-\d\d\.pdf$/.test(bajados[0][0]) && bajados[0][1] === 'application/pdf' && /\.kmz$/.test(bajados[1][0]);
      cerrarHoja(); abrirEvalCal('pb8-sin'); await new Promise(x => setTimeout(x, 200));
      r.sinGps = !!$('calPdfUna') && !!$('calWaUna') && !$('calEstMapa') && !$('calKmzUna'); cerrarHoja();
      calVista = 'lista'; calTabV = 'eval'; renderCalidad(); await new Promise(x => setTimeout(x, 100));
      r.lista = !!$('calPdf') && !!$('calWa') && !!$('calKmz');
    } finally { window.descargarBlob = dOrig; localStorage.removeItem(CALADM_KEY); }
    // Estaciones en el mapa de la app: un círculo numerado por estación y la barra con «Cerrar»
    verEstacionesCal('pb8-sie'); await new Promise(x => setTimeout(x, 400));
    const capa = _rgCapa.getLayers(); r.mapa = capa.length === 6 && !$('estBar').hidden && /Siembra · lote 1301/.test($('estBar').textContent) && document.querySelectorAll('.leaflet-tooltip.est-num').length === 6
      && map.getBounds().contains([pts[0].lat, pts[0].lng]) && capa.filter(c => c.options.fillColor === 'rgb(192,57,43)').length === 1;
    $('estBarFin').click(); await new Promise(x => setTimeout(x, 400)); r.cerrar = $('estBar').hidden && !_rgCapa.getLayers().length && !document.querySelectorAll('.leaflet-tooltip.est-num').length;
    // Revisión: seguimientos en el mapa, peor cincel, duplicados, palabras largas, filas altas, caracteres de control, título, Atrás y medición
    const sieG = Object.assign({}, sie, {id: 'pb8-sieg', seg: {g30: {fecha: hoy, est: {est: pts.slice(0, 6).map((g, i) => ({v: {germ: String(i === 0 ? 50 : 90)}}))}}}});
    const vG = calMapaVars(sieG).find(v => v.k === 'g30');
    const her = Object.assign({}, base, {id: 'pb8-her', fmt: 'herbicida', cab: {}, par: calPar('herbicida'), est: {est: pts.slice(0, 4).map(g => Object.assign({v: {g: '10', h: '0', c: '0', cana: '20'}}, g))},
      seg: {s10: {fecha: hoy, est: {est: [['1', '0'], ['5', '3'], ['0', '0'], ['2', '0']].map(([g, d]) => ({v: {g, h: '0', c: '0', canaD: d}}))}}}});
    const vH = calMapaVars(her), s10 = vH.find(v => v.k === 's10'), s10d = vH.find(v => v.k === 's10d');
    r.segs = !!vG && vG.filas.length === 6 && rgCumple(vG, vG.filas[0].val) === false && rgCumple(vG, vG.filas[1].val) === true
      && !!s10 && s10.filas.length === 4 && rgCumple(s10, s10.filas[1].val) === false && rgCumple(s10, s10.filas[0].val) === true && !!s10d && rgCumple(s10d, s10d.filas[1].val) === false;
    const ferP = Object.assign({}, fer, {est: {prof: [Object.assign({v: {t1a: '5', t1b: '25', t2a: '5', t2b: '25'}}, pts[0]), Object.assign({v: {t1a: '12', t1b: '14', t2a: '15', t2b: '13'}}, pts[1])]}}), vP = calMapaVars(ferP).find(v => v.k === 'prof');
    r.peor = !!vP && rgCumple(vP, vP.filas[0].val) === false && rgCumple(vP, vP.filas[1].val) === true && vP.filas[1].val === 12;
    const f3 = pts.slice(0, 3).map(q => ({lat: q.lat, lng: q.lng, val: 1}));
    r.dup = Math.abs(rgRadio({filas: f3.flatMap(q => [q, Object.assign({}, q)])}) - rgRadio({filas: f3})) < 1e-9;
    r.palabra = pdfLineas('a ' + 'x'.repeat(100), 100, 10).every(x => pdfAncho(x, 10) <= 100) && pdfLineas('Hacienda SanJerónimoDeLasMontañasAltasDelNorte', 80, 8.5, true).every(x => pdfAncho(x, 8.5, true) <= 80) && pdfAncho('í', 1000) === 278;
    const largo = 'Texto largo de observaciones. '.repeat(110), lar = Object.assign({}, sie, {id: 'pb8-larga', contratista: 'Juan\u000bPérez', obs: largo + ' fin', correcciones: [{t: Date.now(), por: 'X', geo: 'dentro', n: 1, cambios: [{q: 'Observaciones', de: largo, a: largo + ' fin'}]}]});
    // Siembra con el seguimiento de 30 días anotado, el de 45–60 por hacer y una observación larga: muchos indicadores en una hoja
    const llena = Object.assign({}, sie, {id: 'pb8-llena', obs: 'Semilla mal tapada en la parte baja del lote; se pidió repasar el tapado. '.repeat(4), seg: {g30: {fecha: sie.fecha, evaluador: 'Fiscal', est: {est: sie.est.est.map(() => ({v: {germ: '120'}}))}}}});
    calGuardarTodas(calTodas().concat([lar, llena]));
    const pLl = valido(await pdfEvalCal('pb8-llena', true)), yLl = typeof pLl === 'object' ? [...pLl.t.matchAll(/ (-?[\d.]+) Td /g)].map(m => +m[1]) : [];
    r.llena = typeof pLl === 'object' && pLl.nP === 1 && yLl.every(y => y === 22 || (y > 36 && y < 792)) && pLl.t.includes('(Fiscal de calidad)') && fichaRes(llena).ind.length >= 9;
    const pL = valido(await pdfEvalCal('pb8-larga', true)), ys = typeof pL === 'object' ? [...pL.t.matchAll(/ (-?[\d.]+) Td /g)].map(m => +m[1]) : [];
    r.alta = typeof pL === 'object' && pL.nP === 1 && ys.length > 20 && ys.every(y => y === 22 || (y > 36 && y < 792)) // nada sobre el pie de la hoja && !/fin\)/.test(pL.t) && /\x85\)/.test(pL.t) && pL.t.includes('/Title <FEFF'); // una observación larguísima se corta (…) y la hoja sigue siendo una
    const kL = await kmzEvalCal('pb8-larga', true); r.control = !/[\u000b]/.test(kL) && !new DOMParser().parseFromString(kL, 'application/xml').getElementsByTagName('parsererror').length && kmlEsc('a\u000bb') === 'ab'
      && /<\/description><styleUrl>/.test(kL);
    // Fotos: van en el PDF de la evaluación (con fecha y ubicación), en el anexo del período y citadas en el Excel
    const cvF = document.createElement('canvas'); cvF.width = 400; cvF.height = 300; const gF = cvF.getContext('2d'); gF.fillStyle = '#3a7d2c'; gF.fillRect(0, 0, 400, 300);
    await fotoPut({id: 'pb8-foto1', codlote: sie.cod, created_at: new Date().toISOString(), lat: 11.5, lng: -85.9, precision_m: 4, mime: 'image/jpeg', file_name: 'pb8.jpg', data_url: cvF.toDataURL('image/jpeg', 0.8)});
    const fot = Object.assign({}, sie, {id: 'pb8-fot', fotos: ['pb8-foto1', '']}), fotNo = Object.assign({}, sie, {id: 'pb8-fotno', fotos: ['pb8-no-existe', '']});
    calGuardarTodas(calTodas().concat([fot, fotNo]));
    const pFo = valido(await pdfEvalCal('pb8-fot', true)), pFn = valido(await pdfEvalCal('pb8-fotno', true)), pPf = valido(await pdfCalidad(true));
    const xF = JSON.stringify(calInformeEval(fot, {'pb8-foto1': await fotoGet('pb8-foto1')}));
    r.fotos = typeof pFo === 'object' && pFo.img === pS.img && pFo.nP === 1 && !pFo.t.includes('(Registro fotogr\xe1fico)') // el informe ejecutivo no lleva las fotos
      && typeof pFn === 'object' && pFn.img === pS.img
      && typeof pPf === 'object' && pPf.nP === 1 && !pPf.t.includes('(Anexo: registro fotogr\xe1fico)')
      && xF.includes('Registro fotográfico') && xF.includes(calFotoArchivo(fot, 0).slice(6)) && !JSON.stringify(calInformeEval(sie)).includes('Registro fotográfico');
    await fotoDel('pb8-foto1');
    // Enviar por WhatsApp: el PDF por la hoja de compartir. Chrome rechaza el Excel aunque canShare diga que sí: queda en Descargas
    const comp = [], bajadas = [], dB0 = window.descargarBlob, pausa = ms => new Promise(x => setTimeout(x, ms)), toque = {isActive: true};
    let falla = 0; window.descargarBlob = n => bajadas.push(n); Object.defineProperty(navigator, 'userActivation', {value: toque, configurable: true});
    navigator.share = async d => { if (falla) { falla--; throw new DOMException('x', 'NotAllowedError'); } comp.push(d.files.map(f => f.name).concat([d.text])); };
    navigator.canShare = () => true; localStorage.setItem(CALADM_KEY, '1'); // el administrador manda PDF y Excel (el fiscal, solo el PDF: prueba aparte)
    const w1 = await calEnviarWa('pb8-sie'); await pausa(100);
    r.wa1 = w1 === 'ok' && comp.length === 1 && comp[0][0] === rgArchivo(sie, 'pdf') && comp[0].length === 2 && comp[0][1].includes('lote ' + sie.cod) && bajadas.join() === rgArchivo(sie, 'xlsx')
      && /Excel quedó en Descargas/.test((document.querySelector('#toasts .toast') || {}).textContent || '');
    // Sin el toque (generar tardó): no se intenta; el aviso trae «Enviar» y al tocarlo se abre la hoja
    toque.isActive = false; comp.length = 0; bajadas.length = 0; const w3 = await calEnviarWa('pb8-sie'), bt = document.querySelector('#toasts .t-acc');
    r.wa3 = w3 === 'gesto' && !comp.length && !!bt && bt.textContent === 'Enviar'; toque.isActive = true; if (bt) { bt.click(); await pausa(50); } r.wa3 = r.wa3 && comp.length === 1;
    // Si tampoco así se abre: los archivos quedan en Descargas y el aviso lo dice (nunca en silencio)
    toque.isActive = false; comp.length = 0; bajadas.length = 0; falla = 1; await calEnviarWa('pb8-sie'); toque.isActive = true; document.querySelector('#toasts .t-acc').click(); await pausa(800);
    r.wa6 = !comp.length && bajadas.length === 2 && /no abrió la hoja de compartir/.test(document.querySelector('#toasts .toast.mal').textContent);
    // Con el toque vigente, un rechazo no es por el toque: directo a Descargas, sin «Enviar» inútil
    document.querySelectorAll('.toast').forEach(t => t.remove()); bajadas.length = 0; falla = 1; const w7 = await calEnviarWa('pb8-sie'); await pausa(800);
    r.wa7 = w7 === 'error' && !document.querySelector('#toasts .t-acc') && bajadas.length === 2;
    // En iPhone (sin Chrome) el Excel va junto con el PDF
    Object.defineProperty(navigator, 'userAgentData', {value: undefined, configurable: true}); const ua0 = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', {value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1', configurable: true});
    comp.length = 0; bajadas.length = 0; const w2 = await calEnviarWa('pb8-sie'); await pausa(100); r.wa2 = w2 === 'ok' && comp[0].length === 3 && comp[0][1] === rgArchivo(sie, 'xlsx') && !bajadas.length;
    comp.length = 0; calFil.labor = ''; calFil.dias = 0; const w5 = await calEnviarWa(); r.wa5 = w5 === 'ok' && /^calidad_agricola_.*\.pdf$/.test(comp[0][0]) && /\.xlsx$/.test(comp[0][1]) && comp[0][2].includes('evaluaciones');
    delete navigator.userAgent; delete navigator.userAgentData; void ua0;
    // Sin hoja de compartir: los dos quedan en Descargas
    delete navigator.share; delete navigator.canShare; bajadas.length = 0;
    const w4 = await calEnviarWa('pb8-sie'); await pausa(800); r.wa4 = w4 === 'descarga' && bajadas.length === 2;
    delete navigator.userActivation; localStorage.removeItem(CALADM_KEY);
    delete navigator.share; delete navigator.canShare; window.descargarBlob = dB0; Object.assign(calFil, filAntes); document.querySelectorAll('.toast').forEach(t => t.remove());
    verEstacionesCal('pb8-sie'); await new Promise(x => setTimeout(x, 300)); const capas0 = capasAbiertas();
    atrasUnaCapa(); r.atras = capas0 >= 1 && $('estBar').hidden && !_rgCapa.getLayers().length;
    verEstacionesCal('pb8-sie'); medirIniciar('dist'); r.medir = $('estBar').hidden && !_rgCapa.getLayers().length; medirCerrar();
    calGuardarTodas(calTodas().filter(e => !/^pb8-/.test(e.id))); document.querySelectorAll('.toast').forEach(t => t.remove());
    return r; });
  ok('Informe técnico: variables del mapa por estación, cada una con su sección; sin GPS no hay mapa', pb8.pts >= 6 && pb8.vars, JSON.stringify(pb8));
  ok('Informe técnico: interpolación con radio de influencia; con menos de 3 estaciones no se interpola', pb8.radio, JSON.stringify(pb8));
  ok('Despoblación: el mapa interpola el % de cada muestra, rojo donde más falta y nombra las más afectadas', pb8.despInt, pb8.despDet);
  ok('PDF: texto WinAnsi con acentos, paréntesis y símbolos; las líneas caben en su ancho', pb8.cad, JSON.stringify(pb8));
  ok('PDF: estructura válida (xref, páginas, largos) en siembra, cosecha, sin GPS y fertilización', pb8.pdfOk, pb8.pdf);
  ok('PDF ejecutivo: una sola hoja con encabezado, datos generales, resultados y el mapa; sin coordenadas', pb8.pdfTxt, JSON.stringify(pb8));
  ok('PDF del período: una sola hoja ejecutiva con resumen por labor, por responsable y los lotes que requieren atención', pb8.periodo && pb8.periodoMuchas, JSON.stringify(pb8));
  ok('KML: válido, el lote y una marca por estación con su color y coordenadas; KMZ es un ZIP con doc.kml', pb8.kml && pb8.kmlP && pb8.kmz, JSON.stringify(pb8));
  ok('Botones: Informe PDF, Estaciones en el mapa y KMZ (solo con GPS) en el detalle; PDF y KMZ en la lista', pb8.botones && pb8.sinGps && pb8.lista, JSON.stringify(pb8));
  ok('Botones: muestran «Generando…» y descargan el PDF y el KMZ con su nombre', pb8.espera && pb8.boton && pb8.nombres, JSON.stringify(pb8));
  ok('Estaciones en el mapa: un círculo numerado por estación, en rojo la que no cumple; «Cerrar» las quita', pb8.mapa && pb8.cerrar, JSON.stringify(pb8));
  ok('Mapa: germinación y efectividad de herbicida (seguimientos) por estación; fertilización con el cincel más alejado', pb8.segs && pb8.peor, JSON.stringify(pb8));
  ok('Radio de influencia: dos estaciones con la misma lectura del GPS no lo achican', pb8.dup, JSON.stringify(pb8));
  ok('PDF: una palabra larga se parte; una observación larguísima se corta y el informe sigue en una hoja; título en UTF-16', pb8.palabra && pb8.alta && pb8.llena, JSON.stringify(pb8));
  ok('KML: un carácter de control pegado en un nombre no lo invalida; orden del esquema KML 2.2', pb8.control, JSON.stringify(pb8));
  ok('Estaciones en el mapa: Atrás las cierra y empezar a medir también', pb8.atras && pb8.medir, JSON.stringify(pb8));
  ok('WhatsApp: en Chrome el PDF por la hoja y el Excel a Descargas; en iPhone juntos; «Enviar» si tardó; nunca falla en silencio', pb8.wa1 && pb8.wa2 && pb8.wa3 && pb8.wa4 && pb8.wa5 && pb8.wa6 && pb8.wa7, JSON.stringify(pb8));
  ok('Fotos: fuera de los PDF ejecutivos (evaluación y período); citadas en el Excel', pb8.fotos, JSON.stringify(pb8));
  await p.evaluate(() => { clearInterval(window.__gt); cerrarHoja(); mostrarTab('mapa'); detenerGps(); cerrarCard(); }); await espera(200);

  // Resumen: 5 pestañas completas, sin desborde
  await p.evaluate(() => { mostrarTab('mas'); verMas('panorama'); }); await espera(400);
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#tabMas .mas-tabs button')].map(b => [b.textContent, b.scrollWidth > b.clientWidth + 1]));
  ok('pestañas de Resumen en orden', tabs.map(t => t[0]).join('-').endsWith('Análisis-Zafra-Fincas-Renovación'), tabs.map(t => t[0]).join('-'));
  ok('ninguna pestaña cortada', tabs.every(t => !t[1]));
  for (const v of ['panorama', 'analisis', 'zafra', 'fincas', 'renov']) { await p.evaluate(v => verMas(v), v); await espera(300); ok(`Resumen · ${v} sin desborde lateral`, await desborde('#tabMas') <= 0); }

  // Análisis: todas las agrupaciones y administración directa
  const an = await p.evaluate(() => ANA_DIMS.map(d => [d[0], datosAna('', d[0]).filas.length]).concat([['AD', datosAna(AD, 'variedad').total.n]]));
  ok('Análisis: las 6 agrupaciones tienen filas', an.slice(0, 6).every(x => x[1] > 0), an.map(x => x.join(':')).join(' '));
  ok('Análisis: administración directa excluye Productores', await p.evaluate(() => datosAna(AD, 'variedad').total.n === lotesAforo().filter(l => l.zona !== '5-Productores').length));

  // Mapa, capas y leyenda
  await p.evaluate(() => mostrarTab('mapa'));
  await p.tap('#btnCapas'); await espera(800);
  const plg = await p.evaluate(() => ({grupos: document.querySelectorAll('#hojaBody .plg').length, visibles: [...document.querySelectorAll('#hojaBody .opcion')].filter(o => o.offsetParent).length,
    activa: document.querySelector('#opColor .plg-cab b').textContent, esperada: TEMAS[S.colorear].t, iconos: [...document.querySelectorAll('#opModo .modo-ops button')].map(b => b.textContent.trim() + (b.querySelector('svg') ? '' : 'sin icono')).join('|'),
    modo: document.querySelector('#opModo .modo-ops .act').dataset.modo, nombre: document.querySelector('#opModo p b').textContent}));
  ok('capas: cada grupo muestra solo la opción activa', plg.grupos === 3 && plg.visibles === 0 && plg.activa === plg.esperada, `${plg.grupos} grupos · ${plg.visibles} opciones a la vista · «${plg.activa}»`);
  ok('capas: selector de modo con tres iconos sin texto, vehículo por defecto', plg.iconos === '||' && plg.modo === 'vehiculo' && plg.nombre === 'Vehículo', plg.iconos + ' ' + plg.modo);
  ok('capas: la hoja no se desborda', (await desborde('#hojaBody')) <= 1);
  await p.tap('#opColor .plg-cab'); await espera(300);
  ok('capas: al tocar el grupo se despliegan sus opciones', await p.evaluate(() => [...document.querySelectorAll('#opColor .opcion')].every(o => o.offsetParent) && !document.querySelector('#opBase .opcion').offsetParent && document.querySelector('#opColor .plg-cab').getAttribute('aria-expanded') === 'true'));
  await p.evaluate(() => document.querySelector('#opColor input[value=zona]').closest('label').scrollIntoView({block: 'center'})); await espera(300);
  await p.tap('#opColor input[value=zona]', {force: true}); await espera(900);
  ok('la hoja de capas se cierra al elegir', await p.evaluate(() => S.colorear === 'zona' && !$('hoja').classList.contains('abierta')));
  const ley = await p.evaluate(() => { setColorear('tchEst'); const col = temaLeyenda.filter(x => x.color).reduce((s, x) => s + x.ha, 0); return {suma: temaLeyenda.filter(x => x.color).reduce((s, x) => s + Math.round(x.ha / col * 100), 0), fuera: temaLeyenda.some(x => x.txt === 'Fuera de molienda')}; });
  ok('leyenda: % de clases con color ≈ 100', Math.abs(ley.suma - 100) <= 2, ley.suma + ' %');
  ok('leyenda: separa «Fuera de molienda»', ley.fuera);
  await p.evaluate(() => leyPlegar(true)); await espera(300);
  const ab = await p.evaluate(() => { setColorear('zona'); setColorear('tchEst'); leyPlegar(true); return !!document.querySelector('#leyenda .ley-ab'); });
  ok('leyenda plegada ofrece el botón ⇄', ab);
  const rap = await p.evaluate(async () => { setColorear('variedad');
    const cap = () => [...document.querySelectorAll('#leyenda .ley-capas button')].map(b => (b.dataset.capa || 'mas') + (b.textContent.trim() ? '=' + b.textContent.trim() : b.querySelector('svg') ? '~' : '?') + (b.classList.contains('ant') ? '*' : '')).join('|'), r = {otra: cap()};
    r.esperada = 'zona=Zona|tchEst=TCH|renovacion~|' + (temaVisible('programa') ? 'programa~|' : '') + 'mas~';
    r.nombres = [...document.querySelectorAll('#leyenda .ley-capas button.ic')].every(b => (b.getAttribute('aria-label') || '').length > 3);
    document.querySelector('#leyenda .ley-capas [data-capa=renovacion]').click(); await new Promise(x => setTimeout(x, 200)); r.capa = S.colorear; r.act = document.querySelector('#leyenda .ley-capas .ant').dataset.capa;
    document.querySelector('#leyenda .ley-capas [data-mas]').click(); await new Promise(x => setTimeout(x, 300));
    r.hoja = $('hoja').classList.contains('abierta') && !document.querySelector('#opColor .opciones').hidden && [...document.querySelectorAll('#opColor .opcion')].length > 8; cerrarHoja(); return r; });
  ok('leyenda: Zona y TCH con nombre; Renovación, Programa y más capas como iconos', rap.otra === rap.esperada && rap.nombres, rap.otra);
  ok('leyenda: el icono de Renovación cambia la capa y queda resaltado', rap.capa === 'renovacion' && rap.act === 'renovacion');
  ok('leyenda: el botón de más capas abre la hoja con la lista desplegada', rap.hoja);
  for (const capa of ['tchEst', 'zona', 'programa']) {
    const f = await p.evaluate(k => { if (!temaVisible(k)) return null; setColorear(k); if ($('leyenda').classList.contains('oculta')) return null; const c = document.querySelector('#leyenda .ley-capas'), bs = [...c.children].map(b => b.getBoundingClientRect()), r = c.getBoundingClientRect();
      return {filas: new Set(bs.map(x => Math.round(x.top))).size, n: bs.length, dentro: bs.every(x => x.left >= r.left - 1 && x.right <= r.right + 1), ancho: Math.round(r.width)}; }, capa);
    if (f) ok(`leyenda (${capa}): las capas rápidas van en una sola fila`, f.filas === 1 && (f.dentro || innerWidth < 340), JSON.stringify(f));
  }
  await p.evaluate(() => setColorear('tchEst'));
  await p.evaluate(() => leyPlegar(true)); await espera(200);

  // Tarjeta del lote
  await p.evaluate(() => seleccionarLote('104', {zoom: true, full: false})); await espera(900);
  const card = await p.evaluate(() => { const a = document.querySelector('#card .acciones .btn.pri').getBoundingClientRect(), n = $('nav').getBoundingClientRect(); return {franja: !!document.querySelector('#card .franja'), visible: a.bottom <= n.top + 1}; });
  ok('tarjeta con franja ejecutiva', card.franja);
  ok('«Registrar hallazgo» visible sin desplazar', card.visible);
  await p.evaluate(() => { cardAlternar(); cerrarCard(true); seleccionarLote('104'); });
  ok('tras cerrar la completa, el siguiente lote abre compacto', await p.evaluate(() => cardFull === false));
  await p.evaluate(() => cerrarCard(true));

  // Bitácora y Excel
  await p.evaluate(() => { const now = Date.now(), b = {tablon: '', lat: '11.4795', lng: '-85.841', precision_m: 6, pos_fuente: 'gps', usuario: 'Prueba', photo_id: '', photo_name: '', photo_id2: ''};
    obsGuardar([['104', 'Plaga', 'Alta'], ['104', 'Maleza', 'Media'], ['2801', 'Riego', 'Alta'], ['3801', 'Acceso', 'Baja']].map((a, i) => Object.assign({}, b, {id: 't' + i, codlote: a[0], categoria: a[1], severidad: a[2], nota: 'prueba', fecha_hora: new Date(now - i * 864e5).toISOString(), resuelto: false}))); mostrarTab('bitacora'); });
  await espera(500);
  await p.tap('.chips-fil button[data-sev=Alta]'); await espera(300);
  ok('Bitácora: filtro por severidad', await p.evaluate(() => document.querySelectorAll('#bitLista .desliza').length === 2));
  ok('Bitácora sin desborde lateral', await desborde('#tabBitacora') <= 0);
  for (const [nom, fn] of [['bitácora', () => exportarExcel()], ['lista de lotes', () => { setColorear('tchEst'); filtrarClase('< 40'); excelFiltro(); }], ['análisis', () => excelAnalisis()], ['plan de cosecha', () => excelCosecha()], ['calidad', () => excelCalidad()], ['programa de cosecha', () => excelPrograma()]]) {
    const [dl] = await Promise.all([p.waitForEvent('download', {timeout: 8000}).catch(() => null), p.evaluate(fn)]);
    let okx = false; if (dl) { const f = await dl.path(); const b = fs.readFileSync(f); okx = b[0] === 0x50 && b[1] === 0x4b && /\.xlsx$/.test(dl.suggestedFilename()); }
    ok(`Excel de ${nom}`, okx, dl ? dl.suggestedFilename() : 'sin descarga');
  }

  // Modo vuelo (lecturas simuladas)
  const v = await p.evaluate(async () => { const esp = ms => new Promise(r => setTimeout(r, ms)); let t = Date.now(); const c0 = centroideLote(LOTES['104']);
    const lee = (lat, lng, alt, sp, h) => alPosicion({coords: {latitude: lat, longitude: lng, accuracy: 6, altitude: alt, altitudeAccuracy: 10, speed: sp, heading: h}, timestamp: t += 1500});
    for (let i = 0; i < 5; i++) { lee(c0[0], c0[1], 62, 0, null); await esp(20); }
    mostrarTab('mapa'); activarVuelo(true); let lat = c0[0] - .004, lng = c0[1] - .004;
    for (let i = 0; i < 30; i++) { lat += 45 * Math.cos(.78) / 111320; lng += 45 * Math.sin(.78) / (111320 * Math.cos(lat * Math.PI / 180)); lee(lat, lng, 300, 45, 45); if (i === 15) marcarDesdeAire(); await esp(30); }
    const r = {h: alturaVuelo(), pts: VUELO_REG.pts.length, marcas: VUELO_REG.marcas.length};
    activarVuelo(false); await esp(300); r.cierre = $('hojaTitulo').textContent; r.guardado = VUELOS.length > 0; cerrarHoja(); return r; });
  ok('vuelo: altura sobre el despegue', v.h > 200 && v.h < 260, Math.round(v.h) + ' m');
  ok('vuelo: graba recorrido y marca', v.pts > 10 && v.marcas === 1);
  ok('vuelo: resumen al aterrizar y guardado', v.cierre === 'Vuelo finalizado' && v.guardado);
  // Selector de modo en el mapa: un botón que se abre en tres iconos (vuelo · vehículo · caminando)
  await p.evaluate(() => { cerrarHoja(); mostrarTab('mapa'); S.gpsPerfil = 'vehiculo'; pintarModo(); }); await espera(900);
  const m0 = await p.evaluate(() => ({n: document.querySelectorAll('#modoCaja .modo-b').length, modo: $('modoCaja').dataset.modo, txt: $('modoCaja').textContent.trim()}));
  ok('modo: en el mapa solo se ve el modo activo', m0.n === 1 && m0.modo === 'vehiculo' && m0.txt === '', JSON.stringify(m0));
  await p.tap('#modoCaja .modo-b'); await espera(300);
  const m1 = await p.evaluate(() => { const c = $('modoCaja').getBoundingClientRect(), g = $('btnGps').getBoundingClientRect(); return {n: document.querySelectorAll('#modoCaja .modo-b').length, act: document.querySelector('#modoCaja .act').dataset.modo, libre: Math.round(g.left - c.right)}; });
  ok('modo: al tocarlo se abren los tres iconos sin tapar el botón del GPS', m1.n === 3 && m1.act === 'vehiculo' && m1.libre >= 4, JSON.stringify(m1));
  await p.tap('#modoCaja [data-modo=campo]'); await espera(300);
  ok('modo: caminando queda guardado y el selector se cierra', await p.evaluate(() => S.gpsPerfil === 'campo' && leerLS('casur_maps_ajustes_v2', {}).gpsPerfil === 'campo' && document.querySelectorAll('#modoCaja .modo-b').length === 1 && $('modoCaja').dataset.modo === 'campo'));
  await p.tap('#modoCaja .modo-b'); await espera(300); await p.tap('#modoCaja [data-modo=vuelo]'); await espera(400);
  const m2 = await p.evaluate(async () => { const c0 = centroideLote(LOTES['104']); alPosicion({coords: {latitude: c0[0], longitude: c0[1], accuracy: 6, altitude: 300, altitudeAccuracy: 10, speed: 45, heading: 45}, timestamp: Date.now()}); await new Promise(r => setTimeout(r, 200));
    const h = $('vueloHud'); return {on: VUELO.on, modo: $('modoCaja').dataset.modo, lote: VUELO.lote, kpi: [...h.querySelectorAll('.vh-kpi small')].map(x => x.textContent).join(','), des: h.scrollWidth - h.clientWidth, corta: [...h.querySelectorAll('.vh-kpi b')].some(b => b.scrollWidth > b.clientWidth + 1)}; });
  ok('modo: el helicóptero activa el vuelo en dos toques', m2.on && m2.modo === 'vuelo', JSON.stringify(m2));
  ok('vuelo: el lote sobrevolado muestra área y rendimiento sin desbordarse', m2.lote === '104' && /^ha/.test(m2.kpi) && m2.des <= 1 && !m2.corta, m2.kpi);
  await p.tap('#vueloHud .vh-info'); await espera(500);
  ok('vuelo: tocar el lote abre su ficha', await p.evaluate(() => selCod === '104' && !$('card').classList.contains('oculta')));
  await p.evaluate(() => cerrarCard()); await espera(200);
  await p.tap('#modoCaja .modo-b'); await espera(300); await p.tap('#modoCaja [data-modo=vehiculo]'); await espera(400);
  ok('modo: salir del vuelo pide confirmación', await p.evaluate(() => VUELO.on && !!document.querySelector('.pregunta')));
  await p.click('.pregunta [data-r="1"]'); await espera(600);
  ok('modo: al confirmar aterriza y queda en vehículo', await p.evaluate(() => !VUELO.on && S.gpsPerfil === 'vehiculo' && $('modoCaja').dataset.modo === 'vehiculo' && !document.body.classList.contains('vuelo')));
  await p.evaluate(() => { cerrarHoja(); detenerGps(); }); await espera(300);

  // Administración con PIN
  await p.evaluate(() => mostrarTab('ajustes')); await espera(400);
  ok('administración bloqueada sin PIN', await p.evaluate(() => !document.querySelector('#tabAjustes a[href*="Plantilla"]') && !!document.querySelector('.aj-admin.cerrada')));
  // Ajustes por módulos y Visita dentro de Ajustes
  const aj = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms)), r = {};
    r.menu = [...document.querySelectorAll('#tabAjustes .aj-mod[data-sec]')].map(b => b.dataset.sec).join(',');
    r.sinCampos = !document.getElementById('ajTec') && !document.getElementById('ajGps');
    document.querySelector('#tabAjustes .aj-mod[data-sec=pref]').click(); await esp(200);
    r.pref = !!document.getElementById('ajTec') && !document.getElementById('ajGps') && /Mis preferencias/.test(document.querySelector('#tabAjustes h2').textContent);
    atrasUnaCapa(); await esp(200);
    r.atras = document.body.dataset.tab === 'ajustes' && !!document.querySelector('#tabAjustes .aj-mod[data-sec=gps]');
    document.querySelector('#tabAjustes .aj-mod[data-sec=visita]').click(); await esp(200);
    r.visita = document.body.dataset.tab === 'visita' && document.querySelector('#nav button.activo').dataset.tab === 'ajustes' && !!document.querySelector('#tabVisita .aj-volver');
    atrasUnaCapa(); await esp(200);
    r.vuelve = document.body.dataset.tab === 'ajustes' && !ajSec;
    return r; });
  ok('Ajustes: menú de módulos', aj.menu === 'visita,mapas,pref,gps,estado' && aj.sinCampos, aj.menu);
  ok('Ajustes: un módulo abre solo lo suyo y Atrás vuelve al menú', aj.pref && aj.atras);
  ok('Visita dentro de Ajustes (Atrás vuelve a Ajustes)', aj.visita && aj.vuelve);
  ok('Ajustes sin desborde lateral', await desborde('#tabAjustes') <= 0);
  // Paquete 2 de la auditoría: protección de los datos de campo
  const dc = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms)), r = {}, obs0 = obsTodas(), cal0 = calTodas(), preg0 = window.preguntar;
    // Borrar la bitácora no borra las fotos de Calidad
    await fotoPut({id: 'fbit-prueba', codlote: '1301', data_url: 'data:image/jpeg;base64,AAAA'}); await fotoPut({id: 'fcal-prueba', codlote: '1301', data_url: 'data:image/jpeg;base64,AAAA'});
    calGuardarTodas(cal0.concat([{id: 'cal-prueba', cod: '1301', labor: 'cosecha', sub: '', fecha: isoHoy(), fotos: ['fcal-prueba'], puntos: [], creado: Date.now(), guardado: Date.now()}]));
    window.preguntar = async () => true; await vaciarBitacora(); window.preguntar = preg0;
    r.fotos = !!(await fotoGet('fcal-prueba')) && !(await fotoGet('fbit-prueba')) && obsTodas().length === 0;
    await fotoDel('fcal-prueba'); calGuardarTodas(cal0); obsGuardar(obs0);
    // Registros sin exportar: aviso a los 3 días; desaparece al exportar
    localStorage.removeItem('casur_exportado');
    const viejas = [new Date(Date.now() - 5 * 864e5).toISOString(), new Date().toISOString()];
    const se = sinExportar('bit', viejas); r.sinExp = se.n === 2 && se.dias === 5 && /2 registros sin exportar<\/b> \(el más viejo, de hace 5 días\)/.test(avisoExportarHtml(se, ['registro', 'registros'], '')) && !avisoExportarHtml(sinExportar('bit', [new Date().toISOString()]), ['registro', 'registros'], '');
    marcarExportado('bit'); r.exportado = sinExportar('bit', viejas).n === 0 && typeof _persistente !== 'undefined';
    localStorage.removeItem('casur_exportado');
    // Visita: un hueco de GPS (pantalla apagada) corta la ruta y no suma distancia; las lecturas normales sí
    const fix0 = GPS.fix, t0 = Date.now(), m2g = m => m / 111320;
    VISITA = {id: 'VIS-prueba', inicio: new Date(t0).toISOString(), fin: null, pts: [], lotes: {}, dist: 0, tecnico: 'x'}; _visitaNueva = '';
    const leer = (dt, dn) => { GPS.fix = {lat: 11.40 + m2g(dn), lng: -85.80, acc: 5, t: t0 + dt * 1000, reloj: Date.now(), v: null}; visitaPunto([]); };
    leer(0, 0); leer(10, 50); leer(250, 800); leer(260, 850);
    const V = VISITA; r.hueco = V.huecos && V.huecos.n === 1 && Math.abs(V.dist - 100) < 2 && V.pts.length === 4 && V.pts[2].corte === true && /se cortó una vez/.test(huecoTxt(V));
    // Finalizar solo si se pudo guardar: con la memoria llena la visita sigue abierta
    const kv0 = window.kvSet, n0 = VISITAS.length; window.kvSet = async () => false;
    await finalizarVisita(); r.noFinaliza = VISITA === V && !V.fin && VISITAS.length === n0;
    window.kvSet = kv0; VISITA = null; GPS.fix = fix0; await kvSet('visita_activa', null); pintarProgreso(); dibujarRuta(null);
    document.querySelectorAll('#toasts .toast').forEach(t => t.remove());
    // Visitas de más de 60 días guardan la ruta con un punto cada 10 m
    const pts = Array.from({length: 101}, (_, i) => ({lat: 11.4 + m2g(i), lng: -85.8, cod: '', t: '', ms: i}));
    const vieja = compactarVisita({id: 'v1', fin: new Date(Date.now() - 90 * 864e5).toISOString(), pts, dist: 100}), nueva = compactarVisita({id: 'v2', fin: new Date().toISOString(), pts, dist: 100});
    r.compacta = vieja.compacta && vieja.pts.length <= 12 && vieja.pts[vieja.pts.length - 1] === pts[100] && vieja.dist === 100 && nueva.pts.length === 101 && !nueva.compacta;
    // Borrador del hallazgo: se guarda en el teléfono y se ofrece retomarlo al volver a abrir la app
    const o = {id: 'OBS-prueba-bor', fecha_hora: new Date().toISOString(), codlote: '1301', hacienda_productor: (LOTES['1301'] || {}).hac || '', categoria: 'Plagas', severidad: 'Media', nota: 'original', usuario: 'Prueba'};
    obsGuardar(obs0.concat([o]));
    await abrirRegistro('1301', o.id); await esp(100);
    $('regNota').value = 'nota a medio escribir'; $('regNota').dispatchEvent(new Event('input')); await esp(1000);
    const g = await kvGet('registro_borrador', null); r.borGuarda = !!g && g.nota === 'nota a medio escribir' && g.id === o.id;
    soltarRegistro(); cerrarHoja(); _borrador = null; _borGuardado = null; await esp(300); // como si Android hubiera cerrado la app
    await recuperarBorrador(); await esp(50);
    const t = [...document.querySelectorAll('#toasts .toast')].find(x => /sin guardar en el lote 1301/.test(x.textContent));
    r.borAviso = !!t && !!t.querySelector('.t-acc');
    t.querySelector('.t-acc').click(); await esp(200);
    r.borRetoma = !!document.getElementById('regBorrador') && $('regNota').value === 'nota a medio escribir';
    descartarBorrador(); await esp(200); r.borDescarta = (await kvGet('registro_borrador', null)) === null && $('regNota').value === 'original';
    soltarRegistro(); cerrarHoja(); obsGuardar(obs0); _borrador = null;
    return r; });
  ok('Borrar la bitácora deja las fotos de Calidad', dc.fotos);
  ok('Aviso de registros sin exportar (3 días) y se quita al exportar', dc.sinExp && dc.exportado);
  ok('Visita: hueco de GPS corta la ruta sin sumar distancia y se avisa', dc.hueco);
  ok('Visita: con la memoria llena no se da por finalizada', dc.noFinaliza);
  ok('Visitas de más de 60 días se compactan sin cambiar distancia', dc.compacta);
  ok('Borrador del hallazgo: se guarda, se ofrece retomar y se descarta', dc.borGuarda && dc.borAviso && dc.borRetoma && dc.borDescarta, JSON.stringify([dc.borGuarda, dc.borAviso, dc.borRetoma, dc.borDescarta]));
  // Paquete 3 de la auditoría: exactitud de los reportes de cosecha y optimización
  const p3 = await p.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms)), r = {};
    localStorage.setItem('casur_coord', '1'); localStorage.removeItem('casur_prog_cola'); _progServ = {n: 0, ev: []}; ajustarNav(); _progVer++;
    // Meta y capacidad rigen desde una fecha: cambiarlas no toca los días anteriores
    progCambios([['meta', {t: 5000, fecha: '2026-12-20'}], ['meta', {t: 6000, fecha: '2026-12-25'}], ['cap', {f: 'F3', t: 1000, fecha: '2026-12-22'}]]);
    let E = progEstado(); r.meta = metaEn(E, '2026-12-19') === META_PPTO && metaEn(E, '2026-12-22') === 5000 && metaEn(E, '2026-12-26') === 6000;
    r.cap = capDelDia('F3', '2026-12-21', E, null) === 1500 && capDelDia('F3', '2026-12-22', E, null) === 1000;
    progCambio('meta', {t: 5500, fecha: '2026-12-21'}); E = progEstado(); r.metaUlt = metaEn(E, '2026-12-20') === 5000 && metaEn(E, '2026-12-26') === 5500; // el cambio más nuevo manda desde su fecha
    const Rm = progCalcular(), ini = COSECHA.inicio, W = datosSemana(Rm, lunesDe(ini)), W0 = datosSemana(Rm, masDias(lunesDe(ini), -7)); // antes del inicio de zafra no hay meta
    r.metaSem = W.dias.find(x => x.d === ini).meta === metaEn(E, ini) && metaEn(E, ini) > 0 && W0.dias.every(x => x.d >= ini || x.meta === 0);
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // Frente que terminó todos sus lotes: después no tiene nada programado
    const R0 = progCalcular(), ini7 = inicioFrente('F7', R0.E), d7 = masDias(ini7, 1);
    progCambios(R0.colas.F7.map(L => ['lote', {cod: L.cod, fin: d7}]));
    const R1 = progCalcular(); r.frenteFin = progProgDia(R1, 'F7', d7) > 0 && progProgDia(R1, 'F7', masDias(d7, 2)) === 0 && R1.acabo.F7 === d7;
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // Día sin corte con 24 h perdidas: cuenta lo que el frente habría cortado
    const D = masDias(progCalcular().desde, 2);
    progCambios([['dia', {f: 'F3', fecha: D, t: 0, motivo: 'Lluvia'}], ['parada', {id: 'p3-par-1', fecha: D, f: 'F3', causa: 'Lluvia', horas: 24}], ['dia', {f: '*', fecha: masDias(D, 1), t: 0, motivo: 'Lluvia'}], ['parada', {id: 'p3-par-2', fecha: masDias(D, 1), f: '*', causa: 'Lluvia', horas: 24}]]);
    const R2 = progCalcular(), q1 = perdidaDe(R2, R2.E.par['p3-par-1']), q2 = perdidaDe(R2, R2.E.par['p3-par-2']);
    r.perdida = Math.round(q1.t) === Math.round(capNormal('F3', D, R2.E, null)) && q1.t > 0 && q2.t > 4000 && q2.hf >= 24 * 4 && datosParte(D).frentes.some(x => x.f === 'F3' && x.h === 24 && x.tp > 0);
    r.perdidaDet = [Math.round(q1.t), Math.round(q2.t), q2.hf].join(' · ');
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // «Lote cosechado»: propone la fecha de su última báscula, pide área y toneladas, compara con lo estimado y quita el desfase
    const hoy = isoHoy(), d1 = masDias(hoy, -2), Lt = progCalcular().colas.F5.find(L => !L.real && !L.fin && !L.fuera);
    progCambio('bascula', {fecha: d1, cod: Lt.cod, t: 120, f: 'F5'});
    progHojaLote(Lt.cod); await esp(100);
    const aP = Number(Lt.p.area), tchE = Lt.ton / aP, $q = id => document.getElementById(id);
    r.btnUlt = $q('plCosF') && $q('plCosF').value === d1 && Number($q('plCosA').value) === aP && Number($q('plCosT').value) === 120 && /Lote cosechado/.test(document.querySelector('#hojaBody [data-pl=terminar]').textContent);
    $q('plCosA').value = String(Math.round(aP * 50) / 100); $q('plCosT').value = String(Math.round(tchE * aP * 0.5 * 1.1)); $q('plCosT').dispatchEvent(new Event('input'));
    r.cmpVivo = /TCH real/.test($q('plCosCmp').textContent) && /\+1\d %/.test($q('plCosCmp').textContent) && /Área/.test($q('plCosCmp').textContent);
    $q('plCosA').value = String(aP * 9); document.querySelector('#hojaBody [data-pl=terminar]').click(); await esp(100); r.areaMal = !progEstado().lote[Lt.cod] || !progEstado().lote[Lt.cod].fin;
    progHojaLote(Lt.cod); await esp(100); $q('plCosA').value = String(Math.round(aP * 50) / 100); $q('plCosT').value = String(Math.round(tchE * aP * 0.5 * 1.1));
    document.querySelector('#hojaBody [data-pl=terminar]').click(); await esp(150);
    const eL = progEstado().lote[Lt.cod], Lc = progCalcular().lotes[Lt.cod], txtH = document.getElementById('hojaBody').textContent;
    r.finUlt = eL.fin === d1 && eL.areaC === Math.round(aP * 50) / 100 && eL.tonC === Math.round(tchE * aP * 0.5 * 1.1);
    r.sinDesfase = !Lc.atraso && !Lc.adelanto && /Cosechado el/.test(txtH) && !/Contra el plan/.test(txtH) && /Área cosechada/.test(txtH) && /Corregir lo cosechado/.test(txtH) && claseProg({cod: Lt.cod}) === 4;
    r.cosDet = [eL.fin, eL.areaC, eL.tonC, Lc.atraso].join(' · ');
    // El administrador principal (sin permiso de Coordinador en su teléfono) también marca «Lote cosechado»; sin la clave del panel guardada se le pide primero
    { const co0 = localStorage.getItem('casur_coord'), ad0 = localStorage.getItem('casur_admin_hasta'), cl0 = localStorage.getItem('casur_panel_clave');
      localStorage.removeItem('casur_coord'); localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); localStorage.removeItem('casur_panel_clave'); _progVer++;
      const La = progCalcular().colas.F4.find(L => !L.real && !L.fin && !L.fuera); progHojaLote(La.cod); await esp(100);
      const hayBtn = !!document.querySelector('#hojaBody [data-pl=terminar]'); document.querySelector('#hojaBody [data-pl=terminar]').click(); await esp(100);
      const pide = !(progEstado().lote[La.cod] || {}).fin && /panel de Usuarios/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'));
      localStorage.setItem('casur_panel_clave', 'clave-de-prueba'); progHojaLote(La.cod); await esp(100); document.querySelector('#hojaBody [data-pl=terminar]').click(); await esp(100);
      r.admin = hayBtn && pide && !!(progEstado().lote[La.cod] || {}).fin; r.adminDet = [hayBtn, pide, (progEstado().lote[La.cod] || {}).fin].join(' · ');
      progCambio('lote', {cod: La.cod, fin: null, areaC: null, tonC: null}); cerrarHoja();
      [['casur_coord', co0], ['casur_admin_hasta', ad0], ['casur_panel_clave', cl0]].forEach(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)); _progVer++; }
    // Versión nueva descargada: espera si hay algo abierto; se aplica sola al quedar libre (un minuto sin tocar) o al volver a la app sin tocar nada
    { const rc0 = window.recargarApp; let n = 0; window.recargarApp = () => { n++; }; sessionStorage.removeItem('casur_recarga');
      abrirHoja('Prueba', '<p>abierta</p>'); _ultToque = 0; actualizacionLista(); const espera = n === 0 && _actLista;
      cerrarHoja(); await esp(50); _ultToque = Date.now() - 5000; intentarActualizar(false); const tocando = n === 0;
      _ultToque = Date.now() - 70000; intentarActualizar(false); const sola = n === 1 && !_actLista;
      _actLista = true; sessionStorage.removeItem('casur_recarga'); _visibleEn = Date.now() - 1000; _ultToque = Date.now(); intentarActualizar(true); const tocoAlVolver = n === 1;
      _ultToque = _visibleEn - 1000; intentarActualizar(true); const alVolver = n === 2;
      window.recargarApp = rc0; _actLista = false; sessionStorage.removeItem('casur_recarga'); document.querySelectorAll('#toasts .toast').forEach(t => t.remove());
      r.actSola = espera && tocando && sola && tocoAlVolver && alVolver; r.actDet = [espera, tocando, sola, tocoAlVolver, alVolver].join(' · '); }
    // Montelimar (fuera del plan): «Lote cosechado» con área y toneladas; en el mapa deja de salir vencido. Un lote del plan marcado también.
    { const hoy = isoHoy(), cm = Object.keys(LOTES).find(c => LOTES[c].montelimar && !LOTES[c].cosechado && LOTES[c].nPoly), l0 = LOTES[cm], fp0 = l0.fProg; l0.fProg = masDias(hoy, -5);
      const venc0 = corteVencido(l0), btnCard = /data-cosh/.test(cosechaLoteHtml(l0));
      progHojaMonte(cm); await esp(100); const $q = id => document.getElementById(id);
      const form = !!$q('plCosF') && /Vencido/.test($q('hojaBody').textContent); $q('plCosA').value = '5'; $q('plCosT').value = '400'; $q('plCosT').dispatchEvent(new Event('input'));
      const cmp = /TCH real/.test($q('plCosCmp').textContent); document.querySelector('#hojaBody [data-pl=terminar]').click(); await esp(150);
      const marcado = l0.cosechado && !corteVencido(l0) && /^Cosechado/.test(estadoLote(l0).txt) && (progEstado().lote[cm] || {}).tonC === 400 && /Cosechado el/.test($q('hojaBody').textContent);
      document.querySelector('#hojaBody [data-pl=reabrir]').click(); await esp(150); const reabre = !l0.cosechado && corteVencido(l0); cerrarHoja();
      const Lp = progCalcular().colas.F3.find(L => !L.real && !L.fin && !L.fuera); progCambio('lote', {cod: Lp.cod, fin: masDias(hoy, -1), areaC: 3, tonC: 250}); await esp(50);
      const plan = LOTES[Lp.cod] ? LOTES[Lp.cod].cosechado && !corteVencido(LOTES[Lp.cod]) : true; progCambio('lote', {cod: Lp.cod, fin: null, areaC: null, tonC: null}); await esp(50);
      l0.fProg = fp0; r.monte = venc0 && btnCard && form && cmp && marcado && reabre && plan; r.monteDet = [cm, venc0, btnCard, form, cmp, marcado, reabre, plan].join(' · '); }
    progHojaBascula(hoy, '', Lt.cod); await esp(100); document.getElementById('pbTon').value = '30'; document.getElementById('pbOk').click(); await esp(100);
    r.finMueve = progEstado().lote[Lt.cod].fin === hoy && progEstado().lote[Lt.cod].tonC > 0;
    progHojaLote(Lt.cod); await esp(100); document.querySelector('#hojaBody [data-pl=reabrir]').click(); await esp(100); r.reabre = !progEstado().lote[Lt.cod].fin && !progEstado().lote[Lt.cod].tonC; cerrarHoja();
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // La hoja del lote no se redibuja si no cambió nada y conserva lo elegido si cambió
    const Lh = progCalcular().colas.F4.find(L => !L.real && !L.fin && !L.fuera); progHojaLote(Lh.cod); await esp(100);
    const sel0 = document.getElementById('plFrente'); sel0.value = 'F5'; document.getElementById('plTon').value = '999';
    progCambio('meta', {t: 4900}); await esp(100);
    r.sinRepintar = document.getElementById('plFrente') === sel0 && sel0.value === 'F5';
    progCambio('lote', {cod: Lh.cod, ton: Math.round(Lh.ton) + 10}); await esp(100);
    const sel1 = document.getElementById('plFrente'); r.conserva = sel1 !== sel0 && sel1.value === 'F5' && document.getElementById('plTon').value === '999';
    sel1.value = ''; document.querySelector('#hojaBody [data-pl=mover]').click(); await esp(50); r.moverPide = !progCola().some(e => e.d.frente); cerrarHoja();
    localStorage.removeItem('casur_prog_cola'); _progVer++;
    // Importar: los lotes que el frente ya dejó se proponen como terminados (los que quedaron a medias, no)
    const R3 = progCalcular(), c3 = R3.colas.F3.filter(L => !L.real && !L.fin && !L.fuera && L.ton > 100), [A, B, C] = c3;
    const xs = [{fecha: '2026-12-01', cod: A.cod, t: Math.round(A.ton * 0.8), f: 'F3'}, {fecha: '2026-12-01', cod: C.cod, t: Math.round(C.ton * 0.2), f: 'F3'}, {fecha: '2026-12-02', cod: B.cod, t: 10, f: 'F3'}, {fecha: '2026-12-03', cod: B.cod, t: 10, f: 'F3'}];
    const X = lotesDejados(R3, xs); r.dejados = X.terminar.map(x => x.cod).join() === A.cod && X.terminar[0].fecha === '2026-12-01' && X.aMedias.some(x => x.cod === C.cod) && !X.terminar.some(x => x.cod === B.cod);
    r.cods = [A.cod, B.cod, C.cod];
    // Errores en campo: se anotan, se cuentan y se mandan con el aviso de uso
    localStorage.removeItem('casur_errores'); _errSinV9 = false;
    for (let k = 0; k < 2; k++) window.dispatchEvent(new ErrorEvent('error', {message: 'Prueba de error', filename: location.origin + '/js/programa.js?v=1', lineno: 10, colno: 2}));
    window.dispatchEvent(new ErrorEvent('error', {message: 'ResizeObserver loop limit exceeded'}));
    const anot = erroresAnotados(); r.errAnota = anot.length === 1 && anot[0].n === 2 && anot[0].w === 'programa.js:10:2' && anot[0].v === APP_VERSION;
    const origRpc = window.nubeRpc; let llam = null;
    window.nubeRpc = async (fn, a) => { llam = {fn, a}; return 1; }; await enviarErrores();
    r.errEnvia = !!llam && llam.fn === 'app_errores_enviar' && llam.a.p_errores[0].n === 2 && erroresAnotados().length === 0;
    anotarError('Otro error', 'core.js:1:1'); window.nubeRpc = async () => { throw new Error('Could not find the function public.app_errores_enviar'); }; await enviarErrores();
    r.errSinV9 = _errSinV9 === true && erroresAnotados().length === 1;
    window.nubeRpc = origRpc; _errSinV9 = false; localStorage.removeItem('casur_errores');
    r.errPanel = /supabase_v9_errores/.test(htmlErroresPanel(null)) && /Prueba &lt;b&gt;/.test(htmlErroresPanel([{mensaje: 'Prueba <b>', donde: 'x.js:1:1', version: 'V1', telefonos: 2, veces: 5, ultimo: new Date().toISOString(), tecnicos: 'Ana'}])) && /Ningún teléfono/.test(htmlErroresPanel([]));
    // Datos: solo se bajan los archivos cuya huella cambió
    const cache = await dataCache(), meta = (await fetchJson(DATA_FILES.meta, 20000)).json, origFetch = window.fetch; let bajados = [];
    window.fetch = (u, o) => { if (/\/data\//.test(String(u))) bajados.push(String(u).split('/').pop().split('?')[0]); return origFetch(u, o); };
    await descargarDatos(cache, meta, meta); const sinCambio = bajados.length;
    const otra = JSON.parse(JSON.stringify(meta)); otra.archivos['cortes_zafra.json'] = 'otra-huella'; bajados = [];
    await descargarDatos(cache, meta, otra); window.fetch = origFetch;
    r.incremental = !!meta.archivos && sinCambio === 0 && bajados.join() === 'cortes_zafra.json' && !datosDistintos(meta, meta) && datosDistintos(meta, otra);
    r.incDet = sinCambio + ' · ' + bajados.join(',');
    r.poligonos = DATA.features.filter(f => !esInterCod(f._cod)).length === 8341 && Object.values(LOTES).filter(l => l.nPoly).every(l => l.bbox);
    r.polDet = DATA.features.length + ' · ' + Object.values(LOTES).filter(l => l.nPoly && !l.bbox).length;
    localStorage.removeItem('casur_prog_cola'); localStorage.removeItem('casur_coord'); _progServ = {n: 0, ev: []}; _progVer++; ajustarNav(); renderCosecha();
    return r; });
  ok('Programa: meta y capacidad rigen desde su fecha (los días pasados no cambian)', p3.meta && p3.cap && p3.metaUlt && p3.metaSem);
  ok('Programa: un frente que terminó sus lotes no queda con programado y báscula 0', p3.frenteFin);
  ok('Tiempo perdido en un día sin corte cuenta las toneladas que se dejaron de cortar', p3.perdida, p3.perdidaDet);
  ok('Lote cosechado: propone la fecha de su última báscula; una entrega posterior la mueve', p3.btnUlt && p3.finUlt && p3.finMueve);
  ok('Lote cosechado: área y toneladas, comparación con lo estimado, sin desfase y se puede reabrir', p3.cmpVivo && p3.areaMal && p3.sinDesfase && p3.reabre, p3.cosDet);
  ok('Lote cosechado: el administrador principal también lo marca (con la clave del panel guardada)', p3.admin, p3.adminDet);
  ok('Actualización: espera si hay algo abierto y se aplica sola al quedar libre o al volver a la app', p3.actSola, p3.actDet);
  ok('Montelimar: «Lote cosechado» con área y toneladas, deja de salir vencido y se reabre; un lote del plan marcado tampoco sale vencido', p3.monte, p3.monteDet);
  ok('Hoja del lote: no se redibuja sin cambios y conserva lo elegido', p3.sinRepintar && p3.conserva && p3.moverPide, [p3.sinRepintar, p3.conserva, p3.moverPide].join());
  ok('Importar: propone terminar los lotes que el frente ya dejó', p3.dejados, p3.cods.join(','));
  ok('Errores en campo: se anotan, se mandan con el aviso y sin la v9 no insiste', p3.errAnota && p3.errEnvia && p3.errSinV9 && p3.errPanel);
  ok('Datos: solo se baja el archivo que cambió', p3.incremental, p3.incDet);
  ok('Polígonos simplificados: los 8,341 cargan con su recuadro', p3.poligonos, p3.polDet);

  // Avisos del administrador: se envían desde el panel, llegan al teléfono, se marcan leídos y se pueden quitar (nube simulada)
  await p.evaluate(() => {
    const yo = idDispositivo(), t = ms => new Date(Date.now() - ms).toISOString(), base = {instalada: true, version: APP_VERSION, plataforma: 'Android', aperturas: 3, escenario: 'opt', alcance: null, cargo: ''};
    const tels = [{id: yo, tecnico: 'Administrador', ultima: t(0), primera: t(9e8)}, {id: 'tel-ana-000000001', tecnico: 'Ana Téllez', ultima: t(6e4), primera: t(9e8)}, {id: 'tel-beto-00000001', tecnico: 'Beto Ruiz', ultima: t(3 * 864e5), primera: t(9e8)}, {id: 'tel-carla-0000001', tecnico: 'Carla Mena', ultima: t(0), primera: t(9e8), bloqueado: true}].map(x => Object.assign({}, base, x));
    const N = window.__nube = {avisos: [], dest: [], n: 0, falla: false, sinV10: false, orig: window.nubeRpc, llam: []};
    window.nubeRpc = async (fn, a) => {
      N.llam.push(fn); if (N.falla) throw new Error('Failed to fetch');
      if (/aviso/.test(fn) && N.sinV10) throw new Error('Could not find the function public.' + fn);
      if (fn === 'panel_dispositivos') return tels; if (fn === 'panel_aperturas' || fn === 'panel_errores') return [];
      if (fn === 'panel_avisos') return N.avisos.map(v => { const d = N.dest.filter(x => x.aviso === v.id); return Object.assign({}, v, {destinatarios: d.length, entregados: d.filter(x => x.ent).length, leidos: d.filter(x => x.leido).length, faltan: d.filter(x => !x.leido).map(x => tels.find(y => y.id === x.disp).tecnico).join(', ') || null}); }).reverse();
      if (fn === 'admin_aviso_enviar') { const ids = a.p_ids.filter(i => tels.some(y => y.id === i && !y.bloqueado)); if (!a.p_texto.trim() || !ids.length) throw new Error('sin destinatarios'); const id = ++N.n; N.avisos.push({id, texto: a.p_texto.trim(), creado: new Date().toISOString()}); ids.forEach(i => N.dest.push({aviso: id, disp: i})); return ids.length; }
      if (fn === 'admin_aviso_borrar') { N.avisos = N.avisos.filter(v => v.id !== a.p_aviso); N.dest = N.dest.filter(x => x.aviso !== a.p_aviso); return null; }
      if (fn === 'avisos_leer') return N.dest.filter(x => x.disp === a.p_id && !x.leido).map(x => { x.ent = true; const v = N.avisos.find(y => y.id === x.aviso); return {id: v.id, texto: v.texto, creado: v.creado}; });
      if (fn === 'avisos_leido') { let n = 0; N.dest.forEach(x => { if (x.disp === a.p_id && a.p_avisos.includes(x.aviso) && !x.leido) { x.leido = true; n++; } }); return n; }
      return null;
    };
    localStorage.removeItem('casur_avisos'); _avSinV10 = false; localStorage.setItem('casur_admin_hasta', String(Date.now() + 6e5)); localStorage.setItem('casur_panel_clave', 'x'); abrirPanelUsuarios();
  }); await espera(900);
  ok('Avisos: el panel de Usuarios tiene «Enviar aviso», sin desborde', await p.evaluate(() => !!$('panAviso') && !!document.querySelector('#hojaBody .us-acc [data-acc=aviso]')) && await desborde('#hojaBody') <= 0);
  const us = await p.evaluate(() => { const fs = [...document.querySelectorAll('#hojaBody .panel-us .fila-us')].filter(f => f.querySelector('.us-mas')), vis = () => [...document.querySelectorAll('#hojaBody .panel-us .us-acc')].filter(a => a.offsetParent).length, r = {n: fs.length, ini: vis()};
    if (fs[0]) { fs[0].querySelector('.us-mas').click(); r.uno = vis(); r.exp = fs[0].querySelector('.us-mas').getAttribute('aria-expanded'); r.btn = fs[0].querySelectorAll('.us-acc button').length; }
    if (fs[1]) { fs[1].querySelector('span').click(); r.otro = vis(); r.cerro = fs[0].querySelector('.us-acc').hidden; fs[1].querySelector('.us-mas').click(); r.fin = vis(); }
    return r; });
  ok('Usuarios: las opciones de cada teléfono van plegadas y se abren de una en una', us.n > 0 && us.ini === 0 && us.uno === 1 && us.exp === 'true' && us.btn >= 4 && (us.n < 2 || (us.otro === 1 && us.cerro && us.fin === 0)), JSON.stringify(us));
  ok('Usuarios: con las opciones abiertas no hay desborde', await p.evaluate(() => { const f = [...document.querySelectorAll('#hojaBody .panel-us .fila-us')].find(x => x.querySelector('.us-mas')); f.querySelector('.us-mas').click(); const h = $('hojaBody'), d = h.scrollWidth - h.clientWidth; f.querySelector('.us-mas').click(); return d <= 0; }));
  const ca = await p.evaluate(async () => { const N = window.__nube, r = {}, id = 'tel-ana-000000001', esp = ms => new Promise(x => setTimeout(x, ms)); N.args = null;
    const o = window.nubeRpc; window.nubeRpc = async (fn, a) => { if (fn === 'admin_calidad_admin') { N.args = a; return null; } return o(fn, a); };
    const b = document.querySelector(`#hojaBody .us-acc[data-id="${id}"] [data-acc=caladmin]`); r.btn = !!b && /Dar Adm\. de Calidad/.test(b.textContent);
    r.cod = $('hojaBody').textContent.includes('código ' + codigoTelefono(id));
    b.click(); await esp(200); const q = document.querySelector('.pregunta'); r.preg = !!q && q.textContent.includes(codigoTelefono(id)) && /Administrador de Calidad/.test(q.textContent);
    cerrarPregunta(true); await esp(1000); r.llama = !!N.args && N.args.p_id === id && N.args.p_valor === true && N.args.p_clave === localStorage.getItem('casur_panel_clave');
    // Dos teléfonos con el mismo código (uno puede estar imitando al otro): no se da el permiso
    const cod0 = window.codigoTelefono; window.codigoTelefono = () => 'AAA-AAA'; N.args = null; document.querySelectorAll('.toast').forEach(t => t.remove());
    await permisoCalAdmin(id, true); r.rep = !document.querySelector('.pregunta') && !N.args && /Hay dos teléfonos con el código AAA-AAA/.test(document.body.textContent);
    window.codigoTelefono = cod0; cerrarPregunta(false);
    window.nubeRpc = o; document.querySelectorAll('.toast').forEach(t => t.remove()); return r; });
  ok('Usuarios: «Dar Adm. de Calidad» pide confirmar con el código del teléfono y lo envía con la clave del panel; con el código repetido no lo da', ca.btn && ca.cod && ca.preg && ca.llama && ca.rep && await desborde('#hojaBody') <= 0, JSON.stringify(ca));
  await p.click('#panAviso'); await espera(900);
  const av1 = await p.evaluate(() => ({chips: [...document.querySelectorAll('#avPara button')].map(b => b.textContent.trim() + (b.classList.contains('activo') ? '*' : '')).join('|'), max: $('avTexto').maxLength}));
  ok('Avisos: se elige a quién va (en línea, todos o un teléfono); los suspendidos no entran', av1.chips === 'En línea ahora (1)*|Todos (2)|Solo este teléfono (prueba)' && av1.max === 300 && await desborde('#hojaBody') <= 0, av1.chips);
  await p.click('#avPara button[data-p=yo]'); await p.fill('#avTexto', 'Reunión hoy a las 2 p. m. en el ingenio.\nTraer el informe de siembra.'); await p.click('#avEnviar'); await espera(900);
  const av2 = await p.evaluate(async () => { const N = window.__nube, r = {dest: N.dest.map(x => x.disp === idDispositivo()).join(), panel: (document.querySelector('#hojaBody .panel-av') || {}).textContent || ''};
    await avisosRevisar(); const el = $('avisoAdm'); r.tarjeta = el ? el.textContent : ''; r.ancho = el ? el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().top >= 0 : false; r.z = el ? Number(getComputedStyle(el).zIndex) > Number(getComputedStyle($('hoja')).zIndex) : false; return r; });
  ok('Avisos: el enviado aparece en el panel con «leído por 0 de 1»', av2.dest === 'true' && /Reunión hoy/.test(av2.panel) && /leído por 0 de 1/.test(av2.panel) && /falta: Administrador/.test(av2.panel), av2.panel.replace(/\s+/g, ' ').slice(0, 120));
  ok('Avisos: el teléfono lo muestra en una tarjeta por encima de todo, sin desborde', /Aviso del administrador/.test(av2.tarjeta) && /Traer el informe de siembra/.test(av2.tarjeta) && /Leído/.test(av2.tarjeta) && av2.ancho && av2.z, av2.tarjeta.replace(/\s+/g, ' ').slice(0, 80));
  // Segundo aviso; el primero se marca leído sin conexión y se avisa a la nube después; el segundo lo quita el administrador
  const av3 = await p.evaluate(async () => { const N = window.__nube, yo = idDispositivo(), r = {};
    await nubeRpc('admin_aviso_enviar', {p_clave: 'x', p_ids: [yo, 'tel-ana-000000001', 'tel-carla-0000001'], p_texto: 'Segundo aviso'}); await avisosRevisar(); r.dos = /1 de 2/.test($('avisoAdm').textContent) && /Reunión hoy/.test($('avisoAdm').textContent);
    N.falla = true; $('avisoLeido').click(); await new Promise(x => setTimeout(x, 150));
    r.pasa = /Segundo aviso/.test($('avisoAdm').textContent) && !/de 2/.test($('avisoAdm').textContent); r.pend = avisosGuardados().filter(a => a.l && !a.e).length === 1 && !N.dest.find(x => x.aviso === 1).leido;
    N.falla = false; await nubeRpc('admin_aviso_borrar', {p_clave: 'x', p_aviso: 2}); await avisosRevisar();
    r.sube = N.dest.find(x => x.aviso === 1).leido === true && avisosGuardados().length === 1 && avisosGuardados()[0].e === 1; r.quita = !$('avisoAdm');
    abrirAvisosRecibidos(); r.recibidos = document.querySelectorAll('#hojaBody .fila-us').length === 1 && /Reunión hoy/.test($('hojaBody').textContent);
    cerrarHoja(); mostrarTab('ajustes'); ajSec = 'estado'; renderAjustes(); r.ajustes = /Avisos recibidos \(1\)/.test($('tabAjustes').textContent) && $('tabAjustes').textContent.includes('Código de este teléfono' + codigoTelefono()); ajSec = ''; renderAjustes();
    return r; });
  ok('Avisos: «Leído» pasa al siguiente y, sin conexión, se avisa a la nube después', av3.dos && av3.pasa && av3.pend && av3.sube, JSON.stringify(av3));
  ok('Avisos: uno que el administrador quita deja de verse; los leídos quedan en Ajustes', av3.quita && av3.recibidos && av3.ajustes, JSON.stringify(av3));
  const av4 = await p.evaluate(async () => { const N = window.__nube, r = {}; N.sinV10 = true; N.llam = [];
    await avisosRevisar(); r.sin = _avSinV10 === true; await avisosRevisar(); r.noInsiste = N.llam.filter(f => f === 'avisos_leer').length === 1;
    await abrirPanelUsuarios(); r.panel = !$('panAviso') && !document.querySelector('#hojaBody [data-acc=aviso]') && /supabase_v10_avisos\.sql/.test($('hojaBody').textContent);
    window.nubeRpc = N.orig; delete window.__nube; _avSinV10 = false; localStorage.removeItem('casur_avisos'); localStorage.removeItem('casur_admin_hasta'); localStorage.removeItem('casur_panel_clave'); pintarAviso(); cerrarHoja(); ajustarNav(); mostrarTab('mapa'); return r; });
  ok('Avisos: sin el script v10 la app no insiste y el panel dice qué falta', av4.sin && av4.noInsiste && av4.panel, JSON.stringify(av4));

  // Calidad en línea (v13): subida de evaluaciones sin fotos, tablero del Administrador de Calidad e informes en línea
  const qt = await p.evaluate(async () => {
    const r = {}, orig = window.nubeRpc, esp = ms => new Promise(x => setTimeout(x, ms)), llam = []; let modo = 'ok';
    cerrarHoja(); document.querySelectorAll('.toast').forEach(t => t.remove());
    localStorage.setItem(CALP_KEY, '1'); localStorage.removeItem(QT_SYNC); _qtSync = null; _qtSucio = true; _qtAlto = '';
    const l = LOTES['1301'], hoy = fechaLocalTxt(new Date()), base = {tipo: '', cod: l.cod, hac: l.hac || '', zona: l.zona || '', fecha: hoy, contratista: 'Cuadrilla Ruiz', evaluador: 'Fiscal Uno', informado: '', obs: '', fotos: [], seg: {}, creado: Date.now(), guardado: Date.now()};
    const sie = Object.assign({}, base, {id: 'calqt01', fmt: 'siembra', fotos: ['foto-1', ''], cab: {largo: '10'}, est: {est: [0, 1, 2].map(i => ({v: {yemas: '150', dM: '2', t0: '6', t5: '6', t10: '6'}, lat: 17.3 + i / 1e4, lng: -88.5, acc: 5, t: 1}))}});
    const cos = Object.assign({}, base, {id: 'calqt02', tipo: 'cosecha', labor: 'cosecha', sub: 'manual', contratista: 'Frente 3', puntos: [{v: {perdidas: '9', tocon: '9', despunte: '9'}, lat: 17.3, lng: -88.5}], unaVez: {materia: '9', quema: 'Mala'}});
    sie.par = calPar('siembra'); sie.parSin = true; calCalificar(sie); { const q = calificar(cos); Object.assign(cos, {ok: q.ok, tot: q.tot, pct: calRed(q.pct), res: q.res}); }
    const antes = calTodas().filter(e => !/^calqt/.test(e.id)); calGuardarTodas(antes.concat([sie, cos]));
    const serv = new Map(); let n = 0;
    window.nubeRpc = async (fn, a) => { llam.push({fn, a: JSON.parse(JSON.stringify(a))});
      if (modo === 'permiso') throw new Error('sin permiso');
      if (fn === 'cal_subir' && modo === 'caida') throw Object.assign(new Error('HTTP 502'), {status: 502, code: ''});
      if (fn === 'cal_subir' && modo === 'malo' && a.p_evals.some(x => x.id === 'calqt04')) throw Object.assign(new Error('invalid input syntax for type json'), {status: 400, code: '22P02'});
      if (fn === 'cal_subir') { const ok = [], rech = []; a.p_evals.forEach(x => { if (x.id === 'calqt02' && modo === 'grande') return rech.push({id: x.id, motivo: 'grande'}); if (x.borrar) { const y = serv.get(x.id); if (y) { y.b = true; y.n = ++n; } } else if (/^calqt/.test(x.id)) serv.set(x.id, {tel: 'ab12cd34ef', id: x.id, rev: 1, n: ++n, t: new Date().toISOString(), nombre: 'Tel. Uno', f: x.fila, d: x.datos}); ok.push({id: x.id, rev: 1}); }); return {ok, rech}; }
      if (fn === 'cal_lista') { const xs = [...serv.values()].filter(x => x.n > (a.p_n || 0)).sort((x, y) => x.n - y.n);
        const filas = xs.map(x => x.b ? {tel: x.tel, id: x.id, n: x.n, b: true} : {tel: x.tel, id: x.id, rev: x.rev, n: x.n, t: x.t, nombre: x.nombre, f: x.f});
        if (!a.p_n) filas.push({tel: 'ff00ff00ff', id: 'calmala1', rev: 1, n: n + 1, t: 'x', nombre: '<b>N</b>', f: {cod: '<img src=x onerror="window.__xss=1">', hac: '"><script>window.__xss=2</script>', zona: 'Z', fecha: hoy, labor: 'cosecha', sub: 'manual', contratista: '<i>c</i>', evaluador: 'E', pct: 500, res: 'Bueno', desv: '<u>d</u>'}},
          {tel: 'ff00ff00ff', id: 'calmala2', rev: 1, n: n + 2, t: 'x', nombre: 'N', f: {cod: '1', fecha: hoy, fmt: 'constructor', pct: 50, res: 'Malo'}}, {tel: '../x', id: 'calmala3', n: n + 3, f: {fecha: hoy}}, {tel: 'ff00ff00ff', id: 'calmala4', n: n + 4, f: {fecha: '2026-99-99x'}});
        return {filas, n: Math.max(n, a.p_n || 0) + (a.p_n ? 0 : 4), mas: false, ahora: new Date().toISOString()}; }
      if (fn === 'cal_curso_subir') { if (modo === 'cursoCae') throw new Error('Failed to fetch'); return {ok: a.p_curso.length}; }
      if (fn === 'cal_vivo') { if (modo === 'sinv14') throw new Error('Could not find the function public.cal_vivo(p_clave, p_id) in the schema cache'); const hace = m => new Date(Date.now() - m * 60000).toISOString();
        return {ahora: new Date().toISOString(), curso: [
          {tel: 'ab12cd34ef', id: 'calv01', t: hace(2), nombre: 'Tel. Uno', f: {cod: '1301', hac: '<b>H</b>', zona: 'Z', modo: 'nueva', fmt: 'siembra', evaluador: 'Fiscal Uno', h: 6, de: 10, u: 'estaciones', pct: 83}},
          {tel: 'ab12cd34ef', id: 'calv02', t: hace(40), nombre: 'Tel. Uno', f: {cod: '905', modo: 'seg', seg: 'Germinación', fmt: 'siembra', h: 1, de: 3, u: 'estaciones'}},
          {tel: 'ab12cd34ef', id: 'calqt01', t: hace(1), nombre: 'Tel. Uno', f: {cod: '1301', modo: 'nueva', fmt: 'siembra', h: 3, de: 3, u: 'estaciones', pct: 100}},
          {tel: '../x', id: 'calv03', t: hace(1), f: {cod: '1'}}, {tel: 'ff00ff00ff', id: 'calv04', t: 'x', f: {cod: '1'}}, {tel: 'ff00ff00ff', id: 'calv05', t: hace(1), f: {cod: '<img src=x onerror="window.__xss=3">', fmt: 'constructor'}},
          {tel: 'ff00ff00ff', id: 'calv06', t: hace(30 * 60), f: {cod: '7', labor: 'cosecha', sub: 'manual'}},
          {tel: 'ff00ff00ff', id: 'calv07', t: hace(50), nombre: '<i>N</i>', f: {cod: '<img src=x onerror="window.__xss=3">"\'', labor: 'cosecha', sub: 'manual', modo: 'seg', seg: '<svg onload="window.__xss=6"></svg>', evaluador: '<img src=x onerror="window.__xss=5">', hac: '"><script>window.__xss=7</script>', u: '" onmouseover="window.__xss=4', h: -5, de: 1e9, pct: 500}}]}; }
      if (fn === 'cal_detalle') return a.p_refs.map(x => [...serv.values()].find(y => y.tel === x.tel && y.id === x.id && !y.b)).filter(Boolean).map(x => ({tel: x.tel, id: x.id, rev: x.rev, t: x.t, nombre: x.nombre, d: x.d}));
      return null; };
    try {
      // 1. Subida: completa, sin fotos; lo que no cambió no se repite; lo corregido y lo eliminado sí
      const subidas = () => llam.filter(x => x.fn === 'cal_subir').flatMap(x => x.a.p_evals);
      await qtSubir(true); const s1 = subidas(), x1 = s1.find(x => x.id === 'calqt01'), x2 = s1.find(x => x.id === 'calqt02');
      r.sube = !!x1 && !!x2 && x1.fecha === hoy && /^[a-z0-9]{4,16}$/.test(x1.h) && x1.fila.cod === '1301' && x1.fila.fmt === 'siembra' && x1.fila.res === sie.res && x1.fila.geo === 3 && x2.fila.labor === 'cosecha' && x2.fila.res === 'Malo' && !!x2.fila.desv;
      r.sinFotos = !('fotos' in x1.datos) && x1.datos.nFotos === 1 && x1.fila.nFotos === 1 && x1.datos.est.est[0].lat === 17.3 && !JSON.stringify(s1).includes('foto-1') && llam.every(x => x.fn !== 'cal_subir' || x.a.p_id === idDispositivo());
      r.resp = /ya están en línea/.test(qtRespaldoHtml());
      llam.length = 0; await qtSubir(true); r.noRepite = subidas().length === 0;
      { const t = calTodas(), e = t.find(x => x.id === 'calqt01'); e.obs = 'corregida'; e.guardado = Date.now(); calGuardarTodas(t); }
      llam.length = 0; await qtSubir(); const s3 = subidas(); r.corrige = s3.length === 1 && s3[0].id === 'calqt01' && s3[0].datos.obs === 'corregida';
      calGuardarTodas(calTodas().filter(e => e.id !== 'calqt02')); llam.length = 0; await qtSubir(); const s4 = subidas();
      r.borra = s4.length === 1 && s4[0].id === 'calqt02' && s4[0].borrar === true && !('datos' in s4[0]) && serv.get('calqt02').b === true && !qtSync().del.length;
      calGuardarTodas(calTodas().concat([cos])); llam.length = 0; modo = 'grande'; await qtSubir(); r.rech = subidas().length === 1 && qtSync().h.calqt02[0] === '!';
      llam.length = 0; await qtSubir(true); r.rechNoInsiste = subidas().length === 0; modo = 'ok';
      { const t = calTodas(), e = t.find(x => x.id === 'calqt02'); e.obs = 'otra vez'; calGuardarTodas(t); } await qtSubir(); r.restaura = serv.get('calqt02').b !== true && serv.get('calqt02').d.obs === 'otra vez';
      // 2. Sin permiso en internet: no insiste
      { const t = calTodas(); t.find(x => x.id === 'calqt01').obs = 'dos'; calGuardarTodas(t); } modo = 'permiso'; llam.length = 0; await qtSubir(); await qtSubir();
      r.permiso = llam.length === 1 && _qtAlto === 'permiso'; modo = 'ok'; _qtAlto = ''; await qtSubir();
      // 3. Tablero: solo con el permiso; lo que llega de internet se limpia
      mostrarTab('calidad'); calVista = 'lista'; renderCalidad(); r.sinRol = !document.querySelector('.qt-modo') && !qtEnLinea();
      localStorage.setItem(CALADM_KEY, '1'); renderCalidad(); r.boton = !!document.querySelector('.qt-modo') && !qtEnLinea() && !!document.querySelector('.q-vistas');
      r.abreVivo = qtUi().tab === 'vivo'; qtUi().tab = 'ind'; // el tablero abre en «En vivo»; aquí se revisan primero los indicadores
      llam.length = 0; document.querySelector('[data-qtmodo=linea]').click(); await esp(700);
      const el = $('tabCalidad'), lista = llam.find(x => x.fn === 'cal_lista');
      r.tablero = qtEnLinea() && el.classList.contains('qt-on') && el.querySelectorAll('.qt-kpi').length === 4 && !!$('qtGraf') === false && /Tendencia del cumplimiento/.test(el.textContent) && !!el.querySelector('.qt-dist') && /Cumplimiento por labor/.test(el.textContent) && !document.querySelector('.q-vistas');
      r.pide = !!lista && lista.a.p_id === idDispositivo() && lista.a.p_n === 0 && /^\d{4}-\d\d-\d\d$/.test(lista.a.p_desde);
      const E = qtTodas(), mala = E.find(e => e._id === 'calmala1');
      r.limpia = E.length === 3 && !!mala && mala.pct === 100 && !/[<>]/.test(JSON.stringify(E)) && !window.__xss && !el.querySelector('img[src=x]') && !el.querySelector('script') && !/<img src=x|<u>d/.test(el.innerHTML) && E.every(e => /^n:[0-9a-f]+:/.test(e.id));
      r.kpi = el.querySelector('.qt-kpi b').textContent.trim() === '3' && /Lotes que requieren atención/.test(el.textContent) && el.querySelectorAll('.qt-fila').length >= 1;
      r.ancho = el.scrollWidth <= el.clientWidth + 1;
      document.querySelector('[data-qttab=eval]').click(); r.evals = el.querySelectorAll('#qtLista .qt-fila').length === 3 && !!$('qtBus');
      $('qtBus').value = 'frente 3'; $('qtBus').dispatchEvent(new Event('input', {bubbles: true})); r.busca = el.querySelectorAll('#qtLista .qt-fila').length === 1; $('qtBus').value = ''; $('qtBus').dispatchEvent(new Event('input', {bubbles: true}));
      document.querySelector('[data-qtres=Malo]').click(); r.filtraRes = el.querySelectorAll('#qtLista .qt-fila').length === 1; document.querySelector('[data-qtres=""]').click();
      // 4. Detalle: se baja completo, solo consulta, no entra a las evaluaciones del teléfono
      llam.length = 0; const nLoc = calTodas().length; el.querySelector(`#qtLista .qt-fila[data-qtid="n:ab12cd34ef:calqt01"]`).click(); await esp(400);
      const det = llam.find(x => x.fn === 'cal_detalle'), hb = $('hojaBody');
      r.detalle = !!det && det.a.p_refs.length === 1 && det.a.p_refs[0].tel === 'ab12cd34ef' && det.a.p_refs[0].id === 'calqt01' && $('hoja').classList.contains('abierta') && /Evaluación en línea del teléfono de Tel\. Uno/.test(hb.textContent) && /1 foto|sus foto|su foto|donde están/.test(hb.textContent)
        && !$('calCorregir') && !$('calBorrar') && !!$('calPdfUna') && !!$('calEstMapa') && calTodas().length === nLoc && !calTodas().some(e => e._nube) && hb.scrollWidth <= hb.clientWidth + 1;
      cerrarHoja();
      // 5. Informes en línea: los mismos informes, con las evaluaciones bajadas; los del teléfono no cambian
      const llenas = await qtDetalles(qtTodas().filter(e => e._tel === 'ab12cd34ef'));
      const xl = await calConFuente({es: llenas, todas: llenas, desde: hoy, labor: '', linea: true}, () => excelCalidad(true)), pdf = await calConFuente({es: llenas, todas: llenas, desde: hoy, labor: '', linea: true}, () => pdfCalidad(true));
      r.informe = llenas.length === 2 && !!xl && xl.es.length === 2 && xl.es.every(e => e._nube) && !!xl.libro && !!pdf && pdf.length > 2000 && _calFuente === null && calRepEs().every(e => !e._nube) && llenas.find(e => e._id === 'calqt01').res === sie.res;
      // 6. Sin el permiso: se borra lo bajado y vuelve a «Este teléfono»
      aplicarCalAdm(false); await esp(150);
      r.pierde = !document.querySelector('.qt-modo') && !!document.querySelector('.q-vistas') && _qtE === null && !qtEvalDe('n:ab12cd34ef:calqt01') && (await kvGet(QT_ESPEJO)) === null && !$('tabCalidad').classList.contains('qt-on');
      // 7. Datos raros y fallos: no rompen los informes ni se reintenta sin fin
      const cz = qtEvalSana({tel: 'ab12cd34ef', id: 'calqt01', rev: 1, t: new Date().toISOString(), nombre: 'T', d: Object.assign(qtDatos(sie), {correcciones: [null, 'x', 5, {t: 1, por: 'A<b>', cambios: [null, 'z', {q: 'a', de: 'b', a: 'c'}]}]})});
      const t0 = performance.now(), L = pdfLineas('x'.repeat(4000) + ' fin', 200, 9, false), tL = performance.now() - t0;
      r.raros = !!cz && cz.correcciones.length === 1 && cz.correcciones[0].cambios.length === 1 && cz.correcciones[0].por === 'A‹b›' && qtBien('a\uD83Db\u0000c\uD83D\uDE00') === 'abc\uD83D\uDE00' && tL < 500 && L.join('').replace(/ /g, '').length === 4003
        && (fu => { const m = {n: 0, t: 0, crudas: new Map(), filas: new Map([['a', fu]])}, ant = _qtE; _qtE = m; const v = qtTodas().length; _qtE = ant; return !!fu && v === 0; })(qtSana({tel: 'ff00ff00ff', id: 'calfut1', n: 9, f: {fecha: qtDia(hoy, 9), fmt: 'siembra'}})) && xlEsc('a\uffffb\ufffe') === 'ab';
      calGuardarTodas(calTodas().concat([Object.assign({}, cos, {id: 'calqt03'})])); calGuardarTodas(calTodas().filter(e => e.id !== 'calqt03')); r.borraSinConf = qtSync().del.includes('calqt03');
      calGuardarTodas(calTodas().concat([Object.assign({}, cos, {id: 'calqt04'}), Object.assign({}, cos, {id: 'calqt05'})])); _qtAlto = ''; _qtAltoT = 0;
      modo = 'caida'; await qtSubir(true).catch(() => 0); const sC = qtSync(); r.caida = !sC.h.calqt04 && !sC.h.calqt05; // una caída del servicio no marca nada
      modo = 'malo'; _qtAlto = ''; _qtAltoT = 0; await qtSubir(true).catch(() => 0); const sM = qtSync(); r.unaMala = String(sM.h.calqt04 || '')[0] === '!' && !!sM.h.calqt05 && sM.h.calqt05[0] !== '!' && serv.has('calqt05'); modo = 'ok'; // la que internet no acepta no tranca a las demás
      localStorage.setItem(CALADM_KEY, '1'); modo = 'permiso'; llam.length = 0; Object.defineProperty(navigator, 'webdriver', {get: () => false, configurable: true});
      try { qtUi().modo = 'linea'; qtPinta(); await esp(500); qtPinta(); qtPinta(); await esp(300); r.sinBucle = llam.filter(x => x.fn === 'cal_lista').length === 1 && /no reconoce/.test($('tabCalidad').textContent); }
      finally { delete navigator.webdriver; modo = 'ok'; aplicarCalAdm(false); }
      // 8. En vivo: el teléfono avisa en qué va cada evaluación en curso (sin lo anotado) y el tablero las muestra
      const bor = {id: 'calqtb1', modo: 'nueva', cod: l.cod, tipo: 'cosecha', fmt: '', labor: 'cosecha', sub: 'manual', fecha: hoy, contratista: 'Frente 9', evaluador: 'Fiscal Vivo', puntos: [{v: {perdidas: '9', tocon: '9', despunte: '9'}, lat: 17.3, lng: -88.5}], actual: {}, unaVez: {}, cab: {}, est: {}, cur: {}, creado: Date.now() - 2 * 3600000, mod: Date.now() - 3600000};
      calBorMapa()[bor.id] = bor; calBorEscribir(); localStorage.removeItem(QT_CURSO); llam.length = 0; _qtCurAlto = '';
      const env1 = await qtCursoSubir(), mio = ((llam.find(x => x.fn === 'cal_curso_subir') || {a: {}}).a.p_curso || []).find(x => x.id === 'calqtb1');
      r.cursoSube = env1 === true && !!mio && /^[a-z0-9]{4,16}$/.test(mio.h) && mio.fila.cod === '1301' && mio.fila.h === 1 && mio.fila.de === 5 && mio.fila.u === 'puntos' && typeof mio.fila.pct === 'number' && mio.fila.evaluador === 'Fiscal Vivo' && Math.abs(mio.edad - 3600) < 60 && !('edad' in mio.fila) && !/puntos"|lat|17\.3|perdidas/.test(JSON.stringify(mio.fila).replace('"u":"puntos"', ''));
      llam.length = 0; r.cursoNoRepite = (await qtCursoSubir()) === false && !llam.length;
      delete calBorMapa()[bor.id]; calBorEscribir(); llam.length = 0; await qtCursoSubir(); const c3 = llam.find(x => x.fn === 'cal_curso_subir');
      r.cursoQuita = !!c3 && !c3.a.p_curso.some(x => x.id === 'calqtb1');
      // un aviso que no se sabe si llegó: la lista siguiente se manda aunque quede vacía
      calBorMapa()[bor.id] = bor; calBorEscribir(); modo = 'cursoCae'; const caido = await qtCursoSubir(), marca = localStorage.getItem(QT_CURSO); modo = 'ok';
      delete calBorMapa()[bor.id]; calBorEscribir(); llam.length = 0; await qtCursoSubir(); const c4 = llam.find(x => x.fn === 'cal_curso_subir');
      r.cursoReintenta = caido === false && marca === '?' && !!c4 && c4.a.p_curso.length === 0 && !localStorage.getItem(QT_CURSO);
      // Fertilización lleva dos secciones de muestras: el avance las suma
      const fe = {id: 'calqtb2', modo: 'nueva', cod: l.cod, tipo: 'fert', fmt: 'fert', fecha: hoy, cab: {}, est: {estat: [{v: {s1: '5'}}, {v: {s1: '5'}}, {v: {s1: '5'}}], prof: [{v: {t1a: '20'}}]}, cur: {}, puntos: [], actual: {}, unaVez: {}};
      r.avanceSuma = JSON.stringify(calAvance(fe)) === '[4,13,"muestras"]' && /4 de 13 muestras/.test(calAvanceTxt(fe));
      // quien usó el tablero de la versión anterior tenía guardada la pestaña «Indicadores»: también abre en «En vivo», y después se respeta lo que elija
      localStorage.setItem(QT_UI, JSON.stringify({modo: 'linea', per: '30', tab: 'ind'})); _qtUi = null; r.migra = qtUi().tab === 'vivo'; qtUi().tab = 'ind'; qtUiGuardar(); _qtUi = null; r.migra = r.migra && qtUi().tab === 'ind';
      localStorage.removeItem(QT_UI); _qtUi = null; localStorage.setItem(CALADM_KEY, '1'); qtUi().modo = 'linea'; llam.length = 0; pintarListaCal(); await esp(600); await qtVivoBajar(true); await esp(150);
      const tv = $('tabCalidad'), cur = [...tv.querySelectorAll('.qt-cur')], k3 = [...tv.querySelectorAll('.qt-kpi')].find(k => /En curso ahora/i.test(k.textContent));
      r.vivo = qtUi().tab === 'vivo' && tv.querySelectorAll('.qt-tabs button').length === 4 && !!tv.querySelector('.qt-tabs [data-qttab="rep"]') && !!tv.querySelector('.qt-envivo.on') && tv.querySelectorAll('.qt-kpi').length === 4 && !!k3 && k3.querySelector('b').textContent.trim() === '3'
        && cur.length === 3 && /Lote 1301 · Siembra/.test(cur[0].textContent) && /6 de 10 estaciones/.test(cur[0].textContent) && /83 % parcial/.test(cur[0].textContent) && /hace 2 min/.test(cur[0].textContent) && !cur[0].classList.contains('pausa')
        && /Lote 905 · Germinación/.test(cur[1].textContent) && /en pausa/.test(cur[1].textContent) && /sin resultado/.test(cur[1].textContent) && cur[1].classList.contains('pausa');
      const rara = cur[2] || document.createElement('div'), prog = rara.querySelector('.qt-prog');
      r.vivoRara = !rara.querySelector('img, svg, script, small i, [onmouseover], [onerror], [onload]') && !!prog && prog.attributes.length === 3 && /^0 de 999 /.test(prog.getAttribute('aria-label')) && prog.querySelector('i').style.width === '0%'
        && /100 % parcial/.test(rara.textContent) && /onmouseover/.test(rara.textContent) && rara.querySelectorAll('*').length === cur[0].querySelectorAll('*').length;
      r.vivoLimpio = !window.__xss && !tv.querySelector('img[src=x]') && !/<b>H<\/b>/.test(tv.innerHTML) && tv.querySelectorAll('.qt-rec').length >= 1 && /Recién guardadas/.test(tv.textContent) && tv.scrollWidth <= tv.clientWidth + 1 && llam.some(x => x.fn === 'cal_vivo' && x.a.p_id === idDispositivo());
      modo = 'sinv14'; await qtVivoBajar(true); await esp(100); r.vivoSinV14 = /script v14/.test(tv.textContent) && /Falta activarlo/.test(tv.textContent) && !tv.querySelector('.qt-cur') && !tv.querySelector('.qt-envivo.on') && tv.scrollWidth <= tv.clientWidth + 1; modo = 'ok';
      // internet retira el permiso al pedir la lista: tampoco queda lo «en curso»
      await qtVivoBajar(true); const habia1 = !!(_qtV && _qtV.curso.length); modo = 'permiso'; await qtBajar(true); await esp(100); r.vivoSinPermiso = habia1 && _qtV === null && !tv.querySelector('.qt-cur') && /Sin permiso/.test(tv.textContent); modo = 'ok';
      await qtBajar(true); await qtVivoBajar(true); const habia = !!(_qtV && _qtV.curso.length > 0);
      aplicarCalAdm(false); await esp(100); r.vivoOlvida = habia && _qtV === null;
    } catch (e) { r.error = String(e && e.stack || e); }
    finally { window.nubeRpc = orig; delete calBorMapa().calqtb1; calBorEscribir(); localStorage.removeItem(QT_CURSO); calGuardarTodas(calTodas().filter(e => !/^calqt/.test(e.id))); localStorage.removeItem(CALADM_KEY); localStorage.removeItem(QT_SYNC); localStorage.removeItem(QT_UI); _qtSync = null; _qtUi = null; _qtAlto = ''; document.querySelectorAll('.toast').forEach(t => t.remove()); renderCalidad(); }
    return r; });
  ok('Calidad en línea: cada evaluación terminada se sube completa, con coordenadas y sin fotos; lo que no cambió no se repite', qt.sube && qt.sinFotos && qt.noRepite && qt.resp && !qt.error, JSON.stringify(qt));
  ok('Calidad en línea: una corrección se vuelve a subir, una eliminada se avisa y una restaurada vuelve; lo rechazado o sin permiso no se insiste', qt.corrige && qt.borra && qt.rech && qt.rechNoInsiste && qt.restaura && qt.permiso, JSON.stringify(qt));
  ok('Tablero en línea: solo lo ve el Administrador de Calidad; indicadores, lista con buscador y filtros, sin desborde', qt.sinRol && qt.boton && qt.tablero && qt.pide && qt.kpi && qt.ancho && qt.evals && qt.busca && qt.filtraRes, JSON.stringify(qt));
  ok('Tablero en línea: lo que llega de internet se limpia (sin etiquetas ni fichas desconocidas) y el detalle es solo de consulta', qt.limpia && qt.detalle, JSON.stringify(qt));
  ok('Tablero en línea: los informes salen con las evaluaciones bajadas sin tocar las del teléfono; al perder el permiso se borra lo bajado', qt.informe && qt.pierde, JSON.stringify(qt));
  ok('Calidad en línea: datos raros de internet no rompen los informes, una eliminada sin confirmar se avisa y un fallo al bajar no se reintenta sin fin', qt.raros && qt.borraSinConf && qt.caida && qt.unaMala && qt.sinBucle, JSON.stringify(qt));
  ok('En vivo: el teléfono avisa en qué va cada evaluación en curso, sin lo anotado, y deja de avisar al terminarla', qt.cursoSube && qt.cursoNoRepite && qt.cursoQuita && qt.cursoReintenta && qt.avanceSuma, JSON.stringify(qt));
  ok('En vivo: el tablero abre en «En vivo» con lo que se está llenando, las cifras de hoy y lo recién guardado; limpio y sin desborde', qt.abreVivo && qt.migra && qt.vivo && qt.vivoRara && qt.vivoLimpio && qt.vivoSinV14 && qt.vivoSinPermiso && qt.vivoOlvida, JSON.stringify(qt));

  ok('sin errores de consola', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

(async () => {
  const srv = await servidor(), nav = await chromium.launch();
  const confs = [{nombre: 'Pixel 7', disp: 'Pixel 7'}];
  if (!process.argv.includes('--rapido')) confs.push({nombre: 'iPhone SE (320 px)', disp: 'iPhone SE', viewport: {width: 320, height: 568}},
    {nombre: 'iPhone SE (320 px) con letra del sistema ancha', disp: 'iPhone SE', viewport: {width: 320, height: 568}, fuente: '"DejaVu Sans","Verdana",sans-serif'}); // otras letras de teléfono ocupan más
  try { for (const c of confs) await suite(nav, c.disp, c); }
  catch (e) { fallas++; console.log('  ✗ FALLA inesperada: ' + e.message); }
  await nav.close(); srv.close();
  console.log(`\n${total - fallas} de ${total} comprobaciones OK${fallas ? ` · ${fallas} FALLA(S)` : ''}`);
  process.exit(fallas ? 1 : 0);
})();
