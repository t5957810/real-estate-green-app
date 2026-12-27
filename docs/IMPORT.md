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
| `sourceSummaries` | 資料來源摘要通用陣列，每列 `{source, status, count, avgUnitPriceWan, minUnitPriceWan, maxUnitPriceWan, queriedAt, url, note}`，各來源分開列不合併；欄位與 UI 對照見下節，缺欄 warnings 逐列明列 |
| `discrepancies` | 差異與待查證項清單，逐項寫明 |
| `verification` | 資料查核 `{status, checkedAt, items, sources, note}`，見下節 |
| `queriedAt` | 本次查詢日期（YYYY-MM-DD） |
| `matrixSkeleton` | 銷售表只列已登錄時填 `"registered_only"`，缺格顯示「—」不代表無此戶 |

其他基本資訊欄位（公設比、管理費、基地面積、構造、格局坪數、車位總數、建築師、代銷、營造等）同理：查證確認才寫，查不到畫面標待查證；自行加入 OOO／XX 時註明來源、衝突並列，見 EXTENDING.md。

## sourceSummaries（資料來源卡，欄位寫死）

社區頁「資料來源」三張卡與「來源與差異」清單只讀這一組欄位。**UI 只在 `status: "verified"` 時顯示筆數與均價**；`status` 缺漏、寫錯值或 `"pending"` 時，整列顯示「待查證，尚無筆數與均價」，`note` 裡寫了筆數也不會被讀出來。查證完成不得留 `pending`。

每列欄位與顯示位置對照：

| 欄位 | 必填 | 型別 | 顯示位置 |
|---|---|---|---|
| `source` | 是 | 字串（實際來源名稱） | 卡片標題、「來源與差異」列首 |
| `status` | 是 | `"verified"` 已查證／`"pending"` 待查證（只有這兩個值；`limited` 是 verification 用的，不要寫在這裡） | 卡片右上「已查證／待查證」標籤；verified 才顯示下面數字列 |
| `count` | verified 必填 | 數字（該來源筆數，同口徑：預售／成屋分開記時在 note 寫明口徑） | 數字列「N 筆」；「來源與差異」同列 |
| `avgUnitPriceWan` | verified 且 count > 0 必填 | 數字（均價，萬／坪） | 數字列「均價 X 萬/坪」。欄位名就是 `avgUnitPriceWan`，不要寫 `avg`／`avgPrice`／`unitPriceAvgWan`，寫錯 warnings 會指出 |
| `minUnitPriceWan`／`maxUnitPriceWan` | 選填 | 數字（單價最低／最高，萬／坪） | 數字列「單價 X–Y 萬/坪」；填須兩欄都填，只填一欄不顯示 |
| `queriedAt` | verified 必填 | `"YYYY-MM-DD"` | 數字列「查詢日期 …」；「來源與差異」同列 |
| `url` | 選填 | 字串（查詢連結，沒有留空字串） | 卡片標題連結 |
| `note` | 選填 | 字串 | 卡片下方小字：查詢名、查詢期間、與其他來源差額原因。筆數與均價不要只寫在這裡 |

完整範例（三來源都查證完成，虛構數字，勿直接匯入）：

```json
"sourceSummaries": [
  {
    "source": "內政部實價登錄",
    "status": "verified",
    "count": 48,
    "avgUnitPriceWan": 52.3,
    "minUnitPriceWan": 44.1,
    "maxUnitPriceWan": 61.8,
    "queriedAt": "2026-01-15",
    "url": "https://plvr.land.moi.gov.tw/",
    "note": "查詢名「範例社區」，預售逐筆；與 OOO 差 2 筆為內政部尚未收錄，待下次更新核對"
  },
  {
    "source": "OOO",
    "status": "verified",
    "count": 50,
    "avgUnitPriceWan": 52.6,
    "minUnitPriceWan": 44.1,
    "maxUnitPriceWan": 61.8,
    "queriedAt": "2026-01-15",
    "url": "",
    "note": "查詢名「範例社區」，成屋＋預售逐筆為主來源；差額逐筆見 discrepancies"
  },
  {
    "source": "XX",
    "status": "verified",
    "count": 50,
    "avgUnitPriceWan": 52.6,
    "minUnitPriceWan": 44.1,
    "maxUnitPriceWan": 61.8,
    "queriedAt": "2026-01-15",
    "url": "",
    "note": "銷售表結構以 XX 為準，整欄未賣欄位以 OOO 補欄"
  }
]
```

