# Cambios

## V241226A · 24-dic-2026 · Topografía: curvas de nivel en el mapa
- **Permiso «Topografía»**: en el panel de Usuarios, «Dar Topografía» a un teléfono (para APS). Los demás teléfonos no ven la opción ni descargan las curvas. **Requiere ejecutar `docs/supabase_v18_topografia.sql`**; sin él, las curvas solo las ve el administrador con su PIN.
- **«Curvas de nivel» en Capas**: Apagadas, Cada 0.5 m o Cada 0.1 m. De cerca se ven todas; al alejarse quedan las de 0.5 m y luego las de 1 m; más lejos, un aviso pide acercarse. Las curvas maestras llevan su cota escrita. No estorban los toques sobre los lotes.
- **Livianas**: el archivo de Topografía (91 mil curvas, 400 MB) quedó en 109 cuadros de unos 2 km (5 MB en total). El teléfono baja solo los cuadros que tiene a la vista.
- **Sin señal**: los cuadros vistos quedan guardados; además, al guardar el «Mapa sin señal» de una finca (o «Guardar esta zona sin señal») se guardan también sus curvas.
- **Para actualizar las curvas**: `tools/convertir_topografia.py` convierte el archivo de ArcGIS al formato de la app. La cota se toma del trazo de cada curva.
## V231226F · 23-dic-2026 · Calidad: reporte gerencial (solo Administrador de Calidad)
- **Pestaña «Reporte»** en Calidad, solo para el Administrador de Calidad (en el teléfono y en el tablero en línea, con las evaluaciones de todos los teléfonos):
  - **Indicador global de calidad**, ponderado por el área de cada lote.
  - **Cobertura**: qué parte del área tiene al menos una evaluación en el período; lotes con resultado malo y seguimientos vencidos.
  - **Por zona** y **por finca**, de menor a mayor cumplimiento, con evaluaciones, hectáreas, cobertura y malas.
  - **Zona × labor**: el cumplimiento de cada labor en cada zona, con color.
  - **Fincas que requieren atención**: las que están por debajo de 90 %, con las labores que las bajan.
- **Reporte gerencial en PDF** y **Excel con todas las fincas** (hojas «Reporte», «Zona x labor», «Fincas» y «Evaluaciones»). Si se filtra una labor, el título la nombra («Reporte gerencial de despoblación»).
- **Fiscales**: ya no generan el informe del período. Conservan el PDF y el WhatsApp de cada evaluación, al abrirla.
- No requiere ningún script en Supabase.
## V231226E · 23-dic-2026 · Calidad: evaluaciones ordenadas y agrupadas
- **Historial agrupado**: arriba de la lista, «Agrupar por» **Labor** (y dentro, zona y finca), **Zona** (y dentro, finca), **Finca** (y dentro, labor) o **Fecha** (la lista de antes). Cada grupo se abre con un toque y dice cuántas evaluaciones tiene, las hectáreas de sus lotes, cuántas salieron malas y su cumplimiento con color. Con pocas evaluaciones se ven todas de una vez.
- **Filtros nuevos**: zona, finca y resultado (todas, malas, regulares, buenas), además de labor y período. **Buscador** de lote, finca, responsable o fiscal. Los informes del período salen con el mismo filtro.
- **Cumplimiento ponderado por área**: el cumplimiento de un grupo (labor, zona, finca o período) ahora es el promedio de sus evaluaciones ponderado por el área de cada lote: un lote de 30 ha pesa más que uno de 2 ha. Aplica a la lista, al resumen, al tablero en línea y a los informes del período. El resultado de cada evaluación no cambia.
- **Tablero en línea** (Administrador de Calidad): la pestaña «Evaluaciones» agrupa igual, con las evaluaciones de todos los teléfonos.
- No requiere ningún script en Supabase.
## V231226D · 23-dic-2026 · Despoblación: mapa por zonas de color y margen del resultado
- **Mapa de despoblación por zonas**: cada muestra medida con GPS se parte en **tramos de 20 m** con los vacíos anotados en cada uno; entre muestras se estima por cercanía. El lote queda pintado en cuatro niveles según el máximo permitido: **hasta 5 %, 5 a 10 %, 10 a 20 % y más de 20 %** (con el máximo en 10 %).
- En la hoja de la evaluación: **hectáreas de cada nivel** y la **despoblación por tablón** (medida y estimada), del más al menos despoblado. «Ver en el mapa» muestra las zonas sobre el lote, con las muestras encima.
- **Margen del resultado**: junto al % del lote sale su margen (±, 95 % de confianza), calculado con la variación real entre las muestras. Ejemplo: «7.4 % ± 2.4 puntos: el lote está entre 5 y 9.9 %». Es informativo: no cambia si el lote cumple. La tarjeta del plan lo muestra mientras se mide.
- **Informe PDF**: el mapa pasa a ser el de zonas, con las hectáreas por nivel y el % por tablón. **Excel**: tablas «Zonas de despoblación» y «Despoblación por tablón». **KMZ**: los tramos de 20 m con el color de su nivel.
- Si el total de una muestra se corrigió a mano, sus vacíos se ajustan a ese total. Las muestras anotadas con cinta (sin GPS) entran como un punto. Con menos de 3 muestras con ubicación no hay zonas.
- **Título de los informes**: ya no dicen «Informe ejecutivo»; nombran la labor analizada («Informe de despoblación», «Informe de riego por gravedad»…), en el PDF de la evaluación y en el del período cuando se filtra una labor.
- **En equipo**: las zonas usan las muestras de todos. Para que lleguen los vacíos de cada ayudante hace falta el script `docs/supabase_v17_calidad_vacios.sql` (el de la entrega anterior). Esta versión no trae script nuevo.
## V231226C · 23-dic-2026 · Despoblación: plan de muestreo con tope estadístico
- **Cuántas muestras**: en lotes chicos siguen siendo 4 de 100 m por hectárea. En lotes grandes el número ya no crece con el área: llega a un **tope estadístico de unas 30** (95 % de confianza, margen de ± 2.5 puntos, suponiendo una variación de 7 puntos entre muestras). Ejemplos: 5 ha → 20; 10 ha → 29; 20 ha o más → 30 (antes 80 a 100).
- **Reparto por tablón**: las muestras se reparten según el área de cada tablón; todo tablón de media hectárea o más lleva al menos una.
- **Puntos en el mapa**: en «Muestras» hay una tarjeta **Plan de muestreo** con el avance (muestras y metros), el **punto sin medir más cercano** (con el GPS activo) y **«Ver los puntos en el mapa»**: puntos numerados, en verde los ya medidos. El mismo lote da siempre los mismos puntos, en todos los teléfonos del equipo. El punto es una guía: la muestra empieza en el surco más cercano.
- **Surcos cortos**: si en un tablón no caben los 100 m, sus muestras son más cortas (de 30 a 90 m) y son más, para evaluar al menos los mismos metros. «Medir la muestra con GPS» avisa al llegar a ese largo. El resultado se calcula igual: suma de vacíos ÷ suma de metros.
- Las evaluaciones hechas antes de esta versión **no cambian**: siguen con 4 por hectárea. El informe indica el método usado.
- No requiere ningún script en Supabase.
## V231226B · 23-dic-2026 · Despoblación: anotar los vacíos mientras se camina
- **Medir la muestra con GPS** ahora trae los botones para anotar cada vacío al encontrarlo, medido con cinta: **1.20, 1.40, 1.60 … hasta 3.80 m** (de 20 en 20 cm) y **«Otro valor…»** para escribir uno distinto. Ya no hay que caminar el surco dos veces.
- La pantalla muestra solo el total («4 · suma 6.40 m») y cuánto va («10.3 % en 62 m»), sin la lista de cada vacío. **«Deshacer»** quita un toque equivocado.
- **Al llegar** al largo de la muestra (o al tocar **«El surco terminó aquí»**), la muestra **se guarda sola**: suma de vacíos ÷ metros caminados. Si no anotó ninguno, se ofrece «No hubo vacíos: guardar 0 m» o escribir el total como antes.
- **Cada vacío queda con su punto GPS** y los metros desde el inicio de la muestra (para el mapa de despoblación que viene en una próxima entrega). Pesa muy poco y sube con la evaluación.
- Solo se anotan vacíos de 1 m o más, y no pueden sumar más que el largo de la muestra.
- **En equipo**: para que los puntos de cada vacío lleguen al responsable hay que correr una vez en Supabase el script `docs/supabase_v17_calidad_vacios.sql` (después del v16). Sin él todo funciona igual y llega el total de cada muestra, pero no el punto de cada vacío.
## V231226A · 23-dic-2026 · Excel de todos los lotes con TCH estimado y optimista
- **Resumen › Análisis › «Excel de todos los lotes · TCH optimista y estimado»**: un libro con los dos escenarios lado a lado, sin importar el escenario elegido en pantalla.
- Hoja **Lotes**: todos los lotes, uno por fila (ordenados por zona, finca y lote), con código, código de finca, finca, zona, tenencia, clasificación, variedad, riego, corte, edad, último corte, área, TCH 25/26, **TCH estimado y toneladas estimadas**, **TCH optimista y toneladas optimistas**, la diferencia en toneladas, la cosecha programada, si ya se cosechó y si entra en el aforo del Resumen. Al final, la fila de totales.
- Hojas **Totales por zona** y **Totales por finca**: lotes, área, toneladas y TCH de cada escenario con el mismo criterio del Resumen (lotes de molienda con aforo); la Caña Intercambio va aparte.
## V201226B · 20-dic-2026 · Medir un área caminando con GPS
- **Mapa › Capas y herramientas › «Medir área caminando (GPS)»**, para todos los usuarios. Se camina el borde del área: el primer punto con buena señal es el inicio (punto verde) y cada 3 m se suma un punto (solo lecturas de ±15 m o mejor; los saltos del GPS se ignoran). La barra de abajo muestra el lote, las hectáreas hasta ahora, lo caminado y la precisión, con **Pausar**, **Marcar esquina** y **Cerrar y calcular**. Si se cierra lejos del inicio (más de 30 m) se pregunta antes de unir con una recta.
- El recorrido se guarda en el teléfono a cada punto: funciona sin internet y, si la app se cierra, se ofrece seguir (queda en pausa) durante 24 horas.
- **Resultado**: hectáreas, manzanas, perímetro, lote, puntos, precisión y % del lote. Se elige **qué área es** (Pendiente de corte, Pendiente de siembra, Pendiente de resiembra, Quemada, Encharcada / dañada u Otra con texto), una nota opcional, y se ve el resumen: «Área pendiente de corte: 1,22 ha en el lote 1301 (11 % del lote)». **Guardar** o **WhatsApp** (imagen con la figura sobre los lotes).
- Se guarda en la **Bitácora** como «Área medida» (informativo, no queda pendiente): con «Ver en el mapa», «Compartir» y borrar. Sale en el CSV y el Excel con el resumen en la nota.
- **En el mapa** las áreas guardadas se dibujan con el color de su leyenda y la etiqueta «Pendiente de corte · 1,22 ha» (de cerca). Al tocarlas se ve el detalle y el resumen **«Áreas medidas · finca»** con las hectáreas por tipo. Se pueden ocultar en Capas y herramientas.

## V201226A · 20-dic-2026 · Sin «TCH a validar» y oferta de mapas solo para Calidad
- **TCH a validar**: el TCH del aforo cargado es el correcto, así que ya no se marca ningún lote como «a validar (posible dato provisional)». Se quitan el motivo «Atención» del semáforo, la etiqueta «Dato a validar» de la tarjeta, la nota «a validar» del Resumen y de la imagen que se comparte, y la marca en el ranking. Esos lotes (TCH bajo) ahora se califican como cualquier otro: con TCH bajo 40 t/ha salen «Crítico».
- **«¿Va sin señal? Guarde el mapa de…»** en la tarjeta del lote: solo la ven quienes usan Control de calidad (y el administrador). Los demás pueden seguir guardando mapas desde **Ajustes › Mapas sin señal**.

## V181226D · 18-dic-2026 · Calidad en equipo: muestras que llegan tarde y tomar la evaluación
- **Muestras que llegan después de guardar**: durante 3 días, el teléfono del responsable revisa (cada 10 minutos, con señal) si alguien del equipo mandó muestras nuevas, corrigió o quitó alguna después de que guardó. Si hay, la lista de Calidad muestra «Llegaron N muestras después de guardar · de Juan (2 nuevas y 1 corregida)», con **«Revisar y agregar»** y **«No agregarlas»**.
- «Revisar y agregar» abre la **corrección** de la evaluación con esas muestras ya puestas y marcadas, y una nota que dice qué cambió («B4 y B5 son nuevas y B3 cambió de 4 a 6»). Se revisan y se toca «Terminar y guardar»: queda en el registro de correcciones, como cualquier corrección.
- Al ayudante, el aviso de «llegaron tarde» ahora le dice que al responsable le llega el aviso para agregarlas.
- **Tomar la evaluación**: si el responsable no se conecta hace **2 horas** o más (perdió el teléfono o se quedó sin batería), los demás ven «Ana no se conecta hace 2 h» y el botón **«Tomar la evaluación»**. Quien la toma pasa a ser el responsable: le llegan las muestras de todos (también las del anterior), anota los datos, las fotos y el cierre, y guarda.
- Cuando el responsable anterior vuelve a tener señal, su teléfono le avisa «Juan tomó la evaluación» y sigue como ayudante: sus muestras siguen llegando. Sus fotos y observaciones no pasan (quedan en su copia). Si llegó a guardar sin señal después de que otro la tomó, se le avisa que pueden quedar dos evaluaciones del lote.
- **Requiere correr una vez en Supabase el script `docs/supabase_v16_calidad_tomar.sql`** (después del v15). Sin él, el equipo funciona igual que antes; «Tomar la evaluación» avisa que falta el script.

