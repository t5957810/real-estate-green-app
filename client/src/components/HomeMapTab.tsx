/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { median } from "../lib/format";
import { readViewState, updateViewState } from "../lib/prefs";
import { aliasValues, classifyPriceTx, compareSellWindowLabel, normalizeCompareSellWindow, normalizeWalkSort, sellWindowBoundsMs, walkLayersFor } from "../lib/tx";
import { LIVING_AMENITY_CONFIGS } from "../life-circle-data";
import { WALK_COMMUNITIES, WALK_GENERATED_AT, WALK_METHOD, WALK_STATIONS, type WalkCommunity, type WalkMinutes } from "../mrt-walk-data";
import { MultiSortPanel } from "../shared/MultiSortPanel";
import { type CompareSellWindow, type HomeData, type HomeProject, type OpenCellTarget, type ProjInfo, type Tx, type WalkMinutesSelection, type WalkSortKey, type WalkSortRule } from "../types";
import { InfoBlock, PropertyTypeTag, knownPropertyType } from "./BasicInfo";
import { CommunitySelectionBox, CommunitySelectionRow, SellWindowRow, lifeCircleTagFor, useRestoredState } from "./CompareShared";
import { FilterMultiSelect, type FilterOption, type HomeFilterBarControl, HomeFilterCard, builderLabel, builderOptionsFor, districtOptionsFor, homeTabPropsEqual, lifeCircleValueOf, matchesBuilder, matchesCity, matchesDistrict, matchesLifeCircle, matchesType, normalizeMultiSelection, typeOptionsFor } from "./HomeFilter";
import { InfoPopover } from "./InfoPopover";
import { LivingAmenityAnalysis } from "./LivingAmenity";
import { PaginationBar, usePaginationAnchor } from "./PaginationBar";
import { type SortOptionDef } from "./TxList";
import { DEFAULT_STATION_IDS, EXIT_MARKER, MAP_ZOOM_DEFAULT, MAP_ZOOM_MAX, MAP_ZOOM_MIN, StaticWalkMap, WALK_LABEL_HEIGHT, WALK_LAYER_STYLE, WALK_LAYER_STYLE_DARK, type WalkNearest, type WalkPrice, type WalkPriceMode, type WalkPriceStat, escapeHtmlText, exitLabelObstacles, exitLabelOffset, placeWalkLabels, walkDistanceM, walkFitView, walkLabelWidth, walkLineStyleLabel, walkPriceLabel, walkPriceValue, walkTierStyle } from "./WalkMap";
import { MapViewer } from "@hatch/space-sdk/map";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/** 捷運地圖勾選社區 slug 陣列（與兩比較頁分開記，獨立偏好；
 *  未存過預設全選涵蓋地區社區，空陣列＝全部取消、合法狀態）。 */
export const HOME_MAP_SELECTION_KEY = "home-mrt-map-selection";

/** 捷運地圖社區選擇收合盒展開狀態（boolean，獨立偏好，預設收合）。 */
export const HOME_MAP_SELECTION_OPEN_KEY = "home-mrt-map-selection-open";

/** 一次性回填標記：補步行資料前已存勾選清單者，首次進
 *  捷運地圖自動補勾並寫標記，之後手動取消不加回。 */
export const HOME_MAP_WALK_BACKFILL_KEY = "home-mrt-map-walk-backfill-v122";

/** 捷運地圖篩選偏好（與其他三 tab 分開記，空陣列＝全部）。 */
export const HOME_MAP_QUERY_KEY = "home-mrt-map-query";

export const HOME_MAP_CITY_KEY = "home-mrt-map-city";

export const HOME_MAP_DISTRICT_KEY = "home-mrt-map-district-filter";

export const HOME_MAP_LIFE_CIRCLE_KEY = "home-mrt-map-life-circle-filter";

export const HOME_MAP_BUILDER_KEY = "home-mrt-map-builder-filter";

export const HOME_MAP_TYPE_KEY = "home-mrt-map-type-filter";

/** 捷運站多選已選車站 id 陣列（空陣列＝全部取消，合法狀態）。 */
export const HOME_MAP_STATIONS_KEY = "home-mrt-map-stations";

/** 捷運地圖成交時間區間（單價／總價範圍用，預設近1年，獨立偏好）。 */
export const HOME_MAP_WINDOW_KEY = "home-mrt-map-window";

/** 捷運地圖金額顯示模式 unit／total（預設單價，獨立偏好）。 */
export const HOME_MAP_PRICE_MODE_KEY = "home-mrt-map-price-mode";

/** 社區步行清單排序條件陣列與每頁筆數（v1.16.7 長清單分頁，
 *  獨立偏好；預設步行分鐘近到遠、每頁 10 筆）。 */
export const HOME_MAP_WALK_SORT_KEY = "home-mrt-map-walk-sort";

export const HOME_MAP_WALK_PER_PAGE_KEY = "home-mrt-map-walk-per-page";

/** 生活機能分析搜尋／排序／每頁筆數（v1.23.0 template，實際
 *  key 再加 -<config.id>，各試算設定分開記）。 */
export const HOME_MAP_LIFE_QUERY_KEY = "home-mrt-map-life-query";

export const HOME_MAP_LIFE_SORT_KEY = "home-mrt-map-life-sort";

export const HOME_MAP_LIFE_PER_PAGE_KEY = "home-mrt-map-life-per-page";

/** 捷運地圖步行分鐘 5／10／15／全部 "all"（獨立偏好，與其他選擇同樣記住）。 */
export const HOME_MAP_MINUTES_KEY = "home-mrt-map-minutes";

/** 捷運地圖縮放倍率與中心位置（重置位置清除，獨立偏好）。 */
export const HOME_MAP_ZOOM_KEY = "home-mrt-map-zoom";

export const HOME_MAP_CENTER_KEY = "home-mrt-map-center";

/** 示意備援圖視角 {k,tx,ty}（獨立偏好）。 */
export const HOME_MAP_STATIC_VIEW_KEY = "home-mrt-map-static-view";

/* ---------- 捷運站選取（與縣市／行政區／生活圈同一多選面板） ----------
   資料驅動：車站全部來自 WALK_STATIONS，新增車站／路線自動出現。
   按鈕顯示已選站數，整線全選摘要為路線名；面板可搜尋站名／
   路線／行政區，依路線分組：標題列路線色點＋路線名＋已選／
   總站數＋整線 checkbox（勾選選整線、取消取消整線、部分選取
   半選），分組可展開／收合看個別車站 checkbox，全選／清除／
   完成與其他篩選同一套；站數變多面板限高捲動，不用膠囊硬擠。
   路線色（官方色）只作輔助，路線名／站名文字同時顯示。
   全部取消勾選是合法狀態：地圖不顯示範圍並提示至少選一站。 */
export function StationPicker({
  enabled,
  onChange,
  walkCommunities,
}: {
  enabled: string[];
  onChange: (next: string[]) => void;
  /** 全部步行社區（靜態＋伺服器自動計算），站別計數即時推導。 */
  walkCommunities: WalkCommunity[];
}) {
  const options = useMemo<FilterOption[]>(
    () =>
      WALK_STATIONS.map((st) => ({
        value: st.id,
        label: st.name,
        count: walkCommunities.filter((c) => c.walk[st.id] != null).length,
        group: st.line,
        groupColor: st.lineColor,
        sublabel: `${st.line}・${st.city}${st.district}・${walkLineStyleLabel(st.lineStyle)}`,
        searchText: `${st.name} ${st.shortName} ${st.line} ${st.city} ${st.district}`,
      })),
    [walkCommunities],
  );
  /* 按鈕摘要：已選站數＋名稱；某條線全部站都選了就摘要為
     路線名（例如「淡水信義線」），部分選取列站名。 */
  const formatButtonText = (active: FilterOption[]) => {
    if (active.length === 0) return "尚未選捷運站（0 站）";
    const activeIds = new Set(active.map((o) => o.value));
    const tokens: string[] = [];
    const seenLines = new Set<string>();
    for (const st of WALK_STATIONS) {
      if (seenLines.has(st.line)) continue;
      seenLines.add(st.line);
      const lineStations = WALK_STATIONS.filter((s) => s.line === st.line);
      if (lineStations.every((s) => activeIds.has(s.id)))
        tokens.push(st.line);
      else
        tokens.push(
          ...lineStations
            .filter((s) => activeIds.has(s.id))
            .map((s) => s.name),
        );
    }
    // 三條路線同選時按鈕寬不夠加前綴，只列路線／站名不截斷。
    return tokens.length >= 3
      ? tokens.join("、")
      : `已選 ${active.length} 站：${tokens.join("、")}`;
  };
  return (
    <FilterMultiSelect
      noun="捷運站"
      options={options}
      selected={enabled}
      allCount={WALK_STATIONS.length}
      onChange={onChange}
      ariaLabel="選擇顯示的捷運站（可多選，依路線分組）"
      surface="var(--surface2)"
      heightClass="h-10"
      className="mt-3"
      formatButtonText={formatButtonText}
      emptyAriaSuffix="，尚未選任何捷運站"
      clearAriaLabel="清除已選捷運站（全部取消勾選）"
      searchPlaceholder="搜尋站名／路線"
      groupCountUnit="站"
      showCountBadge={false}
    />
  );
}

/** 步行時間分段（搜尋卡一份，置頂展開同卡；v1.19.8 使用者
 *  要求加 label 說明是步行時間、每項旁寫估算距離；v1.21.0
 *  使用者要求加「全部」：5／10／15 分鐘三種範圍同時顯示
 *  在地圖上）：label 一列在上（右側小字說明全部＝三範圍
 *  同時顯示），下方四顆膠囊吃滿整寬（全部／5／10／15，
 *  手機寬每顆約 80px，「15分鐘・30個」與「約 1,200 公尺」
 *  不截斷不貼邊）。單選膠囊分級色底（深橘／藍／淺黃，
 *  明度拉開）；全部膠囊深底白字＋深橘／藍／淺黃三色點，
 *  一眼看出是三範圍一起。計數：單選為該分鐘內社區數
 *  （累計），全部為地圖顯示社區總數，不重複計算。 */
