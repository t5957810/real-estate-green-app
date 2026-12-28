import { buildingColor, fmtInt, signedArrow } from "../lib/format";
import { KING_BASIS_OPTIONS, unitText } from "../lib/tx";
import type { BuildingStructure, CompareKingBasis } from "../types";

/* 明細 dialog morph 時間與緩動：
   開啟 200ms、關閉 170ms（原開關同 340ms）；被點格子選取框
   overlay 淡入／淡出用同一組時間緩動，兩邊同步。
   開啟強 ease-out：前段快速長到接近定位、尾段短暫 settle，
   感知速度快又不跳；關閉加速收回（ease-in 傾向）：起步穩、
   落進格子時最快，不拖尾 creep。動畫只跑 transform／opacity
   合成層，morph 期間停 backdrop blur（見 startMorph），
   期間捲動跟隨定位暫停、不 setPos 重渲染（見 place）。 */
export function UnitLabel({
  building,
  unit,
  floor,
  dimmed = false,
  withBuilding = false,
  structure = "unknown",
}: {
  building: string;
  unit: string;
  floor?: number;
  dimmed?: boolean;
  withBuilding?: boolean;
  structure?: BuildingStructure;
}) {
  const color = dimmed ? "var(--special-text)" : buildingColor(building);
  const text = unitText(structure, building, unit, floor, withBuilding);
  return (
    <span className="font-bold" style={{ color }}>
      {text}
    </span>
  );
}

export function BasisChangedChip({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="mt-0.5 inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 align-[1px] text-[11px] font-extrabold leading-none"
      style={{
        background: "var(--yellow-bg)",
        color: "var(--yellow-tag)",
      }}
    >
      ⚠ 口徑變更 {count} 戶
    </span>
  );
}

export function BasisChangedNote({
  count,
  scopeText,
}: {
  count: number;
  scopeText: string;
}) {
  if (count <= 0) return null;
  return (
    <p
      className="tnum mt-1.5 text-xs leading-relaxed"
      style={{ color: "var(--yellow-tag)" }}
      role="status"
    >
      ⚠ 口徑變更 {count} 戶：{scopeText}
      有成交與同戶前一筆單價口徑不同（如前筆扣車位→本筆含車位未拆），單價不可直接比、不要誤讀漲跌，總價不受影響
    </p>
  );
}

/* ---------- 一樓店面規則（2026-12-14 使用者要求） ----------
   一樓有店面時，一樓戶數只算店面間數（如某案甲一樓只有2戶店面
   S1/S2）：一樓住家欄位格不算戶數、不算未登錄、不進剩餘／總銷
   房型推估；銷售表1F列只顯示店面格、其餘欄無此戶。沒有店面的
   社區一樓住家照原本規則；店面間數未查證時不套用、不猜。
   判定：店面總間數取 unitBreakdown.storefront，次取 layoutTotals
   「店面」。專屬店面欄（整欄只有1F，如S1/S2）與已成交店面格是
   店面格；住家欄位（2F以上同欄）延伸到1F的未登錄格，在1F住家
   欄位格數多於店面總間數時全數視為無此戶（如某案戊34欄1F格、
   店面13間）。1F住家欄位格數不多於店面間數時（如每欄1F就是
   一間店面），未登錄1F格可能是未售店面，保留供剩餘店面認列、
   不標無此戶。已登錄1F格是真實成交，永遠保留顯示。
   一樓住家與店面並存例外（2026-12-14 該社區查證：312戶住宅
   含一樓住家24戶＋8戶店面）：依戶數對帳判定——住家格數（含1F
   住家格、不含專屬店面欄）不超過住家總戶時，1F住家格是真實
   戶數、照同欄房型估，不扣除；格數超出住家總戶、且超出數不
   少於1F住家未登錄格數時，才全數視為無此戶（某案戊超出41格
   ≥1F住家30格）。超出數少於1F住家格數時位置無法判定，不整批
   扣除，交給對帳 phantom 扣減並註明位置待查證。 */
export function MiddleSpecialChip({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 align-[1px] text-[11px] font-bold leading-none"
      style={{
        background: "var(--special-tag-bg)",
        color: "var(--special-tag-text)",
      }}
    >
      {text}
    </span>
  );
}

export function HistoryChangeBadge({
  kind,
  pct,
  diffWan,
}: {
  kind: "up" | "down";
  pct: number | null;
  diffWan?: number | null;
}) {
  return (
    <span
      aria-hidden
      className="tnum inline-grid shrink-0 items-center whitespace-nowrap rounded-full px-1 py-[3px] font-extrabold leading-none"
      style={{
        background: kind === "up" ? "var(--up-bg)" : "var(--down)",
        color: kind === "up" ? "var(--up-bg-on)" : "var(--down-on)",
        gridTemplateColumns: "7px 20px auto auto",
        columnGap: 1.5,
        fontSize: "clamp(9.5px, 3cqw, 10.5px)",
      }}
    >
      <span className="text-center" style={{ fontSize: "0.92em" }}>
        {kind === "up" ? "↑" : "↓"}
      </span>
      <span>{kind === "up" ? "上漲" : "賠售"}</span>
      <span className="text-right">
        {pct == null ? "" : `${Math.abs(pct).toFixed(1)}%`}
      </span>
      <span className="text-right" style={{ fontSize: "0.94em" }}>
        {diffWan == null
          ? ""
          : `（${diffWan > 0 ? "+" : diffWan < 0 ? "-" : ""}${fmtInt(Math.abs(diffWan))}萬）`}
      </span>
    </span>
  );
}

