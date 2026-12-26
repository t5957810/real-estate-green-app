// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：Toggle 開關（2026-12-22 使用者定版抽跨專案共用；
// 先前房地產 App 內三份（ExcludeSpecialToggle／FavoritesOnlyToggle／
// LivingAmenityStandardToggle）加共用元件圖庫一份，各自實作）。
// 規格（iOS 27 原生配色，v1.14.0 P1 對齊官方）：軌道官方尺寸
// 64×28，開啟綠 #34C759（淺深色同綠，不用藍色）、關閉淺灰
// （約 RGB 197,197,199；深色深灰），旋鈕白色長橢圓膠囊（36×24）
// 外緣一圈與軌道同色細邊，開啟貼右、關閉貼左，上下左右邊距
// 均等 2px，移動平順；觸控區高 44（compact 同）。
// 狀態：pressed 按住時旋鈕微縮、軌道略加深，放開恢復；disabled
// 不可點、整體淡化但開關位置與顏色仍可辨識，標籤同步淡化。
// 按壓無灰底矩形、長按不選字；內容層無外陰影（陰影分層定版）。
// 樣式 inline＋light-dark() 自帶淺深色，不依賴各工具 theme class
// （--switch-on／--switch-off 有定義時讀 token，否則用定版色值）。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），
// 新 toggle 一律用這顆加標籤參數，不得自寫。
import { useState } from "react";

export function Toggle({ on, onChange, label, compact, disabled }: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const track = on
    ? "var(--switch-on, #34c759)"
    : "var(--switch-off, light-dark(#c5c5c7, #39393d))";
  const [pressed, setPressed] = useState(false);
  const active = pressed && !disabled;
  return (
    <span style={{
      display: "flex", alignItems: "center",
      gap: compact ? 6 : 12,
      justifyContent: compact ? undefined : "space-between",
      opacity: disabled ? 0.45 : undefined,
    }}>
      <span style={{ fontWeight: 500, fontSize: compact ? 12.5 : 14 }}>{label}</span>
      <button type="button" role="switch" aria-label={label} aria-checked={on} disabled={disabled}
        data-pressed={active || undefined}
        onClick={() => onChange(!on)}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onBlur={() => setPressed(false)}
        style={{
          display: "flex", height: 44, width: compact ? 64 : 72, flexShrink: 0,
          alignItems: "center", justifyContent: "center", borderRadius: 999,
          background: "transparent", border: "none", padding: 0,
          cursor: disabled ? "not-allowed" : "pointer",
          WebkitTapHighlightColor: "transparent",
          userSelect: "none", WebkitUserSelect: "none",
        }}>
        <span aria-hidden style={{
          position: "relative", display: "block", height: 28, width: 64,
          borderRadius: 999, background: track,
          filter: active ? "brightness(0.92)" : undefined,
          transition: "background-color 250ms ease, filter 250ms ease",
        }}>
          <span style={{
            position: "absolute", left: 2, top: 2, display: "block",
            height: 24, width: 36, borderRadius: 999, background: "#ffffff",
            border: `2px solid ${track}`, boxSizing: "border-box",
            transform: `translateX(${on ? 24 : 0}px) scale(${active ? 0.94 : 1})`,
            transition: "transform 250ms ease-out, border-color 250ms ease",
          }} />
        </span>
      </button>
    </span>
  );
}
