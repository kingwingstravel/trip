"""Очередь чистки руминга (бот 4.101): забрать оригиналы партнёра, убрать название партнёра и телефоны, вернуть PDF.
Связь — через «KW автопилот путеводителей» (секрет GUIDE_FEED, уже есть): op=rcq / op=rcr, он пересылает боту.
Если не уверены (нет текста или нет заголовка ROOMING LIST) — ошибка, бот попросит владельца почистить вручную.
Excel и перепечатка — никогда."""
import base64, json, os, re, subprocess, sys, tempfile, urllib.parse, requests, pymupdf
sys.path.insert(0, os.path.dirname(__file__))
from clean_rooming import clean

FEED = os.environ.get('GUIDE_FEED', '').strip()
if not FEED: print('GUIDE_FEED не задан — пропускаю'); sys.exit(0)
u = urllib.parse.urlsplit(FEED); K = dict(urllib.parse.parse_qsl(u.query)).get('k', '')
BASE = urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, '', ''))

j = requests.get(BASE, params={'k': K, 'op': 'rcq'}, timeout=300).json()
if not j.get('ok'): sys.exit('feed: %s' % (j.get('e') or j.get('error')))
if 'jobs' not in j: sys.exit('автопилот путеводителей не знает op=rcq (старая версия?): %s' % list(j))
print('в очереди:', len(j['jobs']))
for job in j.get('jobs', []):
    res = {'op': 'rcr', 'k': K, 'j': job['j']}
    try:
        if not job.get('b64'): raise ValueError(job.get('e') or 'нет файла')
        d = tempfile.mkdtemp(); src, dst = d + '/in.pdf', d + '/out.pdf'
        open(src, 'wb').write(base64.b64decode(job['b64']))
        doc = pymupdf.open(src)
        txt = ''.join(p.get_text() for p in doc)
        if len(txt.strip()) < 30: raise ValueError('PDF — скан (без текста), автоматически не чищу')
        if not re.search(r'ROOM(ING)?\s*LIST', txt, re.I): raise ValueError('не нашёл заголовок ROOMING LIST — не уверен, что уберу только шапку')
        n = doc.page_count; doc.close(); clean(src, dst)
        if pymupdf.open(dst).page_count != n: raise ValueError('после чистки другое число страниц')
        res['b64'] = base64.b64encode(open(dst, 'rb').read()).decode()
        print('ok', job['j'], job.get('name'))
    except Exception as e:
        res['err'] = str(e)[:200]; print('err', job['j'], e)
    r = requests.post(BASE, data=json.dumps(res), headers={'Content-Type': 'application/json'}, timeout=300)
    print(' ->', r.status_code, r.text[:120])

# 16.12.2026 (бот 4.124): запасной робот рилсов. Бот в том же ответе rcq отдаёт ключ reels: фото + хук от Gemini.
# Здесь собираем видео с хуками (tools/reels/render.py) и возвращаем тем же путём (rcr, j = reel:<папка>).
# Не получилось — шлём err: бот сразу отдаст владельцу запасной вариант «рилс из фото».
print('рилсов ждёт видео:', len(j.get('reels') or []), '' if 'reels' in j else '(бот старой версии — ключа reels нет)')
for rj in j.get('reels') or []:
    res = {'op': 'rcr', 'k': K, 'j': rj.get('j', '')}
    try:
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', '-q', 'opencv-python-headless', 'numpy', 'pillow>=10', 'imageio-ffmpeg', 'pillow-heif'])
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'reels'))
        from render import render, render_overlay, prepare_photo, prepare_clip, download_chunks
        tmp = tempfile.mkdtemp(); out = os.path.join(tmp, 'video.mp4')
        # 01.01.2027 (бот 4.159): кадры из папки Диска «Медиа для соцсетей» приходят ссылками (fid) — качаем кусками через бота
        # (тот же путь rcr, j = file:<id>:<с>:<сколько>), приводим фото и видео с телефона к обычному виду.
        overlay = rj.get('style') == 'overlay'
        for i, ph in enumerate(rj.get('photos') or []):
            if not ph.get('fid'): continue
            raw = os.path.join(tmp, 'raw%02d' % i)
            off = download_chunks(lambda jj: requests.post(BASE, data=json.dumps({'op': 'rcr', 'k': K, 'j': jj}), headers={'Content-Type': 'application/json'}, timeout=300).json(),
                                  ph['fid'], int(ph.get('size') or 0), raw)
            print('  скачал', ph.get('n'), off, 'байт')
            if ph.get('video'): ph['path'] = prepare_clip(raw, os.path.join(tmp, 'c%02d.mp4' % i), seconds=90 if overlay else 20, audio=overlay)
            else: ph['path'] = prepare_photo(raw, os.path.join(tmp, 'p%02d.jpg' % i))
            os.remove(raw)
        info = render_overlay(rj, out) if overlay else render(rj, out)
        res['b64'] = base64.b64encode(open(out, 'rb').read()).decode()
        print('reel ok', rj.get('j'), info)
    except Exception as e:
        res['err'] = str(e)[:200]; print('reel err', rj.get('j'), e)
    r = requests.post(BASE, data=json.dumps(res), headers={'Content-Type': 'application/json'}, timeout=300)
    print(' ->', r.status_code, r.text[:120])

