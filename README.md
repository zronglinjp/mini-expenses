# Money 記帳 — v2.0.0（雲端同步版）

基於 v1.2.0，日圓支出記帳、原介面、A 款橘色 Icon、日期補記及設定返回均保留。新增 Firebase Google 登入、Firestore 雲端同步、衝突處理及同步狀態。不使用 Analytics、廣告、管理員金鑰或付費 API。

## 更新（已有 GitHub Pages 網站）

1. 從現有 iPhone 主畫面 Money 開啟「設定 → 匯出完整備份」，將 JSON 儲存到 iCloud Drive，確認檔案存在。不要將個人 JSON、CSV 上傳到公開 GitHub。
2. 解壓縮本 ZIP，將所有可見的 11 個檔案上傳到原 repository 根目錄：https://github.com/zronglinjp/mini-expenses/upload/main 。覆蓋同名檔案，新增 cloud-sync.js，Commit changes。另附空白 `.nojekyll`（如已存在或 Finder 不顯示，可不重傳）。不需要重新設定 GitHub Pages。
3. 從 GitHub Actions 確認 Pages 部署成功，再使用原本的 iPhone Money App，設定 → 檢查更新 → 更新 App（或新版提示）。確認版本為 v2.0.0。不要為改版先刪除舊圖示。
4. 設定 → 使用 Google 帳號登入。請選擇你已在 Firestore 規則指定的個人 Google 帳號。第一次登入後會合併本機與雲端資料，不會用空白雲端帳本取代手機資料。
5. 確認「雲端已同步」、上次成功同步時間、筆數及月覽。第一次必須連網完成登入及同步。
6. 使用 Mac 的 https://zronglinjp.github.io/mini-expenses/ ，登入同一帳號，確認出現相同資料。先驗證另一裝置、備份及同步成功再考慮刪除舊主畫面 App。

## Firebase 設定（已依對話提供的專案配置）

- 專案 money-70a82，Firestore Standard `(default)`，Spark，Google 登入已啟用，授權網域 `zronglinjp.github.io`。
- 使用者已發布的規則可保持不變。資料位置 `/users/{uid}/moneySync/state` 及 `/users/{uid}/moneySync/state/chunks/{index}`，符合此前設定的 `/users/{userId}/{document=**}` 規則。應要求登入者 UID 等於路徑 UID、email_verified、Google provider、以及本人 Gmail。不允許公共讀寫，不要使用 Test mode。規則未能由此環境檢驗，使用者須確認已發布且 email 正確。
- Firebase Web 設定是公開的客戶端識別資訊，並非服務帳戶私鑰。不要將私鑰、帳本或密碼上傳 GitHub。
- Firebase SDK 使用官方 CDN（13.5.0），登入使用 signInWithPopup，避免 GitHub Pages 跨網域 redirect 的第三方儲存限制。iOS PWA 的 popup 仍可能受限制。若登入視窗被阻擋，不要刪除 App 或放寬資料庫規則；先保留備份，重試並記下錯誤訊息。若必須改為同網域 Firebase Hosting，需另行部署與遷移，不能假設原主畫面 App 的登入狀態會共享。
- 參考 https://firebase.google.com/docs/auth/web/redirect-best-practices 、https://firebase.google.com/docs/firestore/manage-data/transactions 、https://firebase.google.com/docs/web/alt-setup 。

## 同步與資料安全

- 原本 IndexedDB `mini-expenses-jpy`、version 1、store `ledger`、key `current`、schema 1、manifest ID、起始網址及 JSON 格式不變。同步狀態另存 `cloud-sync-v2`；程式快取更新不清除 IndexedDB。
- 本機記帳成功不等於雲端成功。同步需要網路、正確 Google 帳號及 Firebase 權限。每次本機資料變動後，App 開啟且連網時會安排同步；恢復連網、回到前景和每分鐘檢查一次。App 關閉後不保證背景同步。未完成會顯示等待或錯誤。登出保留本機資料並停止同步，不宜在共用裝置上登出後仍留下帳本。
- Firestore transaction 比對上次成功同步的基準，合併不同 ID 的新增、編輯和刪除；首次登入會保留舊記錄並合併已有雲端資料。相同項目兩端有不同變更時停止同步，在設定中確認衝突項目要保留本機或雲端版本；不衝突的資料繼續合併。跨裝置相同名稱但不同 ID 的類別保留各自記錄，名稱重複時加數字後綴。兩端同時重新排序則優先採本機排序；同步進行期間後續的本機編輯優先保留，再次同步。
- 使用分段快照與交易，單一帳本 JSON 上限 2 MiB（本版保護交易大小的自訂限制，並非 Firebase 免費總容量）。若超出上限，不清除資料，停止同步並提示備份。Spark 有用量上限，超限可能暫時停止同步，避免付費請維持 Spark，不升級 Blaze。持續在多台裝置使用會增加讀取量。
- 雲端同步不是版本歷史備份；誤刪記錄可能同步到其他裝置。原 JSON 備份與還原功能仍保留。還原備份是取代本機帳本，登入後可能將變更同步雲端，請先備份當前資料。未同步內容若移除 App 可能遺失。以雲端已同步且另一裝置驗證成功為準。

## 驗證與限制

Node 語法檢查通過，使用 mock Firestore 測試合併、首次空白裝置下載、離線新增合併、雙裝置不同記錄、刪除、衝突、帳號綁定、重複同步不重寫、分段與容量上限。未測試真實 Google 登入、真實 Firestore 交易/安全規則、iPhone PWA 持久儲存、實際網路/離線和 service worker 更新。此環境可使用 Chromium 內嵌預覽，已驗證記帳、雲端設定介面與返回原 Tab；但瀏覽器管理政策阻擋正式網站導航，因此仍須依以下驗收流程實機確認。

1. 原本的主畫面 App 升級後保留所有資料。登入、確認同步，再在 Mac 開啟同一網址登入同一帳號核對筆數和類別。
2. iPhone 飛航模式記一筆測試支出，確認本機記下；連網後 App 保持開啟，確認已同步並在 Mac 查到。
3. 在 Mac 編輯該筆，iPhone 手動同步，確認改動。Mac 和 iPhone 分別新增不同筆，確認都保留。
4. 從 Safari 加入新圖示，登入確認已有資料可以找回（不刪原 App）。測試資料可在任一裝置刪除並同步。
5. 日後更新同一 GitHub 網址、保留資料庫與同步路徑；先備份。不要把 `cloud-sync.js` 的 Firebase 專案改成其他專案而沒有遷移。
