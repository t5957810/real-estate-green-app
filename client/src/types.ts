import { api, type ApiResponse } from "./api";
import type { WalkMinutes } from "./mrt-walk-data";

/** 步行時間選擇：單一分鐘數，或「全部」三種範圍同時顯示。
 *  偏好存 5／10／15 或 "all"。 */
export type WalkMinutesSelection = WalkMinutes | "all";
/** 要畫的範圍圖層（由大到小疊，內圈蓋在外圈上不被遮住）。 */

/** 獲利率比較時間區間：轉手時間看該組最後一筆（賣出）成交日，
 *  買入時間看該組第一筆（買進）成交日，兩條件同時生效（AND）。
 *  買入時間為單一下拉選單：全部年份，或「YYYY年後買入」
 *  （from:YYYY，買入日在 YYYY/1/1 含以後），預設 2024 年後買入
 *  （房價轉折點）。選項年份動態依實際買入年份決定（社區頁看
 *  本社區、外層看目前勾選／篩選到的社區）：最早買入年到今年，
 *  不顯示資料還沒那麼久的年份；相鄰年份組數相同只保留較晚的
 *  有變化邊界年份；目前已選年份即使被修剪也保留顯示。 */
/** 時間區間（轉手／成交共用）：全部／近1／2／3年常用選項，
 *  或自訂起訖年月 custom:YYYY-MM:YYYY-MM（v1.12.33 使用者要求：
 *  除了近三年常用選項，時間區間可以選擇）。自訂含起始月與結束月
 *  整月；值直接存既有偏好鍵（session＋伺服器），舊值不變。 */
export type CompareSellWindow = "all" | "1y" | "2y" | "3y" | `custom:${string}`;
export type CompareBuyWindow = "all" | `from:${number}`;
/** 買入時間下拉年份下限（不出現 2000 年以前選項；實際起始年
 *  依資料最早買入年份往後，不固定從 2000 年列起）。 */
export const BUY_WINDOW_MIN_YEAR = 2000;
/** 買入時間預設：2024 年後買入（首次進入與無偏好時；改選後存偏好記住）。 */
export const DEFAULT_COMPARE_BUY_WINDOW: CompareBuyWindow = "from:2024";
/** 買入時間選項年份（全部年份回 null）。 */

/** 自訂起訖年月解析：格式或月份不符、起晚於訖回 null。 */
export interface CustomMonthRange {
  fromYear: number;
  fromMonth: number;
  toYear: number;
  toMonth: number;
}

/** 獲利王／賠售王排名基準：金額（預設，維持原口徑）／獲利率／年化獲利率。 */
export type CompareKingBasis = "amount" | "pct" | "annual";
/** 比較表排序一條條件（獲利率／房價兩表共用形狀、各記各的偏好）：
 *  key 為欄位鍵（各表自己定義）、dir 升／降。狀態為條件陣列，
 *  陣列順序＝優先順序（依點選順序加入），與明細多條件排序同模式。 */
export interface CompareTableSort {
  key: string;
  dir: "asc" | "desc";
}
/** 捷運地圖社區步行清單多條件排序（v1.16.7 長清單規則：搜尋／
 *  過濾在上方共用篩選卡，清單本身加排序與分頁）：minutes 步行
 *  分鐘、distance 步行距離、price 金額中位（隨單價／總價切換）、
 *  count 成交筆數、name 名稱；空陣列＝預設步行分鐘近到遠。 */
export type WalkSortKey = "minutes" | "distance" | "price" | "count" | "name";
export interface WalkSortRule {
  key: WalkSortKey;
  dir: "asc" | "desc";
}
/** 步行清單排序偏好正規化（session／伺服器共用）：只留合法
 *  key＋dir、同 key 去重保留第一條；不是陣列回 null。 */

/** 生活機能分析清單多條件排序（v1.23.0 template）：avg 平均
 *  最近分鐘（預設排名）、within5 五分鐘內項目數、worst 最慢
 *  項目分鐘、name 名稱；空陣列＝預設平均近到遠。 */
