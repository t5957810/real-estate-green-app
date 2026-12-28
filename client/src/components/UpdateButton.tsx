import { StopIcon } from "../shared/StopIcon";
import { HEADER_ROUND_BUTTON_CLASS, ProgressRing, phaseOf, type CompletingKind } from "./ActionProgress";
import { CloseIcon } from "./GlyphIcons";

/* ---------- 社區更新按鈕（右上角圓形玻璃＋進度環） ----------
   執行中（送出要求中／查證中）變停止狀態：紅色停止圖示，再按一次
   停止——進度凍結、跳「已停止」toast、保留原資料；停止處理中
   （stopping）暫時不可按，避免重複取消。完成補滿的短暫瞬間已完成，
   不可停止（disabled）。 */
export function UpdateButton({
  updating,
  pending,
  completing,
  stopping = false,
  onClick,
  onStop,
}: {
  /** 更新要求已送出、查證中（持久狀態）：橘色流動進度環。 */
  updating: boolean;
  /** 本次送出要求進行中：進度環從 0 流動。 */
  pending: boolean;
  /** 送出完成補滿進度中，補滿後呼叫端才跳 toast。 */
  completing: CompletingKind;
  /** 已按下停止、取消處理中：進度凍結。 */
  stopping?: boolean;
  onClick: () => void;
  onStop: () => void;
}) {
  const phase = phaseOf(pending, completing, updating, stopping);
  const stoppable = phase === "pending" || phase === "checking";
  const label =
    phase === "checking"
      ? "停止查證更新（保留原資料）"
      : phase === "pending"
        ? "停止送出更新要求"
        : phase === "stopping"
          ? "停止中"
          : phase === "completing"
            ? "更新要求送出完成"
            : phase === "completing-error"
              ? "送出更新要求失敗"
              : "更新社區資料";
  return (
    <button
      type="button"
      aria-label={label}
      title={stoppable ? label : phase === "stopping" ? "停止中" : undefined}
      aria-busy={phase !== "idle"}
      disabled={phase === "completing" || phase === "completing-error" || phase === "stopping"}
      onClick={stoppable ? onStop : onClick}
      className={`${HEADER_ROUND_BUTTON_CLASS} text-base text-[var(--accent)] disabled:opacity-90`}
    >
      <ProgressRing phase={phase} />
      <span
        aria-hidden
        className="inline-flex items-center justify-center leading-none"
        style={
          stoppable || phase === "stopping"
            ? { opacity: phase === "stopping" ? 0.55 : 1 }
            : phase === "completing"
              ? { color: "var(--success)", fontWeight: 700 }
              : phase === "completing-error"
                ? { color: "var(--red)", fontWeight: 700 }
                : undefined
        }
      >
        {stoppable || phase === "stopping" ? (
          <StopIcon />
        ) : phase === "completing" ? (
          "✓"
        ) : phase === "completing-error" ? (
          <CloseIcon />
        ) : (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20.5 12a8.5 8.5 0 1 1-2.5-6" />
            <path d="M20.8 2.8v4h-4" />
          </svg>
        )}
      </span>
    </button>
  );
}
