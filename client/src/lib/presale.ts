import { knownPropertyType } from "../components/BasicInfo";
import { type Cell, type ProjInfo, type Tx, type UnitPriceBasisCounts } from "../types";
import { tradeSortValue } from "./format";
import { LAYOUT_ORDER_ALL, columnLayoutLabel, isCancelledTx, isSpecial, layoutLabel, normalizeLayoutLabel, reconcileMatrix, soldLayoutLabel, storefrontTotalOf, txUnitKey, uniqueSoldHouseholds } from "./tx";

export function extractKnownPresaleCount(info: ProjInfo): number | null {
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

export type PresaleSales =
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
export function hasVerifiedNoPresale(info: ProjInfo): boolean {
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
export function computeFirstRegisteredEstimate(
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

export function computePresaleSales(info: ProjInfo, transactions: Tx[]): PresaleSales {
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
export interface RemainingRow {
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
export type Remaining =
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

export const LAYOUT_ORDER = ["1房", "2房", "3房", "4房", "5房", "透天", "店面", "一般事務所"];
export const layoutSort = (a: string, b: string) => {
  const ia = LAYOUT_ORDER.indexOf(a);
  const ib = LAYOUT_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "zh-TW");
};

export function computeRemaining(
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
export interface LayoutDistRow {
  label: string;
  sold: number;
  unsold: number;
  /** 店面總間數未查證時未售無法判定，圖例標待查證不寫 0。 */
  unsoldPending?: boolean;
}
export interface LayoutDistribution {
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

export function computeLayoutDistribution(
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

export interface LayoutPriceGroup {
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

