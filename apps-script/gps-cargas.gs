/**
 * Babia · GPS de cargas
 * Iván y Jorge solo llenan PO y Link GPS en la pestaña «Cargas».
 * Cada 10 minutos este script:
 *   1. Jala del PROGRAMA BABIA 26-27 (por PO) cliente, fechas, truck MX y productos.
 *   2. Lee el GPS (Tracksolid) y escribe dónde va, si se mueve o está parado.
 *   3. Revisa alertas (parado mucho, GPS sin reportar, clima pesado, llegando a frontera).
 *   4. Manda correo una sola vez por cada alerta nueva.
 *   5. Publica las cargas (sin las ligas) para la pantalla de Babia.
 */

const GPS_SHEET_ID = '13YZniWud2oRH2Xu7Z9RXQBRL6aLnZGGocV1xQ3hHVDs';
const PROGRAMA_ID  = '1Dv_w_2cUlPrnj71_X1R7fFhmx2BK8niuwFhtoviiI5E';
const PROGRAMA_TAB = 'Enter Data Here';
const TZ = 'America/Monterrey';

const HEAD = ['PO', 'Link GPS', 'Entregada', 'Cliente', 'Ship date', 'Llegada bodega', 'Truck MX', 'Producto', 'Dónde va', 'Estado', 'Último GPS', 'Semáforo', 'Alerta', 'Revisado', '_avisos', '_lat', '_lon'];
const C = Object.fromEntries(HEAD.map((h, i) => [h, i + 1]));

const PUENTES = [
  {n: 'Pharr', id: '230502', lat: 26.16, lon: -98.18},
  {n: 'World Trade Bridge', id: '230404', lat: 27.60, lon: -99.53},
  {n: 'Puente Colombia', id: '230403', lat: 27.70, lon: -99.74},
  {n: 'Otay Mesa', id: '250602', lat: 32.55, lon: -116.94}
];

