#!/usr/bin/env python3
"""King Wings — отчёт партнёру после тура (PDF, 2 страницы A4). Работает без Claude: бот кладёт задание в очередь,
робот GitHub (tools/rooming/run_queue.py) вызывает render(job, out) и возвращает PDF боту.

job = {
  "brand": "kw" | "agent" | "none",  # agent — логотип партнёра (job["logo"] = {"b64": …}), none — без логотипа; в обоих King Wings не упоминается
  "hide": ["hotels", "meals", "quote", "gallery", "days"],   # что НЕ показывать партнёру (любое можно не давать)
  "title": "Zoir & Virmala", "guests": 11,
  "days": [{"date": "2026-12-05", "title": "Arrival in Almaty", "hotel": "Mildom Residence, Almaty, Kazakhstan"}, …],
  "meals": 13, "photos_total": 96, "videos": 2,          # любое можно не давать
  "quote": "…", "quote_by": "…", "gallery": "https://…",   # любое можно не давать
  "photos": [{"n": "01.jpg", "b64": "…"} | {"path": "…"}]   # первое — обложка
}
Цен, телефонов поставщиков и паспортных данных в отчёте нет и быть не должно.
"""
import base64, datetime, io, os, re, sys, json
from PIL import Image, ImageOps
from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
NAVY, GOLD, TEAL, INK, MUTE, LINE, PAPER = '#1A1F47', '#E9B13F', '#2F8FA8', '#1B1D2A', '#6B7080', '#DDD9CF', '#FBFAF6'
W, H = 210 * mm, 297 * mm
SLOPE = 0.4   # наклон «крыла» — тот же, что в инвойсе King Wings
MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
_fonts = False


def fonts():
    global _fonts
    if _fonts: return
    f = os.path.join(HERE, 'fonts'); p = os.path.join(HERE, '..', 'fonts')
    for name, path in [('Serif', f + '/Cardo-Regular.ttf'), ('SerifB', f + '/Cardo-Bold.ttf'), ('SerifI', f + '/Cardo-Italic.ttf'),
                       ('Sans', p + '/IBMPlexSans-400.ttf'), ('SansB', p + '/IBMPlexSans-700.ttf')]:
        pdfmetrics.registerFont(TTFont(name, path))
    _fonts = True


def clean(s, n=200):
    s = re.sub(r'[\x00-\x1f\U00010000-\U0010ffff\u2600-\u27bf\ufe0f]', ' ', str(s or ''))
    return re.sub(r'\s+', ' ', s).strip()[:n]


def load(p):
    if p.get('b64'): im = Image.open(io.BytesIO(base64.b64decode(p['b64'])))
    else: im = Image.open(p['path'])
    im = ImageOps.exif_transpose(im).convert('RGB')
    im.thumbnail((1500, 1500))
    return im


def jpeg(im):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=84); b.seek(0); return ImageReader(b)


def cover(c, im, x, y, w, h, focus=0.42):
    """Картинка заполняет прямоугольник (x, y — левый НИЖНИЙ угол), лишнее обрезается; focus — что держать по вертикали (0 верх … 1 низ)."""
    iw, ih = im.size; r = w / h
    if iw / ih > r: nw = int(ih * r); x0 = (iw - nw) // 2; im2 = im.crop((x0, 0, x0 + nw, ih))
    else: nh = int(iw / r); y0 = int((ih - nh) * focus); im2 = im.crop((0, y0, iw, y0 + nh))
    c.drawImage(jpeg(im2), x, y, w, h)


def poly(c, pts, fill):
    p = c.beginPath(); p.moveTo(*pts[0])
    for q in pts[1:]: p.lineTo(*q)
    p.close(); c.setFillColor(fill); c.drawPath(p, stroke=0, fill=1)


def feathers(c, x, ytop, h, w=2.6 * mm, gap=1.5 * mm, cols=(GOLD, TEAL, NAVY)):
    """Три наклонных «пера» (x — левый нижний угол первого, ytop — верх в координатах PDF)."""
    for i, col in enumerate(cols):
        x0 = x + i * (w + gap); d = SLOPE * h
        poly(c, [(x0, ytop - h), (x0 + w, ytop - h), (x0 + w + d, ytop), (x0 + d, ytop)], col)