## V181226C · 18-dic-2026 · Mapas sin señal y sin avisos de cortes vencidos
- **Mapas sin señal**: antes de ir a una finca sin señal, se guarda su **imagen satelital** en el teléfono, con señal (mejor con Wi‑Fi). Se hace desde **Ajustes › Mapas sin señal** (buscar la finca y «Guardar») o desde la tarjeta del lote («¿Va sin señal? Guarde el mapa de…»).
- Se baja solo la imagen de los lotes de esa finca, desde la vista de la finca hasta el detalle de un tablón. Una finca típica pesa unos 2 MB; las más grandes, unos 25 MB. Muestra el avance y se puede parar y continuar.
- En Ajustes se ven las fincas guardadas con su tamaño y fecha. Si tienen más de 30 días salen como «Vieja», con «Actualizar»; también se pueden borrar. El teléfono no las borra solo.
- En el campo, sin señal, el mapa usa lo guardado y el aviso dice «Sin señal · mapa guardado de …». Si está en Calles, tocar el aviso pasa a Satélite.
- Solo la imagen satelital: los mapas de calles (OpenStreetMap) no permiten bajarse por adelantado. Los lotes y el GPS ya funcionaban sin señal.
- **Fechas de corte vencidas**: ya no salen en las pantallas (aviso al abrir, franja roja de la tarjeta, semáforo y Tablero). Se ven en **Ajustes** (Estado de la app), en la capa «Semana de corte» del mapa y en la lista de Resumen.

## V181226B · 18-dic-2026 · Calidad: despoblación en equipo
- **Varios fiscales miden la misma despoblación**, cada uno con su teléfono. En el paso «Muestras», **«Trabajar en equipo»** da un código de 6 letras (por ejemplo **K7M-Q2P**) que se comparte por WhatsApp. Hace falta señal solo para pedirlo.
- Los demás se suman desde la **hoja de Calidad del lote** («Ana tiene una despoblación en equipo · **Sumarme**») o escribiendo el código. Hasta 6 personas y 100 muestras.
- Cada muestra lleva la **letra del teléfono y su número** (A1, B3…). El responsable ve todas (las de los demás con borde) y el resultado con todas; puede **excluir** una que esté mal. Cada uno corrige o quita solo las suyas.
- **Sin señal se sigue midiendo**: las muestras se envían solas cuando vuelve la señal.
- **Solo el responsable guarda**, con sus fotos y su cierre. Antes de guardar avisa si alguien tiene muestras sin enviar. La evaluación recuerda quién midió y cuántas muestras puso cada uno (en la hoja, el PDF y el tablero).
- El ayudante ve los datos del responsable (solo para ver), el resultado de todos y toca **«Entregar mis muestras»**: su copia pasa a la papelera de Calidad (o queda «por entregar» hasta que haya señal). También puede salir del equipo dejando o quitando sus muestras.
- **Requiere correr una vez en Supabase el script `docs/supabase_v15_calidad_compartida.sql`.** Sin él, la app funciona igual que antes (el botón de equipo no aparece).

## V181226A · 18-dic-2026 · Calidad: medir la muestra con GPS, línea de 100 m, PDF de una hoja y pantallas más simples
- En **Despoblación**, botón **«Medir la muestra N con GPS»**: el fiscal se para al inicio del surco, la app fija el punto y le dice cuánto le falta mientras camina contando los vacíos. Al llegar a los **100 m** (o los metros que se elijan) avisa con **sonido, vibración y destello**.
- **Largo de cada muestra** en los datos de la evaluación: 100 m por defecto, o 50 m u otro valor.
- Si el surco se acaba antes, **«Llegué aquí»** guarda la muestra con los metros reales; el % de despoblación se calcula sobre los metros medidos de verdad.
- Las muestras medidas con GPS llevan un punto en la lista, se ven como una línea en el mapa del informe y en el KML. Se puede seguir anotando con cinta como antes.
- La distancia es en línea recta y el GPS del teléfono tiene un margen de 3 a 10 m (más bajo caña alta o árboles).
- **La muestra medida con GPS es una línea** (del inicio al final del surco), del color de su resultado, en el mapa de la app, en el PDF y en Google Earth. La interpolación usa toda la línea (la distancia se mide al surco medido), no solo el centro; cada muestra pesa lo mismo. Las anotadas con cinta siguen siendo un punto.
- **Descargas del fiscal**: solo **Informe PDF** y **Enviar PDF por WhatsApp** (solo el PDF). Excel, KMZ, la base de datos y tableros y la copia en ZIP quedan para el administrador (principal o de Calidad).
- **Hoja de la evaluación más simple**: arriba el resultado, los botones (PDF, WhatsApp, Ver en el mapa) y los seguimientos; los datos, las muestras, las observaciones, las fotos y las correcciones quedan agrupados y plegados (también están en el PDF).
- **Todos los informes PDF de Calidad son de una sola hoja ejecutiva**, en todas las labores. El de cada evaluación: datos generales, resultados y el mapa (con las líneas de las muestras). El del período: cifras, resumen por labor, los lotes que requieren atención, por responsable y por finca (lo que no cabe se resume en una línea). Sin la tabla de coordenadas, las correcciones, las fotos ni el método; eso queda en la app y en el Excel y el KMZ del administrador.
- **Resumen de Calidad más corto**: «Por responsable de la labor» y «Cómo se calcula» quedan plegados.

## V171226C · 17-dic-2026 · Lote cosechado: Montelimar y desde el mapa
- **Montelimar**: los lotes que cosecha Montelimar (fuera del plan de CASUR) también se marcan **«Lote cosechado»**, con fecha, área y toneladas, comparadas con las del aforo. En Cosecha › Montelimar, el coordinador o el administrador toca el lote y se abre su hoja.
- **Desde el mapa**: en la tarjeta del lote, el coordinador o el administrador tiene el botón **«Lote cosechado»** (plan de CASUR o Montelimar).
- Un lote marcado cosechado en la app **deja de salir vencido** en el mapa y se ve como cosechado. Si los datos de la zafra ya traen su corte, mandan esos.

## V171226B · 17-dic-2026 · Actualización automática
- La app busca la versión nueva **cada vez que vuelven a ella** (no solo al abrirla, ni cada 5 minutos).
- La versión que ya bajó **se aplica sola** cuando el teléfono está libre: al volver a la app sin haber tocado nada todavía, o tras un minuto sin tocarla. Vuelve a la misma pestaña y al mismo lote.
- Nunca se aplica con una evaluación de Calidad abierta, un hallazgo a medio escribir, una medición, una visita grabando la ruta, una hoja o una pregunta abiertas: espera a que terminen. Mientras tanto queda el aviso «Actualización lista · Aplicar».

## V171226A · 17-dic-2026 · Calidad: la evaluación no se cierra sola y mapa de despoblación con %
- **La evaluación abierta se queda en pantalla** hasta terminarla, salir con «‹» (queda en Pendientes) o descartarla:
  - el botón **Atrás** del teléfono y el **gesto del borde** ya no la cierran (se avisa cómo salir);
  - si el teléfono **recarga la app** (al abrir la cámara en iPhone, con poca memoria o por una actualización), al volver sigue en la **misma evaluación**, con todo lo anotado;
  - la app no se recarga sola en medio de una evaluación (cambio de zonas del administrador o versión nueva).
- Lo anotado se sigue guardando al momento en el teléfono y en una copia de seguridad: verificado con 8 muestras con GPS, Atrás, recarga y guardado final.
- **Lote cosechado** también para el **administrador principal** (con el modo administrador activo). Si su teléfono no tiene guardada la clave del panel, la app la pide antes, para que el cambio llegue a todos y no quede rechazado.
- **Mapa del informe técnico**: cada estación o muestra muestra su valor (p. ej. «25 %» de despoblación) y el texto dice el rango y las **más afectadas**. La interpolación pinta de rojo las zonas más despobladas y de verde las que cumplen.

## V041226Z · 16-dic-2026 · Cosecha: plan con inicio el 21 de diciembre y «Lote cosechado»
- **Plan de cosecha nuevo** (versión operativa del 01-12-2026): la zafra 26/27 empieza el **21 de diciembre** (antes, 15). Mismos 936 lotes, frentes, áreas, TCH y toneladas (603 499 t); 927 lotes se corren 7 días y 9 cambian de semana (1017, 603A, 604, 607, 99305, 99319, 99339, 99340 y 99342). Las zonas de Caña Intercambio no cambian.
- El lector del plan (`tools/actualizar_cosecha.py`) entiende el formato nuevo, con la celda «Inicio Zafra:» en lugar del título.
- **Lote cosechado** (Coordinador de cosecha): en la hoja del lote, fecha de cosecha (propone la de su última báscula), **área cosechada** y **toneladas**. La app calcula el TCH real y lo compara con el estimado, y las toneladas contra las estimadas, en verde, amarillo o rojo. El lote queda «Cosechado» y ya no muestra atraso ni adelanto. Se pueden corregir los datos o reabrirlo. Se guarda en la nube con el programa (no hace falta script nuevo).
- El Excel del programa trae área y toneladas cosechadas y el TCH real contra el estimado; el TCH real por frente usa lo anotado por el coordinador.

## V041226Y · 16-dic-2026 · Calidad: base de datos y tableros en Excel
- **Base de datos y tableros (Excel)**: botón nuevo en Calidad (lo de este teléfono) y en el tablero en línea, pestaña Indicadores (lo de todos los fiscales). Se elige el rango de fechas (este mes, mes pasado, últimos 30 días, zafra, todo, o desde y hasta a mano) y la labor.
- Sale **un solo archivo**:
  - **Tablero general**: evaluaciones, cumplimiento, buenas y malas; por labor (con enlace a su tablero), cumplimiento por zona y labor en colores y por fiscal. Zona y fiscal se eligen en una lista y todo se recalcula.
  - **Un tablero por labor**: zona y lote para elegir; evaluaciones, cumplimiento, malas y el parámetro que más falla; parámetros con meta, promedio y % que cumple; por zona; por lote con los de menor cumplimiento primero; y el detalle por evaluación con filtros.
  - **Resumen** (una fila por evaluación), **los datos de cada labor** (una fila por muestra, estación o punto de todos los lotes, una columna por medición) y **Datos base**.
  - Las cifras son fórmulas sobre los datos del mismo archivo y traen su valor ya calculado, así se ven bien aunque se abra en una vista previa.
- **Fiscal de calidad**: al empezar una evaluación o un seguimiento ya viene el nombre registrado en el teléfono; se puede cambiar y sigue siendo obligatorio.

## V041226X · 13-dic-2026 · Calidad: tablero «En vivo»
- **En vivo** (pestaña nueva del tablero en línea, con la que abre): lo que está pasando hoy, sin esperar a que el fiscal termine.
  - **En curso ahora**: una tarjeta por cada evaluación que se está llenando, con lote, labor, finca, fiscal, avance («6 de 10 estaciones»), resultado parcial y hace cuánto se tocó. Con más de 15 minutos sin movimiento dice «en pausa».
  - **Cifras de hoy**: evaluaciones frente al promedio diario, cumplimiento frente a los 7 días anteriores, en curso y malas.
  - **Recién guardadas**: las de hoy con su hora; al tocar una se abre su detalle.
  - Se actualiza solo cada minuto con la pestaña abierta. Filtra por labor, zona y fiscal.
- **Qué avisa el teléfono del fiscal**: un resumen de cada evaluación en curso (lote, labor, fiscal, responsable, avance y resultado parcial), a lo sumo cada 45 segundos. No manda las mediciones, la ubicación ni las fotos hasta que la evaluación se guarda. Al guardarla o descartarla deja de salir «en curso».
- El aviso del registro lo dice: mientras se llenan, se ve en línea el lote, la labor, cuántas estaciones llevan y el resultado parcial (sin las mediciones ni la ubicación).
- «Hace cuánto» se cuenta desde la última vez que el fiscal tocó la evaluación, no desde que el teléfono recuperó la señal. En Fertilización mecanizada el avance suma las muestras de estático y de profundidad.
- Un promedio que se muestra como «90 %» ya no sale rotulado «Regular»: se clasifica con el número que se ve.
- Requiere ejecutar una vez `docs/supabase_v14_calidad_vivo.sql` en Supabase (después del v13). Sin el script, la app sigue como antes y «En vivo» avisa qué falta; lo demás del tablero funciona igual.
- Con esto queda completo el plan de tres entregas (Administrador de Calidad, evaluaciones en línea con indicadores e informes, y «En vivo»).

## V041226W · 13-dic-2026 · Calidad: evaluaciones en línea y tablero del Administrador de Calidad
- **Evaluaciones en línea**: cada teléfono con el módulo Control de calidad guarda en línea, solo, una copia de sus evaluaciones terminadas. También sube las que ya tenía guardadas.
  - Va la evaluación completa, con las coordenadas de las estaciones. **Las fotos no se suben**: quedan en el teléfono del fiscal.
  - Si una evaluación se corrige, en línea queda la versión nueva (y se conservan las 3 anteriores). Si se elimina, en línea queda marcada como eliminada; si se restaura de la papelera, vuelve.
  - Se envía al guardar, al abrir la app y cuando vuelve el internet. En Calidad → Pendientes y en Ajustes → Estado de la app dice cuántas ya están en línea.
- **Tablero en línea** (solo para el Administrador de Calidad y el administrador): en Calidad aparece el botón «Tablero en línea | Este teléfono».
  - **Indicadores** por período (hoy, 7 días, 30 días o zafra) y con filtros por labor, zona y fiscal: evaluaciones, cumplimiento con su cambio frente al período anterior, malas y seguimientos atrasados; tendencia del cumplimiento; resultado (buenas, regulares y malas); cumplimiento por labor, por responsable y por fiscal; lotes que requieren atención con su principal desviación; seguimientos por hacer.
  - **Evaluaciones**: la lista de todos los teléfonos, con buscador y filtro por resultado. Al tocar una se baja completa y se ve como en el teléfono que la hizo, solo para consulta.
  - **Informes en línea**: los mismos informes de Calidad (PDF, Excel, WhatsApp y KMZ) con las evaluaciones de todos los teléfonos, del período o de una sola.
  - En pantalla ancha (computadora o tableta) el tablero usa todo el ancho.
  - Lo que se baja queda en el teléfono para verlo sin internet y después solo se piden los cambios. Si al teléfono le quitan el permiso, o el administrador bloquea su modo administrador, se borra.
  - El administrador que entra con su PIN debe abrir antes Ajustes → Usuarios con la clave del panel; el Administrador de Calidad no necesita nada más.
