/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { useScrollLock } from "../lib/scroll";
import { normalizeLifeSort } from "../lib/tx";
import { LIVING_AMENITY_BY_SLUG, LIVING_AMENITY_CATEGORIES, LIVING_AMENITY_DATE, LIVING_AMENITY_LIMITATIONS, LIVING_AMENITY_MOTO_BY_SLUG, LIVING_AMENITY_SOURCE, LIVING_AMENITY_THEORY, LIVING_AMENITY_THEORY_CORE, LIVING_AMENITY_THEORY_SHORT, type LivingAmenityCategory, type LivingAmenityConfig, type LivingAmenityItem } from "../life-circle-data";
import { MultiSortPanel } from "../shared/MultiSortPanel";
import { type LifeSortKey, type LifeSortRule } from "../types";
import { type ToastFn } from "./ActionProgress";
import { useRestoredState } from "./CompareShared";
import { HomeSearchRow } from "./HomeFilter";
import { HOME_MAP_LIFE_PER_PAGE_KEY, HOME_MAP_LIFE_QUERY_KEY, HOME_MAP_LIFE_SORT_KEY } from "./HomeMapTab";
import { InfoPopover } from "./InfoPopover";
import { PaginationBar, usePaginationAnchor } from "./PaginationBar";
import { SectionScreenshotButton, SectionScreenshotTitle } from "./SectionScreenshot";
import { type SortOptionDef } from "./TxList";
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronIcon, CloseIcon } from "./GlyphIcons";

/** 生活機能分析標準（v1.29.0）：步行 15 分鐘 "walk15"／台灣
 *  機車 10 分鐘 "moto10"，清單版與單一版共用同一伺服器偏好，
 *  預設步行。 */
export const LIVING_AMENITY_STANDARD_KEY = "living-amenity-standard";

/** 生活機能分析標準（v1.29.0 使用者要求額外加台灣機車
   行駛 10 分鐘標準、要考慮道路）：步行 15 分鐘（預設，
   15 分鐘城市口徑）／機車 10 分鐘（沿實際機車道路路網
   行駛分鐘）兩種，摘要／明細／配色／排序／截圖全跟著
   切換，選擇存伺服器偏好兩模式共用。 */
export type LivingAmenityStandard = "walk15" | "moto10";

export const LIVING_AMENITY_STANDARDS: {
  key: LivingAmenityStandard;
  /** 切換鈕與截圖圖內顯示的標準名稱。 */
  label: string;
  /** 達標門檻分鐘。 */
  threshold: number;
}[] = [
  { key: "walk15", label: "步行 15 分鐘", threshold: 15 },
  { key: "moto10", label: "機車 10 分鐘", threshold: 10 },
];

export const livingAmenityStandardMeta = (standard: LivingAmenityStandard) =>
  LIVING_AMENITY_STANDARDS.find((s) => s.key === standard) ?? {
    key: "walk15" as const,
    label: "步行 15 分鐘",
    threshold: 15,
  };

/** 標準選擇狀態（清單版與單一版共用）：伺服器偏好還原、
   切換即存同一 key；偏好晚到且使用者尚未切換時跟著還原
   （useRestoredState），不閃跳、不重置搜尋排序分頁。 */
export function useLivingAmenityStandard(
  savedPrefs: Record<string, unknown> | null,
  savePref: (key: string, value: unknown, errorText: string) => void,
): [LivingAmenityStandard, (v: LivingAmenityStandard) => void] {
  const savedRaw = savedPrefs?.[LIVING_AMENITY_STANDARD_KEY];
  const saved: LivingAmenityStandard | null =
    savedRaw === "moto10" || savedRaw === "walk15" ? savedRaw : null;
  const [standard, setStandardState] = useRestoredState<LivingAmenityStandard>(
    saved ?? "walk15",
    saved,
    false,
  );
  const setStandard = (v: LivingAmenityStandard) => {
    setStandardState(v);
    savePref(
      LIVING_AMENITY_STANDARD_KEY,
      v,
      "生活機能分析標準保存失敗，下次開啟可能未還原",
    );
  };
  return [standard, setStandard];
}

/** 依標準取社區 13 項資料（步行 items／機車
   LIVING_AMENITY_MOTO_BY_SLUG，形狀統一為
   minutes／nearest／count；清單版第 13 項鍵「捷運」
   對應機車資料鍵「車站」）。無機車資料回 null。 */
export function livingAmenityItemsFor(
  standard: LivingAmenityStandard,
  slug: string | undefined,
  walkItems: Record<string, LivingAmenityItem>,
): Record<string, { minutes: number; nearest: string; count: number | null }> | null {
  if (standard === "walk15") {
    const out: Record<
      string,
      { minutes: number; nearest: string; count: number | null }
    > = {};
    for (const [k, v] of Object.entries(walkItems))
      out[k] = { minutes: v.minutes, nearest: v.nearest, count: v.count15 };
    return out;
  }
  const moto = slug ? LIVING_AMENITY_MOTO_BY_SLUG[slug] : undefined;
  if (!moto) return null;
  const out: Record<
    string,
    { minutes: number; nearest: string; count: number | null }
  > = {};
  for (const [k, v] of Object.entries(moto)) {
    out[k] = { minutes: v.minutes, nearest: v.nearest, count: v.count10 };
    if (k === "車站") out["捷運"] = out[k];
  }
  return out;
}

