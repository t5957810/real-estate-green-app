import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ProjInfo, VerificationItemKey, VerificationSourceState } from "../types";
import { taipeiDateOf } from "../lib/format";
import { useScrollLock } from "../lib/scroll";
import { ChevronIcon, CloseIcon } from "./GlyphIcons";
import { CollapsibleText } from "./CollapsibleText";

export const VERIFICATION_TEMPLATE: {
  items: { key: VerificationItemKey; label: string }[];
} = {
  items: [
    { key: "transactions", label: "成交筆數對帳" },
    { key: "buildingStructure", label: "棟別門牌欄結構" },
    { key: "salesMatrix", label: "銷售表對帳" },
    { key: "basicInfo", label: "基本資訊" },
    { key: "schoolDistrict", label: "學區里鄰" },
    { key: "ageBasis", label: "屋齡依據" },
    { key: "specialTransactions", label: "特殊交易標記" },
  ],
};
/** 查核來源條目（通用鍵值）：[鍵, 顯示名, 狀態]，moi 排第一；
 *  無 sources 時預設內政部一列待查核。 */
export function verificationSourceEntries(
  sources: Record<string, VerificationSourceState>,
): { key: string; label: string; shortName: string; state: VerificationSourceState }[] {
  const entries = Object.entries(sources).filter(
    (entry): entry is [string, VerificationSourceState] =>
      entry[1] === "verified" ||
      entry[1] === "limited" ||
      entry[1] === "pending",
  );
  if (entries.length === 0) entries.push(["moi", "pending"]);
  entries.sort(([aKey], [bKey]) =>
    aKey === "moi" ? -1 : bKey === "moi" ? 1 : aKey.localeCompare(bKey),
  );
  return entries.map(([key, state]) => ({
    key,
    label: key === "moi" ? "內政部實價登錄" : key,
    shortName: key === "moi" ? "內政部" : key,
    state,
  }));
}
export type VerificationKind = "complete" | "partial" | "stale" | "none";
export interface VerificationState {
  kind: VerificationKind;
  checkedAt: string;
  doneCount: number;
  items: Partial<Record<VerificationItemKey, boolean>>;
  sources: Record<string, VerificationSourceState>;
  note: string;
  /** 資料最後更新日期（Asia/Taipei，YYYY-MM-DD），stale 判定與明細顯示用。 */
  updatedDate: string;
}

export function verificationStateOf(
  info: ProjInfo,
  updatedAt?: string | null,
): VerificationState {
  const updatedDate = taipeiDateOf(updatedAt);
  const raw = info.verification;
  const empty: VerificationState = {
    kind: "none",
    checkedAt: "",
    doneCount: 0,
    items: {},
    sources: {},
    note: "",
    updatedDate,
  };
  if (!raw || typeof raw !== "object") return empty;
  const items =
    raw.items && typeof raw.items === "object" ? raw.items : {};
  const sources =
    raw.sources && typeof raw.sources === "object" ? raw.sources : {};
  const checkedAt =
    typeof raw.checkedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.checkedAt.trim())
      ? raw.checkedAt.trim()
      : "";
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (!raw.status && !checkedAt && Object.keys(items).length === 0)
    return empty;
  const doneCount = VERIFICATION_TEMPLATE.items.filter(
    (it) => items[it.key] === true,
  ).length;
  const allDone = doneCount === VERIFICATION_TEMPLATE.items.length;
  let kind: VerificationKind = "partial";
  if (raw.status === "complete" && allDone)
    kind = updatedDate && checkedAt && updatedDate > checkedAt ? "stale" : "complete";
  return { kind, checkedAt, doneCount, items, sources, note, updatedDate };
}
/** 查核狀態篩選值：complete 已完成／partial 待補（含資料已更新待複查）／
 *  unchecked 尚未查核。首頁查核多選與標籤共用同一判定。 */
export function verificationFilterValue(
  info: ProjInfo,
  updatedAt?: string | null,
): "complete" | "partial" | "unchecked" {
  const kind = verificationStateOf(info, updatedAt).kind;
  return kind === "complete"
    ? "complete"
    : kind === "none"
      ? "unchecked"
      : "partial";
}
/** 來源狀態白話標籤：limited 依來源名稱顯示「○○未完整
 *  讀取」，意思是該來源這次沒讀完整、資料以其他來源補齊
 *  並交叉查證，不用難懂的舊說法。 */
