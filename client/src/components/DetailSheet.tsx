import { fmt, fmtInt, rocToAd } from "../lib/format";
import { SHEET_CLOSE_EASING, SHEET_CLOSE_MS, SHEET_OPEN_EASING, SHEET_OPEN_MS, useScrollLock } from "../lib/scroll";
import { CATEGORY_LABEL, SPECIAL_STRIPES, UNIT_PRICE_BASIS_LABEL, hasParking, historyChange, isSpecial, middleSpecialTxs, parkingAltText, parkingSourceLabel, parkingTypeLabel, pingSplit, roomType, specialLabel, unitPriceBasis, unitPriceBasisChangeNote, unitPriceLabel, unitText } from "../lib/tx";
import type { BuildingStructure, Cell, Tx } from "../types";
import { HISTORY_TABLE_COLS, HistoryChangeBadge, UnitLabel } from "./TxBadges";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronIcon } from "./GlyphIcons";
import { CollapsibleText } from "./CollapsibleText";

export function SelectedOverlay({
  closing,
  background,
  boxShadow,
}: {
  closing: boolean;
  background: string;
  boxShadow: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const anim = el.animate(
      [{ opacity: closing ? 1 : 0 }, { opacity: closing ? 0 : 1 }],
      {
        duration: closing ? SHEET_CLOSE_MS : SHEET_OPEN_MS,
        easing: closing ? SHEET_CLOSE_EASING : SHEET_OPEN_EASING,
        fill: "forwards",
      },
    );
    return () => anim.cancel();
  }, [closing]);
  return (
    <span
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ background, boxShadow, borderRadius: "inherit", willChange: "opacity", zIndex: 0 }}
    />
  );
}

/* ---------- 銷售表 ---------- */
/** 銷售表成交年份模式：全部／近1/2/3年（以資料最新年份為基準）／
 *  custom 逐年多選／range 自訂起訖年月區間（v1.12.34）。 */

export interface DetailField {
  label: string;
  value: ReactNode;
  color?: string;
  /** lg：總坪數／房屋坪／車位價／車位坪 18px 粗體放大；sm：備註長文 */
  size?: "lg" | "md" | "sm";
  muted?: boolean;
  span?: boolean;
}

