#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CASUR Maps · huellas de los archivos de datos.

Uso:
  python tools/huellas_datos.py data

Escribe en data/metadata.json el campo "archivos": {nombre: huella} con una huella (SHA-256, 16 caracteres)
del contenido de cada archivo de data/. La app compara esas huellas con las de su copia y descarga solo los
archivos que cambiaron (antes, cualquier publicación de datos volvía a descargar todo).
Se corre al final, después de todos los demás actualizadores. No cambia ningún otro campo.
"""
import hashlib
import json
import sys
from pathlib import Path


def main():
    carpeta = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    meta_p = carpeta / "metadata.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    huellas = {}
    for p in sorted(carpeta.iterdir()):
        if p.is_file() and p.name != "metadata.json" and p.suffix in (".json", ".geojson"):
            huellas[p.name] = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    if meta.get("archivos") == huellas:
        print("Huellas sin cambios.")
        return
    meta["archivos"] = huellas
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Huellas de {len(huellas)} archivos escritas en {meta_p}.")


if __name__ == "__main__":
    main()
