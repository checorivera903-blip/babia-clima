/* =====================================================================
   TMS Babia · Operación — FASE 1 (SOLO LECTURA)
   Lee el PROGRAMA BABIA 26-27 y la hoja «Babia · GPS de cargas».
   NO ESCRIBE en ningún archivo. Ni una celda.
   Guía completa: tms/LEEME.md
   ===================================================================== */

const PROGRAMA_ID  = '1Dv_w_2cUlPrnj71_X1R7fFhmx2BK8niuwFhtoviiI5E';
const PROGRAMA_TAB = 'Enter Data Here';
const GPS_ID       = '13YZniWud2oRH2Xu7Z9RXQBRL6aLnZGGocV1xQ3hHVDs';
const TZ           = 'America/Monterrey';
const VENTANA_ATRAS = 10;   // días hacia atrás que se revisan (por SHIP DATE)
const VENTANA_ADELANTE = 10;

// Clientes: abreviatura del PROGRAMA → nombre para la pantalla
const CLIENTES = {
  'WM': "Walmart USA", 'WMCAM': 'Walmart Centroamérica', 'WALMEX': 'Walmart México', 'BJS': "BJ's",
  'HEB': 'H-E-B', 'METRO': 'Metro (Canadá)', 'BERCY': 'Bercy', 'PPS': 'PPS', 'LOOMIS': 'Loomis'
};
// Quién necesita carrier MX / carrier USA (si falta y sale pronto → rojo)
const PIDE_MX = ['WM', 'BJS', 'WMCAM', 'WALMEX', 'METRO'];
const PIDE_US = ['WM', 'BJS', 'HEB'];
// Productores que cargan en EUA (no llevan carrier MX)
const VEND_USA = ['ANAVALE', 'TEXAS', 'PARKER', 'LOOMIS', 'TX'];

/* ---------------- Web ---------------- */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Babia · Operación')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Lo que pide la pantalla. Se guarda 4 min en caché para no leer la hoja en cada clic. */
function datos(forzar) {
  const cache = CacheService.getScriptCache();
  if (!forzar) {
    const z = cache.get('tms1');
    if (z) return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString();
  }
  try { sincronizar_(!!forzar); } catch (e) { console.warn('sync: ' + e); }
  const out = JSON.stringify(armar_());
  try {
    const z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(out)).getBytes());
    if (z.length < 95000) cache.put('tms1', z, 240);
  } catch (e) {}
  return out;
}

/* ---------------- Fechas ---------------- */
const MES = 'janfebmaraprmayjunjulaugsepoctnovdec';
const hoy0_ = () => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate()); };
const iso_ = d => d ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : '';
const dias_ = (a, b) => Math.round((a - b) / 864e5);
function cercano_(mes, dia, ancla) {
  let best = null;
  [-1, 0, 1].forEach(k => { const d = new Date(ancla.getFullYear() + k, mes, dia); if (d.getMonth() !== mes) return; if (!best || Math.abs(d - ancla) < Math.abs(best - ancla)) best = d; });
  return best;
}
// «Wednesday, Dec 9,» → fecha
function fechaLarga_(t) {
  const m = String(t || '').match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})/i);
  return m ? cercano_(MES.indexOf(m[1].slice(0, 3).toLowerCase()) / 3, +m[2], hoy0_()) : null;
}
// «12/9», «9/12», «30/11», «12/9/26». En el PROGRAMA se usan mes/día y día/mes: gana la más cercana a la salida.
function fechaCorta_(t, ancla) {
  const m = String(t || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (!m) return null;
  const a = +m[1], b = +m[2], ref = new Date((ancla || hoy0_()).getTime() + 3 * 864e5), c = [];
  if (a >= 1 && a <= 12 && b >= 1 && b <= 31) c.push(cercano_(a - 1, b, ref));
  if (b >= 1 && b <= 12 && a >= 1 && a <= 31 && a !== b) c.push(cercano_(b - 1, a, ref));
  const ok = c.filter(Boolean).sort((x, y) => Math.abs(x - ref) - Math.abs(y - ref));
  return ok[0] || null;
}

/* ---------------- Color de la fila (semáforo que pintan en el PROGRAMA) ---------------- */
function colorSem_(hex) {
  const m = String(hex || '').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); if (!m) return '';
  const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.12 || mx < 0.25) return '';
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
  if (h < 18 || h >= 330) return 'rojo';
  if (h < 70) return 'amarillo';
  if (h < 170) return 'verde';
  return '';
}