/* ---------- Menú ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🚚 GPS Babia')
    .addItem('Actualizar ahora', 'actualizar')
    .addItem('Instalar / reparar', 'instalar')
    .addToUi();
}

/* ---------- Instalación: hojas, formato y reloj cada 10 min ---------- */
function instalar() {
  const ss = SpreadsheetApp.openById(GPS_SHEET_ID);
  let sh = ss.getSheetByName('Cargas') || ss.getSheets()[0];
  sh.setName('Cargas');
  // conservar lo que ya tenga (PO y link)
  const last = sh.getLastRow();
  const old = last > 1 ? sh.getRange(2, 1, last - 1, Math.max(2, sh.getLastColumn())).getValues() : [];
  const headOld = sh.getRange(1, 1, 1, Math.max(2, sh.getLastColumn())).getValues()[0].map(String);
  const iPO = Math.max(0, headOld.findIndex(h => /PO$/.test(h))), iL = Math.max(1, headOld.indexOf('Link GPS'));
  sh.clear();
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  if (old.length) {
    const rows = old.filter(r => (r[iPO] || r[iL])).map(r => [r[iPO] || '', r[iL] || '']);
    if (rows.length) sh.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  sh.setFrozenRows(1);
  const hdr = sh.getRange(1, 1, 1, HEAD.length);
  hdr.setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f4e5f').setVerticalAlignment('middle').setWrap(true);
  sh.getRange(1, 1, 1, 3).setBackground('#2e7d4f');   // las 3 columnas que se llenan a mano
  sh.setRowHeight(1, 38);
  const widths = [110, 260, 80, 140, 110, 110, 110, 260, 220, 190, 130, 90, 320, 110];
  widths.forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.hideColumns(C['_avisos'], 3);
  sh.getRange(2, C['Entregada'], 998, 1).insertCheckboxes();
  sh.getRange(2, C['Cliente'], 998, HEAD.length - 3).setBackground('#f3f6f8').setFontColor('#2b3a44');
  sh.getRange(2, 1, 998, HEAD.length).setVerticalAlignment('middle');
  // semáforo con color
  const rng = sh.getRange(2, C['Semáforo'], 998, 1);
  const rules = [
    ['🟢', '#d9f2e3'], ['🟡', '#fff1cc'], ['🔴', '#ffd6d6'], ['⚪', '#eceff1']
  ].map(([t, bg]) => SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(t).setBackground(bg).setRanges([rng]).build());
  sh.setConditionalFormatRules(rules);
  sh.getRange('A1').setNote('Escribe aquí el PO tal cual viene en el PROGRAMA BABIA 26-27.');
  sh.getRange('B1').setNote('Pega la liga de GPS que mandó el transportista (Tracksolid por ahora).');
  sh.getRange('C1').setNote('Palomea cuando la carga ya se entregó: deja de rastrearse y se pasa a «Entregadas».');

  // Config
  let cf = ss.getSheetByName('Config');
  if (!cf) {
    cf = ss.insertSheet('Config');
    cf.getRange(1, 1, 6, 2).setValues([
      ['Ajuste', 'Valor'],
      ['Correos para avisos (separados por coma)', 'shipping@babia.com.mx, jorge.regalado@babia.com.mx'],
      ['Avisar si está parado más de (minutos)', 120],
      ['Avisar si el GPS no reporta en (minutos)', 120],
      ['Avisar cuando esté a menos de (km) de un puente', 25],
      ['Avisos activos (SI / NO)', 'SI']
    ]);
    cf.getRange('A1:B1').setFontWeight('bold').setBackground('#1f4e5f').setFontColor('#fff');
    cf.setColumnWidth(1, 330); cf.setColumnWidth(2, 360);
  }
  if (!ss.getSheetByName('Entregadas')) {
    const en = ss.insertSheet('Entregadas');
    en.getRange(1, 1, 1, 9).setValues([['PO', 'Cliente', 'Ship date', 'Llegada bodega', 'Truck MX', 'Producto', 'Última ubicación', 'Último GPS', 'Cerrada']]);
    en.getRange('A1:I1').setFontWeight('bold').setBackground('#1f4e5f').setFontColor('#fff');
    en.setFrozenRows(1);
  }
  // reloj cada 10 minutos
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'actualizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('actualizar').timeBased().everyMinutes(10).create();
  actualizar();
}

/* ---------- Programa: PO -> datos ---------- */
function leerPrograma_() {
  const sh = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName(PROGRAMA_TAB);
  const vals = sh.getDataRange().getDisplayValues();
  const h = vals[0].map(x => String(x).trim().toUpperCase());
  const col = name => h.findIndex(x => x.replace(/\s+/g, ' ').startsWith(name));
  const cVe = col('VENDOR'), cPO = col('PO'), cCu = col('CUSTOMER'), cSh = col('SHIP DATE'), cWh = col('WH ARRIVAL'), cTr = col('TRUCK'), cDe = col('PRODUCT DESCRIPTION'), cQ = col('QTY');
  const map = {};
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i], po = norm_(r[cPO]);
    if (!po) continue;
    const m = map[po] || (map[po] = {cliente: r[cCu], ship: r[cSh], wh: r[cWh], truck: r[cTr], vendor: cVe >= 0 ? String(r[cVe] || '').trim() : '', prod: []});
    if (!m.truck && r[cTr]) m.truck = r[cTr];
    if (!m.vendor && cVe >= 0 && r[cVe]) m.vendor = String(r[cVe]).trim();
    const d = String(r[cDe] || '').trim();
    if (d) m.prod.push((r[cQ] ? r[cQ] + ' · ' : '') + d);
  }
  return map;
}
/* Empaques / recolecciones: si el camión está parado aquí, está cargando (no es alerta) */
const EMPAQUES = [
  {n: 'Don Gu', lat: 20.886, lon: -100.621, r: 4}
];
// «Wednesday, Dec 9,» → fecha (año más cercano a hoy)
function fechaPrograma_(t) {
  const m = String(t || '').match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})/i);
  if (!m) return null;
  const mes = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].slice(0, 3).toLowerCase()) / 3, hoy = new Date();
  let d = new Date(hoy.getFullYear(), mes, +m[2]);
  if (d - hoy > 200 * 864e5) d = new Date(hoy.getFullYear() - 1, mes, +m[2]);
  if (hoy - d > 200 * 864e5) d = new Date(hoy.getFullYear() + 1, mes, +m[2]);
  return d;
}
const norm_ = s => String(s || '').toUpperCase().replace(/\s+/g, '').trim();
function buscarPO_(map, po) {
  const k = norm_(po);
  if (!k) return null;
  if (map[k]) return map[k];
  // «MIB-04/ 21244300» se puede escribir solo como 21244300
  const hit = Object.keys(map).find(x => x.split('/').some(p => p === k) || x.endsWith('/' + k));
  return hit ? map[hit] : null;
}

