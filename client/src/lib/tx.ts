import type { WalkMinutes } from "../mrt-walk-data";
import type { Cell, ChartRange, CommunityAliases, CommunityDateSelection, CompareBuyWindow, CompareKingBasis, CompareSellWindow, CustomMonthRange, FirstFloorRule, LifeSortKey, LifeSortRule, MatrixReconcile, PickedKing, Prefs, ProjInfo, ResalePair, ResaleProfitStats, SortKey, Tx, TxPriceBounds, TxPriceRange, WalkMinutesSelection, WalkSortKey, WalkSortRule } from "../types";
import { fmt, fmtInt, median, rocToAd, tradeDateMs, tradeSortValue } from "./format";

export function walkLayersFor(selection: WalkMinutesSelection): WalkMinutes[] {
  return selection === "all" ? [15, 10, 5] : [selection];
}

export function compareBuyWindowYear(v: CompareBuyWindow): number | null {
  return v === "all" ? null : Number(v.slice(5));
}
/** 買入時間偏好正規化（舊值轉換不壞掉）：全部年份→全部年份、
 *  2024年後（post2024）與指定 2024 年（year:2024）→2024年後買入、
 *  其他指定年份（year:YYYY）→該年後買入（最接近的年後選項）、
 *  2024年前（pre2024）無對應年後選項→全部年份（涵蓋最接近）、
 *  更舊版 2022／2023 本來就是該年後買入→原樣對應；
 *  早於 2000 年的年份夾到 2000 年後（選項最早 2000 年）；
 *  沒存過或格式不符回 null（呼叫端用預設 2024 年後）。 */
export function normalizeCompareBuyWindow(raw: unknown): CompareBuyWindow | null {
  if (raw === "all") return "all";
  if (raw === "post2024") return "from:2024";
  if (raw === "pre2024") return "all";
  if (raw === "2022" || raw === "2023") return `from:${raw}`;
  if (typeof raw === "string") {
    const m = raw.match(/^(?:from|year):(\d{4})$/);
    if (m) {
      const y = Number(m[1]);
      if (y >= 1900 && y <= 2100)
        return `from:${Math.max(y)}`;
    }
  }
  return null;
}
export function compareBuyWindowLabel(v: CompareBuyWindow): string {
  const y = compareBuyWindowYear(v);
  return y == null ? "全部年份" : `${y}年後買入`;
}
/** 買入條件短標籤（短註一行用）：2024年後／全部年份。 */
export function compareBuyWindowShortLabel(v: CompareBuyWindow): string {
  const y = compareBuyWindowYear(v);
  return y == null ? "全部年份" : `${y}年後`;
}
/** 自訂起訖年月解析：格式或月份不符、起晚於訖回 null。 */

export function parseCustomSellRange(v: string): CustomMonthRange | null {
  const m = v.match(/^custom:(\d{4})-(\d{2}):(\d{4})-(\d{2})$/);
  if (!m) return null;
  const fromYear = Number(m[1]);
  const fromMonth = Number(m[2]);
  const toYear = Number(m[3]);
  const toMonth = Number(m[4]);
  if (
    fromYear < 1900 || fromYear > 2100 || toYear < 1900 || toYear > 2100 ||
    fromMonth < 1 || fromMonth > 12 || toMonth < 1 || toMonth > 12 ||
    fromYear * 12 + fromMonth > toYear * 12 + toMonth
  )
    return null;
  return { fromYear, fromMonth, toYear, toMonth };
}
export function makeCustomSellWindow(r: CustomMonthRange): CompareSellWindow {
  const ym = (y: number, mo: number) =>
    `${y}-${String(mo).padStart(2, "0")}`;
  return `custom:${ym(r.fromYear, r.fromMonth)}:${ym(r.toYear, r.toMonth)}`;
}
/** 時間區間偏好正規化：常用選項原樣、自訂合法才接受，
 *  格式不符回 null（呼叫端退回全部，不讓壞值卡住篩選）。 */
export function normalizeCompareSellWindow(raw: unknown): CompareSellWindow | null {
  if (raw === "all" || raw === "1y" || raw === "2y" || raw === "3y")
    return raw;
  if (typeof raw === "string") {
    const r = parseCustomSellRange(raw);
    if (r) return makeCustomSellWindow(r);
  }
  return null;
}
export function compareSellWindowLabel(v: CompareSellWindow): string {
  if (v === "all") return "全部";
  if (v === "1y" || v === "2y" || v === "3y") return `近${v[0]}年`;
  const r = parseCustomSellRange(v);
  return r
    ? `${r.fromYear}/${r.fromMonth}–${r.toYear}/${r.toMonth}`
    : "自訂";
}
/** 自訂區間完整摘要（2023年1月 – 2025年6月）；非自訂回 null。 */
export function customSellRangeLabel(v: CompareSellWindow): string | null {
  const r = parseCustomSellRange(v);
  return r
    ? `${r.fromYear}年${r.fromMonth}月 – ${r.toYear}年${r.toMonth}月`
    : null;
}
/** 時間區間毫秒界線：fromMs 含、toMs 不含（自訂結束月整月計入，
 *  toMs 為結束月次月 1 日）；null＝該側不限。近 N 年以今天往前
 *  N 年為界（含界日），與改版前口徑一致。 */
export function sellWindowBoundsMs(v: CompareSellWindow): {
  fromMs: number | null;
  toMs: number | null;
} {
  if (v === "all") return { fromMs: null, toMs: null };
  if (v === "1y" || v === "2y" || v === "3y") {
    const now = new Date();
    return {
      fromMs: Date.UTC(
        now.getFullYear() - Number(v[0]),
        now.getMonth(),
        now.getDate(),
      ),
      toMs: null,
    };
  }
  const r = parseCustomSellRange(v);
  if (!r) return { fromMs: null, toMs: null };
  return {
    fromMs: Date.UTC(r.fromYear, r.fromMonth - 1, 1),
    toMs: Date.UTC(r.toYear, r.toMonth, 1),
  };
}
/** 日期是否落在時間區間內：無法解析者在非全部時不列入。 */
export function matchesSellWindowMs(
  ms: number | null,
  v: CompareSellWindow,
): boolean {
  if (v === "all") return true;
  if (ms == null) return false;
  const { fromMs, toMs } = sellWindowBoundsMs(v);
  return (fromMs == null || ms >= fromMs) && (toMs == null || ms < toMs);
}
/** 目前時間條件短註：買入：2024年後・轉手：近2年。 */
export function timeWindowConditionText(
  buyWindow: CompareBuyWindow,
  sellWindow: CompareSellWindow,
): string {
  return `買入：${compareBuyWindowShortLabel(buyWindow)}・轉手：${compareSellWindowLabel(sellWindow)}`;
}
export function compareBuyWindowDetail(v: CompareBuyWindow): string {
  const y = compareBuyWindowYear(v);
  return y == null ? "不限買入年份" : `買入日在${y}/1/1含以後`;
}
/** 買入條件判定：buyMs 為該組第一筆（買進）成交日毫秒，
 *  日期只到年月者以該月 15 日計（tradeDateMs）；無法解析者
 *  在非全部年份時不列入。 */
export function matchesCompareBuyWindow(
  buyMs: number | null,
  v: CompareBuyWindow,
): boolean {
  const y = compareBuyWindowYear(v);
  if (y == null) return true;
  if (buyMs == null) return false;
  return buyMs >= Date.UTC(y, 0, 1);
}
/** 獲利王／賠售王排名基準：金額（預設，維持原口徑）／獲利率／年化獲利率。 */

export function normalizeWalkSort(raw: unknown): WalkSortRule[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = new Set<string>(["minutes", "distance", "price", "count", "name"]);
  const seen = new Set<string>();
  const rules: WalkSortRule[] = [];
  for (const item of raw) {
    const r = item as { key?: unknown; dir?: unknown } | null;
    if (
      r &&
      typeof r.key === "string" &&
      valid.has(r.key) &&
      !seen.has(r.key) &&
      (r.dir === "asc" || r.dir === "desc")
    ) {
      seen.add(r.key);
      rules.push({ key: r.key as WalkSortKey, dir: r.dir });
    }
  }
  return rules;
}
/** 生活機能分析清單多條件排序（v1.23.0 template）：avg 平均
 *  最近分鐘（預設排名）、within5 五分鐘內項目數、worst 最慢
 *  項目分鐘、name 名稱；空陣列＝預設平均近到遠。 */

export function normalizeLifeSort(raw: unknown): LifeSortRule[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = new Set<string>(["avg", "within5", "worst", "name"]);
  const seen = new Set<string>();
  const rules: LifeSortRule[] = [];
  for (const item of raw) {
    const r = item as { key?: unknown; dir?: unknown } | null;
    if (
      r &&
      typeof r.key === "string" &&
      valid.has(r.key) &&
      !seen.has(r.key) &&
      (r.dir === "asc" || r.dir === "desc")
    ) {
      seen.add(r.key);
      rules.push({ key: r.key as LifeSortKey, dir: r.dir });
    }
  }
  return rules;
}

export function buildingTabLabel(building: string, structure: BuildingStructure): string {
  if (building === "店面") return "店面";
  return structure === "multi" ? `${building}棟` : building;
}

/** 建築結構：multi=多棟（A棟 A1戶型）、single=單棟（A–I 是戶型/戶別欄，不是棟別）、
 *  unknown=待確認（不亂標棟別）。由查證匯入時依建案棟數與銷售表結構判定寫入 data。 */
