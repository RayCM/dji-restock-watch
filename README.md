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

## 為什麼沒有監控 momo

momo 上沒有純「Osmo Pocket 4P 標準套裝」的賣場。實測（2026-08-18，七組以上關鍵字交叉比對）
momo 全站【DJI】開頭的 4P 賣場只有三個，且全部是主機＋配件的組合包：

- `15508707` 標準套裝＋收納包＋保護殼＋鋼化貼＊3＋防丟手繩（公司貨）
- `15582981`／`15582982` Vlog 套裝組合包

組合包的價格高於官方標準套裝定價 NT$19,290，多出來的是配件錢，不是我們要買的東西，
因此不列入監控——盯它只會在半夜把人叫醒去買不想買的東西。

若之後 momo 上出現純標準套裝賣場，重跑一次掃描工具找出編號即可加回：

    node scripts/find-momo-icode.js "Osmo Pocket 4P 標準套裝"

然後在 `targets.json` 加一筆 `{ "id": "momo-std", "source": "momo", "label": "momo・標準套裝", "iCode": "<編號>" }`。