def text(c, s, x, y, font, size, col=INK, track=0, right=False, center=False):
    c.setFont(font, size); c.setFillColor(col)
    if track:
        t = c.beginText(); wd = pdfmetrics.stringWidth(s, font, size) + track * max(len(s) - 1, 0)
        t.setTextOrigin(x - wd if right else (x - wd / 2 if center else x), y); t.setFont(font, size); t.setCharSpace(track); t.textOut(s); t.setCharSpace(0); c.drawText(t); return wd
    if right: c.drawRightString(x, y, s)
    elif center: c.drawCentredString(x, y, s)
    else: c.drawString(x, y, s)
    return pdfmetrics.stringWidth(s, font, size)


def para(c, s, x, y, w, font, size, lead, col=INK, maxl=99):
    lines = simpleSplit(s, font, size, w)
    if len(lines) > maxl: lines = lines[:maxl]; lines[-1] = lines[-1].rstrip(' ,.;') + '…'
    for l in lines: text(c, l, x, y, font, size, col); y -= lead
    return y


def d_(s): return datetime.date.fromisoformat(str(s)[:10])


def span(a, b):
    if a.year == b.year and a.month == b.month: return '%d–%d %s %d' % (a.day, b.day, MONF[a.month - 1], a.year)
    if a.year == b.year: return '%d %s – %d %s %d' % (a.day, MONF[a.month - 1], b.day, MONF[b.month - 1], b.year)
    return '%d %s %d – %d %s %d' % (a.day, MON[a.month - 1], a.year, b.day, MON[b.month - 1], b.year)


def facts(job):
    days = [d for d in job.get('days') or [] if d.get('date')]
    hotels, cities, countries = [], [], []
    for d in days:
        h = clean(d.get('hotel'))
        if not h or h.startswith(('—', '-')) or '?' in h or re.search(r'departure', h, re.I): continue
        parts = [p.strip() for p in h.split(',') if p.strip()]
        name = parts[0]; ctry = parts[-1] if len(parts) > 1 else ''; city = parts[1] if len(parts) > 2 else ''
        if hotels and hotels[-1][0] == name: hotels[-1][2] += 1
        else: hotels.append([name, city, 1])
        if city and (not cities or cities[-1] != city): cities.append(city)
        if ctry and ctry not in countries: countries.append(ctry)
    return days, hotels, cities, countries


