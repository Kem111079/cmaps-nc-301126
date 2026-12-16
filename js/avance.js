/* ── Programa de cosecha (fase 3): avance por semana y de zafra, curva de avance, transporte e importar la báscula de Excel o CSV ──
   Todo sale de los mismos registros del programa (báscula, tiempos perdidos, ajustes del coordinador): no hay datos nuevos en la nube. */
let avModo = 'semana', avSem = '', _avCurva = null, _avImp = null;
const MES_AV = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/* Toneladas programadas de un frente en un día: lo que ya pasó con la meta del día del frente; lo que viene con el programa ajustado. */
const progDelDia = (R, f, d) => d <= R.hoy ? progProgDia(R, f, d) : sumaT(progDia(R, d)[f] || []);
const semZafra = L0 => COSECHA && COSECHA.inicio ? Math.floor(difDias(L0, lunesDe(COSECHA.inicio)) / 7) + 1 : 0;
const rangoSem = L0 => { const a = parseISO(L0), b = parseISO(masDias(L0, 6)); return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MES_AV[b.getMonth()]}` : `${a.getDate()} ${MES_AV[a.getMonth()]} – ${b.getDate()} ${MES_AV[b.getMonth()]}`; };
const fxAv = s => parseISO(s) || '';
/* Plan original repartido por día: las toneladas de cada lote, parejas en los 7 días de su semana del plan. */
function planDiario(R) {
  if (R._plan) return R._plan;
  const m = {}; Object.values(R.lotes).forEach(L => { if (!L.semIni) return; const t = (Number(L.p.ton) || 0) / 7; for (let i = 0; i < 7; i++) { const d = masDias(L.semIni, i); m[d] = (m[d] || 0) + t; } });
  return (R._plan = m);
}
/* Índices por frente y semana, armados una vez por cálculo (la vista Zafra pide todas las semanas). */
function indiceLotes(R) {
  if (R._ixL) return R._ixL;
  const ix = {plan: {}, term: {}, termTodos: []};
  Object.values(R.lotes).forEach(L => {
    if (L.semIni) { const k = L.p.frente + '|' + L.semIni; ix.plan[k] = (ix.plan[k] || 0) + (Number(L.p.ton) || 0); }
    if (L.fin) { (ix.term[L.f] || (ix.term[L.f] = [])).push(L); ix.termTodos.push(L); }
  });
  ix.termTodos.sort((a, b) => a.fin.localeCompare(b.fin));
  return (R._ixL = ix);
}
const finPlan = R => Object.values(R.lotes).reduce((m, L) => L.semFin > m ? L.semFin : m, '');
const finProyectado = R => Object.values(R.fin).filter(Boolean).sort().pop() || '';
function rangoSemanas(R) {
  const a = lunesDe(R.min), z = [R.ultimo, finPlan(R), R.hoy < R.ultimo ? R.hoy : ''].filter(Boolean).sort().pop();
  return {a, z: lunesDe(z || R.min)};
}

/* ── Datos de una semana (lunes a domingo) ── */
function datosSemana(R, L0) {
  const E = R.E, fs = progFrentes(), hoy = R.hoy, ini = COSECHA.inicio || R.min, plan = planDiario(R), fin6 = masDias(L0, 6);
  const dias = Array.from({length: 7}, (_, i) => {
    const d = masDias(L0, i), rd = Object.values(R.realDia[d] || {}).flat(), pars = paradasDia(R, d);
    return {d, real: sumaT(rd), prog: fs.reduce((s, f) => s + progDelDia(R, f, d), 0), meta: d >= ini ? metaEn(E, d) : 0, plan: plan[d] || 0, h: pars.reduce((s, p) => s + perdidaDe(R, p).hf, 0), v: viajesDe(rd), tv: tConViajes(rd)};
  });
  const frentes = fs.map(f => {
    let prog = 0, progAF = 0, real = 0, h = 0, v = 0, tv = 0;
    dias.forEach(x => { const p = progDelDia(R, f, x.d), rd = realDe(R, x.d, f); prog += p; if (x.d <= hoy) progAF += p; real += sumaT(rd); v += viajesDe(rd); tv += tConViajes(rd);
      paradasDia(R, x.d).forEach(pa => { if (frenteParado(R, pa, f)) h += Number(pa.horas) || 0; }); });
    const ix = indiceLotes(R), plan = (ix.plan[f + '|' + L0] || 0), term = (ix.term[f] || []).filter(L => L.fin >= L0 && L.fin <= fin6).length;
    return {f, prog, progAF, real, h, v, tv, plan, term, pct: progAF ? real / progAF * 100 : null};
  }).filter(x => x.prog || x.real || x.h || x.plan);
  const causas = {}; dias.forEach(x => paradasDia(R, x.d).forEach(p => { const q = perdidaDe(R, p), k = p.causa || 'Sin causa', c = causas[k] || (causas[k] = {h: 0, t: 0}); c.h += q.hf; c.t += q.t; }));
  const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0), af = dias.filter(x => x.d <= hoy);
  const term = indiceLotes(R).termTodos.filter(L => L.fin >= L0 && L.fin <= fin6);
  return {L0, fin: fin6, n: semZafra(L0), dias, frentes, causas, term, real: sum(dias, 'real'), prog: sum(dias, 'prog'), meta: sum(dias, 'meta'), plan: sum(dias, 'plan'),
    progAF: sum(af, 'prog'), metaAF: sum(af, 'meta'), hP: sum(dias, 'h'), tP: Object.values(causas).reduce((s, c) => s + c.t, 0), v: sum(dias, 'v'), tv: sum(dias, 'tv'),
    futura: hoy < L0, enCurso: hoy >= L0 && hoy <= fin6};
}
/* Filas de la hoja «Semanas» del Excel. */
function filasSemanas(R) {
  const {a, z} = rangoSemanas(R), filas = [];
  for (let L0 = a; L0 <= z; L0 = masDias(L0, 7)) {
    const W = datosSemana(R, L0); if (!W.plan && !W.prog && !W.real) continue;
    filas.push([W.n || '', fxAv(L0), fxAv(W.fin), W.plan, W.prog, W.meta, W.futura ? '' : W.real, W.futura || !W.progAF ? '' : W.real / W.progAF * 100, W.futura || !W.metaAF ? '' : W.real / W.metaAF * 100, W.hP || '', W.v || '', W.term.length || '']);
  }
  return filas;
}

/* ── Gráficas (SVG, colores de la app en claro y oscuro) ── */
const barraSup = (x, y, w, h, r = 3) => { if (h <= 0) return ''; r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const kT = t => t >= 1e5 ? nf0.format(t / 1000) + ' k' : t >= 1e4 ? nf.format(t / 1000) + ' k' : nfT.format(t);
function graficaSemana(W) {
  const w = 340, h = 176, x0 = 6, x1 = 334, y0 = 18, y1 = 142, gw = (x1 - x0) / 7, mx = Math.max(1, ...W.dias.map(x => Math.max(x.real, x.prog, x.meta))) * 1.16, Y = t => y1 - t / mx * (y1 - y0);
  let s = '';
  [0.5, 1].forEach(f => { const yy = Y(mx / 1.16 * f); s += `<line class="g-grid" x1="${x0}" x2="${x1}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>`; });
  W.dias.forEach((x, i) => {
    const gx = x0 + i * gw, cx = gx + gw / 2, bw = 15, real = x.d <= R_hoy(), dd = parseISO(x.d);
    s += `<path class="g-ref" d="${barraSup(cx - bw - 1, Y(x.prog), bw, y1 - Y(x.prog))}"/>`;
    if (real) s += `<path class="g-s1" d="${barraSup(cx + 1, Y(x.real), bw, y1 - Y(x.real))}"/>`;
    const top = Math.min(Y(x.prog), real ? Y(x.real) : y1), val = real ? x.real : x.prog;
    if (val > 0) s += `<text class="g-val" x="${cx.toFixed(1)}" y="${(top - 4).toFixed(1)}" text-anchor="middle">${kT(val)}</text>`;
    s += `<text class="g-eje${x.d === R_hoy() ? ' hoy' : ''}" x="${cx.toFixed(1)}" y="${h - 18}" text-anchor="middle">${'DLMMJVS'[dd.getDay()]}</text><text class="g-eje" x="${cx.toFixed(1)}" y="${h - 4}" text-anchor="middle">${dd.getDate()}</text>`;
    s += `<rect class="g-hit" x="${gx.toFixed(1)}" y="0" width="${gw.toFixed(1)}" height="${h}" data-tip="${esc(`${diaTxt(x.d)} · ${real ? `báscula ${nfT.format(x.real)} t · ` : ''}programado ${nfT.format(x.prog)} t · meta ${nfT.format(x.meta)} t${x.h ? ` · ${nf.format(x.h)} h perdidas` : ''}`)}"/>`;
  });
  const meta = W.dias.find(x => x.meta) ? W.dias[W.dias.length - 1].meta || W.dias.find(x => x.meta).meta : 0;
  if (meta) s += `<line class="g-s3" x1="${x0}" x2="${x1}" y1="${Y(meta).toFixed(1)}" y2="${Y(meta).toFixed(1)}"/>`;
  s += `<line class="g-base" x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}"/>`;
  return `<figure class="av-graf"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Molienda por día de la semana: báscula, programado y meta">${s}</svg>
    <figcaption class="g-ley"><span><i class="s1"></i>Báscula</span><span><i class="ref"></i>Programado</span>${meta ? `<span><i class="s3 linea"></i>Meta ${nfT.format(meta)} t</span>` : ''}</figcaption><p class="g-tip" aria-live="polite">Toque un día para ver sus cifras.</p></figure>`;
}
const R_hoy = () => (_progMemo && _progMemo.hoy) || isoHoy();
/* Curva de avance de la zafra: toneladas acumuladas del plan original, la meta, la báscula y la proyección del programa ajustado. */
function datosCurva(R) {
  const plan = planDiario(R), E = R.E, ini = R.min, hoy = R.hoy, finZ = [R.ultimo, finPlan(R)].filter(Boolean).sort().pop() || ini, z = COSECHA.inicio || ini;
  const dias = []; for (let d = ini; d <= finZ && dias.length < 400; d = masDias(d, 1)) dias.push(d);
  let pAc = Object.entries(plan).reduce((s, [d, t]) => s + (d < ini ? t : 0), 0), rAc = 0, mAc = 0, prAc = null;
  const S = {plan: [], meta: [], real: [], proy: []};
  const metas = new Set();
  dias.forEach(d => {
    pAc += plan[d] || 0; if (d >= z) { const mt = metaEn(E, d); mAc += mt; metas.add(mt); } rAc += d <= hoy ? sumaT(Object.values(R.realDia[d] || {}).flat()) : 0;
    S.plan.push(pAc); S.meta.push(d >= z ? mAc : null); S.real.push(d <= hoy && d >= z ? rAc : d <= hoy && rAc ? rAc : null);
    if (d >= R.desde) { if (prAc === null) prAc = rAc; prAc += sumaT(Object.values(R.dias[d] || {}).flat()); S.proy.push(prAc); }
    else S.proy.push(d === masDias(R.desde, -1) && rAc ? rAc : null);
  });
  return {dias, S, hoy, ini, z, planTot: pAc, metaVar: metas.size > 1};
}
function graficaCurva(R) {
  const C = datosCurva(R), n = C.dias.length; if (n < 2) return '';
  const w = 340, h = 214, x0 = 36, x1 = 280, y0 = 12, y1 = 178;
  const vals = Object.values(C.S).flat().filter(v => v != null), mx = Math.max(1, ...vals) * 1.04;
  const X = i => x0 + i / (n - 1) * (x1 - x0), Y = t => y1 - t / mx * (y1 - y0);
  const linea = (arr, cls) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; }); return d ? `<path class="${cls}" d="${d}"/>` : ''; };
  let s = '';
  const paso = mx > 4e5 ? 1e5 : mx > 2e5 ? 5e4 : mx > 8e4 ? 2e4 : mx > 4e4 ? 1e4 : 5e3;
  for (let t = paso; t < mx; t += paso) s += `<line class="g-grid" x1="${x0}" x2="${x1}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/><text class="g-eje" x="${x0 - 4}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end">${nf0.format(t / 1000)} k</text>`;
  C.dias.forEach((d, i) => { if (d.slice(8) === '01' || i === 0) s += `<text class="g-eje" x="${X(i).toFixed(1)}" y="${h - 22}" text-anchor="${i === 0 ? 'start' : 'middle'}">${MES_AV[Number(d.slice(5, 7)) - 1]}</text><line class="g-tick" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${y1}" y2="${y1 + 4}"/>`; });
  const ih = C.dias.indexOf(C.hoy);
  if (ih >= 0) s += `<line class="g-hoy" x1="${X(ih).toFixed(1)}" x2="${X(ih).toFixed(1)}" y1="${y0}" y2="${y1}"/><text class="g-eje hoy" x="${X(ih).toFixed(1)}" y="${h - 8}" text-anchor="middle">hoy</text>`;
  s += `<line class="g-base" x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}"/>`;
  s += linea(C.S.plan, 'g-l ref') + linea(C.S.meta, 'g-l s3') + linea(C.S.proy, 'g-l s2') + linea(C.S.real, 'g-l s1 grueso');
  // Nombre al final de cada línea (sin encimarse)
  const fin = [['Plan', 'plan'], ['Meta', 'meta'], ['Proy.', 'proy'], ['Real', 'real']].map(([t, k]) => { const a = C.S[k]; let i = a.length - 1; while (i >= 0 && a[i] == null) i--; return i < 0 ? null : {t, x: X(i), y: Y(a[i]), v: a[i]}; }).filter(Boolean).sort((a, b) => a.y - b.y);
  for (let i = 1; i < fin.length; i++) if (fin[i].y - fin[i - 1].y < 12) fin[i].y = fin[i - 1].y + 12;
  fin.forEach(e => { s += `<text class="g-val" x="${(e.x + 4).toFixed(1)}" y="${(e.y + 3.5).toFixed(1)}">${e.t} ${kT(e.v)}</text>`; });
  s += `<line class="g-cruz" x1="0" x2="0" y1="${y0}" y2="${y1}" hidden/><rect class="g-hit area" x="${x0}" y="0" width="${x1 - x0}" height="${y1}"/>`;
  _avCurva = {C, x0, x1, n};
  return `<figure class="av-graf curva"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Curva de avance de la zafra en toneladas acumuladas">${s}</svg>
    <figcaption class="g-ley"><span><i class="s1"></i>Real (báscula)</span><span><i class="s2 linea pun"></i>Proyección del programa</span><span><i class="s3 linea"></i>Meta${C.metaVar ? '' : ` ${nfT.format(R.E.meta)} t/día`}</span><span><i class="ref linea pun"></i>Plan original</span></figcaption>
    <p class="g-tip" aria-live="polite">Toque la curva para ver un día.</p></figure>`;
}
function enlazarGraficas(el) {
  el.querySelectorAll('.av-graf').forEach(fg => {
    const tip = fg.querySelector('.g-tip'), svg = fg.querySelector('svg');
    fg.querySelectorAll('.g-hit[data-tip]').forEach(r => { const ver = () => { tip.textContent = r.dataset.tip; fg.querySelectorAll('.g-hit.sel').forEach(x => x.classList.remove('sel')); r.classList.add('sel'); }; r.addEventListener('pointerenter', ver); r.addEventListener('click', ver); });
    const area = fg.querySelector('.g-hit.area'); if (!area || !_avCurva) return;
    const cruz = fg.querySelector('.g-cruz');
    const mover = e => { const A = _avCurva, b = svg.getBoundingClientRect(), vx = (e.clientX - b.left) / b.width * 340, i = Math.max(0, Math.min(A.n - 1, Math.round((vx - A.x0) / (A.x1 - A.x0) * (A.n - 1)))), S = A.C.S, d = A.C.dias[i], xx = A.x0 + i / (A.n - 1) * (A.x1 - A.x0);
      cruz.setAttribute('x1', xx.toFixed(1)); cruz.setAttribute('x2', xx.toFixed(1)); cruz.hidden = false;
      tip.textContent = `${diaTxt(d)}: ${[S.real[i] != null ? `real ${nfT.format(S.real[i])} t` : '', S.proy[i] != null ? `proyección ${nfT.format(S.proy[i])} t` : '', S.meta[i] != null ? `meta ${nfT.format(S.meta[i])} t` : '', `plan ${nfT.format(S.plan[i])} t`].filter(Boolean).join(' · ')}`; };
    area.addEventListener('pointermove', mover); area.addEventListener('pointerdown', mover);
  });
}

