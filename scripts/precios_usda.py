"""Baja el reporte diario de USDA 'National Shipping Point Trends' (FVWTRDS)
y guarda en data/precios.json los precios de los productos de Babia.
Fuente pública: https://www.ams.usda.gov/mnreports/fvwtrds.pdf (sin clave)."""
import io, json, os, re, sys, datetime, urllib.request
from pypdf import PdfReader

URLS = ['https://www.ams.usda.gov/mnreports/fvwtrds.pdf', 'https://ams.prod.usda.gov/mnreports/fvwtrds.pdf']
PRODUCTOS = {  # nombre de sección en el reporte -> clave
    'BROCCOLI': 'brocoli', 'LETTUCE': 'lechuga', 'CAULIFLOWER': 'coliflor', 'CELERY': 'apio', 'CABBAGE': 'repollo', 'CARROTS': 'zanahoria',
    'LETTUCE, ICEBERG': 'lechuga', 'LETTUCE ICEBERG': 'lechuga', 'ICEBERG LETTUCE': 'lechuga',
    'LETTUCE, ROMAINE': 'romana', 'LETTUCE ROMAINE': 'romana', 'ROMAINE': 'romana',
    'LETTUCE, GREEN LEAF': 'hoja_verde', 'LETTUCE, RED LEAF': 'hoja_roja', 'LETTUCE, BOSTON': 'boston'}
OUT = 'data/precios.json'

UA = {'User-Agent': 'Mozilla/5.0 (babia-clima; +https://checorivera903-blip.github.io/babia-clima/)'}

def ultimo():
    # La página del reporte tiene la liga al PDF más reciente (ruta con fecha)
    for intento in range(1):
      try:
        html = urllib.request.urlopen(urllib.request.Request('https://mymarketnews.ams.usda.gov/viewReport/1662', headers=UA), timeout=40).read().decode('utf-8', 'ignore')
        m = re.search(r'href="(/filerepo/[^"]+\.pdf)"[^>]*>\s*Latest Report', html) or re.search(r'href="(/filerepo/sites/default/files/1662/[^"]+\.pdf)"', html)
        if m: return 'https://mymarketnews.ams.usda.gov' + m.group(1)
        break
      except Exception as e:
        print('No se pudo leer la página del reporte (intento', intento + 1, '):', e)
    return None