/** dialog 歷次交易表欄寬（表頭與每列共用同一份，保證對齊）：
 *  欄序維持次數／時間／單價／總價／漲跌不變（v1.12.14 使用者
 *  更正：不要調欄序）。舊版五欄擠在 dialog 寬內、膠囊加差值
 *  後壓住總價「萬」；改固定 px 欄寬給足（總寬 408px 大於
 *  dialog 內容寬），區塊水平捲動、初始靠左先看次數／時間／
 *  單價／總價（v1.12.15 使用者要求預設顯示左邊），往右滑看
 *  漲跌膠囊完整；次數欄
 *  凍結左側（sticky＋實底），表頭與列同一捲動容器同步。
 *  膠囊欄 160px 裝下「↑ 上漲 42.9%（+1,404萬）」＋›，
 *  時間 80px 裝下完整日期＋本次查看，單價／總價數字右對齊
 *  tabular 不重疊不截斷。 */
export const HISTORY_TABLE_COLS = "36px 80px 60px 72px 160px";

/** 銷售表格子內最新交易下跌小徽章：左上角螢光綠圓形 ↓，不遮日期/單價/總價
 *  （日期置中、角落留白）；右上角歷次次數徽章互不重疊。 */
export function CellLatestDownBadge() {
  return (
    <span
      aria-hidden
      className="export-badge absolute left-[2px] top-[2px] z-10 flex h-3 w-3 items-center justify-center rounded-full text-[8px] font-extrabold leading-none"
      style={{ background: "var(--down)", color: "var(--down-on)" }}
    >
      ↓
    </span>
  );
}

/** 銷售表格子內最新交易上漲小徽章（與 ↓ 對稱）：左上角亮紅圓形 ↑，
 *  圓底與粗亮紅框同色 --rise-frame。 */
export function CellLatestUpBadge() {
  return (
    <span
      aria-hidden
      className="export-badge absolute left-[2px] top-[2px] z-10 flex h-3 w-3 items-center justify-center rounded-full text-[8px] font-extrabold leading-none text-white"
      style={{ background: "var(--rise-frame)" }}
    >
      ↑
    </span>
  );
}

/** 明細列獲利王／賠售王徽章：只標在該王那一組轉手的賣出那一筆列，
 *  與銷售表王冠徽章同款（獲利王金色王冠、賠售王螢光綠傾斜王冠），
 *  附文字不只靠顏色。 */
export function KingRowBadge({ kind }: { kind: "profit" | "loss" }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center gap-1 align-[-2px]">
      <span
        className="export-badge flex h-4 w-4 items-center justify-center rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.3)]"
        style={{
          background: kind === "profit" ? "var(--badge-bg)" : "var(--down)",
          color: kind === "profit" ? "#ffffff" : "var(--down-on)",
        }}
      >
        <span className={kind === "loss" ? "block rotate-[20deg]" : "block"}>
          <CrownIcon size={11} />
        </span>
      </span>
      <span
        className="text-[11px] font-extrabold leading-none"
        style={{ color: kind === "profit" ? "var(--badge-bg)" : "var(--down-text)" }}
      >
        {kind === "profit" ? "獲利王" : "賠售王"}
      </span>
    </span>
  );
}

/** 明細列轉手標記：「轉手×N」（N=同戶歷次交易總次數）。 */
export function ResaleBadge({ count }: { count: number }) {
  if (count <= 1) return null;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none"
      style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
    >
      轉手×{count}
    </span>
  );
}

/** 銷售表格子右上角圓形數字徽章：藍底白字（v1.12.24 使用者指定
 *  由橘改藍，與獲利王金皇冠分開）、半出格外，數字=歷次交易總次數；
 *  只有 1 次不顯示。不遮日期/單價（疊在角上）。 */
export function HistoryCountBadge({ count }: { count: number }) {
  if (count <= 1) return null;
  return (
    <span
      aria-hidden
      className="export-badge tnum absolute -right-1.5 -top-1.5 z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-extrabold leading-none text-white shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
      style={{ background: "var(--count-badge-bg)" }}
    >
      {count}
    </span>
  );
}