/* ── Vista «Avance» de la pestaña Cosecha ── */
function vistaAvance() {
  const R = progCalcular(); if (!R) return '<p class="vacio">Sin plan de cosecha.</p>';
  const {a, z} = rangoSemanas(R); if (!avSem) avSem = lunesDe(R.hoy < (COSECHA.inicio || R.hoy) ? COSECHA.inicio : R.hoy);
  if (avSem < a) avSem = a; if (avSem > z) avSem = z;
  const coord = coordOk();
  return `${progEstadoNube()}
    <div class="segmento av-modo">${[['semana', 'Semana'], ['zafra', 'Zafra completa']].map(([k, t]) => `<button type="button" data-av="${k}" class="${avModo === k ? 'activo' : ''}" aria-pressed="${avModo === k}">${t}</button>`).join('')}</div>
    ${avModo === 'zafra' ? avanceZafra(R) : avanceSemana(R, a, z)}
    ${coord ? `<div class="acciones"><button type="button" class="btn sec" data-pa="importar">${ico('upload')} Importar báscula (Excel o CSV)</button></div>` : ''}
    <button type="button" class="btn sec ancho" data-pa="excel">${ico('download')} Excel del programa y avance</button>
    <p class="pie">Báscula = toneladas registradas por el coordinador. Programado = lo que el programa ajustado pide a cada frente. Plan original = las toneladas de cada lote repartidas en su semana del plan. Horas perdidas por frente: una parada de todos los frentes cuenta en cada frente que cortaba.</p>`;
}
function avanceSemana(R, a, z) {
  const W = datosSemana(R, avSem), pct = (x, y) => y ? nf0.format(x / y * 100) + ' %' : '—';
  const cif = W.futura
    ? `${cifra('Programado', conUnidad(nfT.format(W.prog), ' t'))}${cifra('Plan original', conUnidad(nfT.format(W.plan), ' t'))}${cifra('Meta', conUnidad(nfT.format(W.meta), ' t'))}${cifra('Programado vs meta', pct(W.prog, W.meta), 'c-est')}`
    : `${cifra('Báscula', conUnidad(nfT.format(W.real), ' t'), '', `<small>${W.enCurso ? 'hasta hoy' : 'de la semana'}</small>`)}${cifra('Cumplimiento meta', pct(W.real, W.metaAF), 'c-est', `<small>meta ${nfT.format(W.metaAF)} t</small>`)}${cifra('Programado', pct(W.real, W.progAF), '', `<small>${nfT.format(W.progAF)} t${W.enCurso ? ' a hoy' : ''}</small>`)}${cifra('Plan original', pct(W.real, W.plan), '', `<small>${nfT.format(W.plan)} t</small>`)}`;
  const filas = W.frentes.map(x => `<tr><td>${esc(nomFrente(x.f))}</td><td>${nfT.format(W.futura ? x.prog : x.progAF)}</td><td>${W.futura ? '—' : `<b>${nfT.format(x.real)}</b>`}</td><td>${x.pct === null || W.futura ? '—' : nf0.format(x.pct)}</td><td>${x.h ? nf.format(x.h) : ''}</td><td>${x.term || ''}</td></tr>`).join('');
  const cs = Object.entries(W.causas).sort((p, q) => q[1].h - p[1].h);
  return `<div class="prog-dia av-sem">
      <button type="button" class="btn ter" data-avs="-7" ${avSem > a ? '' : 'disabled'} aria-label="Semana anterior">${ico('chevLeft')}</button>
      <div><b>${W.n > 0 ? 'Semana ' + W.n + ' de zafra' : 'Antes de la zafra'}</b><span>${esc(rangoSem(avSem))}${W.enCurso ? ' · en curso' : W.futura ? ' · por venir' : ''}</span></div>
      <button type="button" class="btn ter" data-avs="7" ${avSem < z ? '' : 'disabled'} aria-label="Semana siguiente">${ico('chevRight')}</button>
    </div>
    <div class="cifras c4">${cif}</div>
    ${graficaSemana(W)}
    <h4>Por frente</h4>
    ${filas ? `<div class="tabla compacta"><table><thead><tr><th>Frente</th><th>Prog.${W.enCurso ? ' a hoy' : ''}</th><th>Báscula</th><th>%</th><th>h perd.</th><th>Lotes term.</th></tr></thead><tbody>${filas}
      <tr class="total"><td>Total</td><td>${nfT.format(W.futura ? W.prog : W.progAF)}</td><td>${W.futura ? '—' : `<b>${nfT.format(W.real)}</b>`}</td><td>${W.futura ? '—' : pct(W.real, W.progAF).replace(' %', '')}</td><td>${W.hP ? nf.format(W.hP) : ''}</td><td>${W.term.length || ''}</td></tr></tbody></table></div>` : '<p class="vacio">Sin frentes con programa esta semana.</p>'}
    ${W.v ? `<p class="pie">${ico('truck')} Transporte: ${nf0.format(W.v)} viajes · ${nfTch.format(W.tv / W.v)} t por viaje en promedio.</p>` : ''}
    ${W.futura ? '' : `<h4>Tiempos perdidos</h4>${cs.length ? `<div class="tabla compacta envuelve"><table><thead><tr><th>Causa</th><th>Horas</th><th>t perdidas</th></tr></thead><tbody>${cs.map(([c, v]) => `<tr><td>${esc(c)}</td><td>${nf.format(v.h)}</td><td>${nfT.format(v.t)}</td></tr>`).join('')}<tr class="total"><td>Total</td><td>${nf.format(W.hP)}</td><td>${nfT.format(W.tP)}</td></tr></tbody></table></div>` : '<p class="vacio">Sin tiempos perdidos registrados.</p>'}`}
    ${W.term.length ? `<h4>Lotes terminados (${W.term.length})</h4><div class="cos-lista">${W.term.map(L => `<button type="button" class="cos-fila" data-cod="${esc(L.cod)}"><span class="cos-sec">${esc(L.f)}</span><span class="cos-nom"><b>${esc(L.cod)}</b> ${esc(L.p.hac || '')}<small>${esc(diaTxt(L.fin))} · ${nfT.format(L.real)} t${L.p.area ? ` · TCH real ${nfTch.format(L.real / L.p.area)} (plan ${nfTch.format(L.p.tch || 0)})` : ''}</small></span>${ico('chevRight')}</button>`).join('')}</div>` : ''}
    ${W.futura ? '' : `<button type="button" class="btn pri ancho" data-pa="imgsem">${ico('share')} Enviar resumen de la semana por WhatsApp</button>`}`;
}
function avanceZafra(R) {
  const C = datosCurva(R), hoy = R.hoy, z = COSECHA.inicio || R.min, xs = Object.values(R.lotes);
  const realAc = Object.values(R.E.bas).reduce((s, b) => s + (b.fecha <= hoy ? b.t : 0), 0), planTot = xs.reduce((s, L) => s + (Number(L.p.ton) || 0), 0);
  const nd = hoy >= z ? difDias(hoy, z) + 1 : 0, metaProm = nd ? Array.from({length: nd}, (_, i) => metaEn(R.E, masDias(z, i))).reduce((s, t) => s + t, 0) / nd : R.E.meta, fp = finProyectado(R), fpl = finPlan(R), dif = fp && fpl ? difDias(fp, fpl) : 0;
  const term = xs.filter(L => L.fin), pct = (x, y) => y ? nf0.format(x / y * 100) + ' %' : '—';
  const cif = `${cifra('Molienda real', conUnidad(nfT.format(realAc), ' t'), '', `<small>${pct(realAc, planTot)} del plan</small>`)}
    ${nd ? cifra('Promedio diario', conUnidad(nfT.format(realAc / nd), ' t'), realAc / nd >= metaProm ? 'c-est' : '', `<small>meta ${nfT.format(metaProm)} t · ${nd} día${nd === 1 ? '' : 's'}</small>`) : cifra('Inicio de zafra', esc(fechaCortaDM(z)), '', `<small>faltan ${difDias(z, hoy)} días</small>`)}
    ${cifra('Fin proyectado', esc(fechaCortaDM(fp)), dif > 0 ? '' : 'c-est', `<small>${!fpl ? '' : dif > 0 ? `${dif} días después del plan (${esc(fechaCortaDM(fpl))})` : dif < 0 ? `${-dif} días antes del plan` : 'igual que el plan'}</small>`)}
    ${cifra('Lotes terminados', nf0.format(term.length), '', `<small>de ${nf0.format(xs.length)}</small>`)}`;
  // Semanas
  const {a, z: zz} = rangoSemanas(R), sems = [];
  for (let L0 = a; L0 <= zz; L0 = masDias(L0, 7)) { const W = datosSemana(R, L0); if (W.plan || W.prog || W.real) sems.push(W); }
  const filasSem = sems.map(W => `<tr class="${W.enCurso ? 'actual' : ''}" data-avir="${W.L0}"><td><b>${W.n > 0 ? W.n : '—'}</b> <small>${esc(rangoSem(W.L0))}</small></td><td>${nfT.format(W.plan)}</td><td>${nfT.format(W.prog)}</td><td>${W.futura ? '—' : `<b>${nfT.format(W.real)}</b>`}</td><td>${W.futura || !W.progAF ? '—' : nf0.format(W.real / W.progAF * 100)}</td></tr>`).join('');
  // Frentes en la zafra
  const fr = progFrentes().map(f => { const bs = Object.values(R.E.bas).filter(b => (b.f || (R.lotes[b.cod] || {}).f) === f), real = bs.reduce((s, b) => s + b.t, 0), v = bs.reduce((s, b) => s + b.v, 0), tv = bs.reduce((s, b) => s + (b.v ? b.t : 0), 0);
    const tl = term.filter(L => L.f === f), cs = tl.map(L => cosCalc(L, L.areaC, L.tonC)).filter(c => c.tU && c.aU), area = cs.reduce((s, c) => s + c.aU, 0), tr = cs.reduce((s, c) => s + c.tU, 0), tpl = cs.reduce((s, c) => s + c.tEstA, 0); // lo cosechado (anotado o báscula) y lo estimado para esa área
    const h = Object.values(R.E.par).filter(p => frenteParado(R, p, f)).reduce((s, p) => s + (Number(p.horas) || 0), 0);
    return {f, real, v, tv, n: tl.length, tch: area ? tr / area : null, tchP: area ? tpl / area : null, h, pend: (R.colas[f] || []).filter(L => !L.fuera).reduce((s, L) => s + L.pend, 0)}; }).filter(x => x.real || x.pend);
  const causas = {}; Object.values(R.E.par).forEach(p => { const q = perdidaDe(R, p), k = p.causa || 'Sin causa', c = causas[k] || (causas[k] = {h: 0, t: 0}); c.h += q.hf; c.t += q.t; });
  const cs = Object.entries(causas).sort((p, q) => q[1].h - p[1].h), hTot = cs.reduce((s, [, v]) => s + v.h, 0);
  return `<div class="cifras c4">${cif}</div>
    <h4>Curva de avance</h4>${graficaCurva(R)}
    ${!realAc ? '<p class="pie">Aún no hay báscula registrada: la línea «Real» aparece al registrarla.</p>' : ''}
    <h4>Por semana</h4>
    <div class="tabla compacta envuelve av-semanas"><table><thead><tr><th>Semana</th><th>Plan</th><th>Prog.</th><th>Báscula</th><th>%</th></tr></thead><tbody>${filasSem}</tbody></table></div>
    <p class="pie">Toque una semana para ver su detalle. % = báscula contra lo programado hasta la fecha.</p>
    <h4>Por frente</h4>
    <div class="tabla compacta"><table><thead><tr><th>Frente</th><th>Báscula</th><th>Falta</th><th>Lotes term.</th><th>TCH real</th></tr></thead><tbody>
      ${fr.map(x => `<tr><td>${esc(nomFrente(x.f))}</td><td><b>${nfT.format(x.real)}</b></td><td>${nfT.format(x.pend)}</td><td>${x.n || ''}</td><td>${x.tch ? `${nfTch.format(x.tch)} <small>(${nfTch.format(x.tchP)})</small>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="pie">TCH real de los lotes cosechados (área y toneladas anotadas por el coordinador o, si no, báscula y área del plan); entre paréntesis, el estimado para esa misma área.</p>
    ${fr.some(x => x.h || x.v) ? `<h4>Horas perdidas y transporte por frente</h4>
    <div class="tabla compacta"><table><thead><tr><th>Frente</th><th>Horas perdidas</th><th>Viajes</th><th>t por viaje</th></tr></thead><tbody>
      ${fr.filter(x => x.h || x.v).map(x => `<tr><td>${esc(nomFrente(x.f))}</td><td>${x.h ? nf.format(x.h) : ''}</td><td>${x.v ? nf0.format(x.v) : ''}</td><td>${x.v ? nfTch.format(x.tv / x.v) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h4>Tiempos perdidos de la zafra</h4>${cs.length ? `<div class="tabla compacta envuelve"><table><thead><tr><th>Causa</th><th>Horas</th><th>% horas</th><th>t perdidas</th></tr></thead><tbody>${cs.map(([c, v]) => `<tr><td>${esc(c)}</td><td>${nf.format(v.h)}</td><td>${nf0.format(v.h / hTot * 100)}</td><td>${nfT.format(v.t)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vacio">Sin tiempos perdidos registrados.</p>'}`;
}
function enlazarAvance(el) {
  el.querySelectorAll('[data-av]').forEach(b => b.addEventListener('click', () => { avModo = b.dataset.av; renderCosecha(); }));
  el.querySelectorAll('[data-avs]').forEach(b => b.addEventListener('click', () => { avSem = masDias(avSem, Number(b.dataset.avs)); renderCosecha(); }));
  el.querySelectorAll('[data-avir]').forEach(r => r.addEventListener('click', () => { avSem = r.dataset.avir; avModo = 'semana'; renderCosecha(); $('tabCosecha').querySelector('.cos-tabs').scrollIntoView({block: 'start'}); }));
  el.querySelectorAll('.cos-fila[data-cod]').forEach(b => b.addEventListener('click', () => progHojaLote(b.dataset.cod)));
  el.querySelectorAll('[data-pa]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.pa;
    if (a === 'sync' || a === 'descartar' || a === 'rech') progNubeAccion(a);
    else if (a === 'importar') progImportar();
    else if (a === 'excel') excelPrograma();
    else if (a === 'imgsem') { const W = datosSemana(progCalcular(), avSem), bl = await imagenSemana(W); if (bl) compartirImagen(bl, `resumen_cosecha_semana_${W.n || W.L0}.jpg`); }
  }));
  enlazarGraficas(el);
}
/* Imagen del resumen semanal para compartir por WhatsApp. */
function imagenSemana(W) {
  const Wd = 1080, fr = W.frentes, cs = Object.entries(W.causas).sort((a, b) => b[1].h - a[1].h).slice(0, 6);
  const H = 1060 + fr.length * 58 + (cs.length ? 100 + cs.length * 50 : 0) + (W.v ? 60 : 0) + 60, c = document.createElement('canvas'); c.width = Wd; c.height = H;
  const x = c.getContext('2d'), az = '#002f5f', gris = '#4b5563', azul = '#257de0', ref = '#c9d1d8', aqua = '#00896d';
  x.fillStyle = '#fff'; x.fillRect(0, 0, Wd, H); x.fillStyle = az; x.fillRect(0, 0, Wd, 150);
  x.fillStyle = '#fff'; x.font = '800 46px Arial'; x.fillText('Resumen semanal de cosecha', 60, 78);
  x.font = '600 28px Arial'; x.fillText(`${W.n > 0 ? 'Semana ' + W.n + ' de zafra · ' : ''}${rangoSem(W.L0)}${W.enCurso ? ' (hasta hoy)' : ''}`, 60, 122);
  let y = 230; x.fillStyle = gris; x.font = '700 26px Arial'; x.fillText('MOLIENDA REAL (BÁSCULA)', 60, y);
  y += 72; x.fillStyle = W.real >= W.metaAF ? '#0a6b31' : '#8a5300'; x.font = '800 76px Arial'; x.fillText(nfT.format(W.real) + ' t', 60, y);
  x.fillStyle = gris; x.font = '600 30px Arial'; x.fillText(`meta ${nfT.format(W.metaAF)} t · ${W.metaAF ? nf0.format(W.real / W.metaAF * 100) : 0} % · programado ${nfT.format(W.progAF)} t · plan ${nfT.format(W.plan)} t`, 60, y + 48);
  // Barras por día
  y += 100; const gy0 = y, gy1 = y + 300, gx0 = 60, gw = (Wd - 120) / 7, mx = Math.max(1, ...W.dias.map(d => Math.max(d.real, d.prog, d.meta))) * 1.12, Y = t => gy1 - t / mx * (gy1 - gy0);
  W.dias.forEach((d, i) => { const cx = gx0 + i * gw + gw / 2, bw = 46, dd = parseISO(d.d);
    x.fillStyle = ref; x.fillRect(cx - bw - 3, Y(d.prog), bw, gy1 - Y(d.prog));
    if (d.d <= R_hoy()) { x.fillStyle = azul; x.fillRect(cx + 3, Y(d.real), bw, gy1 - Y(d.real)); }
    x.fillStyle = '#111'; x.font = '700 24px Arial'; x.textAlign = 'center'; const v = d.d <= R_hoy() ? d.real : d.prog; if (v > 0) x.fillText(kT(v), cx, Math.min(Y(d.prog), d.d <= R_hoy() ? Y(d.real) : gy1) - 10);
    x.fillStyle = gris; x.font = '600 24px Arial'; x.fillText(`${'DLMMJVS'[dd.getDay()]} ${dd.getDate()}`, cx, gy1 + 34); x.textAlign = 'left'; });
  const mt = W.dias.find(d => d.meta); if (mt) { x.strokeStyle = aqua; x.lineWidth = 4; x.setLineDash([]); x.beginPath(); x.moveTo(gx0, Y(mt.meta)); x.lineTo(Wd - 60, Y(mt.meta)); x.stroke(); }
  x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath(); x.moveTo(gx0, gy1); x.lineTo(Wd - 60, gy1); x.stroke();
  y = gy1 + 80; x.font = '600 24px Arial'; [[azul, 'Báscula'], [ref, 'Programado'], [aqua, 'Meta ' + nfT.format(W.dias.find(d => d.meta) ? W.dias.find(d => d.meta).meta : 0) + ' t']].forEach(([col, t], i) => { x.fillStyle = col; x.fillRect(60 + i * 300, y - 20, 28, 22); x.fillStyle = '#111'; x.fillText(t, 100 + i * 300, y); });
  // Tabla por frente
  y += 70; const col = [60, 360, 560, 760, 900];
  x.fillStyle = az; x.fillRect(40, y - 40, Wd - 80, 56); x.fillStyle = '#fff'; x.font = '700 26px Arial'; ['Frente', 'Programado', 'Báscula', '%', 'h perd.'].forEach((t, i) => x.fillText(t, col[i], y - 2));
  y += 58; fr.forEach((f, i) => { if (i % 2) { x.fillStyle = '#f2f6f9'; x.fillRect(40, y - 40, Wd - 80, 58); } x.fillStyle = '#111'; [nomFrente(f.f), nfT.format(f.progAF), nfT.format(f.real), f.pct === null ? '—' : nf0.format(f.pct), f.h ? nf.format(f.h) : ''].forEach((t, j) => { x.font = (j === 2 ? '800 ' : '600 ') + '28px Arial'; x.fillText(t, col[j], y); }); y += 58; });
  x.fillStyle = '#dde8f2'; x.fillRect(40, y - 40, Wd - 80, 58); x.fillStyle = '#111'; x.font = '800 28px Arial'; ['Total', nfT.format(W.progAF), nfT.format(W.real), W.progAF ? nf0.format(W.real / W.progAF * 100) : '—', W.hP ? nf.format(W.hP) : ''].forEach((t, j) => x.fillText(t, col[j], y));
  if (W.v) { y += 70; x.font = '600 28px Arial'; x.fillText(`Transporte: ${nf0.format(W.v)} viajes · ${nfTch.format(W.tv / W.v)} t por viaje`, 60, y); y -= 10; }
  if (cs.length) { y += 90; x.fillStyle = gris; x.font = '700 26px Arial'; x.fillText('TIEMPOS PERDIDOS', 60, y); y += 50; x.font = '600 28px Arial'; x.fillStyle = '#111';
    cs.forEach(([cn, v]) => { x.fillText(cn.length > 40 ? cn.slice(0, 39) + '…' : cn, 60, y); x.fillText(`${nf.format(v.h)} h · ≈ ${nfT.format(v.t)} t`, 700, y); y += 50; }); }
  y += 50; x.fillStyle = '#111'; x.font = '600 28px Arial'; x.fillText(`Lotes terminados en la semana: ${nf0.format(W.term.length)}`, 60, y);
  x.fillStyle = '#64748b'; x.font = '600 22px Arial'; x.fillText('Generado por CASUR Maps · ' + new Date().toLocaleString('es-NI'), 60, H - 40);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

/* ── Importar la báscula de un Excel (.xlsx) o CSV ── */
/* Lector mínimo de .xlsx: el archivo es un zip; se leen el libro, la primera hoja y los textos compartidos. */
function leerZip(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf); let e = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('El archivo no es un Excel .xlsx válido.');
  const n = dv.getUint16(e + 10, true), out = {}, td = new TextDecoder(); let p = dv.getUint32(e + 16, true);
  for (let k = 0; k < n && p + 46 <= u.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const met = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), ln = dv.getUint16(p + 28, true), lx = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nom = td.decode(u.subarray(p + 46, p + 46 + ln)), ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    out[nom] = {met, datos: u.subarray(ini, ini + csz)}; p += 46 + ln + lx + lc;
  }
  return out;
}
async function zipTexto(z, nom) {
  const f = z[nom] || z[Object.keys(z).find(k => k.toLowerCase() === nom.toLowerCase())]; if (!f) return null;
  if (f.met === 0) return new TextDecoder().decode(f.datos);
  if (f.met !== 8) throw new Error('El Excel usa una compresión que la app no reconoce. Guárdelo como CSV.');
  if (typeof DecompressionStream === 'undefined') throw new Error('Este teléfono no puede abrir archivos .xlsx: actualice el navegador o guarde el archivo como CSV.');
  return await new Response(new Blob([f.datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
async function leerXlsx(buf) {
  const z = leerZip(buf), dp = new DOMParser(), xml = t => dp.parseFromString(t, 'application/xml');
  let hoja = 'xl/worksheets/sheet1.xml';
  const wb = await zipTexto(z, 'xl/workbook.xml'), rels = await zipTexto(z, 'xl/_rels/workbook.xml.rels');
  if (wb && rels) { const sh = xml(wb).getElementsByTagName('sheet')[0], id = sh && (sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    const rel = [...xml(rels).getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === id); if (rel) { const t = rel.getAttribute('Target'); hoja = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); } }
  const ssT = await zipTexto(z, 'xl/sharedStrings.xml'), ss = ssT ? [...xml(ssT).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const hT = await zipTexto(z, hoja); if (!hT) throw new Error('No se encontró la hoja en el Excel.');
  const colN = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const filas = [];
  [...xml(hT).getElementsByTagName('row')].forEach((row, ri) => {
    const fi = Number(row.getAttribute('r')) - 1 || ri, f = [];
    [...row.getElementsByTagName('c')].forEach((c, ci) => {
      const r = c.getAttribute('r'), j = r ? colN(r) : ci, t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], vt = v ? v.textContent : '';
      f[j] = t === 's' ? ss[Number(vt)] || '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'str' || t === 'd' ? vt : t === 'b' ? vt === '1' : t === 'e' ? '' : vt === '' ? '' : Number(vt);
    });
    filas[fi] = Array.from(f, x => x === undefined ? '' : x);
  });
  return Array.from(filas, x => x || []);
}
function leerCSV(txt) {
  const l1 = txt.split(/\r?\n/).find(l => l.trim()) || '', cuenta = ch => l1.split('"').filter((_, i) => i % 2 === 0).join('').split(ch).length - 1;
  const sep = [';', ',', '\t'].sort((a, b) => cuenta(b) - cuenta(a))[0];
  const filas = []; let f = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = ''; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  return filas;
}
async function leerTabla(file) {
  const nom = (file.name || '').toLowerCase(), buf = await file.arrayBuffer(), u = new Uint8Array(buf);
  if (u[0] === 0x50 && u[1] === 0x4b) return leerXlsx(buf);
  if (/\.xls$/.test(nom) || (u[0] === 0xd0 && u[1] === 0xcf)) throw new Error('Los archivos .xls (Excel 97-2003) no se pueden leer: ábralo en Excel y guárdelo como .xlsx o CSV.');
  let txt = new TextDecoder('utf-8').decode(buf); if (txt.includes('�')) try { txt = new TextDecoder('windows-1252').decode(buf); } catch (_) {}
  return leerCSV(txt.replace(/^﻿/, ''));
}
/* Valores de celdas: fecha (número de serie de Excel o texto), número y lote del plan.
   El formato de fecha (día/mes o mes/día) y el separador decimal se deciden por columna, no celda por celda:
   así «03/04/2027» no cambia de sentido entre filas y «28.540» no se lee 28 540 en una columna que usa punto decimal. */
function fechaCelda(v, orden = 'dmy') {
  if (v instanceof Date) return isNaN(v) ? '' : fechaLocalTxt(v);
  if (typeof v === 'number') { if (!(v > 20000 && v < 80000)) return ''; const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10); return isoOk(t) ? t : ''; }
  const s = String(v ?? '').trim(); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s), y, mo, d;
  if (m) [y, mo, d] = [m[1], m[2], m[3]].map(Number);
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/.exec(s))) { const [a, b] = [Number(m[1]), Number(m[2])]; y = Number(m[3]); if (y < 100) y += 2000; [d, mo] = orden === 'mdy' ? [b, a] : [a, b]; }
  else if (/^\d{5}(\.\d+)?$/.test(s)) return fechaCelda(Number(s));
  else return '';
  const t = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isoOk(t) ? t : ''; // 31/02 o el año 3027 no pasan
}
/* Orden de las fechas escritas como texto en una columna: dmy, mdy, null si no se puede saber, 'mezcla' si hay de los dos. */
function ordenFechas(vals) {
  let dmy = 0, mdy = 0, txt = 0;
  vals.forEach(v => { if (typeof v !== 'string') return; const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/.exec(v); if (!m) return; txt++; const a = Number(m[1]), b = Number(m[2]); if (a > 12 && b <= 12) dmy++; else if (b > 12 && a <= 12) mdy++; });
  return {txt, orden: dmy && mdy ? 'mezcla' : dmy ? 'dmy' : mdy ? 'mdy' : null};
}
function numCelda(v, dec = '.') {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[\s\u00a0]/g, '').replace(/[^\d.,-]/g, ''); if (!s) return NaN;
  s = s.split(dec === ',' ? '.' : ',').join(''); if (dec === ',') s = s.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}
/* Separador decimal de una columna de números escritos como texto: ',' o '.', null si todos son dudosos (como «28.540»). */
function sepDecimal(vals) {
  let punto = 0, coma = 0, dudosos = 0;
  vals.forEach(v => {
    if (typeof v !== 'string') return; const s = v.replace(/[^\d.,]/g, ''); if (!s) return;
    const p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) { if (p > c) punto++; else coma++; return; }
    const sep = p >= 0 ? '.' : c >= 0 ? ',' : ''; if (!sep) return;
    const partes = s.split(sep);
    if (partes.length > 2) { if (sep === '.') coma++; else punto++; } // 1.234.567 → el punto separa miles
    else if (partes[1].length !== 3 || partes[0] === '' || partes[0] === '0') { if (sep === '.') punto++; else coma++; }
    else dudosos++;
  });
  return {dec: coma > punto ? ',' : punto > coma ? '.' : null, dudosos};
}
function loteCelda(v, R) {
  const s = typeof v === 'number' ? String(v) : String(v ?? '').trim(); if (!s) return '';
  const sinPre = s.replace(/^lote\s*/i, '');
  const pr = [s, s.toUpperCase(), sinPre, sinPre.toUpperCase(), s.replace(/\.0+$/, ''), s.replace(/^0+(?=\d)/, ''), s.replace(/[\s-]/g, '').toUpperCase(), sinPre.replace(/[\s-]/g, '').toUpperCase()];
  return pr.find(c => Object.prototype.hasOwnProperty.call(R.lotes, c)) || '';
}
function frenteCelda(v) { const m = /(\d+(?:[.,]\d+)?)/.exec(String(v ?? '')); if (!m) return ''; const f = 'F' + m[1].replace(',', '.'); return progFrentes().includes(f) ? f : ''; }
const colLetra = i => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const IMP_CAMPOS = [
  ['fecha', 'Fecha', h => /quema|siembra|nacim|ingreso|vence|impres/.test(h) ? 0 : /^(fecha|dia|date)$/.test(h) ? 3 : /fecha|^dia$|date/.test(h) ? 2 : 0],
  ['lote', 'Lote', h => /^lote|lote$|cod.*lote|^codigo$|^cod$|parcela|tablon|suerte/.test(h) ? (/^lote$/.test(h) ? 3 : 2) : 0],
  ['ton', 'Toneladas o peso', h => /bruto|tara/.test(h) ? 0 : /neto/.test(h) ? 4 : /tonelad|^t$|^ton|^tm$|peso|kg|libra|lbs?$|quintal/.test(h) ? 2 : 0],
  ['frente', 'Frente (opcional)', h => /frente/.test(h) ? 2 : 0],
  ['viajes', 'Viajes (opcional)', h => /viaje|camiones|cargas/.test(h) ? 2 : 0]
];
const IMP_UNIDADES = [['t', 'Toneladas', 1], ['kg', 'Kilogramos', 0.001], ['lb', 'Libras', 0.00045359237], ['qq', 'Quintales (100 lb)', 0.045359237]];
function progImportar() {
  if (!coordOk()) return;
  _avImp = null;
  abrirHojaProg('Importar báscula', `<p class="pie">Excel (.xlsx) o CSV con una fila por boleta o por lote y día. Columnas: <b>Fecha</b>, <b>Lote</b> y <b>Toneladas</b> (o peso neto); opcionales <b>Frente</b> y <b>Viajes</b>. Si cada fila es un viaje, la app suma por lote y día y cuenta los viajes. Lo importado reemplaza la báscula de ese lote y día.</p>
    <label class="campo">Archivo<input id="imArch" type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
    <div id="imCuerpo"></div>`, 'importar|');
  $('imArch').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; $('imCuerpo').innerHTML = `<p class="pie">${ico('rotate')} Leyendo ${esc(f.name)}…</p>`;
    try { const filas = await leerTabla(f); importarPreparar(filas.map(r => Array.isArray(r) ? r : [])); }
    catch (err) { $('imCuerpo').innerHTML = `<p class="prog-nube mal">${ico('alert')} ${esc(err.message || 'No se pudo leer el archivo.')}</p>`; }
  });
}
function importarPreparar(filas) {
  // Fila de encabezados: la primera (de las 25 de arriba) que nombra al menos el lote y las toneladas
  let hi = -1, best = 0;
  for (let i = 0; i < Math.min(25, filas.length); i++) { const hs = filas[i].map(normTxt), pts = IMP_CAMPOS.slice(0, 3).filter(([, , fn]) => hs.some(h => fn(h))).length; if (pts > best) { best = pts; hi = i; } if (pts === 3) break; }
  if (hi < 0 || best < 2) { $('imCuerpo').innerHTML = `<p class="prog-nube mal">${ico('alert')} No se encontraron las columnas Fecha, Lote y Toneladas en las primeras filas del archivo.</p>`; return; }
  const hs = filas[hi].map(normTxt), map = {};
  IMP_CAMPOS.forEach(([k, , fn]) => { let j = -1, m = 0; hs.forEach((h, i) => { const p = fn(h); if (p > m && !Object.values(map).includes(i)) { m = p; j = i; } }); map[k] = j; });
  const ht = map.ton >= 0 ? hs[map.ton] : '', unidad = /\bkg|kilo/.test(ht) ? 'kg' : /libra|\blbs?\b/.test(ht) ? 'lb' : /quintal|\bqq\b/.test(ht) ? 'qq' : 't';
  _avImp = {filas, hi, map, unidad, cuenta: null, dec: null, orden: null};
  importarVista();
}
function importarCalcular() {
  const R = progCalcular(), I = _avImp, hoy = isoHoy(), fac = (IMP_UNIDADES.find(u => u[0] === I.unidad) || IMP_UNIDADES[0])[2], m = I.map, ag = Object.create(null), sinLote = Object.create(null);
  const res = {leidas: 0, sinDato: 0, futuras: 0, viejas: 0, excesivas: []}, cuerpo = I.filas.slice(I.hi + 1), col = k => m[k] >= 0 ? cuerpo.map(r => r[m[k]]) : [];
  const sd = sepDecimal(col('ton')), of = ordenFechas(col('fecha'));
  // Sin pistas en la columna: en toneladas el punto es decimal; en kg o libras «28.540» casi siempre es 28 540.
  const fMin = masDias(COSECHA.inicio || hoy, -30), enZafra = o => col('fecha').filter(v => { const f = fechaCelda(v, o); return f && f >= fMin && f <= hoy; }).length;
  // Si ningún día pasa de 12, se elige el formato que deja más fechas dentro de la zafra (01/04 en enero es 4 de enero, no 1 de abril).
  const dec = I.dec || sd.dec || (I.unidad === 'kg' || I.unidad === 'lb' ? ',' : '.'), orden = I.orden || (of.orden === 'mdy' ? 'mdy' : of.orden === null && of.txt && enZafra('mdy') > enZafra('dmy') ? 'mdy' : 'dmy');
  Object.assign(res, {dec, decDudoso: !I.dec && !sd.dec && sd.dudosos > 0, orden, ordenTxt: of.txt > 0, ordenDudoso: !I.orden && of.txt > 0 && !of.orden, mezcla: of.orden === 'mezcla'});
  for (let i = I.hi + 1; i < I.filas.length; i++) {
    const r = I.filas[i]; if (!r.some(x => x !== '' && x != null)) continue; res.leidas++;
    const fe = m.fecha >= 0 ? fechaCelda(r[m.fecha], orden) : '', t = m.ton >= 0 ? numCelda(r[m.ton], dec) * fac : NaN, raw = m.lote >= 0 ? r[m.lote] : '', cod = loteCelda(raw, R);
    if (!fe || !(t > 0) || raw === '' || raw == null) { res.sinDato++; continue; }
    if (fe > hoy) { res.futuras++; continue; }
    if (fe < fMin) { res.viejas++; continue; }
    if (!cod) { const k = String(raw).trim(); sinLote[k] = (sinLote[k] || 0) + 1; continue; }
    const k = fe + '|' + cod, a = ag[k] || (ag[k] = {fecha: fe, cod, t: 0, filas: 0, v: 0, f: ''});
    a.t += t; a.filas++; if (m.viajes >= 0) a.v += Math.max(0, Math.round(numCelda(r[m.viajes], dec) || 0));
    if (m.frente >= 0 && !a.f) a.f = frenteCelda(r[m.frente]);
  }
  Object.keys(ag).forEach(k => { const a = ag[k], L = R.lotes[a.cod]; if (L && L.ton > 0 && a.t > 2 * L.ton) { res.excesivas.push(a); delete ag[k]; } }); // un día con más del doble del lote: casi seguro unidad o separador equivocados
  const xs = Object.values(ag).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.cod.localeCompare(b.cod, 'es', {numeric: true}));
  if (I.cuenta === null) I.cuenta = m.viajes < 0 && xs.some(a => a.filas > 1);
  xs.forEach(a => { if (m.viajes < 0) a.v = I.cuenta ? a.filas : 0; if (!a.f) a.f = R.lotes[a.cod].f; a.t = Math.round(a.t * 100) / 100; a.antes = R.E.bas[a.fecha + '|' + a.cod]; });
  return Object.assign(res, {xs, sinLote, R}, lotesDejados(R, xs));
}
/* Lotes que el frente ya dejó: su última entrega es anterior a por lo menos 2 días en que el mismo frente entregó otros lotes.
   Con la mitad o más de lo estimado se proponen como terminados ese último día; con menos, solo se avisan (pueden ser lotes a medias). */
