'use strict';

// 【一次性調查用腳本，非正式監控用】
//
// 目的：確認 DJI 官網對非台灣機房 IP 的轉址行為，是「完全不提供台灣站」的硬牆，
// 還是「有公開機制可以明確要求台灣站」。
//
// 背景：probe.js 在 GitHub Actions（美國 Azure IP）上抓
// https://store.dji.com/tw/product/osmo-pocket-4p 時被轉址到
// https://store.dji.com/product/osmo-pocket-4p（丟掉了 /tw/），該頁面對
// Osmo Pocket 4P 這個 SKU 回 404（美國從未上市這台機器，本來就沒有 /us/ 站）。
//
// 本機（台灣 IP）直接對同一個 URL 發 request 時，DJI 自己回了：
//   Set-Cookie: region=TW; path=/; domain=dji.com; max-age=86400
//   Set-Cookie: lang=zh-TW; path=/; domain=dji.com; max-age=86400
// 這是站方自己核發、用來記住使用者所在地／語系的 cookie（domain 是 dji.com，
// 不是我們偽造的）。這支腳本測試：把這組 cookie 原樣帶上，能不能讓 DJI 在
// 美國機房 IP 下，依然回台灣站內容——這等同於「跟一個台灣以外的訪客一樣，
// 用網站自己的機制切換地區」，不是偽裝成台灣 IP。
//
// 每個案例最多追 5 跳轉址，並印出每一跳的狀態碼／Location／Set-Cookie，
// 最後印出：最終 URL、狀態碼、內容長度、是否含 __PRELOADED_STATE__、
// 是否含目標 SKU 標題「Osmo Pocket 4P 標準套裝」。

var https = require('https');
var zlib = require('zlib');
var urlLib = require('url');

var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
         '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
var TARGET_URL = 'https://store.dji.com/tw/product/osmo-pocket-4p';
var MAX_HOPS = 5;

function requestOnce(url, headers) {
  return new Promise(function (resolve, reject) {
    var opts = urlLib.parse(url);
    opts.headers = headers;
    var req = https.get(opts, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
      res.on('error', reject);
      res.on('aborted', function () { reject(new Error('response aborted: ' + url)); });
    });
    req.on('error', reject);
    req.setTimeout(10000, function () { req.destroy(new Error('timeout: ' + url)); });
  });
}

function decodeBody(res) {
  return new Promise(function (resolve) {
    var enc = String(res.headers['content-encoding'] || '').toLowerCase();
    var done = function (err, out) { resolve(err ? '' : out.toString('utf8')); };
    if (enc === 'gzip') { zlib.gunzip(res.body, done); }
    else if (enc === 'deflate') { zlib.inflate(res.body, function (e, out) {
      if (e) { zlib.inflateRaw(res.body, done); return; }
      done(null, out);
    }); }
    else { done(null, res.body); }
  });
}

// 手動追 redirect（不吃 src/http.js，因為要看每一跳的原始 headers）
function followChain(startUrl, headers, hopsLeft, hops) {
  hops = hops || [];
  return requestOnce(startUrl, headers).then(function (res) {
    return decodeBody(res).then(function (text) {
      hops.push({
        url: startUrl,
        status: res.status,
        location: res.headers.location || null,
        setCookie: res.headers['set-cookie'] || null
      });
      if (res.status >= 300 && res.status < 400 && res.headers.location && hopsLeft > 0) {
        return followChain(urlLib.resolve(startUrl, res.headers.location), headers, hopsLeft - 1, hops);
      }
      return { hops: hops, finalStatus: res.status, finalUrl: startUrl, finalBody: text };
    });
  });
}

var CASES = [
  {
    name: 'A: baseline（不帶 locale cookie，重現 probe.js 現況）',
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'zh-TW,zh;q=0.9',
      'Accept-Encoding': 'gzip, deflate'
    }
  },
  {
    name: 'B: 帶 DJI 自家核發的 locale cookie（region=TW; lang=zh-TW，照抄本機 200 回應的 Set-Cookie）',
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'zh-TW,zh;q=0.9',
      'Accept-Encoding': 'gzip, deflate',
      'Cookie': 'region=TW; lang=zh-TW'
    }
  },
  {
    name: 'C: 只帶 region=TW（不帶 lang），確認是不是單一 cookie 就夠',
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'zh-TW,zh;q=0.9',
      'Accept-Encoding': 'gzip, deflate',
      'Cookie': 'region=TW'
    }
  },
  {
    name: 'D: 不送 Accept-Language，確認轉址是不是看這個 header 而非 IP／cookie',
    headers: {
      'User-Agent': UA,
      'Accept-Encoding': 'gzip, deflate'
    }
  }
];

CASES.reduce(function (chain, c) {
  return chain.then(function () {
    console.log('=== ' + c.name + ' ===');
    return followChain(TARGET_URL, c.headers, MAX_HOPS).then(function (result) {
      result.hops.forEach(function (h, i) {
        var line = '  hop' + i + ': status=' + h.status + '  url=' + h.url;
        if (h.location) { line += '  Location=' + h.location; }
        if (h.setCookie) { line += '  Set-Cookie=' + JSON.stringify(h.setCookie); }
        console.log(line);
      });
      var hasPreload = result.finalBody.indexOf('__PRELOADED_STATE__') !== -1;
      var hasSku = result.finalBody.indexOf('Osmo Pocket 4P 標準套裝') !== -1;
      console.log('  最終結果: status=' + result.finalStatus + '  url=' + result.finalUrl +
                  '  bodyLength=' + result.finalBody.length +
                  '  含__PRELOADED_STATE__=' + hasPreload +
                  '  含目標SKU標題=' + hasSku);
      console.log('');
    }).catch(function (e) {
      console.log('  失敗: ' + e.message);
      console.log('');
    });
  });
}, Promise.resolve());
