// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：BackButton 返回按鈕（2026-12-22 使用者定版抽跨
// 專案共用；先前主控版與圖庫各一份同名、其他工具各自排版）。
// 特殊限定格式：iOS 27 圓形玻璃、只有向左 chevron 不加字、
// 無障礙標籤寫「返回」（可傳 label 改脈絡，如「返回清單頁」）、
// 固定左上、禁止放右側、不得做成「‹ 返回」文字膠囊。
// 尺寸 40×40（與漢堡同高、左緣對齊）；與漢堡並存分兩列
// （第一列漢堡＋標題、第二列左返回），不得同列相鄰。
// sticky 預設 false 由宿主置頂列整組凍結；傳 sticky 時自己
// sticky 左上整頁留住（top-safe-offset-3），捲動時半透明玻璃
// 透字變淡、前景清晰。內容層材質無外陰影（陰影分層定版）。
// 樣式 inline＋light-dark() 自帶淺深色，不依賴各工具 theme class。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），
// 新返回按鈕一律用這顆，不得自寫。
import { useState } from "react";

export function BackButton({ onClick, label = "返回", sticky = false }: {
  onClick: () => void;
  label?: string;
  sticky?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={sticky ? "sticky top-safe-offset-3 z-40" : undefined}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        width: 40, height: 40, flexShrink: 0, borderRadius: 999,
        // Liquid Glass 半透明透字：底下深字滑入變淺灰，前景 chevron 清晰
        background: "color-mix(in srgb, var(--surface, light-dark(#ffffff, #1c1c1e)) 62%, transparent)",
        backdropFilter: "blur(18px) saturate(1.6)",
        WebkitBackdropFilter: "blur(18px) saturate(1.6)",
        border: "1px solid light-dark(rgba(0,0,0,0.10), rgba(255,255,255,0.16))",
        color: "var(--text, light-dark(#1c1c1e, #f2f2f7))",
        cursor: "pointer",
        transform: pressed ? "scale(0.94)" : "none",
        transition: "transform 160ms ease",
        userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
        WebkitTapHighlightColor: "transparent",
      }}>
      <svg aria-hidden width="11" height="18" viewBox="0 0 11 18" fill="none">
        <path d="M9 2 L2.5 9 L9 16" stroke="currentColor" strokeWidth="2.6"
          strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
