# Money 記帳 — v1.2.0

只記錄日圓（JPY）支出，無收入、無登入、無第三方 API、無廣告或分析工具。首次使用沒有示範記帳資料。

## 1. 部署到 iPhone（GitHub Pages，免費方案）

1. 使用自己的 GitHub 帳號（建議個人帳號，而非公司帳號）登入 https://github.com/ 。
2. 建立 Public repository，名稱例如 `mini-expenses`。初始化 README，或直接上傳檔案。
3. 將本 ZIP 解壓縮。把本資料夾內的所有網站檔案（`index.html`、`app.js`、`styles.css`、`sw.js`、`manifest.webmanifest`、四個 `icon-*.png`、`.nojekyll`）上傳到 repository 的根目錄，並 commit 到 `main`。README.md 可一起上傳。不要把 JSON 備份或 CSV 記帳資料上傳到 GitHub。`.nojekyll` 是可選的空檔案，用來停用 Jekyll 處理。
4. 在 GitHub repository 內選 Settings → Pages → Build and deployment → Deploy from a branch；Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
5. 等部署狀態成功後，使用 Pages 設定頁面所顯示的 HTTPS 網址（通常為 `https://你的帳號.github.io/mini-expenses/`）。
6. 在 iPhone Safari 開啟該網址，分享 → 加入主畫面（Add to Home Screen），若有「作為 Web App 開啟」選項，打開它，再按加入。
7. 從主畫面的 Money icon 開啟。建議先用一筆測試資料確認儲存、關閉後重開、飛航模式（先在線成功開啟並等待離線資源載入）與備份功能。確認後可刪除測試資料，再正式使用。

官方指引：
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://support.apple.com/guide/iphone/iphea86e5236/ios

GitHub Pages 公開的是程式檔案，不是記帳資料。只要不自行把匯出的備份上傳，程式本身不會傳送你的資料。GitHub 或網路服務商仍可能記錄一般網站請求。

## 2. 開發測試（Mac）

本專案無需 npm、無須編譯。解壓縮後在 Terminal 進入本資料夾：

```sh
python3 -m http.server 8000
```

在電腦瀏覽器打開 `http://localhost:8000/`。Service Worker 需要 HTTPS 或 localhost 安全環境；Mac 的區網 HTTP 位址通常不符合。直接雙擊 index.html 不是正式部署方式。正式使用請從已部署的 HTTPS 網址開啟。

## 3. 功能

- 開啟即輸入金額：大字體、自訂數字鍵盤、00、退格。
- 選填類別、備註，日期預設今天，可補記過去支出。
- 類別新增、改名、自訂顏色、排序、封存及恢復。封存不刪除歷史記錄；改名反映在歷史明細。
- 月覽：跨月、總支出、上月比較、類別比例、近六個月支出趨勢、日期群組明細與類別篩選。
- 明細可編輯、補分類或確認刪除。
- 完整 JSON 備份／還原、CSV 匯出（UTF-8 BOM）。還原採整份取代，會先驗證完整格式與顯示筆數，必須確認才寫入。
- Service Worker 下載 App 的離線資源；成功載入後才能在離線狀態重新開啟。IndexedDB 本機保存記帳。

## 4. 資料保存與安全

- IndexedDB database: `mini-expenses-jpy`；DB_VERSION = 1；object store: `ledger`；key: `current`；data schema = 1。
- 同一瀏覽器／同一儲存空間／同一 origin 的新版可繼續讀取舊資料，App 的快取與帳本獨立。每次寫入使用一個原子 readwrite transaction，成功後才顯示完成；失敗不會自行清空資料。
- iPhone 的主畫面 Web App 與 Safari 分頁可能使用不同的儲存空間；請從同一個已加入的主畫面 icon 使用，避免建立第二本帳。正式使用前測試。
- 本機保存不等於雲端同步；iOS 可能清理網站資料。換手機、刪除 App、清除網站資料、改網域、重新安裝前請先匯出 JSON 備份。建議定期備份到 iCloud Drive。
- JSON 備份含全部金額、日期、備註及類別，沒有加密；請妥善保管。CSV 方便 Excel/Numbers 閱讀，不可用來完整還原。
- 不要在資料庫讀取失敗時刪除網站資料；先確認備份可用。

## 5. 日後如何改版（重要）

1. 先從 App 設定匯出完整 JSON，確認已存妥。
2. 使用這份原始碼作為基礎，請 ChatGPT 修改。不要另起一個不同的資料庫。
3. 更新 `app.js` 與 `sw.js` 的 VERSION（例如 `1.0.1`），保留 DB_NAME、origin、manifest id 及部署網址；若需修改資料結構，撰寫向後相容的 schema migration，再以測試帳本檢查，勿直接刪除資料庫。不要只改版本號而忘記更新 SW 快取版本。
4. 在原本 GitHub repository 替換有變動的檔案並 commit；不需重建 repository 或改網址。
5. iPhone 連線開啟 App，若看到「新版已準備好」按更新，或由設定 → 檢查更新觸發。新版 Service Worker 只移除 Money 舊版程式快取，不移除 IndexedDB。
6. 測試舊記錄、分類和合計仍正確。

## 6. V1.1.0 更新

- App 改名 Money，橘底白色日圓符號。保留原本 manifest ID、資料庫名稱、schema、備份格式及網址。
- 補記時，儲存後保留手動選擇的日期；按「回到今天」恢復今天。完整重新載入時預設今天。
- 日期下方的摘要會顯示所選日期的支出。
- iOS 可能保留既有主畫面圖示與名稱。請先匯出 JSON 到 iCloud Drive，確認檔案存在，才考慮重新加入主畫面。優先保留原 App，驗證新 App 的資料或成功還原後再移除舊圖示。

## 7. V1.2.0 更新

- App icon 套用選定的 A — Rounded 白色圓角日圓符號，底色 `#FF9500`。四個尺寸圖示一併更新。
- 記帳頁面限制日期輸入框的觸控區域，齒輪按鈕具有獨立 44 × 44 px 區域及較高的圖層順序。
- 設定頁面關閉時返回進入設定前的 Tab，保留日期、輸入草稿、所選月份及篩選狀態。
- 保留 V1.1 的連續補記日期功能、資料庫名稱、版本、資料結構、manifest ID 及 JSON 備份格式。
- 已安裝 App 的圖示可能仍由 iOS 快取。先匯出 JSON 備份，驗證新版記錄，再視需要重新加入主畫面；不要為了換 icon 直接刪除原 App。

## 8. 驗證範圍與未確認項目

- JavaScript 及 Service Worker 語法已檢查。
- 以 Chromium 的內嵌預覽模式測試：記帳、類別新增改名排序封存、篩選、月份切換、編輯刪除、JSON/CSV 匯出、無效備份拒絕、還原流程及小尺寸版面。
- 本次執行環境的瀏覽器限制阻擋本機 HTTP 網站及檔案導航，因此正式 origin 下的 IndexedDB 持久性、Service Worker 離線及更新切換尚未完成端到端測試；也尚未在實體 iPhone Safari 測試或公開部署。請依第 1 節測試後再開始記錄正式帳務。
