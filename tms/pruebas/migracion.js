// Prueba de migración v1 → v2 con una base v1 de prueba.  Correr: node tms/pruebas/migracion.js
const {MUNDO, Hoja, Libro, cargar} = require('./mock');
const V1 = ['id', 'po', 'cu', 'ship', 'item', 'q', 'de', 'compra', 'tm', 'oc', 'pun', 'cm', 've', 'vs', 'inv', 'whr', 'whs', 'dl', 'pw', 'ow',
  'tu', 'ds', 'pud', 'pur', 'dv', 'cpo', 'venta', 'boxbag', 'iochb', 'rm', 'mxf', 'usf', 'color', 'cancel', 'origen', 'fila', 'app', 'creado', 'actualizado'];
const fila = o => V1.map(k => o[k] || '');
const db = new Libro('dbv1', [
  new Hoja('lineas', [V1,
    fila({id: '6383988040|92|80|1', po: '6383988040', cu: 'WM', ship: '2026-12-11', item: '92', q: '80', de: 'CELERY', tm: 'HT', vs: 'SHIPPED', origen: 'programa', fila: '1200', app: 'tm,vs,pud', pud: '2026-12-12', actualizado: '2026-12-11 16:00'}),
    fila({id: '6383988040|1|40|1', po: '6383988040', cu: 'WM', ship: '2026-12-11', item: '1', q: '40', de: 'BROCCOLI', origen: 'programa', fila: '1201'}),
    fila({id: 'TEST999|92|80|app1', po: 'TEST999', cu: 'WM', ship: '2026-12-13', item: '92', q: '80', de: 'CELERY', compra: '14.2', venta: '21.15', origen: 'app', app: 'id,po,cu,ship,item,q,de,compra,venta'})]),
  new Hoja('cargas', [['po', 'citaFecha', 'citaHora', 'folio', 'rateMx', 'rateUs', 'moneda', 'recorder', 'actualizado'], ['6383988040', '2026-12-14', '', 'ABC123', '', '', 'USD', '', '']]),
  new Hoja('eventos', [['fecha', 'po', 'tipo', 'texto', 'autor'], ['2026-12-11 16:00', '6383988040', 'nota', 'Confirmado con HT', 'Jorge']]),
  new Hoja('bitacora', [['fecha', 'po', 'linea', 'campo', 'viejo', 'nuevo', 'autor'], ['2026-12-11 16:00', '6383988040', '6383988040|92|80|1', 'tm', '', 'HT', 'Jorge']])]);
MUNDO.libros.dbv1 = db; MUNDO.props.DB_ID = 'dbv1';
const ctx = cargar({});
let bloqueo = ''; try { ctx.datos(true); } catch (e) { bloqueo = e.message; }
const msg = ctx.migrarV2();
const L = db.getSheetByName('lineas').d, C = db.getSheetByName('cargas').d, E = db.getSheetByName('eventos').d, B = db.getSheetByName('bitacora').d;
const col = (t, n) => t[0].indexOf(n);
const c1 = C.slice(1).find(r => r[col(C, 'po')] === '6383988040');
const hitos = E.slice(1).filter(r => r[col(E, 'tipo')] === 'hito').map(r => r[col(E, 'hito')]);
const res = [
  ['La app se niega a trabajar con la base v1 sin migrar', /migrarV2/.test(bloqueo)],
  ['Se hizo respaldo antes de migrar', !!MUNDO.libros[MUNDO.props.DB_BACKUP_V1] && /respaldo/i.test(msg) && MUNDO.libros[MUNDO.props.DB_BACKUP_V1].getSheetByName('lineas').d.length === 4],
  ['Hojas v1 conservadas como *_v1', !!db.getSheetByName('lineas_v1') && !!db.getSheetByName('bitacora_v1')],
  ['IDs persistentes nuevos con el anterior guardado', L.slice(1).every(r => /^L-/.test(r[0]) && r[col(L, 'idAnterior')])],
  ['Edición de carrier y recolección pasan a la carga como «manda la app»', c1 && c1[col(C, 'tm')] === 'HT' && /tm/.test(c1[col(C, 'app')]) && /pud/.test(c1[col(C, 'app')])],
  ['Estatus editado en la app pasa a hito con hora', hitos.indexOf('salio_empaque') >= 0],
  ['Cita y folio conservados', c1 && c1[col(C, 'folio')] === 'ABC123'],
  ['Eventos y bitácora conservados y ligados a la carga', E.some(r => r[col(E, 'texto')] === 'Confirmado con HT' && r[col(E, 'carga')]) && B.slice(1).every(r => /^L-/.test(r[col(B, 'linea')]) && r[col(B, 'carga')])],
  ['Después de migrar la app abre', (() => { try { return JSON.parse(ctx.datos(true)).cargas.length >= 0; } catch (e) { return false; } })()],
];
res.forEach(([t, ok]) => console.log((ok ? 'OK  ' : 'FALLA ') + t));
console.log('\n' + msg);
process.exit(res.every(r => r[1]) ? 0 : 1);