export type LifeSortKey = "avg" | "within5" | "worst" | "name";
export interface LifeSortRule {
  key: LifeSortKey;
  dir: "asc" | "desc";
}

export interface ViewState {
  slug?: string | null;
  scroll?: Record<string, number>;
  homeQuery?: string;
  /** 首頁縣市過濾多選（縣市名陣列；舊版單一字串讀取時正規化）。 */
  homeCity?: string[];
  /** 首頁行政區過濾多選（「縣市|行政區」陣列，含行政區待查證哨兵值）。 */
  homeDistrict?: string[];
  /** 首頁生活圈過濾多選（生活圈名陣列；舊版單一字串讀取時正規化）。 */
  homeLifeCircle?: string[];
  /** 首頁建商過濾多選（建商名陣列，含建商待查證哨兵值；舊版單一字串讀取時正規化）。 */
  homeBuilder?: string[];
  /** 首頁類型過濾多選（預售屋／成屋等實際類型，含類型待查證哨兵值）。 */
  homeType?: string[];
  /** 首頁查核狀態過濾多選（complete／partial／unchecked）。 */
  homeVerification?: string[];
  /** 我的最愛社區 slug 陣列（與伺服器偏好同步保存）。 */
  homeFavorites?: string[];
  /** 社區列表只看最愛開關（與伺服器偏好同步保存）。 */
  homeFavoritesOnly?: boolean;
  /** 首頁 tab：社區列表／獲利率比較／房價比較／捷運地圖，重載還原。 */
  homeTab?: "list" | "compare" | "price" | "map";
  /** 置頂搜尋卡縮起狀態（四 tab 共用一份，與伺服器偏好同步保存）。 */
  homeCompactCollapsed?: boolean;
  /** 捷運地圖顯示車站 id 陣列（可多站一起）與步行分鐘，重載還原。 */
  homeMapStations?: string[];
  homeMapMinutes?: WalkMinutesSelection;
  /** 捷運地圖搜尋／縣市／行政區／生活圈／建商／類型過濾多選（與其他三頁分開記）。 */
  mapQuery?: string;
  mapCity?: string[];
  mapDistrict?: string[];
  mapLifeCircle?: string[];
  mapBuilder?: string[];
  mapType?: string[];
  /** 捷運地圖勾選的社區 slug（與伺服器偏好同步保存，與兩比較頁分開）。 */
  mapSelection?: string[];
  /** 捷運地圖成交時間區間（單價／總價範圍用，預設近1年，與伺服器偏好同步保存）。 */
  mapWindow?: CompareSellWindow;
  /** 捷運地圖金額顯示：單價／總價範圍切換（預設單價，與伺服器偏好同步保存）。 */
  mapPriceMode?: "unit" | "total";
  /** 社區步行清單排序條件／每頁筆數（與伺服器偏好同步保存）與
   *  目前頁碼（session，重載還原；搜尋／過濾／排序／每頁筆數
   *  改變回第 1 頁）。 */
  mapWalkSort?: WalkSortRule[];
  mapWalkPerPage?: number;
  mapWalkPage?: number;
  /** 捷運地圖縮放倍率與中心（重置位置清除，與伺服器偏好同步保存）。 */
  mapZoom?: number;
  mapCenter?: { lat: number; lng: number } | null;
  /** 示意備援圖視角（縮放倍率與平移，與伺服器偏好同步保存）。 */
  mapStaticView?: { k: number; tx: number; ty: number };
  /** 房價比較勾選的社區 slug（與伺服器偏好同步保存，與獲利率頁分開）。 */
  priceSelection?: string[];
  priceQuery?: string;
  /** 房價比較縣市／行政區／生活圈／建商過濾多選（與其他兩頁分開記）。 */
  priceCity?: string[];
  priceDistrict?: string[];
  priceLifeCircle?: string[];
  priceBuilder?: string[];
  priceType?: string[];
  /** 房價比較房型過濾多選（1房／2房／3房／4房(含以上)，有格局未顯示成交時另含該項；空陣列＝全部房型）。 */
  priceLayout?: string[];
  /** 房價比較成交過濾：全部／有成交／尚無成交。 */
  priceTrade?: "all" | "has" | "none";
  /** 房價比較成交時間區間：全部／近1／2／3年／自訂起訖年月（與伺服器偏好同步保存）。 */
  priceWindow?: CompareSellWindow;
  /** 房價比較成交年份條件：全部年份／該年後成交（from:YYYY）。 */
  priceFromYear?: CompareBuyWindow;
  /** 房價比較總價／單價區間（與伺服器偏好同步保存；null＝回預設極值）。 */
  priceRange?: TxPriceRange | null;
  /** 房價比較單價門檻統計（萬/坪，與伺服器偏好同步保存；
   *  null＝關閉，只算符合占比、不影響中位／排名／走勢）。 */
  priceUnitThreshold?: number | null;
  /** 房價比較總價門檻統計（萬，與單價門檻分開保存、同時顯示；
   *  null＝關閉，只算符合占比、不影響中位／排名／走勢）。 */
  priceTotalThreshold?: number | null;
  /** 成交明細控制組手動縮合狀態（與伺服器偏好同步保存，重進保留）。 */
  txControlsCollapsed?: boolean;
  /** 獲利率比較勾選的社區 slug（與伺服器偏好同步保存）。 */
  compareSelection?: string[];
  compareQuery?: string;
  /** 獲利率比較縣市過濾多選（與主頁縣市過濾分開記）。 */
  compareCity?: string[];
  /** 獲利率比較行政區過濾多選（與主頁行政區過濾分開記）。 */
  compareDistrict?: string[];
  /** 獲利率比較生活圈過濾多選（與主頁生活圈過濾分開記）。 */
  compareLifeCircle?: string[];
  /** 獲利率比較建商過濾多選（與主頁建商過濾分開記）。 */
  compareBuilder?: string[];
  compareType?: string[];
  /** 獲利率比較房型過濾多選（1房／2房／3房／4房(含以上)，有格局未顯示轉手時另含該項；空陣列＝全部房型）。 */
  compareLayout?: string[];
  /** 獲利率比較轉手過濾：全部／有轉手／尚無轉手。 */
  compareResale?: "all" | "has" | "none";
  /** 獲利率比較轉手時間區間（與伺服器偏好同步保存）。 */
  compareSellWindow?: CompareSellWindow;
  /** 獲利率比較買入時間條件（與伺服器偏好同步保存；舊值讀取時
   *  正規化轉成全部年份或年後買入，見 normalizeCompareBuyWindow）。 */
  compareBuyWindow?: CompareBuyWindow;
  /** 獲利王／賠售王排名基準（與伺服器偏好同步保存）。 */
  compareKingBasis?: CompareKingBasis;
  /** 獲利率比較表排序（欄位＋升降，與伺服器偏好同步保存）。 */
  compareTableSort?: CompareTableSort[];
  /** 房價比較表排序（欄位＋升降，與伺服器偏好同步保存）。 */
  priceTableSort?: CompareTableSort[];
  prefs?: unknown;
  txPage?: Record<string, number>;
}