- Quien no es Administrador de Calidad no puede leer las evaluaciones de otros teléfonos: internet revisa el permiso en cada consulta, y ningún teléfono ve el identificador de otro.
- El aviso del registro ahora dice que las evaluaciones de Calidad se guardan en línea con la ubicación de sus estaciones.
- Requiere ejecutar una vez `docs/supabase_v13_calidad_evals.sql` en Supabase (después del v12). Sin el script, la app sigue como antes y el tablero avisa qué falta.

## V041226V · 13-dic-2026 · Calidad: Administrador de Calidad e historial de parámetros
- **Administrador de Calidad**: un permiso nuevo, solo para Control de calidad. En el panel de Usuarios, cada teléfono tiene «Dar Adm. de Calidad». Ese teléfono puede cambiar los parámetros de calidad sin el PIN ni la clave del panel; no ve el panel de Usuarios ni cambia nada fuera de Calidad.
  - Puede haber varios. Darle el permiso a un teléfono también le activa el módulo; quitarle el módulo o suspenderlo le quita el permiso.
  - Internet revisa el permiso cada vez que se guardan parámetros: si se lo quitan, el teléfono vuelve a solo lectura.
- **Código del teléfono**: cada teléfono muestra un código corto en Ajustes → Estado de la app. El mismo código sale en el panel de Usuarios y en la pregunta de confirmación, para dar el permiso al teléfono correcto aunque dos personas tengan el mismo nombre.
  - Si dos teléfonos de la lista tienen el mismo código, el panel lo marca «(repetido)» y no deja dar el permiso a ninguno hasta quitar el que no corresponde.
- **Historial de parámetros** (Parámetros de calidad → Historial de cambios): quién guardó, cuándo y qué valores cambió (antes → después). Lo ven el administrador y los Administradores de Calidad.
  - Dice con qué permiso se guardó: «Administrador · con la clave del panel» o el nombre del Administrador de Calidad con el código de su teléfono (el nombre lo escribe cada quien; el código no se puede elegir).
  - Los parámetros que ya estaban confirmados quedan como primer registro.
- Si a un Administrador de Calidad le quitan el permiso con cambios sin enviar, esos cambios se descartan y su teléfono vuelve a usar los parámetros de internet: no quedan como «confirmados» solo en ese teléfono.
- Los parámetros se revisan también en internet (solo números, hasta 1 000 000) y un teléfono no puede enviar más de 20 cambios por día.
- Requiere ejecutar una vez `docs/supabase_v12_calidad_admin.sql` en Supabase. Sin el script, la app sigue como antes: solo el administrador cambia los parámetros.
- Este es el primer paso de tres: siguen las evaluaciones en línea con el tablero de indicadores y reportes, y después el tablero «En vivo».

## V041226U · 10-dic-2026 · Calidad: corrige «Enviar por WhatsApp» en Android
- En Android, «Informe listo · Enviar» no abría WhatsApp: Chrome dice que puede compartir el Excel pero lo rechaza al enviarlo, y la app lo confundía con un toque vencido. Ahora en Chrome (Android y Samsung Internet) el PDF va por la hoja de compartir y el Excel queda en Descargas, con el aviso de cómo adjuntarlo. En iPhone siguen yendo juntos.
- Si generar el informe tardó, la app ya no intenta abrir la hoja sin el toque: muestra de una vez «Informe listo para enviar» con el botón «Enviar».
- Si la hoja de compartir no se abre, los archivos quedan en Descargas y el aviso lo dice: ya no falla en silencio.

## V041226T · 10-dic-2026 · Calidad: fotos en los reportes, envío por WhatsApp y mejor maquetación
- **Enviar por WhatsApp** (en el detalle de una evaluación, y en Historial o Resumen para el período filtrado): genera el informe PDF y el Excel y abre la hoja de compartir del teléfono, con un texto de lote, labor, fecha y resultado.
  - Si el teléfono no deja compartir el Excel desde la app (Chrome en Android solo comparte PDF), el Excel queda en Descargas y el aviso explica cómo adjuntarlo en WhatsApp (clip → Documento).
  - Si generar el informe tardó y el teléfono ya no abre la hoja de compartir, el aviso trae el botón «Enviar».
- **Registro fotográfico en el informe PDF de cada evaluación**: las fotos tomadas con la app, grandes, con fecha y hora, coordenadas y precisión del GPS (o «tomada fuera del lote»). Si las fotos no están en el teléfono, el informe lo dice.
- **Anexo fotográfico en el informe PDF del período**: miniaturas de las fotos de las evaluaciones filtradas, con lote, labor, fecha, resultado y ubicación (hasta 60; si hay más, lo avisa).
- **Excel de la evaluación**: nueva sección «Registro fotográfico» con cada foto, cuándo y dónde se tomó y el nombre del archivo en «Excel y fotos (ZIP)». Las imágenes van en el PDF y en el ZIP.
- **Maquetación del PDF**:
  - Un título de sección ya no queda solo al pie de la página.
  - Una tabla no deja una o dos filas sueltas en la página siguiente.
  - «Método» va junto con su tabla de parámetros.
  - El anexo de fotos sigue en la misma página si hay espacio.

## V041226S · 08-dic-2026 · Calidad: informe técnico en PDF, mapa de estaciones con interpolación y Google Earth
- **Informe técnico en PDF de una evaluación** (detalle → Informe PDF), tamaño carta y con el logo de CASUR:
  - Resultado, % de cumplimiento, parámetros que cumplen y estaciones con GPS.
  - Datos generales y cada indicador frente a su parámetro, con cuántas mediciones quedaron dentro.
  - Un mapa por variable medida en las estaciones, con su leyenda y el parámetro.
  - La tabla de estaciones con latitud, longitud, precisión del GPS y valores; en rojo lo que no cumple.
  - Seguimientos, registro de correcciones, observaciones, método de muestreo y calificación, parámetros usados y líneas de firma.
- **Mapa de las estaciones con interpolación**: el polígono del lote y cada estación numerada en el lugar donde la ubicó el GPS: verde cumple, rojo no cumple, azul sin parámetro.
  - Entre estaciones, el valor se estima por inverso de la distancia ponderada (IDW, potencia 2), recortado al lote.
  - La escala tiene el parámetro en el centro: verde cumple, más oscuro cuanto más holgado; de naranja a rojo no cumple, más rojo cuanto más lejos.
  - Lejos de toda estación (más de 3 veces la separación típica, y al menos 30 m) no se estima y queda en gris. Con menos de 3 estaciones solo se muestran los puntos.
  - Trae flecha del norte, escala en metros y una nota que dice que entre estaciones es una estimación de la tendencia.
- **Variables del mapa por labor**:
  - Siembra y resiembra: yemas viables por metro, yemas dañadas, germinación a 30 y a 45–60 días.
  - Herbicida: malezas al aplicar, efectividad y caña dañada a 10 y 30 días.
  - Riego: lámina y agua que llega al lote.
  - Fertilización: dosis en estático, profundidad y distancia del cincel (cada muestra con su cincel más alejado del parámetro).
  - Despoblación: % por muestra.
  - Cosecha y otras labores: cumplimiento de cada punto y cada medición numérica.
- **Informe PDF del período** (Historial o Resumen → Informe PDF), con lo que muestra el filtro:
  - Conclusión en palabras y cifras.
  - Resúmenes por labor, por responsable y por finca.
  - Indicadores clave de cada ficha y lotes que requieren atención, con su principal desviación.
  - Seguimientos por hacer, lista de evaluaciones, parámetros vigentes y método.
- **KMZ para Google Earth** (detalle → KMZ, o Historial → Estaciones en KMZ, que junta todas las del filtro):
  - El polígono del lote y una marca por estación, coloreada según cumpla.
  - Al tocar una marca: la evaluación, el responsable, el fiscal, cada dato anotado, los valores calculados, las coordenadas, la precisión y la hora de toma (también como atributos para QGIS o ArcGIS).
  - Sirve para atender un reclamo.
- **Estaciones en el mapa** (detalle): muestra en el mapa de la app cada estación con su número y su color; al tocarla, sus valores y coordenadas. La barra de abajo trae «Ver la evaluación» y «Cerrar».
- Todo se genera en el teléfono, sin internet. Mientras se genera, el botón dice «Generando…». Las evaluaciones sin coordenadas (fichas anteriores) dan el PDF sin mapa, y no muestran los botones de mapa y KMZ.
- **Manual**: capítulo 15, «Reportes: PDF, mapa de estaciones, Google Earth y Excel», con cómo leer el mapa; botones del detalle y preguntas frecuentes.

## V041226R · 08-dic-2026 · Calidad: lo anotado no se pierde y se corrige fuera del lote
- **Fiscal de calidad**: el campo empieza vacío, con el ejemplo «Nombre Fiscal Calidad» en gris; ya no se llena con el nombre del teléfono. Es obligatorio para guardar (en cosecha y otras labores, «Evaluador»).
- **Herbicida → Dosis**: las sugerencias de nombres son solo la lista completa de productos (Pendimentalina 50 EC, Atrazina 90 WG…) y los que ya se escribieron en el teléfono. Ya no salen los nombres cortos de la versión anterior (Pentamin, Ametrina…), que estaban repetidos.
- **Lo anotado no se pierde**:
  - Una evaluación en curso por lote: se puede salir de una, empezar otra en otro lote y volver a cualquiera desde Calidad → Pendientes («Continuar»). Al empezar en un lote que ya tiene una en curso, se abre esa y el aviso dice cuál es; si es justo la que se tocó (el mismo seguimiento o la misma corrección), se abre sin aviso.
  - Todo se guarda al escribir y al salir de la app, y además en una copia de seguridad (IndexedDB): si la memoria del teléfono se llena, la app avisa con una franja fija y al abrir de nuevo recupera lo último de la copia.
  - Al abrir la app, si hay evaluaciones sin terminar, aparece «Continuar» (después de los otros avisos de inicio, como «App actualizada», sin taparlos).
  - Despoblación: la muestra escrita sin tocar «Agregar» queda guardada; al terminar, la app pregunta si la agrega (dentro del lote) o avisa que fuera del lote no entra.
  - Las lecturas de las calculadoras de riego (vertedero y área regada) quedan guardadas por estación. «Usar» respeta la cerca: fuera del lote no empieza una estación nueva, y dentro la ubica.
  - Despoblación: si se corrige una muestra y no se toca «Guardar», al terminar la app pregunta si guarda la corrección.
  - Con la app abierta en dos ventanas (la instalada y una pestaña del navegador), las evaluaciones en curso de una ya no borran las de la otra.
  - Con la cerca del lote cerrada ya no se borra en silencio lo que se escribe en una estación nueva: la app avisa.
  - «Todo Bueno» / «Todo Sí» solo llena lo que está vacío; lo ya marcado con otra respuesta se deja como estaba.
  - **Deshacer** al quitar un punto, una muestra o un producto, al borrar los datos de una estación, al usar «Todo Bueno», al descartar (también desde la hoja del lote, que vuelve a mostrar la evaluación en curso), al eliminar una evaluación o al quitar un seguimiento. Devuelve solo lo quitado, a su lugar: lo que se escribió después se conserva.
  - **Papelera de Calidad** (Calidad → Historial): lo eliminado, lo descartado y la versión anterior de cada corrección quedan 30 días, con sus fotos, y se pueden restaurar. Después se borran solos.
    - Restaurar nunca borra nada: si la evaluación ya está en el historial en otra versión, se cambian y la de hoy pasa a la papelera; la vuelta queda en el registro de correcciones. La versión de un seguimiento corregido devuelve solo ese seguimiento.
    - Una corrección descartada no vuelve si su evaluación está eliminada o si ese lote ya tiene otra en curso.
  - Con la memoria llena, una evaluación o corrección que no cabe (o cuya versión anterior no cabe en la papelera) no se guarda: sigue en curso, con un aviso claro. «Eliminar», «Descartar» y «Quitar este seguimiento de la evaluación» ofrecen hacerlo definitivamente, porque eso sí libera espacio.
- **Corregir fuera del lote**:
  - Lo ya anotado se corrige en cualquier lugar: los valores de las estaciones ubicadas, los puntos de las listas (ícono de lápiz) y las muestras de despoblación (tocar la muestra). Agregar una estación, un punto o una muestra nueva sigue siendo solo dentro del lote.
  - Las coordenadas no cambian nunca: se toman dentro del lote al anotar la primera medición; «Borrar los datos» de una estación conserva su ubicación; una estación sin ubicación no la toma fuera del lote.
  - Las fotos tomadas fuera del lote se guardan sin coordenadas.
  - Las estaciones de fichas viejas, guardadas sin coordenadas, se corrigen fuera del lote aunque se vacíe la casilla un momento.
  - Corregir un seguimiento hecho por el administrador como prueba no abre la cerca a otros usuarios.
  - **Registro de correcciones**: al guardar una corrección (de la evaluación o de un seguimiento) queda quién la hizo, cuándo, si fue dentro, en el borde o fuera del lote (con la distancia) y cada dato que cambió, antes → después. Cada muestra o punto se compara con el suyo aunque otro se haya quitado («Muestra 3 (ahora 2)»), y lo quitado queda con su valor. Se ve en el detalle y sale en el Reporte (con «Antes» y «Después» completos) y en los Datos base del Excel. La versión anterior queda en la papelera.

