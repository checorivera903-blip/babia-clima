/* =====================================================================
   Base propia del TMS (v2): hoja «TMS Babia · operación».
   - lineas:   una fila por línea de producto. ID persistente «L-…»: no cambia si cambian
               cantidad, fila del PROGRAMA o carga. estado: activa | conflicto | retirada.
   - cargas:   una fila por carga (camión). ID «C-…». Una PO puede tener varias cargas.
               «app» lista los campos que manda la app (ganan sobre el PROGRAMA).
   - eventos:  hitos con hora (salió del empaque, recibido en INCO, …), notas y cambios.
   - bitacora: cada cambio con valor viejo, nuevo, autor y hora.
   - usuarios: email, nombre, rol (admin, direccion, captura, logistica, citas, consulta).
   Del PROGRAMA solo se LEE.
   ===================================================================== */

const SCHEMA = '2';
const LCOLS = ['id', 'carga', 'po', 'cu', 'item', 'q', 'de', 'compra', 'venta', 'boxbag', 'iochb', 'rm', 'mxf', 'usf', 've', 'oc', 'pun', 'inv', 'cm', 'ow', 'cpo',
  'ship', 'pud', 'pur', 'dv', 'tm', 'tu', 'pw', 'ds', 'vs', 'whr', 'whs', 'dl', 'color', 'cancel', 'interp', 'invalidas',
  'origen', 'fila', 'estado', 'conflicto', 'app', 'rev', 'idAnterior', 'creado', 'actualizado', 'vistoProg'];
const CCOLS = ['id', 'po', 'ruta', 'tm', 'tu', 'pw', 'ds', 'ship', 'pud', 'pur', 'dv', 'citaFecha', 'citaHora', 'folio',
  'rateMxCot', 'rateMxReal', 'rateUsCot', 'rateUsReal', 'monedaMx', 'monedaUs', 'recorder', 'resultado', 'cajasAceptadas', 'cajasRechazadas',
  'responsable', 'app', 'rev', 'creado', 'actualizado', 'por'];
const ECOLS = ['fecha', 'carga', 'po', 'tipo', 'hito', 'cuando', 'texto', 'autor'];
const BCOLS = ['fecha', 'carga', 'linea', 'campo', 'viejo', 'nuevo', 'autor'];
const UCOLS = ['email', 'nombre', 'rol'];
const DESDE_PROGRAMA = ['po', 'cu', 'item', 'q', 'de', 'compra', 'venta', 'boxbag', 'iochb', 'rm', 'mxf', 'usf', 've', 'oc', 'pun', 'inv', 'cm', 'ow', 'cpo',
  'ship', 'pud', 'pur', 'dv', 'tm', 'tu', 'pw', 'ds', 'vs', 'whr', 'whs', 'dl', 'color', 'cancel', 'interp', 'invalidas'];
const CAMPOS_LINEA_APP = ['item', 'de', 'q', 'compra', 'venta'];
const SYNC_MIN = 5;

const prop_ = k => PropertiesService.getScriptProperties().getProperty(k);
const setProp_ = (k, v) => PropertiesService.getScriptProperties().setProperty(k, String(v));
const ahora_ = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
const nuevoId_ = p => p + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);

