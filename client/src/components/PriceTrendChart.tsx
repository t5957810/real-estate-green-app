/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { fmt, fmtInt, monthLabel } from "../lib/format";
import { type PriceMetric, type PriceMonthPoint, type PriceRow, fmtPriceMetric, priceMetricLabel, priceMetricUnit } from "../lib/price";
import { useScrollLock } from "../lib/scroll";
import { monotoneTrendPath, trendPointRadius, trendShowPoints } from "../lib/trend";
import { unitPriceBasisCounts, unitPriceBasisInfoItems } from "../lib/tx";
import { type ToastFn } from "./ActionProgress";
import { InfoBlock } from "./BasicInfo";
import { CopyProjectNameButton } from "./CompareShared";
import { InfoPopover } from "./InfoPopover";
import { useState } from "react";

/** 成交單價走勢圖（多社區多線）：每點為該社區該月成交單價中位數，
 *  x 軸真實時間刻度（月份間距照實際時間、不等距壓縮），相鄰有
 *  成交月份實線、間隔超過 1 個月虛線段表示中間無成交；點大小依
 *  該月筆數分級封頂，1–2 筆空心、3 筆以上實心。點按任一點浮動
 *  小卡（社區、年月、中位單價、筆數、單價範圍），點外面關閉、
 *  不灰底；圖例點按單獨凸顯該線（其他變淡）、再點恢復，社區多
 *  時圖例限高捲動。無成交社區只進圖例標示、不硬畫線。SVG 以
 *  presentation attributes 上色，整頁截圖匯出線條／點／圖例入圖。 */
