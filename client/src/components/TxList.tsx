import { changePctText, fmt, fmtInt, rocToAd, tradeSortValue } from "../lib/format";
import { readViewState, updateViewState } from "../lib/prefs";
import { pageScroller, usePanelFit, useScrollLock } from "../lib/scroll";
import { SORT_OPTIONS, SPECIAL_STRIPES, UNIT_PRICE_BASIS_LABEL, buildHistory, buildingTabLabel, dateSelectionPrefsPatch, doorplateOf, groupLabel, hasParking, historyChange, isNoParking, isSpecial, kingRankText, matchesDateSelectionTx, matchesTxPriceRange, middleSpecialNoteByTxId, parkingTypeLabel, pingSplit, priceRangeActiveFlags, roomType, sortLabel, specialLabel, txPriceBounds, txUnitKey, unitPriceBasis, unitPriceBasisCounts, unitPriceBasisCountsText, unitPriceLabel, unitText } from "../lib/tx";
import { Checkbox } from "../shared/Checkbox";
import { MultiSortPanel } from "../shared/MultiSortPanel";
import { type BuildingStructure, type Cell, type CompareKingBasis, type CustomMonthRange, type Prefs, type SortKey, type SortRule, type Tx, type TxPriceRange } from "../types";
import { SelectedOverlay } from "./DetailSheet";
import { ExcludeSpecialToggle } from "./ExcludeSpecialToggle";
import { DateSelectionRow } from "./Matrix";
import { PaginationBar, usePaginationAnchor } from "./PaginationBar";
import { type PriceDraftStore, PriceRangeFilter } from "./PriceRangeFilter";
import { SearchClearButton } from "./SearchClearButton";
import { CrownIcon, HistoryChangeBadge, KingRowBadge, MiddleSpecialChip, ResaleBadge, UnitLabel } from "./TxBadges";
import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/** 成交明細車位獨立一行文字：每列同位置標示，無車位／未公開也照樣一行。 */
export function parkingLineText(t: Tx): string {
  if (isNoParking(t)) return "車位：無";
  const type = t.parkingType?.trim();
  const parts = [
    type && type !== "無" && type !== "無車位" ? type : "",
    t.parkingPriceWan != null && t.parkingPriceWan > 0
      ? `${fmtInt(t.parkingPriceWan)} 萬`
      : hasParking(t)
        ? "價格未公開"
        : "",
  ].filter(Boolean);
  return parts.length > 0 ? `車位：${parts.join("・")}` : "車位：未公開";
}

/* ---------- 坪數拆分呈現（總坪數／房屋坪／車位坪） ----------
 * 總坪數最重要：藍底深藍粗體膠囊；房屋坪草地淺綠、車位坪橘黃，各帶色點區分，
 * 不是純文字。數字絕不截斷省略：膠囊不縮、空間不夠整組換行。
 * 資料誠實：OOO／XX 有提車位/車位價/車位坪時以他們為主
 * 並標來源；明細外層不顯示車位來源徽章與並列值，來源只在
 * dialog 顯示。只有總坪沒車位坪就不推算房屋坪；各來源都
 * 沒有車位值維持未公開，待查證補抓。
 * 無車位顯示「無車位」；車位資訊全缺顯示「車位未公開」。 */
export function pingAriaText(t: Tx): string {
  // 明細外層不顯示車位來源：aria 同步不唸來源與並列值，
  // dialog 內保留。
  const { noParking, hasSplit, showHouse } = pingSplit(t);
  const parts = [
    t.areaPing != null ? `總坪數 ${fmt(t.areaPing)} 坪` : "總坪數未顯示",
    showHouse ? `房屋坪 ${fmt(t.housePing)} 坪` : "",
    noParking
      ? "無車位"
      : hasSplit
        ? `車位坪 ${fmt(t.parkingPing)} 坪${parkingTypeLabel(t) ? ` ${parkingTypeLabel(t)}` : ""}${
            t.parkingPriceWan != null && t.parkingPriceWan > 0
              ? ` ${fmtInt(t.parkingPriceWan)} 萬`
              : " 價格未公開"
          }`
        : hasParking(t)
          ? `${parkingLineText(t)}，車位坪數未公開`
          : "車位未公開",
  ].filter(Boolean);
  return parts.join("，");
}

export function PingChips({ t, size = "sm" }: { t: Tx; size?: "sm" | "md" }) {
  // 成交明細外層不顯示車位來源徽章與並列值，點開 dialog
  // 才看車位來源。
  const { noParking, hasSplit, showHouse } = pingSplit(t);
  /* 坪數數字不用標籤底色：只用文字顏色區分
     （總坪數藍、房屋坪深綠、車位橘），無底色膠囊，「估」徽章維持
     底色。dialog 兩欄版式（DetailFields）同樣只上文字色。
     md 為放大版字體 15px；sm（成交明細列）12px。 */
  const text = size === "md" ? "text-[15px] leading-5" : "text-xs leading-4";
  // 片段寬度不超過容器、內部可換行（型態/價格/拆分估算換下一行），
  // 每個數字片段本身不拆不截斷，320px 下也不溢出壓到右側價格。
  const chip = `tnum inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-0.5 ${text}`;
  const seg = "whitespace-nowrap";
  const dot = (color: string) => (
    <span
      aria-hidden
      className={`export-badge ${size === "md" ? "h-2 w-2" : "h-1.5 w-1.5"} shrink-0 rounded-full`}
      style={{ background: color }}
    />
  );
  return (
    <span className={`flex flex-wrap items-center ${size === "md" ? "gap-x-4 gap-y-1" : "gap-x-3 gap-y-1"}`}>
      {t.areaPing != null ? (
        <span
          className={`${chip} font-extrabold`}
          style={{ color: "var(--total-ping-text)" }}
        >
          <span className={seg}>總坪數 {fmt(t.areaPing)}坪</span>
        </span>
      ) : (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>總坪數未顯示</span>
        </span>
      )}
      {showHouse && (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--grass-text)" }}
        >
          {dot("var(--grass-text)")}
          <span className={seg}>
            房屋坪 {fmt(t.housePing)}坪
          </span>
        </span>
      )}
      {noParking ? (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>無車位</span>
        </span>
      ) : hasSplit ? (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--orange)" }}
        >
          {dot("var(--orange)")}
          <span className={seg}>
            車位坪 {fmt(t.parkingPing)}坪
          </span>
          {parkingTypeLabel(t) ? <span className={seg}>・{parkingTypeLabel(t)}</span> : null}
          <span className={seg}>
            {t.parkingPriceWan != null && t.parkingPriceWan > 0 ? (
              <>
                ・{fmtInt(t.parkingPriceWan)}萬
              </>
            ) : (
              <>
                ・價格未公開
              </>
            )}
          </span>
        </span>
      ) : hasParking(t) ? (
        <span
          className={`${chip} font-semibold`}
          style={{ color: "var(--orange)" }}
        >
          {dot("var(--orange)")}
          <span className={seg}>車位{parkingTypeLabel(t) ? ` ${parkingTypeLabel(t)}` : ""}</span>
          <span className={seg}>
            {t.parkingPriceWan != null && t.parkingPriceWan > 0 ? (
              <>
                ・{fmtInt(t.parkingPriceWan)}萬
              </>
            ) : (
              "・價格未公開"
            )}
          </span>
          <span className={seg}>・坪數未公開</span>
        </span>
      ) : (
        <span className={chip} style={{ color: "var(--gray-tag)" }}>
          <span className={seg}>車位未公開</span>
        </span>
      )}
    </span>
  );
}

