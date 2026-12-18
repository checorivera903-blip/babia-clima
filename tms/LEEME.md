# TMS Babia · Operación (v2)

App web de Google Apps Script con base en Google Sheets. Lee el PROGRAMA BABIA 26-27 y la hoja «Babia · GPS de cargas» **solo en lectura**; lo que se captura en la app vive en su propia base, «TMS Babia · operación».

## Archivos

| Archivo | Qué hace |
|---|---|
| `Code.gs` | Acceso y permisos (servidor), lectura del PROGRAMA y del GPS, fechas (incluye las interpretadas e inválidas), armado de cargas, etapas e hitos, excepciones y margen. |
| `Base.gs` | Base propia: esquema v2, sincronización e importación con IDs persistentes, conflictos y líneas retiradas, escrituras (carga, hitos, líneas, orden nueva, dividir, resolver conflicto), disparador, migración v1→v2 y reversión. |
| `Facturas.gs` | Robot de facturas: lee las facturas (XML/PDF) que llegan a logistics@, las guarda en Drive y las liga a su viaje; documentos de la carga (POD, BOL). |
| `Temp.gs` | Temperatura y recorders: recorder ligado a cada carga, lecturas (hoja de GPS y correos de DeltaTrak), reglas de alerta, falla del equipo contra problema de la carga, bandeja de viajes sin PO. |
| `app.html` | Pantalla (fuente). Tablero por etapa, Cargas, Excepciones, Programa editable, Unidades, detalle de carga, orden nueva, corte de la mañana. |
| `Index.html` | **Se genera**: `python3 tms/build.py`. Es lo que se pega en Apps Script (el JS va en base64 porque Apps Script rompía el script en texto plano). |
| `pruebas/` | Simulador de Apps Script y casos de prueba con datos de prueba (`node tms/pruebas/casos.js`, `node tms/pruebas/migracion.js`). |
| `PILOTO.md` | Piloto de cargas vía INCO: alcance, qué se captura solo en la app y cuándo se apaga el Excel en ese alcance. |

## Cómo funciona

- **Identidad.** Cada línea tiene un ID «L-…» y cada carga «C-…». No cambian si cambia la cantidad, la fila del PROGRAMA o el camión. La sincronización empareja PO por PO: misma fila y mismo ítem → mismo ítem y misma cantidad → un solo candidato por ítem. Lo que sobra:
  - fila nueva en el PROGRAMA → línea nueva;
  - línea del PROGRAMA que ya no está → **retirada** (se conserva con su historial y sale de los totales);
  - PO capturada en la app que no cuadra con la del PROGRAMA → **conflicto** visible para que alguien decida «es la misma» o «son distintas». Las líneas en conflicto no suman.
- **PO en dos camiones.** Si las líneas de una PO traen TRUCK MX distinto en el PROGRAMA, se separan en dos cargas. En la app también se puede «pasar las marcadas a otro camión».
- **Quién manda cada dato.** En la carga, cada campo dice **APP** o **PROGRAMA**. Lo que se cambia en la app pasa a mandar la app (el PROGRAMA ya no lo pisa). «usar PROGRAMA» lo regresa.
- **Fechas.** Las de PU/DLV que se pueden leer como mes/día o día/mes con dos resultados creíbles (entre 15 días antes y 60 después de la salida) se marcan **interpretadas**: no mueven el semáforo hasta que alguien las confirme en la carga. Las que no se entienden se marcan **inválidas** y la carga sigue visible.
- **Cargas visibles.** Todas las abiertas, sin ventana de días. Las de más de 10 días o sin fecha válida salen en su propio grupo (Cargas) y en Excepciones; el tablero avisa cuántas son.
- **Etapas e hitos.** Ruta vía INCO: salió del empaque → recibido en INCO → salió de INCO → llegó al CD → resultado de entrega. Ruta directa por Cd. Hidalgo: salió del empaque → cruzó → llegó al CD → resultado. Cada hito es un evento con hora y autor; así se mide cuánto lleva en INCO y cada tramo. Si no hay hito, se deduce del estatus del PROGRAMA y se muestra «sin hora».
- **Entrega.** La confirma el hito «Resultado de entrega» (entregada, parcial o rechazada, con cajas aceptadas y rechazadas). El GPS solo da ubicación y antigüedad de la señal. Rechazos y parciales no desaparecen hasta «Cerrar el caso».
- **Excepciones.** Cada una con responsable (Logística, Citas, Captura), próxima acción y vencimiento. Las 4 rojas más urgentes salen arriba.
- **Margen.** Venta − compra − caja/bolsa − I&O − RM − flete MX − flete USA, por caja. Flete por caja = rate de la carga (real si existe; si no, cotizado) ÷ cajas de la carga. Un rate en MXN se convierte con `TIPO_CAMBIO` (propiedad del script). Sin rate en la app se usa el flete por caja del PROGRAMA. Si falta compra o venta, la línea dice «sin calcular»; si falta un flete o se usó el cotizado, el margen es **provisional** y se lista qué falta. Caja/bolsa, I&O y RM vacíos cuentan como 0 (así lo dice la pantalla).
- **Permisos.** El autor sale de la cuenta de Google en el servidor (`Session.getActiveUser`). Roles en la pestaña `usuarios` de la base: `admin`, `direccion`, `captura`, `logistica`, `administracion`, `citas`, `consulta`. Compra, venta y margen solo viajan a quien tiene permiso de dinero; los rates, a dinero o logística. Cada escritura valida el permiso en el servidor.
- **Dos personas a la vez.** Cada carga y línea tiene un número de versión. Si alguien guardó antes, el segundo guardado se rechaza con quién y a qué hora, y la pantalla se recarga. Las escrituras de la app tocan solo la fila que cambia. La sincronización reescribe la tabla `lineas` completa bajo candado (ver Límites).
- **Sincronización.** Hoy NO existe disparador: el PROGRAMA se lee al abrir o actualizar (si pasaron 5 min). Con `instalarDisparador()` se lee cada 5 min aunque nadie abra la app. La hora de la última lectura buena y cualquier falla se ven en la barra y en un aviso rojo.

