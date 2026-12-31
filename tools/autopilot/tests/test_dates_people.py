"""31.12.2026 — проверки автопилота: даты дней, короткое название, список туристов.
Запуск: python3 tools/autopilot/tests/test_dates_people.py"""
import sys, os, datetime
sys.argv = ['x']
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import autoguide as a
D = datetime.date
ok = 0
def eq(got, want, what):
    global ok
    assert got == want, f'{what}: {got!r} != {want!r}'
    ok += 1

def table(b7, dates, a1='Путеводитель — Test group, 1', b19=''):
    g = [[''] for _ in range(27)]
    g[0] = [a1]; g[6] = ['Даты', b7]; g[7] = ['Язык путеводителя', 'English']; g[18] = ['Водитель и машина', b19]
    g.append(['День', 'Дата', 'Название дня (EN)', '', '', 'План дня (EN)', '', 'Ночлег'])
    for i, d in enumerate(dates): g.append([str(i + 1), d, 'Almaty city tour', '10:00', 'Hotel lobby', '10:00 — City tour', 'Warm clothes', 'Mildom Residence, Almaty, Kazakhstan'])
    return g
def dates(g):
    h, rows = a.day_rows(g); return a.dates_of(g, rows, 'test')

# 1) B7 начинается на день раньше первой строки (как у KZ-UZ 7 Pax) — берём дату первого дня
s, e, ds = dates(table('30.12.2026 – 07.01.2027', ['31.12 чт', '01.01 чт', '02.01 пт']))
eq(s, D(2026, 12, 31), 'начало по первому дню'); eq(e, D(2027, 1, 2), 'конец'); eq(ds[1], D(2027, 1, 1), 'переход через Новый год')
# 2) всё совпадает — ничего не меняется
s, e, ds = dates(table('28.12.2026 – 30.12.2026', ['28.12 пн', '29.12 вт', '30.12 ср']))
eq((s, e), (D(2026, 12, 28), D(2026, 12, 30)), 'без изменений')
# 3) дата с годом в клетке
s, e, ds = dates(table('31.12.2026 – 02.01.2027', ['31.12.2026', '01.01.2027', '02.01.2027']))
eq((s, e), (D(2026, 12, 31), D(2027, 1, 2)), 'даты с годом')
# 4) дни не подряд (повтор 02.01) — остаётся B7 + номер дня
s, e, ds = dates(table('31.12.2026 – 03.01.2027', ['31.12', '01.01', '02.01', '02.01']))
eq((s, e), (D(2026, 12, 31), D(2027, 1, 3)), 'повтор дня — по B7')
# 5) B7 в виде гггг-мм-дд
s, e, ds = dates(table('2027-01-04 – 2027-01-06', ['04.01 пн', '05.01 вт', '06.01 ср']))
eq((s, e), (D(2027, 1, 4), D(2027, 1, 6)), 'B7 ISO')
# 6) слишком далеко от B7 — не верим строкам
s, e, ds = dates(table('01.12.2026 – 03.12.2026', ['10.12', '11.12', '12.12']))
eq(s, D(2026, 12, 1), 'далеко — остаётся B7')
# 7) колонка «Дата» пустая — как раньше
s, e, ds = dates(table('05.12.2026 – 06.12.2026', ['', '']))
eq((s, e), (D(2026, 12, 5), D(2026, 12, 6)), 'пустые даты')
# 8) B7 пустой — год ближайший из A1
s, e, ds = dates(table('', ['04.01 пн', '05.01 вт'], a1='Путеводитель — X, 04.01.2027 – 05.01.2027'))
eq(s, D(2027, 1, 4), 'без B7')

# название
eq(a.short_name('Путеводитель — Almaty & Kolsai Family, Indonesia · partner', 'f'), 'Almaty & Kolsai Family', 'обычное название')
eq(a.short_name('Путеводитель — Indonesia — 5 guests: 4 adults + 1 child (5 y.) + 1 infant (1 y. 5 mo.) (3 rooms: 1 DBL, 2 TWN), 28.12.2026 – 07.01.2027',
                '29 Dec-06 Jan. Almaty-Kolsai Family 6 Pax (1 Infant)'), 'Almaty-Kolsai Family 6 Pax', 'состав группы вместо названия')
eq(a.short_name('Путеводитель — 7 guests, 30.12', '30 Dec-07 Jan. Kazakhstan-Uzbekistan 7 Pax'), 'Kazakhstan-Uzbekistan 7 Pax', 'guests → папка')
eq(a.short_name('Путеводитель — Zoir & Virmala 11 pax, 05.12', 'x'), 'Zoir & Virmala 11 pax', 'pax остаётся')
eq(a.short_name('', '04-12 Jan. Almaty-Kolsai 7 Pax + 1 Infant'), 'Almaty-Kolsai 7 Pax + 1 Infant', 'пустой A1')

# туристы: водитель в B19 не должен ломать список
t = [['Туристы'], ['x'], [], ['№', 'Имя', 'Комната'], ['1', 'FAIZAL HERMIANSYAH', '?'], ['2', 'ZAHROTUN NIMAH', '?']]
for b19 in ('', 'Atabek (Toyota Hiace) — +77754190185'):
    g = table('28.12.2026 – 29.12.2026', ['28.12 пн', '29.12 вт'], b19=b19)
    G = a.build_group({'id': 'x' * 30, 'name': 'test', 'folder': 'f', 'g': g, 't': t})[0]
    eq([p['name'] for p in G.get('people', [])], ['FAIZAL HERMIANSYAH', 'ZAHROTUN NIMAH'], 'туристы, водитель: ' + (b19 or 'нет'))
print('проверок прошло:', ok)
