/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { fmtInt } from "../lib/format";
import { walkLayersFor } from "../lib/tx";
import { WALK_STATIONS, type WalkCommunity, type WalkMinutes, type WalkStation } from "../mrt-walk-data";
import { type WalkMinutesSelection } from "../types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* 縮放下限 10.5（v1.20.0 永安市場站與北投相距約 15 公里，
   兩區同選重置位置要能框住全部已選站）；單區預設 14.6 不變。 */
export const MAP_ZOOM_MIN = 10.5;

export const MAP_ZOOM_MAX = 17;

export const MAP_ZOOM_DEFAULT = 14.6;

/* 步行範圍填色（v1.16.3 大幅調淡；v1.21.0「全部」三範圍
   同時顯示，使用者要求三色不要太相近，明度與色相拉開）：
   5 分鐘深橘（最深最飽和）、10 分鐘藍、15 分鐘淺黃
   （最淺），橘與黃靠明度分開（深橘 vs 淺黃）、藍在中間
   色相完全不同。填色仍薄塗，底圖道路地名可見；全部模式
   由大到小疊，內圈填色疊加後更濃、正好凸顯近站範圍，
   外圈淺黃不透明度最低，疊上藍色後中圈仍以藍為主不偏綠。
   邊框分級色辨識範圍（單選線寬 1.8、全部模式 2.3 加粗
   分圈）；圖例色塊用 legendFill（同色加深版），旁邊有
   顏色名稱＋分鐘文字不只靠顏色。chipBg 為分鐘切換鈕
   （地圖外）實色。深色底圖另用調亮版，同樣深橘／藍／
   亮黃拉開。 */
export const WALK_LAYER_STYLE: Record<
  WalkMinutes,
  { fill: string; legendFill: string; line: string; chipBg: string; chipText: string; colorName: string }
> = {
  5: { fill: "rgba(230,81,0,0.20)", legendFill: "rgba(230,81,0,0.52)", line: "#c2410c", chipBg: "#e65100", chipText: "#ffffff", colorName: "深橘" },
  10: { fill: "rgba(10,108,255,0.17)", legendFill: "rgba(10,108,255,0.40)", line: "#0a6cff", chipBg: "#0a6cff", chipText: "#ffffff", colorName: "藍" },
  15: { fill: "rgba(250,204,21,0.09)", legendFill: "rgba(250,204,21,0.55)", line: "#a16207", chipBg: "#facc15", chipText: "#4a3200", colorName: "淺黃" },
};

export const WALK_LAYER_STYLE_DARK: Record<
  WalkMinutes,
  { fill: string; line: string }
> = {
  5: { fill: "rgba(255,122,26,0.22)", line: "#ff7a1a" },
  10: { fill: "rgba(77,163,255,0.18)", line: "#4da3ff" },
  15: { fill: "rgba(255,214,10,0.15)", line: "#ffd60a" },
};

/* 捷運站出口標記（v1.16.3 使用者要求黑色顯示，不然容易
   找不到）：黑底白字＋白色外框＋陰影，方塊與標籤都比社區
   標籤大一號，一眼找得到；路線色不進出口標記，只留在
   車站多選面板與圖例文字旁，避免混淆。 */
export const EXIT_MARKER = {
  bg: "#000000",
  text: "#ffffff",
  border: "#ffffff",
} as const;

/** 步行範圍邊框樣式文字（圖例／車站面板共用，不只靠線型區分）。 */
export function walkLineStyleLabel(style: WalkStation["lineStyle"]): string {
  return style === "dashed" ? "虛線" : style === "dotted" ? "點線" : "實線";
}

