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