/* ---------- Abrir / crear la base ---------- */
function db_(sinValidar) {
  let id = prop_('DB_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('TMS Babia · operación');
    setProp_('DB_ID', ss.getId()); setProp_('SCHEMA', SCHEMA);
    crearHojas_(ss, true);
    return ss;
  }
  if (!sinValidar && prop_('SCHEMA') !== SCHEMA) throw new Error('La base del TMS está en la versión anterior. Un administrador debe correr migrarV2() desde el editor de Apps Script (ver tms/LEEME.md).');
  if (!sinValidar) crearHojas_(ss, false);
  return ss;
}
function crearHojas_(ss, nueva) {
  const hojas = {lineas: LCOLS, cargas: CCOLS, eventos: ECOLS, bitacora: BCOLS, usuarios: UCOLS, viajes: VCOLS};
  Object.keys(hojas).forEach((n, i) => {
    if (ss.getSheetByName(n)) return;
    const primera = ss.getSheets()[0];
    const sh = nueva && i === 0 && ss.getSheets().length === 1 && primera.getLastRow() === 0 ? primera.setName(n) : ss.insertSheet(n);
    sh.getRange(1, 1, 1, hojas[n].length).setValues([hojas[n]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:BZ').setNumberFormat('@');   // todo como texto: nada de fechas o números «adivinados»
  });
}
function leer_(ss, n) {
  const sh = ss.getSheetByName(n), v = sh.getDataRange().getValues(), h = v[0].map(String);
  const rows = [];
  for (let i = 1; i < v.length; i++) {
    if (!v[i].some(x => x !== '' && x !== null)) continue;
    const o = {_r: i + 1}; h.forEach((k, j) => o[k] = v[i][j] === null || v[i][j] === undefined ? '' : String(v[i][j])); rows.push(o);
  }
  return {sh, h, rows};
}
const filaDe_ = (t, o) => t.h.map(k => o[k] == null ? '' : String(o[k]));
// Escribe solo esa fila (no toda la tabla)
function actualizarFila_(t, o) { t.sh.getRange(o._r, 1, 1, t.h.length).setNumberFormat('@').setValues([filaDe_(t, o)]); }
function agregarFilas_(t, L) {
  if (!L.length) return;
  const r0 = Math.max(t.sh.getLastRow(), 1) + 1;
  if (t.sh.getMaxRows() < r0 + L.length) t.sh.insertRowsAfter(t.sh.getMaxRows(), r0 + L.length - t.sh.getMaxRows());
  t.sh.getRange(r0, 1, L.length, t.h.length).setNumberFormat('@').setValues(L.map(o => filaDe_(t, o)));
  L.forEach((o, i) => { o._r = r0 + i; if (t.rows.indexOf(o) < 0) t.rows.push(o); });
}
// Reescribe la tabla completa (solo la sincronización, bajo candado)
function escribirTabla_(t) {
  const filas = t.rows.map(o => filaDe_(t, o));
  if (t.sh.getMaxRows() < filas.length + 1) t.sh.insertRowsAfter(t.sh.getMaxRows(), filas.length + 1 - t.sh.getMaxRows());
  if (filas.length) t.sh.getRange(2, 1, filas.length, t.h.length).setNumberFormat('@').setValues(filas);
  const sobra = t.sh.getLastRow() - 1 - filas.length;
  if (sobra > 0) t.sh.getRange(filas.length + 2, 1, sobra, t.h.length).clearContent();
  t.rows.forEach((o, i) => o._r = i + 2);
}
function usuariosBase_() {
  const out = {};
  leer_(db_(), 'usuarios').rows.forEach(r => { if (r.email) out[String(r.email).toLowerCase().trim()] = {nombre: r.nombre, rol: String(r.rol || '').trim().toLowerCase()}; });
  return out;
}
const enCandado_ = f => { const lock = LockService.getScriptLock(); if (!lock.tryLock(25000)) throw new Error('El sistema está ocupado guardando otro cambio. Intenta de nuevo en unos segundos.'); try { return f(); } finally { lock.releaseLock(); } };

/* ---------- Lectura de la base para armar la pantalla ---------- */
function leerBase_() {
  const ss = db_();
  const lineas = leer_(ss, 'lineas').rows.map(r => Object.assign(r, {
    ship: isoAFecha_(r.ship), pud: isoAFecha_(r.pud), pur: isoAFecha_(r.pur), dv: isoAFecha_(r.dv),
    vs: (r.vs || '').toUpperCase(), whr: (r.whr || '').toUpperCase(), whs: (r.whs || '').toUpperCase(), dl: (r.dl || '').toUpperCase()}));
  const cargas = {}; leer_(ss, 'cargas').rows.forEach(c => cargas[c.id] = c);
  return {lineas, cargas, eventos: leer_(ss, 'eventos').rows, viajes: hojaViajes_(ss).rows};
}

/* ---------- Sincronización desde el PROGRAMA ---------- */
function estadoSync_() {
  return {ok: prop_('SYNC_OK') || '', error: prop_('SYNC_ERROR') || '', errorEn: prop_('SYNC_ERROR_EN') || '', disparador: prop_('DISPARADOR') === '1',
    resumen: prop_('SYNC_RESUMEN') || ''};
}
function sincronizar_(forzar) {
  const ult = +(prop_('SYNC_TS') || 0);
  if (!forzar && Date.now() - ult < SYNC_MIN * 60000) return null;
  try {
    const r = enCandado_(() => importar_(leerPrograma_()));
    setProp_('SYNC_TS', Date.now()); setProp_('SYNC_OK', ahora_()); setProp_('SYNC_ERROR', '');
    setProp_('SYNC_RESUMEN', JSON.stringify(r));
    limpiarCache_();
    return r;
  } catch (e) {
    setProp_('SYNC_ERROR', String(e && e.message || e)); setProp_('SYNC_ERROR_EN', ahora_());
    console.error('sync: ' + (e && e.stack || e));
    return null;
  }
}
// Lo llama el disparador de cada 5 minutos (instalarDisparador)
function sincronizarProgramado() { sincronizar_(true); }
function instalarDisparador() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarProgramado').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarProgramado').timeBased().everyMinutes(5).create();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'leerTemperaturas').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('leerTemperaturas').timeBased().everyMinutes(10).create();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'leerFacturas').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('leerFacturas').timeBased().everyHours(1).create();
  setProp_('DISPARADOR', '1');
  return 'Disparadores instalados: PROGRAMA cada 5 min, temperatura cada 10 y facturas cada hora.';
}
function quitarDisparador() {
  ScriptApp.getProjectTriggers().filter(t => ['sincronizarProgramado', 'leerTemperaturas', 'leerFacturas'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  setProp_('DISPARADOR', '0');
}

const valoresProg_ = f => {
  const o = {};
  DESDE_PROGRAMA.forEach(k => o[k] = f[k] == null ? '' : String(f[k]));
  ['ship', 'pud', 'pur', 'dv'].forEach(k => o[k] = f[k] ? iso_(f[k]) : '');
  o.cancel = f.cancel ? '1' : ''; o.interp = (f.interp || []).join(';'); o.invalidas = (f.invalidas || []).join(';');
  return o;
};
// Llave de agrupación: el PO; si la fila no trae PO, se agrupa por cliente + salida + truck MX + productor
// (las líneas del mismo embarque que aún no tienen PO quedan juntas, y embarques distintos no se mezclan)
const llavePO_ = x => norm_(x.po) || 'SINPO|' + [x.cu, String(x.ship || '').slice(0, 10), x.tm, x.ve].map(v => norm_(v || '')).join('|');
function nuevaCargaObj_(po, ahora) { const c = {}; CCOLS.forEach(x => c[x] = ''); return Object.assign(c, {id: nuevoId_('C'), po, rev: '0', creado: ahora, actualizado: ahora}); }

/* Empareja las filas del PROGRAMA con las líneas de la base, PO por PO:
   1) misma fila del PROGRAMA y mismo ítem  2) mismo ítem y misma cantidad (única)  3) un solo candidato por ítem
   Lo que sobra: filas nuevas → líneas nuevas; líneas del PROGRAMA que ya no están → retiradas;
   si sobran de los dos lados (p. ej. PO capturada en app y en PROGRAMA con ítems distintos) → conflicto para revisión. */
function importar_(P) {
  const ss = db_(), tl = leer_(ss, 'lineas'), tc = leer_(ss, 'cargas'), te = leer_(ss, 'eventos');
  const ev = [], nuevasCargas = [], resumen = {filas: P.length, nuevas: 0, actualizadas: 0, retiradas: 0, conflictos: 0, divisiones: 0};
  const cargasPorPO = {};
  tc.rows.forEach(c => (cargasPorPO[norm_(c.po)] = cargasPorPO[norm_(c.po)] || []).push(c));
  const porKey = {}, filasKey = {};
  // Reparación: cargas sin PO que juntaron embarques distintos (versión anterior) se separan, una por embarque
  const sinPO = {};
  tl.rows.forEach(l => { if (l.estado !== 'retirada' && !norm_(l.po) && l.carga) { const k = llavePO_(l); ((sinPO[l.carga] = sinPO[l.carga] || {})[k] = sinPO[l.carga][k] || []).push(l); } });
  Object.keys(sinPO).forEach(cid => {
    const grupos = Object.keys(sinPO[cid]).sort((a, b) => sinPO[cid][b].length - sinPO[cid][a].length);
    grupos.slice(1).forEach(k => {
      const c = nuevaCargaObj_('', ahora_()); nuevasCargas.push(c);
      sinPO[cid][k].forEach(l => { l.carga = c.id; l.actualizado = ahora_(); });
      resumen.divisiones++;
    });
  });
  tl.rows.forEach(l => { if (l.estado === 'retirada') return; const k = llavePO_(l); (porKey[k] = porKey[k] || []).push(l); });
  P.forEach(f => { const k = llavePO_(Object.assign({}, f, {ship: valoresProg_(f).ship})); (filasKey[k] = filasKey[k] || []).push(f); });
  const ahora = ahora_();
  const actualizar = (l, f) => {
    const v = valoresProg_(f), ed = String(l.app || '').split(',');
    let cambio = false;
    Object.keys(v).forEach(k => { if (ed.indexOf(k) < 0 && l[k] !== v[k]) { l[k] = v[k]; cambio = true; } });
    if (l.fila !== String(f.fila)) { l.fila = String(f.fila); cambio = true; }
    l.vistoProg = ahora; if (cambio) { l.actualizado = ahora; resumen.actualizadas++; }
  };
  const cargaPara = (f, k) => {
    const po = norm_(f.po), lista = po ? cargasPorPO[po] || [] : [], tmF = norm_(f.tm);
    if (!po) {   // sin PO: va con las líneas del mismo embarque; si no hay, carga nueva
      const otro = (porKey[k] || []).find(l => l.carga && l.estado !== 'retirada');
      if (otro) return otro.carga;
      const c = nuevaCargaObj_('', ahora); nuevasCargas.push(c); return c.id;
    }
    if (lista.length) {
      const porTruck = lista.find(c => tmF && norm_(efectivoTm_(c, tl.rows)) === tmF);
      if (porTruck) return porTruck.id;
      const sinTruck = lista.find(c => !efectivoTm_(c, tl.rows));
      if (!tmF || sinTruck || lista.length > 1) return (sinTruck || lista[0]).id;
      if (String(lista[0].app || '').split(',').indexOf('tm') >= 0) return lista[0].id;
    }
    const c = nuevaCargaObj_(f.po, ahora);
    nuevasCargas.push(c); (cargasPorPO[po] = cargasPorPO[po] || []).push(c);
    if (lista.length) { ev.push([ahora, c.id, f.po, 'division', '', '', 'La PO va en otro camión (' + f.tm + '): se separó en una carga nueva', 'sistema']); resumen.divisiones++; }
    return c.id;
  };
  const nueva = (f, k, estado, conflicto) => {
    const l = {}; LCOLS.forEach(x => l[x] = '');
    Object.assign(l, valoresProg_(f), {id: nuevoId_('L'), origen: 'programa', fila: String(f.fila), estado, conflicto: conflicto || '', rev: '0', creado: ahora, actualizado: ahora, vistoProg: ahora});
    l.carga = cargaPara(f, k);
    tl.rows.push(l); (porKey[k] = porKey[k] || []).push(l); resumen.nuevas++;
    return l;
  };
  const claves = new Set(Object.keys(porKey).concat(Object.keys(filasKey)));
  claves.forEach(k => {
    const R = (filasKey[k] || []).slice(), Lk = (porKey[k] || []).slice(), par = new Map(), usadas = new Set();
    const libres = () => Lk.filter(l => !usadas.has(l.id));
    // 1) misma fila + mismo ítem
    R.forEach(f => { const l = libres().find(x => x.fila === String(f.fila) && norm_(x.item) === norm_(f.item)); if (l) { par.set(f, l); usadas.add(l.id); } });
    // 2) mismo ítem y cantidad, sin ambigüedad
    R.filter(f => !par.has(f)).forEach(f => {
      const cand = libres().filter(x => norm_(x.item) === norm_(f.item) && norm_(x.q) === norm_(f.q));
      const rivales = R.filter(g => !par.has(g) && norm_(g.item) === norm_(f.item) && norm_(g.q) === norm_(f.q));
      if (cand.length === 1 && rivales.length === 1) { par.set(f, cand[0]); usadas.add(cand[0].id); }
    });
    // 3) un solo candidato por ítem (p. ej. cantidad corregida de 900 a 850)
    R.filter(f => !par.has(f)).forEach(f => {
      const cand = libres().filter(x => norm_(x.item) === norm_(f.item));
      const rivales = R.filter(g => !par.has(g) && norm_(g.item) === norm_(f.item));
      if (cand.length === 1 && rivales.length === 1) { par.set(f, cand[0]); usadas.add(cand[0].id); }
    });
    par.forEach((l, f) => actualizar(l, f));
    const sobranF = R.filter(f => !par.has(f));
    const sobranL = libres();
    const sobranApp = sobranL.filter(l => l.origen === 'app' && !l.fila);
    if (sobranF.length && sobranApp.length) {
      // Ambiguo (PO en app y en PROGRAMA que no cuadran): no se adivina. Líneas nuevas en conflicto + aviso en las de la app.
      const nuevas = sobranF.map(f => nueva(f, k, 'conflicto', 'Posible duplicado de: ' + sobranApp.map(l => l.id).join(', ')));
      sobranApp.forEach(l => { l.conflicto = 'Posible duplicado de: ' + nuevas.map(n => n.id).join(', '); l.actualizado = ahora; });
      resumen.conflictos += nuevas.length;
      ev.push([ahora, nuevas[0].carga, sobranF[0].po, 'conflicto', '', '', 'Líneas del PROGRAMA que no se pudieron emparejar con las de la app: revisar', 'sistema']);
    } else sobranF.forEach(f => nueva(f, k, 'activa'));
    sobranL.filter(l => l.origen === 'programa' || (l.origen === 'app' && l.fila)).forEach(l => {
      if (l.origen === 'app') { l.fila = ''; l.actualizado = ahora; return; }   // la app manda en sus líneas: solo se desliga
      l.estado = 'retirada'; l.actualizado = ahora; resumen.retiradas++;
      ev.push([ahora, l.carga, l.po, 'retirada', '', '', 'Línea retirada del PROGRAMA: ' + (l.de || l.item) + ' · ' + l.q + ' cajas (estaba en la fila ' + l.fila + ')', 'sistema']);
    });
  });
  // Una PO con líneas en camiones distintos (TRUCK MX distinto) se separa en cargas, salvo que la app ya mande el camión
  const todas = tc.rows.concat(nuevasCargas);
  todas.slice().forEach(c => {
    if (String(c.app || '').split(',').indexOf('tm') >= 0) return;
    const L = tl.rows.filter(l => l.carga === c.id && l.estado !== 'retirada' && l.origen === 'programa');
    const grupos = {}; L.forEach(l => { const t = norm_(l.tm); if (t) (grupos[t] = grupos[t] || []).push(l); });
    const ks = Object.keys(grupos); if (ks.length < 2) return;
    ks.sort((a, b) => String(grupos[a][0].creado).localeCompare(String(grupos[b][0].creado)));
    ks.slice(1).forEach(t => {
      let destino = todas.find(x => x !== c && norm_(x.po) === norm_(c.po) && norm_(efectivoTm_(x, tl.rows)) === t);
      if (!destino) { destino = nuevaCargaObj_(c.po, ahora); destino.ruta = c.ruta; nuevasCargas.push(destino); todas.push(destino); }
      grupos[t].forEach(l => { l.carga = destino.id; l.actualizado = ahora; });
      ev.push([ahora, destino.id, c.po, 'division', '', '', 'La PO va en dos camiones: líneas con camión ' + grupos[t][0].tm + ' separadas de ' + c.id, 'sistema']);
      resumen.divisiones++;
    });
  });
  escribirTabla_(tl);
  agregarFilas_(tc, nuevasCargas);
  if (ev.length) agregarFilas_(te, ev.map(r => { const o = {}; ECOLS.forEach((k, i) => o[k] = r[i]); return o; }));
  return resumen;
}
function efectivoTm_(c, lineas) {
  if (String(c.app || '').split(',').indexOf('tm') >= 0) return c.tm || '';
  const l = lineas.find(x => x.carga === c.id && x.estado !== 'retirada' && x.tm); return l ? l.tm : '';
}

/* ---------- Escrituras desde la app (autor y permisos del servidor, control de versión por carga) ---------- */
const CAMPO_PERMISO = {tm: 'logistica', tu: 'logistica', ruta: 'logistica', recorder: 'logistica', responsable: 'logistica',
  pw: ['logistica', 'capturar'], ds: ['logistica', 'capturar'], ship: ['logistica', 'capturar'], pud: ['logistica', 'capturar'], pur: ['logistica', 'capturar'], dv: ['logistica', 'capturar'],
  citaFecha: 'citas', citaHora: 'citas', folio: 'citas',
  rateMxCot: 'rates', rateMxReal: 'rates', rateUsCot: 'rates', rateUsReal: 'rates', monedaMx: 'rates', monedaUs: 'rates'};
const NOMBRE_CAMPO = {tm: 'Carrier MX', tu: 'Carrier USA', pw: 'Bodega', ds: 'Destino', ship: 'Salida del empaque', pud: 'Recolección en INCO', pur: 'Recolección real',
  dv: 'Entrega', ruta: 'Ruta', recorder: 'Recorder', responsable: 'Responsable', citaFecha: 'Cita', citaHora: 'Hora de cita', folio: 'Folio de cita',
  rateMxCot: 'Rate MX cotizado', rateMxReal: 'Rate MX real', rateUsCot: 'Rate USA cotizado', rateUsReal: 'Rate USA real', monedaMx: 'Moneda flete MX', monedaUs: 'Moneda flete USA',
  item: 'Producto', de: 'Descripción', q: 'Cajas', compra: 'Compra', venta: 'Venta'};
const puede_ = (u, perm) => [].concat(perm).some(p => u.p && u.p[p]);
function choque_(obj, rev, que) {
  if (rev === undefined || rev === null || rev === '') return;
  if (String(obj.rev || '0') !== String(rev)) throw new Error('Otra persona (' + (obj.por || 'alguien') + ') cambió ' + que + ' a las ' + String(obj.actualizado || '').slice(11, 16) + '. Recarga, revisa y vuelve a guardar.');
}
const subirRev_ = (o, u) => { o.rev = String(+(o.rev || 0) + 1); o.actualizado = ahora_(); o.por = u.nombre; };

function guardarCarga(cargaId, cambios, rev) {
  const u = usuario_(); requiere_(u);
  cambios = cambios || {};
  const r = enCandado_(() => {
    const ss = db_(), tc = leer_(ss, 'cargas'), c = tc.rows.find(x => x.id === cargaId);
    if (!c) throw new Error('No encontré la carga ' + cargaId);
    choque_(c, rev, 'esta carga');
    const lineas = leer_(ss, 'lineas').rows.filter(l => l.carga === cargaId && l.estado !== 'retirada');
    const app = String(c.app || '').split(',').filter(Boolean), log = [], hechos = [];
    Object.keys(cambios).forEach(k => {
      if (k === 'nota' || k === 'liberar') return;
      if (!CAMPO_PERMISO[k]) throw new Error('Campo no editable: ' + k);
      if (!puede_(u, CAMPO_PERMISO[k])) throw new Error('Tu rol (' + u.rol + ') no puede cambiar ' + NOMBRE_CAMPO[k] + '.');
      const v = String(cambios[k] == null ? '' : cambios[k]).trim();
      if (k === 'ruta' && v && ['inco', 'directa'].indexOf(v) < 0) throw new Error('Ruta inválida');
      if (['ship', 'pud', 'pur', 'dv', 'citaFecha'].indexOf(k) >= 0 && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Fecha inválida en ' + NOMBRE_CAMPO[k]);
      if (/^rate/.test(k) && v && numP_(v) === null) throw new Error(NOMBRE_CAMPO[k] + ' debe ser un número');
      if (/^moneda/.test(k) && v && ['MXN', 'USD'].indexOf(v) < 0) throw new Error('Moneda inválida');
      const esProg = CAMPOS_CARGA_PROG.indexOf(k) >= 0, yaApp = app.indexOf(k) >= 0;
      const viejo = esProg && !yaApp ? valorProg_(lineas, k) : (c[k] || '');
      // Confirmar una fecha interpretada con el mismo valor también cuenta: la app pasa a mandar ese campo
      if (viejo === v && (yaApp || !esProg)) return;
      c[k] = v; if (esProg && !yaApp) app.push(k);
      log.push({fecha: ahora_(), carga: cargaId, linea: '', campo: k, viejo: esProg && !yaApp ? '(PROGRAMA) ' + viejo : viejo, nuevo: v, autor: u.nombre});
      hechos.push(NOMBRE_CAMPO[k] + ': ' + (v || '(vacío)'));
    });
    // «Que vuelva a mandar el PROGRAMA» en un campo
    [].concat(cambios.liberar || []).forEach(k => {
      const i = app.indexOf(k); if (i < 0) return;
      if (!puede_(u, CAMPO_PERMISO[k])) throw new Error('Tu rol no puede liberar ' + NOMBRE_CAMPO[k]);
      app.splice(i, 1); log.push({fecha: ahora_(), carga: cargaId, linea: '', campo: k, viejo: c[k] || '', nuevo: '(PROGRAMA)', autor: u.nombre});
      hechos.push(NOMBRE_CAMPO[k] + ': vuelve a mandar el PROGRAMA');
    });
    const ev = [];
    if (hechos.length) ev.push({fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'cambio', hito: '', cuando: '', texto: hechos.join(' · '), autor: u.nombre});
    if (cambios.nota && String(cambios.nota).trim()) {
      if (!puede_(u, ['logistica', 'capturar', 'citas'])) throw new Error('Tu rol no puede agregar notas');
      ev.push({fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'nota', hito: '', cuando: '', texto: String(cambios.nota).trim(), autor: u.nombre});
    }
    if (!log.length && !ev.length) return {ok: true, hechos: [], rev: c.rev};
    c.app = app.join(','); subirRev_(c, u);
    actualizarFila_(tc, c);
    if (log.length) agregarFilas_(leer_(ss, 'bitacora'), log);
    if (ev.length) agregarFilas_(leer_(ss, 'eventos'), ev);
    return {ok: true, hechos: hechos.concat(ev.filter(e => e.tipo === 'nota').map(() => 'Nota guardada')), rev: c.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
function valorProg_(lineas, k) {
  if (['ship', 'pud', 'pur', 'dv'].indexOf(k) >= 0) { const d = lineas.map(l => l[k]).filter(Boolean).sort(); return d[0] || ''; }
  const l = lineas.find(x => x[k]); return l ? l[k] : '';
}

// Hito con hora real. cuando = 'yyyy-MM-ddTHH:mm' (vacío = ahora). extra = {resultado, aceptadas, rechazadas, nota}
function registrarHito(cargaId, hito, cuando, extra, rev) {
  const u = usuario_(); requiere_(u, 'logistica');
  if (!HITOS[hito]) throw new Error('Hito desconocido: ' + hito);
  extra = extra || {};
  const r = enCandado_(() => {
    const ss = db_(), tc = leer_(ss, 'cargas'), c = tc.rows.find(x => x.id === cargaId);
    if (!c) throw new Error('No encontré la carga ' + cargaId);
    choque_(c, rev, 'esta carga');
    const t = cuando && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(cuando) ? cuando.slice(0, 16) : Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm");
    let texto = HITOS[hito].nombre;
    if (hito === 'entrega') {
      if (['entregada', 'rechazada', 'parcial'].indexOf(extra.resultado) < 0) throw new Error('Indica el resultado: entregada, rechazada o parcial');
      if ((extra.aceptadas && numP_(extra.aceptadas) === null) || (extra.rechazadas && numP_(extra.rechazadas) === null)) throw new Error('Las cajas deben ser números');
      c.resultado = extra.resultado; c.cajasAceptadas = String(extra.aceptadas || ''); c.cajasRechazadas = String(extra.rechazadas || '');
      texto = {entregada: 'Entregada', rechazada: 'Rechazada', parcial: 'Entrega parcial'}[extra.resultado] +
        (extra.aceptadas || extra.rechazadas ? ' · ' + (extra.aceptadas || '?') + ' aceptadas / ' + (extra.rechazadas || '?') + ' rechazadas' : '');
    }
    if (extra.nota) texto += ' · ' + extra.nota;
    subirRev_(c, u); actualizarFila_(tc, c);
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'hito', hito, cuando: t, texto, autor: u.nombre}]);
    return {ok: true, hechos: [texto], rev: c.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
function anularHito(cargaId, hito, rev) {
  const u = usuario_(); requiere_(u, 'logistica');
  if (!HITOS[hito]) throw new Error('Hito desconocido: ' + hito);
  const r = enCandado_(() => {
    const ss = db_(), tc = leer_(ss, 'cargas'), c = tc.rows.find(x => x.id === cargaId);
    if (!c) throw new Error('No encontré la carga'); choque_(c, rev, 'esta carga');
    if (hito === 'entrega') { c.resultado = ''; c.cajasAceptadas = ''; c.cajasRechazadas = ''; }
    subirRev_(c, u); actualizarFila_(tc, c);
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'anula', hito, cuando: '', texto: 'Se anuló: ' + HITOS[hito].nombre, autor: u.nombre}]);
    return {ok: true, hechos: ['Se anuló: ' + HITOS[hito].nombre], rev: c.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}

// Corrección por línea desde Programa: producto, cajas, compra, venta
function guardarLinea(lineaId, cambios, rev) {
  const u = usuario_(); requiere_(u, 'capturar');
  const r = enCandado_(() => {
    const ss = db_(), tl = leer_(ss, 'lineas'), l = tl.rows.find(x => x.id === lineaId);
    if (!l || l.estado === 'retirada') throw new Error('Esa línea ya no existe o fue retirada');
    choque_(l, rev, 'esta línea');
    const app = String(l.app || '').split(',').filter(Boolean), log = [], hechos = [];
    Object.keys(cambios || {}).forEach(k => {
      if (CAMPOS_LINEA_APP.indexOf(k) < 0) throw new Error('Campo no editable en la línea: ' + k);
      if ((k === 'compra' || k === 'venta') && !u.p.dinero) throw new Error('Tu rol no puede cambiar precios');
      const v = String(cambios[k] == null ? '' : cambios[k]).trim();
      if ((k === 'q' || k === 'compra' || k === 'venta') && v && numP_(v) === null) throw new Error(NOMBRE_CAMPO[k] + ' debe ser un número');
      if (l[k] === v) return;
      log.push({fecha: ahora_(), carga: l.carga, linea: l.id, campo: k, viejo: l[k], nuevo: v, autor: u.nombre});
      hechos.push(NOMBRE_CAMPO[k] + ' ' + (l.de || l.item) + ': ' + (l[k] || '(vacío)') + ' → ' + (v || '(vacío)'));
      l[k] = v; if (app.indexOf(k) < 0) app.push(k);
    });
    if (!log.length) return {ok: true, hechos: [], rev: l.rev};
    l.app = app.join(','); subirRev_(l, u);
    actualizarFila_(tl, l);
    agregarFilas_(leer_(ss, 'bitacora'), log);
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: l.carga, po: l.po, tipo: 'cambio', hito: '', cuando: '', texto: hechos.join(' · '), autor: u.nombre}]);
    return {ok: true, hechos, rev: l.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}

// Separar líneas de una carga en otra (PO en dos camiones)
function dividirCarga(cargaId, lineaIds, rev) {
  const u = usuario_(); requiere_(u); if (!puede_(u, ['logistica', 'capturar'])) throw new Error('Tu rol no puede dividir cargas');
  const r = enCandado_(() => {
    const ss = db_(), tc = leer_(ss, 'cargas'), tl = leer_(ss, 'lineas'), c = tc.rows.find(x => x.id === cargaId);
    if (!c) throw new Error('No encontré la carga'); choque_(c, rev, 'esta carga');
    const mias = tl.rows.filter(l => l.carga === cargaId && l.estado !== 'retirada');
    const mover = mias.filter(l => lineaIds.indexOf(l.id) >= 0);
    if (!mover.length || mover.length === mias.length) throw new Error('Elige algunas líneas (no todas) para pasarlas a otro camión');
    const n = nuevaCargaObj_(c.po, ahora_());
    Object.assign(n, {ruta: c.ruta, ds: c.ds, pw: c.pw, ship: c.ship, dv: c.dv, por: u.nombre,
      app: String(c.app || '').split(',').filter(k => ['ds', 'pw', 'ship', 'dv'].indexOf(k) >= 0).join(',')});
    mover.forEach(l => { l.carga = n.id; l.actualizado = ahora_(); actualizarFila_(tl, l); });
    subirRev_(c, u); actualizarFila_(tc, c);
    agregarFilas_(tc, [n]);
    const t = 'Se separaron ' + mover.length + ' línea(s) a otro camión';
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'division', hito: '', cuando: '', texto: t + ' (' + n.id + ')', autor: u.nombre},
      {fecha: ahora_(), carga: n.id, po: c.po, tipo: 'division', hito: '', cuando: '', texto: t + ' desde ' + cargaId, autor: u.nombre}]);
    return {ok: true, hechos: [t], nueva: n.id};
  });
  limpiarCache_();
  return JSON.stringify(r);
}

// accion 'misma': la línea en conflicto (del PROGRAMA) es la misma que otraId (de la app) → queda una sola.
// accion 'distintas': son productos distintos → se quita la marca de conflicto.
function resolverConflicto(lineaId, accion, otraId) {
  const u = usuario_(); requiere_(u, 'capturar');
  const r = enCandado_(() => {
    const ss = db_(), tl = leer_(ss, 'lineas'), l = tl.rows.find(x => x.id === lineaId);
    if (!l) throw new Error('No encontré la línea');
    const quitar = x => { x.conflicto = String(x.conflicto || '').split(/[:,]\s*/).filter(s => /^L-/.test(s) && s !== l.id && s !== otraId).join(', '); if (x.conflicto) x.conflicto = 'Posible duplicado de: ' + x.conflicto; };
    let texto;
    if (accion === 'misma') {
      const o = tl.rows.find(x => x.id === otraId); if (!o) throw new Error('No encontré la otra línea');
      o.fila = l.fila; o.vistoProg = l.vistoProg; quitar(o);
      const ed = String(o.app || '').split(',');
      DESDE_PROGRAMA.forEach(k => { if (ed.indexOf(k) < 0) o[k] = l[k]; });
      o.actualizado = ahora_(); actualizarFila_(tl, o);
      l.estado = 'retirada'; l.conflicto = 'Fusionada con ' + o.id; l.fila = ''; l.actualizado = ahora_(); actualizarFila_(tl, l);
      texto = 'Conflicto resuelto: la línea del PROGRAMA es la misma que la de la app (' + (o.de || o.item) + ')';
    } else {
      tl.rows.filter(x => String(x.conflicto || '').indexOf(l.id) >= 0).forEach(x => { quitar(x); x.actualizado = ahora_(); actualizarFila_(tl, x); });
      l.conflicto = ''; l.estado = 'activa'; l.actualizado = ahora_(); actualizarFila_(tl, l);
      texto = 'Conflicto resuelto: son líneas distintas (' + (l.de || l.item) + ')';
    }
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: l.carga, po: l.po, tipo: 'cambio', hito: '', cuando: '', texto, autor: u.nombre}]);
    return {ok: true, hechos: [texto]};
  });
  limpiarCache_();
  return JSON.stringify(r);
}

/* ---------- Orden nueva ---------- */
// o = {cu, po, ship, dv, ve, ds, pw, cpo, oc, pun, tm, tu, nota, lineas:[{item, de, q, compra, venta}]}
function nuevaOrden(o) {
  const u = usuario_(); requiere_(u, 'capturar');
  if (!o || !o.po || !o.cu || !o.ship || !(o.lineas || []).length) throw new Error('Faltan datos: cliente, PO, fecha de salida y al menos un producto.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.ship) || (o.dv && !/^\d{4}-\d{2}-\d{2}$/.test(o.dv))) throw new Error('Fecha inválida');
  o.lineas.forEach(x => { if (numP_(x.q) === null) throw new Error('Cajas inválidas en ' + (x.de || x.item)); });
  const r = enCandado_(() => {
    const ss = db_(), tl = leer_(ss, 'lineas'), tc = leer_(ss, 'cargas');
    if (tl.rows.some(l => norm_(l.po) === norm_(o.po) && l.estado !== 'retirada' && l.cancel !== '1')) throw new Error('El PO ' + o.po + ' ya existe. Ábrelo desde la lista para cambiarlo.');
    const ahora = ahora_(), c = nuevaCargaObj_(o.po, ahora), app = [];
    c.por = u.nombre;
    ['tm', 'tu', 'ds', 'pw', 'ship', 'dv'].forEach(k => { if (o[k]) { c[k] = String(o[k]).trim(); app.push(k); } });
    c.app = app.join(',');
    const L = o.lineas.map(x => {
      const l = {}; LCOLS.forEach(k => l[k] = '');
      return Object.assign(l, {id: nuevoId_('L'), carga: c.id, po: o.po, cu: String(o.cu).toUpperCase().trim(), ve: o.ve || '', ds: o.ds || '', pw: o.pw || '', cpo: o.cpo || '',
        oc: o.oc || '', pun: o.pun || '', tm: o.tm || '', tu: o.tu || '', ship: o.ship, dv: o.dv || '', ow: u.nombre,
        item: String(x.item || ''), de: String(x.de || ''), q: String(x.q || ''), compra: u.p.dinero ? String(x.compra || '') : '', venta: u.p.dinero ? String(x.venta || '') : '',
        origen: 'app', estado: 'activa', app: CAMPOS_LINEA_APP.join(','), rev: '0', creado: ahora, actualizado: ahora});
    });
    agregarFilas_(tc, [c]); agregarFilas_(tl, L);
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora, carga: c.id, po: o.po, tipo: 'alta', hito: '', cuando: '', texto: 'Orden capturada · ' + L.length + ' producto(s)' + (o.nota ? ' · ' + o.nota : ''), autor: u.nombre}]);
    return {ok: true, carga: c.id};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
// Para duplicar una PO anterior (con sus líneas y precios)
function lineasDePO(po) {
  const u = usuario_(); requiere_(u, 'capturar');
  const L = leer_(db_(), 'lineas').rows.filter(l => norm_(l.po) === norm_(po) && l.estado !== 'retirada' && l.cancel !== '1');
  if (!L.length) throw new Error('No encontré el PO ' + po);
  return JSON.stringify({cu: L[0].cu, ve: L[0].ve, ds: L[0].ds, pw: L[0].pw, tm: L[0].tm, tu: L[0].tu,
    lineas: L.map(l => ({item: l.item, de: l.de, q: l.q, compra: u.p.dinero ? l.compra : '', venta: u.p.dinero ? l.venta : ''}))});
}

/* ---------- Catálogos, detalle y configuración ---------- */
function catalogos() {
  const u = usuario_(); requiere_(u);
  const L = leer_(db_(), 'lineas').rows.filter(l => l.estado !== 'retirada'), uniq = k => [...new Set(L.map(r => limpio_(r[k])).filter(Boolean))].sort();
  let items = [];
  try { items = SpreadsheetApp.openById(PROGRAMA_ID).getSheetByName('Items').getDataRange().getDisplayValues().filter(r => r[0] && r[1]).map(r => ({item: limpio_(r[0]), de: limpio_(r[1])})); } catch (e) {}
  const precios = {};
  if (u.p.dinero) L.slice().sort((a, b) => String(a.ship).localeCompare(String(b.ship))).forEach(r => {
    if (!r.item) return;
    const k = norm_(r.cu) + '|' + norm_(r.item), x = precios[k] = precios[k] || {};
    if (numP_(r.compra) !== null) x.compra = String(numP_(r.compra)); if (numP_(r.venta) !== null) x.venta = String(numP_(r.venta)); if (r.ve) x.ve = r.ve; if (r.de) x.de = r.de;
  });
  const pos = [], vistos = {};
  L.slice().sort((a, b) => String(b.ship).localeCompare(String(a.ship))).forEach(l => { const k = norm_(l.po); if (k && !vistos[k] && pos.length < 300) { vistos[k] = 1; pos.push(l.po + ' · ' + l.cu); } });
  return JSON.stringify({clientes: uniq('cu'), productores: uniq('ve'), carriers: [...new Set(uniq('tm').concat(uniq('tu')))].sort(),
    destinos: uniq('ds'), bodegas: uniq('pw'), items, precios, pos, tipoCambio: tipoCambio_() ? String(tipoCambio_()) : ''});
}
function detalleExtra(cargaId) {
  const u = usuario_(); requiere_(u);
  const ss = db_();
  const eventos = leer_(ss, 'eventos').rows.filter(e => e.carga === cargaId).reverse().slice(0, 80).map(e => ({fecha: e.fecha, tipo: e.tipo, hito: e.hito, cuando: e.cuando, texto: e.texto, autor: e.autor}));
  const bit = leer_(ss, 'bitacora').rows.filter(b => b.carga === cargaId).reverse().slice(0, 80)
    .filter(b => u.p.dinero || ['compra', 'venta'].indexOf(b.campo) < 0).filter(b => u.p.rates || u.p.dinero || !/^rate|^moneda/.test(b.campo))
    .map(b => ({fecha: b.fecha, campo: NOMBRE_CAMPO[b.campo] || b.campo, viejo: b.viejo, nuevo: b.nuevo, autor: b.autor}));
  return JSON.stringify({eventos, bitacora: bit});
}
/* Tipo de cambio del día: GOOGLEFINANCE("CURRENCY:USDMXN") en la pestaña «config» de la base.
   Si un admin fija TIPO_CAMBIO a mano (guardarConfig), manda ese. */
function tipoCambio_() {
  const fijo = numP_(prop_('TIPO_CAMBIO')); if (fijo) return fijo;
  try {
    const ss = db_(true); let sh = ss.getSheetByName('config');
    if (!sh) { sh = ss.insertSheet('config'); sh.getRange(1, 1, 1, 2).setValues([['Tipo de cambio USD→MXN (del día)', '']]); sh.getRange('B1').setFormula('=GOOGLEFINANCE("CURRENCY:USDMXN")'); SpreadsheetApp.flush(); }
    const v = numP_(String(sh.getRange('B1').getValue()));
    return v && v > 5 && v < 60 ? Math.round(v * 10000) / 10000 : null;
  } catch (e) { return null; }
}
function guardarConfig(cfg) {
  const u = usuario_(); requiere_(u, 'admin');
  if (cfg && cfg.reglasTemp) {
    const R = cfg.reglasTemp; Object.keys(R).forEach(k => { const x = R[k]; if (!(+x.min < +x.max)) throw new Error('Regla ' + k + ': el mínimo debe ser menor que el máximo'); });
    setProp_('REGLAS_TEMP', JSON.stringify(R));
  }
  if (cfg && 'correoTemp' in cfg) setProp_('TEMP_CORREO', String(cfg.correoTemp || ''));
  if (cfg && 'tipoCambio' in cfg) { const n = numP_(cfg.tipoCambio); if (cfg.tipoCambio && (n === null || n <= 0)) throw new Error('Tipo de cambio inválido'); setProp_('TIPO_CAMBIO', cfg.tipoCambio ? String(n) : ''); }
  limpiarCache_();
  return JSON.stringify({ok: true});
}

/* ---------- Migración v1 → v2 (correr a mano desde el editor; requiere autorización) ----------
   1) Copia de respaldo de la base completa.  2) Renombra lineas/cargas/eventos/bitacora a *_v1.
   3) Crea las hojas v2 con IDs persistentes, conservando ediciones (como campos que manda la app o hitos), bitácora y eventos.
   Reversión: revertirAV1() + implementar la versión anterior del código (ver LEEME). */
function migrarV2() {
  const u = usuario_(); if (!u.p || !u.p.admin) throw new Error('Solo un administrador puede migrar');
  if (prop_('SCHEMA') === SCHEMA) return 'La base ya está en v2.';
  return enCandado_(() => {
    const ss = db_(true), fecha = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
    const copia = ss.copy('TMS Babia · operación · respaldo v1 ' + fecha);
    setProp_('DB_BACKUP_V1', copia.getId());
    const v1 = n => { const sh = ss.getSheetByName(n); if (!sh) return {rows: []}; const t = leer_(ss, n); sh.setName(n + '_v1'); return t; };
    const L1 = v1('lineas'), C1 = v1('cargas'), E1 = v1('eventos'), B1 = v1('bitacora');
    crearHojas_(ss, false);
    const tl = leer_(ss, 'lineas'), tc = leer_(ss, 'cargas'), te = leer_(ss, 'eventos'), tb = leer_(ss, 'bitacora');
    const cargaDePO = {}, idNuevo = {}, cargas = [], lineas = [], eventos = [], extras = {};
    C1.rows.forEach(x => extras[norm_(x.po)] = x);
    const STATUS = {vs: {SHIPPED: 'salio_empaque'}, whr: {RECEIVED: 'recibido_inco'}, whs: {SHIPPED: 'salio_inco'}, dl: {DELIVERED: 'entrega', REJECTED: 'entrega'}};
    L1.rows.forEach(o => {
      const k = norm_(o.po) || 'SINPO@' + o.fila;
      if (!cargaDePO[k]) {
        const c = nuevaCargaObj_(o.po, fecha), x = extras[norm_(o.po)] || {};
        Object.assign(c, {citaFecha: x.citaFecha || '', citaHora: x.citaHora || '', folio: x.folio || '',
          rateMxCot: x.rateMx || '', rateUsCot: x.rateUs || '', monedaMx: x.rateMx ? (x.moneda || 'USD') : '', monedaUs: x.rateUs ? (x.moneda || 'USD') : '',
          recorder: x.recorder || '', creado: o.creado || fecha});
        cargaDePO[k] = c; cargas.push(c);
      }
      const c = cargaDePO[k], l = {}; LCOLS.forEach(x => l[x] = '');
      LCOLS.forEach(x => { if (x in o && ['id', 'app', 'carga', 'estado', 'rev'].indexOf(x) < 0) l[x] = o[x]; });
      Object.assign(l, {id: nuevoId_('L'), idAnterior: o.id, carga: c.id, estado: 'activa', rev: '0'});
      idNuevo[o.id] = l.id;
      const ed = String(o.app || '').split(',').filter(Boolean);
      l.app = ed.filter(x => CAMPOS_LINEA_APP.indexOf(x) >= 0).join(',');
      const capp = String(c.app || '').split(',').filter(Boolean);
      ed.filter(x => CAMPOS_CARGA_PROG.indexOf(x) >= 0).forEach(x => { c[x] = o[x]; if (capp.indexOf(x) < 0) capp.push(x); });
      c.app = capp.join(',');
      ed.filter(x => STATUS[x] && STATUS[x][String(o[x]).toUpperCase()]).forEach(x => {
        const hito = STATUS[x][String(o[x]).toUpperCase()];
        if (eventos.some(e => e.carga === c.id && e.hito === hito)) return;
        if (x === 'dl') c.resultado = String(o[x]).toUpperCase() === 'REJECTED' ? 'rechazada' : 'entregada';
        eventos.push({fecha: o.actualizado || fecha, carga: c.id, po: o.po, tipo: 'hito', hito, cuando: String(o.actualizado || fecha).replace(' ', 'T').slice(0, 16), texto: HITOS[hito].nombre + ' (migrado de v1)', autor: 'migración'});
      });
      lineas.push(l);
    });
    E1.rows.forEach(e => { const c = cargaDePO[norm_(e.po)]; eventos.push({fecha: e.fecha, carga: c ? c.id : '', po: e.po, tipo: e.tipo, hito: '', cuando: '', texto: e.texto, autor: e.autor}); });
    const bit = B1.rows.map(b => { const c = cargaDePO[norm_(b.po)]; return {fecha: b.fecha, carga: c ? c.id : '', linea: idNuevo[b.linea] || b.linea, campo: b.campo, viejo: b.viejo, nuevo: b.nuevo, autor: b.autor}; });
    agregarFilas_(tc, cargas); agregarFilas_(tl, lineas); agregarFilas_(te, eventos); agregarFilas_(tb, bit);
    setProp_('SCHEMA', SCHEMA); setProp_('MIGRADA_EN', fecha); setProp_('SYNC_TS', '0');
    limpiarCache_();
    return 'Migración lista: ' + lineas.length + ' líneas, ' + cargas.length + ' cargas, ' + eventos.length + ' eventos. Respaldo: ' + copia.getUrl();
  });
}
function revertirAV1() {
  const u = usuario_(); if (!u.p || !u.p.admin) throw new Error('Solo un administrador puede revertir');
  const b = prop_('DB_BACKUP_V1'); if (!b) throw new Error('No hay respaldo v1 registrado');
  setProp_('DB_ID', b); setProp_('SCHEMA', '1'); limpiarCache_();
  return 'DB_ID apunta al respaldo v1. Ahora implementa la versión anterior del código (Implementar → Administrar implementaciones → versión 3).';
}

/* =====================================================================
   VIAJES: control de embarques por camión y tramo.
   Número de viaje V-00001 (consecutivo), carrier, operador, unidad, rate cotizado/real, extras,
   y la FACTURA DEL CARRIER ligada al viaje. Flujo:
   pendiente_factura → recibida (Logística) → validada (Administración) → autorizada (Michel/Dirección) → pagada (Administración)
   Si la factura no cuadra con rate + extras, validar exige motivo; también se puede poner en disputa.
   ===================================================================== */
const VCOLS = ['id', 'cargas', 'pos', 'tramo', 'carrier', 'operador', 'unidad', 'fecha', 'rateCot', 'rateReal', 'moneda', 'extras',
  'facturaNum', 'facturaMonto', 'facturaMoneda', 'facturaFecha', 'facturaUrl', 'estatus', 'diferencia', 'motivo',
  'capturoFactura', 'validadoPor', 'autorizadoPor', 'pagadoPor', 'fechaPago', 'refPago', 'notas', 'rev', 'creado', 'actualizado', 'por'];
const TRAMOS = {mx: 'MX (empaque → INCO)', usa: 'USA (INCO → CD)', directo: 'Directo (empaque → CD)'};
const ESTATUS_VIAJE = {pendiente_factura: 'Pendiente de factura', recibida: 'Factura recibida', validada: 'Validada', autorizada: 'Autorizada para pago',
  pagada: 'Pagada', disputa: 'En disputa', cancelado: 'Cancelado'};

function hojaViajes_(ss) {
  if (!ss.getSheetByName('viajes')) {
    const sh = ss.insertSheet('viajes');
    sh.getRange(1, 1, 1, VCOLS.length).setValues([VCOLS]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:BZ').setNumberFormat('@');
  }
  return leer_(ss, 'viajes');
}
function siguienteViaje_() {
  const n = +(prop_('VIAJE_SEQ') || 0) + 1; setProp_('VIAJE_SEQ', n);
  return 'V-' + String(n).padStart(5, '0');
}
const montoOk_ = (v, nombre) => { if (v !== '' && v != null && numP_(v) === null) throw new Error(nombre + ' debe ser un número'); return v === '' || v == null ? '' : String(numP_(v)); };
function evViaje_(ss, v, texto, autor) { agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: v.id, po: v.pos, tipo: 'viaje', hito: '', cuando: '', texto, autor}]); }

// Crear un viaje para una o varias cargas (consolidado). d = {tramo, carrier, operador, unidad, fecha, rateCot, rateReal, moneda}
function crearViaje(cargaIds, d) {
  const u = usuario_(); requiere_(u, 'viajes');
  d = d || {}; cargaIds = [].concat(cargaIds || []);
  if (!cargaIds.length) throw new Error('Elige al menos una carga');
  if (!TRAMOS[d.tramo]) throw new Error('Elige el tramo del viaje');
  if (!String(d.carrier || '').trim()) throw new Error('Falta el carrier');
  if (d.moneda && ['MXN', 'USD'].indexOf(d.moneda) < 0) throw new Error('Moneda inválida');
  const r = enCandado_(() => {
    const ss = db_(), tv = hojaViajes_(ss), tc = leer_(ss, 'cargas');
    const cs = cargaIds.map(id => { const c = tc.rows.find(x => x.id === id); if (!c) throw new Error('No encontré la carga ' + id); return c; });
    const ya = tv.rows.find(v => v.estatus !== 'cancelado' && v.tramo === d.tramo && String(v.cargas).split(',').some(id => cargaIds.indexOf(id) >= 0));
    if (ya) throw new Error('La carga ya tiene el viaje ' + ya.id + ' en ese tramo. Ábrelo o cancélalo primero.');
    const v = {}; VCOLS.forEach(k => v[k] = '');
    Object.assign(v, {id: siguienteViaje_(), cargas: cargaIds.join(','), pos: [...new Set(cs.map(c => c.po))].join(', '), tramo: d.tramo,
      carrier: String(d.carrier).trim(), operador: String(d.operador || '').trim(), unidad: String(d.unidad || '').trim(),
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') ? d.fecha : Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
      rateCot: montoOk_(d.rateCot, 'Rate cotizado'), rateReal: montoOk_(d.rateReal, 'Rate real'), moneda: d.moneda || '', extras: '[]',
      estatus: 'pendiente_factura', rev: '0', creado: ahora_(), actualizado: ahora_(), por: u.nombre});
    agregarFilas_(tv, [v]);
    evViaje_(ss, v, 'Viaje creado · ' + TRAMOS[v.tramo] + ' · ' + v.carrier + ' · ' + v.pos, u.nombre);
    agregarFilas_(leer_(ss, 'eventos'), cs.map(c => ({fecha: ahora_(), carga: c.id, po: c.po, tipo: 'viaje', hito: '', cuando: '', texto: 'Asignada al viaje ' + v.id + ' · ' + v.carrier + ' · tramo ' + TRAMOS[v.tramo], autor: u.nombre})));
    return {ok: true, hechos: ['Viaje ' + v.id + ' creado'], id: v.id};
  });
  limpiarCache_();
  return JSON.stringify(r);
}

// Cambios del viaje: datos del viaje (Logística), cargas que lleva, extras
function guardarViaje(id, cambios, rev) {
  const u = usuario_(); requiere_(u, 'viajes');
  const r = enCandado_(() => {
    const ss = db_(), tv = hojaViajes_(ss), v = tv.rows.find(x => x.id === id);
    if (!v) throw new Error('No encontré el viaje ' + id);
    choque_(v, rev, 'este viaje');
    if (['autorizada', 'pagada', 'cancelado'].indexOf(v.estatus) >= 0) throw new Error('El viaje está en «' + ESTATUS_VIAJE[v.estatus] + '»: ya no se puede cambiar.');
    const hechos = [], log = [];
    const set = (k, val, nombre) => { val = String(val == null ? '' : val).trim(); if (v[k] === val) return; log.push({fecha: ahora_(), carga: v.id, linea: '', campo: k, viejo: v[k], nuevo: val, autor: u.nombre}); hechos.push(nombre + ': ' + (val || '(vacío)')); v[k] = val; };
    const N = {carrier: 'Carrier', operador: 'Operador', unidad: 'Unidad', fecha: 'Fecha', rateCot: 'Rate cotizado', rateReal: 'Rate real', moneda: 'Moneda', notas: 'Notas'};
    Object.keys(cambios || {}).forEach(k => {
      if (k === 'extras' || k === 'cargas') return;
      if (!N[k]) throw new Error('Campo no editable en el viaje: ' + k);
      let val = cambios[k];
      if (k === 'rateCot' || k === 'rateReal') val = montoOk_(val, N[k]);
      if (k === 'moneda' && val && ['MXN', 'USD'].indexOf(val) < 0) throw new Error('Moneda inválida');
      if (k === 'fecha' && val && !/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new Error('Fecha inválida');
      if (k === 'carrier' && !String(val).trim()) throw new Error('El carrier no puede quedar vacío');
      set(k, val, N[k]);
    });
    if (cambios && cambios.extras) {
      const ex = [].concat(cambios.extras).filter(x => x && (x.concepto || x.monto)).map(x => {
        if (!String(x.concepto || '').trim()) throw new Error('Cada extra necesita concepto (detention, maniobras, cruce…)');
        return {concepto: String(x.concepto).trim(), monto: montoOk_(x.monto, 'Monto del extra') || '0'};
      });
      set('extras', JSON.stringify(ex), 'Extras');
    }
    if (cambios && cambios.cargas) {
      const ids = [].concat(cambios.cargas).filter(Boolean); if (!ids.length) throw new Error('El viaje debe llevar al menos una carga');
      const tc = leer_(ss, 'cargas'), cs = ids.map(x => { const c = tc.rows.find(y => y.id === x); if (!c) throw new Error('No encontré la carga ' + x); return c; });
      set('cargas', ids.join(','), 'Cargas'); v.pos = [...new Set(cs.map(c => c.po))].join(', ');
    }
    if (!log.length) return {ok: true, hechos: [], rev: v.rev};
    if (v.estatus === 'validada') { v.estatus = 'recibida'; v.validadoPor = ''; hechos.push('vuelve a validación'); }
    recalcularDif_(v);
    subirRev_(v, u); actualizarFila_(tv, v);
    agregarFilas_(leer_(ss, 'bitacora'), log);
    evViaje_(ss, v, hechos.join(' · '), u.nombre);
    return {ok: true, hechos, rev: v.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
function costoEsperado_(v) {
  const base = numP_(v.rateReal) !== null ? numP_(v.rateReal) : numP_(v.rateCot);
  if (base === null) return null;
  let ex = []; try { ex = JSON.parse(v.extras || '[]'); } catch (e) {}
  return base + ex.reduce((s, x) => s + (numP_(x.monto) || 0), 0);
}
function recalcularDif_(v) {
  const esp = costoEsperado_(v), f = numP_(v.facturaMonto);
  v.diferencia = esp === null || f === null || (v.facturaMoneda && v.moneda && v.facturaMoneda !== v.moneda) ? '' : String(Math.round((f - esp) * 100) / 100);
}

// Acciones del flujo de la factura. d según la acción:
//  factura:    {num, monto, moneda, fecha, url}         (Logística)       → recibida
//  validar:    {motivo} (obligatorio si hay diferencia)   (Administración)  → validada
//  disputa:    {motivo}                                   (Administración)  → disputa
//  autorizar:  {}                                         (Dirección)       → autorizada
//  pagar:      {fecha, referencia}                        (Administración)  → pagada
//  cancelar:   {motivo}                                   (Logística, sin factura)
function accionViaje(id, accion, d, rev) {
  const u = usuario_(); requiere_(u);
  d = d || {};
  const PERM = {factura: 'viajes', validar: 'pagos', disputa: 'pagos', autorizar: 'autorizar', pagar: 'pagos', cancelar: 'viajes'};
  if (!PERM[accion]) throw new Error('Acción desconocida');
  requiere_(u, PERM[accion]);
  const r = enCandado_(() => {
    const ss = db_(), tv = hojaViajes_(ss), v = tv.rows.find(x => x.id === id);
    if (!v) throw new Error('No encontré el viaje ' + id);
    choque_(v, rev, 'este viaje');
    const de = (...ok) => { if (ok.indexOf(v.estatus) < 0) throw new Error('No se puede «' + accion + '» un viaje en estatus «' + ESTATUS_VIAJE[v.estatus] + '».'); };
    let texto;
    if (accion === 'factura') {
      de('pendiente_factura', 'recibida', 'disputa');
      if (!String(d.num || '').trim()) throw new Error('Falta el número de factura');
      if (numP_(d.monto) === null) throw new Error('Falta el monto de la factura');
      if (!d.moneda || ['MXN', 'USD'].indexOf(d.moneda) < 0) throw new Error('Indica la moneda de la factura');
      const otra = tv.rows.find(x => x.id !== v.id && x.estatus !== 'cancelado' && norm_(x.facturaNum) === norm_(d.num) && norm_(x.carrier) === norm_(v.carrier));
      if (otra) throw new Error('La factura ' + d.num + ' de ' + v.carrier + ' ya está ligada al viaje ' + otra.id + '.');
      Object.assign(v, {facturaNum: String(d.num).trim(), facturaMonto: String(numP_(d.monto)), facturaMoneda: d.moneda,
        facturaFecha: /^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') ? d.fecha : '', facturaUrl: String(d.url || '').trim(), estatus: 'recibida', capturoFactura: u.nombre, motivo: ''});
      recalcularDif_(v);
      texto = 'Factura ' + v.facturaNum + ' por ' + v.facturaMonto + ' ' + v.facturaMoneda + (v.diferencia && +v.diferencia !== 0 ? ' · diferencia ' + v.diferencia : '');
    } else if (accion === 'validar') {
      de('recibida', 'disputa');
      recalcularDif_(v);
      if (v.facturaMoneda && v.moneda && v.facturaMoneda !== v.moneda && !String(d.motivo || '').trim()) throw new Error('La factura viene en ' + v.facturaMoneda + ' y el rate en ' + v.moneda + ': escribe el motivo para validarla.');
      if (v.diferencia === '' && costoEsperado_(v) === null && !String(d.motivo || '').trim()) throw new Error('El viaje no tiene rate: escribe el motivo para validar la factura sin comparar.');
      if (v.diferencia && Math.abs(+v.diferencia) >= 0.01 && !String(d.motivo || '').trim()) throw new Error('La factura no cuadra con rate + extras (diferencia ' + v.diferencia + '): escribe el motivo para validarla o ponla en disputa.');
      v.estatus = 'validada'; v.validadoPor = u.nombre; v.motivo = String(d.motivo || '').trim();
      texto = 'Factura validada' + (v.motivo ? ' · ' + v.motivo : '');
    } else if (accion === 'disputa') {
      de('recibida', 'validada');
      if (!String(d.motivo || '').trim()) throw new Error('Escribe por qué está en disputa');
      v.estatus = 'disputa'; v.motivo = String(d.motivo).trim(); texto = 'En disputa · ' + v.motivo;
    } else if (accion === 'autorizar') {
      de('validada'); v.estatus = 'autorizada'; v.autorizadoPor = u.nombre; texto = 'Pago autorizado';
    } else if (accion === 'pagar') {
      de('autorizada');
      v.estatus = 'pagada'; v.pagadoPor = u.nombre; v.fechaPago = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') ? d.fecha : Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
      v.refPago = String(d.referencia || '').trim(); texto = 'Pagado ' + v.fechaPago + (v.refPago ? ' · ref. ' + v.refPago : '');
    } else if (accion === 'cancelar') {
      de('pendiente_factura');
      if (!String(d.motivo || '').trim()) throw new Error('Escribe por qué se cancela el viaje');
      v.estatus = 'cancelado'; v.motivo = String(d.motivo).trim(); texto = 'Viaje cancelado · ' + v.motivo;
    }
    subirRev_(v, u); actualizarFila_(tv, v);
    evViaje_(ss, v, texto, u.nombre);
    return {ok: true, hechos: [texto], rev: v.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
