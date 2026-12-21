/**
 * Админка King Wings — пульт сайта программ для агентов (kingwingstravel-dmc.com/programs/).
 * Веб-приложение в Google-аккаунте King Wings. Сохраняет изменения прямо в GitHub (kingwingstravel/galeri),
 * сайт пересобирается сам за 2–3 минуты. Claude и программист не нужны.
 *
 * УСТАНОВКА (один раз):
 *  1) script.google.com → Новый проект «Админка King Wings» → файл Code.gs = этот текст;
 *     «+» → HTML → имя Index → вставить Index.html.
 *  2) Развернуть → Новое развертывание → Веб-приложение: «Запуск от имени: я», «Доступ: только я» → Развернуть.
 *     Адрес …/exec — это и есть админка (добавить в закладки / на главный экран телефона).
 *  3) При первом открытии админка попросит ключ GitHub (fine-grained token: репозиторий galeri,
 *     Contents: Read and write, Actions: Read). Вставляет владелец.
 *
 * ВЕРСИЯ 2 (26.11.2026): пульт ВСЕХ сайтов King Wings.
 *  Админка сама находит сайты: в любом репозитории kingwingstravel файл «kw-site.json» (или «<имя>.kw-site.json»)
 *  = паспорт сайта. Новый сайт с паспортом появляется на главной сам — без Claude и без программиста.
 *  Поля паспорта: name, emoji, color, about, url, links[{t,u}], kind (programs | gallery | guides | page),
 *  workflow (имя сборки в GitHub Actions), settings (путь к json настроек), content (папка данных), order, help[].
 *  Открытые репозитории (trip) читаются и без ключа; закрытые (galeri) — по ключу.
 */
var CFG = { OWNER: 'kingwingstravel', REPO: 'galeri', BRANCH: 'main', DIR: 'programs/content',
            SETTINGS: 'programs/settings.json', LIVE: 'https://raw.githubusercontent.com/kingwingstravel/trip/main/live.json',
            SITE: 'https://trip.kingwingstravel-dmc.com/programs/' };
var LANGS = ['en', 'id', 'tr', 'es', 'hi'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('King Wings Admin')
    .setFaviconUrl('https://trip.kingwingstravel-dmc.com/tools/admin/icon-64.png')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-capable', 'yes');
}

/* ---------- GitHub ---------- */
function token_() { return PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN'); }
function gh_(method, path, body, repo) {
  var t = token_();
  if (!t) throw new Error('NO_TOKEN');
  var opt = { method: method, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var r, c;
  for (var k = 0; k < 3; k++) {   // GitHub иногда отвечает 502/503 — пробуем ещё раз
    r = UrlFetchApp.fetch('https://api.github.com/repos/' + CFG.OWNER + '/' + (repo || CFG.REPO) + path, opt);
    c = r.getResponseCode();
    if (c < 500) break;
    Utilities.sleep(700 * (k + 1));
  }
  if ((c === 404 || (c === 403 && repo)) && method === 'get') return null;
  if (c === 401) throw new Error('Ключ GitHub не подходит или истёк — замените его (⚙︎ Ключ).');
  if (c >= 300) throw new Error('GitHub ' + c + ': ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText() || '{}');
}
function getText_(path) {
  var r = gh_('get', '/contents/' + encodeURI(path) + '?ref=' + CFG.BRANCH);
  if (!r) return null;
  var bytes = Utilities.base64Decode(r.content.replace(/\n/g, ''));
  return { sha: r.sha, text: Utilities.newBlob(bytes).getDataAsString('UTF-8') };
}
function putText_(path, text, sha, msg) {
  var body = { message: msg, content: Utilities.base64Encode(text, Utilities.Charset.UTF_8), branch: CFG.BRANCH };
  if (sha) body.sha = sha;
  var r = gh_('put', '/contents/' + encodeURI(path), body);
  return r.content.sha;
}
function who_() { try { return Session.getActiveUser().getEmail() || 'админка'; } catch (e) { return 'админка'; } }

/* ---------- API для страницы ---------- */
function api_hasToken() { return !!token_(); }
function api_setToken(t) {
  t = String(t || '').trim();
  if (!t) throw new Error('Пустой ключ');
  PropertiesService.getScriptProperties().setProperty('GITHUB_TOKEN', t);
  try { gh_('get', ''); } catch (e) { PropertiesService.getScriptProperties().deleteProperty('GITHUB_TOKEN'); throw new Error('GitHub не принял ключ: ' + e.message); }
  return true;
}

function api_state() {
  var out = { site: CFG.SITE, programs: [], settings: null, live: null, build: null };
  var s = getText_(CFG.SETTINGS);
  out.settings = s ? { sha: s.sha, data: JSON.parse(s.text) } : { sha: null, data: {} };
  var list = gh_('get', '/contents/' + CFG.DIR + '?ref=' + CFG.BRANCH) || [];
  list.filter(function (f) { return /\.json$/.test(f.name); }).forEach(function (f) {
    var p = getText_(f.path), d = JSON.parse(p.text);
    out.programs.push({ path: f.path, sha: p.sha, slug: d.slug, order: d.order, hidden: !!d.hidden, days: d.days, nights: d.nights,
      countries: d.countries || [], langs: LANGS.filter(function (l) { return d[l]; }),
      title: (d.en || d.id || {}).title || d.slug, orders: LANGS.reduce(function (o, l) { if (d['order_' + l] != null) o[l] = d['order_' + l]; return o; }, {}),
      prices: !!d.prices, season: (d.en || {}).season || '' });
  });
  out.programs.sort(function (a, b) { return a.order - b.order; });
  try { out.live = JSON.parse(UrlFetchApp.fetch(CFG.LIVE, { muteHttpExceptions: true }).getContentText()); } catch (e) {}
  try {
    var runs = gh_('get', '/actions/runs?per_page=5&branch=' + CFG.BRANCH);
    var r = (runs.workflow_runs || []).filter(function (x) { return /program/i.test(x.name); })[0] || (runs.workflow_runs || [])[0];
    if (r) out.build = { status: r.status, result: r.conclusion, at: r.updated_at, url: r.html_url };
  } catch (e) {}
  return out;
}

function api_program(path) {
  var p = getText_(path);
  return { path: path, sha: p.sha, data: JSON.parse(p.text) };
}

function check_(d) {
  var errs = [];
  LANGS.forEach(function (l) {
    if (!d[l]) return;
    if ((d[l].itinerary || []).length !== d.days) errs.push(l.toUpperCase() + ': дней в программе ' + (d[l].itinerary || []).length + ', а должно быть ' + d.days);
    var n = (d[l].stays || []).reduce(function (a, s) { return a + (+s[2] || 0); }, 0);
    if (n !== d.nights) errs.push(l.toUpperCase() + ': ночей в отелях ' + n + ', а должно быть ' + d.nights);
    if (!d[l].title) errs.push(l.toUpperCase() + ': нет названия');
  });
  if (d.prices) Object.keys(d.prices).forEach(function (h) {
    Object.keys(d.prices[h]).forEach(function (m) {
      Object.keys(d.prices[h][m]).forEach(function (g) {
        var v = d.prices[h][m][g];
        if (!(v > 0 && v < 100000)) errs.push('Цена ' + h + '★ ' + m + ' на ' + g + ' гостей: «' + v + '» — нужно число');
      });
    });
  });
  if (!/^[a-z0-9-]+$/.test(d.slug || '')) errs.push('Адрес страницы (slug): только латиница, цифры и «-»');
  return errs;
}

function api_saveProgram(path, sha, data, what) {
  var errs = check_(data);
  if (errs.length) throw new Error(errs.join('\n'));
  try { pricesToSheet_(data); } catch (e) {}   // цены для PIN-агентов — копия в таблицу
  CacheService.getScriptCache().remove('sites2');
  var nsha = putText_(path, JSON.stringify(data, null, 2) + '\n', sha, 'Админка: ' + (what || 'программа') + ' — ' + data.slug + ' (' + who_() + ')');
  return { sha: nsha };
}

function api_saveSettings(sha, data, what) {
  CacheService.getScriptCache().remove('sites2');
  var nsha = putText_(CFG.SETTINGS, JSON.stringify(data, null, 2) + '\n', sha, 'Админка: ' + (what || 'настройки') + ' (' + who_() + ')');
  return { sha: nsha };
}

function api_duplicate(path) {
  var p = api_program(path), d = p.data;
  var list = gh_('get', '/contents/' + CFG.DIR + '?ref=' + CFG.BRANCH) || [];
  var nums = list.map(function (f) { return parseInt(f.name, 10) || 0; });
  var n = Math.max.apply(null, nums.concat([0])) + 1, num = ('0' + n).slice(-2);
  d.slug = d.slug + '-copy-' + num; d.order = n; d.hidden = true;
  LANGS.forEach(function (l) { delete d['order_' + l]; if (d[l]) d[l].title = d[l].title + ' (копия)'; });
  var np = CFG.DIR + '/' + num + '-' + d.slug + '.json';
  putText_(np, JSON.stringify(d, null, 2) + '\n', null, 'Админка: копия программы ' + d.slug + ' (' + who_() + ')');
  return np;
}

/* ================= ПАПКИ ГРУПП НА ДИСКЕ (27.11.2026) ================= */
// Туризм / 1.b2b / <агент> / <год> / <«Confirmed» | «Quotation» | «Drafted»> / [<месяц>] / <группа>
// Номер перед словом не важен («1. Confirmed», «2. Confirmed» — одно и то же).
var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
            янв: 0, фев: 1, мар: 2, апр: 3, мая: 4, май: 4, июн: 5, июл: 6, авг: 7, сен: 8, окт: 9, ноя: 10, дек: 11 };
function mon_(s) { var k = String(s || '').toLowerCase().replace(/[^a-zа-я]/g, '').slice(0, 3); return MON[k] != null ? MON[k] : -1; }
function stage_(name) { var n = String(name).toLowerCase(); return /confirm/.test(n) ? 'ok' : /quot/.test(n) ? 'offer' : /draft/.test(n) ? 'new' : ''; }
var SKIP = /^(архив|archive|initial info|personal|whatsapp|from |offer$|\d*\.?\s*(quotation|quoted|confirmed|drafted|completed)\s*$)/i;
// Даты из названия: «02-08 Dec.», «26-Nov.- 6 Dec.», «30 Dec.-6 Jan.», «15-17 Bishkek, 17-20 Almaty» (месяц из папки)
function datesFromName_(name, year, m0) {
  var s = String(name).replace(/^\s*\d{1,2}\.\s+/, ' '), toks = [], re = /\d+|[A-Za-zА-Яа-я]{3,}/g, x;
  while ((x = re.exec(s))) {
    var t = x[0], before = s.slice(0, x.index).replace(/\s+$/, ''), after = s.slice(x.index + t.length);
    if (/^\d+$/.test(t)) {   // число = день, если это не «25+1», «20 Pax», «3 Star», «2025»
      if (t.length > 2 || +t < 1 || +t > 31) continue;
      if (/\+$/.test(before) || /^\s*(\+|pax|star|чел|stan|★|\*|d\d|n\b|ноч|night|day|infant|inf\b|child|twin|dbl|sgl|trp|room|номер|реб|взр)/i.test(after)) continue;
      toks.push({ d: +t });
    } else if (mon_(t) >= 0 && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)/i.test(t)) toks.push({ m: mon_(t) });
  }
  var days = [], cm = null;   // месяц стоит после числа («02-08 Dec») или до него («Nov 26»)
  for (var i = 0; i < toks.length; i++) {
    if (toks[i].d != null) days.push({ d: toks[i].d, m: null });
    else { for (var k = days.length - 1; k >= 0 && days[k].m == null; k--) days[k].m = toks[i].m; cm = toks[i].m; }
  }
  var lastM = -1; for (var q = 0; q < days.length; q++) if (days[q].m != null) lastM = q;
  if (lastM >= 0 && lastM < days.length - 1) days = days.slice(0, lastM + 1);   // «3-6 Nov. 7 Pax (1 Infant)» — после месяца уже не даты
  if (!days.length) return null;
  var a = days[0], b = days[days.length - 1];
  var ma = a.m != null ? a.m : (m0 >= 0 ? m0 : cm), mb = b.m != null ? b.m : ma;
  if (ma == null || ma < 0) return null;
  var A = new Date(year, ma, a.d), B = new Date(year, mb, b.d);
  if (B < A) B = new Date(year, mb + (b.m == null ? 1 : 12), b.d);   // через месяц / Новый год
  return { start: A, end: B };
}
// Все группы из папок b2b (кэш 10 минут). Только текущие и будущие (или без дат, но тронутые за 60 дней).
function scanGroups_(fresh) {
  var c = CacheService.getScriptCache();
  if (!fresh) { var h = c.get('scan1'); if (h) return JSON.parse(h); }
  var out = [], today = new Date(); today.setHours(0, 0, 0, 0);
  var tops = DriveApp.getFoldersByName('1.b2b');
  while (tops.hasNext()) {
    var agents = tops.next().getFolders();
    while (agents.hasNext()) {
      var ag = agents.next(), agent = ag.getName(), years = ag.getFolders();
      if (SKIP.test(agent) || /email|website|whatsapp/i.test(agent)) continue;
      while (years.hasNext()) {
        var yf = years.next(), yr = +yf.getName();
        if (!(yr >= 2025 && yr <= 2035)) continue;
        var sts = yf.getFolders();
        while (sts.hasNext()) {
          var sf = sts.next(), st = stage_(sf.getName());
          if (!st) continue;
          var subs = sf.getFolders();
          while (subs.hasNext()) {
            var mf = subs.next(), m0 = mon_(mf.getName()), groups = [];
            if (m0 >= 0 && mf.getName().replace(/[^A-Za-zА-Яа-я]/g, '').length <= 9) { var gi = mf.getFolders(); while (gi.hasNext()) groups.push(gi.next()); }
            else groups.push(mf);
            groups.forEach(function (gf) {
              var nm = gf.getName();
              if (SKIP.test(nm)) return;
              var dd = datesFromName_(nm, yr, m0), upd = gf.getLastUpdated().getTime();
              var monthEnd = m0 >= 0 ? new Date(yr, m0 + 1, 0) : null;   // дат в названии нет — смотрим месяц папки
              if (dd ? dd.end < today : monthEnd ? monthEnd < today : upd < Date.now() - 60 * 864e5) return;
              out.push({ name: nm, agent: agent, year: yr, stage: st, stageName: sf.getName(), month: m0 >= 0 ? mf.getName() : '',
                start: dd ? dd.start.getTime() : 0, end: dd ? dd.end.getTime() : 0, folder: gf.getUrl(), id: gf.getId() });
            });
          }
        }
      }
    }
  }
  out.sort(function (x, y) { return (x.start || 9e15) - (y.start || 9e15); });
  try { c.put('scan1', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

// группы из таблиц «Путеводитель» (только смотреть): текущие и будущие, только Confirmed
function api_groups() {
  var out = [], today = new Date(); today.setHours(0, 0, 0, 0);
  scanGroups_().filter(function (g) { return g.stage === 'ok'; }).forEach(function (sg) {
    try {
      var gf = DriveApp.getFolderById(sg.id);
      var it = gf.getFilesByType(MimeType.GOOGLE_SHEETS), f = null;
      while (it.hasNext()) { var x = it.next(); if (x.getName().indexOf('Путеводитель') >= 0) { f = x; break; } }
      if (!f) {   // путеводителя ещё нет — группа всё равно видна (даты из названия папки)
        var a0 = sg.start ? new Date(sg.start) : null, b0 = sg.end ? new Date(sg.end) : null;
        out.push({ name: sg.name, agent: sg.agent, dates: '', start: sg.start, end: sg.end, now: !!(a0 && b0 && a0 <= today && today <= b0),
          guests: '', lang: '', publish: false, link: '', pin: '', staff: '', partner: '', sheet: '', folder: sg.folder, fid: sg.id, noGuide: true });
        return;
      }
      var v = SpreadsheetApp.openById(f.getId()).getSheetByName('Путеводитель').getRange('A1:B26').getDisplayValues();
      var m = v[6][1].match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
      var a = m ? new Date(+m[3], +m[2] - 1, +m[1]) : null, b = m ? new Date(+m[6], +m[5] - 1, +m[4]) : null;
      if (b && b < today) return;
      var link = (v[24][1].match(/https:\/\/\S+\/g\/[a-z0-9]{8}\//) || [''])[0], pin = (v[24][1].match(/PIN\s*(\d{6})/) || ['', ''])[1];
      out.push({ name: gf.getName(), agent: sg.agent, dates: m ? m[0] : v[6][1], start: a ? a.getTime() : sg.start, end: b ? b.getTime() : sg.end,
        now: !!(a && b && a <= today && today <= b), guests: v[4][1], lang: v[7][1], publish: v[22][1] === 'TRUE',
        link: link, pin: pin, staff: v[25][1], partner: String(v[21][1] || '').replace(/\D/g, ''), sheet: f.getUrl(), folder: gf.getUrl(), fid: sg.id });
    } catch (e) {}
  });
  out.sort(function (x, y) { return x.start - y.start; });
  return out;
}


/* ================= ВЕРСИЯ 2: все сайты ================= */
var REPOS = ['galeri', 'trip'];   // запасной список, если ключ не умеет показывать список репозиториев
function repos_() {
  try {
    var r = UrlFetchApp.fetch('https://api.github.com/user/repos?per_page=100', { muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + token_(), Accept: 'application/vnd.github+json' } });
    if (r.getResponseCode() === 200) {
      var names = JSON.parse(r.getContentText()).filter(function (x) { return x.owner && x.owner.login === CFG.OWNER; }).map(function (x) { return x.name; });
      REPOS.forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
      return names;
    }
  } catch (e) {}
  return REPOS.slice();
}
// список файлов репозитория: сначала по ключу, для открытых — через jsDelivr (без ключа)
function files_(repo) {
  var t = null;
  try { t = gh_('get', '/git/trees/' + CFG.BRANCH + '?recursive=1', null, repo); } catch (e) {}
  if (t && t.tree) return { via: 'key', list: t.tree.filter(function (x) { return x.type === 'blob'; }).map(function (x) { return x.path; }) };
  try {   // открытый репозиторий: GitHub без ключа (свежие данные), запасной путь — jsDelivr
    var g = UrlFetchApp.fetch('https://api.github.com/repos/' + CFG.OWNER + '/' + repo + '/git/trees/' + CFG.BRANCH + '?recursive=1', { muteHttpExceptions: true, headers: { Accept: 'application/vnd.github+json' } });
    if (g.getResponseCode() === 200) return { via: 'public', list: JSON.parse(g.getContentText()).tree.filter(function (x) { return x.type === 'blob'; }).map(function (x) { return x.path; }) };
  } catch (e) {}
  try {
    var r = UrlFetchApp.fetch('https://data.jsdelivr.com/v1/packages/gh/' + CFG.OWNER + '/' + repo + '@' + CFG.BRANCH + '?structure=flat', { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return { via: 'public', list: JSON.parse(r.getContentText()).files.map(function (x) { return x.name.replace(/^\//, ''); }) };
  } catch (e) {}
  return { via: 'none', list: [] };
}
function readAny_(repo, path, via) {
  if (via === 'key') { var x = getTextR_(repo, path); return x ? x.text : null; }
  var r = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + CFG.OWNER + '/' + repo + '/' + CFG.BRANCH + '/' + encodeURI(path), { muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? r.getContentText('UTF-8') : null;
}
function getTextR_(repo, path) {
  var r = gh_('get', '/contents/' + encodeURI(path) + '?ref=' + CFG.BRANCH, null, repo);
  if (!r) return null;
  return { sha: r.sha, text: Utilities.newBlob(Utilities.base64Decode(r.content.replace(/\n/g, ''))).getDataAsString('UTF-8') };
}
function builds_(repo) {
  try { var runs = gh_('get', '/actions/runs?per_page=20&branch=' + CFG.BRANCH, null, repo); return (runs && runs.workflow_runs) || []; } catch (e) { return []; }
}
function lastCommit_(repo, dir) {
  try {
    var c = gh_('get', '/commits?per_page=1&sha=' + CFG.BRANCH + (dir ? '&path=' + encodeURIComponent(dir) : ''), null, repo);
    if (c && c[0]) return { at: c[0].commit.committer.date, msg: c[0].commit.message.split('\n')[0] };
  } catch (e) {}
  return null;
}

// Параллельные запросы к GitHub (быстрее в несколько раз). Возвращает тексты ответов или null.
function many_(reqs) {
  if (!reqs.length) return [];
  var t = token_(), list = reqs.map(function (q) {
    var h = { Accept: q.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' };
    if (q.key && t) h.Authorization = 'Bearer ' + t;
    return { url: q.url, headers: h, muteHttpExceptions: true };
  });
  var out = reqs.map(function () { return null; }), todo = list.map(function (x, k) { return k; });
  for (var a = 0; a < 3 && todo.length; a++) {
    var rs = UrlFetchApp.fetchAll(todo.map(function (k) { return list[k]; })), again = [];
    rs.forEach(function (r, n) { var k = todo[n], c = r.getResponseCode(); if (c === 200) out[k] = r.getContentText('UTF-8'); else if (c >= 500) again.push(k); });
    todo = again; if (todo.length) Utilities.sleep(700);
  }
  return out;
}
var API = 'https://api.github.com/repos/';
// Найти все сайты (паспорта kw-site.json). Кэш 30 минут; «обновить» на главной — сразу.
function api_sites(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) { var c = cache.get('sites2'); if (c) return JSON.parse(c); }
  var out = { sites: [], repos: [], live: null, at: new Date().toISOString() }, found = [];
  repos_().forEach(function (repo) {
    var f = files_(repo); out.repos.push({ name: repo, via: f.via, files: f.list.length });
    var runs = f.via === 'key' ? builds_(repo) : [];
    f.list.filter(function (p) { return /(^|\/)([\w-]+\.)?kw-site\.json$/.test(p); }).forEach(function (p) { found.push({ repo: repo, file: p, via: f.via, runs: runs, list: f.list }); });
  });
  // 1) паспорта — все сразу
  var txt = many_(found.map(function (x) {
    return x.via === 'key' ? { url: API + CFG.OWNER + '/' + x.repo + '/contents/' + encodeURI(x.file) + '?ref=' + CFG.BRANCH, key: 1, raw: 1 }
                           : { url: 'https://raw.githubusercontent.com/' + CFG.OWNER + '/' + x.repo + '/' + CFG.BRANCH + '/' + encodeURI(x.file) };
  }));
  // 2) последние изменения и настройки — тоже все сразу
  var extra = [];
  found.forEach(function (x, k) {
    var m; try { m = JSON.parse(txt[k] || ''); } catch (e) { m = { name: x.file.replace(/\.?kw-site\.json$/, '') || x.file, error: txt[k] == null ? 'GitHub не ответил — нажмите «обновить»' : 'в паспорте ошибка: ' + e.message }; }
    m.repo = x.repo; m.file = x.file; m.private = x.via !== 'public';
    m.id = (x.repo + '-' + x.file.replace(/\.?kw-site\.json$/, '').replace(/[^\w]+/g, '-')).replace(/-+$/, '');
    if (m.workflow) { var r = x.runs.filter(function (z) { return new RegExp(m.workflow, 'i').test(z.name); })[0]; if (r) m.build = { status: r.status, result: r.conclusion, at: r.updated_at, url: r.html_url }; }
    var dir = m.content || (x.file.indexOf('/') >= 0 ? x.file.replace(/\/[^\/]*$/, '') : '');
    if (x.via === 'key') {
      m._c = extra.length; extra.push({ url: API + CFG.OWNER + '/' + x.repo + '/commits?per_page=1&sha=' + CFG.BRANCH + (dir ? '&path=' + encodeURIComponent(dir) : ''), key: 1 });
      if (m.settings) { m._s = extra.length; extra.push({ url: API + CFG.OWNER + '/' + x.repo + '/contents/' + encodeURI(m.settings) + '?ref=' + CFG.BRANCH, key: 1, raw: 1 }); }
    }
    var L = x.list;
    if (m.kind === 'gallery' && m.content) m.count = L.filter(function (z) { return z.indexOf(m.content + '/') === 0 && /\/group\.json$/.test(z); }).length;
    if (m.kind === 'programs' && m.content) m.count = L.filter(function (z) { return z.indexOf(m.content + '/') === 0 && /\.json$/.test(z); }).length;
    if (m.kind === 'guides' && m.content) m.count = L.filter(function (z) { return new RegExp('^' + m.content + '/[a-z0-9]{8}/index\\.html$').test(z); }).length;
    out.sites.push(m);
  });
  var ex = many_(extra);
  out.sites.forEach(function (m) {
    if (m._c != null && ex[m._c]) { try { var c = JSON.parse(ex[m._c])[0]; if (c) m.changed = { at: c.commit.committer.date, msg: c.commit.message.split('\n')[0] }; } catch (e) {} }
    if (m._s != null && ex[m._s]) { try { m.settingsData = JSON.parse(ex[m._s]); } catch (e) {} }
    delete m._c; delete m._s;
  });
  out.sites.sort(function (a, b) { return (a.order != null ? a.order : 99) - (b.order != null ? b.order : 99); });
  try { out.live = JSON.parse(UrlFetchApp.fetch(CFG.LIVE, { muteHttpExceptions: true }).getContentText()); } catch (e) {}
  if (!out.sites.some(function (m) { return m.error; })) { try { cache.put('sites2', JSON.stringify(out), 1800); } catch (e) {} }
  return out;
}

// Проверка, что сайт открывается (код ответа), — по кнопке «Проверить»
function api_ping(url) {
  try { var t = Date.now(), r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }); return { code: r.getResponseCode(), ms: Date.now() - t }; }
  catch (e) { return { code: 0, ms: 0, error: String(e.message || e) }; }
}

// Галерея: список групп и «показать / скрыть»
function api_gallery(repo, dir) {
  var list = gh_('get', '/contents/' + dir + '?ref=' + CFG.BRANCH, null, repo) || [], out = [];
  list.filter(function (x) { return x.type === 'dir'; }).forEach(function (d) {
    var g = getTextR_(repo, d.path + '/group.json'); if (!g) return;
    var j = JSON.parse(g.text);
    out.push({ path: d.path + '/group.json', sha: g.sha, slug: j.slug, title: j.title, start: j.date_start, end: j.date_end, pax: j.pax, city: j.city,
      hidden: !!j.hidden, example: !!j.example, photos: (j.photos || []).length, videos: (j.videos || []).length, words: String(j.story || '').split(/\s+/).length });
  });
  out.sort(function (a, b) { return String(b.start).localeCompare(String(a.start)); });
  return out;
}
function api_galleryToggle(repo, path, hidden) {
  var g = getTextR_(repo, path), j = JSON.parse(g.text);
  if (hidden) j.hidden = true; else delete j.hidden;
  putTextR_(repo, path, JSON.stringify(j, null, 2) + '\n', g.sha, 'Админка: галерея — ' + (hidden ? 'скрыть ' : 'показать ') + j.slug + ' (' + who_() + ')');
  CacheService.getScriptCache().remove('sites2');
  return true;
}
function putTextR_(repo, path, text, sha, msg) {
  var body = { message: msg, content: Utilities.base64Encode(text, Utilities.Charset.UTF_8), branch: CFG.BRANCH };
  if (sha) body.sha = sha;
  return gh_('put', '/contents/' + encodeURI(path), body, repo).content.sha;
}
// Настройки любого сайта (простые поля: да/нет, текст, число) — для сайтов вида «page»
function api_siteSettings(repo, path) { var x = getTextR_(repo, path); return x ? { sha: x.sha, data: JSON.parse(x.text) } : null; }
function api_saveSiteSettings(repo, path, sha, data) {
  var r = putTextR_(repo, path, JSON.stringify(data, null, 2) + '\n', sha, 'Админка: настройки ' + path + ' (' + who_() + ')');
  CacheService.getScriptCache().remove('sites2');
  return { sha: r };
}


/* ================= PIN агентов (26.11.2026) ================= */
// Цены на сайте видят только агенты с PIN. PIN и копия цен — в таблице «KW — PIN агентов (цены для сайта Sales)».
var PIN_SHEET = '1ryBFBySbEXoISn6lEFbb-juZ49YoypmWmnuqm1sOd8M';
var PIN_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // без похожих 0/O, 1/I/L
function pinSS_() { return SpreadsheetApp.openById(PIN_SHEET); }
function pricesToSheet_(d) {
  var sh = pinSS_().getSheetByName('Цены'), v = sh.getDataRange().getValues(), row = -1;
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === d.slug) { row = i + 1; break; }
  if (!d.prices) { if (row > 0) sh.deleteRow(row); return; }
  var vals = [[d.slug, (d.en || {}).title || d.slug, new Date(), JSON.stringify(d.prices)]];
  if (row > 0) sh.getRange(row, 1, 1, 4).setValues(vals); else sh.appendRow(vals[0]);
}
function api_pricesSync() {   // все программы → таблица (кнопка в разделе PIN)
  var list = gh_('get', '/contents/' + CFG.DIR + '?ref=' + CFG.BRANCH) || [], n = 0;
  list.filter(function (f) { return /\.json$/.test(f.name); }).forEach(function (f) { var d = JSON.parse(getText_(f.path).text); pricesToSheet_(d); if (d.prices) n++; });
  return n;
}
function api_pins() {
  var ss = pinSS_(), v = ss.getSheetByName('PIN').getDataRange().getValues(), out = [], tz = 'Asia/Almaty';
  var f = function (x) { return x instanceof Date ? Utilities.formatDate(x, tz, 'yyyy-MM-dd') : String(x || ''); };
  for (var i = 1; i < v.length; i++) if (v[i][0]) out.push({ row: i + 1, pin: String(v[i][0]), agent: String(v[i][1]), country: String(v[i][2]), contact: String(v[i][3]),
    issued: f(v[i][4]), until: f(v[i][5]), on: v[i][6] === true || String(v[i][6]).toUpperCase() === 'TRUE', note: String(v[i][7]),
    count: +v[i][8] || 0, last: v[i][9] instanceof Date ? v[i][9].toISOString() : '' });
  var lg = ss.getSheetByName('Журнал'), n = lg.getLastRow(), log = [];
  if (n > 1) lg.getRange(Math.max(2, n - 39), 1, Math.min(40, n - 1), 6).getValues().reverse().forEach(function (r) {
    log.push({ at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), pin: String(r[1]), agent: String(r[2]), prog: String(r[3]), lang: String(r[4]), res: String(r[5]) }); });
  var pr = ss.getSheetByName('Цены').getLastRow() - 1;
  return { pins: out, log: log, priced: Math.max(0, pr), sheet: ss.getUrl() };
}
function api_pinAdd(o) {
  o = o || {}; if (!String(o.agent || '').trim()) throw new Error('Впишите название агентства');
  var sh = pinSS_().getSheetByName('PIN'), have = sh.getDataRange().getValues().map(function (r) { return String(r[0]); }), pin;
  do { pin = ''; for (var k = 0; k < 6; k++) pin += PIN_ABC.charAt(Math.floor(Math.random() * PIN_ABC.length)); } while (have.indexOf(pin) >= 0);
  sh.appendRow([pin, String(o.agent).trim(), String(o.country || '').trim(), String(o.contact || '').trim(), new Date(), o.until ? new Date(o.until) : '', true, String(o.note || '').trim(), 0, '']);
  return pin;
}
function api_pinSet(row, field, value) {
  var col = { on: 7, until: 6, note: 8 }[field]; if (!col) throw new Error('bad field');
  var sh = pinSS_().getSheetByName('PIN');
  if (sh.getRange(row, 1).getValue() === '') throw new Error('PIN не найден');
  sh.getRange(row, col).setValue(field === 'until' ? (value ? new Date(value) : '') : value);
  return true;
}


/* ================= БРОНИ (CRM) ================= */
// Лист «Брони» и «История броней» в той же таблице, что PIN. Заявки с сайта попадают туда сами (скрипт «KW Цены по PIN»).
var BK_HEAD = ['ID', 'Создано', 'Статус', 'Агентство', 'PIN', 'Программа', 'Название', 'Гостей', 'Начало', 'Конец',
               'Сумма USD', 'Депозит USD', 'Депозит получен', 'Остаток получен', 'Ответственный', 'Детали', 'Обновлено'];
var BK_ST = { new: 'Новая', offer: 'Предложение отправлено', wait: 'Ждём депозит', ok: 'Confirmed', tour: 'В туре', done: 'Закрыто', lost: 'Отказ' };
function bkSheets_() {
  var ss = pinSS_(), b = ss.getSheetByName('Брони');
  if (!b) { b = ss.insertSheet('Брони'); b.appendRow(BK_HEAD); b.setFrozenRows(1); b.getRange(1, 1, 1, BK_HEAD.length).setFontWeight('bold'); }
  var h = ss.getSheetByName('История броней');
  if (!h) { h = ss.insertSheet('История броней'); h.appendRow(['Когда', 'ID', 'Кто', 'Что']); h.setFrozenRows(1); h.getRange(1, 1, 1, 4).setFontWeight('bold'); }
  return { ss: ss, b: b, h: h };
}
function bkDay_(x) { return x instanceof Date ? Utilities.formatDate(x, 'Asia/Almaty', 'yyyy-MM-dd') : String(x || ''); }
function bkRow_(r, i) {
  var d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) {}
  return { row: i + 1, id: String(r[0]), created: r[1] instanceof Date ? r[1].toISOString() : '', st: String(r[2] || 'new'), agent: String(r[3]), pin: String(r[4]),
    slug: String(r[5]), title: String(r[6]), n: +r[7] || 0, start: bkDay_(r[8]), end: bkDay_(r[9]), total: +r[10] || 0, dep: +r[11] || 0,
    depPaid: bkDay_(r[12]), balPaid: bkDay_(r[13]), owner: String(r[14]), d: d, upd: r[16] instanceof Date ? r[16].toISOString() : '' };
}
function bkLog_(h, id, what, who) { h.appendRow([new Date(), id, who || who_(), what]); }
// Группы из папок Confirmed / Quotation / Drafted на Диске → в «Брони». Раз в 30 минут или по кнопке.
// Новая папка → новая строка. Папку перенесли из Quotation в Confirmed → статус поднимается сам (вниз — никогда).
var STAGE_TXT = { ok: 'Confirmed', offer: 'Quotation', 'new': 'Drafted' }, RANK = { 'new': 0, offer: 1, wait: 2, ok: 3, tour: 4, done: 5, lost: 5 };
function paxFromName_(n) { var m = String(n).match(/(\d+)\s*\+\s*(\d+)/); if (m) return +m[1] + +m[2]; m = String(n).match(/(\d+)\s*pax/i); return m ? +m[1] : 0; }
function bkFromDrive_(s, force) {
  var c = CacheService.getScriptCache();
  if (!force && c.get('gsync')) return 0;
  c.put('gsync', '1', 1800);
  var G = scanGroups_(force), v = s.b.getDataRange().getValues(), have = {}, n = 0, tz = 'Asia/Almaty', guides = null, today = new Date(); today.setHours(0, 0, 0, 0);
  for (var i = 1; i < v.length; i++) { try { var d0 = JSON.parse(v[i][15] || '{}'); if (d0.src) have[d0.src] = { row: i + 1, st: String(v[i][2]), id: String(v[i][0]), d: d0, raw: String(v[i][15] || '') }; } catch (e) {} }
  G.forEach(function (g) { try {
    var old = have[g.folder];
    if (g.stage === 'ok' && !guides) { guides = {}; try { api_groups().forEach(function (x) { guides[x.folder] = x; }); } catch (e) {} }
    var gd = (guides && guides[g.folder]) || {};
    if (old) {   // уже есть: поднять статус, если папку перенесли дальше
      var ch = false;
      if (RANK[g.stage] > (RANK[old.st] != null ? RANK[old.st] : 0) && ['new', 'offer', 'wait'].indexOf(old.st) >= 0) {
        s.b.getRange(old.row, 3).setValue(g.stage); old.d.stage = g.stage; ch = true;
        bkLog_(s.h, old.id, 'Папку перенесли в «' + g.stageName + '» → ' + STAGE_TXT[g.stage], 'Система');
      }
      var sh0 = old.d.sheet || gd.sheet;   // пустые разделы карточки — из путеводителя группы
      if (sh0) { old.d.sheet = sh0; var what = fromGuide_(old.d, sh0); if (what) { ch = true; n++; bkLog_(s.h, old.id, 'Из путеводителя: ' + what, 'Система'); } }
      if (ch) bkWriteD_(s, old.row, old.raw, old.d);
      return;
    }
    var a = g.start ? new Date(g.start) : gd.start ? new Date(gd.start) : null, b = g.end ? new Date(g.end) : gd.end ? new Date(gd.end) : null;
    var st = g.stage === 'ok' && a && b && a <= today && today <= b ? 'tour' : g.stage;
    var id = 'KW-' + Utilities.formatDate(new Date(g.start || Date.now()), tz, 'yyMMdd') + '-' + Math.floor(100 + Math.random() * 900);
    var d = { src: g.folder, stage: g.stage, sheet: gd.sheet || '', link: gd.link || '', gpin: gd.pin || '', staff: gd.staff || '', lang: gd.lang || '',
      guide: {}, transport: {}, gdv: {}, hotels: [], meals: [], trip: {}, docs: {}, contact: {}, note: 'Из папки «' + g.stageName + '» на Диске' };
    var what0 = d.sheet ? fromGuide_(d, d.sheet) : '';
    s.b.appendRow([id, new Date(), st, g.agent || 'Агент не указан', '', '', g.name, paxFromName_(g.name) || parseInt(String(gd.guests || '').replace(/\D+/g, ' '), 10) || 0,
      a || '', b || '', 0, 0, '', '', '', JSON.stringify(d), new Date()]);
    bkLog_(s.h, id, 'Добавлена из Диска (папка «' + g.stageName + '», ' + g.year + ')' + (what0 ? '; из путеводителя: ' + what0 : ''), 'Система'); n++;
  } catch (e) { console.error('bkFromDrive ' + (g && g.name) + ': ' + e); }
  });
  return n;
}
function api_bookingsSync() { var s = bkSheets_(); var n = bkFromDrive_(s, true); bkSyncMark_(n, ''); return n; }
/* v63 (18.12.2026, владелец): робот каждые 10 минут сам сверяет ВСЕ карточки групп с их папками на Диске
   (гости, рейсы, программа, отели, питание, гид, водитель — из путеводителя группы). Работает в Google владельца, без Claude.
   Когда прошла последняя сверка и чем кончилась — в свойстве bkSync; карточка группы показывает это строкой. */
/* v67 (18.12.2026, владелец: «сохраняю — красное поле, тайм-аут»): робот больше НЕ держит общий замок админки всё время обхода
   (10–20 с) — из-за этого падали «Сохранить» в карточке и в «Финансах». Замок берётся на долю секунды только при записи
   одной карточки (bkWriteD_), и запись идёт, только если карточку за это время никто не сохранил. */
function bkRobot() {
  var c = CacheService.getScriptCache(); if (c.get('bkRobotRun')) return; c.put('bkRobotRun', '1', 300);
  try { var n = bkFromDrive_(bkSheets_(), true); bkSyncMark_(n, ''); }
  catch (e) { bkSyncMark_(0, String(e && e.message || e).slice(0, 200)); console.error('bkRobot: ' + e); }
  finally { c.remove('bkRobotRun'); }
}
function bkWriteD_(s, row, raw, d) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return false;
  try {
    if (String(s.b.getRange(row, 16).getValue() || '') !== String(raw || '')) return false;   // человек успел сохранить — его правка важнее, робот придёт через 10 минут
    s.b.getRange(row, 16).setValue(JSON.stringify(d)); return true;
  } finally { lock.releaseLock(); }
}
function bkSyncMark_(n, err) { PropertiesService.getScriptProperties().setProperty('bkSync', JSON.stringify({ at: new Date().toISOString(), n: n || 0, err: err || '' })); }
function bkSyncInfo_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('bkSync') || 'null'); } catch (e) { return null; } }
function bkEnsureRobot_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('bkRobotTrig')) return;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'bkRobot'; });
  if (!has) ScriptApp.newTrigger('bkRobot').timeBased().everyMinutes(10).create();
  P.setProperty('bkRobotTrig', '1');
}

