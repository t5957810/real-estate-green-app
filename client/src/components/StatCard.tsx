import { metricFontSize } from "../lib/format";

/* ---------- Project page ---------- */
export function StatCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="flex flex-col rounded-2xl bg-[var(--surface)] p-3">
      <span className="text-xs text-[var(--dim)]">{label}</span>
      <span
        className="tnum mt-1 whitespace-nowrap font-bold leading-tight"
        style={{
          ...(accent ? { color: "var(--unit-price)" } : {}),
          fontSize: metricFontSize(value, 18, 96, 13),
        }}
      >
        {value}
      </span>
      {sub && <span className="tnum mt-0.5 text-xs text-[var(--dim)]">{sub}</span>}
    </div>
  );
}

/** 基本資料重點數字小卡：三卡等寬等高，數字大、標籤小；無數字顯示「待查證」。
 *  v1.12.27 使用者要求不獨立碎裂：與標題、基本資料清單同一張卡，
 *  小卡改卡內 surface2 內嵌格，不再是頁底上的獨立白卡。 */
