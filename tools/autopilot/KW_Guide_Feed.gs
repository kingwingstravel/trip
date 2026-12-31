/**
 * King Wings — автопилот путеводителей (запасной путь, без Claude и без программиста).
 * Живёт в Google-аккаунте King Wings. Ничего не публикует сам: только отдаёт данные таблиц
 * «Путеводитель» роботу GitHub (kingwingstravel/trip → Actions → Guide autopilot) по секретному ключу,
 * переводит тексты (Google Переводчик) и записывает ссылку/PIN обратно в B24–B26.
 *
 * УСТАНОВКА (один раз, 5 минут) — см. ИНСТРУКЦИЯ.md в репозитории trip, раздел «Автопилот».
 *   1) script.google.com → Новый проект → вставить этот файл → Сохранить.
 *   2) Выбрать функцию setup → Выполнить → разрешить доступ. В журнале появится КЛЮЧ.
 *   3) Развернуть → Новое развертывание → Веб-приложение: «Запуск от имени: я», «Доступ: все» → Развернуть. Скопировать адрес …/exec.
 *   4) GitHub → kingwingstravel/trip → Settings → Secrets and variables → Actions → New repository secret:
 *      имя GUIDE_FEED, значение: <адрес …/exec>?k=<КЛЮЧ>
 * Без ключа веб-приложение ничего не отдаёт.
 */
var TOKEN_KEY = 'FEED_TOKEN';
var MAX_AGE_DAYS = 300;          // таблицы, которые не менялись дольше, не читаем (старые группы)
var ALLOWED_CELLS = ['B24', 'B25', 'B26', 'A26', 'A22', 'B22'];   // 03.12.2026: A22/B22 — код партнёра (только смотреть), A26 — подпись кода команды

function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty(TOKEN_KEY)) p.setProperty(TOKEN_KEY, Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  Logger.log('КЛЮЧ: ' + p.getProperty(TOKEN_KEY));
  Logger.log('Групп найдено: ' + feed_().groups.length);
}

function ok_(k) {
  var t = PropertiesService.getScriptProperties().getProperty(TOKEN_KEY);
  return !!t && k === t;
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var q = (e && e.parameter) || {};
  if (!ok_(q.k)) return out_({ error: 'denied' });
  if (q.op === 'feed') return out_(feed_());
  if (q.op === 'rcq') return out_(rcBot_('get', null));   // 06.12.2026: очередь чистки руминга (бот 4.101)
  return out_({ ok: true, now: new Date().toISOString() });
}

function doPost(e) {
  var b = {};
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out_({ error: 'bad json' }); }
  if (!ok_(b.k)) return out_({ error: 'denied' });
  if (b.op === 'rcr') return out_(rcBot_('post', b));   // 06.12.2026: чистый руминг → бот
  if (b.op === 'tr') return out_({ t: translate_(b.texts || [], b.to || 'en') });
  if (b.op === 'write') return out_(write_(b));
  if (b.op === 'filllist') return out_({ list: fillList_() });
  if (b.op === 'fill') { try { return out_({ ok: fillOne_(b.folder, b.partner || '') }); } catch (x) { return out_({ error: String(x) }); } }
  return out_({ error: 'unknown op' });
}

// 06.12.2026: руминг для гостиницы (оригинал партнёра без названия и телефонов).
// Робот GitHub (rooming-clean.yml) ходит сюда с тем же ключом GUIDE_FEED; здесь берём адрес бота и его ключ
// из «Настройки бота» (A1:B3) таблицы «Взаиморасчёты King Wings» и пересылаем боту. Ключи нигде вводить не нужно.
function rcBot_(how, b) {
  var sh = SpreadsheetApp.openById('191QH1XH3BdrkKna5FY_Ncma_eBbtmExTbqm5_OV8fe4').getSheetByName('Настройки бота');
  var url = String(sh.getRange('B1').getValue()).trim(), key = String(sh.getRange('B3').getValue()).trim();
  if (!url || !key) return { ok: false, e: 'нет адреса бота или ключа B3' };
  var r;
  if (how === 'get') r = UrlFetchApp.fetch(url + '?a=ph&x=rcq&k=' + encodeURIComponent(key), { muteHttpExceptions: true });
  else r = UrlFetchApp.fetch(url + '?a=star', { method: 'post', contentType: 'text/plain', muteHttpExceptions: true,
    payload: JSON.stringify({ x: 'rcr', k: key, j: b.j, b64: b.b64 || '', err: b.err || '' }) });
  try { return JSON.parse(r.getContentText()); } catch (x) { return { ok: false, e: 'бот: ' + r.getResponseCode() }; }
}

// значения как у Sheets API: отображаемый текст, без пустых хвостов строк и пустых строк в конце
function trim_(v) {
  var rows = v.map(function (r) {
    var n = r.length;
    while (n > 0 && r[n - 1] === '') n--;
    return r.slice(0, n);
  });
  var m = rows.length;
  while (m > 0 && rows[m - 1].length === 0) m--;
  return rows.slice(0, m);
}

function feed_() {
  var res = { now: new Date().toISOString(), groups: [] };
  var cut = Date.now() - MAX_AGE_DAYS * 864e5;
  var tops = DriveApp.getFoldersByName('1. Confirmed');
  var seen = {};
  while (tops.hasNext()) {
    var top = tops.next();
    var months = top.getFolders();
    while (months.hasNext()) {
      var month = months.next();
      var groups = month.getFolders();
      while (groups.hasNext()) {
        var gf = groups.next();
        var files = gf.getFilesByType(MimeType.GOOGLE_SHEETS);
        while (files.hasNext()) {
          var f = files.next();
          var name = f.getName();
          if (name.indexOf('Путеводитель') < 0 || name.indexOf('Шаблон') >= 0) continue;
          if (seen[f.getId()] || f.getLastUpdated().getTime() < cut) continue;
          seen[f.getId()] = 1;
          try { res.groups.push(readGroup_(f, gf.getName())); }
          catch (x) { res.groups.push({ id: f.getId(), name: name, error: String(x) }); }
        }
      }
    }
  }
  return res;
}

