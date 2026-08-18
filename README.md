# dji-restock-watch

盯著 DJI Osmo Pocket 4P 標準套裝在三家通路的庫存，到貨時推播 LINE。

每 10 分鐘由 GitHub Actions 跑一次。狀態存在 `state.json`，只在狀態轉變或跨日時 commit，
所以 `git log` 就是一份到貨史。

## 設定

需要兩個 repo secrets：`LINE_CHANNEL_TOKEN`、`LINE_USER_ID`。取得方式見下方。

## 本機執行

    node src/main.js --dry-run    # 真的連網抓一次，印出現況，不推播不寫檔
    sh tests/run-all.sh           # 跑全部測試，不連網

## 停用

買到之後到 Actions 頁面停用 watch workflow，或把 `targets.json` 清空。

## 監控目標備註

- `momo-std`：momo 上找不到純「標準套裝」賣場，實測（2026-08-18）只有 DJI 官方賣的
  組合包（`i_code=15508707`，標題「Osmo Pocket 4P 標準套裝+收納包+保護殼+鋼化貼*3組入+防丟手繩」），
  **價格與官方標準套裝不同**（含配件加價），僅供監控「有貨／缺貨」轉變參考，購買前請自行核對售價與內容物。