/* ===== Путеводитель группы → карточка (27.11.2026) =====
   Заполняет ТОЛЬКО пустое: рейсы, гостей, гида, водителя, отели (по колонке «Ночлег»), обеды и ужины (без «?»), программу по дням.
   То, что уже внесено в админке руками, не трогает. */
function gTime_(t) { var m = String(t).match(/\b(\d{1,2}):(\d{2})\b/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; }
/* v74 (19.12.2026): в «Прилёт» бывает несколько рейсов подряд («Jakarta → Bangkok 09:25; Bangkok → Almaty 16:55 … 23:05»).
   Время прилёта — ПОСЛЕДНЕЕ время в строке (посадка у нас), дата — последняя дата; если последний рейс садится после полуночи
   (время посадки меньше времени вылета) — дата +1 день. Раньше бралось первое время — вылет из первого города. */
function gArr_(t) {
  t = String(t || '');
  var ds = t.match(/\d{1,2}\.\d{1,2}\.\d{4}/g) || [], tm = (t.replace(/\d{1,2}\.\d{1,2}\.\d{4}/g, ' ').match(/\b\d{1,2}:\d{2}\b/g) || []).map(function (x) { return ('0' + x).slice(-5); });
  var date = ds.length ? gDate_(ds[ds.length - 1]) : '', time = tm.length ? tm[tm.length - 1] : '';
  if (date && tm.length >= 2 && time < tm[tm.length - 2]) date = Utilities.formatDate(new Date(new Date(date + 'T12:00:00').getTime() + 864e5), 'Asia/Almaty', 'yyyy-MM-dd');
  return { date: date, time: time };
}
function gDate_(t) { var m = String(t).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : ''; }
function gDayType_(title, k, last) {
  var t = String(title).toLowerCase();
  if (k === 0 || k === last || /✈|departure|arrival|airport|home|вылет|прилёт|аэропорт/.test(t)) return 'transfer';
  if (/canyon|lake|kolsa|kaindy|charyn|issyk|mountain|border|turgen|altyn|чарын|кольсай|каинды|граница|горы| — /.test(t)) return 'out';
  return 'city';
}
function fromGuide_(d, url) {
  var id = (String(url).match(/\/d\/([\w-]+)/) || [])[1]; if (!id) return '';
  var sh = SpreadsheetApp.openById(id).getSheetByName('Путеводитель'); if (!sh) return '';
  var v = sh.getRange('A1:L70').getDisplayValues(), B = {}, done = [], hdr = -1;
  v.forEach(function (r, i) { if (r[0] && hdr < 0) B[r[0].trim()] = r[1]; if (r[0] === 'День' && r[1] === 'Дата') hdr = i; });
  var get = function (k) { for (var x in B) if (x.indexOf(k) === 0) return String(B[x] || '').trim(); return ''; };
  var rng = get('Даты').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/), y0 = rng ? +rng[3] : new Date().getFullYear(), m0 = rng ? +rng[2] : 1;
  var iso = function (t) { var m = String(t).match(/(\d{1,2})\.(\d{1,2})/); if (!m) return ''; var y = +m[2] < m0 ? y0 + 1 : y0; return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); };
  var bad = function (t) { t = String(t || '').trim(); return !t || /^\?/.test(t); };
  d.trip = d.trip || {}; d.guide = d.guide || {}; d.transport = d.transport || {}; d.gdv = d.gdv || {};
  /* v63 (18.12.2026, владелец: «роботы всегда должны читать и синхронизировать»): d.auto — что робот сам записал в раздел.
     Раздел пуст → заполняем. Раздел такой же, как робот записал в прошлый раз (руками не трогали), а в путеводителе уже
     другое → обновляем. Раздел меняли руками → не трогаем никогда. */
  d.auto = d.auto || {};
  var canon = function (x) { return JSON.stringify(x, function (k, v) { if (v && typeof v === 'object' && !Array.isArray(v)) { var o = {}; Object.keys(v).sort().forEach(function (q) { o[q] = v[q]; }); return o; } return v; }); };
  var put = function (key, cur, empty, nv, set, label) {
    if (nv == null) return;
    var c = canon(nv);
    if (empty) { set(nv); d.auto[key] = c; done.push(label); return; }
    if (d.auto[key] == null) { if (canon(cur) === c) { d.auto[key] = c; done.push(label + ' (сверено)'); } return; }   // совпадает с путеводителем → дальше ведёт робот; не совпадает → вписано руками, не трогаем
    if (canon(cur) !== d.auto[key]) return;                          // после робота правили руками — не трогаем
    if (c !== d.auto[key]) { set(nv); d.auto[key] = c; done.push(label + ' (обновлено)'); }
  };
  // гости
  var pax = parseInt((get('Группа').match(/(\d+)\s*(гост|чел|pax|guest|adult|tourist|person|people)/i) || [])[1], 10);   // v62: путеводитель пишет и по-английски («4 guests»)
  put('adults', d.trip.adults, !d.trip.adults, pax || null, function (x) { d.trip.adults = x; }, 'гостей ' + pax);
  // рейсы
  [['arr', 'Прилёт'], ['dep', 'Вылет']].forEach(function (p) {
    var t = get(p[1]); d.trip[p[0]] = d.trip[p[0]] || {};
    var at = p[0] === 'arr' ? gArr_(t) : { date: gDate_(t), time: gTime_(t.replace(/\d{1,2}\.\d{1,2}\.\d{4}/, '')) };
    put(p[0], d.trip[p[0]], !d.trip[p[0]].flight, t ? { date: at.date, time: at.time, flight: t.slice(0, 300) } : null,
      function (x) { d.trip[p[0]] = x; }, p[1].toLowerCase());
  });
  // гид, водитель. v64: что вписано или убрано руками в админке (d.teamHand) — робот не трогает; «гид-водитель» — это не имя гида
  var dg = /driver[\s-]*guide|guide[\s-]*driver|гид[\s-]*водит|водител[ья][\s-]*гид/i;
  if (d.auto.guide && dg.test(d.guide.name || '') && canon(d.guide) === d.auto.guide) { d.guide = {}; delete d.auto.guide; }   // убрать то, что робот v63 ошибочно записал
  /* v73 (19.12.2026, владелец): три отдельные позиции — Гид (d.guide), Гид-водитель (d.gdv), Водитель (d.transport). Режимов нет.
     В путеводителе «Гид = Driver-guide» значит: тот, кто записан водителем, и есть гид-водитель → он идёт в d.gdv, а не в водители. */
  if (d.gd) { delete d.gd; if (d.na) delete d.na.guide; }                       // старые карточки с режимом «гид-водитель»
  if (!d.teamHand) {
    var gT = get('Гид'), dT = get('Водитель'), isDG = dg.test(gT), dOk = !bad(dT) && !dg.test(dT);
    if (isDG) {
      if (dOk && d.auto.transport && canon(d.transport) === d.auto.transport) { d.transport = {}; delete d.auto.transport; }   // робот раньше записал его водителем — переносим
      put('gdv', d.gdv, !d.gdv.name, dOk ? { name: dT.slice(0, 200), car: '', phone: bad(get('Телефон гида')) ? '' : get('Телефон гида') } : null, function (x) { d.gdv = x; }, 'гид-водитель');
    } else {
      put('guide', d.guide, !d.guide.name, bad(gT) ? null : { name: gT.slice(0, 200), phone: get('Телефон гида') }, function (x) { d.guide = x; }, 'гид');
      put('transport', d.transport, !d.transport.name, dOk ? { name: dT.slice(0, 200), car: '', phone: '' } : null, function (x) { d.transport = x; }, 'водитель');
    }
  }
  if (hdr < 0) return done.join(', ');
  var days = []; for (var i = hdr + 1; i < v.length; i++) { var r = v[i]; if (!/^\d+$/.test(String(r[0]).trim())) break; days.push(r); }
  var guests = d.trip.adults || pax || '';
  // программа
  put('days', d.days, !(d.days || []).length, days.length ? days.map(function (r, k) { return { date: iso(r[1]), type: gDayType_(r[2], k, days.length - 1), what: String(r[2] || '').trim(), tickets: '' }; }) : null,
    function (x) { d.days = x; }, 'программа ' + days.length + ' дн.');
  // отели: подряд идущие ночи в одном отеле
  var H = [];
  days.forEach(function (r) {
    var h = String(r[7] || '').trim(), dt = iso(r[1]); if (!h || bad(h)) return;
    var last = H[H.length - 1];
    if (last && last.full === h && last.out === dt) { last.nights++; last.out = Utilities.formatDate(new Date(new Date(dt + 'T12:00:00').getTime() + 864e5), 'Asia/Almaty', 'yyyy-MM-dd'); return; }
    var parts = h.split(',').map(function (x) { return x.trim(); }), nx = new Date(new Date(dt + 'T12:00:00').getTime() + 864e5);
    H.push({ full: h, city: parts[1] || '', name: parts[0], in: dt, out: Utilities.formatDate(nx, 'Asia/Almaty', 'yyyy-MM-dd'), nights: 1, rooms: '', meal: 'BB', extra: '', contact: '', ok: false });
  });
  H = H.map(function (h) { delete h.full; return h; });
  put('hotels', d.hotels, !(d.hotels || []).length, H.length ? H : null, function (x) { d.hotels = x; }, 'отели ' + H.length);
  // обеды и ужины (только с названием места, «?» пропускаем)
  var M = [];
  days.forEach(function (r) {
    [[9, 'lunch'], [10, 'dinner']].forEach(function (c) {
      var t = String(r[c[0]] || '').trim(); if (bad(t)) return;
      var p = t.split('·').map(function (x) { return x.trim(); }), city = (p[0].match(/\(([^)]+)\)/) || [])[1] || '';
      M.push({ date: iso(r[1]), kind: c[1], time: gTime_(t), city: city || (String(r[7] || '').split(',')[1] || '').trim(), place: p[0].replace(/\s*\([^)]*\)/, ''),
        n: guests, staff: 2, budget: 0, note: p.slice(2).join(' · ').slice(0, 300), ok: true });
    });
  });
  if (!(d.na || {}).meals)   // v65: «питания нет» — робот обеды и ужины не добавляет
  put('meals', d.meals, !(d.meals || []).length, M.length ? M : null, function (x) { d.meals = x; }, 'питание ' + M.length);
  return done.join(', ');
}

/* ================= ПУТЕВОДИТЕЛЬ: готовность, публикация, PIN и коды (27.11.2026) =================
   Кнопка «Опубликовать» в карточке группы: ставит галочку B23 в таблице «Путеводитель» и запускает
   сборку ТОЛЬКО этой группы в GitHub (trip → Actions → Guide autopilot, only = id таблицы). Через 2–4 минуты
   в таблице появляются ссылка и PIN (B25), код команды (B26), ссылка гида (C26), код партнёра (B22) — админка их показывает.
   Если ключ GitHub не умеет запускать сборку — галочка всё равно стоит, путеводитель выйдет утром (05:47). */