function readGroup_(f, folderName) {
  var ss = SpreadsheetApp.openById(f.getId());
  var sh = ss.getSheetByName('Путеводитель');
  if (!sh) return { id: f.getId(), name: f.getName(), error: 'нет листа Путеводитель' };
  var g = trim_(sh.getRange('A1:T80').getDisplayValues());
  var ts = ss.getSheetByName('Туристы');
  var t = ts ? trim_(ts.getRange('A1:K60').getDisplayValues()) : [];
  var o = { id: f.getId(), name: f.getName(), folder: folderName, g: g, t: t };
  // логотип агентства по ссылке Google Диска из B10
  var mode = (g[8] && g[8][1]) || '', link = (g[9] && g[9][1]) || '';
  if (/агент|Два/i.test(mode) && link) {
    o.logos = [];
    var ids = link.match(/[-\w]{25,}/g) || [];
    ids.slice(0, 2).forEach(function (id) {
      try {
        var blob = DriveApp.getFileById(id).getBlob();
        if (blob.getBytes().length < 1500000) o.logos.push({ mime: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) });
      } catch (x) {}
    });
  }
  return o;
}

// перевод с английского; {go} {n} {t} {d} {a} не переводятся
function translate_(texts, to) {
  var cache = CacheService.getScriptCache();
  return texts.map(function (s) {
    s = String(s || '');
    if (!s.trim() || to === 'en') return s;
    var key = 'tr_' + to + '_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8));
    var c = cache.get(key);
    if (c !== null) return c;
    var ph = [], i = 0;
    var src = s.replace(/\{[a-z]+\}/g, function (m) { ph.push(m); return '[[' + (i++) + ']]'; });
    var r;
    try { r = LanguageApp.translate(src, 'en', to); } catch (x) { return s; }
    r = r.replace(/\[\[\s*(\d+)\s*\]\]/g, function (m, n) { return ph[+n] || m; });
    if (r.length < 90000) cache.put(key, r, 21600);
    return r;
  });
}

// только B24 (дописать), B25, B26, A26, A22, B22 (записать, если пусто) листа «Путеводитель»
function write_(b) {
  var ss = SpreadsheetApp.openById(b.id);
  var sh = ss.getSheetByName('Путеводитель');
  var done = [];
  Object.keys(b.set || {}).forEach(function (a) {
    if (ALLOWED_CELLS.indexOf(a) < 0 || a === 'B24') return;
    var r = sh.getRange(a);
    if (String(r.getDisplayValue()).trim() === '') { r.setNumberFormat('@').setValue(String(b.set[a])); done.push(a); }
  });
  if (b.append && b.append.B24) {
    var r24 = sh.getRange('B24');
    r24.setValue(String(r24.getValue() || '') + String(b.append.B24));
    done.push('B24');
  }
  if (b.photo && b.photo.code) done.push(photoReg_(b.photo));
  return { ok: true, done: done };
}

// реестр фото для бота (лист «Фото путеводителя» таблицы «Взаиморасчёты King Wings»): A код, B sha(код:PIN), C sha(код:код команды), D папка (ставит бот), E название, F sha(код:код партнёра)
var SETTLE_ID = '191QH1XH3BdrkKna5FY_Ncma_eBbtmExTbqm5_OV8fe4';
function photoReg_(p) {
  try {
    var sh = SpreadsheetApp.openById(SETTLE_ID).getSheetByName('Фото путеводителя');
    if (!sh) return 'photo: нет листа';
    var v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 5).getDisplayValues();
    for (var i = 0; i < v.length; i++) {
      if (v[i][0] === p.code) {
        if (!v[i][2] && p.c) sh.getRange(i + 1, 3).setValue(p.c);
        if (p.f && sh.getMaxColumns() >= 6 && !String(sh.getRange(i + 1, 6).getValue() || '')) sh.getRange(i + 1, 6).setValue(p.f);
        return 'photo: есть';
      }
    }
    sh.appendRow([p.code, p.b || '', p.c || '', '', p.e || '', p.f || '']);
    return 'photo: добавлено';
  } catch (x) { return 'photo: ' + x; }
}

/* =====================================================================================
 * АВТОЗАПОЛНЕНИЕ ТАБЛИЦ ПУТЕВОДИТЕЛЯ (Gemini) — решение владельца 20.11.2026:
 * если Claude не работает, таблицу «Путеводитель» заполняет сам скрипт из файлов партнёра в папке группы.
 * Ключ Gemini — свойство скрипта GEMINI_KEY (Настройки проекта → Свойства скрипта).
 * Правила: только пустые клетки и клетки с «?» (ничего, что вписал человек или Claude, не трогаем);
 * без цен, без паспортов; всё заполненное — в B24 «🟡 Заполнил автопилот … — проверьте».
 * Галочку «Опубликовать» (B23) скрипт НЕ ставит — это решает владелец.
 * ===================================================================================== */
var TEMPLATE_ID = '1Y9k964UtNJy3zHszDJ2bjpOH7LIemwdB_Lkj7JGxHWA';   // «ШАБЛОН путеводителя (не заполнять)»
// 30.11.2026: модель можно сменить без правки кода — свойство скрипта GEMINI_MODEL (например gemini-2.5-pro)
var GEMINI_MODEL = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || 'gemini-flash-latest';
// ОБРАЗЕЦ «как надо» (обучение Gemini): готовый путеводитель, проверенный владельцем. Свойство EXAMPLE_SHEET_ID — сменить образец.
var EXAMPLE_ID = PropertiesService.getScriptProperties().getProperty('EXAMPLE_SHEET_ID') || '1E0fjaf1hwhu3VUgpIfH_Go6E283_20-ozEs2cfecw9U';   // Singapore 3 Stan, 26.11–07.12.2026
var SKIP_FOLDERS = /^(Quotation|Initial Info|WhatsApp|Фото|Photos?|Modified|Old|Старое|Архив|Archive)$/i;
// папки ВНУТРИ группы — это не группы (28.11 автопилот принял «from Sanjar» и «Personal» за группы)
var NOT_GROUP = /^(from\b|Personal|Initial Info|Hotel|Restaurant|Food|WhatsApp|Quotation|Фото|Photos?|Modified|Directly|Tickets?|Билеты|Visa|Виза)/i;
var MONTHS_RE = /(january|february|march|april|may|june|july|august|september|october|november|december|январ|феврал|март|апрел|май|мая|июн|июл|август|сентябр|октябр|ноябр|декабр)/i;
var MAX_FILES = 10, MAX_BYTES = 18e6;
var LANG_NAME = { id: 'Bahasa', en: '', ru: 'Русский', ms: 'Melayu', ko: '한국어', tr: 'Türkçe', ar: 'العربية', es: 'Español', hi: 'हिन्दी' };

