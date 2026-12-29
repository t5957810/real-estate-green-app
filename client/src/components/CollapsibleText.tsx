import { useLayoutEffect, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/* 長文字縮合（v1.0.21，同步主版 v1.43.0）：備註等長文預設顯示
   3 行，量測真的溢出才出現「展開／收合」按鈕，短文無按鈕；
   截圖匯出（.exporting-page）一律全展開、按鈕不入圖。 */
export function CollapsibleText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (expanded) return;
      setOverflowing(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <span className="block min-w-0">
      <span
        ref={ref}
        className={`collapsible-text break-words ${expanded ? "" : "line-clamp-3"} ${className}`}
      >
        {text}
      </span>
      {(overflowing || expanded) && (
        <button
          type="button"
          data-export-exclude=""
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="pressable mt-0.5 inline-flex items-center gap-0.5 text-[13px] font-semibold text-[var(--accent)]"
        >
          {expanded ? "收合" : "展開"}
          <ChevronIcon dir={expanded ? "up" : "down"} size={12} />
        </button>
      )}
    </span>
  );
}