/* ---------- GPS Tracksolid ---------- */
function tracksolid_(link) {
  // El visor de la liga compartida NO lee en /api/share?method=getTraceDevicePoint
  // (ese endpoint responde siempre 12001 TS.Share.error). Lee en GET /getStatus con el IMEI
  // que viene en la liga. Verificado 2026-12-09 contra us.tracksolidpro.com.
  const base = link.match(/^https?:\/\/[^/]+/)[0];
  const imei = (link.match(/[?&]deviceIMEI=(\d+)/) || [])[1];
  if (!imei) throw new Error('la liga de Tracksolid no trae deviceIMEI');
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
  // Abrir la liga primero, igual que el navegador (si falla, seguimos: /getStatus suele responder).
  try { UrlFetchApp.fetch(link, {muteHttpExceptions: true, headers: {'User-Agent': UA}}); } catch (e) {}
  const tz = -new Date().getTimezoneOffset();
  const ctime = 'GMT' + (tz >= 0 ? '+' : '-') + ('0' + Math.floor(Math.abs(tz) / 60)).slice(-2) + ':' + ('0' + Math.abs(tz) % 60).slice(-2);
  const q = 'imei=' + encodeURIComponent(imei) + '&isShare=1&ctimezone=' + encodeURIComponent(ctime);
  let j = {};
  for (let i = 0; i < 3; i++) {
    const r = UrlFetchApp.fetch(base + '/getStatus?' + q + '&_=' + Date.now(), {muteHttpExceptions: true, headers: {
      'User-Agent': UA, 'Referer': link, 'X-Requested-With': 'XMLHttpRequest',
      'Accept': 'application/json, text/javascript, */*; q=0.01'}});
    try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) { throw new Error('respuesta rara del GPS (' + r.getResponseCode() + ')'); }
    if (j.code === 0) break;
    if (j.code === 20229) { Utilities.sleep(30000 * (i + 1)); continue; }  // demasiadas peticiones: esperar
    if (j.code === 103) throw new Error('el IMEI ' + imei + ' no existe en Tracksolid');
    throw new Error('Tracksolid ' + j.code + ': ' + String(j.msg || '').slice(0, 40));
  }
  const d = j.data || {}, g = d.gps || {};
  if (g.latitude == null) throw new Error('la liga no regresó ubicación (puede que ya caducó)');
  const vel = +(g.gpsSpeed || 0), gt = g.gpsTime || '';
  return {lat: +g.latitude, lon: +g.longitude, vel: vel, gpsTime: gt,
          stopTime: g.stopTime || (vel < 3 ? gt : ''),   // desde cuándo está parada
          latido: (d.hb || {}).time || '',
          estado: ({0: 'sin señal', 1: 'quieto', 2: 'en movimiento'})[d.status] || ''};
}
function leerGPS_(link) {
  if (/tracksolid/i.test(link)) return tracksolid_(link);
  throw new Error('este tipo de GPS todavía no es compatible');
}
/* El robot de GitHub lee los GPS (Tracksolid amarra la sesión a la conexión y Google cambia de conexión
   en cada consulta). Aquí solo se toma lo que el robot dejó, por PO. */
const GPS_JSON = 'https://raw.githubusercontent.com/checorivera903-blip/babia-clima/main/data/gps.json';
function posiciones_() {
  try { return JSON.parse(UrlFetchApp.fetch(GPS_JSON + '?t=' + Date.now(), {muteHttpExceptions: true}).getContentText()) || {}; }
  catch (e) { return {}; }
}
const llave_ = (po, link) => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(po) + '|' + String(link))).slice(0, 16);
function token_() {
  const p = PropertiesService.getScriptProperties();
  let t = p.getProperty('token');
  if (!t) { t = Utilities.getUuid().replace(/-/g, ''); p.setProperty('token', t); }
  return t;
}
function verToken() { console.log('TOKEN para GitHub: ' + token_()); }

