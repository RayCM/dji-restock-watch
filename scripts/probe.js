'use strict';

// 連通性探針：對三個來源各抓一次，印出狀態碼、長度與關鍵字命中。
// 目的是確認 GitHub Actions 的機房 IP 不會被擋、不會拿到不同版本的頁面。

var fs = require('fs');
var path = require('path');
var http = require('../src/http');

var targets = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'targets.json'), 'utf8'));

function urlFor(t) {
  if (t.source === 'dji') {
    // DJI 會依請求來源 IP 的地理位置改寫轉址目的地：美國機房 IP 會被導去
    // 沒有 /tw/ 前綴的美國站，而 Osmo Pocket 4P 因 FCC 認證從未在美上市，
    // 於是 404。帶上 DJI 自己核發的 region cookie 即可明確指定台灣站，
    // 實測內容與台灣住宅 IP 逐位元組相同。詳見 scripts/probe-dji-variants.js。
    return { url: t.url, kind: 'desktop', headers: { 'Cookie': 'region=TW' } };
  }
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
  dji: ['__PRELOADED_STATE__', 'out_of_stock', 'on_sale', 'Osmo Pocket 4P 標準套裝'],
  pchome: ['ButtonType', 'SaleStatus'],
  momo: ['此為預購商品', '加入購物車']
};

// 「必須命中」關鍵字：即使 HTTP 是 200，若這些字一次都沒抓到，仍判定失敗。
// 這是防止假綠燈的關鍵防線——美國站因轉址改寫成功拿到 404 頁時，那頁本身
// 也含 __PRELOADED_STATE__（同一套前端框架渲染出來的），只看那個關鍵字會
// 誤判成通過。dji 因此改成一定要看到目標 SKU 標題本身，見
// scripts/probe-dji-variants.js 的調查（案例 A／D：200→302→404，
// __PRELOADED_STATE__ 命中但 SKU 標題命中 0 次）。
var REQUIRED_MARKERS = {
  dji: ['Osmo Pocket 4P 標準套裝']
};

// 同一個 URL 只抓一次
var seen = {};
var jobs = [];
targets.forEach(function (t) {
  var u = urlFor(t);
  if (seen[u.url]) { return; }
  seen[u.url] = true;
  jobs.push({ source: t.source, url: u.url, kind: u.kind, headers: u.headers, optional: false });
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
    return http.fetchText(job.url, job.kind, job.headers).then(function (res) {
      var hitCounts = {};
      var hits = MARKERS[job.source].map(function (m) {
        var count = res.body.split(m).length - 1;
        hitCounts[m] = count;
        return m + '=' + count;
      }).join(' ');
      console.log((job.optional ? '[選用] ' : '') + job.source + '  http=' + res.status +
                  '  ' + res.body.length + ' bytes  ' + hits);
      if (res.status !== 200 && !job.optional) { failed = true; }
      // 必須命中檢查：200 不代表內容是對的，見上方 REQUIRED_MARKERS 的註解。
      if (!job.optional) {
        (REQUIRED_MARKERS[job.source] || []).forEach(function (m) {
          // 用 !> 0 而不是 === 0：若某個必須命中的關鍵字忘了加進 MARKERS，
          // hitCounts[m] 會是 undefined，用 === 0 比對會靜靜放行，防線就形同虛設。
          if (!(hitCounts[m] > 0)) {
            console.log('  [必須命中檢查失敗] ' + job.source + ' 抓到 HTTP 200，' +
                        '但關鍵字「' + m + '」命中 0 次，判定失敗');
            failed = true;
          }
        });
      }
    }).catch(function (e) {
      console.log((job.optional ? '[選用] ' : '') + job.source + '  失敗: ' + e.message);
      if (!job.optional) { failed = true; }
    });
  });
}, Promise.resolve()).then(function () {
  process.exit(failed ? 1 : 0);
});
