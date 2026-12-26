# importData 匯入規格

`importData` 是 Muse 在聊天查證後，把一個社區的內政部資料匯入 App 的 server action。查證流程見 [../skills/內政部實價登錄抓資料.md](../skills/內政部實價登錄抓資料.md) 與 [../skills/共用規則.md](../skills/共用規則.md)；本文件只講匯入形狀與對帳門檻。

原則：出廠預設只匯入內政部實價登錄與預售資料；架構保留通用多來源介面，自行加入其他來源時照 [EXTENDING.md](EXTENDING.md) 口徑對帳。文件中的 OOO／XX 是代稱，代表可自行加入的兩個台灣房地產資料來源，本 repo 不寫實際名稱也不附抓取方法。查不到的欄位留空或標待查證，不推論補齊；對帳不過不匯入。

## 請求形狀

```json
{
  "slug": "example-community",
  "name": "範例社區",
  "city": "範例市",
  "district": "範例區",
  "builder": "待查證",
  "data": { },
  "matrix": { },
  "matrixUnits": { },
  "transactions": [ ],
  "replaceTransactions": false,
  "expectedRegistered": 2,
  "expectedUpdateRequestedAt": "2026-01-01T00:00:00.000Z"
}
```

上例的「範例社區」是明顯虛構的範例，**勿直接匯入**；實際匯入時換成查證後的真實社區資料。

| 欄位 | 必填 | 說明 |
|---|---|---|
| `slug` | 是 | 社區唯一代碼，英數字與連字號；同社區更新時用同一個 slug |
| `name` | 是 | 社區顯示名，完整不截斷 |
| `city`／`district` | 是 | 縣市／行政區全名 |
| `builder` | 是 | 建商全名；查不到時填「待查證」，不要猜 |
| `data` | 是 | 基本資訊與查核狀態物件，見下節；未知欄位不寫 |
| `matrix` | 否 | 銷售表，只列已登錄格，見下節 |
| `matrixUnits` | 匯入 matrix 時是 | 每棟／每欄的戶別清單，與 `matrix` 對應；整欄未登錄的欄位也要列入，畫面才不會整欄消失 |
| `transactions` | 否 | 逐筆成交明細陣列，單次上限 2000 筆；超過分批匯入 |
| `replaceTransactions` | 否 | 預設 false（依戶別＋樓層＋日期＋總價去重合併）；true 為整批取代該社區明細，只在重建時用 |
| `expectedRegistered` | 否 | 預期已登錄戶數，匯入後伺服器核對，不符在 warnings 回報 |
| `expectedUpdateRequestedAt` | 否 | 背景查證取消協議：帶入撿起查證時的要求時間，被使用者取消時伺服器拒絕匯入、保留原資料 |

回傳：`ok`、`cancelled`、`cells`、`registeredCells`、`nonexistentCells`、`inserted`、`updated`、`totalTransactions`、`warnings`。匯入後必須把筆數、格數與 warnings 回報使用者；warnings 有對帳異常時先處理，不要當成功略過。

## data 物件（基本資訊）

只寫查證確認的欄位；查不到不寫，畫面顯示待查證。常用欄位：

