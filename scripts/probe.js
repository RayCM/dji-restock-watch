'use strict';

// 連通性探針：對三個來源各抓一次，印出狀態碼、長度與關鍵字命中。
// 目的是確認 GitHub Actions 的機房 IP 不會被擋、不會拿到不同版本的頁面。

var fs = require('fs');
var path = require('path');
var http = require('../src/http');

var targets = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'targets.json'), 'utf8'));

function urlFor(t) {
  if (t.source === 'dji') { return { url: t.url, kind: 'desktop' }; }
  if (t.source === 'pchome') {
    return {
      url: 'https://ecapi.pchome.com.tw/ecshop/prodapi/v2/prod/button&id=' + t.prodId +
           '&fields=Id,Price,ButtonType,SaleStatus,Qty&_callback=x',
      kind: 'desktop'
    };
  }
  return { url: 'https://m.momoshop.com.tw/goods.momo?i_code=' + t.iCode, kind: 'mobile' };
}

var MARKERS = {
  dji: ['__PRELOADED_STATE__', 'out_of_stock', 'on_sale'],
  pchome: ['ButtonType', 'SaleStatus'],
  momo: ['此為預購商品', '加入購物車']
};

// 同一個 URL 只抓一次
var seen = {};
var jobs = [];
targets.forEach(function (t) {
  var u = urlFor(t);
  if (seen[u.url]) { return; }
  seen[u.url] = true;
  jobs.push({ source: t.source, url: u.url, kind: u.kind, optional: false });
});

// momo 目前不在 targets.json 裡（只有黃牛價的組合包，見 README），但解析器已備妥。
// 這裡多抓一次純粹是為了知道 GitHub 的美國機房 IP 能不能抓到 momo（它有 Akamai 前置）。
// 失敗不影響本探針的成敗判定，只是資訊——省掉日後想啟用 momo 時再跑一次這個關卡。
jobs.push({
  source: 'momo',
  url: 'https://m.momoshop.com.tw/goods.momo?i_code=15508707',
  kind: 'mobile',
  optional: true
});

var failed = false;

jobs.reduce(function (chain, job) {
  return chain.then(function () {
    // 注意：src/http.js 對非 2xx 一律 reject，所以 403／503 會走下面的 catch，
    // 而不是以 res.status 回來——這正是我們要在 CI 上看到的訊號。
    return http.fetchText(job.url, job.kind).then(function (res) {
      var hits = MARKERS[job.source].map(function (m) {
        return m + '=' + (res.body.split(m).length - 1);
      }).join(' ');
      console.log((job.optional ? '[選用] ' : '') + job.source + '  http=' + res.status +
                  '  ' + res.body.length + ' bytes  ' + hits);
      if (res.status !== 200 && !job.optional) { failed = true; }
    }).catch(function (e) {
      console.log((job.optional ? '[選用] ' : '') + job.source + '  失敗: ' + e.message);
      if (!job.optional) { failed = true; }
    });
  });
}, Promise.resolve()).then(function () {
  process.exit(failed ? 1 : 0);
});
