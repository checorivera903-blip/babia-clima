// Pruebas del TMS con datos de prueba (no toca nada real).  Correr: node tms/pruebas/casos.js
const {MUNDO, Hoja, Libro, cargar} = require('./mock');
const H = ['SHIP DATE', 'PO#', 'CUSTOMER', 'WH ARRIVAL DATE', 'ITEM', 'QTY', 'COMPRA', 'PRODUCT DESCRIPTION', 'TRUCK MX', 'OC #', 'PU#', 'COMMENTS', 'Vendor',
  'VENDOR STATUS', 'VENDOR INV/ SO', 'WH RECEIVED?', 'WH STATUS', 'DLVD', 'PICK UP WH', 'OWNER', 'TRUCK US', 'DESTINATION', 'PU DATE', 'PU REAL DATE', 'DLV DATE',
  'CUSTOMER PO', '', 'PRECIO DE VENTA', 'Box-bag', 'I&O/CHB', 'RM', 'MX freight', 'US Freight'];
const fila = o => H.map(h => o[h] == null ? '' : o[h]);
const prog = new Libro('1Dv_w_2cUlPrnj71_X1R7fFhmx2BK8niuwFhtoviiI5E', [new Hoja('Enter Data Here', [H]), new Hoja('Items', [['92', 'CELERY 30S', '80'], ['1', 'BROCCOLI CROWNS', '48'], ['2', 'BROCCOLI ICELESS', '64']])]);
const gpsH = ['PO', 'Link GPS', 'Entregada', 'Cliente', 'Ship date', 'Llegada bodega', 'Truck MX', 'Producto', 'Dónde va', 'Estado', 'Último GPS', 'Semáforo', 'Alerta', 'Revisado', '_avisos', '_lat', '_lon'];
const gps = new Libro('13YZniWud2oRH2Xu7Z9RXQBRL6aLnZGGocV1xQ3hHVDs', [new Hoja('Cargas', [gpsH,
  ['F100', 'x', 'TRUE', 'WM', '', '', '', '', 'Colton, CA', 'Parado', '13/12 09:50', 'Bien', '', '', '', '34.07', '-117.31'],
  ['G100', 'x', 'TRUE', 'WM', '', '', '', '', 'Colton, CA', 'Parado', '13/12 09:50', 'Bien', '', '', '', '34.07', '-117.31']])]);
MUNDO.libros[prog.id] = prog; MUNDO.libros[gps.id] = gps;
const P = prog.getSheetByName('Enter Data Here');
const ctx = cargar({});
MUNDO.props.DESDE = '2026-01-01';   // las pruebas usan cargas de noviembre
const como = (email) => { MUNDO.usuario = email; };
const datos = () => JSON.parse(ctx.datos(true));
const carga = (d, po) => d.cargas.filter(c => c.po === po);
const res = []; const ok = (caso, cond, detalle) => res.push({caso, ok: !!cond, detalle});

// --- PROGRAMA inicial ---
const base = {'CUSTOMER': 'WM', 'Vendor': 'DON GU', 'DESTINATION': 'Colton, CA', 'PICK UP WH': 'INCO', 'COMPRA': '$14.20', 'PRECIO DE VENTA': '$21.15', 'MX freight': '$1.10', 'US Freight': '$2.00'};
const filas = [
  {'SHIP DATE': 'Friday, Dec 11,', 'PO#': 'A100', 'ITEM': '92', 'QTY': '900', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'TRUCK MX': 'HT'},
  {'SHIP DATE': 'Friday, Dec 11,', 'PO#': 'C100', 'ITEM': '1', 'QTY': '400', 'PRODUCT DESCRIPTION': 'BROCCOLI CROWNS', 'TRUCK MX': 'HT'},
  {'SHIP DATE': 'Friday, Dec 11,', 'PO#': 'C100', 'ITEM': '2', 'QTY': '300', 'PRODUCT DESCRIPTION': 'BROCCOLI ICELESS', 'TRUCK MX': 'ALS'},
  {'SHIP DATE': 'Thursday, Nov 26,', 'PO#': 'D100', 'ITEM': '92', 'QTY': '500', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'TRUCK MX': 'HT', 'VENDOR STATUS': 'SHIPPED'},
  {'SHIP DATE': 'pendiente', 'PO#': 'E100', 'ITEM': '92', 'QTY': '200', 'PRODUCT DESCRIPTION': 'CELERY 30S'},
  {'SHIP DATE': 'Wednesday, Dec 9,', 'PO#': 'F100', 'ITEM': '92', 'QTY': '800', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'TRUCK MX': 'HT', 'TRUCK US': 'WEL', 'VENDOR STATUS': 'SHIPPED', 'WH RECEIVED?': 'RECEIVED', 'WH STATUS': 'SHIPPED', 'DLVD': 'REJECTED'},
  {'SHIP DATE': 'Wednesday, Dec 9,', 'PO#': 'G100', 'ITEM': '92', 'QTY': '800', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'TRUCK MX': 'HT', 'TRUCK US': 'WEL', 'VENDOR STATUS': 'SHIPPED', 'WH RECEIVED?': 'RECEIVED', 'WH STATUS': 'SHIPPED'},
  {'SHIP DATE': 'Saturday, Dec 12,', 'PO#': 'H100', 'ITEM': '92', 'QTY': '100', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'COMPRA': '', 'TRUCK MX': 'HT'},
  {'SHIP DATE': 'Saturday, Dec 12,', 'PO#': 'I100', 'ITEM': '1', 'QTY': '100', 'PRODUCT DESCRIPTION': 'BROCCOLI CROWNS', 'TRUCK MX': 'HT'},
  {'SHIP DATE': 'Saturday, Dec 12,', 'PO#': 'I100', 'ITEM': '2', 'QTY': '200', 'PRODUCT DESCRIPTION': 'BROCCOLI ICELESS', 'TRUCK MX': 'HT'},
  {'SHIP DATE': 'Thursday, Dec 10,', 'PO#': 'J100', 'ITEM': '92', 'QTY': '300', 'PRODUCT DESCRIPTION': 'CELERY 30S', 'TRUCK MX': 'HT', 'VENDOR STATUS': 'SHIPPED', 'DLV DATE': '1/12'},
];
filas.forEach(f => P.d.push(fila(Object.assign({}, base, f))));

