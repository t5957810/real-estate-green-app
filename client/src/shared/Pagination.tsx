// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：Pagination 分頁列（2026-12-21 使用者定版統一，
// 小工具設計 v3.0.47 分頁按鈕圓形；樣式照房地產 App 現行）。
// 規格：頁碼與四顆箭頭（« 第一頁／‹ 上一頁／› 下一頁／» 最後一頁）
// 皆為圓形按鈕，直徑 44；列寬放不下時全部等比縮小直徑（寬高相等、
// 保持正圓，觸控高維持 44），不溢位、不拉大。中間頁碼「平均分配」
// 指按鈕位置在中間區域平均分佈（space-evenly），不是把按鈕拉大
// 填滿（2026-12-23 使用者截圖指正）；只有 1 頁時一顆圓形置中。
// 三位數頁碼字級縮小完整顯示不截斷。總頁數 >5 時省略視窗
// （1 2 3 … 末／1 … 目前 … 末／1 … 末-2 末-1 末），省略號維持
// 文字不是按鈕、固定窄寬不擠壓頁碼。邊界箭頭變淡停用保留佔位。
// 目前頁藍色圓形指示（2026-12-23 使用者追加：定住不要一片實心藍；
// 同日再指正漸層太明顯，改照 BackToTop go top 配方）：accent 72%
// 半透明平色（無上下漸層）、backdrop-filter blur(14px) saturate(1.6)
// 毛玻璃、白色亮邊 border 1px rgba(255,255,255,0.45)、內容層輕
// 柔和陰影；白色粗體數字加 aria-current。按箭頭換頁時單一藍色
// 圓形指示以約 330ms spring 感滑移至新頁碼（含省略號視窗換組），
// 不淡入淡出、不雙圓；直接點頁碼數字與外部換頁直接切換不滑移
// （使用者定版「按箭頭時才滑過去」）。量測定位 ResizeObserver
// 只訂閱一次、導覽列寬度真的改變才無動畫重新量測，不得隨換頁
// 重訂閱（v1.25.1 教訓：訂閱回呼會把 transition 關掉取消滑移）。
// 數字即時可見（2026-12-23 使用者實機回報修正）：切換時藍色先
// 出現、數字晚出現，根因是舊版按壓 transform 加在頁碼按鈕本身，
// 形成 stacking context（z-index auto），放開後 spring 彈回的
// transition 期間整顆按鈕被 z-index 1 的藍色指示蓋住，加上按鈕
// 與數字兩層 color transition 讓白色延遲淡入。修法：按壓放大改
// 加在內層圓形底與數字本身、按鈕不加 transform 不形成 stacking
// context，數字層 z-index 2 明確在指示層 z-index 1 之上，數字
// 顏色明確指定且無 color／opacity transition，切換當下即白色可見；
// 滑移途中白字在淺灰底上加柔和深色 text-shadow 保持可辨，落點
// 後移除。按壓效果：按住放大約 1.12、變淺轉半透明玻璃加亮邊
// 高光（未選中淺灰玻璃加藍粗字，目前頁藍色玻璃更透更淺），
// 放開才提交跳頁並 spring 彈回；拖出／捲動取消不卡放大不跳頁；
// disabled 不觸發；prefers-reduced-motion 直接切換不放大不滑移。
// 長按不選字；深色模式以 light-dark() 對應藍色玻璃與底色。
// 介面：page（目前頁，1 起）、pageCount（總頁數）、onPage（跳頁）；
// 筆數資訊與每頁筆數下拉由呼叫端另列在分頁列上方。
// 樣式 inline＋CSS 變數 fallback，不依賴各工具 theme class，
// 同步到任何小工具直接可用。所有小工具照抄這一份
// （sync_shared.py 同步副本禁止手改），新分頁一律用這顆。
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const baseBtn: CSSProperties = {
  height: 44,
  minHeight: 44,
  border: "none",
  borderRadius: 999,
  padding: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 14,
  fontVariantNumeric: "tabular-nums",
  cursor: "pointer",
  userSelect: "none",
  WebkitUserSelect: "none",
  WebkitTouchCallout: "none",
  WebkitTapHighlightColor: "transparent",
  boxShadow: "none",
  background: "transparent",
  position: "relative",
};

const SLIDE = "left 330ms cubic-bezier(0.34, 1.3, 0.64, 1)";

