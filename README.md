# flight-watcher — 機票好價通知

每天自動查一次機票價格，把歷史價格存起來；票價明顯比平常便宜時寄 Email 通知你。
靈感來自「用 MCP 串 Google Flights，低於年均 2 個標準差就通知」的做法，但改成不用 AI、不花 token 的排程程式。

```
GitHub Actions（每天 08:00）
  → SerpApi（備用：SearchApi.io；Google Flights 搜尋結果）查每條航線最低價
  → 寫進 flight-watcher-data 分支的 prices.jsonl
  → 跟近 90 天的價格比較
  → 夠便宜就寄 Email，並在 Actions 執行頁面顯示一張價格表
```

## 判斷規則

| 情況 | 什麼時候通知 |
|------|------|
| 歷史資料還不夠（少於 `minSamples` 筆，預設 14 筆 ≈ 兩週） | Google Flights 自己判定這個價格是「低價」 |
| 資料足夠，`rule.type: "percentile"`（預設） | 價格 ≤ 近 `lookbackDays` 天的第 `percentile` 百分位（預設第 10 百分位） |
| 資料足夠，`rule.type: "stddev"` | 價格 ≤ 平均 − `k` 個標準差（原文的做法，`k: 2`） |

- 為什麼預設用百分位？機票價格不是常態分布，「平均 − 2 個標準差」在常態下只有約 2% 的機率出現，實際上可能整季都不會觸發。
- 不會重複轟炸：同一條航線通知過後，只有價格**再更低**，或距離上次通知已超過 `realertAfterDays` 天（預設 7 天），才會再寄。
- 只有在 Email 真的寄出後才記錄「已通知」；沒設定 SMTP 時，通知內容只會印在執行紀錄裡。

## 設定航線

編輯 [`watches.json`](watches.json)，或者把同樣格式的 JSON 放在 repo 變數 `FLIGHT_WATCHES_JSON`（設定後會取代 `watches.json`）。
**這個 repo 是公開的**：不想讓別人看到你的旅行計畫，就用 repo 變數。

```json
{
  "currency": "TWD",
  "lookbackDays": 90,
  "minSamples": 14,
  "rule": { "type": "percentile", "percentile": 10 },
  "realertAfterDays": 7,
  "maxSearchesPerRun": 6,
  "watches": [
    { "id": "tpe-tyo-2027-03", "label": "台北 ⇄ 東京", "from": "TPE", "to": "NRT,HND",
      "outbound": "2027-03-19", "return": "2027-03-24" },
    { "id": "tpe-osa-2027-03", "label": "台北 → 大阪（單程）", "from": "TPE", "to": "KIX",
      "outbound": "2027-03-19" }
  ]
}
```

| 欄位 | 說明 |
|------|------|
| `id` | 小寫英數與 `-`，是價格歷史的鍵值；改了就等於重新開始累積 |
| `from` / `to` | IATA 機場代碼，多個機場用逗號分隔（`NRT,HND`） |
| `outbound` / `return` | `YYYY-MM-DD`；不填 `return` 就是單程。出發日過了會自動跳過 |
| `maxSearchesPerRun` | 每次執行最多查幾條航線，保護 API 額度 |

想比較「台北出 / 高雄回」這類組合，就各建一條 watch。

## 價格來源

兩家都是讀 Google Flights 的搜尋結果（Google Flights 沒有官方 API），擇一即可：