function guideSheetIn_(folderId) {
  var it = DriveApp.getFolderById(folderId).getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf('Путеводитель') >= 0) return f; }
  return null;
}
function guideInfo_(folderUrl) {
  var fid = folderIdFromUrl_(folderUrl); if (!fid) return { none: true, why: 'У группы нет папки на Диске' };
  var f = guideSheetIn_(fid); if (!f) return { none: true, folder: folderUrl };
  var sh = SpreadsheetApp.openById(f.getId()).getSheetByName('Путеводитель'); if (!sh) return { none: true, folder: folderUrl, sheet: f.getUrl(), why: 'В таблице нет листа «Путеводитель»' };
  var v = sh.getRange('A1:P70').getDisplayValues(), B = {}, hdr = -1;
  for (var i = 0; i < 27; i++) if (v[i][0]) B[i + 1] = String(v[i][1] || '').trim();
  for (var j = 0; j < v.length; j++) if (v[j][0] === 'День' && v[j][1] === 'Дата') { hdr = j; break; }
  var days = []; if (hdr >= 0) for (var k = hdr + 1; k < v.length; k++) { if (!/^\d+$/.test(String(v[k][0]).trim())) break; days.push(v[k]); }
  var q = function (t) { return /\?/.test(String(t || '')); }, e = function (t) { return !String(t || '').trim(); };
  // обязательное: без этого путеводитель не соберётся
  var must = [], warn = [];
  if (e(B[5])) must.push('Группа (B5)');
  if (!/\d{1,2}\.\d{1,2}\.\d{4}\s*[–-]\s*\d{1,2}\.\d{1,2}\.\d{4}/.test(B[7] || '')) must.push('Даты (B7) — формат 26.11.2026 – 07.12.2026');
  if (e(B[8])) must.push('Язык путеводителя (B8)');
  if (!days.length) must.push('Дни программы (с 29-й строки)');
  else if (days.some(function (r) { return e(r[1]) || e(r[5]); })) must.push('У каждого дня — дата и план дня (колонки B и F)');
  // желательно: жёлтое и «?»
  [[11, 'Руководитель группы'], [12, 'Прилёт'], [13, 'Вылет'], [14, 'Отель'], [16, 'Гид'], [17, 'Телефон гида'], [19, 'Водитель']].forEach(function (p) {
    if (e(B[p[0]])) warn.push(p[1] + ' — пусто'); else if (q(B[p[0]])) warn.push(p[1] + ' — есть «?»');
  });
  if (/агент/i.test(B[9] || '') && e(B[10])) must.push('Файл логотипа агента (B10)');
  var dq = 0, dn = 0; days.forEach(function (r) { for (var c = 2; c <= 10; c++) if (q(r[c])) dq++; if (e(r[7]) && r !== days[days.length - 1]) dn++; });
  if (dq) warn.push('В днях программы «?»: ' + dq);
  if (dn) warn.push('Дней без ночлега (колонка H): ' + dn);
  var b25 = String(v[24][1] || ''), link = (b25.match(/https:\/\/\S+\/g\/[a-z0-9]{8}\//) || [''])[0], pin = (b25.match(/PIN\s*(\d{6})/) || ['', ''])[1];
  var staff = String(v[25][1] || '').replace(/\D/g, ''), staffLink = (String(v[25][2] || '').match(/https:\/\/\S+/) || [''])[0];
  // 10.12.2026 владелец: PIN и коды НИКОГДА не в ссылке — ссылка одна для всех, PIN/код отдельно
  staffLink = link;
  // 03.12.2026: код партнёра (B22) — только смотреть: отчёт гида, фото, отель; ссылка для партнёра открывает сразу его режим
  var partner = String(v[21][1] || '').replace(/\D/g, ''), partnerLink = link && partner ? link : '';
  var gtext = (b25.split('Текст для группы:')[1] || '').split('PIN отдельным сообщением:')[0].replace(/\?p=\d+(&s=\d+)?/g, '').replace(/\s*PIN:\s*\d{6}/g, '').trim();
  if (!gtext && link) gtext = 'Your travel guide: ' + link;
  var log = String(v[23][1] || ''), pubs = log.match(/Опубликовано[^·\n]*/g) || [];
  return { id: f.getId(), sheet: f.getUrl(), folder: folderUrl, publish: String(v[22][1]).toUpperCase() === 'TRUE',
    title: String(v[0][0] || '').replace(/^Путеводитель\s*[—-]\s*/, ''), dates: B[7] || '', lang: B[8] || '',
    must: must, warn: warn, ready: !must.length, days: days.length,
    link: link, pin: pin, tlink: link, staff: staff, slink: staffLink, partner: partner, plink: partnerLink, gtext: gtext,
    last: pubs.length ? pubs[pubs.length - 1].trim() : '', run: PropertiesService.getScriptProperties().getProperty('grun_' + f.getId()) || '',
    guide: String(B[16] || '').split(/\s+[—–]\s+|\s*\(|\?/)[0].trim(), agentOnly: /^\s*логотип агентства\s*$/i.test(B[9] || ''),
    note: { text: String(v[22][11] || '').trim(), date: String(v[22][14] || '').trim(), by: String(v[22][15] || '').trim() } };
}
function api_guide(id) {
  var x = api_booking(id), d = x.d || {}, g = guideInfo_(d.src);
  if (!g.none && (g.sheet !== d.sheet || g.link !== (d.link || '') || g.pin !== (d.gpin || '') || g.staff !== (d.staff || '') || (g.partner || '') !== (d.partner || ''))) {   // запомнить в карточке
    var s = bkSheets_(), v = s.b.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) if (String(v[i][0]) === id) {
      var dj = {}; try { dj = JSON.parse(v[i][15] || '{}'); } catch (e) {}
      dj.sheet = g.sheet; dj.link = g.link; dj.gpin = g.pin; dj.staff = g.staff; dj.partner = g.partner || '';
      s.b.getRange(i + 1, 16).setValue(JSON.stringify(dj)); break;
    }
  }
  return g;
}
function api_guidePublish(id) {
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var x = api_booking(id), g = guideInfo_((x.d || {}).src);
    if (g.none) throw new Error('У группы ещё нет таблицы «Путеводитель».');
    if (!g.ready) throw new Error('Сначала заполните: ' + g.must.join('; '));
    var sh = SpreadsheetApp.openById(g.id).getSheetByName('Путеводитель'); sh.getRange('B23').setValue(true);
    var r0 = guideRun_(g), started = r0.started, why = r0.why, stamp = r0.stamp;
    var s = bkSheets_();
    bkLog_(s.h, id, started ? 'Путеводитель: «Опубликовать» — сборка запущена ' + stamp : 'Путеводитель: галочка «Опубликовать» поставлена ' + stamp + ' — выйдет утром (' + why + ')');
    return { started: started, why: why, had: !!g.link };
  } finally { lock.releaseLock(); }
}
function guideRun_(g) {   // сборка ТОЛЬКО этой группы в GitHub (Guide autopilot, only = id таблицы)
    var now = new Date(), stamp = Utilities.formatDate(now, 'Asia/Almaty', 'dd.MM HH:mm'), started = false, why = '';
    try {
      var t = token_(); if (!t) throw new Error('нет ключа');
      var r = UrlFetchApp.fetch('https://api.github.com/repos/' + CFG.OWNER + '/trip/actions/workflows/guide-autopilot.yml/dispatches', {
        method: 'post', muteHttpExceptions: true, contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        payload: JSON.stringify({ ref: 'main', inputs: { force: true, only: g.id } }) });
      started = r.getResponseCode() === 204;
      if (!started) why = 'GitHub ' + r.getResponseCode();
    } catch (e) { why = String(e.message || e); }
    if (started) PropertiesService.getScriptProperties().setProperty('grun_' + g.id, String(now.getTime()));
    return { started: started, why: why, stamp: stamp };
}

/* ================= 💬 СООБЩЕНИЕ ГРУППЕ НА ДЕНЬ (09.12.2026, владелец) =================
   Владелец пишет по-русски → перевод на английский и язык группы (Google Переводчик) → лист «Путеводитель»
   L23 как написал, M23 EN, N23 язык группы, O23 «дата показа время», P23 от кого («Имя · гид» / «King Wings Travel · King Wings»). B:H строк 22–23 объединены, I22/I23/J23 — питание: НЕ трогать.
   Затем сборка только этой группы (как кнопка «Обновить»). В путеводителе — вверху «Сегодня», назавтра исчезает само.
   Работает без Claude: админка + автопилот GitHub. Пустой текст = убрать сообщение. */
var NOTE_LANG = { 'bahasa indonesia': 'id', 'indonesia': 'id', 'english': 'en', 'английский': 'en', 'русский': 'ru', 'russian': 'ru', 'bahasa melayu': 'ms', 'malay': 'ms',
  'korean': 'ko', 'корейский': 'ko', 'turkish': 'tr', 'турецкий': 'tr', 'arabic': 'ar', 'арабский': 'ar', 'spanish': 'es', 'испанский': 'es', 'hindi': 'hi', 'хинди': 'hi',
  'chinese': 'zh', 'китайский': 'zh', 'japanese': 'ja', 'thai': 'th', 'vietnamese': 'vi', 'german': 'de', 'french': 'fr' };
function api_guideNote(id, text, when, who) {
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var x = api_booking(id), g = guideInfo_((x.d || {}).src);
    if (g.none) throw new Error('У группы ещё нет таблицы «Путеводитель».');
    if (!g.link) throw new Error('Сначала опубликуйте путеводитель — потом можно писать группе.');
    text = String(text || '').replace(/\r/g, '').trim().slice(0, 700);
    var sh = SpreadsheetApp.openById(g.id).getSheetByName('Путеводитель'), now = new Date();
    var day = new Date(now.getTime() + (when === 'tomorrow' ? 86400000 : 0));
    sh.getRange('L22:P22').setValues([['💬 Сообщение группе (как написали)', 'EN', 'На языке группы', 'Дата показа и время', 'От кого']]).setFontWeight('bold');
    var r = sh.getRange('L23:P23'); r.setNumberFormat('@');
    if (!text) { r.clearContent(); }
    else {
      var lc = NOTE_LANG[String(g.lang || '').trim().toLowerCase()] || 'en', en = text, ln = '';
      try { en = LanguageApp.translate(text, '', 'en') || text; } catch (e) {}
      if (lc !== 'en') { try { ln = LanguageApp.translate(text, '', lc) || ''; } catch (e) { ln = ''; } }
      var by = who === 'guide' && g.guide ? g.guide + ' · гид' : who === 'kw' && !g.agentOnly ? 'King Wings Travel · King Wings' : '';
      r.setValues([[text, en, ln, Utilities.formatDate(day, 'Asia/Almaty', 'dd.MM.yyyy') + ' ' + Utilities.formatDate(now, 'Asia/Almaty', 'HH:mm'), by]]);
    }
    SpreadsheetApp.flush();
    var r0 = guideRun_(g), s = bkSheets_();
    bkLog_(s.h, id, (text ? 'Путеводитель: сообщение группе на ' + Utilities.formatDate(day, 'Asia/Almaty', 'dd.MM') + ' — ' : 'Путеводитель: сообщение группе убрано — ') + (r0.started ? 'сборка запущена ' + r0.stamp : 'выйдет утром (' + r0.why + ')'));
    return { started: r0.started, why: r0.why, cleared: !text };
  } finally { lock.releaseLock(); }
}

/* ================= ✏️ РЕДАКТОР ПУТЕВОДИТЕЛЯ (v78, 22.12.2026, владелец) =================
   Владелец: «путеводитель как таблица — работать трудно; нужен идеальный экран в админке».
   Экран «Путеводитель группы» читает и пишет ТУ ЖЕ таблицу «Путеводитель» в папке группы (листы «Путеводитель» и «Туристы»).
   Таблица остаётся главным хранилищем: робот GitHub (Guide autopilot), бот Ops и сайт читают её как раньше. Claude не нужен.
   Клетки (как в tools/autopilot/autoguide.py): B5 группа, B6 партнёр, B7 даты, B8 язык, B9 логотип, B10 файл логотипа, B11 руководитель,
   B12 прилёт, B13 вылет, B14 отель, B15 бронь, B18 ✓ телефон гида, B20 ✓ телефон водителя, B21 дежурный, J23 ✓ питание.
   B16/B17/B19 (гид, водитель) здесь НЕ правятся — их пишет карточка группы (bkTeamToGuide_). B22–B26 (коды, статус, ссылка) — только робот.
   Дни: строка «День | Дата», ниже строки с номером в A. Колонки: B дата, C название, D время, E место, F план, G важно, H ночлег,
   I сбор обратно, J обед, K ужин, L другое; M–T — то же на языке группы (M название, N место, O план, P важно, Q ночлег, R обед, S ужин, T другое).
   Лист «Туристы»: строка 4 — заголовки, с 5-й — люди: A №, B имя, C–H комнаты (по отелям), I билеты, J сообщение EN, K сообщение на языке группы.
   Сохранение: по каждой клетке приходит «было → стало»; если в таблице уже не «было» (робот или владелец в таблице) — клетка не пишется, возвращается в conf. */
var GE_TOP = { group: 5, agent: 6, dates: 7, lang: 8, logo: 9, logoFile: 10, leader: 11, arrive: 12, depart: 13, hotel: 14, hbook: 15, support: 21 };
var GE_FLAG = { gshow: 'B18', dshow: 'B20', meals: 'J23' };
var GE_TR = { 2: 12, 4: 13, 5: 14, 6: 15, 7: 16, 9: 17, 10: 18, 11: 19 };   // колонка EN → колонка языка группы (номера с 0)
var GE_LANGS = ['English', 'Bahasa Indonesia', 'Bahasa Melayu', 'Русский', 'Turkish', 'Arabic', 'Korean', 'Chinese', 'Spanish', 'Hindi'];
var GE_LOGOS = ['King Wings', 'Логотип агентства', 'Два агентства', 'King Wings + агентство', 'Без логотипа'];
/* Владелец 22.12.2026: «стёр поле — могу забыть поставить прочерк». Стёртое в админке поле получает примечание к клетке
   «Убрано владельцем…»; робот автозаполнения (KW_Guide_Feed.gs, функция put) такие клетки не заполняет. Вписали текст — примечание снимается. */
var GE_LOCK = /убрано владельцем/i;
function geLock_(sh, row, col, on) {
  try { var rg = sh.getRange(row, col), had = GE_LOCK.test(String(rg.getNote() || ''));
    if (on && !had) rg.setNote('Убрано владельцем в админке ' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM.yyyy') + '. Робот это поле не заполняет.');
    else if (!on && had) rg.setNote('');
  } catch (e) {}
}
function geLc_(lang) { return NOTE_LANG[String(lang || '').trim().toLowerCase()] || 'en'; }
function geList_(sh, a1, def) {   // варианты выпадающего списка клетки (как в таблице); нет списка — запасные
  try {
    var dv = sh.getRange(a1).getDataValidation(); if (!dv) return def;
    var t = String(dv.getCriteriaType()), cv = dv.getCriteriaValues();
    if (t === 'VALUE_IN_LIST') { var L = (cv[0] || []).map(String).filter(String); return L.length ? L : def; }
    if (t === 'VALUE_IN_RANGE') { var R = [].concat.apply([], cv[0].getDisplayValues()).filter(String); return R.length ? R : def; }
  } catch (e) {}
  return def;
}
function geOpen_(id) {
  var x = api_booking(id), g = guideInfo_((x.d || {}).src);
  if (g.none) throw new Error(g.why || 'У группы ещё нет таблицы «Путеводитель». Она появляется сама, когда в папке группы есть итинерари.');
  var ss = SpreadsheetApp.openById(g.id), sh = ss.getSheetByName('Путеводитель');
  return { x: x, g: g, ss: ss, sh: sh, tu: ss.getSheetByName('Туристы') };
}
function geHdr_(v) { for (var j = 0; j < v.length; j++) if (String(v[j][0]).trim() === 'День' && String(v[j][1]).trim() === 'Дата') return j; return -1; }
function geRead_(o) {
  var sh = o.sh, g = o.g, last = Math.max(sh.getLastRow(), 30);
  var v = sh.getRange(1, 1, last, 20).getDisplayValues(), hdr = geHdr_(v), top = {}, k, locks = [], N = [];
  try { N = sh.getRange(1, 1, last, 20).getNotes(); } catch (e) { N = []; }
  var lk = function (r, c) { return GE_LOCK.test(String((N[r] || [])[c] || '')) && !String(v[r][c] || '').trim(); };
  for (k in GE_TOP) { top[k] = String(v[GE_TOP[k] - 1][1] || ''); if (lk(GE_TOP[k] - 1, 1)) locks.push('top:' + k); }
  var T = function (s) { return String(s).toUpperCase() === 'TRUE'; };
  var days = [];
  if (hdr >= 0) for (var r = hdr + 1; r < v.length; r++) {
    var n = String(v[r][0]).trim(); if (!/^\d{1,2}$/.test(n)) { if (days.length) break; else continue; }
    days.push({ r: r + 1, n: n, c: v[r].slice(0, 20).map(String) });
    for (var c0 = 1; c0 <= 11; c0++) if (lk(r, c0)) locks.push('day:' + (r + 1) + ':' + c0);
  }
  var hrow = hdr >= 0 ? v[hdr] : [], hasTr = false; for (k in GE_TR) if (String(hrow[GE_TR[k]] || '').trim()) hasTr = true;
  var trName = (String(hrow[12] || '').match(/\(([^)]+)\)\s*$/) || ['', ''])[1];
  var people = [], rooms = [], tuOk = false;
  if (o.tu) {
    var tl = Math.max(o.tu.getLastRow(), 4), t = o.tu.getRange(1, 1, tl, 11).getDisplayValues();
    tuOk = String(t[3][0]).trim() === '№' || /имя/i.test(String(t[3][1]));
    if (tuOk) {
      for (var c = 2; c <= 7; c++) if (String(t[3][c]).trim()) rooms.push({ c: c, t: String(t[3][c]).trim() });
      for (var i = 4; i < t.length; i++) if (String(t[i][1]).trim() || String(t[i][0]).trim()) people.push({ r: i + 1, c: t[i].slice(0, 11).map(String) });
    }
  }
  return { id: o.x.id, sid: g.id, sheet: g.sheet, title: g.title, link: g.link, publish: g.publish, last: g.last, ready: g.ready,
    top: top, flags: { gshow: T(v[17][1]), dshow: T(v[19][1]), meals: T(v[22][9]) },
    team: { guide: String(v[15][1] || ''), gphone: String(v[16][1] || ''), driver: String(v[18][1] || '') },
    opts: { lang: geList_(sh, 'B8', GE_LANGS), logo: geList_(sh, 'B9', GE_LOGOS) },
    days: days, locks: locks, hasTr: hasTr, trName: trName || top.lang, lc: geLc_(top.lang),
    people: people, rooms: rooms, tuOk: tuOk, status: String(v[23][1] || '').slice(-1500) };
}
function api_guideEdit(id) { return geRead_(geOpen_(id)); }
function geCyr_(s) { return /[А-Яа-яЁё]/.test(String(s || '')); }
function geTr_(s, from, to) { s = String(s || ''); if (!s.trim() || from === to) return s; try { return LanguageApp.translate(s, from, to) || s; } catch (e) { return s; } }
function geSet_(sh, row, col, val) {   // всегда текстом: телефон «+7…» иначе превращается в формулу и даёт #ERROR!
  var rg = sh.getRange(row, col); rg.setNumberFormat('@'); rg.setValue(String(val == null ? '' : val));
}
/* p = { top:{ключ:{o,v}}, flags:{ключ:bool}, days:[{r,n,dt,c,o,v}] (dt — дата дня в колонке B: сверка, что строка та же), unlock:[{top} | {r,n,dt,c}], people:[{r,name,c,o,v}], tr:true } → { m: свежие данные, saved, conf:[{k,mine,now}], auto } */
function api_guideEditSave(id, p) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var o = geOpen_(id), sh = o.sh, saved = 0, auto = 0, conf = [], what = [], k, i;
    p = p || {};
    var last = Math.max(sh.getLastRow(), 30), v = sh.getRange(1, 1, last, 20).getDisplayValues(), hdr = geHdr_(v);
    var same = function (a, b) { return String(a == null ? '' : a).replace(/\r/g, '').trim() === String(b == null ? '' : b).replace(/\r/g, '').trim(); };
    var clean = function (s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, 6000); };
    for (k in (p.top || {})) {
      if (!GE_TOP[k]) continue;
      var row = GE_TOP[k], e = p.top[k], val = clean(e.v), now = v[row - 1][1];
      if (same(now, val)) continue;
      if (!same(now, e.o)) { conf.push({ k: 'top:' + k, mine: val, now: String(now) }); continue; }
      if (k === 'lang' || k === 'logo') { var L = geList_(sh, 'B' + row, k === 'lang' ? GE_LANGS : GE_LOGOS); if (val && L.indexOf(val) < 0) throw new Error('Такого варианта нет в списке: ' + val); }
      try { if (k === 'lang' || k === 'logo') sh.getRange(row, 2).setValue(val); else { geSet_(sh, row, 2, val); geLock_(sh, row, 2, !val); } }
      catch (er) { throw new Error('Таблица не приняла значение «' + val.slice(0, 60) + '»: ' + (er.message || er)); }
      saved++; what.push(String(v[row - 1][0]).split('(')[0].trim());
    }
    for (k in (p.flags || {})) {
      if (!GE_FLAG[k]) continue;
      var rg = sh.getRange(GE_FLAG[k]), on = !!p.flags[k];
      if ((String(rg.getDisplayValue()).toUpperCase() === 'TRUE') === on) continue;
      rg.setValue(on); saved++; what.push({ gshow: 'телефон гида', dshow: 'телефон водителя', meals: 'питание' }[k] + (on ? ' — показывать' : ' — скрыть'));
    }
    var lc = geLc_(v[GE_TOP.lang - 1][1]), hrow = hdr >= 0 ? v[hdr] : [], sent = {}, dn = {};
    (p.days || []).forEach(function (d) { sent[d.r + ':' + d.c] = 1; });
    (p.days || []).forEach(function (d) {
      var r = +d.r, c = +d.c; if (hdr < 0 || r <= hdr + 1 || r > v.length || c < 1 || c > 19) return;
      if (String(v[r - 1][0]).trim() !== String(d.n) || (c !== 1 && d.dt != null && !same(v[r - 1][1], d.dt))) { conf.push({ k: 'day:' + d.n + ':' + c, mine: clean(d.v), now: '', moved: 1 }); return; }
      var val = clean(d.v), now = v[r - 1][c];
      if (same(now, val)) return;
      if (!same(now, d.o)) { conf.push({ k: 'day:' + d.n + ':' + c, mine: val, now: String(now) }); return; }
      var tc = GE_TR[c];
      if (tc && val && geCyr_(val) && c !== 7) { val = geTr_(val, 'ru', 'en'); auto++; }   // написал по-русски → в таблицу по-английски (ночлег не трогаем: названия)
      geSet_(sh, r, c + 1, val); geLock_(sh, r, c + 1, !val); saved++; dn[d.n] = 1;
      if (tc && p.tr !== false && lc !== 'en' && String(hrow[tc] || '').trim() && !sent[r + ':' + tc]) {   // перевод на язык группы — сам
        geSet_(sh, r, tc + 1, val ? (c === 7 ? val : geTr_(val, 'en', lc)) : ''); geLock_(sh, r, tc + 1, !val); auto++;
      }
    });
    (p.unlock || []).forEach(function (u) {   // «вернуть роботу»: снять пометку с пустого поля
      if (u.top && GE_TOP[u.top]) { geLock_(sh, GE_TOP[u.top], 2, false); saved++; return; }
      var r = +u.r, c = +u.c; if (hdr < 0 || r <= hdr + 1 || r > v.length || c < 1 || c > 11) return;
      if (String(v[r - 1][0]).trim() !== String(u.n) || (c !== 1 && !same(v[r - 1][1], u.dt))) return;
      geLock_(sh, r, c + 1, false); if (GE_TR[c]) geLock_(sh, r, GE_TR[c] + 1, false); saved++;
    });
    var dl = Object.keys(dn); if (dl.length) what.push('дни: ' + dl.join(', '));
    if (o.tu && (p.people || []).length) {
      var tu = o.tu, tl = Math.max(tu.getLastRow(), 4), t = tu.getRange(1, 1, tl, 11).getDisplayValues(), pn = 0, sentP = {};
      p.people.forEach(function (d) { sentP[d.r + ':' + d.c] = 1; });
      p.people.forEach(function (d) {
        var r = +d.r, c = +d.c; if (r < 5 || r > t.length || c < 1 || c > 10) return;
        var val = clean(d.v), now = t[r - 1][c];
        if (c !== 1 && !same(t[r - 1][1], d.name)) { conf.push({ k: 'p:' + r + ':' + c, mine: val, now: '', moved: 1 }); return; }
        if (same(now, val)) return;
        if (!same(now, d.o)) { conf.push({ k: 'p:' + r + ':' + c, mine: val, now: String(now) }); return; }
        if (c === 9 && val && geCyr_(val)) { val = geTr_(val, 'ru', 'en'); auto++; }
        geSet_(tu, r, c + 1, val); saved++; pn++;
        if (c === 9 && p.tr !== false && lc !== 'en' && String(t[3][10] || '').trim() && !sentP[r + ':10']) { geSet_(tu, r, 11, val ? geTr_(val, 'en', lc) : ''); auto++; }
      });
      if (pn) what.push('туристы: ' + pn);
    }
    SpreadsheetApp.flush();
    var run = null;
    if (p.pub && (saved || p.force)) {
      var g2 = guideInfo_((o.x.d || {}).src);
      if (!g2.ready) run = { started: false, why: 'сначала заполните: ' + g2.must.join('; '), notReady: 1 };
      else { sh.getRange('B23').setValue(true); run = guideRun_(g2); }
    }
    if (saved) { try { var s = bkSheets_(); bkLog_(s.h, id, 'Путеводитель (редактор): ' + what.join('; ') + (run ? (run.started ? ' — сборка запущена ' + run.stamp : ' — выйдет со следующей сборкой') : '')); } catch (e2) {} }
    return { m: geRead_(geOpen_(id)), saved: saved, auto: auto, conf: conf, run: run };
  } finally { lock.releaseLock(); }
}
var GE_WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
/* op: 'add' (после строки row; row = 0 → в конец) | 'del' (строка row с номером n) */
function api_guideDay(id, op, row, n) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var o = geOpen_(id), sh = o.sh, m = geRead_(o), v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 30), 2).getDisplayValues(), hdr = geHdr_(v);
    if (hdr < 0) throw new Error('В таблице нет строки «День | Дата».');
    var D = m.days, lastD = D[D.length - 1];
    if (op === 'add') {
      var after = row ? +row : (lastD ? lastD.r : hdr + 1), cur = D.filter(function (d) { return d.r === after; })[0];
      if (row && (!cur || cur.n !== String(n))) throw new Error('Таблица изменилась. Нажмите «↻ Обновить» и повторите.');
      sh.insertRowAfter(after);
      var nr = after + 1; sh.getRange(nr, 1, 1, 20).clearContent().setNumberFormat('@');
      var date = '';
      if (!row && lastD) {   // новый последний день — дата следующая за последней
        var mm = String(lastD.c[1]).match(/(\d{1,2})\.(\d{1,2})/), yr = (String(m.top.dates).match(/20\d\d/g) || [String(new Date().getFullYear())]).pop();
        if (mm) { var dt = new Date(+yr, +mm[2] - 1, +mm[1] + 1); date = ('0' + dt.getDate()).slice(-2) + '.' + ('0' + (dt.getMonth() + 1)).slice(-2) + ' ' + GE_WD[dt.getDay()]; }
      }
      sh.getRange(nr, 1).setValue(String((cur ? +cur.n : D.length) + 1)); if (date) sh.getRange(nr, 2).setValue(date);
      SpreadsheetApp.flush(); geRenumAll_(sh, hdr);
      try { bkLog_(bkSheets_().h, id, 'Путеводитель (редактор): добавлен день'); } catch (e) {}
    } else if (op === 'del') {
      var d0 = D.filter(function (d) { return d.r === +row; })[0];
      if (!d0 || d0.n !== String(n)) throw new Error('Таблица изменилась. Нажмите «↻ Обновить» и повторите.');
      if (D.length < 2) throw new Error('Последний день удалить нельзя.');
      sh.deleteRow(+row); SpreadsheetApp.flush(); geRenumAll_(sh, hdr);
      try { bkLog_(bkSheets_().h, id, 'Путеводитель (редактор): удалён день ' + n + ' (' + d0.c[1] + ' ' + d0.c[2] + ')'); } catch (e) {}
    } else throw new Error('Неизвестное действие');
    SpreadsheetApp.flush();
    return geRead_(geOpen_(id));
  } finally { lock.releaseLock(); }
}
function geRenumAll_(sh, hdr) {   // после вставки/удаления: дни идут подряд от строки под заголовком, пока в A число
  var last = sh.getLastRow(); if (last < hdr + 2) return;
  var a = sh.getRange(hdr + 2, 1, last - hdr - 1, 1).getDisplayValues(), n = 0;
  for (var i = 0; i < a.length; i++) {
    var s = String(a[i][0]).trim(); if (!/^\d{1,2}$/.test(s)) break;
    n++; if (s !== String(n)) sh.getRange(hdr + 2 + i, 1).setNumberFormat('@').setValue(String(n));
  }
}
/* op: 'add' (имя) | 'del' (строка row, имя name для сверки) */
function api_guidePerson(id, op, row, name) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var o = geOpen_(id), tu = o.tu; if (!tu) throw new Error('В таблице нет листа «Туристы».');
    var tl = Math.max(tu.getLastRow(), 4), t = tu.getRange(1, 1, tl, 2).getDisplayValues();
    if (op === 'add') {
      name = String(name || '').trim().slice(0, 120); if (!name) throw new Error('Впишите имя.');
      var lastP = 4, mx = 0; for (var i = 4; i < t.length; i++) if (String(t[i][1]).trim()) { lastP = i + 1; mx = Math.max(mx, parseInt(t[i][0], 10) || 0); }
      var nr = lastP + 1; if (nr <= tl && String(t[nr - 1][1]).trim()) throw new Error('Не нашёл свободную строку в листе «Туристы».');
      geSet_(tu, nr, 1, String(mx + 1)); geSet_(tu, nr, 2, name.toUpperCase());
      try { bkLog_(bkSheets_().h, id, 'Путеводитель (редактор): добавлен турист ' + name); } catch (e) {}
    } else if (op === 'del') {
      row = +row; if (row < 5 || row > t.length || String(t[row - 1][1]).trim() !== String(name || '').trim()) throw new Error('Таблица изменилась. Нажмите «↻ Обновить» и повторите.');
      tu.deleteRow(row);
      try { bkLog_(bkSheets_().h, id, 'Путеводитель (редактор): убран турист ' + name); } catch (e) {}
    } else throw new Error('Неизвестное действие');
    SpreadsheetApp.flush();
    return geRead_(geOpen_(id));
  } finally { lock.releaseLock(); }
}

