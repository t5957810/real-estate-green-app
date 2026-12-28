/* App.tsx 拆分第 9 批（v1.0.15）：純搬移，不改邏輯／畫面／props。 */
import { metricFontSize, profitColor, signedPct, signedWan } from "../lib/format";
import { type BuyWindowOption, SPECIAL_STRIPES, displayLayoutLabel, pickResaleKing, timeWindowConditionText, unitText } from "../lib/tx";
import { type BuildingStructure, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type OpenCellTarget, type ResaleProfitStats } from "../types";
import { type ToastFn } from "./ActionProgress";
import { InfoBlock } from "./BasicInfo";
import { InfoPopover } from "./InfoPopover";
import { LAYOUT_COLORS, LAYOUT_TEXT_COLORS } from "./PresaleSalesCard";
import { SectionScreenshotButton, SectionScreenshotTitle } from "./SectionScreenshot";
import { KingBasisSegmented } from "./TxBadges";
import { Fragment, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";
import { TimeWindowControls, ResaleKingCard } from "./CompareShared";

/** 銷售表上方轉手獲利區塊：大數字平均與中位數獲利率並列＋轉手組數/賺賠組數，
 *  各房型平均價差與平均／中位獲利率對齊列，獲利王王冠＋買進/賣出/賺多少。
 *  無轉手時顯示尚無，不硬算。 */
export function ResaleProfitCard({
  projectName,
  toast,
  stats,
  basePairCount,
  structure,
  kingBasis,
  onKingBasisChange,
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  buyWindowOptions,
  onOpenCell,
}: {
  projectName: string;
  toast: ToastFn;
  /** 時間條件篩選後的統計（組數、賺賠平、中位、房型、王卡同口徑）。 */
  stats: ResaleProfitStats;
  /** 未套時間條件的轉手組數：區分「尚無轉手」與「此條件下無符合」。 */
  basePairCount: number;
  structure: BuildingStructure;
  /** 獲利王／賠售王排名基準（與獲利率比較頁共用同一伺服器偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 社區頁目前時間條件（起始帶入外層，社區內改選不回寫外層）。 */
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  buyWindowOptions: BuyWindowOption[];
  onOpenCell?: (target: OpenCellTarget) => void;
}) {
  const { pairs, avgPct, medianPct, avgProfitWan, medianProfitWan, middleSpecialUnits } = stats;
  const conditionText = timeWindowConditionText(buyWindow, sellWindow);
  /* 王依目前排名基準從時間條件篩選後的 pairs 選（與比較頁同一支
     pickResaleKing）；無賺／無賠時對應的王不顯示，不顯示空白王卡。 */
  const pickedKing = pickResaleKing(pairs, "profit", kingBasis);
  const pickedLossKing = pickResaleKing(pairs, "loss", kingBasis);
  /* 中位為主、平均收起：點「平均」才並列平均欄與房型平均列。 */
  const [showAvg, setShowAvg] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  return (
    <section
      ref={sectionRef}
      aria-label="轉手獲利統計"
      className="rounded-2xl bg-[var(--surface)] px-4 py-4"
    >
      <SectionScreenshotTitle
        title={`${projectName}・轉手獲利（${conditionText}・排名基準：${kingBasis === "pct" ? "獲利率" : kingBasis === "annual" ? "年化獲利率" : "金額"}）`}
      />
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">轉手獲利</h3>
        <span className="flex shrink-0 items-center gap-1">
          <span className="whitespace-nowrap text-xs text-[var(--dim)] max-[480px]:hidden">
            同戶交易 2 次以上才計
          </span>
          <SectionScreenshotButton
            baseName={`${projectName}-轉手獲利`}
            toast={toast}
            sectionRef={sectionRef}
            label={`截圖${projectName}轉手獲利區塊`}
          />
          <InfoPopover label="轉手獲利">
            <InfoBlock
              title="計算方式"
              items={[
                "獲利率＝（賣出總價－買進總價）÷買進總價",
                "中位數為主數字，平均為輔助對照",
                "平均易被極端值拉動，中位較能代表典型一組",
                "中位數為排序後中間值，偶數組取中間兩組平均",
                "價差為每組賣出減買進總價（萬元）",
                "房型列大字為中位價差與中位獲利率",
              ]}
            />
            <InfoBlock
              title="計入範圍"
              items={[
                "同戶交易 2 次以上，相鄰兩次算一組轉手",
                "同戶總價直接比，坪數口徑不同不擋",
              ]}
            />
            {basePairCount > 0 && (
            <InfoBlock
              title="時間條件"
              items={[
                "買入時間看該組第一筆（買進）成交日",
                "轉手時間看該組最後一筆（賣出）成交日",
                "兩條件同時生效，只列同時符合的轉手組",
                "買入時間為單一下拉選單，預設 2024 年後買入",
                "年份依本社區實際買入年份顯示，組數相同合併",
                "「2024年後買入」指買入日在 2024 年 1 月 1 日含以後，其他年份同理",
                "近 1／2／3 年以今天往前推算，含界日",
                "自訂區間：選轉手起訖年月，含起訖月整月",
                "套用組數、賺賠平、中位、房型與獲利王／賠售王",
                "銷售表王冠、明細徽章與王 checkbox 跟著過濾後的王走",
                "進社區頁時帶入外層獲利率比較頁目前條件為起始值",
                "社區內改選只影響本頁，不回寫外層條件",
                "離開再進社區頁，重新帶入外層目前條件",
                "篩選後僅 1–2 組標筆數不足，0 組顯示無符合轉手",
              ]}
            />
            )}
            <InfoBlock
              title="排除與未扣"
              items={[
                "排除特殊交易（含透天、店面/一樓、事務所）",
                "特殊交易夾在歷次中間時，與它相鄰的前後兩段都不計，卡片下方註記戶別",
                "排除解約",
                "未扣稅費、裝潢",
              ]}
            />
            {(pickedKing || pickedLossKing) && (
              <InfoBlock
                title="獲利王／賠售王"
                items={[
                  "看歷次每一組轉手，不限最新一筆",
                  "排名基準可切金額／獲利率／年化，與獲利率比較頁共用同一選擇",
                  "預設金額：獲利王賺最多、賠售王賠最多",
                  "每張卡顯示買入日→賣出日、持有年數、金額、獲利率與年化",
                  "年化＝(賣出總價÷買進總價)^(1/持有年數)−1",
                  "年化排名排除持有不足 1 年者，全不足時照列標示",
                  "持有不足 0.5 年年化不計，顯示年化 —",
                  "銷售表王冠與明細徽章跟著目前排名的王走",
                ]}
              />
            )}
          </InfoPopover>
        </span>
      </div>
      {/* 目前時間條件短註一行＋完整切換：完全無轉手（0 組）時不顯示
          時間／買入等篩選選項，只顯示下方無轉手說明（v1.12.4）；
          有轉手但時間條件篩到 0 組時照顯示，改得回來；改選不回寫外層。 */}
      {basePairCount > 0 && (
        <>
          <p className="tnum mt-2 text-xs leading-snug text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">{conditionText}</strong>
          </p>
          <div className="mt-2.5">
            <TimeWindowControls
              sellWindow={sellWindow}
              buyWindow={buyWindow}
              onSellWindowChange={onSellWindowChange}
              onBuyWindowChange={onBuyWindowChange}
              buyWindowOptions={buyWindowOptions}
              buyCountScope="本社區"
            />
          </div>
        </>
      )}
      {pairs.length === 0 || avgPct == null ? (
        <p className="prose-left mt-3 text-sm leading-relaxed text-[var(--dim)]">
          {basePairCount === 0 ? (
            "尚無轉手紀錄。"
          ) : (
            <>
              此時間條件下無符合轉手（{conditionText}）。
              <br />
              本社區全部轉手共 {basePairCount} 組，改選全部年份／全部可看全部。
            </>
          )}
        </p>
      ) : (
        <>
          {/* 固定欄寬對齊：平均／中位兩欄，獲利率與價差兩列，
              數字 tabular 右對齊跨列成欄 */}
          <div
            className="tnum mt-3 grid items-baseline gap-x-2"
            style={{
              gridTemplateColumns: showAvg
                ? "minmax(0,1fr) 7.8rem 7.8rem"
                : "minmax(0,1fr) 7.8rem",
            }}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--dim)]">
              <span className="whitespace-nowrap">
                轉手 <strong className="font-bold text-[var(--text)]">{pairs.length}</strong> 組
              </span>
              {pairs.length >= 1 && pairs.length <= 2 && (
                <span
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none"
                  style={{ background: "var(--yellow-bg)", color: "var(--yellow-tag)" }}
                  aria-label={`筆數不足，僅 ${pairs.length} 組轉手，數字僅供參考`}
                >
                  ⚠ 筆數不足
                </span>
              )}
              <button
                type="button"
                aria-pressed={showAvg}
                aria-label={`${showAvg ? "收起" : "顯示"}平均獲利率、平均價差與各房型平均`}
                onClick={() => setShowAvg((v) => !v)}
                className="pressable inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
              >
                {showAvg ? <>收起平均 <ChevronIcon dir="up" /></> : <>平均 <ChevronIcon dir="down" /></>}
              </button>
            </span>
            <span className="px-3 text-right text-xs font-semibold text-[var(--dim)]">中位數</span>
            {showAvg && (
              <span className="px-3 text-right text-xs font-semibold text-[var(--dim)]">平均</span>
            )}
            <span className="pt-1.5 text-sm font-bold">獲利率</span>
            <span
              className="whitespace-nowrap px-3 pt-1.5 text-right font-extrabold leading-none"
              style={{
                color: medianPct != null ? profitColor(medianPct) : undefined,
                fontSize: metricFontSize(
                  medianPct != null ? signedPct(medianPct) : "—",
                  26,
                  100,
                  16,
                ),
              }}
            >
              {medianPct != null ? signedPct(medianPct) : "—"}
            </span>
            {showAvg && (
              <span
                className="whitespace-nowrap px-3 pt-1.5 text-right font-bold leading-none"
                style={{
                  color: profitColor(avgPct),
                  fontSize: metricFontSize(signedPct(avgPct), 18, 100, 13),
                }}
              >
                {signedPct(avgPct)}
              </span>
            )}
            <span className="pt-2 text-sm font-bold">價差</span>
            <span
              className="whitespace-nowrap px-3 pt-2 text-right font-extrabold leading-none"
              style={{
                color: medianProfitWan != null ? profitColor(medianProfitWan) : undefined,
                fontSize: metricFontSize(
                  medianProfitWan != null ? signedWan(medianProfitWan) : "—",
                  18,
                  100,
                  13,
                ),
              }}
            >
              {medianProfitWan != null ? signedWan(medianProfitWan) : "—"}
            </span>
            {showAvg && (
              <span
                className="whitespace-nowrap px-3 pt-2 text-right font-bold leading-none"
                style={{
                  color: avgProfitWan != null ? profitColor(avgProfitWan) : undefined,
                  fontSize: metricFontSize(
                    avgProfitWan != null ? signedWan(avgProfitWan) : "—",
                    14,
                    100,
                    11,
                  ),
                }}
              >
                {avgProfitWan != null ? signedWan(avgProfitWan) : "—"}
              </span>
            )}
          </div>
          <p className="tnum mt-2 text-sm">
            <span className="font-bold" style={{ color: "var(--up)" }}>
              賺 {stats.winPairs} 組
            </span>
            ・
            <span className="font-bold" style={{ color: "var(--down-text)" }}>
              賠 {stats.losePairs} 組
            </span>
            {stats.flatPairs > 0 && (
              <span className="text-[var(--dim)]">・持平 {stats.flatPairs} 組</span>
            )}
          </p>
          <div className="mt-4 border-t border-[var(--border)] pt-2">
            <div className="grid grid-cols-[minmax(0,1fr)_2rem_5.6rem_5.9rem] items-end gap-x-1.5 text-[11px] leading-tight text-[var(--dim)]">
              <span>房型</span>
              <span className="text-right">組數</span>
              <span className="px-2.5 text-right">
                中位價差
              </span>
              <span className="px-2.5 text-right">
                中位獲利率
              </span>
            </div>
            {stats.byLayout.map((row) => (
              <div
                key={row.label}
                className="tnum grid grid-cols-[minmax(0,1fr)_2rem_5.6rem_5.9rem] items-center gap-x-1.5 py-1.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-bold">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{
                      background: LAYOUT_COLORS[row.label] ?? "var(--gray-tag)",
                    }}
                  />
                  <span
                    className="min-w-0 break-words leading-tight"
                    style={{
                      color: LAYOUT_TEXT_COLORS[row.label] ?? "var(--text)",
                    }}
                  >
                    {displayLayoutLabel(row.label)}
                  </span>
                </span>
                <span className="text-right text-[var(--dim)]">{row.count}</span>
                <span className="px-2.5 text-right">
                  <span
                    className="block whitespace-nowrap font-extrabold"
                    style={{
                      color: profitColor(row.medianProfitWan),
                      fontSize: metricFontSize(signedWan(row.medianProfitWan), 14, 69, 11),
                    }}
                  >
                    {signedWan(row.medianProfitWan)}
                  </span>
                  {showAvg && (
                    <span
                      className="block whitespace-nowrap font-semibold text-[var(--dim)]"
                      style={{ fontSize: metricFontSize(`平均 ${signedWan(row.avgProfitWan)}`, 12, 69, 10) }}
                    >
                      平均 {signedWan(row.avgProfitWan)}
                    </span>
                  )}
                </span>
                <span className="px-2.5 text-right">
                  <span
                    className="block whitespace-nowrap font-extrabold"
                    style={{
                      color: profitColor(row.medianPct),
                      fontSize: metricFontSize(signedPct(row.medianPct), 14, 74, 11),
                    }}
                  >
                    {signedPct(row.medianPct)}
                  </span>
                  {showAvg && (
                    <span
                      className="block whitespace-nowrap font-semibold text-[var(--dim)]"
                      style={{ fontSize: metricFontSize(`平均 ${signedPct(row.avgPct)}`, 12, 74, 10) }}
                    >
                      平均 {signedPct(row.avgPct)}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          {(pickedKing || pickedLossKing) && (
            <div className="mt-4">
              <KingBasisSegmented
                value={kingBasis}
                onChange={onKingBasisChange}
              />
              <p className="prose-left mt-2 text-xs leading-snug text-[var(--dim)]">
                年化排名排除持有不足1年，全不足時照列標示
              </p>
            </div>
          )}
          {pickedKing && (
            <ResaleKingCard
              pair={pickedKing.pair}
              kind="profit"
              structure={structure}
              basis={kingBasis}
              annualFallback={pickedKing.annualFallback}
              onOpenCell={onOpenCell}
            />
          )}
          {pickedLossKing && (
            <ResaleKingCard
              pair={pickedLossKing.pair}
              kind="loss"
              structure={structure}
              basis={kingBasis}
              annualFallback={pickedLossKing.annualFallback}
              onOpenCell={onOpenCell}
            />
          )}
        </>
      )}
      {/* 特殊交易夾在中間註記（使用者要求）：有這種戶才顯示，列戶別
          （最多 4 戶、其餘寫等幾戶）讓漏算的段找得到；無轉手組數時
          也照顯示，解釋為什麼尚無轉手。琥珀斜紋與特殊交易同款。 */}
      {middleSpecialUnits.length > 0 && (
        <div
          className="mt-3 rounded-xl px-3 py-2.5 text-[13px] leading-relaxed"
          style={{ background: SPECIAL_STRIPES, color: "var(--special-text)" }}
        >
          <p>
            <strong className="font-extrabold">
              註記：特殊交易夾在中間 {middleSpecialUnits.length} 戶
            </strong>
            （
            {middleSpecialUnits.slice(0, 4).map((u, i) => (
              <Fragment key={u.key}>
                {i > 0 && "、"}
                <strong className="font-bold">
                  {unitText(structure, u.tx.building, u.tx.unit, u.tx.floor, true)}
                </strong>
                {u.count > 1 && `（特殊 ${u.count} 筆）`}
              </Fragment>
            ))}
            {middleSpecialUnits.length > 4 &&
              ` 等 ${middleSpecialUnits.length} 戶`}
            ），與特殊交易相鄰的前後兩段不計轉手獲利；點該戶明細看歷次交易。
          </p>
        </div>
      )}
      {/* 底部只留一行短註，口徑詳細收進右上方 ⓘ（小標題＋條列），不堆長段落 */}
      <p className="mt-3 whitespace-nowrap text-xs text-[var(--dim)]">
        已排除特殊交易與解約，口徑見右上 ⓘ
      </p>
    </section>
  );
}
