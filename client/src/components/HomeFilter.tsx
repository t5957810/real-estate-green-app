/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { pageScroller, useScrollLock } from "../lib/scroll";

import { Checkbox } from "../shared/Checkbox";
import { SearchInput } from "../shared/SearchInput";
import { type HomeProject, type ProjInfo } from "../types";
import { knownPropertyType } from "./BasicInfo";

import { SearchClearButton } from "./SearchClearButton";
import { verificationFilterValue } from "./VerificationTag";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/** 浮出面板共用（v1.19.1）：奶白玻璃高不透明、浮在內容上方
 *  不透字、不被搜尋卡卡內捲動裁切；下方空間不足改往上展開，
 *  點外面關閉。只改這一支，全部面板定位同步。
 *  捲動隔離（v1.29.4）：面板本身不捲（flex 直欄、overflow
 *  hidden），呼叫端把搜尋列／底部按鈕列放捲動區外固定、選項
 *  清單放 min-h-0 flex-1 overflow-y-auto overscroll-contain
 *  的自有容器捲到底；展開期間 useScrollLock 鎖背景，手指在
 *  面板上滑只捲清單、背景不跟滑，關閉還原原位置。 */
export function FixedGlassPanel({
  anchorRef,
  open,
  onClose,
  ariaLabel,
  children,
}: {
  anchorRef: { current: HTMLElement | null };
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useScrollLock(open);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(vw, 768) - 32;
      const spaceBelow = vh - rect.bottom - 18;
      const spaceAbove = rect.top - 18;
      const next =
        spaceBelow < 320 && spaceAbove > spaceBelow
          ? {
              bottom: vh - rect.top + 6,
              left: (vw - width) / 2,
              width,
              maxHeight: Math.max(180, spaceAbove),
            }
          : {
              top: rect.bottom + 6,
              left: (vw - width) / 2,
              width,
              maxHeight: Math.max(180, spaceBelow),
            };
      /* 位置沒變不 setPos：清單捲動也會冒到 capture scroll，
         舊版每次捲動都重渲染整個選項清單。 */
      setPos((prev) =>
        prev &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    };
    measure();
    /* 面板內部捲動不重新量測（錨點沒動、背景已鎖定）；
       只有其他容器捲動才跟隨錨點。 */
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      measure();
    };
    window.addEventListener("resize", measure);
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open, anchorRef]);
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-[70] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
        aria-hidden
        onClick={onClose}
      />
      <div
        ref={panelRef}
        data-floating-panel=""
        className="glass-panel pop-enter fixed z-[80] flex flex-col overflow-hidden rounded-2xl p-2.5"
        style={
          pos
            ? {
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: pos.width,
                maxHeight: pos.maxHeight,
              }
            : { visibility: "hidden" }
        }
        role="group"
        aria-label={ariaLabel}
      >
        {children}
      </div>
    </>
  );
}

/** 獲利率比較勾選：slug 陣列存伺服器偏好，重新整理/換裝置保留。 */
export const HOME_COMPARE_KEY = "home-profit-compare-selection";

/** 獲利率比較縣市過濾多選：選中的縣市陣列存伺服器偏好（空陣列＝全部，
 *  舊版單一字串讀取時正規化），離開再回來、整頁重整、關掉重開都記住。 */
export const HOME_COMPARE_CITY_KEY = "home-profit-compare-city";

/** 獲利率比較行政區過濾多選：選中的「縣市|行政區」陣列存伺服器偏好
 *  （空陣列＝全部），與主頁行政區過濾分開記；選項依目前縣市連動。 */
export const HOME_COMPARE_DISTRICT_KEY = "home-profit-compare-district-filter";

/** 獲利率比較搜尋字串：存伺服器偏好（打字 debounce 後寫入）。 */
export const HOME_COMPARE_QUERY_KEY = "home-profit-compare-query";

/** 獲利率比較轉手過濾：all／has／none 存伺服器偏好。 */
export const HOME_COMPARE_RESALE_KEY = "home-profit-compare-resale-filter";

/** 獲利率比較生活圈過濾多選：選中的生活圈陣列存伺服器偏好（空陣列＝全部，
 *  舊版單一字串讀取時正規化），與主頁分開記；選項依縣市／行政區範圍縮小。 */
export const HOME_COMPARE_LIFE_CIRCLE_KEY = "home-profit-compare-life-circle-filter";

/** 獲利率比較建商過濾多選：選中的建商陣列存伺服器偏好（空陣列＝全部），
 *  與主頁建商過濾分開記；選項依目前縣市／行政區／生活圈範圍縮小。 */
export const HOME_COMPARE_BUILDER_KEY = "home-profit-compare-builder-filter";

/** 獲利率比較類型過濾多選：預售屋／成屋等實際類型陣列存伺服器偏好
 *  （空陣列＝全部），與其他兩頁分開記；選項依其他篩選範圍縮小。 */
export const HOME_COMPARE_TYPE_KEY = "home-profit-compare-type-filter";

/** 獲利率比較房型過濾多選（v1.39.0，比照房價比較 v1.37.0）：
 *  1房／2房／3房／4房(含以上)，有格局未顯示轉手時另含該項，
 *  選中房型陣列存伺服器偏好（空陣列＝全部房型），與房價頁分開記。 */
export const HOME_COMPARE_LAYOUT_KEY = "home-profit-compare-layout-filter";

/** 獲利率比較轉手時間區間：all／1y／2y／3y／custom:起訖年月 存伺服器偏好，預設全部。 */
export const HOME_COMPARE_SELL_WINDOW_KEY = "home-profit-compare-sell-window";

/** 獲利率比較買入時間條件：all／from:YYYY（YYYY年後買入）存伺服器
 *  偏好，預設 2024 年後買入；舊值（pre2024／post2024／year:YYYY／
 *  2022／2023）讀取時正規化轉換，見 normalizeCompareBuyWindow。 */
export const HOME_COMPARE_BUY_WINDOW_KEY = "home-profit-compare-buy-window";

/** 獲利王／賠售王排名基準：amount／pct／annual 存伺服器偏好，預設金額。 */
export const HOME_COMPARE_KING_BASIS_KEY = "home-profit-compare-king-basis";

/** 社區選擇收合盒子展開狀態：boolean 存伺服器偏好；未存過時，
 *  已有勾選偏好預設收合（不佔版面），首次無偏好預設展開。 */
export const HOME_COMPARE_SELECTION_OPEN_KEY = "home-profit-compare-selection-open";

