// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：Toast 提示（2026-12-22 使用者定版抽跨專案共用；
// 先前六工具各一份，進度條方向曾因此不一致）。
// 規格：只有動作完成才跳（瀏覽選擇不跳）；玻璃卡高不透明不透字、
// 浮動層柔和陰影；成功藍底白勾、已停止橘色停止方塊、失敗紅底白叉
// （圖示形狀＋文字區分，不只靠紅綠色）；底下進度條一律由左往右
// 填滿、跑滿才消失，不得滿格往左縮短（2026-12-21 定版）；
// 可點按提前關閉；多個上下堆疊不互取代，同時最多顯示 3 個、
// 多的排隊（排隊中不計時，輪到顯示才開始跑進度條）；
// 刪除類 toast 右側可帶復原動作（action），onExpire 在 toast 真正
// 離開畫面時觸發（進度跑滿或點按關閉；按復原不觸發），供刪除
// 暫存批次到期真刪等接線。
// 停留時間 toastDurationMs 單一來源：成功／已停止約 4.6 秒、
// 失敗 6.5 秒、帶復原動作至少 6.5 秒，長訊息依長度延長有上限。
// 樣式 inline＋light-dark() 自帶淺深色，不依賴各工具 theme class；
// 宿主只需 color-scheme: light dark。非 inline 時 portal 到 body，
// 層級在 dialog 之上（dialog 內觸發的 toast 也看得到）；
// inline 供圖庫範例在卡片內示範。位置下方置中，bottom 用
// tailwindcss-safe-area 的 bottom-safe-offset-20（避開回到頂部與
// 底部控制、Android 導覽列也算），宿主需調整傳 className 覆蓋。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），
// 新 toast 一律用 useToasts＋ToastStack，不得自寫。
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ToastKind = "success" | "stopped" | "error";
export interface ToastAction {
  label: string;
  ariaLabel?: string;
  onClick: () => void;
}
export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
  durationMs: number;
  action?: ToastAction;
  onExpire?: () => void;
  /** 淡出收合中，動畫結束才 unmount。 */
  leaving?: boolean;
  /** 排隊中（超過同時顯示上限），不計時、不渲染。 */
  queued?: boolean;
}
export interface ToastOptions {
  action?: ToastAction;
  onExpire?: () => void;
  minDurationMs?: number;
}

export const MAX_VISIBLE_TOASTS = 3;

/* 停留時間單一來源：進度條填滿時間與自動消失共用這一個數字，
   兩者永遠一致。 */
export function toastDurationMs(kind: ToastKind, message: string, hasAction = false): number {
  const base = kind === "error" || hasAction ? 6500 : 4600;
  const extra = Math.max(0, message.length - 18) * 90;
  return Math.min(base + extra, kind === "error" || hasAction ? 10000 : 8000);
}

let toastSeq = 0;

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef(new Map<number, number>());
  const toastsRef = useRef<ToastItem[]>([]);
  toastsRef.current = toasts;

  const clearTimer = (id: number) => {
    const t = timersRef.current.get(id);
    if (t != null) window.clearTimeout(t);
    timersRef.current.delete(id);
  };

  /* 離開流程：標 leaving 播淡出收合（300ms），結束才移除並
     觸發 onExpire（按復原 viaAction 時不觸發）；移除後排隊的
     下一個遞補顯示並開始計時。 */
  const retire = useCallback((id: number, viaAction = false) => {
    const item = toastsRef.current.find((t) => t.id === id);
    if (!item || item.leaving) return;
    clearTimer(id);
    if (item.queued) {
      setToasts((ts) => ts.filter((t) => t.id !== id));
      if (!viaAction) item.onExpire?.();
      return;
    }
    setToasts((ts) => ts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => {
      setToasts((ts) => {
        const next = ts.filter((t) => t.id !== id);
        // 遞補：第一個排隊的轉為顯示，計時在下方 effect 啟動
        const visible = next.filter((t) => !t.queued).length;
        if (visible < MAX_VISIBLE_TOASTS) {
          const qi = next.findIndex((t) => t.queued);
          if (qi >= 0) {
            const promoted = next[qi];
            if (promoted) next[qi] = { ...promoted, queued: false };
          }
        }
        return next;
      });
      if (!viaAction) item.onExpire?.();
    }, 300);
  }, []);

  const dismiss = useCallback((id: number, viaAction = false) => retire(id, viaAction), [retire]);

  const push = useCallback((text: string, kind: ToastKind = "success", options?: ToastOptions): number => {
    const id = ++toastSeq;
    const durationMs = Math.max(
      toastDurationMs(kind, text, options?.action != null),
      options?.minDurationMs ?? 0,
    );
    setToasts((ts) => {
      const visible = ts.filter((t) => !t.queued && !t.leaving).length;
      return [...ts, {
        id, kind, text, durationMs,
        action: options?.action, onExpire: options?.onExpire,
        queued: visible >= MAX_VISIBLE_TOASTS,
      }];
    });
    return id;
  }, []);

  /* 顯示中的 toast 啟動計時（排隊遞補後才開始）；leaving 不重啟。 */
  useEffect(() => {
    for (const t of toasts) {
      if (t.queued || t.leaving || timersRef.current.has(t.id)) continue;
      const timer = window.setTimeout(() => retire(t.id), t.durationMs);
      timersRef.current.set(t.id, timer);
    }
  }, [toasts, retire]);

  useEffect(() => () => {
    for (const t of timersRef.current.values()) window.clearTimeout(t);
    timersRef.current.clear();
  }, []);

  return { toasts, push, dismiss };
}

