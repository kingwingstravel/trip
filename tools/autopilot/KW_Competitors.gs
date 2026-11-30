/**
 * King Wings — ЗАПАСНОЙ РОБОТ АНАЛИТИКИ КОНКУРЕНТОВ (без Claude).
 * Живёт в том же проекте Apps Script, что и автопилот путеводителей (там уже есть GEMINI_KEY).
 *
 * Как работает:
 *  - Раз в неделю (пятница ~10:00 Алматы) проверяет таблицу «King Wings — Конкуренты (аналитика)».
 *  - Если Claude обновлял её меньше 8 дней назад — ничего не делает (основную работу делает Claude по четвергам).
 *  - Если дольше — сам ищет через Gemini с поиском Google: туры ID/MY/SG в Центральную Азию, новости рынка, DMC-конкурентов;
 *    дописывает новые строки (без дублей) с пометкой «робот (Gemini)» и шлёт владельцу короткое письмо.
 *  - Любая ошибка (нет денег на Gemini, сбой) — письмо владельцу, в листе «Журнал» строка.
 * Установка (один раз): добавить этот файл в проект «KW автопилот путеводителей», выполнить installCompetitorsTrigger.
 * Проверка без ожидания недели: competitorsRun(true).
 */
var COMP_SHEET_ID = '10TOiFdFwo5Rs2Oq4-l_a7ynsWNGOOO_mN943ODaroSE';
var COMP_MODEL = PropertiesService.getScriptProperties().getProperty('COMP_MODEL') || 'gemini-flash-latest';
var COMP_EXCLUDE = /ziarah\s*travel|\bZTS\b/i;   // партнёры владельца — не конкуренты

function installCompetitorsTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'competitorsWeekly') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('competitorsWeekly').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(10).inTimezone('Asia/Almaty').create();
  Logger.log('Готово: робот конкурентов будет проверять каждую пятницу в 10:00 (Алматы).');
}
function competitorsWeekly() { competitorsRun(false); }

function competitorsRun(force) {
  var ss = SpreadsheetApp.openById(COMP_SHEET_ID);
  var log = ss.getSheetByName('Журнал') || ss.insertSheet('Журнал');
  if (log.getLastRow() === 0) log.appendRow(['Когда', 'Кто', 'Что сделано']);
  try {
    var last = lastUpdate_(ss);
    var days = last ? (Date.now() - last.getTime()) / 864e5 : 999;
    if (!force && days < 8) { log.appendRow([new Date(), 'робот', 'Claude обновлял ' + Math.floor(days) + ' дн. назад — робот не нужен']); return; }
    var tours = ss.getSheetByName('Туры'), mk = ss.getSheetByName('Рынок'), dmc = ss.getSheetByName('DMC');
    var seen = {};
    tours.getRange(2, 3, Math.max(tours.getLastRow() - 1, 1), 11).getDisplayValues().forEach(function (r) { seen[key_(r[0], r[1], r[10])] = 1; });
    var seenD = {};
    dmc.getRange(2, 1, Math.max(dmc.getLastRow() - 1, 1), 1).getDisplayValues().forEach(function (r) { seenD[String(r[0]).toLowerCase().trim()] = 1; });
    var today = almatyDay_();   // 01.12: дата по Алматы (раньше писалась по часовому поясу проекта)
    var addT = 0, addM = 0, addD = 0;
    ['ID', 'MY', 'SG', 'DMC'].forEach(function (m) {
      var d = gemComp_(m);
      (d.tours || []).forEach(function (t) {
        if (!t.agency || !t.tour || COMP_EXCLUDE.test(t.agency + ' ' + t.tour)) return;
        var k = key_(t.agency, t.tour, t.url); if (seen[k]) return; seen[k] = 1;
        var row = lastFilled_(tours) + 1;   // 01.12: столбцы-формулы делали getLastRow = 1000 → строки уходили вниз
        tours.getRange(row, 1, 1, 8).setValues([[today, t.market || m, t.agency, t.tour, t.countries || '', num_(t.days), num_(t.price), (t.currency || '').toUpperCase()]]);
        tours.getRange(row, 11, 1, 7).setValues([[t.flight_included || '?', t.airline || '', t.dates || '', t.channel || 'сайт', t.url || '', t.dmc_hint ? 'возможно: ' + t.dmc_hint : '', 'робот (Gemini)' + (t.note ? '; ' + t.note : '')]]);
        if (t.nights) tours.getRange(row, 20).setValue(num_(t.nights));
        if (t.nights_kz) tours.getRange(row, 21).setValue(num_(t.nights_kz));
        addT++;
      });
      (d.agencies || []).forEach(function (a) { if (a.agency && !COMP_EXCLUDE.test(a.agency)) upsertAgency_(ss, a, m, today); });
      (d.events || []).forEach(function (e) {
        if (!e.fact) return;
        mk.appendRow([today, e.market || m, e.fact, e.meaning || '', (e.source || '') + ' · робот (Gemini)']); addM++;
      });
      (d.dmc || []).forEach(function (x) {
        var n = String(x.name || '').toLowerCase().trim(); if (!n || seenD[n] || COMP_EXCLUDE.test(x.name)) return; seenD[n] = 1;
        var dr = excludedRow_(dmc);   // новые DMC — выше строки «Исключены из анализа»
        if (dr) dmc.insertRowBefore(dr); else dr = lastFilled_(dmc) + 1;
        dmc.getRange(dr, 1, 1, 10).setValues([[x.name, x.country || '', x.bahasa || '?', x.markets || '', x.b2b || '?', x.offer || '', x.url || '', x.danger || 'средняя', 'робот (Gemini)', today]]); addD++;
      });
    });
    var msg = 'Робот аналитики (без Claude): новых туров ' + addT + ', событий рынка ' + addM + ', новых DMC ' + addD + '.';
    log.appendRow([new Date(), 'робот', msg]);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'King Wings — аналитика обновлена роботом', msg + '\n\nОткрыть: https://docs.google.com/spreadsheets/d/' + COMP_SHEET_ID + '/edit');
  } catch (x) {
    log.appendRow([new Date(), 'робот', 'ОШИБКА: ' + x]);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'King Wings — робот аналитики: ошибка', 'Робот не смог обновить аналитику: ' + x +
      '\n\nЕсли ошибка про оплату (402/429/quota) — пополните Gemini в aistudio.google.com → Billing.');
  }
}