export type BuildingStructure = "multi" | "single" | "unknown";

export function resolveStructure(
  info: { buildingStructure?: string },
  cells: { building: string; unit: string }[],
  txs: { building: string; unit: string }[],
): BuildingStructure {
  const rows = cells.length ? cells : txs;
  // 多棟但各欄棟別歸屬未取得（如該社區 3 棟 16 門牌欄、該社區 2 棟
  // 6 門牌欄、該社區 2 棟 8 門牌欄）：building 與 unit 都填門牌欄名，
  // 每一欄不是一棟。呈現上以 unknown（門牌欄整表呈現、不逐欄切棟、
  // 不標「…號棟」）處理，實際棟數仍由 buildingCount 顯示（3棟）。
  // 棟別歸屬查證到後匯入改 building=棟別、unit=戶型編號，即自動恢復
  // 棟別切換。單棟 A–I 戶別欄同為 unit===building，維持 single。
  if (
    info.buildingStructure === "multi" &&
    rows.length > 0 &&
    rows.every((r) => r.unit === r.building)
  )
    return "unknown";
  if (info.buildingStructure === "multi" || info.buildingStructure === "single")
    return info.buildingStructure;
  if (info.buildingStructure === "unknown") return "unknown";
  // 舊資料未標欄位時依銷售表結構推定：單一矩陣字母欄（unit===building）=單棟戶別；
  // 每棟底下有重複戶型編號（unit!==building）=多棟。無資料則待確認。
  if (!rows.length) return "unknown";
  return rows.every((r) => r.unit === r.building) ? "single" : "multi";
}

/** 分組標籤（明細戶別/棟別篩選、格局分佈各欄已登錄）：店面只寫店面；
 *  門牌欄名（如工業一路8號）本身已完整，不加「棟/戶」尾字；
 *  多棟字母棟別加「棟」、單棟字母戶別加「戶」。 */
export function groupLabel(building: string, structure: BuildingStructure): string {
  if (building === "店面") return "店面";
  if (building.endsWith("號") || building.length > 3) return building;
  return structure === "multi" ? `${building}棟` : `${building}戶`;
}

/** 門牌欄標題縮短（欄寬固定 78px、不撐寬）：欄名太長時去掉各欄共同
 *  路名前綴（如工業一路8之10號→8之10號、中豐路一段99號之1→99號之1），
 *  無共同前綴時去掉各自路名（如中山路26巷1號→26巷1號、仁愛路65號→65號）；
 *  縮短後仍可區分每一欄，完整門牌點標題 ⓘ 浮動顯示。縮短後撞名者
 *  維持完整欄名換行顯示，不硬縮。 */
export function shortColumnLabels(units: string[]): Map<string, string> {
  const out = new Map<string, string>();
  if (!units.some((u) => u.length > 7)) return out;
  let prefix = "";
  const first = units[0] ?? "";
  for (let i = 0; i < first.length; i++) {
    const ch = first[i] ?? "";
    if (/\d/.test(ch)) break;
    if (!units.every((u) => u[i] === ch)) break;
    prefix += ch;
  }
  const shorts = units.map((u) => {
    if (prefix.length >= 2 && u.startsWith(prefix) && u.length > prefix.length)
      return u.slice(prefix.length);
    const stripped = u.replace(/^.+?(?:大道|路|街)(?=\d)/, "");
    return stripped && stripped !== u ? stripped : u;
  });
  const counts = new Map<string, number>();
  for (const v of shorts) counts.set(v, (counts.get(v) ?? 0) + 1);
  units.forEach((u, i) => {
    const v = shorts[i] ?? u;
    if (v !== u && counts.get(v) === 1) out.set(u, v);
  });
  return out;
}

/** 欄位排序：數字自然排序，門牌「8號」排在「8之1號」前
 *  （localeCompare 會把「之」排在「號」前、8號變最後一欄）。 */
export function columnCompare(a: string, b: string): number {
  return a
    .replaceAll("號", "\u0000")
    .localeCompare(b.replaceAll("號", "\u0000"), "zh-TW", { numeric: true });
}

/** 戶別文字：多棟「A棟 A1-14F」；單棟/待確認「A-14F」，絕不寫棟。 */
export function unitText(
  structure: BuildingStructure,
  building: string,
  unit: string,
  floor?: number,
  withBuilding = false,
): string {
  const suffix = floor != null ? `-${floor}F` : "";
  if (structure === "multi" && building !== "未標") {
    if (unit === building) return `${buildingTabLabel(building, structure)}${suffix}`;
    return `${withBuilding ? `${buildingTabLabel(building, structure)} ` : ""}${unit}${suffix}`;
  }
  return `${unit}${suffix}`;
}

/** 門牌副標：欄名改採戶別代碼的社區（如 A1），原門牌保留在
 *  明細備註「門牌：範例路100號」，明細列副標與搜尋都帶出來。 */
export function doorplateOf(t: { note?: string }): string | null {
  const m = (t.note ?? "").match(/門牌：([^；]+)/);
  return m?.[1]?.trim() || null;
}

/** 戶別標籤：整串同色粗體（多棟依棟別色、單棟依戶別欄色；dimmed=特殊交易，整體深琥珀）。 */

export function aliasSourceLabel(key: string): string {
  return key === "moi" ? "內政部" : key;
}
/** 別名來源條目（排除 other）：[鍵, 別名] 清單，moi 排第一。 */
export function aliasSourceEntries(
  a: CommunityAliases,
): [string, string][] {
  const entries = Object.entries(a)
    .filter(
      (entry): entry is [string, string] =>
        entry[0] !== "other" &&
        typeof entry[1] === "string" &&
        entry[1].trim().length > 0,
    )
    .map(([key, value]) => [key, value.trim()] as [string, string]);
  entries.sort(([aKey], [bKey]) =>
    aKey === "moi" ? -1 : bKey === "moi" ? 1 : aKey.localeCompare(bKey),
  );
  return entries;
}
/** 別名清單（去重、去空白）：搜尋字串用，來源別名與其他別名都含。 */
export function aliasValues(info: ProjInfo): string[] {
  const a = info.aliases;
  if (!a) return [];
  const other =
    typeof a.other === "string"
      ? a.other.split(/[,，、;；\n]+/)
      : (a.other ?? []);
  return [
    ...new Set(
      [...aliasSourceEntries(a).map(([, value]) => value), ...other]
        .map((v) => (v ?? "").trim())
        .filter(Boolean),
    ),
  ];
}
/** 別名一行摘要：同值來源合併（如「OOO／內政部 別名」），
 *  例「XX 別名甲；OOO／內政部 別名乙」。無別名回空字串。 */
export function aliasSummary(info: ProjInfo): string {
  const a = info.aliases;
  if (!a) return "";
  const groups = new Map<string, string[]>();
  for (const [key, value] of aliasSourceEntries(a)) {
    groups.set(value, [...(groups.get(value) ?? []), aliasSourceLabel(key)]);
  }
  const parts = [...groups.entries()].map(
    ([value, labels]) => `${labels.join("／")} ${value}`,
  );
  const sourceValues = new Set(groups.keys());
  const other =
    typeof a.other === "string"
      ? a.other.split(/[,，、;；\n]+/)
      : (a.other ?? []);
  const otherList = [
    ...new Set(other.map((v) => v.trim()).filter(Boolean)),
  ].filter((v) => !sourceValues.has(v));
  if (otherList.length > 0) parts.push(`其他 ${otherList.join("、")}`);
  return parts.join("；");
}

export const SORT_OPTIONS: {
  key: SortKey;
  label: string;
  short: string;
  defaultDir: "desc" | "asc";
  descText: string;
  ascText: string;
}[] = [
  { key: "date", label: "成交日期", short: "日期", defaultDir: "desc", descText: "新到舊", ascText: "舊到新" },
  { key: "unit", label: "單價", short: "單價", defaultDir: "desc", descText: "高到低", ascText: "低到高" },
  { key: "total", label: "總價", short: "總價", defaultDir: "desc", descText: "高到低", ascText: "低到高" },
  { key: "area", label: "總坪數", short: "坪數", defaultDir: "desc", descText: "大到小", ascText: "小到大" },
  { key: "floor", label: "樓層", short: "樓層", defaultDir: "desc", descText: "高到低", ascText: "低到高" },
  { key: "unitName", label: "棟別戶別", short: "戶別", defaultDir: "asc", descText: "Z→A", ascText: "A→Z" },
  // 上漲/下跌：依該筆 vs 同戶前一筆總價漲跌幅（historyChange 口徑，
  // 同戶總價一律計、特殊交易不計）；沒有前筆/未上漲/未下跌的筆
  // 永遠排最後，不論升降。
  { key: "rise", label: "上漲", short: "上漲", defaultDir: "desc", descText: "漲幅大到小", ascText: "漲幅小到大" },
  { key: "fall", label: "下跌", short: "下跌", defaultDir: "desc", descText: "跌幅大到小", ascText: "跌幅小到大" },
];
export const sortOption = (key: SortKey) =>
  SORT_OPTIONS.find((o) => o.key === key) ??
  ({ key: "date", label: "成交日期", short: "日期", defaultDir: "desc", descText: "新到舊", ascText: "舊到新" } as const);
/** 單棟社區沒有棟別，棟別戶別排序在畫面上只寫戶別。 */
export const sortLabel = (key: SortKey, structure: BuildingStructure) =>
  key === "unitName" && structure !== "multi" ? "戶別" : sortOption(key).label;

