// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
import { useEffect, useLayoutEffect, useRef, useState } from "react";

/* Liquid Glass 膠囊滑移切換列（v1.7.0 試作、v1.8.0 補按壓先放大、
   v1.10.0 配色改 iOS 27 灰藍黑、v1.13.0 平時無玻璃按住才玻璃）：
   定版：沒有長按時不用玻璃特效，點了（按住當下）才有。整列
   近白實心平面細邊框（無 backdrop blur、無高光、不透字、無外
   陰影；iOS 27 截圖量測整列約 RGB 253），選中膠囊定住時實心灰
   平面約 RGB 220／#DCDCDC（原生未按量測），以 spring 滑移到新
   位置，移動途中依速度拉伸（scaleX 放大、scaleY 微縮）到位
   回彈、途中同樣平面；tab 寬度不一時膠囊同時平滑變寬變窄
   （寬度獨立 spring），換行到第二列時 y 一併滑移。選中文字
   iOS 藍 #007AFF 加粗、未選中近黑（約 RGB 15，不用 dim 灰）；
   深色整列實心深灰平面、定住膠囊實心深灰平面、選中亮藍
   #0A84FF、未選中白色（配色都在 theme.css）。
   按壓（v1.8.0）：pointerdown 膠囊目標切到被按 tab 並整體放大
   約 1.10（寬高同比例、高度略超出列），當下才轉玻璃特效：
   實心層淡出、半透明約 #EBEBEA（原生長按量測約 RGB 235，
   v1.12.0 指正不得淡到近白）、背景模糊透字、亮邊高光與邊框
   輪廓隨按壓進度出現，被按 tab 文字按住當下就變藍加粗並微
   放大約 1.05；按未選中 tab 時膠囊以玻璃狀態出現。按住維持
   放大玻璃，pointerup 才提交選中，膠囊 spring 彈回 1.0 並
   轉回實心 #DCDCDC 平面定住、玻璃消失。
   按住拖出（超出按鈕範圍）、捲動取消（pointercancel）、視窗失焦
   都還原到原選中格且不提交，不卡放大；快速連點帶速度改向。
   放大只用 transform，不推版面；膠囊 z-index 在列內、鄰居文字之下
   但蓋住鄰居底色，容器不裁切（列本身無 overflow hidden）。
   位置與版面不動（不搬底部浮動），只換質感與移動方式。
   首次掛載／重新整理直接定位在選中格，不從第一格滑入；
   prefers-reduced-motion 直接切換（不放大、無拉伸回彈）。
   鍵盤：←／→／Home／End 移動並選取（roving tabindex），
   Enter／Space 走 click 提交、不放大；role=tablist／tab＋aria-selected。
   用在圖庫自身變體切換 VariantTabs（10 處）與 live example 內
   分段控制 Seg（10 處，v1.9.0 使用者截圖指正選中應變藍色後套用，
   equal 等寬滿版、高度維持原 Seg 尺寸，同一份邏輯不另寫動畫）。
   2026-12-22 使用者定版抽進跨專案 shared 單一來源
   （template-viewer/shared/LiquidGlassTabs.tsx，sync_shared.py
   同步副本、副本禁止手改）：房地產 App 社區頁「完整版｜Green」
   變體開關（equal 等寬）與共用元件圖庫共用同一份，不各寫一份。
   樣式在各工具 theme.css 的 .liquid-glass-tabs／.lg-tab-* 區塊
   （定住灰膠囊平面、選中藍色加粗、按住放大變淺轉玻璃、
   放開才切換），新工具套用時整段複製過去。
   2026-12-26 使用者截圖指正 tab 文字太靠近膠囊邊緣：每格左右
   內距統一 px-6（24px；equal 原 px-1 只有 4px、自然寬原
   px-3.5 14px，容器 shrink-to-fit 時文字幾乎貼著選中膠囊），
   文字與膠囊左右邊緣留約 20px 以上呼吸空間（equal 均分格寬
   時最長標籤格的實際間距略小於內距，故內距取 24px）；equal 滿版時內距
   不改變格寬（flex-1 決定），只影響 shrink-to-fit 容器總寬，
   套用處須確認 390 寬不溢位、不擠壓同列其他按鈕。 */

interface Box { x: number; y: number; w: number; h: number }
interface Anim extends Box {
  vx: number; vy: number; vw: number; vh: number;
  s: number; vs: number; raf: number | null;
}
interface Target extends Box { press: number }

const PRESS_SCALE = 1.1;

