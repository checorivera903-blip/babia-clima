/* =====================================================================
   TMS Babia · Operación — v2
   Code.gs: acceso y permisos, lectura del PROGRAMA y del GPS, armado de cargas,
   etapas, excepciones y margen. Base.gs: base propia, sincronización y escrituras.
   El PROGRAMA y la hoja de GPS solo se LEEN. Guía: tms/LEEME.md
   ===================================================================== */

const PROGRAMA_ID  = '1Dv_w_2cUlPrnj71_X1R7fFhmx2BK8niuwFhtoviiI5E';
const PROGRAMA_TAB = 'Enter Data Here';
const GPS_ID       = '13YZniWud2oRH2Xu7Z9RXQBRL6aLnZGGocV1xQ3hHVDs';
const TZ           = 'America/Monterrey';
const DIAS_VIEJA   = 10;   // abierta con salida de hace más de 10 días → «vieja» (sigue visible)
const DIAS_ENTREGADA_VISIBLE = 3;
const HORAS_INCO_ALERTA = 48;

const CLIENTES = {
  'WM': 'Walmart USA', 'WMCAM': 'Walmart Centroamérica', 'WALMEX': 'Walmart México', 'BJS': "BJ's",
  'HEB': 'H-E-B', 'METRO': 'Metro (Canadá)', 'BERCY': 'Bercy', 'PPS': 'PPS', 'LOOMIS': 'Loomis'
};
const PIDE_MX = ['WM', 'BJS', 'WMCAM', 'WALMEX', 'METRO'];   // si falta carrier MX y sale pronto → rojo
const PIDE_US = ['WM', 'BJS', 'HEB'];                        // si falta carrier USA y se recoge pronto → rojo
const PIDE_CITA = ['WM', 'BJS', 'HEB'];
const VEND_USA = ['ANAVALE', 'TEXAS', 'PARKER', 'LOOMIS', 'TX'];  // cargan en EUA: no llevan carrier MX
const CENTROAMERICA = /HONDURAS|COSTA ?RICA|GUATEMALA|SALVADOR|NICARAGUA|PANAM/i;

/* Etapas (columnas del tablero). Ruta vía INCO o directa por Cd. Hidalgo. */
const ETAPAS = ['Programada', 'Carrier asignado', 'Tránsito MX', 'En INCO', 'Tránsito USA', 'En CD', 'Entrega'];
const HITOS = {
  salio_empaque: {etapa: 2, nombre: 'Salió del empaque'},
  recibido_inco: {etapa: 3, nombre: 'Recibido en INCO', ruta: 'inco'},
  salio_inco:    {etapa: 4, nombre: 'Salió de INCO', ruta: 'inco'},
  cruce:         {etapa: 4, nombre: 'Cruzó por Cd. Hidalgo', ruta: 'directa'},
  llego_cd:      {etapa: 5, nombre: 'Llegó al CD'},
  entrega:       {etapa: 6, nombre: 'Resultado de entrega'},
  cerrada:       {etapa: 6, nombre: 'Caso cerrado'}
};
const HITOS_RUTA = {inco: ['salio_empaque', 'recibido_inco', 'salio_inco', 'llego_cd', 'entrega'], directa: ['salio_empaque', 'cruce', 'llego_cd', 'entrega']};

/* ---------------- Acceso y permisos (siempre del lado del servidor) ---------------- */
const ROLES = {
  admin:          {dinero: 1, rates: 1, capturar: 1, logistica: 1, citas: 1, viajes: 1, pagos: 1, autorizar: 1, admin: 1},
  direccion:      {dinero: 1, rates: 1, capturar: 1, autorizar: 1},
  captura:        {dinero: 1, capturar: 1, citas: 1},
  logistica:      {rates: 1, logistica: 1, citas: 1, viajes: 1},
  administracion: {rates: 1, pagos: 1},
  citas:          {citas: 1},
  consulta:       {}
};
// Quién es: el correo lo da Google en el servidor; el navegador no puede cambiarlo.
// Roles en la pestaña «usuarios» de la base (email, nombre, rol). El dueño del script siempre es admin.
function usuario_() {
  let email = '', dueno = '';
  try { email = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  try { dueno = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  let u = null;
  try { u = usuariosBase_()[email] || null; } catch (e) {}
  if (!u && email && email === dueno) u = {nombre: email.split('@')[0], rol: 'admin'};
  const rol = u && ROLES[u.rol] ? u.rol : '';
  return {email, nombre: (u && u.nombre) || email, rol, p: ROLES[rol] || null};
}
function requiere_(u, permiso) {
  if (!u.p) throw new Error('Sin acceso. Pide al administrador que te dé de alta en la pestaña «usuarios».');
  if (!desbloqueado_(u.email)) throw new Error('CLAVE_REQUERIDA');
  if (permiso && !u.p[permiso]) throw new Error('Tu rol (' + u.rol + ') no puede hacer este cambio.');
}

// Clave de entrada, además de la cuenta de Google. Solo se guarda su huella (SHA-256 con sal) en las propiedades
// del script, nunca la clave. Cada persona la escribe una vez y queda abierta 30 días; si se cambia la clave, todos la vuelven a escribir.
const CLAVE_DIAS = 30;
const normClave_ = s => String(s || '').toLowerCase().replace(/\s+/g, '');
const huellaClave_ = (s, sal) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + normClave_(s), Utilities.Charset.UTF_8));
const claveActiva_ = () => !!prop_('CLAVE_HASH');
function desbloqueado_(email) {
  if (!claveActiva_()) return true;
  const [t, ver] = String(prop_('CLAVE_OK|' + email) || '').split('|');
  return +t > Date.now() && ver === prop_('CLAVE_VER');
}
function entrar(clave) {
  const u = usuario_();
  if (!u.p) throw new Error('Sin acceso. Pide al administrador que te dé de alta.');
  if (!claveActiva_()) return 'ok';
  const c = CacheService.getScriptCache(), k = 'INTENTOS|' + u.email, n = +(c.get(k) || 0);
  if (n >= 8) throw new Error('Demasiados intentos. Espera 15 minutos.');
  if (huellaClave_(clave, prop_('CLAVE_SAL')) !== prop_('CLAVE_HASH')) { c.put(k, String(n + 1), 900); throw new Error('Clave incorrecta'); }
  c.remove(k); setProp_('CLAVE_OK|' + u.email, (Date.now() + CLAVE_DIAS * 864e5) + '|' + prop_('CLAVE_VER'));
  return 'ok';
}
// Solo el administrador. Vacía = quitar la clave.
function ponerClave(clave) {
  const u = usuario_(); requiere_(u, 'admin');
  if (!normClave_(clave)) { ['CLAVE_HASH', 'CLAVE_SAL', 'CLAVE_VER'].forEach(k => PropertiesService.getScriptProperties().deleteProperty(k)); return 'sin clave'; }
  if (normClave_(clave).length < 6) throw new Error('La clave debe tener al menos 6 letras o números.');
  const sal = Utilities.getUuid(), ver = String(Date.now());
  setProp_('CLAVE_SAL', sal); setProp_('CLAVE_HASH', huellaClave_(clave, sal)); setProp_('CLAVE_VER', ver);
  setProp_('CLAVE_OK|' + u.email, (Date.now() + CLAVE_DIAS * 864e5) + '|' + ver);
  return 'ok';
}

