"""Robot de GPS de cargas.
Pide a la hoja «Babia · GPS de cargas» (Apps Script, con clave) las ligas activas, lee cada GPS
y guarda data/gps.json SIN ligas ni PO: solo un id corto, la posición aproximada y la hora.
La hoja toma esos datos cada 10 min para llenar «Dónde va», el semáforo y los avisos."""
import json, os, time, datetime, urllib.request, urllib.parse, http.cookiejar

API = os.environ.get('GPS_URL', '').strip()  # liga /exec de la hoja con ?k=clave (secreto de GitHub)
OUT = 'data/gps.json'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'}
DEC = 2  # ~1 km


def get(url, opener=None, timeout=40, headers=None):
    op = opener or urllib.request.build_opener()
    return op.open(urllib.request.Request(url, headers={**UA, **(headers or {})}), timeout=timeout).read()


def tracksolid(link):
    base = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(link))
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    get(link, op)  # abre la sesión del enlace compartido
    j = json.loads(get(f'{base}/api/share?method=getTraceDevicePoint&ver=2&cTimeZones=360&_={int(time.time()*1000)}', op,
                       headers={'Referer': link, 'X-Requested-With': 'XMLHttpRequest'}))
    d = (j or {}).get('data') or {}
    g = d.get('gps') or {}
    if not g.get('latitude'):
        raise ValueError('la liga no regresó ubicación (puede que ya caducó)')
    return {'lat': round(float(g['latitude']), DEC), 'lon': round(float(g['longitude']), DEC),
            'vel': float(d.get('speedKm') or g.get('gpsSpeed') or 0),
            'gpsTime': g.get('gpsTime') or g.get('gateTime') or '', 'stopTime': g.get('stopTime') or ''}


def main():
    if not API:
        print('Falta el secreto GPS_URL; no hay nada que leer todavía.')
        return
    links = json.loads(get(API, timeout=60)).get('links', [])
    pos = {}
    for it in links:
        try:
            if 'tracksolid' not in it['link']:
                raise ValueError('este tipo de GPS todavía no es compatible')
            pos[it['id']] = tracksolid(it['link'])
        except Exception as ex:
            pos[it['id']] = {'err': str(ex)[:120]}
        print(it['id'], pos[it['id']].get('err') or 'ok')
    os.makedirs('data', exist_ok=True)
    json.dump({'actualizado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'pos': pos},
              open(OUT, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
