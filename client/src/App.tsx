import { api, type ApiResponse } from "./api";
import { ActionProgressBar, StopLabel, phaseOf } from "./components/ActionProgress";
import { AddCommunitySheet } from "./components/AddCommunitySheet";
import { PropertyTypeTag, completionCardText, knownPropertyType } from "./components/BasicInfo";
import { CopyProjectNameButton, FavoriteButton, normalizeCompareTableSort } from "./components/CompareShared";

import { CloseIcon } from "./components/GlyphIcons";
import { HeaderActionsMenu } from "./components/HeaderActionsMenu";
import { FavoritesOnlyToggle, type FilterOption, HOME_COMPARE_BUILDER_KEY, HOME_COMPARE_BUY_WINDOW_KEY, HOME_COMPARE_CITY_KEY, HOME_COMPARE_DISTRICT_KEY, HOME_COMPARE_KEY, HOME_COMPARE_KING_BASIS_KEY, HOME_COMPARE_LAYOUT_KEY, HOME_COMPARE_LIFE_CIRCLE_KEY, HOME_COMPARE_QUERY_KEY, HOME_COMPARE_RESALE_KEY, HOME_COMPARE_SELECTION_OPEN_KEY, HOME_COMPARE_SELL_WINDOW_KEY, HOME_COMPARE_TABLE_SORT_KEY, HOME_COMPARE_TYPE_KEY, type HomeFilterBarControl, HomeFilterCard, builderLabel, builderOptionsFor, districtOptionsFor, lifeCircleValueOf, matchesBuilder, matchesCity, matchesDistrict, matchesLifeCircle, matchesType, matchesVerification, normalizeMultiSelection, pruneDistrictFilter, pruneLifeCircleFilter, typeOptionsFor, verificationOptionsFor } from "./components/HomeFilter";
import { HOME_MAP_BUILDER_KEY, HOME_MAP_CENTER_KEY, HOME_MAP_CITY_KEY, HOME_MAP_DISTRICT_KEY, HOME_MAP_LIFE_CIRCLE_KEY, HOME_MAP_MINUTES_KEY, HOME_MAP_PRICE_MODE_KEY, HOME_MAP_QUERY_KEY, HOME_MAP_SELECTION_KEY, HOME_MAP_SELECTION_OPEN_KEY, HOME_MAP_STATIC_VIEW_KEY, HOME_MAP_STATIONS_KEY, HOME_MAP_TYPE_KEY, HOME_MAP_WALK_BACKFILL_KEY, HOME_MAP_WALK_PER_PAGE_KEY, HOME_MAP_WALK_SORT_KEY, HOME_MAP_WINDOW_KEY, HOME_MAP_ZOOM_KEY, HomeMapTab } from "./components/HomeMapTab";


import { HOME_PRICE_BUILDER_KEY, HOME_PRICE_CITY_KEY, HOME_PRICE_DISTRICT_KEY, HOME_PRICE_FROM_YEAR_KEY, HOME_PRICE_KEY, HOME_PRICE_LAYOUT_KEY, HOME_PRICE_LIFE_CIRCLE_KEY, HOME_PRICE_QUERY_KEY, HOME_PRICE_RANGE_KEY, HOME_PRICE_SELECTION_OPEN_KEY, HOME_PRICE_TABLE_SORT_KEY, HOME_PRICE_THRESHOLD_KEY, HOME_PRICE_TOTAL_THRESHOLD_KEY, HOME_PRICE_TRADE_KEY, HOME_PRICE_TYPE_KEY, HOME_PRICE_WINDOW_KEY, PriceCompare } from "./components/PriceCompare";

import { ProfitCompare } from "./components/ProfitCompare";
import { ProjectPage, fmtRequestedAt, useStoppableRefresh, useStoppableUpdate } from "./components/ProjectPage";

import { UpdateButton } from "./components/UpdateButton";
import { VerificationTag } from "./components/VerificationTag";
import { MAP_ZOOM_MAX, MAP_ZOOM_MIN, type WalkPriceMode } from "./components/WalkMap";

import { compareSemverClient, fmt, metricFontSize } from "./lib/format";
import { DEFAULT_PREFS, HOME_SCROLL_KEY, SHARED_PREFS_KEY, loadSharedPrefs, normalizePrefs, readViewState, saveViewScroll, savedViewScroll, updateViewState } from "./lib/prefs";

import { pageScrollTop, pageScroller, scrollPageTo, useFloatingLayerOpen } from "./lib/scroll";
import { useDarkMode } from "./lib/theme";
import { aliasValues, normalizeCompareBuyWindow, normalizeCompareSellWindow, normalizeTxPriceRange, normalizeUnitThreshold, normalizeWalkSort } from "./lib/tx";
import { BackToTopButton, DragScrollbar as SharedDragScrollbar } from "./shared/BackToTop";

import { LiquidGlassTabs } from "./shared/LiquidGlassTabs";

import { StopIcon } from "./shared/StopIcon";
import { ToastStack as SharedToastStack, useToasts as useSharedToasts } from "./shared/Toast";
import { DEFAULT_COMPARE_BUY_WINDOW, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type CompareTableSort, type HomeData, type OpenCellTarget, type Prefs, type ProjInfo, type TxPriceRange, type WalkMinutesSelection, type WalkSortRule } from "./types";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

const VERSION = "v1.0.14";

/* 檢查更新偏好鍵（伺服器偏好保存）：自動檢查每日最多一次，
   關閉提示後同版號不再跳、更高版號才再跳。 */
const LAST_UPDATE_CHECK_KEY = "lastUpdateCheckAt";
const DISMISSED_UPDATE_KEY = "dismissedUpdateVersion";
type UpdateCheckResult = ApiResponse<typeof api, "checkForUpdate">;
/* ---------- 共用 template 盤點 ----------
   重複性高功能一律單一共用 template＋參數，調整只改 template 一處：
   - 基本資訊：BASIC_INFO_TEMPLATE＋CommunityBasicInfoTemplate（欄位定義清單）
   - 銷售表：Matrix（cells/latestTxByKey/historyCounts/kingKey/excludeSpecial…）
   - 銷售表王冠徽章：CellKingBadge（獲利王／賠售王共用、全社區同一
     template，皇冠位置只改這一處，不逐社區調整）
   - 走勢圖：TREND_CHART_TEMPLATE＋trendShowPoints/trendPointRadius
     ＋layoutTrendAnnotations（最高/最低/最新標籤合併與防重疊）
     （社區頁 UnitPriceTrendChart 單線、房價比較 PriceTrendChart 多線共用點規則）
   - 成交明細：TxList（搜尋/多條件排序/分頁/徽章，prefs 全社區共用）
   - 總價／單價區間過濾：PriceRangeFilter＋txPriceBounds／
     matchesTxPriceRange（明細過濾區、銷售表控制組、銷售表置頂
     面板、房價比較過濾區共用；明細／銷售表狀態
     prefs.txPriceRanges 依社區各存一份，房價比較獨立偏好一份；
     未套用草稿也共用同一份 PriceDraftStore，任一處打字其他處
     即時跟上，房價比較 scopeLabel 參數化預設極值範圍文字）
   - 房價比較門檻統計：unitThreshold＋thresholdStatsBySlug
     （v1.36.0 改每戶最新一筆判定：時間區間內先取每戶最新
     非特殊交易，再算單價 ≥ 門檻符合戶數／總戶數占比，
     只換比較表占比欄，不動中位／走勢／排名，分母不套價格區間；
     總價／單價區間同口徑 latestPriceItemsPerHousehold）
   - 社區頁時間選項：全部近1/2/3年／逐年多選／自訂起訖年月
     狀態 prefs.dateSelection 一份，銷售表上方、置頂面板、成交
     明細、單價走勢四處共用（含自訂未套用草稿），任一處改全
     跟上；近N年基準口徑各 surface 不同、各處註明
   - 多條件排序：跨工具共用 MultiSortPanel 同步副本（v1.30.0，
     成交明細／生活機能／捷運步行清單三處，選項與預設摘要參數化、
     已選拖曳換優先序、面板夾畫面內、捲動隔離）；比較表條件列
     橫向膠囊維持 useDragReorder＋SortDragGrip（點表頭加條件的
     另一種操作模式，不換面板）
   - 分頁換頁不跳位：Pagination＋usePaginationAnchor（成交明細、
     捷運地圖社區步行清單共用，pointerdown 記分頁列
     位置、換頁後還原，短頁改捲到清單頂部）
   - 浮動 Dialog：DetailSheet（拖曳、歷次切換、morph 回格子）
   - 王卡：ResaleKingCard＋KingTradeLines＋pickResaleKing（社區頁與比較頁）
   - 極值卡：房價比較 extremeCard（最高/最低同一函式參數 kind）
   - 比較表/房型表：兩比較頁各自欄位不同、共用 sectionHead/色點/生活圈/
     筆數不足（communityDot、lifeCircleTagFor/LineFor、lowCountBadgeFor）、
     比較表排序表頭（CompareSortHeaderButton＋sortCompareTableRows，
     點表頭排序/再點切換升降/箭頭標示/偏好記住，表頭 sticky 凍結實底）
     與各房型矩陣表 LayoutMatrixTable（社區列×房型欄、社區欄凍結、
     房型表單一捲動容器同一 table，兩頁共用）
   - 勾選收合盒：CommunitySelectionBox＋CommunitySelectionRow
     （獲利率／房價比較、捷運地圖三處共用，勾選狀態各頁獨立偏好）
   - 排名長條：RankingBarRow（獲利率長條與單價排名）
   - 四 tab 篩選列：HomeFilterCard＋FilterMultiSelect（搜尋/縣市/行政區/
     生活圈/建商/類型，狀態各頁獨立，捷運地圖同款；捷運站選取也用
     同一 FilterMultiSelect 多選面板，依路線分組，不用膠囊列；
     v1.19.1 四 tab 共用置頂：tab 列 sticky、往下滑原本完整
     搜尋卡直接固定在 tab 列下方展開使用（同一 DOM 節點、不
     另寫第二份緊湊控制，搜尋與全部篩選就是頂部那套）；
     v1.19.2 卡改 sticky 留在文件流、縮起收高至 0 原位不留
     空白（修往上滑先空一片），小膠囊外層不裁切陰影不再
     v1.19.3 搜尋卡出現／收起加絲滑動畫（高度＋淡入 360ms，
     動畫 class 改繪製前啟用、舊版高度先變完才加等於沒動畫）；
     四 tab 改保留已造訪頁面不卸載重掛（切回不重算、地圖視角
     不重置），切換加方向滑移淡入 320ms、各 tab 捲動位置各自
     保留，首次切換用 transition 讓按鈕回饋先畫；
     v1.19.4 修切換背景 lag：三 tab 元件 memo 隔離重繪（舊版
     Home 每次重繪連帶重算全部已造訪頁）、列表卡片 useMemo、
     已造訪切換不再走 pending 多繪兩次；切換改水平滑移
     （新頁依左右順序滑入、舊頁滑出，translate3d 約 300ms，
     全程無 opacity 淡入淡出），非作用頁 display none 隔離
     繪製；v1.19.7 修切換背景閃一下：結束不先取消動畫
     （舊頁閃回一幀）、面板實底、舊頁固定疊上、滑移期間
     不再暫關陰影與玻璃模糊（開始消失結束跳回）；搜尋卡只留
     高度平順過渡、拿掉淡入與位移；v1.19.12 修按縮起背景
     上滑卡頓：舊版卡高＋margin＋表頭 top＋陰影同時逐幀
     transition，背景整頁逐幀重排重繪、ResizeObserver 再逐幀
     寫 --home-stuck-card-h 觸發全文件樣式重算；改 FLIP
     （版面一次到位、背景只 transform 位移走合成器、卡高
     動畫以負 margin 抵銷佔位不推擠背景、變數只寫目標值
     一次），動畫 360ms 與外觀不變，四 tab 共用一處；
     有灰底矩形；v1.19.13 使用者定版未按縮起不自動縮減：
     拿掉置頂限高與卡內捲動，展開一律自然全高全部露出
     （含社區選擇／捷運站／步行時間）；回到一開始沒收合前
     的頁面內容：卡不置頂、不浮動，搜尋列就是卡頂一般列，
     整卡跟頁面一起捲、捲過去下方結果完整露出。縮起功能
     保留：按縮起收合留 tab 旁小膠囊，點膠囊展開回原卡，
     在深處展開捲回卡片位置。
     面板一律 FixedGlassPanel／InfoPopover fixed 浮出不被裁切；
     縮起時整卡收起、tab 列同列右側留搜尋／篩選小膠囊（tab 列
     動態縮寬、字級流體縮小不換行，徽章顯示生效篩選數），點
     膠囊展開回同一張卡；縮起狀態四 tab 共用一份、存 session＋
     伺服器偏好，完全由使用者決定（v1.19.5）：收合後滑到最上面
     也維持收合、不自動展開，展開狀態滑回頂部維持展開，只有點
     小膠囊展開、點縮起收合；縮起時 --home-stuck-card-h
     歸零凍結表頭上移補滿。狀態由 Home 持有
     （HomeFilterBarControl 一個物件傳三 tab＋列表共用），
     HomeFilterCard 回報置頂與篩選數、只改一處四 tab 同步。
     捷運站多選與步行分鐘也在搜尋卡內，全部控制同一張卡
   - ⓘ 說明卡：InfoPopover＋InfoBlock＋InfoRow（逐欄說明）
   - 社區卡：Home 列表卡（單一渲染處）＋PropertyTypeTag
   - 名稱複製：CopyProjectNameButton（社區頁／列表卡／兩比較頁勾選列與
     結果名稱共用，點按只複製不觸發外層勾選／凸顯／進社區頁）
   - 資料查核標籤：VERIFICATION_TEMPLATE＋VerificationTag
     （卡片與社區頁共用；項目/來源清單、狀態判定、明細面板一處定義）
   - 指標大數字：StatCard＋KeyStatCard＋metricFontSize（流體縮字不截斷）
   - 跨工具共用元件：StopIcon＋CameraIcon＋Checkbox（單一真相來源
     template-viewer/shared/，sync_shared.py 同步副本進 client/src/shared/，
     副本禁止手改、改規格改來源再跑同步，--check 攔漂移；StopLabel 與
     toast 停止圖示也用同一支 StopIcon，不另用 ■ 字元；全站 checkbox
     一律共用 Checkbox 18px，不再用原生 input）
   - toast/進度/停止：useToasts＋ToastStack、ProgressRing＋StopLabel＋
     UpdateButton＋useStoppableUpdate/useStoppableRefresh
   - 截圖匯出共用規格（template-viewer/shared/截圖匯出規格.md）：
     HeaderActionsMenu＋useExportScreenshot，頁面名稱旁相機按鈕入口
     （CameraIcon 定版）、整頁一張 JPG（擷圖範圍參數預設全部；
     v1.27.0 生活機能分析區塊截圖按鈕傳 scope="section" 只截該
     區塊，同一狀態機與轉圖路徑；v1.28.0 區塊截圖圖內上方加截圖
     標題行（.export-only-title 只在匯出期間顯示，單一版
     社區名稱／清單版清單脈絡名稱由呼叫端 screenshotTitle
     傳入，畫面本身不顯示不擠壓原版面））、預覽後存照片／分享無下載、進度可停止
     （StopIcon 定版）、浮動物件不入圖；… 選單只留重新整理／
     更新社區資料與資料查核
   - 日期區間：CustomMonthRangePanel（說明＋起始／結束年寬月窄下拉
     ＋底部左摘要右取消／套用；獲利率轉手、房價比較成交時間、捷運
     地圖成交時間、社區轉手、銷售表年份自訂、社區成交單價走勢自訂
     全共用同一支，SellWindowRow 選擇列同款）
   - 房價計入判定：classifyPriceTx（房價比較與捷運地圖金額範圍共用
     同一口徑：排除疑重複、解約、特殊交易含店面/一樓/透天/事務所、
     無單價與日期無法解析）
   - 生活機能分析：LivingAmenityAnalysis（設定檔驅動 template，
     life-circle-data.ts 一份設定一個地區／車站群組，分類／
     重點色／順序／限制說明全參數化，平均／最慢／達標推導；
     捷運地圖選取車站與 stationIds 有交集才顯示清單版，
     社區詳細頁 mode="single" 顯示該社區 13 項明細，分類／
     ⓘ 三段說明／分鐘分級兩處共用一份；v1.24.1 理論由來
     短版直接寫在兩處副標下方、摘要上方，不只藏在 ⓘ；
     v1.27.0 兩模式標題列加截圖膠囊，只截本區塊；
     v1.28.0 截圖圖內上方加社區／清單名稱（screenshotTitle
     參數化、只在匯出期間顯示），理論由來短版下方加核心段；
     v1.28.1 分鐘配色改愈短愈好愈長愈紅（livingAmenityTier
     單一來源：淺綠 5 分內、黃 10 分內、橘 15 分內、紅超過
     15 分未達標，摘要膠囊／清單列最慢／dialog／ⓘ 圖例
     全同步，紅綠明度拉開加文字不只靠顏色）；v1.28.2
     摘要膠囊改分段配色（達標段淺綠、未達標段才紅、5 分
     內段草地淺綠，平均／最慢依分鐘色階，單一版／清單列／
     dialog 共用 LivingAmenityChips＋LivingAmenityAvgWorst）；
     v1.28.4 大型商業排除雜貨店等誤標（共 58 筆），北投
     最近改好市多北投店／天母百貨，ⓘ 限制同步；
     v1.28.3 核心段改「步行或騎腳踏車 15 分鐘內」（巴黎
     原意腳踏車，避免台灣誤解機車），單一常數供單一版／
     清單版／截圖圖內／ⓘ 共用，兩段排版與語意斷行不變
     （LIVING_AMENITY_THEORY_CORE，兩段分開各自換行、核心
     依語意斷行，兩模式共用、截圖含兩段）；
     v1.29.0 新增台灣機車 10 分鐘標準切換（使用者要求額外
     加、要考慮道路）：步行 15 分鐘／機車 10 分鐘 segmented
     切換、預設步行，摘要膠囊／13 項明細／配色分級（機車
     5 分內淺綠、10 分內黃、超過 10 分紅未達標）／清單列與
     dialog／排序口徑／截圖圖內標準全跟著切換，選擇存伺服器
     偏好（living-amenity-standard，兩模式共用一份）還原；
     機車分鐘沿實際機車道路路網（單行道／速限／禁行標註），
     資料 LIVING_AMENITY_MOTO_BY_SLUG，ⓘ 補機車口徑與限制）；
     v1.29.1 量販店改歸超市市場（使用者指正好市多不算大型
     商業）：大型商業只留百貨／購物中心／夜市，98 社區
     步行＋機車重算，北投大型商業步行 50.3–69.4 分全改
     太平洋SOGO百貨天母店、機車 12.4–16.3 分，ⓘ 定義同步
   - 其他共用：Pagination、MultiSelect、ExcludeSpecialToggle、
     KingBasisSegmented、TimeWindowControls、NoDataFilterNote、
     InnerDragScrollList、
     DragScrollbar、GoTop、PingChips、HistoryChangeBadge、LayoutDistributionCard */

