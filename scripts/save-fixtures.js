'use strict';

// 一次性工具：把三家的真實回應存成 fixture。
// DJI 那一頁同時含 out_of_stock 與 on_sale 的 SKU，一份就夠測兩條分支。

var fs = require('fs');
var path = require('path');
var http = require('../src/http');

var DIR = path.join(__dirname, '..', 'tests', 'fixtures');

var JOBS = [
  { file: 'dji-product.html', kind: 'desktop',
    url: 'https://store.dji.com/tw/product/osmo-pocket-4p' },
  { file: 'pchome-out.jsonp', kind: 'desktop',
    url: 'https://ecapi.pchome.com.tw/ecshop/prodapi/v2/prod/button&id=DGCF6H-A900K53U9&fields=Id,Price,ButtonType,SaleStatus,Qty&_callback=x' },
  // 有貨態：用現貨的 Osmo Pocket 3 問出 ButtonType 的真值
  { file: 'pchome-in.jsonp', kind: 'desktop',
    url: 'https://ecapi.pchome.com.tw/ecshop/prodapi/v2/prod/button&id=DGCF41-A900ID91A&fields=Id,Price,ButtonType,SaleStatus,Qty&_callback=x' }
];

// momo 的兩份 fixture 要用實際的 i_code，以環境變數指定。
//
// 2026-08-18 實際用的是：
//   MOMO_OUT_ICODE=15415427  【SONY】預購09/04上市★PS5 鬼武者 Way of the Sword
//   MOMO_IN_ICODE=2664549    【五月花】輕柔抽取式衛生紙(110抽x12包x6串)
//
// ⚠️ 15415427 是預購商品，2026/09/04 出貨後會轉為現貨頁。過期後重跑會拿到一份
// 「看起來仍是 fixture、實際上已是有貨態」的頁面覆蓋掉正確的 out fixture，而且
// 不會有任何錯誤訊息提示你。屆時請另外找一個仍在預購中的商品（搜尋「預購」，
// 挑標題有明確上市日期的），並確認該頁含完整字串「此為預購商品」。
//
// 注意 momo 的判定不能用裸字「預購」——每一頁的配送條款樣板都有「※若為預購商品…」，
// 詳見 src/sources/momo.js 的註解與 tests/test-momo.js 的反證測試。
var momoOut = process.env.MOMO_OUT_ICODE;
var momoIn = process.env.MOMO_IN_ICODE;
if (momoOut) {
  JOBS.push({ file: 'momo-out.html', kind: 'mobile',
    url: 'https://m.momoshop.com.tw/goods.momo?i_code=' + momoOut });
}
if (momoIn) {
  JOBS.push({ file: 'momo-in.html', kind: 'mobile',
    url: 'https://m.momoshop.com.tw/goods.momo?i_code=' + momoIn });
}

JOBS.reduce(function (chain, job) {
  return chain.then(function () {
    return http.fetchText(job.url, job.kind).then(function (res) {
      fs.writeFileSync(path.join(DIR, job.file), res.body);
      console.log(job.file + '  http=' + res.status + '  ' + res.body.length + ' bytes');
    });
  });
}, Promise.resolve()).catch(function (e) {
  console.error(e);
  process.exit(1);
});