/** 兩座標直線距離（公尺，近似式；只判遠近站群與視角移動）。 */
export function walkDistanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng =
    (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

/* 預設勾選車站（v1.20.0）：只開第一站周邊 3 公里內的站群
   （北投＋新北投），永安市場站相距約 15 公里不預設同看，
   使用者在車站多選勾了才顯示並自動移圖過去；已存偏好照舊
   還原、不被預設覆蓋，手動取消也不加回。 */
export const DEFAULT_STATION_IDS = WALK_STATIONS.filter(
  (st) =>
    WALK_STATIONS[0] != null &&
    walkDistanceM(st.center, WALK_STATIONS[0].center) <= 3000,
).map((st) => st.id);

/** 框住已選車站的預設視角：中心取各站平均，縮放依站距推算
 *  （單區維持 14.6，跨區同選縮小到全部入鏡，下限 MAP_ZOOM_MIN）。 */
export function walkFitView(stations: WalkStation[]): {
  center: { lat: number; lng: number };
  zoom: number;
} {
  const list = stations.length > 0 ? stations : WALK_STATIONS;
  const center = {
    lat: list.reduce((s, st) => s + st.center.lat, 0) / list.length,
    lng: list.reduce((s, st) => s + st.center.lng, 0) / list.length,
  };
  let spanM = 0;
  for (const st of list)
    spanM = Math.max(spanM, walkDistanceM(st.center, center) * 2);
  // 手機地圖寬約 340px：zoom 使站距約佔畫面 70%，再夾在上下限內。
  const zoom =
    spanM <= 2400
      ? MAP_ZOOM_DEFAULT
      : Math.min(
          MAP_ZOOM_DEFAULT,
          Math.max(
            MAP_ZOOM_MIN,
            Math.log2((340 * 0.7 * 40_075_000) / (256 * spanM)),
          ),
        );
  return { center, zoom };
}

export function walkTierStyle(minutes: number): { bg: string; text: string; border: string; label: string } {
  if (minutes <= 5)
    return { bg: "#ff9f0a", text: "#3d2200", border: "#d96a00", label: "5 分鐘內" };
  if (minutes <= 10)
    return { bg: "#0a6cff", text: "#ffffff", border: "#0057d6", label: "5–10 分鐘" };
  return { bg: "#e8e8ec", text: "#3a3a3c", border: "#aeaeb2", label: "超過 10 分鐘" };
}

export function escapeHtmlText(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}

/** 標籤避讓：在目前縮放下把社區座標投影成像素，依鄰近密度由密到疏
 *  貪婪選標籤偏移（8 方向 × 多段距離），避開已放標籤與其他社區點，
 *  並懲罰超出地圖左右邊界的候選。回傳每社區的標籤中心偏移 px。 */
export function walkPointPx(
  lat: number,
  lng: number,
  center: { lat: number; lng: number },
  zoom: number,
): { x: number; y: number } {
  const world = 256 * 2 ** zoom;
  const mercY = (v: number) => {
    const r = (v * Math.PI) / 180;
    return (0.5 - Math.log((1 + Math.sin(r)) / (1 - Math.sin(r))) / (4 * Math.PI)) * world;
  };
  return {
    x: ((lng - center.lng) / 360) * world,
    y: mercY(lat) - mercY(center.lat),
  };
}

/** 出口標籤偏移：車站資料 exitLabelOffsets 有填就用它（往社區較少
 *  的一側放，避免被建案標籤蓋住或裁切），未填用預設偏移。 */
export function exitLabelOffset(station: WalkStation, no: number): { dx: number; dy: number } {
  return station.exitLabelOffsets?.[no] ?? { dx: -40, dy: -24 };
}

export function exitLabelObstacles(
  station: WalkStation,
  center: { lat: number; lng: number },
  zoom: number,
): { x1: number; y1: number; x2: number; y2: number }[] {
  return station.exits.map((exit) => {
    const p = walkPointPx(exit.lat, exit.lng, center, zoom);
    const off = exitLabelOffset(station, exit.no);
    const w = station.name.length * 13 + 60;
    return {
      x1: p.x + off.dx - w / 2,
      x2: p.x + off.dx + w / 2,
      y1: p.y + off.dy - 13,
      y2: p.y + off.dy + 13,
    };
  });
}

export function placeWalkLabels(
  items: { lat: number; lng: number; labelWidth: number; labelHeight?: number }[],
  center: { lat: number; lng: number },
  zoom: number,
  obstacles: { x1: number; y1: number; x2: number; y2: number }[] = [],
): { dx: number; dy: number }[] {
  const pts = items.map((it) => ({
    ...walkPointPx(it.lat, it.lng, center, zoom),
    w: it.labelWidth,
    h: it.labelHeight ?? 23,
  }));
  const density = pts.map(
    (p, i) =>
      pts.filter((q, j) => j !== i && Math.hypot(q.x - p.x, q.y - p.y) < 70).length,
  );
  const order = pts
    .map((_, i) => i)
    .sort((a, b) => (density[b] ?? 0) - (density[a] ?? 0));
  const placed: { x1: number; y1: number; x2: number; y2: number }[] = [...obstacles];
  const result = pts.map(() => ({ dx: 0, dy: -18 }));
  const dirs = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    return [Math.cos(a), Math.sin(a)] as const;
  });
  // 兩行標籤高約 37px，最近偏移拉開避免標籤蓋住自己社區點。
  const dists = [20, 30, 42, 56, 72, 92, 114, 140, 170, 204];
  for (const i of order) {
    const p = pts[i];
    if (!p) continue;
    let best = { dx: 0, dy: -18, score: Number.POSITIVE_INFINITY };
    for (const d of dists) {
      for (const [ux, uy] of dirs) {
        const norm = Math.hypot(ux, uy) || 1;
        const dx = (ux / norm) * d + (ux !== 0 ? (ux * p.w) / 2 : 0);
        const dy = (uy / norm) * d;
        const box = {
          x1: p.x + dx - p.w / 2,
          x2: p.x + dx + p.w / 2,
          y1: p.y + dy - p.h / 2,
          y2: p.y + dy + p.h / 2,
        };
        let score = d * 1.6;
        for (const b of placed) {
          const ox = Math.max(0, Math.min(box.x2, b.x2) - Math.max(box.x1, b.x1));
          const oy = Math.max(0, Math.min(box.y2, b.y2) - Math.max(box.y1, b.y1));
          score += ox * oy * 70;
        }
        for (let j = 0; j < pts.length; j++) {
          if (j === i) continue;
          const q = pts[j];
          if (q && q.x > box.x1 - 4 && q.x < box.x2 + 4 && q.y > box.y1 - 4 && q.y < box.y2 + 4)
            score += 900;
        }
        // 手機地圖寬約 324px，標籤超出左右邊界會被裁切，強懲罰
        // （30 個兩行標籤更寬，懲罰加重優先往內放、不截斷名稱）
        if (box.x1 < -148) score += (-148 - box.x1) * 3000;
        if (box.x2 > 148) score += (box.x2 - 148) * 3000;
        if (box.y1 < -262) score += (-262 - box.y1) * 300;
        if (box.y2 > 262) score += (box.y2 - 262) * 300;
        if (score < best.score) best = { dx, dy, score };
      }
    }
    result[i] = { dx: Math.round(best.dx), dy: Math.round(best.dy) };
    placed.push({
      x1: p.x + best.dx - p.w / 2,
      x2: p.x + best.dx + p.w / 2,
      y1: p.y + best.dy - p.h / 2,
      y2: p.y + best.dy + p.h / 2,
    });
  }
  return result;
}

