# Babia · Cargas en el tablero — Guía para logística

Para Iván y Jorge. Con esto se opera el rastreo sin preguntarle nada a nadie.

> **Este documento es público** (vive en el repositorio del tablero). Nunca pegues aquí ligas de GPS, números de PO, datos de clientes ni capturas con direcciones.

---

## 1. Qué hace el sistema solo

| Pieza | Qué es | Quién la toca |
|---|---|---|
| Hoja **Babia · GPS de cargas**, pestaña *Cargas* | Donde se pega el PO y la liga de cada unidad | Iván y Jorge |
| Robot | Cada 10 minutos lee cada liga y guarda la posición | Nadie, corre solo |
| La misma hoja | Llena *Dónde va*, *Estado*, *Último GPS*, *Semáforo* y *Alerta* | Nadie, se llena solo |
| Tablero de la TV | Muestra las cargas, el clima y los puentes | Nadie, se actualiza solo |

Regla de oro: **ustedes solo pegan PO y liga.** Todo lo demás es automático.

---

## 2. Dar de alta una liga nueva

1. Abre la hoja **Babia · GPS de cargas** y entra a la pestaña **Cargas**.
2. Escribe el **PO** en su columna, tal como viene en el programa (sin espacios de más).
3. Pega la **liga completa** en la columna *Link GPS*. Cópiala entera: si la cortas en un `&`, ya no sirve.
4. Revisa que **Entregada** esté vacía. Si dice `TRUE`, la fila se va sola a *Entregados* y deja de rastrearse.
5. Espera de 10 a 15 minutos.

**Cómo sabes que quedó bien:** *Estado* dice "En movimiento · 78 km/h" o "Parado desde 14:20", *Último GPS* trae la hora de hoy y *Alerta* dice "Sin novedad".

**Si no quedó:** mira la columna *Alerta*. Ahí sale el motivo exacto; búscalo en la tabla de la sección 4.

---

## 3. Ligas que el robot sí entiende

| Tipo de GPS | Cómo se ve la liga | Notas |
|---|---|---|
| **Tracksolid Pro / Jimi** | `https://us.tracksolidpro.com//api/share?ver=2&method=trackDevice_abr&deviceinfo=...&deviceIMEI=...` | Pégala completa, con todo y `deviceIMEI` |
| **Navstar / Navixy** | `https://www.navstar.com.mx/ls/<hash>` | Si la liga comparte varias unidades, agrégale `#` y el número al final, por ejemplo `...#53005` |
| **Recorder SensiWatch** | Solo el número de serie, o la liga `sensiwatch.com/trips/public-details/...` | Da temperatura, no posición |
| **GPS + recorder juntos** | La liga del GPS, luego `+` (o una barra vertical), luego el número de serie | Ejemplo de forma: `liga-del-gps + QG2CAMJ9S4` |
| **Samsara, Geotab, Wialon, Encontrol, Undercontrol** | — | Todavía no. Ver sección 7 |

---

## 4. Qué significa cada error y qué haces

Todos salen en la columna **Alerta** de la hoja.

| Lo que dice la Alerta | Qué pasó | Qué haces |
|---|---|---|
| `Falta pegar el link de GPS` | La fila tiene PO pero no liga | Pega la liga |
| `esperando la primera lectura del robot (hasta 10 min)` | Normal, acabas de pegar la liga | Espera una corrida |
| `GPS: la liga no regresó ubicación (puede que ya caducó)` | La liga venció o viene incompleta | Pídele al transportista una liga nueva |
| `GPS: el IMEI ... no existe en Tracksolid` | El equipo no está dado de alta o el número viene mal | Pide liga nueva y confirma el número de unidad |
| `GPS: la liga de Tracksolid no trae deviceIMEI` | Pegaste solo un pedazo de la liga | Copia la liga completa otra vez |
| `GPS: Tracksolid 20229 ...` | Se pidieron demasiadas lecturas seguidas | El robot reintenta solo; si sigue al día siguiente, mándale captura a Sergio por WhatsApp |
| `GPS: la liga ya no comparte ninguna unidad (puede que ya caducó)` | Ligas de Navstar vencidas | Pide liga nueva |
| `GPS: la liga trae varias unidades (...): agrega # y el número` | Esa liga comparte varios equipos | Agrega `#` y el número de la unidad que te toca |
| `GPS: la unidad X no está en esa liga (trae: ...)` | El número que pusiste no existe en la liga | Corrige el número |
| `GPS: este tipo de GPS todavía no es compatible` | Es una plataforma que el robot aún no lee | Mándala a revisión (sección 7); no la dejes pegada |
| `GPS: SensiWatch no encontró el recorder X (revisa el número)` | Número de serie mal capturado | Verifica el número en la caja o en la etiqueta del recorder |
| `GPS sin reportar desde HH:mm` | El equipo dejó de mandar señal | Llama al operador: puede ir apagado, sin pila o en zona sin cobertura |
| `Parado 3 h 20 min en <lugar>` | Lleva mucho tiempo detenida fuera de un punto conocido | Llama al operador y pregunta qué pasa |
| `Llegando a <puente> · espera 90 min` | Está en la fila del cruce | Avisa a quien programó la entrega |
| `Recorder con 2 alarmas de temperatura activas` | La temperatura se salió de rango | Pide al operador foto del panel del reefer (set point, supply y return) y que revise puertas |
| `Revisa el PO: no está en el PROGRAMA` | El PO no existe en el programa de Babia | Corrige el PO; si es nuevo, que lo den de alta primero |

