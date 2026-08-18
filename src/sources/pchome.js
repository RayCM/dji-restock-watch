'use strict';

// 實測真值（2026-08-18）：
//   缺貨 {"ButtonType":"OrderRefill","SaleStatus":0,"Qty":0}
//   有貨 {"ButtonType":"ForSale","SaleStatus":1,"Qty":1}（以現貨 Pocket 3 問出）
var BUYABLE = ['ForSale'];
var UNAVAILABLE = ['OrderRefill', 'NotReady', 'SoldOut', 'Notify'];

function parse(jsonp, target) {
  var open = jsonp.indexOf('[');
  var close = jsonp.lastIndexOf(']');
  if (open < 0 || close < open) {
    return { status: 'unknown', reason: '回應不是 JSONP' };
  }

  var rows;
  try {
    rows = JSON.parse(jsonp.slice(open, close + 1));
  } catch (e) {
    return { status: 'unknown', reason: 'JSON 解析失敗' };
  }

  if (!rows.length) {
    return { status: 'unknown', reason: '查無商品: ' + target.prodId };
  }

  var row = rows[0];
  var price = row.Price ? row.Price.P : null;
  var bt = row.ButtonType;

  if (BUYABLE.indexOf(bt) >= 0 && row.SaleStatus === 1 && row.Qty > 0) {
    return { status: 'in', price: price };
  }
  if (UNAVAILABLE.indexOf(bt) >= 0) {
    return { status: 'out', price: price };
  }
  // 沒看過的值一律 unknown。猜錯的代價是到貨當天靜音，寧可讓 failStreak 告警叫我。
  return { status: 'unknown', reason: '未知的 ButtonType: ' + bt };
}

module.exports = { parse: parse };
