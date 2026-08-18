'use strict';

var h = require('./harness');
var state = require('../src/state');

var T0 = new Date('2026-09-01T00:00:00Z');

function at(minutes) {
  return new Date(T0.getTime() + minutes * 60 * 1000);
}

var TARGETS = [{ id: 'a', label: 'A店・標準套裝', source: 'dji' }];

function fresh() {
  return state.empty();
}

h.test('第一次執行抓到缺貨，不推播', function () {
  var out = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0);
  h.assert.strictEqual(out.message, null);
  h.assert.strictEqual(out.state.targets.a.status, 'out');
});

h.test('第一次執行就抓到有貨，要推播', function () {
  var out = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0);
  h.assert.ok(out.message);
  h.assert.ok(out.message.indexOf('到貨') >= 0);
});

h.test('缺貨轉有貨，推播', function () {
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var out = state.step(s1, TARGETS, { a: { status: 'in' } }, at(10));
  h.assert.ok(out.message);
  h.assert.strictEqual(out.state.targets.a.notifyCount, 1);
});

h.test('持續有貨但未滿 60 分鐘，不重複推播', function () {
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state;
  h.assert.strictEqual(state.step(s1, TARGETS, { a: { status: 'in' } }, at(50)).message, null);
});

h.test('持續有貨滿 60 分鐘，再提醒一次', function () {
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state;
  var out = state.step(s1, TARGETS, { a: { status: 'in' } }, at(60));
  h.assert.ok(out.message);
  h.assert.strictEqual(out.state.targets.a.notifyCount, 2);
});

h.test('同一波有貨最多提醒 5 次', function () {
  var s = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state;
  var minute = 0;
  for (var i = 0; i < 6; i++) {
    minute += 60;
    s = state.step(s, TARGETS, { a: { status: 'in' } }, at(minute)).state;
  }
  h.assert.strictEqual(s.targets.a.notifyCount, 5);
});

h.test('有貨轉缺貨，推播並算出開賣時長', function () {
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state;
  var out = state.step(s1, TARGETS, { a: { status: 'out' } }, at(90));
  h.assert.ok(out.message);
  h.assert.ok(out.message.indexOf('90') >= 0);
});

h.test('unknown 不改變已知狀態也不推播', function () {
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state;
  var out = state.step(s1, TARGETS, { a: { status: 'unknown' } }, at(10));
  h.assert.strictEqual(out.state.targets.a.status, 'in');
  h.assert.strictEqual(out.message, null);
});

h.test('連續 4 次抓取失敗才發警報', function () {
  var s = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var minute = 0;
  var last = null;
  for (var i = 0; i < 4; i++) {
    minute += 10;
    last = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute));
    s = last.state;
  }
  h.assert.ok(last.message);
  h.assert.ok(last.message.indexOf('異常') >= 0);
});

h.test('警報訊息要提醒可能是商品已上架，不是只當爬蟲壞掉', function () {
  var s = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var minute = 0;
  var last = null;
  for (var i = 0; i < 4; i++) {
    minute += 10;
    last = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute));
    s = last.state;
  }
  h.assert.ok(last.message.indexOf('手動確認') >= 0);
});

h.test('警報 24 小時內只發一次', function () {
  var s = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var minute = 0;
  var i;
  for (i = 0; i < 4; i++) { minute += 10; s = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute)).state; }
  h.assert.strictEqual(state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute + 10)).message, null);
});

h.test('抓取成功後 failStreak 歸零', function () {
  var s = state.step(fresh(), TARGETS, { a: { status: 'unknown' } }, T0).state;
  s = state.step(s, TARGETS, { a: { status: 'out' } }, at(10)).state;
  h.assert.strictEqual(s.targets.a.failStreak, 0);
});

h.test('額度用超過 180 則後，只留到貨推播', function () {
  var s = fresh();
  s.quota = { month: '2026-09', sent: 185 };
  s = state.step(s, TARGETS, { a: { status: 'in' } }, T0).state;
  var out = state.step(s, TARGETS, { a: { status: 'out' } }, at(90));
  h.assert.strictEqual(out.message, null, '售罄通知在額度吃緊時應該被關掉');
});

h.test('額度用超過 180 則，到貨推播仍要送出', function () {
  var s = fresh();
  s.quota = { month: '2026-09', sent: 185 };
  h.assert.ok(state.step(s, TARGETS, { a: { status: 'in' } }, T0).message);
});

