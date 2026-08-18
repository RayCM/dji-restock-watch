'use strict';

// 一次性工具：從 momo 搜尋頁撈候選 i_code，逐一開商品頁印出標題。
// 用法：node scripts/find-momo-icode.js "OSMO POCKET 4P 標準套裝"

var http = require('../src/http');

var keyword = process.argv[2] || 'OSMO POCKET 4P 標準套裝';
var searchUrl = 'https://www.momoshop.com.tw/search/' +
  encodeURIComponent(keyword) + '?viewport=desktop';

http.fetchText(searchUrl, 'desktop').then(function (res) {
  var codes = {};
  var re = /i_code=(\d+)/g;
  var m;
  while ((m = re.exec(res.body)) !== null) { codes[m[1]] = true; }
  var list = Object.keys(codes);
  console.log('候選 ' + list.length + ' 筆：' + list.join(' '));
  return list.reduce(function (chain, code) {
    return chain.then(function () {
      return http.fetchText('https://m.momoshop.com.tw/goods.momo?i_code=' + code, 'mobile')
        .then(function (page) {
          var t = page.body.match(/<title>([^<]*)/);
          console.log(code + '  ' + (t ? t[1].slice(0, 70) : '(無標題)'));
        })
        .catch(function (e) { console.log(code + '  抓取失敗: ' + e.message); });
    });
  }, Promise.resolve());
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});
