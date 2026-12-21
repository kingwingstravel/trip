#!/usr/bin/env python3
"""King Wings — карта дорог Кыргызстана (kgmap).
Робот: берёт дороги (OSRM) и точки вдоль них (OpenStreetMap / Overpass),
сливает с ручным слоем kgmap/extra.json и пишет kgmap/data.js.
Запуск: python3 tools/kgmap/fetch.py   (GitHub Actions: .github/workflows/kgmap.yml)
Работает без Claude. Ручной слой extra.json робот никогда не меняет.
"""
import json, math, os, re, sys, time, urllib.request, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'kgmap')
UA = {'User-Agent': 'KingWingsTravel-kgmap/1.0 (partnerships@kingwingstravel-dmc.com)'}

# ---------- маршруты: (id, название, цвет, главная?, точки lon,lat) ----------
ROUTES = [
  ('kordai', 'Кордай → Бишкек', '#e8590c', 1, [(74.718, 43.040), (74.6056, 42.8746)]),
  ('bsk-blk', 'Бишкек → Балыкчы (Боомское ущелье)', '#d6336c', 1,
     [(74.6056, 42.8746), (75.2909, 42.8421), (75.6917, 42.7860), (76.1856, 42.4604)]),
  ('north', 'Северный берег: Балыкчы → Чолпон-Ата → Каракол', '#1c7ed6', 1,
     [(76.1856, 42.4604), (77.0811, 42.6492), (78.3626, 42.7270), (78.3956, 42.4907)]),
  ('south', 'Южный берег: Балыкчы → Утёс (Каджи-Сай) → Тамга → Каракол', '#0ca678', 1,
     [(76.1856, 42.4604), (77.1750, 42.1440), (77.5450, 42.1530), (77.6060, 42.1500), (77.9990, 42.3420), (78.3956, 42.4907)]),
  ('karkara', 'Кольсай (Саты) → Кеген → Каркара → Тюп', '#7048e8', 1,
     [(78.4111, 43.0586), (79.2275, 43.0180), (78.3626, 42.7270)]),
  ('sonkul', 'Балыкчы → Кочкор → Сон-Куль', '#f08c00', 1,
     [(76.1856, 42.4604), (75.7600, 42.2160), (74.9590, 42.0030), (75.1500, 41.9300)]),
  ('naryn', 'Кочкор → Нарын → Таш-Рабат', '#5c940d', 1,
     [(75.7600, 42.2160), (75.9911, 41.4287), (75.2894, 40.8231)]),
  ('ala-archa', 'Бишкек → Ала-Арча', '#868e96', 0, [(74.6056, 42.8746), (74.4840, 42.5640)]),
  ('burana', 'Токмок → Бурана', '#868e96', 0, [(75.2909, 42.8421), (75.2497, 42.7466)]),
  ('chon-kemin', 'Кемин → Чон-Кемин', '#868e96', 0, [(75.6917, 42.7860), (76.1500, 42.8100)]),
  ('grigorievka', 'Григорьевка → ущелье Чон-Ак-Суу', '#868e96', 0, [(77.4700, 42.7200), (77.3900, 42.8800)]),
  ('jeti-oguz', 'Каракол → Джети-Огуз', '#868e96', 0, [(78.3956, 42.4907), (78.2300, 42.3350)]),
  ('altyn-arashan', 'Ак-Суу → Алтын-Арашан', '#868e96', 0, [(78.3956, 42.4907), (78.5300, 42.5000), (78.6300, 42.3800)]),
  ('skazka', 'Трасса → Сказка', '#868e96', 0, [(77.3300, 42.1600), (77.3680, 42.1580)]),
  ('barskoon', 'Барскоон → водопады', '#868e96', 0, [(77.6060, 42.1500), (77.6250, 41.9600)]),
  # из программ наших групп (13.12.2026)
  ('chunkurchak', 'Бишкек → Чункурчак (Supara)', '#868e96', 0, [(74.6056, 42.8746), (74.6213, 42.6300)]),
  ('manas', 'Бишкек → аэропорт Манас', '#868e96', 0, [(74.6056, 42.8746), (74.4776, 43.0613)]),
  ('bsk-tash', 'Бишкек → Тараз → Шымкент → Ташкент (по земле)', '#495057', 0,
     [(74.6056, 42.8746), (73.8500, 42.8140), (71.3700, 42.9000), (69.5900, 42.3200), (69.2800, 41.3100)]),
]
# новые дороги, найденные роботом в программах групп (tools/kgmap/routes_extra.json)
try:
    for r in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'routes_extra.json'), encoding='utf8')):
        if not any(x[0] == r['id'] for x in ROUTES):
            ROUTES.append((r['id'], r['name'], r.get('color', '#868e96'), r.get('main', 0), [tuple(p) for p in r['pts']]))