- 均價口徑：用該來源逐筆單價平均，排除特殊交易與疑重複（與社區卡均價推算、單價範圍同口徑）；來源彙總均價口徑不同時在 `note` 寫明，不混算。
- 尚未查證的來源整列只寫 `{ "source": "OOO", "status": "pending", "note": "待查證" }`，不要先填 count／均價又留 pending（warnings 會指出矛盾）。
- 缺欄不擋匯入：伺服器在 warnings 逐列明列缺哪欄（缺 status、verified 缺 count／avgUnitPriceWan／queriedAt、pending 卻帶筆數、欄位名寫錯、完全未帶 sourceSummaries），補齊後再匯入一次即可；舊資料照常顯示。
- 社區列表卡「均價」優先用匯入彙總 `data.aggregate.avgUnitPriceWan`（有填 `avgLabel` 時標示該口徑）；沒填 aggregate 時伺服器依已匯入明細單價推算（排除特殊交易與疑重複），不必為卡片均價另填欄位，但來源卡均價仍須照上表填 `avgUnitPriceWan`。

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
7. **來源摘要**：`sourceSummaries` 各來源分開列，照下節完整範例填 `status`／`count`／`avgUnitPriceWan`／`queriedAt`（筆數與均價不要只寫在 `note`，UI 不讀 note 裡的數字）；筆數多者為主、衝突並列不合併。內政部筆數與最新交易日期異常時先懷疑漏旬批次，不要先結論未發布。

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

七項逐項意思（`items` 七個布林，查完該項才填 `true`，沒查填 `false`，不要省略欄位）：

| 鍵 | 顯示名 | 查什麼 |
|---|---|---|
| `transactions` | 成交筆數對帳 | 各來源筆數同口徑對帳、差額逐筆說明、重複列查證不補 |
| `buildingStructure` | 棟別門牌欄結構 | 多棟／單棟判定、門牌欄不是棟別、欄名與明細戶別一致 |
| `salesMatrix` | 銷售表對帳 | 格數＝已登錄＋未登錄＋無此戶、整欄未賣補欄、總戶拆分對齊 |
| `basicInfo` | 基本資訊 | 總戶數拆分、地址、建商／公設／格局等逐欄查證或標待查證 |
| `schoolDistrict` | 學區里鄰 | 以教育局官方里鄰劃分查國小／國中，不用平台標示代替 |
| `ageBasis` | 屋齡依據 | 完工／屋齡依據年月查證，不只看建造執照 |
| `specialTransactions` | 特殊交易標記 | 特殊關係、債權債務、解約逐筆標記正確 |

- 查證完成寫法：七項全 `true` ＋ `status: "complete"` ＋ `checkedAt` 查核日期（YYYY-MM-DD）＋ `sources` 每來源狀態 ＋ `note` 摘要，畫面顯示「資料查核完成」。七項全 true 才可標 `complete`，未全過標 `partial` 並在 `note` 寫明缺哪幾項與原因，畫面顯示「查核待補 N/7」與缺項；標 complete 但未全 true 伺服器強制改 partial 並警告。
- 未完成不要整組不寫：已查的填 `true`、未查的填 `false`，下次只補待補項目、不重查已完成項目。完全不帶 `verification` 畫面顯示「尚未查核」。
- `sources` 為通用鍵值（`moi` 內政部加自訂鍵，如範例的 OOO／XX，鍵名英文字母開頭、英數與 `-_`、最長 20 字），值為 `verified` 已完整查核／`limited` 未完整讀取（如只讀到彙總，資料以其他來源補齊）／`pending` 待查證；與 `sourceSummaries` 的 `status` 分開：來源卡 verified 不等於查核 sources verified，兩邊都要填、狀態要一致（來源已查證完成就不要在 sources 留 pending）。
- 資料更新後受影響項目自動降為待複查（帶新明細／銷售表／基本資訊變動且未同時帶新 verification 時）；匯入未帶 verification 保留既有查核不清除。