/** 單價走勢圖區間（舊欄位，v1.12.53 起為共用時間選項的鏡像）：
 *  1y/2y/3y/all 以各建案最新成交月為基準往前算；
 *  custom 為下拉選定的絕對起訖年月（"YYYY-MM"）。 */

export function dateSelectionTxMirror(sel: CommunityDateSelection): CompareSellWindow {
  if (sel.mode === "range" && sel.range) return makeCustomSellWindow(sel.range);
  if (sel.mode === "customYears" && sel.years.length)
    return makeCustomSellWindow({
      fromYear: Math.min(...sel.years),
      fromMonth: 1,
      toYear: Math.max(...sel.years),
      toMonth: 12,
    });
  return sel.mode === "1y" || sel.mode === "2y" || sel.mode === "3y"
    ? sel.mode
    : "all";
}
/** 共用時間選項 → 走勢舊欄位鏡像（逐年多選以整段表示，同上）。 */
export function dateSelectionChartMirror(sel: CommunityDateSelection): ChartRange {
  const ym = (y: number, mo: number) => `${y}-${String(mo).padStart(2, "0")}`;
  if (sel.mode === "range" && sel.range)
    return {
      mode: "custom",
      start: ym(sel.range.fromYear, sel.range.fromMonth),
      end: ym(sel.range.toYear, sel.range.toMonth),
    };
  if (sel.mode === "customYears" && sel.years.length)
    return {
      mode: "custom",
      start: ym(Math.min(...sel.years), 1),
      end: ym(Math.max(...sel.years), 12),
    };
  return sel.mode === "1y" || sel.mode === "2y" || sel.mode === "3y"
    ? { mode: sel.mode }
    : { mode: "all" };
}
/** 改共用時間選項時一次寫 canonical＋兩面鏡像，三欄不打架。 */
export function dateSelectionPrefsPatch(
  sel: CommunityDateSelection,
): Pick<Prefs, "dateSelection" | "txDateRange" | "chartRange"> {
  return {
    dateSelection: sel,
    txDateRange: dateSelectionTxMirror(sel),
    chartRange: dateSelectionChartMirror(sel),
  };
}
/** 明細逐筆是否落在共用時間選項內：近 N 年以今天往前計
 *  （matchesSellWindowMs 既有口徑）、自訂含起訖月整月、逐年
 *  多選看成交年份；無法解析日期者在非全部時不列入。 */
export function matchesDateSelectionTx(tx: Tx, sel: CommunityDateSelection): boolean {
  if (sel.mode === "all") return true;
  if (sel.mode === "customYears") {
    if (!sel.years.length) return true;
    return sel.years.includes(Number(rocToAd(tx.tradeDate).split("/")[0]));
  }
  return matchesSellWindowMs(tradeDateMs(tx.tradeDate), dateSelectionTxMirror(sel));
}

/* 成交明細偏好全建案共用一份（v1.3.9，使用者要求）：搜尋字串、多條件排序、
   每頁筆數、特殊交易 toggle、棟別/戶別・格局・來源過濾都存同一份，
   在 A 建案設好、進 B 建案直接套用，不用重設。棟別/戶別等建案專屬選項
   在 B 建案不存在時只忽略該項（不套用、不報錯），共用設定本身不清空，
   回 A 建案仍在（見 TxList 的 effective 過濾）。 */
/** 明細價格區間（總價萬／單價萬每坪）：null＝該社區最低／最高預設值。 */

export function normalizeTxPriceRange(raw: unknown): TxPriceRange | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  const r = raw as Partial<TxPriceRange>;
  const range: TxPriceRange = {
    totalMin: num(r.totalMin),
    totalMax: num(r.totalMax),
    unitMin: num(r.unitMin),
    unitMax: num(r.unitMax),
  };
  return range.totalMin != null ||
    range.totalMax != null ||
    range.unitMin != null ||
    range.unitMax != null
    ? range
    : null;
}
/** 房價比較單價門檻正規化（v1.32.0 門檻統計）：只留有限正數，
 *  其餘（null／壞值／0 以下）一律 null＝門檻統計關閉。 */
export function normalizeUnitThreshold(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0
    ? raw
    : null;
}

export function txPriceBounds(txs: Tx[]): TxPriceBounds | null {
  if (txs.length === 0) return null;
  // 總價與單價極值一律排除特殊交易（僅車位、親友等特殊關係、
  // 店面/一樓、透天、事務所）：預設最低／最高不被特殊交易
  // 拉偏（v1.19.9 總價補排除，與單價同口徑）。全社區都是
  // 特殊交易時退回全部明細，過濾不消失。
  const pool = txs.filter((t) => !isSpecial(t));
  const basis = pool.length > 0 ? pool : txs;
  let totalMin = Infinity;
  let totalMax = -Infinity;
  let unitMin: number | null = null;
  let unitMax: number | null = null;
  for (const t of basis) {
    if (t.totalPriceWan < totalMin) totalMin = t.totalPriceWan;
    if (t.totalPriceWan > totalMax) totalMax = t.totalPriceWan;
    if (t.unitPriceWan != null) {
      if (unitMin == null || t.unitPriceWan < unitMin) unitMin = t.unitPriceWan;
      if (unitMax == null || t.unitPriceWan > unitMax) unitMax = t.unitPriceWan;
    }
  }
  return { totalMin, totalMax, unitMin, unitMax };
}
/** 與預設極值差在顯示精度內視同預設（輸入框顯示兩位小數，
 *  不因四捨五入被誤判成已調整、也不把極值那筆濾掉）。 */
export const PRICE_EPS = 0.005;
export function priceRangeActiveFlags(
  applied: TxPriceRange | null,
  bounds: TxPriceBounds,
): { total: boolean; unit: boolean; any: boolean } {
  const total =
    applied != null &&
    ((applied.totalMin != null && applied.totalMin > bounds.totalMin + PRICE_EPS) ||
      (applied.totalMax != null && applied.totalMax < bounds.totalMax - PRICE_EPS));
  const unit =
    applied != null &&
    bounds.unitMin != null &&
    bounds.unitMax != null &&
    ((applied.unitMin != null && applied.unitMin > bounds.unitMin + PRICE_EPS) ||
      (applied.unitMax != null && applied.unitMax < bounds.unitMax - PRICE_EPS));
  return { total, unit, any: total || unit };
}
export function matchesTxPriceRange(
  tx: Tx,
  applied: TxPriceRange | null,
  bounds: TxPriceBounds,
): boolean {
  if (!applied) return true;
  const flags = priceRangeActiveFlags(applied, bounds);
  if (flags.total) {
    if (applied.totalMin != null && tx.totalPriceWan < applied.totalMin - PRICE_EPS)
      return false;
    if (applied.totalMax != null && tx.totalPriceWan > applied.totalMax + PRICE_EPS)
      return false;
  }
  if (flags.unit) {
    // 單價未公開無法判定是否在區間內，區間縮小後不列入。
    if (tx.unitPriceWan == null) return false;
    if (applied.unitMin != null && tx.unitPriceWan < applied.unitMin - PRICE_EPS)
      return false;
    if (applied.unitMax != null && tx.unitPriceWan > applied.unitMax + PRICE_EPS)
      return false;
  }
  return true;
}

/** 載入共用偏好：已有共用一份就用它；還沒有（舊版每建案各存）時遷移取最近一份——
 *  以 savedAt 最新為準；舊資料沒有 savedAt 時，取實際改過預設值最多的一份
 *  （使用者真的設過條件的那份），全是預設就用預設。migrated=true 時呼叫端
 *  把這份寫回共用 key，之後所有建案共用；舊的每建案 key 保留不刪。 */

export const CATEGORY_LABEL: Record<string, string> = {
  general: "一般",
  townhouse: "透天",
  storefront: "店面/一樓",
  office: "事務所",
  special: "特殊交易",
};
/* 特殊交易判定：category 非 general，或備註明寫特殊關係／債權
   債務（2026-12-15 某案辛 B6-3F 教訓：內政部備註「受債權債務
   關係影響或債務抵償」但 category 漏標 general，曾進房價比較
   最低候選）。更名登記（關係夫妻）是原購屋更名、價格為市價，
   不在此列。資料層另由匯入防呆修正 category。 */
export const SPECIAL_NOTE_KEYWORDS = [
  "親友、員工、共有人或其他特殊關係",
  "受債權債務關係影響",
  "債務抵償",
  "債權債務",
];
export function isSpecial(t: Tx): boolean {
  if (!!t.category && t.category !== "general") return true;
  const text = `${t.note ?? ""} ${t.source ?? ""}`;
  return SPECIAL_NOTE_KEYWORDS.some((k) => text.includes(k));
}
/** 房價計入判定（房價比較與捷運地圖金額範圍共用同一口徑）：
 *  依序排除疑重複、解約、特殊交易（含店面/一樓、透天、事務所，
 *  isSpecial 判定）、無單價、成交日無法解析；
 *  回傳排除原因（null＝計入）與成交日毫秒（只到年月以該月
 *  15 日計，tradeDateMs）。 */
export type PriceTxExclusion =
  | "duplicate"
  | "cancelled"
  | "special"
  | "noUnitPrice"
  | "badDate";
