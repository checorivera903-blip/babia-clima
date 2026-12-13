# Piloto: cargas vía INCO (Pharr) en el TMS

Las fechas son una propuesta de Logística: hay que confirmarlas antes de arrancar. Sin fecha de apagado el paralelo no termina.

| | Fecha propuesta |
|---|---|
| Arranque del piloto | lunes 4 de enero de 2027 |
| Revisión para decidir si se apaga el Excel | viernes 22 de enero de 2027 |
| Apagado del Excel en el alcance del piloto | lunes 25 de enero de 2027 |

## Alcance cerrado

- Cargas con ruta **vía INCO** (bodega INCO en Pharr) de **Walmart USA (WM)** y **BJ's (BJS)**.
- Todo lo demás (WMCAM y ruta directa por Cd. Hidalgo, WALMEX, Metro, Bercy y demás clientes) sigue como hoy y se ve en la app solo como consulta.
- La orden (PO, productos, cajas, precio de compra y de venta) se sigue capturando en el PROGRAMA durante el piloto. Pasarla a la app es la fase siguiente.

## Qué se captura solo en la app durante el piloto (alcance)

| Dato | Quién | Dónde en la app |
|---|---|---|
| Carrier MX y carrier USA | Logística | Carga → Operación |
| Recolección en INCO (fecha) | Logística | Carga → Operación |
| Hitos con hora: salió del empaque, recibido en INCO, salió de INCO, llegó al CD | Logística | Carga → Hitos |
| Resultado de entrega (entregada, parcial, rechazada) con cajas | Logística | Carga → Hitos |
| Cita: fecha, hora y folio | Citas | Carga → La cita |
| Rate cotizado y real, con moneda | Logística | Carga → Rates |
| Notas del día | Todos | Carga → Historial |

En el Excel, para el alcance, esas columnas (TRUCK MX, TRUCK US, PU DATE, PU REAL DATE, DLV DATE, VENDOR STATUS, WH STATUS, DLVD) **ya no se llenan** a partir del arranque: la app manda. El corte de la mañana se saca de la app (botón «Corte»).

## Qué tiene que pasar para apagar el Excel en el alcance

Todo esto durante 10 días hábiles seguidos antes de la revisión:

1. El 100% de las cargas del alcance tiene sus hitos registrados en la app el mismo día en que pasan.
2. El corte de la mañana sale de la app todos los días y Logística no tuvo que completarlo a mano.
3. Ninguna diferencia sin explicar entre la app y el PROGRAMA en cajas por PO.
4. Ningún conflicto de líneas abierto más de 24 horas.
5. La lectura del PROGRAMA no falló más de 1 hora seguida (se ve en la barra de la app).
6. Logística (Jorge e Iván) y Captura confirman que trabajaron solo en la app.

Si se cumplen, el 25 de enero esas columnas se marcan en gris en el Excel con la nota «se lleva en el TMS» para el alcance, y la app queda como la fuente de verdad de la operación de esas cargas.

## Si algo sale mal

- Una falla que impida registrar hitos por más de medio día: se vuelve a llenar el Excel para el alcance y se documenta el motivo; el piloto se extiende una semana.
- Pérdida o duplicado de datos en la base del TMS: se revierte con `revertirAV1()` (ver LEEME) y se revisa antes de reintentar.