## 生活機能與捷運步行（新增社區同趟完成）

兩者機制不同，不要以為匯入成交資料就會自動長出來：

- **捷運步行自動**：`data.address` 填正確門牌，importData 匯入時伺服器自動定位並沿街道算到各捷運站出口的步行分鐘存 `data.mrtWalk`、上捷運地圖；結果或待補原因回 warnings（定位信心不足不猜座標，查證正確門牌後更新匯入即自動補上）。車站清單目前只有北投／新北投／永安市場站，社區不在涵蓋範圍時 warnings 明示、不用人工改地圖資料檔。
- **生活機能要自己試算**：它是 client 靜態試算資料（`client/src/life-circle-data.ts`），不是 importData 欄位，伺服器不會自動產生；沒試算社區頁就顯示「待試算」。新增社區第一次匯入完成時 warnings 會列這項待辦，查證端同趟做完、不要留到使用者截圖才發現：
  1. 以社區門牌座標為起點，試算 13 項（超市市場／便利商店／餐飲／大型商業／幼兒園／學校／藥局／診所醫院／牙科／公園運動／文化社區／公車站／車站）：醫療三項（藥局／診所醫院／牙科）用健保署健保特約醫事機構名冊，其餘用 OpenStreetMap 地點；沿街道步行距離除以 80 公尺／分（未計紅綠燈），每項記最近分鐘 `minutes`、最近地點 `nearest`、15 分鐘內收錄數 `count15`（車站 `count15: null`）。分類口徑與限制見 life-circle-data.ts 檔頭與 `LIVING_AMENITY_SOURCE`（量販歸超市市場、大型商業只留百貨／購物中心／夜市、最近學校不等於學區等），誤標地點排除後重算、不只修被指出的那筆。
  2. 結果寫入 `LIVING_AMENITY_BY_SLUG["<slug>"] = { name, city, district, items: { "超市市場": { minutes, nearest, count15 }, …13 項 } }`；試算日期寫 `LIVING_AMENITY_DATE`（YYYY-MM-DD）。
  3. 機車 10 分鐘標準（選用）：沿實際機車道路路網算行駛分鐘，寫入 `LIVING_AMENITY_MOTO_BY_SLUG["<slug>"]`（每項 `{ minutes, nearest, count10 }`）；沒算時切換機車標準自動退回步行資料顯示，不顯示假數字。
  4. 捷運地圖清單版（選用）：社區在已建車站涵蓋範圍時，把社區加進 `LIVING_AMENITY_CONFIGS` 對應地區設定的 `communities`（含 slug），地圖底部清單才看得到。
  5. 改完 client 資料檔要重新建置才生效；建置與 typecheck 通過後回報試算日期與 13 項結果。座標只能用代表點時寫 `representativeNote` 標明待查證，不假裝精確門牌。

## 匯入後

- 回報使用者：匯入筆數、已登錄格數、查核狀態、warnings 與待查證項；warnings 有 sourceSummaries 缺欄或生活機能待辦時先補齊再回報完成，不要把缺欄警告當成功略過。
- 新社區第一次匯入完成會自動加入房價／獲利率比較與捷運地圖勾選；使用者手動取消後，更新匯入不重新加回。
- 之後更新只抓匯入日後的新資料，增量合併，不整批重匯。