// Usuarios (en la base, no en el código)
const d0 = datos();
const db = MUNDO.libros[MUNDO.props.DB_ID];
db.getSheetByName('usuarios').d.push(['pagos@babia.test', 'Administración', 'administracion'], ['michel@babia.test', 'Michel', 'direccion'], ['jorge@babia.test', 'Jorge', 'logistica'], ['ivan@babia.test', 'Iván', 'logistica'], ['ale@babia.test', 'Alejandra', 'captura'], ['ricardo@babia.test', 'Ricardo', 'consulta']);
const idA = carga(d0, 'A100')[0].lineas[0].id;

// 1. Cantidad corregida 900 → 850, y la fila se mueve
P.d.splice(1, 0, fila(Object.assign({}, base, {'SHIP DATE': 'Friday, Dec 11,', 'PO#': 'Z900', 'ITEM': '1', 'QTY': '10', 'PRODUCT DESCRIPTION': 'BROCCOLI CROWNS', 'TRUCK MX': 'HT'})));
P.d.find(r => r[1] === 'A100')[5] = '850';
let d1 = datos();
const lA = carga(d1, 'A100').flatMap(c => c.lineas);
ok('Cantidad corregida sin duplicado', lA.length === 1 && lA[0].q === '850' && lA[0].id === idA, `líneas activas: ${lA.length}, cajas: ${lA[0] && lA[0].q}, mismo ID: ${lA[0] && lA[0].id === idA}`);

// 2. Misma PO en ambos canales: capturada en la app y luego aparece en el PROGRAMA
como('ale@babia.test');
ctx.nuevaOrden({cu: 'WM', po: 'B100', ship: '2026-12-14', ve: 'DON GU', ds: 'Colton, CA', lineas: [{item: '92', de: 'CELERY 30S', q: '80', compra: '14.2', venta: '21.15'}]});
P.d.push(fila(Object.assign({}, base, {'SHIP DATE': 'Monday, Dec 14,', 'PO#': 'B100', 'ITEM': '92', 'QTY': '80', 'PRODUCT DESCRIPTION': 'CELERY 30S'})));
P.d.push(fila(Object.assign({}, base, {'SHIP DATE': 'Monday, Dec 14,', 'PO#': 'B200', 'ITEM': '1', 'QTY': '60', 'PRODUCT DESCRIPTION': 'BROCCOLI CROWNS'})));
ctx.nuevaOrden({cu: 'WM', po: 'B200', ship: '2026-12-14', lineas: [{item: '2', de: 'BROCCOLI ICELESS', q: '60', compra: '10', venta: '15'}]});
como('dueno@test');
let d2 = datos();
const lB = carga(d2, 'B100').flatMap(c => c.lineas), cB2 = carga(d2, 'B200');
ok('Misma PO en ambos canales', lB.length === 1 && lB[0].origen === 'app' && lB[0].fila && cB2.length === 1 && cB2[0].lineasConflicto.length === 1 && cB2[0].excepciones.some(e => /duplicad/.test(e.texto)),
  `B100 (cuadra): ${lB.length} línea, ligada a la fila ${lB[0] && lB[0].fila}. B200 (ítem distinto): ${cB2[0] && cB2[0].lineasConflicto.length} línea en conflicto para revisión, no suma en totales`);
// resolver el conflicto como «distintas»
como('ale@babia.test'); ctx.resolverConflicto(cB2[0].lineasConflicto[0].id, 'distintas'); como('dueno@test');
const cB2b = carga(datos(), 'B200')[0];
ok('Conflicto resuelto desde la app', cB2b.lineasConflicto.length === 0 && cB2b.lineas.length === 2, `líneas activas tras resolver: ${cB2b.lineas.length}`);

// 3. Una PO en dos camiones
const cC = carga(d2, 'C100');
ok('Una PO en dos camiones', cC.length === 2 && cC.map(c => c.carrierMX).sort().join(',') === 'ALS,HT', `cargas: ${cC.length} (${cC.map(c => c.carrierMX + ' ' + c.lineas.length + ' línea').join(' · ')})`);