def page1(c, job, ims):
    kw = job.get('brand', 'kw') == 'kw'; hide = set(job.get('hide') or [])
    days, hotels, cities, countries = facts(job)
    all_days = days
    if 'hotels' in hide: hotels = []
    c.setFillColor(PAPER); c.rect(0, 0, W, H, stroke=0, fill=1)
    # --- обложка-«крыло»: фото с наклонным нижним краем
    pw, pl, pr = 98 * mm, 186 * mm, 186 * mm - SLOPE * 98 * mm      # ширина, высота слева и справа
    if ims:
        c.saveState(); p = c.beginPath(); p.moveTo(0, H); p.lineTo(pw, H); p.lineTo(pw, H - pr); p.lineTo(0, H - pl); p.close(); c.clipPath(p, stroke=0, fill=0)
        cover(c, ims[0], 0, H - pl, pw, pl, focus=0.5); c.restoreState()
    else: poly(c, [(0, H), (pw, H), (pw, H - pr), (0, H - pl)], NAVY)
    for i, col in enumerate((GOLD, TEAL, NAVY)):                     # три пера вдоль наклонного края
        o = (2.2 + i * 4.0) * mm; t = 2.5 * mm
        poly(c, [(0, H - pl - o), (pw, H - pr - o), (pw, H - pr - o - t), (0, H - pl - o - t)], col)
    # --- правая колонка
    x = 110 * mm; rw = W - x - 14 * mm; y = H - 20 * mm
    feathers(c, x, y + 4.2 * mm, 5.2 * mm, w=1.5 * mm, gap=1.0 * mm)
    text(c, 'TRIP REPORT', x + 11.5 * mm, y, 'SansB', 8.2, TEAL, track=2.6)
    lg = None
    try:
        if kw: lg = Image.open(os.path.join(HERE, '..', '..', 'logo.png')).convert('RGB')
        elif job.get('brand') == 'agent' and (job.get('logo') or {}).get('b64'):
            raw = Image.open(io.BytesIO(base64.b64decode(job['logo']['b64'])))
            if raw.mode in ('RGBA', 'LA', 'P'):
                raw = raw.convert('RGBA'); bg = Image.new('RGBA', raw.size, (255, 255, 255, 255)); bg.alpha_composite(raw); raw = bg
            lg = raw.convert('RGB'); lg.thumbnail((900, 900))
        if lg:
            bw, bh_ = 32 * mm, 15 * mm; k = min(bw / lg.size[0], bh_ / lg.size[1]); lw, lh = lg.size[0] * k, lg.size[1] * k
            buf = io.BytesIO(); lg.save(buf, 'PNG'); buf.seek(0)
            c.drawImage(ImageReader(buf), W - 14 * mm - lw, y + 6.5 * mm - lh, lw, lh, mask=[236, 255, 236, 255, 236, 255])
    except Exception as e: print('logo skipped:', e)
    y -= 17 * mm
    y = para(c, clean(job.get('title'), 70) or 'Your group', x, y, rw, 'SerifB', 25, 28, NAVY, maxl=3) - 0.5 * mm
    if days:
        a, b = d_(days[0]['date']), d_(days[-1]['date'])
        text(c, span(a, b), x, y, 'Serif', 13.5, INK); y -= 6.6 * mm
    if countries: text(c, ' · '.join(countries), x, y, 'Sans', 9.2, MUTE); y -= 5 * mm
    y -= 3 * mm; c.setStrokeColor(GOLD); c.setLineWidth(1.1); c.line(x, y, x + 22 * mm, y); y -= 8.5 * mm
    # маршрут
    if cities:
        text(c, 'ROUTE', x, y, 'SansB', 7, MUTE, track=1.8); y -= 5.2 * mm
        y = para(c, '  →  '.join(cities[:8]), x, y, rw, 'Serif', 11.5, 14.5, INK, maxl=3) - 4.5 * mm
    # дни
    if days and 'days' not in hide:
        text(c, 'DAY BY DAY', x, y, 'SansB', 7, MUTE, track=1.8); y -= 6 * mm
        show = days[:14]; lead = 9.4 * mm if len(show) <= 9 else (7.6 * mm if len(show) <= 12 else 6.6 * mm)
        for i, d in enumerate(show):
            dt = d_(d['date'])
            text(c, '%02d' % dt.day, x, y - 1.2 * mm, 'SerifB', 13.5, NAVY)
            text(c, MON[dt.month - 1].upper(), x + 8.6 * mm, y + 1.2 * mm, 'SansB', 5.8, TEAL, track=0.8)
            text(c, DOW[dt.weekday()], x + 8.6 * mm, y - 1.7 * mm, 'Sans', 5.8, MUTE)
            ty = para(c, clean(d.get('title'), 90), x + 18.5 * mm, y, rw - 18.5 * mm, 'Sans', 8.8, 10.6, INK, maxl=2)
            two = (y - ty) > 11.5; y -= lead + (3.2 * mm if two else 0)
            if i < len(show) - 1: c.setStrokeColor(LINE); c.setLineWidth(0.4); c.line(x, y + lead - 4.6 * mm, x + rw, y + lead - 4.6 * mm)
        if len(days) > len(show): text(c, '+ %d more days' % (len(days) - len(show)), x, y, 'Sans', 8, MUTE)
    # --- слева под фото: гостиницы
    hx, hy = 14 * mm, H - pl - 24 * mm
    if hotels:
        text(c, 'WHERE THE GROUP STAYED', hx, hy, 'SansB', 7, MUTE, track=1.8); hy -= 6 * mm
        for name, city, n in hotels[:6]:
            text(c, clean(name, 36), hx, hy, 'Serif', 10.5, INK)
            text(c, ('%d night%s' % (n, '' if n == 1 else 's')) + (' · %s' % clean(city, 26) if city else ''), hx + 48 * mm, hy, 'Sans', 7, MUTE); hy -= 6.6 * mm
        if len(hotels) > 6: text(c, '+ %d more' % (len(hotels) - 6), hx, hy, 'Sans', 7, MUTE)
    # --- нижняя полоса с цифрами
    bh = 30 * mm; c.setFillColor(NAVY); c.rect(0, 0, W, bh, stroke=0, fill=1)
    c.setFillColor(GOLD); c.rect(0, bh, W, 0.9 * mm, stroke=0, fill=1)
    nums = []
    if job.get('guests'): nums.append((str(job['guests']), 'guests'))
    if days: nums.append((str(len(days)), 'days'))
    if countries: nums.append((str(len(countries)), 'countr' + ('y' if len(countries) == 1 else 'ies')))
    if hotels: nums.append((str(len(hotels)), 'hotel' + ('' if len(hotels) == 1 else 's')))
    if job.get('meals') and 'meals' not in hide: nums.append((str(job['meals']), 'meals arranged'))
    if job.get('photos_total'): nums.append((str(job['photos_total']), 'photos by the guide'))
    nums = nums[:6]
    if nums:
        cw = (W - 28 * mm) / len(nums)
        for i, (n, lab) in enumerate(nums):
            cx = 14 * mm + cw * i
            text(c, n, cx, 13.2 * mm, 'SerifB', 24, colors_white())
            text(c, lab.upper(), cx, 7.6 * mm, 'SansB', 5.9, GOLD, track=1.2)
            if i: c.setStrokeColor('#3A4070'); c.setLineWidth(0.5); c.line(cx - 4 * mm, 6.5 * mm, cx - 4 * mm + SLOPE * 17 * mm, 23.5 * mm)