/** 獲利率比較表排序：{key,dir} 存伺服器偏好，預設中位獲利率由大到小。 */
export const HOME_COMPARE_TABLE_SORT_KEY = "home-profit-compare-table-sort";

export const BUILDER_UNKNOWN_VALUE = "__builder_unknown__";

export function builderOf(p: { builder: string }): string {
  const b = p.builder.trim();
  return !b || b === "未知" || b === "待查證" || b === "未顯示" || b === "—" || b === "-"
    ? ""
    : b;
}

export const builderLabel = (p: { builder: string }) => builderOf(p) || "建商待查證";

export interface FilterOption {
  value: string;
  label: string;
  count: number;
  /** 縣市／生活圈選項色點（--bldg-* 序列，與卡片標籤同一色）；其他篩選不帶。 */
  colorIndex?: number;
  /** 面板分組標題（捷運站依路線分組）；同組選項須相鄰排列。
   *  有 group 時面板顯示分組標題列：整組 checkbox（全選／半選／
   *  全取消）、已選／總數、可展開收合個別選項。 */
  group?: string;
  /** 分組代表色（捷運路線官方色）：標題列色點＋選項列色條，
   *  只作輔助，路線名／站名文字同時顯示、不只靠顏色區分。 */
  groupColor?: string;
  /** 選項副標小字（捷運站的路線・縣市行政區・邊框樣式）。 */
  sublabel?: string;
  /** 面板搜尋比對字串（未填只比 label；捷運站含站名／路線／行政區）。 */
  searchText?: string;
}

export function builderOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = new Map<string, FilterOption & { first: number }>();
  let unknown = 0;
  projects.forEach((p, i) => {
    const b = builderOf(p);
    if (!b) {
      unknown += 1;
      return;
    }
    const entry = counts.get(b);
    if (entry) entry.count += 1;
    else counts.set(b, { value: b, label: b, count: 1, first: i });
  });
  const options = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .map(({ value, label, count }) => ({ value, label, count }));
  if (unknown > 0)
    options.push({ value: BUILDER_UNKNOWN_VALUE, label: "建商待查證", count: unknown });
  return options;
}

export const matchesBuilder = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(builderOf(p) || BUILDER_UNKNOWN_VALUE);

/* ---------- 類型過濾（首頁三頁共用） ----------
   類型依 data.propertyType 實際值列（預售屋／成屋／中古屋…），
   不寫死清單：資料新增類型自動出現（選項即時推導通則）。
   未知／待查證不猜，另列「類型待查證」可篩。排序預售屋、成屋、
   中古屋優先，其餘依首次出現，待查證最後。選項依其他篩選
   （縣市／行政區／生活圈／建商）範圍縮小、附社區數；已選不在
   範圍內保留偏好不套用，範圍內一個都沒選中視同全部。 */
export const TYPE_UNKNOWN_VALUE = "__type_unknown__";

export const typeValueOf = (p: HomeProject) =>
  knownPropertyType((p.data as unknown as ProjInfo).propertyType) ||
  TYPE_UNKNOWN_VALUE;

export function typeOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = new Map<string, FilterOption & { first: number }>();
  let unknown = 0;
  projects.forEach((p, i) => {
    const t = knownPropertyType((p.data as unknown as ProjInfo).propertyType);
    if (!t) {
      unknown += 1;
      return;
    }
    const entry = counts.get(t);
    if (entry) entry.count += 1;
    else counts.set(t, { value: t, label: t, count: 1, first: i });
  });
  const rank = (t: string) =>
    t.includes("預售") ? 0 : t.includes("成屋") ? 1 : t.includes("中古") ? 2 : 3;
  const options = [...counts.values()]
    .sort((a, b) => rank(a.value) - rank(b.value) || a.first - b.first)
    .map(({ value, label, count }) => ({ value, label, count }));
  if (unknown > 0)
    options.push({ value: TYPE_UNKNOWN_VALUE, label: "類型待查證", count: unknown });
  return options;
}

export const matchesType = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(typeValueOf(p));

/* ---------- 查核狀態過濾（首頁社區列表） ----------
   依 data.verification 判定（verificationFilterValue 與卡片標籤
   同一口徑）：complete 資料查核完成／partial 查核待補（含資料已
   更新待複查）／unchecked 尚未查核。三個選項固定列出附社區數
   （0 個也列，看得出查核進度），沒勾等於全部；選項依其他篩選
   範圍縮小計數，已選不在範圍內保留偏好不套用，與類型同一做法。 */
export const verificationValueOf = (p: HomeProject) =>
  verificationFilterValue(p.data as unknown as ProjInfo, p.updatedAt);

export function verificationOptionsFor(projects: HomeProject[]): FilterOption[] {
  const counts = { complete: 0, partial: 0, unchecked: 0 };
  for (const p of projects) counts[verificationValueOf(p)] += 1;
  return [
    { value: "complete", label: "資料查核完成", count: counts.complete },
    { value: "partial", label: "查核待補", count: counts.partial },
    { value: "unchecked", label: "尚未查核", count: counts.unchecked },
  ];
}

export const matchesVerification = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(verificationValueOf(p));

/* ---------- 行政區過濾（首頁與獲利率比較共用） ----------
   與縣市連動：選了縣市只列該縣市行政區（標籤只寫行政區名），
   未選縣市列全部並標「縣市・行政區」避免同名區（中山區等）混淆；
   值一律存「縣市|行政區」，換縣市時已選的其他縣市行政區保留偏好
   不套用、換回再套用，與建商／生活圈同一做法。選項附社區數、
   依社區順序首次出現排列；行政區未填另列「行政區待查證」可篩、不猜。 */
export const DISTRICT_UNKNOWN_VALUE = "__district_unknown__";

export const districtValueOf = (p: HomeProject) => {
  const district = p.district.trim();
  return district ? `${p.city.trim()}|${district}` : DISTRICT_UNKNOWN_VALUE;
};

export function districtOptionsFor(
  projects: HomeProject[],
  showCity: boolean,
): FilterOption[] {
  const counts = new Map<string, FilterOption>();
  let unknown = 0;
  for (const p of projects) {
    const district = p.district.trim();
    if (!district) {
      unknown += 1;
      continue;
    }
    const value = districtValueOf(p);
    const entry = counts.get(value);
    if (entry) entry.count += 1;
    else
      counts.set(value, {
        value,
        label: showCity ? `${p.city.trim()}・${district}` : district,
        count: 1,
      });
  }
  const options = [...counts.values()];
  if (unknown > 0)
    options.push({
      value: DISTRICT_UNKNOWN_VALUE,
      label: "行政區待查證",
      count: unknown,
    });
  return options;
}