| 欄位 | 說明 |
|---|---|
| `address`／`addressNote` | 門牌地址（捷運步行自動定位用，填正確門牌）／地址說明（路段、門牌未定等） |
| `propertyType` | 預售屋／成屋／中古屋，決定完工列標籤；不確定不寫、不猜 |
| `completion` | 預售填預計完工（如 2029年Q4）；成屋填屋齡（如約2年）並在說明寫依據年月；屋齡不得只看建造執照 |
| `totalFloors`／`buildingCount` | 總樓層／棟數 |
| `buildingStructure` | `multi` 多棟／`single` 單棟／`unknown` 待確認；單棟字母欄是戶別不是棟別，不確定標 unknown |
| `totalUnits`／`unitBreakdown` | 總戶數／拆分 `{residential, storefront, office}`；查不到不寫，剩餘可賣不硬估 |
| `layoutTotals` | 總格局分布戶數，合計須等於 totalUnits；查不到不寫 |
| `aliases` | 查詢別名通用鍵值，如 `{moi, OOO, XX, other}`：各來源實際查詢名；匯入未帶不清除既有別名 |
| `lifeCircle`／`lifeCircleSource` | 生活圈名稱與來源說明；查不到留空待查證，不猜 |
| `schoolDistrict` | `{elementary, juniorHigh, source}`，以教育局官方里鄰劃分為準；查不到標待查證 |
| `presaleSales` | `{status, knownCount, totalWan, units, note}`：imported 預售逐筆已匯入／not_imported 未匯入／none 查證確認無預售期資料／unknown 待查證 |
| `sourceSummaries` | 資料來源摘要通用陣列（source／count／url／note），各來源分開列不合併；出廠預設只列內政部一筆 |
| `discrepancies` | 差異與待查證項清單，逐項寫明 |
| `verification` | 資料查核 `{status, checkedAt, items, sources, note}`，見下節 |
| `queriedAt` | 本次查詢日期（YYYY-MM-DD） |
| `matrixSkeleton` | 銷售表只列已登錄時填 `"registered_only"`，缺格顯示「—」不代表無此戶 |

其他基本資訊欄位（公設比、管理費、基地面積、構造、格局坪數、車位總數、建築師、代銷、營造等）同理：查證確認才寫，查不到畫面標待查證；自行加入 OOO／XX 時註明來源、衝突並列，見 EXTENDING.md。

## matrix（銷售表）

- `matrix` 是 `{ 棟別或戶別欄: { 樓層: 狀態字串 } }`，狀態字串「●」已登錄、「○」未登錄、「-」無此戶，完整骨架可匯入。只用內政部資料時只列已登錄格，未登錄骨架不推論、不補格，缺格不代表無此戶；自行加入 OOO／XX 補齊骨架時照 EXTENDING.md 對帳（XX 銷售表較準、整欄未賣以 OOO 或內政部補欄）。
- `matrixUnits` 是 `{ 棟別或戶別欄: [戶別代碼...] }`，欄名須與明細 `unit` 逐字一致，否則已登錄格對應不到明細。
- 單棟社區：`building` 與 `unit` 都填戶別字母（如 A1），不寫棟別；多棟：`building` 填棟別、`unit` 填戶型編號。門牌欄不是棟別，棟別歸屬查不到時整表呈現並標待查證，不把每一欄編成一棟。
- 店面以專屬欄或 `category: "storefront"` 標示；一般事務所 `category: "office"`，不計入住家統計。

## transactions（逐筆明細）

每筆欄位：

| 欄位 | 說明 |
|---|---|
| `building`／`unit`／`floor` | 棟別或戶別欄／戶別代碼／樓層，須與銷售表欄名一致 |
| `totalFloors` | 總樓層，未知留空 |
| `rooms`／`halls`／`baths` | 房／廳／衛，未知留空 |
| `areaPing` | 總坪數 |
| `housePing` | 房屋坪；有車位但車位坪未公開時留空，嚴禁填總坪 |
| `parkingPing`／`parkingPriceWan`／`parkingType` | 車位坪／車位價（萬）／車位型態；拆分以 OOO／XX 有提及者為主，都沒有時只填內政部有給的值，沒給留空不推算 |
| `parkingSource`／`parkingAlt` | 車位主來源標籤／另一來源不同值 `{source, parkingPing, parkingPriceWan, parkingType}` 並列呈現 |
| `totalPriceWan` | 總價（萬），必填且大於 0 |
| `unitPriceWan` | 單價（萬／坪），照內政部揭露或標明算法；口徑（扣車位／含車位未拆）須與實際算法一致 |
| `landPing` | 土地坪數，未知留空 |
| `tradeDate` | 成交日期，西元格式；有日寫到日，只有年月不編造日 |
| `source` | 來源標示自由文字（如「內政部實價登錄」「內政部預售」；自行加入其他來源時寫實際來源名） |
| `note` | 備註：特殊關係、解約、門牌等照內政部備註記錄 |
| `category` | `general` 一般／`townhouse` 透天／`storefront` 店面／`office` 事務所／`special` 特殊交易 |

