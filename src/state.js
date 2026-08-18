'use strict';

var IN_REMIND_INTERVAL_MS = 60 * 60 * 1000;
var IN_REMIND_MAX = 5;
var FAIL_STREAK_ALERT = 4;
var ERROR_COOLDOWN_MS = 24 * 60 * 60 * 1000;
var QUOTA_GUARD = 180;

// 台灣沒有日光節約時間，固定 +8 小時即可。
// 不用 toLocaleString + timeZone：Node v10 預設只含 small-icu，時區資料不完整。
function taipei(now) {
  var t = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  var iso = t.toISOString();
  return { date: iso.slice(0, 10), month: iso.slice(0, 7), hhmm: iso.slice(11, 16) };
}

function empty() {
  return {
    lastRunDate: null,
    quota: { month: null, sent: 0 },
    lastErrorNotifiedAt: null,
    targets: {}
  };
}

function emptyTarget() {
  return { status: 'unknown', since: null, notifiedAt: null, notifyCount: 0, failStreak: 0 };
}

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

function render(events, tp, quotaSent) {
  var lines = [];
  var i;

  var arrived = events.filter(function (e) { return e.kind === 'in' || e.kind === 'still-in'; });
  var gone = events.filter(function (e) { return e.kind === 'out'; });
  var errors = events.filter(function (e) { return e.kind === 'error'; });

  if (arrived.length) {
    lines.push('🟢 到貨了！');
    for (i = 0; i < arrived.length; i++) {
      var a = arrived[i];
      lines.push(a.label + (a.price ? ' NT$' + a.price : '') +
                 (a.kind === 'still-in' ? '（仍有貨，第 ' + a.notifyCount + ' 次提醒）' : ''));
      if (a.url) { lines.push(a.url); }
    }
  }

  if (gone.length) {
    if (lines.length) { lines.push(''); }
    for (i = 0; i < gone.length; i++) {
      lines.push('🔴 ' + gone[i].label + ' 已售罄，這波開了 ' + gone[i].minutes + ' 分鐘');
    }
  }

  if (errors.length) {
    if (lines.length) { lines.push(''); }
    lines.push('⚠️ 抓取異常：' + errors.map(function (e) { return e.label; }).join('、') +
               ' 連續失敗。可能是頁面改版，但也可能是頁面已改版且商品已上架——請務必手動確認一次，不要只當成爬蟲壞掉。');
  }

  lines.push('');
  lines.push(tp.hhmm + ' 偵測（本月已用 ' + quotaSent + '/200 則）');
  return lines.join('\n');
}

// prev: 舊狀態；targets: targets.json 的陣列；results: { [targetId]: { status, price } }
// now: Date。回傳 { state, message }（message 為 null 表示不推播）。
// 時間一律由參數傳入，不在模組內呼叫 Date.now()，否則節流與冷卻邏輯無法測試。
function step(prev, targets, results, now) {
  var s = clone(prev);
  var tp = taipei(now);
  var nowIso = now.toISOString();
  var events = [];
  var anyFailAlert = false;
  var i;

  if (s.quota.month !== tp.month) {
    s.quota = { month: tp.month, sent: 0 };
  }
  s.lastRunDate = tp.date;

  for (i = 0; i < targets.length; i++) {
    var target = targets[i];
    var t = s.targets[target.id] || emptyTarget();
    var r = results[target.id] || { status: 'unknown' };

    if (r.status === 'unknown') {
      // 封頂在告警門檻：再往上加沒有任何用途，只會讓 state 每輪都變，
      // 於是 workflow 每 10 分鐘 commit 一次（144 筆/天）——而那正好發生在
      // 解析器壞掉、你最需要翻 git log 除錯的時候，歷史卻被洗掉。
      if (t.failStreak < FAIL_STREAK_ALERT) { t.failStreak = t.failStreak + 1; }
      if (t.failStreak >= FAIL_STREAK_ALERT) { anyFailAlert = true; }
      s.targets[target.id] = t;
      continue;
    }

    t.failStreak = 0;

    if (t.status !== r.status) {
      var was = t.status;
      t.status = r.status;
      t.since = nowIso;
      t.notifyCount = 0;

      if (r.status === 'in') {
        t.notifyCount = 1;
        t.notifiedAt = nowIso;
        events.push({ kind: 'in', label: target.label, price: r.price, url: target.url });
      } else if (was === 'in') {
        var mins = Math.round((now.getTime() - new Date(prev.targets[target.id].since).getTime()) / 60000);
        events.push({ kind: 'out', label: target.label, minutes: mins });
      }
      // unknown → out（第一次執行）不推播：那不是「售罄」，只是我們第一次看到它
    } else if (r.status === 'in') {
      var elapsed = now.getTime() - new Date(t.notifiedAt).getTime();
      if (elapsed >= IN_REMIND_INTERVAL_MS && t.notifyCount < IN_REMIND_MAX) {
        t.notifyCount = t.notifyCount + 1;
        t.notifiedAt = nowIso;
        events.push({ kind: 'still-in', label: target.label, price: r.price,
                      url: target.url, notifyCount: t.notifyCount });
      }
    }

    s.targets[target.id] = t;
  }

  if (anyFailAlert) {
    var lastErr = s.lastErrorNotifiedAt ? new Date(s.lastErrorNotifiedAt).getTime() : null;
    if (lastErr === null || now.getTime() - lastErr >= ERROR_COOLDOWN_MS) {
      s.lastErrorNotifiedAt = nowIso;
      var broken = targets.filter(function (target2) {
        var t2 = s.targets[target2.id];
        return t2 && t2.failStreak >= FAIL_STREAK_ALERT;
      }).map(function (target2) { return { kind: 'error', label: target2.label }; });
      events = events.concat(broken);
    }
  }

  // 額度吃緊時只保留最高優先的到貨推播。LINE 免費方案超額不是扣款而是發送失敗，
  // 靜默失效正是最糟的失敗模式，所以寧可主動關掉次要通知。
  if (s.quota.sent >= QUOTA_GUARD) {
    events = events.filter(function (e) { return e.kind === 'in'; });
  }

  if (!events.length) {
    return { state: s, message: null };
  }

  s.quota.sent = s.quota.sent + 1;
  return { state: s, message: render(events, tp, s.quota.sent) };
}

module.exports = { empty: empty, step: step, taipei: taipei };