/* ---------------- Web ---------------- */
function doGet() {
  const u = usuario_();
  if (!u.p) return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width"><div style="font:16px system-ui;padding:40px;max-width:520px">' +
    '<h2>Sin acceso</h2><p>Esta cuenta (' + (u.email || 'sin correo visible') + ') no está dada de alta en el TMS de Babia. Pide acceso al administrador.</p></div>').setTitle('Babia · Operación');
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Babia · Operación')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Lo que pide la pantalla. Caché de 4 min separada por nivel de permiso (con o sin dinero). */
function datos(forzar) {
  const u = usuario_(); requiere_(u);
  const cache = CacheService.getScriptCache(), key = 'tms2' + u.rol;
  if (!forzar) {
    const z = cache.get(key);
    if (z) return conUsuario_(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString(), u);
  }
  sincronizar_(!!forzar);   // guarda éxito o error en propiedades; no truena la pantalla
  const out = JSON.stringify(filtrarPorRol_(armar_(), u));
  try { const z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(out)).getBytes()); if (z.length < 95000) cache.put(key, z, 240); } catch (e) {}
  return conUsuario_(out, u);
}
function conUsuario_(json, u) { const d = JSON.parse(json); d.usuario = {nombre: u.nombre, rol: u.rol, p: u.p, clave: claveActiva_()}; d.sync = estadoSync_(); return JSON.stringify(d); }
function limpiarCache_() { const c = CacheService.getScriptCache(); Object.keys(ROLES).forEach(n => c.remove('tms2' + n)); }

// Quien no tiene permiso de dinero no recibe compra, venta ni margen; sin «rates» tampoco recibe fletes.
function filtrarPorRol_(d, u) {
  if (u.p.dinero) return d;
  d.cargas.forEach(c => {
    c.lineas.forEach(l => { delete l.compra; delete l.venta; delete l.margen; delete l.fleteCaja; });
    delete c.dinero;
    if (!u.p.rates) delete c.rates;
  });
  delete d.resumen.dinero;
  if (!(u.p.rates || u.p.pagos || u.p.autorizar || u.p.viajes)) { delete d.viajes; delete d.facturas; }
  return d;
}

/* ---------------- Fechas ---------------- */
const MES = 'janfebmaraprmayjunjulaugsepoctnovdec';
const hoy0_ = () => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate()); };
const iso_ = d => d ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : '';
const dias_ = (a, b) => Math.round((a - b) / 864e5);
const isoAFecha_ = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
function cercano_(mes, dia, ancla) {
  let best = null;
  [-1, 0, 1].forEach(k => { const d = new Date(ancla.getFullYear() + k, mes, dia); if (d.getMonth() !== mes) return; if (!best || Math.abs(d - ancla) < Math.abs(best - ancla)) best = d; });
  return best;
}
// SHIP DATE: «Wednesday, Dec 9,». Texto no vacío que no se entiende → inválida.
function fechaLarga_(t) {
  const s = String(t || '').trim(); if (!s) return {d: null};
  const m = s.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})/i);
  if (!m) return {d: null, invalida: true, raw: s};
  return {d: cercano_(MES.indexOf(m[1].slice(0, 3).toLowerCase()) / 3, +m[2], hoy0_())};
}
// «12/9», «30/11». Si se puede leer como mes/día y día/mes con resultados distintos, se elige la más
// cercana a la salida PERO se marca como interpretada: no mueve semáforos hasta que alguien la confirme.
function fechaCorta_(t, ancla) {
  const s = String(t || '').trim(); if (!s) return {d: null};
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (!m) return {d: null, invalida: true, raw: s};
  const a = +m[1], b = +m[2], ref = new Date((ancla || hoy0_()).getTime() + 3 * 864e5), c = [];
  if (a >= 1 && a <= 12 && b >= 1 && b <= 31) c.push(cercano_(a - 1, b, ref));
  if (b >= 1 && b <= 12 && a >= 1 && a <= 31 && a !== b) c.push(cercano_(b - 1, a, ref));
  const ok = c.filter(Boolean).sort((x, y) => Math.abs(x - ref) - Math.abs(y - ref));
  if (!ok.length) return {d: null, invalida: true, raw: s};
  // Solo es ambigua si las dos lecturas son creíbles para esa carga (entre 15 días antes y 60 después de la salida).
  // Si una cae meses lejos, no hay duda real; si ninguna es creíble, también se marca para revisar.
  const base = ancla || hoy0_(), creible = d => { const x = dias_(d, base); return x >= -15 && x <= 60; };
  const cre = ok.filter(creible);
  const interp = (cre.length > 1 && iso_(ok[0]) !== iso_(ok[1])) || cre.length === 0;
  return {d: ok[0], interp, alt: ok[1] || null, raw: s};
}

