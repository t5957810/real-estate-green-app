import { useEffect, useRef, useState, type ReactNode } from "react";
import { useScrollLock } from "../lib/scroll";
import { CloseIcon } from "./GlyphIcons";

export function InfoPopover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /* 捲動隔離（v1.29.4）：ⓘ 開著鎖背景、內容自捲、標題固定。 */
  useScrollLock(open);
  /* 面板 fixed 浮出（v1.19.1）：搜尋卡置頂展開時卡內可捲動，
     absolute 面板會被卡裁切；改 fixed 對齊 ⓘ 按鈕、左右夾在
     畫面內、下方不足往上展開，開著捲頁跟著重新量測。 */
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(320, vw - 48);
      const left = Math.min(
        Math.max(16, rect.right - width),
        Math.max(16, vw - width - 16),
      );
      const spaceBelow = vh - rect.bottom - 18;
      const spaceAbove = rect.top - 18;
      const next =
        spaceBelow < 280 && spaceAbove > spaceBelow
          ? {
              bottom: vh - rect.top + 4,
              left,
              width,
              maxHeight: Math.max(180, spaceAbove),
            }
          : {
              top: rect.bottom + 4,
              left,
              width,
              maxHeight: Math.max(180, spaceBelow),
            };
      /* 位置沒變不 setPos（v1.29.4）：避免捲動時反覆重渲染
         面板、iOS 捲動指示器跟著閃。 */
      setPos((prev) =>
        prev &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    };
    measure();
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", measure);
    /* 面板內部捲動不重新量測（背景已鎖定、錨點沒動）。 */
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      measure();
    };
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open]);
  return (
    <span ref={wrapRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={`${label}說明`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="pressable -my-2 -mr-2 flex h-10 w-9 items-center justify-center rounded-full text-[var(--accent)]"
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="7.6" r="1.35" fill="currentColor" />
          <path d="M12 11v5.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`${label}說明`}
          data-floating-panel=""
          className="glass-dialog pop-enter fixed z-[80] flex flex-col overflow-hidden rounded-2xl p-3.5 text-left"
          style={
            pos
              ? {
                  top: pos.top,
                  bottom: pos.bottom,
                  left: pos.left,
                  width: pos.width,
                  maxHeight: pos.maxHeight,
                }
              : { visibility: "hidden" }
          }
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
            className="tnum mt-2 min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain text-[13px] leading-snug text-[var(--dim)]"
          >
            {children}
          </div>
        </div>
      )}
    </span>
  );
}
