
/* ---------- 走勢圖共用 template（v1.11.0） ----------
   社區頁單線（UnitPriceTrendChart）與房價比較多線（PriceTrendChart）
   共用同一份點規則，調整一處兩邊生效：線寬 2、可見點半徑依該月筆數
   分級 1.8–2.4（社區頁固定 2、選取 3）、合計點數超過 60 只顯示線條
   ＋選取點、透明點按熱區半徑 14（社區頁依點距縮放、上限 15）。 */
export const TREND_CHART_TEMPLATE = {
  lineWidth: 2,
  maxVisiblePoints: 60,
  hitRadius: 14,
  singlePointRadius: 2,
  singleSelectedRadius: 3,
  singleSelectedRingRadius: 5.5,
  selectedRadiusCap: 3,
} as const;
export const trendShowPoints = (totalPoints: number) =>
  totalPoints <= TREND_CHART_TEMPLATE.maxVisiblePoints;
export const trendPointRadius = (count: number) =>
  count <= 2 ? 1.8 : count <= 5 ? 2 : count <= 10 ? 2.2 : 2.4;

/** 走勢圖平滑曲線（v1.12.19 使用者指定）：monotone cubic
 *  （Fritsch–Carlson）插值，轉折圓滑不尖銳，且不 overshoot
 *  超出相鄰兩點的數值範圍（不捏造高低點）；曲線必過每個
 *  資料點，點位置與數值不變。社區頁單線與房價比較多線共用
 *  這一處；房價比較缺口（無成交月份）段維持直線虛線，只對
 *  連續月份的 run 平滑。 */
