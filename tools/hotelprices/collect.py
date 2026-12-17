"""Робот цен отелей без Claude (17.12.2026, бот 4.131). Бесплатно: GitHub Actions + Playwright.
Бот раз в день отдаёт список проживаний (ключ prices в ответе rcq) с готовыми адресами Booking и Agoda.
Здесь открываем страницы, читаем цену за ночь за номер на 2 гостей (и на 1 гостя) с завтраком, возвращаем боту.
Trip.com робота не пускает (просит вход) — его владелец открывает кнопкой в боте.
Цены на сайтах показаны без НДС 16 % — умножаем на 1,16 (как в «Базе цен отелей»)."""
import re, sys

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
BLOCK = re.compile(r'captcha|are you a robot|unusual traffic|access denied|verify you are human|sign in to', re.I)
DEBUG = False
LO, HI = 5000, 3000000   # разумная цена за ночь, ₸

def num(s):
    m = re.search(r'\d[\d,\s\u00a0\u202f]*', s or '')
    return int(re.sub(r'\D', '', m.group(0))) if m else 0

JS_BOOKING = """()=>{const t=document.querySelector('#hprt-table');if(!t)return null;let room='';const out=[];
 t.querySelectorAll('tbody tr').forEach(tr=>{if(tr.children.length<3)return;
  const f=tr.querySelector('.hprt-roomtype-icon-link, .hprt-roomtype-link');if(f)room=f.innerText.replace(/\\s+/g,' ').trim();
  out.push({room:room,text:tr.innerText.replace(/\\s+/g,' ').trim().slice(0,6000),partner:/tpi_/.test(tr.className)})});return out}"""

