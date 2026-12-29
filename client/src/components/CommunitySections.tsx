import { fmt, median, metricFontSize, monthIdxOf, monthLabel, monthRangeLabel, profitColor, rocToAd, signedPct, tradeDateMs } from "../lib/format";
import { type PresaleSales } from "../lib/presale";
import { TREND_ANNO_FONT, TREND_CHART_TEMPLATE, type TrendAnnoInput, type TrendAnnoKind, layoutTrendAnnotations, monotoneTrendPath, trendAnnoWidth, trendShowPoints } from "../lib/trend";
import { UNIT_PRICE_BASIS_LABEL, basisChangeByTxIdOf, basisChangedHouseholdsIn, isCancelledTx, isSpecial, txUnitKey, unitPriceBasisCounts, unitPriceBasisInfoItems } from "../lib/tx";
import { type CommunityDateSelection, type CustomMonthRange, type ProjInfo, type ResalePair, type SourceSummary, type Tx } from "../types";
import { type ToastFn } from "./ActionProgress";
import { InfoBlock, knownPropertyType } from "./BasicInfo";
import { CustomMonthRangePanel } from "./CustomMonthRangePanel";
import { InfoPopover } from "./InfoPopover";
import { SalesYearChipList } from "./Matrix";
import { SectionScreenshotButton, SectionScreenshotTitle } from "./SectionScreenshot";
import { BasisChangedNote } from "./TxBadges";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";
import { CollapsibleText } from "./CollapsibleText";

export function KeyStatCard({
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

export const CHART_MAX_MONTHS = 240;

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
export function AiCommunitySummary({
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

export function UnitPriceTrendChart({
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
            <ChevronIcon dir={picker === "range" ? "up" : "down"} />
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
            <ChevronIcon dir={picker === "years" ? "up" : "down"} />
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

export function SourceSummaries({ info }: { info: ProjInfo }) {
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
            {s.note && <div className="mt-1 text-xs leading-relaxed text-[var(--dim)]"><CollapsibleText text={s.note} /></div>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** 成交明細控制組手動縮合狀態偏好鍵（v1.31.0：只手動縮合／
 *  展開、狀態保留，全社區共用一份、重進還原；與舊共用偏好
 *  本體 txControlsCollapsed 欄位分開，不 resurrect 古代值）。 */