export function classifyPriceTx(
  t: Tx,
): { excluded: PriceTxExclusion | null; ms: number | null } {
  if (t.source.includes("疑重複")) return { excluded: "duplicate", ms: null };
  if (isCancelledTx(t)) return { excluded: "cancelled", ms: null };
  if (isSpecial(t)) return { excluded: "special", ms: null };
  if (t.unitPriceWan == null || !(t.unitPriceWan > 0))
    return { excluded: "noUnitPrice", ms: null };
  const ms = tradeDateMs(t.tradeDate);
  if (ms == null) return { excluded: "badDate", ms: null };
  return { excluded: null, ms };
}
export function specialLabel(t: Tx): string {
  return t.category && t.category !== "general"
    ? (CATEGORY_LABEL[t.category] ?? "特殊交易")
    : "特殊交易";
}
/** 特殊交易的暖色斜紋底（淡琥珀底 + 45 度細斜紋）：剔除開啟（銷售表保留格位、
 *  明細隱藏）與關閉顯示時都保留，一眼分得出哪些是特殊交易；計入統計時單價維持紅字，
 *  已剔除時銷售表格子只留日期、斜紋與特殊交易標籤，不顯示單價／總價
 *  （v1.12.18 使用者指定，日期保留）。與未登錄的淺灰空底明顯區分；
 *  深色模式由 theme.css 變數切換。 */
export const SPECIAL_STRIPES =
  "repeating-linear-gradient(45deg, var(--special-bg) 0px, var(--special-bg) 7px, var(--special-stripe) 7px, var(--special-stripe) 9px)";
export function hasParking(t: Tx): boolean {
  return (t.parkingPriceWan != null && t.parkingPriceWan > 0) ||
    (t.parkingPing != null && t.parkingPing > 0) ||
    (!!t.parkingType?.trim() && t.parkingType.trim() !== "無" && t.parkingType.trim() !== "無車位");
}
/** 無車位判定（編碼統一為空值）：無車位時車位三欄全空、
 *  房屋坪=總坪（總坪全是房屋坪）；車位未公開則房屋坪留空、車位三欄
 *  也空，據此區分。舊編碼（parkingType=無、車位坪/價=0）與備註明寫
 *  無車位者防禦性相容（匯入防呆會掃描改空值）。 */
export function isNoParking(t: Tx): boolean {
  if (hasParking(t)) return false;
  const type = t.parkingType?.trim();
  if (type === "無" || type === "無車位") return true;
  if (t.parkingPing === 0 || t.parkingPriceWan === 0) return true;
  if (
    t.housePing != null &&
    t.areaPing != null &&
    Math.abs(t.housePing - t.areaPing) <= 0.005
  )
    return true;
  return /(^|[；;，、\s])無車位/.test(t.note ?? "");
}
/** 車位類型顯示文字：空值/舊編碼「無」不顯示（有車位坪/價但類型未公開）。 */
export function parkingTypeLabel(t: Tx): string {
  const type = t.parkingType?.trim() ?? "";
  return type === "無" || type === "無車位" ? "" : type;
}

/** 車位來源標籤（通用多來源：任一來源有提車位/車位價時以
 *  該來源為主，parkingSource 存來源名稱自由文字）：來源只在
 *  dialog 顯示（車位價旁徽章＋車位來源列），成交明細外層不
 *  顯示任何車位來源，不再標「估」；另一來源值不同時 dialog
 *  並列（parkingAlt）。舊資料無 parkingSource 時依備註
 *  「來源拆分」標記推導。 */
export function parkingSourceLabel(t: Tx): string {
  const explicit = t.parkingSource?.trim();
  if (explicit) return explicit;
  const note = t.note ?? "";
  const splitMatch = note.match(/([A-Za-z]{2,10}|內政部)(?:拆分|估算)/);
  if (splitMatch?.[1]) return splitMatch[1];
  if (/車位拆分估/.test(note)) return "拆分估算";
  return "";
}
/** 車位並列值文字：另一來源與主值不同才並列，如「OOO：250萬・9.57坪」。 */
export function parkingAltText(t: Tx): string {
  const alt = t.parkingAlt;
  if (!alt?.source) return "";
  const parts = [
    alt.parkingType?.trim() && alt.parkingType.trim() !== parkingTypeLabel(t)
      ? alt.parkingType.trim()
      : "",
    alt.parkingPriceWan != null && alt.parkingPriceWan > 0 &&
    alt.parkingPriceWan !== t.parkingPriceWan
      ? `${fmtInt(alt.parkingPriceWan)}萬`
      : "",
    alt.parkingPing != null && alt.parkingPing > 0 &&
    alt.parkingPing !== t.parkingPing
      ? `${fmt(alt.parkingPing)}坪`
      : "",
  ].filter(Boolean);
  return parts.length > 0 ? `${alt.source}：${parts.join("・")}` : "";
}

/* ---------- 單價口徑 ----------
   標籤必須與該筆實際算法一致，不再一律寫「扣車位」：
   - deducted：有車位且車位價已知，單價＝（總價−車位價）÷房屋坪；
     車位價以有提及的來源為主（OOO／XX 有提及時以他們為主），
     來源只在 dialog 顯示，不再分「扣車位・估」
   - included：有車位但車位價未公開（或數字驗算為總價÷總坪），
     單價含車位未拆，不得寫扣車位
   - none：無車位，單價＝總價÷總坪
   - unknown：車位資訊全缺（銷控表單價、坪數未公開），口徑無法
     由紀錄驗算，標「車位未公開」不猜
   判定先看數字驗算：車位價已知但單價實際等於總價÷總坪者
   歸 included；房屋坪未存但車位價已知者以反推房屋坪落在
   總坪內判定 deducted。 */
export type UnitPriceBasis =
  | "deducted"
  | "included"
  | "none"
  | "unknown";
export function unitPriceBasis(t: Tx): UnitPriceBasis {
  const parkPrice =
    t.parkingPriceWan != null && t.parkingPriceWan > 0
      ? t.parkingPriceWan
      : null;
  if (parkPrice != null) {
    const unit = t.unitPriceWan;
    if (unit != null && t.areaPing != null && t.areaPing > 0) {
      const includedCalc = t.totalPriceWan / t.areaPing;
      const housePing =
        t.housePing != null && t.housePing > 0
          ? t.housePing
          : t.parkingPing != null &&
              t.parkingPing > 0 &&
              t.areaPing > t.parkingPing
            ? t.areaPing - t.parkingPing
            : null;
      const deductedCalc =
        housePing != null ? (t.totalPriceWan - parkPrice) / housePing : null;
      // 數字明確等於總價÷總坪、且與扣車位算法差很多：含車位未拆
      if (
        Math.abs(unit - includedCalc) <= 0.06 &&
        (deductedCalc == null || Math.abs(unit - deductedCalc) > 1)
      )
        return "included";
    }
    return "deducted";
  }
  if (hasParking(t)) return "included";
  if (isNoParking(t)) return "none";
  return "unknown";
}
export const UNIT_PRICE_BASIS_LABEL: Record<UnitPriceBasis, string> = {
  deducted: "扣車位",
  included: "含車位未拆",
  none: "無車位",
  unknown: "車位未公開",
};
/** 單筆單價單位標籤：無車位只寫萬/坪，其餘括號註明口徑。 */
export function unitPriceLabel(t: Tx): string {
  const basis = unitPriceBasis(t);
  return basis === "none"
    ? "萬/坪"
    : `萬/坪（${UNIT_PRICE_BASIS_LABEL[basis]}）`;
}
export type UnitPriceBasisCounts = Record<UnitPriceBasis, number>;
export function unitPriceBasisCounts(txs: Tx[]): UnitPriceBasisCounts {
  const counts: UnitPriceBasisCounts = {
    deducted: 0,
    included: 0,
    none: 0,
    unknown: 0,
  };
  for (const t of txs) {
    if (t.unitPriceWan == null) continue;
    counts[unitPriceBasis(t)]++;
  }
  return counts;
}
/** 聚合口徑筆數短句：只列有筆數的口徑，如「扣車位 12筆・含車位未拆 3筆」。 */
export function unitPriceBasisCountsText(counts: UnitPriceBasisCounts): string {
  const parts = (
    Object.keys(UNIT_PRICE_BASIS_LABEL) as UnitPriceBasis[]
  )
    .filter((k) => counts[k] > 0)
    .map((k) => `${UNIT_PRICE_BASIS_LABEL[k]} ${counts[k]}筆`);
  return parts.length > 0 ? parts.join("・") : "尚無單價資料";
}
/** 聚合統計 ⓘ 口徑條列：混含時明示各口徑筆數，不只寫扣車位。 */
export function unitPriceBasisInfoItems(
  counts: UnitPriceBasisCounts,
  scope: string,
): string[] {
  const kinds = (Object.keys(UNIT_PRICE_BASIS_LABEL) as UnitPriceBasis[]).filter(
    (k) => counts[k] > 0,
  );
  if (kinds.length === 0) return [`${scope}尚無單價資料`];
  const items = [
    kinds.length > 1
      ? `${scope}單價口徑混含：${unitPriceBasisCountsText(counts)}`
      : `${scope}單價口徑：${unitPriceBasisCountsText(counts)}`,
  ];
  if (counts.included > 0)
    items.push("含車位未拆＝有車位但車位價未公開，單價為總價÷總坪");
  if (counts.deducted > 0)
    items.push("扣車位＝（總價−車位價）÷房屋坪；車位來源點開明細查看");
  if (counts.unknown > 0)
    items.push("車位未公開＝紀錄未載車位，單價口徑無法驗算");
  return items;
}

