# 擴充介面與完整度對照（EXTENDING）

本 repo 出廠是 0 社區乾淨空殼，預設只用內政部實價登錄與預售資料即可建出可用資料；架構本身保留通用多來源擴充介面，若使用者在自己的 Muse 中自行加入其他公開來源的抓取，照本文件介面匯入，就能做出與完整版一樣完整的資訊。

## 代稱說明

- 文件中的 **OOO** 與 **XX** 是代稱，代表使用者可自行加入的兩個台灣房地產資料來源；本 repo 不寫出實際名稱，也不附其抓取方法、網址或欄位名。
- 使用者在自己的 Muse 加入時，把代稱換成實際來源即可；程式碼識別字維持通用寫法，`aliases` 自訂鍵範例可用 `"OOO"`／`"XX"` 示範。
- 0 社區出廠畫面不顯示 OOO／XX；代稱只出現在文件與範例。

## 擴充原則（強制）

- 本 repo 不附 OOO／XX 或其他來源的抓取方法。若使用者自行加入，須遵守該來源條款、僅個人使用不得商用、低頻率操作、碰到人機驗證停下來找使用者、整理後資料不得公開再發布。
- 不得寫繞過人機驗證或冷卻的方法；來源被擋或未完整讀取時，標示未完整讀取並待複查，不要假裝查完。
- 來源衝突並列不合併：數值不同直接並列數值與來源，不選邊、不寫「不一致」；差額原因寫進來源摘要與差異說明。
- 查不到標待查證，不推論補齊；完整度靠欄位齊全，不靠猜測。

## 兩來源角色分工與對帳口徑

- **筆數多者為主**：同口徑比較（同為預售或同為成屋、同一期間；OOO 含預售＋成屋兩期合計數不得直接與單期比，先拆期再比）下，OOO 或 XX 筆數比內政部多時，逐筆明細改以筆數多者為主；其餘來源並列核對，差異逐筆說明，重複列查證後不補筆。內政部筆數最多或相同時，維持內政部匯出為主。
- **銷售表以 XX 較準**：棟別／欄位結構優先看 XX；但 XX 某戶型整欄未賣會不顯示該欄，欄位缺號或格數少於總戶數時，用 OOO 或內政部補缺少欄位，不得判定該欄不存在。補欄時 `matrix` 與 `matrixUnits` 必須帶入整欄未登錄格（每樓層狀態與樓層範圍完整），畫面不得因為該欄完全沒成交就整欄消失；匯入後逐欄核對格數、樓層與未登錄狀態。補欄來源在差異說明註明；整欄未賣欄房型已知時寫 `data.columnLayouts`，無此戶格所在欄位寫 `matrixNote.phantomColumns`。
- **成交明細以 OOO 較準**：OOO 銷售表格子有時有問題（格數與明細對不上、多出不存在欄），銷售表與明細衝突時以 OOO 成交明細為準，銷售表只作欄位結構參考；對帳先用明細逐格換算。
- **車位拆分以 OOO／XX 有提及者為主**：內政部未拆時，OOO 或 XX 有車位型態、車位價、車位坪就以其為主，`parkingSource` 標來源名；兩來源值不同時另一來源填 `parkingAlt` 並列呈現，不合併不選邊。房屋坪由總坪減車位坪推得時標明推得；都查不到標待查證並逐社區計筆數。
- **總戶數與店面拆分**：XX 總戶數不區分店面，拆分參考 OOO 或內政部並註明來源；各來源總戶數不同時並列寫明，總計顯示區間，不選定單一說法。
- **基本資訊**：建商、建築師、代銷、營造、公設比、基地、構造、格局坪數、管理費、車位總數等，OOO／XX 有載明者可填並註明來源；兩邊數值不同並列。學區仍以教育局官方里鄰劃分為準，平台標示僅輔助並註明。
- **生活圈**：OOO／XX 的生活圈標籤可帶入，寫法以 XX 全名為準；抓不到標待查證不猜。
- **內政部較慢時**：OOO／XX 已有逐筆而內政部尚未收錄時，不要等內政部、不要留 0 筆，先匯入逐筆並標明來源與「內政部尚未收錄待核對」；下次更新再以內政部匯出核對增量與修正。
- **轉手組數比對**：匯入或修正轉手統計後，用已匯入明細以腳本算漲／賠／持平組數，再與 OOO／XX 彙總對照；注意口徑差（OOO／XX 成屋期只算成屋期內轉手，本 App 含預售買進→成屋賣出），先分口徑再找真差異。