/** 示意備援圖：互動地圖無法載入時（例如宿主環境擋 worker／圖磚），
 *  不附靜態底圖圖片，改以平面示意疊同一份步行範圍多邊形、
 *  出口與建案名稱標籤，縮放／平移以 transform 實作（雙指
 *  pinch、單指拖動、滾輪、按鈕），標籤反向縮放保持可讀大小。
 *  平面固定 720×540，投影中心用目前視角中心，投影與標籤
 *  避讓同互動地圖口徑；下方清單照常可查每個社區步行分鐘。 */
export const STATIC_MAP_PLANE = { w: 720, h: 540, scale: 0.9, zoom: 15 };

export function projectStaticPoint(
  lat: number,
  lng: number,
  center: { lat: number; lng: number },
): { x: number; y: number } {
  const world = 256 * 2 ** STATIC_MAP_PLANE.zoom;
  const mercY = (v: number) => {
    const r = (v * Math.PI) / 180;
    return (0.5 - Math.log((1 + Math.sin(r)) / (1 - Math.sin(r))) / (4 * Math.PI)) * world;
  };
  return {
    x: STATIC_MAP_PLANE.w / 2 + ((lng - center.lng) / 360) * world * STATIC_MAP_PLANE.scale,
    y: STATIC_MAP_PLANE.h / 2 + (mercY(lat) - mercY(center.lat)) * STATIC_MAP_PLANE.scale,
  };
}