export function DetailFields({ fields }: { fields: DetailField[] }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
      {fields.map((f) => (
        <div
          key={f.label}
          className={`flex min-w-0 items-baseline gap-1.5 ${f.span ? "col-span-2" : ""}`}
        >
          <span className="w-[52px] shrink-0 text-[13px] leading-snug text-[var(--dim)]">
            {f.label}
          </span>
          <span
            className={`tnum min-w-0 break-words leading-snug ${
              f.size === "lg"
                ? "text-[18px] font-extrabold"
                : f.size === "sm"
                  ? "text-sm font-normal leading-relaxed"
                  : "text-[16px] font-semibold"
            } ${f.muted ? "text-[var(--dim)]" : ""}`}
            style={f.color && !f.muted ? { color: f.color } : undefined}
          >
            {f.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ---------- Floating detail card ---------- */
export function DetailSheet({
  cell,
  entryTx,
  history,
  projectName,
  slug,
  anchor,
  excludeSpecial,
  structure,
  phantomCells = 0,
  notice,
  closing,
  onRequestClose,
  onClose,
}: {
  cell: Cell;
  /** 入口指定筆：手動點格＝該戶最新一筆、明細列＝該列那筆、
   *  最高／最低卡與王卡＝該卡那筆。Dialog 內切換只改本地
   *  viewTxId 查看狀態，永不寫回銷售表／明細列／王卡顯示。 */
  entryTx: Tx | undefined;
  /** 同戶歷次交易（舊到新）；多於一次才顯示歷次交易表。 */
  history: Tx[];
  projectName: string;
  slug: string;
  anchor: HTMLElement | null;
  excludeSpecial: boolean;
  structure: BuildingStructure;
  /** 位置未知的無此戶格數：未登錄格明細註明此格是否為無此戶待確認。 */
  phantomCells?: number;
  /** 銷售表無此格等短註：顯示在標題下方，不擋明細內容。 */
  notice?: string;
  /** 關閉動畫進行中：縮回被點的那一格後才真的 onClose 卸載。 */
  closing: boolean;
  /** 請求關閉（×／Esc／點外面／再點同一格）：先播收回動畫。 */
  onRequestClose: () => void;
  /** 真正卸載（收回動畫結束、減少動態、或格子已捲出畫面時）。 */
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  /* 捲動隔離（v1.29.4）：dialog 開著（含收回動畫）鎖背景，
     內部捲動 overscroll contain 不鏈到背景；拖曳照舊
     （touch-none＋pointer 拖移），歷次表橫滑照舊。 */
  useScrollLock(true);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  /* 拖曳 session：pointermove 只記待處理座標，rAF 合併後直接改
     transform（不 setState、不逐幀重渲染、不觸發 layout）；
     鬆手才把最終位置同步回 pos。 */
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseLeft: number;
    baseTop: number;
    width: number;
    cardH: number;
    pendingX: number;
    pendingY: number;
    raf: number | null;
    moved: boolean;
  } | null>(null);
  const draggedRef = useRef(false);
  useEffect(() => {
    draggedRef.current = false;
  }, [cell]);
  /* 歷次交易可點切換（v1.10.3，使用者要求）：Dialog 底下歷次列
     點任一列，上半部切換成該筆（日期／單價／總價／坪數車位／
     備註／特殊標示全跟著換），「本次查看」標記移到該列；只換
     Dialog 內部選取，不動 pos／拖曳位置、不重播進場 morph、
     不關閉、不捲回銷售表。預設選取＝入口指定那筆（銷售表格
     最新一筆／明細點的那列／最高最低卡／王卡賣出筆），換格或
     關閉再開回到預設；特殊交易／解約列也可點查看，統計口徑
     不受切換影響。 */
  const [viewTxId, setViewTxId] = useState<number | null>(entryTx?.id ?? null);
  useEffect(() => {
    setViewTxId(entryTx?.id ?? null);
  }, [cell, entryTx?.id]);
  /* 關閉即丟棄查看狀態（v1.10.4，使用者要求銷售表永遠呈現最新
     一筆）：開始收回動畫就把查看筆切回入口指定筆，縮回格子／
     明細列時落在上面的內容與該格（最新一筆）或該列一致，不讓
     切換過的舊交易蓋在銷售表格子上；卸載後狀態全丟，再開回到
     入口指定筆。銷售表本身固定取 latestTxByKey 最新一筆，
     與此處查看狀態完全分離，開著切換也不影響背後格子。 */
  useEffect(() => {
    if (closing) setViewTxId(entryTx?.id ?? null);
  }, [closing, entryTx?.id]);
  const viewTx = history.find((h) => h.id === viewTxId) ?? entryTx;
  /* 歷次表初始靠左（v1.12.15 使用者要求預設顯示左邊）：欄序
     不變，先看次數／時間／單價／總價，往右滑看漲跌膠囊完整。
     換戶／換入口筆才重置，dialog 內點列切換不重置捲動。 */
  const historyScrollRef = useRef<HTMLDivElement>(null);
  const historyScrollKey = `${cell.building}|${cell.unit}|${cell.floor}|${entryTx?.id ?? ""}|${history.length}`;
  useLayoutEffect(() => {
    const el = historyScrollRef.current;
    if (el) el.scrollLeft = 0;
  }, [historyScrollKey]);
  /* 從被點格子彈出／收回格子的 morph 動畫（使用者要求）：進場由
     anchor 格子的位置與大小展開到 dialog 定位，關閉反向縮回
     anchor 的位置與大小（拖動後關閉也收回原格）；減少動態直接開關。
     v1.9.62 重做（使用者指出消失時看不到縮回格子、框消失 lag）：
     舊版內容先淡出、空殼玻璃再縮，縮到格子時早已透明，看起來像
     直接消失。新版內容與外殼全程不透明一起縮，真的縮到格子大小
     後最後一小段才淡出落進格子；開啟同理從格子大小不透明展開。
     只動 transform／opacity 合成層；morph 期間暫停 backdrop blur
     改近不透明底（--glass-morph-bg），圖層可整層縮放不逐幀重採樣
     背景，靜止與拖曳的 Liquid Glass 外觀不變、結束即還原。 */
  const closingRef = useRef(closing);
  closingRef.current = closing;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;
  const enteredForRef = useRef<{ key: string; anchor: HTMLElement | null } | null>(
    null,
  );
  /* 進行中的 morph 動畫：只取消自己這組，不用 getAnimations() 全取消
     ——切換格子時關閉動畫 cleanup 在進場啟動後才跑，全取消會殺進場。 */
  const morphAnimsRef = useRef<Animation[]>([]);
  const morphingRef = useRef(false);
  /* 待播進場：place() 定位後先記下，pos commit 的 layout effect
     在 paint 前啟動，第一幀就從格子大小展開、不先閃完整 dialog。 */
  const pendingEnterRef = useRef<{ anchorRect: DOMRect | null } | null>(null);
  /* 上次定位的錨點位置（v1.12.21 dialog 跳動修正）：place()
     被 scroll／resize／重渲染重複呼叫時，錨點沒動就不重新
     定位，開啟位置一次到位、不二次跳動；錨點真的被捲動
     推走（>0.5px）才跟隨。 */
  const lastPlacedRef = useRef<{
    key: string;
    anchorLeft: number;
    anchorTop: number;
    width: number;
  } | null>(null);
  const restoreGlass = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.willChange = "";
    el.style.backdropFilter = "";
    el.style.setProperty("-webkit-backdrop-filter", "");
    el.style.background = "";
  }, []);
  const cancelMorph = useCallback(() => {
    morphAnimsRef.current.forEach((a) => a.cancel());
    morphAnimsRef.current = [];
    morphingRef.current = false;
    restoreGlass();
  }, [restoreGlass]);
  const startMorph = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.willChange = "transform, opacity";
    el.style.backdropFilter = "none";
    el.style.setProperty("-webkit-backdrop-filter", "none");
    el.style.background = "var(--glass-morph-bg)";
    morphingRef.current = true;
  }, []);
  /* 把 dialog 縮到 anchor 格子的 transform：縮放比例 = 格子／dialog
     版面尺寸（不設 0.16 下限，高度也真的縮到格子高），中心對中心
     平移，transform-origin 中心。版面尺寸用 offsetWidth/Height、
     中心用當下 rect 中心，進場中途關閉（已縮放）也算得準。 */
  const morphTransform = useCallback((anchorRect: DOMRect) => {
    const el = cardRef.current;
    if (!el) return "translate3d(0px, 0px, 0px) scale(1, 1)";
    const rect = el.getBoundingClientRect();
    const w = Math.max(1, el.offsetWidth);
    const h = Math.max(1, el.offsetHeight);
    const clampScale = (v: number) => Math.min(1.5, Math.max(0.02, v));
    const sx = clampScale(anchorRect.width / w);
    const sy = clampScale(anchorRect.height / h);
    /* 新 transform 套在版面中心上：版面中心 = 當下 rect 中心減目前
       transform 位移（進場中途關閉時 rect 已被進場位移推走，直接用
       rect 中心會把位移重複扣除、落點偏離格子）。 */
    const cur = getComputedStyle(el).transform;
    const m = cur === "none" ? null : new DOMMatrixReadOnly(cur);
    const layoutCx = rect.left + rect.width / 2 - (m?.e ?? 0);
    const layoutCy = rect.top + rect.height / 2 - (m?.f ?? 0);
    const dx = anchorRect.left + anchorRect.width / 2 - layoutCx;
    const dy = anchorRect.top + anchorRect.height / 2 - layoutCy;
    return `translate3d(${dx}px, ${dy}px, 0px) scale(${sx}, ${sy})`;
  }, []);
  const animateEnter = useCallback(
    (anchorRect: DOMRect | null) => {
      const el = cardRef.current;
      if (!el || closingRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      cancelMorph();
      startMorph();
      const from = anchorRect
        ? morphTransform(anchorRect)
        : "translate3d(0px, 8px, 0px) scale(0.97, 0.97)";
      const anims: Animation[] = [
        el.animate(
          [
            { transform: from },
            { transform: "translate3d(0px, 0px, 0px) scale(1, 1)" },
          ],
          { duration: SHEET_OPEN_MS, easing: SHEET_OPEN_EASING },
        ),
      ];
      /* 全程不透明（v1.12.31）：第一幀就是高不透明白底 dialog
         蓋住格子再長大，內容不延後淡入；無 anchor 也不先透明
         再變白，只做 transform 位移縮放。 */
      morphAnimsRef.current = anims;
      const [transformAnim] = anims;
      if (transformAnim) {
        transformAnim.onfinish = () => {
          if (morphAnimsRef.current !== anims) return;
          morphAnimsRef.current = [];
          morphingRef.current = false;
          restoreGlass();
          /* 開啟定位一次到位（v1.12.21 使用者指出 dialog 點開後
             位置會跳一下）：morph 結束不再補定位，起訖位置一致；
             捲動跟隨等下一次真的捲動事件才接手，不在動畫尾端
             二次定位造成跳動。 */
        };
      }
    },
    [morphTransform, cancelMorph, startMorph, restoreGlass],
  );
  /* 關閉動畫：closing 變 true 時縮回 anchor 格子（當下位置與大小，
     捲動後也對得上），播完才 onClose 卸載；中途改點另一格
     （closing 變回 false）取消收回、改播新格進場。
     用 layout effect 在 paint 前啟動，與被點格子選取框 overlay 的
     淡出（SelectedOverlay 同樣 layout effect、同時間同緩動）同一幀
     同步開始，框不再等 dialog 消失後才瞬間跳掉。
     透明度全程維持到縮至接近格子大小（offset 0.75）才淡出落進
     格子，縮回過程看得見；進場中途關閉從當下 transform 接續。 */
  useLayoutEffect(() => {
    if (!closing) return;
    const el = cardRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onCloseRef.current();
      return;
    }
    const computed = getComputedStyle(el);
    const fromTransform =
      computed.transform === "none"
        ? "translate3d(0px, 0px, 0px) scale(1, 1)"
        : computed.transform;
    const parsedOpacity = parseFloat(computed.opacity);
    const fromOpacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;
    const anchorRect =
      anchor && document.contains(anchor) ? anchor.getBoundingClientRect() : null;
    const anchorVisible =
      anchorRect != null &&
      anchorRect.bottom > 0 &&
      anchorRect.top < window.innerHeight &&
      anchorRect.right > 0 &&
      anchorRect.left < window.innerWidth;
    /* morphTransform 要在 cancelMorph 前算：它讀當下 transform 位移
       推版面中心，取消動畫後就讀不到了。 */
    const to =
      anchorVisible && anchorRect
        ? morphTransform(anchorRect)
        : "translate3d(0px, 8px, 0px) scale(0.97, 0.97)";
    cancelMorph();
    startMorph();
    const anims: Animation[] = [
      el.animate([{ transform: fromTransform }, { transform: to }], {
        duration: SHEET_CLOSE_MS,
        easing: SHEET_CLOSE_EASING,
        fill: "forwards",
      }),
      el.animate(
        anchorVisible
          ? [
              { opacity: fromOpacity, offset: 0 },
              { opacity: fromOpacity, offset: 0.75 },
              { opacity: 0, offset: 1 },
            ]
          : [
              { opacity: fromOpacity, offset: 0 },
              { opacity: 0, offset: 1 },
            ],
        { duration: SHEET_CLOSE_MS, easing: "ease-out", fill: "forwards" },
      ),
    ];
    morphAnimsRef.current = anims;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onCloseRef.current();
    };
    const [transformAnim] = anims;
    if (transformAnim) transformAnim.onfinish = finish;
    /* 保底：onfinish 沒觸發（分頁切換等）才靠定時器卸載。 */
    const timer = window.setTimeout(finish, SHEET_CLOSE_MS + 60);
    return () => {
      window.clearTimeout(timer);
      anims.forEach((a) => a.cancel());
      if (morphAnimsRef.current === anims) {
        morphAnimsRef.current = [];
        morphingRef.current = false;
        restoreGlass();
      }
    };
  }, [closing, anchor, morphTransform, cancelMorph, startMorph, restoreGlass]);
  /* pos commit 後、paint 前：有待播進場就立刻啟動（第一幀從格子
     位置展開）；否則清掉拖曳 transform，避免位移疊加或閃回原位。
     morph 進行中捲動跟隨定位不清除 will-change，避免圖層降級卡頓。
     拖曳中外觀與靜止一致，不降 backdrop blur／陰影／透明度
     （2026-12-15 使用者要求移除變透明效果）。 */
  useLayoutEffect(() => {
    const pending = pendingEnterRef.current;
    if (pending && !closingRef.current) {
      pendingEnterRef.current = null;
      animateEnter(pending.anchorRect);
      return;
    }
    if (dragRef.current || morphingRef.current) return;
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = "";
    el.style.willChange = "";
  }, [pos, animateEnter]);
  useEffect(
    () => () => {
      if (dragRef.current?.raf != null) cancelAnimationFrame(dragRef.current.raf);
    },
    [],
  );

  useEffect(() => {
    const place = () => {
      if (draggedRef.current || closingRef.current) return;
      const key = `${cell.building}|${cell.unit}|${cell.floor}|${entryTx?.id ?? ""}`;
      /* morph 進行中（同一格進場）暫停捲動跟隨定位：不在動畫
         期間改 left/top 觸發 layout＋整張 dialog 重渲染跟
         transform 動畫搶主執行緒；結束後 onfinish 補定位。
         換格（key 不同）不擋，新格進場照常排程。 */
      if (
        morphingRef.current &&
        enteredForRef.current?.key === key &&
        enteredForRef.current?.anchor === anchor
      )
        return;
      /* 同值不 setPos：place 會被 rAF／scroll 重複呼叫，
         位置沒變就不要重渲染整張 dialog。 */
      const setPosIfChanged = (next: { left: number; top: number; width: number }) =>
        setPos((prev) =>
          prev &&
          prev.left === next.left &&
          prev.top === next.top &&
          prev.width === next.width
            ? prev
            : next,
        );
      const width = Math.min(window.innerWidth * 0.9, 390);
      const cardH = cardRef.current?.offsetHeight ?? 320;
      if (!anchor || !document.contains(anchor)) {
        const last = lastPlacedRef.current;
        if (last?.key === key && last.width === width) return;
        lastPlacedRef.current = { key, anchorLeft: 0, anchorTop: 0, width };
        setPosIfChanged({ left: (window.innerWidth - width) / 2, top: 72, width });
        if (enteredForRef.current?.key !== key) {
          enteredForRef.current = { key, anchor: null };
          pendingEnterRef.current = { anchorRect: null };
        }
        return;
      }
      const r = anchor.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) {
        onClose();
        return;
      }
      /* 錨點沒動就不重新定位（v1.12.21）：重渲染／resize 事件
         重複呼叫 place 時，卡片高度或量測微差不得把已定位的
         dialog 再推一次；只有錨點真的被捲動推走才跟隨。 */
      const last = lastPlacedRef.current;
      if (
        last?.key === key &&
        last.width === width &&
        Math.abs(r.left - last.anchorLeft) < 0.5 &&
        Math.abs(r.top - last.anchorTop) < 0.5
      )
        return;
      lastPlacedRef.current = {
        key,
        anchorLeft: r.left,
        anchorTop: r.top,
        width,
      };
      const left = Math.max(
        8,
        Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 8),
      );
      const below = r.bottom + 8;
      const above = r.top - cardH - 8;
      const top =
        below + cardH <= window.innerHeight - 8 || above < 8
          ? Math.min(below, Math.max(8, window.innerHeight - cardH - 8))
          : above;
      setPosIfChanged({ left, top, width });
      // 進場動畫只在換格/換列時播一次（捲動跟隨定位不重播）：
      // 從被點格子的位置與大小彈出展開。
      if (
        enteredForRef.current?.key !== key ||
        enteredForRef.current?.anchor !== anchor
      ) {
        enteredForRef.current = { key, anchor };
        pendingEnterRef.current = { anchorRect: r };
      }
    };
    /* 只定位一次（v1.12.21）：不再 rAF 補定位——首幀量到的
       錨點與卡片高度（未定位時已用最終寬度渲染，見下方 style）
       就是 morph 終點，補定位只會讓 dialog 開啟後再跳一下。 */
    place();
    let ticking = false;
    const onMove = (e: Event) => {
      /* dialog 內部捲動不重新定位（背景已鎖定、格子沒動）。 */
      if (cardRef.current?.contains(e.target as Node)) return;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        place();
      });
    };
    // capture：捲動容器是 SDK root，scroll 事件不冒泡到 window，
    // 捕獲階段才收得到，dialog 才能跟著被點格子移動。
    window.addEventListener("scroll", onMove, { passive: true, capture: true });
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, { capture: true });
      window.removeEventListener("resize", onMove);
    };
  }, [anchor, cell, entryTx, history, onClose, animateEnter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onRequestCloseRef.current();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (cardRef.current?.contains(target)) return;
      if (target.closest("[data-cell-key]")) return;
      onRequestCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  const registered = cell.status === "registered";
  /* 換格／換列後、place() 定位完成前先隱藏，避免新內容先在舊位置
     閃一幀完整 dialog 再跳到新格彈出；定位 commit 的 layout effect
     啟動進場後才顯示（paint 前，不閃）。 */
  const sheetKey = `${cell.building}|${cell.unit}|${cell.floor}|${entryTx?.id ?? ""}`;
  const entering =
    enteredForRef.current?.key !== sheetKey ||
    enteredForRef.current?.anchor !== anchor;
  /* 兩欄欄位：只放有值欄位、缺值自動補位（房屋坪與總坪相同不重複
     列、無車位只列一欄），未公開以灰字標明不留空洞。總坪數藍、
     房屋坪草地綠、車位橘，色相拉開且都有標籤文字。 */
  const detailFields: DetailField[] = [];
  if (viewTx) {
    const tx = viewTx;
    const ping = pingSplit(tx);
    const estBadge = (bg: string) => (
      <span
        aria-hidden
        className="ml-1 inline-flex shrink-0 items-center rounded px-[5px] align-middle text-[11px] font-bold leading-4 text-white"
        style={{ background: bg }}
      >
        {ping.source}
      </span>
    );
    const categoryText = `${isSpecial(tx) ? specialLabel(tx) : (CATEGORY_LABEL[tx.category ?? "general"] ?? "一般")}${
      isSpecial(tx)
        ? excludeSpecial
          ? "（目前已剔除統計）"
          : "（目前計入統計）"
        : ""
    }`;
    detailFields.push(
      { label: "成交日期", value: rocToAd(tx.tradeDate) },
      {
        label: "格局",
        value:
          tx.rooms != null
            ? `${tx.rooms}房${tx.halls != null ? `${tx.halls}廳` : ""}${tx.baths != null ? `${tx.baths}衛` : ""}`
            : roomType(tx, slug),
      },
      { label: "樓層", value: `${tx.floor}F / ${tx.totalFloors ?? "—"}F` },
      { label: "類別", value: categoryText, span: isSpecial(tx) },
      tx.areaPing != null
        ? {
            label: "總坪數",
            value: `${fmt(tx.areaPing)}坪`,
            size: "lg",
            color: "var(--total-ping-text)",
          }
        : { label: "總坪數", value: "未顯示", size: "lg", muted: true },
    );
    if (ping.showHouse) {
      detailFields.push({
        label: "房屋坪",
        value: (
          <>
            {fmt(tx.housePing)}坪
          </>
        ),
        size: "lg",
        color: "var(--grass-text)",
      });
    }
    if (ping.noParking) {
      detailFields.push({ label: "車位", value: "無車位", muted: true });
    } else if (ping.hasSplit || hasParking(tx)) {
      detailFields.push(
        tx.parkingPriceWan != null && tx.parkingPriceWan > 0
          ? {
              label: "車位價",
              value: (
                <>
                  {fmtInt(tx.parkingPriceWan)}萬
                  {ping.estimate ? estBadge("var(--orange)") : null}
                </>
              ),
              size: "lg",
              color: "var(--orange)",
            }
          : { label: "車位價", value: "未公開", size: "lg", muted: true },
        ping.hasSplit
          ? {
              label: "車位坪",
              value: (
                <>
                  {fmt(tx.parkingPing)}坪
                </>
              ),
              size: "lg",
              color: "var(--orange)",
            }
          : { label: "車位坪", value: "未公開", size: "lg", muted: true },
      );
      const parkingType = parkingTypeLabel(tx);
      if (parkingType) {
        detailFields.push({
          label: "車位類型",
          value: parkingType,
          color: "var(--orange)",
        });
      }
    } else {
      detailFields.push({ label: "車位", value: "未公開", muted: true });
    }
    if (ping.source || parkingAltText(tx)) {
      detailFields.push({
        label: "車位來源",
        value: `${ping.source || "—"}${ping.source && !ping.source.includes("內政部") ? "（以此為主）" : ""}${parkingAltText(tx) ? `；並列 ${parkingAltText(tx)}` : ""}`,
        span: true,
      });
    }
    detailFields.push({ label: "來源", value: tx.source, span: true });
    if (tx.note) {
      detailFields.push({ label: "備註", value: <CollapsibleText text={tx.note} />, size: "sm", span: true });
    }
  }
  /* 特殊交易夾在中間註記：該列標「夾中間・不計」、緊接其後的一般列
     標「前筆特殊・不計」，表下註明第幾次與前後段；其餘特殊交易
     維持原「第 N 次…不計漲跌」註明，不與夾中間重複。 */
  const middleSpecialIds = new Set(middleSpecialTxs(history).map((t) => t.id));
  const historyFootnotes: string[] = [];
  history.forEach((h, i) => {
    if (middleSpecialIds.has(h.id)) {
      historyFootnotes.push(
        `第${i + 1}次${specialLabel(h)}夾在中間，第${i}→${i + 1}次與第${i + 1}→${i + 2}次都不計漲跌與轉手獲利。`,
      );
      return;
    }
    const prev = i > 0 ? history[i - 1] : undefined;
    if (!prev || middleSpecialIds.has(prev.id)) return;
    const reason = historyChange(h, prev).reason;
    if (reason) historyFootnotes.push(`第${i + 1}次${reason}。`);
  });
  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`${unitText(structure, cell.building, cell.unit, cell.floor, true)} 明細`}
      data-floating-panel="" data-floating-scroll="" className="glass-dialog fixed z-[80] max-h-[calc(100dvh-16px)] cursor-grab touch-none overflow-y-auto overscroll-contain rounded-3xl p-4 active:cursor-grabbing"
        onPointerDown={(e) => {
          if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
          if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
          /* 歷次表內橫滑是表格捲動、不是拖 dialog（v1.12.14）：
             表格區按下不啟動拖曳、不搶 pointer capture。 */
          if ((e.target as HTMLElement).closest(".history-scroll")) return;
          if (!pos) return;
          const el = e.currentTarget as HTMLElement;
          /* 按下就先提升合成圖層（will-change），第一幀拖曳
             不用等圖層建立＋首繪，跟手不頓；進場 morph 還在跑
             就先取消，避免動畫 transform 蓋掉拖曳位移。
             外觀與靜止一致，不降 backdrop blur／陰影。 */
          if (morphingRef.current) cancelMorph();
          el.style.willChange = "transform";
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            baseLeft: pos.left,
            baseTop: pos.top,
            width: pos.width,
            cardH: el.offsetHeight,
            pendingX: e.clientX,
            pendingY: e.clientY,
            raf: null,
            moved: false,
          };
          el.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || e.pointerId !== drag.pointerId) return;
          drag.pendingX = e.clientX;
          drag.pendingY = e.clientY;
          if (drag.raf != null) return;
          drag.raf = requestAnimationFrame(() => {
            drag.raf = null;
            const el = cardRef.current;
            if (!el || dragRef.current !== drag) return;
            const rawDx = drag.pendingX - drag.startX;
            const rawDy = drag.pendingY - drag.startY;
            if (!drag.moved && Math.hypot(rawDx, rawDy) < 3) return;
            if (!drag.moved) {
              drag.moved = true;
              draggedRef.current = true;
              /* 拖曳效能優化只保留 transform+rAF 與 will-change，
                 外觀與靜止一致（不降 backdrop blur／陰影／透明度）；
                 取消 morph 動畫避免 transform／內容透明度被動畫覆寫。 */
              cancelMorph();
              el.style.willChange = "transform";
            }
            const left = Math.max(
              8,
              Math.min(drag.baseLeft + rawDx, window.innerWidth - drag.width - 8),
            );
            const top = Math.max(
              8,
              Math.min(
                drag.baseTop + rawDy,
                window.innerHeight - Math.min(drag.cardH, 120) - 8,
              ),
            );
            el.style.transform = `translate3d(${left - drag.baseLeft}px, ${top - drag.baseTop}px, 0)`;
          });
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag || e.pointerId !== drag.pointerId) return;
          if (drag.raf != null) cancelAnimationFrame(drag.raf);
          dragRef.current = null;
          if (!drag.moved) {
            /* 純點按沒拖：收回按下時預提升的圖層。 */
            const el = cardRef.current;
            if (el) el.style.willChange = "";
            return;
          }
          const left = Math.max(
            8,
            Math.min(
              drag.baseLeft + (e.clientX - drag.startX),
              window.innerWidth - drag.width - 8,
            ),
          );
          const top = Math.max(
            8,
            Math.min(
              drag.baseTop + (e.clientY - drag.startY),
              window.innerHeight - Math.min(drag.cardH, 120) - 8,
            ),
          );
          /* 鬆手才同步最終位置；transform 由 pos 的 layout effect 清除 */
          setPos({ left, top, width: drag.width });
        }}
        onPointerCancel={(e) => {
          const drag = dragRef.current;
          if (!drag || e.pointerId !== drag.pointerId) return;
          if (drag.raf != null) cancelAnimationFrame(drag.raf);
          dragRef.current = null;
          if (!drag.moved) return;
          /* 取消時回到拖曳前位置（pos 未變，直接清 transform） */
          const el = cardRef.current;
          if (el) {
            el.style.transform = "";
            el.style.willChange = "";
          }
        }}
      style={
        pos
          ? {
              left: pos.left,
              top: pos.top,
              width: pos.width,
              visibility: entering ? "hidden" : undefined,
              pointerEvents: closing ? "none" : undefined,
            }
          : {
              /* 未定位先用最終寬度渲染（v1.12.21）：place() 量到的
                 卡片高度與定位後一致，top 一次算準、不二次跳動。
                 寬度與 place() 的 min(innerWidth*0.9, 390) 同式。 */
              left: "calc((100vw - min(90vw, 390px)) / 2)",
              top: 72,
              width: "min(90vw, 390px)",
              visibility: "hidden",
            }
      }
    >
      <div>
      <div className="flex select-none items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-base font-bold leading-tight">
            <UnitLabel building={cell.building} unit={cell.unit} floor={cell.floor} withBuilding structure={structure} />
          </h2>
          <p className="break-words text-xs leading-snug text-[var(--dim)]">{projectName}</p>
        </div>
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
          style={
            registered
              ? { background: "var(--success-bg)", color: "var(--success)" }
              : { background: "var(--gray-bg)", color: "var(--gray-tag)" }
          }
        >
          {registered ? "實價已登錄" : "未登錄"}
        </span>
        <button
          type="button"
          aria-label="關閉明細"
          onClick={onRequestClose}
          className="glass pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg leading-none"
        >
          <span aria-hidden>×</span>
        </button>
      </div>
      {notice && (
        <p
          className="mt-2 rounded-xl px-3 py-2 text-[13px] font-semibold leading-relaxed"
          style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
          role="status"
        >
          {notice}
        </p>
      )}
      {viewTx ? (
        <div className="mt-2">
          <div className="flex items-baseline gap-2">
            <span className="tnum text-2xl font-extrabold" style={{ color: "var(--unit-price)" }}>
              {fmt(viewTx.unitPriceWan, 1)}
            </span>
            <span className="whitespace-nowrap text-xs font-medium" style={{ color: "var(--unit-price)" }}>
              {unitPriceLabel(viewTx)}
              {parkingSourceLabel(viewTx) !== "" &&
                !parkingSourceLabel(viewTx).includes("內政部") && (
                <span
                  aria-hidden
                  className="ml-1 inline-flex shrink-0 items-center rounded px-[5px] align-middle text-[11px] font-bold leading-4 text-white"
                  style={{ background: "var(--orange)" }}
                >
                  車位{parkingSourceLabel(viewTx)}
                </span>
              )}
            </span>
            <span className="tnum ml-auto text-base font-bold">{fmtInt(viewTx.totalPriceWan)} 萬</span>
            {hasParking(viewTx) && (
              <span
                aria-label="有車位"
                className="flex h-5 w-5 items-center justify-center rounded border border-current text-[11px] font-bold"
              >
                P
              </span>
            )}
          </div>
          <DetailFields fields={detailFields} />
          {history.length > 1 && (
            <div className="mt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-base font-bold">歷次交易</h3>
                <span className="text-xs text-[var(--dim)]">點列切換查看・往右滑看漲跌</span>
              </div>
              {/* 歷次表水平捲動（v1.12.14、v1.12.15 預設左邊）：
                  欄序不變，初始靠左先看次數時間單價總價、
                  往右滑看漲跌膠囊完整；
                  次數欄凍結左側，表頭與列
                  同一捲動容器同步捲動。表格內橫滑不拖 dialog：
                  容器 stopPropagation＋dialog onPointerDown 排除
                  .history-scroll，touch-action pan-x pan-y 讓瀏覽器
                  依方向選表格橫捲或 dialog 直捲。底色改實底
                  var(--surface)，凍結次數欄實底才不透出滑過的文字。 */}
              <div
                className="tnum mt-2 w-full overflow-hidden rounded-xl"
                style={{
                  background: "var(--surface)",
                  containerType: "inline-size",
                }}
              >
                <div
                  ref={historyScrollRef}
                  role="region"
                  aria-label="歷次交易表，可水平捲動"
                  tabIndex={0}
                  className="history-scroll"
                  style={{ touchAction: "pan-x pan-y" }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <div style={{ width: "max-content", minWidth: "100%" }}>
                <div
                  aria-hidden
                  className="grid text-[clamp(10.5px,3.6cqw,12px)] text-[var(--dim)]"
                  style={{
                    gridTemplateColumns: HISTORY_TABLE_COLS,
                    background: "var(--surface2)",
                  }}
                >
                  <span
                    className="sticky left-0 z-[1] flex items-center justify-center whitespace-nowrap px-0.5 py-2 font-medium"
                    style={{
                      background: "var(--surface2)",
                      boxShadow: "1px 0 0 var(--border)",
                    }}
                  >
                    次數
                  </span>
                  <span className="flex items-center justify-center whitespace-nowrap px-0.5 py-2 font-medium">時間</span>
                  <span className="flex items-center justify-end whitespace-nowrap px-1 py-2 font-medium">單價（萬）</span>
                  <span className="flex items-center justify-end whitespace-nowrap px-1 py-2 font-medium">總價</span>
                  {/* pr-4：表頭右緣對齊膠囊右緣（列右內距＋›＋間距） */}
                  <span className="flex items-center justify-end whitespace-nowrap px-1 py-2 pr-4 font-medium">漲跌</span>
                </div>
                <div role="group" aria-label="同戶歷次交易，點列切換查看，可往右滑看漲跌">
                  {[...history].reverse().map((h, i) => {
                    const nth = history.length - i;
                    const prev = nth > 1 ? history[nth - 2] : undefined;
                    const change = prev ? historyChange(h, prev) : null;
                    const pct = change?.pct ?? null;
                    const diffWan = change?.diffWan ?? null;
                    const isMiddleSpecial = middleSpecialIds.has(h.id);
                    const afterMiddleSpecial =
                      !!prev && middleSpecialIds.has(prev.id) && !isMiddleSpecial;
                    const selected = h.id === viewTx.id;
                    /* 凍結次數欄實底：與列底色同色但不透明，橫滑時
                       滑過的時間／單價文字不透出；選取列藍底半透明，
                       疊在實底 surface 上合成同色。 */
                    const frozenBg = isSpecial(h)
                      ? SPECIAL_STRIPES
                      : selected
                        ? "linear-gradient(var(--blue-bg), var(--blue-bg)), var(--surface)"
                        : "var(--surface)";
                    return (
                      <button
                        key={h.id}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`查看第${nth}次交易，${rocToAd(h.tradeDate)}成交，總價 ${fmtInt(h.totalPriceWan)} 萬，單價 ${fmt(h.unitPriceWan, 1)} ${unitPriceLabel(h)}${prev ? (unitPriceBasisChangeNote(prev, h) ? `，${unitPriceBasisChangeNote(prev, h)}，總價不受影響` : "") : ""}${pct == null ? "" : pct > 0 ? `，上漲 ${pct.toFixed(1)}%（+${fmtInt(Math.abs(diffWan ?? 0))}萬）` : pct < 0 ? `，賠售 ${Math.abs(pct).toFixed(1)}%（-${fmtInt(Math.abs(diffWan ?? 0))}萬）` : "，持平"}${isSpecial(h) ? `，${specialLabel(h)}` : ""}${selected ? "，目前查看中" : ""}`}
                        onClick={() => setViewTxId(h.id)}
                        className={`grid min-h-[44px] w-full text-left text-[clamp(11px,3.7cqw,12px)] transition-opacity active:opacity-70 ${i > 0 ? "border-t border-[var(--border)]" : ""}`}
                        style={{
                          gridTemplateColumns: HISTORY_TABLE_COLS,
                          ...(isSpecial(h)
                            ? {
                                background: SPECIAL_STRIPES,
                                color: "var(--special-text)",
                                ...(selected
                                  ? {
                                      fontWeight: 600,
                                      boxShadow:
                                        "inset 3px 0 0 var(--accent), inset 0 0 0 2px var(--accent)",
                                    }
                                  : {}),
                              }
                            : selected
                              ? {
                                  background: "var(--blue-bg)",
                                  fontWeight: 600,
                                  boxShadow: "inset 3px 0 0 var(--accent)",
                                }
                              : {}),
                        }}
                      >
                        <span
                          className="sticky left-0 z-[1] flex items-center justify-center px-0.5 py-2.5"
                          style={{
                            background: frozenBg,
                            boxShadow: selected
                              ? "inset 3px 0 0 var(--accent), 1px 0 0 var(--border)"
                              : "1px 0 0 var(--border)",
                          }}
                        >
                          {nth}
                        </span>
                        <span className="flex flex-col items-center justify-center whitespace-nowrap px-0.5 py-2.5">
                          {rocToAd(h.tradeDate)}
                          {selected && (
                            <span
                              className="mt-0.5 block text-[10px] font-extrabold leading-tight"
                              style={{ color: "var(--accent)" }}
                            >
                              本次查看
                            </span>
                          )}
                          {isSpecial(h) && (
                            <span
                              className="mt-0.5 block text-[10px] font-bold leading-tight"
                              style={{ color: "var(--special-dim)" }}
                            >
                              {specialLabel(h)}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-col items-end justify-center whitespace-nowrap px-1 py-2.5">
                          <span>
                            {h.unitPriceWan != null ? `${fmt(h.unitPriceWan, 1)}萬` : "—"}
                          </span>
                          <span
                            className="text-[10px] font-semibold leading-tight"
                            style={{ color: "var(--dim)" }}
                          >
                            （{UNIT_PRICE_BASIS_LABEL[unitPriceBasis(h)]}）
                          </span>
                          {prev && unitPriceBasisChangeNote(prev, h) && (
                            <span
                              className="text-[10px] font-extrabold leading-tight"
                              style={{ color: "var(--yellow-tag)" }}
                            >
                              ⚠口徑變更
                            </span>
                          )}
                        </span>
                        <span className="flex items-center justify-end whitespace-nowrap px-1 py-2.5">
                          {fmtInt(h.totalPriceWan)}萬
                        </span>
                        <span className="flex items-center justify-end gap-0.5 whitespace-nowrap px-0.5 py-2.5 pr-1 font-semibold">
                          {pct == null && isMiddleSpecial ? (
                            <span
                              className="text-[11.5px] font-extrabold"
                              style={{ color: "var(--special-text)" }}
                            >
                              夾中間・不計
                            </span>
                          ) : pct == null && afterMiddleSpecial ? (
                            <span
                              className="text-[11.5px] font-extrabold"
                              style={{ color: "var(--special-text)" }}
                            >
                              前筆特殊・不計
                            </span>
                          ) : pct == null ? (
                            <span className="font-normal text-[var(--dim)]">-</span>
                          ) : pct > 0 ? (
                            <HistoryChangeBadge kind="up" pct={pct} diffWan={diffWan} />
                          ) : pct < 0 ? (
                            <HistoryChangeBadge kind="down" pct={pct} diffWan={diffWan} />
                          ) : (
                            <span className="text-[var(--dim)]">0.0%</span>
                          )}
                          <span aria-hidden className="text-sm leading-none text-[var(--dim)]"><ChevronIcon dir="right" /></span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                  </div>
                </div>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
                總價與前一次相比（含車位），未扣稅費、裝潢。每筆單價下方標口徑（扣車位／含車位未拆／無車位／車位未公開）；與前筆口徑不同標「⚠口徑變更」，如前筆扣車位→最新含車位未拆，單價不可直接比、不要誤讀漲跌，總價不受影響。
                {historyFootnotes.join("")}
              </p>
            </div>
          )}
        </div>
      ) : registered ? (
        <p className="mt-2 text-sm leading-relaxed">
          此戶已在實價登錄揭露（銷售表標示已登錄），逐筆明細待完整匯入後顯示價格。
        </p>
      ) : (
        <div className="mt-2">
          <p className="text-sm leading-relaxed">此戶在銷售表為空白，尚無實價登錄揭露。</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            未登錄不等於未售：可能已售但尚未申報或揭露。
          </p>
          {phantomCells > 0 && (
            <p className="mt-1 text-sm" style={{ color: "var(--orange)" }}>
              此銷售表有 {phantomCells} 格為無此戶位置、位置待查證，此格是否為無此戶待確認，不計入未登錄統計。
            </p>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

/* 被點開明細那格／那列的選取標示（黑色細框 3px＋半透明加深底）獨立
   overlay 圖層：開啟時淡入、dialog 收回時與縮放同時間同緩動淡出
   （WAAPI opacity 合成層，不動格子 background／boxShadow 重繪）。
   舊版選取框是格子本身的 background＋boxShadow，dialog 消失卸載後
   才瞬間跳掉（綠色漲跌框還從內圈跳回外圈），看起來 lag；overlay
   淡出時底下格子原本的底色與漲跌框逐漸透出，落點銜接順。
   不蓋文字（v1.9.63 使用者截圖某案己 A10-13F 按下後格子資料不見）：
   overlay 底色一律半透明（--selected-bg／--selected-overlay），
   絕不用不透明底；overlay 明確 zIndex 0，格子／明細列文字容器
   relative z-[1]、徽章 z-10 以上，文字全程在 overlay 之上可見
   （iOS 合成層曾把不透明 overlay 畫到文字上面）。 */