## V041226Q · 08-dic-2026 · Herbicida: productos y dosis editables, errores de otras apps y manual
- **Herbicida → Dosis**: los productos ya no son una lista fija. Cada producto tiene su nombre, su dosis y su unidad (L/ha, kg/ha, mL/ha o g/ha), y se pueden agregar, cambiar de nombre o quitar según lo que se aplicó ese día en campo.
  - Al escribir el nombre, la app sugiere los productos de uso común (Pendimentalina 50 EC, Atrazina 90 WG, Hexazinona 75 WG, Diuron 80 WG, Merlin 75 WG, Indaziflan 50 SC, Ametrina 50 SC, Terbutrina 50 SC, 2-4,D 60 SL, Envoke 75 WG, Asulox 40 SL, Halofor 75 WG, R-Dureza-Ph-Adhe) y los que ya se usaron en el teléfono; se puede escribir cualquier otro. La unidad se propone según la formulación (WG, WP, SG… en kg/ha; EC, SC, SL… en L/ha) y se puede cambiar.
  - Un producto con dosis y sin nombre no se guarda (la app regresa al paso Dosis). Las filas vacías se quitan solas.
  - Un producto Asulox con dosis pide la revisión de 30 días, igual que responder «Sí».
  - El detalle, el Reporte y los Datos base del Excel muestran cada producto con su dosis y su unidad.
  - Las fichas guardadas antes se siguen leyendo con sus casillas (Pentamin, Ametrina, 2,4-D…); al corregirlas, sus dosis pasan a la lista de productos.
- **Errores en campo**: ya no se anotan los errores de los navegadores internos de otras aplicaciones (por ejemplo «WebViewJavascriptBridge is not defined», que aparece al abrir el enlace de la app desde un chat o una red social). No son de la app: vienen de scripts que esa otra aplicación mete en la página (también se descartan los que vienen de archivos de otros sitios o de extensiones). Los errores de la app, incluidos los de sus botones, se siguen anotando. Se recomienda abrir la app desde su icono o desde Chrome.
- **Manual de uso de Calidad** en HTML y PDF, con imágenes de la app y ejemplos de cálculo resueltos. Se abre desde Calidad → Resumen → Manual de uso; después de abrirlo una vez con señal queda guardado en el teléfono y se puede leer sin internet (el PDF se descarga aparte).

## V041226P · 08-dic-2026 · Calidad: calificación por parámetro, parámetros del administrador y revisión contra los formatos
- **Calificación por parámetro**, como piden los instructivos: en cada ficha, cada resultado total (yemas viables por metro, lámina, efectividad, dosis…) se compara con su parámetro y queda «Cumple» o «No cumple». La ficha se califica con el % de parámetros que cumplen: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %. Las mediciones sueltas («8 de 9 puntos») quedan como detalle.
  - Las fichas guardadas antes se recalifican una vez con esta regla.
  - Cosecha y otras labores siguen con el % de mediciones dentro de la meta.
  - Una evaluación sin ningún parámetro queda «sin calificar»: no cuenta como 0 % en los promedios ni pinta el lote de rojo en el mapa.
- **Parámetros**: solo el administrador los cambia (Calidad → Resumen → Parámetros de calidad), con revisión de valores (sin negativos, % hasta 100, mínimo ≤ máximo). Al guardarlos quedan confirmados y llegan a los demás teléfonos por internet (script `docs/supabase_v11_calidad_param.sql`).
  - Mientras nadie los confirme son «valores de partida, sin confirmar», y así lo dicen la hoja de parámetros, el resultado, el detalle y el Excel. Las fichas calificadas con esos valores se recalifican solas cuando llegan los confirmados.
  - Siembra y resiembra: parámetros nuevos «Yemas por metro lineal (totales)» y «Cumplimiento del tapado» (90 % de los puntos entre el mínimo y el máximo).
- **Seguimientos**: herbicida a los 10 días siempre y a los 30 solo si se aplicó asulox (pregunta nueva y dosis de Asulox). Calicatas a las 24 h (liviano o franco) o 48 h (pesado). Despoblación: la 2.ª evaluación (150–160 días después del corte) aparece en Pendientes.
  - La fecha del seguimiento no puede ser anterior a la evaluación; fuera de la ventana del instructivo se pregunta y queda marcado. Antes de que toque, la app avisa.
  - Cada seguimiento tiene su «Resultados informados a», se puede quitar si se anotó por error y muestra a qué distancia y rumbo está la estación de la evaluación.
- **Fichas revisadas contra los formatos**: avisos ⚠ en datos imposibles (germinadas o dañadas más que yemas, recepción mayor que despacho, horas iguales, salida más liviana que el saco, caña dañada mayor que la contada), herbicida en el orden del formato (mezcla, protección, dosis y estaciones) con la caña de 2 surcos, fertilización con la unidad de la balanza en sacos y salidas, despoblación con la fecha del último corte o la siembra del lote y aviso fuera de la ventana.
- **Guardado más seguro**: las estaciones conservan su número al guardar; un punto que no se puede guardar por estar fuera del lote ya no se pierde sin aviso; el borrador se guarda al salir de la app; no se puede eliminar una evaluación con una corrección o un seguimiento en curso; se pregunta antes de guardar sin responsable de la labor.
- **Excel**: «X de Y parámetros cumplen», parámetros confirmados o sin confirmar, lámina y totales por muestra, total de salidas, efectividad por tipo de maleza, datos de cada seguimiento con su fecha y su fiscal, todos los seguimientos por hacer y la firma del responsable de la labor. El Excel solo no marca como exportado si hay fotos: para eso está el ZIP.
- Más rápido: las evaluaciones se leen una vez, la hoja del lote no se redibuja con cada lectura del GPS y el ZIP lee solo las fotos que necesita. En pantallas de 320 px el formulario deja más espacio para anotar.
- Revisión final:
  - Si otro teléfono confirmó parámetros más nuevos mientras estos esperaban señal, los de internet no se pisan: el teléfono baja esos, recalifica con ellos las fichas que había calificado con los que no se subieron y avisa al administrador.
  - Si se corta la señal justo después de subir los parámetros, el reintento ya no se confunde con un cambio de otro teléfono. Si la clave del panel cambió, la app la vuelve a pedir. Al cerrar la sesión de administrador, los parámetros que no se subieron siguen marcados como pendientes.
  - Una casilla con solo espacios ya no cuenta como 0, y un número negativo no se toma como dato (también en cosecha y otras labores ya guardadas, que se recalifican una vez). En el Excel, un negativo queda con «No cumple» en vez de perderse.
  - Las fichas de herbicida guardadas antes de la pregunta de asulox conservan su revisión de 30 días y su conteo de caña de 1 surco; sus casillas lo dicen, para contar el daño en el mismo surco.
  - En el resumen por labor y en los indicadores clave del Excel, la 1.ª y la 2.ª evaluación de despoblación son filas distintas. En la hoja de datos base, los resultados de un seguimiento llevan la fecha y el fiscal del seguimiento, no los de la evaluación.

## V041226O · 05-dic-2026 · Leyenda en una sola fila y panel de Usuarios compacto
- En la leyenda, las capas rápidas van siempre en una sola fila: Zona y TCH con su nombre; Renovación (flecha circular) y Programa de cosecha (calendario) como iconos. Al final, a la derecha, queda el icono de capas, que abre la lista completa.
  - El icono de capas ya no baja a una segunda fila, que dejaba un espacio vacío grande en teléfonos angostos o con letra grande.
  - Programa de cosecha solo aparece en los teléfonos que tienen el módulo de Cosecha.
  - En los teléfonos angostos los botones van más ceñidos para que los cinco quepan sin deslizar.
- Panel de Usuarios (administrador): las opciones de cada teléfono (enviar aviso, qué ve, dar Cosecha, dar Calidad, coordinador, suspender y borrar) van plegadas. Se abren al tocar la fila del teléfono o su flecha, de una en una. Los módulos que ya tiene cada teléfono se siguen viendo en las etiquetas junto al nombre.
  - Al dar o quitar un permiso, el teléfono queda con sus opciones abiertas para seguir con el siguiente.

## V041226N · 05-dic-2026 · El mapa abre por zona y la leyenda ofrece tres capas
- El mapa abre coloreado por **Zona**. Aplica a los teléfonos nuevos y, una sola vez, a los que estaban en «Sin color». Quien después elija «Sin color» u otra capa la conserva.
- La leyenda (el cuadro de la capa, que luego se pliega) ofrece arriba solo tres capas: Zona, TCH 26/27 y Renovación. La activa queda resaltada.
  - El botón con el icono de capas, al final de esa fila, abre la hoja de capas con la lista «Colorear lotes por» ya desplegada, donde están las demás (plantillas y socas, semana de corte, riego, variedad, edad, destino y las de Cosecha y Calidad).
  - Con la leyenda plegada sigue el botón ⇄ para volver a la capa anterior.

## V041226M · 05-dic-2026 · Modo vuelo a dos toques y hoja de capas más corta
- Selector de modo en el mapa: junto al botón de capas hay un botón con el icono del modo actual. Al tocarlo se abre en tres iconos, sin texto: helicóptero (vuelo), camioneta (vehículo, el modo por defecto) y persona (caminando). Se elige uno y se vuelve a cerrar. El modo vuelo queda a dos toques, sin abrir ninguna hoja.
  - Vehículo y caminando son los mismos perfiles de «Cómo recorre el campo» de Ajustes, y los dos sitios quedan sincronizados. «Punto fijo» sigue eligiéndose solo en Ajustes.
  - Para pasar de vuelo a vehículo o caminando la app pide confirmar que termina el vuelo, y guarda el recorrido como antes.
- Hoja «Capas y herramientas»:
  - Arriba va el mismo selector de tres iconos, más grande. Solo el modo activo lleva su nombre, en una línea debajo. A su lado quedó «Preparar vuelo» (o «Aterrizar» si está en vuelo). Se quitaron los botones «Modo vuelo» y «Preparar vuelo» que estaban al final de la hoja.
  - «Mapa base», «Al tocar el mapa» y «Colorear lotes por» muestran solo la opción activa. Al tocar el grupo se despliegan las demás; al elegir, se pliega. En un teléfono normal la hoja completa cabe sin desplazarse.
- Modo vuelo, lote sobrevolado: además del código y la finca, muestra la variedad, el estado (Bien, Atención o Crítico) y una fila con el área, las t/ha estimadas, las toneladas, el número de corte con la edad y la fecha en que se corta. Al tocar el lote se abre su ficha.
  - Los botones del panel de vuelo («Marcar», «Aterrizar» y el lote) ya no pierden el toque cuando el panel se redibuja con una lectura del GPS en ese instante.
  - El aviso «Va a más de 80 km/h. ¿Está en vuelo?» ahora trae el botón «Activar».
- Iconos nuevos: helicóptero más reconocible, camioneta y persona caminando.

## V041226L · 05-dic-2026 · Calidad: se evalúa dentro del lote, formulario por pasos
- La evaluación se empieza desde el lote: se toca el lote en el mapa y su tarjeta trae la tira «Calidad», que abre la hoja de Calidad del lote (labor a evaluar, seguimientos que tocan y evaluaciones anteriores de ese lote). Ya no hay un campo libre para escribir el código del lote.
- Cerca del lote (GPS): solo se puede empezar una evaluación, una estación, un punto o una muestra con el teléfono dentro del polígono del lote. Así cada estación queda con sus coordenadas, tomadas dentro del lote.
  - Se acepta el borde del lote con un margen igual a la precisión del GPS (entre 10 y 30 m). Con una precisión peor que ±50 m, o con una lectura de más de 30 segundos, no se puede anotar.
  - La tarjeta, la hoja y el formulario dicen siempre dónde está: «En el lote», «En el borde», «A 240 m», «GPS ±80 m», «Sin señal GPS» o «GPS apagado» (con botón para activarlo).
  - Con el teléfono quieto en una estación el GPS puede dejar de dar lecturas: con el formulario abierto, la app le pide una nueva cada pocos segundos para que la cerca no se cierre sola.
  - Lo que ya se anotó se puede corregir en cualquier lugar (un número mal escrito, las observaciones, a quién se informó). Terminar y guardar también.
  - Los seguimientos (germinación, efectividad, calicatas) también se anotan dentro del lote.
  - El administrador puede probar el formulario desde fuera del lote: la app pide confirmarlo y la evaluación queda marcada «fuera del lote» en la lista, en el detalle y en el Excel.
- Formulario por pasos: «Datos» → una pantalla por sección de la ficha (Estaciones, Mezcla, Protección, Dosis, Calibración…) → «Cierre». Arriba quedan fijos la labor, el lote y el estado del GPS; abajo, el resultado en vivo y un solo botón que dice a dónde lleva («Estación 4», «Cierre»).
- Textos que se salían: los botones de opción («Liviano / Franco / Pesado», «Retoño / Pre-corte», «Bueno / Malo») ahora miden lo que mide su texto y bajan de fila si no caben. Los campos van de dos en dos (tres los cortos) con las casillas alineadas; el que lleva ayuda ocupa la fila completa. Las listas de comprobación (mezcla, equipo de protección) son filas con el nombre a la izquierda y la respuesta a la derecha. Los parámetros, una fila por meta.
- Pestaña Calidad en tres vistas: «Pendientes» (evaluación en curso, seguimientos que tocan y aviso de datos sin exportar), «Historial» (evaluaciones, con filtro de labor y período) y «Resumen» (cifras, por labor, por responsable, Excel y parámetros). Si está dentro de un lote, la pestaña ofrece «Evaluar aquí».
- En la tarjeta compacta, con Calidad activado, la tira de Calidad ocupa el lugar de la tira del histórico de TCH (que sigue en la tarjeta completa).
- Corregido: la pregunta al guardar decía «estacións» en vez de «estaciones».

## V041226K · 05-dic-2026 · Avisos del administrador a los teléfonos
- Panel de Usuarios: botón nuevo «Enviar aviso a los teléfonos». El aviso es de texto (hasta 300 letras) y va a quien se elija:
  - «En línea ahora»: los teléfonos con la app abierta en los últimos 5 minutos.
  - «Todos»: todos los teléfonos registrados.
  - Un solo teléfono, con el botón «Enviar aviso» de su fila.
  - «Solo este teléfono (prueba)», para ver cómo llega.
  - Los teléfonos suspendidos no reciben avisos.