export interface WalkNearest {
  stationId: string;
  stationName: string;
  stationShort: string;
  minutes: number;
  distanceM: number;
  exit: number;
}

/** 捷運地圖金額顯示模式：單價範圍（萬/坪）／總價範圍（萬）。 */
export type WalkPriceMode = "unit" | "total";

/** 社區在所選日期區間內的成交金額範圍與中位（單價與總價各
 *  一份，同一計入集合：口徑與房價比較一致，classifyPriceTx，
 *  排除特殊交易、解約、店面/一樓、透天、事務所、疑重複與
 *  無單價）。median null＝區間內無計入成交。 */
export interface WalkPriceStat {
  min: number | null;
  max: number | null;
  median: number | null;
  count: number;
}

export interface WalkPrice {
  unit: WalkPriceStat;
  total: WalkPriceStat;
}

/** 金額單值格式：單價一位小數、總價千分位整數（不含單位）。 */
export function walkPriceValue(mode: WalkPriceMode, v: number): string {
  return mode === "unit" ? v.toFixed(1) : fmtInt(v);
}

/** 展開標籤金額文字：區間內最低～最高範圍，單價
 *  「72.3–95.1萬/坪」、總價「1,580–3,280萬」；只有 1 筆
 *  （或最低＝最高）只寫單一數值；區間內無成交灰字、載入中／
 *  失敗不假裝無成交。muted＝灰字呈現。清單另列中位與筆數。 */
export function walkPriceLabel(
  price: WalkPrice | null,
  mode: WalkPriceMode,
  state: "loading" | "error" | "ready",
): { text: string; muted: boolean } {
  if (state === "loading") return { text: "金額載入中…", muted: true };
  if (state === "error" || price == null)
    return { text: "金額載入失敗", muted: true };
  const stat = price[mode];
  if (stat.min == null || stat.max == null)
    return { text: "區間內無成交", muted: true };
  const unit = mode === "unit" ? "萬/坪" : "萬";
  const lo = walkPriceValue(mode, stat.min);
  const hi = walkPriceValue(mode, stat.max);
  return {
    text: lo === hi ? `${lo}${unit}` : `${lo}–${hi}${unit}`,
    muted: false,
  };
}

/** 名稱一行標籤估寬（避讓用）：只依建案名稱，展開的金額
 *  不參與避讓，展開／收合不推擠其他標籤。 */
export function walkLabelWidth(name: string): number {
  return name.length * 12.2 + 22;
}

export const WALK_LABEL_HEIGHT = 26;