/** 建築結構：multi=多棟（A棟 A1戶型）、single=單棟（A–I 是戶型/戶別欄，不是棟別）、
 *  unknown=待確認（不亂標棟別）。由查證匯入時依建案棟數與銷售表結構判定寫入 data。 */
export type BuildingStructure = "multi" | "single" | "unknown";

export type HomeData = ApiResponse<typeof api, "getHome">;
export type ProjectData = ApiResponse<typeof api, "getProject">;
export type Tx = ProjectData["transactions"][number];
export type Cell = ProjectData["cells"][number];
/** 從最高／最低卡、王卡點進社區頁時要定位的銷售表格與交易筆。 */
export interface OpenCellTarget {
  building: string;
  unit: string;
  floor: number;
  txId: number;
}

export interface Aggregate {
  source: string;
  sourceUrl: string;
  registeredCount: number;
  avgLabel?: string;
  avgUnitPriceWan: number;
  maxUnitPriceWan: number;
  minUnitPriceWan: number;
  // 部分社區匯入用 unitPriceAvgWan 命名，讀取相容
  unitPriceAvgWan?: number;
  unitPriceMaxWan?: number;
  unitPriceMinWan?: number;
  soldUnits: number;
  totalPriceMinWan: number;
  totalPriceMaxWan: number;
  totalPriceMedianWan: number;
  unitPriceMedianWan: number;
  twoRoom: { unitMin: number; unitMax: number; unitAvg: number; unitMedian: number; totalMin: number; totalMax: number; totalMedian: number };
  threeRoom: { unitMin: number; unitMax: number; unitAvg: number; unitMedian: number; totalMin: number; totalMax: number; totalMedian: number };
  byBuilding: Record<string, number>;
  twoRoomCount: number;
  threeRoomCount: number;
  note: string;
}
export interface SourceSummary {
  source: string;
  url?: string;
  queriedAt?: string;
  status?: "verified" | "pending";
  count?: number;
  avgUnitPriceWan?: number;
  maxUnitPriceWan?: number;
  minUnitPriceWan?: number;
  note?: string;
}
/** 社區查詢別名（通用鍵值）：moi 內政部、其餘來源用自訂鍵
 *  （如 OOO、XX）、other 其他（可多個）。全部選填；與社區
 *  名稱相同或重複者伺服器自動去重。畫面通用顯示鍵名與別名，
 *  不寫死特定來源鍵。 */