// 4. Carga abierta de más de 10 días
const cD = carga(d2, 'D100')[0];
ok('Carga abierta de más de 10 días', cD && cD.vieja && !cD.cerrada, `visible: ${!!cD}, vieja: ${cD && cD.vieja}, etapa: ${cD && d2.etapas[cD.etapa]}`);

// 5. Fecha inválida
const cE = carga(d2, 'E100')[0];
ok('Fecha inválida', cE && cE.sinFecha && cE.excepciones.some(e => /inválida/.test(e.texto)), `visible: ${!!cE}, excepción: ${cE && cE.excepciones.map(e => e.texto).find(t => /inválida/.test(t))}`);

// 6. Rechazo (PROGRAMA) y entrega parcial (app) con GPS que dice «entregada»
como('jorge@babia.test');
const cG = carga(d2, 'G100')[0];
ctx.registrarHito(cG.id, 'llego_cd', '2026-12-12T07:00', {}, cG.rev);
ctx.registrarHito(cG.id, 'entrega', '2026-12-12T09:30', {resultado: 'parcial', aceptadas: '700', rechazadas: '100'}, cG.rev + 1);
como('dueno@test');
MUNDO.ahora = new Date(2026, 11, 20, 10, 0);   // una semana después
let d6 = datos();
const cF = carga(d6, 'F100')[0], cG2 = carga(d6, 'G100')[0];
ok('Rechazo y entrega parcial con GPS «entregada»', cF && cF.resultado === 'rechazada' && cF.sem === 'rojo' && cG2 && cG2.resultado === 'parcial' && cG2.cajasRechazadas === '100',
  `F100 visible: ${!!cF} (${cF && cF.motivo}); G100 visible: ${!!cG2} (${cG2 && cG2.motivo}); tramo INCO→CD ${cG2 && cG2.tramos.usa} h`);
MUNDO.ahora = new Date(2026, 11, 13, 10, 0);

// 7. Costo faltante → margen provisional
const cH = carga(d2, 'H100')[0];
ok('Costo faltante deja el margen provisional', cH.dinero.estado === 'provisional' && cH.dinero.falta.some(x => /compra/.test(x)) && cH.lineas[0].margen.provisional,
  `estado: ${cH.dinero.estado}; falta: ${cH.dinero.falta.join(', ')}`);
// rate en MXN sin tipo de cambio → también provisional; con tipo de cambio se prorratea por caja
como('jorge@babia.test');
const cA = carga(d2, 'A100')[0];
ctx.guardarCarga(cA.id, {rateMxReal: '17000', monedaMx: 'MXN', rateUsReal: '1700', monedaUs: 'USD'}, cA.rev);
como('dueno@test');
let cA2 = carga(datos(), 'A100')[0];
const sinTC = cA2.dinero.estado === 'provisional' && cA2.dinero.falta.some(x => /tipo de cambio/.test(x));
ctx.guardarConfig({tipoCambio: '17'});
cA2 = carga(datos(), 'A100')[0];
ok('Rates conectados al margen (prorrateo por caja)', sinTC && cA2.dinero.estado === 'final' && cA2.dinero.fleteCaja.mx === 1.18 && cA2.dinero.fleteCaja.us === 2,
  `sin tipo de cambio: provisional; con TC 17: flete MX ${cA2.dinero.fleteCaja.mx} USD/caja, USA ${cA2.dinero.fleteCaja.us} USD/caja, margen ${cA2.dinero.margen} (${cA2.dinero.estado})`);

// 8. Dos operadores editando la misma carga
const cI = carga(datos(), 'I100')[0];
como('jorge@babia.test'); ctx.guardarCarga(cI.id, {tu: 'WEL'}, cI.rev);
let choque = '';
como('ivan@babia.test'); try { ctx.guardarCarga(cI.id, {tu: 'JEAR'}, cI.rev); } catch (e) { choque = e.message; }
como('dueno@test');
const cI2 = carga(datos(), 'I100')[0];
ok('Dos operadores editando la misma carga', choque && cI2.carrierUS === 'WEL', `segundo guardado rechazado: «${choque}». Queda: ${cI2.carrierUS}`);

// 9. Línea retirada del PROGRAMA
const antes = cI2.cajas;
P.d.splice(P.d.findIndex(r => r[1] === 'I100' && r[4] === '2'), 1);
const d9 = datos(), cI3 = carga(d9, 'I100')[0];
const ret = db.getSheetByName('lineas').d.filter(r => r[2] === 'I100').map(r => r[39]);
ok('Línea retirada sale de los totales sin perder historial', cI3.cajas === antes - 200 && cI3.lineas.length === 1 && ret.indexOf('retirada') >= 0 && JSON.parse(ctx.detalleExtra(cI3.id)).eventos.some(e => e.tipo === 'retirada'),
  `cajas ${antes} → ${cI3.cajas}; en la base: ${ret.join(', ')}; evento de retiro registrado`);

