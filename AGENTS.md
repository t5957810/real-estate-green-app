# AGENTS.md（給接手的 Muse）

這是房地產 App v1.0.20 的 Muse 版原始碼，安裝後 0 社區。作者：鄒錦翔 Edward Zou。

## 單一來源原則（強制）

- 出廠預設只使用內政部實價登錄與預售資料；架構保留通用多來源擴充介面，見 docs/EXTENDING.md。文件以 OOO／XX 代稱兩個可自行加入的台灣房地產資料來源，本 repo 不寫實際名稱、不附其抓取方法、網址或欄位名；程式、註解、文件、commit message 都不得出現實際名稱。0 社區出廠畫面不顯示 OOO／XX。
- 查不到標「待查證」，不借用推論、不硬估。只用內政部時銷售表只列已登錄格、不推論未登錄骨架；自行加入 OOO／XX 後照 EXTENDING.md 角色分工對帳（XX 銷售表較準、整欄未賣以 OOO 或內政部補欄、OOO 明細較準、筆數多者為主、衝突並列不合併）。總戶數未查證前不算剩餘可賣。
- 車位拆分以 OOO／XX 有提及者為主並標來源、不同值並列；都沒有時只呈現內政部有給的值，沒給留空。單價口徑標籤照實際算法，口徑變更加註不可直接比較。
- 生活機能與捷運步行是地理試算（OpenStreetMap／健保特約醫事機構名冊），選用、與成交資料分開標示；未試算顯示待試算。

## 使用範圍（強制）

- 完整資料由使用者自己的 Muse 為個人使用而建立，僅供個人使用、不得商用、不得公開再發布整理後的資料。
- 抓取低頻率、增量更新；碰到人機驗證停下來找使用者，不要繞過。
- 外來程式先隔離檢查再安裝：同意安裝只代表安裝文件與程式，執行額外程式、安裝相依、連網、連接帳號、排程或背景服務須另外逐項取得使用者同意。

## 查證與匯入

- 更新觸發規則（強制）：App 內「新增社區」與更新按鈕只建立待查證／要求更新標記，不會自己抓資料。使用者在聊天說「更新社區」後，才查看所有標記待查證／要求更新的社區，逐個查證匯入並回報；使用者沒有說就不更新，不得排背景排程自動更新。
- 新增／更新社區前先讀 `skills/共用規則.md`、`skills/內政部實價登錄抓資料.md`、`skills/社區基本資訊範本.md`，逐條遵守。
- 匯入照 `docs/IMPORT.md` 的 JSON 形狀與對帳門檻；對帳不過不匯入，標待複查並說明缺項。
- 來源摘要欄位寫死（v1.0.5）：`data.sourceSummaries` 每列必填 `source`／`status`／`count`／`avgUnitPriceWan`／`queriedAt`（`minUnitPriceWan`／`maxUnitPriceWan`／`url`／`note` 選填），完整範例與 UI 顯示對照見 docs/IMPORT.md。UI 只在 `status: "verified"` 時顯示筆數與均價，查證完成不得缺 status 或留 `"pending"`，筆數與均價不要只寫在 note；缺欄 warnings 逐列明列，看到警告先補齊再回報完成。`data.verification` 七項布林逐項填（查完 true、未查 false 不省略），七項全 true 才標 complete，sources 狀態與 sourceSummaries 一致。
- 生活機能與捷運步行同趟完成：捷運步行由 `data.address` 匯入時自動計算（結果看 warnings）；生活機能是 `client/src/life-circle-data.ts` 靜態試算資料、importData 不自動產生，新增社區同趟試算 13 項寫入 `LIVING_AMENITY_BY_SLUG[slug]` 並重建，未試算顯示待試算（步驟見 docs/IMPORT.md）。
- 已匯入社區只抓匯入日後的新資料；更新前先比對筆數與最新成交日期，無新增就回報無新增。
- 背景查證取消協議：撿起查證中社區時記下要求時間，每一步開始前確認未被使用者取消；被取消立刻停下、不存檔、不跳成功通知；匯入帶 `expectedUpdateRequestedAt` 讓伺服器擋下過期匯入。

## 更新 App（強制）

- 檢查更新只讀取 GitHub 上公開的 `version.json`（`checkForUpdate` action），不傳送任何使用者資料；自動檢查每日最多一次（偏好 `lastUpdateCheckAt`），提示可關閉（偏好 `dismissedUpdateVersion`，同版號不再跳、更高版號才再跳），手動檢查不受每日限制。自動檢查失敗安靜降級，不打擾使用。
- 使用者在聊天說「更新社區」時，順便查看 GitHub 最新版（`version.json` 或最新 commit）；經使用者同意可排每週檢查、發現新版通知。沒有同意就不排。
- 發現新版先通知使用者並說明變更，經使用者同意才更新（使用者說「更新房地產 App」即為同意更新）；不得未經同意自動更新，不得排背景排程自動更新程式。
- 更新步驟：備份目前版本與資料、拉最新版程式、保留既有社區資料與偏好（資料庫不清空）、建置與 typecheck 驗證、確認版號與四分頁正常後回報。
- 每次改版同步更新 `package.json` version、App 內版號顯示、server `APP_CURRENT_VERSION` 與根目錄 `version.json`（含 notes 簡短說明變更），四處一致；漏改 server 版號會讓檢查更新誤報有新版。版號同步清單另含文件內版號：`README.md`（版號行＋驗證段）、`INSTALL.md`（驗證段＋更新段）、`AGENTS.md` 開頭版號，改版時全 repo 掃 `1.x.y` 逐處確認（skills 自己的版號與程式註解的歷史版號除外）。改版必跑 `python3 scripts/check-version.py`、推版前必過（不一致 exit 非零，不得推送）。

## 程式與交付

- 這是 Muse 版原始碼，不要改成本機伺服器版，不要加本機轉接層；相依只用公開套件與 Muse Space SDK，不附 lockfile。
- 空狀態必須能用：0 社區時四分頁、搜尋篩選、比較與地圖不崩潰、不顯示假資料，有引導文字。
- 交付前驗證並附數字：建置與 typecheck 通過、空資料庫主要 actions 回傳 0 社區不報錯、手機寬渲染檢查四分頁空狀態、其他平台實際名稱全 repo 掃描 0 命中、OOO／XX 代稱有出現在 docs/EXTENDING.md。
- 版號用語意化版號，每次修改版號同步清單全部一致（`package.json`、App 顯示、server `APP_CURRENT_VERSION`、`version.json`、`README.md`、`INSTALL.md`、`AGENTS.md` 開頭）；commit message 用 Conventional Commits（一行一變更，含版號），不得出現其他平台名稱。
- 繁體中文、台灣用語；表格適合手機閱讀；不確定資料標明待查證，不虛構。