export interface CommunityAliases {
  moi?: string;
  other?: string[] | string;
  [sourceKey: string]: string | string[] | undefined;
}
/** 別名來源標籤：moi 顯示「內政部」，自訂鍵照鍵名顯示。 */

export interface ProjInfo {
  status?: "imported" | "pending" | "updating";
  /** 銷售表骨架口徑：registered_only
   *  ＝只列來源逐筆已登錄格，未登錄戶別／樓層骨架待查證、不補格，
   *  缺格顯示「—」不代表無此戶，表頭未登錄標待查證不寫 0 戶。 */
  matrixSkeleton?: "registered_only";
  updateRequested?: boolean;
  updateRequestedAt?: string | null;
  address?: string;
  addressNote?: string;
  totalUnits?: number;
  completion?: string;
  totalFloors?: number;
  zoning?: string;
  managementFee?: string;
  siteAreaPing?: number;
  structure?: string;
  publicRatio?: string | number;
  layouts?: string;
  /** 總格局分布戶數（查證匯入時寫入，如 {"2房":80,"3房":240,"店面":2}，
   *  合計須等於 totalUnits）：預售總銷卡「剩餘可賣」優先以銷售表同欄推定
   *  房型與估價，總格局分布用於判定銷售表不可見戶的房型，或無銷售表時
   *  減已賣估算；「店面」為一樓店面總間數，剩餘店面另列以已賣店面平均
   *  估、不混入住家房型平均。未寫時不可見差額標待查證不硬估。 */
  layoutTotals?: Record<string, number>;
  parkingType?: string;
  parkingCount?: number;
  architect?: string;
  salesAgent?: string;
  propertyType?: string;
  buildingStructure?: BuildingStructure;
  buildingCount?: number;
  schoolDistrict?:
    | string
    | { elementary?: string; juniorHigh?: string; source?: string; note?: string };
  /** 生活圈（自由填寫）：主頁卡片標籤顯示、過濾篩選用。
   *  查證匯入時寫入，來源寫 lifeCircleSource；查不到留空
   *  待查證、不猜，卡片不顯示標籤。 */
  lifeCircle?: string;
  lifeCircleSource?: string;
  queriedAt?: string;
  /** 通用來源連結（使用者提供或查證帶入）：label 為來源名稱。 */
  sourceLinks?: { label: string; url: string }[];
  moiNote?: string;
  note?: string;
  /** 查詢別名（各來源名稱不一致時填，通用鍵值：moi 內政部、
   *  其餘來源自訂鍵）：新增社區表單或社區頁「編輯
   *  別名」補填，存 data.aliases；查證時每個來源優先用該來源別名
   *  查詢、其次 other、最後社區名稱，首頁與獲利率比較搜尋也
   *  搜得到別名。匯入未帶或帶空值不清除（伺服器保護）。 */
  aliases?: CommunityAliases;
  aggregate?: Aggregate;
  /** 銷售表對帳（查證匯入時寫入）：unregistered 為對帳後未登錄戶數
   *  （已扣除無此戶格），nonexistentCells 為無此戶格數（位置已知時
   *  格子 status="nonexistent"、位置未知時只記格數、格子暫顯示未登錄），
   *  outsideUnits 為不在銷售表內的戶數（如1樓店面），invisibleUnits 為
   *  銷售表未可見的住家戶數。invisibleEstimate="distribution" 僅在查證
   *  已確認不可見戶數、且明確要求依已知欄位房型分布推估時寫入；
   *  invisibleEstimateNote 標明推估來源。
   *  未寫時不可見戶維持待查證、不硬估。 */
  matrixNote?: {
    cells: number;
    registered: number;
    unregistered: number;
    totalUnits: number;
    invisibleUnits: number;
    nonexistentCells?: number;
    outsideUnits?: number;
    /** 無此戶格所在欄位（如某欄2格無此戶、樓層位置待查證）：
     *  剩餘推估自該欄房型戶數扣減，不猜樓層。未寫時自房型未定扣減。 */
    phantomColumns?: string[];
    invisibleEstimate?: "distribution";
    invisibleEstimateNote?: string;
  };
  /** 總戶數拆分（查證匯入時寫入，如 {residential:75, storefront:2}；
   *  有一般事務所另寫 office，基本資料與格局分佈都另列）：
   *  銷售表通常只含住家樓層，未登錄＝住家總戶－已登錄住家，
   *  矩陣格數大於住家總戶時多出的格是無此戶、不算未登錄。
   *  拆分來源寫 totalUnitsNote，各來源不一致並列不合併。 */
  unitBreakdown?: { residential?: number; storefront?: number; office?: number };
  /** 整欄未賣欄位的已知房型（查證匯入時寫入，如 {"A2":"3房"}，
   *  key 可為戶別或「棟|戶別」）：XX 整欄未賣不顯示的欄位補欄後，
   *  房型已知者以該房型已賣平均估，不列房型未定推估。 */
  columnLayouts?: Record<string, string>;
  /** 總戶數來源不一致說明（查證匯入時寫入）：各來源總戶數不同時並列
   *  寫明（如某來源含社福戶、另一來源不含），畫面基本資料總戶數列
   *  以住家＋店面分開寫、總計顯示區間，說明收進列旁 ⓘ，不選定單一說法。 */
  totalUnitsNote?: string;
  salesReport?: { source: string; date: string; soldApprox: number; registeredThen: number; askingPrice: string };
  discrepancies?: string[];
  /** 資料來源連結；note 選填——部分匯入只寫 label／url，
   *  渲染一律以空字串處理，不得假設 note 必存在（缺 note
   *  時直接讀 s.note.includes 會拋錯、整頁空白）。 */
  sources?: { label: string; url: string; note?: string }[];
  sourceSummaries?: SourceSummary[];
  /** 資料查核（通用查核清單）：逐案查核工作驗證後以
   *  importData 寫入 data.verification，UI 只顯示不自行標
   *  complete。status=complete 僅當 items 七項全 true；
   *  sources 為通用鍵值（moi 內政部、其餘自訂來源鍵），
   *  limited＝該來源未完整讀取（如只讀到彙總），資料以其他
   *  來源補齊並交叉查證。無此欄位＝尚未查核。項目清單見
   *  VERIFICATION_TEMPLATE，來源通用顯示鍵名與狀態。 */
  verification?: {
    status?: "complete" | "partial";
    checkedAt?: string;
    items?: Partial<Record<VerificationItemKey, boolean>>;
    sources?: Record<string, VerificationSourceState>;
    note?: string;
  };
  /** 預售總銷口徑（查證匯入時寫入）：imported=預售逐筆已匯入可加總；
   *  not_imported=預售逐筆未匯入（如成屋案只知預售筆數），knownCount 為已知預售筆數；
   *  none=查證確認無預售期資料（舊案各來源預售皆 0 筆），
   *  畫面改顯示「首登總價加總（估）」並標明非預售總銷；
   *  unknown=待查證。未寫時畫面依 propertyType 與明細標示推定（差異說明
   *  明寫預售 0 筆者視同 none）。totalWan/units 為已查證的真預售總銷
   *  加總（逐筆未匯入時存彙總），有值時絕不改用首登估計。 */
  presaleSales?: {
    status?: "imported" | "not_imported" | "none" | "unknown";
    knownCount?: number;
    totalWan?: number;
    units?: number;
    note?: string;
  };
}

