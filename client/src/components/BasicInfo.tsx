import { fmtInt } from "../lib/format";
import { usePanelFit, useScrollLock } from "../lib/scroll";
import { aliasSummary } from "../lib/tx";
import type { ProjInfo } from "../types";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CloseIcon } from "./GlyphIcons";
import { CollapsibleText } from "./CollapsibleText";

export function knownPropertyType(type?: string): string {
  const t = (type ?? "").trim();
  return !t || t === "未知" || t === "待查證" || t === "未顯示" || t === "—" ? "" : t;
}
/** 完工列標籤依類型：預售屋「預計完工」、成屋/中古屋「屋齡」，
 *  未知類型不猜，用「完工/屋齡」。 */
export function completionLabel(type?: string): string {
  const t = knownPropertyType(type);
  if (t.includes("預售")) return "預計完工";
  if (t.includes("成屋") || t.includes("中古")) return "屋齡";
  return "完工/屋齡";
}
/** 屋齡值去掉開頭重複的「屋齡」字樣（標籤已寫屋齡，值只留「約2年」）。 */
export function stripAgePrefix(value: string): string {
  return value.replace(/^屋齡\s*[:：]?\s*/, "").trim();
}
export function PropertyTypeTag({
  type,
  compact = false,
}: {
  type?: string;
  /** 社區頁置頂標題列版：上下內距收窄，標題列更緊湊不擠壓標籤。 */
  compact?: boolean;
}) {
  const t = knownPropertyType(type);
  if (!t) return null;
  const style = t.includes("預售")
    ? { background: "var(--presale-bg)", color: "var(--presale-text)" }
    : t.includes("成屋")
      ? { background: "var(--yellow-bg)", color: "var(--yellow-tag)" }
      : { background: "var(--gray-bg)", color: "var(--gray-tag)" };
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold ${compact ? "py-0.5" : "py-1"}`}
      style={style}
    >
      {t}
    </span>
  );
}

/* ---------- 資料查核標籤共用 template ----------
   每個社區逐項查核：不只成交筆數，棟別、銷售表、基本資訊、
   學區、屋齡依據、特殊交易都要查；全部完成給標籤，下次某
   社區有問題時不用把檢查過的重新檢查。查核結果由資料工作
   逐案驗證後寫入 data.verification（模型見
   ProjInfo.verification），UI 只顯示、不自行把社區標
   complete；無資料顯示「尚未查核」。項目清單（中性說法）、
   狀態判定、標籤與明細面板全在這一處定義，社區卡與社區頁
   共用同一 VerificationTag，調整只改這裡。sources 為通用
   鍵值（moi 內政部、其餘自訂來源鍵），明細通用顯示每個
   來源鍵與狀態，不寫死特定來源。
   狀態：complete＝七項全 true 且 status=complete（藍底勾勾＋日期）；
   partial＝已查核但未全完成（黃底深字＋完成數）；stale＝查核完成後
   資料又有更新（updatedAt 日期晚於 checkedAt，黃底「資料已更新待
   複查」；importData 帶新明細／銷售表／基本資訊時伺服器也會自動
   降為 partial 並註明需複查項目，這裡是第二道防線）；none＝尚未查核
   （灰）。配色藍／黃／灰，不用紅綠對照，狀態同時有文字不只靠顏色。 */
/* 明細標題展開鈕可見性同步量測（v1.31.1 使用者回報收合時
   右上角小圖示跳一下後消失）：展開鈕可見與否原本只靠
   IntersectionObserver 非同步回報，按收合的當下明細標題那顆
   剛掛載、可見狀態還是舊的 false，標題列先誤判顯示小圖示，
   觀察器回報可見後才消失＝閃現。改收合同一批同步判定＋
   掛載當下同步量測，狀態一次到位、不先出現再消失。口徑與
   觀察器相同：置頂標題列下緣（stickyTop）以下的可見區，
   露出一半以上算可見（遲滯帶 0.35/0.65 的中點）。 */

export function schoolDistrictParts(sd: ProjInfo["schoolDistrict"]): {
  main: string;
  detail: string;
} {
  if (!sd) return { main: "待查證", detail: "" };
  if (typeof sd === "string") {
    const main = sd
      .trim()
      .replace(/^國小[\s：:]+/, "國小：")
      .replace(/(^|[・\s]+)國中[\s：:]+/, (_m, prefix: string) =>
        prefix ? "　國中：" : "國中：",
      );
    return { main: main || "待查證", detail: "" };
  }
  const main = `國小：${sd.elementary?.trim() || "待查證"}　國中：${sd.juniorHigh?.trim() || "待查證"}`;
  const detail = [sd.source?.trim(), sd.note?.trim()].filter(Boolean).join("；");
  return { main, detail };
}

/** 總戶數顯示（2026-12-14 使用者要求）：基本資料列有店面分開寫，
 *  如「75戶，2戶店面（總計77戶）」；有一般事務所另列，如某案丁
 *  「120戶，2戶店面，3戶一般事務所（總計125戶）」；無店面
 *  （storefront=0）只寫戶數；店面戶數未查證（無 unitBreakdown/
 *  layoutTotals）標待查證、不猜；住家＋店面＋事務所與 totalUnits
 *  對不起來（來源不一致，如某案戊482/483）總計顯示區間，來源
 *  說明收進 ⓘ（totalUnitsNote）並列不選定。 */
export function totalUnitsParts(info: ProjInfo): {
  main: string;
  detail: string;
  storefront: number | null;
  cardValue: string | null;
} {
  const layoutStore = info.layoutTotals?.["店面"];
  const layoutSum = info.layoutTotals
    ? Object.values(info.layoutTotals).reduce((a, b) => a + b, 0)
    : null;
  const storefront =
    info.unitBreakdown?.storefront ??
    layoutStore ??
    (layoutSum != null && info.totalUnits != null && layoutSum === info.totalUnits
      ? 0
      : null);
  const office =
    info.unitBreakdown?.office ?? info.layoutTotals?.["一般事務所"] ?? 0;
  const residential =
    info.unitBreakdown?.residential ??
    (storefront != null && info.totalUnits != null && info.layoutTotals
      ? info.totalUnits - storefront - office
      : null);
  const note = info.totalUnitsNote?.trim() ?? "";
  if (residential != null && storefront != null) {
    const sum = residential + storefront + office;
    const totalLabel =
      info.totalUnits != null && info.totalUnits !== sum
        ? `${Math.min(sum, info.totalUnits)}–${Math.max(sum, info.totalUnits)}`
        : `${sum}`;
    const parts = [
      `${residential}戶`,
      ...(storefront > 0 ? [`${storefront}戶店面`] : []),
      ...(office > 0 ? [`${office}戶一般事務所`] : []),
    ];
    return {
      main:
        parts.length > 1
          ? `${parts.join("，")}（總計${totalLabel}戶）`
          : `${residential}戶`,
      detail: note,
      storefront,
      cardValue: totalLabel,
    };
  }
  if (info.totalUnits != null) {
    return {
      main:
        storefront != null && storefront > 0
          ? `${info.totalUnits}戶，含${storefront}戶店面`
          : `${info.totalUnits}戶，店面戶數待查證`,
      detail:
        note ||
        (storefront == null
          ? "店面戶數尚未查證，查證拆分後分開顯示。"
          : ""),
      storefront,
      cardValue: `${info.totalUnits}`,
    };
  }
  return { main: "待查證", detail: note, storefront, cardValue: null };
}

export type SettingIconName =
  | "pin" | "book" | "tag" | "units" | "buildings" | "builder" | "layers" | "calendar"
  | "grid" | "expand" | "map" | "landmark" | "pie" | "parking" | "banknote"
  | "pencil" | "megaphone" | "note" | "clipboard" | "alias";

/** iOS 設定式彩色圓角 icon：白字/白線 SVG 疊彩底（不用 emoji），深色模式同底色。 */
export function SettingIcon({ name, color }: { name: SettingIconName; color: string }) {
  if (name === "parking") {
    return (
      <span
        aria-hidden
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[15px] font-bold leading-none text-white"
        style={{ background: color }}
      >
        P
      </span>
    );
  }
  const paths: Record<Exclude<SettingIconName, "parking">, ReactNode> = {
    pin: (
      <>
        <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.6" />
      </>
    ),
    book: (
      <>
        <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" />
        <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" />
      </>
    ),
    tag: (
      <>
        <path d="M20.6 13.4 11 3H4v7l9.6 10.4a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8z" />
        <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      </>
    ),
    units: (
      <>
        <path d="M3 11.5 12 4l9 7.5" />
        <path d="M5.5 10v10h13V10" />
        <path d="M10 20v-5h4v5" />
      </>
    ),
    buildings: (
      <>
        <path d="M5 21V4h9v17" />
        <path d="M14 9h5v12" />
        <path d="M3 21h18" />
        <path d="M8 8h.01M11 8h.01M8 12h.01M11 12h.01M8 16h.01M11 16h.01M16.5 13h.01M16.5 17h.01" strokeWidth="2.6" />
      </>
    ),
    builder: (
      <>
        <path d="M6 21V3h12v18" />
        <path d="M3 21h18" />
        <path d="M9.5 7h.01M14.5 7h.01M9.5 11h.01M14.5 11h.01M9.5 15h.01M14.5 15h.01" strokeWidth="2.6" />
      </>
    ),
    layers: (
      <>
        <path d="M12 3 3 8l9 5 9-5-9-5z" />
        <path d="M3 13l9 5 9-5" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="8" height="8" rx="1.5" />
        <rect x="13" y="3" width="8" height="8" rx="1.5" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" />
        <rect x="13" y="13" width="8" height="8" rx="1.5" />
      </>
    ),
    expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
    map: (
      <>
        <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" />
        <path d="M9 4v14M15 6v14" />
      </>
    ),
    landmark: (
      <>
        <path d="M12 3 3 8h18l-9-5z" />
        <path d="M6 18v-7M10 18v-7M14 18v-7M18 18v-7" />
        <path d="M4 18h16M3 21h18" />
      </>
    ),
    pie: (
      <>
        <path d="M21.2 15.9A10 10 0 1 1 8 2.8" />
        <path d="M22 12A10 10 0 0 0 12 2v10z" />
      </>
    ),
    banknote: (
      <>
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
    pencil: (
      <>
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
        <path d="M14.5 5.5l3 3" />
      </>
    ),
    megaphone: (
      <>
        <path d="M4 10v4h3l7 4V6l-7 4H4z" />
        <path d="M17.5 9a4.2 4.2 0 0 1 0 6" />
      </>
    ),
    note: (
      <>
        <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z" />
        <path d="M14 3v6h6M8 13h8M8 17h5" />
      </>
    ),
    clipboard: (
      <>
        <rect x="5" y="4" width="14" height="18" rx="2" />
        <path d="M9 4a3 3 0 0 1 6 0M9 12h6M9 16h4" />
      </>
    ),
    alias: (
      <>
        <path d="M4 7h11M11 3.5 14.5 7 11 10.5" />
        <path d="M20 17H9M13 13.5 9.5 17l3.5 3.5" />
      </>
    ),
  };
  return (
    <span
      aria-hidden
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-white"
      style={{ background: color }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths[name]}
      </svg>
    </span>
  );
}

/** ⓘ 說明條列：長說明依句號/分號拆成一行一重點，不堆長段落。 */
export function DetailBullets({ text }: { text: string }) {
  const items = text
    .split(/[。；\n]+/)
    .map((s) => s.trim().replace(/^[・•\-]\s*/, ""))
    .filter(Boolean);
  if (items.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {items.map((item, i) => (
        <li
          key={i}
          className="prose-left relative pl-3.5 text-left text-[12.5px] leading-snug text-[var(--dim)] before:absolute before:left-0 before:top-[0.45em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-[var(--accent)]/50"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

/** ⓘ 分段：小標題＋條列短句，空項目自動略過、整段空不顯示。 */
export function InfoBlock({
  title,
  items,
}: {
  title: string;
  items: (string | false | null | undefined)[];
}) {
  const list = items.filter((x): x is string => Boolean(x));
  if (list.length === 0) return null;
  return (
    <div>
      <p className="text-[12.5px] font-bold text-[var(--text)]">{title}</p>
      <ul className="mt-1 space-y-1.5">
        {list.map((item, i) => (
          <li
            key={i}
            className="prose-left relative pl-3.5 text-left text-[12.5px] leading-snug before:absolute before:left-0 before:top-[0.45em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-[var(--accent)]/50"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** iOS 設定式分組清單列：左彩色 icon、標籤灰字、值黑字靠右（長值換行不截斷），
 *  細分隔線從 icon 右側開始；長說明收進值旁 ⓘ 浮出的小卡（右上叉叉、點外面或
 *  Esc 關閉，不整頁遮罩、不灰底），說明完整保留。 */
export function InfoRow({
  icon,
  color,
  label,
  main,
  valueNode,
  detail,
  links,
}: {
  icon: SettingIconName;
  color: string;
  label: string;
  main: string;
  valueNode?: ReactNode;
  detail?: string;
  links?: { label: string; url: string }[];
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /* 捲動隔離（v1.29.4）：說明卡開著鎖背景、內容自捲、
     下方放不下往上開。 */
  useScrollLock(open);
  const panelFit = usePanelFit(open, panelRef);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const hasInfo = Boolean(detail?.trim()) || (links?.length ?? 0) > 0;
  return (
    <div ref={wrapRef} className="setting-row relative flex items-center gap-3 px-4">
      <SettingIcon name={icon} color={color} />
      <div className="setting-body flex min-w-0 flex-1 items-center gap-3 border-b border-[var(--border)] py-2.5">
        <span className="shrink-0 text-sm text-[var(--dim)]">{label}</span>
        <span className="ml-auto inline-flex min-w-0 items-center justify-end gap-0.5 text-right">
          {valueNode ?? (
            <span className="tnum min-w-0 break-words text-sm font-medium text-[var(--text)]">
              {main}
            </span>
          )}
          {hasInfo && (
            <button
              type="button"
              aria-label={`${label}說明`}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="pressable -my-2 -mr-2 flex h-10 w-9 shrink-0 items-center justify-center rounded-full text-[var(--accent)]"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="12" cy="7.6" r="1.35" fill="currentColor" />
                <path d="M12 11v5.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </span>
      </div>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`${label}說明`}
          data-floating-panel=""
          style={panelFit}
          className="glass-dialog pop-enter absolute right-4 top-full z-[60] mt-1 flex max-h-[min(70dvh,32rem)] w-[min(20rem,calc(100vw-3rem))] flex-col rounded-2xl p-3.5 text-left"
        >
          <div className="flex shrink-0 items-start justify-between gap-2">
            <p className="text-sm font-bold">{label}說明</p>
            <button
              type="button"
              aria-label={`關閉${label}說明`}
              onClick={() => setOpen(false)}
              className="pressable -mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base leading-none text-[var(--dim)]"
            >
              <CloseIcon />
            </button>
          </div>
          <div
            data-floating-scroll=""
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
          <p className="tnum mt-0.5 text-sm font-medium">{main}</p>
          {detail?.trim() && <DetailBullets text={detail} />}
          {(links?.length ?? 0) > 0 && (
            <ul className="mt-2.5 space-y-1 border-t border-[var(--border)] pt-2">
              {links?.map((l) => (
                <li key={l.url}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          </div>
        </div>
      )}
    </div>
  );
}

/** 把「主要值（說明）」拆開：主要值留列上，括號說明收進 ⓘ。 */
export function splitParenthetical(value: string): { main: string; detail: string } {
  const m = value.match(/^(.+?)（(.+)）\s*$/);
  if (!m) return { main: value.trim(), detail: "" };
  return { main: (m[1] ?? "").trim(), detail: (m[2] ?? "").trim() };
}

/** 完工/屋齡精簡：列上只留主要值（來源不一致加極短提示），
 *  來源差異/登記資訊完整文字收進 ⓘ。屋齡時值去掉重複的「屋齡」前綴。 */
export function completionParts(
  value: string,
  type?: string,
): { main: string; detail: string } {
  const v = value.trim();
  const isAge = completionLabel(type) === "屋齡";
  const clean = (s: string) => (isAge ? stripAgePrefix(s) : s);
  if (v.length <= 12) return { main: clean(v), detail: "" };
  const cut = v.search(/[；（]/);
  if (cut <= 0) return { main: clean(v), detail: "" };
  let main = v.slice(0, cut).trim();
  const colon = main.lastIndexOf("：");
  if (colon >= 0) main = main.slice(colon + 1).trim();
  main = clean(main);
  return { main, detail: v };
}

/** 首頁卡片完工/屋齡短句：預售屋「預計 ○○ 完工」、成屋/中古屋「屋齡 約2年」，
 *  未知類型只顯示原值不猜；含分號的長說明原樣顯示。 */
export function completionCardText(info: ProjInfo): string {
  const v = info.completion?.trim() ?? "";
  if (!v) return "";
  const label = completionLabel(info.propertyType);
  /* 值內已含「預售屋・／預計完工／預計交屋」前綴時先剝掉再組句，
     不重複「預計／完工」；預計交屋與預計完工分開標示、不混寫
     （範本 v1.1.0）。分號後為長說明，卡片只取第一段短值。 */
  const first = (v.split("；")[0] ?? v).trim();
  if (label === "屋齡") return `屋齡 ${completionParts(first, info.propertyType).main}`;
  if (label === "預計完工") {
    const body = first.replace(/^預售屋\s*[・，、]?\s*/, "");
    if (/預計交屋/.test(body) && !/預計完工/.test(body)) return body;
    const when = body.replace(/^預計完工\s*[:：]?\s*/, "").replace(/\s*完工$/, "");
    return when ? `預計 ${when} 完工` : body;
  }
  return first;
}

/** 公設比獨立一行：優先 data.publicRatio；舊資料/匯入若把公設比寫在構造字串裡，
 *  顯示時拆出來，構造列只留 RC/樓層等構造資訊。 */
export function structureParts(info: ProjInfo): { structure: string; publicRatio: string } {
  let structure = info.structure?.trim() ?? "";
  let ratio =
    typeof info.publicRatio === "number"
      ? `${info.publicRatio}%`
      : (info.publicRatio?.trim() ?? "");
  const m = structure.match(/公設比\s*([0-9]+(?:\.[0-9]+)?)\s*%/);
  if (m) {
    if (!ratio) ratio = `${m[1]}%`;
    structure = structure
      .replace(/[，、；]?\s*公設比\s*[0-9]+(?:\.[0-9]+)?\s*%/, "")
      .replace(/^[，、；\s]+|[，、；\s]+$/g, "")
      .trim();
  }
  if (ratio && !ratio.endsWith("%")) ratio = `${ratio}%`;
  return { structure, publicRatio: ratio };
}

/* ---------- 社區基本資訊共用 template（v1.11.0，2026-12-16 使用者要求） ----------
   48 個社區的基本資料列全部由這一份欄位定義清單渲染，社區資料只提供值。
   之後調整欄位標籤、順序、增減欄位或格式，只改 BASIC_INFO_TEMPLATE
   這一處，全部社區一起生效，不要逐社區改版面。
   欄位清單與 workspace/user/skills/房地產社區基本資訊範本.md v1.1.0 同步：
   名稱／類型／縣市行政區生活圈／地址／建商／建築師／代銷／總戶數／
   構造樓層／基地面積／格局坪數／公設比／管理費／車位／學區／
   預計完工或屋齡／資料來源摘要（別名、備註、內政部查詢備註為有值才顯示的附加欄）。
   通則：主列短值、長說明收逐欄 ⓘ；兩來源不同並列數值與來源、
   不寫「不一致並列」；缺值顯示待查證原因不空白；屋齡主列標依據種類與年月、
   預售預計完工與預計交屋分列。 */
export interface BasicInfoProject {
  name: string;
  city: string;
  district: string;
  builder: string;
}
export interface BasicInfoContext {
  proj: BasicInfoProject;
  info: ProjInfo;
  /** 棟數短標籤（單棟／N棟／多棟／待確認），由社區頁依銷售表結構算好傳入。 */
  structureLabel: string;
}
export interface BasicInfoValue {
  main: string;
  detail?: string;
  links?: { label: string; url: string }[];
  valueNode?: ReactNode;
}
export interface BasicInfoField {
  key: string;
  /** 欄位標籤；完工/屋齡依類型動態決定。改標籤只改這裡。 */
  label: string | ((ctx: BasicInfoContext) => string);
  icon: SettingIconName;
  color: string;
  /** 逐欄 ⓘ 的固定說明（格式／口徑／來源優先），與該社區的 detail 合併顯示。 */
  info?: string | ((ctx: BasicInfoContext) => string);
  /** 缺值時主列顯示（待查證原因，不空白）。 */
  missing: string | ((ctx: BasicInfoContext) => string);
  /** false 時整列不顯示（僅附加欄用；範本欄位一律顯示、缺值寫原因）。 */
  visible?: (ctx: BasicInfoContext) => boolean;
  /** 取值與格式；回 null 表示缺值，改顯示 missing。 */
  value: (ctx: BasicInfoContext) => BasicInfoValue | null;
}

/** 顯示前清理：兩來源不同直接並列數值與來源，不寫「不一致」字樣
 *  （舊資料若還有，顯示時改寫成「不同／並列」，不動原始資料）。 */
export function cleanBasicText(text: string): string {
  return text
    .replace(/不一致並列/g, "並列")
    .replace(/不一致/g, "不同")
    .trim();
}

/** 主列短值：太長的值在分號／括號／句號處截短，完整原文收進 ⓘ，
 *  長值不擠爆欄位列（完工/屋齡、學區、管理費、格局、構造等長值欄位共用）。 */
export function shortenBasicValue(v: BasicInfoValue): BasicInfoValue {
  const main = cleanBasicText(v.main);
  const detail = v.detail ? cleanBasicText(v.detail) : "";
  if (main.length <= 34) return { ...v, main, detail };
  const cut = main.search(/[；（。]/);
  if (cut < 6) return { ...v, main, detail };
  const short = main.slice(0, cut).replace(/[，、；\s]+$/, "").trim();
  const full = detail && detail.includes(main) ? detail : [main, detail].filter(Boolean).join("；");
  return { ...v, main: short || main, detail: full };
}

export const BASIC_INFO_TEMPLATE: BasicInfoField[] = [
  {
    key: "name",
    label: "名稱",
    icon: "buildings",
    color: "#2563eb",
    info: "App 顯示名完整不截斷；各來源實際名稱寫法見別名列與資料來源",
    missing: "待查證（社區名稱尚未查證）",
    value: ({ proj }) => (proj.name.trim() ? { main: proj.name.trim() } : null),
  },
  {
    key: "alias",
    label: "別名",
    icon: "alias",
    color: "#0e7490",
    info: "查詢用別名：查證時每個來源優先用該來源別名查詢，其次其他別名，最後社區名稱；實際查詢名記錄在下方資料來源與來源差異；首頁與比較頁搜尋也搜得到別名；點基本資料右上「編輯別名」可補填或修改",
    missing: "待查證",
    visible: ({ info }) => Boolean(aliasSummary(info)),
    value: ({ info }) => {
      const main = aliasSummary(info);
      return main ? { main } : null;
    },
  },
  {
    key: "propertyType",
    label: "類型",
    icon: "tag",
    color: "#d97706",
    info: "判定依據：第一次登記與交屋狀態；預售屋寫預計完工，成屋／中古屋寫屋齡",
    missing: "待查證（類型尚未判定）",
    value: ({ info }) =>
      knownPropertyType(info.propertyType)
        ? { main: info.propertyType ?? "", valueNode: <PropertyTypeTag type={info.propertyType} /> }
        : null,
  },
  {
    key: "area",
    label: "縣市/生活圈",
    icon: "pin",
    color: "#007aff",
    info: "生活圈標籤來源見說明；查不到不猜",
    missing: "待查證（縣市行政區尚未查證）",
    value: ({ proj, info }) => {
      const place = `${proj.city}${proj.district}`.trim();
      const lifeCircle = info.lifeCircle?.trim() ?? "";
      if (!place && !lifeCircle) return null;
      return {
        main: [place, lifeCircle || "生活圈待查證"].filter(Boolean).join("・"),
        detail: info.lifeCircleSource?.trim() ?? "",
      };
    },
  },
  {
    key: "address",
    label: "地址",
    icon: "pin",
    color: "#0a84ff",
    info: "路段門牌範圍；地號與門牌註記收在說明",
    missing: "待查證（地址尚未查證）",
    value: ({ proj, info }) => {
      const addr = splitParenthetical(info.address ?? "");
      const notes = [info.addressNote?.trim() ?? "", addr.detail].filter(
        (n, i, arr) => n && arr.indexOf(n) === i && !arr.some((o) => o !== n && o.includes(n)),
      );
      const main = `${proj.city}${proj.district}${addr.main}`.trim();
      if (!main) return null;
      return {
        main,
        detail: [addr.main ? "" : "門牌地址待查證", ...notes].filter(Boolean).join("；"),
      };
    },
  },
  {
    key: "builder",
    label: "建商",
    icon: "builder",
    color: "#636366",
    info: "建商全名；營造公司有查證時寫在說明",
    missing: "待查證（建商尚未查證）",
    value: ({ proj }) => (proj.builder.trim() ? { main: proj.builder.trim() } : null),
  },
  {
    key: "architect",
    label: "建築師",
    icon: "pencil",
    color: "#b45309",
    info: "建築師事務所全名，來源見資料來源區塊",
    missing: "待查證（建築師尚未查證）",
    value: ({ info }) => (info.architect?.trim() ? { main: info.architect.trim() } : null),
  },
  {
    key: "salesAgent",
    label: "代銷",
    icon: "megaphone",
    color: "#ff9f0a",
    info: "註明預售期／現行與委託期間；成屋無現行代銷寫明原因",
    missing: ({ info }) =>
      knownPropertyType(info.propertyType).includes("預售")
        ? "待查證（代銷尚未查證）"
        : knownPropertyType(info.propertyType)
          ? "無現行代銷（成屋）"
          : "待查證（代銷尚未查證）",
    value: ({ info }) => (info.salesAgent?.trim() ? { main: info.salesAgent.trim() } : null),
  },
  {
    key: "totalUnits",
    label: "總戶數",
    icon: "units",
    color: "#1d4ed8",
    info: "住家、店面、一般事務所分開寫；拆分來源寫在說明，各來源不一致並列",
    missing: "待查證（總戶數尚未查證）",
    value: ({ info }) => {
      const parts = totalUnitsParts(info);
      return { main: parts.main, detail: parts.detail };
    },
  },
  {
    key: "structure",
    label: "構造樓層",
    icon: "layers",
    color: "#32ade6",
    info: "構造、地上／地下層數與棟數；單棟社區的戶別欄不是棟別",
    missing: "待查證（構造樓層尚未查證）",
    value: ({ info, structureLabel }) => {
      const sp = structureParts(info);
      const parts = [
        sp.structure,
        info.totalFloors != null && !sp.structure.includes("層")
          ? `${info.totalFloors} 樓`
          : "",
        structureLabel !== "待確認" ? structureLabel : "",
      ].filter(Boolean);
      if (parts.length === 0) return null;
      return {
        main: parts.join("，"),
        detail: structureLabel === "待確認" ? "棟數待確認（棟別歸屬尚未查證）" : "",
      };
    },
  },
  {
    key: "siteArea",
    label: "基地面積",
    icon: "expand",
    color: "#1d4ed8",
    info: "土地使用分區寫在說明",
    missing: "待查證（基地面積尚未查證）",
    value: ({ info }) => {
      if (info.siteAreaPing == null && !info.zoning?.trim()) return null;
      return {
        main:
          info.siteAreaPing != null
            ? `${fmtInt(info.siteAreaPing)} 坪`
            : "待查證（基地面積尚未查證）",
        detail: info.zoning?.trim() ? `土地使用分區：${info.zoning.trim()}` : "",
      };
    },
  },
  {
    key: "layouts",
    label: "格局坪數",
    icon: "grid",
    color: "#30b0c7",
    info: "各房型坪數範圍；戶型欄位與坪數明細見下方格局分佈",
    missing: "待查證（格局坪數尚未查證）",
    value: ({ info }) => (info.layouts?.trim() ? { main: info.layouts.trim() } : null),
  },
  {
    key: "publicRatio",
    label: "公設比",
    icon: "pie",
    color: "#32ade6",
    info: "兩來源數值不同時並列數值與來源（例來源甲 33.82%；來源乙 32%）",
    missing: "待查證（公設比尚未查證）",
    value: ({ info }) => {
      const ratio = structureParts(info).publicRatio;
      return ratio ? { main: ratio } : null;
    },
  },
  {
    key: "managementFee",
    label: "管理費",
    icon: "banknote",
    color: "#0e7490",
    info: "口徑分類：契約約定／預售預估／實收／物件換算反推，車位管理費另列；待定寫待定原因",
    missing: "待查證（管理費尚未查證，待定或來源未載明）",
    value: ({ info }) =>
      info.managementFee?.trim() ? { main: info.managementFee.trim() } : null,
  },
  {
    key: "parking",
    label: "車位",
    icon: "parking",
    color: "#007aff",
    info: "車位型態（平面／機械／坡道等）與個數；價格帶有查證時寫在說明",
    missing: "待查證（車位型態與個數尚未查證）",
    value: ({ info }) => {
      const main =
        `${info.parkingType ?? ""}${info.parkingCount != null ? ` ${info.parkingCount} 個` : ""}`.trim();
      return main ? { main } : null;
    },
  },
  {
    key: "schoolDistrict",
    label: "學區",
    icon: "book",
    color: "#ff9500",
    info: "以教育局官方劃分（里鄰）為準，平台標示僅輔助；分鄰學區鄰別無官方紀錄標鄰別待複核，共同學區註明",
    missing: "待查證（學區尚未依官方劃分查證）",
    value: ({ info }) => {
      const parts = schoolDistrictParts(info.schoolDistrict);
      const links = (info.sources ?? []).filter((s) => /學區/.test(`${s.label} ${s.note ?? ""}`));
      return { main: parts.main, detail: parts.detail, links };
    },
  },
  {
    key: "completion",
    label: ({ info }) => completionLabel(info.propertyType),
    icon: "calendar",
    color: "#ff3b30",
    info: ({ info }) =>
      completionLabel(info.propertyType) === "屋齡"
        ? "屋齡主列標依據種類與年月（建築完成／使用執照／第一次登記／交屋），不能只看建造執照；各來源依據寫在說明"
        : "預計完工與預計交屋分開列；建照號碼核發日與備查日期只作備查，不作完工依據",
    missing: ({ info }) =>
      completionLabel(info.propertyType) === "屋齡"
        ? "待查證（屋齡依據年月尚未查證）"
        : "待查證（預計完工尚未查證）",
    value: ({ info }) => {
      if (!info.completion?.trim()) return null;
      const c = completionParts(info.completion, info.propertyType);
      return { main: c.main, detail: c.detail };
    },
  },
  {
    key: "sourceSummary",
    label: "資料來源",
    icon: "clipboard",
    color: "#48484a",
    info: "各來源筆數與查詢日期分開列、不合併；查詢名、筆數差額原因與待查證項見頁面下方資料來源與來源與差異",
    missing: "待查證（來源尚未查證）",
    value: ({ info }) => {
      const summaries = info.sourceSummaries ?? [];
      if (summaries.length === 0) return null;
      return {
        main: summaries
          .map((s) =>
            s.status === "verified"
              ? `${s.source} ${s.count != null ? `${s.count}筆` : "已查證"}`
              : `${s.source} 待查證`,
          )
          .join("；"),
        detail: summaries
          .map((s) =>
            [
              s.queriedAt ? `${s.source}查詢日期 ${s.queriedAt}` : "",
              s.note?.trim() ? `${s.source}：${s.note.trim()}` : "",
            ]
              .filter(Boolean)
              .join("，"),
          )
          .filter(Boolean)
          .join("；"),
      };
    },
  },
  {
    key: "note",
    label: "備註",
    icon: "note",
    color: "#8e8e93",
    missing: "待查證",
    visible: ({ info }) => Boolean(info.note?.trim()),
    value: ({ info }) => (info.note?.trim() ? { main: info.note.trim(), valueNode: <CollapsibleText text={info.note.trim()} className="text-left text-sm font-medium" /> } : null),
  },
  {
    key: "moiNote",
    label: "內政部查詢備註",
    icon: "clipboard",
    color: "#48484a",
    missing: "待查證",
    visible: ({ info }) => Boolean(info.moiNote?.trim()),
    value: ({ info }) => (info.moiNote?.trim() ? { main: info.moiNote.trim(), valueNode: <CollapsibleText text={info.moiNote.trim()} className="text-left text-sm font-medium" /> } : null),
  },
];

/** 基本資訊 template 渲染：全部社區共用同一份 BASIC_INFO_TEMPLATE，
 *  欄位順序、標籤、格式、ⓘ 說明與缺值顯示都在定義清單裡。 */
export function CommunityBasicInfoTemplate(ctx: BasicInfoContext) {
  return (
    <div className="setting-list mt-3 border-t border-[var(--border)]">
      {BASIC_INFO_TEMPLATE.filter((field) => field.visible?.(ctx) ?? true).map((field) => {
        const label = typeof field.label === "function" ? field.label(ctx) : field.label;
        const raw = field.value(ctx);
        const missing =
          typeof field.missing === "function" ? field.missing(ctx) : field.missing;
        const value = raw?.valueNode ? raw : shortenBasicValue(raw ?? { main: missing });
        const fieldInfo = typeof field.info === "function" ? field.info(ctx) : field.info;
        const detail = [value.detail, fieldInfo]
          .map((s) => (s ? cleanBasicText(s) : ""))
          .filter((s, i, arr) => s && arr.indexOf(s) === i)
          .join("；");
        return (
          <InfoRow
            key={field.key}
            icon={field.icon}
            color={field.color}
            label={label}
            main={value.main}
            valueNode={value.valueNode}
            detail={detail}
            links={value.links}
          />
        );
      })}
    </div>
  );
}

/* dialog 欄位橫向兩欄版式（v1.9.61，使用者附圖建議）：標籤灰字
   固定寬、值大字對齊，總坪數／房屋坪、車位價／車位坪兩兩同列；
   欄位陣列只放有值的欄位，grid 自動補位、不留空洞，來源／備註
   這類長值跨兩欄。數字不截斷，小寬度靠換行不溢位。 */
