import { useLayoutEffect, useState, type CSSProperties } from "react";

export const SHEET_OPEN_MS = 200;
export const SHEET_CLOSE_MS = 170;
export const SHEET_OPEN_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
export const SHEET_CLOSE_EASING = "cubic-bezier(0.55, 0, 1, 0.45)";

/* 頁面捲動容器：SDK 把 [data-generated-space-root] 設成 position:fixed +
   overflow:auto，真正捲動的是這個容器、不是 window（window.scrollY 永遠
   是 0）。所有讀捲動位置/捲動頁面的地方都走這組 helper，找不到容器時
   才退回 window。 */
export function pageScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-generated-space-root]");
}
export function pageScrollTop(): number {
  return pageScroller()?.scrollTop ?? window.scrollY;
}
export function scrollPageTo(top: number, behavior: ScrollBehavior = "auto") {
  const el = pageScroller();
  if (el) el.scrollTo({ top, behavior });
  else window.scrollTo({ top, behavior });
}
export function scrollPageBy(delta: number) {
  const el = pageScroller();
  if (el) el.scrollBy({ top: delta, behavior: "instant" as ScrollBehavior });
  else window.scrollBy({ top: delta, behavior: "instant" as ScrollBehavior });
}

/* ---------- 浮動物件捲動隔離（v1.29.4 使用者回報、小工具設計
   v3.0.32 定版）：展開浮動面板／選單／dialog 時，手指在面板上
   滑動只捲面板內部清單，背景不得跟著滑（舊版背景跟滑、面板
   項目反而捲不到底）。做法三件套：面板自有捲動容器＋
   overscroll-behavior: contain（捲到底不鏈到背景）、展開期間
   useScrollLock 鎖定頁面捲動容器、搜尋框與底部按鈕列固定在
   捲動區外不跟捲。鎖定計數式可巢狀（…選單開著再開查核明細、
   明細 dialog 上再開 ⓘ 都只鎖一份，最後一個關閉才還原）；
   關閉還原開啟前的捲動位置，不跳回頂部。鎖的是 SDK root
   捲動容器（真正捲動的那個），html／body 一併鎖防 iOS
   橡皮筋鏈到宿主；桌機捲軸消失的寬度以 padding-right 補回，
   版面不橫移。 */
export let scrollLockCount = 0;
export let scrollLockSaved: {
  scroller: HTMLElement | null;
  scrollTop: number;
  windowScrollY: number;
  scrollerOverflow: string;
  scrollerOverscroll: string;
  scrollerPaddingRight: string;
  htmlOverflow: string;
  bodyOverflow: string;
} | null = null;
export function lockPageScroll() {
  scrollLockCount += 1;
  if (scrollLockCount > 1) return;
  const scroller = pageScroller();
  scrollLockSaved = {
    scroller,
    scrollTop: scroller?.scrollTop ?? 0,
    windowScrollY: window.scrollY,
    scrollerOverflow: scroller?.style.overflow ?? "",
    scrollerOverscroll: scroller?.style.overscrollBehavior ?? "",
    scrollerPaddingRight: scroller?.style.paddingRight ?? "",
    htmlOverflow: document.documentElement.style.overflow,
    bodyOverflow: document.body.style.overflow,
  };
  if (scroller) {
    const scrollbarWidth = scroller.offsetWidth - scroller.clientWidth;
    scroller.style.overflow = "hidden";
    scroller.style.overscrollBehavior = "none";
    if (scrollbarWidth > 0) {
      const prev =
        parseFloat(getComputedStyle(scroller).paddingRight) || 0;
      scroller.style.paddingRight = `${prev + scrollbarWidth}px`;
    }
  }
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
}
export function unlockPageScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0 || !scrollLockSaved) return;
  const saved = scrollLockSaved;
  scrollLockSaved = null;
  if (saved.scroller) {
    saved.scroller.style.overflow = saved.scrollerOverflow;
    saved.scroller.style.overscrollBehavior = saved.scrollerOverscroll;
    saved.scroller.style.paddingRight = saved.scrollerPaddingRight;
    /* 還原開啟前位置：overflow hidden 期間 scrollTop 本就保留，
       這裡再寫回一次保險（內容高度曾變動被夾住時以原位置為準，
       超出新高度由瀏覽器自然夾到最底，不跳頂部）。 */
    if (saved.scroller.scrollTop !== saved.scrollTop)
      saved.scroller.scrollTop = saved.scrollTop;
  }
  document.documentElement.style.overflow = saved.htmlOverflow;
  document.body.style.overflow = saved.bodyOverflow;
  if (window.scrollY !== saved.windowScrollY)
    window.scrollTo(0, saved.windowScrollY);
}
/** 浮動物件展開期間鎖背景捲動（active 為展開狀態；只在展開
 *  期間掛載的元件傳 true）。layout effect 在 paint 前上鎖，
 *  面板第一幀背景就不會先滑一下。 */