- En el teléfono del técnico el aviso aparece en una tarjeta arriba de la pantalla, por encima de lo que esté haciendo, y se queda hasta que toca «Leído». Si hay varios, se leen uno por uno. El técnico no puede responder.
- Llega con el aviso de uso: en menos de 2 minutos si la app está abierta; si está cerrada, al abrirla con internet. No suena con la app cerrada.
- El panel muestra los avisos de los últimos 30 días, con cuántos teléfonos lo leyeron y a quién le falta. Cada aviso se puede quitar: quien no lo había leído deja de verlo.
- «Leído» funciona sin internet: se avisa a la nube en la siguiente conexión.
- Ajustes → Estado de la app → «Avisos recibidos» guarda los últimos 30 avisos leídos.
- Script nuevo docs/supabase_v10_avisos.sql. Sin él la app funciona igual: el panel dice que falta y los teléfonos no preguntan por avisos.
- Pruebas nuevas: envío, llegada, «Leído» sin conexión, quitar un aviso y la app sin el script.

## V041226J · 05-dic-2026 · Control de calidad con las fichas de campo de CASUR
- Calidad trae las seis fichas de los formatos CS-CLA para digitar directo en el teléfono. Conservan la lógica del formato de papel, con un diseño pensado para el campo:
  - Siembra (for-004) y Resiembra: yemas, esquejes, yemas dañadas por causa y tapado a 0, 5 y 10 m, estación por estación. La app calcula yemas viables por metro, % de daño y cumplimiento del tapado.
  - Riego por gravedad (for-005): aforos de despacho y recepción, horas, área y regadores por muestra. Calcula la lámina aplicada, el agua que llega al lote y el área por regador.
  - Herbicida manual (for-006): malezas por m² (gramínea, hoja ancha, ciperácea), orden de la mezcla, equipo de protección y dosis.
  - Fertilización mecanizada (for-008): calibración en estático, evaluación dinámica con el área del GPS, eficiencia de cada salida, y profundidad y distancia del cincel.
  - Despoblación (for-003): metros sin caña por muestra y % de despoblación.
- Se llena una estación a la vez, con botones grandes para avanzar. Cada estación guarda su punto GPS. El resultado se va calculando mientras se digita y la casilla se pinta en verde o rojo según el parámetro.
- Calculadoras dentro de la ficha:
  - Aforo con vertedero: se digita el ancho y la carga y da los litros por segundo (la tabla del instructivo de riego).
  - Área regada: largo × surcos × distancia entre surcos.
  - Factor de fertilización: sale solo con la distancia entre surcos y el encallado (la tabla del instructivo), en kg o en lb.
- Seguimientos: la misma evaluación recibe después la germinación a 30 y a 45–60 días, la efectividad del herbicida a 10 y 30 días y las calicatas del riego. La lista de Calidad avisa cuándo toca cada uno y cuáles están atrasados.
- Parámetros: botón nuevo «Parámetros de calidad» con las metas de cada ficha. Los instructivos remiten a «los parámetros indicados por la gerencia agrícola», así que la app trae valores de partida para revisar. Cada evaluación guarda los parámetros con que se calificó; al cambiarlos se puede recalificar lo guardado o dejarlo igual.
- La calificación no cambia: % de mediciones dentro del parámetro. Bueno desde 90 %, Regular de 75 a 89 %, Malo por debajo de 75 %.
- Excel nuevo, en dos hojas:
  - «Reporte»: informe ejecutivo con el logo, cifras del período, resumen por labor y por responsable, indicadores clave, lotes que requieren atención, seguimientos por hacer, las evaluaciones y los parámetros. Listo para imprimir, con encabezado repetido y número de página.
  - «Datos base»: una fila por dato (fecha, lote, labor, responsable, etapa, sección, muestra, variable, valor, parámetro, cumple, latitud y longitud), con filtro, para tablas dinámicas.
  - Cada evaluación tiene además su propio Excel (botón «Excel» al abrirla), con resultados, tablas por estación y líneas de firma.
  - El archivo va comprimido: un informe con 8 evaluaciones y 639 datos pesa 123 KB (sin comprimir pesaba 970 KB).
- Cosecha (corte manual y mecánico), madurante, preparación de suelo y control de malezas siguen con la lista de puntos de muestreo. Las evaluaciones guardadas con la versión anterior se siguen viendo y exportando.
- La lámina de riego se calcula con 3,600 segundos por hora (1 L/m² = 1 mm). El formato de papel dice 36,000, que da diez veces más.
- Pruebas nuevas: digitación de una ficha, cálculos contra los instructivos, seguimiento, parámetros y los dos Excel.

## V041226I · 05-dic-2026 · Auditoría, paquete 3: exactitud de los reportes y optimización
- Meta y capacidad con fecha de vigencia:
  - Cada cambio de meta o de capacidad de un frente rige desde una fecha: la que elija el coordinador o el día en que lo hizo. Lo programado y la meta de los días anteriores ya no cambian.
  - La hoja «Meta y transporte» tiene «La meta rige desde». La capacidad del frente rige desde el día que se está mirando.
  - El parte diario, el avance de la semana, la curva de la zafra y el Excel usan la meta de cada día. La meta acumulada es la suma de esas metas.
- Un frente que terminó todos sus lotes ya no aparece con «programado 1,500 t, báscula 0» en los días siguientes; dice «Terminó su cola de lotes».
- «Marcar terminado»: si el lote tiene báscula de días anteriores, el botón principal lo termina el día de su última entrega, para que cuente en su semana. También está «Terminado hoy».
- Una báscula registrada después de la fecha de «terminado» mueve esa fecha a la nueva entrega.
- Tiempos perdidos: las toneladas perdidas se calculan con la capacidad normal del frente, también en un día marcado sin corte. Antes un día sin corte con 24 h perdidas daba 0 t. Una parada de todos los frentes cuenta en cada frente que ese día tenía programa.
- Importar báscula:
  - Propone marcar terminados los lotes que el frente ya dejó: su última entrega es anterior a por lo menos 2 días en que el mismo frente entregó otros lotes, y llevan la mitad o más de lo estimado. Se puede desmarcar.
  - Los lotes que el frente dejó con menos de la mitad solo se avisan.
  - Un lote ya terminado con entregas posteriores queda terminado el día de su última entrega.
- La hoja del lote ya no se redibuja con cada sincronización si nada cambió. Si cambió, conserva lo que el coordinador estaba eligiendo. «Mover a otro frente» pide elegir el frente; ya no viene uno marcado.
- Optimización:
  - Polígonos simplificados a 1 m: de 1.31 MB a 0.56 MB comprimidos en la primera descarga. Los mismos 8,341 polígonos con las mismas propiedades. tools/actualizar_shape_y_aforo.py simplifica igual en cada publicación.
  - Descarga de datos incremental: tools/huellas_datos.py (corre al final de «Actualizar datos») escribe en metadata.json una huella de cada archivo, y el teléfono baja solo los que cambiaron. La primera vez después de esta versión se bajan todos una vez.
  - Avance → Zafra completa unas 14 veces más rápida (1.5 s → 0.1 s en un teléfono lento simulado).
  - Revisión automática de GitHub: el navegador de las pruebas queda guardado entre corridas.
- Errores en campo: la app anota los errores que tiene en cada teléfono (mensaje, parte de la app y versión; nada de los lotes ni de lo que escribe el técnico) y los manda con el aviso de uso. El panel de Usuarios muestra los de los últimos 7 días.
- Script nuevo docs/supabase_v9_errores.sql, para ver los errores en el panel. Sin él la app funciona igual y no los manda.
- Pruebas nuevas de cada punto.

## V041226H · 05-dic-2026 · Auditoría, paquete 2: protección de los datos de campo
- Datos que solo viven en el teléfono:
  - La app pide al navegador que no los borre aunque le falte espacio. «Estado de la app» muestra si quedó activado.
  - Avisa en Bitácora y en Calidad cuando hay registros sin exportar desde hace 3 días o más (o 20 o más), con un botón para exportarlos en ese momento. El aviso se quita al exportar todo.
- Calidad: botón nuevo «Excel y fotos (ZIP)». Las fotos de Calidad antes no tenían forma de salir del teléfono.
- «Borrar toda la bitácora» ya no borra las fotos de Calidad.
- «Buscar actualización»:
  - Ya no borra la copia sin internet antes de tener la nueva. La versión nueva se aplica solo si bajó completa; con mala señal sigue la anterior y se avisa.
  - Si no hay versión nueva, lo dice.
- Visitas:
  - Solo se da por finalizada una visita que quedó guardada. Con la memoria llena sigue abierta y ofrece «Reintentar». Al borrar o reanudar una visita también se verifica el guardado, y si falla el guardado automático de la ruta se avisa.
  - Si la pantalla se apaga o se pierde el GPS más de 90 s y la persona se movió más de 60 m, la ruta se corta en vez de unirse con una línea recta, y ese tramo no suma distancia. La visita en curso y el resumen dicen cuántos minutos faltaron.
  - Las rutas de visitas de hace más de 60 días se guardan con un punto cada 10 m, para que el archivo no crezca sin fin. Distancia, lotes, tiempos y cumplimiento no cambian.
- Bitácora: el hallazgo a medio escribir, con sus fotos, se guarda en el teléfono mientras se escribe, al tocar una foto (antes de abrir la cámara) y al salir de la app. Si Android cierra la app, al volver se ofrece «Retomar». Vence a los 7 días.
- No requiere script nuevo de Supabase.
- Pruebas nuevas de cada punto, más una prueba aparte de la actualización incompleta.

## V041226G · 05-dic-2026 · Auditoría, paquete 1: seguridad, importación, sincronización y orden de la cola
- Seguridad:
  - Panel de Usuarios: los botones ya no arman código con el identificador del teléfono. Un identificador con comillas no puede ejecutar nada en el teléfono del administrador.
  - El Excel de usuarios ya no trae el identificador de cada teléfono, que sirve de llave para el programa.
  - Fechas, horas y textos del programa se escapan en todas las pantallas.
  - Cada cambio del programa se revisa al aplicarlo: fechas reales, lotes y frentes del plan, horas HH:MM y números. Un cambio con datos raros se ignora en vez de romper el programa.
- Script nuevo docs/supabase_v8_seguridad.sql:
  - El aviso de cada teléfono solo acepta identificadores válidos, y se borran los registros con identificadores raros.
  - La nube revisa campo por campo cada cambio del programa.
  - Dos envíos al mismo tiempo se guardan en fila.
  - Nadie puede leer las tablas ni probar la clave del panel directamente.
  - Al final muestra si todavía existe la clave de ejemplo.
- Importar báscula:
  - El separador decimal se decide por columna, con un selector «Separador decimal». «28.540» ya no se lee como 28 540 en una columna con punto decimal.
  - El formato de fecha (día/mes o mes/día) se decide por columna, con un selector y un aviso si no se puede saber o si el archivo mezcla los dos. Fechas imposibles (31/02, año 3026) no entran.
  - No se importan las filas de antes de la zafra (más de 30 días antes del inicio), ni un lote y día con más del doble de lo estimado para todo el lote (casi siempre unidad o separador equivocados); la app avisa cuáles son.
  - Se reconocen el frente «7,1», los lotes con prefijo en minúscula («lote 603a») y las columnas después de la Z.
  - La columna «Fecha de quema» ya no se toma por la fecha de la entrega.
- Sincronización del programa:
  - El registro de la nube se guarda en IndexedDB en lugar de localStorage, que tiene un límite de unos 5 MB. Se pasa solo la primera vez, y si el teléfono se queda sin memoria, se avisa.
  - El envío y la lectura van por separado: si el envío falla, el teléfono igual recibe los cambios de los demás.
  - La lectura sigue hasta traer todo.
  - Las tandas se achican si la señal es lenta.
  - Un cambio que la nube rechaza sale de la cola y queda en «Rechazados» para revisarlo.
  - Si el teléfono dejó de ser Coordinador, sus cambios sin enviar ya no se aplican y se pueden descartar.
  - Los cambios se aplican por la hora en que se hicieron (gana el último). Un teléfono que estuvo sin señal ya no pisa lo que otro cambió después.
  - «Actualizar» dice si no hay internet o si ya se estaba actualizando.
- Orden de la cola:
  - «Subir uno», «Bajar uno», «Cortar a continuación» y «Mover a otro frente» calculan el lugar solo entre los lotes sin báscula. Antes, un lote en corte delante podía mandarlo a un lugar equivocado.
  - Los lotes en corte no se reordenan.
- Requiere ejecutar docs/supabase_v8_seguridad.sql en Supabase. Sin ese script la app funciona igual, pero sin las revisiones de la nube.
- Pruebas nuevas de cada arreglo.

## V041226F · 04-dic-2026 · Programa de cosecha (fase 3): avance, curva de zafra, transporte e importar báscula
- Vista nueva «Avance» en Cosecha, con dos modos:
  - Semana (lunes a domingo, con flechas): báscula contra meta, programado y plan original; gráfica por día (báscula, programado y meta); tabla por frente con horas perdidas y lotes terminados; tiempos perdidos por causa; lotes terminados con TCH real; resumen para enviar como imagen por WhatsApp.
  - Zafra completa: molienda real y % del plan, promedio diario contra la meta, fin proyectado contra el fin del plan, lotes terminados; curva de avance (real, proyección del programa ajustado, meta y plan original, con detalle al tocar un día); tabla por semana (toque una para ver su detalle); por frente: báscula, lo que falta, lotes terminados, TCH real contra plan, horas perdidas y transporte; tiempos perdidos de la zafra por causa.
