'use strict';

var https = require('https');
var zlib = require('zlib');
var urlLib = require('url');

var UA = {
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
           '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  mobile: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
          '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
};

// TIMEOUT_MS 必須小於 DEADLINE_MS，否則 deadline 永遠先觸發，下面那個 socket
// 閒置逾時就成了永不執行的死碼，log 上也分不出「伺服器完全沒回應」與
// 「傳到一半停住／慢速滴水」——這兩種故障的處置方式並不一樣。
var TIMEOUT_MS = 10000;
var MAX_REDIRECTS = 3;
var RETRY_DELAY_MS = 3000;
var DEADLINE_MS = 15000;

// extraHeaders 用來覆寫／補上個別目標需要的 header（例如 DJI 的地區 cookie，
// 見下方 request() 的說明），其餘預設 header 維持不變。手寫迴圈而非
// Object.assign 純粹是跟本檔案其餘部分的寫法一致，沒有相容性考量。
function mergeHeaders(base, extra) {
  var out = {};
  var k;
  for (k in base) { if (base.hasOwnProperty(k)) { out[k] = base[k]; } }
  if (extra) {
    for (k in extra) { if (extra.hasOwnProperty(k)) { out[k] = extra[k]; } }
  }
  return out;
}

// 只宣告 gzip/deflate，不要 br：Node v10 沒有 brotliDecompress。
//
// extraHeaders（選用第四參數）：目前唯一用途是 DJI 的地區覆寫。DJI 會依請求
// 來源 IP 的地理位置，把 /tw/ 開頭的網址轉址到沒有國碼前綴的頁面，而 Osmo
// Pocket 4P 因 FCC 認證從未在美上市，於是在美國機房 IP 下轉址後 404。實測
// 帶上 DJI 自己核發的 `region=TW` cookie 即可讓它依然回台灣站內容，且與台灣
// 住宅 IP 逐位元組相同。調查過程與其他候選方案見 scripts/probe-dji-variants.js。
function request(url, ua, redirectsLeft, extraHeaders) {
  return new Promise(function (resolve, reject) {
    var opts = urlLib.parse(url);
    opts.headers = mergeHeaders({
      'User-Agent': ua,
      'Accept': 'text/html,application/json,*/*',
      'Accept-Encoding': 'gzip, deflate',
      'Accept-Language': 'zh-TW,zh;q=0.9'
    }, extraHeaders);

    var req = https.get(opts, function (res) {
      var status = res.statusCode;
      var loc = res.headers.location;

      // 只支援 https 轉址：轉址到 http:// 會以 ERR_INVALID_PROTOCOL 失敗（實測），
      // 失敗方式安全但該目標會永久抓不到，未來 debug 時不必對著 unknown 發呆。
      // extraHeaders 要跟著轉址傳下去，否則跟隨轉址後 cookie 就掉了——
      // 這正是我們要用 extraHeaders 解決的問題本身。
      if (status >= 300 && status < 400 && loc && redirectsLeft > 0) {
        res.resume();
        resolve(request(urlLib.resolve(url, loc), ua, redirectsLeft - 1, extraHeaders));
        return;
      }

      // 非 2xx（含轉址預算用完、3xx 無 Location）一律當失敗，不要把錯誤頁交給解析器。
      // 拋錯會被 main.js 降級成 unknown（維持前一狀態、不推播），這是安全方向。
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error('HTTP ' + status + ': ' + url));
        return;
      }

      var chunks = [];
      // 連線中途斷掉：v10 會照常觸發 'end'（半截 body），v20 則是 'end' 永不觸發。
      // 兩條都必須擋，否則不是安靜回傳半截頁面，就是 Promise 永遠不 settle。
      res.on('aborted', function () { reject(new Error('response aborted: ' + url)); });
      res.on('error', reject);
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        if (!res.complete) { reject(new Error('incomplete response: ' + url)); return; }
        var buf = Buffer.concat(chunks);
        var enc = String(res.headers['content-encoding'] || '').toLowerCase();
        var done = function (err, out) {
          if (err) { reject(err); return; }
          // 寫死 UTF-8，目前三個目標都是 UTF-8，若未來新增 Big5 通路要在這裡處理。
          resolve({ status: status, body: out.toString('utf8') });
        };
        if (enc === 'gzip') { zlib.gunzip(buf, done); }
        else if (enc === 'deflate') {
          zlib.inflate(buf, function (err, out) {
            if (err) { zlib.inflateRaw(buf, done); return; }   // 有些伺服器回 raw deflate
            done(null, out);
          });
        }
        else { done(null, buf); }
      });
    });

    // 總時長硬上限：setTimeout 只管 socket 閒置，擋不住慢速滴水的伺服器。
    // 注意順序：先 reject 再 destroy。對已關閉的 request 呼叫 destroy(err) 不會發出 'error'。
    var deadline = setTimeout(function () {
      reject(new Error('deadline ' + DEADLINE_MS + 'ms exceeded: ' + url));
      req.destroy();
    }, DEADLINE_MS);
    deadline.unref();

    req.setTimeout(TIMEOUT_MS, function () {
      req.destroy(new Error('timeout after ' + TIMEOUT_MS + 'ms: ' + url));
    });
    req.on('error', reject);
  });
}

function delay(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

// 失敗重試一次。連兩次失敗才算真的失敗。
// extraHeaders 是選用第三參數，不傳就是原本兩參數的呼叫方式，向後相容。
function fetchText(url, kind, extraHeaders) {
  var ua = kind === 'mobile' ? UA.mobile : UA.desktop;
  return request(url, ua, MAX_REDIRECTS, extraHeaders).catch(function (e1) {
    console.error('[http] 第一次失敗，3 秒後重試：' + url + ' -> ' + e1.message);
    return delay(RETRY_DELAY_MS).then(function () {
      return request(url, ua, MAX_REDIRECTS, extraHeaders);
    });
  });
}

// fetchText 回傳的是 { status: Number, body: String } 物件，不是字串，呼叫端要自己取 .body。
module.exports = { fetchText: fetchText, UA: UA };