function monthIdx_(name) {
  var m = String(name).toLowerCase().match(MONTHS_RE); if (!m) return -1;
  var k = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'], r = ['январ','феврал','март','апрел','ма','июн','июл','август','сентябр','октябр','ноябр','декабр'];
  for (var i = 0; i < 12; i++) if (m[1].indexOf(k[i]) === 0 || m[1].indexOf(r[i]) === 0) return i;
  return -1;
}
// группа слишком старая? (по папкам года и месяца — без лишних денег на Gemini)
function tooOld_(year, month) {
  var now = new Date(), y = now.getFullYear(), mo = now.getMonth();
  if (year && year < y && !(year === y - 1 && mo === 0 && month === 11)) return true;
  if (year === y && month >= 0 && month < mo - 1) return true;   // месяц папки раньше прошлого — тур давно прошёл
  return false;
}

// список групп, которым нужно автозаполнение (новые файлы партнёра после прошлого заполнения или нет таблицы)
function fillList_() {
  var out = [], props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GEMINI_KEY')) return out;   // без ключа Gemini автозаполнение выключено — ничего не создаём
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var tops = DriveApp.getFoldersByName('1. Confirmed');
  while (tops.hasNext()) {
    var top = tops.next(), partner = '', year = 0;
    try { var yf = top.getParents().next(); year = +(yf.getName().match(/20\d\d/) || [0])[0]; partner = yf.getParents().next().getName(); } catch (x) {}
    var cands = [], subs = top.getFolders();
    while (subs.hasNext()) {
      var sf = subs.next(), mi = monthIdx_(sf.getName());
      if (mi >= 0 && !/\d/.test(sf.getName().replace(/^\d+\.\s*/, ''))) {   // папка месяца → группы внутри
        if (tooOld_(year, mi)) continue;
        var gs = sf.getFolders();
        while (gs.hasNext()) { var g = gs.next(); if (!NOT_GROUP.test(g.getName())) cands.push(g); }
      } else if (!NOT_GROUP.test(sf.getName())) cands.push(sf);   // группа лежит прямо в «1. Confirmed»
    }
    cands.forEach(function (gf) {
      if (gf.getLastUpdated().getTime() < Date.now() - 120 * 864e5) return;
      var src = sources_(gf, 0, []);
      if (!src.length) return;
      var key = 'fill_' + gf.getId();
      if (props.getProperty(key) === sig_(src)) return;
      var sheet = guideSheet_(gf);
      if (sheet) { var end = endDate_(sheet); if (end && end < today) return; }   // тур уже закончился — не трогаем
      out.push({ folder: gf.getId(), name: gf.getName(), partner: partner });
    });
  }
  return out;
}
function sig_(src) {
  var s = src.map(function (f) { return f.getId() + ':' + f.getLastUpdated().getTime(); }).sort().join('|');
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s));
}

var DOC_MT = [MimeType.GOOGLE_DOCS, MimeType.PDF, MimeType.GOOGLE_SHEETS, MimeType.MICROSOFT_WORD, MimeType.MICROSOFT_EXCEL, MimeType.JPEG, MimeType.PNG,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/webp', 'text/plain'];
function sources_(folder, depth, acc) {
  var fs = folder.getFiles();
  while (fs.hasNext()) {
    var f = fs.next(), n = f.getName(), mt = f.getMimeType();
    // никогда: цены, калькуляторы, паспорта, сам путеводитель
    if (/Путеводитель|KW_Restorany|Quotation|Quote|Budget|Calculator|Калькулятор|Бюджет|Цены|Price|Invoice|Счёт|Счет|Passport|Паспорт|Заявка/i.test(n)) continue;
    if (DOC_MT.indexOf(mt) >= 0) acc.push(f);
  }
  if (depth < 3) {
    var ds = folder.getFolders();
    while (ds.hasNext()) {
      var d = ds.next(), dn = d.getName();
      if (SKIP_FOLDERS.test(dn)) continue;
      if (/^Personal$/i.test(dn)) {   // из Personal — «Вводные данные» и подтверждения отелей (Hotel/Directly…), без цен
        var pf = d.getFiles();
        while (pf.hasNext()) { var x = pf.next(); if (/Вводные данные/i.test(x.getName()) && x.getMimeType() !== MimeType.GOOGLE_SHEETS) acc.push(x); }
        var hs = d.getFoldersByName('Hotel');
        while (hs.hasNext()) sources_(hs.next(), depth + 1, acc);
        continue;
      }
      sources_(d, depth + 1, acc);
    }
  }
  return acc;
}

function guideSheet_(gf) {
  var it = gf.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf('Путеводитель') >= 0) return f; }
  return null;
}
function endDate_(file) {
  try {
    var v = SpreadsheetApp.openById(file.getId()).getSheetByName('Путеводитель').getRange('B7').getDisplayValue();
    var m = v.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    return m ? new Date(+m[6], +m[5] - 1, +m[4]) : null;
  } catch (x) { return null; }
}
function parseDate_(s) { var m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; }