// 10. Fecha ambigua marcada como interpretada, y confirmación
const cJ = carga(d9, 'J100')[0];
const marcada = cJ.interp.dv && cJ.excepciones.some(e => /interpretada/.test(e.texto)) && !cJ.excepciones.some(e => /La entrega era/.test(e.texto));
como('ale@babia.test'); ctx.guardarCarga(cJ.id, {dv: '2026-12-01'}, cJ.rev); como('dueno@test');
const cJ2 = carga(datos(), 'J100')[0];
ok('Fecha ambigua marcada como interpretada', marcada && !cJ2.interp.dv && cJ2.fuente.dv === 'app',
  `«1/12» leída como ${cJ.interp.dv && cJ.interp.dv.leida} (podría ser ${cJ.interp.dv && cJ.interp.dv.otra}); sin semáforo por esa fecha hasta confirmar; tras confirmar: fuente ${cJ2.fuente.dv}, motivo «${cJ2.motivo}»`);

// Extras: permisos en servidor, autor verificado, estado de la sincronización
como('ricardo@babia.test');
const dR = datos(); let negado = '';
try { ctx.guardarCarga(cI.id, {tm: 'X'}); } catch (e) { negado = e.message; }
const sinDinero = dR.cargas.every(c => !c.dinero && c.lineas.every(l => !('compra' in l) && !('margen' in l)));
como('jorge@babia.test'); const dJ = datos(); const jorgeSinCompra = dJ.cargas.every(c => c.lineas.every(l => !('compra' in l)) && c.rates);
como('extraño@gmail.test'); let fuera = ''; try { datos(); } catch (e) { fuera = e.message; }
como('dueno@test');
const autor = db.getSheetByName('bitacora').d.slice(1).map(r => r[6]);
ok('Permisos y autor del lado del servidor', negado && sinDinero && jorgeSinCompra && /Sin acceso/.test(fuera) && autor.indexOf('Jorge') >= 0 && autor.indexOf('Iván') < 0,
  `consulta no puede editar («${negado}») ni recibe compra/margen; logística recibe rates pero no compra; cuenta externa: «${fuera}»; autores en bitácora: ${[...new Set(autor)].join(', ')}`);
const d11 = datos();
ok('Estado de la sincronización visible', d11.sync.ok && !d11.sync.error, `última sync OK: ${d11.sync.ok}; disparador: ${d11.sync.disparador}`);
const orig = prog.hojas[0].n; prog.hojas[0].n = 'renombrada';
const d12 = datos(); prog.hojas[0].n = orig;
ok('Falla de sincronización visible (no silenciosa)', d12.sync.error, `error mostrado: «${d12.sync.error}»`);

// ---------- Viajes y factura del carrier ----------
{
  const dv = datos(), cA = carga(dv, 'A100')[0], cB = carga(dv, 'B100')[0];
  como('jorge@babia.test');
  const v1 = JSON.parse(ctx.crearViaje([cA.id, cB.id], {tramo: 'usa', carrier: 'WEL', operador: 'Juan Pérez', unidad: 'Caja 5321', rateCot: '3000', moneda: 'USD', fecha: '2026-12-12'}));
  let dup = ''; try { ctx.crearViaje([cA.id], {tramo: 'usa', carrier: 'JEAR', moneda: 'USD'}); } catch (e) { dup = e.message; }
  ok('Viaje con número consecutivo, consolidado y sin duplicar tramo', v1.id === 'V-00001' && /ya tiene el viaje V-00001/.test(dup), `creado ${v1.id} con A100 + B100; intento de otro viaje USA para A100: «${dup}»`);
  const vj = () => datos().viajes.find(v => v.id === 'V-00001');
  ctx.accionViaje('V-00001', 'factura', {num: 'WEL-8812', monto: '3200', moneda: 'USD', fecha: '2026-12-13', url: 'https://drive.google.com/x'}, vj().rev);
  let sinMotivo = '', permLog = '';
  try { ctx.accionViaje('V-00001', 'validar', {}, vj().rev); } catch (e) { permLog = e.message; }
  como('pagos@babia.test');
  try { ctx.accionViaje('V-00001', 'validar', {}, vj().rev); } catch (e) { sinMotivo = e.message; }
  const difAntes = vj().diferencia;
  como('jorge@babia.test'); ctx.guardarViaje('V-00001', {extras: [{concepto: 'Detention 4 h', monto: '200'}]}, vj().rev);
  const difDespues = vj().diferencia;
  como('pagos@babia.test'); ctx.accionViaje('V-00001', 'validar', {}, vj().rev);
  ok('Factura ligada al viaje y validada contra rate + extras', difAntes === '200' && /diferencia 200/.test(sinMotivo) && /no puede/.test(permLog) && difDespues === '0' && vj().estatus === 'validada' && vj().validadoPor === 'Administración',
    `factura WEL-8812 por 3200 vs rate 3000 → diferencia ${difAntes}; validar sin motivo: «${sinMotivo}»; logística no valida («${permLog}»); con detention 200 la diferencia queda en ${difDespues} y Administración la valida`);
  let noAut = ''; try { ctx.accionViaje('V-00001', 'autorizar', {}, vj().rev); } catch (e) { noAut = e.message; }
  como('michel@babia.test'); ctx.accionViaje('V-00001', 'autorizar', {}, vj().rev);
  como('pagos@babia.test'); ctx.accionViaje('V-00001', 'pagar', {fecha: '2026-12-18', referencia: 'SPEI 99812'}, vj().rev);
  let cerrado = ''; como('jorge@babia.test'); try { ctx.guardarViaje('V-00001', {rateCot: '1'}, vj().rev); } catch (e) { cerrado = e.message; }
  const fin = vj();
  ok('Flujo de pago: autoriza Dirección, paga Administración, ya no se edita', /no puede/.test(noAut) && fin.estatus === 'pagada' && fin.autorizadoPor === 'Michel' && fin.pagadoPor === 'Administración' && /ya no se puede cambiar/.test(cerrado),
    `Administración no autoriza («${noAut}»); autorizó ${fin.autorizadoPor}; pagó ${fin.pagadoPor} el ${fin.fechaPago} (${fin.refPago}); editar después: «${cerrado}»`);
  const v2 = JSON.parse(ctx.crearViaje([carga(datos(), 'C100')[0].id], {tramo: 'mx', carrier: 'WEL', rateCot: '20000', moneda: 'MXN'}));
  let facDup = ''; try { ctx.accionViaje(v2.id, 'factura', {num: 'WEL-8812', monto: '20000', moneda: 'MXN'}, datos().viajes.find(v => v.id === v2.id).rev); } catch (e) { facDup = e.message; }
  ok('Una factura no se liga a dos viajes', /ya está ligada al viaje V-00001/.test(facDup), `«${facDup}»`);
  como('dueno@test');
  const dm = datos(), cA3 = carga(dm, 'A100')[0], vA = dm.viajes.find(v => v.id === 'V-00001');
  const esperado = Math.round(3200 * (cA3.cajas / vA.cajas) / cA3.cajas * 100) / 100;
  ok('El costo del viaje (factura validada) pasa al margen, prorrateado por cajas', cA3.dinero.fleteCaja.us === esperado && cA3.viajes.some(v => v.id === 'V-00001' && v.consolidado),
    `viaje de ${vA.cajas} cajas; A100 (${cA3.cajas} cajas) carga ${cA3.dinero.fleteCaja.us} USD/caja de flete USA (esperado ${esperado})`);
  como('ricardo@babia.test'); const dr = datos(); como('dueno@test');
  ok('Consulta no ve viajes ni facturas', !dr.viajes, `viajes en datos de consulta: ${dr.viajes ? 'sí' : 'no'}`);
}


