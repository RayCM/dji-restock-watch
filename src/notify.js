'use strict';

var https = require('https');

// LINE Messaging API 的 push。LINE Notify 已於 2025/03/31 終止服務，不要走回頭路。
// 免費方案每月 200 則，超額不是扣款而是發送失敗（靜默失效），額度控管在 src/state.js。
function push(token, userId, text) {
  return new Promise(function (resolve, reject) {
    var body = JSON.stringify({
      to: userId,
      messages: [{ type: 'text', text: text }]
    });

    var req = https.request({
      hostname: 'api.line.me',
      path: '/v2/bot/message/push',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': 'Bearer ' + token
      }
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var out = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode === 200) {
          resolve(out);
        } else {
          // 403 幾乎都是「還沒用手機加這個官方帳號好友」，錯誤訊息本身不會告訴你
          reject(new Error('LINE push 失敗 ' + res.statusCode + ': ' + out));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

module.exports = { push: push };
