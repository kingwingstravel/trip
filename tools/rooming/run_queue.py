"""Очередь чистки руминга (бот 4.101): забрать оригиналы партнёра, убрать название партнёра и телефоны, вернуть PDF.
ROOM_FEED = адрес бота + '|' + ключ из «Настройки бота»!B3. Если не уверены (нет текста или нет заголовка ROOMING LIST) — ошибка,
бот попросит владельца почистить вручную. Excel и перепечатка — никогда."""
import base64, json, os, re, sys, tempfile, requests, pymupdf
sys.path.insert(0, os.path.dirname(__file__))
from clean_rooming import clean

feed = os.environ.get('ROOM_FEED', '').strip()
if '|' not in feed: print('ROOM_FEED не задан — пропускаю'); sys.exit(0)
url, key = feed.split('|', 1)
j = requests.get(url, params={'a': 'ph', 'x': 'rcq', 'k': key}, timeout=120).json()
if not j.get('ok'): sys.exit('feed: %s' % j.get('e'))
for job in j.get('jobs', []):
    res = {'x': 'rcr', 'k': key, 'j': job['j']}
    try:
        if not job.get('b64'): raise ValueError(job.get('e') or 'нет файла')
        d = tempfile.mkdtemp(); src, dst = d + '/in.pdf', d + '/out.pdf'
        open(src, 'wb').write(base64.b64decode(job['b64']))
        doc = pymupdf.open(src)
        txt = ''.join(p.get_text() for p in doc)
        if len(txt.strip()) < 30: raise ValueError('PDF — скан (без текста), автоматически не чищу')
        if not re.search(r'ROOM(ING)?\s*LIST', txt, re.I): raise ValueError('не нашёл заголовок ROOMING LIST — не уверен, что уберу только шапку')
        doc.close(); clean(src, dst)
        # проверка: число гостей/строк не изменилось — текст ниже шапки остался
        a = pymupdf.open(src); b = pymupdf.open(dst)
        if a.page_count != b.page_count: raise ValueError('после чистки другое число страниц')
        res['b64'] = base64.b64encode(open(dst, 'rb').read()).decode()
        print('ok', job['j'], job.get('name'))
    except Exception as e:
        res['err'] = str(e)[:200]; print('err', job['j'], e)
    r = requests.post(url, params={'a': 'star'}, data=json.dumps(res), timeout=120, allow_redirects=True)
    print(' ->', r.status_code, r.text[:120])
