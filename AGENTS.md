# flight-watcher

每天用 GitHub Actions 查一次機票價格，明顯比平常便宜時寄 Email 通知。TypeScript，以 `tsx` 執行。判斷規則、設定欄位、額度算法與程式結構見 `README.md`。

## 指令（Node.js 22）

- 安裝：`npm install`
- 測試與型別檢查：`npm test`、`npm run typecheck`
- 用假資料試跑：`npm run watch:mock`
- 真的查價：`npm run watch`（會用掉 API 額度）
- 寄測試信：`npm run test-email`（會真的寄信）

## 環境變數（只寫名稱，值放在 GitHub Secrets／Variables 或本機環境）

- 查價：`SERPAPI_KEY` 或 `SEARCHAPI_KEY`，選填 `FLIGHT_PROVIDER`
- 寄信：`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASS`，選填 `ALERT_TO`、`ALERT_FROM`
- 其他：`FLIGHT_WATCHES_JSON`（取代 `watches.json`）、`FLIGHT_WATCHER_ENABLED`（設成 `true` 才會定時執行）

## 限制與慣例

- 價格歷史在 `flight-watcher-data` 分支，不要刪除或改寫。
- `watches.json` 是公開的範例；真實的旅行計畫只放 `FLIGHT_WATCHES_JSON`。
- 改航線的 `id` 等於重新累積歷史。
- 只重試暫時性錯誤，每條航線每次執行最多送出 3 次；key 錯誤和 429 不重試。
- 開分支、開 PR，CI 通過後再合併。Commit 訊息用英文，README 用繁體中文。
- 瀏覽器版是另一個 repo：`flight-watcher-extension`。

## 交接規則（所有 AI 工具共用）

- 開工前先讀 `HANDOFF.md`（目前進度），並對照 git 狀態與程式碼；不一致時以實際狀況為準，並修正文件。沒有這個檔案就建立一份。
- 收工或 commit 前更新 `HANDOFF.md`：只留現況，沒驗證過的事項標明「未驗證」。
- 指令、架構或慣例有變時，更新本檔。本檔是共用規範的唯一來源；`CLAUDE.md` 只匯入本檔，並放 Claude 專用的內容。
- 不可寫入密鑰、密碼、Token 或個資。
- 這個 repo 是公開的：`HANDOFF.md` 已列入 `.gitignore`，只留在本機，不要 commit。