## 如何用自訂來源鍵加入新來源

匯入形狀見 [IMPORT.md](IMPORT.md)。加入 OOO／XX 或其他自訂來源時：

1. **別名**：`data.aliases` 用自訂鍵記錄各來源實際查詢名，搜尋可搜全部別名，查證時每個來源優先用該來源別名查詢、其次 `other`、最後社區名稱；實際查詢名記錄在來源摘要。

   ```json
   "aliases": { "moi": "範例社區", "OOO": "範例社區", "XX": "範例建設・範例社區", "other": [] }
   ```

2. **來源摘要**：`data.sourceSummaries` 每來源一列，欄位寫死（完整對照表見 [IMPORT.md](IMPORT.md) sourceSummaries 節）：`source` 來源名、`status`（查證完成必填 `"verified"`、未查證 `"pending"`；**UI 只在 verified 時顯示筆數與均價，缺 status 或留 pending 時 note 寫了筆數也只顯示「待查證，尚無筆數與均價」**）、`count` 筆數（verified 必填）、`avgUnitPriceWan` 均價萬／坪（verified 且 count > 0 必填，欄位名就是這個，不要寫 `avg`／`unitPriceAvgWan`）、`minUnitPriceWan`／`maxUnitPriceWan` 單價範圍（選填，兩欄都填才顯示）、`queriedAt` 查詢日期 YYYY-MM-DD（verified 必填）、`url` 查詢連結（可留空）、`note` 查詢名／期間／差額原因（筆數與均價不要只寫在 note）。各來源分開列、不合併；缺欄伺服器 warnings 逐列明列、不擋匯入。

   ```json
   "sourceSummaries": [
     { "source": "內政部實價登錄", "status": "verified", "count": 120, "avgUnitPriceWan": 48.2, "minUnitPriceWan": 40.5, "maxUnitPriceWan": 55.9, "queriedAt": "2026-01-15", "url": "https://plvr.land.moi.gov.tw/", "note": "成屋逐筆，查詢名「範例社區」" },
     { "source": "OOO", "status": "verified", "count": 126, "avgUnitPriceWan": 48.6, "minUnitPriceWan": 40.5, "maxUnitPriceWan": 55.9, "queriedAt": "2026-01-15", "url": "", "note": "成屋逐筆為主，與內政部差 6 筆為合建登記，逐筆差異見差異說明" },
     { "source": "XX", "status": "verified", "count": 126, "avgUnitPriceWan": 48.6, "minUnitPriceWan": 40.5, "maxUnitPriceWan": 55.9, "queriedAt": "2026-01-15", "url": "", "note": "銷售表結構以 XX 為準，整欄未賣欄位以 OOO 補欄" }
   ]
   ```

3. **逐筆來源**：`transactions[].source` 是自由文字，寫實際來源名（如「OOO 成屋」「XX 預售」「內政部實價登錄」）；主來源依「筆數多者為主」選定，其餘來源只作核對，不重複匯入同一筆。
4. **對帳筆數怎麼記**：預售與成屋分開數；每來源記總筆數、唯一戶數、最新成交日期；差額逐筆說明（僅某來源有、疑重複、特殊登記、未收錄），重複列查證後不補筆。
5. **車位並列**：主值填 `parkingPing`／`parkingPriceWan`／`parkingType` 並以 `parkingSource` 標來源；另一來源不同值填 `parkingAlt: {source, parkingPing, parkingPriceWan, parkingType}`，畫面在明細 dialog 並列呈現。
6. **查核清單**：`data.verification` 完整形狀 `{status, checkedAt, items, sources, note}`（逐項意思與完整範例見 [IMPORT.md](IMPORT.md) verification 節）：`items` 七布林（transactions 成交筆數對帳／buildingStructure 棟別門牌欄結構／salesMatrix 銷售表對帳／basicInfo 基本資訊／schoolDistrict 學區里鄰／ageBasis 屋齡依據／specialTransactions 特殊交易標記），查完填 true、未查填 false 不要省略；七項全 true 才標 `status: "complete"`，未全過標 `"partial"` 並在 note 寫缺項，畫面顯示「查核待補 N/7」。`sources` 用通用鍵記錄各來源狀態（`verified` 已完整查核／`limited` 未完整讀取／`pending` 待查證），鍵名可用 `moi`／`"OOO"`／`"XX"` 或自訂鍵，與 sourceSummaries 的 status 分開填、狀態保持一致（來源查證完成不要在 sources 留 pending）。
7. **衝突並列**：基本資訊、總戶數、公設比、屋齡依據等數值不同時並列數值與來源，說明收進 ⓘ 與差異說明，不選定單一說法。