/* ---------------- Lectura ---------------- */
const norm_ = s => String(s || '').toUpperCase().replace(/\s+/g, '').trim();
const limpio_ = s => String(s || '').replace(/\s+/g, ' ').trim();

function leerPrograma_() {
  const rng = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName(PROGRAMA_TAB).getDataRange();
  const vals = rng.getDisplayValues(), bgs = rng.getBackgrounds();
  const h = vals[0].map(x => String(x).trim().toUpperCase().replace(/\s+/g, ' '));
  const col = (...ns) => { for (const n of ns) { const i = h.findIndex(x => x.startsWith(n)); if (i >= 0) return i; } return -1; };
  const C = {sh: col('SHIP DATE'), po: col('PO#', 'PO'), cu: col('CUSTOMER'), wh: col('WH ARRIVAL'), it: col('ITEM'), q: col('QTY'),
    de: col('PRODUCT DESCRIPTION'), tm: col('TRUCK MX'), oc: col('OC'), pu: col('PU#'), cm: col('COMMENTS'), ve: col('VENDOR'), vs: col('VENDOR STATUS'),
    inv: col('VENDOR INV'), whr: col('WH RECEIVED'), whs: col('WH STATUS'), dl: col('DLVD'), pw: col('PICK UP WH'), ow: col('OWNER'),
    tu: col('TRUCK US'), ds: col('DESTINATION'), pud: col('PU DATE'), pur: col('PU REAL'), dv: col('DLV DATE'), cpo: col('CUSTOMER PO'),
    compra: col('COMPRA'), venta: col('PRECIO DE VENTA'), boxbag: col('BOX'), iochb: col('I&O'), rm: col('RM'), mxf: col('MX FREIGHT'), usf: col('US FREIGHT')};
  const filas = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i], g = k => C[k] >= 0 ? limpio_(r[C[k]]) : '';
    if (!g('po') && !g('de') && !g('sh')) continue;
    const ship = fechaLarga_(g('sh'));
    const cnt = {}; bgs[i].slice(0, 26).forEach(c => { const k = colorSem_(c); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    filas.push({fila: i + 1, po: g('po'), cu: g('cu'), ship, item: g('it'), q: g('q'), de: g('de'), tm: g('tm'), oc: g('oc'), pun: g('pu'),
      cm: g('cm'), ve: g('ve'), vs: g('vs').toUpperCase(), inv: g('inv'), whr: g('whr').toUpperCase(), whs: g('whs').toUpperCase(),
      dl: g('dl').toUpperCase(), pw: g('pw'), ow: g('ow'), tu: g('tu'), ds: g('ds'),
      pud: fechaCorta_(g('pud'), ship), pur: fechaCorta_(g('pur'), ship), dv: fechaCorta_(g('dv'), ship), cpo: g('cpo'),
      compra: g('compra'), venta: g('venta'), boxbag: g('boxbag'), iochb: g('iochb'), rm: g('rm'), mxf: g('mxf'), usf: g('usf'),
      color: Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '', cancel: /CANCEL/i.test(r.join(' '))});
  }
  return filas;
}

// Hoja de GPS: pestañas Cargas y Entregadas. Nunca se manda la liga del GPS a la pantalla.
function leerGPS_() {
  const ss = SpreadsheetApp.openById(GPS_ID), out = {};
  ['Cargas', 'Entregadas'].forEach(tab => {
    const sh = ss.getSheetByName(tab); if (!sh || sh.getLastRow() < 2) return;
    const v = sh.getDataRange().getDisplayValues(), h = v[0].map(x => String(x).trim());
    const c = n => h.indexOf(n);
    for (let i = 1; i < v.length; i++) {
      const r = v[i], po = norm_(r[c('PO')]); if (!po) continue;
      out[po] = {donde: limpio_(r[c('Dónde va')]), estado: limpio_(r[c('Estado')]), ultimo: limpio_(r[c('Último GPS')]),
        sem: limpio_(r[c('Semáforo')]), alerta: limpio_(r[c('Alerta')]), lat: parseFloat(r[c('_lat')]) || null, lon: parseFloat(r[c('_lon')]) || null,
        truck: limpio_(r[c('Truck MX')]), entregada: tab === 'Entregadas' || /TRUE|VERDADERO|✓/i.test(r[c('Entregada')] || ''),
        tieneLiga: !!limpio_(r[c('Link GPS')])};
    }
  });
  return out;
}
function gpsDe_(gps, po) {
  const k = norm_(po); if (!k) return null;
  if (gps[k]) return gps[k];
  const hit = Object.keys(gps).find(x => k.split('/').some(p => p && p === x) || x.split('/').some(p => p && p === k) || k.endsWith(x) || x.endsWith(k));
  return hit ? gps[hit] : null;
}

