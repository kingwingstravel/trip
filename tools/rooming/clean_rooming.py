"""Чистый руминг для гостиницы: оригинал партнёра как есть, убраны только
шапка партнёра (логотип, название, адрес, телефон) и номера телефонов.
Текст удаляется по-настоящему (redaction), а не закрашивается сверху."""
import re, sys, pymupdf

PHONE = re.compile(r'^[\(\[]?\+?\d[\d\-\s\.]{5,}\d[\)\]]?[,;:]?$')
TEL_WORD = re.compile(r'^(tel|telp|phone|ph|hp|mobile|mob|whatsapp|wa|fax)[\.:]*$', re.I)

def clean(src, dst):
    doc = pymupdf.open(src)
    partner = []
    for pno, page in enumerate(doc):
        blocks = page.get_text('blocks')
        # верх страницы до заголовка ROOMING LIST — шапка партнёра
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
        # телефоны по всей странице
        words = page.get_text('words')
        for i, w in enumerate(words):
            t = w[4]
            digits = re.sub(r'\D', '', t)
            prev = words[i - 1][4] if i else ''
            is_tel = (PHONE.match(t) and len(digits) >= 7 and not re.search(r'[A-Za-z/]', t)
                      and (t.startswith(('(', '+')) or TEL_WORD.match(prev) or prev.upper().startswith('T/L')))
            if is_tel or TEL_WORD.match(t):
                page.add_redact_annot(pymupdf.Rect(w[:4]), fill=(1, 1, 1))
        # название партнёра, если повторяется ниже (подвал и т.п.)
        if partner:
            for s in partner[:1]:
                for r in page.search_for(s):
                    page.add_redact_annot(r, fill=(1, 1, 1))
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_REMOVE)
    doc.save(dst, garbage=4, deflate=True)
    return partner

if __name__ == '__main__':
    print(clean(sys.argv[1], sys.argv[2]))
