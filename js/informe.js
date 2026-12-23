/* ── Informe de calidad en Excel ──
   Dos hojas: «Reporte» (ejecutivo, con logo, cifras, semáforos y tablas listas para imprimir) y «Datos base»
   (una fila por dato, para filtrar o armar tablas dinámicas). Sirve para todo el período filtrado o para una sola evaluación. */
const XC = {azul: '002F5F', verde: '0B7F3A', texto: '1F2933', gris: '5B6773', linea: 'D5DDE4', suave: 'F2F6F9', bien: '0A6B31', bienF: 'DFF5E6', medio: '8A5300', medioF: 'FFEFC7', mal: 'A3140F', malF: 'FFE1DE', blanco: 'FFFFFF'};
const XF_PROPIOS = {'0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4};
/* Libro con formato libre. hoja: {nombre, cols: [anchos], filas: [{h: alto, c: [celda]}], congelar: n.º de filas fijas, filtro: [fila, col final, última fila],
   vertical, repetir: n.º de filas que se repiten al imprimir, logo: {w, h} en píxeles (va en A1)}.
   celda: null (columna vacía) o {v, s: estilo, span: columnas que une}. estilo: {b, i, sz, col, bg, fn, bd: lados «lrtb» (mayúscula = grueso), bdc, h, v, wrap, fmt, ind}. */
async function xlsxPro(hojas, logo) {
  const enc = new TextEncoder(), ahora = new Date();
  const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], fmts = [], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'], memo = new Map();
  const pos = (a, x) => { let i = a.indexOf(x); if (i < 0) i = a.push(x) - 1; return i; };
  const lado = (n, st, col) => st ? `<${n} style="${st}"><color rgb="FF${col}"/></${n}>` : `<${n}/>`;
  const est = s => {
    if (!s) return 0; const key = JSON.stringify(s); if (memo.has(key)) return memo.get(key);
    const f = pos(fonts, `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}<sz val="${s.sz || 11}"/><color rgb="FF${s.col || XC.texto}"/><name val="${s.fn || 'Calibri'}"/></font>`);
    const fi = s.bg ? pos(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const bd = s.bd || '', bc = s.bdc || XC.linea, st = x => bd.includes(x.toUpperCase()) ? 'medium' : bd.includes(x) ? 'thin' : '';
    const bo = bd ? pos(borders, `<border>${lado('left', st('l'), bc)}${lado('right', st('r'), bc)}${lado('top', st('t'), bc)}${lado('bottom', st('b'), bc)}<diagonal/></border>`) : 0;
    const nfId = s.fmt ? (XF_PROPIOS[s.fmt] ?? 164 + pos(fmts, s.fmt)) : 0;
    const al = `<alignment horizontal="${{c: 'center', r: 'right'}[s.h] || 'left'}" vertical="${{t: 'top', b: 'bottom'}[s.v] || 'center'}"${s.wrap ? ' wrapText="1"' : ''}${s.ind ? ` indent="${s.ind}"` : ''}/>`;
    const i = xfs.push(`<xf numFmtId="${nfId}" fontId="${f}" fillId="${fi}" borderId="${bo}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`) - 1;
    memo.set(key, i); return i;
  };
  const celda = (ref, v, s, f) => {
    if (f) { // fórmula con su último valor calculado (se ve aunque el programa no recalcule)
      const vv = v instanceof Date ? xlSerial(v) : typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' ? xlEsc(v) : '';
      return `<c r="${ref}" s="${s}"${typeof v === 'string' && v !== '' ? ' t="str"' : ''}><f>${xlEsc(f)}</f>${vv !== '' ? `<v>${vv}</v>` : ''}</c>`;
    }
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${s}"/>`;
    if (v instanceof Date) return isNaN(v) ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}"><v>${xlSerial(v)}</v></c>`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xlEsc(v)}</t></is></c>`;
  };
  const nombreHoja = n => String(n).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  // Formatos condicionales: «nivel» pinta Bueno/Regular/Malo (escala 100 o 1), «barra» dibuja barras de datos, «expr» usa una fórmula.
  const dxfs = [], dxf = d => pos(dxfs, `<dxf>${d.col || d.b ? `<font>${d.b ? '<b/>' : ''}${d.col ? `<color rgb="FF${d.col}"/>` : ''}</font>` : ''}${d.bg ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${d.bg}"/><bgColor rgb="FF${d.bg}"/></patternFill></fill>` : ''}</dxf>`);
  const condXml = h => { let pri = 1; return (h.cond || []).map(c => { const tl = c.ref.split(':')[0]; let rr;
    if (c.tipo === 'barra') rr = [`<cfRule type="dataBar" priority="${pri++}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FF${c.color || '8FB3E0'}"/></dataBar></cfRule>`];
    else if (c.tipo === 'nivel') { const k = c.escala || 100;
      rr = [[`${tl}<${0.75 * k}`, {col: XC.mal, bg: XC.malF, b: 1}], [`${tl}<${0.9 * k}`, {col: XC.medio, bg: XC.medioF, b: 1}], [`${tl}>=${0.9 * k}`, {col: XC.bien, bg: XC.bienF, b: 1}]]
        .map(([x, d]) => `<cfRule type="expression" dxfId="${dxf(d)}" priority="${pri++}" stopIfTrue="1"><formula>${xlEsc(`AND(ISNUMBER(${tl}),${x})`)}</formula></cfRule>`); }
    else rr = [`<cfRule type="expression" dxfId="${dxf(c.dxf)}" priority="${pri++}"><formula>${xlEsc(c.f)}</formula></cfRule>`];
    return `<conditionalFormatting sqref="${c.ref}">${rr.join('')}</conditionalFormatting>`; }).join(''); };
  const hojaXml = (h, conDibujo) => {
    const filas = [], merges = [];
    h.filas.forEach((f, j) => {
      const r = j + 1, cs = []; let col = 0;
      (f.c || []).forEach(c => {
        if (c === null || c === undefined) { col++; return; }
        const s = est(c.s), span = c.span || 1; cs.push(celda(xlCol(col) + r, c.v, s, c.f));
        for (let k = 1; k < span; k++) cs.push(`<c r="${xlCol(col + k)}${r}" s="${s}"/>`);
        if (span > 1) merges.push(`<mergeCell ref="${xlCol(col)}${r}:${xlCol(col + span - 1)}${r}"/>`);
        col += span;
      });
      filas.push(`<row r="${r}"${f.h ? ` ht="${f.h}" customHeight="1"` : ''}>${cs.join('')}</row>`);
    });
    const n = h.congelar || 0, vista = `<sheetViews><sheetView workbookViewId="0" showGridLines="0">${n ? `<pane ySplit="${n}" topLeftCell="A${n + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${n + 1}" sqref="A${n + 1}"/>` : ''}</sheetView></sheetViews>`;
    const cols = `<cols>${h.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr>${h.tab ? `<tabColor rgb="FF${h.tab}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr>${vista}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${filas.join('')}</sheetData>${h.filtro ? `<autoFilter ref="A${h.filtro[0]}:${xlCol(h.filtro[1])}${h.filtro[2]}"/>` : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}${condXml(h)}${(h.validar || []).length ? `<dataValidations count="${h.validar.length}">${h.validar.map(v => `<dataValidation type="list" allowBlank="1" showInputMessage="1" sqref="${v.ref}"${v.msg ? ` promptTitle="${xlEsc(v.tit || '')}" prompt="${xlEsc(v.msg)}"` : ''}><formula1>${xlEsc(v.lista)}</formula1></dataValidation>`).join('')}</dataValidations>` : ''}<printOptions horizontalCentered="1"/><pageMargins left="0.45" right="0.45" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="1" orientation="${h.vertical ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8CASUR · Control de calidad de labores agrícolas&amp;R&amp;8Página &amp;P de &amp;N</oddFooter></headerFooter>${conDibujo ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  };
  const conLogo = hojas.map(h => !!(logo && h.logo)), dib = []; conLogo.forEach((x, i) => { if (x) dib.push(i); });
  const hojasXml = hojas.map((h, i) => hojaXml(h, conLogo[i]));
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xlEsc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` : ''}</styleSheet>`;
  const nombres = hojas.map((h, i) => { const n = `'${xlEsc(nombreHoja(h.nombre))}'`; return (h.filtro ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${n}!$A$${h.filtro[0]}:$${xlCol(h.filtro[1])}$${h.filtro[2]}</definedName>` : '') + (h.repetir ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${n}!$1:$${h.repetir}</definedName>` : ''); }).join('');
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, i) => `<sheet name="${xlEsc(nombreHoja(h.nombre))}" sheetId="${i + 1}"${h.oculta ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${nombres ? `<definedNames>${nombres}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/relationships', cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const wbRels = `${cab}<Relationships xmlns="${PKG}">${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`;
  const tipos = `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${dib.length ? '<Default Extension="png" ContentType="image/png"/>' : ''}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${dib.map((_, k) => `<Override PartName="/xl/drawings/drawing${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}</Types>`;
  const rels = `${cab}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const txt = [['[Content_Types].xml', tipos], ['_rels/.rels', rels], ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', wbRels], ['xl/styles.xml', styles], ...hojasXml.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x])];
  dib.forEach((i, k) => { const L = hojas[i].logo, cx = Math.round(L.w * 9525), cy = Math.round(L.h * 9525);
    txt.push([`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `${cab}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${k + 1}.xml"/></Relationships>`]);
    txt.push([`xl/drawings/_rels/drawing${k + 1}.xml.rels`, `${cab}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/></Relationships>`]);
    txt.push([`xl/drawings/drawing${k + 1}.xml`, `${cab}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>47625</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo" descr="CASUR"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`]); });
  const archivos = txt.map(([nombre, t]) => ({nombre, datos: enc.encode(t), fecha: ahora}));
  if (dib.length) archivos.push({nombre: 'xl/media/image1.png', datos: logo, fecha: ahora});
  return new Blob([await crearZipComp(archivos)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

/* ── Piezas del reporte: una cuadrícula de 11 columnas (una ancha y diez angostas) ── */
const RP_COLS = [27, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9], RP_N = 11;
const xc = (v, s, span) => ({v, s, span});
const rpCol = res => res === 'Bueno' || res === 'Cumple' ? [XC.bien, XC.bienF] : res === 'Regular' || res === 'Parcial' ? [XC.medio, XC.medioF] : res === 'Malo' || res === 'No cumple' ? [XC.mal, XC.malF] : [XC.gris, XC.suave];
const rpChip = res => { const [col, bg] = rpCol(res); return {b: 1, sz: 10, col, bg, h: 'c', bd: 'b'}; };
const rpTd = (i, x) => Object.assign({sz: 10, bd: 'b', bg: i % 2 ? XC.suave : undefined}, x || {});
const rpTh = x => Object.assign({b: 1, sz: 9.5, col: XC.blanco, bg: XC.azul, h: 'c', wrap: 1}, x || {});
const rpBarra = pct => '█'.repeat(Math.max(0, Math.min(14, Math.round((pct || 0) / 100 * 14))));
function rpCabeza(filas, titulo, sub) {
  filas.push({h: 40, c: [null, null, null, xc(titulo, {b: 1, sz: 18, col: XC.azul, h: 'r', v: 'b'}, RP_N - 3)]});
  filas.push({h: 20, c: [null, null, null, xc(sub, {sz: 10, col: XC.gris, h: 'r', v: 't'}, RP_N - 3)]});
  filas.push({h: 4, c: [xc('', {bg: XC.azul}, RP_N)]}, {h: 9, c: []});
}
/* Tarjetas de cifras: [{t: rótulo, v: valor, d: detalle, col, bg, span}] */
function rpCifras(filas, cs) {
  const s = (c, x) => Object.assign({h: 'c', bg: c.bg || XC.suave, bd: 'LR', bdc: XC.blanco}, x);
  filas.push({h: 18, c: cs.map(c => xc(c.t, s(c, {b: 1, sz: 8.5, col: XC.gris, v: 'b'}), c.span))});
  filas.push({h: 32, c: cs.map(c => xc(c.v, s(c, {b: 1, sz: 21, col: c.col || XC.azul, fmt: typeof c.v === 'number' ? c.fmt || '#,##0' : undefined}), c.span))});
  filas.push({h: 17, c: cs.map(c => xc(c.d || '', s(c, {sz: 8.5, col: XC.gris, v: 't'}), c.span))}, {h: 10, c: []});
}
const rpSeccion = (filas, t, nota) => { filas.push({h: 8, c: []}, {h: 21, c: [xc(t, {b: 1, sz: 12.5, col: XC.azul, bd: 'B', bdc: XC.azul, v: 'b'}, nota ? 4 : RP_N)].concat(nota ? [xc(nota, {i: 1, sz: 8.5, col: XC.gris, bd: 'B', bdc: XC.azul, h: 'r', v: 'b'}, RP_N - 4)] : [])}); };
/* Tabla: heads [{t, span, h}] y filas de celdas [{v, span, s}] con cebra. alto: número o función (fila, i) → alto en puntos. */
function rpTabla(filas, heads, rows, alto) {
  filas.push({h: 27, c: heads.map(h => xc(h.t, rpTh(h.h ? {h: h.h} : null), h.span))});
  rows.forEach((r, i) => filas.push({h: typeof alto === 'function' ? alto(r, i) : alto || 17, c: r.map((c, k) => xc(c.v, Object.assign(rpTd(i, {h: heads[k] && heads[k].h ? heads[k].h : 'c'}), c.s || {}), c.span || (heads[k] || {}).span))}));
}
/* Pares «rótulo: valor», dos por fila. */
function rpPares(filas, pares) {
  for (let i = 0; i < pares.length; i += 2) {
    const a = pares[i], b = pares[i + 1], lab = {b: 1, sz: 9, col: XC.gris, bg: XC.suave, bd: 'b', wrap: 1}, val = x => Object.assign({sz: 10, bd: 'b', wrap: 1}, x && x.s || {});
    const largo = [a, b].some(x => x && (String(x[0]).length > 30 || String(x[1]).length > 34));
    filas.push({h: largo ? 27 : 17, c: [xc(a[0], lab), xc(a[1], val(a[2]), 4)].concat(b ? [xc(b[0], lab, 3), xc(b[1], val(b[2]), 3)] : [xc('', {bd: 'b'}, 6)])});
  }
}
// sinConf: el reporte trae fichas calificadas con los valores de partida (cosecha y otras labores tienen metas fijas).
const rpPie = (filas, sinConf) => { filas.push({h: 10, c: []}, {h: 36, c: [xc('Calificación. Fichas: % de parámetros que cumplen (cada resultado total frente a su parámetro). Cosecha y otras labores: % de mediciones dentro de la meta. Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %.'
  + (sinConf ? ' Parámetros: valores de partida de la app, sin confirmar por la gerencia agrícola.' : '') + ' ' + subXlsx(''), {i: 1, sz: 8.5, col: XC.gris, wrap: 1, v: 't'}, RP_N)]}); };
const calFichaSin = e => !!(e.fmt && FICHAS[e.fmt]) && e.parSin !== false;
const calResp = e => e.contratista || 'Sin dato';
const calIndClave = e => e.fmt ? fichaRes(e).ind.filter(x => x.clave && x.val !== null) : [];
/* Lo que más se desvía en una evaluación. */
function calDesvio(e) {
  if (e.fmt) { const xs = fichaRes(e).ind.filter(i => indConPar(i) && !i.kpi); return xs.map(x => `${x.t}: ${indVal(x)} (parámetro ${x.meta})${x.n > 1 && !x.txt ? ` · ${x.ok} de ${x.n} ${x.de || 'mediciones'} dentro` : ''}`).slice(0, 2).join(' · ') + (xs.length > 2 ? ` · y ${xs.length - 2} más` : ''); }
  const x = calPorVariable(e).filter(i => i.n && i.ok < i.n).sort((a, b) => a.ok / a.n - b.ok / b.n)[0]; return x ? `${x.v.t}: ${x.val} · cumplen ${x.ok} de ${x.n} (meta ${metaTxt(x.v)})` : '';
}

/* Seguimientos por hacer en el informe: todos los que faltan, no solo los de esta semana. */
const calSegsPorHacer = es => es.filter(e => e.fmt && FICHAS[e.fmt]).flatMap(e => fichaSegs(e).concat(calDesp2(e, es)).filter(x => !x.hecho).map(x => ({e, x}))).sort((a, b) => a.x.toca.localeCompare(b.x.toca));
/* Los del período: también los de evaluaciones anteriores cuya ventana llega al período (la 2.ª despoblación toca unos 130 días después de la 1.ª). */
function calSegsPorHacerDe(es) {
  const desde = _calFuente ? _calFuente.desde || '' : calFil.dias ? fechaLocalTxt(new Date(Date.now() - calFil.dias * 864e5)) : '';
  return calSegsPorHacer([...new Set(es.concat(_calFuente ? _calFuente.todas || [] : calFiltradas(null, true)))]).filter(p => es.includes(p.e) || !desde || p.x.hasta >= desde);
}
/* ── Reporte ejecutivo del período ── */
function calInformeGeneral(es) {
  const filas = [], n = es.length, prom = calProm(es), res = calResDe(prom), cuenta = r => es.filter(e => e.res === r).length, porHacer = calSegsPorHacerDe(es);
  const fs = es.map(e => e.fecha).filter(Boolean).sort(), lotes = new Set(es.map(e => e.cod)).size, pct = {fmt: '0" %"'};
  rpCabeza(filas, 'Control de calidad de labores agrícolas', `${(t => t ? `Informe de ${t.t.charAt(0).toLowerCase()}${t.t.slice(1)}` : 'Informe del período')(calTipoDef(_calFuente ? _calFuente.labor : calFil.labor))} · ${fs[0] === fs[fs.length - 1] ? fechaCorta(fs[0]) : `del ${fechaCorta(fs[0])} al ${fechaCorta(fs[fs.length - 1])}`}${_calFuente && _calFuente.linea ? ' · tablero en línea' : ''}`);
  rpCifras(filas, [{t: 'EVALUACIONES', v: n, d: `en ${lotes} lote${lotes === 1 ? '' : 's'}`}, {t: 'CUMPLIMIENTO', v: prom === null ? '—' : Math.round(prom), fmt: '0" %"', d: res || 'sin calificar', col: rpCol(res)[0], bg: rpCol(res)[1], span: 2},
    {t: 'BUENAS', v: cuenta('Bueno'), d: '≥ 90 %', col: XC.bien, span: 2}, {t: 'REGULARES', v: cuenta('Regular'), d: '75–89 %', col: XC.medio, span: 2}, {t: 'MALAS', v: cuenta('Malo'), d: '< 75 %', col: XC.mal, span: 2}, {t: 'SEGUIMIENTOS', v: porHacer.filter(p => p.x.estado !== 'espera').length, d: 'ya tocan', span: 2}]);
  const grupo = (t, gs, rot) => { rpSeccion(filas, t);
    rpTabla(filas, [{t: rot, h: 'l'}, {t: 'Evaluaciones', span: 2}, {t: 'Lotes'}, {t: 'Cumplimiento', span: 2}, {t: '', span: 2, h: 'l'}, {t: 'Buenas'}, {t: 'Regulares'}, {t: 'Malas'}],
      gs.map(g => { const r = calResDe(g.pct), col = rpCol(r)[0]; return [{v: g.nom, s: {b: 1}}, {v: g.n}, {v: g.lotes}, {v: g.pct === null ? '—' : Math.round(g.pct), s: Object.assign({b: 1, col}, pct)}, {v: rpBarra(g.pct), s: {fn: 'Arial', sz: 8, col}}, {v: g.buenos || '', s: {col: XC.bien}}, {v: g.regulares || '', s: {col: XC.medio}}, {v: g.malos || '', s: {col: XC.mal, b: 1}}]; })); };
  grupo('Resumen por labor', calGrupos(es, calClaveLabor, calNom), 'Labor');
  grupo('Resumen por responsable de la labor', calGrupos(es, calResp), 'Responsable');
  // Indicadores clave de las fichas: promedio del período y en cuántas evaluaciones el resultado cumplió su parámetro.
  const ind = new Map();
  es.filter(e => e.fmt && FICHAS[e.fmt]).forEach(e => calIndClave(e).forEach(x => { const k = calClaveLabor(e) + '|' + x.t, g = ind.get(k) || ind.set(k, {lab: calNom(e), t: x.t, u: x.u, metas: new Set(), vals: [], n: 0, ok: 0}).get(k);
    if (!x.txt && typeof x.val === 'number') g.vals.push(x.val); if (x.meta) g.metas.add(x.meta); if (indConPar(x)) { g.n++; if (x.kpi) g.ok++; } }));
  if (ind.size) { rpSeccion(filas, 'Indicadores clave', 'promedio del período y evaluaciones cuyo resultado cumple el parámetro');
    rpTabla(filas, [{t: 'Labor', h: 'l'}, {t: 'Indicador', span: 3, h: 'l'}, {t: 'Promedio', span: 2}, {t: 'Parámetro', span: 2}, {t: 'Evaluaciones', span: 2}, {t: 'Cumplen'}],
      [...ind.values()].map(g => { const r = g.n ? calResDe(g.ok / g.n * 100) : '', m = [...g.metas];
        return [{v: g.lab, s: {b: 1}}, {v: g.t}, {v: g.vals.length ? `${nf.format(calRed(fProm(g.vals)))} ${g.u}` : '—', s: {b: 1, col: rpCol(r)[0]}}, {v: m.length ? m.join(' / ') : 'sin parámetro', s: m.length > 1 ? {sz: 8.5, wrap: 1} : {}}, {v: g.vals.length}, {v: g.n ? `${g.ok} de ${g.n}` : 'informativo', s: g.n ? rpChip(r) : {col: XC.gris}}]; })); }
  const mal = es.filter(e => e.res === 'Malo' || e.res === 'Regular').sort((a, b) => (a.pct || 0) - (b.pct || 0)).slice(0, 15);
  if (mal.length) { rpSeccion(filas, 'Lotes que requieren atención', 'evaluaciones regulares y malas, de menor a mayor cumplimiento');
    rpTabla(filas, [{t: 'Lote y hacienda', h: 'l'}, {t: 'Fecha', span: 2}, {t: 'Labor', span: 3, h: 'l'}, {t: 'Cumpl.'}, {t: 'Principal desviación', span: 4, h: 'l'}],
      mal.map(e => [{v: `${e.cod} · ${e.hac || ''}`, s: {b: 1}}, {v: parseISO(e.fecha) || '', s: {fmt: 'dd/mm/yyyy'}}, {v: calNom(e)}, {v: typeof e.pct === 'number' ? Math.round(e.pct) : '—', s: Object.assign(rpChip(e.res), pct)}, {v: calDesvio(e), s: {sz: 8.5, wrap: 1}}]), 27); }
  const pend = porHacer;
  if (pend.length) { rpSeccion(filas, 'Seguimientos por hacer', 'germinación, efectividad del herbicida, calicatas y 2.ª evaluación de despoblación');
    rpTabla(filas, [{t: 'Lote y hacienda', h: 'l'}, {t: 'Labor', span: 3, h: 'l'}, {t: 'Seguimiento', span: 3, h: 'l'}, {t: 'Toca', span: 2}, {t: 'Estado', span: 2}],
      pend.map(({e, x}) => [{v: `${e.cod} · ${e.hac || ''}`, s: {b: 1}}, {v: `${calNom(e)} del ${fechaCortaDM(e.fecha)}`}, {v: x.s.t}, {v: parseISO(x.toca) || '', s: {fmt: 'dd/mm/yyyy'}}, {v: segCuando(x), s: rpChip(x.estado === 'atrasado' ? 'Malo' : x.estado === 'toca' ? 'Regular' : '')}])); }
  rpSeccion(filas, 'Evaluaciones del período', `${n} evaluaci${n === 1 ? 'ón' : 'ones'}`);
  rpTabla(filas, [{t: 'Lote y hacienda', h: 'l'}, {t: 'Fecha', span: 2}, {t: 'Labor', span: 3, h: 'l'}, {t: 'Responsable de la labor', span: 2, h: 'l'}, {t: 'Cumpl.'}, {t: 'Resultado', span: 2}],
    es.map(e => [{v: `${e.cod} · ${e.hac || ''}`, s: {b: 1}}, {v: parseISO(e.fecha) || '', s: {fmt: 'dd/mm/yyyy'}}, {v: calNom(e)}, {v: e.contratista || ''}, {v: e.pct === null || e.pct === undefined ? '' : Math.round(e.pct), s: Object.assign({b: 1, col: rpCol(e.res)[0]}, pct)}, {v: e.res || 'Sin calificar', s: rpChip(e.res)}]));
  const fichas = [...new Set(es.map(e => e.fmt).filter(f => FICHAS[f]))];
  if (fichas.length) { const m = calParMeta(); rpSeccion(filas, 'Parámetros de la gerencia agrícola', calParConf() ? `confirmados por el administrador el ${fechaCorta(fechaLocalTxt(new Date(m.t)))}; cada evaluación guarda los suyos` : 'valores de partida de la app, SIN CONFIRMAR por la gerencia agrícola; cada evaluación guarda los suyos');
    rpTabla(filas, [{t: 'Labor', h: 'l'}, {t: 'Parámetro', span: 7, h: 'l'}, {t: 'Valor', span: 3}],
      fichas.flatMap(f => { const P = calPar(f); return FICHA_PAR[f].map((p, i) => [{v: i ? '' : FICHAS[f].t, s: {b: 1}}, {v: p.t}, {v: P[p.k] === null || P[p.k] === undefined ? 'sin meta' : `${nf.format(P[p.k])} ${p.u}`}]); })); }
  rpPie(filas, es.some(calFichaSin));
  return {nombre: 'Reporte', cols: RP_COLS, filas, vertical: true, logo: {w: 150, h: 50}};
}

/* ── Reporte de una evaluación: la ficha, lista para imprimir y firmar ── */
/* Cálculos por estación o muestra que van debajo de lo anotado (como en el formato de papel). */
const RP_DERIV = {
  'despob|mue': (r, cab) => { const v = calNum(r.v.v), l = despLargo(r, cab); return [['Largo de la muestra', 'm', l], ['Despoblación', '%', v === null ? null : v / l * 100]]; },
  'riego|mue': r => [['Lámina aplicada', 'mm', riegoLamina(r)], ['Agua que llega al lote', '%', riegoEf(r)]],
  'fert|estat': (r, cab) => { const m = fertMuestra(r, cab || {}); return [[`Total neto de la muestra`, (cab || {}).unidad || 'kg', m ? m.total : null], ['Dosis calculada', 'qq/ha', m ? m.qq : null]]; }
};
function rpEstaciones(filas, sec, rows, P, titulo, cab, fmt, e) {
  const cs = sec.grupos.flatMap(g => g.campos.map(c => ({c, g: g.pre || ''}))), idx = (rows || []).map((r, i) => i).filter(i => filaCon(rows[i])); if (!idx.length) return;
  const der = RP_DERIV[fmt + '|' + sec.k], f2 = {fmt: '0.00', b: 1, col: XC.azul};
  rpSeccion(filas, titulo || (sec.medir ? `Muestras (largo de «Datos»: ${nf.format(despLargo(null, cab))} m)` : sec.t), `${idx.length} ${idx.length === 1 ? sec.uno.toLowerCase() : calVarios(sec.uno)}`);
  for (let a = 0; a < idx.length; a += 10) {
    const tramo = idx.slice(a, a + 10), relleno = Array.from({length: 10 - tramo.length}, () => ({v: ''}));
    rpTabla(filas, [{t: sec.uno, h: 'l'}].concat(Array.from({length: 10}, (_, k) => ({t: tramo[k] === undefined ? '' : String(tramo[k] + 1)}))),
      cs.map(({c, g}) => [{v: `${g ? g + ' · ' : ''}${fTit(c, e)}${fU(c, cab) || c.um ? ` (${fU(c, cab) || c.um})` : ''}`, s: {b: 1, sz: 9, wrap: 1}}].concat(tramo.map(i => { const x = rows[i].v[c.k], ok = c.v ? calOkUi(c.v, x) : fOk(c, x, P), num = !c.tipo && calNum(x) !== null; return {v: !calHay(x) ? '' : num ? calNum(x) : String(x), s: ok === false ? {col: XC.mal, b: 1, bg: XC.malF} : {}}; }), relleno))
        .concat(der ? der(rows[tramo[0]], cab).map((d, j) => [{v: `${d[0]} (${d[1]})`, s: {b: 1, sz: 9, col: XC.azul, wrap: 1}}].concat(tramo.map(i => { const y = der(rows[i], cab)[j][2]; return {v: y === null || y === undefined ? '' : calRed(y), s: f2}; }), relleno)) : [])
        .concat(tramo.some(i => rows[i].lat) ? ['lat', 'lng'].map(q => [{v: q === 'lat' ? 'Latitud' : 'Longitud', s: {sz: 8.5, col: XC.gris}}].concat(tramo.map(i => ({v: rows[i][q] || '', s: {sz: 7.5, col: XC.gris, fmt: '0.00000'}})), relleno)) : []), cs.some(({c, g}) => `${g}${c.t}${c.u || c.um || ''}`.length > 30) ? 26 : 17);
  }
}
function rpCampos(filas, sec, cab, titulo) { // los campos del encabezado de la ficha, en pares
  const xs = sec.campos.filter(c => fValTxt(c, cab[c.k], cab) !== ''), ps = sec.prods ? herbProds(cab) : [];
  if (ps.length) xs.push(...ps.map(p => ({t: p.n || 'Producto sin nombre', prod: p})));
  if (!xs.length) return;
  rpSeccion(filas, titulo || sec.t);
  if (ps.length) return rpPares(filas, xs.map(c => c.prod ? [c.t, herbDosisTxt(c.prod), null] : [c.t, fValTxt(c, cab[c.k], cab), null]));
  rpPares(filas, xs.map(c => [c.t, fValTxt(c, cab[c.k], cab), c.meta && calHay(cab[c.k]) && cab[c.k] !== c.meta ? {s: {col: XC.mal, b: 1}} : null]));
}
function calInformeEval(e, fotos) {
  const filas = [], F = FICHAS[e.fmt], R = e.fmt ? fichaRes(e) : calificar(e), P = e.fmt ? fichaPar(e) : null, [col, bg] = rpCol(R.res);
  rpCabeza(filas, `Calidad de labor · ${calNom(e)}`, `${F ? 'Formato ' + F.cod + ' · ' : ''}Lote ${e.cod} · ${e.hac || ''} · ${fechaCorta(e.fecha)}`);
  rpCifras(filas, [{t: 'RESULTADO', v: (R.res || 'Sin calificar').toUpperCase(), col, bg}, {t: 'CUMPLIMIENTO', v: R.pct === null ? '—' : Math.round(R.pct), fmt: '0" %"', d: F ? 'de los parámetros cumplen' : 'de las mediciones dentro de la meta', col, span: 5}, {t: F ? 'PARÁMETROS' : 'MEDICIONES', v: R.tot ? `${R.ok} de ${R.tot}` : '—', d: 'cumplen', span: 5}]);
  rpSeccion(filas, 'Datos generales');
  rpPares(filas, [['Lote', e.cod], ['Hacienda', e.hac || ''], ['Fecha', fechaCorta(e.fecha)], ['Zona', e.zona || ''], [F ? F.resp : 'Contratista, frente o cuadrilla', e.contratista || ''], [F ? 'Fiscal de calidad' : 'Evaluador', e.evaluador || ''], ['Resultados informados a', e.informado || ''], ['Formato', F ? F.cod : 'Lista de puntos de muestreo']].concat(F ? [['Parámetros', e.parSin !== false ? 'Valores de partida de la app, SIN CONFIRMAR' : 'Confirmados por la gerencia agrícola', e.parSin !== false ? {s: {col: XC.medio, b: 1}} : null]] : []));
  rpSeccion(filas, 'Resultados', F ? '' : `${(e.puntos || []).length} puntos de muestreo`);
  const heads = [{t: 'Indicador', span: 3, h: 'l'}, {t: 'Resultado', span: 2}, {t: 'Parámetro', span: 2}, {t: 'Mediciones'}, {t: 'Dentro'}, {t: 'Estado', span: 2}];
  if (F) {
    // Cada resultado frente a su parámetro; las mediciones sueltas son el detalle. La efectividad se abre por tipo de maleza.
    const xs = R.ind.filter(x => x.val !== null), filasR = xs.flatMap(x => { const est = indEstado(x), med = x.n > 1 && !x.txt;
      return [[{v: x.t + (x.det ? ` — ${x.det}` : ''), s: {b: 1, sz: 9.5, wrap: 1}}, {v: indVal(x), s: {b: 1, col: est ? rpCol(est)[0] : XC.texto}}, {v: x.meta || 'informativo', s: {sz: 9, col: x.meta ? XC.texto : XC.gris}}, {v: med ? x.n : ''}, {v: med ? x.ok : ''}, {v: est || '—', s: est ? rpChip(est) : {col: XC.gris}}]]
        .concat((x.sub || []).map(b => [{v: '   ' + b.t, s: {sz: 9, i: 1, wrap: 1}}, {v: `${nf.format(Math.round(b.val * 10) / 10)} %`, s: {sz: 9.5, col: b.ok === false ? XC.mal : XC.texto}}, {v: x.meta || '', s: {sz: 8.5, col: XC.gris}}, {v: ''}, {v: ''}, {v: b.ok === null || b.ok === undefined ? 'detalle' : b.ok ? 'dentro' : 'fuera', s: {sz: 8.5, col: b.ok === false ? XC.mal : XC.gris, h: 'c'}}])); });
    rpTabla(filas, heads, filasR, 26);
    if (e.fmt === 'fert') { const ss = fertSalidas(e).filter(s => s.real !== null), u = (e.cab || {}).unidad || 'kg', f2 = {fmt: '0.00'};
      if (ss.length) { rpSeccion(filas, 'Eficiencia en salidas', `peso en ${u} · variación permitida ± ${P.salidaTol == null ? '—' : nf.format(P.salidaTol)} %`);
        rpTabla(filas, [{t: 'Salida', h: 'l'}, {t: 'Dosis teórica', span: 2}, {t: 'Real', span: 2}, {t: 'Variación', span: 2}, {t: '% variación', span: 2}, {t: 'Conclusión', span: 2}],
          ss.map(s => { const c = fertConclusion(s.pct, P.salidaTol), malo = c && c !== 'Dentro de lo permitido'; return [{v: s.nom, s: {b: 1}}, {v: s.teo === null ? '' : calRed(s.teo), s: f2}, {v: calRed(s.real), s: f2}, {v: s.dif === null ? '' : calRed(s.dif), s: f2}, {v: s.pct === null ? '' : calRed(s.pct), s: Object.assign({b: 1, col: c ? malo ? XC.mal : XC.bien : XC.texto}, {fmt: '0.0'})}, {v: c, s: c ? rpChip(malo ? 'Malo' : 'Bueno') : {}}]; })
            .concat((() => { const teo = ss.every(s => s.teo !== null) ? fSum(ss.map(s => s.teo)) : null, real = fSum(ss.map(s => s.real)), dif = teo !== null ? real - teo : null, pc = teo ? dif / teo * 100 : null;
              return [[{v: 'Total', s: {b: 1}}, {v: teo === null ? '' : calRed(teo), s: Object.assign({b: 1}, f2)}, {v: calRed(real), s: Object.assign({b: 1}, f2)}, {v: dif === null ? '' : calRed(dif), s: Object.assign({b: 1}, f2)}, {v: pc === null ? '' : calRed(pc), s: {b: 1, fmt: '0.0'}}, {v: ''}]]; })())); } }
    if (e.fmt === 'despob' && typeof dpZonas === 'function') { const Z = dpZonas(e), r1 = x => Math.round(x * 10) / 10, f1 = {fmt: '0.0'};
      if (Z) { rpSeccion(filas, 'Zonas de despoblación', `estimadas entre las muestras${Z.tramos ? ` · tramos de ${DP_TRAMO} m con los vacíos anotados` : ''}`);
        rpTabla(filas, [{t: 'Nivel', span: 5, h: 'l'}, {t: 'Hectáreas', span: 3}, {t: '% del lote', span: 3}], Z.cl.map((x, i) => [{v: dpClaseTxt(i, Z.cor), s: {b: 1}}, {v: r1(x.ha), s: f1}, {v: r1(x.pct), s: f1}])
          .concat(Z.sinHa > 0.05 ? [[{v: 'sin estimar (lejos de las muestras)', s: {col: XC.gris}}, {v: r1(Z.sinHa), s: f1}, {v: r1(Z.sinHa / Z.area * 100), s: f1}]] : []));
        if (Z.tabs.length > 1) { rpSeccion(filas, 'Despoblación por tablón', 'medido: vacíos ÷ metros de las muestras del tablón · estimado: promedio de su zona');
          rpTabla(filas, [{t: 'Tablón', span: 3, h: 'l'}, {t: 'Área (ha)', span: 2}, {t: 'Muestras', span: 2}, {t: 'Medido (%)', span: 2}, {t: 'Estimado (%)', span: 2}],
            Z.tabs.map(x => [{v: x.tab || '—', s: {b: 1}}, {v: r1(x.ha), s: f1}, {v: x.n}, {v: x.med === null ? '' : r1(x.med), s: f1}, {v: x.est === null ? '' : r1(x.est), s: {fmt: '0.0', b: 1, col: x.est > Z.cor[1] ? XC.mal : XC.texto}}])); } } }
    const cab = e.cab || {};
    F.secs.forEach(s => s.tipo === 'campos' ? rpCampos(filas, s, cab) : rpEstaciones(filas, s, (e.est || {})[s.k], P, '', cab, e.fmt, e));
    fichaSegs(e).forEach(x => { const h = x.hecho; if (!h) return; const t = `${x.s.t} · ${fechaCorta(h.fecha)}${h.evaluador ? ' · ' + h.evaluador : ''}`;
      x.s.secs.forEach(s => s.tipo === 'campos' ? rpCampos(filas, s, h.cab || {}, `${t} · ${s.t.toLowerCase()}`) : rpEstaciones(filas, s, (h.est || {})[s.k], P, t, h.cab || {}, e.fmt, e));
      const nota = [h.informado ? 'Resultados informados a ' + h.informado + '.' : '', h.fueraVentana ? `Anotado fuera de la ventana del instructivo${typeof h.dias === 'number' ? ` (${h.dias} días después de la evaluación)` : ''}.` : '', h.fuera ? 'Anotado fuera del lote (prueba del administrador).' : '', h.obs || ''].filter(Boolean).join(' ');
      if (nota) filas.push({h: 30, c: [xc(nota, {sz: 9.5, wrap: 1, v: 't', i: 1}, RP_N)]}); });
    const falta = fichaSegs(e).filter(x => !x.hecho);
    if (falta.length) { rpSeccion(filas, 'Seguimientos por hacer'); rpPares(filas, falta.map(x => [x.s.t, `toca el ${fechaCorta(x.toca)} (del ${fechaCortaDM(x.desde)} al ${fechaCortaDM(x.hasta)}) · ${segCuando(x).toLowerCase()}`])); }
  } else {
    const s = calSub(e.labor, e.sub), porPunto = s ? s.vars.filter(v => !v.unaVez) : [];
    rpTabla(filas, heads, calPorVariable(e).filter(x => x.n).map(x => { const est = x.ok === x.n ? 'Cumple' : x.ok / x.n >= .75 ? 'Parcial' : 'No cumple'; return [{v: x.v.t, s: {b: 1, sz: 9.5}}, {v: x.val, s: {b: 1, col: rpCol(est)[0]}}, {v: metaTxt(x.v), s: {sz: 9}}, {v: x.n}, {v: x.ok}, {v: est, s: rpChip(est)}]; }));
    if (porPunto.length && (e.puntos || []).length) rpEstaciones(filas, {k: 'pts', t: 'Puntos de muestreo', uno: 'Punto', grupos: [{campos: porPunto.map(v => ({k: v.k, t: v.t, u: v.u, tipo: v.tipo === 'num' ? undefined : 'opc', v}))}]}, e.puntos, null);
  }
  // Registro de correcciones: quién, cuándo, dónde y cada dato (antes → después). La ubicación de las estaciones no se corrige.
  const corrs = e.correcciones || [];
  if (corrs.length) {
    const segT = k => ((F || {segs: []}).segs.find(s => s.k === k) || {t: 'Seguimiento'}).t, c9 = (v, x) => ({v, s: Object.assign({sz: 9, wrap: 1}, x || {})});
    rpSeccion(filas, 'Registro de correcciones', `${corrs.length} correcci${corrs.length === 1 ? 'ón' : 'ones'} · la ubicación de las estaciones no se corrige`);
    // Antes y después con el mismo ancho que el dato; el alto de cada fila crece con el texto más largo (nada queda cortado).
    const cabs = [{t: 'Fecha y hora', h: 'l'}, {t: 'Corrigió', span: 2, h: 'l'}, {t: 'Dónde', span: 2, h: 'l'}, {t: 'Dato', span: 2, h: 'l'}, {t: 'Antes', span: 2, h: 'l'}, {t: 'Después', span: 2, h: 'l'}];
    let col = 0; const anchos = cabs.map(h => { const w = RP_COLS.slice(col, col + (h.span || 1)).reduce((x, y) => x + y, 0); col += h.span || 1; return w; });
    const alto = r => Math.min(400, Math.max(17, Math.max(...r.map((c, k) => String(c.v || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / (anchos[k] * 1.05))), 0))) * 12 + 5));
    rpTabla(filas, cabs,
      corrs.flatMap(x => (x.cambios || []).map((c, i) => [c9(i ? '' : calCorrFecha(x.t)), c9(i ? '' : x.por || ''), c9(i ? '' : calCorrDonde(x)), c9((x.seg ? segT(x.seg) + ' · ' : '') + c.q), c9(c.de), c9(c.a, {b: 1})])
        .concat(x.n > (x.cambios || []).length ? [[c9(''), c9(''), c9(''), c9(`… y ${x.n - x.cambios.length} cambios más`, {i: 1}), c9(''), c9('')]] : [])), alto);
  }
  const obs = [e.fuera ? 'Evaluación hecha fuera del lote, como prueba del administrador: no se comprobó la ubicación.' : '', e.obs || ''].filter(Boolean).join(' ');
  if (obs) { rpSeccion(filas, 'Observaciones'); filas.push({h: Math.max(30, Math.ceil(obs.length / 105) * 14 + 6), c: [xc(obs, {sz: 10, wrap: 1, v: 't'}, RP_N)]}); }
  // Las fotos no caben en el Excel: se citan con su fecha, ubicación y el archivo del ZIP; se ven en el informe PDF.
  const fs = (e.fotos || []).filter(Boolean);
  if (fs.length) { rpSeccion(filas, 'Registro fotográfico', `${fs.length} foto${fs.length === 1 ? '' : 's'} · se ven en el informe PDF y van en «Excel y fotos (ZIP)»`);
    rpTabla(filas, [{t: 'Foto'}, {t: 'Tomada', span: 2}, {t: 'Ubicación', span: 4, h: 'l'}, {t: 'Archivo en el ZIP', span: 4, h: 'l'}],
      (e.fotos || []).map((id, i) => [id, i]).filter(([id]) => id).map(([id, i]) => { const r = (fotos || {})[id];
        return [{v: `Foto ${i + 1}`, s: {b: 1}}, {v: r && fechaValida(r.created_at) ? rgFechaHora(fechaValida(r.created_at)) : '—'}, {v: r ? rgFotoDonde(r) : 'no está en este teléfono', s: {sz: 9, col: r ? XC.texto : XC.gris}}, {v: calFotoArchivo(e, i).slice(6), s: {sz: 9}}]; }), 19); }
  filas.push({h: 46, c: []}, {h: 16, c: [null, xc(e.evaluador || '', {sz: 10, h: 'c', bd: 't', bdc: XC.texto}, 4), null, xc(e.contratista || '', {sz: 10, h: 'c', bd: 't', bdc: XC.texto}, 4)]},
    {h: 14, c: [null, xc(F ? 'Fiscal de calidad' : 'Evaluador', {sz: 8.5, col: XC.gris, h: 'c'}, 4), null, xc(F ? F.resp : 'Responsable de la labor', {sz: 8.5, col: XC.gris, h: 'c'}, 4)]});
  rpPie(filas, calFichaSin(e));
  return {nombre: 'Reporte', cols: RP_COLS, filas, vertical: true, logo: {w: 150, h: 50}};
}

/* ── Datos base: una fila por dato anotado o calculado ── */
function calDatosBase(es) {
  const out = [];
  es.forEach(e => {
    const F = FICHAS[e.fmt], fecha = parseISO(e.fecha) || '', base = [fecha, e.cod, e.hac || '', e.zona || '', calNom(e), F ? F.cod : '', e.contratista || '', e.evaluador || ''];
    let cab0 = base; // los datos de un seguimiento llevan su fecha y su fiscal
    const fila = (etapa, sec, mue, vari, val, u, meta, cumple, n, ok, r, dec) => out.push(cab0.concat([etapa, sec, mue, vari, typeof val === 'number' ? (dec ? Number(val.toFixed(dec)) : calRed(val)) : val, u || '', meta || '', cumple, n, ok, r && r.lat ? r.lat : '', r && r.lng ? r.lng : '', e.id]));
    const R = e.fmt ? fichaRes(e) : calificar(e);
    fila('Evaluación', 'Resultado', '', F ? 'Cumplimiento general (% de parámetros que cumplen)' : 'Cumplimiento general (% de mediciones dentro de la meta)', R.pct === null ? '' : R.pct, '%', 'Bueno ≥ 90 · Regular 75–89 · Malo < 75', R.res || 'Sin calificar', R.tot || '', R.tot ? R.ok : '');
    if (F) {
      const P = fichaPar(e), segT = k => (F.segs.find(s => s.k === k) || {t: 'Evaluación'}).t;
      fila('Evaluación', 'Resultado', '', 'Parámetros', e.parSin !== false ? 'Valores de partida, sin confirmar' : 'Confirmados por la gerencia agrícola');
      const cabSeg = h => { const c = base.slice(); c[0] = parseISO(h.fecha) || fecha; c[7] = h.evaluador || e.evaluador || ''; return c; };
      R.ind.filter(x => x.val !== null).forEach(x => { const med = x.n > 1 && !x.txt, h = x.seg && (e.seg || {})[x.seg];
        cab0 = h ? cabSeg(h) : base; // el resultado de un seguimiento lleva su fecha y su fiscal, como sus datos
        fila(x.seg ? segT(x.seg) : 'Evaluación', 'Resultado', '', x.t, x.val, x.u, x.meta, indEstado(x), med ? x.n : '', med ? x.ok : '');
        (x.sub || []).forEach(b => fila(x.seg ? segT(x.seg) : 'Evaluación', 'Resultado', '', b.t, b.val, '%', x.meta, b.ok === null || b.ok === undefined ? '' : b.ok ? 'Sí' : 'No', '', '')); });
      cab0 = base;
      const volcar = (etapa, secs, cab, est) => secs.forEach(s => {
        const dato = (c, x, mue, sec, r) => { if (!calHay(x)) return; const ok = fOk(c, x, P), num = !c.tipo && calNum(x) !== null, u = fU(c, cab) || c.um;
          fila(etapa, sec, mue, fTit(c, e), num ? calNum(x) : c.tipo === 'fecha' ? parseISO(x) || String(x) : String(x), u, c.par ? fMeta(P[c.par[0]], P[c.par[1]], u) : c.meta || '', ok === null ? '' : ok ? 'Sí' : 'No', '', '', r, c.k === 'factor' ? 4 : 0); };
        if (s.tipo === 'campos') { s.campos.forEach(c => dato(c, c.auto && !calHay(cab[c.k]) ? (c.auto(cab) ? Number(nf4(c.auto(cab))) : '') : cab[c.k], '', s.t));
          if (s.prods) herbProds(cab).forEach((p, i) => fila(etapa, s.t, i + 1, p.n || 'Producto sin nombre', calNum(p.d) !== null ? calNum(p.d) : p.d, p.u === '/ha' ? 'por ha' : p.u, '', '', '', '')); }
        else ((est || {})[s.k] || []).forEach((r, i) => { if (filaCon(r)) s.grupos.forEach(g => g.campos.forEach(c => dato(c, r.v[c.k], i + 1, g.t && s.grupos.length > 1 ? `${s.t} · ${g.t}` : s.t, r))); });
      });
      volcar('Evaluación', F.secs, e.cab || {}, e.est);
      F.segs.forEach(s => { const h = (e.seg || {})[s.k]; if (!h) return; cab0 = cabSeg(h);
        volcar(s.t, s.secs, h.cab || {}, h.est);
        if (h.fuera) fila(s.t, 'Cierre', '', 'Ubicación', 'Anotado fuera del lote (prueba del administrador)');
        if (h.informado) fila(s.t, 'Cierre', '', 'Resultados informados a', h.informado);
        if (h.fueraVentana) fila(s.t, 'Cierre', '', 'Fuera de la ventana del instructivo', typeof h.dias === 'number' ? h.dias : 'Sí', typeof h.dias === 'number' ? 'días después' : '');
        if (h.obs) fila(s.t, 'Cierre', '', 'Observaciones', h.obs);
        cab0 = base; });
    } else {
      const s = calSub(e.labor, e.sub); if (!s) return;
      // Igual que el formulario: un número negativo o mal escrito queda con «No» (no se pierde la fila).
      const med = (mue, v, x, p) => { const c = calOkUi(v, x); if (c === null) return; const cv = v.tipo === 'num' ? calValor(v, x) : x;
        fila('Evaluación', mue === '' ? 'Datos de toda la evaluación' : 'Puntos de muestreo', mue, v.t, cv !== null ? cv : calNum(x) !== null ? calNum(x) : String(x), v.tipo === 'num' ? (cv !== null && v.uc ? v.uc : v.u) : v.uc || '', metaTxt(v), c ? 'Sí' : 'No', '', '', p); };
      (e.puntos || []).forEach((p, i) => s.vars.filter(v => !v.unaVez).forEach(v => med(i + 1, v, p.v[v.k], p)));
      s.vars.filter(v => v.unaVez).forEach(v => med('', v, (e.unaVez || {})[v.k], null));
    }
    if (e.fuera) fila('Evaluación', 'Cierre', '', 'Ubicación', 'Hecha fuera del lote (prueba del administrador)');
    if (e.obs) fila('Evaluación', 'Cierre', '', 'Observaciones', e.obs);
    if (e.informado) fila('Evaluación', 'Cierre', '', 'Resultados informados a', e.informado);
    (e.correcciones || []).forEach((x, i) => fila('Corrección', 'Registro de correcciones', i + 1, `${calCorrFecha(x.t)} · ${x.por || ''} · ${calCorrDonde(x)}${x.seg ? ' · ' + ((F || {segs: []}).segs.find(s => s.k === x.seg) || {t: 'Seguimiento'}).t : ''}`,
      (x.cambios || []).map(c => `${c.q}: ${c.de} → ${c.a}`).join(' · ') + (x.n > (x.cambios || []).length ? ` · y ${x.n - x.cambios.length} más` : ''), '', '', '', x.n, ''));
  });
  return out;
}
function calHojaBase(es) {
  const cols = [['Fecha', 11, 'dd/mm/yyyy'], ['Lote', 9], ['Hacienda', 22], ['Zona', 12], ['Labor', 22], ['Formato', 15], ['Responsable de la labor', 22], ['Evaluador', 20], ['Etapa', 22], ['Sección', 30], ['Muestra', 9], ['Variable', 34], ['Valor', 14], ['Unidad', 12], ['Parámetro', 20], ['Cumple', 11],
    ['Mediciones', 11], ['Dentro del parámetro', 12], ['Latitud', 11, '0.000000'], ['Longitud', 11, '0.000000'], ['Evaluación (id)', 16]], datos = calDatosBase(es);
  const filas = [{h: 24, c: [xc('Control de calidad · datos base', {b: 1, sz: 15, col: XC.azul}, 8)]}, {h: 16, c: [xc(subXlsx(`${datos.length} datos de ${es.length} evaluaci${es.length === 1 ? 'ón' : 'ones'} · una fila por dato: filtre o arme tablas dinámicas`), {i: 1, sz: 9.5, col: XC.gris}, 12)]}, {h: 6, c: []},
    {h: 30, c: cols.map(c => xc(c[0], rpTh()))}];
  datos.forEach((d, i) => filas.push({c: d.map((v, k) => xc(v, rpTd(i, Object.assign({v: 't'}, v instanceof Date ? {fmt: 'dd/mm/yyyy'} : cols[k][2] && typeof v === 'number' ? {fmt: cols[k][2]} : {},
    k === 15 && (v === 'No' || v === 'No cumple' || v === 'Malo') ? {col: XC.mal, b: 1} : {}))))}));
  return {nombre: 'Datos base', cols: cols.map(c => c[1]), filas, congelar: 4, filtro: [4, cols.length - 1, Math.max(4, 4 + datos.length)], repetir: 4};
}
/* ── Base de datos por actividad: una hoja por labor, con todos los lotes del período.
   Una fila por muestra, estación o punto; una columna por medición. Los datos generales de la evaluación
   (área, evaluación 1.ª o 2.ª, etc.) se repiten en cada fila para poder filtrar y armar tablas dinámicas. */
const calActClave = e => e.fmt ? 'f:' + e.fmt : `l:${e.labor || ''}:${e.sub || ''}`;
const calActNom = e => e.fmt ? (FICHAS[e.fmt] || {t: e.fmt}).t : calNom(e);
function calHojaNombre(t, usados) {
  let n = String(t).replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Hoja', k = 2;
  while (usados.has(n.toLowerCase())) { const suf = ` (${k++})`; n = n.slice(0, 31 - suf.length) + suf; }
  usados.add(n.toLowerCase()); return n;
}
function calActFilas(es) {
  const cols = new Map(), filas = []; // cols: clave → {t, us: Set de unidades, eval: dato general}
  const col = (k, t, u, ev) => { let c = cols.get(k); if (!c) cols.set(k, c = {t, us: new Set(), ev}); if (u) c.us.add(u); return k; };
  const val = (c, x, cab) => { if (!calHay(x)) return ''; if (!c.tipo && calNum(x) !== null) return calNum(x); if (c.tipo === 'fecha') return parseISO(x) || String(x); return String(x); };
  es.forEach(e => {
    const F = FICHAS[e.fmt], R = e.fmt ? fichaRes(e) : calificar(e), cabE = [parseISO(e.fecha) || '', e.cod, e.hac || '', e.zona || '', e.evaluador || '', e.contratista || ''];
    const pie = {pct: R.pct === null || R.pct === undefined ? '' : calRed(R.pct), res: R.res || 'Sin calificar', id: e.id};
    const etapa = (et, secs, cab, est, cabF) => {
      const gen = {}, muestras = [], pre = et === 'Evaluación' ? '' : et + ' · ';
      secs.forEach(s => {
        if (s.tipo === 'campos') s.campos.forEach(c => { const x = c.auto && !calHay(cab[c.k]) ? (c.auto(cab) ? Number(nf4(c.auto(cab))) : '') : cab[c.k];
          if (calHay(x)) gen[col(`g:${pre}${c.k}`, pre + fTit(c, e), fU(c, cab) || c.um, true)] = val(c, x, cab); });
        else ((est || {})[s.k] || []).forEach((r, i) => { if (!filaCon(r)) return; const v = {};
          s.grupos.forEach(g => g.campos.forEach(c => { if (calHay(r.v[c.k])) v[col(`m:${s.k}:${c.k}`, (g.t && s.grupos.length > 1 ? g.pre || g.t : '') ? `${g.pre || g.t} · ${fTit(c, e)}`.replace(/^(.+) · \1 · /, '$1 · ') : fTit(c, e), fU(c, cab) || c.um, false)] = val(c, r.v[c.k], cab); }));
          if (s.medir) v[col(`m:${s.k}:largo`, 'Largo de la muestra', 'm', false)] = despLargo(r, cab);
          muestras.push({sec: s.c || s.t, n: i + 1, v, r}); });
      });
      if (!muestras.length) muestras.push({sec: '', n: '', v: {}, r: null});
      muestras.forEach(m => filas.push({cab: cabF, et, sec: m.sec, n: m.n, v: Object.assign({}, gen, m.v), r: m.r, pie}));
    };
    if (F) {
      etapa('Evaluación', F.secs, e.cab || {}, e.est, cabE);
      F.segs.forEach(s => { const h = (e.seg || {})[s.k]; if (!h) return; const c = cabE.slice(); c[0] = parseISO(h.fecha) || c[0]; c[4] = h.evaluador || c[4]; etapa(s.t, s.secs, h.cab || {}, h.est, c); });
    } else {
      const s = calSub(e.labor, e.sub); if (!s) return;
      const v1 = {}; s.vars.filter(v => v.unaVez).forEach(v => { const x = (e.unaVez || {})[v.k]; if (!calHay(x)) return; const cv = v.tipo === 'num' ? calValor(v, x) : x;
        v1[col('g:' + v.k, v.t, v.tipo === 'num' ? (v.uc || v.u) : '', true)] = cv !== null && cv !== undefined && cv !== '' ? cv : String(x); });
      const ps = (e.puntos || []).length ? e.puntos : [null];
      ps.forEach((p, i) => { const v = Object.assign({}, v1);
        if (p) s.vars.filter(x => !x.unaVez).forEach(x => { const y = p.v[x.k]; if (!calHay(y)) return; const cv = x.tipo === 'num' ? calValor(x, y) : y;
          v[col('m:' + x.k, x.t, x.tipo === 'num' ? (cv !== null && x.uc ? x.uc : x.u) : '', false)] = cv !== null && cv !== undefined && cv !== '' ? cv : String(y); });
        filas.push({cab: cabE, et: 'Evaluación', sec: p ? 'Punto de muestreo' : '', n: p ? i + 1 : '', v, r: p, pie}); });
    }
  });
  return {cols, filas};
}
function calHojaActividad(nombre, es, rango) {
  const {cols, filas} = calActFilas(es), ks = [...cols.keys()].sort((a, b) => (cols.get(b).ev ? 1 : 0) - (cols.get(a).ev ? 1 : 0)); // primero lo general, luego cada medición
  const tit = k => { const c = cols.get(k); return c.us.size === 1 ? `${c.t} (${[...c.us][0]})` : c.t; };
  const fijas = [['Fecha', 11], ['Lote', 9], ['Hacienda', 20], ['Zona', 12], ['Fiscal de calidad', 20], ['Responsable', 20], ['Etapa', 14], ['Sección', 16], ['Muestra', 9]];
  const fin = [['Latitud', 11, '0.000000'], ['Longitud', 11, '0.000000'], ['Cumplimiento de la evaluación (%)', 14], ['Calificación', 13], ['Evaluación (id)', 16]];
  const enc = fijas.concat(ks.map(k => [tit(k), Math.min(22, Math.max(11, tit(k).length * 0.55 + 4))]), fin);
  const out = [{h: 24, c: [xc(`Control de calidad · ${nombre}`, {b: 1, sz: 15, col: XC.azul}, 8)]},
    {h: 16, c: [xc(subXlsx(`${rango} · ${qtPlTxt(es.length, 'evaluación', 'evaluaciones')} en ${qtPlTxt(new Set(es.map(e => e.cod)).size, 'lote', 'lotes')} · ${qtPlTxt(filas.length, 'fila', 'filas')}: una por muestra, estación o punto`), {i: 1, sz: 9.5, col: XC.gris}, 12)]}, {h: 6, c: []},
    {h: 44, c: enc.map(c => xc(c[0], rpTh()))}];
  filas.forEach((f, i) => { const d = f.cab.concat([f.et, f.sec, f.n], ks.map(k => k in f.v ? f.v[k] : ''), [f.r && f.r.lat ? f.r.lat : '', f.r && f.r.lng ? f.r.lng : '', f.pie.pct, f.pie.res, f.pie.id]);
    out.push({c: d.map((v, k) => xc(v, rpTd(i, Object.assign({v: 't'}, v instanceof Date ? {fmt: 'dd/mm/yyyy'} : enc[k][2] && typeof v === 'number' ? {fmt: enc[k][2]} : {},
      k === d.length - 2 && v === 'Malo' ? {col: XC.mal, b: 1} : {}))))}); });
  return {nombre, cols: enc.map(c => c[1]), filas: out, congelar: 4, filtro: [4, enc.length - 1, Math.max(4, 4 + filas.length)], repetir: 4};
}
const qtPlTxt = (n, uno, varios) => `${nf0.format(n)} ${n === 1 ? uno : varios}`;

/* ── Tableros para decidir: uno general y uno por labor, con zona, lote y fiscal para elegir en una lista.
   Todo va con fórmulas sobre los datos del mismo archivo (se recalcula al elegir) y con su valor ya calculado
   para «todas», así se ve bien aunque el programa no recalcule (vista previa de WhatsApp o del correo). */
const xq = n => `'${String(n).replace(/'/g, "''")}'`, xs = t => `"${String(t).replace(/"/g, '""')}"`;
const xProm = a => { const n = a.filter(x => typeof x === 'number'); return n.length ? n.reduce((p, x) => p + x, 0) / n.length : '—'; };
/* Indicadores de una evaluación: [{t, u, meta, val (número o ''), ok (1/0 en las fichas; fracción de mediciones en las labores; '' sin parámetro)}] */
function calEvInd(e) {
  if (e.fmt) {
    const F = FICHAS[e.fmt] || {segs: []}, R = fichaRes(e), vistos = new Set(), out = [];
    R.ind.forEach(x => { if (x.val === null || x.val === undefined || x.val === '') return; const t = (x.seg ? ((F.segs.find(s => s.k === x.seg) || {}).t || 'Seguimiento') + ' · ' : '') + x.t; if (vistos.has(t)) return; vistos.add(t);
      out.push({t, u: x.u || '', meta: x.meta || '', val: typeof x.val === 'number' && !x.txt && isFinite(x.val) ? calRed(x.val) : '', ok: indConPar(x) ? (x.kpi ? 1 : 0) : ''}); });
    return out;
  }
  const s = calSub(e.labor, e.sub); if (!s) return [];
  return s.vars.map(v => { const xs0 = (v.unaVez ? [(e.unaVez || {})[v.k]] : (e.puntos || []).map(p => p.v[v.k])).filter(x => calValor(v, x) !== null); if (!xs0.length) return null;
    const cs = xs0.map(x => calCumple(v, x)).filter(c => c !== null), nums = v.tipo === 'num' ? xs0.map(x => calValor(v, x)).filter(x => typeof x === 'number') : [];
    return {t: v.t, u: v.tipo === 'num' ? (v.uc || v.u || '') : '', meta: metaTxt(v) || '', val: nums.length ? calRed(nums.reduce((a, x) => a + x, 0) / nums.length) : '', ok: cs.length ? cs.filter(Boolean).length / cs.length : ''}; }).filter(Boolean);
}
function calEvFila(e) {
  const R = e.fmt ? fichaRes(e) : calificar(e);
  return {e, fecha: parseISO(e.fecha) || '', f: e.fecha || '', cod: String(e.cod || ''), hac: e.hac || '', zona: e.zona || 'Sin zona', fis: (e.evaluador || '').trim() || 'Sin nombre', resp: e.contratista || '',
    act: calActNom(e), pct: R.pct === null || R.pct === undefined ? '' : calRed(R.pct), res: R.res || 'Sin calificar', ind: calEvInd(e), id: e.id, ficha: !!e.fmt};
}
const XS = {
  tit: {b: 1, sz: 16, col: XC.azul}, sub: {i: 1, sz: 9.5, col: XC.gris}, sec: {b: 1, sz: 12, col: XC.azul, bd: 'b', bdc: XC.azul},
  selL: {b: 1, sz: 10, col: XC.gris, h: 'r'}, sel: {b: 1, sz: 11, col: XC.azul, bg: 'FFF6D6', bd: 'tblr', bdc: 'C9A227', h: 'c'}, ayu: {i: 1, sz: 8.5, col: XC.gris, wrap: 1},
  kL: {b: 1, sz: 8.5, col: XC.gris, bg: XC.suave, bd: 'tlr'}, kV: {b: 1, sz: 22, col: XC.azul, bg: XC.suave, bd: 'lr', h: 'l'}, kS: {sz: 8.5, col: XC.gris, bg: XC.suave, bd: 'blr', wrap: 1, v: 't'}
};
const xFila = (out, h, cs) => { out.push({h, c: cs}); return out.length; };
const xKpi = (L, V, S, span) => [[xc(L, XS.kL, span)], [Object.assign(xc(V.v, Object.assign({}, XS.kV, V.fmt ? {fmt: V.fmt} : {}, V.sz ? {sz: V.sz} : {}, V.wrap ? {wrap: 1, v: 't'} : {}), span), {f: V.f})], [Object.assign(xc(S.v, XS.kS, span), {f: S.f})]];
function xKpis(out, ks) { // ks: [{L, V, S, span}]: tres filas de tarjetas
  const r = [0, 1, 2].map(k => ks.flatMap(x => xKpi(x.L, x.V, x.S, x.span)[k]));
  xFila(out, 18, r[0]); xFila(out, 36, r[1]); xFila(out, 28, r[2]);
}
const xTd = (i, x) => rpTd(i, Object.assign({v: 't'}, x || {}));
/* Tablero de una labor (ficha o labor de puntos). */
function calTableroAct(g, rango, hoja, listaZ, listaL) {
  const ev = g.ev, n = ev.length;
  // Indicadores de la labor, en el orden en que salen; los «principales» (numéricos y más medidos) van en las tablas por zona y por lote
  const indM = new Map(); ev.forEach(x => x.ind.forEach(d => { let m = indM.get(d.t); if (!m) indM.set(d.t, m = {t: d.t, u: d.u, meta: d.meta, n: 0, num: 0, par: false}); m.n++; if (typeof d.val === 'number') m.num++; if (d.ok !== '') m.par = true; }));
  const inds = [...indM.values()], N = inds.length, top = inds.filter(m => m.num >= Math.max(1, m.n / 2)).sort((a, b) => (b.par - a.par) || b.n - a.n).slice(0, 3);
  inds.sort((a, b) => (b.par - a.par)); // primero los que tienen parámetro
  const vOf = (x, t) => { const d = x.ind.find(y => y.t === t); return d ? d.val : ''; }, okOf = (x, t) => { const d = x.ind.find(y => y.t === t); return d ? d.ok : ''; };
  const zonas = [...new Set(ev.map(x => x.zona))].sort((a, b) => a.localeCompare(b, 'es'));
  const lotes = [...new Set(ev.map(x => x.cod))].map(cod => { const xs0 = ev.filter(x => x.cod === cod).sort((a, b) => a.f.localeCompare(b.f)), u = xs0[xs0.length - 1];
    return {cod, zona: u.zona, hac: u.hac, xs: xs0, ult: u, p: xProm(xs0.map(x => x.pct))}; })
    .sort((a, b) => (typeof a.p === 'number' ? a.p : 999) - (typeof b.p === 'number' ? b.p : 999) || a.cod.localeCompare(b.cod, 'es', {numeric: true}));
  const P = Math.max(1, N), Z = zonas.length, L = lotes.length;
  const pr1 = 12, pr2 = pr1 + P - 1, zt = pr2 + 2, z1 = zt + 2, z2 = z1 + Z - 1, lt = z2 + 2, l1 = lt + 2, l2 = l1 + L - 1, bt = l2 + 2, b1 = bt + 2, b2 = b1 + n - 1;
  const cV = k => xlCol(8 + k), cOk = k => xlCol(8 + N + k), cId = xlCol(8 + 2 * N), R = c => `$${c}$${b1}:$${c}$${b2}`;
  const cZ = 'IF($B$4="(Todas)","*",$B$4)', cL = 'IF($E$4="(Todos)","*",""&$E$4)', fil = `${R('D')},${cZ},${R('B')},${cL}`;
  const out = [], tU = m => m.u ? `${m.t} (${m.u})` : m.t;
  xFila(out, 26, [xc(`Tablero · ${g.nom}`, XS.tit, 8)]);
  xFila(out, 16, [xc(subXlsx(`${rango} · ${qtPlTxt(n, 'evaluación', 'evaluaciones')} en ${qtPlTxt(L, 'lote', 'lotes')} · ${qtPlTxt(new Set(ev.map(x => x.fis)).size, 'fiscal', 'fiscales')}`), XS.sub, 10)]);
  xFila(out, 8, []);
  xFila(out, 24, [xc('Zona', XS.selL), xc('(Todas)', XS.sel, 2), xc('Lote', XS.selL), xc('(Todos)', XS.sel, 2), xc('Elija la zona o el lote en la lista (celda amarilla): las cifras y los parámetros se recalculan.', XS.ayu, 4)]);
  xFila(out, 8, []);
  const malas = ev.filter(x => x.res === 'Malo').length, pG = xProm(ev.map(x => x.pct));
  // % que cumple de cada parámetro, con todo: para el «que más falla» ya calculado
  const pcts = inds.map(m => xProm(ev.map(x => okOf(x, m.t)))), conP = pcts.map((p, k) => [p, k]).filter(([p]) => typeof p === 'number'), peor = conP.length ? conP.reduce((a, b) => b[0] < a[0] ? b : a) : null;
  const rF = `$F$${pr1}:$F$${pr2}`;
  xKpis(out, [
    {L: 'Evaluaciones', V: {v: n, f: `COUNTIFS(${fil})`, fmt: '#,##0'}, S: {v: `${qtPlTxt(L, 'lote', 'lotes')} en total`}, span: 1},
    {L: 'Cumplimiento promedio', V: {v: typeof pG === 'number' ? calRed(pG) : '—', f: `IFERROR(AVERAGEIFS(${R('G')},${fil}),"—")`, fmt: '0.0"%"'}, S: {v: 'Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %'}, span: 2},
    {L: 'Evaluaciones malas', V: {v: malas, f: `COUNTIFS(${fil},${R('H')},"Malo")`, fmt: '#,##0'}, S: {v: n ? `${Math.round(malas / n * 100)}% de las evaluaciones` : '', f: `IFERROR(TEXT(D7/A7,"0%")&" de las evaluaciones","")`}, span: 2},
    {L: 'Parámetro que más falla', V: {v: !peor ? '—' : peor[0] >= 1 ? 'Todos cumplen' : inds[peor[1]].t, f: `IF(COUNT(${rF})=0,"—",IF(MIN(${rF})>=1,"Todos cumplen",INDEX($A$${pr1}:$A$${pr2},MATCH(MIN(${rF}),${rF},0))))`, sz: 12, wrap: 1},
      S: {v: peor ? `${Math.round(peor[0] * 100)}% ${g.ficha ? 'de las evaluaciones cumple' : 'de las mediciones dentro de la meta'}` : '', f: `IF(COUNT(${rF})=0,"",TEXT(MIN(${rF}),"0%")&${xs(g.ficha ? ' de las evaluaciones cumple' : ' de las mediciones dentro de la meta')})`}, span: 3}]);
  xFila(out, 8, []);
  xFila(out, 22, [xc('Parámetros · según la zona y el lote elegidos', XS.sec, 8)]);
  xFila(out, 32, ['Parámetro', 'Meta', 'Promedio', 'Unidad', 'Evaluaciones medidas', g.ficha ? '% de evaluaciones que cumple' : '% de mediciones dentro de la meta'].map(t => xc(t, rpTh())));
  if (!N) xFila(out, 18, [xc('Esta labor no tiene parámetros calculados en el período.', xTd(0, {i: 1, col: XC.gris}), 6)]);
  inds.forEach((m, k) => { const vs = ev.map(x => vOf(x, m.t)), pm = xProm(vs);
    xFila(out, m.t.length > 30 ? 30 : 18, [xc(m.t, xTd(k, {b: 1, wrap: 1})), xc(m.meta || '—', xTd(k, {sz: 9})),
      Object.assign(xc(m.num ? (typeof pm === 'number' ? calRed(pm) : '—') : '—', xTd(k, {fmt: '#,##0.0#', h: 'r'})), m.num ? {f: `IFERROR(AVERAGEIFS(${R(cV(k))},${fil}),"—")`} : {}), xc(m.u || '', xTd(k, {sz: 9})),
      Object.assign(xc(ev.filter(x => (m.num ? vOf : okOf)(x, m.t) !== '').length, xTd(k, {fmt: '#,##0', h: 'c'})), {f: m.num ? `COUNTIFS(${fil},${R(cV(k))},"<>")` : `COUNTIFS(${fil},${R(cOk(k))},"<>")`}),
      Object.assign(xc(typeof pcts[k] === 'number' ? pcts[k] : '—', xTd(k, {fmt: '0%', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R(cOk(k))},${fil}),"—")`})]); });
  xFila(out, 8, []);
  xFila(out, 22, [xc('Por zona', XS.sec, 8)]);
  xFila(out, 44, ['Zona', 'Evaluaciones', 'Cumplimiento promedio (%)', 'Malas'].concat(top.map(tU)).map(t => xc(t, rpTh())));
  zonas.forEach((z, i) => { const xs0 = ev.filter(x => x.zona === z), r = z1 + i, cz = `${R('D')},$A$${r}`;
    xFila(out, 18, [xc(z, xTd(i, {b: 1})), Object.assign(xc(xs0.length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cz})`}),
      Object.assign(xc(typeof xProm(xs0.map(x => x.pct)) === 'number' ? calRed(xProm(xs0.map(x => x.pct))) : '—', xTd(i, {fmt: '0.0', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R('G')},${cz}),"—")`}),
      Object.assign(xc(xs0.filter(x => x.res === 'Malo').length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cz},${R('H')},"Malo")`})]
      .concat(top.map(m => { const k = inds.indexOf(m), p = xProm(xs0.map(x => vOf(x, m.t))); return Object.assign(xc(typeof p === 'number' ? calRed(p) : '—', xTd(i, {fmt: '#,##0.0#', h: 'r'})), {f: `IFERROR(AVERAGEIFS(${R(cV(k))},${cz}),"—")`}); }))); });
  xFila(out, 8, []);
  xFila(out, 22, [xc('Por lote · los de menor cumplimiento primero', XS.sec, 8)]);
  xFila(out, 44, ['Lote', 'Zona', 'Hacienda', 'Evaluaciones', 'Cumplimiento promedio (%)', 'Malas', 'Última evaluación', 'Último fiscal'].concat(top.map(tU)).map(t => xc(t, rpTh())));
  lotes.forEach((l, i) => { const r = l1 + i, cl = `${R('B')},""&$A$${r}`;
    xFila(out, 18, [xc(l.cod, xTd(i, {b: 1})), xc(l.zona, xTd(i)), xc(l.hac, xTd(i)), Object.assign(xc(l.xs.length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cl})`}),
      Object.assign(xc(typeof l.p === 'number' ? calRed(l.p) : '—', xTd(i, {fmt: '0.0', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R('G')},${cl}),"—")`}),
      Object.assign(xc(l.xs.filter(x => x.res === 'Malo').length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cl},${R('H')},"Malo")`}),
      xc(l.ult.fecha, xTd(i, {fmt: 'dd/mm/yyyy'})), xc(l.ult.fis, xTd(i))]
      .concat(top.map(m => { const k = inds.indexOf(m), p = xProm(l.xs.map(x => vOf(x, m.t))); return Object.assign(xc(typeof p === 'number' ? calRed(p) : '—', xTd(i, {fmt: '#,##0.0#', h: 'r'})), {f: `IFERROR(AVERAGEIFS(${R(cV(k))},${cl}),"—")`}); }))); });
  xFila(out, 8, []);
  xFila(out, 22, [xc('Detalle por evaluación · use las flechas del encabezado para filtrar u ordenar', XS.sec, 8)]);
  const hb = ['Fecha', 'Lote', 'Hacienda', 'Zona', 'Fiscal de calidad', 'Responsable', 'Cumplimiento (%)', 'Calificación'].concat(inds.map(tU), inds.map(m => `¿Cumple? ${m.t}`), ['Evaluación (id)']);
  xFila(out, 44, hb.map(t => xc(t, rpTh())));
  ev.slice().sort((a, b) => a.f.localeCompare(b.f) || a.cod.localeCompare(b.cod, 'es', {numeric: true})).forEach((x, i) => xFila(out, 17, [xc(x.fecha, xTd(i, {fmt: 'dd/mm/yyyy'})), xc(x.cod, xTd(i)), xc(x.hac, xTd(i)), xc(x.zona, xTd(i)), xc(x.fis, xTd(i)), xc(x.resp, xTd(i)),
    xc(x.pct, xTd(i, {fmt: '0.0'})), xc(x.res, xTd(i))].concat(inds.map(m => xc(vOf(x, m.t), xTd(i, {fmt: '#,##0.0#'}))), inds.map(m => xc(okOf(x, m.t), xTd(i, {fmt: g.ficha ? '"Sí";"Sí";"No"' : '0%', h: 'c'}))), [xc(x.id, xTd(i, {sz: 8.5, col: XC.gris}))])));
  const nc = hb.length, cols = [30, 16, 18, 13, 16, 16, 13, 13].concat(inds.map(() => 13), inds.map(() => 10), [15]);
  const cond = [{ref: 'B7', tipo: 'nivel'}, {ref: `F${pr1}:F${pr2}`, tipo: 'nivel', escala: 1}, {ref: `B${z1}:B${z2}`, tipo: 'barra'}, {ref: `C${z1}:C${z2}`, tipo: 'nivel'},
    {ref: `A${z1}:A${z2}`, tipo: 'expr', f: `$A${z1}=$B$4`, dxf: {bg: 'FFF6D6', b: 1}}, {ref: `D${l1}:D${l2}`, tipo: 'barra'}, {ref: `E${l1}:E${l2}`, tipo: 'nivel'},
    {ref: `A${l1}:${xlCol(Math.max(7, 7 + top.length))}${l2}`, tipo: 'expr', f: `AND($B$4<>"(Todas)",$B${l1}<>$B$4)`, dxf: {col: 'B4BCC4'}}, {ref: `G${b1}:G${b2}`, tipo: 'nivel'},
    {ref: `H${b1}:H${b2}`, tipo: 'expr', f: `$H${b1}="Malo"`, dxf: {col: XC.mal, b: 1}}]
    .concat(inds.map((m, k) => ({ref: `${cV(k)}${b1}:${cV(k)}${b2}`, tipo: 'expr', f: `AND(ISNUMBER(${cOk(k)}${b1}),${cOk(k)}${b1}<1)`, dxf: {col: XC.mal, b: 1}})));
  return {nombre: hoja, cols, filas: out, tab: XC.azul, cond, validar: [{ref: 'B4', lista: listaZ, tit: 'Zona', msg: 'Elija una zona o (Todas)'}, {ref: 'E4', lista: listaL, tit: 'Lote', msg: 'Elija un lote o (Todos)'}],
    filtro: [b1 - 1, nc - 1, b2], logo: null};
}
/* Tablero general: todas las labores, por zona y por fiscal; lee la hoja «Resumen». */
function calTableroGeneral(evs, grupos, rango, rs1, listaZ, listaF) {
  const n = evs.length, rs2 = rs1 + Math.max(1, n) - 1, R = c => `Resumen!$${c}$${rs1}:$${c}$${rs2}`;
  const cZ = 'IF($B$4="(Todas)","*",$B$4)', cF = 'IF($E$4="(Todos)","*",$E$4)', fil = `${R('D')},${cZ},${R('H')},${cF}`;
  const zonas = [...new Set(evs.map(x => x.zona))].sort((a, b) => a.localeCompare(b, 'es')), fis = [...new Set(evs.map(x => x.fis))].sort((a, b) => a.localeCompare(b, 'es'));
  const out = [], A = grupos.length, pG = xProm(evs.map(x => x.pct)), cnt = r => evs.filter(x => x.res === r).length;
  xFila(out, 26, [xc('Tablero general · Control de calidad', XS.tit, 8)]);
  xFila(out, 16, [xc(subXlsx(`${rango} · ${qtPlTxt(n, 'evaluación', 'evaluaciones')} · ${qtPlTxt(A, 'labor', 'labores')} · ${qtPlTxt(fis.length, 'fiscal', 'fiscales')}`), XS.sub, 10)]);
  xFila(out, 8, []);
  xFila(out, 24, [xc('Zona', XS.selL), xc('(Todas)', XS.sel, 2), xc('Fiscal', XS.selL), xc('(Todos)', XS.sel, 2), xc('Elija la zona o el fiscal en la lista (celda amarilla). Cada labor tiene su propio tablero en la pestaña con su nombre.', XS.ayu, 4)]);
  xFila(out, 8, []);
  xKpis(out, [
    {L: 'Evaluaciones', V: {v: n, f: `COUNTIFS(${fil})`, fmt: '#,##0'}, S: {v: `${qtPlTxt(new Set(evs.map(x => x.cod)).size, 'lote', 'lotes')} en total`}, span: 1},
    {L: 'Cumplimiento promedio', V: {v: typeof pG === 'number' ? calRed(pG) : '—', f: `IFERROR(AVERAGEIFS(${R('K')},${fil}),"—")`, fmt: '0.0"%"'}, S: {v: 'Bueno ≥ 90 % · Regular 75–89 % · Malo < 75 %'}, span: 2},
    {L: 'Buenas', V: {v: cnt('Bueno'), f: `COUNTIFS(${fil},${R('L')},"Bueno")`, fmt: '#,##0'}, S: {v: n ? `${Math.round(cnt('Bueno') / n * 100)}% de las evaluaciones` : '', f: `IFERROR(TEXT(D7/A7,"0%")&" de las evaluaciones","")`}, span: 2},
    {L: 'Malas', V: {v: cnt('Malo'), f: `COUNTIFS(${fil},${R('L')},"Malo")`, fmt: '#,##0'}, S: {v: n ? `${Math.round(cnt('Malo') / n * 100)}% de las evaluaciones` : '', f: `IFERROR(TEXT(F7/A7,"0%")&" de las evaluaciones","")`}, span: 2}]);
  xFila(out, 8, []);
  xFila(out, 22, [xc('Por labor · según la zona y el fiscal elegidos', XS.sec, 8)]);
  const a1 = out.length + 2;
  xFila(out, 30, ['Labor', 'Evaluaciones', 'Cumplimiento promedio (%)', 'Buenas', 'Regulares', 'Malas', '% malas', 'Tablero'].map(t => xc(t, rpTh())));
  grupos.forEach((g, i) => { const r = a1 + i, ca = `${fil},${R('E')},${xs(g.nom)}`, xs0 = g.ev, p = xProm(xs0.map(x => x.pct)), m = xs0.filter(x => x.res === 'Malo').length;
    xFila(out, 18, [xc(g.nom, xTd(i, {b: 1})), Object.assign(xc(xs0.length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${ca})`}),
      Object.assign(xc(typeof p === 'number' ? calRed(p) : '—', xTd(i, {fmt: '0.0', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R('K')},${ca}),"—")`}),
      Object.assign(xc(xs0.filter(x => x.res === 'Bueno').length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${ca},${R('L')},"Bueno")`}),
      Object.assign(xc(xs0.filter(x => x.res === 'Regular').length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${ca},${R('L')},"Regular")`}),
      Object.assign(xc(m, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${ca},${R('L')},"Malo")`}),
      Object.assign(xc(xs0.length ? m / xs0.length : '—', xTd(i, {fmt: '0%', h: 'r'})), {f: `IFERROR(F${r}/B${r},"—")`}),
      Object.assign(xc('Ver tablero ›', xTd(i, {col: '1F5FBF', b: 1})), {f: `HYPERLINK("#${xq(g.hoja).replace(/"/g, '""')}!A1","Ver tablero ›")`})]); });
  const a2 = a1 + A - 1;
  xFila(out, 8, []);
  xFila(out, 22, [xc('Cumplimiento promedio (%) por zona y labor · según el fiscal elegido', XS.sec, 8)]);
  const m1 = out.length + 2;
  xFila(out, 30, ['Zona'].concat(grupos.map(g => g.nom), ['Todas las labores']).map(t => xc(t, rpTh())));
  zonas.forEach((z, i) => { const r = m1 + i, xz = evs.filter(x => x.zona === z);
    xFila(out, 18, [xc(z, xTd(i, {b: 1}))].concat(grupos.map(g => { const p = xProm(xz.filter(x => x.act === g.nom).map(x => x.pct)); return Object.assign(xc(typeof p === 'number' ? calRed(p) : '', xTd(i, {fmt: '0.0', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R('K')},${R('D')},$A${r},${R('H')},${cF},${R('E')},${xs(g.nom)}),"")`}); }),
      [Object.assign(xc(typeof xProm(xz.map(x => x.pct)) === 'number' ? calRed(xProm(xz.map(x => x.pct))) : '', xTd(i, {fmt: '0.0', h: 'c', b: 1})), {f: `IFERROR(AVERAGEIFS(${R('K')},${R('D')},$A${r},${R('H')},${cF}),"")`})])); });
  const m2 = m1 + zonas.length - 1;
  xFila(out, 8, []);
  xFila(out, 22, [xc('Por fiscal de calidad · según la zona elegida', XS.sec, 8)]);
  const f1 = out.length + 2;
  xFila(out, 30, ['Fiscal de calidad', 'Evaluaciones', 'Cumplimiento promedio (%)', 'Malas', 'Lotes', 'Última evaluación'].map(t => xc(t, rpTh())));
  fis.forEach((f, i) => { const r = f1 + i, xf = evs.filter(x => x.fis === f), cf = `${R('H')},$A$${r},${R('D')},${cZ}`, p = xProm(xf.map(x => x.pct)), ult = xf.map(x => x.f).sort().pop();
    xFila(out, 18, [xc(f, xTd(i, {b: 1})), Object.assign(xc(xf.length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cf})`}),
      Object.assign(xc(typeof p === 'number' ? calRed(p) : '—', xTd(i, {fmt: '0.0', h: 'c'})), {f: `IFERROR(AVERAGEIFS(${R('K')},${cf}),"—")`}),
      Object.assign(xc(xf.filter(x => x.res === 'Malo').length, xTd(i, {fmt: '#,##0', h: 'c'})), {f: `COUNTIFS(${cf},${R('L')},"Malo")`}),
      xc(new Set(xf.map(x => x.cod)).size, xTd(i, {fmt: '#,##0', h: 'c'})), xc(parseISO(ult) || '', xTd(i, {fmt: 'dd/mm/yyyy'}))]); });
  const f2 = f1 + fis.length - 1, ancho = Math.max(8, A + 2);
  const cond = [{ref: 'B7', tipo: 'nivel'}, {ref: `B${a1}:B${a2}`, tipo: 'barra'}, {ref: `C${a1}:C${a2}`, tipo: 'nivel'}, {ref: `F${a1}:F${a2}`, tipo: 'expr', f: `F${a1}>0`, dxf: {col: XC.mal, b: 1}},
    {ref: `B${m1}:${xlCol(A + 1)}${m2}`, tipo: 'nivel'}, {ref: `B${f1}:B${f2}`, tipo: 'barra'}, {ref: `C${f1}:C${f2}`, tipo: 'nivel'}];
  return {nombre: 'Tablero general', cols: [26].concat(Array.from({length: ancho - 1}, (_, k) => k < A + 1 ? 15 : 13)), filas: out, tab: XC.verde, cond,
    validar: [{ref: 'B4', lista: listaZ, tit: 'Zona', msg: 'Elija una zona o (Todas)'}, {ref: 'E4', lista: listaF, tit: 'Fiscal', msg: 'Elija un fiscal o (Todos)'}]};
}
function calHojaResumen(evs, rango, grupos) {
  const cols = [['Fecha', 11], ['Lote', 9], ['Hacienda', 20], ['Zona', 14], ['Labor', 22], ['Detalle', 22], ['Formato', 15], ['Fiscal de calidad', 20], ['Responsable', 22], ['Muestras', 10], ['Cumplimiento (%)', 13], ['Calificación', 13], ['Observaciones', 34], ['Evaluación (id)', 16]];
  const out = [{h: 24, c: [xc('Control de calidad · resumen de evaluaciones', {b: 1, sz: 15, col: XC.azul}, 8)]},
    {h: 16, c: [xc(subXlsx(`${rango} · ${qtPlTxt(evs.length, 'evaluación', 'evaluaciones')} · una fila por evaluación`), {i: 1, sz: 9.5, col: XC.gris}, 12)]},
    {h: 16, c: [xc('Labores: ' + grupos.map(g => `${g.nom} (${nf0.format(g.ev.length)})`).join(' · '), {sz: 9.5, col: XC.gris}, 12)]}, {h: 6, c: []},
    {h: 30, c: cols.map(c => xc(c[0], rpTh()))}];
  evs.forEach((x, i) => { const e = x.e, F = FICHAS[e.fmt], a = calAvance(e);
    const d = [x.fecha, x.cod, x.hac, x.zona, x.act, calNom(e), F ? F.cod : '', x.fis, x.resp, a ? a[0] : '', x.pct, x.res, e.obs || '', e.id];
    out.push({c: d.map((v, k) => xc(v, rpTd(i, Object.assign({v: 't'}, v instanceof Date ? {fmt: 'dd/mm/yyyy'} : {}, k === 10 ? {fmt: '0.0'} : {}, k === 11 && v === 'Malo' ? {col: XC.mal, b: 1} : {}, k === 12 ? {wrap: 1} : {}))))}); });
  return {nombre: 'Resumen', cols: cols.map(c => c[1]), filas: out, congelar: 5, filtro: [5, cols.length - 1, Math.max(5, 5 + evs.length)], repetir: 5, tab: XC.gris};
}
/* El libro completo: Tablero general, un tablero por labor, Resumen, los datos de cada labor, Datos base y las listas (oculta). */
async function calLibroBase(es, rango) {
  const evs = es.map(calEvFila).sort((a, b) => a.f.localeCompare(b.f) || a.cod.localeCompare(b.cod, 'es', {numeric: true}));
  const usados = new Set(['tablero general', 'resumen', 'datos base', 'listas']), g = new Map();
  evs.forEach(x => { const k = calActClave(x.e); if (!g.has(k)) g.set(k, {nom: x.act, ficha: x.ficha, ev: []}); g.get(k).ev.push(x); });
  const grupos = [...g.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'es'));
  grupos.forEach(x => { x.hoja = calHojaNombre(x.nom, usados); });
  grupos.forEach(x => { const d = 'Datos · ' + x.nom; x.hojaD = calHojaNombre(d.length > 31 ? d.slice(0, 30).trim() + '.' : d, usados); });
  // Listas para elegir (hoja oculta): zonas y fiscales de todo, y zonas y lotes de cada labor
  const colL = [], lista = (vals, todo) => { const c = colL.length; colL.push([todo].concat(vals)); return `Listas!$${xlCol(c)}$1:$${xlCol(c)}$${vals.length + 1}`; };
  const uniq = (xs0, f) => [...new Set(xs0.map(f))].sort((a, b) => a.localeCompare(b, 'es', {numeric: true}));
  const lZ = lista(uniq(evs, x => x.zona), '(Todas)'), lF = lista(uniq(evs, x => x.fis), '(Todos)');
  const tabs = grupos.map(x => calTableroAct(x, rango, x.hoja, lista(uniq(x.ev, y => y.zona), '(Todas)'), lista(uniq(x.ev, y => y.cod), '(Todos)')));
  const nL = Math.max(...colL.map(c => c.length)), listas = {nombre: 'Listas', oculta: true, cols: colL.map(() => 18), filas: Array.from({length: nL}, (_, i) => ({c: colL.map(c => xc(i < c.length ? c[i] : '', {v: 't'}))}))};
  return xlsxPro([calTableroGeneral(evs, grupos, rango, 6, lZ, lF)].concat(tabs, [calHojaResumen(evs, rango, grupos)], grupos.map(x => Object.assign(calHojaActividad(x.hojaD, x.ev.map(y => y.e), rango), {tab: XC.linea})), [calHojaBase(es), listas]), await calLogo());
}
/* ── Ventana para bajar la base de datos: rango de fechas y labor. linea: de todos los teléfonos (tablero en línea). ── */
const CB_RANGOS = [['mes', 'Este mes'], ['ant', 'Mes pasado'], ['30', 'Últimos 30 días'], ['zafra', 'Zafra'], ['todo', 'Todo']];
function calBaseRango(k, base) {
  const h = new Date(), f = fechaLocalTxt, hoy = f(h);
  if (k === 'mes') return [f(new Date(h.getFullYear(), h.getMonth(), 1)), hoy];
  if (k === 'ant') return [f(new Date(h.getFullYear(), h.getMonth() - 1, 1)), f(new Date(h.getFullYear(), h.getMonth(), 0))];
  if (k === '30') return [f(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 29)), hoy];
  if (k === 'zafra') return [f(new Date(h.getMonth() >= 10 ? h.getFullYear() : h.getFullYear() - 1, 10, 1)), hoy]; // la zafra empieza el 1 de noviembre
  const fs = base.map(e => e.fecha).filter(Boolean).sort(); return [fs[0] || hoy, fs.length && fs[fs.length - 1] > hoy ? fs[fs.length - 1] : hoy];
}
const CB_MAX = 2000;
function calBaseDialogo(linea) {
  if (calRepOcupado()) return;
  const lim = !linea && typeof alcanceActivo === 'function' && alcanceActivo();
  const base = linea ? (typeof qtTodas === 'function' ? qtTodas() : []) : calTodas().filter(e => !lim || LOTES[e.cod]);
  if (!base.length) return toast(linea ? 'Todavía no se ha bajado ninguna evaluación del tablero en línea.' : 'Todavía no hay evaluaciones en este teléfono.');
  const [d0, h0] = calBaseRango('mes', base);
  abrirHoja('Base de datos y tableros', `<p class="nota">Un solo Excel con el <b>tablero general</b>, un <b>tablero por labor</b> (con zona y lote para elegir en una lista), el resumen y <b>todas las mediciones</b> de cada labor.
      ${linea ? 'Trae las evaluaciones de <b>todos los teléfonos</b>.' : 'Trae las evaluaciones guardadas en <b>este teléfono</b>. Las de todos los fiscales juntas están en «Tablero en línea».'}</p>
    <div class="qt-chips" id="cbRangos" role="group" aria-label="Período">${CB_RANGOS.map(([k, t]) => `<button type="button" data-cbr="${k}" class="${k === 'mes' ? 'activo' : ''}" aria-pressed="${k === 'mes'}">${t}</button>`).join('')}</div>
    <div class="q-fil"><label><span>Desde</span><input type="date" id="cbDesde" value="${d0}"></label><label><span>Hasta</span><input type="date" id="cbHasta" value="${h0}"></label></div>
    <div class="q-fil"><label><span>Labor</span><select id="cbLab"><option value="">Todas las labores · una pestaña por labor</option>${CAL_TIPOS.map(L => `<option value="${L.k}">${esc(L.t)}</option>`).join('')}</select></label></div>
    <p class="pie" id="cbCuenta" aria-live="polite"></p>
    <button type="button" class="btn pri ancho" id="cbBajar">${ico('download')} Descargar Excel</button>`);
  const sel = () => { const d = $('cbDesde').value, h = $('cbHasta').value, L = $('cbLab').value;
    return {d, h, L, mal: !!(d && h && d > h), es: base.filter(e => e.fecha && (!d || e.fecha >= d) && (!h || e.fecha <= h) && (!L || calTipo(e) === L))}; };
  const cuenta = () => { const s = sel(), n = s.es.length;
    $('cbCuenta').textContent = s.mal ? 'La fecha «desde» es posterior a «hasta».' : !n ? 'No hay evaluaciones en ese rango.'
      : `${qtPlTxt(n, 'evaluación', 'evaluaciones')} de ${qtPlTxt(new Set(s.es.map(e => e.cod)).size, 'lote', 'lotes')} · ${qtPlTxt(new Set(s.es.map(e => (e.evaluador || '').trim() || 'Sin nombre')).size, 'fiscal', 'fiscales')}${n > CB_MAX ? ` · son más de ${nf0.format(CB_MAX)}: acorte el rango` : ''}`;
    $('cbBajar').disabled = s.mal || !n || n > CB_MAX; };
  const marcar = k => document.querySelectorAll('#cbRangos [data-cbr]').forEach(b => { const on = b.dataset.cbr === k; b.classList.toggle('activo', on); b.setAttribute('aria-pressed', on); });
  $('cbRangos').onclick = ev => { const b = ev.target.closest('[data-cbr]'); if (!b) return; const [d, h] = calBaseRango(b.dataset.cbr, base); $('cbDesde').value = d; $('cbHasta').value = h; marcar(b.dataset.cbr); cuenta(); };
  ['cbDesde', 'cbHasta'].forEach(id => { $(id).oninput = () => { marcar(''); cuenta(); }; });
  $('cbLab').onchange = cuenta; cuenta();
  $('cbBajar').onclick = ev => { const s = sel(); if (s.mal || !s.es.length || s.es.length > CB_MAX || calRepOcupado()) return;
    const L = calTipoDef(s.L), [m0, m1] = calBaseRango('todo', s.es), d = s.d || m0, h = s.h || m1;
    const rango = `Del ${fechaCorta(d)} al ${fechaCorta(h)}${L ? ' · ' + L.t : ''} · ${linea ? 'todos los teléfonos' : 'este teléfono'}`;
    return calConEspera(ev.currentTarget, async () => {
      let es = s.es;
      if (linea) { if (!navigator.onLine) throw new Error('sin internet: la base de datos en línea necesita bajar las evaluaciones completas');
        es = await qtDetalles(es); if (!es.length) throw new Error('no se pudieron bajar las evaluaciones'); }
      const libro = await calLibroBase(es.slice().sort(calOrden), rango);
      descargarBlob(`calidad_base_${d}_a_${h}${L ? '_' + L.k : ''}.xlsx`, libro); cerrarHoja();
      toast(`Base de datos generada: ${qtPlTxt(es.length, 'evaluación', 'evaluaciones')}${linea && es.length < s.es.length ? ` de ${nf0.format(s.es.length)} (las demás son de otra versión de la app)` : ''}. Abra la pestaña «Tablero general».`, {tipo: es.length < s.es.length ? 'mal' : 'bien'});
    }); };
}
let _calLogo;
async function calLogo() {
  if (_calLogo !== undefined) return _calLogo;
  try { const r = await fetch('./assets/logo_casur.png'); _calLogo = r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch (_) { return null; }
  return _calLogo;
}
/* Informe del período filtrado. soloLibro: devuelve el libro sin descargarlo (para el ZIP con fotos). */
async function excelCalidad(soloLibro = false) {
  const es = calRepEs(), linea = !!_calFuente; if (!es.length) { toast('No hay evaluaciones con este filtro.'); return null; }
  const libro = await xlsxPro([calInformeGeneral(es), calHojaBase(es)], await calLogo());
  if (soloLibro) return {libro, es};
  descargarBlob(`calidad_agricola_${fechaLocalTxt(new Date())}.xlsx`, libro);
  // Las fotos no van en el Excel: si hay fotos, el respaldo completo es el ZIP.
  const fotos = es.some(e => (e.fotos || []).some(Boolean));
  if (linea) { toast('Informe del tablero en línea generado: hojas «Reporte» y «Datos base». Las fotos quedan en el teléfono de cada fiscal.', {tipo: 'bien'}); return {libro, es}; }
  if (es.length === calTodas().length && !fotos) { marcarExportado('cal'); if (document.body.dataset.tab === 'calidad' && calVista === 'lista') pintarListaCal(); }
  toast(fotos ? 'Informe de calidad generado. Las fotos no van en el Excel: para respaldarlas use «Excel y fotos (ZIP)».' : 'Informe de calidad generado: hojas «Reporte» y «Datos base».', {tipo: 'bien'});
  return {libro, es};
}
/* Una sola evaluación: su ficha lista para imprimir y firmar, y sus datos base. */
async function excelEvalCal(id, soloLibro = false) {
  const e = calRepUna(id); if (!e) return null;
  const fotos = {}; for (const fid of (e.fotos || []).filter(Boolean)) { try { const r = await fotoGet(fid); if (r) fotos[fid] = r; } catch (_) {} }
  const libro = await xlsxPro([calInformeEval(e, fotos), calHojaBase([e])], await calLogo());
  if (soloLibro) return libro;
  descargarBlob(`calidad_${String(calTipo(e)).replace(/[^\w-]/g, '')}_${String(e.cod).replace(/[^\w-]/g, '')}_${e.fecha}.xlsx`, libro);
  toast('Excel de la evaluación generado.', {tipo: 'bien'});
  return libro;
}