const STYLE = `
@keyframes shared-toast-in { from { opacity: 0; transform: translateY(14px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes shared-toast-bar { from { width: 0%; } to { width: 100%; } }
.shared-toast { animation: shared-toast-in 320ms cubic-bezier(0.32,0.72,0.24,1); transition: opacity 300ms ease, transform 300ms ease; }
.shared-toast.is-leaving { opacity: 0; transform: translateY(10px) scale(0.97); pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .shared-toast { animation: none; transition: opacity 150ms ease; }
  .shared-toast.is-leaving { transform: none; }
}
`;

const KIND_STYLE: Record<ToastKind, { disc: string; bar: string }> = {
  success: { disc: "var(--accent, light-dark(#007aff, #0a84ff))", bar: "var(--accent, light-dark(#007aff, #0a84ff))" },
  stopped: { disc: "light-dark(#ff9500, #ff9f0a)", bar: "light-dark(#ff9500, #ff9f0a)" },
  error: { disc: "light-dark(#d70015, #ff453a)", bar: "light-dark(#d70015, #ff453a)" },
};

function ToastCard({ toast, dismiss }: { toast: ToastItem; dismiss: (id: number, viaAction?: boolean) => void }) {
  const slotRef = useRef<HTMLDivElement>(null);
  const leaving = toast.leaving === true;
  /* 離開時收合佔位高度，下方 toast 平順上移不跳。 */
  useEffect(() => {
    if (!leaving) return;
    const el = slotRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.height = "0px";
      el.style.marginBottom = "-8px";
      return;
    }
    el.style.height = `${el.offsetHeight}px`;
    el.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => {
      el.style.transition = "height 300ms cubic-bezier(0.32,0.72,0,1), margin-bottom 300ms cubic-bezier(0.32,0.72,0,1)";
      el.style.height = "0px";
      el.style.marginBottom = "-8px";
    });
    return () => window.cancelAnimationFrame(raf);
  }, [leaving]);

  const kind = KIND_STYLE[toast.kind];
  return (
    <div ref={slotRef} style={{ display: "flex", justifyContent: "center", width: "100%" }}>
      <div
        role={leaving ? undefined : toast.kind === "error" ? "alert" : "status"}
        aria-live={leaving ? undefined : toast.kind === "error" ? "assertive" : "polite"}
        aria-hidden={leaving || undefined}
        className={`shared-toast${leaving ? " is-leaving" : ""}`}
        style={{
          position: "relative", display: "flex", alignItems: "center", gap: 10,
          width: "100%", maxWidth: 448, boxSizing: "border-box",
          padding: "12px 16px 15px", borderRadius: 20, overflow: "hidden",
          // 高不透明奶白玻璃不透字＋浮動層柔和陰影（陰影分層定版）
          background: "color-mix(in srgb, var(--surface, light-dark(#ffffff, #1c1c1e)) 97%, transparent)",
          backdropFilter: "blur(22px) saturate(1.4)",
          WebkitBackdropFilter: "blur(22px) saturate(1.4)",
          border: "1px solid light-dark(rgba(0,0,0,0.10), rgba(255,255,255,0.16))",
          boxShadow: "var(--float-shadow, 0 8px 24px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.08))",
          color: "var(--text, light-dark(#1c1c1e, #f2f2f7))",
          pointerEvents: leaving ? "none" : "auto",
          touchAction: "none", overscrollBehavior: "contain",
          userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
        }}
      >
        <span aria-hidden style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 26, height: 26, flexShrink: 0, borderRadius: 999,
          background: kind.disc, color: "#fff",
        }}>
          {toast.kind === "success" ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5 9.5 18 20 6.5" /></svg>
          ) : toast.kind === "stopped" ? (
            <span style={{ width: 10, height: 10, borderRadius: 2.5, background: "#fff" }} />
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg>
          )}
        </span>
        <span style={{ minWidth: 0, flex: 1, fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{toast.text}</span>
        {!leaving && toast.action && (
          <button type="button" aria-label={toast.action.ariaLabel ?? toast.action.label}
            onClick={(e) => {
              e.stopPropagation();
              const action = toast.action;
              dismiss(toast.id, true);
              action?.onClick();
            }}
            style={{
              position: "relative", zIndex: 2, flexShrink: 0, minHeight: 44,
              padding: "0 18px", borderRadius: 999, border: "none", cursor: "pointer",
              background: "var(--surface2, light-dark(#f2f2f7, #2c2c2e))",
              color: "var(--accent, light-dark(#007aff, #0a84ff))",
              fontSize: 15, fontWeight: 700,
              userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
              WebkitTapHighlightColor: "transparent",
            }}>
            {toast.action.label}
          </button>
        )}
        {/* 進度條由左往右填滿（定版方向），跑滿 toast 離開；
            填滿時間＝toastDurationMs，與自動消失同一數字。 */}
        <span aria-hidden style={{
          position: "absolute", left: 16, right: 16, bottom: 6, height: 3,
          borderRadius: 999, overflow: "hidden",
          background: "light-dark(rgba(0,0,0,0.08), rgba(255,255,255,0.14))",
        }}>
          <span style={{
            display: "block", height: "100%", borderRadius: 999, background: kind.bar,
            animation: `shared-toast-bar ${toast.durationMs}ms linear forwards`,
            animationPlayState: leaving ? "paused" : "running",
          }} />
        </span>
        {!leaving && (
          <button type="button" aria-label={`關閉提示：${toast.text}`}
            onClick={() => dismiss(toast.id)}
            style={{
              position: "absolute", inset: 0, border: "none", background: "transparent",
              cursor: "pointer", WebkitTapHighlightColor: "transparent",
            }} />
        )}
      </div>
    </div>
  );
}

export function ToastStack({ toasts, dismiss, inline, className = "" }: {
  toasts: ToastItem[];
  dismiss: (id: number, viaAction?: boolean) => void;
  inline?: boolean;
  /** 覆蓋定位 class（預設 bottom-safe-offset-20，避開回到頂部）。 */
  className?: string;
}) {
  const visible = toasts.filter((t) => !t.queued);
  if (visible.length === 0) return null;
  const stack = (
    <div
      data-avoid-go-top
      className={inline ? undefined : (className || "bottom-safe-offset-20")}
      style={inline ? {
        pointerEvents: "none", marginTop: 12,
        display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
      } : {
        pointerEvents: "none", position: "fixed", left: 0, right: 0,
        zIndex: 90, display: "flex", flexDirection: "column", alignItems: "center",
        gap: 8, padding: "0 16px",
      }}
    >
      <style>{STYLE}</style>
      {visible.map((t) => <ToastCard key={t.id} toast={t} dismiss={dismiss} />)}
    </div>
  );
  // portal 到 body：dialog 內觸發的 toast 也在 dialog 之上（層級定版
  // 內容＜置頂＜面板＜dialog＜toast，不靠 DOM 順序）。
  return inline ? stack : createPortal(stack, document.body);
}