export function StaticWalkMap({
  communities,
  allCommunities,
  stations,
  center,
  minutes,
  selectedSlug,
  initialView,
  onViewChange,
  onToggleSelect,
  onBlankClick,
  onRetry,
}: {
  communities: (WalkCommunity & {
    walkInfo: WalkNearest;
    priceText: string;
    priceMuted: boolean;
  })[];
  /** 全部步行社區（靜態＋伺服器自動計算），標籤避讓對全部算。 */
  allCommunities: WalkCommunity[];
  stations: WalkStation[];
  /** 目前視角中心，決定用哪一區的靜態底圖。 */
  center: { lat: number; lng: number };
  minutes: WalkMinutesSelection;
  /** 目前展開完整資訊的社區 slug（null＝全部只顯示名稱）。 */
  selectedSlug: string | null;
  /** 上次保存的視角（縮放／平移），重進還原；重置位置清除。 */
  initialView: { k: number; tx: number; ty: number } | null;
  onViewChange: (view: { k: number; tx: number; ty: number }) => void;
  onToggleSelect: (slug: string) => void;
  onBlankClick: () => void;
  onRetry: () => void;
}) {
  const [k, setK] = useState(initialView?.k ?? 1);
  const [tx, setTx] = useState(initialView?.tx ?? 0);
  const [ty, setTy] = useState(initialView?.ty ?? 0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{ dist: number; k: number; moved: number } | null>(null);
  const suppressClickRef = useRef(0);
  const clampView = useCallback((nk: number, nx: number, ny: number) => {
    const w = wrapRef.current?.clientWidth ?? 358;
    const maxX = Math.max(0, (STATIC_MAP_PLANE.w * nk - w) / 2);
    const maxY = Math.max(0, (STATIC_MAP_PLANE.h * nk - STATIC_MAP_PLANE.h) / 2);
    return {
      k: nk,
      tx: Math.min(maxX, Math.max(-maxX, nx)),
      ty: Math.min(maxY, Math.max(-maxY, ny)),
    };
  }, []);
  const applyView = useCallback(
    (nk: number, nx: number, ny: number) => {
      const v = clampView(Math.min(2.8, Math.max(0.7, nk)), nx, ny);
      setK(v.k);
      setTx(v.tx);
      setTy(v.ty);
      onViewChange(v);
    },
    [clampView, onViewChange],
  );
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyView(k * (e.deltaY < 0 ? 1.12 : 0.89), tx, ty);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyView, k, tx, ty]);
  /* 投影中心用目前視角中心；落在平面外的社區與出口自動不畫，
     下方清單仍列全部。 */
  const staticCenter = center;
  const inPlane = (lat: number, lng: number) => {
    const p = projectStaticPoint(lat, lng, staticCenter);
    return (
      p.x >= -80 &&
      p.x <= STATIC_MAP_PLANE.w + 80 &&
      p.y >= -80 &&
      p.y <= STATIC_MAP_PLANE.h + 80
    );
  };
  const planeCommunities = communities.filter((c) => inPlane(c.lat, c.lng));
  const planeStations = stations.filter((st) =>
    st.exits.some((e) => inPlane(e.lat, e.lng)),
  );
  /* 避讓只依名稱、對全部社區算一次：篩選／改車站／展開收合
     都不重算，剩下的標籤不跳位（與互動地圖同一原則）；換
     底圖地區才重算。 */
  const offsetBySlug = useMemo(() => {
    const zoom = STATIC_MAP_PLANE.zoom + Math.log2(STATIC_MAP_PLANE.scale);
    const placed = placeWalkLabels(
      allCommunities.map((c) => ({
        lat: c.lat,
        lng: c.lng,
        labelWidth: walkLabelWidth(c.name),
        labelHeight: WALK_LABEL_HEIGHT,
      })),
      staticCenter,
      zoom,
      [
        ...WALK_STATIONS.flatMap((st) =>
          exitLabelObstacles(st, staticCenter, zoom),
        ),
        { x1: -170, y1: -270, x2: -104, y2: -128 },
      ],
    );
    return new Map(allCommunities.map((c, i) => [c.slug, placed[i]]));
    // staticCenter 以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staticCenter.lat, staticCenter.lng, allCommunities]);
  const layers = walkLayersFor(minutes);
  const minutesLabel =
    minutes === "all" ? "5、10、15 分鐘三種" : `${minutes} 分鐘`;
  return (
    <div>
      <div
        ref={wrapRef}
        role="application"
        aria-label={`${stations.map((st) => st.name).join("與")}步行 ${minutesLabel}範圍地圖，可雙指縮放與拖動平移`}
        className="relative h-[540px] w-full touch-none select-none overflow-hidden bg-[var(--surface2)]"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointersRef.current.size === 2) {
            const [a, b] = [...pointersRef.current.values()];
            gestureRef.current = {
              dist: Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0)),
              k,
              moved: 0,
            };
          } else {
            gestureRef.current = { dist: 0, k, moved: 0 };
          }
        }}
        onPointerMove={(e) => {
          const prev = pointersRef.current.get(e.pointerId);
          if (!prev) return;
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = gestureRef.current;
          if (!g) return;
          if (pointersRef.current.size === 2 && g.dist > 0) {
            const [a, b] = [...pointersRef.current.values()];
            const dist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
            g.moved += Math.abs(dist - g.dist);
            applyView(g.k * (dist / g.dist), tx, ty);
          } else if (pointersRef.current.size === 1) {
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            g.moved += Math.hypot(dx, dy);
            if (g.moved > 4) applyView(k, tx + dx, ty + dy);
          }
        }}
        onPointerUp={(e) => {
          pointersRef.current.delete(e.pointerId);
          if ((gestureRef.current?.moved ?? 0) > 6)
            suppressClickRef.current = Date.now();
          if (pointersRef.current.size === 0) gestureRef.current = null;
        }}
        onPointerCancel={(e) => {
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size === 0) gestureRef.current = null;
        }}
        onClick={(e) => {
          // 點空白處收合展開標籤；拖動後與點按鈕不算空白點。
          if (Date.now() - suppressClickRef.current < 350) return;
          if ((e.target as HTMLElement).closest("button")) return;
          onBlankClick();
        }}
      >
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: STATIC_MAP_PLANE.w,
            height: STATIC_MAP_PLANE.h,
            transform: `translate(-50%,-50%) translate(${tx}px,${ty}px) scale(${k})`,
          }}
        >
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "repeating-linear-gradient(0deg, transparent, transparent 59px, var(--border) 60px), repeating-linear-gradient(90deg, transparent, transparent 59px, var(--border) 60px)",
              opacity: 0.5,
            }}
          />
          <svg
            className="absolute inset-0"
            width={STATIC_MAP_PLANE.w}
            height={STATIC_MAP_PLANE.h}
            viewBox={`0 0 ${STATIC_MAP_PLANE.w} ${STATIC_MAP_PLANE.h}`}
            aria-hidden
          >
            {/* 一站一圈（v1.17.1）：polygons 已是全站出口聯集合併
                的 MultiPolygon，每站每分鐘一條 path（fillRule
                evenodd 處理洞），只畫聯集外框，與互動地圖同
                口徑。「全部」（v1.21.0）三分鐘由大到小疊：
                先畫全部站 15 分鐘淺黃、再 10 分鐘藍、最後
                5 分鐘深橘，內圈不被外圈遮住。 */}
            {layers.flatMap((m) =>
              planeStations.map((st) => (
              <path
                key={`${st.id}-${m}`}
                d={st.polygons[m]
                  .flatMap((polygon) =>
                    polygon.map(
                      (ring) =>
                        ring
                          .map(([lng, lat], i) => {
                            const p = projectStaticPoint(lat ?? 0, lng ?? 0, staticCenter);
                            return `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                          })
                          .join(" ") + " Z",
                    ),
                  )
                  .join(" ")}
                fill={WALK_LAYER_STYLE[m].fill}
                fillRule="evenodd"
                stroke={WALK_LAYER_STYLE[m].line}
                strokeWidth={(minutes === "all" ? 2.3 : 1.8) / k}
                strokeDasharray={
                  st.lineStyle === "dashed"
                    ? `${7 / k} ${5 / k}`
                    : st.lineStyle === "dotted"
                      ? `${0.1 / k} ${4.5 / k}`
                      : undefined
                }
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              )),
            )}
            {planeCommunities.map((c) => {
              const p = projectStaticPoint(c.lat, c.lng, staticCenter);
              const off = offsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
              if (Math.hypot(off.dx, off.dy) <= 26) return null;
              return (
                <line
                  key={c.slug}
                  x1={p.x}
                  y1={p.y}
                  x2={p.x + off.dx / k}
                  y2={p.y + off.dy / k}
                  stroke="rgba(60,60,67,.55)"
                  strokeWidth={1 / k}
                />
              );
            })}
          </svg>
          {planeStations.flatMap((st) =>
            st.exits.map((exit) => {
            const p = projectStaticPoint(exit.lat, exit.lng, staticCenter);
            return (
              <span
                key={`${st.id}-${exit.no}`}
                className="absolute"
                style={{ left: p.x, top: p.y, transform: `scale(${1 / k})`, zIndex: 20 }}
              >
                <span
                  className="absolute block h-4 w-4 rounded-[4px] border-2 border-white shadow-lg"
                  style={{ left: -8, top: -8, background: EXIT_MARKER.bg }}
                />
                <span
                  className="absolute whitespace-nowrap rounded-full border-2 border-white px-[9px] py-[5px] text-xs font-extrabold leading-none shadow-lg"
                  style={{
                    left: exitLabelOffset(st, exit.no).dx,
                    top: exitLabelOffset(st, exit.no).dy,
                    transform: "translate(-50%,-50%)",
                    background: EXIT_MARKER.bg,
                    color: EXIT_MARKER.text,
                  }}
                >
                  {st.name}出口{exit.no}
                </span>
              </span>
            );
            }),
          )}
          {planeCommunities.map((c) => {
            const p = projectStaticPoint(c.lat, c.lng, staticCenter);
            const off = offsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
            const tier = walkTierStyle(c.walkInfo.minutes);
            const expanded = selectedSlug === c.slug;
            return (
              <span
                key={c.slug}
                className="absolute"
                style={{
                  left: p.x,
                  top: p.y,
                  transform: `scale(${1 / k})`,
                  zIndex: expanded ? 30 : 10,
                }}
              >
                <span
                  aria-hidden
                  onClick={(e) => {
                    e.stopPropagation();
                    if (Date.now() - suppressClickRef.current < 350) return;
                    onToggleSelect(c.slug);
                  }}
                  className="absolute block h-6 w-6 cursor-pointer"
                  style={{ left: -12, top: -12 }}
                >
                  <span
                    className="absolute block h-2.5 w-2.5 rounded-full border-2 border-white shadow"
                    style={{ left: 7, top: 7, background: tier.bg }}
                  />
                </span>
                <button
                  type="button"
                  aria-pressed={expanded}
                  aria-label={`${c.name}，${c.priceText}${expanded ? "，再點收合" : "，點按展開完整資訊"}`}
                  onClick={() => {
                    if (Date.now() - suppressClickRef.current < 350) return;
                    onToggleSelect(c.slug);
                  }}
                  className="tnum absolute flex flex-col items-center whitespace-nowrap rounded-[12px] px-2 py-1 shadow before:absolute before:-inset-x-2.5 before:-inset-y-2 before:content-['']"
                  style={{
                    left: off.dx,
                    top: off.dy,
                    transform: "translate(-50%,-50%)",
                    background: "rgba(255,255,255,0.96)",
                    color: "#1c1c1e",
                    border: expanded
                      ? "2.5px solid #000"
                      : `1.5px solid ${tier.border}`,
                    boxShadow: expanded
                      ? "0 4px 14px rgba(0,0,0,.35)"
                      : undefined,
                    minHeight: 0,
                  }}
                >
                  {expanded ? (
                    <>
                      <span className="flex items-center gap-1 text-[11.5px] font-bold leading-[1.25]">
                        <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: tier.bg, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.18)" }} />
                        {c.name}
                      </span>
                      <span
                        className="text-[10.5px] font-bold leading-[1.25]"
                        style={c.priceMuted ? { opacity: 0.68 } : undefined}
                      >
                        {c.priceText}
                      </span>
                    </>
                  ) : (
                    <span className="flex items-center gap-1 text-[11.5px] font-bold leading-[1.25]">
                      <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: tier.bg, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.18)" }} />
                      {c.name}
                    </span>
                  )}
                </button>
              </span>
            );
          })}
        </div>
        <div className="absolute left-3 top-3 flex flex-col overflow-hidden rounded-2xl shadow-lg">
          <button
            type="button"
            aria-label="放大地圖"
            onClick={() => applyView(k * 1.35, tx, ty)}
            className="glass pressable flex h-11 w-11 items-center justify-center text-xl font-bold text-[var(--text)]"
          >
            ＋
          </button>
          <button
            type="button"
            aria-label="縮小地圖"
            onClick={() => applyView(k / 1.35, tx, ty)}
            className="glass pressable flex h-11 w-11 items-center justify-center border-t border-[var(--border)] text-xl font-bold text-[var(--text)]"
          >
            −
          </button>
          <button
            type="button"
            aria-label="重置位置（回到預設視角）"
            onClick={() => {
              applyView(1, 0, 0);
              onRetry();
            }}
            className="glass pressable flex h-11 w-11 items-center justify-center border-t border-[var(--border)] text-[var(--accent)]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle cx="12" cy="12" r="3.2" fill="currentColor" />
              <path
                d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="7.4" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
      </div>
      <p className="bg-[var(--surface2)] px-3 py-2 text-xs text-[var(--dim)]">
        互動地圖目前無法載入，改顯示步行範圍與建案標籤示意圖（無底圖），縮放平移照常；
        按重置位置可重試互動地圖，下方清單可查每個社區步行分鐘。
      </p>
    </div>
  );
}