export const matchesDistrict = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(districtValueOf(p));

/* ---------- 縣市／生活圈過濾（首頁與獲利率比較共用） ----------
   與行政區／建商同款多選面板（縣市之後會更多、生活圈種類也多，
   膠囊會佔滿畫面）：勾多個、勾選不自動關閉、全選／清除／完成、
   按鈕顯示已選數，選項附社區數與色點（與卡片標籤同一色）。
   已選但不在目前範圍（縣市選項本身不縮小；生活圈依縣市／行政區
   範圍縮小）的保留偏好不套用、換回範圍再套用，與其他篩選同一做法；
   範圍內一個都沒選中視同全部。沒填縣市／生活圈的不猜，
   有勾選時不列入（與舊單選口徑相同）。 */
export const matchesCity = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(p.city.trim());

export const lifeCircleValueOf = (p: HomeProject) =>
  ((p.data as unknown as ProjInfo).lifeCircle ?? "").trim();

export const matchesLifeCircle = (p: HomeProject, active: string[]) =>
  active.length === 0 || active.includes(lifeCircleValueOf(p));

/** 縣市／行政區連動一致性（v1.9.89 首頁）：已選縣市時，行政區
 *  只保留屬於已選縣市範圍的（例如縣市選新竹縣，舊的台北市士林區
 *  直接清掉、不再保留偏好等換回）；未選縣市（全部）不修剪。
 *  行政區待查證只在已選縣市範圍內真有未填行政區社區時保留。 */
export function pruneDistrictFilter(
  districts: string[],
  cities: string[],
  projects: HomeProject[],
): string[] {
  if (cities.length === 0 || districts.length === 0) return districts;
  const valid = new Set(
    projects.filter((p) => matchesCity(p, cities)).map(districtValueOf),
  );
  return districts.filter((d) => valid.has(d));
}

/** 行政區／生活圈連動一致性（v1.9.89 首頁）：生活圈只保留
 *  屬於目前縣市＋行政區範圍的；縣市與行政區都未選（全部）不修剪。 */
export function pruneLifeCircleFilter(
  lifeCircles: string[],
  cities: string[],
  districts: string[],
  projects: HomeProject[],
): string[] {
  if (
    (cities.length === 0 && districts.length === 0) ||
    lifeCircles.length === 0
  )
    return lifeCircles;
  const valid = new Set(
    projects
      .filter((p) => matchesCity(p, cities) && matchesDistrict(p, districts))
      .map(lifeCircleValueOf)
      .filter(Boolean),
  );
  return lifeCircles.filter((lc) => valid.has(lc));
}

/** 多選偏好正規化：新版存字串陣列，舊版單選存單一字串（空字串＝全部），
 *  兩種都讀得回來；沒存過回 null，讓呼叫端分辨「未存」與「存了全部」。 */
export function normalizeMultiSelection(raw: unknown): string[] | null {
  if (Array.isArray(raw))
    return [...new Set(raw.filter((x): x is string => typeof x === "string" && x !== ""))];
  if (typeof raw === "string") return raw ? [raw] : [];
  return null;
}

/** 多選篩選列（縣市／行政區／生活圈／建商共用）：左標籤＋整寬按鈕
 *  （全部／單一名稱／已選 N 個），點開奶白玻璃面板勾選多個，勾選不
 *  自動關閉，面板有全選（半選狀態）／清除／完成，點外面或完成才關。
 *  selected 是完整偏好（含目前範圍外的已選，保留不清除、換回範圍
 *  再套用）；顯示已選數與全選狀態只算目前範圍內的選項，
 *  勾選／取消只動該項、全選是把目前範圍選項併入、清除清掉全部。 */