虛構範例一筆（勿直接匯入）：

```json
{
  "building": "A1",
  "unit": "A1",
  "floor": 8,
  "totalFloors": 15,
  "rooms": 3,
  "halls": 2,
  "baths": 2,
  "areaPing": 42.5,
  "housePing": 32.5,
  "parkingPing": 10,
  "parkingPriceWan": 180,
  "parkingType": "坡道平面",
  "totalPriceWan": 1680,
  "unitPriceWan": 46.15,
  "landPing": 6.8,
  "tradeDate": "2026/1/15",
  "parkingSource": "OOO",
  "parkingAlt": { "source": "XX", "parkingPing": 9.8, "parkingPriceWan": 175, "parkingType": "坡道平面" },
  "source": "內政部實價登錄",
  "note": "",
  "category": "general"
}
```

## 對帳門檻（匯入前逐項檢查）

1. **筆數**：預售與成屋分開數、分開記；總筆數、唯一戶數、同戶多次交易筆數分開統計。合併多個取得路徑時以編號去重，無編號以戶別＋樓層＋日期＋總價比對，重複列查證後不補筆。
2. **格數**：已登錄格數＝明細中已登錄唯一戶數（同口徑、同篩選）；欄名與明細戶別逐欄核對。總戶數已知時：住家＋店面＋事務所＝總戶數、已賣唯一戶＋剩餘可賣＝總戶數；總戶數未知時不硬估剩餘，標待查證。
3. **重複列**：同戶同日同總價疑重複，先查證再決定保留或剔除，並在 `discrepancies` 註明；不得為湊筆數虛構。
4. **房屋坪防呆**：`housePing` 等於 `areaPing` 且有車位者視為誤填，修正或留空後才匯入；無車位統一編碼為車位三欄 null、房屋坪＝總坪；車位未公開則房屋坪與車位三欄都留空。
5. **特殊交易與解約**：備註含特殊關係、債權債務等標 `category: "special"`；解約戶在 note 標「解約」，解約後再次出售為有效筆照常匯入。特殊交易與解約排除於漲跌、獲利與房價比較，預售總銷含特殊交易、排除解約。
6. **日期**：民國日期轉西元只轉一次並抽查；只有年月不補日。
7. **來源摘要**：`sourceSummaries` 各來源分開列，寫查詢名、查詢條件、筆數與查詢日期；筆數多者為主、衝突並列不合併。內政部筆數與最新交易日期異常時先懷疑漏旬批次，不要先結論未發布。

## verification（資料查核）

```json
{
  "status": "partial",
  "checkedAt": "2026-01-15",
  "items": {
    "transactions": true,
    "buildingStructure": false,
    "salesMatrix": true,
    "basicInfo": false,
    "schoolDistrict": false,
    "ageBasis": false,
    "specialTransactions": true
  },
  "sources": { "moi": "verified", "OOO": "verified", "XX": "limited" },
  "note": "查核摘要與待查證項"
}
```

- 七項全 true 才可標 `complete`，未全過標 `partial`，畫面顯示「查核待補」與缺項。
- 資料更新後受影響項目自動降為待複查；下次只查待補項目，不重查已完成項目。
- `sources` 為通用鍵值（`moi` 加自訂鍵，如範例的 OOO／XX），值為 `verified` 已完整查核／`limited` 未完整讀取／`pending` 待查證；標籤由資料帶入，UI 通用顯示。

## 匯入後

- 回報使用者：匯入筆數、已登錄格數、查核狀態、warnings 與待查證項。
- 新社區第一次匯入完成會自動加入房價／獲利率比較與捷運地圖勾選；使用者手動取消後，更新匯入不重新加回。
- 之後更新只抓匯入日後的新資料，增量合併，不整批重匯。