Semáforo: 🟢 **Bien** = nada pendiente · 🟡 **Vigilar** = ojo, todavía no se rompe nada · 🔴 **Atender** = hay que hablar con el transportista hoy.

---

## 5. Rutina diaria

**En la mañana:** filtra el semáforo y atiende primero los 🔴. Los 🟡 se revisan después de las 10.

**Durante el día:** si una unidad se queda sin reportar o se para rato, la hoja lo dice sola. No hace falta refrescar nada a mano.

**Al cerrar:** marca **Entregada** en las unidades que ya descargaron. Eso las saca del rastreo y deja la hoja limpia.

**Una vez por semana:** borra las filas viejas de *Entregados* para que la hoja no se haga lenta.

---

## 6. Si el tablero de la TV se traba

- Tecla **R**: fuerza la actualización.
- Tecla **F**: pantalla completa. Teclas **← →**: cambian de vista. Tecla **S**: configuración (pide PIN).
- **Alt + F4** cierra el modo kiosko. Para volver a abrirlo, reinicia la mini PC; arranca sola.
- Si el internet se cae, el tablero se queda con el último dato y lo marca en ámbar. Cuando regresa, se actualiza solo.
- La dirección del tablero es **https://checorivera903-blip.github.io/babia-clima/**

---

## 7. Cuando llega un GPS que no es de los de la lista

1. **No lo dejes pegado en la hoja**: la fila se queda en error y estorba.
2. Mándale a Sergio por WhatsApp una captura del nombre del transportista y la liga (sin abrirla, solo el texto), diciendo de qué unidad es.
3. Esa persona agrega el proveedor al robot y te avisa cuando ya se pueda pegar.

Hoy faltan por soportar: Samsara, Geotab, Wialon y los portales que piden usuario (Encontrol, Undercontrol, Rastreame).

---

## 8. Lo que todavía depende de una persona

Esto no lo pueden resolver Iván ni Jorge solos, y conviene arreglarlo:

- **El repositorio y la publicación están en la cuenta personal de GitHub de Sergio** (`checorivera903-blip`). Si esa cuenta se mueve, se bloquea o él deja de tener acceso, el tablero se cae. Lo sano es pasarlo a una organización o cuenta de Babia.
- **El Apps Script de la hoja** vive en una cuenta de Google y su clave está guardada en los secretos del repositorio. Hay que confirmar en qué cuenta está y moverla a una de Babia (logística).
- Mientras eso no cambie, cualquier cosa que requiera tocar el repositorio o el Apps Script pasa por Sergio o por quien mantenga el sistema.

---

## 9. Anexo: cómo está armado (para quien lo mantenga)

| Archivo | Qué es |
|---|---|
| `index.html` | El tablero completo: un solo archivo, sin servidor. Lee clima (Open-Meteo), avisos de EUA (NWS), filas de puentes (CBP) y las cargas |
| `scripts/gps_cargas.py` | El robot: pide las ligas, lee cada GPS y escribe `data/gps.json` |
| `apps-script/gps-cargas.gs` | La hoja: llena las columnas, calcula el semáforo y manda los avisos |
| `data/gps.json` | Lo que produce el robot cada 10 minutos |

- **Publicación:** GitHub Pages, desde la rama `main`, carpeta raíz. Al guardar un cambio se republica solo en uno o dos minutos. Estado en **Settings → Pages**.
- **Robot:** GitHub Actions, `.github/workflows/gps.yml`, cada 10 minutos.
- **Dominio propio (opcional):** en **Settings → Pages → Custom domain** se escribe `weather.babia.com.mx`; en el DNS de babia.com.mx va `CNAME  weather  →  checorivera903-blip.github.io`.
- **Credenciales:** ninguna vive en el repositorio. La clave de la hoja está en los secretos de Actions.
- **Costos:** $0. Hosting en GitHub Pages y datos de clima en la API gratuita de Open-Meteo.