function lastUpdate_(ss) {
  var mx = null;
  ['Туры', 'Рынок'].forEach(function (n) {
    var sh = ss.getSheetByName(n); if (!sh || sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var d = r[0];
      if (!(d instanceof Date)) { var m = String(d).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); d = m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; }
      if (d && (!mx || d > mx)) mx = d;
    });
  });
  return mx;
}
function key_(a, t, u) { return (String(a).toLowerCase() + '|' + String(t).toLowerCase().replace(/\s+/g, ' ') + '|' + String(u || '').toLowerCase()).trim(); }
function num_(v) { var n = parseFloat(String(v || '').replace(/[^\d.]/g, '')); return isNaN(n) ? '' : n; }

var COMP_TASK = {
  ID: 'Indonesian travel agencies selling group tours to Central Asia (Kazakhstan, Uzbekistan, Kyrgyzstan, Tajikistan, Turkmenistan). Search in Bahasa Indonesia: "paket tour Kazakhstan", "paket tour Uzbekistan Kazakhstan", "tour Asia Tengah", "tour 4 tan", "wisata halal Uzbekistan", also Instagram/TikTok posts.',
  MY: 'Malaysian travel agencies selling tours to Central Asia. Search in Malay: "pakej Kazakhstan", "pakej Almaty", "pakej Uzbekistan Kazakhstan", "trip Kazakhstan Kyrgyzstan", also Instagram/TikTok.',
  SG: 'Singapore travel agencies selling tours to Central Asia: "Kazakhstan tour package Singapore", "Central Asia tour Singapore", "Uzbekistan halal tour Singapore".',
  DMC: 'Destination management companies / inbound tour operators in Uzbekistan, Kazakhstan, Kyrgyzstan that serve Indonesian, Malaysian or Singaporean travellers, especially with Bahasa-speaking guides or halal focus. Also market news: new direct flights from Jakarta/Kuala Lumpur/Singapore to Almaty/Tashkent/Bishkek, visa changes, tourism promotions for Southeast Asia.'
};

