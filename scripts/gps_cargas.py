"""Robot de GPS de cargas.
Pide a la hoja «Babia · GPS de cargas» (Apps Script, con clave) las ligas activas, lee cada GPS
y guarda data/gps.json SIN ligas ni PO: solo un id corto, la posición aproximada y la hora.
La hoja toma esos datos cada 10 min para llenar «Dónde va», el semáforo y los avisos."""
import json, math, os, re, time, datetime, urllib.request, urllib.parse, http.cookiejar
from zoneinfo import ZoneInfo
MTY = ZoneInfo('America/Monterrey')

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


def _km(a_lat, a_lon, b_lat, b_lon):
    """Distancia en km entre dos lecturas (haversine). Sirve para saber si de verdad se movió."""
    try:
        r = 6371.0
        p1, p2 = math.radians(float(a_lat)), math.radians(float(b_lat))
        dp = p2 - p1
        dl = math.radians(float(b_lon) - float(a_lon))
        h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        return 2 * r * math.asin(min(1.0, math.sqrt(h)))
    except Exception:
        return None


def tracksolid(link, modo=None):
    """Liga de Tracksolid Pro / Jimi: https://<host>//api/share?...&deviceIMEI=<imei>

    El visor web NO lee la posición en /api/share?method=getTraceDevicePoint (ese endpoint
    responde siempre 12001 TS.Share.error). Lee en GET /getStatus con el IMEI de la liga.
    Verificado 2026-12-09 contra us.tracksolidpro.com con una liga viva."""
    u = urllib.parse.urlparse(link)
    base = '{0.scheme}://{0.netloc}'.format(u)
    qs = urllib.parse.parse_qs(u.query)
    imei = (qs.get('deviceIMEI') or qs.get('imei') or [''])[0].strip()
    if not imei:
        raise ValueError('la liga de Tracksolid no trae deviceIMEI')
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    try:
        get(link, op, headers=NAV)  # abre la sesión de compartir, igual que el navegador
    except Exception:
        pass
    off = datetime.datetime.now(MTY).utcoffset() or datetime.timedelta(0)
    minutos = int(off.total_seconds()) // 60
    ctime = 'GMT{0}{1:02d}:{2:02d}'.format('+' if minutos >= 0 else '-', abs(minutos) // 60, abs(minutos) % 60)
    q = urllib.parse.urlencode({'imei': imei, 'isShare': '1', 'ctimezone': ctime})
    j = {}
    for intento in range(3):
        j = json.loads(get('{0}/getStatus?{1}&_={2}'.format(base, q, int(time.time() * 1000)), op,
                           headers={**XHR, 'Referer': link}))
        if os.environ.get('GPS_DEBUG'):
            print('  resp:', str(j)[:120])
        code = j.get('code')
        if code == 0:
            break
        if code == 20229:  # demasiadas peticiones: esperar y reintentar
            time.sleep(30 * (intento + 1))
            continue
        if code == 103:
            raise ValueError('el IMEI {0} no existe en Tracksolid'.format(imei))
        raise ValueError('Tracksolid {0}: {1}'.format(code, str(j.get('msg'))[:60]))
    d = (j or {}).get('data') or {}
    g = d.get('gps') or {}
    if g.get('latitude') is None:
        raise ValueError('la liga no regresó ubicación (puede que ya caducó)')
    return {'lat': round(float(g['latitude']), DEC), 'lon': round(float(g['longitude']), DEC),
            'vel': float(g.get('gpsSpeed') or 0),
            'gpsTime': g.get('gpsTime') or '', 'stopTime': '',
            'latido': (d.get('hb') or {}).get('time') or '',
            'estado': {0: 'sin señal', 1: 'quieto', 2: 'en movimiento'}.get(d.get('status'), '')}


def navixy(link, unidad=''):
    """Ligas de ubicación compartida de plataformas Navixy (Navstar y similares): https://<sitio>/ls/<hash>
    Si la liga comparte varias unidades, se escoge con «#53005» al final de la liga."""
    u = urllib.parse.urlparse(link)
    h = re.search(r'/ls/([0-9a-f]{16,})', u.path).group(1)
    base = f'{u.scheme}://{u.netloc}/api-v2/'
    post = lambda m, d: json.loads(urllib.request.urlopen(urllib.request.Request(base + m, data=json.dumps(d).encode(),
                                   headers={**UA, 'Content-Type': 'application/json'}), timeout=40).read())
    info = post('tracker/location/link/shared/read', {'hash': h})
    v = info.get('value') or {}
    tz = ZoneInfo(((v.get('user_settings') or {}).get('time_zone')) or 'America/Monterrey')
    trk = v.get('trackers') or []
    if not trk:
        raise ValueError('la liga ya no comparte ninguna unidad (puede que ya caducó)')
    if unidad:
        trk = [t for t in trk if str(t.get('label', '')).strip().lower() == unidad.lower()] or trk
        if str(trk[0].get('label', '')).strip().lower() != unidad.lower():
            raise ValueError(f'la unidad {unidad} no está en esa liga (trae: {", ".join(str(t.get("label")) for t in v.get("trackers"))})')
    elif len(trk) > 1:
        raise ValueError('la liga trae varias unidades (' + ', '.join(str(t.get('label')) for t in trk) + '): agrega al final de la liga # y el número de unidad, por ejemplo #' + str(trk[0].get('label')))
    tid = trk[0]['tracker_id']
    st = (post('tracker/get_states', {'hash': h, 'trackers': [tid]}).get('states') or {}).get(str(tid)) or {}
    g = st.get('gps') or {}
    loc = g.get('location') or {}
    if loc.get('lat') is None:
        raise ValueError('la liga no regresó ubicación')
    local = lambda t: datetime.datetime.strptime(t, '%Y-%m-%d %H:%M:%S').replace(tzinfo=tz).astimezone(MTY).strftime('%Y-%m-%d %H:%M:%S') if t else ''
    # Navixy trae movement_status, pero en las ligas de compartir viene nulo; si viene, manda.
    mv = st.get('movement_status')
    if isinstance(mv, dict):
        mv = mv.get('value') or mv.get('status') or ''
    mv = str(mv or '').strip().lower()
    mov = 'moving' if mv in ('moving', 'movement') else ('parked' if mv in ('parked', 'stopped') else '')
    return {'lat': round(float(loc['lat']), DEC), 'lon': round(float(loc['lng']), DEC), 'vel': float(g.get('speed') or 0),
            'gpsTime': local(g.get('updated') or st.get('last_update')), 'stopTime': '', 'mov': mov,
            'unidad': str(trk[0].get('label', ''))}


SERIE = re.compile(r'^(?:sensiwatch\s*[:#]?\s*)?([A-Z0-9]{8,12})$', re.I)
_pw = {}


def _pagina():
    if 'page' not in _pw:
        from playwright.sync_api import sync_playwright
        _pw['p'] = sync_playwright().start()
        _pw['b'] = _pw['p'].chromium.launch()
        _pw['page'] = _pw['b'].new_page(locale='en-US', timezone_id='America/Monterrey')
    return _pw['page']


def _geo(lugar):
    """Nombre de lugar → coordenadas (OpenStreetMap, 1 consulta/seg)."""
    partes = [x.strip() for x in lugar.split(',') if x.strip()]
    for k in range(len(partes)):
        q = ', '.join(partes[k:])
        try:
            time.sleep(1.1)
            r = json.loads(get('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + urllib.parse.quote(q),
                               headers={'User-Agent': 'babia-clima/1.0 (github.com/checorivera903-blip/babia-clima)'}))
            if r:
                return float(r[0]['lat']), float(r[0]['lon'])
        except Exception:
            pass
    raise ValueError('no se pudo ubicar «' + lugar + '» en el mapa')


def sensiwatch(serie):
    """Recorder TempTale de Sensitech: seguimiento público en sensiwatch.com con el número de serie."""
    pg = _pagina()
    pg.goto('https://sensiwatch.com/login', wait_until='domcontentloaded', timeout=60000)
    caja = pg.get_by_placeholder(re.compile('serial|serie', re.I))
    try:
        caja.wait_for(timeout=20000)
    except Exception:
        caja = pg.get_by_role('textbox', name=re.compile('serial|serie', re.I))
        caja.wait_for(timeout=20000)
    caja.fill(serie)
    pg.get_by_role('button', name=re.compile('^(Track|Seguimiento)$', re.I)).click()
    try:
        pg.get_by_text(re.compile('Most Recent|Más reciente', re.I)).first.wait_for(timeout=45000)
    except Exception:
        raise ValueError(f'SensiWatch no encontró el recorder {serie} (revisa el número)')
    pg.wait_for_timeout(1500)
    t = [x.strip() for x in pg.inner_text('body').split('\n') if x.strip()]
    i = next(k for k, x in enumerate(t) if re.match(r'Most Recent|Más reciente', x, re.I))
    fecha, lugar = t[i + 1], t[i + 2]
    temp = next((x for x in t[i + 3:i + 6] if '°' in x), '')
    estado = next((t[k] for k in range(len(t)) if t[k] in ('In Transit', 'Arrived', 'Completed', 'En tránsito', 'Llegó', 'Completado')), '')
    act = 0
    for k, x in enumerate(t[:i]):
        if re.match(r'^(Active|Activas?)$', x, re.I) and t[k - 1].isdigit():
            act = int(t[k - 1])
    dt = datetime.datetime.strptime(fecha, '%m/%d/%Y %I:%M:%S %p')
    lat, lon = _geo(lugar)
    tf = float(re.sub(r'[^0-9.\-]', '', temp) or 'nan') if temp else None
    return {'lat': round(lat, DEC), 'lon': round(lon, DEC), 'vel': 0.0, 'gpsTime': dt.strftime('%Y-%m-%d %H:%M:%S'), 'stopTime': '',
            'lugar': lugar.split(',')[-2].strip() + ', ' + lugar.split(',')[-1].strip() if lugar.count(',') >= 2 else lugar,
            'temp': tf, 'alarmas': act, 'estadoViaje': estado, 'recorder': serie.upper()}


def leer(texto):
    """La celda puede traer una o varias fuentes separadas por «|», «+» o salto de línea,
    p. ej. «liga del GPS | QG2CAMJ9S4»: ubicación y velocidad del GPS + temperatura del recorder."""
    partes = [x.strip() for x in re.split(r'\s*(?:\||\n|\s\+\s)\s*', texto.strip()) if x.strip()]
    if len(partes) == 1:
        return leer1(partes[0])
    res, errs = [], []
    for x in partes:
        try:
            res.append(leer1(x))
        except Exception as ex:
            errs.append(str(ex))
    if not res:
        raise ValueError(' · '.join(errs)[:160])
    gps = next((r for r in res if not r.get('recorder')), None)
    rec = next((r for r in res if r.get('recorder')), None)
    out = dict(gps or rec)
    if gps and rec:
        out.update({k: rec[k] for k in ('temp', 'alarmas', 'estadoViaje', 'recorder') if k in rec})
        out['recorderTime'] = rec['gpsTime']
    return out


SAMSARA = re.compile(r'cloud\.samsara\.com/o/(\d+)/fleet/viewer/([A-Za-z0-9_-]+)', re.I)
SAMSARA_Q = ('query FleetViewer($token: string!, $duration: int64!) { fleetViewerToken(token: $token) { '
             'description devices(feature: "fleetTrackable") { name id '
             'location: fleetViewerLocation(duration: $duration) { time latitude longitude speed formatted } '
             'engineState: objectStat(statTypeEnum: osDEngineState, duration: $duration) { time: changedAtMs value: intValue } } '
             'destinationName } }')


def samsara(link):
    """Liga de compartir de Samsara: https://cloud.samsara.com/o/<org>/fleet/viewer/<token>
    El visor no pide cuenta: abre una sesión anónima con cookie, pide el token csrf y consulta su GraphQL.
    Verificado 2026-12-10 con la liga de Transportes Arlequin (unidad TAR 247)."""
    m = SAMSARA.search(link)
    if not m:
        raise ValueError('la liga de Samsara no trae organización y token')
    org, token = m.group(1), m.group(2)
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    get(link, op, headers=NAV)  # abre la sesión de compartir (cookie samsara-session)
    ws = 'https://us8-ws.cloud.samsara.com'
    csrf = (json.loads(get(ws + '/r/auth/csrf', op, headers=XHR)) or {}).get('csrf_token')
    if not csrf:
        raise ValueError('Samsara no dio token csrf')
    cuerpo = json.dumps({'query': SAMSARA_Q, 'variables': {'token': token, 'duration': 0},
                         'extensions': {'route': '/o/:org_id/fleet/viewer/:token', 'orgId': org}}).encode()
    req = urllib.request.Request(ws + '/r/graphql?q=FleetViewer', data=cuerpo,
                                 headers={**UA, **XHR, 'Content-Type': 'application/json', 'x-csrf-token': csrf})
    r = json.loads(op.open(req, timeout=40).read())
    if r.get('error'):
        raise ValueError('Samsara: ' + str(r['error'])[:60])
    v = (r.get('output') or {}).get('fleetViewerToken') or {}
    devs = v.get('devices') or []
    if not devs:
        raise ValueError('la liga de Samsara ya no comparte ninguna unidad')
    d = devs[0]
    loc = d.get('location') or []
    if isinstance(loc, dict):
        loc = [loc]
    loc = loc[0] if loc else {}
    if loc.get('latitude') is None:
        raise ValueError('Samsara no regresó ubicación de ' + str(d.get('name')))
    t = loc.get('time')
    gt = datetime.datetime.fromtimestamp(t / 1000, datetime.timezone.utc).astimezone(MTY).strftime('%Y-%m-%d %H:%M:%S') if t else ''
    return {'lat': round(float(loc['latitude']), DEC), 'lon': round(float(loc['longitude']), DEC),
            'vel': float(loc.get('speed') or 0), 'gpsTime': gt, 'stopTime': '',
            'unidad': str(d.get('name') or '')}


def leer1(link):
    m0 = SERIE.match(link.strip())
    if m0:
        return sensiwatch(m0.group(1).upper())
    m1 = re.search(r'sensiwatch\.com/trips/public-details/[^/]+/([A-Z0-9]{8,12})', link, re.I)
    if m1:
        return sensiwatch(m1.group(1).upper())
    m = re.search(r'\s*#\s*([A-Za-z0-9-]+)\s*$', link)
    unidad = m.group(1) if m and not re.search(r'#.*[/=?]', link) else ''
    if unidad:
        link = link[:m.start()].strip()
    if 'tracksolid' in link:
        return tracksolid(link)
    if re.search(r'/ls/[0-9a-f]{16,}', link):
        return navixy(link, unidad)
    if 'cloud.samsara.com' in link:
        return samsara(link)
    raise ValueError('este tipo de GPS todavía no es compatible')


def main():
    if os.environ.get('GPS_PRUEBA'):  # prueba manual de una liga o recorder (no guarda nada)
        print(json.dumps(leer(os.environ['GPS_PRUEBA'])))
        return
    if not API:
        print('Falta el secreto GPS_URL; no hay nada que leer todavía.')
        return
    links = json.loads(get(API, timeout=60)).get('links', [])
    try:
        antes = json.load(open(OUT)).get('pos', {})
    except Exception:
        antes = {}
    pos = {}
    for it in links:
        try:
            p = leer(it['link'].strip())
            if not p.get('recorder') or p.get('recorderTime'):  # desde cuándo está parado
                a = antes.get(it['id']) or {}
                mov = p.pop('mov', '') or ''
                movido = False
                if None not in (a.get('lat'), a.get('lon'), p.get('lat'), p.get('lon')):
                    d = _km(a['lat'], a['lon'], p['lat'], p['lon'])
                    movido = d is not None and d > 0.5
                if mov == 'moving':      # 1) lo que diga la plataforma, si lo dice
                    parado = False
                elif mov == 'parked':
                    parado = True
                else:                    # 2) respaldo: la posición, no la velocidad (Navstar la manda en 0)
                    parado = (not movido) and (p.get('vel') or 0) < 3
                if parado:
                    # La hora de parada vale solo si la unidad sigue donde se marcó. Si se movió lejos,
                    # o si viene de antes de que guardáramos ese punto, la parada empieza ahora.
                    sl, so = a.get('stopLat'), a.get('stopLon')
                    lejos = None not in (sl, so, p.get('lat'), p.get('lon')) and (_km(sl, so, p['lat'], p['lon']) or 0) > 0.5
                    if a.get('stopTime') and sl is not None and so is not None and not lejos:
                        p['stopTime'] = a['stopTime']
                        p['stopLat'], p['stopLon'] = sl, so
                    else:
                        p['stopTime'] = p['gpsTime']
                        p['stopLat'], p['stopLon'] = p.get('lat'), p.get('lon')
                else:
                    p['stopTime'] = ''
            else:
                p.pop('mov', None)
            pos[it['id']] = p
        except Exception as ex:
            pos[it['id']] = {'err': str(ex)[:120]}
        print(it['id'], pos[it['id']].get('err') or 'ok')
    os.makedirs('data', exist_ok=True)
    if 'b' in _pw:
        _pw['b'].close(); _pw['p'].stop()
    json.dump({'actualizado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'pos': pos},
              open(OUT, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()

