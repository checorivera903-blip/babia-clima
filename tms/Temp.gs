/* =====================================================================
   TMS Babia · Temperatura y recorders (brief del 13 dic 2026)
   - Cada carga se liga a su recorder al asignar la unidad (serie o número de viaje), o se marca «sin recorder» con motivo.
   - Lecturas: hoja de GPS (SensiWatch que lee el robot de GitHub) y correos de DeltaTrak / UBQ (noreply@ubq.network).
   - La liga de invitado se guarda en la base privada del TMS, nunca en la hoja compartida ni en el repo.
   - La temperatura del recorder es aire, no pulpa: el TMS vigila el viaje, no certifica la carga.
   Pestañas nuevas en la base: «recorders» (una fila por carga) y «lecturas».
   ===================================================================== */

const RECCOLS = ['carga', 'po', 'plataforma', 'serie', 'viaje', 'liga', 'regla', 'sinRecorder', 'motivo', 'activacion', 'llegada', 'rev', 'actualizado', 'por'];
const LECCOLS = ['clave', 'carga', 'ref', 'fuente', 'tipo', 'sensor', 'f', 'horaPlat', 'horaLeida', 'lux', 'bateria', 'lat', 'lon', 'etapa', 'texto'];
const PLATAFORMAS = {sensiwatch: 'SensiWatch', copeland: 'Copeland Oversight', deltatrak: 'DeltaTrak / UBQ'};
// Bandas en °F. Iceberg: meta 36 °F; el rango de trabajo está por definir (decisión 3 del brief).
const REGLAS_TEMP_DEF = {general: {nombre: 'General', min: 34, max: 38, meta: 34}, iceberg: {nombre: 'Iceberg', min: 34, max: 38, meta: 36, porDefinir: true}};
const UMBRAL = {graciaMin: 60, calorF: 3, frioF: 2, sostenidoMin: 30, sinLecturaMin: 60, bateriaBaja: 20, pegadoHoras: 3, luxAlta: 10, diasLecturas: 21};
const CORREO_UBQ_DEF = 'from:noreply@ubq.network newer_than:10d';
const CORREO_SEG_DEF = 'subject:"seguimiento y temperatura" newer_than:4d';

const cAF_ = c => Math.round((c * 9 / 5 + 32) * 10) / 10;
const r1_ = n => n === null || n === undefined ? null : Math.round(n * 10) / 10;
const hhmm_ = d => Utilities.formatDate(d, TZ, 'HH:mm');
const fh_ = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null; };
const fhTxt_ = d => Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm:ss');

function reglasTemp_() { try { return Object.assign({}, REGLAS_TEMP_DEF, JSON.parse(prop_('REGLAS_TEMP') || '{}')); } catch (e) { return REGLAS_TEMP_DEF; } }
function hojaTemp_(ss, n) {
  const cols = n === 'recorders' ? RECCOLS : LECCOLS;
  if (!ss.getSheetByName(n)) {
    const sh = ss.insertSheet(n);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:BZ').setNumberFormat('@');
  }
  return leer_(ss, n);
}

/* ---------- Lectura para armar la pantalla ---------- */
function leerTemp_(ss) {
  const recs = {}; hojaTemp_(ss, 'recorders').rows.forEach(r => { if (r.carga) recs[r.carga] = r; });
  return {recs, lects: hojaTemp_(ss, 'lecturas').rows};
}
// Recorder efectivo de una carga: lo capturado en el TMS; si no hay, la serie que trae la hoja de GPS (flujo de hoy)
function recorderDe_(cx, recs, g) {
  const r = recs[cx.id];
  if (r) return r;
  if (cx.recorder) return {carga: cx.id, plataforma: '', serie: cx.recorder, viaje: '', regla: 'general', sinRecorder: '', heredado: 'campo anterior'};
  if (g && g.recorder) return {carga: cx.id, plataforma: 'sensiwatch', serie: g.recorder, viaje: '', regla: 'general', sinRecorder: '', heredado: 'hoja de GPS'};
  return null;
}
function lecturasDe_(rec, cargaId, lects) {
  const refs = rec ? [rec.serie, rec.viaje].filter(Boolean).map(norm_) : [];
  return lects.filter(x => x.tipo !== 'cerrado' && (x.carga === cargaId || (x.ref && refs.indexOf(norm_(x.ref)) >= 0)));
}

/* ---------- Evaluación (sin efectos; se prueba en tms/pruebas/casos.js) ----------
   Reglas del brief, sección 5 y 6:
   - Los primeros 60 min después de la activación no cuentan. Después de la llegada se apagan las alertas.
   - Una lectura sola nunca dispara: se pide la siguiente (mínimo 2 lecturas seguidas).
   - Calor: 3 °F o más arriba del límite alto por más de 30 min → Atender. Frío: 2 °F o más abajo del bajo por más de 30 min → Atender.
   - Fuera de rango con menos desvío (2 lecturas seguidas) → Vigilar.
   - Sin lectura más de 60 min en tránsito → Vigilar; primero revisar batería y señal, no llamar al carrier.
   - Lecturas idénticas por 3 h → falla del equipo, no de la carga. */
