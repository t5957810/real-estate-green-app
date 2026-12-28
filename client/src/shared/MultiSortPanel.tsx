// 由 template-viewer/shared/sync_shared.py 同步，禁止手改；改規格改來源檔再跑同步。
// 共用元件定版：MultiSortPanel 多條件拖曳排序（2026-12-21 使用者定版抽共用）
// 規格：觸發膠囊顯示排序摘要（條件多時摘要省略號截斷、膠囊不超出容器）；
// 展開面板分「已選（依優先序）／可加入」兩區，
// 已選列左側拖曳把手直接拖曳換優先序（跟手、其他列讓位、優先序數字即時
// 更新、放開定位），點已選列切升降、叉叉移除（列尾中間尺寸圓形按鈕：
// 視覺圓鈕約 30px 半透明白底、白叉置中，與列右緣／上下邊距均等約 7px，
// 整列藍色連續不斷裂、不貼淺藍方形底塊；觸控區 40x40 不可見擴大，
// 按壓回饋只在圓鈕本身、長按不選字、無外陰影），點可加入列加入（預設方向
// 由 option.defaultDir 決定）；把手 touch-action:none 只負責拖曳，清單其餘
// 區域照常捲動，兩者不衝突；把手聚焦時 ↑／↓ 鍵也可換序。
// 面板定位夾畫面內：開啟、點選項造成觸發膠囊文字變長／換行位移、捲動、
// 視窗寬度變化時都重新量測平移夾回安全邊距 12px 內（靠左觸發向右展開、
// 靠右向左收、靠底封頂高度清單內捲），點任何選項面板不得跑位或被裁。
// 捲動隔離：展開期間鎖背景捲動，面板清單 overscroll contain 只捲自己，
// 底部清除／完成列固定，關閉還原背景原位置。
// 介面參數化：options（key／label／defaultDir）、value（已選條件與方向、
// 陣列順序即優先序）、onChange。捲動隔離與面板夾限在共用 Overlay.tsx（2026-12-22 移出，
// 本檔 re-export 維持相容）。樣式 inline＋CSS 變數 fallback，不依賴
// 各工具 theme class，同步到任何小工具直接可用。
// 所有小工具照抄這一份（sync_shared.py 同步副本禁止手改），改規格改來源再跑同步。
import { useEffect, useRef, useState } from "react";

export interface SortCond { key: string; dir: "asc" | "desc" }
export interface SortOption { key: string; label: string; defaultDir?: "asc" | "desc" }


import { usePanelClamp, useScrollIsolation } from "./Overlay";
export { usePanelClamp, useScrollIsolation } from "./Overlay";

const ACCENT = "var(--accent, #007aff)";
const SURFACE = "var(--surface, #ffffff)";
const SURFACE2 = "var(--surface2, #f2f2f7)";
const DIM = "var(--dim, #6e6e73)";
const BORDER = "var(--border, #e3e3e8)";
const TEXT = "var(--text, #1c1c1e)";

interface DragState {
  key: string;
  startIndex: number;
  targetIndex: number;
  dy: number;
  rowH: number;
  phase: "drag" | "settle";
}

