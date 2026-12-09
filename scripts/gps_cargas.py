"""Lee la hoja 'Babia · GPS de cargas' (PO + link de GPS), consulta la ubicación de cada
camión y guarda data/cargas.json SIN las ligas de GPS (solo posición aproximada)."""
import csv, io, json, os, re, time, datetime, urllib.request, urllib.parse, http.cookiejar

SHEET = os.environ.get('GPS_SHEET_ID', '').strip()
EMB = 'https://script.google.com/macros/s/AKfycby6pbviEXMOm7_FRgy2s1gH5t--Hee2uJfMqeZkW1W1SDGUvESX32yjix0drLXMsTxVTA/exec'
OUT = 'data/cargas.json'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'}
DEC = 2   # decimales de la posición publicada (~1 km)


def get(url, opener=None, timeout=40):
    op = opener or urllib.request.build_opener()
    return op.open(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def hoja():
    if not SHEET:
        raise SystemExit('Falta el secreto GPS_SHEET_ID')
    txt = get(f'https://docs.google.com/spreadsheets/d/{SHEET}/export?format=csv').decode('utf-8-sig')
    rows = list(csv.reader(io.StringIO(txt)))
    out = []
    for r in rows[1:]:
        r = (r + ['', '', '', ''])[:4]
        po, link, unidad, _ = [x.strip() for x in r]
        if link.startswith('http'):
            out.append({'po': po, 'link': link, 'unidad': unidad})
    return out


def embarques():
    try:
        j = json.loads(get(EMB, timeout=60))
        rows = j if isinstance(j, list) else j.get('rows', [])
        return {str(e.get('id', '')).strip().upper(): e for e in rows if e.get('id')}
    except Exception as e:
        print('No se pudo leer la hoja de embarques:', e)
        return {}


def tracksolid(link):
    u = urllib.parse.urlparse(link)
    base = f'{u.scheme}://{u.netloc}'
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    get(link, op)  # abre la sesión del enlace compartido
    j = json.loads(get(f'{base}/api/share?method=getTraceDevicePoint&ver=2&cTimeZones=360&_={int(time.time()*1000)}', op))
    d = (j or {}).get('data') or {}
    g = d.get('gps') or {}
    if not g.get('latitude'):
        raise ValueError('el enlace no regresó ubicación (¿expiró?)')
    lat, lon = float(g['latitude']), float(g['longitude'])
    lugar = ''
    try:
        a = get(f'{base}/getAddress?lat={lat}&lng={lon}&mapType=googleMap&language=es&type=1', op, 20).decode('utf-8', 'ignore')
        try:
            a = json.loads(a)
            a = a.get('data') or a.get('msg') or a.get('address') or '' if isinstance(a, dict) else a
        except Exception:
            pass
        lugar = re.sub(r'\s+', ' ', str(a)).strip()[:160]
    except Exception:
        pass
    return {'lat': lat, 'lon': lon, 'vel': float(d.get('speedKm') or g.get('gpsSpeed') or 0), 'dir': float(g.get('direction') or 0),
            'gpsTime': g.get('gpsTime') or g.get('gateTime') or '', 'stopTime': g.get('stopTime') or '', 'lugar': lugar}


PROVEEDORES = [(re.compile(r'tracksolid', re.I), 'Tracksolid', tracksolid)]


def solo_ciudad(lugar):
    # "Calle..., Villagrán, Guanajuato, 38260, México" -> "Villagrán, Guanajuato"
    quitar = ('méxico', 'mexico', 'usa', 'estados unidos', 'united states', 'mex.')
    p = [x.strip() for x in lugar.split(',') if x.strip() and not re.search(r'\d{4,6}', x) and x.strip().lower() not in quitar]
    return ', '.join(p[-2:])


def main():
    filas, emb = hoja(), embarques()
    out = []
    for f in filas:
        e = emb.get(f['po'].upper(), {}) if f['po'] else {}
        if re.search(r'entregad', str(e.get('estatus', '')), re.I):
            continue
        item = {'po': f['po'], 'unidad': f['unidad'], 'cliente': e.get('cliente', ''), 'origen': e.get('origen', ''), 'destino': e.get('destino', ''),
                'transportista': e.get('transportista', ''), 'estatus': e.get('estatus', ''), 'producto': e.get('producto', ''), 'ok': False}
        prov = next((p for p in PROVEEDORES if p[0].search(f['link'])), None)
        if not prov:
            item['err'] = 'Este GPS todavía no es compatible'
            out.append(item)
            continue
        item['proveedor'] = prov[1]
        try:
            g = prov[2](f['link'])
            item.update({'ok': True, 'lat': round(g['lat'], DEC), 'lon': round(g['lon'], DEC), 'vel': g['vel'], 'dir': g['dir'],
                         'gpsTime': g['gpsTime'], 'stopTime': g['stopTime'], 'lugar': solo_ciudad(g['lugar'])})
        except Exception as ex:
            item['err'] = f'No se pudo leer el GPS: {ex}'[:140]
        out.append(item)
        print(item['po'] or item['unidad'], '|', item.get('lugar') or item.get('err'), '|', item.get('vel'), 'km/h |', item.get('gpsTime'))
    os.makedirs('data', exist_ok=True)
    json.dump({'actualizado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'cargas': out},
              open(OUT, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