## Viajes y factura del carrier

- **Número de viaje** consecutivo (V-00001), uno por camión y tramo: MX (empaque → INCO), USA (INCO → CD) o Directo. Un viaje puede llevar varias cargas (consolidado) y una carga no puede tener dos viajes vivos en el mismo tramo.
- **Datos del viaje:** carrier, operador, unidad (placas/caja), fecha, rate cotizado y real, moneda, extras con concepto (detention, maniobras, cruce).
- **Factura del carrier ligada al viaje:** número, monto, moneda, fecha y liga del PDF en Drive. La misma factura del mismo carrier no se puede ligar a dos viajes. Se compara contra rate (real o cotizado) + extras y se muestra la diferencia.
- **Flujo y roles (validado en el servidor):**

| Paso | Quién (permiso) | Estatus |
|---|---|---|
| Crear viaje, editarlo, ligar factura | Logística (`viajes`) | Pendiente de factura → Factura recibida |
| Validar contra rate + extras (con motivo si no cuadra) o poner en disputa | Administración (`pagos`) | Validada / En disputa |
| Autorizar el pago | Michel / Dirección (`autorizar`) | Autorizada para pago |
| Marcar pagada (fecha y referencia) | Administración (`pagos`) | Pagada |

  Un viaje autorizado o pagado ya no se edita. Si se cambia un viaje validado, regresa a validación. Todo queda en el historial del viaje y en la bitácora.
- **Margen:** si la carga tiene viajes, el flete sale de ahí: factura validada > rate real > rate cotizado (+ extras), convertido a USD si es MXN y prorrateado por cajas cuando el viaje es consolidado.
- **Pestaña Viajes:** por estatus (pendientes de factura, por validar, por autorizar, por pagar, en disputa), búsqueda por viaje/PO/carrier/factura/placas, totales por carrier (facturado y por pagar) y «Copiar para Excel».
- **Rol nuevo** en la pestaña `usuarios`: `administracion` (ve fletes y facturas, valida y paga; no ve compra/venta). `direccion` ahora puede autorizar pagos.
- La factura en PDF se liga con su liga de Drive; subir el archivo desde la app queda para la fase de documentos.

## Temperatura y recorders (brief del 13 dic 2026)

- **Captura, una vez por camión, al asignar la unidad** (carga → «Temperatura»): serie del recorder o número de viaje (uno es obligatorio), plataforma si se sabe, liga de invitado y regla (General 34–38 °F; Iceberg con meta 36 °F, rango por definir). Si no hay recorder: «Va sin recorder» con motivo; esa carga no se evalúa por temperatura y se pide el panel al carrier.
- La liga de invitado vive solo en la base privada del TMS y solo la ve Logística. No va a la hoja de GPS ni al repo.
- Si la carga no tiene recorder capturado pero la hoja de GPS trae una serie de SensiWatch, se usa esa (así funciona hoy, sin capturar dos veces).
- **Fuentes** (`leerTemperaturas`, cada 10 min): (1) temperatura que el robot de GitHub deja en la hoja de GPS (SensiWatch); (2) correos de `noreply@ubq.network` (activación, alerta, llegada y cierre). La consulta de Gmail se cambia con `guardarConfig({correoTemp: '…'})`. Ojo: el script lee el Gmail **de la cuenta que lo ejecuta**; si los correos llegan al buzón de logística, el TMS tiene que correr desde esa cuenta o esa cuenta reenviar los correos.
- **Alertas** (`evaluarTemp_`): la primera hora después de activar no cuenta; una lectura sola no dispara (mínimo 2 seguidas); calor ≥ 3 °F arriba del límite por más de 30 min → Atender; frío ≥ 2 °F abajo por más de 30 min → Atender; fuera de rango con menos desvío → Vigilar; sin lectura más de 60 min en tránsito → Vigilar (revisar batería y señal antes de llamar); lecturas idénticas 3 h → falla del equipo (no se le pide nada al carrier); luz alta con temperatura subiendo → posible puerta (inferencia); correo de alerta de DeltaTrak → abrir caso. Después de la llegada se apagan.
- **Caso**: a quién se le habló, hora, qué contestó, foto del panel y si fue el reefer o el equipo. El aviso dice «sin respuesta del carrier» hasta que hay caso.
- **Bandeja de viajes sin PO** (Excepciones): viajes de DeltaTrak sin carga ligada; se ligan o se cierran con motivo, nunca se descartan solos.
- Las lecturas se guardan 21 días (pestaña `lecturas`); alertas y cierres se quedan.
- **Pendiente**: leer la liga de invitado de DeltaTrak y Copeland (requieren navegador automatizado en el robot y probar con un viaje real); SensiWatch por serie capturada solo en el TMS (el robot hoy lee las series de la hoja de GPS); la tele (`index.html`) con mínima y máxima del viaje.