function lotesDejados(R, xs) {
  const bas = Object.assign(Object.create(null), R.E.bas); xs.forEach(a => { bas[a.fecha + '|' + a.cod] = {fecha: a.fecha, cod: a.cod, t: a.t, f: a.f}; });
  const real = {}, ult = {}, diasF = {};
  Object.values(bas).forEach(b => { const L = R.lotes[b.cod]; if (!L) return; const f = b.f || L.f;
    real[b.cod] = (real[b.cod] || 0) + b.t; if (!ult[b.cod] || b.fecha > ult[b.cod]) ult[b.cod] = b.fecha;
    ((diasF[f] || (diasF[f] = {}))[b.fecha] || (diasF[f][b.fecha] = new Set())).add(b.cod); });
  const terminar = [], aMedias = [], mover = [];
  [...new Set(xs.map(a => a.cod))].forEach(cod => {
    const L = R.lotes[cod]; if (L && L.fin && ult[cod] > L.fin) { mover.push({cod, fecha: ult[cod]}); return; } // entregas después de «terminado»: termina el último día
    if (!L || L.fin || L.fuera) return;
    const d = ult[cod], porF = diasF[L.f] || {}, despues = Object.keys(porF).filter(x => x > d && [...porF[x]].some(c => c !== cod)).length;
    if (despues < 2) return;
    const x = {cod, fecha: d, t: real[cod], ton: L.ton};
    if (L.ton > 0 && real[cod] >= L.ton * 0.5) terminar.push(x); else aMedias.push(x);
  });
  terminar.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.cod.localeCompare(b.cod, 'es', {numeric: true}));
  return {terminar, aMedias, mover};
}
function importarVista() {
  const I = _avImp, X = importarCalcular(), hs = I.filas[I.hi], xs = X.xs;
  const opc = (k, opt) => `<select data-imc="${k}">${opt ? '<option value="-1">— No hay —</option>' : ''}${hs.map((h, i) => `<option value="${i}" ${I.map[k] === i ? 'selected' : ''}>${colLetra(i)} · ${esc(String(h || '(sin título)').slice(0, 30))}</option>`).join('')}</select>`;
  const tot = xs.reduce((s, a) => s + a.t, 0), vi = xs.reduce((s, a) => s + a.v, 0), rep = xs.filter(a => a.antes && Math.abs(a.antes.t - a.t) > 0.01).length, igual = xs.filter(a => a.antes && Math.abs(a.antes.t - a.t) <= 0.01 && (a.antes.v || 0) === a.v).length;
  const sl = Object.entries(X.sinLote), med = xs.length ? xs.map(a => a.t / Math.max(1, a.filas)).sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0;
  $('imCuerpo').innerHTML = `
    <h4>Columnas (fila ${I.hi + 1} del archivo)</h4>
    <div class="im-cols">${IMP_CAMPOS.map(([k, t]) => `<label class="campo">${t}${opc(k, k === 'frente' || k === 'viajes')}</label>`).join('')}
      <label class="campo">Unidad del peso<select id="imUni">${IMP_UNIDADES.map(([k, t]) => `<option value="${k}" ${I.unidad === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Separador decimal<select id="imDec"><option value="." ${X.dec === '.' ? 'selected' : ''}>Punto (28.54)</option><option value="," ${X.dec === ',' ? 'selected' : ''}>Coma (28,54)</option></select></label>
      ${X.ordenTxt ? `<label class="campo">Formato de fecha<select id="imFmt"><option value="dmy" ${X.orden === 'dmy' ? 'selected' : ''}>Día/mes/año</option><option value="mdy" ${X.orden === 'mdy' ? 'selected' : ''}>Mes/día/año</option></select></label>` : ''}</div>
    ${X.mezcla ? `<p class="prog-nube mal">${ico('alert')} La columna de fecha mezcla días/mes y mes/día: las fechas que no cuadran con el formato elegido quedan fuera. Revise el archivo.</p>` : X.ordenDudoso ? `<p class="prog-nube">${ico('alert')} Ningún día pasa de 12: se tomó «${X.orden === 'mdy' ? 'Mes/día/año' : 'Día/mes/año'}» porque así más fechas caen en la zafra. Revise «Formato de fecha» con la tabla de abajo.</p>` : ''}
    ${X.decDudoso ? `<p class="prog-nube">${ico('alert')} Hay pesos como «28.540» que se pueden leer como 28,54 o como 28 540. Revise «Separador decimal» con la tabla de abajo.</p>` : ''}
    ${I.map.viajes < 0 ? `<label class="interruptor"><input type="checkbox" id="imCuenta" ${I.cuenta ? 'checked' : ''}><span>Cada fila es un viaje (contar los viajes)</span></label>` : ''}
    ${I.unidad === 't' && med > 2000 ? `<p class="prog-nube mal">${ico('alert')} Un promedio de ${nfT.format(med)} t por fila parece mucho: ¿el peso viene en kilogramos o libras?</p>` : ''}
    <h4>Resumen</h4>
    <div class="kvs">${kv('Filas leídas', nf0.format(X.leidas))}${kv('Entregas (lote y día)', nf0.format(xs.length) + (xs.length ? ` · del ${fechaCortaDM(xs[0].fecha)} al ${fechaCortaDM(xs.reduce((m, a) => a.fecha > m ? a.fecha : m, ''))}` : ''))}${kv('Toneladas', nfT.format(tot) + ' t' + (vi ? ` · ${nf0.format(vi)} viajes · ${nfTch.format(tot / vi)} t por viaje` : ''))}
      ${rep ? kv('Reemplaza', `${rep} registro${rep === 1 ? '' : 's'} con otras toneladas`) : ''}${igual ? kv('Ya estaban iguales', nf0.format(igual)) : ''}
      ${X.sinDato ? kv('Filas sin fecha, lote o peso', nf0.format(X.sinDato)) : ''}${X.futuras ? kv('Filas con fecha futura (no se importan)', nf0.format(X.futuras)) : ''}${X.viejas ? kv('Filas de antes de la zafra (no se importan)', nf0.format(X.viejas)) : ''}</div>
    ${X.excesivas.length ? `<p class="prog-nube mal">${ico('alert')} ${X.excesivas.length} entrega${X.excesivas.length === 1 ? '' : 's'} de un día pasa${X.excesivas.length === 1 ? '' : 'n'} del doble de lo estimado para todo el lote y no se importa${X.excesivas.length === 1 ? '' : 'n'} (¿unidad o separador equivocados?): ${X.excesivas.slice(0, 6).map(a => `${esc(a.cod)} ${esc(fechaCortaDM(a.fecha))} · ${nfT.format(a.t)} t`).join(', ')}${X.excesivas.length > 6 ? '…' : ''}</p>` : ''}
    ${sl.length ? `<p class="prog-nube mal">${ico('alert')} ${sl.length} lote${sl.length === 1 ? '' : 's'} no está${sl.length === 1 ? '' : 'n'} en el plan de cosecha y no se importa${sl.length === 1 ? '' : 'n'}: ${sl.slice(0, 12).map(([k, n]) => `${esc(k)} (${n})`).join(', ')}${sl.length > 12 ? '…' : ''}</p>` : ''}
    ${X.terminar.length ? `<label class="interruptor"><input type="checkbox" id="imTerm" ${I.terminar !== false ? 'checked' : ''}><span>Marcar terminados ${X.terminar.length} lote${X.terminar.length === 1 ? '' : 's'} que el frente ya dejó (con su última entrega): ${X.terminar.slice(0, 8).map(x => `${esc(x.cod)} ${esc(fechaCortaDM(x.fecha))}`).join(', ')}${X.terminar.length > 8 ? '…' : ''}</span></label>
      <p class="pie">Así lo que les falta para llegar a lo estimado no ocupa el inicio del programa de mañana.</p>` : ''}
    ${X.mover.length ? `<p class="pie">${X.mover.length} lote${X.mover.length === 1 ? '' : 's'} marcado${X.mover.length === 1 ? '' : 's'} terminado${X.mover.length === 1 ? '' : 's'} tiene${X.mover.length === 1 ? '' : 'n'} entregas posteriores: queda${X.mover.length === 1 ? '' : 'n'} terminado${X.mover.length === 1 ? '' : 's'} el día de su última entrega.</p>` : ''}
    ${X.aMedias.length ? `<p class="pie">${ico('alert')} ${X.aMedias.length} lote${X.aMedias.length === 1 ? '' : 's'} que el frente dejó con menos de la mitad de lo estimado no se marca${X.aMedias.length === 1 ? '' : 'n'} terminado${X.aMedias.length === 1 ? '' : 's'}: ${X.aMedias.slice(0, 8).map(x => `${esc(x.cod)} (${nfT.format(x.t)} de ${nfT.format(x.ton)} t)`).join(', ')}${X.aMedias.length > 8 ? '…' : ''}. Revíselos en el programa.</p>` : ''}
    ${xs.length ? `<div class="tabla compacta"><table><thead><tr><th>Fecha</th><th>Lote</th><th>Frente</th><th>t</th><th>Viajes</th></tr></thead><tbody>${xs.slice(0, 8).map(a => `<tr><td>${esc(fechaCortaDM(a.fecha))}</td><td>${esc(a.cod)}</td><td>${esc(String(a.f).replace(/^F/, ''))}</td><td>${nfT.format(a.t)}</td><td>${a.v || ''}</td></tr>`).join('')}${xs.length > 8 ? `<tr><td colspan="5">… y ${xs.length - 8} más</td></tr>` : ''}</tbody></table></div>` : ''}
    <div class="acciones"><button type="button" class="btn pri" id="imOk" ${xs.length - igual > 0 || X.terminar.length ? '' : 'disabled'}>${ico('upload')} Importar ${nf0.format(xs.length - igual)} entrega${xs.length - igual === 1 ? '' : 's'}</button><button type="button" class="btn ter" onclick="cerrarHoja()">Cancelar</button></div>`;
  $('imCuerpo').querySelectorAll('[data-imc]').forEach(s => s.addEventListener('change', () => { const k = s.dataset.imc, v = Number(s.value); Object.keys(I.map).forEach(x => { if (x !== k && I.map[x] === v && v >= 0) I.map[x] = -1; }); I.map[k] = v; if (k === 'viajes') I.cuenta = null; importarVista(); }));
  $('imUni').addEventListener('change', e => { I.unidad = e.target.value; importarVista(); });
  $('imDec').addEventListener('change', e => { I.dec = e.target.value; importarVista(); });
  if ($('imFmt')) $('imFmt').addEventListener('change', e => { I.orden = e.target.value; importarVista(); });
  if ($('imCuenta')) $('imCuenta').addEventListener('change', e => { I.cuenta = e.target.checked; importarVista(); });
  if ($('imTerm')) $('imTerm').addEventListener('change', e => { I.terminar = e.target.checked; });
  $('imOk').addEventListener('click', () => {
    const lista = xs.filter(a => !(a.antes && Math.abs(a.antes.t - a.t) <= 0.01 && (a.antes.v || 0) === a.v)).map(a => ['bascula', Object.assign({fecha: a.fecha, cod: a.cod, t: a.t, f: a.f}, a.v ? {v: a.v} : {})]);
    const nE = lista.length, tE = lista.reduce((s, [, d]) => s + d.t, 0), term = I.terminar !== false ? X.terminar : [];
    term.concat(X.mover).forEach(x => lista.push(['lote', {cod: x.cod, fin: x.fecha}]));
    soltarHojaProg(); cerrarHoja(); _avImp = null;
    if (progCambios(lista)) toast(`Báscula importada: ${nf0.format(nE)} entregas · ${nfT.format(tE)} t${term.length ? ` · ${term.length} lote${term.length === 1 ? '' : 's'} terminado${term.length === 1 ? '' : 's'}` : ''}.`, {tipo: 'bien'});
  });
}
