# dji-restock-watch

盯著 DJI Osmo Pocket 4P 標準套裝在三家通路的庫存，到貨時推播 LINE。

每 10 分鐘由 GitHub Actions 跑一次。狀態存在 `state.json`，只在狀態轉變或跨日時 commit，
所以 `git log` 就是一份到貨史。

## 設定

需要兩個 repo secrets：`LINE_CHANNEL_TOKEN`、`LINE_USER_ID`。

1. 到 https://developers.line.biz/console/ 建一個 Provider，再建一個 **Messaging API** channel
2. **Messaging API** 分頁 → `Channel access token (long-lived)` 按 **Issue** → 這是 `LINE_CHANNEL_TOKEN`
3. **Basic settings** 分頁最底 → 複製 **Your user ID**（`U` 開頭）→ 這是 `LINE_USER_ID`
4. **用手機掃 Messaging API 分頁上的 QR code，把這個官方帳號加為好友**
5. 同一頁把 **Auto-reply messages 關掉**（否則你每次回訊息它都會自動回你）
6. 兩個值填進 repo 的 Actions secrets

**第 4 步是最常見的卡關點**：沒加好友時 push 會回 403，而錯誤訊息不會告訴你原因。

容易拿錯的值：`Channel ID` 和 `Channel secret` 都用不到，但 Channel ID 長得很像 user ID。

### 設定完務必驗證一次

到 Actions 頁面手動觸發 **test-push** workflow，然後確認手機真的收到訊息。

這一步不能省：`notify.push()` 在正常運作中永遠不會被呼叫——它第一次執行的時刻就是
補貨當下，屆時才發現 token 錯或沒加好友，那則通知就永遠丟失了。

注意 LINE 的一個行為：**若你封鎖了這個官方帳號，push 仍然回 200**。所以「workflow 綠燈」
不等於「訊息送達」，一定要用手機確認。

## 本機執行

    node src/main.js --dry-run    # 真的連網抓一次，印出現況，不推播不寫檔
    sh tests/run-all.sh           # 跑全部測試，不連網

## 運作方式

- `watch` workflow 每 10 分鐘跑一次（GitHub 尖峰時段實際會延遲 5–15 分鐘）
- 缺貨→有貨時推播；持續有貨每 60 分鐘再提醒一次，同一波最多 5 次；售罄也推一則
- 抓取失敗一律降級成 `unknown`（維持前一狀態、不推播），連續 4 次才推「抓取異常」告警
- LINE 免費方案 200 則/月，超額是**發送失敗**不是扣款，所以本月推超過 180 則後只保留到貨通知

## 已知極限

10 分鐘輪詢**擋不住秒殺**。這支程式真正能贏的是「補貨後掛著幾小時沒人發現」的情況。
請同時訂閱 DJI 官方商城的到貨通知 email 當第二道保險，兩者互補。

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
