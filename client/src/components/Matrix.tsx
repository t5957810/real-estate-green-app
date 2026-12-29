import { CustomMonthRangePanel } from "./CustomMonthRangePanel";
import { InfoPopover } from "./InfoPopover";
import { PriceRangeFilter } from "./PriceRangeFilter";
import type { PriceDraftStore } from "./PriceRangeFilter";
import { buildingBg, buildingColor, fmt, fmtInt, rocToAd } from "../lib/format";
import { pageScroller, useScrollLock } from "../lib/scroll";
import { SPECIAL_STRIPES, buildingTabLabel, columnCompare, compareSellWindowLabel, customSellRangeLabel, hasParking, isNoParking, isSpecial, kingRankText, makeCustomSellWindow, phantomNote, shortColumnLabels, specialLabel, unitPriceLabel, unitText } from "../lib/tx";
import type { BuildingStructure, Cell, CommunityDateSelection, CompareKingBasis, CustomMonthRange, MatrixReconcile, ProjInfo, Tx, TxPriceBounds, TxPriceRange } from "../types";
import { InfoBlock } from "./BasicInfo";
import { SelectedOverlay } from "./DetailSheet";
import { ExcludeSpecialToggle } from "./ExcludeSpecialToggle";
import { CellKingBadge, CellLatestDownBadge, CellLatestUpBadge, CrownIcon, HistoryCountBadge, UnitLabel } from "./TxBadges";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronIcon, CloseIcon } from "./GlyphIcons";

export type SalesYearMode = "all" | "1y" | "2y" | "3y" | "custom" | "range";

/** 逐年多選 chips（銷售表上方、置頂面板、成交明細、走勢圖共用
 *  同一支，v1.12.53）：每年一顆、選中藍底加 ✓；計數口徑依
 *  surface 傳入（銷售表最新成交戶數、明細成交筆數、走勢不顯示）。 */
