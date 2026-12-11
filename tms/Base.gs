/* =====================================================================
   Base propia del TMS: hoja «TMS Babia · operación».
   - lineas:   una fila por línea de PO (lo que hoy es una fila del PROGRAMA)
   - cargas:   lo que el PROGRAMA no tiene, por PO (cita, folio, rates, recorder)
   - eventos:  línea de tiempo por PO
   - bitacora: cada cambio hecho desde la app (valor viejo / nuevo / quién / cuándo)
   Del PROGRAMA solo se LEE. Mientras corren en paralelo, lo que se cambia en la app
   gana sobre el PROGRAMA para ese campo; lo demás se sigue copiando del PROGRAMA.
   ===================================================================== */

const COLS = ['id', 'po', 'cu', 'ship', 'item', 'q', 'de', 'compra', 'tm', 'oc', 'pun', 'cm', 've', 'vs', 'inv', 'whr', 'whs', 'dl', 'pw', 'ow',
  'tu', 'ds', 'pud', 'pur', 'dv', 'cpo', 'venta', 'boxbag', 'iochb', 'rm', 'mxf', 'usf', 'color', 'cancel', 'origen', 'fila', 'app', 'creado', 'actualizado'];
const FECHAS = ['ship', 'pud', 'pur', 'dv'];
const CAMPOS_PO = ['tm', 'tu', 'pud', 'pur', 'dv', 'vs', 'whr', 'whs', 'dl', 'pw', 'ds', 've', 'cpo', 'oc', 'pun', 'inv'];
const COLS_CARGA = ['po', 'citaFecha', 'citaHora', 'folio', 'rateMx', 'rateUs', 'moneda', 'recorder', 'actualizado'];
const SYNC_MIN = 5;

function db_() {
  const p = PropertiesService.getScriptProperties();
  let id = p.getProperty('DB_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('TMS Babia · operación');
    p.setProperty('DB_ID', ss.getId());
    const hojas = {lineas: COLS, cargas: COLS_CARGA, eventos: ['fecha', 'po', 'tipo', 'texto', 'autor'],
      bitacora: ['fecha', 'po', 'linea', 'campo', 'viejo', 'nuevo', 'autor']};
    Object.keys(hojas).forEach((n, i) => {
      const sh = i === 0 ? ss.getSheets()[0].setName(n) : ss.insertSheet(n);
      sh.getRange(1, 1, 1, hojas[n].length).setValues([hojas[n]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      sh.getRange('A:AZ').setNumberFormat('@');   // todo como texto: nada de fechas o números "adivinados"
    });
  }
  return ss;
}
function tabla_(ss, n) {
  const sh = ss.getSheetByName(n), v = sh.getDataRange().getValues(), h = v[0];
  return {sh, h, rows: v.slice(1).map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i] === null ? '' : String(r[i])); return o; })};
}
function escribirTabla_(t) {
  const filas = t.rows.map(o => t.h.map(k => o[k] == null ? '' : String(o[k])));
  if (t.sh.getMaxRows() < filas.length + 1) t.sh.insertRowsAfter(t.sh.getMaxRows(), filas.length + 1 - t.sh.getMaxRows());
  if (filas.length) t.sh.getRange(2, 1, filas.length, t.h.length).setNumberFormat('@').setValues(filas);
  const sobra = t.sh.getLastRow() - 1 - filas.length;
  if (sobra > 0) t.sh.getRange(filas.length + 2, 1, sobra, t.h.length).clearContent();
}
const quien_ = q => { let e = ''; try { e = Session.getActiveUser().getEmail(); } catch (x) {} return q || e || 'app'; };
const ahora_ = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');