/* 成交明細多條件排序：依優先順序逐條比，第一條件相同才比第二條件。
   條件可全部移除；sortRules 為空時依預設成交日期新到舊排序，
   摘要顯示「預設」。sortKey/sortDir 為舊版單一排序欄位，保留作相容
   （載入舊偏好時轉成一條規則，寫入時同步第一條規則、空時同步預設），
   實際排序以 sortRules 為準。 */

export type SortKey = "date" | "unit" | "total" | "area" | "floor" | "unitName" | "rise" | "fall";
export interface SortRule {
  key: SortKey;
  dir: "desc" | "asc";
}

/** 單價走勢圖區間（舊欄位，v1.12.53 起為共用時間選項的鏡像）：
 *  1y/2y/3y/all 以各建案最新成交月為基準往前算；
 *  custom 為下拉選定的絕對起訖年月（"YYYY-MM"）。 */
export type ChartRange =
  | { mode: "1y" | "2y" | "3y" | "all" }
  | { mode: "custom"; start: string; end: string };

/** 社區頁共用時間選項（v1.12.53 使用者要求四處同一狀態）：
 *  銷售表上方控制組、往下滑置頂面板、成交明細時間區間、社區
 *  單價走勢圖共用同一份，任一處改其他三處即時跟上，存共用
 *  偏好全建案記住。選項同步、涵蓋口徑各 surface 保留並註明：
 *  近 N 年銷售表以資料最新年份為基準（該年起算 N 個曆年）、
 *  明細以今天往前 N 年、走勢以最新成交月往前 12/24/36 個月；
 *  逐年多選銷售表以每戶最新一筆判定淡化、明細逐筆過濾、走勢
 *  只畫選定年份月份；自訂起訖年月四處同一絕對區間（含起訖月）。
 *  years／range 切換模式時保留，回到該模式草稿還在。 */