function evaluarTemp_(rec, L, regla, ahora, enTransito, casos) {
  const out = {sem: 'apagado', estado: '', linea1: '', linea2: '', avisos: [], actual: null, min: null, max: null, fueraMin: 0, regla: regla ? regla.nombre + ' ' + regla.min + '–' + regla.max + ' °F' : ''};
  casos = casos || [];
  if (!rec) { out.estado = 'sin_captura'; out.linea1 = 'Sin recorder capturado'; return out; }
  if (rec.sinRecorder === '1') {
    out.estado = 'sin_recorder'; out.linea1 = 'Sin recorder · ' + (rec.motivo || 'sin motivo');
    out.linea2 = 'No se evalúa por temperatura: set point y foto del panel del carrier';
    if (enTransito && !casos.some(k => /panel/i.test(k.texto))) out.avisos.push({nivel: 'ambar', texto: 'Va sin recorder (' + (rec.motivo || 'sin motivo') + '): no hay temperatura', resp: 'Logística', accion: 'Pedir al carrier set point y foto del panel al salir', diag: 'sin_recorder'});
    return out;
  }
  const plat = PLATAFORMAS[rec.plataforma] || 'Plataforma por confirmar', id = rec.serie || rec.viaje || '';
  const pts = L.filter(x => x.tipo === 'lectura' && x.f !== '' && !isNaN(+x.f)).map(x => ({t: fh_(x.horaPlat) || fh_(x.horaLeida), f: +x.f, sensor: x.sensor || 'aire', lux: x.lux === '' ? null : +x.lux, bat: x.bateria === '' ? null : +x.bateria}))
    .filter(x => x.t).sort((a, b) => a.t - b.t);
  const eventos = L.filter(x => x.tipo !== 'lectura').map(x => Object.assign({}, x, {t: fh_(x.horaPlat) || fh_(x.horaLeida)})).filter(x => x.t);
  const evAct = eventos.filter(x => x.tipo === 'activacion').sort((a, b) => a.t - b.t)[0], evLleg = eventos.filter(x => x.tipo === 'llegada' || x.tipo === 'cierre').sort((a, b) => a.t - b.t)[0];
  const act = fh_(rec.activacion) || (evAct && evAct.t) || (pts[0] && pts[0].t) || null;
  const lleg = fh_(rec.llegada) || (evLleg && evLleg.t) || null;
  const desde = act ? new Date(act.getTime() + UMBRAL.graciaMin * 6e4) : null;
  const val = pts.filter(x => (!desde || x.t >= desde) && (!lleg || x.t <= lleg));
  const ult = pts[pts.length - 1], edadMin = ult ? Math.round((ahora - ult.t) / 6e4) : null;
  const sensores = [...new Set(val.map(x => x.sensor))];
  const principal = sensores.indexOf('medio') >= 0 ? 'medio' : sensores[0];
  const deS = s => val.filter(x => x.sensor === s);
  if (val.length) {
    out.min = r1_(Math.min(...val.map(x => x.f))); out.max = r1_(Math.max(...val.map(x => x.f)));
    const P = deS(principal); out.actual = r1_(P[P.length - 1].f);
    let fuera = 0;
    sensores.forEach(s => { const S = deS(s); for (let i = 0; i < S.length - 1; i++) if (S[i].f > regla.max || S[i].f < regla.min) fuera += Math.min((S[i + 1].t - S[i].t) / 6e4, 60); });
    out.fueraMin = Math.round(fuera / Math.max(sensores.length, 1));
  }
  out.linea1 = val.length ? out.actual + ' °F · mín ' + out.min + ' · máx ' + out.max + ' · ' + out.fueraMin + ' min fuera de rango' : (pts.length ? 'Sin lecturas que cuenten todavía (primera hora después de activar)' : 'Sin lecturas todavía');
  out.linea2 = plat + (id ? ' · ' + id : '') + (ult ? ' · reportando hace ' + (edadMin < 60 ? edadMin + ' min' : edadMin < 2880 ? Math.round(edadMin / 60) + ' h' : Math.round(edadMin / 1440) + ' días') : '');
  if (lleg && lleg <= ahora) { out.estado = 'llegada'; out.sem = 'gris'; out.linea2 += ' · llegó ' + Utilities.formatDate(lleg, TZ, 'dd/MM HH:mm') + ': alertas apagadas'; return out; }
  if (!pts.length) {
    out.estado = 'sin_lecturas'; out.sem = 'gris';
    if (enTransito) out.avisos.push({nivel: 'ambar', texto: 'Recorder ' + id + ' capturado y sin lecturas', resp: 'Logística', accion: rec.plataforma === 'sensiwatch' || !rec.plataforma ? 'Confirmar que el viaje esté activo y marcado como público en SensiWatch' : 'Confirmar que el viaje esté activo en la plataforma', diag: 'equipo'});
    return out;
  }
  out.estado = 'ok'; out.sem = 'verde';
  const avisoCarrier = t0 => { const k = casos.filter(x => fh_(x.fecha) >= t0); return k.length ? ', caso abierto (' + k[k.length - 1].texto.slice(0, 60) + ')' : ', sin respuesta del carrier'; };

  // Equipo: lecturas idénticas por 3 h en un sensor
  const pegado = sensores.filter(s => {
    const S = deS(s).filter(x => x.t >= new Date(ahora - UMBRAL.pegadoHoras * 36e5));
    return S.length >= 6 && (S[S.length - 1].t - S[0].t) >= (UMBRAL.pegadoHoras - 0.5) * 36e5 && S.every(x => x.f === S[0].f);
  });
  if (pegado.length) out.avisos.push({nivel: 'ambar', texto: 'Lecturas idénticas por ' + UMBRAL.pegadoHoras + ' h en ' + pegado.join(' y ') + ': sensor pegado o sin circulación de aire', resp: 'Logística', accion: 'Abrir incidencia con la plataforma o con quien activó el recorder (no se le pide nada al carrier)', diag: 'equipo'});

  // Racha actual (termina en la última lectura del sensor) que cumple la condición
  const racha = (s, cond) => { const S = deS(s); let i = S.length - 1; if (i < 0 || !cond(S[i])) return null; while (i > 0 && cond(S[i - 1])) i--; const R = S.slice(i); return {desde: R[0].t, n: R.length, min: (R[R.length - 1].t - R[0].t) / 6e4, peor: R}; };
  const temp = [];
  sensores.forEach(s => {
    if (pegado.indexOf(s) >= 0) return;
    const caliente = racha(s, x => x.f >= regla.max + UMBRAL.calorF), frio = racha(s, x => x.f <= regla.min - UMBRAL.frioF);
    const arriba = racha(s, x => x.f > regla.max), abajo = racha(s, x => x.f < regla.min);
    const sufijo = sensores.length > 1 ? ' (' + s + ')' : '';
    if (caliente && caliente.n >= 2 && caliente.min >= UMBRAL.sostenidoMin) {
      const d = r1_(Math.max(...caliente.peor.map(x => x.f)) - regla.max);
      temp.push({nivel: 'rojo', s, tipo: 'calor', texto: d + ' °F arriba del límite desde las ' + hhmm_(caliente.desde) + sufijo + avisoCarrier(caliente.desde), desde: caliente.desde});
    } else if (frio && frio.n >= 2 && frio.min >= UMBRAL.sostenidoMin) {
      const d = r1_(regla.min - Math.min(...frio.peor.map(x => x.f)));
      temp.push({nivel: 'rojo', s, tipo: 'frio', texto: d + ' °F abajo del límite desde las ' + hhmm_(frio.desde) + sufijo + avisoCarrier(frio.desde), desde: frio.desde});
    } else if (arriba && arriba.n >= 2) temp.push({nivel: 'ambar', s, tipo: 'calor', texto: 'Arriba del rango (' + r1_(arriba.peor[arriba.peor.length - 1].f) + ' °F) desde las ' + hhmm_(arriba.desde) + sufijo, desde: arriba.desde});
    else if (abajo && abajo.n >= 2) temp.push({nivel: 'ambar', s, tipo: 'frio', texto: 'Abajo del rango (' + r1_(abajo.peor[abajo.peor.length - 1].f) + ' °F) desde las ' + hhmm_(abajo.desde) + sufijo, desde: abajo.desde});
  });
  // ¿Equipo o carga? Solo puertas fuera con medio bien → puerta; los dos juntos o medio subiendo → reefer o carga
  const soloPuertas = temp.length && temp.every(x => x.s === 'puertas') && sensores.indexOf('medio') >= 0;
  temp.forEach(x => {
    const diag = soloPuertas ? 'puerta' : 'carga';
    const accion = diag === 'puerta' ? 'Vigilar la siguiente lectura; si sigue, revisar puertas y cortinas con el operador'
      : x.tipo === 'calor' ? 'Llamar al carrier: foto del panel con set point, supply y return; revisar puertas y cortinas'
      : 'Llamar al carrier: revisar set point y que el equipo vaya en continuo';
    out.avisos.push({nivel: diag === 'puerta' ? 'ambar' : x.nivel, texto: x.texto, resp: 'Logística', accion, diag});
  });
  // Luz alta (DeltaTrak) en 2 lecturas seguidas con temperatura subiendo → posible puerta o cortina mal cerrada (inferencia)
  const P = deS(principal), u2 = P.slice(-3);
  if (u2.length === 3 && u2[1].lux !== null && u2[2].lux !== null && u2[1].lux > UMBRAL.luxAlta && u2[2].lux > UMBRAL.luxAlta && u2[2].f > u2[0].f)
    out.avisos.push({nivel: 'ambar', texto: 'Luz alta con temperatura subiendo: posible puerta o cortina mal cerrada (inferido del sensor de luz)', resp: 'Logística', accion: 'Vigilar la siguiente lectura y confirmar con el operador', diag: 'puerta'});
  // Sin lectura en tránsito
  if (enTransito && edadMin > UMBRAL.sinLecturaMin) {
    const bat = [...pts].reverse().find(x => x.bat !== null);
    out.avisos.push({nivel: 'ambar', texto: 'Sin lectura del recorder hace ' + (edadMin < 120 ? edadMin + ' min' : Math.round(edadMin / 60) + ' h') + (bat ? ' · batería ' + bat.bat + ' %' : ''), resp: 'Logística', accion: 'Revisar batería y señal en la plataforma antes de llamar a nadie', diag: 'equipo'});
  }
  // Correos de alerta del proveedor (después de la primera hora y en las últimas 12 h)
  eventos.filter(x => x.tipo === 'alerta' && (!desde || x.t >= desde) && (ahora - x.t) < 12 * 36e5).slice(-1).forEach(x => {
    out.avisos.push({nivel: 'ambar', texto: 'Alerta de ' + (PLATAFORMAS[rec.plataforma] || x.fuente) + ' ' + hhmm_(x.t) + ': ' + x.texto, resp: 'Logística', accion: 'Abrir caso con viaje, sensor y hora; revisar la lectura actual', diag: 'proveedor'});
  });
  if (out.avisos.some(a => a.nivel === 'rojo')) out.sem = 'rojo'; else if (out.avisos.length) out.sem = 'ambar';
  return out;
}