def colors_white(): return '#FFFFFF'


def mosaic(c, ims, x, ytop, w, h, cols=3, gap=3.2 * mm):
    """Мозаика: фото в естественных пропорциях по колонкам, колонки выровнены по высоте."""
    if not ims: return
    cols = min(cols, len(ims)); cw = (w - gap * (cols - 1)) / cols; col = [[] for _ in range(cols)]; hh = [0.0] * cols
    for im in ims:
        k = hh.index(min(hh))
        if hh[k] >= h * 0.93: continue
        r = max(0.62, min(1.9, im.size[1] / im.size[0])); col[k].append((im, cw * r)); hh[k] += cw * r + gap
    for k in range(cols):
        if not col[k]: continue
        tot = sum(a for _, a in col[k]); free = h - gap * (len(col[k]) - 1); y = ytop
        for im, a in col[k]:
            ph = a * free / tot; cover(c, im, x + k * (cw + gap), y - ph, cw, ph); y -= ph + gap


def page2(c, job, ims):
    kw = job.get('brand', 'kw') == 'kw'; hide = set(job.get('hide') or [])
    if 'quote' in hide: job = dict(job, quote='', quote_by='')
    if 'gallery' in hide: job = dict(job, gallery='')
    c.setFillColor(PAPER); c.rect(0, 0, W, H, stroke=0, fill=1)
    x = 14 * mm; y = H - 20 * mm
    feathers(c, x, y + 4.2 * mm, 5.2 * mm, w=1.5 * mm, gap=1.0 * mm)
    text(c, 'MOMENTS FROM THE TRIP', x + 11.5 * mm, y, 'SansB', 8.2, TEAL, track=2.6)
    extra = []
    if job.get('photos_total'): extra.append('%d photos' % job['photos_total'])
    if job.get('videos'): extra.append('%d video%s' % (job['videos'], '' if job['videos'] == 1 else 's'))
    if extra: text(c, ' and '.join(extra) + ' taken by the guide during the tour', W - 14 * mm, y, 'Sans', 7.6, MUTE, right=True)
    quote = clean(job.get('quote'), 330); has_q = bool(quote)
    mh = (190 if has_q else 222) * mm
    mosaic(c, ims, x, y - 7 * mm, W - 28 * mm, mh)
    y = y - 7 * mm - mh - 12 * mm
    if has_q:
        text(c, '“', x - 1 * mm, y - 9 * mm, 'SerifB', 54, GOLD)
        qy = para(c, quote, x + 16 * mm, y, W - 28 * mm - 16 * mm - (34 * mm if (kw and job.get('gallery')) else 0), 'SerifI', 13, 17, NAVY, maxl=5)
        by = clean(job.get('quote_by'), 110)
        if by: text(c, '— ' + by, x + 16 * mm, qy - 1.5 * mm, 'Sans', 7.8, MUTE)
    if kw and job.get('gallery'):
        try:
            from reportlab.graphics.barcode.qr import QrCodeWidget
            from reportlab.graphics.shapes import Drawing
            from reportlab.graphics import renderPDF
            q = QrCodeWidget(job['gallery'], barLevel='M'); b = q.getBounds(); s = 26 * mm; dr = Drawing(s, s, transform=[s / (b[2] - b[0]), 0, 0, s / (b[3] - b[1]), 0, 0]); dr.add(q)
            renderPDF.draw(dr, c, W - 14 * mm - s, y - s + 5 * mm)
            text(c, 'ALL PHOTOS & STORY', W - 14 * mm - s / 2, y - s + 1.5 * mm, 'SansB', 5.6, MUTE, track=1, center=True)
        except Exception as e: print('qr:', e)
    # низ
    bh = 22 * mm; c.setFillColor(NAVY); c.rect(0, 0, W, bh, stroke=0, fill=1); c.setFillColor(GOLD); c.rect(0, bh, W, 0.9 * mm, stroke=0, fill=1)
    text(c, 'Thank you for trusting us with your guests.', 14 * mm, 9.2 * mm, 'SerifI', 13, colors_white())
    text(c, 'KING WINGS TRAVEL · CENTRAL ASIA DMC' if kw else 'YOUR GROUND TEAM IN CENTRAL ASIA', W - 14 * mm, 12 * mm, 'SansB', 6.4, GOLD, track=1.4, right=True)
    if kw: text(c, 'kingwingstravel-dmc.com', W - 14 * mm, 7.4 * mm, 'Sans', 7.4, '#C9CCE0', right=True)