export type DateSelectionMode = "all" | "1y" | "2y" | "3y" | "customYears" | "range";
export interface CommunityDateSelection {
  mode: DateSelectionMode;
  /** 逐年多選年份（新到舊）。 */
  years: number[];
  /** 自訂起訖年月（套用後保留）。 */
  range: CustomMonthRange | null;
}

/** 明細價格區間（總價萬／單價萬每坪）：null＝該社區最低／最高預設值。 */
export interface TxPriceRange {
  totalMin: number | null;
  totalMax: number | null;
  unitMin: number | null;
  unitMax: number | null;
}
/** 價格區間偏好正規化（明細依社區與房價比較共用同一驗證）：
 *  只留四欄合法數值（有限、非負）或 null，壞值丟棄回預設
 *  最低／最高；全 null 或格式不符回 null（＝未套用區間）。 */

export interface Prefs {
  building: string;
  query: string;
  sortKey: string;
  sortDir: "desc" | "asc";
  sortRules: SortRule[];
  perPage: number; // 0 = 全部
  filterBuildings: string[];
  filterRooms: string[];
  filterSources: string[];
  viewMode: "matrix" | "list";
  excludeSpecial: boolean;
  /** 明細王冠過濾（全建案共用記住）：勾選只顯示該王賣出列，兩者可同勾（聯集）。 */
  onlyProfitKing: boolean;
  onlyLossKing: boolean;
  /** 單價走勢圖區間舊欄位（dateSelection 鏡像，勿直接改）。 */
  chartRange: ChartRange;
  /** 社區頁共用時間選項（v1.12.53）：銷售表上方、置頂面板、
   *  成交明細、單價走勢四處同一份，任一處改全跟上；全建案
   *  共用記住。txDateRange／chartRange 為其鏡像（舊版相容）。 */
  dateSelection: CommunityDateSelection;
  /** 成交明細時間區間舊欄位（dateSelection 鏡像，勿直接改）。 */
  txDateRange: CompareSellWindow;
  /** 成交明細總價／單價區間過濾（v1.12.52 使用者要求）：價格範圍
   *  是各社區自己的最低／最高，絕對值不能全建案共用一份，改依
   *  slug 各存一份；欄位 null＝用該社區目前最低／最高值（預設），
   *  資料更新後預設值跟著新資料走，不被舊絕對值卡住。 */
  txPriceRanges: Record<string, TxPriceRange>;
  /** 最後保存時間（ms）：遷移舊的每建案偏好時取最近一份用。 */
  savedAt?: number;
}