export function monotoneTrendPath(pts: { x: number; y: number }[]): string {
  const first = pts[0];
  if (!first) return "";
  if (pts.length === 1) return `M ${first.x} ${first.y}`;
  const n = pts.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) { dx.push(0); slope.push(0); continue; }
    const h = b.x - a.x;
    dx.push(h);
    slope.push(h === 0 ? 0 : (b.y - a.y) / h);
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = slope[0] ?? 0;
  m[n - 1] = slope[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const prev = slope[i - 1] ?? 0;
    const next = slope[i] ?? 0;
    m[i] = prev * next <= 0 ? 0 : (prev + next) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const d = slope[i] ?? 0;
    if (d === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const alpha = (m[i] ?? 0) / d;
    const beta = (m[i + 1] ?? 0) / d;
    const s2 = alpha * alpha + beta * beta;
    if (s2 > 9) {
      const tau = 3 / Math.sqrt(s2);
      m[i] = tau * alpha * d;
      m[i + 1] = tau * beta * d;
    }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  let d = `M ${r2(first.x)} ${r2(first.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) continue;
    const h = dx[i] ?? 0;
    const c1x = a.x + h / 3;
    const c1y = a.y + ((m[i] ?? 0) * h) / 3;
    const c2x = b.x - h / 3;
    const c2y = b.y - ((m[i + 1] ?? 0) * h) / 3;
    d += ` C ${r2(c1x)} ${r2(c1y)}, ${r2(c2x)} ${r2(c2y)}, ${r2(b.x)} ${r2(b.y)}`;
  }
  return d;
}

/* 走勢圖最高／最低／最新標籤排版（共用 template 一處，v1.12.1）：
   社區頁單線圖用這套；房價比較多線圖不畫這三個標籤（多社區無單一
   最高／最新可標），日後要加也走同一函式。
   規則：同一點合併成一個標籤、數字只寫一次（最高・最新 104.52）；
   不同點但數值相同且標籤會重疊（例：前一月最高、最新月同價，
   兩標籤黏在一起）也合併到最新點；其餘標籤位置太近時上下錯開，
   不超出圖表邊界、不遮住自己的點、不蓋 y 軸刻度字。 */
export type TrendAnnoKind = "max" | "min" | "latest";
export interface TrendAnnoInput {
  kind: TrendAnnoKind;
  /** 月份 idx，同 idx 視為同一點合併。 */
  idx: number;
  cx: number;
  cy: number;
  /** 已格式化數值文字（不含單位），合併與等值判定都用它。 */
  valueText: string;
}
export interface TrendAnnoLabel {
  key: string;
  text: string;
  /** 文字左緣 x（textAnchor=start）。 */
  x: number;
  /** 文字 baseline y。 */
  y: number;
}
export const TREND_ANNO_FONT = 10.5;
/* 標籤明寫「月均」：圖上每點是該月平均單價，最高／最低是月均
   的最高／最低，不是單筆最高／最低（v1.12.47 該社區單筆最高
   105.41、月均最高 98.15，使用者誤讀後澄清）；單筆極值另列
   圖下資訊列與 ⓘ。 */
export const TREND_ANNO_NAME: Record<TrendAnnoKind, string> = {
  max: "月均最高",
  min: "月均最低",
  latest: "最新月均",
};
/** 估算標籤寬（viewBox 單位）：全形字一字寬、數字 tabular 約 0.56em，
    略保守放大，重疊判定寧可早一點錯開。 */
export const trendAnnoWidth = (text: string) => {
  let w = 0;
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") w += TREND_ANNO_FONT * 0.58;
    else if (ch === ".") w += TREND_ANNO_FONT * 0.3;
    else if (ch === " ") w += TREND_ANNO_FONT * 0.28;
    else w += TREND_ANNO_FONT;
  }
  return w * 1.04;
};
export function layoutTrendAnnotations(
  inputs: TrendAnnoInput[],
  bounds: { width: number; height: number; minX: number },
): TrendAnnoLabel[] {
  interface Group {
    idx: number;
    kinds: TrendAnnoKind[];
    cx: number;
    cy: number;
    valueText: string;
  }
  const order: TrendAnnoKind[] = ["max", "min", "latest"];
  const groups: Group[] = [];
  for (const input of inputs) {
    const g = groups.find((x) => x.idx === input.idx);
    if (g) {
      if (!g.kinds.includes(input.kind)) g.kinds.push(input.kind);
    } else {
      groups.push({
        idx: input.idx,
        kinds: [input.kind],
        cx: input.cx,
        cy: input.cy,
        valueText: input.valueText,
      });
    }
  }
  const textOf = (g: Group) =>
    `${order
      .filter((k) => g.kinds.includes(k))
      .map((k) => TREND_ANNO_NAME[k])
      .join("・")} ${g.valueText}`;
  const preferBelow = (g: Group) =>
    g.kinds.includes("min") && !g.kinds.includes("max");
  const clampX = (g: Group) => {
    const w = trendAnnoWidth(textOf(g));
    return Math.min(
      Math.max(g.cx - w / 2, bounds.minX),
      Math.max(bounds.minX, bounds.width - 2 - w),
    );
  };
  const clampY = (y: number) =>
    Math.min(Math.max(y, TREND_ANNO_FONT + 1), bounds.height - 20);
  const preferredY = (g: Group) =>
    clampY(preferBelow(g) ? g.cy + 18 : g.cy - 11);
  const boxesOverlap = (
    a: { x: number; y: number; w: number },
    b: { x: number; y: number; w: number },
  ) =>
    a.x < b.x + b.w + 4 &&
    b.x < a.x + a.w + 4 &&
    Math.abs(a.y - b.y) < TREND_ANNO_FONT + 4.5;

  /* 不同點、數值相同、標籤會重疊：最高／最低併入最新標籤
     （最新同價即並列最高／最低，標在最新點不誤導），只留一個。 */
  const latestGroup = groups.find(
    (g) => g.kinds.length === 1 && g.kinds[0] === "latest",
  );
  if (latestGroup) {
    for (const kind of ["max", "min"] as const) {
      const g = groups.find(
        (x) => x.kinds.length === 1 && x.kinds[0] === kind,
      );
      if (!g || g.valueText !== latestGroup.valueText) continue;
      const merged: Group = {
        ...latestGroup,
        kinds: [...latestGroup.kinds, kind],
      };
      const overlaps = boxesOverlap(
        { x: clampX(g), y: preferredY(g), w: trendAnnoWidth(textOf(g)) },
        {
          x: clampX(merged),
          y: preferredY(merged),
          w: trendAnnoWidth(textOf(merged)),
        },
      );
      if (!overlaps) continue;
      latestGroup.kinds = [...latestGroup.kinds, kind];
      groups.splice(groups.indexOf(g), 1);
    }
  }

  /* 依優先序放：含最高先、含最低次、只有最新最後；放不下就上下
     錯開（同側往外、再換另一側），最後才左右挪。候選位置不得
     遮住自己的點（上方 baseline 至少離點 8、下方至少 15）。 */
  const priority = (g: Group) =>
    g.kinds.includes("max") ? 0 : g.kinds.includes("min") ? 1 : 2;
  const placed: { x: number; y: number; w: number }[] = [];
  const labels: TrendAnnoLabel[] = [];
  for (const g of [...groups].sort((a, b) => priority(a) - priority(b))) {
    const text = textOf(g);
    const w = trendAnnoWidth(text);
    const baseX = clampX(g);
    const prefY = preferredY(g);
    const step = TREND_ANNO_FONT + 4.5;
    const dir = preferBelow(g) ? 1 : -1;
    const otherY = preferBelow(g) ? g.cy - 11 : g.cy + 18;
    const yCandidates = [
      ...new Set(
        [
          prefY,
          prefY + dir * step,
          otherY,
          prefY + dir * step * 2,
          otherY - dir * step,
          prefY + dir * step * 3,
        ].map(clampY),
      ),
    ];
    const xCandidates = [
      baseX,
      Math.max(bounds.minX, baseX - w * 0.7),
      Math.min(Math.max(bounds.minX, bounds.width - 2 - w), baseX + w * 0.7),
    ];
    let chosen: { x: number; y: number } | null = null;
    outer: for (const x of xCandidates) {
      for (const y of yCandidates) {
        if (y > g.cy - 8 && y < g.cy + 15) continue;
        const box = { x, y, w };
        if (placed.some((p) => boxesOverlap(box, p))) continue;
        chosen = { x, y };
        break outer;
      }
    }
    const pos = chosen ?? { x: baseX, y: prefY };
    placed.push({ x: pos.x, y: pos.y, w });
    labels.push({ key: `${g.idx}-${g.kinds.join("-")}`, text, x: pos.x, y: pos.y });
  }
  return labels;
}

