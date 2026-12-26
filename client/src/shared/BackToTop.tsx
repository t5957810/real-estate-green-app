// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：BackToTopButton 回到頂部＋DragScrollbar 右側可
// 拖拉捲軸（2026-12-22 使用者定版抽跨專案共用；先前六工具各寫，
// 捲動容器尋找邏輯也多處重複，現收在共用 Overlay.tsx）。
// 回到頂部特殊限定格式：藍色玻璃圓鈕＋白色向上箭頭（不要白色
// 版），48×48 右下、bottom-safe-offset-6 避安全區與底部控制、
// 浮動層柔和陰影；滑過一段出現、回頂後隱藏，顯示加遲滯
// （出現門檻高於消失門檻）門檻附近回彈不反覆閃；分頁列等
// 標 data-avoid-go-top 的元素進到畫面下緣時平順上移避開、
// 不蓋住分頁按鈕（transform transition 一次到位不抖）；
// 減少動態設定改直接跳頂。toast 堆疊自帶 data-avoid-go-top。
// 捲軸：全畫面只一條，綁頁面捲動容器，滑塊長度依可視比例、
// 位置依捲動比例，可拖拉、點軌道跳轉；滑塊同步不只靠 scroll
// 事件，ResizeObserver 盯容器與內容根節點即時同步（內容高度
// 變化不等第一次捲動才跳變），顯示加遲滯加 opacity 淡入淡出
// 不閃；層級在置頂列之上、回到頂部與 dialog／toast 之下。
// 樣式 inline＋light-dark() 自帶淺深色，不依賴各工具 theme class；
// bottom 定位用 tailwindcss-safe-area class（Android 導覽列也算）。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），
// 長頁成對放 <DragScrollbar />＋<BackToTopButton />，不得自寫。
import { useEffect, useRef, useState } from "react";
import { findPageScroller, scrollPageTo } from "./Overlay";

const STYLE = `
@keyframes shared-gotop-in { from { opacity: 0; transform: scale(0.9) translateY(8px); } to { opacity: 1; transform: none; } }
.shared-gotop { animation: shared-gotop-in 260ms cubic-bezier(0.32,0.72,0.24,1); }
.shared-gotop:active { scale: 0.94; }
@media (prefers-reduced-motion: reduce) { .shared-gotop { animation: none; } .shared-gotop:active { scale: none; } }
`;