/* ---------- Captura del recorder (al asignar la unidad) ---------- */
function guardarRecorder(cargaId, d, rev) {
  const u = usuario_(); requiere_(u, 'logistica');
  d = d || {};
  const sin = d.sinRecorder === true || d.sinRecorder === '1';
  const v = k => String(d[k] == null ? '' : d[k]).trim();
  const serie = v('serie').toUpperCase(), viaje = v('viaje'), liga = v('liga'), plataforma = v('plataforma'), regla = v('regla') || 'general', motivo = v('motivo');
  if (sin && !motivo) throw new Error('Escribe por qué va sin recorder');
  if (!sin && !serie && !viaje) throw new Error('Captura la serie del recorder o el número de viaje (o marca «sin recorder»)');
  if (plataforma && !PLATAFORMAS[plataforma]) throw new Error('Plataforma inválida');
  if (plataforma === 'sensiwatch' && serie && !/^[A-Z0-9]{10}$/.test(serie)) throw new Error('La serie de SensiWatch lleva 10 letras o números');
  if (liga && !/^https:\/\/[^\s]+$/.test(liga)) throw new Error('La liga debe empezar con https://');
  if (!reglasTemp_()[regla]) throw new Error('Regla de temperatura inválida');
  const r = enCandado_(() => {
    const ss = db_(), c = leer_(ss, 'cargas').rows.find(x => x.id === cargaId);
    if (!c) throw new Error('No encontré la carga ' + cargaId);
    const t = hojaTemp_(ss, 'recorders');
    let o = t.rows.find(x => x.carga === cargaId), nuevo = false;
    if (o) choque_(o, rev, 'el recorder de esta carga');
    else { o = {carga: cargaId, rev: '0'}; nuevo = true; }
    const antes = o.sinRecorder === '1' ? 'sin recorder' : [o.plataforma, o.serie, o.viaje].filter(Boolean).join(' ');
    Object.assign(o, {po: c.po, plataforma: sin ? '' : plataforma, serie: sin ? '' : serie, viaje: sin ? '' : viaje, liga: sin ? '' : liga, regla, sinRecorder: sin ? '1' : '', motivo: sin ? motivo : ''});
    if (v('activacion')) o.activacion = v('activacion').replace('T', ' ');
    subirRev_(o, u);
    if (nuevo) agregarFilas_(t, [o]); else actualizarFila_(t, o);
    const ahora = sin ? 'sin recorder (' + motivo + ')' : [PLATAFORMAS[plataforma] || 'plataforma por confirmar', serie, viaje && 'viaje ' + viaje].filter(Boolean).join(' · ');
    agregarFilas_(leer_(ss, 'bitacora'), [{fecha: ahora_(), carga: cargaId, linea: '', campo: 'recorder', viejo: antes, nuevo: ahora + (liga ? ' · con liga' : ''), autor: u.nombre}]);
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'cambio', hito: '', cuando: '', texto: 'Recorder: ' + ahora + ' · regla ' + reglasTemp_()[regla].nombre, autor: u.nombre}]);
    return {ok: true, hechos: ['Recorder guardado'], rev: o.rev};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
