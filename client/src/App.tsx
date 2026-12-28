import { api } from "./api";
import { ActionProgressBar, StopLabel, phaseOf } from "./components/ActionProgress";
import { HOME_COMPARE_BUY_WINDOW_KEY, HOME_COMPARE_KING_BASIS_KEY, HOME_COMPARE_SELL_WINDOW_KEY } from "./components/HomeFilter";
import { ProjectPage } from "./components/ProjectPage";
import { Home } from "./components/Home";
import { useStoppableRefresh } from "./components/StoppableActions";
import { DEFAULT_PREFS, HOME_SCROLL_KEY, SHARED_PREFS_KEY, loadSharedPrefs, normalizePrefs, readViewState, saveViewScroll, savedViewScroll, updateViewState } from "./lib/prefs";
import { pageScrollTop, pageScroller, scrollPageTo, useFloatingLayerOpen } from "./lib/scroll";
import { useDarkMode } from "./lib/theme";
import { normalizeCompareBuyWindow, normalizeCompareSellWindow } from "./lib/tx";
import { BackToTopButton, DragScrollbar as SharedDragScrollbar } from "./shared/BackToTop";
import { ToastStack as SharedToastStack, useToasts as useSharedToasts } from "./shared/Toast";
import { DEFAULT_COMPARE_BUY_WINDOW, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type HomeData, type OpenCellTarget, type Prefs } from "./types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";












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