function gemComp_(m) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('нет GEMINI_KEY');
  var prompt = 'You are a senior travel-market analyst for King Wings Travel, a B2B DMC in Almaty (Kazakhstan). Use Google Search. Task: ' + COMP_TASK[m] +
    '\nFind only offers and facts published in the last 12 months, from the actual pages. Never invent: unknown field = "". Exclude Ziarah Travel and ZTS.' +
    '\nReturn ONLY a JSON object, no other text: {"tours":[{"market":"ID|MY|SG","agency":"","tour":"","countries":"e.g. UZ+KZ+KG","days":"","nights":"","nights_kz":"","price":"number only","currency":"IDR|MYR|SGD|USD","flight_included":"да|нет|?","airline":"","dates":"","channel":"сайт|Instagram|TikTok|Facebook","url":"","dmc_hint":"only if the page names a ground partner","note":"short, Russian"}],' +
    '"events":[{"market":"ID|MY|SG|DMC UZ|DMC KZ|DMC KG","fact":"in Russian, 1 sentence","meaning":"what it means for King Wings, Russian, 1 short sentence","source":"site domain"}],' +
    '"agencies":[{"agency":"same name as in tours","website":"","instagram":"@handle","instagram_followers":"number","tiktok":"@handle","facebook":"page url","youtube":"channel url"}],' +
    '"dmc":[{"name":"","country":"UZ|KZ|KG|TJ|TM","bahasa":"да|нет|?","markets":"","b2b":"да|нет|?","offer":"short","url":"","danger":"высокая|средняя|низкая"}]}' +
    '\nFor every agency in tours, also find where it advertises (official Instagram, TikTok, Facebook, YouTube) — only accounts linked from its own site or clearly the same brand.' +
    '\nAt most 15 tours, 15 agencies, 5 events, 5 dmc.';
  var body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2, maxOutputTokens: 65536, thinkingConfig: { thinkingBudget: 4096 } } };
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + COMP_MODEL + ':generateContent?key=' + encodeURIComponent(key);
  for (var a = 0; a < 3; a++) {
    var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
    var c = r.getResponseCode();
    if (c === 200) {
      var j = JSON.parse(r.getContentText());
      var t = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      var s = t.map(function (p) { return p.text || ''; }).join('');
      var i = s.indexOf('{'), k = s.lastIndexOf('}');
      if (i >= 0 && k > i) { try { return JSON.parse(s.slice(i, k + 1)); } catch (x) {} }
      Logger.log('Gemini (' + m + '): ответ без целого JSON (' + (((j.candidates || [])[0] || {}).finishReason || '?') + ') — повтор');
      continue;
    }
    if (c !== 429 && c < 500) throw new Error('Gemini ' + c + ': ' + r.getContentText().slice(0, 200));
    Utilities.sleep(10000 * (a + 1));
  }
  throw new Error('Gemini не ответил (' + m + ')');
}

// Лист «Агентства»: где каждая турфирма рекламирует. Пустые клетки робот дописывает, заполненные не трогает.
function upsertAgency_(ss, a, m, today) {
  var sh = ss.getSheetByName('Агентства');
  if (!sh) { sh = ss.insertSheet('Агентства'); sh.appendRow(['Агентство', 'Рынок', 'Сайт', 'Instagram', 'Подписчики IG', 'TikTok', 'Facebook', 'YouTube', 'Проверено']); sh.setFrozenRows(1); }
  var vals = sh.getDataRange().getDisplayValues(), name = String(a.agency).trim(), r = -1;
  for (var i = 1; i < vals.length; i++) if (String(vals[i][0]).toLowerCase().trim() === name.toLowerCase()) { r = i; break; }
  var neu = [name, a.market || m, a.website || '', a.instagram || '', num_(a.instagram_followers), a.tiktok || '', a.facebook || '', a.youtube || '', today];
  if (r < 0) { sh.appendRow(neu); return; }
  var row = vals[r].slice(); for (var c = 1; c < 8; c++) if (!row[c] && neu[c] !== '' && neu[c] != null) row[c] = neu[c];
  if (neu[4]) row[4] = neu[4]; row[8] = today;
  sh.getRange(r + 1, 1, 1, 9).setValues([row]);
}

// 01.12.2026: сегодня по Алматы; последняя заполненная строка по столбцу A; строка «Исключены из анализа» в DMC
function almatyDay_() { var p = Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd').split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function lastFilled_(sh) {
  var v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getDisplayValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]).trim()) return i + 1;
  return 1;
}
function excludedRow_(sh) {
  var v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getDisplayValues();
  for (var i = 0; i < v.length; i++) if (/^Исключены/i.test(v[i][0])) return i + 1;
  return 0;
}
