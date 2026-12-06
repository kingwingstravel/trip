"""Чистый руминг для гостиницы: оригинал партнёра как есть, убраны только
шапка партнёра (логотип, название, адрес, телефон) и номера телефонов.
Текст удаляется по-настоящему (redaction), а не закрашивается сверху.
06.12.2026: рамки удаления — только середина строки (иначе задевало соседнюю строку:
«MAHPAR» → «MA»), и после чистки проверка: каждое слово оригинала, кроме удалённых, на месте."""
import re, sys
from collections import Counter
import pymupdf

PHONE = re.compile(r'^[\(\[]?\+?\d[\d\-\s\.]{5,}\d[\)\]]?[,;:]?$')
TEL_WORD = re.compile(r'^(tel|telp|phone|ph|hp|mobile|mob|whatsapp|wa|fax)[\.:]*$', re.I)

def tight(r):
    r = pymupdf.Rect(r); h = r.height
    return pymupdf.Rect(r.x0 + 0.3, r.y0 + h * 0.3, r.x1 - 0.3, r.y1 - h * 0.3)

def clean(src, dst):
    doc = pymupdf.open(src)
    partner, drop, keep = [], [], []
    for pno, page in enumerate(doc):
        blocks = page.get_text('blocks')
        title_y = None
        for b in blocks:
            if re.search(r'ROOM(ING)?\s*LIST', b[4], re.I):
                title_y = b[1]; break
        if title_y is None: title_y = 75
        head = pymupdf.Rect(0, 0, page.rect.width, title_y - 2)
        if pno == 0:
            for b in blocks:
                if b[3] <= title_y - 2 and b[4].strip():
                    partner += [l.strip() for l in b[4].splitlines() if len(l.strip()) > 3]
        page.add_redact_annot(head, fill=(1, 1, 1))
        words = page.get_text('words')
        gone = set()
        for i, w in enumerate(words):
            if w[3] <= title_y - 2: gone.add(i); continue
            t = w[4]; digits = re.sub(r'\D', '', t); prev = words[i - 1][4] if i else ''
            is_tel = (PHONE.match(t) and len(digits) >= 7 and not re.search(r'[A-Za-z/]', t)
                      and (t.startswith(('(', '+')) or TEL_WORD.match(prev) or prev.upper().startswith('T/L')))
            if is_tel or TEL_WORD.match(t):
                page.add_redact_annot(tight(w[:4]), fill=(1, 1, 1)); gone.add(i)
        if partner:
            for s in partner[:1]:
                for r in page.search_for(s):
                    page.add_redact_annot(tight(r), fill=(1, 1, 1))
                    for i, w in enumerate(words):
                        if pymupdf.Rect(w[:4]).intersects(tight(r)): gone.add(i)
        keep.append(Counter(w[4] for i, w in enumerate(words) if i not in gone))
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_REMOVE)
    doc.save(dst, garbage=4, deflate=True)
    # проверка: всё, что не удаляли, осталось слово в слово
    out = pymupdf.open(dst)
    for pno, page in enumerate(out):
        have = Counter(w[4] for w in page.get_text('words'))
        lost = keep[pno] - have
        if lost: raise ValueError('после чистки пропали слова на стр. %d: %s' % (pno + 1, ', '.join(list(lost)[:8])))
    return partner

if __name__ == '__main__':
    print(clean(sys.argv[1], sys.argv[2]))