export function FilterMultiSelect({
  noun,
  options,
  selected,
  allCount,
  onChange,
  ariaLabel,
  surface,
  heightClass,
  className = "",
  formatButtonText,
  emptyAriaSuffix,
  clearAriaLabel,
  searchPlaceholder,
  groupCountUnit = "個",
  showCountBadge = true,
  optionCountText,
}: {
  /** 篩選名稱（縣市／行政區／生活圈／建商）：左側標籤與按鈕、面板文字共用。 */
  noun: string;
  options: FilterOption[];
  selected: string[];
  allCount: number;
  onChange: (next: string[]) => void;
  ariaLabel: string;
  surface: string;
  heightClass: string;
  className?: string;
  /** 按鈕文字自訂（捷運站：已選站數＋整線全選摘要為路線名；
   *  未填用預設「全部／單一名稱／已選 N 個」）。 */
  formatButtonText?: (active: FilterOption[]) => string;
  /** 一個都沒選時按鈕 aria 後綴（捷運站空選≠全部，改「尚未選」）。 */
  emptyAriaSuffix?: string;
  /** 清除鈕 aria 自訂（捷運站清除＝全部取消，不是顯示全部）。 */
  clearAriaLabel?: string;
  searchPlaceholder?: string;
  /** 分組標題列計數單位（捷運站用「站」）。 */
  groupCountUnit?: string;
  /** 按鈕右側已選數徽章（按鈕文字已含數量時可關）。 */
  showCountBadge?: boolean;
  /** 選項計數文字自訂（房型用成交筆數；未填用社區數）。 */
  optionCountText?: (option: FilterOption) => string;
}) {
  const [open, setOpen] = useState(false);
  const [optionQuery, setOptionQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    new Set(),
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionSearchRef = useRef<HTMLInputElement>(null);
  const activeSelected = options.filter((o) => selected.includes(o.value));
  /* 面板內搜尋（v1.12.30 使用者要求）：全選列空白處放搜尋框，
     輸入即時過濾選項（縣市／行政區／生活圈／建商共用此元件）；
     搜尋中全選只作用於顯示中的選項，關閉面板清掉搜尋字。 */
  const query = optionQuery.trim().toLowerCase();
  const visibleOptions = query
    ? options.filter((o) =>
        (o.searchText ?? o.label).toLowerCase().includes(query),
      )
    : options;
  const visibleValues = visibleOptions.map((o) => o.value);
  const visibleSelected = visibleOptions.filter((o) => selected.includes(o.value));
  const allChecked =
    visibleOptions.length > 0 && visibleSelected.length === visibleOptions.length;
  const someChecked = visibleSelected.length > 0 && !allChecked;
  const toggle = (v: string) =>
    onChange(
      selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v],
    );
  const buttonText = formatButtonText
    ? formatButtonText(activeSelected)
    : activeSelected.length === 0
      ? `全部${noun}（${allCount}）`
      : activeSelected.length === 1
        ? `${activeSelected[0]?.label ?? ""}（${activeSelected[0]?.count ?? 0}）`
        : `已選 ${activeSelected.length} 個${noun}`;
  const renderOption = (o: FilterOption) => (
    <label
      key={o.value}
      className={`flex cursor-pointer select-none items-center gap-2 rounded-xl px-2 text-sm hover:bg-transparent active:bg-transparent ${o.sublabel ? "min-h-11 py-1.5" : "h-10"}`}
    >
      <Checkbox
        label={`${noun} ${o.label}${o.sublabel ? `（${o.sublabel}）` : ""}（${optionCountText ? optionCountText(o) : `${o.count} 個社區`}）`}
        checked={selected.includes(o.value)}
        onToggle={() => toggle(o.value)}
      />
      {o.groupColor && (
        <span
          aria-hidden
          className="my-1 w-1 shrink-0 self-stretch rounded-full"
          style={{
            background: o.groupColor,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.16)",
          }}
        />
      )}
      {o.colorIndex != null && (
        <span
          aria-hidden
          className="export-badge h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: `var(--bldg-${o.colorIndex})` }}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{o.label}</span>
        {o.sublabel && (
          <span className="block text-xs leading-snug text-[var(--dim)]">
            {o.sublabel}
          </span>
        )}
      </span>
      <span className="tnum ml-auto shrink-0 text-xs text-[var(--dim)]">
        {optionCountText ? optionCountText(o) : `${o.count} 個`}
      </span>
    </label>
  );
  /* 分組（捷運路線）：標題列整組 checkbox＋色點＋組名＋已選／總數，
     可展開／收合個別選項；搜尋中一律展開顯示符合的選項，
     整組勾選作用於目前顯示的該組選項（搜路線名＝整線）。 */
  const optionGroups: { name: string; color?: string; options: FilterOption[] }[] =
    [];
  for (const o of visibleOptions) {
    const name = o.group ?? "";
    const last = optionGroups[optionGroups.length - 1];
    if (last && last.name === name) last.options.push(o);
    else optionGroups.push({ name, color: o.groupColor, options: [o] });
  }
  const grouped = visibleOptions.some((o) => o.group);
  return (
    <div className={`relative flex items-center gap-2 ${className}`}>
      <span
        className={`flex ${heightClass} w-9 shrink-0 items-center text-xs font-semibold text-[var(--dim)]`}
      >
        {noun}
      </span>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${ariaLabel}${activeSelected.length ? `，已選 ${activeSelected.length} 個${noun}` : (emptyAriaSuffix ?? `，目前全部${noun}`)}`}
        aria-expanded={open}
        onClick={() => { setOpen((o) => !o); setOptionQuery(""); }}
        className={`pressable flex ${heightClass} min-w-0 flex-1 items-center gap-1.5 rounded-full pl-3.5 pr-3 text-left text-sm font-semibold`}
        style={
          activeSelected.length > 0
            ? { background: "var(--accent)", color: "#fff" }
            : { background: surface, color: "var(--text)" }
        }
      >
        <span className="min-w-0 flex-1 truncate">{buttonText}</span>
        {showCountBadge && activeSelected.length > 1 && (
          <span
            aria-hidden
            className="tnum shrink-0 rounded-full bg-white/25 px-1.5 text-xs font-bold"
          >
            {activeSelected.length}
          </span>
        )}
        <span
          aria-hidden
          className="shrink-0 text-xs"
          style={{
            color:
              activeSelected.length > 0 ? "rgba(255,255,255,0.85)" : "var(--dim)",
          }}
        >
          <ChevronIcon dir={open ? "up" : "down"} />
        </span>
      </button>
      <FixedGlassPanel
        anchorRef={buttonRef}
        open={open}
        onClose={() => { setOpen(false); setOptionQuery(""); }}
        ariaLabel={`${noun}選項（可多選）`}
      >
            <div className="flex h-10 shrink-0 items-center gap-2 rounded-xl px-2 text-sm font-semibold">
              <label className="flex shrink-0 cursor-pointer select-none items-center gap-2 hover:bg-transparent active:bg-transparent">
                <Checkbox
                  label={`${noun}全選（${query ? `搜尋顯示中 ${visibleOptions.length} 個` : `目前範圍共 ${options.length} 個${noun}`}，已選 ${activeSelected.length} 個）`}
                  checked={allChecked ? true : someChecked ? "half" : false}
                  onToggle={() =>
                    onChange(
                      allChecked
                        ? selected.filter((x) => !visibleValues.includes(x))
                        : [...new Set([...selected, ...visibleValues])],
                    )
                  }
                />
                全選
              </label>
              <span className="relative min-w-0 flex-1">
                <input
                  ref={optionSearchRef}
                  type="text"
                  inputMode="search"
                  autoComplete="off"
                  value={optionQuery}
                  onChange={(e) => setOptionQuery(e.target.value)}
                  placeholder={searchPlaceholder ?? `搜尋${noun}`}
                  aria-label={`搜尋${noun}選項`}
                  className="h-8 w-full min-w-0 rounded-full bg-[var(--surface2)] pl-3 pr-10 text-sm font-normal text-[var(--text)] outline-none placeholder:text-[var(--dim)]"
                />
                {optionQuery && (
                  <SearchClearButton
                    onClear={() => setOptionQuery("")}
                    inputRef={optionSearchRef}
                  />
                )}
              </span>
              <span className="tnum shrink-0 text-xs font-medium text-[var(--dim)]">
                已選 {activeSelected.length}／{options.length} 個
              </span>
            </div>
            <div className="mx-2 shrink-0 border-t border-[var(--border)]" />
            {/* 選項清單自有捲動容器（v1.29.4 捲動隔離）：上方
                全選＋搜尋列與下方清除／完成固定不跟捲，清單
                捲到底不鏈到背景（overscroll contain＋背景鎖）。 */}
            <div
              data-floating-scroll=""
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
            {visibleOptions.length === 0 && (
              <p className="px-2 py-3 text-sm text-[var(--dim)]">
                找不到符合「{optionQuery.trim()}」的{noun}
              </p>
            )}
            {grouped
              ? optionGroups.map((g) => {
                  const groupSelected = g.options.filter((o) =>
                    selected.includes(o.value),
                  ).length;
                  const groupAll =
                    g.options.length > 0 &&
                    groupSelected === g.options.length;
                  const groupSome = groupSelected > 0 && !groupAll;
                  const collapsed = !query && collapsedGroups.has(g.name);
                  return (
                    <div key={g.name}>
                      <div className="flex min-h-11 items-center gap-2 rounded-xl px-2 py-1">
                        <label className="flex min-w-0 flex-1 cursor-pointer select-none items-center gap-2 hover:bg-transparent active:bg-transparent">
                          <Checkbox
                            label={`${g.name}整線選取（已選 ${groupSelected}／${g.options.length} ${groupCountUnit}）`}
                            checked={groupAll ? true : groupSome ? "half" : false}
                            onToggle={() =>
                              onChange(
                                groupAll
                                  ? selected.filter(
                                      (x) =>
                                        !g.options.some((o) => o.value === x),
                                    )
                                  : [
                                      ...new Set([
                                        ...selected,
                                        ...g.options.map((o) => o.value),
                                      ]),
                                    ],
                              )
                            }
                          />
                          {g.color && (
                            <span
                              aria-hidden
                              className="h-3.5 w-3.5 shrink-0 rounded-full"
                              style={{
                                background: g.color,
                                boxShadow:
                                  "inset 0 0 0 1px rgba(0,0,0,0.2)",
                              }}
                            />
                          )}
                          <span className="min-w-0 flex-1 truncate text-sm font-bold">
                            {g.name}
                          </span>
                          <span className="tnum shrink-0 text-xs font-medium text-[var(--dim)]">
                            已選 {groupSelected}／{g.options.length}{" "}
                            {groupCountUnit}
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-expanded={!collapsed}
                          aria-label={`${collapsed ? "展開" : "收合"}${g.name}車站`}
                          onClick={() =>
                            setCollapsedGroups((prev) => {
                              const next = new Set(prev);
                              if (next.has(g.name)) next.delete(g.name);
                              else next.add(g.name);
                              return next;
                            })
                          }
                          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-xs text-[var(--dim)]"
                        >
                          <ChevronIcon dir={collapsed ? "right" : "down"} />
                        </button>
                      </div>
                      {!collapsed && (
                        <div className="pl-4">
                          {g.options.map(renderOption)}
                        </div>
                      )}
                    </div>
                  );
                })
              : visibleOptions.map(renderOption)}
            </div>
            <div className="mt-1 flex shrink-0 gap-2 px-1 pb-1">
              <button
                type="button"
                aria-label={clearAriaLabel ?? `清除已選${noun}，顯示全部${noun}`}
                disabled={selected.length === 0}
                onClick={() => onChange([])}
                className="pressable h-9 flex-1 rounded-full bg-[var(--surface2)] text-sm font-medium disabled:opacity-40"
              >
                清除
              </button>
              <button
                type="button"
                aria-label={`完成${noun}多選`}
                onClick={() => { setOpen(false); setOptionQuery(""); }}
                className="pressable h-9 flex-1 rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
              >
                完成
              </button>
            </div>
      </FixedGlassPanel>
    </div>
  );
}

/* ---------- 首頁三頁共用搜尋＋篩選卡（v1.10.0 使用者要求統一） ----------
   社區列表／獲利率比較／房價比較上半部同一套畫面：同一張卡片容器
   （圓角、內距、與 tab 列間距一致）、搜尋框同高（h-11）同圓角同
   surface2 底色、同放大鏡 icon、placeholder 一律「搜尋」、清除
   按鈕同位置同大小；縣市／行政區／生活圈／建商／類型五列標籤同寬、
   多選按鈕同高（h-10）同樣式、已選數徽章與展開面板共用
   FilterMultiSelect 同一份。只統一畫面與互動，狀態不合併：
   三頁搜尋字串與篩選偏好各自獨立保存、切 tab 不互相覆寫。
   各頁獨有控制放 children（獲利率／房價的轉手・成交過濾、時間
   區間、社區選擇盒），新增社區等額外按鈕放
   trailingAction 與搜尋框同列、同高同語言。改一處三頁同步。 */
export interface HomeFilterSpec {
  noun: string;
  options: FilterOption[];
  selected: string[];
  allCount: number;
  onChange: (next: string[]) => void;
  ariaLabel: string;
  /** 按鈕文字／選項計數自訂（房價比較房型用成交筆數，其餘社區數）。 */
  formatButtonText?: (active: FilterOption[]) => string;
  optionCountText?: (option: FilterOption) => string;
}

/** 只看最愛切換（社區列表搜尋卡一份，置頂展開同卡）：
    星號＋文字＋最愛數，開啟橘黃底。 */
export function FavoritesOnlyToggle({
  favoritesOnly,
  favoritesCount,
  onToggle,
}: {
  favoritesOnly: boolean;
  favoritesCount: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={favoritesOnly}
      aria-label={`只看我的最愛，目前${favoritesOnly ? "已開啟" : "未開啟"}，共 ${favoritesCount} 個最愛社區`}
      onClick={onToggle}
      className="pressable flex h-10 shrink-0 items-center gap-1 rounded-full px-3.5 text-sm font-semibold"
      style={
        favoritesOnly
          ? { background: "#fdeeda", color: "#8a5a00" }
          : { background: "var(--surface2)", color: "var(--dim)" }
      }
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill={favoritesOnly ? "#f5a623" : "none"}
        stroke={favoritesOnly ? "#d98a00" : "currentColor"}
        strokeWidth={1.8}
        strokeLinejoin="round"
      >
        <path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7L8 13.5l-4.2-4 5.7-.7z" />
      </svg>
      只看最愛
      <span className="tnum text-xs font-bold">（{favoritesCount}）</span>
    </button>
  );
}

/** 搜尋列（搜尋卡一份，置頂展開同卡同一輸入框）：
    v1.35.0 搜尋框換跨工具共用 SearchInput（shared/SearchInput.tsx
    同步副本，iOS 定版：未聚焦淺灰膠囊、聚焦白底縮短、框外右側
    滑入圓形玻璃叉叉、點叉只清搜尋字並失焦、聚焦禁藍框元件內
    關閉）；placeholder 一律「搜尋」，右側 trailingAction 同列。 */
export function HomeSearchRow({
  query,
  onQueryChange,
  queryAriaLabel,
  inputRef,
  trailingAction,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  queryAriaLabel: string;
  inputRef: { current: HTMLInputElement | null };
  trailingAction?: ReactNode;
}) {
  return (
    /* 窄寬換行（v1.35.0 清除鈕加入後列表 tab 搜尋列有新增社區＋
       清除＋縮起三顆，手機寬搜尋框會被擠到只剩放大鏡）：搜尋框
       最小寬 150px 保證 placeholder 與輸入可見，放不下時清除／
       縮起落第二列靠右（清除鈕 ml-auto），其他 tab 一列放得下
       不換行、版面不變。 */
    <div className="flex flex-wrap items-center gap-2">
      {/* 最小寬放外包層：共用 SearchInput 外層 inline minWidth:0
          會蓋掉 className 的 min-w，包一層才真的保底 150px。 */}
      <div className="min-w-[150px] flex-1">
        <SearchInput
          label={queryAriaLabel}
          placeholder="搜尋"
          value={query}
          onChange={onQueryChange}
          inputRef={inputRef}
          className="w-full"
        />
      </div>
      {trailingAction}
    </div>
  );
}

/** 置頂搜尋卡縮起控制（v1.19.0 使用者要求置頂可縮上去不擋
    畫面；v1.19.1 展開直接用原本搜尋卡）：狀態由 Home 持有、
    四 tab 共用同一份（切 tab／重進維持上次選擇，存 session＋
    伺服器偏好），一個物件傳給三個 tab 元件再轉交
    HomeFilterCard，不逐 tab 複製邏輯。HomeFilterCard 回報生效
    篩選數，Home 據此在 tab 列同列右側顯示搜尋／篩選小膠囊
    （只要收合就出現，不看捲動位置：滑到最上面也維持收合、
    不自動展開，v1.19.5 使用者定版；tab 列動態縮寬讓位、
    不換行，照小工具設計置頂同列規則）。 */
export interface HomeFilterBarControl {
  /** 是否為目前顯示的 tab（v1.19.3 四 tab 保留掛載）：只有
      顯示中的卡回報置頂／篩選數與公布表頭避讓高度，隱藏的
      卡不搶膠囊狀態、不量測置頂。 */
  active: boolean;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onReport: (stuck: boolean, activeFilterCount: number) => void;
}

/* 三 tab memo 比較（v1.19.4 修切換背景 lag）：四頁保留掛載
   但舊版元件沒 memo，Home 任何重繪（切 tab、置頂回報、
   pending 回饋）都連帶重算全部已造訪頁的比較表／走勢圖／
   地圖清單，是切換卡頓主因。改 memo 隔離：props 全穩定
   （ordered／選項／還原值 useMemo、toast／onOpen／最愛
   useCallback），只有 filterBar 物件每切換換新身分，改比
   其 active／collapsed／回呼欄位，進出兩頁重繪、其餘跳過。 */
export function homeTabPropsEqual(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): boolean {
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(prev).length) return false;
  for (const k of keys) {
    if (k === "filterBar") {
      const a = prev[k] as HomeFilterBarControl;
      const b = next[k] as HomeFilterBarControl;
      if (
        a.active !== b.active ||
        a.collapsed !== b.collapsed ||
        a.onCollapsedChange !== b.onCollapsedChange ||
        a.onReport !== b.onReport
      )
        return false;
    } else if (!Object.is(prev[k], next[k])) {
      return false;
    }
  }
  return true;
}

/** 置頂搜尋卡「縮起」鈕：搜尋列右側、向上箭頭加文字、h-11
    與搜尋框同高同中心線，藍底深藍字在白卡上明顯；按下整卡
    縮起、tab 列旁留小膠囊，焦點移交小膠囊不遺失。 */
export function FilterCardCollapseButton({
  onCollapse,
}: {
  onCollapse: () => void;
}) {
  return (
    <button
      type="button"
      data-filter-collapse=""
      aria-label="縮起搜尋與篩選"
      onClick={() => {
        onCollapse();
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>("[data-filter-expand]")
            ?.focus({ preventScroll: true });
        });
      }}
      className="pressable flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold"
      style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m5 15 7-7 7 7" />
      </svg>
      縮起
    </button>
  );
}

/** 搜尋卡「清除」鈕（v1.35.0 使用者要求四 tab 最上方過濾區塊
    加清除按鈕）：搜尋列右側、縮起鈕左邊，h-11 與搜尋框同高；
    橘底深橘字與縮起藍底區分（使用者偏好橘／藍、不同功能各有
    重點色）。按下把該 tab 過濾區塊全部選項清回預設（搜尋、縣市／
    行政區／生活圈／建商／類型、狀態、時間、價格、門檻、社區
    勾選、車站、步行等各 tab 獨有項，由各 tab onClearAll 實作），
    其他 tab 不受影響；偏好經各 setter 同步 session＋伺服器。 */
export function FilterCardClearButton({
  ariaLabel,
  onClearAll,
}: {
  ariaLabel: string;
  onClearAll: () => void;
}) {
  return (
    <button
      type="button"
      data-filter-clear-all=""
      aria-label={ariaLabel}
      onClick={onClearAll}
      className="pressable ml-auto flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold"
      style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
      清除
    </button>
  );
}

export function HomeFilterCard({
  ariaLabel,
  query,
  onQueryChange,
  queryAriaLabel,
  filters,
  trailingAction,
  filterBar,
  onClearAll,
  clearAriaLabel,
  extraActiveFilterCount = 0,
  className = "",
  children,
}: {
  ariaLabel: string;
  query: string;
  onQueryChange: (v: string) => void;
  queryAriaLabel: string;
  filters: HomeFilterSpec[];
  trailingAction?: ReactNode;
  /** 置頂搜尋卡縮起控制（四 tab 共用同一份，見
   *  HomeFilterBarControl）：縮起時卡不顯示、tab 列旁小膠囊
   *  接手，篩選照常生效；展開就是這張卡固定在 tab 列下方。 */
  filterBar: HomeFilterBarControl;
  /** 清除鈕（v1.35.0）：把該 tab 過濾區塊全部選項清回預設，
   *  由各 tab 實作（只動自己那頁的狀態與偏好）。 */
  onClearAll: () => void;
  /** 清除鈕 aria：寫明該 tab 清除範圍與回預設結果。 */
  clearAriaLabel: string;
  /** 各 tab 獨有控制目前生效的篩選條件數：狀態分段非全部、
   *  時間區間非全部、只看最愛、車站未全選等逐項計，預設值
   *  本身有篩選效果也計（獲利率買入 2024 年後、捷運成交
   *  近 1 年），與搜尋字串＋篩選列已選數相加成小膠囊徽章
   *  數；社區勾選是選擇不是篩選，不計。 */
  extraActiveFilterCount?: number;
  className?: string;
  children?: ReactNode;
}) {
  /* 四 tab 共用搜尋卡（v1.19.13 使用者定版回到一開始沒
     收合前的頁面內容）：不另寫第二份緊湊控制，搜尋框與
     全部篩選就是這張卡；卡不置頂、不浮動、不限高、不
     卡內捲動，展開一律自然全高全部露出（含社區選擇／
     捷運站／步行時間），跟頁面一起捲，捲過去下方結果
     完整露出、不被卡擋住。搜尋列就是卡頂一般列，縮起
     鈕在搜尋列右側。
     縮起功能保留：收合／展開完全由使用者決定（v1.19.5），
     按縮起整卡收高至 0、tab 列旁留搜尋／篩選小膠囊，
     滑到最上面也維持收合、不自動展開；點小膠囊展開回
     同一張卡，在深處展開時捲回卡片位置讓全卡露出。
     同一 DOM 節點輸入焦點、面板開關、社區選擇展開都
     不重置。篩選面板一律 fixed 浮出（FixedGlassPanel／
     InfoPopover）不被裁切。凍結表頭停靠在 tab 列下方
     （--home-stuck-card-h 恆 0，卡不置頂不需避讓）。
     層級：內容＜tab 列 z-40＜篩選面板 z-80＜dialog
     z-85＜toast z-90；右側捲軸 z-55、回到頂部 z-60 維持。 */
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  /* 卡內容自然高度（inner 量測）：展開全高、縮起收至 0
     都以它為目標高，高度動畫才有起訖值。 */
  const [naturalH, setNaturalH] = useState<number | null>(null);
  /* 卡高動畫只在縮起／展開 FLIP 期間啟用，平常高度跟著
     內容即時變（社區選擇展開不被動畫拖慢）。 */
  const [heightAnimating, setHeightAnimating] = useState(false);
  const collapsed = filterBar.collapsed;
  const activeFilterCount =
    (query.trim() ? 1 : 0) +
    filters.reduce(
      (sum, f) =>
        sum +
        f.selected.filter((v) => f.options.some((o) => o.value === v)).length,
      0,
    ) +
    extraActiveFilterCount;
  const active = filterBar.active;
  const activeRef = useRef(active);
  activeRef.current = active;
  const reportFilter = filterBar.onReport;
  useEffect(() => {
    if (active) reportFilter(false, activeFilterCount);
  }, [active, reportFilter, activeFilterCount]);
  useEffect(
    () => () => {
      if (activeRef.current) reportFilter(false, 0);
    },
    [reportFilter],
  );
  /* 量測卡內容自然高度（inner 不受卡高收合影響，縮起中
     社區選擇展開等高度變化也量得到，展開直接長到正確
     全高）。 */
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const measure = () => {
      const h = inner.offsetHeight;
      setNaturalH((prev) =>
        prev != null && Math.abs(prev - h) < 0.5 ? prev : h,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);
  const visibleFilters = filters.filter((f) => f.options.length > 0);
  /* 卡高目標（v1.19.5 收合與捲動脫鉤、v1.19.13 全高）：
     只要收合就收至 0（滑到最上面也維持收合、不自動展開，
     原位不留空白），展開一律自然全高全部露出；量測未到
     前 auto。卡在文件流跟頁面一起捲，不置頂。 */
  const cardHeight = collapsed ? 0 : (naturalH ?? undefined);
  /* 收合／展開 FLIP 動畫（v1.19.12 修按縮起背景上滑卡頓）：
     量測根因——舊版卡高 height 360ms transition 是版面屬性，
     背景整頁（社區列表／比較表／走勢圖／地圖）每幀跟著
     重排＋重繪；同時 wrap margin-top、凍結表頭 top、卡片
     box-shadow 也逐幀 transition，ResizeObserver 再逐幀把
     卡高寫進 :root 的 --home-stuck-card-h，觸發全文件樣式
     重算。iOS 上每幀成本疊加就是背景上滑一頓一頓。
     改法保留同樣 360ms 動畫與外觀，但版面一次到位：
     React 直接套用最終卡高／margin（只重排一次），繪製前
     用 WAAPI 把視覺補回去——背景各區塊只做 transform
     translateY（合成器位移、不重排不重繪，地圖 canvas 與
     圖表 SVG 不逐幀重畫），卡片 height 動畫同步以負
     margin-bottom 抵銷、版面佔位恆等於最終高、不推擠
     背景，卡頂 margin 差以 transform 補。三者同 duration
     同 easing，卡底與背景頂全程貼合。動畫中再按展開／
     縮起，先量目前視覺高與位移再反向，不跳位。減少動態
     直接切換不動畫。 */
  const flipAnimsRef = useRef<Animation[]>([]);
  const flipTokenRef = useRef(0);
  const prevCollapsedRef = useRef(collapsed);
  const prevCardHRef = useRef<number | null>(null);
  const prevWrapMarginRef = useRef(0);
  const firstHeightEffectRef = useRef(true);
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    const finalH = cardHeight ?? card?.offsetHeight ?? 0;
    const finalMargin = wrap
      ? parseFloat(getComputedStyle(wrap).marginTop) || 0
      : 0;
    const collapsedChanged = prevCollapsedRef.current !== collapsed;
    prevCollapsedRef.current = collapsed;
    if (firstHeightEffectRef.current) {
      firstHeightEffectRef.current = false;
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    if (!collapsedChanged) {
      /* 非收合變化（社區選擇展開改自然高）：卡高即時跟著
         內容、不動畫；只更新定版值供下次收合／展開 FLIP
         起始值。FLIP 進行中不搶。 */
      if (flipAnimsRef.current.length === 0) {
        prevCardHRef.current = finalH;
        prevWrapMarginRef.current = finalMargin;
      }
      return;
    }
    /* 深處點小膠囊展開（v1.19.13 卡在文件流）：卡頂不在
       畫面內時不做 FLIP，直接捲回卡片位置（tab 列下方）
       讓全卡露出，不然展開在畫面上方看不到、背景被推走
       很怪。卡頂已在畫面內照常 FLIP 長回。 */
    if (!collapsed && activeRef.current && wrap) {
      const safe =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--twsa-safe-area-inset-top",
          ),
        ) || 0;
      const threshold = safe + 64;
      const wrapTop = wrap.getBoundingClientRect().top;
      if (wrapTop < threshold - 4 || wrapTop > window.innerHeight - 80) {
        const scroller = pageScroller();
        if (scroller) {
          scroller.scrollTo({
            top: scroller.scrollTop + wrapTop - threshold,
            behavior: window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches
              ? "auto"
              : "smooth",
          });
        }
        prevCardHRef.current = finalH;
        prevWrapMarginRef.current = finalMargin;
        return;
      }
    }
    if (
      !activeRef.current ||
      !wrap ||
      !card ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    /* 起始視覺狀態：動畫中反向先量目前值，否則用上次定版值。 */
    const running = flipAnimsRef.current.length > 0;
    const translateYOf = (el: HTMLElement): number => {
      const m = getComputedStyle(el).transform.match(
        /matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([\d.-]+)\)/,
      );
      return m ? parseFloat(m[1] ?? "0") || 0 : 0;
    };
    const startH = running
      ? card.offsetHeight
      : (prevCardHRef.current ?? finalH);
    const startMargin = running
      ? finalMargin + translateYOf(card)
      : prevWrapMarginRef.current;
    const startOffset = startH + startMargin - (finalH + finalMargin);
    if (Math.abs(startOffset) < 1 && Math.abs(startH - finalH) < 1) {
      prevCardHRef.current = finalH;
      prevWrapMarginRef.current = finalMargin;
      return;
    }
    /* 背景區塊：卡的後續兄弟一路往上收到 tab 面板為止，
       再加面板容器後方的區塊；隱藏面板、滑移中的舊頁
       （自有 transform 動畫）、fixed 浮層不碰。 */
    const background: HTMLElement[] = [];
    const collect = (from: HTMLElement | null) => {
      let sib = from?.nextElementSibling as HTMLElement | null;
      while (sib) {
        if (
          !sib.hidden &&
          !sib.classList.contains("home-tab-panel") &&
          getComputedStyle(sib).position !== "fixed"
        )
          background.push(sib);
        sib = sib.nextElementSibling as HTMLElement | null;
      }
    };
    let node: HTMLElement | null = wrap;
    while (node && !node.classList.contains("home-tab-panel")) {
      collect(node);
      node = node.parentElement;
    }
    collect(node?.parentElement ?? null);
    const token = ++flipTokenRef.current;
    flipAnimsRef.current.forEach((a) => a.cancel());
    document.documentElement.classList.add("home-filter-flipping");
    setHeightAnimating(true);
    const timing: KeyframeAnimationOptions = {
      duration: 360,
      easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
      fill: "forwards",
    };
    const anims: Animation[] = [
      card.animate(
        [
          {
            height: `${startH}px`,
            marginBottom: `${finalH - startH}px`,
            transform: `translateY(${startMargin - finalMargin}px)`,
          },
          {
            height: `${finalH}px`,
            marginBottom: "0px",
            transform: "translateY(0px)",
          },
        ],
        timing,
      ),
    ];
    for (const el of background) {
      el.style.willChange = "transform";
      anims.push(
        el.animate(
          [
            { transform: `translateY(${startOffset}px)` },
            { transform: "translateY(0px)" },
          ],
          timing,
        ),
      );
    }
    flipAnimsRef.current = anims;
    prevCardHRef.current = finalH;
    prevWrapMarginRef.current = finalMargin;
    const t = window.setTimeout(() => {
      if (flipTokenRef.current !== token) return;
      anims.forEach((a) => a.cancel());
      background.forEach((el) => {
        el.style.willChange = "";
      });
      document.documentElement.classList.remove("home-filter-flipping");
      flipAnimsRef.current = [];
      setHeightAnimating(false);
    }, 400);
    return () => window.clearTimeout(t);
  }, [collapsed, cardHeight]);
  /* 卸載清掉 FLIP 殘留（html class 與動畫），不留給下一頁。 */
  useEffect(
    () => () => {
      flipAnimsRef.current.forEach((a) => a.cancel());
      flipAnimsRef.current = [];
      document.documentElement.classList.remove("home-filter-flipping");
    },
    [],
  );
  /* 卡不置頂（v1.19.13），凍結表頭停靠在 tab 列下方、
     不需避讓卡高：--home-stuck-card-h 恆寫 0（舊版置頂
     卡公布的可見高清掉，避免表頭停在畫面下方）。 */
  useLayoutEffect(() => {
    if (!active) return;
    document.documentElement.style.setProperty("--home-stuck-card-h", "0px");
  }, [active]);
  useEffect(
    () => () => {
      if (activeRef.current)
        document.documentElement.style.removeProperty("--home-stuck-card-h");
    },
    [],
  );
  return (
    <div
      ref={wrapRef}
      className={`home-filter-wrap ${className}`}
      style={collapsed ? { marginTop: 0 } : undefined}
    >
      <section
        ref={cardRef}
        aria-label={ariaLabel}
        aria-hidden={collapsed || undefined}
        inert={collapsed}
        className={`home-filter-card rounded-2xl bg-[var(--surface)] ${
          heightAnimating ? "is-height-animating" : ""
        } ${collapsed ? "is-hidden" : ""} ${
          collapsed || heightAnimating ? "overflow-hidden" : ""
        }`}
        style={cardHeight != null ? { height: cardHeight } : undefined}
      >
        {/* v1.19.4 使用者指定不要淡入淡出：搜尋卡出現／收起
            只留高度平順過渡，內層不淡入、不位移。 */}
        <div ref={innerRef} className="home-filter-inner px-4 pb-4">
        {/* 搜尋列就是卡頂一般列（v1.19.13 回到頁面內容）：
            不置頂不浮動，跟卡一起捲；上距由
            .home-filter-search-bar 的 padding 提供，與舊
            py-4 同高，版面不跳。縮起鈕在列右側。 */}
        <div className="home-filter-search-bar">
          <HomeSearchRow
            query={query}
            onQueryChange={onQueryChange}
            queryAriaLabel={queryAriaLabel}
            inputRef={inputRef}
            trailingAction={
              <>
                {trailingAction}
                <FilterCardClearButton
                  ariaLabel={clearAriaLabel}
                  onClearAll={onClearAll}
                />
                <FilterCardCollapseButton
                  onCollapse={() => filterBar.onCollapsedChange(true)}
                />
              </>
            }
          />
        </div>
        {visibleFilters.map((f) => (
          <FilterMultiSelect
            key={f.noun}
            noun={f.noun}
            options={f.options}
            selected={f.selected}
            allCount={f.allCount}
            onChange={f.onChange}
            ariaLabel={f.ariaLabel}
            formatButtonText={f.formatButtonText}
            optionCountText={f.optionCountText}
            surface="var(--surface2)"
            heightClass="h-10"
            className="mt-2.5"
          />
        ))}
        {children}
        </div>
      </section>
    </div>
  );
}

