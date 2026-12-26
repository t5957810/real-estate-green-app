// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：Checkbox（2026-12-20 使用者要求做成共用）
// 規格：全站一律 18px 同尺寸（篩選面板／全選／清單／範例／dialog），
// 未勾白底灰框、已勾 iOS 藍底白勾、半選藍底白橫線；觸控由整列承接不放大框體。
// 藍色一致（v1.14.0 P1 對齊官方）：淺色 #007AFF、深色 #0A84FF，以
// light-dark() 依 color-scheme 切換，不用各工具 --accent（手遊 accent
// 為青綠色，會偏離藍色定版）。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），新功能加 checkbox 一律用這顆。
export function Checkbox({ checked, onToggle, label }: {
  checked: boolean | "half";
  onToggle?: () => void;
  label?: string;
}) {
  const on = checked === true || checked === "half";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked === "half" ? "mixed" : checked}
      aria-label={label}
      onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
      style={{
        width: 18, height: 18, minWidth: 18, minHeight: 18, maxWidth: 18, maxHeight: 18,
        boxSizing: "border-box", flex: "0 0 18px", borderRadius: 5, padding: 0,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        border: on ? "1.5px solid light-dark(#007AFF, #0A84FF)" : "1.5px solid #B9BEC7",
        background: on ? "light-dark(#007AFF, #0A84FF)" : "#FFFFFF", cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      {checked === true && (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
      )}
      {checked === "half" && (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
      )}
    </button>
  );
}
