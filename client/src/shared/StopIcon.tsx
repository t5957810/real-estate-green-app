// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：停止圖示（2026-12-20 使用者要求做成共用）
// 規格：紅色圓角方塊置中，尺寸由 size 控制預設 14，顏色預設紅色 #E5484D，
// 用於動作按鈕執行中可停止狀態（圓形按鈕只顯示圖示、長方形按鈕圖示加「停止」文字）。
// 所有小工具照抄這一份，不得各工具改形狀或顏色；改規格先改這份再同步各工具。
export function StopIcon({ size = 14, color = "#E5484D" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="5" width="14" height="14" rx="3" fill={color} />
    </svg>
  );
}