// ---------- Correos «seguimiento y temperatura» del robot de Instinct ----------
{
  const o = ctx.parsearCorreoSeguimiento_('Babia | PO 6383988041 | seguimiento y temperatura', 'PO 6383988041 · 31.9 · El Paso, TX Babia · Seguimiento por camión 6383988041 Walmart · ENGLAND\nTEMPERATURA\n32.3 °F\nset point\n33 °F (BOL)\nÚltima lectura 11:03 AM, 18 dic (Monterrey) · Copeland Oversight, tracker 9400138518', new Date(2026, 11, 18, 11, 3));
  MUNDO.correos = [{id: 's1', asunto: 'Babia | PO B100 | seguimiento y temperatura', cuerpo: 'PO B100 · 35.1 · Pharr, TX Babia · Seguimiento\nset point 34 °F (BOL)\nCopeland Oversight, tracker 9400138518', fecha: new Date(2026, 11, 13, 9, 0)}];
  como('dueno@test'); ctx.leerTemperaturas(); MUNDO.correos = [];
  const cA = carga(datos(), 'B100')[0];
  ok('Lee el correo de seguimiento del robot (Copeland) y lo pone en la carga', o.f === 31.9 && o.setPoint === 33 && o.tracker === '9400138518' && o.plataforma === 'copeland' && cA.temp.ref === '9400138518' && cA.temp.plataforma === 'copeland',
    `PO 6383988041: ${o.f} °F en ${o.lugar}, set point ${o.setPoint} °F, tracker ${o.tracker}; B100 quedó con ${cA.temp.plataforma} ${cA.temp.ref} · ${cA.temp.linea1}`);
}

// ---------- Ubicación del camión con lo que manda el robot (coordenadas o ciudad) ----------
{
  const o1 = ctx.parsearCorreoSeguimiento_('Babia | PO 6383988039 | seguimiento y temperatura', 'PO 6383988039 · 35.2 °F · Ozona, TX · 30.71,-101.20 · 18/12 16:40', new Date(2026, 11, 13, 9, 30));
  MUNDO.geo = 0;
  MUNDO.correos = [{id: 's2', asunto: 'Babia | PO B100 | seguimiento y temperatura', cuerpo: 'PO B100 · 34.6 · Ozona, TX Babia · Seguimiento\nset point 34 °F (BOL)', fecha: new Date(2026, 11, 13, 9, 45)},
    {id: 's3', asunto: 'Babia | PO B100 | seguimiento y temperatura', cuerpo: 'PO B100 · 34.8 · Ozona, TX Babia · Seguimiento', fecha: new Date(2026, 11, 13, 9, 50)}];
  como('dueno@test'); ctx.leerTemperaturas(); MUNDO.correos = [];
  const geoVeces = MUNDO.geo;
  const cA = carga(datos(), 'B100')[0], u = cA.temp.ubic || {};
  ok('El camión se ubica con las coordenadas o la ciudad que manda el robot', o1.lat === 30.71 && o1.lon === -101.2 && o1.f === 35.2 && /Ozona/.test(o1.lugar) && u.lat === 30.71 && u.lon === -101.2 && /Ozona/.test(u.lugar) && geoVeces <= 2,
    `coordenadas leídas ${o1.lat},${o1.lon} (${o1.lugar}); B100 en ${u.lugar} ${u.lat},${u.lon}; consultas al mapa: ${geoVeces}`);
}

