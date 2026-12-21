"""Закрытие путеводителя через 30 дней после тура (22.12.2026, владелец: «не может вечно стоять, пусть скачают»).

Работает без Claude и без роботов: проверка стоит в самой странице (экран PIN, до расшифровки).
Последний день тура + 30 дней путеводитель открыт; с 31-го дня вместо PIN — «путеводитель закрыт, фото — у вашего агента».
Телефон, где введён код команды (владелец, Санжар, гид), открывает и дальше.
Данные группы никуда не удаляются: таблица, фото и видео остаются на Диске.

Из publish.py:  closegate.apply(wrap, code, end, lang)   (end = 'ГГГГ-ММ-ДД', последний день тура)
Старая группа без пересборки:  python3 tools/closegate.py CODE ГГГГ-ММ-ДД
Изменить срок одной группы: тот же вызов с другой датой.  Снять закрытие: дата «-».
"""
import os, re, sys, json, datetime

KEEP = 30
MSG = {
 'id': 'Panduan perjalanan ini sudah ditutup. Panduan terbuka selama 30 hari setelah perjalanan.<br><br>Perlu foto perjalanan? Silakan hubungi agen perjalanan Anda.',
 'ms': 'Panduan perjalanan ini telah ditutup. Panduan dibuka selama 30 hari selepas perjalanan.<br><br>Perlukan gambar perjalanan? Sila hubungi ejen pelancongan anda.',
 'ru': 'Путеводитель закрыт. Он открыт 30 дней после поездки.<br><br>Нужны фото из поездки? Напишите вашему агенту.',
 'ko': '이 여행 가이드는 종료되었습니다. 여행 후 30일 동안만 열립니다.<br><br>여행 사진이 필요하시면 여행사에 문의해 주세요.',
 'en': 'This trip guide is now closed. It stays open for 30 days after the trip.<br><br>Need your trip photos? Please ask your travel agent.',
}
RX = re.compile(r'<script id="kwgate">.*?</script>', re.S)
OPEN0 = 'async function open_(pin,quiet){try{'
OPEN1 = 'async function open_(pin,quiet){if(window.KW_CLOSED)return false;try{'
ANCHOR = '<script>\nconst D={s:"'


def end_of(guide_html):
    """Последний день тура из данных страницы (start + число дней − 1). Не получилось — '' (страница не закрывается)."""
    try:
        j = guide_html.index('const G=') + 8
        G, _ = json.JSONDecoder().raw_decode(guide_html[j:])
        d = datetime.date.fromisoformat(G['start']) + datetime.timedelta(days=len(G['days']) - 1)
        return d.isoformat()
    except Exception:
        return ''


def last_open(end):
    return (datetime.date.fromisoformat(end) + datetime.timedelta(days=KEEP)).isoformat()


def script(code, end, lang):
    m = MSG.get(lang, MSG['en'])
    if lang in MSG and lang != 'en':
        m += '<br><br><span style="color:#5B6475">' + MSG['en'] + '</span>'
    return ('<script id="kwgate">/* закрытие через %d дней после тура — tools/closegate.py */(function(){var E="%s",K=%d,c="%s";'
            'try{if(JSON.parse(localStorage.getItem("kw_"+c+"_staff")||"false"))return}catch(e){}'
            'var a=E.split("-");if(a.length!==3||Date.now()<Date.UTC(+a[0],a[1]-1,+a[2]+K+1)-5*36e5)return;'
            'window.KW_CLOSED=true;var f=document.getElementById("f");if(!f)return;'
            '["label","input","button",".e"].forEach(function(s){var x=f.querySelector(s);if(x)x.remove()});'
            'var d=document.createElement("div");d.id="kwclosed";d.style.cssText="font-size:1rem;line-height:1.5;margin-top:.4rem";d.innerHTML=%s;f.appendChild(d)'
            '})()</script>') % (KEEP, end, KEEP, code, json.dumps(m, ensure_ascii=False))


def apply(wrap, code, end, lang):
    """Вставляет (или заменяет) проверку срока в страницу с экраном PIN. end пустой или '-' — проверка убирается."""
    wrap = RX.sub('', wrap)
    if not end or end == '-':
        return wrap.replace(OPEN1, OPEN0)
    datetime.date.fromisoformat(end)
    if OPEN1 not in wrap:
        assert wrap.count(OPEN0) == 1, 'не найдено место open_ в странице'
        wrap = wrap.replace(OPEN0, OPEN1)
    assert wrap.count(ANCHOR) == 1, 'не найдено место для проверки срока'
    return wrap.replace(ANCHOR, script(code, end, lang) + ANCHOR)


if __name__ == '__main__':
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    a = sys.argv[1:]
    for k in range(0, len(a), 2):
        p = os.path.join(R, 'g', a[k], 'index.html')
        h = open(p, encoding='utf8').read()
        lang = (re.search(r'<html lang="([\w-]+)"', h) or [None, 'en'])[1]
        open(p, 'w', encoding='utf8').write(apply(h, a[k], a[k + 1], lang))
        print(a[k], 'тур до', a[k + 1], '· открыт по', last_open(a[k + 1]) if a[k + 1] != '-' else 'всегда', '·', lang)
