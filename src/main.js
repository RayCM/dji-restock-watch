'use strict';

var fs = require('fs');
var path = require('path');
var http = require('./http');
var state = require('./state');
var notify = require('./notify');

var ROOT = path.join(__dirname, '..');
var TARGETS_PATH = path.join(ROOT, 'targets.json');
var STATE_PATH = path.join(ROOT, 'state.json');
var COMMIT_MSG_PATH = path.join(ROOT, '.commit-msg.txt');

var dryRun = process.argv.indexOf('--dry-run') >= 0;

// --test-push：只送一則測試訊息就結束。
// LINE 推播是整支程式唯一在正常運作中永遠不會被執行的路徑——它第一次跑的時刻
// 就是補貨當下，屆時才發現 token 填錯或忘了加官方帳號好友（403），通知就丟了。
// 上線前務必用這個旗標實際收到一則訊息，否則這支程式不能算能用。
if (process.argv.indexOf('--test-push') >= 0) {
  var testToken = process.env.LINE_CHANNEL_TOKEN;
  var testUserId = process.env.LINE_USER_ID;
  if (!testToken || !testUserId) {
    console.error('缺少 LINE_CHANNEL_TOKEN 或 LINE_USER_ID');
    process.exit(1);
  }
  require('./notify').push(testToken, testUserId,
    '✅ dji-restock-watch 推播測試。收到這則代表 token、user id、好友關係都正確。')
    .then(function () { console.log('推播測試成功，請確認手機收到訊息'); })
    .catch(function (e) {
      // 403 幾乎都是「還沒用手機把這個官方帳號加為好友」
      console.error(e.message);
      process.exit(1);
    });
  return;
}

var PARSERS = {
  dji: require('./sources/dji'),
  pchome: require('./sources/pchome'),
  momo: require('./sources/momo')
};

function urlFor(t) {
  if (t.source === 'dji') {
    // 這個 cookie 不能省。DJI 會依請求來源 IP 的地理位置改寫轉址目的地：
    // GitHub Actions 的美國機房 IP 會被導去沒有 /tw/ 前綴的美國站，而 Osmo Pocket 4P
    // 因 FCC 認證從未在美上市，於是 404——2026-08-18 的 CI 連通性探針實際踩到過。
    // region 是 DJI 自己核發的 cookie（它另外用 ip_region 追蹤偵測到的位置，兩者分開），
    // 帶上它等同於明確指定台灣店，實測內容與台灣住宅 IP 逐位元組相同。
    // 詳見 scripts/probe-dji-variants.js 的調查結果。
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

var targets = JSON.parse(fs.readFileSync(TARGETS_PATH, 'utf8'));
var prev = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));

// 同一個 URL 只抓一次（DJI 一頁同時含黑白兩個 SKU）
var byUrl = {};
targets.forEach(function (t) {
  var u = urlFor(t);
  if (!byUrl[u.url]) { byUrl[u.url] = { kind: u.kind, headers: u.headers, targets: [] }; }
  byUrl[u.url].targets.push(t);
});

var results = {};

// 幾個目標是幾個不同網站，並行抓取不算失禮，而且能把最壞情況的總時長
// 從「所有目標相加」壓成「最慢的那一個」，避免逼近 10 分鐘的排程間隔。
Promise.all(Object.keys(byUrl).map(function (url) {
  var job = byUrl[url];
  return http.fetchText(url, job.kind, job.headers).then(function (res) {
    job.targets.forEach(function (t) {
      results[t.id] = PARSERS[t.source].parse(res.body, t);
    });
  }).catch(function (e) {
    // 抓取失敗降級成 unknown：維持前一狀態、不推播、failStreak + 1。
    // 絕不可當成缺貨，那會把真正的補貨靜默吞掉。
    job.targets.forEach(function (t) {
      results[t.id] = { status: 'unknown', reason: '抓取失敗: ' + e.message };
    });
  });
})).then(function () {
  targets.forEach(function (t) {
    var r = results[t.id];
    console.log(t.id + '  ' + r.status + (r.reason ? '  (' + r.reason + ')' : '') +
                (r.price ? '  NT$' + r.price : ''));
  });

  var out = state.step(prev, targets, results, new Date());

  if (dryRun) {
    console.log('--- dry-run，不推播不寫檔 ---');
    console.log(out.message === null ? '(本輪無推播)' : out.message);
    return null;
  }

  fs.writeFileSync(STATE_PATH, JSON.stringify(out.state, null, 2) + '\n');

  var changed = targets.filter(function (t) {
    var before = prev.targets[t.id];
    var after = out.state.targets[t.id];
    return (before ? before.status : 'unknown') !== after.status;
  }).map(function (t) {
    return t.id + ' ' + (prev.targets[t.id] ? prev.targets[t.id].status : 'unknown') +
           '→' + out.state.targets[t.id].status;
  });

  fs.writeFileSync(COMMIT_MSG_PATH,
    changed.length ? 'state: ' + changed.join(', ') + '\n'
                   : 'state: 每日保活 ' + out.state.lastRunDate + '\n');

  if (out.message === null) {
    console.log('(本輪無推播)');
    return null;
  }

  console.log('推播內容：\n' + out.message);
  var token = process.env.LINE_CHANNEL_TOKEN;
  var userId = process.env.LINE_USER_ID;
  if (!token || !userId) {
    throw new Error('缺少 LINE_CHANNEL_TOKEN 或 LINE_USER_ID');
  }
  return notify.push(token, userId, out.message);
}).catch(function (e) {
  // 推播管道自己壞掉時，它無法通知你它壞了。
  // 讓 job 失敗，換到 GitHub 的排程失敗通知信，這是唯一的頻外告警管道。
  console.error(e.message);
  process.exit(1);
});