export function verificationSourceStateLabel(
  shortName: string,
  state: VerificationSourceState,
): string {
  return state === "verified"
    ? "已查核"
    : state === "limited"
      ? `${shortName}未完整讀取`
      : "待查核";
}
export function VerificationTag({
  name,
  info,
  updatedAt,
  variant = "tag",
}: {
  name: string;
  info: ProjInfo;
  updatedAt?: string | null;
  /** tag＝膠囊標籤（社區卡）；menuItem＝社區頁右上 … 選單項
   *  （查核膠囊在選單內點看明細；
   *  明細 dialog 疊在選單上方，關明細後選單還在）。 */
  variant?: "tag" | "menuItem";
}) {
  const state = verificationStateOf(info, updatedAt);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean }>({
    left: 16,
    top: 0,
    above: false,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  /* 捲動隔離：明細開著鎖背景（與 …選單巢狀計數）。 */
  useScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open ]);
  const total = VERIFICATION_TEMPLATE.items.length;
  const shortDate = state.checkedAt
    ? `${Number(state.checkedAt.slice(5, 7))}/${Number(state.checkedAt.slice(8, 10))}`
    : "";
  const label =
    state.kind === "complete"
      ? `✓ 資料查核完成${shortDate ? ` ${shortDate}` : ""}`
      : state.kind === "stale"
        ? "資料已更新待複查"
        : state.kind === "partial"
          ? `查核待補 ${state.doneCount}/${total}`
          : "尚未查核";
  const style =
    state.kind === "complete"
      ? { background: "var(--accent)", color: "#fff" }
      : state.kind === "partial" || state.kind === "stale"
        ? { background: "var(--yellow-bg)", color: "var(--yellow-tag)" }
        : { background: "var(--gray-bg)", color: "var(--gray-tag)" };
  const toggle = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const width = Math.min(336, window.innerWidth - 32);
      const left = Math.min(
        Math.max(16, rect.left),
        Math.max(16, window.innerWidth - width - 16),
      );
      const belowSpace = window.innerHeight - rect.bottom;
      const above = belowSpace < 360 && rect.top > belowSpace;
      setPos({ left, top: above ? rect.top - 6 : rect.bottom + 6, above });
    }
    setOpen((v) => !v);
  };
  const statusLine =
    state.kind === "complete"
      ? `七項全完成${state.checkedAt ? `・查核日期 ${state.checkedAt}` : ""}`
      : state.kind === "stale"
        ? `上次查核 ${state.checkedAt} 已完成，資料 ${state.updatedDate} 又有更新，需複查`
        : state.kind === "partial"
          ? `已完成 ${state.doneCount}/${total} 項${state.checkedAt ? `・查核日期 ${state.checkedAt}` : ""}`
          : "尚未逐項查核";
  return (
    <>
      {variant === "menuItem" ? (
        <button
          ref={btnRef}
          type="button"
          role="menuitem"
          aria-label={`${name}資料查核狀態：${label}，點按看查核明細`}
          aria-expanded={open}
          onClick={toggle}
          className="pressable flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
        >
          <span className="flex w-6 shrink-0 items-center justify-center">
            <span
              aria-hidden
              className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold"
              style={style}
            >
              {state.kind === "complete" ? "✓" : state.kind === "none" ? "○" : "!"}
            </span>
          </span>
          <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">
            {label}
          </span>
          <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">
            查核明細 <ChevronIcon dir="right" />
          </span>
        </button>
      ) : (
        <button
          ref={btnRef}
          type="button"
          aria-label={`${name}資料查核狀態：${label}，點按看查核明細`}
          aria-expanded={open}
          onClick={toggle}
          className="pressable min-h-0 shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
          style={style}
        >
          {label}
          <span aria-hidden className="ml-1 opacity-80">
            ⓘ
          </span>
        </button>
      )}
      {open &&
        createPortal(
          <>
            <div
              aria-hidden
              data-export-exclude=""
              className="fixed inset-0 z-[84] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
              onClick={() => setOpen(false)}
            />
            <div
              role="dialog"
              aria-label={`${name}資料查核明細`}
              data-export-exclude=""
              data-floating-panel=""
              className="glass-dialog pop-enter fixed z-[85] flex w-[min(21rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl p-3.5 text-left"
              style={{
                left: pos.left,
                top: pos.top,
                transform: pos.above ? "translateY(-100%)" : undefined,
                // 面板不超出畫面：高度以標籤到畫面邊緣的空間為上限，
                // 內容太長面板內捲動（note 在下方捲得到）。
                maxHeight: pos.above
                  ? `min(70dvh, calc(${pos.top}px - 16px))`
                  : `min(70dvh, calc(100dvh - ${pos.top}px - 16px))`,
              }}
            >
              <div className="flex shrink-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold">資料查核明細</p>
                  <p className="tnum mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                    {name}・{verificationSourceEntries(state.sources)
                      .map((s) => s.shortName)
                      .join("／")}
                    <br />
                    {statusLine}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="關閉資料查核明細"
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
              <p className="mt-3 text-xs font-bold text-[var(--dim)]">查核項目</p>
              <ul className="mt-1.5 space-y-1.5">
                {VERIFICATION_TEMPLATE.items.map((it) => {
                  const done = state.items[it.key] === true;
                  return (
                    <li key={it.key} className="flex items-center gap-2 text-sm">
                      <span
                        aria-hidden
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                        style={
                          done
                            ? { background: "var(--accent)", color: "#fff" }
                            : {
                                background: "var(--gray-bg)",
                                color: "var(--gray-tag)",
                              }
                        }
                      >
                        {done ? "✓" : "○"}
                      </span>
                      <span className={done ? "" : "text-[var(--dim)]"}>
                        {it.label}
                      </span>
                      <span
                        className="ml-auto shrink-0 text-xs font-semibold"
                        style={{
                          color: done ? "var(--success)" : "var(--yellow-tag)",
                        }}
                      >
                        {done ? "已查核" : "待補"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3.5 text-xs font-bold text-[var(--dim)]">來源</p>
              <ul className="mt-1.5 space-y-1.5">
                {verificationSourceEntries(state.sources).map((s) => {
                  const st = s.state;
                  return (
                    <li key={s.key} className="flex items-center gap-2 text-sm">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          background:
                            st === "verified"
                              ? "var(--success)"
                              : st === "limited"
                                ? "var(--orange)"
                                : "var(--gray-tag)",
                        }}
                      />
                      <span>{s.label}</span>
                      <span className="ml-auto shrink-0 text-xs font-semibold text-[var(--dim)]">
                        {verificationSourceStateLabel(s.shortName, st)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {verificationSourceEntries(state.sources).some(
                (s) => s.state === "limited",
              ) && (
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--dim)]">
                  「未完整讀取」是該來源這次沒讀完整（例如被網站擋下、
                  只看到彙總數字），資料已用其他來源補齊並交叉查證。
                </p>
              )}
              {state.note && (
                <>
                  <p className="mt-3.5 text-xs font-bold text-[var(--dim)]">
                    查核摘要與待查證項
                  </p>
                  <div className="mt-1 whitespace-pre-line text-[13px] leading-relaxed">
                    <CollapsibleText text={state.note} />
                  </div>
                </>
              )}
              {state.kind === "none" && (
                <p className="mt-3.5 text-[13px] leading-relaxed text-[var(--dim)]">
                  七項全查完後顯示藍色「資料查核完成」標籤；之後社區有問題時，
                  已查核項目不用重新檢查，只看待補與資料更新部分。
                </p>
              )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

/* ---------- 動作按鈕進度（小工具設計 Skill 第九、十節） ----------
   圓形按鈕進度繞按鈕一圈（環形）、長方形按鈕底部跑進度條；
   一律從 0 開始，進行中緩慢流動（單一步驟不知道幾成，不假裝百分比），
   真正完成後先快速補滿 100%，才跳 toast（toast 底進度條跑滿才消失）。
   查證中（更新要求已送出、等 Muse 查證匯入）顯示橘色流動進度環。
   執行中可停止：pending/checking 時按鈕
   變停止狀態（圓形停止圖示、長方形顯示停止），再按一次取消——
   進度凍結停止（stopping）、跳「已停止」toast、保留原資料不被
   半成品覆蓋，取消後不跳成功 toast。 */