// Caso de temperatura: a quién se le habló, a qué hora, qué contestó y qué foto mandó
function registrarCasoTemp(cargaId, d) {
  const u = usuario_(); requiere_(u, 'logistica');
  d = d || {};
  const texto = ['Llamada a ' + (d.quien || '—'), d.hora ? 'a las ' + d.hora : '', d.respuesta ? 'contestó: ' + d.respuesta : '', d.foto ? 'foto del panel: ' + d.foto : '',
    d.tipo === 'equipo' ? '(falla del equipo)' : d.tipo === 'carga' ? '(reefer o carga)' : ''].filter(Boolean).join(' · ');
  if (!d.quien && !d.respuesta) throw new Error('Escribe a quién le hablaste o qué contestó');
  const r = enCandado_(() => {
    const ss = db_(), c = leer_(ss, 'cargas').rows.find(x => x.id === cargaId); if (!c) throw new Error('No encontré la carga');
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'temp', hito: '', cuando: d.hora || '', texto, autor: u.nombre}]);
    return {ok: true, hechos: ['Caso de temperatura registrado']};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
// Bandeja de viajes sin PO: ligar un viaje de DeltaTrak a una carga, o cerrarlo con motivo
function ligarViajeSinPO(ref, cargaId) {
  const u = usuario_(); requiere_(u, 'logistica');
  const r = enCandado_(() => {
    const ss = db_(), c = leer_(ss, 'cargas').rows.find(x => x.id === cargaId); if (!c) throw new Error('No encontré la carga');
    const t = hojaTemp_(ss, 'recorders'), o = t.rows.find(x => x.carga === cargaId);
    if (o && o.viaje && norm_(o.viaje) !== norm_(ref)) throw new Error('La carga ' + c.po + ' ya tiene el viaje ' + o.viaje + '. Cámbialo desde la carga si es otro.');
    const otro = t.rows.find(x => x.carga !== cargaId && norm_(x.viaje) === norm_(ref)); if (otro) throw new Error('Ese viaje ya está ligado a la carga ' + otro.po);
    if (o) { o.viaje = ref; o.plataforma = o.plataforma || 'deltatrak'; o.sinRecorder = ''; subirRev_(o, u); actualizarFila_(t, o); }
    else { const n = {carga: cargaId, po: c.po, plataforma: 'deltatrak', viaje: ref, regla: 'general', rev: '0'}; subirRev_(n, u); agregarFilas_(t, [n]); }
    agregarFilas_(leer_(ss, 'eventos'), [{fecha: ahora_(), carga: cargaId, po: c.po, tipo: 'cambio', hito: '', cuando: '', texto: 'Viaje DeltaTrak ' + ref + ' ligado a la carga', autor: u.nombre}]);
    return {ok: true, hechos: ['Viaje ' + ref + ' ligado a ' + c.po]};
  });
  limpiarCache_();
  return JSON.stringify(r);
}
function cerrarViajeSinPO(ref, motivo) {
  const u = usuario_(); requiere_(u, 'logistica');
  if (!String(motivo || '').trim()) throw new Error('Escribe por qué se cierra (ej. no es de Babia)');
  enCandado_(() => { const ss = db_(); agregarFilas_(hojaTemp_(ss, 'lecturas'), [{clave: 'cerrado:' + ref, ref, fuente: 'TMS', tipo: 'cerrado', horaLeida: ahora_(), texto: motivo + ' · ' + u.nombre}]); });
  limpiarCache_();
  return JSON.stringify({ok: true, hechos: ['Viaje ' + ref + ' cerrado']});
}
// Bandeja: viajes de DeltaTrak que llegaron por correo y no están ligados a ninguna carga
function viajesSinPO_(recs, lects) {
  const ligados = new Set(); Object.keys(recs).forEach(k => { [recs[k].viaje, recs[k].serie].filter(Boolean).forEach(x => ligados.add(norm_(x))); });
  const cerrados = new Set(lects.filter(x => x.tipo === 'cerrado').map(x => norm_(x.ref))), por = {};
  lects.filter(x => x.fuente === 'DeltaTrak correo' && x.ref && !x.carga).forEach(x => {
    const k = norm_(x.ref); if (ligados.has(k) || cerrados.has(k)) return;
    const o = por[k] = por[k] || {ref: x.ref, primera: x.horaPlat, ultima: x.horaPlat, alertas: 0, texto: ''};
    if (x.horaPlat < o.primera) o.primera = x.horaPlat; if (x.horaPlat >= o.ultima) { o.ultima = x.horaPlat; o.ultimoTipo = x.tipo; }
    if (x.tipo === 'alerta') o.alertas++;
    if (x.tipo === 'activacion' || !o.texto) o.texto = x.texto;
  });
  return Object.keys(por).map(k => por[k]).sort((a, b) => b.ultima.localeCompare(a.ultima));
}