// содержимое файла для Gemini: PDF и картинки — как есть (Gemini читает сам), Word/Doc → текст, Excel/Sheets → таблица текстом
function part_(f) {
  var mt = f.getMimeType(), head = '=== FILE: ' + f.getName() + ' (updated ' + f.getLastUpdated().toISOString().slice(0, 10) + ', in folder «' + parentName_(f) + '») ===\n';
  if (mt === MimeType.PDF || /^image\//.test(mt)) {
    var b = f.getBlob(); if (b.getBytes().length > 7e6) return null;
    return [{ text: head }, { inline_data: { mime_type: mt === MimeType.PDF ? 'application/pdf' : mt, data: Utilities.base64Encode(b.getBytes()) } }];
  }
  if (mt === 'text/plain') return [{ text: head + f.getBlob().getDataAsString().slice(0, 60000) }];
  var sheet = (mt === MimeType.GOOGLE_SHEETS || mt === MimeType.MICROSOFT_EXCEL || /spreadsheetml/.test(mt));
  var id = f.getId(), tmp = null;
  if (mt !== MimeType.GOOGLE_DOCS && mt !== MimeType.GOOGLE_SHEETS) {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/copy?supportsAllDrives=true', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify({ name: 'tmp-autofill', mimeType: sheet ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS })
    });
    tmp = JSON.parse(r.getContentText()).id; id = tmp;
  }
  var t = '';
  try {
    if (sheet) {
      SpreadsheetApp.openById(id).getSheets().forEach(function (sh) {
        var v = sh.getDataRange().getDisplayValues().filter(function (row) { return row.join('').trim(); });
        t += '--- sheet «' + sh.getName() + '» ---\n' + v.map(function (row) { return row.join(' | '); }).join('\n') + '\n';
      });
    } else t = DocumentApp.openById(id).getBody().getText();
  } finally { if (tmp) DriveApp.getFileById(tmp).setTrashed(true); }
  return [{ text: head + clean_(t).slice(0, 60000) }];
}
function parentName_(f) { try { return f.getParents().next().getName(); } catch (x) { return ''; } }

// образец готового путеводителя (обучение): лист «Путеводитель» как таблица, без служебных строк 22–27
function example_() {
  try {
    var v = SpreadsheetApp.openById(EXAMPLE_ID).getSheetByName('Путеводитель').getRange('A1:L45').getDisplayValues();
    return v.filter(function (r, i) { return i < 21 || i >= 27; }).filter(function (r) { return r.join('').trim(); })
      .map(function (r) { while (r.length && r[r.length - 1] === '') r.pop(); return r.join(' | '); }).join('\n').slice(0, 30000);
  } catch (x) { return ''; }
}

var SCHEMA = {
  type: 'OBJECT', properties: {
    group: { type: 'STRING' }, guests: { type: 'STRING' }, date_from: { type: 'STRING' }, date_to: { type: 'STRING' }, countries: { type: 'STRING' },
    language: { type: 'STRING' }, leader: { type: 'STRING' }, arrival: { type: 'STRING' }, departure: { type: 'STRING' },
    hotels: { type: 'STRING' }, booking: { type: 'STRING' }, guide: { type: 'STRING' }, guide_phone: { type: 'STRING' }, driver: { type: 'STRING' },
    days: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      date: { type: 'STRING' }, title: { type: 'STRING' }, meet_time: { type: 'STRING' }, meet_place: { type: 'STRING' },
      plan: { type: 'STRING' }, important: { type: 'STRING' }, night: { type: 'STRING' }, back: { type: 'STRING' }, lunch: { type: 'STRING' }, dinner: { type: 'STRING' }, other_meal: { type: 'STRING' },
      title_l: { type: 'STRING' }, meet_place_l: { type: 'STRING' }, plan_l: { type: 'STRING' }, important_l: { type: 'STRING' },
      night_l: { type: 'STRING' }, lunch_l: { type: 'STRING' }, dinner_l: { type: 'STRING' }, other_meal_l: { type: 'STRING' } },
      required: ['date', 'title', 'plan', 'important', 'night'] } },
    tourists: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, room: { type: 'STRING' } }, required: ['name'] } },
    missing: { type: 'ARRAY', items: { type: 'STRING' } }
  }, required: ['date_from', 'date_to', 'days', 'missing']
};