/** 單價口徑變更註記：同戶最新一筆與
 *  前一筆單價口徑不同（扣車位／含車位未拆／無車位／車位
 *  未公開）時，單價會假性跳高或跳低、不可直接比，須加註
 *  避免誤讀漲跌；總價不受口徑影響、漲跌照常計。回傳註記
 *  文字，口徑相同回 null。 */
export function unitPriceBasisChangeNote(prev: Tx, cur: Tx): string | null {
  const from = unitPriceBasis(prev);
  const to = unitPriceBasis(cur);
  if (from === to) return null;
  return `口徑變更：前筆${UNIT_PRICE_BASIS_LABEL[from]}→最新${UNIT_PRICE_BASIS_LABEL[to]}，單價不可直接比`;
}
/** 口徑變更小標籤（房價比較排名／比較表列）：琥珀底深字＋
 *  文字，不只靠顏色；N 為該社區目前條件內最新一筆口徑與
 *  前筆不同的戶數。 */

/* ---------- 同戶歷次交易（轉手） ---------- */
export const txUnitKey = (t: { building: string; unit: string; floor: number }) =>
  `${t.building}|${t.unit}|${t.floor}`;

/** 口徑變更對照表（社區頁與房價比較同一判定）：只看計入成交（classifyPriceTx 排除疑重複、解約、
 *  特殊交易、無單價、日期無法解析），同戶依成交日排序，每筆與
 *  前一筆計入成交比單價口徑，不同者登記 tx id → 前筆／本筆口徑。
 *  特殊交易夾在中間不遮住前一筆一般交易。 */
export type UnitPriceBasisChange = { from: UnitPriceBasis; to: UnitPriceBasis };
export function basisChangeByTxIdOf(txs: Tx[]): Map<number, UnitPriceBasisChange> {
  const eligible = txs
    .filter((t) => classifyPriceTx(t).excluded == null)
    .sort(
      (a, b) =>
        tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) ||
        a.id - b.id,
    );
  const changes = new Map<number, UnitPriceBasisChange>();
  const prevByUnit = new Map<string, Tx>();
  for (const t of eligible) {
    const key = txUnitKey(t);
    const prev = prevByUnit.get(key);
    if (prev) {
      const from = unitPriceBasis(prev);
      const to = unitPriceBasis(t);
      if (from !== to) changes.set(t.id, { from, to });
    }
    prevByUnit.set(key, t);
  }
  return changes;
}
/** 範圍內口徑變更戶數：scope 裡有任一筆與前一筆計入成交口徑
 *  不同的戶（同戶多筆只算一戶）；前筆可在 scope 之外（走勢區間
 *  首筆、AI 比較期首筆的口徑跳變一樣要提醒）。 */
export function basisChangedHouseholdsIn(txs: Tx[], scope: Tx[]): number {
  if (scope.length === 0) return 0;
  const changes = basisChangeByTxIdOf(txs);
  const keys = new Set<string>();
  for (const t of scope) if (changes.has(t.id)) keys.add(txUnitKey(t));
  return keys.size;
}
/** 最新一筆口徑變更戶數（與房價比較 basisChangedCount 同口徑）：
 *  每戶最新一筆計入成交與前筆口徑不同的戶數。 */
export function basisChangedLatestHouseholds(txs: Tx[]): number {
  const changes = basisChangeByTxIdOf(txs);
  if (changes.size === 0) return 0;
  const latestByUnit = new Map<string, Tx>();
  for (const t of txs) {
    if (classifyPriceTx(t).excluded != null) continue;
    const key = txUnitKey(t);
    const cur = latestByUnit.get(key);
    if (
      !cur ||
      tradeSortValue(t.tradeDate) > tradeSortValue(cur.tradeDate) ||
      (tradeSortValue(t.tradeDate) === tradeSortValue(cur.tradeDate) &&
        t.id > cur.id)
    )
      latestByUnit.set(key, t);
  }
  let count = 0;
  for (const t of latestByUnit.values()) if (changes.has(t.id)) count += 1;
  return count;
}
/** 口徑變更備註列（社區頁走勢／AI 卡共用，與房價比較走勢下方
 *  同款琥珀字＋⚠＋戶數，不只靠顏色）：count 0 不顯示。 */

export function storefrontTotalOf(info: ProjInfo): number | null {
  const declared =
    info.unitBreakdown?.storefront ?? info.layoutTotals?.["店面"] ?? null;
  return declared != null && Number.isFinite(declared) && declared >= 0
    ? declared
    : null;
}

export function firstFloorRule(
  info: ProjInfo,
  cells: Cell[],
  txs: Tx[],
): FirstFloorRule | null {
  const storefrontTotal = storefrontTotalOf(info);
  if (storefrontTotal == null || storefrontTotal <= 0) return null;
  const columnFloors = new Map<string, Set<number>>();
  for (const c of cells) {
    const key = `${c.building}|${c.unit}`;
    const floors = columnFloors.get(key) ?? new Set<number>();
    floors.add(c.floor);
    columnFloors.set(key, floors);
  }
  const dedicatedStorefrontColumns = new Set(
    [...columnFloors.entries()]
      .filter(([, floors]) => floors.size === 1 && floors.has(1))
      .map(([key]) => key),
  );
  const residential1F = cells.filter(
    (c) =>
      c.floor === 1 &&
      !dedicatedStorefrontColumns.has(`${c.building}|${c.unit}`),
  );
  const nonexistentKeys = new Set<string>();
  if (residential1F.length > storefrontTotal) {
    const storefrontTxKeys = new Set(
      txs.filter((t) => t.category === "storefront").map((t) => txUnitKey(t)),
    );
    const unregistered1F = residential1F.filter(
      (c) => c.status === "unregistered" && !storefrontTxKeys.has(txUnitKey(c)),
    );
    /* 戶數對帳：一樓住家與店面並存時（住家格數＝住家總戶、
       含1F住家戶），1F住家格是真實戶數不扣除；只有格數
       超出住家總戶、且超出數足以涵蓋全部1F住家未登錄格時，才
       全數視為無此戶。住家總戶未查證時維持原規則。 */
    const residentialTotal = info.unitBreakdown?.residential;
    const residentialCells = cells.filter(
      (c) => !dedicatedStorefrontColumns.has(`${c.building}|${c.unit}`),
    ).length;
    const excess =
      residentialTotal != null ? residentialCells - residentialTotal : null;
    if (excess == null || excess >= unregistered1F.length) {
      for (const c of unregistered1F) nonexistentKeys.add(txUnitKey(c));
    }
  }
  return { storefrontTotal, nonexistentKeys, dedicatedStorefrontColumns };
}

/* ---------- 銷售表對帳（無此戶格不算未登錄） ----------
   銷售表通常只含住家樓層，店面可能在表外或以1F店面欄併入；矩陣格數
   若大於住家總戶，多出的格是無此戶／店面位置，不得算未登錄。
   來源角色：XX 銷售表較準，但 XX 整欄未賣的欄位不顯示，
   須以 OOO 或內政部補欄（整欄未登錄欄也要完整長回來，
   不能因沒成交就整欄消失）；OOO 成交明細較準，筆數多者
   為主，衝突並列不合併。
   對帳三式：已登錄＋未登錄＋無此戶＝總格數、住家＋店面＝總戶數、
   已賣唯一戶＋剩餘可賣＝總戶數。一樓店面規則先扣除1F住家欄位格
   （視為無此戶，見 firstFloorRule），其餘格再對帳；預售逐筆未
   匯入的成屋案表外已賣戶以全部明細唯一戶判定，
   不把店面已售戶誤算0戶。
   無此戶位置已知時格子 status="nonexistent" 直接標示；位置未知時
   只知格數（phantomCells），格子暫仍顯示未登錄、統計扣減並註明
   位置待查證，不猜位置。phantom 判定優先序：matrixNote 明確格數 >
   unitBreakdown 住家戶數推得 > 已賣唯一戶對帳推得（僅在已登錄格
   與表內已賣戶完全吻合、且三式對得起來時才推得，避免誤扣）。 */