export function WalkMinutesSegmented({
  minutes,
  counts,
  onChange,
}: {
  minutes: WalkMinutesSelection;
  counts: { within5: number; within10: number; within15: number; total: number };
  onChange: (m: WalkMinutesSelection) => void;
}) {
  const options: {
    value: WalkMinutesSelection;
    top: string;
    bottom: string;
    aria: string;
    activeStyle: CSSProperties;
  }[] = [
    {
      value: "all",
      top: `全部 ${counts.total}個`,
      bottom: "三範圍",
      aria: `全部步行範圍，5、10、15 分鐘三種同時顯示（深橘 5 分鐘、藍 10 分鐘、淺黃 15 分鐘），共 ${counts.total} 個社區`,
      activeStyle: { background: "var(--text)", color: "var(--bg)" },
    },
    ...([5, 10, 15] as WalkMinutes[]).map((m) => {
      const n =
        m === 5 ? counts.within5 : m === 10 ? counts.within10 : counts.within15;
      const meters = (m * 80).toLocaleString("zh-TW");
      const style = WALK_LAYER_STYLE[m];
      return {
        value: m as WalkMinutesSelection,
        top: `${m}分鐘 ${n}個`,
        bottom: `約${meters}公尺`,
        aria: `步行 ${m} 分鐘（約 ${meters} 公尺）範圍，${n} 個社區`,
        activeStyle: { background: style.chipBg, color: style.chipText },
      };
    }),
  ];
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--dim)]">步行時間</span>
        <span className="text-[11px] text-[var(--dim)]">
          全部＝5／10／15 分鐘三範圍同時顯示
        </span>
      </div>
      <div
        className="mt-1.5 flex min-w-0 rounded-full bg-[var(--surface2)] p-1"
        role="tablist"
        aria-label="選擇步行時間"
      >
        {options.map((o) => {
          const active = o.value === minutes;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable tnum flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center whitespace-nowrap rounded-full px-1 py-1 leading-tight"
              style={active ? o.activeStyle : { color: "var(--dim)" }}
            >
              <span className="text-xs font-semibold">{o.top}</span>
              <span className="flex items-center gap-1 text-[11px] font-medium opacity-90">
                {o.value === "all" && (
                  <span aria-hidden className="flex shrink-0 gap-[3px]">
                    {([5, 10, 15] as WalkMinutes[]).map((m) => (
                      <span
                        key={m}
                        className="inline-block h-[7px] w-[7px] rounded-full"
                        style={{
                          background: WALK_LAYER_STYLE[m].chipBg,
                          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.22)",
                        }}
                      />
                    ))}
                  </span>
                )}
                {o.bottom}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 顯示金額分段（搜尋卡一份，置頂展開同卡）：單價／總價切換。 */
export function PriceModeSegmented({
  priceMode,
  onChange,
}: {
  priceMode: WalkPriceMode;
  onChange: (m: WalkPriceMode) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-10 w-14 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--dim)]">
        顯示金額
      </span>
      <div
        className="flex flex-1 rounded-full bg-[var(--surface2)] p-1"
        role="group"
        aria-label="地圖標籤與清單顯示單價或總價範圍"
      >
        {(
          [
            { value: "unit", label: "單價", aria: "顯示單價範圍（萬/坪）" },
            { value: "total", label: "總價", aria: "顯示總價範圍（萬）" },
          ] as const
        ).map((o) => {
          const active = priceMode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              aria-label={o.aria}
              onClick={() => onChange(o.value)}
              className="pressable h-9 flex-1 whitespace-nowrap rounded-full text-sm font-semibold"
              style={
                active
                  ? { background: "var(--accent)", color: "#fff" }
                  : { color: "var(--dim)" }
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 生活機能分析 template（v1.23.0 清單版、v1.24.0 單一版） ----------
   可重用 template 元件 LivingAmenityAnalysis 兩種模式：
   清單版（捷運地圖底部）輸入一份 LivingAmenityConfig
   （life-circle-data.ts）即可套用，含標題／副標、觸發
   車站群組 stationIds、地區標籤、試算日期與來源、限制
   說明、分類設定（分類名／重點色／順序）與社區資料；
   單一版（社區詳細頁基本資料下方，mode="single"）依 slug
   查 LIVING_AMENITY_BY_SLUG 顯示該社區 13 項明細，不限定
   有捷運（第 13 項「車站」含捷運／台鐵／高鐵），無試算
   資料顯示待試算。分類設定／ⓘ 三段說明／分鐘分級／
   明細列／達標標籤／平均最慢推導兩模式共用一份，不複製；
   平均最近分鐘、最慢項目、15 分／5 分達標數與摘要統計
   一律由資料推導，不寫死數字。之後其他車站群組或地區
   有試算，只加一份資料設定，不改元件邏輯。搜尋框
   （HomeSearchRow）／多條件排序（MultiSortPanel 共用副本）／分頁
   （Pagination＋usePaginationAnchor）／ⓘ（InfoPopover）
   全沿用既有共用元件；點列浮動 dialog 可拖曳、點外／Esc
   關閉、背後不變灰。搜尋／排序／每頁筆數存 session＋伺服器
   偏好（key 依 config.id 分開），頁碼存 session。 */

export const HomeMapTab = memo(function HomeMapTab({
  ordered,
  cityOptions,
  lifeCircleColorIndex,
  savedCity,
  savedDistrict,
  savedLifeCircle,
  savedBuilder,
  savedType,
  savedQuery,
  savedStations,
  savedWindow,
  savedPriceMode,
  savedWalkSort,
  savedWalkPerPage,
  savedMinutes,
  savedZoom,
  savedCenter,
  savedStaticView,
  savedSelection,
  savedSelectionOpen,
  savedWalkBackfill,
  savedPrefs,
  favorites,
  onToggleFavorite,
  filterBar,
  toast,
  onOpen,
}: {
  ordered: HomeProject[];
  cityOptions: FilterOption[];
  lifeCircleColorIndex: Map<string, number>;
  savedCity: string[] | null;
  savedDistrict: string[] | null;
  savedLifeCircle: string[] | null;
  savedBuilder: string[] | null;
  savedType: string[] | null;
  savedQuery: string | null;
  savedStations: string[] | null;
  savedWindow: CompareSellWindow | null;
  savedPriceMode: WalkPriceMode | null;
  savedWalkSort: WalkSortRule[] | null;
  savedWalkPerPage: number | null;
  savedMinutes: WalkMinutesSelection | null;
  savedZoom: number | null;
  savedCenter: { lat: number; lng: number } | null;
  savedStaticView: { k: number; tx: number; ty: number } | null;
  /** 社區選擇勾選還原值；null＝未存過或資料未載入（預設全選）。 */
  savedSelection: string[] | null;
  /** 社區選擇盒子展開狀態還原值；null＝未存過（預設收合）。 */
  savedSelectionOpen: boolean | null;
  /** v1.22.0 中和／永和 25 案勾選一次性回填是否已做。 */
  savedWalkBackfill: boolean | null;
  /** 伺服器偏好全表（生活機能分析 template 依 config.id 取值）。 */
  savedPrefs: Record<string, unknown> | null;
  /** 我的最愛 slug 陣列（Home 持有，與社區列表／兩比較頁同一份）。 */
  favorites: string[];
  onToggleFavorite: (slug: string) => void;
  /** 置頂搜尋卡縮起控制（Home 持有、四 tab 共用，轉交 HomeFilterCard）。 */
  filterBar: HomeFilterBarControl;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
}) {
  const queryClient = useQueryClient();
  const saveMapPref = useCallback(
    (key: string, value: unknown, errorText: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
      );
      void api.setPreference({ key, value }).catch(() => {
        toast("error", errorText);
      });
    },
    [queryClient, toast],
  );
  /* 步行社區合併清單（v1.22.0）：靜態逐筆查證清單
     WALK_COMMUNITIES ＋伺服器匯入時自動計算存 data.mrtWalk
     的社區（importData computeMrtWalk，新增社區在車站範圍
     內自動補步行資料，不再靠人工補靜態清單；同 slug 靜態
     查證值優先）。伺服器值形狀逐欄驗證，無效值略過不猜。 */
  const walkCommunities = useMemo<WalkCommunity[]>(() => {
    const bySlug = new Map(WALK_COMMUNITIES.map((c) => [c.slug, c]));
    const stationIds = new Set(WALK_STATIONS.map((st) => st.id));
    for (const p of ordered) {
      if (bySlug.has(p.slug)) continue;
      const raw = (p.data as Record<string, unknown>)["mrtWalk"];
      if (!raw || typeof raw !== "object") continue;
      const m = raw as Record<string, unknown>;
      const lat = m["lat"];
      const lng = m["lng"];
      const walkRaw = m["walk"];
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !walkRaw ||
        typeof walkRaw !== "object"
      )
        continue;
      const walk: WalkCommunity["walk"] = {};
      for (const [stationId, v] of Object.entries(
        walkRaw as Record<string, unknown>,
      )) {
        if (!stationIds.has(stationId) || !v || typeof v !== "object")
          continue;
        const w = v as Record<string, unknown>;
        if (
          typeof w["minutes"] === "number" &&
          typeof w["distanceM"] === "number" &&
          typeof w["exit"] === "number"
        )
          walk[stationId] = {
            minutes: w["minutes"],
            distanceM: w["distanceM"],
            exit: w["exit"],
          };
      }
      if (Object.keys(walk).length === 0) continue;
      bySlug.set(p.slug, {
        slug: p.slug,
        name: p.name,
        address:
          typeof m["address"] === "string" ? m["address"] : "",
        propertyType: knownPropertyType(
          (p.data as unknown as ProjInfo).propertyType,
        ),
        lat,
        lng,
        walk,
      });
    }
    return [...bySlug.values()];
  }, [ordered]);
  const walkSlugSet = useMemo(
    () => new Set(walkCommunities.map((c) => c.slug)),
    [walkCommunities],
  );
  /* 捷運地圖母體（v1.22.0 修永和區被排除）：車站所在地區
     （縣市＋行政區，由 WALK_STATIONS 推導，目前台北市北投區
     ＋新北市中和區）的社區，或已有任一車站步行資料的社區
     （永安市場站在中和區、永和區社區步行可達也進母體；
     之後新增社區伺服器自動算出步行即自動進母體，不看行政
     區邊界）。縣市／行政區／生活圈／建商／類型選項與計數
     只算母體，沒有捷運的縣市（新竹縣／新竹市等）不出現；
     車站所在縣市／行政區即使目前 0 個社區也列入選項。
     其他三 tab 篩選不受影響。 */
  const coveredOrdered = useMemo(() => {
    const covered = new Set(
      WALK_STATIONS.map((st) => `${st.city}|${st.district}`),
    );
    return ordered.filter(
      (p) =>
        covered.has(`${p.city.trim()}|${p.district.trim()}`) ||
        walkSlugSet.has(p.slug),
    );
  }, [ordered, walkSlugSet]);
  const mapCityOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of coveredOrdered) {
      const city = p.city.trim();
      if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
    }
    // 車站所在縣市即使 0 個社區也列入（計數 0），色點挑未用色。
    for (const st of WALK_STATIONS)
      if (!counts.has(st.city)) counts.set(st.city, 0);
    const usedColors = new Set<number>();
    return [...counts.entries()].map(([city, count]) => {
      let colorIndex =
        cityOptions.find((o) => o.value === city)?.colorIndex;
      if (colorIndex == null || usedColors.has(colorIndex)) {
        colorIndex = 0;
        while (usedColors.has(colorIndex)) colorIndex += 1;
      }
      usedColors.add(colorIndex);
      return { value: city, label: city, count, colorIndex };
    });
  }, [coveredOrdered, cityOptions]);
  /* 捷運站多選：預設只勾第一站周邊站群（DEFAULT_STATION_IDS，
     北投＋新北投；永安市場站遠站不預設同看），選取狀態存
     session＋伺服器偏好；全部取消是合法狀態（地圖不顯示範圍
     並提示至少選一站），不自動跳回預設。已存 id 對照目前車站
     資料驗證，新增車站自動列入多選面板、已存偏好不被覆蓋。 */
  const knownStationIds = new Set(WALK_STATIONS.map((st) => st.id));
  const sessionStations = readViewState().homeMapStations;
  const savedValidStations =
    savedStations == null
      ? null
      : savedStations.filter((id) => knownStationIds.has(id));
  const [enabledStations, setEnabledStationsState] =
    useRestoredState<string[]>(
      sessionStations != null
        ? [...new Set(sessionStations.filter((id) => knownStationIds.has(id)))]
        : savedValidStations != null &&
            (savedValidStations.length > 0 || savedStations?.length === 0)
          ? [...new Set(savedValidStations)]
          : [...DEFAULT_STATION_IDS],
      savedValidStations != null &&
        (savedValidStations.length > 0 || savedStations?.length === 0)
        ? [...new Set(savedValidStations)]
        : null,
      sessionStations != null,
    );
  /* 步行分鐘 5／10／15／全部（v1.21.0）：與其他偏好同樣存
     session＋伺服器，重進 App／切 tab 回來還原。 */
  const [minutes, setMinutesState] = useRestoredState<WalkMinutesSelection>(
    readViewState().homeMapMinutes ?? savedMinutes ?? 10,
    savedMinutes,
    readViewState().homeMapMinutes != null,
  );
  /* 社區步行清單排序＋分頁（v1.16.7，使用者指出清單太長沒照
     Skill 長清單規則）：搜尋／過濾在上方共用篩選卡（套用到
     地圖標籤與清單），清單本身補多條件排序（MultiSortPanel 共用
     template，空條件＝預設步行分鐘近到遠）與分頁（Pagination
     共用 template，預設每頁 10 筆、可選 10／30／50／全部，
     分頁區與清單同卡片）。排序條件與每頁筆數存 session＋
     伺服器偏好；頁碼存 session 重載還原。搜尋、過濾、車站、
     排序、每頁筆數改變一律回第 1 頁（resetWalkPage，呼叫點在
     各 setter）；金額日期／單價總價切換只在排序含金額／筆數
     條件時回第 1 頁（順序會變），否則保留目前頁。 */
  const [walkSort, setWalkSortState] = useRestoredState<WalkSortRule[]>(
    normalizeWalkSort(readViewState().mapWalkSort) ?? savedWalkSort ?? [],
    savedWalkSort,
    readViewState().mapWalkSort != null,
  );
  const sessionWalkPerPage = readViewState().mapWalkPerPage;
  const [walkPerPage, setWalkPerPageState] = useRestoredState<number>(
    sessionWalkPerPage === 10 ||
      sessionWalkPerPage === 30 ||
      sessionWalkPerPage === 50 ||
      sessionWalkPerPage === 0
      ? sessionWalkPerPage
      : (savedWalkPerPage ?? 10),
    savedWalkPerPage,
    sessionWalkPerPage != null,
  );
  const [walkPage, setWalkPageState] = useState<number>(() => {
    const saved = readViewState().mapWalkPage;
    return typeof saved === "number" && saved >= 1 ? Math.floor(saved) : 1;
  });
  const setWalkPage = useCallback((p: number) => {
    setWalkPageState(p);
    updateViewState({ mapWalkPage: p });
  }, []);
  const resetWalkPage = useCallback(() => setWalkPage(1), [setWalkPage]);
  const applyWalkSort = (rules: WalkSortRule[]) => {
    setWalkSortState(rules);
    updateViewState({ mapWalkSort: rules });
    saveMapPref(
      HOME_MAP_WALK_SORT_KEY,
      rules,
      "步行清單排序保存失敗，下次開啟可能未還原",
    );
    resetWalkPage();
  };
  /* 成交時間區間（標籤與清單單價／總價範圍用）：與房價比較同一
     SellWindowRow 元件與近1年口徑（sellWindowBoundsMs，以今天
     往前推算），預設近1年；獨立偏好保存。只影響金額計算，
     不影響步行範圍與社區是否顯示。 */
  const [windowFilter, setWindowState] = useRestoredState<CompareSellWindow>(
    normalizeCompareSellWindow(readViewState().mapWindow) ??
      savedWindow ??
      "1y",
    savedWindow,
    normalizeCompareSellWindow(readViewState().mapWindow) != null,
  );
  const setWindowFilter = (v: CompareSellWindow) => {
    setWindowState(v);
    // 排序含金額／筆數條件時順序會變，回第 1 頁；否則保留目前頁。
    if (walkSort.some((r) => r.key === "price" || r.key === "count"))
      resetWalkPage();
    updateViewState({ mapWindow: v });
    saveMapPref(
      HOME_MAP_WINDOW_KEY,
      v,
      "成交時間保存失敗，下次開啟可能未還原",
    );
  };
  /* 金額顯示切換：單價範圍（預設）／總價範圍，獨立偏好保存。 */
  const [priceMode, setPriceModeState] = useRestoredState<WalkPriceMode>(
    readViewState().mapPriceMode ?? savedPriceMode ?? "unit",
    savedPriceMode,
    readViewState().mapPriceMode != null,
  );
  const setPriceMode = (v: WalkPriceMode) => {
    setPriceModeState(v);
    if (walkSort.some((r) => r.key === "price" || r.key === "count"))
      resetWalkPage();
    updateViewState({ mapPriceMode: v });
    saveMapPref(
      HOME_MAP_PRICE_MODE_KEY,
      v,
      "金額顯示保存失敗，下次開啟可能未還原",
    );
  };
  /* 成交明細與獲利率／房價比較共用同一份查詢（同一快取），
     切 tab 不重抓；金額口徑與房價比較一致（classifyPriceTx）。 */
  const compare = useQuery({
    queryKey: ["profit-compare"],
    queryFn: () => api.getProfitCompare({}),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const priceState: "loading" | "error" | "ready" = compare.isPending
    ? "loading"
    : compare.isError
      ? "error"
      : "ready";
  /* 各步行社區在所選日期區間內的單價／總價範圍、中位與筆數：只算
     WALK_COMMUNITIES 的社區（之後補社區自動納入），改日期
     區間即時重算。 */
  const priceBySlug = useMemo(() => {
    const map = new Map<string, WalkPrice>();
    if (!compare.data) return map;
    const walkSlugs = walkSlugSet;
    const { fromMs, toMs } = sellWindowBoundsMs(windowFilter);
    for (const p of compare.data.projects) {
      if (!walkSlugs.has(p.slug)) continue;
      const unitPrices: number[] = [];
      const totalPrices: number[] = [];
      for (const raw of p.transactions) {
        const t: Tx = {
          ...raw,
          totalFloors: null,
          halls: null,
          baths: null,
          landPing: null,
        };
        // 單價與總價同一計入集合（口徑與房價比較一致）。
        const { excluded, ms } = classifyPriceTx(t);
        if (
          excluded != null ||
          ms == null ||
          (fromMs != null && ms < fromMs) ||
          (toMs != null && ms >= toMs) ||
          t.unitPriceWan == null ||
          !(t.totalPriceWan > 0)
        )
          continue;
        unitPrices.push(t.unitPriceWan);
        totalPrices.push(t.totalPriceWan);
      }
      const stat = (vals: number[]): WalkPriceStat => ({
        min: vals.length ? Math.min(...vals) : null,
        max: vals.length ? Math.max(...vals) : null,
        median: vals.length ? median(vals) : null,
        count: vals.length,
      });
      map.set(p.slug, { unit: stat(unitPrices), total: stat(totalPrices) });
    }
    return map;
  }, [compare.data, windowFilter, walkSlugSet]);
  /* 搜尋／縣市／行政區／生活圈／建商／類型：與其他三 tab 同一
     HomeFilterCard、獨立偏好（session＋伺服器），選項與計數由
     最新社區資料即時推導、依上層範圍連動縮小，新增社區自動
     出現；但母體只算有捷運站資料涵蓋地區的社區
     （coveredOrdered），沒有捷運的縣市／行政區／生活圈不列。
     篩選套用到地圖標籤與下方清單（符合且有步行資料才顯示），
     符合但無步行資料的社區明示待補筆數。 */
  const [query, setQueryState] = useRestoredState<string>(
    (readViewState().mapQuery ?? savedQuery ?? "").trim(),
    savedQuery,
    readViewState().mapQuery != null,
  );
  const querySaveTimerRef = useRef<number | null>(null);
  const pendingQueryRef = useRef<string | null>(null);
  const flushQuerySave = useCallback(() => {
    if (querySaveTimerRef.current != null) {
      window.clearTimeout(querySaveTimerRef.current);
      querySaveTimerRef.current = null;
    }
    const pending = pendingQueryRef.current;
    if (pending == null) return;
    pendingQueryRef.current = null;
    saveMapPref(HOME_MAP_QUERY_KEY, pending, "搜尋保存失敗，下次開啟可能未還原");
  }, [saveMapPref]);
  useEffect(() => flushQuerySave, [flushQuerySave]);
  const setQuery = (v: string) => {
    setQueryState(v);
    resetWalkPage();
    updateViewState({ mapQuery: v });
    pendingQueryRef.current = v.trim();
    if (querySaveTimerRef.current != null)
      window.clearTimeout(querySaveTimerRef.current);
    querySaveTimerRef.current = window.setTimeout(flushQuerySave, 600);
  };
  const [cityFilter, setCityState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapCity) ?? savedCity ?? [],
    savedCity,
    readViewState().mapCity != null,
  );
  const setCityFilter = (v: string[]) => {
    setCityState(v);
    resetWalkPage();
    updateViewState({ mapCity: v });
    saveMapPref(HOME_MAP_CITY_KEY, v, "縣市過濾保存失敗，下次開啟可能未還原");
  };
  const activeCities = mapCityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  const [districtFilter, setDistrictState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapDistrict) ??
      savedDistrict ??
      [],
    savedDistrict,
    readViewState().mapDistrict != null,
  );
  const setDistrictFilter = (v: string[]) => {
    setDistrictState(v);
    resetWalkPage();
    updateViewState({ mapDistrict: v });
    saveMapPref(
      HOME_MAP_DISTRICT_KEY,
      v,
      "行政區過濾保存失敗，下次開啟可能未還原",
    );
  };
  const districtScoped = coveredOrdered.filter((p) =>
    matchesCity(p, activeCities),
  );
  /* 行政區選項併入車站所在行政區（0 個社區也列，計數 0）：
     選新北市時看得到中和區，未選縣市時標「新北市・中和區」。 */
  const districtOptions = (() => {
    const options = districtOptionsFor(
      districtScoped,
      activeCities.length !== 1,
    );
    const seen = new Set(options.map((o) => o.value));
    for (const st of WALK_STATIONS) {
      if (activeCities.length > 0 && !activeCities.includes(st.city))
        continue;
      const value = `${st.city}|${st.district}`;
      if (seen.has(value)) continue;
      seen.add(value);
      options.push({
        value,
        label:
          activeCities.length !== 1
            ? `${st.city}・${st.district}`
            : st.district,
        count: 0,
      });
    }
    return options;
  })();
  const activeDistricts = districtOptions
    .map((o) => o.value)
    .filter((v) => districtFilter.includes(v));
  const activeDistrictKey = activeDistricts.join("\u0000");
  const [lifeCircleFilter, setLifeCircleState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapLifeCircle) ??
      savedLifeCircle ??
      [],
    savedLifeCircle,
    readViewState().mapLifeCircle != null,
  );
  const setLifeCircleFilter = (v: string[]) => {
    setLifeCircleState(v);
    resetWalkPage();
    updateViewState({ mapLifeCircle: v });
    saveMapPref(
      HOME_MAP_LIFE_CIRCLE_KEY,
      v,
      "生活圈過濾保存失敗，下次開啟可能未還原",
    );
  };
  const lifeCircleOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of coveredOrdered) {
      if (!matchesCity(p, activeCities)) continue;
      if (!matchesDistrict(p, activeDistricts)) continue;
      const lc = lifeCircleValueOf(p);
      if (lc) counts.set(lc, (counts.get(lc) ?? 0) + 1);
    }
    return [...counts.entries()].map(([lifeCircle, count]) => ({
      value: lifeCircle,
      label: lifeCircle,
      count,
      colorIndex: lifeCircleColorIndex.get(lifeCircle) ?? 0,
    }));
    // activeCities／activeDistricts 以 key 代表，避免陣列身分每 render 變動
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coveredOrdered, activeCityKey, activeDistrictKey, lifeCircleColorIndex]);
  const districtFilteredCount = districtScoped.filter((p) =>
    matchesDistrict(p, activeDistricts),
  ).length;
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  const [builderFilter, setBuilderState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapBuilder) ?? savedBuilder ?? [],
    savedBuilder,
    readViewState().mapBuilder != null,
  );
  const setBuilderFilter = (v: string[]) => {
    setBuilderState(v);
    resetWalkPage();
    updateViewState({ mapBuilder: v });
    saveMapPref(
      HOME_MAP_BUILDER_KEY,
      v,
      "建商過濾保存失敗，下次開啟可能未還原",
    );
  };
  const builderScoped = coveredOrdered.filter(
    (p) =>
      matchesCity(p, activeCities) &&
      matchesDistrict(p, activeDistricts) &&
      matchesLifeCircle(p, activeLifeCircles),
  );
  const builderOptions = builderOptionsFor(builderScoped);
  const activeBuilders = builderOptions
    .map((o) => o.value)
    .filter((v) => builderFilter.includes(v));
  const [typeFilter, setTypeState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().mapType) ?? savedType ?? [],
    savedType,
    readViewState().mapType != null,
  );
  const setTypeFilter = (v: string[]) => {
    setTypeState(v);
    resetWalkPage();
    updateViewState({ mapType: v });
    saveMapPref(HOME_MAP_TYPE_KEY, v, "類型過濾保存失敗，下次開啟可能未還原");
  };
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  const filtering =
    query.trim().length > 0 ||
    activeCities.length > 0 ||
    activeDistricts.length > 0 ||
    activeLifeCircles.length > 0 ||
    activeBuilders.length > 0 ||
    activeTypes.length > 0;
  const matchesScope = (p: HomeProject) => {
    if (!matchesCity(p, activeCities)) return false;
    if (!matchesDistrict(p, activeDistricts)) return false;
    if (!matchesLifeCircle(p, activeLifeCircles)) return false;
    if (!matchesBuilder(p, activeBuilders)) return false;
    if (!matchesType(p, activeTypes)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleValueOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
      .toLowerCase()
      .includes(q);
  };
  // 符合目前篩選的全部社區（不論有無步行資料），供待補筆數對照。
  const scoped = coveredOrdered.filter(matchesScope);
  const clearFilters = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
  };
  /* 社區選擇（v1.17.0 使用者要求比照獲利率／房價比較）：與兩
     比較頁共用 CommunitySelectionBox＋CommunitySelectionRow
     template，勾選狀態獨立偏好（session＋伺服器，與兩比較頁
     分開記）。母體只算有捷運站資料涵蓋地區的社區
     （coveredOrdered，與上方篩選選項同母體）；未存過預設全選，
     全部取消是合法狀態（地圖與清單不顯示社區並提示勾選）。
     結果＝符合搜尋／篩選（scoped）且已勾選：地圖標籤、分鐘
     計數與步行清單同步只顯示這些；篩選外已勾選保留不清空，
     清除篩選即回來。勾選改變回步行清單第 1 頁；展開中的建案
     被取消勾選時由下方 effect 自動收合。 */
  const selectionTouchedRef = useRef(readViewState().mapSelection != null);
  const [storedSelection, setStoredSelection] = useState<string[] | null>(
    () => readViewState().mapSelection ?? savedSelection,
  );
  useEffect(() => {
    if (!selectionTouchedRef.current && savedSelection != null)
      setStoredSelection(savedSelection);
  }, [savedSelection]);
  const selected = useMemo(() => {
    const existing = new Set(coveredOrdered.map((p) => p.slug));
    return storedSelection == null
      ? coveredOrdered.map((p) => p.slug)
      : storedSelection.filter((s) => existing.has(s));
  }, [coveredOrdered, storedSelection]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const removedSelectionRef = useRef<Set<string>>(new Set());
  const saveSelection = (next: string[]) => {
    selectionTouchedRef.current = true;
    for (const slug of selected)
      if (!next.includes(slug)) removedSelectionRef.current.add(slug);
    for (const slug of next) removedSelectionRef.current.delete(slug);
    setStoredSelection(next);
    resetWalkPage();
    updateViewState({ mapSelection: next });
    saveMapPref(
      HOME_MAP_SELECTION_KEY,
      next,
      "勾選保存失敗，下次開啟可能未還原",
    );
  };
  const toggleSelection = (slug: string) =>
    saveSelection(
      selectedSet.has(slug)
        ? selected.filter((s) => s !== slug)
        : [...selected, slug],
    );
  /* 選項即時對帳（與兩比較頁同通則）：涵蓋地區新社區在同一
     session 首次出現（匯入完成、首頁資料局部更新）自動加入
     勾選，伺服器偏好被首次匯入自動加入的新 slug 也合併進來；
     使用者手動取消過的 slug 不重新加回，消失的 slug 由
     selected 過濾清理。 */
  const knownSlugsRef = useRef<Set<string> | null>(null);
  const saveSelectionRef = useRef(saveSelection);
  saveSelectionRef.current = saveSelection;
  useEffect(() => {
    const slugs = coveredOrdered.map((p) => p.slug);
    if (knownSlugsRef.current == null) {
      if (slugs.length > 0) knownSlugsRef.current = new Set(slugs);
      return;
    }
    const fresh = slugs.filter((slug) => !knownSlugsRef.current?.has(slug));
    for (const slug of fresh) knownSlugsRef.current.add(slug);
    if (fresh.length === 0 || storedSelection == null) return;
    const additions = fresh.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([
        ...storedSelection.filter((slug) => slugs.includes(slug)),
        ...additions,
      ]);
  }, [coveredOrdered, storedSelection]);
  useEffect(() => {
    if (savedSelection == null || storedSelection == null) return;
    const additions = savedSelection.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug) &&
        coveredOrdered.some((p) => p.slug === slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([...storedSelection, ...additions]);
  }, [savedSelection, storedSelection, coveredOrdered]);
  /* v1.22.0 一次性勾選回填：中和／永和 25 案補步行資料前，
     已存勾選清單裡沒有這 25 案（永和當時不在母體、中和是
     步行待補），首次進捷運地圖自動補勾並寫回填標記，之後
     手動取消不加回；未存過勾選（預設全選已含 25 案）只寫
     標記、不動勾選。 */
  const walkBackfillDoneRef = useRef(false);
  useEffect(() => {
    if (walkBackfillDoneRef.current || savedWalkBackfill) return;
    if (coveredOrdered.length === 0) return;
    walkBackfillDoneRef.current = true;
    saveMapPref(
      HOME_MAP_WALK_BACKFILL_KEY,
      true,
      "勾選回填標記保存失敗，下次開啟可能重複回填",
    );
    if (savedSelection == null) return;
    const coveredSlugs = new Set(coveredOrdered.map((p) => p.slug));
    const additions = walkCommunities
      .filter(
        (c) =>
          c.walk["yongan-market"] != null &&
          coveredSlugs.has(c.slug) &&
          !selectedSet.has(c.slug) &&
          !removedSelectionRef.current.has(c.slug),
      )
      .map((c) => c.slug);
    if (additions.length > 0)
      saveSelectionRef.current([...selected, ...additions]);
  }, [
    savedWalkBackfill,
    savedSelection,
    coveredOrdered,
    walkCommunities,
    selected,
    selectedSet,
    saveMapPref,
  ]);
  /* 社區選擇收合盒子：展開狀態存獨立伺服器偏好、預設收合
     （地圖頁已長，標題列已選數量即時更新）；首頁資料晚到時
     使用者尚未切換就套用還原值。 */
  const selectionOpenTouchedRef = useRef(false);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(
    () => savedSelectionOpen ?? false,
  );
  useEffect(() => {
    if (selectionOpenTouchedRef.current) return;
    if (savedSelectionOpen != null) setSelectionOpen(savedSelectionOpen);
  }, [savedSelectionOpen]);
  const toggleSelectionOpen = () => {
    selectionOpenTouchedRef.current = true;
    const next = !selectionOpen;
    setSelectionOpen(next);
    saveMapPref(
      HOME_MAP_SELECTION_OPEN_KEY,
      next,
      "社區選擇展開狀態保存失敗，下次開啟可能未還原",
    );
  };
  const visibleSelectedCount = scoped.filter((p) =>
    selectedSet.has(p.slug),
  ).length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;
  const allVisibleSelected =
    scoped.length > 0 && scoped.every((p) => selectedSet.has(p.slug));
  const selectVisible = () =>
    saveSelection([...new Set([...selected, ...scoped.map((p) => p.slug)])]);
  const allSelected =
    coveredOrdered.length > 0 && selected.length >= coveredOrdered.length;
  const someSelected = selected.length > 0 && !allSelected;
  const toggleSelectAll = () =>
    saveSelection(allSelected ? [] : coveredOrdered.map((p) => p.slug));
  /* 勾選列右側步行資訊：已選車站中較近一站分鐘（與地圖標籤
     分級色同款）；無步行資料寫待補、尚未選站明示，不猜分鐘。 */
  const walkBySlug = useMemo(
    () => new Map(walkCommunities.map((c) => [c.slug, c])),
    [walkCommunities],
  );
  const colorIndexBySlug = useMemo(
    () => new Map(ordered.map((p, i) => [p.slug, i % 9])),
    [ordered],
  );
  /* 已保存篩選若含沒有捷運地區的值（例如舊版選過新竹縣），
     自動清除並存回，不留看不見的已選；只對照涵蓋地區母體，
     上層篩選縮小範圍內的保留偏好做法不變。資料未載入
     （ordered 空）不修剪，避免誤清。 */
  useEffect(() => {
    if (ordered.length === 0) return;
    const prune = (
      values: string[],
      valid: Set<string>,
      apply: (v: string[]) => void,
    ) => {
      const next = values.filter((v) => valid.has(v));
      if (next.length !== values.length) apply(next);
    };
    prune(
      cityFilter,
      new Set(mapCityOptions.map((o) => o.value)),
      setCityFilter,
    );
    prune(
      districtFilter,
      new Set([
        ...districtOptionsFor(coveredOrdered, true).map((o) => o.value),
        // 車站所在行政區即使 0 個社區也是合法已選，不修剪。
        ...WALK_STATIONS.map((st) => `${st.city}|${st.district}`),
      ]),
      setDistrictFilter,
    );
    prune(
      lifeCircleFilter,
      new Set(coveredOrdered.map(lifeCircleValueOf).filter(Boolean)),
      setLifeCircleFilter,
    );
    prune(
      builderFilter,
      new Set(builderOptionsFor(coveredOrdered).map((o) => o.value)),
      setBuilderFilter,
    );
    prune(
      typeFilter,
      new Set(typeOptionsFor(coveredOrdered).map((o) => o.value)),
      setTypeFilter,
    );
    // setters 每 render 重建、以篩選值與母體為相依即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ordered,
    coveredOrdered,
    mapCityOptions,
    cityFilter,
    districtFilter,
    lifeCircleFilter,
    builderFilter,
    typeFilter,
  ]);
  /* 縮放倍率與中心：與其他偏好同樣存 session＋伺服器，重進
     還原；重置位置回預設倍率＋車站中心並清除縮放／中心偏好。
     中心未自訂時用進地圖當下各站 center 平均（凍結，改選
     車站不跳回新站中心，重置位置才回車站中心）。互動地圖元件不回報
     內部平移／雙指縮放，另在外層捕捉手勢估算倍率與中心
     保存（見 mapGestureHandlers）；靜態備援圖的平移／縮放
     另存 staticView。 */
  const [zoom, setZoomState, markZoomTouched] = useRestoredState<number>(
    readViewState().mapZoom ?? savedZoom ?? MAP_ZOOM_DEFAULT,
    savedZoom,
    readViewState().mapZoom != null,
  );
  const [customCenter, setCustomCenterState, markCenterTouched] =
    useRestoredState<{ lat: number; lng: number } | null>(
      readViewState().mapCenter !== undefined
        ? (readViewState().mapCenter ?? null)
        : savedCenter,
      savedCenter,
      readViewState().mapCenter !== undefined,
    );
  const [staticView, setStaticViewState] = useRestoredState<{
    k: number;
    tx: number;
    ty: number;
  } | null>(
    readViewState().mapStaticView ?? savedStaticView,
    savedStaticView,
    readViewState().mapStaticView != null,
  );
  const saveCenter = (v: { lat: number; lng: number } | null) => {
    setCustomCenterState(v);
    updateViewState({ mapCenter: v });
    saveMapPref(
      HOME_MAP_CENTER_KEY,
      v,
      "地圖中心保存失敗，下次開啟可能未還原",
    );
  };
  const saveZoom = (v: number) => {
    setZoomState(v);
    updateViewState({ mapZoom: v });
    saveMapPref(
      HOME_MAP_ZOOM_KEY,
      v,
      "地圖縮放保存失敗，下次開啟可能未還原",
    );
  };
  const staticViewSaveTimerRef = useRef<number | null>(null);
  const pendingStaticViewRef = useRef<{
    k: number;
    tx: number;
    ty: number;
  } | null>(null);
  const flushStaticViewSave = useCallback(() => {
    if (staticViewSaveTimerRef.current != null) {
      window.clearTimeout(staticViewSaveTimerRef.current);
      staticViewSaveTimerRef.current = null;
    }
    const pending = pendingStaticViewRef.current;
    if (pending == null) return;
    pendingStaticViewRef.current = null;
    saveMapPref(
      HOME_MAP_STATIC_VIEW_KEY,
      pending,
      "地圖視角保存失敗，下次開啟可能未還原",
    );
  }, [saveMapPref]);
  useEffect(() => flushStaticViewSave, [flushStaticViewSave]);
  const saveStaticView = useCallback(
    (v: { k: number; tx: number; ty: number }) => {
      setStaticViewState(v);
      updateViewState({ mapStaticView: v });
      pendingStaticViewRef.current = v;
      if (staticViewSaveTimerRef.current != null)
        window.clearTimeout(staticViewSaveTimerRef.current);
      staticViewSaveTimerRef.current =
        window.setTimeout(flushStaticViewSave, 600);
    },
    // setStaticViewState 為 useRestoredState 穩定 setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flushStaticViewSave],
  );
  const [resetKey, setResetKey] = useState(0);
  /* 展開完整資訊的社區（slug，null＝全部只顯示名稱）：同一時間
     最多一個，不保存偏好，重進地圖預設全部收合。 */
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const toggleSelectSlug = (slug: string) =>
    setSelectedSlug((cur) => (cur === slug ? null : slug));
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [darkMap, setDarkMap] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setDarkMap(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  const stations = useMemo(
    () => WALK_STATIONS.filter((st) => enabledStations.includes(st.id)),
    // enabledStations 以內容 key 代表，避免陣列身分變動連動重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabledStations.join(",")],
  );
  const stationNames = stations.map((st) => st.name).join("／");
  // 視角中心：保存的自訂中心優先，否則顯示中各站 center 平均
  // （單站就是該站中心）；全部取消勾選時用預設站群中心，
  // 底圖照常、不顯示範圍。
  const centerStations =
    stations.length > 0
      ? stations
      : WALK_STATIONS.filter((st) => DEFAULT_STATION_IDS.includes(st.id));
  const stationCenter = {
    lat:
      centerStations.reduce((sum, st) => sum + st.center.lat, 0) /
      centerStations.length,
    lng:
      centerStations.reduce((sum, st) => sum + st.center.lng, 0) /
      centerStations.length,
  };
  /* 無自訂中心時的預設中心凍結在進地圖當下：改選車站不改
     center prop，地圖不跳回新站中心（重置位置才回車站中心）。 */
  const defaultCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  if (defaultCenterRef.current == null)
    defaultCenterRef.current = stationCenter;
  const center = customCenter ?? defaultCenterRef.current;
  /* 互動地圖手勢視角保存：MapViewer 不回報內部平移／pinch／
     滾輪後的倍率與中心，在地圖外層捕捉手勢位移估算新視角
     （拖動位移換算經緯度、雙指距離比換算 zoom、滾輪估算），
     只寫 session＋伺服器偏好、不即時改 zoom／center props
     （避免地圖重繪跳動），重進 App／切 tab 回來以保存視角
     還原；原生加減按鈕（每次 ±1 級）以 onClickCapture 辨識
     maplibregl-ctrl-zoom-in／out 後併入同一保存邏輯，回到
     車站走 saveZoom／saveCenter 即時套用並同步 viewportRef，
     後續手勢從最新視角累計。 */
  const viewportRef = useRef({ zoom, center });
  useEffect(() => {
    viewportRef.current = { zoom, center };
    // center 每 render 新物件，以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, center.lat, center.lng]);
  const gestureRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    dragX: number;
    dragY: number;
    pinchDist: number;
    pinchZoom: number;
    wheelZoom: number;
  }>({ pointers: new Map(), dragX: 0, dragY: 0, pinchDist: 0, pinchZoom: 0, wheelZoom: 0 });
  /* 點地圖建案標籤直接展開（v1.16.4 使用者附截圖要求：點
     該社區標籤就要直接顯示該社區那種完整資訊）。原本只靠
     MapViewer onSelectPlace 回報：標籤膠囊偏移在標記點外、
     熱區只有膠囊本身，觸控輕點稍有位移就被地圖拖動手勢
     吃掉、click 不一定送達，實機點標籤常沒反應、要改點
     清單。改由外層自己辨識輕點：marker HTML 標籤與色點
     帶 data-walk-slug，pointerdown 記下點到的建案，位移
     ≤12px、600ms 內放開就立刻 toggleSelectSlug 展開／
     收合（點別的建案前一個自動收回），不等 click；隨後
     送達的 click 在 capture 階段擋掉，避免 MapViewer 再
     toggle 一次把剛展開的收回去。從標籤拖動（位移>12px）
     或雙指縮放不觸發、照常平移縮放；點空白／出口仍走
     onSelectPlace 收合。selectedIndex prop 同步把展開狀態
     送回 MapViewer 重畫 marker，不重掛地圖。 */
  const labelTapRef = useRef<{
    slug: string;
    x: number;
    y: number;
    t: number;
    pointerId: number;
  } | null>(null);
  const suppressLabelClickUntilRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const walkSlugOf = (target: EventTarget | null): string | null => {
    const el = target as HTMLElement | null;
    return el?.closest?.("[data-walk-slug]")?.getAttribute("data-walk-slug") ?? null;
  };
  const viewportSaveTimerRef = useRef<number | null>(null);
  const persistViewport = useCallback(() => {
    const g = gestureRef.current;
    const moved = Math.hypot(g.dragX, g.dragY);
    if (moved < 8 && Math.abs(g.pinchZoom) < 0.02 && Math.abs(g.wheelZoom) < 0.02)
      return;
    const cur = viewportRef.current;
    const nextZoom = Math.min(
      MAP_ZOOM_MAX,
      Math.max(MAP_ZOOM_MIN, cur.zoom + g.pinchZoom + g.wheelZoom),
    );
    const world = 256 * 2 ** nextZoom;
    const nextCenter = {
      lat:
        cur.center.lat +
        (g.dragY * 360 * Math.cos((cur.center.lat * Math.PI) / 180)) / world,
      lng: cur.center.lng - (g.dragX * 360) / world,
    };
    viewportRef.current = { zoom: nextZoom, center: nextCenter };
    /* 標記視角已操作：保存回寫的偏好不得再被 useRestoredState
       當晚到還原值套回 zoom／center props，否則 MapViewer 整張
       重掛、視角跳回估算值（v1.16.2 閃跳／疑似重置根因）。 */
    markZoomTouched();
    markCenterTouched();
    g.dragX = 0;
    g.dragY = 0;
    g.pinchZoom = 0;
    g.wheelZoom = 0;
    updateViewState({ mapZoom: nextZoom, mapCenter: nextCenter });
    if (viewportSaveTimerRef.current != null)
      window.clearTimeout(viewportSaveTimerRef.current);
    viewportSaveTimerRef.current = window.setTimeout(() => {
      saveMapPref(
        HOME_MAP_ZOOM_KEY,
        nextZoom,
        "地圖縮放保存失敗，下次開啟可能未還原",
      );
      saveMapPref(
        HOME_MAP_CENTER_KEY,
        nextCenter,
        "地圖中心保存失敗，下次開啟可能未還原",
      );
    }, 500);
  }, [saveMapPref, markZoomTouched, markCenterTouched]);
  /* 必須換 overlays 的操作（改分鐘／車站）會讓 MapViewer 重掛：
     先把 zoom／center props 同步到手勢估算的目前視角，重掛落在
     目前位置、不跳回進地圖時的初始視角。 */
  const syncCameraToEstimate = () => {
    const est = viewportRef.current;
    if (est.zoom !== zoom) setZoomState(est.zoom);
    if (est.center.lat !== center.lat || est.center.lng !== center.lng)
      setCustomCenterState(est.center);
  };
  const mapGestureHandlers = {
    onPointerDownCapture: (e: ReactPointerEvent) => {
      const g = gestureRef.current;
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pointers.size === 1)
        pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      else suppressLabelClickUntilRef.current = Date.now() + 700;
      const slug = g.pointers.size === 1 ? walkSlugOf(e.target) : null;
      labelTapRef.current = slug
        ? { slug, x: e.clientX, y: e.clientY, t: Date.now(), pointerId: e.pointerId }
        : null;
      if (g.pointers.size === 2) {
        const [a, b] = [...g.pointers.values()];
        g.pinchDist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
      }
    },
    onPointerMoveCapture: (e: ReactPointerEvent) => {
      const tap = labelTapRef.current;
      if (
        tap &&
        tap.pointerId === e.pointerId &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12
      )
        labelTapRef.current = null;
      const g = gestureRef.current;
      const prev = g.pointers.get(e.pointerId);
      if (!prev) return;
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pointers.size === 2 && g.pinchDist > 0) {
        const [a, b] = [...g.pointers.values()];
        const dist = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
        if (dist > 0) g.pinchZoom += Math.log2(dist / g.pinchDist);
        g.pinchDist = dist;
      } else if (g.pointers.size === 1) {
        g.dragX += e.clientX - prev.x;
        g.dragY += e.clientY - prev.y;
      }
    },
    onPointerUpCapture: (e: ReactPointerEvent) => {
      const tap = labelTapRef.current;
      labelTapRef.current = null;
      const downPos = pointerDownPosRef.current;
      if (
        downPos &&
        Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 12
      )
        // 拖動平移結束後送達的 click 不算點標籤，不誤觸展開。
        suppressLabelClickUntilRef.current = Date.now() + 700;
      if (
        tap &&
        tap.pointerId === e.pointerId &&
        Date.now() - tap.t <= 600 &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 12
      ) {
        suppressLabelClickUntilRef.current = Date.now() + 700;
        toggleSelectSlug(tap.slug);
      }
      const g = gestureRef.current;
      g.pointers.delete(e.pointerId);
      if (g.pointers.size === 0) persistViewport();
    },
    onPointerCancelCapture: (e: ReactPointerEvent) => {
      labelTapRef.current = null;
      const g = gestureRef.current;
      g.pointers.delete(e.pointerId);
      if (g.pointers.size === 0) persistViewport();
    },
    onWheelCapture: (e: ReactWheelEvent) => {
      gestureRef.current.wheelZoom += -e.deltaY * 0.005;
      if (viewportSaveTimerRef.current != null)
        window.clearTimeout(viewportSaveTimerRef.current);
      viewportSaveTimerRef.current = window.setTimeout(persistViewport, 500);
    },
    // 原生加減按鈕：MapViewer 不回報倍率，點擊時辨識按鈕類別，
    // 以每次 ±1 級併入 wheelZoom 走同一 persistViewport 保存
    // （只寫偏好、不改 zoom prop，地圖本身已由原生控制縮放）。
    onClickCapture: (e: ReactMouseEvent) => {
      if (Date.now() < suppressLabelClickUntilRef.current) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const slug = walkSlugOf(e.target);
      if (slug) {
        // 沒有經過 pointer 輕點辨識的 click（例如滑鼠長按後
        // 放開、鍵盤合成點擊）：一樣直接展開，並擋掉
        // MapViewer 的 marker click 避免 toggle 兩次。
        e.stopPropagation();
        e.preventDefault();
        toggleSelectSlug(slug);
        return;
      }
      const el = e.target as HTMLElement | null;
      const zoomIn = el?.closest?.(".maplibregl-ctrl-zoom-in");
      const zoomOut = el?.closest?.(".maplibregl-ctrl-zoom-out");
      if (!zoomIn && !zoomOut) return;
      gestureRef.current.wheelZoom += zoomIn ? 1 : -1;
      persistViewport();
    },
  };
  // 只顯示符合目前篩選、已勾選（社區選擇）、App 仍存在、且對
  // 顯示中車站有步行資料的社區（刪掉、篩掉或取消勾選的不留在
  // 地圖上）；名稱／類型以 App 現有資料為準，座標與分鐘用預先
  // 計算值。walk 只填已計算的車站，沒算的站自動略過，之後補
  // 資料直接多顯示。地圖標籤、分鐘計數與步行清單共用這一份。
  const communities = useMemo(() => {
    const scopedBySlug = new Map(
      scoped.filter((p) => selectedSet.has(p.slug)).map((p) => [p.slug, p]),
    );
    return walkCommunities.flatMap((c) => {
      const project = scopedBySlug.get(c.slug);
      if (!project) return [];
      const candidates = stations.filter((st) => c.walk[st.id] != null);
      if (candidates.length === 0) return [];
      // 標籤與排序用顯示中較近的一站，清單同時列各站。
      const nearest = candidates.reduce((best, st) =>
        (c.walk[st.id]?.minutes ?? Infinity) <
        (c.walk[best.id]?.minutes ?? Infinity)
          ? st
          : best,
      );
      const nearestWalk = c.walk[nearest.id];
      if (!nearestWalk) return [];
      const price = priceBySlug.get(c.slug) ?? null;
      const label = walkPriceLabel(price, priceMode, priceState);
      return [
        {
          ...c,
          name: project.name,
          walkInfo: {
            stationId: nearest.id,
            stationName: nearest.name,
            stationShort: nearest.shortName,
            ...nearestWalk,
          } satisfies WalkNearest,
          price,
          priceText: label.text,
          priceMuted: label.muted,
        },
      ];
    }).sort((a, b) => a.walkInfo.minutes - b.walkInfo.minutes);
    // scoped／stations 每 render 新陣列，以內容 key 代表相依；
    // 金額隨日期區間／單價總價切換／明細載入即時重算，社區
    // 是否顯示不受日期區間影響（區間內無成交仍顯示）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scoped.map((p) => p.slug).join(","),
    selected.join(","),
    enabledStations.join(","),
    priceBySlug,
    priceMode,
    priceState,
  ]);
  // 符合篩選且已勾選、但尚無步行資料（或對顯示中車站未計算）
  // 的社區數；未勾選的不算待補。
  const pendingWalkCount = visibleSelectedCount - communities.length;
  const visibleBySlug = useMemo(
    () => new Map(communities.map((c) => [c.slug, c])),
    [communities],
  );
  /* 篩選／車站改變導致展開中的建案被隱藏時自動收合；仍顯示
     就保留展開，不因清單重排跳掉。 */
  useEffect(() => {
    if (selectedSlug != null && !visibleBySlug.has(selectedSlug))
      setSelectedSlug(null);
  }, [selectedSlug, visibleBySlug]);
  const counts = useMemo(
    () => ({
      within5: communities.filter((c) => c.walkInfo.minutes <= 5).length,
      within10: communities.filter((c) => c.walkInfo.minutes <= 10).length,
      within15: communities.filter((c) => c.walkInfo.minutes <= 15).length,
      over10: communities.filter((c) => c.walkInfo.minutes > 10).length,
      // 「全部」膠囊計數＝地圖顯示社區總數（不把三範圍重複加總）
      total: communities.length,
    }),
    [communities],
  );
  /* 步行清單排序選項（共用 MultiSortPanel）：金額標籤隨
     單價／總價切換，排序值用中位數、缺值（區間內無成交）
     永遠排最後不論升降；空條件＝預設步行分鐘近到遠，最後
     一律以分鐘近到遠＋名稱作穩定 tie-breaker。地圖標籤與
     分鐘計數不受清單排序影響，只排下方清單。 */
  const walkSortOptions = useMemo<SortOptionDef<WalkSortKey>[]>(
    () => [
      { key: "minutes", label: "步行分鐘", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      { key: "distance", label: "步行距離", defaultDir: "asc", descText: "遠到近", ascText: "近到遠" },
      {
        key: "price",
        label: priceMode === "unit" ? "單價中位" : "總價中位",
        defaultDir: "desc",
        descText: "高到低",
        ascText: "低到高",
      },
      { key: "count", label: "成交筆數", defaultDir: "desc", descText: "多到少", ascText: "少到多" },
      { key: "name", label: "社區名稱", defaultDir: "asc", descText: "Z→A", ascText: "A→Z" },
    ],
    [priceMode],
  );
  const sortedCommunities = useMemo(() => {
    const valueOf = (
      c: (typeof communities)[number],
      key: WalkSortKey,
    ): number | null => {
      switch (key) {
        case "minutes":
          return c.walkInfo.minutes;
        case "distance":
          return c.walkInfo.distanceM;
        case "price":
          return c.price?.[priceMode].median ?? null;
        case "count":
          return c.price && c.price[priceMode].count > 0
            ? c.price[priceMode].count
            : null;
        case "name":
          return null;
      }
    };
    return [...communities].sort((a, b) => {
      for (const rule of walkSort) {
        if (rule.key === "name") {
          const d = a.name.localeCompare(b.name, "zh-Hant");
          if (d !== 0) return rule.dir === "asc" ? d : -d;
          continue;
        }
        const va = valueOf(a, rule.key);
        const vb = valueOf(b, rule.key);
        if (va == null && vb == null) continue;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va !== vb) return rule.dir === "asc" ? va - vb : vb - va;
      }
      return (
        a.walkInfo.minutes - b.walkInfo.minutes ||
        a.name.localeCompare(b.name, "zh-Hant")
      );
    });
  }, [communities, walkSort, priceMode]);
  const walkTotalPages =
    walkPerPage === 0
      ? 1
      : Math.max(1, Math.ceil(sortedCommunities.length / walkPerPage));
  const walkSafePage = Math.min(walkPage, walkTotalPages);
  const pagedCommunities =
    walkPerPage === 0
      ? sortedCommunities
      : sortedCommunities.slice(
          (walkSafePage - 1) * walkPerPage,
          walkSafePage * walkPerPage,
        );
  /* 換頁不跳位（共用 usePaginationAnchor）：分頁列 id 與版號
     歷程分開，短頁改捲到清單卡片頂部（data 屬性標記）。 */
  const {
    capturePageAnchor: captureWalkAnchor,
    afterPageChange: afterWalkPageChange,
  } = usePaginationAnchor({
    barId: "walk-pagination-bar",
    page: walkSafePage,
    perPage: walkPerPage,
  });
  const changeWalkPage = (p: number) => {
    setWalkPage(p);
    afterWalkPageChange();
  };
  const changeWalkPerPage = (n: number) => {
    setWalkPerPageState(n);
    updateViewState({ mapWalkPerPage: n });
    saveMapPref(
      HOME_MAP_WALK_PER_PAGE_KEY,
      n,
      "步行清單每頁筆數保存失敗，下次開啟可能未還原",
    );
    resetWalkPage();
    afterWalkPageChange();
  };
  /* 點地圖標籤展開的社區若不在目前頁，清單自動跳到它所在頁
     （只在選取改變當下跳一次，之後手動換頁不被拉回）；點清單
     列選取的本來就在目前頁，不觸發跳頁。 */
  const prevSelectedSlugRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSelectedSlugRef.current;
    prevSelectedSlugRef.current = selectedSlug;
    if (selectedSlug == null || selectedSlug === prev) return;
    if (walkPerPage === 0) return;
    const idx = sortedCommunities.findIndex((c) => c.slug === selectedSlug);
    if (idx < 0) return;
    const targetPage = Math.floor(idx / walkPerPage) + 1;
    if (targetPage !== walkSafePage) setWalkPage(targetPage);
    // walkSafePage 只作當下比對，不入相依避免手動換頁被拉回
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSlug, sortedCommunities, walkPerPage, setWalkPage]);
  /* 標籤避讓只依名稱、對全部社區算一次：篩選／價格／日期／
     展開收合都不重算，標籤不跳位；只有視角 props 真的改變
     （重置／還原／改分鐘車站同步視角）才重算。 */
  const labelOffsetBySlug = useMemo(() => {
    const placed = placeWalkLabels(
      walkCommunities.map((c) => ({
        lat: c.lat,
        lng: c.lng,
        labelWidth: walkLabelWidth(c.name),
        labelHeight: WALK_LABEL_HEIGHT,
      })),
      center,
      zoom,
      [
        ...WALK_STATIONS.flatMap((st) => exitLabelObstacles(st, center, zoom)),
        // 左上重置位置膠囊（約 104×44）障礙區，標籤不被擋
        { x1: -172, y1: -264, x2: -58, y2: -208 },
      ],
    );
    return new Map(walkCommunities.map((c, i) => [c.slug, placed[i]]));
    // center 以經緯度值為相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng, zoom, walkCommunities]);
  /* places 固定全部社區＋全部出口、標籤只放名稱：MapViewer 以
     places 標籤／座標判斷是否整張重掛，固定不變後篩選、價格
     載入、改日期、切單價總價都不重掛地圖；顯示與否與展開
     內容由 marker 依目前狀態決定。 */
  const places = useMemo(
    () => [
      ...walkCommunities.map((c) => ({
        label: c.name,
        lat: c.lat,
        lng: c.lng,
      })),
      ...WALK_STATIONS.flatMap((st) =>
        st.exits.map((e) => ({
          label: `${st.name}出口${e.no}`,
          lat: e.lat,
          lng: e.lng,
        })),
      ),
    ],
    [walkCommunities],
  );
  const exitsFlat = useMemo(
    () =>
      WALK_STATIONS.flatMap((st) =>
        st.exits.map((e) => ({ station: st, no: e.no })),
      ),
    [],
  );
  const selectedPlaceIndex =
    selectedSlug == null
      ? null
      : walkCommunities.findIndex((c) => c.slug === selectedSlug);
  /* marker 內容（顯示／隱藏、展開金額）只在選取改變時由地圖
     元件重畫；篩選或金額改變時短暫切 selectedIndex 到 -1 再
     切回，觸發 marker 重畫但不重掛地圖、圖磚與視角不動。 */
  const [markerPulse, setMarkerPulse] = useState(false);
  const markerContentKey = communities
    .map(
      (c) =>
        `${c.slug}|${c.name}|${c.walkInfo.stationShort}|${c.walkInfo.minutes}|${c.priceText}`,
    )
    .join(";");
  const markerKeyRef = useRef(markerContentKey);
  useEffect(() => {
    if (markerKeyRef.current === markerContentKey) return;
    markerKeyRef.current = markerContentKey;
    setMarkerPulse(true);
  }, [markerContentKey]);
  useEffect(() => {
    if (!markerPulse) return;
    const id = requestAnimationFrame(() => setMarkerPulse(false));
    return () => cancelAnimationFrame(id);
  }, [markerPulse]);
  const overlays = useMemo(() => {
    /* 一站一圈（v1.17.1 使用者截圖：只選北投站卻看到兩種框）：
       polygons 已是全站出口聯集合併後的 MultiPolygon，每站每
       分鐘只送一個 Feature，fill 均勻、line 只畫聯集外框，
       出口之間的交界線不出現；多站同選才有各站一圈（北投
       實線、新北投虛線、永安市場點線）。
       「全部」（v1.21.0）三分鐘由大到小疊：先全部站 15 分鐘
       淺黃、再 10 分鐘藍、最後 5 分鐘深橘，內圈不被外圈或
       他站外圈遮住；邊框加粗到 2.3 分圈，深橘／藍／淺黃
       明度色相拉開（WALK_LAYER_STYLE）。 */
    return walkLayersFor(minutes).flatMap((m) => {
      const style = darkMap ? WALK_LAYER_STYLE_DARK[m] : WALK_LAYER_STYLE[m];
      return stations.map((st) => ({
        id: `walk-${st.id}-${m}`,
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { minutes: m, station: st.name },
              geometry: {
                type: "MultiPolygon",
                coordinates: st.polygons[m],
              },
            },
          ],
        },
        layers: [
          {
            id: `walk-${st.id}-${m}-fill`,
            type: "fill",
            source: `walk-${st.id}-${m}`,
            paint: { "fill-color": style.fill, "fill-opacity": 1 },
          },
          {
            id: `walk-${st.id}-${m}-line`,
            type: "line",
            source: `walk-${st.id}-${m}`,
            paint: {
              "line-color": style.line,
              "line-width": minutes === "all" ? 2.3 : 1.8,
              "line-opacity": 0.95,
              ...(st.lineStyle === "dashed"
                ? { "line-dasharray": [2, 1.6] }
                : st.lineStyle === "dotted"
                  ? { "line-dasharray": [0.5, 1.5] }
                  : {}),
            },
          },
        ],
      }));
    });
  }, [stations, minutes, darkMap]);
  /* 捷運站多選變更：依車站資料順序正規化，存 session＋伺服器
     偏好；全部取消不擋，地圖改不顯示範圍並提示至少選一站。 */
  const setStations = (next: string[]) => {
    const normalized = WALK_STATIONS.map((st) => st.id).filter((id) =>
      next.includes(id),
    );
    syncCameraToEstimate();
    setEnabledStationsState(normalized);
    resetWalkPage();
    updateViewState({ homeMapStations: normalized });
    saveMapPref(
      HOME_MAP_STATIONS_KEY,
      normalized,
      "捷運站選取保存失敗，下次開啟可能未還原",
    );
    /* 改選近站保留目前視角不跳回站中心（重置位置才回車站
       中心）；新勾選的站距目前中心超過 3 公里（永安市場站
       與北投相距約 15 公里）時自動移圖到新站並保存視角，
       不然範圍在畫面外、選了也看不到。展開中的建案若被
       隱藏由上方 effect 自動收合。 */
    const added = WALK_STATIONS.filter(
      (st) =>
        normalized.includes(st.id) && !enabledStations.includes(st.id),
    );
    const farAdded = added.filter(
      (st) => walkDistanceM(st.center, center) > 3000,
    );
    if (farAdded.length > 0) {
      const fit = walkFitView(farAdded);
      defaultCenterRef.current = fit.center;
      saveCenter(fit.center);
      saveZoom(fit.zoom);
      viewportRef.current = { zoom: fit.zoom, center: fit.center };
    }
  };
  const switchMinutes = (m: WalkMinutesSelection) => {
    syncCameraToEstimate();
    setMinutesState(m);
    updateViewState({ homeMapMinutes: m });
    saveMapPref(
      HOME_MAP_MINUTES_KEY,
      m,
      "步行分鐘保存失敗，下次開啟可能未還原",
    );
  };
  /* 重置位置（v1.16.1，使用者要求；原回到車站改名整合為
     這一顆）：中心與縮放回預設視角（walkFitView 框住全部
     已選車站：單區中心平均＋預設倍率，跨區同選縮小到全部
     入鏡），視角存回偏好（下次進來就是這個預設視角），
     靜態視角偏好清除；之後再縮放平移才重新記住。待保存的
     手勢計時與累計一併取消，避免舊視角在重置後又被寫回。 */
  const resetView = () => {
    if (viewportSaveTimerRef.current != null) {
      window.clearTimeout(viewportSaveTimerRef.current);
      viewportSaveTimerRef.current = null;
    }
    const g = gestureRef.current;
    g.dragX = 0;
    g.dragY = 0;
    g.pinchZoom = 0;
    g.wheelZoom = 0;
    const fit = walkFitView(centerStations);
    defaultCenterRef.current = fit.center;
    saveCenter(fit.center);
    saveZoom(fit.zoom);
    viewportRef.current = { zoom: fit.zoom, center: fit.center };
    updateViewState({ mapStaticView: undefined });
    setStaticViewState(null);
    pendingStaticViewRef.current = null;
    saveMapPref(
      HOME_MAP_STATIC_VIEW_KEY,
      null,
      "地圖視角清除失敗，下次開啟可能未重置",
    );
    setResetKey((k) => k + 1);
    setMapUnavailable(false);
  };
  /* 社區選擇勾選列（搜尋卡一份，置頂展開同卡） */
  const mapSelectionRows = scoped.map((p) => {
            const walk = walkBySlug.get(p.slug);
            const candidates = stations.filter(
              (st) => walk?.walk[st.id] != null,
            );
            const nearest =
              walk && candidates.length > 0
                ? candidates.reduce((best, st) =>
                    (walk.walk[st.id]?.minutes ?? Infinity) <
                    (walk.walk[best.id]?.minutes ?? Infinity)
                      ? st
                      : best,
                  )
                : null;
            const nearestWalk = nearest ? walk?.walk[nearest.id] : null;
            return (
              <CommunitySelectionRow
                key={p.slug}
                project={p}
                checked={selectedSet.has(p.slug)}
                onToggle={() => toggleSelection(p.slug)}
                colorIndex={colorIndexBySlug.get(p.slug) ?? 0}
                compareLabel="捷運地圖"
                favorite={favorites.includes(p.slug)}
                onToggleFavorite={() => onToggleFavorite(p.slug)}
                toast={toast}
                lifeCircleTag={lifeCircleTagFor(p, lifeCircleColorIndex)}
                right={
                  !walk ? (
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--orange)" }}
                    >
                      步行待補
                    </span>
                  ) : stations.length === 0 ? (
                    <span className="text-xs text-[var(--dim)]">尚未選站</span>
                  ) : nearest && nearestWalk ? (
                    <>
                      <span
                        className="tnum block whitespace-nowrap text-[15px] font-extrabold leading-tight"
                        style={{
                          // 分級色深色版（橘／藍／灰字，深淺模式都可讀；
                          // 與地圖標籤邊框色同一分級、加站名文字區分）
                          color:
                            nearestWalk.minutes <= 5
                              ? "var(--orange)"
                              : nearestWalk.minutes <= 10
                                ? "var(--blue-tag)"
                                : "var(--dim)",
                        }}
                      >
                        {nearestWalk.minutes.toFixed(1)} 分
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--dim)]">
                        {nearest.name}
                      </span>
                    </>
                  ) : (
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--orange)" }}
                    >
                      步行待補
                    </span>
                  )
                }
              />
            );
          });
  /* 上方清除鈕（v1.35.0）：捷運地圖 tab 過濾區塊全部選項回
     預設——搜尋清空、五列篩選清空（全部）、成交時間回預設近
     1 年、金額顯示回單價、社區勾選回預設全選、捷運站回預設
     站群（北投＋新北投）、步行分鐘回預設 10 分鐘；只動本 tab，
     其他 tab 與地圖視角（縮放中心，重置位置另有按鈕）不動。
     偏好經各 setter 同步 session＋伺服器；車站回預設站群時
     setStations 會依距離自動移圖回該站群。 */
  const resetFiltersToDefault = () => {
    clearFilters();
    setWindowFilter("1y");
    setPriceMode("unit");
    saveSelection(coveredOrdered.map((p) => p.slug));
    setStations([...DEFAULT_STATION_IDS]);
    switchMinutes(10);
  };
  return (
    <>
      {/* 搜尋＋五列篩選與其他三 tab 共用同一張 HomeFilterCard
          （畫面一致、狀態獨立），篩選套用到地圖標籤與清單；
          選項母體只算有捷運站資料涵蓋的地區，沒有捷運的
          縣市／行政區／生活圈不出現 */}
      <HomeFilterCard
        ariaLabel="搜尋與過濾社區"
        className="mt-4"
        filterBar={filterBar}
        onClearAll={resetFiltersToDefault}
        clearAriaLabel="清除捷運地圖全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型清空，成交時間回近 1 年，金額回單價，社區勾選回全選，車站回北投與新北投，步行回 10 分鐘；其他分頁不受影響"
        extraActiveFilterCount={
          (windowFilter !== "all" ? 1 : 0) +
          // 車站選取與預設站群不同才算生效篩選（遠站未勾不算）。
          (enabledStations.join(",") !== DEFAULT_STATION_IDS.join(",")
            ? 1
            : 0)
        }
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商（地圖標籤與清單一起過濾）"
        filters={[
          {
            noun: "縣市",
            options: mapCityOptions,
            selected: cityFilter,
            allCount: coveredOrdered.length,
            onChange: setCityFilter,
            ariaLabel: "依縣市過濾社區與捷運地圖",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: setDistrictFilter,
            ariaLabel: "依行政區過濾社區與捷運地圖",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: setLifeCircleFilter,
            ariaLabel: "依生活圈過濾社區與捷運地圖",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: setBuilderFilter,
            ariaLabel: "依建商過濾社區與捷運地圖",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: setTypeFilter,
            ariaLabel: "依類型過濾社區與捷運地圖",
          },
        ]}
      >
        {/* 日期區間＋金額顯示：與房價比較同一 SellWindowRow
            （全部／近1/2/3年／自訂起訖年月，取消左套用右），
            預設近1年；只影響地圖標籤與清單的單價／總價範圍，
            不影響步行範圍與社區是否顯示。 */}
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">日期區間</h4>
            <InfoPopover label="捷運地圖日期區間與金額">
              <InfoBlock
                title="日期區間"
                items={[
                  "成交時間：全部／近 1／2／3 年，以今天往前推算",
                  "自訂區間：選成交起訖年月，含起訖月整月",
                  "預設近 1 年，與房價比較近1年同口徑",
                  "日期只到年月者以該月 15 日計",
                  "只影響標籤與清單金額，不影響步行範圍",
                  "區間內無成交的社區仍顯示在地圖與清單",
                ]}
              />
              <InfoBlock
                title="金額範圍"
                items={[
                  "展開標籤第二行：區間內最低～最高範圍",
                  "清單同時列範圍、中位數與筆數",
                  "只有 1 筆只寫單一數值",
                  "單價寫萬/坪（一位小數），總價寫萬（整數）",
                  "口徑與房價比較一致：排除特殊交易、解約",
                  "店面/一樓、透天、事務所、疑重複與無單價排除",
                  "單價與總價同一計入集合，筆數相同",
                ]}
              />
            </InfoPopover>
          </div>
          <SellWindowRow
            label="成交時間"
            noun="成交"
            value={windowFilter}
            onChange={setWindowFilter}
          />
          <PriceModeSegmented priceMode={priceMode} onChange={setPriceMode} />
          <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">
              成交時間：{compareSellWindowLabel(windowFilter)}・
              {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
            </strong>
            ，套用展開標籤與下方清單金額
            {priceState === "loading"
              ? "（金額載入中…）"
              : priceState === "error"
                ? "（金額載入失敗）"
                : ""}
          </p>
          {priceState === "error" && (
            <button
              type="button"
              aria-label="重試載入捷運地圖金額資料"
              onClick={() => void compare.refetch()}
              className="pressable h-9 rounded-full bg-[var(--surface2)] px-4 text-[13px] font-semibold text-[var(--accent)]"
            >
              重試載入金額
            </button>
          )}
        </div>
        {/* 社區選擇（比照獲利率／房價比較共用收合盒 template）：
            搜尋與五列篩選過濾勾選清單（scoped），勾選同步地圖
            標籤、分鐘計數與步行清單；篩選外已勾選保留。右側
            顯示已選車站較近一站步行分鐘，無資料寫待補。 */}
        <CommunitySelectionBox
          id="map-community-selection"
          open={selectionOpen}
          onToggleOpen={toggleSelectionOpen}
          selectedCount={selected.length}
          totalCount={coveredOrdered.length}
          filtering={filtering}
          visibleCount={scoped.length}
          visibleSelectedCount={visibleSelectedCount}
          hiddenSelectedCount={hiddenSelectedCount}
          allVisibleSelected={allVisibleSelected}
          onSelectVisible={selectVisible}
          onClear={() => saveSelection([])}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleSelectAll={toggleSelectAll}
        >
          {mapSelectionRows}
        </CommunitySelectionBox>
        {/* 捷運站多選＋步行分鐘（v1.19.1 移入搜尋卡）：全部
            篩選控制同一張卡，往下滑置頂展開直接用這張卡，
            不再另寫一份；地圖卡只留步行範圍與清單。 */}
        <StationPicker enabled={enabledStations} onChange={setStations} walkCommunities={walkCommunities} />
        {stations.length === 0 && (
          <div
            className="mt-3 rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed"
            style={{ background: "var(--orange-bg)", color: "var(--text)" }}
            role="status"
          >
            尚未選捷運站，地圖不顯示步行範圍；請至少選一站（點
            「捷運站」多選，可依路線整線勾選）。
          </div>
        )}
        <WalkMinutesSegmented minutes={minutes} counts={counts} onChange={switchMinutes} />
      </HomeFilterCard>
    <section aria-label="捷運地圖" className="mt-4">
      <div className="rounded-3xl bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">捷運步行範圍</h2>
          <InfoPopover label="步行範圍">
            <p>起點用捷運出口，不用站體中心；同一站多個出口的範圍先合併成一個聯集範圍，一站只畫一圈外框，出口之間的交界線不出現、填色不疊深。各站可同時顯示，每站一圈，邊框實線／虛線／點線依圖例區分；填色薄塗、底圖道路與地名可見。捷運站出口為黑底白字標記，逐出口顯示。勾選距目前畫面較遠的站（例如永安市場站）地圖會自動移到該站。</p>
            <p>步行時間選「全部」時，5／10／15 分鐘三種範圍同時顯示：內圈深橘是 5 分鐘、中圈藍是 10 分鐘、外圈淺黃是 15 分鐘，三色明度與色相拉開，圖例也有顏色名稱對照；單選任一分鐘則只顯示該範圍。</p>
            <p>算法：{WALK_METHOD}。邊界附近約差 1 分鐘都算正常。</p>
            <p>
              社區分鐘數逐一沿街道計算（較近的出口），清單標示出口與距離。
              目前車站有{WALK_STATIONS.map((st) => st.name).join("、")}，
              已算步行分鐘的社區 {walkCommunities.length} 個
              之後新增社區在車站步行範圍內，匯入時自動計算補上
              步行分鐘並自動加入社區選擇勾選，不用另外補資料；
              目前還沒有社區時，步行範圍照常顯示，請在聊天請
              Muse 新增社區，例如「請幫我新增○○社區」。
            </p>
            <p>
              標籤預設只顯示建案名稱，點標籤展開金額（步行分鐘與距離看下方清單）；
              展開金額與清單金額：上方日期區間（預設近1年）內的
              {priceMode === "unit" ? "單價" : "總價"}最低～最高範圍
              （清單另列中位與筆數），口徑與房價比較一致
              （排除特殊交易、解約、店面/一樓、透天、事務所、疑重複
              與無單價紀錄）；區間內無成交寫「區間內無成交」，社區仍顯示。
            </p>
            <p>
              上方「社區選擇」勾選要顯示的社區（比照獲利率／房價比較，
              預設全選、勾選記住）：取消勾選的社區不顯示在地圖標籤、
              分鐘計數與步行清單；搜尋與篩選過濾勾選清單，篩選外
              已勾選保留、清除篩選即回來。
            </p>
            <p>出口座標：臺北市開放資料「臺北捷運車站出入口座標」。</p>
            <p>{WALK_GENERATED_AT ? `計算日期：${WALK_GENERATED_AT}，預先算好存入 App，開頁不即時計算。` : "步行資料待補：新增社區匯入時自動計算。"}</p>
          </InfoPopover>
        </div>
        <p className="tnum mt-3 text-[13px] leading-snug text-[var(--dim)]">
          {stations.length === 0 ? (
            <>尚未選捷運站：選站後顯示步行範圍與社區分鐘。</>
          ) : (
            <>
              {stationNames}：較近一站 5 分鐘內 {counts.within5} 個、5–10
              分鐘 {counts.within10 - counts.within5} 個、超過 10 分鐘{" "}
              {counts.over10} 個（地圖顯示 {communities.length}{" "}
              個社區
              {selected.length === 0
                ? "，尚未勾選社區"
                : !allSelected
                  ? `，已勾選 ${selected.length}／${coveredOrdered.length} 個`
                  : ""}
              ）。
              {communities.length === 0
                ? "已選車站周邊目前尚無已勾選社區的步行資料，步行範圍照常顯示在地圖上。"
                : ""}
              {minutes === "all"
                ? "目前全部顯示：深橘 5 分鐘、藍 10 分鐘、淺黃 15 分鐘三範圍同時疊在地圖上。"
                : ""}
              各站可單看或一起看，雙指縮放、拖動平移，
              點建案標籤展開金額，點空白收合。
            </>
          )}
        </p>
        {(filtering || !allSelected) && (
          <div
            className="mt-3 rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed"
            style={{ background: "var(--orange-bg)", color: "var(--text)" }}
            role="status"
          >
            <p className="tnum">
              {filtering
                ? `符合目前篩選的社區共 ${scoped.length} 個，其中已勾選 ${visibleSelectedCount} 個，`
                : `已勾選 ${selected.length}／${coveredOrdered.length} 個社區，`}
              {communities.length} 個已有步行資料顯示在地圖與清單
              {stations.length > 0 && pendingWalkCount > 0
                ? `，${pendingWalkCount} 個到已選車站的步行資料待補（目前已算分鐘的社區共 ${walkCommunities.length} 個），待補社區不會出現在地圖標籤與清單，步行範圍照常顯示。`
                : "。"}
              {!allSelected &&
                (selected.length === 0
                  ? "尚未勾選任何社區，請在上方「社區選擇」勾選要顯示的社區。"
                  : "未勾選的社區不顯示在地圖標籤與清單。")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {filtering && (
                <button
                  type="button"
                  aria-label="清除捷運地圖篩選"
                  onClick={clearFilters}
                  className="pressable h-9 rounded-full bg-[var(--surface)] px-4 text-[13px] font-semibold text-[var(--accent)]"
                >
                  清除篩選
                </button>
              )}
              {!allSelected && (
                <button
                  type="button"
                  aria-label={`全選全部社區（共 ${coveredOrdered.length} 個）`}
                  onClick={() =>
                    saveSelection(coveredOrdered.map((p) => p.slug))
                  }
                  className="pressable h-9 rounded-full bg-[var(--surface)] px-4 text-[13px] font-semibold text-[var(--accent)]"
                >
                  全選全部社區
                </button>
              )}
            </div>
          </div>
        )}
        <div className="relative mt-3 overflow-hidden rounded-2xl border border-[var(--border)]">
          {mapUnavailable ? (
            <StaticWalkMap
              communities={communities}
              allCommunities={walkCommunities}
              stations={stations}
              center={center}
              minutes={minutes}
              selectedSlug={selectedSlug}
              initialView={staticView}
              onViewChange={saveStaticView}
              onToggleSelect={toggleSelectSlug}
              onBlankClick={() => setSelectedSlug(null)}
              onRetry={resetView}
            />
          ) : (
            <>
              <div {...mapGestureHandlers}>
              <MapViewer
                key={resetKey}
                places={places}
                overlays={overlays}
                baseStyle={darkMap ? "dark" : "light"}
                center={center}
                zoom={zoom}
                selectedIndex={markerPulse ? -1 : selectedPlaceIndex}
                onSelectPlace={(index) => {
                  // 點空白或出口：收合；點建案：展開，再點同一個收合，
                  // 點別的建案前一個自動恢復只顯示名稱。
                  if (index == null || index >= walkCommunities.length) {
                    setSelectedSlug(null);
                    return;
                  }
                  const slug = walkCommunities[index]?.slug;
                  if (slug == null || !visibleBySlug.has(slug)) {
                    setSelectedSlug(null);
                    return;
                  }
                  toggleSelectSlug(slug);
                }}
                onUnavailable={() => setMapUnavailable(true)}
                /* 不傳 tooltip（v1.16.9 使用者截圖紅圈）：步行範圍
                   多邊形不再跳「站名步行 X 分鐘範圍」黑底提示；
                   範圍說明看上方分鐘切換與下方圖例即可。靜態
                   備援底圖本就無此提示，兩邊一致。 */
                marker={(place, index, isSelected) => {
                  if (index >= walkCommunities.length) {
                    const exit = exitsFlat[index - walkCommunities.length];
                    if (!exit || !enabledStations.includes(exit.station.id))
                      return "";
                    return (
                      `<div style="position:relative;width:0;height:0">` +
                      `<span style="position:absolute;left:-8px;top:-8px;width:16px;height:16px;border-radius:4px;background:${EXIT_MARKER.bg};border:2.5px solid ${EXIT_MARKER.border};box-shadow:0 2px 8px rgba(0,0,0,.45)"></span>` +
                      `<span style="position:absolute;left:${exit ? exitLabelOffset(exit.station, exit.no).dx : 0}px;top:${exit ? exitLabelOffset(exit.station, exit.no).dy : -20}px;transform:translate(-50%,-50%);white-space:nowrap;background:${EXIT_MARKER.bg};color:${EXIT_MARKER.text};font-size:12px;font-weight:800;line-height:1;padding:5px 9px;border-radius:999px;border:2px solid ${EXIT_MARKER.border};box-shadow:0 2px 8px rgba(0,0,0,.45)">${escapeHtmlText(place.label)}</span>` +
                      `</div>`
                    );
                  }
                  const slug = walkCommunities[index]?.slug;
                  const c = slug == null ? undefined : visibleBySlug.get(slug);
                  if (!c) return "";
                  const expanded = isSelected && selectedSlug === c.slug;
                  const tier = walkTierStyle(c.walkInfo.minutes);
                  const off = labelOffsetBySlug.get(c.slug) ?? { dx: 0, dy: -18 };
                  const leader =
                    Math.hypot(off.dx, off.dy) > 26
                      ? `<svg style="position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none"><line x1="0" y1="0" x2="${off.dx}" y2="${off.dy}" stroke="rgba(60,60,67,.55)" stroke-width="1"/></svg>`
                      : "";
                  /* 整個膠囊都是可點範圍（v1.16.4）：外層透明
                     hit span 帶 data-walk-slug、padding 外擴
                     熱區（上下各 +9px、左右各 +10px，translate
                     依含 padding 整體置中、膠囊不移位），外層
                     輕點辨識靠 data 屬性認
                     建案；位置色點同樣可點。重疊時 DOM 最上層
                     （展開中 zIndex 最高）先接到點擊。 */
                  const slugAttr = escapeHtmlText(c.slug);
                  return (
                    `<div style="position:relative;width:0;height:0">` +
                    leader +
                    `<span data-walk-slug="${slugAttr}" style="position:absolute;left:-12px;top:-12px;width:24px;height:24px;cursor:pointer;-webkit-tap-highlight-color:transparent"><span style="position:absolute;left:7px;top:7px;width:10px;height:10px;border-radius:999px;background:${tier.bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span></span>` +
                    `<span data-walk-slug="${slugAttr}" style="position:absolute;left:${off.dx}px;top:${off.dy}px;transform:translate(-50%,-50%);display:block;padding:9px 10px;cursor:pointer;-webkit-tap-highlight-color:transparent">` +
                    (expanded
                      ? `<span style="display:flex;flex-direction:column;align-items:center;white-space:nowrap;background:rgba(255,255,255,.97);color:#1c1c1e;padding:4px 8px;border-radius:12px;border:2.5px solid #000;box-shadow:0 4px 14px rgba(0,0,0,.35)"><span style="display:flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;line-height:1.25"><span style="width:7px;height:7px;border-radius:999px;background:${tier.bg};box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)"></span>${escapeHtmlText(c.name)}</span><span style="font-size:10.5px;font-weight:700;line-height:1.25${c.priceMuted ? ";opacity:.6" : ""}">${escapeHtmlText(c.priceText)}</span></span>`
                      : `<span style="display:flex;align-items:center;gap:4px;white-space:nowrap;background:rgba(255,255,255,.96);color:#1c1c1e;padding:3px 7px;border-radius:12px;border:1.5px solid ${tier.border};box-shadow:0 1px 5px rgba(0,0,0,.28);font-size:11.5px;font-weight:700;line-height:1.25"><span style="width:7px;height:7px;border-radius:999px;background:${tier.bg};box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)"></span>${escapeHtmlText(c.name)}</span>`) +
                    `</span></div>`
                  );
                }}
                className="h-[540px] w-full"
                style={{ height: 540 }}
              />
              </div>
              {/* 縮放加減用 MapViewer 原生控制（右側），左上只留
                  重置位置一顆、與原生加減分開排，不另外加加減
                  （v1.16.1）；標籤避讓障礙區同步涵蓋這顆膠囊 */}
              <div className="absolute left-3 top-3 overflow-hidden rounded-full shadow-lg">
                <button
                  type="button"
                  aria-label="重置位置（回到預設視角）"
                  onClick={resetView}
                  className="glass pressable flex h-11 items-center gap-1.5 px-3.5 text-[13px] font-bold text-[var(--accent)]"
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
                  重置位置
                </button>
              </div>
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--dim)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[5].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[5].line}` }} />
            {WALK_LAYER_STYLE[5].colorName}＝5 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[10].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[10].line}` }} />
            {WALK_LAYER_STYLE[10].colorName}＝10 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded" style={{ background: WALK_LAYER_STYLE[15].legendFill, border: `1.5px solid ${WALK_LAYER_STYLE[15].line}` }} />
            {WALK_LAYER_STYLE[15].colorName}＝15 分鐘範圍
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-flex items-center rounded-full border-2 border-white px-[7px] py-[3px] text-[10px] font-extrabold leading-none text-white shadow"
              style={{ background: EXIT_MARKER.bg }}
            >
              出口
            </span>
            黑底白字＝捷運站出口
          </span>
          {stations.map((st) => (
            <span key={st.id} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{
                  background: st.lineColor,
                  boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
                }}
              />
              <span
                aria-hidden
                className={`inline-block w-6 border-t-[2.5px] border-[var(--text)] ${st.lineStyle === "dashed" ? "border-dashed" : st.lineStyle === "dotted" ? "border-dotted" : "border-solid"}`}
              />
              {walkLineStyleLabel(st.lineStyle)}＝{st.name}（
              {st.line}）
            </span>
          ))}
          {minutes === "all" && (
            <span className="font-semibold text-[var(--text)]">
              全部顯示中：內圈深橘 5 分鐘、中圈藍 10 分鐘、外圈淺黃 15 分鐘
            </span>
          )}
          <span>一站一圈：同站多個出口合併成一個範圍，只畫一圈外框</span>
          <span>標籤白底深字只顯示名稱，邊框與色點：橘 5 分內、藍 5–10 分、灰超過 10 分</span>
          <span>
            點標籤展開{compareSellWindowLabel(windowFilter)}
            {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
            ，點空白收合
          </span>
        </div>
      </div>
      <div
        className="mt-4 rounded-3xl bg-[var(--surface)] p-4"
        data-pagination-anchor-fallback
      >
        <h3 className="tnum text-base font-bold">
          社區步行分鐘（{stationNames || "尚未選站"}）
          <span className="ml-2 text-sm font-semibold text-[var(--dim)]">
            共 {communities.length} 個
            {filtering || !allSelected
              ? `（已勾選 ${visibleSelectedCount}／顯示中 ${scoped.length} 個）`
              : ""}
          </span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
          每列同時列到已選各站的分鐘與距離；搜尋、過濾與社區選擇在上方篩選卡，
          套用到地圖標籤與本清單。金額為{compareSellWindowLabel(windowFilter)}
          {priceMode === "unit" ? "單價範圍（萬/坪）" : "總價範圍（萬）"}
          、中位與筆數，範圍與展開標籤同一數字。點列展開地圖標籤並高亮，再點同一列進社區頁；
          點地圖標籤時清單自動跳到該社區所在頁。
        </p>
        {/* 排序區（與成交明細同款：標題＋分隔線、摘要膠囊吃滿
            整排；v1.30.0 換跨工具共用 MultiSortPanel，多條件
            疊加、拖曳調優先序、組合記住照舊） */}
        <div className="mt-3 flex items-center gap-2">
          <h4 className="shrink-0 text-xs font-bold text-[var(--dim)]">排序</h4>
          <span aria-hidden className="flex-1 border-t border-[var(--border)]" />
        </div>
        <div className="relative mt-2 flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1 has-[[data-floating-panel]]:z-[80] [&>div>button]:w-full [&>div>button]:justify-center">
            <MultiSortPanel
              options={walkSortOptions}
              value={walkSort}
              onChange={(v) => applyWalkSort(v as WalkSortRule[])}
              defaultSummary="預設（步行分鐘近到遠）"
              panelLabel="步行清單排序條件"
            />
          </div>
        </div>
        {communities.length === 0 && (
          <p className="tnum py-6 text-center text-sm leading-relaxed text-[var(--dim)]" role="status">
            {stations.length === 0
              ? "尚未選捷運站，請至少選一站看社區步行分鐘。"
              : selected.length === 0
                ? "尚未勾選社區，請在上方「社區選擇」勾選要顯示在地圖與清單的社區。"
                : scoped.length === 0
                  ? `目前篩選下沒有社區，${stationNames}步行範圍照常顯示在地圖上；清除篩選看全部社區。`
                  : visibleSelectedCount === 0
                    ? `符合篩選的 ${scoped.length} 個社區都未勾選，請在上方「社區選擇」勾選，或清除篩選看已勾選社區。`
                    : `已勾選的 ${visibleSelectedCount} 個社區到${stationNames}的步行資料待補（目前已算分鐘的社區共 ${walkCommunities.length} 個），步行範圍照常顯示在地圖上。`}
          </p>
        )}
        <div className="mt-2 divide-y divide-[var(--border)]">
          {pagedCommunities.map((c, i) => {
            const isSelected = selectedSlug === c.slug;
            return (
              <button
                key={c.slug}
                type="button"
                aria-label={`${c.name}，${stations.filter((st) => c.walk[st.id] != null).map((st) => `到${st.name}步行 ${c.walk[st.id]?.minutes.toFixed(1)} 分鐘`).join("、")}，${compareSellWindowLabel(windowFilter)}${priceMode === "unit" ? "單價" : "總價"}${c.priceText}${c.price && !c.priceMuted ? `，${c.price[priceMode].count} 筆` : ""}${isSelected ? "，再點進社區頁" : "，點按展開地圖標籤"}`}
                onClick={() => (isSelected ? onOpen(c.slug) : setSelectedSlug(c.slug))}
                className="pressable flex w-full items-center gap-3 py-3 text-left"
                style={
                  isSelected
                    ? {
                        background: "var(--surface2)",
                        borderRadius: 14,
                        paddingLeft: 10,
                        paddingRight: 10,
                        boxShadow: "inset 0 0 0 2px var(--accent)",
                      }
                    : undefined
                }
              >
                <span className="tnum w-7 shrink-0 text-center text-sm font-bold text-[var(--dim)]">
                  {(walkPerPage === 0 ? 0 : (walkSafePage - 1) * walkPerPage) + i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold leading-snug">{c.name}</span>
                    <PropertyTypeTag type={c.propertyType} compact />
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--dim)]">
                    {c.address}
                  </span>
                  <span
                    className="tnum mt-1 block text-[13px] font-bold leading-snug"
                    style={
                      c.priceMuted ? { color: "var(--dim)" } : undefined
                    }
                  >
                    {priceMode === "unit" ? "單價 " : "總價 "}
                    {c.priceText}
                    {c.price && !c.priceMuted && c.price[priceMode].median != null
                      ? `・中位${walkPriceValue(priceMode, c.price[priceMode].median)}・${c.price[priceMode].count}筆`
                      : ""}
                    <span className="font-semibold text-[var(--dim)]">
                      （{compareSellWindowLabel(windowFilter)}）
                    </span>
                  </span>
                  <span className="tnum mt-1 flex flex-wrap gap-1.5">
                    {stations.filter((st) => c.walk[st.id] != null).map((st) => {
                      const w = c.walk[st.id];
                      if (!w) return null;
                      const nearest = c.walkInfo.stationId === st.id;
                      const stTier = walkTierStyle(w.minutes);
                      return (
                        <span
                          key={st.id}
                          className="rounded-full px-2 py-0.5 text-xs font-semibold"
                          style={
                            nearest
                              ? {
                                  background: stTier.bg,
                                  color: stTier.text,
                                  border: `1.5px solid ${stTier.border}`,
                                }
                              : {
                                  color: "var(--dim)",
                                  border: "1.5px solid var(--border)",
                                }
                          }
                        >
                          <span
                            aria-hidden
                            className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
                            style={{
                              background: st.lineColor,
                              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.2)",
                            }}
                          />
                          {st.name} {w.minutes.toFixed(1)} 分・{w.distanceM} 公尺・出口{w.exit}
                        </span>
                      );
                    })}
                  </span>
                </span>
                <span aria-hidden className="shrink-0 text-[var(--dim)]"><ChevronIcon dir="right" /></span>
              </button>
            );
          })}
        </div>
        {/* 分頁區與清單同卡片（共用 Pagination）：預設每頁 10 筆、
            可選 10／30／50／全部，顯示範圍與總筆數，換頁不跳位 */}
        {communities.length > 0 && (
          <PaginationBar
            barId="walk-pagination-bar"
            page={walkSafePage}
            totalPages={walkTotalPages}
            total={sortedCommunities.length}
            perPage={walkPerPage}
            onPage={changeWalkPage}
            onPerPage={changeWalkPerPage}
            onCaptureAnchor={captureWalkAnchor}
          />
        )}
        <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
          步行範圍與分鐘：{WALK_METHOD}{WALK_GENERATED_AT ? `（${WALK_GENERATED_AT} 計算）` : "（待補）"}。
          底圖與路網資料 © OpenStreetMap contributors。
        </p>
      </div>
      {/* 生活機能分析 template（v1.23.0）：頁面最底部，選取車站
          與設定 stationIds 有交集才顯示（北投或新北投任一站，
          兩站都選只一份、都沒選整區隱藏）；切換只增減本區，
          地圖不重掛、捲動不跳位。 */}
      {LIVING_AMENITY_CONFIGS.filter((c) =>
        c.stationIds.some((id) => enabledStations.includes(id)),
      ).map((c) => (
        <LivingAmenityAnalysis
          key={c.id}
          config={c}
          savedPrefs={savedPrefs}
          savePref={saveMapPref}
          toast={toast}
          screenshotTitle={`${c.areaLabel} ${c.communities.length} 社區${c.title}`}
        />
      ))}
    </section>
    </>
  );
}, homeTabPropsEqual);