// ПРАВИЛА King Wings — те же, по которым путеводители заполняет Claude (обучение Gemini, 30.11.2026)
var RULES = [
  'You are the operations assistant of King Wings Travel (Almaty), a B2B DMC for all of Central Asia (Kazakhstan, Uzbekistan, Kyrgyzstan, Tajikistan, Turkmenistan).',
  'From the tour files below build the COMPLETE day-by-day travel guide for the tourists of ONE group. Return JSON only.',
  'QUALITY BAR: the result must look exactly like the EXAMPLE (a finished guide of another group, approved by the owner): same level of detail, same style, every day full. Read EVERY file completely before answering — programs, rooming lists, tickets, hotel confirmations, «Вводные данные» (owner\'s notes in Russian), screenshots of messages.',
  'NEWEST INFORMATION WINS: if files disagree, take the newest (see "updated" date and dates inside the document); folders named «Initial Info», «old» hold older versions. A hotel confirmation beats the program; a later agent message beats both.',
  'WHOLE ROUTE: one item per calendar day, from the day the group leaves home / arrives in Central Asia until the flight home — all countries, not only Kazakhstan. date_from/date_to dd.mm.yyyy, days[].date dd.mm. countries: e.g. "Uzbekistan 26–27.11, Kyrgyzstan 27–29.11, Kazakhstan 29.11–01.12".',
  'group: SHORT name of the group for the tourists, max 40 characters: route or family/leader name, e.g. "Almaty & Kolsai Family", "Kazakhstan & Uzbekistan 7 Pax". NEVER the guest count with rooms, never the agent name.',
  'date_from / date_to ALWAYS as dd.mm.yyyy with the full year (e.g. 31.12.2026, 07.01.2027). days[].date as dd.mm. The first item of days must be exactly date_from, the last exactly date_to, one item per calendar day, no gaps and no repeats.',
  'guests: count, rooms and origin, e.g. "11 guests: 10 adults + tour leader (6 rooms: 1 SGL, 2 TWN, 3 DBL), Singapore". Infants up to 2 years are not counted: "6 adults + 1 infant (2 y.)".',
  'leader: tour leader name and phone if present. arrival/departure: "Airline FLIGHT · dd.mm.yyyy · HH:MM City (IATA) → City (IATA) HH:MM", every leg; several legs separated by "; ".',
  'hotels: every hotel with city and nights; for Kazakhstan hotels also the exact street address. booking: hotel booking numbers. guide / guide_phone / driver: names (and phone) per country/days if in the files.',
  'plan: one line per item "HH:MM — text" (or "HH:MM–HH:MM — text"), times exactly as in the files; add realistic times only when the file gives a clear sequence (breakfast, check-out). Flights and trains always with number, route, departure and arrival time. Arrival day: flight, passport control, meeting the guide, transfer, check-in. Border days: border point and "(waiting time depends on the border)".',
  'DEPARTURE DAY (home flight) always: check-out, transfer, "HH:MM — At <Airport> (3 hours before the flight)", the flight; important = "Departure day. Passport in your hand luggage."; for a morning flight other_meal = "Breakfast take-away at the hotel reception (order the evening before)". Domestic/regional flights: at the airport 2–3 hours before.',
  'important: 1–3 short practical tips EVERY day: passport on border/flight/train days, modest dress and headscarf for mosques/mausoleums/ziarah, warm clothes for mountains/canyons in cold months, comfortable shoes, long drive → water and snacks, time difference when it changes (Kyrgyzstan UTC+6, Kazakhstan/Uzbekistan/Tajikistan/Turkmenistan UTC+5).',
  'Every day when the group arrives in Uzbekistan, the first line of plan after landing/crossing must be: "Welcome to the land of Imam al-Bukhari, Imam at-Tirmizi and Imam al-Turdi" (and "Welcome back …" if they were there before).',
  'night: "Hotel name, City, Country"; "" for the last day (night flight / home); unknown hotel → "Hotel ?, City, Country". back: return time/place if given.',
  'lunch / dinner / other_meal: "Restaurant · HH:MM · dishes" when known, or the meal from the program ("Welcome dinner · 18:30 · local restaurant"); breakfast at the hotel is never written. Never write prices or portions.',
  'meet_time "HH:MM" and meet_place (e.g. "Hotel lobby", "Arrivals hall, Tashkent International Airport") for every day with a program.',
  '*_l fields: the same texts translated into %LANG% (natural, simple, for tourists 30–60 years old); hotel, place and restaurant names, flight numbers and times not translated. Leave *_l empty if the language is English.',
  'language: the tourists\' language in English ("Bahasa Indonesia", "Bahasa Melayu", "English", "Russian", "Turkish"…) — from where the group comes from.',
  'tourists: full names exactly as in the rooming list, and room type / roommate if given (no passport numbers, no dates of birth).',
  'missing: list in Russian, short, what is still unknown and must be asked from the agent (e.g. "номер рейса Ташкент → Бишкек 27.11", "отель в Бухаре").',
  'NEVER: prices, costs, net rates, margins, discounts, supplier phone numbers, passport numbers, dates of birth, internal notes. Unknown fact → "?" — NEVER invent.'
].join('\n');

function geminiCall_(parts) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('нет GEMINI_KEY в свойствах скрипта');
  var body = { contents: [{ role: 'user', parts: parts }],
               generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.1, maxOutputTokens: 65536,
                                   thinkingConfig: { thinkingBudget: 4096 } } };   // 01.12: «размышления» съедали лимит → JSON обрывался
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent?key=' + encodeURIComponent(key);
  var last = '';
  for (var a = 0; a < 3; a++) {
    var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      var j = JSON.parse(r.getContentText()), c = (j.candidates || [])[0] || {};
      var txt = ((c.content || {}).parts || []).map(function (p) { return p.text || ''; }).join('');
      try { return JSON.parse(txt); }
      catch (x) { last = 'ответ оборван (' + (c.finishReason || '?') + ', ' + txt.length + ' знаков)'; Logger.log('Gemini: ' + last + ' — повтор'); continue; }
    }
    if (r.getResponseCode() !== 429 && r.getResponseCode() < 500) throw new Error('Gemini ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
    Utilities.sleep(8000 * (a + 1));
  }
  throw new Error('Gemini не ответил' + (last ? ': ' + last : ''));
}

// два прохода: 1) собрать путеводитель; 2) проверить себя по файлам и дописать пропущенное
function gemini_(files, lang, current) {
  var rules = RULES.replace('%LANG%', lang || 'the tourists\' language');
  var ex = example_();
  var base = [{ text: rules }];
  if (ex) base.push({ text: '=== EXAMPLE (another group, finished and approved — copy this level of detail; do NOT copy its facts) ===\n' + ex });
  if (current) base.push({ text: '=== CURRENT GUIDE TABLE OF THIS GROUP (filled by people — keep their facts, fill only what is empty or "?") ===\n' + current });
  base = base.concat(files);
  var d = geminiCall_(base.concat([{ text: 'Now return the JSON for THIS group.' }]));
  var review = base.concat([{ text: '=== YOUR DRAFT ===\n' + JSON.stringify(d) + '\n\nCHECK YOUR DRAFT against EVERY file above and the rules, item by item: every day present (no gaps in dates), every flight/train number and time, every hotel and night, meet time and place, important tips every day, departure day rules, Uzbekistan welcome line, meals from the program, tourists from the rooming list, translation of every text. Replace "?" wherever a file gives the answer. Return the corrected COMPLETE JSON.' }]);
  try { var d2 = geminiCall_(review); if (d2 && d2.days && d2.days.length >= (d.days || []).length) d = d2; } catch (x) {}
  return d;
}

function clean_(s) {
  s = String(s || '');
  s = s.replace(/\b[A-Z]{1,2}\d{6,8}\b/g, '');                                  // похоже на паспорт
  s = s.replace(/(\d[\d\s.,]*\s?(USD|EUR|KZT|UZS|KGS|SGD|MYR|IDR|тг|тенге|сум|\$|₸))|(\$\s?\d[\d.,]*)/gi, '');  // цены
  return s.trim();
}