/* ---------- Lectura de fuentes (disparador cada 10 min; instalarDisparador lo crea) ---------- */
function leerTemperaturas() {
  const res = {gps: 0, correos: 0, errores: []};
  enCandado_(() => {
    const ss = db_(), t = hojaTemp_(ss, 'lecturas'), ya = new Set(t.rows.map(x => x.clave)), nuevas = [];
    const add = o => { if (!ya.has(o.clave)) { ya.add(o.clave); nuevas.push(o); } };
    // 1) Hoja de GPS: temperatura que deja el robot (SensiWatch por serie)
    try {
      const gps = leerGPS_(), cargas = leer_(ss, 'cargas').rows, porPO = {};
      cargas.forEach(c => { const k = norm_(c.po); if (k) porPO[k] = c.id; });
      Object.keys(gps).forEach(po => {
        const g = gps[po]; if (g.temp === null || g.temp === undefined) return;
        const id = porPO[po] || ''; const hora = g.horaIso || ahora_();
        add({clave: 'gps:' + po + ':' + hora, carga: id, ref: g.recorder || '', fuente: 'SensiWatch (hoja de GPS)', tipo: 'lectura', sensor: 'aire', f: String(g.temp), horaPlat: hora, horaLeida: ahora_(), lat: g.lat || '', lon: g.lon || '', texto: g.recorder ? 'Recorder ' + g.recorder : ''});
        res.gps++;
      });
    } catch (e) { res.errores.push('Hoja de GPS: ' + e.message); }
    // 2) Correos de DeltaTrak / UBQ (requiere permiso de Gmail y que la cuenta del script reciba esos correos)
    try { leerCorreosUBQ_(add, res); } catch (e) { res.errores.push('Correos DeltaTrak: ' + e.message); }
    // 3) Correos «seguimiento y temperatura» que manda el robot de Instinct desde logistics@ (Copeland, SensiWatch…)
    try { leerCorreosSeguimiento_(ss, add, res); } catch (e) { res.errores.push('Correos de seguimiento: ' + e.message); }
    try { res.ubicadas = ubicarLecturas_(t); } catch (e) { res.errores.push('Ubicar lugares: ' + e.message); }
    if (nuevas.length) agregarFilas_(t, nuevas);
    // Limpieza: lecturas de más de 21 días (las alertas y cierres se quedan)
    const corte = Utilities.formatDate(new Date(Date.now() - UMBRAL.diasLecturas * 864e5), TZ, 'yyyy-MM-dd');
    const viejas = t.rows.filter(x => x.tipo === 'lectura' && String(x.horaLeida) < corte).length;
    if (viejas > 500) { t.rows = t.rows.filter(x => !(x.tipo === 'lectura' && String(x.horaLeida) < corte)); escribirTabla_(t); }
  });
  setProp_('TEMP_TS', ahora_());
  setProp_('TEMP_ERROR', res.errores.join(' · '));
  limpiarCache_();
  return JSON.stringify(res);
}
function leerCorreosUBQ_(add, res) {
  if (typeof GmailApp === 'undefined') throw new Error('Gmail no disponible');
  const hilos = GmailApp.search(prop_('TEMP_CORREO') || CORREO_UBQ_DEF, 0, 100);
  hilos.forEach(h => h.getMessages().forEach(m => {
    const o = parsearCorreoUBQ_(m.getSubject(), m.getPlainBody(), m.getDate());
    if (!o || !o.ref) return;
    const base = {carga: '', ref: o.ref, fuente: 'DeltaTrak correo', horaPlat: fhTxt_(o.cuando), horaLeida: ahora_(), texto: o.texto};
    add(Object.assign({clave: 'mail:' + m.getId(), tipo: o.tipo, sensor: o.sensor || '', f: o.f !== null ? String(o.f) : ''}, base));
    // La lectura actual del correo de alerta también cuenta como lectura
    if (o.tipo === 'alerta' && o.f !== null) add(Object.assign({clave: 'mail:' + m.getId() + ':lect', tipo: 'lectura', sensor: 'aire', f: String(o.f)}, base));
    res.correos++;
  }));
}
// Correo «Babia | PO 6383988041 | seguimiento y temperatura»: «PO 6383988041 · 31.9 · El Paso, TX», set point del BOL y tracker
function parsearCorreoSeguimiento_(asunto, cuerpo, fecha) {
  const t = String(asunto || '') + '\n' + String(cuerpo || '');
  const po = (String(asunto).match(/PO\s+([A-Z0-9-]+)/i) || t.match(/PO\s+([A-Z0-9-]+)/i) || [])[1];
  if (!po) return null;
  const pre = t.match(/PO\s+[A-Z0-9-]+\s*·\s*(-?\d+(?:\.\d+)?)\s*(?:°\s*F)?\s*·\s*([^·\n]+?)(?:\s+Babia\b|\s*·|\n|$)/i);
  const temp = pre ? +pre[1] : (t.match(/TEMPERATURA\s*(-?\d+(?:\.\d+)?)\s*°?\s*F/i) || [])[1];
  const sp = (t.match(/set point\s*(-?\d+(?:\.\d+)?)\s*°?\s*F/i) || [])[1];
  const trk = (t.match(/tracker\s+([A-Z0-9-]{6,})/i) || [])[1] || '';
  const plat = /copeland/i.test(t) ? 'copeland' : /sensiwatch|sensitech/i.test(t) ? 'sensiwatch' : /deltatrak|ubq/i.test(t) ? 'deltatrak' : '';
  // Coordenadas si el robot las manda («30.71,-101.20»); si no, se ubica por el nombre del lugar
  const co = t.match(/(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{2,3}\.\d{2,})/);
  let lugar = pre ? pre[2].trim() : (t.match(/(?:ubicaci[oó]n|lugar|location)\s*[:·]\s*([^\n·]+)/i) || [])[1] || '';
  lugar = lugar.replace(/(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{2,3}\.\d{2,})/, '').replace(/\s*·\s*$/, '').replace(/°\s*F/i, '').trim();
  return {po, f: temp === undefined || temp === null || temp === '' ? null : +temp, lugar, lat: co ? +co[1] : null, lon: co ? +co[2] : null, setPoint: sp ? +sp : null, tracker: trk.toUpperCase(), plataforma: plat, cuando: fecha || new Date()};
}
// Convierte «Ozona, TX» en coordenadas (servicio de mapas de Google). Se guarda para no repetir la consulta.
function geocodificar_(lugar) {
  lugar = String(lugar || '').trim();
  if (!lugar || lugar.length < 3) return null;
  const k = 'GEO|' + lugar.toUpperCase().slice(0, 80), P = PropertiesService.getScriptProperties(), ya = P.getProperty(k);
  if (ya) { if (ya === 'x') return null; const [a, b] = ya.split(','); return {lat: +a, lon: +b}; }
  try {
    if (typeof Maps === 'undefined') return null;
    const r = Maps.newGeocoder().geocode(lugar), g = r && r.results && r.results[0];
    if (!g) { P.setProperty(k, 'x'); return null; }
    const ll = g.geometry.location, v = {lat: Math.round(ll.lat * 100) / 100, lon: Math.round(ll.lng * 100) / 100};
    P.setProperty(k, v.lat + ',' + v.lon); return v;
  } catch (e) { return null; }
}
// Lecturas viejas del robot que llegaron sin ubicación: se ubican por el lugar (hasta 25 por vuelta)
function ubicarLecturas_(t) {
  let n = 0;
  t.rows.filter(x => /robot de seguimiento/i.test(x.fuente) && !x.lat && x.texto).slice(-25).forEach(x => {
    const lugar = String(x.texto).split(' · ')[0];
    if (/set point|tracker/i.test(lugar)) return;
    const pos = geocodificar_(lugar); if (!pos) return;
    x.lat = String(pos.lat); x.lon = String(pos.lon); actualizarFila_(t, x); n++;
  });
  return n;
}
function leerCorreosSeguimiento_(ss, add, res) {
  if (typeof GmailApp === 'undefined') throw new Error('Gmail no disponible');
  const porPO = {}; leer_(ss, 'cargas').rows.forEach(c => { const k = norm_(c.po); if (k) porPO[k] = c; });
  const tr = hojaTemp_(ss, 'recorders'), conRec = new Set(tr.rows.map(r => r.carga)), nuevosRec = [];
  GmailApp.search(prop_('SEG_CORREO') || CORREO_SEG_DEF, 0, 100).forEach(h => h.getMessages().forEach(m => {
    const o = parsearCorreoSeguimiento_(m.getSubject(), m.getPlainBody(), m.getDate());
    if (!o || o.f === null) return;
    const c = porPO[norm_(o.po)];
    const pos = o.lat !== null ? {lat: o.lat, lon: o.lon} : geocodificar_(o.lugar);
    add({clave: 'seg:' + m.getId(), carga: c ? c.id : '', ref: o.tracker || o.po, fuente: 'Robot de seguimiento (correo)', tipo: 'lectura', sensor: 'aire', f: String(o.f),
      horaPlat: fhTxt_(o.cuando), horaLeida: ahora_(), lat: pos ? String(pos.lat) : '', lon: pos ? String(pos.lon) : '', texto: [o.lugar, o.setPoint !== null ? 'set point ' + o.setPoint + ' °F (BOL)' : '', o.tracker ? 'tracker ' + o.tracker : ''].filter(Boolean).join(' · ')});
    // Si la carga aún no tiene recorder en el TMS, se toma el del correo (plataforma y tracker)
    if (c && o.tracker && !conRec.has(c.id)) {
      conRec.add(c.id);
      nuevosRec.push({carga: c.id, po: c.po, plataforma: o.plataforma, serie: o.tracker, regla: 'general', rev: '1', actualizado: ahora_(), por: 'robot de seguimiento'});
    }
    res.seguimiento = (res.seguimiento || 0) + 1;
  }));
  if (nuevosRec.length) agregarFilas_(tr, nuevosRec);
}