/* Prueba rápida del primer link (ver en Registro de ejecución) */
function probarGPS() {
  const sh = SpreadsheetApp.openById(GPS_SHEET_ID).getSheetByName('Cargas');
  const link = String(sh.getRange(2, C['Link GPS']).getValue());
  try { console.log(JSON.stringify(leerGPS_(link))); } catch (e) { console.log('ERROR ' + e.message); }
}

/* ---------- Ayudas ---------- */
const parseT_ = t => { const m = String(t || '').match(/(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
const fmt_ = (d, f) => Utilities.formatDate(d, TZ, f || 'dd/MM HH:mm');
const dur_ = min => min < 60 ? Math.round(min) + ' min' : Math.floor(min / 60) + ' h ' + Math.round(min % 60) + ' min';
const km_ = (a, b, c, d) => { const R = 6371, t = x => x * Math.PI / 180, dl = t(c - a), dn = t(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

function lugar_(lat, lon) {
  const key = 'geo_' + lat.toFixed(2) + '_' + lon.toFixed(2), cache = CacheService.getScriptCache();
  const hit = cache.get(key); if (hit) return hit;
  let out = lat.toFixed(2) + ', ' + lon.toFixed(2);
  try {
    const r = Maps.newGeocoder().setLanguage('es').reverseGeocode(lat, lon);
    const comp = (r.results && r.results[0] && r.results[0].address_components) || [];
    const city = (comp.find(c => c.types.includes('locality')) || comp.find(c => c.types.includes('administrative_area_level_2')) || {}).long_name;
    const st = (comp.find(c => c.types.includes('administrative_area_level_1')) || {}).short_name;
    if (city || st) out = [city, st].filter(Boolean).join(', ');
  } catch (e) {}
  cache.put(key, out, 21600);
  return out;
}

function climaRuta_(lat, lon) {
  // próximas 6 horas en el punto donde va el camión
  try {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&hourly=temperature_2m,precipitation,weather_code,wind_gusts_10m,visibility&forecast_hours=6&timezone=auto';
    const h = JSON.parse(UrlFetchApp.fetch(u, {muteHttpExceptions: true}).getContentText()).hourly;
    let w = null;
    for (let i = 0; i < h.time.length; i++) {
      const c = h.weather_code[i], v = h.visibility[i], g = h.wind_gusts_10m[i], p = h.precipitation[i], t = h.temperature_2m[i];
      const hora = h.time[i].slice(11, 16);
      if ([56, 57, 66, 67].includes(c) || (t <= 0 && p > 0)) return {lv: 2, txt: 'Hielo en el camino a las ' + hora};
      if (c >= 96) return {lv: 2, txt: 'Tormenta con granizo a las ' + hora};
      if (v != null && v <= 200) return {lv: 2, txt: 'Niebla muy cerrada (' + Math.round(v) + ' m) a las ' + hora};
      if (g >= 70) return {lv: 2, txt: 'Ráfagas de ' + Math.round(g) + ' km/h a las ' + hora};
      if (!w && v != null && v <= 1000) w = {lv: 1, txt: 'Niebla (' + Math.round(v) + ' m) a las ' + hora};
      if (!w && (c === 95 || p >= 8)) w = {lv: 1, txt: 'Lluvia fuerte a las ' + hora};
      if (!w && g >= 50) w = {lv: 1, txt: 'Viento fuerte (' + Math.round(g) + ' km/h) a las ' + hora};
    }
    return w;
  } catch (e) { return null; }
}

function puentes_() {
  try {
    const j = JSON.parse(UrlFetchApp.fetch('https://bwt.cbp.gov/api/bwtnew', {muteHttpExceptions: true}).getContentText());
    const out = {};
    PUENTES.forEach(p => { const e = j.find(x => x.port_number === p.id); const s = e && e.commercial_vehicle_lanes && e.commercial_vehicle_lanes.standard_lanes; out[p.id] = s && s.delay_minutes !== '' ? +s.delay_minutes : null; });
    return out;
  } catch (e) { return {}; }
}

/* ---------- Ciclo principal ---------- */
function actualizar() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const ss = SpreadsheetApp.openById(GPS_SHEET_ID), sh = ss.getSheetByName('Cargas');
    const cf = ss.getSheetByName('Config').getRange('B2:B6').getValues().map(r => r[0]);
    const correos = String(cf[0] || '').split(/[,;\s]+/).filter(x => /@/.test(x));
    const minParado = +cf[1] || 120, minSinGPS = +cf[2] || 120, kmPuente = +cf[3] || 25, avisosOn = String(cf[4]).toUpperCase() !== 'NO';
    const n = sh.getLastRow() - 1;
    if (n < 1) { publicar_([]); return; }
    const data = sh.getRange(2, 1, n, HEAD.length).getValues();
    let prog = {}; try { prog = leerPrograma_(); } catch (e) { console.log('Programa: ' + e); }
    const esperas = puentes_(), ahora = new Date(), nuevos = [], pub = [], mover = [], POS = posiciones_(), maxEdad = 40;

    data.forEach((r, i) => {
      const po = String(r[C['PO'] - 1]).trim(), link = String(r[C['Link GPS'] - 1]).trim();
      if (!po && !link) return;
      const p = buscarPO_(prog, po);
      r[C['Cliente'] - 1] = p ? p.cliente : (po ? '⚠ PO no encontrado en el PROGRAMA' : '');
      r[C['Ship date'] - 1] = p ? p.ship : '';
      r[C['Llegada bodega'] - 1] = p ? p.wh : '';
      r[C['Truck MX'] - 1] = p ? p.truck : '';
      r[C['Producto'] - 1] = p ? p.prod.slice(0, 4).join('\n') + (p.prod.length > 4 ? '\n+' + (p.prod.length - 4) + ' más' : '') : '';
      if (r[C['Entregada'] - 1] === true) { mover.push(i); return; }

      let alerta = [], lv = 0, item = {po, cliente: p ? p.cliente : '', ship: p ? p.ship : '', wh: p ? p.wh : '', truck: p ? p.truck : '', producto: p ? (p.prod[0] || '') : '', cam: link ? llave_('', link).slice(0, 8) : '', ok: false};
      if (!link) { alerta.push('Falta pegar el link de GPS'); lv = 1; }
      else {
        try {
          const P = (POS.pos || {})[llave_(po, link)];
          if (!P) throw new Error('esperando la primera lectura del robot (hasta 10 min)');
          if (P.err) throw new Error(P.err);
          const g = P;
          const lugar = lugar_(g.lat, g.lon), gt = parseT_(g.gpsTime), st = parseT_(g.stopTime);
          const sinGPS = gt ? (ahora - gt) / 60000 : 0, parado = g.vel < 3 && st ? (ahora - st) / 60000 : 0;
          r[C['Dónde va'] - 1] = lugar;
          const soloRec = !!(g.recorder && !g.recorderTime);
          r[C['Estado'] - 1] = soloRec ? 'Recorder ' + g.recorder + (g.temp != null ? ' · ' + g.temp + ' °F' : '') + (g.estadoViaje ? ' · ' + g.estadoViaje : '') : g.vel >= 3 ? 'En movimiento · ' + Math.round(g.vel) + ' km/h' : 'Parado' + (st ? ' desde ' + fmt_(st, 'HH:mm') + ' (' + dur_(parado) + ')' : '');
          if (!soloRec && g.temp != null) r[C['Estado'] - 1] += ' · ' + g.temp + ' °F';
          r[C['Último GPS'] - 1] = gt ? fmt_(gt) : '';
          r[C['_lat'] - 1] = g.lat; r[C['_lon'] - 1] = g.lon;
          if (g.recorder && g.alarmas) { alerta.push('Recorder con ' + g.alarmas + (g.alarmas === 1 ? ' alarma' : ' alarmas') + ' de temperatura activa' + (g.alarmas === 1 ? '' : 's') + (g.temp != null ? ' · ahora ' + g.temp + ' °F' : '')); lv = Math.max(lv, 1); }
          if (sinGPS > minSinGPS) { alerta.push('GPS sin reportar desde ' + fmt_(gt, 'HH:mm')); lv = Math.max(lv, 1); }
          // ¿está en recolección? parado en un empaque conocido, o parado y su fecha de salida es hoy o después
          const emp = EMPAQUES.find(e => km_(g.lat, g.lon, e.lat, e.lon) < e.r);
          const sale = p ? fechaPrograma_(p.ship) : null, hoy0 = new Date(new Date().toDateString());
          const enPickup = !soloRec && g.vel < 3 && (emp || (sale && sale >= hoy0));
          if (enPickup) {
            item.pickup = (emp ? emp.n : (p && p.vendor) || 'origen');
            r[C['Estado'] - 1] = 'Cargando en ' + item.pickup + (st ? ' desde ' + fmt_(st, 'HH:mm') : '');
          } else if (parado > minParado) { alerta.push('Parado ' + dur_(parado) + ' en ' + lugar); lv = Math.max(lv, parado > 2 * minParado ? 2 : 1); }
          PUENTES.forEach(b => { const d = km_(g.lat, g.lon, b.lat, b.lon); if (d < kmPuente) { const e = esperas[b.id]; alerta.push('Llegando a ' + b.n + (e != null ? ' · espera ' + e + ' min' : '')); lv = Math.max(lv, e != null && e >= 150 ? 2 : e != null && e >= 90 ? 1 : lv); } });
          const w = enPickup ? null : climaRuta_(g.lat, g.lon); if (w) { alerta.push(w.txt); lv = Math.max(lv, w.lv); }
          Object.assign(item, {ok: true, lat: Math.round(g.lat * 100) / 100, lon: Math.round(g.lon * 100) / 100, vel: g.vel, gpsTime: g.gpsTime, stopTime: g.stopTime, lugar, temp: g.temp != null ? g.temp : undefined, recorder: soloRec ? g.recorder : undefined, conRec: g.recorder && !soloRec ? 1 : undefined});
        } catch (e) {
          alerta.push('GPS: ' + e.message); lv = Math.max(lv, 1);
          r[C['Estado'] - 1] = '—';
        }
      }
      if (po && !p) { alerta.push('Revisa el PO: no está en el PROGRAMA'); lv = Math.max(lv, 1); }
      r[C['Semáforo'] - 1] = ['🟢 Bien', '🟡 Vigilar', '🔴 Atender'][lv];
      r[C['Alerta'] - 1] = alerta.join(' · ') || 'Sin novedad';
      r[C['Revisado'] - 1] = fmt_(ahora, 'HH:mm');
      item.lv = lv; item.alerta = alerta.join(' · ');
      pub.push(item);

      // avisos: una vez por cada tipo de alerta y carga (se resetea cuando se quita)
      const enviados = String(r[C['_avisos'] - 1] || '').split('|').filter(Boolean);
      const claves = alerta.map(a => a.replace(/[\d:]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40));
      claves.forEach((k, j) => { if (!enviados.includes(k)) nuevos.push({po, cliente: item.cliente, txt: alerta[j], lugar: item.lugar || '', lv}); });
      r[C['_avisos'] - 1] = claves.join('|');
    });

    // solo se escriben las columnas que llena el script (D en adelante): así no se borra lo que Iván o Jorge estén tecleando en PO / Link / Entregada
    sh.getRange(2, 4, n, HEAD.length - 3).setValues(data.map(r => r.slice(3)));
    // pasar entregadas
    if (mover.length) {
      const en = ss.getSheetByName('Entregadas');
      mover.forEach(i => { const r = data[i]; en.appendRow([r[0], r[C['Cliente'] - 1], r[C['Ship date'] - 1], r[C['Llegada bodega'] - 1], r[C['Truck MX'] - 1], r[C['Producto'] - 1], r[C['Dónde va'] - 1], r[C['Último GPS'] - 1], fmt_(ahora)]); });
      mover.sort((a, b) => b - a).forEach(i => sh.deleteRow(i + 2));
    }
    publicar_(pub);
    if (avisosOn && correos.length && nuevos.length) enviar_(correos, nuevos);
  } finally { lock.releaseLock(); }
}

function enviar_(correos, nuevos) {
  const top = nuevos.reduce((a, b) => Math.max(a, b.lv), 0);
  const asunto = (top === 2 ? '🔴 ' : '🟡 ') + 'Babia GPS · ' + (nuevos.length === 1 ? 'PO ' + nuevos[0].po + ' · ' + nuevos[0].txt : nuevos.length + ' avisos de cargas');
  const filas = nuevos.map(a => '<tr><td style="padding:8px 10px;border-bottom:1px solid #e3e8ec"><b>PO ' + a.po + '</b><br><span style="color:#66757f">' + (a.cliente || '') + '</span></td>' +
    '<td style="padding:8px 10px;border-bottom:1px solid #e3e8ec">' + (a.lv === 2 ? '🔴 ' : '🟡 ') + a.txt + '<br><span style="color:#66757f">' + a.lugar + '</span></td></tr>').join('');
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a30"><p>Hay avisos nuevos en las cargas con GPS:</p>' +
    '<table style="border-collapse:collapse;min-width:420px">' + filas + '</table>' +
    '<p style="margin-top:16px"><a href="https://docs.google.com/spreadsheets/d/' + GPS_SHEET_ID + '/edit">Abrir hoja de GPS</a> · <a href="https://checorivera903-blip.github.io/babia-clima/">Abrir pantalla Babia</a></p>' +
    '<p style="color:#8a99a3;font-size:12px">Cada aviso llega una sola vez por carga. Para dejar de recibirlos, en la pestaña Config cambia «Avisos activos» a NO.</p></div>';
  MailApp.sendEmail({to: correos.join(','), subject: asunto, htmlBody: html, name: 'Babia GPS', replyTo: 'shipping@babia.com.mx'});
}

/* ---------- Datos para la pantalla (sin ligas de GPS) ---------- */
function publicar_(pub) {
  const o = {actualizado: new Date().toISOString(), cargas: pub};
  try { o.pz = embarquesZip_(); } catch (e) { o.pzErr = String(e.message || e).slice(0, 120); }
  let txt = JSON.stringify(o);
  if (txt.length > 8800) { delete o.pz; o.pzErr = 'demasiados embarques para publicar'; txt = JSON.stringify(o); }
  PropertiesService.getScriptProperties().setProperty('cargas', txt);
}

/* ---------- Embarques del día (para la pestaña «Embarques» de la pantalla) ----------
   Del PROGRAMA, sin precios ni márgenes:
   mx = salen de México ese día (SHIP DATE) agrupado por grower (Vendor)
   us = salen de bodega en EUA ese día (PU DATE) agrupado por PICK UP WH (INCO, Fresh House, Librado Piña…)
   dl = se entregan ese día (DLV DATE) con su estatus (DLVD)
   Se publica comprimido para ayer, hoy y mañana. */
function fechaCorta_(t) {
  const m = String(t || '').trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const hoy = new Date(); let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : hoy.getFullYear();
  let d = new Date(y, +m[1] - 1, +m[2]);
  if (!m[3]) { if (d - hoy > 200 * 864e5) d = new Date(y - 1, +m[1] - 1, +m[2]); if (hoy - d > 200 * 864e5) d = new Date(y + 1, +m[1] - 1, +m[2]); }
  return d;
}
function embarquesDia_() {
  const rng = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName(PROGRAMA_TAB).getDataRange();
  const vals = rng.getDisplayValues(), bgs = rng.getBackgrounds();
  const h = vals[0].map(x => String(x).trim().toUpperCase().replace(/\s+/g, ' '));
  const col = (...names) => { for (const n of names) { const i = h.findIndex(x => x.startsWith(n)); if (i >= 0) return i; } return -1; };
  const c = {sh: col('SHIP DATE'), po: col('PO#', 'PO'), cu: col('CUSTOMER'), wh: col('WH ARRIVAL'), q: col('QTY'), de: col('PRODUCT DESCRIPTION'),
    tm: col('TRUCK MX'), ve: col('VENDOR'), vs: col('VENDOR STATUS'), whs: col('WH STATUS'), whr: col('WH RECEIVED'), dl: col('DLVD'), pw: col('PICK UP WH'),
    tu: col('TRUCK US'), ds: col('DESTINATION'), pu: col('PU DATE'), pur: col('PU REAL'), dv: col('DLV DATE'), cpo: col('CUSTOMER PO'), cm: col('COMMENTS')};
  const g = (r, k) => c[k] >= 0 ? String(r[c[k]] || '').trim() : '';
  const key = d => d ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : '';
  const hoy = new Date(), dias = [-1, 0, 1].map(k => key(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + k)));
  const out = {}; dias.forEach(d => out[d] = {mx: {}, us: {}, dl: {}});
  // Semáforo de la fila según el color con que la pintan en el PROGRAMA (v verde, a amarillo, n naranja, r rojo) o si dice cancelado
  const semFila = i => {
    const r = vals[i]; if (/CANCEL/i.test(r.join(' '))) return 'r';
    const cnt = {}; bgs[i].slice(0, Math.min(bgs[i].length, 26)).forEach(c => { const k = colorSem_(c); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    return top || '';
  };
  const rank = {'': 0, v: 1, a: 2, n: 3, r: 4};
  const add = (bucket, r, extra, i) => {
    const po = g(r, 'po'); if (!po) return;
    const it = bucket[po] || (bucket[po] = Object.assign({po, cu: g(r, 'cu'), ve: g(r, 've'), tm: g(r, 'tm'), tu: g(r, 'tu'), wh: g(r, 'wh'), ds: g(r, 'ds'), pw: g(r, 'pw'), cpo: g(r, 'cpo'), vs: g(r, 'vs'), cm: g(r, 'cm').slice(0, 60), it: []}, extra));
    const sm = semFila(i); if (rank[sm] > rank[it.sem || '']) it.sem = sm;
    const q = g(r, 'q'), d = g(r, 'de'); if (d) it.it.push((q ? q + ' · ' : '') + d.slice(0, 40));
    ['tm', 'tu', 've', 'pw', 'ds', 'wh'].forEach(k => { if (!it[k] && g(r, k)) it[k] = g(r, k); });
  };
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i]; if (!g(r, 'po')) continue;
    const ks = key(fechaPrograma_(g(r, 'sh'))), kp = key(fechaCorta_(g(r, 'pu'))), kd = key(fechaCorta_(g(r, 'dv')));
    if (out[ks]) add(out[ks].mx, r, {whs: g(r, 'whs') || g(r, 'whr'), pr: g(r, 'pur')}, i);
    if (out[kd]) add(out[kd].dl, r, {st: g(r, 'dl')}, i);
  }
  const lista = o => Object.values(o).map(x => { const y = {}; Object.keys(x).forEach(k => { if (x[k] !== '' && !(Array.isArray(x[k]) && !x[k].length)) y[k] = x[k]; }); return y; });
  const res = {hoy: dias[1]}; dias.forEach(d => res[d] = {mx: lista(out[d].mx), dl: lista(out[d].dl)});
  return res;
}
function colorSem_(hex) {
  const m = String(hex || '').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); if (!m) return '';
  const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.12 || mx < 0.25) return '';            // blanco, gris o negro: sin color
  let hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hue = (hue * 60 + 360) % 360;
  if (hue < 18 || hue >= 330) return 'r';
  if (hue < 42) return 'n';
  if (hue < 70) return 'a';
  if (hue < 170) return 'v';
  return '';
}
function embarquesZip_() {
  const blob = Utilities.gzip(Utilities.newBlob(JSON.stringify(embarquesDia_()), 'application/json'));
  return Utilities.base64Encode(blob.getBytes());
}
function probarEmbarques() { const e = embarquesDia_(); const H = e[e.hoy]; const c = {}; H.mx.concat(H.dl).forEach(x => c[x.sem || '-'] = (c[x.sem || '-'] || 0) + 1); console.log('SEM ' + JSON.stringify(c) + ' ' + H.mx.map(x => x.po + ':' + (x.sem || '-') + ':' + (x.ve || '') + ':' + (x.cm || '')).join(' | ')); console.log(JSON.stringify(H).slice(0, 3000)); console.log('zip ' + embarquesZip_().length + ' bytes'); }
function doGet(e) {
  if (e && e.parameter && e.parameter.k && e.parameter.k === token_()) {
    const sh = SpreadsheetApp.openById(GPS_SHEET_ID).getSheetByName('Cargas');
    const n = sh.getLastRow() - 1;
    const rows = n > 0 ? sh.getRange(2, 1, n, 3).getValues() : [];
    const links = rows.filter(r => r[1] && r[2] !== true).map(r => ({id: llave_(String(r[0]).trim(), String(r[1]).trim()), link: String(r[1]).trim()}));
    return ContentService.createTextOutput(JSON.stringify({links})).setMimeType(ContentService.MimeType.JSON);
  }
  const s = PropertiesService.getScriptProperties().getProperty('cargas') || '{"cargas":[]}';
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}

