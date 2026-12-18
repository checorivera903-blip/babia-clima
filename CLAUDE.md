# Babia · Pantalla de operaciones (clima, rutas, puentes, precios y CARGAS)

Guía para cualquier IA o persona que le dé mantenimiento. Escribir y explicar en español, claro y sin tecnicismos para el equipo de logística (Iván y Jorge).

## Qué es
- `index.html`: toda la pantalla (un solo archivo, HTML/CSS/JS). Se publica en GitHub Pages: https://checorivera903-blip.github.io/babia-clima/ (en la TV se abre con `?tv`).
- La pestaña principal es **Cargas**: mapa con camioncitos, velocidad, temperatura y alertas por carga. Las demás: Mapa, Ahora, 7 días, Riesgo, Ruta, Carreteras, Puentes, Precios.
- En la TV rota sola; Cargas dura 90 s (engrane → «Segundos · cargas»).
- Cada pantalla puede rotar solo por ciertas pestañas: `?tv&solo=cargas,emx,eus,ent` (ids: cargas, emx, eus, ent, map, now, week, risk, route, roads, bridge, precios).

## Cómo se alimentan las Cargas
1. **Hoja de Google «Babia · GPS de cargas»** (pestaña `Cargas`). El equipo solo llena:
   - **PO** (como viene en el PROGRAMA)
   - **Link GPS**, que puede ser:
     - liga de Navstar/Navixy `https://www.navstar.com.mx/ls/<hash>` — si la liga trae varias unidades, agregar al final ` #53005` (número de unidad)
     - número de serie del recorder Sensitech (viene en el cuadro de carga, línea «Ryan», ej. `QG2CAMJ9S4`)
     - las dos cosas separadas con `|` → ubicación y velocidad del GPS + temperatura del recorder
     - liga de Tracksolid (hoy no se puede leer; ver Pendientes) · Samsara (no compatible)
   - **Entregada** (casilla) → la fila pasa a la pestaña `Entregadas`.
   - Varias PO en el mismo camión: una fila por PO con la misma liga; la pantalla las junta.
2. **Apps Script ligado a la hoja** (copia del código en `apps-script/gps-cargas.gs`). Cada 10 min:
   jala del PROGRAMA BABIA 26-27 (pestaña `Enter Data Here`) cliente, fechas, truck, vendor y productos; toma las posiciones del robot; calcula semáforo (Bien / Vigilar / Atender / En carga); manda correo una sola vez por alerta (correos en la pestaña `Config`); publica un JSON sin ligas como web app (la URL está en `CARGAS_URL` dentro de `index.html`).
   Para cambiar el script: editar `apps-script/gps-cargas.gs` en el repo y pegarlo en el editor de Apps Script del proyecto de la hoja (Extensiones → Apps Script) y guardar. El script solo escribe de la columna D en adelante.
3. **Robot de GitHub** `scripts/gps_cargas.py` (workflow `.github/workflows/gps.yml`, cada 10 min): pide a la web app las ligas (con la clave del secreto `GPS_URL`), lee cada GPS / recorder y guarda `data/gps.json` (posición redondeada a ~1 km, sin ligas).
   - Navstar/Navixy: API pública de liga compartida (`tracker/location/link/shared/read` + `tracker/get_states`).
   - Recorders Sensitech: seguimiento público de sensiwatch.com con Playwright (como lo haría una persona).
   - Probar una fuente sin guardar nada: Actions → «GPS de cargas» → Run workflow → campo «prueba».

## Reglas de alertas (en el Apps Script)
- Parado más de N min (Config, 120) → Vigilar; más del doble → Atender. No aplica si está **en carga**: parado en un empaque conocido (`EMPAQUES`, hoy Don Gu) o con fecha de salida hoy o después.
- GPS sin reportar más de N min → Vigilar.
- A menos de N km de Pharr / WTB / Colombia / Otay → aviso con la espera de CBP.
- Clima pesado en las próximas 6 h donde va el camión.
- Temperatura de la caja fuera del rango de Config (32–38 °F de inicio) → Vigilar; 3 °F o más fuera → Atender.
- Recorder con alarmas de temperatura activas → Vigilar.
- Embarques MX / USA / Entregas: salen del PROGRAMA por SHIP DATE (entregas por DLV DATE). Semáforo = color con que pintan la fila en el PROGRAMA (verde bien, amarillo/naranja checar, rojo cancelada). Growers que cargan en EUA (Anavale, Texas, Parker, Loomis) van a Embarques USA: lista `VEND_USA` en index.html.
- La pantalla además sube el semáforo si el tramo de carretera donde va está en riesgo.

## Clientes (abreviatura del PROGRAMA → nombre)
WM = Walmart USA · Colton · WMCAM = Walmart Centroamérica · WALMEX = Walmart México · BJS = BJ's. Se agregan en `CLI_NOM` dentro de `index.html`.

## Otras fuentes de la pantalla
Open-Meteo (clima), NWS (alertas EUA), CBP (puentes), TomTom (incidentes; llave guardada solo en el navegador de la TV), USDA (precios; robot `scripts/precios_usda.py` → `data/precios.json`), frankfurter (tipo de cambio).

## Pendientes
- Tracksolid: la liga compartida no da ubicación a un script; pedir al transportista acceso de solo lectura o API.
- Samsara: pedir token de API de solo lectura al transportista.
- Copeland Oversight (recorders de INCO / Nieto): falta conectar.
- Leer automáticamente el cuadro de carga (PDF) del correo para llenar PO + recorder.

## No hacer
- No subir ligas de GPS, la clave del web app ni correos a este repo (es público).
- No borrar filas de la hoja desde el script; no cambiar el orden de columnas A–C.

## TMS (carpeta `tms/`)
App de operación de Babia en Google Apps Script (no es la pantalla de la TV). Lee el PROGRAMA y la hoja de GPS solo en lectura; guarda lo suyo en la base «TMS Babia · operación». Guía completa: `tms/LEEME.md`; piloto: `tms/PILOTO.md`.
- Editar `tms/app.html` y correr `python3 tms/build.py` (genera `Index.html`). Pegar `Code.gs`, `Base.gs`, `Temp.gs`, `Facturas.gs` e `Index.html` en el proyecto de Apps Script.
- Temperatura y recorders: `tms/Temp.gs` (reglas en la sección «Temperatura y recorders» de `tms/LEEME.md`). Las ligas de invitado solo en la base privada.
- Antes de subir: `node tms/pruebas/casos.js` y `node tms/pruebas/migracion.js` deben pasar.
- No poner correos de personas en el repo: los usuarios y roles van en la pestaña `usuarios` de la base.
