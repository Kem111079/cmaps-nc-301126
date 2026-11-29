# Pruebas automáticas

`tests/pruebas.js` abre la app en un navegador con perfil de teléfono (Pixel 7 y iPhone SE de 320 px), simula el GPS y revisa unas 30 comprobaciones por equipo:

- **Datos:** escenario optimista por defecto; totales del optimista y del estimado iguales al aforo oficial.
- **Resumen:** 5 pestañas en orden y completas, sin desborde lateral; Análisis con sus 6 agrupaciones y Administración directa.
- **Mapa:** la hoja de capas se cierra al elegir, la leyenda suma 100 % y separa «Fuera de molienda», botón ⇄.
- **Tarjeta del lote:** franja ejecutiva, «Registrar hallazgo» visible, apertura compacta.
- **Bitácora y Excel:** filtros y las tres exportaciones (.xlsx válidos).
- **Modo vuelo:** altura sobre el despegue, grabación, marca desde el aire y resumen al aterrizar.
- **Administración:** bloqueada sin PIN. Y que no haya errores de consola.

## Cómo correrlas

```bash
npm install --no-save playwright
npx playwright install chromium
node tests/pruebas.js           # Pixel 7 e iPhone SE
node tests/pruebas.js --rapido  # solo Pixel 7
```

En GitHub corren solas en cada PR a `main` (`.github/workflows/pruebas.yml`). Si algo falla, el PR aparece en rojo.
