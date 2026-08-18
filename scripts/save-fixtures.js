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

// momo 的兩份 fixture 要用實際的 i_code，在 Step 2 以參數指定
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