/* ---------------- Armado de cargas ---------------- */
function armar_() {
  const hoy = hoy0_(), gps = leerGPS_();
  let filas, ex = {}, fuente = 'base';
  try { filas = lineasBase_(); ex = extras_(); } catch (e) { filas = leerPrograma_(); fuente = 'programa'; }
  const desde = new Date(hoy.getTime() - VENTANA_ATRAS * 864e5), hasta = new Date(hoy.getTime() + VENTANA_ADELANTE * 864e5);
  const porPO = {};
  filas.forEach(f => {
    if (!f.ship || f.ship < desde || f.ship > hasta) return;
    const k = f.po ? norm_(f.po) : 'SINPO-' + f.fila;
    (porPO[k] = porPO[k] || []).push(f);
  });
  let canceladas = 0;
  const cargas = [];
  Object.keys(porPO).forEach(k => {
    const L = porPO[k], vivas = L.filter(f => !f.cancel);
    if (!vivas.length) { canceladas++; return; }
    const c = carga_(k, vivas, L.length - vivas.length, gps, hoy);
    const x = ex[k] || {};
    c.cita = {fecha: x.citaFecha || '', hora: x.citaHora || '', folio: x.folio || ''};
    c.rate = {mx: x.rateMx || '', us: x.rateUs || '', moneda: x.moneda || 'USD'};
    c.recorder = x.recorder || '';
    cargas.push(c);
  });
  const peso = {rojo: 0, ambar: 1, verde: 2, gris: 3};
  cargas.sort((a, b) => (peso[a.sem] - peso[b.sem]) || ((a.proxima || '9') < (b.proxima || '9') ? -1 : 1));
  const cuenta = s => cargas.filter(c => c.grupo !== 'entregada' && c.sem === s).length;
  return {
    corte: Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"), fuente,
    hoy: iso_(hoy),
    resumen: {riesgo: cuenta('rojo'), vigilar: cuenta('ambar'),
      sinCarrier: cargas.filter(c => c.grupo !== 'entregada' && c.faltaCarrier).length,
      sinArrancar: cargas.filter(c => c.grupo === 'semana').length,
      enTransito: cargas.filter(c => c.grupo === 'transito').length, canceladas},
    cargas
  };
}

function primero_(L, k) { const f = L.find(x => x[k]); return f ? f[k] : ''; }
function todos_(L, k) { return [...new Set(L.map(x => x[k]).filter(Boolean))]; }
function fechaMin_(L, k) { const d = L.map(x => x[k]).filter(Boolean).sort((a, b) => a - b); return d[0] || null; }