/* ================= ЗАЯВКИ ПОСТАВЩИКАМ (27.11.2026) ================= */
// Текст заявки готовит страница (по данным карточки). Здесь — сохранить его файлом Word в папку группы:
// <группа> / Personal / Hotel (отели) · Personal / Restaurant (рестораны) · Personal / Transport & Guides (гид, водитель).
// Файл с тем же именем заменяется (старый — в корзину), чтобы не было двух одинаковых.
function folderIdFromUrl_(u) { var m = String(u || '').match(/folders\/([\w-]+)/) || String(u || '').match(/[?&]id=([\w-]+)/); return m ? m[1] : ''; }
function sub_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function api_saveRequest(id, kind, fname, text) {
  var x = api_booking(id), src = folderIdFromUrl_((x.d || {}).src);
  if (!src) throw new Error('У группы нет папки на Диске — скопируйте текст кнопкой «Скопировать».');
  var dir = sub_(sub_(DriveApp.getFolderById(src), 'Personal'), { hotel: 'Hotel', meal: 'Restaurant', team: 'Transport & Guides' }[kind] || 'Restaurant');
  var name = String(fname || 'Заявка').replace(/[\\/:*?"<>|]+/g, ' ').trim();
  var doc = DocumentApp.create(name), blob;
  try {
    var body = doc.getBody();
    body.setMarginLeft(56).setMarginRight(56);
    body.setText(String(text || ' '));
    body.editAsText().setFontFamily('Arial').setFontSize(11);
    doc.saveAndClose();
    blob = UrlFetchApp.fetch('https://docs.google.com/document/d/' + doc.getId() + '/export?format=docx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(name + '.docx');
  } finally { DriveApp.getFileById(doc.getId()).setTrashed(true); }   // черновик Google Doc не оставляем никогда
  var old = dir.getFilesByName(name + '.docx'); while (old.hasNext()) old.next().setTrashed(true);
  var f = dir.createFile(blob);
  var s = bkSheets_(); bkLog_(s.h, id, 'Заявка сохранена: ' + name + '.docx (Personal / ' + dir.getName() + ')');
  return { url: f.getUrl(), folder: dir.getUrl() };
}

/* ===== Подтверждения отелей из папки группы (27.11.2026, просьба владельца) =====
   <группа>/Personal/Hotel (и подпапки «Directly from hotel», «Modified» …): PDF/фото от отеля с его названием в имени файла
   → отель «подтверждён» сам, в карточке ссылка на файл. Наши заявки («Заявка …») не считаются.
   Если владелец сам снял галочку (okManual = false) — не ставим обратно. Список файлов кэшируется на 10 минут. */
var HOTEL_GENERIC_ = /^(hotel|hotels|residence|residences|resort|spa|plaza|garden|town|lake|lakes|inn|house|guest|the|and|city|grand|apart|apartments|hostel|boutique|отель|гостиница)$/;
function hotelKey_(s) { return String(s || '').toLowerCase().replace(/y/g, 'i').replace(/[^a-zа-яё0-9]+/g, ' '); }
function hotelDocs_(folderUrl) {
  var fid = folderIdFromUrl_(folderUrl); if (!fid) return [];
  var c = CacheService.getScriptCache(), ck = 'hdoc_' + fid, got = c.get(ck); if (got) return JSON.parse(got);
  var out = [];
  try {
    var p = DriveApp.getFolderById(fid).getFoldersByName('Personal');
    if (p.hasNext()) {
      var h = p.next().getFoldersByName('Hotel');
      if (h.hasNext()) (function walk(f, depth) {
        var it = f.getFiles();
        while (it.hasNext()) { var x = it.next(), n = x.getName(); if (!/^заявка/i.test(n)) out.push({ n: n, u: x.getUrl() }); }
        if (depth < 3) { var fs = f.getFolders(); while (fs.hasNext()) walk(fs.next(), depth + 1); }
      })(h.next(), 0);
    }
  } catch (e) {}
  try { c.put(ck, JSON.stringify(out), 600); } catch (e) {}
  return out;
}
function hotelConfirm_(d) {
  if (!d || !d.hotels || !d.hotels.length || !d.src) return;
  var docs = hotelDocs_(d.src); if (!docs.length) return;
  d.hotels.forEach(function (h) {
    var words = hotelKey_(h.name).split(' ').filter(function (w) { return w.length >= 4 && !HOTEL_GENERIC_.test(w); });
    if (!words.length) return;
    var hit = null;
    docs.some(function (f) { var k = ' ' + hotelKey_(f.n) + ' '; if (words.every(function (w) { return k.indexOf(w) >= 0; })) { hit = f; return true; } return false; });
    if (!hit) return;
    h.doc = hit.u; h.docName = hit.n;
    if (!h.ok && h.okManual !== false) { h.ok = true; h.auto = true; }
  });
}
function api_bookings() {
  var s0 = bkSheets_(), added = 0;
  try { added = bkFromDrive_(s0, false); } catch (e) {}
  var s = s0, v = s.b.getDataRange().getValues(), out = [], today = bkDay_(new Date());
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var x = bkRow_(v[i], i);
    if (x.st === 'ok' && x.start && x.start <= today && (!x.end || today <= x.end)) {   // начался тур → «В туре» сам
      s.b.getRange(i + 1, 3).setValue('tour'); bkLog_(s.h, x.id, 'Confirmed → В туре (тур начался)', 'Система'); x.st = 'tour';
    }
    if (!/^(done|lost)$/.test(x.st)) try { hotelConfirm_(x.d); } catch (e) {}
    out.push(x);
  }
  return { list: out, today: today, added: added, sheet: s.ss.getUrl() + '#gid=' + s.b.getSheetId() };
}
function api_booking(id) {
  var s = bkSheets_(), v = s.b.getDataRange().getValues(), x = null;
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === id) { x = bkRow_(v[i], i); break; }
  if (!x) throw new Error('Бронь не найдена');
  var hv = s.h.getDataRange().getValues(), hist = [];
  for (var k = hv.length - 1; k > 0; k--) if (String(hv[k][1]) === id) hist.push({ at: hv[k][0] instanceof Date ? hv[k][0].toISOString() : '', who: String(hv[k][2]), what: String(hv[k][3]) });
  x.hist = hist; try { hotelConfirm_(x.d); } catch (e) {} x.sync = bkSyncInfo_(); return x;
}
// v29 (10.12.2026, владелец): одна карточка группы в Операционке — карточку брони ищем по id папки группы.
function api_bookingByFolder(fid) {
  fid = String(fid || ''); if (!fid) return null;
  var find = function () { var s = bkSheets_(), v = s.b.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) if (v[i][0] && String(v[i][15] || '').indexOf(fid) >= 0) return String(v[i][0]); return ''; };
  var id = find();
  if (!id) { try { bkFromDrive_(bkSheets_(), false); } catch (e) {} id = find(); }
  if (id) { try { bkRefill_(id, fid); } catch (e) {} }
  return id ? api_booking(id) : null;
}
/* v62 (18.12.2026, владелец: «в Операционке у группы пусто в „Гости и рейсы“, а билеты загружены»):
   карточку создали раньше, чем автопилот заполнил путеводитель, и потом её никто не дочитывал (сверка шла только
   со старого экрана «Брони»). Теперь при открытии карточки пустые разделы дочитываются из путеводителя группы.
   Заполненное руками не трогается. Не чаще раза в 2 минуты на группу. */
function bkRefill_(id, fid) {
  var s = bkSheets_(), v = s.b.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]) !== String(id)) continue;
    var raw = String(v[i][15] || ''), d = {}; try { d = JSON.parse(raw || '{}'); } catch (e) { return ''; }
    var c = CacheService.getScriptCache(), key = 'rf_' + id; if (c.get(key)) return ''; c.put(key, '1', 120);   // v63: при каждом открытии, не чаще раза в 2 минуты
    if (!d.sheet && fid) { var sid = opsGuideId_(fid); if (sid) d.sheet = 'https://docs.google.com/spreadsheets/d/' + sid + '/edit'; }
    if (!d.sheet) return '';
    var what = fromGuide_(d, d.sheet);
    if (what && bkWriteD_(s, i + 1, raw, d)) bkLog_(s.h, id, 'Из путеводителя: ' + what, 'Система');
    return what;
  }
  return '';
}
// v29: гид и водитель из админки пишутся в таблицу «Путеводитель» группы (B16 гид, B17 телефон, B19 водитель) — оттуда их берёт Ops-бот.
function bkTeamToGuide_(d) {
  var id = (String(d && d.sheet || '').match(/\/d\/([\w-]+)/) || [])[1]; if (!id) return '';
  var sh = SpreadsheetApp.openById(id).getSheetByName('Путеводитель'); if (!sh) return '';
  // v73: три позиции без режимов. B16/B17 — кто ведёт группу (гид; если гида нет — гид-водитель). B19 — кто за рулём (водитель и/или гид-водитель).
  var g = d.guide || {}, v = d.gdv || {}, t = d.transport || {};
  var fmt = function (x) { return x.name + (x.car ? ' (' + x.car + ')' : '') + (x.phone ? ' — ' + x.phone : ''); };
  sh.getRange('B16').setValue(g.name ? g.name : v.name ? 'Driver-guide — ' + v.name : '');
  sh.getRange('B17').setValue(g.name ? (g.phone || '') : v.name ? (v.phone || '') : '');
  sh.getRange('B19').setValue([t, v].filter(function (x) { return x.name; }).map(fmt).join('; '));
  return 'ok';
}
// o: {id?, st, agent, pin, slug, title, n, start, end, total, dep, depPaid, balPaid, owner, d}; what — текст для истории
function api_bookingSave(o, what) {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var s = bkSheets_(), v = s.b.getDataRange().getValues(), row = -1, old = null;
    if (o.id) for (var i = 1; i < v.length; i++) if (String(v[i][0]) === o.id) { row = i + 1; old = bkRow_(v[i], i); break; }
    if (o.id && row < 0) throw new Error('Бронь не найдена');
    if (!String(o.agent || '').trim()) throw new Error('Впишите агентство');
    var dt = function (x) { return x ? new Date(x + 'T00:00:00') : ''; };
    var id = o.id || ('KW-' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyMMdd') + '-' + Math.floor(100 + Math.random() * 900));
    var st = BK_ST[o.st] ? o.st : 'new';
    var vals = [id, old ? new Date(old.created || Date.now()) : new Date(), st, String(o.agent).trim(), String(o.pin || ''), String(o.slug || ''), String(o.title || ''),
      Math.max(0, +o.n || 0), dt(o.start), dt(o.end), Math.max(0, +o.total || 0), Math.max(0, +o.dep || 0), dt(o.depPaid), dt(o.balPaid), String(o.owner || ''),
      JSON.stringify(o.d || {}), new Date()];
    if (row > 0) s.b.getRange(row, 1, 1, vals.length).setValues([vals]); else s.b.appendRow(vals);
    if (!old) bkLog_(s.h, id, 'Создана вручную');
    else if (old.st !== st) bkLog_(s.h, id, BK_ST[old.st] + ' → ' + BK_ST[st]);
    if (what) bkLog_(s.h, id, what);
    if (/^(Гид|Гид-водитель|Транспорт|Гид и водитель):/.test(String(what || ''))) try { if (bkTeamToGuide_(o.d)) bkLog_(s.h, id, 'Гид и водитель записаны в путеводитель (бот видит)'); } catch (e) {}
    return id;
  } finally { lock.releaseLock(); }
}