/** 分鐘分級配色（v1.28.1 使用者指出舊配色誤導：時間愈大
   愈差應該用紅色、愈短愈好）：熱度色階愈短愈好、愈長
   愈紅——步行口徑 5 分內草地淺綠（深綠字）、10 分內黃
   （深棕字）、15 分內橘（深棕字）、超過 15 分鮮紅底白字
   並加「未達標」文字；機車口徑（v1.29.0）5 分內淺綠、
   10 分內黃、超過 10 分鮮紅未達標。紅綠明度拉開（淺綠
   對深紅）且標籤同時寫分鐘與分級，不只靠顏色辨識
   （使用者紅綠辨識困難）。單一版明細／摘要膠囊／清單列
   最慢／dialog／ⓘ 圖例全走這一支，不各寫一套；固定色
   底深淺模式皆可讀。 */
export function livingAmenityTier(
  minutes: number,
  standard: LivingAmenityStandard = "walk15",
): {
  bg: string;
  text: string;
  label: string;
} {
  if (minutes <= 5)
    return { bg: "#b9e3a8", text: "#174d1f", label: "5 分內" };
  if (minutes <= 10)
    return { bg: "#ffe08a", text: "#5c3a00", label: "10 分內" };
  if (standard === "moto10")
    return { bg: "#c2262f", text: "#ffffff", label: "超過 10 分・未達標" };
  if (minutes <= 15)
    return { bg: "#ff9f0a", text: "#3d2200", label: "15 分內" };
  return { bg: "#c2262f", text: "#ffffff", label: "超過 15 分・未達標" };
}

/** 分鐘配色圖例（v1.28.1）：ⓘ 與單一版／dialog 底部共用，
   四級膠囊直接用 livingAmenityTier 取色，圖例與明細
   永遠一致；文字明示愈短愈好、愈長愈紅。 */
export function LivingAmenityTierLegend({
  standard = "walk15",
}: {
  standard?: LivingAmenityStandard;
}) {
  const samples = standard === "moto10" ? [5, 10, 11] : [5, 10, 15, 16];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-semibold text-[var(--text)]">
        分鐘配色（{livingAmenityStandardMeta(standard).label}
        ，愈短愈好、愈長愈紅）：
      </span>
      {samples.map((sample) => {
        const tier = livingAmenityTier(sample, standard);
        return (
          <span
            key={sample}
            className="rounded-full px-2 py-0.5 text-[11px] font-bold"
            style={{ background: tier.bg, color: tier.text }}
          >
            {tier.label}
          </span>
        );
      })}
    </span>
  );
}

export type LivingAmenityItemView = {
  minutes: number;
  nearest: string;
  count: number | null;
};

export interface LivingAmenityRow {
  name: string;
  /** 依平均最近分鐘的排名（1 起，排序切換不改變，口徑隨標準）。 */
  rank: number;
  avg: number;
  worst: number;
  worstLabel: string;
  /** 達標門檻內項數（步行 15 分／機車 10 分）。 */
  withinThreshold: number;
  within5: number;
  items: Record<string, LivingAmenityItemView>;
}

/** 平均／最慢／達標數推導（清單版與單一版共用同一口徑，
   達標門檻隨標準：步行 15 分／機車 10 分）。 */
export function deriveLivingAmenityRow(
  name: string,
  categories: LivingAmenityCategory[],
  items: Record<string, LivingAmenityItemView>,
  standard: LivingAmenityStandard = "walk15",
): LivingAmenityRow {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  const entries = categories
    .map((cat) => ({ cat, item: items[cat.key] }))
    .filter(
      (e): e is { cat: LivingAmenityCategory; item: LivingAmenityItemView } =>
        e.item != null,
    );
  const minutes = entries.map((e) => e.item.minutes);
  const worstEntry = entries.reduce((a, b) =>
    b.item.minutes > a.item.minutes ? b : a,
  );
  return {
    name,
    rank: 0,
    avg: minutes.reduce((s, m) => s + m, 0) / Math.max(1, minutes.length),
    worst: worstEntry.item.minutes,
    worstLabel: worstEntry.cat.label,
    withinThreshold: minutes.filter((m) => m <= threshold).length,
    within5: minutes.filter((m) => m <= 5).length,
    items,
  };
}