export function BackToTopButton({ label = "回到頂部" }: { label?: string }) {
  const [show, setShow] = useState(false);
  const [lift, setLift] = useState(0);
  const showRef = useRef(false);
  const liftRef = useRef(0);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = findPageScroller();
        const top = el?.scrollTop ?? window.scrollY;
        // 遲滯：340 出現、280 才消失，門檻附近回彈不反覆閃
        const nextShow = showRef.current ? top > 280 : top > 340;
        if (nextShow !== showRef.current) {
          showRef.current = nextShow;
          setShow(nextShow);
        }
        /* 避讓：data-avoid-go-top 元素（分頁列、toast 堆疊）進到
           按鈕 home 區時上移讓開，遲滯 36px 不抖；toast 在按鈕
           上方浮動本來就不進 home 區，量到才抬。 */
        const btnSize = 48;
        const homeBottom = window.innerHeight - 24; // bottom-safe-offset-6 近似
        let required = 0;
        document.querySelectorAll("[data-avoid-go-top]").forEach((node) => {
          const r = node.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          if (r.right <= window.innerWidth - 72 || r.left >= window.innerWidth - 8) return;
          if (r.top < homeBottom && r.bottom > homeBottom - btnSize - 36) {
            required = Math.max(required, homeBottom - r.top + 12);
          }
        });
        const nextLift = required > 0 ? required : liftRef.current > 0 && required === 0 ? 0 : liftRef.current;
        if (Math.abs(nextLift - liftRef.current) > 1) {
          liftRef.current = nextLift;
          setLift(nextLift);
        }
      });
    };
    const el = findPageScroller();
    el?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      el?.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      cancelAnimationFrame(raf);
    };
  }, []);

  if (!show) return null;
  return (
    <>
      <style>{STYLE}</style>
      <button type="button" aria-label={label}
        onClick={() => scrollPageTo(0,
          window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth")}
        className="shared-gotop bottom-safe-offset-6"
        style={{
          position: "fixed", right: 16, zIndex: 60,
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 48, height: 48, borderRadius: 999,
          // 藍色玻璃白箭頭（特殊限定格式）＋浮動層柔和陰影
          background: "color-mix(in srgb, var(--accent, light-dark(#007aff, #0a84ff)) 72%, transparent)",
          backdropFilter: "blur(14px) saturate(1.6)",
          WebkitBackdropFilter: "blur(14px) saturate(1.6)",
          border: "1px solid rgba(255,255,255,0.45)",
          boxShadow: "var(--float-shadow, 0 8px 24px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.08))",
          color: "#fff", fontSize: 20, fontWeight: 600, cursor: "pointer",
          // translate 與按壓 scale 分開，避讓移動不被按壓覆蓋
          translate: lift > 0 ? `0 ${-lift}px` : "0 0",
          transition: "translate 320ms cubic-bezier(0.32,0.72,0.24,1)",
          userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
          WebkitTapHighlightColor: "transparent",
        }}>
        <span aria-hidden>↑</span>
      </button>
    </>
  );
}

export function DragScrollbar() {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(false);
  const visibleRef = useRef(false);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = findPageScroller();
        const track = trackRef.current, thumb = thumbRef.current;
        if (!el || !track || !thumb) return;
        const max = el.scrollHeight - el.clientHeight;
        const trackH = track.clientHeight;
        const thumbH = Math.max(44, (el.clientHeight / el.scrollHeight) * trackH);
        thumb.style.height = `${thumbH}px`;
        thumb.style.transform = `translateY(${max > 0 ? (el.scrollTop / max) * (trackH - thumbH) : 0}px)`;
        // 遲滯：可捲距離 >24 才顯示、<=4 才隱藏，載入中高度在
        // 門檻附近增減不讓捲軸一閃一閃
        const nextVisible = visibleRef.current ? max > 4 : max > 24;
        if (nextVisible !== visibleRef.current) {
          visibleRef.current = nextVisible;
          track.style.opacity = nextVisible ? "1" : "0";
          track.style.pointerEvents = nextVisible ? "auto" : "none";
        }
      });
    };
    const el = findPageScroller();
    el?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    /* 內容高度變化（偏好載入、篩選、換頁、切明細）沒有 scroll
       事件，ResizeObserver 盯捲動容器與內容根節點即時同步；
       內容根節點被換掉時 MutationObserver 重新綁定。 */
    const ro = new ResizeObserver(update);
    let observed: Element | null = null;
    const bindContent = () => {
      const content = el?.firstElementChild ?? null;
      if (content === observed) return;
      if (observed) ro.unobserve(observed);
      observed = content;
      if (observed) ro.observe(observed);
      update();
    };
    if (el) ro.observe(el);
    bindContent();
    const mo = el ? new MutationObserver(bindContent) : null;
    if (el && mo) mo.observe(el, { childList: true });
    update();
    return () => {
      el?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      ro.disconnect();
      mo?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const jump = (clientY: number) => {
    const el = findPageScroller(), track = trackRef.current;
    if (!el || !track) return;
    const r = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
  };

  return (
    <div ref={trackRef} aria-hidden
      style={{
        position: "fixed", right: 4, top: 96, bottom: 96, width: 16, zIndex: 55,
        opacity: 0, pointerEvents: "none", touchAction: "none",
        transition: "opacity 200ms ease",
      }}
      onPointerDown={(e) => {
        dragRef.current = true;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        jump(e.clientY);
      }}
      onPointerMove={(e) => { if (dragRef.current) jump(e.clientY); }}
      onPointerUp={() => { dragRef.current = false; }}
      onPointerCancel={() => { dragRef.current = false; }}>
      <div ref={thumbRef} style={{
        margin: "0 auto", width: 6, borderRadius: 999,
        background: "color-mix(in srgb, var(--dim, light-dark(#6e6e73, #98989f)) 60%, transparent)",
      }} />
    </div>
  );
}