/* ================= ЗАЩИТА ================= */
// 1) Все листы таблицы под защитой «с предупреждением»: при ручной правке или удалении Google спросит «Вы уверены?». Админка и сайт пишут без вопросов.
// 2) Каждую ночь копия таблицы в папку «KW Резервные копии» на Диске. Хранятся последние 30 копий.
function api_safety() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('safe') === 'v1') return { ok: true, last: P.getProperty('lastBackup') || '' };
  var ss = pinSS_();
  bkSheets_();
  ss.getSheets().forEach(function (sh) {
    if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return;
    sh.protect().setDescription('Ведёт админка King Wings. Не удаляйте и не переименовывайте этот лист.').setWarningOnly(true);
  });
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'backup_') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backup_').timeBased().everyDays(1).atHour(3).inTimezone('Asia/Almaty').create();
  backup_();
  P.setProperty('safe', 'v1');
  return { ok: true, last: P.getProperty('lastBackup') || '' };
}
function backup_() {
  var it = DriveApp.getFoldersByName('KW Резервные копии'), f = it.hasNext() ? it.next() : DriveApp.createFolder('KW Резервные копии');
  var src = DriveApp.getFileById(PIN_SHEET), tz = 'Asia/Almaty';
  src.makeCopy(src.getName() + ' — копия ' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'), f);
  var files = [], fi = f.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(30).forEach(function (x) { x.setTrashed(true); });
  PropertiesService.getScriptProperties().setProperty('lastBackup', new Date().toISOString());
  PropertiesService.getScriptProperties().setProperty('backupFolder', f.getUrl());
}
function api_backupInfo() { var P = PropertiesService.getScriptProperties(); return { last: P.getProperty('lastBackup') || '', folder: P.getProperty('backupFolder') || '' }; }

/* ================= ВВОДНЫЕ ДАННЫЕ (27.11.2026) ================= */
// Страница собирает документ (заголовки, абзацы, таблицы) по данным карточки, здесь — Word-файл в <группа>/Personal.
// blocks: [{t:'title'|'h'|'p'|'note'|'table', text, rows:[[...]], red:[[r,c],...]}]; «[[...]]» в тексте = красным (не известно).
function api_saveIntro(id, name, blocks) {
  var x = api_booking(id), src = folderIdFromUrl_((x.d || {}).src);
  if (!src) throw new Error('У группы нет папки на Диске.');
  var dir = sub_(DriveApp.getFolderById(src), 'Personal');
  name = String(name || 'Вводные данные').replace(/[\\/:*?"<>|]+/g, ' ').trim();
  var doc = DocumentApp.create(name), blob;
  try {
    var b = doc.getBody(); b.setMarginLeft(50).setMarginRight(50).setMarginTop(50).setMarginBottom(50);
    var first = true;
    var red = function (el) {   // «[[текст]]» → красный жирный, скобки убрать
      var t = el.editAsText(), s = t.getText(), m, re = /\[\[(.*?)\]\]/g, out = [];
      while ((m = re.exec(s))) out.push([m.index, m[1].length]);
      for (var k = out.length - 1; k >= 0; k--) {
        var a = out[k][0], n = out[k][1];
        t.deleteText(a + n + 2, a + n + 3); t.deleteText(a, a + 1);
        if (n) t.setForegroundColor(a, a + n - 1, '#C00000').setBold(a, a + n - 1, true);
      }
    };
    (blocks || []).forEach(function (bl) {
      if (bl.t === 'table') {
        var tb = b.appendTable(bl.rows.map(function (r) { return r.map(function (c) { return String(c == null ? '' : c) || ' '; }); }));
        tb.setBorderColor('#B8C4D6');
        for (var i = 0; i < tb.getNumRows(); i++) for (var j = 0; j < tb.getRow(i).getNumCells(); j++) {
          var cell = tb.getCell(i, j); cell.setPaddingTop(3).setPaddingBottom(3);
          var tx = cell.editAsText(); tx.setFontFamily('Arial').setFontSize(9.5);
          if (i === 0) { cell.setBackgroundColor('#1F3A5F'); tx.setForegroundColor('#FFFFFF').setBold(true); }
          else if (j === 0) tx.setBold(true);
          red(cell);
        }
        return;
      }
      var p = first ? b.getParagraphs()[0].setText(bl.text || ' ') : b.appendParagraph(bl.text || ' '); first = false;
      var t = p.editAsText(); t.setFontFamily('Arial').setFontSize(10.5).setForegroundColor('#1A1F47').setBold(false).setItalic(false);
      if (bl.t === 'title') { t.setFontSize(16).setBold(true); }
      else if (bl.t === 'h') { t.setFontSize(12.5).setBold(true).setForegroundColor('#1F3A5F'); p.setSpacingBefore(10); }
      else if (bl.t === 'note') { t.setItalic(true).setForegroundColor('#555555'); }
      else if (bl.t === 'bold') { t.setBold(true); }
      else if (bl.t === 'warn') { t.setBold(true).setForegroundColor('#C00000'); }
      red(p);
    });
    doc.saveAndClose();
    blob = UrlFetchApp.fetch('https://docs.google.com/document/d/' + doc.getId() + '/export?format=docx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(name + '.docx');
  } finally { DriveApp.getFileById(doc.getId()).setTrashed(true); }
  var old = dir.getFilesByName(name + '.docx'); while (old.hasNext()) old.next().setTrashed(true);
  var f = dir.createFile(blob);
  var s = bkSheets_(); bkLog_(s.h, id, 'Вводные данные сохранены: ' + name + '.docx (Personal)');
  return { url: f.getUrl(), folder: dir.getUrl() };
}

// ===================== АНАЛИТИКА (01.12.2026): конкуренты + цены отелей. Только чтение таблиц. =====================
var COMP_SS_ = '10TOiFdFwo5Rs2Oq4-l_a7ynsWNGOOO_mN943ODaroSE', PRICE_SS_ = '1CrnsyWPX6mAQB4Yvpy_lGfACzlWlrTKKBnjV9-fjPNg';
function api_analytics(fresh) {
  var c = CacheService.getScriptCache();
  if (!fresh) { var h = c.get('ana3'); if (h) return JSON.parse(h); }
  var ss = SpreadsheetApp.openById(COMP_SS_), out = { at: new Date().toISOString(), compUrl: ss.getUrl(), priceUrl: '' };
  var dv = function (n, r) { var sh = ss.getSheetByName(n); return sh ? sh.getRange(r).getDisplayValues() : []; };
  var main = dv('Главное', 'A1:E12');
  out.updated = (main[1] && main[1][0]) || '';
  out.markets = {}; [5, 6, 7].forEach(function (i) { var r = main[i] || []; if (r[0]) out.markets[r[0]] = { tours: +r[1] || 0, kz: +r[2] || 0, perDay: +r[3] || 0, week: +r[4] || 0 }; });
  out.landMarket = (main[9] || [])[1] || ''; out.landMarketNote = (main[9] || [])[2] || ''; out.landKW = (main[10] || [])[1] || ''; out.landKWNote = (main[10] || [])[2] || '';
  var t = dv('Туры', 'A2:W400').filter(function (r) { return r[2]; });
  out.tours = t.map(function (r) { return { date: r[0], mk: r[1], ag: r[2], tour: r[3], cc: r[4], days: r[5], price: r[6], cur: r[7], usd: r[8], day: r[9], fl: r[10], air: r[11], dates: r[12], ch: r[13], url: r[14], note: r[16] }; });
  out.agencies = dv('Агентства', 'A2:I300').filter(function (r) { return r[0]; }).map(function (r) { return { ag: r[0], mk: r[1], site: r[2], ig: r[3], igF: r[4], tt: r[5], fb: r[6], yt: r[7] }; });
  var dm = dv('DMC', 'A2:J300'), stop = false;
  out.dmc = []; dm.forEach(function (r) { if (/^Исключены/i.test(r[0])) stop = true; if (!stop && r[0]) out.dmc.push({ name: r[0], cc: r[1], bahasa: r[2], markets: r[3], offer: r[5], url: r[6], danger: r[7] }); });
  // 10.12.2026: местные B2C-продавцы (Instagram/TikTok/YouTube) + разбор и тактика
  out.b2c = dv('B2C местные', 'A2:Q200').filter(function (r) { return r[0]; }).map(function (r) { return { name: r[0], type: r[1], from: r[2], lang: r[3], site: r[4], ig: r[5], igF: r[6], tt: r[7], yt: r[8], rev: r[9], price: r[10], plus: r[11], minus: r[12], beat: r[13], danger: r[14], checked: r[15], src: r[16] }; });
  out.plan = dv('Разбор B2C', 'A2:C100').filter(function (r) { return r[1] || r[2]; }).map(function (r) { return { blk: r[0], title: r[1], text: r[2] }; });
  out.events = dv('Рынок', 'A2:E500').filter(function (r) { return r[2]; }).map(function (r) { return { date: r[0], mk: r[1], fact: r[2], mean: r[3], src: r[4] }; }).reverse().slice(0, 40);
  try {
    var ps = SpreadsheetApp.openById(PRICE_SS_), pv = ps.getSheetByName('Цены').getRange('A2:T300').getDisplayValues();
    out.priceUrl = ps.getUrl();
    out.prices = pv.filter(function (r) { return r[2] && r[8]; }).map(function (r) { return { checked: r[0], grp: r[1], hotel: r[2], city: r[3], from: r[4], to: r[5], room: r[6], qty: r[7], our: r[8], min: r[16], where: r[17], pct: r[18] }; });
  } catch (e) { out.prices = []; out.priceErr = String(e); }
  try { c.put('ana3', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

/* ================= ОПЕРАЦИОНКА (05.12.2026): Диск = компьютер = админка = бот ================= */
// Папка = статус. Берём только группы, у которых в пути есть «Confirmed» или «Completed» И папка месяца.
// B2B: 1.b2b / <партнёр> / <год> / N. Confirmed|Completed / <Месяц> / <группа>
// B2C: 2. b2c / <год> / <страна> / N. Confirmed|Completed / <Месяц> / <группа>  (порядок внутри пути не важен)
var OPS_ROOTS = [{ name: '1.b2b', kind: 'B2B' }, { name: '2. b2c', kind: 'B2C' }];
var OPS_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function opsStage_(name) { var n = String(name).toLowerCase(); return /complet/.test(n) ? 'done' : /confirm/.test(n) ? 'ok' : /quot|draft/.test(n) ? 'skip' : ''; }
function opsIsMonth_(name) { var n = String(name).trim(); return mon_(n) >= 0 && n.replace(/[^A-Za-zА-Яа-я]/g, '').length <= 9 && !/\d/.test(n); }
function opsRoot_(name) { var it = DriveApp.getFoldersByName(name), best = null; while (it.hasNext()) { var f = it.next(); if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f; } return best; }
// v42 (16.12.2026): список групп лежит в кэше 6 часов (кусками — без лимита 100 КБ), робот opsWarm обновляет его каждые 30 минут.
// Раньше кэш жил 5 минут → почти каждое открытие «Операционки» заново обходило весь Диск (1–3 минуты).
function opsCachePut_(out) {
  var c = CacheService.getScriptCache(), s = JSON.stringify(out), n = Math.ceil(s.length / 30000) || 1, m = {};
  for (var i = 0; i < n; i++) m['ops1_' + i] = s.substr(i * 30000, 30000);
  m['ops1'] = '#' + n;
  c.putAll(m, 21600);
}
function opsCacheGet_() {
  var c = CacheService.getScriptCache(), h = c.get('ops1'); if (!h) return null;
  if (h.charAt(0) !== '#') { try { return JSON.parse(h); } catch (e) { return null; } }
  var n = +h.slice(1), keys = [], i; for (i = 0; i < n; i++) keys.push('ops1_' + i);
  var got = c.getAll(keys), s = ''; for (i = 0; i < n; i++) { if (got[keys[i]] == null) return null; s += got[keys[i]]; }
  try { return JSON.parse(s); } catch (e) { return null; }
}
/** Правит список в кэше на месте (перенос, новая группа) — без нового обхода Диска. Кэша нет — ничего не делает. */
function opsCacheEdit_(fn) {
  try { var a = opsCacheGet_(); if (!a) return; a = fn(a) || a;
    a.sort(function (x, y) { return (x.start || 9e15) - (y.start || 9e15) || x.name.localeCompare(y.name); }); opsCachePut_(a);
  } catch (e) { CacheService.getScriptCache().remove('ops1'); }
}
function scanOps_(fresh) {
  if (!fresh) { var h = opsCacheGet_(); if (h) return h; }
  var out = [];
  OPS_ROOTS.forEach(function (R) {
    var root = opsRoot_(R.name); if (!root) return;
    (function walk(f, path, depth) {
      if (depth > 6) return;
      var it = f.getFolders();
      while (it.hasNext()) {
        var sf = it.next(), nm = sf.getName(), p = path.concat([{ name: nm, id: sf.getId() }]);
        var st = opsStage_(nm);
        if (st === 'skip') continue;                                    // Drafted / Quoted — только на компьютере
        if (depth === 0 && (SKIP.test(nm) || /email|website|whatsapp|figma|оплата/i.test(nm))) continue;
        var parent = path[path.length - 1], stageNode = null, year = 0;
        path.forEach(function (x) { var s = opsStage_(x.name); if (s === 'ok' || s === 'done') stageNode = x; if (/^20\d\d$/.test(x.name.trim())) year = +x.name.trim(); });
        if (parent && opsIsMonth_(parent.name) && stageNode && !SKIP.test(nm)) {   // это группа
          var m0 = mon_(parent.name), dd = datesFromName_(nm, year || new Date().getFullYear(), m0);
          var who = R.kind === 'B2B' ? (path[0] || {}).name : (path.filter(function (x) { return !/^20\d\d$/.test(x.name.trim()) && !opsStage_(x.name) && !opsIsMonth_(x.name); })[0] || {}).name;
          out.push({ id: sf.getId(), name: nm, kind: R.kind, who: who || '', year: year, month: parent.name, m0: m0,
            stage: stageNode.name === nm ? '' : opsStage_(stageNode.name), stageName: stageNode.name, stageId: stageNode.id, monthId: parent.id,
            start: dd ? dd.start.getTime() : 0, end: dd ? dd.end.getTime() : 0, folder: sf.getUrl(), upd: sf.getLastUpdated().getTime() });
          continue;                                                     // внутрь группы не заходим
        }
        walk(sf, p, depth + 1);
      }
    })(root, [], 0);
  });
  out.sort(function (a, b) { return (a.start || 9e15) - (b.start || 9e15) || a.name.localeCompare(b.name); });
  try { opsCachePut_(out); } catch (e) {}
  return out;
}
// Даты группы: из названия папки, иначе из таблицы «Путеводитель» в папке группы (кэш в свойствах)
function opsDates_(g) {
  if (g.start) return g;
  var P = PropertiesService.getScriptProperties(), k = 'opsd_' + g.id, v = P.getProperty(k);
  if (v) { var j = JSON.parse(v); if (Date.now() - j.t < 6 * 3600e3) { g.start = j.s; g.end = j.e; g.pax = j.p; return g; } }
  try {
    var fs = DriveApp.getFolderById(g.id).getFilesByType(MimeType.GOOGLE_SHEETS);
    while (fs.hasNext()) {
      var sh = SpreadsheetApp.openById(fs.next().getId()).getSheetByName('Путеводитель'); if (!sh) continue;
      var r = sh.getRange('A1:B26').getValues(), s = 0, e = 0, p = '';
      r.forEach(function (x) { var a = String(x[0]).toLowerCase();
        // v20.6: строка «Даты» текстом: «05.12.2026 – 12.12.2026 · …»
        if (!s && /^дат/.test(a) && typeof x[1] === 'string') { var mm = x[1].match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[–—-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
          if (mm) { s = new Date(+mm[3], +mm[2] - 1, +mm[1]).getTime(); e = new Date(+mm[6], +mm[5] - 1, +mm[4]).getTime(); } }
        if (x[1] instanceof Date) { if (/нач|start|заезд|прил|from/.test(a)) s = x[1].getTime(); if (/конец|end|выезд|выл|to\b|до\b/.test(a)) e = x[1].getTime(); }
        if (/pax|чел|гост|turis/.test(a) && x[1]) p = String(x[1]); });
      if (s) { g.start = s; g.end = e || s; g.pax = p; P.setProperty(k, JSON.stringify({ t: Date.now(), s: g.start, e: g.end, p: p })); break; }
    }
  } catch (err) {}
  return g;
}
// Экран «Операционка»: Confirmed (работа) и Completed (история) — как на компьютере
function api_ops(fresh) {
  var today = new Date(); today.setHours(0, 0, 0, 0); var T = today.getTime();
  var all = scanOps_(fresh).map(opsDates_);
  all.forEach(function (g) { g.now = g.stage === 'ok' && g.start && g.start <= T + 864e5 - 1 && g.end >= T;
    g.over = g.stage === 'ok' && g.end && g.end < T; });           // тур закончился, а папка ещё в Confirmed → плашка «перенести»
  // v20.4 (владелец 06.12 01:53): дата прошла, а группа в Confirmed → сама уходит в Completed. В Операционке её нет.
  var moved = opsAutoComplete_(all);
  if (moved.length) { all = scanOps_().map(opsDates_); all.forEach(function (g) { g.now = g.stage === 'ok' && g.start && g.start <= T + 864e5 - 1 && g.end >= T; g.over = false; }); }
  try { opsEnsureTrigger_(); } catch (e) {}
  try { opsEnsureWarm_(); } catch (e) {}
  try { bkEnsureRobot_(); } catch (e) {}
  return { at: Date.now(), moved: moved, work: all.filter(function (g) { return g.stage === 'ok'; }), done: all.filter(function (g) { return g.stage === 'done'; }) };
}
/** Группы, у которых последняя дата тура раньше сегодняшнего дня, переносит из Confirmed в Completed (тот же месяц). */
function opsAutoComplete_(all) {
  var today = new Date(); today.setHours(0, 0, 0, 0); var T = today.getTime(), moved = [];
  (all || scanOps_(true).map(opsDates_)).forEach(function (g) {
    if (g.stage !== 'ok' || !g.end || g.end >= T) return;
    try { var r = opsMove_(g); moved.push(g.name + ' → ' + r.to); } catch (e) { console.error('auto complete ' + g.name + ': ' + e); }
  });
  return moved;
}
/** Раз в сутки (≈03:40) — то же самое, даже если админку не открывали. */
function opsAutoDaily() { opsAutoComplete_(); }
/** v42: каждые 30 минут робот сам обходит Диск, переносит закончившиеся туры и кладёт свежий список в кэш — админка открывается сразу. Без Claude. */
/* v76 (19.12.2026, полная проверка): «Калькулятор групп» открывался 20+ секунд — список папок жил в памяти 5 минут.
   Теперь тот же робот раз в 30 минут заранее обходит папки и для калькулятора. Перенос/новый расчёт в админке память сбрасывают сразу. */
function opsWarm() {
  opsAutoComplete_(scanOps_(true).map(opsDates_));
  try { scanCalc_(true); } catch (e) { console.error('opsWarm calc: ' + e); }
}
function opsEnsureWarm_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('opsWarmTrig')) return;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'opsWarm'; });
  if (!has) ScriptApp.newTrigger('opsWarm').timeBased().everyMinutes(30).create();
  P.setProperty('opsWarmTrig', '1');
}
function opsEnsureTrigger_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('opsAutoTrig')) return;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'opsAutoDaily'; });
  if (!has) ScriptApp.newTrigger('opsAutoDaily').timeBased().everyDays(1).atHour(3).nearMinute(40).create();
  P.setProperty('opsAutoTrig', '1');
}
// «Перенести в Completed»: <…>/N. Confirmed/<Месяц>/<группа> → <…>/M. Completed/<Месяц>/<группа>. Ничего не удаляется.
function api_opsComplete(id) {
  var g = scanOps_().filter(function (x) { return x.id === id; })[0];
  if (!g || g.stage !== 'ok') g = scanOps_(true).filter(function (x) { return x.id === id; })[0];
  if (!g || g.stage !== 'ok') throw new Error('Группа не найдена в Confirmed');
  return opsMove_(g);
}
function opsMove_(g) {   // v20.5: перенос без повторного обхода Диска (для авто-переноса многих групп)
  var stF = DriveApp.getFolderById(g.stageId), base = stF.getParents().next(), done = null, nums = [];
  var it = base.getFolders();
  while (it.hasNext()) { var f = it.next(), n = f.getName(); var m = n.match(/^\s*(\d+)\./); if (m) nums.push(+m[1]); if (opsStage_(n) === 'done') done = f; }
  if (!done) done = base.createFolder((nums.length ? Math.max.apply(null, nums) + 1 : 2) + '. Completed');   // как у Sanjar: «2. Completed»
  var mIt = done.getFoldersByName(g.month), mf = mIt.hasNext() ? mIt.next() : done.createFolder(g.month);
  DriveApp.getFolderById(g.id).moveTo(mf);
  var dn = done.getName(), di = done.getId(), mi = mf.getId();
  opsCacheEdit_(function (a) { a.forEach(function (x) { if (x.id === g.id) { x.stage = 'done'; x.stageName = dn; x.stageId = di; x.monthId = mi; } }); });
  return { ok: true, to: done.getName() + ' / ' + g.month };
}
// «＋ Новая группа»: создаёт папку группы в Confirmed / <Месяц> с подпапками по стандарту владельца
function api_opsNewGroup(o) {
  o = o || {}; var name = String(o.name || '').trim(); if (!name) throw new Error('Нет названия группы');
  var root = opsRoot_(o.kind === 'B2C' ? '2. b2c' : '1.b2b'); if (!root) throw new Error('Нет папки ' + (o.kind === 'B2C' ? '2. b2c' : '1.b2b'));
  var one = function (parent, nm, rx) { var it = parent.getFolders(); while (it.hasNext()) { var f = it.next(); if ((rx || new RegExp('^' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')).test(f.getName().trim())) return f; } return parent.createFolder(nm); };
  var yr = String(o.year || new Date().getFullYear()), mon = OPS_MONTHS[+o.m0] || OPS_MONTHS[new Date().getMonth()];
  var who = String(o.who || '').trim(); if (!who) throw new Error('Не выбран ' + (o.kind === 'B2C' ? 'страна' : 'партнёр'));
  var whoF = o.kind === 'B2C' ? one(one(root, yr), who) : one(root, who);
  var base = o.kind === 'B2C' ? whoF : one(whoF, yr);
  var conf = one(base, '1. Confirmed', /confirm/i), mf = one(conf, mon, new RegExp('^' + mon.slice(0, 3), 'i'));
  if (mf.getFoldersByName(name).hasNext()) throw new Error('Такая группа уже есть');
  var g = mf.createFolder(name);
  if (o.kind === 'B2C') { g.createFolder('From Client'); g.createFolder('Personal'); }
  else { g.createFolder('From ' + who.replace(/\s+(bb|aka bb)$/i, function (s) { return /aka/i.test(s) ? ' aka' : ''; })); g.createFolder('Quotation');
    var h = g.createFolder('Personal').createFolder('Hotel'); h.createFolder('Directly from hotel'); h.createFolder('Modified'); }
  try {
    var nm0 = mon_(mf.getName()), ndd = datesFromName_(name, +yr || new Date().getFullYear(), nm0);
    var rec = { id: g.getId(), name: name, kind: o.kind === 'B2C' ? 'B2C' : 'B2B', who: whoF.getName(), year: +yr || 0, month: mf.getName(), m0: nm0,
      stage: 'ok', stageName: conf.getName(), stageId: conf.getId(), monthId: mf.getId(),
      start: ndd ? ndd.start.getTime() : 0, end: ndd ? ndd.end.getTime() : 0, folder: g.getUrl(), upd: Date.now() };
    opsCacheEdit_(function (a) { a.push(rec); });
  } catch (e) { CacheService.getScriptCache().remove('ops1'); }
  return { ok: true, id: g.getId(), url: g.getUrl(), path: [o.kind === 'B2C' ? '2. b2c' : '1.b2b'].concat(o.kind === 'B2C' ? [yr, who] : [who, yr]).concat([conf.getName(), mf.getName(), name]).join(' / ') };
}
// Карточка группы в «Операционке»: руминг, питание, водитель — из бота (тем же расчётом, что в боте), расчёты — из таблицы бота
var BOT_SS_ = '191QH1XH3BdrkKna5FY_Ncma_eBbtmExTbqm5_OV8fe4';
function opsGuideId_(folderId) {
  var fs = DriveApp.getFolderById(folderId).getFilesByType(MimeType.GOOGLE_SHEETS), best = null;
  while (fs.hasNext()) { var f = fs.next(); if (/путеводител|guide/i.test(f.getName()) && (!best || f.getLastUpdated() > best.getLastUpdated())) best = f; }
  if (best) return best.getId();
  fs = DriveApp.getFolderById(folderId).getFilesByType(MimeType.GOOGLE_SHEETS);
  while (fs.hasNext()) { var g = fs.next(); try { if (SpreadsheetApp.openById(g.getId()).getSheetByName('Путеводитель')) return g.getId(); } catch (e) {} }
  return '';
}
function opsQuotes_(folderId) {   // Quotation-PDF в папке группы: «… _ 2755$.pdf» → сумма
  var out = [], it = DriveApp.getFolderById(folderId).getFolders();
  while (it.hasNext()) { var q = it.next(); if (!/^quotation/i.test(q.getName().trim())) continue;
    var fs = q.getFiles(); while (fs.hasNext()) { var f = fs.next(), m = f.getName().match(/([\d\s.,]+)\s*\$/); out.push({ name: f.getName(), usd: m ? +m[1].replace(/[\s,]/g, '') : 0, url: f.getUrl() }); } }
  return out;
}
/** v20.3: запрос к боту. Пробуем по очереди: как есть; адрес домена со своим входом; как есть со своим входом.
 *  Переадресацию на googleusercontent открываем без заголовка. Возвращаем первый ответ-JSON, иначе понятную ошибку. */
function opsBotGet_(u) {
  var tok = ScriptApp.getOAuthToken(), dom = u.replace('https://script.google.com/macros/s/', 'https://script.google.com/a/macros/kingwingstravel-dmc.com/s/');
  var tries = [[u, false], [dom, true], [u, true]], log = [];
  for (var t = 0; t < tries.length; t++) {
    try {
      var o = { muteHttpExceptions: true, followRedirects: false }; if (tries[t][1]) o.headers = { Authorization: 'Bearer ' + tok };
      var r = UrlFetchApp.fetch(tries[t][0], o);
      for (var i = 0; i < 4; i++) {
        var c = r.getResponseCode(); if (c < 300 || c >= 400) break;
        var h = r.getAllHeaders(), loc = h.Location || h.location; if (!loc) break;
        r = UrlFetchApp.fetch(loc, { muteHttpExceptions: true, followRedirects: false });
      }
      var tx = r.getContentText();
      if (tx.charAt(0) === '{') return tx;
      log.push(t + ':' + r.getResponseCode());
    } catch (e) { log.push(t + ':' + String(e).slice(0, 40)); }
  }
  throw new Error('бот ответил не данными (' + log.join(', ') + ')');
}
/* ===== v43: чтение калькулятора группы (лист «Calculator»). xlsx читается прямо из файла (zip + XML), Google-таблица — как таблица. ===== */
function calcCells_(f, sheet, maxRow, maxCol) {
  var o = {}; sheet = sheet || 'Calculator'; maxRow = maxRow || 20; maxCol = maxCol || 'M';
  if (f.mime === MimeType.GOOGLE_SHEETS) {
    var sh = SpreadsheetApp.openById(f.id).getSheetByName(sheet); if (!sh) return null;
    sh.getRange('A1:' + maxCol + maxRow).getValues().forEach(function (r, i) { r.forEach(function (c, j) { if (c !== '' && c != null) o[String.fromCharCode(65 + j) + (i + 1)] = c instanceof Date ? Utilities.formatDate(c, 'Asia/Almaty', 'yyyy-MM-dd') : c; }); });
    return o;
  }
  var by = {};
  Utilities.unzip(DriveApp.getFileById(f.id).getBlob().setContentType('application/zip')).forEach(function (b) { by[b.getName()] = b; });
  var txt = function (n) { return by[n] ? by[n].getDataAsString('UTF-8') : ''; };
  var un = function (t) { return String(t).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&'); };
  var at = function (tag, name) { var m = tag.match(new RegExp('(?:^|\\s)' + name + '="([^"]*)"')); return m ? m[1] : ''; };
  var sheetTag = (txt('xl/workbook.xml').match(/<sheet\b[^>]*>/g) || []).filter(function (t) { return un(at(t, 'name')).toLowerCase() === sheet.toLowerCase(); })[0]; if (!sheetTag) return null;
  var rid = at(sheetTag, 'r:id'), relTag = (txt('xl/_rels/workbook.xml.rels').match(/<Relationship\b[^>]*>/g) || []).filter(function (t) { return at(t, 'Id') === rid; })[0]; if (!relTag) return null;
  var tg = at(relTag, 'Target'), xml = txt(tg.charAt(0) === '/' ? tg.slice(1) : 'xl/' + tg); if (!xml) return null;
  var texts = function (frag) { var out = '', re = /<t\b[^>]*>([\s\S]*?)<\/t>/g, m; while ((m = re.exec(frag))) out += m[1]; return un(out); };
  var ss = (txt('xl/sharedStrings.xml').match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) || []).map(texts);
  var re = /<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g, m;
  while ((m = re.exec(xml))) {
    var a = m[1], ref = at(a, 'r'), mm = ref.match(/^([A-Z]+)(\d+)$/); if (!mm || +mm[2] > maxRow || mm[1].length > 1 || mm[1] > maxCol) continue;
    var t = at(a, 't'), body = m[3] || '', v = (body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1];
    var val = t === 's' ? ss[+v] : t === 'inlineStr' ? texts(body) : t === 'str' || t === 'e' ? un(v || '') : t === 'b' ? v === '1' : (v == null || v === '' ? '' : +v);
    if (val !== '' && val != null) o[ref] = val;
  }
  return o;
}
function opsCalcInfo_(f) {
  if (!f) return null;
  var c = CacheService.getScriptCache(), ck = 'oci1_' + f.id + '_' + f.upd, h = c.get(ck); if (h) return JSON.parse(h);
  var v = calcCells_(f); if (!v) return null;
  var p2 = function (n) { return ('0' + n).slice(-2); };
  var day = function (x) { if (typeof x === 'number' && x > 30000 && x < 80000) { var d = new Date(Math.round((x - 25569) * 864e5)); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); } return (String(x || '').match(/^\d{4}-\d\d-\d\d/) || [''])[0]; };
  var plus = function (iso, n) { if (!iso) return ''; var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  var out = { name: f.name, url: f.url, upd: f.upd, arr: day(v.B4), dep: day(v.B5), pax: +v.K2 || 0, remark: String(v.D3 || ''), comment: String(v.G2 || '').trim(), hotels: [] };
  var cur = out.arr, yr = +(out.arr || '').slice(0, 4) || new Date().getFullYear();
  ['B', 'C', 'D', 'E'].forEach(function (col) {
    var raw = String(v[col + 9] == null ? '' : v[col + 9]).trim(), n = +v[col + 11] || 0, q = [+v[col + 12] || 0, +v[col + 13] || 0, +v[col + 14] || 0, +v[col + 15] || 0], type = String(v[col + 10] || '');
    if (!raw || /^hotel\s*\d*$/i.test(raw) || (!n && !(q[0] + q[1] + q[2] + q[3]))) return;
    var dm = raw.match(/\s*(\d{1,2})\s*[-–—]\s*(\d{1,2})[.\/](\d{1,2})(?:[.\/]\d{2,4})?\s*$/), name = (dm ? raw.slice(0, dm.index) : raw).replace(/[\s,·(-]+$/, '').trim() || raw, hin, hout;
    if (dm && +dm[3] >= 1 && +dm[3] <= 12) { var mo = +dm[3], y2 = yr + (out.arr && mo < +out.arr.slice(5, 7) ? 1 : 0), d1 = +dm[1], d2 = +dm[2];
      if (d2 > d1) { hin = y2 + '-' + p2(mo) + '-' + p2(d1); hout = y2 + '-' + p2(mo) + '-' + p2(d2); } else { hout = y2 + '-' + p2(mo) + '-' + p2(d2); hin = n ? plus(hout, -n) : ''; }
      if (!n && hin && hout) n = Math.round((new Date(hout + 'T00:00:00Z') - new Date(hin + 'T00:00:00Z')) / 864e5);
    } else { hin = cur; hout = cur && n ? plus(cur, n) : ''; }
    if (hout) cur = hout;
    var dbl = /twin/i.test(type) && !/doub|dbl/i.test(type) ? 'TWN' : 'DBL';
    var rooms = [q[0] ? q[0] + ' SGL' : '', q[1] ? q[1] + ' ' + dbl : '', q[2] ? q[2] + ' TRP' : '', q[3] ? q[3] + ' FAM' : ''].filter(String).join(' + ');
    out.hotels.push({ name: name, type: type, nights: n, 'in': hin || '', out: hout || '', rooms: rooms });
  });
  var meals = ['J9', 'J10', 'J11', 'J12', 'J13'].reduce(function (s, k) { return s + (+v[k] || 0); }, 0);
  out.mealsNone = meals === 0 && /(lunch|dinner|meal|food)[^.]*\bnot included|без питани|питани[ея] не включ|питани[ея] нет/i.test(out.comment);
  out.guideNone = /guide[\s-]*driver|гид[\s-]*водител|no guide|without (a )?guide|без гида/i.test(out.remark);
  try { c.put(ck, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}
/* ===== v45 (16.12.2026, владелец): ИНВОЙС из Partner Summary калькулятора. Рисует браузер (canvas), сервер даёт данные, номер, код и кладёт PDF в папку группы. ===== */
function invDay_(x) { var p2 = function (n) { return ('0' + n).slice(-2); };
  if (typeof x === 'number' && x > 30000 && x < 80000) { var d = new Date(Math.round((x - 25569) * 864e5)); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  return (String(x || '').match(/^\d{4}-\d\d-\d\d/) || [''])[0]; }
function invData_(f) {
  var c = CacheService.getScriptCache(), ck = 'inv1_' + f.id + '_' + f.upd, h = c.get(ck); if (h) return JSON.parse(h);
  var v = calcCells_(f, 'Calculator', 70, 'M'), dt = calcCells_(f, '_data', 90, 'J'); if (!v || !dt) return null;
  var cur = /kzt|тенге|₸/i.test(String(v.E5 || '')) ? 'KZT' : 'USD', num = function (x) { return typeof x === 'number' ? x : +String(x || '').replace(/[^\d.\-]/g, '') || 0; };
  var out = { file: { name: f.name, url: f.url, upd: f.upd }, groupId: String(v.B2 || '').trim(), partner: String(v.B3 || '').trim(), issue: invDay_(v.D2), arr: invDay_(v.B4), dep: invDay_(v.B5),
    pax: num(v.K2), remark: String(v.D3 || '').trim(), notes: String(v.D4 || '').trim(), comment: String(v.G2 || '').trim(), cur: cur,
    totalKZT: Math.round(num(v.B64)), totalUSD: Math.round(num(v.C64) * 100) / 100, sections: [] };
  out.total = cur === 'KZT' ? out.totalKZT : out.totalUSD;
  var sec = null, S = function (x) { return x == null ? '' : String(typeof x === 'number' ? Math.round(x * 100) / 100 : x).trim(); };
  for (var r = 2; r <= 90; r++) {
    var t = S(dt['A' + r]), inc = num(dt['I' + r]) === 1; if (!t) continue;
    if (t === 'SEC') { sec = inc ? { title: S(dt['B' + r]), head: {}, items: [], none: '' } : null; if (sec) out.sections.push(sec); continue; }
    if (!sec || !inc) continue;
    var row = {}; ['B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach(function (k) { var x = S(dt[k + r]); if (x) row[k] = x; });
    if (t === 'HDR') sec.head = row; else if (t === 'ITEM' && row.B) sec.items.push(row); else if (t === 'NONE') sec.none = row.B || '';
  }
  try { c.put(ck, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}
/** Данные для инвойса группы: свежие из калькулятора при каждом открытии (кэш — по дате файла). */
function api_invoiceData(gid) {
  var cf = calcFiles_(gid), f = cf.calc[0]; if (!f) return { none: true };
  var d = invData_(f); if (!d) return { none: true, why: 'В калькуляторе нет листов «Calculator» и «_data» (Partner Summary).' };
  return d;
}
function invKey_() { var P = PropertiesService.getScriptProperties(), k = P.getProperty('INV_KEY'); if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); P.setProperty('INV_KEY', k); } return k; }
/** Контрольный код: подпись номера, редакции, даты, суммы секретным ключом админки. Подделать без ключа нельзя; проверить — api_invoiceCode с теми же данными. */
function api_invoiceCode(no, rev, date, total, cur) {
  var msg = [String(no).trim().toUpperCase(), +rev || 1, String(date).trim(), (+total || 0).toFixed(2), String(cur).trim().toUpperCase()].join('|');
  var b = Utilities.computeHmacSha256Signature(msg, invKey_()), hex = b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('').toUpperCase();
  return { code: hex.slice(0, 4) + '-' + hex.slice(4, 8) + '-' + hex.slice(8, 12), seed: hex.slice(12, 28) };
}
/** Следующий номер: KW-26-001, KW-26-002… (счётчик на год, в свойствах скрипта). */
function api_invoiceNo() {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { var yy = Utilities.formatDate(new Date(), 'Asia/Almaty', 'yy'), P = PropertiesService.getScriptProperties(), k = 'invSeq_' + yy, n = (+P.getProperty(k) || 0) + 1; P.setProperty(k, String(n));
    return 'KW-' + yy + '-' + ('00' + n).slice(-3); } finally { lock.releaseLock(); }
}
/** v46: печать ТОО и крупный логотип — с Диска владельца, отдаются только вошедшему в админку (в открытый доступ не выкладываются). */
var INV_SEAL_ID = '1MldUkzMvsCoLmBAZ1FSlx54poApG8lbB', INV_LOGO_ID = '18CULKI-x3vBuemdYA_MUfyXdKIaR3V78';
function api_invoiceAssets() {
  var one = function (id) { try { var b = DriveApp.getFileById(id).getBlob(); return 'data:' + (b.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(b.getBytes()); } catch (e) { console.error('invoice asset ' + id + ': ' + e); return ''; } };
  return { seal: one(INV_SEAL_ID), logo: one(INV_LOGO_ID) };
}
/** PDF инвойса — прямо в папку группы (без подпапок, без «$» в имени: бот считает «…$.pdf» как quotation). */
function api_invoiceSave(gid, name, b64) {
  name = String(name || 'Invoice').replace(/[\\\/:*?"<>|$]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150); if (!/\.pdf$/i.test(name)) name += '.pdf';
  var bytes = Utilities.base64Decode(String(b64 || '')); if (bytes.length < 1000 || bytes.length > 12e6) throw new Error('Файл инвойса не получился — попробуйте ещё раз');
  var g = DriveApp.getFolderById(gid), old = g.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
  var f = g.createFile(Utilities.newBlob(bytes, 'application/pdf', name));
  return { id: f.getId(), url: f.getUrl(), name: f.getName() };
}
function api_opsGroup(id) {
  var g = scanOps_().filter(function (x) { return x.id === id; })[0] || scanOps_(true).filter(function (x) { return x.id === id; })[0];
  if (!g) throw new Error('Группа не найдена в Confirmed / Completed');
  g = opsDates_(g);
  var res = { g: g, sid: opsGuideId_(id), quotes: [], bot: null };
  try { res.quotes = opsQuotes_(id); } catch (e) {}
  // v32 (10.12.2026): итинерари — первый шаг «Готовности» (файл в «From <партнёр>» или «Itinerary EN»)
  try { var cf = calcFiles_(id), it0 = cf.itin[0] || cf.en; res.itf = it0 ? { name: it0.name, url: it0.url, n: cf.itin.length + (cf.en ? 1 : 0) } : { none: true }; } catch (e) { res.itf = null; }
  // v43 (16.12.2026, владелец): калькулятор группы — тоже источник для карточки (отели, комнаты, «питание не включено», «гид-водитель»)
  try { res.calc = cf ? opsCalcInfo_(cf.calc[0]) : null; } catch (e) { res.calc = null; console.error('calc info: ' + e); }
  if (res.sid) {
    try {
      var botSS = SpreadsheetApp.openById(BOT_SS_), st = botSS.getSheetByName('Настройки бота'), url = String(st.getRange('B1').getValue()), k = String(st.getRange('B2').getValue());
      if (url && k) {
        res.botFrame = url + '?a=opsf&k=' + encodeURIComponent(k) + '&gs=' + encodeURIComponent(res.sid);   // не «sid»: Google сам перехватывает этот параметр   // v20.7: с сервера Google отвечает 400 — данные бота забирает браузер (как путеводитель)
      } else res.botErr = 'Бот ещё не передал ключ для админки (обновится сам после версии 4.83).';
    } catch (e) { res.botErr = String(e && e.message || e).slice(0, 150); }
  }
  // расчёты: подтверждённые записи журнала, где группа совпадает с названием quotation или папки
  try {
    var names = [g.name.toLowerCase()].concat(res.quotes.map(function (q) { var p = q.name.split(/\s+_\s+/); return (p[1] || '').toLowerCase().trim(); })).filter(String);
    var j = (botSS || SpreadsheetApp.openById(BOT_SS_)).getSheetByName('Журнал').getDataRange().getDisplayValues(), got = 0, wait = 0, n = 0;   // v77: таблицу бота открываем один раз
    j.slice(1).forEach(function (r) { var grp = String(r[4]).toLowerCase().trim(); if (!grp || names.indexOf(grp) < 0) return; n++;
      var usd = +String(r[7]).replace(/[^\d.]/g, '') || 0; if (/подтвержд/i.test(r[12])) { if (/плат/i.test(r[3])) got += usd; } else if (!/спор|отмен/i.test(r[12])) wait++; });
    res.money = { quote: res.quotes.reduce(function (s, q) { return s + q.usd; }, 0), got: got, wait: wait, rows: n };
  } catch (e) { res.money = null; }
  try { res.read = opsRead_(id, g, res, cf); } catch (e) { res.read = { at: new Date().toISOString(), err: String(e && e.message || e).slice(0, 150) }; }
  return res;
}
/* v74 (19.12.2026, владелец: «админка должна идеально читать Диск»): карточка честно показывает, что она сейчас прочитала из папки группы —
   когда, сколько файлов в папке и что нашла / не нашла. Папка читается при каждом открытии карточки (файлы считаются не чаще раза в 2 минуты). */
function opsCount_(fid) {
  var c = CacheService.getScriptCache(), k = 'fcnt_' + fid, got = c.get(k); if (got) return JSON.parse(got);
  var n = 0, last = 0, lastName = '', cap = false;
  (function walk(f, depth) {
    var it = f.getFiles();
    while (it.hasNext()) { if (n >= 600) { cap = true; return; } var x = it.next(), u = x.getLastUpdated().getTime(); n++; if (u > last) { last = u; lastName = x.getName(); } }
    if (depth < 4) { var fs = f.getFolders(); while (fs.hasNext() && !cap) walk(fs.next(), depth + 1); }
  })(DriveApp.getFolderById(fid), 0);
  var out = { n: n, cap: cap, last: last ? new Date(last).toISOString() : '', lastName: lastName.slice(0, 80) };
  try { c.put(k, JSON.stringify(out), 120); } catch (e) {}
  return out;
}
function opsRead_(id, g, res, cf) {
  var out = { at: new Date().toISOString(), parts: [] }, add = function (k, ok, note) { out.parts.push({ k: k, ok: ok, note: note || '' }); };
  try { var c = opsCount_(id); out.files = c.n; out.cap = c.cap; out.last = c.last; out.lastName = c.lastName; } catch (e) { out.filesErr = String(e && e.message || e).slice(0, 120); }
  add('Путеводитель', !!res.sid, res.sid ? '' : 'таблицы нет в папке');
  add('Итинерари', !!(res.itf && !res.itf.none), res.itf === null ? 'не удалось прочитать' : (res.itf && res.itf.none) ? 'файла нет' : '');
  add('Калькулятор', !!res.calc, res.calc ? '' : (cf && cf.calc && cf.calc.length) ? 'файл есть, но не прочитался' : 'файла нет');
  var hd = []; try { hd = hotelDocs_(g.folder); } catch (e) {}
  add('Файлы отеля', hd.length > 0, hd.length ? String(hd.length) : 'в Personal / Hotel пусто');
  add('Quotation', (res.quotes || []).length > 0, (res.quotes || []).length ? '' : 'PDF нет');
  if (res.sid) add('Бот (руминг, питание)', !!res.botFrame, res.botErr || '');
  return out;
}

// ===== v21 (06.12.2026): «Отправить» у файлов руминга — Email (с вложением) и запоминание адресов/номеров =====
function api_contact(key, val) {
  var P = PropertiesService.getUserProperties(), k = 'ct_' + String(key || '').toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  if (val) { P.setProperty(k, String(val).slice(0, 200)); return val; }
  return P.getProperty(k) || '';
}
function api_sendFile(id, to, subject, body, key) {
  to = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('неверный email');
  var f = DriveApp.getFileById(id);
  MailApp.sendEmail({ to: to, subject: String(subject || f.getName()).slice(0, 200), body: String(body || ''), name: 'King Wings Travel', attachments: [f.getBlob()] });
  if (key) api_contact(key, to);
  return { ok: true };
}

// ===== v20 (05.12.2026): 🍽 Рестораны групп — ссылка на живую таблицу бота (тот же ключ админки из «Настройки бота»!B2) =====
function api_mealsTableUrl() {
  var st = SpreadsheetApp.openById(BOT_SS_).getSheetByName('Настройки бота'), url = String(st.getRange('B1').getValue()), k = String(st.getRange('B2').getValue());
  if (!url || !k) throw new Error('Бот ещё не передал адрес или ключ (лист «Настройки бота»).');
  return url + '?a=mxg&k=' + encodeURIComponent(k);
}

/* ================= 🧮 РАСЧЁТ (v31, 10.12.2026, владелец) =================
 * Quoted / Confirmed без расчёта (Drafted = отказ — не показываем, владелец 10.12 01:54) — как папки на компьютере. Папка = статус.
 * Калькулятор = копия шаблона «PS_B2B_Package_Budget_luggage (шаблон — не трогать)» в Personal группы.
 * Робот (раз в час, без Claude): свежим группам без калькулятора кладёт черновик; итинерари партнёра не на английском —
 * переводит (встроенный переводчик Google) в Google Doc «Itinerary EN» в Personal. Оригинал не трогается.
 */
var CALC_TPL = '14BawsPpRM5GuHbhphg6pHU43rOJuDxHS';
var CALC_RX = /budget|бюджет|калькул/i;
function calcStage_(n) { n = String(n).toLowerCase(); return /complet/.test(n) ? 'done' : /confirm/.test(n) ? 'ok' : /quot(ed|ation)?\s*$|just quoted/.test(n) && !/^quotation$/.test(n.trim()) ? 'quoted' : /draft/.test(n) ? 'draft' : ''; }
function scanCalc_(fresh) {
  var c = CacheService.getScriptCache();
  if (!fresh) { var h = c.get('calc1'); if (h) return JSON.parse(h); }
  var out = [], cy = new Date().getFullYear();
  OPS_ROOTS.forEach(function (R) {
    var root = opsRoot_(R.name); if (!root) return;
    (function walk(f, path, depth) {
      if (depth > 5) return;
      var it = f.getFolders();
      while (it.hasNext()) {
        var sf = it.next(), nm = sf.getName().trim(), st = calcStage_(nm);
        if (depth === 0 && /email|website|whatsapp|figma|оплата|архив|archive/i.test(nm)) continue;
        var year = 0; path.forEach(function (x) { if (/^20\d\d$/.test(x.name)) year = +x.name; });
        if (st === 'done') continue;
        if (st === 'draft') continue;                                   // Drafted = отказ (владелец 10.12) — не смотрим
        if (st) { if (year && year < cy) continue; calcStageGroups_(sf, st, R, path, year, out); continue; }
        if (/^20\d\d$/.test(nm) && +nm < cy) continue;                 // прошлые годы не смотрим
        walk(sf, path.concat([{ name: nm, id: sf.getId() }]), depth + 1);
      }
    })(root, [], 0);
  });
  out.sort(function (a, b) { return b.upd - a.upd; });
  try { c.put('calc1', JSON.stringify(out), 2400); } catch (e) {}   // v76: 40 минут; opsWarm обновляет каждые 30 — экран «Калькулятор» открывается сразу
  return out;
}
function calcStageGroups_(stF, st, R, path, year, out) {
  var who = R.kind === 'B2B' ? (path[0] || {}).name : (path.filter(function (x) { return !/^20\d\d$/.test(x.name) && !opsIsMonth_(x.name); })[0] || {}).name;
  var push = function (g, month, monthId) {
    var nm = g.getName().trim(); if (SKIP.test(nm) || /^budget groups$/i.test(nm)) return;
    var m0 = month ? mon_(month) : -1, dd = datesFromName_(nm, year || new Date().getFullYear(), m0 >= 0 ? m0 : undefined);
    out.push({ id: g.getId(), name: nm, kind: R.kind, who: who || '', year: year, month: month || '', stage: st, stageName: stF.getName(), stageId: stF.getId(),
      start: dd ? dd.start.getTime() : 0, end: dd ? dd.end.getTime() : 0, folder: g.getUrl(), upd: g.getLastUpdated().getTime() });
  };
  var it = stF.getFolders();
  while (it.hasNext()) {
    var f = it.next(), n = f.getName().trim();
    if (opsIsMonth_(n)) { var it2 = f.getFolders(); while (it2.hasNext()) push(it2.next(), n, f.getId()); }
    else push(f, '', '');
  }
}
// файлы группы: калькуляторы, вводные данные, итинерари партнёра, перевод
function calcFiles_(gid) {
  var g = DriveApp.getFolderById(gid), r = { calc: [], intro: [], itin: [], en: null, personal: '', from: '' };
  var add = function (arr, f) { arr.push({ id: f.getId(), name: f.getName(), url: f.getUrl(), mime: f.getMimeType(), upd: f.getLastUpdated().getTime() }); };
  var scan = function (folder, where) {
    var fs = folder.getFiles();
    while (fs.hasNext()) { var f = fs.next(), n = f.getName(), mt = f.getMimeType();
      if (/^~\$/.test(n)) continue;
      if (/^itinerary en/i.test(n) && mt === MimeType.GOOGLE_DOCS) { r.en = { id: f.getId(), name: n, url: f.getUrl(), upd: f.getLastUpdated().getTime(), fmt: f.getDescription() === 'kw-html' }; continue; }
      if (where === 'from') { if (/pdf|word|document|text/.test(mt) || mt === MimeType.GOOGLE_DOCS) add(r.itin, f); continue; }
      if (/spreadsheet|excel/.test(mt) && CALC_RX.test(n)) add(r.calc, f);
      else if (/вводн/i.test(n)) add(r.intro, f);
    }
  };
  scan(g, 'root');
  var it = g.getFolders();
  while (it.hasNext()) { var sf = it.next(), sn = sf.getName().trim();
    if (/^personal$/i.test(sn)) { r.personal = sf.getId(); scan(sf, 'personal'); }
    else if (/^from /i.test(sn)) { r.from = sf.getId(); scan(sf, 'from'); }
  }
  ['calc', 'intro', 'itin'].forEach(function (k) { r[k].sort(function (a, b) { return b.upd - a.upd; }); });
  return r;
}
function api_calc(fresh) {
  try { calcEnsureTrigger_(); } catch (e) {}
  var all = scanCalc_(fresh), ok = all.filter(function (g) { return g.stage === 'ok'; });
  // v38 (12.12.2026, владелец): Confirmed — ВСЕ будущие группы (тур ещё не закончился), и с расчётом, и без.
  // У каждой: есть ли калькулятор и от какого числа (кэш 6 ч) — чтобы видеть, что пора пересчитать.
  var P = PropertiesService.getScriptProperties(), keep = [], now = Date.now(), cy = new Date().getFullYear();
  ok.forEach(function (g) {
    var end = g.end;
    if (!end) { var mi = mon_(g.month); if (mi >= 0) end = new Date(g.year || cy, mi + 1, 0, 23, 59).getTime(); }
    if (end && end < now - 864e5) return;                              // тур прошёл — не показываем
    var k = 'calcf2_' + g.id, v = P.getProperty(k), info = null;
    if (v && !fresh) { var j = JSON.parse(v); if (now - j.t < 6 * 3600e3) info = j; }
    if (!info) { info = { t: now, h: false, u: 0 };
      try { var cf = calcFiles_(g.id).calc; info.h = cf.length > 0; info.u = cf.length ? cf[0].upd : 0; } catch (e) { info.h = true; }
      P.setProperty(k, JSON.stringify(info)); }
    g.has = info.h; g.calcUpd = info.u; keep.push(g);
  });
  keep.sort(function (a, b) { return (a.start || 9e15) - (b.start || 9e15); });
  return { at: now, draft: all.filter(function (g) { return g.stage === 'draft'; }), quoted: all.filter(function (g) { return g.stage === 'quoted'; }), conf: keep };
}
function api_calcGroup(gid) {
  var g = scanCalc_(false).filter(function (x) { return x.id === gid; })[0];
  if (!g) { var f = DriveApp.getFolderById(gid); g = { id: gid, name: f.getName(), folder: f.getUrl(), stage: '', who: '', kind: '' }; }
  var r = calcFiles_(gid); r.g = g; r.tpl = CALC_TPL; return r;
}
// копия калькулятора в Personal группы (или в саму папку, если Personal нет). n — номер версии для «Пересчитать».
function calcMake_(gid, fromId, ver) {
  var g = DriveApp.getFolderById(gid), r = calcFiles_(gid), dest = r.personal ? DriveApp.getFolderById(r.personal) : g;
  var name = 'Черновик бюджет — ' + g.getName() + (ver ? ' v' + ver : '') + '.xlsx';
  var f = DriveApp.getFileById(fromId || CALC_TPL).makeCopy(name, dest);
  PropertiesService.getScriptProperties().deleteProperty('calcf_' + gid); PropertiesService.getScriptProperties().deleteProperty('calcf2_' + gid);
  return { id: f.getId(), name: f.getName(), url: f.getUrl() };
}
function api_calcMake(gid) { var r = calcFiles_(gid); if (r.calc.length) return r.calc[0]; return calcMake_(gid); }
function api_calcRecount(gid, fileId) {
  var r = calcFiles_(gid), n = 2;
  r.calc.forEach(function (c) { var m = c.name.match(/\bv(\d+)\b/i); if (m && +m[1] >= n) n = +m[1] + 1; });
  return calcMake_(gid, fileId || (r.calc[0] || {}).id, n);
}
// папка: Drafted → Quoted (месяц из названия) → Confirmed / месяц
function api_calcMove(gid, to, m0) {
  var g = scanCalc_(true).filter(function (x) { return x.id === gid; })[0]; if (!g) throw new Error('Группа не найдена — нажмите «↻ Обновить»');
  var stF = DriveApp.getFolderById(g.stageId), base = stF.getParents().next(), target = null, nums = [];
  var it = base.getFolders();
  while (it.hasNext()) { var f = it.next(), n = f.getName(); var mm = n.match(/^\s*(\d+)\./); if (mm) nums.push(+mm[1]); if (calcStage_(n) === to) target = f; }
  if (!target) target = base.createFolder((nums.length ? Math.max.apply(null, nums) + 1 : 1) + '. ' + (to === 'ok' ? 'Confirmed' : to === 'draft' ? 'Drafted' : 'Quoted'));
  if (to === 'draft') { DriveApp.getFolderById(gid).moveTo(target); var c0 = CacheService.getScriptCache(); c0.remove('calc1'); c0.remove('ops1'); return { to: target.getName() }; }
  var mi = m0 != null && m0 !== '' ? +m0 : (g.start ? new Date(g.start).getMonth() : mon_(g.month));
  var dest = target;
  if (mi >= 0) { var mn = OPS_MONTHS[mi], mIt = target.getFolders(); dest = null;
    while (mIt.hasNext()) { var x = mIt.next(); if (mon_(x.getName()) === mi && opsIsMonth_(x.getName())) { dest = x; break; } }
    if (!dest) dest = target.createFolder(mn); }
  else if (to === 'ok') throw new Error('NEED_MONTH');
  DriveApp.getFolderById(gid).moveTo(dest);
  var c = CacheService.getScriptCache(); c.remove('calc1'); c.remove('ops1');
  return { to: target.getName() + (dest !== target ? ' / ' + dest.getName() : '') };
}
// «＋ Новый расчёт»: папка в Drafted + From <партнёр> + Personal + калькулятор
function api_calcNew(o) {
  o = o || {}; var name = String(o.name || '').trim(), who = String(o.who || '').trim();
  if (!name) throw new Error('Нет названия группы'); if (!who) throw new Error('Не выбран партнёр');
  var root = opsRoot_(o.kind === 'B2C' ? '2. b2c' : '1.b2b'); if (!root) throw new Error('Нет папки 1.b2b');
  var one = function (p, nm, rx) { var it = p.getFolders(); while (it.hasNext()) { var f = it.next(); if (rx.test(f.getName().trim())) return f; } return p.createFolder(nm); };
  var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var yr = String(o.year || new Date().getFullYear());
  var base = o.kind === 'B2C' ? one(one(root, yr, new RegExp('^' + yr + '$')), who, new RegExp('^' + esc(who) + '$', 'i')) : one(one(root, who, new RegExp('^' + esc(who) + '$', 'i')), yr, new RegExp('^' + yr + '$'));
  var qt = one(base, '3. Quoted', /^\s*\d*\.?\s*(just\s+)?quoted\s*$/i), mn = OPS_MONTHS[o.m0 != null && o.m0 !== '' ? +o.m0 : new Date().getMonth()];
  var dr = one(qt, mn, new RegExp('^' + mn.slice(0, 3), 'i'));
  if (dr.getFoldersByName(name).hasNext()) throw new Error('Такая группа уже есть в Quoted / ' + mn);
  var g = dr.createFolder(name);
  g.createFolder(o.kind === 'B2C' ? 'From Client' : 'From ' + who.replace(/\s+bb$/i, '')); g.createFolder('Personal');
  CacheService.getScriptCache().remove('calc1');
  var c = calcMake_(g.getId());
  return { id: g.getId(), path: base.getName() + ' / ' + qt.getName() + ' / ' + mn + ' / ' + name, calc: c };
}
// текст документа (PDF/DOCX → временный Google Doc через Drive API, без расширенных сервисов)
function docText_(fileId, mime) {
  if (mime === MimeType.GOOGLE_DOCS) return DocumentApp.openById(fileId).getBody().getText();
  var tk = ScriptApp.getOAuthToken();
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '/copy?fields=id', { method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + tk }, payload: JSON.stringify({ mimeType: 'application/vnd.google-apps.document', name: 'tmp-itin-' + Date.now() }), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Не получилось прочитать файл: ' + r.getContentText().slice(0, 200));
  var id = JSON.parse(r.getContentText()).id, t = '';
  try { t = DocumentApp.openById(id).getBody().getText(); } finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
  return t;
}
function isEnglish_(t) {
  var w = String(t).toLowerCase().match(/[a-z]+/g) || []; if (w.length < 20) return true;
  var en = { the: 1, and: 1, to: 1, of: 1, in: 1, at: 1, hotel: 0, day: 1, with: 1, breakfast: 1, lunch: 1, dinner: 1, visit: 1, transfer: 1, arrival: 1, departure: 1 },
      id = { dan: 1, ke: 1, di: 1, hari: 1, makan: 1, siang: 1, malam: 1, menuju: 1, kunjungi: 1, yang: 1, untuk: 1, dengan: 1, pagi: 1, sarapan: 1, tiba: 1, bandara: 1, ziarah: 1, masjid: 1 };
  var a = 0, b = 0; w.forEach(function (x) { if (en[x]) a++; if (id[x]) b++; });
  return a >= b;
}
// перевод итинерари: создаёт/обновляет «Itinerary EN — <группа>» в Personal. Названия мест не переводятся (в «…» и с заглавной — как есть, по возможности).
function calcTranslate_(gid, force) {
  var r = calcFiles_(gid), src = r.itin[0]; if (!src) return { none: true };
  if (r.en && r.en.fmt && !force && r.en.upd >= src.upd) return { en: r.en, same: true };
  var t = docText_(src.id, src.mime);
  if (isEnglish_(t)) return { english: true, src: src, text: t.slice(0, 60000) };
  var dest = r.personal || gid;
  var title = 'Itinerary EN — ' + DriveApp.getFolderById(gid).getName() + ' (перевод ' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM') + ')';
  // v36: переводим документ целиком с таблицами и заголовками (HTML), а не строки по одной
  var html = translateHtml_(docHtml_(src.id, src.mime));
  var head = '<p><i>Automatic translation (Google) of: ' + src.name.replace(/[<&]/g, '') + '</i></p><p><i>Original: <a href="' + src.url + '">' + src.url + '</a></i></p>';
  var id = htmlToDoc_('<html><head><meta charset="utf-8"></head><body>' + head + html + '</body></html>', title, dest);
  if (r.en) try { DriveApp.getFileById(r.en.id).setTrashed(true); } catch (e) {}
  var doc = DocumentApp.openById(id), out = doc.getBody().getText();
  return { en: { id: id, name: title, url: doc.getUrl(), fmt: true }, src: src, text: out.slice(0, 60000), html: html.slice(0, 400000) };
}
function htmlToDoc_(html, name, parent) {
  var tk = ScriptApp.getOAuthToken(), bd = 'kw' + Date.now();
  var meta = JSON.stringify({ name: name, mimeType: 'application/vnd.google-apps.document', parents: [parent], description: 'kw-html' });
  var body = '--' + bd + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + bd + '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n' + html + '\r\n--' + bd + '--';
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'post', contentType: 'multipart/related; boundary=' + bd,
    headers: { Authorization: 'Bearer ' + tk }, payload: Utilities.newBlob(body).getBytes(), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Не получилось сохранить перевод: ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText()).id;
}
// HTML документа → английский кусками (абзацы и таблицы целиком; большие таблицы — по строкам), разметка сохраняется
function translateHtml_(h) {
  h = h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/\s(class|style|id|dir)="[^"]*"/gi, '').replace(/<\/?span>/gi, '').replace(/<p>\s*<\/p>/gi, '');
  var tk = h.match(/<table[\s\S]*?<\/table>|<(p|h[1-6]|ul|ol|div)\b[\s\S]*?<\/\1>/gi) || [h], LIM = 4000, chunks = [], buf = '';
  var push = function (x) { if (buf && (buf + x).length > LIM) { chunks.push(buf); buf = ''; } buf += x; };
  tk.forEach(function (x) {
    if (x.length <= LIM || !/^<table/i.test(x)) { push(x); return; }
    if (buf) { chunks.push(buf); buf = ''; }
    var rows = x.match(/<tr[\s\S]*?<\/tr>/gi) || [], g = '';
    rows.forEach(function (rw) { if (g && (g + rw).length > LIM) { chunks.push('<table>' + g + '</table>'); g = ''; } g += rw; });
    if (g) chunks.push('<table>' + g + '</table>');
  });
  if (buf) chunks.push(buf);
  return chunks.map(function (c) {
    try { return LanguageApp.translate(c, '', 'en', { contentType: 'html' }); }
    catch (e) { Utilities.sleep(800); return LanguageApp.translate(c, '', 'en', { contentType: 'html' }); }
  }).join('');
}
function api_calcItin(gid, force) {
  var r = calcTranslate_(gid, !!force);
  if (r.none) return { none: true };
  if (r.same) { r.text = DocumentApp.openById(r.en.id).getBody().getText().slice(0, 60000); r.src = calcFiles_(gid).itin[0]; }
  return r;
}
// v36 (10.12.2026, владелец: «текст один за другим — бардак»): вводные и итинерари показываем как документ — с таблицами и заголовками
function docHtml_(fileId, mime) {
  var tk = ScriptApp.getOAuthToken(), id = fileId, tmp = null;
  if (mime !== MimeType.GOOGLE_DOCS) {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '/copy?fields=id', { method: 'post', contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + tk }, payload: JSON.stringify({ mimeType: 'application/vnd.google-apps.document', name: 'tmp-view-' + Date.now() }), muteHttpExceptions: true });
    if (r.getResponseCode() >= 300) throw new Error('Не получилось открыть файл: ' + r.getContentText().slice(0, 200));
    id = tmp = JSON.parse(r.getContentText()).id;
  }
  try {
    var e = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text%2Fhtml', { headers: { Authorization: 'Bearer ' + tk }, muteHttpExceptions: true });
    if (e.getResponseCode() >= 300) throw new Error('Не получилось показать файл: ' + e.getContentText().slice(0, 200));
    var h = e.getContentText('UTF-8');
    h = h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+="[^"]*"/gi, '');
    var st = (h.match(/<style[\s\S]*?<\/style>/gi) || []).join(''), b = (h.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [0, h])[1];
    return (st + b).slice(0, 400000);
  } finally { if (tmp) try { DriveApp.getFileById(tmp).setTrashed(true); } catch (x) {} }
}
function api_calcDocHtml(fileId) {
  var f = DriveApp.getFileById(fileId); return docHtml_(fileId, f.getMimeType());
}
// v39 (12.12.2026, владелец: «хочу править вводные прямо здесь»): сохраняем правку назад в тот же файл (Word остаётся Word, id тот же — синхронизация на ПК)
function api_calcIntroSave(fileId, html) {
  html = String(html || '');
  if (html.replace(/<[^>]+>/g, '').trim().length < 10) throw new Error('Документ пустой — не сохраняю');
  var f = DriveApp.getFileById(fileId), mime = f.getMimeType(), tk = ScriptApp.getOAuthToken();
  var DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  var put = function (bytes, type) {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/' + fileId + '?uploadType=media&fields=id', { method: 'patch', contentType: type,
      headers: { Authorization: 'Bearer ' + tk }, payload: bytes, muteHttpExceptions: true });
    if (r.getResponseCode() >= 300) throw new Error('Не получилось сохранить: ' + r.getContentText().slice(0, 200));
  };
  if (mime === MimeType.GOOGLE_DOCS) {
    put(Utilities.newBlob(html, 'text/html').getBytes(), 'text/html; charset=UTF-8');
  } else if (mime === DOCX || /\.docx$/i.test(f.getName())) {
    var tmp = htmlToDoc_(html, 'tmp-save-' + Date.now(), DriveApp.getRootFolder().getId());
    try {
      var e = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + tmp + '/export?mimeType=' + encodeURIComponent(DOCX), { headers: { Authorization: 'Bearer ' + tk }, muteHttpExceptions: true });
      if (e.getResponseCode() >= 300) throw new Error('Не получилось сделать Word: ' + e.getContentText().slice(0, 200));
      put(e.getBlob().getBytes(), DOCX);
    } finally { try { DriveApp.getFileById(tmp).setTrashed(true); } catch (x) {} }
  } else throw new Error('Этот файл (' + f.getName() + ') здесь править нельзя — только Word или Google Doc');
  return { html: docHtml_(fileId, mime), text: docText_(fileId, mime).slice(0, 60000), when: Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM HH:mm') };
}
function api_calcIntroText(fileId) {
  var f = DriveApp.getFileById(fileId); return docText_(fileId, f.getMimeType()).slice(0, 60000);
}
// Робот раз в час: свежие группы (папка менялась за 30 дней) без калькулятора — кладёт черновик; итинерари — переводит
function calcAutoHourly() {
  var all = scanCalc_(true), lim = Date.now() - 30 * 864e5, n = 0;
  all.forEach(function (g) {
    if (g.upd < lim || n > 15) return;
    try { var r = calcFiles_(g.id);
      if (!r.calc.length) { calcMake_(g.id); n++; }
      if (r.itin.length && (!r.en || !r.en.fmt || r.en.upd < r.itin[0].upd)) { calcTranslate_(g.id, false); n++; }
    } catch (e) { console.error('calc auto ' + g.name + ': ' + e); }
  });
  return n;
}
function calcEnsureTrigger_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('calcAutoTrig')) return;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'calcAutoHourly'; });
  if (!has) ScriptApp.newTrigger('calcAutoHourly').timeBased().everyHours(1).create();
  P.setProperty('calcAutoTrig', '1');
}

/* ================= 💰 PARTNER BOT (v34, 10.12.2026, владелец) =================
 * Окно в King Wings Partner Bot (@kingwingstravelLLC_payments_bot): только смотреть.
 * Записи «Отдал / Получил» вносятся и подтверждаются ТОЛЬКО в боте — админка ничего не пишет.
 * Деньги: лист «Журнал» таблицы «Взаиморасчёты King Wings». Quotations: PDF «… _ 2755$.pdf» в папке Quotation групп партнёра.
 */
/* ===== v48 (17.12.2026, владелец): раздел «💵 Финансы» — то же, что личный бот King Wings Finance, с полным редактированием. Только владельцу.
   Данные — таблица бота «Финансы King Wings (личное)» (её id бот пишет в «Настройки бота», строка «Таблица личного бота…»).
   Расчёты — FIN_CORE (копия логики бота, см. конец файла). Запись — в тот же лист «Записи», теми же колонками, что пишет бот. ===== */
var FIN_RATES_ = 'https://raw.githubusercontent.com/kingwingstravel/trip/main/menu/rates.js';
function finOwner_() {
  var me = '', own = '';
  try { me = String(Session.getActiveUser().getEmail() || '').toLowerCase(); own = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!me || !own || me !== own) throw new Error('Раздел «Финансы» открыт только владельцу.');
}
function finBook_() {
  var v = SpreadsheetApp.openById(BOT_SS_).getSheetByName('Настройки бота').getRange('A1:B12').getValues(), fid = '';
  v.forEach(function (r) { if (/^Таблица личного бота/.test(String(r[0]))) fid = String(r[1] || ''); });
  if (!fid) throw new Error('Личный бот «Финансы» ещё не передал адрес своей таблицы. Он делает это сам, обычно за 5 минут после подключения.');
  return SpreadsheetApp.openById(fid);
}
function finLoad_(ss) {
  var rows = function (name, w) { var sh = ss.getSheetByName(name), n = sh.getLastRow(); return n > 1 ? sh.getRange(2, 1, n - 1, w).getValues() : []; };
  var iso = function (x) { return x instanceof Date ? Utilities.formatDate(x, 'Asia/Almaty', 'yyyy-MM-dd') : String(x || '').slice(0, 10); };
  return {
    recs: rows('Записи', 14).map(function (r, i) { var f = []; try { f = JSON.parse(r[11] || '[]'); } catch (e) {} return { row: i + 2, n: +r[0], date: iso(r[1]), kind: String(r[2]), partner: String(r[3]), group: String(r[4]), usd: +r[5] || 0, orig: +r[6] || 0, cur: String(r[7]), rate: +r[8] || 0, how: String(r[9]), note: String(r[10]), files: f, st: String(r[12]) }; }).filter(function (r) { return r.n; }),
    partners: rows('Партнёры', 3).map(function (r, i) { return { row: i + 2, name: String(r[0]), lang: String(r[1] || 'ru') }; }).filter(function (p) { return p.name; }),
    groups: rows('Группы', 12).map(function (r, i) { var tag = String(r[10] || '').trim(); return { row: i + 2, id: String(r[0]), partner: String(r[1]), raw: String(r[2]), tag: tag, name: String(r[2]) + (tag ? ' (' + tag + ')' : ''), d1: iso(r[3]), d2: iso(r[4]), price: +r[5] || 0, hand: r[6] === '' ? '' : +r[6], file: String(r[7]), hist: String(r[9] || ''), off: String(r[11] === undefined || r[11] === null ? '' : r[11]).trim() !== '' }; }).filter(function (g) { return g.id && !g.off; })   // v58: «Не считать» — группа закрыта до начала учёта
  };
}
function finRate_() {   // курс МИГ, продажа — тот же файл, что у меню и бота
  var c = CacheService.getScriptCache(), h = c.get('fin_rate'); if (h) return +h;
  try { var m = /"usds"\s*:\s*([\d.]+)/.exec(UrlFetchApp.fetch(FIN_RATES_, { muteHttpExceptions: true }).getContentText()), v = m ? +m[1] : 0; if (v > 300 && v < 900) { c.put('fin_rate', String(v), 10800); return v; } } catch (e) {}
  return 0;
}
function finView_(ss) {
  var D = finLoad_(ss), ok = function (r) { return r.st === 'ok'; };
  return { at: Date.now(), rate: finRate_(), url: ss.getUrl(),
    partners: D.partners.map(function (p) { return { name: p.name, lang: p.lang, acc: FIN_CORE.account_(D, p.name), pays: D.recs.filter(function (r) { return ok(r) && r.partner === p.name && r.kind === 'in'; }).reverse(), zeros: D.recs.filter(function (r) { return ok(r) && r.partner === p.name && r.kind === 'zero'; }).reverse(), opens: D.recs.filter(function (r) { return ok(r) && r.partner === p.name && r.kind === 'open'; }).reverse() }; }),
    profit: FIN_CORE.profit_(D).sort(function (a, b) { return a.d1 < b.d1 ? 1 : -1; }),
    groups: D.groups.map(function (g) { return { id: g.id, name: g.name, raw: g.raw, tag: g.tag, partner: g.partner, d1: g.d1, d2: g.d2, price: g.price, hand: g.hand, hist: g.hist }; }),
    loose: D.recs.filter(function (r) { return ok(r) && r.kind === 'out' && !r.group; }).reverse() };
}
function api_fin() { finOwner_(); return finView_(finBook_()); }
/** Новая запись: o = {kind in|out|adj|open, amount, cur USD|KZT, usd (если ₸ и вписали руками), partner, group, how, note, date, file:{name,b64,mime,show}}. */
function api_finAdd(o) {
  finOwner_(); o = o || {};
  if (['in', 'out', 'adj', 'open', 'zero'].indexOf(o.kind) < 0) throw new Error('Не понял, что записать.');
  if (o.kind === 'zero') {   // обнулить долг: сумму берём сами — весь остаток на эту минуту
    if (!o.partner) throw new Error('Выберите партнёра.');
    var z = FIN_CORE.account_(finLoad_(finBook_()), String(o.partner)).rest; if (!(z > 0)) throw new Error('У партнёра долга нет — обнулять нечего.');
    o = { kind: 'zero', partner: o.partner, amount: z, cur: 'USD', group: '', note: 'закрыто по договорённости' };
  }
  var amount = +o.amount || 0; if (!amount) throw new Error('Впишите сумму.');
  if ((o.kind === 'in' || o.kind === 'adj' || o.kind === 'open' || o.kind === 'zero') && !o.partner) throw new Error('Выберите партнёра.');
  if (o.kind === 'adj' && !o.group) throw new Error('Для скидки или доплаты выберите группу.');
  var cur = o.cur === 'KZT' ? 'KZT' : 'USD', rate = '', usd = amount;
  if (cur === 'KZT') { if (+o.usd) { usd = Math.abs(+o.usd) * (amount < 0 ? -1 : 1); rate = Math.round(Math.abs(amount / o.usd) * 100) / 100; } else { rate = finRate_(); if (!rate) throw new Error('Курс МИГ не получен — впишите сумму в $ сами.'); usd = amount / rate; } }
  usd = Math.round(usd * 100) / 100;
  var ss = finBook_(), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = ss.getSheetByName('Записи'), n = 0, last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) { n = Math.max(n, +r[0] || 0); });
    n++;
    var files = [];
    if (o.file && o.file.b64) {
      var dir = DriveApp.getFileById(ss.getId()).getParents().next(), it = dir.getFoldersByName('Файлы'), fd = it.hasNext() ? it.next() : dir.createFolder('Файлы');
      var ext = (String(o.file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      var f = fd.createFile(Utilities.newBlob(Utilities.base64Decode(o.file.b64), o.file.mime || 'application/octet-stream', '№' + n + '_' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd') + '.' + ext));
      files.push({ tg: '', show: o.file.show ? 1 : 0, id: f.getId() });
    }
    var date = /^\d{4}-\d\d-\d\d$/.test(String(o.date || '')) ? o.date : Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd');
    sh.appendRow([n, date, o.kind, o.kind === 'out' ? '' : String(o.partner || ''), String(o.group || ''), usd, Math.abs(amount), cur, rate, String(o.how || ''), String(o.note || '').slice(0, 200), JSON.stringify(files), 'ok', Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd HH:mm') + ' · админка']);
    if (o.group && o.partner && o.kind !== 'out') { var G = ss.getSheetByName('Группы'), gl = G.getLastRow(), gv = gl > 1 ? G.getRange(2, 1, gl - 1, 2).getValues() : []; gv.forEach(function (r, i) { if (String(r[0]) === String(o.group) && !r[1]) G.getRange(i + 2, 2).setValue(o.partner); }); }
  } finally { lock.releaseLock(); }
  return finView_(ss);
}
/** Правка записи: what = cancel | restore | group (val = id группы или '') | show (val = номер файла). */
function api_finSet(n, what, val) {
  finOwner_(); var ss = finBook_(), sh = ss.getSheetByName('Записи'), last = sh.getLastRow(), row = 0;
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { if (+r[0] === +n) row = i + 2; });
  if (!row) throw new Error('Запись №' + n + ' не найдена.');
  if (what === 'cancel') sh.getRange(row, 13).setValue('x');
  else if (what === 'restore') sh.getRange(row, 13).setValue('ok');
  else if (what === 'group') sh.getRange(row, 5).setValue(String(val || ''));
  else if (what === 'show') { var c = sh.getRange(row, 12), f = []; try { f = JSON.parse(c.getValue() || '[]'); } catch (e) {} if (f[+val]) { f[+val].show = f[+val].show ? 0 : 1; c.setValue(JSON.stringify(f)); } }
  else throw new Error('Не понял правку.');
  return finView_(ss);
}
/** Группа: o.hand — цена вручную ($; '' — вернуть цену из Partner Summary); o.partner — перенести к партнёру; o.tag — пометка в скобках. */
function api_finGroup(gid, o) {
  finOwner_(); o = o || {}; var ss = finBook_(), G = ss.getSheetByName('Группы'), last = G.getLastRow(), row = 0;
  if (last > 1) G.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]) === String(gid)) row = i + 2; });
  if (!row) throw new Error('Группа не найдена.');
  if (o.hand !== undefined) G.getRange(row, 7).setValue(o.hand === '' || o.hand === null ? '' : +o.hand);
  if (o.partner !== undefined) G.getRange(row, 2).setValue(String(o.partner));
  if (o.tag !== undefined) { if (G.getRange(1, 11).getValue() === '') G.getRange(1, 11).setValue('Пометка').setFontWeight('bold'); G.getRange(row, 11).setValue(String(o.tag).slice(0, 60)); }
  return finView_(ss);
}
function api_finPartner(name, lang) {
  finOwner_(); name = String(name || '').trim().slice(0, 30); if (!name) throw new Error('Впишите имя партнёра.');
  var ss = finBook_(), P = ss.getSheetByName('Партнёры'), last = P.getLastRow(), row = 0;
  if (last > 1) P.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]).toLowerCase() === name.toLowerCase()) row = i + 2; });
  var L = ['uz', 'ru', 'en'].indexOf(lang) >= 0 ? lang : 'ru';
  if (row) { if (lang) P.getRange(row, 2).setValue(L); } else P.appendRow([name, L, '']);
  return finView_(ss);
}
/** «Расчёт» для партнёра: текст + PDF (base64). Файлы «только для меня» и расходы сюда не попадают. */
function api_finRaschet(partner, only) {
  finOwner_(); var ss = finBook_(), D = finLoad_(ss), p = D.partners.filter(function (x) { return x.name === partner; })[0]; if (!p) throw new Error('Партнёр не найден.');
  var acc = FIN_CORE.account_(D, p.name), day = Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd'), files = [];
  D.recs.forEach(function (r) { if (r.st === 'ok' && r.partner === p.name && (r.kind === 'in' || r.kind === 'adj') && (!only || r.group === only)) r.files.forEach(function (f) { if (f.show && f.id) files.push({ n: r.n, url: 'https://drive.google.com/file/d/' + f.id + '/view' }); }); });
  var pdf = HtmlService.createHtmlOutput(FIN_CORE.raschetHtml_(acc, p.lang, only || '', day)).getBlob().getAs('application/pdf');
  return { text: FIN_CORE.raschet_(acc, p.lang, only || '', day), name: (FIN_CORE.W[p.lang] || FIN_CORE.W.ru).title + ' ' + FIN_CORE.dm_(day) + ' — ' + p.name + '.pdf', pdf: Utilities.base64Encode(pdf.getBytes()), files: files };
}
/* v77 (19.12.2026, полная проверка: Partner Bot открывался 13 с): Quotation-файлы законченных групп (Completed) почти не меняются —
   их список помним 6 часов; у идущих групп (Confirmed) читаем каждый раз. «↻ Обновить» читает всё заново. Деньги из журнала бота — как раньше. */
