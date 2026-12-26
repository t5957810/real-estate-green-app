// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：相機圖示（2026-12-20 使用者要求做成共用）
// 規格：線條式相機外框加中央圓形鏡頭，尺寸由 size 控制預設 20，
// 顏色跟隨 currentColor，線寬 1.8 圓角端點；用於整頁截圖匯出按鈕。
// 所有小工具照抄這一份，不得各工具改形狀；改規格先改這份再同步各工具。
export function CameraIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  );
}
