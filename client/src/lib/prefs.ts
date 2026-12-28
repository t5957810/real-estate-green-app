import type { ChartRange, CommunityDateSelection, CustomMonthRange, DateSelectionMode, Prefs, SortKey, SortRule, ViewState } from "../types";
import { SORT_OPTIONS, dateSelectionChartMirror, dateSelectionTxMirror, normalizeCompareSellWindow, normalizeTxPriceRange, parseCustomSellRange } from "./tx";

export const VIEW_STATE_KEY = "fang-di-chan-view-state-v1";
export const HOME_SCROLL_KEY = "__home__";
export function readViewState(): ViewState {
  try {
    const raw = sessionStorage.getItem(VIEW_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as ViewState) : {};
  } catch {
    return {};
  }
}
export function updateViewState(patch: Partial<ViewState>) {
  try {
    sessionStorage.setItem(
      VIEW_STATE_KEY,
      JSON.stringify({ ...readViewState(), ...patch }),
    );
  } catch {
    /* sessionStorage 不可用時只失去重載還原，不擋畫面 */
  }
}
export function saveViewScroll(key: string, top: number) {
  const state = readViewState();
  updateViewState({ scroll: { ...(state.scroll ?? {}), [key]: top } });
}
export function savedViewScroll(key: string): number {
  const v = readViewState().scroll?.[key];
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

/* 棟別顏色（gi 第二十一節：使用者紅綠辨識有困難、偏好藍／橘／黃，
   序列只用藍橘黃深淺版，不含綠／棕／橄欖／紫，也不與單價紅對照）：
   A 藍、B 深橘、C 黃（填色＋深色字）、D 天藍、E 深藍、F 亮橘、G 深黃、
   H 藍灰、I 青藍，之後循環；橘黃相鄰一深一淺，棟別同時有字母文字。
   切換按鈕、欄標題、明細戶別、dialog 戶別共用同一色（theme.css --bldg-*）。 */

export const DEFAULT_DATE_SELECTION: CommunityDateSelection = {
  mode: "all",
  years: [],
  range: null,
};
/** 共用時間選項 → 明細舊欄位鏡像（逐年多選以最早至最晚年整段
 *  表示，僅供舊版讀取；現行判定走 matchesDateSelectionTx）。 */

export const DEFAULT_PREFS: Prefs = {
  building: "A",
  query: "",
  sortKey: "date",
  sortDir: "desc",
  sortRules: [], // 空 = 預設成交日期新到舊，摘要顯示「預設」
  perPage: 10,
  filterBuildings: [],
  filterRooms: [],
  filterSources: [],
  viewMode: "matrix",
  excludeSpecial: true,
  onlyProfitKing: false,
  onlyLossKing: false,
  chartRange: { mode: "all" },
  dateSelection: DEFAULT_DATE_SELECTION,
  txDateRange: "all",
  txPriceRanges: {},
};

/** 共用偏好 key（全建案一份）。舊版每建案各存一份（zhuming-prefs / prefs-<slug>），
 *  只在遷移時讀取，不再寫入、也不刪除。 */
export const SHARED_PREFS_KEY = "tx-prefs-shared";
export const isLegacyPrefsKey = (key: string) =>
  key === "zhuming-prefs" || key.startsWith("prefs-");

export function normalizePrefs(p: unknown): Prefs | null {
  if (!p || typeof p !== "object") return null;
  const merged = { ...DEFAULT_PREFS, ...(p as Partial<Prefs>) };
  if (typeof merged.query !== "string") merged.query = "";
  merged.onlyProfitKing = merged.onlyProfitKing === true;
  merged.onlyLossKing = merged.onlyLossKing === true;
  // 明細控制組縮合不存共用偏好本體（v1.12.4 舊欄位讀取時丟棄）；
  // v1.31.0 起改手動縮合、狀態存獨立偏好鍵（見 ProjectPage），
  // 不與舊欄位混用，避免古代 true 突然讓控制組縮起。
  delete (merged as { txControlsCollapsed?: unknown }).txControlsCollapsed;
  for (const k of ["filterBuildings", "filterRooms", "filterSources"] as const) {
    const v = merged[k];
    merged[k] = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  }
  // 驗證多條件排序：只留合法且不重複的條件；舊偏好沒有 sortRules 時，
  // 把舊的單一排序（sortKey/sortDir）轉成一條規則，排序不跳掉。
  const validKeys = new Set<string>(SORT_OPTIONS.map((o) => o.key));
  const seen = new Set<string>();
  // 存下來的 sortRules 是陣列（含空陣列＝使用者全部移除、用預設排序）
  // 就尊重它，不把舊 sortKey 塞回來；欄位缺失（舊版偏好）才轉換。
  const rawRules = (p as Partial<Prefs>).sortRules;
  const rules = (Array.isArray(rawRules) ? rawRules : merged.sortRules).filter(
    (r): r is SortRule =>
      !!r &&
      typeof r === "object" &&
      validKeys.has(r.key) &&
      (r.dir === "desc" || r.dir === "asc") &&
      !seen.has(r.key) &&
      (seen.add(r.key), true),
  );
  if (rules.length === 0 && !Array.isArray(rawRules)) {
    const legacyKey = validKeys.has(merged.sortKey) ? (merged.sortKey as SortKey) : "date";
    rules.push({ key: legacyKey, dir: merged.sortDir === "asc" ? "asc" : "desc" });
  }
  // 驗證走勢圖區間舊欄位：格式不對回全部（鏡像，canonical 見下）。
  const cr = merged.chartRange as ChartRange | undefined;
  const monthOk = (s: unknown): s is string =>
    typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  merged.chartRange =
    cr?.mode === "1y" || cr?.mode === "2y" || cr?.mode === "3y" || cr?.mode === "all"
      ? { mode: cr.mode }
      : cr?.mode === "custom" && monthOk(cr.start) && monthOk(cr.end)
        ? cr.start <= cr.end
          ? { mode: "custom", start: cr.start, end: cr.end }
          : { mode: "custom", start: cr.end, end: cr.start }
        : { mode: "all" };
  // 驗證明細時間區間舊欄位：格式不對就回全部，不卡住明細。
  merged.txDateRange = normalizeCompareSellWindow(merged.txDateRange) ?? "all";
  /* 共用時間選項（v1.12.53）：有合法 canonical 就用它並重算兩面
     鏡像；舊偏好沒有時遷移——明細設過非全部以明細為準，否則
     走勢自訂／近2/3年帶過來，走勢近一年是舊預設不帶（帶了會
     突然篩掉銷售表與明細），統一後預設全部、改一處全跟上。 */
  const rawSel = (p as Partial<Prefs>).dateSelection;
  const validRange = (r: unknown): CustomMonthRange | null => {
    if (!r || typeof r !== "object") return null;
    const { fromYear, fromMonth, toYear, toMonth } = r as CustomMonthRange;
    const ok =
      [fromYear, toYear].every((y) => Number.isInteger(y) && y >= 1900 && y <= 2100) &&
      [fromMonth, toMonth].every((mo) => Number.isInteger(mo) && mo >= 1 && mo <= 12) &&
      fromYear * 12 + fromMonth <= toYear * 12 + toMonth;
    return ok ? { fromYear, fromMonth, toYear, toMonth } : null;
  };
  if (rawSel && typeof rawSel === "object") {
    const years = Array.isArray(rawSel.years)
      ? [...new Set(rawSel.years.filter((y) => Number.isInteger(y) && y >= 1900 && y <= 2100))].sort(
          (a, b) => b - a,
        )
      : [];
    const range = validRange(rawSel.range);
    const mode: DateSelectionMode =
      rawSel.mode === "1y" || rawSel.mode === "2y" || rawSel.mode === "3y"
        ? rawSel.mode
        : rawSel.mode === "customYears" && years.length
          ? "customYears"
          : rawSel.mode === "range" && range
            ? "range"
            : "all";
    merged.dateSelection = { mode, years, range };
  } else if (merged.txDateRange !== "all") {
    const r = parseCustomSellRange(merged.txDateRange);
    merged.dateSelection = r
      ? { mode: "range", years: [], range: r }
      : {
          mode: merged.txDateRange as "1y" | "2y" | "3y",
          years: [],
          range: null,
        };
  } else if (merged.chartRange.mode === "custom") {
    const [fy = 0, fm = 1] = merged.chartRange.start.split("-").map(Number);
    const [ty = 0, tm = 12] = merged.chartRange.end.split("-").map(Number);
    merged.dateSelection = {
      mode: "range",
      years: [],
      range: validRange({ fromYear: fy, fromMonth: fm, toYear: ty, toMonth: tm }),
    };
    if (!merged.dateSelection.range) merged.dateSelection = DEFAULT_DATE_SELECTION;
  } else if (merged.chartRange.mode === "2y" || merged.chartRange.mode === "3y") {
    merged.dateSelection = { mode: merged.chartRange.mode, years: [], range: null };
  } else {
    merged.dateSelection = DEFAULT_DATE_SELECTION;
  }
  merged.txDateRange = dateSelectionTxMirror(merged.dateSelection);
  merged.chartRange = dateSelectionChartMirror(merged.dateSelection);
  // 驗證價格區間：只留 slug→合法區間（normalizeTxPriceRange
  // 與房價比較共用同一驗證），壞值丟棄回預設最低／最高，
  // 不卡住明細；全 null 的社區不存。
  const rawRanges = merged.txPriceRanges;
  merged.txPriceRanges = {};
  if (rawRanges && typeof rawRanges === "object" && !Array.isArray(rawRanges)) {
    for (const [slug, r] of Object.entries(rawRanges as Record<string, unknown>)) {
      const range = normalizeTxPriceRange(r);
      if (range) merged.txPriceRanges[slug] = range;
    }
  }
  return { ...merged, sortRules: rules };
}

/* ---------- 總價／單價區間過濾共用口徑（v1.12.52） ----------
   成交明細與銷售表共用同一份狀態（prefs.txPriceRanges[slug]）與
   同一支 PriceRangeFilter template：一處調整、另一處同步。
   預設值＝該社區明細的最低／最高（總價萬、單價萬/坪；
   單價未公開者不列入極值，總價與單價最高／最低一律排除
   特殊交易（含僅車位、親友、店面/一樓、透天、事務所；
   單價 v1.12.57 使用者要求、總價 v1.19.9 補上——國泰華威
   豐年 190 萬是僅車位交易、500 萬是親友交易，住宅最低
   實際 1,565 萬，舊版總價沒排除被拉低；不受刪除特殊交易
   開關影響；全社區都是特殊交易時才退回全部明細），
   輸入框預填預設值可自行改；
   明細逐筆判定、銷售表以每戶最新一筆判定，區間外格子淡化
   降彩度（比照成交年份篩選，仍可點開）。 */

/** 載入共用偏好：已有共用一份就用它；還沒有（舊版每建案各存）時遷移取最近一份——
 *  以 savedAt 最新為準；舊資料沒有 savedAt 時，取實際改過預設值最多的一份
 *  （使用者真的設過條件的那份），全是預設就用預設。migrated=true 時呼叫端
 *  把這份寫回共用 key，之後所有建案共用；舊的每建案 key 保留不刪。 */
export function loadSharedPrefs(raw: Record<string, unknown>): { prefs: Prefs; migrated: boolean } {
  const shared = normalizePrefs(raw[SHARED_PREFS_KEY]);
  if (shared) return { prefs: shared, migrated: false };
  const legacy = Object.entries(raw)
    .filter(([key]) => isLegacyPrefsKey(key))
    .map(([, v]) => normalizePrefs(v))
    .filter((p): p is Prefs => p != null);
  if (legacy.length === 0) return { prefs: DEFAULT_PREFS, migrated: false };
  const customizedScore = (p: Prefs) =>
    (p.query ? 1 : 0) +
    (p.sortRules.length > 1 ||
    p.sortRules[0]?.key !== "date" ||
    p.sortRules[0]?.dir !== "desc"
      ? 1
      : 0) +
    (p.perPage !== DEFAULT_PREFS.perPage ? 1 : 0) +
    (p.filterBuildings.length ? 1 : 0) +
    (p.filterRooms.length ? 1 : 0) +
    (p.filterSources.length ? 1 : 0) +
    (p.excludeSpecial !== DEFAULT_PREFS.excludeSpecial ? 1 : 0) +
    (p.dateSelection.mode !== "all" ? 1 : 0);
  const best = [...legacy].sort(
    (a, b) =>
      (b.savedAt ?? 0) - (a.savedAt ?? 0) || customizedScore(b) - customizedScore(a),
  )[0];
  return { prefs: best ?? DEFAULT_PREFS, migrated: true };
}