/** ⓘ 三段說明（理論由來／試算口徑／限制，清單版與單一版共用）。 */
export function LivingAmenityInfo({
  title,
  theory,
  source,
  limitations,
  footer,
  extraNote,
  standard = "walk15",
}: {
  title: string;
  theory?: string[];
  source: string;
  limitations: string[];
  footer: string;
  extraNote?: string;
  /** 目前標準（配色圖例跟著切換，v1.29.0）。 */
  standard?: LivingAmenityStandard;
}) {
  return (
    <InfoPopover label={title}>
      {theory && theory.length > 0 && (
        <div>
          <p className="font-bold text-[var(--text)]">一、理論由來</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {theory.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="font-bold text-[var(--text)]">二、本次試算口徑</p>
        <p className="mt-1">{source}</p>
      </div>
      <div>
        <p className="font-bold text-[var(--text)]">三、限制</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          {limitations.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-bold text-[var(--text)]">四、分鐘配色</p>
        <p className="mt-1">
          分鐘愈短愈好、愈長愈紅：步行標準 5 分內淺綠、10
          分內黃、15 分內橘，超過 15 分紅色並標「未達標」；
          機車標準 5 分內淺綠、10 分內黃，超過 10
          分紅色標「未達標」。摘要膠囊分段配色，達標段淺綠、
          未達標段才紅、5 分內段綠色，平均與最慢依同一色階。
          標籤同時寫明分鐘數字與分級，不只靠顏色。
        </p>
        <p className="mt-1.5">
          <LivingAmenityTierLegend standard={standard} />
        </p>
      </div>
      {extraNote && <p>{extraNote}</p>}
      <p>{footer}</p>
    </InfoPopover>
  );
}

/** 理論由來短版＋核心段（v1.24.1 使用者截圖指定位置、
    v1.28.0 追加核心段）：副標正下方、摘要膠囊／摘要列上方
    兩段並列直接顯示，不只藏在 ⓘ，不擠成一整段長文字；
    段間留間隔、標籤「理論由來：」「核心：」粗體區分，
    各自自然換行。核心段依語意斷行（逗號後分行、逐字
    不變，行距 1.7 舒適閱讀），小寬不溢出不截斷，區塊
    截圖圖內同樣兩段分開。字級次於副標（13px 對副標
    14px）、dim 色深淺色皆可讀，不擠壓下方摘要與明細。
    清單版與單一版共用同一支，文案來自 life-circle-data.ts
    與 ⓘ 三段同一來源。 */
export function LivingAmenityTheoryShort({
  text,
  core,
}: {
  text?: string;
  core?: string;
}) {
  if (!text && !core) return null;
  const labelOf = (value: string) => {
    const i = value.indexOf("：");
    return i > 0
      ? { label: value.slice(0, i + 1), rest: value.slice(i + 1) }
      : { label: "", rest: value };
  };
  const theory = text ? labelOf(text) : null;
  /* 核心段語意斷行：每個逗號後分一行（核心：從住家步行或
     騎腳踏車 15 分鐘內，／能到工作、採買、醫療、教育、
     休閒等日常功能，／減少長途通勤。），拼接逐字等於原文；
     v1.28.3 明確寫腳踏車，避免台灣誤解為機車。 */
  const coreClauses = core
    ? (core.match(/[^，]+，?/g) ?? [core]).filter(Boolean)
    : [];
  return (
    <>
      {theory && (
        <p className="mt-1.5 text-[13px] leading-[1.7] text-[var(--dim)]">
          {theory.label && (
            <span className="font-bold text-[var(--text)]">{theory.label}</span>
          )}
          {theory.rest}
        </p>
      )}
      {core && (
        <p className="mt-2 text-[13px] leading-[1.7] text-[var(--dim)]">
          {coreClauses.map((clause, i) => {
            const { label, rest } =
              i === 0 ? labelOf(clause) : { label: "", rest: clause };
            return (
              <span key={clause} className="block">
                {label && (
                  <span className="font-bold text-[var(--text)]">{label}</span>
                )}
                {rest}
              </span>
            );
          })}
        </p>
      )}
    </>
  );
}

export function LivingAmenityStandardToggle({
  standard,
  onChange,
}: {
  standard: LivingAmenityStandard;
  onChange: (v: LivingAmenityStandard) => void;
}) {
  const activeStyle: Record<LivingAmenityStandard, CSSProperties> = {
    walk15: {
      background: "#dbeafe",
      color: "#1e40af",
      boxShadow: "inset 0 0 0 1.5px #1e40af",
    },
    moto10: {
      background: "#ffedd5",
      color: "#9a4a00",
      boxShadow: "inset 0 0 0 1.5px #d96a00",
    },
  };
  return (
    <div className="mt-3 flex items-center gap-2">
      <span className="flex h-9 w-10 shrink-0 items-center text-xs font-semibold text-[var(--dim)]">
        標準
      </span>
      <div
        className="flex min-w-0 flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label="生活機能分析標準"
      >
        {LIVING_AMENITY_STANDARDS.map((o) => {
          const isActive = standard === o.key;
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={isActive}
              aria-label={`生活機能分析標準：${o.label}`}
              onClick={() => onChange(o.key)}
              className="pressable flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm font-semibold"
              style={isActive ? activeStyle[o.key] : { color: "var(--text)" }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 達標標籤（門檻分達標／未達標／5 分內，清單列、單一版
    摘要與清單 dialog 共用同一支）。
    v1.28.2 使用者指出未全達標整顆膠囊紅底不合理（某案甲
    達標 11/13、未達標 2 項，只有 2 項未達標不該全紅）：
    改分段配色——同一顆膠囊左段「15 分達標 x/13」淺綠底
    深綠字、右段「未達標 x 項」才鮮紅底白字，全達標不
    出現紅色段；「5 分內 x/13」獨立膠囊一律草地淺綠底
    深綠字（未全在 5 分內也用綠色呈現，不再中性灰）。
    紅綠明度拉開（淺綠對深紅）且每段保留文字，不只靠
    顏色；分段相接處直角、膠囊外緣圓角，小寬自然換行
    不擠壓，截圖圖內同樣分段。 */
export function LivingAmenityChips({
  withinThreshold,
  within5,
  totalCats,
  standard = "walk15",
  className = "mt-1",
}: {
  withinThreshold: number;
  within5: number;
  totalCats: number;
  standard?: LivingAmenityStandard;
  className?: string;
}) {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  const missed = totalCats - withinThreshold;
  const tier5 = livingAmenityTier(5, standard);
  const tierMissed = livingAmenityTier(threshold + 1, standard);
  return (
    <span className={`tnum ${className} flex flex-wrap gap-1.5`}>
      <span className="inline-flex overflow-hidden rounded-full text-xs font-bold">
        <span
          className="px-2 py-0.5"
          style={{ background: "#d9f0c9", color: "#1e5c26" }}
        >
          {threshold} 分達標 {withinThreshold}/{totalCats}
        </span>
        {missed > 0 && (
          <span
            className="px-2 py-0.5"
            style={{ background: tierMissed.bg, color: tierMissed.text }}
          >
            未達標 {missed} 項
          </span>
        )}
      </span>
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: tier5.bg, color: tier5.text }}
      >
        5 分內 {within5}/{totalCats}
      </span>
    </span>
  );
}

/** 平均／最慢摘要列（清單列、單一版與清單 dialog 共用）：
    平均與最慢分鐘都依 livingAmenityTier 色階上色（愈短
    愈好、超過 15 分鮮紅底白字標未達標，v1.28.2），不再
    平均純文字、最慢才上色；文字保留分鐘數字與分級。 */
export function LivingAmenityAvgWorst({
  avg,
  avgDigits,
  worst,
  worstLabel,
  standard = "walk15",
}: {
  avg: number;
  /** 平均小數位數（清單列／dialog 1 位、單一版 2 位）。 */
  avgDigits: number;
  worst: number;
  worstLabel: string;
  standard?: LivingAmenityStandard;
}) {
  const avgTier = livingAmenityTier(avg, standard);
  const worstTier = livingAmenityTier(worst, standard);
  return (
    <span className="tnum mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-snug text-[var(--dim)]">
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: avgTier.bg, color: avgTier.text }}
      >
        平均最近 {avg.toFixed(avgDigits)} 分
      </span>
      <span>最慢 {worstLabel}</span>
      <span
        className="rounded-full px-2 py-0.5 text-xs font-bold"
        style={{ background: worstTier.bg, color: worstTier.text }}
      >
        {worst.toFixed(1)} 分・{worstTier.label}
      </span>
    </span>
  );
}

/** 明細列（分類重點色＋文字、分鐘分級標籤、最近地點、
    門檻分鐘內收錄數；清單版 dialog 與單一版共用，分鐘／
    最近／收錄數與配色隨標準切換）。 */
export function LivingAmenityItemList({
  categories,
  items,
  standard = "walk15",
}: {
  categories: LivingAmenityCategory[];
  items: Record<string, LivingAmenityItemView>;
  standard?: LivingAmenityStandard;
}) {
  const threshold = livingAmenityStandardMeta(standard).threshold;
  return (
    <ul className="mt-3 divide-y divide-[var(--border)]">
      {categories.map((cat) => {
        const item = items[cat.key];
        if (!item) return null;
        const tier = livingAmenityTier(item.minutes, standard);
        return (
          <li key={cat.key} className="flex items-center gap-2.5 py-2.5">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                background: cat.color,
                boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-snug">
                {cat.label}
                <span className="tnum ml-2 font-semibold text-[var(--dim)]">
                  最近 {item.nearest}
                </span>
              </span>
              <span className="tnum mt-0.5 block text-xs text-[var(--dim)]">
                {item.count == null
                  ? standard === "moto10"
                    ? "最近站機車行駛"
                    : "最近站步行"
                  : `${threshold} 分鐘內收錄 ${item.count} 處`}
              </span>
            </span>
            <span
              className="tnum shrink-0 rounded-full px-2 py-1 text-xs font-bold"
              style={{ background: tier.bg, color: tier.text }}
            >
              {item.minutes.toFixed(1)} 分・{tier.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function LivingAmenityList({
  config,
  savedPrefs,
  savePref,
  toast,
  screenshotTitle,
}: {
  config: LivingAmenityConfig;
  toast: ToastFn;
  /** 截圖圖內標題（清單脈絡名稱，呼叫端傳入，v1.28.0）。 */
  screenshotTitle: string;
  /** 伺服器偏好全表（依 config.id 取本區搜尋／排序／每頁筆數）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
}) {
  const queryKey = `${HOME_MAP_LIFE_QUERY_KEY}-${config.id}`;
  const sortKey = `${HOME_MAP_LIFE_SORT_KEY}-${config.id}`;
  const perPageKey = `${HOME_MAP_LIFE_PER_PAGE_KEY}-${config.id}`;
  const sessionKey = `living-amenity-${config.id}`;
  const readSession = (): {
    query?: string;
    sort?: LifeSortRule[];
    perPage?: number;
    page?: number;
  } => {
    try {
      const raw = sessionStorage.getItem(sessionKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return parsed && typeof parsed === "object"
        ? (parsed as { query?: string; sort?: LifeSortRule[]; perPage?: number; page?: number })
        : {};
    } catch {
      return {};
    }
  };
  const writeSession = (patch: Record<string, unknown>) => {
    try {
      sessionStorage.setItem(
        sessionKey,
        JSON.stringify({ ...readSession(), ...patch }),
      );
    } catch {
      /* sessionStorage 不可用時只失去重載還原，不擋畫面 */
    }
  };
  const session0 = readSession();
  const savedQueryRaw = savedPrefs?.[queryKey];
  const savedQuery = typeof savedQueryRaw === "string" ? savedQueryRaw : null;
  const savedSort = normalizeLifeSort(savedPrefs?.[sortKey]);
  const savedPerPageRaw = savedPrefs?.[perPageKey];
  const savedPerPage =
    savedPerPageRaw === 10 ||
    savedPerPageRaw === 30 ||
    savedPerPageRaw === 50 ||
    savedPerPageRaw === 0
      ? savedPerPageRaw
      : null;
  const [query, setQueryState] = useRestoredState<string>(
    (session0.query ?? savedQuery ?? "").trim(),
    savedQuery,
    session0.query != null,
  );
  const [sort, setSortState] = useRestoredState<LifeSortRule[]>(
    normalizeLifeSort(session0.sort) ?? savedSort ?? [],
    savedSort,
    session0.sort != null,
  );
  const [perPage, setPerPageState] = useRestoredState<number>(
    session0.perPage === 10 ||
      session0.perPage === 30 ||
      session0.perPage === 50 ||
      session0.perPage === 0
      ? session0.perPage
      : (savedPerPage ?? 10),
    savedPerPage,
    session0.perPage != null,
  );
  const [page, setPageState] = useState<number>(() =>
    typeof session0.page === "number" && session0.page >= 1
      ? Math.floor(session0.page)
      : 1,
  );
  const setPage = useCallback(
    (p: number) => {
      setPageState(p);
      try {
        const raw = sessionStorage.getItem(sessionKey);
        const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        sessionStorage.setItem(sessionKey, JSON.stringify({ ...prev, page: p }));
      } catch {
        /* 同上 */
      }
    },
    [sessionKey],
  );
  const resetPage = useCallback(() => setPage(1), [setPage]);
  const queryTimerRef = useRef<number | null>(null);
  const applyQuery = (v: string) => {
    setQueryState(v);
    writeSession({ query: v });
    resetPage();
    if (queryTimerRef.current != null)
      window.clearTimeout(queryTimerRef.current);
    queryTimerRef.current = window.setTimeout(() => {
      savePref(queryKey, v.trim(), "生活機能分析搜尋保存失敗，下次開啟可能未還原");
    }, 600);
  };
  const applySort = (rules: LifeSortRule[]) => {
    setSortState(rules);
    writeSession({ sort: rules });
    savePref(sortKey, rules, "生活機能分析排序保存失敗，下次開啟可能未還原");
    resetPage();
  };
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  /* 標準切換（v1.29.0）：步行 15／機車 10，選擇存伺服器
     偏好與單一版共用；切換只換推導口徑，搜尋／排序／
     分頁／捲動全保留不閃跳。 */
  const [standard, setStandard] = useLivingAmenityStandard(
    savedPrefs,
    savePref,
  );
  const standardMeta = livingAmenityStandardMeta(standard);
  const subtitle =
    standard === "moto10"
      ? (config.subtitleMoto ?? config.subtitle)
      : config.subtitle;

  /* 推導列：平均／最慢／達標數全由分類資料算，排名依平均
     （口徑隨標準切換，排序條件同樣套目前口徑數字）。 */
  const rows = useMemo<LivingAmenityRow[]>(() => {
    const derived = config.communities.map((c) => {
      const items =
        livingAmenityItemsFor(standard, c.slug, c.items) ??
        livingAmenityItemsFor("walk15", c.slug, c.items) ??
        {};
      return deriveLivingAmenityRow(c.name, config.categories, items, standard);
    });
    [...derived]
      .sort((a, b) => a.avg - b.avg || a.name.localeCompare(b.name, "zh-Hant"))
      .forEach((r, i) => {
        r.rank = i + 1;
      });
    return derived;
  }, [config, standard]);
  const totalCats = config.categories.length;
  const summary = useMemo(() => {
    const avgs = rows.map((r) => r.avg).sort((a, b) => a - b);
    const mid = Math.floor(avgs.length / 2);
    const medianAvg =
      avgs.length === 0
        ? 0
        : avgs.length % 2 === 1
          ? (avgs[mid] ?? 0)
          : ((avgs[mid - 1] ?? 0) + (avgs[mid] ?? 0)) / 2;
    return {
      allWithinThreshold: rows.filter((r) => r.withinThreshold === totalCats)
        .length,
      allWithin5: rows.filter((r) => r.within5 === totalCats).length,
      medianAvg,
    };
  }, [rows, totalCats]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return q ? rows.filter((r) => r.name.includes(q)) : rows;
  }, [rows, query]);
  const sortOptions = useMemo<SortOptionDef<LifeSortKey>[]>(
    () => [
      { key: "avg", label: "平均最近分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "within5", label: "5 分鐘內項目數", defaultDir: "desc", descText: "多到少", ascText: "少到多" },
      { key: "worst", label: "最慢項目分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "name", label: "社區名稱", defaultDir: "asc", descText: "Z→A", ascText: "A→Z" },
    ],
    [],
  );
  const sorted = useMemo(
    () =>
      [...filtered].sort((a, b) => {
        for (const rule of sort) {
          if (rule.key === "name") {
            const d = a.name.localeCompare(b.name, "zh-Hant");
            if (d !== 0) return rule.dir === "asc" ? d : -d;
            continue;
          }
          const va = rule.key === "avg" ? a.avg : rule.key === "within5" ? a.within5 : a.worst;
          const vb = rule.key === "avg" ? b.avg : rule.key === "within5" ? b.within5 : b.worst;
          if (va !== vb) return rule.dir === "asc" ? va - vb : vb - va;
        }
        return a.avg - b.avg || a.name.localeCompare(b.name, "zh-Hant");
      }),
    [filtered, sort],
  );
  const totalPages =
    perPage === 0 ? 1 : Math.max(1, Math.ceil(sorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paged =
    perPage === 0 ? sorted : sorted.slice((safePage - 1) * perPage, safePage * perPage);
  const { capturePageAnchor, afterPageChange } = usePaginationAnchor({
    barId: `life-pagination-bar-${config.id}`,
    page: safePage,
    perPage,
  });
  const changePage = (p: number) => {
    setPage(p);
    afterPageChange();
  };
  const changePerPage = (n: number) => {
    setPerPageState(n);
    writeSession({ perPage: n });
    savePref(perPageKey, n, "生活機能分析每頁筆數保存失敗，下次開啟可能未還原");
    resetPage();
    afterPageChange();
  };

  /* 點列明細 dialog：浮動、可拖曳（標題列拖）、點外／Esc 關閉、
     背後不變灰；位置夾在畫面內。 */
  /* 只記社區名、明細由目前口徑 rows 推導：dialog 開著切換
     標準時明細跟著換（v1.29.0）。 */
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = selectedName
    ? (rows.find((r) => r.name === selectedName) ?? null)
    : null;
  const setSelected = (row: LivingAmenityRow | null) =>
    setSelectedName(row?.name ?? null);
  const [dialogPos, setDialogPos] = useState<{ left: number; top: number }>({
    left: 16,
    top: 64,
  });
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const openDetail = (row: LivingAmenityRow) => {
    const width = Math.min(400, window.innerWidth - 32);
    setDialogPos({
      left: Math.max(16, (window.innerWidth - width) / 2),
      top: Math.max(16, Math.min(96, window.innerHeight * 0.12)),
    });
    setSelected(row);
  };
  /* 捲動隔離（v1.29.4）：明細 dialog 開著鎖背景、內容自捲、
     標題拖曳列固定。 */
  useScrollLock(!!selected);
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);
  const onDialogDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragRef.current = { dx: e.clientX - dialogPos.left, dy: e.clientY - dialogPos.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDialogDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const width = Math.min(400, window.innerWidth - 32);
    setDialogPos({
      left: Math.min(
        Math.max(8, e.clientX - drag.dx),
        Math.max(8, window.innerWidth - width - 8),
      ),
      top: Math.min(Math.max(8, e.clientY - drag.dy), window.innerHeight - 80),
    });
  };
  const onDialogDragEnd = () => {
    dragRef.current = null;
  };

  const sectionRef = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={sectionRef}
      className="mt-4 rounded-3xl bg-[var(--surface)] p-4"
      data-pagination-anchor-fallback
      aria-label={`${config.title}：${subtitle}`}
    >
      <SectionScreenshotTitle
        title={`${screenshotTitle}・${standardMeta.label}`}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">{config.title}</h3>
          <p className="tnum mt-0.5 text-sm font-semibold text-[var(--dim)]">
            {subtitle}
          </p>
        </div>
        <SectionScreenshotButton
          baseName={`${config.title}-${config.areaLabel}`}
          toast={toast}
          sectionRef={sectionRef}
          label={`截圖${config.title}清單區塊`}
        />
        <LivingAmenityInfo
          title={config.title}
          theory={config.theory}
          source={config.source}
          limitations={config.limitations}
          standard={standard}
          footer={`${config.areaLabel}・試算日期 ${config.date}・共 ${rows.length} 個社區、${totalCats} 項指標（${config.categories.map((c) => c.label).join("／")}）。`}
        />
      </div>
      <LivingAmenityTheoryShort text={config.theoryShort} core={config.theoryCore} />
      <LivingAmenityStandardToggle standard={standard} onChange={setStandard} />
      <p className="tnum mt-2 text-[13px] font-semibold leading-relaxed">
        {rows.length} 社區 {totalCats} 項全數 {standardMeta.threshold}{" "}
        分鐘內達標 {summary.allWithinThreshold} 個・平均最近中位數{" "}
        {summary.medianAvg.toFixed(1)} 分・{totalCats} 項全在 5 分鐘內{" "}
        {summary.allWithin5} 社區
      </p>
      <div className="mt-3">
        <HomeSearchRow
          query={query}
          onQueryChange={applyQuery}
          queryAriaLabel={`搜尋${config.title}社區`}
          inputRef={searchInputRef}
        />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
        <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        <span className="tnum shrink-0 text-xs text-[var(--dim)]">
          符合 {sorted.length}／共 {rows.length} 個
        </span>
      </div>
      {/* v1.30.0 換跨工具共用 MultiSortPanel（同成交明細） */}
      <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
        <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
          <MultiSortPanel
            options={sortOptions}
            value={sort}
            onChange={(v) => applySort(v as LifeSortRule[])}
            defaultSummary="預設（平均最近分鐘近到遠）"
            panelLabel={`${config.title}排序條件`}
          />
        </div>
      </div>
      {sorted.length === 0 && (
        <p className="py-6 text-center text-sm leading-relaxed text-[var(--dim)]" role="status">
          沒有符合「{query.trim()}」的社區，清除搜尋看全部 {rows.length} 個。
        </p>
      )}
      <div className="mt-2 divide-y divide-[var(--border)]">
        {paged.map((r) => (
          <button
            key={r.name}
            type="button"
            aria-label={`${r.name}，${standardMeta.label}，排名第 ${r.rank}，${standardMeta.threshold} 分鐘達標 ${r.withinThreshold}/${totalCats}，5 分鐘內 ${r.within5}/${totalCats}，平均最近 ${r.avg.toFixed(1)} 分鐘，最慢${r.worstLabel} ${r.worst.toFixed(1)} 分鐘。點按看 ${totalCats} 項明細`}
            onClick={() => openDetail(r)}
            className="pressable flex w-full items-center gap-3 py-3 text-left"
          >
            <span className="tnum w-7 shrink-0 text-center text-sm font-bold text-[var(--dim)]">
              {r.rank}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold leading-snug">{r.name}</span>
              <LivingAmenityChips
                withinThreshold={r.withinThreshold}
                within5={r.within5}
                totalCats={totalCats}
                standard={standard}
              />
              <LivingAmenityAvgWorst
                avg={r.avg}
                avgDigits={1}
                worst={r.worst}
                worstLabel={r.worstLabel}
                standard={standard}
              />
            </span>
            <span aria-hidden className="shrink-0 text-[var(--dim)]"><ChevronIcon dir="right" /></span>
          </button>
        ))}
      </div>
      {sorted.length > 0 && (
        <PaginationBar
          barId={`life-pagination-bar-${config.id}`}
          page={safePage}
          totalPages={totalPages}
          total={sorted.length}
          perPage={perPage}
          onPage={changePage}
          onPerPage={changePerPage}
          onCaptureAnchor={capturePageAnchor}
        />
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
        {config.date} 試算・{config.areaLabel} {rows.length} 社區・非自動更新，方法與限制看右上 ⓘ。
      </p>
      {selected &&
        createPortal(
          <>
            <div
              aria-hidden
              data-export-exclude=""
              className="fixed inset-0 z-[84] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
              onClick={() => setSelected(null)}
            />
            <div
              role="dialog"
              aria-label={`${selected.name}${config.title}明細`}
              data-export-exclude=""
              data-floating-panel=""
              className="glass-dialog pop-enter fixed z-[85] flex max-h-[calc(100dvh-32px)] w-[min(25rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl p-4 text-left"
              style={{ left: dialogPos.left, top: dialogPos.top }}
            >
              <div
                className="flex shrink-0 cursor-grab touch-none select-none items-start justify-between gap-2 active:cursor-grabbing"
                onPointerDown={onDialogDragStart}
                onPointerMove={onDialogDragMove}
                onPointerUp={onDialogDragEnd}
                onPointerCancel={onDialogDragEnd}
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-bold leading-snug">{selected.name}</p>
                  <p className="tnum mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                    {subtitle}・排名第 {selected.rank}
                  </p>
                  <LivingAmenityChips
                    withinThreshold={selected.withinThreshold}
                    within5={selected.within5}
                    totalCats={totalCats}
                    standard={standard}
                    className="mt-1.5"
                  />
                  <LivingAmenityAvgWorst
                    avg={selected.avg}
                    avgDigits={1}
                    worst={selected.worst}
                    worstLabel={selected.worstLabel}
                    standard={standard}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`關閉${selected.name}明細`}
                  onClick={() => setSelected(null)}
                  className="pressable -mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base leading-none text-[var(--dim)]"
                >
                  <CloseIcon />
                </button>
              </div>
              <div
                data-floating-scroll=""
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
              >
                <LivingAmenityItemList
                  categories={config.categories}
                  items={selected.items}
                  standard={standard}
                />
                <div className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                  <LivingAmenityTierLegend standard={standard} />
                  <p className="mt-1.5">拖曳標題列可移動，點外面關閉。</p>
                </div>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

/** 單一社區模式（社區詳細頁基本資料下方）：依 slug 查試算
    資料顯示該社區摘要與 13 項明細；無資料（之後新增社區）
    顯示待試算短註，區塊不消失。 */
export function LivingAmenitySingle({
  slug,
  name,
  toast,
  screenshotTitle,
  savedPrefs,
  savePref,
}: {
  slug: string;
  name: string;
  toast: ToastFn;
  /** 截圖圖內標題（社區名稱，呼叫端傳入，v1.28.0）。 */
  screenshotTitle: string;
  /** 伺服器偏好全表（標準選擇與清單版共用同一 key，v1.29.0）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const data = LIVING_AMENITY_BY_SLUG[slug];
  const categories = LIVING_AMENITY_CATEGORIES;
  const totalCats = categories.length;
  const [standard, setStandard] = useLivingAmenityStandard(
    savedPrefs,
    savePref,
  );
  const standardMeta = livingAmenityStandardMeta(standard);
  const items = data
    ? (livingAmenityItemsFor(standard, slug, data.items) ??
      livingAmenityItemsFor("walk15", slug, data.items))
    : null;
  const row =
    data && items
      ? deriveLivingAmenityRow(data.name, categories, items, standard)
      : null;
  return (
    <section
      ref={sectionRef}
      aria-label={`${name}生活機能分析`}
      className="mt-5 rounded-2xl bg-[var(--surface)] p-4"
    >
      <SectionScreenshotTitle
        title={`${screenshotTitle}・${standardMeta.label}`}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">生活機能分析</h3>
          <p className="tnum mt-0.5 text-sm font-semibold text-[var(--dim)]">
            {standard === "moto10"
              ? `機車 10 分鐘生活圈試算${LIVING_AMENITY_DATE ? `（${LIVING_AMENITY_DATE}）` : "（待試算）"}`
              : `15 分鐘生活圈試算${LIVING_AMENITY_DATE ? `（${LIVING_AMENITY_DATE}）` : "（待試算）"}`}
          </p>
        </div>
        <SectionScreenshotButton
          baseName={`${name}-生活機能分析`}
          toast={toast}
          sectionRef={sectionRef}
          label={`截圖${name}生活機能分析區塊`}
        />
        <LivingAmenityInfo
          title="生活機能分析"
          theory={LIVING_AMENITY_THEORY}
          source={LIVING_AMENITY_SOURCE}
          limitations={LIVING_AMENITY_LIMITATIONS}
          standard={standard}
          extraNote={data?.representativeNote}
          footer={`${data ? `${data.city}${data.district}・` : ""}${LIVING_AMENITY_DATE ? `試算日期 ${LIVING_AMENITY_DATE}・` : "待試算・"}${totalCats} 項指標（${categories.map((c) => c.label).join("／")}）。`}
        />
      </div>
      <LivingAmenityTheoryShort
        text={LIVING_AMENITY_THEORY_SHORT}
        core={LIVING_AMENITY_THEORY_CORE}
      />
      {row && data && items ? (
        <>
          <LivingAmenityStandardToggle
            standard={standard}
            onChange={setStandard}
          />
          <div className="mt-3">
            <LivingAmenityChips
              withinThreshold={row.withinThreshold}
              within5={row.within5}
              totalCats={totalCats}
              standard={standard}
              className=""
            />
            <LivingAmenityAvgWorst
              avg={row.avg}
              avgDigits={2}
              worst={row.worst}
              worstLabel={row.worstLabel}
              standard={standard}
            />
          </div>
          <LivingAmenityItemList
            categories={categories}
            items={items}
            standard={standard}
          />
          {data.representativeNote && (
            <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
              {data.representativeNote}
            </p>
          )}
          <div className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            <LivingAmenityTierLegend standard={standard} />
            <p className="mt-1.5">
              {LIVING_AMENITY_DATE ? `${LIVING_AMENITY_DATE} 試算` : "待試算"}・非自動更新，方法與限制看右上 ⓘ。
            </p>
          </div>
        </>
      ) : (
        <p
          className="mt-3 text-sm leading-relaxed text-[var(--dim)]"
          role="status"
        >
          待試算：此社區尚無生活機能試算資料，試算後在此顯示 {totalCats}{" "}
          項明細（{categories.map((c) => c.label).join("／")}），可切換步行
          15 分鐘／機車 10 分鐘標準。
        </p>
      )}
    </section>
  );
}

/** 生活機能分析 template 入口：清單版（捷運地圖）與單一版
    （社區詳細頁）同一元件加模式參數，共用分類設定、ⓘ
    三段說明、分鐘分級、明細列與推導。 */
export function LivingAmenityAnalysis(
  props:
    | {
        mode?: "list";
        config: LivingAmenityConfig;
        savedPrefs: Record<string, unknown> | null;
        savePref: (key: string, value: unknown, errorText: string) => void;
        toast: ToastFn;
        /** 截圖圖內標題（清單脈絡名稱，v1.28.0 參數化）。 */
        screenshotTitle: string;
      }
    | {
        mode: "single";
        slug: string;
        name: string;
        toast: ToastFn;
        /** 截圖圖內標題（社區名稱，v1.28.0 參數化）。 */
        screenshotTitle: string;
        /** 伺服器偏好全表＋保存（標準選擇共用，v1.29.0）。 */
        savedPrefs: Record<string, unknown> | null;
        savePref: (key: string, value: unknown, errorText: string) => void;
      },
) {
  if (props.mode === "single")
    return (
      <LivingAmenitySingle
        slug={props.slug}
        name={props.name}
        toast={props.toast}
        screenshotTitle={props.screenshotTitle}
        savedPrefs={props.savedPrefs}
        savePref={props.savePref}
      />
    );
  return (
    <LivingAmenityList
      config={props.config}
      savedPrefs={props.savedPrefs}
      savePref={props.savePref}
      toast={props.toast}
      screenshotTitle={props.screenshotTitle}
    />
  );
}