// Asuntos de UBQ: «Device Activation», «High Critical Triggered», «Shipment Arrived», «Shipment Completed | Alarm Status: …»
function parsearCorreoUBQ_(asunto, cuerpo, fecha) {
  const s = String(asunto || ''), b = String(cuerpo || '').replace(/\r/g, ''), todo = s + '\n' + b;
  const tipo = /activat/i.test(s) ? 'activacion' : /triggered|alert|alarm(?!\s*status)/i.test(s) && !/completed|arrived/i.test(s) ? 'alerta' : /arrived/i.test(s) ? 'llegada' : /completed/i.test(s) ? 'cierre' : '';
  if (!tipo) return null;
  const m1 = todo.match(/(?:shipment|trip)\s*(?:id|no\.?|number|#)\s*[:#]?\s*([A-Z0-9-]{6,20})/i) || todo.match(/\b(\d{12})\b/);
  const serie = (todo.match(/(?:device|serial|logger)\s*(?:id|no\.?|number|#|s\/n)\s*[:#]?\s*([A-Z0-9-]{6,20})/i) || [])[1] || '';
  const al = todo.match(/((?:Temperature|Temp)\s*\d*)[^.\n]*?has been\s+(above|below)\s+(-?\d+(?:\.\d+)?)\s*°?\s*([CF])\s*for more than\s*(\d+)\s*min/i);
  const cur = todo.match(/Current reading is\s*(-?\d+(?:\.\d+)?)\s*°?\s*([CF])/i);
  const aF = (v, u) => u.toUpperCase() === 'C' ? cAF_(+v) : r1_(+v);
  const f = cur ? aF(cur[1], cur[2]) : null;
  const campo = n => ((b.match(new RegExp(n + '\\s*:\\s*([^\\n]+)', 'i')) || [])[1] || '').trim().slice(0, 60);
  let texto = '';
  if (al) texto = al[1].trim() + ' ' + (al[2].toLowerCase() === 'above' ? 'arriba de ' : 'abajo de ') + aF(al[3], al[4]) + ' °F por más de ' + al[5] + ' min' + (f !== null ? ' · lectura ' + f + ' °F' : '');
  else texto = {activacion: 'Activación', llegada: 'Llegó a destino', cierre: 'Viaje cerrado', alerta: 'Alerta'}[tipo] + (/critical/i.test(s) ? ' · crítica' : '');
  const extra = ['Shipper', 'Receiver', 'Carrier'].map(n => { const v = campo(n); return v ? n + ' ' + v : ''; }).filter(Boolean).join(' · ');
  if (extra && tipo !== 'alerta') texto += ' · ' + extra;
  return {tipo, ref: m1 ? m1[1] : serie, serie, sensor: al ? al[1].trim() : '', f, texto, cuando: fecha || new Date()};
}

/* ---------- Detalle (gráfica, tabla de lecturas, casos y liga) ---------- */
function detalleTemp(cargaId) {
  const u = usuario_(); requiere_(u);
  const ss = db_(), T = leerTemp_(ss), cx = leer_(ss, 'cargas').rows.find(x => x.id === cargaId) || {id: cargaId};
  let g = null; try { g = gpsDe_(leerGPS_(), cx.po); } catch (e) {}
  const rec = recorderDe_(cx, T.recs, g), L = lecturasDe_(rec, cargaId, T.lects);
  const lect = L.filter(x => x.tipo === 'lectura').sort((a, b) => String(a.horaPlat).localeCompare(String(b.horaPlat)));
  const ev = L.filter(x => x.tipo !== 'lectura').map(x => ({tipo: x.tipo, hora: x.horaPlat, texto: x.texto}));
  const casos = leer_(ss, 'eventos').rows.filter(e => e.carga === cargaId && e.tipo === 'temp').reverse().map(e => ({fecha: e.fecha, texto: e.texto, autor: e.autor}));
  const regla = reglasTemp_()[(rec && rec.regla) || 'general'];
  return JSON.stringify({
    rec: rec ? {plataforma: rec.plataforma || '', serie: rec.serie || '', viaje: rec.viaje || '', regla: rec.regla || 'general', sinRecorder: rec.sinRecorder || '', motivo: rec.motivo || '',
      activacion: rec.activacion || '', llegada: rec.llegada || '', rev: +(rec.rev || 0), heredado: rec.heredado || '', liga: u.p.logistica ? (rec.liga || '') : (rec.liga ? '(solo Logística)' : '')} : null,
    regla, reglas: reglasTemp_(), plataformas: PLATAFORMAS,
    puntos: lect.slice(-600).map(x => ({t: x.horaPlat, f: +x.f, s: x.sensor || 'aire'})),
    tabla: lect.slice(-120).reverse().map(x => ({plat: x.horaPlat, leida: x.horaLeida, f: x.f, sensor: x.sensor, fuente: x.fuente, bat: x.bateria, lux: x.lux})),
    eventos: ev, casos});
}
