'use strict';

var MARKER = 'window.__PRELOADED_STATE__ = ';

// 從 HTML 取出 __PRELOADED_STATE__ 的 JSON。用括號配對找結尾，
// 因為這個物件後面直接接著別的 script，沒有可靠的結束標記。
function extractPreloadedState(html) {
  var at = html.indexOf(MARKER);
  if (at < 0) { return null; }

  var start = at + MARKER.length;
  if (html.charAt(start) !== '{') { return null; }

  var depth = 0;
  var inStr = false;
  var esc = false;

  for (var i = start; i < html.length; i++) {
    var c = html.charAt(i);

    if (inStr) {
      if (esc) { esc = false; }
      else if (c === '\\') { esc = true; }
      else if (c === '"') { inStr = false; }
      continue;
    }

    if (c === '"') { inStr = true; }
    else if (c === '{') { depth++; }
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch (e) {
          return null;
        }
      }
    }
  }
  return null;
}

function parse(html, target) {
  var state = extractPreloadedState(html);
  if (!state || !state.products || !Array.isArray(state.products.variants)) {
    return { status: 'unknown', reason: '找不到 __PRELOADED_STATE__.products.variants' };
  }

  var variants = state.products.variants;
  for (var i = 0; i < variants.length; i++) {
    var v = variants[i];
    // 兩個條件都不能少：
    // 1. type === 'Sku'：variants 陣列尾端混了跨售商品卡片（欄位形狀不同、沒有
    //    productId），它們帶的是「別的商品頁」的狀態且恆為 on_sale。實測
    //    「Osmo Pocket 4 標準套裝」在同一個陣列裡出現兩次，證明同名重複是常態。
    //    不濾掉的話，DJI 哪天把 4P 也放進跨售清單就會讀到一張永遠有貨的卡片 → 誤報。
    // 2. 標題完全相等，不可用 indexOf：「…標準套裝」是「…標準套裝（珠光白）」的
    //    前綴，包含比對會讓黑色 target 誤中白色 SKU，兩者狀態永遠一致。
    if (v && v.type === 'Sku' && v.title === target.skuTitle) {
      var code = v.status && v.status.code;
      if (code === 'on_sale') {
        return { status: 'in', title: v.title, price: v.price };
      }
      if (code === 'out_of_stock') {
        return { status: 'out', title: v.title, price: v.price };
      }
      return { status: 'unknown', reason: '未知的 status.code: ' + code };
    }
  }

  // 找不到 SKU 一律 unknown，絕不可回 out。
  // 這是 DJI 地區轉址的最後一道防線：若 region cookie 機制哪天失效，我們可能拿到
  // 一頁結構完整、__PRELOADED_STATE__ 一應俱全、只是沒有這台相機的美國站頁面。
  // 判 out 會把它當成「缺貨」而靜默吞掉真正的補貨；判 unknown 會累積 failStreak 並告警。
  return { status: 'unknown', reason: '找不到 SKU: ' + target.skuTitle };
}

module.exports = { parse: parse, extractPreloadedState: extractPreloadedState };