export function LiquidGlassTabs({ label, options, value, onChange, className = "", equal = false }: {
  label: string;
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
  className?: string;
  /* equal：分段控制型等寬滿版（Seg 用），不換行、每格 flex-1、
     高度 h-10（v1.14.0 P1：按鈕 36→40、容器 p-1 後總高 48，
     接近官方 Segmented Large 50）；其餘膠囊滑移／按壓邏輯共用。 */
  equal?: boolean;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const capsuleRef = useRef<HTMLSpanElement>(null);
  const btnRefs = useRef(new Map<string, HTMLButtonElement>());
  const animRef = useRef<Anim | null>(null);
  const targetRef = useRef<Target | null>(null);
  const pressedRef = useRef<{ key: string; pointerId: number } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const measure = (key: string): Box | null => {
    const btn = btnRefs.current.get(key);
    if (!btn) return null;
    return { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
  };

  const apply = (a: Anim) => {
    const cap = capsuleRef.current;
    if (!cap) return;
    // 拉伸依水平速度：途中 scaleX 放大、scaleY 微縮，停下回到 1（回彈感）；
    // 按壓放大 s 寬高同比例疊乘，中心不動、只用 transform 不推版面
    const stretch = Math.min(0.16, Math.abs(a.vx) / 2600);
    cap.style.width = `${a.w}px`;
    cap.style.height = `${a.h}px`;
    cap.style.transform =
      `translate3d(${a.x}px, ${a.y}px, 0) scale(${a.s * (1 + stretch)}, ${a.s * (1 - stretch / 2)})`;
    // 按壓進度 0→1 驅動 theme.css：實心平面層淡出、玻璃層
    // （半透明＋blur＋亮邊）只在按住時出現，放開淡回平面
    const p = Math.min(1, Math.max(0, (a.s - 1) / (PRESS_SCALE - 1)));
    cap.style.setProperty("--lg-press", p.toFixed(3));
    cap.style.opacity = "1";
  };

  const placeInstant = (box: Box) => {
    if (animRef.current?.raf != null) cancelAnimationFrame(animRef.current.raf);
    const a: Anim = { ...box, vx: 0, vy: 0, vw: 0, vh: 0, s: 1, vs: 0, raf: null };
    animRef.current = a;
    targetRef.current = { ...box, press: 1 };
    apply(a);
  };

  const ensureLoop = () => {
    const a = animRef.current;
    if (!a || a.raf != null) return;
    let last = performance.now();
    const step = (now: number) => {
      const target = targetRef.current;
      if (!target) { a.raf = null; return; }
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      // 位置 spring 較硬帶一點 overshoot 回彈；寬度 spring 稍軟，
      // 寬度不一時平滑變寬窄、不先縮再長；快速連點帶速度改向不跳格。
      // 按壓放大 spring 更硬、放開帶一點彈性下沉再定住（影片手感）。
      const spring = (pos: number, vel: number, goal: number, k: number, c: number): [number, number] => {
        const accel = -k * (pos - goal) - c * vel;
        const v = vel + accel * dt;
        return [pos + v * dt, v];
      };
      [a.x, a.vx] = spring(a.x, a.vx, target.x, 300, 27);
      [a.y, a.vy] = spring(a.y, a.vy, target.y, 300, 27);
      [a.w, a.vw] = spring(a.w, a.vw, target.w, 240, 25);
      [a.h, a.vh] = spring(a.h, a.vh, target.h, 240, 25);
      [a.s, a.vs] = target.press > 1
        ? spring(a.s, a.vs, target.press, 420, 26)
        : spring(a.s, a.vs, target.press, 320, 23);
      apply(a);
      const settled =
        Math.abs(a.x - target.x) < 0.4 && Math.abs(a.y - target.y) < 0.4 &&
        Math.abs(a.w - target.w) < 0.4 && Math.abs(a.h - target.h) < 0.4 &&
        Math.abs(a.s - target.press) < 0.0015 &&
        Math.abs(a.vx) < 6 && Math.abs(a.vy) < 6 && Math.abs(a.vw) < 6 &&
        Math.abs(a.vs) < 0.02;
      if (settled) {
        a.x = target.x; a.y = target.y; a.w = target.w; a.h = target.h;
        a.s = target.press;
        a.vx = a.vy = a.vw = a.vh = a.vs = 0; a.raf = null;
        apply(a);
      } else {
        a.raf = requestAnimationFrame(step);
      }
    };
    a.raf = requestAnimationFrame(step);
  };

  const springTo = (box: Box, press = 1) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !animRef.current) { placeInstant(box); return; }
    targetRef.current = { ...box, press };
    ensureLoop();
  };

  // 選中改變：spring 滑移；首次掛載直接定位（不從第一格滑入）。
  // 按住期間目標由按壓邏輯掌控，外部 value 變化不搶目標；
  // 放開提交時 pressed 已先清除，這裡量到加粗後寬度再 retarget 定住。
  useLayoutEffect(() => {
    if (pressedRef.current) return;
    const box = measure(value);
    if (!box) {
      // value 不在選項內（範例共用狀態跨條目殘留）：膠囊隱藏不留舊位，
      // 按任一格照常提交；鍵盤入口由第一格 tabIndex 兜底
      if (animRef.current?.raf != null) cancelAnimationFrame(animRef.current.raf);
      animRef.current = null;
      targetRef.current = null;
      if (capsuleRef.current) capsuleRef.current.style.opacity = "0";
      return;
    }
    if (!animRef.current) placeInstant(box);
    else springTo(box);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options]);

  // 按住後文字變藍加粗會讓按鈕微變寬（原選中退回未選中字重微變窄），
  // 膠囊目標重量一次跟上，放大膠囊完整罩住被按 tab、不偏一邊；
  // 放開／取消後字重恢復，重量選中格校正 endPress 當下量到的舊寬度，
  // 膠囊定住不偏幾 px
  useLayoutEffect(() => {
    if (pressedKey) {
      const box = measure(pressedKey);
      if (box) springTo(box, PRESS_SCALE);
    } else if (animRef.current) {
      const box = measure(valueRef.current);
      if (box) springTo(box, 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pressedKey]);

  // 容器尺寸變化（旋轉、寬度改變、字體載入）重新量測直接定位，不亂滑；
  // 按住中不搶目標，放開／取消時各自重量
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const ro = new ResizeObserver(() => {
      if (pressedRef.current) return;
      const box = measure(valueRef.current);
      if (box && animRef.current?.raf == null) placeInstant(box);
    });
    ro.observe(bar);
    const cancelOnBlur = () => endPressRef.current(false);
    window.addEventListener("blur", cancelOnBlur);
    return () => {
      ro.disconnect();
      window.removeEventListener("blur", cancelOnBlur);
      if (animRef.current?.raf != null) cancelAnimationFrame(animRef.current.raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const endPress = (commit: boolean) => {
    const pressed = pressedRef.current;
    if (!pressed) return;
    pressedRef.current = null;
    setPressedKey(null);
    if (commit) {
      const box = measure(pressed.key);
      if (box) springTo(box, 1);
      if (pressed.key !== valueRef.current) onChange(pressed.key);
    } else {
      // 拖出／捲動取消：膠囊彈回原選中格、縮回 1.0、顏色回深，不提交
      const box = measure(valueRef.current);
      if (box) springTo(box, 1);
    }
  };
  const endPressRef = useRef(endPress);
  endPressRef.current = endPress;

  const onPointerDown = (key: string) => (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (pressedRef.current) return; // 多指同時按只認第一指
    suppressClickUntilRef.current = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = measure(key);
    if (!box) return;
    pressedRef.current = { key, pointerId: e.pointerId };
    setPressedKey(key);
    springTo(box, PRESS_SCALE);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (pressedRef.current?.pointerId === e.pointerId) endPress(true);
  };
  const onPointerCancel = (e: React.PointerEvent) => {
    if (pressedRef.current?.pointerId === e.pointerId) endPress(false);
  };
  // 按住拖出按鈕範圍（觸控有 implicit capture、pointerleave 不觸發，
  // 靠 move 座標判定；留 12px 容差避免手指微晃就取消）→ 還原不提交，
  // 並壓掉隨後可能補發的 click（capture 會把 click 送回按鈕）
  const onPointerMove = (e: React.PointerEvent) => {
    const pressed = pressedRef.current;
    if (!pressed || pressed.pointerId !== e.pointerId) return;
    const btn = btnRefs.current.get(pressed.key);
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const slop = 12;
    if (e.clientX < r.left - slop || e.clientX > r.right + slop ||
        e.clientY < r.top - slop || e.clientY > r.bottom + slop) {
      suppressClickUntilRef.current = Date.now() + 600;
      endPress(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = options.findIndex((o) => o.key === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % options.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + options.length) % options.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const opt = options[next];
    if (!opt) return;
    onChange(opt.key);
    btnRefs.current.get(opt.key)?.focus({ preventScroll: true });
  };

  return (
    <div ref={barRef} role="tablist" aria-label={label} onKeyDown={onKeyDown}
      className={`liquid-glass-tabs relative flex gap-1 p-1 ${equal ? "flex-nowrap" : "flex-wrap"} ${className}`}>
      <span ref={capsuleRef} aria-hidden className="lg-tab-capsule" style={{ opacity: 0 }} />
      {options.map((o, i) => {
        const selected = value === o.key;
        const pressed = pressedKey === o.key;
        // 按壓期間只有被按 tab 藍色加粗（膠囊已移過去），原選中先退回
        // 黑色（深色白色）；取消還原時恢復原選中，提交後新選中接手，不出現兩個藍字
        const visualSelected = pressedKey ? pressed : selected;
        return (
          <button key={o.key} type="button" role="tab" aria-selected={selected}
            tabIndex={selected || (!options.some((x) => x.key === value) && i === 0) ? 0 : -1}
            ref={(el) => { if (el) btnRefs.current.set(o.key, el); else btnRefs.current.delete(o.key); }}
            onPointerDown={onPointerDown(o.key)}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerMove={onPointerMove}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              // 拖出取消後補發的 click 不提交；鍵盤 Enter／Space（detail 0）照常
              if (e.detail !== 0 && Date.now() < suppressClickUntilRef.current) return;
              onChange(o.key);
            }}
            className={`lg-tab-btn relative z-10 rounded-full text-sm ${equal ? "h-10 min-w-0 flex-1 px-6" : "h-10 px-6"} ${visualSelected ? "is-selected" : ""} ${pressed ? "is-pressed" : ""}`}>
            <span className={`lg-tab-label ${equal ? "whitespace-nowrap" : ""}`}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
