"""Рилс с хуками из фото — без Claude (16.12.2026).
Схема владельца (claude/reels-new-scheme-2026-12-14): первые 2 с — самый сильный кадр + крупный текст по-английски;
смена кадра каждые 1,2–1,3 с, лёгкий зум / панорама, белая вспышка на стыке; конец — «Want to come here with your family?» + жёлтая
плашка «DM us: PRICE». 1080×1920, 30 кадров/с, без музыки (тихая дорожка), текст в безопасной зоне y 300–1450.

Вызов из tools/rooming/run_queue.py (очередь бота, ключ reels) или вручную:
    python tools/reels/render.py job.json out.mp4
job = {"hook": "...", "lines": ["...", ...], "photos": [{"n": "01.jpg", "b64": "..."} или {"path": "..."}]}
"style": "list" + ровно 3 строки в lines + минимум 4 кадра — формат «список»: кадр 1 — заголовок, кадры 2–4 — ответы 1, 2, 3, без концовки.
"style": "overlay" — готовый ролик (один кадр-видео с "path"): только хук в начале и ник, монтаж и звук сохраняются (render_overlay).
С 01.01.2027 ролик может быть и только из видео владельца (3–4 коротких видео, без фото): кадры с "video": true.
"""
import base64, io, json, os, re, shutil, subprocess, sys
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, 'Montserrat-ExtraBold.ttf')
YELLOW = (255, 212, 0)
HANDLE = '@king_wings_travel'
END_Q = 'Want to come here with your family?'   # 23.12.2026: для туриста (B2C); текст на видео по-английски — решение владельца
END_CTA = 'DM us: PRICE'
SAFE_TOP, SAFE_BOTTOM = 300, 1450


def clean(t, n=60):
    """Только буквы, которые есть в шрифте (без эмодзи), одна строка."""
    t = re.sub(r'\s+', ' ', str(t or '')).strip()
    t = ''.join(c for c in t if 31 < ord(c) < 0x250 or c in '–—’‘“”…')
    return t[:n].strip()


def font(size):
    return ImageFont.truetype(FONT, size)


def wrap(draw, text, fnt, maxw):
    words, lines, cur = text.split(' '), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=fnt) <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines


def fit(text, size, maxw, maxlines, minsize=56):
    d = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    while True:
        f = font(size); ls = wrap(d, text, f, maxw)
        if (len(ls) <= maxlines and all(d.textlength(l, font=f) <= maxw for l in ls)) or size <= minsize:
            mw = maxw                         # выровнять строки по длине (без «висячего» слова)
            while len(ls) > 1 and mw > 300:
                t = wrap(d, text, f, mw - 30)
                if len(t) != len(ls) or any(d.textlength(l, font=f) > mw - 30 for l in t): break
                ls, mw = t, mw - 30
            return f, ls
        size -= 6


def text_block(layer, text, cy, size, maxlines=3, fill=(255, 255, 255), stroke=9):
    """Белый текст с чёрной обводкой, по центру, середина блока на высоте cy."""
    d = ImageDraw.Draw(layer)
    f, ls = fit(text, size, W - 150, maxlines)
    lh = int(f.size * 1.14); y = int(cy - lh * len(ls) / 2)
    y = max(SAFE_TOP, min(y, SAFE_BOTTOM - lh * len(ls)))
    for l in ls:
        w = d.textlength(l, font=f)
        d.text(((W - w) / 2, y), l, font=f, fill=fill + (255,), stroke_width=stroke, stroke_fill=(0, 0, 0, 255))
        y += lh
    return layer


def plate(layer, text, cy, size=84):
    d = ImageDraw.Draw(layer)
    f, ls = fit(text, size, W - 260, 1)
    t = ls[0]; w = d.textlength(t, font=f); px, py = 52, 30
    box = [(W - w) / 2 - px, cy - f.size / 2 - py, (W + w) / 2 + px, cy + f.size / 2 + py]
    d.rounded_rectangle(box, radius=28, fill=YELLOW + (255,))
    bb = d.textbbox((0, 0), t, font=f)
    d.text(((W - w) / 2, cy - (bb[1] + bb[3]) / 2), t, font=f, fill=(17, 17, 17, 255))
    return layer


