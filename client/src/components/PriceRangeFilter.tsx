import { useRef, useSyncExternalStore } from "react";
import type { TxPriceBounds, TxPriceRange } from "../types";
import { PRICE_EPS, priceRangeActiveFlags } from "../lib/tx";
import { SearchClearButton } from "./SearchClearButton";

export type PriceField = "totalMin" | "totalMax" | "unitMin" | "unitMax";
export type PriceRangeDraft = Record<PriceField, string>;
export interface PriceDraftStore {
  get: () => PriceRangeDraft | null;
  set: (draft: PriceRangeDraft | null) => void;
  subscribe: (listener: () => void) => () => void;
}
export function createPriceDraftStore(): PriceDraftStore {
  let value: PriceRangeDraft | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (draft) => {
      value = draft;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export const priceInputText = (v: number) =>
  String(Math.round(v * 100) / 100);
export function PriceRangeFilter({
  contextLabel,
  bounds,
  applied,
  draftStore,
  onApply,
  scopeLabel = "本社區",
  boundsNote,
}: {
  /** aria 前綴，區分同一頁多個實例（成交明細／銷售表／銷售表置頂／房價比較）。 */
  contextLabel: string;
  bounds: TxPriceBounds;
  applied: TxPriceRange | null;
  /** 共用的未套用草稿 store（明細三處 ProjectPage 持有、換社區
   *  重建；房價比較 PriceCompare 持有）。 */
  draftStore: PriceDraftStore;
  onApply: (range: TxPriceRange | null) => void;
  /** 預設極值範圍名稱（aria 與回預設值說明用）：明細／銷售表
   *  「本社區」，房價比較「目前範圍」。 */
  scopeLabel?: string;
  /** 預設極值口徑短註（不傳用明細版：不含特殊交易）。 */
  boundsNote?: string;
}) {
  const effective: Record<PriceField, number | null> = {
    totalMin: applied?.totalMin ?? bounds.totalMin,
    totalMax: applied?.totalMax ?? bounds.totalMax,
    unitMin: applied?.unitMin ?? bounds.unitMin,
    unitMax: applied?.unitMax ?? bounds.unitMax,
  };
  const draftOf = (eff: Record<PriceField, number | null>) =>
    ({
      totalMin: eff.totalMin == null ? "" : priceInputText(eff.totalMin),
      totalMax: eff.totalMax == null ? "" : priceInputText(eff.totalMax),
      unitMin: eff.unitMin == null ? "" : priceInputText(eff.unitMin),
      unitMax: eff.unitMax == null ? "" : priceInputText(eff.unitMax),
    }) as Record<PriceField, string>;
  /* 顯示值＝共用草稿（有人打過未套用）或套用值／預設極值；
     三處訂閱同一 store，任一處打字、套用、清除，其他處同幀跟上。 */
  const sharedDraft = useSyncExternalStore(
    draftStore.subscribe,
    draftStore.get,
    draftStore.get,
  );
  const draft = sharedDraft ?? draftOf(effective);
  const setDraftField = (field: PriceField, value: string) =>
    draftStore.set({ ...draft, [field]: value });

  const boundOf: Record<PriceField, number | null> = {
    totalMin: bounds.totalMin,
    totalMax: bounds.totalMax,
    unitMin: bounds.unitMin,
    unitMax: bounds.unitMax,
  };
  const parseField = (field: PriceField): number | null | "invalid" => {
    const raw = draft[field].trim().replace(/,/g, "");
    if (raw === "") return boundOf[field];
    if (!/^\d+(\.\d+)?$/.test(raw)) return "invalid";
    const n = Number(raw);
    return Number.isFinite(n) ? n : "invalid";
  };
  const parsed = {
    totalMin: parseField("totalMin"),
    totalMax: parseField("totalMax"),
    unitMin: parseField("unitMin"),
    unitMax: parseField("unitMax"),
  };
  const hasUnit = bounds.unitMin != null && bounds.unitMax != null;
  const invalid =
    parsed.totalMin === "invalid" ||
    parsed.totalMax === "invalid" ||
    (hasUnit && (parsed.unitMin === "invalid" || parsed.unitMax === "invalid"));
  const numOf = (v: number | null | "invalid"): number | null =>
    typeof v === "number" ? v : null;
  const orderInvalid =
    !invalid &&
    ((numOf(parsed.totalMin) != null &&
      numOf(parsed.totalMax) != null &&
      (numOf(parsed.totalMin) ?? 0) > (numOf(parsed.totalMax) ?? 0) + PRICE_EPS) ||
      (hasUnit &&
        numOf(parsed.unitMin) != null &&
        numOf(parsed.unitMax) != null &&
        (numOf(parsed.unitMin) ?? 0) > (numOf(parsed.unitMax) ?? 0) + PRICE_EPS));
  const dirty =
    !invalid &&
    (["totalMin", "totalMax", "unitMin", "unitMax"] as PriceField[]).some(
      (f) => {
        const p = parsed[f];
        const e = effective[f];
        if (p === "invalid") return false;
        if (p == null || e == null) return p !== e;
        return Math.abs(p - e) > PRICE_EPS;
      },
    );
  const flags = priceRangeActiveFlags(applied, bounds);
  const apply = () => {
    if (invalid || orderInvalid || !dirty) return;
    const stored = (field: PriceField): number | null => {
      const p = parsed[field];
      const b = boundOf[field];
      if (p == null || p === "invalid" || b == null) return null;
      return Math.abs(p - b) <= PRICE_EPS ? null : p;
    };
    const range: TxPriceRange = {
      totalMin: stored("totalMin"),
      totalMax: stored("totalMax"),
      unitMin: hasUnit ? stored("unitMin") : null,
      unitMax: hasUnit ? stored("unitMax") : null,
    };
    draftStore.set(null);
    onApply(
      range.totalMin == null &&
        range.totalMax == null &&
        range.unitMin == null &&
        range.unitMax == null
        ? null
        : range,
    );
  };
  const reset = () => {
    draftStore.set(null);
    onApply(null);
  };
  const rows = [
    {
      label: "總價",
      unit: "萬",
      minField: "totalMin" as PriceField,
      maxField: "totalMax" as PriceField,
      minAria: `${contextLabel}總價最低（萬），預設${scopeLabel}最低 ${priceInputText(bounds.totalMin)} 萬，不含特殊交易`,
      maxAria: `${contextLabel}總價最高（萬），預設${scopeLabel}最高 ${priceInputText(bounds.totalMax)} 萬，不含特殊交易`,
    },
    ...(hasUnit
      ? [
          {
            label: "單價",
            unit: "萬/坪",
            minField: "unitMin" as PriceField,
            maxField: "unitMax" as PriceField,
            minAria: `${contextLabel}單價最低（萬/坪），預設${scopeLabel}最低 ${priceInputText(bounds.unitMin ?? 0)} 萬/坪，不含特殊交易`,
            maxAria: `${contextLabel}單價最高（萬/坪），預設${scopeLabel}最高 ${priceInputText(bounds.unitMax ?? 0)} 萬/坪，不含特殊交易`,
          },
        ]
      : []),
  ];
  /* 數值欄清除叉叉（v1.29.3 使用者要求，套搜尋框同款規格）：
     最小／最大兩欄各自一顆、共用 SearchClearButton（灰圓白叉、
     觸控 40×40）；該欄有值才顯示，點按只清該欄（清空＝套用時
     回該端預設極值，placeholder 顯示預設值），另一欄與其他
     篩選不動、面板不關、焦點留該欄。input 右側 pr-10 留出
     叉叉寬度＋間距，數字置中於剩餘寬度、不鑽到叉叉底下
     （總價五位數、單價含小數在 390 寬仍完整可見）；type text
     無 iOS 原生清除鈕，不重複兩顆。 */
  const totalMinRef = useRef<HTMLInputElement | null>(null);
  const totalMaxRef = useRef<HTMLInputElement | null>(null);
  const unitMinRef = useRef<HTMLInputElement | null>(null);
  const unitMaxRef = useRef<HTMLInputElement | null>(null);
  const fieldRefs: Record<
    PriceField,
    { current: HTMLInputElement | null }
  > = {
    totalMin: totalMinRef,
    totalMax: totalMaxRef,
    unitMin: unitMinRef,
    unitMax: unitMaxRef,
  };
  const rangeField = (
    field: PriceField,
    ariaLabel: string,
    clearLabel: string,
  ) => (
    <span className="relative min-w-0 flex-1">
      <input
        ref={fieldRefs[field]}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        value={draft[field]}
        placeholder={priceInputText(boundOf[field] ?? 0)}
        onChange={(e) => setDraftField(field, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
          if (e.key === "Escape") draftStore.set(null);
        }}
        className="tnum h-9 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-2 pr-10 text-center text-[15px] font-semibold outline-none"
      />
      {draft[field] !== "" && (
        <SearchClearButton
          ariaLabel={clearLabel}
          onClear={() => setDraftField(field, "")}
          inputRef={fieldRefs[field]}
        />
      )}
    </span>
  );
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-1.5">
          {/* 標籤／單位收窄讓 input 加寬（v1.29.3 使用者追加：
              叉叉不可以擋到數字，單價含小數六字元也要完整可見） */}
          <span className="flex h-9 w-10 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
            {row.label}
          </span>
          {rangeField(
            row.minField,
            row.minAria,
            `${contextLabel}${row.label}清除最小值`,
          )}
          <span aria-hidden className="shrink-0 text-[var(--dim)]">
            –
          </span>
          {rangeField(
            row.maxField,
            row.maxAria,
            `${contextLabel}${row.label}清除最大值`,
          )}
          <span className="w-9 shrink-0 text-xs font-medium text-[var(--dim)]">
            {row.unit}
          </span>
        </div>
      ))}
      <p className="pl-10 text-xs leading-relaxed text-[var(--dim)]">
        {boundsNote ??
          "預設最低／最高不含特殊交易（僅車位、親友、店面等），可自行改值。"}
      </p>
      {(invalid || orderInvalid) && (
        <p className="pl-10 text-xs font-semibold" style={{ color: "var(--red)" }} role="alert">
          {invalid
            ? "請輸入數字（清空欄位＝回預設最低／最高值）。"
            : "最低值不可大於最高值，請調整後再套用。"}
        </p>
      )}
      {(dirty || flags.any) && (
        <div className="flex items-center justify-between gap-2 pl-10">
          <button
            type="button"
            aria-label={`${contextLabel}價格區間回預設值，清除總價與單價區間，回到${scopeLabel}最低與最高值`}
            onClick={reset}
            className="pressable h-9 rounded-full px-3 text-sm font-medium text-[var(--accent)]"
          >
            回預設值
          </button>
          <button
            type="button"
            disabled={!dirty || invalid || orderInvalid}
            aria-label={`套用${contextLabel}總價與單價區間過濾`}
            onClick={apply}
            className="pressable h-9 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            套用
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- PaginationBar（分頁外殼） ----------
   v1.34.0 換跨工具共用 Pagination（shared/Pagination.tsx 同步
   副本、禁止手改）：箭頭固定兩端、頁碼等寬平均填滿、按壓
   放大約 1.09 變淺轉半透明玻璃、放開提交跳頁、拖出／捲動
   取消、disabled 不觸發、內容層無外陰影。共用元件介面只有
   page／pageCount／onPage，筆數資訊（起–訖／共 N）與每頁
   筆數下拉（10／30／50／全部）照共用規格由呼叫端另列在
   分頁列上方——本外殼保留那一列＋barId 與 pointerdown 換頁
   錨點（usePaginationAnchor），五處呼叫（成交明細／版號
   歷程／生活機能／捷運步行清單／各棟門牌長清單）共用。 */
