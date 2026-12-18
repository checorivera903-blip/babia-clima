// Simulador mínimo de Apps Script (Sheets, Properties, Lock, Cache, Session, Utilities) para probar Code.gs + Base.gs con datos de prueba.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
class Hoja {
  constructor(nombre, datos) { this.n = nombre; this.d = datos || []; this.bg = null; }
  getName() { return this.n; } setName(n) { this.n = n; return this; }
  getLastRow() { let n = this.d.length; while (n > 0 && !(this.d[n - 1] || []).some(x => x !== '' && x != null)) n--; return n; }
  getMaxRows() { return 1e6; } insertRowsAfter() {} setFrozenRows() {}
  getDataRange() {
    const s = this, w = Math.max(1, ...s.d.map(r => r.length)), filas = s.d.slice(0, Math.max(s.getLastRow(), 1)).map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x; });
    return {getValues: () => filas.map(r => r.slice()), getDisplayValues: () => filas.map(r => r.map(v => v == null ? '' : String(v))),
      getBackgrounds: () => filas.map((r, i) => r.map(() => (s.bg && s.bg[i]) || '#ffffff'))};
  }
  getRange(r, c, nr, nc) {
    const s = this; if (typeof r === 'string') return {setNumberFormat() { return this; }};
    return {setNumberFormat() { return this; }, setFontWeight() { return this; },
      setValues(v) { v.forEach((row, i) => { while (s.d.length < r + i) s.d.push([]); row.forEach((x, j) => s.d[r - 1 + i][c - 1 + j] = x); }); return this; },
      clearContent() { for (let i = 0; i < nr; i++) if (s.d[r - 1 + i]) for (let j = 0; j < nc; j++) s.d[r - 1 + i][c - 1 + j] = ''; return this; }};
  }
  appendRow(r) { this.d.splice(this.getLastRow(), 0, r); }
}
class Libro {
  constructor(id, hojas) { this.id = id; this.hojas = hojas || [new Hoja('Hoja 1')]; }
  getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getSheets() { return this.hojas; } getSheetByName(n) { return this.hojas.find(h => h.n === n) || null; }
  insertSheet(n) { const h = new Hoja(n); this.hojas.push(h); return h; }
  copy(nombre) { const l = new Libro('copia-' + this.id, this.hojas.map(h => new Hoja(h.n, JSON.parse(JSON.stringify(h.d))))); MUNDO.libros[l.id] = l; return l; }
}
const MUNDO = {libros: {}, props: {}, cache: {}, usuario: 'dueno@test', dueno: 'dueno@test', ahora: new Date(2026, 11, 13, 10, 0), creados: 0};
function cargar(ctx) {
  const props = MUNDO.props;
  Object.assign(ctx, {
    SpreadsheetApp: {create: n => { const l = new Libro('db' + (++MUNDO.creados)); MUNDO.libros[l.id] = l; return l; }, openById: id => { if (!MUNDO.libros[id]) throw new Error('no existe ' + id); return MUNDO.libros[id]; }},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] == null ? null : props[k], setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; }})},
    LockService: {getScriptLock: () => ({tryLock: () => true, waitLock: () => {}, releaseLock: () => {}})},
    Session: {getActiveUser: () => ({getEmail: () => MUNDO.usuario}), getEffectiveUser: () => ({getEmail: () => MUNDO.dueno})},
    CacheService: {getScriptCache: () => ({get: k => MUNDO.cache[k], put: (k, v) => { MUNDO.cache[k] = v; }, remove: k => { delete MUNDO.cache[k]; }})},
    ScriptApp: {getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({timeBased: () => ({everyMinutes: () => ({create: () => ({})})})})},
    Maps: {newGeocoder: () => ({geocode: q => { const t = {'PHARR, TX': [26.19, -98.18], 'OZONA, TX': [30.71, -101.2]}[String(q).toUpperCase()]; MUNDO.geo = (MUNDO.geo || 0) + 1; return {results: t ? [{geometry: {location: {lat: t[0], lng: t[1]}}}] : []}; }})},
    HtmlService: {}, GmailApp: {search: () => (MUNDO.correos || []).map(m => ({getMessages: () => [{getId: () => m.id, getSubject: () => m.asunto, getPlainBody: () => m.cuerpo, getDate: () => m.fecha, getFrom: () => m.de || 'carrier@ejemplo.test', getAttachments: () => (m.adjuntos || []).map(a => ({getName: () => a.nombre, getDataAsString: () => a.texto || '', copyBlob: () => a}))}]}))},
    DriveApp: {getFolderById: id => MUNDO.carpeta, getFoldersByName: () => ({hasNext: () => false}), createFolder: n => (MUNDO.carpeta = {getId: () => 'carpeta1', archivos: [], createFile(b) { const f = {nombre: '', setName(n) { f.nombre = n; return f; }, setSharing() {}, getUrl: () => 'https://drive.test/' + this.archivos.length}; this.archivos.push(f); return f; }}), Access: {DOMAIN_WITH_LINK: 1}, Permission: {VIEW: 1}}, console: {log() {}, warn() {}, error() {}},
    Utilities: {
      formatDate: (d, tz, f) => { const p = n => String(n).padStart(2, '0'), y = d.getFullYear(), M = p(d.getMonth() + 1), D = p(d.getDate()), h = p(d.getHours()), m = p(d.getMinutes()), s = p(d.getSeconds());
        return f.replace("'T'", 'T').replace('yyyy', y).replace('MM', M).replace('dd', D).replace('HH', h).replace('mm', m).replace('ss', s); },
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: {SHA_256: 'sha256'}, Charset: {UTF_8: 'utf8'}, computeDigest: (a, t) => crypto.createHash('sha256').update(String(t)).digest(),
      newBlob: s => ({getBytes: () => Buffer.from(s), getDataAsString: () => String(s)}), gzip: b => ({getBytes: () => zlib.gzipSync(b.getBytes())}),
      base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => Buffer.from(s, 'base64'), newBlob: (b, m, n) => ({bytes: b, mime: m, nombre: n}), ungzip: b => ({getDataAsString: () => zlib.gunzipSync(b.getBytes()).toString()})}
  });
  const Real = Date;
  ctx.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(MUNDO.ahora.getTime()); } static now() { return MUNDO.ahora.getTime(); } };
  const src = ['Code.gs', 'Base.gs', 'Temp.gs', 'Facturas.gs'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const vm = require('vm'); vm.createContext(ctx); vm.runInContext(src, ctx);
  return ctx;
}
module.exports = {MUNDO, Hoja, Libro, cargar};
