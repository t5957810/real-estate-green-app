import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { pageScrollTop, pageScroller } from "../lib/scroll";

/* 社區列表虛擬捲動（v1.0.18 同步主版 v1.42.0）：整頁捲動不變，
   只渲染可見範圍加上下緩衝的卡片；卡片高度量測後以 key 快取，
   未量測用估計高度，捲動位置以 spacer 撐出總高。截圖匯出前
   export 引擎派發事件暫時全渲染，匯出後還原；⋯ 選單開關可
   切回全渲染（退路）。tab 保留掛載、高度快取不丟，切回依
   既有捲動還原位置重算可見範圍。 */

export const EXPORT_FULL_RENDER_EVENT = "export-full-render";

const ESTIMATED_HEIGHT = 232;
const OVERSCAN_PX = 900;

export function VirtualList<T>({
  items,
  itemKey,
  renderItem,
  enabled,
  active,
  gap = 12,
  className,
}: {
  items: T[];
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  enabled: boolean;
  active: boolean;
  gap?: number;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef(new Map<string, number>());
  const [heightVersion, setHeightVersion] = useState(0);
  const [range, setRange] = useState({ start: 0, end: Math.min(items.length, 24) });
  const [forceFull, setForceFull] = useState(false);
  const widthRef = useRef(0);

  useEffect(() => {
    const onExport = (e: Event) => {
      const detail = (e as CustomEvent<{ full: boolean }>).detail;
      setForceFull(!!detail?.full);
    };
    window.addEventListener(EXPORT_FULL_RENDER_EVENT, onExport);
    return () => window.removeEventListener(EXPORT_FULL_RENDER_EVENT, onExport);
  }, []);

  const offsets = useMemo(() => {
    void heightVersion;
    const arr = new Array<number>(items.length + 1);
    arr[0] = 0;
    for (let i = 0; i < items.length; i++) {
      const h = heightsRef.current.get(itemKey(items[i]!)) ?? ESTIMATED_HEIGHT;
      arr[i + 1] = arr[i]! + h + (i < items.length - 1 ? gap : 0);
    }
    return arr;
    // itemKey 由呼叫端固定身分傳入
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, gap, heightVersion]);

  const totalHeight = offsets[items.length] ?? 0;

  const computeRange = useCallback(() => {
    if (!enabled || forceFull || !active) return;
    const el = containerRef.current;
    if (!el || items.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return;
    if (widthRef.current && Math.abs(widthRef.current - rect.width) > 1) {
      heightsRef.current.clear();
      setHeightVersion((v) => v + 1);
    }
    widthRef.current = rect.width;
    // rect.top 是相對視窗；可見區在容器內的起訖（px）
    const viewTop = -rect.top - OVERSCAN_PX;
    const viewBottom = window.innerHeight - rect.top + OVERSCAN_PX;
    let lo = 0;
    let hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((offsets[mid + 1] ?? 0) < viewTop) lo = mid + 1;
      else hi = mid;
    }
    const start = Math.max(0, lo);
    lo = start;
    hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((offsets[mid] ?? 0) <= viewBottom) lo = mid + 1;
      else hi = mid;
    }
    const end = Math.min(items.length, Math.max(start + 1, lo));
    setRange((prev) =>
      prev.start === start && prev.end === end ? prev : { start, end },
    );
  }, [enabled, forceFull, active, items.length, offsets]);

  useLayoutEffect(() => {
    computeRange();
  }, [computeRange]);

  useEffect(() => {
    if (!enabled || forceFull || !active) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(computeRange);
    };
    const scroller = pageScroller();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [enabled, forceFull, active, computeRange]);

  const measure = useCallback((key: string, el: HTMLElement | null) => {
    if (!el) return;
    const h = el.getBoundingClientRect().height;
    if (h > 0 && Math.abs((heightsRef.current.get(key) ?? 0) - h) > 0.5) {
      heightsRef.current.set(key, h);
      setHeightVersion((v) => v + 1);
    }
  }, []);

  if (!enabled || forceFull) {
    return (
      <div ref={containerRef} className={className} style={{ display: "grid", gap }}>
        {items.map((item) => (
          <div key={itemKey(item)}>{renderItem(item)}</div>
        ))}
      </div>
    );
  }

  const start = Math.min(range.start, Math.max(0, items.length - 1));
  const end = Math.min(items.length, Math.max(start, range.end));
  const topSpacer = offsets[start] ?? 0;
  const bottomSpacer = Math.max(0, totalHeight - (offsets[end] ?? totalHeight));

  return (
    <div ref={containerRef} className={className} data-virtual-list="">
      {topSpacer > 0 && <div aria-hidden style={{ height: topSpacer }} />}
      <div style={{ display: "grid", gap }}>
        {items.slice(start, end).map((item) => {
          const key = itemKey(item);
          return (
            <div key={key} ref={(el) => measure(key, el)}>
              {renderItem(item)}
            </div>
          );
        })}
      </div>
      {bottomSpacer > 0 && <div aria-hidden style={{ height: bottomSpacer }} />}
    </div>
  );
}

// pageScrollTop 供呼叫端 tab 捲動保留共用（既有邏輯不變）
export { pageScrollTop };