export interface TxPriceBounds {
  totalMin: number;
  totalMax: number;
  unitMin: number | null;
  unitMax: number | null;
}

export type UnitPriceBasis =
  | "deducted"
  | "included"
  | "none"
  | "unknown";

export type UnitPriceBasisCounts = Record<UnitPriceBasis, number>;

/** 口徑變更對照表（社區頁與房價比較同一判定）：只看計入成交（classifyPriceTx 排除疑重複、解約、
 *  特殊交易、無單價、日期無法解析），同戶依成交日排序，每筆與
 *  前一筆計入成交比單價口徑，不同者登記 tx id → 前筆／本筆口徑。
 *  特殊交易夾在中間不遮住前一筆一般交易。 */
export type UnitPriceBasisChange = { from: UnitPriceBasis; to: UnitPriceBasis };

export interface FirstFloorRule {
  storefrontTotal: number;
  /** 依規則視為無此戶的1F住家欄位格 key（棟|戶別|1）。 */
  nonexistentKeys: Set<string>;
  /** 專屬店面欄 key（棟|戶別，整欄只有1F）。 */
  dedicatedStorefrontColumns: Set<string>;
}

export interface MatrixReconcile {
  cells: number;
  registeredCells: number;
  /** 未登錄格數（已扣除一樓店面規則的無此戶格，含位置未知無此戶格）。 */
  unregisteredCells: number;
  /** 位置已知的無此戶格數（status="nonexistent"＋一樓店面規則格）。 */
  nonexistentCells: number;
  /** 無此戶格數但位置未知（暫顯示未登錄、統計不計入）。 */
  phantomCells: number;
  /** 對帳後未登錄戶數＝未登錄格－位置未知無此戶格。 */
  unregisteredUnits: number;
  /** 已賣唯一戶中不在銷售表內的戶數（如1樓店面已售）。 */
  outsideSoldUnits: number;
  /** 表外已賣戶是否全為店面（文案標示用）。 */
  outsideSoldAllStorefront: boolean;
  /** 銷售表未可見戶數（總戶－表外已賣－表內實際位置）。 */
  invisibleUnits: number | null;
  /** 一樓店面總間數；null＝未查證或無店面，不套用一樓規則。 */
  firstFloorStorefrontTotal: number | null;
  /** 依一樓店面規則視為無此戶的1F住家欄位格數。 */
  firstFloorNonexistentCells: number;
  /** 依一樓店面規則視為無此戶的格 key（銷售表顯示無此戶用）。 */
  firstFloorNonexistentKeys: Set<string>;
}