function carga_(k, L, nCancel, gpsMap, hoy) {
  const cu = primero_(L, 'cu'), cuK = norm_(cu).replace(/[^A-Z]/g, '');
  const ve = todos_(L, 've'), veUSA = ve.some(v => VEND_USA.some(u => norm_(v).startsWith(u)));
  const ship = fechaMin_(L, 'ship'), pud = fechaMin_(L, 'pud'), pur = fechaMin_(L, 'pur'), dv = fechaMin_(L, 'dv');
  const tm = primero_(L, 'tm'), tu = primero_(L, 'tu');
  const est = s => L.every(f => f[s]) ? L[0][s] : (L.find(f => f[s]) || {})[s] || '';
  const vs = L.some(f => f.vs === 'SHIPPED') ? 'SHIPPED' : est('vs');
  const whr = L.some(f => f.whr === 'RECEIVED') ? 'RECEIVED' : est('whr');
  const whs = L.some(f => f.whs === 'SHIPPED') ? 'SHIPPED' : est('whs');
  const dl = L.some(f => f.dl === 'REJECTED') ? 'REJECTED' : L.every(f => f.dl === 'DELIVERED') ? 'DELIVERED' : L.some(f => f.dl === 'DELIVERED') ? 'PARCIAL' : est('dl');
  const g = gpsDe_(gpsMap, L[0].po);
  const pideMX = PIDE_MX.indexOf(cuK) >= 0 && !veUSA, pideUS = PIDE_US.indexOf(cuK) >= 0;

  // Paso actual de la línea de tiempo
  const pasos = ['Programada', 'Carrier asignado', 'Salió del empaque', 'En bodega', 'Salió de bodega', 'Entregada'];
  let paso = 0;
  if (tm || tu) paso = 1;
  if (vs === 'SHIPPED' || pur || (g && g.lat)) paso = 2;
  if (whr === 'RECEIVED') paso = 3;
  if (whs === 'SHIPPED') paso = 4;
  if (dl === 'DELIVERED' || (g && g.entregada)) paso = 5;

  // Grupo: en tránsito / se mueve hoy / esta semana / entregada
  let grupo;
  if (paso === 5) grupo = 'entregada';
  else if (paso >= 2) grupo = 'transito';
  else if (ship && dias_(ship, hoy) <= 0) grupo = 'hoy';
  else if (pud && dias_(pud, hoy) <= 0) grupo = 'hoy';
  else grupo = 'semana';

  // Semáforo y motivo (el primer motivo rojo manda; luego ámbar)
  const rojo = [], ambar = [];
  const dS = ship ? dias_(ship, hoy) : null, dP = pud ? dias_(pud, hoy) : null, dD = dv ? dias_(dv, hoy) : null;
  const cuando = d => d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d < 0 ? 'hace ' + (-d) + ' días' : 'en ' + d + ' días';
  if (dl === 'REJECTED') rojo.push('Rechazada por el cliente (REJECTED en DLVD)');
  if (g && /atender/i.test(g.sem) && grupo !== 'entregada') rojo.push(g.alerta || 'El GPS marca «Atender»');
  const fechaRara = dv && ship && dias_(dv, ship) < -1;
  if (grupo !== 'entregada') {
    if (paso < 2 && pideMX && !tm && dS !== null && dS <= 1) rojo.push('Sale ' + cuando(dS) + ' y no tiene carrier MX');
    else if (paso < 2 && pideMX && !tm && dS !== null && dS <= 3) ambar.push('Sale ' + cuando(dS) + ' y todavía no tiene carrier MX');
    const ref = dP !== null ? dP : (dS !== null ? dS + 1 : null);
    if (paso < 4 && pideUS && !tu && ref !== null && ref <= 1) rojo.push('Se recoge en bodega ' + cuando(ref) + ' y no tiene carrier USA');
    else if (paso < 4 && pideUS && !tu && ref !== null && ref <= 3) ambar.push('Se recoge en bodega ' + cuando(ref) + ' y todavía no tiene carrier USA');
    if (fechaRara) ambar.push('DLV DATE (' + Utilities.formatDate(dv, TZ, 'd MMM') + ') es antes que la salida: revisar la fecha');
    else if (dD !== null && dD <= -2 && paso >= 2) rojo.push('La entrega era ' + cuando(dD) + ' y no está marcada DELIVERED');
    else if (dD !== null && dD < 0) ambar.push('La entrega era ' + cuando(dD) + ': falta marcar DELIVERED');
    if (grupo === 'hoy' && dS !== null && dS < 0) ambar.push('Salida era ' + cuando(dS) + ' y no aparece como SHIPPED');
    if (g && /vigilar/i.test(g.sem)) ambar.push(g.alerta || 'El GPS marca «Vigilar»');
    if (grupo === 'transito' && g && g.tieneLiga === false) ambar.push('En tránsito sin liga de GPS');
    if (grupo === 'transito' && !g && PIDE_MX.indexOf(cuK) >= 0) ambar.push('En tránsito y no está en la hoja de GPS');
    if (dD === 0 && !rojo.length) ambar.push('Se entrega hoy');
  }
  if (dl === 'PARCIAL') ambar.push('Entrega parcial: no todas las líneas dicen DELIVERED');
  if (L.some(f => f.color === 'rojo')) rojo.push('Pintada en rojo en el PROGRAMA');
  else if (L.some(f => f.color === 'amarillo')) ambar.push('Pintada en amarillo en el PROGRAMA: hay que checarla');
  if (grupo !== 'entregada') {
    if (!L[0].po) ambar.push('Fila sin PO# en el PROGRAMA');
    if (ve.some(v => /\?/.test(v)) || !ve.length) ambar.push('Productor sin confirmar');
  }

  let sem = 'verde', motivo = 'Todo en orden';
  if (rojo.length) { sem = 'rojo'; motivo = rojo[0]; }
  else if (ambar.length) { sem = 'ambar'; motivo = ambar[0]; }
  else if (grupo === 'semana') { sem = 'gris'; motivo = 'Sale ' + cuando(dS) + ' · sin pendientes por ahora'; }
  else if (grupo === 'entregada') motivo = 'Entregada' + (dv ? ' · ' + Utilities.formatDate(dv, TZ, 'd MMM') : '');

  const cajas = L.reduce((s, f) => s + (parseFloat(String(f.q).replace(/[^\d.]/g, '')) || 0), 0);
  return {
    id: k, po: L[0].po || '(sin PO)', cliente: cu, clienteNombre: CLIENTES[cuK] || cu,
    productor: ve.join(' / '), destino: primero_(L, 'ds'), bodega: primero_(L, 'pw'),
    ship: iso_(ship), pu: iso_(pud), puReal: iso_(pur), entrega: iso_(dv),
    proxima: iso_(grupo === 'transito' ? (dv || pud) : (ship || pud)),
    carrierMX: tm, carrierUS: tu, pideMX, pideUS,
    faltaCarrier: grupo !== 'entregada' && ((pideMX && !tm) || (pideUS && !tu)),
    estatus: {vendor: vs, bodegaRecibio: whr, bodega: whs, entrega: dl},
    pasos, paso, grupo, sem, motivo, motivos: rojo.concat(ambar),
    cajas, lineas: L.map(f => ({item: f.item, q: f.q, de: f.de, ve: f.ve, compra: f.compra, venta: f.venta, margen: margen_(f), fila: f.fila})), lineasCanceladas: nCancel,
    dinero: dinero_(L),
    oc: todos_(L, 'oc').join(', '), puNum: todos_(L, 'pun').join(', '), factura: todos_(L, 'inv').join(', '),
    poCliente: todos_(L, 'cpo').join(', '), owner: todos_(L, 'ow').join(', '),
    comentarios: todos_(L, 'cm'),
    gps: g ? {donde: g.donde, estado: g.estado, ultimo: g.ultimo, sem: g.sem, alerta: g.alerta, lat: g.lat, lon: g.lon, liga: g.tieneLiga} : null,
    filas: L.map(f => f.fila)
  };
}

/* Margen por caja = venta − compra − caja/bolsa − I&O/CHB − RM − flete MX − flete USA */
const numP_ = s => { const n = parseFloat(String(s || '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return isNaN(n) ? null : n; };
function margen_(f) {
  const v = numP_(f.venta), c = numP_(f.compra); if (v === null || c === null) return null;
  return v - c - ['boxbag', 'iochb', 'rm', 'mxf', 'usf'].reduce((s, k) => s + (numP_(f[k]) || 0), 0);
}
function dinero_(L) {
  let venta = 0, margen = 0, completo = true;
  L.forEach(f => { const q = numP_(f.q) || 0, v = numP_(f.venta), m = margen_(f); if (v === null || m === null) completo = false; venta += (v || 0) * q; margen += (m || 0) * q; });
  return {venta: Math.round(venta), margen: Math.round(margen), completo};
}

/* Para probar desde el editor: Ejecutar → probar */
function probar() {
  const d = JSON.parse(datos(true));
  console.log(JSON.stringify(d.resumen));
  d.cargas.slice(0, 15).forEach(c => console.log([c.sem, c.grupo, c.po, c.cliente, c.ship, c.entrega, c.carrierMX, c.carrierUS, c.motivo].join(' | ')));
}
