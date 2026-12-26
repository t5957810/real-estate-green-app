// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：Overlay 浮層基礎（2026-12-22 使用者定版抽 Toast／Dialog／
// 返回／回到頂部同批收斂；原 useScrollIsolation／usePanelClamp 住在
// MultiSortPanel.tsx，Dialog 等浮層也要用，移出成單一來源避免各工具複製）。
// 內容：捲動隔離（展開鎖背景、面板只捲自己、關閉還原位置）、展開面板
// 夾回畫面內（安全邊距 12px、靠底封頂清單內捲）、頁面捲動容器尋找
// （findPageScroller／pageScrollTop／scrollPageTo，六工具 findScroller／
// pageScroller 多處重複收斂成這一份）。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），改規格改來源再跑同步。
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/* 頁面捲動容器：Muse Space 捲的是 [data-generated-space-root] 而非
   window；找不到時退回 document.scrollingElement。 */
export function findPageScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-generated-space-root]")
    ?? (document.scrollingElement as HTMLElement | null);
}
export function pageScrollTop(): number {
  return findPageScroller()?.scrollTop ?? window.scrollY;
}
export function scrollPageTo(top: number, behavior: ScrollBehavior = "smooth") {
  const el = findPageScroller();
  if (el) el.scrollTo({ top, behavior });
  else window.scrollTo({ top, behavior });
}

/* 浮動物件捲動隔離（共用）：展開期間鎖定背景捲動，手指在面板上滑只捲
   面板內部清單；多層浮層計數疊加，最後一層關閉才解鎖，解鎖只還原
   overflow 不動位置（關閉還原展開前位置、不跳頂）。 */
let scrollLockCount = 0;
let scrollLockedEl: HTMLElement | null = null;
let scrollLockPrevOverflow = "";
let scrollLockPrevOverscroll = "";
export function useScrollIsolation(open: boolean) {
  useEffect(() => {
    if (!open) return;
    if (scrollLockCount === 0) {
      const el = document.querySelector<HTMLElement>("[data-generated-space-root]")
        ?? (document.scrollingElement as HTMLElement | null);
      scrollLockedEl = el;
      if (el) {
        const top = el.scrollTop;
        scrollLockPrevOverflow = el.style.overflow;
        scrollLockPrevOverscroll = el.style.overscrollBehavior;
        el.style.overflow = "hidden";
        el.style.overscrollBehavior = "none";
        if (el.scrollTop !== top) el.scrollTop = top;
      }
    }
    scrollLockCount += 1;
    return () => {
      scrollLockCount -= 1;
      if (scrollLockCount === 0 && scrollLockedEl) {
        scrollLockedEl.style.overflow = scrollLockPrevOverflow;
        scrollLockedEl.style.overscrollBehavior = scrollLockPrevOverscroll;
        scrollLockedEl = null;
      }
    };
  }, [open]);
}

/* 展開面板夾回畫面內（共用）：量測面板實際位置，超出左右／上下安全邊距
   （12px）就平移回來；面板比畫面還高時封頂高度，內部清單自己捲到底。
   重量時機涵蓋開啟、每次 host render 後（點選項改膠囊文字／徽章／換行
   必經）、面板與錨點 ResizeObserver、觸發列 MutationObserver（膠囊文字
   增減造成換行位移，面板尺寸不變 RO 不觸發，舊版因此跑位被裁）、捲動
   （capture）、視窗與 visualViewport resize；結果沒變不 setState。 */
export function usePanelClamp(open: boolean) {
  const elRef = useRef<HTMLElement | null>(null);
  const shiftRef = useRef({ x: 0, y: 0 });
  const maxHRef = useRef<number | null>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [maxH, setMaxH] = useState<number | null>(null);
  const measureRef = useRef<() => void>(() => {});
  measureRef.current = () => {
    const el = elRef.current;
    if (!el || !open) return;
    /* 未變形位置用 offsetParent rect＋offsetLeft/Top 算：pop 動畫
       縮放／位移與夾回 translate 都不影響，量測結果穩定；舊版用
       面板 rect 中心反推，靠底封頂高度跟著動畫每幀變、量測又在
       每次 render 後跑，setState 迴圈爆 React 最大更新深度整頁
       空白（房地產 App 實測）。 */
    const parent = el.offsetParent as HTMLElement | null;
    const pr = parent?.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const left = (pr?.left ?? 0) + el.offsetLeft;
    const right = left + el.offsetWidth;
    let x = 0;
    if (right > vw - 12) x = vw - 12 - right;
    if (left + x < 12) x = 12 - left;
    const avail = Math.max(160, vh - 24);
    const top = (pr?.top ?? 0) + el.offsetTop;
    /* 靠底部展開優先封頂面板高度（清單內捲）保持錨在觸發鈕下方；
       下方空間太小（<280px）才向上收。cap 只依下方空間算、不看
       目前高度：舊版以「目前高度超界才封頂」判斷，封頂後高度剛
       好不超界就解除、再超界再封頂，量測迴圈爆更新深度。面板
       本來就矮時 maxHeight 大於自然高無副作用。 */
    const spaceBelow = vh - 12 - top;
    const cap = spaceBelow >= 280 ? Math.min(avail, Math.max(160, spaceBelow)) : avail;
    if (maxHRef.current == null || Math.abs(maxHRef.current - cap) > 0.5) {
      maxHRef.current = cap;
      setMaxH(cap);
    }
    const h = Math.min(el.offsetHeight, cap);
    let y = 0;
    if (top + h > vh - 12) y = vh - 12 - (top + h);
    if (top + y < 12) y = 12 - top;
    if (Math.abs(x - shiftRef.current.x) > 0.5 || Math.abs(y - shiftRef.current.y) > 0.5) {
      shiftRef.current = { x, y };
      setShift({ x, y });
    }
  };
  useLayoutEffect(() => {
    if (open) measureRef.current();
  });
  useLayoutEffect(() => {
    if (!open) {
      shiftRef.current = { x: 0, y: 0 };
      maxHRef.current = null;
      setShift({ x: 0, y: 0 });
      setMaxH(null);
      return;
    }
    const el = elRef.current;
    if (!el) return;
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => measureRef.current());
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    const row = el.parentElement?.parentElement;
    const mo = row ? new MutationObserver(schedule) : null;
    if (row && mo) mo.observe(row, { childList: true, subtree: true, characterData: true });
    const t = window.setTimeout(schedule, 300);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    return () => {
      ro.disconnect();
      mo?.disconnect();
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }, [open]);
  return {
    ref: (el: HTMLElement | null) => { elRef.current = el; },
    style: {
      ...(shift.x || shift.y ? { translate: `${shift.x}px ${shift.y}px` } : {}),
      ...(maxH ? { maxHeight: `${maxH}px` } : {}),
    } as CSSProperties,
  };
}

