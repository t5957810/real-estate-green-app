import { Fragment, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { api, type ApiResponse } from "./api";
import { MapViewer } from "@hatch/space-sdk/map";
import { WALK_COMMUNITIES, WALK_GENERATED_AT, WALK_METHOD, WALK_STATIONS, type WalkCommunity, type WalkMinutes, type WalkStation } from "./mrt-walk-data";
import { LIVING_AMENITY_BY_SLUG, LIVING_AMENITY_CATEGORIES, LIVING_AMENITY_CONFIGS, LIVING_AMENITY_DATE, LIVING_AMENITY_LIMITATIONS, LIVING_AMENITY_MOTO_BY_SLUG, LIVING_AMENITY_SOURCE, LIVING_AMENITY_THEORY, LIVING_AMENITY_THEORY_CORE, LIVING_AMENITY_THEORY_SHORT, type LivingAmenityCategory, type LivingAmenityConfig, type LivingAmenityItem } from "./life-circle-data";
/* 跨工具共用元件（./shared/ 為同步副本，禁止手改）：
   StopIcon／CameraIcon／Checkbox／MultiSortPanel（多條件
   拖曳排序，明細／生活機能／步行清單三處共用）／
   LiquidGlassTabs（分段控制，首頁四 tab 共用，樣式在
   theme.css .liquid-glass-tabs／.lg-tab-* 區塊）／
   Pagination（跨工具共用版，含按壓放大玻璃，筆數列與
   換頁錨點由 PaginationBar 外殼保留）。 */
import { StopIcon } from "./shared/StopIcon";
import { CameraIcon } from "./shared/CameraIcon";
import { Checkbox } from "./shared/Checkbox";
import { MultiSortPanel } from "./shared/MultiSortPanel";
import { LiquidGlassTabs } from "./shared/LiquidGlassTabs";
/* 基礎層共用元件：SearchInput（四 tab 搜尋列）、Toast
   （useToasts＋ToastStack，App 層 adapter 轉接參數順序）、
   BackButton（返回）、BackToTopButton＋DragScrollbar（分頁列
   加 data-avoid-go-top 避讓）、Toggle（剔除特殊交易，iOS 27
   綠定版）；theme.css import shared/theme-base.css。共用版
   功能較本地簡化者（InfoPopover rich children、多選面板
   分組色點、明細 dialog morph、Overlay 弱版捲動鎖等）不硬換，
   避免退化。 */
import { SearchInput } from "./shared/SearchInput";
import { useToasts as useSharedToasts, ToastStack as SharedToastStack } from "./shared/Toast";
import { BackButton } from "./shared/BackButton";
import { BackToTopButton, DragScrollbar as SharedDragScrollbar } from "./shared/BackToTop";

import type { BuildingStructure, Cell, CommunityAliases, CommunityDateSelection, CompareBuyWindow, CompareKingBasis, CompareSellWindow, CompareTableSort, CustomMonthRange, HomeData, HomeProject, LifeSortKey, LifeSortRule, OpenCellTarget, Prefs, ProjInfo, ProjectData, ResalePair, ResaleProfitStats, SortKey, SortRule, SourceSummary, Tx, TxPriceBounds, TxPriceRange, UnitPriceBasis, UnitPriceBasisCounts, WalkMinutesSelection, WalkSortKey, WalkSortRule } from "./types";
import { buildingColor, changePctText, compareSemverClient, fluidTitleFontSize, fmt, fmtInt, fmtYiWan, median, metricFontSize, monthIdxOf, monthLabel, monthRangeLabel, profitColor, rocToAd, signedArrow, signedPct, signedWan, textWidthUnits, tradeDateMs, tradeSortValue } from "./lib/format";
import { DEFAULT_PREFS, HOME_SCROLL_KEY, SHARED_PREFS_KEY, loadSharedPrefs, normalizePrefs, readViewState, saveViewScroll, savedViewScroll, updateViewState } from "./lib/prefs";
import { pageScrollTop, pageScroller, scrollPageTo, useFloatingLayerOpen, usePanelFit, useScrollLock } from "./lib/scroll";
import { SORT_OPTIONS, SPECIAL_STRIPES, UNIT_PRICE_BASIS_LABEL, aliasSourceEntries, aliasValues, basisChangeByTxIdOf, basisChangedHouseholdsIn, basisChangedLatestHouseholds, buildHistory, buildingTabLabel, buyWindowOptionsOf, classifyPriceTx, compareBuyWindowDetail, compareBuyWindowLabel, compareBuyWindowYear, compareSellWindowLabel, customSellRangeLabel, dateSelectionPrefsPatch, doorplateOf, earliestBuyYearOf, filterResaleStatsByLayout, filterResaleStatsByTime, groupLabel, hasParking, historyChange, historyTrendKeys, isNoParking, isSpecial, kingBasisLabel, kingBasisValue, kingRankText, makeCustomSellWindow, matchesDateSelectionTx, matchesTxPriceRange, middleSpecialNoteByTxId, normalizeCompareBuyWindow, normalizeCompareSellWindow, normalizeLifeSort, normalizeTxPriceRange, normalizeUnitThreshold, normalizeWalkSort, parkingTypeLabel, parseCustomSellRange, phantomNote, pickResaleKing, priceRangeActiveFlags, reconcileMatrix, resaleProfitStats, resolveStructure, sellWindowBoundsMs, sortLabel, specialLabel, storefrontTotalOf, timeWindowConditionText, txPriceBounds, txUnitKey, unitPriceBasis, unitPriceBasisCounts, unitPriceBasisCountsText, unitPriceBasisInfoItems, unitPriceLabel, unitText, walkLayersFor, isCancelledTx, layoutLabel, LAYOUT_CATEGORIES, LAYOUT_ORDER_ALL, normalizeLayoutLabel, soldLayoutLabel, displayLayoutLabel, uniqueSoldHouseholds, columnLayoutLabel, pingSplit, roomType } from "./lib/tx";
import { DEFAULT_COMPARE_BUY_WINDOW } from "./types";
import type { BuyWindowOption } from "./lib/tx";
import { SearchClearButton } from "./components/SearchClearButton";
import { InfoPopover } from "./components/InfoPopover";
import { PaginationBar, usePaginationAnchor } from "./components/PaginationBar";
import { CustomMonthRangePanel } from "./components/CustomMonthRangePanel";
import { type PriceDraftStore, PriceRangeFilter, createPriceDraftStore, priceInputText } from "./components/PriceRangeFilter";
import { StatCard } from "./components/StatCard";
import { VerificationTag, verificationFilterValue } from "./components/VerificationTag";
import { ActionProgressBar, StopLabel, fillProgressBeforeToast, phaseOf, HEADER_ROUND_BUTTON_CLASS, type CompletingKind, type ToastFn } from "./components/ActionProgress";
import { UpdateButton } from "./components/UpdateButton";
import { useExportScreenshot } from "./lib/export";
import { HeaderActionsMenu } from "./components/HeaderActionsMenu";
import { useDarkMode } from "./lib/theme";
import { BasisChangedChip, BasisChangedNote, CrownIcon, HistoryChangeBadge, KingBasisSegmented, KingRowBadge, MiddleSpecialChip, ResaleBadge, SignedPill, UnitLabel } from "./components/TxBadges";
import { CommunityBasicInfoTemplate, InfoBlock, PropertyTypeTag, completionCardText, knownPropertyType, splitParenthetical, totalUnitsParts } from "./components/BasicInfo";
import { DetailSheet, SelectedOverlay } from "./components/DetailSheet";
import { DateSelectionRow, Matrix, SalesYearChipList, type SalesYearMode } from "./components/Matrix";
import { ExcludeSpecialToggle } from "./components/ExcludeSpecialToggle";

const VERSION = "v1.0.12";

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

/** 浮出面板共用（v1.19.1）：奶白玻璃高不透明、浮在內容上方
 *  不透字、不被搜尋卡卡內捲動裁切；下方空間不足改往上展開，
 *  點外面關閉。只改這一支，全部面板定位同步。
 *  捲動隔離（v1.29.4）：面板本身不捲（flex 直欄、overflow
 *  hidden），呼叫端把搜尋列／底部按鈕列放捲動區外固定、選項
 *  清單放 min-h-0 flex-1 overflow-y-auto overscroll-contain
 *  的自有容器捲到底；展開期間 useScrollLock 鎖背景，手指在
 *  面板上滑只捲清單、背景不跟滑，關閉還原原位置。 */
function FixedGlassPanel({
  anchorRef,
  open,
  onClose,
  ariaLabel,
  children,
}: {
  anchorRef: { current: HTMLElement | null };
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useScrollLock(open);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(vw, 768) - 32;
      const spaceBelow = vh - rect.bottom - 18;
      const spaceAbove = rect.top - 18;
      const next =
        spaceBelow < 320 && spaceAbove > spaceBelow
          ? {
              bottom: vh - rect.top + 6,
              left: (vw - width) / 2,
              width,
              maxHeight: Math.max(180, spaceAbove),
            }
          : {
              top: rect.bottom + 6,
              left: (vw - width) / 2,
              width,
              maxHeight: Math.max(180, spaceBelow),
            };
      /* 位置沒變不 setPos：清單捲動也會冒到 capture scroll，
         舊版每次捲動都重渲染整個選項清單。 */
      setPos((prev) =>
        prev &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    };
    measure();
    /* 面板內部捲動不重新量測（錨點沒動、背景已鎖定）；
       只有其他容器捲動才跟隨錨點。 */
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      measure();
    };
    window.addEventListener("resize", measure);
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open, anchorRef]);
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-[70] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
        aria-hidden
        onClick={onClose}
      />
      <div
        ref={panelRef}
        data-floating-panel=""
        className="glass-panel pop-enter fixed z-[80] flex flex-col overflow-hidden rounded-2xl p-2.5"
        style={
          pos
            ? {
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: pos.width,
                maxHeight: pos.maxHeight,
              }
            : { visibility: "hidden" }
        }
        role="group"
        aria-label={ariaLabel}
      >
        {children}
      </div>
    </>
  );
}

/** 狀態分段篩選（獲利率轉手狀態／房價成交狀態共用同一支）：
 *  全部／有／尚無＋計數＋色點，搜尋卡一份、置頂展開同卡。 */
function StatusFilterSegmented<T extends string>({
  ariaLabel,
  options,
  value,
  ready,
  onChange,
}: {
  ariaLabel: string;
  options: {
    value: T;
    label: string;
    count: number;
    dotColor: string | null;
  }[];
  value: T;
  ready: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="mt-2.5 flex rounded-full bg-[var(--surface2)] p-1"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((o) => {
        const isActive = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={isActive}
            aria-label={`過濾社區：${o.label}${ready ? `（${o.count} 個）` : ""}`}
            disabled={!ready}
            onClick={() => onChange(o.value)}
            className="pressable flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-semibold disabled:opacity-50"
            style={
              isActive
                ? { background: "var(--accent)", color: "#fff" }
                : { color: "var(--text)" }
            }
          >
            {o.dotColor && (
              <span
                aria-hidden
                className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: isActive ? "#fff" : o.dotColor }}
              />
            )}
            {o.label}
            <span
              className="tnum text-xs font-bold"
              style={{
                color: isActive ? "rgba(255,255,255,0.85)" : "var(--dim)",
              }}
            >
              {ready ? o.count : "…"}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** 時間條件切換列：左標籤＋分段膠囊，局部更新不整表閃動、保留捲動；
 *  各列重點色不同（轉手藍、買入橘、排名黃）。 */
function TimeSegmentedRow<T extends string>({
  label,
  ariaLabel,
  options,
  value,
  onChange,
  activeStyle,
}: {
  label: string;
  ariaLabel: string;
  options: { value: T; label: string; aria: string }[];
  value: T;
  onChange: (v: T) => void;
  activeStyle: CSSProperties;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-9 w-14 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--dim)]">
        {label}
      </span>
      <div
        className="flex min-w-0 flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label={ariaLabel}
      >
        {options.map((o) => {
          const isActive = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={isActive}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm font-semibold"
              style={isActive ? activeStyle : { color: "var(--text)" }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SellWindowRow({
  label,
  noun,
  value,
  onChange,
}: {
  /** 左標籤（轉手時間／成交時間）。 */
  label: string;
  /** 說明用名詞（轉手／成交）。 */
  noun: string;
  value: CompareSellWindow;
  onChange: (v: CompareSellWindow) => void;
}) {
  const customRange = parseCustomSellRange(value);
  const summary = customSellRangeLabel(value);
  const [open, setOpen] = useState(false);
  const now = new Date();
  const defaultDraft: CustomMonthRange = {
    fromYear: now.getFullYear() - 2,
    fromMonth: 1,
    toYear: now.getFullYear(),
    toMonth: now.getMonth() + 1,
  };
  const customPanel = (
    <CustomMonthRangePanel
      label={label}
      noun={noun}
      initial={customRange ?? defaultDraft}
      onCancel={() => setOpen(false)}
      onApply={(range) => {
        onChange(makeCustomSellWindow(range));
        setOpen(false);
      }}
    />
  );
  return (
    <div className="space-y-2">
      <TimeSegmentedRow<string>
        label={label}
        ariaLabel={`依${label}篩選${noun === "轉手" ? "轉手組" : "成交"}`}
        options={[
          { value: "all", label: "全部", aria: `${label}：全部` },
          { value: "1y", label: "近1年", aria: `${label}：近 1 年內${noun}` },
          { value: "2y", label: "近2年", aria: `${label}：近 2 年內${noun}` },
          { value: "3y", label: "近3年", aria: `${label}：近 3 年內${noun}` },
          {
            value: "custom",
            label: "自訂",
            aria: summary
              ? `${label}：自訂區間 ${summary}，點按修改起訖年月`
              : `${label}：自訂區間，點按選擇起訖年月`,
          },
        ]}
        value={customRange ? "custom" : value}
        onChange={(v) => {
          if (v === "custom") {
            setOpen((cur) => !cur);
          } else {
            setOpen(false);
            onChange(v as CompareSellWindow);
          }
        }}
        activeStyle={{ background: "var(--accent)", color: "#fff" }}
      />
      {summary && !open && (
        <div className="pl-16">
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${label}自訂區間：${summary}，點按修改起訖年月`}
            onClick={() => setOpen(true)}
            className="pressable tnum inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold"
            style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
          >
            自訂區間：{summary}
            <span aria-hidden className="font-semibold opacity-80">
              修改 ›
            </span>
          </button>
        </div>
      )}
      {open && customPanel}
    </div>
  );
}

/** 完全無資料時取代時間篩選選項的說明（獲利率／房價比較共用，
 *  社區頁轉手卡同口徑）：未套時間條件前就是 0（勾選社區皆無
 *  轉手／成交）才不顯示時間、買入等選項，只顯示說明，勾選有
 *  資料的社區後選項再出現；篩選後才變 0（有資料但無符合）
 *  不走這裡，選項保留讓使用者改回來。 */
function NoDataFilterNote({ text }: { text: string }) {
  return (
    <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
      <h4 className="text-sm font-bold">時間區間</h4>
      <p className="prose-left text-sm leading-relaxed text-[var(--dim)]">
        {text}
      </p>
    </div>
  );
}

/** 時間條件完整切換（社區頁轉手獲利卡與獲利率比較頁共用同款）：
 *  轉手時間（全部／近1／2／3年／自訂起訖年月）＋買入時間單一下拉選單
 *  （全部年份＋依實際買入年份動態顯示的年後選項，預設 2024
 *  年後買入，選項附組數），兩條件同時生效。展開面板奶白玻璃高不透明度、
 *  後面文字不透出，選項列高 44px 手機好點，開啟時捲到目前選項。
 *  進社區頁時帶入外層條件為起始值，社區內改選只影響該社區頁、
 *  不回寫外層。 */
function TimeWindowControls({
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  buyWindowOptions,
  buyCountScope,
  buyOptionsLoading = false,
}: {
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  buyWindowOptions: BuyWindowOption[];
  /** 買入選項組數範圍文字（全 App／本社區）。 */
  buyCountScope: string;
  /** 組數載入中（外層比較資料未到）：選項組數顯示 … 不顯示假 0。 */
  buyOptionsLoading?: boolean;
}) {
  const [buyOpen, setBuyOpen] = useState(false);
  const buyButtonRef = useRef<HTMLButtonElement | null>(null);
  const buyListRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = buyWindowOptions.find((o) => o.value === buyWindow);
  /* 面板開啟時把目前選項捲進可視範圍（年份多時目前選項可能
     在清單後段，不捲會看不到目前選了哪個）。 */
  useEffect(() => {
    if (!buyOpen) return;
    const list = buyListRef.current;
    const active = list?.querySelector<HTMLElement>('[data-buy-active="1"]');
    if (list && active) {
      list.scrollTop =
        active.offsetTop - list.clientHeight / 2 + active.clientHeight / 2;
    }
  }, [buyOpen]);
  const buyPanelInner = (
    <>
              {/* 說明靠左拆短行、一行一重點（v1.9.88）：不用格式
                  佔位符，以 2024 年為實際範例寫白話；數字與單位
                  整段不拆行，標點前不留大空白。 */}
              <p className="prose-left shrink-0 px-1 text-xs leading-relaxed text-[var(--dim)]">
                <span className="block">
                  「<span className="whitespace-nowrap">2024年後買入</span>」指買入日（第一筆成交日）
                </span>
                <span className="block">
                  在該年 <span className="whitespace-nowrap">1 月 1 日（含）</span>以後，其他年份同理。
                </span>
                <span className="block">
                  組數為{buyCountScope}合計，相同組數的年份已合併。
                </span>
                <span className="block">
                  預設 <span className="whitespace-nowrap">2024年後買入</span>。
                </span>
              </p>
              <div
                ref={buyListRef}
                data-floating-scroll="" className="relative mt-2 max-h-[308px] min-h-0 overflow-y-auto overscroll-contain"
              >
                {buyWindowOptions.map((o) => {
                  const isActive = o.value === buyWindow;
                  const label =
                    o.year == null ? "全部年份" : `${o.year}年後買入`;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      data-buy-active={isActive ? "1" : undefined}
                      aria-pressed={isActive}
                      aria-label={`買入時間：${label}${o.year == null ? "，不限買入年份" : `，買入日在${o.year}年1月1日含以後`}（${buyCountScope}共 ${buyOptionsLoading ? "載入中" : `${o.count} 組`}轉手）`}
                      onClick={() => {
                        onBuyWindowChange(o.value);
                        setBuyOpen(false);
                      }}
                      className="pressable flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left"
                      style={
                        isActive
                          ? {
                              background: "var(--orange-bg)",
                              color: "var(--orange)",
                              boxShadow: "inset 0 0 0 1.5px var(--orange)",
                            }
                          : { color: "var(--text)" }
                      }
                    >
                      <span className="tnum min-w-0 flex-1 truncate text-sm font-bold">
                        {label}
                        {isActive ? " ✓" : ""}
                      </span>
                      <span
                        className="tnum shrink-0 text-xs font-semibold"
                        style={{
                          color: isActive ? "var(--orange)" : "var(--dim)",
                        }}
                      >
                        {buyOptionsLoading ? "…" : `${o.count} 組`}
                      </span>
                    </button>
                  );
                })}
              </div>
    </>
  );
  return (
    <div className="space-y-2">
      <SellWindowRow
        label="轉手時間"
        noun="轉手"
        value={sellWindow}
        onChange={onSellWindowChange}
      />
      {/* 買入時間單一下拉：按鈕顯示目前條件，點開選全部年份或
          依實際買入年份動態顯示的年後選項；年後買入時橘底標示
          篩選生效中，全部年份維持中性底。 */}
      <div className="relative flex items-center gap-2">
        <span className="flex h-11 w-14 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--dim)]">
          買入時間
        </span>
        <button
          ref={buyButtonRef}
          type="button"
          aria-expanded={buyOpen}
          aria-label={`買入時間：目前${compareBuyWindowLabel(buyWindow)}（${compareBuyWindowDetail(buyWindow)}），點按選擇買入時間`}
          onClick={() => setBuyOpen((o) => !o)}
          className="pressable flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full pl-3.5 pr-3 text-left text-sm font-semibold"
          style={
            buyWindow !== "all"
              ? {
                  background: "var(--orange-bg)",
                  color: "var(--orange)",
                  boxShadow: "inset 0 0 0 1.5px var(--orange)",
                }
              : { background: "var(--surface2)", color: "var(--text)" }
          }
        >
          <span className="tnum min-w-0 flex-1 truncate">
            {compareBuyWindowLabel(buyWindow)}
            {selectedOption && !buyOptionsLoading
              ? `（${selectedOption.count} 組）`
              : ""}
          </span>
          <span aria-hidden className="shrink-0 text-xs text-[var(--dim)]">
            {buyOpen ? "▴" : "▾"}
          </span>
        </button>
        <FixedGlassPanel
          anchorRef={buyButtonRef}
          open={buyOpen}
          onClose={() => setBuyOpen(false)}
          ariaLabel="買入時間選項（單選：全部年份，或依實際買入年份顯示的年後買入）"
        >
          {buyPanelInner}
        </FixedGlassPanel>
      </div>
    </div>
  );
}

/** 王卡買賣明細固定三行（v1.9.96，使用者截圖：比較頁王榜
 *  買進／日期／賣出／持有有時同行有時拆行、縮排不一）：
 *  買進 X 萬（日期）／→ 賣出 Y 萬（日期）／持有 N 年，
 *  每行整段 nowrap、左緣切齊、數字 tabular（外層 tnum），
 *  不再 flex-wrap 依剩餘寬度亂拆。字級依三行中最長一行流體
 *  縮放（reservePx＝容器內固定佔位：比較頁王冠＋間距＋右側
 *  金額欄，社區頁卡片左右 padding），小寬度縮字也不溢進
 *  右欄、不截斷日期；三行同字級、行高一致，跨列左緣對齊。
 *  持有年數缺值照列第三行「持有年數待查證」，維持三行。 */
function KingTradeLines({
  pair,
  reservePx,
}: {
  pair: ResalePair;
  reservePx: number;
}) {
  const lines = [
    `買進 ${fmtInt(pair.buy.totalPriceWan)} 萬（${rocToAd(pair.buy.tradeDate)}）`,
    `→ 賣出 ${fmtInt(pair.sell.totalPriceWan)} 萬（${rocToAd(pair.sell.tradeDate)}）`,
    pair.sell.unitPriceWan != null
      ? `賣出單價 ${fmt(pair.sell.unitPriceWan)} ${unitPriceLabel(pair.sell)}`
      : "賣出單價未公開",
    pair.holdingYears != null
      ? `持有 ${pair.holdingYears.toFixed(1)} 年`
      : "持有年數待查證",
  ];
  const longest = lines.reduce((a, b) =>
    textWidthUnits(b) > textWidthUnits(a) ? b : a,
  );
  return (
    <span
      className="tnum block leading-snug text-[var(--dim)]"
      style={{ fontSize: fluidTitleFontSize(longest, reservePx, 13, 10) }}
    >
      {lines.map((line) => (
        // 流體縮字先保同一行；極窄寬度字級已縮到下限仍放不下時
        // 整段換行保底，文字不被左欄 overflow 裁掉（v1.12.10）
        <span key={line} className="block [overflow-wrap:anywhere]">
          {line}
        </span>
      ))}
    </span>
  );
}

/** 獲利王／賠售王卡片（社區頁）：買賣明細與比較頁王榜同款
 *  固定三行（KingTradeLines）；底下金額／獲利率／年化三欄
 *  固定欄寬、數字右對齊成欄、間距拉開不貼住，目前排名基準
 *  那欄放大為主數字並標「依…排名」膠囊。
 *  獲利王金色王冠；賠售王螢光綠傾斜王冠＋↓ 小徽章、淡綠底。 */
function ResaleKingCard({
  pair,
  kind,
  structure,
  basis,
  annualFallback,
  onOpenCell,
}: {
  pair: ResalePair;
  kind: "profit" | "loss";
  structure: BuildingStructure;
  /** 目前排名基準：對應欄位放大為主數字。 */
  basis: CompareKingBasis;
  /** 年化排名但全組持有不足 1 年照列時標示年化僅供參考。 */
  annualFallback: boolean;
  /** 點卡定位到銷售表該格並彈出賣出該筆 Dialog（社區頁內）。 */
  onOpenCell?: (target: OpenCellTarget) => void;
}) {
  const accent = kind === "profit" ? "var(--badge-bg)" : "var(--down)";
  /* 標題一列不換行（v1.9.88，使用者截圖：（2房）被徽章擠成兩行）：
     王稱號＋戶別＋（房型）整串 nowrap，字級依標題長度流體縮放
     （容器 cqw）；長戶別（如工業一路8之17號-11F）不預留徽章寬、
     標題維持可讀字級，「依…排名」徽章由 flex-wrap 落到標題列
     下方右側，不擠壓標題、不截斷、不拆房型。 */
  const kingTitle = `${kind === "profit" ? "獲利王" : "賠售王"} ${unitText(structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}（${pair.layout}）`;
  const badgeText = `依${kingBasisLabel(basis)}排名`;
  const titleUnits = textWidthUnits(kingTitle);
  const badgeReserve =
    titleUnits > 14 ? 84 : 84 + 16 + badgeText.length * 11;
  return (
    <button
      type="button"
      aria-label={`查看銷售表${unitText(structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}（${kind === "profit" ? "獲利王" : "賠售王"}賣出該筆）`}
      onClick={() =>
        onOpenCell?.({
          building: pair.sell.building,
          unit: pair.sell.unit,
          floor: pair.sell.floor,
          txId: pair.sell.id,
        })
      }
      className="tnum mt-3 block w-full rounded-xl px-3 py-3 text-left"
      style={{
        background: `color-mix(in srgb, ${accent} ${kind === "profit" ? 14 : 10}%, var(--surface))`,
        containerType: "inline-size",
      }}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span
          aria-hidden
          className="export-badge relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
          style={{
            background: accent,
            color: kind === "profit" ? "#ffffff" : "var(--down-on)",
          }}
        >
          <span className={kind === "loss" ? "block rotate-[20deg]" : "block"}>
            <CrownIcon size={20} />
          </span>
          {kind === "loss" && (
            <span
              className="export-badge export-badge-ring absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold leading-none ring-2 ring-[var(--surface)]"
              style={{ background: "var(--down)", color: "var(--down-on)" }}
            >
              ↓
            </span>
          )}
        </span>
        <p
          className="min-w-0 max-w-full leading-snug [overflow-wrap:anywhere]"
          style={{
            fontSize: fluidTitleFontSize(kingTitle, badgeReserve, 15, 11),
          }}
        >
          <strong className="font-extrabold">
            {kind === "profit" ? "獲利王" : "賠售王"}
          </strong>{" "}
          <UnitLabel
            building={pair.sell.building}
            unit={pair.sell.unit}
            floor={pair.sell.floor}
            withBuilding
            structure={structure}
          />
          <span className="whitespace-nowrap text-[var(--dim)]">
            （{pair.layout}）
          </span>
        </p>
        <span
          className="ml-auto shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-tight"
          style={{ background: "var(--yellow-bg)", color: "var(--yellow-tag)" }}
        >
          {badgeText}
        </span>
      </div>
      {/* 買賣明細固定三行（與比較頁王榜同款 KingTradeLines）：
          reserve＝卡片左右 padding 共 24px。年化排名全組不足
          1 年照列時，黃底標示接在三行下方。 */}
      <div className="mt-3 overflow-hidden">
        <KingTradeLines pair={pair} reservePx={24} />
        {annualFallback && (
          <span
            className="mt-1 inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none"
            style={{
              background: "var(--yellow-bg)",
              color: "var(--yellow-tag)",
            }}
          >
            ⚠ 持有不足 1 年・年化僅供參考
          </span>
        )}
      </div>
      {/* 金額／獲利率／年化三欄：固定等寬欄、欄距 12px 拉開，
          標籤與數字都右對齊成欄，數字與單位整段不拆行；
          目前排名基準欄放大為主數字（字級以 vw 流體縮放，
          320px 小寬度也不溢出），其餘欄較小但同色可讀。
          值列固定高，切換基準不跳位。 */}
      <div
        className="mt-2 grid grid-cols-3 gap-x-3 border-t pt-2.5"
        style={{
          borderColor: `color-mix(in srgb, ${accent} 35%, transparent)`,
        }}
      >
        {(
          [
            {
              key: "amount" as const,
              label: kind === "profit" ? "獲利金額" : "賠售金額",
              value:
                kind === "profit"
                  ? `賺 ${fmtInt(pair.profitWan)}萬`
                  : `賠 ${fmtInt(Math.abs(pair.profitWan))}萬`,
              color: profitColor(pair.profitWan),
            },
            {
              key: "pct" as const,
              label: kind === "profit" ? "獲利率" : "賠售率",
              value: signedPct(pair.pct),
              color: profitColor(pair.pct),
            },
            {
              key: "annual" as const,
              label: "年化",
              value:
                pair.annualPct != null ? signedPct(pair.annualPct) : "—",
              color:
                pair.annualPct != null
                  ? profitColor(pair.annualPct)
                  : "var(--dim)",
            },
          ] as const
        ).map((m) => {
          const isMain = basis === m.key;
          return (
            <div key={m.key} className="min-w-0 px-2.5 text-right">
              <p
                className={`whitespace-nowrap text-[11px] leading-tight ${
                  isMain
                    ? "font-extrabold text-[var(--text)]"
                    : "font-semibold text-[var(--dim)]"
                }`}
              >
                {m.label}
              </p>
              <p
                className="flex h-7 items-end justify-end whitespace-nowrap leading-none"
                style={{
                  color: m.color,
                  fontSize: metricFontSize(m.value, isMain ? 19 : 15, 72, 12),
                  fontWeight: isMain ? 800 : 700,
                }}
              >
                {m.value}
              </p>
            </div>
          );
        })}
      </div>
      {pair.annualPct == null && (
        <p className="prose-left mt-1.5 text-xs leading-snug text-[var(--dim)]">
          年化 —（持有不足 0.5 年不計）
        </p>
      )}
      <p className="mt-1.5 text-right text-xs font-semibold text-[var(--accent)]">
        看銷售表該格 ›
      </p>
    </button>
  );
}

/** 銷售表上方轉手獲利區塊：大數字平均與中位數獲利率並列＋轉手組數/賺賠組數，
 *  各房型平均價差與平均／中位獲利率對齊列，獲利王王冠＋買進/賣出/賺多少。
 *  無轉手時顯示尚無，不硬算。 */
function ResaleProfitCard({
  projectName,
  toast,
  stats,
  basePairCount,
  structure,
  kingBasis,
  onKingBasisChange,
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  buyWindowOptions,
  onOpenCell,
}: {
  projectName: string;
  toast: ToastFn;
  /** 時間條件篩選後的統計（組數、賺賠平、中位、房型、王卡同口徑）。 */
  stats: ResaleProfitStats;
  /** 未套時間條件的轉手組數：區分「尚無轉手」與「此條件下無符合」。 */
  basePairCount: number;
  structure: BuildingStructure;
  /** 獲利王／賠售王排名基準（與獲利率比較頁共用同一伺服器偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 社區頁目前時間條件（起始帶入外層，社區內改選不回寫外層）。 */
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  buyWindowOptions: BuyWindowOption[];
  onOpenCell?: (target: OpenCellTarget) => void;
}) {
  const { pairs, avgPct, medianPct, avgProfitWan, medianProfitWan, middleSpecialUnits } = stats;
  const conditionText = timeWindowConditionText(buyWindow, sellWindow);
  /* 王依目前排名基準從時間條件篩選後的 pairs 選（與比較頁同一支
     pickResaleKing）；無賺／無賠時對應的王不顯示，不顯示空白王卡。 */
  const pickedKing = pickResaleKing(pairs, "profit", kingBasis);
  const pickedLossKing = pickResaleKing(pairs, "loss", kingBasis);
  /* 中位為主、平均收起：點「平均」才並列平均欄與房型平均列。 */
  const [showAvg, setShowAvg] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  return (
    <section
      ref={sectionRef}
      aria-label="轉手獲利統計"
      className="rounded-2xl bg-[var(--surface)] px-4 py-4"
    >
      <SectionScreenshotTitle
        title={`${projectName}・轉手獲利（${conditionText}・排名基準：${kingBasis === "pct" ? "獲利率" : kingBasis === "annual" ? "年化獲利率" : "金額"}）`}
      />
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">轉手獲利</h3>
        <span className="flex shrink-0 items-center gap-1">
          <span className="whitespace-nowrap text-xs text-[var(--dim)] max-[480px]:hidden">
            同戶交易 2 次以上才計
          </span>
          <SectionScreenshotButton
            baseName={`${projectName}-轉手獲利`}
            toast={toast}
            sectionRef={sectionRef}
            label={`截圖${projectName}轉手獲利區塊`}
          />
          <InfoPopover label="轉手獲利">
            <InfoBlock
              title="計算方式"
              items={[
                "獲利率＝（賣出總價－買進總價）÷買進總價",
                "中位數為主數字，平均為輔助對照",
                "平均易被極端值拉動，中位較能代表典型一組",
                "中位數為排序後中間值，偶數組取中間兩組平均",
                "價差為每組賣出減買進總價（萬元）",
                "房型列大字為中位價差與中位獲利率",
              ]}
            />
            <InfoBlock
              title="計入範圍"
              items={[
                "同戶交易 2 次以上，相鄰兩次算一組轉手",
                "同戶總價直接比，坪數口徑不同不擋",
              ]}
            />
            {basePairCount > 0 && (
            <InfoBlock
              title="時間條件"
              items={[
                "買入時間看該組第一筆（買進）成交日",
                "轉手時間看該組最後一筆（賣出）成交日",
                "兩條件同時生效，只列同時符合的轉手組",
                "買入時間為單一下拉選單，預設 2024 年後買入",
                "年份依本社區實際買入年份顯示，組數相同合併",
                "「2024年後買入」指買入日在 2024 年 1 月 1 日含以後，其他年份同理",
                "近 1／2／3 年以今天往前推算，含界日",
                "自訂區間：選轉手起訖年月，含起訖月整月",
                "套用組數、賺賠平、中位、房型與獲利王／賠售王",
                "銷售表王冠、明細徽章與王 checkbox 跟著過濾後的王走",
                "進社區頁時帶入外層獲利率比較頁目前條件為起始值",
                "社區內改選只影響本頁，不回寫外層條件",
                "離開再進社區頁，重新帶入外層目前條件",
                "篩選後僅 1–2 組標筆數不足，0 組顯示無符合轉手",
              ]}
            />
            )}
            <InfoBlock
              title="排除與未扣"
              items={[
                "排除特殊交易（含透天、店面/一樓、事務所）",
                "特殊交易夾在歷次中間時，與它相鄰的前後兩段都不計，卡片下方註記戶別",
                "排除解約",
                "未扣稅費、裝潢",
              ]}
            />
            {(pickedKing || pickedLossKing) && (
              <InfoBlock
                title="獲利王／賠售王"
                items={[
                  "看歷次每一組轉手，不限最新一筆",
                  "排名基準可切金額／獲利率／年化，與獲利率比較頁共用同一選擇",
                  "預設金額：獲利王賺最多、賠售王賠最多",
                  "每張卡顯示買入日→賣出日、持有年數、金額、獲利率與年化",
                  "年化＝(賣出總價÷買進總價)^(1/持有年數)−1",
                  "年化排名排除持有不足 1 年者，全不足時照列標示",
                  "持有不足 0.5 年年化不計，顯示年化 —",
                  "銷售表王冠與明細徽章跟著目前排名的王走",
                ]}
              />
            )}
          </InfoPopover>
        </span>
      </div>
      {/* 目前時間條件短註一行＋完整切換：完全無轉手（0 組）時不顯示
          時間／買入等篩選選項，只顯示下方無轉手說明（v1.12.4）；
          有轉手但時間條件篩到 0 組時照顯示，改得回來；改選不回寫外層。 */}
      {basePairCount > 0 && (
        <>
          <p className="tnum mt-2 text-xs leading-snug text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">{conditionText}</strong>
          </p>
          <div className="mt-2.5">
            <TimeWindowControls
              sellWindow={sellWindow}
              buyWindow={buyWindow}
              onSellWindowChange={onSellWindowChange}
              onBuyWindowChange={onBuyWindowChange}
              buyWindowOptions={buyWindowOptions}
              buyCountScope="本社區"
            />
          </div>
        </>
      )}
      {pairs.length === 0 || avgPct == null ? (
        <p className="prose-left mt-3 text-sm leading-relaxed text-[var(--dim)]">
          {basePairCount === 0 ? (
            "尚無轉手紀錄。"
          ) : (
            <>
              此時間條件下無符合轉手（{conditionText}）。
              <br />
              本社區全部轉手共 {basePairCount} 組，改選全部年份／全部可看全部。
            </>
          )}
        </p>
      ) : (
        <>
          {/* 固定欄寬對齊：平均／中位兩欄，獲利率與價差兩列，
              數字 tabular 右對齊跨列成欄 */}
          <div
            className="tnum mt-3 grid items-baseline gap-x-2"
            style={{
              gridTemplateColumns: showAvg
                ? "minmax(0,1fr) 7.8rem 7.8rem"
                : "minmax(0,1fr) 7.8rem",
            }}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--dim)]">
              <span className="whitespace-nowrap">
                轉手 <strong className="font-bold text-[var(--text)]">{pairs.length}</strong> 組
              </span>
              {pairs.length >= 1 && pairs.length <= 2 && (
                <span
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none"
                  style={{ background: "var(--yellow-bg)", color: "var(--yellow-tag)" }}
                  aria-label={`筆數不足，僅 ${pairs.length} 組轉手，數字僅供參考`}
                >
                  ⚠ 筆數不足
                </span>
              )}
              <button
                type="button"
                aria-pressed={showAvg}
                aria-label={`${showAvg ? "收起" : "顯示"}平均獲利率、平均價差與各房型平均`}
                onClick={() => setShowAvg((v) => !v)}
                className="pressable inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
              >
                {showAvg ? "收起平均 ▴" : "平均 ▾"}
              </button>
            </span>
            <span className="px-3 text-right text-xs font-semibold text-[var(--dim)]">中位數</span>
            {showAvg && (
              <span className="px-3 text-right text-xs font-semibold text-[var(--dim)]">平均</span>
            )}
            <span className="pt-1.5 text-sm font-bold">獲利率</span>
            <span
              className="whitespace-nowrap px-3 pt-1.5 text-right font-extrabold leading-none"
              style={{
                color: medianPct != null ? profitColor(medianPct) : undefined,
                fontSize: metricFontSize(
                  medianPct != null ? signedPct(medianPct) : "—",
                  26,
                  100,
                  16,
                ),
              }}
            >
              {medianPct != null ? signedPct(medianPct) : "—"}
            </span>
            {showAvg && (
              <span
                className="whitespace-nowrap px-3 pt-1.5 text-right font-bold leading-none"
                style={{
                  color: profitColor(avgPct),
                  fontSize: metricFontSize(signedPct(avgPct), 18, 100, 13),
                }}
              >
                {signedPct(avgPct)}
              </span>
            )}
            <span className="pt-2 text-sm font-bold">價差</span>
            <span
              className="whitespace-nowrap px-3 pt-2 text-right font-extrabold leading-none"
              style={{
                color: medianProfitWan != null ? profitColor(medianProfitWan) : undefined,
                fontSize: metricFontSize(
                  medianProfitWan != null ? signedWan(medianProfitWan) : "—",
                  18,
                  100,
                  13,
                ),
              }}
            >
              {medianProfitWan != null ? signedWan(medianProfitWan) : "—"}
            </span>
            {showAvg && (
              <span
                className="whitespace-nowrap px-3 pt-2 text-right font-bold leading-none"
                style={{
                  color: avgProfitWan != null ? profitColor(avgProfitWan) : undefined,
                  fontSize: metricFontSize(
                    avgProfitWan != null ? signedWan(avgProfitWan) : "—",
                    14,
                    100,
                    11,
                  ),
                }}
              >
                {avgProfitWan != null ? signedWan(avgProfitWan) : "—"}
              </span>
            )}
          </div>
          <p className="tnum mt-2 text-sm">
            <span className="font-bold" style={{ color: "var(--up)" }}>
              賺 {stats.winPairs} 組
            </span>
            ・
            <span className="font-bold" style={{ color: "var(--down-text)" }}>
              賠 {stats.losePairs} 組
            </span>
            {stats.flatPairs > 0 && (
              <span className="text-[var(--dim)]">・持平 {stats.flatPairs} 組</span>
            )}
          </p>
          <div className="mt-4 border-t border-[var(--border)] pt-2">
            <div className="grid grid-cols-[minmax(0,1fr)_2rem_5.6rem_5.9rem] items-end gap-x-1.5 text-[11px] leading-tight text-[var(--dim)]">
              <span>房型</span>
              <span className="text-right">組數</span>
              <span className="px-2.5 text-right">
                中位價差
              </span>
              <span className="px-2.5 text-right">
                中位獲利率
              </span>
            </div>
            {stats.byLayout.map((row) => (
              <div
                key={row.label}
                className="tnum grid grid-cols-[minmax(0,1fr)_2rem_5.6rem_5.9rem] items-center gap-x-1.5 py-1.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-bold">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{
                      background: LAYOUT_COLORS[row.label] ?? "var(--gray-tag)",
                    }}
                  />
                  <span
                    className="min-w-0 break-words leading-tight"
                    style={{
                      color: LAYOUT_TEXT_COLORS[row.label] ?? "var(--text)",
                    }}
                  >
                    {displayLayoutLabel(row.label)}
                  </span>
                </span>
                <span className="text-right text-[var(--dim)]">{row.count}</span>
                <span className="px-2.5 text-right">
                  <span
                    className="block whitespace-nowrap font-extrabold"
                    style={{
                      color: profitColor(row.medianProfitWan),
                      fontSize: metricFontSize(signedWan(row.medianProfitWan), 14, 69, 11),
                    }}
                  >
                    {signedWan(row.medianProfitWan)}
                  </span>
                  {showAvg && (
                    <span
                      className="block whitespace-nowrap font-semibold text-[var(--dim)]"
                      style={{ fontSize: metricFontSize(`平均 ${signedWan(row.avgProfitWan)}`, 12, 69, 10) }}
                    >
                      平均 {signedWan(row.avgProfitWan)}
                    </span>
                  )}
                </span>
                <span className="px-2.5 text-right">
                  <span
                    className="block whitespace-nowrap font-extrabold"
                    style={{
                      color: profitColor(row.medianPct),
                      fontSize: metricFontSize(signedPct(row.medianPct), 14, 74, 11),
                    }}
                  >
                    {signedPct(row.medianPct)}
                  </span>
                  {showAvg && (
                    <span
                      className="block whitespace-nowrap font-semibold text-[var(--dim)]"
                      style={{ fontSize: metricFontSize(`平均 ${signedPct(row.avgPct)}`, 12, 74, 10) }}
                    >
                      平均 {signedPct(row.avgPct)}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          {(pickedKing || pickedLossKing) && (
            <div className="mt-4">
              <KingBasisSegmented
                value={kingBasis}
                onChange={onKingBasisChange}
              />
              <p className="prose-left mt-2 text-xs leading-snug text-[var(--dim)]">
                年化排名排除持有不足1年，全不足時照列標示
              </p>
            </div>
          )}
          {pickedKing && (
            <ResaleKingCard
              pair={pickedKing.pair}
              kind="profit"
              structure={structure}
              basis={kingBasis}
              annualFallback={pickedKing.annualFallback}
              onOpenCell={onOpenCell}
            />
          )}
          {pickedLossKing && (
            <ResaleKingCard
              pair={pickedLossKing.pair}
              kind="loss"
              structure={structure}
              basis={kingBasis}
              annualFallback={pickedLossKing.annualFallback}
              onOpenCell={onOpenCell}
            />
          )}
        </>
      )}
      {/* 特殊交易夾在中間註記（使用者要求）：有這種戶才顯示，列戶別
          （最多 4 戶、其餘寫等幾戶）讓漏算的段找得到；無轉手組數時
          也照顯示，解釋為什麼尚無轉手。琥珀斜紋與特殊交易同款。 */}
      {middleSpecialUnits.length > 0 && (
        <div
          className="mt-3 rounded-xl px-3 py-2.5 text-[13px] leading-relaxed"
          style={{ background: SPECIAL_STRIPES, color: "var(--special-text)" }}
        >
          <p>
            <strong className="font-extrabold">
              註記：特殊交易夾在中間 {middleSpecialUnits.length} 戶
            </strong>
            （
            {middleSpecialUnits.slice(0, 4).map((u, i) => (
              <Fragment key={u.key}>
                {i > 0 && "、"}
                <strong className="font-bold">
                  {unitText(structure, u.tx.building, u.tx.unit, u.tx.floor, true)}
                </strong>
                {u.count > 1 && `（特殊 ${u.count} 筆）`}
              </Fragment>
            ))}
            {middleSpecialUnits.length > 4 &&
              ` 等 ${middleSpecialUnits.length} 戶`}
            ），與特殊交易相鄰的前後兩段不計轉手獲利；點該戶明細看歷次交易。
          </p>
        </div>
      )}
      {/* 底部只留一行短註，口徑詳細收進右上方 ⓘ（小標題＋條列），不堆長段落 */}
      <p className="mt-3 whitespace-nowrap text-xs text-[var(--dim)]">
        已排除特殊交易與解約，口徑見右上 ⓘ
      </p>
    </section>
  );
}

/** 成交明細車位獨立一行文字：每列同位置標示，無車位／未公開也照樣一行。 */
function parkingLineText(t: Tx): string {
  if (isNoParking(t)) return "車位：無";
  const type = t.parkingType?.trim();
  const parts = [
    type && type !== "無" && type !== "無車位" ? type : "",
    t.parkingPriceWan != null && t.parkingPriceWan > 0
      ? `${fmtInt(t.parkingPriceWan)} 萬`
      : hasParking(t)
        ? "價格未公開"
        : "",
  ].filter(Boolean);
  return parts.length > 0 ? `車位：${parts.join("・")}` : "車位：未公開";
}

/* ---------- 坪數拆分呈現（總坪數／房屋坪／車位坪） ----------
 * 總坪數最重要：藍底深藍粗體膠囊；房屋坪草地淺綠、車位坪橘黃，各帶色點區分，
 * 不是純文字。數字絕不截斷省略：膠囊不縮、空間不夠整組換行。
 * 資料誠實：OOO／XX 有提車位/車位價/車位坪時以他們為主
 * 並標來源；明細外層不顯示車位來源徽章與並列值，來源只在
 * dialog 顯示。只有總坪沒車位坪就不推算房屋坪；各來源都
 * 沒有車位值維持未公開，待查證補抓。
 * 無車位顯示「無車位」；車位資訊全缺顯示「車位未公開」。 */
function pingAriaText(t: Tx): string {
  // 明細外層不顯示車位來源：aria 同步不唸來源與並列值，
  // dialog 內保留。
  const { noParking, hasSplit, showHouse } = pingSplit(t);
  const parts = [
    t.areaPing != null ? `總坪數 ${fmt(t.areaPing)} 坪` : "總坪數未顯示",
    showHouse ? `房屋坪 ${fmt(t.housePing)} 坪` : "",
    noParking
      ? "無車位"
      : hasSplit
        ? `車位坪 ${fmt(t.parkingPing)} 坪${parkingTypeLabel(t) ? ` ${parkingTypeLabel(t)}` : ""}${
            t.parkingPriceWan != null && t.parkingPriceWan > 0
              ? ` ${fmtInt(t.parkingPriceWan)} 萬`
              : " 價格未公開"
          }`
        : hasParking(t)
          ? `${parkingLineText(t)}，車位坪數未公開`
          : "車位未公開",
  ].filter(Boolean);
  return parts.join("，");
}

function PingChips({ t, size = "sm" }: { t: Tx; size?: "sm" | "md" }) {
  // 成交明細外層不顯示車位來源徽章與並列值，點開 dialog
  // 才看車位來源。
  const { noParking, hasSplit, showHouse } = pingSplit(t);
  /* 坪數數字不用標籤底色：只用文字顏色區分
     （總坪數藍、房屋坪深綠、車位橘），無底色膠囊，「估」徽章維持
     底色。dialog 兩欄版式（DetailFields）同樣只上文字色。
     md 為放大版字體 15px；sm（成交明細列）12px。 */
  const text = size === "md" ? "text-[15px] leading-5" : "text-xs leading-4";
  // 片段寬度不超過容器、內部可換行（型態/價格/拆分估算換下一行），
  // 每個數字片段本身不拆不截斷，320px 下也不溢出壓到右側價格。
  const chip = `tnum inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-0.5 ${text}`;
  const seg = "whitespace-nowrap";
  const dot = (color: string) => (
    <span
      aria-hidden
      className={`export-badge ${size === "md" ? "h-2 w-2" : "h-1.5 w-1.5"} shrink-0 rounded-full`}
      style={{ background: color }}
    />
  );
  return (
    <span className={`flex flex-wrap items-center ${size === "md" ? "gap-x-4 gap-y-1" : "gap-x-3 gap-y-1"}`}>
      {t.areaPing != null ? (
        <span
          className={`${chip} font-extrabold`}
          style={{ color: "var(--total-ping-text)" }}
        >
          <span className={seg}>總坪數 {fmt(t.areaPing)}坪</span>
        </span>
      ) : (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>總坪數未顯示</span>
        </span>
      )}
      {showHouse && (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--grass-text)" }}
        >
          {dot("var(--grass-text)")}
          <span className={seg}>
            房屋坪 {fmt(t.housePing)}坪
          </span>
        </span>
      )}
      {noParking ? (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>無車位</span>
        </span>
      ) : hasSplit ? (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--orange)" }}
        >
          {dot("var(--orange)")}
          <span className={seg}>
            車位坪 {fmt(t.parkingPing)}坪
          </span>
          {parkingTypeLabel(t) ? <span className={seg}>・{parkingTypeLabel(t)}</span> : null}
          <span className={seg}>
            {t.parkingPriceWan != null && t.parkingPriceWan > 0 ? (
              <>
                ・{fmtInt(t.parkingPriceWan)}萬
              </>
            ) : (
              <>
                ・價格未公開
              </>
            )}
          </span>
        </span>
      ) : hasParking(t) ? (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--orange)" }}
        >
          {dot("var(--orange)")}
          <span className={seg}>車位{parkingTypeLabel(t) ? ` ${parkingTypeLabel(t)}` : ""}</span>
          <span className={seg}>
            {t.parkingPriceWan != null && t.parkingPriceWan > 0 ? (
              <>
                ・{fmtInt(t.parkingPriceWan)}萬
              </>
            ) : (
              "・價格未公開"
            )}
          </span>
          <span className={seg}>・坪數未公開</span>
        </span>
      ) : (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>車位未公開</span>
        </span>
      )}
    </span>
  );
}

function fmtRequestedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/* ---------- 類型標籤（預售屋藍色；未知/待查證不顯示、不猜） ---------- */
function txDetailExpandVisibility(
  top: number,
  height: number,
  stickyTop: number,
): boolean {
  const rootRect = pageScroller()?.getBoundingClientRect();
  const rootTop = (rootRect?.top ?? 0) + stickyTop;
  const rootBottom = rootRect?.bottom ?? window.innerHeight;
  const visibleH =
    Math.min(top + height, rootBottom) - Math.max(top, rootTop);
  return height > 0 && visibleH / height >= 0.5;
}

/* 明細控制組展開鈕共用 template（v1.12.51 使用者截圖要求）：
   控制組縮上去後，置頂標題列右上與成交明細標題列右側各放一顆
   一模一樣的按鈕，避免只縮到上面沒注意到。兩處共用同一元件、
   同尺寸同圖示同藍點，點任一顆都走同一支展開邏輯；aria-label
   由呼叫端帶位置區分，視覺完全一致。兩顆互斥顯示（v1.12.53
   使用者截圖：下面那顆出現時上面不用了）：明細那顆在畫面內
   可見時置頂那顆隱藏（原位留等寬空槽、版面不跳），明細那顆
   滑出畫面（捲進明細深處或滑回上方）置頂那顆才出現。 */
function TxControlsExpandButton({
  activeCount,
  ariaLabel,
  onExpand,
  expanded = false,
}: {
  activeCount: number;
  ariaLabel: string;
  onExpand: () => void;
  /** 面板開著時 true（標題列小圖示再點收起，比照銷售表年份鈕）。 */
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-expanded={expanded}
      data-tx-controls-toggle="true"
      onClick={onExpand}
      className={`${HEADER_ROUND_BUTTON_CLASS} gap-0.5 text-base font-bold text-[var(--accent)]`}
    >
      <span aria-hidden className="leading-none">↓</span>
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
        <circle cx="15" cy="7" r="2.2" />
        <circle cx="9" cy="17" r="2.2" />
      </svg>
      {activeCount > 0 && (
        <span
          aria-hidden
          className="absolute right-[5px] top-[5px] h-2 w-2 shrink-0 rounded-full"
          style={{ background: "var(--accent)" }}
        />
      )}
    </button>
  );
}

function CopyIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/** 建案名稱旁的複製 icon（v1.9.95 社區頁，v1.12.2 擴到社區列表卡與
 *  獲利率／房價比較勾選列與結果名稱，全 App 共用這一顆）：點按把
 *  建案名稱複製到剪貼簿，成功 toast「已複製建案名稱」、icon 短暫變
 *  藍色 ✓；clipboard API 不可用（舊 webview）退回 textarea＋
 *  execCommand，都失敗跳失敗 toast 提示長按名稱複製，不假裝成功。
 *  點按 preventDefault＋stopPropagation：放在勾選 label、整列可點
 *  的王榜／圖例／極值卡、卡片與房型表拖曳表頭裡時，
 *  只複製，不勾選、不凸顯、不進社區頁、不起拖。compact 為密集列
 *  （排名／比較表／表頭／王榜／圖例）的小尺寸，同款 icon。 */
function CopyProjectNameButton({
  name,
  toast,
  compact = false,
  pill = false,
  successText = "已複製建案名稱",
  errorText = "複製失敗，請長按建案名稱複製",
  ariaLabel,
}: {
  name: string;
  toast: ToastFn;
  compact?: boolean;
  /* pill：圖示加「複製」文字的膠囊版（v1.0.6 更新提示條用，
     方便複製「更新房地產 App」貼到聊天）。 */
  pill?: boolean;
  successText?: string;
  errorText?: string;
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  const copy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(name);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = name;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
      toast("success", successText);
    } else {
      toast("error", errorText);
    }
  };
  return (
    <button
      type="button"
      aria-label={ariaLabel ?? `複製建案名稱：${name}`}
      title={ariaLabel ?? "複製建案名稱"}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void copy();
      }}
      className={
        pill
          ? "pressable ml-1.5 inline-flex h-8 shrink-0 select-none items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 align-middle text-[13px] font-semibold text-[var(--blue-tag)] [-webkit-touch-callout:none]"
          : `pressable relative flex ${compact ? "h-5 w-5" : "h-6 w-6"} min-h-0 shrink-0 items-center justify-center rounded-full after:absolute after:-inset-1.5 after:content-['']`
      }
      style={
        pill
          ? { color: copied ? "var(--success)" : undefined }
          : {
              color: copied ? "var(--success)" : "var(--dim)",
              fontWeight: copied ? 700 : undefined,
            }
      }
    >
      {copied ? (
        <span aria-hidden className={compact ? "text-[13px]" : undefined}>
          ✓
        </span>
      ) : (
        <CopyIcon size={compact ? 13 : 15} />
      )}
      {pill && <span>{copied ? "已複製" : "複製"}</span>}
    </button>
  );
}

// CameraIcon 用共用同步副本 ./shared/CameraIcon（見檔頭 import），本地不留第二份。

/** … 圖示（iOS ellipsis，標題列更多操作選單）：三顆實心圓點。 */

/* ---------- 可停止的動作（小工具設計 Skill 1.42.0） ----------
   更新查證與重新整理執行中都可停止：再按一次取消，進度凍結、
   跳「已停止」toast、保留原資料，取消後不跳成功 toast。
   更新停止會呼叫 cancelUpdate 清除伺服器查證旗標，背景查證每步
   檢查旗標、取消後不存檔（importData 亦有伺服器守門）。 */

function useStoppableUpdate(toast: ToastFn) {
  const queryClient = useQueryClient();
  const [completing, setCompleting] = useState<
    Record<string, Exclude<CompletingKind, null>>
  >({});
  const [stopping, setStopping] = useState<Set<string>>(new Set());
  const cancelledSendRef = useRef<Set<string>>(new Set());
  const clearStopping = (slug: string) =>
    setStopping((prev) => {
      const next = new Set(prev);
      next.delete(slug);
      return next;
    });
  const invalidate = async (slug: string) => {
    await queryClient.invalidateQueries({ queryKey: ["home"] });
    await queryClient.invalidateQueries({ queryKey: ["project", slug] });
  };
  /** 通知伺服器取消查證；失敗要明說，不假裝已停止。 */
  const cancelRemote = async (slug: string) => {
    try {
      const r = await api.cancelUpdate({ slug });
      if (!r.ok) throw new Error(r.error ?? "cancel failed");
    } catch {
      toast("error", "停止失敗，查證可能仍在進行，請再按一次停止");
    } finally {
      await invalidate(slug);
      clearStopping(slug);
    }
  };
  const clearCompleting = (slug: string) =>
    setCompleting((m) => {
      const next = { ...m };
      delete next[slug];
      return next;
    });
  const requestUpdate = useMutation({
    mutationFn: async (slug: string) => await api.requestUpdate({ slug }),
    onMutate: (slug: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? {
              ...old,
              projects: old.projects.map((p) =>
                p.slug === slug
                  ? {
                      ...p,
                      status: "updating",
                      updateRequested: true,
                      updateRequestedAt: new Date().toISOString(),
                      data: { ...p.data, updateRequested: true },
                    }
                  : p,
              ),
            }
          : old,
      );
      queryClient.setQueryData<ProjectData>(["project", slug], (old) =>
        old?.project
          ? {
              ...old,
              project: {
                ...old.project,
                status: "updating",
                updateRequested: true,
                updateRequestedAt: new Date().toISOString(),
                data: { ...old.project.data, updateRequested: true },
              },
            }
          : old,
      );
    },
    onSuccess: async (r) => {
      if (cancelledSendRef.current.has(r.slug)) {
        // 送出途中被停止：撤回剛送出的要求，不跳成功 toast。
        cancelledSendRef.current.delete(r.slug);
        await cancelRemote(r.slug);
        return;
      }
      await invalidate(r.slug);
      await fillProgressBeforeToast(
        (kind) => setCompleting((m) => ({ ...m, [r.slug]: kind })),
        r.ok ? "success" : "error",
      );
      toast(
        r.ok ? "success" : "error",
        r.ok
          ? "已送出更新要求，Muse 查證後會匯入"
          : (r.error ?? "送出更新要求失敗，請稍後再試"),
      );
      clearCompleting(r.slug);
    },
    onError: async (_e, slug) => {
      if (cancelledSendRef.current.has(slug)) {
        cancelledSendRef.current.delete(slug);
        await invalidate(slug);
        clearStopping(slug);
        return;
      }
      await invalidate(slug);
      await fillProgressBeforeToast(
        (kind) => setCompleting((m) => ({ ...m, [slug]: kind })),
        "error",
      );
      toast("error", "送出更新要求失敗，請稍後再試");
      clearCompleting(slug);
    },
  });
  const stopUpdate = (slug: string) => {
    if (stopping.has(slug)) return;
    setStopping((prev) => new Set(prev).add(slug));
    toast("stopped", "已停止更新，保留原資料");
    if (requestUpdate.isPending && requestUpdate.variables === slug) {
      // 要求還在送出途中：等它回來再撤回（onSuccess 處理），
      // 進度先凍結、不跳成功 toast。
      cancelledSendRef.current.add(slug);
    } else {
      void cancelRemote(slug);
    }
  };
  return { requestUpdate, completing, stopping, stopUpdate };
}

function useStoppableRefresh({
  run,
  queryKeys,
  toast,
  successText,
}: {
  run: () => Promise<void>;
  queryKeys: string[][];
  toast: ToastFn;
  successText: string;
}) {
  const queryClient = useQueryClient();
  const [completing, setCompleting] = useState<CompletingKind>(null);
  const [stopping, setStopping] = useState(false);
  const cancelledRef = useRef(false);
  const mutation = useMutation({
    mutationFn: run,
    onSuccess: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "success");
      toast("success", successText);
      setCompleting(null);
    },
    onError: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "error");
      toast("error", "重新整理失敗，請稍後再試");
      setCompleting(null);
    },
  });
  const start = () => {
    if (mutation.isPending) return;
    cancelledRef.current = false;
    setStopping(false);
    mutation.mutate();
  };
  const stop = () => {
    if (!mutation.isPending || stopping) return;
    cancelledRef.current = true;
    setStopping(true);
    // 取消進行中的查詢：結果不寫回，保留原本資料。
    for (const queryKey of queryKeys)
      void queryClient.cancelQueries({ queryKey });
    toast("stopped", "已停止重新整理，保留原資料");
  };
  return { mutation, completing, stopping, start, stop };
}

/* ---------- 剔除特殊交易 toggle（銷售表與成交明細共用同一狀態、即時同步） ----------
   v1.35.0 開關本體換跨工具共用 Toggle（shared/Toggle.tsx 同步副本，
   iOS 27 綠 64×28、白色長橢圓膠囊旋鈕定版，取代本地藍色舊版）；
   標籤文字與切換時捲動錨定補償保留在這一層。 */
/* ---------- Multi-select filter ---------- */
function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: string; count: number }[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  /* 捲動隔離（v1.29.4）：展開鎖背景、清單自捲、放不下往上開。 */
  useScrollLock(open);
  const panelFit = usePanelFit(open, panelRef);
  const allChecked = options.length > 0 && options.every((o) => selected.includes(o.value));
  const someChecked = selected.length > 0 && !allChecked;
  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter((s) => s !== v) : [...selected, v]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${label}過濾${selected.length ? `，已選 ${selected.length} 項` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="pressable flex h-9 items-center gap-1 rounded-full bg-[var(--surface2)] px-3 text-sm font-medium text-[var(--text)]"
      >
        {label}
        {selected.length > 0 && (
          <span className="tnum rounded-full bg-[var(--accent)] px-1.5 text-xs font-semibold text-white">
            {selected.length}
          </span>
        )}
        <span aria-hidden className="text-xs text-[var(--dim)]">▾</span>
      </button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-[70] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
            aria-hidden
            onClick={() => setOpen(false)}
          />
          <div
            ref={panelRef}
            data-floating-panel=""
            style={panelFit}
            className="glass-panel pop-enter absolute left-0 top-11 z-[80] flex max-h-[min(70dvh,34rem)] w-56 flex-col rounded-2xl p-2"
            role="group"
            aria-label={`${label}選項`}
          >
            <label className="flex h-10 shrink-0 cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm font-medium hover:bg-transparent active:bg-transparent">
              <Checkbox
                label={`${label}全選（共 ${options.length} 項）`}
                checked={allChecked ? true : someChecked ? "half" : false}
                onToggle={() =>
                  onChange(allChecked ? [] : options.map((o) => o.value))
                }
              />
              全選
              <span className="tnum ml-auto text-xs text-[var(--dim)]">
                {options.length} 項
              </span>
            </label>
            <div className="mx-2 shrink-0 border-t border-[var(--border)]" />
            <div
              data-floating-scroll=""
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
            {options.map((o) => (
              <label
                key={o.value}
                className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm hover:bg-transparent active:bg-transparent"
              >
                <Checkbox
                  label={`${label} ${o.value}`}
                  checked={selected.includes(o.value)}
                  onToggle={() => toggle(o.value)}
                />
                <span className="truncate">{o.value}</span>
                <span className="tnum ml-auto text-xs text-[var(--dim)]">
                  {o.count} 筆
                </span>
              </label>
            ))}
            </div>
            <div className="mt-1 flex shrink-0 gap-2 px-1 pb-1">
              <button
                type="button"
                aria-label={`清除${label}過濾`}
                onClick={() => onChange([])}
                className="pressable h-9 flex-1 rounded-full bg-[var(--surface2)] text-sm font-medium"
              >
                清除
              </button>
              <button
                type="button"
                aria-label={`完成${label}過濾`}
                onClick={() => setOpen(false)}
                className="pressable h-9 flex-1 rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
              >
                完成
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- 總價／單價區間過濾（共用 template，v1.12.52） ----------
   成交明細過濾區、銷售表控制組、銷售表置頂面板、房價比較
   過濾區（v1.31.0）共用同一支；明細／銷售表狀態同存
   prefs.txPriceRanges[slug]，一處套用三處同步，房價比較
   存獨立偏好一份、預設極值範圍文字以 scopeLabel 參數化。
   輸入框預填該社區最低／最高值，可自行輸入調整；改了按「套用」
   （或 Enter）才生效，輸入途中不即時濾掉明細；清空欄位＝回該端
   預設極值；「回預設值」清除區間回到最低／最高。最低大於最高
   或非數字時提示且不可套用。
   未套用草稿也共用同一份（v1.12.53 使用者要求銷售表上方選項與
   往下滑置頂面板裡的值相同同步）：舊版每實例一份草稿，上方打了
   沒套用、捲下去開置頂面板看到的是舊套用值，置頂打了關掉面板
   草稿直接消失，另一處套用後先打過的那處還留著舊字不跟上。
   草稿改放 ProjectPage 的 PriceDraftStore 三處訂閱同一份，任一
   處打字其他處即時跟上；用外部 store 而非提升 state，打字只
   重繪三處輸入框、不整頁重繪不 lag。草稿 null＝跟隨套用值／
   預設極值，套用／回預設值／Esc／清除全部清回 null。 */
function extractKnownPresaleCount(info: ProjInfo): number | null {
  const declared = info.presaleSales?.knownCount;
  if (declared != null && Number.isFinite(declared) && declared > 0) return declared;
  const texts = [
    ...(info.discrepancies ?? []),
    ...(info.sourceSummaries ?? []).map((s) => s.note ?? ""),
    info.aggregate?.note ?? "",
    info.presaleSales?.note ?? "",
  ];
  let best: number | null = null;
  for (const text of texts) {
    for (const m of text.matchAll(/預售(?:期)?[^0-9]{0,6}?(\d[\d,]*)\s*筆/g)) {
      const n = Number((m[1] ?? "").replaceAll(",", ""));
      if (Number.isFinite(n) && n > 0 && (best == null || n > best)) best = n;
    }
  }
  return best;
}

type PresaleSales =
  | {
      kind: "imported";
      totalWan: number;
      countedUnits: number;
      cancelledUnits: number;
      cancelledResoldUnits: number;
      multiTxUnits: number;
      specialCounted: number;
      dupCount: number;
      periodStart: string | null;
      periodEnd: string | null;
      sourceGap: { sourceMax: number; imported: number } | null;
      incomplete: { imported: number; registered: number } | null;
      /** 計入總銷的每一戶代表筆（同戶最近一筆未解約），供剩餘可賣估算。 */
      counted: Tx[];
    }
  | {
      kind: "first_estimate";
      totalWan: number;
      countedUnits: number;
      cancelledUnits: number;
      specialCounted: number;
      storefrontCounted: number;
      parkingOnlyCount: number;
      dupCount: number;
      periodStart: string | null;
      periodEnd: string | null;
    }
  | { kind: "not_imported"; knownCount: number | null }
  | { kind: "unknown" };

/** 查證確認無預售期資料的證據：presaleSales.status="none"，或差異／
 *  來源彙總文字明寫「預售（期）0筆」（如該社區、該社區、該社區
 *  預售皆 0 筆）。沒有證據就不自動改用首登估計。 */
function hasVerifiedNoPresale(info: ProjInfo): boolean {
  if (info.presaleSales?.status === "none") return true;
  const texts = [
    ...(info.discrepancies ?? []),
    ...(info.sourceSummaries ?? []).map((s) => s.note ?? ""),
    info.aggregate?.note ?? "",
    info.presaleSales?.note ?? "",
  ];
  return texts.some((t) => /預售(?:期)?\s*0\s*筆/.test(t));
}

/** 首登總價加總（估）：每戶最早一筆未解約成交總價加總，含店面與
 *  特殊交易、疑重複不計；同戶後續轉手不重複計。車位單獨交易不是
 *  一戶（如該社區一樓車位 103 萬），不計入也不佔該戶首登。
 *  計入戶數只是已登錄唯一戶，未登錄戶未計入，畫面須標明戶數與
 *  總戶數對照。 */
function computeFirstRegisteredEstimate(
  raw: Tx[],
  dupCount: number,
): Extract<PresaleSales, { kind: "first_estimate" }> {
  const isParkingOnly = (t: Tx) =>
    /車位單獨交易|僅車位/.test(t.note) || t.housePing === 0;
  const parkingOnlyCount = raw.filter(isParkingOnly).length;
  const byUnit = new Map<string, Tx[]>();
  for (const t of raw) {
    if (isParkingOnly(t)) continue;
    const key = txUnitKey(t);
    byUnit.set(key, [...(byUnit.get(key) ?? []), t]);
  }
  let totalWan = 0;
  let countedUnits = 0;
  let cancelledUnits = 0;
  let specialCounted = 0;
  let storefrontCounted = 0;
  const counted: Tx[] = [];
  for (const list of byUnit.values()) {
    const sorted = [...list].sort(
      (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
    );
    const first = sorted.find((t) => !isCancelledTx(t));
    if (!first) {
      cancelledUnits++;
      continue;
    }
    counted.push(first);
    countedUnits++;
    totalWan += first.totalPriceWan;
    if (isSpecial(first)) specialCounted++;
    if (first.category === "storefront") storefrontCounted++;
  }
  const countedSorted = [...counted].sort(
    (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
  );
  return {
    kind: "first_estimate",
    totalWan,
    countedUnits,
    cancelledUnits,
    specialCounted,
    storefrontCounted,
    parkingOnlyCount,
    dupCount,
    periodStart: countedSorted[0]?.tradeDate ?? null,
    periodEnd: countedSorted[countedSorted.length - 1]?.tradeDate ?? null,
  };
}

function computePresaleSales(info: ProjInfo, transactions: Tx[]): PresaleSales {
  const raw = transactions.filter((t) => !t.source.includes("疑重複"));
  const dupCount = transactions.length - raw.length;
  const type = knownPropertyType(info.propertyType);
  const declared = info.presaleSales?.status;
  if (declared === "not_imported")
    return { kind: "not_imported", knownCount: extractKnownPresaleCount(info) };
  if (raw.length === 0) return { kind: "unknown" };

  const marked = raw.filter((t) => `${t.source} ${t.note}`.includes("預售期"));
  let presale: Tx[] | null = null;
  if (type.includes("預售")) presale = raw;
  else if (marked.length > 0) presale = marked;
  else if (declared === "imported") presale = raw;
  else if (
    extractKnownPresaleCount(info) == null &&
    info.presaleSales?.totalWan == null &&
    hasVerifiedNoPresale(info) &&
    (declared === "none" || type.includes("成屋") || type.includes("中古"))
  )
    // 查證確認無預售期資料的舊案：改首登加總估計，標明非預售總銷。
    return computeFirstRegisteredEstimate(raw, dupCount);
  else if (type.includes("成屋") || type.includes("中古"))
    return { kind: "not_imported", knownCount: extractKnownPresaleCount(info) };
  if (!presale) return { kind: "unknown" };

  // 同戶分組：只計最近一筆未解約預售交易；最近一筆已解約整戶排除。
  const byUnit = new Map<string, Tx[]>();
  for (const t of presale) {
    const key = txUnitKey(t);
    byUnit.set(key, [...(byUnit.get(key) ?? []), t]);
  }
  let totalWan = 0;
  let countedUnits = 0;
  let cancelledUnits = 0;
  let cancelledResoldUnits = 0;
  let multiTxUnits = 0;
  let specialCounted = 0;
  const counted: Tx[] = [];
  for (const list of byUnit.values()) {
    const sorted = [...list].sort(
      (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
    );
    const latest = sorted[sorted.length - 1];
    if (!latest) continue;
    if (sorted.length > 1) multiTxUnits++;
    if (isCancelledTx(latest)) {
      cancelledUnits++;
      continue;
    }
    if (sorted.slice(0, -1).some(isCancelledTx)) cancelledResoldUnits++;
    counted.push(latest);
    countedUnits++;
    totalWan += latest.totalPriceWan;
    if (isSpecial(latest)) specialCounted++;
  }
  const countedSorted = [...counted].sort(
    (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
  );
  // 來源筆數高於已匯入（如某案甲來源46筆、內政部匯入45筆）或明細待完整匯入時，
  // 口徑註明差額未計入，不假裝總額已完整。僅在已匯入逐筆全屬預售期時比對。
  const allPresale = presale.length === raw.length;
  const sourceMax = Math.max(
    0,
    ...(info.sourceSummaries ?? []).map((s) => s.count ?? 0),
  );
  const sourceGap =
    allPresale && sourceMax > transactions.length
      ? { sourceMax, imported: transactions.length }
      : null;
  const registered = info.aggregate?.registeredCount;
  const incomplete =
    allPresale && registered != null && registered > transactions.length
      ? { imported: transactions.length, registered }
      : null;
  return {
    kind: "imported",
    totalWan,
    countedUnits,
    cancelledUnits,
    cancelledResoldUnits,
    multiTxUnits,
    specialCounted,
    dupCount,
    periodStart: countedSorted[0]?.tradeDate ?? null,
    periodEnd: countedSorted[countedSorted.length - 1]?.tradeDate ?? null,
    sourceGap,
    incomplete,
    counted,
  };
}

/* ---------- 剩餘可賣與預估全部賣完總銷 ----------
   剩餘 = 總戶數 − 已賣唯一戶（計入總銷的戶數；解約戶已回到可賣、含在剩餘內）。
   銷售表同一欄（同棟同戶型／同戶別欄）各樓層房型相同（不會 5 樓 A1 是
   2 房、10 樓 A1 變 3 房）：未登錄格房型取該欄已登錄戶的房型推定，
   欄內一致或多數（過半）才推（如某案丙 H 欄 10 戶 3 房、1 戶 2 房例外，
   未登錄格推定 3 房）；欄內無多數或整欄無已登錄列「房型未定」，依已知
   欄位的房型分布推估平均價，先簡單估出總數並註明推估、不假裝已判定
   房型。預估金額優先用同欄同房型已賣平均總價，無同欄資料才用同房型
   已賣平均（已賣平均含特殊交易、排除解約，與總銷同口徑）。無此戶格
   位置未知時先自房型未定戶數扣減、不足再依各已知房型未登錄格數
   比例分攤扣減（v1.12.46 該社區全欄3房、未登錄246格含無此戶
   40格，扣後住家未售206戶照同欄平均推估），總剩餘戶數不變，位置
   確認後各房型戶數與預估可能有誤差。店面尚無已賣參考時店面列標
   待查證，預估全部賣完總銷照給已售＋住家推估並註明不含店面。
   銷售表不可見差額（不在矩陣內的戶）房型無法判定，原則標待查證不硬估：
   有這類戶數時「預估全部賣完總銷」顯示待查證，只給表內可估部分小計；
   總格局分布（data.layoutTotals）可判定不可見戶房型時才一併估入。
   例外僅限查證已確認不可見戶數且 data.matrixNote.invisibleEstimate
   明寫 "distribution" 者：另列「銷售表不可見」依已知欄位房型分布
   推估細項，標明不可見推估，位置與房型仍待查證。整欄未賣的欄位
   （如整欄未賣欄，XX 不顯示、OOO 補欄）屬表內房型未定，依同一分布
   推估並標明欄名。
   剩餘戶數與銷售表對不起來（口徑不一致）且無總格局分布時整段標待查證。
   一樓店面分開估（2026-12-14 使用者要求）：先估完二樓以上住家房型，
   再另列一樓店面剩餘間數（店面總間數 unitBreakdown.storefront 或
   layoutTotals「店面」減已賣店面），每間以已賣店面平均總價預估、
   不考慮大小坪數（如共 2 間、1 間賣 3,000 萬，另 1 間就以 3,000 萬估）；
   店面不得混入一般房型平均，已賣店面也不得拉高住家房型平均——同欄
   統計、已知欄位房型分布與房型未定推估一律排除店面交易。無已賣店面
   可參考時店面預估標待查證，不以住家平均估。店面通常不在銷售表內
   （屬不可見差額），剩餘店面先自不可見戶數認列；不可見戶數不足時
   超出部分只認列專屬店面欄的1F未登錄格。一樓戶數只算店面間數：
   1F住家欄位格依一樓店面規則視為無此戶（見 firstFloorRule），
   不算剩餘戶數、不進房型推估（如某案甲1F只有2戶店面S1/S2）。
   一樓住家與店面並存時（如某案乙1F住家24戶＋店面8間），1F住家
   照同欄房型估、店面另列，認列優先專屬店面欄格、不誤認住家格。
   社區沒有店面時不另列，一樓住家照原本同欄房型規則估、不排除一樓。 */
interface RemainingRow {
  label: string;
  units: number;
  soldCount: number;
  /** 每戶預估平均（同欄加權後的有效平均），顯示用。 */
  avgWan: number | null;
  estWan: number | null;
  /** 估價依據：column=同欄同房型已賣平均、layout=同房型已賣平均、
   *  distribution=房型未定依已知欄位房型分布推估、
   *  invisible_distribution=銷售表不可見戶依已知欄位房型分布推估、
   *  mixed=同欄＋同房型混合、storefront=一樓店面以已賣店面平均總價估
   *  （不考慮大小坪數）。 */
  priceBasis:
    | "column"
    | "layout"
    | "distribution"
    | "invisible_distribution"
    | "mixed"
    | "storefront";
  /** 推估來源註記（如「A2欄整欄未賣、房型不明」）。 */
  note?: string;
  /** 房型未定推估細項：依已知欄位房型分布拆成各房型推估間數（可為小數）
   *  ×該房型已賣平均價＝小計，逐列顯示，合計與未定推估一致。 */
  breakdown?: {
    label: string;
    units: number;
    avgWan: number;
    estWan: number;
  }[];
}
type Remaining =
  | { kind: "sold_out" }
  | { kind: "unknown_total" }
  | { kind: "unreconciled"; remaining: number; reason: string }
  | {
      kind: "estimated";
      remaining: number;
      rows: RemainingRow[];
      undetermined: number;
      partialEstWan: number;
      selloutEstWan: number | null;
      /** selloutEstWan 不含的店面間數（尚無已賣店面參考、店面待查證，
       *  住家部分照常推估，不因店面未估整體失敗）；0＝全含。 */
      selloutExcludedStorefrontUnits: number;
      basis: "layoutTotals" | "matrix";
      /** 位置未知的無此戶格數（已自房型未定戶數扣減，位置確認後房型戶數與預估可能有誤差）。 */
      phantomCells: number;
      /** 銷售表不可見戶數（不在矩陣內，房型待查證、不硬估）。 */
      invisibleUnits: number;
      /** 房型未定但已依已知欄位房型分布推估的戶數。 */
      estimatedUnknownUnits: number;
      /** 銷售表不可見且已依已知欄位房型分布推估的戶數。 */
      invisibleEstimatedUnits: number;
      /** 一樓店面總間數（unitBreakdown.storefront 或 layoutTotals「店面」）；
       *  null=店面總間數待查證。 */
      storefrontTotal: number | null;
      /** 已賣店面間數（計入總銷的店面戶）。 */
      storefrontSold: number;
      /** 剩餘店面間數＝總間數−已賣；null=總間數待查證或已賣超過總間數
       *  （口徑不一致），不硬估。 */
      storefrontRemaining: number | null;
      /** 剩餘店面中認列在銷售表內一樓未登錄格的間數。 */
      storefrontInMatrix: number;
      /** 剩餘店面中位置無法認列的間數（計入 undetermined、未計入預估）。 */
      storefrontUnlocated: number;
      /** 不可見戶中扣除已認列店面後的住家戶數（房型待查證部分）。 */
      invisibleResidential: number;
    };

const LAYOUT_ORDER = ["1房", "2房", "3房", "4房", "5房", "透天", "店面", "一般事務所"];
const layoutSort = (a: string, b: string) => {
  const ia = LAYOUT_ORDER.indexOf(a);
  const ib = LAYOUT_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "zh-TW");
};

function computeRemaining(
  info: ProjInfo,
  counted: Tx[],
  totalWan: number,
  cells: Cell[],
  slug?: string,
): Remaining {
  const layoutTotals = info.layoutTotals;
  const layoutSum = layoutTotals
    ? Object.values(layoutTotals).reduce((a, b) => a + b, 0)
    : null;
  const total = info.totalUnits ?? (layoutSum && layoutSum > 0 ? layoutSum : null);
  if (total == null) return { kind: "unknown_total" };
  const remaining = total - counted.length;
  if (remaining === 0) return { kind: "sold_out" };
  if (remaining < 0)
    return {
      kind: "unreconciled",
      remaining,
      reason: `已賣唯一戶 ${counted.length} 戶超過總戶數 ${total} 戶，口徑待查證，不硬估。`,
    };

  // 各房型已賣戶數與平均總價（含特殊交易、排除解約，與總銷同口徑）。
  const soldStats = new Map<string, { count: number; sum: number }>();
  let unknownSold = 0;
  for (const t of counted) {
    const label = layoutLabel(t, slug);
    if (!label) {
      unknownSold++;
      continue;
    }
    const s = soldStats.get(label) ?? { count: 0, sum: 0 };
    s.count++;
    s.sum += t.totalPriceWan;
    soldStats.set(label, s);
  }
  const layoutAvg = (label: string): number | null => {
    const st = soldStats.get(label);
    return st && st.count > 0 ? st.sum / st.count : null;
  };
  /* 一樓店面：總間數取 unitBreakdown.storefront，次取 layoutTotals「店面」；
     剩餘＝總間數−已賣店面，每間以已賣店面平均總價估、不考慮大小坪數。
     總間數未知（或已賣超過總間數、口徑不一致）時剩餘標待查證不硬估，
     但已賣店面仍排除在住家房型平均之外。 */
  const storefrontSold = soldStats.get("店面")?.count ?? 0;
  const storefrontAvg = layoutAvg("店面");
  const declaredStorefrontTotal =
    info.unitBreakdown?.storefront ?? layoutTotals?.["店面"] ?? null;
  const storefrontTotal =
    declaredStorefrontTotal != null &&
    Number.isFinite(declaredStorefrontTotal) &&
    declaredStorefrontTotal >= 0
      ? declaredStorefrontTotal
      : null;
  const storefrontRemaining =
    storefrontTotal != null && storefrontSold <= storefrontTotal
      ? storefrontTotal - storefrontSold
      : null;
  const storefrontRow = (units: number): RemainingRow | null =>
    units > 0
      ? {
          label: "店面",
          units,
          soldCount: storefrontSold,
          avgWan: storefrontAvg,
          estWan: storefrontAvg != null ? storefrontAvg * units : null,
          priceBasis: "storefront",
        }
      : null;
  const finish = (
    rows: RemainingRow[],
    undetermined: number,
    basis: "layoutTotals" | "matrix",
    phantomCells = 0,
    invisibleUnits = 0,
    estimatedUnknownUnits = 0,
    storefront: {
      total?: number | null;
      remainingUnits?: number | null;
      inMatrix?: number;
      unlocated?: number;
      invisibleResidential?: number;
      invisibleEstimatedUnits?: number;
    } = {},
  ): Remaining => {
    const partialEstWan = rows.reduce((a, r) => a + (r.estWan ?? 0), 0);
    // 無此戶位置未知不擋預估（總剩餘戶數正確、已註明誤差）。
    // 不可見戶未判定（undetermined>0）或住家房型無已賣平均
    // （estWan=null）才不給全部賣完總數；店面尚無已賣參考時
    // 店面列標待查證、總數照給但註明不含店面（v1.12.46 該社區：
    // 住家全房型都有成交、店面7間表外未售，不因店面未估整體失敗）。
    const unpricedStorefrontUnits = rows
      .filter((r) => r.priceBasis === "storefront" && r.estWan == null)
      .reduce((a, r) => a + r.units, 0);
    const complete =
      undetermined === 0 &&
      rows.every((r) => r.estWan != null || r.priceBasis === "storefront");
    return {
      kind: "estimated",
      remaining,
      rows,
      undetermined,
      partialEstWan,
      selloutEstWan: complete ? totalWan + partialEstWan : null,
      selloutExcludedStorefrontUnits: complete ? unpricedStorefrontUnits : 0,
      basis,
      phantomCells,
      invisibleUnits,
      estimatedUnknownUnits,
      invisibleEstimatedUnits: storefront.invisibleEstimatedUnits ?? 0,
      storefrontTotal: storefront.total ?? storefrontTotal,
      storefrontSold,
      storefrontRemaining: storefront.remainingUnits ?? storefrontRemaining,
      storefrontInMatrix: storefront.inMatrix ?? 0,
      storefrontUnlocated: storefront.unlocated ?? 0,
      invisibleResidential: storefront.invisibleResidential ?? 0,
    };
  };

  /* 同欄統計：欄 = 同棟同戶型（多棟）／同戶別欄（單棟），各樓層房型相同。
     欄房型取已登錄戶一致或多數（過半）者；估價取同欄同房型已賣平均，
     無同欄資料才退同房型已賣平均。 */
  interface ColumnStat {
    labelCounts: Map<string, number>;
    labelSums: Map<string, number>;
    count: number;
    sum: number;
  }
  const columnStats = new Map<string, ColumnStat>();
  for (const t of counted) {
    // 店面/事務所不進同欄統計：同欄是住家房型，已賣店面/事務所
    // 不得拉高住家房型平均，也不得把整欄推定成店面/事務所（如
    // 該社區 A/C 欄 15F 事務所、樓下住家）。沒有店面的社區一樓
    // 住家照常計入。
    if (t.category === "storefront" || t.category === "office") continue;
    const key = `${t.building}|${t.unit}`;
    const cs =
      columnStats.get(key) ??
      { labelCounts: new Map(), labelSums: new Map(), count: 0, sum: 0 };
    cs.count++;
    cs.sum += t.totalPriceWan;
    const label = layoutLabel(t, slug);
    if (label) {
      cs.labelCounts.set(label, (cs.labelCounts.get(label) ?? 0) + 1);
      cs.labelSums.set(label, (cs.labelSums.get(label) ?? 0) + t.totalPriceWan);
    }
    columnStats.set(key, cs);
  }
  const columnLabel = (building: string, unit: string): string | null => {
    const cs = columnStats.get(`${building}|${unit}`);
    const counts = cs ? [...cs.labelCounts.entries()] : [];
    const labeled = counts.reduce((a, [, n]) => a + n, 0);
    if (labeled > 0) {
      const top = counts.sort((a, b) => b[1] - a[1])[0];
      return top && top[1] * 2 > labeled ? top[0] : null;
    }
    if (slug === "zhongtai-zhuming") return unit.endsWith("7") ? "2房" : "3房";
    // 整欄未賣欄位房型已知（查證寫入 columnLayouts，如某案甲A2是3房）：
    // 以該房型估價（同房型已賣平均），不列房型未定分布推估。
    return (
      info.columnLayouts?.[`${building}|${unit}`] ??
      info.columnLayouts?.[unit] ??
      null
    );
  };
  const columnPrice = (
    building: string,
    unit: string,
    label: string,
  ): number | null => {
    const cs = columnStats.get(`${building}|${unit}`);
    const sameCount = cs?.labelCounts.get(label) ?? 0;
    if (cs && sameCount > 0) return (cs.labelSums.get(label) ?? 0) / sameCount;
    if (cs && cs.count > 0) return cs.sum / cs.count;
    return layoutAvg(label);
  };
  /* 房型未定／不可見戶的分布推估平均：已知欄位有幾欄是哪種房型，
     就按該分布加權各房型已賣平均（如某案甲已知2房3欄、3房3欄，
     房型未定9戶以兩房型平均的中間值推估）。 */
  /* 專屬店面欄（整欄只有1F，如某案乙每棟S1/S2）：不進已知欄位房型
     分布，剩餘店面認列時優先認列這些格、不誤認1F住家格。 */
  const dedicatedStorefrontColumns = new Set<string>();
  {
    const columnFloors = new Map<string, Set<number>>();
    for (const c of cells) {
      const key = `${c.building}|${c.unit}`;
      const floors = columnFloors.get(key) ?? new Set<number>();
      floors.add(c.floor);
      columnFloors.set(key, floors);
    }
    for (const [key, floors] of columnFloors)
      if (floors.size === 1 && floors.has(1)) dedicatedStorefrontColumns.add(key);
  }
  const knownColumnDist = new Map<string, number>();
  for (const key of new Set(cells.map((c) => `${c.building}|${c.unit}`))) {
    if (dedicatedStorefrontColumns.has(key)) continue;
    const [building = "", unit = ""] = key.split("|");
    const label = columnLabel(building, unit);
    // 房型未定推估只用住家房型分布，店面不混入。
    if (label && label !== "店面")
      knownColumnDist.set(label, (knownColumnDist.get(label) ?? 0) + 1);
  }
  let distWeight = 0;
  let distSum = 0;
  for (const [label, cols] of knownColumnDist) {
    const avg = layoutAvg(label);
    if (avg == null) continue;
    distWeight += cols;
    distSum += avg * cols;
  }
  const unknownFallbackAvg = distWeight > 0 ? distSum / distWeight : null;
  /* 房型未定推估細項的分布占比：各房型已知欄位數佔比×未定戶數＝推估
     間數（可為小數），再乘該房型已賣平均價得小計，合計＝未定推估。 */
  const unknownDist =
    distWeight > 0
      ? [...knownColumnDist.entries()]
          .filter(([label]) => layoutAvg(label) != null)
          .sort(([a], [b]) => layoutSort(a, b))
          .map(([label, cols]) => ({
            label,
            share: cols / distWeight,
            avgWan: layoutAvg(label) as number,
          }))
      : [];

  const layoutTotalsValid =
    layoutTotals != null && layoutSum === total && unknownSold === 0;

  // 路徑一：銷售表未登錄格依同欄推定（主路徑）。
  let matrixReason: string | null = null;
  if (cells.length > 0) {
    // 對帳：未登錄戶數扣除無此戶格；不可見住家＝總戶－表外已賣－表內實際位置。
    const rec = reconcileMatrix(info, cells, counted);
    const invisible = rec.invisibleUnits;
    const unregistered = cells.filter((c) => c.status === "unregistered");
    const otherCells = cells.filter(
      (c) =>
        c.status !== "registered" &&
        c.status !== "unregistered" &&
        c.status !== "nonexistent",
    );
    if (
      invisible == null ||
      rec.unregisteredUnits + otherCells.length + invisible !== remaining
    ) {
      matrixReason = `剩餘 ${remaining} 戶與銷售表未登錄 ${rec.unregisteredUnits} 戶${
        invisible ? `、不可見差額 ${invisible} 戶` : ""
      }對不起來（總戶數與銷售表口徑待確認），房型與預估金額待查證，不硬估。`;
    } else {
      /* 一樓店面認列：專屬店面欄的1F未登錄格已明寫在銷售表內時
         先認列（如某案丙S1–S9共9格，店面全數在表內、不可見3戶是
         住家，不得先把不可見戶認列成店面、再把表內店面格誤列
         房型未定）；其餘剩餘店面再自不可見戶數認列（店面通常不
         在銷售表內）；仍不足時才認列其他1F未登錄格（優先同欄有
         已賣店面者、次欄房型未定者），不把店面當一般房型估。
         1F住家欄位格依一樓店面規則是無此戶，不認列店面、也不進
         住家房型推估。認列不到的店面計入待查證、未計入預估。
         沒有店面（剩餘 0 或總間數待查證）時一樓格照同欄住家規則估。 */
      let invisibleStorefront = 0;
      let storefrontInMatrix = 0;
      let storefrontUnlocated = 0;
      let residentialUnregistered = unregistered.filter(
        (c) => !rec.firstFloorNonexistentKeys.has(txUnitKey(c)),
      );
      if (storefrontRemaining != null && storefrontRemaining > 0) {
        const soldStorefrontColumns = new Set(
          counted
            .filter((t) => t.category === "storefront")
            .map((t) => `${t.building}|${t.unit}`),
        );
        const candidates = residentialUnregistered
          .filter((c) => c.floor === 1)
          .map((c, i) => ({
            c,
            i,
            // 專屬店面欄格優先（如某案乙每棟S1/S2、某案丙S1–S9），不誤認1F住家格。
            rank: dedicatedStorefrontColumns.has(`${c.building}|${c.unit}`)
              ? 0
              : soldStorefrontColumns.has(`${c.building}|${c.unit}`)
                ? 1
                : columnLabel(c.building, c.unit) == null
                  ? 2
                  : 3,
          }))
          .sort((a, b) => a.rank - b.rank || a.i - b.i);
        const dedicated = candidates.filter((x) => x.rank === 0).map((x) => x.c);
        const others = candidates.filter((x) => x.rank > 0).map((x) => x.c);
        const takenDedicated = dedicated.slice(0, storefrontRemaining);
        invisibleStorefront = Math.min(
          storefrontRemaining - takenDedicated.length,
          invisible,
        );
        const needOthers =
          storefrontRemaining - takenDedicated.length - invisibleStorefront;
        const takenOthers = others.slice(0, Math.max(0, needOthers));
        const taken = [...takenDedicated, ...takenOthers];
        storefrontInMatrix = taken.length;
        storefrontUnlocated =
          storefrontRemaining - taken.length - invisibleStorefront;
        const takenKeys = new Set(
          taken.map((c) => `${c.building}|${c.unit}|${c.floor}`),
        );
        residentialUnregistered = residentialUnregistered.filter(
          (c) => !takenKeys.has(`${c.building}|${c.unit}|${c.floor}`),
        );
      }
      const invisibleResidential = invisible - invisibleStorefront;
      const unitsByLabel = new Map<string, number>();
      const estByLabel = new Map<string, number>();
      const unpricedByLabel = new Set<string>();
      const layoutPricedByLabel = new Set<string>();
      let unknownCells = 0;
      const unknownColumns = new Set<string>();
      for (const c of residentialUnregistered) {
        const label = columnLabel(c.building, c.unit);
        if (!label) {
          unknownCells++;
          unknownColumns.add(
            c.building === c.unit ? c.unit : `${c.building}棟${c.unit}`,
          );
          continue;
        }
        unitsByLabel.set(label, (unitsByLabel.get(label) ?? 0) + 1);
        const price = columnPrice(c.building, c.unit, label);
        if (price == null) unpricedByLabel.add(label);
        else {
          estByLabel.set(label, (estByLabel.get(label) ?? 0) + price);
          // 整欄未賣欄位無同欄已賣資料，估價退同房型已賣平均（如A2以3房平均估）。
          if (!columnStats.has(`${c.building}|${c.unit}`))
            layoutPricedByLabel.add(label);
        }
      }
      /* 無此戶格（樓層位置未知）扣減：已知所在欄位（matrixNote
         .phantomColumns，如某案甲A2欄2格）自該欄房型戶數與預估扣減；
         未寫所在欄位時先自房型未定戶數扣減，總剩餘戶數不變。 */
      const phantomColumns = info.matrixNote?.phantomColumns ?? [];
      let phantomDeducted = 0;
      if (rec.phantomCells > 0 && phantomColumns.length > 0) {
        const first = phantomColumns[0] ?? "";
        const [pBuilding = first, pUnit = first] = first.includes("|")
          ? first.split("|")
          : [first, first];
        const pLabel = columnLabel(pBuilding, pUnit);
        if (pLabel && (unitsByLabel.get(pLabel) ?? 0) >= rec.phantomCells) {
          unitsByLabel.set(
            pLabel,
            (unitsByLabel.get(pLabel) ?? 0) - rec.phantomCells,
          );
          const pPrice = columnPrice(pBuilding, pUnit, pLabel);
          if (pPrice != null)
            estByLabel.set(
              pLabel,
              (estByLabel.get(pLabel) ?? 0) - pPrice * rec.phantomCells,
            );
          phantomDeducted = rec.phantomCells;
        }
      }
      let unknownInMatrix =
        unknownCells +
        otherCells.length -
        (rec.phantomCells - phantomDeducted);
      if (unknownInMatrix < 0) {
        /* 無此戶位置未知、房型未定格不足扣減（v1.12.46 該社區：
           未登錄246格含無此戶40格、全欄同為3房）：餘額依各已知
           房型未登錄格數比例分攤扣減（整數分配、預估同步扣減），
           總剩餘戶數正確，位置確認後各房型戶數與預估可能有誤差，
           不因無此戶混在未登錄整體失敗。 */
        const remainder = -unknownInMatrix;
        const knownEntries = [...unitsByLabel.entries()].filter(
          ([, units]) => units > 0,
        );
        const knownTotal = knownEntries.reduce((a, [, units]) => a + units, 0);
        if (knownTotal >= remainder) {
          const shares = knownEntries.map(([label, units]) => {
            const exact = (remainder * units) / knownTotal;
            return { label, units, deduct: Math.floor(exact), frac: exact % 1 };
          });
          let left =
            remainder - shares.reduce((a, s) => a + s.deduct, 0);
          for (const s of [...shares].sort((a, b) => b.frac - a.frac)) {
            if (left <= 0) break;
            if (s.deduct < s.units) {
              s.deduct++;
              left--;
            }
          }
          for (const s of shares) {
            if (s.deduct <= 0) continue;
            const est = estByLabel.get(s.label);
            if (est != null)
              estByLabel.set(s.label, est - (est / s.units) * s.deduct);
            unitsByLabel.set(s.label, s.units - s.deduct);
          }
          phantomDeducted += remainder;
          unknownInMatrix = 0;
        }
      }
      if (unknownInMatrix < 0) {
        matrixReason = `銷售表有 ${rec.phantomCells} 格無此戶、位置待查證，且位置必在已知房型欄內，各房型剩餘戶數待位置確認後扣減，預估金額待查證，不硬估。`;
      } else {
        const rows: RemainingRow[] = [...unitsByLabel.entries()]
          .filter(([, units]) => units > 0)
          .sort(([a], [b]) => layoutSort(a, b))
          .map(([label, units]) => {
            const estWan = unpricedByLabel.has(label)
              ? null
              : (estByLabel.get(label) ?? 0);
            return {
              label,
              units,
              soldCount: soldStats.get(label)?.count ?? 0,
              avgWan: estWan != null ? estWan / units : layoutAvg(label),
              estWan,
              priceBasis: (layoutPricedByLabel.has(label)
                ? "mixed"
                : "column") as "mixed" | "column",
            };
          });
        let undetermined = invisibleResidential + storefrontUnlocated;
        let estimatedUnknownUnits = 0;
        let invisibleEstimatedUnits = 0;
        let invisibleLayoutResolved = false;
        if (unknownInMatrix > 0) {
          if (unknownFallbackAvg != null) {
            rows.push({
              label: "房型未定",
              units: unknownInMatrix,
              soldCount: 0,
              avgWan: unknownFallbackAvg,
              estWan: unknownFallbackAvg * unknownInMatrix,
              priceBasis: "distribution",
              note:
                unknownColumns.size > 0
                  ? `${[...unknownColumns].join("、")}欄整欄未賣、房型不明`
                  : undefined,
              breakdown: unknownDist.map((d) => ({
                label: d.label,
                units: unknownInMatrix * d.share,
                avgWan: d.avgWan,
                estWan: unknownInMatrix * d.share * d.avgWan,
              })),
            });
            estimatedUnknownUnits = unknownInMatrix;
          } else {
            undetermined += unknownInMatrix;
          }
        }
        /* 不可見住家戶：總格局分布可判定其房型（總分布－已賣－表內剩餘）
           時以同房型已賣平均估入；否則維持待查證。店面已另列認列，
           不在此重複合併。 */
        if (
          invisibleResidential > 0 &&
          layoutTotalsValid &&
          unknownInMatrix === 0
        ) {
          const invisibleByLabel = new Map<string, number>();
          let ok = true;
          for (const [label, n] of Object.entries(layoutTotals ?? {})) {
            if (label === "店面") continue;
            const left =
              n -
              (soldStats.get(label)?.count ?? 0) -
              (unitsByLabel.get(label) ?? 0);
            if (left < 0) ok = false;
            if (left > 0) invisibleByLabel.set(label, left);
          }
          const invisibleSum = [...invisibleByLabel.values()].reduce(
            (a, b) => a + b,
            0,
          );
          if (ok && invisibleSum === invisibleResidential) {
            for (const [label, units] of invisibleByLabel) {
              const avg = layoutAvg(label);
              const row = rows.find((r) => r.label === label);
              if (row) {
                row.units += units;
                row.estWan =
                  row.estWan != null && avg != null
                    ? row.estWan + avg * units
                    : null;
                row.avgWan =
                  row.estWan != null ? row.estWan / row.units : row.avgWan;
                row.priceBasis = "mixed";
              } else {
                rows.push({
                  label,
                  units,
                  soldCount: soldStats.get(label)?.count ?? 0,
                  avgWan: avg,
                  estWan: avg != null ? avg * units : null,
                  priceBasis: "layout",
                });
              }
            }
            rows.sort((a, b) => layoutSort(a.label, b.label));
            undetermined = storefrontUnlocated;
            invisibleLayoutResolved = true;
          }
        }
        /* 不可見住家分布推估：僅限查證資料明寫 invisibleEstimate=
           "distribution"。另列標明不可見推估，
           不冒充銷售表欄位；未明寫的社區維持待查證不硬估。 */
        if (
          invisibleResidential > 0 &&
          !invisibleLayoutResolved &&
          info.matrixNote?.invisibleEstimate === "distribution" &&
          unknownFallbackAvg != null
        ) {
          rows.push({
            label: "銷售表不可見",
            units: invisibleResidential,
            soldCount: 0,
            avgWan: unknownFallbackAvg,
            estWan: unknownFallbackAvg * invisibleResidential,
            priceBasis: "invisible_distribution",
            note: info.matrixNote.invisibleEstimateNote,
            breakdown: unknownDist.map((d) => ({
              label: d.label,
              units: invisibleResidential * d.share,
              avgWan: d.avgWan,
              estWan: invisibleResidential * d.share * d.avgWan,
            })),
          });
          invisibleEstimatedUnits = invisibleResidential;
          undetermined = storefrontUnlocated;
        }
        // 二樓以上住家估完後，一樓店面另列在最後。
        const sRow = storefrontRow(invisibleStorefront + storefrontInMatrix);
        if (sRow) rows.push(sRow);
        return finish(
          rows,
          undetermined,
          "matrix",
          rec.phantomCells,
          invisible,
          estimatedUnknownUnits,
          {
            inMatrix: storefrontInMatrix,
            unlocated: storefrontUnlocated,
            invisibleResidential,
            invisibleEstimatedUnits,
          },
        );
      }
    }
  } else {
    matrixReason = "尚無銷售表可判定剩餘房型，待查證匯入後估算，不硬估。";
  }

  // 路徑二：無銷售表（或銷售表對不起來）時以總格局分布減已賣估算。
  if (layoutTotalsValid && layoutTotals) {
    const unitsByLabel = new Map<string, number>();
    let ok = true;
    for (const [label, n] of Object.entries(layoutTotals)) {
      const left = n - (soldStats.get(label)?.count ?? 0);
      if (left < 0) ok = false;
      unitsByLabel.set(label, left);
    }
    for (const label of soldStats.keys())
      if (!(label in layoutTotals)) ok = false;
    if (ok) {
      const rows: RemainingRow[] = [...unitsByLabel.entries()]
        .filter(([, units]) => units > 0)
        .sort(([a], [b]) => layoutSort(a, b))
        .map(([label, units]) => {
          const avgWan = layoutAvg(label);
          return {
            label,
            units,
            soldCount: soldStats.get(label)?.count ?? 0,
            avgWan,
            estWan: avgWan != null ? avgWan * units : null,
            // 店面列以已賣店面平均估、不考慮大小；無已賣店面時 avgWan
            // 為 null，預估待查證，不以住家平均估。
            priceBasis: (label === "店面" ? "storefront" : "layout") as
              | "storefront"
              | "layout",
          };
        });
      return finish(rows, 0, "layoutTotals", 0, 0, 0, {
        total: layoutTotals["店面"] ?? storefrontTotal,
        remainingUnits:
          layoutTotals["店面"] != null
            ? Math.max(0, layoutTotals["店面"] - storefrontSold)
            : storefrontRemaining,
      });
    }
  }
  return {
    kind: "unreconciled",
    remaining,
    reason: matrixReason ?? "剩餘房型待查證，不硬估。",
  };
}

/* ---------- 格局分佈（已售/未售）一條總戶數堆疊長條 ----------
   一條＝總戶數，各房型已售段（實色）＋未售段（同色斜紋）相鄰，
   店面另段。房型分類固定 1房/2房/3房/4房(含以上)，四房以上合併
   一類；沒有的房型不顯示圖例/段。已售＝已登錄唯一戶（預售逐筆
   已匯入時同總銷口徑：同戶只計最近一筆未解約；成屋案以全部明細
   唯一戶計），含特殊交易與店面、不受「刪除特殊交易」開關影響；
   未售＝總戶－已售（含已售未登錄），房型優先依總格局分布，其次
   剩餘可賣同欄推定（computeRemaining），成屋案/對不起來時依銷售
   表未登錄格同欄房型＋店面總間數判定。房型不明、銷售表不可見、
   無此戶位置未知而無法判定房型的未售戶另段標「待查證」，不依
   分布硬分到各房型；各段合計與總戶數對帳，差額併入待查證段，
   對不起來（已售超過總戶等）保留實算合計並在 ⓘ 註明。 */
interface LayoutDistRow {
  label: string;
  sold: number;
  unsold: number;
  /** 店面總間數未查證時未售無法判定，圖例標待查證不寫 0。 */
  unsoldPending?: boolean;
}
interface LayoutDistribution {
  /** 總戶數（來源值）；null＝待查證，條以實算合計為準。 */
  total: number | null;
  /** 各段合計（已售＋未售＋待查證），正常時等於 total。 */
  accounted: number;
  soldTotal: number;
  unsoldTotal: number;
  rows: LayoutDistRow[];
  unknownSold: number;
  unknownUnsold: number;
  storefrontTotal: number | null;
  /** 一般事務所總戶數（unitBreakdown.office）；0＝無或未查證，不另段。 */
  officeTotal: number;
}

function computeLayoutDistribution(
  info: ProjInfo,
  transactions: Tx[],
  cells: Cell[],
  slug?: string,
): LayoutDistribution {
  const presale = computePresaleSales(info, transactions);
  const counted =
    presale.kind === "imported" ? presale.counted : uniqueSoldHouseholds(transactions);
  const soldByLabel = new Map<string, number>();
  let unknownSold = 0;
  for (const t of counted) {
    const label = soldLayoutLabel(t, slug);
    if (!label) unknownSold++;
    else soldByLabel.set(label, (soldByLabel.get(label) ?? 0) + 1);
  }
  const soldTotal = counted.length;
  const layoutTotals = new Map<string, number>();
  for (const [label, n] of Object.entries(info.layoutTotals ?? {})) {
    const key = normalizeLayoutLabel(label);
    if (key && Number.isFinite(n)) layoutTotals.set(key, (layoutTotals.get(key) ?? 0) + n);
  }
  const layoutSum = [...layoutTotals.values()].reduce((a, b) => a + b, 0);
  const total = info.totalUnits ?? (layoutSum > 0 ? layoutSum : null);
  const storefrontTotal = storefrontTotalOf(info);
  const unsoldByLabel = new Map<string, number>();
  let unknownUnsold = 0;

  /* 成屋案或剩餘推估對不起來時的未售判定：店面未售＝店面總間數
     －已賣店面（專屬店面欄格已在表內時先認列、其餘自不可見戶
     認列、仍不足再認列其他1F格，與 computeRemaining 同順序）；
     住家未售依銷售表未登錄格同欄房型，無此戶位置未知（phantom）
     時該批未登錄戶房型無法判定、整批列待查證不硬分；不可見住家
     列待查證。 */
  const fallbackFromMatrix = () => {
    const rec = reconcileMatrix(info, cells, counted, transactions);
    const soldStore = soldByLabel.get("店面") ?? 0;
    const storeUnsold =
      storefrontTotal != null ? Math.max(0, storefrontTotal - soldStore) : 0;
    const invisible = rec.invisibleUnits ?? 0;
    let invisibleStore = 0;
    const takenKeys = new Set<string>();
    if (storeUnsold > 0) {
      const columnFloors = new Map<string, Set<number>>();
      for (const c of cells) {
        const key = `${c.building}|${c.unit}`;
        const floors = columnFloors.get(key) ?? new Set<number>();
        floors.add(c.floor);
        columnFloors.set(key, floors);
      }
      const dedicated = new Set(
        [...columnFloors.entries()]
          .filter(([, floors]) => floors.size === 1 && floors.has(1))
          .map(([key]) => key),
      );
      const soldStoreColumns = new Set(
        counted
          .filter((t) => t.category === "storefront")
          .map((t) => `${t.building}|${t.unit}`),
      );
      const candidates = cells
        .filter(
          (c) =>
            c.status === "unregistered" &&
            c.floor === 1 &&
            !rec.firstFloorNonexistentKeys.has(txUnitKey(c)),
        )
        .map((c, i) => ({
          c,
          i,
          rank: dedicated.has(`${c.building}|${c.unit}`)
            ? 0
            : soldStoreColumns.has(`${c.building}|${c.unit}`)
              ? 1
              : columnLayoutLabel(info, counted, slug, c.building, c.unit) == null
                ? 2
                : 3,
        }))
        .sort((a, b) => a.rank - b.rank || a.i - b.i);
      const takenDedicated = candidates
        .filter((x) => x.rank === 0)
        .slice(0, storeUnsold)
        .map((x) => x.c);
      invisibleStore = Math.min(storeUnsold - takenDedicated.length, invisible);
      const needOthers =
        storeUnsold - takenDedicated.length - invisibleStore;
      const takenOthers = candidates
        .filter((x) => x.rank > 0)
        .slice(0, Math.max(0, needOthers))
        .map((x) => x.c);
      for (const c of [...takenDedicated, ...takenOthers])
        takenKeys.add(txUnitKey(c));
    }
    if (storefrontTotal != null && (storefrontTotal > 0 || soldStore > 0))
      unsoldByLabel.set("店面", storeUnsold);
    unknownUnsold += Math.max(0, invisible - invisibleStore);
    const residentialUnreg = cells.filter(
      (c) =>
        c.status === "unregistered" &&
        !rec.firstFloorNonexistentKeys.has(txUnitKey(c)) &&
        !takenKeys.has(txUnitKey(c)),
    );
    const phantomColumns = info.matrixNote?.phantomColumns ?? [];
    if (rec.phantomCells > 0 && phantomColumns.length === 0) {
      // 無此戶位置未知：真實未登錄戶是這批格子中的一部分，
      // 房型無法判定，整批列待查證（如某案戊未登錄3戶）。
      unknownUnsold += Math.max(0, residentialUnreg.length - rec.phantomCells);
    } else {
      for (const c of residentialUnreg) {
        const label = columnLayoutLabel(info, counted, slug, c.building, c.unit);
        if (label && label !== "店面" && label !== "一般事務所")
          unsoldByLabel.set(label, (unsoldByLabel.get(label) ?? 0) + 1);
        else unknownUnsold++;
      }
      if (rec.phantomCells > 0 && phantomColumns.length > 0) {
        const first = phantomColumns[0] ?? "";
        const [pBuilding = first, pUnit = first] = first.includes("|")
          ? first.split("|")
          : [first, first];
        const pLabel = columnLayoutLabel(info, counted, slug, pBuilding, pUnit);
        if (pLabel && (unsoldByLabel.get(pLabel) ?? 0) >= rec.phantomCells)
          unsoldByLabel.set(pLabel, (unsoldByLabel.get(pLabel) ?? 0) - rec.phantomCells);
        else unknownUnsold = Math.max(0, unknownUnsold - rec.phantomCells);
      }
    }
  };

  if (total != null && layoutSum === total && layoutTotals.size > 0 && unknownSold === 0) {
    for (const [label, n] of layoutTotals)
      unsoldByLabel.set(label, Math.max(0, n - (soldByLabel.get(label) ?? 0)));
  } else if (presale.kind === "imported") {
    const remaining = computeRemaining(info, counted, 0, cells, slug);
    if (remaining.kind === "estimated") {
      for (const row of remaining.rows) {
        const label = normalizeLayoutLabel(row.label);
        if (label) unsoldByLabel.set(label, (unsoldByLabel.get(label) ?? 0) + row.units);
        else unknownUnsold += row.units;
      }
      unknownUnsold += remaining.undetermined;
      // 店面全數售出時剩餘列不另列，圖例仍顯示店面段（未售 0）。
      if (storefrontTotal != null && storefrontTotal > 0 && !unsoldByLabel.has("店面"))
        unsoldByLabel.set(
          "店面",
          Math.max(0, storefrontTotal - (soldByLabel.get("店面") ?? 0)),
        );
    } else if (remaining.kind !== "sold_out") {
      fallbackFromMatrix();
    }
  } else {
    fallbackFromMatrix();
  }

  /* 一般事務所另段（如某案丁3戶）：總戶數取 unitBreakdown.office
     （次取 layoutTotals），未售＝總戶－已賣事務所；上方路徑未
     判定時在此補入，對帳差額自待查證段扣減，不混入住家房型。 */
  const officeTotal =
    info.unitBreakdown?.office ?? layoutTotals.get("一般事務所") ?? 0;
  if (officeTotal > 0 && !unsoldByLabel.has("一般事務所"))
    unsoldByLabel.set(
      "一般事務所",
      Math.max(0, officeTotal - (soldByLabel.get("一般事務所") ?? 0)),
    );

  /* 對帳：各段合計須等於總戶數，差額併入待查證段；已售超過
     總戶等口徑不一致時先扣待查證，仍超出保留實算合計。 */
  const knownUnsold = [...unsoldByLabel.values()].reduce((a, b) => a + b, 0);
  if (total != null) {
    const residual = total - soldTotal - knownUnsold - unknownUnsold;
    if (residual > 0) unknownUnsold += residual;
    else if (residual < 0)
      unknownUnsold = Math.max(0, unknownUnsold + residual);
  }
  const rows: LayoutDistRow[] = LAYOUT_ORDER_ALL.filter((label) => {
    const sold = soldByLabel.get(label) ?? 0;
    const unsold = unsoldByLabel.get(label) ?? 0;
    return (
      sold + unsold > 0 ||
      (label === "店面" && (storefrontTotal ?? 0) > 0) ||
      (label === "一般事務所" && officeTotal > 0)
    );
  }).map((label) => ({
    label,
    sold: soldByLabel.get(label) ?? 0,
    unsold: unsoldByLabel.get(label) ?? 0,
    unsoldPending:
      label === "店面" && storefrontTotal == null && (soldByLabel.get(label) ?? 0) > 0
        ? true
        : undefined,
  }));
  const unsoldTotal =
    rows.reduce((a, r) => a + r.unsold, 0) + unknownUnsold;
  return {
    total,
    accounted: soldTotal + unsoldTotal,
    soldTotal,
    unsoldTotal,
    rows,
    unknownSold,
    unknownUnsold,
    storefrontTotal,
    officeTotal,
  };
}

interface LayoutPriceGroup {
  label: string;
  count: number;
  basisCounts: UnitPriceBasisCounts;
  /** 該房型內口徑變更戶數（v1.39.0）：有成交與同戶前一筆計入
   *  成交口徑不同的戶，展開價格說明加註單價不可直接比。 */
  basisChangedCount: number;
  unitMin: number | null;
  unitMax: number | null;
  unitAvg: number | null;
  unitMedian: number | null;
  totalMin: number | null;
  totalMax: number | null;
  totalMedian: number | null;
}

/** 房型固定色（使用者偏好藍／橘／黃）：1房黃（填色＋深色字）、2房藍、
 *  3房橘、4房(含以上)深藍、透天天藍、店面琥珀、一般事務所靛（分類多才用靛）；
 *  gi 第二十一節：不含綠色，2房藍／3房橘為使用者指定；
 *  深淺色模式由 theme.css --layout-* 切換，
 *  未售段同色淡斜紋。圖例％數文字同房型色：已售用深色版
 *  （--layout-*-text）、未售混淡同色系。 */
const LAYOUT_COLORS: Record<string, string> = {
  "1房": "var(--layout-1)",
  "2房": "var(--layout-2)",
  "3房": "var(--layout-3)",
  "4房(含以上)": "var(--layout-4)",
  透天: "var(--layout-townhouse)",
  店面: "var(--layout-store)",
  一般事務所: "var(--layout-office)",
  待查證: "var(--gray-tag)",
};
const LAYOUT_TEXT_COLORS: Record<string, string> = {
  "1房": "var(--layout-1-text)",
  "2房": "var(--layout-2-text)",
  "3房": "var(--layout-3-text)",
  "4房(含以上)": "var(--layout-4-text)",
  透天: "var(--layout-townhouse-text)",
  店面: "var(--layout-store-text)",
  一般事務所: "var(--layout-office-text)",
  待查證: "var(--gray-tag)",
};
/** 未售％數淡色：房型深色混入灰色，同色系但明顯比已售淡。 */
const layoutFadedText = (textColor: string) =>
  `color-mix(in srgb, ${textColor} 58%, var(--dim))`;
const layoutStripes = (color: string) =>
  `repeating-linear-gradient(45deg, color-mix(in srgb, ${color} 34%, var(--surface)) 0px, color-mix(in srgb, ${color} 34%, var(--surface)) 6px, color-mix(in srgb, ${color} 13%, var(--surface)) 6px, color-mix(in srgb, ${color} 13%, var(--surface)) 12px)`;

function LayoutDistributionCard({
  info,
  transactions,
  cells,
  slug,
  priceGroups,
  byBuilding,
  structure,
}: {
  info: ProjInfo;
  transactions: Tx[];
  cells: Cell[];
  slug?: string;
  priceGroups: LayoutPriceGroup[];
  byBuilding: [string, number][];
  structure: BuildingStructure;
}) {
  const dist = useMemo(
    () => computeLayoutDistribution(info, transactions, cells, slug),
    [info, transactions, cells, slug],
  );
  /* 圖例下方各房型價格說明預設收起，點房型列展開/收起（可多列同時開）。 */
  const [expandedLayouts, setExpandedLayouts] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleLayout = (label: string) =>
    setExpandedLayouts((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  /* 各棟／門牌欄／戶別已登錄長清單（v1.16.8 使用者截圖該社區：
     36 個門牌欄彩色文字整段擠滿卡片）：超過 8 欄預設收合成一行
     摘要，展開後照長清單規則搜尋／排序／分頁（預設每頁 10 筆，
     共用 Pagination＋usePaginationAnchor），中性底色格子＋色點，
     不再整段彩色文字。8 欄以內維持一行短列。 */
  const [byBuildingOpen, setByBuildingOpen] = useState(false);
  const [byBuildingQuery, setByBuildingQuery] = useState("");
  const byBuildingSearchRef = useRef<HTMLInputElement>(null);
  const [byBuildingSort, setByBuildingSort] = useState<
    "default" | "count-desc" | "count-asc"
  >("default");
  const [byBuildingPage, setByBuildingPage] = useState(1);
  const [byBuildingPerPage, setByBuildingPerPage] = useState(10);
  const byBuildingBarId = `layout-bybuilding-pagination-${slug ?? "community"}`;
  const {
    capturePageAnchor: captureByBuildingAnchor,
    afterPageChange: afterByBuildingPageChange,
  } = usePaginationAnchor({
    barId: byBuildingBarId,
    page: byBuildingPage,
    perPage: byBuildingPerPage,
  });
  if (dist.accounted === 0) return null;
  const denom = dist.accounted;
  const pct = (n: number) => {
    const v = (n / denom) * 100;
    return `${v >= 99.95 ? "100" : v.toFixed(1)}%`;
  };
  const priceOf = (label: string) => priceGroups.find((g) => g.label === label);
  const unknownTotal = dist.unknownSold + dist.unknownUnsold;
  interface Segment {
    key: string;
    label: string;
    kind: "sold" | "unsold";
    units: number;
    color: string;
  }
  const segments: Segment[] = [];
  for (const row of dist.rows) {
    const color = LAYOUT_COLORS[row.label] ?? "var(--accent)";
    if (row.sold > 0)
      segments.push({ key: `${row.label}-sold`, label: row.label, kind: "sold", units: row.sold, color });
    if (row.unsold > 0)
      segments.push({ key: `${row.label}-unsold`, label: row.label, kind: "unsold", units: row.unsold, color });
  }
  if (dist.unknownSold > 0)
    segments.push({ key: "unknown-sold", label: "待查證", kind: "sold", units: dist.unknownSold, color: LAYOUT_COLORS["待查證"] ?? "var(--gray-tag)" });
  if (dist.unknownUnsold > 0)
    segments.push({ key: "unknown-unsold", label: "待查證", kind: "unsold", units: dist.unknownUnsold, color: LAYOUT_COLORS["待查證"] ?? "var(--gray-tag)" });
  const barLabel = segments
    .map((s) =>
      dist.total != null
        ? `${s.label}${s.kind === "sold" ? "已售" : "未售"} ${s.units} 戶（${pct(s.units)}）`
        : `${s.label}已登錄 ${s.units} 戶`,
    )
    .join("、");
  const detail = (
    <>
      <InfoBlock
        title="怎麼看"
        items={[
          dist.total != null
            ? "一條＝總戶數，實色＝已售（圖例粗體深色）、同色斜紋＝未售（圖例灰色）"
            : "總戶數待查證，一條只計已登錄戶組成，未售待查證不硬算",
          "房型顏色：1房黃、2房藍、3房橘、4房深藍、透天天藍、店面琥珀、一般事務所靛",
          "圖例％數同房型色：已售深色、未售淡同色系",
          "房型固定分1房／2房／3房／4房(含以上)，四房以上合併一類",
          "店面、一般事務所另段；沒有的房型不顯示",
          "圖例比例＝該段戶數 ÷ 總戶數",
        ]}
      />
      <InfoBlock
        title="已售／未售口徑"
        items={[
          "已售＝已登錄唯一戶，同戶多次交易只計一戶、解約排除",
          "未售＝總戶數 − 已售，含已售但尚未登錄的戶數",
          "含特殊交易與店面，不受「刪除特殊交易」開關影響",
          slug === "zhongtai-zhuming"
            ? "房型依戶別欄分類（A7/B7/C7/D7 為2房）"
            : null,
          "未售房型依銷售表同欄已登錄戶房型推定（一致或多數才推）",
          "整欄未賣但房型已知者，依查證標示的房型計",
        ]}
      />
      {unknownTotal > 0 && (
        <InfoBlock
          title="待查證段"
          items={[
            `共 ${unknownTotal} 戶（${pct(unknownTotal)}）：房型不明或銷售表不可見`,
            dist.unknownSold > 0 ? `已售但房型未顯示 ${dist.unknownSold} 戶` : null,
            dist.unknownUnsold > 0
              ? `未售但房型無法判定 ${dist.unknownUnsold} 戶，不依分布硬分到各房型`
              : null,
            "各房型未售為已判定部分，待查證段查證後再歸入",
          ]}
        />
      )}
      <InfoBlock
        title="對帳"
        items={[
          `已售 ${dist.soldTotal} 戶＋未售 ${dist.unsoldTotal} 戶＝${dist.accounted} 戶`,
          dist.total != null && dist.accounted === dist.total
            ? `與總戶數 ${dist.total} 戶對帳吻合`
            : dist.total != null
              ? `與來源總戶數 ${dist.total} 戶差 ${Math.abs(dist.accounted - dist.total)} 戶，口徑待查證`
              : "總戶數待查證，比例以實算合計為準",
          dist.storefrontTotal != null && dist.storefrontTotal > 0
            ? `店面共 ${dist.storefrontTotal} 間，另段顯示`
            : dist.rows.some((r) => r.label === "店面")
              ? "店面總間數待查證，未售間數待查證後顯示"
              : null,
          dist.officeTotal > 0
            ? `一般事務所共 ${dist.officeTotal} 戶，另段顯示`
            : null,
        ]}
      />
      <InfoBlock
        title="各棟／門牌欄已登錄"
        items={[
          "圖例表頭固定已售／未售欄，各房型數字單行右對齊不跳行",
          "超過 8 欄預設收合成一行摘要，點展開看明細",
          "展開後可搜尋、依戶數排序，每頁 10 筆分頁",
          "色點與銷售表欄位顏色一致，名稱與戶數中性底色格子呈現",
        ]}
      />
      <InfoBlock
        title="價格列"
        items={[
          "預設收起，點房型列展開／收起單價與總價統計",
          "圖例下單價／總價依已匯入明細筆數計算",
          "單價口徑依各筆：扣車位／含車位未拆／無車位",
          "各房型展開列附該房型口徑筆數，混含明示",
          "受「刪除特殊交易」開關影響；堆疊條戶數不受影響",
        ]}
      />
    </>
  );
  /* 圖例列排版（v1.16.8 使用者截圖該社區：每列重複寫已售／
     未售，窄欄 flex-wrap 把標籤擠到數字上一行，各列高低不一、
     欄位跳行）：已售／未售改只在表頭寫一次（與數字欄同 grid
     對齊），各列只留「605戶・61.5%」單行 nowrap 右對齊，
     固定欄寬永不換行，跨列％數右緣對齊。長標籤「4房(含以上)」
     顯示縮短為「4房以上」，一般事務所欄寬預留五字；無價格
     說明的列（如店面）箭頭欄保留空欄。 */
  const legendLabels = [
    ...dist.rows.map((r) => r.label),
    ...(unknownTotal > 0 ? ["待查證"] : []),
  ];
  const compactLabel = legendLabels.some((l) => l.length >= 5);
  /* 標籤欄寬依實際最長顯示名：一般事務所五字才需 4.05rem，
     4房以上四字 3.35rem；已售群組通常比未售長，欄寬 1.3:1
     分配，讓「已售 479戶・45.7%」一行放得下不換行。 */
  const legendLabelCol = legendLabels.includes("一般事務所")
    ? "4.05rem"
    : compactLabel
      ? "3.35rem"
      : "3.1rem";
  const legendCols = `1.5rem ${legendLabelCol} minmax(0,1.3fr) auto minmax(0,1fr) 1rem`;
  const legendNumStyle: CSSProperties = {
    fontSize: "clamp(11px, 3.1vw, 12.5px)",
  };
  const legendLabelStyle: CSSProperties = {
    fontSize: compactLabel
      ? "clamp(11.5px, 3.2vw, 12.5px)"
      : "clamp(12.5px, 3.6vw, 14px)",
  };
  const legendRow = (
    label: string,
    sold: number,
    unsold: number,
    unsoldPending?: boolean,
  ) => {
    const color = LAYOUT_COLORS[label] ?? "var(--accent)";
    const textColor = LAYOUT_TEXT_COLORS[label] ?? "var(--accent)";
    const price = priceOf(label);
    const priceDetail = price != null && price.unitMin != null ? price : null;
    const hasPrice = priceDetail != null;
    const expanded = expandedLayouts.has(label);
    /* 已售粗體深色（對應實色段）、未售灰色淡字（對應斜紋段）；
       ％數用該房型顏色：已售深色、未售淡同色系 */
    const rowCells = (
      <>
        <span
          aria-hidden
          className="flex h-3.5 w-6 shrink-0 overflow-hidden rounded-[4px]"
        >
          <span className="h-full w-1/2" style={{ background: color }} />
          <span className="h-full w-1/2" style={{ background: layoutStripes(color) }} />
        </span>
        <span
          className="min-w-0 whitespace-nowrap font-semibold"
          style={legendLabelStyle}
        >
          {displayLayoutLabel(label)}
        </span>
        <span
          className="tnum min-w-0 whitespace-nowrap text-right font-bold text-[var(--text)]"
          style={legendNumStyle}
        >
          {dist.total != null ? (
            <>
              {sold}戶・<span style={{ color: textColor }}>{pct(sold)}</span>
            </>
          ) : (
            <>{sold}戶</>
          )}
        </span>
        <span
          aria-hidden
          className="text-center text-[var(--border)]"
          style={legendNumStyle}
        >
          |
        </span>
        {unsoldPending ? (
          <span
            className="tnum min-w-0 whitespace-nowrap text-right text-[var(--dim)]"
            style={legendNumStyle}
          >
            待查證
          </span>
        ) : (
          <span
            className="tnum min-w-0 whitespace-nowrap text-right font-semibold text-[var(--dim)]"
            style={legendNumStyle}
          >
            {unsold}戶・
            <span style={{ color: layoutFadedText(textColor) }}>
              {pct(unsold)}
            </span>
          </span>
        )}
        {hasPrice ? (
          <svg
            aria-hidden
            className="layout-chevron h-4 w-4 shrink-0 justify-self-end text-[var(--dim)]"
            style={{ transform: expanded ? "rotate(180deg)" : undefined }}
            viewBox="0 0 24 24"
            fill="none"
          >
            <path
              d="m6 9.5 6 6 6-6"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <span aria-hidden className="h-4 w-4" />
        )}
      </>
    );
    const rowClassName =
      "grid w-full min-w-0 items-center py-[5px] text-left";
    const rowStyle: CSSProperties = {
      gridTemplateColumns: legendCols,
      columnGap: "6px",
    };
    return (
      <Fragment key={label}>
        {hasPrice ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              dist.total != null
                ? `${displayLayoutLabel(label)}已售 ${sold} 戶（${pct(sold)}）、未售 ${unsoldPending ? "待查證" : `${unsold} 戶（${pct(unsold)}）`}，價格說明`
                : `${displayLayoutLabel(label)}已登錄 ${sold} 戶、未售待查證，價格說明`
            }
            onClick={() => toggleLayout(label)}
            className={`pressable ${rowClassName} rounded-lg hover:bg-transparent active:bg-transparent`}
            style={rowStyle}
          >
            {rowCells}
          </button>
        ) : (
          <div className={rowClassName} style={rowStyle}>
            {rowCells}
          </div>
        )}
        {priceDetail && (
          <div
            aria-hidden={!expanded}
            className="layout-detail w-full"
            style={{
              gridTemplateRows: expanded ? "1fr" : "0fr",
              opacity: expanded ? 1 : 0,
              visibility: expanded ? "visible" : "hidden",
            }}
          >
            <div>
              <p className="tnum mt-0.5 pl-8 pr-5 text-xs leading-relaxed text-[var(--dim)]">
                單價 {fmt(priceDetail.unitMin)}–{fmt(priceDetail.unitMax)} 萬/坪・平均 {fmt(priceDetail.unitAvg)}・中位{" "}
                {fmt(priceDetail.unitMedian)}（{unitPriceBasisCountsText(priceDetail.basisCounts)}）；總價 {fmtInt(priceDetail.totalMin)}–{fmtInt(priceDetail.totalMax)} 萬，中位{" "}
                {fmtInt(priceDetail.totalMedian)} 萬
                {priceDetail.basisChangedCount > 0 && (
                  <span style={{ color: "var(--yellow-tag)" }}>
                    ；⚠ 口徑變更 {priceDetail.basisChangedCount}{" "}
                    戶：有成交與同戶前一筆單價口徑不同（如前筆扣車位→本筆含車位未拆），單價不可直接比，總價不受影響
                  </span>
                )}
              </p>
            </div>
          </div>
        )}
      </Fragment>
    );
  };
  const byBuildingTitle =
    structure === "multi"
      ? "各棟已登錄"
      : byBuilding.some(([b]) => b.endsWith("號"))
        ? "各門牌欄已登錄"
        : "各戶別已登錄";
  const byBuildingUnit =
    structure === "multi" ? "棟" : byBuildingTitle.includes("門牌") ? "欄" : "戶別";
  const byBuildingTotal = byBuilding.reduce((sum, [, n]) => sum + n, 0);
  const byBuildingLong = byBuilding.length > 8;
  const byBuildingFiltered = byBuilding
    .filter(([b]) =>
      groupLabel(b, structure)
        .toLowerCase()
        .includes(byBuildingQuery.trim().toLowerCase()),
    )
    .slice()
    .sort((a, b) =>
      byBuildingSort === "count-desc"
        ? b[1] - a[1]
        : byBuildingSort === "count-asc"
          ? a[1] - b[1]
          : 0,
    );
  const byBuildingTotalPages =
    byBuildingPerPage === 0
      ? 1
      : Math.max(1, Math.ceil(byBuildingFiltered.length / byBuildingPerPage));
  const byBuildingSafePage = Math.min(byBuildingPage, byBuildingTotalPages);
  const byBuildingPageRows =
    byBuildingPerPage === 0
      ? byBuildingFiltered
      : byBuildingFiltered.slice(
          (byBuildingSafePage - 1) * byBuildingPerPage,
          byBuildingSafePage * byBuildingPerPage,
        );
  return (
    <section aria-label="格局分佈（已售/未售）" className="mt-2 rounded-2xl bg-[var(--surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-base font-bold">格局分佈（已售/未售）</h4>
        <span className="flex shrink-0 items-center gap-1">
          <span className="tnum whitespace-nowrap text-sm font-bold">
            {dist.total != null
              ? `總計 ${dist.total} 戶`
              : `已登錄 ${dist.soldTotal} 戶・總戶待查證`}
          </span>
          <InfoPopover label="格局分佈">{detail}</InfoPopover>
        </span>
      </div>
      <p className="tnum mt-1 text-xs">
        {dist.total != null ? (
          <>
            <span className="font-bold text-[var(--text)]">
              已售 {dist.soldTotal} 戶（{pct(dist.soldTotal)}）
            </span>
            <span className="text-[var(--dim)]">
              ・未售 {dist.unsoldTotal} 戶（{pct(dist.unsoldTotal)}）
            </span>
          </>
        ) : (
          <>
            <span className="font-bold text-[var(--text)]">
              已售 {dist.soldTotal} 戶
            </span>
            <span className="text-[var(--dim)]">・未售待查證（總戶數未知，不硬算）</span>
          </>
        )}
      </p>
      <div
        role="img"
        aria-label={
          dist.total != null
            ? `總戶數 ${dist.total} 戶：${barLabel}`
            : `已登錄 ${dist.soldTotal} 戶，總戶待查證：${barLabel}`
        }
        className="mt-2.5 flex h-8 w-full gap-[2px]"
      >
        {segments.map((s, i) => (
          <div
            key={s.key}
            title={`${s.label}${s.kind === "sold" ? "已售" : "未售"} ${s.units} 戶（${pct(s.units)}）`}
            className={`flex min-w-0 items-center justify-center overflow-hidden ${
              i === 0 ? "rounded-l-[10px]" : ""
            } ${i === segments.length - 1 ? "rounded-r-[10px]" : ""}`}
            style={{
              flex: `${s.units} 1 0%`,
              minWidth: 3,
              background: s.kind === "sold" ? s.color : layoutStripes(s.color),
            }}
          >
            {s.units / denom >= 0.065 && (
              <span
                aria-hidden
                className={`tnum px-0.5 text-[11px] leading-none ${
                  s.kind === "sold" ? "font-bold" : "font-semibold"
                }`}
                style={{
                  // 黃／琥珀填色（1房、店面）段內戶數用深色字，其餘實色段白字
                  color:
                    s.kind !== "sold"
                      ? "var(--dim)"
                      : s.label === "1房" || s.label === "店面"
                        ? "#4a3200"
                        : "#fff",
                }}
              >
                {s.units}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-col">
        {/* 表頭與各列同 grid 欄寬：已售／未售只寫一次，數字欄固定不跳行 */}
        <div
          aria-hidden
          className="grid w-full min-w-0 items-center border-b border-[var(--border)] pb-1 text-[11px] font-semibold text-[var(--dim)]"
          style={{ gridTemplateColumns: legendCols, columnGap: "6px" }}
        >
          <span />
          <span>房型</span>
          <span className="text-right">已售</span>
          <span className="text-center text-[var(--border)]">|</span>
          <span className="text-right">未售</span>
          <span />
        </div>
        {dist.rows.map((row) =>
          legendRow(
            row.label,
            row.sold,
            row.unsold,
            row.unsoldPending || dist.total == null,
          ),
        )}
        {unknownTotal > 0 && legendRow("待查證", dist.unknownSold, dist.unknownUnsold)}
      </div>
      {byBuilding.length > 0 &&
        (byBuildingLong ? (
          <div className="mt-3">
            <button
              type="button"
              aria-expanded={byBuildingOpen}
              aria-label={`${byBuildingTitle}，共 ${byBuilding.length} ${byBuildingUnit}、${byBuildingTotal} 戶，${byBuildingOpen ? "收合" : "展開"}`}
              onClick={() => setByBuildingOpen((v) => !v)}
              className="pressable flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-left"
            >
              <span className="min-w-0 text-[13px]">
                <span className="font-bold">{byBuildingTitle}</span>
                <span className="tnum text-[var(--dim)]">
                  {" "}
                  {byBuilding.length} {byBuildingUnit}・共 {byBuildingTotal} 戶
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-[var(--accent)]">
                {byBuildingOpen ? "收合" : "展開"}
                <svg
                  aria-hidden
                  className="layout-chevron h-4 w-4"
                  style={{
                    transform: byBuildingOpen ? "rotate(180deg)" : undefined,
                  }}
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path
                    d="m6 9.5 6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </button>
            <div
              aria-hidden={!byBuildingOpen}
              className="layout-detail w-full"
              style={{
                gridTemplateRows: byBuildingOpen ? "1fr" : "0fr",
                opacity: byBuildingOpen ? 1 : 0,
                visibility: byBuildingOpen ? "visible" : "hidden",
              }}
            >
              <div>
                <div className="flex items-center gap-2 pt-2.5">
                  <span className="relative min-w-0 flex-1">
                    <input
                      ref={byBuildingSearchRef}
                      type="text"
                      inputMode="search"
                      autoComplete="off"
                      aria-label={`搜尋${byBuildingTitle}`}
                      placeholder="搜尋門牌／戶別"
                      value={byBuildingQuery}
                      onChange={(e) => {
                        setByBuildingQuery(e.target.value);
                        setByBuildingPage(1);
                      }}
                      className="h-9 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-3 pr-10 text-sm outline-none"
                    />
                    {byBuildingQuery && (
                      <SearchClearButton
                        ariaLabel="清除門牌戶別搜尋"
                        onClear={() => {
                          setByBuildingQuery("");
                          setByBuildingPage(1);
                        }}
                        inputRef={byBuildingSearchRef}
                      />
                    )}
                  </span>
                  <select
                    aria-label={`${byBuildingTitle}排序`}
                    value={byBuildingSort}
                    onChange={(e) => {
                      setByBuildingSort(
                        e.target.value as "default" | "count-desc" | "count-asc",
                      );
                      setByBuildingPage(1);
                    }}
                    className="h-9 shrink-0 rounded-full bg-[var(--surface2)] px-2 text-sm font-medium"
                  >
                    <option value="default">原順序</option>
                    <option value="count-desc">戶數多→少</option>
                    <option value="count-asc">戶數少→多</option>
                  </select>
                </div>
                {byBuildingPageRows.length > 0 ? (
                  <ul className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {byBuildingPageRows.map(([b, n]) => (
                      <li
                        key={b}
                        className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg bg-[var(--surface2)] px-2.5 py-2"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden
                            className="export-badge h-2 w-2 shrink-0 rounded-full"
                            style={{ background: buildingColor(b) }}
                          />
                          <span className="truncate text-[13px] font-semibold">
                            {groupLabel(b, structure)}
                          </span>
                        </span>
                        <span className="tnum shrink-0 text-[13px] font-bold">
                          {n}戶
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[13px] text-[var(--dim)]">
                    沒有符合「{byBuildingQuery.trim()}」的{byBuildingUnit}。
                  </p>
                )}
                {byBuildingFiltered.length > 0 && (
                  <PaginationBar
                    barId={byBuildingBarId}
                    page={byBuildingSafePage}
                    totalPages={byBuildingTotalPages}
                    total={byBuildingFiltered.length}
                    perPage={byBuildingPerPage}
                    onPage={(p) => {
                      setByBuildingPage(p);
                      afterByBuildingPageChange();
                    }}
                    onPerPage={(n) => {
                      setByBuildingPerPage(n);
                      setByBuildingPage(1);
                      afterByBuildingPageChange();
                    }}
                    onCaptureAnchor={captureByBuildingAnchor}
                  />
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="tnum mt-3 text-xs leading-relaxed text-[var(--dim)]">
            {byBuildingTitle}：
            {byBuilding.map(([b, n], i) => (
              <Fragment key={b}>
                {i > 0 && "・"}
                <span className="font-bold" style={{ color: buildingColor(b) }}>
                  {groupLabel(b, structure)}
                </span>{" "}
                {n}
              </Fragment>
            ))}{" "}
            戶
          </p>
        ))}
      <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
        已售＝已登錄唯一戶，未售含已售未登錄
        {unknownTotal > 0 ? "；灰段待查證" : ""}
      </p>
    </section>
  );
}

function PresaleSalesCard({
  info,
  transactions,
  cells,
  slug,
}: {
  info: ProjInfo;
  transactions: Tx[];
  cells: Cell[];
  slug?: string;
}) {
  const result = useMemo(
    () => computePresaleSales(info, transactions),
    [info, transactions],
  );
  const remaining = useMemo(
    () =>
      result.kind === "imported"
        ? computeRemaining(info, result.counted, result.totalWan, cells, slug)
        : null,
    [info, result, cells, slug],
  );
  /* 一樓住家與店面並存（如某案乙1F住家24戶＋店面8間）與一樓只有
     店面（如某案甲、某案戊1F住家欄位格為無此戶）口徑不同，ⓘ
     說明分開寫；以對帳結果判定實際計入的1F住家格，被判無此戶
     者不算並存。 */
  const hasFirstFloorResidential = (() => {
    const rec = reconcileMatrix(
      info,
      cells,
      result.kind === "imported" ? result.counted : null,
      transactions,
    );
    return cells.some(
      (c) =>
        c.floor === 1 &&
        c.status !== "nonexistent" &&
        !rec.firstFloorNonexistentKeys.has(`${c.building}|${c.unit}|${c.floor}`) &&
        cells.some(
          (x) => x.building === c.building && x.unit === c.unit && x.floor > 1,
        ),
    );
  })();
  const pill =
    result.kind === "imported"
      ? { text: "依已匯入逐筆計算", style: { background: "var(--success-bg)", color: "var(--success)" } }
      : result.kind === "first_estimate"
        ? { text: "非預售總銷", style: { background: "var(--orange-bg)", color: "var(--orange)" } }
        : result.kind === "not_imported"
        ? { text: "預售逐筆未匯入", style: { background: "var(--orange-bg)", color: "var(--orange)" } }
        : { text: "待查證", style: { background: "var(--gray-bg)", color: "var(--gray-tag)" } };
  const detail =
    result.kind === "imported" ? (
      <>
        {remaining?.kind === "unreconciled" && (
          <InfoBlock
            title="待查證"
            items={[`房型與預估全部賣完總銷：${remaining.reason}`]}
          />
        )}
        {remaining && remaining.kind !== "unreconciled" && (
          <InfoBlock
            title="剩餘怎麼算"
            items={[
              `剩餘＝總戶數${info.totalUnits != null ? ` ${info.totalUnits} 戶` : ""} − 已賣唯一戶 ${result.countedUnits} 戶`,
              "解約戶回到可賣，含在剩餘內",
              remaining.kind === "estimated" && remaining.basis === "layoutTotals"
                ? "各房型剩餘＝總格局分布 − 各房型已賣"
                : remaining.kind === "estimated"
                  ? "未登錄格房型＝同欄已登錄戶房型（一致或多數才推）"
                  : null,
              remaining.kind === "estimated"
                ? remaining.basis === "layoutTotals"
                  ? "預估金額＝剩餘戶數 × 該房型已賣平均總價"
                  : "預估優先用同欄同房型已賣平均，無資料才用同房型平均"
                : null,
              remaining.kind === "estimated" &&
              remaining.rows.some((r) => r.priceBasis === "distribution")
                ? "整欄無已登錄／無多數房型：列「房型未定」，依已知欄分布推估"
                : null,
              "住家已賣平均含特殊交易、排除解約（店面另計）",
              "實際價依樓層、戶別、車位而異，預估僅供參考",
            ]}
          />
        )}
        {remaining?.kind === "estimated" &&
          ((remaining.storefrontTotal ?? 0) > 0 || remaining.storefrontSold > 0) && (
            <InfoBlock
              title="一樓店面（另列）"
              items={[
                remaining.storefrontTotal != null && remaining.storefrontTotal > 0
                  ? `共 ${remaining.storefrontTotal} 間，已賣 ${remaining.storefrontSold} 間，剩 ${remaining.storefrontRemaining ?? "待查證"} 間`
                  : `已賣 ${remaining.storefrontSold} 間，總間數待查證`,
                remaining.storefrontTotal != null &&
                remaining.storefrontTotal > 0 &&
                remaining.storefrontRemaining === 0
                  ? "已全數售出，不另估"
                  : remaining.storefrontSold > 0 &&
                      (remaining.storefrontRemaining ?? 0) > 0
                    ? "每間以已賣店面平均總價估，不看大小"
                    : remaining.storefrontSold === 0 &&
                        (remaining.storefrontRemaining ?? 0) > 0
                      ? "尚無已賣店面參考，店面預估待查證"
                      : null,
                hasFirstFloorResidential
                  ? "一樓住家照同欄房型估，店面另列"
                  : "一樓只算店面，住家欄位格＝無此戶，不算剩餘",
                "店面不混入住家房型平均",
                remaining.storefrontInMatrix > 0
                  ? `店面 ${remaining.storefrontInMatrix} 間認列在銷售表1F店面欄`
                  : null,
                remaining.storefrontUnlocated > 0
                  ? `店面 ${remaining.storefrontUnlocated} 間位置待查證，未計入預估`
                  : null,
                remaining.storefrontTotal == null
                  ? "剩餘店面待總間數查證後另列估算"
                  : null,
              ]}
            />
          )}
        {remaining?.kind === "estimated" &&
          (remaining.invisibleUnits > 0 || remaining.phantomCells > 0) && (
            <InfoBlock
              title="不可見與無此戶"
              items={[
                remaining.invisibleEstimatedUnits > 0
                  ? `不可見住家 ${remaining.invisibleResidential} 戶：不在銷售表內，依已知欄分布推估，位置與房型待查證`
                  : remaining.invisibleResidential > 0
                    ? `不可見住家 ${remaining.invisibleResidential} 戶：房型無法判定，待查證不硬估`
                    : remaining.invisibleUnits > 0
                      ? "不可見戶已認列為一樓店面，另列估算"
                      : null,
                remaining.invisibleResidential > 0 &&
                remaining.invisibleEstimatedUnits === 0 &&
                remaining.storefrontTotal == null &&
                remaining.storefrontSold === 0
                  ? "不可見戶是否含一樓店面，待查證"
                  : null,
                remaining.phantomCells > 0
                  ? `無此戶 ${remaining.phantomCells} 格：已自未登錄戶數扣減，總剩餘不變，位置待查證`
                  : null,
              ]}
            />
          )}
        <InfoBlock
          title="總銷口徑"
          items={[
            "每戶只計一筆：同戶多次預售計最近一筆未解約",
            "解約排除，成屋期轉手不計",
            `含特殊交易${result.specialCounted > 0 ? ` ${result.specialCounted} 戶` : ""}（透天／店面／特殊關係），不受「刪除特殊交易」開關影響`,
            result.multiTxUnits > 0
              ? `同戶多次預售 ${result.multiTxUnits} 戶，只計最近一筆`
              : null,
            result.cancelledResoldUnits > 0
              ? `解約後重售 ${result.cancelledResoldUnits} 戶，以重售價計`
              : null,
            result.dupCount > 0 ? `疑重複 ${result.dupCount} 筆，不計入` : null,
          ]}
        />
        {(result.incomplete || result.sourceGap) && (
          <InfoBlock
            title="待複核"
            items={[
              result.incomplete
                ? `明細已匯入 ${result.incomplete.imported}／${result.incomplete.registered} 筆，總額依已匯入計算`
                : null,
              result.sourceGap
                ? `來源最高 ${result.sourceGap.sourceMax} 筆，與已匯入差 ${result.sourceGap.sourceMax - result.sourceGap.imported} 筆，未計入總額`
                : null,
              "剩餘戶數可能再調整",
            ]}
          />
        )}
      </>
    ) : result.kind === "first_estimate" ? (
      <>
        <InfoBlock
          title="為什麼是估計"
          items={[
            "各來源皆無預售期資料（舊案，預售申報制前）",
            "改以每戶最早一筆成交（成屋首登）總價加總估計",
            "非預售總銷：首登是成屋期價格，與預售價不同",
          ]}
        />
        <InfoBlock
          title="估計口徑"
          items={[
            `計入 ${result.countedUnits} 戶${info.totalUnits != null ? `／總戶數 ${info.totalUnits} 戶` : ""}，每戶只計最早一筆，後續轉手不重複計`,
            info.totalUnits != null && result.countedUnits < info.totalUnits
              ? `未登錄 ${info.totalUnits - result.countedUnits} 戶未計入，全社區首登總額會更高`
              : null,
            `含店面、事務所與特殊交易${result.specialCounted > 0 ? ` ${result.specialCounted} 戶（店面 ${result.storefrontCounted} 間）` : ""}，不受「刪除特殊交易」開關影響`,
            result.cancelledUnits > 0
              ? `只有解約紀錄的 ${result.cancelledUnits} 戶不計入`
              : "解約筆不計，改取該戶最早一筆未解約成交",
            result.parkingOnlyCount > 0
              ? `車位單獨交易 ${result.parkingOnlyCount} 筆不是一戶，不計入`
              : null,
            result.dupCount > 0 ? `疑重複 ${result.dupCount} 筆，不計入` : null,
          ]}
        />
      </>
    ) : result.kind === "not_imported" ? (
      <>
        <InfoBlock
          title="目前狀態"
          items={[
            "已匯入的是成屋期明細，不冒充預售總銷",
            "剩餘可賣與預估全部賣完：待預售逐筆匯入後估算",
          ]}
        />
        <InfoBlock
          title="匯入後口徑"
          items={[
            "按右上角 … 選單更新社區資料，查證匯入預售逐筆",
            "每戶只計預售該筆，不重複計成屋期",
            "含特殊交易，不受「刪除特殊交易」開關影響",
          ]}
        />
      </>
    ) : (
      <InfoBlock
        title="口徑"
        items={[
          "查證匯入預售逐筆後，加總每戶總價、排除解約",
          "每戶只計預售該筆，不重複計成屋期",
          "含特殊交易，不受「刪除特殊交易」開關影響",
          "剩餘可賣與預估全部賣完，待匯入後估算",
        ]}
      />
    );
  return (
    <section
      aria-label={result.kind === "first_estimate" ? "首登總價加總（估），非預售總銷" : "預售總銷金額"}
      className="mt-3 rounded-2xl bg-[var(--surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">
          {result.kind === "first_estimate" ? "首登總價加總（估）" : "預售總銷金額"}
        </h3>
        <span className="flex shrink-0 items-center gap-1">
          <span
            className="whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
            style={pill.style}
          >
            {pill.text}
          </span>
          <InfoPopover label={result.kind === "first_estimate" ? "首登總價加總估計" : "預售總銷"}>{detail}</InfoPopover>
        </span>
      </div>
      {result.kind === "imported" ? (
        <>
          <p className="tnum mt-2 text-[28px] font-extrabold leading-tight">
            {fmtYiWan(result.totalWan)}
          </p>
          <p className="tnum mt-0.5 text-xs text-[var(--dim)]">
            合計 {fmtInt(result.totalWan)} 萬元
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">計入戶數</p>
              <p className="tnum mt-0.5 text-base font-bold">
                {result.countedUnits}
                <span className="ml-0.5 text-[11px] font-medium text-[var(--dim)]">戶</span>
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">排除解約</p>
              <p className="tnum mt-0.5 text-base font-bold">
                {result.cancelledUnits}
                <span className="ml-0.5 text-[11px] font-medium text-[var(--dim)]">戶</span>
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">成交期間</p>
              <p className="tnum mt-0.5 break-words text-[13px] font-bold leading-snug">
                {result.periodStart && result.periodEnd
                  ? result.periodStart === result.periodEnd
                    ? rocToAd(result.periodStart)
                    : `${rocToAd(result.periodStart)}–${rocToAd(result.periodEnd)}`
                  : "—"}
              </p>
            </div>
          </div>
          {remaining && (
            <div className="mt-4 border-t border-[var(--border)] pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-sm font-bold">剩餘可賣</h4>
                <p className="tnum whitespace-nowrap text-sm font-bold">
                  {remaining.kind === "sold_out"
                    ? "已全部賣完"
                    : remaining.kind === "unknown_total"
                      ? "總戶數待查證"
                      : `${remaining.remaining} 戶`}
                </p>
              </div>
              {remaining.kind === "estimated" && (
                <>
                  <div className="mt-3 flex items-baseline justify-between gap-x-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-medium text-[var(--dim)]">
                    <span>房型・戶數</span>
                    <span>預估金額</span>
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {remaining.rows.map((r) => {
                      /* 房型未定細項顯示值：推估間數取一位小數、小計取整數萬，
                         最後一列以總數扣減前列顯示值，合計與未定推估一致。 */
                      const bd = r.breakdown ?? [];
                      const bdUnits = bd.map((b, i) =>
                        i < bd.length - 1
                          ? Math.round(b.units * 10) / 10
                          : Math.round(
                              (r.units -
                                bd
                                  .slice(0, -1)
                                  .reduce(
                                    (a, x) => a + Math.round(x.units * 10) / 10,
                                    0,
                                  )) *
                                10,
                            ) / 10,
                      );
                      const bdEst = bd.map((b, i) =>
                        i < bd.length - 1 || r.estWan == null
                          ? Math.round(b.estWan)
                          : Math.round(r.estWan) -
                            bd
                              .slice(0, -1)
                              .reduce((a, x) => a + Math.round(x.estWan), 0),
                      );
                      return (
                        <div key={`${r.label}-${r.priceBasis}`} className="py-2.5">
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-sm">
                            <span className="flex min-w-0 items-baseline gap-x-2">
                              <span className="whitespace-nowrap font-semibold">
                                {r.priceBasis === "storefront" ? "1樓店面" : r.label}
                              </span>
                              <span className="tnum whitespace-nowrap">
                                {r.units} {r.priceBasis === "storefront" ? "間" : "戶"}
                              </span>
                            </span>
                            {r.estWan != null ? (
                              <span className="tnum whitespace-nowrap text-right font-bold">
                                {fmtInt(r.estWan)} 萬
                              </span>
                            ) : (
                              <span className="whitespace-nowrap text-right font-semibold text-[var(--orange)]">
                                待查證
                              </span>
                            )}
                          </div>
                          <p className="tnum mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                            {r.priceBasis === "storefront"
                            ? r.avgWan == null
                              ? "尚無已賣店面可參考"
                              : `已賣店面 ${r.soldCount} 間平均 ${fmtInt(r.avgWan)} 萬/間`
                            : r.avgWan == null
                              ? "尚無已賣平均"
                              : r.priceBasis === "column"
                                ? `同欄已賣平均約 ${fmtInt(r.avgWan)} 萬/戶`
                                : r.priceBasis === "distribution"
                                  ? `依已知欄位分布推估約 ${fmtInt(r.avgWan)} 萬/戶`
                                  : r.priceBasis === "invisible_distribution"
                                    ? `不在銷售表內，依分布推估約 ${fmtInt(r.avgWan)} 萬/戶`
                                    : r.priceBasis === "mixed"
                                    ? `同欄／同房型已賣平均約 ${fmtInt(r.avgWan)} 萬/戶`
                                    : `已賣 ${r.soldCount} 戶平均 ${fmtInt(r.avgWan)} 萬/戶`}
                          </p>
                          {bd.map((b, i) => (
                            <div
                              key={b.label}
                              className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 pl-3 text-xs text-[var(--dim)]"
                            >
                              <span className="tnum min-w-0 leading-relaxed">
                                推估{b.label}約{bdUnits[i]}間 × 平均
                                {fmtInt(b.avgWan)}萬
                              </span>
                              <span className="tnum whitespace-nowrap text-right">
                                ＝ {fmtInt(bdEst[i])} 萬
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    {remaining.undetermined > 0 && (
                      <div className="py-2.5">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-sm">
                          <span className="flex min-w-0 items-baseline gap-x-2">
                            <span className="whitespace-nowrap font-semibold">
                              {remaining.undetermined ===
                            remaining.invisibleResidential &&
                          remaining.storefrontUnlocated === 0
                            ? "銷售表不可見"
                            : "房型待查證"}
                            </span>
                            <span className="tnum whitespace-nowrap">
                              {remaining.undetermined} 戶
                            </span>
                          </span>
                          <span className="whitespace-nowrap text-right font-semibold text-[var(--orange)]">
                            不硬估
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                          {remaining.storefrontUnlocated > 0
                            ? `含店面 ${remaining.storefrontUnlocated} 間位置待查證${
                                remaining.invisibleResidential > 0
                                  ? "，其餘不在銷售表內、房型無法判定"
                                  : ""
                              }`
                            : remaining.undetermined ===
                                remaining.invisibleResidential
                              ? "不在銷售表內，房型無法判定"
                              : "銷售表不可見或欄位房型無法判定"}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="border-t border-[var(--border)] pt-3">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                      <span className="text-sm font-bold leading-snug">
                        預估全部賣完總銷
                      </span>
                      {remaining.selloutEstWan != null ? (
                        <span className="tnum whitespace-nowrap text-right text-lg font-extrabold">
                          {fmtYiWan(remaining.selloutEstWan)}
                        </span>
                      ) : (
                        <span className="whitespace-nowrap text-right text-base font-bold text-[var(--orange)]">
                          待查證
                        </span>
                      )}
                    </div>
                    {remaining.selloutEstWan != null ? (
                      <p className="tnum mt-1 text-xs leading-relaxed text-[var(--dim)]">
                        合計 {fmtInt(remaining.selloutEstWan)} 萬元
                        {remaining.selloutExcludedStorefrontUnits > 0
                          ? `（不含1樓店面 ${remaining.selloutExcludedStorefrontUnits} 間，店面尚無已賣參考、待查證）`
                          : ""}
                      </p>
                    ) : (
                      <p className="tnum mt-1 text-xs leading-relaxed text-[var(--dim)]">
                        可估部分預估剩餘 {fmtInt(remaining.partialEstWan)} 萬
                      </p>
                    )}
                  </div>
                </>
              )}
              {remaining.kind === "unreconciled" && (
                <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--orange)" }}>
                  房型與預估全部賣完總銷待查證，原因見 ⓘ
                </p>
              )}
              {remaining.kind === "unknown_total" && (
                <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                  總戶數待查證，不硬估，口徑見 ⓘ
                </p>
              )}

            </div>
          )}
          <p className="mt-3 text-xs text-[var(--dim)]">
            含特殊交易、排除解約；預估僅供參考，口徑見 ⓘ
          </p>
        </>
      ) : result.kind === "first_estimate" ? (
        <>
          <p className="tnum mt-2 text-[28px] font-extrabold leading-tight">
            {fmtYiWan(result.totalWan)}
          </p>
          <p className="tnum mt-0.5 text-xs text-[var(--dim)]">
            合計 {fmtInt(result.totalWan)} 萬元
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">計入戶數</p>
              <p className="tnum mt-0.5 text-base font-bold">
                {result.countedUnits}
                <span className="ml-0.5 text-[11px] font-medium text-[var(--dim)]">戶</span>
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">總戶數</p>
              <p className="tnum mt-0.5 text-base font-bold">
                {info.totalUnits ?? "—"}
                {info.totalUnits != null && (
                  <span className="ml-0.5 text-[11px] font-medium text-[var(--dim)]">戶</span>
                )}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dim)]">首登期間</p>
              <p className="tnum mt-0.5 break-words text-[13px] font-bold leading-snug">
                {result.periodStart && result.periodEnd
                  ? result.periodStart === result.periodEnd
                    ? rocToAd(result.periodStart)
                    : `${rocToAd(result.periodStart)}–${rocToAd(result.periodEnd)}`
                  : "—"}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
            非預售總銷・成屋首登價估計；含店面與特殊交易
            {info.totalUnits != null && result.countedUnits < info.totalUnits
              ? `，未登錄 ${info.totalUnits - result.countedUnits} 戶未計入`
              : ""}
            ，口徑見 ⓘ
          </p>
        </>
      ) : result.kind === "not_imported" ? (
        <>
          <p className="mt-2 text-lg font-bold leading-snug" style={{ color: "var(--orange)" }}>
            預售逐筆未匯入，待按更新查證
          </p>
          <p className="tnum mt-1 text-sm text-[var(--dim)]">
            {result.knownCount != null
              ? `已知預售 ${result.knownCount} 筆（來源彙總），逐筆總價尚未匯入，無法加總。`
              : "預售筆數待查證，逐筆總價尚未匯入，無法加總。"}
          </p>
          <p className="mt-3 text-xs text-[var(--dim)]">匯入後顯示總銷與剩餘預估，口徑見 ⓘ</p>
        </>
      ) : (
        <>
          <p className="mt-2 text-lg font-bold leading-snug text-[var(--dim)]">
            待查證匯入後統計
          </p>
          <p className="mt-3 text-xs text-[var(--dim)]">匯入後顯示總銷與剩餘預估，口徑見 ⓘ</p>
        </>
      )}
    </section>
  );
}

/* ---------- 多條件排序拖曳共用 template（v1.12.48 使用者要求，
   v1.12.49 修拖曳 lag） ----------
   明細排序面板（直向列）與比較表條件列（橫向膠囊換行）共用同一支：
   拖曳把手（明細列標籤區也可拖）直接調整優先順序，移除上下箭頭
   按鈕。Pointer events＋touch-action none，觸控拖曳不捲頁。
   流暢關鍵（v1.12.49）：拖曳中完全不走 React state、不 onChange
   ——不重排明細、不存偏好、不整頁重繪。按下時快照各條件槽位，
   pointermove 只記最新座標、requestAnimationFrame 每幀一次直接改
   DOM transform：被拖列 translate3d 貼手指（will-change、無
   transition），其他條件以 180ms transition 滑到預覽槽位（依快照
   尺寸模擬直向／換行排版），序號徽章文字直接改 DOM 預覽。
   放開才 onChange 一次套用排序＋存偏好；取消（pointercancel）
   清 transform 與序號還原、不套用。鍵盤聚焦把手後方向鍵／
   Home／End 仍即時移動（無障礙，不顯示箭頭按鈕）。 */
type DragSlot = { key: string; left: number; top: number; width: number; height: number };
type DragSession = {
  key: string;
  pointerId: number;
  startX: number;
  startY: number;
  /** 按下時快照：各條件相對容器左上的槽位與尺寸，拖曳中不量測。 */
  slots: DragSlot[];
  containerWidth: number;
  wrapX: number;
  gapX: number;
  gapY: number;
  /** 預覽序位（被拖條件在預覽順序中的位置）。 */
  target: number;
  raf: number;
  pendingX: number;
  pendingY: number;
};
function useDragReorder<T extends { key: string }>(
  items: T[],
  onChange: (next: T[]) => void,
  mode: "vertical" | "wrap",
) {
  const itemEls = useRef(new Map<string, HTMLElement>());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  /* dragKey 只在按下／放開各 set 一次切換被拖列陰影樣式，
     拖曳過程的位移全走 DOM transform、不觸發重繪。 */
  const [dragKey, setDragKey] = useState<string | null>(null);
  const sessionRef = useRef<DragSession | null>(null);

  const registerItem = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) itemEls.current.set(key, el);
      else itemEls.current.delete(key);
    },
    [],
  );

  const reorderTo = useCallback((key: string, target: number) => {
    const list = itemsRef.current;
    const from = list.findIndex((it) => it.key === key);
    if (from < 0) return;
    const to = Math.max(0, Math.min(list.length - 1, target));
    if (to === from) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    if (!item) return;
    next.splice(to, 0, item);
    onChangeRef.current(next);
  }, []);

  /** 清掉拖曳期間所有 DOM 直改（transform／transition／序號），
   *  回到 React 渲染的真實排版；放開套用與取消共用。 */
  const clearDragDom = useCallback(() => {
    for (const [key, el] of itemEls.current) {
      el.style.transform = "";
      el.style.transition = "";
      el.style.willChange = "";
      const badge = el.querySelector<HTMLElement>("[data-sort-order-badge]");
      const idx = itemsRef.current.findIndex((it) => it.key === key);
      if (badge && idx >= 0) badge.textContent = String(idx + 1);
    }
  }, []);

  /** 依預覽順序模擬槽位：直向逐列往下、膠囊換行逐顆排，
   *  其他條件 transform 到預覽槽位、序號同步預覽（純 DOM）。 */
  const applyPreview = useCallback(
    (s: DragSession) => {
      const order = s.slots.map((slot) => slot.key);
      const from = order.indexOf(s.key);
      order.splice(from, 1);
      order.splice(s.target, 0, s.key);
      const slotOf = new Map(s.slots.map((slot) => [slot.key, slot]));
      const first = s.slots[0];
      if (!first) return;
      const wrapX = s.wrapX;
      let x = first.left;
      let y = first.top;
      let rowHeight = 0;
      order.forEach((key, i) => {
        const slot = slotOf.get(key);
        const el = itemEls.current.get(key);
        if (!slot || !el) return;
        if (mode === "wrap" && x > wrapX && x + slot.width > s.containerWidth + 0.5) {
          x = wrapX;
          y += rowHeight + s.gapY;
          rowHeight = 0;
        }
        if (key !== s.key) {
          el.style.transform = `translate3d(${x - slot.left}px, ${y - slot.top}px, 0)`;
        }
        const badge = el.querySelector<HTMLElement>("[data-sort-order-badge]");
        if (badge) badge.textContent = String(i + 1);
        if (mode === "vertical") {
          y += slot.height + s.gapY;
        } else {
          x += slot.width + s.gapX;
          rowHeight = Math.max(rowHeight, slot.height);
        }
      });
    },
    [mode],
  );

  /** 每幀一次：被拖列貼手指＋序位變了才更新預覽槽位。
   *  目標序位以被拖列中心對快照槽位判斷，不量測 DOM。 */
  const flushFrame = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    s.raf = 0;
    const el = itemEls.current.get(s.key);
    const slot = s.slots.find((sl) => sl.key === s.key);
    if (!el || !slot) return;
    const dx = s.pendingX - s.startX;
    const dy = s.pendingY - s.startY;
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    const cx = slot.left + slot.width / 2 + dx;
    const cy = slot.top + slot.height / 2 + dy;
    let target = 0;
    for (const other of s.slots) {
      if (other.key === s.key) continue;
      const before =
        mode === "vertical"
          ? other.top + other.height / 2 < cy
          : cy >= other.top + other.height ||
            (cy > other.top && other.left + other.width / 2 < cx);
      if (before) target += 1;
    }
    if (target !== s.target) {
      s.target = target;
      applyPreview(s);
    }
  }, [applyPreview, mode]);

  const endDrag = useCallback(
    (apply: boolean) => {
      const s = sessionRef.current;
      if (!s) return;
      sessionRef.current = null;
      if (s.raf) cancelAnimationFrame(s.raf);
      clearDragDom();
      setDragKey(null);
      /* 放開才套用一次：排序重排＋存偏好只發生這一次。 */
      if (apply) reorderTo(s.key, s.target);
    },
    [clearDragDom, reorderTo],
  );

  const pointerProps = (key: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (itemsRef.current.length < 2 || sessionRef.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const el = itemEls.current.get(key);
      const parent = el?.parentElement;
      if (!el || !parent) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      /* 按下時一次快照槽位（相對容器），拖曳中不再量測。 */
      const parentRect = parent.getBoundingClientRect();
      const slots: DragSlot[] = [];
      for (const it of itemsRef.current) {
        const itemEl = itemEls.current.get(it.key);
        if (!itemEl) return;
        const r = itemEl.getBoundingClientRect();
        slots.push({
          key: it.key,
          left: r.left - parentRect.left,
          top: r.top - parentRect.top,
          width: r.width,
          height: r.height,
        });
      }
      const first = slots[0];
      const second = slots[1];
      const parentStyle = getComputedStyle(parent);
      const gapX = parseFloat(parentStyle.columnGap) || 6;
      const gapY =
        mode === "vertical" && first && second
          ? Math.max(0, second.top - (first.top + first.height))
          : parseFloat(parentStyle.rowGap) || 6;
      const session: DragSession = {
        key,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        slots,
        containerWidth: parentRect.width,
        wrapX: parseFloat(parentStyle.paddingLeft) || 0,
        gapX,
        gapY,
        target: slots.findIndex((slot) => slot.key === key),
        raf: 0,
        pendingX: e.clientX,
        pendingY: e.clientY,
      };
      sessionRef.current = session;
      for (const [k, itemEl] of itemEls.current) {
        if (k === key) {
          itemEl.style.willChange = "transform";
          itemEl.style.transition = "none";
        } else {
          itemEl.style.transition =
            "transform 180ms cubic-bezier(0.32, 0.72, 0.24, 1)";
        }
      }
      setDragKey(key);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.key !== key || s.pointerId !== e.pointerId) return;
      e.preventDefault();
      s.pendingX = e.clientX;
      s.pendingY = e.clientY;
      if (!s.raf) s.raf = requestAnimationFrame(flushFrame);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.pointerId !== e.pointerId) return;
      /* 放開座標先套進預覽序位，避免快速甩放漏掉最後一段。 */
      s.pendingX = e.clientX;
      s.pendingY = e.clientY;
      flushFrame();
      endDrag(true);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.pointerId !== e.pointerId) return;
      endDrag(false);
    },
  });

  const handleProps = (key: string, label: string, index: number) => ({
    ...pointerProps(key),
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      const delta =
        e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : e.key === "ArrowDown" || e.key === "ArrowRight"
            ? 1
            : 0;
      if (delta !== 0) {
        e.preventDefault();
        reorderTo(key, index + delta);
      } else if (e.key === "Home") {
        e.preventDefault();
        reorderTo(key, 0);
      } else if (e.key === "End") {
        e.preventDefault();
        reorderTo(key, itemsRef.current.length - 1);
      }
    },
    "aria-label": `拖曳調整${label}優先順序，目前第 ${index + 1} 優先，共 ${items.length} 條條件`,
    title: "拖曳調整優先順序",
  });

  /* transform 由拖曳 DOM 直改，React style 只管層級；
     不把 transform 放進 style 物件，重繪不會洗掉跟手位移。 */
  const itemStyle = (key: string): CSSProperties | undefined =>
    dragKey === key ? { position: "relative", zIndex: 30 } : undefined;

  return {
    dragKey,
    registerItem,
    pointerProps,
    handleProps,
    itemStyle,
  };
}

/** 拖曳把手圖示：兩欄三點點陣，明細列與比較膠囊共用，
 *  顏色跟隨 currentColor。 */
function SortDragGrip({ className = "h-5 w-3.5" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 14 20"
      className={className}
      fill="currentColor"
    >
      {[3.5, 10.5].map((cx) =>
        [3, 10, 17].map((cy) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.9} />
        )),
      )}
    </svg>
  );
}

/* ---------- Transaction list ---------- */
/** 多條件排序選項定義（各清單自己的欄位鍵／標籤／預設方向；
 *  descText／ascText 為方向文字，排序面板本體 v1.30.0 起換跨
 *  工具共用 MultiSortPanel 同步副本，介面 options／value／
 *  onChange／defaultSummary／panelLabel，副本禁止手改）。 */
interface SortOptionDef<K extends string> {
  key: K;
  label: string;
  defaultDir: "desc" | "asc";
  descText: string;
  ascText: string;
}

function TxList({
  txs,
  slug,
  prefs,
  setPrefs,
  priceDraftStore,
  availableYears,
  defaultYearRange,
  yearRangeDraft,
  onYearRangeDraftChange,
  onCell,
  selectedKey,
  sheetClosing,
  excludeSpecial,
  structure,
  historyCounts,
  latestDownKeys,
  latestUpKeys,
  kingSellTxId,
  lossKingSellTxId,
  kingBasis,
  controlsCollapsed,
  onControlsCollapsedChange,
  controlsStickyTop,
  controlsPanelOpen,
  onControlsPanelOpenChange,
  onControlsInViewChange,
  onActiveControlCountChange,
  onFilteredCountChange,
}: {
  txs: Tx[];
  slug: string;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  /** 價格區間未套用草稿 store（與銷售表上方、置頂面板共用同一份）。 */
  priceDraftStore: PriceDraftStore;
  /** 共用時間選項的年份選項（與銷售表同一份清單）與自訂預設草稿。 */
  availableYears: number[];
  defaultYearRange: CustomMonthRange;
  /** 自訂區間未套用草稿（四處共用同一份）。 */
  yearRangeDraft: CustomMonthRange | null;
  onYearRangeDraftChange: (draft: CustomMonthRange | null) => void;
  onCell: (c: Cell, el: HTMLElement, txId?: number) => void;
  /** 同戶歷次交易次數，>1 的明細列標「轉手×N」。 */
  historyCounts: Map<string, number>;
  /** 最新交易下跌的戶，明細列加左螢光綠粗條、戶型列右側螢光綠膠囊 ↓賠售徽章。 */
  latestDownKeys: Set<string>;
  /** 最新交易上漲的戶，明細列加左亮紅粗條、戶型列右側紅底白字 ↑上漲膠囊徽章。 */
  latestUpKeys: Set<string>;
  /** 獲利王那組轉手的賣出筆 id，該列加金色王冠徽章；無則 null。 */
  kingSellTxId: number | null;
  /** 賠售王那組轉手的賣出筆 id，該列加螢光綠傾斜王冠徽章；無則 null。 */
  lossKingSellTxId: number | null;
  /** 目前排名基準（徽章 aria 隨基準走，與轉手獲利卡共用）。 */
  kingBasis: CompareKingBasis;
  /** 明細控制組手動縮合（v1.31.0 使用者定版比照銷售表）：
   *  控制組在明細卡內跟頁面一起捲、不整組置頂、不自動縮合、
   *  無縮合動畫；只靠手動箭頭縮合／展開，狀態存偏好保留
   *  （ProjectPage 持有）。往下滑控制組捲出畫面後，標題列
   *  出現小圖示（比照銷售表年份鈕），點按以浮動面板開同一組
   *  控制（同一 DOM、草稿與條件不重置），離開明細區面板與
   *  小圖示一起消失。 */
  controlsCollapsed: boolean;
  onControlsCollapsedChange: (collapsed: boolean) => void;
  /** 浮動面板 top（px）：標題列實際高度下方，面板不浮進標題列。 */
  controlsStickyTop: number;
  /** 浮動面板開關（ProjectPage 持有，標題列小圖示切換）。 */
  controlsPanelOpen: boolean;
  onControlsPanelOpenChange: (open: boolean) => void;
  /** 控制組本體是否在可見區（標題列下方）：回報給 ProjectPage
   *  決定標題列小圖示出現時機（捲出畫面才出現，比照銷售表）。 */
  onControlsInViewChange: (inView: boolean) => void;
  /** 目前套用中的搜尋／排序／過濾條件數，標題列展開鈕藍點提示用。 */
  onActiveControlCountChange: (count: number) => void;
  /** 過濾後筆數（搜尋／時間／價格／分組／剔除特殊全套用後），
   *  回報標題列與已匯入總筆數並列區分。 */
  onFilteredCountChange: (count: number) => void;
  selectedKey: string | null;
  /** dialog 收回中：選取框 overlay 與 dialog 縮放同步淡出。 */
  sheetClosing: boolean;
  excludeSpecial: boolean;
  structure: BuildingStructure;
}) {
  // 搜尋字串存在共用偏好裡（prefs.query），全建案共用：A 建案打的搜尋，
  // 進 B 建案搜尋框直接帶著、明細照套用，不用重打。
  const query = prefs.query;
  /* 總價／單價區間過濾（v1.12.52）：與銷售表共用同一份狀態
     （prefs.txPriceRanges[slug]）與 PriceRangeFilter template，
     預設本社區明細最低／最高（不含特殊交易），銷售表那邊套用這裡同步。 */
  const priceBounds = useMemo(() => txPriceBounds(txs), [txs]);
  const appliedPriceRange = prefs.txPriceRanges[slug] ?? null;
  const priceFlags = priceBounds
    ? priceRangeActiveFlags(appliedPriceRange, priceBounds)
    : { total: false, unit: false, any: false };
  /** 每戶最新一筆明細 id（疑重複不算）：漲跌徽章/左色條只標最新筆列，
   *  與銷售表框線一致，舊筆列不套最新方向。 */
  const latestTxIdByKey = useMemo(() => {
    const m = new Map<string, Tx>();
    for (const t of txs) {
      if (t.source.includes("疑重複")) continue;
      const key = txUnitKey(t);
      const old = m.get(key);
      if (
        !old ||
        tradeSortValue(t.tradeDate) > tradeSortValue(old.tradeDate) ||
        (tradeSortValue(t.tradeDate) === tradeSortValue(old.tradeDate) && t.id > old.id)
      )
        m.set(key, t);
    }
    return new Map([...m.entries()].map(([k, t]) => [k, t.id]));
  }, [txs]);
  /** 每筆 vs 同戶前一筆總價漲跌幅（%）與差值（萬）：排序
   *  「上漲/下跌」條件與明細列漲跌膠囊用，與歷次表/框線同一
   *  historyChange 口徑；第一筆/特殊為 null。 */
  const changeByTxId = useMemo(() => {
    const m = new Map<number, { pct: number | null; diffWan: number | null }>();
    for (const list of buildHistory(txs).values())
      list.forEach((t, i) => {
        const prev = i > 0 ? list[i - 1] : undefined;
        const c = prev ? historyChange(t, prev) : null;
        m.set(t.id, { pct: c?.pct ?? null, diffWan: c?.diffWan ?? null });
      });
    return m;
  }, [txs]);
  const changePctByTxId = useMemo(
    () => new Map([...changeByTxId.entries()].map(([id, c]) => [id, c.pct])),
    [changeByTxId],
  );
  /** 特殊交易夾在中間註記（特殊筆與緊接其後的一般筆），列上加小標籤。 */
  const middleSpecialNotes = useMemo(
    () => middleSpecialNoteByTxId(buildHistory(txs)),
    [txs],
  );
  // 分頁存 session 檢視狀態：整頁重載後回到同一社區同一頁；
  // 主動從首頁點進來時 open() 已清成第 1 頁，行為不變。
  const [page, setPage] = useState(() => {
    const v = readViewState().txPage?.[slug];
    return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 1;
  });
  useEffect(() => {
    const state = readViewState();
    updateViewState({ txPage: { ...(state.txPage ?? {}), [slug]: page } });
  }, [page, slug]);
  /* 價格區間在銷售表那邊套用時，明細分頁同步回第 1 頁
     （進頁還原已存區間不重置，維持還原的頁碼）。 */
  const appliedPriceKey = JSON.stringify(appliedPriceRange);
  const prevAppliedPriceKeyRef = useRef(appliedPriceKey);
  useEffect(() => {
    if (prevAppliedPriceKeyRef.current !== appliedPriceKey) {
      prevAppliedPriceKeyRef.current = appliedPriceKey;
      setPage(1);
    }
  }, [appliedPriceKey]);
  /* 共用時間選項在銷售表/置頂/走勢那邊改時，明細筆數與分頁
     同步回第 1 頁（進頁還原已存選項不重置，維持還原頁碼）。 */
  const dateSelectionKey = JSON.stringify(prefs.dateSelection);
  const prevDateSelectionKeyRef = useRef(dateSelectionKey);
  useEffect(() => {
    if (prevDateSelectionKeyRef.current !== dateSelectionKey) {
      prevDateSelectionKeyRef.current = dateSelectionKey;
      setPage(1);
    }
  }, [dateSelectionKey]);
  /* 逐年多選 chips 計數（明細口徑：該年成交筆數；選項年份清單
     與銷售表同一份，銷售表那邊計最新成交戶數，口徑不同註明）。 */
  const txYearCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const t of txs) {
      const y = Number(rocToAd(t.tradeDate).split("/")[0]);
      if (Number.isFinite(y)) m.set(y, (m.get(y) ?? 0) + 1);
    }
    return m;
  }, [txs]);
  /* 明細控制組（v1.31.0 使用者定版比照銷售表）：控制組在明細
     卡內跟頁面一起捲、不整組置頂，往下滑不自動縮合、無縮合
     動畫；只靠手動箭頭縮合／展開，縮合狀態存偏好保留
     （ProjectPage 持有、跨社區與重進還原）。往下滑控制組捲出
     畫面後，標題列出現小圖示（比照銷售表年份鈕），點按以浮動
     面板開同一組控制——同一 DOM 節點改 fixed 定位，搜尋字串、
     排序／過濾展開狀態、價格與日期未套用草稿全保留不重置；
     原位留等高佔位，背景清單不跳位。面板開著鎖背景捲動、
     面板自己捲（捲動隔離同銷售表面板），點外面／Esc／再點
     小圖示關閉，離開明細區小圖示與面板一起消失（ProjectPage
     以 txSectionInView 把關，同銷售表 matrixStuck）。浮動面板
     內箭頭＝收起（關面板並記住縮合），明細標題列展開鈕＝
     在原位展開，兩種手動方式狀態一致。 */
  const controlsPanelRef = useRef<HTMLDivElement>(null);
  const controlsBodyRef = useRef<HTMLDivElement>(null);
  const controlsWrapRef = useRef<HTMLDivElement>(null);
  const txSearchRef = useRef<HTMLInputElement>(null);
  /* 浮動面板開啟時原位佔位高度：面板在流內時的自然高度
     （ResizeObserver 跟著內容變，縮合時為 0），開啟期間佔位
     不變、背景不跳；關閉回流內自然高度。 */
  const [controlsPlaceholderH, setControlsPlaceholderH] = useState(0);
  const [controlsPlaceholderW, setControlsPlaceholderW] = useState(0);
  useEffect(() => {
    const panel = controlsPanelRef.current;
    if (!panel || controlsPanelOpen) return;
    const measure = () => {
      setControlsPlaceholderH(panel.offsetHeight);
      setControlsPlaceholderW(panel.offsetWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    return () => ro.disconnect();
  }, [controlsPanelOpen, controlsCollapsed]);
  /* 控制組本體是否還在可見區（置頂標題列下方）：捲出畫面
     回報 ProjectPage，標題列小圖示才出現（比照銷售表置頂中
     才出現年份鈕）；縮合時佔位高 0，以其位置判定。 */
  useEffect(() => {
    const wrap = controlsWrapRef.current;
    if (!wrap) return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) onControlsInViewChange(entry.isIntersecting);
      },
      {
        root: pageScroller(),
        rootMargin: `-${controlsStickyTop}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    io.observe(wrap);
    return () => io.disconnect();
  }, [controlsStickyTop, onControlsInViewChange]);
  /* 浮動面板捲動隔離（同銷售表面板）：開著鎖背景、面板自捲。 */
  useScrollLock(controlsPanelOpen);
  useEffect(() => {
    if (!controlsPanelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onControlsPanelOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controlsPanelOpen, onControlsPanelOpenChange]);
  const setControlsCollapsed = useCallback(
    (next: boolean) => {
      if (next !== controlsCollapsed) onControlsCollapsedChange(next);
    },
    [controlsCollapsed, onControlsCollapsedChange],
  );
  const toggleControls = () => {
    if (controlsPanelOpen) {
      onControlsPanelOpenChange(false);
      setControlsCollapsed(true);
    } else {
      setControlsCollapsed(!controlsCollapsed);
    }
  };
  const groupSuffix = structure === "multi" ? "棟" : "戶"; // 舊偏好正規化用
  // 明細實際顯示用的剔除狀態：開啟剔除時先讓特殊列收合淡出（280ms）再移除，
  // 不是整批瞬間消失造成閃動；關閉時立即插入並淡入。toggle 本身即時反應。
  const [displayExclude, setDisplayExclude] = useState(excludeSpecial);
  const [specialAnim, setSpecialAnim] = useState<"enter" | "exit" | null>(null);
  const prevExcludeRef = useRef(excludeSpecial);
  useEffect(() => {
    if (prevExcludeRef.current === excludeSpecial) return;
    prevExcludeRef.current = excludeSpecial;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayExclude(excludeSpecial);
      setSpecialAnim(null);
      return;
    }
    if (excludeSpecial) {
      setSpecialAnim("exit");
      const t = window.setTimeout(() => {
        setDisplayExclude(true);
        setSpecialAnim(null);
      }, 280);
      return () => window.clearTimeout(t);
    }
    setDisplayExclude(false);
    setSpecialAnim("enter");
    const t = window.setTimeout(() => setSpecialAnim(null), 340);
    return () => window.clearTimeout(t);
  }, [excludeSpecial]);
  const hasSpecial = useMemo(() => txs.some((t) => isSpecial(t)), [txs]);
  // 剔除開啟時明細直接隱藏特殊交易列；過濾選項筆數同步扣除（選項本身保留，避免已選條件消失）。
  const countableTxs = useMemo(
    () => (displayExclude ? txs.filter((t) => !isSpecial(t)) : txs),
    [txs, displayExclude],
  );
  // 店面只寫店面、門牌欄不加尾字（見 groupLabel）。
  const groupValue = (b: string) => groupLabel(b, structure);
  const buildingOptions = useMemo(
    () =>
      [...new Set(txs.map((t) => t.building))]
        .sort((a, b) =>
          a === "店面" ? 1 : b === "店面" ? -1 : a.localeCompare(b, "zh-TW", { numeric: true }),
        )
        .map((b) => ({
          value: groupValue(b),
          count: countableTxs.filter((t) => t.building === b).length,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txs, countableTxs, structure],
  );
  // 已存偏好可能帶舊尾字（單棟曾存「A棟」）：正規化成目前選項值再比對。
  // useMemo 固定參照，避免每次重繪都讓下方 filtered 重算整批列。
  const selectedGroups = useMemo(
    () =>
      prefs.filterBuildings.map((v) => {
        const raw = v.replace(/[棟戶]$/, "");
        return groupLabel(raw, structure);
      }),
    [prefs.filterBuildings, structure],
  );
  const roomOptions = useMemo(() => {
    const vals = [...new Set(txs.map((t) => roomType(t, slug)))].sort();
    return vals.map((v) => ({
      value: v,
      count: countableTxs.filter((t) => roomType(t, slug) === v).length,
    }));
  }, [txs, countableTxs, slug]);
  const sourceOptions = useMemo(() => {
    const vals = [...new Set(txs.map((t) => t.source))];
    return vals.map((v) => ({
      value: v,
      count: countableTxs.filter((t) => t.source === v).length,
    }));
  }, [txs, countableTxs]);

  /* 共用過濾在目前建案的實際套用值：共用設定裡選了、但這個建案沒有的選項
     （例如 A 建案選 F棟、B 建案只有 A–D 棟，或格局/來源名稱不同）直接忽略該項——
     不套用、不報錯、也不清空共用設定，回 A 建案仍在。面板勾選只顯示實際套用的，
     改選時把「目前建案沒有的已選項」原封不動併回去保存（mergeHidden）。 */
  const effectiveOf = (selected: string[], options: { value: string }[]) => {
    const vals = new Set(options.map((o) => o.value));
    return selected.filter((v) => vals.has(v));
  };
  const mergeHidden = (
    selected: string[],
    options: { value: string }[],
    next: string[],
  ) => {
    const vals = new Set(options.map((o) => o.value));
    const hidden = selected.filter((v) => !vals.has(v));
    return [...hidden, ...next.filter((v) => !hidden.includes(v))];
  };
  const effectiveGroups = useMemo(
    () => effectiveOf(selectedGroups, buildingOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedGroups, buildingOptions],
  );
  const effectiveRooms = useMemo(
    () => effectiveOf(prefs.filterRooms, roomOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.filterRooms, roomOptions],
  );
  const effectiveSources = useMemo(
    () => effectiveOf(prefs.filterSources, sourceOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.filterSources, sourceOptions],
  );

  const { filtered, hiddenSpecialCount, visibleSpecialCount } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = txs.filter((t) => {
      // 用 effective（目前建案實際有的選項）過濾：共用設定裡這個建案沒有的
      // 棟別/格局/來源選項忽略，不會把明細全濾掉。
      if (effectiveGroups.length && !effectiveGroups.includes(groupValue(t.building)))
        return false;
      const room = roomType(t, slug);
      if (effectiveRooms.length && !effectiveRooms.includes(room)) return false;
      if (effectiveSources.length && !effectiveSources.includes(t.source)) return false;
      // 共用時間選項逐筆判定（與銷售表/置頂/走勢同一狀態；
      // 近 N 年明細以今天往前計、自訂含起訖月整月、逐年多選
      // 看成交年份，日期只到年月者以該月 15 日計）。
      if (!matchesDateSelectionTx(t, prefs.dateSelection)) return false;
      // 總價／單價區間過濾（與銷售表共用狀態，逐筆判定；
      // 單價未公開者在單價區間縮小後不列入）。
      if (priceBounds && !matchesTxPriceRange(t, appliedPriceRange, priceBounds))
        return false;
      if (
        (prefs.onlyProfitKing || prefs.onlyLossKing) &&
        !(
          (prefs.onlyProfitKing && t.id === kingSellTxId) ||
          (prefs.onlyLossKing && t.id === lossKingSellTxId)
        )
      )
        return false;
      if (q) {
        const hay = `${structure === "multi" ? `${buildingTabLabel(t.building, structure)} ` : `${t.unit}戶 `}${t.unit} ${t.unit}-${t.floor}f ${room} ${t.tradeDate} ${doorplateOf(t) ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // 多條件排序：依優先順序逐條比，第一條件相同才比第二條件；
    // 單價/總坪數未公開的永遠排最後（不論升降），不拿 -1 冒充數值。
    const numVal = (t: Tx, key: SortKey): number | null => {
      switch (key) {
        case "total":
          return t.totalPriceWan;
        case "unit":
          return t.unitPriceWan ?? null;
        case "area":
          return t.areaPing ?? null;
        case "floor":
          return t.floor;
        case "rise": {
          const pct = changePctByTxId.get(t.id) ?? null;
          return pct != null && pct > 0 ? pct : null;
        }
        case "fall": {
          const pct = changePctByTxId.get(t.id) ?? null;
          return pct != null && pct < 0 ? -pct : null;
        }
        default:
          return tradeSortValue(t.tradeDate);
      }
    };
    // 排序條件可全部移除：空時依預設成交日期新到舊。
    const effectiveRules: SortRule[] =
      prefs.sortRules.length > 0 ? prefs.sortRules : [{ key: "date", dir: "desc" }];
    const compareTx = (a: Tx, b: Tx): number => {
      for (const rule of effectiveRules) {
        const sign = rule.dir === "desc" ? -1 : 1;
        if (rule.key === "unitName") {
          const c =
            a.building.localeCompare(b.building, "zh-TW", { numeric: true }) ||
            a.unit.localeCompare(b.unit, "zh-TW", { numeric: true }) ||
            a.floor - b.floor;
          if (c !== 0) return c * sign;
          continue;
        }
        const va = numVal(a, rule.key);
        const vb = numVal(b, rule.key);
        if (va == null && vb == null) continue;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va !== vb) return (va - vb) * sign;
      }
      return a.id - b.id;
    };
    // 已隱藏筆數 = 符合搜尋/過濾、但因剔除開啟而被隱藏的特殊交易筆數。
    const hidden = displayExclude ? matched.filter((t) => isSpecial(t)).length : 0;
    const visible = displayExclude ? matched.filter((t) => !isSpecial(t)) : matched;
    const list = [...visible].sort(compareTx);
    return {
      filtered: list,
      hiddenSpecialCount: hidden,
      visibleSpecialCount: list.filter((t) => isSpecial(t)).length,
    };
  }, [txs, query, prefs, slug, structure, groupSuffix, effectiveGroups, effectiveRooms, effectiveSources, displayExclude, changePctByTxId, kingSellTxId, lossKingSellTxId, priceBounds, appliedPriceRange]);

  const totalPages = prefs.perPage === 0 ? 1 : Math.max(1, Math.ceil(filtered.length / prefs.perPage));
  const safePage = Math.min(page, totalPages);
  const pageItems =
    prefs.perPage === 0
      ? filtered
      : filtered.slice((safePage - 1) * prefs.perPage, safePage * prefs.perPage);

  const update = (patch: Partial<Prefs>) => {
    setPrefs({ ...prefs, ...patch });
    setPage(1);
  };
  /** 套用／清除價格區間：只改本社區那一份，銷售表同步；
   *  筆數與分頁即時同步並回第 1 頁（update）。 */
  const applyPriceRange = (range: TxPriceRange | null) => {
    const next = { ...prefs.txPriceRanges };
    if (range) next[slug] = range;
    else delete next[slug];
    update({ txPriceRanges: next });
  };
  // 換頁捲動保持：共用 usePaginationAnchor（v1.16.7 抽出，
  // 明細／版號歷程／捷運步行清單同一份），短頁改捲到明細頂部。
  const { capturePageAnchor, afterPageChange } = usePaginationAnchor({
    page: safePage,
    perPage: prefs.perPage,
  });
  const changePage = (p: number) => {
    setPage(p);
    afterPageChange();
  };
  const changePerPage = (n: number) => {
    update({ perPage: n });
    afterPageChange();
  };
  // 排序切換不重置分頁、不動捲動：只重排目前清單（列以 id 為 key 局部重排，
  // 置頂列高度不變），不整批閃動。sortKey/sortDir 同步第一條規則作相容。
  const applySort = (rules: SortRule[]) => {
    // 條件可全部移除（空＝預設成交日期新到舊）；sortKey/sortDir
    // 相容欄位空時同步預設，不把已移除的條件留著。
    const first = rules[0];
    setPrefs({
      ...prefs,
      sortRules: rules,
      sortKey: first?.key ?? "date",
      sortDir: first?.dir ?? "desc",
    });
  };
  /* 標題列展開鈕上的條件提示點：有搜尋/排序/過濾/王冠條件套用中
     就顯示，收合時也看得出明細正被條件篩著（條件不因收合清空）。
     條件數回報 ProjectPage，標題列那顆按鈕的藍點與 aria 共用。 */
  const activeControlCount =
    (query.trim() ? 1 : 0) +
    (prefs.dateSelection.mode !== "all" ? 1 : 0) +
    (priceFlags.total ? 1 : 0) +
    (priceFlags.unit ? 1 : 0) +
    prefs.sortRules.length +
    effectiveGroups.length +
    effectiveRooms.length +
    effectiveSources.length +
    (prefs.onlyProfitKing ? 1 : 0) +
    (prefs.onlyLossKing ? 1 : 0);
  useEffect(() => {
    onActiveControlCountChange(activeControlCount);
  }, [activeControlCount, onActiveControlCountChange]);
  /* 過濾後筆數即時回報標題列：任一搜尋／過濾條件變動，
     標題旁「過濾後 N 筆」跟著更新，與已匯入總筆數區分。 */
  useEffect(() => {
    onFilteredCountChange(filtered.length);
  }, [filtered.length, onFilteredCountChange]);

  return (
    <div>
      {/* 控制組外框（v1.31.0 比照銷售表）：在明細卡內跟頁面
          一起捲、不置頂、不自動縮合、無動畫。往下滑超過過濾區
          後標題列直接顯示小圖示，點按同一組控制改浮動面板
          （fixed 在標題列下方、高不透明、自己捲、背景鎖定，
          同銷售表面板），原位留等高佔位不跳位；點外面／Esc／
          再點小圖示關閉回原位。手動縮合時原位高度 0，明細
          標題列展開鈕原位展開；浮動面板內箭頭收起並記住縮合。 */}
      {controlsPanelOpen && (
        <button
          type="button"
          aria-label="關閉成交明細控制組面板"
          data-export-exclude=""
          className="fixed inset-0 z-[45] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
          onClick={() => onControlsPanelOpenChange(false)}
        />
      )}
      <div
        ref={controlsWrapRef}
        className="tx-controls-wrap flex justify-end"
        style={
          controlsPanelOpen
            ? { height: controlsPlaceholderH }
            : undefined
        }
      >
      <div
        ref={controlsPanelRef}
        data-floating-panel={controlsPanelOpen ? "" : undefined}
        data-floating-scroll={controlsPanelOpen ? "" : undefined}
        className={`tx-controls-panel relative rounded-2xl p-2 ${
          controlsPanelOpen ? "glass-panel" : "glass"
        }`}
        style={
          controlsPanelOpen
            ? {
                position: "fixed",
                top: controlsStickyTop,
                left: "50%",
                transform: "translateX(-50%)",
                width:
                  controlsPlaceholderW > 0
                    ? `min(${controlsPlaceholderW}px, calc(100vw - 2rem))`
                    : "calc(100vw - 2rem)",
                maxHeight: `calc(100dvh - ${controlsStickyTop + 12}px)`,
                overflowY: "auto",
                overscrollBehavior: "contain",
                zIndex: 70,
              }
            : {
                width: "100%",
                height:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                paddingTop:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                paddingBottom:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                opacity:
                  controlsCollapsed && !controlsPanelOpen ? 0 : 1,
                pointerEvents:
                  controlsCollapsed && !controlsPanelOpen
                    ? "none"
                    : undefined,
                overflow:
                  controlsCollapsed && !controlsPanelOpen
                    ? "hidden"
                    : undefined,
              }
        }
      >
      <div
        ref={controlsBodyRef}
        inert={controlsCollapsed && !controlsPanelOpen}
        aria-hidden={
          (controlsCollapsed && !controlsPanelOpen) || undefined
        }
        className="tx-controls-body"
        style={{
          opacity: controlsCollapsed && !controlsPanelOpen ? 0 : 1,
          pointerEvents:
            controlsCollapsed && !controlsPanelOpen ? "none" : undefined,
        }}
      >
        {/* 搜尋框放大（v1.12.46 使用者要求，原 84px 改 flex-1 吃滿
            剩餘寬、高 40px）獨佔一排（右端收合鈕）；下方排序與
            過濾以標題＋分隔線分區（v1.12.52 使用者要求區隔）：
            排序區只有排序摘要鈕，刪除特殊交易 toggle 移到過濾
            區（與銷售表同一顆共用 prefs.excludeSpecial、即時
            同步，切換不走 update()、不重置分頁、不閃動）。收合鈕
            列內右端，不再絕對定位浮在右側中間遮住自訂鈕。 */}
        <div className="relative flex items-center gap-1.5 sm:gap-2">
          <span className="relative min-w-0 flex-1">
            <input
              ref={txSearchRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              aria-label={structure === "multi" ? "搜尋成交明細（戶別、棟別、格局）" : "搜尋成交明細（戶別、格局）"}
              value={query}
              onChange={(e) => {
                setPrefs({ ...prefs, query: e.target.value });
                setPage(1);
              }}
              placeholder="搜尋戶別"
              className="h-10 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-3.5 pr-10 text-[15px] outline-none"
            />
            {query && (
              <SearchClearButton
                ariaLabel="清除成交明細搜尋"
                onClear={() => {
                  setPrefs({ ...prefs, query: "" });
                  setPage(1);
                }}
                inputRef={txSearchRef}
              />
            )}
          </span>
          {/* 收合箭頭：列內右端 40px 圓鈕，箭頭往上（↑）手動
              收起控制組（浮動面板中按＝關面板並記住縮合），
              無動畫直接切換，展開鈕在明細標題列／標題列小圖示。 */}
          <button
            type="button"
            aria-label="收合成交明細控制組"
            data-tx-controls-toggle="true"
            aria-expanded={controlsPanelOpen || !controlsCollapsed}
            onClick={toggleControls}
            className="glass pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold"
          >
            <span aria-hidden>↑</span>
          </button>
        </div>
        {/* 排序區（v1.12.52 標題＋分隔線與過濾區隔）：v1.30.0
            換跨工具共用 MultiSortPanel，觸發膠囊吃滿整排、摘要
            置中（外層只調整寬度對齊，面板行為照共用版：已選拖曳
            換優先序、點列切升降、叉叉移除、夾畫面內、捲動隔離；
            面板展開時外層升 z-80 蓋過置頂列，關閉還原不擋捲動）。
            條件與偏好保存不變，空條件＝預設成交日期新到舊。 */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
            <MultiSortPanel
              options={SORT_OPTIONS.map((o) => ({
                key: o.key,
                label: sortLabel(o.key, structure),
                defaultDir: o.defaultDir,
              }))}
              value={prefs.sortRules}
              onChange={(v) => applySort(v as SortRule[])}
              defaultSummary="預設（成交日期新到舊）"
              panelLabel="成交明細排序條件"
            />
          </div>
        </div>
        {/* 過濾區（v1.12.52 標題＋分隔線與排序區隔）：刪除特殊
            交易、成交時間、棟別／格局／來源、王冠、總價／單價
            區間都在這一區。 */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">過濾</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="mt-2 flex items-center">
          <ExcludeSpecialToggle
            compact
            excludeSpecial={excludeSpecial}
            onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
          />
        </div>
        {/* 共用時間選項（v1.12.53）：與銷售表上方、置頂面板、
            單價走勢同一狀態同一組選項（全部/近1/2/3年/自訂
            起訖年月/其他年份逐年多選），任一處改四處跟上；
            明細逐筆過濾、筆數與分頁同步回第 1 頁（update）。
            近 N 年明細以今天往前計（銷售表以資料最新年份、
            走勢以最新成交月，選項同步、基準口徑不同）。
            key 隨收合切換重掛，收合時展開區一併關閉不殘留；
            自訂草稿四處共用，收合不消失。 */}
        <div className="mt-2">
          <DateSelectionRow
            key={controlsCollapsed && !controlsPanelOpen ? "tx-date-closed" : "tx-date-open"}
            label="成交時間"
            selection={prefs.dateSelection}
            onChange={(sel) => update(dateSelectionPrefsPatch(sel))}
            availableYears={availableYears}
            yearCounts={txYearCounts}
            countUnit="筆"
            draft={yearRangeDraft}
            onDraftChange={onYearRangeDraftChange}
            defaultRange={defaultYearRange}
            basisNote="近N年明細以今天往前計，銷售表以資料最新年份、走勢以最新成交月為基準"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MultiSelect
            label={structure === "multi" ? "棟別" : "戶別"}
            options={buildingOptions}
            selected={effectiveGroups}
            onChange={(v) =>
              update({ filterBuildings: mergeHidden(selectedGroups, buildingOptions, v) })
            }
          />
          <MultiSelect
            label="格局"
            options={roomOptions}
            selected={effectiveRooms}
            onChange={(v) =>
              update({ filterRooms: mergeHidden(prefs.filterRooms, roomOptions, v) })
            }
          />
          <MultiSelect
            label="來源"
            options={sourceOptions}
            selected={effectiveSources}
            onChange={(v) =>
              update({ filterSources: mergeHidden(prefs.filterSources, sourceOptions, v) })
            }
          />
          {/* 獲利王／賠售王 checkbox 同一行：包成一組，flex-wrap
              換行時整組一起換、不拆成兩行 */}
          <span className="flex shrink-0 items-center gap-2">
          {(
            [
              {
                kind: "profit" as const,
                label: "獲利王",
                checked: prefs.onlyProfitKing,
                patch: { onlyProfitKing: !prefs.onlyProfitKing },
                bg: "var(--orange-bg)",
                color: "var(--orange)",
              },
              {
                kind: "loss" as const,
                label: "賠售王",
                checked: prefs.onlyLossKing,
                patch: { onlyLossKing: !prefs.onlyLossKing },
                bg: "color-mix(in srgb, var(--down) 16%, transparent)",
                color: "var(--down-text)",
              },
            ]
          ).map((k) => (
            <label
              key={k.kind}
              className="flex h-9 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-medium hover:bg-transparent active:bg-transparent"
              style={
                k.checked
                  ? { background: k.bg, color: k.color, fontWeight: 700 }
                  : { background: "var(--surface2)" }
              }
            >
              <Checkbox
                label={`只顯示${k.label}賣出列`}
                checked={k.checked}
                onToggle={() => update(k.patch)}
              />
              <span
                aria-hidden
                className="export-badge flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                style={{
                  background: k.kind === "profit" ? "var(--badge-bg)" : "var(--down)",
                  color: k.kind === "profit" ? "#ffffff" : "var(--down-on)",
                }}
              >
                <span className={k.kind === "loss" ? "block rotate-[20deg]" : "block"}>
                  <CrownIcon size={11} />
                </span>
              </span>
              {k.label}
            </label>
          ))}
          </span>
          {(effectiveGroups.length > 0 ||
            effectiveRooms.length > 0 ||
            effectiveSources.length > 0 ||
            prefs.onlyProfitKing ||
            prefs.onlyLossKing ||
            priceFlags.any ||
            prefs.dateSelection.mode !== "all") && (
            <button
              type="button"
              aria-label="清除全部過濾"
              onClick={() => {
                // 只清目前建案實際套用的過濾；共用設定裡屬於其他建案的已選項保留。
                // 價格區間只清本社區那一份，回預設最低／最高，銷售表同步；
                // 共用時間選項清回全部（自訂區間保留），銷售表/置頂/走勢同步。
                const nextPriceRanges = { ...prefs.txPriceRanges };
                delete nextPriceRanges[slug];
                priceDraftStore.set(null);
                onYearRangeDraftChange(null);
                update({
                  filterBuildings: mergeHidden(selectedGroups, buildingOptions, []),
                  filterRooms: mergeHidden(prefs.filterRooms, roomOptions, []),
                  filterSources: mergeHidden(prefs.filterSources, sourceOptions, []),
                  onlyProfitKing: false,
                  onlyLossKing: false,
                  ...dateSelectionPrefsPatch({
                    ...prefs.dateSelection,
                    mode: "all",
                    years: [],
                  }),
                  txPriceRanges: nextPriceRanges,
                });
              }}
              className="pressable h-9 rounded-full px-3 text-sm font-medium text-[var(--accent)]"
            >
              清除全部
            </button>
          )}
        </div>
        {/* 總價／單價區間過濾（v1.12.52）：預設本社區最低／最高
            值預填輸入框，可自行輸入調整，套用後明細筆數與分頁
            同步回第 1 頁；與銷售表共用同一支 template 與狀態，
            銷售表那邊套用這裡同步、可回預設值清除。 */}
        {priceBounds && (
          <div className="mt-2">
            <PriceRangeFilter
              contextLabel="成交明細"
              bounds={priceBounds}
              applied={appliedPriceRange}
              draftStore={priceDraftStore}
              onApply={applyPriceRange}
            />
          </div>
        )}
        {/* 剔除開啟時不顯示「已隱藏 N 筆」說明列（使用者要求移除，
            也不預留空白高度）；關閉剔除、特殊列顯示時才說明琥珀斜紋。 */}
        {hasSpecial && !displayExclude && visibleSpecialCount > 0 && (
          <div className="mt-1 px-1 pb-1">
            <p className="tnum text-xs leading-4 text-[var(--dim)]" role="status">
              <span
                aria-hidden
                className="mr-1 inline-block h-3 w-3 rounded align-[-2px]"
                style={{ background: SPECIAL_STRIPES }}
              />
              琥珀斜紋列為透天、店面/一樓、事務所、特殊交易（目前條件 {visibleSpecialCount}{" "}
              筆），計入統計
            </p>
          </div>
        )}
      </div>
      </div>
      </div>

      {/* 單價口徑說明：每列單價下標該筆口徑，聚合筆數依目前
          篩選後明細即時計算（混含明示，不一律寫扣車位）。 */}
      <p className="tnum mt-2 text-xs leading-relaxed text-[var(--dim)]">
        單價口徑依各筆標示（扣車位／含車位未拆＝總價÷總坪／無車位），車位來源點開明細查看；目前明細：
        {unitPriceBasisCountsText(unitPriceBasisCounts(filtered))}
      </p>
      {/* 清單不再自成白卡：與標題、控制組同一張成交明細大卡
          （v1.12.28 使用者要求一個大功能一個白色大區塊），
          上方分隔線銜接口徑說明，列與分頁同卡內。 */}
      <div className="mt-3 overflow-hidden border-t border-[var(--border)]">
        {pageItems.length === 0 ? (
          <p className="p-6 text-center text-sm text-[var(--dim)]">
            {hiddenSpecialCount > 0
              ? "符合條件的明細都是已隱藏的特殊交易，關閉上方剔除即可顯示。"
              : (prefs.onlyProfitKing || prefs.onlyLossKing) &&
                  (!prefs.onlyProfitKing || kingSellTxId == null) &&
                  (!prefs.onlyLossKing || lossKingSellTxId == null)
                ? "此社區沒有勾選的王冠賣出列，取消勾選可顯示全部。"
                : "沒有符合條件的明細，調整搜尋或清除過濾試試。"}
          </p>
        ) : (
          pageItems.map((t, i) => (
            // 每列固定一層 grid 包裝：特殊列切換時以 grid-template-rows
            // 平滑展開/收合，不瞬間插入移除造成整批列跳動。
            <div
              key={t.id}
              className={`tx-row-wrap ${i > 0 ? "border-t border-[var(--border)]" : ""} ${
                isSpecial(t) && specialAnim === "enter"
                  ? "tx-row-enter"
                  : isSpecial(t) && specialAnim === "exit"
                    ? "tx-row-exit"
                    : ""
              }`}
            >
            <button
              type="button"
              aria-label={`${unitText(structure, t.building, t.unit, t.floor, true)}${doorplateOf(t) ? `（門牌${doorplateOf(t)}）` : ""} 明細，總價 ${fmtInt(t.totalPriceWan)} 萬，單價 ${fmt(t.unitPriceWan)} ${unitPriceLabel(t)}，${pingAriaText(t)}${(historyCounts.get(txUnitKey(t)) ?? 0) > 1 ? `，同戶歷次交易 ${historyCounts.get(txUnitKey(t))} 次，曾轉手` : ""}${latestTxIdByKey.get(txUnitKey(t)) === t.id && latestDownKeys.has(txUnitKey(t)) ? `，最新交易下跌，賠售${changePctText(changePctByTxId.get(t.id))}（-${fmtInt(Math.abs(changeByTxId.get(t.id)?.diffWan ?? 0))}萬）` : latestTxIdByKey.get(txUnitKey(t)) === t.id && latestUpKeys.has(txUnitKey(t)) ? `，最新交易上漲${changePctText(changePctByTxId.get(t.id))}（+${fmtInt(Math.abs(changeByTxId.get(t.id)?.diffWan ?? 0))}萬）` : ""}${middleSpecialNotes.get(t.id) ? `，${middleSpecialNotes.get(t.id)?.aria}` : ""}${t.id === kingSellTxId ? `，獲利王賣出筆，${kingRankText("profit", kingBasis)}` : ""}${t.id === lossKingSellTxId ? `，賠售王賣出筆，${kingRankText("loss", kingBasis)}` : ""}`}
              data-cell-key={`${t.building}|${t.unit}|${t.floor}`}
              aria-pressed={selectedKey === `${t.building}|${t.unit}|${t.floor}`}
              onClick={(e) =>
                onCell(
                  { building: t.building, unit: t.unit, floor: t.floor, status: "registered" },
                  e.currentTarget,
                  t.id,
                )
              }
              className="relative flex min-h-0 w-full items-center gap-3 overflow-hidden py-3 pl-3 pr-1 text-left hover:bg-transparent active:bg-transparent"
              style={{
                // 特殊列顯示時（剔除關閉）加琥珀斜紋底＋左側琥珀色條＋深琥珀字，
                // 一眼分得出；單價維持紅字，因為目前計入統計（見下方）。
                // 剔除開啟時特殊列直接隱藏，不會走到這裡。
                // 被點開明細那列的加深底＋黑色細框在 SelectedOverlay 圖層
                // （與銷售表選取格同一套、可同步淡出）；列本身維持原本
                // 底色，overlay 淡出時逐漸透出。
                ...(isSpecial(t)
                  ? { background: SPECIAL_STRIPES, color: "var(--special-text)" }
                  : {}),
                // 左側色條只依最新一筆 vs 前一筆：最新下跌螢光綠粗條 5px
                // （與銷售表粗綠框同步）、最新上漲亮紅粗條 5px，互斥；
                // 特殊列琥珀條 4px 再次。色條永遠在列本身不因選取跳位，
                // overlay 上複刻一份蓋住選取框左緣（同舊版色條蓋框）。
                boxShadow:
                  latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                  latestDownKeys.has(txUnitKey(t))
                    ? "inset 5px 0 0 var(--down)"
                    : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                        latestUpKeys.has(txUnitKey(t))
                      ? "inset 5px 0 0 var(--rise-frame)"
                      : isSpecial(t)
                        ? "inset 4px 0 0 var(--special-accent)"
                        : undefined,
              }}
            >
              {selectedKey === `${t.building}|${t.unit}|${t.floor}` && (
                <SelectedOverlay
                  closing={sheetClosing}
                  background={
                    isSpecial(t) ? "var(--selected-overlay)" : "var(--selected-bg)"
                  }
                  boxShadow={[
                    latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                    latestDownKeys.has(txUnitKey(t))
                      ? "inset 5px 0 0 var(--down)"
                      : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                          latestUpKeys.has(txUnitKey(t))
                        ? "inset 5px 0 0 var(--rise-frame)"
                        : isSpecial(t)
                          ? "inset 4px 0 0 var(--special-accent)"
                          : null,
                    "inset 0 0 0 3px var(--selected-frame)",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                />
              )}
              <span className="relative z-[1] min-w-0 flex-1">
                {/* 戶型列：左戶別／格局、右漲跌徽章固定欄位；
                    價格欄固定寬度，徽章右緣跨列同位置 */}
                {/* v1.19.9 修膠囊擋字（使用者截圖該社區）：
                    舊版左欄 flex-1 可縮到比內容窄＋戶別 nowrap，
                    戶別溢出鑽到 shrink-0 漲跌膠囊底下被擋，
                    「3房」也被擠拆成兩行。改整列 flex-wrap：
                    戶別／轉手／房型／王徽章／漲跌膠囊各自是
                    flex item，空間不足時整個 item 換到下一行，
                    永不重疊；房型與各徽章 whitespace-nowrap
                    不拆字；長戶別本身可換行（overflow-wrap
                    anywhere＋min-w-0，不截斷）。膠囊 ml-auto
                    維持右緣對齊，換行時靠右落在下一行。 */}
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold leading-5">
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    <UnitLabel
                      building={t.building}
                      unit={t.unit}
                      floor={t.floor}
                      dimmed={isSpecial(t)}
                      withBuilding
                      structure={structure}
                    />
                  </span>
                  {(historyCounts.get(txUnitKey(t)) ?? 0) > 1 && (
                    <ResaleBadge count={historyCounts.get(txUnitKey(t)) ?? 0} />
                  )}
                  <span
                    className="shrink-0 whitespace-nowrap font-normal"
                    style={{ color: isSpecial(t) ? "var(--special-dim)" : "var(--dim)" }}
                  >
                    {roomType(t, slug)}
                  </span>
                  {middleSpecialNotes.get(t.id) && (
                    <span className="shrink-0 whitespace-nowrap">
                      <MiddleSpecialChip
                        text={middleSpecialNotes.get(t.id)?.chip ?? ""}
                      />
                    </span>
                  )}
                  {t.id === kingSellTxId && <KingRowBadge kind="profit" />}
                  {t.id === lossKingSellTxId && <KingRowBadge kind="loss" />}
                  {latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                  latestDownKeys.has(txUnitKey(t)) ? (
                    <span className="ml-auto shrink-0">
                      <HistoryChangeBadge kind="down" pct={changeByTxId.get(t.id)?.pct ?? null} diffWan={changeByTxId.get(t.id)?.diffWan ?? null} />
                    </span>
                  ) : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                    latestUpKeys.has(txUnitKey(t)) ? (
                    <span className="ml-auto shrink-0">
                      <HistoryChangeBadge kind="up" pct={changeByTxId.get(t.id)?.pct ?? null} diffWan={changeByTxId.get(t.id)?.diffWan ?? null} />
                    </span>
                  ) : null}
                </span>
                <span
                    className="tnum mt-1 block text-xs leading-4 [overflow-wrap:anywhere]"
                    style={{ color: isSpecial(t) ? "var(--special-dim)" : "var(--dim)" }}
                  >
                  {rocToAd(t.tradeDate)}
                  {doorplateOf(t) && <span> · 門牌{doorplateOf(t)}</span>}
                </span>
                <span className="mt-1.5 block">
                  <PingChips t={t} />
                </span>
              </span>
              {/* 價格欄固定寬度 76px（狀態膠囊「實價已登錄」約 71px）：
                  左欄右緣固定，漲跌徽章跨列同位置；內容右對齊不變 */}
              <span className="tnum relative z-[1] flex w-[76px] shrink-0 flex-col items-end gap-1 text-right">
                <span className="block whitespace-nowrap text-sm font-bold leading-5">
                  {fmtInt(t.totalPriceWan)} 萬
                </span>
                <span
                  className="block whitespace-nowrap text-xs font-semibold leading-4"
                  style={{
                    color: isSpecial(t) && excludeSpecial ? "var(--special-text)" : "var(--unit-price)",
                  }}
                >
                  {fmt(t.unitPriceWan)} 萬/坪
                </span>
                {unitPriceBasis(t) !== "none" && (
                  <span
                    className="block whitespace-nowrap text-[10px] font-semibold leading-3"
                    style={{
                      color:
                        isSpecial(t) && excludeSpecial
                          ? "var(--special-text)"
                          : "var(--unit-price)",
                    }}
                  >
                    （{UNIT_PRICE_BASIS_LABEL[unitPriceBasis(t)]}）
                  </span>
                )}
                <span
                  className="whitespace-nowrap rounded-full px-2 py-0.5 text-center text-[11px] font-semibold leading-4"
                  style={
                    isSpecial(t)
                      ? { background: "var(--special-tag-bg)", color: "var(--special-tag-text)" }
                      : { background: "var(--success-bg)", color: "var(--success)" }
                  }
                >
                  {isSpecial(t) ? specialLabel(t) : "實價已登錄"}
                </span>
              </span>
            </button>
            </div>
          ))
        )}
        {/* 分頁列與明細同一個卡片容器：緊貼最後一列下方、同底色同圓角，
            比照主控版版號歷程表格的分頁呈現，不另外分開成獨立區塊。 */}
        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          total={filtered.length}
          perPage={prefs.perPage}
          onPage={changePage}
          onPerPage={changePerPage}
          onCaptureAnchor={capturePageAnchor}
        />
      </div>
    </div>
  );
}

function KeyStatCard({
  label,
  value,
  unit,
  sub,
  accent,
  muted,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  accent?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex h-full min-w-0 flex-col rounded-2xl bg-[var(--surface2)] px-3 py-3">
      <span className="text-[11px] leading-tight text-[var(--dim)]">{label}</span>
      <span className="tnum mt-1.5 flex flex-wrap items-baseline gap-x-1">
        <span
          className={
            muted
              ? "whitespace-nowrap text-base font-semibold leading-tight text-[var(--dim)]"
              : "whitespace-nowrap font-bold leading-none"
          }
          style={{
            ...(accent && !muted ? { color: "var(--unit-price)" } : {}),
            ...(muted
              ? {}
              : { fontSize: metricFontSize(unit ? `${value} ${unit}` : value, 22, 84, 14) }),
          }}
        >
          {value}
        </span>
        {unit && !muted && <span className="text-[11px] text-[var(--dim)]">{unit}</span>}
      </span>
      {sub && <span className="mt-1.5 text-[11px] leading-snug text-[var(--dim)]">{sub}</span>}
    </div>
  );
}

const CHART_MAX_MONTHS = 240;

/* ---------- AI 分析近期社區概況（走勢圖正上方） ----------
   內容由該社區已匯入成交明細即時計算（資料更新自動重算、不寫死），
   排除特殊交易、店面／一樓、解約與疑重複（與走勢圖同口徑）；
   不寫學區、交通、未來建設等明細裡沒有的外部資訊。
   時間窗口統一最近兩年（近 24 個月，一年筆數太少、中位數易被
   單筆帶著跑），與再前 24 個月（2–4 年前）比較；轉手同為近 2 年。
   門檻：單價中位漲逾 3%＝價格撐住、±3% 內＝大致持平、
   跌逾 3%＝價格鬆動；近 2 年成交少於 5 筆＝筆數不足
   不下漲跌結論（量縮觀望）；近 2 年筆數不到前 2 年一半且漲跌
   在 ±3% 內＝量縮觀望。
   新案／歷史不足 4 年、前 2 年少於 5 筆時不因此不判斷：改比
   該社區自身銷售期間的開賣初期 vs 近期（曆月制，初期＝最早
   成交月起首 6 個月、近期＝最新成交月往前 6 個月，某案甲即
   2025/4–9 對 2026/5–10）；任一期少於 5 筆改首 12 個月 vs
   近 12 個月，再不足才明示筆數不足。期間太短、初期與近期
   重疊過多（首 6／近 6 需期間至少 12 個月不重疊、首 12／
   近 12 需至少 18 個月）不硬湊比較。初期與近期成交戶別／
   房型組成可能不同，卡面短註與 ⓘ 提醒；銷售速度（首 6 月
   vs 近 6 月筆數）只作輔助，結論主依據仍是單價中位變化。
   歷史足夠且前 2 年至少 5 筆者維持近 2 年 vs 前 2 年口徑。 */
function AiCommunitySummary({
  transactions,
  info,
  pairs,
  presale,
}: {
  transactions: Tx[];
  info: ProjInfo;
  pairs: ResalePair[];
  presale: PresaleSales;
}) {
  const isPresale = knownPropertyType(info.propertyType).includes("預售");
  const now = new Date();
  const cutoffMs = (yearsAgo: number) =>
    Date.UTC(now.getFullYear() - yearsAgo, now.getMonth(), now.getDate());
  const recentStart = cutoffMs(2);
  const prevStart = cutoffMs(4);
  const eligible = transactions.filter(
    (t) =>
      !t.source.includes("疑重複") &&
      !isSpecial(t) &&
      !isCancelledTx(t) &&
      t.unitPriceWan != null,
  );
  const inWindow = (t: Tx, fromMs: number, toMs: number | null) => {
    const ms = tradeDateMs(t.tradeDate);
    return ms != null && ms >= fromMs && (toMs == null || ms < toMs);
  };
  const recent = eligible.filter((t) => inWindow(t, recentStart, null));
  const prev = eligible.filter((t) => inWindow(t, prevStart, recentStart));
  const recentMedian = recent.length
    ? median(recent.map((t) => t.unitPriceWan ?? 0))
    : null;
  const prevMedian = prev.length
    ? median(prev.map((t) => t.unitPriceWan ?? 0))
    : null;
  const changePct =
    recent.length >= 5 && prev.length >= 5 && recentMedian != null && prevMedian
      ? ((recentMedian - prevMedian) / prevMedian) * 100
      : null;

  /* 備援比較（前 2 年不足 5 筆的新案／短歷史社區）：開賣初期 vs
     近期，曆月制錨定最早／最新成交月。首 6／近 6 任一期不足
     5 筆改首 12／近 12；期間太短兩期重疊過多不硬湊。 */
  const eligibleMonths = eligible
    .map((t) => {
      const ms = tradeDateMs(t.tradeDate);
      if (ms == null) return null;
      const d = new Date(ms);
      return monthIdxOf(d.getUTCFullYear(), d.getUTCMonth() + 1);
    })
    .filter((m): m is number => m != null);
  const earliestMonth = eligibleMonths.length ? Math.min(...eligibleMonths) : null;
  const latestMonth = eligibleMonths.length ? Math.max(...eligibleMonths) : null;
  const spanMonths =
    earliestMonth != null && latestMonth != null
      ? latestMonth - earliestMonth + 1
      : 0;
  const inMonthRange = (t: Tx, from: number, to: number) => {
    const ms = tradeDateMs(t.tradeDate);
    if (ms == null) return false;
    const d = new Date(ms);
    const idx = monthIdxOf(d.getUTCFullYear(), d.getUTCMonth() + 1);
    return idx >= from && idx <= to;
  };
  const windowStats = (months: number) => {
    if (earliestMonth == null || latestMonth == null) return null;
    const early = eligible.filter((t) =>
      inMonthRange(t, earliestMonth, earliestMonth + months - 1),
    );
    const late = eligible.filter((t) =>
      inMonthRange(t, latestMonth - months + 1, latestMonth),
    );
    return {
      months,
      early,
      late,
      earlyMedian: early.length
        ? median(early.map((t) => t.unitPriceWan ?? 0))
        : null,
      lateMedian: late.length
        ? median(late.map((t) => t.unitPriceWan ?? 0))
        : null,
      earlyRange: monthRangeLabel(earliestMonth, earliestMonth + months - 1),
      lateRange: monthRangeLabel(latestMonth - months + 1, latestMonth),
    };
  };
  const stats6 = windowStats(6);
  const stats12 = windowStats(12);
  const fallback =
    changePct == null && prev.length < 5 && recent.length >= 5
      ? stats6 &&
        spanMonths >= 12 &&
        stats6.early.length >= 5 &&
        stats6.late.length >= 5 &&
        stats6.earlyMedian
        ? {
            ...stats6,
            pct:
              ((stats6.lateMedian ?? 0) - stats6.earlyMedian) /
              stats6.earlyMedian *
              100,
          }
        : stats12 &&
            spanMonths >= 18 &&
            stats12.early.length >= 5 &&
            stats12.late.length >= 5 &&
            stats12.earlyMedian
          ? {
              ...stats12,
              pct:
                ((stats12.lateMedian ?? 0) - stats12.earlyMedian) /
                stats12.earlyMedian *
                100,
            }
          : null
      : null;
  /* 備援也判不了的原因（期間太短重疊／初期近期筆數不足），
     只在前 2 年不足、近 2 年足夠時才需要向使用者交代。 */
  const fallbackBlocked =
    changePct == null && prev.length < 5 && recent.length >= 5 && !fallback
      ? spanMonths < 12
        ? ("overlap" as const)
        : spanMonths < 18 &&
            (stats12?.early.length ?? 0) >= 5 &&
            (stats12?.late.length ?? 0) >= 5
          ? ("overlap12" as const)
          : ("counts" as const)
      : null;

  /* 口徑變更備註（v1.39.0）：比較兩期（近2年＋前2年，或開賣
     初期＋近期）內有成交與同戶前一筆口徑不同的戶數，中位單價
     漲跌可能混入口徑跳變，卡面與 ⓘ 都要提醒不可直接比。 */
  const basisChangedCount = basisChangedHouseholdsIn(
    transactions,
    fallback ? [...fallback.early, ...fallback.late] : [...recent, ...prev],
  );
  const basisScopeText = fallback ? "開賣初期與近期" : "近2年與前2年";
  const recentPairs = pairs.filter((pair) => {
    const ms = tradeDateMs(pair.sell.tradeDate);
    return ms != null && ms >= recentStart;
  });
  const recentPairMedian = recentPairs.length
    ? median(recentPairs.map((pair) => pair.pct))
    : null;
  const win = recentPairs.filter((pair) => pair.profitWan > 1e-9).length;
  const lose = recentPairs.filter((pair) => pair.profitWan < -1e-9).length;
  const flat = recentPairs.length - win - lose;
  const buy2022Pairs = recentPairs.filter((pair) => {
    const ms = tradeDateMs(pair.buy.tradeDate);
    return ms != null && ms >= Date.UTC(2022, 0, 1);
  });
  const buy2022Median = buy2022Pairs.length
    ? median(buy2022Pairs.map((pair) => pair.pct))
    : null;

  const totalUnits = info.totalUnits ?? null;
  const uniqueHouseholds = new Set(
    transactions
      .filter((t) => !t.source.includes("疑重複") && !isCancelledTx(t))
      .map((t) => txUnitKey(t)),
  ).size;
  const progressCount =
    isPresale && presale.kind === "imported"
      ? presale.countedUnits
      : uniqueHouseholds;
  const progressPct =
    totalUnits != null && totalUnits > 0
      ? (progressCount / totalUnits) * 100
      : null;
  const remainingUnits =
    totalUnits != null ? Math.max(0, totalUnits - progressCount) : null;

  const volumeShrunk = prev.length >= 5 && recent.length < prev.length / 2;
  /* 結論拆短行（v1.9.79）：每段一行靠左，數字與單位不加空格、
     漲跌箭頭與％數渲染時整段不拆行，不被擠到下一行成孤行。 */
  let conclusion: string[];
  let conclusionTone: "blue" | "orange" | "yellow";
  if (recent.length < 5) {
    conclusion = [
      `量縮觀望——近2年僅${recent.length}筆`,
      "成交筆數不足，僅供參考，不下漲跌結論",
    ];
    conclusionTone = "yellow";
  } else if (fallback) {
    const head = `近${fallback.months}月中位${fmt(fallback.lateMedian)}萬/坪`;
    const basis = `較開賣首${fallback.months}月（${fallback.early.length}筆・${fmt(fallback.earlyMedian)}萬/坪）`;
    if (fallback.pct < -3) {
      conclusion = [`價格鬆動——${head}`, `${basis}↓下跌${Math.abs(fallback.pct).toFixed(1)}%`];
      conclusionTone = "orange";
    } else if (fallback.pct > 3) {
      conclusion = [`價格撐住——${head}`, `${basis}↑上漲${fallback.pct.toFixed(1)}%`];
      conclusionTone = "blue";
    } else {
      conclusion = [`大致持平——${head}`, `${basis}${signedPct(fallback.pct)}`];
      conclusionTone = "blue";
    }
  } else if (changePct == null || recentMedian == null) {
    const head = `近2年中位${fmt(recentMedian)}萬/坪（${recent.length}筆）`;
    conclusion =
      fallbackBlocked === "overlap"
        ? [`開賣初期——${head}`, `成交期間僅${spanMonths}個月，初期與近期重疊，暫不判斷漲跌`]
        : fallbackBlocked === "overlap12"
          ? [head, `成交期間僅${spanMonths}個月，首12月與近12月重疊過多，暫不判斷漲跌`]
          : fallbackBlocked === "counts"
            ? [head, "開賣初期與近期筆數不足，暫不判斷漲跌"]
            : [head, "前2年筆數不足，暫不判斷漲跌"];
    conclusionTone = "yellow";
  } else if (changePct < -3) {
    conclusion = [
      `價格鬆動——近2年中位${fmt(recentMedian)}萬/坪`,
      `較前2年↓下跌${Math.abs(changePct).toFixed(1)}%`,
    ];
    conclusionTone = "orange";
  } else if (changePct > 3) {
    conclusion = [
      `價格撐住——近2年中位${fmt(recentMedian)}萬/坪`,
      `較前2年↑上漲${changePct.toFixed(1)}%`,
      ...(volumeShrunk ? [`但筆數由${prev.length}筆縮到${recent.length}筆`] : []),
    ];
    conclusionTone = "blue";
  } else if (volumeShrunk) {
    conclusion = [
      `量縮觀望——單價大致持平（${signedPct(changePct)}）`,
      `但筆數由前2年${prev.length}筆縮到${recent.length}筆`,
    ];
    conclusionTone = "yellow";
  } else {
    conclusion = [
      `大致持平——近2年中位${fmt(recentMedian)}萬/坪`,
      `較前2年${signedPct(changePct)}`,
    ];
    conclusionTone = "blue";
  }
  const toneStyle =
    conclusionTone === "blue"
      ? { background: "var(--blue-bg)", color: "var(--blue-tag)" }
      : conclusionTone === "orange"
        ? { background: "var(--orange-bg)", color: "var(--orange)" }
        : { background: "var(--yellow-bg)", color: "var(--yellow-tag)" };

  /* 條列懸掛縮排（v1.9.79 使用者截圖：兩端對齊把字距與標點前
     空白拉開）：色點固定 14px 欄、文字欄左緣跨行切齊同一條線，
     內文一律靠左（.prose-left）、字距正常；每個重點拆短行
     （sub 一行），數字與單位整段不拆行（strong／keep nowrap），
     中文標點前不留空格。 */
  const line = (dotColor: string, children: ReactNode) => (
    <li className="prose-left grid grid-cols-[14px_minmax(0,1fr)] items-start gap-x-2 text-left text-sm leading-[1.55]">
      <span
        aria-hidden
        className="export-badge mt-[7px] h-2 w-2 justify-self-center rounded-full"
        style={{ background: dotColor }}
      />
      <span className="min-w-0">{children}</span>
    </li>
  );
  const sub = (children: ReactNode) => <span className="block">{children}</span>;
  const keep = (children: ReactNode) => (
    <span className="whitespace-nowrap">{children}</span>
  );
  const strong = (text: string) => (
    <strong className="tnum whitespace-nowrap font-extrabold">{text}</strong>
  );
  const trendStrong = (pct: number) => (
    <strong
      className="tnum whitespace-nowrap font-extrabold"
      style={{ color: profitColor(pct) }}
    >
      {pct > 0
        ? `↑上漲${pct.toFixed(1)}%`
        : pct < 0
          ? `↓下跌${Math.abs(pct).toFixed(1)}%`
          : "→持平0.0%"}
    </strong>
  );
  const pctStrong = (pct: number | null) => (
    <strong
      className="tnum whitespace-nowrap font-extrabold"
      style={{ color: profitColor(pct ?? 0) }}
    >
      {pct != null ? signedPct(pct) : "—"}
    </strong>
  );
  /* 結論段落渲染：數字＋單位、箭頭漲跌＋％數（連同前面的
     萬/坪）整段 nowrap，不拆行、不成孤行。 */
  const conclusionNode = (text: string) =>
    text
      .split(
        /((?:萬\/坪）)?[↑↓→](?:上漲|下跌|持平)[\d.]+%|[+\-−]?[\d,]+(?:\.\d+)?(?:萬\/坪|筆|戶|組|個月|%))/g,
      )
      .map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      );

  return (
    <section
      aria-label="AI分析近期社區概況"
      className="prose-left mt-3 rounded-2xl bg-[var(--surface)] p-4 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">
          AI分析近期社區概況
          <span className="ml-2 text-xs font-semibold text-[var(--dim)]">
            最近兩年
          </span>
        </h3>
        <InfoPopover label="AI分析近期社區概況">
          <InfoBlock
            title="計算口徑"
            items={[
              "依本社區已匯入成交明細即時計算",
              "排除特殊交易、店面／一樓、解約與疑重複",
              "近2年（24個月）以今天往前推算，前2年為2–4年前",
              "前2年不足5筆（新案／短歷史）改比開賣初期與近期",
              "初期＝最早成交月起首6個月，近期＝最新成交月往前6個月",
              "任一期不足5筆改首12個月 vs 近12個月",
              "初期與近期戶別／房型組成可能不同，漲跌僅供參考",
              "銷售速度看首6月 vs 近6月筆數，只作輔助",
              "單價為萬/坪中位數，口徑依各筆",
              ...unitPriceBasisInfoItems(
                unitPriceBasisCounts(recent),
                "近2年",
              ),
              ...(prev.length > 0
                ? unitPriceBasisInfoItems(
                    unitPriceBasisCounts(prev),
                    "前2年",
                  )
                : []),
              ...(basisChangedCount > 0
                ? [
                    `⚠ 口徑變更 ${basisChangedCount} 戶：${basisScopeText}有成交與同戶前一筆單價口徑不同（如前筆扣車位→本筆含車位未拆），單價不可直接比，中位漲跌可能混入口徑跳變、不要誤讀，總價不受影響`,
                  ]
                : []),
              "轉手為同戶相鄰兩次一組，看賣出日",
              "不含學區、交通、建設等明細外資訊",
            ]}
          />
          <InfoBlock
            title="判斷門檻"
            items={[
              "漲逾 3%：價格撐住",
              "±3%內：大致持平",
              "跌逾 3%：價格鬆動",
              "近2年少於5筆：筆數不足，不下漲跌結論",
              "筆數不到前2年一半且持平：量縮觀望",
              "前2年少於5筆：改初期 vs 近期，同±3%門檻判斷",
              "期間太短、初期與近期重疊：不硬湊比較",
              "初期與近期皆不足5筆：明示筆數不足，不判斷",
            ]}
          />
        </InfoPopover>
      </div>
      <ul className="mt-2.5 space-y-2">
        {line(
          "var(--bldg-0)",
          recent.length === 0 ? (
            <>
              {sub(<>近2年{isPresale ? "銷售" : "成交"}{strong("0筆")}，成交筆數不足，僅供參考</>)}
            </>
          ) : (
            <>
              {sub(<>近2年{isPresale ? "銷售" : "成交"}{strong(`${recent.length}筆`)}（年均{(recent.length / 2).toFixed(1)}筆）</>)}
              {sub(<>單價中位{strong(`${fmt(recentMedian)}萬/坪`)}</>)}
              {changePct != null && prevMedian != null ? (
                <>{sub(<>較前2年（{prev.length}筆）中位{keep(<>{fmt(prevMedian)}萬/坪，{trendStrong(changePct)}</>)}</>)}</>
              ) : fallback ? (
                <>
                  {sub("無前2年可比，改比開賣初期：")}
                  {sub(<>近{fallback.months}月（{fallback.lateRange}）{strong(`${fallback.late.length}筆`)}，中位{strong(`${fmt(fallback.lateMedian)}萬/坪`)}</>)}
                  {sub(<>較開賣首{fallback.months}月（{fallback.earlyRange}，{fallback.early.length}筆）</>)}
                  {sub(<>中位{keep(<>{fmt(fallback.earlyMedian)}萬/坪，{trendStrong(fallback.pct)}</>)}</>)}
                </>
              ) : fallbackBlocked === "overlap" ? (
                <>{sub(<>成交期間僅{earliestMonth != null && latestMonth != null ? monthRangeLabel(earliestMonth, latestMonth) : ""}共{spanMonths}個月，初期與近期重疊，暫不判斷漲跌</>)}</>
              ) : fallbackBlocked === "overlap12" ? (
                <>{sub(<>成交期間僅{spanMonths}個月，首12月與近12月重疊過多，暫不判斷漲跌</>)}</>
              ) : fallbackBlocked === "counts" ? (
                <>
                  {sub(<>開賣首12月{stats12?.early.length ?? 0}筆、近12月{stats12?.late.length ?? 0}筆</>)}
                  {sub("初期與近期筆數不足，不硬算漲跌")}
                </>
              ) : (
                <>{sub(<>前2年{prev.length}筆，{recent.length < 5 && prev.length < 5 ? "兩期筆數皆不足" : recent.length < 5 ? "近2年筆數不足" : "前2年筆數不足"}，不硬算漲跌</>)}</>
              )}
              {recent.length < 5 && changePct != null && sub("成交筆數不足，僅供參考")}
            </>
          ),
        )}
        {fallback &&
          stats6 &&
          line(
            "var(--bldg-5)",
            <>
              {sub("銷售速度：")}
              {sub(<>開賣首6月{strong(`${stats6.early.length}筆`)}{keep(<>→近6月{strong(`${stats6.late.length}筆`)}</>)}，{stats6.late.length > stats6.early.length ? "去化變快" : stats6.late.length < stats6.early.length ? "去化變慢" : "去化大致持平"}</>)}
            </>,
          )}
        {(!isPresale || recentPairs.length > 0) &&
          line(
            "var(--bldg-1)",
            recentPairs.length === 0 ? (
              <>{sub("近2年無轉手組")}</>
            ) : (
              <>
                {sub(<>近2年轉手{strong(`${recentPairs.length}組`)}，中位獲利率{pctStrong(recentPairMedian)}</>)}
                {sub(keep(`（賺${win}／賠${lose}／平${flat}組）`))}
              </>
            ),
          )}
        {(!isPresale || recentPairs.length > 0) &&
          line(
            "var(--bldg-2)",
            buy2022Pairs.length === 0 ? (
              <>
                {sub("2022年後買入、近2年轉手0組")}
                {sub("無此類轉手可判讀")}
              </>
            ) : (
              <>
                {sub(<>2022年後買入、近2年轉手{strong(`${buy2022Pairs.length}組`)}</>)}
                {sub(<>中位獲利率{pctStrong(buy2022Median)}{buy2022Pairs.length <= 2 ? "（筆數不足，僅供參考）" : ""}</>)}
              </>
            ),
          )}
        {line(
          "var(--bldg-3)",
          totalUnits != null && progressPct != null ? (
            <>
              {sub(<>{isPresale ? "已售進度" : "登錄進度"}{keep(<>{strong(`${progressCount}／${totalUnits}戶`)}（{progressPct.toFixed(1)}%）</>)}，{isPresale ? "未售" : "未登錄"}{keep(`${remainingUnits}戶`)}</>)}
            </>
          ) : (
            <>
              {sub(<>{isPresale ? "已售" : "已登錄"}{strong(`${progressCount}戶`)}，總戶數待查證，不硬算進度</>)}
            </>
          ),
        )}
      </ul>
      <p
        className="prose-left tnum mt-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold leading-[1.55]"
        style={toneStyle}
      >
        {conclusion.map((segment, i) => (
          <span key={i} className="block">
            {i === 0 ? "結論：" : ""}
            {conclusionNode(segment)}
          </span>
        ))}
      </p>
      <p className="prose-left mt-2 text-left text-xs leading-snug text-[var(--dim)]">
        {fallback
          ? "初期與近期戶別／房型組成可能不同，僅供參考"
          : "最近兩年口徑，依明細即時計算，排除特殊交易與店面"}
      </p>
      <BasisChangedNote count={basisChangedCount} scopeText={basisScopeText} />
    </section>
  );
}

/* ---------- 走勢圖共用 template（v1.11.0） ----------
   社區頁單線（UnitPriceTrendChart）與房價比較多線（PriceTrendChart）
   共用同一份點規則，調整一處兩邊生效：線寬 2、可見點半徑依該月筆數
   分級 1.8–2.4（社區頁固定 2、選取 3）、合計點數超過 60 只顯示線條
   ＋選取點、透明點按熱區半徑 14（社區頁依點距縮放、上限 15）。 */
const TREND_CHART_TEMPLATE = {
  lineWidth: 2,
  maxVisiblePoints: 60,
  hitRadius: 14,
  singlePointRadius: 2,
  singleSelectedRadius: 3,
  singleSelectedRingRadius: 5.5,
  selectedRadiusCap: 3,
} as const;
const trendShowPoints = (totalPoints: number) =>
  totalPoints <= TREND_CHART_TEMPLATE.maxVisiblePoints;
const trendPointRadius = (count: number) =>
  count <= 2 ? 1.8 : count <= 5 ? 2 : count <= 10 ? 2.2 : 2.4;

/** 走勢圖平滑曲線（v1.12.19 使用者指定）：monotone cubic
 *  （Fritsch–Carlson）插值，轉折圓滑不尖銳，且不 overshoot
 *  超出相鄰兩點的數值範圍（不捏造高低點）；曲線必過每個
 *  資料點，點位置與數值不變。社區頁單線與房價比較多線共用
 *  這一處；房價比較缺口（無成交月份）段維持直線虛線，只對
 *  連續月份的 run 平滑。 */
function monotoneTrendPath(pts: { x: number; y: number }[]): string {
  const first = pts[0];
  if (!first) return "";
  if (pts.length === 1) return `M ${first.x} ${first.y}`;
  const n = pts.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) { dx.push(0); slope.push(0); continue; }
    const h = b.x - a.x;
    dx.push(h);
    slope.push(h === 0 ? 0 : (b.y - a.y) / h);
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = slope[0] ?? 0;
  m[n - 1] = slope[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const prev = slope[i - 1] ?? 0;
    const next = slope[i] ?? 0;
    m[i] = prev * next <= 0 ? 0 : (prev + next) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const d = slope[i] ?? 0;
    if (d === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const alpha = (m[i] ?? 0) / d;
    const beta = (m[i + 1] ?? 0) / d;
    const s2 = alpha * alpha + beta * beta;
    if (s2 > 9) {
      const tau = 3 / Math.sqrt(s2);
      m[i] = tau * alpha * d;
      m[i + 1] = tau * beta * d;
    }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  let d = `M ${r2(first.x)} ${r2(first.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) continue;
    const h = dx[i] ?? 0;
    const c1x = a.x + h / 3;
    const c1y = a.y + ((m[i] ?? 0) * h) / 3;
    const c2x = b.x - h / 3;
    const c2y = b.y - ((m[i + 1] ?? 0) * h) / 3;
    d += ` C ${r2(c1x)} ${r2(c1y)}, ${r2(c2x)} ${r2(c2y)}, ${r2(b.x)} ${r2(b.y)}`;
  }
  return d;
}

/* 走勢圖最高／最低／最新標籤排版（共用 template 一處，v1.12.1）：
   社區頁單線圖用這套；房價比較多線圖不畫這三個標籤（多社區無單一
   最高／最新可標），日後要加也走同一函式。
   規則：同一點合併成一個標籤、數字只寫一次（最高・最新 104.52）；
   不同點但數值相同且標籤會重疊（例：前一月最高、最新月同價，
   兩標籤黏在一起）也合併到最新點；其餘標籤位置太近時上下錯開，
   不超出圖表邊界、不遮住自己的點、不蓋 y 軸刻度字。 */
type TrendAnnoKind = "max" | "min" | "latest";
interface TrendAnnoInput {
  kind: TrendAnnoKind;
  /** 月份 idx，同 idx 視為同一點合併。 */
  idx: number;
  cx: number;
  cy: number;
  /** 已格式化數值文字（不含單位），合併與等值判定都用它。 */
  valueText: string;
}
interface TrendAnnoLabel {
  key: string;
  text: string;
  /** 文字左緣 x（textAnchor=start）。 */
  x: number;
  /** 文字 baseline y。 */
  y: number;
}
const TREND_ANNO_FONT = 10.5;
/* 標籤明寫「月均」：圖上每點是該月平均單價，最高／最低是月均
   的最高／最低，不是單筆最高／最低（v1.12.47 該社區單筆最高
   105.41、月均最高 98.15，使用者誤讀後澄清）；單筆極值另列
   圖下資訊列與 ⓘ。 */
const TREND_ANNO_NAME: Record<TrendAnnoKind, string> = {
  max: "月均最高",
  min: "月均最低",
  latest: "最新月均",
};
/** 估算標籤寬（viewBox 單位）：全形字一字寬、數字 tabular 約 0.56em，
    略保守放大，重疊判定寧可早一點錯開。 */
const trendAnnoWidth = (text: string) => {
  let w = 0;
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") w += TREND_ANNO_FONT * 0.58;
    else if (ch === ".") w += TREND_ANNO_FONT * 0.3;
    else if (ch === " ") w += TREND_ANNO_FONT * 0.28;
    else w += TREND_ANNO_FONT;
  }
  return w * 1.04;
};
function layoutTrendAnnotations(
  inputs: TrendAnnoInput[],
  bounds: { width: number; height: number; minX: number },
): TrendAnnoLabel[] {
  interface Group {
    idx: number;
    kinds: TrendAnnoKind[];
    cx: number;
    cy: number;
    valueText: string;
  }
  const order: TrendAnnoKind[] = ["max", "min", "latest"];
  const groups: Group[] = [];
  for (const input of inputs) {
    const g = groups.find((x) => x.idx === input.idx);
    if (g) {
      if (!g.kinds.includes(input.kind)) g.kinds.push(input.kind);
    } else {
      groups.push({
        idx: input.idx,
        kinds: [input.kind],
        cx: input.cx,
        cy: input.cy,
        valueText: input.valueText,
      });
    }
  }
  const textOf = (g: Group) =>
    `${order
      .filter((k) => g.kinds.includes(k))
      .map((k) => TREND_ANNO_NAME[k])
      .join("・")} ${g.valueText}`;
  const preferBelow = (g: Group) =>
    g.kinds.includes("min") && !g.kinds.includes("max");
  const clampX = (g: Group) => {
    const w = trendAnnoWidth(textOf(g));
    return Math.min(
      Math.max(g.cx - w / 2, bounds.minX),
      Math.max(bounds.minX, bounds.width - 2 - w),
    );
  };
  const clampY = (y: number) =>
    Math.min(Math.max(y, TREND_ANNO_FONT + 1), bounds.height - 20);
  const preferredY = (g: Group) =>
    clampY(preferBelow(g) ? g.cy + 18 : g.cy - 11);
  const boxesOverlap = (
    a: { x: number; y: number; w: number },
    b: { x: number; y: number; w: number },
  ) =>
    a.x < b.x + b.w + 4 &&
    b.x < a.x + a.w + 4 &&
    Math.abs(a.y - b.y) < TREND_ANNO_FONT + 4.5;

  /* 不同點、數值相同、標籤會重疊：最高／最低併入最新標籤
     （最新同價即並列最高／最低，標在最新點不誤導），只留一個。 */
  const latestGroup = groups.find(
    (g) => g.kinds.length === 1 && g.kinds[0] === "latest",
  );
  if (latestGroup) {
    for (const kind of ["max", "min"] as const) {
      const g = groups.find(
        (x) => x.kinds.length === 1 && x.kinds[0] === kind,
      );
      if (!g || g.valueText !== latestGroup.valueText) continue;
      const merged: Group = {
        ...latestGroup,
        kinds: [...latestGroup.kinds, kind],
      };
      const overlaps = boxesOverlap(
        { x: clampX(g), y: preferredY(g), w: trendAnnoWidth(textOf(g)) },
        {
          x: clampX(merged),
          y: preferredY(merged),
          w: trendAnnoWidth(textOf(merged)),
        },
      );
      if (!overlaps) continue;
      latestGroup.kinds = [...latestGroup.kinds, kind];
      groups.splice(groups.indexOf(g), 1);
    }
  }

  /* 依優先序放：含最高先、含最低次、只有最新最後；放不下就上下
     錯開（同側往外、再換另一側），最後才左右挪。候選位置不得
     遮住自己的點（上方 baseline 至少離點 8、下方至少 15）。 */
  const priority = (g: Group) =>
    g.kinds.includes("max") ? 0 : g.kinds.includes("min") ? 1 : 2;
  const placed: { x: number; y: number; w: number }[] = [];
  const labels: TrendAnnoLabel[] = [];
  for (const g of [...groups].sort((a, b) => priority(a) - priority(b))) {
    const text = textOf(g);
    const w = trendAnnoWidth(text);
    const baseX = clampX(g);
    const prefY = preferredY(g);
    const step = TREND_ANNO_FONT + 4.5;
    const dir = preferBelow(g) ? 1 : -1;
    const otherY = preferBelow(g) ? g.cy - 11 : g.cy + 18;
    const yCandidates = [
      ...new Set(
        [
          prefY,
          prefY + dir * step,
          otherY,
          prefY + dir * step * 2,
          otherY - dir * step,
          prefY + dir * step * 3,
        ].map(clampY),
      ),
    ];
    const xCandidates = [
      baseX,
      Math.max(bounds.minX, baseX - w * 0.7),
      Math.min(Math.max(bounds.minX, bounds.width - 2 - w), baseX + w * 0.7),
    ];
    let chosen: { x: number; y: number } | null = null;
    outer: for (const x of xCandidates) {
      for (const y of yCandidates) {
        if (y > g.cy - 8 && y < g.cy + 15) continue;
        const box = { x, y, w };
        if (placed.some((p) => boxesOverlap(box, p))) continue;
        chosen = { x, y };
        break outer;
      }
    }
    const pos = chosen ?? { x: baseX, y: prefY };
    placed.push({ x: pos.x, y: pos.y, w });
    labels.push({ key: `${g.idx}-${g.kinds.join("-")}`, text, x: pos.x, y: pos.y });
  }
  return labels;
}

function UnitPriceTrendChart({
  projectName,
  toast,
  txs,
  excludeSpecial,
  selection,
  onSelectionChange,
  availableYears,
  draft,
  onDraftChange,
  defaultRange,
}: {
  projectName: string;
  toast: ToastFn;
  txs: Tx[];
  excludeSpecial: boolean;
  /** 共用時間選項（v1.12.53 與銷售表上方／置頂面板／成交明細
   *  同一狀態）：全部／近1/2/3年／逐年多選／自訂起訖年月，
   *  任一處改四處跟上。近 N 年走勢以最新成交月往前 12/24/36
   *  個月（銷售表以資料最新年份、明細以今天，基準口徑不同）。 */
  selection: CommunityDateSelection;
  onSelectionChange: (sel: CommunityDateSelection) => void;
  availableYears: number[];
  /** 自訂區間未套用草稿（四處共用同一份）。 */
  draft: CustomMonthRange | null;
  onDraftChange: (draft: CustomMonthRange | null) => void;
  defaultRange: CustomMonthRange;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [picker, setPicker] = useState<"range" | "years" | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  const model = useMemo(() => {
    const byMonth = new Map<number, number[]>();
    for (const t of txs) {
      if (t.unitPriceWan == null) continue;
      const [y = 0, m = 0] = rocToAd(t.tradeDate).split("/").map(Number);
      if (!y || m < 1 || m > 12) continue;
      const idx = monthIdxOf(y, m);
      const arr = byMonth.get(idx) ?? [];
      arr.push(t.unitPriceWan);
      byMonth.set(idx, arr);
    }
    const months = [...byMonth.keys()].sort((a, b) => a - b);
    const latestIdx = months[months.length - 1] ?? null;
    const earliestIdx = months[0] ?? null;

    let startIdx: number | null = null;
    let endIdx: number | null = null;
    const yearSet =
      selection.mode === "customYears" && selection.years.length
        ? new Set(selection.years)
        : null;
    if (selection.mode === "range" && selection.range) {
      startIdx = monthIdxOf(selection.range.fromYear, selection.range.fromMonth);
      endIdx = monthIdxOf(selection.range.toYear, selection.range.toMonth);
      if (endIdx < startIdx) [startIdx, endIdx] = [endIdx, startIdx];
      // 走勢自訂最長 20 年上限保留：超過只畫前 240 個月（ⓘ 註明）。
      if (endIdx - startIdx + 1 > CHART_MAX_MONTHS)
        endIdx = startIdx + CHART_MAX_MONTHS - 1;
    } else if (yearSet) {
      startIdx = monthIdxOf(Math.min(...selection.years), 1);
      endIdx = monthIdxOf(Math.max(...selection.years), 12);
    } else if (latestIdx != null && earliestIdx != null) {
      endIdx = latestIdx;
      startIdx =
        selection.mode === "all"
          ? earliestIdx
          : Math.max(
              latestIdx -
                (selection.mode === "3y" ? 35 : selection.mode === "2y" ? 23 : 11),
              earliestIdx,
            );
    }

    // x 軸只列有成交的月份：區間內無成交月份不產生點、不佔位置，
    // 有成交月份等距排列、曲線連續連接（標籤顯示實際年月）。
    const points: {
      idx: number;
      label: string;
      short: string;
      avg: number;
      count: number;
    }[] = [];
    if (startIdx != null && endIdx != null) {
      for (let idx = startIdx; idx <= endIdx; idx++) {
        // 逐年多選只畫選定年份的月份，未選年份不產生點。
        if (yearSet && !yearSet.has(Math.floor(idx / 12))) continue;
        const vals = byMonth.get(idx);
        if (!vals?.length) continue;
        points.push({
          idx,
          label: monthLabel(idx),
          short: `${String(Math.floor(idx / 12)).slice(2)}/${(idx % 12) + 1}`,
          avg: vals.reduce((a, b) => a + b, 0) / vals.length,
          count: vals.length,
        });
      }
    }
    const present = points;
    const inRange = txs.filter((t) => {
      if (t.unitPriceWan == null || startIdx == null || endIdx == null)
        return false;
      const [y = 0, m = 0] = rocToAd(t.tradeDate).split("/").map(Number);
      if (!y || m < 1 || m > 12) return false;
      const idx = monthIdxOf(y, m);
      return idx >= startIdx && idx <= endIdx && (!yearSet || yearSet.has(y));
    });
    const basisCounts = unitPriceBasisCounts(inRange);
    /* 口徑變更（v1.39.0）：目前區間內有成交與同戶前一筆計入
       成交口徑不同的戶數（前筆可在區間外），月均跳變可能來自
       口徑而非漲跌；單筆極值該筆命中時另標。判定與房價比較
       同一支 basisChangeByTxIdOf（特殊交易不遮前筆）。 */
    const basisChanges = basisChangeByTxIdOf(txs);
    const basisChangedCount = new Set(
      inRange.filter((t) => basisChanges.has(t.id)).map((t) => txUnitKey(t)),
    ).size;
    /* 區間單筆最高／最低（與圖上月均最高／最低分開標示，避免
       把月均極值誤讀成單筆極值）：一律排除特殊交易（v1.12.57
       使用者要求），不隨刪除特殊交易開關改變——開關關閉時
       月均線含特殊交易，單筆極值仍只看一般成交。 */
    const extreme = (pickMax: boolean) => {
      let best: Tx | null = null;
      for (const t of inRange) {
        if (t.unitPriceWan == null || isSpecial(t)) continue;
        if (
          !best ||
          (pickMax
            ? t.unitPriceWan > (best.unitPriceWan ?? -Infinity)
            : t.unitPriceWan < (best.unitPriceWan ?? Infinity))
        )
          best = t;
      }
      if (!best || best.unitPriceWan == null) return null;
      const [y = 0, m = 0] = rocToAd(best.tradeDate).split("/").map(Number);
      const change = basisChanges.get(best.id);
      return {
        value: best.unitPriceWan,
        basisChange: change
          ? `前筆${UNIT_PRICE_BASIS_LABEL[change.from]}→本筆${UNIT_PRICE_BASIS_LABEL[change.to]}`
          : null,
        idx: monthIdxOf(y, m),
        month: monthLabel(monthIdxOf(y, m)),
        unit:
          best.building === best.unit
            ? `${best.unit}-${best.floor}F`
            : `${best.building}棟${best.unit}-${best.floor}F`,
      };
    };
    return {
      basisCounts,
      basisChangedCount,
      singleMax: extreme(true),
      singleMin: extreme(false),
      points,
      present,
      startIdx,
      endIdx,
      latestIdx,
      dataSpan:
        latestIdx != null && earliestIdx != null ? latestIdx - earliestIdx + 1 : 0,
      totalCount: present.reduce((a, pt) => a + pt.count, 0),
      hasGap:
        startIdx != null &&
        endIdx != null &&
        present.length < endIdx - startIdx + 1,
    };
  }, [txs, selection]);

  const title =
    selection.mode === "1y"
      ? "近一年成交單價走勢"
      : selection.mode === "2y"
        ? "近兩年成交單價走勢"
        : selection.mode === "3y"
          ? "近三年成交單價走勢"
          : selection.mode === "all"
            ? "全部期間成交單價走勢"
            : selection.mode === "customYears"
              ? "選定年份成交單價走勢"
              : "自訂區間成交單價走勢";
  const yearsSummary =
    selection.mode === "customYears"
      ? selection.years.length === 1
        ? `${selection.years[0]}年`
        : `${selection.years.length}個年份`
      : null;
  const rangeLabel =
    selection.mode === "customYears" && yearsSummary
      ? yearsSummary
      : model.startIdx != null && model.endIdx != null
        ? model.startIdx === model.endIdx
          ? monthLabel(model.startIdx)
          : `${monthLabel(model.startIdx)}–${monthLabel(model.endIdx)}`
        : "尚無成交資料";

  /* 控制列與其他三處同一組選項（v1.12.53）：全部／近1/2/3年
     分段列＋自訂區間鈕＋其他年份逐年多選鈕，任一處改四處跟上；
     自訂草稿四處共用，取消清草稿。 */
  const controls = (
    <>
      <div className="mt-3 flex items-stretch gap-2">
        <div
          role="group"
          aria-label="走勢圖區間快捷選項"
          className="grid flex-1 grid-cols-4 rounded-full bg-[var(--surface2)] p-0.5"
        >
          {(
            [
              ["all", "全部"],
              ["1y", "近一年"],
              ["2y", "近兩年"],
              ["3y", "近三年"],
            ] as const
          ).map(([mode, label]) => {
            const active = selection.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                aria-label={`成交單價走勢${label}${mode !== "all" ? "（以最新成交月往前計）" : ""}`}
                onClick={() => {
                  onSelectionChange({
                    ...selection,
                    mode,
                    years: mode === "all" ? [] : selection.years,
                  });
                  setPicker(null);
                }}
                className="pressable whitespace-nowrap rounded-full px-0.5 text-[13px] font-semibold hover:bg-transparent active:bg-transparent"
                style={
                  active
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { color: "var(--dim)" }
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex items-stretch gap-2">
        <button
          type="button"
          aria-expanded={picker === "range"}
          aria-pressed={selection.mode === "range"}
          aria-label={`成交單價走勢自訂區間，目前區間 ${rangeLabel}，點按選擇起始與結束年月`}
          onClick={() => setPicker((cur) => (cur === "range" ? null : "range"))}
          className="pressable tnum flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border px-2 text-sm font-semibold"
          style={
            selection.mode === "range"
              ? { borderColor: "var(--accent)", color: "var(--accent)" }
              : { borderColor: "var(--border)", color: "var(--text)" }
          }
        >
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
          <span className="truncate whitespace-nowrap">
            {selection.mode === "range" ? rangeLabel : "自訂區間"}
          </span>
          <span aria-hidden className="text-xs text-[var(--dim)]">
            {picker === "range" ? "▴" : "▾"}
          </span>
        </button>
        <button
          type="button"
          aria-expanded={picker === "years"}
          aria-pressed={selection.mode === "customYears"}
          aria-label={`成交單價走勢其他年份逐年多選${yearsSummary ? `，目前已選${yearsSummary}` : ""}，點按${picker === "years" ? "收起" : "展開"}`}
          onClick={() => setPicker((cur) => (cur === "years" ? null : "years"))}
          className="pressable tnum flex shrink-0 items-center justify-center gap-1 rounded-full border px-3 text-sm font-semibold"
          style={
            selection.mode === "customYears"
              ? { borderColor: "var(--accent)", color: "var(--accent)" }
              : { borderColor: "var(--border)", color: "var(--text)" }
          }
        >
          <span className="whitespace-nowrap">{yearsSummary ?? "其他年份"}</span>
          <span aria-hidden className="text-xs text-[var(--dim)]">
            {picker === "years" ? "▴" : "▾"}
          </span>
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--dim)]">
        與銷售表、置頂面板、成交明細同一選項，任一處改全跟上；近N年走勢以最新成交月往前計，銷售表以資料最新年份、明細以今天為基準。
      </p>
      {picker === "range" && (
        <div className="mt-2">
          <CustomMonthRangePanel
            label="成交單價走勢"
            noun="成交"
            note="與銷售表、明細同一自訂區間，套用到所有建案；走勢最長顯示 20 年。"
            initial={selection.range ?? defaultRange}
            draft={draft ?? selection.range ?? defaultRange}
            onDraftChange={onDraftChange}
            minYear={availableYears[availableYears.length - 1]}
            maxYear={availableYears[0]}
            maxMonths={CHART_MAX_MONTHS}
            applyAction="顯示該區間成交單價走勢"
            onCancel={() => {
              onDraftChange(null);
              setPicker(null);
            }}
            onApply={(range) => {
              onSelectionChange({ ...selection, mode: "range", range });
              onDraftChange(null);
              setPicker(null);
            }}
          />
        </div>
      )}
      {picker === "years" && (
        <div className="mt-2 border-t border-[var(--border)] pt-2">
          <span className="text-xs font-bold text-[var(--dim)]">逐年多選（只畫選定年份）</span>
          <SalesYearChipList
            availableYears={availableYears}
            selectedYears={selection.years}
            active={selection.mode === "customYears"}
            onToggleYear={(y) => {
              const years = selection.years.includes(y)
                ? selection.years.filter((v) => v !== y)
                : [...selection.years, y].sort((a, b) => b - a);
              onSelectionChange({
                ...selection,
                years,
                mode: years.length ? "customYears" : "all",
              });
            }}
          />
          <div className="mt-2 flex items-center justify-end gap-1">
            <button
              type="button"
              aria-label="清除走勢年份篩選，顯示全部年份"
              onClick={() => {
                onSelectionChange({ ...selection, mode: "all", years: [] });
                setPicker(null);
              }}
              className="pressable rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--accent)]"
            >
              全部年份
            </button>
            <button
              type="button"
              aria-label="完成走勢年份選擇，收起逐年多選"
              onClick={() => setPicker(null)}
              className="pressable rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-[var(--on-accent)]"
            >
              完成
            </button>
          </div>
        </div>
      )}
    </>
  );

  const requestedMonths =
    selection.mode === "1y"
      ? 12
      : selection.mode === "2y"
        ? 24
        : selection.mode === "3y"
          ? 36
          : null;
  /* 區間控制列下方的長說明收進右上方 ⓘ：小標題＋條列短句、一行一重點，
     卡面只留標題、區間控制與圖，不再擠一整段文字。 */
  const header = (
    <>
      <SectionScreenshotTitle
        title={`${projectName}・${title}（區間：${rangeLabel}・${excludeSpecial ? "已剔除特殊交易" : "含特殊交易"}）`}
      />
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">{title}</h3>
        <span className="flex items-center gap-1">
          <SectionScreenshotButton
            baseName={`${projectName}-${title}`}
            toast={toast}
            sectionRef={sectionRef}
            label={`截圖${projectName}${title}區塊`}
          />
        <InfoPopover label="成交單價走勢">
          <InfoBlock
            title="目前區間"
            items={[
              `區間：${rangeLabel}`,
              `共 ${model.totalCount} 筆`,
              `${model.present.length} 個有成交月份`,
              requestedMonths != null &&
                model.dataSpan < requestedMonths &&
                `資料期間不足${selection.mode === "1y" ? "一年" : selection.mode === "2y" ? "兩年" : "三年"}`,
              model.hasGap && "無成交月份不列入",
            ]}
          />
          <InfoBlock
            title="計算方式"
            items={[
              "每點＝該月平均單價（簡單平均）",
              "圖上月均最高／最低是月均極值，不是單筆極值",
              model.singleMax &&
                `區間單筆最高 ${fmt(model.singleMax.value)} 萬/坪（${model.singleMax.month}・${model.singleMax.unit}），菱形點標示`,
              model.singleMin &&
                `區間單筆最低 ${fmt(model.singleMin.value)} 萬/坪（${model.singleMin.month}・${model.singleMin.unit}），菱形點標示`,
              "單位：萬/坪，口徑依各筆",
              ...unitPriceBasisInfoItems(model.basisCounts, "目前區間"),
              ...(model.basisChangedCount > 0
                ? [
                    `⚠ 口徑變更 ${model.basisChangedCount} 戶：目前區間有成交與同戶前一筆單價口徑不同（如前筆扣車位→本筆含車位未拆），單價不可直接比，月均跳變可能來自口徑、不要誤讀漲跌，總價不受影響`,
                  ]
                : []),
              ...(model.singleMax?.basisChange
                ? [
                    `單筆最高該戶口徑變更（${model.singleMax.basisChange}），與前筆單價不可直接比`,
                  ]
                : []),
              ...(model.singleMin?.basisChange
                ? [
                    `單筆最低該戶口徑變更（${model.singleMin.basisChange}），與前筆單價不可直接比`,
                  ]
                : []),
              "點數超過 60 只顯示線條，點按仍可看該月資料",
              excludeSpecial ? "已剔除特殊交易" : "月均含特殊交易",
              "單筆最高／最低一律排除特殊交易",
            ]}
          />
          <InfoBlock
            title="區間設定"
            items={[
              "與銷售表、置頂面板、成交明細同一時間選項",
              "任一處改全部跟上，套用到所有建案",
              "近N年走勢以最新成交月往前計",
              "銷售表以資料最新年份、明細以今天為基準",
              "選項同步，涵蓋範圍基準口徑不同",
              "逐年多選只畫選定年份月份",
              "自訂起訖年月含起訖月整月，走勢最長顯示 20 年",
            ]}
          />
        </InfoPopover>
        </span>
      </div>
      {controls}
    </>
  );

  if (model.present.length === 0) {
    return (
      <section ref={sectionRef} aria-label={title} className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
        {header}
        <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
          {model.dataSpan === 0
            ? `目前沒有可彙總的單價資料（${excludeSpecial ? "已剔除特殊交易" : "含特殊交易"}），查證匯入後顯示。`
            : `${rangeLabel} 這個區間沒有成交單價資料（${excludeSpecial ? "已剔除特殊交易" : "含特殊交易"}），換個區間看看。`}
        </p>
        {model.dataSpan > 0 && selection.mode !== "all" && (
          <button
            type="button"
            aria-label="顯示全部期間成交單價走勢，銷售表與明細時間選項同步回全部"
            onClick={() =>
              onSelectionChange({ ...selection, mode: "all", years: [] })
            }
            className="pressable mt-2 rounded-full px-4 text-sm font-semibold text-[var(--accent)]"
          >
            顯示全部期間
          </button>
        )}
      </section>
    );
  }

  const { points, present } = model;
  const headPt = present[0];
  if (!headPt) return null;
  const maxPt = present.reduce((a, b) => (b.avg > a.avg ? b : a), headPt);
  const minPt = present.reduce((a, b) => (b.avg < a.avg ? b : a), headPt);
  const latestPt = present[present.length - 1] ?? headPt;
  const selected =
    present.find((pt) => pt.idx === selectedIdx) ?? latestPt;

  const W = 360;
  const H = 216;
  const padL = 36;
  const padR = 18;
  const padT = 24;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  /* y 軸範圍含單筆最高／最低：菱形極值點要落在圖內（該社區
     單筆最高 105.41 高於月均最高 98.15，不含會畫到圖外）。 */
  const lo = Math.min(
    ...present.map((pt) => pt.avg),
    ...(model.singleMin ? [model.singleMin.value] : []),
  );
  const hi = Math.max(
    ...present.map((pt) => pt.avg),
    ...(model.singleMax ? [model.singleMax.value] : []),
  );
  const pad = Math.max((hi - lo) * 0.15, 0.8);
  const yMin = lo - pad;
  const yMax = hi + pad;
  const xOf = (i: number) =>
    points.length > 1 ? padL + (i / (points.length - 1)) * plotW : padL + plotW / 2;
  const yOf = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
  const ticks = [0, 1, 2, 3].map((i) => yMin + ((yMax - yMin) * i) / 3);
  const tickDigits = yMax - yMin < 12 ? 1 : 0;
  // 區間拉長時月份標籤隔月顯示，避免擠成一團；首尾必顯示。
  const labelStep = Math.max(1, Math.ceil(points.length / 12));
  const showLabel = (i: number) =>
    i === points.length - 1 ||
    (i % labelStep === 0 && points.length - 1 - i >= labelStep * 0.6);
  const hitR =
    points.length > 1 ? Math.min(15, Math.max(6, plotW / points.length)) : 15;
  /* 自適應顯示點（v1.10.2）：畫面點數超過 60 只留線條＋選取點，
     避免多月份黏成團；熱區與點按查看不變，跨門檻淡入淡出。 */
  const showPoints = trendShowPoints(present.length);

  // 有成交月份等距排列、依序連成一條連續曲線，不因無成交月份斷線；
  // monotone 平滑曲線（共用 template），點位置與數值不變。
  const linePath = monotoneTrendPath(
    points.map((pt, i) => ({ x: xOf(i), y: yOf(pt.avg) })),
  );

  /* 最高／最低／最新標籤走共用排版：同點或同價重疊合併成一個
     （最高・最新 104.52），位置太近自動上下錯開，不黏字。 */
  const annoInput = (
    kind: TrendAnnoKind,
    pt: typeof latestPt,
  ): TrendAnnoInput => ({
    kind,
    idx: pt.idx,
    cx: xOf(Math.max(0, present.findIndex((p) => p.idx === pt.idx))),
    cy: yOf(pt.avg),
    valueText: fmt(pt.avg),
  });
  const annoLabels = layoutTrendAnnotations(
    [annoInput("max", maxPt), annoInput("min", minPt), annoInput("latest", latestPt)],
    { width: W, height: H, minX: padL - 2 },
  );

  /* 單筆最高／最低菱形點標籤（v1.12.47 使用者要求：只有單筆
     最高與最低特別標示，其他點不標）：點落在該筆成交月份的 x、
     單筆單價的 y；標籤最高在點上方、最低在點下方，x 夾在圖內，
     與月均標籤重疊時往外錯開一列。單筆極值與月均極值同點同值
     （該月僅一筆）時月均標籤已標同值，不重複畫菱形標籤。 */
  const singleMarkers = (
    [
      { kind: "max" as const, ext: model.singleMax, monthPt: maxPt },
      { kind: "min" as const, ext: model.singleMin, monthPt: minPt },
    ] as const
  ).flatMap(({ kind, ext, monthPt }) => {
    if (!ext) return [];
    if (ext.idx === monthPt.idx && Math.abs(ext.value - monthPt.avg) < 0.005)
      return [];
    const i = present.findIndex((p) => p.idx === ext.idx);
    if (i < 0) return [];
    const cx = xOf(i);
    const cy = yOf(ext.value);
    const text = `單筆${kind === "max" ? "最高" : "最低"} ${fmt(ext.value)}`;
    const w = trendAnnoWidth(text);
    const x = Math.min(Math.max(cx, padL + w / 2), W - padR - w / 2 + 12);
    let y = kind === "max" ? cy - 11 : cy + 18;
    const overlapsAnno = (yy: number) =>
      annoLabels.some(
        (l) =>
          Math.abs(l.y - yy) < TREND_ANNO_FONT + 4 &&
          x - w / 2 < l.x + trendAnnoWidth(l.text) + 4 &&
          l.x < x + w / 2 + 4,
      );
    for (let guard = 0; guard < 3 && overlapsAnno(y); guard++)
      y += kind === "max" ? -14 : 14;
    y = Math.min(Math.max(y, TREND_ANNO_FONT + 1), H - 20);
    return [{ kind, cx, cy, x, y, text, ext }];
  });

  return (
    <section ref={sectionRef} aria-label={title} className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
      {header}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block h-auto w-full"
        role="img"
        aria-label={`${title}每月平均單價曲線，${rangeLabel}，月均最高 ${maxPt.label} ${fmt(maxPt.avg)} 萬每坪，月均最低 ${minPt.label} ${fmt(minPt.avg)} 萬每坪，最新月均 ${latestPt.label} ${fmt(latestPt.avg)} 萬每坪${model.singleMax ? `，單筆最高 ${model.singleMax.month} ${model.singleMax.unit} ${fmt(model.singleMax.value)} 萬每坪${model.singleMax.basisChange ? `，該戶口徑變更（${model.singleMax.basisChange}），單價不可直接比` : ""}` : ""}${model.singleMin ? `，單筆最低 ${model.singleMin.month} ${model.singleMin.unit} ${fmt(model.singleMin.value)} 萬每坪${model.singleMin.basisChange ? `，該戶口徑變更（${model.singleMin.basisChange}），單價不可直接比` : ""}` : ""}${model.basisChangedCount > 0 ? `，目前區間口徑變更 ${model.basisChangedCount} 戶，單價不可直接比` : ""}`}
      >
        <text x={2} y={12} fontSize={10} fill="var(--dim)">
          萬/坪
        </text>
        {ticks.map((v, i) => (
          <g key={i}>
            <line
              x1={padL}
              x2={W - padR}
              y1={yOf(v)}
              y2={yOf(v)}
              stroke="var(--border)"
              strokeWidth={1}
            />
            <text
              x={padL - 6}
              y={yOf(v) + 3.5}
              fontSize={10}
              textAnchor="end"
              fill="var(--dim)"
              className="tnum"
            >
              {fmt(v, tickDigits)}
            </text>
          </g>
        ))}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--unit-price)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {points.map((pt, i) =>
          showLabel(i) ? (
            <text
              key={`x-${pt.idx}`}
              x={xOf(i)}
              y={H - 8}
              fontSize={9.5}
              textAnchor="middle"
              fill={pt.idx === selected.idx ? "var(--text)" : "var(--dim)"}
              fontWeight={pt.idx === selected.idx ? 700 : 400}
              className="tnum"
            >
              {pt.short}
            </text>
          ) : null,
        )}
        {present.map((pt, i) => {
          const cx = xOf(i);
          const cy = yOf(pt.avg);
          const isSel = pt.idx === selected.idx;
          return (
            <g key={pt.idx}>
              {!showPoints && isSel && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={TREND_CHART_TEMPLATE.singleSelectedRingRadius}
                  fill="none"
                  stroke="var(--unit-price)"
                  strokeWidth={1.5}
                  pointerEvents="none"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isSel ? TREND_CHART_TEMPLATE.singleSelectedRadius : TREND_CHART_TEMPLATE.singlePointRadius}
                fill="var(--unit-price)"
                stroke="var(--surface)"
                strokeWidth={0.8}
                opacity={showPoints || isSel ? 1 : 0}
                style={{ transition: "opacity 250ms ease" }}
                pointerEvents="none"
              />
              <circle
                cx={cx}
                cy={cy}
                r={hitR}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${pt.label} 平均單價 ${fmt(pt.avg)} 萬每坪，共 ${pt.count} 筆`}
                style={{ cursor: "pointer", outline: "none" }}
                onPointerEnter={() => setSelectedIdx(pt.idx)}
                onClick={() => setSelectedIdx(pt.idx)}
                onFocus={() => setSelectedIdx(pt.idx)}
              >
                <title>{`${pt.label} 平均 ${fmt(pt.avg)} 萬/坪・${pt.count} 筆`}</title>
              </circle>
            </g>
          );
        })}
        {/* 最高／最低／最新標籤最後畫、壓在線條上方；底色描邊讓字
            跨過線條／格線時仍清楚，不擋點按熱區。 */}
        {annoLabels.map((label) => (
          <text
            key={label.key}
            x={label.x}
            y={label.y}
            fontSize={TREND_ANNO_FONT}
            fontWeight={700}
            textAnchor="start"
            fill="var(--text)"
            stroke="var(--surface)"
            strokeWidth={3}
            paintOrder="stroke"
            pointerEvents="none"
            className="tnum"
          >
            {label.text}
          </text>
        ))}
        {/* 單筆最高／最低菱形點＋標籤（藍色，與紅色月均線區分，
            形狀加文字不只靠顏色）；其他月份點不標數值。 */}
        {singleMarkers.map((mk) => (
          <g key={`single-${mk.kind}`} pointerEvents="none">
            <path
              d={`M ${mk.cx} ${mk.cy - 6} L ${mk.cx + 6} ${mk.cy} L ${mk.cx} ${mk.cy + 6} L ${mk.cx - 6} ${mk.cy} Z`}
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth={1.2}
            />
            <text
              x={mk.x}
              y={mk.y}
              fontSize={TREND_ANNO_FONT}
              fontWeight={800}
              textAnchor="middle"
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth={3}
              paintOrder="stroke"
              className="tnum"
            >
              {mk.text}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex min-h-6 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="tnum text-sm" role="status">
          <span className="font-bold">{selected.label}</span> 平均{" "}
          <span className="font-bold" style={{ color: "var(--unit-price)" }}>
            {fmt(selected.avg)} 萬/坪
          </span>
          <span className="text-[var(--dim)]">・{selected.count} 筆</span>
        </p>
        <p className="text-xs text-[var(--dim)]">點按月份查看</p>
      </div>
      {(model.singleMax || model.singleMin) && (
        <p className="tnum mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
          圖上為每月平均；
          {model.singleMax &&
            `單筆最高 ${fmt(model.singleMax.value)} 萬/坪（${model.singleMax.month}・${model.singleMax.unit}）`}
          {model.singleMax && model.singleMin && "・"}
          {model.singleMin &&
            `單筆最低 ${fmt(model.singleMin.value)} 萬/坪（${model.singleMin.month}・${model.singleMin.unit}）`}
          {(model.singleMax?.basisChange || model.singleMin?.basisChange) && (
            <span style={{ color: "var(--yellow-tag)" }}>
              {" "}
              ⚠{" "}
              {[
                model.singleMax?.basisChange &&
                  `單筆最高該戶口徑變更（${model.singleMax.basisChange}）`,
                model.singleMin?.basisChange &&
                  `單筆最低該戶口徑變更（${model.singleMin.basisChange}）`,
              ]
                .filter(Boolean)
                .join("・")}
              ，單價不可直接比
            </span>
          )}
        </p>
      )}
      <BasisChangedNote count={model.basisChangedCount} scopeText="目前區間" />
    </section>
  );
}

function SourceSummaries({ info }: { info: ProjInfo }) {
  // 通用來源摘要陣列：每一列通用呈現，出廠預設只帶內政部
  // 一列（加使用者提供的來源連結），加入其他來源就多一列。
  const summaries: SourceSummary[] =
    info.sourceSummaries && info.sourceSummaries.length > 0
      ? info.sourceSummaries
      : [
          ...(info.sourceLinks ?? []).map((link) => ({
            source: link.label,
            url: link.url,
            status: "pending" as const,
            note: "待查證",
          })),
          {
            source: "內政部實價登錄",
            url: "https://plvr.land.moi.gov.tw/",
            status: "pending" as const,
            note: info.moiNote || "待查證",
          },
        ];
  return (
    <section aria-label="資料來源" className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
      <h3 className="text-base font-bold">資料來源</h3>
      <p className="mt-1 text-xs text-[var(--dim)]">
        各來源並列，筆數與均價分開顯示、不合併；出廠預設只有內政部實價登錄，加入其他來源後逐列顯示。
      </p>
      <div className="mt-3 space-y-3">
        {summaries.map((s) => (
          <div key={s.source} className="rounded-xl bg-[var(--surface2)] p-3">
            <div className="flex items-center justify-between gap-2">
              {s.url ? (
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-bold text-[var(--accent)] underline"
                >
                  {s.source}
                </a>
              ) : (
                <span className="text-sm font-bold">{s.source}</span>
              )}
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold"
                style={
                  s.status === "verified"
                    ? { background: "var(--success-bg)", color: "var(--success)" }
                    : { background: "var(--orange-bg)", color: "var(--orange)" }
                }
              >
                {s.status === "verified" ? "已查證" : "待查證"}
              </span>
            </div>
            {s.status === "verified" ? (
              <p className="tnum mt-1.5 text-sm leading-relaxed">
                {s.count != null ? `${s.count} 筆` : "筆數未列"}
                {s.avgUnitPriceWan != null ? `・均價 ${fmt(s.avgUnitPriceWan)} 萬/坪` : ""}
                {s.minUnitPriceWan != null && s.maxUnitPriceWan != null
                  ? `・單價 ${fmt(s.minUnitPriceWan)}–${fmt(s.maxUnitPriceWan)} 萬/坪`
                  : ""}
                {s.queriedAt ? `・查詢日期 ${s.queriedAt}` : ""}
              </p>
            ) : (
              <p className="mt-1.5 text-sm text-[var(--dim)]">待查證，尚無筆數與均價。</p>
            )}
            {s.note && <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">{s.note}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** 成交明細控制組手動縮合狀態偏好鍵（v1.31.0：只手動縮合／
 *  展開、狀態保留，全社區共用一份、重進還原；與舊共用偏好
 *  本體 txControlsCollapsed 欄位分開，不 resurrect 古代值）。 */
const TX_CONTROLS_COLLAPSED_KEY = "tx-controls-collapsed-manual";

/* memo：首頁資料背景重抓（別的社區匯入/更新）不連帶重繪目前社區頁，
   使用者在別的社區頁完全不受影響、不閃不跳；本社區資料失效時靠
   自己的 query 原地合併更新。props 參照在 App 端固定（useCallback）。 */
const ProjectPage = memo(function ProjectPage({
  slug,
  prefs,
  setPrefs,
  savedPrefs,
  savePref,
  kingBasis,
  onKingBasisChange,
  seedSellWindow,
  seedBuyWindow,
  initialTarget,
  onBack,
  toast,
  darkMode,
  onDarkModeChange,
}: {
  slug: string;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  /** 伺服器偏好全表＋保存（生活機能標準選擇，v1.29.0）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
  /** 獲利王／賠售王排名基準（與獲利率比較頁共用同一伺服器偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 時間條件起始值：帶入外層獲利率比較頁目前條件，社區內改選
   *  只影響本頁、不回寫外層；離開再進重新帶入。 */
  seedSellWindow: CompareSellWindow;
  seedBuyWindow: CompareBuyWindow;
  /** 從最高／最低卡、王卡點進來時定位銷售表該格＋彈 Dialog。 */
  initialTarget?: OpenCellTarget | null;
  onBack: () => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  darkMode: boolean;
  onDarkModeChange: (v: boolean) => void;
}) {
  /* 社區頁時間條件本地狀態：起始帶入外層目前條件；外層偏好晚到
     （重載直接還原社區頁）且使用者尚未在社區內改選時跟著更新
     起始值，改選後只影響本頁、不回寫外層偏好與 session。 */
  const timeWindowTouchedRef = useRef(false);
  const [sellWindow, setSellWindowState] =
    useState<CompareSellWindow>(seedSellWindow);
  const [buyWindow, setBuyWindowState] =
    useState<CompareBuyWindow>(seedBuyWindow);
  useEffect(() => {
    if (timeWindowTouchedRef.current) return;
    setSellWindowState(seedSellWindow);
    setBuyWindowState(seedBuyWindow);
  }, [seedSellWindow, seedBuyWindow]);
  const setSellWindow = (v: CompareSellWindow) => {
    timeWindowTouchedRef.current = true;
    setSellWindowState(v);
  };
  const setBuyWindow = (v: CompareBuyWindow) => {
    timeWindowTouchedRef.current = true;
    setBuyWindowState(v);
  };
  const query = useQuery({
    queryKey: ["project", slug],
    queryFn: () => api.getProject({ slug }),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (q) => (q.state.data?.project?.updateRequested ? 15000 : false),
  });
  const [selected, setSelected] = useState<{
    cell: Cell;
    anchor: HTMLElement;
    txId?: number;
    notice?: string;
  } | null>(null);
  const matrixWrapRef = useRef<HTMLDivElement>(null);
  /* dialog 關閉先播收回被點格子的動畫（DetailSheet closing），
     播完才清 selected 卸載；收回中改點另一格直接切換新格進場。 */
  const [sheetClosing, setSheetClosing] = useState(false);
  const [editingAliases, setEditingAliases] = useState(false);
  /* 明細控制組（v1.31.0 使用者定版比照銷售表）：往下滑不自動
     縮合、無縮合動畫，控制組跟頁面捲走，超過明細過濾區後
     標題列直接顯示小圖示（同銷售表年份鈕），點按開浮動面板
     用同一組控制，離開明細區小圖示與面板消失。縮合只靠手動
     箭頭，狀態存獨立偏好保留（session 優先、次伺服器偏好，
     全社區共用一份、重進還原）；浮動面板開關與控制組可見性
     為本頁暫時狀態。條件數由 TxList 回報給藍點提示。 */
  const txControlsTouchedRef = useRef(
    readViewState().txControlsCollapsed != null,
  );
  const [txControlsCollapsed, setTxControlsCollapsedState] =
    useState<boolean>(
      () =>
        readViewState().txControlsCollapsed ??
        (typeof savedPrefs?.[TX_CONTROLS_COLLAPSED_KEY] === "boolean"
          ? (savedPrefs[TX_CONTROLS_COLLAPSED_KEY] as boolean)
          : false),
    );
  useEffect(() => {
    if (txControlsTouchedRef.current) return;
    const raw = savedPrefs?.[TX_CONTROLS_COLLAPSED_KEY];
    if (typeof raw === "boolean") setTxControlsCollapsedState(raw);
  }, [savedPrefs]);
  const [txControlsPanelOpen, setTxControlsPanelOpen] = useState(false);
  const [txControlsInView, setTxControlsInView] = useState(true);
  const [txActiveControlCount, setTxActiveControlCount] = useState(0);
  /* 過濾後筆數（TxList 回報）：標題旁與已匯入總筆數並列，
     未回報前 null 不顯示，避免先閃一個錯數字。 */
  const [txFilteredCount, setTxFilteredCount] = useState<number | null>(null);
  /* 標題列實際高度：名稱／標籤換行時變高，銷售表與明細置頂列
     依此定位在標題列下方（全幅列貼齊頂部 top-0，高度＋8px
     間隔），不重疊、不浮進標題列；ResizeObserver 跟著換行
     即時更新。 */
  const [headerH, setHeaderH] = useState(56);
  const headerRoRef = useRef<ResizeObserver | null>(null);
  const headerRefCallback = useCallback((el: HTMLElement | null) => {
    headerRoRef.current?.disconnect();
    headerRoRef.current = null;
    if (!el) return;
    setHeaderH(el.offsetHeight);
    const ro = new ResizeObserver(() => setHeaderH(el.offsetHeight));
    ro.observe(el);
    headerRoRef.current = ro;
  }, []);
  const stickyTop = headerH + 8;
  /* 兩顆展開鈕互斥（v1.12.53 使用者截圖）：明細標題右側那顆在
     畫面內可見時，置頂標題列右上那顆隱藏；明細那顆滑出畫面
     （捲進明細深處被置頂列蓋住、或滑回上方明細在畫面下方）
     置頂那顆才出現。IntersectionObserver 以置頂列下緣為可見
     上界（rootMargin 上縮 stickyTop），按鈕露出一半以上算
     可見；0.35/0.65 遲滯帶避免邊界慢捲時兩顆閃爍切換。
     置頂那顆隱藏時原位留等寬空槽，名稱寬度與 … 位置不變、
     切換不跳動。 */
  const [txDetailExpandVisible, setTxDetailExpandVisible] = useState(false);
  const txDetailExpandRoRef = useRef<IntersectionObserver | null>(null);
  const txDetailExpandRefCallback = useCallback(
    (el: HTMLElement | null) => {
      txDetailExpandRoRef.current?.disconnect();
      txDetailExpandRoRef.current = null;
      if (!el) {
        setTxDetailExpandVisible(false);
        return;
      }
      /* 掛載當下同步量測（v1.31.1 修收合閃現）：不等觀察器
         非同步回報，paint 前就把可見狀態定版，標題列小圖示
         不短暫出現再消失；之後捲動仍由觀察器遲滯帶接手。
         收合造成頁面變矮、捲動被夾限時，量到的也是夾限後
         的最終位置。 */
      const rect = el.getBoundingClientRect();
      setTxDetailExpandVisible(
        txDetailExpandVisibility(rect.top, rect.height, stickyTop),
      );
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.intersectionRatio >= 0.65)
            setTxDetailExpandVisible(true);
          else if (entry.intersectionRatio <= 0.35)
            setTxDetailExpandVisible(false);
        },
        {
          root: pageScroller(),
          rootMargin: `-${stickyTop}px 0px 0px 0px`,
          threshold: [0, 0.35, 0.65, 1],
        },
      );
      io.observe(el);
      txDetailExpandRoRef.current = io;
    },
    [stickyTop],
  );
  /* 明細展開鈕只在明細區段內（v1.22.1 使用者截圖：離開成交
     明細、滑回上方基本資料／格局分佈，標題列那顆還在）。
     區塊專屬置頂只服務該區塊（小工具設計定版）：以整個成交
     明細 section 與「置頂標題列下方」可見區的交集判定——
     往上滑出（section 掉到畫面下方）或往下滑過（section 底
     滑到標題列下緣之上）都不算在區段內，標題列展開鈕連同
     等寬空槽一起消失、名稱字級回正常；滑回明細區才再出現。
     縮合狀態本身不動（只靠手動、狀態保留），回明細仍是原
     狀態。銷售表年份鈕同原則已由 matrixStuck（置頂組被表底
     推走即消失）把關，明細小圖示比照同一行為。 */
  const [txSectionEl, setTxSectionEl] = useState<HTMLElement | null>(null);
  const [txSectionInView, setTxSectionInView] = useState(false);
  useEffect(() => {
    if (!txSectionEl) {
      setTxSectionInView(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setTxSectionInView(entry.isIntersecting);
      },
      {
        root: pageScroller(),
        rootMargin: `-${stickyTop}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    io.observe(txSectionEl);
    return () => io.disconnect();
  }, [txSectionEl, stickyTop]);
  /* 離開明細區浮動面板一併關（同銷售表置頂結束面板關閉）。 */
  useEffect(() => {
    if (!txSectionInView) setTxControlsPanelOpen(false);
  }, [txSectionInView]);
  /* 手動縮合／展開（v1.31.1 修收合閃現）：收合當下同步判定
     明細標題展開鈕是否可見、與收合狀態同一批更新，標題列
     小圖示一次到位——明細標題那顆可見就直接留等寬空槽、
     不先閃小圖示再消失；標題那顆不可見（浮動面板收起等）
     小圖示照常直接顯示。展開鈕絕對定位在 section top-2
     （8px）、高 40px，收合不移動明細標題列，收合前量
     section 位置即收合後位置；掛載同步量測再兜底捲動
     夾限與還原情境。 */
  const setTxControlsCollapsed = useCallback(
    (next: boolean) => {
      txControlsTouchedRef.current = true;
      if (next && txSectionEl) {
        const rect = txSectionEl.getBoundingClientRect();
        setTxDetailExpandVisible(
          txDetailExpandVisibility(rect.top + 8, 40, stickyTop),
        );
      } else if (!next) {
        setTxDetailExpandVisible(false);
      }
      setTxControlsCollapsedState(next);
      updateViewState({ txControlsCollapsed: next });
      savePref(
        TX_CONTROLS_COLLAPSED_KEY,
        next,
        "明細控制組狀態保存失敗，下次開啟可能未還原",
      );
    },
    [savePref, stickyTop, txSectionEl],
  );
  /* 標題列小圖示（比照銷售表往下滑過濾變小圖示）：人還在明細
     區段內、控制組已捲出可見區（超過明細過濾區）直接顯示，
     無動畫；縮合中明細標題那顆不可見時也顯示。面板開著時
     保留小圖示再點收起。明細標題那顆可見時標題列留等寬空槽
     互斥（版面不跳），離開區段整顆消失不留空槽。 */
  const txHeaderIconVisible =
    txSectionInView &&
    (txControlsPanelOpen ||
      !txControlsInView ||
      (txControlsCollapsed && !txDetailExpandVisible));
  const txHeaderExpandSlot =
    txSectionInView &&
    (txHeaderIconVisible ||
      (txControlsCollapsed && txDetailExpandVisible));
  const selectedKey = selected
    ? `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`
    : null;
  const handleCell = (cell: Cell, anchor: HTMLElement, txId?: number) => {
    const key = `${cell.building}|${cell.unit}|${cell.floor}`;
    if (
      selected &&
      `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}` ===
        key &&
      selected.txId === txId
    ) {
      setSheetClosing(true);
      return;
    }
    setSheetClosing(false);
    setSelected({ cell, anchor, txId });
  };
  /* 定位到銷售表指定格並彈出該筆 Dialog（最高／最低卡、王卡
     點進來，相當於自己點了那一格）：棟別自動切到該戶所在棟、
     銷售表水平捲動把該欄帶入畫面、整頁捲到該格在置頂標題列
     下方可見，格子呈既有選取狀態，Dialog 內容為指定 txId
     （歷次表標「本次查看」）。銷售表無對應格時仍彈 Dialog
     並短註明示，不跳錯戶。 */
  const locateCell = (target: OpenCellTarget) => {
    const cells = query.data?.cells ?? [];
    const cell = cells.find(
      (c) =>
        c.building === target.building &&
        c.unit === target.unit &&
        c.floor === target.floor,
    );
    if (cell && prefs.building !== cell.building)
      setPrefs({ ...prefs, building: cell.building });
    const key = `${target.building}|${target.unit}|${target.floor}`;
    let attempts = 0;
    const tryLocate = () => {
      attempts += 1;
      const el = document.querySelector<HTMLElement>(
        `[data-cell-key="${CSS.escape(key)}"]`,
      );
      if (cell && !el && attempts < 40) {
        window.setTimeout(tryLocate, 60);
        return;
      }
      if (cell && el) {
        const scrollerEl = el.closest<HTMLElement>(".frozen-table-scroll");
        if (scrollerEl) {
          const er = el.getBoundingClientRect();
          const sr = scrollerEl.getBoundingClientRect();
          scrollerEl.scrollLeft += er.left - sr.left - 76;
        }
        const rect = el.getBoundingClientRect();
        scrollPageTo(Math.max(0, pageScrollTop() + rect.top - 168));
        lastScrollRef.current = pageScrollTop();
        window.setTimeout(() => {
          setSheetClosing(false);
          setSelected({ cell, anchor: el, txId: target.txId });
        }, 90);
        return;
      }
      // 銷售表無此格：捲到銷售表區塊，彈該筆 Dialog 並明示。
      const wrap = matrixWrapRef.current;
      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        scrollPageTo(Math.max(0, pageScrollTop() + rect.top - 76));
        lastScrollRef.current = pageScrollTop();
      }
      window.setTimeout(() => {
        setSheetClosing(false);
        setSelected({
          cell: {
            building: target.building,
            unit: target.unit,
            floor: target.floor,
            status: "registered",
          } as Cell,
          anchor: wrap ?? document.body,
          txId: target.txId,
          notice: "銷售表無此格（位置待查證），以下為該筆成交明細。",
        });
      }, 90);
    };
    window.setTimeout(tryLocate, 60);
  };
  const initialTargetDoneRef = useRef(false);
  useEffect(() => {
    if (!initialTarget || initialTargetDoneRef.current) return;
    if (!query.data?.project) return;
    initialTargetDoneRef.current = true;
    locateCell(initialTarget);
    // locateCell 讀當下 prefs/query，進頁只跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTarget, query.data?.project]);
  const refreshCtl = useStoppableRefresh({
    run: async () => {
      const r = await query.refetch();
      if (r.error) throw r.error;
    },
    queryKeys: [["project", slug]],
    toast,
    successText: "資料已重新整理",
  });
  const refresh = refreshCtl.mutation;
  const updateCtl = useStoppableUpdate(toast);
  const requestUpdate = updateCtl.requestUpdate;
  const updateStopping = updateCtl.stopping.has(slug);

  const data = query.data;
  /* 捲動還原與原地合併錨定：整頁重載後資料一到（paint 前）直接捲回
     session 存的位置，不先閃頂部/首頁；之後本社區背景匯入合併新資料
     時，若內容高度變化把捲動拉走，layout effect 在 paint 前補回使用者
     最後捲到的位置，不跳動。主動點進來時 open() 已把存的位置清零。 */
  const scrollRestoredRef = useRef(false);
  const lastScrollRef = useRef(savedViewScroll(slug));
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        lastScrollRef.current = pageScrollTop();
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
    if (!data?.project) return;
    if (!scrollRestoredRef.current) {
      scrollRestoredRef.current = true;
      const target = savedViewScroll(slug);
      lastScrollRef.current = target;
      if (target > 0) scrollPageTo(target);
      return;
    }
    const target = lastScrollRef.current;
    if (Math.abs(pageScrollTop() - target) > 1) scrollPageTo(target);
  }, [data, slug]);
  /** 同戶歷次交易配對（舊到新，疑重複不列入）與次數，銷售表徽章/明細標記/dialog 共用。 */
  const historyByKey = useMemo(
    () => buildHistory(data?.transactions ?? []),
    [data],
  );
  const historyCounts = useMemo(
    () => new Map([...historyByKey.entries()].map(([k, v]) => [k, v.length])),
    [historyByKey],
  );
  /** 最新交易上漲／下跌的戶（只看最新一筆 vs 前一筆總價）：銷售表
   *  粗框＋左上角 icon＋圖例戶數、明細左粗條與戶型右徽章共用。 */
  const {
    latestDown: latestDownKeys,
    latestUp: latestUpKeys,
  } = useMemo(
    () => historyTrendKeys(historyByKey),
    [historyByKey],
  );
  /** 轉手獲利統計（未套時間條件）：AI 概況卡維持自己的近 2 年口徑，
   *  買入時間下拉選項組數與「無符合」區分也看這份。 */
  const baseProfitStats = useMemo(
    () => resaleProfitStats(historyByKey, slug),
    [historyByKey, slug],
  );
  /* 買入時間實際條件：起始帶入外層；帶入的是預設 2024 年後、
     但本社區最早買入晚於 2024 年（或尚無轉手組）時，2024 年後
     不在動態選項範圍內，起始值改最早買入年份（涵蓋組數與
     2024 年後相同）或全部年份，短註明示實際條件。使用者在
     社區內改選後（touched）一律照選的值，即使落在範圍外也
     保留顯示為目前選項，不自動改掉。 */
  const earliestBuyYear = earliestBuyYearOf(baseProfitStats.pairs);
  const effectiveBuyWindow: CompareBuyWindow =
    !timeWindowTouchedRef.current &&
    buyWindow === DEFAULT_COMPARE_BUY_WINDOW &&
    (earliestBuyYear == null || earliestBuyYear > 2024)
      ? earliestBuyYear == null
        ? "all"
        : `from:${earliestBuyYear}`
      : buyWindow;
  /* 時間條件篩選後的統計（起始帶入外層、社區內可改不回寫）：
     轉手獲利卡組數／賺賠平／中位／房型與獲利王／賠售王同口徑，
     全部／全部時與未過濾數字一致。 */
  const profitStats = useMemo(
    () =>
      filterResaleStatsByTime(baseProfitStats, sellWindow, effectiveBuyWindow),
    [baseProfitStats, sellWindow, effectiveBuyWindow],
  );
  const buyWindowOptions = useMemo(
    () => buyWindowOptionsOf(baseProfitStats.pairs, effectiveBuyWindow),
    [baseProfitStats, effectiveBuyWindow],
  );
  /* 王依目前排名基準從時間條件篩選後的 pairs 選（與比較頁同一支
     pickResaleKing）：轉手獲利卡、銷售表王冠、明細王冠徽章與
     獲利王／賠售王 checkbox 共用同一組王，切換條件或基準一起換，
     不出現卡片與王冠不同戶。 */
  const pickedKing = useMemo(
    () => pickResaleKing(profitStats.pairs, "profit", kingBasis),
    [profitStats, kingBasis],
  );
  const pickedLossKing = useMemo(
    () => pickResaleKing(profitStats.pairs, "loss", kingBasis),
    [profitStats, kingBasis],
  );
  const kingKey = pickedKing ? pickedKing.pair.key : null;
  const lossKingKey = pickedLossKing ? pickedLossKing.pair.key : null;
  /** 銷售表每格固定顯示該戶最新一筆交易（成交日期、單價、總價、
   *  P 標記皆取此筆；特殊交易為最新一筆時維持既有斜紋標示、
   *  剔除 toggle 只影響統計口徑）。只由交易資料依日期排序算出，
   *  不讀 Dialog 查看狀態：Dialog 內切換歷次交易、關閉後，
   *  格子內容永遠是最新一筆。疑重複只在無真實交易時墊底。 */
  const latestTxByKey = useMemo(() => {
    const m = new Map<string, Tx>();
    const sorted = [...(data?.transactions ?? [])].sort(
      (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
    );
    for (const t of sorted) {
      const key = txUnitKey(t);
      if (t.source.includes("疑重複") && m.has(key)) continue;
      m.set(key, t);
    }
    return m;
  }, [data]);

  /* 共用時間選項（v1.12.53 四處同一狀態）：銷售表上方控制組、
     往下滑置頂面板、成交明細時間區間、單價走勢圖共用
     prefs.dateSelection 一份，任一處改其他三處即時跟上，存
     共用偏好全建案記住。銷售表未置頂時年份列在合併區塊下半部
     （全部／近1/2/3年＋自訂區間＋其他年份逐年多選，Matrix
     內渲染）；滑到棟別置頂組置頂時改標題列圓按鈕開同一組
     面板，滑超過銷售表按鈕即消失。選項與戶數由銷售表每戶
     最新一筆成交日期即時推導；銷售表以最新一筆判定淡化、
     明細逐筆過濾、走勢只畫選定期間，近 N 年基準口徑各
     surface 不同（銷售表資料最新年份、明細今天、走勢最新
     成交月），各處說明註明。 */
  const dateSelection = prefs.dateSelection;
  const setDateSelection = (sel: CommunityDateSelection) =>
    setPrefs({ ...prefs, ...dateSelectionPrefsPatch(sel) });
  const yearMode: SalesYearMode =
    dateSelection.mode === "customYears" ? "custom" : dateSelection.mode;
  const selectedYears = dateSelection.years;
  const yearRange = dateSelection.range;
  /* 自訂區間未套用草稿（v1.12.53）：四處共用同一份，任一處改
     年月其他處即時跟上，捲上捲下草稿不消失；null＝跟隨套用值／
     預設草稿，套用或取消清回 null。 */
  const [yearRangeDraft, setYearRangeDraft] =
    useState<CustomMonthRange | null>(null);
  const [yearPanelOpen, setYearPanelOpen] = useState(false);
  /* 捲動隔離（v1.29.4）：年份／價格面板開著鎖背景、面板自捲。 */
  useScrollLock(yearPanelOpen);
  const [yearPanelRangeOpen, setYearPanelRangeOpen] = useState(false);
  const [matrixStuck, setMatrixStuck] = useState(false);
  /* 置頂結束（捲回上方或滑超過銷售表）標題按鈕消失，面板一併關；
     面板關閉時自訂區間展開區一併收起，下次開啟回到選項列表。 */
  useEffect(() => {
    if (!matrixStuck) setYearPanelOpen(false);
  }, [matrixStuck]);
  useEffect(() => {
    if (!yearPanelOpen) setYearPanelRangeOpen(false);
  }, [yearPanelOpen]);
  const yearCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const tx of latestTxByKey.values()) {
      const y = Number(rocToAd(tx.tradeDate).split("/")[0]);
      if (Number.isFinite(y)) m.set(y, (m.get(y) ?? 0) + 1);
    }
    return m;
  }, [latestTxByKey]);
  const availableYears = useMemo(
    () => [...yearCounts.keys()].sort((a, b) => b - a),
    [yearCounts],
  );
  const maxDataYear = availableYears[0] ?? null;
  const activeYears = useMemo<Set<number> | null>(() => {
    if (yearMode === "all" || yearMode === "range" || maxDataYear == null)
      return null;
    if (yearMode === "custom") {
      const picked = selectedYears.filter((y) => yearCounts.has(y));
      return picked.length ? new Set(picked) : null;
    }
    const span = Number(yearMode[0]);
    return new Set(availableYears.filter((y) => y > maxDataYear - span));
  }, [yearMode, selectedYears, yearCounts, availableYears, maxDataYear]);
  const yearFilterActive =
    activeYears != null || (yearMode === "range" && yearRange != null);
  /* 年份條件判定統一走這支：逐年／近年看最新一筆年份；自訂區間
     看起訖年月（含起訖月整月，日期只到年月者以該月 15 日計，
     與獲利率／房價比較時間區間同口徑）。無法解析日期者區間外。 */
  const matchesSalesYear = useCallback(
    (tx: Tx) => {
      if (yearMode === "range" && yearRange) {
        const ms = tradeDateMs(tx.tradeDate);
        return (
          ms != null &&
          ms >= Date.UTC(yearRange.fromYear, yearRange.fromMonth - 1, 1) &&
          ms < Date.UTC(yearRange.toYear, yearRange.toMonth, 1)
        );
      }
      if (!activeYears) return true;
      return activeYears.has(Number(rocToAd(tx.tradeDate).split("/")[0]));
    },
    [yearMode, yearRange, activeYears],
  );
  const yearMatchCount = useMemo(() => {
    if (!yearFilterActive) return 0;
    let n = 0;
    for (const c of data?.cells ?? []) {
      const tx = latestTxByKey.get(`${c.building}|${c.unit}|${c.floor}`);
      if (tx && matchesSalesYear(tx)) n += 1;
    }
    return n;
  }, [yearFilterActive, matchesSalesYear, data, latestTxByKey]);
  /* 總價／單價區間過濾（v1.12.52）：銷售表控制組、置頂面板與
     成交明細共用同一份狀態（prefs.txPriceRanges[slug]）與
     PriceRangeFilter template；預設本社區明細最低／最高（不含特殊交易），
     銷售表以每戶最新一筆判定區間外淡化，明細逐筆過濾。 */
  const priceBounds = useMemo(
    () => txPriceBounds(data?.transactions ?? []),
    [data],
  );
  /* 價格區間未套用草稿 store（v1.12.53）：銷售表上方、置頂面板、
     成交明細三處共用同一份，任一處打字其他處即時跟上；ProjectPage
     以 slug 為 key 重掛，換社區自動換新 store 不帶舊草稿。 */
  const priceDraftStoreRef = useRef<PriceDraftStore | null>(null);
  if (priceDraftStoreRef.current == null)
    priceDraftStoreRef.current = createPriceDraftStore();
  const priceDraftStore = priceDraftStoreRef.current;
  const appliedPriceRange = prefs.txPriceRanges[slug] ?? null;
  const priceFlags = priceBounds
    ? priceRangeActiveFlags(appliedPriceRange, priceBounds)
    : { total: false, unit: false, any: false };
  const matchesPrice = useCallback(
    (tx: Tx) =>
      !priceBounds || matchesTxPriceRange(tx, appliedPriceRange, priceBounds),
    [priceBounds, appliedPriceRange],
  );
  const priceMatchCount = useMemo(() => {
    if (!priceFlags.any) return 0;
    let n = 0;
    for (const c of data?.cells ?? []) {
      const tx = latestTxByKey.get(`${c.building}|${c.unit}|${c.floor}`);
      if (tx && matchesPrice(tx)) n += 1;
    }
    return n;
  }, [priceFlags.any, matchesPrice, data, latestTxByKey]);
  const applyPriceRange = (range: TxPriceRange | null) => {
    const next = { ...prefs.txPriceRanges };
    if (range) next[slug] = range;
    else delete next[slug];
    setPrefs({ ...prefs, txPriceRanges: next });
  };
  const priceSummary =
    priceBounds && priceFlags.any
      ? [
          priceFlags.total &&
            `總價 ${fmtInt(appliedPriceRange?.totalMin ?? priceBounds.totalMin)}–${fmtInt(appliedPriceRange?.totalMax ?? priceBounds.totalMax)}萬`,
          priceFlags.unit &&
            `單價 ${fmt(appliedPriceRange?.unitMin ?? priceBounds.unitMin)}–${fmt(appliedPriceRange?.unitMax ?? priceBounds.unitMax)}萬/坪`,
        ]
          .filter(Boolean)
          .join("、")
      : null;
  /* 自訂區間預設草稿：資料最新年份往前 3 年整段（最新年-2 年
     1 月到最新年 12 月），與近3年涵蓋範圍一致再微調；起始年
     不早於資料最早年份（v1.12.50：該社區只有 2026 年，
     草稿 2026/1–2026/12，不出現無資料的 2024 年）；合併
     區塊與置頂面板共用同一預設。 */
  const minDataYear = availableYears[availableYears.length - 1] ?? null;
  const defaultYearRange: CustomMonthRange = {
    fromYear: Math.max(
      (maxDataYear ?? new Date().getFullYear()) - 2,
      minDataYear ?? (maxDataYear ?? new Date().getFullYear()) - 2,
    ),
    fromMonth: 1,
    toYear: maxDataYear ?? new Date().getFullYear(),
    toMonth: 12,
  };
  const applyYearRange = (range: CustomMonthRange) => {
    setDateSelection({ ...dateSelection, mode: "range", range });
    setYearRangeDraft(null);
  };
  const chooseYearMode = (mode: SalesYearMode) => {
    if (mode === "custom" || mode === "range") return;
    setDateSelection({
      ...dateSelection,
      mode,
      years: mode === "all" ? [] : dateSelection.years,
    });
  };
  const toggleYear = (y: number) => {
    const years = selectedYears.includes(y)
      ? selectedYears.filter((v) => v !== y)
      : [...selectedYears, y].sort((a, b) => b - a);
    setDateSelection({
      ...dateSelection,
      years,
      mode: years.length ? "customYears" : "all",
    });
  };
  const yearSummary =
    yearMode === "all"
      ? null
      : yearMode === "range"
        ? yearRange
          ? compareSellWindowLabel(makeCustomSellWindow(yearRange))
          : null
        : yearMode === "custom"
          ? selectedYears.length === 1
            ? `${selectedYears[0]}年`
            : selectedYears.length > 1
              ? `${selectedYears.length}個年份`
              : null
          : `近${yearMode[0]}年`;
  const yearRangeFullLabel =
    yearMode === "range" && yearRange
      ? customSellRangeLabel(makeCustomSellWindow(yearRange))
      : null;

  const txsAll = (data?.transactions ?? []).filter(
    (t) =>
      !t.source.includes("疑重複") && !(prefs.excludeSpecial && isSpecial(t)),
  );
  const specialCount = (data?.transactions ?? []).filter((t) => isSpecial(t)).length;
  const roomGroups = useMemo(() => {
    const basisChanges = basisChangeByTxIdOf(data?.transactions ?? []);
    const groups = new Map<string, Tx[]>();
    for (const t of txsAll) {
      const key = soldLayoutLabel(t, slug) ?? "格局未顯示";
      groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    const order = [...LAYOUT_ORDER_ALL, "格局未顯示"];
    return [...groups.entries()]
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([label, list]) => {
        const ups = list.map((t) => t.unitPriceWan).filter((n): n is number => n != null);
        // 單價最高／最低一律排除特殊交易（v1.12.57）；店面／透天／
        // 一般事務所本身就是該類別分組，範圍照該組本身顯示。
        const extremeUps =
          label === "店面" || label === "透天" || label === "一般事務所"
            ? ups
            : list
                .filter((t) => !isSpecial(t))
                .map((t) => t.unitPriceWan)
                .filter((n): n is number => n != null);
        const tps = list.map((t) => t.totalPriceWan);
        return {
          label,
          count: list.length,
          basisCounts: unitPriceBasisCounts(list),
          basisChangedCount: new Set(
            list.filter((t) => basisChanges.has(t.id)).map((t) => txUnitKey(t)),
          ).size,
          unitMin: extremeUps.length ? Math.min(...extremeUps) : null,
          unitMax: extremeUps.length ? Math.max(...extremeUps) : null,
          unitAvg: ups.length ? ups.reduce((a, b) => a + b, 0) / ups.length : null,
          unitMedian: ups.length ? median(ups) : null,
          totalMin: tps.length ? Math.min(...tps) : null,
          totalMax: tps.length ? Math.max(...tps) : null,
          totalMedian: tps.length ? median(tps) : null,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, slug, prefs.excludeSpecial]);

  const byBuilding = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txsAll) m.set(t.building, (m.get(t.building) ?? 0) + 1);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, prefs.excludeSpecial]);

  if (query.isPending)
    return <p className="px-4 py-16 text-center text-sm text-[var(--dim)]">載入社區資料中…</p>;
  // 背景重抓失敗但已有資料：照常顯示原資料原地不動，不閃錯誤頁；
  // 只有完全沒資料（首次載入失敗/社區不存在）才顯示錯誤。
  if (!data?.project)
    return (
      <div className="px-4 py-16 text-center">
        <p className="text-sm text-[var(--dim)]">社區資料載入失敗或尚未匯入。</p>
        <button
          type="button"
          aria-label={
            refreshCtl.stopping
              ? "停止中"
              : refresh.isPending
                ? "停止重新整理"
                : "重試載入"
          }
          aria-busy={refresh.isPending}
          disabled={refreshCtl.stopping}
          onClick={refresh.isPending ? refreshCtl.stop : refreshCtl.start}
          className="pressable relative mt-4 h-10 overflow-hidden rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white disabled:opacity-80"
        >
          {refreshCtl.stopping
            ? <StopLabel label="停止中…" faded />
            : refresh.isPending
              ? <StopLabel label="停止重新整理" />
              : "重試"}
          <ActionProgressBar
            phase={phaseOf(refresh.isPending, refreshCtl.completing, false, refreshCtl.stopping)}
          />
        </button>
      </div>
    );

  const proj = data.project;
  const info = proj.data as unknown as ProjInfo;
  const structure = resolveStructure(info, data.cells, data.transactions);
  const buildingCount =
    info.buildingCount ??
    (structure === "single"
      ? 1
      : structure === "multi"
        ? new Set([...data.cells, ...data.transactions].map((r) => r.building)).size || undefined
        : undefined);
  // 棟數以查證值為準：門牌欄呈現（structure=unknown）但 buildingCount
  // 已知多棟時仍顯示「3棟」，不寫待確認。
  const structureLabel =
    buildingCount != null && buildingCount > 1
      ? `${buildingCount}棟`
      : structure === "single"
        ? "單棟"
        : structure === "multi"
          ? "多棟"
          : "待確認";
  const agg = info.aggregate;
  const imported = data.transactions.length;
  const pending = info.status === "pending" || (imported === 0 && !agg);
  const updating =
    (proj.updateRequested || requestUpdate.isPending) && !updateStopping;
  const txs = data.transactions.filter(
    (t) => !t.source.includes("疑重複") && !(prefs.excludeSpecial && isSpecial(t)),
  );
  const unitPrices = txs.map((t) => t.unitPriceWan).filter((n): n is number => n != null);
  // 單價範圍（最高／最低）一律排除特殊交易（v1.12.57 使用者要求），
  // 不隨刪除特殊交易開關改變；均價與筆數維持開關口徑。
  const rangeTxs = txs.filter((t) => !isSpecial(t));
  /* 單價範圍口徑變更備註（v1.39.0）：最新一筆與前筆口徑不同的
     戶數（與房價比較同口徑），範圍卡副標加註不可直接比。 */
  const basisChangedLatest = basisChangedLatestHouseholds(data.transactions);
  const rangeUnitPrices = rangeTxs
    .map((t) => t.unitPriceWan)
    .filter((n): n is number => n != null);
  const totalPrices = txs.map((t) => t.totalPriceWan);
  const useComputed = specialCount > 0;
  const registeredCount = useComputed ? txs.length : (agg?.registeredCount ?? imported);
  const totalUnitsInfo = totalUnitsParts(info);
  const avgUnit = useComputed
    ? unitPrices.length
      ? unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length
      : null
    : (agg?.avgUnitPriceWan ?? agg?.unitPriceAvgWan ??
      (unitPrices.length ? unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length : null));
  const minUnit = useComputed
    ? rangeUnitPrices.length
      ? Math.min(...rangeUnitPrices)
      : null
    : (agg?.minUnitPriceWan ?? agg?.unitPriceMinWan ?? (rangeUnitPrices.length ? Math.min(...rangeUnitPrices) : null));
  const maxUnit = useComputed
    ? rangeUnitPrices.length
      ? Math.max(...rangeUnitPrices)
      : null
    : (agg?.maxUnitPriceWan ?? agg?.unitPriceMaxWan ?? (rangeUnitPrices.length ? Math.max(...rangeUnitPrices) : null));
  const minTotal = useComputed
    ? totalPrices.length
      ? Math.min(...totalPrices)
      : null
    : (agg?.totalPriceMinWan ?? (totalPrices.length ? Math.min(...totalPrices) : null));
  const maxTotal = useComputed
    ? totalPrices.length
      ? Math.max(...totalPrices)
      : null
    : (agg?.totalPriceMaxWan ?? (totalPrices.length ? Math.max(...totalPrices) : null));
  const medianTotal = useComputed
    ? totalPrices.length
      ? median(totalPrices)
      : null
    : (agg?.totalPriceMedianWan ?? (totalPrices.length ? median(totalPrices) : null));

  const subtitle = [proj.city + proj.district, info.address ? splitParenthetical(info.address).main : ""].filter(Boolean).join("・");
  // 銷售表對帳：未登錄戶數扣除無此戶格；不可見戶另列待查證／分布推估。
  const presaleForReconcile = computePresaleSales(info, data.transactions);
  const reconcile = reconcileMatrix(
    info,
    data.cells,
    presaleForReconcile.kind === "imported" ? presaleForReconcile.counted : null,
    data.transactions,
  );

  return (
    <div data-export-page="" className="page-enter mx-auto w-full max-w-3xl px-4 pb-28">
      {/* 建案名稱完整顯示、不截斷：名稱可自然換行，類型/狀態標籤移到名稱下方，
          不擠壓名稱。標題列一列排：返回、名稱＋複製 icon、明細控制
          展開鈕（收合時才出現）、截圖鈕、更新鈕；圓形按鈕共用
          HEADER_ROUND_BUTTON_CLASS，一律 40×40、同中心線、gap-2
          間距一致（v1.12.6 使用者澄清：原本收合大圓跟右邊截圖鈕
          大小不同、高度錯開沒對齊，位置留在標題列只修對齊）。
          展開鈕收合時直接顯示（無槽位裁切，陰影全圓），收合時名稱字級略縮，不擠壓按鈕。 */}
      {/* 置頂 Title 列全幅延展（v1.12.54 使用者附 iOS 設定截圖）：
          -mx-4 抵銷頁面 px-4，貼齊螢幕左右邊緣、無圓角無邊距、
          底部分隔線（.glass-titlebar）；內距 px-4 讓返回與右上
          按鈕對齊下方卡片邊緣。 */}
      <header
        ref={headerRefCallback}
        className="glass-titlebar sticky top-0 z-50 -mx-4 flex flex-wrap items-center gap-2 px-4 py-1.5"
      >
        <BackButton onClick={onBack} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-0.5">
            <h1
              className="tx-header-name min-w-0 break-words font-bold leading-tight"
              style={{
                fontSize: txHeaderExpandSlot
                  ? proj.name.length >= 14
                    ? 14
                    : 15
                  : proj.name.length >= 14
                    ? 15
                    : 16,
                transition: "font-size 380ms cubic-bezier(0.32,0.72,0.24,1)",
              }}
            >
              {proj.name}
            </h1>
            <CopyProjectNameButton name={proj.name} toast={toast} />
          </div>
          {/* 查核膠囊移入右上 … 選單（v1.12.53），標題列只留
              類型與匯入狀態，高度收緊不擠壓按鈕標籤。 */}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <PropertyTypeTag type={info.propertyType} compact />
            <span
              className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={
                pending || updating
                  ? { background: "var(--orange-bg)", color: "var(--orange)" }
                  : { background: "var(--grass-bg)", color: "var(--grass-text)" }
              }
            >
              {updating ? "查證中…" : pending ? "待查證匯入" : "✓ 已匯入"}
            </span>
          </div>
        </div>
        {/* 銷售表成交年份按鈕（v1.12.31，v1.12.34 面板加自訂
            起訖年月區間）：只在棟別置頂組置頂中出現（合併區塊
            已捲出畫面），滑超過銷售表置頂結束即消失；與明細
            縮合／截圖／更新同 40px 高同中心線，一律圓形日曆
            icon 按鈕、不顯示全部日期（v1.39.1 使用者要求，
            比照成交明細收合小圖示），年份／價格篩選生效時
            右上小藍點提示，完整區間在 aria-label 與面板內。
            面板掛標題列下方、不
            透明白底，不被置頂棟別／樓層列擋住；自訂區間展開
            時面板限高內捲，不超出畫面底。面板頂部同放剔除
            特殊交易開關（與銷售表合併區塊同一支
            ExcludeSpecialToggle、同一 prefs 狀態即時同步），
            置頂中不必捲回銷售表上方切換。 */}
        {matrixStuck && availableYears.length > 0 && data.cells.length > 0 && (
          <button
            type="button"
            aria-expanded={yearPanelOpen}
            aria-label={`銷售表成交年份與價格區間篩選，目前${yearRangeFullLabel ? `自訂區間 ${yearRangeFullLabel}` : (yearSummary ?? "全部年份")}${yearFilterActive ? `，符合 ${yearMatchCount} 戶` : ""}${priceSummary ? `，價格區間 ${priceSummary}，符合 ${priceMatchCount} 戶` : ""}，點按選擇年份與價格區間`}
            onClick={() => setYearPanelOpen((v) => !v)}
            className={`${HEADER_ROUND_BUTTON_CLASS} fade-enter text-[var(--accent)]`}
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
            {(yearFilterActive || priceFlags.any) && (
              <span
                aria-hidden
                className="absolute right-[5px] top-[5px] h-2 w-2 shrink-0 rounded-full"
                style={{ background: "var(--accent)" }}
              />
            )}
          </button>
        )}
        {yearPanelOpen && availableYears.length > 0 && (
          <div
            role="group"
            aria-label="銷售表剔除特殊交易開關、成交年份與價格區間"
            data-floating-panel=""
            data-floating-scroll=""
            className="glass-panel pop-enter absolute right-4 top-full z-[70] mt-2 max-h-[calc(100dvh-7rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl p-3 text-left"
            style={{ background: "var(--surface)" }}
          >
            <ExcludeSpecialToggle
              excludeSpecial={prefs.excludeSpecial}
              onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
            />
            <div className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-[var(--border)] pt-2.5">
              <span className="text-sm font-bold">成交年份</span>
              {yearFilterActive && (
                <span className="tnum text-xs font-semibold text-[var(--dim)]">
                  符合 {yearMatchCount} 戶
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  { value: "all", label: "全部" },
                  { value: "1y", label: "近1年" },
                  { value: "2y", label: "近2年" },
                  { value: "3y", label: "近3年" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={yearMode === opt.value}
                  aria-label={`成交年份${opt.label}${opt.value !== "all" && maxDataYear ? `（以資料最新 ${maxDataYear} 年為基準）` : ""}`}
                  onClick={() => {
                    chooseYearMode(opt.value);
                    setYearPanelOpen(false);
                  }}
                  className="pressable inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-[13px] font-bold leading-none"
                  style={
                    yearMode === opt.value
                      ? { background: "var(--accent)", color: "var(--on-accent)" }
                      : { background: "var(--surface2)", color: "var(--dim)" }
                  }
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                aria-expanded={yearPanelRangeOpen}
                aria-pressed={yearMode === "range"}
                aria-label={
                  yearRangeFullLabel
                    ? `成交年份自訂區間 ${yearRangeFullLabel}，點按修改起訖年月`
                    : "成交年份自訂區間，點按選擇起訖年月"
                }
                onClick={() => setYearPanelRangeOpen((v) => !v)}
                className="pressable inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-[13px] font-bold leading-none"
                style={
                  yearMode === "range"
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { background: "var(--surface2)", color: "var(--text)" }
                }
              >
                自訂
              </button>
            </div>
            {yearRangeFullLabel && !yearPanelRangeOpen && (
              <div className="mt-2">
                <button
                  type="button"
                  aria-expanded={false}
                  aria-label={`成交年份自訂區間：${yearRangeFullLabel}，點按修改起訖年月`}
                  onClick={() => setYearPanelRangeOpen(true)}
                  className="pressable tnum inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold"
                  style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
                >
                  自訂區間：{yearRangeFullLabel}
                  <span aria-hidden className="font-semibold opacity-80">
                    修改 ›
                  </span>
                </button>
              </div>
            )}
            {yearPanelRangeOpen && (
              <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--dim)]">
                    自訂區間
                  </span>
                  <span className="text-xs text-[var(--dim)]">
                    區間外格子淡化降彩度
                  </span>
                </div>
                <div className="mt-1.5">
                  <CustomMonthRangePanel
                    bare
                    label="成交年份"
                    noun="成交"
                    initial={yearRange ?? defaultYearRange}
                    draft={yearRangeDraft ?? yearRange ?? defaultYearRange}
                    onDraftChange={setYearRangeDraft}
                    minYear={availableYears[availableYears.length - 1]}
                    maxYear={maxDataYear ?? undefined}
                    applyAction="淡化區間外格子"
                    onCancel={() => {
                      setYearRangeDraft(null);
                      setYearPanelRangeOpen(false);
                    }}
                    onApply={(range) => {
                      applyYearRange(range);
                      setYearPanelOpen(false);
                    }}
                  />
                </div>
              </div>
            )}
            <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
              <span className="text-xs font-bold text-[var(--dim)]">逐年多選</span>
              <SalesYearChipList
                availableYears={availableYears}
                yearCounts={yearCounts}
                selectedYears={selectedYears}
                active={yearMode === "custom"}
                onToggleYear={toggleYear}
              />
            </div>
            {priceBounds && (
              <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold">價格區間</span>
                  <span className="tnum text-xs font-semibold text-[var(--dim)]">
                    {priceFlags.any
                      ? `符合 ${priceMatchCount} 戶`
                      : "區間外格子淡化降彩度"}
                  </span>
                </div>
                <div className="mt-2">
                  <PriceRangeFilter
                    contextLabel="銷售表置頂"
                    bounds={priceBounds}
                    applied={appliedPriceRange}
                    draftStore={priceDraftStore}
                    onApply={applyPriceRange}
                  />
                </div>
              </div>
            )}
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--dim)]">
                {maxDataYear ? `以資料最新 ${maxDataYear} 年為基準` : ""}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label="清除年份篩選，顯示全部年份"
                  onClick={() => {
                    chooseYearMode("all");
                    setYearPanelOpen(false);
                  }}
                  className="pressable rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--accent)]"
                >
                  全部年份
                </button>
                <button
                  type="button"
                  aria-label="完成年份選擇，關閉面板"
                  onClick={() => setYearPanelOpen(false)}
                  className="pressable rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-[var(--on-accent)]"
                >
                  完成
                </button>
              </span>
            </div>
          </div>
        )}
        {/* 明細控制展開鈕（v1.12.8 根治方形陰影）：與截圖／更新
            完全相同 DOM 結構——button 直接是標題列子元素、共用
            HEADER_ROUND_BUTTON_CLASS，不加任何外層槽位、overflow
            hidden 裁切或 transform 包裹。舊版 72px 槽位仍把玻璃
            box-shadow（blur 28px）與 backdrop-filter 裁出方形邊，
            使用者實機隱約仍見正方形。取消槽位寬度動畫：收合時
            直接顯示、不渲染時名稱 flex-1 吸收寬度（截圖／更新
            靠右不移位），無動畫直接出現（v1.31.0 使用者定版：
            往下滑不用動畫、超過明細過濾區直接顯示小圖示，比照
            銷售表年份鈕開浮動面板）。只在成交明細區段內出現
            （txHeaderExpandSlot，v1.22.1）：離開明細區往上或
            往下滑走，整顆連空槽消失，回明細才再出現。 */}
        {txHeaderExpandSlot &&
          (txDetailExpandVisible && !txControlsPanelOpen ? (
            /* 明細標題那顆在畫面內可見，置頂這顆不用顯示
               （v1.12.53 使用者截圖）；原位留等寬空槽，名稱
               寬度、標籤換行與 … 位置全不變，切換不跳動。 */
            <span aria-hidden className="h-10 w-10 shrink-0 self-center" />
          ) : (
            <TxControlsExpandButton
              activeCount={txActiveControlCount}
              expanded={txControlsPanelOpen}
              ariaLabel={`${txControlsPanelOpen ? "收起" : "展開"}成交明細控制組面板${txActiveControlCount > 0 ? `（目前有 ${txActiveControlCount} 項搜尋、排序或過濾條件套用中）` : ""}`}
              onExpand={() =>
                setTxControlsPanelOpen((open) => !open)
              }
            />
          ))}
        {/* 相機按鈕截圖匯出（共用定版）＋ … 選單更新社區資料；
            查證中選單項變停止查證更新。 */}
        <HeaderActionsMenu
          baseName={proj.name}
          toast={toast}
          darkMode={darkMode}
          onDarkModeChange={onDarkModeChange}
          verification={{
            name: proj.name,
            info,
            updatedAt: proj.updatedAt,
          }}
          second={{
            label: "更新社區資料",
            idleSub: "查證資料來源",
            pendingLabel:
              requestUpdate.isPending && requestUpdate.variables === slug
                ? "停止送出更新要求"
                : "停止查證更新",
            pendingSub:
              requestUpdate.isPending && requestUpdate.variables === slug
                ? "送出中…"
                : "查證中…",
            completingLabel: "更新要求已送出",
            completingErrorLabel: "送出更新要求失敗",
            phase: phaseOf(
              requestUpdate.isPending && requestUpdate.variables === slug,
              updateCtl.completing[slug] ?? null,
              updating,
              updateStopping,
            ),
            onSelect: () => {
              const pendingSend =
                requestUpdate.isPending && requestUpdate.variables === slug;
              if (pendingSend || updating) updateCtl.stopUpdate(slug);
              else requestUpdate.mutate(slug);
            },
          }}
        />
      </header>
      {yearPanelOpen && (
        <button
          type="button"
          aria-label="關閉銷售表篩選面板"
          className="fixed inset-0 z-[45] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
          onClick={() => setYearPanelOpen(false)}
        />
      )}

      {subtitle && <p className="mt-4 text-sm text-[var(--dim)]">{subtitle}</p>}

      {updating ? (
        <p
          className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed"
          style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
          role="status"
        >
          已送出更新要求
          {proj.updateRequestedAt ? `（${fmtRequestedAt(proj.updateRequestedAt)}）` : ""}
          <br />
          查證資料來源後匯入；按右上角 … 選單的「停止查證更新」可停止，保留原資料。
        </p>
      ) : pending ? (
        <p
          className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed"
          style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
          role="status"
        >
          狀態「待查證匯入」。
          <br />
          按右上角 … 選單的「更新社區資料」，Muse 才查證資料來源匯入。
        </p>
      ) : (
        agg &&
        imported < agg.registeredCount && (
          <p
            className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium"
            style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
            role="status"
          >
            明細資料待完整匯入：目前已匯入 {imported}／{agg.registeredCount} 筆。
          </p>
        )
      )}

      {!pending && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <StatCard
            accent
            label="單價範圍"
            value={
              minUnit != null && maxUnit != null ? `${fmt(minUnit)}–${fmt(maxUnit)}` : "—"
            }
            sub={`萬/坪・不含特殊交易・${unitPriceBasisCountsText(unitPriceBasisCounts(rangeTxs))}${basisChangedLatest > 0 ? `・⚠口徑變更 ${basisChangedLatest} 戶（最新一筆與前筆口徑不同，單價不可直接比，總價不受影響）` : ""}`}
          />
          <StatCard
            label="總價範圍"
            value={
              minTotal != null && maxTotal != null
                ? `${fmtInt(minTotal)}–${fmtInt(maxTotal)} 萬`
                : "—"
            }
            sub={medianTotal != null ? `中位數 ${fmtInt(medianTotal)} 萬` : undefined}
          />
        </div>
      )}

      {!pending && (
        <AiCommunitySummary
          key={`ai-${slug}`}
          transactions={data.transactions}
          info={info}
          pairs={baseProfitStats.pairs}
          presale={presaleForReconcile}
        />
      )}

      {!pending && (
        <UnitPriceTrendChart
          key={slug}
          projectName={proj.name}
          toast={toast}
          txs={txs}
          excludeSpecial={prefs.excludeSpecial}
          selection={dateSelection}
          onSelectionChange={setDateSelection}
          availableYears={availableYears}
          draft={yearRangeDraft}
          onDraftChange={setYearRangeDraft}
          defaultRange={defaultYearRange}
        />
      )}

      {!pending && (
        <div className="mt-3">
          <ResaleProfitCard
            projectName={proj.name}
            toast={toast}
            stats={profitStats}
            basePairCount={baseProfitStats.pairs.length}
            structure={structure}
            kingBasis={kingBasis}
            onKingBasisChange={onKingBasisChange}
            sellWindow={sellWindow}
            buyWindow={effectiveBuyWindow}
            onSellWindowChange={setSellWindow}
            onBuyWindowChange={setBuyWindow}
            buyWindowOptions={buyWindowOptions}
            onOpenCell={locateCell}
          />
        </div>
      )}

      {data.cells.length > 0 ? (
        <div className="mt-3" ref={matrixWrapRef}>
          <Matrix
            cells={data.cells}
            latestTxByKey={latestTxByKey}
            historyCounts={historyCounts}
            latestDownKeys={latestDownKeys}
            latestUpKeys={latestUpKeys}
            kingKey={kingKey}
            lossKingKey={lossKingKey}
            kingBasis={kingBasis}
            building={prefs.building}
            onBuilding={(b) => setPrefs({ ...prefs, building: b })}
            onCell={handleCell}
            selectedKey={selectedKey}
            sheetClosing={sheetClosing}
            excludeSpecial={prefs.excludeSpecial}
            onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
            structure={structure}
            info={info}
            reconcile={reconcile}
            stickyTop={stickyTop}
            yearFilterActive={yearFilterActive}
            matchesYear={matchesSalesYear}
            yearMode={yearMode}
            onYearMode={chooseYearMode}
            selectedYears={selectedYears}
            onToggleYear={toggleYear}
            yearRange={yearRange}
            onApplyYearRange={applyYearRange}
            yearRangeDraft={yearRangeDraft}
            onYearRangeDraftChange={setYearRangeDraft}
            defaultYearRange={defaultYearRange}
            availableYears={availableYears}
            yearCounts={yearCounts}
            maxDataYear={maxDataYear}
            yearMatchCount={yearMatchCount}
            priceBounds={priceBounds}
            appliedPriceRange={appliedPriceRange}
            priceDraftStore={priceDraftStore}
            onApplyPriceRange={applyPriceRange}
            priceFilterActive={priceFlags.any}
            matchesPrice={matchesPrice}
            priceMatchCount={priceMatchCount}
            onStuckChange={setMatrixStuck}
          />
        </div>
      ) : (
        !pending && (
          <section aria-label="銷售表" className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
            <h3 className="text-base font-bold">銷售表</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              尚無逐戶銷售表資料，已登錄戶別見下方成交明細。
            </p>
          </section>
        )
      )}

      <PresaleSalesCard
        info={info}
        transactions={data.transactions}
        cells={data.cells}
        slug={slug}
      />

      <section aria-label="基本資料" className="mt-5">
        {/* 基本資料一張卡（v1.12.27 使用者要求）：標題、編輯別名、
            三個重點數字與下方清單同一區塊，不再碎成獨立小卡＋清單卡；
            全社區共用此版面。格局分佈維持下方自己一張卡。 */}
        <div className="rounded-2xl bg-[var(--surface)] py-4">
        <div className="flex items-center justify-between gap-2 px-4">
          <h3 className="text-base font-bold">基本資料</h3>
          <button
            type="button"
            aria-label="編輯別名"
            onClick={() => setEditingAliases(true)}
            className="pressable shrink-0 rounded-full bg-[var(--surface2)] px-3.5 text-sm font-semibold text-[var(--accent)]"
          >
            編輯別名
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 px-4">
          <KeyStatCard
            label="已登錄筆數"
            value={agg || imported > 0 ? `${registeredCount}` : "待查證"}
            unit="筆"
            muted={!agg && imported === 0}
            sub={
              !agg && imported === 0
                ? "查證後顯示"
                : useComputed
                  ? prefs.excludeSpecial
                    ? "已剔除特殊交易"
                    : "含特殊交易"
                  : "實價已登錄"
            }
          />
          <KeyStatCard
            accent
            label="均價"
            value={avgUnit != null ? fmt(avgUnit) : "待查證"}
            unit="萬/坪"
            muted={avgUnit == null}
            sub={
              avgUnit == null
                ? "查證後顯示"
                : useComputed
                  ? `明細簡單平均・${prefs.excludeSpecial ? "已剔除特殊交易" : "含特殊交易"}・${unitPriceBasisCountsText(unitPriceBasisCounts(txs))}`
                  : agg?.avgLabel
                    ? agg.avgLabel
                    : agg
                      ? `一年均價・${agg.source}`
                      : "依已匯入明細計算"
            }
          />
          <KeyStatCard
            label="總戶數"
            value={totalUnitsInfo.cardValue ?? "待查證"}
            unit="戶"
            muted={totalUnitsInfo.cardValue == null}
            sub={
              info.totalUnits == null
                ? "查證後顯示"
                : [
                    (agg || imported > 0) && registeredCount <= info.totalUnits
                      ? `已登錄 ${Math.round((registeredCount / info.totalUnits) * 100)}%`
                      : "全社區",
                    totalUnitsInfo.storefront != null && totalUnitsInfo.storefront > 0
                      ? `含店面 ${totalUnitsInfo.storefront} 戶`
                      : null,
                  ]
                    .filter(Boolean)
                    .join("・")
            }
          />
        </div>
        <CommunityBasicInfoTemplate
          proj={proj}
          info={info}
          structureLabel={structureLabel}
        />
        </div>
        {!pending && roomGroups.length > 0 && (
          <LayoutDistributionCard
            info={info}
            transactions={data.transactions}
            cells={data.cells}
            slug={slug}
            priceGroups={roomGroups}
            byBuilding={byBuilding}
            structure={structure}
          />
        )}
      </section>

      {/* 生活機能分析單一社區版（v1.24.0）：基本資料下方、
          成交明細之前；銷售表在基本資料上方，故不放銷售表
          之前。與捷運地圖清單版同一 template。 */}
      <LivingAmenityAnalysis
        mode="single"
        slug={slug}
        name={proj.name}
        toast={toast}
        screenshotTitle={proj.name}
        savedPrefs={savedPrefs}
        savePref={savePref}
      />

      {!pending && (
        <section
          ref={setTxSectionEl}
          aria-label="成交明細"
          className="relative mt-5 rounded-2xl bg-[var(--surface)] p-4"
        >
          {/* 控制組手動縮合後，明細標題列右側也放一顆與置頂標題列
              一模一樣的展開鈕（v1.12.51 使用者截圖紅框下），
              避免只縮到上面沒注意到；絕對定位對齊標題列、
              不佔版面高度，展開/縮合不推擠下方清單，標題
              右側留白避免長筆數說明被按鈕蓋住。兩顆互斥
              （v1.12.53）：這顆可見時置頂那顆隱藏，滑出畫面
              置頂那顆才出現（txDetailExpandRefCallback 偵測）。 */}
          <h3
            className={`mb-3 text-base font-bold ${txControlsCollapsed && !txControlsPanelOpen ? "pr-12" : ""}`}
          >
            成交明細
            <span className="tnum ml-2 text-sm font-normal text-[var(--dim)]">
              已匯入 {imported} 筆
              {agg && imported > agg.registeredCount
                ? `（含疑重複 ${imported - agg.registeredCount} 筆，不計入彙總）`
                : ""}
              {txFilteredCount != null && (
                <span
                  className="ml-2 font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  過濾後 {txFilteredCount} 筆
                </span>
              )}
            </span>
          </h3>
          {txControlsCollapsed && !txControlsPanelOpen && (
            <div ref={txDetailExpandRefCallback} className="absolute right-4 top-2">
              <TxControlsExpandButton
                activeCount={txActiveControlCount}
                ariaLabel={`展開成交明細控制組（成交明細標題列）${txActiveControlCount > 0 ? `，目前有 ${txActiveControlCount} 項搜尋、排序或過濾條件套用中` : ""}`}
                onExpand={() => setTxControlsCollapsed(false)}
              />
            </div>
          )}
          <TxList
            txs={data.transactions}
            slug={slug}
            prefs={prefs}
            setPrefs={setPrefs}
            priceDraftStore={priceDraftStore}
            availableYears={availableYears}
            defaultYearRange={defaultYearRange}
            yearRangeDraft={yearRangeDraft}
            onYearRangeDraftChange={setYearRangeDraft}
            onCell={handleCell}
            selectedKey={selectedKey}
            sheetClosing={sheetClosing}
            excludeSpecial={prefs.excludeSpecial}
            structure={structure}
            historyCounts={historyCounts}
            latestDownKeys={latestDownKeys}
            latestUpKeys={latestUpKeys}
            kingSellTxId={pickedKing ? pickedKing.pair.sell.id : null}
            lossKingSellTxId={
              pickedLossKing ? pickedLossKing.pair.sell.id : null
            }
            kingBasis={kingBasis}
            controlsCollapsed={txControlsCollapsed}
            onControlsCollapsedChange={setTxControlsCollapsed}
            controlsStickyTop={stickyTop}
            controlsPanelOpen={txControlsPanelOpen}
            onControlsPanelOpenChange={setTxControlsPanelOpen}
            onControlsInViewChange={setTxControlsInView}
            onActiveControlCountChange={setTxActiveControlCount}
            onFilteredCountChange={setTxFilteredCount}
          />
        </section>
      )}

      <SourceSummaries info={info} />

      <section aria-label="來源與差異" className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
        <h3 className="text-base font-bold">來源與差異</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {(info.sourceSummaries ?? []).map((s) => (
            <li key={s.source}>
              {s.source}：
              {s.status === "verified"
                ? `${s.count != null ? `${s.count} 筆` : "已查證"}${s.queriedAt ? `（查詢日期 ${s.queriedAt}）` : ""}`
                : "待查證"}

            </li>
          ))}
          {info.matrixNote &&
            (reconcile.phantomCells > 0 || reconcile.nonexistentCells > 0 ? (
              <li>
                銷售表 {reconcile.cells} 格：已登錄 {reconcile.registeredCells}、未登錄{" "}
                {reconcile.unregisteredUnits} 戶、無此戶{" "}
                {reconcile.nonexistentCells + reconcile.phantomCells} 格
                {reconcile.phantomCells > 0
                  ? `（其中 ${reconcile.phantomCells} 格位置待查證，暫顯示未登錄）`
                  : ""}
                {reconcile.firstFloorNonexistentCells > 0
                  ? `；1樓只計店面 ${reconcile.firstFloorStorefrontTotal} 間，1樓住家欄位格 ${reconcile.firstFloorNonexistentCells} 格為無此戶、不計入戶數與未登錄`
                  : ""}
                。{phantomNote(info, reconcile)}
              </li>
            ) : info.matrixNote.invisibleUnits === 0 &&
              info.matrixNote.registered + info.matrixNote.unregistered ===
                info.matrixNote.totalUnits ? (
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、未登錄{" "}
                {info.matrixNote.unregistered}，與總戶數 {info.matrixNote.totalUnits}{" "}
                對帳吻合。
              </li>
            ) : info.matrixNote.invisibleUnits === 0 ? (
              /* 格數與總戶數對不起來：明寫差幾格、位置待查證，
                 不寫對帳吻合。 */
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、未登錄{" "}
                {info.matrixNote.unregistered}；與總戶數 {info.matrixNote.totalUnits} 戶差{" "}
                {Math.abs(
                  info.matrixNote.registered +
                    info.matrixNote.unregistered -
                    info.matrixNote.totalUnits,
                )}{" "}
                格，差額位置待查證，來源差異見下方說明。
              </li>
            ) : (
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、空白未登錄{" "}
                {info.matrixNote.unregistered}；與總戶數 {info.matrixNote.totalUnits} 差{" "}
                {info.matrixNote.invisibleUnits} 戶，位置未可見
                {info.matrixNote.invisibleEstimate === "distribution"
                  ? `，依已知欄位房型分布推估（${info.matrixNote.invisibleEstimateNote ?? "不可見推估"}），房型待查證`
                  : ""}
                。
              </li>
            ))}
          {info.salesReport && (
            <li>
              {info.salesReport.source} {info.salesReport.date} 報導案場已售約{" "}
              {info.salesReport.soldApprox} 戶、當時實價揭露 {info.salesReport.registeredThen}{" "}
              戶、開價 {info.salesReport.askingPrice}
              {agg ? `；與目前 ${agg.registeredCount} 筆為不同時間點，不混算` : ""}。
            </li>
          )}
          {agg?.note && <li>{agg.note}。</li>}
        </ul>
        {(info.discrepancies?.length ?? 0) > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-[var(--accent)] hover:bg-transparent active:bg-transparent">
              差異與未顯示欄位說明
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
              {(info.discrepancies ?? []).map((d) => (
                <li key={d}>
                  {d}
                  {reconcile.phantomCells > 0 &&
                  d.includes(`未登錄${reconcile.unregisteredCells}`) &&
                  !d.includes(`未登錄 ${reconcile.unregisteredUnits}`)
                    ? `（已對帳修正：未登錄 ${reconcile.unregisteredUnits} 戶、無此戶 ${reconcile.phantomCells} 格位置待查證。）`
                    : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mt-3 space-y-2">
          {(info.sources ?? []).map((s) => (
            <p key={s.url + s.label} className="text-sm">
              {s.url ? (
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[var(--accent)] underline"
                >
                  {s.label}
                </a>
              ) : (
                <span className="font-medium">{s.label}</span>
              )}
              {/* note 選填（部分匯入只寫 label／url）：缺 note 不顯示
                  破折號，對帳修正檢查以空字串處理不拋錯（v1.12.12
                  該社區缺 note＋無此戶位置未知整頁空白）。 */}
              {s.note?.trim() ? (
                <span className="text-[var(--dim)]">
                  {" "}
                  — {s.note}
                  {reconcile.phantomCells > 0 &&
                  s.note.includes(`未登錄${reconcile.unregisteredCells}`) &&
                  !s.note.includes(`未登錄${reconcile.unregisteredUnits}`)
                    ? `（已對帳修正：未登錄${reconcile.unregisteredUnits}、無此戶${reconcile.phantomCells}格位置待查證）`
                    : ""}
                </span>
              ) : null}
            </p>
          ))}
        </div>
      </section>

      {selected && (
        <DetailSheet
          cell={selected.cell}
          entryTx={
            (selected.txId != null
              ? data.transactions.find((t) => t.id === selected.txId)
              : undefined) ??
            latestTxByKey.get(
              `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`,
            )
          }
          history={
            historyByKey.get(
              `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`,
            ) ?? []
          }
          projectName={proj.name}
          slug={slug}
          anchor={selected.anchor}
          notice={selected.notice}
          excludeSpecial={prefs.excludeSpecial}
          structure={structure}
          phantomCells={reconcile.phantomCells}
          closing={sheetClosing}
          onRequestClose={() => setSheetClosing(true)}
          onClose={() => {
            setSelected(null);
            setSheetClosing(false);
          }}
        />
      )}
      {editingAliases && (
        <EditAliasesSheet
          slug={slug}
          projectName={proj.name}
          aliases={info.aliases}
          onClose={() => setEditingAliases(false)}
          toast={toast}
        />
      )}
    </div>
  );
});

/* ---------- 新增社區 ---------- */
/** 台灣 22 縣市與其行政區（區／鄉／鎮／市）：縣市、行政區用連動下拉
 *  選單，不自由輸入（小工具設計 Skill 1.44.0）。縣市由北到南排列，
 *  名稱用「台」與既有社區資料一致（台北市、台中市…）。 */
const TAIWAN_AREAS: Record<string, string[]> = {
  台北市: "中正區、大同區、中山區、松山區、大安區、萬華區、信義區、士林區、北投區、內湖區、南港區、文山區".split("、"),
  新北市: "板橋區、三重區、中和區、永和區、新莊區、新店區、土城區、蘆洲區、樹林區、汐止區、鶯歌區、三峽區、淡水區、瑞芳區、五股區、泰山區、林口區、深坑區、石碇區、坪林區、三芝區、石門區、八里區、平溪區、雙溪區、貢寮區、金山區、萬里區、烏來區".split("、"),
  基隆市: "仁愛區、信義區、中正區、中山區、安樂區、暖暖區、七堵區".split("、"),
  桃園市: "桃園區、中壢區、平鎮區、八德區、楊梅區、蘆竹區、大溪區、龍潭區、龜山區、大園區、觀音區、新屋區、復興區".split("、"),
  新竹市: "東區、北區、香山區".split("、"),
  新竹縣: "竹北市、竹東鎮、新埔鎮、關西鎮、湖口鄉、新豐鄉、芎林鄉、橫山鄉、北埔鄉、寶山鄉、峨眉鄉、尖石鄉、五峰鄉".split("、"),
  苗栗縣: "苗栗市、通霄鎮、苑裡鎮、竹南鎮、頭份市、後龍鎮、卓蘭鎮、大湖鄉、公館鄉、銅鑼鄉、南庄鄉、頭屋鄉、三義鄉、西湖鄉、造橋鄉、三灣鄉、獅潭鄉、泰安鄉".split("、"),
  台中市: "中區、東區、南區、西區、北區、西屯區、南屯區、北屯區、豐原區、東勢區、大甲區、清水區、沙鹿區、梧棲區、后里區、神岡區、潭子區、大雅區、新社區、石岡區、外埔區、大安區、烏日區、大肚區、龍井區、霧峰區、太平區、大里區、和平區".split("、"),
  彰化縣: "彰化市、員林市、和美鎮、鹿港鎮、溪湖鎮、二林鎮、田中鎮、北斗鎮、花壇鄉、芬園鄉、大村鄉、永靖鄉、伸港鄉、線西鄉、福興鄉、秀水鄉、埔心鄉、埔鹽鄉、大城鄉、芳苑鄉、竹塘鄉、社頭鄉、二水鄉、田尾鄉、埤頭鄉、溪州鄉".split("、"),
  南投縣: "南投市、埔里鎮、草屯鎮、竹山鎮、集集鎮、名間鄉、鹿谷鄉、中寮鄉、魚池鄉、國姓鄉、水里鄉、信義鄉、仁愛鄉".split("、"),
  雲林縣: "斗六市、斗南鎮、虎尾鎮、西螺鎮、土庫鎮、北港鎮、古坑鄉、大埤鄉、莿桐鄉、林內鄉、二崙鄉、崙背鄉、麥寮鄉、東勢鄉、褒忠鄉、台西鄉、元長鄉、四湖鄉、口湖鄉、水林鄉".split("、"),
  嘉義市: "東區、西區".split("、"),
  嘉義縣: "太保市、朴子市、布袋鎮、大林鎮、民雄鄉、溪口鄉、新港鄉、六腳鄉、東石鄉、義竹鄉、鹿草鄉、水上鄉、中埔鄉、竹崎鄉、梅山鄉、番路鄉、大埔鄉、阿里山鄉".split("、"),
  台南市: "中西區、東區、南區、北區、安平區、安南區、永康區、歸仁區、新化區、左鎮區、玉井區、楠西區、南化區、仁德區、關廟區、龍崎區、官田區、麻豆區、佳里區、西港區、七股區、將軍區、學甲區、北門區、新營區、後壁區、白河區、東山區、六甲區、下營區、柳營區、鹽水區、善化區、大內區、山上區、新市區、安定區".split("、"),
  高雄市: "新興區、前金區、苓雅區、鹽埕區、鼓山區、旗津區、前鎮區、三民區、楠梓區、小港區、左營區、仁武區、大社區、岡山區、路竹區、阿蓮區、田寮區、燕巢區、橋頭區、梓官區、彌陀區、永安區、湖內區、鳳山區、大寮區、林園區、鳥松區、大樹區、旗山區、美濃區、六龜區、內門區、杉林區、甲仙區、桃源區、那瑪夏區、茂林區、茄萣區".split("、"),
  屏東縣: "屏東市、潮州鎮、東港鎮、恆春鎮、萬丹鄉、長治鄉、麟洛鄉、九如鄉、里港鄉、鹽埔鄉、高樹鄉、萬巒鄉、內埔鄉、竹田鄉、新埤鄉、枋寮鄉、新園鄉、崁頂鄉、林邊鄉、南州鄉、佳冬鄉、琉球鄉、車城鄉、滿州鄉、枋山鄉、霧台鄉、瑪家鄉、泰武鄉、來義鄉、春日鄉、獅子鄉、牡丹鄉、三地門鄉".split("、"),
  宜蘭縣: "宜蘭市、羅東鎮、蘇澳鎮、頭城鎮、礁溪鄉、壯圍鄉、員山鄉、冬山鄉、五結鄉、三星鄉、大同鄉、南澳鄉".split("、"),
  花蓮縣: "花蓮市、鳳林鎮、玉里鎮、新城鄉、吉安鄉、壽豐鄉、秀林鄉、光復鄉、豐濱鄉、瑞穗鄉、萬榮鄉、富里鄉、卓溪鄉".split("、"),
  台東縣: "台東市、成功鎮、關山鎮、卑南鄉、鹿野鄉、池上鄉、東河鄉、長濱鄉、太麻里鄉、大武鄉、綠島鄉、延平鄉、海端鄉、達仁鄉、金峰鄉、蘭嶼鄉".split("、"),
  澎湖縣: "馬公市、湖西鄉、白沙鄉、西嶼鄉、望安鄉、七美鄉".split("、"),
  金門縣: "金城鎮、金湖鎮、金沙鎮、金寧鄉、烈嶼鄉、烏坵鄉".split("、"),
  連江縣: "南竿鄉、北竿鄉、莒光鄉、東引鄉".split("、"),
};
const TAIWAN_CITIES = Object.keys(TAIWAN_AREAS);

/** 查詢別名表單值（新增社區與編輯別名共用）：內政部一欄、
 *  自訂來源多列（來源代稱＋該來源上的名稱）、其他別名一欄
 *  多個（逗號或頓號分隔），全部選填。來源代稱是通用鍵
 *  （英文字母開頭、英數字與 - _、最長 20 字），不寫死
 *  特定來源；出廠畫面不預填任何代稱。 */
interface AliasCustomRow {
  key: string;
  value: string;
}
interface AliasFormValues {
  moiAlias: string;
  customRows: AliasCustomRow[];
  otherAliases: string;
}
const emptyAliasForm: AliasFormValues = {
  moiAlias: "",
  customRows: [],
  otherAliases: "",
};
function aliasFormOf(aliases?: CommunityAliases): AliasFormValues {
  if (!aliases) return { ...emptyAliasForm, customRows: [] };
  const other =
    typeof aliases.other === "string"
      ? aliases.other
      : (aliases.other ?? []).join("、");
  return {
    moiAlias: aliases.moi ?? "",
    customRows: aliasSourceEntries(aliases)
      .filter(([key]) => key !== "moi")
      .map(([key, value]) => ({ key, value })),
    otherAliases: other,
  };
}
const ALIAS_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;
/** 表單驗證：自訂來源代稱格式、不可重複、不可用保留鍵；
 *  有填別名沒填代稱也擋下。回傳錯誤訊息，null＝通過。 */
function aliasFormError(v: AliasFormValues): string | null {
  const seen = new Set<string>();
  for (const row of v.customRows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (!key && !value) continue;
    if (!key) return "自訂來源別名要先填來源代稱。";
    if (!ALIAS_KEY_PATTERN.test(key))
      return `來源代稱「${key}」格式不對：英文字母開頭，只能用英數字、- 與 _，最長 20 字。`;
    if (key === "moi" || key === "other" || key === "others")
      return `來源代稱「${key}」是保留字，請換一個代稱。`;
    if (seen.has(key)) return `來源代稱「${key}」重複，請合併成一列。`;
    seen.add(key);
  }
  return null;
}
/** 表單值轉送出物件；全空回 undefined（新增時不帶欄位）。 */
function aliasPayload(v: AliasFormValues) {
  const payload: Record<string, string | undefined> = {
    moi: v.moiAlias.trim() || undefined,
    other: v.otherAliases.trim() || undefined,
  };
  for (const row of v.customRows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (key && value) payload[key] = value;
  }
  return Object.values(payload).some(Boolean) ? payload : undefined;
}

function AliasFields({
  values,
  onChange,
}: {
  values: AliasFormValues;
  onChange: (patch: Partial<AliasFormValues>) => void;
}) {
  const inputClass =
    "mt-1 h-11 w-full rounded-xl bg-[var(--surface2)] px-3 text-sm outline-none";
  const setRow = (index: number, patch: Partial<AliasCustomRow>) =>
    onChange({
      customRows: values.customRows.map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    });
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-bold">查詢別名（可留空）</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
          各來源名稱不一致時填，查證時優先用該來源別名查詢；不填就用社區名稱查。搜尋社區時全部別名都能找到。
        </p>
      </div>
      <label className="block">
        <span className="text-sm font-medium">內政部查詢別名</span>
        <input
          aria-label="內政部查詢別名"
          value={values.moiAlias}
          maxLength={60}
          onChange={(e) => onChange({ moiAlias: e.target.value })}
          placeholder="內政部建案名稱（可留空）"
          className={inputClass}
        />
      </label>
      {values.customRows.map((row, index) => (
        <div key={index} className="space-y-2 rounded-xl bg-[var(--surface2)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">自訂來源別名 {index + 1}</span>
            <button
              type="button"
              aria-label={`移除自訂來源別名 ${index + 1}`}
              onClick={() =>
                onChange({
                  customRows: values.customRows.filter((_, i) => i !== index),
                })
              }
              className="pressable shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
            >
              移除
            </button>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-[var(--dim)]">來源代稱</span>
            <input
              aria-label={`自訂來源別名 ${index + 1} 來源代稱`}
              value={row.key}
              maxLength={20}
              onChange={(e) => setRow(index, { key: e.target.value })}
              placeholder="英文字母開頭的代稱"
              className={inputClass.replace("bg-[var(--surface2)]", "bg-[var(--surface)]")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[var(--dim)]">該來源上的名稱</span>
            <input
              aria-label={`自訂來源別名 ${index + 1} 名稱`}
              value={row.value}
              maxLength={60}
              onChange={(e) => setRow(index, { value: e.target.value })}
              placeholder="該來源上的社區名稱（可留空）"
              className={inputClass.replace("bg-[var(--surface2)]", "bg-[var(--surface)]")}
            />
          </label>
        </div>
      ))}
      <button
        type="button"
        aria-label="新增自訂來源別名"
        onClick={() =>
          onChange({ customRows: [...values.customRows, { key: "", value: "" }] })
        }
        className="pressable h-11 w-full rounded-xl border border-dashed border-[var(--border)] text-sm font-semibold text-[var(--accent)]"
      >
        ＋ 新增自訂來源別名
      </button>
      <label className="block">
        <span className="text-sm font-medium">其他別名</span>
        <input
          aria-label="其他別名"
          value={values.otherAliases}
          maxLength={500}
          onChange={(e) => onChange({ otherAliases: e.target.value })}
          placeholder="多個以逗號或頓號分隔（可留空）"
          className={inputClass}
        />
      </label>
    </div>
  );
}

/** 已匯入社區補填／修改別名（社區頁基本資料右上「編輯別名」）：
 *  存檔後搜尋與下次更新查證即生效；全部清空即移除別名。別名與
 *  其他社區同名只提示不擋下，提示留在表單裡看完再關。儲存中
 *  可停止：停止後若已送出成功，自動把原別名寫回還原。 */
function EditAliasesSheet({
  slug,
  projectName,
  aliases,
  onClose,
  toast,
}: {
  slug: string;
  projectName: string;
  aliases?: CommunityAliases;
  onClose: () => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<AliasFormValues>(() =>
    aliasFormOf(aliases),
  );
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [completing, setCompleting] = useState<CompletingKind>(null);
  const [stopping, setStopping] = useState(false);
  const cancelledRef = useRef(false);
  const originalRef = useRef(aliasFormOf(aliases));
  /* 捲動隔離（v1.29.4）：sheet 開著鎖背景、表單自捲。 */
  useScrollLock(true);
  const save = useMutation({
    mutationFn: async () =>
      await api.updateAliases({
        slug,
        aliases: aliasPayload(values) ?? {},
      }),
    onSuccess: async (r) => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        if (r.ok) {
          try {
            await api.updateAliases({
              slug,
              aliases: aliasPayload(originalRef.current) ?? {},
            });
            await queryClient.invalidateQueries({ queryKey: ["home"] });
            await queryClient.invalidateQueries({
              queryKey: ["project", slug],
            });
          } catch {
            toast("error", "別名已儲存且無法還原，請重新編輯");
          }
        }
        setStopping(false);
        return;
      }
      if (!r.ok) {
        await fillProgressBeforeToast(setCompleting, "error");
        setError(r.error ?? "別名儲存失敗，請檢查後再試。");
        toast("error", r.error ?? "別名儲存失敗");
        setCompleting(null);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["home"] });
      await queryClient.invalidateQueries({ queryKey: ["project", slug] });
      await fillProgressBeforeToast(setCompleting, "success");
      setCompleting(null);
      if (r.warnings.length > 0) {
        setWarnings(r.warnings);
        setSaved(true);
        toast("success", "別名已儲存，請看下方提醒");
        return;
      }
      toast("success", `「${projectName}」別名已儲存，搜尋與下次查證即生效`);
      onClose();
    },
    onError: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "error");
      setError("別名儲存失敗，請稍後再試。");
      toast("error", "別名儲存失敗，請稍後再試");
      setCompleting(null);
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const submit = () => {
    if (save.isPending) return;
    const aliasError = aliasFormError(values);
    if (aliasError) {
      setError(aliasError);
      return;
    }
    setError("");
    setWarnings([]);
    setSaved(false);
    cancelledRef.current = false;
    setStopping(false);
    save.mutate();
  };
  const stopSave = () => {
    if (!save.isPending || stopping) return;
    cancelledRef.current = true;
    setStopping(true);
    toast("stopped", "已停止儲存，保留原別名");
  };
  return (
    <div className="fixed inset-0 z-[85]">
      <div className="absolute inset-0 touch-none bg-black/30" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-label="編輯別名"
        className="sheet-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[var(--bg)] shadow-2xl"
      >
        <div className="glass sticky top-0 z-10 flex items-center gap-3 px-4 pb-3 pt-safe-offset-3">
          <BackButton onClick={onClose} />
          <h2 className="text-lg font-bold">編輯別名</h2>
        </div>
        <div data-floating-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe-offset-8 pt-4">
          <div className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed text-[var(--dim)]">
            <p>
              「{projectName}」在各來源名稱不一致時，在這裡補填查詢別名。
            </p>
            <p className="mt-1">
              存檔後搜尋與下次更新查證即生效；全部清空即移除別名。
            </p>
          </div>
          <div className="mt-4 rounded-2xl bg-[var(--surface)] p-4">
            <AliasFields
              values={values}
              onChange={(patch) => {
                setValues({ ...values, ...patch });
                setSaved(false);
              }}
            />
            {warnings.length > 0 && (
              <div
                role="alert"
                className="mt-3 rounded-xl px-3.5 py-3 text-sm font-medium leading-relaxed"
                style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
              >
                {warnings.map((w) => (
                  <p key={w}>提醒：{w}。</p>
                ))}
              </div>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-[var(--red)]">
                {error}
              </p>
            )}
          </div>
          {/* 取消與儲存左右同一排各半寬（v1.12.38 使用者指定
              主要動作放右側）：取消白鈕在左、儲存別名藍鈕在右，
              同高對齊。 */}
          <div className="mt-4 flex gap-2">
          <button
            type="button"
            aria-label="取消編輯別名"
            onClick={() => {
              if (save.isPending) stopSave();
              onClose();
            }}
            className="pressable h-12 flex-1 rounded-full bg-[var(--surface)] text-sm font-medium"
          >
            取消
          </button>
          <button
            type="button"
            aria-label={
              stopping
                ? "停止中"
                : save.isPending
                  ? "停止儲存別名"
                  : saved
                    ? "完成編輯別名"
                    : "儲存別名"
            }
            aria-busy={save.isPending}
            disabled={stopping}
            onClick={
              save.isPending ? stopSave : saved ? onClose : submit
            }
            className="pressable relative h-12 flex-1 overflow-hidden rounded-full bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-80"
          >
            {stopping ? (
              <StopLabel label="停止中…" faded />
            ) : completing === "success" ? (
              "儲存完成"
            ) : completing === "error" ? (
              "儲存失敗"
            ) : save.isPending ? (
              <StopLabel label="停止儲存" />
            ) : saved ? (
              "完成"
            ) : (
              "儲存別名"
            )}
            <ActionProgressBar
              phase={phaseOf(save.isPending, completing, false, stopping)}
            />
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddCommunitySheet({
  onClose,
  onAdded,
  toast,
}: {
  onClose: () => void;
  onAdded: (slug: string) => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: "",
    city: "",
    district: "",
    lifeCircle: "",
    builder: "",
    moiNote: "",
    note: "",
  });
  const [aliasValuesForm, setAliasValuesForm] =
    useState<AliasFormValues>({ ...emptyAliasForm, customRows: [] });
  const [sourceLinkRows, setSourceLinkRows] = useState<
    { label: string; url: string }[]
  >([]);
  const [error, setError] = useState("");
  const [addCompleting, setAddCompleting] = useState<CompletingKind>(null);
  const [addStopping, setAddStopping] = useState(false);
  const addCancelledRef = useRef(false);
  /* 捲動隔離（v1.29.4）：sheet 開著鎖背景、表單自捲。 */
  useScrollLock(true);
  const add = useMutation({
    mutationFn: async () =>
      await api.addCommunity({
        name: form.name.trim(),
        city: form.city.trim() || undefined,
        district: form.district.trim() || undefined,
        lifeCircle: form.lifeCircle.trim() || undefined,
        builder: form.builder.trim() || undefined,
        sourceLinks: sourceLinkRows
          .map((row) => ({ label: row.label.trim(), url: row.url.trim() }))
          .filter((row) => row.label && row.url),
        moiNote: form.moiNote.trim() || undefined,
        note: form.note.trim() || undefined,
        aliases: aliasPayload(aliasValuesForm),
      }),
    onSuccess: async (r) => {
      if (addCancelledRef.current) {
        // 新增途中被停止：撤回剛建立的待查證社區（伺服器只准刪
        // 無明細/無銷售表的待查證社區），不跳成功 toast、表單保留。
        addCancelledRef.current = false;
        if (r.ok && r.slug) {
          try {
            const del = await api.deleteJustAddedCommunity({ slug: r.slug });
            if (!del.ok) throw new Error(del.error ?? "delete failed");
            // 撤回後三 tab 篩選計數與比較勾選同步回到新增前。
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ["home"] }),
              queryClient.invalidateQueries({ queryKey: ["profit-compare"] }),
            ]);
          } catch {
            toast("error", "新增已送出且無法撤回，社區已出現在清單");
          }
        }
        setAddStopping(false);
        return;
      }
      if (!r.ok) {
        await fillProgressBeforeToast(setAddCompleting, "error");
        setError(r.error ?? "新增失敗，請檢查後再試。");
        toast("error", r.error ?? "新增社區失敗");
        setAddCompleting(null);
        return;
      }
      // 新增成功即同步三 tab：首頁資料（縣市／行政區／生活圈／
      // 建商／類型選項與計數由最新社區即時推導、已選苗栗等
      // 篩選自動納入新社區）＋比較成交資料（轉手／成交計數與
      // 結果），不等輪詢（2026-12-17 使用者要求）。
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["home"] }),
        queryClient.invalidateQueries({ queryKey: ["profit-compare"] }),
      ]);
      await fillProgressBeforeToast(setAddCompleting, "success");
      toast(
        "success",
        `已新增「${form.name.trim()}」，已自動送出查證，不用再按更新${
          r.warnings.length > 0 ? `；提醒：${r.warnings.join("；")}` : ""
        }`,
      );
      setAddCompleting(null);
      onAdded(r.slug);
    },
    onError: async () => {
      if (addCancelledRef.current) {
        addCancelledRef.current = false;
        setAddStopping(false);
        return;
      }
      await fillProgressBeforeToast(setAddCompleting, "error");
      setError("新增失敗，請稍後再試。");
      toast("error", "新增社區失敗，請稍後再試");
      setAddCompleting(null);
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const field = (
    key: keyof typeof form,
    label: string,
    placeholder: string,
    required = false,
  ) => (
    <label className="block">
      <span className={`text-sm ${required ? "font-bold" : "font-medium"}`}>
        {label}
        {required ? (
          <span className="font-bold text-[var(--red)]">（必填）</span>
        ) : (
          <span className="text-[var(--dim)]">（可留空）</span>
        )}
      </span>
      <input
        aria-label={label}
        value={form[key]}
        maxLength={key === "name" ? 60 : key === "note" ? 1000 : 500}
        onChange={(e) => {
          setForm({ ...form, [key]: e.target.value });
          if (key === "name") setError("");
        }}
        placeholder={placeholder}
        className="mt-1 h-11 w-full rounded-xl bg-[var(--surface2)] px-3 text-sm outline-none"
      />
    </label>
  );

  const submit = () => {
    if (add.isPending) return;
    if (!form.name.trim()) {
      setError("請先填社區名稱。");
      return;
    }
    const aliasError = aliasFormError(aliasValuesForm);
    if (aliasError) {
      setError(aliasError);
      return;
    }
    const badLink = sourceLinkRows.find(
      (row) =>
        (row.label.trim() && !row.url.trim()) ||
        (!row.label.trim() && row.url.trim()),
    );
    if (badLink) {
      setError("來源連結要同時填來源名稱與網址，或整列留空。");
      return;
    }
    setError("");
    addCancelledRef.current = false;
    setAddStopping(false);
    add.mutate();
  };
  const stopAdd = () => {
    if (!add.isPending || addStopping) return;
    addCancelledRef.current = true;
    setAddStopping(true);
    toast("stopped", "已停止新增，保留原本清單");
  };
  // 生活圈自由填寫（不寫死對照表）；留空查證匯入時補上。

  return (
    <div className="fixed inset-0 z-[85]">
      <div className="absolute inset-0 touch-none bg-black/30" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-label="新增社區"
        className="sheet-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[var(--bg)] shadow-2xl"
      >
        <div className="glass sticky top-0 z-10 flex items-center gap-3 px-4 pb-3 pt-safe-offset-3">
          <BackButton onClick={onClose} />
          <h2 className="text-lg font-bold">新增社區</h2>
        </div>
        <div data-floating-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe-offset-8 pt-4">
          <div className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed text-[var(--dim)]">
            <p>只有社區名稱必填，建商、縣市、行政區、生活圈、查詢別名、來源連結與備註都可以留空，查證時再補上。</p>
            <p className="mt-1">新增後會自動送出查證（等同按了更新），以「查證中」出現在首頁。</p>
            <p className="mt-1">Muse 預設查證內政部實價登錄後匯入；有提供其他來源連結會一併列入資料來源，不用再按更新按鈕。</p>
          </div>
          <div className="mt-4 space-y-3 rounded-2xl bg-[var(--surface)] p-4">
            {field("name", "社區名稱", "例如：陶朱隱園", true)}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-medium">縣市<span className="text-[var(--dim)]">（可留空）</span></span>
                <span className="relative mt-1 block">
                  <select
                    aria-label="縣市"
                    value={form.city}
                    onChange={(e) =>
                      // 換縣市自動清空行政區與生活圈，避免留下不屬於新縣市的區
                      setForm({ ...form, city: e.target.value, district: "", lifeCircle: "" })
                    }
                    className={`h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-8 text-sm outline-none ${
                      form.city ? "text-[var(--text)]" : "text-[var(--dim)]"
                    }`}
                  >
                    <option value="">請選擇縣市</option>
                    {TAIWAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
                  >
                    ▾
                  </span>
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium">行政區<span className="text-[var(--dim)]">（可留空）</span></span>
                <span className="relative mt-1 block">
                  <select
                    aria-label="行政區"
                    value={form.district}
                    disabled={!form.city}
                    onChange={(e) =>
                      // 換行政區自動清空生活圈，選項依新行政區連動
                      setForm({ ...form, district: e.target.value, lifeCircle: "" })
                    }
                    className={`h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-8 text-sm outline-none disabled:opacity-60 ${
                      form.district ? "text-[var(--text)]" : "text-[var(--dim)]"
                    }`}
                  >
                    <option value="">
                      {form.city ? "請選擇行政區" : "請先選縣市"}
                    </option>
                    {(TAIWAN_AREAS[form.city] ?? []).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
                  >
                    ▾
                  </span>
                </span>
              </label>
            </div>
            {field("lifeCircle", "生活圈", "自由填寫，可留空，查證時補上")}
            {field("builder", "建商", "例如：潤泰建設（可留空）")}
            <div className="border-t border-[var(--border)] pt-3">
              <AliasFields
                values={aliasValuesForm}
                onChange={(patch) =>
                  setAliasValuesForm({ ...aliasValuesForm, ...patch })
                }
              />
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-bold">其他來源連結（可留空）</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                  有其他資料來源頁面可貼上，查證時一併列入資料來源；預設只查內政部實價登錄。
                </p>
              </div>
              {sourceLinkRows.map((row, index) => (
                <div key={index} className="space-y-2 rounded-xl bg-[var(--surface2)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">來源連結 {index + 1}</span>
                    <button
                      type="button"
                      aria-label={`移除來源連結 ${index + 1}`}
                      onClick={() =>
                        setSourceLinkRows(sourceLinkRows.filter((_, i) => i !== index))
                      }
                      className="pressable shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
                    >
                      移除
                    </button>
                  </div>
                  <label className="block">
                    <span className="text-xs font-medium text-[var(--dim)]">來源名稱</span>
                    <input
                      aria-label={`來源連結 ${index + 1} 名稱`}
                      value={row.label}
                      maxLength={40}
                      onChange={(e) =>
                        setSourceLinkRows(
                          sourceLinkRows.map((r, i) =>
                            i === index ? { ...r, label: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="來源名稱"
                      className="mt-1 h-11 w-full rounded-xl bg-[var(--surface)] px-3 text-sm outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[var(--dim)]">網址</span>
                    <input
                      aria-label={`來源連結 ${index + 1} 網址`}
                      value={row.url}
                      maxLength={500}
                      onChange={(e) =>
                        setSourceLinkRows(
                          sourceLinkRows.map((r, i) =>
                            i === index ? { ...r, url: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="貼上該來源社區頁網址"
                      className="mt-1 h-11 w-full rounded-xl bg-[var(--surface)] px-3 text-sm outline-none"
                    />
                  </label>
                </div>
              ))}
              <button
                type="button"
                aria-label="新增來源連結"
                onClick={() =>
                  setSourceLinkRows([...sourceLinkRows, { label: "", url: "" }])
                }
                className="pressable h-11 w-full rounded-xl border border-dashed border-[var(--border)] text-sm font-semibold text-[var(--accent)]"
              >
                ＋ 新增來源連結
              </button>
            </div>
            {field("moiNote", "內政部查詢備註", "例如：預售屋、地址或建案名稱（可留空）")}
            {field("note", "備註", "其他想記下的資訊（可留空）")}
            {error && (
              <p role="alert" className="text-sm font-medium text-[var(--red)]">
                {error}
              </p>
            )}
          </div>
          {/* 取消與新增左右同一排各半寬（v1.12.38 使用者指定
              主要動作放右側）：取消白鈕在左、新增社區藍鈕在右，
              同高對齊。 */}
          <div className="mt-4 flex gap-2">
          <button
            type="button"
            aria-label="取消新增社區"
            onClick={() => {
              if (add.isPending) stopAdd();
              onClose();
            }}
            className="pressable h-12 flex-1 rounded-full bg-[var(--surface)] text-sm font-medium"
          >
            取消
          </button>
          <button
            type="button"
            aria-label={
              addStopping ? "停止中" : add.isPending ? "停止新增社區" : "送出新增社區"
            }
            aria-busy={add.isPending}
            disabled={addStopping}
            onClick={add.isPending ? stopAdd : submit}
            className="pressable relative h-12 flex-1 overflow-hidden rounded-full bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-80"
          >
            {addStopping
              ? <StopLabel label="停止中…" faded />
              : addCompleting === "success"
                ? "新增完成"
                : addCompleting === "error"
                  ? "新增失敗"
                  : add.isPending
                    ? <StopLabel label="停止新增" />
                    : "新增社區"}
            <ActionProgressBar
              phase={phaseOf(add.isPending, addCompleting, false, addStopping)}
            />
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- 首頁獲利率比較 tab ----------
   勾選幾個社區，橫向比較轉手獲利率。計算與社區頁「轉手獲利」完全
   同一口徑：共用 resaleProfitStats（同戶交易 2 次以上、相鄰兩次
   一組、同戶總價一律計、排除特殊交易含透天/店面與解約）；
   明細由 getProfitCompare 一次取回全部社區，client 計算，不另寫
   一套算法避免口徑漂移。勾選、搜尋、縣市、行政區、生活圈、建商、轉手過濾
   都存伺服器偏好＋session（離開再回來／重整／重開都記住），
   第一次進來預設全選；清單頂部全選列（半選狀態）勾全部社區，
   另有全選顯示中/清除；勾選清單限高約 8 列、區塊內捲軸捲動，
   全選列與篩選列固定不捲走；搜尋/縣市/行政區/生活圈/建商/轉手過濾同時套勾選
   清單與比較結果（結果＝符合篩選∩已勾選），都不清除已選。
   生活圈比照主頁：勾選列顯示膠囊、長條圖與比較表社區名下方標示
   （不擠壓右側數字欄）；縣市／行政區／生活圈／建商四篩選同款
   多選面板，選項依上層範圍連動縮小，顏色與主頁卡片同一色。
   社區色依首頁順序取藍／橘／黃序列（--bldg-*），
   勾選列、長條、比較表、房型矩陣、獲利王共用同一色點對照；
   獲利率數字賺亮紅、賠螢光綠標籤並帶箭頭與正負號，不只靠顏色。 */
/** 獲利率比較勾選：slug 陣列存伺服器偏好，重新整理/換裝置保留。 */
const HOME_COMPARE_KEY = "home-profit-compare-selection";
/** 獲利率比較縣市過濾多選：選中的縣市陣列存伺服器偏好（空陣列＝全部，
 *  舊版單一字串讀取時正規化），離開再回來、整頁重整、關掉重開都記住。 */
const HOME_COMPARE_CITY_KEY = "home-profit-compare-city";
/** 獲利率比較行政區過濾多選：選中的「縣市|行政區」陣列存伺服器偏好
 *  （空陣列＝全部），與主頁行政區過濾分開記；選項依目前縣市連動。 */
const HOME_COMPARE_DISTRICT_KEY = "home-profit-compare-district-filter";
/** 獲利率比較搜尋字串：存伺服器偏好（打字 debounce 後寫入）。 */
const HOME_COMPARE_QUERY_KEY = "home-profit-compare-query";
/** 獲利率比較轉手過濾：all／has／none 存伺服器偏好。 */
const HOME_COMPARE_RESALE_KEY = "home-profit-compare-resale-filter";
/** 獲利率比較生活圈過濾多選：選中的生活圈陣列存伺服器偏好（空陣列＝全部，
 *  舊版單一字串讀取時正規化），與主頁分開記；選項依縣市／行政區範圍縮小。 */
const HOME_COMPARE_LIFE_CIRCLE_KEY = "home-profit-compare-life-circle-filter";
/** 獲利率比較建商過濾多選：選中的建商陣列存伺服器偏好（空陣列＝全部），
 *  與主頁建商過濾分開記；選項依目前縣市／行政區／生活圈範圍縮小。 */
const HOME_COMPARE_BUILDER_KEY = "home-profit-compare-builder-filter";
/** 獲利率比較類型過濾多選：預售屋／成屋等實際類型陣列存伺服器偏好
 *  （空陣列＝全部），與其他兩頁分開記；選項依其他篩選範圍縮小。 */
const HOME_COMPARE_TYPE_KEY = "home-profit-compare-type-filter";
/** 獲利率比較房型過濾多選（v1.39.0，比照房價比較 v1.37.0）：
 *  1房／2房／3房／4房(含以上)，有格局未顯示轉手時另含該項，
 *  選中房型陣列存伺服器偏好（空陣列＝全部房型），與房價頁分開記。 */
const HOME_COMPARE_LAYOUT_KEY = "home-profit-compare-layout-filter";
/** 獲利率比較轉手時間區間：all／1y／2y／3y／custom:起訖年月 存伺服器偏好，預設全部。 */
const HOME_COMPARE_SELL_WINDOW_KEY = "home-profit-compare-sell-window";
/** 獲利率比較買入時間條件：all／from:YYYY（YYYY年後買入）存伺服器
 *  偏好，預設 2024 年後買入；舊值（pre2024／post2024／year:YYYY／
 *  2022／2023）讀取時正規化轉換，見 normalizeCompareBuyWindow。 */
const HOME_COMPARE_BUY_WINDOW_KEY = "home-profit-compare-buy-window";
/** 獲利王／賠售王排名基準：amount／pct／annual 存伺服器偏好，預設金額。 */
const HOME_COMPARE_KING_BASIS_KEY = "home-profit-compare-king-basis";
/** 社區選擇收合盒子展開狀態：boolean 存伺服器偏好；未存過時，
 *  已有勾選偏好預設收合（不佔版面），首次無偏好預設展開。 */
const HOME_COMPARE_SELECTION_OPEN_KEY = "home-profit-compare-selection-open";
/** 獲利率比較表排序：{key,dir} 存伺服器偏好，預設中位獲利率由大到小。 */
const HOME_COMPARE_TABLE_SORT_KEY = "home-profit-compare-table-sort";

const BUILDER_UNKNOWN_VALUE = "__builder_unknown__";
function builderOf(p: { builder: string }): string {
  const b = p.builder.trim();
  return !b || b === "未知" || b === "待查證" || b === "未顯示" || b === "—" || b === "-"
    ? ""
    : b;
}
const builderLabel = (p: { builder: string }) => builderOf(p) || "建商待查證";
interface FilterOption {
  value: string;
  label: string;
  count: number;
  /** 縣市／生活圈選項色點（--bldg-* 序列，與卡片標籤同一色）；其他篩選不帶。 */
  colorIndex?: number;
  /** 面板分組標題（捷運站依路線分組）；同組選項須相鄰排列。
   *  有 group 時面板顯示分組標題列：整組 checkbox（全選／半選／
   *  全取消）、已選／總數、可展開收合個別選項。 */
  group?: string;
  /** 分組代表色（捷運路線官方色）：標題列色點＋選項列色條，
   *  只作輔助，路線名／站名文字同時顯示、不只靠顏色區分。 */
  groupColor?: string;
  /** 選項副標小字（捷運站的路線・縣市行政區・邊框樣式）。 */
  sublabel?: string;
  /** 面板搜尋比對字串（未填只比 label；捷運站含站名／路線／行政區）。 */
  searchText?: string;
}
function builderOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = new Map<string, FilterOption & { first: number }>();
  let unknown = 0;
  projects.forEach((p, i) => {
    const b = builderOf(p);
    if (!b) {
      unknown += 1;
      return;
    }
    const entry = counts.get(b);
    if (entry) entry.count += 1;
    else counts.set(b, { value: b, label: b, count: 1, first: i });
  });
  const options = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .map(({ value, label, count }) => ({ value, label, count }));
  if (unknown > 0)
    options.push({ value: BUILDER_UNKNOWN_VALUE, label: "建商待查證", count: unknown });
  return options;
}
const matchesBuilder = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(builderOf(p) || BUILDER_UNKNOWN_VALUE);

/* ---------- 類型過濾（首頁三頁共用） ----------
   類型依 data.propertyType 實際值列（預售屋／成屋／中古屋…），
   不寫死清單：資料新增類型自動出現（選項即時推導通則）。
   未知／待查證不猜，另列「類型待查證」可篩。排序預售屋、成屋、
   中古屋優先，其餘依首次出現，待查證最後。選項依其他篩選
   （縣市／行政區／生活圈／建商）範圍縮小、附社區數；已選不在
   範圍內保留偏好不套用，範圍內一個都沒選中視同全部。 */
const TYPE_UNKNOWN_VALUE = "__type_unknown__";
const typeValueOf = (p: HomeProject) =>
  knownPropertyType((p.data as unknown as ProjInfo).propertyType) ||
  TYPE_UNKNOWN_VALUE;
function typeOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = new Map<string, FilterOption & { first: number }>();
  let unknown = 0;
  projects.forEach((p, i) => {
    const t = knownPropertyType((p.data as unknown as ProjInfo).propertyType);
    if (!t) {
      unknown += 1;
      return;
    }
    const entry = counts.get(t);
    if (entry) entry.count += 1;
    else counts.set(t, { value: t, label: t, count: 1, first: i });
  });
  const rank = (t: string) =>
    t.includes("預售") ? 0 : t.includes("成屋") ? 1 : t.includes("中古") ? 2 : 3;
  const options = [...counts.values()]
    .sort((a, b) => rank(a.value) - rank(b.value) || a.first - b.first)
    .map(({ value, label, count }) => ({ value, label, count }));
  if (unknown > 0)
    options.push({ value: TYPE_UNKNOWN_VALUE, label: "類型待查證", count: unknown });
  return options;
}
const matchesType = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(typeValueOf(p));

/* ---------- 查核狀態過濾（首頁社區列表） ----------
   依 data.verification 判定（verificationFilterValue 與卡片標籤
   同一口徑）：complete 資料查核完成／partial 查核待補（含資料已
   更新待複查）／unchecked 尚未查核。三個選項固定列出附社區數
   （0 個也列，看得出查核進度），沒勾等於全部；選項依其他篩選
   範圍縮小計數，已選不在範圍內保留偏好不套用，與類型同一做法。 */
const verificationValueOf = (p: HomeProject) =>
  verificationFilterValue(p.data as unknown as ProjInfo, p.updatedAt);
function verificationOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = { complete: 0, partial: 0, unchecked: 0 };
  for (const p of projects) counts[verificationValueOf(p)] += 1;
  return [
    { value: "complete", label: "資料查核完成", count: counts.complete },
    { value: "partial", label: "查核待補", count: counts.partial },
    { value: "unchecked", label: "尚未查核", count: counts.unchecked },
  ];
}
const matchesVerification = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(verificationValueOf(p));

/* ---------- 行政區過濾（首頁與獲利率比較共用） ----------
   與縣市連動：選了縣市只列該縣市行政區（標籤只寫行政區名），
   未選縣市列全部並標「縣市・行政區」避免同名區（中山區等）混淆；
   值一律存「縣市|行政區」，換縣市時已選的其他縣市行政區保留偏好
   不套用、換回再套用，與建商／生活圈同一做法。選項附社區數、
   依社區順序首次出現排列；行政區未填另列「行政區待查證」可篩、不猜。 */
const DISTRICT_UNKNOWN_VALUE = "__district_unknown__";
const districtValueOf = (p: HomeProject) => {
  const district = p.district.trim();
  return district ? `${p.city.trim()}|${district}` : DISTRICT_UNKNOWN_VALUE;
};
function districtOptionsFor(
  projects: HomeProject[],
  showCity: boolean,
): FilterOption[] {
  const counts = new Map<string, FilterOption>();
  let unknown = 0;
  for (const p of projects) {
    const district = p.district.trim();
    if (!district) {
      unknown += 1;
      continue;
    }
    const value = districtValueOf(p);
    const entry = counts.get(value);
    if (entry) entry.count += 1;
    else
      counts.set(value, {
        value,
        label: showCity ? `${p.city.trim()}・${district}` : district,
        count: 1,
      });
  }
  const options = [...counts.values()];
  if (unknown > 0)
    options.push({
      value: DISTRICT_UNKNOWN_VALUE,
      label: "行政區待查證",
      count: unknown,
    });
  return options;
}
const matchesDistrict = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(districtValueOf(p));

/* ---------- 縣市／生活圈過濾（首頁與獲利率比較共用） ----------
   與行政區／建商同款多選面板（縣市之後會更多、生活圈種類也多，
   膠囊會佔滿畫面）：勾多個、勾選不自動關閉、全選／清除／完成、
   按鈕顯示已選數，選項附社區數與色點（與卡片標籤同一色）。
   已選但不在目前範圍（縣市選項本身不縮小；生活圈依縣市／行政區
   範圍縮小）的保留偏好不套用、換回範圍再套用，與其他篩選同一做法；
   範圍內一個都沒選中視同全部。沒填縣市／生活圈的不猜，
   有勾選時不列入（與舊單選口徑相同）。 */
const matchesCity = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(p.city.trim());
const lifeCircleValueOf = (p: HomeProject) =>
  ((p.data as unknown as ProjInfo).lifeCircle ?? "").trim();
const matchesLifeCircle = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(lifeCircleValueOf(p));

/** 縣市／行政區連動一致性（v1.9.89 首頁）：已選縣市時，行政區
 *  只保留屬於已選縣市範圍的（例如縣市選新竹縣，舊的台北市士林區
 *  直接清掉、不再保留偏好等換回）；未選縣市（全部）不修剪。
 *  行政區待查證只在已選縣市範圍內真有未填行政區社區時保留。 */
function pruneDistrictFilter(
  districts: string[],
  cities: string[],
  projects: HomeProject[],
): string[] {
  if (cities.length === 0 || districts.length === 0) return districts;
  const valid = new Set(
    projects.filter((p) => matchesCity(p, cities)).map(districtValueOf),
  );
  return districts.filter((d) => valid.has(d));
}
/** 行政區／生活圈連動一致性（v1.9.89 首頁）：生活圈只保留
 *  屬於目前縣市＋行政區範圍的；縣市與行政區都未選（全部）不修剪。 */
function pruneLifeCircleFilter(
  lifeCircles: string[],
  cities: string[],
  districts: string[],
  projects: HomeProject[],
): string[] {
  if (
    (cities.length === 0 && districts.length === 0) ||
    lifeCircles.length === 0
  )
    return lifeCircles;
  const valid = new Set(
    projects
      .filter((p) => matchesCity(p, cities) && matchesDistrict(p, districts))
      .map(lifeCircleValueOf)
      .filter(Boolean),
  );
  return lifeCircles.filter((lc) => valid.has(lc));
}

/** 多選偏好正規化：新版存字串陣列，舊版單選存單一字串（空字串＝全部），
 *  兩種都讀得回來；沒存過回 null，讓呼叫端分辨「未存」與「存了全部」。 */
function normalizeMultiSelection(raw: unknown): string[] | null {
  if (Array.isArray(raw))
    return [...new Set(raw.filter((x): x is string => typeof x === "string" && x !== ""))];
  if (typeof raw === "string") return raw ? [raw] : [];
  return null;
}

/** 多選篩選列（縣市／行政區／生活圈／建商共用）：左標籤＋整寬按鈕
 *  （全部／單一名稱／已選 N 個），點開奶白玻璃面板勾選多個，勾選不
 *  自動關閉，面板有全選（半選狀態）／清除／完成，點外面或完成才關。
 *  selected 是完整偏好（含目前範圍外的已選，保留不清除、換回範圍
 *  再套用）；顯示已選數與全選狀態只算目前範圍內的選項，
 *  勾選／取消只動該項、全選是把目前範圍選項併入、清除清掉全部。 */
function FilterMultiSelect({
  noun,
  options,
  selected,
  allCount,
  onChange,
  ariaLabel,
  surface,
  heightClass,
  className = "",
  formatButtonText,
  emptyAriaSuffix,
  clearAriaLabel,
  searchPlaceholder,
  groupCountUnit = "個",
  showCountBadge = true,
  optionCountText,
}: {
  /** 篩選名稱（縣市／行政區／生活圈／建商）：左側標籤與按鈕、面板文字共用。 */
  noun: string;
  options: FilterOption[];
  selected: string[];
  allCount: number;
  onChange: (next: string[]) => void;
  ariaLabel: string;
  surface: string;
  heightClass: string;
  className?: string;
  /** 按鈕文字自訂（捷運站：已選站數＋整線全選摘要為路線名；
   *  未填用預設「全部／單一名稱／已選 N 個」）。 */
  formatButtonText?: (active: FilterOption[]) => string;
  /** 一個都沒選時按鈕 aria 後綴（捷運站空選≠全部，改「尚未選」）。 */
  emptyAriaSuffix?: string;
  /** 清除鈕 aria 自訂（捷運站清除＝全部取消，不是顯示全部）。 */
  clearAriaLabel?: string;
  searchPlaceholder?: string;
  /** 分組標題列計數單位（捷運站用「站」）。 */
  groupCountUnit?: string;
  /** 按鈕右側已選數徽章（按鈕文字已含數量時可關）。 */
  showCountBadge?: boolean;
  /** 選項計數文字自訂（房型用成交筆數；未填用社區數）。 */
  optionCountText?: (option: FilterOption) => string;
}) {
  const [open, setOpen] = useState(false);
  const [optionQuery, setOptionQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    new Set(),
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionSearchRef = useRef<HTMLInputElement>(null);
  const activeSelected = options.filter((o) => selected.includes(o.value));
  /* 面板內搜尋（v1.12.30 使用者要求）：全選列空白處放搜尋框，
     輸入即時過濾選項（縣市／行政區／生活圈／建商共用此元件）；
     搜尋中全選只作用於顯示中的選項，關閉面板清掉搜尋字。 */
  const query = optionQuery.trim().toLowerCase();
  const visibleOptions = query
    ? options.filter((o) =>
        (o.searchText ?? o.label).toLowerCase().includes(query),
      )
    : options;
  const visibleValues = visibleOptions.map((o) => o.value);
  const visibleSelected = visibleOptions.filter((o) => selected.includes(o.value));
  const allChecked =
    visibleOptions.length > 0 && visibleSelected.length === visibleOptions.length;
  const someChecked = visibleSelected.length > 0 && !allChecked;
  const toggle = (v: string) =>
    onChange(
      selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v],
    );
  const buttonText = formatButtonText
    ? formatButtonText(activeSelected)
    : activeSelected.length === 0
      ? `全部${noun}（${allCount}）`
      : activeSelected.length === 1
        ? `${activeSelected[0]?.label ?? ""}（${activeSelected[0]?.count ?? 0}）`
        : `已選 ${activeSelected.length} 個${noun}`;
  const renderOption = (o: FilterOption) => (
    <label
      key={o.value}
      className={`flex cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm hover:bg-transparent active:bg-transparent ${o.sublabel ? "min-h-11 py-1.5" : "h-10"}`}
    >
      <Checkbox
        label={`${noun} ${o.label}${o.sublabel ? `（${o.sublabel}）` : ""}（${optionCountText ? optionCountText(o) : `${o.count} 個社區`}）`}
        checked={selected.includes(o.value)}
        onToggle={() => toggle(o.value)}
      />
      {o.groupColor && (
        <span
          aria-hidden
          className="my-1 w-1 shrink-0 self-stretch rounded-full"
          style={{
            background: o.groupColor,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.16)",
          }}
        />
      )}
      {o.colorIndex != null && (
        <span
          aria-hidden
          className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: `var(--bldg-${o.colorIndex})` }}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{o.label}</span>
        {o.sublabel && (
          <span className="block text-xs leading-snug text-[var(--dim)]">
            {o.sublabel}
          </span>
        )}
      </span>
      <span className="tnum ml-auto shrink-0 text-xs text-[var(--dim)]">
        {optionCountText ? optionCountText(o) : `${o.count} 個`}
      </span>
    </label>
  );
  /* 分組（捷運路線）：標題列整組 checkbox＋色點＋組名＋已選／總數，
     可展開／收合個別選項；搜尋中一律展開顯示符合的選項，
     整組勾選作用於目前顯示的該組選項（搜路線名＝整線）。 */
  const optionGroups: { name: string; color?: string; options: FilterOption[] }[] =
    [];
  for (const o of visibleOptions) {
    const name = o.group ?? "";
    const last = optionGroups[optionGroups.length - 1];
    if (last && last.name === name) last.options.push(o);
    else optionGroups.push({ name, color: o.groupColor, options: [o] });
  }
  const grouped = visibleOptions.some((o) => o.group);
  return (
    <div className={`relative flex items-center gap-2 ${className}`}>
      <span
        className={`flex ${heightClass} w-9 shrink-0 items-center text-xs font-semibold text-[var(--dim)]`}
      >
        {noun}
      </span>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${ariaLabel}${activeSelected.length ? `，已選 ${activeSelected.length} 個${noun}` : (emptyAriaSuffix ?? `，目前全部${noun}`)}`}
        aria-expanded={open}
        onClick={() => { setOpen((o) => !o); setOptionQuery(""); }}
        className={`pressable flex ${heightClass} min-w-0 flex-1 items-center gap-1.5 rounded-full pl-3.5 pr-3 text-left text-sm font-semibold`}
        style={
          activeSelected.length > 0
            ? { background: "var(--accent)", color: "#fff" }
            : { background: surface, color: "var(--text)" }
        }
      >
        <span className="min-w-0 flex-1 truncate">{buttonText}</span>
        {showCountBadge && activeSelected.length > 1 && (
          <span
            aria-hidden
            className="tnum shrink-0 rounded-full bg-white/25 px-1.5 text-xs font-bold"
          >
            {activeSelected.length}
          </span>
        )}
        <span
          aria-hidden
          className="shrink-0 text-xs"
          style={{
            color:
              activeSelected.length > 0 ? "rgba(255,255,255,0.85)" : "var(--dim)",
          }}
        >
          {open ? "▴" : "▾"}
        </span>
      </button>
      <FixedGlassPanel
        anchorRef={buttonRef}
        open={open}
        onClose={() => { setOpen(false); setOptionQuery(""); }}
        ariaLabel={`${noun}選項（可多選）`}
      >
            <div className="flex h-10 shrink-0 items-center gap-2 rounded-xl px-2 text-sm font-semibold">
              <label className="flex shrink-0 cursor-pointer select-none items-center gap-2 hover:bg-transparent active:bg-transparent">
                <Checkbox
                  label={`${noun}全選（${query ? `搜尋顯示中 ${visibleOptions.length} 個` : `目前範圍共 ${options.length} 個${noun}`}，已選 ${activeSelected.length} 個）`}
                  checked={allChecked ? true : someChecked ? "half" : false}
                  onToggle={() =>
                    onChange(
                      allChecked
                        ? selected.filter((x) => !visibleValues.includes(x))
                        : [...new Set([...selected, ...visibleValues])],
                    )
                  }
                />
                全選
              </label>
              <span className="relative min-w-0 flex-1">
                <input
                  ref={optionSearchRef}
                  type="text"
                  inputMode="search"
                  autoComplete="off"
                  value={optionQuery}
                  onChange={(e) => setOptionQuery(e.target.value)}
                  placeholder={searchPlaceholder ?? `搜尋${noun}`}
                  aria-label={`搜尋${noun}選項`}
                  className="h-8 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-3 pr-10 text-sm font-normal text-[var(--text)] outline-none placeholder:text-[var(--dim)]"
                />
                {optionQuery && (
                  <SearchClearButton
                    onClear={() => setOptionQuery("")}
                    inputRef={optionSearchRef}
                  />
                )}
              </span>
              <span className="tnum shrink-0 text-xs font-medium text-[var(--dim)]">
                已選 {activeSelected.length}／{options.length} 個
              </span>
            </div>
            <div className="mx-2 shrink-0 border-t border-[var(--border)]" />
            {/* 選項清單自有捲動容器（v1.29.4 捲動隔離）：上方
                全選＋搜尋列與下方清除／完成固定不跟捲，清單
                捲到底不鏈到背景（overscroll contain＋背景鎖）。 */}
            <div
              data-floating-scroll=""
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
            {visibleOptions.length === 0 && (
              <p className="px-2 py-3 text-sm text-[var(--dim)]">
                找不到符合「{optionQuery.trim()}」的{noun}
              </p>
            )}
            {grouped
              ? optionGroups.map((g) => {
                  const groupSelected = g.options.filter((o) =>
                    selected.includes(o.value),
                  ).length;
                  const groupAll =
                    g.options.length > 0 &&
                    groupSelected === g.options.length;
                  const groupSome = groupSelected > 0 && !groupAll;
                  const collapsed = !query && collapsedGroups.has(g.name);
                  return (
                    <div key={g.name}>
                      <div className="flex min-h-11 items-center gap-2 rounded-xl px-2 py-1">
                        <label className="flex min-w-0 flex-1 cursor-pointer select-none items-center gap-2 hover:bg-transparent active:bg-transparent">
                          <Checkbox
                            label={`${g.name}整線選取（已選 ${groupSelected}／${g.options.length} ${groupCountUnit}）`}
                            checked={groupAll ? true : groupSome ? "half" : false}
                            onToggle={() =>
                              onChange(
                                groupAll
                                  ? selected.filter(
                                      (x) =>
                                        !g.options.some((o) => o.value === x),
                                    )
                                  : [
                                      ...new Set([
                                        ...selected,
                                        ...g.options.map((o) => o.value),
                                      ]),
                                    ],
                              )
                            }
                          />
                          {g.color && (
                            <span
                              aria-hidden
                              className="h-3.5 w-3.5 shrink-0 rounded-full"
                              style={{
                                background: g.color,
                                boxShadow:
                                  "inset 0 0 0 1px rgba(0,0,0,0.2)",
                              }}
                            />
                          )}
                          <span className="min-w-0 flex-1 truncate text-sm font-bold">
                            {g.name}
                          </span>
                          <span className="tnum shrink-0 text-xs font-medium text-[var(--dim)]">
                            已選 {groupSelected}／{g.options.length}{" "}
                            {groupCountUnit}
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-expanded={!collapsed}
                          aria-label={`${collapsed ? "展開" : "收合"}${g.name}車站`}
                          onClick={() =>
                            setCollapsedGroups((prev) => {
                              const next = new Set(prev);
                              if (next.has(g.name)) next.delete(g.name);
                              else next.add(g.name);
                              return next;
                            })
                          }
                          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-xs text-[var(--dim)]"
                        >
                          {collapsed ? "▸" : "▾"}
                        </button>
                      </div>
                      {!collapsed && (
                        <div className="pl-4">
                          {g.options.map(renderOption)}
                        </div>
                      )}
                    </div>
                  );
                })
              : visibleOptions.map(renderOption)}
            </div>
            <div className="mt-1 flex shrink-0 gap-2 px-1 pb-1">
              <button
                type="button"
                aria-label={clearAriaLabel ?? `清除已選${noun}，顯示全部${noun}`}
                disabled={selected.length === 0}
                onClick={() => onChange([])}
                className="pressable h-9 flex-1 rounded-full bg-[var(--surface2)] text-sm font-medium disabled:opacity-40"
              >
                清除
              </button>
              <button
                type="button"
                aria-label={`完成${noun}多選`}
                onClick={() => { setOpen(false); setOptionQuery(""); }}
                className="pressable h-9 flex-1 rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
              >
                完成
              </button>
            </div>
      </FixedGlassPanel>
    </div>
  );
}

/* ---------- 首頁三頁共用搜尋＋篩選卡（v1.10.0 使用者要求統一） ----------
   社區列表／獲利率比較／房價比較上半部同一套畫面：同一張卡片容器
   （圓角、內距、與 tab 列間距一致）、搜尋框同高（h-11）同圓角同
   surface2 底色、同放大鏡 icon、placeholder 一律「搜尋」、清除
   按鈕同位置同大小；縣市／行政區／生活圈／建商／類型五列標籤同寬、
   多選按鈕同高（h-10）同樣式、已選數徽章與展開面板共用
   FilterMultiSelect 同一份。只統一畫面與互動，狀態不合併：
   三頁搜尋字串與篩選偏好各自獨立保存、切 tab 不互相覆寫。
   各頁獨有控制放 children（獲利率／房價的轉手・成交過濾、時間
   區間、社區選擇盒），新增社區等額外按鈕放
   trailingAction 與搜尋框同列、同高同語言。改一處三頁同步。 */
interface HomeFilterSpec {
  noun: string;
  options: FilterOption[];
  selected: string[];
  allCount: number;
  onChange: (next: string[]) => void;
  ariaLabel: string;
  /** 按鈕文字／選項計數自訂（房價比較房型用成交筆數，其餘社區數）。 */
  formatButtonText?: (active: FilterOption[]) => string;
  optionCountText?: (option: FilterOption) => string;
}
/** 只看最愛切換（社區列表搜尋卡一份，置頂展開同卡）：
    星號＋文字＋最愛數，開啟橘黃底。 */
function FavoritesOnlyToggle({
  favoritesOnly,
  favoritesCount,
  onToggle,
}: {
  favoritesOnly: boolean;
  favoritesCount: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={favoritesOnly}
      aria-label={`只看我的最愛，目前${favoritesOnly ? "已開啟" : "未開啟"}，共 ${favoritesCount} 個最愛社區`}
      onClick={onToggle}
      className="pressable flex h-10 shrink-0 items-center gap-1 rounded-full px-3.5 text-sm font-semibold"
      style={
        favoritesOnly
          ? { background: "#fdeeda", color: "#8a5a00" }
          : { background: "var(--surface2)", color: "var(--dim)" }
      }
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill={favoritesOnly ? "#f5a623" : "none"}
        stroke={favoritesOnly ? "#d98a00" : "currentColor"}
        strokeWidth={1.8}
        strokeLinejoin="round"
      >
        <path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7L8 13.5l-4.2-4 5.7-.7z" />
      </svg>
      只看最愛
      <span className="tnum text-xs font-bold">（{favoritesCount}）</span>
    </button>
  );
}

/** 搜尋列（搜尋卡一份，置頂展開同卡同一輸入框）：
    v1.35.0 搜尋框換跨工具共用 SearchInput（shared/SearchInput.tsx
    同步副本，iOS 定版：未聚焦淺灰膠囊、聚焦白底縮短、框外右側
    滑入圓形玻璃叉叉、點叉只清搜尋字並失焦、聚焦禁藍框元件內
    關閉）；placeholder 一律「搜尋」，右側 trailingAction 同列。 */
function HomeSearchRow({
  query,
  onQueryChange,
  queryAriaLabel,
  inputRef,
  trailingAction,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  queryAriaLabel: string;
  inputRef: { current: HTMLInputElement | null };
  trailingAction?: ReactNode;
}) {
  return (
    /* 窄寬換行（v1.35.0 清除鈕加入後列表 tab 搜尋列有新增社區＋
       清除＋縮起三顆，手機寬搜尋框會被擠到只剩放大鏡）：搜尋框
       最小寬 150px 保證 placeholder 與輸入可見，放不下時清除／
       縮起落第二列靠右（清除鈕 ml-auto），其他 tab 一列放得下
       不換行、版面不變。 */
    <div className="flex flex-wrap items-center gap-2">
      {/* 最小寬放外包層：共用 SearchInput 外層 inline minWidth:0
          會蓋掉 className 的 min-w，包一層才真的保底 150px。 */}
      <div className="min-w-[150px] flex-1">
        <SearchInput
          label={queryAriaLabel}
          placeholder="搜尋"
          value={query}
          onChange={onQueryChange}
          inputRef={inputRef}
          className="w-full"
        />
      </div>
      {trailingAction}
    </div>
  );
}

/** 置頂搜尋卡縮起控制（v1.19.0 使用者要求置頂可縮上去不擋
    畫面；v1.19.1 展開直接用原本搜尋卡）：狀態由 Home 持有、
    四 tab 共用同一份（切 tab／重進維持上次選擇，存 session＋
    伺服器偏好），一個物件傳給三個 tab 元件再轉交
    HomeFilterCard，不逐 tab 複製邏輯。HomeFilterCard 回報生效
    篩選數，Home 據此在 tab 列同列右側顯示搜尋／篩選小膠囊
    （只要收合就出現，不看捲動位置：滑到最上面也維持收合、
    不自動展開，v1.19.5 使用者定版；tab 列動態縮寬讓位、
    不換行，照小工具設計置頂同列規則）。 */
interface HomeFilterBarControl {
  /** 是否為目前顯示的 tab（v1.19.3 四 tab 保留掛載）：只有
      顯示中的卡回報置頂／篩選數與公布表頭避讓高度，隱藏的
      卡不搶膠囊狀態、不量測置頂。 */
  active: boolean;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onReport: (stuck: boolean, activeFilterCount: number) => void;
}

/* 三 tab memo 比較（v1.19.4 修切換背景 lag）：四頁保留掛載
   但舊版元件沒 memo，Home 任何重繪（切 tab、置頂回報、
   pending 回饋）都連帶重算全部已造訪頁的比較表／走勢圖／
   地圖清單，是切換卡頓主因。改 memo 隔離：props 全穩定
   （ordered／選項／還原值 useMemo、toast／onOpen／最愛
   useCallback），只有 filterBar 物件每切換換新身分，改比
   其 active／collapsed／回呼欄位，進出兩頁重繪、其餘跳過。 */
function homeTabPropsEqual(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): boolean {
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(prev).length) return false;
  for (const k of keys) {
    if (k === "filterBar") {
      const a = prev[k] as HomeFilterBarControl;
      const b = next[k] as HomeFilterBarControl;
      if (
        a.active !== b.active ||
        a.collapsed !== b.collapsed ||
        a.onCollapsedChange !== b.onCollapsedChange ||
        a.onReport !== b.onReport
      )
        return false;
    } else if (!Object.is(prev[k], next[k])) {
      return false;
    }
  }
  return true;
}

/** 置頂搜尋卡「縮起」鈕：搜尋列右側、向上箭頭加文字、h-11
    與搜尋框同高同中心線，藍底深藍字在白卡上明顯；按下整卡
    縮起、tab 列旁留小膠囊，焦點移交小膠囊不遺失。 */
function FilterCardCollapseButton({
  onCollapse,
}: {
  onCollapse: () => void;
}) {
  return (
    <button
      type="button"
      data-filter-collapse=""
      aria-label="縮起搜尋與篩選"
      onClick={() => {
        onCollapse();
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>("[data-filter-expand]")
            ?.focus({ preventScroll: true });
        });
      }}
      className="pressable flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold"
      style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m5 15 7-7 7 7" />
      </svg>
      縮起
    </button>
  );
}

/** 搜尋卡「清除」鈕（v1.35.0 使用者要求四 tab 最上方過濾區塊
    加清除按鈕）：搜尋列右側、縮起鈕左邊，h-11 與搜尋框同高；
    橘底深橘字與縮起藍底區分（使用者偏好橘／藍、不同功能各有
    重點色）。按下把該 tab 過濾區塊全部選項清回預設（搜尋、縣市／
    行政區／生活圈／建商／類型、狀態、時間、價格、門檻、社區
    勾選、車站、步行等各 tab 獨有項，由各 tab onClearAll 實作），
    其他 tab 不受影響；偏好經各 setter 同步 session＋伺服器。 */
function FilterCardClearButton({
  ariaLabel,
  onClearAll,
}: {
  ariaLabel: string;
  onClearAll: () => void;
}) {
  return (
    <button
      type="button"
      data-filter-clear-all=""
      aria-label={ariaLabel}
      onClick={onClearAll}
      className="pressable ml-auto flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold"
      style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
      清除
    </button>
  );
}

function HomeFilterCard({
  ariaLabel,
  query,
  onQueryChange,
  queryAriaLabel,
  filters,
  trailingAction,
  filterBar,
  onClearAll,
  clearAriaLabel,
  extraActiveFilterCount = 0,
  className = "",
  children,
}: {
  ariaLabel: string;
  query: string;
  onQueryChange: (v: string) => void;
  queryAriaLabel: string;
  filters: HomeFilterSpec[];
  trailingAction?: ReactNode;
  /** 置頂搜尋卡縮起控制（四 tab 共用同一份，見
   *  HomeFilterBarControl）：縮起時卡不顯示、tab 列旁小膠囊
   *  接手，篩選照常生效；展開就是這張卡固定在 tab 列下方。 */
  filterBar: HomeFilterBarControl;
  /** 清除鈕（v1.35.0）：把該 tab 過濾區塊全部選項清回預設，
   *  由各 tab 實作（只動自己那頁的狀態與偏好）。 */
  onClearAll: () => void;
  /** 清除鈕 aria：寫明該 tab 清除範圍與回預設結果。 */
  clearAriaLabel: string;
  /** 各 tab 獨有控制目前生效的篩選條件數：狀態分段非全部、
   *  時間區間非全部、只看最愛、車站未全選等逐項計，預設值
   *  本身有篩選效果也計（獲利率買入 2024 年後、捷運成交
   *  近 1 年），與搜尋字串＋篩選列已選數相加成小膠囊徽章
   *  數；社區勾選是選擇不是篩選，不計。 */
  extraActiveFilterCount?: number;
  className?: string;
  children?: ReactNode;
}) {
  /* 四 tab 共用搜尋卡（v1.19.13 使用者定版回到一開始沒
     收合前的頁面內容）：不另寫第二份緊湊控制，搜尋框與
     全部篩選就是這張卡；卡不置頂、不浮動、不限高、不
     卡內捲動，展開一律自然全高全部露出（含社區選擇／
     捷運站／步行時間），跟頁面一起捲，捲過去下方結果
     完整露出、不被卡擋住。搜尋列就是卡頂一般列，縮起
     鈕在搜尋列右側。
     縮起功能保留：收合／展開完全由使用者決定（v1.19.5），
     按縮起整卡收高至 0、tab 列旁留搜尋／篩選小膠囊，
     滑到最上面也維持收合、不自動展開；點小膠囊展開回
     同一張卡，在深處展開時捲回卡片位置讓全卡露出。
     同一 DOM 節點輸入焦點、面板開關、社區選擇展開都
     不重置。篩選面板一律 fixed 浮出（FixedGlassPanel／
     InfoPopover）不被裁切。凍結表頭停靠在 tab 列下方
     （--home-stuck-card-h 恆 0，卡不置頂不需避讓）。
     層級：內容＜tab 列 z-40＜篩選面板 z-80＜dialog
     z-85＜toast z-90；右側捲軸 z-55、回到頂部 z-60 維持。 */
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  /* 卡內容自然高度（inner 量測）：展開全高、縮起收至 0
     都以它為目標高，高度動畫才有起訖值。 */
  const [naturalH, setNaturalH] = useState<number | null>(null);
  /* 卡高動畫只在縮起／展開 FLIP 期間啟用，平常高度跟著
     內容即時變（社區選擇展開不被動畫拖慢）。 */
  const [heightAnimating, setHeightAnimating] = useState(false);
  const collapsed = filterBar.collapsed;
  const activeFilterCount =
    (query.trim() ? 1 : 0) +
    filters.reduce(
      (sum, f) =>
        sum +
        f.selected.filter((v) => f.options.some((o) => o.value === v)).length,
      0,
    ) +
    extraActiveFilterCount;
  const active = filterBar.active;
  const activeRef = useRef(active);
  activeRef.current = active;
  const reportFilter = filterBar.onReport;
  useEffect(() => {
    if (active) reportFilter(false, activeFilterCount);
  }, [active, reportFilter, activeFilterCount]);
  useEffect(
    () => () => {
      if (activeRef.current) reportFilter(false, 0);
    },
    [reportFilter],
  );
  /* 量測卡內容自然高度（inner 不受卡高收合影響，縮起中
     社區選擇展開等高度變化也量得到，展開直接長到正確
     全高）。 */
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const measure = () => {
      const h = inner.offsetHeight;
      setNaturalH((prev) =>
        prev != null && Math.abs(prev - h) < 0.5 ? prev : h,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);
  const visibleFilters = filters.filter((f) => f.options.length > 0);
  /* 卡高目標（v1.19.5 收合與捲動脫鉤、v1.19.13 全高）：
     只要收合就收至 0（滑到最上面也維持收合、不自動展開，
     原位不留空白），展開一律自然全高全部露出；量測未到
     前 auto。卡在文件流跟頁面一起捲，不置頂。 */
  const cardHeight = collapsed ? 0 : (naturalH ?? undefined);
  /* 收合／展開 FLIP 動畫（v1.19.12 修按縮起背景上滑卡頓）：
     量測根因——舊版卡高 height 360ms transition 是版面屬性，
     背景整頁（社區列表／比較表／走勢圖／地圖）每幀跟著
     重排＋重繪；同時 wrap margin-top、凍結表頭 top、卡片
     box-shadow 也逐幀 transition，ResizeObserver 再逐幀把
     卡高寫進 :root 的 --home-stuck-card-h，觸發全文件樣式
     重算。iOS 上每幀成本疊加就是背景上滑一頓一頓。
     改法保留同樣 360ms 動畫與外觀，但版面一次到位：
     React 直接套用最終卡高／margin（只重排一次），繪製前
     用 WAAPI 把視覺補回去——背景各區塊只做 transform
     translateY（合成器位移、不重排不重繪，地圖 canvas 與
     圖表 SVG 不逐幀重畫），卡片 height 動畫同步以負
     margin-bottom 抵銷、版面佔位恆等於最終高、不推擠
     背景，卡頂 margin 差以 transform 補。三者同 duration
     同 easing，卡底與背景頂全程貼合。動畫中再按展開／
     縮起，先量目前視覺高與位移再反向，不跳位。減少動態
     直接切換不動畫。 */
  const flipAnimsRef = useRef<Animation[]>([]);
  const flipTokenRef = useRef(0);
  const prevCollapsedRef = useRef(collapsed);
  const prevCardHRef = useRef<number | null>(null);
  const prevWrapMarginRef = useRef(0);
  const firstHeightEffectRef = useRef(true);
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    const finalH = cardHeight ?? card?.offsetHeight ?? 0;
    const finalMargin = wrap
      ? parseFloat(getComputedStyle(wrap).marginTop) || 0
      : 0;
    const collapsedChanged = prevCollapsedRef.current !== collapsed;
    prevCollapsedRef.current = collapsed;
    if (firstHeightEffectRef.current) {
      firstHeightEffectRef.current = false;
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    if (!collapsedChanged) {
      /* 非收合變化（社區選擇展開改自然高）：卡高即時跟著
         內容、不動畫；只更新定版值供下次收合／展開 FLIP
         起始值。FLIP 進行中不搶。 */
      if (flipAnimsRef.current.length === 0) {
        prevCardHRef.current = finalH;
        prevWrapMarginRef.current = finalMargin;
      }
      return;
    }
    /* 深處點小膠囊展開（v1.19.13 卡在文件流）：卡頂不在
       畫面內時不做 FLIP，直接捲回卡片位置（tab 列下方）
       讓全卡露出，不然展開在畫面上方看不到、背景被推走
       很怪。卡頂已在畫面內照常 FLIP 長回。 */
    if (!collapsed && activeRef.current && wrap) {
      const safe =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--twsa-safe-area-inset-top",
          ),
        ) || 0;
      const threshold = safe + 64;
      const wrapTop = wrap.getBoundingClientRect().top;
      if (wrapTop < threshold - 4 || wrapTop > window.innerHeight - 80) {
        const scroller = pageScroller();
        if (scroller) {
          scroller.scrollTo({
            top: scroller.scrollTop + wrapTop - threshold,
            behavior: window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches
              ? "auto"
              : "smooth",
          });
        }
        prevCardHRef.current = finalH;
        prevWrapMarginRef.current = finalMargin;
        return;
      }
    }
    if (
      !activeRef.current ||
      !wrap ||
      !card ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    /* 起始視覺狀態：動畫中反向先量目前值，否則用上次定版值。 */
    const running = flipAnimsRef.current.length > 0;
    const translateYOf = (el: HTMLElement): number => {
      const m = getComputedStyle(el).transform.match(
        /matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([\d.-]+)\)/,
      );
      return m ? parseFloat(m[1] ?? "0") || 0 : 0;
    };
    const startH = running
      ? card.offsetHeight
      : (prevCardHRef.current ?? finalH);
    const startMargin = running
      ? finalMargin + translateYOf(card)
      : prevWrapMarginRef.current;
    const startOffset = startH + startMargin - (finalH + finalMargin);
    if (Math.abs(startOffset) < 1 && Math.abs(startH - finalH) < 1) {
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    /* 背景區塊：卡的後續兄弟一路往上收到 tab 面板為止，
       再加面板容器後方的區塊；隱藏面板、滑移中的舊頁
       （自有 transform 動畫）、fixed 浮層不碰。 */
    const background: HTMLElement[] = [];
    const collect = (from: HTMLElement | null) => {
      let sib = from?.nextElementSibling as HTMLElement | null;
      while (sib) {
        if (
          !sib.hidden &&
          !sib.classList.contains("home-tab-panel") &&
          getComputedStyle(sib).position !== "fixed"
        )
          background.push(sib);
        sib = sib.nextElementSibling as HTMLElement | null;
      }
    };
    let node: HTMLElement | null = wrap;
    while (node && !node.classList.contains("home-tab-panel")) {
      collect(node);
      node = node.parentElement;
    }
    collect(node?.parentElement ?? null);
    const token = ++flipTokenRef.current;
    flipAnimsRef.current.forEach((a) => a.cancel());
    document.documentElement.classList.add("home-filter-flipping");
    setHeightAnimating(true);
    const timing: KeyframeAnimationOptions = {
      duration: 360,
      easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
      fill: "forwards",
    };
    const anims: Animation[] = [
      card.animate(
        [
          {
            height: `${startH}px`,
            marginBottom: `${finalH - startH}px`,
            transform: `translateY(${startMargin - finalMargin}px)`,
          },
          {
            height: `${finalH}px`,
            marginBottom: "0px",
            transform: "translateY(0px)",
          },
        ],
        timing,
      ),
    ];
    for (const el of background) {
      el.style.willChange = "transform";
      anims.push(
        el.animate(
          [
            { transform: `translateY(${startOffset}px)` },
            { transform: "translateY(0px)" },
          ],
          timing,
        ),
      );
    }
    flipAnimsRef.current = anims;
    prevCardHRef.current = finalH;
    prevWrapMarginRef.current = finalMargin;
    const t = window.setTimeout(() => {
      if (flipTokenRef.current !== token) return;
      anims.forEach((a) => a.cancel());
      background.forEach((el) => {
        el.style.willChange = "";
      });
      document.documentElement.classList.remove("home-filter-flipping");
      flipAnimsRef.current = [];
      setHeightAnimating(false);
    }, 400);
    return () => window.clearTimeout(t);
  }, [collapsed, cardHeight]);
  /* 卸載清掉 FLIP 殘留（html class 與動畫），不留給下一頁。 */
  useEffect(
    () => () => {
      flipAnimsRef.current.forEach((a) => a.cancel());
      flipAnimsRef.current = [];
      document.documentElement.classList.remove("home-filter-flipping");
    },
    [],
  );
  /* 卡不置頂（v1.19.13），凍結表頭停靠在 tab 列下方、
     不需避讓卡高：--home-stuck-card-h 恆寫 0（舊版置頂
     卡公布的可見高清掉，避免表頭停在畫面下方）。 */
  useLayoutEffect(() => {
    if (!active) return;
    document.documentElement.style.setProperty("--home-stuck-card-h", "0px");
  }, [active]);
  useEffect(
    () => () => {
      if (activeRef.current)
        document.documentElement.style.removeProperty("--home-stuck-card-h");
    },
    [],
  );
  return (
    <div
      ref={wrapRef}
      className={`home-filter-wrap ${className}`}
      style={collapsed ? { marginTop: 0 } : undefined}
    >
      <section
        ref={cardRef}
        aria-label={ariaLabel}
        aria-hidden={collapsed || undefined}
        inert={collapsed}
        className={`home-filter-card rounded-2xl bg-[var(--surface)] ${
          heightAnimating ? "is-height-animating" : ""
        } ${collapsed ? "is-hidden" : ""} ${
          collapsed || heightAnimating ? "overflow-hidden" : ""
        }`}
        style={cardHeight != null ? { height: cardHeight } : undefined}
      >
        {/* v1.19.4 使用者指定不要淡入淡出：搜尋卡出現／收起
            只留高度平順過渡，內層不淡入、不位移。 */}
        <div ref={innerRef} className="home-filter-inner px-4 pb-4">
        {/* 搜尋列就是卡頂一般列（v1.19.13 回到頁面內容）：
            不置頂不浮動，跟卡一起捲；上距由
            .home-filter-search-bar 的 padding 提供，與舊
            py-4 同高，版面不跳。縮起鈕在列右側。 */}
        <div className="home-filter-search-bar">
          <HomeSearchRow
            query={query}
            onQueryChange={onQueryChange}
            queryAriaLabel={queryAriaLabel}
            inputRef={inputRef}
            trailingAction={
              <>
                {trailingAction}
                <FilterCardClearButton
                  ariaLabel={clearAriaLabel}
                  onClearAll={onClearAll}
                />
                <FilterCardCollapseButton
                  onCollapse={() => filterBar.onCollapsedChange(true)}
                />
              </>
            }
          />
        </div>
        {visibleFilters.map((f) => (
          <FilterMultiSelect
            key={f.noun}
            noun={f.noun}
            options={f.options}
            selected={f.selected}
            allCount={f.allCount}
            onChange={f.onChange}
            ariaLabel={f.ariaLabel}
            formatButtonText={f.formatButtonText}
            optionCountText={f.optionCountText}
            surface="var(--surface2)"
            heightClass="h-10"
            className="mt-2.5"
          />
        ))}
        {children}
        </div>
      </section>
    </div>
  );
}

/* ---------- 區塊內可拖拉捲軸清單（獲利率勾選社區） ----------
   社區太多時清單不要太長（使用者指定，小工具設計單一捲軸的例外）：
   限高約 8 列（theme.css .compare-community-scroll）、區塊內上下
   捲動；全選列與篩選列放在捲動區外，固定不捲走。原生捲軸隱藏，
   右側自訂 thumb 與全頁 DragScrollbar 同款：可拖拉、點軌道跳轉、
   鍵盤方向鍵捲動。軌道在卡片內、不在畫面右緣，捲動區 overscroll
   contain 捲到底不連動全頁，兩條捲軸不衝突。thumb 位置直接寫
   DOM style（rAF 節流），勾選／過濾只更新變動列、捲動位置保留。
   右側預留 14px 捲軸槽，勾選列數字不被 thumb 蓋住。 */
function InnerDragScrollList({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(false);
  const dragRef = useRef(false);
  const activeTimer = useRef(0);
  const lastThumbRef = useRef({ h: -1, top: -1 });

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const track = trackRef.current;
        const thumb = thumbRef.current;
        if (!track || !thumb) return;
        const { scrollTop, scrollHeight, clientHeight } = scroller;
        const maxScroll = scrollHeight - clientHeight;
        /* 顯示遲滯（v1.29.4，同 DragScrollbar）：>24 出現、
           <=0 消失，門檻附近高度震盪不反覆淡入淡出閃動。 */
        setScrollable((prev) =>
          maxScroll > 24 ? true : maxScroll <= 0 ? false : prev,
        );
        if (maxScroll <= 0) return;
        const trackH = track.clientHeight;
        const thumbH = Math.max(40, (clientHeight / scrollHeight) * trackH);
        const thumbTop =
          (Math.min(Math.max(scrollTop, 0), maxScroll) / maxScroll) *
          (trackH - thumbH);
        const last = lastThumbRef.current;
        if (Math.abs(last.h - thumbH) > 0.5) {
          thumb.style.height = `${thumbH}px`;
          last.h = thumbH;
        }
        if (Math.abs(last.top - thumbTop) > 0.5) {
          thumb.style.transform = `translateY(${thumbTop}px)`;
          last.top = thumbTop;
        }
        track.setAttribute(
          "aria-valuenow",
          String(Math.round((scrollTop / maxScroll) * 100)),
        );
      });
    };
    const onScroll = () => {
      update();
      setActive(true);
      window.clearTimeout(activeTimer.current);
      /* 淡出遲滯 1600ms（v1.29.4）：慣性捲動中途短暫停頓
         不讓 thumb 先淡下去又被下一個 scroll 事件拉回來閃。 */
      activeTimer.current = window.setTimeout(() => setActive(false), 1600);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    // 內容高度變（過濾增減列、名稱換行）時 thumb 長度/位置跟著更新。
    const ro = new ResizeObserver(update);
    ro.observe(scroller);
    if (contentRef.current) ro.observe(contentRef.current);
    update();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(activeTimer.current);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", update);
      ro.disconnect();
    };
  }, []);

  const scrollToRatio = (ratio: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTop = Math.min(Math.max(ratio, 0), 1) * maxScroll;
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const scroller = scrollRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;
    e.preventDefault();
    e.stopPropagation();
    track.setPointerCapture(e.pointerId);
    const trackRect = track.getBoundingClientRect();
    const thumbH = thumb.offsetHeight;
    const thumbTop = thumb.getBoundingClientRect().top - trackRect.top;
    const y = e.clientY - trackRect.top;
    // 點在 thumb 外：先把 thumb 中心跳到點按處，再接著拖。
    const grabOffset =
      y >= thumbTop && y <= thumbTop + thumbH ? y - thumbTop : thumbH / 2;
    if (grabOffset === thumbH / 2 && (y < thumbTop || y > thumbTop + thumbH))
      scrollToRatio((y - thumbH / 2) / Math.max(trackRect.height - thumbH, 1));
    dragRef.current = true;
    track.dataset.grabOffset = String(grabOffset);
    track.dataset.trackTop = String(trackRect.top);
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!dragRef.current || !track || !thumb) return;
    e.preventDefault();
    e.stopPropagation();
    const trackH = track.clientHeight;
    const thumbH = thumb.offsetHeight;
    const grabOffset = Number(track.dataset.grabOffset ?? thumbH / 2);
    const trackTop = Number(
      track.dataset.trackTop ?? track.getBoundingClientRect().top,
    );
    scrollToRatio(
      (e.clientY - trackTop - grabOffset) / Math.max(trackH - thumbH, 1),
    );
  };
  const endDrag = () => {
    dragRef.current = false;
    setDragging(false);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const page = scroller.clientHeight * 0.9;
    const map: Record<string, number> = {
      ArrowDown: scroller.scrollTop + 64,
      ArrowUp: scroller.scrollTop - 64,
      PageDown: scroller.scrollTop + page,
      PageUp: scroller.scrollTop - page,
      Home: 0,
      End: scroller.scrollHeight,
    };
    const target = map[e.key];
    if (target == null) return;
    e.preventDefault();
    scroller.scrollTop = target;
  };

  return (
    <div className="relative -mx-2">
      <div
        ref={scrollRef}
        role="region"
        aria-label={ariaLabel}
        className="compare-community-scroll pl-2 pr-[14px]"
      >
        <div ref={contentRef}>{children}</div>
      </div>
      <div
        ref={trackRef}
        role="scrollbar"
        aria-label={`${ariaLabel}捲軸`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        aria-hidden={!scrollable || undefined}
        tabIndex={scrollable ? 0 : -1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className="absolute bottom-1 right-0 top-1 z-10 w-4 touch-none outline-none"
        style={{
          cursor: dragging ? "grabbing" : "pointer",
          opacity: scrollable ? 1 : 0,
          pointerEvents: scrollable ? undefined : "none",
          transition: "opacity 250ms ease",
        }}
      >
        <span
          aria-hidden
          className="absolute inset-y-0 right-[5px] w-px rounded-full"
          style={{
            background: "var(--border)",
            opacity: dragging || active ? 0.9 : 0.45,
            transition: "opacity 250ms ease",
          }}
        />
        <div
          ref={thumbRef}
          aria-hidden
          className="absolute right-[3px] top-0 rounded-full"
          style={{
            width: dragging ? 10 : 6,
            background: "color-mix(in srgb, var(--dim) 72%, transparent)",
            opacity: dragging || active ? 1 : 0.55,
            transition: "opacity 250ms ease",
            willChange: "transform",
          }}
        />
      </div>
    </div>
  );
}

/** 房型欄標籤拆行（獲利率各房型價差／房價各房型單價表頭共用）：
    長標籤拆兩行，表頭高度由最高標籤決定。 */
function layoutLabelLines(
  label: string,
): { text: string; small?: boolean }[] {
  return label === "4房(含以上)"
    ? [{ text: "4房" }, { text: "(含以上)", small: true }]
    : label === "一般事務所"
      ? [{ text: "一般" }, { text: "事務所" }]
      : label === "格局未顯示"
        ? [{ text: "格局" }, { text: "未顯示" }]
        : [{ text: label }];
}

/* 文字寬估算（獲利率／房價比較表與房型表欄寬共用）：字寬係數以
   實測校準（tnum 數字/+ 約 0.556em、% 約 0.89em、・與中文 1em、
   逗號/小數點 0.278em、空白 0.25em）。 */
function estTextPx(s: string, fontPx: number): number {
  return [...s].reduce((sum, ch) => {
      const em =
        /[0-9+\-−]/.test(ch)
          ? 0.556
          : ch === "%"
            ? 0.89
            : ch === "." || ch === ","
              ? 0.278
              : ch === "(" || ch === ")"
                ? 0.4
                : ch === " "
                ? 0.25
                : ch.charCodeAt(0) > 0x2e7f
                  ? 1
                  : 0.6;
      return sum + em * fontPx;
    }, 0);
}

interface CompareRow {
  project: HomeProject;
  /** 時間區間篩選後的統計（長條圖／比較表／房型／王榜共用）。 */
  stats: ResaleProfitStats;
  /** 未套時間區間的轉手組數：區分「尚無轉手」與「無符合轉手」。 */
  basePairCount: number;
  structure: BuildingStructure;
  colorIndex: number;
}

/* ---------- 比較頁共用 template（v1.11.0） ----------
   獲利率比較與房價比較共用同一套小元件與勾選收合盒，調整一處兩頁生效：
   communityDot（社區色點）、lifeCircleTagFor／lifeCircleLineFor（生活圈
   膠囊／名下小字，參數 colorIndex 對照表）、sectionHead（區塊標題＋ⓘ）、
   lowCountBadgeFor（筆數不足膠囊，參數單位組／筆）、
   CommunitySelectionBox（勾選收合盒：標題已選數、全選顯示中／清除、
   全選全部列、限高內部捲軸清單、篩選狀態列）與 CommunitySelectionRow
   （勾選列：checkbox、色點、名稱、縣市行政區建商生活圈、右側數字由
   呼叫端以 right 傳入）。各頁只傳參數與右側數字，版面只改這裡。 */
const communityDot = (colorIndex: number, className = "") => (
  <span
    aria-hidden
    className={`export-badge h-2.5 w-2.5 shrink-0 rounded-full ${className}`}
    style={{ background: `var(--bldg-${colorIndex})` }}
  />
);
/* ---------- 各房型矩陣表共用 template（v1.12.31 X/Y 對換） ----------
   社區為列、房型為欄（原房型列×社區欄）：房型最多 8 種、社區可達
   53 個，社區放列走頁面直向捲動（與排名／比較表同序、同方向），
   房型欄少、手機一屏看完或只短距離橫滑；同房型跨社區比較改直向
   掃一欄、數字右對齊成欄，不再橫滑找社區、社區名也不再擠在窄
   表頭直排換行。社區欄移出水平捲動區固定左欄實底（色點＋名稱＋
   複製，水平捲動時留住、不透字；不用 table sticky 首欄，手機
   WebView 上會跟著滑走，v1.9.50／v1.9.53），房型表頭置頂凍結列
   （頁面直向捲動時留住），左上「社區」角格固定實底。水平捲動只有
   表身一個原生容器，表頭內層 transform 同步（v1.9.55，不雙容器互寫
   scrollLeft 造成上方 lag；凍結分界無模糊髮絲線），從表頭起拖以
   pointer 1:1 轉交表身、放開慣性滑行，垂直滑動交回頁面。
   表格寬度用 JS 算好的純 rem（不可 calc 乘法，Safari 不支援）；
   寬螢幕以 max(內容寬, 100%) 撐滿、欄寬等比放大，表頭表身同寬
   同起點對齊。獲利率各房型價差與房價各房型單價共用，格內容由
   呼叫端 renderCell 傳入，列高兩邊固定同高、凍結欄與數字列對齊。 */
const LAYOUT_MATRIX_NAME_COL_REM = 7.25;
function LayoutMatrixTable({
  labels,
  rows,
  numericColRem,
  rowHeightRem,
  ariaLabel,
  toast,
  renderCell,
}: {
  labels: string[];
  rows: { slug: string; name: string; colorIndex: number }[];
  numericColRem: number;
  rowHeightRem: number;
  ariaLabel: string;
  toast: ToastFn;
  renderCell: (rowIndex: number, label: string) => ReactNode;
}) {
  /* 單一捲動容器同一 table（主版 v1.41.1 同步）：舊三區塊
     scrollLeft／transform 同步在 iOS 觸控捲動跟不上，表頭與
     表身錯位、4房表頭被卡掉；改容器內雙向捲動，社區欄
     sticky left、房型表頭 sticky top、角格雙凍結，物理同捲。
     容器限高是 sticky top 生效前提；截圖展開全高。 */
  const totalRem =
    LAYOUT_MATRIX_NAME_COL_REM + labels.length * numericColRem + 0.5;
  const tableWidth = `max(${totalRem}rem, 100%)`;
  return (
    <div className="-mx-4 mt-3">
      <div
        tabIndex={0}
        aria-label={ariaLabel}
        data-export-expand
        className="frozen-table-scroll"
        style={{ maxHeight: "min(78dvh, 44rem)" }}
      >
        <table
          className="tnum border-separate border-spacing-0"
          style={{ tableLayout: "fixed", width: tableWidth }}
        >
          <colgroup>
            <col style={{ width: `${LAYOUT_MATRIX_NAME_COL_REM}rem` }} />
            {labels.map((label, i) => (
              <col
                key={label}
                style={{
                  width: `${i === labels.length - 1 ? numericColRem + 0.5 : numericColRem}rem`,
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th
                scope="col"
                data-freeze-left
                className="sticky left-0 top-0 z-30 bg-[var(--surface)] pb-1.5 pl-3 pr-2 text-left align-bottom text-[11px] font-normal text-[var(--dim)] shadow-[1px_0_0_var(--border),0_1px_0_var(--border)]"
              >
                社區
              </th>
              {labels.map((label, i) => (
                <th
                  key={label}
                  scope="col"
                  className={`sticky top-0 z-20 bg-[var(--surface)] py-1.5 pl-0.5 text-right align-bottom font-normal shadow-[0_1px_0_var(--border)] ${i === labels.length - 1 ? "pr-4" : "pr-2"}`}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{
                        background: LAYOUT_COLORS[label] ?? "var(--gray-tag)",
                      }}
                    />
                    <span
                      className="flex flex-col items-end leading-tight"
                      style={{
                        color: LAYOUT_TEXT_COLORS[label] ?? "var(--text)",
                      }}
                    >
                      {layoutLabelLines(label).map((line) => (
                        <span
                          key={line.text}
                          className={`whitespace-nowrap font-bold ${line.small ? "text-[11px] font-semibold opacity-85" : "text-[13px]"}`}
                        >
                          {line.text}
                        </span>
                      ))}
                    </span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.slug}>
                <th
                  scope="row"
                  data-freeze-left
                  className="sticky left-0 z-10 bg-[var(--surface)] py-1 pl-3 pr-2 text-left align-middle shadow-[1px_0_0_var(--border)]"
                  style={{ height: `${rowHeightRem}rem` }}
                >
                  <span className="flex items-center gap-1">
                    {communityDot(row.colorIndex)}
                    <span className="min-w-0 flex-1 break-words text-[13px] font-bold leading-tight">
                      {row.name}
                    </span>
                    <CopyProjectNameButton name={row.name} toast={toast} compact />
                  </span>
                </th>
                {labels.map((label, i) => (
                  <td
                    key={label}
                    className={`border-t border-[var(--border)] py-1 pl-0.5 text-right align-middle ${i === labels.length - 1 ? "pr-4" : "pr-2"}`}
                    style={{ height: `${rowHeightRem}rem` }}
                  >
                    {renderCell(rowIndex, label)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const lifeCircleTagFor = (
  p: HomeProject,
  lifeCircleColorIndex: Map<string, number>,
) => {
  const lc = lifeCircleValueOf(p);
  if (!lc) return null;
  const ci = lifeCircleColorIndex.get(lc) ?? 0;
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold leading-tight"
      style={{ background: `var(--bldg-${ci}-bg)`, color: `var(--bldg-${ci})` }}
    >
      {lc}
    </span>
  );
};
const lifeCircleLineFor = (
  p: HomeProject,
  lifeCircleColorIndex: Map<string, number>,
) => {
  const lc = lifeCircleValueOf(p);
  if (!lc) return null;
  const ci = lifeCircleColorIndex.get(lc) ?? 0;
  return (
    <span
      className="block break-words text-[11px] font-semibold leading-tight"
      style={{ color: `var(--bldg-${ci})` }}
    >
      {lc}
    </span>
  );
};
const sectionHead = (title: string, info?: ReactNode) => (
  <div className="flex items-center justify-between gap-2">
    <h3 className="text-base font-bold">{title}</h3>
    {info}
  </div>
);
/* 比較表排序共用 template（v1.12.16 點表頭排序、v1.12.29 多組
   疊加，與明細多條件排序同模式）：兩比較表點表頭加入排序條件，
   依點選順序為優先序、各自升降、表頭顯示優先序數字、條件列可
   移除單一條件、組合存 session＋伺服器偏好記住；往下滑表頭凍結。
   排序狀態形狀／正規化／切換／排序演算法／表頭按鈕／條件列只寫
   這一處，兩表只傳欄位鍵、標籤與取值函式。缺值（無轉手／無成交／
   年化不足／近期變化筆數不足）該條件一律排最後，不因升降跑到
   最前面；逐條比、第一條件相同才比第二，同值維持原順序（預設
   中位排序），不跳動。表頭凍結由呼叫端把表頭列設 sticky
   top-safe-offset-2＋實底（與房型表凍結列同 offset，兩表在不同
   section、各自 section 內生效，不互相重疊）。 */
function normalizeCompareTableSort(
  raw: unknown,
  keys: readonly string[],
): CompareTableSort[] | null {
  /* 新版陣列（多組條件，順序＝優先序）；舊版單一物件轉成一條，
     已存偏好不遺失。只留合法且不重複的欄位，無合法條件回 null
     由呼叫端套預設（中位由大到小）。 */
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const seen = new Set<string>();
  const rules: CompareTableSort[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const { key, dir } = item as { key?: unknown; dir?: unknown };
    if (typeof key !== "string" || !keys.includes(key) || seen.has(key))
      continue;
    if (dir !== "asc" && dir !== "desc") continue;
    seen.add(key);
    rules.push({ key, dir });
  }
  return rules.length > 0 ? rules : null;
}
/** 點表頭：未加入的欄位加到條件列尾端（點選順序＝優先序，
 *  數字欄預設由大到小、社區名由小到大）；已加入的欄位原地
 *  切換升降、優先序不變。移除單一條件走條件列的 ✕。 */
function nextCompareTableSort(
  current: CompareTableSort[],
  key: string,
): CompareTableSort[] {
  if (current.some((r) => r.key === key))
    return current.map((r) =>
      r.key === key ? { ...r, dir: r.dir === "desc" ? "asc" : "desc" } : r,
    );
  return [...current, { key, dir: key === "name" ? "asc" : "desc" }];
}
function sortCompareTableRows<T>(
  rows: T[],
  rules: CompareTableSort[],
  valueOf: (row: T, key: string) => number | string | null,
): T[] {
  return [...rows].sort((a, b) => {
    for (const rule of rules) {
      const sign = rule.dir === "desc" ? -1 : 1;
      const va = valueOf(a, rule.key);
      const vb = valueOf(b, rule.key);
      if (va == null && vb == null) continue;
      if (va == null) return 1;
      if (vb == null) return -1;
      const c =
        typeof va === "string" && typeof vb === "string"
          ? va.localeCompare(vb, "zh-Hant")
          : Number(va) - Number(vb);
      if (c !== 0) return sign * c;
    }
    return 0;
  });
}
/** 排序條件列（多組疊加時顯示，與明細多條件排序同模式）：
 *  依優先順序排列的膠囊，數字圈＝優先序、拖曳把手調整優先序
 *  （v1.12.48 與明細排序面板共用 useDragReorder，不用箭頭）、
 *  點膠囊切換該條件升降、✕ 移除單一條件（剩一條時整列收起，
 *  表頭仍可切換）。兩表共用，只傳欄位標籤對照。 */
function CompareSortSummary({
  rules,
  options,
  onChange,
}: {
  rules: CompareTableSort[];
  options: readonly { key: string; label: string }[];
  onChange: (next: CompareTableSort[]) => void;
}) {
  const dragSort = useDragReorder(rules, onChange, "wrap");
  if (rules.length < 2) return null;
  const labelOf = (key: string) =>
    options.find((o) => o.key === key)?.label ?? key;
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="目前排序條件，依優先順序"
    >
      <span className="text-xs font-semibold text-[var(--dim)]">排序</span>
      {rules.map((rule, i) => (
        <span
          key={rule.key}
          ref={dragSort.registerItem(rule.key)}
          style={dragSort.itemStyle(rule.key)}
          className={`inline-flex items-center gap-1 rounded-full py-1 pl-1 pr-1 ${
            dragSort.dragKey === rule.key
              ? "bg-[var(--surface)] shadow-lg ring-1 ring-[var(--border)]"
              : "bg-[var(--surface2)]"
          }`}
        >
          <button
            type="button"
            {...dragSort.handleProps(rule.key, labelOf(rule.key), i)}
            className="flex h-6 min-h-0 w-5 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-full text-[var(--dim)] active:cursor-grabbing"
          >
            <SortDragGrip className="h-3.5 w-2.5" />
          </button>
          <span
            aria-hidden
            data-sort-order-badge
            className="export-badge tnum flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[10px] font-bold text-white"
          >
            {i + 1}
          </span>
          <button
            type="button"
            aria-label={`${labelOf(rule.key)}第 ${i + 1} 優先，目前${rule.dir === "desc" ? "由大到小" : "由小到大"}，點按切換升降`}
            onClick={() =>
              onChange(
                rules.map((r, j) =>
                  j === i
                    ? { ...r, dir: r.dir === "desc" ? "asc" : "desc" }
                    : r,
                ),
              )
            }
            className="pressable flex min-h-0 items-center gap-0.5 text-xs font-semibold text-[var(--accent)]"
          >
            {labelOf(rule.key)}
            <span aria-hidden>{rule.dir === "desc" ? "↓" : "↑"}</span>
          </button>
          <button
            type="button"
            aria-label={`移除${labelOf(rule.key)}排序條件`}
            onClick={() => onChange(rules.filter((_, j) => j !== i))}
            className="pressable flex h-5 min-h-0 w-5 shrink-0 items-center justify-center rounded-full text-[11px] text-[var(--red)]"
          >
            <span aria-hidden>✕</span>
          </button>
        </span>
      ))}
    </div>
  );
}
/** 可排序表頭按鈕：目前排序欄藍字粗體，其他欄淡字提示可點；
 *  aria-label 講明目前方向與點按結果。排序指示用 SF Symbols 風格
 *  細線上下 chevron（SVG 圓角筆畫，v1.12.29 使用者指出原 ↕ 在
 *  iOS 變 emoji 方塊箭頭很難看）：目前方向 chevron 藍色、反方向
 *  淡灰，未排序欄上下都淡灰；不用文字箭頭字元避免 emoji 呈現。
 *  min-h-0 抵銷全域 button 最小高度，表頭兩行對齊不被撐高；
 *  寬度吃滿欄位、文字靠欄位對齊邊（右欄靠右與數字右緣切齊）。 */
function CompareSortHeaderButton({
  label,
  sortKey,
  sort,
  onSort,
  align = "right",
  className = "",
}: {
  label: string;
  sortKey: string;
  sort: CompareTableSort[];
  onSort: (key: string) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const ruleIndex = sort.findIndex((r) => r.key === sortKey);
  const rule = ruleIndex >= 0 ? sort[ruleIndex] : undefined;
  const active = rule != null;
  return (
    <button
      type="button"
      data-sort-key={sortKey}
      aria-label={`依${label}排序，目前${
        rule
          ? `第 ${ruleIndex + 1} 優先、${rule.dir === "desc" ? "由大到小" : "由小到大"}`
          : "未依此欄排序"
      }，點按${active ? "切換升降" : `加入排序條件，成為第 ${sort.length + 1} 優先`}`}
      onClick={() => onSort(sortKey)}
      /* 表頭主欄名 13px semibold（v1.12.29 使用者要求放大一點）：
         子標籤（萬/坪、年化、賺賠平）維持容器 11px，表身名稱
         13px 粗體、數字 14px，層級清楚；欄寬不動、靠欄間距
         吸收，窄螢幕不溢位不重疊（截圖驗證兩表）。 */
      className={`pressable block min-h-0 w-full whitespace-nowrap py-[3px] text-[13px] font-semibold leading-tight ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`}
      style={
        active ? { color: "var(--accent)", fontWeight: 800 } : undefined
      }
    >
      {label}
      {rule && sort.length > 1 && (
        <span
          aria-hidden
          className="tnum ml-0.5 align-super text-[10px] font-extrabold leading-none text-[var(--accent)]"
        >
          {ruleIndex + 1}
        </span>
      )}
      <svg
        aria-hidden
        viewBox="0 0 10 14"
        width={9}
        height={13}
        className="ml-0.5 inline-block shrink-0 align-[-2px]"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.7}
      >
        <path
          d="M1.6 5.2 L5 1.9 L8.4 5.2"
          stroke={
            rule?.dir === "asc" ? "var(--accent)" : "var(--dim)"
          }
          opacity={rule?.dir === "asc" ? 1 : active ? 0.32 : 0.55}
        />
        <path
          d="M1.6 8.8 L5 12.1 L8.4 8.8"
          stroke={
            rule?.dir === "desc" ? "var(--accent)" : "var(--dim)"
          }
          opacity={rule?.dir === "desc" ? 1 : active ? 0.32 : 0.55}
        />
      </svg>
    </button>
  );
}

const lowCountBadgeFor = (count: number, unit: string) =>
  count >= 1 && count <= 2 ? (
    <span
      className="mt-1 inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none"
      style={{ background: "var(--yellow-bg)", color: "var(--yellow-tag)" }}
      aria-label={`筆數不足，僅 ${count} ${unit}，數字僅供參考`}
    >
      ⚠ 筆數不足
    </span>
  ) : null;

/** 我的最愛星號鈕（社區卡片與比較勾選列共用一支）：SF Symbols
 *  風格星形 SVG，實心琥珀＝已加入最愛、空心灰＝未加入；
 *  aria-pressed＋名稱講明切換結果。勾選列在 label 內，點按
 *  preventDefault 不連帶勾選。 */
function FavoriteButton({
  name,
  favorite,
  onToggle,
  className = "",
}: {
  name: string;
  favorite: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={favorite}
      aria-label={
        favorite ? `將${name}移出我的最愛` : `將${name}加入我的最愛`
      }
      title={favorite ? "移出我的最愛" : "加入我的最愛"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={`pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${className}`}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill={favorite ? "#f5a623" : "none"}
        stroke={favorite ? "#d98a00" : "var(--dim)"}
        strokeWidth={1.8}
        strokeLinejoin="round"
      >
        <path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7L8 13.5l-4.2-4 5.7-.7z" />
      </svg>
    </button>
  );
}

function CommunitySelectionRow({
  project: p,
  checked,
  onToggle,
  colorIndex,
  compareLabel,
  lifeCircleTag,
  right,
  toast,
  favorite,
  onToggleFavorite,
}: {
  project: HomeProject;
  checked: boolean;
  onToggle: () => void;
  colorIndex: number;
  compareLabel: string;
  /** 我的最愛（與社區列表卡片同一份狀態）：星號切換不連帶勾選。 */
  favorite: boolean;
  onToggleFavorite: () => void;
  lifeCircleTag: ReactNode;
  right: ReactNode;
  toast: ToastFn;
}) {
  return (
    <label
      className="-mx-2 flex cursor-pointer select-none items-center gap-3.5 rounded-xl py-2 pl-3.5 pr-3.5 hover:bg-transparent active:bg-transparent"
      style={
        checked
          ? { background: "color-mix(in srgb, var(--accent) 7%, transparent)" }
          : undefined
      }
    >
      <Checkbox
        label={`勾選${p.name}加入${compareLabel}`}
        checked={checked}
        onToggle={onToggle}
      />
      {communityDot(colorIndex)}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-start gap-0.5">
          <span className="min-w-0 break-words text-[15px] font-semibold leading-snug">
            {p.name}
          </span>
          <CopyProjectNameButton name={p.name} toast={toast} compact />
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {[p.city.trim(), p.district].filter(Boolean).length > 0 && (
            <span className="whitespace-nowrap text-xs text-[var(--dim)]">
              {[p.city.trim(), p.district].filter(Boolean).join("・")}
            </span>
          )}
          <span className="whitespace-nowrap text-xs text-[var(--dim)]">
            {builderLabel(p)}
          </span>
          {lifeCircleTag}
        </span>
      </span>
      <span className="tnum shrink-0 whitespace-nowrap text-right">{right}</span>
      <FavoriteButton
        name={p.name}
        favorite={favorite}
        onToggle={onToggleFavorite}
        className="-mr-1"
      />
    </label>
  );
}

function CommunitySelectionBox({
  id,
  open,
  onToggleOpen,
  selectedCount,
  totalCount,
  filtering,
  visibleCount,
  visibleSelectedCount,
  hiddenSelectedCount,
  allVisibleSelected,
  onSelectVisible,
  onClear,
  allSelected,
  someSelected,
  onToggleSelectAll,
  children,
}: {
  id: string;
  open: boolean;
  onToggleOpen: () => void;
  selectedCount: number;
  totalCount: number;
  filtering: boolean;
  visibleCount: number;
  visibleSelectedCount: number;
  hiddenSelectedCount: number;
  allVisibleSelected: boolean;
  onSelectVisible: () => void;
  onClear: () => void;
  allSelected: boolean;
  someSelected: boolean;
  onToggleSelectAll: () => void;
  children: ReactNode;
}) {
  /* 標題列數量直接顯示過濾後數字（v1.12.17 使用者截圖：上方篩
     苗栗縣剩 12 個，標題卻寫已選 53／53・顯示中 12）：篩選中
     已選數只算顯示中的社區，不顯示全部總數；顯示中社區全已選
     時只寫已選 N 個（兩數相同不重複），部分已選才附顯示中數。
     未篩選同理只寫已選數、不帶總數分母。展開內「全選全部社區」
     列右側數量與標題一致只寫已選數（v1.12.34 使用者截圖：外面
     已選 7 個、裡面寫 53／53 不一致），不帶全部總數分母；
     全選動作範圍仍由列名與 aria 說明。 */
  const headerSelected = filtering ? visibleSelectedCount : selectedCount;
  const showVisibleCount = filtering && visibleSelectedCount !== visibleCount;
  const boxBody = (
    <>
          <div className="flex justify-end gap-1.5 pt-1">
            <button
              type="button"
              aria-label={`全選目前篩選顯示中的社區（共 ${visibleCount} 個）`}
              disabled={allVisibleSelected}
              onClick={onSelectVisible}
              className="pressable h-9 whitespace-nowrap rounded-full bg-[var(--surface2)] px-3.5 text-sm font-semibold text-[var(--accent)] disabled:opacity-40"
            >
              全選顯示中
            </button>
            <button
              type="button"
              aria-label="清除全部勾選"
              disabled={selectedCount === 0}
              onClick={onClear}
              className="pressable h-9 rounded-full bg-[var(--surface2)] px-3.5 text-sm font-semibold disabled:opacity-40"
            >
              清除
            </button>
          </div>
          <div className="mt-2">
            <label className="-mx-2 flex cursor-pointer select-none items-center gap-3.5 rounded-xl bg-[var(--surface2)] py-2.5 pl-3.5 pr-[18px]">
              <Checkbox
                label={`全選全部社區（共 ${totalCount} 個，已選 ${selectedCount} 個）`}
                checked={allSelected ? true : someSelected ? "half" : false}
                onToggle={() => {
                  if (totalCount > 0) onToggleSelectAll();
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold leading-snug">
                  全選全部社區
                </span>
                <span className="block text-xs text-[var(--dim)]">
                  {allSelected
                    ? "已全部選取，點一下清除全部"
                    : someSelected
                      ? "目前部分選取，點一下補齊全部"
                      : "點一下選取全部社區"}
                </span>
              </span>
              <span
                className="tnum shrink-0 whitespace-nowrap text-sm font-bold"
                style={{
                  color:
                    headerSelected > 0 &&
                    (allSelected ||
                      (filtering && visibleSelectedCount === visibleCount))
                      ? "var(--accent)"
                      : "var(--dim)",
                }}
              >
                已選 {headerSelected} 個
              </span>
            </label>
            <InnerDragScrollList ariaLabel="勾選社區清單（可上下捲動）">
              {visibleCount === 0 && (
                <p className="py-4 text-center text-sm text-[var(--dim)]">
                  沒有符合目前過濾的社區。
                </p>
              )}
              {children}
            </InnerDragScrollList>
          </div>
          {filtering && (
            <p className="tnum mt-1.5 text-xs text-[var(--dim)]" role="status">
              顯示中 {visibleCount} 個社區・其中已選 {visibleSelectedCount}{" "}
              個列入下方結果
              {hiddenSelectedCount > 0 &&
                `・篩選外已選 ${hiddenSelectedCount} 個暫不列入（勾選保留）`}
            </p>
          )}
    </>
  );
  return (
    <div className="mt-3 rounded-2xl border border-[var(--border)] px-3 py-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`社區選擇，已選 ${headerSelected} 個社區${
          showVisibleCount ? `，目前篩選顯示中 ${visibleCount} 個` : ""
        }，點按${open ? "收合" : "展開"}勾選清單`}
        onClick={onToggleOpen}
        className="pressable flex w-full items-center gap-2 py-1.5 text-left"
      >
        <h3 className="text-base font-bold">社區選擇</h3>
        <span className="tnum whitespace-nowrap text-xs font-medium text-[var(--dim)]">
          已選 {headerSelected} 個社區
        </span>
        {showVisibleCount && (
          <span className="tnum whitespace-nowrap text-xs font-medium text-[var(--dim)]">
            ・顯示中 {visibleCount} 個
          </span>
        )}
        <svg
          aria-hidden
          className="layout-chevron ml-auto h-5 w-5 shrink-0 text-[var(--dim)]"
          style={{ transform: open ? "rotate(180deg)" : undefined }}
          viewBox="0 0 24 24"
          fill="none"
        >
          <path
            d="m6 9.5 6 6 6-6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        id={id}
        aria-hidden={!open}
        className="layout-detail"
        style={{
          gridTemplateRows: open ? "1fr" : "0fr",
          opacity: open ? 1 : 0,
          visibility: open ? "visible" : "hidden",
        }}
      >
        <div>
          {boxBody}
        </div>
      </div>
    </div>
  );
}

/** 排名長條列 template（獲利率中位長條與單價排名共用）：名次欄固定寬
 *  右對齊、色點、社區名＋生活圈／筆數不足、長條軌道、右側主數字；
 *  參數 rightWidth 欄寬、bar 長條內容、right 右側數字，版面只改這裡。 */
function RankingBarRow({
  rankLabel,
  rankTotal,
  colorIndex,
  name,
  sub,
  rightWidth,
  bar,
  right,
  toast,
}: {
  rankLabel: string;
  rankTotal: number;
  colorIndex: number;
  name: string;
  sub: ReactNode;
  rightWidth: string;
  bar: ReactNode;
  right: ReactNode;
  toast: ToastFn;
}) {
  return (
    <div
      className="grid items-center gap-x-2.5"
      // 名稱欄 8.4rem（v1.12.2 加複製 icon 後加寬 1rem，六字名＋icon
      // 一行放得下；兩頁軸標籤列同寬，長條起點跨列對齊不變）
      style={{ gridTemplateColumns: `8.4rem minmax(0,1fr) ${rightWidth}` }}
    >
      <span className="flex min-w-0 items-start gap-1.5">
        <span
          className="tnum shrink-0 text-right text-xs font-bold leading-[16px] text-[var(--dim)]"
          style={{ width: `${String(rankTotal).length}ch` }}
        >
          {rankLabel}
        </span>
        {communityDot(colorIndex, "mt-[3px]")}
        <span className="min-w-0">
          <span className="flex min-w-0 items-start gap-0.5">
            <span className="min-w-0 break-words text-[13px] font-semibold leading-tight">
              {name}
            </span>
            <CopyProjectNameButton name={name} toast={toast} compact />
          </span>
          {sub}
        </span>
      </span>
      <span aria-hidden className="relative block h-6 rounded-md bg-[var(--surface2)]">
        {bar}
      </span>
      {right}
    </div>
  );
}

const ProfitCompare = memo(function ProfitCompare({
  ordered,
  cityOptions,
  lifeCircleColorIndex,
  savedSelection,
  savedSelectionOpen,
  savedCity,
  savedDistrict,
  savedLifeCircle,
  savedBuilder,
  savedType,
  savedLayout,
  savedQuery,
  savedResale,
  savedTableSort,
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  kingBasis,
  onKingBasisChange,
  favorites,
  onToggleFavorite,
  filterBar,
  toast,
  onOpen,
}: {
  ordered: HomeProject[];
  cityOptions: FilterOption[];
  /** 生活圈顏色（與主頁卡片標籤、主頁篩選面板同一色）。 */
  lifeCircleColorIndex: Map<string, number>;
  savedSelection: string[] | null;
  /** 社區選擇盒子展開狀態還原值；null＝未存過或資料未載入。 */
  savedSelectionOpen: boolean | null;
  /** 伺服器偏好還原值；null＝偏好不存在或首頁資料尚未載入。 */
  savedCity: string[] | null;
  savedDistrict: string[] | null;
  savedLifeCircle: string[] | null;
  savedBuilder: string[] | null;
  savedType: string[] | null;
  savedLayout: string[] | null;
  savedQuery: string | null;
  savedResale: "all" | "has" | "none" | null;
  /** 比較表排序還原值；null＝未存過或資料未載入（預設中位獲利率由大到小）。 */
  savedTableSort: CompareTableSort[] | null;
  /** 外層時間條件（App 層狀態，存伺服器偏好；進社區頁帶入為起始值，
   *  社區內改選不回寫這裡）。 */
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  /** 獲利王／賠售王排名基準（App 層共用狀態，與社區頁同一份偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 我的最愛 slug 陣列（Home 持有，與社區列表同一份）。 */
  favorites: string[];
  onToggleFavorite: (slug: string) => void;
  /** 置頂搜尋卡縮起控制（Home 持有、四 tab 共用，轉交 HomeFilterCard）。 */
  filterBar: HomeFilterBarControl;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
}) {
  const queryClient = useQueryClient();
  const compare = useQuery({
    queryKey: ["profit-compare"],
    queryFn: () => api.getProfitCompare({}),
    staleTime: 60_000,
    // v1.12.41：拿掉 60 秒閒置輪詢（整頁重繪像重整）；背景匯入
    // 完成時首頁社區簽名變動會連動失效本查詢，回前景／切 tab
    // 同步與手動重新整理也涵蓋。focus／重連不自動重抓。
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // 偏好寫入共用：同步更新首頁查詢快取（切 tab 回來不讀到舊值）＋
  // 寫伺服器偏好；保存失敗才跳 toast，瀏覽選擇操作成功不跳。
  const saveComparePref = (key: string, value: unknown, errorText: string) => {
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
    );
    void api.setPreference({ key, value }).catch(() => {
      toast("error", errorText);
    });
  };
  // 勾選：session 優先、次伺服器偏好；都沒有（第一次）預設全選。
  // 首頁資料晚到時（重開 App 直接還原比較 tab）伺服器偏好才進來，
  // 使用者尚未動過勾選就套用還原值，不卡在預設全選。
  const selectionTouchedRef = useRef(readViewState().compareSelection != null);
  const [storedSelection, setStoredSelection] = useState<string[] | null>(
    () => readViewState().compareSelection ?? savedSelection,
  );
  useEffect(() => {
    if (!selectionTouchedRef.current && savedSelection != null)
      setStoredSelection(savedSelection);
  }, [savedSelection]);
  const selected = useMemo(() => {
    const existing = new Set(ordered.map((p) => p.slug));
    return storedSelection == null
      ? ordered.map((p) => p.slug)
      : storedSelection.filter((s) => existing.has(s));
  }, [ordered, storedSelection]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const removedSelectionRef = useRef<Set<string>>(new Set());
  const saveSelection = (next: string[]) => {
    selectionTouchedRef.current = true;
    for (const slug of selected)
      if (!next.includes(slug)) removedSelectionRef.current.add(slug);
    for (const slug of next) removedSelectionRef.current.delete(slug);
    setStoredSelection(next);
    updateViewState({ compareSelection: next });
    saveComparePref(HOME_COMPARE_KEY, next, "勾選保存失敗，下次開啟可能未還原");
  };
  const toggle = (slug: string) =>
    saveSelection(
      selectedSet.has(slug)
        ? selected.filter((s) => s !== slug)
        : [...selected, slug],
    );

  /* 選項即時對帳（小工具設計 Skill v1.63.0 通則）：資料更新時
     既有選項跟著更新，不拿舊偏好快照擋新選項。新社區在同一
     session 首次出現（匯入完成、首頁資料局部更新）自動加入
     勾選；伺服器偏好被首次匯入自動加入的新 slug 也合併進來。
     使用者手動取消過的 slug 記在 removedSelectionRef，更新或
     偏好重抓都不重新加回；消失的 slug 由 selected 過濾清理。 */
  const knownSlugsRef = useRef<Set<string> | null>(null);
  const saveSelectionRef = useRef(saveSelection);
  saveSelectionRef.current = saveSelection;
  useEffect(() => {
    const slugs = ordered.map((p) => p.slug);
    if (knownSlugsRef.current == null) {
      if (slugs.length > 0) knownSlugsRef.current = new Set(slugs);
      return;
    }
    const fresh = slugs.filter((slug) => !knownSlugsRef.current?.has(slug));
    for (const slug of fresh) knownSlugsRef.current.add(slug);
    if (fresh.length === 0 || storedSelection == null) return;
    const additions = fresh.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([
        ...storedSelection.filter((slug) => slugs.includes(slug)),
        ...additions,
      ]);
  }, [ordered, storedSelection]);
  useEffect(() => {
    if (savedSelection == null || storedSelection == null) return;
    const additions = savedSelection.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug) &&
        ordered.some((p) => p.slug === slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([...storedSelection, ...additions]);
  }, [savedSelection, storedSelection, ordered]);
  /* 社區選擇收合盒子（v1.9.87）：勾選清單（含全選顯示中／清除、
     全選全部列與內部捲軸）收進可收合區塊，篩選列與時間區間留在
     盒外（影響結果，收合時仍看得到、已選數量即時更新）。
     展開狀態存伺服器偏好；未存過時已有勾選偏好預設收合、
     首次無偏好預設展開。首頁資料晚到時使用者尚未切換就套用還原值。 */
  const selectionOpenTouchedRef = useRef(false);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(
    () =>
      savedSelectionOpen ??
      (savedSelection == null && readViewState().compareSelection == null),
  );
  useEffect(() => {
    if (selectionOpenTouchedRef.current) return;
    if (savedSelectionOpen != null) setSelectionOpen(savedSelectionOpen);
    else if (savedSelection != null) setSelectionOpen(false);
  }, [savedSelectionOpen, savedSelection]);
  const toggleSelectionOpen = () => {
    selectionOpenTouchedRef.current = true;
    const next = !selectionOpen;
    setSelectionOpen(next);
    saveComparePref(
      HOME_COMPARE_SELECTION_OPEN_KEY,
      next,
      "社區選擇展開狀態保存失敗，下次開啟可能未還原",
    );
  };

  /* 時間區間（轉手＋買入，AND）：App 層狀態（存伺服器偏好），
     進社區頁帶入為起始值，社區內改選不回寫這裡。 */
  const setSellWindow = onSellWindowChange;
  const setBuyWindow = onBuyWindowChange;
  const timeWindowActive = sellWindow !== "all" || buyWindow !== "all";

  // 各社區轉手統計（與社區頁同一支 resaleProfitStats）：先算未套
  // 時間區間的 baseStats（買入時間下拉選項組數由此產生），
  // 再套轉手＋買入兩條件（AND）得到 rowsBySlug，長條圖、比較表、
  // 房型價差、獲利王／賠售王與勾選列共用同一口徑。
  const baseRowsBySlug = useMemo(() => {
    const txsBySlug = new Map(
      (compare.data?.projects ?? []).map((p) => [p.slug, p.transactions]),
    );
    const map = new Map<
      string,
      {
        project: HomeProject;
        baseStats: ResaleProfitStats;
        structure: BuildingStructure;
        colorIndex: number;
      }
    >();
    ordered.forEach((project, index) => {
      const txs: Tx[] = (txsBySlug.get(project.slug) ?? []).map((t) => ({
        ...t,
        totalFloors: null,
        halls: null,
        baths: null,
        landPing: null,
      }));
      map.set(project.slug, {
        project,
        baseStats: resaleProfitStats(buildHistory(txs), project.slug),
        structure: resolveStructure(project.data as unknown as ProjInfo, [], txs),
        colorIndex: index % 9,
      });
    });
    return map;
  }, [compare.data, ordered]);

  /* 房型多選（v1.39.0 使用者要求，比照房價比較同款面板）：
     1房／2房／3房／4房以上（現有房型分類 LAYOUT_CATEGORIES，
     4房以上合併；格局未顯示有轉手組時另列一項，全選才等於
     全部）。未選＝全部房型，與縣市等其他多選同語意；轉手組層
     過濾（不移除社區），與轉手／買入時間 AND，排名、比較表、
     房型矩陣、獲利王／賠售王、賺賠平占比與勾選列組數共用同一
     份統計。獲利率頁獨立偏好、session＋伺服器保存，清除回全部。 */
  const [layoutFilter, setLayoutState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().compareLayout) ?? savedLayout ?? [],
    savedLayout,
    readViewState().compareLayout != null,
  );
  const setLayoutFilter = (v: string[]) => {
    setLayoutState(v);
    updateViewState({ compareLayout: v });
    saveComparePref(
      HOME_COMPARE_LAYOUT_KEY,
      v,
      "房型過濾保存失敗，下次開啟可能未還原",
    );
  };
  const hasUnknownLayout = useMemo(
    () =>
      [...baseRowsBySlug.values()].some((base) =>
        base.baseStats.pairs.some((pair) => pair.layout === "格局未顯示"),
      ),
    [baseRowsBySlug],
  );
  const layoutValues: string[] = [
    ...LAYOUT_CATEGORIES,
    ...(hasUnknownLayout ? ["格局未顯示"] : []),
  ];
  const activeLayouts = layoutValues.filter((v) => layoutFilter.includes(v));
  const activeLayoutKey = activeLayouts.join("\u0000");
  const layoutActive = activeLayouts.length > 0;
  const conditionActive = timeWindowActive || layoutActive;

  const rowsBySlug = useMemo(() => {
    /* 時間條件過濾與社區頁共用同一支 filterResaleStatsByTime，
       再套房型多選（filterResaleStatsByLayout）；兩者皆未套時
       直接用 baseStats，數字與改版前一致。basePairCount 保留
       全部房型組數，區分尚無轉手／無符合轉手。 */
    const layouts =
      activeLayoutKey === "" ? [] : activeLayoutKey.split("\u0000");
    const map = new Map<string, CompareRow>();
    for (const [slug, base] of baseRowsBySlug) {
      map.set(slug, {
        project: base.project,
        stats: filterResaleStatsByLayout(
          filterResaleStatsByTime(base.baseStats, sellWindow, buyWindow),
          layouts,
          slug,
        ),
        basePairCount: base.baseStats.pairs.length,
        structure: base.structure,
        colorIndex: base.colorIndex,
      });
    }
    return map;
  }, [baseRowsBySlug, sellWindow, buyWindow, activeLayoutKey]);

  // 搜尋/縣市/行政區/生活圈/建商/轉手過濾同時套勾選清單與底下比較結果
  //（長條圖、比較表、各房型價差、獲利王/賠售王）：結果只列同時
  // 符合目前篩選且已勾選的社區，篩選外的已選暫不列入、勾選保留，
  // 清除篩選即回來。搜尋／縣市／行政區／生活圈／建商／轉手過濾都存伺服器
  // 偏好＋session：離開再回來、重整、
  // 關掉重開都記住（先前只存 session，新工作階段就遺失）。
  // 還原優先序：session（本次操作最新）→ 伺服器偏好 → 預設；
  // 首頁資料晚到時，使用者尚未動過該項就套用伺服器還原值。
  const queryTouchedRef = useRef(readViewState().compareQuery != null);
  const [query, setQueryState] = useState(
    () => (readViewState().compareQuery ?? savedQuery ?? "").trim(),
  );
  useEffect(() => {
    if (!queryTouchedRef.current && savedQuery != null)
      setQueryState(savedQuery.trim());
  }, [savedQuery]);
  // 搜尋打字 debounce 寫伺服器，避免每打一字就送一次；離開頁面時
  // 把尚未寫入的最新字串補寫，不遺失。
  const querySaveTimerRef = useRef<number | null>(null);
  const pendingQueryRef = useRef<string | null>(null);
  const flushQuerySave = useCallback(() => {
    if (querySaveTimerRef.current != null) {
      window.clearTimeout(querySaveTimerRef.current);
      querySaveTimerRef.current = null;
    }
    const pending = pendingQueryRef.current;
    if (pending == null) return;
    pendingQueryRef.current = null;
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_COMPARE_QUERY_KEY]: pending } } : old,
    );
    void api
      .setPreference({ key: HOME_COMPARE_QUERY_KEY, value: pending })
      .catch(() => {
        toast("error", "搜尋保存失敗，下次開啟可能未還原");
      });
  }, [queryClient, toast]);
  useEffect(() => flushQuerySave, [flushQuerySave]);
  const setQuery = (v: string) => {
    queryTouchedRef.current = true;
    setQueryState(v);
    updateViewState({ compareQuery: v });
    pendingQueryRef.current = v;
    if (querySaveTimerRef.current != null)
      window.clearTimeout(querySaveTimerRef.current);
    querySaveTimerRef.current = window.setTimeout(flushQuerySave, 600);
  };
  const cityTouchedRef = useRef(readViewState().compareCity != null);
  const [cityFilter, setCityFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareCity) ?? savedCity ?? [],
  );
  useEffect(() => {
    if (!cityTouchedRef.current && savedCity != null) setCityFilterState(savedCity);
  }, [savedCity]);
  const setCityFilter = (v: string[]) => {
    cityTouchedRef.current = true;
    setCityFilterState(v);
    updateViewState({ compareCity: v });
    saveComparePref(HOME_COMPARE_CITY_KEY, v, "縣市過濾保存失敗，下次開啟可能未還原");
  };
  // 記住的縣市若已不存在（社區刪除/更名）不套用，偏好保留。
  const activeCities = cityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  /* 行政區過濾多選（與縣市連動）：選了縣市只列該縣市行政區，
     未選列全部並標縣市；已選但不在目前縣市範圍的保留偏好不套用。
     過濾清單與結果，不動已勾選社區。 */
  const districtTouchedRef = useRef(readViewState().compareDistrict != null);
  const [districtFilter, setDistrictFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareDistrict) ??
      savedDistrict ??
      [],
  );
  useEffect(() => {
    if (!districtTouchedRef.current && savedDistrict != null)
      setDistrictFilterState(savedDistrict);
  }, [savedDistrict]);
  const setDistrictFilter = (v: string[]) => {
    districtTouchedRef.current = true;
    setDistrictFilterState(v);
    updateViewState({ compareDistrict: v });
    saveComparePref(
      HOME_COMPARE_DISTRICT_KEY,
      v,
      "行政區過濾保存失敗，下次開啟可能未還原",
    );
  };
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
  /* 生活圈過濾多選（比照主頁）：選項依社區順序首次出現、附數量與色點，
     依已選縣市／行政區範圍縮小；已選但不在範圍內的保留偏好不套用、
     換回範圍再套用。過濾清單與結果，不動已選社區。 */
  const lifeCircleOf = lifeCircleValueOf;
  const lifeCircleTouchedRef = useRef(readViewState().compareLifeCircle != null);
  const [lifeCircleFilter, setLifeCircleFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareLifeCircle) ??
      savedLifeCircle ??
      [],
  );
  useEffect(() => {
    if (!lifeCircleTouchedRef.current && savedLifeCircle != null)
      setLifeCircleFilterState(savedLifeCircle);
  }, [savedLifeCircle]);
  const setLifeCircleFilter = (v: string[]) => {
    lifeCircleTouchedRef.current = true;
    setLifeCircleFilterState(v);
    updateViewState({ compareLifeCircle: v });
    saveComparePref(
      HOME_COMPARE_LIFE_CIRCLE_KEY,
      v,
      "生活圈過濾保存失敗，下次開啟可能未還原",
    );
  };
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
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  /* 建商過濾多選：面板選項依目前縣市／行政區／生活圈範圍縮小（數量同口徑），
     已選但不在範圍內的建商保留偏好不套用；過濾清單與結果，不動已選。 */
  const builderTouchedRef = useRef(readViewState().compareBuilder != null);
  const [builderFilter, setBuilderFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareBuilder) ??
      savedBuilder ??
      [],
  );
  useEffect(() => {
    if (!builderTouchedRef.current && savedBuilder != null)
      setBuilderFilterState(savedBuilder);
  }, [savedBuilder]);
  const setBuilderFilter = (v: string[]) => {
    builderTouchedRef.current = true;
    setBuilderFilterState(v);
    updateViewState({ compareBuilder: v });
    saveComparePref(
      HOME_COMPARE_BUILDER_KEY,
      v,
      "建商過濾保存失敗，下次開啟可能未還原",
    );
  };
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
  /* 類型過濾多選（預售屋／成屋等實際類型）：選項依縣市／行政區／
     生活圈／建商範圍縮小，已選不在範圍內保留偏好不套用。 */
  const typeTouchedRef = useRef(readViewState().compareType != null);
  const [typeFilter, setTypeFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareType) ?? savedType ?? [],
  );
  useEffect(() => {
    if (!typeTouchedRef.current && savedType != null)
      setTypeFilterState(savedType);
  }, [savedType]);
  const setTypeFilter = (v: string[]) => {
    typeTouchedRef.current = true;
    setTypeFilterState(v);
    updateViewState({ compareType: v });
    saveComparePref(
      HOME_COMPARE_TYPE_KEY,
      v,
      "類型過濾保存失敗，下次開啟可能未還原",
    );
  };
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  const resaleTouchedRef = useRef(readViewState().compareResale != null);
  const [resaleFilter, setResaleFilterState] = useState<"all" | "has" | "none">(
    () => readViewState().compareResale ?? savedResale ?? "all",
  );
  useEffect(() => {
    if (!resaleTouchedRef.current && savedResale != null)
      setResaleFilterState(savedResale);
  }, [savedResale]);
  const setResaleFilter = (v: "all" | "has" | "none") => {
    resaleTouchedRef.current = true;
    setResaleFilterState(v);
    updateViewState({ compareResale: v });
    saveComparePref(
      HOME_COMPARE_RESALE_KEY,
      v,
      "轉手過濾保存失敗，下次開啟可能未還原",
    );
  };
  /* 比較表排序（v1.12.16）：點表頭排序、再點切換升降，狀態存
     session＋伺服器偏好記住；只改比較表列順序，長條圖／房型
     價差／王榜維持中位獲利率排名不跟著變。 */
  const [tableSort, setTableSortState] = useRestoredState<CompareTableSort[]>(
    normalizeCompareTableSort(readViewState().compareTableSort, [
      "name",
      "medianPct",
      "medianAnnualPct",
      "medianProfitWan",
      "pairs",
    ]) ??
      savedTableSort ?? [{ key: "medianPct", dir: "desc" }],
    savedTableSort,
    readViewState().compareTableSort != null,
  );
  const setTableSort = (next: CompareTableSort[]) => {
    setTableSortState(next);
    updateViewState({ compareTableSort: next });
    saveComparePref(
      HOME_COMPARE_TABLE_SORT_KEY,
      next,
      "比較表排序保存失敗，下次開啟可能未還原",
    );
  };
  const onTableSort = (key: string) =>
    setTableSort(nextCompareTableSort(tableSort, key));
  // 轉手狀態要等明細載入才準；載入中/失敗時不套過濾、計數顯示省略。
  const resaleReady = !compare.isPending && !compare.isError;
  /* 勾選社區完全無轉手（未套時間條件前 basePairCount 全 0）：
     時間／買入篩選選項不顯示，只顯示說明（與社區頁轉手卡同口徑）；
     有轉手但時間條件篩到 0 組時選項保留，改得回來。 */
  const selectedHasNoResale =
    resaleReady &&
    selected.length > 0 &&
    selected.every(
      (slug) => (rowsBySlug.get(slug)?.basePairCount ?? 0) === 0,
    );
  const hasResale = (slug: string) =>
    (rowsBySlug.get(slug)?.stats.pairs.length ?? 0) > 0;
  const matchesResale = (slug: string) =>
    !resaleReady ||
    resaleFilter === "all" ||
    (resaleFilter === "has") === hasResale(slug);
  const filtering =
    query.trim().length > 0 ||
    activeCities.length > 0 ||
    activeDistricts.length > 0 ||
    activeLifeCircles.length > 0 ||
    activeBuilders.length > 0 ||
    activeTypes.length > 0 ||
    resaleFilter !== "all" ||
    conditionActive;
  /* 非轉手篩選（搜尋/縣市/行政區/生活圈/建商）先算範圍：轉手膠囊計數與
     勾選清單、比較結果共用同一口徑，選了縣市計數跟著縮小。 */
  const matchesScope = (p: HomeProject) => {
    if (!matchesCity(p, activeCities)) return false;
    if (!matchesDistrict(p, activeDistricts)) return false;
    if (!matchesLifeCircle(p, activeLifeCircles)) return false;
    if (!matchesBuilder(p, activeBuilders)) return false;
    if (!matchesType(p, activeTypes)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
      .toLowerCase()
      .includes(q);
  };
  const scoped = ordered.filter(matchesScope);
  /* 房型選項組數（v1.39.0）：目前範圍（符合搜尋／縣市等篩選且
     已勾選社區）轉手組數，未套時間／房型本身；按鈕全部房型帶
     總組數。與房價比較房型選項筆數同一範圍口徑、單位改組。 */
  const layoutOptions: FilterOption[] = layoutValues.map((value) => ({
    value,
    label: displayLayoutLabel(value),
    searchText:
      value === "4房(含以上)" ? "4房(含以上) 4房以上" : value,
    count: scoped
      .filter((proj) => selectedSet.has(proj.slug))
      .reduce(
        (sum, proj) =>
          sum +
          (baseRowsBySlug
            .get(proj.slug)
            ?.baseStats.pairs.filter((pair) => pair.layout === value)
            .length ?? 0),
        0,
      ),
  }));
  const allLayoutCount = layoutOptions.reduce(
    (sum, o) => sum + o.count,
    0,
  );
  const hasResaleCount = scoped.filter((p) => hasResale(p.slug)).length;
  const noResaleCount = scoped.length - hasResaleCount;
  const visible = scoped.filter((p) => matchesResale(p.slug));
  const visibleSelectedCount = visible.filter((p) =>
    selectedSet.has(p.slug),
  ).length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;
  const clearFilters = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setResaleFilter("all");
    setSellWindow("all");
    setBuyWindow("all");
  };
  /* 上方清除鈕（v1.35.0）：獲利率 tab 過濾區塊全部選項回預設
     ——搜尋清空、六列篩選清空（全部，含房型）、轉手狀態全部、轉手時間
     全部、買入時間回預設 2024 年後、社區勾選回預設全選；只動
     本 tab，其他 tab 與比較表排序／王榜基準（結果區）不動。
     偏好經各 setter 同步 session＋伺服器。 */
  const resetFiltersToDefault = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setResaleFilter("all");
    setSellWindow("all");
    setBuyWindow(DEFAULT_COMPARE_BUY_WINDOW);
    saveSelection(ordered.map((p) => p.slug));
  };
  const allVisibleSelected =
    visible.length > 0 && visible.every((p) => selectedSet.has(p.slug));
  const selectVisible = () =>
    saveSelection([...new Set([...selected, ...visible.map((p) => p.slug)])]);
  // 清單頂部全選列：勾全部社區（不受搜尋/縣市篩選影響）；部分選取時
  // 共用 Checkbox 呈半選（藍底白橫線），點下先補齊全部、已全選再點才清除。
  const allSelected = ordered.length > 0 && selected.length >= ordered.length;
  const someSelected = selected.length > 0 && !allSelected;
  const toggleSelectAll = () =>
    saveSelection(allSelected ? [] : ordered.map((p) => p.slug));

  /* 比較結果＝符合目前全部篩選（visible）且已勾選：長條圖、比較表、
     各房型價差、獲利王/賠售王與註記都從 resultRows 衍生，自動同口徑。
     篩選外的已選不列入但勾選保留，清除篩選即回來。 */
  const resultRows = visible
    .filter((p) => selectedSet.has(p.slug))
    .map((p) => rowsBySlug.get(p.slug))
    .filter((r): r is CompareRow => r != null);
  /* 買入時間下拉選項（動態年份）：依目前勾選／篩選到的社區
     （visible∩已勾選，與比較結果同範圍）轉手組實際買入年份
     決定年份範圍與組數，勾選或篩選改變即時重算、局部更新不
     閃動；目前已選年份即使被修剪也保留顯示。組數看未套時間
     條件的 baseStats pairs，與社區頁同口徑。 */
  const buyWindowOptions = useMemo(
    () =>
      buyWindowOptionsOf(
        visible
          .filter((p) => selectedSet.has(p.slug))
          .flatMap((p) =>
            (baseRowsBySlug.get(p.slug)?.baseStats.pairs ?? []).filter(
              (pair) =>
                activeLayoutKey === "" ||
                activeLayoutKey.split("\u0000").includes(pair.layout),
            ),
          ),
        buyWindow,
      ),
    [visible, selectedSet, baseRowsBySlug, buyWindow, activeLayoutKey],
  );
  /* 中位數為主數字：長條圖與比較表依中位獲利率排序，平均收進
     比較表每列展開（平均易被極端值拉動，中位較能代表典型一組）。 */
  const ranked = resultRows
    .filter(
      (r): r is CompareRow & { stats: ResaleProfitStats & { medianPct: number } } =>
        r.stats.medianPct != null,
    )
    .sort((a, b) => b.stats.medianPct - a.stats.medianPct);
  const noDataRows = resultRows.filter((r) => r.stats.medianPct == null);
  /* 比較表列順序依目前表頭排序（預設中位獲利率由大到小，與
     改版前一致）；缺值欄（無轉手／年化不足）排最後。 */
  const tableRows = sortCompareTableRows(
    [...ranked, ...noDataRows],
    tableSort,
    (r, key) =>
      key === "name"
        ? r.project.name
        : key === "medianAnnualPct"
          ? r.stats.medianAnnualPct
          : key === "medianProfitWan"
            ? r.stats.medianProfitWan
            : key === "pairs"
              ? r.stats.pairs.length
              : r.stats.medianPct,
  );

  /* 比較表欄寬與間距（v1.9.76 使用者截圖：中位價差「+128 萬」與
     賺賠平只隔 4px 貼在一起、表頭擠成一團）：四欄固定欄寬＋欄間
     gap 11px，「萬」與「賺」至少隔一個字寬以上；
     獲利率欄與價差欄依目前列實際最長字串估寬（+372 萬、−480 萬、
     −20.9% 都放得下、不截斷不溢出；年化不足0.5年拆兩行，
     不為一條長字串把獲利率欄撐寬、擠壓社區欄），社區欄吃
     剩餘寬、名稱完整換行不被數字擠壓。賺／賠／平三段各拆
     「標籤欄＋數字欄」固定子欄寬，每段數字欄寬依該段目前列中
     最大位數算、跨列共用同一組欄寬，數字 tabular 右對齊，位數
     不同（賺43／賺1）標籤與數字右緣都不跑位；標籤與數字間留
     1px、段與段之間留 5px 空欄，不再貼成一串。轉手組數總數
     右緣與最後一段（平）數字右緣切齊。欄寬換算：11px 字級下
     標籤 1em＝11px、數字每位約 6.2px。 */
  const segDigits = (pick: (r: (typeof tableRows)[number]) => number) =>
    Math.max(1, ...tableRows.map((r) => String(pick(r)).length));
  const winDigits = segDigits((r) => r.stats.winPairs);
  const loseDigits = segDigits((r) => r.stats.losePairs);
  const flatDigits = segDigits((r) => r.stats.flatPairs);
  /* 賺／賠／平表身只留箭頭數字（↑賺數亮紅字、↓賠數螢光綠底
     標籤、平數灰字），賺／賠／平標籤放凍結表頭對齊各子欄，
     省下標籤欄寬還給社區欄與表頭（v1.12.34 截圖驗證：標籤
     數字並列會把社區名擠成直排）。子欄寬＝箭頭 9px＋數字位寬，
     賠另加標籤內距 4px。 */
  const pairsColRem =
    ((winDigits + loseDigits + flatDigits) * 6.2 + 9 + 13 + 5 + 5 + 6) / 16;
  const pairsSubCols = `calc(${winDigits}ch + 9px) 5px calc(${loseDigits}ch + 13px) 5px ${flatDigits}ch`;
  const rateColRem = Math.min(
    5.1,
    Math.max(
      4.2,
      (Math.max(
        0,
        ...tableRows.flatMap((r) =>
          r.stats.medianPct == null
            ? []
            : [
                estTextPx(`↑ ${signedPct(r.stats.medianPct)}`, 16) + 14,
                r.stats.medianAnnualPct != null
                  ? estTextPx(
                      `年化 ↑ ${signedPct(r.stats.medianAnnualPct)}`,
                      11,
                    )
                  : estTextPx("不足0.5年", 11),
              ],
        ),
      ) +
        12) /
        16,
    ),
  );
  const diffColRem = Math.min(
    4.3,
    Math.max(
      3.4,
      (Math.max(
        0,
        ...tableRows.flatMap((r) =>
          r.stats.medianProfitWan == null
            ? []
            : [estTextPx(`↑ ${signedWan(r.stats.medianProfitWan)}`, 14) + 14],
        ),
      ) +
        12) /
        16,
    ),
  );
  const compareGridCols = `minmax(0,1fr) ${rateColRem.toFixed(3)}rem ${diffColRem.toFixed(3)}rem ${pairsColRem.toFixed(3)}rem`;

  // 長條圖刻度：依實際 min/max。全正值軸從 0 起、長條貼左，不預留
  // 負值區（左邊那塊白的）；全負值軸到 0 止、長條貼右；有正有負才
  // 留負區、0 線在中間，賠的往左、賺的往右。外側端留 7% 邊距，
  // 最大值不貼邊。
  const pcts = ranked.map((r) => r.stats.medianPct);
  const lo = Math.min(0, ...pcts);
  const hi = Math.max(0, ...pcts);
  const span = hi - lo || 1;
  const pad = span * 0.07;
  const axisLo = lo < 0 ? lo - pad : 0;
  const axisHi = hi > 0 ? hi + pad : 0;
  const axisSpan = axisHi - axisLo || 1;
  const zeroFrac = (0 - axisLo) / axisSpan;

  const layoutLabels = [...LAYOUT_ORDER_ALL, "格局未顯示"].filter((label) =>
    ranked.some((r) => r.stats.byLayout.some((l) => l.label === label)),
  );
  /* 各房型價差房型欄寬（社區列×房型欄）：依實際最長一行數字估寬（剛好放下不截斷、
     不預留大片空白；字寬估算見上方 estTextPx）。格內各行字級：
     中位價差 14px、中位獲利率／組數／平均獲利率 11px、
     平均價差 12px，估寬照實際呈現字串算。欄寬＝最長行＋左右
     內距 14px（左 4＋右 10，相鄰欄數字至少隔 14px 不貼住）＋
     緩衝 5px，夾在 4.6–6.4rem（格內三行資訊多，手機保留短距離橫滑、
     社區欄凍結左側；不硬縮字級塞滿一屏）；資料出現更長數字時自動變寬、
     不截斷。 */
  const layoutColRem = Math.min(
    6.4,
    /* 一屏上限：3 房型欄收至手機一屏看完，4 欄以上保 4.35rem
       可讀寬、短距離橫滑（社區欄凍結），不硬縮到看不清。 */
    Math.max(
      4.35,
      (22.4 - 0.5 - LAYOUT_MATRIX_NAME_COL_REM) /
        Math.max(1, layoutLabels.length),
    ),
    Math.max(
      4.6,
      (Math.max(
        0,
        ...ranked.flatMap((r) =>
          r.stats.byLayout.flatMap((c) => [
            estTextPx(`↑ ${signedWan(c.medianProfitWan)}`, 14) + 14,
            estTextPx(`中位 ↑ ${signedPct(c.medianPct)}`, 11),
            estTextPx(`${c.count} 組`, 11),
            estTextPx(`平均 ↑ ${signedWan(c.avgProfitWan)}`, 12),
            estTextPx(`平均 ↑ ${signedPct(c.avgPct)}`, 11),
          ]),
        ),
      ) +
        19) /
        16,
    ),
  );
  /* 比較表平均數展開（中位為主、平均收起）：點該列「平均」才顯示
     平均獲利率／平均年化／平均價差，局部展開不整表閃動、保留捲動。 */
  const [expandedAvgSlugs, setExpandedAvgSlugs] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleExpandedAvg = (slug: string) =>
    setExpandedAvgSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  /* 房型價差平均數顯示開關：預設收起、只看中位，點開才並列平均。 */
  const [showLayoutAvg, setShowLayoutAvg] = useState(false);
  /* 四區塊區域截圖（主版 v1.41.0 同步）：中位數獲利率、比較表、
     各房型價差、獲利王／賠售王各一顆截圖膠囊，只截該區塊、
     預覽加系統分享、執行中可停止，圖內標題帶目前條件。 */
  const medianSectionRef = useRef<HTMLElement | null>(null);
  const profitTableSectionRef = useRef<HTMLElement | null>(null);
  const profitLayoutSectionRef = useRef<HTMLElement | null>(null);
  const kingsSectionRef = useRef<HTMLElement | null>(null);
  const profitScreenshotConditionText = `${timeWindowConditionText(buyWindow, sellWindow)}${layoutActive ? `・房型：${activeLayouts.join("、")}` : ""}`;
  /* 獲利王／賠售王：候選組＝時間區間篩選後的 pairs（與長條圖／比較表
     同口徑），選王走共用 pickResaleKing（與社區頁同一邏輯）：排名
     基準金額（預設）／獲利率／年化，年化排除持有不足 1 年、
     全不足照列標示。 */
  interface KingEntry {
    row: CompareRow;
    pair: ResalePair;
    annualFallback: boolean;
  }
  const pickKing = (
    row: CompareRow,
    kind: "profit" | "loss",
  ): KingEntry | null => {
    const picked = pickResaleKing(row.stats.pairs, kind, kingBasis);
    return picked ? { row, ...picked } : null;
  };
  const kings = ranked
    .map((row) => pickKing(row, "profit"))
    .filter((e): e is KingEntry => e != null)
    .sort(
      (a, b) =>
        kingBasisValue(b.pair, kingBasis) - kingBasisValue(a.pair, kingBasis),
    );
  const lossKings = ranked
    .map((row) => pickKing(row, "loss"))
    .filter((e): e is KingEntry => e != null)
    .sort(
      (a, b) =>
        kingBasisValue(a.pair, kingBasis) - kingBasisValue(b.pair, kingBasis),
    );
  /* 特殊交易夾在中間註記（與社區頁轉手獲利卡同一口徑）：比較結果
     社區中有哪些有這種戶、共幾戶，相鄰前後段未計入轉手。 */
  const middleSpecialRows = resultRows.filter(
    (r) => r.stats.middleSpecialUnits.length > 0,
  );
  const middleSpecialHouseholds = middleSpecialRows.reduce(
    (s, r) => s + r.stats.middleSpecialUnits.length,
    0,
  );

  const dot = communityDot;
  const lifeCircleTag = (p: HomeProject) =>
    lifeCircleTagFor(p, lifeCircleColorIndex);
  const lifeCircleLine = (p: HomeProject) =>
    lifeCircleLineFor(p, lifeCircleColorIndex);
  const lowCountBadge = (count: number) => lowCountBadgeFor(count, "組轉手");
  const kingRow = (entry: KingEntry, kind: "profit" | "loss") => {
    const { row, pair, annualFallback } = entry;
    const accent = kind === "profit" ? "var(--badge-bg)" : "var(--down)";
    return (
      // 整列點按進銷售表（外層 div 點擊，名稱按鈕的 click 冒泡到這裡；
      // 複製 icon stopPropagation 只複製不進頁，v1.12.2）
      <div
        key={`${kind}-${row.project.slug}`}
        onClick={() =>
          onOpen(row.project.slug, {
            building: pair.sell.building,
            unit: pair.sell.unit,
            floor: pair.sell.floor,
            txId: pair.sell.id,
          })
        }
        className="tnum flex w-full cursor-pointer items-center gap-3 border-t border-[var(--border)] py-2.5 text-left first:border-t-0"
        style={{ containerType: "inline-size" }}
      >
        <span
          aria-hidden
          className="export-badge relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
          style={{
            background: accent,
            color: kind === "profit" ? "#ffffff" : "var(--down-on)",
          }}
        >
          <span className={kind === "loss" ? "block rotate-[20deg]" : "block"}>
            <CrownIcon size={17} />
          </span>
          {kind === "loss" && (
            <span
              className="export-badge export-badge-ring absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-extrabold leading-none ring-2 ring-[var(--surface)]"
              style={{ background: "var(--down)", color: "var(--down-on)" }}
            >
              ↓
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1 overflow-hidden">
          {/* 社區名標題一列不換行不拆字（v1.9.88 同社區頁王卡）：
              長名依長度流體縮字，右欄金額不擠壓標題換行。
              左欄 overflow-hidden 作最後防線：匯出轉圖字寬變大
              時左欄文字也絕不溢進右側金額欄重疊（v1.9.93）。 */}
          <span className="flex min-w-0 items-center gap-1.5 leading-snug">
            {dot(row.colorIndex)}
            <button
              type="button"
              aria-label={`查看${row.project.name}銷售表與成交明細（${kind === "profit" ? "獲利王" : "賠售王"} ${unitText(row.structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}）`}
              className="min-w-0 max-w-full text-left"
            >
              <strong
                className="block font-bold [overflow-wrap:anywhere]"
                style={{
                  // 複製 icon 佔寬，流體縮字 reserve 加 26
                  fontSize: fluidTitleFontSize(row.project.name, 216, 14, 10.5),
                }}
              >
                {row.project.name}
              </strong>
            </button>
            <CopyProjectNameButton
              name={row.project.name}
              toast={toast}
              compact
            />
          </span>
          {/* 戶別（房型）自成一行，底下買賣明細固定三行
              （v1.9.96，使用者截圖：舊 flex-wrap 片段依剩餘寬
              有時同行有時拆行、縮排不一）：買進／→ 賣出／持有
              各一行、左緣與戶別切齊、數字 tabular，字級依最長
              一行流體縮放（reserve＝王冠 32＋間距 24＋右欄固定
              104＋緩衝 4），小寬度與匯出字寬變大都不溢進右側金額欄、
              不截斷日期；右側金額欄固定寬不動。戶別同 reserve
              流體縮字，長戶別也不溢出。 */}
          <span
            className="mt-0.5 block max-w-full leading-snug text-[var(--dim)] [overflow-wrap:anywhere]"
            style={{
              fontSize: fluidTitleFontSize(
                `${unitText(row.structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}（${pair.layout}）`,
                // reserve＝王冠32＋間距12＋右欄104＋間距12＋緩衝4
                // （v1.12.10：原150少算10px，長門牌右緣被裁）
                164,
                13,
                10,
              ),
            }}
          >
            <UnitLabel
              building={pair.sell.building}
              unit={pair.sell.unit}
              floor={pair.sell.floor}
              withBuilding
              structure={row.structure}
            />
            （{pair.layout}）
          </span>
          <KingTradeLines pair={pair} reservePx={164} />
          {(annualFallback ||
            (pair.holdingYears != null && pair.holdingYears < 1)) && (
            <span
              className="mt-1 inline-flex max-w-full items-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-snug"
              style={{
                background: "var(--yellow-bg)",
                color: "var(--yellow-tag)",
              }}
            >
              ⚠ 持有不足 1 年{annualFallback ? "・年化僅供參考" : ""}
            </span>
          )}
          {lowCountBadge(row.stats.pairs.length)}
        </span>
        {/* 右側金額欄固定寬保留（v1.9.93）：94px 放得下
            「賺 1,145 萬」大金額（含匯出字寬誤差），左欄
            只用剩餘寬度換行，兩欄不互相擠壓重疊。 */}
        <span className="w-[104px] shrink-0 pr-2.5 text-right">
          <span
            className="block whitespace-nowrap font-extrabold leading-tight"
            style={{
              color: profitColor(pair.profitWan),
              fontSize: metricFontSize(
                kind === "profit"
                  ? `↑賺 ${fmtInt(pair.profitWan)} 萬`
                  : `↓賠 ${fmtInt(Math.abs(pair.profitWan))} 萬`,
                16,
                94,
                12,
              ),
            }}
          >
            {kind === "profit"
              ? `↑賺 ${fmtInt(pair.profitWan)} 萬`
              : `↓賠 ${fmtInt(Math.abs(pair.profitWan))} 萬`}
          </span>
          <span
            className="block whitespace-nowrap font-bold"
            style={{
              color: profitColor(pair.profitWan),
              fontSize: metricFontSize(`(${signedPct(pair.pct)})`, 12, 94, 10),
            }}
          >
            ({signedPct(pair.pct)})
          </span>
          <span
            className="block whitespace-nowrap font-bold"
            style={{
              color:
                pair.annualPct != null
                  ? profitColor(pair.annualPct)
                  : "var(--dim)",
              fontSize: metricFontSize(
                pair.annualPct != null
                  ? `年化 ${signedPct(pair.annualPct)}`
                  : "年化 —",
                12,
                94,
                10,
              ),
            }}
          >
            {pair.annualPct != null
              ? `年化 ${signedPct(pair.annualPct)}`
              : "年化 —"}
          </span>
        </span>
      </div>
    );
  };

  /* 社區選擇勾選列（搜尋卡一份，置頂展開同卡） */
  const profitSelectionRows = visible.map((p) => {
            const row = rowsBySlug.get(p.slug);
            const pending = p.importedCount === 0;
            return (
              <CommunitySelectionRow
                key={p.slug}
                project={p}
                checked={selectedSet.has(p.slug)}
                onToggle={() => toggle(p.slug)}
                colorIndex={row?.colorIndex ?? 0}
                compareLabel="獲利率比較"
                favorite={favorites.includes(p.slug)}
                onToggleFavorite={() => onToggleFavorite(p.slug)}
                toast={toast}
                lifeCircleTag={lifeCircleTag(p)}
                right={(
                  compare.isPending ? (
                    <span className="text-xs text-[var(--dim)]">載入中…</span>
                  ) : pending ? (
                    <span className="text-xs font-semibold" style={{ color: "var(--orange)" }}>
                      待查證匯入
                    </span>
                  ) : row && row.stats.medianPct != null ? (
                    <>
                      <span
                        className="block whitespace-nowrap text-[15px] font-extrabold leading-tight"
                        style={{ color: profitColor(row.stats.medianPct) }}
                      >
                        中位 {signedPct(row.stats.medianPct)}
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--dim)]">
                        轉手 {row.stats.pairs.length} 組
                      </span>
                      {lowCountBadge(row.stats.pairs.length)}
                    </>
                  ) : (
                    <span className="text-xs text-[var(--dim)]">
                      {conditionActive && (row?.basePairCount ?? 0) > 0
                        ? "無符合轉手"
                        : "尚無轉手"}
                    </span>
                  )
                )}
              />
            );
          });
  return (
    <div className="mt-4 space-y-3">
      {/* 勾選社區：搜尋＋六列篩選與社區列表／房價比較共用同一張
          HomeFilterCard（三頁畫面一致、狀態各自獨立保存） */}
      <HomeFilterCard
        ariaLabel="勾選要比較的社區"
        filterBar={filterBar}
        onClearAll={resetFiltersToDefault}
        clearAriaLabel="清除獲利率比較全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型、房型、轉手狀態與時間清空，買入時間回 2024 年後，社區勾選回全選；其他分頁不受影響"
        extraActiveFilterCount={
          (resaleFilter !== "all" ? 1 : 0) +
          (sellWindow !== "all" ? 1 : 0) +
          (buyWindow !== "all" ? 1 : 0)
        }
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商（清單與結果一起過濾）"
        filters={[
          {
            noun: "縣市",
            options: cityOptions,
            selected: cityFilter,
            allCount: ordered.length,
            onChange: setCityFilter,
            ariaLabel: "依縣市過濾社區與比較結果",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: setDistrictFilter,
            ariaLabel: "依行政區過濾社區與比較結果",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: setLifeCircleFilter,
            ariaLabel: "依生活圈過濾社區與比較結果",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: setBuilderFilter,
            ariaLabel: "依建商過濾社區與比較結果",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: setTypeFilter,
            ariaLabel: "依類型過濾社區與比較結果",
          },
          {
            noun: "房型",
            options: layoutOptions,
            selected: layoutFilter,
            allCount: allLayoutCount,
            onChange: setLayoutFilter,
            ariaLabel:
              "依房型過濾轉手組與獲利率比較結果（1房、2房、3房、4房以上可多選，未選為全部房型，套用中位獲利率排名、比較表、各房型價差、獲利王賠售王與賺賠平組數）",
            formatButtonText: (active) =>
              active.length === 0
                ? `全部房型（${fmtInt(allLayoutCount)} 組）`
                : active.length === 1
                  ? `${active[0]?.label ?? ""}（${fmtInt(active[0]?.count ?? 0)} 組）`
                  : `已選 ${active.length} 個房型`,
            optionCountText: (o) => `${fmtInt(o.count)} 組轉手`,
          },
        ]}
      >
        {/* 轉手過濾：全部／有轉手／尚無轉手，計數依目前其他篩選範圍 */}
        <StatusFilterSegmented
          ariaLabel="依轉手狀態過濾社區"
          options={[
            { value: "all", label: "全部", count: scoped.length, dotColor: null },
            { value: "has", label: conditionActive ? "有符合" : "有轉手", count: hasResaleCount, dotColor: "var(--badge-bg)" },
            { value: "none", label: conditionActive ? "無符合" : "尚無轉手", count: noResaleCount, dotColor: "var(--gray-tag)" },
          ]}
          value={resaleFilter}
          ready={resaleReady}
          onChange={setResaleFilter}
        />
        {/* 時間區間：轉手時間＋買入時間兩條件同時生效（AND），套用
            長條圖、比較表、房型價差、獲利王／賠售王與勾選列數字；
            選擇存伺服器偏好，預設轉手全部／買入 2024 年後。
            勾選社區皆無轉手時不顯示選項，只顯示說明。 */}
        {selectedHasNoResale ? (
          <NoDataFilterNote text="目前勾選的社區尚無轉手資料，轉手時間與買入時間篩選先不顯示；勾選有轉手的社區後會再出現。" />
        ) : (
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">時間區間</h4>
            <InfoPopover label="時間區間與年化">
              <InfoBlock
                title="時間區間"
                items={[
                  "轉手時間看該組最後一筆（賣出）成交日",
                  "買入時間看該組第一筆（買進）成交日",
                  "兩條件同時生效，只列同時符合的轉手組",
                  "近 1／2／3 年以今天往前推算，含界日",
                  "自訂區間：選轉手起訖年月，含起訖月整月",
                  "自訂選定後顯示區間摘要，點摘要可修改",
                  "買入時間為單一下拉選單，預設 2024 年後買入",
                  "年份依目前勾選社區實際買入年份顯示",
                  "「2024年後買入」指買入日在 2024 年 1 月 1 日含以後，其他年份同理",
                  "組數相同的年份合併，選項附目前勾選社區組數",
                  "日期只到年月者以該月 15 日計",
                  "套用長條圖、比較表、房型價差與王榜",
                  "房型多選（類型下方）：1房／2房／3房／4房以上，未選為全部房型，與時間條件同時生效",
                  "房型套用排名、比較表、房型矩陣（只列已選房型欄）、獲利王／賠售王與賺賠平組數，截圖條件帶已選房型",
                  "篩選外已勾選社區保留，清除篩選即回來",
                ]}
              />
              <InfoBlock
                title="年化獲利率"
                items={[
                  "年化＝(賣出總價÷買進總價)^(1/持有年數)−1",
                  "持有年數為買進到賣出的日期差",
                  "持有不足 0.5 年不計年化，比較表註明",
                  "比較表年化為平均與中位數，長條圖維持獲利率",
                ]}
              />
              <InfoBlock
                title="筆數與王榜"
                items={[
                  "篩選後僅 1–2 組標示筆數不足，僅供參考",
                  "0 組顯示無符合轉手，不顯示 0%",
                  "王榜排名可切金額／獲利率／年化獲利率",
                  "年化排名排除持有不足 1 年者",
                  "全組不足 1 年時照列並標示年化僅供參考",
                ]}
              />
            </InfoPopover>
          </div>
          <TimeWindowControls
            sellWindow={sellWindow}
            buyWindow={buyWindow}
            onSellWindowChange={setSellWindow}
            onBuyWindowChange={setBuyWindow}
            buyWindowOptions={buyWindowOptions}
            buyCountScope="目前勾選社區"
            buyOptionsLoading={compare.isPending}
          />
          <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">
              {timeWindowConditionText(buyWindow, sellWindow)}
            </strong>
            （{compareBuyWindowDetail(buyWindow)}）
            {layoutActive
              ? `・房型：${activeLayouts.map(displayLayoutLabel).join("、")}`
              : ""}
            ・買入看第一筆成交日、轉手看最後一筆，{layoutActive ? "三" : "兩"}條件同時生效，套用排名、比較表、房型價差、獲利王／賠售王與賺賠平組數
          </p>
        </div>
        )}
        <CommunitySelectionBox
          id="compare-community-selection"
          open={selectionOpen}
          onToggleOpen={toggleSelectionOpen}
          selectedCount={selected.length}
          totalCount={ordered.length}
          filtering={filtering}
          visibleCount={visible.length}
          visibleSelectedCount={visibleSelectedCount}
          hiddenSelectedCount={hiddenSelectedCount}
          allVisibleSelected={allVisibleSelected}
          onSelectVisible={selectVisible}
          onClear={() => saveSelection([])}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleSelectAll={toggleSelectAll}
        >
          {profitSelectionRows}
        </CommunitySelectionBox>
      </HomeFilterCard>

      {/* 比較結果 */}
      {compare.isPending ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
          載入各社區成交明細中…
        </p>
      ) : compare.isError ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm text-[var(--dim)]">獲利率資料載入失敗。</p>
          <button
            type="button"
            aria-label="重試載入獲利率比較資料"
            onClick={() => void compare.refetch()}
            className="pressable mt-3 h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
          >
            重試
          </button>
        </div>
      ) : selected.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
          {ordered.length === 0
            ? "目前還沒有社區。請在聊天請 Muse 新增社區，例如「請幫我新增○○社區」，匯入後這裡會比較各社區的平均與中位數獲利率。"
            : "勾選上方社區，這裡會比較各社區的平均與中位數獲利率。"}
        </p>
      ) : resultRows.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            目前篩選顯示中 {visible.length} 個社區裡，沒有已勾選的社區，
            下方結果暫無可比較項目。
            {hiddenSelectedCount > 0 &&
              `篩選外已選 ${hiddenSelectedCount} 個的勾選保留中，清除篩選即列入結果。`}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {visible.length > 0 && (
              <button
                type="button"
                aria-label={`全選目前篩選顯示中的社區（共 ${visible.length} 個）並列入比較結果`}
                onClick={selectVisible}
                className="pressable h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
              >
                全選顯示中
              </button>
            )}
            <button
              type="button"
              aria-label="清除全部篩選，顯示全部已選社區的比較結果"
              onClick={clearFilters}
              className="pressable h-10 rounded-full bg-[var(--surface2)] px-5 text-sm font-semibold"
            >
              清除篩選
            </button>
          </div>
        </div>
      ) : (
        <>
          {ranked.length > 0 ? (
            <section ref={medianSectionRef} aria-label="中位數獲利率長條圖" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・中位數獲利率（${profitScreenshotConditionText}）`}
              />
              {sectionHead(
                "中位數獲利率",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-中位數獲利率"
                    toast={toast}
                    sectionRef={medianSectionRef}
                    label="截圖獲利率比較中位數獲利率區塊"
                  />
                <InfoPopover label="獲利率比較">
                  <InfoBlock
                    title="計算方式"
                    items={[
                      "獲利率＝（賣出總價－買進總價）÷買進總價",
                      "長條、大字與排序都以中位獲利率為主",
                      "長條上的深色直線為平均獲利率的位置",
                      "平均易被極端值拉動，中位較能代表典型一組",
                      "平均數收在比較表每列「平均」展開裡",
                      "平均與中位數同口徑：符合時間區間與已選房型的轉手組逐組計算",
                      "中位數為排序後中間值，偶數組取中間兩組平均",
                      "長條圖維持獲利率，年化見比較表",
                      "僅 1–2 組標示筆數不足，數字僅供參考",
                      "與各社區頁「轉手獲利」同一配對口徑",
                    ]}
                  />
                  <InfoBlock
                    title="計入範圍"
                    items={[
                      "同戶交易 2 次以上，相鄰兩次算一組轉手",
                      "轉手時間看最後一筆、買入時間看第一筆",
                      "同戶總價直接比，坪數口徑不同不擋",
                      "結果只列同時符合目前篩選且已勾選的社區",
                    ]}
                  />
                  <InfoBlock
                    title="排除與未扣"
                    items={[
                      "排除特殊交易（含透天、店面/一樓、事務所）",
                      "特殊交易夾在歷次中間時，與它相鄰的前後兩段都不計，比較表上方註記社區與戶數",
                      "排除解約",
                      "未扣稅費、裝潢",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-3 space-y-2">
                {ranked.map((row, i) => {
                  const pct = row.stats.medianPct;
                  const frac = (pct - axisLo) / axisSpan;
                  const barLeft = Math.min(zeroFrac, frac) * 100;
                  const barWidth = (Math.abs(pct) / axisSpan) * 100;
                  return (
                    <RankingBarRow
                      key={row.project.slug}
                      rankLabel={String(i + 1)}
                      rankTotal={ranked.length}
                      colorIndex={row.colorIndex}
                      name={row.project.name}
                      toast={toast}
                      sub={
                        <>
                          {lifeCircleLine(row.project)}
                          {lowCountBadge(row.stats.pairs.length)}
                        </>
                      }
                      rightWidth="5.7rem"
                      bar={
                        <>
                          {zeroFrac > 0 && zeroFrac < 1 && (
                            <span
                              className="absolute inset-y-0 w-px bg-[var(--dim)] opacity-50"
                              style={{ left: `${zeroFrac * 100}%` }}
                            />
                          )}
                          {pct !== 0 && (
                            <span
                              className="absolute inset-y-[3px] rounded-[4px] transition-[left,width] duration-500 motion-reduce:transition-none"
                              style={{
                                left: `${barLeft}%`,
                                width: `max(3px, ${barWidth}%)`,
                                background: `var(--bldg-${row.colorIndex})`,
                              }}
                            />
                          )}
                          {row.stats.avgPct != null &&
                            row.stats.avgPct >= axisLo &&
                            row.stats.avgPct <= axisHi && (
                              <span
                                className="export-badge absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full bg-[var(--text)] opacity-70 ring-1 ring-[var(--surface)]"
                                style={{
                                  left: `${((row.stats.avgPct - axisLo) / axisSpan) * 100}%`,
                                }}
                              />
                            )}
                        </>
                      }
                      right={
                        <span className="tnum pr-2.5 text-right">
                          <span className="block whitespace-nowrap leading-tight">
                            <SignedPill
                              value={pct}
                              text={signedPct(pct)}
                              fontSize={metricFontSize(
                                `↑ ${signedPct(pct)}`,
                                15,
                                67,
                                12,
                              )}
                              ariaLabel={`中位獲利率${pct > 0 ? "賺" : pct < 0 ? "賠" : "持平"} ${signedPct(pct)}`}
                            />
                          </span>
                          <span className="block whitespace-nowrap text-[11px] font-bold leading-tight text-[var(--dim)]">
                            中位・{row.stats.pairs.length} 組
                          </span>
                        </span>
                      }
                    />
                  );
                })}
                <div
                  aria-hidden
                  className="tnum grid grid-cols-[8.4rem_minmax(0,1fr)_5.7rem] gap-x-2.5 text-[11px] text-[var(--dim)]"
                >
                  <span />
                  <span className="flex justify-between">
                    <span>{lo < 0 ? signedPct(lo) : "0%"}</span>
                    <span>{hi > 0 ? signedPct(hi) : "0%"}</span>
                  </span>
                  <span />
                </div>
              </div>
              {/* 短註明示長條上的深色直線＝平均獲利率位置
                  （v1.9.91：匯出圖中看起來像破圖，ⓘ 已有說明，
                  卡片底部短註同步標明，不必點 ⓘ 才知道） */}
              <p className="mt-3 whitespace-nowrap text-xs text-[var(--dim)]">
                依中位排序・深色直線＝平均位置・平均明細在比較表
              </p>
            </section>
          ) : (
            <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
              {resaleFilter === "none"
                ? `目前篩選與勾選下${conditionActive ? "無符合轉手" : "尚無轉手"}社區共 ${noDataRows.length} 個，單獨列在下方。`
                : conditionActive
                  ? "目前時間／房型條件與勾選下無符合轉手，調整時間區間或房型再看。"
                  : "目前篩選與勾選的社區尚無轉手紀錄。"}
            </p>
          )}

          {/* 對齊比較表 */}
          <section
            ref={profitTableSectionRef}
            aria-label={resaleFilter === "none" ? (conditionActive ? "無符合轉手社區清單" : "尚無轉手社區清單") : "社區獲利率比較表"}
            className="rounded-2xl bg-[var(--surface)] px-4 py-4"
          >
            <SectionScreenshotTitle
              title={`獲利率比較・比較表（${profitScreenshotConditionText}）`}
            />
            {sectionHead(
              resaleFilter === "none"
                ? `${conditionActive ? "無符合轉手" : "尚無轉手"}社區（${noDataRows.length} 個）`
                : "比較表",
              <span className="flex items-center gap-1">
                <SectionScreenshotButton
                  baseName="獲利率比較-比較表"
                  toast={toast}
                  sectionRef={profitTableSectionRef}
                  label="截圖獲利率比較比較表區塊"
                />
              <InfoPopover label="比較表">
                <InfoBlock
                  title="中位數為主"
                  items={[
                    "主數字為中位獲利率、中位年化與中位價差",
                    "平均易被極端值拉動，中位較能代表典型一組",
                    "平均收在每列「平均」按鈕，點開才顯示",
                    "長條圖依中位獲利率排序",
                    "比較表點表頭加入排序條件，可多組疊加",
                    "符合占比＝符合目前價格區間筆數／時間條件內計入成交總筆數，未套價格區間為 100%",
                    "占比分母不含特殊交易、解約與無單價，點「符合占比」表頭可依占比排序",
                    "標題列截圖膠囊只截比較表區塊，預覽後系統分享，圖內帶目前條件",
                    "依點選順序優先序、表頭數字為優先序，再點切換升降",
                    "多組時條件列可拖曳把手調整優先序、移除單一條件，組合會記住",
                    "往下滑表頭凍結",
                    "年化持有不足 0.5 年不計",
                    "僅 1–2 組標示筆數不足，0 組無符合轉手",
                  ]}
                />
              </InfoPopover>
              </span>,
            )}
            <CompareSortSummary
              rules={tableSort}
              options={[
                { key: "name", label: "社區" },
                { key: "medianPct", label: "中位獲利率" },
                { key: "medianAnnualPct", label: "年化" },
                { key: "medianProfitWan", label: "中位價差" },
                { key: "pairs", label: "轉手組數" },
              ]}
              onChange={setTableSort}
            />
            {middleSpecialRows.length > 0 && (
              <div
                className="mt-3 rounded-xl px-3 py-2.5 text-[13px] leading-relaxed"
                style={{ background: SPECIAL_STRIPES, color: "var(--special-text)" }}
              >
                <p>
                  <strong className="font-extrabold">
                    註記：特殊交易夾在中間 {middleSpecialHouseholds} 戶
                  </strong>
                  （
                  {middleSpecialRows
                    .slice(0, 3)
                    .map(
                      (r) =>
                        `${r.project.name} ${r.stats.middleSpecialUnits.length} 戶`,
                    )
                    .join("、")}
                  {middleSpecialRows.length > 3 &&
                    ` 等 ${middleSpecialRows.length} 個社區`}
                  ），與特殊交易相鄰的前後兩段未計入轉手；戶別見各社區頁「轉手獲利」註記。
                </p>
              </div>
            )}
            {/* 中位數為主數字：中位獲利率＋中位年化＋中位價差最大最醒目，
                轉手組數同列；平均收進每列「平均」展開。固定欄寬＋欄間
                11px 對齊，數字 tabular 右對齊跨列成欄；轉手欄賺／賠／平
                拆固定子欄。表頭兩行：第一行主欄名（社區／中位獲利率／
                中位價差／轉手組數）各對齊自己欄位右緣，第二行子標籤
                （年化）與賺／賠／平對齊各自子欄，不擠在同一行。 */}
            {/* 表頭凍結（v1.12.16 使用者要求往下滑也要凍結）：
                sticky 停靠置頂搜尋列下方與房型表同 offset，
                只在本 section 內生效、不與其他置頂列重疊；-mx-4
                px-4 實底滿版，捲過去的列不透字、欄位與表身同寬
                對齊。點欄名排序、再點切換升降（共用
                CompareSortHeaderButton），年化子標籤可單獨排序。 */}
            <div
              className="tnum sticky home-table-sticky-top z-30 -mx-4 mt-3 grid items-start gap-x-2 bg-[var(--surface)] px-4 py-2 text-[11px] leading-tight text-[var(--dim)] shadow-[0_-8px_0_var(--surface),0_1px_0_var(--border)]"
              style={{ gridTemplateColumns: compareGridCols }}
            >
              {/* 表頭各欄名整段不拆行（v1.9.91：匯出轉圖字寬與
                  畫面不同，「轉手組數／賺賠平」曾擠在一起像字變小
                  重疊；欄寬與賺／賠／平子欄對齊維持 v1.9.76 定版） */}
              <CompareSortHeaderButton
                label="社區"
                sortKey="name"
                sort={tableSort}
                onSort={onTableSort}
                align="left"
              />
              <span className="px-1.5">
                <CompareSortHeaderButton
                  label="中位獲利率"
                  sortKey="medianPct"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <CompareSortHeaderButton
                  label="（年化）"
                  sortKey="medianAnnualPct"
                  sort={tableSort}
                  onSort={onTableSort}
                />
              </span>
              <span className="px-1.5">
                <CompareSortHeaderButton
                  label="中位價差"
                  sortKey="medianProfitWan"
                  sort={tableSort}
                  onSort={onTableSort}
                />
              </span>
              <span className="pr-1.5">
                <CompareSortHeaderButton
                  label="轉手組數"
                  sortKey="pairs"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <span
                  aria-hidden
                  className="grid justify-end whitespace-nowrap"
                  style={{ gridTemplateColumns: pairsSubCols }}
                >
                  <span
                    className="whitespace-nowrap text-right font-bold"
                    style={{ color: "var(--rise-frame-text)" }}
                  >
                    賺
                  </span>
                  <span />
                  <span
                    className="whitespace-nowrap text-right font-bold"
                    style={{ color: "var(--down-text)" }}
                  >
                    賠
                  </span>
                  <span />
                  <span className="whitespace-nowrap text-right">平</span>
                </span>
              </span>
            </div>
            {tableRows.map((row) => {
              const avgExpanded = expandedAvgSlugs.has(row.project.slug);
              return (
              <Fragment key={row.project.slug}>
              <div
                className="tnum grid items-start gap-x-2 border-t border-[var(--border)] py-2.5 text-sm"
                style={{ gridTemplateColumns: compareGridCols }}
              >
                <span className="min-w-0">
                  <span className="flex min-w-0 items-start gap-0.5">
                    <button
                      type="button"
                      aria-label={`查看${row.project.name}銷售表與成交明細`}
                      onClick={() => onOpen(row.project.slug)}
                      className="flex min-w-0 flex-1 items-start gap-1 text-left"
                    >
                      {dot(row.colorIndex, "mt-[4px]")}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[13px] font-bold leading-snug">
                          {row.project.name}
                        </span>
                        {lifeCircleLine(row.project)}
                        {lowCountBadge(row.stats.pairs.length)}
                      </span>
                    </button>
                    <CopyProjectNameButton
                      name={row.project.name}
                      toast={toast}
                      compact
                    />
                  </span>
                  {row.stats.medianPct != null && (
                    <button
                      type="button"
                      aria-expanded={avgExpanded}
                      aria-label={`${avgExpanded ? "收起" : "展開"}${row.project.name}平均獲利率、平均年化與平均價差`}
                      onClick={() => toggleExpandedAvg(row.project.slug)}
                      className="pressable mt-1 ml-[14px] inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
                    >
                      平均 {avgExpanded ? "▴" : "▾"}
                    </button>
                  )}
                </span>
                {row.stats.medianPct != null ? (
                  <>
                    <span className="px-1.5 text-right">
                      <span className="block whitespace-nowrap leading-5">
                        <SignedPill
                          value={row.stats.medianPct}
                          text={signedPct(row.stats.medianPct)}
                          fontSize={metricFontSize(`↑ ${signedPct(row.stats.medianPct)}`, 16, rateColRem * 16 - 26, 12)}
                          ariaLabel={`中位獲利率${row.stats.medianPct > 0 ? "賺" : row.stats.medianPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.medianPct)}`}
                        />
                      </span>
                      {row.stats.medianAnnualPct != null ? (
                        <span
                          className="block whitespace-nowrap font-bold leading-4"
                          style={{
                            color: profitColor(row.stats.medianAnnualPct),
                            fontSize: metricFontSize(`年化 ↑ ${signedPct(row.stats.medianAnnualPct)}`, 11, rateColRem * 16 - 12, 10),
                          }}
                        >
                          年化 {signedArrow(row.stats.medianAnnualPct)}{" "}
                          {signedPct(row.stats.medianAnnualPct)}
                        </span>
                      ) : (
                        <span className="block whitespace-nowrap text-[11px] font-bold leading-4 text-[var(--dim)]">
                          年化 —
                          <br />
                          不足0.5年
                        </span>
                      )}
                    </span>
                    <span className="px-1.5 text-right">
                      {row.stats.medianProfitWan != null && (
                        <span className="block whitespace-nowrap leading-5">
                          <SignedPill
                            value={row.stats.medianProfitWan}
                            text={signedWan(row.stats.medianProfitWan)}
                            fontSize={metricFontSize(`↑ ${signedWan(row.stats.medianProfitWan)}`, 14, diffColRem * 16 - 26, 11)}
                            ariaLabel={`中位價差${row.stats.medianProfitWan > 0 ? "賺" : row.stats.medianProfitWan < 0 ? "賠" : "持平"} ${signedWan(row.stats.medianProfitWan)}`}
                          />
                        </span>
                      )}
                    </span>
                    <span className="pr-1.5">
                      <span className="block whitespace-nowrap text-right font-bold leading-5">
                        {row.stats.pairs.length}
                      </span>
                      <span
                        className="grid justify-end whitespace-nowrap text-[11px] font-bold leading-4"
                        style={{ gridTemplateColumns: pairsSubCols }}
                        aria-label={`賺 ${row.stats.winPairs} 組、賠 ${row.stats.losePairs} 組、持平 ${row.stats.flatPairs} 組`}
                      >
                        <span
                          className="text-right"
                          style={{ color: "var(--rise-frame-text)" }}
                        >
                          ↑{row.stats.winPairs}
                        </span>
                        <span aria-hidden />
                        <span
                          className="rounded-full px-[2px] text-right"
                          style={{
                            background: "var(--down)",
                            color: "var(--down-on)",
                          }}
                        >
                          ↓{row.stats.losePairs}
                        </span>
                        <span aria-hidden />
                        <span className="text-right text-[var(--dim)]">
                          {row.stats.flatPairs}
                        </span>
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="col-span-3 text-right text-xs text-[var(--dim)]">
                    {row.project.importedCount === 0
                      ? "待查證匯入"
                      : conditionActive && row.basePairCount > 0
                        ? "無符合轉手"
                        : "尚無轉手"}
                  </span>
                )}
              </div>
              {avgExpanded && row.stats.medianPct != null && (
                <div className="tnum mb-2 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[13px] leading-relaxed">
                  <span>
                    平均獲利率{" "}
                    {row.stats.avgPct != null ? (
                      <SignedPill
                        value={row.stats.avgPct}
                        text={signedPct(row.stats.avgPct)}
                        fontSize={13}
                        ariaLabel={`平均獲利率${row.stats.avgPct > 0 ? "賺" : row.stats.avgPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.avgPct)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">—</strong>
                    )}
                  </span>
                  <span>
                    平均年化{" "}
                    {row.stats.avgAnnualPct != null ? (
                      <SignedPill
                        value={row.stats.avgAnnualPct}
                        text={signedPct(row.stats.avgAnnualPct)}
                        fontSize={13}
                        ariaLabel={`平均年化${row.stats.avgAnnualPct > 0 ? "賺" : row.stats.avgAnnualPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.avgAnnualPct)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">
                        — 不足0.5年不計
                      </strong>
                    )}
                  </span>
                  <span>
                    平均價差{" "}
                    {row.stats.avgProfitWan != null ? (
                      <SignedPill
                        value={row.stats.avgProfitWan}
                        text={signedWan(row.stats.avgProfitWan)}
                        fontSize={13}
                        ariaLabel={`平均價差${row.stats.avgProfitWan > 0 ? "賺" : row.stats.avgProfitWan < 0 ? "賠" : "持平"} ${signedWan(row.stats.avgProfitWan)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">—</strong>
                    )}
                  </span>
                </div>
              )}
              </Fragment>
              );
            })}
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              主數字為中位，平均點「平均」展開・平＝持平・點表頭排序、再點切換升降
            </p>
          </section>

          {/* 各房型價差矩陣 */}
          {ranked.length > 0 && layoutLabels.length > 0 && (
            <section ref={profitLayoutSectionRef} aria-label="各房型中位數價差" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・各房型價差（${profitScreenshotConditionText}）`}
              />
              {sectionHead(
                "各房型價差",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-各房型價差"
                    toast={toast}
                    sectionRef={profitLayoutSectionRef}
                    label="截圖獲利率比較各房型價差區塊"
                  />
                <InfoPopover label="各房型價差">
                  <InfoBlock
                    title="看這張表"
                    items={[
                      "每格大字為該社區該房型的中位價差（萬元）",
                      "下方為中位獲利率與組數，平均預設收起",
                      "點「顯示平均」才並列平均價差與平均獲利率",
                      "「—」表示該社區沒有這個房型的轉手",
                      "社區為列、房型為欄，往下捲看更多社區，社區欄固定左側",
                    ]}
                  />
                  <InfoBlock
                    title="口徑"
                    items={[
                      "與中位獲利率同一口徑（含時間區間與已選房型，只列已選房型欄）",
                      "排除特殊交易（含透天、店面/一樓、事務所）與解約",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="whitespace-nowrap text-xs text-[var(--dim)]">
                  主數字為中位價差，平均預設收起
                </span>
                <button
                  type="button"
                  aria-pressed={showLayoutAvg}
                  aria-label={`${showLayoutAvg ? "收起" : "顯示"}各房型平均價差與平均獲利率`}
                  onClick={() => setShowLayoutAvg((v) => !v)}
                  className="pressable inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-3 text-xs font-bold text-[var(--accent)]"
                >
                  {showLayoutAvg ? "收起平均 ▴" : "顯示平均 ▾"}
                </button>
              </div>
              {/* 社區列×房型欄（v1.12.31 對換）：社區往下捲、房型欄
                  置頂凍結，社區欄凍結左側；格內三行資訊多，手機保留
                  短距離橫滑看齊房型。共用 LayoutMatrixTable。 */}
              <LayoutMatrixTable
                labels={layoutLabels}
                rows={ranked.map((row) => ({
                  slug: row.project.slug,
                  name: row.project.name,
                  colorIndex: row.colorIndex,
                }))}
                numericColRem={layoutColRem}
                rowHeightRem={showLayoutAvg ? 6.75 : 4.25}
                ariaLabel="各房型價差表，社區列房型欄，可左右捲動"
                toast={toast}
                renderCell={(rowIndex, label) => {
                  const cell = ranked[rowIndex]?.stats.byLayout.find(
                    (l) => l.label === label,
                  );
                  return cell ? (
                    <>
                      <span className="block whitespace-nowrap leading-5">
                        <SignedPill
                          value={cell.medianProfitWan}
                          text={signedWan(cell.medianProfitWan)}
                          fontSize={metricFontSize(`↑ ${signedWan(cell.medianProfitWan)}`, 14, layoutColRem * 16 - 24, 11)}
                          ariaLabel={`中位價差${cell.medianProfitWan > 0 ? "賺" : cell.medianProfitWan < 0 ? "賠" : "持平"} ${signedWan(cell.medianProfitWan)}`}
                        />
                      </span>
                      <span
                        className="block whitespace-nowrap font-bold leading-[15px]"
                        style={{
                          color: profitColor(cell.medianPct),
                          fontSize: metricFontSize(`中位 ↑ ${signedPct(cell.medianPct)}`, 11, layoutColRem * 16 - 10, 10),
                        }}
                      >
                        中位 {signedArrow(cell.medianPct)}{" "}
                        {signedPct(cell.medianPct)}
                      </span>
                      <span className="block whitespace-nowrap text-[11px] leading-[15px] text-[var(--dim)]">
                        {cell.count} 組
                      </span>
                      {showLayoutAvg && (
                        <>
                          <span
                            className="block whitespace-nowrap font-bold leading-4"
                            style={{
                              color: profitColor(cell.avgProfitWan),
                              fontSize: metricFontSize(`平均 ↑ ${signedWan(cell.avgProfitWan)}`, 12, layoutColRem * 16 - 10, 10),
                            }}
                          >
                            平均 {signedArrow(cell.avgProfitWan)}{" "}
                            {signedWan(cell.avgProfitWan)}
                          </span>
                          <span
                            className="block whitespace-nowrap font-bold leading-[15px]"
                            style={{
                              color: profitColor(cell.avgPct),
                              fontSize: metricFontSize(`平均 ↑ ${signedPct(cell.avgPct)}`, 11, layoutColRem * 16 - 10, 9.5),
                            }}
                          >
                            平均 {signedArrow(cell.avgPct)}{" "}
                            {signedPct(cell.avgPct)}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="block text-sm leading-5 text-[var(--dim)]">—</span>
                  );
                }}
              />
              {noDataRows.length > 0 && (
                <p className="tnum mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
                  另有 {noDataRows.length} 個符合篩選且已選社區{conditionActive ? "無符合轉手" : "尚無轉手"}，未列入
                </p>
              )}
            </section>
          )}

          {/* 獲利王／賠售王 */}
          {(kings.length > 0 || lossKings.length > 0) && (
            <section ref={kingsSectionRef} aria-label="各社區獲利王與賠售王" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・獲利王／賠售王（${profitScreenshotConditionText}・排名基準：${kingBasis === "pct" ? "獲利率" : kingBasis === "annual" ? "年化獲利率" : "金額"}）`}
              />
              {sectionHead(
                "獲利王／賠售王",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-獲利王賠售王"
                    toast={toast}
                    sectionRef={kingsSectionRef}
                    label="截圖獲利率比較獲利王賠售王區塊"
                  />
                <InfoPopover label="獲利王與賠售王">
                  <InfoBlock
                    title="怎麼選"
                    items={[
                      "候選組為符合時間區間與已選房型的轉手組",
                      "排名基準可切金額／獲利率／年化獲利率",
                      "預設金額：獲利王賺最多、賠售王賠最多",
                      "每列顯示持有年數、獲利率與年化獲利率",
                      "點列可進該社區銷售表",
                    ]}
                  />
                  <InfoBlock
                    title="年化排名"
                    items={[
                      "持有不足 1 年者不列入年化排名",
                      "避免短持有把年化灌水",
                      "全組不足 1 年時照列，標示年化僅供參考",
                      "持有不足 0.5 年年化不計，顯示年化 —",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-3">
                <KingBasisSegmented
                  value={kingBasis}
                  onChange={onKingBasisChange}
                />
                <p className="mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
                  年化排名排除持有不足1年，全不足時照列標示
                </p>
              </div>
              {kings.length > 0 && (
                <div className="mt-1">
                  <p className="pt-2 text-xs font-bold text-[var(--dim)]">獲利王</p>
                  {kings.map((entry) => kingRow(entry, "profit"))}
                </div>
              )}
              {lossKings.length > 0 && (
                <div className="mt-1">
                  <p className="pt-2 text-xs font-bold text-[var(--dim)]">賠售王</p>
                  {lossKings.map((entry) => kingRow(entry, "loss"))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}, homeTabPropsEqual);

/* ---------- 首頁房價比較 tab（v1.10.0） ----------
   上半部條件比照獲利率比較（搜尋、四列多選篩選、社區選擇收合盒、
   時間區間同一版面），語意改成交口徑：全部／有成交／尚無成交、
   成交時間全部／近1／2／3年、成交年份全部年份／該年後成交，
   兩時間條件 AND 套用到走勢圖、排名、比較表、房型單價、
   最高／最低卡與勾選列筆數。預設全部＋全部年份看完整走勢。
   v1.31.0 過濾加總價／單價區間（比照成交明細共用
   PriceRangeFilter）：預設極值為目前範圍（符合搜尋／縣市等
   範圍篩選且已勾選社區）計入成交最低／最高，一律排除特殊
   交易、解約與無單價；與時間條件 AND 同步套用到走勢、排名、
   比較表、房型單價、最高／最低卡、勾選列筆數與成交狀態計數，
   偏好獨立保存、清除篩選一併清除。v1.37.0 上方過濾加房型
   多選（1房／2房／3房／4房以上，格局未顯示有成交才列）：
   與縣市等同款多選面板（搜尋／全選／清除、未選＝全部），
   交易層過濾與時間條件 AND，套用走勢、排名、比較表、房型
   表、最高／最低、符合占比、門檻統計與截圖條件；價格預設
   極值與成交年份筆數同口徑，每戶最新一筆與口徑變更不變。
   v1.36.0 總價／單價區間與
   門檻統計改每戶最新一筆判定：時間區間內先取每戶最新非特殊
   交易再套價格，舊歷次不入選不重複計入，預設極值、符合占比
   與門檻占比同口徑；未套價格區間時走勢／排名維持全部成交。
   偏好存獨立伺服器鍵、與獲利率頁分開記住；第一次進房價頁若無
   偏好，勾選先帶入獲利率頁目前勾選並存為房價頁起始值，之後
   各自獨立不回寫。下半部比照獲利率頁、獲利率改單價：成交單價
   走勢圖（多線、真實時間軸）→單價排名→比較表→各房型單價→
   單價最高／最低成交。資料與社區頁單價走勢／AI分析卡同口徑：
   每筆成交計一次，排除疑重複、解約、特殊交易（含店面/一樓、
   透天、事務所）與無單價紀錄，排除筆數在走勢圖 ⓘ 註明；
   單價萬/坪、兩位小數。顏色照 gi 色序（--bldg-*：藍→深橘→
   深黃→天藍→深藍→亮橘→深黃→藍灰→青藍），與獲利率頁同一社區
   同一色，不用紅綠對照（近期變化漲跌除外：漲亮紅底白字 ↑、
   跌螢光綠底深字 ↓ 膠囊標籤＋漲跌文字，與獲利率比較表同款）。
   v1.38.0 單價與總價同時看（不切換）：走勢上下兩圖（單價
   萬/坪、總價萬，軸單位分清）、排名／比較表／各房型同時列
   中位單價與中位總價（手機寬兩行不截斷）、最高／最低單價
   與總價各一組、門檻統計單價門檻與總價門檻可同時設定
   分別顯示占比（偏好分開保存、清除回預設）。總價不受單價
   口徑變更影響，註記照常說明。 */
/** 房價比較勾選的社區 slug（獨立伺服器偏好）。 */
const HOME_PRICE_KEY = "home-price-compare-selection";
/** 房價比較社區選擇盒展開狀態（獨立伺服器偏好）。 */
const HOME_PRICE_SELECTION_OPEN_KEY = "home-price-compare-selection-open";
/** 房價比較縣市／行政區／生活圈／建商過濾多選（獨立伺服器偏好）。 */
const HOME_PRICE_CITY_KEY = "home-price-compare-city";
const HOME_PRICE_DISTRICT_KEY = "home-price-compare-district-filter";
const HOME_PRICE_LIFE_CIRCLE_KEY = "home-price-compare-life-circle-filter";
const HOME_PRICE_BUILDER_KEY = "home-price-compare-builder-filter";
const HOME_PRICE_TYPE_KEY = "home-price-compare-type-filter";
/** 房價比較房型過濾多選（獨立伺服器偏好；空陣列＝全部房型，
 *  與縣市等同語意，全選等於全部）。 */
const HOME_PRICE_LAYOUT_KEY = "home-price-compare-layout-filter";
/** 房價比較搜尋字串（獨立伺服器偏好，打字 debounce 後寫入）。 */
const HOME_PRICE_QUERY_KEY = "home-price-compare-query";
/** 房價比較成交過濾：all／has／none（獨立伺服器偏好）。 */
const HOME_PRICE_TRADE_KEY = "home-price-compare-trade-filter";
/** 房價比較成交時間區間：all／1y／2y／3y／custom:起訖年月（獨立伺服器偏好，預設全部）。 */
const HOME_PRICE_WINDOW_KEY = "home-price-compare-window";
/** 房價比較成交年份條件：all／from:YYYY（獨立伺服器偏好，預設全部年份）。 */
const HOME_PRICE_FROM_YEAR_KEY = "home-price-compare-from-year";
/** 房價比較表排序：{key,dir} 存伺服器偏好，預設中位單價由大到小。 */
const HOME_PRICE_TABLE_SORT_KEY = "home-price-compare-table-sort";
/** 房價比較總價／單價區間：TxPriceRange 存伺服器偏好（null＝預設極值），
 *  與各社區明細區間分開記住、不互相覆寫。 */
const HOME_PRICE_RANGE_KEY = "home-price-compare-price-range";
/** 房價比較單價門檻統計：門檻值（萬/坪）存伺服器偏好，null＝關閉；
 *  以每戶最新一筆判定、只算符合戶數／總戶數占比，不影響走勢／排名／中位數，
 *  與價格區間過濾分開記住、互不影響。 */
const HOME_PRICE_THRESHOLD_KEY = "home-price-compare-unit-threshold";
/** 房價比較總價門檻統計：門檻值（萬）存伺服器偏好，null＝關閉；
 *  與單價門檻分開記住、可同時生效分別顯示占比。 */
const HOME_PRICE_TOTAL_THRESHOLD_KEY = "home-price-compare-total-threshold";

/** 成交年份條件標籤（全部年份／2024年後成交）。 */
function priceFromYearLabel(v: CompareBuyWindow): string {
  const y = compareBuyWindowYear(v);
  return y == null ? "全部年份" : `${y}年後成交`;
}
function priceWindowLabel(v: CompareSellWindow): string {
  return compareSellWindowLabel(v);
}

interface PriceTxItem {
  tx: Tx;
  /** 成交日 UTC 毫秒（只到年月以該月 15 日計，與時間篩選同口徑）。 */
  ms: number;
  monthIdx: number;
  unitPrice: number;
  totalPrice: number;
  layout: string;
}
/** 房價比較同時顯示的兩種金額（v1.38.0 不切換、上下／兩行並列）：
 *  unit＝單價萬/坪、total＝總價萬，標籤與軸單位不可混。 */
type PriceMetric = "unit" | "total";
const priceMetricLabel = (m: PriceMetric) => (m === "unit" ? "單價" : "總價");
const priceMetricUnit = (m: PriceMetric) => (m === "unit" ? "萬/坪" : "萬");
const priceMetricValue = (item: PriceTxItem, m: PriceMetric) =>
  m === "unit" ? item.unitPrice : item.totalPrice;
/** 金額格式化：單價兩位小數；總價整數萬（中位 .5 時保留一位）。 */
const fmtPriceMetric = (v: number | null | undefined, m: PriceMetric) =>
  v == null ? "—" : m === "unit" ? fmt(v) : fmt(v, Number.isInteger(v) ? 0 : 1);
interface PriceMonthPoint {
  monthIdx: number;
  median: number;
  count: number;
  min: number;
  max: number;
  totalMedian: number;
  totalMin: number;
  totalMax: number;
}
interface PriceExcluded {
  duplicate: number;
  cancelled: number;
  special: number;
  noUnitPrice: number;
  badDate: number;
}
interface PriceBaseRow {
  project: HomeProject;
  structure: BuildingStructure;
  colorIndex: number;
  /** 未套時間條件的計入成交（年份下拉選項與尚無成交判定用）。 */
  eligible: PriceTxItem[];
  excluded: PriceExcluded;
  /** 單價口徑變更：tx id → 前筆／最新口徑（與同戶前一筆
   *  計入成交比，v1.36.0；極值卡逐筆註記、聚合計戶數）。 */
  basisChangeByTxId: Map<
    number,
    { from: UnitPriceBasis; to: UnitPriceBasis }
  >;
}
interface PriceRow {
  project: HomeProject;
  structure: BuildingStructure;
  colorIndex: number;
  /** 未套時間條件的計入筆數：區分「尚無成交」與「無符合成交」。 */
  baseCount: number;
  excluded: PriceExcluded;
  /** 時間＋價格條件內的成交（走勢圖／排名／比較表／房型／最高最低共用）。 */
  items: PriceTxItem[];
  count: number;
  /** 價格區間分母（v1.36.0 每戶最新一筆口徑）：時間條件內
   *  每戶最新一筆非特殊交易的戶數，套價格區間前。 */
  priceBaseCount: number;
  /** 符合價格區間戶數（每戶最新一筆判定；未套區間＝分母）。 */
  priceMatchCount: number;
  /** 符合價格區間占比＝priceMatchCount／priceBaseCount（0–1）；
   *  分母 0 為 null，未套價格區間且有成交為 1。比較表可排序。 */
  matchRatio: number | null;
  median: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  /** 中位／平均／範圍總價（萬，與單價同時顯示，v1.38.0）。 */
  totalMedian: number | null;
  totalAvg: number | null;
  totalMin: number | null;
  totalMax: number | null;
  points: PriceMonthPoint[];
  byLayout: { label: string; count: number; median: number; totalMedian: number }[];
  /** 近期變化：最近 6 個月中位 vs 前 6 個月中位（任一期少於 3 筆
   *  為 null 不硬算，recentCount／prevCount 供標示筆數不足）。 */
  recentChangePct: number | null;
  /** 近期變化總價版：最近 6 個月中位總價 vs 前 6 個月。 */
  totalRecentChangePct: number | null;
  recentCount: number;
  prevCount: number;
  /** 目前條件內每戶最新一筆中，單價口徑與前筆不同的戶數
   *  （排名／比較表標籤、走勢／房型註記用，v1.36.0）。 */
  basisChangedCount: number;
}

/** 每戶最新一筆（v1.36.0 使用者定版）：房價比較總價／單價
 *  區間與門檻統計一律以每戶最新一筆非特殊交易判定——時間
 *  區間內先取每戶最新，再套價格條件；舊歷次不讓該戶入選、
 *  也不重複計入（例：1000→1500→最新 1200 萬，查總價
 *  1300 萬以上整戶排除，查 1200 附近只計最新 1200 一筆）。
 *  戶別鍵與銷售表／門檻戶數同一 txUnitKey（棟＋戶＋樓層）；
 *  items 已依成交日、id 升冪排序，同戶取最後一筆。計入池
 *  eligible 已排除特殊交易、解約、無單價與疑重複，故最新
 *  一筆即最新非特殊交易（特殊交易不遮住前一筆一般交易）。 */
function latestPriceItemsPerHousehold(
  items: PriceTxItem[],
): PriceTxItem[] {
  const byUnit = new Map<string, PriceTxItem>();
  for (const item of items) byUnit.set(txUnitKey(item.tx), item);
  return [...byUnit.values()].sort(
    (a, b) => a.ms - b.ms || a.tx.id - b.tx.id,
  );
}

/** 由一社區條件內成交彙總房價比較統計（時間條件後、再套價格
 *  區間後共用同一彙總，走勢／排名／比較表／房型／極值同口徑）。 */
function buildPriceRow(
  base: PriceBaseRow,
  items: PriceTxItem[],
  nowMonthIdx: number,
): PriceRow {
  const prices = items.map((i) => i.unitPrice);
  const totalPrices = items.map((i) => i.totalPrice);
  const byMonth = new Map<number, PriceTxItem[]>();
  for (const item of items) {
    const arr = byMonth.get(item.monthIdx) ?? [];
    arr.push(item);
    byMonth.set(item.monthIdx, arr);
  }
  const points: PriceMonthPoint[] = [...byMonth.entries()]
    .sort(([a], [b]) => a - b)
    .map(([monthIdx, monthItems]) => {
      const vals = monthItems.map((i) => i.unitPrice);
      const totals = monthItems.map((i) => i.totalPrice);
      return {
        monthIdx,
        median: median(vals),
        count: vals.length,
        min: Math.min(...vals),
        max: Math.max(...vals),
        totalMedian: median(totals),
        totalMin: Math.min(...totals),
        totalMax: Math.max(...totals),
      };
    });
  const layoutGroups = new Map<string, PriceTxItem[]>();
  for (const item of items) {
    const arr = layoutGroups.get(item.layout) ?? [];
    arr.push(item);
    layoutGroups.set(item.layout, arr);
  }
  const layoutOrder = [...LAYOUT_CATEGORIES, "格局未顯示"];
  const byLayout = [...layoutGroups.entries()]
    .sort(([a], [b]) => layoutOrder.indexOf(a) - layoutOrder.indexOf(b))
    .map(([label, layoutItems]) => ({
      label,
      count: layoutItems.length,
      median: median(layoutItems.map((i) => i.unitPrice)),
      totalMedian: median(layoutItems.map((i) => i.totalPrice)),
    }));
  const recent = items.filter(
    (i) => i.monthIdx > nowMonthIdx - 6 && i.monthIdx <= nowMonthIdx,
  );
  const prev = items.filter(
    (i) => i.monthIdx > nowMonthIdx - 12 && i.monthIdx <= nowMonthIdx - 6,
  );
  const householdCount = latestPriceItemsPerHousehold(items).length;
  const recentMedian =
    recent.length >= 3 ? median(recent.map((i) => i.unitPrice)) : null;
  const prevMedian =
    prev.length >= 3 ? median(prev.map((i) => i.unitPrice)) : null;
  const recentTotalMedian =
    recent.length >= 3 ? median(recent.map((i) => i.totalPrice)) : null;
  const prevTotalMedian =
    prev.length >= 3 ? median(prev.map((i) => i.totalPrice)) : null;
  return {
    project: base.project,
    structure: base.structure,
    colorIndex: base.colorIndex,
    baseCount: base.eligible.length,
    excluded: base.excluded,
    items,
    count: items.length,
    priceBaseCount: householdCount,
    priceMatchCount: householdCount,
    matchRatio: items.length > 0 ? 1 : null,
    median: prices.length ? median(prices) : null,
    avg: prices.length
      ? prices.reduce((sum, v) => sum + v, 0) / prices.length
      : null,
    min: prices.length ? Math.min(...prices) : null,
    max: prices.length ? Math.max(...prices) : null,
    totalMedian: totalPrices.length ? median(totalPrices) : null,
    totalAvg: totalPrices.length
      ? totalPrices.reduce((sum, v) => sum + v, 0) / totalPrices.length
      : null,
    totalMin: totalPrices.length ? Math.min(...totalPrices) : null,
    totalMax: totalPrices.length ? Math.max(...totalPrices) : null,
    points,
    byLayout,
    recentChangePct:
      recentMedian != null && prevMedian != null && prevMedian > 0
        ? ((recentMedian - prevMedian) / prevMedian) * 100
        : null,
    totalRecentChangePct:
      recentTotalMedian != null &&
      prevTotalMedian != null &&
      prevTotalMedian > 0
        ? ((recentTotalMedian - prevTotalMedian) / prevTotalMedian) * 100
        : null,
    recentCount: recent.length,
    prevCount: prev.length,
    basisChangedCount: latestPriceItemsPerHousehold(items).filter((i) =>
      base.basisChangeByTxId.has(i.tx.id),
    ).length,
  };
}

/** 偏好還原狀態（房價頁各篩選共用）：session 有值優先（本次操作
 *  最新），否則先用伺服器還原值、首頁資料晚到時使用者尚未動過
 *  就套用；動過之後不再被晚到的還原值覆寫。 */
function useRestoredState<T>(
  initial: T,
  saved: T | null,
  sessionPresent: boolean,
): [T, (v: T) => void, () => void] {
  const touchedRef = useRef(sessionPresent);
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    if (!touchedRef.current && saved != null) setValue(saved);
  }, [saved]);
  const set = useCallback((v: T) => {
    touchedRef.current = true;
    setValue(v);
  }, []);
  /* 只標記已操作、不改值：捷運地圖手勢保存視角走這條，避免保存
     回寫的伺服器偏好被當成晚到還原值套回 state、造成地圖重掛。 */
  const markTouched = useCallback(() => {
    touchedRef.current = true;
  }, []);
  return [value, set, markTouched];
}

/** 成交年份下拉（比照買入時間下拉）：全部年份＋依目前勾選社區
 *  實際成交年份動態顯示的「該年後成交」，組數相同年份合併、
 *  每項附筆數；展開面板奶白玻璃不透字，開啟捲到目前選項，
 *  靠近畫面底部改往上展開。 */
function PriceFromYearDropdown({
  value,
  options,
  loading,
  onChange,
}: {
  value: CompareBuyWindow;
  options: BuyWindowOption[];
  loading: boolean;
  onChange: (v: CompareBuyWindow) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = options.find((o) => o.value === value);
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[data-price-year-active="1"]');
    if (list && active) {
      list.scrollTop =
        active.offsetTop - list.clientHeight / 2 + active.clientHeight / 2;
    }
  }, [open]);
  const yearPanelInner = (
    <>
            <p className="prose-left shrink-0 px-1 text-xs leading-relaxed text-[var(--dim)]">
              <span className="block">
                「<span className="whitespace-nowrap">2024年後成交</span>」指成交日
              </span>
              <span className="block">
                在該年 <span className="whitespace-nowrap">1 月 1 日（含）</span>以後，其他年份同理。
              </span>
              <span className="block">
                筆數為目前勾選社區合計，相同筆數的年份已合併。
              </span>
              <span className="block">預設全部年份，看完整走勢。</span>
            </p>
            <div
              ref={listRef}
              data-floating-scroll="" className="relative mt-2 max-h-[308px] min-h-0 overflow-y-auto overscroll-contain"
            >
              {options.map((o) => {
                const isActive = o.value === value;
                const label =
                  o.year == null ? "全部年份" : `${o.year}年後成交`;
                return (
                  <button
                    key={o.value}
                    type="button"
                    data-price-year-active={isActive ? "1" : undefined}
                    aria-pressed={isActive}
                    aria-label={`成交年份：${label}${o.year == null ? "，不限成交年份" : `，成交日在${o.year}年1月1日含以後`}（目前勾選社區共 ${loading ? "載入中" : `${o.count} 筆`}成交）`}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className="pressable flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left"
                    style={
                      isActive
                        ? {
                            background: "var(--orange-bg)",
                            color: "var(--orange)",
                            boxShadow: "inset 0 0 0 1.5px var(--orange)",
                          }
                        : { color: "var(--text)" }
                    }
                  >
                    <span className="tnum min-w-0 flex-1 truncate text-sm font-bold">
                      {label}
                      {isActive ? " ✓" : ""}
                    </span>
                    <span
                      className="tnum shrink-0 text-xs font-semibold"
                      style={{
                        color: isActive ? "var(--orange)" : "var(--dim)",
                      }}
                    >
                      {loading ? "…" : `${o.count} 筆`}
                    </span>
                  </button>
                );
              })}
            </div>
    </>
  );
  return (
    <div className="relative flex items-center gap-2">
      <span className="flex h-11 w-14 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--dim)]">
        成交年份
      </span>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-label={`成交年份：目前${priceFromYearLabel(value)}，點按選擇成交年份`}
        onClick={() => setOpen((o) => !o)}
        className="pressable flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full pl-3.5 pr-3 text-left text-sm font-semibold"
        style={
          value !== "all"
            ? {
                background: "var(--orange-bg)",
                color: "var(--orange)",
                boxShadow: "inset 0 0 0 1.5px var(--orange)",
              }
            : { background: "var(--surface2)", color: "var(--text)" }
        }
      >
        <span className="tnum min-w-0 flex-1 truncate">
          {priceFromYearLabel(value)}
          {selectedOption && !loading ? `（${selectedOption.count} 筆）` : ""}
        </span>
        <span aria-hidden className="shrink-0 text-xs text-[var(--dim)]">
          {open ? "▴" : "▾"}
        </span>
      </button>
      <FixedGlassPanel
        anchorRef={buttonRef}
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel="成交年份選項（單選：全部年份，或依實際成交年份顯示的年後成交）"
      >
        {yearPanelInner}
      </FixedGlassPanel>
    </div>
  );
}

/** 成交單價走勢圖（多社區多線）：每點為該社區該月成交單價中位數，
 *  x 軸真實時間刻度（月份間距照實際時間、不等距壓縮），相鄰有
 *  成交月份實線、間隔超過 1 個月虛線段表示中間無成交；點大小依
 *  該月筆數分級封頂，1–2 筆空心、3 筆以上實心。點按任一點浮動
 *  小卡（社區、年月、中位單價、筆數、單價範圍），點外面關閉、
 *  不灰底；圖例點按單獨凸顯該線（其他變淡）、再點恢復，社區多
 *  時圖例限高捲動。無成交社區只進圖例標示、不硬畫線。SVG 以
 *  presentation attributes 上色，整頁截圖匯出線條／點／圖例入圖。 */
function PriceTrendChart({
  rows,
  excludedNote,
  toast,
  metric,
}: {
  rows: PriceRow[];
  excludedNote: string[];
  toast: ToastFn;
  /** unit＝成交單價走勢（萬/坪）、total＝成交總價走勢（萬）；
   *  兩圖上下同時顯示、軸單位分清（v1.38.0 不切換）。 */
  metric: PriceMetric;
}) {
  const isUnit = metric === "unit";
  const metricName = priceMetricLabel(metric);
  const metricUnitText = priceMetricUnit(metric);
  const pointMedian = (pt: PriceMonthPoint) =>
    isUnit ? pt.median : pt.totalMedian;
  const pointMin = (pt: PriceMonthPoint) => (isUnit ? pt.min : pt.totalMin);
  const pointMax = (pt: PriceMonthPoint) => (isUnit ? pt.max : pt.totalMax);
  const rowMedian = (r: PriceRow) => (isUnit ? r.median : r.totalMedian);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [tip, setTip] = useState<{ slug: string; monthIdx: number } | null>(
    null,
  );
  /* 捲動隔離（v1.29.4）：走勢圖小卡開著鎖背景，點外面關閉。 */
  useScrollLock(!!tip);
  const effectiveHighlight =
    highlight != null && rows.some((r) => r.project.slug === highlight)
      ? highlight
      : null;
  const tipRow = tip
    ? rows.find((r) => r.project.slug === tip.slug)
    : undefined;
  const tipPoint = tipRow?.points.find((p) => p.monthIdx === tip?.monthIdx);
  const drawn = rows.filter((r) => r.points.length > 0);
  const noDataRows = rows.filter((r) => r.count === 0);
  const lowRows = rows.filter((r) => r.count >= 1 && r.count <= 2);

  const W = 360;
  const H = 232;
  const padL = isUnit ? 38 : 46;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const allPoints = drawn.flatMap((r) => r.points);
  const minMonth = allPoints.length
    ? Math.min(...allPoints.map((p) => p.monthIdx))
    : 0;
  const maxMonth = allPoints.length
    ? Math.max(...allPoints.map((p) => p.monthIdx))
    : 0;
  const spanMonths = Math.max(1, maxMonth - minMonth);
  const lo = allPoints.length
    ? Math.min(...allPoints.map((p) => pointMedian(p)))
    : 0;
  const hi = allPoints.length
    ? Math.max(...allPoints.map((p) => pointMedian(p)))
    : 1;
  const yPad = Math.max((hi - lo) * 0.12, isUnit ? 0.8 : Math.max(hi * 0.03, 10));
  const yMin = Math.max(0, lo - yPad);
  const yMax = hi + yPad;
  const xOf = (monthIdx: number) =>
    maxMonth === minMonth
      ? padL + plotW / 2
      : padL + ((monthIdx - minMonth) / spanMonths) * plotW;
  const yOf = (v: number) =>
    padT + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;
  const ticks = [0, 1, 2, 3].map((i) => yMin + ((yMax - yMin) * i) / 3);
  const tickDigits = yMax - yMin < 12 ? 1 : 0;
  /* x 軸標籤隔月／隔季顯示不重疊：目標約 6 個標籤，步距取
     1／2／3／6／12 個月，標籤落在真實月份位置上。 */
  const labelStep =
    [1, 2, 3, 6, 12, 24].find((s) => spanMonths / s <= 6) ?? 24;
  const xLabels: number[] = [];
  for (let m = minMonth; m <= maxMonth; m += labelStep) xLabels.push(m);
  if (
    xLabels.length > 0 &&
    (xLabels[xLabels.length - 1] ?? 0) < maxMonth - labelStep * 0.6
  )
    xLabels.push(maxMonth);
  /* 可見點再縮一級（v1.10.2 使用者放大截圖：v1.10.1 仍偏大）：
     半徑 1.8–2.4、依筆數分級差距拉小，線條為主體、點只是淡淡
     標記，多社區時更不黏團；選取點略放大但上限 3。
     點按熱區另有透明 r=14 圓，不受可見點縮小影響。 */
  const pointR = trendPointRadius;
  /* 自適應顯示點（v1.10.2 使用者追加）：所有選取社區合計點數
     ≤60 顯示小點，>60 不顯示一般點、只留線條避免黏成團；
     熱區、最近點小卡、圖例凸顯不變，選取點顯示實心＋外圈
     標記，跨門檻以透明度平順出現／消失、不跳動。 */
  const showPoints = trendShowPoints(allPoints.length);

  return (
    <section
      aria-label={`成交${metricName}走勢圖`}
      className="rounded-2xl bg-[var(--surface)] px-4 py-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">成交{metricName}走勢圖</h3>
        <InfoPopover label={`成交${metricName}走勢圖`}>
          <InfoBlock
            title="看這張圖"
            items={[
              `每條線是一個社區，每點為該月成交${metricName}中位數`,
              "x 軸照真實月份間距，無成交月份不壓縮",
              "實線＝相鄰月份都有成交，虛線＝中間月份無成交",
              "點越大該月筆數越多，空心點為該月僅 1–2 筆",
              "點數超過 60 只顯示線條，點按仍可看該月資料",
              `點按任一點看年月、中位${metricName}、筆數與範圍`,
              "點圖例凸顯單一社區，再點一次恢復全部",
              isUnit
                ? "單位：萬/坪，兩位小數，口徑依各筆"
                : "單位：萬（總價），不受單價口徑（扣車位／含車位未拆）影響",
              ...(isUnit
                ? unitPriceBasisInfoItems(
                    unitPriceBasisCounts(
                      rows.flatMap((r) => r.items.map((i) => i.tx)),
                    ),
                    "目前條件內",
                  )
                : [
                    "口徑變更（前筆扣車位→最新含車位未拆等）只影響單價，總價可直接比",
                  ]),
            ]}
          />
          <InfoBlock
            title="口徑"
            items={[
              isUnit ? "與社區頁單價走勢／AI分析卡同一份成交明細" : "與上方成交單價走勢圖同一份成交明細、同一條件",
              "特殊交易（含親友等特殊關係、店面/一樓、透天、事務所）一律排除",
              "不受社區頁「刪除特殊交易」開關影響，永遠排除",
              "每筆成交計一次，預售與成屋不重複計入",
              "套用目前時間／房型／價格條件與篩選、勾選範圍",
              "價格區間生效時以每戶最新一筆判定，舊歷次不計入",
              "無符合成交的社區只列圖例、不畫線",
            ]}
          />
          <InfoBlock title="排除筆數（目前列入社區合計）" items={excludedNote} />
        </InfoPopover>
      </div>
      <div className="relative mt-1">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`成交${metricName}走勢圖，共 ${drawn.length} 個社區有成交，期間 ${monthLabel(minMonth)} 至 ${monthLabel(maxMonth)}，${metricName}中位數範圍 ${fmtPriceMetric(lo, metric)} 至 ${fmtPriceMetric(hi, metric)} ${isUnit ? "萬每坪" : "萬"}`}
          /* 熱區重疊時以距離最近的點為準（v1.10.1）：透明熱區圓
             只作鍵盤焦點，滑鼠／觸控點按在 svg 層換算座標後挑
             14 單位內最近的一點，避免最後畫的社區蓋掉鄰近點。 */
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width === 0) return;
            const px = ((e.clientX - rect.left) / rect.width) * W;
            const py = ((e.clientY - rect.top) / rect.height) * H;
            let best: { slug: string; monthIdx: number; d2: number } | null =
              null;
            for (const row of drawn) {
              for (const pt of row.points) {
                const dx = xOf(pt.monthIdx) - px;
                const dy = yOf(pointMedian(pt)) - py;
                const d2 = dx * dx + dy * dy;
                if (d2 <= 14 * 14 && (best == null || d2 < best.d2))
                  best = { slug: row.project.slug, monthIdx: pt.monthIdx, d2 };
              }
            }
            if (!best) return;
            const target = best;
            setTip((cur) =>
              cur?.slug === target.slug && cur.monthIdx === target.monthIdx
                ? null
                : { slug: target.slug, monthIdx: target.monthIdx },
            );
          }}
        >
          <text x={2} y={12} fontSize={10} fill="var(--dim)">
            {metricUnitText}
          </text>
          {ticks.map((v, i) => (
            <g key={i}>
              <line
                x1={padL}
                x2={W - padR}
                y1={yOf(v)}
                y2={yOf(v)}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={padL - 6}
                y={yOf(v) + 3.5}
                fontSize={10}
                textAnchor="end"
                fill="var(--dim)"
                className="tnum"
              >
                {isUnit ? fmt(v, tickDigits) : fmtInt(v)}
              </text>
            </g>
          ))}
          {xLabels.map((m) => (
            <text
              key={`x-${m}`}
              x={xOf(m)}
              y={H - 8}
              fontSize={9.5}
              textAnchor="middle"
              fill="var(--dim)"
              className="tnum"
            >
              {`${String(Math.floor(m / 12)).slice(2)}/${(m % 12) + 1}`}
            </text>
          ))}
          {drawn.map((row) => {
            const dimmed =
              effectiveHighlight != null &&
              effectiveHighlight !== row.project.slug;
            const color = `var(--bldg-${row.colorIndex})`;
            return (
              <g key={row.project.slug} opacity={dimmed ? 0.13 : 1}>
                {(() => {
                  /* 連續月份 run 用 monotone 平滑曲線（共用 template，
                     點位置與數值不變）；缺口段（gap>1）維持直線虛線。 */
                  const runs: (typeof row.points)[] = [];
                  for (const pt of row.points) {
                    const run = runs[runs.length - 1];
                    const last = run?.[run.length - 1];
                    if (run && last && pt.monthIdx - last.monthIdx === 1)
                      run.push(pt);
                    else runs.push([pt]);
                  }
                  const lineW =
                    effectiveHighlight === row.project.slug ? 2.8 : 2;
                  return (
                    <>
                      {runs
                        .filter((run) => run.length > 1)
                        .map((run) => (
                          <path
                            key={`run-${run[0]?.monthIdx ?? 0}`}
                            d={monotoneTrendPath(
                              run.map((pt) => ({
                                x: xOf(pt.monthIdx),
                                y: yOf(pointMedian(pt)),
                              })),
                            )}
                            fill="none"
                            stroke={color}
                            strokeWidth={lineW}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        ))}
                      {row.points.slice(1).map((pt, i) => {
                        const prev = row.points[i];
                        if (!prev || pt.monthIdx - prev.monthIdx <= 1)
                          return null;
                        return (
                          <line
                            key={`gap-${pt.monthIdx}`}
                            x1={xOf(prev.monthIdx)}
                            y1={yOf(pointMedian(prev))}
                            x2={xOf(pt.monthIdx)}
                            y2={yOf(pointMedian(pt))}
                            stroke={color}
                            /* 虛線段比實線細一級、間隔縮小（v1.12.29
                               使用者指出虛線間格太大）：線寬實線的
                               0.7 倍（2→1.4、凸顯 2.8→約2），dash
                               5/4 改 3/3，週期 9→6；實線不變。 */
                            strokeWidth={lineW * 0.7}
                            strokeLinecap="round"
                            strokeDasharray="3 3"
                          />
                        );
                      })}
                    </>
                  );
                })()}
                {row.points.map((pt) => {
                  const cx = xOf(pt.monthIdx);
                  const cy = yOf(pointMedian(pt));
                  const isTip =
                    tip?.slug === row.project.slug &&
                    tip.monthIdx === pt.monthIdx;
                  return (
                    <g key={pt.monthIdx}>
                      {isTip && !showPoints && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill="none"
                          stroke={color}
                          strokeWidth={1.5}
                          pointerEvents="none"
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={
                          isTip
                            ? showPoints
                              ? Math.min(pointR(pt.count) + 0.6, 3)
                              : 3
                            : pointR(pt.count)
                        }
                        fill={
                          isTip && !showPoints
                            ? color
                            : pt.count <= 2
                              ? "var(--surface)"
                              : color
                        }
                        stroke={isTip && !showPoints ? "var(--surface)" : color}
                        strokeWidth={
                          isTip && !showPoints
                            ? 1
                            : pt.count <= 2
                              ? 1.2
                              : 0.4
                        }
                        opacity={showPoints || isTip ? 1 : 0}
                        style={{ transition: "opacity 250ms ease" }}
                        pointerEvents="none"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={14}
                        fill="transparent"
                        /* 社區多時點可達數百個：只有凸顯中的線進
                           鍵盤 tab 順序（先點圖例凸顯再逐點看），
                           觸控點按任一點不受影響。 */
                        tabIndex={
                          effectiveHighlight === row.project.slug ? 0 : -1
                        }
                        role="button"
                        aria-label={`${row.project.name} ${monthLabel(pt.monthIdx)} 中位${metricName} ${fmtPriceMetric(pointMedian(pt), metric)} ${isUnit ? "萬每坪" : "萬"}，共 ${pt.count} 筆，範圍 ${fmtPriceMetric(pointMin(pt), metric)} 至 ${fmtPriceMetric(pointMax(pt), metric)} ${isUnit ? "萬每坪" : "萬"}`}
                        style={{ cursor: "pointer", outline: "none" }}
                        /* 點按由 svg 層最近點邏輯處理（熱區重疊挑
                           最近）；不用 onFocus 開小卡：點按時 focus
                           先開、click 又被當再點一次關掉，小卡閃一下
                           就消失；鍵盤聚焦後 Enter／空白走 onKeyDown
                           同樣打得開。 */
                        onKeyDown={(e) => {
                          if (e.key !== "Enter" && e.key !== " ") return;
                          e.preventDefault();
                          setTip(
                            isTip
                              ? null
                              : { slug: row.project.slug, monthIdx: pt.monthIdx },
                          );
                        }}
                      >
                        <title>{`${row.project.name} ${monthLabel(pt.monthIdx)} 中位${metricName} ${fmtPriceMetric(pointMedian(pt), metric)} ${metricUnitText}・${pt.count} 筆`}</title>
                      </circle>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {tip && tipRow && tipPoint && (
          <>
            <div
              className="fixed inset-0 z-[60] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
              aria-hidden
              data-export-exclude=""
              onClick={() => setTip(null)}
            />
            <div
              role="status"
              data-floating-panel=""
              data-export-exclude=""
              className="glass-panel pop-enter tnum absolute z-[65] w-44 rounded-2xl px-3 py-2.5"
              style={{
                left: `clamp(92px, ${(xOf(tipPoint.monthIdx) / W) * 100}%, calc(100% - 92px))`,
                top: `${(yOf(pointMedian(tipPoint)) / H) * 100}%`,
                transform:
                  yOf(pointMedian(tipPoint)) / H < 0.38
                    ? "translate(-50%, 14px)"
                    : "translate(-50%, calc(-100% - 12px))",
              }}
            >
              <p className="flex items-center gap-1.5 text-[13px] font-bold leading-snug">
                <span
                  aria-hidden
                  className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: `var(--bldg-${tipRow.colorIndex})` }}
                />
                <span className="min-w-0 break-words">{tipRow.project.name}</span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                {monthLabel(tipPoint.monthIdx)}・{tipPoint.count} 筆
              </p>
              <p className="text-sm font-extrabold leading-snug">
                中位{metricName} {fmtPriceMetric(pointMedian(tipPoint), metric)} {metricUnitText}
              </p>
              <p className="text-xs leading-relaxed text-[var(--dim)]">
                範圍 {fmtPriceMetric(pointMin(tipPoint), metric)}–{fmtPriceMetric(pointMax(tipPoint), metric)} {metricUnitText}
              </p>
            </div>
          </>
        )}
      </div>
      {/* 圖例：色點＋名稱＋期間中位單價＋筆數，點按凸顯該線；
          社區多時限高捲動，捲動區匯出以目前可視範圍入圖。 */}
      <div
        className="price-legend-scroll mt-2"
        role="group"
        aria-label="走勢圖圖例，點按社區凸顯該線，再點恢復"
      >
        {rows.map((row) => {
          const isActive = effectiveHighlight === row.project.slug;
          const dimmed = effectiveHighlight != null && !isActive;
          return (
            // 整列點按凸顯該線（外層 div 點擊，名稱按鈕 click 冒泡；
            // 複製 icon 只複製不凸顯，v1.12.2）
            <div
              key={row.project.slug}
              onClick={() =>
                setHighlight(isActive ? null : row.project.slug)
              }
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left"
              style={{
                background: isActive ? "var(--surface2)" : undefined,
                opacity: dimmed ? 0.45 : 1,
              }}
            >
              <span
                aria-hidden
                className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: `var(--bldg-${row.colorIndex})` }}
              />
              <span className="flex min-w-0 flex-1 items-start gap-0.5">
                <button
                  type="button"
                  aria-pressed={isActive}
                  aria-label={
                    row.count > 0
                      ? `${row.project.name}，期間中位${metricName} ${fmtPriceMetric(rowMedian(row), metric)} ${isUnit ? "萬每坪" : "萬"}，共 ${row.count} 筆，點按${isActive ? "恢復全部線條" : "只凸顯這條線"}`
                      : `${row.project.name}，無符合成交，未畫線`
                  }
                  className="min-w-0 break-words text-left text-[13px] font-semibold leading-tight"
                >
                  {row.project.name}
                </button>
                <CopyProjectNameButton
                  name={row.project.name}
                  toast={toast}
                  compact
                />
              </span>
              {row.count > 0 ? (
                <span className="tnum shrink-0 whitespace-nowrap text-right text-[13px] leading-tight">
                  <strong className="font-extrabold">
                    {fmtPriceMetric(rowMedian(row), metric)} {metricUnitText}
                  </strong>
                  <span className="text-[var(--dim)]">・{row.count} 筆</span>
                  {row.count <= 2 && (
                    <span
                      className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 align-[1px] text-[11px] font-extrabold leading-none"
                      style={{
                        background: "var(--yellow-bg)",
                        color: "var(--yellow-tag)",
                      }}
                    >
                      ⚠ 筆數不足
                    </span>
                  )}
                </span>
              ) : (
                <span className="shrink-0 whitespace-nowrap text-xs text-[var(--dim)]">
                  無符合成交
                </span>
              )}
            </div>
          );
        })}
      </div>
      {(noDataRows.length > 0 || lowRows.length > 0) && (
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]" role="status">
          {noDataRows.length > 0 &&
            `${noDataRows.map((r) => r.project.name).join("、")} 無符合成交，未畫線。`}
          {lowRows.length > 0 &&
            `${lowRows.map((r) => r.project.name).join("、")} 僅 1–2 筆，筆數不足僅供參考。`}
        </p>
      )}
      <p className="mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
        虛線＝中間無成交・空心點＝該月 1–2 筆・點圖例凸顯
      </p>
      {rows.reduce((sum, r) => sum + r.basisChangedCount, 0) > 0 && (
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--yellow-tag)" }} role="status">
          ⚠ 口徑變更{" "}
          {rows.reduce((sum, r) => sum + r.basisChangedCount, 0)}{" "}
          戶：最新一筆與前筆單價口徑不同（如前筆扣車位→最新含車位未拆），單價不可直接比，總價不受影響{isUnit ? "" : "，本圖總價可直接比"}
        </p>
      )}
    </section>
  );
}

const PriceCompare = memo(function PriceCompare({
  ordered,
  cityOptions,
  lifeCircleColorIndex,
  prefsLoaded,
  savedSelection,
  fallbackSelection,
  savedSelectionOpen,
  savedCity,
  savedDistrict,
  savedLifeCircle,
  savedBuilder,
  savedType,
  savedLayout,
  savedQuery,
  savedTrade,
  savedWindow,
  savedFromYear,
  savedTableSort,
  savedPriceRange,
  savedUnitThreshold,
  savedTotalThreshold,
  favorites,
  onToggleFavorite,
  filterBar,
  toast,
  onOpen,
}: {
  ordered: HomeProject[];
  cityOptions: FilterOption[];
  lifeCircleColorIndex: Map<string, number>;
  /** 我的最愛 slug 陣列（Home 持有，與社區列表同一份）。 */
  favorites: string[];
  onToggleFavorite: (slug: string) => void;
  /** 首頁資料（含伺服器偏好）是否已載入：首次帶入獲利率勾選前
   *  須確認房價頁真的無偏好，不覆寫尚未載入的既有偏好。 */
  prefsLoaded: boolean;
  /** 房價頁勾選伺服器偏好；null＝未存過或資料未載入。 */
  savedSelection: string[] | null;
  /** 獲利率頁目前勾選：房價頁首次無偏好時帶入當起始值。 */
  fallbackSelection: string[] | null;
  savedSelectionOpen: boolean | null;
  savedCity: string[] | null;
  savedDistrict: string[] | null;
  savedLifeCircle: string[] | null;
  savedBuilder: string[] | null;
  savedType: string[] | null;
  savedLayout: string[] | null;
  savedQuery: string | null;
  savedTrade: "all" | "has" | "none" | null;
  savedWindow: CompareSellWindow | null;
  savedFromYear: CompareBuyWindow | null;
  /** 比較表排序還原值；null＝未存過或資料未載入（預設中位單價由大到小）。 */
  savedTableSort: CompareTableSort[] | null;
  /** 總價／單價區間還原值；null＝未存過、已回預設或資料未載入。 */
  savedPriceRange: TxPriceRange | null;
  /** 單價門檻統計還原值（萬/坪）；null＝未存過、已關閉或資料未載入。 */
  savedUnitThreshold: number | null;
  /** 總價門檻統計還原值（萬）；與單價門檻分開保存、同時顯示。 */
  savedTotalThreshold: number | null;
  /** 置頂搜尋卡縮起控制（Home 持有、四 tab 共用，轉交 HomeFilterCard）。 */
  filterBar: HomeFilterBarControl;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
}) {
  const queryClient = useQueryClient();
  /* 與獲利率比較共用同一份成交明細查詢（同一口徑、同一快取），
     切 tab 不重抓、不閃動。 */
  const compare = useQuery({
    queryKey: ["profit-compare"],
    queryFn: () => api.getProfitCompare({}),
    staleTime: 60_000,
    // v1.12.41：拿掉 60 秒閒置輪詢（整頁重繪像重整）；背景匯入
    // 完成時首頁社區簽名變動會連動失效本查詢，回前景／切 tab
    // 同步與手動重新整理也涵蓋。focus／重連不自動重抓。
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const savePricePref = useCallback(
    (key: string, value: unknown, errorText: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {
        toast("error", errorText);
      });
    },
    [queryClient, toast],
  );

  /* 勾選：session 優先、次房價頁伺服器偏好；都沒有（第一次）先
     帶入獲利率頁目前勾選當起始值並存為房價頁偏好，之後各自
     獨立不回寫；獲利率也未勾選過（預設全選）則同樣預設全選、
     不存死清單，新社區之後也會自動列入。 */
  const selectionTouchedRef = useRef(readViewState().priceSelection != null);
  const seededRef = useRef(false);
  const [storedSelection, setStoredSelection] = useState<string[] | null>(
    () =>
      readViewState().priceSelection ?? savedSelection ?? fallbackSelection,
  );
  useEffect(() => {
    if (!selectionTouchedRef.current && savedSelection != null)
      setStoredSelection(savedSelection);
  }, [savedSelection]);
  const selectedRef = useRef<string[]>([]);
  const removedSelectionRef = useRef<Set<string>>(new Set());
  const saveSelection = useCallback(
    (next: string[]) => {
      selectionTouchedRef.current = true;
      for (const slug of selectedRef.current)
        if (!next.includes(slug)) removedSelectionRef.current.add(slug);
      for (const slug of next) removedSelectionRef.current.delete(slug);
      setStoredSelection(next);
      updateViewState({ priceSelection: next });
      savePricePref(HOME_PRICE_KEY, next, "勾選保存失敗，下次開啟可能未還原");
    },
    [savePricePref],
  );
  useEffect(() => {
    if (
      prefsLoaded &&
      !seededRef.current &&
      !selectionTouchedRef.current &&
      savedSelection == null &&
      fallbackSelection != null
    ) {
      seededRef.current = true;
      saveSelection(fallbackSelection);
    }
  }, [prefsLoaded, savedSelection, fallbackSelection, saveSelection]);
  const selected = useMemo(() => {
    const existing = new Set(ordered.map((p) => p.slug));
    return storedSelection == null
      ? ordered.map((p) => p.slug)
      : storedSelection.filter((s) => existing.has(s));
  }, [ordered, storedSelection]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  selectedRef.current = selected;
  const toggle = (slug: string) =>
    saveSelection(
      selectedSet.has(slug)
        ? selected.filter((s) => s !== slug)
        : [...selected, slug],
    );

  /* 選項即時對帳（小工具設計 Skill v1.63.0 通則）：資料更新時
     既有選項跟著更新，不拿舊偏好快照擋新選項。新社區在同一
     session 首次出現（匯入完成、首頁資料局部更新）自動加入
     勾選；伺服器偏好被首次匯入自動加入的新 slug 也合併進來。
     使用者手動取消過的 slug 記在 removedSelectionRef，更新或
     偏好重抓都不重新加回；消失的 slug 由 selected 過濾清理。 */
  const knownSlugsRef = useRef<Set<string> | null>(null);
  const saveSelectionRef = useRef(saveSelection);
  saveSelectionRef.current = saveSelection;
  useEffect(() => {
    const slugs = ordered.map((p) => p.slug);
    if (knownSlugsRef.current == null) {
      if (slugs.length > 0) knownSlugsRef.current = new Set(slugs);
      return;
    }
    const fresh = slugs.filter((slug) => !knownSlugsRef.current?.has(slug));
    for (const slug of fresh) knownSlugsRef.current.add(slug);
    if (fresh.length === 0 || storedSelection == null) return;
    const additions = fresh.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([
        ...storedSelection.filter((slug) => slugs.includes(slug)),
        ...additions,
      ]);
  }, [ordered, storedSelection]);
  useEffect(() => {
    if (savedSelection == null || storedSelection == null) return;
    const additions = savedSelection.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug) &&
        ordered.some((p) => p.slug === slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([...storedSelection, ...additions]);
  }, [savedSelection, storedSelection, ordered]);

  /* 社區選擇收合盒（比照獲利率頁）：展開狀態存獨立偏好；未存過時
     已有勾選偏好預設收合、首次預設展開（首次帶入獲利率勾選不
     立刻收合，讓使用者先看得到帶入了哪些）。 */
  const selectionOpenTouchedRef = useRef(false);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(
    () =>
      savedSelectionOpen ??
      (savedSelection == null && readViewState().priceSelection == null),
  );
  useEffect(() => {
    if (selectionOpenTouchedRef.current) return;
    if (savedSelectionOpen != null) setSelectionOpen(savedSelectionOpen);
    else if (savedSelection != null && !seededRef.current)
      setSelectionOpen(false);
  }, [savedSelectionOpen, savedSelection]);
  const toggleSelectionOpen = () => {
    selectionOpenTouchedRef.current = true;
    const next = !selectionOpen;
    setSelectionOpen(next);
    savePricePref(
      HOME_PRICE_SELECTION_OPEN_KEY,
      next,
      "社區選擇展開狀態保存失敗，下次開啟可能未還原",
    );
  };

  /* 時間條件（成交時間＋成交年份，AND）：房價頁獨立偏好，
     預設全部＋全部年份（看完整走勢，不預設截斷）。 */
  const [windowFilter, setWindowState] = useRestoredState<CompareSellWindow>(
    normalizeCompareSellWindow(readViewState().priceWindow) ??
      savedWindow ??
      "all",
    savedWindow,
    normalizeCompareSellWindow(readViewState().priceWindow) != null,
  );
  const setWindowFilter = (v: CompareSellWindow) => {
    setWindowState(v);
    updateViewState({ priceWindow: v });
    savePricePref(HOME_PRICE_WINDOW_KEY, v, "成交時間保存失敗，下次開啟可能未還原");
  };
  const [fromYear, setFromYearState] = useRestoredState<CompareBuyWindow>(
    readViewState().priceFromYear ?? savedFromYear ?? "all",
    savedFromYear,
    readViewState().priceFromYear != null,
  );
  const setFromYear = (v: CompareBuyWindow) => {
    setFromYearState(v);
    updateViewState({ priceFromYear: v });
    savePricePref(
      HOME_PRICE_FROM_YEAR_KEY,
      v,
      "成交年份保存失敗，下次開啟可能未還原",
    );
  };
  const timeWindowActive = windowFilter !== "all" || fromYear !== "all";

  /* 總價／單價區間（v1.31.0，比照成交明細 PriceRangeFilter）：
     房價頁獨立偏好、session＋伺服器保存；未套用草稿本頁持有
     一份。套用值只存真的縮小區間的界線（回預設存 null）。 */
  const sessionPriceRange = readViewState().priceRange;
  const [priceRange, setPriceRangeState] =
    useRestoredState<TxPriceRange | null>(
      sessionPriceRange !== undefined
        ? normalizeTxPriceRange(sessionPriceRange)
        : (savedPriceRange ?? null),
      savedPriceRange,
      sessionPriceRange !== undefined,
    );
  const setPriceRange = (v: TxPriceRange | null) => {
    setPriceRangeState(v);
    updateViewState({ priceRange: v });
    savePricePref(
      HOME_PRICE_RANGE_KEY,
      v,
      "價格區間保存失敗，下次開啟可能未還原",
    );
  };
  const priceDraftStoreRef = useRef<PriceDraftStore | null>(null);
  if (priceDraftStoreRef.current == null)
    priceDraftStoreRef.current = createPriceDraftStore();
  const priceDraftStore = priceDraftStoreRef.current;

  /* 門檻統計（v1.32.0 單價；v1.36.0 每戶最新一筆；v1.38.0
     加總價門檻、兩者同時可設分別顯示）：填門檻 X 只算各社區
     最新一筆單價／總價 ≥ X 的符合戶數／總戶數占比，比較表
     占比欄同時列兩種門檻占比；不動走勢圖、排名、中位數、
     房型與最高／最低，價格區間過濾保留、互不影響（分母為
     時間與房型條件內計入成交，不套價格區間）。單價／總價
     門檻偏好分開保存（session＋伺服器），null＝該門檻關閉；
     輸入草稿本頁持有，按套用才生效，清空套用＝關閉該門檻。 */
  const sessionUnitThreshold = readViewState().priceUnitThreshold;
  const [unitThreshold, setUnitThresholdState] =
    useRestoredState<number | null>(
      sessionUnitThreshold !== undefined
        ? normalizeUnitThreshold(sessionUnitThreshold)
        : (savedUnitThreshold ?? null),
      savedUnitThreshold,
      sessionUnitThreshold !== undefined,
    );
  const setUnitThreshold = (v: number | null) => {
    setUnitThresholdState(v);
    updateViewState({ priceUnitThreshold: v });
    savePricePref(
      HOME_PRICE_THRESHOLD_KEY,
      v,
      "單價門檻保存失敗，下次開啟可能未還原",
    );
  };
  const sessionTotalThreshold = readViewState().priceTotalThreshold;
  const [totalThreshold, setTotalThresholdState] =
    useRestoredState<number | null>(
      sessionTotalThreshold !== undefined
        ? normalizeUnitThreshold(sessionTotalThreshold)
        : (savedTotalThreshold ?? null),
      savedTotalThreshold,
      sessionTotalThreshold !== undefined,
    );
  const setTotalThreshold = (v: number | null) => {
    setTotalThresholdState(v);
    updateViewState({ priceTotalThreshold: v });
    savePricePref(
      HOME_PRICE_TOTAL_THRESHOLD_KEY,
      v,
      "總價門檻保存失敗，下次開啟可能未還原",
    );
  };
  const anyThreshold = unitThreshold != null || totalThreshold != null;
  const [thresholdDraft, setThresholdDraft] = useState<string | null>(null);
  const [totalThresholdDraft, setTotalThresholdDraft] =
    useState<string | null>(null);
  const thresholdInputRef = useRef<HTMLInputElement | null>(null);
  const totalThresholdInputRef = useRef<HTMLInputElement | null>(null);
  const thresholdText =
    thresholdDraft ??
    (unitThreshold != null ? priceInputText(unitThreshold) : "");
  const totalThresholdText =
    totalThresholdDraft ??
    (totalThreshold != null ? priceInputText(totalThreshold) : "");
  const parseThreshold = (text: string): number | null | "invalid" => {
    const raw = text.trim().replace(/,/g, "");
    if (raw === "") return null;
    if (!/^\d+(\.\d+)?$/.test(raw)) return "invalid";
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : "invalid";
  };
  const thresholdParsed = parseThreshold(thresholdText);
  const totalThresholdParsed = parseThreshold(totalThresholdText);
  const thresholdDirty =
    (thresholdParsed !== "invalid" && thresholdParsed !== unitThreshold) ||
    (totalThresholdParsed !== "invalid" &&
      totalThresholdParsed !== totalThreshold);
  const applyThreshold = () => {
    if (thresholdParsed === "invalid" || totalThresholdParsed === "invalid")
      return;
    if (!thresholdDirty) return;
    setThresholdDraft(null);
    setTotalThresholdDraft(null);
    if (thresholdParsed !== unitThreshold) setUnitThreshold(thresholdParsed);
    if (totalThresholdParsed !== totalThreshold)
      setTotalThreshold(totalThresholdParsed);
  };

  /* 房型多選（v1.37.0 使用者要求）：1房／2房／3房／4房以上
     （現有房型分類 LAYOUT_CATEGORIES，4房以上含 4 房以上；
     格局未顯示有計入成交時另列一項，全選才等於全部）。
     未選＝全部房型，與縣市等其他多選同語意；交易層過濾，
     與成交時間／年份 AND，價格區間與門檻統計在房型範圍內
     再取每戶最新一筆（口徑不變）。房價頁獨立偏好、session＋
     伺服器保存，清除按鈕回全部。 */
  const [layoutFilter, setLayoutState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceLayout) ?? savedLayout ?? [],
    savedLayout,
    readViewState().priceLayout != null,
  );
  const setLayoutFilter = (v: string[]) => {
    setLayoutState(v);
    updateViewState({ priceLayout: v });
    savePricePref(
      HOME_PRICE_LAYOUT_KEY,
      v,
      "房型過濾保存失敗，下次開啟可能未還原",
    );
  };

  /* 比較表排序（v1.12.16，與獲利率表共用 template、各記各的）：
     點表頭排序、再點切換升降，存 session＋伺服器偏好；只改
     比較表列順序，排名／走勢圖／房型單價維持中位單價排名。 */
  const [tableSort, setTableSortState] = useRestoredState<CompareTableSort[]>(
    normalizeCompareTableSort(readViewState().priceTableSort, [
      "name",
      "median",
      "totalMedian",
      "recentChange",
      "matchRatio",
      "count",
    ]) ??
      savedTableSort ?? [{ key: "median", dir: "desc" }],
    savedTableSort,
    readViewState().priceTableSort != null,
  );
  const setTableSort = (next: CompareTableSort[]) => {
    setTableSortState(next);
    updateViewState({ priceTableSort: next });
    savePricePref(
      HOME_PRICE_TABLE_SORT_KEY,
      next,
      "比較表排序保存失敗，下次開啟可能未還原",
    );
  };
  const onTableSort = (key: string) =>
    setTableSort(nextCompareTableSort(tableSort, key));

  /* 各社區計入成交（未套時間條件）：房價比較全部功能唯一資料
     來源——走勢圖、排名、比較表、房型表、最高／最低卡、勾選列
     筆數、有成交判定、年份下拉筆數都只用這份 eligible。特殊
     交易（含親友等特殊關係、店面/一樓、透天、事務所，isSpecial
     判定）在此一律排除、不提供開關、不受社區頁「刪除特殊交易」
     toggle 影響；另排除疑重複、解約與無單價，排除筆數分項計數
     供走勢圖 ⓘ 註明。 */
  const baseRowsBySlug = useMemo(() => {
    const txsBySlug = new Map(
      (compare.data?.projects ?? []).map((p) => [p.slug, p.transactions]),
    );
    const map = new Map<string, PriceBaseRow>();
    ordered.forEach((project, index) => {
      const txs: Tx[] = (txsBySlug.get(project.slug) ?? []).map((t) => ({
        ...t,
        totalFloors: null,
        halls: null,
        baths: null,
        landPing: null,
      }));
      const excluded: PriceExcluded = {
        duplicate: 0,
        cancelled: 0,
        special: 0,
        noUnitPrice: 0,
        badDate: 0,
      };
      const eligible: PriceTxItem[] = [];
      for (const t of txs) {
        // 計入判定與捷運地圖金額範圍共用 classifyPriceTx 同一口徑。
        const { excluded: reason, ms } = classifyPriceTx(t);
        if (reason != null || ms == null || t.unitPriceWan == null) {
          if (reason != null) excluded[reason] += 1;
          continue;
        }
        const d = new Date(ms);
        eligible.push({
          tx: t,
          ms,
          monthIdx: monthIdxOf(d.getUTCFullYear(), d.getUTCMonth() + 1),
          unitPrice: t.unitPriceWan,
          totalPrice: t.totalPriceWan,
          layout: soldLayoutLabel(t, project.slug) ?? "格局未顯示",
        });
      }
      eligible.sort((a, b) => a.ms - b.ms || a.tx.id - b.tx.id);
      /* 單價口徑變更（v1.36.0）：每筆與同戶前一筆計入成交比
         口徑，不同者登記，最新一筆命中時各可見處加註。 */
      const basisChangeByTxId = new Map<
        number,
        { from: UnitPriceBasis; to: UnitPriceBasis }
      >();
      const prevByUnit = new Map<string, PriceTxItem>();
      for (const item of eligible) {
        const key = txUnitKey(item.tx);
        const prev = prevByUnit.get(key);
        if (prev) {
          const from = unitPriceBasis(prev.tx);
          const to = unitPriceBasis(item.tx);
          if (from !== to) basisChangeByTxId.set(item.tx.id, { from, to });
        }
        prevByUnit.set(key, item);
      }
      map.set(project.slug, {
        project,
        structure: resolveStructure(project.data as unknown as ProjInfo, [], txs),
        colorIndex: index % 9,
        eligible,
        excluded,
        basisChangeByTxId,
      });
    });
    return map;
  }, [compare.data, ordered]);

  /* 房型生效值（v1.37.0）：固定 1房／2房／3房／4房(含以上)，
     格局未顯示在全部社區計入成交中存在才列（與各房型單價表
     同分類；全選含未顯示才等於全部，不靜默丟掉未顯示成交）。
     已選不在分類內的舊值不生效；一個都沒生效＝全部房型，
     與縣市等其他多選同語意。 */
  const hasUnknownLayout = useMemo(
    () =>
      [...baseRowsBySlug.values()].some((base) =>
        base.eligible.some((item) => item.layout === "格局未顯示"),
      ),
    [baseRowsBySlug],
  );
  const layoutValues: string[] = [
    ...LAYOUT_CATEGORIES,
    ...(hasUnknownLayout ? ["格局未顯示"] : []),
  ];
  const activeLayouts = layoutValues.filter((v) =>
    layoutFilter.includes(v),
  );
  const activeLayoutKey = activeLayouts.join("\u0000");
  const layoutActive = activeLayouts.length > 0;
  const matchesLayout = (item: PriceTxItem) =>
    !layoutActive || activeLayouts.includes(item.layout);

  /* 時間＋房型條件套用後各社區統計（價格區間再套一層，見下方
     rowsBySlug）：走勢圖、排名、比較表、房型單價與總價、最高／最低卡
     與勾選列筆數共用同一口徑。房型在此交易層過濾（不移除
     社區，無符合房型成交顯示無符合成交）；baseCount 保留全部
     房型計入筆數，區分尚無成交。近期變化以今天為界最近 6 個月
     vs 前 6 個月（曆月制），在條件內的成交上算。 */
  const timeRowsBySlug = useMemo(() => {
    const now = new Date();
    const windowBounds = sellWindowBoundsMs(windowFilter);
    const fromYearMs =
      fromYear === "all"
        ? null
        : Date.UTC(compareBuyWindowYear(fromYear) ?? 0, 0, 1);
    const nowMonthIdx = monthIdxOf(now.getFullYear(), now.getMonth() + 1);
    const map = new Map<string, PriceRow>();
    for (const [slug, base] of baseRowsBySlug) {
      const items = base.eligible.filter(
        (item) =>
          (windowBounds.fromMs == null || item.ms >= windowBounds.fromMs) &&
          (windowBounds.toMs == null || item.ms < windowBounds.toMs) &&
          (fromYearMs == null || item.ms >= fromYearMs) &&
          (activeLayoutKey === "" ||
            activeLayoutKey.split("\u0000").includes(item.layout)),
      );
      map.set(slug, buildPriceRow(base, items, nowMonthIdx));
    }
    return map;
  }, [baseRowsBySlug, windowFilter, fromYear, activeLayoutKey]);

  /* 搜尋／縣市／行政區／生活圈／建商／成交過濾：與獲利率頁同
     互動、獨立偏好，同時套勾選清單與下方結果；篩選外已選暫不
     列入、勾選保留，清除篩選即回來。 */
  const [query, setQueryState] = useRestoredState<string>(
    (readViewState().priceQuery ?? savedQuery ?? "").trim(),
    savedQuery,
    readViewState().priceQuery != null,
  );
  const querySaveTimerRef = useRef<number | null>(null);
  const pendingQueryRef = useRef<string | null>(null);
  const flushQuerySave = useCallback(() => {
    if (querySaveTimerRef.current != null) {
      window.clearTimeout(querySaveTimerRef.current);
      querySaveTimerRef.current = null;
    }
    const pending = pendingQueryRef.current;
    if (pending == null) return;
    pendingQueryRef.current = null;
    savePricePref(
      HOME_PRICE_QUERY_KEY,
      pending,
      "搜尋保存失敗，下次開啟可能未還原",
    );
  }, [savePricePref]);
  useEffect(() => flushQuerySave, [flushQuerySave]);
  const setQuery = (v: string) => {
    setQueryState(v);
    updateViewState({ priceQuery: v });
    pendingQueryRef.current = v.trim();
    if (querySaveTimerRef.current != null)
      window.clearTimeout(querySaveTimerRef.current);
    querySaveTimerRef.current = window.setTimeout(flushQuerySave, 600);
  };
  const [cityFilter, setCityState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceCity) ?? savedCity ?? [],
    savedCity,
    readViewState().priceCity != null,
  );
  const setCityFilter = (v: string[]) => {
    setCityState(v);
    updateViewState({ priceCity: v });
    savePricePref(HOME_PRICE_CITY_KEY, v, "縣市過濾保存失敗，下次開啟可能未還原");
  };
  const activeCities = cityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  const [districtFilter, setDistrictState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceDistrict) ??
      savedDistrict ??
      [],
    savedDistrict,
    readViewState().priceDistrict != null,
  );
  const setDistrictFilter = (v: string[]) => {
    setDistrictState(v);
    updateViewState({ priceDistrict: v });
    savePricePref(
      HOME_PRICE_DISTRICT_KEY,
      v,
      "行政區過濾保存失敗，下次開啟可能未還原",
    );
  };
  const districtScoped = ordered.filter((p) => matchesCity(p, activeCities));
  const districtOptions = districtOptionsFor(
    districtScoped,
    activeCities.length !== 1,
  );
  const activeDistricts = districtOptions
    .map((o) => o.value)
    .filter((v) => districtFilter.includes(v));
  const activeDistrictKey = activeDistricts.join("\u0000");
  const [lifeCircleFilter, setLifeCircleState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceLifeCircle) ??
      savedLifeCircle ??
      [],
    savedLifeCircle,
    readViewState().priceLifeCircle != null,
  );
  const setLifeCircleFilter = (v: string[]) => {
    setLifeCircleState(v);
    updateViewState({ priceLifeCircle: v });
    savePricePref(
      HOME_PRICE_LIFE_CIRCLE_KEY,
      v,
      "生活圈過濾保存失敗，下次開啟可能未還原",
    );
  };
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
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  const [builderFilter, setBuilderState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceBuilder) ??
      savedBuilder ??
      [],
    savedBuilder,
    readViewState().priceBuilder != null,
  );
  const setBuilderFilter = (v: string[]) => {
    setBuilderState(v);
    updateViewState({ priceBuilder: v });
    savePricePref(
      HOME_PRICE_BUILDER_KEY,
      v,
      "建商過濾保存失敗，下次開啟可能未還原",
    );
  };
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
  /* 類型過濾多選（預售屋／成屋等實際類型）：選項依縣市／行政區／
     生活圈／建商範圍縮小，已選不在範圍內保留偏好不套用。 */
  const [typeFilter, setTypeState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().priceType) ?? savedType ?? [],
    savedType,
    readViewState().priceType != null,
  );
  const setTypeFilter = (v: string[]) => {
    setTypeState(v);
    updateViewState({ priceType: v });
    savePricePref(
      HOME_PRICE_TYPE_KEY,
      v,
      "類型過濾保存失敗，下次開啟可能未還原",
    );
  };
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  const [tradeFilter, setTradeState] = useRestoredState<"all" | "has" | "none">(
    readViewState().priceTrade ?? savedTrade ?? "all",
    savedTrade,
    readViewState().priceTrade != null,
  );
  const setTradeFilter = (v: "all" | "has" | "none") => {
    setTradeState(v);
    updateViewState({ priceTrade: v });
    savePricePref(HOME_PRICE_TRADE_KEY, v, "成交過濾保存失敗，下次開啟可能未還原");
  };
  const tradeReady = !compare.isPending && !compare.isError;
  /* 勾選社區完全無成交（未套時間條件前 baseCount 全 0）：成交
     時間／年份篩選選項不顯示，只顯示說明（與獲利率比較同口徑）；
     有成交但時間條件篩到 0 筆時選項保留，改得回來。 */
  const selectedHasNoTrade =
    tradeReady &&
    selected.length > 0 &&
    selected.every(
      (slug) => (baseRowsBySlug.get(slug)?.eligible.length ?? 0) === 0,
    );
  const matchesScope = (p: HomeProject) => {
    if (!matchesCity(p, activeCities)) return false;
    if (!matchesDistrict(p, activeDistricts)) return false;
    if (!matchesLifeCircle(p, activeLifeCircles)) return false;
    if (!matchesBuilder(p, activeBuilders)) return false;
    if (!matchesType(p, activeTypes)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleValueOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
      .toLowerCase()
      .includes(q);
  };
  const scoped = ordered.filter(matchesScope);

  /* 房型選項筆數（v1.37.0）：目前範圍（符合搜尋／縣市等篩選
     且已勾選社區，與價格預設極值同一範圍）計入成交筆數，
     未套時間／價格／房型本身；按鈕全部房型帶總筆數。 */
  const layoutOptions: FilterOption[] = layoutValues.map((value) => ({
    value,
    label: displayLayoutLabel(value),
    searchText:
      value === "4房(含以上)" ? "4房(含以上) 4房以上" : value,
    count: scoped
      .filter((proj) => selectedSet.has(proj.slug))
      .reduce(
        (sum, proj) =>
          sum +
          (baseRowsBySlug
            .get(proj.slug)
            ?.eligible.filter((item) => item.layout === value).length ?? 0),
        0,
      ),
  }));
  const allLayoutCount = layoutOptions.reduce(
    (sum, o) => sum + o.count,
    0,
  );

  /* 價格區間預設極值（v1.31.0；v1.36.0 改每戶最新一筆）：
     目前範圍＝符合搜尋／縣市／行政區／生活圈／建商／類型且
     已勾選的社區，其每戶最新一筆非特殊交易（eligible 已排除
     特殊交易、解約、無單價）最低／最高，舊歷次極值不拉偏
     預設界線；不套時間條件（比照明細價格界線與日期過濾互不
     影響，切時間預設值不跳）、不套成交狀態（避免有／無成交
     互相回饋）、不套價格區間本身（避免循環縮小）。範圍或勾選
     改變時極值跟著目前範圍，已套用的絕對區間保留不動。 */
  const pricePoolKey = scoped
    .filter((proj) => selectedSet.has(proj.slug))
    .map((proj) => proj.slug)
    .join("\u0000");
  const priceBounds = useMemo<TxPriceBounds | null>(() => {
    if (!pricePoolKey) return null;
    const layouts =
      activeLayoutKey === "" ? null : activeLayoutKey.split("\u0000");
    const txs = pricePoolKey
      .split("\u0000")
      .flatMap((slug) =>
        latestPriceItemsPerHousehold(
          (baseRowsBySlug.get(slug)?.eligible ?? []).filter(
            (item) => layouts == null || layouts.includes(item.layout),
          ),
        ).map((item) => item.tx),
      );
    return txPriceBounds(txs);
    // pricePoolKey 代表目前範圍已勾選社區集合，避免 scoped 陣列
    // 身分每 render 變動重算極值與下方統計
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricePoolKey, baseRowsBySlug, activeLayoutKey]);
  /* 區間是否真的縮小目前範圍：界線在目前極值內才算生效（與
     明細同口徑）；目前範圍無計入成交時，已存區間仍算條件
     保留顯示、回預設值可清除。 */
  const priceFlags = priceBounds
    ? priceRangeActiveFlags(priceRange, priceBounds)
    : {
        total:
          priceRange != null &&
          (priceRange.totalMin != null || priceRange.totalMax != null),
        unit:
          priceRange != null &&
          (priceRange.unitMin != null || priceRange.unitMax != null),
        any: priceRange != null,
      };
  /* 最終統計＝時間條件後先取每戶最新一筆、再套價格區間
     （v1.36.0 使用者定版）：舊歷次不讓該戶入選也不重複計入，
     走勢、排名、比較表、房型、最高／最低、勾選列筆數與成交
     狀態計數全用這份同步；區間未生效時直接用時間統計（全部
     成交，走勢看完整歷史）不重算。符合占比分母為時間條件內
     每戶最新一筆戶數。baseCount 保留未套條件筆數，區分尚無
     成交／無符合成交。 */
  const rowsBySlug = useMemo(() => {
    if (!priceBounds || !priceRange || !priceFlags.any)
      return timeRowsBySlug;
    const now = new Date();
    const nowMonthIdx = monthIdxOf(now.getFullYear(), now.getMonth() + 1);
    const map = new Map<string, PriceRow>();
    for (const [slug, row] of timeRowsBySlug) {
      const base = baseRowsBySlug.get(slug);
      if (!base) continue;
      const latest = latestPriceItemsPerHousehold(row.items);
      const matched = latest.filter((item) =>
        matchesTxPriceRange(item.tx, priceRange, priceBounds),
      );
      map.set(slug, {
        ...buildPriceRow(base, matched, nowMonthIdx),
        priceBaseCount: latest.length,
        priceMatchCount: matched.length,
        matchRatio: latest.length > 0 ? matched.length / latest.length : null,
      });
    }
    return map;
    // priceFlags.any 由 priceRange＋priceBounds 衍生，兩者已在 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeRowsBySlug, baseRowsBySlug, priceRange, priceBounds]);
  /* 門檻統計（v1.32.0；v1.36.0 改每戶最新一筆；v1.38.0
     單價／總價門檻同時分別算）：時間與房型條件內先取每戶
     最新一筆非特殊交易，再算單價／總價 ≥ 各自門檻的符合
     戶數／總戶數占比，舊歷次高價不讓該戶入選、不重複計入；
     不套價格區間。門檻關閉時該表為空，兩者皆關占比欄回
     價格區間符合占比。 */
  const thresholdStatsFor = (
    metric: PriceMetric,
    threshold: number | null,
  ) => {
    const map = new Map<
      string,
      {
        count: number;
        base: number;
        households: number;
        ratio: number | null;
        basisChanged: number;
      }
    >();
    if (threshold == null) return map;
    for (const [slug, row] of timeRowsBySlug) {
      const latest = latestPriceItemsPerHousehold(row.items);
      const matched = latest.filter(
        (item) => priceMetricValue(item, metric) >= threshold - 1e-9,
      );
      const basisChangeByTxId =
        baseRowsBySlug.get(slug)?.basisChangeByTxId;
      map.set(slug, {
        count: matched.length,
        base: latest.length,
        households: matched.length,
        ratio: latest.length > 0 ? matched.length / latest.length : null,
        basisChanged: matched.filter((i) =>
          basisChangeByTxId?.has(i.tx.id),
        ).length,
      });
    }
    return map;
  };
  const unitThresholdStatsBySlug = useMemo(
    () => thresholdStatsFor("unit", unitThreshold),
    // thresholdStatsFor 讀 timeRowsBySlug／baseRowsBySlug，兩者已在 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timeRowsBySlug, unitThreshold, baseRowsBySlug],
  );
  const totalThresholdStatsBySlug = useMemo(
    () => thresholdStatsFor("total", totalThreshold),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timeRowsBySlug, totalThreshold, baseRowsBySlug],
  );
  const conditionActive =
    timeWindowActive || priceFlags.any || layoutActive;
  const hasTrade = (slug: string) => (rowsBySlug.get(slug)?.count ?? 0) > 0;
  const matchesTrade = (slug: string) =>
    !tradeReady ||
    tradeFilter === "all" ||
    (tradeFilter === "has") === hasTrade(slug);
  const filtering =
    query.trim().length > 0 ||
    activeCities.length > 0 ||
    activeDistricts.length > 0 ||
    activeLifeCircles.length > 0 ||
    activeBuilders.length > 0 ||
    activeTypes.length > 0 ||
    layoutActive ||
    tradeFilter !== "all" ||
    conditionActive;
  const hasTradeCount = scoped.filter((p) => hasTrade(p.slug)).length;
  const noTradeCount = scoped.length - hasTradeCount;
  const visible = scoped.filter((p) => matchesTrade(p.slug));
  const visibleSelectedCount = visible.filter((p) =>
    selectedSet.has(p.slug),
  ).length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;
  const clearFilters = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setTradeFilter("all");
    setWindowFilter("all");
    setFromYear("all");
    priceDraftStore.set(null);
    setPriceRange(null);
  };
  /* 上方清除鈕（v1.35.0）：房價 tab 過濾區塊全部選項回預設
     ——搜尋清空、六列篩選清空（全部，含房型）、成交狀態全部、成交時間
     與成交年份全部、總價／單價區間回預設極值（草稿一併清）、
     單價門檻統計關閉（草稿一併清）、社區勾選回預設全選；只動
     本 tab，其他 tab 與比較表排序（結果區）不動。偏好經各
     setter 同步 session＋伺服器。 */
  const resetFiltersToDefault = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setTradeFilter("all");
    setWindowFilter("all");
    setFromYear("all");
    priceDraftStore.set(null);
    setPriceRange(null);
    setThresholdDraft(null);
    setTotalThresholdDraft(null);
    setUnitThreshold(null);
    setTotalThreshold(null);
    saveSelection(ordered.map((p) => p.slug));
  };
  const allVisibleSelected =
    visible.length > 0 && visible.every((p) => selectedSet.has(p.slug));
  const selectVisible = () =>
    saveSelection([...new Set([...selected, ...visible.map((p) => p.slug)])]);
  const allSelected = ordered.length > 0 && selected.length >= ordered.length;
  const someSelected = selected.length > 0 && !allSelected;
  const toggleSelectAll = () =>
    saveSelection(allSelected ? [] : ordered.map((p) => p.slug));

  /* 比較結果＝符合目前全部篩選且已勾選，下方全部區塊同口徑。 */
  const resultRows = visible
    .filter((p) => selectedSet.has(p.slug))
    .map((p) => rowsBySlug.get(p.slug))
    .filter((r): r is PriceRow => r != null);
  /* 成交年份下拉選項（動態年份，比照買入時間）：依目前勾選／
     篩選到的社區實際成交年份決定範圍，筆數相同年份合併保留
     較晚邊界，目前已選年份即使被修剪也保留顯示；筆數看未套
     時間條件的計入成交。 */
  const fromYearOptions = useMemo<BuyWindowOption[]>(() => {
    const years = visible
      .filter((p) => selectedSet.has(p.slug))
      .flatMap(
        (p) =>
          baseRowsBySlug
            .get(p.slug)
            ?.eligible.filter(matchesLayout)
            .map((i) => new Date(i.ms).getUTCFullYear()) ?? [],
      );
    const countFrom = (y: number) => years.filter((yy) => yy >= y).length;
    const selectedYear = compareBuyWindowYear(fromYear);
    const yearOptions: BuyWindowOption[] = [];
    if (years.length > 0) {
      const startYear = Math.max(Math.min(...years));
      const endYear = Math.max(new Date().getFullYear(), Math.max(...years));
      for (let y = startYear; y <= endYear; y++) {
        if (y < endYear && countFrom(y) === countFrom(y + 1)) continue;
        yearOptions.push({ value: `from:${y}`, year: y, count: countFrom(y) });
      }
    }
    if (
      selectedYear != null &&
      !yearOptions.some((o) => o.year === selectedYear)
    ) {
      yearOptions.push({
        value: `from:${selectedYear}`,
        year: selectedYear,
        count: countFrom(selectedYear),
      });
      yearOptions.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    }
    return [{ value: "all", year: null, count: years.length }, ...yearOptions];
    // matchesLayout 由 activeLayoutKey 代表
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, selectedSet, baseRowsBySlug, fromYear, activeLayoutKey]);

  const ranked = resultRows
    .filter(
      (r): r is PriceRow & { median: number } => r.median != null,
    )
    .sort((a, b) => b.median - a.median);
  const noDataRows = resultRows.filter((r) => r.median == null);
  /* 單價排名列順序固定中位單價由高到低（名次正確），不跟
     比較表表頭排序走；比較表列順序才依目前表頭排序。 */
  const rankingRows = [...ranked, ...noDataRows];
  /* 比較表列順序依目前表頭排序（預設中位單價由大到小，與
     改版前一致）；缺值欄（無成交／近期變化筆數不足）排最後。 */
  const tableRows = sortCompareTableRows(
    [...ranked, ...noDataRows],
    tableSort,
    (r, key) =>
      key === "name"
        ? r.project.name
        : key === "recentChange"
          ? r.recentChangePct
          : key === "count"
            ? r.count
            : key === "totalMedian"
              ? r.totalMedian
              : key === "matchRatio"
                ? unitThreshold != null
                  ? (unitThresholdStatsBySlug.get(r.project.slug)?.ratio ??
                    null)
                  : totalThreshold != null
                    ? (totalThresholdStatsBySlug.get(r.project.slug)
                        ?.ratio ?? null)
                    : r.matchRatio
                : r.median,
  );
  const maxMedian = ranked.length
    ? Math.max(...ranked.map((r) => r.median))
    : 0;
  const excludedTotals = resultRows.reduce<PriceExcluded>(
    (acc, r) => ({
      duplicate: acc.duplicate + r.excluded.duplicate,
      cancelled: acc.cancelled + r.excluded.cancelled,
      special: acc.special + r.excluded.special,
      noUnitPrice: acc.noUnitPrice + r.excluded.noUnitPrice,
      badDate: acc.badDate + r.excluded.badDate,
    }),
    { duplicate: 0, cancelled: 0, special: 0, noUnitPrice: 0, badDate: 0 },
  );
  const excludedNote = [
    excludedTotals.cancelled > 0 && `排除解約 ${excludedTotals.cancelled} 筆`,
    excludedTotals.special > 0 &&
      `排除特殊交易（含店面/一樓、透天、事務所）${excludedTotals.special} 筆`,
    excludedTotals.noUnitPrice > 0 &&
      `排除無單價紀錄 ${excludedTotals.noUnitPrice} 筆`,
    excludedTotals.duplicate > 0 &&
      `排除疑重複 ${excludedTotals.duplicate} 筆`,
    excludedTotals.badDate > 0 &&
      `排除日期無法解析 ${excludedTotals.badDate} 筆`,
  ].filter((s): s is string => typeof s === "string");
  if (excludedNote.length === 0) excludedNote.push("目前列入社區無排除筆數");
  /* 目前條件內計入成交的單價口徑筆數（走勢／排名／比較表／
     房型／最高最低共用同一份）：聚合混含扣車位與含車位未拆時
     各區塊 ⓘ 明示筆數，不一律寫扣車位。 */
  const priceBasisCounts = unitPriceBasisCounts(
    resultRows.flatMap((r) => r.items.map((i) => i.tx)),
  );
  const priceBasisInfo = unitPriceBasisInfoItems(
    priceBasisCounts,
    "目前條件內",
  );

  const dot = communityDot;
  const lifeCircleTag = (p: HomeProject) =>
    lifeCircleTagFor(p, lifeCircleColorIndex);
  const lifeCircleLine = (p: HomeProject) =>
    lifeCircleLineFor(p, lifeCircleColorIndex);
  const lowCountBadge = (count: number) => lowCountBadgeFor(count, "筆成交");

  const layoutLabels = [...LAYOUT_CATEGORIES, "格局未顯示"].filter((label) =>
    ranked.some((r) => r.byLayout.some((l) => l.label === label)),
  );
  /* 房型欄寬：依最長數字估寬，再以手機一屏放得下為上限
     （總寬目標 22.4rem≈390pt 手機扣頁面內距：社區凍結欄＋
     房型欄＋末欄緩衝），房型越多欄越窄、數字以 metricFontSize
     流體縮字不截斷；寬螢幕表格撐滿 100% 欄寬等比放大。 */
  /* v1.12.41 使用者要求格內單價寫出「萬」：45.20萬/坪（單位小字）。
     欄寬改依含單位的最長字串估（主數字 12px＋單位 8px），不再硬塞
     一屏把字縮到溢位；房型欄多時短距離橫滑（社區欄凍結），與
     獲利率各房型價差同做法。價差格 signedWan 本就含「萬」。 */
  const layoutColRem = Math.min(
    4.8,
    Math.max(
      3.4,
      (Math.max(
        0,
        ...ranked.flatMap((r) =>
          r.byLayout.flatMap((c) => [
            estTextPx(fmt(c.median), 12) + estTextPx("萬/坪", 8),
            estTextPx(fmtPriceMetric(c.totalMedian, "total"), 12) +
              estTextPx("萬", 8),
            estTextPx(`${c.count} 筆`, 11),
          ]),
        ),
      ) +
        15) /
        16,
    ),
  );
  /* 單區塊截圖（v1.31.0 使用者要求，比照手遊營收）：單價排名
     與比較表各一顆截圖膠囊，只截該區塊、預覽加系統分享；
     圖內標題帶目前時間／價格條件，分享出去看得出是何種口徑。 */
  const rankingSectionRef = useRef<HTMLElement | null>(null);
  const tableSectionRef = useRef<HTMLElement | null>(null);
  const layoutSectionRef = useRef<HTMLElement | null>(null);
  const priceConditionText = [
    priceFlags.total &&
      priceRange &&
      `總價 ${priceInputText(priceRange.totalMin ?? priceBounds?.totalMin ?? 0)}–${priceInputText(priceRange.totalMax ?? priceBounds?.totalMax ?? 0)} 萬`,
    priceFlags.unit &&
      priceRange &&
      `單價 ${priceInputText(priceRange.unitMin ?? priceBounds?.unitMin ?? 0)}–${priceInputText(priceRange.unitMax ?? priceBounds?.unitMax ?? 0)} 萬/坪`,
    priceFlags.any && "每戶最新一筆",
  ]
    .filter(Boolean)
    .join("・");
  const layoutConditionText = layoutActive
    ? `房型：${activeLayouts.map(displayLayoutLabel).join("、")}`
    : "";
  const screenshotConditionText = `成交時間：${priceWindowLabel(windowFilter)}・成交年份：${priceFromYearLabel(fromYear)}${layoutConditionText ? `・${layoutConditionText}` : ""}${priceConditionText ? `・${priceConditionText}` : ""}`;
  /* 比較表截圖標題另帶門檻條件（門檻只影響比較表占比欄，
     排名／房型截圖不帶，避免誤讀成門檻套用到中位排名）。 */
  const thresholdConditionText = [
    unitThreshold != null &&
      `單價≥${priceInputText(unitThreshold)}萬/坪`,
    totalThreshold != null &&
      `總價≥${priceInputText(totalThreshold)}萬`,
  ]
    .filter(Boolean)
    .join("・");
  const tableScreenshotConditionText = thresholdConditionText
    ? `${screenshotConditionText}・門檻統計：每戶最新一筆${thresholdConditionText}`
    : screenshotConditionText;

  /* 比較表平均展開（中位為主、平均與範圍收起，比照獲利率頁）。 */
  const [expandedAvgSlugs, setExpandedAvgSlugs] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleExpandedAvg = (slug: string) =>
    setExpandedAvgSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });

  /* 最高／最低成交（v1.38.0 單價與總價各一組同時列）：目前
     勾選＋篩選＋時間／房型／價格條件內全部成交選出，同價
     取成交日較新者；每卡同時列該筆單價與總價。 */
  const extremeItems = resultRows.flatMap((row) =>
    row.items.map((item) => ({ row, item })),
  );
  const extremeFor = (kind: "highest" | "lowest", metric: PriceMetric) =>
    extremeItems.length
      ? [...extremeItems].sort((a, b) =>
          kind === "highest"
            ? priceMetricValue(b.item, metric) -
                priceMetricValue(a.item, metric) || b.item.ms - a.item.ms
            : priceMetricValue(a.item, metric) -
                priceMetricValue(b.item, metric) || b.item.ms - a.item.ms,
        )[0]
      : undefined;
  const extremeCard = (
    kind: "highest" | "lowest",
    metric: PriceMetric,
    entry: { row: PriceRow; item: PriceTxItem } | undefined,
  ) => {
    if (!entry) return null;
    const { row, item } = entry;
    const metricName = priceMetricLabel(metric);
    const title = `${metricName}${kind === "highest" ? "最高" : "最低"}成交`;
    return (
      <section
        aria-label={title}
        className="rounded-2xl bg-[var(--surface)] px-4 py-4"
      >
        {sectionHead(
          title,
          <InfoPopover label={title}>
            <InfoBlock
              title="怎麼選"
              items={[
                "在目前勾選、篩選與時間／房型／價格條件內的成交中選出",
                "價格區間生效時只看每戶最新一筆，舊歷次極值不入選",
                kind === "highest"
                  ? `${metricName}最高的一筆成交`
                  : `${metricName}最低的一筆成交`,
                `同${metricName}取成交日較新者`,
                "卡片同時列該筆單價（萬/坪）與總價（萬）",
                "排除解約與無單價，特殊交易（含親友等特殊關係、店面/一樓、透天、事務所）一律排除",
                `本筆單價口徑：${UNIT_PRICE_BASIS_LABEL[unitPriceBasis(item.tx)]}`,
                "與同戶前一筆口徑不同時卡片下方加註口徑變更，單價不可直接比、總價不受影響",
                ...priceBasisInfo,
                "點卡片進該社區銷售表該格並彈出該筆明細",
              ]}
            />
          </InfoPopover>,
        )}
        {/* 整卡點按進銷售表（外層 div 點擊，名稱按鈕 click 冒泡；
            複製 icon 只複製不進頁，v1.12.2） */}
        <div
          onClick={() =>
            onOpen(row.project.slug, {
              building: item.tx.building,
              unit: item.tx.unit,
              floor: item.tx.floor,
              txId: item.tx.id,
            })
          }
          className="tnum mt-2 flex w-full cursor-pointer items-center gap-3 text-left"
          style={{ containerType: "inline-size" }}
        >
          <span
            aria-hidden
            className="export-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
            style={
              kind === "highest"
                ? { background: "var(--badge-bg)", color: "#ffffff" }
                : { background: "var(--accent)", color: "#ffffff" }
            }
          >
            {kind === "highest" ? (
              <CrownIcon size={17} />
            ) : (
              <span className="text-sm font-extrabold leading-none">↓</span>
            )}
          </span>
          <span className="min-w-0 flex-1 overflow-hidden">
            {/* 標題一列不拆字：社區名流體縮字，右欄單價不擠壓 */}
            <span className="flex min-w-0 items-center gap-1.5 leading-snug">
              {dot(row.colorIndex)}
              <button
                type="button"
                aria-label={`查看${row.project.name}銷售表${unitText(row.structure, item.tx.building, item.tx.unit, item.tx.floor, true)}（${title}該筆明細，單價 ${fmt(item.unitPrice)} ${unitPriceLabel(item.tx)}，總價 ${fmtInt(item.tx.totalPriceWan)} 萬）`}
                className="min-w-0 max-w-full text-left"
              >
                <strong
                  className="block font-bold [overflow-wrap:anywhere]"
                  style={{
                    fontSize: fluidTitleFontSize(row.project.name, 216, 14, 10.5),
                  }}
                >
                  {row.project.name}
                </strong>
              </button>
              <CopyProjectNameButton
                name={row.project.name}
                toast={toast}
                compact
              />
            </span>
            <span
              className="mt-0.5 block max-w-full leading-snug text-[var(--dim)] [overflow-wrap:anywhere]"
              style={{
                fontSize: fluidTitleFontSize(
                  `${unitText(row.structure, item.tx.building, item.tx.unit, item.tx.floor, true)}（${item.layout}）`,
                  // reserve＝徽章32＋間距12＋右欄104＋間距12＋緩衝4
                  // （v1.12.10：原150少算10px，長門牌右緣被裁）
                  164,
                  13,
                  10,
                ),
              }}
            >
              <UnitLabel
                building={item.tx.building}
                unit={item.tx.unit}
                floor={item.tx.floor}
                withBuilding
                structure={row.structure}
              />
              （{item.layout}）
            </span>
            {/* 日期・總價行同戶別行流體縮字（v1.12.10，使用者截圖：
                原固定13px nowrap＋左欄 overflow-hidden，「總價
                2,568 萬」萬字被裁一半）；縮到下限仍放不下時換行
                保底，左右欄不重疊、文字不截斷 */}
            <span
              className="mt-0.5 block max-w-full leading-snug text-[var(--dim)] [overflow-wrap:anywhere]"
              style={{
                fontSize: fluidTitleFontSize(
                  metric === "unit"
                    ? `${rocToAd(item.tx.tradeDate)}成交・總價 ${fmtInt(item.tx.totalPriceWan)} 萬`
                    : `${rocToAd(item.tx.tradeDate)}成交・單價 ${fmt(item.unitPrice)} 萬/坪`,
                  164,
                  13,
                  10,
                ),
              }}
            >
              {rocToAd(item.tx.tradeDate)}成交・
              {metric === "unit"
                ? `總價 ${fmtInt(item.tx.totalPriceWan)} 萬`
                : `單價 ${fmt(item.unitPrice)} 萬/坪`}
            </span>
          </span>
          <span className="w-[104px] shrink-0 pr-2.5 text-right">
            <span
              className="block whitespace-nowrap font-extrabold leading-tight"
              style={{
                fontSize: metricFontSize(
                  fmtPriceMetric(priceMetricValue(item, metric), metric),
                  16,
                  94,
                  12,
                ),
              }}
            >
              {fmtPriceMetric(priceMetricValue(item, metric), metric)}
            </span>
            <span className="block whitespace-nowrap text-xs font-bold text-[var(--dim)]">
              {priceMetricUnit(metric)}
            </span>
            <span className="mt-0.5 block whitespace-nowrap text-[11px] font-bold leading-tight text-[var(--dim)]">
              {metric === "unit"
                ? `總價 ${fmtInt(item.tx.totalPriceWan)} 萬`
                : `單價 ${fmt(item.unitPrice)} 萬/坪`}
            </span>
            {unitPriceBasis(item.tx) !== "none" && (
              <span className="block whitespace-nowrap text-[11px] font-bold leading-tight text-[var(--dim)]">
                （{UNIT_PRICE_BASIS_LABEL[unitPriceBasis(item.tx)]}）
              </span>
            )}
          </span>
        </div>
        {(() => {
          const change = baseRowsBySlug
            .get(row.project.slug)
            ?.basisChangeByTxId.get(item.tx.id);
          return change ? (
            <p
              className="tnum mt-2 text-xs font-semibold leading-snug"
              style={{ color: "var(--yellow-tag)" }}
              role="status"
            >
              ⚠ 口徑變更：前筆{UNIT_PRICE_BASIS_LABEL[change.from]}→最新
              {UNIT_PRICE_BASIS_LABEL[change.to]}，單價不可直接比（總價不受影響{metric === "total" ? "，本卡總價可直接比" : ""}）
            </p>
          ) : null;
        })()}
        <p className="tnum mt-2 text-xs leading-snug text-[var(--dim)]">
          目前條件內共 {extremeItems.length} 筆中選出・點按看銷售表該格 ›
        </p>
      </section>
    );
  };

  /* 社區選擇勾選列（搜尋卡一份，置頂展開同卡） */
  const priceSelectionRows = visible.map((p) => {
            const row = rowsBySlug.get(p.slug);
            const pending = p.importedCount === 0;
            return (
              <CommunitySelectionRow
                key={p.slug}
                project={p}
                checked={selectedSet.has(p.slug)}
                onToggle={() => toggle(p.slug)}
                colorIndex={row?.colorIndex ?? 0}
                compareLabel="房價比較"
                favorite={favorites.includes(p.slug)}
                onToggleFavorite={() => onToggleFavorite(p.slug)}
                toast={toast}
                lifeCircleTag={lifeCircleTag(p)}
                right={(
                  compare.isPending ? (
                    <span className="text-xs text-[var(--dim)]">載入中…</span>
                  ) : pending ? (
                    <span className="text-xs font-semibold" style={{ color: "var(--orange)" }}>
                      待查證匯入
                    </span>
                  ) : row && row.median != null ? (
                    <>
                      <span className="block whitespace-nowrap text-[14px] font-extrabold leading-tight">
                        中位單價 {fmt(row.median)} 萬/坪
                      </span>
                      <span className="block whitespace-nowrap text-[13px] font-bold leading-tight">
                        中位總價 {fmtPriceMetric(row.totalMedian, "total")} 萬
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--dim)]">
                        成交 {row.count} 筆
                      </span>
                      {lowCountBadge(row.count)}
                    </>
                  ) : (
                    <span className="text-xs text-[var(--dim)]">
                      {conditionActive && (row?.baseCount ?? 0) > 0
                        ? "無符合成交"
                        : "尚無成交"}
                    </span>
                  )
                )}
              />
            );
          });
  return (
    <div className="mt-4 space-y-3">
      {/* 勾選社區：搜尋＋五列篩選與社區列表／獲利率比較共用
          同一張 HomeFilterCard（畫面一致、狀態獨立） */}
      <HomeFilterCard
        ariaLabel="勾選要比較房價的社區"
        filterBar={filterBar}
        onClearAll={resetFiltersToDefault}
        clearAriaLabel="清除房價比較全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型、房型、成交狀態與時間清空，價格區間回預設，單價與總價門檻關閉，社區勾選回全選；其他分頁不受影響"
        extraActiveFilterCount={
          (tradeFilter !== "all" ? 1 : 0) +
          (windowFilter !== "all" ? 1 : 0) +
          (fromYear !== "all" ? 1 : 0) +
          (priceFlags.total ? 1 : 0) +
          (priceFlags.unit ? 1 : 0) +
          (unitThreshold != null ? 1 : 0) +
          (totalThreshold != null ? 1 : 0)
        }
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商（清單與結果一起過濾）"
        filters={[
          {
            noun: "縣市",
            options: cityOptions,
            selected: cityFilter,
            allCount: ordered.length,
            onChange: setCityFilter,
            ariaLabel: "依縣市過濾社區與房價比較結果",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: setDistrictFilter,
            ariaLabel: "依行政區過濾社區與房價比較結果",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: setLifeCircleFilter,
            ariaLabel: "依生活圈過濾社區與房價比較結果",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: setBuilderFilter,
            ariaLabel: "依建商過濾社區與房價比較結果",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: setTypeFilter,
            ariaLabel: "依類型過濾社區與房價比較結果",
          },
          {
            noun: "房型",
            options: layoutOptions,
            selected: layoutFilter,
            allCount: allLayoutCount,
            onChange: setLayoutFilter,
            ariaLabel:
              "依房型過濾成交與房價比較結果（1房、2房、3房、4房以上可多選，未選為全部房型，套用走勢圖、排名、比較表、各房型單價與總價、最高最低、符合占比與門檻統計）",
            formatButtonText: (active) =>
              active.length === 0
                ? `全部房型（${fmtInt(allLayoutCount)} 筆）`
                : active.length === 1
                  ? `${active[0]?.label ?? ""}（${fmtInt(active[0]?.count ?? 0)} 筆）`
                  : `已選 ${active.length} 個房型`,
            optionCountText: (o) => `${fmtInt(o.count)} 筆成交`,
          },
        ]}
      >
        {/* 成交過濾：全部／有成交／尚無成交，計數依目前其他篩選
            與時間／價格條件（目前條件內有無成交） */}
        <StatusFilterSegmented
          ariaLabel="依成交狀態過濾社區"
          options={[
            { value: "all", label: "全部", count: scoped.length, dotColor: null },
            { value: "has", label: "有成交", count: hasTradeCount, dotColor: "var(--badge-bg)" },
            { value: "none", label: "尚無成交", count: noTradeCount, dotColor: "var(--gray-tag)" },
          ]}
          value={tradeFilter}
          ready={tradeReady}
          onChange={setTradeFilter}
        />
        {/* 時間區間：成交時間＋成交年份兩條件同時生效（AND），
            套用走勢圖、排名、比較表、房型單價與總價、最高／最低卡與
            勾選列筆數；預設全部＋全部年份。
            勾選社區皆無成交時不顯示選項，只顯示說明。 */}
        {selectedHasNoTrade ? (
          <NoDataFilterNote text="目前勾選的社區尚無成交資料，成交時間與成交年份篩選先不顯示；勾選有成交的社區後會再出現。" />
        ) : (
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">時間區間</h4>
            <InfoPopover label="房價比較時間區間">
              <InfoBlock
                title="時間區間"
                items={[
                  "成交時間：全部／近 1／2／3 年，以今天往前推算",
                  "自訂區間：選成交起訖年月，含起訖月整月",
                  "自訂選定後顯示區間摘要，點摘要可修改",
                  "成交年份：全部年份／該年後成交（該年 1/1 含以後）",
                  "兩條件同時生效，只列同時符合的成交",
                  "年份依目前勾選社區實際成交年份顯示",
                  "筆數相同的年份合併，選項附目前勾選社區筆數",
                  "日期只到年月者以該月 15 日計",
                  "套用走勢圖、排名、比較表、房型單價與總價、最高／最低卡",
                  "勾選列筆數與有成交／尚無成交計數同步",
                  "預設全部＋全部年份，看完整走勢",
                  "篩選外已勾選社區保留，清除篩選即回來",
                ]}
              />
              <InfoBlock
                title="筆數"
                items={[
                  "特殊交易一律排除，筆數不含特殊交易",
                  "篩選後僅 1–2 筆標示筆數不足，僅供參考",
                  "0 筆顯示無符合成交，不硬畫線",
                  "近期變化任一期少於 3 筆不硬算",
                ]}
              />
            </InfoPopover>
          </div>
          <SellWindowRow
            label="成交時間"
            noun="成交"
            value={windowFilter}
            onChange={setWindowFilter}
          />
          <PriceFromYearDropdown
            value={fromYear}
            options={fromYearOptions}
            loading={compare.isPending}
            onChange={setFromYear}
          />
          <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">
              成交時間：{priceWindowLabel(windowFilter)}・成交年份：
              {priceFromYearLabel(fromYear)}
              {layoutActive
                ? `・房型：${activeLayouts.map(displayLayoutLabel).join("、")}`
                : ""}
            </strong>
            ，{layoutActive ? "三" : "兩"}條件同時生效，套用下方走勢圖、排名、比較表、房型單價與總價、最高／最低與勾選列筆數
          </p>
        </div>
        )}
        {/* 價格區間（v1.31.0 使用者要求，比照成交明細共用
            PriceRangeFilter）：總價／單價最低最高，預設目前範圍
            計入成交極值（排除特殊交易、解約、無單價），與時間
            條件 AND 同步走勢、排名、比較表、房型、最高／最低、
            勾選列筆數與成交狀態計數；偏好保存、清除篩選一併清。 */}
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">
              價格區間
              <span className="ml-1.5 text-xs font-semibold text-[var(--dim)]">
                每戶最新一筆
              </span>
            </h4>
            <InfoPopover label="房價比較價格區間">
              <InfoBlock
                title="價格區間"
                items={[
                  "總價（萬）與單價（萬/坪）各填最低／最高，兩條件同時生效",
                  "以每戶最新一筆非特殊交易判定：時間區間內先取每戶最新，再套總價／單價區間",
                  "舊歷次不讓該戶入選、也不重複計入：如 1000→1500→最新 1200 萬，查總價 1300 萬以上整戶排除",
                  "最新一筆單價口徑與前筆不同時加註口徑變更（如前筆扣車位→最新含車位未拆），單價不可直接比、總價不受影響",
                  "預設為目前範圍每戶最新一筆的最低／最高：符合搜尋與縣市等篩選且已勾選社區，已選房型時只算已選房型",
                  "預設極值不含特殊交易（僅車位、親友、店面/一樓、透天、事務所）、解約與無單價",
                  "改值後按套用才生效，清空欄位＝回該端預設極值",
                  "回預設值清除總價與單價區間，回到目前範圍最低／最高",
                  "與成交時間、成交年份、房型同時生效，只列最新一筆同時符合的戶",
                  "套用走勢圖、排名、比較表、房型單價與總價、最高／最低卡",
                  "勾選列筆數與有成交／尚無成交計數同步",
                  "範圍或勾選改變時預設極值跟著目前範圍，已套用區間保留",
                  "區間會記住，清除篩選一併清除",
                  "與各社區成交明細的價格區間分開記住，不互相影響",
                ]}
              />
            </InfoPopover>
          </div>
          {compare.isPending ? (
            <p className="text-sm leading-relaxed text-[var(--dim)]">
              載入各社區成交明細中，價格區間稍後出現…
            </p>
          ) : priceBounds ? (
            <PriceRangeFilter
              contextLabel="房價比較"
              bounds={priceBounds}
              applied={priceRange}
              draftStore={priceDraftStore}
              onApply={setPriceRange}
              scopeLabel="目前範圍"
              boundsNote={
                layoutActive
                  ? `以每戶最新一筆判定，預設為目前範圍已選房型（${activeLayouts.map(displayLayoutLabel).join("、")}）每戶最新一筆最低／最高，不含特殊交易、解約、無單價，可自行改值。`
                  : "以每戶最新一筆判定，預設為目前範圍每戶最新一筆最低／最高，不含特殊交易、解約、無單價，可自行改值。"
              }
            />
          ) : (
            <>
              <p className="prose-left text-sm leading-relaxed text-[var(--dim)]">
                目前範圍已勾選社區{layoutActive ? "在已選房型下" : ""}尚無計入成交，價格區間先不顯示；勾選有成交的社區或清除範圍篩選{layoutActive ? "與房型" : ""}後會再出現。
                {priceRange != null &&
                  "已套用的價格區間保留中，範圍內有成交時自動生效。"}
              </p>
              {priceRange != null && (
                <button
                  type="button"
                  aria-label="房價比較價格區間回預設值，清除已套用的總價與單價區間"
                  onClick={() => {
                    priceDraftStore.set(null);
                    setPriceRange(null);
                  }}
                  className="pressable h-9 rounded-full px-3 text-sm font-medium text-[var(--accent)]"
                >
                  回預設值
                </button>
              )}
            </>
          )}
          {priceFlags.any && priceRange != null && (
            <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
              目前價格條件：
              <strong className="font-bold text-[var(--text)]">
                {[
                  priceFlags.total &&
                    `總價 ${priceInputText(priceRange.totalMin ?? priceBounds?.totalMin ?? 0)}–${priceInputText(priceRange.totalMax ?? priceBounds?.totalMax ?? 0)} 萬`,
                  priceFlags.unit &&
                    `單價 ${priceInputText(priceRange.unitMin ?? priceBounds?.unitMin ?? 0)}–${priceInputText(priceRange.unitMax ?? priceBounds?.unitMax ?? 0)} 萬/坪`,
                ]
                  .filter(Boolean)
                  .join("・")}
              </strong>
              ，以每戶最新一筆判定、與時間{layoutActive ? "與房型" : ""}條件同時生效，套用下方走勢圖、排名、比較表、房型單價與總價、最高／最低與勾選列筆數
            </p>
          )}
        </div>
        {/* 門檻統計（v1.32.0 單價；v1.36.0 每戶最新一筆；
            v1.38.0 單價／總價門檻同時可設分別顯示）：只算符合
            戶數／總戶數占比，比較表占比欄同時列兩種；不動走勢、
            排名、中位數、房型與最高／最低，價格區間保留。 */}
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">
              門檻統計
              <span className="ml-1.5 text-xs font-semibold text-[var(--dim)]">
                每戶最新一筆・單價與總價可同時設
              </span>
            </h4>
            <InfoPopover label="房價比較門檻統計">
              <InfoBlock
                title="門檻統計"
                items={[
                  "單價門檻（萬/坪）與總價門檻（萬）可同時設定，比較表占比欄分別顯示兩種占比",
                  "時間與房型條件內先取每戶最新一筆非特殊交易，舊歷次高價不讓該戶入選、也不重複計入",
                  "點占比表頭排序：有單價門檻依單價門檻占比，否則依總價門檻占比",
                  "分母為時間與房型條件內每戶最新一筆總戶數，不套價格區間",
                  "只算占比，不影響走勢圖、排名、中位數、房型與最高／最低卡",
                  "價格區間過濾保留，可同時使用、互不影響",
                  "特殊交易、解約、無單價一律排除，與房價比較同口徑",
                  "同戶多次成交只看最新一筆、只算一戶",
                  "單價門檻符合戶中口徑變更者加註戶數，單價不可直接比；總價不受口徑影響",
                  "改值後按套用才生效，清空欄位套用＝關閉該門檻",
                  "兩門檻分開記住；上方清除按鈕一併清除，也可按清除門檻關閉兩者",
                ]}
              />
            </InfoPopover>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex h-9 w-14 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
              單價門檻
            </span>
            <span className="relative min-w-0 flex-1">
              <input
                ref={thresholdInputRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label="房價比較單價門檻（萬/坪），以每戶最新一筆判定，只算最新一筆單價大於等於門檻的符合戶數占比，不影響中位數、排名與走勢"
                value={thresholdText}
                placeholder="例如 45"
                onChange={(e) => setThresholdDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyThreshold();
                  if (e.key === "Escape") setThresholdDraft(null);
                }}
                className="tnum h-9 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-2 pr-10 text-center text-[15px] font-semibold outline-none"
              />
              {thresholdText !== "" && (
                <SearchClearButton
                  ariaLabel="清除房價比較單價門檻輸入"
                  onClear={() => setThresholdDraft("")}
                  inputRef={thresholdInputRef}
                />
              )}
            </span>
            <span className="w-9 shrink-0 text-xs font-medium text-[var(--dim)]">
              萬/坪
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex h-9 w-14 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
              總價門檻
            </span>
            <span className="relative min-w-0 flex-1">
              <input
                ref={totalThresholdInputRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label="房價比較總價門檻（萬），以每戶最新一筆判定，只算最新一筆總價大於等於門檻的符合戶數占比，不影響中位數、排名與走勢"
                value={totalThresholdText}
                placeholder="例如 1500"
                onChange={(e) => setTotalThresholdDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyThreshold();
                  if (e.key === "Escape") setTotalThresholdDraft(null);
                }}
                className="tnum h-9 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-2 pr-10 text-center text-[15px] font-semibold outline-none"
              />
              {totalThresholdText !== "" && (
                <SearchClearButton
                  ariaLabel="清除房價比較總價門檻輸入"
                  onClear={() => setTotalThresholdDraft("")}
                  inputRef={totalThresholdInputRef}
                />
              )}
            </span>
            <span className="w-9 shrink-0 text-xs font-medium text-[var(--dim)]">
              萬
            </span>
          </div>
          <p className="pl-14 text-xs leading-relaxed text-[var(--dim)]">
            以每戶最新一筆判定，單價與總價占比分別顯示，只算符合戶數／總戶數，不動走勢、排名、中位數；分母套時間與房型、不套價格區間。
          </p>
          {(thresholdParsed === "invalid" ||
            totalThresholdParsed === "invalid") && (
            <p
              className="pl-14 text-xs font-semibold"
              style={{ color: "var(--red)" }}
              role="alert"
            >
              {thresholdParsed === "invalid" && totalThresholdParsed === "invalid"
                ? "單價與總價門檻請輸入大於 0 的數字（清空欄位套用＝關閉該門檻）。"
                : thresholdParsed === "invalid"
                  ? "單價門檻請輸入大於 0 的數字（清空欄位套用＝關閉該門檻）。"
                  : "總價門檻請輸入大於 0 的數字（清空欄位套用＝關閉該門檻）。"}
            </p>
          )}
          {(thresholdDirty || anyThreshold) && (
            <div className="flex items-center justify-between gap-2 pl-14">
              {anyThreshold ? (
                <button
                  type="button"
                  aria-label="清除房價比較單價與總價門檻，關閉門檻統計，占比欄回價格區間符合占比"
                  onClick={() => {
                    setThresholdDraft(null);
                    setTotalThresholdDraft(null);
                    setUnitThreshold(null);
                    setTotalThreshold(null);
                  }}
                  className="pressable h-9 rounded-full px-3 text-sm font-medium text-[var(--accent)]"
                >
                  清除門檻
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={
                  !thresholdDirty ||
                  thresholdParsed === "invalid" ||
                  totalThresholdParsed === "invalid"
                }
                aria-label="套用房價比較單價與總價門檻統計"
                onClick={applyThreshold}
                className="pressable h-9 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                套用
              </button>
            </div>
          )}
          {anyThreshold && (
            <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
              目前門檻：
              <strong className="font-bold text-[var(--text)]">
                {[
                  unitThreshold != null &&
                    `單價 ≥ ${priceInputText(unitThreshold)} 萬/坪`,
                  totalThreshold != null &&
                    `總價 ≥ ${priceInputText(totalThreshold)} 萬`,
                ]
                  .filter(Boolean)
                  .join("・")}
              </strong>
              ，以每戶最新一筆判定，比較表占比欄分別顯示門檻統計（符合戶數／總戶數），中位、走勢、排名仍依時間、房型與價格區間條件
            </p>
          )}
        </div>
        <CommunitySelectionBox
          id="price-community-selection"
          open={selectionOpen}
          onToggleOpen={toggleSelectionOpen}
          selectedCount={selected.length}
          totalCount={ordered.length}
          filtering={filtering}
          visibleCount={visible.length}
          visibleSelectedCount={visibleSelectedCount}
          hiddenSelectedCount={hiddenSelectedCount}
          allVisibleSelected={allVisibleSelected}
          onSelectVisible={selectVisible}
          onClear={() => saveSelection([])}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleSelectAll={toggleSelectAll}
        >
          {priceSelectionRows}
        </CommunitySelectionBox>
      </HomeFilterCard>

      {/* 比較結果 */}
      {compare.isPending ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
          載入各社區成交明細中…
        </p>
      ) : compare.isError ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm text-[var(--dim)]">房價資料載入失敗。</p>
          <button
            type="button"
            aria-label="重試載入房價比較資料"
            onClick={() => void compare.refetch()}
            className="pressable mt-3 h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
          >
            重試
          </button>
        </div>
      ) : selected.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
          {ordered.length === 0
            ? "目前還沒有社區。請在聊天請 Muse 新增社區，例如「請幫我新增○○社區」，匯入後這裡會同時比較各社區的成交單價與總價走勢、中位單價與中位總價。"
            : "勾選上方社區，這裡會同時比較各社區的成交單價與總價走勢、中位單價與中位總價。"}
        </p>
      ) : resultRows.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            目前篩選顯示中 {visible.length} 個社區裡，沒有已勾選的社區，
            下方結果暫無可比較項目。
            {hiddenSelectedCount > 0 &&
              `篩選外已選 ${hiddenSelectedCount} 個的勾選保留中，清除篩選即列入結果。`}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {visible.length > 0 && (
              <button
                type="button"
                aria-label={`全選目前篩選顯示中的社區（共 ${visible.length} 個）並列入房價比較結果`}
                onClick={selectVisible}
                className="pressable h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
              >
                全選顯示中
              </button>
            )}
            <button
              type="button"
              aria-label="清除全部篩選，顯示全部已選社區的房價比較結果"
              onClick={clearFilters}
              className="pressable h-10 rounded-full bg-[var(--surface2)] px-5 text-sm font-semibold"
            >
              清除篩選
            </button>
          </div>
        </div>
      ) : (
        <>
          {ranked.length > 0 ? (
            <>
              <PriceTrendChart rows={resultRows} excludedNote={excludedNote} toast={toast} metric="unit" />
              <PriceTrendChart rows={resultRows} excludedNote={excludedNote} toast={toast} metric="total" />
            </>
          ) : (
            <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
              {tradeFilter === "none"
                ? `目前篩選與勾選下${conditionActive ? "無符合成交" : "尚無成交"}社區共 ${noDataRows.length} 個，單獨列在下方。`
                : conditionActive
                  ? "目前時間／房型／價格條件與勾選下無符合成交，調整時間區間、房型或價格區間再看。"
                  : "目前篩選與勾選的社區尚無成交紀錄。"}
            </p>
          )}

          {/* 單價與總價排名長條圖（v1.38.0 同時列）：依期間中位
              單價由高到低排名、長條依中位單價，每列同時列中位
              單價與中位總價兩行，0 筆列在下方。 */}
          {ranked.length > 0 && (
            <section ref={rankingSectionRef} aria-label="單價與總價排名" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`房價比較・單價與總價排名（${screenshotConditionText}）`}
              />
              {sectionHead(
                "單價與總價排名",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="房價比較-單價與總價排名"
                    toast={toast}
                    sectionRef={rankingSectionRef}
                    label="截圖房價比較單價與總價排名區塊"
                  />
                <InfoPopover label="單價與總價排名">
                  <InfoBlock
                    title="計算方式"
                    items={[
                      "依目前時間、房型與價格條件內成交單價中位數排序",
                      "每列同時列中位單價（萬/坪）與中位總價（萬）",
                      "長條長度依中位單價比例，軸從 0 起、單位萬/坪",
                      "中位數為排序後中間值，偶數筆取中間兩筆平均",
                      "平均易被極端值拉動，中位較能代表典型一筆",
                      "平均與範圍收在比較表每列「平均」展開裡",
                      "僅 1–2 筆標示筆數不足，數字僅供參考",
                      "單價單位萬/坪兩位小數、口徑依各筆；總價單位萬，不受單價口徑影響",
                      ...priceBasisInfo,
                    ]}
                  />
                  <InfoBlock
                    title="計入範圍"
                    items={[
                      "與走勢圖同一口徑、同一時間、房型與價格條件",
                      "價格區間生效時以每戶最新一筆判定，舊歷次不計入",
                      "特殊交易（含親友等特殊關係、店面/一樓、透天、事務所）一律排除",
                      "結果只列同時符合目前篩選且已勾選的社區",
                      "0 筆顯示無符合成交，列在排名下方",
                      "標題列截圖膠囊只截單價與總價排名區塊，預覽後系統分享，圖內帶目前條件",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-3 space-y-2">
                {rankingRows.map((row, i) => (
                  <RankingBarRow
                    key={row.project.slug}
                    rankLabel={row.median != null ? String(i + 1) : "—"}
                    rankTotal={rankingRows.length}
                    colorIndex={row.colorIndex}
                    name={row.project.name}
                    toast={toast}
                    sub={
                      <>
                        {lifeCircleLine(row.project)}
                        {lowCountBadge(row.count)}
                        <BasisChangedChip count={row.basisChangedCount} />
                      </>
                    }
                    rightWidth="7.4rem"
                    bar={
                      row.median != null && maxMedian > 0 ? (
                        <span
                          className="absolute inset-y-[3px] left-0 rounded-[4px] transition-[width] duration-500 motion-reduce:transition-none"
                          style={{
                            width: `max(3px, ${(row.median / maxMedian) * 100}%)`,
                            background: `var(--bldg-${row.colorIndex})`,
                          }}
                        />
                      ) : null
                    }
                    right={
                      row.median != null ? (
                        <span className="tnum pr-2.5 text-right">
                          <span
                            className="block whitespace-nowrap font-extrabold leading-tight"
                            style={{ fontSize: metricFontSize(`單價中位 ${fmt(row.median)} 萬/坪`, 14, 108, 11) }}
                          >
                            <span className="text-[11px] font-bold text-[var(--dim)]">單價中位 </span>
                            {fmt(row.median)} 萬/坪
                          </span>
                          <span
                            className="block whitespace-nowrap font-extrabold leading-tight"
                            style={{ fontSize: metricFontSize(`總價中位 ${fmtPriceMetric(row.totalMedian, "total")} 萬`, 14, 108, 11) }}
                          >
                            <span className="text-[11px] font-bold text-[var(--dim)]">總價中位 </span>
                            {fmtPriceMetric(row.totalMedian, "total")} 萬
                          </span>
                          <span className="block whitespace-nowrap text-[11px] font-bold leading-tight text-[var(--dim)]">
                            {row.count} 筆
                          </span>
                        </span>
                      ) : (
                        <span className="whitespace-nowrap pr-2.5 text-right text-xs text-[var(--dim)]">
                          {row.project.importedCount === 0
                            ? "待查證匯入"
                            : conditionActive && row.baseCount > 0
                              ? "無符合成交"
                              : "尚無成交"}
                        </span>
                      )
                    }
                  />
                ))}
                <div
                  aria-hidden
                  className="tnum grid grid-cols-[8.4rem_minmax(0,1fr)_7.4rem] gap-x-2.5 text-[11px] text-[var(--dim)]"
                >
                  <span />
                  <span className="flex justify-between">
                    <span>0</span>
                    <span>{fmt(maxMedian, maxMedian < 12 ? 1 : 0)} 萬/坪</span>
                  </span>
                  <span />
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
                依期間中位單價排序，長條為中位單價（萬/坪）；每列同時列中位總價（萬）・口徑筆數見右上 ⓘ・平均明細在比較表
              </p>
            </section>
          )}

          {/* 比較表：中位單價＋筆數＋近期變化為主列，平均與範圍
              收進展開；固定欄寬、數字 tabular 右對齊跨列成欄。 */}
          <section
            ref={tableSectionRef}
            aria-label={tradeFilter === "none" ? (conditionActive ? "無符合成交社區清單" : "尚無成交社區清單") : "社區房價比較表"}
            className="rounded-2xl bg-[var(--surface)] px-4 py-4"
          >
            <SectionScreenshotTitle
              title={`房價比較・比較表（中位單價與中位總價・${tableScreenshotConditionText}）`}
            />
            {sectionHead(
              tradeFilter === "none"
                ? `${conditionActive ? "無符合成交" : "尚無成交"}社區（${noDataRows.length} 個）`
                : "比較表",
              <span className="flex items-center gap-1">
                <SectionScreenshotButton
                  baseName="房價比較-比較表"
                  toast={toast}
                  sectionRef={tableSectionRef}
                  label="截圖房價比較比較表區塊"
                />
              <InfoPopover label="房價比較表">
                <InfoBlock
                  title="中位數為主"
                  items={[
                    "主數字同時列期間中位單價（萬/坪）與中位總價（萬）",
                    "特殊交易一律排除，中位、平均、範圍與筆數都不含",
                    "平均單價／總價與單價／總價範圍收在每列「平均」展開",
                    "排名依中位單價，走勢圖單價與總價上下兩圖",
                    "比較表點表頭加入排序條件，可多組疊加",
                    "依點選順序優先序、表頭數字為優先序，再點切換升降",
                    "多組時條件列可拖曳把手調整優先序、移除單一條件，組合會記住",
                    "往下滑表頭凍結",
                    "僅 1–2 筆標示筆數不足，0 筆無符合成交",
                    ...priceBasisInfo,
                    "每列「平均」展開附該社區口徑筆數",
                  ]}
                />
                <InfoBlock
                  title="占比欄"
                  items={[
                    "未設門檻：符合占比＝最新一筆符合價格區間戶數／時間與房型條件內總戶數",
                    "設門檻：單價門檻占比與總價門檻占比分別顯示（最新一筆 ≥ 各自門檻戶數／總戶數）",
                    "占比排序：有單價門檻依單價占比，否則依總價占比",
                    "兩者都以每戶最新一筆非特殊交易判定，舊歷次不入選不重複計入",
                    "門檻統計分母不套價格區間，只算占比，不影響中位、走勢與排名",
                    "占比分母不含特殊交易、解約與無單價，點表頭可依占比排序",
                  ]}
                />
                <InfoBlock
                  title="近期變化"
                  items={[
                    "最近 6 個月中位比前 6 個月中位，單價與總價分別顯示（單／總）",
                    "以今天所在月份往前推算曆月",
                    "任一期少於 3 筆標筆數不足、不硬算漲跌",
                    "在目前時間、房型與價格條件內的成交上計算",
                    "漲亮紅底白字 ↑、跌螢光綠底深字 ↓ 膠囊標籤，與獲利率比較表賺賠同款，不只靠顏色",
                  ]}
                />
              </InfoPopover>
              </span>,
            )}
            <CompareSortSummary
              rules={tableSort}
              options={[
                { key: "name", label: "社區" },
                { key: "median", label: "中位單價" },
                { key: "totalMedian", label: "中位總價" },
                { key: "recentChange", label: "近期變化" },
                {
                  key: "matchRatio",
                  label: anyThreshold ? "門檻占比" : "符合占比",
                },
                { key: "count", label: "成交筆數" },
              ]}
              onChange={setTableSort}
            />
            {/* 表頭凍結＋排序（v1.12.16，與獲利率比較表共用
                template）：sticky 停靠置頂搜尋列下方、只在本
                section 內生效，-mx-4 px-4 實底滿版不透字，
                欄位與表身同寬對齊；點欄名排序、再點切換升降。 */}
            <div
              className="tnum sticky home-table-sticky-top z-30 -mx-4 mt-3 grid items-start gap-x-1.5 bg-[var(--surface)] px-4 py-2 text-[11px] leading-tight text-[var(--dim)] shadow-[0_-8px_0_var(--surface),0_1px_0_var(--border)]"
              style={{
                gridTemplateColumns: "minmax(0,1fr) 5.1rem 4.5rem 4.6rem",
              }}
            >
              <CompareSortHeaderButton
                label="社區"
                sortKey="name"
                sort={tableSort}
                onSort={onTableSort}
                align="left"
              />
              <span className="px-1">
                <CompareSortHeaderButton
                  label="中位單價"
                  sortKey="median"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <CompareSortHeaderButton
                  label="中位總價"
                  sortKey="totalMedian"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <span className="block whitespace-nowrap py-[3px] text-right leading-tight">
                  （萬/坪・萬）
                </span>
              </span>
              <span className="px-1">
                <CompareSortHeaderButton
                  label="近期變化"
                  sortKey="recentChange"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <span className="block whitespace-nowrap py-[3px] text-right text-[10px] leading-tight">
                  （近6比前6）
                </span>
              </span>
              <span className="pr-1">
                <CompareSortHeaderButton
                  label={anyThreshold ? "門檻占比" : "符合占比"}
                  sortKey="matchRatio"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <span className="block whitespace-nowrap py-[3px] text-right text-[10px] leading-tight">
                  符合/總戶數
                </span>
              </span>
            </div>
            {tableRows.map((row) => {
              const avgExpanded = expandedAvgSlugs.has(row.project.slug);
              const change = row.recentChangePct;
              const totalChange = row.totalRecentChangePct;
              /* 占比欄：設門檻時單價／總價門檻占比分別顯示
                 （每戶最新一筆符合戶數/總戶數），未設回價格
                 區間符合占比。價格區間把成交全濾掉（中位 —）
                 但時間條件內有成交時，門檻統計照常顯示。 */
              const unitThresholdStats =
                unitThreshold != null
                  ? unitThresholdStatsBySlug.get(row.project.slug)
                  : undefined;
              const totalThresholdStats =
                totalThreshold != null
                  ? totalThresholdStatsBySlug.get(row.project.slug)
                  : undefined;
              const showCells =
                row.median != null ||
                (unitThresholdStats != null &&
                  unitThresholdStats.base > 0) ||
                (totalThresholdStats != null &&
                  totalThresholdStats.base > 0);
              return (
                <Fragment key={row.project.slug}>
                  <div
                    className="tnum grid items-start gap-x-1.5 border-t border-[var(--border)] py-2.5 text-sm"
                    style={{
                      gridTemplateColumns: "minmax(0,1fr) 5.1rem 4.5rem 4.6rem",
                    }}
                  >
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-start gap-0.5">
                        <button
                          type="button"
                          aria-label={`查看${row.project.name}銷售表與成交明細`}
                          onClick={() => onOpen(row.project.slug)}
                          className="flex min-w-0 flex-1 items-start gap-1 text-left"
                        >
                          {dot(row.colorIndex, "mt-[4px]")}
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-[13px] font-bold leading-snug">
                              {row.project.name}
                            </span>
                            {lifeCircleLine(row.project)}
                            {lowCountBadge(row.count)}
                            <BasisChangedChip count={row.basisChangedCount} />
                          </span>
                        </button>
                        <CopyProjectNameButton
                          name={row.project.name}
                          toast={toast}
                          compact
                        />
                      </span>
                      {row.median != null && (
                        <button
                          type="button"
                          aria-expanded={avgExpanded}
                          aria-label={`${avgExpanded ? "收起" : "展開"}${row.project.name}平均單價、平均總價與價格範圍`}
                          onClick={() => toggleExpandedAvg(row.project.slug)}
                          className="pressable mt-1 ml-[14px] inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
                        >
                          平均 {avgExpanded ? "▴" : "▾"}
                        </button>
                      )}
                    </span>
                    {showCells ? (
                      <>
                        <span className="px-1 text-right">
                          <span
                            className="block whitespace-nowrap font-extrabold leading-5"
                            style={{ fontSize: metricFontSize(row.median != null ? `單價 ${fmt(row.median)}` : "—", 15, 74, 11) }}
                          >
                            {row.median != null ? (
                              <>
                                <span className="text-[10px] font-bold text-[var(--dim)]">單價 </span>
                                {fmt(row.median)}
                              </>
                            ) : (
                              "—"
                            )}
                          </span>
                          <span
                            className="block whitespace-nowrap font-extrabold leading-5"
                            style={{ fontSize: metricFontSize(row.totalMedian != null ? `總價 ${fmtPriceMetric(row.totalMedian, "total")}` : "—", 15, 74, 11) }}
                          >
                            {row.totalMedian != null ? (
                              <>
                                <span className="text-[10px] font-bold text-[var(--dim)]">總價 </span>
                                {fmtPriceMetric(row.totalMedian, "total")}
                              </>
                            ) : (
                              "—"
                            )}
                          </span>
                        </span>
                        <span className="px-1 text-right">
                          {change != null && totalChange != null ? (
                            <>
                              {(
                                [
                                  ["單", "單價", change],
                                  ["總", "總價", totalChange],
                                ] as const
                              ).map(([short, full, v]) => (
                                <span
                                  key={short}
                                  className="block whitespace-nowrap leading-5"
                                >
                                  <SignedPill
                                    value={v > 0.05 ? 1 : v < -0.05 ? -1 : 0}
                                    text={
                                      v > 0.05
                                        ? `${short}漲 ${v.toFixed(1)}%`
                                        : v < -0.05
                                          ? `${short}跌 ${Math.abs(v).toFixed(1)}%`
                                          : `${short}持平 0.0%`
                                    }
                                    fontSize={metricFontSize(
                                      v > 0.05
                                        ? `↑${short}漲 ${v.toFixed(1)}%`
                                        : v < -0.05
                                          ? `↓${short}跌 ${Math.abs(v).toFixed(1)}%`
                                          : `—${short}持平 0.0%`,
                                      13,
                                      64,
                                      9,
                                    )}
                                    ariaLabel={`近期變化${full}${v > 0.05 ? "上漲" : v < -0.05 ? "下跌" : "持平"} ${Math.abs(v).toFixed(1)}%`}
                                  />
                                </span>
                              ))}
                            </>
                          ) : (
                            <span className="block whitespace-nowrap text-[11px] font-bold leading-5 text-[var(--dim)]">
                              {row.median != null ? "筆數不足" : "—"}
                            </span>
                          )}
                          {row.median != null && (
                            <span
                              className="block whitespace-nowrap leading-4 text-[var(--dim)]"
                              style={{
                                fontSize: metricFontSize(
                                  `近${row.recentCount}筆・前${row.prevCount}筆`,
                                  11,
                                  64,
                                  9,
                                ),
                              }}
                            >
                              近{row.recentCount}筆・前{row.prevCount}筆
                            </span>
                          )}
                        </span>
                        <span className="pr-1 text-right">
                          {anyThreshold ? (
                            <>
                              {unitThresholdStats != null && (
                                <>
                                  <span
                                    className="block whitespace-nowrap font-extrabold leading-5"
                                    style={{ fontSize: metricFontSize(unitThresholdStats.ratio != null ? `單價 ${(unitThresholdStats.ratio * 100).toFixed(1)}%` : "單價 —", 14, 68, 10) }}
                                  >
                                    <span className="text-[10px] font-bold text-[var(--dim)]">單價 </span>
                                    {unitThresholdStats.ratio != null
                                      ? `${(unitThresholdStats.ratio * 100).toFixed(1)}%`
                                      : "—"}
                                  </span>
                                  <span className="block whitespace-nowrap text-[10px] leading-4 text-[var(--dim)]">
                                    {unitThresholdStats.count}/{unitThresholdStats.base}戶
                                    {unitThresholdStats.basisChanged > 0 &&
                                      `・⚠口徑變更${unitThresholdStats.basisChanged}戶`}
                                  </span>
                                </>
                              )}
                              {totalThresholdStats != null && (
                                <>
                                  <span
                                    className="block whitespace-nowrap font-extrabold leading-5"
                                    style={{ fontSize: metricFontSize(totalThresholdStats.ratio != null ? `總價 ${(totalThresholdStats.ratio * 100).toFixed(1)}%` : "總價 —", 14, 68, 10) }}
                                  >
                                    <span className="text-[10px] font-bold text-[var(--dim)]">總價 </span>
                                    {totalThresholdStats.ratio != null
                                      ? `${(totalThresholdStats.ratio * 100).toFixed(1)}%`
                                      : "—"}
                                  </span>
                                  <span className="block whitespace-nowrap text-[10px] leading-4 text-[var(--dim)]">
                                    {totalThresholdStats.count}/{totalThresholdStats.base}戶
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            <>
                              <span
                                className="block whitespace-nowrap font-extrabold leading-5"
                                style={{ fontSize: metricFontSize(row.matchRatio != null ? `${(row.matchRatio * 100).toFixed(1)}%` : "—", 15, 66, 11) }}
                              >
                                {row.matchRatio != null
                                  ? `${(row.matchRatio * 100).toFixed(1)}%`
                                  : "—"}
                              </span>
                              <span className="block whitespace-nowrap text-[11px] leading-4 text-[var(--dim)]">
                                {row.priceMatchCount}/{row.priceBaseCount}戶
                              </span>
                            </>
                          )}
                        </span>
                      </>
                    ) : (
                      <span className="col-span-3 text-right text-xs text-[var(--dim)]">
                        {row.project.importedCount === 0
                          ? "待查證匯入"
                          : conditionActive && row.baseCount > 0
                            ? "無符合成交"
                            : "尚無成交"}
                      </span>
                    )}
                  </div>
                  {avgExpanded && row.median != null && (
                    <div className="tnum mb-2 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[13px] leading-relaxed">
                      <span>
                        平均單價{" "}
                        <strong className="font-extrabold">
                          {fmt(row.avg)} 萬/坪
                        </strong>
                      </span>
                      <span>
                        單價範圍{" "}
                        <strong className="font-extrabold">
                          {fmt(row.min)}–{fmt(row.max)} 萬/坪
                        </strong>
                      </span>
                      <span>
                        平均總價{" "}
                        <strong className="font-extrabold">
                          {fmtPriceMetric(row.totalAvg, "total")} 萬
                        </strong>
                      </span>
                      <span>
                        總價範圍{" "}
                        <strong className="font-extrabold">
                          {fmtPriceMetric(row.totalMin, "total")}–
                          {fmtPriceMetric(row.totalMax, "total")} 萬
                        </strong>
                      </span>
                      <span className="text-[var(--dim)]">
                        口徑：
                        {unitPriceBasisCountsText(
                          unitPriceBasisCounts(row.items.map((i) => i.tx)),
                        )}
                      </span>
                    </div>
                  )}
                </Fragment>
              );
            })}
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              {anyThreshold
                ? `主數字同時列中位單價（萬/坪）與中位總價（萬），平均點「平均」展開・門檻占比以每戶最新一筆判定：${thresholdConditionText}戶數／時間與房型條件內總戶數（不套價格區間），單價與總價分別顯示・⚠口徑變更戶數為單價門檻符合戶中口徑不同者，單價不可直接比、總價不受影響・中位、走勢、排名不因門檻改變・點表頭排序、再點切換升降`
                : "主數字同時列中位單價（萬/坪）與中位總價（萬），平均點「平均」展開・符合占比以每戶最新一筆判定：符合價格區間戶數／總戶數・⚠口徑變更為最新口徑與前筆不同的戶數，單價不可直接比、總價不受影響・點表頭排序、再點切換升降"}
            </p>
          </section>

          {/* 各房型單價與總價表：社區列、房型欄，格內同時列
              中位單價、中位總價兩行＋筆數（v1.38.0）。 */}
          {ranked.length > 0 && layoutLabels.length > 0 && (
            <section ref={layoutSectionRef} aria-label="各房型中位單價與中位總價" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`房價比較・各房型單價與總價（${screenshotConditionText}）`}
              />
              {sectionHead(
                "各房型單價與總價",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="房價比較-各房型單價與總價"
                    toast={toast}
                    sectionRef={layoutSectionRef}
                    label="截圖房價比較各房型單價與總價區塊"
                  />
                <InfoPopover label="各房型單價與總價">
                  <InfoBlock
                    title="看這張表"
                    items={[
                      "每格同時列該社區該房型的中位單價（萬/坪）與中位總價（萬）兩行",
                      "下方為該房型成交筆數",
                      "「—」表示該社區沒有這個房型的成交",
                      "社區為列、房型為欄，往下捲看更多社區",
                      "同房型跨社區直向一欄比較，社區欄固定左側",
                    ]}
                  />
                  <InfoBlock
                    title="口徑"
                    items={[
                      "與走勢圖同一口徑（含時間、房型與價格條件），已選房型時只列已選房型欄",
                      "價格區間生效時以每戶最新一筆判定，舊歷次不計入",
                      "排除解約、無單價，特殊交易（含親友等特殊關係、店面/一樓、透天、事務所）一律排除",
                      "4 房以上合併為 4房(含以上)",
                      "標題列截圖膠囊只截各房型單價與總價區塊，預覽後系統分享，圖內帶目前條件",
                      ...priceBasisInfo,
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              {/* 社區列×房型欄（v1.12.31 對換）：房型欄手機一屏看完、
                  社區往下捲，社區欄凍結左側、房型表頭置頂凍結。
                  共用 LayoutMatrixTable。 */}
              <LayoutMatrixTable
                labels={layoutLabels}
                rows={ranked.map((row) => ({
                  slug: row.project.slug,
                  name: row.project.name,
                  colorIndex: row.colorIndex,
                }))}
                numericColRem={layoutColRem}
                rowHeightRem={4.4}
                ariaLabel="各房型單價與總價表，社區列房型欄"
                toast={toast}
                renderCell={(rowIndex, label) => {
                  const cell = ranked[rowIndex]?.byLayout.find(
                    (l) => l.label === label,
                  );
                  return cell ? (
                    <>
                      <span
                        className="block whitespace-nowrap font-extrabold leading-5"
                        style={{ fontSize: metricFontSize(`${fmt(cell.median)}萬/坪`, 14, layoutColRem * 16 - 10, 11) }}
                      >
                        {fmt(cell.median)}
                        <span style={{ fontSize: "0.62em" }}>萬/坪</span>
                      </span>
                      <span
                        className="block whitespace-nowrap font-extrabold leading-5"
                        style={{ fontSize: metricFontSize(`${fmtPriceMetric(cell.totalMedian, "total")}萬`, 14, layoutColRem * 16 - 10, 11) }}
                      >
                        {fmtPriceMetric(cell.totalMedian, "total")}
                        <span style={{ fontSize: "0.62em" }}>萬</span>
                      </span>
                      <span className="block whitespace-nowrap text-[11px] leading-[15px] text-[var(--dim)]">
                        {cell.count} 筆
                      </span>
                    </>
                  ) : (
                    <span className="block text-sm leading-5 text-[var(--dim)]">—</span>
                  );
                }}
              />
              {noDataRows.length > 0 && (
                <p className="tnum mt-2 text-xs leading-relaxed text-[var(--dim)]">
                  另有 {noDataRows.length} 個符合篩選且已選社區
                  {conditionActive ? "無符合成交" : "尚無成交"}，未列入
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                格內上行中位單價（萬/坪）、下行中位總價（萬）與筆數・口徑筆數見右上 ⓘ
              </p>
              {ranked.reduce((sum, r) => sum + r.basisChangedCount, 0) >
                0 && (
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: "var(--yellow-tag)" }}
                  role="status"
                >
                  ⚠ 口徑變更{" "}
                  {ranked.reduce((sum, r) => sum + r.basisChangedCount, 0)}{" "}
                  戶：最新一筆與前筆單價口徑不同，單價不可直接比，總價不受影響
                </p>
              )}
            </section>
          )}

          {extremeCard("highest", "unit", extremeFor("highest", "unit"))}
          {extremeCard("highest", "total", extremeFor("highest", "total"))}
          {extremeCard("lowest", "unit", extremeFor("lowest", "unit"))}
          {extremeCard("lowest", "total", extremeFor("lowest", "total"))}
        </>
      )}
    </div>
  );
}, homeTabPropsEqual);

/* ---------- Home ---------- */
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
/* 縮放下限 10.5（v1.20.0 永安市場站與北投相距約 15 公里，
   兩區同選重置位置要能框住全部已選站）；單區預設 14.6 不變。 */
const MAP_ZOOM_MIN = 10.5;
const MAP_ZOOM_MAX = 17;
const MAP_ZOOM_DEFAULT = 14.6;
/* 步行範圍填色（v1.16.3 大幅調淡；v1.21.0「全部」三範圍
   同時顯示，使用者要求三色不要太相近，明度與色相拉開）：
   5 分鐘深橘（最深最飽和）、10 分鐘藍、15 分鐘淺黃
   （最淺），橘與黃靠明度分開（深橘 vs 淺黃）、藍在中間
   色相完全不同。填色仍薄塗，底圖道路地名可見；全部模式
   由大到小疊，內圈填色疊加後更濃、正好凸顯近站範圍，
   外圈淺黃不透明度最低，疊上藍色後中圈仍以藍為主不偏綠。
   邊框分級色辨識範圍（單選線寬 1.8、全部模式 2.3 加粗
   分圈）；圖例色塊用 legendFill（同色加深版），旁邊有
   顏色名稱＋分鐘文字不只靠顏色。chipBg 為分鐘切換鈕
   （地圖外）實色。深色底圖另用調亮版，同樣深橘／藍／
   亮黃拉開。 */
const WALK_LAYER_STYLE: Record<
  WalkMinutes,
  { fill: string; legendFill: string; line: string; chipBg: string; chipText: string; colorName: string }
> = {
  5: { fill: "rgba(230,81,0,0.20)", legendFill: "rgba(230,81,0,0.52)", line: "#c2410c", chipBg: "#e65100", chipText: "#ffffff", colorName: "深橘" },
  10: { fill: "rgba(10,108,255,0.17)", legendFill: "rgba(10,108,255,0.40)", line: "#0a6cff", chipBg: "#0a6cff", chipText: "#ffffff", colorName: "藍" },
  15: { fill: "rgba(250,204,21,0.09)", legendFill: "rgba(250,204,21,0.55)", line: "#a16207", chipBg: "#facc15", chipText: "#4a3200", colorName: "淺黃" },
};
const WALK_LAYER_STYLE_DARK: Record<
  WalkMinutes,
  { fill: string; line: string }
> = {
  5: { fill: "rgba(255,122,26,0.22)", line: "#ff7a1a" },
  10: { fill: "rgba(77,163,255,0.18)", line: "#4da3ff" },
  15: { fill: "rgba(255,214,10,0.15)", line: "#ffd60a" },
};
/* 捷運站出口標記（v1.16.3 使用者要求黑色顯示，不然容易
   找不到）：黑底白字＋白色外框＋陰影，方塊與標籤都比社區
   標籤大一號，一眼找得到；路線色不進出口標記，只留在
   車站多選面板與圖例文字旁，避免混淆。 */
const EXIT_MARKER = {
  bg: "#000000",
  text: "#ffffff",
  border: "#ffffff",
} as const;
/** 步行範圍邊框樣式文字（圖例／車站面板共用，不只靠線型區分）。 */
function walkLineStyleLabel(style: WalkStation["lineStyle"]): string {
  return style === "dashed" ? "虛線" : style === "dotted" ? "點線" : "實線";
}
/** 兩座標直線距離（公尺，近似式；只判遠近站群與視角移動）。 */
function walkDistanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng =
    (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}
/* 預設勾選車站（v1.20.0）：只開第一站周邊 3 公里內的站群
   （北投＋新北投），永安市場站相距約 15 公里不預設同看，
   使用者在車站多選勾了才顯示並自動移圖過去；已存偏好照舊
   還原、不被預設覆蓋，手動取消也不加回。 */
const DEFAULT_STATION_IDS = WALK_STATIONS.filter(
  (st) =>
    WALK_STATIONS[0] != null &&
    walkDistanceM(st.center, WALK_STATIONS[0].center) <= 3000,
).map((st) => st.id);
/** 框住已選車站的預設視角：中心取各站平均，縮放依站距推算
 *  （單區維持 14.6，跨區同選縮小到全部入鏡，下限 MAP_ZOOM_MIN）。 */
function walkFitView(stations: WalkStation[]): {
  center: { lat: number; lng: number };
  zoom: number;
} {
  const list = stations.length > 0 ? stations : WALK_STATIONS;
  const center = {
    lat: list.reduce((s, st) => s + st.center.lat, 0) / list.length,
    lng: list.reduce((s, st) => s + st.center.lng, 0) / list.length,
  };
  let spanM = 0;
  for (const st of list)
    spanM = Math.max(spanM, walkDistanceM(st.center, center) * 2);
  // 手機地圖寬約 340px：zoom 使站距約佔畫面 70%，再夾在上下限內。
  const zoom =
    spanM <= 2400
      ? MAP_ZOOM_DEFAULT
      : Math.min(
          MAP_ZOOM_DEFAULT,
          Math.max(
            MAP_ZOOM_MIN,
            Math.log2((340 * 0.7 * 40_075_000) / (256 * spanM)),
          ),
        );
  return { center, zoom };
}
function walkTierStyle(minutes: number): { bg: string; text: string; border: string; label: string } {
  if (minutes <= 5)
    return { bg: "#ff9f0a", text: "#3d2200", border: "#d96a00", label: "5 分鐘內" };
  if (minutes <= 10)
    return { bg: "#0a6cff", text: "#ffffff", border: "#0057d6", label: "5–10 分鐘" };
  return { bg: "#e8e8ec", text: "#3a3a3c", border: "#aeaeb2", label: "超過 10 分鐘" };
}
function escapeHtmlText(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}
/** 標籤避讓：在目前縮放下把社區座標投影成像素，依鄰近密度由密到疏
 *  貪婪選標籤偏移（8 方向 × 多段距離），避開已放標籤與其他社區點，
 *  並懲罰超出地圖左右邊界的候選。回傳每社區的標籤中心偏移 px。 */
function walkPointPx(
  lat: number,
  lng: number,
  center: { lat: number; lng: number },
  zoom: number,
): { x: number; y: number } {
  const world = 256 * 2 ** zoom;
  const mercY = (v: number) => {
    const r = (v * Math.PI) / 180;
    return (0.5 - Math.log((1 + Math.sin(r)) / (1 - Math.sin(r))) / (4 * Math.PI)) * world;
  };
  return {
    x: ((lng - center.lng) / 360) * world,
    y: mercY(lat) - mercY(center.lat),
  };
}
/** 出口標籤偏移：車站資料 exitLabelOffsets 有填就用它（往社區較少
 *  的一側放，避免被建案標籤蓋住或裁切），未填用預設偏移。 */
function exitLabelOffset(station: WalkStation, no: number): { dx: number; dy: number } {
  return station.exitLabelOffsets?.[no] ?? { dx: -40, dy: -24 };
}
function exitLabelObstacles(
  station: WalkStation,
  center: { lat: number; lng: number },
  zoom: number,
): { x1: number; y1: number; x2: number; y2: number }[] {
  return station.exits.map((exit) => {
    const p = walkPointPx(exit.lat, exit.lng, center, zoom);
    const off = exitLabelOffset(station, exit.no);
    const w = station.name.length * 13 + 60;
    return {
      x1: p.x + off.dx - w / 2,
      x2: p.x + off.dx + w / 2,
      y1: p.y + off.dy - 13,
      y2: p.y + off.dy + 13,
    };
  });
}
function placeWalkLabels(
  items: { lat: number; lng: number; labelWidth: number; labelHeight?: number }[],
  center: { lat: number; lng: number },
  zoom: number,
  obstacles: { x1: number; y1: number; x2: number; y2: number }[] = [],
): { dx: number; dy: number }[] {
  const pts = items.map((it) => ({
    ...walkPointPx(it.lat, it.lng, center, zoom),
    w: it.labelWidth,
    h: it.labelHeight ?? 23,
  }));
  const density = pts.map(
    (p, i) =>
      pts.filter((q, j) => j !== i && Math.hypot(q.x - p.x, q.y - p.y) < 70).length,
  );
  const order = pts
    .map((_, i) => i)
    .sort((a, b) => (density[b] ?? 0) - (density[a] ?? 0));
  const placed: { x1: number; y1: number; x2: number; y2: number }[] = [...obstacles];
  const result = pts.map(() => ({ dx: 0, dy: -18 }));
  const dirs = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    return [Math.cos(a), Math.sin(a)] as const;
  });
  // 兩行標籤高約 37px，最近偏移拉開避免標籤蓋住自己社區點。
  const dists = [20, 30, 42, 56, 72, 92, 114, 140, 170, 204];
  for (const i of order) {
    const p = pts[i];
    if (!p) continue;
    let best = { dx: 0, dy: -18, score: Number.POSITIVE_INFINITY };
    for (const d of dists) {
      for (const [ux, uy] of dirs) {
        const norm = Math.hypot(ux, uy) || 1;
        const dx = (ux / norm) * d + (ux !== 0 ? (ux * p.w) / 2 : 0);
        const dy = (uy / norm) * d;
        const box = {
          x1: p.x + dx - p.w / 2,
          x2: p.x + dx + p.w / 2,
          y1: p.y + dy - p.h / 2,
          y2: p.y + dy + p.h / 2,
        };
        let score = d * 1.6;
        for (const b of placed) {
          const ox = Math.max(0, Math.min(box.x2, b.x2) - Math.max(box.x1, b.x1));
          const oy = Math.max(0, Math.min(box.y2, b.y2) - Math.max(box.y1, b.y1));
          score += ox * oy * 70;
        }
        for (let j = 0; j < pts.length; j++) {
          if (j === i) continue;
          const q = pts[j];
          if (q && q.x > box.x1 - 4 && q.x < box.x2 + 4 && q.y > box.y1 - 4 && q.y < box.y2 + 4)
            score += 900;
        }
        // 手機地圖寬約 324px，標籤超出左右邊界會被裁切，強懲罰
        // （30 個兩行標籤更寬，懲罰加重優先往內放、不截斷名稱）
        if (box.x1 < -148) score += (-148 - box.x1) * 3000;
        if (box.x2 > 148) score += (box.x2 - 148) * 3000;
        if (box.y1 < -262) score += (-262 - box.y1) * 300;
        if (box.y2 > 262) score += (box.y2 - 262) * 300;
        if (score < best.score) best = { dx, dy, score };
      }
    }
    result[i] = { dx: Math.round(best.dx), dy: Math.round(best.dy) };
    placed.push({
      x1: p.x + best.dx - p.w / 2,
      x2: p.x + best.dx + p.w / 2,
      y1: p.y + best.dy - p.h / 2,
      y2: p.y + best.dy + p.h / 2,
    });
  }
  return result;
}

/** 示意備援圖：互動地圖無法載入時（例如宿主環境擋 worker／圖磚），
 *  不附靜態底圖圖片，改以平面示意疊同一份步行範圍多邊形、
 *  出口與建案名稱標籤，縮放／平移以 transform 實作（雙指
 *  pinch、單指拖動、滾輪、按鈕），標籤反向縮放保持可讀大小。
 *  平面固定 720×540，投影中心用目前視角中心，投影與標籤
 *  避讓同互動地圖口徑；下方清單照常可查每個社區步行分鐘。 */
const STATIC_MAP_PLANE = { w: 720, h: 540, scale: 0.9, zoom: 15 };
function projectStaticPoint(
  lat: number,
  lng: number,
  center: { lat: number; lng: number },
): { x: number; y: number } {
  const world = 256 * 2 ** STATIC_MAP_PLANE.zoom;
  const mercY = (v: number) => {
    const r = (v * Math.PI) / 180;
    return (0.5 - Math.log((1 + Math.sin(r)) / (1 - Math.sin(r))) / (4 * Math.PI)) * world;
  };
  return {
    x: STATIC_MAP_PLANE.w / 2 + ((lng - center.lng) / 360) * world * STATIC_MAP_PLANE.scale,
    y: STATIC_MAP_PLANE.h / 2 + (mercY(lat) - mercY(center.lat)) * STATIC_MAP_PLANE.scale,
  };
}
interface WalkNearest {
  stationId: string;
  stationName: string;
  stationShort: string;
  minutes: number;
  distanceM: number;
  exit: number;
}
/** 捷運地圖金額顯示模式：單價範圍（萬/坪）／總價範圍（萬）。 */
type WalkPriceMode = "unit" | "total";
/** 社區在所選日期區間內的成交金額範圍與中位（單價與總價各
 *  一份，同一計入集合：口徑與房價比較一致，classifyPriceTx，
 *  排除特殊交易、解約、店面/一樓、透天、事務所、疑重複與
 *  無單價）。median null＝區間內無計入成交。 */
interface WalkPriceStat {
  min: number | null;
  max: number | null;
  median: number | null;
  count: number;
}
interface WalkPrice {
  unit: WalkPriceStat;
  total: WalkPriceStat;
}
/** 金額單值格式：單價一位小數、總價千分位整數（不含單位）。 */
function walkPriceValue(mode: WalkPriceMode, v: number): string {
  return mode === "unit" ? v.toFixed(1) : fmtInt(v);
}
/** 展開標籤金額文字：區間內最低～最高範圍，單價
 *  「72.3–95.1萬/坪」、總價「1,580–3,280萬」；只有 1 筆
 *  （或最低＝最高）只寫單一數值；區間內無成交灰字、載入中／
 *  失敗不假裝無成交。muted＝灰字呈現。清單另列中位與筆數。 */
function walkPriceLabel(
  price: WalkPrice | null,
  mode: WalkPriceMode,
  state: "loading" | "error" | "ready",
): { text: string; muted: boolean } {
  if (state === "loading") return { text: "金額載入中…", muted: true };
  if (state === "error" || price == null)
    return { text: "金額載入失敗", muted: true };
  const stat = price[mode];
  if (stat.min == null || stat.max == null)
    return { text: "區間內無成交", muted: true };
  const unit = mode === "unit" ? "萬/坪" : "萬";
  const lo = walkPriceValue(mode, stat.min);
  const hi = walkPriceValue(mode, stat.max);
  return {
    text: lo === hi ? `${lo}${unit}` : `${lo}–${hi}${unit}`,
    muted: false,
  };
}
/** 名稱一行標籤估寬（避讓用）：只依建案名稱，展開的金額
 *  不參與避讓，展開／收合不推擠其他標籤。 */
function walkLabelWidth(name: string): number {
  return name.length * 12.2 + 22;
}
const WALK_LABEL_HEIGHT = 26;
function StaticWalkMap({
  communities,
  allCommunities,
  stations,
  center,
  minutes,
  selectedSlug,
  initialView,
  onViewChange,
  onToggleSelect,
  onBlankClick,
  onRetry,
}: {
  communities: (WalkCommunity & {
    walkInfo: WalkNearest;
    priceText: string;
    priceMuted: boolean;
  })[];
  /** 全部步行社區（靜態＋伺服器自動計算），標籤避讓對全部算。 */
  allCommunities: WalkCommunity[];
  stations: WalkStation[];
  /** 目前視角中心，決定用哪一區的靜態底圖。 */
  center: { lat: number; lng: number };
  minutes: WalkMinutesSelection;
  /** 目前展開完整資訊的社區 slug（null＝全部只顯示名稱）。 */
  selectedSlug: string | null;
  /** 上次保存的視角（縮放／平移），重進還原；重置位置清除。 */
  initialView: { k: number; tx: number; ty: number } | null;
  onViewChange: (view: { k: number; tx: number; ty: number }) => void;
  onToggleSelect: (slug: string) => void;
  onBlankClick: () => void;
  onRetry: () => void;
}) {
  const [k, setK] = useState(initialView?.k ?? 1);
  const [tx, setTx] = useState(initialView?.tx ?? 0);
  const [ty, setTy] = useState(initialView?.ty ?? 0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{ dist: number; k: number; moved: number } | null>(null);
  const suppressClickRef = useRef(0);
  const clampView = useCallback((nk: number, nx: number, ny: number) => {
    const w = wrapRef.current?.clientWidth ?? 358;
    const maxX = Math.max(0, (STATIC_MAP_PLANE.w * nk - w) / 2);
    const maxY = Math.max(0, (STATIC_MAP_PLANE.h * nk - STATIC_MAP_PLANE.h) / 2);
    return {
      k: nk,
      tx: Math.min(maxX, Math.max(-maxX, nx)),
      ty: Math.min(maxY, Math.max(-maxY, ny)),
    };
  }, []);
  const applyView = useCallback(
    (nk: number, nx: number, ny: number) => {
      const v = clampView(Math.min(2.8, Math.max(0.7, nk)), nx, ny);
      setK(v.k);
      setTx(v.tx);
      setTy(v.ty);
      onViewChange(v);
    },
    [clampView, onViewChange],
  );
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyView(k * (e.deltaY < 0 ? 1.12 : 0.89), tx, ty);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyView, k, tx, ty]);
  /* 投影中心用目前視角中心；落在平面外的社區與出口自動不畫，
     下方清單仍列全部。 */
  const staticCenter = center;
  const inPlane = (lat: number, lng: number) => {
    const p = projectStaticPoint(lat, lng, staticCenter);
    return (
      p.x >= -80 &&
      p.x <= STATIC_MAP_PLANE.w + 80 &&
      p.y >= -80 &&
      p.y <= STATIC_MAP_PLANE.h + 80
    );
  };
  const planeCommunities = communities.filter((c) => inPlane(c.lat, c.lng));
  const planeStations = stations.filter((st) =>
    st.exits.some((e) => inPlane(e.lat, e.lng)),
  );
  /* 避讓只依名稱、對全部社區算一次：篩選／改車站／展開收合
     都不重算，剩下的標籤不跳位（與互動地圖同一原則）；換
     底圖地區才重算。 */
  const offsetBySlug = useMemo(() => {
    const zoom = STATIC_MAP_PLANE.zoom + Math.log2(STATIC_MAP_PLANE.scale);
    const placed = placeWalkLabels(
      allCommunities.map((c) => ({
        lat: c.lat,
        lng: c.lng,
        labelWidth: walkLabelWidth(c.name),
        labelHeight: WALK_LABEL_HEIGHT,
      })),
      staticCenter,
      zoom,
      [
        ...WALK_STATIONS.flatMap((st) =>
          exitLabelObstacles(st, staticCenter, zoom),
        ),
        { x1: -170, y1: -270, x2: -104, y2: -128 },
      ],
    );
    return new Map(allCommunities.map((c, i) => [c.slug, placed[i]]));
    // staticCenter 以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staticCenter.lat, staticCenter.lng, allCommunities]);
  const layers = walkLayersFor(minutes);
  const minutesLabel =
    minutes === "all" ? "5、10、15 分鐘三種" : `${minutes} 分鐘`;
  return (
    <div>
      <div
        ref={wrapRef}
        role="application"
        aria-label={`${stations.map((st) => st.name).join("與")}步行 ${minutesLabel}範圍地圖，可雙指縮放與拖動平移`}
        className="relative h-[540px] w-full touch-none select-none overflow-hidden bg-[var(--surface2)]"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointersRef.current.size === 2) {
            const [a, b] = [...pointersRef.current.values()];
            gestureRef.current = {
              dist: Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0)),
              k,
              moved: 0,
            };
          } else {
            gestureRef.current = { dist: 0, k, moved: 0 };
          }
        }}
        onPointerMove={(e) => {
          const prev = pointersRef.current.get(e.pointerId);
          if (!prev) return;
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = gestureRef.current;
          if (!g) return;
          if (pointersRef.current.size === 2 && g.dist > 0) {
            const [a, b] = [...pointersRef.current.values()];
            const dist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
            g.moved += Math.abs(dist - g.dist);
            applyView(g.k * (dist / g.dist), tx, ty);
          } else if (pointersRef.current.size === 1) {
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            g.moved += Math.hypot(dx, dy);
            if (g.moved > 4) applyView(k, tx + dx, ty + dy);
          }
        }}
        onPointerUp={(e) => {
          pointersRef.current.delete(e.pointerId);
          if ((gestureRef.current?.moved ?? 0) > 6)
            suppressClickRef.current = Date.now();
          if (pointersRef.current.size === 0) gestureRef.current = null;
        }}
        onPointerCancel={(e) => {
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size === 0) gestureRef.current = null;
        }}
        onClick={(e) => {
          // 點空白處收合展開標籤；拖動後與點按鈕不算空白點。
          if (Date.now() - suppressClickRef.current < 350) return;
          if ((e.target as HTMLElement).closest("button")) return;
          onBlankClick();
        }}
      >
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: STATIC_MAP_PLANE.w,
            height: STATIC_MAP_PLANE.h,
            transform: `translate(-50%,-50%) translate(${tx}px,${ty}px) scale(${k})`,
          }}
        >
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "repeating-linear-gradient(0deg, transparent, transparent 59px, var(--border) 60px), repeating-linear-gradient(90deg, transparent, transparent 59px, var(--border) 60px)",
              opacity: 0.5,
            }}
          />
          <svg
            className="absolute inset-0"
            width={STATIC_MAP_PLANE.w}
            height={STATIC_MAP_PLANE.h}
            viewBox={`0 0 ${STATIC_MAP_PLANE.w} ${STATIC_MAP_PLANE.h}`}
            aria-hidden
          >
            {/* 一站一圈（v1.17.1）：polygons 已是全站出口聯集合併
                的 MultiPolygon，每站每分鐘一條 path（fillRule
                evenodd 處理洞），只畫聯集外框，與互動地圖同
                口徑。「全部」（v1.21.0）三分鐘由大到小疊：
                先畫全部站 15 分鐘淺黃、再 10 分鐘藍、最後
                5 分鐘深橘，內圈不被外圈遮住。 */}
            {layers.flatMap((m) =>
              planeStations.map((st) => (
              <path
                key={`${st.id}-${m}`}
                d={st.polygons[m]
                  .flatMap((polygon) =>
                    polygon.map(
                      (ring) =>
                        ring
                          .map(([lng, lat], i) => {
                            const p = projectStaticPoint(lat ?? 0, lng ?? 0, staticCenter);
                            return `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                          })
                          .join(" ") + " Z",
                    ),
                  )
                  .join(" ")}
                fill={WALK_LAYER_STYLE[m].fill}
                fillRule="evenodd"
                stroke={WALK_LAYER_STYLE[m].line}
                strokeWidth={(minutes === "all" ? 2.3 : 1.8) / k}
                strokeDasharray={
                  st.lineStyle === "dashed"
                    ? `${7 / k} ${5 / k}`
                    : st.lineStyle === "dotted"
                      ? `${0.1 / k} ${4.5 / k}`
                      : undefined
                }
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              )),
            )}
            {planeCommunities.map((c) => {
              const p = projectStaticPoint(c.lat, c.lng, staticCenter);
              const off = offsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
              if (Math.hypot(off.dx, off.dy) <= 26) return null;
              return (
                <line
                  key={c.slug}
                  x1={p.x}
                  y1={p.y}
                  x2={p.x + off.dx / k}
                  y2={p.y + off.dy / k}
                  stroke="rgba(60,60,67,.55)"
                  strokeWidth={1 / k}
                />
              );
            })}
          </svg>
          {planeStations.flatMap((st) =>
            st.exits.map((exit) => {
            const p = projectStaticPoint(exit.lat, exit.lng, staticCenter);
            return (
              <span
                key={`${st.id}-${exit.no}`}
                className="absolute"
                style={{ left: p.x, top: p.y, transform: `scale(${1 / k})`, zIndex: 20 }}
              >
                <span
                  className="absolute block h-4 w-4 rounded-[4px] border-2 border-white shadow-lg"
                  style={{ left: -8, top: -8, background: EXIT_MARKER.bg }}
                />
                <span
                  className="absolute whitespace-nowrap rounded-full border-2 border-white px-[9px] py-[5px] text-xs font-extrabold leading-none shadow-lg"
                  style={{
                    left: exitLabelOffset(st, exit.no).dx,
                    top: exitLabelOffset(st, exit.no).dy,
                    transform: "translate(-50%,-50%)",
                    background: EXIT_MARKER.bg,
                    color: EXIT_MARKER.text,
                  }}
                >
                  {st.name}出口{exit.no}
                </span>
              </span>
            );
            }),
          )}
          {planeCommunities.map((c) => {
            const p = projectStaticPoint(c.lat, c.lng, staticCenter);
            const off = offsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
            const tier = walkTierStyle(c.walkInfo.minutes);
            const expanded = selectedSlug === c.slug;
            return (
              <span
                key={c.slug}
                className="absolute"
                style={{
                  left: p.x,
                  top: p.y,
                  transform: `scale(${1 / k})`,
                  zIndex: expanded ? 30 : 10,
                }}
              >
                <span
                  aria-hidden
                  onClick={(e) => {
                    e.stopPropagation();
                    if (Date.now() - suppressClickRef.current < 350) return;
                    onToggleSelect(c.slug);
                  }}
                  className="absolute block h-6 w-6 cursor-pointer"
                  style={{ left: -12, top: -12 }}
                >
                  <span
                    className="absolute block h-2.5 w-2.5 rounded-full border-2 border-white shadow"
                    style={{ left: 7, top: 7, background: tier.bg }}
                  />
                </span>
                <button
                  type="button"
                  aria-pressed={expanded}
                  aria-label={`${c.name}，${c.priceText}${expanded ? "，再點收合" : "，點按展開完整資訊"}`}
                  onClick={() => {
                    if (Date.now() - suppressClickRef.current < 350) return;
                    onToggleSelect(c.slug);
                  }}
                  className="tnum absolute flex flex-col items-center whitespace-nowrap rounded-[12px] px-2 py-1 shadow before:absolute before:-inset-x-2.5 before:-inset-y-2 before:content-['']"
                  style={{
                    left: off.dx,
                    top: off.dy,
                    transform: "translate(-50%,-50%)",
                    background: "rgba(255,255,255,0.96)",
                    color: "#1c1c1e",
                    border: expanded
                      ? "2.5px solid #000"
                      : `1.5px solid ${tier.border}`,
                    boxShadow: expanded
                      ? "0 4px 14px rgba(0,0,0,.35)"
                      : undefined,
                    minHeight: 0,
                  }}
                >
                  {expanded ? (
                    <>
                      <span className="flex items-center gap-1 text-[11.5px] font-bold leading-[1.25]">
                        <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: tier.bg, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.18)" }} />
                        {c.name}
                      </span>
                      <span
                        className="text-[10.5px] font-bold leading-[1.25]"
                        style={c.priceMuted ? { opacity: 0.68 } : undefined}
                      >
                        {c.priceText}
                      </span>
                    </>
                  ) : (
                    <span className="flex items-center gap-1 text-[11.5px] font-bold leading-[1.25]">
                      <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: tier.bg, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.18)" }} />
                      {c.name}
                    </span>
                  )}
                </button>
              </span>
            );
          })}
        </div>
        <div className="absolute left-3 top-3 flex flex-col overflow-hidden rounded-2xl shadow-lg">
          <button
            type="button"
            aria-label="放大地圖"
            onClick={() => applyView(k * 1.35, tx, ty)}
            className="glass pressable flex h-11 w-11 items-center justify-center text-xl font-bold text-[var(--text)]"
          >
            ＋
          </button>
          <button
            type="button"
            aria-label="縮小地圖"
            onClick={() => applyView(k / 1.35, tx, ty)}
            className="glass pressable flex h-11 w-11 items-center justify-center border-t border-[var(--border)] text-xl font-bold text-[var(--text)]"
          >
            −
          </button>
          <button
            type="button"
            aria-label="重置位置（回到預設視角）"
            onClick={() => {
              applyView(1, 0, 0);
              onRetry();
            }}
            className="glass pressable flex h-11 w-11 items-center justify-center border-t border-[var(--border)] text-[var(--accent)]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle cx="12" cy="12" r="3.2" fill="currentColor" />
              <path
                d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="7.4" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
      </div>
      <p className="bg-[var(--surface2)] px-3 py-2 text-xs text-[var(--dim)]">
        互動地圖目前無法載入，改顯示步行範圍與建案標籤示意圖（無底圖），縮放平移照常；
        按重置位置可重試互動地圖，下方清單可查每個社區步行分鐘。
      </p>
    </div>
  );
}

/** 捷運地圖勾選社區 slug 陣列（與兩比較頁分開記，獨立偏好；
 *  未存過預設全選涵蓋地區社區，空陣列＝全部取消、合法狀態）。 */
const HOME_MAP_SELECTION_KEY = "home-mrt-map-selection";
/** 捷運地圖社區選擇收合盒展開狀態（boolean，獨立偏好，預設收合）。 */
const HOME_MAP_SELECTION_OPEN_KEY = "home-mrt-map-selection-open";
/** 一次性回填標記：補步行資料前已存勾選清單者，首次進
 *  捷運地圖自動補勾並寫標記，之後手動取消不加回。 */
const HOME_MAP_WALK_BACKFILL_KEY = "home-mrt-map-walk-backfill-v122";
/** 捷運地圖篩選偏好（與其他三 tab 分開記，空陣列＝全部）。 */
const HOME_MAP_QUERY_KEY = "home-mrt-map-query";
const HOME_MAP_CITY_KEY = "home-mrt-map-city";
const HOME_MAP_DISTRICT_KEY = "home-mrt-map-district-filter";
const HOME_MAP_LIFE_CIRCLE_KEY = "home-mrt-map-life-circle-filter";
const HOME_MAP_BUILDER_KEY = "home-mrt-map-builder-filter";
const HOME_MAP_TYPE_KEY = "home-mrt-map-type-filter";
/** 捷運站多選已選車站 id 陣列（空陣列＝全部取消，合法狀態）。 */
const HOME_MAP_STATIONS_KEY = "home-mrt-map-stations";
/** 捷運地圖成交時間區間（單價／總價範圍用，預設近1年，獨立偏好）。 */
const HOME_MAP_WINDOW_KEY = "home-mrt-map-window";
/** 捷運地圖金額顯示模式 unit／total（預設單價，獨立偏好）。 */
const HOME_MAP_PRICE_MODE_KEY = "home-mrt-map-price-mode";
/** 社區步行清單排序條件陣列與每頁筆數（v1.16.7 長清單分頁，
 *  獨立偏好；預設步行分鐘近到遠、每頁 10 筆）。 */
const HOME_MAP_WALK_SORT_KEY = "home-mrt-map-walk-sort";
const HOME_MAP_WALK_PER_PAGE_KEY = "home-mrt-map-walk-per-page";
/** 生活機能分析搜尋／排序／每頁筆數（v1.23.0 template，實際
 *  key 再加 -<config.id>，各試算設定分開記）。 */
const HOME_MAP_LIFE_QUERY_KEY = "home-mrt-map-life-query";
const HOME_MAP_LIFE_SORT_KEY = "home-mrt-map-life-sort";
const HOME_MAP_LIFE_PER_PAGE_KEY = "home-mrt-map-life-per-page";
/** 生活機能分析標準（v1.29.0）：步行 15 分鐘 "walk15"／台灣
 *  機車 10 分鐘 "moto10"，清單版與單一版共用同一伺服器偏好，
 *  預設步行。 */
const LIVING_AMENITY_STANDARD_KEY = "living-amenity-standard";
/** 捷運地圖步行分鐘 5／10／15／全部 "all"（獨立偏好，與其他選擇同樣記住）。 */
const HOME_MAP_MINUTES_KEY = "home-mrt-map-minutes";
/** 捷運地圖縮放倍率與中心位置（重置位置清除，獨立偏好）。 */
const HOME_MAP_ZOOM_KEY = "home-mrt-map-zoom";
const HOME_MAP_CENTER_KEY = "home-mrt-map-center";
/** 示意備援圖視角 {k,tx,ty}（獨立偏好）。 */
const HOME_MAP_STATIC_VIEW_KEY = "home-mrt-map-static-view";

/* ---------- 捷運站選取（與縣市／行政區／生活圈同一多選面板） ----------
   資料驅動：車站全部來自 WALK_STATIONS，新增車站／路線自動出現。
   按鈕顯示已選站數，整線全選摘要為路線名；面板可搜尋站名／
   路線／行政區，依路線分組：標題列路線色點＋路線名＋已選／
   總站數＋整線 checkbox（勾選選整線、取消取消整線、部分選取
   半選），分組可展開／收合看個別車站 checkbox，全選／清除／
   完成與其他篩選同一套；站數變多面板限高捲動，不用膠囊硬擠。
   路線色（官方色）只作輔助，路線名／站名文字同時顯示。
   全部取消勾選是合法狀態：地圖不顯示範圍並提示至少選一站。 */
function StationPicker({
  enabled,
  onChange,
  walkCommunities,
}: {
  enabled: string[];
  onChange: (next: string[]) => void;
  /** 全部步行社區（靜態＋伺服器自動計算），站別計數即時推導。 */
  walkCommunities: WalkCommunity[];
}) {
  const options = useMemo<FilterOption[]>(
    () =>
      WALK_STATIONS.map((st) => ({
        value: st.id,
        label: st.name,
        count: walkCommunities.filter((c) => c.walk[st.id] != null).length,
        group: st.line,
        groupColor: st.lineColor,
        sublabel: `${st.line}・${st.city}${st.district}・${walkLineStyleLabel(st.lineStyle)}`,
        searchText: `${st.name} ${st.shortName} ${st.line} ${st.city} ${st.district}`,
      })),
    [walkCommunities],
  );
  /* 按鈕摘要：已選站數＋名稱；某條線全部站都選了就摘要為
     路線名（例如「淡水信義線」），部分選取列站名。 */
  const formatButtonText = (active: FilterOption[]) => {
    if (active.length === 0) return "尚未選捷運站（0 站）";
    const activeIds = new Set(active.map((o) => o.value));
    const tokens: string[] = [];
    const seenLines = new Set<string>();
    for (const st of WALK_STATIONS) {
      if (seenLines.has(st.line)) continue;
      seenLines.add(st.line);
      const lineStations = WALK_STATIONS.filter((s) => s.line === st.line);
      if (lineStations.every((s) => activeIds.has(s.id)))
        tokens.push(st.line);
      else
        tokens.push(
          ...lineStations
            .filter((s) => activeIds.has(s.id))
            .map((s) => s.name),
        );
    }
    // 三條路線同選時按鈕寬不夠加前綴，只列路線／站名不截斷。
    return tokens.length >= 3
      ? tokens.join("、")
      : `已選 ${active.length} 站：${tokens.join("、")}`;
  };
  return (
    <FilterMultiSelect
      noun="捷運站"
      options={options}
      selected={enabled}
      allCount={WALK_STATIONS.length}
      onChange={onChange}
      ariaLabel="選擇顯示的捷運站（可多選，依路線分組）"
      surface="var(--surface2)"
      heightClass="h-10"
      className="mt-3"
      formatButtonText={formatButtonText}
      emptyAriaSuffix="，尚未選任何捷運站"
      clearAriaLabel="清除已選捷運站（全部取消勾選）"
      searchPlaceholder="搜尋站名／路線"
      groupCountUnit="站"
      showCountBadge={false}
    />
  );
}
/** 步行時間分段（搜尋卡一份，置頂展開同卡；v1.19.8 使用者
 *  要求加 label 說明是步行時間、每項旁寫估算距離；v1.21.0
 *  使用者要求加「全部」：5／10／15 分鐘三種範圍同時顯示
 *  在地圖上）：label 一列在上（右側小字說明全部＝三範圍
 *  同時顯示），下方四顆膠囊吃滿整寬（全部／5／10／15，
 *  手機寬每顆約 80px，「15分鐘・30個」與「約 1,200 公尺」
 *  不截斷不貼邊）。單選膠囊分級色底（深橘／藍／淺黃，
 *  明度拉開）；全部膠囊深底白字＋深橘／藍／淺黃三色點，
 *  一眼看出是三範圍一起。計數：單選為該分鐘內社區數
 *  （累計），全部為地圖顯示社區總數，不重複計算。 */
function WalkMinutesSegmented({
  minutes,
  counts,
  onChange,
}: {
  minutes: WalkMinutesSelection;
  counts: { within5: number; within10: number; within15: number; total: number };
  onChange: (m: WalkMinutesSelection) => void;
}) {
  const options: {
    value: WalkMinutesSelection;
    top: string;
    bottom: string;
    aria: string;
    activeStyle: CSSProperties;
  }[] = [
    {
      value: "all",
      top: `全部 ${counts.total}個`,
      bottom: "三範圍",
      aria: `全部步行範圍，5、10、15 分鐘三種同時顯示（深橘 5 分鐘、藍 10 分鐘、淺黃 15 分鐘），共 ${counts.total} 個社區`,
      activeStyle: { background: "var(--text)", color: "var(--bg)" },
    },
    ...([5, 10, 15] as WalkMinutes[]).map((m) => {
      const n =
        m === 5 ? counts.within5 : m === 10 ? counts.within10 : counts.within15;
      const meters = (m * 80).toLocaleString("zh-TW");
      const style = WALK_LAYER_STYLE[m];
      return {
        value: m as WalkMinutesSelection,
        top: `${m}分鐘 ${n}個`,
        bottom: `約${meters}公尺`,
        aria: `步行 ${m} 分鐘（約 ${meters} 公尺）範圍，${n} 個社區`,
        activeStyle: { background: style.chipBg, color: style.chipText },
      };
    }),
  ];
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--dim)]">步行時間</span>
        <span className="text-[11px] text-[var(--dim)]">
          全部＝5／10／15 分鐘三範圍同時顯示
        </span>
      </div>
      <div
        className="mt-1.5 flex min-w-0 rounded-full bg-[var(--surface2)] p-1"
        role="tablist"
        aria-label="選擇步行時間"
      >
        {options.map((o) => {
          const active = o.value === minutes;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable tnum flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center whitespace-nowrap rounded-full px-1 py-1 leading-tight"
              style={active ? o.activeStyle : { color: "var(--dim)" }}
            >
              <span className="text-xs font-semibold">{o.top}</span>
              <span className="flex items-center gap-1 text-[11px] font-medium opacity-90">
                {o.value === "all" && (
                  <span aria-hidden className="flex shrink-0 gap-[3px]">
                    {([5, 10, 15] as WalkMinutes[]).map((m) => (
                      <span
                        key={m}
                        className="inline-block h-[7px] w-[7px] rounded-full"
                        style={{
                          background: WALK_LAYER_STYLE[m].chipBg,
                          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.22)",
                        }}
                      />
                    ))}
                  </span>
                )}
                {o.bottom}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 顯示金額分段（搜尋卡一份，置頂展開同卡）：單價／總價切換。 */
function PriceModeSegmented({
  priceMode,
  onChange,
}: {
  priceMode: WalkPriceMode;
  onChange: (m: WalkPriceMode) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-10 w-14 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--dim)]">
        顯示金額
      </span>
      <div
        className="flex flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label="地圖標籤與清單顯示單價或總價範圍"
      >
        {(
          [
            { value: "unit", label: "單價", aria: "顯示單價範圍（萬/坪）" },
            { value: "total", label: "總價", aria: "顯示總價範圍（萬）" },
          ] as const
        ).map((o) => {
          const active = priceMode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable h-9 flex-1 whitespace-nowrap rounded-full text-sm font-semibold"
              style={
                active
                  ? { background: "var(--accent)", color: "#fff" }
                  : { color: "var(--dim)" }
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 生活機能分析 template（v1.23.0 清單版、v1.24.0 單一版） ----------
   可重用 template 元件 LivingAmenityAnalysis 兩種模式：
   清單版（捷運地圖底部）輸入一份 LivingAmenityConfig
   （life-circle-data.ts）即可套用，含標題／副標、觸發
   車站群組 stationIds、地區標籤、試算日期與來源、限制
   說明、分類設定（分類名／重點色／順序）與社區資料；
   單一版（社區詳細頁基本資料下方，mode="single"）依 slug
   查 LIVING_AMENITY_BY_SLUG 顯示該社區 13 項明細，不限定
   有捷運（第 13 項「車站」含捷運／台鐵／高鐵），無試算
   資料顯示待試算。分類設定／ⓘ 三段說明／分鐘分級／
   明細列／達標標籤／平均最慢推導兩模式共用一份，不複製；
   平均最近分鐘、最慢項目、15 分／5 分達標數與摘要統計
   一律由資料推導，不寫死數字。之後其他車站群組或地區
   有試算，只加一份資料設定，不改元件邏輯。搜尋框
   （HomeSearchRow）／多條件排序（MultiSortPanel 共用副本）／分頁
   （Pagination＋usePaginationAnchor）／ⓘ（InfoPopover）
   全沿用既有共用元件；點列浮動 dialog 可拖曳、點外／Esc
   關閉、背後不變灰。搜尋／排序／每頁筆數存 session＋伺服器
   偏好（key 依 config.id 分開），頁碼存 session。 */
/** 生活機能分析標準（v1.29.0 使用者要求額外加台灣機車
   行駛 10 分鐘標準、要考慮道路）：步行 15 分鐘（預設，
   15 分鐘城市口徑）／機車 10 分鐘（沿實際機車道路路網
   行駛分鐘）兩種，摘要／明細／配色／排序／截圖全跟著
   切換，選擇存伺服器偏好兩模式共用。 */
type LivingAmenityStandard = "walk15" | "moto10";
const LIVING_AMENITY_STANDARDS: {
  key: LivingAmenityStandard;
  /** 切換鈕與截圖圖內顯示的標準名稱。 */
  label: string;
  /** 達標門檻分鐘。 */
  threshold: number;
}[] = [
  { key: "walk15", label: "步行 15 分鐘", threshold: 15 },
  { key: "moto10", label: "機車 10 分鐘", threshold: 10 },
];
const livingAmenityStandardMeta = (standard: LivingAmenityStandard) =>
  LIVING_AMENITY_STANDARDS.find((s) => s.key === standard) ?? {
    key: "walk15" as const,
    label: "步行 15 分鐘",
    threshold: 15,
  };

/** 標準選擇狀態（清單版與單一版共用）：伺服器偏好還原、
   切換即存同一 key；偏好晚到且使用者尚未切換時跟著還原
   （useRestoredState），不閃跳、不重置搜尋排序分頁。 */
function useLivingAmenityStandard(
  savedPrefs: Record<string, unknown> | null,
  savePref: (key: string, value: unknown, errorText: string) => void,
): [LivingAmenityStandard, (v: LivingAmenityStandard) => void] {
  const savedRaw = savedPrefs?.[LIVING_AMENITY_STANDARD_KEY];
  const saved: LivingAmenityStandard | null =
    savedRaw === "moto10" || savedRaw === "walk15" ? savedRaw : null;
  const [standard, setStandardState] = useRestoredState<LivingAmenityStandard>(
    saved ?? "walk15",
    saved,
    false,
  );
  const setStandard = (v: LivingAmenityStandard) => {
    setStandardState(v);
    savePref(
      LIVING_AMENITY_STANDARD_KEY,
      v,
      "生活機能分析標準保存失敗，下次開啟可能未還原",
    );
  };
  return [standard, setStandard];
}

/** 依標準取社區 13 項資料（步行 items／機車
   LIVING_AMENITY_MOTO_BY_SLUG，形狀統一為
   minutes／nearest／count；清單版第 13 項鍵「捷運」
   對應機車資料鍵「車站」）。無機車資料回 null。 */
function livingAmenityItemsFor(
  standard: LivingAmenityStandard,
  slug: string | undefined,
  walkItems: Record<string, LivingAmenityItem>,
): Record<string, { minutes: number; nearest: string; count: number | null }> | null {
  if (standard === "walk15") {
    const out: Record<
      string,
      { minutes: number; nearest: string; count: number | null }
    > = {};
    for (const [k, v] of Object.entries(walkItems))
      out[k] = { minutes: v.minutes, nearest: v.nearest, count: v.count15 };
    return out;
  }
  const moto = slug ? LIVING_AMENITY_MOTO_BY_SLUG[slug] : undefined;
  if (!moto) return null;
  const out: Record<
    string,
    { minutes: number; nearest: string; count: number | null }
  > = {};
  for (const [k, v] of Object.entries(moto)) {
    out[k] = { minutes: v.minutes, nearest: v.nearest, count: v.count10 };
    if (k === "車站") out["捷運"] = out[k];
  }
  return out;
}

/** 分鐘分級配色（v1.28.1 使用者指出舊配色誤導：時間愈大
   愈差應該用紅色、愈短愈好）：熱度色階愈短愈好、愈長
   愈紅——步行口徑 5 分內草地淺綠（深綠字）、10 分內黃
   （深棕字）、15 分內橘（深棕字）、超過 15 分鮮紅底白字
   並加「未達標」文字；機車口徑（v1.29.0）5 分內淺綠、
   10 分內黃、超過 10 分鮮紅未達標。紅綠明度拉開（淺綠
   對深紅）且標籤同時寫分鐘與分級，不只靠顏色辨識
   （使用者紅綠辨識困難）。單一版明細／摘要膠囊／清單列
   最慢／dialog／ⓘ 圖例全走這一支，不各寫一套；固定色
   底深淺模式皆可讀。 */
function livingAmenityTier(
  minutes: number,
  standard: LivingAmenityStandard = "walk15",
): {
  bg: string;
  text: string;
  label: string;
} {
  if (minutes <= 5)
    return { bg: "#b9e3a8", text: "#174d1f", label: "5 分內" };
  if (minutes <= 10)
    return { bg: "#ffe08a", text: "#5c3a00", label: "10 分內" };
  if (standard === "moto10")
    return { bg: "#c2262f", text: "#ffffff", label: "超過 10 分・未達標" };
  if (minutes <= 15)
    return { bg: "#ff9f0a", text: "#3d2200", label: "15 分內" };
  return { bg: "#c2262f", text: "#ffffff", label: "超過 15 分・未達標" };
}

/** 分鐘配色圖例（v1.28.1）：ⓘ 與單一版／dialog 底部共用，
   四級膠囊直接用 livingAmenityTier 取色，圖例與明細
   永遠一致；文字明示愈短愈好、愈長愈紅。 */
function LivingAmenityTierLegend({
  standard = "walk15",
}: {
  standard?: LivingAmenityStandard;
}) {
  const samples = standard === "moto10" ? [5, 10, 11] : [5, 10, 15, 16];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-semibold text-[var(--text)]">
        分鐘配色（{livingAmenityStandardMeta(standard).label}
        ，愈短愈好、愈長愈紅）：
      </span>
      {samples.map((sample) => {
        const tier = livingAmenityTier(sample, standard);
        return (
          <span
            key={sample}
            className="rounded-full px-2 py-0.5 text-[11px] font-bold"
            style={{ background: tier.bg, color: tier.text }}
          >
            {tier.label}
          </span>
        );
      })}
    </span>
  );
}

type LivingAmenityItemView = {
  minutes: number;
  nearest: string;
  count: number | null;
};

interface LivingAmenityRow {
  name: string;
  /** 依平均最近分鐘的排名（1 起，排序切換不改變，口徑隨標準）。 */
  rank: number;
  avg: number;
  worst: number;
  worstLabel: string;
  /** 達標門檻內項數（步行 15 分／機車 10 分）。 */
  withinThreshold: number;
  within5: number;
  items: Record<string, LivingAmenityItemView>;
}

/** 平均／最慢／達標數推導（清單版與單一版共用同一口徑，
   達標門檻隨標準：步行 15 分／機車 10 分）。 */
function deriveLivingAmenityRow(
  name: string,
  categories: LivingAmenityCategory[],
  items: Record<string, LivingAmenityItemView>,
  standard: LivingAmenityStandard = "walk15",
): LivingAmenityRow {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  const entries = categories
    .map((cat) => ({ cat, item: items[cat.key] }))
    .filter(
      (e): e is { cat: LivingAmenityCategory; item: LivingAmenityItemView } =>
        e.item != null,
    );
  const minutes = entries.map((e) => e.item.minutes);
  const worstEntry = entries.reduce((a, b) =>
    b.item.minutes > a.item.minutes ? b : a,
  );
  return {
    name,
    rank: 0,
    avg: minutes.reduce((s, m) => s + m, 0) / Math.max(1, minutes.length),
    worst: worstEntry.item.minutes,
    worstLabel: worstEntry.cat.label,
    withinThreshold: minutes.filter((m) => m <= threshold).length,
    within5: minutes.filter((m) => m <= 5).length,
    items,
  };
}

/** ⓘ 三段說明（理論由來／試算口徑／限制，清單版與單一版共用）。 */
function LivingAmenityInfo({
  title,
  theory,
  source,
  limitations,
  footer,
  extraNote,
  standard = "walk15",
}: {
  title: string;
  theory?: string[];
  source: string;
  limitations: string[];
  footer: string;
  extraNote?: string;
  /** 目前標準（配色圖例跟著切換，v1.29.0）。 */
  standard?: LivingAmenityStandard;
}) {
  return (
    <InfoPopover label={title}>
      {theory && theory.length > 0 && (
        <div>
          <p className="font-bold text-[var(--text)]">一、理論由來</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {theory.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="font-bold text-[var(--text)]">二、本次試算口徑</p>
        <p className="mt-1">{source}</p>
      </div>
      <div>
        <p className="font-bold text-[var(--text)]">三、限制</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          {limitations.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-bold text-[var(--text)]">四、分鐘配色</p>
        <p className="mt-1">
          分鐘愈短愈好、愈長愈紅：步行標準 5 分內淺綠、10
          分內黃、15 分內橘，超過 15 分紅色並標「未達標」；
          機車標準 5 分內淺綠、10 分內黃，超過 10
          分紅色標「未達標」。摘要膠囊分段配色，達標段淺綠、
          未達標段才紅、5 分內段綠色，平均與最慢依同一色階。
          標籤同時寫明分鐘數字與分級，不只靠顏色。
        </p>
        <p className="mt-1.5">
          <LivingAmenityTierLegend standard={standard} />
        </p>
      </div>
      {extraNote && <p>{extraNote}</p>}
      <p>{footer}</p>
    </InfoPopover>
  );
}

/** 理論由來短版＋核心段（v1.24.1 使用者截圖指定位置、
    v1.28.0 追加核心段）：副標正下方、摘要膠囊／摘要列上方
    兩段並列直接顯示，不只藏在 ⓘ，不擠成一整段長文字；
    段間留間隔、標籤「理論由來：」「核心：」粗體區分，
    各自自然換行。核心段依語意斷行（逗號後分行、逐字
    不變，行距 1.7 舒適閱讀），小寬不溢出不截斷，區塊
    截圖圖內同樣兩段分開。字級次於副標（13px 對副標
    14px）、dim 色深淺色皆可讀，不擠壓下方摘要與明細。
    清單版與單一版共用同一支，文案來自 life-circle-data.ts
    與 ⓘ 三段同一來源。 */
function LivingAmenityTheoryShort({
  text,
  core,
}: {
  text?: string;
  core?: string;
}) {
  if (!text && !core) return null;
  const labelOf = (value: string) => {
    const i = value.indexOf("：");
    return i > 0
      ? { label: value.slice(0, i + 1), rest: value.slice(i + 1) }
      : { label: "", rest: value };
  };
  const theory = text ? labelOf(text) : null;
  /* 核心段語意斷行：每個逗號後分一行（核心：從住家步行或
     騎腳踏車 15 分鐘內，／能到工作、採買、醫療、教育、
     休閒等日常功能，／減少長途通勤。），拼接逐字等於原文；
     v1.28.3 明確寫腳踏車，避免台灣誤解為機車。 */
  const coreClauses = core
    ? (core.match(/[^，]+，?/g) ?? [core]).filter(Boolean)
    : [];
  return (
    <>
      {theory && (
        <p className="mt-1.5 text-[13px] leading-[1.7] text-[var(--dim)]">
          {theory.label && (
            <span className="font-bold text-[var(--text)]">{theory.label}</span>
          )}
          {theory.rest}
        </p>
      )}
      {core && (
        <p className="mt-2 text-[13px] leading-[1.7] text-[var(--dim)]">
          {coreClauses.map((clause, i) => {
            const { label, rest } =
              i === 0 ? labelOf(clause) : { label: "", rest: clause };
            return (
              <span key={clause} className="block">
                {label && (
                  <span className="font-bold text-[var(--text)]">{label}</span>
                )}
                {rest}
              </span>
            );
          })}
        </p>
      )}
    </>
  );
}

/** 區塊截圖標題行（v1.28.0 使用者要求截圖要加上社區名稱）：
    只在匯出期間顯示（theme.css .export-only-title 平常
    display none、.exporting-page 期間 block），放在區塊
    最上方、標題列之上，截圖圖內看得出是哪個社區／哪份
    清單；畫面本身不顯示，不擠壓標題、截圖膠囊與摘要
    原版面。標題由呼叫端參數化傳入（screenshotTitle：
    單一版社區名稱、清單版如「北投 30 社區生活機能
    分析」），完整顯示自然換行不截斷，深淺色用 --text。 */
function SectionScreenshotTitle({ title }: { title: string }) {
  return (
    <p
      aria-hidden
      className="export-only-title mb-2 text-[17px] font-extrabold leading-snug text-[var(--text)]"
    >
      {title}
    </p>
  );
}

/** 標準切換（v1.29.0）：步行 15 分鐘／機車 10 分鐘
   segmented control，樣式比照 KingBasisSegmented（左標籤
   ＋膠囊分段），步行藍、機車橘重點色拉開且文字寫明標準；
   清單版與單一版共用，放在理論段下方、摘要上方，不擠壓
   標題／截圖／ⓘ，截圖圖內看得出目前標準。 */
function LivingAmenityStandardToggle({
  standard,
  onChange,
}: {
  standard: LivingAmenityStandard;
  onChange: (v: LivingAmenityStandard) => void;
}) {
  const activeStyle: Record<LivingAmenityStandard, CSSProperties> = {
    walk15: {
      background: "#dbeafe",
      color: "#1e40af",
      boxShadow: "inset 0 0 0 1.5px #1e40af",
    },
    moto10: {
      background: "#ffedd5",
      color: "#9a4a00",
      boxShadow: "inset 0 0 0 1.5px #d96a00",
    },
  };
  return (
    <div className="mt-3 flex items-center gap-2">
      <span className="flex h-9 w-10 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
        標準
      </span>
      <div
        className="flex min-w-0 flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label="生活機能分析標準"
      >
        {LIVING_AMENITY_STANDARDS.map((o) => {
          const isActive = standard === o.key;
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={isActive}
              aria-label={`生活機能分析標準：${o.label}`}
              onClick={() => onChange(o.key)}
              className="pressable flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm font-semibold"
              style={isActive ? activeStyle[o.key] : { color: "var(--text)" }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 達標標籤（門檻分達標／未達標／5 分內，清單列、單一版
    摘要與清單 dialog 共用同一支）。
    v1.28.2 使用者指出未全達標整顆膠囊紅底不合理（某案甲
    達標 11/13、未達標 2 項，只有 2 項未達標不該全紅）：
    改分段配色——同一顆膠囊左段「15 分達標 x/13」淺綠底
    深綠字、右段「未達標 x 項」才鮮紅底白字，全達標不
    出現紅色段；「5 分內 x/13」獨立膠囊一律草地淺綠底
    深綠字（未全在 5 分內也用綠色呈現，不再中性灰）。
    紅綠明度拉開（淺綠對深紅）且每段保留文字，不只靠
    顏色；分段相接處直角、膠囊外緣圓角，小寬自然換行
    不擠壓，截圖圖內同樣分段。 */
function LivingAmenityChips({
  withinThreshold,
  within5,
  totalCats,
  standard = "walk15",
  className = "mt-1",
}: {
  withinThreshold: number;
  within5: number;
  totalCats: number;
  standard?: LivingAmenityStandard;
  className?: string;
}) {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  const missed = totalCats - withinThreshold;
  const tier5 = livingAmenityTier(5, standard);
  const tierMissed = livingAmenityTier(threshold + 1, standard);
  return (
    <span className={`tnum ${className} flex flex-wrap gap-1.5`}>
      <span className="inline-flex overflow-hidden rounded-full text-xs font-bold">
        <span
          className="px-2 py-0.5"
          style={{ background: "#d9f0c9", color: "#1e5c26" }}
        >
          {threshold} 分達標 {withinThreshold}/{totalCats}
        </span>
        {missed > 0 && (
          <span
            className="px-2 py-0.5"
            style={{ background: tierMissed.bg, color: tierMissed.text }}
          >
            未達標 {missed} 項
          </span>
        )}
      </span>
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: tier5.bg, color: tier5.text }}
      >
        5 分內 {within5}/{totalCats}
      </span>
    </span>
  );
}

/** 平均／最慢摘要列（清單列、單一版與清單 dialog 共用）：
    平均與最慢分鐘都依 livingAmenityTier 色階上色（愈短
    愈好、超過 15 分鮮紅底白字標未達標，v1.28.2），不再
    平均純文字、最慢才上色；文字保留分鐘數字與分級。 */
function LivingAmenityAvgWorst({
  avg,
  avgDigits,
  worst,
  worstLabel,
  standard = "walk15",
}: {
  avg: number;
  /** 平均小數位數（清單列／dialog 1 位、單一版 2 位）。 */
  avgDigits: number;
  worst: number;
  worstLabel: string;
  standard?: LivingAmenityStandard;
}) {
  const avgTier = livingAmenityTier(avg, standard);
  const worstTier = livingAmenityTier(worst, standard);
  return (
    <span className="tnum mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-snug text-[var(--dim)]">
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: avgTier.bg, color: avgTier.text }}
      >
        平均最近 {avg.toFixed(avgDigits)} 分
      </span>
      <span>最慢 {worstLabel}</span>
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: worstTier.bg, color: worstTier.text }}
      >
        {worst.toFixed(1)} 分・{worstTier.label}
      </span>
    </span>
  );
}

/** 明細列（分類重點色＋文字、分鐘分級標籤、最近地點、
    門檻分鐘內收錄數；清單版 dialog 與單一版共用，分鐘／
    最近／收錄數與配色隨標準切換）。 */
function LivingAmenityItemList({
  categories,
  items,
  standard = "walk15",
}: {
  categories: LivingAmenityCategory[];
  items: Record<string, LivingAmenityItemView>;
  standard?: LivingAmenityStandard;
}) {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  return (
    <ul className="mt-3 divide-y divide-[var(--border)]">
      {categories.map((cat) => {
        const item = items[cat.key];
        if (!item) return null;
        const tier = livingAmenityTier(item.minutes, standard);
        return (
          <li key={cat.key} className="flex items-center gap-2.5 py-2.5">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                background: cat.color,
                boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-snug">
                {cat.label}
                <span className="tnum ml-2 font-semibold text-[var(--dim)]">
                  最近 {item.nearest}
                </span>
              </span>
              <span className="tnum mt-0.5 block text-xs text-[var(--dim)]">
                {item.count == null
                  ? standard === "moto10"
                    ? "最近站機車行駛"
                    : "最近站步行"
                  : `${threshold} 分鐘內收錄 ${item.count} 處`}
              </span>
            </span>
            <span
              className="tnum shrink-0 rounded-full px-2 py-1 text-xs font-bold"
              style={{ background: tier.bg, color: tier.text }}
            >
              {item.minutes.toFixed(1)} 分・{tier.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** 生活機能分析區塊截圖按鈕（v1.27.0，使用者要求按下只截
    生活機能分析那一塊）：標題列右側膠囊（CameraIcon 定版＋
    「截圖」文字，與標題列相機按鈕同玻璃樣式），清單版與
    單一版共用這一顆。走既有 useExportScreenshot 共用路徑
    scope="section" 只截區塊根節點（標題、理論由來短版、
    摘要、明細整塊；清單版含搜尋／排序／分頁當下畫面），
    預覽加系統分享、無下載、執行中變停止態附進度條與浮動
    停止膠囊、完成才 toast、轉圖前移除卡片外陰影，全部與
    整頁截圖同一套。v1.28.0 圖內最上方加截圖標題行
    （SectionScreenshotTitle，社區／清單名稱，匯出
    期間才顯示）。v1.31.0 房價比較單價排名／比較表同用這一顆
    （比照手遊營收單區塊截圖，圖內標題帶目前條件）。按鈕本身
    不入圖（data-export-exclude），
    外層固定寬度空槽留在圖裡，標題列版面與畫面一致不跳位；
    截圖不改變搜尋／排序／分頁／捲動狀態。 */
function SectionScreenshotButton({
  baseName,
  toast,
  sectionRef,
  label,
}: {
  /** 匯出檔名前綴（社區名或地區＋生活機能分析）。 */
  baseName: string;
  toast: ToastFn;
  /** 要截的區塊根節點（清單版／單一版卡片本身）。 */
  sectionRef: { current: HTMLElement | null };
  /** 閒置 aria-label（區分單一版／清單版）。 */
  label: string;
}) {
  const ctl = useExportScreenshot(baseName, toast, sectionRef, "section");
  const busy = ctl.phase === "pending" || ctl.phase === "completing";
  const pct = Math.round(ctl.progress * 100);
  const ariaLabel = busy
    ? `停止匯出截圖，目前進度 ${pct}%`
    : ctl.phase === "stopping"
      ? "匯出截圖停止中"
      : ctl.phase === "completing-error"
        ? "匯出截圖失敗"
        : label;
  return (
    <>
      <span className="flex h-10 w-[92px] shrink-0 items-center justify-center self-center">
        <button
          type="button"
          data-export-exclude=""
          aria-label={ariaLabel}
          title={busy ? ariaLabel : undefined}
          aria-busy={ctl.phase !== "idle"}
          disabled={ctl.phase === "stopping" || ctl.phase === "completing-error"}
          onClick={() => {
            if (busy) ctl.stop();
            else if (ctl.phase === "idle") void ctl.start();
          }}
          className="glass glass-capsule pressable relative flex h-10 w-full items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 text-sm font-semibold text-[var(--accent)] disabled:opacity-90"
        >
          {busy || ctl.phase === "stopping" ? (
            <span
              aria-hidden
              className="inline-flex"
              style={{ opacity: ctl.phase === "stopping" ? 0.55 : 1 }}
            >
              <StopIcon />
            </span>
          ) : ctl.phase === "completing-error" ? (
            <span aria-hidden className="font-bold" style={{ color: "var(--red)" }}>
              ✕
            </span>
          ) : (
            <CameraIcon />
          )}
          <span className="tnum whitespace-nowrap">
            {busy
              ? `停止 ${pct}%`
              : ctl.phase === "stopping"
                ? "停止中…"
                : ctl.phase === "completing-error"
                  ? "失敗"
                  : "截圖"}
          </span>
          <ActionProgressBar phase={ctl.phase} />
        </button>
      </span>
      {ctl.overlays}
    </>
  );
}

function LivingAmenityList({
  config,
  savedPrefs,
  savePref,
  toast,
  screenshotTitle,
}: {
  config: LivingAmenityConfig;
  toast: ToastFn;
  /** 截圖圖內標題（清單脈絡名稱，呼叫端傳入，v1.28.0）。 */
  screenshotTitle: string;
  /** 伺服器偏好全表（依 config.id 取本區搜尋／排序／每頁筆數）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
}) {
  const queryKey = `${HOME_MAP_LIFE_QUERY_KEY}-${config.id}`;
  const sortKey = `${HOME_MAP_LIFE_SORT_KEY}-${config.id}`;
  const perPageKey = `${HOME_MAP_LIFE_PER_PAGE_KEY}-${config.id}`;
  const sessionKey = `living-amenity-${config.id}`;
  const readSession = (): {
    query?: string;
    sort?: LifeSortRule[];
    perPage?: number;
    page?: number;
  } => {
    try {
      const raw = sessionStorage.getItem(sessionKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return parsed && typeof parsed === "object"
        ? (parsed as { query?: string; sort?: LifeSortRule[]; perPage?: number; page?: number })
        : {};
    } catch {
      return {};
    }
  };
  const writeSession = (patch: Record<string, unknown>) => {
    try {
      sessionStorage.setItem(
        sessionKey,
        JSON.stringify({ ...readSession(), ...patch }),
      );
    } catch {
      /* sessionStorage 不可用時只失去重載還原，不擋畫面 */
    }
  };
  const session0 = readSession();
  const savedQueryRaw = savedPrefs?.[queryKey];
  const savedQuery = typeof savedQueryRaw === "string" ? savedQueryRaw : null;
  const savedSort = normalizeLifeSort(savedPrefs?.[sortKey]);
  const savedPerPageRaw = savedPrefs?.[perPageKey];
  const savedPerPage =
    savedPerPageRaw === 10 ||
    savedPerPageRaw === 30 ||
    savedPerPageRaw === 50 ||
    savedPerPageRaw === 0
      ? savedPerPageRaw
      : null;
  const [query, setQueryState] = useRestoredState<string>(
    (session0.query ?? savedQuery ?? "").trim(),
    savedQuery,
    session0.query != null,
  );
  const [sort, setSortState] = useRestoredState<LifeSortRule[]>(
    normalizeLifeSort(session0.sort) ?? savedSort ?? [],
    savedSort,
    session0.sort != null,
  );
  const [perPage, setPerPageState] = useRestoredState<number>(
    session0.perPage === 10 ||
      session0.perPage === 30 ||
      session0.perPage === 50 ||
      session0.perPage === 0
      ? session0.perPage
      : (savedPerPage ?? 10),
    savedPerPage,
    session0.perPage != null,
  );
  const [page, setPageState] = useState<number>(() =>
    typeof session0.page === "number" && session0.page >= 1
      ? Math.floor(session0.page)
      : 1,
  );
  const setPage = useCallback(
    (p: number) => {
      setPageState(p);
      try {
        const raw = sessionStorage.getItem(sessionKey);
        const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        sessionStorage.setItem(sessionKey, JSON.stringify({ ...prev, page: p }));
      } catch {
        /* 同上 */
      }
    },
    [sessionKey],
  );
  const resetPage = useCallback(() => setPage(1), [setPage]);
  const queryTimerRef = useRef<number | null>(null);
  const applyQuery = (v: string) => {
    setQueryState(v);
    writeSession({ query: v });
    resetPage();
    if (queryTimerRef.current != null)
      window.clearTimeout(queryTimerRef.current);
    queryTimerRef.current = window.setTimeout(() => {
      savePref(queryKey, v.trim(), "生活機能分析搜尋保存失敗，下次開啟可能未還原");
    }, 600);
  };
  const applySort = (rules: LifeSortRule[]) => {
    setSortState(rules);
    writeSession({ sort: rules });
    savePref(sortKey, rules, "生活機能分析排序保存失敗，下次開啟可能未還原");
    resetPage();
  };
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  /* 標準切換（v1.29.0）：步行 15／機車 10，選擇存伺服器
     偏好與單一版共用；切換只換推導口徑，搜尋／排序／
     分頁／捲動全保留不閃跳。 */
  const [standard, setStandard] = useLivingAmenityStandard(
    savedPrefs,
    savePref,
  );
  const standardMeta = livingAmenityStandardMeta(standard);
  const subtitle =
    standard === "moto10"
      ? (config.subtitleMoto ?? config.subtitle)
      : config.subtitle;

  /* 推導列：平均／最慢／達標數全由分類資料算，排名依平均
     （口徑隨標準切換，排序條件同樣套目前口徑數字）。 */
  const rows = useMemo<LivingAmenityRow[]>(() => {
    const derived = config.communities.map((c) => {
      const items =
        livingAmenityItemsFor(standard, c.slug, c.items) ??
        livingAmenityItemsFor("walk15", c.slug, c.items) ??
        {};
      return deriveLivingAmenityRow(c.name, config.categories, items, standard);
    });
    [...derived]
      .sort((a, b) => a.avg - b.avg || a.name.localeCompare(b.name, "zh-Hant"))
      .forEach((r, i) => {
        r.rank = i + 1;
      });
    return derived;
  }, [config, standard]);
  const totalCats = config.categories.length;
  const summary = useMemo(() => {
    const avgs = rows.map((r) => r.avg).sort((a, b) => a - b);
    const mid = Math.floor(avgs.length / 2);
    const medianAvg =
      avgs.length === 0
        ? 0
        : avgs.length % 2 === 1
          ? (avgs[mid] ?? 0)
          : ((avgs[mid - 1] ?? 0) + (avgs[mid] ?? 0)) / 2;
    return {
      allWithinThreshold: rows.filter((r) => r.withinThreshold === totalCats)
        .length,
      allWithin5: rows.filter((r) => r.within5 === totalCats).length,
      medianAvg,
    };
  }, [rows, totalCats]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return q ? rows.filter((r) => r.name.includes(q)) : rows;
  }, [rows, query]);
  const sortOptions = useMemo<SortOptionDef<LifeSortKey>[]>(
    () => [
      { key: "avg", label: "平均最近分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "within5", label: "5 分鐘內項目數", defaultDir: "desc", descText: "多到少", ascText: "少到多" },
      { key: "worst", label: "最慢項目分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "name", label: "社區名稱", defaultDir: "asc", descText: "Z→A", ascText: "A→Z" },
    ],
    [],
  );
  const sorted = useMemo(
    () =>
      [...filtered].sort((a, b) => {
        for (const rule of sort) {
          if (rule.key === "name") {
            const d = a.name.localeCompare(b.name, "zh-Hant");
            if (d !== 0) return rule.dir === "asc" ? d : -d;
            continue;
          }
          const va = rule.key === "avg" ? a.avg : rule.key === "within5" ? a.within5 : a.worst;
          const vb = rule.key === "avg" ? b.avg : rule.key === "within5" ? b.within5 : b.worst;
          if (va !== vb) return rule.dir === "asc" ? va - vb : vb - va;
        }
        return a.avg - b.avg || a.name.localeCompare(b.name, "zh-Hant");
      }),
    [filtered, sort],
  );
  const totalPages =
    perPage === 0 ? 1 : Math.max(1, Math.ceil(sorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paged =
    perPage === 0 ? sorted : sorted.slice((safePage - 1) * perPage, safePage * perPage);
  const { capturePageAnchor, afterPageChange } = usePaginationAnchor({
    barId: `life-pagination-bar-${config.id}`,
    page: safePage,
    perPage,
  });
  const changePage = (p: number) => {
    setPage(p);
    afterPageChange();
  };
  const changePerPage = (n: number) => {
    setPerPageState(n);
    writeSession({ perPage: n });
    savePref(perPageKey, n, "生活機能分析每頁筆數保存失敗，下次開啟可能未還原");
    resetPage();
    afterPageChange();
  };

  /* 點列明細 dialog：浮動、可拖曳（標題列拖）、點外／Esc 關閉、
     背後不變灰；位置夾在畫面內。 */
  /* 只記社區名、明細由目前口徑 rows 推導：dialog 開著切換
     標準時明細跟著換（v1.29.0）。 */
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = selectedName
    ? (rows.find((r) => r.name === selectedName) ?? null)
    : null;
  const setSelected = (row: LivingAmenityRow | null) =>
    setSelectedName(row?.name ?? null);
  const [dialogPos, setDialogPos] = useState<{ left: number; top: number }>({
    left: 16,
    top: 64,
  });
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const openDetail = (row: LivingAmenityRow) => {
    const width = Math.min(400, window.innerWidth - 32);
    setDialogPos({
      left: Math.max(16, (window.innerWidth - width) / 2),
      top: Math.max(16, Math.min(96, window.innerHeight * 0.12)),
    });
    setSelected(row);
  };
  /* 捲動隔離（v1.29.4）：明細 dialog 開著鎖背景、內容自捲、
     標題拖曳列固定。 */
  useScrollLock(!!selected);
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);
  const onDialogDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragRef.current = { dx: e.clientX - dialogPos.left, dy: e.clientY - dialogPos.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDialogDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const width = Math.min(400, window.innerWidth - 32);
    setDialogPos({
      left: Math.min(
        Math.max(8, e.clientX - drag.dx),
        Math.max(8, window.innerWidth - width - 8),
      ),
      top: Math.min(Math.max(8, e.clientY - drag.dy), window.innerHeight - 80),
    });
  };
  const onDialogDragEnd = () => {
    dragRef.current = null;
  };

  const sectionRef = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={sectionRef}
      className="mt-4 rounded-3xl bg-[var(--surface)] p-4"
      data-pagination-anchor-fallback
      aria-label={`${config.title}：${subtitle}`}
    >
      <SectionScreenshotTitle
        title={`${screenshotTitle}・${standardMeta.label}`}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">{config.title}</h3>
          <p className="tnum mt-0.5 text-sm font-semibold text-[var(--dim)]">
            {subtitle}
          </p>
        </div>
        <SectionScreenshotButton
          baseName={`${config.title}-${config.areaLabel}`}
          toast={toast}
          sectionRef={sectionRef}
          label={`截圖${config.title}清單區塊`}
        />
        <LivingAmenityInfo
          title={config.title}
          theory={config.theory}
          source={config.source}
          limitations={config.limitations}
          standard={standard}
          footer={`${config.areaLabel}・試算日期 ${config.date}・共 ${rows.length} 個社區、${totalCats} 項指標（${config.categories.map((c) => c.label).join("／")}）。`}
        />
      </div>
      <LivingAmenityTheoryShort text={config.theoryShort} core={config.theoryCore} />
      <LivingAmenityStandardToggle standard={standard} onChange={setStandard} />
      <p className="tnum mt-2 text-[13px] font-semibold leading-relaxed">
        {rows.length} 社區 {totalCats} 項全數 {standardMeta.threshold}{" "}
        分鐘內達標 {summary.allWithinThreshold} 個・平均最近中位數{" "}
        {summary.medianAvg.toFixed(1)} 分・{totalCats} 項全在 5 分鐘內{" "}
        {summary.allWithin5} 社區
      </p>
      <div className="mt-3">
        <HomeSearchRow
          query={query}
          onQueryChange={applyQuery}
          queryAriaLabel={`搜尋${config.title}社區`}
          inputRef={searchInputRef}
        />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
        <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        <span className="tnum shrink-0 text-xs text-[var(--dim)]">
          符合 {sorted.length}／共 {rows.length} 個
        </span>
      </div>
      {/* v1.30.0 換跨工具共用 MultiSortPanel（同成交明細） */}
      <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
        <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
          <MultiSortPanel
            options={sortOptions}
            value={sort}
            onChange={(v) => applySort(v as LifeSortRule[])}
            defaultSummary="預設（平均最近分鐘近到遠）"
            panelLabel={`${config.title}排序條件`}
          />
        </div>
      </div>
      {sorted.length === 0 && (
        <p className="py-6 text-center text-sm leading-relaxed text-[var(--dim)]" role="status">
          沒有符合「{query.trim()}」的社區，清除搜尋看全部 {rows.length} 個。
        </p>
      )}
      <div className="mt-2 divide-y divide-[var(--border)]">
        {paged.map((r) => (
          <button
            key={r.name}
            type="button"
            aria-label={`${r.name}，${standardMeta.label}，排名第 ${r.rank}，${standardMeta.threshold} 分鐘達標 ${r.withinThreshold}/${totalCats}，5 分鐘內 ${r.within5}/${totalCats}，平均最近 ${r.avg.toFixed(1)} 分鐘，最慢${r.worstLabel} ${r.worst.toFixed(1)} 分鐘。點按看 ${totalCats} 項明細`}
            onClick={() => openDetail(r)}
            className="pressable flex w-full items-center gap-3 py-3 text-left"
          >
            <span className="tnum w-7 shrink-0 text-center text-sm font-bold text-[var(--dim)]">
              {r.rank}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold leading-snug">{r.name}</span>
              <LivingAmenityChips
                withinThreshold={r.withinThreshold}
                within5={r.within5}
                totalCats={totalCats}
                standard={standard}
              />
              <LivingAmenityAvgWorst
                avg={r.avg}
                avgDigits={1}
                worst={r.worst}
                worstLabel={r.worstLabel}
                standard={standard}
              />
            </span>
            <span aria-hidden className="shrink-0 text-[var(--dim)]">›</span>
          </button>
        ))}
      </div>
      {sorted.length > 0 && (
        <PaginationBar
          barId={`life-pagination-bar-${config.id}`}
          page={safePage}
          totalPages={totalPages}
          total={sorted.length}
          perPage={perPage}
          onPage={changePage}
          onPerPage={changePerPage}
          onCaptureAnchor={capturePageAnchor}
        />
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
        {config.date} 試算・{config.areaLabel} {rows.length} 社區・非自動更新，方法與限制看右上 ⓘ。
      </p>
      {selected &&
        createPortal(
          <>
            <div
              aria-hidden
              data-export-exclude=""
              className="fixed inset-0 z-[84] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
              onClick={() => setSelected(null)}
            />
            <div
              role="dialog"
              aria-label={`${selected.name}${config.title}明細`}
              data-export-exclude=""
              data-floating-panel=""
              className="glass-dialog pop-enter fixed z-[85] flex max-h-[calc(100dvh-32px)] w-[min(25rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl p-4 text-left"
              style={{ left: dialogPos.left, top: dialogPos.top }}
            >
              <div
                className="flex shrink-0 cursor-grab touch-none select-none items-start justify-between gap-2 active:cursor-grabbing"
                onPointerDown={onDialogDragStart}
                onPointerMove={onDialogDragMove}
                onPointerUp={onDialogDragEnd}
                onPointerCancel={onDialogDragEnd}
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-bold leading-snug">{selected.name}</p>
                  <p className="tnum mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                    {subtitle}・排名第 {selected.rank}
                  </p>
                  <LivingAmenityChips
                    withinThreshold={selected.withinThreshold}
                    within5={selected.within5}
                    totalCats={totalCats}
                    standard={standard}
                    className="mt-1.5"
                  />
                  <LivingAmenityAvgWorst
                    avg={selected.avg}
                    avgDigits={1}
                    worst={selected.worst}
                    worstLabel={selected.worstLabel}
                    standard={standard}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`關閉${selected.name}明細`}
                  onClick={() => setSelected(null)}
                  className="pressable -mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base leading-none text-[var(--dim)]"
                >
                  ✕
                </button>
              </div>
              <div
                data-floating-scroll=""
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
              >
                <LivingAmenityItemList
                  categories={config.categories}
                  items={selected.items}
                  standard={standard}
                />
                <div className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                  <LivingAmenityTierLegend standard={standard} />
                  <p className="mt-1.5">拖曳標題列可移動，點外面關閉。</p>
                </div>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

/** 單一社區模式（社區詳細頁基本資料下方）：依 slug 查試算
    資料顯示該社區摘要與 13 項明細；無資料（之後新增社區）
    顯示待試算短註，區塊不消失。 */
function LivingAmenitySingle({
  slug,
  name,
  toast,
  screenshotTitle,
  savedPrefs,
  savePref,
}: {
  slug: string;
  name: string;
  toast: ToastFn;
  /** 截圖圖內標題（社區名稱，呼叫端傳入，v1.28.0）。 */
  screenshotTitle: string;
  /** 伺服器偏好全表（標準選擇與清單版共用同一 key，v1.29.0）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const data = LIVING_AMENITY_BY_SLUG[slug];
  const categories = LIVING_AMENITY_CATEGORIES;
  const totalCats = categories.length;
  const [standard, setStandard] = useLivingAmenityStandard(
    savedPrefs,
    savePref,
  );
  const standardMeta = livingAmenityStandardMeta(standard);
  const items = data
    ? (livingAmenityItemsFor(standard, slug, data.items) ??
      livingAmenityItemsFor("walk15", slug, data.items))
    : null;
  const row =
    data && items
      ? deriveLivingAmenityRow(data.name, categories, items, standard)
      : null;
  return (
    <section
      ref={sectionRef}
      aria-label={`${name}生活機能分析`}
      className="mt-5 rounded-2xl bg-[var(--surface)] p-4"
    >
      <SectionScreenshotTitle
        title={`${screenshotTitle}・${standardMeta.label}`}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">生活機能分析</h3>
          <p className="tnum mt-0.5 text-sm font-semibold text-[var(--dim)]">
            {standard === "moto10"
              ? `機車 10 分鐘生活圈試算${LIVING_AMENITY_DATE ? `（${LIVING_AMENITY_DATE}）` : "（待試算）"}`
              : `15 分鐘生活圈試算${LIVING_AMENITY_DATE ? `（${LIVING_AMENITY_DATE}）` : "（待試算）"}`}
          </p>
        </div>
        <SectionScreenshotButton
          baseName={`${name}-生活機能分析`}
          toast={toast}
          sectionRef={sectionRef}
          label={`截圖${name}生活機能分析區塊`}
        />
        <LivingAmenityInfo
          title="生活機能分析"
          theory={LIVING_AMENITY_THEORY}
          source={LIVING_AMENITY_SOURCE}
          limitations={LIVING_AMENITY_LIMITATIONS}
          standard={standard}
          extraNote={data?.representativeNote}
          footer={`${data ? `${data.city}${data.district}・` : ""}${LIVING_AMENITY_DATE ? `試算日期 ${LIVING_AMENITY_DATE}・` : "待試算・"}${totalCats} 項指標（${categories.map((c) => c.label).join("／")}）。`}
        />
      </div>
      <LivingAmenityTheoryShort
        text={LIVING_AMENITY_THEORY_SHORT}
        core={LIVING_AMENITY_THEORY_CORE}
      />
      {row && data && items ? (
        <>
          <LivingAmenityStandardToggle
            standard={standard}
            onChange={setStandard}
          />
          <div className="mt-3">
            <LivingAmenityChips
              withinThreshold={row.withinThreshold}
              within5={row.within5}
              totalCats={totalCats}
              standard={standard}
              className=""
            />
            <LivingAmenityAvgWorst
              avg={row.avg}
              avgDigits={2}
              worst={row.worst}
              worstLabel={row.worstLabel}
              standard={standard}
            />
          </div>
          <LivingAmenityItemList
            categories={categories}
            items={items}
            standard={standard}
          />
          {data.representativeNote && (
            <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
              {data.representativeNote}
            </p>
          )}
          <div className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            <LivingAmenityTierLegend standard={standard} />
            <p className="mt-1.5">
              {LIVING_AMENITY_DATE ? `${LIVING_AMENITY_DATE} 試算` : "待試算"}・非自動更新，方法與限制看右上 ⓘ。
            </p>
          </div>
        </>
      ) : (
        <p
          className="mt-3 text-sm leading-relaxed text-[var(--dim)]"
          role="status"
        >
          待試算：此社區尚無生活機能試算資料，試算後在此顯示 {totalCats}{" "}
          項明細（{categories.map((c) => c.label).join("／")}），可切換步行
          15 分鐘／機車 10 分鐘標準。
        </p>
      )}
    </section>
  );
}

/** 生活機能分析 template 入口：清單版（捷運地圖）與單一版
    （社區詳細頁）同一元件加模式參數，共用分類設定、ⓘ
    三段說明、分鐘分級、明細列與推導。 */
function LivingAmenityAnalysis(
  props:
    | {
        mode?: "list";
        config: LivingAmenityConfig;
        savedPrefs: Record<string, unknown> | null;
        savePref: (key: string, value: unknown, errorText: string) => void;
        toast: ToastFn;
        /** 截圖圖內標題（清單脈絡名稱，v1.28.0 參數化）。 */
        screenshotTitle: string;
      }
    | {
        mode: "single";
        slug: string;
        name: string;
        toast: ToastFn;
        /** 截圖圖內標題（社區名稱，v1.28.0 參數化）。 */
        screenshotTitle: string;
        /** 伺服器偏好全表＋保存（標準選擇共用，v1.29.0）。 */
        savedPrefs: Record<string, unknown> | null;
        savePref: (key: string, value: unknown, errorText: string) => void;
      },
) {
  if (props.mode === "single")
    return (
      <LivingAmenitySingle
        slug={props.slug}
        name={props.name}
        toast={props.toast}
        screenshotTitle={props.screenshotTitle}
        savedPrefs={props.savedPrefs}
        savePref={props.savePref}
      />
    );
  return (
    <LivingAmenityList
      config={props.config}
      savedPrefs={props.savedPrefs}
      savePref={props.savePref}
      toast={props.toast}
      screenshotTitle={props.screenshotTitle}
    />
  );
}

const HomeMapTab = memo(function HomeMapTab({
  ordered,
  cityOptions,
  lifeCircleColorIndex,
  savedCity,
  savedDistrict,
  savedLifeCircle,
  savedBuilder,
  savedType,
  savedQuery,
  savedStations,
  savedWindow,
  savedPriceMode,
  savedWalkSort,
  savedWalkPerPage,
  savedMinutes,
  savedZoom,
  savedCenter,
  savedStaticView,
  savedSelection,
  savedSelectionOpen,
  savedWalkBackfill,
  savedPrefs,
  favorites,
  onToggleFavorite,
  filterBar,
  toast,
  onOpen,
}: {
  ordered: HomeProject[];
  cityOptions: FilterOption[];
  lifeCircleColorIndex: Map<string, number>;
  savedCity: string[] | null;
  savedDistrict: string[] | null;
  savedLifeCircle: string[] | null;
  savedBuilder: string[] | null;
  savedType: string[] | null;
  savedQuery: string | null;
  savedStations: string[] | null;
  savedWindow: CompareSellWindow | null;
  savedPriceMode: WalkPriceMode | null;
  savedWalkSort: WalkSortRule[] | null;
  savedWalkPerPage: number | null;
  savedMinutes: WalkMinutesSelection | null;
  savedZoom: number | null;
  savedCenter: { lat: number; lng: number } | null;
  savedStaticView: { k: number; tx: number; ty: number } | null;
  /** 社區選擇勾選還原值；null＝未存過或資料未載入（預設全選）。 */
  savedSelection: string[] | null;
  /** 社區選擇盒子展開狀態還原值；null＝未存過（預設收合）。 */
  savedSelectionOpen: boolean | null;
  /** v1.22.0 中和／永和 25 案勾選一次性回填是否已做。 */
  savedWalkBackfill: boolean | null;
  /** 伺服器偏好全表（生活機能分析 template 依 config.id 取值）。 */
  savedPrefs: Record<string, unknown> | null;
  /** 我的最愛 slug 陣列（Home 持有，與社區列表／兩比較頁同一份）。 */
  favorites: string[];
  onToggleFavorite: (slug: string) => void;
  /** 置頂搜尋卡縮起控制（Home 持有、四 tab 共用，轉交 HomeFilterCard）。 */
  filterBar: HomeFilterBarControl;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
}) {
  const queryClient = useQueryClient();
  const saveMapPref = useCallback(
    (key: string, value: unknown, errorText: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {
        toast("error", errorText);
      });
    },
    [queryClient, toast],
  );
  /* 步行社區合併清單（v1.22.0）：靜態逐筆查證清單
     WALK_COMMUNITIES ＋伺服器匯入時自動計算存 data.mrtWalk
     的社區（importData computeMrtWalk，新增社區在車站範圍
     內自動補步行資料，不再靠人工補靜態清單；同 slug 靜態
     查證值優先）。伺服器值形狀逐欄驗證，無效值略過不猜。 */
  const walkCommunities = useMemo<WalkCommunity[]>(() => {
    const bySlug = new Map(WALK_COMMUNITIES.map((c) => [c.slug, c]));
    const stationIds = new Set(WALK_STATIONS.map((st) => st.id));
    for (const p of ordered) {
      if (bySlug.has(p.slug)) continue;
      const raw = (p.data as Record<string, unknown>)["mrtWalk"];
      if (!raw || typeof raw !== "object") continue;
      const m = raw as Record<string, unknown>;
      const lat = m["lat"];
      const lng = m["lng"];
      const walkRaw = m["walk"];
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !walkRaw ||
        typeof walkRaw !== "object"
      )
        continue;
      const walk: WalkCommunity["walk"] = {};
      for (const [stationId, v] of Object.entries(
        walkRaw as Record<string, unknown>,
      )) {
        if (!stationIds.has(stationId) || !v || typeof v !== "object")
          continue;
        const w = v as Record<string, unknown>;
        if (
          typeof w["minutes"] === "number" &&
          typeof w["distanceM"] === "number" &&
          typeof w["exit"] === "number"
        )
          walk[stationId] = {
            minutes: w["minutes"],
            distanceM: w["distanceM"],
            exit: w["exit"],
          };
      }
      if (Object.keys(walk).length === 0) continue;
      bySlug.set(p.slug, {
        slug: p.slug,
        name: p.name,
        address:
          typeof m["address"] === "string" ? m["address"] : "",
        propertyType: knownPropertyType(
          (p.data as unknown as ProjInfo).propertyType,
        ),
        lat,
        lng,
        walk,
      });
    }
    return [...bySlug.values()];
  }, [ordered]);
  const walkSlugSet = useMemo(
    () => new Set(walkCommunities.map((c) => c.slug)),
    [walkCommunities],
  );
  /* 捷運地圖母體（v1.22.0 修永和區被排除）：車站所在地區
     （縣市＋行政區，由 WALK_STATIONS 推導，目前台北市北投區
     ＋新北市中和區）的社區，或已有任一車站步行資料的社區
     （永安市場站在中和區、永和區社區步行可達也進母體；
     之後新增社區伺服器自動算出步行即自動進母體，不看行政
     區邊界）。縣市／行政區／生活圈／建商／類型選項與計數
     只算母體，沒有捷運的縣市（新竹縣／新竹市等）不出現；
     車站所在縣市／行政區即使目前 0 個社區也列入選項。
     其他三 tab 篩選不受影響。 */
  const coveredOrdered = useMemo(() => {
    const covered = new Set(
      WALK_STATIONS.map((st) => `${st.city}|${st.district}`),
    );
    return ordered.filter(
      (p) =>
        covered.has(`${p.city.trim()}|${p.district.trim()}`) ||
        walkSlugSet.has(p.slug),
    );
  }, [ordered, walkSlugSet]);
  const mapCityOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of coveredOrdered) {
      const city = p.city.trim();
      if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
    }
    // 車站所在縣市即使 0 個社區也列入（計數 0），色點挑未用色。
    for (const st of WALK_STATIONS)
      if (!counts.has(st.city)) counts.set(st.city, 0);
    const usedColors = new Set<number>();
    return [...counts.entries()].map(([city, count]) => {
      let colorIndex =
        cityOptions.find((o) => o.value === city)?.colorIndex;
      if (colorIndex == null || usedColors.has(colorIndex)) {
        colorIndex = 0;
        while (usedColors.has(colorIndex)) colorIndex += 1;
      }
      usedColors.add(colorIndex);
      return { value: city, label: city, count, colorIndex };
    });
  }, [coveredOrdered, cityOptions]);
  /* 捷運站多選：預設只勾第一站周邊站群（DEFAULT_STATION_IDS，
     北投＋新北投；永安市場站遠站不預設同看），選取狀態存
     session＋伺服器偏好；全部取消是合法狀態（地圖不顯示範圍
     並提示至少選一站），不自動跳回預設。已存 id 對照目前車站
     資料驗證，新增車站自動列入多選面板、已存偏好不被覆蓋。 */
  const knownStationIds = new Set(WALK_STATIONS.map((st) => st.id));
  const sessionStations = readViewState().homeMapStations;
  const savedValidStations =
    savedStations == null
      ? null
      : savedStations.filter((id) => knownStationIds.has(id));
  const [enabledStations, setEnabledStationsState] =
    useRestoredState<string[]>(
      sessionStations != null
        ? [...new Set(sessionStations.filter((id) => knownStationIds.has(id)))]
        : savedValidStations != null &&
            (savedValidStations.length > 0 || savedStations?.length === 0)
          ? [...new Set(savedValidStations)]
          : [...DEFAULT_STATION_IDS],
      savedValidStations != null &&
        (savedValidStations.length > 0 || savedStations?.length === 0)
        ? [...new Set(savedValidStations)]
        : null,
      sessionStations != null,
    );
  /* 步行分鐘 5／10／15／全部（v1.21.0）：與其他偏好同樣存
     session＋伺服器，重進 App／切 tab 回來還原。 */
  const [minutes, setMinutesState] = useRestoredState<WalkMinutesSelection>(
    readViewState().homeMapMinutes ?? savedMinutes ?? 10,
    savedMinutes,
    readViewState().homeMapMinutes != null,
  );
  /* 社區步行清單排序＋分頁（v1.16.7，使用者指出清單太長沒照
     Skill 長清單規則）：搜尋／過濾在上方共用篩選卡（套用到
     地圖標籤與清單），清單本身補多條件排序（MultiSortPanel 共用
     template，空條件＝預設步行分鐘近到遠）與分頁（Pagination
     共用 template，預設每頁 10 筆、可選 10／30／50／全部，
     分頁區與清單同卡片）。排序條件與每頁筆數存 session＋
     伺服器偏好；頁碼存 session 重載還原。搜尋、過濾、車站、
     排序、每頁筆數改變一律回第 1 頁（resetWalkPage，呼叫點在
     各 setter）；金額日期／單價總價切換只在排序含金額／筆數
     條件時回第 1 頁（順序會變），否則保留目前頁。 */
  const [walkSort, setWalkSortState] = useRestoredState<WalkSortRule[]>(
    normalizeWalkSort(readViewState().mapWalkSort) ?? savedWalkSort ?? [],
    savedWalkSort,
    readViewState().mapWalkSort != null,
  );
  const sessionWalkPerPage = readViewState().mapWalkPerPage;
  const [walkPerPage, setWalkPerPageState] = useRestoredState<number>(
    sessionWalkPerPage === 10 ||
      sessionWalkPerPage === 30 ||
      sessionWalkPerPage === 50 ||
      sessionWalkPerPage === 0
      ? sessionWalkPerPage
      : (savedWalkPerPage ?? 10),
    savedWalkPerPage,
    sessionWalkPerPage != null,
  );
  const [walkPage, setWalkPageState] = useState<number>(() => {
    const saved = readViewState().mapWalkPage;
    return typeof saved === "number" && saved >= 1 ? Math.floor(saved) : 1;
  });
  const setWalkPage = useCallback((p: number) => {
    setWalkPageState(p);
    updateViewState({ mapWalkPage: p });
  }, []);
  const resetWalkPage = useCallback(() => setWalkPage(1), [setWalkPage]);
  const applyWalkSort = (rules: WalkSortRule[]) => {
    setWalkSortState(rules);
    updateViewState({ mapWalkSort: rules });
    saveMapPref(
      HOME_MAP_WALK_SORT_KEY,
      rules,
      "步行清單排序保存失敗，下次開啟可能未還原",
    );
    resetWalkPage();
  };
  /* 成交時間區間（標籤與清單單價／總價範圍用）：與房價比較同一
     SellWindowRow 元件與近1年口徑（sellWindowBoundsMs，以今天
     往前推算），預設近1年；獨立偏好保存。只影響金額計算，
     不影響步行範圍與社區是否顯示。 */
  const [windowFilter, setWindowState] = useRestoredState<CompareSellWindow>(
    normalizeCompareSellWindow(readViewState().mapWindow) ??
      savedWindow ??
      "1y",
    savedWindow,
    normalizeCompareSellWindow(readViewState().mapWindow) != null,
  );
  const setWindowFilter = (v: CompareSellWindow) => {
    setWindowState(v);
    // 排序含金額／筆數條件時順序會變，回第 1 頁；否則保留目前頁。
    if (walkSort.some((r) => r.key === "price" || r.key === "count"))
      resetWalkPage();
    updateViewState({ mapWindow: v });
    saveMapPref(
      HOME_MAP_WINDOW_KEY,
      v,
      "成交時間保存失敗，下次開啟可能未還原",
    );
  };
  /* 金額顯示切換：單價範圍（預設）／總價範圍，獨立偏好保存。 */
  const [priceMode, setPriceModeState] = useRestoredState<WalkPriceMode>(
    readViewState().mapPriceMode ?? savedPriceMode ?? "unit",
    savedPriceMode,
    readViewState().mapPriceMode != null,
  );
  const setPriceMode = (v: WalkPriceMode) => {
    setPriceModeState(v);
    if (walkSort.some((r) => r.key === "price" || r.key === "count"))
      resetWalkPage();
    updateViewState({ mapPriceMode: v });
    saveMapPref(
      HOME_MAP_PRICE_MODE_KEY,
      v,
      "金額顯示保存失敗，下次開啟可能未還原",
    );
  };
  /* 成交明細與獲利率／房價比較共用同一份查詢（同一快取），
     切 tab 不重抓；金額口徑與房價比較一致（classifyPriceTx）。 */
  const compare = useQuery({
    queryKey: ["profit-compare"],
    queryFn: () => api.getProfitCompare({}),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const priceState: "loading" | "error" | "ready" = compare.isPending
    ? "loading"
    : compare.isError
      ? "error"
      : "ready";
  /* 各步行社區在所選日期區間內的單價／總價範圍、中位與筆數：只算
     WALK_COMMUNITIES 的社區（之後補社區自動納入），改日期
     區間即時重算。 */
  const priceBySlug = useMemo(() => {
    const map = new Map<string, WalkPrice>();
    if (!compare.data) return map;
    const walkSlugs = walkSlugSet;
    const { fromMs, toMs } = sellWindowBoundsMs(windowFilter);
    for (const p of compare.data.projects) {
      if (!walkSlugs.has(p.slug)) continue;
      const unitPrices: number[] = [];
      const totalPrices: number[] = [];
      for (const raw of p.transactions) {
        const t: Tx = {
          ...raw,
          totalFloors: null,
          halls: null,
          baths: null,
          landPing: null,
        };
        // 單價與總價同一計入集合（口徑與房價比較一致）。
        const { excluded, ms } = classifyPriceTx(t);
        if (
          excluded != null ||
          ms == null ||
          (fromMs != null && ms < fromMs) ||
          (toMs != null && ms >= toMs) ||
          t.unitPriceWan == null ||
          !(t.totalPriceWan > 0)
        )
          continue;
        unitPrices.push(t.unitPriceWan);
        totalPrices.push(t.totalPriceWan);
      }
      const stat = (vals: number[]): WalkPriceStat => ({
        min: vals.length ? Math.min(...vals) : null,
        max: vals.length ? Math.max(...vals) : null,
        median: vals.length ? median(vals) : null,
        count: vals.length,
      });
      map.set(p.slug, { unit: stat(unitPrices), total: stat(totalPrices) });
    }
    return map;
  }, [compare.data, windowFilter, walkSlugSet]);
  /* 搜尋／縣市／行政區／生活圈／建商／類型：與其他三 tab 同一
     HomeFilterCard、獨立偏好（session＋伺服器），選項與計數由
     最新社區資料即時推導、依上層範圍連動縮小，新增社區自動
     出現；但母體只算有捷運站資料涵蓋地區的社區
     （coveredOrdered），沒有捷運的縣市／行政區／生活圈不列。
     篩選套用到地圖標籤與下方清單（符合且有步行資料才顯示），
     符合但無步行資料的社區明示待補筆數。 */
  const [query, setQueryState] = useRestoredState<string>(
    (readViewState().mapQuery ?? savedQuery ?? "").trim(),
    savedQuery,
    readViewState().mapQuery != null,
  );
  const querySaveTimerRef = useRef<number | null>(null);
  const pendingQueryRef = useRef<string | null>(null);
  const flushQuerySave = useCallback(() => {
    if (querySaveTimerRef.current != null) {
      window.clearTimeout(querySaveTimerRef.current);
      querySaveTimerRef.current = null;
    }
    const pending = pendingQueryRef.current;
    if (pending == null) return;
    pendingQueryRef.current = null;
    saveMapPref(HOME_MAP_QUERY_KEY, pending, "搜尋保存失敗，下次開啟可能未還原");
  }, [saveMapPref]);
  useEffect(() => flushQuerySave, [flushQuerySave]);
  const setQuery = (v: string) => {
    setQueryState(v);
    resetWalkPage();
    updateViewState({ mapQuery: v });
    pendingQueryRef.current = v.trim();
    if (querySaveTimerRef.current != null)
      window.clearTimeout(querySaveTimerRef.current);
    querySaveTimerRef.current = window.setTimeout(flushQuerySave, 600);
  };
  const [cityFilter, setCityState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapCity) ?? savedCity ?? [],
    savedCity,
    readViewState().mapCity != null,
  );
  const setCityFilter = (v: string[]) => {
    setCityState(v);
    resetWalkPage();
    updateViewState({ mapCity: v });
    saveMapPref(HOME_MAP_CITY_KEY, v, "縣市過濾保存失敗，下次開啟可能未還原");
  };
  const activeCities = mapCityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  const [districtFilter, setDistrictState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapDistrict) ??
      savedDistrict ??
      [],
    savedDistrict,
    readViewState().mapDistrict != null,
  );
  const setDistrictFilter = (v: string[]) => {
    setDistrictState(v);
    resetWalkPage();
    updateViewState({ mapDistrict: v });
    saveMapPref(
      HOME_MAP_DISTRICT_KEY,
      v,
      "行政區過濾保存失敗，下次開啟可能未還原",
    );
  };
  const districtScoped = coveredOrdered.filter((p) =>
    matchesCity(p, activeCities),
  );
  /* 行政區選項併入車站所在行政區（0 個社區也列，計數 0）：
     選新北市時看得到中和區，未選縣市時標「新北市・中和區」。 */
  const districtOptions = (() => {
    const options = districtOptionsFor(
      districtScoped,
      activeCities.length !== 1,
    );
    const seen = new Set(options.map((o) => o.value));
    for (const st of WALK_STATIONS) {
      if (activeCities.length > 0 && !activeCities.includes(st.city))
        continue;
      const value = `${st.city}|${st.district}`;
      if (seen.has(value)) continue;
      seen.add(value);
      options.push({
        value,
        label:
          activeCities.length !== 1
            ? `${st.city}・${st.district}`
            : st.district,
        count: 0,
      });
    }
    return options;
  })();
  const activeDistricts = districtOptions
    .map((o) => o.value)
    .filter((v) => districtFilter.includes(v));
  const activeDistrictKey = activeDistricts.join("\u0000");
  const [lifeCircleFilter, setLifeCircleState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapLifeCircle) ??
      savedLifeCircle ??
      [],
    savedLifeCircle,
    readViewState().mapLifeCircle != null,
  );
  const setLifeCircleFilter = (v: string[]) => {
    setLifeCircleState(v);
    resetWalkPage();
    updateViewState({ mapLifeCircle: v });
    saveMapPref(
      HOME_MAP_LIFE_CIRCLE_KEY,
      v,
      "生活圈過濾保存失敗，下次開啟可能未還原",
    );
  };
  const lifeCircleOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of coveredOrdered) {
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
  }, [coveredOrdered, activeCityKey, activeDistrictKey, lifeCircleColorIndex]);
  const districtFilteredCount = districtScoped.filter((p) =>
    matchesDistrict(p, activeDistricts),
  ).length;
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  const [builderFilter, setBuilderState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapBuilder) ?? savedBuilder ?? [],
    savedBuilder,
    readViewState().mapBuilder != null,
  );
  const setBuilderFilter = (v: string[]) => {
    setBuilderState(v);
    resetWalkPage();
    updateViewState({ mapBuilder: v });
    saveMapPref(
      HOME_MAP_BUILDER_KEY,
      v,
      "建商過濾保存失敗，下次開啟可能未還原",
    );
  };
  const builderScoped = coveredOrdered.filter(
    (p) =>
      matchesCity(p, activeCities) &&
      matchesDistrict(p, activeDistricts) &&
      matchesLifeCircle(p, activeLifeCircles),
  );
  const builderOptions = builderOptionsFor(builderScoped);
  const activeBuilders = builderOptions
    .map((o) => o.value)
    .filter((v) => builderFilter.includes(v));
  const [typeFilter, setTypeState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapType) ?? savedType ?? [],
    savedType,
    readViewState().mapType != null,
  );
  const setTypeFilter = (v: string[]) => {
    setTypeState(v);
    resetWalkPage();
    updateViewState({ mapType: v });
    saveMapPref(HOME_MAP_TYPE_KEY, v, "類型過濾保存失敗，下次開啟可能未還原");
  };
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  const filtering =
    query.trim().length > 0 ||
    activeCities.length > 0 ||
    activeDistricts.length > 0 ||
    activeLifeCircles.length > 0 ||
    activeBuilders.length > 0 ||
    activeTypes.length > 0;
  const matchesScope = (p: HomeProject) => {
    if (!matchesCity(p, activeCities)) return false;
    if (!matchesDistrict(p, activeDistricts)) return false;
    if (!matchesLifeCircle(p, activeLifeCircles)) return false;
    if (!matchesBuilder(p, activeBuilders)) return false;
    if (!matchesType(p, activeTypes)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleValueOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
      .toLowerCase()
      .includes(q);
  };
  // 符合目前篩選的全部社區（不論有無步行資料），供待補筆數對照。
  const scoped = coveredOrdered.filter(matchesScope);
  const clearFilters = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
  };
  /* 社區選擇（v1.17.0 使用者要求比照獲利率／房價比較）：與兩
     比較頁共用 CommunitySelectionBox＋CommunitySelectionRow
     template，勾選狀態獨立偏好（session＋伺服器，與兩比較頁
     分開記）。母體只算有捷運站資料涵蓋地區的社區
     （coveredOrdered，與上方篩選選項同母體）；未存過預設全選，
     全部取消是合法狀態（地圖與清單不顯示社區並提示勾選）。
     結果＝符合搜尋／篩選（scoped）且已勾選：地圖標籤、分鐘
     計數與步行清單同步只顯示這些；篩選外已勾選保留不清空，
     清除篩選即回來。勾選改變回步行清單第 1 頁；展開中的建案
     被取消勾選時由下方 effect 自動收合。 */
  const selectionTouchedRef = useRef(readViewState().mapSelection != null);
  const [storedSelection, setStoredSelection] = useState<string[] | null>(
    () => readViewState().mapSelection ?? savedSelection,
  );
  useEffect(() => {
    if (!selectionTouchedRef.current && savedSelection != null)
      setStoredSelection(savedSelection);
  }, [savedSelection]);
  const selected = useMemo(() => {
    const existing = new Set(coveredOrdered.map((p) => p.slug));
    return storedSelection == null
      ? coveredOrdered.map((p) => p.slug)
      : storedSelection.filter((s) => existing.has(s));
  }, [coveredOrdered, storedSelection]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const removedSelectionRef = useRef<Set<string>>(new Set());
  const saveSelection = (next: string[]) => {
    selectionTouchedRef.current = true;
    for (const slug of selected)
      if (!next.includes(slug)) removedSelectionRef.current.add(slug);
    for (const slug of next) removedSelectionRef.current.delete(slug);
    setStoredSelection(next);
    resetWalkPage();
    updateViewState({ mapSelection: next });
    saveMapPref(
      HOME_MAP_SELECTION_KEY,
      next,
      "勾選保存失敗，下次開啟可能未還原",
    );
  };
  const toggleSelection = (slug: string) =>
    saveSelection(
      selectedSet.has(slug)
        ? selected.filter((s) => s !== slug)
        : [...selected, slug],
    );
  /* 選項即時對帳（與兩比較頁同通則）：涵蓋地區新社區在同一
     session 首次出現（匯入完成、首頁資料局部更新）自動加入
     勾選，伺服器偏好被首次匯入自動加入的新 slug 也合併進來；
     使用者手動取消過的 slug 不重新加回，消失的 slug 由
     selected 過濾清理。 */
  const knownSlugsRef = useRef<Set<string> | null>(null);
  const saveSelectionRef = useRef(saveSelection);
  saveSelectionRef.current = saveSelection;
  useEffect(() => {
    const slugs = coveredOrdered.map((p) => p.slug);
    if (knownSlugsRef.current == null) {
      if (slugs.length > 0) knownSlugsRef.current = new Set(slugs);
      return;
    }
    const fresh = slugs.filter((slug) => !knownSlugsRef.current?.has(slug));
    for (const slug of fresh) knownSlugsRef.current.add(slug);
    if (fresh.length === 0 || storedSelection == null) return;
    const additions = fresh.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([
        ...storedSelection.filter((slug) => slugs.includes(slug)),
        ...additions,
      ]);
  }, [coveredOrdered, storedSelection]);
  useEffect(() => {
    if (savedSelection == null || storedSelection == null) return;
    const additions = savedSelection.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug) &&
        coveredOrdered.some((p) => p.slug === slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([...storedSelection, ...additions]);
  }, [savedSelection, storedSelection, coveredOrdered]);
  /* v1.22.0 一次性勾選回填：中和／永和 25 案補步行資料前，
     已存勾選清單裡沒有這 25 案（永和當時不在母體、中和是
     步行待補），首次進捷運地圖自動補勾並寫回填標記，之後
     手動取消不加回；未存過勾選（預設全選已含 25 案）只寫
     標記、不動勾選。 */
  const walkBackfillDoneRef = useRef(false);
  useEffect(() => {
    if (walkBackfillDoneRef.current || savedWalkBackfill) return;
    if (coveredOrdered.length === 0) return;
    walkBackfillDoneRef.current = true;
    saveMapPref(
      HOME_MAP_WALK_BACKFILL_KEY,
      true,
      "勾選回填標記保存失敗，下次開啟可能重複回填",
    );
    if (savedSelection == null) return;
    const coveredSlugs = new Set(coveredOrdered.map((p) => p.slug));
    const additions = walkCommunities
      .filter(
        (c) =>
          c.walk["yongan-market"] != null &&
          coveredSlugs.has(c.slug) &&
          !selectedSet.has(c.slug) &&
          !removedSelectionRef.current.has(c.slug),
      )
      .map((c) => c.slug);
    if (additions.length > 0)
      saveSelectionRef.current([...selected, ...additions]);
  }, [
    savedWalkBackfill,
    savedSelection,
    coveredOrdered,
    walkCommunities,
    selected,
    selectedSet,
    saveMapPref,
  ]);
  /* 社區選擇收合盒子：展開狀態存獨立伺服器偏好、預設收合
     （地圖頁已長，標題列已選數量即時更新）；首頁資料晚到時
     使用者尚未切換就套用還原值。 */
  const selectionOpenTouchedRef = useRef(false);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(
    () => savedSelectionOpen ?? false,
  );
  useEffect(() => {
    if (selectionOpenTouchedRef.current) return;
    if (savedSelectionOpen != null) setSelectionOpen(savedSelectionOpen);
  }, [savedSelectionOpen]);
  const toggleSelectionOpen = () => {
    selectionOpenTouchedRef.current = true;
    const next = !selectionOpen;
    setSelectionOpen(next);
    saveMapPref(
      HOME_MAP_SELECTION_OPEN_KEY,
      next,
      "社區選擇展開狀態保存失敗，下次開啟可能未還原",
    );
  };
  const visibleSelectedCount = scoped.filter((p) =>
    selectedSet.has(p.slug),
  ).length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;
  const allVisibleSelected =
    scoped.length > 0 && scoped.every((p) => selectedSet.has(p.slug));
  const selectVisible = () =>
    saveSelection([...new Set([...selected, ...scoped.map((p) => p.slug)])]);
  const allSelected =
    coveredOrdered.length > 0 && selected.length >= coveredOrdered.length;
  const someSelected = selected.length > 0 && !allSelected;
  const toggleSelectAll = () =>
    saveSelection(allSelected ? [] : coveredOrdered.map((p) => p.slug));
  /* 勾選列右側步行資訊：已選車站中較近一站分鐘（與地圖標籤
     分級色同款）；無步行資料寫待補、尚未選站明示，不猜分鐘。 */
  const walkBySlug = useMemo(
    () => new Map(walkCommunities.map((c) => [c.slug, c])),
    [walkCommunities],
  );
  const colorIndexBySlug = useMemo(
    () => new Map(ordered.map((p, i) => [p.slug, i % 9])),
    [ordered],
  );
  /* 已保存篩選若含沒有捷運地區的值（例如舊版選過新竹縣），
     自動清除並存回，不留看不見的已選；只對照涵蓋地區母體，
     上層篩選縮小範圍內的保留偏好做法不變。資料未載入
     （ordered 空）不修剪，避免誤清。 */
  useEffect(() => {
    if (ordered.length === 0) return;
    const prune = (
      values: string[],
      valid: Set<string>,
      apply: (v: string[]) => void,
    ) => {
      const next = values.filter((v) => valid.has(v));
      if (next.length !== values.length) apply(next);
    };
    prune(
      cityFilter,
      new Set(mapCityOptions.map((o) => o.value)),
      setCityFilter,
    );
    prune(
      districtFilter,
      new Set([
        ...districtOptionsFor(coveredOrdered, true).map((o) => o.value),
        // 車站所在行政區即使 0 個社區也是合法已選，不修剪。
        ...WALK_STATIONS.map((st) => `${st.city}|${st.district}`),
      ]),
      setDistrictFilter,
    );
    prune(
      lifeCircleFilter,
      new Set(coveredOrdered.map(lifeCircleValueOf).filter(Boolean)),
      setLifeCircleFilter,
    );
    prune(
      builderFilter,
      new Set(builderOptionsFor(coveredOrdered).map((o) => o.value)),
      setBuilderFilter,
    );
    prune(
      typeFilter,
      new Set(typeOptionsFor(coveredOrdered).map((o) => o.value)),
      setTypeFilter,
    );
    // setters 每 render 重建、以篩選值與母體為相依即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ordered,
    coveredOrdered,
    mapCityOptions,
    cityFilter,
    districtFilter,
    lifeCircleFilter,
    builderFilter,
    typeFilter,
  ]);
  /* 縮放倍率與中心：與其他偏好同樣存 session＋伺服器，重進
     還原；重置位置回預設倍率＋車站中心並清除縮放／中心偏好。
     中心未自訂時用進地圖當下各站 center 平均（凍結，改選
     車站不跳回新站中心，重置位置才回車站中心）。互動地圖元件不回報
     內部平移／雙指縮放，另在外層捕捉手勢估算倍率與中心
     保存（見 mapGestureHandlers）；靜態備援圖的平移／縮放
     另存 staticView。 */
  const [zoom, setZoomState, markZoomTouched] = useRestoredState<number>(
    readViewState().mapZoom ?? savedZoom ?? MAP_ZOOM_DEFAULT,
    savedZoom,
    readViewState().mapZoom != null,
  );
  const [customCenter, setCustomCenterState, markCenterTouched] =
    useRestoredState<{ lat: number; lng: number } | null>(
      readViewState().mapCenter !== undefined
        ? (readViewState().mapCenter ?? null)
        : savedCenter,
      savedCenter,
      readViewState().mapCenter !== undefined,
    );
  const [staticView, setStaticViewState] = useRestoredState<{
    k: number;
    tx: number;
    ty: number;
  } | null>(
    readViewState().mapStaticView ?? savedStaticView,
    savedStaticView,
    readViewState().mapStaticView != null,
  );
  const saveCenter = (v: { lat: number; lng: number } | null) => {
    setCustomCenterState(v);
    updateViewState({ mapCenter: v });
    saveMapPref(
      HOME_MAP_CENTER_KEY,
      v,
      "地圖中心保存失敗，下次開啟可能未還原",
    );
  };
  const saveZoom = (v: number) => {
    setZoomState(v);
    updateViewState({ mapZoom: v });
    saveMapPref(
      HOME_MAP_ZOOM_KEY,
      v,
      "地圖縮放保存失敗，下次開啟可能未還原",
    );
  };
  const staticViewSaveTimerRef = useRef<number | null>(null);
  const pendingStaticViewRef = useRef<{
    k: number;
    tx: number;
    ty: number;
  } | null>(null);
  const flushStaticViewSave = useCallback(() => {
    if (staticViewSaveTimerRef.current != null) {
      window.clearTimeout(staticViewSaveTimerRef.current);
      staticViewSaveTimerRef.current = null;
    }
    const pending = pendingStaticViewRef.current;
    if (pending == null) return;
    pendingStaticViewRef.current = null;
    saveMapPref(
      HOME_MAP_STATIC_VIEW_KEY,
      pending,
      "地圖視角保存失敗，下次開啟可能未還原",
    );
  }, [saveMapPref]);
  useEffect(() => flushStaticViewSave, [flushStaticViewSave]);
  const saveStaticView = useCallback(
    (v: { k: number; tx: number; ty: number }) => {
      setStaticViewState(v);
      updateViewState({ mapStaticView: v });
      pendingStaticViewRef.current = v;
      if (staticViewSaveTimerRef.current != null)
        window.clearTimeout(staticViewSaveTimerRef.current);
      staticViewSaveTimerRef.current =
        window.setTimeout(flushStaticViewSave, 600);
    },
    // setStaticViewState 為 useRestoredState 穩定 setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flushStaticViewSave],
  );
  const [resetKey, setResetKey] = useState(0);
  /* 展開完整資訊的社區（slug，null＝全部只顯示名稱）：同一時間
     最多一個，不保存偏好，重進地圖預設全部收合。 */
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const toggleSelectSlug = (slug: string) =>
    setSelectedSlug((cur) => (cur === slug ? null : slug));
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [darkMap, setDarkMap] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setDarkMap(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  const stations = useMemo(
    () => WALK_STATIONS.filter((st) => enabledStations.includes(st.id)),
    // enabledStations 以內容 key 代表，避免陣列身分變動連動重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabledStations.join(",")],
  );
  const stationNames = stations.map((st) => st.name).join("／");
  // 視角中心：保存的自訂中心優先，否則顯示中各站 center 平均
  // （單站就是該站中心）；全部取消勾選時用預設站群中心，
  // 底圖照常、不顯示範圍。
  const centerStations =
    stations.length > 0
      ? stations
      : WALK_STATIONS.filter((st) => DEFAULT_STATION_IDS.includes(st.id));
  const stationCenter = {
    lat:
      centerStations.reduce((sum, st) => sum + st.center.lat, 0) /
      centerStations.length,
    lng:
      centerStations.reduce((sum, st) => sum + st.center.lng, 0) /
      centerStations.length,
  };
  /* 無自訂中心時的預設中心凍結在進地圖當下：改選車站不改
     center prop，地圖不跳回新站中心（重置位置才回車站中心）。 */
  const defaultCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  if (defaultCenterRef.current == null)
    defaultCenterRef.current = stationCenter;
  const center = customCenter ?? defaultCenterRef.current;
  /* 互動地圖手勢視角保存：MapViewer 不回報內部平移／pinch／
     滾輪後的倍率與中心，在地圖外層捕捉手勢位移估算新視角
     （拖動位移換算經緯度、雙指距離比換算 zoom、滾輪估算），
     只寫 session＋伺服器偏好、不即時改 zoom／center props
     （避免地圖重繪跳動），重進 App／切 tab 回來以保存視角
     還原；原生加減按鈕（每次 ±1 級）以 onClickCapture 辨識
     maplibregl-ctrl-zoom-in／out 後併入同一保存邏輯，回到
     車站走 saveZoom／saveCenter 即時套用並同步 viewportRef，
     後續手勢從最新視角累計。 */
  const viewportRef = useRef({ zoom, center });
  useEffect(() => {
    viewportRef.current = { zoom, center };
    // center 每 render 新物件，以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, center.lat, center.lng]);
  const gestureRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    dragX: number;
    dragY: number;
    pinchDist: number;
    pinchZoom: number;
    wheelZoom: number;
  }>({ pointers: new Map(), dragX: 0, dragY: 0, pinchDist: 0, pinchZoom: 0, wheelZoom: 0 });
  /* 點地圖建案標籤直接展開（v1.16.4 使用者附截圖要求：點
     該社區標籤就要直接顯示該社區那種完整資訊）。原本只靠
     MapViewer onSelectPlace 回報：標籤膠囊偏移在標記點外、
     熱區只有膠囊本身，觸控輕點稍有位移就被地圖拖動手勢
     吃掉、click 不一定送達，實機點標籤常沒反應、要改點
     清單。改由外層自己辨識輕點：marker HTML 標籤與色點
     帶 data-walk-slug，pointerdown 記下點到的建案，位移
     ≤12px、600ms 內放開就立刻 toggleSelectSlug 展開／
     收合（點別的建案前一個自動收回），不等 click；隨後
     送達的 click 在 capture 階段擋掉，避免 MapViewer 再
     toggle 一次把剛展開的收回去。從標籤拖動（位移>12px）
     或雙指縮放不觸發、照常平移縮放；點空白／出口仍走
     onSelectPlace 收合。selectedIndex prop 同步把展開狀態
     送回 MapViewer 重畫 marker，不重掛地圖。 */
  const labelTapRef = useRef<{
    slug: string;
    x: number;
    y: number;
    t: number;
    pointerId: number;
  } | null>(null);
  const suppressLabelClickUntilRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const walkSlugOf = (target: EventTarget | null): string | null => {
    const el = target as HTMLElement | null;
    return el?.closest?.("[data-walk-slug]")?.getAttribute("data-walk-slug") ?? null;
  };
  const viewportSaveTimerRef = useRef<number | null>(null);
  const persistViewport = useCallback(() => {
    const g = gestureRef.current;
    const moved = Math.hypot(g.dragX, g.dragY);
    if (moved < 8 && Math.abs(g.pinchZoom) < 0.02 && Math.abs(g.wheelZoom) < 0.02)
      return;
    const cur = viewportRef.current;
    const nextZoom = Math.min(
      MAP_ZOOM_MAX,
      Math.max(MAP_ZOOM_MIN, cur.zoom + g.pinchZoom + g.wheelZoom),
    );
    const world = 256 * 2 ** nextZoom;
    const nextCenter = {
      lat:
        cur.center.lat +
        (g.dragY * 360 * Math.cos((cur.center.lat * Math.PI) / 180)) / world,
      lng: cur.center.lng - (g.dragX * 360) / world,
    };
    viewportRef.current = { zoom: nextZoom, center: nextCenter };
    /* 標記視角已操作：保存回寫的偏好不得再被 useRestoredState
       當晚到還原值套回 zoom／center props，否則 MapViewer 整張
       重掛、視角跳回估算值（v1.16.2 閃跳／疑似重置根因）。 */
    markZoomTouched();
    markCenterTouched();
    g.dragX = 0;
    g.dragY = 0;
    g.pinchZoom = 0;
    g.wheelZoom = 0;
    updateViewState({ mapZoom: nextZoom, mapCenter: nextCenter });
    if (viewportSaveTimerRef.current != null)
      window.clearTimeout(viewportSaveTimerRef.current);
    viewportSaveTimerRef.current = window.setTimeout(() => {
      saveMapPref(
        HOME_MAP_ZOOM_KEY,
        nextZoom,
        "地圖縮放保存失敗，下次開啟可能未還原",
      );
      saveMapPref(
        HOME_MAP_CENTER_KEY,
        nextCenter,
        "地圖中心保存失敗，下次開啟可能未還原",
      );
    }, 500);
  }, [saveMapPref, markZoomTouched, markCenterTouched]);
  /* 必須換 overlays 的操作（改分鐘／車站）會讓 MapViewer 重掛：
     先把 zoom／center props 同步到手勢估算的目前視角，重掛落在
     目前位置、不跳回進地圖時的初始視角。 */
  const syncCameraToEstimate = () => {
    const est = viewportRef.current;
    if (est.zoom !== zoom) setZoomState(est.zoom);
    if (est.center.lat !== center.lat || est.center.lng !== center.lng)
      setCustomCenterState(est.center);
  };
  const mapGestureHandlers = {
    onPointerDownCapture: (e: ReactPointerEvent) => {
      const g = gestureRef.current;
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pointers.size === 1)
        pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      else suppressLabelClickUntilRef.current = Date.now() + 700;
      const slug = g.pointers.size === 1 ? walkSlugOf(e.target) : null;
      labelTapRef.current = slug
        ? { slug, x: e.clientX, y: e.clientY, t: Date.now(), pointerId: e.pointerId }
        : null;
      if (g.pointers.size === 2) {
        const [a, b] = [...g.pointers.values()];
        g.pinchDist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
      }
    },
    onPointerMoveCapture: (e: ReactPointerEvent) => {
      const tap = labelTapRef.current;
      if (
        tap &&
        tap.pointerId === e.pointerId &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12
      )
        labelTapRef.current = null;
      const g = gestureRef.current;
      const prev = g.pointers.get(e.pointerId);
      if (!prev) return;
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pointers.size === 2 && g.pinchDist > 0) {
        const [a, b] = [...g.pointers.values()];
        const dist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
        if (dist > 0) g.pinchZoom += Math.log2(dist / g.pinchDist);
        g.pinchDist = dist;
      } else if (g.pointers.size === 1) {
        g.dragX += e.clientX - prev.x;
        g.dragY += e.clientY - prev.y;
      }
    },
    onPointerUpCapture: (e: ReactPointerEvent) => {
      const tap = labelTapRef.current;
      labelTapRef.current = null;
      const downPos = pointerDownPosRef.current;
      if (
        downPos &&
        Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 12
      )
        // 拖動平移結束後送達的 click 不算點標籤，不誤觸展開。
        suppressLabelClickUntilRef.current = Date.now() + 700;
      if (
        tap &&
        tap.pointerId === e.pointerId &&
        Date.now() - tap.t <= 600 &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 12
      ) {
        suppressLabelClickUntilRef.current = Date.now() + 700;
        toggleSelectSlug(tap.slug);
      }
      const g = gestureRef.current;
      g.pointers.delete(e.pointerId);
      if (g.pointers.size === 0) persistViewport();
    },
    onPointerCancelCapture: (e: ReactPointerEvent) => {
      labelTapRef.current = null;
      const g = gestureRef.current;
      g.pointers.delete(e.pointerId);
      if (g.pointers.size === 0) persistViewport();
    },
    onWheelCapture: (e: ReactWheelEvent) => {
      gestureRef.current.wheelZoom += -e.deltaY * 0.005;
      if (viewportSaveTimerRef.current != null)
        window.clearTimeout(viewportSaveTimerRef.current);
      viewportSaveTimerRef.current = window.setTimeout(persistViewport, 500);
    },
    // 原生加減按鈕：MapViewer 不回報倍率，點擊時辨識按鈕類別，
    // 以每次 ±1 級併入 wheelZoom 走同一 persistViewport 保存
    // （只寫偏好、不改 zoom prop，地圖本身已由原生控制縮放）。
    onClickCapture: (e: ReactMouseEvent) => {
      if (Date.now() < suppressLabelClickUntilRef.current) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const slug = walkSlugOf(e.target);
      if (slug) {
        // 沒有經過 pointer 輕點辨識的 click（例如滑鼠長按後
        // 放開、鍵盤合成點擊）：一樣直接展開，並擋掉
        // MapViewer 的 marker click 避免 toggle 兩次。
        e.stopPropagation();
        e.preventDefault();
        toggleSelectSlug(slug);
        return;
      }
      const el = e.target as HTMLElement | null;
      const zoomIn = el?.closest?.(".maplibregl-ctrl-zoom-in");
      const zoomOut = el?.closest?.(".maplibregl-ctrl-zoom-out");
      if (!zoomIn && !zoomOut) return;
      gestureRef.current.wheelZoom += zoomIn ? 1 : -1;
      persistViewport();
    },
  };
  // 只顯示符合目前篩選、已勾選（社區選擇）、App 仍存在、且對
  // 顯示中車站有步行資料的社區（刪掉、篩掉或取消勾選的不留在
  // 地圖上）；名稱／類型以 App 現有資料為準，座標與分鐘用預先
  // 計算值。walk 只填已計算的車站，沒算的站自動略過，之後補
  // 資料直接多顯示。地圖標籤、分鐘計數與步行清單共用這一份。
  const communities = useMemo(() => {
    const scopedBySlug = new Map(
      scoped.filter((p) => selectedSet.has(p.slug)).map((p) => [p.slug, p]),
    );
    return walkCommunities.flatMap((c) => {
      const project = scopedBySlug.get(c.slug);
      if (!project) return [];
      const candidates = stations.filter((st) => c.walk[st.id] != null);
      if (candidates.length === 0) return [];
      // 標籤與排序用顯示中較近的一站，清單同時列各站。
      const nearest = candidates.reduce((best, st) =>
        (c.walk[st.id]?.minutes ?? Infinity) <
        (c.walk[best.id]?.minutes ?? Infinity)
          ? st
          : best,
      );
      const nearestWalk = c.walk[nearest.id];
      if (!nearestWalk) return [];
      const price = priceBySlug.get(c.slug) ?? null;
      const label = walkPriceLabel(price, priceMode, priceState);
      return [
        {
          ...c,
          name: project.name,
          walkInfo: {
            stationId: nearest.id,
            stationName: nearest.name,
            stationShort: nearest.shortName,
            ...nearestWalk,
          } satisfies WalkNearest,
          price,
          priceText: label.text,
          priceMuted: label.muted,
        },
      ];
    }).sort((a, b) => a.walkInfo.minutes - b.walkInfo.minutes);
    // scoped／stations 每 render 新陣列，以內容 key 代表相依；
    // 金額隨日期區間／單價總價切換／明細載入即時重算，社區
    // 是否顯示不受日期區間影響（區間內無成交仍顯示）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scoped.map((p) => p.slug).join(","),
    selected.join(","),
    enabledStations.join(","),
    priceBySlug,
    priceMode,
    priceState,
  ]);
  // 符合篩選且已勾選、但尚無步行資料（或對顯示中車站未計算）
  // 的社區數；未勾選的不算待補。
  const pendingWalkCount = visibleSelectedCount - communities.length;
  const visibleBySlug = useMemo(
    () => new Map(communities.map((c) => [c.slug, c])),
    [communities],
  );
  /* 篩選／車站改變導致展開中的建案被隱藏時自動收合；仍顯示
     就保留展開，不因清單重排跳掉。 */
  useEffect(() => {
    if (selectedSlug != null && !visibleBySlug.has(selectedSlug))
      setSelectedSlug(null);
  }, [selectedSlug, visibleBySlug]);
  const counts = useMemo(
    () => ({
      within5: communities.filter((c) => c.walkInfo.minutes <= 5).length,
      within10: communities.filter((c) => c.walkInfo.minutes <= 10).length,
      within15: communities.filter((c) => c.walkInfo.minutes <= 15).length,
      over10: communities.filter((c) => c.walkInfo.minutes > 10).length,
      // 「全部」膠囊計數＝地圖顯示社區總數（不把三範圍重複加總）
      total: communities.length,
    }),
    [communities],
  );
  /* 步行清單排序選項（共用 MultiSortPanel）：金額標籤隨
     單價／總價切換，排序值用中位數、缺值（區間內無成交）
     永遠排最後不論升降；空條件＝預設步行分鐘近到遠，最後
     一律以分鐘近到遠＋名稱作穩定 tie-breaker。地圖標籤與
     分鐘計數不受清單排序影響，只排下方清單。 */
  const walkSortOptions = useMemo<SortOptionDef<WalkSortKey>[]>(
    () => [
      { key: "minutes", label: "步行分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "distance", label: "步行距離", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      {
        key: "price",
        label: priceMode === "unit" ? "單價中位" : "總價中位",
        defaultDir: "desc",
        descText: "高到低",
        ascText: "低到高",
      },
      { key: "count", label: "成交筆數", defaultDir: "desc", descText: "多到少", ascText: "少到多" },
      { key: "name", label: "社區名稱", defaultDir: "asc", descText: "Z→A", ascText: "A→Z" },
    ],
    [priceMode],
  );
  const sortedCommunities = useMemo(() => {
    const valueOf = (
      c: (typeof communities)[number],
      key: WalkSortKey,
    ): number | null => {
      switch (key) {
        case "minutes":
          return c.walkInfo.minutes;
        case "distance":
          return c.walkInfo.distanceM;
        case "price":
          return c.price?.[priceMode].median ?? null;
        case "count":
          return c.price && c.price[priceMode].count > 0
            ? c.price[priceMode].count
            : null;
        case "name":
          return null;
      }
    };
    return [...communities].sort((a, b) => {
      for (const rule of walkSort) {
        if (rule.key === "name") {
          const d = a.name.localeCompare(b.name, "zh-Hant");
          if (d !== 0) return rule.dir === "asc" ? d : -d;
          continue;
        }
        const va = valueOf(a, rule.key);
        const vb = valueOf(b, rule.key);
        if (va == null && vb == null) continue;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va !== vb) return rule.dir === "asc" ? va - vb : vb - va;
      }
      return (
        a.walkInfo.minutes - b.walkInfo.minutes ||
        a.name.localeCompare(b.name, "zh-Hant")
      );
    });
  }, [communities, walkSort, priceMode]);
  const walkTotalPages =
    walkPerPage === 0
      ? 1
      : Math.max(1, Math.ceil(sortedCommunities.length / walkPerPage));
  const walkSafePage = Math.min(walkPage, walkTotalPages);
  const pagedCommunities =
    walkPerPage === 0
      ? sortedCommunities
      : sortedCommunities.slice(
          (walkSafePage - 1) * walkPerPage,
          walkSafePage * walkPerPage,
        );
  /* 換頁不跳位（共用 usePaginationAnchor）：分頁列 id 與版號
     歷程分開，短頁改捲到清單卡片頂部（data 屬性標記）。 */
  const {
    capturePageAnchor: captureWalkAnchor,
    afterPageChange: afterWalkPageChange,
  } = usePaginationAnchor({
    barId: "walk-pagination-bar",
    page: walkSafePage,
    perPage: walkPerPage,
  });
  const changeWalkPage = (p: number) => {
    setWalkPage(p);
    afterWalkPageChange();
  };
  const changeWalkPerPage = (n: number) => {
    setWalkPerPageState(n);
    updateViewState({ mapWalkPerPage: n });
    saveMapPref(
      HOME_MAP_WALK_PER_PAGE_KEY,
      n,
      "步行清單每頁筆數保存失敗，下次開啟可能未還原",
    );
    resetWalkPage();
    afterWalkPageChange();
  };
  /* 點地圖標籤展開的社區若不在目前頁，清單自動跳到它所在頁
     （只在選取改變當下跳一次，之後手動換頁不被拉回）；點清單
     列選取的本來就在目前頁，不觸發跳頁。 */
  const prevSelectedSlugRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSelectedSlugRef.current;
    prevSelectedSlugRef.current = selectedSlug;
    if (selectedSlug == null || selectedSlug === prev) return;
    if (walkPerPage === 0) return;
    const idx = sortedCommunities.findIndex((c) => c.slug === selectedSlug);
    if (idx < 0) return;
    const targetPage = Math.floor(idx / walkPerPage) + 1;
    if (targetPage !== walkSafePage) setWalkPage(targetPage);
    // walkSafePage 只作當下比對，不入相依避免手動換頁被拉回
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSlug, sortedCommunities, walkPerPage, setWalkPage]);
  /* 標籤避讓只依名稱、對全部社區算一次：篩選／價格／日期／
     展開收合都不重算，標籤不跳位；只有視角 props 真的改變
     （重置／還原／改分鐘車站同步視角）才重算。 */
  const labelOffsetBySlug = useMemo(() => {
    const placed = placeWalkLabels(
      walkCommunities.map((c) => ({
        lat: c.lat,
        lng: c.lng,
        labelWidth: walkLabelWidth(c.name),
        labelHeight: WALK_LABEL_HEIGHT,
      })),
      center,
      zoom,
      [
        ...WALK_STATIONS.flatMap((st) => exitLabelObstacles(st, center, zoom)),
        // 左上重置位置膠囊（約 104×44）障礙區，標籤不被擋
        { x1: -172, y1: -264, x2: -58, y2: -208 },
      ],
    );
    return new Map(walkCommunities.map((c, i) => [c.slug, placed[i]]));
    // center 以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng, zoom, walkCommunities]);
  /* places 固定全部社區＋全部出口、標籤只放名稱：MapViewer 以
     places 標籤／座標判斷是否整張重掛，固定不變後篩選、價格
     載入、改日期、切單價總價都不重掛地圖；顯示與否與展開
     內容由 marker 依目前狀態決定。 */
  const places = useMemo(
    () => [
      ...walkCommunities.map((c) => ({
        label: c.name,
        lat: c.lat,
        lng: c.lng,
      })),
      ...WALK_STATIONS.flatMap((st) =>
        st.exits.map((e) => ({
          label: `${st.name}出口${e.no}`,
          lat: e.lat,
          lng: e.lng,
        })),
      ),
    ],
    [walkCommunities],
  );
  const exitsFlat = useMemo(
    () =>
      WALK_STATIONS.flatMap((st) =>
        st.exits.map((e) => ({ station: st, no: e.no })),
      ),
    [],
  );
  const selectedPlaceIndex =
    selectedSlug == null
      ? null
      : walkCommunities.findIndex((c) => c.slug === selectedSlug);
  /* marker 內容（顯示／隱藏、展開金額）只在選取改變時由地圖
     元件重畫；篩選或金額改變時短暫切 selectedIndex 到 -1 再
     切回，觸發 marker 重畫但不重掛地圖、圖磚與視角不動。 */
  const [markerPulse, setMarkerPulse] = useState(false);
  const markerContentKey = communities
    .map(
      (c) =>
        `${c.slug}|${c.name}|${c.walkInfo.stationShort}|${c.walkInfo.minutes}|${c.priceText}`,
    )
    .join(";");
  const markerKeyRef = useRef(markerContentKey);
  useEffect(() => {
    if (markerKeyRef.current === markerContentKey) return;
    markerKeyRef.current = markerContentKey;
    setMarkerPulse(true);
  }, [markerContentKey]);
  useEffect(() => {
    if (!markerPulse) return;
    const id = requestAnimationFrame(() => setMarkerPulse(false));
    return () => cancelAnimationFrame(id);
  }, [markerPulse]);
  const overlays = useMemo(() => {
    /* 一站一圈（v1.17.1 使用者截圖：只選北投站卻看到兩種框）：
       polygons 已是全站出口聯集合併後的 MultiPolygon，每站每
       分鐘只送一個 Feature，fill 均勻、line 只畫聯集外框，
       出口之間的交界線不出現；多站同選才有各站一圈（北投
       實線、新北投虛線、永安市場點線）。
       「全部」（v1.21.0）三分鐘由大到小疊：先全部站 15 分鐘
       淺黃、再 10 分鐘藍、最後 5 分鐘深橘，內圈不被外圈或
       他站外圈遮住；邊框加粗到 2.3 分圈，深橘／藍／淺黃
       明度色相拉開（WALK_LAYER_STYLE）。 */
    return walkLayersFor(minutes).flatMap((m) => {
      const style = darkMap ? WALK_LAYER_STYLE_DARK[m] : WALK_LAYER_STYLE[m];
      return stations.map((st) => ({
        id: `walk-${st.id}-${m}`,
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { minutes: m, station: st.name },
              geometry: {
                type: "MultiPolygon",
                coordinates: st.polygons[m],
              },
            },
          ],
        },
        layers: [
          {
            id: `walk-${st.id}-${m}-fill`,
            type: "fill",
            source: `walk-${st.id}-${m}`,
            paint: { "fill-color": style.fill, "fill-opacity": 1 },
          },
          {
            id: `walk-${st.id}-${m}-line`,
            type: "line",
            source: `walk-${st.id}-${m}`,
            paint: {
              "line-color": style.line,
              "line-width": minutes === "all" ? 2.3 : 1.8,
              "line-opacity": 0.95,
              ...(st.lineStyle === "dashed"
                ? { "line-dasharray": [2, 1.6] }
                : st.lineStyle === "dotted"
                  ? { "line-dasharray": [0.5, 1.5] }
                  : {}),
            },
          },
        ],
      }));
    });
  }, [stations, minutes, darkMap]);
  /* 捷運站多選變更：依車站資料順序正規化，存 session＋伺服器
     偏好；全部取消不擋，地圖改不顯示範圍並提示至少選一站。 */
  const setStations = (next: string[]) => {
    const normalized = WALK_STATIONS.map((st) => st.id).filter((id) =>
      next.includes(id),
    );
    syncCameraToEstimate();
    setEnabledStationsState(normalized);
    resetWalkPage();
    updateViewState({ homeMapStations: normalized });
    saveMapPref(
      HOME_MAP_STATIONS_KEY,
      normalized,
      "捷運站選取保存失敗，下次開啟可能未還原",
    );
    /* 改選近站保留目前視角不跳回站中心（重置位置才回車站
       中心）；新勾選的站距目前中心超過 3 公里（永安市場站
       與北投相距約 15 公里）時自動移圖到新站並保存視角，
       不然範圍在畫面外、選了也看不到。展開中的建案若被
       隱藏由上方 effect 自動收合。 */
    const added = WALK_STATIONS.filter(
      (st) =>
        normalized.includes(st.id) && !enabledStations.includes(st.id),
    );
    const farAdded = added.filter(
      (st) => walkDistanceM(st.center, center) > 3000,
    );
    if (farAdded.length > 0) {
      const fit = walkFitView(farAdded);
      defaultCenterRef.current = fit.center;
      saveCenter(fit.center);
      saveZoom(fit.zoom);
      viewportRef.current = { zoom: fit.zoom, center: fit.center };
    }
  };
  const switchMinutes = (m: WalkMinutesSelection) => {
    syncCameraToEstimate();
    setMinutesState(m);
    updateViewState({ homeMapMinutes: m });
    saveMapPref(
      HOME_MAP_MINUTES_KEY,
      m,
      "步行分鐘保存失敗，下次開啟可能未還原",
    );
  };
  /* 重置位置（v1.16.1，使用者要求；原回到車站改名整合為
     這一顆）：中心與縮放回預設視角（walkFitView 框住全部
     已選車站：單區中心平均＋預設倍率，跨區同選縮小到全部
     入鏡），視角存回偏好（下次進來就是這個預設視角），
     靜態視角偏好清除；之後再縮放平移才重新記住。待保存的
     手勢計時與累計一併取消，避免舊視角在重置後又被寫回。 */
  const resetView = () => {
    if (viewportSaveTimerRef.current != null) {
      window.clearTimeout(viewportSaveTimerRef.current);
      viewportSaveTimerRef.current = null;
    }
    const g = gestureRef.current;
    g.dragX = 0;
    g.dragY = 0;
    g.pinchZoom = 0;
    g.wheelZoom = 0;
    const fit = walkFitView(centerStations);
    defaultCenterRef.current = fit.center;
    saveCenter(fit.center);
    saveZoom(fit.zoom);
    viewportRef.current = { zoom: fit.zoom, center: fit.center };
    updateViewState({ mapStaticView: undefined });
    setStaticViewState(null);
    pendingStaticViewRef.current = null;
    saveMapPref(
      HOME_MAP_STATIC_VIEW_KEY,
      null,
      "地圖視角清除失敗，下次開啟可能未重置",
    );
    setResetKey((k) => k + 1);
    setMapUnavailable(false);
  };
  /* 社區選擇勾選列（搜尋卡一份，置頂展開同卡） */
  const mapSelectionRows = scoped.map((p) => {
            const walk = walkBySlug.get(p.slug);
            const candidates = stations.filter(
              (st) => walk?.walk[st.id] != null,
            );
            const nearest =
              walk && candidates.length > 0
                ? candidates.reduce((best, st) =>
                    (walk.walk[st.id]?.minutes ?? Infinity) <
                    (walk.walk[best.id]?.minutes ?? Infinity)
                      ? st
                      : best,
                  )
                : null;
            const nearestWalk = nearest ? walk?.walk[nearest.id] : null;
            return (
              <CommunitySelectionRow
                key={p.slug}
                project={p}
                checked={selectedSet.has(p.slug)}
                onToggle={() => toggleSelection(p.slug)}
                colorIndex={colorIndexBySlug.get(p.slug) ?? 0}
                compareLabel="捷運地圖"
                favorite={favorites.includes(p.slug)}
                onToggleFavorite={() => onToggleFavorite(p.slug)}
                toast={toast}
                lifeCircleTag={lifeCircleTagFor(p, lifeCircleColorIndex)}
                right={
                  !walk ? (
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--orange)" }}
                    >
                      步行待補
                    </span>
                  ) : stations.length === 0 ? (
                    <span className="text-xs text-[var(--dim)]">尚未選站</span>
                  ) : nearest && nearestWalk ? (
                    <>
                      <span
                        className="tnum block whitespace-nowrap text-[15px] font-extrabold leading-tight"
                        style={{
                          // 分級色深色版（橘／藍／灰字，深淺模式都可讀；
                          // 與地圖標籤邊框色同一分級、加站名文字區分）
                          color:
                            nearestWalk.minutes <= 5
                              ? "var(--orange)"
                              : nearestWalk.minutes <= 10
                                ? "var(--blue-tag)"
                                : "var(--dim)",
                        }}
                      >
                        {nearestWalk.minutes.toFixed(1)} 分
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--dim)]">
                        {nearest.name}
                      </span>
                    </>
                  ) : (
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--orange)" }}
                    >
                      步行待補
                    </span>
                  )
                }
              />
            );
          });
  /* 上方清除鈕（v1.35.0）：捷運地圖 tab 過濾區塊全部選項回
     預設——搜尋清空、五列篩選清空（全部）、成交時間回預設近
     1 年、金額顯示回單價、社區勾選回預設全選、捷運站回預設
     站群（北投＋新北投）、步行分鐘回預設 10 分鐘；只動本 tab，
     其他 tab 與地圖視角（縮放中心，重置位置另有按鈕）不動。
     偏好經各 setter 同步 session＋伺服器；車站回預設站群時
     setStations 會依距離自動移圖回該站群。 */
  const resetFiltersToDefault = () => {
    clearFilters();
    setWindowFilter("1y");
    setPriceMode("unit");
    saveSelection(coveredOrdered.map((p) => p.slug));
    setStations([...DEFAULT_STATION_IDS]);
    switchMinutes(10);
  };
  return (
    <>
      {/* 搜尋＋五列篩選與其他三 tab 共用同一張 HomeFilterCard
          （畫面一致、狀態獨立），篩選套用到地圖標籤與清單；
          選項母體只算有捷運站資料涵蓋的地區，沒有捷運的
          縣市／行政區／生活圈不出現 */}
      <HomeFilterCard
        ariaLabel="搜尋與過濾社區"
        className="mt-4"
        filterBar={filterBar}
        onClearAll={resetFiltersToDefault}
        clearAriaLabel="清除捷運地圖全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型清空，成交時間回近 1 年，金額回單價，社區勾選回全選，車站回北投與新北投，步行回 10 分鐘；其他分頁不受影響"
        extraActiveFilterCount={
          (windowFilter !== "all" ? 1 : 0) +
          // 車站選取與預設站群不同才算生效篩選（遠站未勾不算）。
          (enabledStations.join(",") !== DEFAULT_STATION_IDS.join(",")
            ? 1
            : 0)
        }
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商（地圖標籤與清單一起過濾）"
        filters={[
          {
            noun: "縣市",
            options: mapCityOptions,
            selected: cityFilter,
            allCount: coveredOrdered.length,
            onChange: setCityFilter,
            ariaLabel: "依縣市過濾社區與捷運地圖",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: setDistrictFilter,
            ariaLabel: "依行政區過濾社區與捷運地圖",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: setLifeCircleFilter,
            ariaLabel: "依生活圈過濾社區與捷運地圖",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: setBuilderFilter,
            ariaLabel: "依建商過濾社區與捷運地圖",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: setTypeFilter,
            ariaLabel: "依類型過濾社區與捷運地圖",
          },
        ]}
      >
        {/* 日期區間＋金額顯示：與房價比較同一 SellWindowRow
            （全部／近1/2/3年／自訂起訖年月，取消左套用右），
            預設近1年；只影響地圖標籤與清單的單價／總價範圍，
            不影響步行範圍與社區是否顯示。 */}
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">日期區間</h4>
            <InfoPopover label="捷運地圖日期區間與金額">
              <InfoBlock
                title="日期區間"
                items={[
                  "成交時間：全部／近 1／2／3 年，以今天往前推算",
                  "自訂區間：選成交起訖年月，含起訖月整月",
                  "預設近 1 年，與房價比較近1年同口徑",
                  "日期只到年月者以該月 15 日計",
                  "只影響標籤與清單金額，不影響步行範圍",
                  "區間內無成交的社區仍顯示在地圖與清單",
                ]}
              />
              <InfoBlock
                title="金額範圍"
                items={[
                  "展開標籤第二行：區間內最低～最高範圍",
                  "清單同時列範圍、中位數與筆數",
                  "只有 1 筆只寫單一數值",
                  "單價寫萬/坪（一位小數），總價寫萬（整數）",
                  "口徑與房價比較一致：排除特殊交易、解約",
                  "店面/一樓、透天、事務所、疑重複與無單價排除",
                  "單價與總價同一計入集合，筆數相同",
                ]}
              />
            </InfoPopover>
          </div>
          <SellWindowRow
            label="成交時間"
            noun="成交"
            value={windowFilter}
            onChange={setWindowFilter}
          />
          <PriceModeSegmented priceMode={priceMode} onChange={setPriceMode} />
          <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">
              成交時間：{compareSellWindowLabel(windowFilter)}・
              {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
            </strong>
            ，套用展開標籤與下方清單金額
            {priceState === "loading"
              ? "（金額載入中…）"
              : priceState === "error"
                ? "（金額載入失敗）"
                : ""}
          </p>
          {priceState === "error" && (
            <button
              type="button"
              aria-label="重試載入捷運地圖金額資料"
              onClick={() => void compare.refetch()}
              className="pressable h-9 rounded-full bg-[var(--surface2)] px-4 text-[13px] font-semibold text-[var(--accent)]"
            >
              重試載入金額
            </button>
          )}
        </div>
        {/* 社區選擇（比照獲利率／房價比較共用收合盒 template）：
            搜尋與五列篩選過濾勾選清單（scoped），勾選同步地圖
            標籤、分鐘計數與步行清單；篩選外已勾選保留。右側
            顯示已選車站較近一站步行分鐘，無資料寫待補。 */}
        <CommunitySelectionBox
          id="map-community-selection"
          open={selectionOpen}
          onToggleOpen={toggleSelectionOpen}
          selectedCount={selected.length}
          totalCount={coveredOrdered.length}
          filtering={filtering}
          visibleCount={scoped.length}
          visibleSelectedCount={visibleSelectedCount}
          hiddenSelectedCount={hiddenSelectedCount}
          allVisibleSelected={allVisibleSelected}
          onSelectVisible={selectVisible}
          onClear={() => saveSelection([])}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleSelectAll={toggleSelectAll}
        >
          {mapSelectionRows}
        </CommunitySelectionBox>
        {/* 捷運站多選＋步行分鐘（v1.19.1 移入搜尋卡）：全部
            篩選控制同一張卡，往下滑置頂展開直接用這張卡，
            不再另寫一份；地圖卡只留步行範圍與清單。 */}
        <StationPicker enabled={enabledStations} onChange={setStations} walkCommunities={walkCommunities} />
        {stations.length === 0 && (
          <div
            className="mt-3 rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed"
            style={{ background: "var(--orange-bg)", color: "var(--text)" }}
            role="status"
          >
            尚未選捷運站，地圖不顯示步行範圍；請至少選一站（點
            「捷運站」多選，可依路線整線勾選）。
          </div>
        )}
        <WalkMinutesSegmented minutes={minutes} counts={counts} onChange={switchMinutes} />
      </HomeFilterCard>
    <section aria-label="捷運地圖" className="mt-4">
      <div className="rounded-3xl bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">捷運步行範圍</h2>
          <InfoPopover label="步行範圍">
            <p>起點用捷運出口，不用站體中心；同一站多個出口的範圍先合併成一個聯集範圍，一站只畫一圈外框，出口之間的交界線不出現、填色不疊深。各站可同時顯示，每站一圈，邊框實線／虛線／點線依圖例區分；填色薄塗、底圖道路與地名可見。捷運站出口為黑底白字標記，逐出口顯示。勾選距目前畫面較遠的站（例如永安市場站）地圖會自動移到該站。</p>
            <p>步行時間選「全部」時，5／10／15 分鐘三種範圍同時顯示：內圈深橘是 5 分鐘、中圈藍是 10 分鐘、外圈淺黃是 15 分鐘，三色明度與色相拉開，圖例也有顏色名稱對照；單選任一分鐘則只顯示該範圍。</p>
            <p>算法：{WALK_METHOD}。邊界附近約差 1 分鐘都算正常。</p>
            <p>
              社區分鐘數逐一沿街道計算（較近的出口），清單標示出口與距離。
              目前車站有{WALK_STATIONS.map((st) => st.name).join("、")}，
              已算步行分鐘的社區 {walkCommunities.length} 個
              之後新增社區在車站步行範圍內，匯入時自動計算補上
              步行分鐘並自動加入社區選擇勾選，不用另外補資料；
              目前還沒有社區時，步行範圍照常顯示，請在聊天請
              Muse 新增社區，例如「請幫我新增○○社區」。
            </p>
            <p>
              標籤預設只顯示建案名稱，點標籤展開金額（步行分鐘與距離看下方清單）；
              展開金額與清單金額：上方日期區間（預設近1年）內的
              {priceMode === "unit" ? "單價" : "總價"}最低～最高範圍
              （清單另列中位與筆數），口徑與房價比較一致
              （排除特殊交易、解約、店面/一樓、透天、事務所、疑重複
              與無單價紀錄）；區間內無成交寫「區間內無成交」，社區仍顯示。
            </p>
            <p>
              上方「社區選擇」勾選要顯示的社區（比照獲利率／房價比較，
              預設全選、勾選記住）：取消勾選的社區不顯示在地圖標籤、
              分鐘計數與步行清單；搜尋與篩選過濾勾選清單，篩選外
              已勾選保留、清除篩選即回來。
            </p>
            <p>出口座標：臺北市開放資料「臺北捷運車站出入口座標」。</p>
            <p>{WALK_GENERATED_AT ? `計算日期：${WALK_GENERATED_AT}，預先算好存入 App，開頁不即時計算。` : "步行資料待補：新增社區匯入時自動計算。"}</p>
          </InfoPopover>
        </div>
        <p className="tnum mt-3 text-[13px] leading-snug text-[var(--dim)]">
          {stations.length === 0 ? (
            <>尚未選捷運站：選站後顯示步行範圍與社區分鐘。</>
          ) : (
            <>
              {stationNames}：較近一站 5 分鐘內 {counts.within5} 個、5–10
              分鐘 {counts.within10 - counts.within5} 個、超過 10 分鐘{" "}
              {counts.over10} 個（地圖顯示 {communities.length}{" "}
              個社區
              {selected.length === 0
                ? "，尚未勾選社區"
                : !allSelected
                  ? `，已勾選 ${selected.length}／${coveredOrdered.length} 個`
                  : ""}
              ）。
              {communities.length === 0
                ? "已選車站周邊目前尚無已勾選社區的步行資料，步行範圍照常顯示在地圖上。"
                : ""}
              {minutes === "all"
                ? "目前全部顯示：深橘 5 分鐘、藍 10 分鐘、淺黃 15 分鐘三範圍同時疊在地圖上。"
                : ""}
              各站可單看或一起看，雙指縮放、拖動平移，
              點建案標籤展開金額，點空白收合。
            </>
          )}
        </p>
        {(filtering || !allSelected) && (
          <div
            className="mt-3 rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed"
            style={{ background: "var(--orange-bg)", color: "var(--text)" }}
            role="status"
          >
            <p className="tnum">
              {filtering
                ? `符合目前篩選的社區共 ${scoped.length} 個，其中已勾選 ${visibleSelectedCount} 個，`
                : `已勾選 ${selected.length}／${coveredOrdered.length} 個社區，`}
              {communities.length} 個已有步行資料顯示在地圖與清單
              {stations.length > 0 && pendingWalkCount > 0
                ? `，${pendingWalkCount} 個到已選車站的步行資料待補（目前已算分鐘的社區共 ${walkCommunities.length} 個），待補社區不會出現在地圖標籤與清單，步行範圍照常顯示。`
                : "。"}
              {!allSelected &&
                (selected.length === 0
                  ? "尚未勾選任何社區，請在上方「社區選擇」勾選要顯示的社區。"
                  : "未勾選的社區不顯示在地圖標籤與清單。")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {filtering && (
                <button
                  type="button"
                  aria-label="清除捷運地圖篩選"
                  onClick={clearFilters}
                  className="pressable h-9 rounded-full bg-[var(--surface)] px-4 text-[13px] font-semibold text-[var(--accent)]"
                >
                  清除篩選
                </button>
              )}
              {!allSelected && (
                <button
                  type="button"
                  aria-label={`全選全部社區（共 ${coveredOrdered.length} 個）`}
                  onClick={() =>
                    saveSelection(coveredOrdered.map((p) => p.slug))
                  }
                  className="pressable h-9 rounded-full bg-[var(--surface)] px-4 text-[13px] font-semibold text-[var(--accent)]"
                >
                  全選全部社區
                </button>
              )}
            </div>
          </div>
        )}
        <div className="relative mt-3 overflow-hidden rounded-2xl border border-[var(--border)]">
          {mapUnavailable ? (
            <StaticWalkMap
              communities={communities}
              allCommunities={walkCommunities}
              stations={stations}
              center={center}
              minutes={minutes}
              selectedSlug={selectedSlug}
              initialView={staticView}
              onViewChange={saveStaticView}
              onToggleSelect={toggleSelectSlug}
              onBlankClick={() => setSelectedSlug(null)}
              onRetry={resetView}
            />
          ) : (
            <>
              <div {...mapGestureHandlers}>
              <MapViewer
                key={resetKey}
                places={places}
                overlays={overlays}
                baseStyle={darkMap ? "dark" : "light"}
                center={center}
                zoom={zoom}
                selectedIndex={markerPulse ? -1 : selectedPlaceIndex}
                onSelectPlace={(index) => {
                  // 點空白或出口：收合；點建案：展開，再點同一個收合，
                  // 點別的建案前一個自動恢復只顯示名稱。
                  if (index == null || index >= walkCommunities.length) {
                    setSelectedSlug(null);
                    return;
                  }
                  const slug = walkCommunities[index]?.slug;
                  if (slug == null || !visibleBySlug.has(slug)) {
                    setSelectedSlug(null);
                    return;
                  }
                  toggleSelectSlug(slug);
                }}
                onUnavailable={() => setMapUnavailable(true)}
                /* 不傳 tooltip（v1.16.9 使用者截圖紅圈）：步行範圍
                   多邊形不再跳「站名步行 X 分鐘範圍」黑底提示；
                   範圍說明看上方分鐘切換與下方圖例即可。靜態
                   備援底圖本就無此提示，兩邊一致。 */
                marker={(place, index, isSelected) => {
                  if (index >= walkCommunities.length) {
                    const exit = exitsFlat[index - walkCommunities.length];
                    if (!exit || !enabledStations.includes(exit.station.id))
                      return "";
                    return (
                      `<div style="position:relative;width:0;height:0">` +
                      `<span style="position:absolute;left:-8px;top:-8px;width:16px;height:16px;border-radius:4px;background:${EXIT_MARKER.bg};border:2.5px solid ${EXIT_MARKER.border};box-shadow:0 2px 8px rgba(0,0,0,.45)"></span>` +
                      `<span style="position:absolute;left:${exit ? exitLabelOffset(exit.station, exit.no).dx : 0}px;top:${exit ? exitLabelOffset(exit.station, exit.no).dy : -20}px;transform:translate(-50%,-50%);white-space:nowrap;background:${EXIT_MARKER.bg};color:${EXIT_MARKER.text};font-size:12px;font-weight:800;line-height:1;padding:5px 9px;border-radius:999px;border:2px solid ${EXIT_MARKER.border};box-shadow:0 2px 8px rgba(0,0,0,.45)">${escapeHtmlText(place.label)}</span>` +
                      `</div>`
                    );
                  }
                  const slug = walkCommunities[index]?.slug;
                  const c = slug == null ? undefined : visibleBySlug.get(slug);
                  if (!c) return "";
                  const expanded = isSelected && selectedSlug === c.slug;
                  const tier = walkTierStyle(c.walkInfo.minutes);
                  const off = labelOffsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
                  const leader =
                    Math.hypot(off.dx, off.dy) > 26
                      ? `<svg style="position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none"><line x1="0" y1="0" x2="${off.dx}" y2="${off.dy}" stroke="rgba(60,60,67,.55)" stroke-width="1"/></svg>`
                      : "";
                  /* 整個膠囊都是可點範圍（v1.16.4）：外層透明
                     hit span 帶 data-walk-slug、padding 外擴
                     熱區（上下各 +9px、左右各 +10px，translate
                     依含 padding 整體置中、膠囊不移位），外層
                     輕點辨識靠 data 屬性認
                     建案；位置色點同樣可點。重疊時 DOM 最上層
                     （展開中 zIndex 最高）先接到點擊。 */
                  const slugAttr = escapeHtmlText(c.slug);
                  return (
                    `<div style="position:relative;width:0;height:0">` +
                    leader +
                    `<span data-walk-slug="${slugAttr}" style="position:absolute;left:-12px;top:-12px;width:24px;height:24px;cursor:pointer;-webkit-tap-highlight-color:transparent"><span style="position:absolute;left:7px;top:7px;width:10px;height:10px;border-radius:999px;background:${tier.bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span></span>` +
                    `<span data-walk-slug="${slugAttr}" style="position:absolute;left:${off.dx}px;top:${off.dy}px;transform:translate(-50%,-50%);display:block;padding:9px 10px;cursor:pointer;-webkit-tap-highlight-color:transparent">` +
                    (expanded
                      ? `<span style="display:flex;flex-direction:column;align-items:center;white-space:nowrap;background:rgba(255,255,255,.97);color:#1c1c1e;padding:4px 8px;border-radius:12px;border:2.5px solid #000;box-shadow:0 4px 14px rgba(0,0,0,.35)"><span style="display:flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;line-height:1.25"><span style="width:7px;height:7px;border-radius:999px;background:${tier.bg};box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)"></span>${escapeHtmlText(c.name)}</span><span style="font-size:10.5px;font-weight:700;line-height:1.25${c.priceMuted ? ";opacity:.6" : ""}">${escapeHtmlText(c.priceText)}</span></span>`
                      : `<span style="display:flex;align-items:center;gap:4px;white-space:nowrap;background:rgba(255,255,255,.96);color:#1c1c1e;padding:3px 7px;border-radius:12px;border:1.5px solid ${tier.border};box-shadow:0 1px 5px rgba(0,0,0,.28);font-size:11.5px;font-weight:700;line-height:1.25"><span style="width:7px;height:7px;border-radius:999px;background:${tier.bg};box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)"></span>${escapeHtmlText(c.name)}</span>`) +
                    `</span></div>`
                  );
                }}
                className="h-[540px] w-full"
                style={{ height: 540 }}
              />
              </div>
              {/* 縮放加減用 MapViewer 原生控制（右側），左上只留
                  重置位置一顆、與原生加減分開排，不另外加加減
                  （v1.16.1）；標籤避讓障礙區同步涵蓋這顆膠囊 */}
              <div className="absolute left-3 top-3 overflow-hidden rounded-full shadow-lg">
                <button
                  type="button"
                  aria-label="重置位置（回到預設視角）"
                  onClick={resetView}
                  className="glass pressable flex h-11 items-center gap-1.5 px-3.5 text-[13px] font-bold text-[var(--accent)]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <circle cx="12" cy="12" r="3.2" fill="currentColor" />
                    <path
                      d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx="12" cy="12" r="7.4" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                  重置位置
                </button>
              </div>
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--dim)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[5].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[5].line}` }} />
            {WALK_LAYER_STYLE[5].colorName}＝5 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[10].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[10].line}` }} />
            {WALK_LAYER_STYLE[10].colorName}＝10 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[15].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[15].line}` }} />
            {WALK_LAYER_STYLE[15].colorName}＝15 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-flex items-center rounded-full border-2 border-white px-[7px] py-[3px] text-[10px] font-extrabold leading-none text-white shadow"
              style={{ background: EXIT_MARKER.bg }}
            >
              出口
            </span>
            黑底白字＝捷運站出口
          </span>
          {stations.map((st) => (
            <span key={st.id} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{
                  background: st.lineColor,
                  boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
                }}
              />
              <span
                aria-hidden
                className={`inline-block w-6 border-t-[2.5px] border-[var(--text)] ${st.lineStyle === "dashed" ? "border-dashed" : st.lineStyle === "dotted" ? "border-dotted" : "border-solid"}`}
              />
              {walkLineStyleLabel(st.lineStyle)}＝{st.name}（
              {st.line}）
            </span>
          ))}
          {minutes === "all" && (
            <span className="font-semibold text-[var(--text)]">
              全部顯示中：內圈深橘 5 分鐘、中圈藍 10 分鐘、外圈淺黃 15 分鐘
            </span>
          )}
          <span>一站一圈：同站多個出口合併成一個範圍，只畫一圈外框</span>
          <span>標籤白底深字只顯示名稱，邊框與色點：橘 5 分內、藍 5–10 分、灰超過 10 分</span>
          <span>
            點標籤展開{compareSellWindowLabel(windowFilter)}
            {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
            ，點空白收合
          </span>
        </div>
      </div>
      <div
        className="mt-4 rounded-3xl bg-[var(--surface)] p-4"
        data-pagination-anchor-fallback
      >
        <h3 className="tnum text-base font-bold">
          社區步行分鐘（{stationNames || "尚未選站"}）
          <span className="ml-2 text-sm font-semibold text-[var(--dim)]">
            共 {communities.length} 個
            {filtering || !allSelected
              ? `（已勾選 ${visibleSelectedCount}／顯示中 ${scoped.length} 個）`
              : ""}
          </span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
          每列同時列到已選各站的分鐘與距離；搜尋、過濾與社區選擇在上方篩選卡，
          套用到地圖標籤與本清單。金額為{compareSellWindowLabel(windowFilter)}
          {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
          、中位與筆數，範圍與展開標籤同一數字。點列展開地圖標籤並高亮，再點同一列進社區頁；
          點地圖標籤時清單自動跳到該社區所在頁。
        </p>
        {/* 排序區（與成交明細同款：標題＋分隔線、摘要膠囊吃滿
            整排；v1.30.0 換跨工具共用 MultiSortPanel，多條件
            疊加、拖曳調優先序、組合記住照舊） */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
            <MultiSortPanel
              options={walkSortOptions}
              value={walkSort}
              onChange={(v) => applyWalkSort(v as WalkSortRule[])}
              defaultSummary="預設（步行分鐘近到遠）"
              panelLabel="步行清單排序條件"
            />
          </div>
        </div>
        {communities.length === 0 && (
          <p className="tnum py-6 text-center text-sm leading-relaxed text-[var(--dim)]" role="status">
            {stations.length === 0
              ? "尚未選捷運站，請至少選一站看社區步行分鐘。"
              : selected.length === 0
                ? "尚未勾選社區，請在上方「社區選擇」勾選要顯示在地圖與清單的社區。"
                : scoped.length === 0
                  ? `目前篩選下沒有社區，${stationNames}步行範圍照常顯示在地圖上；清除篩選看全部社區。`
                  : visibleSelectedCount === 0
                    ? `符合篩選的 ${scoped.length} 個社區都未勾選，請在上方「社區選擇」勾選，或清除篩選看已勾選社區。`
                    : `已勾選的 ${visibleSelectedCount} 個社區到${stationNames}的步行資料待補（目前已算分鐘的社區共 ${walkCommunities.length} 個），步行範圍照常顯示在地圖上。`}
          </p>
        )}
        <div className="mt-2 divide-y divide-[var(--border)]">
          {pagedCommunities.map((c, i) => {
            const isSelected = selectedSlug === c.slug;
            return (
              <button
                key={c.slug}
                type="button"
                aria-label={`${c.name}，${stations.filter((st) => c.walk[st.id] != null).map((st) => `到${st.name}步行 ${c.walk[st.id]?.minutes.toFixed(1)} 分鐘`).join("、")}，${compareSellWindowLabel(windowFilter)}${priceMode === "unit" ? "單價" : "總價"}${c.priceText}${c.price && !c.priceMuted ? `，${c.price[priceMode].count} 筆` : ""}${isSelected ? "，再點進社區頁" : "，點按展開地圖標籤"}`}
                onClick={() => (isSelected ? onOpen(c.slug) : setSelectedSlug(c.slug))}
                className="pressable flex w-full items-center gap-3 py-3 text-left"
                style={
                  isSelected
                    ? {
                        background: "var(--surface2)",
                        borderRadius: 14,
                        paddingLeft: 10,
                        paddingRight: 10,
                        boxShadow: "inset 0 0 0 2px var(--accent)",
                      }
                    : undefined
                }
              >
                <span className="tnum w-7 shrink-0 text-center text-sm font-bold text-[var(--dim)]">
                  {(walkPerPage === 0 ? 0 : (walkSafePage - 1) * walkPerPage) + i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold leading-snug">{c.name}</span>
                    <PropertyTypeTag type={c.propertyType} compact />
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--dim)]">
                    {c.address}
                  </span>
                  <span
                    className="tnum mt-1 block text-[13px] font-bold leading-snug"
                    style={
                      c.priceMuted ? { color: "var(--dim)" } : undefined
                    }
                  >
                    {priceMode === "unit" ? "單價 " : "總價 "}
                    {c.priceText}
                    {c.price && !c.priceMuted && c.price[priceMode].median != null
                      ? `・中位${walkPriceValue(priceMode, c.price[priceMode].median)}・${c.price[priceMode].count}筆`
                      : ""}
                    <span className="font-semibold text-[var(--dim)]">
                      （{compareSellWindowLabel(windowFilter)}）
                    </span>
                  </span>
                  <span className="tnum mt-1 flex flex-wrap gap-1.5">
                    {stations.filter((st) => c.walk[st.id] != null).map((st) => {
                      const w = c.walk[st.id];
                      if (!w) return null;
                      const nearest = c.walkInfo.stationId === st.id;
                      const stTier = walkTierStyle(w.minutes);
                      return (
                        <span
                          key={st.id}
                          className="rounded-full px-2 py-0.5 text-xs font-semibold"
                          style={
                            nearest
                              ? {
                                  background: stTier.bg,
                                  color: stTier.text,
                                  border: `1.5px solid ${stTier.border}`,
                                }
                              : {
                                  color: "var(--dim)",
                                  border: "1.5px solid var(--border)",
                                }
                          }
                        >
                          <span
                            aria-hidden
                            className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
                            style={{
                              background: st.lineColor,
                              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
                            }}
                          />
                          {st.name} {w.minutes.toFixed(1)} 分・{w.distanceM} 公尺・出口{w.exit}
                        </span>
                      );
                    })}
                  </span>
                </span>
                <span aria-hidden className="shrink-0 text-[var(--dim)]">›</span>
              </button>
            );
          })}
        </div>
        {/* 分頁區與清單同卡片（共用 Pagination）：預設每頁 10 筆、
            可選 10／30／50／全部，顯示範圍與總筆數，換頁不跳位 */}
        {communities.length > 0 && (
          <PaginationBar
            barId="walk-pagination-bar"
            page={walkSafePage}
            totalPages={walkTotalPages}
            total={sortedCommunities.length}
            perPage={walkPerPage}
            onPage={changeWalkPage}
            onPerPage={changeWalkPerPage}
            onCaptureAnchor={captureWalkAnchor}
          />
        )}
        <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
          步行範圍與分鐘：{WALK_METHOD}{WALK_GENERATED_AT ? `（${WALK_GENERATED_AT} 計算）` : "（待補）"}。
          底圖與路網資料 © OpenStreetMap contributors。
        </p>
      </div>
      {/* 生活機能分析 template（v1.23.0）：頁面最底部，選取車站
          與設定 stationIds 有交集才顯示（北投或新北投任一站，
          兩站都選只一份、都沒選整區隱藏）；切換只增減本區，
          地圖不重掛、捲動不跳位。 */}
      {LIVING_AMENITY_CONFIGS.filter((c) =>
        c.stationIds.some((id) => enabledStations.includes(id)),
      ).map((c) => (
        <LivingAmenityAnalysis
          key={c.id}
          config={c}
          savedPrefs={savedPrefs}
          savePref={saveMapPref}
          toast={toast}
          screenshotTitle={`${c.areaLabel} ${c.communities.length} 社區${c.title}`}
        />
      ))}
    </section>
    </>
  );
}, homeTabPropsEqual);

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
            ✕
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