export function PriceTrendChart({
  rows,
  excludedNote,
  toast,
  metric,
}: {
  rows: PriceRow[];
  excludedNote: string[];
  toast: ToastFn;
  /** unit＝成交單價走勢（萬/坪）、total＝成交總價走勢（萬）；
   *  兩圖上下同時顯示、軸單位分清（v1.38.0 不切換）。 */
  metric: PriceMetric;
}) {
  const isUnit = metric === "unit";
  const metricName = priceMetricLabel(metric);
  const metricUnitText = priceMetricUnit(metric);
  const pointMedian = (pt: PriceMonthPoint) =>
    isUnit ? pt.median : pt.totalMedian;
  const pointMin = (pt: PriceMonthPoint) => (isUnit ? pt.min : pt.totalMin);
  const pointMax = (pt: PriceMonthPoint) => (isUnit ? pt.max : pt.totalMax);
  const rowMedian = (r: PriceRow) => (isUnit ? r.median : r.totalMedian);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [tip, setTip] = useState<{ slug: string; monthIdx: number } | null>(
    null,
  );
  /* 捲動隔離（v1.29.4）：走勢圖小卡開著鎖背景，點外面關閉。 */
  useScrollLock(!!tip);
  const effectiveHighlight =
    highlight != null && rows.some((r) => r.project.slug === highlight)
      ? highlight
      : null;
  const tipRow = tip
    ? rows.find((r) => r.project.slug === tip.slug)
    : undefined;
  const tipPoint = tipRow?.points.find((p) => p.monthIdx === tip?.monthIdx);
  const drawn = rows.filter((r) => r.points.length > 0);
  const noDataRows = rows.filter((r) => r.count === 0);
  const lowRows = rows.filter((r) => r.count >= 1 && r.count <= 2);

  const W = 360;
  const H = 232;
  const padL = isUnit ? 38 : 46;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const allPoints = drawn.flatMap((r) => r.points);
  const minMonth = allPoints.length
    ? Math.min(...allPoints.map((p) => p.monthIdx))
    : 0;
  const maxMonth = allPoints.length
    ? Math.max(...allPoints.map((p) => p.monthIdx))
    : 0;
  const spanMonths = Math.max(1, maxMonth - minMonth);
  const lo = allPoints.length
    ? Math.min(...allPoints.map((p) => pointMedian(p)))
    : 0;
  const hi = allPoints.length
    ? Math.max(...allPoints.map((p) => pointMedian(p)))
    : 1;
  const yPad = Math.max((hi - lo) * 0.12, isUnit ? 0.8 : Math.max(hi * 0.03, 10));
  const yMin = Math.max(0, lo - yPad);
  const yMax = hi + yPad;
  const xOf = (monthIdx: number) =>
    maxMonth === minMonth
      ? padL + plotW / 2
      : padL + ((monthIdx - minMonth) / spanMonths) * plotW;
  const yOf = (v: number) =>
    padT + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;
  const ticks = [0, 1, 2, 3].map((i) => yMin + ((yMax - yMin) * i) / 3);
  const tickDigits = yMax - yMin < 12 ? 1 : 0;
  /* x 軸標籤隔月／隔季顯示不重疊：目標約 6 個標籤，步距取
     1／2／3／6／12 個月，標籤落在真實月份位置上。 */
  const labelStep =
    [1, 2, 3, 6, 12, 24].find((s) => spanMonths / s <= 6) ?? 24;
  const xLabels: number[] = [];
  for (let m = minMonth; m <= maxMonth; m += labelStep) xLabels.push(m);
  if (
    xLabels.length > 0 &&
    (xLabels[xLabels.length - 1] ?? 0) < maxMonth - labelStep * 0.6
  )
    xLabels.push(maxMonth);
  /* 可見點再縮一級（v1.10.2 使用者放大截圖：v1.10.1 仍偏大）：
     半徑 1.8–2.4、依筆數分級差距拉小，線條為主體、點只是淡淡
     標記，多社區時更不黏團；選取點略放大但上限 3。
     點按熱區另有透明 r=14 圓，不受可見點縮小影響。 */
  const pointR = trendPointRadius;
  /* 自適應顯示點（v1.10.2 使用者追加）：所有選取社區合計點數
     ≤60 顯示小點，>60 不顯示一般點、只留線條避免黏成團；
     熱區、最近點小卡、圖例凸顯不變，選取點顯示實心＋外圈
     標記，跨門檻以透明度平順出現／消失、不跳動。 */
  const showPoints = trendShowPoints(allPoints.length);

  return (
    <section
      aria-label={`成交${metricName}走勢圖`}
      className="rounded-2xl bg-[var(--surface)] px-4 py-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">成交{metricName}走勢圖</h3>
        <InfoPopover label={`成交${metricName}走勢圖`}>
          <InfoBlock
            title="看這張圖"
            items={[
              `每條線是一個社區，每點為該月成交${metricName}中位數`,
              "x 軸照真實月份間距，無成交月份不壓縮",
              "實線＝相鄰月份都有成交，虛線＝中間月份無成交",
              "點越大該月筆數越多，空心點為該月僅 1–2 筆",
              "點數超過 60 只顯示線條，點按仍可看該月資料",
              `點按任一點看年月、中位${metricName}、筆數與範圍`,
              "點圖例凸顯單一社區，再點一次恢復全部",
              isUnit
                ? "單位：萬/坪，兩位小數，口徑依各筆"
                : "單位：萬（總價），不受單價口徑（扣車位／含車位未拆）影響",
              ...(isUnit
                ? unitPriceBasisInfoItems(
                    unitPriceBasisCounts(
                      rows.flatMap((r) => r.items.map((i) => i.tx)),
                    ),
                    "目前條件內",
                  )
                : [
                    "口徑變更（前筆扣車位→最新含車位未拆等）只影響單價，總價可直接比",
                  ]),
            ]}
          />
          <InfoBlock
            title="口徑"
            items={[
              isUnit ? "與社區頁單價走勢／AI分析卡同一份成交明細" : "與上方成交單價走勢圖同一份成交明細、同一條件",
              "特殊交易（含親友等特殊關係、店面/一樓、透天、事務所）一律排除",
              "不受社區頁「刪除特殊交易」開關影響，永遠排除",
              "每筆成交計一次，預售與成屋不重複計入",
              "套用目前時間／房型／價格條件與篩選、勾選範圍",
              "價格區間生效時以每戶最新一筆判定，舊歷次不計入",
              "無符合成交的社區只列圖例、不畫線",
            ]}
          />
          <InfoBlock title="排除筆數（目前列入社區合計）" items={excludedNote} />
        </InfoPopover>
      </div>
      <div className="relative mt-1">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`成交${metricName}走勢圖，共 ${drawn.length} 個社區有成交，期間 ${monthLabel(minMonth)} 至 ${monthLabel(maxMonth)}，${metricName}中位數範圍 ${fmtPriceMetric(lo, metric)} 至 ${fmtPriceMetric(hi, metric)} ${isUnit ? "萬每坪" : "萬"}`}
          /* 熱區重疊時以距離最近的點為準（v1.10.1）：透明熱區圓
             只作鍵盤焦點，滑鼠／觸控點按在 svg 層換算座標後挑
             14 單位內最近的一點，避免最後畫的社區蓋掉鄰近點。 */
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width === 0) return;
            const px = ((e.clientX - rect.left) / rect.width) * W;
            const py = ((e.clientY - rect.top) / rect.height) * H;
            let best: { slug: string; monthIdx: number; d2: number } | null =
              null;
            for (const row of drawn) {
              for (const pt of row.points) {
                const dx = xOf(pt.monthIdx) - px;
                const dy = yOf(pointMedian(pt)) - py;
                const d2 = dx * dx + dy * dy;
                if (d2 <= 14 * 14 && (best == null || d2 < best.d2))
                  best = { slug: row.project.slug, monthIdx: pt.monthIdx, d2 };
              }
            }
            if (!best) return;
            const target = best;
            setTip((cur) =>
              cur?.slug === target.slug && cur.monthIdx === target.monthIdx
                ? null
                : { slug: target.slug, monthIdx: target.monthIdx },
            );
          }}
        >
          <text x={2} y={12} fontSize={10} fill="var(--dim)">
            {metricUnitText}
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
                {isUnit ? fmt(v, tickDigits) : fmtInt(v)}
              </text>
            </g>
          ))}
          {xLabels.map((m) => (
            <text
              key={`x-${m}`}
              x={xOf(m)}
              y={H - 8}
              fontSize={9.5}
              textAnchor="middle"
              fill="var(--dim)"
              className="tnum"
            >
              {`${String(Math.floor(m / 12)).slice(2)}/${(m % 12) + 1}`}
            </text>
          ))}
          {drawn.map((row) => {
            const dimmed =
              effectiveHighlight != null &&
              effectiveHighlight !== row.project.slug;
            const color = `var(--bldg-${row.colorIndex})`;
            return (
              <g key={row.project.slug} opacity={dimmed ? 0.13 : 1}>
                {(() => {
                  /* 連續月份 run 用 monotone 平滑曲線（共用 template，
                     點位置與數值不變）；缺口段（gap>1）維持直線虛線。 */
                  const runs: (typeof row.points)[] = [];
                  for (const pt of row.points) {
                    const run = runs[runs.length - 1];
                    const last = run?.[run.length - 1];
                    if (run && last && pt.monthIdx - last.monthIdx === 1)
                      run.push(pt);
                    else runs.push([pt]);
                  }
                  const lineW =
                    effectiveHighlight === row.project.slug ? 2.8 : 2;
                  return (
                    <>
                      {runs
                        .filter((run) => run.length > 1)
                        .map((run) => (
                          <path
                            key={`run-${run[0]?.monthIdx ?? 0}`}
                            d={monotoneTrendPath(
                              run.map((pt) => ({
                                x: xOf(pt.monthIdx),
                                y: yOf(pointMedian(pt)),
                              })),
                            )}
                            fill="none"
                            stroke={color}
                            strokeWidth={lineW}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        ))}
                      {row.points.slice(1).map((pt, i) => {
                        const prev = row.points[i];
                        if (!prev || pt.monthIdx - prev.monthIdx <= 1)
                          return null;
                        return (
                          <line
                            key={`gap-${pt.monthIdx}`}
                            x1={xOf(prev.monthIdx)}
                            y1={yOf(pointMedian(prev))}
                            x2={xOf(pt.monthIdx)}
                            y2={yOf(pointMedian(pt))}
                            stroke={color}
                            /* 虛線段比實線細一級、間隔縮小（v1.12.29
                               使用者指出虛線間格太大）：線寬實線的
                               0.7 倍（2→1.4、凸顯 2.8→約2），dash
                               5/4 改 3/3，週期 9→6；實線不變。 */
                            strokeWidth={lineW * 0.7}
                            strokeLinecap="round"
                            strokeDasharray="3 3"
                          />
                        );
                      })}
                    </>
                  );
                })()}
                {row.points.map((pt) => {
                  const cx = xOf(pt.monthIdx);
                  const cy = yOf(pointMedian(pt));
                  const isTip =
                    tip?.slug === row.project.slug &&
                    tip.monthIdx === pt.monthIdx;
                  return (
                    <g key={pt.monthIdx}>
                      {isTip && !showPoints && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill="none"
                          stroke={color}
                          strokeWidth={1.5}
                          pointerEvents="none"
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={
                          isTip
                            ? showPoints
                              ? Math.min(pointR(pt.count) + 0.6, 3)
                              : 3
                            : pointR(pt.count)
                        }
                        fill={
                          isTip && !showPoints
                            ? color
                            : pt.count <= 2
                              ? "var(--surface)"
                              : color
                        }
                        stroke={isTip && !showPoints ? "var(--surface)" : color}
                        strokeWidth={
                          isTip && !showPoints
                            ? 1
                            : pt.count <= 2
                              ? 1.2
                              : 0.4
                        }
                        opacity={showPoints || isTip ? 1 : 0}
                        style={{ transition: "opacity 250ms ease" }}
                        pointerEvents="none"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={14}
                        fill="transparent"
                        /* 社區多時點可達數百個：只有凸顯中的線進
                           鍵盤 tab 順序（先點圖例凸顯再逐點看），
                           觸控點按任一點不受影響。 */
                        tabIndex={
                          effectiveHighlight === row.project.slug ? 0 : -1
                        }
                        role="button"
                        aria-label={`${row.project.name} ${monthLabel(pt.monthIdx)} 中位${metricName} ${fmtPriceMetric(pointMedian(pt), metric)} ${isUnit ? "萬每坪" : "萬"}，共 ${pt.count} 筆，範圍 ${fmtPriceMetric(pointMin(pt), metric)} 至 ${fmtPriceMetric(pointMax(pt), metric)} ${isUnit ? "萬每坪" : "萬"}`}
                        style={{ cursor: "pointer", outline: "none" }}
                        /* 點按由 svg 層最近點邏輯處理（熱區重疊挑
                           最近）；不用 onFocus 開小卡：點按時 focus
                           先開、click 又被當再點一次關掉，小卡閃一下
                           就消失；鍵盤聚焦後 Enter／空白走 onKeyDown
                           同樣打得開。 */
                        onKeyDown={(e) => {
                          if (e.key !== "Enter" && e.key !== " ") return;
                          e.preventDefault();
                          setTip(
                            isTip
                              ? null
                              : { slug: row.project.slug, monthIdx: pt.monthIdx },
                          );
                        }}
                      >
                        <title>{`${row.project.name} ${monthLabel(pt.monthIdx)} 中位${metricName} ${fmtPriceMetric(pointMedian(pt), metric)} ${metricUnitText}・${pt.count} 筆`}</title>
                      </circle>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {tip && tipRow && tipPoint && (
          <>
            <div
              className="fixed inset-0 z-[60] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
              aria-hidden
              data-export-exclude=""
              onClick={() => setTip(null)}
            />
            <div
              role="status"
              data-floating-panel=""
              data-export-exclude=""
              className="glass-panel pop-enter tnum absolute z-[65] w-44 rounded-2xl px-3 py-2.5"
              style={{
                left: `clamp(92px, ${(xOf(tipPoint.monthIdx) / W) * 100}%, calc(100% - 92px))`,
                top: `${(yOf(pointMedian(tipPoint)) / H) * 100}%`,
                transform:
                  yOf(pointMedian(tipPoint)) / H < 0.38
                    ? "translate(-50%, 14px)"
                    : "translate(-50%, calc(-100% - 12px))",
              }}
            >
              <p className="flex items-center gap-1.5 text-[13px] font-bold leading-snug">
                <span
                  aria-hidden
                  className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: `var(--bldg-${tipRow.colorIndex})` }}
                />
                <span className="min-w-0 break-words">{tipRow.project.name}</span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                {monthLabel(tipPoint.monthIdx)}・{tipPoint.count} 筆
              </p>
              <p className="text-sm font-extrabold leading-snug">
                中位{metricName} {fmtPriceMetric(pointMedian(tipPoint), metric)} {metricUnitText}
              </p>
              <p className="text-xs leading-relaxed text-[var(--dim)]">
                範圍 {fmtPriceMetric(pointMin(tipPoint), metric)}–{fmtPriceMetric(pointMax(tipPoint), metric)} {metricUnitText}
              </p>
            </div>
          </>
        )}
      </div>
      {/* 圖例：色點＋名稱＋期間中位單價＋筆數，點按凸顯該線；
          社區多時限高捲動，捲動區匯出以目前可視範圍入圖。 */}
      <div
        className="price-legend-scroll mt-2"
        role="group"
        aria-label="走勢圖圖例，點按社區凸顯該線，再點恢復"
      >
        {rows.map((row) => {
          const isActive = effectiveHighlight === row.project.slug;
          const dimmed = effectiveHighlight != null && !isActive;
          return (
            // 整列點按凸顯該線（外層 div 點擊，名稱按鈕 click 冒泡；
            // 複製 icon 只複製不凸顯，v1.12.2）
            <div
              key={row.project.slug}
              onClick={() =>
                setHighlight(isActive ? null : row.project.slug)
              }
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left"
              style={{
                background: isActive ? "var(--surface2)" : undefined,
                opacity: dimmed ? 0.45 : 1,
              }}
            >
              <span
                aria-hidden
                className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: `var(--bldg-${row.colorIndex})` }}
              />
              <span className="flex min-w-0 flex-1 items-start gap-0.5">
                <button
                  type="button"
                  aria-pressed={isActive}
                  aria-label={
                    row.count > 0
                      ? `${row.project.name}，期間中位${metricName} ${fmtPriceMetric(rowMedian(row), metric)} ${isUnit ? "萬每坪" : "萬"}，共 ${row.count} 筆，點按${isActive ? "恢復全部線條" : "只凸顯這條線"}`
                      : `${row.project.name}，無符合成交，未畫線`
                  }
                  className="min-w-0 break-words text-left text-[13px] font-semibold leading-tight"
                >
                  {row.project.name}
                </button>
                <CopyProjectNameButton
                  name={row.project.name}
                  toast={toast}
                  compact
                />
              </span>
              {row.count > 0 ? (
                <span className="tnum shrink-0 whitespace-nowrap text-right text-[13px] leading-tight">
                  <strong className="font-extrabold">
                    {fmtPriceMetric(rowMedian(row), metric)} {metricUnitText}
                  </strong>
                  <span className="text-[var(--dim)]">・{row.count} 筆</span>
                  {row.count <= 2 && (
                    <span
                      className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 align-[1px] text-[11px] font-extrabold leading-none"
                      style={{
                        background: "var(--yellow-bg)",
                        color: "var(--yellow-tag)",
                      }}
                    >
                      ⚠ 筆數不足
                    </span>
                  )}
                </span>
              ) : (
                <span className="shrink-0 whitespace-nowrap text-xs text-[var(--dim)]">
                  無符合成交
                </span>
              )}
            </div>
          );
        })}
      </div>
      {(noDataRows.length > 0 || lowRows.length > 0) && (
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]" role="status">
          {noDataRows.length > 0 &&
            `${noDataRows.map((r) => r.project.name).join("、")} 無符合成交，未畫線。`}
          {lowRows.length > 0 &&
            `${lowRows.map((r) => r.project.name).join("、")} 僅 1–2 筆，筆數不足僅供參考。`}
        </p>
      )}
      <p className="mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
        虛線＝中間無成交・空心點＝該月 1–2 筆・點圖例凸顯
      </p>
      {rows.reduce((sum, r) => sum + r.basisChangedCount, 0) > 0 && (
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--yellow-tag)" }} role="status">
          ⚠ 口徑變更{" "}
          {rows.reduce((sum, r) => sum + r.basisChangedCount, 0)}{" "}
          戶：最新一筆與前筆單價口徑不同（如前筆扣車位→最新含車位未拆），單價不可直接比，總價不受影響{isUnit ? "" : "，本圖總價可直接比"}
        </p>
      )}
    </section>
  );
}