export function reconcileMatrix(
  info: ProjInfo,
  cells: Cell[],
  counted: Tx[] | null,
  allTxs?: Tx[],
): MatrixReconcile {
  const rule = firstFloorRule(info, cells, allTxs ?? counted ?? []);
  const ruleKeys = rule?.nonexistentKeys ?? new Set<string>();
  const registeredCells = cells.filter((c) => c.status === "registered").length;
  const unregisteredCells = cells.filter(
    (c) => c.status === "unregistered" && !ruleKeys.has(txUnitKey(c)),
  ).length;
  const nonexistentCells =
    cells.filter((c) => c.status === "nonexistent").length + ruleKeys.size;
  const effectiveCells = cells.length - nonexistentCells;
  const total = info.totalUnits ?? null;
  const cellKeys = new Set(cells.map((c) => txUnitKey(c)));
  /* 表外已賣唯一戶：預售逐筆已匯入時以計入總銷戶為準；未匯入
     （成屋案）以全部明細唯一戶判定（疑重複不計），店面已售戶
     才不會被誤算0戶、不可見差額才對得起來。 */
  const soldHouseholds: { key: string; storefront: boolean }[] = counted
    ? counted.map((t) => ({
        key: txUnitKey(t),
        storefront: t.category === "storefront",
      }))
    : [
        ...new Map(
          (allTxs ?? [])
            .filter((t) => !t.source.includes("疑重複"))
            .map((t) => [
              txUnitKey(t),
              {
                key: txUnitKey(t),
                storefront: (allTxs ?? []).some(
                  (x) =>
                    txUnitKey(x) === txUnitKey(t) &&
                    x.category === "storefront",
                ),
              },
            ]),
        ).values(),
      ];
  const outsideSold = soldHouseholds.filter((h) => !cellKeys.has(h.key));
  const outsideSoldUnits = outsideSold.length;
  const inMatrixSold = counted ? counted.length - outsideSoldUnits : null;

  let phantomCells = 0;
  const declared = info.matrixNote?.nonexistentCells;
  const residential = info.unitBreakdown?.residential;
  if (declared != null) {
    // 匯入已明寫無此戶總格數（0 也是明寫），扣掉位置已知者即位置未知格數。
    phantomCells = Math.min(
      Math.max(0, declared - nonexistentCells),
      unregisteredCells,
    );
  } else if (residential != null && effectiveCells > residential) {
    /* 格數超出住家戶數的部分＝無此戶格＋銷售表內一樓店面格。店面在
       表外時超出全為無此戶；銷售表含一樓店面格時，表內店面格
       （已賣店面在表內者＋剩餘店面認列在專屬店面欄未登錄格者）
       先扣除，不得把店面格誤算無此戶。1F住家欄位格已依一樓
       店面規則扣除，不在此重複計算。 */
    const storefrontTotal = storefrontTotalOf(info);
    let storefrontCellsInMatrix = 0;
    if (storefrontTotal != null) {
      const soldStorefront = soldHouseholds.filter((h) => h.storefront);
      const soldInMatrix = soldStorefront.filter((h) =>
        cellKeys.has(h.key),
      ).length;
      const remainingStorefront = Math.max(
        0,
        storefrontTotal - soldStorefront.length,
      );
      const unregisteredStorefront1F = cells.filter(
        (c) =>
          c.status === "unregistered" &&
          c.floor === 1 &&
          !ruleKeys.has(txUnitKey(c)),
      ).length;
      storefrontCellsInMatrix =
        soldInMatrix + Math.min(remainingStorefront, unregisteredStorefront1F);
    }
    phantomCells = Math.min(
      Math.max(0, effectiveCells - residential - storefrontCellsInMatrix),
      unregisteredCells,
    );
  } else if (
    counted &&
    total != null &&
    inMatrixSold === registeredCells &&
    cells.every((c) => c.status === "registered" || c.status === "unregistered" || c.status === "nonexistent")
  ) {
    // 已賣對帳推得：表內實際住家位置＝總戶－表外已賣－不可見住家；
    // 僅在推得的無此戶格數使「未登錄戶＋不可見＝剩餘可賣」成立時採用。
    const remaining = total - counted.length;
    const phantom = effectiveCells - (total - outsideSoldUnits);
    if (phantom > 0 && phantom <= unregisteredCells && remaining === unregisteredCells - phantom) {
      phantomCells = phantom;
    }
  }
  const invisibleUnits =
    total != null
      ? total - outsideSoldUnits - (effectiveCells - phantomCells)
      : null;
  return {
    cells: cells.length,
    registeredCells,
    unregisteredCells,
    nonexistentCells,
    phantomCells,
    unregisteredUnits: unregisteredCells - phantomCells,
    outsideSoldUnits,
    outsideSoldAllStorefront:
      outsideSold.length > 0 && outsideSold.every((h) => h.storefront),
    invisibleUnits:
      invisibleUnits != null && invisibleUnits >= 0 ? invisibleUnits : null,
    firstFloorStorefrontTotal: rule?.storefrontTotal ?? null,
    firstFloorNonexistentCells: ruleKeys.size,
    firstFloorNonexistentKeys: ruleKeys,
  };
}

/** 無此戶位置未知時的對帳說明（銷售表圖例與來源差異共用）。 */
export function phantomNote(info: ProjInfo, rec: MatrixReconcile): string {
  const total = info.totalUnits;
  const res = info.unitBreakdown?.residential;
  const store = info.unitBreakdown?.storefront;
  const office = info.unitBreakdown?.office ?? 0;
  const outsideNote =
    rec.outsideSoldUnits > 0
      ? `店面 ${rec.outsideSoldUnits} 戶已售、不在銷售表內；`
      : "";
  const breakdown =
    total != null && res != null && store != null
      ? res + store + office === total
        ? `總戶 ${total} 戶＝住家 ${res}＋店面 ${store}${office > 0 ? `＋一般事務所 ${office}` : ""}，${outsideNote}`
        : `總戶 ${total} 戶（住家 ${res}＋店面 ${store}${office > 0 ? `＋一般事務所 ${office}` : ""}，來源差異見總戶數說明），${outsideNote}`
      : total != null && rec.outsideSoldAllStorefront
        ? `總戶 ${total} 戶，已賣含表外店面 ${rec.outsideSoldUnits} 戶；`
        : "";
  return `${breakdown}銷售表另有 ${rec.phantomCells} 格應為無此戶、位置待查證，暫仍顯示未登錄、不計入未登錄統計。未登錄 ${rec.unregisteredUnits} 戶。`;
}

/** 同一戶（同棟同戶別同樓層）歷次交易配對：依成交日期由舊到新排序；
 *  「疑重複」來源不是真實轉手，不列入歷次交易也不計次數。 */