def render(job, out):
    fonts()
    if not isinstance(job, dict) or not [d for d in (job.get('days') or []) if isinstance(d, dict) and d.get('date')]: raise ValueError('в задании нет дней тура')
    ims = []
    for p in (job.get('photos') or [])[:10]:
        try: ims.append(load(p))
        except Exception as e: print('photo skipped:', e)
    # обложка — первое вертикальное фото, если есть
    k = next((i for i, im in enumerate(ims) if im.size[1] >= im.size[0] * 1.2), 0) if ims else 0
    if ims: ims.insert(0, ims.pop(k))
    c = canvas.Canvas(out, pagesize=(W, H)); c.setTitle('Trip report — ' + clean(job.get('title'), 80)); c.setAuthor('King Wings Travel' if job.get('brand', 'kw') == 'kw' else 'Ground team')
    page1(c, job, ims); c.showPage()
    q2 = bool(job.get('quote')) and 'quote' not in (job.get('hide') or [])
    if len(ims) > 1 or q2: page2(c, job, ims[1:]); c.showPage()
    c.save()
    return {'pages': 2 if (len(ims) > 1 or q2) else 1, 'photos': len(ims), 'bytes': os.path.getsize(out)}


if __name__ == '__main__':
    j = json.load(open(sys.argv[1], encoding='utf-8')); print(render(j, sys.argv[2]))