/* ---------- Sincronizar desde el PROGRAMA (solo lectura del PROGRAMA) ---------- */
function sincronizar_(forzar) {
  const p = PropertiesService.getScriptProperties(), ult = +(p.getProperty('ultimaSync') || 0);
  if (!forzar && Date.now() - ult < SYNC_MIN * 60000) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const ss = db_(), t = tabla_(ss, 'lineas'), porId = {};
    t.rows.forEach(r => porId[r.id] = r);
    const vistos = {}, nuevos = [];
    leerPrograma_().forEach(f => {
      const base = [norm_(f.po) || 'SINPO' + f.fila, norm_(f.item), norm_(f.q)].join('|');
      vistos[base] = (vistos[base] || 0) + 1;
      const id = base + '|' + vistos[base];
      const val = aLinea_(f);
      const r = porId[id];
      if (!r) { val.id = id; val.origen = 'programa'; val.creado = ahora_(); val.app = ''; nuevos.push(val); return; }
      const editados = (r.app || '').split(',').filter(Boolean);
      Object.keys(val).forEach(k => { if (editados.indexOf(k) < 0) r[k] = val[k]; });
    });
    t.rows = t.rows.concat(nuevos);
    escribirTabla_(t);
    p.setProperty('ultimaSync', String(Date.now()));
  } finally { lock.releaseLock(); }
}
function aLinea_(f) {
  const o = {};
  ['po', 'cu', 'item', 'q', 'de', 'compra', 'tm', 'oc', 'pun', 'cm', 've', 'vs', 'inv', 'whr', 'whs', 'dl', 'pw', 'ow', 'tu', 'ds', 'cpo',
    'venta', 'boxbag', 'iochb', 'rm', 'mxf', 'usf', 'color'].forEach(k => o[k] = f[k] == null ? '' : String(f[k]));
  FECHAS.forEach(k => o[k] = f[k] ? iso_(f[k]) : '');
  o.cancel = f.cancel ? '1' : '';
  o.fila = String(f.fila);
  return o;
}
const isoAFecha_ = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const num_ = s => { const n = parseFloat(String(s || '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return isNaN(n) ? 0 : n; };

// Líneas de la base con la forma que usa carga_()
function lineasBase_() {
  const ss = db_(), t = tabla_(ss, 'lineas');
  return t.rows.filter(r => r.id).map(r => Object.assign({}, r, {
    ship: isoAFecha_(r.ship), pud: isoAFecha_(r.pud), pur: isoAFecha_(r.pur), dv: isoAFecha_(r.dv),
    vs: (r.vs || '').toUpperCase(), whr: (r.whr || '').toUpperCase(), whs: (r.whs || '').toUpperCase(), dl: (r.dl || '').toUpperCase(),
    cancel: r.cancel === '1', fila: r.fila || r.id
  }));
}
function extras_() {
  const t = tabla_(db_(), 'cargas'), o = {};
  t.rows.forEach(r => { if (r.po) o[norm_(r.po)] = r; });
  return o;
}
function eventos_(po) {
  const k = norm_(po);
  return tabla_(db_(), 'eventos').rows.filter(r => norm_(r.po) === k).reverse().slice(0, 60);
}

/* ---------- Cambios desde la app ---------- */
// cambios: {tm, tu, pud, ...} a nivel PO  +  {citaFecha, folio, rateMx, ...} en «cargas»  +  nota (texto libre)
function guardar(po, cambios, quien) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  const autor = quien_(quien), k = norm_(po), ss = db_(), hechos = [];
  try {
    const t = tabla_(ss, 'lineas'), bit = ss.getSheetByName('bitacora'), log = [];
    const L = t.rows.filter(r => norm_(r.po) === k && r.cancel !== '1');
    if (!L.length) throw new Error('No encontré el PO ' + po + ' en la base.');
    CAMPOS_PO.forEach(c => {
      if (!(c in cambios)) return;
      let v = String(cambios[c] == null ? '' : cambios[c]).trim();
      if (['vs', 'whr', 'whs', 'dl'].indexOf(c) >= 0) v = v.toUpperCase();
      L.forEach(r => {
        if (r[c] === v) return;
        log.push([ahora_(), po, r.id, c, r[c], v, autor]);
        r[c] = v; r.actualizado = ahora_();
        const ed = (r.app || '').split(',').filter(Boolean); if (ed.indexOf(c) < 0) ed.push(c); r.app = ed.join(',');
      });
      if (log.some(x => x[3] === c)) hechos.push(NOMBRE_CAMPO[c] + ': ' + (v || '(vacío)'));
    });
    if (log.length) { escribirTabla_(t); bit.getRange(bit.getLastRow() + 1, 1, log.length, 7).setValues(log); }

    const tc = tabla_(ss, 'cargas');
    let ex = tc.rows.find(r => norm_(r.po) === k);
    const camposC = COLS_CARGA.filter(c => c !== 'po' && c !== 'actualizado' && c in cambios);
    if (camposC.length) {
      if (!ex) { ex = {po: po}; tc.rows.push(ex); }
      const logC = [];
      camposC.forEach(c => { const v = String(cambios[c] || '').trim(); if ((ex[c] || '') !== v) { logC.push([ahora_(), po, '', c, ex[c] || '', v, autor]); ex[c] = v; hechos.push(NOMBRE_CAMPO[c] + ': ' + (v || '(vacío)')); } });
      ex.actualizado = ahora_();
      if (logC.length) { escribirTabla_(tc); bit.getRange(bit.getLastRow() + 1, 1, logC.length, 7).setValues(logC); }
    }
    const ev = ss.getSheetByName('eventos');
    if (hechos.length) ev.appendRow([ahora_(), po, 'cambio', hechos.join(' · '), autor]);
    if (cambios.nota && String(cambios.nota).trim()) ev.appendRow([ahora_(), po, 'nota', String(cambios.nota).trim(), autor]);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('tms1');
  return JSON.stringify({ok: true, hechos});
}
const NOMBRE_CAMPO = {tm: 'Carrier MX', tu: 'Carrier USA', pud: 'Recolección en bodega', pur: 'Recolección real', dv: 'Entrega', vs: 'Estatus productor',
  whr: 'Llegó a bodega', whs: 'Salió de bodega', dl: 'Entrega (estatus)', pw: 'Bodega', ds: 'Destino', ve: 'Productor', cpo: 'PO del cliente', oc: 'OC',
  pun: 'PU#', inv: 'Factura proveedor', citaFecha: 'Cita', citaHora: 'Hora de cita', folio: 'Folio de cita', rateMx: 'Rate MX', rateUs: 'Rate USA',
  moneda: 'Moneda', recorder: 'Recorder'};

/* ---------- Orden nueva ---------- */
// o = {cu, po, ship, ve, ds, pw, cpo, oc, pun, tm, tu, dv, lineas:[{item, de, q, compra, venta}], nota}
function nuevaOrden(o, quien) {
  if (!o || !o.po || !o.cu || !o.ship || !(o.lineas || []).length) throw new Error('Faltan datos: cliente, PO, fecha de salida y al menos un producto.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  const autor = quien_(quien), ss = db_();
  try {
    const t = tabla_(ss, 'lineas');
    if (t.rows.some(r => norm_(r.po) === norm_(o.po) && r.cancel !== '1')) throw new Error('El PO ' + o.po + ' ya existe. Ábrelo desde la lista para cambiarlo.');
    const campos = ['cu', 'po', 've', 'ds', 'pw', 'cpo', 'oc', 'pun', 'tm', 'tu'];
    o.lineas.forEach((l, i) => {
      const r = {}; COLS.forEach(c => r[c] = '');
      campos.forEach(c => r[c] = String(o[c] || '').trim());
      r.ship = o.ship; r.dv = o.dv || '';
      r.item = String(l.item || ''); r.de = String(l.de || ''); r.q = String(l.q || ''); r.compra = String(l.compra || ''); r.venta = String(l.venta || '');
      r.ow = autor; r.origen = 'app'; r.app = COLS.join(','); r.creado = ahora_(); r.actualizado = ahora_();
      r.id = [norm_(o.po), norm_(r.item), norm_(r.q), 'app' + (i + 1)].join('|');
      t.rows.push(r);
    });
    escribirTabla_(t);
    ss.getSheetByName('eventos').appendRow([ahora_(), o.po, 'alta', 'Orden capturada · ' + o.lineas.length + ' producto(s)' + (o.nota ? ' · ' + o.nota : ''), autor]);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('tms1');
  return JSON.stringify({ok: true});
}

/* ---------- Catálogos para capturar rápido ---------- */
function catalogos() {
  const L = lineasBase_(), uniq = k => [...new Set(L.map(r => limpio_(r[k])).filter(Boolean))].sort();
  let items = [];
  try {
    const sh = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName('Items');
    items = sh.getDataRange().getDisplayValues().filter(r => r[0] && r[1]).map(r => ({item: limpio_(r[0]), de: limpio_(r[1]), pallet: limpio_(r[2])}));
  } catch (e) {}
  // Último precio usado por cliente + ítem (para sugerir compra y venta)
  const precios = {};
  L.slice().sort((a, b) => (a.ship || 0) - (b.ship || 0)).forEach(r => {
    if (!r.item) return;
    const k = norm_(r.cu) + '|' + norm_(r.item), x = precios[k] = precios[k] || {};
    if (num_(r.compra)) x.compra = String(num_(r.compra)); if (num_(r.venta)) x.venta = String(num_(r.venta)); if (r.ve) x.ve = r.ve; if (r.de) x.de = r.de;
  });
  return JSON.stringify({clientes: uniq('cu'), productores: uniq('ve'), carriers: [...new Set(uniq('tm').concat(uniq('tu')))].sort(),
    destinos: uniq('ds'), bodegas: uniq('pw'), items, precios});
}

function detalleExtra(po) { return JSON.stringify({eventos: eventos_(po)}); }