export interface ResalePair {
  key: string;
  buy: Tx;
  sell: Tx;
  profitWan: number;
  pct: number;
  layout: string;
  /** 持有年數：買進（第一筆）到賣出（最後一筆）日期差／365.25，
   *  日期只到年月者以該月 15 日計；日期無法解析時 null。 */
  holdingYears: number | null;
  /** 年化獲利率（%）：(賣出總價／買進總價)^(1/持有年數)−1；
   *  持有不足 0.5 年不計（null），避免短持有把年化灌水。 */
  annualPct: number | null;
}
export interface ResaleProfitStats {
  pairs: ResalePair[];
  /** 同戶交易 2 次以上的戶數（含特殊/解約被排除者），空狀態文案用。 */
  multiTxHouseholds: number;
  avgPct: number | null;
  /** 中位數獲利率：與平均同一口徑（全部轉手事件逐組 pct），
   *  排序後中間值、偶數組取中間兩組平均；無轉手時 null。 */
  medianPct: number | null;
  /** 平均／中位數每組轉手價差（萬元）：與獲利率同一口徑逐組 profitWan，
   *  中位數排序後中間值、偶數組取中間兩組平均；無轉手時 null。 */
  avgProfitWan: number | null;
  medianProfitWan: number | null;
  /** 平均／中位年化獲利率（%）：只計持有滿 0.5 年的組；
   *  annualCount 為計入組數、annualExcluded 為不足 0.5 年未計組數。 */
  avgAnnualPct: number | null;
  medianAnnualPct: number | null;
  annualCount: number;
  annualExcluded: number;
  /** 賺/賠/持平組數：逐組轉手事件計（每組＝一位賣出的人），
   *  同戶多次轉手各組分開算，不以戶淨額掩蓋後一位賣家的賠售。 */
  winPairs: number;
  losePairs: number;
  flatPairs: number;
  byLayout: { label: string; count: number; avgProfitWan: number; medianProfitWan: number; avgPct: number; medianPct: number }[];
  /* 獲利王／賠售王不在統計裡定死：依目前排名基準以 pickResaleKing
     從 pairs 選（社區頁與比較頁共用），切換基準即換王。 */
  /** 特殊交易夾在歷次中間的戶（每戶一筆，tx 為該戶第一筆夾中間的
   *  特殊交易、count 為該戶夾中間特殊筆數）：相鄰前後段未計入
   *  pairs，卡片註記列出戶別（見 middleSpecialTxs）。 */
  middleSpecialUnits: { key: string; tx: Tx; count: number }[];
}

export interface PickedKing {
  pair: ResalePair;
  annualFallback: boolean;
}

export type VerificationItemKey =
  | "transactions"
  | "buildingStructure"
  | "salesMatrix"
  | "basicInfo"
  | "schoolDistrict"
  | "ageBasis"
  | "specialTransactions";
export type VerificationSourceState = "verified" | "limited" | "pending";

export type HomeProject = HomeData["projects"][number];

/* ---------- 建商過濾（首頁與獲利率比較共用） ----------
   建商欄位空值／未知／待查證一律視為不明，顯示「建商待查證」不猜；
   篩選用多選面板（建商種類多，膠囊會佔滿畫面），選項附社區數、
   依數量多到少排（同數依社區順序首次出現），不明者另列一項可篩。
   選項依目前縣市／行政區／生活圈範圍縮小，已選建商不在範圍內時不套用
   （偏好保留，換回範圍再套用），與生活圈過濾同一做法；
   範圍內一個都沒選中視同全部建商。 */