except FileNotFoundError:
    pass
# места-«пятна» (вокруг точки, радиус м): озёра, ущелья, где нет одной дороги
AREAS = [
  ('Сон-Куль', 75.13, 41.84, 22000),
  ('Алтын-Арашан', 78.62, 42.37, 6000),
  ('Джети-Огуз', 78.21, 42.31, 8000),
  ('Таш-Рабат', 75.29, 40.82, 6000),
  ('Каракол', 78.40, 42.49, 4000),
  ('Чолпон-Ата', 77.08, 42.65, 4000),
  ('Каракольская лыжная база', 78.43, 42.40, 4000),
  ('Кольсай', 78.33, 42.99, 5000),
  ('Каинды', 78.47, 42.99, 5000),
]
CORRIDOR = 1500  # м от дороги

def get(url, data=None, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=200) as r:
                return r.read()
        except Exception as e:
            print('  retry', i + 1, url[:70], e, file=sys.stderr); time.sleep(10 * (i + 1))
    raise RuntimeError('FAIL ' + url[:90])

def hav(a, b):
    R = 6371000; la1, la2 = math.radians(a[1]), math.radians(b[1])
    d = math.radians(b[1] - a[1]); e = math.radians(b[0] - a[0])
    h = math.sin(d / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(e / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def rdp(pts, eps):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dmax, idx = 0, 0
    kx = 111320 * math.cos(math.radians(a[1])); ky = 110540
    ax, ay, bx, by = a[0] * kx, a[1] * ky, b[0] * kx, b[1] * ky
    L = math.hypot(bx - ax, by - ay) or 1
    for i in range(1, len(pts) - 1):
        px, py = pts[i][0] * kx, pts[i][1] * ky
        d = abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / L
        if d > dmax: dmax, idx = d, i
    if dmax > eps:
        return rdp(pts[:idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [a, b]

def route_geom(wps):
    s = ';'.join('%.5f,%.5f' % p for p in wps)
    for host in ('https://router.project-osrm.org', 'https://routing.openstreetmap.de/routed-car'):
        try:
            j = json.loads(get(host + '/route/v1/driving/' + s + '?overview=full&geometries=geojson', tries=2))
            if j.get('code') == 'Ok':
                r = j['routes'][0]
                return r['geometry']['coordinates'], r['distance'], r['duration']
        except Exception:
            pass
    return None

def load_old():
    """Прошлый kgmap/osm.js — запас на случай, когда серверы карт не отвечают."""
    try:
        s = open(os.path.join(OUT, 'osm.js'), encoding='utf8').read().strip()
        return json.loads(s[s.index('{'):s.rindex('}') + 1])
    except Exception:
        return {}

OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter',
            'https://overpass-api.de/api/interpreter',
            'https://overpass.kumi.systems/api/interpreter',
            'https://overpass.private.coffee/api/interpreter']

class OverpassDown(Exception):
    pass

STAT = {'ok': 0, 'fail': 0, 'row': 0}   # сколько запросов прошло / не прошло / подряд не прошло

def overpass(q):
    if STAT['row'] >= 3:                 # серверы лежат — не ждём по 5 минут на каждый кусок
        STAT['row'] += 1
        if STAT['row'] % 8:              # но каждый 8-й кусок пробуем снова: вдруг ожили
            STAT['fail'] += 1; raise OverpassDown('skip')
    for rnd in range(2):
        for u in OVERPASS:
            try:
                raw = get(u, urllib.parse.urlencode({'data': q}).encode(), tries=2)
                el = json.loads(raw)['elements']
                STAT['ok'] += 1; STAT['row'] = 0
                return el
            except Exception as e:
                print('  overpass fail', u, e, file=sys.stderr)
        time.sleep(60)
    STAT['fail'] += 1; STAT['row'] += 1
    raise OverpassDown('all mirrors failed')

def overpass_safe(q, what):
    """Кусок не скачался — идём дальше; места этого куска останутся из прошлого сбора."""
    try:
        return overpass(q)
    except OverpassDown as e:
        print('  ПРОПУСК', what, e, file=sys.stderr)
        return []

FILTERS = [
  'nwr["tourism"~"^(guest_house|hostel|hotel|motel|camp_site|chalet|apartment|alpine_hut|wilderness_hut)$"]',
  'nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|fuel|toilets|pharmacy|hospital|clinic|atm|bank|bureau_de_change|police)$"]',
  'nwr["natural"~"^(waterfall|hot_spring|spring|beach)$"]["name"]',
  'nwr["tourism"~"^(attraction|viewpoint|museum|picnic_site)$"]["name"]',
  'nwr["historic"]["name"]',
  'nwr["leisure"~"^(beach_resort|resort)$"]',
  'nwr["shop"~"^(supermarket|bakery)$"]["name"]',
  'nwr["barrier"="border_control"]', 'nwr["amenity"="border_control"]',
]

def classify(t):
    tu, am, nm = t.get('tourism', ''), t.get('amenity', ''), (t.get('name', '') + ' ' + t.get('name:ru', '')).lower()
    if t.get('barrier') == 'border_control' or am == 'border_control': return 'border'
    if tu == 'camp_site' or (tu and ('юрт' in nm or 'yurt' in nm)): return 'yurt'
    if tu in ('guest_house', 'hostel', 'chalet', 'apartment', 'alpine_hut', 'wilderness_hut'): return 'guest'
    if tu in ('hotel', 'motel') or t.get('leisure') in ('resort', 'beach_resort'): return 'hotel'
    if am in ('restaurant', 'cafe', 'fast_food', 'food_court'):
        if re.search(r'ча[йи]ха|чайкан|ашкан|ash.?kana|chaikhan|chaihana|choyxona|ашхана', nm): return 'chai'
        return 'rest' if am == 'restaurant' else 'cafe'
    if am in ('fuel',): return 'fuel'
    if am == 'toilets': return 'wc'
    if t.get('natural') or tu in ('attraction', 'viewpoint', 'museum', 'picnic_site') or t.get('historic'): return 'sight'
    if t.get('shop'): return 'shop'
    if am in ('pharmacy', 'hospital', 'clinic', 'police'): return 'med'
    if am in ('atm', 'bank', 'bureau_de_change'): return 'money'
    return None

def phone_norm(p):
    out = []
    for part in re.split(r'[;,/]| или ', p or ''):
        d = re.sub(r'\D', '', part)
        if not d: continue
        if d.startswith('0') and len(d) == 10: d = '996' + d[1:]
        if len(d) == 9 and d[0] in '257': d = '996' + d
        if d.startswith('8') and len(d) == 11: d = '7' + d[1:]
        if (d.startswith('996') and len(d) == 12) or (d.startswith('7') and len(d) == 11) or (len(d) >= 11 and not d.startswith(('996', '7'))):
            out.append('+' + d)
    return list(dict.fromkeys(out))

def main():
    routes, allpts = [], []
    old = load_old()
    old_routes = {r['id']: r for r in old.get('routes', [])}
    for rid, name, col, main_, wps in ROUTES:
        rg = route_geom(wps)
        if rg is None and rid in old_routes:      # OSRM не ответил — оставляем прошлую дорогу
            o = dict(old_routes[rid]); o.update({'name': name, 'color': col, 'main': main_})
            routes.append(o); print(rid, 'OSRM не ответил — прошлая дорога', file=sys.stderr); continue
        if rg is None:
            rg = (list(wps), sum(hav(wps[i], wps[i + 1]) for i in range(len(wps) - 1)) * 1.3, None)
        g, dist, dur = rg
        g = rdp([tuple(p) for p in g], 25)
        print(rid, len(g), 'pts', round(dist / 1000), 'km', file=sys.stderr)
        cum = [0]
        for i in range(1, len(g)): cum.append(cum[-1] + hav(g[i - 1], g[i]))
        routes.append({'id': rid, 'name': name, 'color': col, 'main': main_, 'km': round(dist / 1000),
                       'h': round(dur / 3600, 1) if dur else None,
                       'g': [[round(p[1], 5), round(p[0], 5)] for p in g], 'cum': [round(c / 1000, 2) for c in cum]})
        time.sleep(1.5)
    # точки: коридор вдоль каждой дороги кусками (Overpass не любит слишком длинные линии)
    els = {}
    for r in routes:
        g = r['g']; step = []
        last = None
        for p in g:
            if last is None or hav((last[1], last[0]), (p[1], p[0])) > 1200: step.append(p); last = p
        step.append(g[-1])
        for i in range(0, len(step), 35):
            chunk = step[max(0, i - 1): i + 35]
            if len(chunk) < 2: continue
            line = ','.join('%.5f,%.5f' % (p[0], p[1]) for p in chunk)
            q = '[out:json][timeout:180];(' + ''.join(f + '(around:%d,%s);' % (CORRIDOR, line) for f in FILTERS) + ');out center tags;'
            for e in overpass_safe(q, r['id'] + ' chunk %d' % i): els[e['type'] + str(e['id'])] = e
            print(r['id'], 'chunk', i, len(els), file=sys.stderr); time.sleep(2)
    for name, lon, lat, rad in AREAS:
        q = '[out:json][timeout:180];(' + ''.join(f + '(around:%d,%.5f,%.5f);' % (rad, lat, lon) for f in FILTERS) + ');out center tags;'
        for e in overpass_safe(q, 'area ' + name): els[e['type'] + str(e['id'])] = e
        print('area', name, len(els), file=sys.stderr); time.sleep(2)
    # Кель-Суу: найти озеро по имени
    try:
        lake = overpass('[out:json][timeout:90];nwr["natural"="water"]["name"~"Кёл-Суу|Көл-Суу|Кель-Суу|Kel-Suu|Kol-Suu|Köl-Suu"](40.0,74.5,41.5,77.5);out center 1;')
        if lake:
            c = lake[0].get('center') or lake[0]
            AREAS.append(('Кель-Суу', c['lon'], c['lat'], 15000))
            q = '[out:json][timeout:180];(' + ''.join(f + '(around:15000,%.5f,%.5f);' % (c['lat'], c['lon']) for f in FILTERS) + ');out center tags;'
            for e in overpass(q): els[e['type'] + str(e['id'])] = e
    except (SystemExit, OverpassDown, Exception):
        pass

    if not any(x[0] == 'Кель-Суу' for x in AREAS):      # озеро не нашлось в этот раз — оставляем прошлую точку
        AREAS.extend((x['n'], x['lon'], x['lat'], 15000) for x in old.get('areas', []) if x['n'] == 'Кель-Суу')
    pois = []
    for k, e in els.items():
        t = e.get('tags', {}); cat = classify(t)
        if not cat: continue
        lat = e.get('lat') or (e.get('center') or {}).get('lat'); lon = e.get('lon') or (e.get('center') or {}).get('lon')
        if lat is None: continue
        name = t.get('name:ru') or t.get('name') or t.get('name:ky') or t.get('name:en') or t.get('brand') or ''
        ph = phone_norm(';'.join(filter(None, [t.get('phone'), t.get('contact:phone'), t.get('mobile'), t.get('contact:mobile')])))
        wa = phone_norm(t.get('contact:whatsapp', ''))
        if not name and cat not in ('fuel', 'wc', 'border', 'sight', 'yurt'): continue
        if not name and cat == 'yurt' and not ph: name = ''
        # ближайшая главная дорога и км
        best = None
        for r in routes:
            g = r['g']
            for i in range(0, len(g)):
                d = hav((lon, lat), (g[i][1], g[i][0]))
                if best is None or d < best[0]: best = (d, r['id'], r['cum'][i])
        addr = ', '.join(filter(None, [t.get('addr:city') or t.get('addr:place'), t.get('addr:street'), t.get('addr:housenumber')]))
        p = {'id': k, 'c': cat, 'n': name, 'lat': round(lat, 6), 'lon': round(lon, 6)}
        if t.get('name:en') and t.get('name:en') != name: p['en'] = t['name:en']
        if ph: p['ph'] = ph
        if wa: p['wa'] = wa
        for src, dst in (('website', 'web'), ('contact:website', 'web'), ('contact:instagram', 'ig'), ('instagram', 'ig'),
                         ('contact:facebook', 'fb'), ('contact:telegram', 'tg'), ('email', 'em'), ('contact:email', 'em'),
                         ('opening_hours', 'oh'), ('cuisine', 'cu'), ('description', 'ds'), ('brand', 'br'), ('rooms', 'rm'),
                         ('seasonal', 'ss'), ('internet_access', 'wifi'), ('ele', 'ele')):
            if t.get(src) and dst not in p: p[dst] = t[src][:200]
        if addr: p['ad'] = addr
        if t.get('natural'): p['sub'] = t['natural']
        elif t.get('historic'): p['sub'] = 'historic'
        elif t.get('tourism') in ('viewpoint', 'museum'): p['sub'] = t['tourism']
        if best and best[0] < 30000: p['r'] = best[1]; p['km'] = round(best[2]); p['off'] = round(best[0])
        pois.append(p)
    # серверы карт отвечали не на всё: ничего не теряем — добавляем места из прошлого сбора
    print('overpass ok', STAT['ok'], 'fail', STAT['fail'], file=sys.stderr)
    if STAT['ok'] == 0:
        try: age = (time.time() - time.mktime(time.strptime(old.get('updated', ''), '%d.%m.%Y'))) / 86400
        except Exception: age = 999
        print('Серверы OpenStreetMap не ответили. Карта остаётся с данными от', old.get('updated'), file=sys.stderr)
        # тихо ждём следующего запуска; письмо об ошибке — только если данные старше 3 недель
        sys.exit(1 if age > 21 else 0)
    if STAT['fail']:
        have = {p['id'] for p in pois}
        keep = [p for p in old.get('pois', []) if p['id'] not in have]
        pois += keep
        print('из прошлого сбора оставлено', len(keep), file=sys.stderr)
    data = {'updated': time.strftime('%d.%m.%Y'), 'routes': routes,
            'areas': [{'n': a[0], 'lon': a[1], 'lat': a[2]} for a in AREAS], 'pois': pois}
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'osm.js'), 'w', encoding='utf8') as f:
        f.write('window.KG_OSM=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    from collections import Counter
    print('POIs', len(pois), Counter(p['c'] for p in pois), 'with phone', sum(1 for p in pois if p.get('ph')), file=sys.stderr)

if __name__ == '__main__':
    main()