export function SalesYearChipList({
  availableYears,
  yearCounts,
  countUnit = "戶",
  selectedYears,
  active,
  onToggleYear,
  tabbable = true,
}: {
  availableYears: number[];
  yearCounts?: Map<number, number>;
  countUnit?: string;
  selectedYears: number[];
  /** 目前模式是否為逐年多選（非此模式 chips 一律未選樣式）。 */
  active: boolean;
  onToggleYear: (year: number) => void;
  /** 收合動畫中常駐掛載時傳 false，chips 退出 tab 順序。 */
  tabbable?: boolean;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {availableYears.map((y) => {
        const on = active && selectedYears.includes(y);
        return (
          <button
            key={y}
            type="button"
            tabIndex={tabbable ? 0 : -1}
            aria-pressed={on}
            aria-label={`${y} 年成交${yearCounts ? ` ${yearCounts.get(y) ?? 0} ${countUnit}` : ""}${on ? "，已選" : ""}`}
            onClick={() => onToggleYear(y)}
            className="pressable tnum inline-flex h-9 items-center justify-center gap-1 rounded-full px-3 text-[13px] font-bold leading-none"
            style={
              on
                ? { background: "var(--accent)", color: "var(--on-accent)" }
                : { background: "var(--surface2)", color: "var(--text)" }
            }
          >
            {on ? "✓ " : ""}{y}年
            {yearCounts && (
              <span className="text-[11px] font-semibold opacity-70">
                {yearCounts.get(y) ?? 0}{countUnit}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
/** 共用時間選項列（v1.12.53 成交明細用，選項與銷售表上方／
 *  置頂面板／走勢圖同一組同一狀態）：全部／近1/2/3年＋自訂
 *  起訖年月＋其他年份逐年多選，展開區互斥；自訂草稿與其他
 *  三處共用同一份，取消清草稿、套用四處同步。basisNote 註明
 *  本 surface 近 N 年基準口徑（選項同步、涵蓋範圍口徑不同）。 */
export function DateSelectionRow({
  label,
  selection,
  onChange,
  availableYears,
  yearCounts,
  countUnit = "筆",
  draft,
  onDraftChange,
  defaultRange,
  basisNote,
}: {
  label: string;
  selection: CommunityDateSelection;
  onChange: (sel: CommunityDateSelection) => void;
  availableYears: number[];
  yearCounts?: Map<number, number>;
  countUnit?: string;
  draft: CustomMonthRange | null;
  onDraftChange: (draft: CustomMonthRange | null) => void;
  defaultRange: CustomMonthRange;
  basisNote: string;
}) {
  const [expanded, setExpanded] = useState<"range" | "years" | null>(null);
  const rangeSummary =
    selection.mode === "range" && selection.range
      ? customSellRangeLabel(makeCustomSellWindow(selection.range))
      : null;
  const yearsSummary =
    selection.mode === "customYears"
      ? selection.years.length === 1
        ? `${selection.years[0]}年`
        : `${selection.years.length}個年份`
      : null;
  const chipClass =
    "pressable inline-flex h-9 shrink-0 items-center justify-center gap-0.5 rounded-full px-3 text-[13px] font-bold leading-none";
  const chipStyle = (on: boolean): CSSProperties =>
    on
      ? { background: "var(--accent)", color: "var(--on-accent)" }
      : { background: "var(--surface2)", color: "var(--text)" };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="shrink-0 text-xs font-bold text-[var(--dim)]">{label}</span>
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
            aria-pressed={selection.mode === opt.value}
            aria-label={`${label}${opt.label}${opt.value !== "all" ? `（${basisNote}）` : ""}`}
            onClick={() => {
              onChange({
                ...selection,
                mode: opt.value,
                years: opt.value === "all" ? [] : selection.years,
              });
              setExpanded(null);
            }}
            className={chipClass}
            style={chipStyle(selection.mode === opt.value)}
          >
            {opt.label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={expanded === "range"}
          aria-pressed={selection.mode === "range"}
          aria-label={
            rangeSummary
              ? `${label}自訂區間 ${rangeSummary}，點按修改起訖年月`
              : `${label}自訂區間，點按選擇起訖年月`
          }
          onClick={() => setExpanded((cur) => (cur === "range" ? null : "range"))}
          className={chipClass}
          style={chipStyle(selection.mode === "range")}
        >
          自訂
        </button>
        <button
          type="button"
          aria-expanded={expanded === "years"}
          aria-label={`${label}其他年份逐年多選${yearsSummary ? `，目前已選${yearsSummary}` : ""}，點按${expanded === "years" ? "收起" : "展開"}`}
          onClick={() => setExpanded((cur) => (cur === "years" ? null : "years"))}
          className={`${chipClass} tnum`}
          style={chipStyle(selection.mode === "customYears")}
        >
          {yearsSummary ?? "其他年份"}
          <span aria-hidden className="text-[10px] leading-none">
            <ChevronIcon dir={expanded === "years" ? "up" : "down"} size={10} />
          </span>
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--dim)]">
        與銷售表、置頂面板、單價走勢同一選項，任一處改全跟上；{basisNote}。
      </p>
      {rangeSummary && expanded !== "range" && (
        <button
          type="button"
          aria-expanded={false}
          aria-label={`${label}自訂區間：${rangeSummary}，點按修改起訖年月`}
          onClick={() => setExpanded("range")}
          className="pressable tnum mt-2 inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold"
          style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
        >
          自訂區間：{rangeSummary}
          <span aria-hidden className="font-semibold opacity-80">修改 <ChevronIcon dir="right" size={11} /></span>
        </button>
      )}
      {expanded === "range" && (
        <div className="mt-2 border-t border-[var(--border)] pt-2">
          <CustomMonthRangePanel
            bare
            label={label}
            noun="成交"
            initial={selection.range ?? defaultRange}
            draft={draft ?? selection.range ?? defaultRange}
            onDraftChange={onDraftChange}
            minYear={availableYears[availableYears.length - 1]}
            maxYear={availableYears[0]}
            applyAction="篩選成交明細"
            onCancel={() => {
              onDraftChange(null);
              setExpanded(null);
            }}
            onApply={(range) => {
              onChange({ ...selection, mode: "range", range });
              onDraftChange(null);
              setExpanded(null);
            }}
          />
        </div>
      )}
      {expanded === "years" && (
        <div className="mt-2 border-t border-[var(--border)] pt-2">
          <span className="text-xs font-bold text-[var(--dim)]">逐年多選</span>
          <SalesYearChipList
            availableYears={availableYears}
            yearCounts={yearCounts}
            countUnit={countUnit}
            selectedYears={selection.years}
            active={selection.mode === "customYears"}
            onToggleYear={(y) => {
              const years = selection.years.includes(y)
                ? selection.years.filter((v) => v !== y)
                : [...selection.years, y].sort((a, b) => b - a);
              onChange({
                ...selection,
                years,
                mode: years.length ? "customYears" : "all",
              });
            }}
          />
          <div className="mt-2 flex items-center justify-end gap-1">
            <button
              type="button"
              aria-label={`清除${label}篩選，顯示全部年份`}
              onClick={() => {
                onChange({ ...selection, mode: "all", years: [] });
                setExpanded(null);
              }}
              className="pressable rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--accent)]"
            >
              全部年份
            </button>
            <button
              type="button"
              aria-label={`完成${label}年份選擇，收起逐年多選`}
              onClick={() => setExpanded(null)}
              className="pressable rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-[var(--on-accent)]"
            >
              完成
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
export function Matrix({
  cells,
  latestTxByKey,
  historyCounts,
  latestDownKeys,
  latestUpKeys,
  kingKey,
  lossKingKey,
  kingBasis,
  building,
  onBuilding,
  onCell,
  selectedKey,
  sheetClosing,
  excludeSpecial,
  onExcludeSpecial,
  structure,
  info,
  reconcile,
  stickyTop,
  yearFilterActive,
  matchesYear,
  yearMode,
  onYearMode,
  selectedYears,
  onToggleYear,
  yearRange,
  onApplyYearRange,
  yearRangeDraft,
  onYearRangeDraftChange,
  defaultYearRange,
  availableYears,
  yearCounts,
  maxDataYear,
  yearMatchCount,
  priceBounds,
  appliedPriceRange,
  priceDraftStore,
  onApplyPriceRange,
  priceFilterActive,
  matchesPrice,
  priceMatchCount,
  onStuckChange,
}: {
  cells: Cell[];
  /** 每戶最新一筆交易（銷售表格子固定呈現此筆，不隨 Dialog 切換改變）。 */
  latestTxByKey: Map<string, Tx>;
  /** 同戶歷次交易次數（key=棟|戶別|樓層），>1 的格子標 ×N。 */
  historyCounts: Map<string, number>;
  /** 最新交易下跌的戶（最新總價比前一筆低），格子加粗綠框＋左上角 ↓。 */
  latestDownKeys: Set<string>;
  /** 最新交易上漲的戶（最新總價比前一筆高），格子加粗亮紅框＋左上角 ↑。 */
  latestUpKeys: Set<string>;
  /** 獲利王戶（依目前排名基準選出），該格加金色王冠徽章；無則 null。 */
  kingKey: string | null;
  /** 賠售王戶（依目前排名基準選出），該格加螢光綠傾斜王冠徽章；無賠售則 null。 */
  lossKingKey: string | null;
  /** 目前排名基準（王冠說明與 aria 隨基準走，與轉手獲利卡共用）。 */
  kingBasis: CompareKingBasis;
  building: string;
  onBuilding: (b: string) => void;
  onCell: (c: Cell, el: HTMLElement) => void;
  selectedKey: string | null;
  /** dialog 收回中：選取框 overlay 與 dialog 縮放同步淡出。 */
  sheetClosing: boolean;
  excludeSpecial: boolean;
  onExcludeSpecial: (v: boolean) => void;
  structure: BuildingStructure;
  info: ProjInfo;
  /** 銷售表對帳：未登錄戶數已扣除無此戶格（見 reconcileMatrix）。 */
  reconcile: MatrixReconcile;
  /** 置頂組 top（px）：標題列實際高度下方，標籤換行變高也不重疊。 */
  stickyTop: number;
  /** 銷售表成交年份篩選是否生效（全部年份時 false，格子不淡化）。 */
  yearFilterActive: boolean;
  /** 該戶最新一筆是否落在目前年份條件內（逐年／近年看年份、
   *  自訂區間看起訖年月，ProjectPage 統一判定）。 */
  matchesYear: (tx: Tx) => boolean;
  /** 成交年份列（與剔除開關同一區塊）：全部／近1/2/3年＋自訂
   *  起訖年月區間＋其他年份展開逐年多選。 */
  yearMode: SalesYearMode;
  onYearMode: (mode: SalesYearMode) => void;
  selectedYears: number[];
  onToggleYear: (year: number) => void;
  /** 自訂起訖年月區間（套用後保留，切換其他模式再回來草稿還在）。 */
  yearRange: CustomMonthRange | null;
  onApplyYearRange: (range: CustomMonthRange) => void;
  /** 自訂區間未套用草稿（v1.12.53）：與置頂面板共用同一份，
   *  任一處改年月另一處即時跟上；null＝跟隨套用值／預設草稿，
   *  套用或取消清回 null（ProjectPage applyYearRange／onCancel）。 */
  yearRangeDraft: CustomMonthRange | null;
  onYearRangeDraftChange: (draft: CustomMonthRange | null) => void;
  /** 自訂區間預設草稿（資料最新年份往前 3 年整段，ProjectPage 算）。 */
  defaultYearRange: CustomMonthRange;
  availableYears: number[];
  yearCounts: Map<number, number>;
  maxDataYear: number | null;
  yearMatchCount: number;
  /** 總價／單價區間過濾（v1.12.52，與成交明細共用狀態與
   *  PriceRangeFilter template）：預設本社區最低／最高可輸入
   *  調整，區間外格子淡化降彩度（以每戶最新一筆判定）。 */
  priceBounds: TxPriceBounds | null;
  appliedPriceRange: TxPriceRange | null;
  /** 價格區間未套用草稿 store（與置頂面板、成交明細共用同一份）。 */
  priceDraftStore: PriceDraftStore;
  onApplyPriceRange: (range: TxPriceRange | null) => void;
  priceFilterActive: boolean;
  matchesPrice: (tx: Tx) => boolean;
  priceMatchCount: number;
  /** 棟別置頂組是否正置頂中（回報 ProjectPage：置頂時年份列收進
      標題列圓按鈕，滑超過銷售表置頂結束即消失）。 */
  onStuckChange: (stuck: boolean) => void;
}) {
  const buildings = useMemo(() => {
    const all = [...new Set(cells.map((c) => c.building))].sort((a, b) =>
      a === "店面" ? 1 : b === "店面" ? -1 : a.localeCompare(b, "zh-TW", { numeric: true }),
    );
    // 店面欄位組（building=店面、unit=S01…）不是棟別：剔除特殊交易
    // 開啟時比照店面欄隱藏，棟別切換只列住家棟別（如某案己 A/B 棟）；
    // 取消剔除後「店面」切換出現，欄位 S01… 一組呈現。
    return excludeSpecial ? all.filter((b) => b !== "店面") : all;
  }, [cells, excludeSpecial]);
  // 單棟：A–I 是戶別欄，整張表一欄一戶別、無棟別切換；多棟才切換棟別看該棟戶型。
  // 欄位編碼（每格 unit===building，如門牌欄）一律整表呈現所有欄，
  // 不把每一欄當一棟逐欄切換（該社區 16 門牌欄一次只顯示一欄教訓）。
  const columnMode =
    structure === "single" ||
    (cells.length > 0 && cells.every((c) => c.unit === c.building));
  const active = buildings.includes(building) ? building : (buildings[0] ?? building);
  const units = useMemo(
    () =>
      columnMode
        ? [...new Set(cells.map((c) => c.unit))].sort(columnCompare)
        : [...new Set(cells.filter((c) => c.building === active).map((c) => c.unit))].sort(
            columnCompare,
          ),
    [cells, active, buildings, columnMode],
  );
  /* 一樓店面欄（如某案甲S1/S2、某案乙每棟S1/S2）：整欄只有1F，且格子
     不是已成交住家（已成交者類別為店面、未登錄者為未售店面）。
     比照 XX 銷售表，剔除特殊交易開啟時不顯示店面欄（顯示
     住宅43/23、某案乙1F只顯示住家格），取消剔除後加回右側1F；
     一般住家欄內的特殊格仍保留斜紋位置，不受此規則影響。 */
  const storefrontUnits = useMemo(
    () =>
      reconcile.firstFloorStorefrontTotal == null
        ? []
        : units.filter((u) => {
            const unitCells = cells.filter((c) =>
              columnMode ? c.unit === u : c.building === active && c.unit === u,
            );
            return (
              unitCells.length > 0 &&
              unitCells.every((c) => c.floor === 1) &&
              unitCells.every((c) => {
                const tx = latestTxByKey.get(`${c.building}|${c.unit}|${c.floor}`);
                return !tx || tx.category === "storefront";
              })
            );
          }),
    [active, cells, columnMode, reconcile.firstFloorStorefrontTotal, latestTxByKey, units],
  );
  /* 一樓住家格數（住家欄位延伸到1F的格）：某案乙一樓住家24戶與店面
     8間並存，圖例與某案甲「1樓只有店面」分開寫。 */
  const firstFloorResidentialCells = useMemo(
    () =>
      cells.filter(
        (c) =>
          c.floor === 1 &&
          c.status !== "nonexistent" &&
          !reconcile.firstFloorNonexistentKeys.has(
            `${c.building}|${c.unit}|${c.floor}`,
          ) &&
          cells.some(
            (x) => x.building === c.building && x.unit === c.unit && x.floor > 1,
          ),
      ).length,
    [cells, reconcile.firstFloorNonexistentKeys],
  );
  /* 店面欄位組（building=店面、unit=S01…，多棟店面所在棟別未知時）：
     圖例註明間數與顯示方式，棟別切換只列住家棟別。 */
  const storefrontGroupUnits = useMemo(
    () =>
      [...new Set(cells.filter((c) => c.building === "店面").map((c) => c.unit))].sort(
        (a, b) => a.localeCompare(b, "zh-TW", { numeric: true }),
      ),
    [cells],
  );
  const visibleUnits = useMemo(() => {
    const next = excludeSpecial
      ? units.filter((u) => !storefrontUnits.includes(u))
      : units;
    return next.length ? next : units;
  }, [excludeSpecial, storefrontUnits, units]);
  /* 門牌欄標題縮短＋ⓘ 完整門牌浮動顯示（欄寬固定不撐寬）。 */
  const shortLabels = useMemo(
    () => (columnMode ? shortColumnLabels(visibleUnits) : new Map<string, string>()),
    [columnMode, visibleUnits],
  );
  const [doorplateInfo, setDoorplateInfo] = useState<{
    unit: string;
    x: number;
    y: number;
  } | null>(null);
  /* 捲動隔離（v1.29.4）：門牌小卡開著鎖背景。 */
  useScrollLock(!!doorplateInfo);
  useEffect(() => {
    if (!doorplateInfo) return;
    const close = () => setDoorplateInfo(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("scroll", close, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [doorplateInfo]);
  const floors = useMemo(
    () =>
      [
        ...new Set(
          cells
            .filter((c) =>
              columnMode ? visibleUnits.includes(c.unit) : c.building === active,
            )
            .map((c) => c.floor),
        ),
      ].sort((a, b) => b - a),
    [cells, active, columnMode, visibleUnits],
  );
  const dense = false;
  const scrollRef = useRef<HTMLDivElement>(null);
  const headTrackRef = useRef<HTMLDivElement>(null);
  const floorDragRef = useRef<{ x: number; left: number } | null>(null);
  /* 銷售表還原 v1.41.0 做法（使用者要求只改銷售表）：
     棟別列＋戶別表頭是置頂組，整組 sticky 黏在標題列下方
     （只限銷售表本體，滑過表底圖例區被推出消失）；表身
     水平捲動容器（.sales-scroll）全高跟整頁直向捲，樓層欄
     sticky left；戶別表頭列在置頂組內，表身水平捲動時以
     transform 逐幀同步（觸控滑動與慣性滑行都跟到停，
     v1.41.0 定版）。不用 v1.41.1 之後的單一容器內部雙向
     捲＋th sticky（iOS 偏移雙算、表頭浮中間遮格的來源）。
     切棟別水平捲回最左，表頭同步歸零。 */
  const syncHeadTrack = () => {
    const body = scrollRef.current;
    const track = headTrackRef.current;
    if (body && track)
      track.style.transform = `translate3d(${-body.scrollLeft}px, 0, 0)`;
  };
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = 0;
    syncHeadTrack();
  }, [active, columnMode]);
  /* 水平移動不 lag：被動監聽直接寫表頭 transform（合成器
     位移），不經 React 合成事件、不 setState、不逐幀重
     渲染；不用 rAF 延後一幀，表頭與格子同幀對齊，慣性
     滑行 scroll 事件持續觸發跟到停。 */
  useEffect(() => {
    const body = scrollRef.current;
    if (!body) return;
    const onScroll = () => syncHeadTrack();
    body.addEventListener("scroll", onScroll, { passive: true });
    syncHeadTrack();
    return () => body.removeEventListener("scroll", onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, columnMode, visibleUnits.length]);
  /* 棟別列單列水平捲動：棟數多放不下時該列自己捲（整頁不橫捲、不換行往下疊），
     右邊還有棟別時右緣淡出提示可捲；選中棟別自動捲入可視範圍。 */
  const buildingRowRef = useRef<HTMLDivElement>(null);
  const [buildingFade, setBuildingFade] = useState(false);
  const fadeRafRef = useRef(0);
  const updateBuildingFade = () => {
    if (fadeRafRef.current) return;
    fadeRafRef.current = requestAnimationFrame(() => {
      fadeRafRef.current = 0;
      const el = buildingRowRef.current;
      if (el) setBuildingFade(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    });
  };
  useEffect(updateBuildingFade, [buildings, columnMode]);
  useEffect(() => {
    const el = buildingRowRef.current;
    if (!el || columnMode) return;
    const btn = el.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!btn) return;
    const left = btn.offsetLeft;
    const right = left + btn.offsetWidth;
    let target: number | null = null;
    if (left < el.scrollLeft + 4) target = Math.max(0, left - 4);
    else if (right > el.scrollLeft + el.clientWidth - 4)
      target = right - el.clientWidth + 4;
    if (target != null) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: target, behavior: reduce ? "auto" : "smooth" });
    }
  }, [active, columnMode, buildings]);
  const cellMap = useMemo(() => {
    const m = new Map<string, Cell>();
    for (const c of cells) m.set(`${c.building}|${c.unit}|${c.floor}`, c);
    return m;
  }, [cells]);
  const cellByUnitFloor = useMemo(() => {
    const m = new Map<string, Cell>();
    for (const c of cells) m.set(`${c.unit}|${c.floor}`, c);
    return m;
  }, [cells]);
  const regCount = cells.filter(
    (c) =>
      (columnMode ? visibleUnits.includes(c.unit) : c.building === active) &&
      c.status === "registered",
  ).length;
  /* 最新交易上漲／下跌戶數（圖例用）：只計銷售表內實際有格子的戶
     （粗框與 ↑／↓ icon 看得到），多棟時另列目前棟別戶數，避免切到
     沒有的棟以為標示消失。框線與 icon 同依最新一筆 vs 前一筆，戶數一致。 */
  const latestUpInTable = useMemo(() => {
    const keys = new Set<string>();
    for (const c of cells) {
      const k = `${c.building}|${c.unit}|${c.floor}`;
      if (latestUpKeys.has(k)) keys.add(k);
    }
    return keys;
  }, [cells, latestUpKeys]);
  const latestUpInBuilding = columnMode
    ? latestUpInTable.size
    : [...latestUpInTable].filter((k) => k.startsWith(`${active}|`)).length;
  const latestDownInTable = useMemo(() => {
    const keys = new Set<string>();
    for (const c of cells) {
      const k = `${c.building}|${c.unit}|${c.floor}`;
      if (latestDownKeys.has(k)) keys.add(k);
    }
    return keys;
  }, [cells, latestDownKeys]);
  const latestDownInBuilding = columnMode
    ? latestDownInTable.size
    : [...latestDownInTable].filter((k) => k.startsWith(`${active}|`)).length;
  /* 獲利王／賠售王是否在銷售表內（圖例用）：在表外（如店面欄被剔除
     隱藏或無逐戶位置）就不列圖例，避免找不到徽章。 */
  const kingInTable =
    kingKey != null &&
    cells.some((c) => `${c.building}|${c.unit}|${c.floor}` === kingKey);
  const lossKingInTable =
    lossKingKey != null &&
    cells.some((c) => `${c.building}|${c.unit}|${c.floor}` === lossKingKey);
  /* 成交年份篩選（v1.12.26 起，v1.12.34 與剔除開關合併同一
     區塊、加自訂起訖年月區間）：狀態在 ProjectPage；未置頂時
     年份列在合併區塊下半部（全部／近1/2/3年＋自訂區間＋其他
     年份逐年多選），滑到棟別置頂組置頂時合併區塊已捲出畫面、
     改由標題列圓按鈕開同一組面板，滑超過銷售表置頂結束按鈕
     即消失（onStuckChange 回報）。這裡收 yearFilterActive＋
     matchesYear 把區間外格子淡化降彩度（仍可點開明細）。
     合併區塊常駐不卸載：置頂時它已在畫面外，卸載會讓下方格子
     跳動；捲回上方自然再出現。 */
  const [expandedSection, setExpandedSection] = useState<
    "years" | "range" | null
  >(null);
  const yearCustomSummary =
    yearMode === "custom"
      ? selectedYears.length === 1
        ? `${selectedYears[0]}年`
        : selectedYears.length > 1
          ? `${selectedYears.length}個年份`
          : null
      : null;
  const yearRangeSummary =
    yearMode === "range" && yearRange
      ? customSellRangeLabel(makeCustomSellWindow(yearRange))
      : null;
  /* 摘要膠囊短格式（2024/1–2026/12）：與符合戶數同列不換行，
     完整年月在 aria 與展開面板。 */
  const yearRangeShortSummary =
    yearMode === "range" && yearRange
      ? compareSellWindowLabel(makeCustomSellWindow(yearRange))
      : null;
  /* 年份按鈕出現偵測：上方篩選區塊已捲出置頂標題列下方、
     銷售表身仍在畫面內就算「置頂中」，標題列年份按鈕出現；
     滑超過表底消失。捲動 passive＋rAF 節流，只在狀態翻轉
     時回報。 */
  const filterBlockRef = useRef<HTMLDivElement | null>(null);
  const stuckRef = useRef(false);
  useEffect(() => {
    const scroller = pageScroller();
    let raf = 0;
    const check = () => {
      raf = 0;
      const filterEl = filterBlockRef.current;
      const tableEl = scrollRef.current;
      if (!filterEl || !tableEl) return;
      const stuck =
        filterEl.getBoundingClientRect().bottom < stickyTop &&
        tableEl.getBoundingClientRect().bottom > stickyTop + 80;
      if (stuck !== stuckRef.current) {
        stuckRef.current = stuck;
        onStuckChange(stuck);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (stuckRef.current) {
        stuckRef.current = false;
        onStuckChange(false);
      }
    };
  }, [stickyTop, onStuckChange]);
  /* 格寬固定（使用者要求）：所有建案同一格寬 78px，不因欄數少就拉寬、
     欄多就在區塊內水平捲動（樓層欄凍結）；戶別表頭與格子同一
     table 欄寬（colgroup），永遠對齊。表寬＝樓層欄 32px＋
     戶別欄 78px×欄數＋border-spacing 3px×（欄數＋2）。 */
  const salesTableWidthPx =
    32 + Math.max(visibleUnits.length, 1) * 78 + (visibleUnits.length + 2) * 3;
  /* 棟別列高約 60px 含下間距，與戶別表頭列同在置頂組內
     整組 sticky；表身在置頂組下方全高呈現，整頁往下滑
     置頂組固定、格子從表頭下方滑過，滑過表底置頂組被
     圖例區推出消失（v1.12.45 定版、v1.41.0 做法）。 */
  const buildingRowClass =
    "building-scroll relative flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto";
  const buildingRowStyle: CSSProperties | undefined = buildingFade
    ? {
        maskImage: "linear-gradient(to right, black calc(100% - 28px), transparent)",
        WebkitMaskImage: "linear-gradient(to right, black calc(100% - 28px), transparent)",
      }
    : undefined;
  return (
    <section aria-label="銷售表" className="sales-section rounded-2xl bg-[var(--surface)] px-3 py-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">銷售表</h3>
        <span className="flex shrink-0 items-center gap-1">
          <span className="tnum whitespace-nowrap text-xs text-[var(--dim)]">
            {columnMode ? (
              info.matrixSkeleton === "registered_only" ? (
                `已登錄 ${regCount} 戶・未登錄待查證`
              ) : (
                `已登錄 ${regCount} 戶・未登錄 ${reconcile.unregisteredUnits} 戶`
              )
            ) : (
              <>
                <span className="font-bold" style={{ color: buildingColor(active) }}>
                  {buildingTabLabel(active, structure)}
                </span>
                已登錄 {regCount} 戶
              </>
            )}
          </span>
          <InfoPopover label="銷售表圖例">
            <InfoBlock
              title="格子怎麼看"
              items={[
                "上層成交日期、中層單價（萬/坪）、下層總價（萬）",
                "單價口徑依該筆：扣車位／含車位未拆／無車位",
                "含車位未拆＝車位價未公開，單價為總價÷總坪",
                "點開 Dialog 看該筆單價標籤與歷次交易",
                "P＝有車位；無 P 點開明細區分無車位／未公開",
              ]}
            />
            <InfoBlock
              title="漲跌框"
              items={[
                "粗亮紅框＋↑＝最新交易上漲",
                "粗綠框＋↓＝最新交易下跌（賠售）",
                "只看最新一筆與前一筆總價，中間漲跌不計",
                "黑色細框（3px）＋灰色加深底＝目前點開明細的那一格，漲跌格內圈紅綠維持",
              ]}
            />
            <InfoBlock
              title="底色與標記"
              items={[
                "淡藍灰底＝實價已登錄；淺灰＝未登錄（不等於未售）",
                info.matrixSkeleton === "registered_only" &&
                  "此表只列來源逐筆已登錄格；「—」＝逐筆未出現此戶別樓層，未登錄骨架待查證，不代表無此戶",
                reconcile.nonexistentCells > 0 &&
                  "斜紋灰格＝無此戶，不計入未登錄",
                "暖色斜紋＝特殊交易（透天、店面/一樓、事務所、特殊）",
                excludeSpecial
                  ? "目前已剔除特殊交易，不計入統計，格子只留日期與特殊交易標籤、不顯示單價總價"
                  : "目前特殊交易計入統計，單價維持紅色大字",
                "右上角數字＝同戶歷次交易次數（曾轉手）",
                "成交年份與剔除開關同一區塊（全部／近1/2/3年、自訂起訖年月、其他年份逐年多選），與置頂面板、成交明細、單價走勢同一選項，任一處改全跟上；滑到棟別置頂時收進標題列年份按鈕，區間外格子淡化降彩度，仍可點開明細",
                "近N年銷售表以資料最新年份為基準，明細以今天往前計、走勢以最新成交月往前計，選項同步、涵蓋範圍基準口徑不同",
                "總價／單價區間在同一區塊下方，預設本社區最低／最高值可輸入調整，與成交明細過濾共用同一區間；以每戶最新一筆判定，區間外格子淡化降彩度，仍可點開明細",
              ]}
            />
            {(kingInTable || lossKingInTable) && (
              <InfoBlock
                title="王冠"
                items={[
                  kingInTable &&
                    `格子右側中間金色王冠＝獲利王（同戶雙王時右側上下分置、獲利在上），${kingRankText("profit", kingBasis)}`,
                  lossKingInTable &&
                    `格子右側中間螢光綠傾斜王冠＝賠售王（同戶雙王時右側上下分置、賠售在下），${kingRankText("loss", kingBasis)}`,
                  "不限最新一筆，買進/賣出見上方「轉手獲利」",
                ]}
              />
            )}
            {columnMode && (info.buildingCount ?? 0) > 1 && (
              <InfoBlock
                title="棟別與欄位"
                items={[
                  `本案 ${info.buildingCount} 棟，各門牌欄屬於哪一棟尚未查證`,
                  "整張銷售表以門牌欄呈現、左右捲動看全部欄，不逐欄切棟",
                  "棟別歸屬查證後改以棟別切換呈現",
                ]}
              />
            )}
            {(reconcile.phantomCells > 0 ||
              reconcile.firstFloorNonexistentCells > 0 ||
              storefrontUnits.length > 0) && (
              <InfoBlock
                title="戶數對帳"
                items={[
                  reconcile.phantomCells > 0 && phantomNote(info, reconcile),
                  reconcile.firstFloorNonexistentCells > 0 &&
                    `1樓店面共 ${reconcile.firstFloorStorefrontTotal} 間，1樓只計店面戶數；1樓住家欄位格 ${reconcile.firstFloorNonexistentCells} 格為無此戶，不計入戶數與未登錄`,
                  storefrontUnits.length > 0 &&
                    firstFloorResidentialCells > 0 &&
                    `1樓住家 ${firstFloorResidentialCells} 戶＋店面 ${reconcile.firstFloorStorefrontTotal ?? storefrontUnits.length} 間（店面以${storefrontUnits.join("、")}欄呈現）`,
                  storefrontUnits.length > 0 &&
                    firstFloorResidentialCells === 0 &&
                    `1樓只有 ${reconcile.firstFloorStorefrontTotal ?? storefrontUnits.length} 戶店面（${storefrontUnits.join("、")}），住家欄位不延伸到1F`,
                ]}
              />
            )}
          </InfoPopover>
        </span>
      </div>
      {/* 銷售表上方圖例：粗框樣本與格子同款 inset 3px，框線與左上角
          ↑／↓ icon 都只依最新一筆 vs 前一筆總價（中間漲跌不管），
          粗亮紅框＋↑＝最新交易上漲、粗綠框＋↓＝最新交易下跌，
          各註明戶數（0 戶也照列，表示已查過、目前沒有）。 */}
      <div className="tnum mt-2 space-y-1 text-xs leading-relaxed text-[var(--dim)]">
        <p className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block h-[18px] w-7 shrink-0 rounded-md"
            style={{
              background: "var(--cell-registered-bg)",
              boxShadow: "inset 0 0 0 3px var(--rise-frame)",
            }}
          />
          <span
            aria-hidden
            className="export-badge flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold leading-none text-white"
            style={{ background: "var(--rise-frame)" }}
          >
            ↑
          </span>
          <span>
            <strong className="font-bold" style={{ color: "var(--rise-frame-text)" }}>
              粗亮紅框＋↑
            </strong>
            ＝最新交易上漲（共 {latestUpInTable.size} 戶
            {!columnMode && `・${buildingTabLabel(active, structure)} ${latestUpInBuilding} 戶`}
            ）
          </span>
        </p>
        <p className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block h-[18px] w-7 shrink-0 rounded-md"
            style={{
              background: "var(--cell-registered-bg)",
              boxShadow: "inset 0 0 0 3px var(--down)",
            }}
          />
          <span
            aria-hidden
            className="export-badge flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold leading-none"
            style={{ background: "var(--down)", color: "var(--down-on)" }}
          >
            ↓
          </span>
          <span>
            <strong className="font-bold" style={{ color: "var(--down-text)" }}>
              粗綠框＋↓
            </strong>
            ＝最新交易下跌・賠售（共 {latestDownInTable.size} 戶
            {!columnMode && `・${buildingTabLabel(active, structure)} ${latestDownInBuilding} 戶`}
            ）
          </span>
        </p>
        <p className="pl-[60px]">只看最新一筆與前一筆，中間漲跌不計。</p>
      </div>
      {/* 剔除特殊交易開關與成交年份列合併同一區塊（v1.12.34 使用者
          要求）：同一玻璃膠囊內上開關、下年份列，中間細分隔線，
          不再兩格分開佔空間。開關不置頂，往下滑跟著捲走。
          成交年份一開始只顯示全部／近1/2/3年＋自訂＋其他年份：
          自訂展開起訖年月區間（CustomMonthRangePanel，與獲利率／
          房價比較時間區間共用同一支），其他年份展開逐年多選，
          兩展開區互斥、在同一區塊內展開不浮層遮格子。選定自訂
          區間後年份列下方顯示摘要膠囊，點摘要可再修改；區間外
          格子淡化降彩度、仍可點開明細。滑到棟別置頂時本區塊已
          捲出畫面，改標題列圓按鈕開同一組選項（ProjectPage 依
          onStuckChange 顯示），滑超過銷售表按鈕消失。 */}
      <div ref={filterBlockRef} className="glass mt-3 rounded-[28px] px-3 py-2">
        <ExcludeSpecialToggle
          excludeSpecial={excludeSpecial}
          onExcludeSpecial={onExcludeSpecial}
        />
        {/* 只有一個成交年份也顯示（v1.12.50 使用者問該社區為何
            沒有日期區間可選）：該社區成交全在 2026 年
            （115/05–115/11、日期只到年月），舊門檻 >1 年把整列
            藏掉；單一年份仍可用自訂起訖年月篩月份、逐年多選
            也一致，所有社區同一列不因年份數消失，無成交
            資料（0 年）才不顯示。 */}
        {availableYears.length > 0 && (
          <div className="mt-2 border-t border-[var(--border)] pt-2">
            <div className="flex flex-wrap items-center gap-[2px]">
              <span className="shrink-0 text-xs font-bold text-[var(--dim)]">
                年份
              </span>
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
                    onYearMode(opt.value);
                    setExpandedSection(null);
                  }}
                  className="pressable inline-flex h-8 shrink-0 items-center justify-center rounded-full px-[5px] text-[11px] font-bold leading-none"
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
                aria-expanded={expandedSection === "range"}
                aria-pressed={yearMode === "range"}
                aria-label={
                  yearRangeSummary
                    ? `成交年份自訂區間 ${yearRangeSummary}，點按修改起訖年月`
                    : "成交年份自訂區間，點按選擇起訖年月"
                }
                onClick={() =>
                  setExpandedSection((cur) => (cur === "range" ? null : "range"))
                }
                className="pressable inline-flex h-8 shrink-0 items-center justify-center rounded-full px-[5px] text-[11px] font-bold leading-none"
                style={
                  yearMode === "range"
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { background: "var(--surface2)", color: "var(--text)" }
                }
              >
                自訂
              </button>
              <button
                type="button"
                aria-expanded={expandedSection === "years"}
                aria-label={`其他年份逐年多選${yearCustomSummary ? `，目前已選${yearCustomSummary}` : ""}，點按${expandedSection === "years" ? "收起" : "展開"}`}
                onClick={() =>
                  setExpandedSection((cur) => (cur === "years" ? null : "years"))
                }
                className="pressable tnum inline-flex h-8 shrink-0 items-center justify-center gap-0.5 rounded-full px-[5px] text-[11px] font-bold leading-none"
                style={
                  yearMode === "custom"
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { background: "var(--surface2)", color: "var(--text)" }
                }
              >
                {yearCustomSummary ?? "其他年份"}
                <span aria-hidden className="text-[10px] leading-none">
                  <ChevronIcon dir={expandedSection === "years" ? "up" : "down"} size={10} />
                </span>
              </button>
            </div>
            {yearFilterActive && (
              <div className="mt-2 flex items-center justify-between gap-2">
                {yearRangeSummary && expandedSection !== "range" ? (
                <button
                  type="button"
                  aria-expanded={false}
                  aria-label={`成交年份自訂區間：${yearRangeSummary}，點按修改起訖年月`}
                  onClick={() => setExpandedSection("range")}
                  className="pressable tnum inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold"
                  style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
                >
                  自訂區間：{yearRangeShortSummary}
                  <span aria-hidden className="font-semibold opacity-80">
                    修改 <ChevronIcon dir="right" size={11} />
                  </span>
                </button>
                ) : (
                  <span aria-hidden />
                )}
                <span className="tnum shrink-0 text-[11px] font-semibold text-[var(--dim)]">
                  符合 {yearMatchCount} 戶
                </span>
              </div>
            )}
            <div
              className="layout-detail"
              style={{
                gridTemplateRows: expandedSection === "range" ? "1fr" : "0fr",
                opacity: expandedSection === "range" ? 1 : 0,
                visibility: expandedSection === "range" ? "visible" : "hidden",
              }}
              aria-hidden={expandedSection !== "range"}
            >
              <div>
                <div className="mt-2 border-t border-[var(--border)] pt-2">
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
                      tabbable={expandedSection === "range"}
                      label="成交年份"
                      noun="成交"
                      initial={yearRange ?? defaultYearRange}
                      draft={yearRangeDraft ?? yearRange ?? defaultYearRange}
                      onDraftChange={onYearRangeDraftChange}
                      minYear={availableYears[availableYears.length - 1]}
                      maxYear={maxDataYear ?? undefined}
                      applyAction="淡化區間外格子"
                      onCancel={() => {
                        onYearRangeDraftChange(null);
                        setExpandedSection(null);
                      }}
                      onApply={(range) => {
                        onApplyYearRange(range);
                        setExpandedSection(null);
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div
              className="layout-detail"
              style={{
                gridTemplateRows: expandedSection === "years" ? "1fr" : "0fr",
                opacity: expandedSection === "years" ? 1 : 0,
                visibility: expandedSection === "years" ? "visible" : "hidden",
              }}
              aria-hidden={expandedSection !== "years"}
            >
              <div>
                <div className="mt-2 border-t border-[var(--border)] pt-2">
                  <span className="text-xs font-bold text-[var(--dim)]">
                    逐年多選
                  </span>
                  <SalesYearChipList
                    availableYears={availableYears}
                    yearCounts={yearCounts}
                    selectedYears={selectedYears}
                    active={yearMode === "custom"}
                    onToggleYear={onToggleYear}
                    tabbable={expandedSection === "years"}
                  />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--dim)]">
                      {maxDataYear ? `以資料最新 ${maxDataYear} 年為基準` : ""}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        tabIndex={expandedSection === "years" ? 0 : -1}
                        aria-label="清除年份篩選，顯示全部年份"
                        onClick={() => {
                          onYearMode("all");
                          setExpandedSection(null);
                        }}
                        className="pressable rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--accent)]"
                      >
                        全部年份
                      </button>
                      <button
                        type="button"
                        tabIndex={expandedSection === "years" ? 0 : -1}
                        aria-label="完成年份選擇，收起逐年多選"
                        onClick={() => setExpandedSection(null)}
                        className="pressable rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-[var(--on-accent)]"
                      >
                        完成
                      </button>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* 總價／單價區間過濾（v1.12.52）：與成交明細共用同一支
            PriceRangeFilter 與同一份狀態，一處套用兩處同步；
            預設本社區最低／最高預填可輸入調整，區間外格子淡化
            降彩度（以每戶最新一筆判定，仍可點開明細）。 */}
        {priceBounds && (
          <div
            className={
              availableYears.length > 0
                ? "mt-2 border-t border-[var(--border)] pt-2"
                : "mt-2"
            }
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-bold text-[var(--dim)]">價格區間</span>
              <span className="tnum text-[11px] font-semibold text-[var(--dim)]">
                {priceFilterActive
                  ? `符合 ${priceMatchCount} 戶`
                  : "區間外格子淡化降彩度"}
              </span>
            </div>
            <div className="mt-1.5">
              <PriceRangeFilter
                contextLabel="銷售表"
                bounds={priceBounds}
                applied={appliedPriceRange}
                draftStore={priceDraftStore}
                onApply={onApplyPriceRange}
              />
            </div>
          </div>
        )}
      </div>
      {/* 銷售表置頂組（還原 v1.41.0 做法）：棟別列＋戶別
          表頭整組 sticky 黏在標題列下方，整頁往下滑整組
          固定、格子從表頭下方滑過；只限銷售表本體，滑過
          表底圖例區置頂組被推出消失。表身水平捲動容器在
          置頂組下方全高呈現（.sales-scroll），戶別表頭以
          transform 同步表身水平捲動。匯出截圖 sticky 還原
          文件流（.exporting-page .sticky）。 */}
      <div
        className="sales-head-glass sticky z-30 -mx-3 px-3 pt-2"
        style={{ top: stickyTop - 8 }}
      >
        {/* 棟別切換列（僅多棟）：置頂組內、寬度吃區塊可視寬，
            表格水平捲動不跟著走；窄膠囊靠左、單列水平捲動、
            右緣淡出、選中自動捲入。單棟 A–I 是戶別欄，
            沒有棟別列。 */}
        {!columnMode && (
          <div className="pb-1.5">
                <div className="glass rounded-[28px] px-3 py-1.5">
                  <div
                    className="w-fit max-w-full rounded-full p-[3px]"
                    style={{ background: "color-mix(in srgb, var(--surface2) 62%, transparent)" }}
                  >
                    <div
                      ref={buildingRowRef}
                      onScroll={updateBuildingFade}
                      className={buildingRowClass}
                      style={buildingRowStyle}
                      role="tablist"
                      aria-label="棟別切換"
                    >
                      {buildings.map((b) => (
                        <button
                          key={b}
                          type="button"
                          role="tab"
                          aria-selected={active === b}
                          aria-label={buildingTabLabel(b, structure)}
                          onClick={() => onBuilding(b)}
                          className="pressable inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-sm font-bold leading-none hover:bg-transparent active:bg-transparent"
                          style={
                            active === b
                              ? {
                                  background: buildingBg(b),
                                  color: buildingColor(b),
                                }
                              : { color: buildingColor(b), opacity: 0.55 }
                          }
                        >
                          {buildingTabLabel(b, structure)}
                        </button>
                      ))}
                    </div>
                  </div>
            </div>
          </div>
        )}
        {/* 戶別表頭列：樓層標籤固定左側，戶別軌道 transform
            同步表身水平捲動（欄寬 78px、間距 3px 與表身
            colgroup／border-spacing 同規格，永遠對齊）。 */}
        <div className="relative">
          <span className="sales-head-cell absolute bottom-0 left-0 top-0 z-10 flex w-8 items-center justify-center text-center text-xs font-medium text-[var(--dim)]">
            樓層
          </span>
          <div className="overflow-hidden" style={{ marginLeft: 35 }}>
            <div
              ref={headTrackRef}
              className="flex w-max gap-[3px] will-change-transform [backface-visibility:hidden]"
            >
              {visibleUnits.map((u) => {
                const short = shortLabels.get(u);
                return (
                  <div key={u} className="w-[78px] shrink-0">
                    <span
                          className={`sales-head-cell relative mx-[2px] flex min-h-8 items-center justify-center break-all px-0.5 py-1 text-center font-bold leading-[1.15] ${
                            (short ?? u).length > 4 ? "text-[11px]" : "text-xs"
                          }`}
                        >
                          {short ? (
                            <>
                              <span style={{ color: buildingColor(u) }}>{short}</span>
                              <button
                                type="button"
                                aria-label={`查看完整門牌 ${u}`}
                                aria-expanded={doorplateInfo?.unit === u}
                                onClick={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  setDoorplateInfo((cur) =>
                                    cur?.unit === u
                                      ? null
                                      : { unit: u, x: r.left + r.width / 2, y: r.bottom },
                                  );
                                }}
                                className="pressable absolute -right-0.5 -top-0.5 flex h-7 w-7 items-start justify-end p-0.5 text-[var(--accent)]"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                                  <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="2" />
                                  <circle cx="12" cy="7.6" r="1.5" fill="currentColor" />
                                  <path d="M12 11v5.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                                </svg>
                              </button>
                            </>
                          ) : (
                            <UnitLabel building={columnMode ? u : active} unit={u} structure={structure} />
                          )}
                        </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="relative z-0">
        <div
          ref={scrollRef}
          data-export-expand=""
          className="sales-scroll"
          aria-label="銷售表可左右捲動"
        >
          {/* 上方預留 6px 給第一列筆數徽章半出格外、右邊
              預留 6px 給最右欄徽章，完整可見不被裁切。 */}
          <div
            style={{
              width: salesTableWidthPx + 6,
              minWidth: "100%",
              paddingTop: 6,
              paddingRight: 6,
            }}
          >
            <table
              className="sales-grid tnum border-separate"
              data-cols={visibleUnits.length}
              style={{
                tableLayout: "fixed",
                width: salesTableWidthPx,
                borderSpacing: 3,
                marginLeft: -3,
              }}
            >
              <colgroup>
                <col style={{ width: 32 }} />
                {visibleUnits.map((u) => (
                  <col key={u} style={{ width: 78 }} />
                ))}
              </colgroup>
              <tbody>
                {floors.map((f) => (
                  <tr key={`row-${f}`}>
                    <th
                      scope="row"
                      data-freeze-left=""
                      className="tnum select-none p-0 text-center align-middle text-xs font-medium text-transparent"
                    >
                      {f}F
                    </th>
                    {visibleUnits.map((u) => {
                      const cellNode = (() => {
                const cell = columnMode
                  ? cellByUnitFloor.get(`${u}|${f}`)
                  : cellMap.get(`${active}|${u}|${f}`);
                if (!cell) {
                  /* 一樓店面規則：1F列只顯示店面格，住家欄位在1F沒有
                     格子就是無此戶（如某案甲1F只有S1/S2，其餘欄無此戶）；
                     店面欄上方樓層交叉位置留白。店面間數未查證時不套用，
                     交叉位置維持留白、不猜。 */
                  if (f === 1 && reconcile.firstFloorStorefrontTotal != null)
                    return (
                      <span
                        key={`${u}-${f}`}
                        role="img"
                        aria-label={`${unitText(structure, columnMode ? u : active, u, f, true)} 無此戶`}
                        className="flex h-[70px] items-center justify-center rounded-lg text-xs text-[var(--dim)]"
                        style={{
                          background:
                            "repeating-linear-gradient(45deg, var(--surface2) 0px, var(--surface2) 7px, var(--border) 7px, var(--border) 8px)",
                        }}
                      >
                        無此戶
                      </span>
                    );
                  if (storefrontUnits.length > 0 && (storefrontUnits.includes(u) || f === 1))
                    return <span key={`${u}-${f}`} aria-hidden className="h-[70px] rounded-lg" />;
                  return (
                    <span
                      key={`${u}-${f}`}
                      className="flex h-[70px] items-center justify-center rounded-lg bg-[var(--surface2)] text-xs text-[var(--dim)]"
                    >
                      —
                    </span>
                  );
                }
                if (
                  cell.status === "nonexistent" ||
                  reconcile.firstFloorNonexistentKeys.has(
                    `${cell.building}|${cell.unit}|${cell.floor}`,
                  )
                )
                  return (
                    <span
                      key={`${u}-${f}`}
                      role="img"
                      aria-label={`${unitText(structure, cell.building, u, f, true)} 無此戶`}
                      className="flex h-[70px] items-center justify-center rounded-lg text-xs text-[var(--dim)]"
                      style={{
                        background:
                          "repeating-linear-gradient(45deg, var(--surface2) 0px, var(--surface2) 7px, var(--border) 7px, var(--border) 8px)",
                      }}
                    >
                      無此戶
                    </span>
                  );
                const tx = latestTxByKey.get(`${cell.building}|${cell.unit}|${cell.floor}`);
                const historyCount =
                  historyCounts.get(`${cell.building}|${cell.unit}|${cell.floor}`) ?? 0;
                // 框線與左上角 icon 都只依最新一筆 vs 前一筆總價，互斥。
                const latestDown = latestDownKeys.has(
                  `${cell.building}|${cell.unit}|${cell.floor}`,
                );
                const latestUp = latestUpKeys.has(
                  `${cell.building}|${cell.unit}|${cell.floor}`,
                );
                const reg = cell.status === "registered";
                // 勾選刪除特殊交易時，特殊格只隱藏價格資訊（單價／總價／P），
                // 日期、斜紋底與特殊交易標籤保留（v1.12.18 使用者指定）；
                // 取消勾選恢復日期／單價／總價完整顯示。
                const hidePrice = !!tx && isSpecial(tx) && excludeSpecial;
                const isSelected =
                  selectedKey === `${cell.building}|${cell.unit}|${cell.floor}`;
                const isKingCell =
                  kingKey === `${cell.building}|${cell.unit}|${cell.floor}`;
                const isLossKingCell =
                  lossKingKey === `${cell.building}|${cell.unit}|${cell.floor}`;
                return (
                  <button
                    key={`${u}-${f}`}
                    type="button"
                    aria-label={`${unitText(structure, cell.building, u, f, true)} ${reg ? "實價已登錄" : "未登錄"}${tx ? hidePrice ? `，${rocToAd(tx.tradeDate)}成交` : `，${rocToAd(tx.tradeDate)}成交，單價 ${fmt(tx.unitPriceWan)} ${unitPriceLabel(tx)}，總價 ${fmtInt(tx.totalPriceWan)} 萬${hasParking(tx) ? "，有車位" : isNoParking(tx) ? "，無車位" : "，車位未公開"}` : ""}${tx && isSpecial(tx) ? `，${specialLabel(tx)}${excludeSpecial ? "，已剔除統計" : ""}` : ""}${historyCount > 1 ? `，同戶歷次交易 ${historyCount} 次，曾轉手` : ""}${latestDown ? "，最新交易下跌，賠售" : latestUp ? "，最新交易上漲" : ""}${kingKey === `${cell.building}|${cell.unit}|${cell.floor}` ? `，獲利王，${kingRankText("profit", kingBasis)}` : ""}${lossKingKey === `${cell.building}|${cell.unit}|${cell.floor}` ? `，賠售王，${kingRankText("loss", kingBasis)}` : ""}${priceFilterActive && !(tx && matchesPrice(tx)) ? "，價格區間外" : ""}`}
                    data-cell-key={`${cell.building}|${cell.unit}|${cell.floor}`}
                    aria-pressed={selectedKey === `${cell.building}|${cell.unit}|${cell.floor}`}
                    onClick={(e) => onCell(cell, e.currentTarget)}
                    className="pressable tnum relative flex h-[70px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0 py-1 text-center leading-tight"
                    style={{
                      // 特殊格不論剔除開關都保留琥珀斜紋＋深琥珀字＋類別標籤；
                      // 計入統計時只有單價維持紅字（見下方 cell-price）。
                      // 已登錄格底淡藍灰（v1.12.25 評估換色），未登錄淺灰維持區分。
                      // 被點開明細的那格加深底＋黑色細框在 SelectedOverlay
                      // 圖層（可同步淡出）；格子本身維持原本底色，overlay
                      // 淡出時逐漸透出、不瞬間跳色。
                      background:
                        tx && isSpecial(tx)
                          ? SPECIAL_STRIPES
                          : reg
                            ? "var(--cell-registered-bg)"
                            : "var(--surface2)",
                      color:
                        tx && isSpecial(tx)
                          ? "var(--special-text)"
                          : reg
                            ? "var(--text)"
                            : "var(--dim)",
                      // 最新交易下跌螢光綠粗框／上漲亮紅粗框 inset 3px（不改格
                      // 尺寸，兩者互斥），永遠在最外圈不因選取跳位；被點開
                      // 明細那格的黑色細框在 overlay 上（3px，v1.12.31；
                      // 漲跌格外圈黑 2px、內圈 3–6px 紅綠複刻一份，
                      // 兩種標示同時看得到，
                      // overlay 淡出時與格子本身的漲跌框交叉淡接）。
                      boxShadow: latestDown
                        ? "inset 0 0 0 3px var(--down)"
                        : latestUp
                          ? "inset 0 0 0 3px var(--rise-frame)"
                          : undefined,
                      // 年份／價格篩選標示：區間外格子灰階低飽和淡化
                      // （filter＋opacity 套整個格子，皇冠／徽章／
                      // 漲跌框同步降彩度不搶眼；仍可點開明細），
                      // 區間內維持鮮明原樣。價格以最新一筆判定，
                      // 與成交明細共用同一區間狀態。
                      opacity:
                        (yearFilterActive && !(tx && matchesYear(tx))) ||
                        (priceFilterActive && !(tx && matchesPrice(tx)))
                          ? 0.45
                          : undefined,
                      filter:
                        (yearFilterActive && !(tx && matchesYear(tx))) ||
                        (priceFilterActive && !(tx && matchesPrice(tx)))
                          ? "grayscale(0.85) saturate(0.15)"
                          : undefined,
                    }}
                  >
                    {isSelected && (
                      <SelectedOverlay
                        closing={sheetClosing}
                        background={
                          tx && isSpecial(tx)
                            ? "var(--selected-overlay)"
                            : "var(--selected-bg)"
                        }
                        boxShadow={[
                          "inset 0 0 0 3px var(--selected-frame)",
                          latestDown
                            ? "inset 0 0 0 6px var(--down)"
                            : latestUp
                              ? "inset 0 0 0 6px var(--rise-frame)"
                              : null,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      />
                    )}
                    <HistoryCountBadge count={historyCount} />
                    {latestDown && <CellLatestDownBadge />}
                    {latestUp && <CellLatestUpBadge />}
                    {isKingCell && (
                      <CellKingBadge kind="profit" paired={isLossKingCell} />
                    )}
                    {isLossKingCell && (
                      <CellKingBadge kind="loss" paired={isKingCell} />
                    )}
                    {/* 內容靠上固定起點（v1.12.26）：一般／上漲／賠售／特殊格
                        日期同字級同基線對齊，特殊標籤在下方不擠日期。 */}
                    <span className="relative z-[1] flex h-full flex-col items-center justify-start gap-0.5 pt-0.5">
                    {tx ? (
                      <>
                        {dense ? (
                          <span
                            className={`cell-date text-center ${isSpecial(tx) ? "font-extrabold" : "cell-date-pill cell-date-pill-dense"}`}
                            style={isSpecial(tx) ? { color: "var(--special-text)" } : undefined}
                          >
                            <span className="block">{rocToAd(tx.tradeDate).split("/")[0]}/</span>
                            <span className="block">
                              {rocToAd(tx.tradeDate).split("/").slice(1).join("/")}
                            </span>
                          </span>
                        ) : (
                          <span
                            className={`cell-date whitespace-nowrap ${isSpecial(tx) ? "font-extrabold" : "cell-date-pill"}`}
                            style={isSpecial(tx) ? { color: "var(--special-text)" } : undefined}
                          >
                            {rocToAd(tx.tradeDate)}
                          </span>
                        )}
                        {!hidePrice && (
                        <>
                        <span className="flex items-baseline justify-center gap-0.5 whitespace-nowrap">
                          <span
                            className="cell-price font-extrabold"
                            style={{
                              color:
                                isSpecial(tx) && excludeSpecial ? "var(--special-text)" : "var(--unit-price)",
                            }}
                          >
                            {fmt(tx.unitPriceWan, 1)}
                          </span>
                          <span
                            className="cell-suffix font-medium"
                            style={{
                              color:
                                isSpecial(tx) && excludeSpecial ? "var(--special-text)" : "var(--unit-price)",
                            }}
                          >
                            萬/坪
                          </span>
                        </span>
                        <span className="cell-total flex items-center justify-center gap-0.5 whitespace-nowrap font-semibold">
                          {fmtInt(tx.totalPriceWan)}萬
                          {hasParking(tx) && (
                            <span
                              aria-hidden
                              className={`flex items-center justify-center rounded-[3px] border border-current font-bold leading-none ${dense ? "h-3 w-3 text-[8px]" : "h-3.5 w-3.5 text-[9px]"}`}
                            >
                              P
                            </span>
                          )}
                        </span>
                        </>
                        )}
                        {isSpecial(tx) && (
                          <span
                            className={`rounded-full font-semibold leading-tight ${hidePrice ? "px-1.5 py-px text-[10px]" : "px-1 py-px text-[8px]"}`}
                            style={{ background: "var(--special-tag-bg)", color: "var(--special-tag-text)" }}
                          >
                            {specialLabel(tx)}
                          </span>
                        )}
                      </>
                    ) : reg ? (
                      <span className="text-xs font-semibold" style={{ color: "var(--success)" }}>
                        ● 已登錄
                      </span>
                    ) : (
                      <span className="cell-unreg font-medium">未登錄</span>
                    )}
                    </span>
                  </button>
                );
                      })();
                      return (
                        <td key={`${u}-${f}`} className="p-0 align-middle">
                          {cellNode}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-20 w-6 bg-gradient-to-l from-[var(--surface)] to-transparent" />
        {/* 樓層欄凍結覆蓋層：固定在表身左側，水平滑動時
            格子從其下水平滑過（iOS 對 table th sticky left
            不可靠，改覆蓋層保證凍結；表內樓層格保留欄寬
            與讀屏文字、視覺透明）。玻璃風格不透字，層級
            在格子徽章之上、置頂組之下，不需同步捲動、
            不 lag。列高 70px＋間距 3px 與表身同規格。
            覆蓋層攔截點擊不穿透（點樓層欄不開其下被遮
            格子）；touch-action pan-y 垂直交給整頁捲動，
            水平拖曳轉送表身 scrollLeft，水平手勢不受
            影響、表頭同步照常跟上。 */}
        <div
          aria-hidden
          className="absolute left-0 top-[9px] z-30 flex w-8 touch-pan-y select-none flex-col gap-[3px]"
          onPointerDown={(e) => {
            floorDragRef.current = {
              x: e.clientX,
              left: scrollRef.current?.scrollLeft ?? 0,
            };
            // 捕捉指標：手指移出窄欄後仍收到 move，水平拖曳不中斷。
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* 不支援時退回欄內拖曳 */
            }
          }}
          onPointerMove={(e) => {
            const drag = floorDragRef.current;
            const body = scrollRef.current;
            if (!drag || !body) return;
            body.scrollLeft = drag.left - (e.clientX - drag.x);
          }}
          onPointerUp={(e) => {
            floorDragRef.current = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              /* 已釋放 */
            }
          }}
          onPointerCancel={(e) => {
            floorDragRef.current = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              /* 已釋放 */
            }
          }}
        >
          {floors.map((f) => (
            <span
              key={`floor-${f}`}
              className="sales-floor-cell tnum flex h-[70px] items-center justify-center text-xs font-medium text-[var(--dim)]"
            >
              {f}F
            </span>
          ))}
        </div>
      </div>
      {/* 圖例在表身外，滑過表底置頂組被推出、不蓋圖例。 */}
      <ul className="mt-3 space-y-1 text-xs leading-relaxed text-[var(--dim)]">
        <li>格內：日期／單價（萬/坪）／總價（萬）；單價口徑依該筆（扣車位／含車位未拆／無車位），點開看標籤</li>
        {priceFilterActive && (
          <li className="tnum">
            淡化灰階格＝總價／單價區間外（以最新一筆判定，符合 {priceMatchCount}{" "}
            戶），與成交明細共用同一區間，仍可點開
          </li>
        )}
        <li>
          <span className="mr-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border border-current align-[-2px] text-[9px] font-bold">
            P
          </span>
          有車位（無 P 點明細區分）
        </li>
        <li>
          <span className="mr-1 inline-block h-3 w-3 rounded align-[-2px]" style={{ background: "var(--cell-registered-bg)" }} />
          實價已登錄
          <span className="mx-1 inline-block h-3 w-3 rounded align-[-2px]" style={{ background: "var(--surface2)" }} />
          未登錄（不等於未售）
          {reconcile.nonexistentCells > 0 && (
            <>
              <span
                className="mx-1 inline-block h-3 w-3 rounded align-[-2px]"
                style={{
                  background:
                    "repeating-linear-gradient(45deg, var(--surface2) 0px, var(--surface2) 3px, var(--border) 3px, var(--border) 4px)",
                }}
              />
              無此戶
            </>
          )}
        </li>
        {reconcile.phantomCells > 0 && (
          <li style={{ color: "var(--orange)" }}>{phantomNote(info, reconcile)}</li>
        )}
        {reconcile.firstFloorNonexistentCells > 0 && (
          <li>
            1樓只計店面 {reconcile.firstFloorStorefrontTotal} 間，住家欄位格{" "}
            {reconcile.firstFloorNonexistentCells} 格為無此戶
          </li>
        )}
        {storefrontUnits.length > 0 && firstFloorResidentialCells > 0 && (
          <li className="min-h-[39px] sm:min-h-0">
            1樓住家 {firstFloorResidentialCells} 戶＋店面{" "}
            {reconcile.firstFloorStorefrontTotal ?? storefrontUnits.length}{" "}
            間（{storefrontUnits.join("、")}欄）：
            {excludeSpecial ? "剔除開啟，店面欄未顯示" : "住家與店面格一併顯示"}
          </li>
        )}
        {storefrontUnits.length > 0 && firstFloorResidentialCells === 0 && (
          <li className="min-h-[39px] sm:min-h-0">
            1樓只有店面 {reconcile.firstFloorStorefrontTotal ?? storefrontUnits.length} 戶（
            {storefrontUnits.join("、")}）：
            {excludeSpecial ? "剔除開啟，店面欄未顯示" : "1F列只顯示店面格"}
          </li>
        )}
        {storefrontGroupUnits.length > 0 &&
          !(storefrontUnits.length > 0 && firstFloorResidentialCells > 0) && (
          <li className="min-h-[39px] sm:min-h-0">
            店面 {storefrontGroupUnits.length} 間（{storefrontGroupUnits.join("、")}
            欄）不是棟別：
            {excludeSpecial
              ? "剔除開啟未顯示，取消剔除後在「店面」切換顯示"
              : "在「店面」切換一組顯示"}
          </li>
        )}
        {/* 兩種文字長度相近＋手機預留兩行高：切換剔除時圖例高度不變，
            不推擠下方區塊造成跳動。 */}
        <li className="min-h-[39px] sm:min-h-0">
          <span
            className="mr-1 inline-block h-3 w-3 rounded align-[-2px]"
            style={{ background: SPECIAL_STRIPES }}
          />
          {excludeSpecial
            ? "斜紋＝特殊交易（已剔除，不計入統計，格子只留日期與標籤）"
            : "斜紋＝特殊交易（計入統計）"}
        </li>
        <li>
          <span
            aria-hidden
            className="export-badge tnum mr-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 align-[-4px] text-[11px] font-extrabold leading-none text-white shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
            style={{ background: "var(--count-badge-bg)" }}
          >
            2
          </span>
          右上角數字＝歷次交易次數
        </li>
        <li>
          <span
            aria-hidden
            className="mr-1 inline-block h-3.5 w-3.5 rounded align-[-3px]"
            style={{
              background: "var(--selected-bg)",
              boxShadow: "inset 0 0 0 3px var(--selected-frame)",
            }}
          />
          黑色細框＝目前點開明細的那一格
        </li>
        {kingInTable && (
          <li>
            <span
              aria-hidden
              className="export-badge mr-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full align-[-4px] text-white shadow-[0_1px_4px_rgba(0,0,0,0.35)]"
              style={{ background: "var(--badge-bg)" }}
            >
              <CrownIcon size={12} />
            </span>
            格子右側中間金色王冠＝獲利王（同戶雙王右側上下、獲利上）
          </li>
        )}
        {lossKingInTable && (
          <li>
            <span
              aria-hidden
              className="export-badge mr-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full align-[-4px] shadow-[0_1px_4px_rgba(0,0,0,0.35)]"
              style={{ background: "var(--down)", color: "var(--down-on)" }}
            >
              <span className="block rotate-[20deg]">
                <CrownIcon size={12} />
              </span>
            </span>
            格子右側中間螢光綠傾斜王冠＝賠售王（同戶雙王右側上下、賠售下）
          </li>
        )}
      </ul>
      {doorplateInfo && (
        <>
          <div
            aria-hidden
            className="fixed inset-0 z-[65] touch-none"
            onClick={() => setDoorplateInfo(null)}
          />
          <div
            role="dialog"
            aria-label={`完整門牌 ${doorplateInfo.unit}`}
            data-floating-panel=""
            data-floating-scroll=""
            className="glass-dialog pop-enter fixed z-[66] max-h-[calc(100dvh-2rem)] w-[min(16rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl p-3.5"
            style={{
              left: `clamp(1rem, calc(${doorplateInfo.x}px - 8rem), calc(100vw - 17rem))`,
              top: `min(${doorplateInfo.y + 6}px, calc(100dvh - 11rem))`,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-[var(--dim)]">完整門牌</p>
                <p className="mt-0.5 break-all text-base font-bold">{doorplateInfo.unit}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                  欄標題縮短顯示，格寬固定不撐寬
                </p>
              </div>
              <button
                type="button"
                aria-label="關閉完整門牌"
                onClick={() => setDoorplateInfo(null)}
                className="pressable -mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base leading-none text-[var(--dim)]"
              >
                <CloseIcon size={15} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- 預售總銷金額（銷售表下方） ----------
   加總預售時期賣出的每一戶總價，排除解約戶：
   - 同戶多次預售交易（換約/轉售）只計最近一筆未解約者，成屋期轉手不計入，
     一戶不重複加總；最近一筆已解約的戶整戶排除並計入「排除解約」。
   - 「解約後再次出售之交易」是內政部對重售有效筆的備註，不是解約筆，
     以重售總價計入；備註/來源/類別標「解約」且非重售者才視為解約。
   - 疑重複不計入；透天/店面/特殊交易屬總銷口徑照常計入，
     不受上方「剔除特殊交易」開關影響（卡片口徑有註明）。
   - 匯入的是成屋期明細、預售逐筆未匯入的社區（如該社區預售
     479 筆未匯入逐筆）不拿成屋總額冒充，顯示未匯入待查證與已知筆數。
   - 例外：舊案查證確認各來源與內政部
     皆無預售期資料（該社區、該社區、該社區，預售申報制前完工），
     卡片改顯示「首登總價加總（估）」：每戶最早一筆成交（成屋首登）
     總價加總、含店面與特殊交易，標明戶數與「非預售總銷・成屋首登價
     估計」。判定須有查證證據（presaleSales.status="none"，或差異說明
     明寫預售 0 筆）且無已知預售筆數、無真預售總銷彙總；有真預售
     資料的社區維持原預售總銷／未匯入顯示不變，未查證者不自動估。
   判定順序：data.presaleSales 明確標示 > 預售屋類型（已匯入逐筆即預售期）
   > 明細 source/note 標「預售期」的子集（成屋案混匯預售逐筆時）
   > 成屋/中古屋類型（預售逐筆未匯入，已知筆數自來源差異文字擷取）。 */
