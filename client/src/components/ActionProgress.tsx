import { useEffect, useRef, useState } from "react";
import { StopIcon } from "../shared/StopIcon";

export type ActionPhase =
  | "idle"
  | "pending"
  | "completing"
  | "completing-error"
  | "checking"
  | "stopping";
export type CompletingKind = "success" | "error" | null;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 完成後先把進度補滿再跳 toast：呼叫端 await 本函式後才 toast。 */
export async function fillProgressBeforeToast(
  setCompleting: (kind: Exclude<CompletingKind, null>) => void,
  kind: Exclude<CompletingKind, null>,
) {
  setCompleting(kind);
  await new Promise((resolve) =>
    window.setTimeout(resolve, prefersReducedMotion() ? 60 : 460),
  );
}

/** 進度值 0–1：pending 從 0 緩慢流向 85% 不跑滿；completing 補滿 100%；
 *  checking 是固定長度弧段旋轉（不確定進度）；idle 歸零隱藏。 */
function useActionProgress(phase: ActionPhase): number {
  const [progress, setProgress] = useState(0);
  const currentRef = useRef(0);
  useEffect(() => {
    let raf = 0;
    const set = (v: number) => {
      currentRef.current = v;
      setProgress(v);
    };
    if (phase === "idle") {
      set(0);
      return;
    }
    if (phase === "checking") {
      set(0.3);
      return;
    }
    if (phase === "stopping") {
      // 已停止：進度凍結在目前位置，不再流動、也不補滿假裝完成。
      return;
    }
    if (phase === "pending") {
      set(0);
      const start = performance.now();
      const tick = (now: number) => {
        // 指數趨近 85%：一開始看得出在跑，越等越慢、不假裝快完成。
        set(0.85 * (1 - Math.exp(-(now - start) / 650)));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    // completing / completing-error：從目前位置快速補滿 100%。
    const from = currentRef.current;
    const start = performance.now();
    const duration = prefersReducedMotion() ? 1 : 380;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      set(from + (1 - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);
  return progress;
}

export function phaseOf(
  pending: boolean,
  completing: CompletingKind,
  checking = false,
  stopping = false,
): ActionPhase {
  if (stopping) return "stopping";
  if (completing === "success") return "completing";
  if (completing === "error") return "completing-error";
  if (pending) return "pending";
  if (checking) return "checking";
  return "idle";
}

// StopIcon 用共用同步副本 ./shared/StopIcon（見檔頭 import），本地不留第二份。

/** 長方形動作按鈕停止狀態：共用 StopIcon＋白字標籤；
 *  停止中（已按下、處理中）圖示淡化，與圓形按鈕一致。 */
export function StopLabel({ label, faded = false }: { label: string; faded?: boolean }) {
  return (
    <>
      <span
        aria-hidden
        className="inline-flex align-[-2px]"
        style={{ opacity: faded ? 0.55 : 1 }}
      >
        <StopIcon />
      </span>{" "}
      {label}
    </>
  );
}

export function ProgressRing({ phase, value }: { phase: ActionPhase; value?: number }) {
  const flowProgress = useActionProgress(phase);
  const progress = value ?? flowProgress;
  if (phase === "idle") return null;
  const r = 17;
  const circumference = 2 * Math.PI * r;
  const color =
    phase === "checking" || phase === "stopping"
      ? "var(--orange)"
      : phase === "completing"
        ? "var(--success)"
        : phase === "completing-error"
          ? "var(--red)"
          : "var(--accent)";
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${phase === "checking" ? "spin" : ""}`}
      style={phase === "checking" ? { animationDuration: "1600ms" } : undefined}
    >
      <svg viewBox="0 0 40 40" className="h-full w-full -rotate-90">
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="var(--dim)"
          strokeWidth="3"
          opacity="0.35"
        />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </svg>
    </span>
  );
}

/** 長方形動作按鈕底部進度條（按鈕需 relative + overflow-hidden）。
 *  對比（小工具設計 Skill 1.50.0）：不用白色條——按鈕底色淺／白時
 *  白條看不見，藍底上也不夠跳。軌道深色半透明、填充亮橘（進行中／
 *  停止凍結），完成補滿改亮黃、失敗改紅，藍底白底都明顯；同時有
 *  按鈕文字（停止／完成／失敗）不只靠顏色。 */
export function ActionProgressBar({ phase }: { phase: ActionPhase }) {
  const progress = useActionProgress(phase);
  if (phase === "idle" || phase === "checking") return null;
  const fill =
    phase === "completing"
      ? "#ffd60a"
      : phase === "completing-error"
        ? "#ff3b30"
        : "#ff9500";
  return (
    <span
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-[4px]"
      style={{ background: "rgba(0, 0, 0, 0.28)" }}
    >
      <span
        className="block h-full"
        style={{ width: `${Math.round(progress * 100)}%`, background: fill }}
      />
    </span>
  );
}

/* 標題列圓形按鈕共用尺寸（返回、明細控制展開、截圖、更新同一組）：
   一律 40×40、self-center 同中心線、間距由標題列 gap-2 統一，
   四顆按鈕共用這串 class，不各寫一份尺寸（v1.12.6 使用者截圖：
   明細控制收合鈕比截圖鈕大一圈又高一截、沒對齊，根源就是各寫尺寸）。 */
export const HEADER_ROUND_BUTTON_CLASS =
  "glass pressable relative flex h-10 w-10 shrink-0 items-center justify-center self-center rounded-full";


export type ToastFn = (kind: "success" | "error" | "stopped", text: string) => void;
