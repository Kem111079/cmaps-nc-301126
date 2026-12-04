"""Caña Intercambio: KMZ/KML de una finca de intercambio (Sucuya) -> data/intercambio.json

Uso:  python tools/actualizar_intercambio.py fuentes/Sucuya.kmz --salida data

Cada campo del KMZ (atributos en la tabla de la descripción) pasa a ser un lote del mapa con su polígono.
Código del lote: campo «1620-2» -> «1620B» (-0 sin letra, -1 A, -2 B…), igual que en el plan de cosecha.
Estos lotes van aparte como «Caña Intercambio» y no se suman a los datos de CASUR.
"""
import argparse
import html
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

NS = {"k": "http://www.opengis.net/kml/2.2"}


def leer_kml(path):
    p = Path(path)
    if p.suffix.lower() == ".kmz":
        with zipfile.ZipFile(p) as z:
            nombre = next(n for n in z.namelist() if n.lower().endswith(".kml"))
            return ET.fromstring(z.read(nombre))
    return ET.parse(p).getroot()


def atributos(pm):
    d = pm.find("k:description", NS)
    d = d.text if d is not None and d.text else ""
    celdas = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", d, re.S)]
    kv = dict(zip(celdas[1::2], celdas[2::2]))
    for e in pm.findall(".//k:SimpleData", NS) + pm.findall(".//k:Data", NS):
        v = e.text if e.tag.endswith("SimpleData") else (e.find("k:value", NS).text if e.find("k:value", NS) is not None else "")
        kv.setdefault(e.get("name"), (v or "").strip())
    return {k: ("" if v in ("<Null>", "Null") else v) for k, v in kv.items()}


def anillo(txt):
    pts = []
    for t in (txt or "").split():
        c = t.split(",")
        if len(c) >= 2:
            pts.append([round(float(c[0]), 6), round(float(c[1]), 6)])
    if pts and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def poligonos(pm):
    out = []
    for pol in pm.iter("{%s}Polygon" % NS["k"]):
        ext = pol.find(".//k:outerBoundaryIs//k:coordinates", NS)
        anillos = [anillo(ext.text if ext is not None else "")]
        anillos += [anillo(i.text) for i in pol.findall(".//k:innerBoundaryIs//k:coordinates", NS)]
        anillos = [a for a in anillos if len(a) >= 4]
        if anillos:
            out.append(anillos)
    return out


def codigo(campo):
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*$", campo or "")
    if not m:
        return (campo or "").strip().upper()
    n, s = m.group(1), int(m.group(2))
    return n + ("" if s == 0 else "ABCDEFGHIJ"[s - 1])


def iso(s):
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s or "")
    return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}" if m else ""


def variedad(v):
    v = (v or "").strip()
    return re.sub(r"^([A-Za-z]+)\s*(\d)", r"\1 \2", v) if re.match(r"^[A-Za-z]+\s*\d", v) else v


def num(v):
    try:
        return float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("kmz")
    ap.add_argument("--salida", default="data")
    args = ap.parse_args()
    raiz = leer_kml(args.kmz)
    feats, lotes = [], {}
    for pm in raiz.iter("{%s}Placemark" % NS["k"]):
        a = atributos(pm)
        polys = poligonos(pm)
        campo = a.get("CAMPO") or (pm.findtext("k:name", default="", namespaces=NS))
        cod = codigo(campo)
        if not cod or not polys:
            continue
        finca = a.get("FINCA") or a.get("AFILIADA") or "Intercambio"
        ha = num(a.get("HA"))
        geom = {"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1 else {"type": "MultiPolygon", "coordinates": polys}
        feats.append({"type": "Feature", "properties": {"CodSuerte": cod, "Tablon": campo, "Area_Ha": ha or 0, "_inter": 1}, "geometry": geom})
        socas = (a.get("SOCAS") or "").strip()
        ncor = a.get("CLAS_COR", "").strip()
        lotes[cod] = {k: v for k, v in {
            "codlote": cod, "campo": campo, "hacienda_productor": finca, "zona": "Caña Intercambio", "intercambio": True,
            "variedad": variedad(a.get("VARIEDAD")), "area_total_ha": ha, "riego": a.get("TIPO_RIEGO") or "",
            "tenencia": "Intercambio", "propiedad": a.get("PROPIED") or "", "municipio": a.get("MUNICP") or "",
            "clasificacion": "Semilla" if (a.get("USO") or "").lower().startswith("semilla") else "Molienda",
            "nc": "Planta" if socas.lower().startswith("planta") else (ncor if ncor not in ("", "0") else None),
            "fecha_ultimo_corte": iso(a.get("FECHA_CORT")) or iso(a.get("FECHA_FIN")), "fecha_siembra": iso(a.get("FECHA_SIEM")),
            "suelo": a.get("TIPO_DE_SU") or "", "sistema_riego": " · ".join(x for x in (a.get("SISTEMA"), ("motor " + a["MOTOR"]) if a.get("MOTOR") else "", a.get("FUENTE")) if x),
            "manejo": a.get("MANT_2625") or "", "uso": a.get("USO") or "",
        }.items() if v not in (None, "")}
    out = Path(args.salida)
    fincas = sorted({x["hacienda_productor"] for x in lotes.values()})
    datos = {"generated_at": datetime.now().isoformat(timespec="seconds"), "fuente": Path(args.kmz).name, "categoria": "Caña Intercambio",
             "fincas": fincas, "type": "FeatureCollection", "features": feats, "lotes": lotes}
    (out / "intercambio.json").write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK · Caña Intercambio ({', '.join(fincas)}) · {len(lotes)} campos · {round(sum(x.get('area_total_ha') or 0 for x in lotes.values()), 2)} ha")


if __name__ == "__main__":
    main()
