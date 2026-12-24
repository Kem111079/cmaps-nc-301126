#!/usr/bin/env python3
"""CASUR Maps · convierte las curvas de nivel de Topografía (shapefile de ArcGIS) al formato liviano de la app.

Uso:
    python3 tools/convertir_topografia.py RUTA/TOPOGRAFIA.shp [--salida data/topo] [--tolerancia 0.5]

Entrada: un shapefile de líneas con Z (PolyLineZ) en UTM zona 16N (WGS84), con su .shx al lado. El archivo que manda
Topografía viene como «map package» (.mpk): es un 7-zip; el .shp está en commondata/.
La cota de cada curva se toma de la Z del trazo (no del campo «Elevation», que en parte de las curvas trae otro valor).

Salida (data/topo/):
    indice.json        versión, tamaño del cuadro y la lista de cuadros con su peso
    c_<ix>_<iy>.json   las curvas de un cuadro de 0.02° (unos 2.2 km): [[cota en cm, "trazo codificado"], ...]

Cada trazo se simplifica (Douglas-Peucker, 0.5 m por defecto), se pasa a latitud/longitud y se corta en los bordes de
los cuadros. Se codifica como los «polyline» de Google (deltas en millonésimas de grado): el primer punto es relativo a
la esquina suroeste del cuadro. Solo necesita numpy.
"""
import argparse, json, math, os, struct, sys, time
import numpy as np

CEL = 0.02      # grados por cuadro
ESC = 1_000_000  # millonésimas de grado (unos 11 cm)


def utm16_a_latlng(x, y):
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f); ep2 = e2 / (1 - e2)
    x = x - 500000.0
    mu = (y / k0) / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * np.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * np.sin(4 * mu)
          + (151 * e1 ** 3 / 96) * np.sin(6 * mu) + (1097 * e1 ** 4 / 512) * np.sin(8 * mu))
    c1 = ep2 * np.cos(p1) ** 2; t1 = np.tan(p1) ** 2
    n1 = a / np.sqrt(1 - e2 * np.sin(p1) ** 2); r1 = a * (1 - e2) / (1 - e2 * np.sin(p1) ** 2) ** 1.5
    d = x / (n1 * k0)
    lat = p1 - (n1 * np.tan(p1) / r1) * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24
                                         + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720)
    lng = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / np.cos(p1)
    return np.degrees(lat), -87.0 + np.degrees(lng)


def simplificar(xy, tol):
    """Douglas-Peucker: devuelve qué vértices se conservan."""
    n = len(xy); deja = np.zeros(n, bool); deja[0] = deja[-1] = True; pila = [(0, n - 1)]
    while pila:
        a, b = pila.pop()
        if b <= a + 1: continue
        p = xy[a + 1:b]; d = xy[b] - xy[a]; largo = math.hypot(d[0], d[1])
        dist = (np.abs(d[0] * (p[:, 1] - xy[a, 1]) - d[1] * (p[:, 0] - xy[a, 0])) / largo) if largo > 0 else np.hypot(p[:, 0] - xy[a, 0], p[:, 1] - xy[a, 1])
        k = int(dist.argmax())
        if dist[k] > tol:
            k += a + 1; deja[k] = True; pila.append((a, k)); pila.append((k, b))
    return deja


def codificar(vals):
    out = bytearray()
    for v in vals:
        v = int(v); v = ~(v << 1) if v < 0 else v << 1
        while v >= 0x20:
            out.append((0x20 | (v & 0x1f)) + 63); v >>= 5
        out.append(v + 63)
    return out.decode('ascii')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('shp'); ap.add_argument('--salida', default='data/topo'); ap.add_argument('--tolerancia', type=float, default=0.5)
    ap.add_argument('--version', default=time.strftime('%Y%m%d'))
    o = ap.parse_args()
    buf = open(o.shp, 'rb').read(); shx = open(o.shp[:-4] + '.shx', 'rb').read()
    n = (len(shx) - 100) // 8; offs = np.frombuffer(shx, dtype='>i4', offset=100).reshape(n, 2)
    cuadros = {}; curvas = v0 = v1 = sin_z = 0
    for i in range(n):
        p = int(offs[i, 0]) * 2 + 8; tipo = struct.unpack_from('<i', buf, p)[0]
        if tipo != 13: continue  # solo líneas con Z
        partes, npts = struct.unpack_from('<ii', buf, p + 36)
        if npts < 2: continue
        ini = np.frombuffer(buf, dtype='<i4', count=partes, offset=p + 44).tolist() + [npts]
        xy = np.frombuffer(buf, dtype='<f8', count=npts * 2, offset=p + 44 + 4 * partes).reshape(npts, 2)
        z = np.frombuffer(buf, dtype='<f8', count=npts, offset=p + 44 + 4 * partes + 16 * npts + 16)
        for k in range(partes):
            a, b = ini[k], ini[k + 1]
            if b - a < 2: continue
            cota = float(z[a])
            if not math.isfinite(cota) or abs(cota) < 1e-9: sin_z += 1; continue  # sin cota: no sirve como curva de nivel
            t = xy[a:b]; s = t[simplificar(t, o.tolerancia)]; v0 += len(t); v1 += len(s)
            lat, lng = utm16_a_latlng(s[:, 0], s[:, 1])
            cx = np.floor(lng / CEL).astype(int); cy = np.floor(lat / CEL).astype(int)
            cambio = np.flatnonzero((np.diff(cx) != 0) | (np.diff(cy) != 0)) + 1
            lim = [0] + cambio.tolist() + [len(s)]
            for j in range(len(lim) - 1):  # cada tramo dentro de un cuadro, con un vértice vecino a cada lado para que empalme
                u, w = max(0, lim[j] - 1), min(len(s), lim[j + 1] + 1)
                if w - u < 2: continue
                ix, iy = int(cx[lim[j]]), int(cy[lim[j]])
                q = np.column_stack([np.round(lat[u:w] * ESC) - round(iy * CEL * ESC), np.round(lng[u:w] * ESC) - round(ix * CEL * ESC)]).astype(np.int64)
                d = np.vstack([q[:1], np.diff(q, axis=0)])
                d = d[np.r_[True, np.any(d[1:] != 0, axis=1)]]  # sin puntos repetidos
                if len(d) < 2: continue
                cuadros.setdefault((ix, iy), []).append([int(round(cota * 100)), codificar(d.ravel())])
            curvas += 1
        if i % 10000 == 0: print(f'  {i:,} de {n:,}…', file=sys.stderr)
    os.makedirs(o.salida, exist_ok=True)
    for f in os.listdir(o.salida):
        if f.startswith('c_') and f.endswith('.json'): os.remove(os.path.join(o.salida, f))
    indice = {'v': o.version, 'cel': CEL, 'esc': ESC, 'tol': o.tolerancia, 'curvas': curvas, 'cuadros': {}}
    total = 0
    for (ix, iy), cs in sorted(cuadros.items()):
        cs.sort(key=lambda c: c[0])
        txt = json.dumps({'x': ix, 'y': iy, 'c': cs}, separators=(',', ':'))
        open(os.path.join(o.salida, f'c_{ix}_{iy}.json'), 'w').write(txt)
        indice['cuadros'][f'{ix}_{iy}'] = [len(txt), len(cs)]; total += len(txt)
    open(os.path.join(o.salida, 'indice.json'), 'w').write(json.dumps(indice, separators=(',', ':')))
    print(f'{curvas:,} curvas · {v0:,} → {v1:,} vértices · {len(cuadros)} cuadros · {total / 1e6:.1f} MB · {sin_z} sin cota · versión {o.version}')


if __name__ == '__main__':
    main()