def booking(pg, url):
    pg.goto(url, wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(9000)
    rows = pg.evaluate(JS_BOOKING)
    if rows is None:
        t = pg.inner_text('body')
        if BLOCK.search(t[:4000]): return {'err': 'не пустил'}
        if re.search(r'no availability|not available on our site|sold out|fully booked', t, re.I): return {'err': 'нет мест'}
        return {'err': 'страница изменилась — цены не нашёл'}
    return parse_booking(rows)

def parse_booking(rows):
    """Booking показывает таблицу в двух видах: каждая цена отдельной строкой — или все цены номера в одной строке.
    Поэтому режем текст строки на куски «KZT … per night» и смотрим каждый кусок отдельно. Завтрак считаем включённым,
    только если в куске есть «breakfast included» и нет платного завтрака («breakfast KZT …»)."""
    best = {}
    for r in rows:
        t = r['text']
        if DEBUG: print('  B|', r['partner'], '|', r['room'][:40], '|', t[:260])
        if r.get('partner'): continue                      # предложение партнёра Booking — без изменений и возврата, не сравниваем
        ms = list(re.finditer(r'KZT\s*([\d,]+)\s*per night', t))
        for n, m in enumerate(ms):
            seg = t[m.start(): ms[n + 1].start() if n + 1 < len(ms) else len(t)]
            p = num(m.group(1))
            if re.search(r'Excluded:\s*16\s*%\s*VAT', seg): p = round(p * 1.16)
            if not LO <= p <= HI: continue
            o = re.search(r'Max persons:\s*(\d+)', seg) or (re.findall(r'Max persons:\s*(\d+)', t[:m.start()]) or [None])[-1]
            occ = int(o.group(1) if hasattr(o, 'group') else o) if o else 2
            bf = bool(re.search(r'breakfast included', seg, re.I)) and not re.search(r'breakfast KZT', seg, re.I)
            k = ('sgl' if occ == 1 else 'dbl' if occ == 2 else None)
            if not k: continue
            cur = best.get(k); cand = {'p': p, 'room': r['room'][:60], 'bf': bf}
            if cur is None or (bf, -p) > (cur['bf'], -cur['p']): best[k] = cand   # сначала с завтраком, потом дешевле
    return best or {'err': 'нет мест'}

JS_AGODA = """()=>{const out=[];document.querySelectorAll('[data-element-name="mob-room-group"]').forEach(g=>{
  const lines=g.innerText.split('\\n').map(s=>s.trim()).filter(Boolean);let name='';
  const h=g.querySelector('h1,h2,h3,h4,h5');if(h)name=h.innerText.trim();
  if(!name){const i=lines.findIndex(s=>/^See photos$/i.test(s));name=lines[i+1]||lines[0]||''}
  g.querySelectorAll('[data-element-name="mob-room-offer"]').forEach(o=>{const pr=o.querySelector('[data-element-name="fpc-room-price"]');
   out.push({room:name,text:o.innerText.replace(/\\s+/g,' ').slice(0,400),price:pr?pr.innerText.replace(/\\s+/g,' '):''})})});return out}"""

def agoda(pg, url):
    pg.goto(url, wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(10000)
    # надёжнее всего — цена «from ₸ …» в шапке страницы: самый дешёвый номер на эти даты (до налогов). Список номеров Agoda
    # подгружает частями и не всегда целиком, поэтому он — только запасной путь.
    nav = pg.evaluate("()=>{const e=document.querySelector('[data-element-name=\"cheapest-room-price-property-nav-bar\"]');return e?e.innerText:''}")
    p = round(num(nav) * 1.16)
    if LO <= p <= HI: return {'dbl': {'p': p, 'room': 'самый дешёвый номер', 'bf': False}}
    for _ in range(10): pg.mouse.wheel(0, 2500); pg.wait_for_timeout(1500)
    rows = pg.evaluate(JS_AGODA)
    if not rows:
        t = pg.inner_text('body')
        if BLOCK.search(t[:4000]): return {'err': 'не пустил'}
        if re.search(r'sold out|no rooms available|not available on your dates', t, re.I): return {'err': 'нет мест'}
        return {'err': 'страница изменилась — цены не нашёл'}
    best = {}
    for r in rows:
        p = num(r['price'])
        if re.search(r'before taxes', r['text'] + r['price'], re.I): p = round(p * 1.16)
        if not LO <= p <= HI: continue
        m = re.search(r'(\d)\s*adults?', r['text'], re.I); occ = int(m.group(1)) if m else 2
        bf = bool(re.search(r'breakfast (included|for \d)|with breakfast|free breakfast', r['text'], re.I)) and not re.search(r'breakfast not included', r['text'], re.I)
        k = ('sgl' if occ == 1 else 'dbl' if occ == 2 else None)
        if not k: continue
        cur = best.get(k); cand = {'p': p, 'room': r['room'][:60], 'bf': bf}
        if cur is None or (bf, -p) > (cur['bf'], -cur['p']): best[k] = cand
    return best or {'err': 'нет мест'}

def collect(jobs, debug=False):
    from playwright.sync_api import sync_playwright
    res = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for job in jobs[:8]:
            one = {'id': job.get('id', '')}
            for site, fn in (('booking', booking), ('agoda', agoda)):
                url = job.get(site) or ''
                if not url: continue
                if not re.match(r'https://www\.(booking|agoda)\.com/', url): one[site] = {'err': 'адрес не тот'}; continue
                ctx = b.new_context(locale='en-GB', viewport={'width': 1366, 'height': 900}, user_agent=UA)
                try:
                    pg = ctx.new_page(); one[site] = fn(pg, url)
                except Exception as e:
                    one[site] = {'err': 'ошибка: ' + str(e)[:80]}
                finally: ctx.close()
            res.append(one); print('цены', one)
        b.close()
    return res

if __name__ == '__main__':   # проба: python collect.py
    DEBUG = True
    collect([{'id': 'probe', 'booking': 'https://www.booking.com/hotel/kz/mildom-residence.en-gb.html?checkin=2026-12-21&checkout=2026-12-25&group_adults=2&no_rooms=1&group_children=0&selected_currency=KZT',
              'agoda': 'https://www.agoda.com/mildom-residence/hotel/almaty-kz.html?checkIn=2026-12-21&los=4&adults=2&rooms=1&currency=KZT'}], debug=True)
