/* =====================================================================
   TMS Babia · Facturas de transportistas y pruebas de entrega
   - Los transportistas mandan su factura (CFDI XML y/o PDF) a logistics@.
   - leerFacturas() (cada hora) las lee, guarda los archivos en la carpeta de Drive
     «TMS Babia · Facturas y POD» y las liga solas a su viaje cuando hay certeza:
       a) el correo, el XML o el nombre del archivo traen el número de viaje (V-00012) o el PO, o
       b) el transportista coincide con el del viaje y el monto cuadra (±2 %) con rate + extras.
     Si no hay certeza, la factura queda en la bandeja «Facturas sin ligar» para que Logística la ligue.
   - La prueba de entrega (POD) y otros documentos se suben desde la carga (subirDocumento).
   Pestaña nueva en la base: «facturas».
   ===================================================================== */

const FCOLS = ['id', 'msgId', 'recibido', 'remitente', 'asunto', 'emisor', 'rfc', 'serieFolio', 'uuid', 'total', 'moneda', 'fecha',
  'refs', 'archivos', 'estado', 'viaje', 'sugerencias', 'nota', 'actualizado', 'por'];
// estado: sin_ligar | ligada | descartada | duplicada
const CORREO_FACT_DEF = 'to:logistics@babia.com.mx has:attachment (filename:xml OR filename:pdf) newer_than:30d -from:noreply@ubq.network';
const CARPETA_DOCS = 'TMS Babia · Facturas y POD';