/* ---------- 轉手獲利統計（銷售表上方區塊） ----------
   口徑：同戶歷次交易 2 次以上（只交易 1 次不算），相鄰兩次配成一組
   轉手（前次買進、這次賣出），每次獲利率＝（賣出總價－買進總價）÷
   買進總價，大數字為各組平均並列中位數（同口徑全部轉手事件）。同戶總價
   一律計（與歷次交易漲跌同一口徑 historyChange）：特殊交易（含
   透天、店面/一樓）與解約排除，坪數口徑不同/未公開不擋。獲利王／
   賠售王依目前排名基準（金額預設／獲利率／年化）從歷次每一組轉手
   選出（皆不限最新一筆，同一戶不同組可分別是兩王），銷售表該格
   加王冠徽章、明細賣出筆列加徽章；
   無賺/無賠時對應的王不顯示。特殊交易夾在歷次中間的戶，相鄰前後
   兩段都不計、卡片註記戶別（middleSpecialUnits），不跨段硬湊。
   顏色比照其他漲跌：賺亮紅、賠螢光綠標籤底，另有正負號、箭頭與
   賺/賠文字，不只靠顏色（見 profitColor／SignedPill）。 */
export function CrownIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.984.735H5.837a1 1 0 0 1-.984-.735L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" />
      <path d="M5 21h14" fill="none" />
    </svg>
  );
}

/** 銷售表獲利王／賠售王格子徽章（v1.12.31 使用者截圖更正位置：
 *  皇冠放格子右側中間黑框處，不是下方置中）：單王時獲利王與
 *  賠售王座標完全一致——徽章中心對齊格子右框線（right -8px，
 *  16px 圓徽章半掛格外）、垂直置中（top 50% 扣半高 8px）；
 *  同戶同時雙王時右側上下分置，獲利王上（中心 50%-10px）、
 *  賠售王下（中心 50%+10px），不並排、不重疊。獲利王金色
 *  圓底白王冠、賠售王螢光綠圓底傾斜深色王冠。全社區共用唯一
 *  template，不用 transform，匯出截圖固定徽章尺寸時不跑位。 */
export function CellKingBadge({
  kind,
  paired = false,
}: {
  kind: "profit" | "loss";
  /** 同格同時是獲利王與賠售王：右側上下分置，獲利上、賠售下。 */
  paired?: boolean;
}) {
  const position = !paired
    ? "right-center"
    : kind === "profit"
      ? "right-upper"
      : "right-lower";
  return (
    <span
      aria-hidden
      data-king-badge={kind}
      data-king-position={position}
      className="export-badge export-badge-ring absolute z-30 flex h-4 w-4 items-center justify-center rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.35)] ring-2 ring-[var(--surface)]"
      style={{
        right: -8,
        top:
          position === "right-center"
            ? "calc(50% - 8px)"
            : position === "right-upper"
              ? "calc(50% - 18px)"
              : "calc(50% + 2px)",
        background: kind === "profit" ? "var(--badge-bg)" : "var(--down)",
        color: kind === "profit" ? "#ffffff" : "var(--down-on)",
      }}
    >
      <span className={kind === "loss" ? "block rotate-[20deg]" : "block"}>
        <CrownIcon size={11} />
      </span>
    </span>
  );
}

export function SignedPill({
  value,
  text,
  fontSize,
  ariaLabel,
}: {
  value: number;
  text: string;
  fontSize: number | string;
  ariaLabel?: string;
}) {
  if (value === 0)
    return (
      <span
        className="tnum whitespace-nowrap font-extrabold leading-5 text-[var(--dim)]"
        style={{ fontSize }}
        aria-label={ariaLabel}
      >
        {text}
      </span>
    );
  return (
    <span
      className="export-badge tnum inline-flex items-center gap-[2px] whitespace-nowrap rounded-full px-1.5 py-[1px] font-extrabold leading-5"
      style={{
        fontSize,
        background: value > 0 ? "var(--rise-frame)" : "var(--down)",
        color: value > 0 ? "#ffffff" : "var(--down-on)",
      }}
      aria-label={ariaLabel}
    >
      <span aria-hidden>{signedArrow(value)}</span>
      {text}
    </span>
  );
}

/* ---------- 獲利王／賠售王排名（社區頁與獲利率比較頁共用） ----------
   候選組＝同一口徑的轉手 pairs（同戶相鄰兩次一組、排除特殊交易與
   解約）；社區頁與比較頁都用各自時間條件篩選後的 pairs（條件
   各自獨立存偏好、互不連動），選王邏輯同一支。排名基準可切金額（預設）／
   獲利率／年化，賠售王同理取最負者；年化排名排除持有不足 1 年者
   （短持有年化灌水），全組不足 1 年時照列並標示（annualFallback）。
   年化值缺（持有不足 0.5 年）時以未年化獲利率決勝（同為 % 單位，
   不把萬元混進百分比排序），避免無值硬排。基準選擇存伺服器偏好
   （HOME_COMPARE_KING_BASIS_KEY），社區頁與比較頁共用同一份。 */
export function KingBasisSegmented({
  value,
  onChange,
}: {
  value: CompareKingBasis;
  onChange: (v: CompareKingBasis) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-9 w-14 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
        排名基準
      </span>
      <div
        className="flex min-w-0 flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label="獲利王與賠售王排名基準"
      >
        {KING_BASIS_OPTIONS.map((o) => {
          const isActive = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={isActive}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm font-semibold"
              style={
                isActive
                  ? {
                      background: "var(--yellow-bg)",
                      color: "var(--yellow-tag)",
                      boxShadow: "inset 0 0 0 1.5px var(--yellow-tag)",
                    }
                  : { color: "var(--text)" }
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