def bajar():
    last = None
    u0 = ultimo()
    if u0: print('Reporte más reciente:', u0)
    for u in ([u0] if u0 else []) + URLS:
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (babia-clima; +https://checorivera903-blip.github.io/babia-clima/)'})
            return urllib.request.urlopen(req, timeout=60).read()
        except Exception as e:
            last = e
    raise SystemExit(f'No se pudo bajar el reporte: {last}')

RUIDO = re.compile(r'^(NATIONAL SHIPPING POINT TRENDS|Agricultural Marketing Service|Specialty Crops Market News|Page \d+.*|Email us.*|https?://\S+|Source:|mailto:\S+|[A-Z][a-z]+ +\d{1,2}, +\d{4})$')

def texto(pdf):
    r = PdfReader(io.BytesIO(pdf))
    lines = []
    for p in r.pages:
        for ln in (p.extract_text() or '').splitlines():
            ln = ln.strip()
            if ln and not RUIDO.match(ln):
                lines.append(ln)
    return ' '.join(lines)

def fecha(t):
    ds = []
    for m in re.finditer(r'(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? (\w+ \d{1,2}, \d{4})', t):
        try: ds.append(datetime.datetime.strptime(m.group(1), '%B %d, %Y').date())
        except Exception: pass
    if ds: return max(ds).isoformat()
    m = re.search(r'Prices? for \w+,? (\w+ \d{1,2}, \d{4})', t) or re.search(r'(\w+ \d{1,2}, \d{4}) compared', t)
    if m:
        try: return datetime.datetime.strptime(m.group(1), '%B %d, %Y').date().isoformat()
        except Exception: pass
    return datetime.date.today().isoformat()

HDR = re.compile(r'((?:[A-Z][A-Z\.\-/&]*)(?:[ ,]+[A-Z][A-Z\.\-/&]*)*)(?: \d{4} CROP)? (Shipments|Crossings|Imports|Movement)\s+([\d\*]+-[\d\*]+-[\d\*]+|light|moderate|heavy)?\s*---')

def precio_central(cuerpo):
    m = re.search(r'mostly (\d+\.\d\d)(?:-(\d+\.\d\d))?', cuerpo) or re.search(r'(\d+\.\d\d)-(\d+\.\d\d)', cuerpo) or re.search(r'(\d+\.\d\d)', cuerpo)
    if not m: return None
    a = float(m.group(1)); b = float(m.group(2)) if m.lastindex and m.lastindex >= 2 and m.group(2) else a
    return round((a + b) / 2, 2)

TODAS = set()

def secciones(t):
    out = {}
    partes = re.split(r'---([A-Z][A-Z ,\-]+?)(?= [A-Z][A-Z]+ |\s+[A-Z]{3,})', t)
    # partes: [antes, nombre1, cuerpo1, nombre2, cuerpo2, ...]
    for i in range(1, len(partes) - 1, 2):
        nombre = re.sub(r'\s+', ' ', partes[i].strip().rstrip(','))
        TODAS.add(nombre)
        clave = PRODUCTOS.get(nombre)
        if not clave: continue
        cuerpo = partes[i + 1]
        heads = list(HDR.finditer(cuerpo))
        items = []
        for j, h in enumerate(heads):
            fin = heads[j + 1].start() if j + 1 < len(heads) else len(cuerpo)
            body = cuerpo[h.end():fin].strip()
            origen = h.group(1).replace('FVWTRDS ', '').strip(' ,')
            ck = clave
            if clave == 'lechuga':
                for pref, sub in (('ICEBERG', 'lechuga'), ('ROMAINE', 'romana'), ('GREEN LEAF', 'hoja_verde'), ('RED LEAF', 'hoja_roja'), ('BOSTON', 'boston')):
                    if origen.startswith(pref + ' '): ck, origen = sub, origen[len(pref):].strip(); break
                else: ck = getattr(secciones, 'ult', 'lechuga')
                secciones.ult = ck
            tr = re.search(r'Trading ([A-Za-z ,]+?)\.', body)
            pr = re.search(r'Prices? ([A-Za-z ,]+?)\.', body)
            det = body
            if pr: det = body[pr.end():]
            det = re.split(r'Quality|\(\* revised\)|Movement expected', det)[0].strip(' .')
            out.setdefault(ck, []).append({'origen': origen, 'mov': h.group(3) or '', 'trading': tr.group(1).strip() if tr else '',
                          'precios': pr.group(1).strip() if pr else '', 'detalle': det[:260], 'central': precio_central(det)})
    return out

def main():
    t = texto(bajar())
    f = fecha(t)
    sec = secciones(t)
    if not sec:
        print('No se encontraron productos; el formato del reporte pudo cambiar.'); print(t[:1500]); sys.exit(1)
    try: prev = json.load(open(OUT))
    except Exception: prev = {'historial': {}}
    hist = prev.get('historial', {})
    for k, items in sec.items():
        for it in items:
            if it['central'] is None: continue
            key = f"{k}|{it['origen']}"
            h = [x for x in hist.get(key, []) if x[0] != f]
            h.append([f, it['central']]); hist[key] = sorted(h)[-40:]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({'fecha': f, 'actualizado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
               'fuente': 'USDA AMS Specialty Crops Market News · National Shipping Point Trends (FVWTRDS)',
               'productos': sec, 'historial': hist}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print('Secciones del reporte:', sorted(TODAS))
    print(f, {k: len(v) for k, v in sec.items()})
    for k, v in sec.items():
        for it in v[:6]: print(k, '|', it['origen'], '|', it['trading'], '|', it['precios'], '|', it['central'], '|', it['detalle'][:140])

if __name__ == '__main__':
    main()
