"""Превью ссылки путеводителя для WhatsApp / Telegram (09.12.2026, владелец).

Делает g/CODE/og.jpg (1200x630, ~40-80 КБ) и теги og:* для шапки страницы.
Картинку скачивает WhatsApp, а не турист — путеводитель не тяжелеет.
В превью только открытое: название тура, даты, страны, логотип. Никаких имён, комнат, телефонов, кодов.
Логотип: как в путеводителе. Только агент (TravelConnect и т.п.) — King Wings нигде, ни на картинке, ни в тексте.

Из publish.py:  ogcard.make(html, d, code, title, lang, agent_logo)  -> строка тегов для <head>
Старая группа (без пересборки):  python3 tools/ogcard.py g/CODE   — дописывает теги в уже опубликованную страницу.
"""
import os, re, io, sys, json, base64, hashlib, html as H
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SITE = 'https://trip.kingwingstravel-dmc.com'
W, HT = 1200, 630
NAVY, NAVY2, TEAL, WHITE, SOFT = (28, 38, 66), (37, 50, 86), (78, 177, 193), (255, 255, 255), (196, 210, 232)
CN = {'kz': 'Kazakhstan', 'uz': 'Uzbekistan', 'kg': 'Kyrgyzstan', 'tj': 'Tajikistan', 'tm': 'Turkmenistan'}
LABEL = {'id': 'PANDUAN PERJALANAN', 'ms': 'PANDUAN PERJALANAN', 'ru': 'ПУТЕВОДИТЕЛЬ', 'en': 'TRIP GUIDE'}
DESC = {'id': 'Panduan perjalanan grup Anda', 'ms': 'Panduan perjalanan kumpulan anda', 'ru': 'Путеводитель вашей группы',
        'en': "Your group's trip guide"}
MARK = '<!--og-->'


def _font(text, bold, size):
    """IBM Plex (как на сайте) — латиница; кириллица и прочее — DejaVu; иначе встроенный шрифт."""
    plex = os.path.join(HERE, 'fonts', f'IBMPlexSans-{700 if bold else 400}.ttf')
    latin = all(ord(c) < 0x250 or c in '–—·«»’‘“”…•' for c in text)
    for p in ([plex] if latin else []) + [f'/usr/share/fonts/truetype/dejavu/DejaVuSans{"-Bold" if bold else ""}.ttf', plex]:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)


def _wrap(d, text, font, width):
    lines, cur = [], ''
    for w in text.split():
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=font) <= width or not cur: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines


def _logo_imgs(html, agent_logo):
    if agent_logo:   # только бренд агента
        return [agent_logo]
    m = re.search(r'"logo": \{"mode": "([\w+]+)", "imgs": \[([^\]]*)\]', html or '')
    mode, imgs = (m.group(1), re.findall(r'"(data:image/[^"]+)"', m.group(2))) if m else ('kw', [])
    imgs = [x.replace('\\/', '/') for x in imgs]
    kw = os.path.join(REPO, 'logo.png')
    if mode == 'none': return []
    if mode == 'agent': return imgs[:1]
    if mode == 'two': return imgs[:2]
    if mode == 'kw+agent': return [kw] + imgs[:1]
    return [kw]


def _open(src):
    if src.startswith('data:'):
        return Image.open(io.BytesIO(base64.b64decode(src.split(',', 1)[1]))).convert('RGBA')
    return Image.open(src).convert('RGBA')