// заполнить одну группу. testFolderId — куда положить таблицу при проверке (иначе — в папку группы)
function fillOne_(folderId, partner, testFolderId) {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GEMINI_KEY')) throw new Error('нет GEMINI_KEY — автозаполнение выключено');
  var gf = DriveApp.getFolderById(folderId);
  if (NOT_GROUP.test(gf.getName())) return 'не группа: ' + gf.getName();
  var src = sources_(gf, 0, []);
  if (!src.length) return 'нет файлов';
  src.sort(function (a, b) { return b.getLastUpdated() - a.getLastUpdated(); });
  var file = testFolderId ? null : guideSheet_(gf);
  var langName = '', current = '';
  if (file) {
    var sh0 = SpreadsheetApp.openById(file.getId()).getSheetByName('Путеводитель');
    langName = sh0.getRange('B8').getDisplayValue();
    current = sh0.getRange('A1:T80').getDisplayValues().filter(function (r, i) { return (i < 21 || i >= 27) && r.join('').trim(); })
      .map(function (r) { while (r.length && r[r.length - 1] === '') r.pop(); return r.join(' | '); }).join('\n').slice(0, 30000);
  }
  // файлы: самые свежие первыми, до MAX_FILES и MAX_BYTES
  var parts = [], used = [], bytes = 0;
  for (var i = 0; i < src.length && used.length < MAX_FILES; i++) {
    var sz = src[i].getSize() || 0; if (bytes + sz > MAX_BYTES) continue;
    try { var p = part_(src[i]); if (p) { parts = parts.concat(p); used.push(src[i]); bytes += sz; } } catch (x) {}
  }
  if (!parts.length) return 'файлы не прочитались';
  var d = gemini_(parts, langName, current);
  // 31.12.2026: Gemini иногда отдаёт даты как «2026-12-31» или без года — дни недели января считались по прошлому году,
  // а название группы — как состав («Indonesia — 5 guests: 4 adults …»). Приводим к одному виду до записи в таблицу.
  fixDates_(d, new Date()); d.group = shortName_(d.group, gf.getName());
  // тур уже прошёл — ничего не создаём (28.11 автопилот сделал таблицы для июньских и октябрьских туров)
  var to = parseDate_(d.date_to), today = new Date(); today.setHours(0, 0, 0, 0);
  if (!testFolderId && to && to < today) { props.setProperty('fill_' + folderId, sig_(src)); return 'тур уже прошёл (' + d.date_to + ') — пропущено'; }
  var created = false;
  if (!file) {
    file = DriveApp.getFileById(TEMPLATE_ID).makeCopy('🟡 Путеводитель — ' + gf.getName(), testFolderId ? DriveApp.getFolderById(testFolderId) : gf);
    created = true;
  }
  var ss = SpreadsheetApp.openById(file.getId()), sh = ss.getSheetByName('Путеводитель');
  var lang = langName || d.language || '';
  var lk = /indonesia/i.test(lang) ? 'Bahasa' : /english/i.test(lang) ? '' : lang;
  var did = [];
  /* 18.12.2026 (владелец: «роботы всегда должны читать и синхронизировать»): робот помнит, что сам записал в клетку
     (свойство auto_<id таблицы>: клетка → отпечаток текста). Правило — putRule_ ниже. */
  var auto = {}; try { auto = JSON.parse(props.getProperty('auto_' + file.getId()) || '{}'); } catch (x) { auto = {}; }
  var published = !created && sh.getRange('B23').getValue() === true, upd = [];
  function put(a1, v) {
    // 22.12.2026 (владелец): поле, которое он стёр в админке, помечено примечанием к клетке «Убрано владельцем…» — робот его не заполняет.
    try { if (/убрано владельцем/i.test(String(sh.getRange(a1).getNote() || ''))) return; } catch (x) {}
    v = clean_(v); if (!v || v === '?') { if (v === '?' && String(sh.getRange(a1).getDisplayValue()).trim() === '') { sh.getRange(a1).setValue('?'); } return; }
    var r = sh.getRange(a1), cur = String(r.getDisplayValue()).trim(), act = putRule_(cur, v, auto[a1], published);
    if (!act) return;
    r.setValue(/^\d{1,2}:\d\d$/.test(v) ? "'" + v : v); did.push(a1); auto[a1] = cellHash_(v); if (act === 'update') upd.push(a1);
  }
  if (created) sh.getRange('A1').setValue('Путеводитель — ' + (d.group || gf.getName()) + ', ' + d.date_from + ' – ' + d.date_to);
  put('B5', d.guests); put('B6', partner); put('B7', d.date_from + ' – ' + d.date_to + (d.countries ? ' · ' + d.countries : '')); put('B8', lang);
  if (created) put('B9', 'King Wings');
  put('B11', d.leader); put('B12', d.arrival); put('B13', d.departure); put('B14', d.hotels); put('B15', d.booking);
  put('B16', d.guide); put('B17', d.guide_phone); put('B19', d.driver);
  var colA = sh.getRange('A1:A80').getDisplayValues(), hdr = 0;
  for (var k = 0; k < colA.length; k++) if (colA[k][0] === 'День') { hdr = k + 1; break; }
  if (!hdr) throw new Error('нет строки «День»');
  if (lk) {
    var h = sh.getRange(hdr, 13, 1, 8);
    if (!String(h.getCell(1, 1).getDisplayValue())) h.setValues([['Название дня (' + lk + ')', 'Место встречи (' + lk + ')', 'План дня (' + lk + ')', 'Важно сегодня (' + lk + ')', 'Ночлег (' + lk + ')', 'Обед (' + lk + ')', 'Ужин (' + lk + ')', 'Другое питание (' + lk + ')']]);
  }
  var wd = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], y = +(String(d.date_from).match(/\d{4}/) || [new Date().getFullYear()])[0];
  var m0 = String(d.date_from).match(/(\d{1,2})\.(\d{1,2})/);
  (d.days || []).forEach(function (x, n) {
    var row = hdr + 1 + n, m = String(x.date || '').match(/(\d{1,2})\.(\d{1,2})/), dd = '';
    if (m) {
      var yy = (m0 && +m[2] < +m0[2]) ? y + 1 : y;   // тур через Новый год
      var dt = new Date(yy, +m[2] - 1, +m[1]); dd = ('0' + m[1]).slice(-2) + '.' + ('0' + m[2]).slice(-2) + ' ' + wd[dt.getDay()];
    }
    var cols = { A: String(n + 1), B: dd, C: x.title, D: x.meet_time, E: x.meet_place, F: x.plan, G: x.important, H: x.night, I: x.back, J: x.lunch, K: x.dinner, L: x.other_meal };
    if (lk) { cols.M = x.title_l; cols.N = x.meet_place_l; cols.O = x.plan_l; cols.P = x.important_l; cols.Q = x.night_l; cols.R = x.lunch_l; cols.S = x.dinner_l; cols.T = x.other_meal_l; }
    Object.keys(cols).forEach(function (c) { put(c + row, cols[c]); });
  });
  // туристы — имена и тип номера, только если листа ещё нет
  var tl = (d.tourists || []).filter(function (t) { return t && t.name; });
  if (tl.length && !ss.getSheetByName('Туристы')) {
    var ts = ss.insertSheet('Туристы');
    ts.getRange('A1').setValue('Туристы — личная часть путеводителя (каждый один раз нажимает своё имя)');
    ts.getRange('A2').setValue('Имена заполнил автопилот из файлов группы — проверьте. Комнаты, билеты, сообщения — по мере появления. НЕ писать: номер паспорта, дату рождения.');
    ts.getRange('A4:K4').setValues([['№', 'Имя (латиницей, как в списке группы)', 'Комната', '', '', '', '', '', 'Билеты (дата · рейс · место · бронь)', 'Личное сообщение (EN)', 'Личное сообщение (' + (lk || 'EN') + ')']]);
    ts.getRange(5, 1, tl.length, 3).setValues(tl.map(function (t, i) { return [String(i + 1), clean_(t.name), clean_(t.room || '')]; }));
    did.push('Туристы');
  }
  var miss = (d.missing || []).slice(0, 12);
  var note = '🟡 Заполнил автопилот (Gemini, 2 прохода) ' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM HH:mm') + ' из ' + used.length + ' файлов: ' +
    used.map(function (f) { return '«' + f.getName() + '»'; }).join(', ') + '. Клеток: ' + did.length + '.' + (upd.length ? ' Обновлено по новым файлам: ' + upd.join(', ') + '.' : '') +
    (published && did.length ? ' Путеводитель уже опубликован — робот дописал только пустые клетки и «?»; остальное по новым файлам проверьте сами.' : '') +
    (miss.length ? ' Не хватает: ' + miss.join('; ') + '.' : '') + ' Проверьте всё; потом галочка «Опубликовать».';
  if (!testFolderId) { try { tellOwner_(file, gf.getName(), created, miss, d); } catch (x) {} }
  var b24 = sh.getRange('B24'); b24.setValue((String(b24.getValue() || '') ? b24.getValue() + '\n' : '') + note);
  if (!testFolderId) props.setProperty('fill_' + folderId, sig_(src));
  if (!testFolderId) { try { props.setProperty('auto_' + file.getId(), JSON.stringify(auto)); } catch (x) {} }
  return (created ? 'создана таблица, ' : '') + 'заполнено клеток: ' + did.length + (miss.length ? ', не хватает: ' + miss.length : '') + ' · ' + file.getUrl();
}

