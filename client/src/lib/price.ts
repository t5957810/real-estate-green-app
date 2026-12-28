/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { type BuildingStructure, type CompareBuyWindow, type CompareSellWindow, type HomeProject, type Tx, type UnitPriceBasis } from "../types";
import { fmt, median } from "./format";
import { LAYOUT_CATEGORIES, compareBuyWindowYear, compareSellWindowLabel, txUnitKey } from "./tx";

/** 成交年份條件標籤（全部年份／2024年後成交）。 */
export function priceFromYearLabel(v: CompareBuyWindow): string {
  const y = compareBuyWindowYear(v);
  return y == null ? "全部年份" : `${y}年後成交`;
}

export function priceWindowLabel(v: CompareSellWindow): string {
  return compareSellWindowLabel(v);
}

export interface PriceTxItem {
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
export type PriceMetric = "unit" | "total";

export const priceMetricLabel = (m: PriceMetric) => (m === "unit" ? "單價" : "總價");

export const priceMetricUnit = (m: PriceMetric) => (m === "unit" ? "萬/坪" : "萬");

export const priceMetricValue = (item: PriceTxItem, m: PriceMetric) =>
  m === "unit" ? item.unitPrice : item.totalPrice;

/** 金額格式化：單價兩位小數；總價整數萬（中位 .5 時保留一位）。 */
export const fmtPriceMetric = (v: number | null | undefined, m: PriceMetric) =>
  v == null ? "—" : m === "unit" ? fmt(v) : fmt(v, Number.isInteger(v) ? 0 : 1);

export interface PriceMonthPoint {
  monthIdx: number;
  median: number;
  count: number;
  min: number;
  max: number;
  totalMedian: number;
  totalMin: number;
  totalMax: number;
}

export interface PriceExcluded {
  duplicate: number;
  cancelled: number;
  special: number;
  noUnitPrice: number;
  badDate: number;
}

export interface PriceBaseRow {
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

export interface PriceRow {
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
export function latestPriceItemsPerHousehold(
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
export function buildPriceRow(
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