- Importar báscula: Excel (.xlsx) o CSV del ingenio, por boleta o por lote y día. Reconoce las columnas Fecha, Lote, Toneladas o peso neto, Frente y Viajes (se pueden cambiar), la unidad (t, kg, libras o quintales) y la fila de encabezados; suma por lote y día y cuenta los viajes; avisa de los lotes que no están en el plan. Lo importado reemplaza la báscula de ese lote y día. Los envíos grandes a la nube van en tandas.
- Transporte: viajes (camiones o rastras) en cada registro de báscula; carga promedio por viaje real de cada frente, o la carga estándar que pone el coordinador en «Meta y transporte»; tabla «Transporte necesario» con los viajes del día por frente; viajes en el parte diario y en el Excel.
- Horas perdidas por frente: una parada de todos los frentes cuenta en cada frente que cortaba (los totales coinciden con la suma de los frentes).
- Excel del programa: hoja nueva «Semanas»; viajes en Báscula y Avance diario.
- No requiere script nuevo de Supabase.
- Pruebas nuevas: importar Excel y CSV, transporte, avance semanal y de zafra.

## V041226E · 04-dic-2026 · Programa de cosecha (fase 2): báscula, tiempos perdidos y parte diario
- Báscula: el coordinador registra las toneladas entregadas por lote y día (botón «+ Báscula» en cada frente o en la hoja del lote), con el frente que lo cortó y si el lote quedó terminado. Sugiere los lotes del programa de ese frente y muestra lo ya registrado ese día.
- Avance real: un lote con báscula pasa a «en corte» y se corta primero; lo que falta se reprograma con las toneladas pendientes. El día de hoy descuenta lo ya entregado. Al terminar un lote se calcula su TCH real contra el del plan.
- Días pasados: molienda real (báscula) contra la meta y lo programado, por frente y por lote.
- Tiempos perdidos: por frente o para todos los frentes, con causa, hora de inicio y fin (o horas) y nota. Calcula las toneladas perdidas aproximadas según lo programado. Lista oficial de causas que el coordinador puede ampliar o desactivar.
- Parte diario: molienda real, meta, cumplimiento, programado; tabla por frente (programado, báscula, %, horas perdidas); lotes cortados y terminados con TCH real; tiempos perdidos por causa y acumulado de zafra. Se envía como imagen por WhatsApp.
- Excel del programa y avance: hojas nuevas Avance diario, Báscula y Tiempos perdidos; Programa por lote con báscula, TCH real, inicio real y terminado.
- No requiere script nuevo de Supabase (usa el v7).

## V041226D · 04-dic-2026 · Programa de cosecha (fase 1)
- Vista nueva «Programa» en Cosecha (la primera): por día, los lotes que corta cada frente con sus toneladas, y la molienda programada del día contra la meta (4,800 t/día de presupuesto). Próximos 7 días, lotes atrasados contra el plan, lotes fuera de programa y fin de zafra proyectado.
- Reprogramación automática: la cola de lotes de cada frente (orden de la secuencia del plan) se corta día a día con la capacidad del frente; cualquier cambio recorre las fechas de los lotes que siguen. La semana del plan original queda como base para medir atraso o adelanto.
- Permiso nuevo «Coordinador de cosecha» (Usuarios → «Dar Coordinador»). El coordinador puede: cortar un lote a continuación, subirlo o bajarlo en la cola, moverlo a otro frente, sacarlo del programa con motivo y reincorporarlo, marcarlo terminado, corregir sus toneladas (re-aforo); cambiar la capacidad de un frente, las toneladas de un día, un día sin corte (un frente o todos) y la fecha de inicio de un frente; y la meta diaria.
- Los cambios se guardan en Supabase y todos los teléfonos con Cosecha ven el mismo programa. Sin internet, los cambios del coordinador esperan en su teléfono y se envían solos. Requiere ejecutar docs/supabase_v7_programa.sql.
- Mapa: capa «Programa de cosecha» (en corte hoy, próximos 7 días, más adelante a tiempo o atrasado, terminado, fuera de programa). Tarjeta del lote: «Programa ajustado» con su atraso o adelanto.
- Excel del programa: Molienda diaria, Programa diario (frente y lote por día) y Programa por lote contra el plan.
- Pruebas nuevas del programa (216 comprobaciones).

## V041226C · 04-dic-2026 · Ajustes por módulos y Visita dentro de Ajustes
- Barra de abajo: sale Visita; Usuarios queda siempre visible para el administrador. Máximo 7 botones: Mapa, Bitácora, Cosecha, Calidad, Resumen, Usuarios y Ajustes.
- Ajustes rediseñado como menú de módulos, cada uno con un resumen de su estado: Visita de campo, Mis preferencias, Ubicación y recorridos, Estado de la app, Administración de datos y Usuarios de la app. Un toque abre solo ese módulo; «‹ Ajustes» o Atrás vuelve al menú.
- Visita de campo se abre desde Ajustes (también desde el tablero del día y el aviso de visita en curso); mientras está abierta se marca Ajustes en la barra.
- Pruebas nuevas: menú de Ajustes, módulos y Atrás, Visita dentro de Ajustes y barra de 7 botones del administrador (183 comprobaciones).

## V041226B · 04-dic-2026 · Control de calidad agrícola
- Módulo nuevo «Calidad» (solo con permiso: el administrador y cada teléfono al que él se lo activa en Usuarios con «Dar Calidad» / «Quitar Calidad»). Requiere ejecutar docs/supabase_v6_calidad.sql en Supabase.
- Formatos de evaluación con metas propuestas:
  - Cosecha: corte manual y mecanizado (pérdidas t/ha, altura de tocón, despunte, cepas arrancadas, materia extraña, calidad de quema).
  - Siembra: siembra (yemas por metro, fallas, profundidad, tapado, distancia entre surcos) y germinación.
  - Aplicaciones: fertilización, herbicida y madurante (dosis, cobertura, ubicación, control, daño, equipo calibrado).
  - Suelo, riego y malezas: preparación, riego y cobertura de malezas.
- Cada evaluación toma 5 puntos con GPS por lote, observaciones y hasta 2 fotos. Resultado = % de mediciones dentro de la meta: Bueno ≥ 90 %, Regular 75–89 %, Malo < 75 %.
- Pestaña Calidad: evaluaciones del periodo, filtros por labor y días, resumen por labor y por contratista/frente/cuadrilla, detalle de cada evaluación y Excel (hojas Evaluaciones y Detalle). Las evaluaciones se guardan solo en el teléfono.
- Mapa: capa «Calidad» (buena, regular, mala, sin evaluación) y bloque de calidad en la tarjeta del lote con botón «Evaluar calidad».
- Barra de abajo: con 8 botones posibles, Usuarios pasa a Ajustes → Administración para dejar como máximo 7.
- Pruebas nuevas del módulo Calidad (168 comprobaciones).

## V041226A · 04-dic-2026 · Módulo Cosecha y Caña Intercambio (Sucuya)
- Módulo Cosecha solo con permiso: lo ve el administrador y cada teléfono al que él se lo activa en el panel de Usuarios («Dar Cosecha» / «Quitar Cosecha»). Sin permiso no aparecen el botón, la capa «Frente de cosecha» ni el bloque del plan en la tarjeta. Requiere ejecutar docs/supabase_v5_cosecha.sql en Supabase.
- Botón «Cosecha» en la barra de abajo con el plan de cosecha de la zafra 26/27 (Excel de logística):
  - cifras de CASUR (lotes, área, toneladas y TCH del plan), avance cosechado contra programado y la fecha de inicio de la zafra;
  - vistas Semana (lotes por frente en orden de secuencia; un toque abre el lote en el mapa), Frentes (toneladas, capacidad y días de corte), Calendario (toneladas por semana y frente) y Montelimar;
  - Excel del plan con 3 hojas: Plan de cosecha, Frentes y Montelimar.