| 來源 | Secret | 說明 |
|------|------|------|
| [SerpApi](https://serpapi.com/)（預設） | `SERPAPI_KEY` | 免費方案每月 250 次（以官網為準）；回應裡附 Google Flights 連結 |
| [SearchApi.io](https://www.searchapi.io/) | `SEARCHAPI_KEY` | 備用；API key 放在 HTTP header 傳送，不會出現在網址裡 |

預設 `auto`：有 `SERPAPI_KEY` 就用 SerpApi，否則用 SearchApi.io。查價失敗時不會自動換另一家。想固定用某一家，把 repo 變數 `FLIGHT_PROVIDER` 設成 `serpapi` 或 `searchapi`；本機可用 `--provider=searchapi`。
兩家拿到的是同一份 Google Flights 資料，中途換來源不影響已累積的價格歷史。

### 額度怎麼算

每條航線每次執行送出 1 次搜尋。每天 1 次 × 30 天 = **每條航線每月約 30 次**。
遇到暫時性錯誤（連線失敗、逾時、伺服器錯誤、SearchApi.io 偶發的「不認得機場代碼」）會自動重試，每條航線每次執行最多送出 3 次；key 錯誤或額度用完（429）不會重試。
兩家的免費方案每月額度都有限（以官網為準），航線多的話請降低頻率（改 workflow 的 `cron`）或升級方案。

## 啟用步驟

1. 到 [SerpApi](https://serpapi.com/)（或 [SearchApi.io](https://www.searchapi.io/)）註冊並取得 API key。
2. 準備寄信用的 SMTP。用 Gmail 的話：帳號開啟兩步驟驗證 → 建立「應用程式密碼」，`SMTP_HOST=smtp.gmail.com`、`SMTP_PORT=465`。
3. GitHub repo → Settings → Secrets and variables → Actions：

   | 類型 | 名稱 | 內容 |
   |------|------|------|
   | Secret | `SERPAPI_KEY` 或 `SEARCHAPI_KEY` | 價格來源的 API key（擇一） |
   | Secret | `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | 寄信伺服器與帳密（Gmail 用應用程式密碼） |
   | Secret | `ALERT_TO` | 選填，收通知的 Email，預設寄給 `SMTP_USER` 自己 |
   | Secret | `ALERT_FROM` | 選填，寄件人，預設同 `SMTP_USER` |
   | Variable | `FLIGHT_WATCHES_JSON` | 選填，取代 `watches.json` |
   | Variable | `FLIGHT_PROVIDER` | 選填，`serpapi` / `searchapi`，預設 `auto` |
   | Variable | `FLIGHT_WATCHER_ENABLED` | 設成 `true` 才會開始定時執行 |

4. Actions → **Flight watcher** → Run workflow：先選 `mock` 試跑（假資料、不扣額度、不寫入歷史），再選 `auto` 跑一次真的。
   勾選 **test_email** 只會寄一封測試信，用來確認 SMTP 設定（不查價、不扣額度）：
   `gh workflow run watch.yml -R Cindragon/flight-watcher -f test_email=true`
5. 每次執行的價格表會出現在該次 run 的 Summary 頁面；價格歷史在 `flight-watcher-data` 分支。

> GitHub 對長時間沒有活動的 repo 會自動停用排程 workflow，收到 GitHub 通知時到 Actions 頁面重新啟用即可。

## 本機執行

```bash
git clone https://github.com/Cindragon/flight-watcher.git
cd flight-watcher
npm install
npm run watch:mock        # 假資料，資料寫到 ./data（已加入 .gitignore）
npm run test-email        # 用 SMTP_* 環境變數寄一封測試信
SERPAPI_KEY=... npm run watch     # 或 SEARCHAPI_KEY=...
npm test
npm run typecheck
```

## 程式結構

```
flight-watcher/
├── watches.json            # 航線與規則設定（範例）
├── src/
│   ├── index.ts            # 主流程：查價 → 存檔 → 判斷 → 通知
│   ├── config.ts           # 讀取與驗證設定（FLIGHT_WATCHES_JSON 優先）
│   ├── stats.ts            # 平均、標準差、百分位、是否通知
│   ├── retry.ts            # 暫時性錯誤的重試（指數退避 + 隨機抖動）
│   ├── store.ts            # prices.jsonl / alerts.json 讀寫
│   ├── notify.ts           # Email 內容、SMTP 寄送、Actions Summary 表格
│   ├── test-email.ts       # 寄測試信（test_email 選項）
│   └── providers/
│       ├── index.ts        # 依設定或已設定的 key 選擇價格來源
│       ├── http.ts         # 共用的 HTTP 請求：逾時、連線錯誤、回應格式
│       ├── searchapi.ts    # SearchApi.io Google Flights
│       ├── serpapi.ts      # SerpApi Google Flights
│       └── mock.ts         # 模擬票價（測試用）
├── test/                   # vitest
└── .github/workflows/
    ├── watch.yml           # 每天查價一次（Flight watcher）
    └── ci.yml              # typecheck + 測試
```

票價隨時會變，通知只是提醒，實際價格請以訂票網站為準。