# 17.12.2026 (бот 4.129): отчёт партнёру после тура. Бот в том же ответе rcq отдаёт ключ reports: данные группы + фото гида.
# Здесь рисуем PDF (tools/report/render.py) и возвращаем тем же путём (rcr, j = report:<id группы>). Не получилось — err: бот скажет владельцу.
print('отчётов партнёру ждёт PDF:', len(j.get('reports') or []), '' if 'reports' in j else '(бот старой версии — ключа reports нет)')
for pj in j.get('reports') or []:
    res = {'op': 'rcr', 'k': K, 'j': pj.get('j', '')}
    try:
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', '-q', 'reportlab>=4', 'pillow>=10'])
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'report'))
        from render import render as render_report
        out = os.path.join(tempfile.mkdtemp(), 'report.pdf')
        info = render_report(pj.get('job') or {}, out)
        res['b64'] = base64.b64encode(open(out, 'rb').read()).decode()
        print('report ok', pj.get('j'), info)
    except Exception as e:
        res['err'] = str(e)[:200]; print('report err', pj.get('j'), e)
    r = requests.post(BASE, data=json.dumps(res), headers={'Content-Type': 'application/json'}, timeout=300)
    print(' ->', r.status_code, r.text[:120])

# 17.12.2026 (бот 4.131): цены отелей на сайтах без Claude. Раз в день бот в том же ответе rcq отдаёт ключ prices: проживания будущих
# групп с адресами Booking и Agoda. Здесь открываем страницы (tools/hotelprices/collect.py, Playwright) и возвращаем JSON тем же путём
# (rcr, j = prices:<день>, b64 = JSON). Trip.com робота не пускает — его владелец открывает кнопкой в боте.
print('цен отелей ждёт проверки:', sum(len(x.get('jobs') or []) for x in j.get('prices') or []), '' if 'prices' in j else '(бот старой версии — ключа prices нет)')
for hj in j.get('prices') or []:
    res = {'op': 'rcr', 'k': K, 'j': hj.get('j', '')}
    try:
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', '-q', 'playwright'])
        subprocess.check_call([sys.executable, '-m', 'playwright', 'install', '--with-deps', 'chromium'], stdout=subprocess.DEVNULL)
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'hotelprices'))
        from collect import collect
        out = collect(hj.get('jobs') or [])
        if not out: raise ValueError('нечего проверять')
        res['b64'] = base64.b64encode(json.dumps(out, ensure_ascii=False).encode()).decode()
    except Exception as e:
        res['err'] = str(e)[:200]; print('prices err', e)
    r = requests.post(BASE, data=json.dumps(res), headers={'Content-Type': 'application/json'}, timeout=300)
    print(' ->', r.status_code, r.text[:120])