h.test('跨月時額度歸零', function () {
  var s = fresh();
  s.quota = { month: '2026-08', sent: 190 };
  var out = state.step(s, TARGETS, { a: { status: 'in' } }, T0);
  h.assert.strictEqual(out.state.quota.month, '2026-09');
  h.assert.strictEqual(out.state.quota.sent, 1);
});

h.test('每次推播都讓額度計數加一', function () {
  h.assert.strictEqual(state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0).state.quota.sent, 1);
});

h.test('lastRunDate 用台北日期，跨日才會變', function () {
  // 2026-09-01T00:00:00Z 是台北時間 09-01 08:00
  var out = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0);
  h.assert.strictEqual(out.state.lastRunDate, '2026-09-01');
  // 2026-09-01T16:30:00Z 是台北時間 09-02 00:30
  var next = state.step(out.state, TARGETS, { a: { status: 'out' } }, at(16 * 60 + 30));
  h.assert.strictEqual(next.state.lastRunDate, '2026-09-02');
});

h.test('狀態沒變也沒跨日時，state 內容完全不變', function () {
  // 這是「只在有事發生時 commit」的基礎：state.json 沒變，workflow 就不會 commit。
  // 若這裡失守，每 10 分鐘就會 commit 一次，一個月四千筆，git log 直接失去可讀性。
  var s1 = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var s2 = state.step(s1, TARGETS, { a: { status: 'out' } }, at(10)).state;
  h.assert.strictEqual(JSON.stringify(s1), JSON.stringify(s2));
});

h.test('多個目標同時轉變時合成一則訊息', function () {
  var targets = [
    { id: 'a', label: 'A店・標準套裝', source: 'dji' },
    { id: 'b', label: 'B店・標準套裝', source: 'pchome' }
  ];
  var s = state.step(state.empty(), targets, { a: { status: 'out' }, b: { status: 'out' } }, T0).state;
  var out = state.step(s, targets, { a: { status: 'in' }, b: { status: 'in' } }, at(10));
  h.assert.ok(out.message.indexOf('A店') >= 0);
  h.assert.ok(out.message.indexOf('B店') >= 0);
  h.assert.strictEqual(out.state.quota.sent, 1, '合成一則，額度只扣一次');
});

h.test('推播訊息用台北時間，不是 UTC', function () {
  // runner 時區是 UTC，直接輸出會差 8 小時，第一則到貨通知就會標錯時間
  var out = state.step(fresh(), TARGETS, { a: { status: 'in' } }, T0);
  h.assert.ok(out.message.indexOf('08:00 偵測') >= 0, '應為台北 08:00，實際訊息：' + out.message);
});

h.test('到貨訊息必須帶連結', function () {
  // 半夜三點被叫醒、庫存可能只有個位數，訊息裡沒有連結等於叫人自己去搜尋。
  // 這條測試原本不存在，PChome 少了 url 欄位的缺陷就是從這個洞漏過去的。
  var targets = [{ id: 'a', label: 'A店・標準套裝', source: 'dji', url: 'https://example.com/p' }];
  var out = state.step(state.empty(), targets, { a: { status: 'in' } }, T0);
  h.assert.ok(out.message.indexOf('https://example.com/p') >= 0, '實際訊息：' + out.message);
});

h.test('連續抓取失敗時 state 不可每輪都變', function () {
  // failStreak 若無上限成長，state 每輪都變 → workflow 每 10 分鐘 commit 一次
  // （144 筆/天），而那正好發生在解析器壞掉、你最需要翻 git log 除錯的時候。
  var s = state.step(fresh(), TARGETS, { a: { status: 'out' } }, T0).state;
  var minute = 0;
  var i;
  for (i = 0; i < 6; i++) {
    minute += 10;
    s = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute)).state;
  }
  var before = JSON.stringify(s);
  var after = JSON.stringify(state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute + 10)).state);
  h.assert.strictEqual(before, after, 'failStreak 已達告警門檻後不應再改變 state');
});

h.test('failStreak 封頂後仍能觸發告警（24 小時冷卻到期時）', function () {
  var s = fresh();
  var minute = 0;
  var i;
  var last = null;
  for (i = 0; i < 4; i++) { minute += 10; last = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute)); s = last.state; }
  h.assert.ok(last.message, '第一次告警');
  // 24 小時後再壞一次，仍要告警
  var next = state.step(s, TARGETS, { a: { status: 'unknown' } }, at(minute + 24 * 60 + 10));
  h.assert.ok(next.message, '冷卻到期後應再次告警');
});

h.done('test-state');
