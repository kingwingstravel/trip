/**
 * King Wings — резервная копия всех сайтов на Google Диск (14.12.2026, просьба владельца «чтобы было железобетонно»).
 *
 * Что делает: раз в неделю (воскресенье ночью) копирует ВСЕ файлы репозиториев GitHub kingwingstravel/trip
 * (путеводители, меню, карта KG, Planner, роботы) и kingwingstravel/galeri (галерея, сайт программ, код админки)
 * в папку Диска «Резервные копии сайтов (King Wings)». Копируются только изменившиеся файлы, поэтому быстро.
 * Папка на Диске — точная копия сайтов: если GitHub закроется, программист скачает папку и выложит на любой хостинг.
 * Работает без Claude. Ключ GitHub — тот же, что у админки (свойство GITHUB_TOKEN, вводится в разделе «Ключ»).
 *
 * Один раз: выбрать функцию bkSetup → «Выполнить» → разрешить доступ к Диску.
 * Проверить: файл «📋 Последняя копия.txt» в папке копии.
 */
var BK = {
  FOLDER: 'Резервные копии сайтов (King Wings)',
  REPOS: ['trip', 'galeri'],
  OWNER: 'kingwingstravel',
  BRANCH: 'main',
  MAX: 45 * 1024 * 1024,            // файлы больше 45 МБ Google-скрипт не скачает — пропускаются (пишутся в отчёт)
  SKIP: [/^menu\/KW_Menu_offline\.zip$/], // дубликат (те же файлы лежат в menu/pages и menu/img)
  BUDGET: 4.5 * 60 * 1000           // работаем 4,5 мин за запуск, дальше продолжаем следующим запуском
};

function bkSetup() {
  bkFolder_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'bkWeekly' || f === 'bkRun') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('bkWeekly').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).inTimezone('Asia/Almaty').create();
  bkWeekly();
}

function bkFolder_() {
  var it = DriveApp.getRootFolder().getFoldersByName(BK.FOLDER);
  if (it.hasNext()) return it.next();
  var f = DriveApp.getRootFolder().createFolder(BK.FOLDER);
  f.createFile('README — как восстановить.txt',
    'Это резервная копия сайтов King Wings с GitHub (kingwingstravel/trip и kingwingstravel/galeri).\n' +
    'Обновляется сама каждое воскресенье ночью (Google-скрипт «Админка King Wings», файл Backup.gs).\n\n' +
    'Как восстановить, если GitHub недоступен:\n' +
    '1. Скачать папку «trip» целиком (правая кнопка → Скачать).\n' +
    '2. Выложить её на любой хостинг статических сайтов (Netlify, Cloudflare Pages, Hostinger) — это обычные HTML-файлы.\n' +
    '3. В Hostinger (DNS домена kingwingstravel-dmc.com) направить запись trip на новый хостинг.\n' +
    'Папка «galeri» — галерея и сайт программ (собираются скриптом tools/build.py и programs/build.py), код админки — galeri/apps-script/admin.\n' +
    'Файл menu/KW_Menu_offline.zip не копируется — это архив тех же файлов из menu/pages и menu/img.\n', MimeType.PLAIN_TEXT);
  return f;
}

function bkState_(root, save) {
  var it = root.getFilesByName('_state.json');
  if (save) {
    var txt = JSON.stringify(save);
    if (it.hasNext()) it.next().setContent(txt); else root.createFile('_state.json', txt, MimeType.PLAIN_TEXT);
    return save;
  }
  if (it.hasNext()) { try { return JSON.parse(it.next().getBlob().getDataAsString()); } catch (e) {} }
  return { map: {}, dirs: {}, queue: [], skipped: [], started: null, done: null, copied: 0 };
}