/* 31.12.2026 — даты от Gemini в один вид «дд.мм.гггг».
   Понимает: 31.12.2026 · 2026-12-31 · 31 Dec 2026 · 31.12 (без года). Без года: год тот, при котором дата ближе всего к сегодняшнему дню;
   у date_to — год начала, а если месяц конца меньше месяца начала — следующий. Первый и последний день сверяются с днями (days). */
function parseAny_(s) {
  s = String(s || '').trim(); var m;
  if ((m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/))) return { d: +m[1], m: +m[2], y: +m[3] };
  if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) return { d: +m[3], m: +m[2], y: +m[1] };
  if ((m = s.match(/(\d{1,2})\s+([A-Za-zА-Яа-я]{3,})\.?\s*(\d{4})?/))) { var mi = monthIdx_(m[2]); if (mi >= 0) return { d: +m[1], m: mi + 1, y: m[3] ? +m[3] : 0 }; }
  if ((m = s.match(/(\d{1,2})\.(\d{1,2})/))) return { d: +m[1], m: +m[2], y: 0 };
  return null;
}
function fmtD_(o) { return ('0' + o.d).slice(-2) + '.' + ('0' + o.m).slice(-2) + '.' + o.y; }
function fixDates_(d, now) {
  var a = parseAny_(d.date_from), b = parseAny_(d.date_to), days = d.days || [];
  var f = days.length ? parseAny_(days[0].date) : null, l = days.length ? parseAny_(days[days.length - 1].date) : null;
  if (!a && f) a = { d: f.d, m: f.m, y: 0 };
  if (!a) return d;
  if (!a.y) {   // год не написан — ближайший к сегодня
    var best = 0, bd = 1e18;
    [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].forEach(function (y) {
      var df = Math.abs(new Date(y, a.m - 1, a.d).getTime() - now.getTime()); if (df < bd) { bd = df; best = y; }
    });
    a.y = best;
  }
  if (f && (f.d !== a.d || f.m !== a.m)) {   // первый день в программе не совпал с началом — верим дням, если разница до 3 дней
    var fy = (f.m < a.m && a.m - f.m > 6) ? a.y + 1 : (f.m > a.m && f.m - a.m > 6) ? a.y - 1 : a.y;
    if (Math.abs(new Date(fy, f.m - 1, f.d) - new Date(a.y, a.m - 1, a.d)) <= 3 * 864e5) a = { d: f.d, m: f.m, y: fy };
  }
  if (!b && l) b = { d: l.d, m: l.m, y: 0 };
  if (b) { if (!b.y || b.y < a.y) b.y = a.y + (b.m < a.m ? 1 : 0); d.date_to = fmtD_(b); }
  d.date_from = fmtD_(a);
  return d;
}
// короткое название группы; если Gemini поставил состав группы — берём название папки без дат
function shortName_(n, folder) {
  n = String(n || '').trim();
  if (n && n.length <= 60 && !/\b(guests?|adults?|child(ren)?|infants?|tamu)\b|гост|взросл|:/i.test(n)) return n;
  var f = String(folder || '').replace(/^\s*\d{1,2}(?:\s*[A-Za-zА-Яа-я]{3,9}\.?)?\s*[-–]\s*\d{1,2}\s*[A-Za-zА-Яа-я]{3,9}\.?\s*/, '')
    .replace(/\s*\([^)]*\)/g, '').replace(/\s*\d+\s*rooms?\b/i, '').replace(/^[\s.·-]+|[\s.·-]+$/g, '');
  return f || n.slice(0, 60) || String(folder || '');
}
/* 31.12.2026 (владелец): если в папке группы нет программы / рейсов / отелей — сообщение в бот, а не только строка в таблице.
   Пишем строку в очередь бота (лист «Путеводитель» таблицы «Взаиморасчёты King Wings», Статус «Ждёт») — бот сам отправит администраторам.
   Одно сообщение на один и тот же список «не хватает» (свойство miss_<id таблицы>), чтобы бот не засорялся. */