def new_layer(dark=0):
    return Image.new('RGBA', (W, H), (0, 0, 0, int(255 * dark)))


def handle(layer):
    d = ImageDraw.Draw(layer); f = font(40); w = d.textlength(HANDLE, font=f)
    d.text(((W - w) / 2, SAFE_TOP + 10), HANDLE, font=f, fill=(255, 255, 255, 235), stroke_width=4, stroke_fill=(0, 0, 0, 200))
    return layer


def prep(layer):
    """RGBA-слой PIL → (BGR с умноженной альфой, 255-альфа ×3) для быстрого наложения в uint8."""
    a = np.asarray(layer, dtype=np.uint8)
    al = a[:, :, 3]
    if not al.any(): return None
    bgr = cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR)
    al3 = cv2.merge([al, al, al])
    pm = cv2.multiply(bgr, al3, scale=1 / 255.0)
    return pm, cv2.bitwise_not(al3)


def over(frame, ov, k=1.0):
    if ov is None or k <= 0: return frame
    pm, inv = ov
    if k < 1:
        pm = cv2.convertScaleAbs(pm, alpha=k)
        inv = cv2.bitwise_not(cv2.convertScaleAbs(cv2.bitwise_not(inv), alpha=k))
    return cv2.add(cv2.multiply(frame, inv, scale=1 / 255.0), pm)