def picture(title, lang, countries, logos):
    im = Image.new('RGB', (W, HT), NAVY)
    d = ImageDraw.Draw(im)
    # горы справа внизу — один спокойный силуэт, без шума
    d.polygon([(560, HT), (760, 420), (850, 490), (980, 330), (1090, 450), (1200, 380), (1200, HT)], fill=NAVY2)
    d.polygon([(905, 400), (980, 330), (1040, 395), (1010, 385), (980, 405), (950, 390)], fill=(214, 226, 242))
    d.rectangle([0, HT - 14, W, HT], fill=TEAL)
    x0, y = 72, 64
    # логотипы на белой плашке
    if logos:
        pics = []
        for s in logos:
            try:
                p = _open(s); h = 88; p = p.resize((max(1, int(p.width * h / p.height)), h), Image.LANCZOS)
                if p.width > 360: p = p.resize((360, max(1, int(p.height * 360 / p.width))), Image.LANCZOS)
                pics.append(p)
            except Exception: pass
        if pics:
            pw = sum(p.width for p in pics) + 32 * (len(pics) - 1) + 48; ph = max(p.height for p in pics) + 36
            d.rounded_rectangle([x0, y, x0 + pw, y + ph], 18, fill=WHITE)
            cx = x0 + 24
            for p in pics:
                im.paste(p, (cx, y + (ph - p.height) // 2), p); cx += p.width + 32
            y += ph + 44
    if y == 64: y = 120
    lab = LABEL.get(lang, LABEL['en'])
    d.text((x0, y), lab, font=_font(lab, True, 30), fill=TEAL); y += 52
    name, dates = (title.rsplit(' · ', 1) + [''])[:2] if ' · ' in title else (title, '')
    if name.upper().startswith(lab + ' · '): name = name[len(lab) + 3:]   # «Panduan Perjalanan · …» — не повторять подпись
    for size in (76, 66, 58, 50, 44):
        f = _font(name, True, size); lines = _wrap(d, name, f, W - x0 - 300)
        if len(lines) <= 2: break
    lines = lines[:3]
    for ln in lines:
        d.text((x0, y), ln, font=f, fill=WHITE); y += int(size * 1.18)
    y += 14
    if dates:
        d.text((x0, y), dates, font=_font(dates, False, 38), fill=SOFT); y += 56
    route = ' · '.join(CN[c] for c in countries if c in CN)
    if route:
        fr = _font(route, False, 30)
        d.text((x0, min(y + 10, HT - 80)), route, font=fr, fill=TEAL)
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=82, optimize=True, progressive=True)
    return buf.getvalue()


def tags(code, title, lang, jpg, kw_shown):
    v = hashlib.sha256(jpg).hexdigest()[:10]   # WhatsApp кэширует — новая картинка = новый адрес
    desc = DESC.get(lang, DESC['en']) + (' · King Wings Travel' if kw_shown else '')
    e = lambda s: H.escape(s, quote=True)
    t = (f'{MARK}<meta property="og:type" content="website"><meta property="og:title" content="{e(title)}">'
         f'<meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{SITE}/g/{code}/">'
         f'<meta property="og:image" content="{SITE}/g/{code}/og.jpg?v={v}"><meta property="og:image:width" content="{W}">'
         f'<meta property="og:image:height" content="{HT}"><meta property="og:image:type" content="image/jpeg">'
         f'<meta name="twitter:card" content="summary_large_image">')
    if kw_shown: t += '<meta property="og:site_name" content="King Wings Travel">'
    return t + MARK


def make(html, d, code, title, lang, agent_logo=None):
    m = re.search(r'"countries": \[([^\]]*)\]', html or '')
    countries = re.findall(r'"(\w\w)"', m.group(1)) if m else []
    logos = _logo_imgs(html, agent_logo)
    jpg = picture(title, lang, countries, logos)
    open(os.path.join(d, 'og.jpg'), 'wb').write(jpg)
    kw_shown = not agent_logo and any(not s.startswith('data:') for s in logos)
    return tags(code, title, lang, jpg, kw_shown)


def patch(d):
    """Уже опубликованная группа: страницу не пересобираем, только шапку (до шифра)."""
    p = os.path.join(d, 'index.html'); h = open(p, encoding='utf8').read()
    code = os.path.basename(os.path.normpath(d))
    title = H.unescape(re.search(r'<title>(.*?)</title>', h, re.S).group(1))
    lang = (re.search(r'<html lang="(\w+)"', h) or [None, 'en'])[1]
    m = re.search(r'<form class="c" id="f"><img src="(data:image/[^"]+)"', h)   # только агент
    tg = make('', d, code, title, lang, m.group(1) if m else None)
    h = re.sub(re.escape(MARK) + '.*?' + re.escape(MARK), '', h, flags=re.S)
    h = h.replace('</title>', '</title>' + tg, 1)
    open(p, 'w', encoding='utf8').write(h)
    print('ok', code, title, '· agent-only' if m else '· King Wings')


if __name__ == '__main__':
    for a in sys.argv[1:]: patch(a)
