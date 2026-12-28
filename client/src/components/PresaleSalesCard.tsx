import { buildingColor, fmt, fmtInt, fmtYiWan, rocToAd } from "../lib/format";
import { type LayoutPriceGroup, computeLayoutDistribution, computePresaleSales, computeRemaining } from "../lib/presale";
import { displayLayoutLabel, groupLabel, reconcileMatrix, unitPriceBasisCountsText } from "../lib/tx";
import { type BuildingStructure, type Cell, type ProjInfo, type Tx } from "../types";
import { InfoBlock } from "./BasicInfo";
import { InfoPopover } from "./InfoPopover";
import { PaginationBar, usePaginationAnchor } from "./PaginationBar";
import { SearchClearButton } from "./SearchClearButton";
import { type CSSProperties, Fragment, useMemo, useRef, useState } from "react";

/** 房型固定色（使用者偏好藍／橘／黃）：1房黃（填色＋深色字）、2房藍、
 *  3房橘、4房(含以上)深藍、透天天藍、店面琥珀、一般事務所靛（分類多才用靛）；
 *  gi 第二十一節：不含綠色，2房藍／3房橘為使用者指定；
 *  深淺色模式由 theme.css --layout-* 切換，
 *  未售段同色淡斜紋。圖例％數文字同房型色：已售用深色版
 *  （--layout-*-text）、未售混淡同色系。 */
export const LAYOUT_COLORS: Record<string, string> = {
  "1房": "var(--layout-1)",
  "2房": "var(--layout-2)",
  "3房": "var(--layout-3)",
  "4房(含以上)": "var(--layout-4)",
  透天: "var(--layout-townhouse)",
  店面: "var(--layout-store)",
  一般事務所: "var(--layout-office)",
  待查證: "var(--gray-tag)",
};
export const LAYOUT_TEXT_COLORS: Record<string, string> = {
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
export const layoutFadedText = (textColor: string) =>
  `color-mix(in srgb, ${textColor} 58%, var(--dim))`;
export const layoutStripes = (color: string) =>
  `repeating-linear-gradient(45deg, color-mix(in srgb, ${color} 34%, var(--surface)) 0px, color-mix(in srgb, ${color} 34%, var(--surface)) 6px, color-mix(in srgb, ${color} 13%, var(--surface)) 6px, color-mix(in srgb, ${color} 13%, var(--surface)) 12px)`;

export function LayoutDistributionCard({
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

export function PresaleSalesCard({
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

