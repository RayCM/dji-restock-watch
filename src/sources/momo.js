'use strict';

// 判定依據全部來自 2026-08-18 對真實頁面的實測。改動前請先讀 tests/fixtures/momo-*.html
// 與 tests/test-momo.js 裡的反證測試。
//
// 必須比對「完整」字串「此為預購商品」，不可簡化成「為預購商品」或裸字「預購」：
// 每一個 momo 商品頁的配送條款樣板都有「※若為預購商品，以下單日網頁公告之配送日期…」，
// 簡化規則會在現貨頁上命中，把所有商品都判成缺貨（已用現貨 fixture 反證）。
//
// 另外兩個看似可用、實測無效的訊號，不要再走回頭路：
//   - <meta name="product:availability">：四個預購樣本全部回報 in stock
//   - 購買按鈕的 HTML：現貨頁與預購頁的主要 CTA 條逐字元相同
var PREORDER_MARK = '此為預購商品';
var BUY_MARK = '加入購物車';

function parse(html, target) {
  // 順序有意義：預購商品同樣可以加入購物車，兩個標記會同時出現。
  if (html.indexOf(PREORDER_MARK) >= 0) {
    return { status: 'out', mark: PREORDER_MARK };
  }
  if (html.indexOf(BUY_MARK) >= 0) {
    return { status: 'in' };
  }
  // 「真正售完」的 momo 頁面目前找不到樣本，所以不假裝知道它長什麼樣。
  // unknown 會維持前一狀態、不推播、failStreak + 1，連續 4 次才告警——
  // 比起用零樣本猜出來的規則判 out（那會把真正的補貨永久靜默吃掉）安全得多。
  return { status: 'unknown', reason: '頁面沒有預購標記也沒有購買按鈕' };
}

module.exports = { parse: parse };
