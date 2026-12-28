import { useCallback, useLayoutEffect, useRef } from "react";
import { Pagination as SharedPagination } from "../shared/Pagination";
import { pageScrollTop, pageScroller, scrollPageBy, scrollPageTo } from "../lib/scroll";

export function PaginationBar({
  page,
  totalPages,
  total,
  perPage,
  onPage,
  onPerPage,
  onCaptureAnchor,
  barId = "pagination-bar",
}: {
  page: number;
  totalPages: number;
  total: number;
  perPage: number;
  onPage: (p: number) => void;
  onPerPage: (n: number) => void;
  /** pointer 按下當下（瀏覽器 focus 捲動前）記錄分頁列位置，換頁後還原。 */
  onCaptureAnchor?: (bar: HTMLElement) => void;
  /** 同一頁有多組分頁（捷運地圖步行清單＋版號歷程）時各給 id，
   *  換頁錨點才找得到自己那一列。 */
  barId?: string;
}) {
  const start = total === 0 ? 0 : perPage === 0 ? 1 : (page - 1) * perPage + 1;
  const end = perPage === 0 ? total : Math.min(total, page * perPage);
  return (
    <div
      id={barId}
      data-avoid-go-top=""
      className="border-t border-[var(--border)] px-1 py-2.5"
      onPointerDownCapture={(e) => onCaptureAnchor?.(e.currentTarget)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="tnum text-sm text-[var(--dim)]">
          {start}–{end}，共 {total} 筆
        </span>
        <label className="flex items-center gap-1 text-sm text-[var(--dim)]">
          每頁
          <select
            aria-label="每頁筆數"
            value={perPage}
            onChange={(e) => onPerPage(Number(e.target.value))}
            className="h-9 rounded-full bg-[var(--surface2)] px-2 text-sm font-medium text-[var(--text)]"
          >
            <option value={10}>10</option>
            <option value={30}>30</option>
            <option value={50}>50</option>
            <option value={0}>全部</option>
          </select>
          筆
        </label>
      </div>
      <div className="mt-2">
        <SharedPagination page={page} pageCount={totalPages} onPage={onPage} />
      </div>
    </div>
  );
}

/** 換頁捲動保持（v1.9.16 成交明細、版號歷程同款，v1.16.7 抽
 *  共用 hook，捷運地圖步行清單第三處使用）：根源是 iOS 點按
 *  focus 捲動＋新頁列高不同觸發瀏覽器捲動錨定位移，分頁列被
 *  拉離原位置。pointerdown 當下先記分頁列 viewport Y，換頁
 *  render 後同步還原，再延遲檢查幾次攔截遲到的 focus 跳動；
 *  使用者自己捲動（touch/wheel）立即取消還原，不跟手勢打架。
 *  鍵盤操作沒有 pointer 錨點，不還原、不 blur，焦點留在按鈕上。
 *  短頁（最後一頁筆數少）總高不足、分頁列物理上留不住原位時，
 *  改捲到清單容器頂部看新頁第一列（fallbackOffset 為置頂列
 *  避讓高度），不夾到頁面最底部。清單容器預設找最近 section，
 *  容器不是 section 時在卡片上加 data-pagination-anchor-fallback。 */
export function usePaginationAnchor({
  barId = "pagination-bar",
  page,
  perPage,
  fallbackOffset = 64,
}: {
  barId?: string;
  page: number;
  perPage: number;
  fallbackOffset?: number;
}) {
  const pageAnchorRef = useRef<{ y: number } | null>(null);
  const anchorTimersRef = useRef<number[]>([]);
  const capturePageAnchor = useCallback((bar: HTMLElement) => {
    pageAnchorRef.current = { y: bar.getBoundingClientRect().top };
  }, []);
  const restorePageAnchor = useCallback(() => {
    const anchor = pageAnchorRef.current;
    if (!anchor) return;
    const bar = document.getElementById(barId);
    if (!bar) return;
    const scroller = pageScroller();
    const maxScroll = scroller
      ? scroller.scrollHeight - scroller.clientHeight
      : document.documentElement.scrollHeight - window.innerHeight;
    // 把分頁列留在原 viewport Y 需要的 scrollTop
    const target = bar.getBoundingClientRect().top + pageScrollTop() - anchor.y;
    if (target > maxScroll + 1) {
      const container = bar.closest(
        "[data-pagination-anchor-fallback], section",
      );
      if (container) {
        const top =
          container.getBoundingClientRect().top + pageScrollTop() - fallbackOffset;
        scrollPageTo(Math.max(0, top));
        return;
      }
    }
    const delta = bar.getBoundingClientRect().top - anchor.y;
    if (Math.abs(delta) > 0.5) scrollPageBy(delta);
  }, [barId, fallbackOffset]);
  const scheduleAnchorRestore = useCallback(() => {
    if (!pageAnchorRef.current) return;
    anchorTimersRef.current.forEach((t) => window.clearTimeout(t));
    const cleanup = () => {
      window.removeEventListener("touchstart", cancel, true);
      window.removeEventListener("wheel", cancel, true);
    };
    const cancel = () => {
      anchorTimersRef.current.forEach((t) => window.clearTimeout(t));
      anchorTimersRef.current = [];
      pageAnchorRef.current = null;
      cleanup();
    };
    window.addEventListener("touchstart", cancel, true);
    window.addEventListener("wheel", cancel, true);
    requestAnimationFrame(() => {
      restorePageAnchor();
      requestAnimationFrame(restorePageAnchor);
    });
    anchorTimersRef.current = [80, 250].map((ms) =>
      window.setTimeout(restorePageAnchor, ms),
    );
    anchorTimersRef.current.push(
      window.setTimeout(() => {
        pageAnchorRef.current = null;
        cleanup();
      }, 400),
    );
  }, [restorePageAnchor]);
  useLayoutEffect(() => {
    restorePageAnchor();
    // 只在換頁／每頁筆數改變時還原；restorePageAnchor 讀 ref 不需入 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, perPage]);
  /** 換頁／改每頁筆數後呼叫：pointer 操作先 blur，避免 iOS 之後
   *  又把焦點元素捲進畫面拉走位置，再排程錨點還原。 */
  const afterPageChange = useCallback(() => {
    if (!pageAnchorRef.current) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    scheduleAnchorRestore();
  }, [scheduleAnchorRestore]);
  return { capturePageAnchor, afterPageChange };
}

/* ---------- Detail sheet ---------- */
/** 學區精簡顯示：列上只留「國小：○○國小　國中：○○國中」，里別推定/門牌/學年度/來源等
 *  額外資訊收進 ⓘ 浮層完整保留；未查證顯示「待查證」，不猜。 */
