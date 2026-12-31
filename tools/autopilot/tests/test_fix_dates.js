// 31.12.2026 — проверки fixDates_ и shortName_ из KW_Guide_Feed.gs. Запуск: node tools/autopilot/tests/test_fix_dates.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'KW_Guide_Feed.gs'), 'utf8');
const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) }, MimeType: new Proxy({}, { get: (t, k) => String(k) }), Logger: { log() {} } };
vm.createContext(ctx); vm.runInContext(src, ctx);
let ok = 0;
function eq(a, b, w) { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('ОШИБКА', w, a, '!=', b); process.exit(1); } ok++; }
const now = new Date(2026, 11, 24);
const days = (...a) => a.map(x => ({ date: x }));
let d = ctx.fixDates_({ date_from: '2026-12-31', date_to: '2027-01-07', days: days('31.12', '01.01', '07.01') }, now);
eq([d.date_from, d.date_to], ['31.12.2026', '07.01.2027'], 'ISO');
d = ctx.fixDates_({ date_from: '04.01', date_to: '12.01', days: days('04.01', '12.01') }, now);
eq([d.date_from, d.date_to], ['04.01.2027', '12.01.2027'], 'без года, январь в декабре → следующий год');
d = ctx.fixDates_({ date_from: '30 Dec 2026', date_to: '7 Jan', days: days('31.12', '07.01') }, now);
eq([d.date_from, d.date_to], ['31.12.2026', '07.01.2027'], 'словами + первый день 31.12');
d = ctx.fixDates_({ date_from: '28.12.2026', date_to: '07.01.2027', days: days('28.12', '07.01') }, now);
eq([d.date_from, d.date_to], ['28.12.2026', '07.01.2027'], 'уже правильно');
d = ctx.fixDates_({ date_from: '05.12.2026', date_to: '12.12.2026', days: days('20.12', '27.12') }, now);
eq(d.date_from, '05.12.2026', 'дни далеко от начала — начало не трогаем');
d = ctx.fixDates_({ date_from: '15.06', date_to: '20.06', days: [] }, new Date(2026, 4, 1));
eq([d.date_from, d.date_to], ['15.06.2026', '20.06.2026'], 'лето, без года');
eq(ctx.shortName_('Indonesia — 5 guests: 4 adults + 1 child (5 y.)', '29 Dec-06 Jan. Almaty-Kolsai Family 6 Pax (1 Infant)'), 'Almaty-Kolsai Family 6 Pax', 'состав → папка');
eq(ctx.shortName_('Almaty & Kolsai Family', 'x'), 'Almaty & Kolsai Family', 'хорошее название');
eq(ctx.shortName_('', '30 Dec-07 Jan. Kazakhstan-Uzbekistan 7 Pax'), 'Kazakhstan-Uzbekistan 7 Pax', 'пусто → папка');
// дни недели после исправления: 01.01.2027 — пятница
const y = +(String(d.date_from).match(/\d{4}/))[0];
eq(new Date(2027, 0, 1).getDay(), 5, '01.01.2027 пт');
console.log('проверок прошло:', ok);
