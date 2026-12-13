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

res.forEach((r, i) => console.log((r.ok ? 'OK  ' : 'FALLA ') + (i + 1) + '. ' + r.caso + ' — ' + r.detalle));
console.log(res.every(r => r.ok) ? '\nTodos los casos pasan.' : '\nHay casos que fallan.');
process.exit(res.every(r => r.ok) ? 0 : 1);