export function MultiSortPanel({ options, value, onChange, defaultSummary = "預設排序", panelLabel = "多條件排序" }: {
  options: SortOption[];
  value: SortCond[];
  onChange: (v: SortCond[]) => void;
  defaultSummary?: string;
  panelLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const startYRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);
  const panelClamp = usePanelClamp(open);
  useScrollIsolation(open);

  const labelOf = (key: string) => options.find((o) => o.key === key)?.label ?? key;
  const summary = value.length === 0
    ? defaultSummary
    : value.map((c) => `${labelOf(c.key)}${c.dir === "asc" ? "↑" : "↓"}`).join("、");
  const unselected = options.filter((o) => !value.some((c) => c.key === o.key));

  useEffect(() => () => {
    if (settleTimerRef.current != null) window.clearTimeout(settleTimerRef.current);
  }, []);

  const setDragBoth = (d: DragState | null) => { dragRef.current = d; setDrag(d); };

  /* 拖曳預覽順序：拖曳中不改 value，依 targetIndex 算預覽排列，
     優先序數字與其他列讓位即時跟著變；放開定位後才 onChange。 */
  const previewOrder = (d: DragState): SortCond[] => {
    const next = [...value];
    const [moved] = next.splice(d.startIndex, 1);
    if (moved) next.splice(d.targetIndex, 0, moved);
    return next;
  };
  const previewIndexOf = (key: string): number => {
    if (!drag) return value.findIndex((c) => c.key === key);
    return previewOrder(drag).findIndex((c) => c.key === key);
  };

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, cond: SortCond, index: number) => {
    if (dragRef.current) return;
    const row = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-sort-row]");
    const rowH = (row?.offsetHeight ?? 44) + 4;
    startYRef.current = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragBoth({ key: cond.key, startIndex: index, targetIndex: index, dy: 0, rowH, phase: "drag" });
  };
  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.phase !== "drag") return;
    const minDy = -d.startIndex * d.rowH;
    const maxDy = (value.length - 1 - d.startIndex) * d.rowH;
    const dy = Math.max(minDy, Math.min(maxDy, e.clientY - startYRef.current));
    const targetIndex = Math.max(0, Math.min(value.length - 1, d.startIndex + Math.round(dy / d.rowH)));
    if (dy !== d.dy || targetIndex !== d.targetIndex) setDragBoth({ ...d, dy, targetIndex });
  };
  const endDrag = () => {
    const d = dragRef.current;
    if (!d || d.phase !== "drag") return;
    const settleDy = (d.targetIndex - d.startIndex) * d.rowH;
    setDragBoth({ ...d, dy: settleDy, phase: "settle" });
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      if (d.targetIndex !== d.startIndex) onChange(previewOrder(d));
      setDragBoth(null);
    }, 170);
  };
  const keyMove = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    onChange(next);
  };

  return (
    <div style={{ position: "relative", minWidth: 0 }}>
      <style>{"@keyframes msp-pop{from{opacity:0;transform:scale(.96) translateY(6px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.msp-pop{animation:none!important}}.msp-remove-circle{transition:background-color 120ms ease,transform 120ms ease}.msp-remove:active .msp-remove-circle{background:rgba(255,255,255,0.45)!important;transform:scale(.9)}.msp-remove:focus-visible{outline:2px solid rgba(255,255,255,0.9);outline-offset:-2px}@media (prefers-reduced-motion:reduce){.msp-remove-circle{transition:none}.msp-remove:active .msp-remove-circle{transform:none}}"}</style>
      <button type="button" aria-expanded={open} aria-label={`排序：${summary}`}
        onClick={() => setOpen(!open)}
        style={{
          display: "flex", alignItems: "center", gap: 6, height: 44, padding: "0 14px",
          maxWidth: "100%", minWidth: 0,
          borderRadius: 999, border: "none", background: SURFACE2, color: TEXT,
          fontSize: 14, fontWeight: 600, cursor: "pointer", WebkitTapHighlightColor: "transparent",
        }}>
        <svg aria-hidden width="13" height="16" viewBox="0 0 13 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M3 5.5 6.5 2 10 5.5" /><path d="M3 10.5 6.5 14 10 10.5" /></svg>
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{summary}</span>
        <span aria-hidden style={{ fontSize: 12, color: DIM, flexShrink: 0 }}>▾</span>
      </button>
      {open && (
        <>
          <button type="button" aria-label="關閉排序面板" onClick={() => setOpen(false)}
            style={{
              position: "fixed", inset: 0, zIndex: 30, background: "transparent",
              border: "none", cursor: "default", touchAction: "none", overscrollBehavior: "contain",
              WebkitTapHighlightColor: "transparent",
            }} />
          <div ref={panelClamp.ref} data-floating-panel role="group" aria-label={panelLabel}
            className="msp-pop"
            style={{
              ...panelClamp.style,
              position: "absolute", left: 0, top: 52, zIndex: 40,
              display: "flex", flexDirection: "column", width: 256,
              maxWidth: "calc(100vw - 24px)", padding: 12, borderRadius: 16,
              overscrollBehavior: "contain", color: TEXT,
              background: `color-mix(in srgb, ${SURFACE} 98%, transparent)`,
              backdropFilter: "blur(22px) saturate(1.4)",
              WebkitBackdropFilter: "blur(22px) saturate(1.4)",
              border: `1px solid color-mix(in srgb, ${TEXT} 8%, transparent)`,
              /* 陰影分層（2026-12-21 定版）：排序面板屬浮動層，柔和陰影
                 0 8px 24px rgba(0,0,0,0.12) 加 0 2px 6px rgba(0,0,0,0.08)；
                 讀各工具 --float-shadow（深色加深約 0.35），未定義用淺色 fallback */
              boxShadow: "var(--float-shadow, 0 8px 24px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.08))",
              animation: "msp-pop 260ms cubic-bezier(0.32,0.72,0.24,1)",
            }}>
            <p style={{ flexShrink: 0, margin: 0, fontSize: 12, color: DIM }}>
              點條件加入、再點切升降；已選列拖曳左側把手換優先序
            </p>
            <div data-panel-scroll aria-label="排序條件清單"
              style={{
                marginTop: 8, minHeight: 0, flex: 1, overflowY: "auto",
                overscrollBehavior: "contain", touchAction: "pan-y",
                scrollbarGutter: "stable",
              }}>
              {value.length > 0 && (
                <>
                  <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 700, color: DIM }}>
                    已選（依優先序）
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {value.map((cond, i) => {
                      const isDragged = drag?.key === cond.key;
                      const previewIdx = previewIndexOf(cond.key);
                      const offset = !drag ? 0
                        : isDragged ? drag.dy
                        : (previewIdx - i) * drag.rowH;
                      return (
                        <div key={cond.key} data-sort-row
                          style={{
                            position: "relative", zIndex: isDragged ? 10 : 1,
                            display: "flex", alignItems: "center", gap: 2, height: 44,
                            /* 右 padding 2＋觸控區內圓鈕邊距 5＝圓鈕距列右緣 7，
                               與上下 (44-30)/2=7 均等 */
                            padding: "0 2px 0 4px", borderRadius: 12,
                            background: ACCENT, color: "#fff",
                            transform: offset ? `translateY(${offset}px)` : undefined,
                            transition: isDragged && drag?.phase === "drag"
                              ? "none" : "transform 180ms ease",
                            /* 拖曳中列浮起柔和陰影（陰影分層）；靜止列內容層無陰影 */
                            boxShadow: isDragged ? "0 6px 16px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.10)" : "none",
                          }}>
                          <button type="button"
                            aria-label={`拖曳調整${labelOf(cond.key)}優先序（目前第 ${previewIdx + 1}）`}
                            onPointerDown={(e) => startDrag(e, cond, i)}
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowUp") { e.preventDefault(); keyMove(i, -1); }
                              if (e.key === "ArrowDown") { e.preventDefault(); keyMove(i, 1); }
                            }}
                            style={{
                              display: "flex", alignItems: "center", justifyContent: "center",
                              width: 36, height: 44, flexShrink: 0, padding: 0,
                              border: "none", background: "transparent", color: "#fff",
                              cursor: isDragged ? "grabbing" : "grab", touchAction: "none",
                              WebkitTapHighlightColor: "transparent",
                            }}>
                            <svg aria-hidden width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
                              {[2, 8, 14].map((cy) => (
                                <g key={cy}><circle cx="2.5" cy={cy} r="1.6" /><circle cx="7.5" cy={cy} r="1.6" /></g>
                              ))}
                            </svg>
                          </button>
                          <span aria-hidden style={{
                            width: 18, flexShrink: 0, textAlign: "center",
                            fontSize: 12, fontWeight: 700, opacity: 0.85,
                            fontVariantNumeric: "tabular-nums",
                          }}>{previewIdx + 1}</span>
                          <button type="button"
                            aria-label={`${labelOf(cond.key)}目前${cond.dir === "asc" ? "升序" : "降序"}，點按切換升降`}
                            onClick={() => onChange(value.map((c) =>
                              c.key === cond.key ? { ...c, dir: c.dir === "asc" ? "desc" : "asc" } : c))}
                            style={{
                              flex: 1, minWidth: 0, height: 44, padding: "0 2px",
                              border: "none", background: "transparent", color: "#fff",
                              fontSize: 14, fontWeight: 700, textAlign: "left", cursor: "pointer",
                              WebkitTapHighlightColor: "transparent",
                            }}>
                            {labelOf(cond.key)}<span aria-hidden> {cond.dir === "asc" ? "↑" : "↓"}</span>
                          </button>
                          <button type="button" className="msp-remove" aria-label={`移除排序 ${labelOf(cond.key)}`}
                            onClick={() => onChange(value.filter((c) => c.key !== cond.key))}
                            style={{
                              /* 觸控區 40x40 不可見擴大，視覺只有中間 30px 圓鈕 */
                              display: "flex", alignItems: "center", justifyContent: "center",
                              width: 40, height: 40, flexShrink: 0, padding: 0,
                              border: "none", borderRadius: 999, background: "transparent",
                              color: "#fff", cursor: "pointer",
                              WebkitTapHighlightColor: "transparent",
                              userSelect: "none", WebkitUserSelect: "none",
                              WebkitTouchCallout: "none",
                            }}>
                            <span aria-hidden className="msp-remove-circle" style={{
                              display: "flex", alignItems: "center", justifyContent: "center",
                              width: 30, height: 30, borderRadius: "50%",
                              background: "rgba(255,255,255,0.28)",
                            }}>
                              <svg width="12" height="12" viewBox="0 0 12 12" fill="none"
                                stroke="#fff" strokeWidth="2" strokeLinecap="round">
                                <path d="M2 2l8 8M10 2l-8 8" />
                              </svg>
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {value.length === 0 && (
                <p style={{ margin: "0 0 4px", fontSize: 13, color: DIM }}>
                  尚未選排序條件，目前用{defaultSummary}；點下方條件加入。
                </p>
              )}
              {unselected.length > 0 && (
                <>
                  <p style={{ margin: "10px 0 4px", fontSize: 12, fontWeight: 700, color: DIM }}>可加入</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {unselected.map((o) => (
                      <button key={o.key} type="button" aria-label={`加入排序條件 ${o.label}`}
                        onClick={() => onChange([...value, { key: o.key, dir: o.defaultDir ?? "asc" }])}
                        style={{
                          display: "flex", alignItems: "center", gap: 6, height: 44,
                          padding: "0 12px", border: "none", borderRadius: 12,
                          background: SURFACE2, color: TEXT, fontSize: 14, fontWeight: 600,
                          textAlign: "left", cursor: "pointer", WebkitTapHighlightColor: "transparent",
                        }}>
                        <span aria-hidden style={{ color: DIM }}>＋</span>{o.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div style={{
              display: "flex", gap: 6, flexShrink: 0, marginTop: 8, paddingTop: 10,
              borderTop: `1px solid ${BORDER}`,
            }}>
              <button type="button" onClick={() => onChange([])}
                style={{
                  flex: 1, height: 44, border: "none", borderRadius: 999,
                  background: SURFACE2, color: TEXT, fontSize: 14, fontWeight: 700,
                  cursor: "pointer", WebkitTapHighlightColor: "transparent",
                }}>清除</button>
              <button type="button" onClick={() => setOpen(false)}
                style={{
                  flex: 1, height: 44, border: "none", borderRadius: 999,
                  background: ACCENT, color: "#fff", fontSize: 14, fontWeight: 700,
                  cursor: "pointer", WebkitTapHighlightColor: "transparent",
                }}>完成</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