/** 首頁社區卡片順序：slug 陣列存伺服器偏好，重新整理/換裝置保留；
 *  不在陣列裡的（新社區）排最後，陣列裡已不存在的 slug 直接忽略。 */
const HOME_ORDER_KEY = "home-project-order";
/** 首頁縣市過濾多選：選中的縣市陣列存伺服器偏好（空陣列＝全部，
 *  舊版單一字串讀取時正規化），重新整理保留；縣市清單與數量依社區
 *  資料的 city 欄位即時算，不寫死、沒填縣市的不猜。 */
const HOME_CITY_KEY = "home-city-filter";
/** 首頁行政區過濾多選：選中的「縣市|行政區」陣列存伺服器偏好（空陣列＝全部），
 *  重新整理保留；選項依目前縣市連動，行政區未填另列「行政區待查證」可篩。 */
const HOME_DISTRICT_KEY = "home-district-filter";
/** 首頁生活圈過濾多選：與縣市過濾並列，選中的生活圈陣列存伺服器偏好
 *  （空陣列＝全部，舊版單一字串讀取時正規化），重新整理保留；選項與
 *  數量依社區 data.lifeCircle 即時算（依縣市／行政區範圍縮小），
 *  沒填生活圈的不猜。 */
const HOME_LIFE_CIRCLE_KEY = "home-life-circle-filter";
/** 首頁建商過濾多選：選中的建商陣列存伺服器偏好（空陣列＝全部），重新整理保留；
 *  選項依目前縣市／行政區／生活圈範圍縮小，建商不明另列「建商待查證」可篩。 */
const HOME_BUILDER_KEY = "home-builder-filter";
/** 首頁類型過濾多選：預售屋／成屋等實際類型陣列存伺服器偏好
 *  （空陣列＝全部），重新整理保留；選項依其他篩選範圍縮小。 */
const HOME_TYPE_KEY = "home-type-filter";
/** 首頁查核狀態過濾多選：complete／partial／unchecked 陣列存伺服器
 *  偏好（空陣列＝全部），重新整理保留；判定與卡片查核標籤同一口徑。 */
const HOME_VERIFICATION_KEY = "home-verification-filter";
/** 首頁搜尋關鍵字：trim 後存伺服器偏好（空字串＝已清除），
 *  重新開啟還原；與獲利率比較搜尋分開記。 */
const HOME_QUERY_KEY = "home-search-query";
/** 我的最愛：最愛社區 slug 陣列存伺服器偏好，重新整理保留；
 *  卡片與比較勾選列星號共用同一份，已不存在的 slug 直接忽略。 */
const HOME_FAVORITES_KEY = "home-favorite-projects";
/** 社區列表只看最愛開關：布林存伺服器偏好，重新整理保留。 */
const HOME_FAVORITES_ONLY_KEY = "home-favorites-only";
/** 置頂搜尋卡縮起狀態（四 tab 共用一份；偏好 key 沿用舊名不遷移）。 */
const HOME_FILTER_COLLAPSED_KEY = "home-compact-bar-collapsed";

/* ---------- 首頁捷運地圖 tab（v1.13.0 起，v1.14.0 通用車站架構） ----------
   車站與社區步行資料存 client/src/mrt-walk-data.ts 通用陣列
   （目前範例北投站／新北投站，新增車站只加資料），OSM 路網＋Valhalla
   行人模式、步速 80 公尺／分），開頁不即時打路網 API。地圖用
   SDK MapViewer（打包進 App，不依賴外部 CDN 程式；原型第一版
   外部程式在手機載不出來的教訓）。標籤預設只顯示建案名稱
   一行（v1.16.2 使用者要求，資訊太多會閃跳），點地圖上
   建案標籤（v1.16.4 使用者要求直接顯示）或下方清單列
   立刻在該建案位置展開完整資訊：建案名稱（v1.16.6 使用者要求
   展開標籤不顯示步行幾分鐘／距離，分鐘與距離只在下方清單）、第二行所選
   日期區間成交單價（或切換總價）最低～最高範圍（清單另列
   中位與筆數；口徑與房價比較一致，classifyPriceTx；區間內
   無成交寫灰字「區間內無成交」，社區不消失）；點別的建案
   前一個自動收合，點空白或再點同一個收合，同一時間最多
   一個展開，選取不保存。配色（v1.16.3 使用者指出出口難找、
   範圍顏色太深看不清地圖）：捷運站出口一律黑底白字＋白框
   陰影、比社區標籤醒目，路線色只留在車站多選面板與圖例
   文字旁；步行範圍填色大幅調淡（淺橘／淺藍／淺黃薄塗，
   底圖道路地名可見、兩站重疊不疊成深色），邊框保留分級
   色但改細；社區標籤白底深字，分鐘分級（5 分內橘、5–10
   分藍、超過 10 分灰）只作邊框與色點，展開標籤不顯示分鐘
   文字（圖例說明分級、清單列分鐘距離）；深色模式填色／邊框同步調亮。標籤避讓
   只依名稱一行寬高、對全部社區算一次（篩選／價格／展開都
   不重算、不推擠其他標籤），偏移大時加細引線連回社區點。
   閃跳根因（v1.16.2 查明）：MapViewer 只要 places 標籤文字、
   overlays、center、zoom 任一改變就整張地圖銷毀重掛；舊版
   places 標籤含價格文字（載入完成／改日期／切單價總價都
   重掛），手勢保存視角又經偏好回寫把估算 zoom／center 套回
   props（平移縮放後約半秒重掛並跳回估算視角，疑似重置）。
   修法：places 固定全部社區＋出口、標籤只放名稱，篩選只改
   marker 顯示內容；手勢保存只標記已操作不回寫 props；改
   分鐘／車站必須換 overlays 重掛時，先把 props 同步到手勢
   估算視角，重掛落在目前視角不跳回初始位置。縮放：雙指 pinch、
   單指拖動、滾輪與加減按鈕用 MapViewer 原生控制（v1.16.1
   使用者指出地圖原本就有加減，移除我們另外加的一組；原生
   定位按鈕也移除，theme.css 隱藏、不要求定位權限），只另加
   重置位置按鈕（縮放偏好限制 13.5–17，標籤文字固定像素
   大小不跟著縮小）。靜態備援底圖沒有原生控制，保留它自己
   一組加減＋重置位置。 */
