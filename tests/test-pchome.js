'use strict';

var fs = require('fs');
var path = require('path');
var h = require('./harness');
var pchome = require('../src/sources/pchome');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

h.test('補貨中判定為 out', function () {
  var r = pchome.parse(fixture('pchome-out.jsonp'), { prodId: 'DGCF6H-A900K53U9' });
  h.assert.strictEqual(r.status, 'out');
});

h.test('現貨判定為 in', function () {
  var r = pchome.parse(fixture('pchome-in.jsonp'), { prodId: 'DGCF41-A900ID91A' });
  h.assert.strictEqual(r.status, 'in');
});

h.test('未知的 ButtonType 回 unknown，不猜', function () {
  var jsonp = 'try{x([{"Id":"X-000","Price":{"P":19290},"ButtonType":"SomethingNew","SaleStatus":1,"Qty":1}]);}catch(e){}';
  h.assert.strictEqual(pchome.parse(jsonp, { prodId: 'X' }).status, 'unknown');
});

h.test('ButtonType 可買但 Qty 為 0 時不算有貨', function () {
  var jsonp = 'try{x([{"Id":"X-000","Price":{"P":19290},"ButtonType":"ForSale","SaleStatus":1,"Qty":0}]);}catch(e){}';
  h.assert.notStrictEqual(pchome.parse(jsonp, { prodId: 'X' }).status, 'in');
});

h.test('查無此商品（空陣列）回 unknown', function () {
  h.assert.strictEqual(pchome.parse('try{x([]);}catch(e){}', { prodId: 'X' }).status, 'unknown');
});

h.test('回應不是 JSONP 時回 unknown 而不是丟例外', function () {
  h.assert.strictEqual(pchome.parse('<html>503 Service Unavailable</html>', { prodId: 'X' }).status, 'unknown');
});

h.done('test-pchome');