function pbQuotes_(g, c, fresh) {
  if (g.stage !== 'done') return opsQuotes_(g.id);
  var k = 'pq_' + g.id, h = fresh ? null : c.get(k);
  if (h) { try { return JSON.parse(h); } catch (e) {} }
  var q = opsQuotes_(g.id);
  try { c.put(k, JSON.stringify(q), 21600); } catch (e) {}
  return q;
}
function api_pbot(fresh) {
  var c = CacheService.getScriptCache();
  if (!fresh) { var h = c.get('pbot1'); if (h) return JSON.parse(h); }
  var v = SpreadsheetApp.openById(BOT_SS_).getSheetByName('Журнал').getDataRange().getDisplayValues(), H = v[0], ix = {};
  H.forEach(function (x, i) { ix[String(x).trim()] = i; });
  var col = function (r, n) { var i = ix[n]; return i == null ? '' : String(r[i] || '').trim(); };
  var rows = [], parts = {};
  v.slice(1).forEach(function (r) {
    var p = col(r, 'Партнёр'); if (!p || /^тест$/i.test(p)) return;
    var d = col(r, 'Дата').match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/);
    var ym = d ? d[3] + '-' + ('0' + d[2]).slice(-2) : '';
    rows.push({ n: col(r, '№'), date: d ? ('0' + d[1]).slice(-2) + '.' + ('0' + d[2]).slice(-2) + '.' + d[3] : col(r, 'Дата'), ym: ym, p: p,
      type: col(r, 'Тип'), grp: col(r, 'Группа'), usd: +col(r, 'Сумма, $').replace(/[^\d.]/g, '') || 0, how: col(r, 'Способ'), what: col(r, 'Описание'),
      file: col(r, 'Скриншот / файл'), st: col(r, 'Статус'), by: col(r, 'Подтвердил'), when: col(r, 'Когда подтверждено'), note: col(r, 'Комментарий') });
    parts[p] = 1;
  });
  // Quotations партнёра — по группам Confirmed / Completed (месяц = папка месяца)
  var quotes = [], key = function (s) { return String(s).toLowerCase().split(/\s+/)[0]; }, pk = {};
  Object.keys(parts).forEach(function (p) { pk[key(p)] = p; });
  scanOps_(false).forEach(function (g) {
    if (g.kind !== 'B2B' || !pk[key(g.who)]) return;
    var m0 = mon_(g.month); if (m0 < 0) return;
    try { pbQuotes_(g, c, fresh).forEach(function (q) { quotes.push({ p: pk[key(g.who)], ym: (g.year || new Date().getFullYear()) + '-' + ('0' + (m0 + 1)).slice(-2), grp: g.name, gid: g.id, stage: g.stage, name: q.name, usd: q.usd, url: q.url }); }); } catch (e) {}
  });
  var out = { at: Date.now(), partners: Object.keys(parts).sort(), rows: rows, quotes: quotes };
  try { c.put('pbot1', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

/* FIN-CORE:BEGIN — копия логики из бота (bot/modules/patch08/32_finance-bot.js). НЕ ПРАВИТЬ ЗДЕСЬ: править в боте и запустить bot/sync_fin_core.py */
var FIN_CORE = (function () {
  const esc_ = function (s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  const dm_ = function (iso) { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(iso || '')); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(iso || ''); };
  const r2 = function (n) { return Math.round((+n || 0) * 100) / 100; };
  const usd_ = function (n) { n = r2(n); const neg = n < 0, a = Math.abs(n), s = (a % 1 ? a.toFixed(2) : String(a)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (neg ? '−' : '') + s + ' $'; };
  const kzt_ = function (n) { return String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₸'; };
  // ---------- чистая логика (проверяется тестами) ----------
  /** Строка владельца → {kind in|out, amount, cur USD|KZT, partner, how, note}. amount = 0 — суммы нет. */
  function parse_(text, partners) {
    let t = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
    const out = { kind: '', amount: 0, cur: '', partner: '', how: '', note: '' };
    if (/\sкаспи|\skaspi/i.test(t)) out.how = 'Каспи'; else if (/\sнал/i.test(t) || /\scash/i.test(t)) out.how = 'Нал'; else if (/\sперевод|\stransfer/i.test(t)) out.how = 'Перевод';
    (partners || []).forEach(function (p) {
      if (out.partner) return;
      [p.name].concat(p.alias || []).forEach(function (a) {
        a = String(a || '').trim(); if (a.length < 3 || out.partner) return;
        const i = t.toLowerCase().indexOf(' ' + a.toLowerCase().slice(0, Math.max(4, a.length - 1)));
        if (i >= 0) { out.partner = p.name; const j = t.indexOf(' ', i + 1); t = t.slice(0, i) + t.slice(j < 0 ? t.length : j); }
      });
    });
    const re = /(?:^|[\s:$])(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(k|к|тыс\.?)?(?=[\s$₸a-zа-я]|$)/ig;
    let m = null, x;
    while ((x = re.exec(t))) { const date = x[2] && x[2].length === 2 && +x[1] >= 1 && +x[1] <= 31 && +x[2] >= 1 && +x[2] <= 12 && !x[3]; if (!date) { m = x; break; } re.lastIndex = x.index + x[0].length - 1; }
    if (m) {
      out.amount = +(m[1].replace(/[ \u00a0]/g, '') + (m[2] ? '.' + m[2] : '')) * (m[3] ? 1000 : 1);
      const tail = t.slice(m.index + m[0].length, m.index + m[0].length + 12);
      if (/^\s*(\$|usd|дол)/i.test(tail) || /\$\s*$/.test(t.slice(0, m.index + 1))) out.cur = 'USD';
      else if (/^\s*(₸|тг|тенге|kzt)/i.test(tail)) out.cur = 'KZT';
      else out.cur = out.how === 'Каспи' || out.amount >= 20000 ? 'KZT' : 'USD';
      t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length).replace(/^\s*(\$|usd|доллар\S*|дол\.?|₸|тг\.?|тенге|kzt)/i, '');
    }
    if (/заплатил|оплатил|потратил|расход/i.test(t)) out.kind = 'out'; else if (/получил|пришл|принял/i.test(t)) out.kind = 'in'; else out.kind = out.partner ? 'in' : 'out';
    out.note = t.replace(/каспи|kaspi|наличны\S*|\sнал\S*|\scash|перевод\S*|transfer|заплатил\S*|оплатил\S*|потратил\S*|расход\S*|получил\S*|пришл\S*|принял\S*|\sотдал\S*|\sдал\s|\d{1,2}\.\d{2}(?:\.\d{2,4})?/gi, ' ').replace(/[·,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
    return out;
  }
  /** Счёт партнёра: группы (цена, изменения, получено, остаток), общий счёт раскладывается по старым группам. */
  function account_(D, partner) {
    const recs = D.recs.filter(function (r) { return r.st === 'ok' && r.partner === partner; });
    const gs = D.groups.filter(function (g) { return g.partner === partner; }).map(function (g) {
      return { id: g.id, name: g.name, d1: g.d1, d2: g.d2, base: g.hand !== '' && g.hand != null ? +g.hand : +g.price || 0, noPrice: !(+g.price) && (g.hand === '' || g.hand == null), hist: g.hist || '', adj: [], pay: [], adjSum: 0, got: 0, gen: 0 };
    });
    const open = recs.filter(function (r) { return r.kind === 'open'; }).reduce(function (s, r) { return s + r.usd; }, 0);
    if (open) gs.unshift({ id: 'open', name: 'Старый остаток', d1: '0000', d2: '', base: open, hist: '', adj: [], pay: [], adjSum: 0, got: 0, gen: 0, old: true });
    gs.sort(function (a, b) { return a.d1 < b.d1 ? -1 : a.d1 > b.d1 ? 1 : 0; });
    const by = {}; gs.forEach(function (g) { by[g.id] = g; });
    let free = 0, zero = 0; const freeList = [], zeroList = [];
    recs.forEach(function (r) {
      const g = by[r.group];
      if (r.kind === 'adj') { if (g) { g.adj.push(r); g.adjSum += r.usd; } }
      else if (r.kind === 'in') { if (g) { g.pay.push(r); g.got += r.usd; } else { free += r.usd; freeList.push(r); } }
      else if (r.kind === 'zero') { zero += r.usd; zeroList.push(r); }   // долг закрыт по договорённости — это не полученные деньги
    });
    gs.forEach(function (g) { g.agreed = r2(g.base + g.adjSum); });
    let left = free;
    gs.forEach(function (g) { const need = r2(g.agreed - g.got); if (left > 0 && need > 0) { const x = Math.min(left, need); g.gen = r2(x); left = r2(left - x); } });
    let zl = zero;
    gs.forEach(function (g) { g.zr = 0; const need = r2(g.agreed - g.got - g.gen); if (zl > 0 && need > 0) { const x = Math.min(zl, need); g.zr = r2(x); zl = r2(zl - x); } });
    gs.forEach(function (g) { g.rest = r2(g.agreed - g.got - g.gen - g.zr); });
    const agreed = r2(gs.reduce(function (s, g) { return s + g.agreed; }, 0)), got = r2(gs.reduce(function (s, g) { return s + g.got; }, 0) + free);
    const quote = r2(gs.reduce(function (s, g) { return s + g.base; }, 0));
    return { partner: partner, groups: gs, free: r2(free), freeList: freeList, extra: r2(left), quote: quote, agreed: agreed, got: got, zero: r2(zero), zeroList: zeroList, rest: r2(agreed - got - zero) };
  }
  /** Деньги по группе для владельца: договорились, расходы, остаётся ему. */
  function profit_(D) {
    return D.groups.map(function (g) {
      const acc = account_(D, g.partner).groups.filter(function (x) { return x.id === g.id; })[0] || { agreed: 0, got: 0, gen: 0 };
      const outs = D.recs.filter(function (r) { return r.st === 'ok' && r.kind === 'out' && r.group === g.id; });
      const spent = r2(outs.reduce(function (s, r) { return s + r.usd; }, 0));
      return { id: g.id, name: g.name, partner: g.partner, d1: g.d1, agreed: acc.agreed, got: r2(acc.got + acc.gen), spent: spent, profit: r2(acc.agreed - spent), outs: outs };
    });
  }
  const W = {
    uz: { title: 'Hisob-kitob', grp: 'Группа', quote: 'Quotation', disc: 'skidka', plus: 'doplata', total: 'jami', got: 'olindi', rest: 'qoldi', gen: 'umumiy hisobdan', allQ: 'Umumiy Quotation', allGot: 'Jami olindi', allRest: 'Jami qoldi', adv: 'Avans (ortiqcha)', pays: "To'lovlar", cash: 'naqd', kaspi: 'Kaspi', tr: "o'tkazma", old: 'Eski qoldiq', zero: "kelishuv bo'yicha yopildi", allZero: "Kelishuv bo'yicha yopildi" },
    ru: { title: 'Расчёт', grp: 'Группа', quote: 'Quotation', disc: 'скидка', plus: 'доплата', total: 'итого', got: 'получено', rest: 'осталось', gen: 'из общего счёта', allQ: 'Общий Quotation', allGot: 'Всего получено', allRest: 'Всего осталось', adv: 'Аванс (сверх)', pays: 'Оплаты', cash: 'нал', kaspi: 'Каспи', tr: 'перевод', old: 'Старый остаток', zero: 'закрыто по договорённости', allZero: 'Закрыто по договорённости' },
    en: { title: 'Statement of Account', grp: 'Group', quote: 'Quotation', disc: 'discount', plus: 'extra', total: 'total', got: 'received', rest: 'balance', gen: 'from general payment', allQ: 'Total Quotation', allGot: 'Total received', allRest: 'Balance due', adv: 'Advance (overpaid)', pays: 'Payments', cash: 'cash', kaspi: 'Kaspi', tr: 'transfer', old: 'Previous balance', zero: 'settled by agreement', allZero: 'Settled by agreement' }
  };
  /** «Расчёт» для партнёра: только цена, изменения цены, что он отдал, остаток. only — id одной группы или ''. */
  function raschet_(acc, lang, only, day) {
    const w = W[lang] || W.ru, L = [w.title + ' — ' + dm_(day)], gs = acc.groups.filter(function (g) { return !only || g.id === only; });
    gs.forEach(function (g) {
      const p = [w.quote + ' ' + usd_(g.base)];
      g.adj.forEach(function (a) { p.push((a.usd < 0 ? w.disc : w.plus) + ' ' + usd_(Math.abs(a.usd))); });
      if (g.adj.length) p.push(w.total + ' ' + usd_(g.agreed));
      p.push(w.got + ' ' + usd_(g.got + g.gen)); if (g.zr) p.push(w.zero + ' ' + usd_(g.zr)); p.push(w.rest + ' ' + usd_(g.rest));
      L.push((g.old ? w.old : w.grp + ' ' + g.name) + ': ' + p.join(', '));
    });
    if (!only) {
      L.push(w.allQ + ': ' + usd_(acc.quote), w.allGot + ': ' + usd_(acc.got)); if (acc.zero) L.push(w.allZero + ': ' + usd_(acc.zero));
      L.push(acc.rest < 0 ? w.adv + ': ' + usd_(-acc.rest) : w.allRest + ': ' + usd_(acc.rest));
    }
    return L.join('\n');
  }
  const howW_ = function (h, w) { return h === 'Нал' ? w.cash : h === 'Каспи' ? w.kaspi : h === 'Перевод' ? w.tr : ''; };
  function raschetHtml_(acc, lang, only, day) {
    const w = W[lang] || W.ru, e = esc_, gs = acc.groups.filter(function (g) { return !only || g.id === only; });
    const td = 'style="padding:7px 10px;border-bottom:1px solid #e3e6ee"', tr = 'style="padding:7px 10px;border-bottom:1px solid #e3e6ee;text-align:right;white-space:nowrap"';
    let h = '<html><body style="font-family:Arial,sans-serif;color:#131a2b;font-size:12pt"><h2 style="margin:0 0 2px">' + w.title + ' — ' + e(dm_(day)) + '</h2><div style="color:#667;margin-bottom:14px">King Wings Travel · ' + e(acc.partner) + '</div>';
    gs.forEach(function (g) {
      h += '<table style="width:100%;border-collapse:collapse;margin-bottom:14px"><tr><td colspan="2" style="padding:8px 10px;background:#1e2a4a;color:#fff;font-weight:bold">' + e(g.old ? w.old : w.grp + ' ' + g.name) + '</td></tr>';
      h += '<tr><td ' + td + '>' + w.quote + '</td><td ' + tr + '>' + usd_(g.base) + '</td></tr>';
      g.adj.forEach(function (a) { h += '<tr><td ' + td + '>' + (a.usd < 0 ? w.disc : w.plus) + (a.note ? ' · ' + e(a.note) : '') + ' · ' + e(dm_(a.date)) + '</td><td ' + tr + '>' + usd_(a.usd) + '</td></tr>'; });
      if (g.adj.length) h += '<tr><td ' + td + '><b>' + w.total + '</b></td><td ' + tr + '><b>' + usd_(g.agreed) + '</b></td></tr>';
      g.pay.forEach(function (p) { h += '<tr><td ' + td + '>' + w.got + ' · ' + e(dm_(p.date)) + (howW_(p.how, w) ? ' · ' + howW_(p.how, w) : '') + '</td><td ' + tr + '>' + usd_(p.usd) + '</td></tr>'; });
      if (g.gen) h += '<tr><td ' + td + '>' + w.got + ' · ' + w.gen + '</td><td ' + tr + '>' + usd_(g.gen) + '</td></tr>';
      if (g.zr) h += '<tr><td ' + td + '>' + w.zero + '</td><td ' + tr + '>' + usd_(g.zr) + '</td></tr>';
      h += '<tr><td style="padding:8px 10px;background:#fff6e0"><b>' + w.rest + '</b></td><td style="padding:8px 10px;background:#fff6e0;text-align:right"><b>' + usd_(g.rest) + '</b></td></tr></table>';
    });
    if (!only) {
      if (acc.freeList.length) { h += '<div style="font-weight:bold;margin:6px 0">' + w.pays + ' · ' + w.gen + '</div><table style="width:100%;border-collapse:collapse;margin-bottom:14px">'; acc.freeList.forEach(function (p) { h += '<tr><td ' + td + '>' + e(dm_(p.date)) + (howW_(p.how, w) ? ' · ' + howW_(p.how, w) : '') + '</td><td ' + tr + '>' + usd_(p.usd) + '</td></tr>'; }); h += '</table>'; }
      h += '<table style="width:100%;border-collapse:collapse"><tr><td ' + td + '>' + w.allQ + '</td><td ' + tr + '>' + usd_(acc.quote) + '</td></tr><tr><td ' + td + '>' + w.allGot + '</td><td ' + tr + '>' + usd_(acc.got) + '</td></tr>' + (acc.zero ? '<tr><td ' + td + '>' + w.allZero + '</td><td ' + tr + '>' + usd_(acc.zero) + '</td></tr>' : '') +
        '<tr><td style="padding:10px;background:#1e2a4a;color:#fff"><b>' + (acc.rest < 0 ? w.adv : w.allRest) + '</b></td><td style="padding:10px;background:#1e2a4a;color:#ffd166;text-align:right;font-size:15pt"><b>' + usd_(Math.abs(acc.rest)) + '</b></td></tr></table>';
    }
    return h + '</body></html>';
  }
  return { parse_: parse_, account_: account_, profit_: profit_, raschet_: raschet_, raschetHtml_: raschetHtml_, usd_: usd_, kzt_: kzt_, dm_: dm_, r2: r2, W: W };
})();
/* FIN-CORE:END */

/* ===================== АНАЛИТИКА → «Наш сайт» (v71, 18.12.2026) =====================
 * Цифры сайта (Google Analytics, Search Console, Яндекс Метрика, Clarity) собирает ОТДЕЛЬНЫЙ робот
 * (galeri: apps-script/site-robot, свой проект Apps Script, раз в час, без Claude) и кладёт в таблицу SITE_SS_.
 * Админка только читает таблицу — новых разрешений Google ей не нужно. */
var SITE_SS_ = '1pNOyQJvWGzUjoQZ6CCf7e0ikgUEOUWttqBm_Fo8-I5Q', YM_COUNTER_ = '114264701';
function siteSet_() { return SpreadsheetApp.openById(SITE_SS_).getSheetByName('Настройки'); }
function api_site() {
  var ss = SpreadsheetApp.openById(SITE_SS_), d = ss.getSheetByName('data'), n = d ? d.getLastRow() : 0, out = null;
  if (n) { try { out = JSON.parse(d.getRange(1, 1, n, 1).getValues().map(function (r) { return r[0]; }).join('')); } catch (e) { out = null; } }
  if (!out) out = { at: '', empty: true };
  var s = ss.getSheetByName('Настройки').getRange('B2:B4').getValues();
  out.pending = !!s[0][0]; out.hasYm = !!String(s[1][0] || '').trim(); out.hasCl = !!String(s[2][0] || '').trim();
  out.sheet = ss.getUrl();
  return out;
}
/** «Обновить»: ставим отметку, робот увидит её за 5 минут. */
function api_siteRefresh() { siteSet_().getRange('B2').setValue(new Date().toISOString()); return true; }
/** Ключ Метрики или Clarity. Ключ на страницу обратно не отдаём. */
function api_siteKey(kind, token) {
  siteOwner_();
  token = String(token || '').trim().replace(/^(OAuth|Bearer)\s+/i, '');
  if (!token) throw new Error('Пустой ключ');
  if (/\s/.test(token)) throw new Error('В ключе не должно быть пробелов — скопируйте его целиком, одной строкой.');
  if (kind === 'ym') {
    var r = UrlFetchApp.fetch('https://api-metrika.yandex.net/stat/v1/data?ids=' + YM_COUNTER_ + '&metrics=ym:s:visits&date1=yesterday&date2=yesterday',
      { muteHttpExceptions: true, headers: { Authorization: 'OAuth ' + token } }), c = r.getResponseCode();
    if (c === 401 || c === 403) throw new Error('Метрика не приняла ключ. Проверьте, что вошли в Яндекс под тем аккаунтом, где счётчик сайта.');
    if (c >= 300) throw new Error('Метрика ответила ' + c + ' — попробуйте ещё раз через минуту.');
    siteSet_().getRange('B3').setValue(token);
  } else if (kind === 'cl') {
    if (token.split('.').length !== 3) throw new Error('Это не похоже на ключ Clarity. Он длинный и состоит из трёх частей через точку.');
    siteSet_().getRange('B4').setValue(token);
  } else throw new Error('Неизвестный ключ');
  api_siteRefresh();
  return true;
}
function siteOwner_() {
  var me = '', own = '';
  try { me = String(Session.getActiveUser().getEmail() || '').toLowerCase(); own = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!me || !own || me !== own) throw new Error('Ключи меняет только владелец.');
}

/* ================= 🏛 ГЛАВНЫЙ ВЕБ-САЙТ: тексты и Google (v77, 19.12.2026, владелец: «чаще всего тексты и SEO») =================
   Админка меняет на kingwingstravel-dmc.com только тексты страниц и заголовок/описание для Google — через маленькую добавку
   на сайте (wordpress/kw-admin-api, адреса /wp-json/kw/v1/…). Фото, дизайн, меню, плагины ей недоступны.
   Ключ создаётся в WordPress («Инструменты → King Wings Admin»), вставляется сюда один раз и лежит в свойствах скрипта
   (как ключ GitHub). Работает без Claude. Каждая правка пишется в журнал на сайте — её можно вернуть кнопкой. */
var WP_SITE_ = 'https://kingwingstravel-dmc.com';
function wpKey_() { return String(PropertiesService.getScriptProperties().getProperty('wpKey') || ''); }
function wpFetch_(path, body, key) {
  key = key || wpKey_();
  if (!key) throw new Error('WP_NO_KEY');
  var opt = { muteHttpExceptions: true, headers: { 'X-KW-Key': key, 'Accept': 'application/json' }, method: body ? 'post' : 'get', followRedirects: true };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var r, t0 = Date.now();
  try { r = UrlFetchApp.fetch(WP_SITE_ + '/wp-json/kw/v1' + path, opt); }
  catch (e) { throw new Error('Сайт не ответил. Попробуйте ещё раз через минуту. (' + String(e && e.message || e).slice(0, 120) + ')'); }
  var code = r.getResponseCode(), txt = r.getContentText(), j = null;
  try { j = JSON.parse(txt); } catch (e) {}
  if (code >= 200 && code < 300 && j) return j;
  if (j && j.code === 'kw_bad_key') throw new Error('Сайт не принял ключ. Создайте новый в WordPress (Инструменты → King Wings Admin) и вставьте его здесь.');
  if (j && j.code === 'kw_no_key') throw new Error('На сайте ключ отключён. Создайте новый в WordPress (Инструменты → King Wings Admin).');
  if (j && j.code === 'kw_locked') throw new Error('Сайт поставил паузу на 15 минут: было много неверных ключей. Подождите и попробуйте снова.');
  if (j && j.code === 'rest_no_route') throw new Error('На сайте нет добавки King Wings Admin (файл kw-admin-api.php в wp-content/mu-plugins). Её ставят один раз.');
  if (j && j.message) throw new Error(String(j.message));
  if (code === 403 || code === 503 || code === 429) throw new Error('Защита сайта не пустила админку (ответ ' + code + '). Это настройка защиты на сайте — её меняет Dreamworks.');
  throw new Error('Сайт ответил ' + code + '. Попробуйте ещё раз через минуту.');
}
/** Список страниц сайта. Нет ключа — { need: true }: экран покажет, как подключить. */
function api_wp() {
  if (!wpKey_()) return { need: true };
  var r = wpFetch_('/pages');
  return { pages: r.pages || [], at: Date.now() };
}
function api_wpPage(id) { return wpFetch_('/page/' + (+id)); }
/** Сохраняет правки одной страницы. patch: { base, title?, content?, seo?: {title, description}, fields?: {путь: текст} }. */
function api_wpSave(id, patch) {
  siteOwner_();
  patch = patch || {};
  var who = ''; try { who = String(Session.getActiveUser().getEmail() || ''); } catch (e) {}
  var body = { base: String(patch.base || ''), who: who || 'админка' };
  if (patch.title != null) body.title = String(patch.title);
  if (patch.content != null) body.content = String(patch.content);
  if (patch.seo) body.seo = patch.seo;
  if (patch.fields) body.fields = patch.fields;
  var r = wpFetch_('/page/' + (+id), body);
  // «как видит Google» читаем новым запросом: плагин SEO на сайте помнит старое значение до конца своего запроса
  var fresh = wpFetch_('/page/' + (+id)); fresh.saved = r.saved; fresh.logN = r.logN;
  return fresh;
}
function api_wpLog(id) { return wpFetch_('/log' + (id ? '?post=' + (+id) : '')).log || []; }
function api_wpUndo(n) { siteOwner_(); var r = wpFetch_('/undo/' + (+n), { undo: 1 }); return wpFetch_('/page/' + r.id); }
/** Ключ сайта: проверяем живым запросом и только потом запоминаем. Сам ключ обратно на экран не отдаётся. */
function api_wpKey(key) {
  siteOwner_();
  key = String(key || '').trim();
  if (!key) throw new Error('Пустой ключ');
  if (/\s/.test(key)) throw new Error('В ключе не должно быть пробелов — скопируйте его целиком, одной строкой.');
  var r = wpFetch_('/ping', null, key);
  if (!r || !r.ok) throw new Error('Сайт не подтвердил ключ.');
  PropertiesService.getScriptProperties().setProperty('wpKey', key);
  return { ok: true, version: r.version, carbon: !!r.carbon, aioseo: !!r.aioseo, polylang: !!r.polylang };
}
function api_wpKeyOff() { siteOwner_(); PropertiesService.getScriptProperties().deleteProperty('wpKey'); return true; }


/* ================= 💳 ПЛАТНЫЕ СЕРВИСЫ (v80, 22.12.2026, владелец) =================
   Владелец: «Billing в админке: все платные сервисы, сколько осталось, сколько трачу — сразу, не заходя в кабинеты».
   Лист «Платные сервисы» в таблице админки: одна строка — один сервис. Админка сама считает: дней до оплаты, на сколько хватит остатка,
   сколько уходит в месяц. Остаток предоплаты (Gemini и т.п.) сам из кабинета НЕ читается — его вписывает владелец кнопкой «Обновить остаток»;
   между обновлениями админка уменьшает его по расходу в месяц (оценка, так и подписано). Работает без Claude. */
var BILL_HEAD = ['ID', 'Название', 'Для чего', 'Вид', 'Сумма', 'Валюта', 'Период', 'Следующая оплата', 'Остаток', 'Остаток на дату', 'Расход в месяц', 'Ссылка', 'Заметка', 'Группа', 'Статус'];   // Статус: auto — продлевается сам, manual — плачу вручную, paused — приостановлено, off — отменено
/* Стартовый список — только названия и ссылки на экран оплаты. Суммы, даты и остатки в коде НЕ хранятся (копия кода лежит в открытом
   репозитории): они живут только в листе «Платные сервисы» таблицы админки. */
var BILL_APPLE = 'https://apps.apple.com/account/subscriptions';
var BILL_SEED = [
  ['gemini', 'Gemini API (Google)', 'Роботы: путеводители, конкуренты, рилсы, подписи', 'prepay', '', 'USD', '', '', '', '', '', 'https://aistudio.google.com/billing', 'Предоплата. На странице: Buy credits → Other amount.', 'Бизнес', ''],
  ['workspace', 'Google Workspace', 'Рабочая почта и Диск', 'sub', '', 'USD', 'month', '', '', '', '', 'https://admin.google.com/ac/billing/subscriptions', '', 'Бизнес', ''],
  ['hostinger', 'Hostinger — хостинг', 'Главный сайт', 'sub', '', 'USD', 'year', '', '', '', '', 'https://hpanel.hostinger.com/billing/subscriptions', '', 'Бизнес', ''],
  ['meta', 'Meta Ads (реклама)', 'Реклама Instagram / Facebook', 'ads', '', 'USD', '', '', '', '', '', 'https://business.facebook.com/billing_hub/payment_settings', 'Ещё не подключено.', 'Бизнес', ''],
  ['icloud', 'iCloud+', 'Хранилище Apple', 'sub', '', 'KZT', 'month', '', '', '', '', BILL_APPLE, '', 'Через Apple (App Store)', '']
];
function billSheet_() {
  var ss = pinSS_(), sh = ss.getSheetByName('Платные сервисы');
  if (!sh) {
    sh = ss.insertSheet('Платные сервисы'); sh.getRange(1, 1, 1, BILL_HEAD.length).setValues([BILL_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1);
    sh.getRange(2, 1, BILL_SEED.length, BILL_HEAD.length).setNumberFormat('@').setValues(BILL_SEED.map(function (r) { return r.map(String); }));
  } else {
    if (String(sh.getRange(1, 14).getValue() || '') !== 'Группа') sh.getRange(1, 14).setValue('Группа').setFontWeight('bold');
    if (String(sh.getRange(1, 15).getValue() || '') !== 'Статус') sh.getRange(1, 15).setValue('Статус').setFontWeight('bold');
  }
  return sh;
}
function billDay_(x) { return x instanceof Date ? Utilities.formatDate(x, 'Asia/Almaty', 'yyyy-MM-dd') : (String(x || '').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0]; }
function billNum_(x) { var n = parseFloat(String(x == null ? '' : x).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : ''; }
function api_bills() {
  var v = billSheet_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    var r = v[i]; if (!String(r[0] || '').trim()) continue;
    out.push({ id: String(r[0]), name: String(r[1] || ''), what: String(r[2] || ''), kind: String(r[3] || 'sub'), sum: billNum_(r[4]), cur: String(r[5] || 'USD'), per: String(r[6] || ''),
      next: billDay_(r[7]), bal: billNum_(r[8]), balAt: billDay_(r[9]), spend: billNum_(r[10]), url: String(r[11] || ''), note: String(r[12] || ''), grp: String(r[13] || ''), st: String(r[14] || '') });
  }
  return { list: out, today: Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd') };
}
function api_billSave(b) {
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    b = b || {}; var name = String(b.name || '').trim().slice(0, 80); if (!name) throw new Error('Впишите название сервиса.');
    var url = String(b.url || '').trim().slice(0, 300); if (url && !/^https:\/\//i.test(url)) throw new Error('Ссылка должна начинаться с https://');
    var kind = ['prepay', 'sub', 'ads', 'free'].indexOf(b.kind) >= 0 ? b.kind : 'sub', per = ['month', 'year'].indexOf(b.per) >= 0 ? b.per : '';
    var cur = ['USD', 'KZT', 'EUR'].indexOf(b.cur) >= 0 ? b.cur : 'USD';
    var sh = billSheet_(), v = sh.getDataRange().getValues(), row = -1, id = String(b.id || '');
    if (id) for (var i = 1; i < v.length; i++) if (String(v[i][0]) === id) { row = i + 1; break; }
    if (row < 0) { id = 's' + Date.now().toString(36); row = sh.getLastRow() + 1; }
    var rec = [id, name, String(b.what || '').slice(0, 160), kind, billNum_(b.sum), cur, per, billDay_(b.next), billNum_(b.bal), billDay_(b.balAt), billNum_(b.spend), url, String(b.note || '').slice(0, 300), String(b.grp || '').trim().slice(0, 60), ['auto', 'manual', 'paused', 'off'].indexOf(b.st) >= 0 ? b.st : ''];
    sh.getRange(row, 1, 1, BILL_HEAD.length).setNumberFormat('@').setValues([rec.map(String)]);
    return api_bills();
  } finally { lock.releaseLock(); }
}
function api_billDel(id) {
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = billSheet_(), v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) if (String(v[i][0]) === String(id)) { sh.deleteRow(i + 1); break; }
    return api_bills();
  } finally { lock.releaseLock(); }
}