- Las fechas del plan reemplazan la fecha programada de cada lote. Un lote repetido en el plan cuenta una sola vez (277, 2902, 531, 99207).
- Los 62 lotes de molienda que no están en el plan los cosecha Montelimar: conservan su fecha y se marcan «Cosecha Montelimar» en la tarjeta, en la capa «Frente de cosecha» y en la lista de Cosecha.
- Tarjeta del lote: frente en la línea de corte y, en la tarjeta completa, el bloque «Plan de cosecha 26/27» (frente y capacidad, fecha, semana y secuencia, tipo y condición del corte, edad al corte, TCH y toneladas del plan).
- Capa nueva «Frente de cosecha»: un color por frente y Montelimar aparte.
- Caña Intercambio: la finca Sucuya (KMZ, 55 campos, 573 ha) entra al mapa con contorno a trazos y su propia zona. Va aparte en Resumen (tarjeta propia en Panorama) y en Análisis (opción «Caña Intercambio»); no se suma a las cifras de CASUR.
- Datos: data/cosecha_zafra.json (tools/actualizar_cosecha.py) y data/intercambio.json (tools/actualizar_intercambio.py). El proceso de datos los regenera cuando cambian fuentes/Cosecha*.xlsx o fuentes/*.kmz.
- Barra de abajo: 5 botones; 6 con Cosecha o con Usuarios; 7 con los dos.
- Pruebas nuevas: fechas del plan, Montelimar, Intercambio aparte, Cosecha oculta sin permiso, pestaña Cosecha y su Excel (141 comprobaciones).

## V031226C · 03-dic-2026 · Edad desde la fecha más reciente: corte o siembra
- La edad del lote se cuenta desde la fecha más reciente entre el último corte y la siembra. Afecta a 181 lotes (plantillas sembradas después del corte), que antes mostraban edad de más.
- Tarjeta: la casilla Edad dice «meses · siembra» cuando cuenta desde la siembra; la ficha muestra «Fecha de siembra» y «Días desde la siembra».
- Capa Edad: «Edad (desde corte o siembra)».
- Datos: metricas_lote.json trae fecha_siembra y fecha_base_edad = la más reciente. El proceso de datos (tools/actualizar_shape_y_aforo.py) aplica la regla y lee una columna opcional «Fecha Siembra»; la plantilla (tools/generar_plantilla.py) la incluye.
- Prueba nueva: la edad de todos los lotes usa la fecha más reciente (108 comprobaciones).

## V031226B · 03-dic-2026 · Brújula, giro a mano y áreas de tablón
- Botón de la brújula en tres modos: Norte arriba → Brújula del teléfono (MAG, norte magnético, gira aunque esté detenido) → Rumbo del GPS → Norte arriba. También se elige en Ajustes → Orientación del mapa.
- Con Norte arriba el mapa se gira a mano con dos dedos (a partir de 12°, para no girar al pellizcar); un toque en la brújula lo devuelve al norte.
- Área de los tablones con dos decimales (tarjeta, lista de tablones y ficha: ha y mz).
- Tarjeta del hallazgo (imagen para compartir): encabezado «Registro de campo», sin «Negocios de Caña».

## V031226A · 03-dic-2026 · Sin aviso de novedades al actualizar
- Al abrir una versión nueva ya no aparece el aviso «CASUR Maps se actualizó… · Novedades». Las novedades siguen en Ajustes → Novedades.

## V021226B · 02-dic-2026 · Sin «Cargo o zona» en Ajustes
- Se quitó el campo opcional «Cargo o zona» de Ajustes (el registro ya solo pide el nombre; las zonas las asigna el administrador).

## V021226A · 02-dic-2026 · Zonas y fincas por usuario
- Registro: solo pide el nombre y apellido (se quitó «Cargo o zona»).
- Panel de Usuarios: botón «Qué ve» en cada teléfono para elegir zonas completas y/o fincas sueltas (con búsqueda). Sin nada marcado ve todo. Botones con texto: Qué ve · Suspender · Quitar.
- En el teléfono limitado solo se cargan esos lotes: mapa, búsqueda, Resumen, Análisis y Excel muestran solo lo permitido; el aforo por zona y el total se suman con sus fincas. Ajustes muestra «Puede ver». El administrador con el PIN siempre ve todo.
- Se aplica al abrir la app con internet (o en ≤ 2 min si está abierta). Requiere ejecutar docs/supabase_v4_alcance.sql en Supabase.
- Pruebas: teléfono limitado a una zona y una finca (101 comprobaciones).

## V301126G · 30-nov-2026 · Avisos más breves y capas reordenadas
- Avisos: los importantes (errores, ubicación bloqueada, actualización lista) se ven 15 s y tienen ✕; el resto (novedades, Deshacer, confirmaciones) máximo 5 s. Solo las descargas en curso quedan hasta terminar.
- Capas: orden Plantillas y socas · Renovación · Semana de corte (S. Corte en la leyenda) · TCH · Zona · Riego · Variedad · Edad · Destino · Sin color, en la hoja de capas y en los botones de la leyenda.

## V301126F · 30-nov-2026 · Cierre siempre a mano en la tarjeta completa
- Al bajar en la tarjeta completa aparece una barra delgada fija con el lote, la finca y la X. Mientras se desliza, la barra queda esmerilada y la X atenuada (sigue cerrando si se toca); al dejar de mover vuelve a verse sólida.

## V301126E · 30-nov-2026 · Tarjeta del lote más ordenada
- Las cuatro casillas (Zafra 25/26 · Optimista 26/27 · Estimado 26/27 · Edad) tienen etiquetas cortas de alto fijo, las cifras en la misma línea y la unidad debajo.
- El histórico pasa a una franja propia, siempre visible: línea de todas las zafras con el máximo (verde) y el mínimo (rojo) marcados con su valor, y «primero → último t/ha».
- Botones «Registrar hallazgo» y «Más» más bajos (44 px), en una línea. Fecha de corte en la franja abreviada: «corte 07 ene · S1».

## V301126D · 30-nov-2026 · Acceso directo del administrador
- Botón **Usuarios** en la barra principal, entre Resumen y Ajustes, solo en el teléfono del administrador (PIN desbloqueado), con el número de usuarios en línea.
- En el panel: «este teléfono» marca el suyo y un botón de papelera quita un teléfono de la lista (requiere `docs/supabase_v3_limpieza.sql`).
- Las pruebas automáticas ya no se registran como usuarios: la app no avisa cuando la controla un programa y las pruebas bloquean Supabase.

## V301126C · 30-nov-2026 · Registro obligatorio y suspensión de teléfonos
- **Registro obligatorio:** la primera vez que se abre la app pide «Nombre y apellido» (y cargo o zona, opcional); sin eso no muestra el mapa ni los datos. El nombre no se puede dejar vacío en Ajustes.
- **Suspender un teléfono** desde Usuarios de la app: al abrirla con internet ve «Acceso suspendido» y se borra su copia de los datos; queda suspendido aun sin internet. «Devolver acceso» lo recupera solo.
- **Panel:** nuevos hoy, sin nombre, suspendidos, cargo de cada usuario y gráfico de teléfonos activos por día (30 días).
- Requiere ejecutar `docs/supabase_v2_registro_bloqueo.sql` en Supabase.

## V301126B · 30-nov-2026 · Usuarios de la app (administrador)
- Cada teléfono avisa de forma anónima al abrir la app y cada 2 minutos mientras está a la vista: si está instalada, equipo, versión, escenario y el nombre puesto en Ajustes. No se envía la ubicación.
- En Ajustes → Administración (PIN) → **Usuarios de la app** (con la clave del panel): en línea ahora, con la app instalada, activos hoy y en 7 días, versiones en uso y la lista de teléfonos con la última vez que la abrieron; descarga en Excel.
- Datos en Supabase; la clave publicable solo permite llamar a las dos funciones de `docs/supabase_dispositivos.sql`.

## V301126A · 30-nov-2026 · Nueva dirección
- La app pasa a `kem111079.github.io/cmaps-nc-301126/`. El botón «Subir plantilla» de Administración apunta al repositorio nuevo.
- La dirección anterior se retira: los teléfonos que la tenían, al abrirla con internet, borran su copia de la app y de los datos de esa dirección y ven «Acceso retirado». La bitácora y las visitas del teléfono no se tocan.

## V291126D · 29-nov-2026 · Corrección encontrada por las pruebas automáticas
- En teléfonos de 320 px con una letra del sistema más ancha, el selector de escenario se salía 10 px de la pantalla. Ahora oculta la palabra «Escenario» en pantallas angostas, y las pestañas de Resumen achican su letra solas hasta caber completas con cualquier letra.
- Las pruebas suman un tercer caso: iPhone SE con letra del sistema ancha (90 comprobaciones).

## V291126C · 29-nov-2026 · Ajustes finales y pruebas automáticas
- El reporte de visita, el aviso «Dato a validar» y la hoja de lotes a validar dicen el TCH del escenario elegido.
- Tema oscuro revisado en 21 pantallas: sin cambios necesarios.
- **Pruebas automáticas en el proyecto** (`tests/pruebas.js`): 30 comprobaciones por equipo en Pixel 7 e iPhone SE. Corren solas en GitHub en cada propuesta de cambio a main.

## V291126B · 29-nov-2026 · Escenario optimista como principal
- **Selector de escenario** (Optimista | Estimado) arriba de Resumen y en Ajustes. Arranca en **Optimista** para todos; se recuerda en cada teléfono.
- Toda la app sigue el escenario elegido: Panorama (597,888 t · 65.7 t/ha en optimista), Zafra, Fincas, Análisis, Renovación (ganancia esperada con el optimista), capa del mapa («TCH optimista 26/27»), semáforo y franja de la tarjeta, «Ver en el mapa» y listas.
- La tarjeta del lote muestra el TCH del escenario como cifra principal y el del otro escenario al lado; en «Más», las toneladas de ambos.
- Pestañas de Resumen en el orden Panorama · Análisis · Zafra · Fincas · Renovación; las cinco caben completas en cualquier teléfono (sin cortar «Renovación»).
- Los Excel traen siempre las dos columnas (optimista y estimado) y dicen el escenario en el título. Si a un lote le faltara el optimista, se usa su estimado.

## V291126A · 29-nov-2026 · Nuevo ícono de inicio
- Ícono del teléfono renovado (acabado metálico 3D): la C plateada, el campo verde y el pin dorado con sus anillos, sobre azul petróleo a sangre, sin recuadro blanco ni relieve en el borde. Versión adaptable para Android incluida.
- Dentro de la app se mantiene el logo original de CASUR.

## V271126Q · 27-nov-2026 · N.º de corte agrupado
- En Análisis y su Excel, los cortes del 6.º en adelante se agrupan en **«+5 cortes»** (como en la capa Plantillas y socas): Plantilla, Corte 2, 3, 4, 5 y +5 cortes.

## V271126P · 27-nov-2026 · Análisis: tenencia, n.º de corte y administración
- Nuevas agrupaciones en Análisis: **Tenencia** (Propio, Arrendamiento, Productores), **N.º de corte** (Plantilla, corte 2 a 10 y 11 o más) y **Administración** (Administración directa frente a Productores).
- Nueva opción de zona **«Administración directa (sin Productores)»**: todo el análisis solo con 1-Sur, 2-Centro y 3-Norte.
- El Excel del análisis pasa a 6 hojas e incluye el bloque de Administración directa en cada una.

## V271126O · 27-nov-2026 · Análisis del aforo
- Nueva pestaña **Análisis** en Resumen: aforo ponderado por **variedad, riego o mes de cosecha**, para el **global o cada zona**. Por grupo: lotes, ha, toneladas, TCH 26/27 (barra), marca de 25/26 y Δ en los mismos lotes.
- Tocar un grupo abre sus lotes, con «Ver en el mapa» (resaltados) y Excel.
- **Excel del análisis:** una hoja por dimensión con el global y cada zona en bloques, subtotales, % del área y Δ.
- Los totales cuadran exactamente con el aforo oficial (toneladas de molienda / ha de molienda, incluido el lote de molienda sin estimado). El ranking por zona de Fincas ahora usa la misma regla (1-Sur 71.1).

## V271126N · 27-nov-2026 · Exportaciones en Excel
- Las exportaciones pasan de CSV a **Excel (.xlsx)** con formato: título y fecha de generación, encabezado en azul CASUR, filas alternas, filtros, encabezado fijo al desplazar, anchos de columna, números con miles y decimales, fechas reales y fila de totales.
- **Bitácora:** hoja «Registros» (con enlace al mapa) y hoja «Por finca» (pendientes, alta, media, informativos, resueltos, días abiertos). El ZIP con fotos incluye el Excel.
- **Lista de lotes** (Ver en el mapa / leyenda): variedad, riego, corte, TCH 25/26, estimado, Δ, toneladas, cosecha y semáforo; totales con TCH ponderado.
- **Ruta de visita:** hora, lote, finca y coordenadas.

## V271126M · 27-nov-2026 · Ajustes del Modo vuelo tras la primera prueba
- **Imagen del recorrido con contexto:** se dibujan los lotes de alrededor en gris; los recorridos o sobrevolados en azul y los «a la vista» en celeste, con su código.
- **Lotes a la vista:** además de los que el recorrido cruza por dentro, se cuentan los lotes a 100 m o menos del recorrido (también en vuelos ya guardados).
- **Recorrido en tierra:** si la altura nunca pasa de 30 m, el resumen y la imagen dicen «Recorrido en tierra» y no muestran «Altura máx. 0 m».
- «Ver ruta» resalta también los lotes a la vista.

## V271126L · 27-nov-2026 · Modo vuelo: grabación y marcas desde el aire
- **Grabación del vuelo:** al activar el Modo vuelo se graba el recorrido con altura y velocidad, y los lotes sobrevolados. Si la app se cierra, el vuelo se retoma al abrirla (con la misma altura de referencia). Los saltos imposibles del GPS no entran a la ruta.
- **«Aterrizar»** cierra el vuelo con un resumen: duración, distancia, lotes y hectáreas sobrevolados por finca, altura máxima y promedio, y las marcas. Imagen del vuelo para compartir y «Ver ruta» en el mapa.
- **Vuelos** en la pestaña Visita: resumen, ruta y borrar.
- **Marcar** (botón dorado del panel): deja en la Bitácora un «Seguimiento · Media» del lote de abajo con la posición del helicóptero, altura y velocidad; luego se le agrega nota o foto. Tocando un lote en el mapa, la tarjeta ofrece «Marcar desde el aire» para lotes vistos a distancia.

## V271126K · 27-nov-2026 · Modo vuelo (helicóptero), primera entrega
- **Modo vuelo** desde Capas y herramientas. La app lo sugiere sola a más de 80 km/h si además sube más de 60 m (o a más de 120 km/h).
- **Panel de vuelo:** altura aproximada sobre el punto de despegue (altitud GPS), velocidad, rumbo y el lote que está debajo con finca, TCH estimado, número de corte y color del semáforo. Sin confirmación de 8 s ni tarjetas que tapen el mapa.
- **Mapa:** se aleja según la velocidad (16 → 14) y la altura, gira con el rumbo y deja la posición en el tercio inferior para ver lo que viene. En vuelo se aceptan velocidades de hasta 350 km/h.
- **Preparar vuelo:** guarda el mapa base de toda la zona de lotes hasta acercamiento 14 (unos 1,200 cuadros) para volar sin señal. Los lotes ya están siempre en el teléfono.
- En vuelo la pantalla queda encendida y no vibra.

## V271126J · 27-nov-2026 · Administración de datos con PIN
- «Administración de datos» (plantilla de Excel, subida, archivos y volver a descargar) queda oculta tras un PIN de 6 dígitos. En el código solo se guarda una huella del PIN, no el número.
- Al acertar, queda desbloqueada 30 días en ese equipo; «Bloquear administración» la cierra antes. Tras 5 intentos fallidos se bloquea 5 minutos.

## V271126I · 27-nov-2026 · «Sin dato» separado en todas las capas
- Los lotes sin valor se separan en **Fuera de molienda** (gris liso; con su desglose: Semilla, Sin caña, Baja rent., Invest.) y la falta de dato propia de cada capa (gris rayado): Sin aforo, Sin fecha de corte, Sin grupo de corte, Sin propuesta, Sin fecha programada.
- Los % de la leyenda se calculan solo sobre las clases con color (en TCH, sobre el área de molienda): suman 100 %. Las filas grises muestran lotes y ha.
- La lista de una fila gris muestra lotes, área y desglose (sin toneladas ni TCH) y ordena por clasificación.

## V271126H · 27-nov-2026 · Resumen con textos mínimos
- Se quitan la frase de Panorama y las notas explicativas de Zafra, Fincas y Renovación (cómo se calcula, qué significa cada columna). Las definiciones quedan solo al dejar el dedo sobre el encabezado de cada tabla.
- Títulos cortos: «TCH 26/27 vs 25/26», «TCH por zona» con leyenda mínima, «Δ vs plantillas», «Δ vs máx. histórico».
- Lotes a validar en una línea: «20 a validar · +8,600 t · sin ellos +21.6 t/ha · Ver».

## V271126G · 27-nov-2026 · Resumen por bloques
- **Resumen en 4 pestañas internas:** Panorama · Zafra · Fincas · Renovación. Cada una muestra solo su bloque y la app recuerda la última.
- **Panorama** cabe en una pantalla: frase ejecutiva, 4 cifras clave (toneladas, TCH 26/27 frente a 25/26, área y % cosechado) y los accesos «Ver en el mapa».
- **Zafra:** avance de cosecha, hectáreas por mes, próximas semanas y Tablero de hoy. **Fincas:** TCH frente a 25/26, ranking por zona y finca, búsqueda y la tabla del aforo plegada.
- En tableta horizontal, Panorama queda fijo a la izquierda y la pestaña elegida a la derecha.

## V271126F · 27-nov-2026 · Fase 2, entrega 5: Ajustes claros y modo finca
- **Ajustes en tarjetas y sin términos técnicos:** Estado de la app (datos, fechas de corte, versión), Mis preferencias, Ubicación y recorridos. Lo de quien actualiza los datos (plantilla, archivos, espacio, volver a descargar) queda plegado en «Administración de datos».
- **Novedades:** al actualizarse la app aparece «CASUR Maps se actualizó · Novedades», con la lista de cambios en lenguaje sencillo. También desde Ajustes.
- **Modo finca:** al ver una finca en el mapa, sus lotes quedan resaltados en dorado y arriba aparece su resumen (lotes, ha, TCH); tocarlo abre la ficha y la ✕ quita el resaltado.

## V271126E · 27-nov-2026 · Fase 2, entrega 4: campo
- **Visita:** el aviso del mapa dice «Grabando» con un punto rojo que late, para saber con certeza que se está grabando la ruta.
- **Cierre de visita:** cumplimiento de la lista del día (porcentaje, barra y lotes que faltaron).
- **Bitácora:** búsqueda por lote, finca o nota, filtro por severidad y por categoría, con el número de registros que cumplen y «Quitar filtros».
- **Medición:** botón «Compartir» que genera una imagen con la figura sobre los lotes y el resultado (ha, mz, perímetro o distancia), lista para WhatsApp.

## V271126D · 27-nov-2026 · Fase 2, entrega 3: tableta y etiquetas sin cortes
- **Tableta horizontal:** la navegación pasa a una barra lateral (más alto para el mapa) y Resumen se ve en dos columnas: «Cómo vamos» a la izquierda y el aforo y la renovación a la derecha.
- **Etiquetas sin cortes:** se mide el ancho real de cada texto y no se dibujan etiquetas cortadas en el borde ni tapadas por el buscador, los avisos, la leyenda, la tarjeta o los botones. Funciona también con el mapa girado.
- El nombre de la finca va dentro de su lote más grande, no en el centro del recuadro (que podía caer fuera de la finca).
- Las etiquetas se recolocan cuando se abre o cierra la tarjeta, se pliega la leyenda o aparece un aviso.

## V271126C · 27-nov-2026 · Fase 2, entrega 2: tarjeta ejecutiva y cambio de capa rápido
- **Semáforo del lote** (Bien / Atención / Crítico) que junta el TCH estimado 26/27, su cambio frente a 25/26, la fecha de corte y los datos a validar, con el motivo principal a la vista. En «Más» se ven todos los motivos.
- **Franja ejecutiva** en la tarjeta: toneladas estimadas, diferencia en t/ha frente a 25/26 y días que faltan para el corte.
- **Cambio de capa en la leyenda:** fila de botones con todas las capas (un toque) y botón ⇄ en la píldora para volver a la capa anterior. Cada cambio ofrece «Deshacer».

## V271126B · 27-nov-2026 · Fase 2, entrega 1: resumen ejecutivo
- **Cómo vamos** al inicio de Resumen: frase ejecutiva, TCH estimado 26/27 frente a 25/26 en los mismos lotes, avance de zafra (cosechado y programado por mes) y lotes de las próximas 2 semanas de corte.
- **Ranking:** TCH por zona con la marca de 25/26 y la diferencia; 5 fincas con mayor y 5 con menor TCH. Se marcan las que tienen datos a validar.
- **Ver en el mapa:** Lotes TCH < 40, Corte de la próxima semana, Lotes a renovar y Lotes con fecha vencida de corte, cada uno con su número de lotes. Cada botón pone la capa, filtra, encuadra en el mapa y ofrece «Ver lista».
- **Lista de la clase filtrada** (también desde la leyenda): lotes, área, toneladas y TCH, encuadrar en el mapa y exportar a CSV.

## V271126A · 27-nov-2026 · Fase 1 de la auditoría (uso gerencial)
- **Capas:** la hoja se cierra sola al elegir una capa o un mapa base, con un aviso «Deshacer». Los interruptores no la cierran.
- **Leyenda:** se pliega sola a los 30 s o al primer arrastre o zoom, y queda como una píldora con el nombre de la capa; un toque la abre. Con un filtro de clase no se pliega sola y la píldora lo muestra con una ✕ para quitarlo. Filas con número de lotes, hectáreas y %.
- **Colores por categoría** (zona, riego, variedad, destino) con una paleta fija y legible; «Sin dato» siempre en gris. Nombres con tilde (Aspersión, Investigación…).
- **Vista general:** los lotes se dibujan según el nivel de zoom; de lejos ya no se ve una mancha negra.
- **Salidas naturales:** el botón Atrás de Android cierra la hoja, la tarjeta o la pestaña, y pide un segundo toque antes de salir. Tocar el mapa vacío cierra la tarjeta. El hallazgo a medio escribir queda como borrador.
- **Letra grande** sin desbordes; indicadores del Resumen que caben y cifras con un formato único. Resumen muestra las 10 fincas principales, con «Ver las 100».
- **Avisos** abajo, que se pueden cerrar y no tapan botones. La actualización no se aplica con un hallazgo a medio escribir.
- **Visita:** exige GPS, descarta saltos y lecturas imprecisas, y pide confirmación para finalizar, con opción de deshacer.
- **Bitácora:** sin registros duplicados por doble toque, lote de destino a la vista, «Deshacer» al borrar, y exportación CSV con hora local.
- **Datos coherentes:** histórico completo, un solo promedio, TCH estimados dudosos marcados como «Dato a validar» y nombres de lotes únicos.
- **Pantallas pequeñas (iPhone SE):** la acción «Registrar hallazgo» queda siempre a la vista, y los botones flotantes no se montan sobre el buscador.

## V181126J · 18-nov-2026
- **Corrección:** la capa Propuesta de renovación (y Plantillas y socas) salía "Sin dato" en teléfonos que habían descargado los datos con una versión anterior de la app. Ahora la app completa los archivos que falten en su copia local.
- Los datos nuevos se aplican solos al abrir; "Descargar datos de nuevo" vuelve a bajar todo lo publicado.
- **Ajustes** pasa a su propia pestaña (preferencias, datos, plantilla, actualización). **Resumen** queda solo con el aforo, la renovación y el tablero.

## V181126I · 18-nov-2026
- La app se actualiza sola al abrir cuando hay versión nueva (si no hay nada a medio hacer); si llega más tarde, avisa con un botón.
- Revisa si hay versión nueva cada vez que vuelve a primer plano.
- Botón "Actualizar la app" en Resumen → Datos, que fuerza la descarga de la versión publicada sin tocar registros, fotos ni visitas.

## V181126H · 18-nov-2026
- **Plantilla única de datos** `fuentes/Plantilla_CASUR_Maps.xlsx`: una fila por lote con aforo, fecha de cosecha, número de corte, renovación, zafra anterior y cortes reales. Reemplaza a los tres Excel sueltos.
- Las herramientas leen la plantilla; toneladas y grupo de corte se calculan solos.
- En Resumen → Datos: botones para descargar la plantilla y subirla a GitHub.
- El grupo de corte ahora cubre también los lotes fuera de molienda (97 más).

## V181126G · 18-nov-2026
- **Resumen de renovación** en la pestaña Resumen: lotes, área y TCH estimado por zona, con promedio y máximo histórico.
- **Delta esperado** = TCH estimado de las plantillas de la misma zona − TCH estimado del lote. **Delta techo** = máximo histórico del lote − TCH estimado. Ambos en t/ha y en toneladas.
- Al tocar una zona se listan sus lotes a renovar, ordenados por las toneladas que se ganarían.
- La tarjeta del lote muestra promedio y máximo histórico y, si se propone renovar, sus dos deltas.

## V181126F · 18-nov-2026
- Datos de renovación (`fuentes/datos_renovacion.xlsx`): 949 lotes con grupo de corte y propuesta de renovación; 222 lotes a renovar (2,408.87 ha).
- Capa **Propuesta de renovación**: Renovar / No renovar.
- Capa **Plantillas y socas**: plantilla y socas agrupadas por corte (2, 3, 4, 5 y más de 5).
- Tarjeta: etiqueta "Renovar", grupo de corte y propuesta; el resumen de finca indica cuántos lotes se renuevan.
- `tools/actualizar_renovacion.py` y paso en la acción de GitHub.

## V181126E · 18-nov-2026
- El tablero del día ya no se abre solo al iniciar la app; queda en Resumen → Tablero de hoy (se puede reactivar en Ajustes).
- Número de corte en las etiquetas del mapa (C6 = corte 6, PL = plantía), en el título de la tarjeta y en la imagen del hallazgo. Se puede ocultar en Capas.

## V181126D · 18-nov-2026
- **Giro del mapa más suave.** Nuevo ajuste "Giro del mapa": Suave (por defecto), Normal o Sin giro. En Suave el mapa gira solo a más de 6 km/h sostenidos, con el rumbo del tramo recorrido (13 m), ante cambios de 12° o más, como máximo cada 2 s y con un movimiento de 1 s. Quieto o caminando despacio no gira.
- El mapa se recentra al avanzar 4 m o más, con desplazamiento suave, en lugar de en cada lectura.
- Mini gráfico de la tarjeta: muestra el valor de la primera y la última zafra.

## V181126C · 18-nov-2026
**Diseño**
- Iconos de línea propios en lugar de emojis (se ven igual en todos los teléfonos).
- Transiciones suaves en tarjeta, hojas, pestañas y avisos; realce breve del lote al seleccionarlo.
- Tarjeta más limpia: "Lote / Tablón" pasa a un control pequeño junto al título; estado y fecha de corte en una sola línea.
- Pantalla de carga y pestaña Resumen con la marca CASUR.

**Visualización**
- Mini gráfico del TCH de las últimas zafras en la tarjeta.
- Al seleccionar un lote, el resto del mapa se atenúa.
- Leyenda interactiva: tocar una clase la resalta en el mapa.
- Progreso de la visita sobre el mapa (lotes de la lista visitados, tiempo y distancia).

**Práctica**
- Tema automático (oscuro de 7 p. m. a 5:30 a. m.) y tamaño de letra ajustable.
- Deslizar un registro: derecha lo resuelve, izquierda lo borra.
- Acciones principales fijas abajo en Bitácora y Visita; el botón de capas baja a la esquina inferior izquierda.

**Interactiva**
- Toque largo sobre un lote: menú rápido (registrar, lista del día, llegar, ficha, favorito, tablón).
- Tablero del día al abrir: pendientes, lotes por visitar, cortes de la semana y fechas vencidas.
- Confirmación animada al guardar.

## V181126B · 18-nov-2026
**Hallazgos georreferenciados**
- Un hallazgo solo se guarda con GPS: precisión de 30 m o mejor y el técnico dentro del lote o a menos de 50 m. Aplica también al registro rápido. El formulario muestra el estado del GPS en vivo.
- En severidad alta la foto es obligatoria.
- Al compartir se envía solo la imagen, sin texto ni enlaces. Los registros antiguos sin GPS no se comparten.
- La imagen muestra cada foto completa y centrada, sin recorte; lleva la coordenada, la precisión y la hora.

**Mapa**
- Hallazgos pendientes como puntos de color en la coordenada donde se registraron.
- Botón de vista de alrededores (aleja a unos 2 km y vuelve con otro toque).
- "Llegar" sale de la fila principal de la tarjeta y pasa al buscador, la lista del día, los lotes de una finca y los pendientes (al punto exacto). Queda también dentro de "Más".
- El seguimiento del GPS respeta el zoom elegido.

**Lote y visita**
- Historial de visitas del lote y días desde la última.
- Fotos del lote por fecha y comparación de dos fechas.
- Cierre de visita con resumen e imagen para enviar por WhatsApp.

## V181126 · 18-nov-2026
**Datos**
- El Excel de estimados trae `Fecha Cosecha`: 949 lotes con fecha programada (11-dic-2026 a 15-abr-2027).

**Cosecha programada**
- Tarjeta del lote: fecha de corte, días que faltan y semana calendario. Si la fecha ya pasó y no hay corte cargado, alerta de actualización.
- Al abrir, aviso con el número de lotes con fecha vencida.
- Nueva capa **Semana de corte**: resalta las dos próximas semanas calendario con corte programado y las fechas vencidas; esos lotes llevan la fecha en la etiqueta.

**Bitácora**
- "＋ Nuevo registro" desde la pestaña, sin pasar por el mapa: propone el lote del GPS o permite buscarlo.
- Registro rápido de un toque por categoría; nota y foto quedan opcionales.
- Pendientes: los registros de severidad media o alta quedan abiertos hasta marcarlos resueltos. Contador en la barra inferior y filtros Pendientes / Todos / Resueltos. El CSV incluye el estado.

**Corrección**
- Al buscar o abrir un lote con el GPS en seguimiento, el mapa ya no vuelve solo a la posición del GPS.

**Visita**
- Planificar la lista del día: buscar una finca y agregar todos sus lotes, solo los de prioridad alta o los de corte próximo; o agregar lote por lote.

## V171126D · 17-nov-2026
- Resumen de aforo: buscador de finca, productor o código de lote, con sus totales y acceso directo.
- Se retiran las notas explicativas del resumen (fórmula del TCH y conteo de suertes).
- Al abrir sin estar instalada, la app invita a instalarse.

## V171126C · 17-nov-2026
- **Selección por tablón:** en la tarjeta, "Ver lote / Ver tablón" (también en Capas). Por tablón se resalta solo ese polígono y se muestran su código, área en ha y mz, parte del lote y centro. Lista de tablones del lote para saltar entre ellos.
- **Colores de producción (TCH estimado):** < 40 rojo · 40–55 morado (sin cambio) · 55–70 mostaza · 70–85 verde · > 85 verde oscuro.
- **Capas:** se agregan Zona y Tipo de riego; se retiran TCH última zafra y Brecha contra óptimo.
- "TCH óptimo" pasa a llamarse **TCH optimista**.
- Se retiran los enlaces a Cronológico y CASUR Suertes; se conserva el histórico TCH del lote.
- **GPS:** se activa solo al abrir, con seguimiento. **Rumbo arriba** de vuelta (por defecto): el mapa gira con el avance y los toques y el arrastre se corrigen con el ángulo. Botón de brújula para alternar con norte arriba.

## V171126B · 17-nov-2026
**Datos**
- Excel de estimados actualizado: AIDOSA 90809, 90810 y 90815 pasan de Molienda a Semilla.
- TCH ponderado sobre hectáreas de molienda: 560,673 t ÷ 9,101.68 ha = **61.60** (óptimo 65.69). Semilla 472.98 ha y fuera 97.47 ha aparte.
- GeoJSON más liviano (7.35 → 6.19 MB) y resumen de aforo separado (78 KB).

**Aplicación (reescrita)**
- Pantalla: buscador siempre visible, tarjeta compacta del lote y barra inferior Mapa · Visita · Bitácora · Resumen.
- "Llegar" abre Google Maps hacia el lote; compartir lote por WhatsApp con enlace `?lote=`.
- Búsqueda por código, productor o finca, sin tildes; recientes y favoritos.
- Resumen de finca: área, toneladas, TCH y lotes en prioridad alta.
- Colorear por TCH anterior, TCH estimado, brecha contra óptimo, edad, variedad o destino, con leyenda en hectáreas.
- Etiquetas según acercamiento: finca → lote → tablón.
- Visita y recorrido unificados; lista de trabajo del día numerada en el mapa; pantalla encendida y vibración al entrar a un lote.
- Registro único (antes "observación" y "hallazgo"): editar, borrar con deshacer, dictado por voz, dos fotos reducidas, posición GPS real.
- Exportación ZIP de bitácora con fotos; reporte de visita con mapa de la ruta y fotos.
- Sin señal: abre al instante desde la copia local y solo descarga cuando cambian los datos; Leaflet incluido; mapa base con caché propia y "Guardar esta zona".
- Temas Campo (alto contraste), Claro y Oscuro; controles de 44 px o más.

**Retirado**
- `historico.html` y `produccion_historica.html` (datos de junio duplicados). El cronológico se abre en CASUR Suertes.

## V171126 · 17-nov-2026
- Shape `Shape_Casur_FNC_171126.gpkg` (8,341 polígonos) y primer Excel de estimados Z26/27 v2.