## 完整度對照表

缺欄位時畫面降級顯示，不崩潰、不顯示假資料；補齊欄位後自動恢復完整呈現。

| 功能 | 需要的欄位 | 欄位形狀 | 缺了會降級成 |
|---|---|---|---|
| 社區列表卡 | `name`、`city`、`district`、`builder`、`data.propertyType`、`data.lifeCircle`、成交明細 | 字串；明細陣列；卡片均價優先 `data.aggregate.avgUnitPriceWan`、缺值伺服器依明細單價推算（排除特殊交易與疑重複） | 無明細顯示待查證；無生活圈不顯示標籤；無類型不顯示類型標籤；有明細單價均價自動有值 |
| 銷售表完整骨架 | `matrix`、`matrixUnits`、`data.totalUnits`、`data.unitBreakdown`、`data.buildingStructure`、`data.columnLayouts`、`data.matrixNote` | matrix 為棟別／欄→樓層→狀態字串（●已登錄／○未登錄／-無此戶）；matrixUnits 為欄→戶別清單（匯入 matrix 時必填，整欄未登錄也要列） | 只有已登錄格時只列已登錄、缺格顯示「—」；總戶未知時未登錄與剩餘可賣標待查證不硬估 |
| 成交明細 | `transactions[]` 逐筆欄位 | 見 IMPORT.md 逐筆表 | 欄位缺值留空顯示未公開；無明細顯示空狀態 |
| 同戶漲跌／轉手 | 同戶多筆明細（`building`＋`unit`＋`floor` 一致） | 逐筆陣列 | 只有一筆時不顯示漲跌；坪數口徑不同不擋判定 |
| 獲利率比較 | 多社區轉手事件、房型 `rooms`、成交日期與總價 | 逐筆陣列 | 轉手組數不足標筆數不足；持有不足 1 年排除年化排名 |
| 房價比較 | 單價／總價、房型、成交日期 | 逐筆陣列 | 無單價紀錄排除；口徑變更加註不可直接比較 |
| 基本資訊 | `data` 完整欄位（總戶數拆分、地址、學區、生活圈、建商／建築師／代銷／營造、公設、基地、構造、格局坪數、車位、管理費、完工／屋齡） | 見 IMPORT.md data 表與基本資訊範本 | 空值逐欄顯示待查證；主列短值、長說明收 ⓘ |
| 生活機能 | 試算資料（13 項分類、最近分鐘、最近地點、收錄數） | `client/src/life-circle-data.ts` 的 `LIVING_AMENITY_BY_SLUG[slug]`（機車標準 `LIVING_AMENITY_MOTO_BY_SLUG`、日期 `LIVING_AMENITY_DATE`） | 未試算顯示待試算；importData 不自動產生，新增社區同趟試算寫入並重建（步驟見 IMPORT.md），首次匯入 warnings 列待辦 |
| 捷運地圖 | `data.address` 門牌（自動定位步行）或步行試算結果、車站地理資料 | 地址字串；步行分鐘由伺服器匯入時自動計算存 `data.mrtWalk`，結果回 warnings | 定位信心不足標待補、不猜座標；無步行資料的社區不上圖 |
| 查核標籤 | `data.verification`（items 七項、sources 通用鍵、checkedAt、note） | 見 IMPORT.md verification 節 | 無查核資料顯示尚未查核；未全過顯示查核待補與缺項 |
| 資料來源區塊 | `data.sourceSummaries` 通用陣列、`data.discrepancies` | 每列 source／status／count／avgUnitPriceWan／minUnitPriceWan／maxUnitPriceWan／queriedAt／url／note（見 IMPORT.md 對照表） | 只列有帶入的來源列；status 非 verified 顯示待查證不顯示筆數均價；缺欄 warnings 明列 |
| 別名搜尋 | `data.aliases` 通用鍵值 | `{moi, OOO, XX, other}` 範例 | 無別名只搜社區名稱 |

