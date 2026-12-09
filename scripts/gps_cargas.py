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


NAV = {'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
       'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8', 'Upgrade-Insecure-Requests': '1',
       'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-User': '?1'}
XHR = {'Accept': 'application/json, text/javascript, */*; q=0.01', 'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8',
       'X-Requested-With': 'XMLHttpRequest', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin'}
RES = ['/resource/js/map.js?v=1', '/resource/js/jquery-1.8.3.min.js', '/resource/js/dateUtil.js']


def tracksolid(link, modo=None):
    modo = modo or os.environ.get('GPS_MODO', 'full')
    base = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(link))
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    get(link, op, headers=NAV if modo != 'simple' else None)  # abre la sesión del enlace compartido
    if modo in ('full', 'res'):
        for r in RES:
            try: get(base + r, op, headers={'Referer': link})
            except Exception: pass
        time.sleep(1.5)
    if os.environ.get('GPS_DEBUG'):
        print('  cookies:', [c.name for c in jar])
    j = json.loads(get(f'{base}/api/share?method=getTraceDevicePoint&ver=2&cTimeZones=360&_={int(time.time()*1000)}', op,
                       headers={**XHR, 'Referer': link}))
    if os.environ.get('GPS_DEBUG'):
        print('  resp:', str(j)[:90])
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
            if os.environ.get('GPS_DEBUG'):
                for m in ('simple', 'nav', 'full'):
                    print('modo', m)
                    try: tracksolid(it['link'], m)
                    except Exception as ex: print('  ', ex)
            pos[it['id']] = tracksolid(it['link'])
        except Exception as ex:
            pos[it['id']] = {'err': str(ex)[:120]}
        print(it['id'], pos[it['id']].get('err') or 'ok')
    os.makedirs('data', exist_ok=True)
    json.dump({'actualizado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'pos': pos},
              open(OUT, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
