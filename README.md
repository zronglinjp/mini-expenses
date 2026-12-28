# Money 記帳 — v2.1.0（介面與月覽更新）

基於 v2.0.0 的原始檔更新，保持 Firebase、Google 登入、同步邏輯、資料庫、備份格式、A 款 #FF9500 Icon、網站網址及主畫面整體配置不變。

## V2.1.0 更新內容

- 記帳首頁：僅將送出按鈕改為「記帳」，本機儲存成功後短暫顯示「✓ 已記帳」約 1.3 秒，輸入下一筆金額即恢復。備註提示改為「新增備註」。保留所有類別按鈕、鍵盤、補記日期、日期重設、雲端狀態及今日摘要。
- 花在哪裡：每列固定 62px，選中整列使用類別色系（必要時降低亮度以確保白字清晰），金額固定對齊，移除提示文字、右箭頭、百分比和個別比例條；再次點擊或 × 解除。單一類別篩選連動趨勢圖與明細，跨月保留篩選；頂部總額仍表示當月全部支出。
- 月份趨勢：預設展示最近六個月，從最早有紀錄的月份至當月可橫向滑動（無紀錄月份顯示 0），最右側為當月；點擊長條切換月覽，手動選月份時移至對應位置。無文字 Switch 切換總額／結構；記住上次模式於該裝置。堆疊順序沿用類別排序，色段之間 1px 白色線。單一類別模式暫隱藏 Switch；解除篩選恢復原模式及滑動位置。趨勢圖只到當月，未來日期仍可在年月選擇器中查看明細。
- 原生年月選擇器：保留 type=month，限制點擊範圍，更新月覽時保留同一原生輸入元件，不再重建它。iOS 原生輪盤的確認行為由作業系統控制，須實機確認。
- 類別管理：使用三條等長、等距、等粗的橫線拖曳排序；拖曳時只在放開時儲存，鍵盤可用上下方向鍵。取消拖曳不寫入。點擊其他白色區域編輯，不顯示右側箭頭。封存類別仍保留歷史資料。
- 色盤：十款清透柔和的新預設色票，原生自訂色盤入口改為與預設色票同尺寸 34px 圓形加號。現有類別的色值不會被強制替換。名稱、顏色、排序使用相同的 ID 關聯與帳本，自動連動各頁面及現有雲端同步。

## 更新（已有 GitHub Pages 網站）

1. 從現有 iPhone 主畫面 Money 開啟「設定 → 匯出完整備份」，將 JSON 儲存到 iCloud Drive，確認檔案存在。不要將個人 JSON、CSV 上傳到公開 GitHub。
2. 解壓縮本 ZIP，將所有可見的 11 個檔案上傳到原 repository 根目錄：https://github.com/zronglinjp/mini-expenses/upload/main 。覆蓋同名檔案，Commit changes。另附空白 `.nojekyll`（如已存在或 Finder 不顯示，可不重傳）。不需要重新設定 GitHub Pages。
3. 從 GitHub Actions 確認 Pages 部署成功，再使用原本的 iPhone Money App，設定 → 檢查更新 → 更新 App（或新版提示）。確認版本為 v2.1.0。不要為改版先刪除舊圖示。
4. 若已登入，不必重新登入；檢查同步狀態即可。若尚未登入，設定 → 使用 Google 帳號登入，選擇你已在 Firestore 規則指定的個人 Google 帳號。第一次登入後會合併本機與雲端資料，不會用空白雲端帳本取代手機資料。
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

本版 Node 語法檢查通過；Chromium 內嵌預覽使用示範備份資料，測試了首頁類別完整、連續補記與成功回饋、原生月份輸入元件保持相同 DOM 節點、四列固定高度及金額對齊、橫向歷史月份瀏覽及模式切換位置保留、白色分隔、單一類別篩選、滑鼠拖曳與鍵盤排序、原生自訂色盤同尺寸及自訂色／名稱連動、設定返回，以及 320/375/430px 版面。Firebase 同步程式、HTML、manifest 與圖示逐位元比對和 V2.0.0 一致。

限制：此環境的瀏覽器政策阻擋 localhost 網站導航，不能在本版完成正式來源 IndexedDB、離線快取、service worker 更新、真實 Firebase／Google 登入端到端測試。iPhone 原生年月輪盤的藍色勾選行為、觸控拖曳與實際更新仍需部署後驗證。預覽資料不代表你的私人帳本。

1. 原本的主畫面 App 升級後保留所有資料。登入、確認同步，再在 Mac 開啟同一網址登入同一帳號核對筆數和類別。
2. iPhone 飛航模式記一筆測試支出，確認本機記下；連網後 App 保持開啟，確認已同步並在 Mac 查到。
3. 在 Mac 編輯該筆，iPhone 手動同步，確認改動。Mac 和 iPhone 分別新增不同筆，確認都保留。
4. 從 Safari 加入新圖示，登入確認已有資料可以找回（不刪原 App）。測試資料可在任一裝置刪除並同步。
5. 日後更新同一 GitHub 網址、保留資料庫與同步路徑；先備份。不要把 `cloud-sync.js` 的 Firebase 專案改成其他專案而沒有遷移。