// ---------- Clave de entrada para todos (además de la cuenta de Google) ----------
{
  como('dueno@test'); ctx.ponerClave('Prueba 123');
  como('jorge@babia.test'); let pide = ''; try { ctx.datos(true); } catch (e) { pide = e.message; }
  let mala = ''; try { ctx.entrar('otra cosa'); } catch (e) { mala = e.message; }
  ctx.entrar('prueba123'); let ya = true; try { ctx.datos(true); } catch (e) { ya = false; }
  const sinHuellaClara = !Object.values(MUNDO.props).some(v => /prueba/i.test(String(v)));
  como('dueno@test'); ctx.ponerClave('');
  ok('Clave de entrada: la pide, rechaza la mala, abre con la buena y no guarda la clave en claro', pide === 'CLAVE_REQUERIDA' && mala === 'Clave incorrecta' && ya && sinHuellaClara,
    `sin clave: ${pide}; mala: ${mala}; con la buena entra: ${ya}; clave en claro guardada: ${!sinHuellaClara}`);
}

// ---------- Robot de facturas (correo a logistics@) y prueba de entrega ----------
{
  como('jorge@babia.test');
  const cC = carga(datos(), 'C100')[0];
  const v3 = JSON.parse(ctx.crearViaje([cC.id], {tramo: 'usa', carrier: 'ALS', rateCot: '2500', moneda: 'USD'}));
  const cfdi = (uuid, total, tipo) => `<?xml version="1.0"?><cfdi:Comprobante Serie="A" Folio="7781" Total="${total}" Moneda="USD" Fecha="2026-12-17T10:00:00" TipoDeComprobante="${tipo || 'I'}"><cfdi:Emisor Rfc="ALS120101AB1" Nombre="ALS LOGISTICS SA DE CV"/><cfdi:Conceptos><cfdi:Concepto Descripcion="Flete Pharr - Colton"/></cfdi:Conceptos><cfdi:Complemento><tfd:TimbreFiscalDigital UUID="${uuid}"/></cfdi:Complemento></cfdi:Comprobante>`;
  MUNDO.correos = [
    {id: 'f1', asunto: 'Factura flete', cuerpo: 'Adjunto factura', de: 'facturas@als.test', fecha: new Date(2026, 11, 17, 11), adjuntos: [{nombre: 'A7781.xml', texto: cfdi('UUID-1', '2500.00')}, {nombre: 'A7781.pdf'}]},
    {id: 'f2', asunto: 'Factura viaje V-00002', cuerpo: '', de: 'cobranza@wel.test', fecha: new Date(2026, 11, 17, 12), adjuntos: [{nombre: 'WEL-9001.pdf'}]},
    {id: 'f3', asunto: 'Reenvío factura', cuerpo: '', de: 'facturas@als.test', fecha: new Date(2026, 11, 17, 13), adjuntos: [{nombre: 'A7781.xml', texto: cfdi('UUID-1', '2500.00')}]},
    {id: 'f4', asunto: 'Complemento de pago', cuerpo: '', de: 'facturas@als.test', fecha: new Date(2026, 11, 17, 14), adjuntos: [{nombre: 'P1.xml', texto: cfdi('UUID-9', '0', 'P')}]}];
  const r = JSON.parse(ctx.leerFacturas());
  JSON.parse(ctx.leerFacturas());   // segunda vuelta: no repite
  let d = datos();
  const v3d = d.viajes.find(v => v.id === v3.id), pend = d.facturas.find(f => /wel/i.test(f.emisor + f.asunto));
  const tf = MUNDO.libros[MUNDO.props.DB_ID].getSheetByName('facturas').d.slice(1), estados = tf.map(x => x[14]);
  ok('Robot de facturas: liga sola por transportista y monto, sin duplicar', v3d.estatus === 'recibida' && v3d.factura.num === 'A-7781' && /^https:\/\/drive/.test(v3d.factura.url) && estados.filter(e => e === 'duplicada').length === 1 && tf.length === 3 && r.ligadas === 1,
    `ALS A-7781 por 2500 USD → ${v3.id} (${v3d.estatus}); la misma factura reenviada queda «duplicada»; el complemento de pago se ignora; ${tf.length} correos registrados`);
  let sinMonto = ''; try { ctx.ligarFactura(pend.id, 'V-00002'); } catch (e) { sinMonto = e.message; }
  ctx.ligarFactura(pend.id, 'V-00002', '20000');
  d = datos();
  ok('Factura sin XML: queda en la bandeja con sugerencia y se liga a mano', /V-00002 \(trae la referencia/.test(pend.sugerencias) && /monto/.test(sinMonto) && d.viajes.find(v => v.id === 'V-00002').estatus === 'recibida' && !d.facturas.length,
    `sugerencia: «${pend.sugerencias}»; sin monto: «${sinMonto}»; ligada a V-00002 por Logística`);
  const pod = JSON.parse(ctx.subirDocumento(cC.id, 'pod', 'POD C100.jpg', Buffer.from('foto').toString('base64'), 'image/jpeg'));
  const docs = carga(datos(), 'C100')[0].docs;
  ok('Prueba de entrega se guarda en Drive y queda en la carga', pod.ok && docs.length === 1 && docs[0].tipo === 'pod' && /^https:\/\/drive/.test(docs[0].url), `${docs[0].texto} → ${docs[0].url}`);
  MUNDO.correos = []; como('dueno@test');
}

// ---------- Temperatura y recorders (brief del 13 dic) ----------
{
  const A = new Date(2026, 11, 13, 10, 0), R = ctx.REGLAS_TEMP_DEF || {general: {nombre: 'General', min: 34, max: 38}};
  const reg = {nombre: 'General', min: 34, max: 38};
  const p2 = n => String(n).padStart(2, '0'), hora = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:00`;
  // serie de lecturas cada 5 min terminando «ahora - finHace» min
  const serie = (valores, finHace, sensor) => valores.map((f, i) => ({tipo: 'lectura', f: String(f), sensor: sensor || 'aire', horaPlat: hora(new Date(A - ((valores.length - 1 - i) * 5 + (finHace || 0)) * 6e4)), lux: '', bateria: ''}));
  const rec = {plataforma: 'deltatrak', viaje: '150060033021', regla: 'general'};
  const ev = (L, extra, trans) => ctx.evaluarTemp_(Object.assign({}, rec, extra || {}), L, reg, A, trans !== false, []);
  const rep = (v, n) => Array(n).fill(v);

  // La primera hora después de activar no cuenta (puerta abierta, producto caliente)
  const t1 = ev(serie(rep(74, 12).concat(rep(36, 10))), {activacion: hora(new Date(A - 21 * 5 * 6e4))});
  // Un pico aislado no dispara
  const t2 = ev(serie(rep(36, 8).concat([45, 36])));
  ok('Temperatura: primera hora y pico aislado no alarman', t1.sem === 'verde' && t1.max === 36 && t2.sem === 'verde',
    `arranque a 74 °F ignorado (máx que cuenta ${t1.max} °F, ${t1.sem}); un pico de 45 °F con la siguiente normal → ${t2.sem}`);

  const t3 = ev(serie(rep(36, 20).concat(rep(41.5, 8))));
  const t4 = ev(serie(rep(36, 20).concat(rep(31.5, 8)))), t4b = ev(serie(rep(36, 20).concat(rep(32.5, 8))));
  ok('Temperatura: calor 3 °F y frío 2 °F sostenidos → Atender; frío menor → Vigilar', t3.sem === 'rojo' && /arriba del límite/.test(t3.avisos[0].texto) && /panel/.test(t3.avisos[0].accion)
    && t4.sem === 'rojo' && /abajo del límite/.test(t4.avisos[0].texto) && t4b.sem === 'ambar',
    `41.5 °F 35 min → ${t3.sem}: «${t3.avisos[0].texto}» · 31.5 °F → ${t4.sem} · 32.5 °F → ${t4b.sem}`);

  const t5 = ev(serie(rep(36, 10).concat(rep(66, 10))), {llegada: hora(new Date(A - 50 * 6e4))});
  ok('Temperatura: después de la llegada se apagan las alertas', t5.sem === 'gris' && !t5.avisos.length && t5.max <= 38, `${t5.linea2} · avisos: ${t5.avisos.length}`);

  const t6 = ev(serie(rep(45, 44)));
  const L7 = serie(rep(36, 10), 95); L7[L7.length - 1].bateria = '12';
  const t7 = ev(L7);
  ok('Temperatura: falla del equipo no se le cobra al carrier', t6.avisos.length === 1 && t6.avisos[0].diag === 'equipo' && !/carrier:/.test(t6.avisos[0].accion)
    && t7.avisos.some(a => a.diag === 'equipo' && /batería 12/.test(a.texto) && /antes de llamar/.test(a.accion)),
    `45 °F idénticos 3.5 h → «${t6.avisos[0] && t6.avisos[0].texto}» · sin lectura: «${(t7.avisos[0] || {}).texto}»`);

  const t8 = ctx.evaluarTemp_({sinRecorder: '1', motivo: 'carrier sin recorder'}, [], reg, A, true, []);
  ok('Sin recorder: semáforo de temperatura apagado (no verde) y se pide panel', t8.sem === 'apagado' && /panel/.test(t8.avisos[0].accion), `${t8.linea1} · ${t8.sem}`);

  // Correo real de DeltaTrak (7 dic): °C → °F una sola vez
  const c = ctx.parsearCorreoUBQ_('High Critical Triggered', 'Shipment Number: 150060033021\nTemperature 1 has been above 3.3 °C for more than 0 minutes. Current reading is 23.9 °C', new Date(2026, 11, 7, 16, 0));
  ok('Correo de alerta de DeltaTrak se lee y convierte a °F', c.tipo === 'alerta' && c.ref === '150060033021' && c.f === 75 && /arriba de 37.9 °F/.test(c.texto), `${c.tipo} · viaje ${c.ref} · ${c.texto}`);

  // De punta a punta: correo de activación sin PO → bandeja → ligar → lecturas en la carga
  MUNDO.correos = [
    {id: 'm1', asunto: 'Device Activation', cuerpo: 'Shipment Number: 150060033021\nShipper: Empaque de prueba\nReceiver: Cliente de prueba', fecha: new Date(2026, 11, 13, 7, 0)},
    {id: 'm2', asunto: 'High Critical Triggered', cuerpo: 'Shipment Number: 150060033021\nTemperature 1 has been above 3.3 °C for more than 0 minutes. Current reading is 6.1 °C', fecha: new Date(2026, 11, 13, 9, 40)}];
  como('jorge@babia.test');
  ctx.leerTemperaturas();
  let dt = datos();
  const enBandeja = dt.sinPO.some(v => v.ref === '150060033021');
  const cA = carga(dt, 'A100')[0];
  let err1 = ''; try { ctx.guardarRecorder(cA.id, {plataforma: 'sensiwatch', serie: ''}, 0); } catch (e) { err1 = e.message; }
  let err2 = ''; try { ctx.guardarRecorder(cA.id, {sinRecorder: true}, 0); } catch (e) { err2 = e.message; }
  ctx.ligarViajeSinPO('150060033021', cA.id);
  ctx.leerTemperaturas();   // no duplica
  dt = datos();
  const cA2 = carga(dt, 'A100')[0];
  const lects = MUNDO.libros[MUNDO.props.DB_ID].getSheetByName('lecturas').d.slice(1).filter(r => r[3] === 'DeltaTrak correo').length;
  como('ricardo@babia.test');
  let err3 = ''; try { ctx.guardarRecorder(cA.id, {serie: 'X'}, 0); } catch (e) { err3 = e.message; }
  como('dueno@test');
  ok('Viaje sin PO: bandeja, ligar a la carga y permisos', enBandeja && !dt.sinPO.length && cA2.temp.ref === '150060033021' && lects === 3 && /serie|viaje/.test(err1) && /por qué/.test(err2) && /no puede/.test(err3),
    `en bandeja: ${enBandeja}; ligado a A100 (${cA2.temp.linea2}); lecturas guardadas: ${lects} (sin duplicar); errores: «${err1}» / «${err2}» / consulta: «${err3}»`);
  MUNDO.correos = [];
}

// Solo desde diciembre: lo anterior no se muestra
{
  MUNDO.props.DESDE = '2026-12-01'; MUNDO.cache = {};
  const dd = datos(); MUNDO.props.DESDE = '2026-01-01'; MUNDO.cache = {};
  ok('Solo órdenes de diciembre en adelante', !carga(dd, 'D100').length && carga(dd, 'A100').length && dd.resumen.anteriores >= 1, `D100 (salió 26 nov) oculta; ${dd.resumen.anteriores} carga(s) anteriores fuera de la vista`);
}
// Filas sin PO: una carga por embarque, no todas juntas
{
  P.d.push(fila(Object.assign({}, base, {'SHIP DATE': 'Monday, Dec 14,', 'PO#': '', 'CUSTOMER': 'WMCAM', 'ITEM': '1', 'QTY': '100', 'PRODUCT DESCRIPTION': 'BROCCOLI CROWNS', 'TRUCK MX': 'HT'})));
  P.d.push(fila(Object.assign({}, base, {'SHIP DATE': 'Monday, Dec 14,', 'PO#': '', 'CUSTOMER': 'WMCAM', 'ITEM': '2', 'QTY': '50', 'PRODUCT DESCRIPTION': 'BROCCOLI ICELESS', 'TRUCK MX': 'HT'})));
  P.d.push(fila(Object.assign({}, base, {'SHIP DATE': 'Tuesday, Dec 15,', 'PO#': '', 'CUSTOMER': 'BJS', 'ITEM': '92', 'QTY': '70', 'PRODUCT DESCRIPTION': 'CELERY 30S'})));
  P.d.push(fila({'WH ARRIVAL DATE': '31-Dec', 'PRODUCT DESCRIPTION': '#N/A'}));
  const ds = datos(), sp = ds.cargas.filter(c => c.po === '(sin PO)');
  ok('Filas sin PO: una carga por embarque y sin filas plantilla', sp.length === 2 && sp.some(c => c.lineas.length === 2) && sp.some(c => c.cliente === 'BJS'), `${sp.length} cargas sin PO (WMCAM 14 dic con 2 productos, BJS 15 dic); la fila «#N/A» no entra`);
}

res.forEach((r, i) => console.log((r.ok ? 'OK  ' : 'FALLA ') + (i + 1) + '. ' + r.caso + ' — ' + r.detalle));
console.log(res.every(r => r.ok) ? '\nTodos los casos pasan.' : '\nHay casos que fallan.');
process.exit(res.every(r => r.ok) ? 0 : 1);
