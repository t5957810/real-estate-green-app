import { useState } from "react";
import type { CustomMonthRange } from "../types";
import { ChevronIcon } from "./GlyphIcons";

/** 自訂起訖年月面板（日期區間共用 template，v1.12.46 使用者定版
 *  截圖格式）：上方說明文字、起始／結束標籤、年下拉寬＋月下拉窄
 *  同排、底部左摘要區間右取消／套用（含起訖月整月），按套用才
 *  生效、取消不改目前條件；起始晚於結束（或超過 maxMonths 上限）
 *  不可套用並提示。獲利率轉手時間／房價比較成交時間／社區頁轉手
 *  （SellWindowRow）、銷售表成交年份自訂區間與社區頁成交單價走勢
 *  自訂區間共用同一支，調整只改這裡一處。
 *  bare＝已在玻璃區塊／面板內展開時不另加底（銷售表合併區塊內）。 */
export function CustomMonthRangePanel({
  label,
  noun,
  initial,
  draft: controlledDraft,
  onDraftChange,
  minYear,
  maxYear,
  bare = false,
  tabbable = true,
  maxMonths,
  note,
  applyAction,
  onCancel,
  onApply,
}: {
  /** 條件名（轉手時間／成交時間／成交年份），aria 與說明用。 */
  label: string;
  /** 說明用名詞（轉手／成交）。 */
  noun: string;
  /** 開啟時草稿起始值（目前自訂區間或預設區間）。 */
  initial: CustomMonthRange;
  /** 受控草稿（v1.12.53 銷售表上方控制組與置頂面板共用同一份）：
   *  傳入時草稿由外層持有，任一處改年月另一處即時跟上，未套用
   *  的草稿捲上捲下都不消失；未傳維持面板內部草稿（其他呼叫處）。 */
  draft?: CustomMonthRange;
  onDraftChange?: (draft: CustomMonthRange) => void;
  /** 年份選項範圍（銷售表依資料年份傳入）；未傳預設 2000 年到明年。 */
  minYear?: number;
  maxYear?: number;
  bare?: boolean;
  /** 收合動畫中常駐掛載時傳 false，select 與按鈕退出 tab 順序。 */
  tabbable?: boolean;
  /** 區間最長月數上限（成交單價走勢 240 個月）；未傳不限。 */
  maxMonths?: number;
  /** 說明第二行（未傳預設日期只到年月者以該月 15 日計）。 */
  note?: string;
  /** 套用鈕 aria 後綴（銷售表為淡化區間外格子）；未傳依 noun 篩選。 */
  applyAction?: string;
  onCancel: () => void;
  onApply: (range: CustomMonthRange) => void;
}) {
  const [internalDraft, setInternalDraft] = useState<CustomMonthRange>(initial);
  const draft = controlledDraft ?? internalDraft;
  const setDraft = (next: CustomMonthRange) => {
    if (onDraftChange) onDraftChange(next);
    else setInternalDraft(next);
  };
  const draftMonths =
    draft.toYear * 12 + draft.toMonth - (draft.fromYear * 12 + draft.fromMonth) + 1;
  const orderValid = draftMonths >= 1;
  const tooLong = maxMonths != null && draftMonths > maxMonths;
  const draftValid = orderValid && !tooLong;
  /* 年份選項：傳入範圍（或 2000 年到明年），目前值或草稿年份在
     範圍外也併入，不讓已選年份從選項消失；新到舊排列。 */
  const now = new Date();
  const hiYear = Math.max(
    maxYear ?? now.getFullYear() + 1,
    draft.fromYear,
    draft.toYear,
    initial.toYear,
  );
  const loYear = Math.min(
    minYear ?? 2000,
    draft.fromYear,
    draft.toYear,
    initial.fromYear,
  );
  const years: number[] = [];
  for (let y = hiYear; y >= loYear; y--) years.push(y);
  const monthSelect = (
    aria: string,
    year: number,
    month: number,
    onPick: (year: number, month: number) => void,
  ) => (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className="relative min-w-0 flex-1">
        <select
          tabIndex={tabbable ? 0 : -1}
          aria-label={`${aria}年份`}
          value={year}
          onChange={(e) => onPick(Number(e.target.value), month)}
          className="tnum h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-7 text-sm font-semibold text-[var(--text)] outline-none"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}年
            </option>
          ))}
        </select>
        <span
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
        >
          <ChevronIcon dir="down" />
        </span>
      </span>
      <span className="relative w-[5.25rem] shrink-0">
        <select
          tabIndex={tabbable ? 0 : -1}
          aria-label={`${aria}月份`}
          value={month}
          onChange={(e) => onPick(year, Number(e.target.value))}
          className="tnum h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-7 text-sm font-semibold text-[var(--text)] outline-none"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((mo) => (
            <option key={mo} value={mo}>
              {mo}月
            </option>
          ))}
        </select>
        <span
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
        >
          <ChevronIcon dir="down" />
        </span>
      </span>
    </span>
  );
  return (
    <div
      className={bare ? "" : "glass-panel pop-enter rounded-2xl p-3"}
      role="group"
      aria-label={`${label}自訂區間：選擇起始與結束年月`}
    >
      <p className="prose-left text-xs leading-relaxed text-[var(--dim)]">
        <span className="block">
          選{noun}日期的起始與結束年月，含起始月與結束月整月。
        </span>
        <span className="block">{note ?? "日期只到年月者以該月 15 日計。"}</span>
      </p>
      <div className="mt-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="w-10 shrink-0 text-xs font-semibold text-[var(--dim)]">
            起始
          </span>
          {monthSelect(
            `${label}自訂區間起始`,
            draft.fromYear,
            draft.fromMonth,
            (y, mo) => setDraft({ ...draft, fromYear: y, fromMonth: mo }),
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="w-10 shrink-0 text-xs font-semibold text-[var(--dim)]">
            結束
          </span>
          {monthSelect(
            `${label}自訂區間結束`,
            draft.toYear,
            draft.toMonth,
            (y, mo) => setDraft({ ...draft, toYear: y, toMonth: mo }),
          )}
        </div>
      </div>
      {!draftValid && (
        <p
          className="mt-2 text-xs font-semibold"
          style={{ color: "var(--red)" }}
          role="alert"
        >
          {!orderValid
            ? "起始年月不可晚於結束年月，請調整後再套用。"
            : `區間最長 ${
                maxMonths != null && maxMonths % 12 === 0
                  ? `${maxMonths / 12} 年（${maxMonths} 個月）`
                  : `${maxMonths} 個月`
              }，請縮短後再套用。`}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="tnum min-w-0 text-xs font-semibold text-[var(--dim)]">
          {orderValid
            ? `${draft.fromYear}年${draft.fromMonth}月 – ${draft.toYear}年${draft.toMonth}月`
            : ""}
        </span>
        <span className="flex shrink-0 gap-1.5">
          <button
            type="button"
            tabIndex={tabbable ? 0 : -1}
            aria-label={`取消自訂區間選擇，不改目前${label}條件`}
            onClick={onCancel}
            className="pressable h-10 rounded-full bg-[var(--surface2)] px-4 text-sm font-bold text-[var(--text)]"
          >
            取消
          </button>
          <button
            type="button"
            tabIndex={tabbable ? 0 : -1}
            disabled={!draftValid}
            aria-label={`套用自訂區間 ${draft.fromYear}年${draft.fromMonth}月到${draft.toYear}年${draft.toMonth}月，${applyAction ?? `篩選${noun === "轉手" ? "轉手組" : "成交"}`}`}
            onClick={() => onApply(draft)}
            className="pressable h-10 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            套用
          </button>
        </span>
      </div>
    </div>
  );
}

/** 時間區間選擇列（獲利率轉手時間／房價比較成交時間／社區頁轉手卡
 *  共用同一支，v1.12.33）：全部／近1／2／3年常用選項＋「自訂」，
 *  點自訂展開起訖年月面板（CustomMonthRangePanel，與銷售表成交
 *  年份自訂區間共用），按套用才生效、取消不改目前條件；選定後
 *  分段列下方顯示自訂區間摘要膠囊，點摘要可再修改。瀏覽選擇不跳
 *  toast，局部更新保留捲動。 */
