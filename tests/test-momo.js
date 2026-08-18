'use strict';

var fs = require('fs');
var path = require('path');
var h = require('./harness');
var momo = require('../src/sources/momo');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

h.test('預購商品判定為 out', function () {
  h.assert.strictEqual(momo.parse(fixture('momo-out.html'), {}).status, 'out');
});

h.test('現貨商品判定為 in', function () {
  h.assert.strictEqual(momo.parse(fixture('momo-in.html'), {}).status, 'in');
});

h.test('現貨頁不可被配送條款樣板誤判為缺貨', function () {
  // 本解析器存在的核心風險：momo 每一頁都有「※若為預購商品，以下單日網頁公告之
  // 配送日期…」的樣板文字。實測 momo-in.html（確定是現貨的衛生紙）含「為預購商品」
  // 1 次、裸字「預購」1 次——用那兩種簡化規則會把所有商品都判成缺貨。
  var html = fixture('momo-in.html');
  h.assert.ok(html.indexOf('為預購商品') >= 0, 'fixture 前提：現貨頁確實含「為預購商品」');
  h.assert.strictEqual(momo.parse(html, {}).status, 'in');
});

h.test('只比對完整字串「此為預購商品」', function () {
  var html = '<div>※若為預購商品，以下單日網頁公告之配送日期為準</div><button>加入購物車</button>';
  h.assert.strictEqual(momo.parse(html, {}).status, 'in');
});

h.test('預購標記優先於購買按鈕', function () {
  // 預購商品同樣可以加入購物車，兩者會同時出現在頁面上，順序不可顛倒。
  var html = '<div>此為預購商品，訂單確認後，預計 2026/09/04出貨</div><button>加入購物車</button>';
  h.assert.strictEqual(momo.parse(html, {}).status, 'out');
});

h.test('兩種標記都沒有時回 unknown，不可回 out', function () {
  h.assert.strictEqual(momo.parse('<html><body>系統忙碌中</body></html>', {}).status, 'unknown');
});

h.done('test-momo');