function tellOwner_(file, folderName, created, miss, d) {
  miss = (miss || []).slice(0, 8);
  var noProg = !(d.days || []).length || (d.days || []).every(function (x) { return !String(x.plan || '').replace(/\?/g, '').trim(); });
  if (!miss.length && !noProg) return 'нечего сообщать';
  var props = PropertiesService.getScriptProperties(), key = 'miss_' + file.getId();
  var sig = cellHash_((noProg ? 'P|' : '') + miss.join('|'));
  if (props.getProperty(key) === sig) return 'уже сообщали';
  var text = '🟡 Путеводитель «' + folderName + '»: ' + (created ? 'робот создал таблицу' : 'робот дочитал новые файлы') + '.\n' +
    (noProg ? '❗ В папке группы нет программы по дням — путеводитель будет пустым. Положите программу в папку.\n' : '') +
    (miss.length ? 'Не хватает:\n• ' + miss.join('\n• ') + '\n' : '') +
    'Когда файлы появятся в папке группы, робот дочитает их сам в течение часа.';
  var sh = SpreadsheetApp.openById(SETTLE_ID).getSheetByName('Путеводитель');
  if (!sh) return 'нет листа очереди';
  var last = sh.getLastRow(), n = last > 1 ? (parseInt(sh.getRange(last, 1).getDisplayValue(), 10) || last - 1) + 1 : 1;
  sh.appendRow([String(n), Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM.yyyy HH:mm'), 'Путеводитель', folderName, 'Сообщение King Wings', text, file.getUrl(), 'Ждёт', '', '', '', 'автопилот: не хватает|' + file.getId()]);
  props.setProperty(key, sig);
  return 'сообщение в очереди';
}

/* Что робот делает с клеткой. cur — что в клетке сейчас, v — что прочитано из файлов, mark — отпечаток того, что робот сам
   записал туда в прошлый раз (нет — клетку заполнял человек или Claude), published — стоит галочка «Опубликовать».
   'fill'   — клетка пустая, «?» или короткая с «?»: заполняем (как было всегда).
   'update' — путеводитель ещё НЕ опубликован и: (а) в клетке до сих пор ровно то, что записал робот, а из новых файлов читается другое;
              или (б) в клетке остался «?», а в новом тексте вопросов меньше. Опубликованный путеводитель робот так не меняет — его видят туристы.
   ''       — не трогаем (вписал человек или Claude, либо менять нечего). */
function putRule_(cur, v, mark, published) {
  cur = String(cur == null ? '' : cur).trim(); v = String(v == null ? '' : v).trim();
  if (!v || v === '?') return '';
  if (cur === '' || cur === '?' || (/\?/.test(cur) && cur.length < 40)) return 'fill';
  if (published || cur === v) return '';
  if (mark && mark === cellHash_(cur)) return 'update';
  var q = function (t) { return (t.match(/\?/g) || []).length; };
  if (q(cur) > 0 && q(v) < q(cur) && v.length >= cur.length * 0.6) return 'update';
  return '';
}
function cellHash_(t) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(t).trim(), Utilities.Charset.UTF_8)).slice(0, 10); }

// УБОРКА ошибки 28.11.2026: таблицы, которые автопилот создал не там (в «from …», «Personal») или для прошедших туров.
// Убирает в корзину ТОЛЬКО таблицы автопилота (есть «Заполнил автопилот» в B24), без галочки «Опубликовать» и без ссылки в B25.
function cleanupAutoJunk() {
  var it = DriveApp.searchFiles("title contains 'Путеводитель' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
  var today = new Date(); today.setHours(0, 0, 0, 0); var n = 0;
  while (it.hasNext()) {
    var f = it.next();
    try {
      var sh = SpreadsheetApp.openById(f.getId()).getSheetByName('Путеводитель'); if (!sh) continue;
      var b24 = sh.getRange('B24').getDisplayValue(), b23 = sh.getRange('B23').getValue(), b25 = sh.getRange('B25').getDisplayValue();
      if (b24.indexOf('Заполнил автопилот') < 0 || b23 === true || /\/g\//.test(b25)) continue;
      if (b24.indexOf('Claude') >= 0) continue;   // таблицу вёл Claude — не трогать
      var parent = parentName_(f), end = endDate_(f);
      if (NOT_GROUP.test(parent) || (end && end < today)) { f.setTrashed(true); n++; Logger.log('в корзину: ' + f.getName() + ' (папка «' + parent + '»)'); }
    } catch (x) {}
  }
  Logger.log('Убрано в корзину: ' + n);
  return n;
}

// ПРОВЕРКА без риска: заполнить копию шаблона в папке «Claude Testing» по файлам одной группы (название папки группы)
function testFill() {
  var NAME = PropertiesService.getScriptProperties().getProperty('TEST_GROUP') || 'Zoir';   // ← часть названия папки группы
  var test = DriveApp.getFoldersByName('Claude Testing').next().getId();
  var tops = DriveApp.getFoldersByName('1. Confirmed');
  while (tops.hasNext()) {
    var ms = tops.next().getFolders();
    while (ms.hasNext()) {
      var gs = ms.next().getFolders();
      while (gs.hasNext()) { var g = gs.next(); if (g.getName().indexOf(NAME) >= 0) { Logger.log(fillOne_(g.getId(), 'TEST', test)); return; } }
    }
  }
  Logger.log('папка не найдена: ' + NAME);
}