function hojaFacturas_(ss) {
  if (!ss.getSheetByName('facturas')) {
    const sh = ss.insertSheet('facturas');
    sh.getRange(1, 1, 1, FCOLS.length).setValues([FCOLS]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:BZ').setNumberFormat('@');
  }
  return leer_(ss, 'facturas');
}

/* ---------- CFDI (factura electrónica mexicana) ---------- */
function parsearCFDI_(xml) {
  const s = String(xml || '');
  if (!/<(?:cfdi:)?Comprobante\b/i.test(s)) return null;
  const nodo = n => (s.match(new RegExp('<(?:\\w+:)?' + n + '\\b([^>]*)>', 'i')) || [])[1] || '';
  const at = (txt, a) => { const m = txt.match(new RegExp('\\b' + a + '="([^"]*)"', 'i')); return m ? m[1].trim() : ''; };
  const c = nodo('Comprobante'), e = nodo('Emisor'), t = nodo('TimbreFiscalDigital');
  const conceptos = []; const re = /<(?:\w+:)?Concepto\b([^>]*)>/gi; let m;
  while ((m = re.exec(s))) conceptos.push(at(m[1], 'Descripcion'));
  return {
    tipo: at(c, 'TipoDeComprobante'), serie: at(c, 'Serie'), folio: at(c, 'Folio'), total: numP_(at(c, 'Total')),
    moneda: (at(c, 'Moneda') || 'MXN').toUpperCase(), fecha: at(c, 'Fecha').slice(0, 10),
    emisor: at(e, 'Nombre'), rfc: at(e, 'Rfc').toUpperCase(), uuid: at(t, 'UUID').toUpperCase(), conceptos: conceptos.join(' · ')
  };
}
// Referencias que el transportista suele poner: número de viaje del TMS y PO
function refsDe_(texto) {
  const t = String(texto || '').toUpperCase(), out = new Set();
  (t.match(/\bV-?\d{5}\b/g) || []).forEach(x => out.add('V-' + x.replace(/\D/g, '')));
  (t.match(/\b(?:PO|P\.O\.|ORDEN|ORDER)\s*[#:]?\s*([A-Z0-9-]{5,})/g) || []).forEach(x => out.add(x.replace(/^(?:PO|P\.O\.|ORDEN|ORDER)\s*[#:]?\s*/, '')));
  (t.match(/\b\d{7,10}\b/g) || []).forEach(x => out.add(x));   // POs de Walmart / BJ's son números de 7 a 10 dígitos
  return [...out];
}
const simil_ = (a, b) => {
  const tk = x => norm_(x).replace(/\b(SA|DE|CV|S DE RL|SAPI|RL|INC|LLC|TRANSPORTES|TRANSPORTE|LOGISTICS|LOGISTICA|FREIGHT|TRUCKING)\b/g, ' ').split(/[^A-Z0-9]+/).filter(w => w.length > 2);
  const A = tk(a), B = tk(b); if (!A.length || !B.length) return 0;
  return A.filter(w => B.indexOf(w) >= 0).length / Math.min(A.length, B.length);
};

/* ---------- ¿A qué viaje va? ---------- */
function candidatosViaje_(f, viajes) {
  const refs = String(f.refs || '').split(',').filter(Boolean);
  return viajes.filter(v => ['pendiente_factura', 'recibida', 'disputa'].indexOf(v.estatus) >= 0 && !(v.estatus !== 'pendiente_factura' && v.facturaNum))
    .map(v => {
      const pos = String(v.pos || '').split(',').map(norm_).filter(Boolean);
      const porRef = refs.some(r => norm_(r) === norm_(v.id) || pos.indexOf(norm_(r)) >= 0);
      const car = Math.max(simil_(f.emisor, v.carrier), simil_(f.remitente, v.carrier));
      const esp = costoEsperado_(v), tot = numP_(f.total);
      const monto = esp !== null && tot !== null && (!v.moneda || !f.moneda || v.moneda === f.moneda) && Math.abs(tot - esp) <= Math.max(1, esp * 0.02);
      const puntos = (porRef ? 10 : 0) + (car >= 0.5 ? 4 : 0) + (monto ? 3 : 0);
      return {v, porRef, car, monto, puntos};
    }).filter(x => x.puntos >= 3).sort((a, b) => b.puntos - a.puntos);
}
function decidirViaje_(f, viajes) {
  const C = candidatosViaje_(f, viajes);
  const seguro = C.filter(x => x.porRef || (x.car >= 0.5 && x.monto));
  if (seguro.length && (seguro.length === 1 || seguro[0].puntos > seguro[1].puntos)) return {viaje: seguro[0].v, sugerencias: []};
  return {viaje: null, sugerencias: C.slice(0, 3).map(x => x.v.id + ' (' + [x.porRef && 'trae la referencia', x.car >= 0.5 && 'mismo transportista', x.monto && 'el monto cuadra'].filter(Boolean).join(', ') + ')')};
}

/* ---------- Drive ---------- */
function carpetaDocs_() {
  const id = prop_('CARPETA_DOCS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const it = DriveApp.getFoldersByName(CARPETA_DOCS);
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_DOCS);
  setProp_('CARPETA_DOCS', f.getId());
  return f;
}
function guardarArchivo_(blob, nombre) {
  const file = carpetaDocs_().createFile(blob).setName(nombre);
  try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}   // lo abre cualquiera de @babia.com.mx con la liga
  return file.getUrl();
}

/* ---------- Robot: leer correos (disparador cada hora) ---------- */
function leerFacturas() {
  const res = {nuevas: 0, ligadas: 0, sinLigar: 0, errores: []};
  enCandado_(() => {
    const ss = db_(), tf = hojaFacturas_(ss), tv = hojaViajes_(ss);
    const ya = new Set(tf.rows.map(x => x.msgId)), uuids = new Set(tf.rows.filter(x => x.uuid && x.estado !== 'descartada').map(x => x.uuid));
    const hilos = GmailApp.search(prop_('FACT_CORREO') || CORREO_FACT_DEF, 0, 50);
    const nuevas = [];
    hilos.forEach(h => h.getMessages().forEach(m => {
      const id = m.getId(); if (ya.has(id)) return; ya.add(id);
      try {
        const adj = m.getAttachments().filter(a => /\.(xml|pdf)$/i.test(a.getName()));
        if (!adj.length) return;
        const xml = adj.find(a => /\.xml$/i.test(a.getName()));
        const c = xml ? parsearCFDI_(xml.getDataAsString('UTF-8')) : null;
        if (c && c.tipo && c.tipo !== 'I') return;             // solo facturas de ingreso (no pagos ni notas de crédito)
        const f = {id: nuevoId_('F'), msgId: id, recibido: fhTxt_(m.getDate()), remitente: m.getFrom(), asunto: m.getSubject().slice(0, 200),
          emisor: c ? c.emisor : '', rfc: c ? c.rfc : '', serieFolio: c ? [c.serie, c.folio].filter(Boolean).join('-') : '', uuid: c ? c.uuid : '',
          total: c && c.total !== null ? String(c.total) : '', moneda: c ? c.moneda : '', fecha: c ? c.fecha : '',
          refs: refsDe_([m.getSubject(), m.getPlainBody().slice(0, 4000), c ? c.conceptos : '', adj.map(a => a.getName()).join(' ')].join(' ')).join(','),
          estado: 'sin_ligar', actualizado: ahora_(), por: 'robot de facturas'};
        if (f.uuid && uuids.has(f.uuid)) { f.estado = 'duplicada'; f.nota = 'Ya había llegado esta factura (mismo UUID)'; }
        else {
          f.archivos = adj.map(a => guardarArchivo_(a.copyBlob(), (f.serieFolio || 'factura') + ' · ' + (f.emisor || 'transportista') + ' · ' + a.getName())).join(' ');
          if (f.uuid) uuids.add(f.uuid);
          const d = decidirViaje_(f, tv.rows);
          if (d.viaje && f.total) { ligarFacturaAViaje_(ss, tv, f, d.viaje, 'robot de facturas'); res.ligadas++; }
          else { f.sugerencias = d.viaje ? d.viaje.id + ' (trae la referencia; falta el monto porque no vino el XML)' : d.sugerencias.join(' · '); res.sinLigar++; }
        }
        nuevas.push(f); res.nuevas++;
      } catch (e) { res.errores.push(m.getSubject().slice(0, 60) + ': ' + e.message); }
    }));
    if (nuevas.length) agregarFilas_(tf, nuevas);
  });
  setProp_('FACT_TS', ahora_()); setProp_('FACT_ERROR', res.errores.join(' · '));
  limpiarCache_();
  return JSON.stringify(res);
}
function ligarFacturaAViaje_(ss, tv, f, v, autor) {
  if (['pendiente_factura', 'recibida', 'disputa'].indexOf(v.estatus) < 0) throw new Error('El viaje ' + v.id + ' está en «' + ESTATUS_VIAJE[v.estatus] + '»: ya no recibe factura.');
  const num = f.serieFolio || f.uuid.slice(0, 8);
  const otra = tv.rows.find(x => x.id !== v.id && x.estatus !== 'cancelado' && norm_(x.facturaNum) === norm_(num) && norm_(x.carrier) === norm_(v.carrier));
  if (otra) throw new Error('La factura ' + num + ' ya está ligada al viaje ' + otra.id + '.');
  Object.assign(v, {facturaNum: num, facturaMonto: f.total, facturaMoneda: f.moneda || v.moneda, facturaFecha: f.fecha, facturaUrl: String(f.archivos || '').split(' ')[0],
    estatus: 'recibida', capturoFactura: autor, motivo: ''});
  recalcularDif_(v);
  v.rev = String(+(v.rev || 0) + 1); v.actualizado = ahora_(); v.por = autor;
  actualizarFila_(tv, v);
  evViaje_(ss, v, 'Factura ' + num + ' de ' + (f.emisor || 'transportista') + ' por ' + f.total + ' ' + (f.moneda || '') + ' llegó por correo y se ligó' + (v.diferencia && +v.diferencia !== 0 ? ' · diferencia ' + v.diferencia : ''), autor);
  f.estado = 'ligada'; f.viaje = v.id; f.actualizado = ahora_(); f.por = autor;
}

/* ---------- Bandeja: ligar a mano o descartar ---------- */
function ligarFactura(facId, viajeId, monto) {
  const u = usuario_(); requiere_(u, 'viajes');
  const r = enCandado_(() => {
    const ss = db_(), tf = hojaFacturas_(ss), tv = hojaViajes_(ss);
    const f = tf.rows.find(x => x.id === facId), v = tv.rows.find(x => x.id === viajeId);
    if (!f) throw new Error('No encontré la factura'); if (!v) throw new Error('No encontré el viaje ' + viajeId);
    if (f.estado !== 'sin_ligar') throw new Error('Esa factura ya está ' + f.estado.replace('_', ' '));
    if (!f.total) { if (numP_(monto) === null) throw new Error('La factura no trae XML: escribe el monto'); f.total = String(numP_(monto)); }
    ligarFacturaAViaje_(ss, tv, f, v, u.nombre);
    actualizarFila_(tf, f);
    return {ok: true, hechos: ['Factura ligada al viaje ' + v.id]};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
function descartarFactura(facId, motivo) {
  const u = usuario_(); requiere_(u, 'viajes');
  if (!String(motivo || '').trim()) throw new Error('Escribe por qué se descarta (ej. no es factura de flete)');
  enCandado_(() => {
    const ss = db_(), tf = hojaFacturas_(ss), f = tf.rows.find(x => x.id === facId);
    if (!f) throw new Error('No encontré la factura');
    Object.assign(f, {estado: 'descartada', nota: String(motivo).trim(), actualizado: ahora_(), por: u.nombre});
    actualizarFila_(tf, f);
  });
  limpiarCache_();
  return JSON.stringify({ok: true, hechos: ['Factura descartada']});
}
function facturasSinLigar_(ss) {
  return hojaFacturas_(ss).rows.filter(f => f.estado === 'sin_ligar').map(f => ({id: f.id, recibido: f.recibido, emisor: f.emisor || f.remitente, folio: f.serieFolio,
    total: f.total, moneda: f.moneda, refs: f.refs, archivo: String(f.archivos || '').split(' ')[0], sugerencias: f.sugerencias, asunto: f.asunto}))
    .sort((a, b) => b.recibido.localeCompare(a.recibido));
}

/* ---------- Documentos de la carga: prueba de entrega (POD) y otros ---------- */
const TIPOS_DOC = {pod: 'Prueba de entrega (POD)', bol: 'BOL / carta porte', factura_proveedor: 'Factura del proveedor', foto: 'Foto', otro: 'Otro'};
function subirDocumento(cargaId, tipo, nombre, base64, mime) {
  const u = usuario_(); requiere_(u, 'logistica');
  if (!TIPOS_DOC[tipo]) throw new Error('Tipo de documento inválido');
  if (!base64) throw new Error('No llegó el archivo');
  if (base64.length > 14e6) throw new Error('El archivo pesa más de 10 MB');
  const r = enCandado_(() => {
    const ss = db_(), c = leer_(ss, 'cargas').rows.find(x => x.id === cargaId); if (!c) throw new Error('No encontré la carga');
    const blob = Utilities.newBlob(Utilities.base64Decode(base64), mime || 'application/octet-stream', nombre || 'documento');
    const url = guardarArchivo_(blob, TIPOS_DOC[tipo] + ' · PO ' + c.po + ' · ' + (nombre || 'documento'));
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'doc', hito: tipo, cuando: '', texto: TIPOS_DOC[tipo] + ' · ' + (nombre || '') + ' · ' + url, autor: u.nombre}]);
    return {ok: true, hechos: [TIPOS_DOC[tipo] + ' guardada'], url};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
