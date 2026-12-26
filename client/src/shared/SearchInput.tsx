// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：SearchInput 搜尋框（2026-12-22 使用者定版抽跨專案共用；
// 原共用元件圖庫 v1.12.0 iOS 搜尋樣式，使用者提供影片）。
// 規格：未聚焦淺灰膠囊、左內側放大鏡 icon、灰色 placeholder；聚焦框變
// 白底細邊框並平順縮短，右側外側滑入圓形叉叉按鈕（Liquid Glass 半透明
// 奶白玻璃、模糊透字、亮邊高光、黑叉，觸控 44×44，一般版與面板版同高，
// variant 只差字級）；點叉叉只清搜尋文字並失焦，框恢復全寬、叉叉滑出，
// 不清篩選勾選、不關面板；有文字時失焦保留文字與篩選結果、叉叉不顯示。
// 外層總寬不變（叉叉佔寬由框縮短讓出），聚焦不推擠同列鄰居、不跳版。
// 鍵盤 Tab 移到叉叉時維持展開（focus 在元件內視為 active）。
// 聚焦禁止藍色矩形框（input 聚焦定版）：outline 與 box-shadow 在元件內
// inline 關閉，不依賴各工具 theme.css——各工具自寫搜尋框漏關聚焦框就是
// 主控版權限頁藍框的根因，抽共用後此類錯誤不再逐工具重演。
// 內容層無外陰影（陰影分層定版）；影片右側麥克風 icon 不加（無語音搜尋，
// 不做假按鈕）；原生 search 清除鈕關閉，避免 iOS 原生叉叉重複兩顆。
// 樣式 inline＋light-dark() 自帶淺深色，不依賴各工具 theme class；
// 宿主只需 color-scheme: light dark（各工具 theme 已有）。placeholder 色與
// reduced-motion 由元件內 <style> 提供。所有小工具照抄這一份
// （sync_shared.py 同步副本禁止手改），新搜尋框一律用這顆，不得自寫。
// inputRef／tabIndex 為宿主接線用（2026-12-22 主控版建入時補）：
// 置頂列搜尋互換時焦點與游標移交需要拿到 input 本人，收合中的
// 搜尋列靠 tabIndex -1 退出 Tab 順序；兩者都不改外觀與行為定版。
import { useRef, useState, type CSSProperties, type RefObject } from "react";

const STYLE = `
.shared-search-input::placeholder { color: light-dark(#8a8a8e, #98989f); opacity: 1; }
.shared-search-input::-webkit-search-cancel-button,
.shared-search-input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; display: none; }
@media (prefers-reduced-motion: reduce) {
  .shared-search-input, .shared-search-clear-wrap, .shared-search-clear { transition: none !important; }
}
`;

export function SearchInput({ label, placeholder, value, onChange, className = "", variant = "pill", clearLabel = "清除搜尋", inputRef: hostInputRef, tabIndex }: {
  label: string;
  placeholder: string;
  value?: string;
  onChange?: (v: string) => void;
  className?: string;
  variant?: "pill" | "panel";
  clearLabel?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  tabIndex?: number;
}) {
  const [inner, setInner] = useState("");
  const [active, setActive] = useState(false);
  const text = value ?? inner;
  const inputRef = useRef<HTMLInputElement>(null);
  const setInputRef = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (hostInputRef) hostInputRef.current = el;
  };
  const setText = (v: string) => { if (value === undefined) setInner(v); onChange?.(v); };
  const clearAndBlur = () => {
    setText("");
    inputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setActive(false);
  };

  const inputStyle: CSSProperties = {
    height: 44,
    width: "100%",
    boxSizing: "border-box",
    borderRadius: 999,
    paddingLeft: 38,
    paddingRight: 14,
    fontSize: variant === "panel" ? 14 : 15,
    color: "var(--text, light-dark(#1c1c1e, #f2f2f7))",
    background: active ? "light-dark(#ffffff, #1c1c1e)" : "light-dark(#eff0f2, #2c2c2e)",
    border: `1px solid ${active ? "light-dark(rgba(0,0,0,0.14), rgba(255,255,255,0.2))" : "transparent"}`,
    // 聚焦禁藍框：inline 關閉，蓋過瀏覽器預設與各工具 theme 的聚焦 ring
    outline: "none",
    boxShadow: "none",
    caretColor: "var(--accent, light-dark(#007aff, #0a84ff))",
    transition: "background-color 250ms ease, border-color 250ms ease",
    WebkitTapHighlightColor: "transparent",
  };
  const clearWrapStyle: CSSProperties = {
    display: "flex",
    flexShrink: 0,
    justifyContent: "flex-end",
    overflow: "hidden",
    width: active ? 52 : 0,
    transition: "width 320ms cubic-bezier(0.32, 0.72, 0.24, 1)",
  };
  const clearStyle: CSSProperties = {
    width: 44,
    height: 44,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    // 圓形叉叉 Liquid Glass：半透明奶白底、背景模糊透字、亮邊高光、黑叉；
    // 深色半透深灰玻璃、白叉。內容層無外陰影，只有 inset 高光。
    background: "light-dark(rgba(255,255,255,0.55), rgba(44,44,46,0.55))",
    backdropFilter: "blur(12px) saturate(1.6)",
    WebkitBackdropFilter: "blur(12px) saturate(1.6)",
    border: "1px solid light-dark(rgba(0,0,0,0.08), rgba(255,255,255,0.18))",
    boxShadow:
      "inset 0 1px 0 light-dark(rgba(255,255,255,0.85), rgba(255,255,255,0.28)), " +
      "inset 0 0 0 1px light-dark(rgba(255,255,255,0.4), rgba(255,255,255,0.12))",
    color: "light-dark(#1c1c1e, #ffffff)",
    opacity: active ? 1 : 0,
    transform: active ? "none" : "translateX(16px) scale(0.85)",
    transition: "transform 320ms cubic-bezier(0.32, 0.72, 0.24, 1), opacity 220ms ease",
    cursor: "pointer",
    userSelect: "none",
    WebkitUserSelect: "none",
    WebkitTouchCallout: "none",
    WebkitTapHighlightColor: "transparent",
  };

  return (
    <span
      data-active={active || undefined}
      data-variant={variant}
      className={className}
      style={{ display: "flex", alignItems: "center", minWidth: 0 }}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false);
      }}
    >
      <style>{STYLE}</style>
      <span style={{ position: "relative", display: "block", minWidth: 0, flex: 1 }}>
        <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" fill="none"
          stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
          style={{
            position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)",
            pointerEvents: "none", color: "light-dark(#1c1c1e, #ffffff)",
          }}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20.5 20.5-4-4" />
        </svg>
        <input ref={setInputRef} type="text" inputMode="search" enterKeyHint="search" autoComplete="off"
          tabIndex={tabIndex}
          aria-label={label} placeholder={placeholder} value={text}
          onChange={(e) => setText(e.target.value)}
          className="shared-search-input" style={inputStyle} />
      </span>
      <span inert={!active} className="shared-search-clear-wrap" style={clearWrapStyle}>
        <button type="button" aria-label={clearLabel} tabIndex={tabIndex ?? (active ? 0 : -1)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={clearAndBlur}
          className="shared-search-clear" style={clearStyle}>
          <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none"
            stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </span>
    </span>
  );
}
