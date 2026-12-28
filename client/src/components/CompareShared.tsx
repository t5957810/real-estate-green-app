/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { fluidTitleFontSize, fmt, fmtInt, metricFontSize, profitColor, rocToAd, signedPct, textWidthUnits } from "../lib/format";
import { type BuyWindowOption, compareBuyWindowDetail, compareBuyWindowLabel, customSellRangeLabel, kingBasisLabel, makeCustomSellWindow, parseCustomSellRange, unitPriceLabel, unitText } from "../lib/tx";
import { Checkbox } from "../shared/Checkbox";
import { type BuildingStructure, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type CompareTableSort, type CustomMonthRange, type HomeProject, type OpenCellTarget, type ResalePair, type ResaleProfitStats } from "../types";
import { type ToastFn } from "./ActionProgress";
import { CustomMonthRangePanel } from "./CustomMonthRangePanel";
import { FixedGlassPanel, builderLabel, lifeCircleValueOf } from "./HomeFilter";
import { LAYOUT_COLORS, LAYOUT_TEXT_COLORS } from "./PresaleSalesCard";
import { CrownIcon, UnitLabel } from "./TxBadges";
import { SortDragGrip, useDragReorder } from "./TxList";
import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ChevronIcon, CloseIcon } from "./GlyphIcons";

/** 狀態分段篩選（獲利率轉手狀態／房價成交狀態共用同一支）：
 *  全部／有／尚無＋計數＋色點，搜尋卡一份、置頂展開同卡。 */
export function StatusFilterSegmented<T extends string>({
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
export function TimeSegmentedRow<T extends string>({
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

export function SellWindowRow({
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
              修改 <ChevronIcon dir="right" />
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
export function NoDataFilterNote({ text }: { text: string }) {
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
export function TimeWindowControls({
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
            <ChevronIcon dir={buyOpen ? "up" : "down"} />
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
export function KingTradeLines({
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
export function ResaleKingCard({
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
        看銷售表該格 <ChevronIcon dir="right" />
      </p>
    </button>
  );
}


export function CopyIcon({ size = 15 }: { size?: number }) {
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
export function CopyProjectNameButton({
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

/* ---------- 區塊內可拖拉捲軸清單（獲利率勾選社區） ----------
   社區太多時清單不要太長（使用者指定，小工具設計單一捲軸的例外）：
   限高約 8 列（theme.css .compare-community-scroll）、區塊內上下
   捲動；全選列與篩選列放在捲動區外，固定不捲走。原生捲軸隱藏，
   右側自訂 thumb 與全頁 DragScrollbar 同款：可拖拉、點軌道跳轉、
   鍵盤方向鍵捲動。軌道在卡片內、不在畫面右緣，捲動區 overscroll
   contain 捲到底不連動全頁，兩條捲軸不衝突。thumb 位置直接寫
   DOM style（rAF 節流），勾選／過濾只更新變動列、捲動位置保留。
   右側預留 14px 捲軸槽，勾選列數字不被 thumb 蓋住。 */
export function InnerDragScrollList({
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
export function layoutLabelLines(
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
export function estTextPx(s: string, fontPx: number): number {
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

export interface CompareRow {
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
export const communityDot = (colorIndex: number, className = "") => (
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
export const LAYOUT_MATRIX_NAME_COL_REM = 7.25;

export function LayoutMatrixTable({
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

export const lifeCircleTagFor = (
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

export const lifeCircleLineFor = (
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

export const sectionHead = (title: string, info?: ReactNode) => (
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
export function normalizeCompareTableSort(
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
export function nextCompareTableSort(
  current: CompareTableSort[],
  key: string,
): CompareTableSort[] {
  if (current.some((r) => r.key === key))
    return current.map((r) =>
      r.key === key ? { ...r, dir: r.dir === "desc" ? "asc" : "desc" } : r,
    );
  return [...current, { key, dir: key === "name" ? "asc" : "desc" }];
}

export function sortCompareTableRows<T>(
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
export function CompareSortSummary({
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
            <span aria-hidden><CloseIcon /></span>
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
export function CompareSortHeaderButton({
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

export const lowCountBadgeFor = (count: number, unit: string) =>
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
export function FavoriteButton({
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

export function CommunitySelectionRow({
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

export function CommunitySelectionBox({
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
export function RankingBarRow({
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

/** 偏好還原狀態（房價頁各篩選共用）：session 有值優先（本次操作
 *  最新），否則先用伺服器還原值、首頁資料晚到時使用者尚未動過
 *  就套用；動過之後不再被晚到的還原值覆寫。 */
export function useRestoredState<T>(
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

