"""Hotel facade photos: tools/hotels/urls.json -> h/<slug>.jpg (900x506, 16:9) + h/index.json {slug or alias: file}.
Runs in GitHub Actions (workflow «Hotel photos»). Keeps files that already exist; a broken URL is skipped, not fatal."""
import json, os, io, sys, urllib.request
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(os.path.dirname(here)); out = os.path.join(root, 'h')
os.makedirs(out, exist_ok=True)
cfg = json.load(open(os.path.join(here, 'urls.json'), encoding='utf8'))
idx = {}
for slug, v in cfg.items():
    if slug.startswith('_'): continue
    fn = slug + '.jpg'; p = os.path.join(out, fn)
    if not os.path.exists(p) or v.get('refresh'):
        try:
            req = urllib.request.Request(v['url'], headers={'User-Agent': 'Mozilla/5.0 (King Wings guide)'})
            im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert('RGB')
            W, H = im.size; t = 16 / 9
            if W / H > t: nw = int(H * t); im = im.crop(((W - nw) // 2, 0, (W - nw) // 2 + nw, H))
            else: nh = int(W / t); im = im.crop((0, (H - nh) // 2, W, (H - nh) // 2 + nh))
            im.resize((900, 506), Image.LANCZOS).save(p, 'JPEG', quality=80, optimize=True, progressive=True)
            print('ok', slug, os.path.getsize(p))
        except Exception as e:
            print('SKIP', slug, e); continue
    for k in [slug] + list(v.get('aliases', [])): idx[k] = fn
json.dump(idx, open(os.path.join(out, 'index.json'), 'w'), ensure_ascii=False, sort_keys=True)
print('index', len(idx))