def load(p):
    if p.get('b64'):
        im = Image.open(io.BytesIO(base64.b64decode(p['b64'])))
    else:
        im = Image.open(p['path'])
    im = ImageOps.exif_transpose(im).convert('RGB')
    a = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)
    h, w = a.shape[:2]
    CW, CH = round(W * 1.10), round(H * 1.10)   # запас на зум
    s = max(CW / w, CH / h)
    cov = cv2.resize(a, (max(CW, round(w * s)), max(CH, round(h * s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    if w / h < 0.80:                        # вертикальное фото — на весь экран (небольшая панорама, если шире 9:16)
        return cov
    # горизонтальное / квадратное: всё фото целиком по ширине, фон — оно же, размытое и затемнённое (люди по краям не обрезаются)
    x0, y0 = (cov.shape[1] - CW) // 2, (cov.shape[0] - CH) // 2
    bg = cov[y0:y0 + CH, x0:x0 + CW]
    small = cv2.GaussianBlur(cv2.resize(bg, (CW // 4, CH // 4), interpolation=cv2.INTER_AREA), (0, 0), 9)
    bg = cv2.convertScaleAbs(cv2.resize(small, (CW, CH), interpolation=cv2.INTER_LINEAR), alpha=0.55)
    fh = round(h * CW / w)
    fg = cv2.resize(a, (CW, fh), interpolation=cv2.INTER_AREA if CW < w else cv2.INTER_CUBIC)
    y = max(0, min(CH - fh, round((CH - fh) * 0.46)))
    bg[y:y + fh] = fg[:CH - y]
    return bg


def is_clip(p):
    return bool(p.get('video')) or str(p.get('n') or p.get('path') or '').lower().endswith(('.mp4', '.mov', '.clip'))


def fit_frame(a):
    """Кадр видео → ровно 1080×1920: вертикальный — на весь экран, горизонтальный — целиком по ширине на размытом фоне."""
    h, w = a.shape[:2]
    s = max(W / w, H / h)
    cov = cv2.resize(a, (max(W, round(w * s)), max(H, round(h * s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    x0, y0 = (cov.shape[1] - W) // 2, (cov.shape[0] - H) // 2
    cov = cov[y0:y0 + H, x0:x0 + W]
    if w / h < 0.80: return np.ascontiguousarray(cov)
    small = cv2.GaussianBlur(cv2.resize(cov, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 9)
    bg = cv2.convertScaleAbs(cv2.resize(small, (W, H), interpolation=cv2.INTER_LINEAR), alpha=0.55)
    # 01.01.2027: горизонтальное видео было мелким (треть экрана). Увеличиваем в 1,7 раза и срезаем края по бокам:
    # остаётся ~60% ширины кадра (люди в центре целы), картинка занимает больше половины экрана. На весь экран не тянем — срежет людей и замылит.
    z = min(1.7, H / max(1.0, h * W / w))
    fw, fh = round(W * z), min(H, round(h * W / w * z))
    fg = cv2.resize(a, (fw, fh), interpolation=cv2.INTER_AREA if fw < w else cv2.INTER_LINEAR)
    x0 = (fw - W) // 2
    fg = fg[:, x0:x0 + W]
    y = max(0, min(H - fh, round((H - fh) * 0.46)))
    bg[y:y + fh] = fg
    return bg


class Clip:
    """Короткое видео владельца (23.12.2026): берём начало, кадры отдаём по одному (30 к/с), память не копим."""
    def __init__(self, p):
        if p.get('b64'):
            import tempfile
            f = tempfile.NamedTemporaryFile(suffix='.mp4', delete=False); f.write(base64.b64decode(p['b64'])); f.close()
            self.path = f.name
        else:
            self.path = p['path']
        cap = cv2.VideoCapture(self.path)
        ok, fr = cap.read()
        if not ok: raise ValueError('видео не читается')
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        self.fps = fps if 5 <= fps <= 121 else 30
        n = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
        self.seconds = n / self.fps if n > 1 else 1.0
        cap.release()

    def frames(self, nf, skip=0.0):
        """skip (01.01.2027): сколько секунд пропустить в начале — первые мгновения съёмки с телефона обычно дрожат."""
        cap = cv2.VideoCapture(self.path); last = None; idx = 0; out = 0
        while out < nf:
            ok, fr = cap.read()
            if not ok: break
            t = idx / self.fps - skip; idx += 1
            if t < -1e-6: continue
            cur = None
            while out < nf and out / FPS <= t + 1e-6:
                if cur is None: cur = fit_frame(fr)
                last = cur; out += 1
                yield cur
        cap.release()
        while out < nf and last is not None:      # видео короче, чем нужно — держим последний кадр
            out += 1
            yield last


def shot(img, t, i):
    """Кадр в момент t∈[0,1]: вертикальное фото — медленный зум, горизонтальное — панорама."""
    h, w = img.shape[:2]
    e = t * t * (3 - 2 * t)                 # плавно
    zin = i % 2 == 0
    z = 1.0 + 0.085 * (e if zin else 1 - e)
    cw, ch = W * 1.10 / z, H * 1.10 / z
    cw, ch = min(cw, w), min(ch, h)
    spare = w - cw
    if spare > 40:                          # есть куда ехать по горизонтали
        lo, hi = 0.5 - min(0.5, 0.30), 0.5 + min(0.5, 0.30)
        f = lo + (hi - lo) * (e if i % 4 < 2 else 1 - e)
        x0 = spare * f
    else:
        x0 = spare / 2
    y0 = (h - ch) * 0.42
    M = np.float32([[W / cw, 0, -x0 * W / cw], [0, H / ch, -y0 * H / ch]])
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def ffmpeg_bin():
    b = shutil.which('ffmpeg')
    if b: return b
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def render(job, out, kbps=3300):
    photos = [p for p in job.get('photos', []) if p.get('b64') or p.get('path')][:8]
    hook = clean(job.get('hook')) or 'Ever been to Kazakhstan?'
    lines = [clean(x, 40) for x in (job.get('lines') or [])]
    lines = [x for x in lines if x][:3]
    imgs = []
    for p in photos:
        if is_clip(p):
            try: imgs.append(Clip(p))
            except Exception as e: print('clip skipped:', e)
        else:
            imgs.append(load(p))
    n = len(imgs)
    if n < 3: raise ValueError('мало кадров: %d' % n)
    # 01.01.2027: формат «список» (разбор топовых роликов: список и польза сильнее «настроения»): кадр 1 — хук-заголовок,
    # кадры 2–4 — три пронумерованных ответа; концовки-плашки нет (призыв — в подписи), ролик зацикливается на первый кадр.
    is_list = job.get('style') == 'list' and len(lines) == 3 and n >= 4
    mid = 1.2 if n >= 7 else 1.3
    if is_list:
        durs = [2.2] + [2.6 if 1 <= i <= 3 else mid for i in range(1, n)]
    else:                                      # 01.01.2027: концовки-плашки больше нет (призыв — в подписи), ролик зацикливается на первый кадр
        durs = [2.0] + [mid] * (n - 1)
    for i, it in enumerate(imgs):              # видео: начало ролика — до 3 с, в середине — до 2,4 с; не длиннее самого видео
        if isinstance(it, Clip):
            want = 3.0 if i == 0 else 2.4
            if is_list: want = 2.2 if i == 0 else 2.6 if i <= 3 else 1.6
            durs[i] = max(durs[i], min(want, max(1.2, it.seconds))) if not is_list else min(durs[i], max(1.2, it.seconds)) if it.seconds < durs[i] else durs[i]

    ov_handle = prep(handle(new_layer()))
    ov_hook = prep(text_block(new_layer(0.22), hook, 640, 124, maxlines=4, stroke=11))
    ov_line = {}
    for k, txt in enumerate(lines):
        if is_list:                          # ответ k+1 на кадре k+2: жёлтая цифра + крупный текст, сверху мелко — заголовок списка
            lay = new_layer(0.18)
            text_block(lay, hook, 400, 46, maxlines=2, stroke=5)
            plate(lay, str(k + 1), 640, 110)
            text_block(lay, txt, 860, 100, maxlines=3, stroke=10)
            ov_line[k + 1] = prep(lay)
            continue
        idx = 2 + 2 * k                      # фото 3, 5, 7
        if idx < n: ov_line[idx] = prep(text_block(new_layer(), txt, 520, 88, maxlines=2))
    white = np.full((H, W, 3), 255, np.uint8)

    cmd = [ffmpeg_bin(), '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-',
           '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-shortest',
           '-c:v', 'libx264', '-preset', 'medium', '-b:v', '%dk' % kbps, '-maxrate', '%dk' % int(kbps * 1.15), '-bufsize', '%dk' % (kbps * 2),
           '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '48k', out]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    total = 0
    for i, img in enumerate(imgs):
        nf = round(durs[i] * FPS)
        # видео длиннее нужного куска — берём не самое начало, а чуть дальше (до 1 с), чтобы кадр был спокойнее
        gen = img.frames(nf, min(1.0, max(0.0, (img.seconds - durs[i]) / 2))) if isinstance(img, Clip) else None
        for k in range(nf):
            fr = next(gen).copy() if gen is not None else shot(img, k / max(1, nf - 1), i)
            if i == 0:
                fr = over(fr, ov_hook, min(1.0, (k + 1) / 5))
            elif i in ov_line and is_list:
                fr = over(fr, ov_line[i], min(1.0, (k + 1) / 4))
            elif i in ov_line:
                fr = over(fr, ov_line[i], min(1.0, (k + 1) / 4))
            fr = over(fr, ov_handle)
            if i > 0 and k < 3:              # белая вспышка на стыке
                a = (0.6, 0.35, 0.15)[k]
                fr = cv2.addWeighted(fr, 1 - a, white, a, 0)
            ff.stdin.write(fr.tobytes()); total += 1
    ff.stdin.close()
    if ff.wait() != 0: raise RuntimeError('ffmpeg не собрал видео')
    size = os.path.getsize(out)
    if size > 6_800_000 and kbps > 1800:      # держим файл лёгким
        return render(job, out, kbps=int(kbps * 6_300_000 / size))
    return {'seconds': round(total / FPS, 1), 'bytes': size, 'photos': n, 'hook': hook, 'lines': lines, 'style': 'list' if is_list else 'plain'}


# ===== 01.01.2027: исходники с телефона (папка Диска «Медиа для соцсетей») и хук на готовый ролик =====
def download_chunks(ask, fid, size, dst, chunk=6_000_000):
    """Файл с Диска кусками. ask(j) → ответ бота на j = file:<id>:<с>:<сколько> ({ok, b64} или {ok: False, e})."""
    off = 0
    with open(dst, 'wb') as f:
        while True:
            rr = ask('file:%s:%d:%d' % (fid, off, chunk))
            if not rr.get('ok'): raise ValueError('файл с Диска: %s' % (rr.get('e') or 'нет ответа'))
            b = base64.b64decode(rr.get('b64') or '')
            f.write(b); off += len(b)
            if len(b) < chunk or (size and off >= size): break
    if size and off != size: raise ValueError('файл с Диска скачан не полностью: %d из %d' % (off, size))
    return off


def prepare_photo(src, dst):
    """Фото с телефона (HEIC, PNG, большой JPEG) → JPEG не шире 2400, с правильным поворотом."""
    try:
        import pillow_heif; pillow_heif.register_heif_opener()
    except Exception: pass
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    im.thumbnail((2400, 2400))
    im.save(dst, 'JPEG', quality=90)
    return dst


def prepare_clip(src, dst, seconds=20, audio=False):
    """Видео с телефона (4K, HEVC, повёрнутое) → обычный mp4 1080 по короткой стороне, 30 к/с, первые seconds секунд."""
    cmd = [ffmpeg_bin(), '-y', '-loglevel', 'error', '-i', src, '-t', str(seconds),
           '-vf', "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)',fps=30,format=yuv420p",
           '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20']
    cmd += ['-c:a', 'aac', '-b:a', '160k'] if audio else ['-an']
    cmd += ['-movflags', '+faststart', dst]
    if subprocess.run(cmd).returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) < 1000:
        raise RuntimeError('не смог прочитать видео ' + os.path.basename(src))
    return dst


def render_overlay(job, out, seconds=90):
    """Готовый (уже смонтированный) ролик: ставим хук на первые 2,6 с и ник; монтаж и звук не трогаем."""
    src = [p for p in job.get('photos', []) if p.get('path')]
    if not src: raise ValueError('нет готового видео')
    path = src[0]['path']
    hook = clean(job.get('hook')) or 'Ever been to Kazakhstan?'
    d = os.path.dirname(os.path.abspath(out)) or '.'
    lay = new_layer(0.18); text_block(lay, hook, 560, 118, maxlines=3, stroke=10); handle(lay)
    hk = os.path.join(d, 'ov_hook.png'); lay.save(hk)
    hd = os.path.join(d, 'ov_handle.png'); handle(new_layer()).save(hd)
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 30.0; nfr = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0; cap.release()
    dur = min(seconds, nfr / fps if nfr else seconds)
    kbps = int(max(1800, min(6000, 28_000_000 * 8 / max(dur, 1) / 1000 - 160)))
    fc = ('[0:v]scale=%d:%d:force_original_aspect_ratio=decrease,pad=%d:%d:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=%d[v0];'
          "[v0][1:v]overlay=enable='lte(t,2.6)'[v1];[v1][2:v]overlay=enable='gt(t,2.6)'[v]") % (W, H, W, H, FPS)
    cmd = [ffmpeg_bin(), '-y', '-loglevel', 'error', '-i', path, '-loop', '1', '-i', hk, '-loop', '1', '-i', hd, '-t', '%.2f' % dur,
           '-filter_complex', fc, '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p',
           '-b:v', '%dk' % kbps, '-maxrate', '%dk' % int(kbps * 1.3), '-bufsize', '%dk' % (kbps * 2), '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]
    if subprocess.run(cmd).returncode != 0: raise RuntimeError('ffmpeg не поставил хук на готовый ролик')
    return {'seconds': round(dur, 1), 'bytes': os.path.getsize(out), 'photos': 1, 'hook': hook, 'lines': [], 'style': 'overlay'}


if __name__ == '__main__':
    job = json.load(open(sys.argv[1], encoding='utf-8'))
    print(render_overlay(job, sys.argv[2]) if job.get('style') == 'overlay' else render(job, sys.argv[2]))