/* ---------------- Lectura del PROGRAMA y del GPS (solo lectura) ---------------- */
const norm_ = s => String(s || '').toUpperCase().replace(/\s+/g, '').trim();
const limpio_ = s => String(s || '').replace(/\s+/g, ' ').trim();
const numP_ = s => { const n = parseFloat(String(s == null ? '' : s).replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return isNaN(n) ? null : n; };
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

function leerPrograma_() {
  const hoja = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName(PROGRAMA_TAB);
  if (!hoja) throw new Error('No encontré la pestaña «' + PROGRAMA_TAB + '» en el PROGRAMA (¿la renombraron?)');
  const rng = hoja.getDataRange();
  const vals = rng.getDisplayValues(), bgs = rng.getBackgrounds();
  const h = vals[0].map(x => String(x).trim().toUpperCase().replace(/\s+/g, ' '));
  const col = (...ns) => { for (const n of ns) { const i = h.findIndex(x => x.startsWith(n)); if (i >= 0) return i; } return -1; };
  const C = {sh: col('SHIP DATE'), po: col('PO#', 'PO'), cu: col('CUSTOMER'), it: col('ITEM'), q: col('QTY'),
    de: col('PRODUCT DESCRIPTION'), tm: col('TRUCK MX'), oc: col('OC'), pu: col('PU#'), cm: col('COMMENTS'), ve: col('VENDOR'), vs: col('VENDOR STATUS'),
    inv: col('VENDOR INV'), whr: col('WH RECEIVED'), whs: col('WH STATUS'), dl: col('DLVD'), pw: col('PICK UP WH'), ow: col('OWNER'),
    tu: col('TRUCK US'), ds: col('DESTINATION'), pud: col('PU DATE'), pur: col('PU REAL'), dv: col('DLV DATE'), cpo: col('CUSTOMER PO'),
    compra: col('COMPRA'), venta: col('PRECIO DE VENTA'), boxbag: col('BOX'), iochb: col('I&O'), rm: col('RM'), mxf: col('MX FREIGHT'), usf: col('US FREIGHT')};
  const filas = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i], g = k => C[k] >= 0 ? limpio_(r[C[k]]) : '';
    // Filas plantilla del final del PROGRAMA (solo «#N/A» o vacías) no son cargas
    if (!g('po') && !g('sh') && !g('it') && (!g('de') || /^#N\/A$/i.test(g('de')))) continue;
    const sh = fechaLarga_(g('sh')), ship = sh.d;
    const f = {fila: i + 1, po: g('po'), cu: g('cu'), ship, item: g('it'), q: g('q'), de: g('de'), tm: g('tm'), oc: g('oc'), pun: g('pu'),
      cm: g('cm'), ve: g('ve'), vs: g('vs').toUpperCase(), inv: g('inv'), whr: g('whr').toUpperCase(), whs: g('whs').toUpperCase(),
      dl: g('dl').toUpperCase(), pw: g('pw'), ow: g('ow'), tu: g('tu'), ds: g('ds'), cpo: g('cpo'),
      compra: g('compra'), venta: g('venta'), boxbag: g('boxbag'), iochb: g('iochb'), rm: g('rm'), mxf: g('mxf'), usf: g('usf'),
      interp: [], invalidas: [], cancel: /CANCEL/i.test(r.join(' '))};
    if (sh.invalida) f.invalidas.push('ship=' + sh.raw);
    ['pud', 'pur', 'dv'].forEach(k => {
      const x = fechaCorta_(g(k), ship); f[k] = x.d;
      if (x.invalida) f.invalidas.push(k + '=' + x.raw);
      if (x.interp) f.interp.push(k + '=' + x.raw + '>' + iso_(x.d) + '|' + iso_(x.alt));
    });
    const cnt = {}; bgs[i].slice(0, 26).forEach(c => { const k = colorSem_(c); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    f.color = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '';
    filas.push(f);
  }
  return filas;
}

// GPS: solo ubicación y antigüedad de la señal. Nunca decide si una carga se entregó.
function leerGPS_() {
  const ss = SpreadsheetApp.openById(GPS_ID), out = {};
  ['Cargas'].forEach(tab => {
    const sh = ss.getSheetByName(tab); if (!sh || sh.getLastRow() < 2) return;
    const v = sh.getDataRange().getDisplayValues(), h = v[0].map(x => String(x).trim()), c = n => h.indexOf(n);
    for (let i = 1; i < v.length; i++) {
      const r = v[i], po = norm_(r[c('PO')]); if (!po) continue;
      out[po] = {donde: limpio_(r[c('Dónde va')]), estado: limpio_(r[c('Estado')]), ultimo: limpio_(r[c('Último GPS')]),
        sem: limpio_(r[c('Semáforo')]), alerta: limpio_(r[c('Alerta')]), lat: parseFloat(r[c('_lat')]) || null, lon: parseFloat(r[c('_lon')]) || null,
        tieneLiga: !!limpio_(r[c('Link GPS')])};
      // Temperatura que deja el robot (recorder SensiWatch): «… · 35.2 °F»; la serie se toma de la liga, que no sale de aquí
      const tm = String(r[c('Estado')] || '').match(/(-?\d+(?:\.\d+)?)\s*°F/), ser = String(r[c('Link GPS')] || '').split(/\s*[|\n]\s*|\s\+\s/).map(x => x.trim())
        .map(x => (x.match(/^(?:sensiwatch\s*[:#]?\s*)?([A-Z0-9]{8,12})$/i) || x.match(/sensiwatch\.com\/trips\/public-details\/[^/]+\/([A-Z0-9]{8,12})/i) || [])[1]).find(Boolean);
      out[po].temp = tm ? +tm[1] : null; out[po].recorder = ser ? ser.toUpperCase() : ''; out[po].horaIso = horaGPS_(out[po].ultimo);
    }
  });
  return out;
}
// «13/12 09:50» → «2026-12-13 09:50:00» (si cae en el futuro, es del año pasado)
function horaGPS_(txt) {
  const m = String(txt || '').match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/); if (!m) return '';
  const a = new Date(); let d = new Date(a.getFullYear(), +m[2] - 1, +m[1], +m[3], +m[4]);
  if (d - a > 864e5) d = new Date(a.getFullYear() - 1, +m[2] - 1, +m[1], +m[3], +m[4]);
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm:ss');
}
function gpsDe_(gps, po) {
  const k = norm_(po); if (!k) return null;
  if (gps[k]) return gps[k];
  const hit = Object.keys(gps).find(x => k.split('/').some(p => p && p === x) || x.split('/').some(p => p && p === k));
  return hit ? gps[hit] : null;
}
// «11/12 13:50» → minutos desde la última señal (aprox.); null si no se entiende
function edadGPS_(txt) {
  const m = String(txt || '').match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/); if (!m) return null;
  const ahora = new Date(), d = new Date(ahora.getFullYear(), +m[2] - 1, +m[1], +m[3], +m[4]);
  return Math.round((ahora - d) / 60000);
}

/* ---------------- Armado de cargas ---------------- */
function armar_() {
  const hoy = hoy0_(), base = leerBase_(), gps = (() => { try { return leerGPS_(); } catch (e) { return {}; } })();
  const TT = (() => { try { return leerTemp_(db_()); } catch (e) { return {recs: {}, lects: []}; } })(), reglas = reglasTemp_();
  const casosTemp = {}; base.eventos.forEach(e => { if (e.tipo === 'temp') (casosTemp[e.carga] = casosTemp[e.carga] || []).push(e); });
  TEMP_CTX_ = {TT, reglas, casosTemp};
  const porCarga = {};
  base.lineas.forEach(l => { if (l.estado !== 'retirada') (porCarga[l.carga] = porCarga[l.carga] || []).push(l); });
  const evPorCarga = {};
  base.eventos.forEach(e => { if (e.carga) (evPorCarga[e.carga] = evPorCarga[e.carga] || []).push(e); });
  const tc = tipoCambio_();
  // Viajes: cajas por carga para prorratear el costo de un viaje consolidado
  const cajasCarga = {};
  Object.keys(porCarga).forEach(id => cajasCarga[id] = porCarga[id].filter(l => l.estado !== 'conflicto' && l.cancel !== '1').reduce((s, l) => s + (numP_(l.q) || 0), 0));
  const viajes = (base.viajes || []).filter(v => v.estatus !== 'cancelado'), vPorCarga = {};
  viajes.forEach(v => {
    const ids = String(v.cargas || '').split(',').filter(Boolean), tot = ids.reduce((s, id) => s + (cajasCarga[id] || 0), 0);
    v._cajas = tot;
    ids.forEach(id => (vPorCarga[id] = vPorCarga[id] || []).push({v, parte: tot ? (cajasCarga[id] || 0) / tot : 1 / ids.length}));
  });
  let canceladas = 0, ocultasEntregadas = 0, anteriores = 0;
  const desde = prop_('DESDE') || '2026-12-01';
  const cargas = [];
  Object.keys(porCarga).forEach(id => {
    const todas = porCarga[id], conf = todas.filter(l => l.estado === 'conflicto');
    const act = todas.filter(l => l.estado !== 'conflicto'), vivas = act.filter(l => l.cancel !== '1');
    if (!vivas.length && !conf.length) { canceladas++; return; }
    const c = carga_(base.cargas[id] || {id: id}, vivas.length ? vivas : conf, act.length - vivas.length, evPorCarga[id] || [], gps, hoy, tc, vivas.length ? conf : [], vPorCarga[id] || []);
    if (c.cerrada && !c.visibleEntregada) { ocultasEntregadas++; return; }
    // Solo órdenes desde DESDE (propiedad DESDE, por omisión 1 dic 2026): lo anterior ya es pasado
    if (c.ship && c.ship < desde) { anteriores++; return; }
    cargas.push(c);
  });
  const peso = {rojo: 0, ambar: 1, verde: 2, gris: 3};
  cargas.sort((a, b) => (peso[a.sem] - peso[b.sem]) || ((a.proxima || '9') < (b.proxima || '9') ? -1 : 1));
  const abiertas = cargas.filter(c => !c.cerrada);
  let tv = 0, tm = 0, prov = 0;
  abiertas.forEach(c => { tv += c.dinero.venta; tm += c.dinero.margen; if (c.dinero.estado !== 'final') prov++; });
  return {
    corte: Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"), hoy: iso_(hoy), etapas: ETAPAS, hitos: HITOS, hitosRuta: HITOS_RUTA,
    resumen: {riesgo: abiertas.filter(c => c.sem === 'rojo').length, vigilar: abiertas.filter(c => c.sem === 'ambar').length,
      sinCarrier: abiertas.filter(c => c.faltaCarrier).length, enTransito: abiertas.filter(c => c.etapa >= 2 && c.etapa <= 5).length,
      viejas: abiertas.filter(c => c.vieja).length, conflictos: base.lineas.filter(l => l.estado === 'conflicto' || l.conflicto).length,
      canceladas, ocultasEntregadas, anteriores, desde, dinero: {venta: Math.round(tv), margen: Math.round(tm), provisionales: prov}},
    cargas,
    viajes: (base.viajes || []).map(v => viajeSalida_(v, base.cargas)).sort((a, b) => b.id.localeCompare(a.id)),
    tramos: TRAMOS, estatusViaje: ESTATUS_VIAJE,
    sinPO: viajesSinPO_(TT.recs, TT.lects),
    facturas: (() => { try { return facturasSinLigar_(db_()); } catch (e) { return []; } })(),
    robotFacturas: {ts: prop_('FACT_TS') || '', error: prop_('FACT_ERROR') || ''},
    temp: {ts: prop_('TEMP_TS') || '', error: prop_('TEMP_ERROR') || '', reglas}
  };
}

function primero_(L, k) { const f = L.find(x => x[k]); return f ? f[k] : ''; }
function todos_(L, k) { return [...new Set(L.map(x => x[k]).filter(Boolean))]; }
function fechaMin_(L, k) { const d = L.map(x => x[k]).filter(Boolean).sort((a, b) => a - b); return d[0] || null; }
const CAMPOS_CARGA_PROG = ['tm', 'tu', 'pw', 'ds', 'ship', 'pud', 'pur', 'dv'];

function carga_(cx, L, nCancel, eventos, gpsMap, hoy, tc, conf, vjs) {
  conf = conf || []; vjs = vjs || [];
  const app = String(cx.app || '').split(',').filter(Boolean);
  // Valor efectivo de cada campo de la carga y de dónde viene (app o PROGRAMA)
  const fuente = {}, val = {};
  CAMPOS_CARGA_PROG.forEach(k => {
    if (app.indexOf(k) >= 0) { val[k] = cx[k] || ''; fuente[k] = 'app'; return; }
    val[k] = ['ship', 'pud', 'pur', 'dv'].indexOf(k) >= 0 ? iso_(fechaMin_(L, k)) : primero_(L, k);
    fuente[k] = 'programa';
  });
  // Fechas interpretadas o inválidas del PROGRAMA (solo cuentan si la app no las ha confirmado)
  const interp = {}, invalidas = [];
  L.forEach(l => {
    String(l.interp || '').split(';').filter(Boolean).forEach(s => { const m = s.match(/^(\w+)=(.*)>(.*)\|(.*)$/); if (m && fuente[m[1]] === 'programa') interp[m[1]] = {raw: m[2], leida: m[3], otra: m[4]}; });
    String(l.invalidas || '').split(';').filter(Boolean).forEach(s => { const m = s.match(/^(\w+)=(.*)$/); if (m && (m[1] === 'ship' || fuente[m[1]] === 'programa')) invalidas.push({campo: m[1], raw: m[2]}); });
  });
  const cu = primero_(L, 'cu'), cuK = norm_(cu).replace(/[^A-Z]/g, ''), po = primero_(L, 'po');
  const ve = todos_(L, 've'), veUSA = ve.some(v => VEND_USA.some(u => norm_(v).startsWith(u)));
  const ruta = cx.ruta || (cuK === 'WMCAM' || CENTROAMERICA.test(val.ds || '') ? 'directa' : 'inco');
  const pideMX = PIDE_MX.indexOf(cuK) >= 0 && !veUSA, pideUS = ruta === 'inco' && PIDE_US.indexOf(cuK) >= 0;

  // Hitos: lo último registrado en la app manda; si no hay, se deduce del estatus del PROGRAMA (sin hora).
  const hit = {};
  eventos.filter(e => e.tipo === 'hito' || e.tipo === 'anula').sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach(e => {
    if (e.tipo === 'anula') delete hit[e.hito]; else hit[e.hito] = {cuando: e.cuando, autor: e.autor, texto: e.texto, fuente: 'app'};
  });
  const st = k => L.some(l => l[k] === (k === 'whr' ? 'RECEIVED' : 'SHIPPED'));
  const ded = (h, cond) => { if (!hit[h] && cond) hit[h] = {cuando: '', fuente: 'programa'}; };
  ded('salio_empaque', st('vs'));
  if (ruta === 'inco') { ded('recibido_inco', st('whr')); ded('salio_inco', st('whs') || !!val.pur); }
  const dls = L.map(l => l.dl);
  let resultado = cx.resultado || '';
  if (!hit.entrega) {
    if (dls.indexOf('REJECTED') >= 0) { resultado = 'rechazada'; hit.entrega = {cuando: '', fuente: 'programa', texto: 'REJECTED en DLVD'}; }
    else if (dls.every(x => x === 'DELIVERED')) { resultado = 'entregada'; hit.entrega = {cuando: '', fuente: 'programa'}; }
    else if (dls.some(x => x === 'DELIVERED')) { resultado = 'parcial'; hit.entrega = {cuando: '', fuente: 'programa', texto: 'Solo algunas líneas dicen DELIVERED'}; }
  }
  let etapa = (val.tm || val.tu) ? 1 : 0;
  Object.keys(hit).forEach(h => { if (HITOS[h] && HITOS[h].etapa > etapa && h !== 'cerrada') etapa = HITOS[h].etapa; });
  const problema = resultado === 'rechazada' || resultado === 'parcial';
  const cerrada = (etapa === 6 && !problema) || !!hit.cerrada;

  // Tiempos por tramo (horas), solo con horas reales registradas
  const t = h => hit[h] && hit[h].cuando ? new Date(hit[h].cuando) : null, horas = (a, b) => a && b ? Math.round((b - a) / 36e5) : null;
  const ahora = new Date();
  const tramos = {mx: horas(t('salio_empaque'), t('recibido_inco') || t('cruce')),
    inco: t('recibido_inco') ? horas(t('recibido_inco'), t('salio_inco') || ahora) : null,
    usa: horas(t('salio_inco') || t('cruce'), t('llego_cd') || t('entrega'))};
  const enIncoHoras = etapa === 3 && t('recibido_inco') ? horas(t('recibido_inco'), ahora) : null;

  const ship = isoAFecha_(val.ship), pud = isoAFecha_(val.pud), dv = isoAFecha_(val.dv), cita = isoAFecha_(cx.citaFecha);
  const sinFecha = !ship, vieja = !cerrada && !!ship && dias_(ship, hoy) < -DIAS_VIEJA;
  const entregaDia = hit.entrega && hit.entrega.cuando ? new Date(hit.entrega.cuando) : dv;
  const visibleEntregada = !cerrada || problema || (entregaDia && dias_(entregaDia, hoy) >= -DIAS_ENTREGADA_VISIBLE);
  const g = gpsDe_(gpsMap, po), gEdad = g ? edadGPS_(g.ultimo) : null;
  // Temperatura (Temp.gs): recorder capturado en el TMS o, si no, el de la hoja de GPS
  const TC = TEMP_CTX_ || {TT: {recs: {}, lects: []}, reglas: REGLAS_TEMP_DEF, casosTemp: {}};
  const rec = recorderDe_(cx, TC.TT.recs, g), regla = TC.reglas[(rec && rec.regla) || 'general'] || TC.reglas.general;
  const enTransito = !cerrada && etapa >= 2 && etapa <= 5;
  const lecsC = lecturasDe_(rec, cx.id, TC.TT.lects);
  const tmp = evaluarTemp_(rec, lecsC, regla, new Date(), enTransito, TC.casosTemp[cx.id] || []);
  // Última ubicación conocida por el recorder / robot de seguimiento (para poner el camión en el mapa)
  const uL = lecsC.filter(x => x.lat && x.lon && !isNaN(+x.lat)).sort((a, b) => String(a.horaPlat).localeCompare(String(b.horaPlat))).pop();
  const ubic = uL ? {lat: +uL.lat, lon: +uL.lon, lugar: String(uL.texto || '').split(' · ')[0].replace(/^Recorder .*/, ''), hora: uL.horaPlat, fuente: uL.fuente,
    edadMin: (() => { const t = fh_(uL.horaPlat); return t ? Math.max(0, Math.round((Date.now() - t.getTime()) / 6e4)) : null; })()} : null;

  // Excepciones: cada una con nivel, responsable, próxima acción y vencimiento
  const ex = [], add = (nivel, texto, resp, accion, vence) => ex.push({nivel, texto, resp, accion, vence: vence ? (typeof vence === 'string' ? vence : iso_(vence)) : iso_(hoy)});
  const cuando = d => d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d < 0 ? 'hace ' + (-d) + ' días' : 'en ' + d + ' días';
  const dS = ship ? dias_(ship, hoy) : null, dP = pud ? dias_(pud, hoy) : null, dD = dv && !interp.dv ? dias_(dv, hoy) : null;
  if (resultado === 'rechazada' && !hit.cerrada) add('rojo', 'Rechazada por el cliente' + (hit.entrega && hit.entrega.texto ? ' · ' + hit.entrega.texto : ''), 'Logística', 'Documentar rechazo, definir destino del producto y cerrar el caso');
  if (resultado === 'parcial' && !hit.cerrada) add('rojo', 'Entrega parcial' + (cx.cajasAceptadas || cx.cajasRechazadas ? ': ' + (cx.cajasAceptadas || '?') + ' aceptadas / ' + (cx.cajasRechazadas || '?') + ' rechazadas' : ''), 'Logística', 'Registrar cajas aceptadas y rechazadas y cerrar el caso');
  if (!cerrada) {
    if (g && /atender/i.test(g.sem)) add('rojo', g.alerta || 'El GPS marca «Atender»', 'Logística', 'Llamar al operador');
    if (etapa < 2 && pideMX && !val.tm && dS !== null && dS <= 1) add('rojo', 'Sale ' + cuando(dS) + ' y no tiene carrier MX', 'Logística', 'Asignar carrier MX', ship);
    else if (etapa < 2 && pideMX && !val.tm && dS !== null && dS <= 3) add('ambar', 'Sale ' + cuando(dS) + ' y todavía no tiene carrier MX', 'Logística', 'Asignar carrier MX', ship);
    const ref = dP !== null && !interp.pud ? dP : (dS !== null ? dS + 1 : null);
    if (etapa < 4 && pideUS && !val.tu && ref !== null && ref <= 1) add('rojo', 'Se recoge en INCO ' + cuando(ref) + ' y no tiene carrier USA', 'Logística', 'Asignar carrier USA', pud || ship);
    else if (etapa < 4 && pideUS && !val.tu && ref !== null && ref <= 3) add('ambar', 'Se recoge en INCO ' + cuando(ref) + ' y todavía no tiene carrier USA', 'Logística', 'Asignar carrier USA', pud || ship);
    if (dv && ship && !interp.dv && dias_(dv, ship) < -1) add('ambar', 'La fecha de entrega (' + iso_(dv) + ') es antes que la salida', 'Captura', 'Corregir la fecha de entrega');
    else if (dD !== null && dD <= -2 && etapa >= 2) add('rojo', 'La entrega era ' + cuando(dD) + ' y no hay resultado de entrega', 'Logística', 'Confirmar entrega y registrar el resultado', dv);
    else if (dD !== null && dD < 0 && etapa >= 2) add('ambar', 'La entrega era ' + cuando(dD) + ': falta registrar el resultado', 'Logística', 'Registrar resultado de entrega', dv);
    if (etapa < 2 && dS !== null && dS < 0) add('ambar', 'Salida era ' + cuando(dS) + ' y no hay registro de que salió del empaque', 'Logística', 'Confirmar si salió del empaque');
    if (enIncoHoras !== null && enIncoHoras > HORAS_INCO_ALERTA) add('ambar', 'Lleva ' + Math.round(enIncoHoras / 24 * 10) / 10 + ' días en INCO', 'Logística', 'Programar salida de INCO');
    if (PIDE_CITA.indexOf(cuK) >= 0 && dv && !interp.dv && !cx.folio && dD !== null && dD <= 2) add('ambar', 'Sin folio de cita y entrega ' + cuando(dD), 'Citas', 'Agendar cita y capturar folio', new Date(dv.getTime() - 2 * 864e5));
    if (g && /vigilar/i.test(g.sem)) add('ambar', g.alerta || 'El GPS marca «Vigilar»', 'Logística', 'Revisar con el carrier');
    if (etapa >= 2 && etapa <= 4 && !g && pideMX) add('ambar', 'En tránsito y sin GPS registrado', 'Logística', 'Pedir liga de GPS y pegarla en la hoja de GPS');
    if (!po) add('ambar', 'Fila sin PO# en el PROGRAMA', 'Captura', 'Capturar el PO');
    tmp.avisos.forEach(a => add(a.nivel, 'Temperatura: ' + a.texto, a.resp, a.accion));
    if (!rec && !vieja && (val.tm || val.tu) && ((etapa >= 2 && etapa <= 5) || (dS !== null && dS <= 1)))
      add('ambar', 'Falta ligar el recorder (serie o número de viaje) o marcar «sin recorder»', 'Logística', 'Capturarlo en la carga, en «Temperatura»', ship);
    if (ve.some(v => /\?/.test(v)) || !ve.length) add('ambar', 'Productor sin confirmar', 'Captura', 'Confirmar productor');
  }
  Object.keys(interp).forEach(k => add('ambar', 'Fecha ' + NOMBRE_FECHA[k] + ' «' + interp[k].raw + '» interpretada como ' + interp[k].leida + ' (podría ser ' + interp[k].otra + ')', 'Captura', 'Confirmar la fecha en la carga'));
  invalidas.forEach(x => add('ambar', 'Fecha ' + (NOMBRE_FECHA[x.campo] || x.campo) + ' inválida en el PROGRAMA: «' + x.raw + '»', 'Captura', 'Corregir la fecha'));
  if (conf.length || L.some(l => l.estado === 'conflicto' || l.conflicto)) add('ambar', 'Hay líneas que podrían estar duplicadas (PROGRAMA y app)', 'Captura', 'Revisar y resolver el conflicto en la carga');
  if (L.some(l => l.color === 'rojo')) add('rojo', 'Pintada en rojo en el PROGRAMA', 'Captura', 'Revisar con quien la pintó');
  else if (L.some(l => l.color === 'amarillo')) add('ambar', 'Pintada en amarillo en el PROGRAMA: hay que checarla', 'Captura', 'Revisar con quien la pintó');
  if (!cerrada && etapa === 5 && !problema && dD === 0) add('ambar', 'Se entrega hoy', 'Logística', 'Registrar resultado de entrega');

  const rojos = ex.filter(x => x.nivel === 'rojo'), ambar = ex.filter(x => x.nivel === 'ambar');
  let sem = 'verde', motivo = 'Todo en orden';
  if (rojos.length) { sem = 'rojo'; motivo = rojos[0].texto; }
  else if (ambar.length) { sem = 'ambar'; motivo = ambar[0].texto; }
  else if (etapa < 2 && dS !== null && dS > 0) { sem = 'gris'; motivo = 'Sale ' + cuando(dS) + ' · sin pendientes por ahora'; }
  else if (cerrada) motivo = 'Entregada' + (dv ? ' · ' + iso_(dv) : '');

  const dinero = dinero_(L, cx, ruta, tc, vjs);
  const cajas = L.reduce((s, l) => s + (numP_(l.q) || 0), 0);
  const lineas = L.map(l => ({id: l.id, rev: +(l.rev || 0), item: l.item, q: l.q, de: l.de, ve: l.ve, compra: l.compra, venta: l.venta,
    margen: dinero.porLinea[l.id], fila: l.fila, origen: l.origen, estado: l.estado, conflicto: l.conflicto || '', app: l.app || ''}));
  delete dinero.porLinea;
  return {
    id: cx.id, rev: +(cx.rev || 0), po: po || '(sin PO)', cliente: cu, clienteNombre: CLIENTES[cuK] || cu, ruta,
    productor: ve.join(' / '), destino: val.ds, bodega: val.pw, ship: val.ship, pu: val.pud, puReal: val.pur, entrega: val.dv,
    proxima: etapa >= 2 ? (val.dv || val.pud) : (val.ship || val.pud),
    carrierMX: val.tm, carrierUS: val.tu, pideMX, pideUS, fuente, interp, invalidas,
    faltaCarrier: !cerrada && ((pideMX && !val.tm && etapa < 2) || (pideUS && !val.tu && etapa < 4)),
    etapa, hitos: hit, resultado, cajasAceptadas: cx.cajasAceptadas || '', cajasRechazadas: cx.cajasRechazadas || '',
    tramos, enIncoHoras, cerrada, problema, vieja, sinFecha, visibleEntregada,
    sem, motivo, excepciones: ex,
    cita: {fecha: cx.citaFecha || '', hora: cx.citaHora || '', folio: cx.folio || ''}, recorder: cx.recorder || '', responsable: cx.responsable || '',
    proximo: (() => { const n = eventos.filter(e => e.tipo === 'nota').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0]; return n ? {texto: n.texto, autor: n.autor, fecha: n.fecha} : null; })(),
    docs: eventos.filter(e => e.tipo === 'doc').map(e => { const m = String(e.texto).match(/(https:\/\/\S+)\s*$/); return {tipo: e.hito, texto: String(e.texto).replace(/\s*·\s*https:\/\/\S+\s*$/, ''), url: m ? m[1] : '', fecha: e.fecha, autor: e.autor}; }),
    temp: {sem: cerrada ? 'apagado' : tmp.sem, estado: tmp.estado, linea1: tmp.linea1, linea2: tmp.linea2, actual: tmp.actual, min: tmp.min, max: tmp.max, fueraMin: tmp.fueraMin,
      regla: tmp.regla, plataforma: rec ? rec.plataforma || '' : '', ref: rec ? rec.serie || rec.viaje || '' : '', sinRecorder: !!(rec && rec.sinRecorder === '1'), tieneLiga: !!(rec && rec.liga),
      diag: (tmp.avisos[0] || {}).diag || '', ubic},
    rates: {mxCot: cx.rateMxCot || '', mxReal: cx.rateMxReal || '', usCot: cx.rateUsCot || '', usReal: cx.rateUsReal || '', monedaMx: cx.monedaMx || '', monedaUs: cx.monedaUs || ''},
    cajas, dinero,
    lineas, lineasCanceladas: nCancel,
    viajes: vjs.map(x => ({id: x.v.id, tramo: x.v.tramo, carrier: x.v.carrier, estatus: x.v.estatus, consolidado: String(x.v.cargas).split(',').length > 1})),
    lineasConflicto: conf.map(l => ({id: l.id, item: l.item, q: l.q, de: l.de, fila: l.fila, conflicto: l.conflicto})),
    oc: todos_(L, 'oc').join(', '), puNum: todos_(L, 'pun').join(', '), factura: todos_(L, 'inv').join(', '),
    poCliente: todos_(L, 'cpo').join(', '), owner: todos_(L, 'ow').join(', '), comentarios: todos_(L, 'cm'),
    gps: g ? {donde: g.donde, estado: g.estado, ultimo: g.ultimo, edadMin: gEdad, sem: g.sem, alerta: g.alerta, lat: g.lat, lon: g.lon, liga: g.tieneLiga} : null,
    filas: L.map(l => l.fila).filter(Boolean)
  };
}
let TEMP_CTX_ = null;
const NOMBRE_FECHA = {ship: 'de salida', pud: 'de recolección', pur: 'de recolección real', dv: 'de entrega'};

/* ---------------- Margen ----------------
   Regla: margen por caja = venta − compra − caja/bolsa − I&O/CHB − RM − flete MX por caja − flete USA por caja.
   Flete por caja = rate de la carga (real si existe; si no, cotizado) ÷ cajas de la carga (prorrateo por caja).
   Un rate en MXN se convierte a USD con el tipo de cambio configurado (TIPO_CAMBIO). Sin rate en la app se usa
   el flete por caja del PROGRAMA (MX freight / US Freight). Si falta compra, venta o algún flete requerido, el
   margen es PROVISIONAL y se dice qué falta: el faltante no se cuenta como cero en silencio.
   Caja/bolsa, I&O/CHB y RM vacíos sí cuentan como cero y así se muestra en la carga. */
function dinero_(L, cx, ruta, tc, vjs) {
  vjs = vjs || [];
  const cajas = L.reduce((s, l) => s + (numP_(l.q) || 0), 0), falta = [], nota = [];
  // Con viajes registrados, el flete sale de los viajes: factura validada > rate real > rate cotizado (+ extras),
  // prorrateado por cajas si el viaje lleva varias cargas.
  const deViajes = (tramo, lista) => {
    if (!lista.length) return undefined;
    let total = 0, real = true, ok = true;
    lista.forEach(({v, parte}) => {
      const fac = ['validada', 'autorizada', 'pagada'].indexOf(v.estatus) >= 0 && numP_(v.facturaMonto) !== null;
      const monto = fac ? numP_(v.facturaMonto) : costoEsperado_(v), mon = fac ? v.facturaMoneda : v.moneda;
      if (!fac && numP_(v.rateReal) === null) real = false;
      if (monto === null) { falta.push('rate del viaje ' + v.id); ok = false; return; }
      if (!mon) { falta.push('moneda del viaje ' + v.id); ok = false; return; }
      if (mon === 'MXN' && !tc) { falta.push('tipo de cambio para el viaje ' + v.id); ok = false; return; }
      total += (mon === 'MXN' ? monto / tc : monto) * parte;
    });
    if (!real) nota.push('flete ' + tramo + ' sin factura validada ni rate real (se usó el cotizado)');
    return {caja: ok ? total / (cajas || 1) : null, real};
  };
  const flete = (tramo, real, cot, mon) => {
    const r = numP_(real), c = numP_(cot), v = r !== null ? r : c;
    if (v === null) return null;
    if (r === null) nota.push('flete ' + tramo + ' cotizado (falta el real)');
    if (!mon) { falta.push('moneda del flete ' + tramo); return {caja: null, real: r !== null}; }
    if (mon === 'MXN') { if (!tc) { falta.push('tipo de cambio para flete ' + tramo); return {caja: null, real: r !== null}; } return {caja: v / tc / (cajas || 1), real: r !== null}; }
    return {caja: v / (cajas || 1), real: r !== null};
  };
  const vMx = deViajes('MX', vjs.filter(x => x.v.tramo === 'mx' || x.v.tramo === 'directo')), vUs = deViajes('USA', vjs.filter(x => x.v.tramo === 'usa'));
  const fMx = vMx !== undefined ? vMx : flete('MX', cx.rateMxReal, cx.rateMxCot, cx.monedaMx);
  const fUs = vUs !== undefined ? vUs : flete('USA', cx.rateUsReal, cx.rateUsCot, cx.monedaUs);
  const porLinea = {};
  let venta = 0, margen = 0, completo = true, sinCalc = 0;
  L.forEach(l => {
    const q = numP_(l.q) || 0, v = numP_(l.venta), co = numP_(l.compra);
    let fm = fMx ? fMx.caja : numP_(l.mxf), fu = fUs ? fUs.caja : numP_(l.usf);
    const faltaL = [];
    if (v === null) faltaL.push('venta'); if (co === null) faltaL.push('compra');
    if (fm === null && !(fMx && fMx.caja === null)) faltaL.push('flete MX');
    if (fu === null && ruta === 'inco' && !(fUs && fUs.caja === null)) faltaL.push('flete USA');
    if ((fMx && fMx.caja === null) || (fUs && fUs.caja === null)) faltaL.push('flete sin convertir');
    // Sin venta o sin compra no hay margen que mostrar (no se finge con ceros); sin flete se calcula y se marca provisional
    const m = v === null || co === null ? null : v - co - (fm || 0) - (fu || 0) - ['boxbag', 'iochb', 'rm'].reduce((s, k) => s + (numP_(l[k]) || 0), 0);
    porLinea[l.id] = {caja: m === null ? null : Math.round(m * 100) / 100, provisional: faltaL.length > 0, falta: faltaL};
    faltaL.forEach(x => { const t = x + ' (' + (l.de || l.item) + ')'; if (falta.indexOf(t) < 0) falta.push(t); });
    if (faltaL.length) completo = false;
    venta += (v || 0) * q; if (m !== null) margen += m * q; else sinCalc++;
  });
  if ((fMx && !fMx.real) || (fUs && !fUs.real) || falta.length) completo = false;
  const fc = f => f && f.caja !== null ? Math.round(f.caja * 100) / 100 : null;
  if (sinCalc) nota.push(sinCalc + ' línea(s) sin margen por falta de compra o venta: no suman al margen');
  return {venta: Math.round(venta), margen: Math.round(margen), estado: completo ? 'final' : 'provisional', falta, nota, cajas,
    fleteCaja: {mx: fc(fMx), us: fc(fUs)}, porLinea};
}

function viajeSalida_(v, cargas) {
  let ex = []; try { ex = JSON.parse(v.extras || '[]'); } catch (e) {}
  const ids = String(v.cargas || '').split(',').filter(Boolean);
  return {id: v.id, cargas: ids, pos: v.pos, clientes: [...new Set(ids.map(id => (cargas[id] || {}).po).filter(Boolean))], tramo: v.tramo, carrier: v.carrier,
    operador: v.operador, unidad: v.unidad, fecha: v.fecha, rateCot: v.rateCot, rateReal: v.rateReal, moneda: v.moneda, extras: ex, esperado: costoEsperado_(v),
    factura: {num: v.facturaNum, monto: v.facturaMonto, moneda: v.facturaMoneda, fecha: v.facturaFecha, url: v.facturaUrl},
    estatus: v.estatus, diferencia: v.diferencia, motivo: v.motivo, capturoFactura: v.capturoFactura, validadoPor: v.validadoPor,
    autorizadoPor: v.autorizadoPor, pagadoPor: v.pagadoPor, fechaPago: v.fechaPago, refPago: v.refPago, notas: v.notas, cajas: v._cajas || 0,
    rev: +(v.rev || 0), creado: v.creado, por: v.por};
}

/* Para probar desde el editor: Ejecutar → probar */
function probar() {
  const d = JSON.parse(datos(true));
  console.log(JSON.stringify(d.resumen), JSON.stringify(d.sync));
  d.cargas.slice(0, 15).forEach(c => console.log([c.sem, ETAPAS[c.etapa], c.po, c.cliente, c.ship, c.entrega, c.carrierMX, c.carrierUS, c.motivo].join(' | ')));
}