/* ---------- Multi-select filter ---------- */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: string; count: number }[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  /* 捲動隔離（v1.29.4）：展開鎖背景、清單自捲、放不下往上開。 */
  useScrollLock(open);
  const panelFit = usePanelFit(open, panelRef);
  const allChecked = options.length > 0 && options.every((o) => selected.includes(o.value));
  const someChecked = selected.length > 0 && !allChecked;
  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter((s) => s !== v) : [...selected, v]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${label}過濾${selected.length ? `，已選 ${selected.length} 項` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="pressable flex h-9 items-center gap-1 rounded-full bg-[var(--surface2)] px-3 text-sm font-medium text-[var(--text)]"
      >
        {label}
        {selected.length > 0 && (
          <span className="tnum rounded-full bg-[var(--accent)] px-1.5 text-xs font-semibold text-white">
            {selected.length}
          </span>
        )}
        <span aria-hidden className="text-xs text-[var(--dim)]"><ChevronIcon dir="down" /></span>
      </button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-[70] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
            aria-hidden
            onClick={() => setOpen(false)}
          />
          <div
            ref={panelRef}
            data-floating-panel=""
            style={panelFit}
            className="glass-panel pop-enter absolute left-0 top-11 z-[80] flex max-h-[min(70dvh,34rem)] w-56 flex-col rounded-2xl p-2"
            role="group"
            aria-label={`${label}選項`}
          >
            <label className="flex h-10 shrink-0 cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm font-medium hover:bg-transparent active:bg-transparent">
              <Checkbox
                label={`${label}全選（共 ${options.length} 項）`}
                checked={allChecked ? true : someChecked ? "half" : false}
                onToggle={() =>
                  onChange(allChecked ? [] : options.map((o) => o.value))
                }
              />
              全選
              <span className="tnum ml-auto text-xs text-[var(--dim)]">
                {options.length} 項
              </span>
            </label>
            <div className="mx-2 shrink-0 border-t border-[var(--border)]" />
            <div
              data-floating-scroll=""
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
            {options.map((o) => (
              <label
                key={o.value}
                className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm hover:bg-transparent active:bg-transparent"
              >
                <Checkbox
                  label={`${label} ${o.value}`}
                  checked={selected.includes(o.value)}
                  onToggle={() => toggle(o.value)}
                />
                <span className="truncate">{o.value}</span>
                <span className="tnum ml-auto text-xs text-[var(--dim)]">
                  {o.count} 筆
                </span>
              </label>
            ))}
            </div>
            <div className="mt-1 flex shrink-0 gap-2 px-1 pb-1">
              <button
                type="button"
                aria-label={`清除${label}過濾`}
                onClick={() => onChange([])}
                className="pressable h-9 flex-1 rounded-full bg-[var(--surface2)] text-sm font-medium"
              >
                清除
              </button>
              <button
                type="button"
                aria-label={`完成${label}過濾`}
                onClick={() => setOpen(false)}
                className="pressable h-9 flex-1 rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
              >
                完成
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- 總價／單價區間過濾（共用 template，v1.12.52） ----------
   成交明細過濾區、銷售表控制組、銷售表置頂面板、房價比較
   過濾區（v1.31.0）共用同一支；明細／銷售表狀態同存
   prefs.txPriceRanges[slug]，一處套用三處同步，房價比較
   存獨立偏好一份、預設極值範圍文字以 scopeLabel 參數化。
   輸入框預填該社區最低／最高值，可自行輸入調整；改了按「套用」
   （或 Enter）才生效，輸入途中不即時濾掉明細；清空欄位＝回該端
   預設極值；「回預設值」清除區間回到最低／最高。最低大於最高
   或非數字時提示且不可套用。
   未套用草稿也共用同一份（v1.12.53 使用者要求銷售表上方選項與
   往下滑置頂面板裡的值相同同步）：舊版每實例一份草稿，上方打了
   沒套用、捲下去開置頂面板看到的是舊套用值，置頂打了關掉面板
   草稿直接消失，另一處套用後先打過的那處還留著舊字不跟上。
   草稿改放 ProjectPage 的 PriceDraftStore 三處訂閱同一份，任一
   處打字其他處即時跟上；用外部 store 而非提升 state，打字只
   重繪三處輸入框、不整頁重繪不 lag。草稿 null＝跟隨套用值／
   預設極值，套用／回預設值／Esc／清除全部清回 null。 */
/* ---------- 多條件排序拖曳共用 template（v1.12.48 使用者要求，
   v1.12.49 修拖曳 lag） ----------
   明細排序面板（直向列）與比較表條件列（橫向膠囊換行）共用同一支：
   拖曳把手（明細列標籤區也可拖）直接調整優先順序，移除上下箭頭
   按鈕。Pointer events＋touch-action none，觸控拖曳不捲頁。
   流暢關鍵（v1.12.49）：拖曳中完全不走 React state、不 onChange
   ——不重排明細、不存偏好、不整頁重繪。按下時快照各條件槽位，
   pointermove 只記最新座標、requestAnimationFrame 每幀一次直接改
   DOM transform：被拖列 translate3d 貼手指（will-change、無
   transition），其他條件以 180ms transition 滑到預覽槽位（依快照
   尺寸模擬直向／換行排版），序號徽章文字直接改 DOM 預覽。
   放開才 onChange 一次套用排序＋存偏好；取消（pointercancel）
   清 transform 與序號還原、不套用。鍵盤聚焦把手後方向鍵／
   Home／End 仍即時移動（無障礙，不顯示箭頭按鈕）。 */
export type DragSlot = { key: string; left: number; top: number; width: number; height: number };
export type DragSession = {
  key: string;
  pointerId: number;
  startX: number;
  startY: number;
  /** 按下時快照：各條件相對容器左上的槽位與尺寸，拖曳中不量測。 */
  slots: DragSlot[];
  containerWidth: number;
  wrapX: number;
  gapX: number;
  gapY: number;
  /** 預覽序位（被拖條件在預覽順序中的位置）。 */
  target: number;
  raf: number;
  pendingX: number;
  pendingY: number;
};
export function useDragReorder<T extends { key: string }>(
  items: T[],
  onChange: (next: T[]) => void,
  mode: "vertical" | "wrap",
) {
  const itemEls = useRef(new Map<string, HTMLElement>());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  /* dragKey 只在按下／放開各 set 一次切換被拖列陰影樣式，
     拖曳過程的位移全走 DOM transform、不觸發重繪。 */
  const [dragKey, setDragKey] = useState<string | null>(null);
  const sessionRef = useRef<DragSession | null>(null);

  const registerItem = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) itemEls.current.set(key, el);
      else itemEls.current.delete(key);
    },
    [],
  );

  const reorderTo = useCallback((key: string, target: number) => {
    const list = itemsRef.current;
    const from = list.findIndex((it) => it.key === key);
    if (from < 0) return;
    const to = Math.max(0, Math.min(list.length - 1, target));
    if (to === from) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    if (!item) return;
    next.splice(to, 0, item);
    onChangeRef.current(next);
  }, []);

  /** 清掉拖曳期間所有 DOM 直改（transform／transition／序號），
   *  回到 React 渲染的真實排版；放開套用與取消共用。 */
  const clearDragDom = useCallback(() => {
    for (const [key, el] of itemEls.current) {
      el.style.transform = "";
      el.style.transition = "";
      el.style.willChange = "";
      const badge = el.querySelector<HTMLElement>("[data-sort-order-badge]");
      const idx = itemsRef.current.findIndex((it) => it.key === key);
      if (badge && idx >= 0) badge.textContent = String(idx + 1);
    }
  }, []);

  /** 依預覽順序模擬槽位：直向逐列往下、膠囊換行逐顆排，
   *  其他條件 transform 到預覽槽位、序號同步預覽（純 DOM）。 */
  const applyPreview = useCallback(
    (s: DragSession) => {
      const order = s.slots.map((slot) => slot.key);
      const from = order.indexOf(s.key);
      order.splice(from, 1);
      order.splice(s.target, 0, s.key);
      const slotOf = new Map(s.slots.map((slot) => [slot.key, slot]));
      const first = s.slots[0];
      if (!first) return;
      const wrapX = s.wrapX;
      let x = first.left;
      let y = first.top;
      let rowHeight = 0;
      order.forEach((key, i) => {
        const slot = slotOf.get(key);
        const el = itemEls.current.get(key);
        if (!slot || !el) return;
        if (mode === "wrap" && x > wrapX && x + slot.width > s.containerWidth + 0.5) {
          x = wrapX;
          y += rowHeight + s.gapY;
          rowHeight = 0;
        }
        if (key !== s.key) {
          el.style.transform = `translate3d(${x - slot.left}px, ${y - slot.top}px, 0)`;
        }
        const badge = el.querySelector<HTMLElement>("[data-sort-order-badge]");
        if (badge) badge.textContent = String(i + 1);
        if (mode === "vertical") {
          y += slot.height + s.gapY;
        } else {
          x += slot.width + s.gapX;
          rowHeight = Math.max(rowHeight, slot.height);
        }
      });
    },
    [mode],
  );

  /** 每幀一次：被拖列貼手指＋序位變了才更新預覽槽位。
   *  目標序位以被拖列中心對快照槽位判斷，不量測 DOM。 */
  const flushFrame = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    s.raf = 0;
    const el = itemEls.current.get(s.key);
    const slot = s.slots.find((sl) => sl.key === s.key);
    if (!el || !slot) return;
    const dx = s.pendingX - s.startX;
    const dy = s.pendingY - s.startY;
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    const cx = slot.left + slot.width / 2 + dx;
    const cy = slot.top + slot.height / 2 + dy;
    let target = 0;
    for (const other of s.slots) {
      if (other.key === s.key) continue;
      const before =
        mode === "vertical"
          ? other.top + other.height / 2 < cy
          : cy >= other.top + other.height ||
            (cy > other.top && other.left + other.width / 2 < cx);
      if (before) target += 1;
    }
    if (target !== s.target) {
      s.target = target;
      applyPreview(s);
    }
  }, [applyPreview, mode]);

  const endDrag = useCallback(
    (apply: boolean) => {
      const s = sessionRef.current;
      if (!s) return;
      sessionRef.current = null;
      if (s.raf) cancelAnimationFrame(s.raf);
      clearDragDom();
      setDragKey(null);
      /* 放開才套用一次：排序重排＋存偏好只發生這一次。 */
      if (apply) reorderTo(s.key, s.target);
    },
    [clearDragDom, reorderTo],
  );

  const pointerProps = (key: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (itemsRef.current.length < 2 || sessionRef.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const el = itemEls.current.get(key);
      const parent = el?.parentElement;
      if (!el || !parent) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      /* 按下時一次快照槽位（相對容器），拖曳中不再量測。 */
      const parentRect = parent.getBoundingClientRect();
      const slots: DragSlot[] = [];
      for (const it of itemsRef.current) {
        const itemEl = itemEls.current.get(it.key);
        if (!itemEl) return;
        const r = itemEl.getBoundingClientRect();
        slots.push({
          key: it.key,
          left: r.left - parentRect.left,
          top: r.top - parentRect.top,
          width: r.width,
          height: r.height,
        });
      }
      const first = slots[0];
      const second = slots[1];
      const parentStyle = getComputedStyle(parent);
      const gapX = parseFloat(parentStyle.columnGap) || 6;
      const gapY =
        mode === "vertical" && first && second
          ? Math.max(0, second.top - (first.top + first.height))
          : parseFloat(parentStyle.rowGap) || 6;
      const session: DragSession = {
        key,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        slots,
        containerWidth: parentRect.width,
        wrapX: parseFloat(parentStyle.paddingLeft) || 0,
        gapX,
        gapY,
        target: slots.findIndex((slot) => slot.key === key),
        raf: 0,
        pendingX: e.clientX,
        pendingY: e.clientY,
      };
      sessionRef.current = session;
      for (const [k, itemEl] of itemEls.current) {
        if (k === key) {
          itemEl.style.willChange = "transform";
          itemEl.style.transition = "none";
        } else {
          itemEl.style.transition =
            "transform 180ms cubic-bezier(0.32, 0.72, 0.24, 1)";
        }
      }
      setDragKey(key);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.key !== key || s.pointerId !== e.pointerId) return;
      e.preventDefault();
      s.pendingX = e.clientX;
      s.pendingY = e.clientY;
      if (!s.raf) s.raf = requestAnimationFrame(flushFrame);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.pointerId !== e.pointerId) return;
      /* 放開座標先套進預覽序位，避免快速甩放漏掉最後一段。 */
      s.pendingX = e.clientX;
      s.pendingY = e.clientY;
      flushFrame();
      endDrag(true);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      const s = sessionRef.current;
      if (!s || s.pointerId !== e.pointerId) return;
      endDrag(false);
    },
  });

  const handleProps = (key: string, label: string, index: number) => ({
    ...pointerProps(key),
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      const delta =
        e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : e.key === "ArrowDown" || e.key === "ArrowRight"
            ? 1
            : 0;
      if (delta !== 0) {
        e.preventDefault();
        reorderTo(key, index + delta);
      } else if (e.key === "Home") {
        e.preventDefault();
        reorderTo(key, 0);
      } else if (e.key === "End") {
        e.preventDefault();
        reorderTo(key, itemsRef.current.length - 1);
      }
    },
    "aria-label": `拖曳調整${label}優先順序，目前第 ${index + 1} 優先，共 ${items.length} 條條件`,
    title: "拖曳調整優先順序",
  });

  /* transform 由拖曳 DOM 直改，React style 只管層級；
     不把 transform 放進 style 物件，重繪不會洗掉跟手位移。 */
  const itemStyle = (key: string): CSSProperties | undefined =>
    dragKey === key ? { position: "relative", zIndex: 30 } : undefined;

  return {
    dragKey,
    registerItem,
    pointerProps,
    handleProps,
    itemStyle,
  };
}