export function buildHistory(txs: Tx[]): Map<string, Tx[]> {
  const m = new Map<string, Tx[]>();
  for (const t of txs) {
    if (t.source.includes("疑重複")) continue;
    const key = txUnitKey(t);
    m.set(key, [...(m.get(key) ?? []), t]);
  }
  for (const list of m.values())
    list.sort((a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id);
  return m;
}

/** 歷次交易漲跌：同戶（同棟同戶別同樓層）總價與前一次相比，
 *  一律計漲跌（2026-12-14 該社區某戶 教訓，抓資料
 *  Skill 明訂）：房屋坪／總坪／車位坪記錄不同、缺值或拆分口徑
 *  不同、格局記錄不同，都不得擋下不計——同戶就是同一間房，
 *  坪數差異是登錄口徑問題（如有車位但車位坪未公開、匯入誤把
 *  總坪填成房屋坪），不是房屋不同。唯一例外：透天/店面/特殊
 *  交易仍列歷次表，漲跌標「-」註明原因；解約在轉手獲利統計
 *  另行排除。銷售表框線、明細徽章、轉手獲利統計共用此口徑。 */
export function historyChange(
  cur: Tx,
  prev: Tx,
): { pct: number | null; diffWan: number | null; reason: string } {
  const special = isSpecial(cur) ? cur : isSpecial(prev) ? prev : null;
  if (special)
    return { pct: null, diffWan: null, reason: `${specialLabel(special)}不計漲跌` };
  const diffWan = cur.totalPriceWan - prev.totalPriceWan;
  return { pct: (diffWan / prev.totalPriceWan) * 100, diffWan, reason: "" };
}

/** 特殊交易夾在中間（2026-12-15 使用者要求註記）：同戶歷次交易中，
 *  特殊交易（透天／店面/一樓／特殊）前後都還有交易時，與它相鄰的
 *  前後兩段依 historyChange 口徑都不計漲跌與轉手獲利，鏈就此斷開、
 *  賣家價差整組漏算。計算口徑不變（不跨特殊交易硬湊配對，特殊價格
 *  本來就不可比），改在畫面註記：轉手獲利卡列出戶別、歷次交易表
 *  標該列與前後段、成交明細列加小標籤，讓漏算看得見、找得到。
 *  特殊交易在歷次最前或最後不算夾在中間（只斷一邊，歷次表原有
 *  「不計漲跌」註明已足夠）。list 須為 buildHistory 排序後清單。 */
export function middleSpecialTxs(list: Tx[]): Tx[] {
  return list.filter(
    (t, i) => isSpecial(t) && i > 0 && i < list.length - 1,
  );
}

/** 明細列註記（特殊交易夾在中間）：特殊筆本身標「夾在中間・前後不計」，
 *  緊接其後的一般筆標「前筆特殊・未計漲跌」（解釋該列為什麼沒有
 *  上漲／賠售徽章）；其餘筆不標。回傳 tx id → { chip, aria }。 */
export function middleSpecialNoteByTxId(
  historyByKey: Map<string, Tx[]>,
): Map<number, { chip: string; aria: string }> {
  const notes = new Map<number, { chip: string; aria: string }>();
  for (const list of historyByKey.values()) {
    const middleIds = new Set(middleSpecialTxs(list).map((t) => t.id));
    if (middleIds.size === 0) continue;
    list.forEach((t, i) => {
      if (middleIds.has(t.id)) {
        notes.set(t.id, {
          chip: "夾在中間・前後不計",
          aria: `${specialLabel(t)}夾在同戶歷次交易中間，與它相鄰的前後兩段不計漲跌與轉手獲利`,
        });
      } else if (i > 0 && middleIds.has(list[i - 1]?.id ?? -1)) {
        notes.set(t.id, {
          chip: "前筆特殊・未計漲跌",
          aria: "前一筆是夾在歷次中間的特殊交易，本筆不計漲跌與轉手獲利",
        });
      }
    });
  }
  return notes;
}

/** 特殊交易夾在中間的小標籤（成交明細列）：琥珀底深琥珀字，
 *  與特殊交易斜紋／類別標籤同色系，附文字不只靠顏色。 */

/** 最新交易上漲／下跌的戶（key=棟|戶別|樓層）：只看最新一筆 vs
 *  前一筆總價，中間漲跌不管（使用者指定）。只看總價、不看
 *  單價，坪數口徑不同不擋（與歷次表漲跌同一口徑
 *  historyChange，僅透天/店面/特殊不計）。
 *  銷售表粗框（上漲亮紅／下跌螢光綠，inset 3px、不改格尺寸）、
 *  格子左上角 ↑／↓ icon、明細左粗條與戶型右方徽章、圖例戶數
 *  全部依此最新方向，兩集合互斥。螢光綠 --down 是使用者可辨識的
 *  股票式跌色，亮紅 --rise-frame 為使用者指定的漲框色，兩者都有
 *  圖例文字與 ↑／↓ 標籤，不只靠顏色。 */
export function historyTrendKeys(historyByKey: Map<string, Tx[]>): {
  latestDown: Set<string>;
  latestUp: Set<string>;
} {
  const latestDown = new Set<string>();
  const latestUp = new Set<string>();
  for (const [key, list] of historyByKey) {
    const cur = list[list.length - 1];
    const prev = list[list.length - 2];
    if (!cur || !prev || historyChange(cur, prev).pct == null) continue;
    if (cur.totalPriceWan < prev.totalPriceWan - 1e-9) latestDown.add(key);
    if (cur.totalPriceWan > prev.totalPriceWan + 1e-9) latestUp.add(key);
  }
  return { latestDown, latestUp };
}

/** 明細漲跌幅文字（一位小數、取絕對值，方向由 ↑／↓ 與上漲／賠售
 *  文字表達，明細與 dialog 歷次表膠囊同一寫法）；
 *  pct 為 null（第一筆／特殊交易）回空字串。 */

export function resaleProfitStats(
  historyByKey: Map<string, Tx[]>,
  slug: string,
): ResaleProfitStats {
  const pairs: ResalePair[] = [];
  const middleSpecialUnits: ResaleProfitStats["middleSpecialUnits"] = [];
  let multiTxHouseholds = 0;
  for (const [key, list] of historyByKey) {
    if (list.length < 2) continue;
    multiTxHouseholds += 1;
    const middleSpecials = middleSpecialTxs(list);
    const firstMiddle = middleSpecials[0];
    if (firstMiddle)
      middleSpecialUnits.push({ key, tx: firstMiddle, count: middleSpecials.length });
    for (let i = 1; i < list.length; i++) {
      const buy = list[i - 1];
      const sell = list[i];
      if (!buy || !sell) continue;
      if (isCancelledTx(buy) || isCancelledTx(sell)) continue;
      const { pct } = historyChange(sell, buy);
      if (pct == null) continue;
      const buyMs = tradeDateMs(buy.tradeDate);
      const sellMs = tradeDateMs(sell.tradeDate);
      const holdingYears =
        buyMs != null && sellMs != null
          ? (sellMs - buyMs) / (365.25 * 86_400_000)
          : null;
      const annualPct =
        holdingYears != null &&
        holdingYears >= 0.5 &&
        buy.totalPriceWan > 0 &&
        sell.totalPriceWan >= 0
          ? (Math.pow(sell.totalPriceWan / buy.totalPriceWan, 1 / holdingYears) -
              1) *
            100
          : null;
      pairs.push({
        key,
        buy,
        sell,
        profitWan: sell.totalPriceWan - buy.totalPriceWan,
        pct,
        layout: soldLayoutLabel(sell, slug) ?? "格局未顯示",
        holdingYears,
        annualPct,
      });
    }
  }
  return summarizeResalePairs(pairs, multiTxHouseholds, middleSpecialUnits);
}

/** 由一組轉手 pairs 彙總統計（社區頁全部 pairs、獲利率比較時間區間
 *  篩選後的 pairs 共用同一彙總，口徑不漂移）。 */
export function summarizeResalePairs(
  pairs: ResalePair[],
  multiTxHouseholds: number,
  middleSpecialUnits: ResaleProfitStats["middleSpecialUnits"],
): ResaleProfitStats {
  let winPairs = 0;
  let losePairs = 0;
  let flatPairs = 0;
  for (const p of pairs) {
    if (p.profitWan > 1e-9) winPairs += 1;
    else if (p.profitWan < -1e-9) losePairs += 1;
    else flatPairs += 1;
  }
  const layoutGroups = new Map<string, ResalePair[]>();
  for (const p of pairs)
    layoutGroups.set(p.layout, [...(layoutGroups.get(p.layout) ?? []), p]);
  const layoutOrder = [...LAYOUT_ORDER_ALL, "格局未顯示"];
  const byLayout = [...layoutGroups.entries()]
    .sort(([a], [b]) => layoutOrder.indexOf(a) - layoutOrder.indexOf(b))
    .map(([label, list]) => ({
      label,
      count: list.length,
      avgProfitWan: list.reduce((s, p) => s + p.profitWan, 0) / list.length,
      medianProfitWan: median(list.map((p) => p.profitWan)),
      avgPct: list.reduce((s, p) => s + p.pct, 0) / list.length,
      medianPct: median(list.map((p) => p.pct)),
    }));
  const annualPcts = pairs
    .map((p) => p.annualPct)
    .filter((v): v is number => v != null);
  return {
    pairs,
    multiTxHouseholds,
    avgPct: pairs.length
      ? pairs.reduce((s, p) => s + p.pct, 0) / pairs.length
      : null,
    medianPct: pairs.length ? median(pairs.map((p) => p.pct)) : null,
    avgProfitWan: pairs.length
      ? pairs.reduce((s, p) => s + p.profitWan, 0) / pairs.length
      : null,
    medianProfitWan: pairs.length
      ? median(pairs.map((p) => p.profitWan))
      : null,
    avgAnnualPct: annualPcts.length
      ? annualPcts.reduce((s, v) => s + v, 0) / annualPcts.length
      : null,
    medianAnnualPct: annualPcts.length ? median(annualPcts) : null,
    annualCount: annualPcts.length,
    annualExcluded: pairs.length - annualPcts.length,
    winPairs,
    losePairs,
    flatPairs,
    byLayout,
    middleSpecialUnits,
  };
}

/** 時間條件過濾轉手統計（社區頁與獲利率比較頁共用同一支，口徑不漂移）：
 *  轉手時間看該組最後一筆（賣出）成交日，近 N 年以今天往前 N 年為界
 *  （含界日）、自訂起訖年月含起訖月整月；買入時間看第一筆（買進）
 *  成交日，全部年份或某年後
 *  買入（該年 1/1 含以後），兩條件同時生效（AND）。日期只到年月者以該月 15 日
 *  計（tradeDateMs）；日期無法解析者不列入時間篩選結果。全部／全部
 *  年份時直接回原統計，數字與未過濾一致。 */
export function filterResaleStatsByTime(
  stats: ResaleProfitStats,
  sellWindow: CompareSellWindow,
  buyWindow: CompareBuyWindow,
): ResaleProfitStats {
  if (sellWindow === "all" && buyWindow === "all") return stats;
  const filteredPairs = stats.pairs.filter((pair) => {
    if (!matchesSellWindowMs(tradeDateMs(pair.sell.tradeDate), sellWindow))
      return false;
    return matchesCompareBuyWindow(tradeDateMs(pair.buy.tradeDate), buyWindow);
  });
  return summarizeResalePairs(
    filteredPairs,
    stats.multiTxHouseholds,
    stats.middleSpecialUnits,
  );
}

/** 房型過濾轉手統計（v1.39.0 獲利率比較房型多選）：只留已選
 *  房型的轉手組（pair.layout 與各房型價差矩陣同分類），重新彙總
 *  中位／平均／年化／賺賠平／byLayout，排名、比較表、房型矩陣、
 *  獲利王／賠售王與賺賠平占比共用同一份；未選（空陣列）回原統計。
 *  特殊交易夾中間註記只留已選房型的戶（依該戶特殊筆房型判定，
 *  店面／透天等非住家房型在房型過濾時不列）。 */
export function filterResaleStatsByLayout(
  stats: ResaleProfitStats,
  layouts: string[],
  slug: string,
): ResaleProfitStats {
  if (layouts.length === 0) return stats;
  return summarizeResalePairs(
    stats.pairs.filter((pair) => layouts.includes(pair.layout)),
    stats.multiTxHouseholds,
    stats.middleSpecialUnits.filter((u) =>
      layouts.includes(soldLayoutLabel(u.tx, slug) ?? "格局未顯示"),
    ),
  );
}

/** 買入時間下拉選項（動態年份，2026-12-15 使用者追加）：全部
 *  年份永遠保留；年後選項依傳入轉手組的實際買入年份決定範圍
 *  ——最早買入年（不早於 2000 年）到今年（或最晚買入年，取
 *  較晚者），屋齡短、最早買入 2024 年的社區只顯示 2024／
 *  2025／2026 年後，不列 2000–2023 年。相鄰年份組數完全相同
 *  時只保留較晚的有變化邊界年份（該段年份沒有買入，保留較晚
 *  者涵蓋的組完全相同），不一排組數相同的年份。目前已選年份
 *  即使落在範圍外或被去重修剪，也插入保留顯示為目前選項，
 *  條件不消失。每項附該條件下的轉手組數。 */
export interface BuyWindowOption {
  value: CompareBuyWindow;
  /** null＝全部年份。 */
  year: number | null;
  count: number;
}
export function buyYearsOf(pairs: ResalePair[]): number[] {
  const years: number[] = [];
  for (const pair of pairs) {
    const buyMs = tradeDateMs(pair.buy.tradeDate);
    if (buyMs != null) years.push(new Date(buyMs).getUTCFullYear());
  }
  return years;
}
/** 轉手組最早買入年份（無可解析買入日回 null）。 */
export function earliestBuyYearOf(pairs: ResalePair[]): number | null {
  const years = buyYearsOf(pairs);
  return years.length ? Math.min(...years) : null;
}
export function buyWindowOptionsOf(
  pairs: ResalePair[],
  buyWindow: CompareBuyWindow,
): BuyWindowOption[] {
  const buyYears = buyYearsOf(pairs);
  const countFrom = (y: number) => buyYears.filter((by) => by >= y).length;
  const selectedYear = compareBuyWindowYear(buyWindow);
  const yearOptions: BuyWindowOption[] = [];
  if (buyYears.length > 0) {
    const startYear = Math.max(Math.min(...buyYears));
    const endYear = Math.max(
      new Date().getFullYear(),
      Math.max(...buyYears),
    );
    for (let y = startYear; y <= endYear; y++) {
      // 去除組數相同的重複年份：與下一年組數相同（該年沒有
      // 買入）就跳過，保留較晚的有變化邊界年份；最後一年保留。
      if (y < endYear && countFrom(y) === countFrom(y + 1)) continue;
      yearOptions.push({ value: `from:${y}`, year: y, count: countFrom(y) });
    }
  }
  // 目前已選年份保留顯示：範圍外或被去重修剪都插入回來，
  // 依年份排序，不讓目前條件從選項消失。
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
  return [
    { value: "all", year: null, count: pairs.length },
    ...yearOptions,
  ];
}

/** 王冠 icon（獲利王）：金色圓底白王冠，銷售表格子徽章與獲利區塊共用。 */

export function kingBasisValue(pair: ResalePair, basis: CompareKingBasis): number {
  return basis === "amount"
    ? pair.profitWan
    : basis === "pct"
      ? pair.pct
      : (pair.annualPct ?? pair.pct);
}
export function pickResaleKing(
  pairs: ResalePair[],
  kind: "profit" | "loss",
  basis: CompareKingBasis,
): PickedKing | null {
  const candidates = pairs.filter((pair) =>
    kind === "profit" ? pair.profitWan > 1e-9 : pair.profitWan < -1e-9,
  );
  if (candidates.length === 0) return null;
  let pool = candidates;
  let annualFallback = false;
  if (basis === "annual") {
    const eligible = candidates.filter(
      (pair) => (pair.holdingYears ?? 0) >= 1 && pair.annualPct != null,
    );
    if (eligible.length > 0) pool = eligible;
    else annualFallback = true;
  }
  const pair = pool.reduce((best, cur) =>
    kind === "profit"
      ? kingBasisValue(cur, basis) > kingBasisValue(best, basis)
        ? cur
        : best
      : kingBasisValue(cur, basis) < kingBasisValue(best, basis)
        ? cur
        : best,
  );
  return { pair, annualFallback };
}
export const kingBasisLabel = (basis: CompareKingBasis) =>
  basis === "amount" ? "金額" : basis === "pct" ? "獲利率" : "年化";
/** 王的排名說明（銷售表／明細 aria 與 ⓘ 共用，隨目前基準走）。 */
export function kingRankText(kind: "profit" | "loss", basis: CompareKingBasis): string {
  if (basis === "amount")
    return kind === "profit"
      ? "歷次單次轉手賺最多金額"
      : "歷次單次轉手賠最多金額";
  if (basis === "pct")
    return kind === "profit"
      ? "歷次單次轉手獲利率最高"
      : "歷次單次轉手賠售率最高";
  return kind === "profit"
    ? "歷次單次轉手年化獲利率最高（持有滿1年優先）"
    : "歷次單次轉手年化賠售率最高（持有滿1年優先）";
}
export const KING_BASIS_OPTIONS: {
  value: CompareKingBasis;
  label: string;
  aria: string;
}[] = [
  { value: "amount", label: "金額", aria: "排名基準：獲利金額／賠售金額" },
  { value: "pct", label: "獲利率", aria: "排名基準：獲利率／賠售率" },
  { value: "annual", label: "年化", aria: "排名基準：年化獲利率／年化賠售率" },
];
/** 排名基準分段切換（社區頁轉手獲利卡與比較頁王榜共用同款：
 *  左標籤＋分段膠囊，選中黃底深字加框，與時間區間切換拉開重點色）。
 *  瀏覽選擇操作不跳 toast，局部更新不整表閃動、保留捲動。 */

export function isCancelledTx(t: Tx): boolean {
  const text = `${t.source} ${t.note} ${t.category ?? ""}`;
  if (/解約後(再次出售|重售|再售)/.test(text)) return false;
  return text.includes("解約");
}

/** 已知預售筆數：優先 presaleSales.knownCount，否則自來源差異/彙總文字擷取
 *  「預售（期）N筆」的最大值（如某案戊「預售479筆」）。 */

export function layoutLabel(t: Tx, slug?: string): string | null {
  if (t.category === "storefront") return "店面";
  if (t.category === "office") return "一般事務所";
  if (t.category === "townhouse") return "透天";
  if (t.rooms != null) return `${t.rooms}房`;
  if (slug === "zhongtai-zhuming") return t.unit.endsWith("7") ? "2房" : "3房";
  return null;
}

export const LAYOUT_CATEGORIES = ["1房", "2房", "3房", "4房(含以上)"] as const;
export const LAYOUT_ORDER_ALL = [...LAYOUT_CATEGORIES, "透天", "店面", "一般事務所"];
export function normalizeLayoutLabel(label: string | null | undefined): string | null {
  if (!label) return null;
  if (label === "店面" || label === "透天" || label === "一般事務所") return label;
  const m = label.match(/^(\d+)\s*房/);
  if (m) {
    const n = Number(m[1]);
    return n >= 4 ? "4房(含以上)" : `${n}房`;
  }
  if (/四房|4房以上/.test(label)) return "4房(含以上)";
  return null;
}
export const soldLayoutLabel = (t: Tx, slug?: string) =>
  normalizeLayoutLabel(layoutLabel(t, slug));
/** 房型標籤顯示名：長標籤縮短避免小寬度擠壓重疊（分類鍵不變）。 */
export const displayLayoutLabel = (label: string) =>
  label === "4房(含以上)" ? "4房以上" : label;

/** 已登錄唯一戶（成屋案/預售逐筆未匯入時）：同戶只計最近一筆，
 *  疑重複不計、最近一筆已解約整戶排除，與預售總銷口徑一致。 */
export function uniqueSoldHouseholds(transactions: Tx[]): Tx[] {
  const byUnit = new Map<string, Tx[]>();
  for (const t of transactions) {
    if (t.source.includes("疑重複")) continue;
    const key = txUnitKey(t);
    byUnit.set(key, [...(byUnit.get(key) ?? []), t]);
  }
  const counted: Tx[] = [];
  for (const list of byUnit.values()) {
    const sorted = [...list].sort(
      (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
    );
    const latest = sorted[sorted.length - 1];
    if (latest && !isCancelledTx(latest)) counted.push(latest);
  }
  return counted;
}

/** 銷售表欄房型（格局分佈未售判定用）：同欄已登錄戶一致或多數
 *  （過半）才推，整欄未賣欄位取查證寫入的 columnLayouts；店面
 *  交易不進同欄統計，避免把住家欄推定成店面。 */
export function columnLayoutLabel(
  info: ProjInfo,
  counted: Tx[],
  slug: string | undefined,
  building: string,
  unit: string,
): string | null {
  const counts = new Map<string, number>();
  let labeled = 0;
  for (const t of counted) {
    if (t.building !== building || t.unit !== unit) continue;
    if (t.category === "storefront" || t.category === "office") continue;
    const label = soldLayoutLabel(t, slug);
    if (!label || label === "店面" || label === "一般事務所") continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
    labeled++;
  }
  if (labeled > 0) {
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return top && top[1] * 2 > labeled ? top[0] : null;
  }
  if (slug === "zhongtai-zhuming") return unit.endsWith("7") ? "2房" : "3房";
  return normalizeLayoutLabel(
    info.columnLayouts?.[`${building}|${unit}`] ?? info.columnLayouts?.[unit],
  );
}

export function pingSplit(t: Tx) {
  const noParking = isNoParking(t);
  const hasSplit = !noParking && t.parkingPing != null && t.parkingPing > 0;
  const source = parkingSourceLabel(t);
  const estimate = source !== "" && !source.includes("內政部");
  // 房屋坪只在有真實紀錄且與總坪不同（或總坪缺）時顯示，無車位時房屋坪=總坪不重複
  const showHouse =
    t.housePing != null &&
    (t.areaPing == null || Math.abs(t.housePing - t.areaPing) > 0.005);
  return { noParking, hasSplit, estimate, source, showHouse };
}

export function roomType(t: Tx, slug?: string): string {
  if (t.rooms != null) return `${t.rooms}房`;
  if (slug === "zhongtai-zhuming") return t.unit.endsWith("7") ? "2房型" : "3房型";
  return "格局未顯示";
}

/* Toast／回到頂部／右側捲軸：v1.35.0 換跨工具共用副本
   （shared/Toast.tsx、shared/BackToTop.tsx，單一來源同步、
   副本禁止手改）；本地舊實作已移除。 */