function bkGh_(url, raw) {
  var tok = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  var h = { Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' };
  if (tok) h.Authorization = 'Bearer ' + tok;
  return UrlFetchApp.fetch(url, { headers: h, muteHttpExceptions: true });
}

// Раз в неделю: составить список изменившихся файлов и начать копирование
function bkWeekly() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try {
    var root = bkFolder_(), s = bkState_(root), q = [], skipped = [];
    BK.REPOS.forEach(function (repo) {
      var r = bkGh_('https://api.github.com/repos/' + BK.OWNER + '/' + repo + '/git/trees/' + BK.BRANCH + '?recursive=1');
      if (r.getResponseCode() !== 200) { skipped.push(repo + ': GitHub ответил ' + r.getResponseCode() + ' (проверьте ключ в админке)'); return; }
      JSON.parse(r.getContentText()).tree.forEach(function (x) {
        if (x.type !== 'blob') return;
        var key = repo + '/' + x.path;
        if (BK.SKIP.some(function (re) { return re.test(x.path); })) return;
        if (x.size > BK.MAX) { skipped.push(key + ' (' + Math.round(x.size / 1048576) + ' МБ — больше лимита)'); return; }
        if (s.map[key] !== x.sha) q.push([repo, x.path, x.sha]);
      });
    });
    s.queue = q; s.skipped = skipped; s.started = new Date().toISOString(); s.done = null; s.copied = 0;
    bkState_(root, s);
  } finally { lock.releaseLock(); }
  bkRun();
}

// Копирует файлы из очереди 4,5 мин; если не успел — ставит себя ещё раз через минуту
function bkRun() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  var t0 = Date.now(), root, s;
  try {
    root = bkFolder_(); s = bkState_(root);
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'bkRun') ScriptApp.deleteTrigger(t); });
    var n = 0;
    while (s.queue.length && Date.now() - t0 < BK.BUDGET) {
      var it = s.queue[0], repo = it[0], path = it[1], sha = it[2];
      var r = bkGh_('https://api.github.com/repos/' + BK.OWNER + '/' + repo + '/git/blobs/' + sha, true);
      if (r.getResponseCode() === 200) {
        var parts = path.split('/'), name = parts.pop(), dir = bkDir_(root, s, repo, parts);
        var old = dir.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
        dir.createFile(r.getBlob().setName(name));
        s.map[repo + '/' + path] = sha; s.copied++;
      } else if (r.getResponseCode() === 403 || r.getResponseCode() === 429) {
        break;                                  // лимит GitHub — продолжим позже
      } else {
        s.skipped.push(repo + '/' + path + ' (GitHub ' + r.getResponseCode() + ')');
      }
      s.queue.shift();
      if (++n % 40 === 0) bkState_(root, s);   // сохраняем прогресс по ходу
    }
    if (!s.queue.length) {
      s.done = new Date().toISOString();
      var rep = 'Последняя резервная копия: ' + Utilities.formatDate(new Date(), 'Asia/Almaty', 'dd.MM.yyyy HH:mm') + ' (Алматы)\n' +
        'Репозитории: ' + BK.REPOS.join(', ') + '\nФайлов в копии: ' + Object.keys(s.map).length + ', обновлено в этот раз: ' + s.copied + '\n' +
        (s.skipped.length ? '\nНе скопировано:\n' + s.skipped.join('\n') + '\n' : '\nВсё скопировано.\n');
      var f = root.getFilesByName('📋 Последняя копия.txt');
      if (f.hasNext()) f.next().setContent(rep); else root.createFile('📋 Последняя копия.txt', rep, MimeType.PLAIN_TEXT);
    } else {
      ScriptApp.newTrigger('bkRun').timeBased().after(60 * 1000).create();
    }
    bkState_(root, s);
  } finally { lock.releaseLock(); }
}

function bkDir_(root, s, repo, parts) {
  var key = repo, id = s.dirs[key], cur;
  cur = id ? bkById_(id) : null;
  if (!cur) { cur = bkChild_(root, repo); s.dirs[key] = cur.getId(); }
  for (var i = 0; i < parts.length; i++) {
    key += '/' + parts[i]; id = s.dirs[key];
    var nx = id ? bkById_(id) : null;
    if (!nx) { nx = bkChild_(cur, parts[i]); s.dirs[key] = nx.getId(); }
    cur = nx;
  }
  return cur;
}
function bkById_(id) { try { var f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; } }
function bkChild_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