/** 拖曳把手圖示：兩欄三點點陣，明細列與比較膠囊共用，
 *  顏色跟隨 currentColor。 */
export function SortDragGrip({ className = "h-5 w-3.5" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 14 20"
      className={className}
      fill="currentColor"
    >
      {[3.5, 10.5].map((cx) =>
        [3, 10, 17].map((cy) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.9} />
        )),
      )}
    </svg>
  );
}

/* ---------- Transaction list ---------- */
/** 多條件排序選項定義（各清單自己的欄位鍵／標籤／預設方向；
 *  descText／ascText 為方向文字，排序面板本體 v1.30.0 起換跨
 *  工具共用 MultiSortPanel 同步副本，介面 options／value／
 *  onChange／defaultSummary／panelLabel，副本禁止手改）。 */
export interface SortOptionDef<K extends string> {
  key: K;
  label: string;
  defaultDir: "desc" | "asc";
  descText: string;
  ascText: string;
}

export function TxList({
  txs,
  slug,
  prefs,
  setPrefs,
  priceDraftStore,
  availableYears,
  defaultYearRange,
  yearRangeDraft,
  onYearRangeDraftChange,
  onCell,
  selectedKey,
  sheetClosing,
  excludeSpecial,
  structure,
  historyCounts,
  latestDownKeys,
  latestUpKeys,
  kingSellTxId,
  lossKingSellTxId,
  kingBasis,
  controlsCollapsed,
  onControlsCollapsedChange,
  controlsStickyTop,
  controlsPanelOpen,
  onControlsPanelOpenChange,
  onControlsInViewChange,
  onActiveControlCountChange,
  onFilteredCountChange,
}: {
  txs: Tx[];
  slug: string;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  /** 價格區間未套用草稿 store（與銷售表上方、置頂面板共用同一份）。 */
  priceDraftStore: PriceDraftStore;
  /** 共用時間選項的年份選項（與銷售表同一份清單）與自訂預設草稿。 */
  availableYears: number[];
  defaultYearRange: CustomMonthRange;
  /** 自訂區間未套用草稿（四處共用同一份）。 */
  yearRangeDraft: CustomMonthRange | null;
  onYearRangeDraftChange: (draft: CustomMonthRange | null) => void;
  onCell: (c: Cell, el: HTMLElement, txId?: number) => void;
  /** 同戶歷次交易次數，>1 的明細列標「轉手×N」。 */
  historyCounts: Map<string, number>;
  /** 最新交易下跌的戶，明細列加左螢光綠粗條、戶型列右側螢光綠膠囊 ↓賠售徽章。 */
  latestDownKeys: Set<string>;
  /** 最新交易上漲的戶，明細列加左亮紅粗條、戶型列右側紅底白字 ↑上漲膠囊徽章。 */
  latestUpKeys: Set<string>;
  /** 獲利王那組轉手的賣出筆 id，該列加金色王冠徽章；無則 null。 */
  kingSellTxId: number | null;
  /** 賠售王那組轉手的賣出筆 id，該列加螢光綠傾斜王冠徽章；無則 null。 */
  lossKingSellTxId: number | null;
  /** 目前排名基準（徽章 aria 隨基準走，與轉手獲利卡共用）。 */
  kingBasis: CompareKingBasis;
  /** 明細控制組手動縮合（v1.31.0 使用者定版比照銷售表）：
   *  控制組在明細卡內跟頁面一起捲、不整組置頂、不自動縮合、
   *  無縮合動畫；只靠手動箭頭縮合／展開，狀態存偏好保留
   *  （ProjectPage 持有）。往下滑控制組捲出畫面後，標題列
   *  出現小圖示（比照銷售表年份鈕），點按以浮動面板開同一組
   *  控制（同一 DOM、草稿與條件不重置），離開明細區面板與
   *  小圖示一起消失。 */
  controlsCollapsed: boolean;
  onControlsCollapsedChange: (collapsed: boolean) => void;
  /** 浮動面板 top（px）：標題列實際高度下方，面板不浮進標題列。 */
  controlsStickyTop: number;
  /** 浮動面板開關（ProjectPage 持有，標題列小圖示切換）。 */
  controlsPanelOpen: boolean;
  onControlsPanelOpenChange: (open: boolean) => void;
  /** 控制組本體是否在可見區（標題列下方）：回報給 ProjectPage
   *  決定標題列小圖示出現時機（捲出畫面才出現，比照銷售表）。 */
  onControlsInViewChange: (inView: boolean) => void;
  /** 目前套用中的搜尋／排序／過濾條件數，標題列展開鈕藍點提示用。 */
  onActiveControlCountChange: (count: number) => void;
  /** 過濾後筆數（搜尋／時間／價格／分組／剔除特殊全套用後），
   *  回報標題列與已匯入總筆數並列區分。 */
  onFilteredCountChange: (count: number) => void;
  selectedKey: string | null;
  /** dialog 收回中：選取框 overlay 與 dialog 縮放同步淡出。 */
  sheetClosing: boolean;
  excludeSpecial: boolean;
  structure: BuildingStructure;
}) {
  // 搜尋字串存在共用偏好裡（prefs.query），全建案共用：A 建案打的搜尋，
  // 進 B 建案搜尋框直接帶著、明細照套用，不用重打。
  const query = prefs.query;
  /* 總價／單價區間過濾（v1.12.52）：與銷售表共用同一份狀態
     （prefs.txPriceRanges[slug]）與 PriceRangeFilter template，
     預設本社區明細最低／最高（不含特殊交易），銷售表那邊套用這裡同步。 */
  const priceBounds = useMemo(() => txPriceBounds(txs), [txs]);
  const appliedPriceRange = prefs.txPriceRanges[slug] ?? null;
  const priceFlags = priceBounds
    ? priceRangeActiveFlags(appliedPriceRange, priceBounds)
    : { total: false, unit: false, any: false };
  /** 每戶最新一筆明細 id（疑重複不算）：漲跌徽章/左色條只標最新筆列，
   *  與銷售表框線一致，舊筆列不套最新方向。 */
  const latestTxIdByKey = useMemo(() => {
    const m = new Map<string, Tx>();
    for (const t of txs) {
      if (t.source.includes("疑重複")) continue;
      const key = txUnitKey(t);
      const old = m.get(key);
      if (
        !old ||
        tradeSortValue(t.tradeDate) > tradeSortValue(old.tradeDate) ||
        (tradeSortValue(t.tradeDate) === tradeSortValue(old.tradeDate) && t.id > old.id)
      )
        m.set(key, t);
    }
    return new Map([...m.entries()].map(([k, t]) => [k, t.id]));
  }, [txs]);
  /** 每筆 vs 同戶前一筆總價漲跌幅（%）與差值（萬）：排序
   *  「上漲/下跌」條件與明細列漲跌膠囊用，與歷次表/框線同一
   *  historyChange 口徑；第一筆/特殊為 null。 */
  const changeByTxId = useMemo(() => {
    const m = new Map<number, { pct: number | null; diffWan: number | null }>();
    for (const list of buildHistory(txs).values())
      list.forEach((t, i) => {
        const prev = i > 0 ? list[i - 1] : undefined;
        const c = prev ? historyChange(t, prev) : null;
        m.set(t.id, { pct: c?.pct ?? null, diffWan: c?.diffWan ?? null });
      });
    return m;
  }, [txs]);
  const changePctByTxId = useMemo(
    () => new Map([...changeByTxId.entries()].map(([id, c]) => [id, c.pct])),
    [changeByTxId],
  );
  /** 特殊交易夾在中間註記（特殊筆與緊接其後的一般筆），列上加小標籤。 */
  const middleSpecialNotes = useMemo(
    () => middleSpecialNoteByTxId(buildHistory(txs)),
    [txs],
  );
  // 分頁存 session 檢視狀態：整頁重載後回到同一社區同一頁；
  // 主動從首頁點進來時 open() 已清成第 1 頁，行為不變。
  const [page, setPage] = useState(() => {
    const v = readViewState().txPage?.[slug];
    return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 1;
  });
  useEffect(() => {
    const state = readViewState();
    updateViewState({ txPage: { ...(state.txPage ?? {}), [slug]: page } });
  }, [page, slug]);
  /* 價格區間在銷售表那邊套用時，明細分頁同步回第 1 頁
     （進頁還原已存區間不重置，維持還原的頁碼）。 */
  const appliedPriceKey = JSON.stringify(appliedPriceRange);
  const prevAppliedPriceKeyRef = useRef(appliedPriceKey);
  useEffect(() => {
    if (prevAppliedPriceKeyRef.current !== appliedPriceKey) {
      prevAppliedPriceKeyRef.current = appliedPriceKey;
      setPage(1);
    }
  }, [appliedPriceKey]);
  /* 共用時間選項在銷售表/置頂/走勢那邊改時，明細筆數與分頁
     同步回第 1 頁（進頁還原已存選項不重置，維持還原頁碼）。 */
  const dateSelectionKey = JSON.stringify(prefs.dateSelection);
  const prevDateSelectionKeyRef = useRef(dateSelectionKey);
  useEffect(() => {
    if (prevDateSelectionKeyRef.current !== dateSelectionKey) {
      prevDateSelectionKeyRef.current = dateSelectionKey;
      setPage(1);
    }
  }, [dateSelectionKey]);
  /* 逐年多選 chips 計數（明細口徑：該年成交筆數；選項年份清單
     與銷售表同一份，銷售表那邊計最新成交戶數，口徑不同註明）。 */
  const txYearCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const t of txs) {
      const y = Number(rocToAd(t.tradeDate).split("/")[0]);
      if (Number.isFinite(y)) m.set(y, (m.get(y) ?? 0) + 1);
    }
    return m;
  }, [txs]);
  /* 明細控制組（v1.31.0 使用者定版比照銷售表）：控制組在明細
     卡內跟頁面一起捲、不整組置頂，往下滑不自動縮合、無縮合
     動畫；只靠手動箭頭縮合／展開，縮合狀態存偏好保留
     （ProjectPage 持有、跨社區與重進還原）。往下滑控制組捲出
     畫面後，標題列出現小圖示（比照銷售表年份鈕），點按以浮動
     面板開同一組控制——同一 DOM 節點改 fixed 定位，搜尋字串、
     排序／過濾展開狀態、價格與日期未套用草稿全保留不重置；
     原位留等高佔位，背景清單不跳位。面板開著鎖背景捲動、
     面板自己捲（捲動隔離同銷售表面板），點外面／Esc／再點
     小圖示關閉，離開明細區小圖示與面板一起消失（ProjectPage
     以 txSectionInView 把關，同銷售表 matrixStuck）。浮動面板
     內箭頭＝收起（關面板並記住縮合），明細標題列展開鈕＝
     在原位展開，兩種手動方式狀態一致。 */
  const controlsPanelRef = useRef<HTMLDivElement>(null);
  const controlsBodyRef = useRef<HTMLDivElement>(null);
  const controlsWrapRef = useRef<HTMLDivElement>(null);
  const txSearchRef = useRef<HTMLInputElement>(null);
  /* 浮動面板開啟時原位佔位高度：面板在流內時的自然高度
     （ResizeObserver 跟著內容變，縮合時為 0），開啟期間佔位
     不變、背景不跳；關閉回流內自然高度。 */
  const [controlsPlaceholderH, setControlsPlaceholderH] = useState(0);
  const [controlsPlaceholderW, setControlsPlaceholderW] = useState(0);
  useEffect(() => {
    const panel = controlsPanelRef.current;
    if (!panel || controlsPanelOpen) return;
    const measure = () => {
      setControlsPlaceholderH(panel.offsetHeight);
      setControlsPlaceholderW(panel.offsetWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    return () => ro.disconnect();
  }, [controlsPanelOpen, controlsCollapsed]);
  /* 控制組本體是否還在可見區（置頂標題列下方）：捲出畫面
     回報 ProjectPage，標題列小圖示才出現（比照銷售表置頂中
     才出現年份鈕）；縮合時佔位高 0，以其位置判定。 */
  useEffect(() => {
    const wrap = controlsWrapRef.current;
    if (!wrap) return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) onControlsInViewChange(entry.isIntersecting);
      },
      {
        root: pageScroller(),
        rootMargin: `-${controlsStickyTop}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    io.observe(wrap);
    return () => io.disconnect();
  }, [controlsStickyTop, onControlsInViewChange]);
  /* 浮動面板捲動隔離（同銷售表面板）：開著鎖背景、面板自捲。 */
  useScrollLock(controlsPanelOpen);
  useEffect(() => {
    if (!controlsPanelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onControlsPanelOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controlsPanelOpen, onControlsPanelOpenChange]);
  const setControlsCollapsed = useCallback(
    (next: boolean) => {
      if (next !== controlsCollapsed) onControlsCollapsedChange(next);
    },
    [controlsCollapsed, onControlsCollapsedChange],
  );
  const toggleControls = () => {
    if (controlsPanelOpen) {
      onControlsPanelOpenChange(false);
      setControlsCollapsed(true);
    } else {
      setControlsCollapsed(!controlsCollapsed);
    }
  };
  const groupSuffix = structure === "multi" ? "棟" : "戶"; // 舊偏好正規化用
  // 明細實際顯示用的剔除狀態：開啟剔除時先讓特殊列收合淡出（280ms）再移除，
  // 不是整批瞬間消失造成閃動；關閉時立即插入並淡入。toggle 本身即時反應。
  const [displayExclude, setDisplayExclude] = useState(excludeSpecial);
  const [specialAnim, setSpecialAnim] = useState<"enter" | "exit" | null>(null);
  const prevExcludeRef = useRef(excludeSpecial);
  useEffect(() => {
    if (prevExcludeRef.current === excludeSpecial) return;
    prevExcludeRef.current = excludeSpecial;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayExclude(excludeSpecial);
      setSpecialAnim(null);
      return;
    }
    if (excludeSpecial) {
      setSpecialAnim("exit");
      const t = window.setTimeout(() => {
        setDisplayExclude(true);
        setSpecialAnim(null);
      }, 280);
      return () => window.clearTimeout(t);
    }
    setDisplayExclude(false);
    setSpecialAnim("enter");
    const t = window.setTimeout(() => setSpecialAnim(null), 340);
    return () => window.clearTimeout(t);
  }, [excludeSpecial]);
  const hasSpecial = useMemo(() => txs.some((t) => isSpecial(t)), [txs]);
  // 剔除開啟時明細直接隱藏特殊交易列；過濾選項筆數同步扣除（選項本身保留，避免已選條件消失）。
  const countableTxs = useMemo(
    () => (displayExclude ? txs.filter((t) => !isSpecial(t)) : txs),
    [txs, displayExclude],
  );
  // 店面只寫店面、門牌欄不加尾字（見 groupLabel）。
  const groupValue = (b: string) => groupLabel(b, structure);
  const buildingOptions = useMemo(
    () =>
      [...new Set(txs.map((t) => t.building))]
        .sort((a, b) =>
          a === "店面" ? 1 : b === "店面" ? -1 : a.localeCompare(b, "zh-TW", { numeric: true }),
        )
        .map((b) => ({
          value: groupValue(b),
          count: countableTxs.filter((t) => t.building === b).length,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txs, countableTxs, structure],
  );
  // 已存偏好可能帶舊尾字（單棟曾存「A棟」）：正規化成目前選項值再比對。
  // useMemo 固定參照，避免每次重繪都讓下方 filtered 重算整批列。
  const selectedGroups = useMemo(
    () =>
      prefs.filterBuildings.map((v) => {
        const raw = v.replace(/[棟戶]$/, "");
        return groupLabel(raw, structure);
      }),
    [prefs.filterBuildings, structure],
  );
  const roomOptions = useMemo(() => {
    const vals = [...new Set(txs.map((t) => roomType(t, slug)))].sort();
    return vals.map((v) => ({
      value: v,
      count: countableTxs.filter((t) => roomType(t, slug) === v).length,
    }));
  }, [txs, countableTxs, slug]);
  const sourceOptions = useMemo(() => {
    const vals = [...new Set(txs.map((t) => t.source))];
    return vals.map((v) => ({
      value: v,
      count: countableTxs.filter((t) => t.source === v).length,
    }));
  }, [txs, countableTxs]);

  /* 共用過濾在目前建案的實際套用值：共用設定裡選了、但這個建案沒有的選項
     （例如 A 建案選 F棟、B 建案只有 A–D 棟，或格局/來源名稱不同）直接忽略該項——
     不套用、不報錯、也不清空共用設定，回 A 建案仍在。面板勾選只顯示實際套用的，
     改選時把「目前建案沒有的已選項」原封不動併回去保存（mergeHidden）。 */
  const effectiveOf = (selected: string[], options: { value: string }[]) => {
    const vals = new Set(options.map((o) => o.value));
    return selected.filter((v) => vals.has(v));
  };
  const mergeHidden = (
    selected: string[],
    options: { value: string }[],
    next: string[],
  ) => {
    const vals = new Set(options.map((o) => o.value));
    const hidden = selected.filter((v) => !vals.has(v));
    return [...hidden, ...next.filter((v) => !hidden.includes(v))];
  };
  const effectiveGroups = useMemo(
    () => effectiveOf(selectedGroups, buildingOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedGroups, buildingOptions],
  );
  const effectiveRooms = useMemo(
    () => effectiveOf(prefs.filterRooms, roomOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.filterRooms, roomOptions],
  );
  const effectiveSources = useMemo(
    () => effectiveOf(prefs.filterSources, sourceOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.filterSources, sourceOptions],
  );

  const { filtered, hiddenSpecialCount, visibleSpecialCount } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = txs.filter((t) => {
      // 用 effective（目前建案實際有的選項）過濾：共用設定裡這個建案沒有的
      // 棟別/格局/來源選項忽略，不會把明細全濾掉。
      if (effectiveGroups.length && !effectiveGroups.includes(groupValue(t.building)))
        return false;
      const room = roomType(t, slug);
      if (effectiveRooms.length && !effectiveRooms.includes(room)) return false;
      if (effectiveSources.length && !effectiveSources.includes(t.source)) return false;
      // 共用時間選項逐筆判定（與銷售表/置頂/走勢同一狀態；
      // 近 N 年明細以今天往前計、自訂含起訖月整月、逐年多選
      // 看成交年份，日期只到年月者以該月 15 日計）。
      if (!matchesDateSelectionTx(t, prefs.dateSelection)) return false;
      // 總價／單價區間過濾（與銷售表共用狀態，逐筆判定；
      // 單價未公開者在單價區間縮小後不列入）。
      if (priceBounds && !matchesTxPriceRange(t, appliedPriceRange, priceBounds))
        return false;
      if (
        (prefs.onlyProfitKing || prefs.onlyLossKing) &&
        !(
          (prefs.onlyProfitKing && t.id === kingSellTxId) ||
          (prefs.onlyLossKing && t.id === lossKingSellTxId)
        )
      )
        return false;
      if (q) {
        const hay = `${structure === "multi" ? `${buildingTabLabel(t.building, structure)} ` : `${t.unit}戶 `}${t.unit} ${t.unit}-${t.floor}f ${room} ${t.tradeDate} ${doorplateOf(t) ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // 多條件排序：依優先順序逐條比，第一條件相同才比第二條件；
    // 單價/總坪數未公開的永遠排最後（不論升降），不拿 -1 冒充數值。
    const numVal = (t: Tx, key: SortKey): number | null => {
      switch (key) {
        case "total":
          return t.totalPriceWan;
        case "unit":
          return t.unitPriceWan ?? null;
        case "area":
          return t.areaPing ?? null;
        case "floor":
          return t.floor;
        case "rise": {
          const pct = changePctByTxId.get(t.id) ?? null;
          return pct != null && pct > 0 ? pct : null;
        }
        case "fall": {
          const pct = changePctByTxId.get(t.id) ?? null;
          return pct != null && pct < 0 ? -pct : null;
        }
        default:
          return tradeSortValue(t.tradeDate);
      }
    };
    // 排序條件可全部移除：空時依預設成交日期新到舊。
    const effectiveRules: SortRule[] =
      prefs.sortRules.length > 0 ? prefs.sortRules : [{ key: "date", dir: "desc" }];
    const compareTx = (a: Tx, b: Tx): number => {
      for (const rule of effectiveRules) {
        const sign = rule.dir === "desc" ? -1 : 1;
        if (rule.key === "unitName") {
          const c =
            a.building.localeCompare(b.building, "zh-TW", { numeric: true }) ||
            a.unit.localeCompare(b.unit, "zh-TW", { numeric: true }) ||
            a.floor - b.floor;
          if (c !== 0) return c * sign;
          continue;
        }
        const va = numVal(a, rule.key);
        const vb = numVal(b, rule.key);
        if (va == null && vb == null) continue;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va !== vb) return (va - vb) * sign;
      }
      return a.id - b.id;
    };
    // 已隱藏筆數 = 符合搜尋/過濾、但因剔除開啟而被隱藏的特殊交易筆數。
    const hidden = displayExclude ? matched.filter((t) => isSpecial(t)).length : 0;
    const visible = displayExclude ? matched.filter((t) => !isSpecial(t)) : matched;
    const list = [...visible].sort(compareTx);
    return {
      filtered: list,
      hiddenSpecialCount: hidden,
      visibleSpecialCount: list.filter((t) => isSpecial(t)).length,
    };
  }, [txs, query, prefs, slug, structure, groupSuffix, effectiveGroups, effectiveRooms, effectiveSources, displayExclude, changePctByTxId, kingSellTxId, lossKingSellTxId, priceBounds, appliedPriceRange]);

  const totalPages = prefs.perPage === 0 ? 1 : Math.max(1, Math.ceil(filtered.length / prefs.perPage));
  const safePage = Math.min(page, totalPages);
  const pageItems =
    prefs.perPage === 0
      ? filtered
      : filtered.slice((safePage - 1) * prefs.perPage, safePage * prefs.perPage);

  const update = (patch: Partial<Prefs>) => {
    setPrefs({ ...prefs, ...patch });
    setPage(1);
  };
  /** 套用／清除價格區間：只改本社區那一份，銷售表同步；
   *  筆數與分頁即時同步並回第 1 頁（update）。 */
  const applyPriceRange = (range: TxPriceRange | null) => {
    const next = { ...prefs.txPriceRanges };
    if (range) next[slug] = range;
    else delete next[slug];
    update({ txPriceRanges: next });
  };
  // 換頁捲動保持：共用 usePaginationAnchor（v1.16.7 抽出，
  // 明細／版號歷程／捷運步行清單同一份），短頁改捲到明細頂部。
  const { capturePageAnchor, afterPageChange } = usePaginationAnchor({
    page: safePage,
    perPage: prefs.perPage,
  });
  const changePage = (p: number) => {
    setPage(p);
    afterPageChange();
  };
  const changePerPage = (n: number) => {
    update({ perPage: n });
    afterPageChange();
  };
  // 排序切換不重置分頁、不動捲動：只重排目前清單（列以 id 為 key 局部重排，
  // 置頂列高度不變），不整批閃動。sortKey/sortDir 同步第一條規則作相容。
  const applySort = (rules: SortRule[]) => {
    // 條件可全部移除（空＝預設成交日期新到舊）；sortKey/sortDir
    // 相容欄位空時同步預設，不把已移除的條件留著。
    const first = rules[0];
    setPrefs({
      ...prefs,
      sortRules: rules,
      sortKey: first?.key ?? "date",
      sortDir: first?.dir ?? "desc",
    });
  };
  /* 標題列展開鈕上的條件提示點：有搜尋/排序/過濾/王冠條件套用中
     就顯示，收合時也看得出明細正被條件篩著（條件不因收合清空）。
     條件數回報 ProjectPage，標題列那顆按鈕的藍點與 aria 共用。 */
  const activeControlCount =
    (query.trim() ? 1 : 0) +
    (prefs.dateSelection.mode !== "all" ? 1 : 0) +
    (priceFlags.total ? 1 : 0) +
    (priceFlags.unit ? 1 : 0) +
    prefs.sortRules.length +
    effectiveGroups.length +
    effectiveRooms.length +
    effectiveSources.length +
    (prefs.onlyProfitKing ? 1 : 0) +
    (prefs.onlyLossKing ? 1 : 0);
  useEffect(() => {
    onActiveControlCountChange(activeControlCount);
  }, [activeControlCount, onActiveControlCountChange]);
  /* 過濾後筆數即時回報標題列：任一搜尋／過濾條件變動，
     標題旁「過濾後 N 筆」跟著更新，與已匯入總筆數區分。 */
  useEffect(() => {
    onFilteredCountChange(filtered.length);
  }, [filtered.length, onFilteredCountChange]);

  return (
    <div>
      {/* 控制組外框（v1.31.0 比照銷售表）：在明細卡內跟頁面
          一起捲、不置頂、不自動縮合、無動畫。往下滑超過過濾區
          後標題列直接顯示小圖示，點按同一組控制改浮動面板
          （fixed 在標題列下方、高不透明、自己捲、背景鎖定，
          同銷售表面板），原位留等高佔位不跳位；點外面／Esc／
          再點小圖示關閉回原位。手動縮合時原位高度 0，明細
          標題列展開鈕原位展開；浮動面板內箭頭收起並記住縮合。 */}
      {controlsPanelOpen && (
        <button
          type="button"
          aria-label="關閉成交明細控制組面板"
          data-export-exclude=""
          className="fixed inset-0 z-[45] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
          onClick={() => onControlsPanelOpenChange(false)}
        />
      )}
      <div
        ref={controlsWrapRef}
        className="tx-controls-wrap flex justify-end"
        style={
          controlsPanelOpen
            ? { height: controlsPlaceholderH }
            : undefined
        }
      >
      <div
        ref={controlsPanelRef}
        data-floating-panel={controlsPanelOpen ? "" : undefined}
        data-floating-scroll={controlsPanelOpen ? "" : undefined}
        className={`tx-controls-panel relative rounded-2xl p-2 ${
          controlsPanelOpen ? "glass-panel" : "glass"
        }`}
        style={
          controlsPanelOpen
            ? {
                position: "fixed",
                top: controlsStickyTop,
                left: "50%",
                transform: "translateX(-50%)",
                width:
                  controlsPlaceholderW > 0
                    ? `min(${controlsPlaceholderW}px, calc(100vw - 2rem))`
                    : "calc(100vw - 2rem)",
                maxHeight: `calc(100dvh - ${controlsStickyTop + 12}px)`,
                overflowY: "auto",
                overscrollBehavior: "contain",
                zIndex: 70,
              }
            : {
                width: "100%",
                height:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                paddingTop:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                paddingBottom:
                  controlsCollapsed && !controlsPanelOpen ? 0 : undefined,
                opacity:
                  controlsCollapsed && !controlsPanelOpen ? 0 : 1,
                pointerEvents:
                  controlsCollapsed && !controlsPanelOpen
                    ? "none"
                    : undefined,
                overflow:
                  controlsCollapsed && !controlsPanelOpen
                    ? "hidden"
                    : undefined,
              }
        }
      >
      <div
        ref={controlsBodyRef}
        inert={controlsCollapsed && !controlsPanelOpen}
        aria-hidden={
          (controlsCollapsed && !controlsPanelOpen) || undefined
        }
        className="tx-controls-body"
        style={{
          opacity: controlsCollapsed && !controlsPanelOpen ? 0 : 1,
          pointerEvents:
            controlsCollapsed && !controlsPanelOpen ? "none" : undefined,
        }}
      >
        {/* 搜尋框放大（v1.12.46 使用者要求，原 84px 改 flex-1 吃滿
            剩餘寬、高 40px）獨佔一排（右端收合鈕）；下方排序與
            過濾以標題＋分隔線分區（v1.12.52 使用者要求區隔）：
            排序區只有排序摘要鈕，刪除特殊交易 toggle 移到過濾
            區（與銷售表同一顆共用 prefs.excludeSpecial、即時
            同步，切換不走 update()、不重置分頁、不閃動）。收合鈕
            列內右端，不再絕對定位浮在右側中間遮住自訂鈕。 */}
        <div className="relative flex items-center gap-1.5 sm:gap-2">
          <span className="relative min-w-0 flex-1">
            <input
              ref={txSearchRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              aria-label={structure === "multi" ? "搜尋成交明細（戶別、棟別、格局）" : "搜尋成交明細（戶別、格局）"}
              value={query}
              onChange={(e) => {
                setPrefs({ ...prefs, query: e.target.value });
                setPage(1);
              }}
              placeholder="搜尋戶別"
              className="h-10 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-3.5 pr-10 text-[15px] outline-none"
            />
            {query && (
              <SearchClearButton
                ariaLabel="清除成交明細搜尋"
                onClear={() => {
                  setPrefs({ ...prefs, query: "" });
                  setPage(1);
                }}
                inputRef={txSearchRef}
              />
            )}
          </span>
          {/* 收合箭頭：列內右端 40px 圓鈕，箭頭往上（↑）手動
              收起控制組（浮動面板中按＝關面板並記住縮合），
              無動畫直接切換，展開鈕在明細標題列／標題列小圖示。 */}
          <button
            type="button"
            aria-label="收合成交明細控制組"
            data-tx-controls-toggle="true"
            aria-expanded={controlsPanelOpen || !controlsCollapsed}
            onClick={toggleControls}
            className="glass pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold"
          >
            <span aria-hidden>↑</span>
          </button>
        </div>
        {/* 排序區（v1.12.52 標題＋分隔線與過濾區隔）：v1.30.0
            換跨工具共用 MultiSortPanel，觸發膠囊吃滿整排、摘要
            置中（外層只調整寬度對齊，面板行為照共用版：已選拖曳
            換優先序、點列切升降、叉叉移除、夾畫面內、捲動隔離；
            面板展開時外層升 z-80 蓋過置頂列，關閉還原不擋捲動）。
            條件與偏好保存不變，空條件＝預設成交日期新到舊。 */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
            <MultiSortPanel
              options={SORT_OPTIONS.map((o) => ({
                key: o.key,
                label: sortLabel(o.key, structure),
                defaultDir: o.defaultDir,
              }))}
              value={prefs.sortRules}
              onChange={(v) => applySort(v as SortRule[])}
              defaultSummary="預設（成交日期新到舊）"
              panelLabel="成交明細排序條件"
            />
          </div>
        </div>
        {/* 過濾區（v1.12.52 標題＋分隔線與排序區隔）：刪除特殊
            交易、成交時間、棟別／格局／來源、王冠、總價／單價
            區間都在這一區。 */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">過濾</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="mt-2 flex items-center">
          <ExcludeSpecialToggle
            compact
            excludeSpecial={excludeSpecial}
            onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
          />
        </div>
        {/* 共用時間選項（v1.12.53）：與銷售表上方、置頂面板、
            單價走勢同一狀態同一組選項（全部/近1/2/3年/自訂
            起訖年月/其他年份逐年多選），任一處改四處跟上；
            明細逐筆過濾、筆數與分頁同步回第 1 頁（update）。
            近 N 年明細以今天往前計（銷售表以資料最新年份、
            走勢以最新成交月，選項同步、基準口徑不同）。
            key 隨收合切換重掛，收合時展開區一併關閉不殘留；
            自訂草稿四處共用，收合不消失。 */}
        <div className="mt-2">
          <DateSelectionRow
            key={controlsCollapsed && !controlsPanelOpen ? "tx-date-closed" : "tx-date-open"}
            label="成交時間"
            selection={prefs.dateSelection}
            onChange={(sel) => update(dateSelectionPrefsPatch(sel))}
            availableYears={availableYears}
            yearCounts={txYearCounts}
            countUnit="筆"
            draft={yearRangeDraft}
            onDraftChange={onYearRangeDraftChange}
            defaultRange={defaultYearRange}
            basisNote="近N年明細以今天往前計，銷售表以資料最新年份、走勢以最新成交月為基準"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MultiSelect
            label={structure === "multi" ? "棟別" : "戶別"}
            options={buildingOptions}
            selected={effectiveGroups}
            onChange={(v) =>
              update({ filterBuildings: mergeHidden(selectedGroups, buildingOptions, v) })
            }
          />
          <MultiSelect
            label="格局"
            options={roomOptions}
            selected={effectiveRooms}
            onChange={(v) =>
              update({ filterRooms: mergeHidden(prefs.filterRooms, roomOptions, v) })
            }
          />
          <MultiSelect
            label="來源"
            options={sourceOptions}
            selected={effectiveSources}
            onChange={(v) =>
              update({ filterSources: mergeHidden(prefs.filterSources, sourceOptions, v) })
            }
          />
          {/* 獲利王／賠售王 checkbox 同一行：包成一組，flex-wrap
              換行時整組一起換、不拆成兩行 */}
          <span className="flex shrink-0 items-center gap-2">
          {(
            [
              {
                kind: "profit" as const,
                label: "獲利王",
                checked: prefs.onlyProfitKing,
                patch: { onlyProfitKing: !prefs.onlyProfitKing },
                bg: "var(--orange-bg)",
                color: "var(--orange)",
              },
              {
                kind: "loss" as const,
                label: "賠售王",
                checked: prefs.onlyLossKing,
                patch: { onlyLossKing: !prefs.onlyLossKing },
                bg: "color-mix(in srgb, var(--down) 16%, transparent)",
                color: "var(--down-text)",
              },
            ]
          ).map((k) => (
            <label
              key={k.kind}
              className="flex h-9 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-medium hover:bg-transparent active:bg-transparent"
              style={
                k.checked
                  ? { background: k.bg, color: k.color, fontWeight: 700 }
                  : { background: "var(--surface2)" }
              }
            >
              <Checkbox
                label={`只顯示${k.label}賣出列`}
                checked={k.checked}
                onToggle={() => update(k.patch)}
              />
              <span
                aria-hidden
                className="export-badge flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                style={{
                  background: k.kind === "profit" ? "var(--badge-bg)" : "var(--down)",
                  color: k.kind === "profit" ? "#ffffff" : "var(--down-on)",
                }}
              >
                <span className={k.kind === "loss" ? "block rotate-[20deg]" : "block"}>
                  <CrownIcon size={11} />
                </span>
              </span>
              {k.label}
            </label>
          ))}
          </span>
          {(effectiveGroups.length > 0 ||
            effectiveRooms.length > 0 ||
            effectiveSources.length > 0 ||
            prefs.onlyProfitKing ||
            prefs.onlyLossKing ||
            priceFlags.any ||
            prefs.dateSelection.mode !== "all") && (
            <button
              type="button"
              aria-label="清除全部過濾"
              onClick={() => {
                // 只清目前建案實際套用的過濾；共用設定裡屬於其他建案的已選項保留。
                // 價格區間只清本社區那一份，回預設最低／最高，銷售表同步；
                // 共用時間選項清回全部（自訂區間保留），銷售表/置頂/走勢同步。
                const nextPriceRanges = { ...prefs.txPriceRanges };
                delete nextPriceRanges[slug];
                priceDraftStore.set(null);
                onYearRangeDraftChange(null);
                update({
                  filterBuildings: mergeHidden(selectedGroups, buildingOptions, []),
                  filterRooms: mergeHidden(prefs.filterRooms, roomOptions, []),
                  filterSources: mergeHidden(prefs.filterSources, sourceOptions, []),
                  onlyProfitKing: false,
                  onlyLossKing: false,
                  ...dateSelectionPrefsPatch({
                    ...prefs.dateSelection,
                    mode: "all",
                    years: [],
                  }),
                  txPriceRanges: nextPriceRanges,
                });
              }}
              className="pressable h-9 rounded-full px-3 text-sm font-medium text-[var(--accent)]"
            >
              清除全部
            </button>
          )}
        </div>
        {/* 總價／單價區間過濾（v1.12.52）：預設本社區最低／最高
            值預填輸入框，可自行輸入調整，套用後明細筆數與分頁
            同步回第 1 頁；與銷售表共用同一支 template 與狀態，
            銷售表那邊套用這裡同步、可回預設值清除。 */}
        {priceBounds && (
          <div className="mt-2">
            <PriceRangeFilter
              contextLabel="成交明細"
              bounds={priceBounds}
              applied={appliedPriceRange}
              draftStore={priceDraftStore}
              onApply={applyPriceRange}
            />
          </div>
        )}
        {/* 剔除開啟時不顯示「已隱藏 N 筆」說明列（使用者要求移除，
            也不預留空白高度）；關閉剔除、特殊列顯示時才說明琥珀斜紋。 */}
        {hasSpecial && !displayExclude && visibleSpecialCount > 0 && (
          <div className="mt-1 px-1 pb-1">
            <p className="tnum text-xs leading-4 text-[var(--dim)]" role="status">
              <span
                aria-hidden
                className="mr-1 inline-block h-3 w-3 rounded align-[-2px]"
                style={{ background: SPECIAL_STRIPES }}
              />
              琥珀斜紋列為透天、店面/一樓、事務所、特殊交易（目前條件 {visibleSpecialCount}{" "}
              筆），計入統計
            </p>
          </div>
        )}
      </div>
      </div>
      </div>

      {/* 單價口徑說明：每列單價下標該筆口徑，聚合筆數依目前
          篩選後明細即時計算（混含明示，不一律寫扣車位）。 */}
      <p className="tnum mt-2 text-xs leading-relaxed text-[var(--dim)]">
        單價口徑依各筆標示（扣車位／含車位未拆＝總價÷總坪／無車位），車位來源點開明細查看；目前明細：
        {unitPriceBasisCountsText(unitPriceBasisCounts(filtered))}
      </p>
      {/* 清單不再自成白卡：與標題、控制組同一張成交明細大卡
          （v1.12.28 使用者要求一個大功能一個白色大區塊），
          上方分隔線銜接口徑說明，列與分頁同卡內。 */}
      <div className="mt-3 overflow-hidden border-t border-[var(--border)]">
        {pageItems.length === 0 ? (
          <p className="p-6 text-center text-sm text-[var(--dim)]">
            {hiddenSpecialCount > 0
              ? "符合條件的明細都是已隱藏的特殊交易，關閉上方剔除即可顯示。"
              : (prefs.onlyProfitKing || prefs.onlyLossKing) &&
                  (!prefs.onlyProfitKing || kingSellTxId == null) &&
                  (!prefs.onlyLossKing || lossKingSellTxId == null)
                ? "此社區沒有勾選的王冠賣出列，取消勾選可顯示全部。"
                : "沒有符合條件的明細，調整搜尋或清除過濾試試。"}
          </p>
        ) : (
          pageItems.map((t, i) => (
            // 每列固定一層 grid 包裝：特殊列切換時以 grid-template-rows
            // 平滑展開/收合，不瞬間插入移除造成整批列跳動。
            <div
              key={t.id}
              className={`tx-row-wrap ${i > 0 ? "border-t border-[var(--border)]" : ""} ${
                isSpecial(t) && specialAnim === "enter"
                  ? "tx-row-enter"
                  : isSpecial(t) && specialAnim === "exit"
                    ? "tx-row-exit"
                    : ""
              }`}
            >
            <button
              type="button"
              aria-label={`${unitText(structure, t.building, t.unit, t.floor, true)}${doorplateOf(t) ? `（門牌${doorplateOf(t)}）` : ""} 明細，總價 ${fmtInt(t.totalPriceWan)} 萬，單價 ${fmt(t.unitPriceWan)} ${unitPriceLabel(t)}，${pingAriaText(t)}${(historyCounts.get(txUnitKey(t)) ?? 0) > 1 ? `，同戶歷次交易 ${historyCounts.get(txUnitKey(t))} 次，曾轉手` : ""}${latestTxIdByKey.get(txUnitKey(t)) === t.id && latestDownKeys.has(txUnitKey(t)) ? `，最新交易下跌，賠售${changePctText(changePctByTxId.get(t.id))}（-${fmtInt(Math.abs(changeByTxId.get(t.id)?.diffWan ?? 0))}萬）` : latestTxIdByKey.get(txUnitKey(t)) === t.id && latestUpKeys.has(txUnitKey(t)) ? `，最新交易上漲${changePctText(changePctByTxId.get(t.id))}（+${fmtInt(Math.abs(changeByTxId.get(t.id)?.diffWan ?? 0))}萬）` : ""}${middleSpecialNotes.get(t.id) ? `，${middleSpecialNotes.get(t.id)?.aria}` : ""}${t.id === kingSellTxId ? `，獲利王賣出筆，${kingRankText("profit", kingBasis)}` : ""}${t.id === lossKingSellTxId ? `，賠售王賣出筆，${kingRankText("loss", kingBasis)}` : ""}`}
              data-cell-key={`${t.building}|${t.unit}|${t.floor}`}
              aria-pressed={selectedKey === `${t.building}|${t.unit}|${t.floor}`}
              onClick={(e) =>
                onCell(
                  { building: t.building, unit: t.unit, floor: t.floor, status: "registered" },
                  e.currentTarget,
                  t.id,
                )
              }
              className="relative flex min-h-0 w-full items-center gap-3 overflow-hidden py-3 pl-3 pr-1 text-left hover:bg-transparent active:bg-transparent"
              style={{
                // 特殊列顯示時（剔除關閉）加琥珀斜紋底＋左側琥珀色條＋深琥珀字，
                // 一眼分得出；單價維持紅字，因為目前計入統計（見下方）。
                // 剔除開啟時特殊列直接隱藏，不會走到這裡。
                // 被點開明細那列的加深底＋黑色細框在 SelectedOverlay 圖層
                // （與銷售表選取格同一套、可同步淡出）；列本身維持原本
                // 底色，overlay 淡出時逐漸透出。
                ...(isSpecial(t)
                  ? { background: SPECIAL_STRIPES, color: "var(--special-text)" }
                  : {}),
                // 左側色條只依最新一筆 vs 前一筆：最新下跌螢光綠粗條 5px
                // （與銷售表粗綠框同步）、最新上漲亮紅粗條 5px，互斥；
                // 特殊列琥珀條 4px 再次。色條永遠在列本身不因選取跳位，
                // overlay 上複刻一份蓋住選取框左緣（同舊版色條蓋框）。
                boxShadow:
                  latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                  latestDownKeys.has(txUnitKey(t))
                    ? "inset 5px 0 0 var(--down)"
                    : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                        latestUpKeys.has(txUnitKey(t))
                      ? "inset 5px 0 0 var(--rise-frame)"
                      : isSpecial(t)
                        ? "inset 4px 0 0 var(--special-accent)"
                        : undefined,
              }}
            >
              {selectedKey === `${t.building}|${t.unit}|${t.floor}` && (
                <SelectedOverlay
                  closing={sheetClosing}
                  background={
                    isSpecial(t) ? "var(--selected-overlay)" : "var(--selected-bg)"
                  }
                  boxShadow={[
                    latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                    latestDownKeys.has(txUnitKey(t))
                      ? "inset 5px 0 0 var(--down)"
                      : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                          latestUpKeys.has(txUnitKey(t))
                        ? "inset 5px 0 0 var(--rise-frame)"
                        : isSpecial(t)
                          ? "inset 4px 0 0 var(--special-accent)"
                          : null,
                    "inset 0 0 0 3px var(--selected-frame)",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                />
              )}
              <span className="relative z-[1] min-w-0 flex-1">
                {/* 戶型列：左戶別／格局、右漲跌徽章固定欄位；
                    價格欄固定寬度，徽章右緣跨列同位置 */}
                {/* v1.19.9 修膠囊擋字（使用者截圖該社區）：
                    舊版左欄 flex-1 可縮到比內容窄＋戶別 nowrap，
                    戶別溢出鑽到 shrink-0 漲跌膠囊底下被擋，
                    「3房」也被擠拆成兩行。改整列 flex-wrap：
                    戶別／轉手／房型／王徽章／漲跌膠囊各自是
                    flex item，空間不足時整個 item 換到下一行，
                    永不重疊；房型與各徽章 whitespace-nowrap
                    不拆字；長戶別本身可換行（overflow-wrap
                    anywhere＋min-w-0，不截斷）。膠囊 ml-auto
                    維持右緣對齊，換行時靠右落在下一行。 */}
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold leading-5">
                  <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    <UnitLabel
                      building={t.building}
                      unit={t.unit}
                      floor={t.floor}
                      dimmed={isSpecial(t)}
                      withBuilding
                      structure={structure}
                    />
                  </span>
                  {(historyCounts.get(txUnitKey(t)) ?? 0) > 1 && (
                    <ResaleBadge count={historyCounts.get(txUnitKey(t)) ?? 0} />
                  )}
                  <span
                    className="shrink-0 whitespace-nowrap font-normal"
                    style={{ color: isSpecial(t) ? "var(--special-dim)" : "var(--dim)" }}
                  >
                    {roomType(t, slug)}
                  </span>
                  {middleSpecialNotes.get(t.id) && (
                    <span className="shrink-0 whitespace-nowrap">
                      <MiddleSpecialChip
                        text={middleSpecialNotes.get(t.id)?.chip ?? ""}
                      />
                    </span>
                  )}
                  {t.id === kingSellTxId && <KingRowBadge kind="profit" />}
                  {t.id === lossKingSellTxId && <KingRowBadge kind="loss" />}
                  {latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                  latestDownKeys.has(txUnitKey(t)) ? (
                    <span className="ml-auto shrink-0">
                      <HistoryChangeBadge kind="down" pct={changeByTxId.get(t.id)?.pct ?? null} diffWan={changeByTxId.get(t.id)?.diffWan ?? null} />
                    </span>
                  ) : latestTxIdByKey.get(txUnitKey(t)) === t.id &&
                    latestUpKeys.has(txUnitKey(t)) ? (
                    <span className="ml-auto shrink-0">
                      <HistoryChangeBadge kind="up" pct={changeByTxId.get(t.id)?.pct ?? null} diffWan={changeByTxId.get(t.id)?.diffWan ?? null} />
                    </span>
                  ) : null}
                </span>
                <span
                    className="tnum mt-1 block text-xs leading-4 [overflow-wrap:anywhere]"
                    style={{ color: isSpecial(t) ? "var(--special-dim)" : "var(--dim)" }}
                  >
                  {rocToAd(t.tradeDate)}
                  {doorplateOf(t) && <span> · 門牌{doorplateOf(t)}</span>}
                </span>
                <span className="mt-1.5 block">
                  <PingChips t={t} />
                </span>
              </span>
              {/* 價格欄固定寬度 76px（狀態膠囊「實價已登錄」約 71px）：
                  左欄右緣固定，漲跌徽章跨列同位置；內容右對齊不變 */}
              <span className="tnum relative z-[1] flex w-[76px] shrink-0 flex-col items-end gap-1 text-right">
                <span className="block whitespace-nowrap text-sm font-bold leading-5">
                  {fmtInt(t.totalPriceWan)} 萬
                </span>
                <span
                  className="block whitespace-nowrap text-xs font-semibold leading-4"
                  style={{
                    color: isSpecial(t) && excludeSpecial ? "var(--special-text)" : "var(--unit-price)",
                  }}
                >
                  {fmt(t.unitPriceWan)} 萬/坪
                </span>
                {unitPriceBasis(t) !== "none" && (
                  <span
                    className="block whitespace-nowrap text-[10px] font-semibold leading-3"
                    style={{
                      color:
                        isSpecial(t) && excludeSpecial
                          ? "var(--special-text)"
                          : "var(--unit-price)",
                    }}
                  >
                    （{UNIT_PRICE_BASIS_LABEL[unitPriceBasis(t)]}）
                  </span>
                )}
                <span
                  className="whitespace-nowrap rounded-full px-2 py-0.5 text-center text-[11px] font-semibold leading-4"
                  style={
                    isSpecial(t)
                      ? { background: "var(--special-tag-bg)", color: "var(--special-tag-text)" }
                      : { background: "var(--success-bg)", color: "var(--success)" }
                  }
                >
                  {isSpecial(t) ? specialLabel(t) : "實價已登錄"}
                </span>
              </span>
            </button>
            </div>
          ))
        )}
        {/* 分頁列與明細同一個卡片容器：緊貼最後一列下方、同底色同圓角，
            比照主控版版號歷程表格的分頁呈現，不另外分開成獨立區塊。 */}
        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          total={filtered.length}
          perPage={prefs.perPage}
          onPage={changePage}
          onPerPage={changePerPage}
          onCaptureAnchor={capturePageAnchor}
        />
      </div>
    </div>
  );
}

