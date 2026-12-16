"""Plan de cosecha de la zafra (Excel de logística) -> data/cosecha_zafra.json

Uso:  python tools/actualizar_cosecha.py fuentes/Cosecha_CASUR_OPERATIVO_21DIC26.xlsx --salida data

Lee la primera hoja (encabezados en la fila donde aparece 'Hda_lote') y deja, por lote: frente, capacidad del frente,
semana y secuencia, fecha y edad media al corte, TCH, toneladas, tipo y condición de corte, renovación y zona de cosecha.
Un lote repetido en el plan se cuenta una sola vez (la primera fila). Los lotes que no están en el plan los cosecha
Montelimar: la app los marca así y les deja la fecha que ya tenían.
"""
import argparse
import json
import re
from datetime import date, datetime
from pathlib import Path

import openpyxl


def norm(v):
    return re.sub(r"\s+", " ", str(v)).strip() if v not in (None, 0, "0") else ""


def num(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def iso(v):
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    s = norm(v)
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return m.group(0)
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}" if m else ""


def r2(v):
    return round(v, 2) if v is not None else None


def leer(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    filas = list(ws.iter_rows(values_only=True))
    i_enc = next(i for i, r in enumerate(filas[:15]) if r and any(norm(c).lower() == "hda_lote" for c in r))
    titulo = next((norm(c) for r in filas[:i_enc] for c in (r or []) if norm(c) and not iso(c) and not norm(c).lower().startswith("inicio")), "")
    # Formato desde dic-2026: sin título, con la celda «Inicio Zafra:» y la fecha a su lado.
    inicio = next((iso(r[j + 1]) for r in filas[:i_enc] for j, c in enumerate(r or [])
                   if j + 1 < len(r) and norm(c).lower().startswith("inicio") and iso(r[j + 1])), "")
    enc = [norm(c) for c in filas[i_enc]]
    m = re.search(r"(\d{2})\s*-\s*(\d{2})\b", " ".join([ws.title] + enc))
    zafra = f"{m.group(1)}/{m.group(2)}" if m else ""
    col = {}
    for j, h in enumerate(enc):
        col.setdefault(h.lower(), j)

    def g(r, *nombres):
        for n in nombres:
            j = col.get(n.lower())
            if j is not None and j < len(r):
                return r[j]
        return None

    lotes, repetidos = {}, []
    for r in filas[i_enc + 1:]:
        if not r:
            continue
        cod = norm(g(r, "Hda_lote")).upper()
        if not cod:
            continue
        if cod in lotes:
            repetidos.append(cod)
            continue
        frente = norm(g(r, "Frente"))
        tipo = norm(g(r, "Tipo de Corte")).upper()
        cond = norm(g(r, "Condicion Corte")).lower()
        lotes[cod] = {k: v for k, v in {
            "hac": norm(g(r, "Hacienda")), "zona": norm(g(r, "Zona")), "zonaCos": norm(g(r, "ZONA COSECHA")),
            "variedad": norm(g(r, "Variedad")), "area": r2(num(g(r, "Area Ha"))), "tch": r2(num(g(r, "TCH"))),
            "ton": r2(num(g(r, "Toneladas"))), "frente": frente, "cap": r2(num(g(r, "Cap_tDia_Frente"))),
            "sem": int(num(g(r, "Semana")) or 0) or None, "sec": norm(g(r, "Secuencia")),
            "fecha": iso(g(r, "Fecha_Media_Corte 26-27", "Fecha_Media_Corte")),
            "edad": r2(num(g(r, "Edad_Media_Corte 26-27", "Edad_Media_Corte"))), "fUlt": iso(g(r, "F.Max Ult Cte")),
            "tipo": "Mecánico" if "MEC" in tipo else "Manual" if "MANUAL" in tipo else "",
            "cond": "Verde" if cond.startswith("verde") else "Quemado" if cond.startswith("quem") else "",
            "renov": norm(g(r, "RENOVACION")).upper() == "SI", "nc": norm(g(r, "GrCorte")), "desc": norm(g(r, "DESCRIP")),
            "ten": norm(g(r, "Tenencia")), "grTn": norm(g(r, "GrTn")),
        }.items() if v not in (None, "", False)}
    return titulo, lotes, repetidos, zafra, inicio


MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("excel")
    ap.add_argument("--salida", default="data")
    args = ap.parse_args()
    titulo, lotes, rep, zafra, inicio = leer(args.excel)
    m = re.search(r"Z\.?\s*(\d{2})\s*-\s*(\d{2})", titulo)  # el título, si lo trae, manda
    zafra = f"{m.group(1)}/{m.group(2)}" if m else zafra
    m = re.search(r"INICIO\s+(\d{1,2})\s+([A-ZÁÉÍÓÚ]+)\s+(\d{4})", titulo.upper())
    if m and m.group(2) in MESES:
        inicio = f"{m.group(3)}-{MESES.index(m.group(2)) + 1:02d}-{int(m.group(1)):02d}"
    if not titulo and inicio:
        a, mm, d = inicio.split("-")
        titulo = f"PLAN DE COSECHA Z.{zafra.replace('/', '-')} (INICIO {int(d)} {MESES[int(mm) - 1]} {a})"
    if not inicio:
        raise SystemExit("No encontré la fecha de inicio de zafra (título «INICIO …» o celda «Inicio Zafra:»).")
    frentes = {}
    for x in lotes.values():
        f = frentes.setdefault(x.get("frente", "Sin frente"), {"n": 0, "area": 0.0, "ton": 0.0, "caps": {}})
        f["n"] += 1
        f["area"] += x.get("area") or 0
        f["ton"] += x.get("ton") or 0
        if x.get("cap"):
            f["caps"][x["cap"]] = f["caps"].get(x["cap"], 0) + 1
    for f in frentes.values():
        f["cap"] = max(f.pop("caps").items(), key=lambda kv: kv[1])[0] if f.get("caps") else None
        f["area"], f["ton"] = round(f["area"], 2), round(f["ton"], 1)
    out = Path(args.salida)
    datos = {"generated_at": datetime.now().isoformat(timespec="seconds"), "fuente": Path(args.excel).name, "titulo": titulo,
             "zafra": zafra, "inicio": inicio, "repetidos": sorted(set(rep)), "frentes": frentes, "lotes": lotes}
    (out / "cosecha_zafra.json").write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK · plan de cosecha {zafra} · {len(lotes)} lotes · {len(frentes)} frentes · repetidos contados una vez: {', '.join(sorted(set(rep))) or 'ninguno'}")


if __name__ == "__main__":
    main()
