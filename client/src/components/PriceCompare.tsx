/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { fluidTitleFontSize, fmt, fmtInt, metricFontSize, monthIdxOf, rocToAd } from "../lib/format";
import { readViewState, updateViewState } from "../lib/prefs";
import { type PriceBaseRow, type PriceExcluded, type PriceMetric, type PriceRow, type PriceTxItem, buildPriceRow, fmtPriceMetric, latestPriceItemsPerHousehold, priceFromYearLabel, priceMetricLabel, priceMetricUnit, priceMetricValue, priceWindowLabel } from "../lib/price";
import { type BuyWindowOption, LAYOUT_CATEGORIES, UNIT_PRICE_BASIS_LABEL, aliasValues, classifyPriceTx, compareBuyWindowYear, displayLayoutLabel, matchesTxPriceRange, normalizeCompareSellWindow, normalizeTxPriceRange, normalizeUnitThreshold, priceRangeActiveFlags, resolveStructure, sellWindowBoundsMs, soldLayoutLabel, txPriceBounds, txUnitKey, unitPriceBasis, unitPriceBasisCounts, unitPriceBasisCountsText, unitPriceBasisInfoItems, unitPriceLabel, unitText } from "../lib/tx";
import { type CompareBuyWindow, type CompareSellWindow, type CompareTableSort, type HomeData, type HomeProject, type OpenCellTarget, type ProjInfo, type Tx, type TxPriceBounds, type TxPriceRange, type UnitPriceBasis } from "../types";
import { InfoBlock, knownPropertyType } from "./BasicInfo";
import { CommunitySelectionBox, CommunitySelectionRow, CompareSortHeaderButton, CompareSortSummary, CopyProjectNameButton, LayoutMatrixTable, NoDataFilterNote, RankingBarRow, SellWindowRow, StatusFilterSegmented, communityDot, estTextPx, lifeCircleLineFor, lifeCircleTagFor, lowCountBadgeFor, nextCompareTableSort, normalizeCompareTableSort, sectionHead, sortCompareTableRows, useRestoredState } from "./CompareShared";
import { type FilterOption, FixedGlassPanel, type HomeFilterBarControl, HomeFilterCard, builderLabel, builderOptionsFor, districtOptionsFor, homeTabPropsEqual, lifeCircleValueOf, matchesBuilder, matchesCity, matchesDistrict, matchesLifeCircle, matchesType, normalizeMultiSelection, typeOptionsFor } from "./HomeFilter";
import { InfoPopover } from "./InfoPopover";
import { PriceRangeFilter, createPriceDraftStore, priceInputText, type PriceDraftStore } from "./PriceRangeFilter";
import { PriceTrendChart } from "./PriceTrendChart";
import { SearchClearButton } from "./SearchClearButton";
import { SectionScreenshotButton, SectionScreenshotTitle } from "./SectionScreenshot";
import { BasisChangedChip, CrownIcon, SignedPill, UnitLabel } from "./TxBadges";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/** 房價比較勾選的社區 slug（獨立伺服器偏好）。 */
export const HOME_PRICE_KEY = "home-price-compare-selection";

/** 房價比較社區選擇盒展開狀態（獨立伺服器偏好）。 */
export const HOME_PRICE_SELECTION_OPEN_KEY = "home-price-compare-selection-open";

/** 房價比較縣市／行政區／生活圈／建商過濾多選（獨立伺服器偏好）。 */
export const HOME_PRICE_CITY_KEY = "home-price-compare-city";

export const HOME_PRICE_DISTRICT_KEY = "home-price-compare-district-filter";

export const HOME_PRICE_LIFE_CIRCLE_KEY = "home-price-compare-life-circle-filter";

export const HOME_PRICE_BUILDER_KEY = "home-price-compare-builder-filter";

export const HOME_PRICE_TYPE_KEY = "home-price-compare-type-filter";

/** 房價比較房型過濾多選（獨立伺服器偏好；空陣列＝全部房型，
 *  與縣市等同語意，全選等於全部）。 */
export const HOME_PRICE_LAYOUT_KEY = "home-price-compare-layout-filter";

/** 房價比較搜尋字串（獨立伺服器偏好，打字 debounce 後寫入）。 */
export const HOME_PRICE_QUERY_KEY = "home-price-compare-query";

/** 房價比較成交過濾：all／has／none（獨立伺服器偏好）。 */
export const HOME_PRICE_TRADE_KEY = "home-price-compare-trade-filter";

/** 房價比較成交時間區間：all／1y／2y／3y／custom:起訖年月（獨立伺服器偏好，預設全部）。 */
export const HOME_PRICE_WINDOW_KEY = "home-price-compare-window";

/** 房價比較成交年份條件：all／from:YYYY（獨立伺服器偏好，預設全部年份）。 */
export const HOME_PRICE_FROM_YEAR_KEY = "home-price-compare-from-year";

/** 房價比較表排序：{key,dir} 存伺服器偏好，預設中位單價由大到小。 */
export const HOME_PRICE_TABLE_SORT_KEY = "home-price-compare-table-sort";

/** 房價比較總價／單價區間：TxPriceRange 存伺服器偏好（null＝預設極值），
 *  與各社區明細區間分開記住、不互相覆寫。 */
export const HOME_PRICE_RANGE_KEY = "home-price-compare-price-range";

/** 房價比較單價門檻統計：門檻值（萬/坪）存伺服器偏好，null＝關閉；
 *  以每戶最新一筆判定、只算符合戶數／總戶數占比，不影響走勢／排名／中位數，
 *  與價格區間過濾分開記住、互不影響。 */
export const HOME_PRICE_THRESHOLD_KEY = "home-price-compare-unit-threshold";

/** 房價比較總價門檻統計：門檻值（萬）存伺服器偏好，null＝關閉；
 *  與單價門檻分開記住、可同時生效分別顯示占比。 */
export const HOME_PRICE_TOTAL_THRESHOLD_KEY = "home-price-compare-total-threshold";

/** 成交年份下拉（比照買入時間下拉）：全部年份＋依目前勾選社區
 *  實際成交年份動態顯示的「該年後成交」，組數相同年份合併、
 *  每項附筆數；展開面板奶白玻璃不透字，開啟捲到目前選項，
 *  靠近畫面底部改往上展開。 */
export function PriceFromYearDropdown({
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
          <ChevronIcon dir={open ? "up" : "down"} />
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

export const PriceCompare = memo(function PriceCompare({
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
          目前條件內共 {extremeItems.length} 筆中選出・點按看銷售表該格 <ChevronIcon dir="right" />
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
                          平均 <ChevronIcon dir={avgExpanded ? "up" : "down"} />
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