export function useScrollLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    lockPageScroll();
    return unlockPageScroll;
  }, [active]);
}
/** 浮動選單／dialog／面板是否開著（v1.39.1 使用者要求：點開
 *  這種浮動式選單時 go top 不要出現，避免擋住面板右下「完成」
 *  等按鈕；關閉還原）。浮層來自多處（本地面板、共用多選／
 *  排序／ⓘ／選單、portal dialog），不逐處接狀態，改認 DOM
 *  標記：data-floating-panel（面板／選單／popover，明細浮動
 *  控制組與走勢小卡開著時也掛）、role dialog／alertdialog／
 *  menu、aria-modal。MutationObserver 只在異動牽涉浮層節點或
 *  標記屬性時才重查，捲動與一般重渲染不觸發整頁查詢；回呼
 *  在 paint 前執行，面板出現同一幀 go top 就消失不先擋一下。 */
export const FLOATING_LAYER_SELECTOR =
  '[data-floating-panel], [role="dialog"], [role="alertdialog"], [role="menu"], [aria-modal="true"]';
export function useFloatingLayerOpen(): boolean {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const check = () =>
      setOpen(!!document.querySelector(FLOATING_LAYER_SELECTOR));
    check();
    const touchesLayer = (node: Node) =>
      node instanceof Element &&
      (node.matches(FLOATING_LAYER_SELECTOR) ||
        !!node.querySelector(FLOATING_LAYER_SELECTOR));
    const observer = new MutationObserver((mutations) => {
      const relevant = mutations.some(
        (m) =>
          m.type === "attributes" ||
          [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)].some(
            touchesLayer,
          ),
      );
      if (relevant) check();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-floating-panel", "role", "aria-modal"],
    });
    return () => observer.disconnect();
  }, []);
  return open;
}
/** absolute 浮動面板（錨在按鈕下方）展開時量測：下方空間不足
 *  放不下整片時，改往上展開或把高度夾到可用空間，面板內部
 *  清單自己捲（v1.29.4 捲動隔離配套：背景鎖定後面板超出
 *  畫面底的部分捲不到，必須在展開當下就夾進畫面）。回傳要
 *  疊到面板 style 的覆寫；量測在 paint 前完成不閃。 */
export function usePanelFit(
  active: boolean,
  panelRef: { current: HTMLElement | null },
): CSSProperties {
  const [fit, setFit] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!active) {
      setFit({});
      return;
    }
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (rect.bottom <= vh - 8) return;
    const anchor = el.parentElement?.getBoundingClientRect();
    const spaceAbove = anchor ? anchor.top - 8 : 0;
    const spaceBelow = anchor ? vh - anchor.bottom - 8 : vh - rect.top - 8;
    if (spaceAbove > spaceBelow && spaceAbove >= 160) {
      setFit({
        top: "auto",
        bottom: "calc(100% + 4px)",
        marginTop: 0,
        maxHeight: Math.max(160, spaceAbove),
      });
    } else {
      setFit({ maxHeight: Math.max(160, vh - rect.top - 8) });
    }
  }, [active, panelRef]);
  return fit;
}

/* SPA 檢視狀態（sessionStorage，只存這個分頁）：目前社區頁、捲動位置、
   首頁搜尋/縣市、明細篩選偏好與分頁。背景匯入只失效該社區查詢、原地
   合併，不重載整頁；萬一宿主整頁重載（新版部署/資料寫入觸發），重載後
   直接還原原社區頁與捲動/篩選，不閃回首頁。主動點進社區/返回首頁時
   捲動與分頁照舊歸零（open/back 明確清掉），只有重載才還原。 */
/** 獲利率比較時間區間：轉手時間看該組最後一筆（賣出）成交日，
 *  買入時間看該組第一筆（買進）成交日，兩條件同時生效（AND）。
 *  買入時間為單一下拉選單：全部年份，或「YYYY年後買入」
 *  （from:YYYY，買入日在 YYYY/1/1 含以後），預設 2024 年後買入
 *  （房價轉折點）。選項年份動態依實際買入年份決定（社區頁看
 *  本社區、外層看目前勾選／篩選到的社區）：最早買入年到今年，
 *  不顯示資料還沒那麼久的年份；相鄰年份組數相同只保留較晚的
 *  有變化邊界年份；目前已選年份即使被修剪也保留顯示。 */
/** 時間區間（轉手／成交共用）：全部／近1／2／3年常用選項，
 *  或自訂起訖年月 custom:YYYY-MM:YYYY-MM（v1.12.33 使用者要求：
 *  除了近三年常用選項，時間區間可以選擇）。自訂含起始月與結束月
 *  整月；值直接存既有偏好鍵（session＋伺服器），舊值不變。 */