function Home({
  home,
  kingBasis,
  onKingBasisChange,
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  onOpen,
  toast,
  darkMode,
  onDarkModeChange,
}: {
  home: HomeData | undefined;
  /** 獲利王／賠售王排名基準（App 層共用狀態，與社區頁同一份偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 外層獲利率比較時間條件（App 層狀態，進社區頁帶入為起始值）。 */
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  darkMode: boolean;
  onDarkModeChange: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  /* 搜尋關鍵字存伺服器偏好（v1.9.89）：trim 後保存、重新開啟還原，
     清除同步保存清除狀態；session 檢視狀態同步一份，進社區頁再
     返回不遺失。還原優先序 session（本次操作最新）→ 伺服器偏好；
     首頁資料晚到時，使用者尚未動過就套用伺服器還原值。 */
  const savedHomeQuery =
    typeof home?.prefs?.[HOME_QUERY_KEY] === "string"
      ? (home.prefs[HOME_QUERY_KEY] as string)
      : null;
  const homeQueryTouchedRef = useRef(readViewState().homeQuery != null);
  const [query, setQueryState] = useState(
    () => (readViewState().homeQuery ?? savedHomeQuery ?? "").trim(),
  );
  useEffect(() => {
    if (!homeQueryTouchedRef.current && savedHomeQuery != null)
      setQueryState(savedHomeQuery.trim());
  }, [savedHomeQuery]);
  // 打字 debounce 寫伺服器，避免每打一字就送一次；離開首頁時
  // 把尚未寫入的最新字串補寫，不遺失（含清除後的空字串）。
  const homeQuerySaveTimerRef = useRef<number | null>(null);
  const pendingHomeQueryRef = useRef<string | null>(null);
  const flushHomeQuerySave = useCallback(() => {
    if (homeQuerySaveTimerRef.current != null) {
      window.clearTimeout(homeQuerySaveTimerRef.current);
      homeQuerySaveTimerRef.current = null;
    }
    const pending = pendingHomeQueryRef.current;
    if (pending == null) return;
    pendingHomeQueryRef.current = null;
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_QUERY_KEY]: pending } } : old,
    );
    void api
      .setPreference({ key: HOME_QUERY_KEY, value: pending })
      .catch(() => {
        toast("error", "搜尋保存失敗，下次開啟可能未還原");
      });
  }, [queryClient, toast]);
  useEffect(() => flushHomeQuerySave, [flushHomeQuerySave]);
  const setQuery = (v: string) => {
    homeQueryTouchedRef.current = true;
    setQueryState(v);
    updateViewState({ homeQuery: v });
    pendingHomeQueryRef.current = v.trim();
    if (homeQuerySaveTimerRef.current != null)
      window.clearTimeout(homeQuerySaveTimerRef.current);
    homeQuerySaveTimerRef.current = window.setTimeout(flushHomeQuerySave, 600);
  };
  const [adding, setAdding] = useState(false);
  /* 首頁捲動還原與合併錨定：重載後捲回原位置（返回首頁時 back() 已清零）；
     背景匯入/輪詢更新卡片時內容高度變化不拉走捲動。 */
  const homeScrollRestoredRef = useRef(false);
  const homeLastScrollRef = useRef(savedViewScroll(HOME_SCROLL_KEY));
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        homeLastScrollRef.current = pageScrollTop();
      });
    };
    const scroller = pageScroller();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  useLayoutEffect(() => {
    if (!homeScrollRestoredRef.current) {
      homeScrollRestoredRef.current = true;
      const target = savedViewScroll(HOME_SCROLL_KEY);
      homeLastScrollRef.current = target;
      if (target > 0) scrollPageTo(target);
    }
    /* v1.12.41：資料更新（回前景同步／匯入完成）不再強制捲回
       homeLastScrollRef——使用者已捲到別處時被拉回舊位置，看起來
       像整頁重整。SPA 局部更新保留目前捲動、tab 與篩選，只換
       數字內容；捲動位置仍即時存 session 供真的重載還原。 */
  }, [home?.projects]);
  const refreshCtl = useStoppableRefresh({
    run: async () => {
      await queryClient.invalidateQueries({ queryKey: ["home"] });
      await queryClient.invalidateQueries({ queryKey: ["profit-compare"] });
    },
    queryKeys: [["home"], ["profit-compare"]],
    toast,
    successText: "清單已重新整理",
  });
  /* 檢查更新：首頁開啟自動檢查一次、同一天不重複；失敗安靜
     降級（不跳提示、不留 console error）。手動檢查不受每日
     限制，執行中再按可停止，晚到結果丟棄。 */
  const [updateBanner, setUpdateBanner] = useState<{
    latest: string;
    repoUrl: string;
    notes: string | null;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const updateCheckTokenRef = useRef(0);
  const autoUpdateCheckedRef = useRef(false);
  const saveUpdatePref = useCallback(
    (key: string, value: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {});
    },
    [queryClient],
  );
  useEffect(() => {
    if (autoUpdateCheckedRef.current || !home?.prefs) return;
    autoUpdateCheckedRef.current = true;
    const lastRaw = home.prefs[LAST_UPDATE_CHECK_KEY];
    const last = typeof lastRaw === "string" ? new Date(lastRaw) : null;
    const now = new Date();
    if (
      last &&
      !Number.isNaN(last.getTime()) &&
      last.getFullYear() === now.getFullYear() &&
      last.getMonth() === now.getMonth() &&
      last.getDate() === now.getDate()
    )
      return;
    const dismissedRaw = home.prefs[DISMISSED_UPDATE_KEY];
    const dismissed =
      typeof dismissedRaw === "string" ? dismissedRaw : null;
    void (async () => {
      try {
        const result: UpdateCheckResult = await api.checkForUpdate({});
        saveUpdatePref(LAST_UPDATE_CHECK_KEY, new Date().toISOString());
        if (
          result.ok &&
          result.hasUpdate &&
          result.latest &&
          (!dismissed || compareSemverClient(result.latest, dismissed) > 0)
        ) {
          setUpdateBanner({
            latest: result.latest,
            repoUrl: result.repoUrl,
            notes: result.notes,
          });
        }
      } catch {
        /* 自動檢查失敗安靜降級，不打擾使用。 */
      }
    })();
  }, [home?.prefs, saveUpdatePref]);
  const manualCheckUpdate = useCallback(() => {
    if (checkingUpdate) {
      updateCheckTokenRef.current += 1;
      setCheckingUpdate(false);
      toast("stopped", "已停止檢查更新");
      return;
    }
    const token = updateCheckTokenRef.current + 1;
    updateCheckTokenRef.current = token;
    setCheckingUpdate(true);
    void (async () => {
      try {
        const result: UpdateCheckResult = await api.checkForUpdate({});
        if (updateCheckTokenRef.current !== token) return;
        setCheckingUpdate(false);
        saveUpdatePref(LAST_UPDATE_CHECK_KEY, new Date().toISOString());
        if (!result.ok || !result.latest) {
          toast("error", "檢查更新失敗，請稍後再試");
        } else if (result.hasUpdate) {
          setUpdateBanner({
            latest: result.latest,
            repoUrl: result.repoUrl,
            notes: result.notes,
          });
          toast("success", `有新版 v${result.latest}`);
        } else {
          toast("success", `已是最新版 ${VERSION}`);
        }
      } catch {
        if (updateCheckTokenRef.current !== token) return;
        setCheckingUpdate(false);
        toast("error", "檢查更新失敗，請稍後再試");
      }
    })();
  }, [checkingUpdate, saveUpdatePref, toast]);
  const dismissUpdateBanner = useCallback(() => {
    if (updateBanner) saveUpdatePref(DISMISSED_UPDATE_KEY, updateBanner.latest);
    setUpdateBanner(null);
  }, [saveUpdatePref, updateBanner]);
  // 首頁 tab：社區列表／獲利率比較／房價比較／地圖，存 session 重載還原。
  type HomeTabKey = "list" | "compare" | "price" | "map";
  const [homeTab, setHomeTab] = useState<HomeTabKey>(
    () => readViewState().homeTab ?? "list",
  );
  /* tab 切換（v1.19.3 保留掛載、v1.19.4 修背景 lag＋改
     水平滑移）：已造訪頁保留掛載、隱藏 display none 隔離
     繪製，切回不重算、地圖視角不重置；三 tab 元件 memo
     隔離重繪（homeTabPropsEqual）、列表卡片 useMemo，切換
     只重繪進出兩頁。切換動畫依 tab 左右順序水平滑移：
     新頁從正確方向滑入、舊頁滑出（translate3d 約 300ms），
     全程無 opacity 淡入淡出（使用者指定）；動畫期間外觀
     與靜止一致（v1.19.7 拿掉暫關陰影與玻璃模糊，開始
     消失、結束跳回就是背景閃一下），合成只剩位移。
     已造訪切換直接切、不走 pending 多繪
     兩次；首次造訪重掛用 startTransition 讓按鈕回饋先畫。
     減少動態直接切換。各 tab 捲動位置各自保留。 */
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<HomeTabKey>>(
    () => new Set([readViewState().homeTab ?? "list"]),
  );
  const [pendingTab, setPendingTab] = useState<HomeTabKey | null>(null);
  /* 滑移中：舊頁（from）絕對定位滑出、新頁（to）在文件流
     滑入；dy 補償兩頁捲動位置差，舊頁內容在畫面上的位置
     與切換前一致。結束或快速連切即清除、舊頁隱藏。 */
  const [sliding, setSliding] = useState<{
    from: HomeTabKey;
    to: HomeTabKey;
    dir: 1 | -1;
    dy: number;
  } | null>(null);
  const tabScrollRef = useRef<Partial<Record<HomeTabKey, number>>>({});
  const tabPanelRefs = useRef<Partial<Record<HomeTabKey, HTMLDivElement | null>>>(
    {},
  );
  const prevHomeTabRef = useRef<HomeTabKey | null>(null);
  const homeTabRef = useRef(homeTab);
  homeTabRef.current = homeTab;
  const pendingTabRef = useRef<HomeTabKey | null>(null);
  const switchTab = (tab: HomeTabKey) => {
    if (tab === homeTab) return;
    tabScrollRef.current[homeTab] = pageScrollTop();
    /* 快速連切：先收掉進行中的滑移（動畫由 effect cleanup
       取消），新滑移從目前頁接續，不卡在舊頁。 */
    setSliding(null);
    updateViewState({ homeTab: tab });
    if (visitedTabs.has(tab)) {
      /* 已造訪保留掛載＋memo，切換便宜，直接切不走
         transition、不設 pending（舊版 pending 來回多繪
         兩次整頁）；地圖頁持續更新時 transition 也會被
         擋住不提交（probe 實測）。 */
      pendingTabRef.current = null;
      setHomeTab(tab);
    } else {
      /* 首次造訪的掛載放進 transition：按鈕回饋（pendingTab）
         先繪製，整頁重掛渲染不擋住點按回饋；600ms 還沒提交
         就直接切，保底不卡在舊頁。 */
      setPendingTab(tab);
      pendingTabRef.current = tab;
      startTransition(() => {
        setVisitedTabs((prev) =>
          prev.has(tab) ? prev : new Set(prev).add(tab),
        );
        setHomeTab(tab);
      });
      window.setTimeout(() => {
        /* 只保底目前還在等的那個 tab：期間使用者又切去別頁
           就不拉回（快速連切競態，probe 實測）。 */
        if (pendingTabRef.current === tab && homeTabRef.current !== tab) {
          setVisitedTabs((prev) =>
            prev.has(tab) ? prev : new Set(prev).add(tab),
          );
          setHomeTab(tab);
        }
      }, 600);
    }
    // 切 tab 時若首頁資料已逾 10 秒沒更新，順手同步最新社區：
    // 外部新增／匯入後切到任一 tab，篩選選項與計數都是最新
    // （v1.12.39，三 tab 一致；剛同步過不重複抓）。延後到滑移
    // 結束後再抓，資料更新不跟動畫搶主執行緒。
    const updatedAt =
      queryClient.getQueryState(["home"])?.dataUpdatedAt ?? 0;
    if (Date.now() - updatedAt > 10000) {
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ["home"] });
        void queryClient.invalidateQueries({ queryKey: ["profit-compare"] });
      }, 450);
    }
  };
  /* 切換完成（繪製前）：還原該 tab 捲動位置＋啟動水平
     滑移（舊頁滑出、新頁依左右順序滑入，無淡入淡出）。
     首次進入不動畫、不動捲動（重載還原走 homeScrollRestored）。 */
  useLayoutEffect(() => {
    if (pendingTabRef.current != null) {
      pendingTabRef.current = null;
      setPendingTab(null);
    }
    const prev = prevHomeTabRef.current;
    prevHomeTabRef.current = homeTab;
    if (prev == null || prev === homeTab) return;
    const target = tabScrollRef.current[homeTab] ?? 0;
    homeLastScrollRef.current = target;
    scrollPageTo(target);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSliding(null);
      return;
    }
    const order: HomeTabKey[] = ["list", "compare", "price", "map"];
    const dir = order.indexOf(homeTab) > order.indexOf(prev) ? 1 : -1;
    setSliding({
      from: prev,
      to: homeTab,
      dir,
      dy: target - (tabScrollRef.current[prev] ?? 0),
    });
  }, [homeTab]);
  /* 滑移執行：兩頁 translate3d 同步 300ms（GPU 合成、不
     動 opacity）；結束只清除 sliding，舊頁回到 display
     none 隔離繪製。連切時 cleanup 取消舊動畫、新滑移
     接續；360ms 保底清除不卡在滑移狀態。
     v1.19.7 修切換背景閃一下（使用者影片逐幀量測：滑移
     結束後舊頁整頁閃回一幀）：舊版 finish 先 cancel 兩支
     動畫才 setSliding(null)，cancel 立即生效、React 隱藏
     舊頁的 commit 還沒到，瀏覽器先畫一幀「動畫已移除、
     舊頁還在原位蓋住新頁」。改為 finish 不取消動畫，
     只清 sliding；cleanup 在 commit 內（舊頁已 hidden、
     繪製前）才 cancel，兩件事同一幀原子完成。fill both
     讓第一幀就套起始位移，不先閃未位移的新頁。 */
  useLayoutEffect(() => {
    if (!sliding) return;
    const fromEl = tabPanelRefs.current[sliding.from];
    const toEl = tabPanelRefs.current[sliding.to];
    if (!fromEl || !toEl) {
      setSliding(null);
      return;
    }
    const opts: KeyframeAnimationOptions = {
      duration: 300,
      easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
      fill: "both",
    };
    const inAnim = toEl.animate(
      [
        { transform: `translate3d(${sliding.dir * 100}%, 0, 0)` },
        { transform: "translate3d(0, 0, 0)" },
      ],
      opts,
    );
    const outAnim = fromEl.animate(
      [
        { transform: `translate3d(0, ${sliding.dy}px, 0)` },
        {
          transform: `translate3d(${-sliding.dir * 100}%, ${sliding.dy}px, 0)`,
        },
      ],
      opts,
    );
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      /* 不在這裡 cancel（v1.19.7）：先清 sliding 讓 React
         在同一 commit 隱藏舊頁，cleanup 隨即在繪製前
         cancel，不留「舊頁回原位」的中間幀。 */
      setSliding((cur) => (cur === sliding ? null : cur));
    };
    inAnim.finished.then(finish).catch(() => {});
    const guard = window.setTimeout(finish, 360);
    return () => {
      window.clearTimeout(guard);
      inAnim.cancel();
      outAnim.cancel();
    };
  }, [sliding]);
  const savedCompareSelection = useMemo<string[] | null>(() => {
    const raw = home?.prefs?.[HOME_COMPARE_KEY];
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === "string")
      : null;
  }, [home?.prefs]);
  // 獲利率比較搜尋／縣市／行政區／生活圈／建商／轉手過濾的伺服器偏好還原值
  //（null＝未存過或首頁資料尚未載入，ProfitCompare 等值進來再套用）。
  const savedCompareCity = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_CITY_KEY]),
    [home?.prefs],
  );
  const savedCompareDistrict = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_DISTRICT_KEY]),
    [home?.prefs],
  );
  const savedCompareLifeCircle = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_LIFE_CIRCLE_KEY]),
    [home?.prefs],
  );
  const savedCompareBuilder = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_BUILDER_KEY]),
    [home?.prefs],
  );
  const savedCompareType = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_TYPE_KEY]),
    [home?.prefs],
  );
  const savedCompareLayout = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_COMPARE_LAYOUT_KEY]),
    [home?.prefs],
  );
  const savedCompareSelectionOpen = useMemo<boolean | null>(() => {
    const raw = home?.prefs?.[HOME_COMPARE_SELECTION_OPEN_KEY];
    return typeof raw === "boolean" ? raw : null;
  }, [home?.prefs]);
  const savedCompareQuery = useMemo<string | null>(() => {
    const raw = home?.prefs?.[HOME_COMPARE_QUERY_KEY];
    return typeof raw === "string" ? raw : null;
  }, [home?.prefs]);
  const savedCompareResale = useMemo<"all" | "has" | "none" | null>(() => {
    const raw = home?.prefs?.[HOME_COMPARE_RESALE_KEY];
    return raw === "all" || raw === "has" || raw === "none" ? raw : null;
  }, [home?.prefs]);
  // 房價比較伺服器偏好還原值（獨立鍵，與獲利率頁分開記住；
  // null＝未存過或首頁資料尚未載入，PriceCompare 等值進來再套用）。
  const savedPriceSelection = useMemo<string[] | null>(() => {
    const raw = home?.prefs?.[HOME_PRICE_KEY];
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === "string")
      : null;
  }, [home?.prefs]);
  /* 房價比較勾選 fallback 固定身分（v1.19.4）：舊版 render
     時直接 readViewState() 每次產生新陣列，PriceCompare
     memo 每繪都被打穿；改 useMemo 只在還原值變時換。 */
  const priceFallbackSelection = useMemo<string[] | null>(
    () => readViewState().compareSelection ?? savedCompareSelection,
    [savedCompareSelection],
  );
  const savedPriceSelectionOpen = useMemo<boolean | null>(() => {
    const raw = home?.prefs?.[HOME_PRICE_SELECTION_OPEN_KEY];
    return typeof raw === "boolean" ? raw : null;
  }, [home?.prefs]);
  const savedPriceCity = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_CITY_KEY]),
    [home?.prefs],
  );
  const savedPriceDistrict = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_DISTRICT_KEY]),
    [home?.prefs],
  );
  const savedPriceLifeCircle = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_LIFE_CIRCLE_KEY]),
    [home?.prefs],
  );
  const savedPriceBuilder = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_BUILDER_KEY]),
    [home?.prefs],
  );
  const savedPriceType = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_TYPE_KEY]),
    [home?.prefs],
  );
  const savedPriceLayout = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_PRICE_LAYOUT_KEY]),
    [home?.prefs],
  );
  const savedPriceQuery = useMemo<string | null>(() => {
    const raw = home?.prefs?.[HOME_PRICE_QUERY_KEY];
    return typeof raw === "string" ? raw : null;
  }, [home?.prefs]);
  const savedPriceTrade = useMemo<"all" | "has" | "none" | null>(() => {
    const raw = home?.prefs?.[HOME_PRICE_TRADE_KEY];
    return raw === "all" || raw === "has" || raw === "none" ? raw : null;
  }, [home?.prefs]);
  const savedPriceWindow = useMemo<CompareSellWindow | null>(
    () => normalizeCompareSellWindow(home?.prefs?.[HOME_PRICE_WINDOW_KEY]),
    [home?.prefs],
  );
  const savedPriceFromYear = useMemo<CompareBuyWindow | null>(
    () => normalizeCompareBuyWindow(home?.prefs?.[HOME_PRICE_FROM_YEAR_KEY]),
    [home?.prefs],
  );
  const savedPriceRange = useMemo<TxPriceRange | null>(
    () => normalizeTxPriceRange(home?.prefs?.[HOME_PRICE_RANGE_KEY]),
    [home?.prefs],
  );
  const savedPriceThreshold = useMemo<number | null>(
    () => normalizeUnitThreshold(home?.prefs?.[HOME_PRICE_THRESHOLD_KEY]),
    [home?.prefs],
  );
  const savedPriceTotalThreshold = useMemo<number | null>(
    () =>
      normalizeUnitThreshold(home?.prefs?.[HOME_PRICE_TOTAL_THRESHOLD_KEY]),
    [home?.prefs],
  );
  // 捷運地圖篩選伺服器偏好還原值（獨立鍵，與其他三頁分開記住）。
  const savedMapCity = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_CITY_KEY]),
    [home?.prefs],
  );
  const savedMapDistrict = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_DISTRICT_KEY]),
    [home?.prefs],
  );
  const savedMapLifeCircle = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_LIFE_CIRCLE_KEY]),
    [home?.prefs],
  );
  const savedMapBuilder = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_BUILDER_KEY]),
    [home?.prefs],
  );
  const savedMapType = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_TYPE_KEY]),
    [home?.prefs],
  );
  const savedMapQuery = useMemo<string | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_QUERY_KEY];
    return typeof raw === "string" ? raw : null;
  }, [home?.prefs]);
  const savedMapStations = useMemo<string[] | null>(
    () => normalizeMultiSelection(home?.prefs?.[HOME_MAP_STATIONS_KEY]),
    [home?.prefs],
  );
  const savedMapWindow = useMemo<CompareSellWindow | null>(
    () => normalizeCompareSellWindow(home?.prefs?.[HOME_MAP_WINDOW_KEY]),
    [home?.prefs],
  );
  const savedMapPriceMode = useMemo<WalkPriceMode | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_PRICE_MODE_KEY];
    return raw === "unit" || raw === "total" ? raw : null;
  }, [home?.prefs]);
  const savedMapWalkSort = useMemo<WalkSortRule[] | null>(
    () => normalizeWalkSort(home?.prefs?.[HOME_MAP_WALK_SORT_KEY]),
    [home?.prefs],
  );
  const savedMapWalkPerPage = useMemo<number | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_WALK_PER_PAGE_KEY];
    return raw === 10 || raw === 30 || raw === 50 || raw === 0 ? raw : null;
  }, [home?.prefs]);
  const savedMapMinutes = useMemo<WalkMinutesSelection | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_MINUTES_KEY];
    return raw === 5 || raw === 10 || raw === 15 || raw === "all"
      ? raw
      : null;
  }, [home?.prefs]);
  const savedMapZoom = useMemo<number | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_ZOOM_KEY];
    return typeof raw === "number" && Number.isFinite(raw)
      ? Math.min(MAP_ZOOM_MAX, Math.max(MAP_ZOOM_MIN, raw))
      : null;
  }, [home?.prefs]);
  const savedMapCenter = useMemo<{ lat: number; lng: number } | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_CENTER_KEY] as
      | { lat?: unknown; lng?: unknown }
      | null
      | undefined;
    return raw &&
      typeof raw.lat === "number" &&
      typeof raw.lng === "number" &&
      Number.isFinite(raw.lat) &&
      Number.isFinite(raw.lng)
      ? { lat: raw.lat, lng: raw.lng }
      : null;
  }, [home?.prefs]);
  const savedMapSelection = useMemo<string[] | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_SELECTION_KEY];
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === "string")
      : null;
  }, [home?.prefs]);
  const savedMapWalkBackfill = useMemo<boolean | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_WALK_BACKFILL_KEY];
    return typeof raw === "boolean" ? raw : null;
  }, [home?.prefs]);
  const savedMapSelectionOpen = useMemo<boolean | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_SELECTION_OPEN_KEY];
    return typeof raw === "boolean" ? raw : null;
  }, [home?.prefs]);
  const savedMapStaticView = useMemo<{
    k: number;
    tx: number;
    ty: number;
  } | null>(() => {
    const raw = home?.prefs?.[HOME_MAP_STATIC_VIEW_KEY] as
      | { k?: unknown; tx?: unknown; ty?: unknown }
      | null
      | undefined;
    return raw &&
      typeof raw.k === "number" &&
      typeof raw.tx === "number" &&
      typeof raw.ty === "number" &&
      Number.isFinite(raw.k) &&
      Number.isFinite(raw.tx) &&
      Number.isFinite(raw.ty)
      ? {
          k: Math.min(2.8, Math.max(0.7, raw.k)),
          tx: raw.tx,
          ty: raw.ty,
        }
      : null;
  }, [home?.prefs]);
  const savedCompareTableSort = useMemo<CompareTableSort[] | null>(
    () =>
      normalizeCompareTableSort(home?.prefs?.[HOME_COMPARE_TABLE_SORT_KEY], [
        "name",
        "medianPct",
        "medianAnnualPct",
        "medianProfitWan",
        "pairs",
      ]),
    [home?.prefs],
  );
  const savedPriceTableSort = useMemo<CompareTableSort[] | null>(
    () =>
      normalizeCompareTableSort(home?.prefs?.[HOME_PRICE_TABLE_SORT_KEY], [
        "name",
        "median",
        "recentChange",
        "matchRatio",
        "count",
      ]),
    [home?.prefs],
  );
  const refresh = refreshCtl.mutation;
  const updateCtl = useStoppableUpdate(toast);
  const requestUpdate = updateCtl.requestUpdate;
  const [cityFilter, setCityFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeCity) ??
      normalizeMultiSelection(home?.prefs?.[HOME_CITY_KEY]) ??
      [],
  );
  const [lifeCircleFilter, setLifeCircleFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeLifeCircle) ??
      normalizeMultiSelection(home?.prefs?.[HOME_LIFE_CIRCLE_KEY]) ??
      [],
  );
  const [builderFilter, setBuilderFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeBuilder) ??
      normalizeMultiSelection(home?.prefs?.[HOME_BUILDER_KEY]) ??
      [],
  );
  const [typeFilter, setTypeFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeType) ??
      normalizeMultiSelection(home?.prefs?.[HOME_TYPE_KEY]) ??
      [],
  );
  const [verificationFilter, setVerificationFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeVerification) ??
      normalizeMultiSelection(home?.prefs?.[HOME_VERIFICATION_KEY]) ??
      [],
  );
  const [districtFilter, setDistrictFilter] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().homeDistrict) ??
      normalizeMultiSelection(home?.prefs?.[HOME_DISTRICT_KEY]) ??
      [],
  );
  /* 我的最愛（v1.12.29）：slug 陣列存 session＋伺服器偏好，
     卡片與比較勾選列星號共用同一份；只看最愛開關同理記住。
     還原優先序 session→伺服器，首頁資料晚到且未動過才套用。 */
  const favoritesTouchedRef = useRef(readViewState().homeFavorites != null);
  const [favorites, setFavoritesState] = useState<string[]>(
    () =>
      readViewState().homeFavorites ??
      normalizeMultiSelection(home?.prefs?.[HOME_FAVORITES_KEY]) ??
      [],
  );
  useEffect(() => {
    if (favoritesTouchedRef.current) return;
    const saved = normalizeMultiSelection(home?.prefs?.[HOME_FAVORITES_KEY]);
    if (saved != null) setFavoritesState(saved);
  }, [home?.prefs]);
  const toggleFavorite = useCallback(
    (slug: string) => {
      favoritesTouchedRef.current = true;
      setFavoritesState((cur) => {
        const next = cur.includes(slug)
          ? cur.filter((x) => x !== slug)
          : [...cur, slug];
        updateViewState({ homeFavorites: next });
        queryClient.setQueryData<HomeData>(["home"], (old) =>
          old
            ? { ...old, prefs: { ...old.prefs, [HOME_FAVORITES_KEY]: next } }
            : old,
        );
        void api
          .setPreference({ key: HOME_FAVORITES_KEY, value: next })
          .catch(() => {
            toast("error", "我的最愛保存失敗，下次開啟可能未還原");
          });
        return next;
      });
    },
    [queryClient, toast],
  );
  const favoritesOnlyTouchedRef = useRef(
    readViewState().homeFavoritesOnly != null,
  );
  const [favoritesOnly, setFavoritesOnlyState] = useState<boolean>(
    () =>
      readViewState().homeFavoritesOnly ??
      (typeof home?.prefs?.[HOME_FAVORITES_ONLY_KEY] === "boolean"
        ? (home.prefs[HOME_FAVORITES_ONLY_KEY] as boolean)
        : false),
  );
  useEffect(() => {
    if (favoritesOnlyTouchedRef.current) return;
    const saved = home?.prefs?.[HOME_FAVORITES_ONLY_KEY];
    if (typeof saved === "boolean") setFavoritesOnlyState(saved);
  }, [home?.prefs]);
  const setFavoritesOnly = (v: boolean) => {
    favoritesOnlyTouchedRef.current = true;
    setFavoritesOnlyState(v);
    updateViewState({ homeFavoritesOnly: v });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old
        ? { ...old, prefs: { ...old.prefs, [HOME_FAVORITES_ONLY_KEY]: v } }
        : old,
    );
    void api
      .setPreference({ key: HOME_FAVORITES_ONLY_KEY, value: v })
      .catch(() => {
        toast("error", "只看最愛保存失敗，下次開啟可能未還原");
      });
  };
  /* 搜尋卡縮起（v1.19.0 使用者要求、v1.19.1 展開用原卡、
     v1.19.5 收合完全由使用者決定）：四 tab 共用一份，
     存 session＋伺服器偏好，切 tab／重進維持上次選擇；收合後
     滑到最上面也維持收合、不自動展開，展開滑回頂部維持展開，
     只有點小膠囊展開、點縮起收合。還原優先序
     session→伺服器，首頁資料晚到且未動過才套用（同只看最愛）。
     目前 tab 的生效篩選數由 HomeFilterCard 回報，
     只要收合 tab 列同列右側就留搜尋／篩選小膠囊。 */
  const filterCollapsedTouchedRef = useRef(
    readViewState().homeCompactCollapsed != null,
  );
  const [filterCollapsed, setFilterCollapsedState] = useState<boolean>(
    () =>
      readViewState().homeCompactCollapsed ??
      (typeof home?.prefs?.[HOME_FILTER_COLLAPSED_KEY] === "boolean"
        ? (home.prefs[HOME_FILTER_COLLAPSED_KEY] as boolean)
        : false),
  );
  useEffect(() => {
    if (filterCollapsedTouchedRef.current) return;
    const saved = home?.prefs?.[HOME_FILTER_COLLAPSED_KEY];
    if (typeof saved === "boolean") setFilterCollapsedState(saved);
  }, [home?.prefs]);
  const setFilterCollapsed = useCallback(
    (v: boolean) => {
      filterCollapsedTouchedRef.current = true;
      setFilterCollapsedState(v);
      updateViewState({ homeCompactCollapsed: v });
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? { ...old, prefs: { ...old.prefs, [HOME_FILTER_COLLAPSED_KEY]: v } }
          : old,
      );
      void api
        .setPreference({ key: HOME_FILTER_COLLAPSED_KEY, value: v })
        .catch(() => {
          toast("error", "置頂列縮起狀態保存失敗，下次開啟可能未還原");
        });
    },
    [queryClient, toast],
  );
  const [filterActiveCount, setFilterActiveCount] = useState(0);
  /* 回報只取篩選數：置頂與否不影響收合狀態與小膠囊顯示
     （v1.19.5 滑到最上面不自動展開），stuck 參數保留介面。 */
  const reportFilterBar = useCallback(
    (_stuck: boolean, activeFilterCount: number) => {
      setFilterActiveCount((cur) =>
        cur === activeFilterCount ? cur : activeFilterCount,
      );
    },
    [],
  );
  /* 四 tab 各一份控制、只有顯示中的 active（v1.19.3 保留掛載）：
     隱藏 tab 的搜尋卡不回報置頂／篩選數、不搶小膠囊狀態。 */
  const filterBarControls = useMemo<Record<HomeTabKey, HomeFilterBarControl>>(
    () => {
      const make = (tab: HomeTabKey): HomeFilterBarControl => ({
        active: tab === homeTab,
        collapsed: filterCollapsed,
        onCollapsedChange: setFilterCollapsed,
        onReport: reportFilterBar,
      });
      return {
        list: make("list"),
        compare: make("compare"),
        price: make("price"),
        map: make("map"),
      };
    },
    [homeTab, filterCollapsed, setFilterCollapsed, reportFilterBar],
  );
  const filterPillVisible = filterCollapsed;
  const savedOrder = useMemo<string[]>(() => {
    const raw = home?.prefs?.[HOME_ORDER_KEY];
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  }, [home?.prefs]);
  const ordered = useMemo(() => {
    const rank = new Map(savedOrder.map((s, i) => [s, i]));
    return [...(home?.projects ?? [])].sort(
      (a, b) => (rank.get(a.slug) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.slug) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [home?.projects, savedOrder]);
  /* 縣市過濾選項：依目前社區順序首次出現排列，附各縣市社區數；
     卡片右側縣市標籤與過濾面板色點共用同一色（藍／橘／黃序列）。 */
  const cityOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of ordered) {
      const city = p.city.trim();
      if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
    }
    return [...counts.entries()].map(([city, count], i) => ({
      value: city,
      label: city,
      count,
      colorIndex: i % 9,
    }));
  }, [ordered]);
  const cityColorIndex = useMemo(
    () => new Map(cityOptions.map((o) => [o.value, o.colorIndex ?? 0])),
    [cityOptions],
  );
  // 記住的縣市若已不存在（社區刪除/更名）不套用，偏好保留、不卡空清單。
  const activeCities = cityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  /* 行政區過濾多選（與縣市連動）：選了縣市只列該縣市行政區，
     未選列全部並標縣市；不屬於已選縣市的已選行政區由下方
     一致性檢查直接清掉並保存（v1.9.89）。 */
  const districtScoped = ordered.filter((p) => matchesCity(p, activeCities));
  // 只選一個縣市時行政區標籤不帶縣市；未選或選多個縣市標「縣市・行政區」。
  const districtOptions = districtOptionsFor(
    districtScoped,
    activeCities.length !== 1,
  );
  const activeDistricts = districtOptions
    .map((o) => o.value)
    .filter((v) => districtFilter.includes(v));
  const activeDistrictKey = activeDistricts.join("\u0000");
  /* 生活圈過濾選項：依目前社區順序首次出現排列，附各生活圈社區數；
     依已選縣市／行政區範圍縮小（數量同口徑），卡片生活圈標籤與
     過濾面板色點共用同一色（藍／橘／黃序列，與縣市色錯開）。 */
  const lifeCircleOf = lifeCircleValueOf;
  const lifeCircleColorIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of ordered) {
      const lc = ((p.data as unknown as ProjInfo).lifeCircle ?? "").trim();
      if (lc && !map.has(lc)) map.set(lc, (map.size + 4) % 9);
    }
    return map;
  }, [ordered]);
  const lifeCircleOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of ordered) {
      if (!matchesCity(p, activeCities)) continue;
      if (!matchesDistrict(p, activeDistricts)) continue;
      const lc = lifeCircleValueOf(p);
      if (lc) counts.set(lc, (counts.get(lc) ?? 0) + 1);
    }
    return [...counts.entries()].map(([lifeCircle, count]) => ({
      value: lifeCircle,
      label: lifeCircle,
      count,
      colorIndex: lifeCircleColorIndex.get(lifeCircle) ?? 0,
    }));
    // activeCities／activeDistricts 以 key 代表，避免陣列身分每 render 變動
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, activeCityKey, activeDistrictKey, lifeCircleColorIndex]);
  const districtFilteredCount = districtScoped.filter((p) =>
    matchesDistrict(p, activeDistricts),
  ).length;
  // 已選生活圈不在目前縣市／行政區範圍內由下方一致性檢查清掉並保存。
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  /* 建商過濾選項：依目前縣市／生活圈範圍縮小（數量同口徑），
     記住的建商不在範圍內視同全部（偏好保留，換回範圍再套用）。 */
  const builderScoped = ordered.filter(
    (p) =>
      matchesCity(p, activeCities) &&
      matchesDistrict(p, activeDistricts) &&
      matchesLifeCircle(p, activeLifeCircles),
  );
  const builderOptions = builderOptionsFor(builderScoped);
  const activeBuilders = builderOptions
    .map((o) => o.value)
    .filter((v) => builderFilter.includes(v));
  /* 類型過濾選項（預售屋／成屋等實際類型）：依縣市／行政區／
     生活圈／建商範圍縮小，記住的類型不在範圍內視同全部。 */
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  /* 查核狀態過濾選項：依縣市／行政區／生活圈／建商／類型範圍
     縮小計數，判定與卡片查核標籤同一口徑。 */
  const verificationScoped = typeScoped.filter((p) =>
    matchesType(p, activeTypes),
  );
  const verificationOptions = verificationOptionsFor(verificationScoped);
  const activeVerifications = verificationOptions
    .map((o) => o.value)
    .filter((v) => verificationFilter.includes(v));
  /* 縣市／行政區／生活圈連動一致性（v1.9.89）：縣市改變時清掉
     不屬於已選縣市的行政區，行政區改變時清掉不屬於該行政區範圍
     的生活圈；還原偏好時同樣檢查，不還原出對不上的組合。
     修剪後同步保存 session 與伺服器偏好。建商與社區順序不動。 */
  const saveHomeFilterPref = useCallback(
    (key: string, value: string[], errorText: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {
        toast("error", errorText);
      });
    },
    [queryClient, toast],
  );
  useEffect(() => {
    if (ordered.length === 0) return;
    const nextDistricts = pruneDistrictFilter(
      districtFilter,
      activeCities,
      ordered,
    );
    const nextLifeCircles = pruneLifeCircleFilter(
      lifeCircleFilter,
      activeCities,
      nextDistricts,
      ordered,
    );
    if (nextDistricts.length !== districtFilter.length) {
      setDistrictFilter(nextDistricts);
      updateViewState({ homeDistrict: nextDistricts });
      saveHomeFilterPref(
        HOME_DISTRICT_KEY,
        nextDistricts,
        "行政區過濾保存失敗，下次開啟可能未還原",
      );
    }
    if (nextLifeCircles.length !== lifeCircleFilter.length) {
      setLifeCircleFilter(nextLifeCircles);
      updateViewState({ homeLifeCircle: nextLifeCircles });
      saveHomeFilterPref(
        HOME_LIFE_CIRCLE_KEY,
        nextLifeCircles,
        "生活圈過濾保存失敗，下次開啟可能未還原",
      );
    }
    // activeCities 以 key 代表，避免陣列身分每 render 變動
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, activeCityKey, districtFilter, lifeCircleFilter, saveHomeFilterPref]);
  const selectCity = (city: string[]) => {
    setCityFilter(city);
    updateViewState({ homeCity: city });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_CITY_KEY]: city } } : old,
    );
    void api.setPreference({ key: HOME_CITY_KEY, value: city }).catch(() => {
      toast("error", "縣市過濾保存失敗，下次開啟可能未還原");
    });
  };
  const selectDistrict = (district: string[]) => {
    setDistrictFilter(district);
    updateViewState({ homeDistrict: district });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_DISTRICT_KEY]: district } } : old,
    );
    void api.setPreference({ key: HOME_DISTRICT_KEY, value: district }).catch(() => {
      toast("error", "行政區過濾保存失敗，下次開啟可能未還原");
    });
  };
  const selectLifeCircle = (lifeCircle: string[]) => {
    setLifeCircleFilter(lifeCircle);
    updateViewState({ homeLifeCircle: lifeCircle });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old
        ? { ...old, prefs: { ...old.prefs, [HOME_LIFE_CIRCLE_KEY]: lifeCircle } }
        : old,
    );
    void api
      .setPreference({ key: HOME_LIFE_CIRCLE_KEY, value: lifeCircle })
      .catch(() => {
        toast("error", "生活圈過濾保存失敗，下次開啟可能未還原");
      });
  };
  const selectBuilder = (builder: string[]) => {
    setBuilderFilter(builder);
    updateViewState({ homeBuilder: builder });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_BUILDER_KEY]: builder } } : old,
    );
    void api.setPreference({ key: HOME_BUILDER_KEY, value: builder }).catch(() => {
      toast("error", "建商過濾保存失敗，下次開啟可能未還原");
    });
  };
  const selectType = (type: string[]) => {
    setTypeFilter(type);
    updateViewState({ homeType: type });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_TYPE_KEY]: type } } : old,
    );
    void api.setPreference({ key: HOME_TYPE_KEY, value: type }).catch(() => {
      toast("error", "類型過濾保存失敗，下次開啟可能未還原");
    });
  };
  const selectVerification = (verification: string[]) => {
    setVerificationFilter(verification);
    updateViewState({ homeVerification: verification });
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old
        ? { ...old, prefs: { ...old.prefs, [HOME_VERIFICATION_KEY]: verification } }
        : old,
    );
    void api
      .setPreference({ key: HOME_VERIFICATION_KEY, value: verification })
      .catch(() => {
        toast("error", "查核狀態過濾保存失敗，下次開啟可能未還原");
      });
  };
  /* 上方清除鈕（v1.35.0）：社區列表 tab 過濾區塊全部選項回
     預設——搜尋清空、縣市／行政區／生活圈／建商／類型／查核
     六列篩選清空（全部）、只看最愛關閉（最愛清單本身不動）；
     只動本 tab，其他 tab 不受影響。偏好經各 setter 同步
     session＋伺服器。 */
  const resetListFiltersToDefault = () => {
    setQuery("");
    selectCity([]);
    selectDistrict([]);
    selectLifeCircle([]);
    selectBuilder([]);
    selectType([]);
    selectVerification([]);
    if (favoritesOnly) setFavoritesOnly(false);
  };
  /* 列表過濾結果固定身分（v1.19.4 修切換 lag）：舊版每繪
     重 filter 產生新陣列，連帶卡片整批重建；改 useMemo，
     篩選以 join key 代表（陣列身分每繪變、內容不變不重算）。 */
  const activeLifeCircleKey = activeLifeCircles.join("\u0000");
  const activeBuilderKey = activeBuilders.join("\u0000");
  const activeTypeKey = activeTypes.join("\u0000");
  const activeVerificationKey = activeVerifications.join("\u0000");
  const projects = useMemo(
    () =>
      ordered.filter((p) => {
      if (favoritesOnly && !favorites.includes(p.slug)) return false;
      if (!matchesCity(p, activeCities)) return false;
      if (!matchesDistrict(p, activeDistricts)) return false;
      if (!matchesLifeCircle(p, activeLifeCircles)) return false;
      if (!matchesBuilder(p, activeBuilders)) return false;
      if (!matchesType(p, activeTypes)) return false;
      if (!matchesVerification(p, activeVerifications)) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
        .toLowerCase()
        .includes(q);
    }),
    // active* 以 key 代表，避免陣列身分每 render 變動
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      ordered,
      favoritesOnly,
      favorites,
      query,
      activeCityKey,
      activeDistrictKey,
      activeLifeCircleKey,
      activeBuilderKey,
      activeTypeKey,
      activeVerificationKey,
    ],
  );
  /* 停止更新固定回呼（v1.19.4）：updateCtl.stopUpdate 每繪
     新身分會打穿下方卡片 useMemo，改 ref 轉交固定身分。 */
  const stopUpdateRef = useRef(updateCtl.stopUpdate);
  stopUpdateRef.current = updateCtl.stopUpdate;
  const stopUpdateStable = useCallback(
    (slug: string) => stopUpdateRef.current(slug),
    [],
  );

  /* 社區卡片整批固定元素（v1.19.4 修切換 lag）：列表內嵌
     Home，舊版 Home 任何重繪（切 tab、置頂回報）都重建
     全部卡片；改 useMemo，資料／篩選／最愛／更新狀態不變
     時元素身分不變，React 直接跳過整批卡片重繪。空狀態
     文字只用到各 active 陣列長度，deps 以長度代表。 */
  const listCards = useMemo(
    () => (
      <>
      <div className="mt-3 space-y-3">
        {projects.length === 0 && (
          <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
            {ordered.length === 0
              ? "目前還沒有社區。請在聊天請 Muse 新增社區，例如「請幫我新增○○社區」；也可以點下方「新增社區」建立待查證社區，Muse 會查證內政部實價登錄後匯入。"
              : favoritesOnly && favorites.length === 0
              ? "尚無最愛社區，點卡片右上星號加入我的最愛。"
              : favoritesOnly
                ? "目前篩選下沒有最愛社區，關閉「只看最愛」或清除其他篩選看所有社區。"
                : query
                  ? "找不到符合的社區。"
              : activeLifeCircles.length > 0
                ? "目前篩選下沒有社區，點上方生活圈清除已選看所有社區。"
                : activeDistricts.length > 0
                  ? "目前篩選下沒有社區，點上方行政區清除已選看所有社區。"
                  : activeBuilders.length > 0
                    ? "目前篩選下沒有社區，點上方建商清除已選看所有社區。"
                    : activeCities.length > 0
                      ? "目前篩選下沒有社區，點上方縣市清除已選看所有社區。"
                      : activeVerifications.length > 0
                        ? "目前查核狀態篩選下沒有社區，點上方查核清除已選看所有社區。"
                        : "目前篩選下沒有社區，清除篩選看所有社區。"}
          </p>
        )}
        {projects.map((p) => {
          const info = p.data as unknown as ProjInfo;
          const agg = info.aggregate;
          // 均價缺值推算（v1.0.5）：匯入沒填 aggregate 彙總時，
          // 用伺服器依明細現算的均價（排除特殊交易與疑重複、
          // 與單價範圍同口徑，getHome unitPriceAvgWan），
          // 舊資料卡片不再只顯示「—」；有彙總值仍以彙總為準、
          // avgLabel 口徑標示不變。
          const aggAvg =
            agg?.avgUnitPriceWan ?? agg?.unitPriceAvgWan ?? p.unitPriceAvgWan ?? undefined;
          // 單價範圍一律排除特殊交易（v1.12.57）：有明細就用伺服器
          // 依明細現算的不含特殊交易範圍；無明細（只有彙總）才用
          // 匯入彙總值。
          const aggMin =
            p.importedCount > 0
              ? p.unitPriceRangeMinWan
              : (agg?.minUnitPriceWan ?? agg?.unitPriceMinWan);
          const aggMax =
            p.importedCount > 0
              ? p.unitPriceRangeMaxWan
              : (agg?.maxUnitPriceWan ?? agg?.unitPriceMaxWan);
          const pending = info.status === "pending" || (p.importedCount === 0 && !agg);
          const updateStopping = updateCtl.stopping.has(p.slug);
          const updating =
            (p.updateRequested ||
              (requestUpdate.isPending && requestUpdate.variables === p.slug)) &&
            !updateStopping;
          const registered = agg?.registeredCount ?? p.importedCount;
          // 縣市已在卡片右側標籤標示，副標只留行政區與地址，不重複。
          const subtitle = [p.district, info.address].filter(Boolean).join("・");
          // 建商不明顯示「建商待查證」不猜（與建商篩選同一口徑）。
          const sub2 = [builderLabel(p), completionCardText(info)]
            .filter(Boolean)
            .join("・");
          return (
            <article
              key={p.slug}
              className="flex flex-col rounded-2xl bg-[var(--surface)] p-4 hover:bg-[var(--surface)] active:bg-[var(--surface)]"
            >
              {/* 建案名稱完整顯示、不截斷：名稱獨佔第一列（可自然換行），
                  類型/狀態標籤移到名稱下方，不擠壓名稱；縣市標籤與更新按鈕固定右上。 */}
              <div className="flex items-start gap-2">
                <span className="flex min-w-0 flex-1 items-start gap-1">
                  <h2 className="min-w-0 break-words text-lg font-bold leading-snug">
                    {p.name}
                  </h2>
                  <CopyProjectNameButton name={p.name} toast={toast} />
                </span>
                <FavoriteButton
                  name={p.name}
                  favorite={favorites.includes(p.slug)}
                  onToggle={() => toggleFavorite(p.slug)}
                  className="-mt-1"
                />
                {p.city.trim() && (
                  <span
                    className="mt-0.5 shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold"
                    style={{
                      background: `var(--bldg-${cityColorIndex.get(p.city.trim()) ?? 0}-bg)`,
                      color: `var(--bldg-${cityColorIndex.get(p.city.trim()) ?? 0})`,
                    }}
                  >
                    {p.city.trim()}
                  </span>
                )}
                <UpdateButton
                  updating={updating}
                  pending={requestUpdate.isPending && requestUpdate.variables === p.slug}
                  completing={updateCtl.completing[p.slug] ?? null}
                  stopping={updateStopping}
                  onClick={() => requestUpdate.mutate(p.slug)}
                  onStop={() => stopUpdateStable(p.slug)}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <PropertyTypeTag type={info.propertyType} />
                {info.lifeCircle?.trim() && (
                  <span
                    className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold"
                    style={{
                      background: `var(--bldg-${lifeCircleColorIndex.get(info.lifeCircle.trim()) ?? 0}-bg)`,
                      color: `var(--bldg-${lifeCircleColorIndex.get(info.lifeCircle.trim()) ?? 0})`,
                    }}
                  >
                    {info.lifeCircle.trim()}
                  </span>
                )}
                <span
                  className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
                  style={
                    pending || updating
                      ? { background: "var(--orange-bg)", color: "var(--orange)" }
                      : { background: "var(--success-bg)", color: "var(--success)" }
                  }
                >
                  {updating ? "查證中…" : pending ? "待查證匯入" : `已登錄 ${registered} 筆`}
                </span>
                <VerificationTag name={p.name} info={info} updatedAt={p.updatedAt} />
              </div>
              {subtitle && <p className="mt-0.5 text-sm text-[var(--dim)]">{subtitle}</p>}
              {sub2 && <p className="text-sm text-[var(--dim)]">{sub2}</p>}
              {updating ? (
                <p
                  className="mt-3 rounded-xl px-3 py-2.5 text-sm leading-relaxed"
                  style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
                  role="status"
                >
                  已送出更新要求
                  {p.updateRequestedAt ? `（${fmtRequestedAt(p.updateRequestedAt)}）` : ""}
                  ，Muse 查證資料來源後會匯入成交明細。按右上角停止圖示可停止，保留原資料。
                </p>
              ) : pending ? (
                <p className="mt-3 rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-sm leading-relaxed text-[var(--dim)]">
                  已建立，按右上角更新按鈕後，Muse 才會查證資料來源並匯入成交明細。
                </p>
              ) : (
                // 指標格留內距（小工具設計 Skill 1.51.0）：文字不貼邊框，
                // 長標籤在內距內換行置中；同類 StatCard／KeyStatCard／
                // 來源灰框原本即 p-3 以上，一併掃過無貼邊。
                <div className="tnum mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="min-w-0 rounded-xl bg-[var(--surface2)] px-3 py-2.5">
                    <p
                      className="whitespace-nowrap font-bold leading-snug"
                      style={{
                        color: "var(--unit-price)",
                        fontSize: metricFontSize(fmt(aggAvg), 16, 78, 12),
                      }}
                    >
                      {fmt(aggAvg)}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--dim)]">{agg?.avgLabel ? `${agg.avgLabel} 萬/坪` : "均價 萬/坪"}</p>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[var(--surface2)] px-3 py-2.5">
                    <p
                      className="whitespace-nowrap font-bold leading-snug"
                      style={{
                        color: "var(--unit-price)",
                        fontSize: metricFontSize(
                          aggMin != null && aggMax != null
                            ? `${fmt(aggMin, 1)}–${fmt(aggMax, 1)}`
                            : "—",
                          16,
                          78,
                          11,
                        ),
                      }}
                    >
                      {aggMin != null && aggMax != null
                        ? `${fmt(aggMin, 1)}–${fmt(aggMax, 1)}`
                        : "—"}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--dim)]">單價範圍</p>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[var(--surface2)] px-3 py-2.5">
                    <p
                      className="whitespace-nowrap font-bold leading-snug"
                      style={{
                        fontSize: metricFontSize(
                          `${registered}${info.totalUnits ? `/${info.totalUnits}` : ""}`,
                          16,
                          78,
                          12,
                        ),
                      }}
                    >
                      {registered}
                      {info.totalUnits ? `/${info.totalUnits}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--dim)]">實價已登錄／總戶數</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                aria-label={`查看${p.name}銷售表與成交明細`}
                onClick={() => onOpen(p.slug)}
                className="pressable mt-4 h-11 w-full rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
              >
                {pending ? "查看社區資料" : "查看銷售表與成交明細"}
              </button>
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-[var(--dim)]">
        各資料來源並列、不合併，差異見各社區頁；出廠預設只有內政部實價登錄。
      </p>
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      projects,
      ordered.length,
      favorites,
      favoritesOnly,
      query,
      activeLifeCircles.length,
      activeDistricts.length,
      activeBuilders.length,
      activeCities.length,
      activeVerifications.length,
      cityColorIndex,
      lifeCircleColorIndex,
      updateCtl.stopping,
      updateCtl.completing,
      requestUpdate.isPending,
      requestUpdate.variables,
      toast,
      onOpen,
      toggleFavorite,
      stopUpdateStable,
    ],
  );

  /* 社區順序維持已存順序（HOME_ORDER_KEY，v1.12.17 使用者要求
     移除拖曳排序：把手、長按拖曳、鍵盤移動全移除，卡片不再
     可拖；已存順序照舊套用不 reshuffle，新社區排在最後）。 */
  return (
    <div data-export-page="" className="page-back mx-auto w-full max-w-3xl px-4 pb-28 pt-safe-offset-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold leading-tight">房地產 App</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="tnum text-xs text-[var(--dim)]">{VERSION}</p>
            <button
              type="button"
              aria-label={checkingUpdate ? "停止檢查更新" : "檢查更新"}
              onClick={manualCheckUpdate}
              className="pressable inline-flex min-h-[36px] select-none items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--blue-tag)] [-webkit-touch-callout:none]"
            >
              {checkingUpdate ? (
                <>
                  <StopIcon size={12} />
                  <span>停止</span>
                  <span aria-hidden className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--blue-tag)] border-t-transparent" />
                </>
              ) : (
                <span>檢查更新</span>
              )}
            </button>
          </div>
        </div>
        {/* 新增社區移到標題列右側玻璃膠囊（主版 v1.41.0 同步）：
            四 tab 同位置，不跟過濾條件放同一區。 */}
        <div className="flex shrink-0 items-center gap-2 self-center">
          <button
            type="button"
            aria-label="新增社區"
            onClick={() => setAdding(true)}
            className="glass pressable flex h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-semibold text-[var(--accent)]"
          >
            <span aria-hidden className="text-base leading-none">
              ＋
            </span>
            新增社區
          </button>
        {/* 相機按鈕截圖匯出（共用定版）＋ … 選單重新整理；
            重新整理中選單項變停止重新整理。 */}
        <HeaderActionsMenu
          darkMode={darkMode}
          onDarkModeChange={onDarkModeChange}
          baseName={
            homeTab === "compare"
              ? "獲利率比較"
              : homeTab === "price"
                ? "房價比較"
                : homeTab === "map"
                  ? "捷運地圖"
                  : "社區列表"
          }
          toast={toast}
          second={{
            label: "重新整理",
            idleSub: "社區清單",
            pendingLabel: "停止重新整理",
            pendingSub: "重新整理中…",
            completingLabel: "已重新整理",
            completingErrorLabel: "重新整理失敗",
            phase: phaseOf(
              refresh.isPending,
              refreshCtl.completing,
              false,
              refreshCtl.stopping,
            ),
            onSelect: () => {
              if (refresh.isPending) refreshCtl.stop();
              else refreshCtl.start();
            },
          }}
        />
        </div>
      </header>

      {updateBanner && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--blue-bg)] px-3.5 py-3"
          style={{ borderLeft: "4px solid #f59e0b" }}
        >
          <div className="min-w-0 flex-1 text-sm leading-relaxed text-[var(--text)]">
            <p className="font-semibold">
              有新版 v{updateBanner.latest}，請在聊天跟你的 Muse 說「更新房地產 App」
              <CopyProjectNameButton
                name="更新房地產 App"
                toast={toast}
                pill
                successText="已複製：更新房地產 App"
                errorText="複製失敗，請手動輸入「更新房地產 App」"
                ariaLabel="複製「更新房地產 App」"
              />
            </p>
            {updateBanner.notes && (
              <p className="mt-0.5 text-[13px] text-[var(--dim)]">{updateBanner.notes}</p>
            )}
            <a
              href={updateBanner.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block select-none font-semibold text-[var(--blue-tag)] underline underline-offset-2 [-webkit-touch-callout:none]"
            >
              查看 GitHub
            </a>
          </div>
          <button
            type="button"
            aria-label="關閉更新提示"
            onClick={dismissUpdateBanner}
            className="pressable flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full text-base font-bold text-[var(--dim)] [-webkit-touch-callout:none]"
          >
            <CloseIcon />
          </button>
        </div>
      )}

      {/* tab 列置頂（v1.18.0）：往下滑凍結在頂部，搜尋卡展開時
          固定在它下方（HomeFilterCard 共用置頂）；高度固定 48px
          不跳位，陰影與下方內容分層，z-40 在內容與凍結表頭
          （z-30）之上、篩選面板與 dialog 之下。
          只要收合（不看捲動位置，滑到最上面也一樣），tab 列
          同列右側留搜尋／篩選小膠囊（例如房價比較旁邊），
          tab 列動態縮寬、字級
          流體縮小不換行不截斷（照置頂同列規則），小膠囊徽章
          （v1.0.5：置頂列本地適配層加不透明頁面底色
          .home-tab-sticky，捲動時篩選卡文字不從膠囊上下左右
          透出；共用 LiquidGlassTabs 本體不改。）
          顯示目前生效篩選數，點按展開回原本搜尋卡；展開／縮起
          320ms 平順，凍結表頭跟著上移／下移不被蓋。 */}
      <div className="home-tab-sticky sticky top-safe-offset-2 z-40 -mx-4 mt-4 flex items-center px-4">
        {/* v1.34.0 首頁四 tab 換跨工具共用 LiquidGlassTabs
            ：定住實心灰膠囊平面、
            選中藍色加粗、按住放大約 1.10 變淺轉半透明玻璃、
            放開才切換、拖出／捲動取消；equal 等寬滿版，
            五字「獲利率比較」多分寬度與收合小膠囊同列時
            流體字級在 theme.css .home-liquid-tabs 保留舊定版
            （字不貼邊不截斷）。切換邏輯 switchTab 不變：
            保留掛載、水平滑移、捲動位置各自保留、pending
            回饋先畫。 */}
        <LiquidGlassTabs
          label="首頁分頁"
          equal
          className={`min-w-0 flex-1 home-liquid-tabs${filterPillVisible ? " is-narrow" : ""}`}
          options={[
            { key: "list", label: "社區列表" },
            { key: "compare", label: "獲利率比較" },
            { key: "price", label: "房價比較" },
            { key: "map", label: "捷運地圖" },
          ]}
          value={pendingTab ?? homeTab}
          onChange={(key) => switchTab(key as HomeTabKey)}
        />
        {/* 小膠囊外層不裁切（v1.19.2 修灰底矩形）：寬度動畫
            讓位，膠囊本身 w-full 圓角裁內容，陰影跟著膠囊
            形狀、四周透出頁面底色，不再有灰色矩形塊。 */}
        <div
          data-export-exclude=""
          aria-hidden={!filterPillVisible || undefined}
          className={`home-filter-pill-wrap shrink-0${filterPillVisible ? " is-visible" : ""}`}
          style={{
            marginLeft: filterPillVisible ? 8 : 0,
            pointerEvents: filterPillVisible ? "auto" : "none",
          }}
        >
          <button
            type="button"
            data-filter-expand=""
            tabIndex={filterPillVisible ? 0 : -1}
            aria-label={
              filterActiveCount > 0
                ? `展開搜尋與篩選，目前套用 ${filterActiveCount} 個篩選條件`
                : "展開搜尋與篩選，目前沒有套用篩選"
            }
            onClick={() => {
              setFilterCollapsed(false);
              requestAnimationFrame(() => {
                document
                  .querySelector<HTMLElement>("[data-filter-collapse]")
                  ?.focus({ preventScroll: true });
              });
            }}
            className="pressable flex h-12 w-full min-w-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full bg-[var(--surface)] px-3 text-[13px] font-bold shadow-[0_8px_24px_rgba(0,0,0,0.10)] ring-1 ring-[var(--border)]"
            style={{
              color:
                filterActiveCount > 0
                  ? "var(--blue-tag)"
                  : "var(--dim)",
            }}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.8-3.8" />
            </svg>
            <span className="max-[480px]:hidden">篩選</span>
            {filterActiveCount > 0 && (
              <span
                aria-hidden
                className="tnum rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-white"
                style={{ background: "#c2410c" }}
              >
                {filterActiveCount}
              </span>
            )}
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 shrink-0 max-[340px]:hidden"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m5 9 7 7 7-7" />
            </svg>
          </button>
        </div>
      </div>

      {/* 四 tab 保留掛載（v1.19.3、v1.19.4 滑移）：造訪過的
          tab 隱藏不卸載（display none 隔離繪製），切回不
          重算、地圖視角與各 tab 狀態原樣保留；未造訪不先
          掛載，首次切換才建。滑移期間舊頁絕對定位疊在
          新頁上滑出、新頁在文件流滑入，容器 overflow-x
          clip 不出橫向捲軸，外觀全程不變不閃（v1.19.7）。 */}
      <div className={`relative${sliding ? " tab-sliding" : ""}`}>
      <div
        ref={(el) => {
          tabPanelRefs.current.map = el;
        }}
        hidden={homeTab !== "map" && sliding?.from !== "map"}
        aria-hidden={sliding?.from === "map" || undefined}
        inert={sliding?.from === "map"}
        className={`home-tab-panel${sliding?.from === "map" ? " tab-panel-outgoing" : ""}`}
      >
        {visitedTabs.has("map") && (
        <HomeMapTab
          ordered={ordered}
          cityOptions={cityOptions}
          lifeCircleColorIndex={lifeCircleColorIndex}
          savedCity={savedMapCity}
          savedDistrict={savedMapDistrict}
          savedLifeCircle={savedMapLifeCircle}
          savedBuilder={savedMapBuilder}
          savedType={savedMapType}
          savedQuery={savedMapQuery}
          savedStations={savedMapStations}
          savedWindow={savedMapWindow}
          savedPriceMode={savedMapPriceMode}
          savedWalkSort={savedMapWalkSort}
          savedWalkPerPage={savedMapWalkPerPage}
          savedMinutes={savedMapMinutes}
          savedZoom={savedMapZoom}
          savedCenter={savedMapCenter}
          savedStaticView={savedMapStaticView}
          savedSelection={savedMapSelection}
          savedSelectionOpen={savedMapSelectionOpen}
          savedWalkBackfill={savedMapWalkBackfill}
          savedPrefs={home?.prefs ?? null}
          filterBar={filterBarControls.map}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          toast={toast}
          onOpen={onOpen}
        />
        )}
      </div>
      <div
        ref={(el) => {
          tabPanelRefs.current.price = el;
        }}
        hidden={homeTab !== "price" && sliding?.from !== "price"}
        aria-hidden={sliding?.from === "price" || undefined}
        inert={sliding?.from === "price"}
        className={`home-tab-panel${sliding?.from === "price" ? " tab-panel-outgoing" : ""}`}
      >
        {visitedTabs.has("price") && (
        <PriceCompare
          ordered={ordered}
          cityOptions={cityOptions}
          lifeCircleColorIndex={lifeCircleColorIndex}
          prefsLoaded={home != null}
          savedSelection={savedPriceSelection}
          fallbackSelection={priceFallbackSelection}
          savedSelectionOpen={savedPriceSelectionOpen}
          savedCity={savedPriceCity}
          savedDistrict={savedPriceDistrict}
          savedLifeCircle={savedPriceLifeCircle}
          savedBuilder={savedPriceBuilder}
          savedType={savedPriceType}
          savedLayout={savedPriceLayout}
          savedQuery={savedPriceQuery}
          savedTrade={savedPriceTrade}
          savedWindow={savedPriceWindow}
          savedFromYear={savedPriceFromYear}
          savedTableSort={savedPriceTableSort}
          savedPriceRange={savedPriceRange}
          savedUnitThreshold={savedPriceThreshold}
          savedTotalThreshold={savedPriceTotalThreshold}
          filterBar={filterBarControls.price}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          toast={toast}
          onOpen={onOpen}
        />
        )}
      </div>
      <div
        ref={(el) => {
          tabPanelRefs.current.compare = el;
        }}
        hidden={homeTab !== "compare" && sliding?.from !== "compare"}
        aria-hidden={sliding?.from === "compare" || undefined}
        inert={sliding?.from === "compare"}
        className={`home-tab-panel${sliding?.from === "compare" ? " tab-panel-outgoing" : ""}`}
      >
        {visitedTabs.has("compare") && (
        <ProfitCompare
          ordered={ordered}
          cityOptions={cityOptions}
          lifeCircleColorIndex={lifeCircleColorIndex}
          savedSelection={savedCompareSelection}
          savedSelectionOpen={savedCompareSelectionOpen}
          savedCity={savedCompareCity}
          savedDistrict={savedCompareDistrict}
          savedLifeCircle={savedCompareLifeCircle}
          savedBuilder={savedCompareBuilder}
          savedType={savedCompareType}
          savedLayout={savedCompareLayout}
          savedQuery={savedCompareQuery}
          savedResale={savedCompareResale}
          savedTableSort={savedCompareTableSort}
          sellWindow={sellWindow}
          buyWindow={buyWindow}
          onSellWindowChange={onSellWindowChange}
          onBuyWindowChange={onBuyWindowChange}
          kingBasis={kingBasis}
          onKingBasisChange={onKingBasisChange}
          filterBar={filterBarControls.compare}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          toast={toast}
          onOpen={onOpen}
        />
        )}
      </div>
      <div
        ref={(el) => {
          tabPanelRefs.current.list = el;
        }}
        hidden={homeTab !== "list" && sliding?.from !== "list"}
        aria-hidden={sliding?.from === "list" || undefined}
        inert={sliding?.from === "list"}
        className={`home-tab-panel${sliding?.from === "list" ? " tab-panel-outgoing" : ""}`}
      >
        {visitedTabs.has("list") && (
        <>
      {/* 搜尋＋六列篩選（查核狀態為列表頁獨有）與獲利率／房價比較共用同一張 HomeFilterCard
          （三頁畫面一致、狀態各自獨立；搜尋可搜別名） */}
      <HomeFilterCard
        ariaLabel="搜尋與過濾社區"
        className="mt-4"
        filterBar={filterBarControls.list}
        onClearAll={resetListFiltersToDefault}
        clearAriaLabel="清除社區列表全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型、查核清空，只看最愛關閉；其他分頁不受影響"
        extraActiveFilterCount={favoritesOnly ? 1 : 0}
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商"
        filters={[
          {
            noun: "縣市",
            options: cityOptions,
            selected: cityFilter,
            allCount: ordered.length,
            onChange: selectCity,
            ariaLabel: "依縣市過濾社區",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: selectDistrict,
            ariaLabel: "依行政區過濾社區",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: selectLifeCircle,
            ariaLabel: "依生活圈過濾社區",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: selectBuilder,
            ariaLabel: "依建商過濾社區",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: selectType,
            ariaLabel: "依類型過濾社區",
          },
          {
            noun: "查核",
            options: verificationOptions,
            selected: verificationFilter,
            allCount: verificationScoped.length,
            onChange: selectVerification,
            ariaLabel: "依資料查核狀態過濾社區",
          },
        ]}
      >
        <div className="mt-2.5 flex items-center gap-2">
          <FavoritesOnlyToggle
            favoritesOnly={favoritesOnly}
            favoritesCount={favorites.length}
            onToggle={() => setFavoritesOnly(!favoritesOnly)}
          />
          {favoritesOnly && (
            <span className="text-xs text-[var(--dim)]" role="status">
              目前只顯示最愛社區
            </span>
          )}
        </div>
      </HomeFilterCard>

      {listCards}
        </>
        )}
      </div>
      </div>
      {adding && (
        <AddCommunitySheet
          onClose={() => setAdding(false)}
          onAdded={() => setAdding(false)}
          toast={toast}
        />
      )}
    </div>
  );
}

/* ---------- App ---------- */
export function App() {
  const queryClient = useQueryClient();
  /* 浮動選單／dialog／面板開著時隱藏 go top（v1.39.1），
     避免擋住面板右下按鈕；關閉即還原（共用 BackToTopButton
     副本禁止手改，App 層包一層 visibility＋inert 控制）。 */
  const floatingLayerOpen = useFloatingLayerOpen();
  // 目前社區頁存 session：整頁重載後直接還原原社區，不閃回首頁。
  const [slug, setSlug] = useState<string | null>(() => {
    const s = readViewState().slug;
    return typeof s === "string" && s ? s : null;
  });
  const slugRef = useRef(slug);
  slugRef.current = slug;
  const home = useQuery({
    queryKey: ["home"],
    queryFn: () => api.getHome({}),
    // 在社區頁時停首頁輪詢：別的社區查證中不連帶重抓首頁打擾目前頁；
    // 返回首頁時 back() 失效首頁查詢補抓，卡片原地更新。
    // 查證中 15 秒輪詢等背景匯入完成：新社區、新生活圈／建商等
    // 選項不需重新整理就出現，
    // 勾選對帳自動加入新社區、手動取消的不加回（小工具設計
    // Skill v1.63.0 選項即時更新通則）。
    // v1.12.41：閒置 60 秒輪詢拿掉（用一陣子整頁重繪像重整）；
    // 只在有社區查證中才 15 秒輪詢等匯入完成，外部新增靠回前景
    // 同步＋切 tab 同步＋手動重新整理。focus／重連不自動重抓。
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    /* 背景匯入隔離（v1.12.41）：正在看社區頁且首頁資料已有時停用
       首頁查詢，別的社區匯入完成推播失效只標記 stale、不重抓，
       不連帶重繪目前社區頁（memo＋props 穩定）、不閃不跳不重置
       捲動／篩選；返回首頁 back() 失效補抓，計數與卡片原地更新。
       首次直接還原社區頁（尚無首頁快取）仍抓一次載偏好。 */
    enabled: slug == null || queryClient.getQueryData(["home"]) == null,
    refetchInterval: (q) =>
      slugRef.current
        ? false
        : q.state.data?.projects.some((p) => p.updateRequested)
          ? 15000
          : false,
  });
  /* 外部新增／匯入即時同步（v1.12.39 使用者要求：新增完社區後
     上面搜尋條件的數字與內容也要更新，已選苗栗再加苗栗建案
     計數要跟上）：篩選選項與計數本就由 home.projects 即時
     推導，缺的是資料到達——聊天裡新增／背景匯入時 App 多半在
     背景，失效推播可能錯過、輪詢在背景暫停、SDK 預設 focus
     不重抓。回前景（visibility／focus／pageshow）立刻失效
     首頁＋比較查詢重抓，三 tab 縣市／行政區／生活圈／建商／
     類型選項、計數與結果同步最新資料，不等輪詢或手動
     重新整理。社區頁停留時不抓首頁（維持 SPA 隔離，返回時
     back() 本就補抓）；同一次回前景多事件以 2 秒節流去重。 */
  /* v1.12.41 使用者回報「用一下會重整」：v1.12.39 的點按同步讓
     連續使用時每隔 10 秒點按就失效重抓首頁＋比較（七千多筆明細），
     整頁重繪＋捲動錨定強制捲回，看起來像重整。改為只在真的離開
     過前景（visibility hidden／pagehide）後，回前景或第一次點按
     才同步一次；連續使用中點按、focus、pageshow 都不重抓。
     外部新增後回 App（曾切到聊天＝hidden）仍立刻更新三 tab
     篩選計數，切 tab 同步與手動重新整理保留。 */
  const wasHiddenRef = useRef(false);
  useEffect(() => {
    const syncIfReturned = () => {
      if (slugRef.current || !wasHiddenRef.current) return;
      if (document.visibilityState === "hidden") return;
      wasHiddenRef.current = false;
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["profit-compare"] });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") wasHiddenRef.current = true;
      else syncIfReturned();
    };
    const onPageHide = () => {
      wasHiddenRef.current = true;
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("focus", syncIfReturned);
    window.addEventListener("pageshow", syncIfReturned);
    // 宿主切回 Space 未必送 visibility／focus（webview 保活）：
    // 曾離開前景時，回到畫面後第一次點按補同步；沒離開過不抓。
    window.addEventListener("pointerdown", syncIfReturned, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("focus", syncIfReturned);
      window.removeEventListener("pageshow", syncIfReturned);
      window.removeEventListener("pointerdown", syncIfReturned, {
        capture: true,
      });
    };
  }, [queryClient]);
  /* 首頁社區資料變動（新增／匯入／更新完成，含輪詢與回前景
     重抓到的）連動失效比較成交查詢：獲利率／房價兩 tab 的
     轉手・成交計數、勾選清單與結果跟著最新社區同步，不等
     比較查詢自己重抓。只看社區簽名（slug＋更新時間
     ＋明細筆數），偏好寫入或輪詢無變動不觸發；首次載入不
     失效，比較頁自己會抓。 */
  const homeProjectsSigRef = useRef<string | null>(null);
  useEffect(() => {
    const projects = home.data?.projects;
    if (!projects) return;
    const sig = projects
      .map((p) => `${p.slug}:${p.updatedAt}:${p.importedCount}`)
      .join("|");
    if (homeProjectsSigRef.current == null) {
      homeProjectsSigRef.current = sig;
      return;
    }
    if (sig === homeProjectsSigRef.current) return;
    homeProjectsSigRef.current = sig;
    void queryClient.invalidateQueries({ queryKey: ["profit-compare"] });
  }, [home.data?.projects, queryClient]);
  // 篩選偏好先用 session 快取（重載不閃預設值），伺服器較新時再換上。
  const sessionPrefsRef = useRef<Prefs | null>(
    normalizePrefs(readViewState().prefs),
  );
  const [prefs, setPrefsState] = useState<Prefs>(
    () => sessionPrefsRef.current ?? DEFAULT_PREFS,
  );
  /* Toast 共用副本（v1.35.0）：共用 push(text, kind) 與本地舊版
     push(kind, text) 順序相反，這裡 adapter 轉接，全 App 呼叫端
     與 toast prop 型別不變。 */
  const {
    toasts,
    push: pushSharedToast,
    dismiss,
  } = useSharedToasts();
  const push = useCallback(
    (kind: "success" | "error" | "stopped", text: string) => {
      pushSharedToast(text, kind);
    },
    [pushSharedToast],
  );
  /* 獲利王／賠售王排名基準：App 層共用一份，社區頁轉手獲利卡與
     獲利率比較頁王榜同基準、存同一伺服器偏好
     （HOME_COMPARE_KING_BASIS_KEY）。session 優先、次伺服器偏好、
     預設金額（維持原口徑）；首頁資料晚到時使用者尚未動過就套用
     伺服器還原值。瀏覽選擇操作成功不跳 toast，保存失敗才提示。 */
  const kingBasisTouchedRef = useRef(readViewState().compareKingBasis != null);
  const [kingBasis, setKingBasisState] = useState<CompareKingBasis>(
    () => readViewState().compareKingBasis ?? "amount",
  );
  useEffect(() => {
    if (kingBasisTouchedRef.current || !home.data) return;
    const raw = home.data.prefs?.[HOME_COMPARE_KING_BASIS_KEY];
    if (raw === "amount" || raw === "pct" || raw === "annual")
      setKingBasisState(raw);
  }, [home.data]);
  const onKingBasisChange = useCallback(
    (v: CompareKingBasis) => {
      kingBasisTouchedRef.current = true;
      setKingBasisState(v);
      updateViewState({ compareKingBasis: v });
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? { ...old, prefs: { ...old.prefs, [HOME_COMPARE_KING_BASIS_KEY]: v } }
          : old,
      );
      void api
        .setPreference({ key: HOME_COMPARE_KING_BASIS_KEY, value: v })
        .catch(() => {
          push("error", "排名基準保存失敗，下次開啟可能未還原");
        });
    },
    [push, queryClient],
  );
  /* 外層獲利率比較時間條件：App 層持有，存伺服器偏好
     （HOME_COMPARE_SELL/BUY_WINDOW_KEY），session 優先、次伺服器
     偏好、預設轉手全部／買入 2024 年後。進社區頁時帶入為起始值，社區內
     改選只影響該社區頁、不回寫這裡；離開再進重新帶入。 */
  const sellWindowTouchedRef = useRef(readViewState().compareSellWindow != null);
  const [sellWindow, setSellWindowState] = useState<CompareSellWindow>(
    () => normalizeCompareSellWindow(readViewState().compareSellWindow) ?? "all",
  );
  const buyWindowTouchedRef = useRef(readViewState().compareBuyWindow != null);
  const [buyWindow, setBuyWindowState] = useState<CompareBuyWindow>(
    () =>
      normalizeCompareBuyWindow(readViewState().compareBuyWindow) ??
      DEFAULT_COMPARE_BUY_WINDOW,
  );
  useEffect(() => {
    if (!home.data) return;
    if (!sellWindowTouchedRef.current) {
      const raw = normalizeCompareSellWindow(
        home.data.prefs?.[HOME_COMPARE_SELL_WINDOW_KEY],
      );
      if (raw != null) setSellWindowState(raw);
    }
    if (!buyWindowTouchedRef.current) {
      const raw = normalizeCompareBuyWindow(
        home.data.prefs?.[HOME_COMPARE_BUY_WINDOW_KEY],
      );
      if (raw != null) setBuyWindowState(raw);
    }
  }, [home.data]);
  const onSellWindowChange = useCallback(
    (v: CompareSellWindow) => {
      sellWindowTouchedRef.current = true;
      setSellWindowState(v);
      updateViewState({ compareSellWindow: v });
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? { ...old, prefs: { ...old.prefs, [HOME_COMPARE_SELL_WINDOW_KEY]: v } }
          : old,
      );
      void api
        .setPreference({ key: HOME_COMPARE_SELL_WINDOW_KEY, value: v })
        .catch(() => {
          push("error", "轉手時間保存失敗，下次開啟可能未還原");
        });
    },
    [push, queryClient],
  );
  const onBuyWindowChange = useCallback(
    (v: CompareBuyWindow) => {
      buyWindowTouchedRef.current = true;
      setBuyWindowState(v);
      updateViewState({ compareBuyWindow: v });
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? { ...old, prefs: { ...old.prefs, [HOME_COMPARE_BUY_WINDOW_KEY]: v } }
          : old,
      );
      void api
        .setPreference({ key: HOME_COMPARE_BUY_WINDOW_KEY, value: v })
        .catch(() => {
          push("error", "買入時間保存失敗，下次開啟可能未還原");
        });
    },
    [push, queryClient],
  );
  /* 生活機能標準等單一偏好保存（v1.29.0）：即時更新 home
     快取偏好＋寫伺服器，社區頁單一版與捷運地圖清單版共用
     同一 key，任一處切換另一處還原同一選擇。 */
  const saveLivingPref = useCallback(
    (key: string, value: unknown, errorText: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {
        push("error", errorText);
      });
    },
    [push, queryClient],
  );
  const { effectiveDark, onDarkModeChange } = useDarkMode(
    home.data?.prefs,
    saveLivingPref,
  );
  const saveTimer = useRef<number | undefined>(undefined);
  const prefsLoadedRef = useRef(false);

  /* 捲動位置即時存 session（節流 200ms＋pagehide 補存最後位置）：
     整頁重載後 ProjectPage/Home 資料一到就捲回原處。 */
  useEffect(() => {
    let raf = 0;
    let lastSave = 0;
    const save = () => {
      lastSave = Date.now();
      saveViewScroll(slugRef.current ?? HOME_SCROLL_KEY, pageScrollTop());
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (Date.now() - lastSave >= 200) save();
      });
    };
    const scroller = pageScroller();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  // 共用偏好只載入一次（首頁資料到達時）：之後不論進哪個建案都套同一份，
  // home 定時重抓也不覆蓋使用者當下改的條件。舊版每建案偏好在此遷移取最近
  // 一份並寫回共用 key（舊 key 保留不刪）。session 快取比伺服器新（改完
  // 條件還沒存到伺服器就重載）時保留 session 版並補存伺服器。
  useEffect(() => {
    if (!home.data || prefsLoadedRef.current) return;
    prefsLoadedRef.current = true;
    const { prefs: loaded, migrated } = loadSharedPrefs(home.data.prefs);
    const sessionPrefs = sessionPrefsRef.current;
    if (sessionPrefs && (sessionPrefs.savedAt ?? 0) > (loaded.savedAt ?? 0)) {
      setPrefsState(sessionPrefs);
      void api
        .setPreference({ key: SHARED_PREFS_KEY, value: sessionPrefs })
        .catch(() => {
          /* 補存失敗不擋畫面，下次改條件時會再存 */
        });
      return;
    }
    setPrefsState(loaded);
    updateViewState({ prefs: loaded });
    if (migrated) {
      void api
        .setPreference({
          key: SHARED_PREFS_KEY,
          value: { ...loaded, savedAt: Date.now() },
        })
        .catch(() => {
          /* 遷移寫回失敗不擋畫面，下次改條件時會再存共用一份 */
        });
    }
  }, [home.data]);

  const [pendingTarget, setPendingTarget] =
    useState<OpenCellTarget | null>(null);
  const open = useCallback((s: string, target?: OpenCellTarget) => {
    // 不再依建案重載偏好：共用一份直接套用，A 建案設好的條件 B 建案不用重設。
    // 主動點進社區照舊從頂部/明細第 1 頁開始（清掉該社區存的捲動與分頁）；
    // 帶 target（最高／最低卡、王卡）進頁後定位銷售表該格＋彈 Dialog。
    // 首頁目前捲動先存下，返回時回到原 tab 原位置（勾選/篩選/時間
    // 條件本就存 session 與伺服器偏好，不重整、不跳回社區列表）。
    saveViewScroll(HOME_SCROLL_KEY, pageScrollTop());
    const state = readViewState();
    updateViewState({
      slug: s,
      scroll: { ...(state.scroll ?? {}), [s]: 0 },
      txPage: { ...(state.txPage ?? {}), [s]: 1 },
    });
    slugRef.current = s;
    setPendingTarget(target ?? null);
    setSlug(s);
    scrollPageTo(0);
  }, []);
  const back = useCallback(() => {
    updateViewState({ slug: null });
    slugRef.current = null;
    setPendingTarget(null);
    setSlug(null);
    const homeTop = savedViewScroll(HOME_SCROLL_KEY);
    requestAnimationFrame(() => scrollPageTo(homeTop));
    // 背景匯入只更新該社區查詢、沒動首頁；返回時才補抓首頁，
    // 已有卡片資料原地更新不閃爍（下方 home.data 分支優先）。
    void queryClient.invalidateQueries({ queryKey: ["home"] });
  }, [queryClient]);

  const retryCtl = useStoppableRefresh({
    run: async () => {
      const r = await home.refetch();
      if (r.error) throw r.error;
    },
    queryKeys: [["home"]],
    toast: push,
    successText: "清單已重新整理",
  });
  const retryHome = retryCtl.mutation;

  const setPrefs = useCallback(
    (p: Prefs) => {
      const stamped = { ...p, savedAt: Date.now() };
      setPrefsState(stamped);
      // session 立即存（重載還原篩選），伺服器照舊 debounce 保存。
      updateViewState({ prefs: stamped });
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void api.setPreference({ key: SHARED_PREFS_KEY, value: stamped }).catch(() => {
          push("error", "偏好保存失敗，下次開啟可能未還原");
        });
      }, 400);
    },
    [push],
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {slug ? (
        <ProjectPage
          key={slug}
          slug={slug}
          prefs={prefs}
          setPrefs={setPrefs}
          savedPrefs={home.data?.prefs ?? null}
          savePref={saveLivingPref}
          kingBasis={kingBasis}
          onKingBasisChange={onKingBasisChange}
          seedSellWindow={sellWindow}
          seedBuyWindow={buyWindow}
          initialTarget={pendingTarget}
          onBack={back}
          toast={push}
          darkMode={effectiveDark}
          onDarkModeChange={onDarkModeChange}
        />
      ) : home.data ? (
        /* 已有首頁資料時背景重抓/失敗都原地顯示，不閃載入或錯誤頁 */
        <Home
          home={home.data}
          kingBasis={kingBasis}
          onKingBasisChange={onKingBasisChange}
          sellWindow={sellWindow}
          buyWindow={buyWindow}
          onSellWindowChange={onSellWindowChange}
          onBuyWindowChange={onBuyWindowChange}
          onOpen={open}
          toast={push}
          darkMode={effectiveDark}
          onDarkModeChange={onDarkModeChange}
        />
      ) : home.isPending ? (
        <p className="px-4 py-16 text-center text-sm text-[var(--dim)]">載入中…</p>
      ) : home.error ? (
        <div className="px-4 py-16 text-center">
          <p className="text-sm text-[var(--dim)]">載入失敗，請重新整理。</p>
          <button
            type="button"
            aria-label={
              retryCtl.stopping
                ? "停止中"
                : retryHome.isPending
                  ? "停止重新整理"
                  : "重試載入首頁"
            }
            aria-busy={retryHome.isPending}
            disabled={retryCtl.stopping}
            onClick={retryHome.isPending ? retryCtl.stop : retryCtl.start}
            className="pressable relative mt-4 h-10 overflow-hidden rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white disabled:opacity-80"
          >
            {retryCtl.stopping
              ? <StopLabel label="停止中…" faded />
              : retryHome.isPending
                ? <StopLabel label="停止重新整理" />
                : "重試"}
            <ActionProgressBar
              phase={phaseOf(retryHome.isPending, retryCtl.completing, false, retryCtl.stopping)}
            />
          </button>
        </div>
      ) : null}
      <SharedDragScrollbar />
      <div
        inert={floatingLayerOpen}
        style={
          floatingLayerOpen
            ? { visibility: "hidden", pointerEvents: "none" }
            : undefined
        }
      >
        <BackToTopButton />
      </div>
      <SharedToastStack toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
