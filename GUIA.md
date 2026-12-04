# Babia · Monitoreo agroclimático — Guía de instalación

Todo el sistema es **un solo archivo: `index.html`**. No tiene servidor ni base de datos, y no necesita API key.
El navegador consulta el clima directamente a Open-Meteo cada 15 minutos.

---

## 1. Probarlo ya (versión local)

1. Descarga `index.html` en la computadora conectada a la TV.
2. Haz doble clic y se abre en Chrome. Ya muestra datos reales.

## 2. Publicarlo gratis en internet (Cloudflare Pages)

El plan gratuito de Cloudflare Pages permite uso comercial y dominio propio.

1. Crea una cuenta gratis en https://dash.cloudflare.com.
2. Entra a **Workers & Pages → Create → Pages → Upload assets**.
3. Nombre del proyecto: `babia-clima`. Arrastra la carpeta que contiene `index.html` y da clic en **Deploy**.
4. Queda publicado en `https://babia-clima.pages.dev`.
5. **Dominio propio (opcional):** en el proyecto, abre **Custom domains → Set up a domain** y escribe `weather.babia.com.mx`.
   Si el DNS de babia.com.mx no está en Cloudflare, pide a quien administra el dominio que agregue este registro:
   `CNAME  weather  →  babia-clima.pages.dev`
6. Para actualizar: vuelve a subir el `index.html` nuevo en **Create deployment**.

Alternativas también gratuitas: GitHub Pages o Netlify. Basta con subir el mismo archivo.

## 3. Pantalla de la oficina (modo kiosko)

**Hardware recomendado:** una mini PC con Windows conectada por HDMI a la TV. Es más estable que una smart TV o un Chromecast.

### Que arranque solo al encender (Windows)
1. Presiona `Win + R`, escribe `shell:startup` y da Enter.
2. Clic derecho → **Nuevo → Acceso directo** y pega esta ruta:
   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --noerrdialogs --disable-session-crashed-bubble --disable-infobars --check-for-update-interval=31536000 https://babia-clima.pages.dev
   ```
   (o `https://weather.babia.com.mx` si ya configuraron el dominio)
3. Para que Windows inicie sesión solo: `Win + R` → `netplwiz` → desmarca "Los usuarios deben escribir su nombre y contraseña".
4. **Configuración → Sistema → Energía:** pantalla y suspensión en **Nunca**.
5. **Windows Update → Opciones avanzadas → Horas activas:** pon el horario de oficina para que no reinicie mientras se usa.
6. En la TV, desactiva el apagado automático o el modo ahorro.

Para salir del modo kiosko usa `Alt + F4`.

### Atajos de teclado
| Tecla | Acción |
|---|---|
| → / ← | Cambiar de vista |
| S | Abrir configuración |
| F | Pantalla completa |
| R | Forzar actualización |

## 4. Configuración

Desde el engrane o la tecla **S** se puede:
- Agregar, quitar o editar regiones y coordenadas. **Recomendado:** cambiar las coordenadas por las de los campos reales (en Google Maps: clic derecho → copiar coordenadas).
- Ajustar umbrales de riesgo, unidades, intervalo de actualización y tiempo de rotación.
- Encender o apagar indicadores, cambiar el modo de vista (TV / escritorio) y subir el logo oficial de Babia (PNG con fondo transparente).
- Poner un PIN para que nadie cambie la configuración por accidente.

La configuración se guarda **en el navegador de cada equipo**. Para pasarla a otra pantalla: **Configuración → Respaldo → Copiar**, y en el otro equipo **Aplicar texto pegado**.

## 5. Cómo funciona el riesgo agrícola

Se evalúa sobre las **próximas 72 horas** con el pronóstico por hora. Son indicadores climáticos y **no daño confirmado en campo**.

| Indicador | Regla | Moderado | Alto |
|---|---|---|---|
| Helada | Temperatura mínima | ≤ 3 °C | ≤ 0 °C |
| Helada radiativa | Mín ≤ 5 °C con cielo despejado (<30%) y calma (<8 km/h): el cultivo se enfría más que el aire | Moderado | — |
| Calor | Temperatura máxima | ≥ 32 °C | ≥ 35 °C |
| Lluvia | Acumulado del día con más lluvia | ≥ 5 mm | ≥ 10 mm |
| Ráfagas | Ráfaga máxima | ≥ 40 km/h | ≥ 60 km/h |
| Humedad | Horas seguidas sobre el umbral (6 h) | ≥ 85% | ≥ 95% |
| Hongos | Horas de hoja mojada estimadas por día (HR ≥ 90% con 10–25 °C, o lluvia) | ≥ 10 h | ≥ 16 h |
| Pin rot (brócoli) | Mismo día: lluvia **y** hoja mojada sobre umbral, con máxima ≥ 18 °C | ambos moderados | ambos altos |
| Exceso de humedad en campo | Lluvia acumulada en 72 h | ≥ 20 mm | ≥ 40 mm |

En EUA también se muestran los avisos oficiales del National Weather Service (helada, congelamiento, calor, viento, inundación).

## 6. Operación 24/7

- Si se cae el internet, se queda el último dato en pantalla y aparece **"Datos desactualizados"** en ámbar (o en rojo después de 3 horas).
- Reintenta solo cada 1, 2, 5 y 10 minutos. Al regresar la conexión se actualiza de inmediato.
- Se recarga sola entre 3 y 4 a. m. para operar días seguidos sin degradarse.
- Mantiene la pantalla encendida (Wake Lock) y oculta el cursor.

## 7. Costos mensuales

| Concepto | Costo |
|---|---|
| Hosting (Cloudflare Pages) | $0 |
| Datos de clima (Open-Meteo, API gratuita) | $0 |
| Avisos NWS y tipo de cambio | $0 |
| Dominio weather.babia.com.mx | $0 (es un subdominio del dominio que ya tienen) |

Consumo: unas 96 consultas al día por pantalla, muy por debajo del límite gratuito de Open-Meteo (10,000 al día).

**Nota de licencia:** la API gratuita de Open-Meteo está pensada para uso no comercial. Si Babia quiere estar 100% cubierto, puede contratar el plan comercial de Open-Meteo y solo pegar la API key en **Configuración → Conexión de datos**, sin cambiar nada más. Los datos son CC BY 4.0, y por eso el pie de página muestra la atribución.

## 8. Mantenimiento

- Todo el código está en `index.html`. Las secciones están comentadas: configuración por defecto (`DEF`), motor de riesgo (`analyze`), descarga (`fetchWeather`) y render.
- Las regiones y umbrales de fábrica están al inicio del script, en `DEF`.
- Para agregar una vista a la rotación: súmala al arreglo `VIEWS` y crea su `<div id="v-…" class="view">`.
