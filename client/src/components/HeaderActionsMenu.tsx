import { useEffect, useRef, useState } from "react";
import { StopIcon } from "../shared/StopIcon";
import { CameraIcon } from "../shared/CameraIcon";
import { Toggle as SharedToggle } from "../shared/Toggle";
import { pageScroller, useScrollLock } from "../lib/scroll";
import { useExportScreenshot } from "../lib/export";
import { HEADER_ROUND_BUTTON_CLASS, ProgressRing, type ActionPhase, type ToastFn } from "./ActionProgress";
import { VerificationTag } from "./VerificationTag";
import type { ProjInfo } from "../types";
import { CloseIcon } from "./GlyphIcons";
import { SdlcPanel } from "./SdlcPanel";

function EllipsisIcon() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="19" cy="12" r="1.9" />
    </svg>
  );
}

/** 重新整理／更新圖示（選單項用）：圓弧箭頭，與相機圖示同線寬。 */
function RefreshIcon() {
  return (
    <svg
      aria-hidden
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

/** 開發流程圖示（選單項用）：節點連線，與其他選單圖示同線寬。 */
function FlowIcon() {
  return (
    <svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5" cy="6" r="2.4" />
      <circle cx="19" cy="6" r="2.4" />
      <circle cx="12" cy="18" r="2.4" />
      <path d="M7.4 6h9.2M6.2 8.2l4 7.4M17.8 8.2l-4 7.4" />
    </svg>
  );
}

/** 標題列按鈕組（截圖匯出共用定版，2026-12-20）：
 *  頁面名稱旁相機按鈕（CameraIcon 定版）是截圖匯出入口，執行中
 *  變 StopIcon 定版＋進度環、再按一次停止；右邊 … 選單只留
 *  重新整理（首頁）／更新社區資料（社區頁）與資料查核，選單項
 *  執行中變停止態，再點一次停止，… 顯示進度環與紅點。
 *  點選單外、捲動頁面或按 Esc 關閉；面板不透明白底不透字、
 *  不入截圖（data-export-exclude）。 */
export interface HeaderMenuSecondAction {
  /** 閒置標籤：重新整理／更新社區資料。 */
  label: string;
  idleSub?: string;
  /** 執行中（pending／checking）標籤：停止重新整理／停止查證更新… */
  pendingLabel: string;
  pendingSub?: string;
  completingLabel: string;
  completingErrorLabel: string;
  phase: ActionPhase;
  onSelect: () => void;
}

export function HeaderActionsMenu({
  baseName,
  toast,
  second,
  verification,
  darkMode,
  onDarkModeChange,
  virtualScroll,
  onVirtualScrollChange,
}: {
  /** 匯出檔名前綴：社區名稱，或首頁的社區列表／獲利率比較／房價比較。 */
  baseName: string;
  toast: ToastFn;
  second: HeaderMenuSecondAction;
  /** 社區頁資料查核（v1.12.53 膠囊移出置頂標題列）：選單內
   *  一項顯示查核狀態，點開查核明細；首頁不傳不顯示。 */
  verification?: {
    name: string;
    info: ProjInfo;
    updatedAt?: string | null;
  };
  /** 深色模式目前是否開啟（沒選過跟隨系統，App 層算好傳入）。 */
  darkMode: boolean;
  onDarkModeChange: (v: boolean) => void;
  /** 社區列表虛擬捲動開關（首頁傳入；社區頁不傳不顯示，退路切回全渲染）。 */
  virtualScroll?: boolean;
  onVirtualScrollChange?: (v: boolean) => void;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const exportCtl = useExportScreenshot(baseName, toast, anchorRef, "home");
  const [open, setOpen] = useState(false);
  const [sdlcOpen, setSdlcOpen] = useState(false);
  /* 捲動隔離（v1.29.4）：選單開著背景不跟滑。 */
  useScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!anchorRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    const scroller = pageScroller();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, [open ]);

  const exportPhase = exportCtl.phase;
  const exportBusy = exportPhase === "pending" || exportPhase === "completing";
  const secondBusy = second.phase === "pending" || second.phase === "checking";
  const menuLabel = `更多操作：匯出截圖、${second.label}、深色模式、${virtualScroll != null ? "虛擬捲動、" : ""}開發流程${verification ? "、資料查核明細" : ""}`;
  const exportLabel = exportBusy
    ? `停止匯出截圖，目前進度 ${Math.round(exportCtl.progress * 100)}%`
    : exportPhase === "stopping"
      ? "匯出截圖停止中"
      : exportPhase === "completing-error"
        ? "匯出截圖失敗"
        : "匯出截圖（依區塊拆多張）";

  const selectExport = () => {
    setOpen(false);
    if (exportBusy) exportCtl.stop();
    else if (exportPhase === "idle") void exportCtl.start();
  };
  const selectSecond = () => {
    setOpen(false);
    second.onSelect();
  };

  const itemClass =
    "pressable flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left disabled:opacity-70";
  const iconWrap = "flex w-6 shrink-0 items-center justify-center";
  const secondItem = secondBusy ? (
    <button
      type="button"
      role="menuitem"
      aria-label={second.pendingLabel}
      onClick={selectSecond}
      className={itemClass}
    >
      <span className={iconWrap}>
        <StopIcon />
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">
        {second.pendingLabel}
      </span>
      {second.pendingSub && (
        <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">
          {second.pendingSub}
        </span>
      )}
    </button>
  ) : second.phase === "stopping" ? (
    <button type="button" role="menuitem" aria-label={`${second.label}停止中`} disabled className={itemClass}>
      <span className={iconWrap} style={{ opacity: 0.55 }}>
        <StopIcon />
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">
        停止中…
      </span>
      <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">{second.label}</span>
    </button>
  ) : second.phase === "completing" || second.phase === "completing-error" ? (
    <button
      type="button"
      role="menuitem"
      aria-label={second.phase === "completing" ? second.completingLabel : second.completingErrorLabel}
      disabled
      className={itemClass}
    >
      <span
        className={`${iconWrap} font-bold`}
        style={{ color: second.phase === "completing" ? "var(--success)" : "var(--red)" }}
        aria-hidden
      >
        {second.phase === "completing" ? "✓" : <CloseIcon />}
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">
        {second.phase === "completing" ? second.completingLabel : second.completingErrorLabel}
      </span>
    </button>
  ) : (
    <button
      type="button"
      role="menuitem"
      aria-label={second.label}
      onClick={selectSecond}
      className={itemClass}
    >
      <span className={iconWrap} style={{ color: "var(--accent)" }}>
        <RefreshIcon />
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">
        {second.label}
      </span>
      {second.idleSub && (
        <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">
          {second.idleSub}
        </span>
      )}
    </button>
  );

  const exportItem = exportBusy ? (
    <button type="button" role="menuitem" aria-label={exportLabel} onClick={selectExport} className={itemClass}>
      <span className={iconWrap}><StopIcon /></span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">停止匯出截圖</span>
      <span className="tnum shrink-0 text-xs font-semibold text-[var(--dim)]">{Math.round(exportCtl.progress * 100)}%</span>
    </button>
  ) : exportPhase === "stopping" ? (
    <button type="button" role="menuitem" aria-label="匯出截圖停止中" disabled className={itemClass}>
      <span className={iconWrap} style={{ opacity: 0.55 }}><StopIcon /></span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">停止中…</span>
      <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">匯出截圖</span>
    </button>
  ) : exportPhase === "completing-error" ? (
    <button type="button" role="menuitem" aria-label="匯出截圖失敗" disabled className={itemClass}>
      <span className={`${iconWrap} font-bold`} style={{ color: "var(--red)" }} aria-hidden><CloseIcon /></span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">匯出截圖失敗</span>
    </button>
  ) : (
    <button type="button" role="menuitem" aria-label="匯出截圖（依區塊拆多張）" onClick={selectExport} className={itemClass}>
      <span className={iconWrap} style={{ color: "var(--accent)" }}><CameraIcon /></span>
      <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">匯出截圖</span>
      <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">依區塊拆多張</span>
    </button>
  );

  return (
    <div ref={anchorRef} className="relative z-[60] flex shrink-0 items-center gap-2 self-center">
      <div className="relative shrink-0 self-center">
        <button
          type="button"
          aria-label={menuLabel}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-busy={secondBusy || exportBusy}
          onClick={() => setOpen((v) => !v)}
          className={`${HEADER_ROUND_BUTTON_CLASS} text-[var(--accent)]`}
        >
          <span data-export-exclude="" aria-hidden className="contents">
            <ProgressRing
            phase={exportBusy ? exportPhase : second.phase}
            value={exportPhase === "pending" ? exportCtl.progress : undefined}
          />
          </span>
          <EllipsisIcon />
          {(secondBusy || exportBusy) && (
            <span
              data-export-exclude=""
              aria-hidden
              className="absolute right-[5px] top-[5px] h-2 w-2 shrink-0 rounded-full"
              style={{ background: "var(--red)" }}
            />
          )}
        </button>
        {open && (
          <div
            role="menu"
            aria-label={menuLabel}
            data-export-exclude=""
            data-floating-panel="" data-floating-scroll="" className="glass-panel pop-enter absolute right-0 top-[calc(100%+8px)] z-[80] max-h-[calc(100dvh-7rem)] w-64 overflow-y-auto overscroll-contain rounded-2xl p-1.5"
          >
            {exportItem}
            <div aria-hidden className="mx-3 border-t border-[var(--border)]" />
            {secondItem}
            <div aria-hidden className="mx-3 border-t border-[var(--border)]" />
            <div role="menuitem" className="px-3 py-1">
              <SharedToggle
                on={darkMode}
                onChange={onDarkModeChange}
                label="深色模式"
              />
            </div>
            {virtualScroll != null && onVirtualScrollChange && (
              <>
                <div aria-hidden className="mx-3 border-t border-[var(--border)]" />
                <div role="menuitem" className="px-3 py-1">
                  <SharedToggle
                    on={virtualScroll}
                    onChange={onVirtualScrollChange}
                    label="虛擬捲動"
                  />
                </div>
              </>
            )}
            <div aria-hidden className="mx-3 border-t border-[var(--border)]" />
            <button
              type="button"
              role="menuitem"
              aria-label="開發流程"
              onClick={() => { setOpen(false); setSdlcOpen(true); }}
              className={itemClass}
            >
              <span className={iconWrap} style={{ color: "var(--accent)" }}><FlowIcon /></span>
              <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">開發流程</span>
              <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">SDLC</span>
            </button>
            {verification && (
              <>
                <div aria-hidden className="mx-3 border-t border-[var(--border)]" />
                <VerificationTag
                  variant="menuItem"
                  name={verification.name}
                  info={verification.info}
                  updatedAt={verification.updatedAt}
                />
              </>
            )}
          </div>
        )}
      </div>
      {exportCtl.overlays}
      <SdlcPanel open={sdlcOpen} onClose={() => setSdlcOpen(false)} />
    </div>
  );
}