// 藍色玻璃（定住）：照 BackToTop go top 配方——accent 72% 半透明
// 平色無漸層、blur(14px) saturate(1.6)、白色亮邊；分頁在內容層，
// 陰影比 go top 浮動層輕（0 2px 8px rgba(0,90,220,0.18)）。
const blueGlass: CSSProperties = {
  background: "color-mix(in srgb, var(--accent, light-dark(#007aff, #0a84ff)) 72%, transparent)",
  backdropFilter: "blur(14px) saturate(1.6)",
  WebkitBackdropFilter: "blur(14px) saturate(1.6)",
  border: "1px solid rgba(255,255,255,0.45)",
  boxSizing: "border-box",
  boxShadow: "0 2px 8px rgba(0,90,220,0.18)",
};
// 藍色玻璃（按住）：accent 降到 52% 更透、亮邊更亮，與定住明顯不同
// （放大約 1.12 由指示 transform 處理）。
const blueGlassPressed: CSSProperties = {
  background: "color-mix(in srgb, var(--accent, light-dark(#007aff, #0a84ff)) 52%, transparent)",
  backdropFilter: "blur(14px) saturate(1.6)",
  WebkitBackdropFilter: "blur(14px) saturate(1.6)",
  border: "1px solid rgba(255,255,255,0.65)",
  boxSizing: "border-box",
  boxShadow: "0 4px 14px rgba(0,90,220,0.22)",
};

