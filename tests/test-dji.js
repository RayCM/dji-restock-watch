'use strict';

var fs = require('fs');
var path = require('path');
var h = require('./harness');
var dji = require('../src/sources/dji');

var html = fs.readFileSync(path.join(__dirname, 'fixtures', 'dji-product.html'), 'utf8');

h.test('缺貨的 SKU 判定為 out', function () {
  var r = dji.parse(html, { skuTitle: 'Osmo Pocket 4P 標準套裝' });
  h.assert.strictEqual(r.status, 'out');
  h.assert.strictEqual(r.price, 19290);
});

h.test('珠光白同樣判定為 out', function () {
  var r = dji.parse(html, { skuTitle: 'Osmo Pocket 4P 標準套裝（珠光白）' });
  h.assert.strictEqual(r.status, 'out');
});

h.test('有貨的 SKU 判定為 in', function () {
  // 同一份頁面裡的現貨商品，用來釘住 on_sale 這條分支——
  // 目標商品從缺貨那天起就沒有 in 過，不靠它這條分支永遠沒被測過。
  var r = dji.parse(html, { skuTitle: 'DJI Mic 3 發射器' });
  h.assert.strictEqual(r.status, 'in');
});

h.test('標題比對必須完全相等，不可用包含', function () {
  // 「Osmo Pocket 4P 標準套裝」是「Osmo Pocket 4P 標準套裝（珠光白）」的前綴。
  // 若用 indexOf 比對，黑色 target 會誤中白色 SKU，兩者狀態永遠一致，等於白監控一個。
  var black = dji.parse(html, { skuTitle: 'Osmo Pocket 4P 標準套裝' });
  h.assert.strictEqual(black.title, 'Osmo Pocket 4P 標準套裝');
});

h.test('未知的 status.code 回 unknown', function () {
  // not_sale 是 fixture 裡真實存在的第三種狀態（DJI 65W 便攜充電器）
  var r = dji.parse(html, { skuTitle: 'DJI 65W 便攜充電器' });
  h.assert.strictEqual(r.status, 'unknown');
});

h.test('找不到 SKU 時回 unknown，不可回 out', function () {
  // 這是 DJI 地區轉址的最後防線：若 region cookie 失效而拿到美國站頁面，
  // 它同樣含 __PRELOADED_STATE__，只是沒有這台相機。判 out 會靜默吞掉真正的補貨。
  var r = dji.parse(html, { skuTitle: '這個 SKU 不存在' });
  h.assert.strictEqual(r.status, 'unknown');
});

h.test('頁面沒有 __PRELOADED_STATE__ 時回 unknown', function () {
  var r = dji.parse('<html><body>維護中</body></html>', { skuTitle: 'Osmo Pocket 4P 標準套裝' });
  h.assert.strictEqual(r.status, 'unknown');
});

h.test('JSON 壞掉時回 unknown 而不是丟例外', function () {
  var r = dji.parse('window.__PRELOADED_STATE__ = {"products":{oops}', { skuTitle: 'x' });
  h.assert.strictEqual(r.status, 'unknown');
});

h.done('test-dji');