## Pasos pendientes en Apps Script (requieren autorización, no se han hecho)

1. **Respaldo y código.** En el proyecto «TMS Babia · Operación»: pegar `Code.gs`, `Base.gs`, `Temp.gs` (archivo nuevo) e `Index.html` (generado), guardar.
2. **Migración de la base actual** (v1 → v2): Ejecutar → `migrarV2`. Hace copia de respaldo, renombra las hojas viejas a `*_v1` y crea las v2 conservando ediciones, eventos y bitácora. Mientras no se migre, la app muestra el aviso y no trabaja con la base v1.
3. **Usuarios.** En la base, pestaña `usuarios`: correo, nombre y rol de cada persona. El dueño del script siempre es admin.
4. **Tipo de cambio**: se toma solo, del día, con GOOGLEFINANCE en la pestaña `config` de la base. Para fijarlo a mano: `guardarConfig({tipoCambio: "17.2"})`; para volver al del día: `guardarConfig({tipoCambio: ""})`.
5. **Disparadores**: Ejecutar → `instalarDisparador` (PROGRAMA cada 5 min y temperatura cada 10). Pide permiso para administrar disparadores y para **leer Gmail** (correos de DeltaTrak).
6. **Implementar**: Administrar implementaciones → lápiz → Versión nueva. La liga no cambia.

### Acceso con cuentas @babia.com.mx

El despliegue actual corre en la cuenta de ARVIA de Sergio (dominio goarvia.com) con acceso «Solo yo»: así **no** se puede verificar el acceso de Babia. Para el equipo:

1. Copiar el proyecto (o crearlo) en la cuenta de logística de Babia (dominio babia.com.mx) y apuntar `DB_ID` a la base (o migrarla ahí).
2. Implementar como app web: **Ejecutar como: yo** · **Quién tiene acceso: cualquier persona de babia.com.mx**.
3. Verificar: abrir la liga con cada cuenta. Arriba debe salir el nombre y rol de la pestaña `usuarios`. Una cuenta de Babia que no está en la lista ve «Sin acceso»; una cuenta de otro dominio no pasa la pantalla de Google. Con la cuenta de Ricardo (consulta) no deben aparecer compra, venta, margen ni rates, y cualquier guardado debe fallar.
4. `Session.getActiveUser()` solo devuelve el correo de usuarios del **mismo dominio** que el dueño del script. Por eso el dueño debe ser una cuenta de babia.com.mx.

## Reversión

- `revertirAV1()` regresa `DB_ID` a la copia de respaldo v1. Después, implementar la versión anterior del código (versión 3 del proyecto). Lo capturado en v2 después de migrar no regresa solo: queda en las hojas v2 de la base migrada.
- El PROGRAMA nunca se toca, así que no hay nada que revertir ahí.

## Límites conocidos y salida

- La sincronización reescribe `lineas` completa (hoy ~1,300 filas × 47 columnas ≈ 61 mil celdas; tarda segundos). Mientras corre, los guardados esperan el candado (hasta 25 s). Con ~20 mil líneas se vuelve lenta; la salida es archivar por temporada (mover líneas cerradas a `lineas_archivo`) o pasar la base a Firestore/Cloud SQL.
- La pantalla recibe ~480 KB con todas las abiertas; en celular con mala señal puede tardar. La caché por rol solo aplica si cabe (≈100 KB comprimido).
- PO sin número: su identidad depende de la fila del PROGRAMA.
- El emparejamiento por ítem asume que el código de ítem no cambia; si cambian ítem y cantidad a la vez, sale como retirada + nueva.

## Probado con datos de prueba vs. pendiente en el despliegue

- **Probado** (simulador de Apps Script, `tms/pruebas/`): los 10 casos pedidos, el control de viajes y facturas (21 verificaciones en total), permisos y autor del servidor, estado de sincronización, migración v1→v2 con respaldo, y una corrida con la exportación real del PROGRAMA (1,240 filas: segunda sincronización sin cambios ni duplicados; 7 POs separadas por camión).
- **Falta verificar en Apps Script real**: tiempos y cuotas reales, `LockService` con dos personas a la vez, `ss.copy()` del respaldo, el disparador, `Session.getActiveUser()` con cuentas @babia.com.mx, y la pantalla dentro del iframe de Apps Script.