export function Pagination({ page, pageCount, onPage, ariaLabel = "分頁" }: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  ariaLabel?: string;
}) {
  const total = Math.max(1, pageCount);
  const cur = Math.min(Math.max(1, page), total);
  const [pressed, setPressed] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const pressHandlers = (key: string, disabled: boolean) => ({
    onPointerDown: () => { if (!disabled) setPressed(key); },
    onPointerUp: () => setPressed((k) => (k === key ? null : k)),
    onPointerLeave: () => setPressed((k) => (k === key ? null : k)),
    onPointerCancel: () => setPressed((k) => (k === key ? null : k)),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const glassPressed: CSSProperties = {
    background: "light-dark(rgba(235,235,234,0.55), rgba(72,72,74,0.55))",
    backdropFilter: "blur(14px) saturate(1.8)",
    WebkitBackdropFilter: "blur(14px) saturate(1.8)",
    boxShadow:
      "inset 0 0 0 1px light-dark(rgba(255,255,255,0.85), rgba(255,255,255,0.35)), inset 0 1px 0 light-dark(rgba(255,255,255,0.9), rgba(255,255,255,0.28)), 0 4px 14px rgba(0,0,0,0.10)",
  };
  const pressTransition = (on: boolean): string =>
    reducedMotion
      ? "none"
      : on
        ? "transform .16s cubic-bezier(.2,.9,.3,1.2), background-color .16s ease, box-shadow .16s ease"
        : "transform .38s cubic-bezier(.34,1.56,.64,1), background-color .2s ease, box-shadow .2s ease";
  const pages: (number | "…")[] = [];
  if (total <= 5) {
    for (let i = 1; i <= total; i++) pages.push(i);
  } else if (cur <= 3) {
    pages.push(1, 2, 3, "…", total);
  } else if (cur >= total - 2) {
    pages.push(1, "…", total - 2, total - 1, total);
  } else {
    pages.push(1, "…", cur, "…", total);
  }
  const idleBg = "var(--surface2, var(--bg, #F2F2F7))";
  const idleColor = "var(--text, #1C1C1E)";

  // 圓形直徑：44 為上限，列寬放不下時全部等比縮小（寬高相等正圓）。
  const navRef = useRef<HTMLElement>(null);
  const [navWidth, setNavWidth] = useState(0);
  const pageBtnCount = pages.filter((p) => p !== "…").length;
  const ellipsisCount = pages.length - pageBtnCount;
  const buttonCount = 4 + pageBtnCount;
  const fixedWidth = 8 + 6 + ellipsisCount * 14 + Math.max(0, pages.length - 1) * 2;
  const dia = navWidth > 0
    ? Math.max(28, Math.min(44, Math.floor((navWidth - fixedWidth) / buttonCount)))
    : 44;

  // 單一藍色圓形指示：量測目前頁按鈕 left 定位。只有箭頭點擊登記
  // slideTarget 且換頁真的到達該頁才滑移；點數字與外部換頁直接切換。
  const btnRefs = useRef(new Map<number, HTMLButtonElement>());
  const [box, setBox] = useState<{ left: number; animate: boolean } | null>(null);
  const [sliding, setSliding] = useState(false);
  const slideTimerRef = useRef<number | null>(null);
  const slideTargetRef = useRef<number | null>(null);
  const curRef = useRef(cur);
  curRef.current = cur;
  const measure = (animate: boolean) => {
    const btn = btnRefs.current.get(curRef.current);
    if (!btn) return;
    const left = btn.offsetLeft;
    setBox((prev) => (prev && prev.left === left && prev.animate === animate
      ? prev
      : { left, animate }));
  };
  const firstMeasure = useRef(true);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (nav && nav.clientWidth !== navWidth) setNavWidth(nav.clientWidth);
    const slide = !firstMeasure.current && slideTargetRef.current === cur && !reducedMotion;
    slideTargetRef.current = null;
    measure(slide);
    firstMeasure.current = false;
    if (slide) {
      setSliding(true);
      if (slideTimerRef.current != null) window.clearTimeout(slideTimerRef.current);
      slideTimerRef.current = window.setTimeout(() => setSliding(false), 350);
    } else {
      setSliding(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, total, pages.join(","), dia]);
  useEffect(() => () => {
    if (slideTimerRef.current != null) window.clearTimeout(slideTimerRef.current);
  }, []);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    let lastWidth = nav.clientWidth;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? nav.clientWidth;
      if (Math.abs(w - lastWidth) < 0.5) return;
      lastWidth = w;
      setNavWidth(w);
      measure(false);
    });
    ro.observe(nav);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const curPressed = pressed === `page-${cur}` && !reducedMotion;
  const circle = (on: boolean, extra: CSSProperties): CSSProperties => ({
    position: "absolute",
    left: 0,
    top: "50%",
    width: dia,
    height: dia,
    marginTop: -dia / 2,
    borderRadius: "50%",
    zIndex: 0,
    transform: on ? "scale(1.12)" : "scale(1)",
    transition: pressTransition(on),
    ...extra,
  });
  const arrow = (label: string, glyph: string, target: number, disabled: boolean) => {
    const on = pressed === label && !reducedMotion;
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          slideTargetRef.current = target;
          onPage(target);
        }}
        {...pressHandlers(label, disabled)}
        style={{
          ...baseBtn,
          width: dia,
          minWidth: dia,
          flex: `0 0 ${dia}px`,
          color: on ? "light-dark(#007AFF, #0A84FF)" : idleColor,
          fontWeight: on ? 700 : 500,
          fontSize: 16,
          opacity: disabled ? 0.3 : 1,
          cursor: disabled ? "default" : "pointer",
          zIndex: on ? 3 : undefined,
        }}
      >
        <span aria-hidden style={circle(on, { background: idleBg, ...(on ? glassPressed : {}) })} />
        <span aria-hidden style={{
          position: "relative", zIndex: 2,
          transform: on ? "scale(1.12)" : "scale(1)",
          transition: pressTransition(on),
        }}>{glyph}</span>
      </button>
    );
  };
  return (
    <nav ref={navRef} aria-label={ariaLabel} style={{ position: "relative", display: "flex", alignItems: "center", gap: 4, width: "100%", userSelect: "none", WebkitUserSelect: "none" }}>
      {box && (
        <span aria-hidden data-pagination-capsule
          style={{
            position: "absolute",
            top: (44 - dia) / 2,
            left: box.left,
            width: dia,
            height: dia,
            borderRadius: "50%",
            zIndex: 1,
            pointerEvents: "none",
            ...(curPressed ? blueGlassPressed : blueGlass),
            transform: curPressed ? "scale(1.12)" : "scale(1)",
            transition: reducedMotion
              ? "none"
              : `${box.animate ? `${SLIDE}, ` : ""}${pressTransition(curPressed)}`,
          }} />
      )}
      <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
        {arrow("到第一頁", "«", 1, cur <= 1)}
        {arrow("上一頁", "‹", cur - 1, cur <= 1)}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-evenly", gap: 2, flex: 1, minWidth: 0 }}>
        {pages.map((p, i) => {
          if (p === "…") {
            return (
              <span
                key={`e${i}`}
                aria-hidden
                style={{
                  height: 44,
                  width: 14,
                  flex: "0 0 14px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 14,
                  color: "var(--dim, #6B7280)",
                  userSelect: "none",
                  WebkitUserSelect: "none",
                }}
              >
                …
              </span>
            );
          }
          const on = pressed === `page-${p}` && !reducedMotion;
          const isCur = p === cur;
          const fontSize = p >= 100 ? (dia >= 42 ? 13 : 11.5) : p >= 10 ? 13.5 : 14;
          return (
            <button
              key={p}
              type="button"
              aria-label={`第 ${p} 頁`}
              aria-current={isCur ? "page" : undefined}
              ref={(el) => { if (el) btnRefs.current.set(p, el); else btnRefs.current.delete(p); }}
              onClick={() => {
                slideTargetRef.current = null;
                onPage(p);
              }}
              {...pressHandlers(`page-${p}`, false)}
              style={{
                ...baseBtn,
                width: dia,
                minWidth: dia,
                flex: `0 0 ${dia}px`,
                whiteSpace: "nowrap",
                zIndex: on && !isCur ? 3 : undefined,
              }}
            >
              <span aria-hidden style={circle(on && !isCur, {
                background: idleBg,
                ...(on && !isCur ? glassPressed : {}),
              })} />
              <span style={{
                position: "relative",
                zIndex: 2,
                color: isCur ? "#FFFFFF" : on ? "light-dark(#007AFF, #0A84FF)" : idleColor,
                fontWeight: isCur || on ? 700 : 500,
                fontSize,
                opacity: 1,
                textShadow: isCur && sliding ? "0 0 6px rgba(0,60,140,0.55), 0 1px 2px rgba(0,60,140,0.45)" : "none",
                transform: on && !isCur ? "scale(1.12)" : "scale(1)",
                transition: pressTransition(on && !isCur),
              }}>
                {p}
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
        {arrow("下一頁", "›", cur + 1, cur >= total)}
        {arrow("到最後一頁", "»", total, cur >= total)}
      </div>
    </nav>
  );
}