## 匯入範例（範例來源佔位，勿直接匯入）

以下為虛構範例，示範通用介面形狀；實際匯入換成查證後的真實資料，來源名換成實際來源。

```json
{
  "slug": "example-community",
  "name": "範例社區",
  "city": "範例市",
  "district": "範例區",
  "builder": "範例建設",
  "data": {
    "address": "範例路 100 號",
    "propertyType": "成屋",
    "totalUnits": 80,
    "unitBreakdown": { "residential": 78, "storefront": 2 },
    "buildingStructure": "single",
    "aliases": { "moi": "範例社區", "OOO": "範例社區", "XX": "範例建設・範例社區", "other": [] },
    "sourceSummaries": [
      { "source": "內政部實價登錄", "status": "verified", "count": 60, "avgUnitPriceWan": 46.8, "minUnitPriceWan": 41.2, "maxUnitPriceWan": 52.4, "queriedAt": "2026-01-15", "url": "https://plvr.land.moi.gov.tw/", "note": "成屋逐筆，查詢名「範例社區」" },
      { "source": "OOO", "status": "verified", "count": 62, "avgUnitPriceWan": 47.1, "minUnitPriceWan": 41.2, "maxUnitPriceWan": 52.4, "queriedAt": "2026-01-15", "url": "", "note": "成屋逐筆為主，差 2 筆逐筆說明見差異說明" },
      { "source": "XX", "status": "verified", "count": 62, "avgUnitPriceWan": 47.1, "minUnitPriceWan": 41.2, "maxUnitPriceWan": 52.4, "queriedAt": "2026-01-15", "url": "", "note": "銷售表結構以 XX 為準" }
    ],
    "verification": {
      "status": "partial",
      "checkedAt": "2026-01-15",
      "items": { "transactions": true, "buildingStructure": true, "salesMatrix": true, "basicInfo": false, "schoolDistrict": false, "ageBasis": true, "specialTransactions": true },
      "sources": { "moi": "verified", "OOO": "verified", "XX": "limited" },
      "note": "XX 未完整讀取，基本資訊與學區待複查"
    },
    "discrepancies": ["XX 未完整讀取，銷售表整欄未賣欄位以 OOO 補欄"]
  },
  "matrix": { "A1": { "2": "●", "3": "○" } },
  "matrixUnits": { "A1": ["A1"] },
  "transactions": [
    {
      "building": "A1", "unit": "A1", "floor": 2, "totalFloors": 15,
      "rooms": 3, "halls": 2, "baths": 2,
      "areaPing": 42.5, "housePing": 32.5,
      "parkingPing": 10, "parkingPriceWan": 180, "parkingType": "坡道平面",
      "parkingSource": "OOO",
      "parkingAlt": { "source": "XX", "parkingPing": 9.8, "parkingPriceWan": 175, "parkingType": "坡道平面" },
      "totalPriceWan": 1680, "unitPriceWan": 46.15, "landPing": 6.8,
      "tradeDate": "2026/1/15", "source": "OOO 成屋", "note": "", "category": "general"
    }
  ]
}
```

## 注意事項

- 本 repo 不附 OOO／XX 或其他來源的抓取方法；自行加入時遵守該來源條款，僅個人使用、不得商用、不得公開再發布整理後的資料。
- 低頻率、增量更新；碰到人機驗證停下來找使用者，不要繞過，也不要寫繞過冷卻的方法。
- 內政部實價登錄為政府開放資料，使用時遵守政府開放資料相關規定並註明來源。
