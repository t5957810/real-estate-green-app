/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { fluidTitleFontSize, fmtInt, metricFontSize, profitColor, signedArrow, signedPct, signedWan } from "../lib/format";
import { readViewState, updateViewState } from "../lib/prefs";
import { LAYOUT_CATEGORIES, LAYOUT_ORDER_ALL, SPECIAL_STRIPES, aliasValues, buildHistory, buyWindowOptionsOf, compareBuyWindowDetail, displayLayoutLabel, filterResaleStatsByLayout, filterResaleStatsByTime, kingBasisValue, pickResaleKing, resaleProfitStats, resolveStructure, timeWindowConditionText, unitText } from "../lib/tx";

import { type BuildingStructure, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type CompareTableSort, DEFAULT_COMPARE_BUY_WINDOW, type HomeData, type HomeProject, type OpenCellTarget, type ProjInfo, type ResalePair, type ResaleProfitStats, type Tx } from "../types";
import { InfoBlock, knownPropertyType } from "./BasicInfo";
import { CommunitySelectionBox, CommunitySelectionRow, type CompareRow, CompareSortHeaderButton, CompareSortSummary, CopyProjectNameButton, KingTradeLines, LAYOUT_MATRIX_NAME_COL_REM, LayoutMatrixTable, NoDataFilterNote, RankingBarRow, StatusFilterSegmented, TimeWindowControls, communityDot, estTextPx, lifeCircleLineFor, lifeCircleTagFor, lowCountBadgeFor, nextCompareTableSort, normalizeCompareTableSort, sectionHead, sortCompareTableRows, useRestoredState } from "./CompareShared";
import { type FilterOption, HOME_COMPARE_BUILDER_KEY, HOME_COMPARE_CITY_KEY, HOME_COMPARE_DISTRICT_KEY, HOME_COMPARE_KEY, HOME_COMPARE_LAYOUT_KEY, HOME_COMPARE_LIFE_CIRCLE_KEY, HOME_COMPARE_QUERY_KEY, HOME_COMPARE_RESALE_KEY, HOME_COMPARE_SELECTION_OPEN_KEY, HOME_COMPARE_TABLE_SORT_KEY, HOME_COMPARE_TYPE_KEY, type HomeFilterBarControl, HomeFilterCard, builderLabel, builderOptionsFor, districtOptionsFor, homeTabPropsEqual, lifeCircleValueOf, matchesBuilder, matchesCity, matchesDistrict, matchesLifeCircle, matchesType, normalizeMultiSelection, typeOptionsFor } from "./HomeFilter";
import { InfoPopover } from "./InfoPopover";

import { SectionScreenshotButton, SectionScreenshotTitle } from "./SectionScreenshot";
import { CrownIcon, KingBasisSegmented, SignedPill, UnitLabel } from "./TxBadges";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

export const ProfitCompare = memo(function ProfitCompare({
  ordered,
  cityOptions,
  lifeCircleColorIndex,
  savedSelection,
  savedSelectionOpen,
  savedCity,
  savedDistrict,
  savedLifeCircle,
  savedBuilder,
  savedType,
  savedLayout,
  savedQuery,
  savedResale,
  savedTableSort,
  sellWindow,
  buyWindow,
  onSellWindowChange,
  onBuyWindowChange,
  kingBasis,
  onKingBasisChange,
  favorites,
  onToggleFavorite,
  filterBar,
  toast,
  onOpen,
}: {
  ordered: HomeProject[];
  cityOptions: FilterOption[];
  /** 生活圈顏色（與主頁卡片標籤、主頁篩選面板同一色）。 */
  lifeCircleColorIndex: Map<string, number>;
  savedSelection: string[] | null;
  /** 社區選擇盒子展開狀態還原值；null＝未存過或資料未載入。 */
  savedSelectionOpen: boolean | null;
  /** 伺服器偏好還原值；null＝偏好不存在或首頁資料尚未載入。 */
  savedCity: string[] | null;
  savedDistrict: string[] | null;
  savedLifeCircle: string[] | null;
  savedBuilder: string[] | null;
  savedType: string[] | null;
  savedLayout: string[] | null;
  savedQuery: string | null;
  savedResale: "all" | "has" | "none" | null;
  /** 比較表排序還原值；null＝未存過或資料未載入（預設中位獲利率由大到小）。 */
  savedTableSort: CompareTableSort[] | null;
  /** 外層時間條件（App 層狀態，存伺服器偏好；進社區頁帶入為起始值，
   *  社區內改選不回寫這裡）。 */
  sellWindow: CompareSellWindow;
  buyWindow: CompareBuyWindow;
  onSellWindowChange: (v: CompareSellWindow) => void;
  onBuyWindowChange: (v: CompareBuyWindow) => void;
  /** 獲利王／賠售王排名基準（App 層共用狀態，與社區頁同一份偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 我的最愛 slug 陣列（Home 持有，與社區列表同一份）。 */
  favorites: string[];
  onToggleFavorite: (slug: string) => void;
  /** 置頂搜尋卡縮起控制（Home 持有、四 tab 共用，轉交 HomeFilterCard）。 */
  filterBar: HomeFilterBarControl;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  onOpen: (slug: string, target?: OpenCellTarget) => void;
}) {
  const queryClient = useQueryClient();
  const compare = useQuery({
    queryKey: ["profit-compare"],
    queryFn: () => api.getProfitCompare({}),
    staleTime: 60_000,
    // v1.12.41：拿掉 60 秒閒置輪詢（整頁重繪像重整）；背景匯入
    // 完成時首頁社區簽名變動會連動失效本查詢，回前景／切 tab
    // 同步與手動重新整理也涵蓋。focus／重連不自動重抓。
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // 偏好寫入共用：同步更新首頁查詢快取（切 tab 回來不讀到舊值）＋
  // 寫伺服器偏好；保存失敗才跳 toast，瀏覽選擇操作成功不跳。
  const saveComparePref = (key: string, value: unknown, errorText: string) => {
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [key]: value } } : old,
    );
    void api.setPreference({ key, value }).catch(() => {
      toast("error", errorText);
    });
  };
  // 勾選：session 優先、次伺服器偏好；都沒有（第一次）預設全選。
  // 首頁資料晚到時（重開 App 直接還原比較 tab）伺服器偏好才進來，
  // 使用者尚未動過勾選就套用還原值，不卡在預設全選。
  const selectionTouchedRef = useRef(readViewState().compareSelection != null);
  const [storedSelection, setStoredSelection] = useState<string[] | null>(
    () => readViewState().compareSelection ?? savedSelection,
  );
  useEffect(() => {
    if (!selectionTouchedRef.current && savedSelection != null)
      setStoredSelection(savedSelection);
  }, [savedSelection]);
  const selected = useMemo(() => {
    const existing = new Set(ordered.map((p) => p.slug));
    return storedSelection == null
      ? ordered.map((p) => p.slug)
      : storedSelection.filter((s) => existing.has(s));
  }, [ordered, storedSelection]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const removedSelectionRef = useRef<Set<string>>(new Set());
  const saveSelection = (next: string[]) => {
    selectionTouchedRef.current = true;
    for (const slug of selected)
      if (!next.includes(slug)) removedSelectionRef.current.add(slug);
    for (const slug of next) removedSelectionRef.current.delete(slug);
    setStoredSelection(next);
    updateViewState({ compareSelection: next });
    saveComparePref(HOME_COMPARE_KEY, next, "勾選保存失敗，下次開啟可能未還原");
  };
  const toggle = (slug: string) =>
    saveSelection(
      selectedSet.has(slug)
        ? selected.filter((s) => s !== slug)
        : [...selected, slug],
    );

  /* 選項即時對帳（小工具設計 Skill v1.63.0 通則）：資料更新時
     既有選項跟著更新，不拿舊偏好快照擋新選項。新社區在同一
     session 首次出現（匯入完成、首頁資料局部更新）自動加入
     勾選；伺服器偏好被首次匯入自動加入的新 slug 也合併進來。
     使用者手動取消過的 slug 記在 removedSelectionRef，更新或
     偏好重抓都不重新加回；消失的 slug 由 selected 過濾清理。 */
  const knownSlugsRef = useRef<Set<string> | null>(null);
  const saveSelectionRef = useRef(saveSelection);
  saveSelectionRef.current = saveSelection;
  useEffect(() => {
    const slugs = ordered.map((p) => p.slug);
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
  }, [ordered, storedSelection]);
  useEffect(() => {
    if (savedSelection == null || storedSelection == null) return;
    const additions = savedSelection.filter(
      (slug) =>
        !storedSelection.includes(slug) &&
        !removedSelectionRef.current.has(slug) &&
        ordered.some((p) => p.slug === slug),
    );
    if (additions.length > 0)
      saveSelectionRef.current([...storedSelection, ...additions]);
  }, [savedSelection, storedSelection, ordered]);
  /* 社區選擇收合盒子（v1.9.87）：勾選清單（含全選顯示中／清除、
     全選全部列與內部捲軸）收進可收合區塊，篩選列與時間區間留在
     盒外（影響結果，收合時仍看得到、已選數量即時更新）。
     展開狀態存伺服器偏好；未存過時已有勾選偏好預設收合、
     首次無偏好預設展開。首頁資料晚到時使用者尚未切換就套用還原值。 */
  const selectionOpenTouchedRef = useRef(false);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(
    () =>
      savedSelectionOpen ??
      (savedSelection == null && readViewState().compareSelection == null),
  );
  useEffect(() => {
    if (selectionOpenTouchedRef.current) return;
    if (savedSelectionOpen != null) setSelectionOpen(savedSelectionOpen);
    else if (savedSelection != null) setSelectionOpen(false);
  }, [savedSelectionOpen, savedSelection]);
  const toggleSelectionOpen = () => {
    selectionOpenTouchedRef.current = true;
    const next = !selectionOpen;
    setSelectionOpen(next);
    saveComparePref(
      HOME_COMPARE_SELECTION_OPEN_KEY,
      next,
      "社區選擇展開狀態保存失敗，下次開啟可能未還原",
    );
  };

  /* 時間區間（轉手＋買入，AND）：App 層狀態（存伺服器偏好），
     進社區頁帶入為起始值，社區內改選不回寫這裡。 */
  const setSellWindow = onSellWindowChange;
  const setBuyWindow = onBuyWindowChange;
  const timeWindowActive = sellWindow !== "all" || buyWindow !== "all";

  // 各社區轉手統計（與社區頁同一支 resaleProfitStats）：先算未套
  // 時間區間的 baseStats（買入時間下拉選項組數由此產生），
  // 再套轉手＋買入兩條件（AND）得到 rowsBySlug，長條圖、比較表、
  // 房型價差、獲利王／賠售王與勾選列共用同一口徑。
  const baseRowsBySlug = useMemo(() => {
    const txsBySlug = new Map(
      (compare.data?.projects ?? []).map((p) => [p.slug, p.transactions]),
    );
    const map = new Map<
      string,
      {
        project: HomeProject;
        baseStats: ResaleProfitStats;
        structure: BuildingStructure;
        colorIndex: number;
      }
    >();
    ordered.forEach((project, index) => {
      const txs: Tx[] = (txsBySlug.get(project.slug) ?? []).map((t) => ({
        ...t,
        totalFloors: null,
        halls: null,
        baths: null,
        landPing: null,
      }));
      map.set(project.slug, {
        project,
        baseStats: resaleProfitStats(buildHistory(txs), project.slug),
        structure: resolveStructure(project.data as unknown as ProjInfo, [], txs),
        colorIndex: index % 9,
      });
    });
    return map;
  }, [compare.data, ordered]);

  /* 房型多選（v1.39.0 使用者要求，比照房價比較同款面板）：
     1房／2房／3房／4房以上（現有房型分類 LAYOUT_CATEGORIES，
     4房以上合併；格局未顯示有轉手組時另列一項，全選才等於
     全部）。未選＝全部房型，與縣市等其他多選同語意；轉手組層
     過濾（不移除社區），與轉手／買入時間 AND，排名、比較表、
     房型矩陣、獲利王／賠售王、賺賠平占比與勾選列組數共用同一
     份統計。獲利率頁獨立偏好、session＋伺服器保存，清除回全部。 */
  const [layoutFilter, setLayoutState] = useRestoredState<string[]>(
    normalizeMultiSelection(readViewState().compareLayout) ?? savedLayout ?? [],
    savedLayout,
    readViewState().compareLayout != null,
  );
  const setLayoutFilter = (v: string[]) => {
    setLayoutState(v);
    updateViewState({ compareLayout: v });
    saveComparePref(
      HOME_COMPARE_LAYOUT_KEY,
      v,
      "房型過濾保存失敗，下次開啟可能未還原",
    );
  };
  const hasUnknownLayout = useMemo(
    () =>
      [...baseRowsBySlug.values()].some((base) =>
        base.baseStats.pairs.some((pair) => pair.layout === "格局未顯示"),
      ),
    [baseRowsBySlug],
  );
  const layoutValues: string[] = [
    ...LAYOUT_CATEGORIES,
    ...(hasUnknownLayout ? ["格局未顯示"] : []),
  ];
  const activeLayouts = layoutValues.filter((v) => layoutFilter.includes(v));
  const activeLayoutKey = activeLayouts.join("\u0000");
  const layoutActive = activeLayouts.length > 0;
  const conditionActive = timeWindowActive || layoutActive;

  const rowsBySlug = useMemo(() => {
    /* 時間條件過濾與社區頁共用同一支 filterResaleStatsByTime，
       再套房型多選（filterResaleStatsByLayout）；兩者皆未套時
       直接用 baseStats，數字與改版前一致。basePairCount 保留
       全部房型組數，區分尚無轉手／無符合轉手。 */
    const layouts =
      activeLayoutKey === "" ? [] : activeLayoutKey.split("\u0000");
    const map = new Map<string, CompareRow>();
    for (const [slug, base] of baseRowsBySlug) {
      map.set(slug, {
        project: base.project,
        stats: filterResaleStatsByLayout(
          filterResaleStatsByTime(base.baseStats, sellWindow, buyWindow),
          layouts,
          slug,
        ),
        basePairCount: base.baseStats.pairs.length,
        structure: base.structure,
        colorIndex: base.colorIndex,
      });
    }
    return map;
  }, [baseRowsBySlug, sellWindow, buyWindow, activeLayoutKey]);

  // 搜尋/縣市/行政區/生活圈/建商/轉手過濾同時套勾選清單與底下比較結果
  //（長條圖、比較表、各房型價差、獲利王/賠售王）：結果只列同時
  // 符合目前篩選且已勾選的社區，篩選外的已選暫不列入、勾選保留，
  // 清除篩選即回來。搜尋／縣市／行政區／生活圈／建商／轉手過濾都存伺服器
  // 偏好＋session：離開再回來、重整、
  // 關掉重開都記住（先前只存 session，新工作階段就遺失）。
  // 還原優先序：session（本次操作最新）→ 伺服器偏好 → 預設；
  // 首頁資料晚到時，使用者尚未動過該項就套用伺服器還原值。
  const queryTouchedRef = useRef(readViewState().compareQuery != null);
  const [query, setQueryState] = useState(
    () => (readViewState().compareQuery ?? savedQuery ?? "").trim(),
  );
  useEffect(() => {
    if (!queryTouchedRef.current && savedQuery != null)
      setQueryState(savedQuery.trim());
  }, [savedQuery]);
  // 搜尋打字 debounce 寫伺服器，避免每打一字就送一次；離開頁面時
  // 把尚未寫入的最新字串補寫，不遺失。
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
    queryClient.setQueryData<HomeData>(["home"], (old) =>
      old ? { ...old, prefs: { ...old.prefs, [HOME_COMPARE_QUERY_KEY]: pending } } : old,
    );
    void api
      .setPreference({ key: HOME_COMPARE_QUERY_KEY, value: pending })
      .catch(() => {
        toast("error", "搜尋保存失敗，下次開啟可能未還原");
      });
  }, [queryClient, toast]);
  useEffect(() => flushQuerySave, [flushQuerySave]);
  const setQuery = (v: string) => {
    queryTouchedRef.current = true;
    setQueryState(v);
    updateViewState({ compareQuery: v });
    pendingQueryRef.current = v;
    if (querySaveTimerRef.current != null)
      window.clearTimeout(querySaveTimerRef.current);
    querySaveTimerRef.current = window.setTimeout(flushQuerySave, 600);
  };
  const cityTouchedRef = useRef(readViewState().compareCity != null);
  const [cityFilter, setCityFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareCity) ?? savedCity ?? [],
  );
  useEffect(() => {
    if (!cityTouchedRef.current && savedCity != null) setCityFilterState(savedCity);
  }, [savedCity]);
  const setCityFilter = (v: string[]) => {
    cityTouchedRef.current = true;
    setCityFilterState(v);
    updateViewState({ compareCity: v });
    saveComparePref(HOME_COMPARE_CITY_KEY, v, "縣市過濾保存失敗，下次開啟可能未還原");
  };
  // 記住的縣市若已不存在（社區刪除/更名）不套用，偏好保留。
  const activeCities = cityOptions
    .map((o) => o.value)
    .filter((v) => cityFilter.includes(v));
  const activeCityKey = activeCities.join("\u0000");
  /* 行政區過濾多選（與縣市連動）：選了縣市只列該縣市行政區，
     未選列全部並標縣市；已選但不在目前縣市範圍的保留偏好不套用。
     過濾清單與結果，不動已勾選社區。 */
  const districtTouchedRef = useRef(readViewState().compareDistrict != null);
  const [districtFilter, setDistrictFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareDistrict) ??
      savedDistrict ??
      [],
  );
  useEffect(() => {
    if (!districtTouchedRef.current && savedDistrict != null)
      setDistrictFilterState(savedDistrict);
  }, [savedDistrict]);
  const setDistrictFilter = (v: string[]) => {
    districtTouchedRef.current = true;
    setDistrictFilterState(v);
    updateViewState({ compareDistrict: v });
    saveComparePref(
      HOME_COMPARE_DISTRICT_KEY,
      v,
      "行政區過濾保存失敗，下次開啟可能未還原",
    );
  };
  const districtScoped = ordered.filter((p) => matchesCity(p, activeCities));
  // 只選一個縣市時行政區標籤不帶縣市；未選或選多個縣市標「縣市・行政區」。
  const districtOptions = districtOptionsFor(
    districtScoped,
    activeCities.length !== 1,
  );
  const activeDistricts = districtOptions
    .map((o) => o.value)
    .filter((v) => districtFilter.includes(v));
  const activeDistrictKey = activeDistricts.join("\u0000");
  /* 生活圈過濾多選（比照主頁）：選項依社區順序首次出現、附數量與色點，
     依已選縣市／行政區範圍縮小；已選但不在範圍內的保留偏好不套用、
     換回範圍再套用。過濾清單與結果，不動已選社區。 */
  const lifeCircleOf = lifeCircleValueOf;
  const lifeCircleTouchedRef = useRef(readViewState().compareLifeCircle != null);
  const [lifeCircleFilter, setLifeCircleFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareLifeCircle) ??
      savedLifeCircle ??
      [],
  );
  useEffect(() => {
    if (!lifeCircleTouchedRef.current && savedLifeCircle != null)
      setLifeCircleFilterState(savedLifeCircle);
  }, [savedLifeCircle]);
  const setLifeCircleFilter = (v: string[]) => {
    lifeCircleTouchedRef.current = true;
    setLifeCircleFilterState(v);
    updateViewState({ compareLifeCircle: v });
    saveComparePref(
      HOME_COMPARE_LIFE_CIRCLE_KEY,
      v,
      "生活圈過濾保存失敗，下次開啟可能未還原",
    );
  };
  const lifeCircleOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of ordered) {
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
  }, [ordered, activeCityKey, activeDistrictKey, lifeCircleColorIndex]);
  const districtFilteredCount = districtScoped.filter((p) =>
    matchesDistrict(p, activeDistricts),
  ).length;
  const activeLifeCircles = lifeCircleOptions
    .map((o) => o.value)
    .filter((v) => lifeCircleFilter.includes(v));
  /* 建商過濾多選：面板選項依目前縣市／行政區／生活圈範圍縮小（數量同口徑），
     已選但不在範圍內的建商保留偏好不套用；過濾清單與結果，不動已選。 */
  const builderTouchedRef = useRef(readViewState().compareBuilder != null);
  const [builderFilter, setBuilderFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareBuilder) ??
      savedBuilder ??
      [],
  );
  useEffect(() => {
    if (!builderTouchedRef.current && savedBuilder != null)
      setBuilderFilterState(savedBuilder);
  }, [savedBuilder]);
  const setBuilderFilter = (v: string[]) => {
    builderTouchedRef.current = true;
    setBuilderFilterState(v);
    updateViewState({ compareBuilder: v });
    saveComparePref(
      HOME_COMPARE_BUILDER_KEY,
      v,
      "建商過濾保存失敗，下次開啟可能未還原",
    );
  };
  const builderScoped = ordered.filter(
    (p) =>
      matchesCity(p, activeCities) &&
      matchesDistrict(p, activeDistricts) &&
      matchesLifeCircle(p, activeLifeCircles),
  );
  const builderOptions = builderOptionsFor(builderScoped);
  const activeBuilders = builderOptions
    .map((o) => o.value)
    .filter((v) => builderFilter.includes(v));
  /* 類型過濾多選（預售屋／成屋等實際類型）：選項依縣市／行政區／
     生活圈／建商範圍縮小，已選不在範圍內保留偏好不套用。 */
  const typeTouchedRef = useRef(readViewState().compareType != null);
  const [typeFilter, setTypeFilterState] = useState<string[]>(
    () =>
      normalizeMultiSelection(readViewState().compareType) ?? savedType ?? [],
  );
  useEffect(() => {
    if (!typeTouchedRef.current && savedType != null)
      setTypeFilterState(savedType);
  }, [savedType]);
  const setTypeFilter = (v: string[]) => {
    typeTouchedRef.current = true;
    setTypeFilterState(v);
    updateViewState({ compareType: v });
    saveComparePref(
      HOME_COMPARE_TYPE_KEY,
      v,
      "類型過濾保存失敗，下次開啟可能未還原",
    );
  };
  const typeScoped = builderScoped.filter((p) =>
    matchesBuilder(p, activeBuilders),
  );
  const typeOptions = typeOptionsFor(typeScoped);
  const activeTypes = typeOptions
    .map((o) => o.value)
    .filter((v) => typeFilter.includes(v));
  const resaleTouchedRef = useRef(readViewState().compareResale != null);
  const [resaleFilter, setResaleFilterState] = useState<"all" | "has" | "none">(
    () => readViewState().compareResale ?? savedResale ?? "all",
  );
  useEffect(() => {
    if (!resaleTouchedRef.current && savedResale != null)
      setResaleFilterState(savedResale);
  }, [savedResale]);
  const setResaleFilter = (v: "all" | "has" | "none") => {
    resaleTouchedRef.current = true;
    setResaleFilterState(v);
    updateViewState({ compareResale: v });
    saveComparePref(
      HOME_COMPARE_RESALE_KEY,
      v,
      "轉手過濾保存失敗，下次開啟可能未還原",
    );
  };
  /* 比較表排序（v1.12.16）：點表頭排序、再點切換升降，狀態存
     session＋伺服器偏好記住；只改比較表列順序，長條圖／房型
     價差／王榜維持中位獲利率排名不跟著變。 */
  const [tableSort, setTableSortState] = useRestoredState<CompareTableSort[]>(
    normalizeCompareTableSort(readViewState().compareTableSort, [
      "name",
      "medianPct",
      "medianAnnualPct",
      "medianProfitWan",
      "pairs",
    ]) ??
      savedTableSort ?? [{ key: "medianPct", dir: "desc" }],
    savedTableSort,
    readViewState().compareTableSort != null,
  );
  const setTableSort = (next: CompareTableSort[]) => {
    setTableSortState(next);
    updateViewState({ compareTableSort: next });
    saveComparePref(
      HOME_COMPARE_TABLE_SORT_KEY,
      next,
      "比較表排序保存失敗，下次開啟可能未還原",
    );
  };
  const onTableSort = (key: string) =>
    setTableSort(nextCompareTableSort(tableSort, key));
  // 轉手狀態要等明細載入才準；載入中/失敗時不套過濾、計數顯示省略。
  const resaleReady = !compare.isPending && !compare.isError;
  /* 勾選社區完全無轉手（未套時間條件前 basePairCount 全 0）：
     時間／買入篩選選項不顯示，只顯示說明（與社區頁轉手卡同口徑）；
     有轉手但時間條件篩到 0 組時選項保留，改得回來。 */
  const selectedHasNoResale =
    resaleReady &&
    selected.length > 0 &&
    selected.every(
      (slug) => (rowsBySlug.get(slug)?.basePairCount ?? 0) === 0,
    );
  const hasResale = (slug: string) =>
    (rowsBySlug.get(slug)?.stats.pairs.length ?? 0) > 0;
  const matchesResale = (slug: string) =>
    !resaleReady ||
    resaleFilter === "all" ||
    (resaleFilter === "has") === hasResale(slug);
  const filtering =
    query.trim().length > 0 ||
    activeCities.length > 0 ||
    activeDistricts.length > 0 ||
    activeLifeCircles.length > 0 ||
    activeBuilders.length > 0 ||
    activeTypes.length > 0 ||
    resaleFilter !== "all" ||
    conditionActive;
  /* 非轉手篩選（搜尋/縣市/行政區/生活圈/建商）先算範圍：轉手膠囊計數與
     勾選清單、比較結果共用同一口徑，選了縣市計數跟著縮小。 */
  const matchesScope = (p: HomeProject) => {
    if (!matchesCity(p, activeCities)) return false;
    if (!matchesDistrict(p, activeDistricts)) return false;
    if (!matchesLifeCircle(p, activeLifeCircles)) return false;
    if (!matchesBuilder(p, activeBuilders)) return false;
    if (!matchesType(p, activeTypes)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${aliasValues(p.data as unknown as ProjInfo).join(" ")} ${p.city} ${p.district} ${lifeCircleOf(p)} ${builderLabel(p)} ${knownPropertyType((p.data as unknown as ProjInfo).propertyType)}`
      .toLowerCase()
      .includes(q);
  };
  const scoped = ordered.filter(matchesScope);
  /* 房型選項組數（v1.39.0）：目前範圍（符合搜尋／縣市等篩選且
     已勾選社區）轉手組數，未套時間／房型本身；按鈕全部房型帶
     總組數。與房價比較房型選項筆數同一範圍口徑、單位改組。 */
  const layoutOptions: FilterOption[] = layoutValues.map((value) => ({
    value,
    label: displayLayoutLabel(value),
    searchText:
      value === "4房(含以上)" ? "4房(含以上) 4房以上" : value,
    count: scoped
      .filter((proj) => selectedSet.has(proj.slug))
      .reduce(
        (sum, proj) =>
          sum +
          (baseRowsBySlug
            .get(proj.slug)
            ?.baseStats.pairs.filter((pair) => pair.layout === value)
            .length ?? 0),
        0,
      ),
  }));
  const allLayoutCount = layoutOptions.reduce(
    (sum, o) => sum + o.count,
    0,
  );
  const hasResaleCount = scoped.filter((p) => hasResale(p.slug)).length;
  const noResaleCount = scoped.length - hasResaleCount;
  const visible = scoped.filter((p) => matchesResale(p.slug));
  const visibleSelectedCount = visible.filter((p) =>
    selectedSet.has(p.slug),
  ).length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;
  const clearFilters = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setResaleFilter("all");
    setSellWindow("all");
    setBuyWindow("all");
  };
  /* 上方清除鈕（v1.35.0）：獲利率 tab 過濾區塊全部選項回預設
     ——搜尋清空、六列篩選清空（全部，含房型）、轉手狀態全部、轉手時間
     全部、買入時間回預設 2024 年後、社區勾選回預設全選；只動
     本 tab，其他 tab 與比較表排序／王榜基準（結果區）不動。
     偏好經各 setter 同步 session＋伺服器。 */
  const resetFiltersToDefault = () => {
    setQuery("");
    setCityFilter([]);
    setDistrictFilter([]);
    setLifeCircleFilter([]);
    setBuilderFilter([]);
    setTypeFilter([]);
    setLayoutFilter([]);
    setResaleFilter("all");
    setSellWindow("all");
    setBuyWindow(DEFAULT_COMPARE_BUY_WINDOW);
    saveSelection(ordered.map((p) => p.slug));
  };
  const allVisibleSelected =
    visible.length > 0 && visible.every((p) => selectedSet.has(p.slug));
  const selectVisible = () =>
    saveSelection([...new Set([...selected, ...visible.map((p) => p.slug)])]);
  // 清單頂部全選列：勾全部社區（不受搜尋/縣市篩選影響）；部分選取時
  // 共用 Checkbox 呈半選（藍底白橫線），點下先補齊全部、已全選再點才清除。
  const allSelected = ordered.length > 0 && selected.length >= ordered.length;
  const someSelected = selected.length > 0 && !allSelected;
  const toggleSelectAll = () =>
    saveSelection(allSelected ? [] : ordered.map((p) => p.slug));

  /* 比較結果＝符合目前全部篩選（visible）且已勾選：長條圖、比較表、
     各房型價差、獲利王/賠售王與註記都從 resultRows 衍生，自動同口徑。
     篩選外的已選不列入但勾選保留，清除篩選即回來。 */
  const resultRows = visible
    .filter((p) => selectedSet.has(p.slug))
    .map((p) => rowsBySlug.get(p.slug))
    .filter((r): r is CompareRow => r != null);
  /* 買入時間下拉選項（動態年份）：依目前勾選／篩選到的社區
     （visible∩已勾選，與比較結果同範圍）轉手組實際買入年份
     決定年份範圍與組數，勾選或篩選改變即時重算、局部更新不
     閃動；目前已選年份即使被修剪也保留顯示。組數看未套時間
     條件的 baseStats pairs，與社區頁同口徑。 */
  const buyWindowOptions = useMemo(
    () =>
      buyWindowOptionsOf(
        visible
          .filter((p) => selectedSet.has(p.slug))
          .flatMap((p) =>
            (baseRowsBySlug.get(p.slug)?.baseStats.pairs ?? []).filter(
              (pair) =>
                activeLayoutKey === "" ||
                activeLayoutKey.split("\u0000").includes(pair.layout),
            ),
          ),
        buyWindow,
      ),
    [visible, selectedSet, baseRowsBySlug, buyWindow, activeLayoutKey],
  );
  /* 中位數為主數字：長條圖與比較表依中位獲利率排序，平均收進
     比較表每列展開（平均易被極端值拉動，中位較能代表典型一組）。 */
  const ranked = resultRows
    .filter(
      (r): r is CompareRow & { stats: ResaleProfitStats & { medianPct: number } } =>
        r.stats.medianPct != null,
    )
    .sort((a, b) => b.stats.medianPct - a.stats.medianPct);
  const noDataRows = resultRows.filter((r) => r.stats.medianPct == null);
  /* 比較表列順序依目前表頭排序（預設中位獲利率由大到小，與
     改版前一致）；缺值欄（無轉手／年化不足）排最後。 */
  const tableRows = sortCompareTableRows(
    [...ranked, ...noDataRows],
    tableSort,
    (r, key) =>
      key === "name"
        ? r.project.name
        : key === "medianAnnualPct"
          ? r.stats.medianAnnualPct
          : key === "medianProfitWan"
            ? r.stats.medianProfitWan
            : key === "pairs"
              ? r.stats.pairs.length
              : r.stats.medianPct,
  );

  /* 比較表欄寬與間距（v1.9.76 使用者截圖：中位價差「+128 萬」與
     賺賠平只隔 4px 貼在一起、表頭擠成一團）：四欄固定欄寬＋欄間
     gap 11px，「萬」與「賺」至少隔一個字寬以上；
     獲利率欄與價差欄依目前列實際最長字串估寬（+372 萬、−480 萬、
     −20.9% 都放得下、不截斷不溢出；年化不足0.5年拆兩行，
     不為一條長字串把獲利率欄撐寬、擠壓社區欄），社區欄吃
     剩餘寬、名稱完整換行不被數字擠壓。賺／賠／平三段各拆
     「標籤欄＋數字欄」固定子欄寬，每段數字欄寬依該段目前列中
     最大位數算、跨列共用同一組欄寬，數字 tabular 右對齊，位數
     不同（賺43／賺1）標籤與數字右緣都不跑位；標籤與數字間留
     1px、段與段之間留 5px 空欄，不再貼成一串。轉手組數總數
     右緣與最後一段（平）數字右緣切齊。欄寬換算：11px 字級下
     標籤 1em＝11px、數字每位約 6.2px。 */
  const segDigits = (pick: (r: (typeof tableRows)[number]) => number) =>
    Math.max(1, ...tableRows.map((r) => String(pick(r)).length));
  const winDigits = segDigits((r) => r.stats.winPairs);
  const loseDigits = segDigits((r) => r.stats.losePairs);
  const flatDigits = segDigits((r) => r.stats.flatPairs);
  /* 賺／賠／平表身只留箭頭數字（↑賺數亮紅字、↓賠數螢光綠底
     標籤、平數灰字），賺／賠／平標籤放凍結表頭對齊各子欄，
     省下標籤欄寬還給社區欄與表頭（v1.12.34 截圖驗證：標籤
     數字並列會把社區名擠成直排）。子欄寬＝箭頭 9px＋數字位寬，
     賠另加標籤內距 4px。 */
  const pairsColRem =
    ((winDigits + loseDigits + flatDigits) * 6.2 + 9 + 13 + 5 + 5 + 6) / 16;
  const pairsSubCols = `calc(${winDigits}ch + 9px) 5px calc(${loseDigits}ch + 13px) 5px ${flatDigits}ch`;
  const rateColRem = Math.min(
    5.1,
    Math.max(
      4.2,
      (Math.max(
        0,
        ...tableRows.flatMap((r) =>
          r.stats.medianPct == null
            ? []
            : [
                estTextPx(`↑ ${signedPct(r.stats.medianPct)}`, 16) + 14,
                r.stats.medianAnnualPct != null
                  ? estTextPx(
                      `年化 ↑ ${signedPct(r.stats.medianAnnualPct)}`,
                      11,
                    )
                  : estTextPx("不足0.5年", 11),
              ],
        ),
      ) +
        12) /
        16,
    ),
  );
  const diffColRem = Math.min(
    4.3,
    Math.max(
      3.4,
      (Math.max(
        0,
        ...tableRows.flatMap((r) =>
          r.stats.medianProfitWan == null
            ? []
            : [estTextPx(`↑ ${signedWan(r.stats.medianProfitWan)}`, 14) + 14],
        ),
      ) +
        12) /
        16,
    ),
  );
  const compareGridCols = `minmax(0,1fr) ${rateColRem.toFixed(3)}rem ${diffColRem.toFixed(3)}rem ${pairsColRem.toFixed(3)}rem`;

  // 長條圖刻度：依實際 min/max。全正值軸從 0 起、長條貼左，不預留
  // 負值區（左邊那塊白的）；全負值軸到 0 止、長條貼右；有正有負才
  // 留負區、0 線在中間，賠的往左、賺的往右。外側端留 7% 邊距，
  // 最大值不貼邊。
  const pcts = ranked.map((r) => r.stats.medianPct);
  const lo = Math.min(0, ...pcts);
  const hi = Math.max(0, ...pcts);
  const span = hi - lo || 1;
  const pad = span * 0.07;
  const axisLo = lo < 0 ? lo - pad : 0;
  const axisHi = hi > 0 ? hi + pad : 0;
  const axisSpan = axisHi - axisLo || 1;
  const zeroFrac = (0 - axisLo) / axisSpan;

  const layoutLabels = [...LAYOUT_ORDER_ALL, "格局未顯示"].filter((label) =>
    ranked.some((r) => r.stats.byLayout.some((l) => l.label === label)),
  );
  /* 各房型價差房型欄寬（社區列×房型欄）：依實際最長一行數字估寬（剛好放下不截斷、
     不預留大片空白；字寬估算見上方 estTextPx）。格內各行字級：
     中位價差 14px、中位獲利率／組數／平均獲利率 11px、
     平均價差 12px，估寬照實際呈現字串算。欄寬＝最長行＋左右
     內距 14px（左 4＋右 10，相鄰欄數字至少隔 14px 不貼住）＋
     緩衝 5px，夾在 4.6–6.4rem（格內三行資訊多，手機保留短距離橫滑、
     社區欄凍結左側；不硬縮字級塞滿一屏）；資料出現更長數字時自動變寬、
     不截斷。 */
  const layoutColRem = Math.min(
    6.4,
    /* 一屏上限：3 房型欄收至手機一屏看完，4 欄以上保 4.35rem
       可讀寬、短距離橫滑（社區欄凍結），不硬縮到看不清。 */
    Math.max(
      4.35,
      (22.4 - 0.5 - LAYOUT_MATRIX_NAME_COL_REM) /
        Math.max(1, layoutLabels.length),
    ),
    Math.max(
      4.6,
      (Math.max(
        0,
        ...ranked.flatMap((r) =>
          r.stats.byLayout.flatMap((c) => [
            estTextPx(`↑ ${signedWan(c.medianProfitWan)}`, 14) + 14,
            estTextPx(`中位 ↑ ${signedPct(c.medianPct)}`, 11),
            estTextPx(`${c.count} 組`, 11),
            estTextPx(`平均 ↑ ${signedWan(c.avgProfitWan)}`, 12),
            estTextPx(`平均 ↑ ${signedPct(c.avgPct)}`, 11),
          ]),
        ),
      ) +
        19) /
        16,
    ),
  );
  /* 比較表平均數展開（中位為主、平均收起）：點該列「平均」才顯示
     平均獲利率／平均年化／平均價差，局部展開不整表閃動、保留捲動。 */
  const [expandedAvgSlugs, setExpandedAvgSlugs] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleExpandedAvg = (slug: string) =>
    setExpandedAvgSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  /* 房型價差平均數顯示開關：預設收起、只看中位，點開才並列平均。 */
  const [showLayoutAvg, setShowLayoutAvg] = useState(false);
  /* 四區塊區域截圖（主版 v1.41.0 同步）：中位數獲利率、比較表、
     各房型價差、獲利王／賠售王各一顆截圖膠囊，只截該區塊、
     預覽加系統分享、執行中可停止，圖內標題帶目前條件。 */
  const medianSectionRef = useRef<HTMLElement | null>(null);
  const profitTableSectionRef = useRef<HTMLElement | null>(null);
  const profitLayoutSectionRef = useRef<HTMLElement | null>(null);
  const kingsSectionRef = useRef<HTMLElement | null>(null);
  const profitScreenshotConditionText = `${timeWindowConditionText(buyWindow, sellWindow)}${layoutActive ? `・房型：${activeLayouts.join("、")}` : ""}`;
  /* 獲利王／賠售王：候選組＝時間區間篩選後的 pairs（與長條圖／比較表
     同口徑），選王走共用 pickResaleKing（與社區頁同一邏輯）：排名
     基準金額（預設）／獲利率／年化，年化排除持有不足 1 年、
     全不足照列標示。 */
  interface KingEntry {
    row: CompareRow;
    pair: ResalePair;
    annualFallback: boolean;
  }
  const pickKing = (
    row: CompareRow,
    kind: "profit" | "loss",
  ): KingEntry | null => {
    const picked = pickResaleKing(row.stats.pairs, kind, kingBasis);
    return picked ? { row, ...picked } : null;
  };
  const kings = ranked
    .map((row) => pickKing(row, "profit"))
    .filter((e): e is KingEntry => e != null)
    .sort(
      (a, b) =>
        kingBasisValue(b.pair, kingBasis) - kingBasisValue(a.pair, kingBasis),
    );
  const lossKings = ranked
    .map((row) => pickKing(row, "loss"))
    .filter((e): e is KingEntry => e != null)
    .sort(
      (a, b) =>
        kingBasisValue(a.pair, kingBasis) - kingBasisValue(b.pair, kingBasis),
    );
  /* 特殊交易夾在中間註記（與社區頁轉手獲利卡同一口徑）：比較結果
     社區中有哪些有這種戶、共幾戶，相鄰前後段未計入轉手。 */
  const middleSpecialRows = resultRows.filter(
    (r) => r.stats.middleSpecialUnits.length > 0,
  );
  const middleSpecialHouseholds = middleSpecialRows.reduce(
    (s, r) => s + r.stats.middleSpecialUnits.length,
    0,
  );

  const dot = communityDot;
  const lifeCircleTag = (p: HomeProject) =>
    lifeCircleTagFor(p, lifeCircleColorIndex);
  const lifeCircleLine = (p: HomeProject) =>
    lifeCircleLineFor(p, lifeCircleColorIndex);
  const lowCountBadge = (count: number) => lowCountBadgeFor(count, "組轉手");
  const kingRow = (entry: KingEntry, kind: "profit" | "loss") => {
    const { row, pair, annualFallback } = entry;
    const accent = kind === "profit" ? "var(--badge-bg)" : "var(--down)";
    return (
      // 整列點按進銷售表（外層 div 點擊，名稱按鈕的 click 冒泡到這裡；
      // 複製 icon stopPropagation 只複製不進頁，v1.12.2）
      <div
        key={`${kind}-${row.project.slug}`}
        onClick={() =>
          onOpen(row.project.slug, {
            building: pair.sell.building,
            unit: pair.sell.unit,
            floor: pair.sell.floor,
            txId: pair.sell.id,
          })
        }
        className="tnum flex w-full cursor-pointer items-center gap-3 border-t border-[var(--border)] py-2.5 text-left first:border-t-0"
        style={{ containerType: "inline-size" }}
      >
        <span
          aria-hidden
          className="export-badge relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
          style={{
            background: accent,
            color: kind === "profit" ? "#ffffff" : "var(--down-on)",
          }}
        >
          <span className={kind === "loss" ? "block rotate-[20deg]" : "block"}>
            <CrownIcon size={17} />
          </span>
          {kind === "loss" && (
            <span
              className="export-badge export-badge-ring absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-extrabold leading-none ring-2 ring-[var(--surface)]"
              style={{ background: "var(--down)", color: "var(--down-on)" }}
            >
              ↓
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1 overflow-hidden">
          {/* 社區名標題一列不換行不拆字（v1.9.88 同社區頁王卡）：
              長名依長度流體縮字，右欄金額不擠壓標題換行。
              左欄 overflow-hidden 作最後防線：匯出轉圖字寬變大
              時左欄文字也絕不溢進右側金額欄重疊（v1.9.93）。 */}
          <span className="flex min-w-0 items-center gap-1.5 leading-snug">
            {dot(row.colorIndex)}
            <button
              type="button"
              aria-label={`查看${row.project.name}銷售表與成交明細（${kind === "profit" ? "獲利王" : "賠售王"} ${unitText(row.structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}）`}
              className="min-w-0 max-w-full text-left"
            >
              <strong
                className="block font-bold [overflow-wrap:anywhere]"
                style={{
                  // 複製 icon 佔寬，流體縮字 reserve 加 26
                  fontSize: fluidTitleFontSize(row.project.name, 216, 14, 10.5),
                }}
              >
                {row.project.name}
              </strong>
            </button>
            <CopyProjectNameButton
              name={row.project.name}
              toast={toast}
              compact
            />
          </span>
          {/* 戶別（房型）自成一行，底下買賣明細固定三行
              （v1.9.96，使用者截圖：舊 flex-wrap 片段依剩餘寬
              有時同行有時拆行、縮排不一）：買進／→ 賣出／持有
              各一行、左緣與戶別切齊、數字 tabular，字級依最長
              一行流體縮放（reserve＝王冠 32＋間距 24＋右欄固定
              104＋緩衝 4），小寬度與匯出字寬變大都不溢進右側金額欄、
              不截斷日期；右側金額欄固定寬不動。戶別同 reserve
              流體縮字，長戶別也不溢出。 */}
          <span
            className="mt-0.5 block max-w-full leading-snug text-[var(--dim)] [overflow-wrap:anywhere]"
            style={{
              fontSize: fluidTitleFontSize(
                `${unitText(row.structure, pair.sell.building, pair.sell.unit, pair.sell.floor, true)}（${pair.layout}）`,
                // reserve＝王冠32＋間距12＋右欄104＋間距12＋緩衝4
                // （v1.12.10：原150少算10px，長門牌右緣被裁）
                164,
                13,
                10,
              ),
            }}
          >
            <UnitLabel
              building={pair.sell.building}
              unit={pair.sell.unit}
              floor={pair.sell.floor}
              withBuilding
              structure={row.structure}
            />
            （{pair.layout}）
          </span>
          <KingTradeLines pair={pair} reservePx={164} />
          {(annualFallback ||
            (pair.holdingYears != null && pair.holdingYears < 1)) && (
            <span
              className="mt-1 inline-flex max-w-full items-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-snug"
              style={{
                background: "var(--yellow-bg)",
                color: "var(--yellow-tag)",
              }}
            >
              ⚠ 持有不足 1 年{annualFallback ? "・年化僅供參考" : ""}
            </span>
          )}
          {lowCountBadge(row.stats.pairs.length)}
        </span>
        {/* 右側金額欄固定寬保留（v1.9.93）：94px 放得下
            「賺 1,145 萬」大金額（含匯出字寬誤差），左欄
            只用剩餘寬度換行，兩欄不互相擠壓重疊。 */}
        <span className="w-[104px] shrink-0 pr-2.5 text-right">
          <span
            className="block whitespace-nowrap font-extrabold leading-tight"
            style={{
              color: profitColor(pair.profitWan),
              fontSize: metricFontSize(
                kind === "profit"
                  ? `↑賺 ${fmtInt(pair.profitWan)} 萬`
                  : `↓賠 ${fmtInt(Math.abs(pair.profitWan))} 萬`,
                16,
                94,
                12,
              ),
            }}
          >
            {kind === "profit"
              ? `↑賺 ${fmtInt(pair.profitWan)} 萬`
              : `↓賠 ${fmtInt(Math.abs(pair.profitWan))} 萬`}
          </span>
          <span
            className="block whitespace-nowrap font-bold"
            style={{
              color: profitColor(pair.profitWan),
              fontSize: metricFontSize(`(${signedPct(pair.pct)})`, 12, 94, 10),
            }}
          >
            ({signedPct(pair.pct)})
          </span>
          <span
            className="block whitespace-nowrap font-bold"
            style={{
              color:
                pair.annualPct != null
                  ? profitColor(pair.annualPct)
                  : "var(--dim)",
              fontSize: metricFontSize(
                pair.annualPct != null
                  ? `年化 ${signedPct(pair.annualPct)}`
                  : "年化 —",
                12,
                94,
                10,
              ),
            }}
          >
            {pair.annualPct != null
              ? `年化 ${signedPct(pair.annualPct)}`
              : "年化 —"}
          </span>
        </span>
      </div>
    );
  };

  /* 社區選擇勾選列（搜尋卡一份，置頂展開同卡） */
  const profitSelectionRows = visible.map((p) => {
            const row = rowsBySlug.get(p.slug);
            const pending = p.importedCount === 0;
            return (
              <CommunitySelectionRow
                key={p.slug}
                project={p}
                checked={selectedSet.has(p.slug)}
                onToggle={() => toggle(p.slug)}
                colorIndex={row?.colorIndex ?? 0}
                compareLabel="獲利率比較"
                favorite={favorites.includes(p.slug)}
                onToggleFavorite={() => onToggleFavorite(p.slug)}
                toast={toast}
                lifeCircleTag={lifeCircleTag(p)}
                right={(
                  compare.isPending ? (
                    <span className="text-xs text-[var(--dim)]">載入中…</span>
                  ) : pending ? (
                    <span className="text-xs font-semibold" style={{ color: "var(--orange)" }}>
                      待查證匯入
                    </span>
                  ) : row && row.stats.medianPct != null ? (
                    <>
                      <span
                        className="block whitespace-nowrap text-[15px] font-extrabold leading-tight"
                        style={{ color: profitColor(row.stats.medianPct) }}
                      >
                        中位 {signedPct(row.stats.medianPct)}
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--dim)]">
                        轉手 {row.stats.pairs.length} 組
                      </span>
                      {lowCountBadge(row.stats.pairs.length)}
                    </>
                  ) : (
                    <span className="text-xs text-[var(--dim)]">
                      {conditionActive && (row?.basePairCount ?? 0) > 0
                        ? "無符合轉手"
                        : "尚無轉手"}
                    </span>
                  )
                )}
              />
            );
          });
  return (
    <div className="mt-4 space-y-3">
      {/* 勾選社區：搜尋＋六列篩選與社區列表／房價比較共用同一張
          HomeFilterCard（三頁畫面一致、狀態各自獨立保存） */}
      <HomeFilterCard
        ariaLabel="勾選要比較的社區"
        filterBar={filterBar}
        onClearAll={resetFiltersToDefault}
        clearAriaLabel="清除獲利率比較全部選項並回預設：搜尋、縣市、行政區、生活圈、建商、類型、房型、轉手狀態與時間清空，買入時間回 2024 年後，社區勾選回全選；其他分頁不受影響"
        extraActiveFilterCount={
          (resaleFilter !== "all" ? 1 : 0) +
          (sellWindow !== "all" ? 1 : 0) +
          (buyWindow !== "all" ? 1 : 0)
        }
        query={query}
        onQueryChange={setQuery}
        queryAriaLabel="搜尋社區名稱、別名、縣市、行政區、生活圈、建商（清單與結果一起過濾）"
        filters={[
          {
            noun: "縣市",
            options: cityOptions,
            selected: cityFilter,
            allCount: ordered.length,
            onChange: setCityFilter,
            ariaLabel: "依縣市過濾社區與比較結果",
          },
          {
            noun: "行政區",
            options: districtOptions,
            selected: districtFilter,
            allCount: districtScoped.length,
            onChange: setDistrictFilter,
            ariaLabel: "依行政區過濾社區與比較結果",
          },
          {
            noun: "生活圈",
            options: lifeCircleOptions,
            selected: lifeCircleFilter,
            allCount: districtFilteredCount,
            onChange: setLifeCircleFilter,
            ariaLabel: "依生活圈過濾社區與比較結果",
          },
          {
            noun: "建商",
            options: builderOptions,
            selected: builderFilter,
            allCount: builderScoped.length,
            onChange: setBuilderFilter,
            ariaLabel: "依建商過濾社區與比較結果",
          },
          {
            noun: "類型",
            options: typeOptions,
            selected: typeFilter,
            allCount: typeScoped.length,
            onChange: setTypeFilter,
            ariaLabel: "依類型過濾社區與比較結果",
          },
          {
            noun: "房型",
            options: layoutOptions,
            selected: layoutFilter,
            allCount: allLayoutCount,
            onChange: setLayoutFilter,
            ariaLabel:
              "依房型過濾轉手組與獲利率比較結果（1房、2房、3房、4房以上可多選，未選為全部房型，套用中位獲利率排名、比較表、各房型價差、獲利王賠售王與賺賠平組數）",
            formatButtonText: (active) =>
              active.length === 0
                ? `全部房型（${fmtInt(allLayoutCount)} 組）`
                : active.length === 1
                  ? `${active[0]?.label ?? ""}（${fmtInt(active[0]?.count ?? 0)} 組）`
                  : `已選 ${active.length} 個房型`,
            optionCountText: (o) => `${fmtInt(o.count)} 組轉手`,
          },
        ]}
      >
        {/* 轉手過濾：全部／有轉手／尚無轉手，計數依目前其他篩選範圍 */}
        <StatusFilterSegmented
          ariaLabel="依轉手狀態過濾社區"
          options={[
            { value: "all", label: "全部", count: scoped.length, dotColor: null },
            { value: "has", label: conditionActive ? "有符合" : "有轉手", count: hasResaleCount, dotColor: "var(--badge-bg)" },
            { value: "none", label: conditionActive ? "無符合" : "尚無轉手", count: noResaleCount, dotColor: "var(--gray-tag)" },
          ]}
          value={resaleFilter}
          ready={resaleReady}
          onChange={setResaleFilter}
        />
        {/* 時間區間：轉手時間＋買入時間兩條件同時生效（AND），套用
            長條圖、比較表、房型價差、獲利王／賠售王與勾選列數字；
            選擇存伺服器偏好，預設轉手全部／買入 2024 年後。
            勾選社區皆無轉手時不顯示選項，只顯示說明。 */}
        {selectedHasNoResale ? (
          <NoDataFilterNote text="目前勾選的社區尚無轉手資料，轉手時間與買入時間篩選先不顯示；勾選有轉手的社區後會再出現。" />
        ) : (
        <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">時間區間</h4>
            <InfoPopover label="時間區間與年化">
              <InfoBlock
                title="時間區間"
                items={[
                  "轉手時間看該組最後一筆（賣出）成交日",
                  "買入時間看該組第一筆（買進）成交日",
                  "兩條件同時生效，只列同時符合的轉手組",
                  "近 1／2／3 年以今天往前推算，含界日",
                  "自訂區間：選轉手起訖年月，含起訖月整月",
                  "自訂選定後顯示區間摘要，點摘要可修改",
                  "買入時間為單一下拉選單，預設 2024 年後買入",
                  "年份依目前勾選社區實際買入年份顯示",
                  "「2024年後買入」指買入日在 2024 年 1 月 1 日含以後，其他年份同理",
                  "組數相同的年份合併，選項附目前勾選社區組數",
                  "日期只到年月者以該月 15 日計",
                  "套用長條圖、比較表、房型價差與王榜",
                  "房型多選（類型下方）：1房／2房／3房／4房以上，未選為全部房型，與時間條件同時生效",
                  "房型套用排名、比較表、房型矩陣（只列已選房型欄）、獲利王／賠售王與賺賠平組數，截圖條件帶已選房型",
                  "篩選外已勾選社區保留，清除篩選即回來",
                ]}
              />
              <InfoBlock
                title="年化獲利率"
                items={[
                  "年化＝(賣出總價÷買進總價)^(1/持有年數)−1",
                  "持有年數為買進到賣出的日期差",
                  "持有不足 0.5 年不計年化，比較表註明",
                  "比較表年化為平均與中位數，長條圖維持獲利率",
                ]}
              />
              <InfoBlock
                title="筆數與王榜"
                items={[
                  "篩選後僅 1–2 組標示筆數不足，僅供參考",
                  "0 組顯示無符合轉手，不顯示 0%",
                  "王榜排名可切金額／獲利率／年化獲利率",
                  "年化排名排除持有不足 1 年者",
                  "全組不足 1 年時照列並標示年化僅供參考",
                ]}
              />
            </InfoPopover>
          </div>
          <TimeWindowControls
            sellWindow={sellWindow}
            buyWindow={buyWindow}
            onSellWindowChange={setSellWindow}
            onBuyWindowChange={setBuyWindow}
            buyWindowOptions={buyWindowOptions}
            buyCountScope="目前勾選社區"
            buyOptionsLoading={compare.isPending}
          />
          <p className="tnum text-xs leading-relaxed text-[var(--dim)]">
            目前條件：
            <strong className="font-bold text-[var(--text)]">
              {timeWindowConditionText(buyWindow, sellWindow)}
            </strong>
            （{compareBuyWindowDetail(buyWindow)}）
            {layoutActive
              ? `・房型：${activeLayouts.map(displayLayoutLabel).join("、")}`
              : ""}
            ・買入看第一筆成交日、轉手看最後一筆，{layoutActive ? "三" : "兩"}條件同時生效，套用排名、比較表、房型價差、獲利王／賠售王與賺賠平組數
          </p>
        </div>
        )}
        <CommunitySelectionBox
          id="compare-community-selection"
          open={selectionOpen}
          onToggleOpen={toggleSelectionOpen}
          selectedCount={selected.length}
          totalCount={ordered.length}
          filtering={filtering}
          visibleCount={visible.length}
          visibleSelectedCount={visibleSelectedCount}
          hiddenSelectedCount={hiddenSelectedCount}
          allVisibleSelected={allVisibleSelected}
          onSelectVisible={selectVisible}
          onClear={() => saveSelection([])}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleSelectAll={toggleSelectAll}
        >
          {profitSelectionRows}
        </CommunitySelectionBox>
      </HomeFilterCard>

      {/* 比較結果 */}
      {compare.isPending ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
          載入各社區成交明細中…
        </p>
      ) : compare.isError ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm text-[var(--dim)]">獲利率資料載入失敗。</p>
          <button
            type="button"
            aria-label="重試載入獲利率比較資料"
            onClick={() => void compare.refetch()}
            className="pressable mt-3 h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
          >
            重試
          </button>
        </div>
      ) : selected.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
          {ordered.length === 0
            ? "目前還沒有社區。請在聊天請 Muse 新增社區，例如「請幫我新增○○社區」，匯入後這裡會比較各社區的平均與中位數獲利率。"
            : "勾選上方社區，這裡會比較各社區的平均與中位數獲利率。"}
        </p>
      ) : resultRows.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            目前篩選顯示中 {visible.length} 個社區裡，沒有已勾選的社區，
            下方結果暫無可比較項目。
            {hiddenSelectedCount > 0 &&
              `篩選外已選 ${hiddenSelectedCount} 個的勾選保留中，清除篩選即列入結果。`}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {visible.length > 0 && (
              <button
                type="button"
                aria-label={`全選目前篩選顯示中的社區（共 ${visible.length} 個）並列入比較結果`}
                onClick={selectVisible}
                className="pressable h-10 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white"
              >
                全選顯示中
              </button>
            )}
            <button
              type="button"
              aria-label="清除全部篩選，顯示全部已選社區的比較結果"
              onClick={clearFilters}
              className="pressable h-10 rounded-full bg-[var(--surface2)] px-5 text-sm font-semibold"
            >
              清除篩選
            </button>
          </div>
        </div>
      ) : (
        <>
          {ranked.length > 0 ? (
            <section ref={medianSectionRef} aria-label="中位數獲利率長條圖" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・中位數獲利率（${profitScreenshotConditionText}）`}
              />
              {sectionHead(
                "中位數獲利率",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-中位數獲利率"
                    toast={toast}
                    sectionRef={medianSectionRef}
                    label="截圖獲利率比較中位數獲利率區塊"
                  />
                <InfoPopover label="獲利率比較">
                  <InfoBlock
                    title="計算方式"
                    items={[
                      "獲利率＝（賣出總價－買進總價）÷買進總價",
                      "長條、大字與排序都以中位獲利率為主",
                      "長條上的深色直線為平均獲利率的位置",
                      "平均易被極端值拉動，中位較能代表典型一組",
                      "平均數收在比較表每列「平均」展開裡",
                      "平均與中位數同口徑：符合時間區間與已選房型的轉手組逐組計算",
                      "中位數為排序後中間值，偶數組取中間兩組平均",
                      "長條圖維持獲利率，年化見比較表",
                      "僅 1–2 組標示筆數不足，數字僅供參考",
                      "與各社區頁「轉手獲利」同一配對口徑",
                    ]}
                  />
                  <InfoBlock
                    title="計入範圍"
                    items={[
                      "同戶交易 2 次以上，相鄰兩次算一組轉手",
                      "轉手時間看最後一筆、買入時間看第一筆",
                      "同戶總價直接比，坪數口徑不同不擋",
                      "結果只列同時符合目前篩選且已勾選的社區",
                    ]}
                  />
                  <InfoBlock
                    title="排除與未扣"
                    items={[
                      "排除特殊交易（含透天、店面/一樓、事務所）",
                      "特殊交易夾在歷次中間時，與它相鄰的前後兩段都不計，比較表上方註記社區與戶數",
                      "排除解約",
                      "未扣稅費、裝潢",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-3 space-y-2">
                {ranked.map((row, i) => {
                  const pct = row.stats.medianPct;
                  const frac = (pct - axisLo) / axisSpan;
                  const barLeft = Math.min(zeroFrac, frac) * 100;
                  const barWidth = (Math.abs(pct) / axisSpan) * 100;
                  return (
                    <RankingBarRow
                      key={row.project.slug}
                      rankLabel={String(i + 1)}
                      rankTotal={ranked.length}
                      colorIndex={row.colorIndex}
                      name={row.project.name}
                      toast={toast}
                      sub={
                        <>
                          {lifeCircleLine(row.project)}
                          {lowCountBadge(row.stats.pairs.length)}
                        </>
                      }
                      rightWidth="5.7rem"
                      bar={
                        <>
                          {zeroFrac > 0 && zeroFrac < 1 && (
                            <span
                              className="absolute inset-y-0 w-px bg-[var(--dim)] opacity-50"
                              style={{ left: `${zeroFrac * 100}%` }}
                            />
                          )}
                          {pct !== 0 && (
                            <span
                              className="absolute inset-y-[3px] rounded-[4px] transition-[left,width] duration-500 motion-reduce:transition-none"
                              style={{
                                left: `${barLeft}%`,
                                width: `max(3px, ${barWidth}%)`,
                                background: `var(--bldg-${row.colorIndex})`,
                              }}
                            />
                          )}
                          {row.stats.avgPct != null &&
                            row.stats.avgPct >= axisLo &&
                            row.stats.avgPct <= axisHi && (
                              <span
                                className="export-badge absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full bg-[var(--text)] opacity-70 ring-1 ring-[var(--surface)]"
                                style={{
                                  left: `${((row.stats.avgPct - axisLo) / axisSpan) * 100}%`,
                                }}
                              />
                            )}
                        </>
                      }
                      right={
                        <span className="tnum pr-2.5 text-right">
                          <span className="block whitespace-nowrap leading-tight">
                            <SignedPill
                              value={pct}
                              text={signedPct(pct)}
                              fontSize={metricFontSize(
                                `↑ ${signedPct(pct)}`,
                                15,
                                67,
                                12,
                              )}
                              ariaLabel={`中位獲利率${pct > 0 ? "賺" : pct < 0 ? "賠" : "持平"} ${signedPct(pct)}`}
                            />
                          </span>
                          <span className="block whitespace-nowrap text-[11px] font-bold leading-tight text-[var(--dim)]">
                            中位・{row.stats.pairs.length} 組
                          </span>
                        </span>
                      }
                    />
                  );
                })}
                <div
                  aria-hidden
                  className="tnum grid grid-cols-[8.4rem_minmax(0,1fr)_5.7rem] gap-x-2.5 text-[11px] text-[var(--dim)]"
                >
                  <span />
                  <span className="flex justify-between">
                    <span>{lo < 0 ? signedPct(lo) : "0%"}</span>
                    <span>{hi > 0 ? signedPct(hi) : "0%"}</span>
                  </span>
                  <span />
                </div>
              </div>
              {/* 短註明示長條上的深色直線＝平均獲利率位置
                  （v1.9.91：匯出圖中看起來像破圖，ⓘ 已有說明，
                  卡片底部短註同步標明，不必點 ⓘ 才知道） */}
              <p className="mt-3 whitespace-nowrap text-xs text-[var(--dim)]">
                依中位排序・深色直線＝平均位置・平均明細在比較表
              </p>
            </section>
          ) : (
            <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm leading-relaxed text-[var(--dim)]">
              {resaleFilter === "none"
                ? `目前篩選與勾選下${conditionActive ? "無符合轉手" : "尚無轉手"}社區共 ${noDataRows.length} 個，單獨列在下方。`
                : conditionActive
                  ? "目前時間／房型條件與勾選下無符合轉手，調整時間區間或房型再看。"
                  : "目前篩選與勾選的社區尚無轉手紀錄。"}
            </p>
          )}

          {/* 對齊比較表 */}
          <section
            ref={profitTableSectionRef}
            aria-label={resaleFilter === "none" ? (conditionActive ? "無符合轉手社區清單" : "尚無轉手社區清單") : "社區獲利率比較表"}
            className="rounded-2xl bg-[var(--surface)] px-4 py-4"
          >
            <SectionScreenshotTitle
              title={`獲利率比較・比較表（${profitScreenshotConditionText}）`}
            />
            {sectionHead(
              resaleFilter === "none"
                ? `${conditionActive ? "無符合轉手" : "尚無轉手"}社區（${noDataRows.length} 個）`
                : "比較表",
              <span className="flex items-center gap-1">
                <SectionScreenshotButton
                  baseName="獲利率比較-比較表"
                  toast={toast}
                  sectionRef={profitTableSectionRef}
                  label="截圖獲利率比較比較表區塊"
                />
              <InfoPopover label="比較表">
                <InfoBlock
                  title="中位數為主"
                  items={[
                    "主數字為中位獲利率、中位年化與中位價差",
                    "平均易被極端值拉動，中位較能代表典型一組",
                    "平均收在每列「平均」按鈕，點開才顯示",
                    "長條圖依中位獲利率排序",
                    "比較表點表頭加入排序條件，可多組疊加",
                    "符合占比＝符合目前價格區間筆數／時間條件內計入成交總筆數，未套價格區間為 100%",
                    "占比分母不含特殊交易、解約與無單價，點「符合占比」表頭可依占比排序",
                    "標題列截圖膠囊只截比較表區塊，預覽後系統分享，圖內帶目前條件",
                    "依點選順序優先序、表頭數字為優先序，再點切換升降",
                    "多組時條件列可拖曳把手調整優先序、移除單一條件，組合會記住",
                    "往下滑表頭凍結",
                    "年化持有不足 0.5 年不計",
                    "僅 1–2 組標示筆數不足，0 組無符合轉手",
                  ]}
                />
              </InfoPopover>
              </span>,
            )}
            <CompareSortSummary
              rules={tableSort}
              options={[
                { key: "name", label: "社區" },
                { key: "medianPct", label: "中位獲利率" },
                { key: "medianAnnualPct", label: "年化" },
                { key: "medianProfitWan", label: "中位價差" },
                { key: "pairs", label: "轉手組數" },
              ]}
              onChange={setTableSort}
            />
            {middleSpecialRows.length > 0 && (
              <div
                className="mt-3 rounded-xl px-3 py-2.5 text-[13px] leading-relaxed"
                style={{ background: SPECIAL_STRIPES, color: "var(--special-text)" }}
              >
                <p>
                  <strong className="font-extrabold">
                    註記：特殊交易夾在中間 {middleSpecialHouseholds} 戶
                  </strong>
                  （
                  {middleSpecialRows
                    .slice(0, 3)
                    .map(
                      (r) =>
                        `${r.project.name} ${r.stats.middleSpecialUnits.length} 戶`,
                    )
                    .join("、")}
                  {middleSpecialRows.length > 3 &&
                    ` 等 ${middleSpecialRows.length} 個社區`}
                  ），與特殊交易相鄰的前後兩段未計入轉手；戶別見各社區頁「轉手獲利」註記。
                </p>
              </div>
            )}
            {/* 中位數為主數字：中位獲利率＋中位年化＋中位價差最大最醒目，
                轉手組數同列；平均收進每列「平均」展開。固定欄寬＋欄間
                11px 對齊，數字 tabular 右對齊跨列成欄；轉手欄賺／賠／平
                拆固定子欄。表頭兩行：第一行主欄名（社區／中位獲利率／
                中位價差／轉手組數）各對齊自己欄位右緣，第二行子標籤
                （年化）與賺／賠／平對齊各自子欄，不擠在同一行。 */}
            {/* 表頭凍結（v1.12.16 使用者要求往下滑也要凍結）：
                sticky 停靠置頂搜尋列下方與房型表同 offset，
                只在本 section 內生效、不與其他置頂列重疊；-mx-4
                px-4 實底滿版，捲過去的列不透字、欄位與表身同寬
                對齊。點欄名排序、再點切換升降（共用
                CompareSortHeaderButton），年化子標籤可單獨排序。 */}
            <div
              className="tnum sticky home-table-sticky-top z-30 -mx-4 mt-3 grid items-start gap-x-2 bg-[var(--surface)] px-4 py-2 text-[11px] leading-tight text-[var(--dim)] shadow-[0_-8px_0_var(--surface),0_1px_0_var(--border)]"
              style={{ gridTemplateColumns: compareGridCols }}
            >
              {/* 表頭各欄名整段不拆行（v1.9.91：匯出轉圖字寬與
                  畫面不同，「轉手組數／賺賠平」曾擠在一起像字變小
                  重疊；欄寬與賺／賠／平子欄對齊維持 v1.9.76 定版） */}
              <CompareSortHeaderButton
                label="社區"
                sortKey="name"
                sort={tableSort}
                onSort={onTableSort}
                align="left"
              />
              <span className="px-1.5">
                <CompareSortHeaderButton
                  label="中位獲利率"
                  sortKey="medianPct"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <CompareSortHeaderButton
                  label="（年化）"
                  sortKey="medianAnnualPct"
                  sort={tableSort}
                  onSort={onTableSort}
                />
              </span>
              <span className="px-1.5">
                <CompareSortHeaderButton
                  label="中位價差"
                  sortKey="medianProfitWan"
                  sort={tableSort}
                  onSort={onTableSort}
                />
              </span>
              <span className="pr-1.5">
                <CompareSortHeaderButton
                  label="轉手組數"
                  sortKey="pairs"
                  sort={tableSort}
                  onSort={onTableSort}
                />
                <span
                  aria-hidden
                  className="grid justify-end whitespace-nowrap"
                  style={{ gridTemplateColumns: pairsSubCols }}
                >
                  <span
                    className="whitespace-nowrap text-right font-bold"
                    style={{ color: "var(--rise-frame-text)" }}
                  >
                    賺
                  </span>
                  <span />
                  <span
                    className="whitespace-nowrap text-right font-bold"
                    style={{ color: "var(--down-text)" }}
                  >
                    賠
                  </span>
                  <span />
                  <span className="whitespace-nowrap text-right">平</span>
                </span>
              </span>
            </div>
            {tableRows.map((row) => {
              const avgExpanded = expandedAvgSlugs.has(row.project.slug);
              return (
              <Fragment key={row.project.slug}>
              <div
                className="tnum grid items-start gap-x-2 border-t border-[var(--border)] py-2.5 text-sm"
                style={{ gridTemplateColumns: compareGridCols }}
              >
                <span className="min-w-0">
                  <span className="flex min-w-0 items-start gap-0.5">
                    <button
                      type="button"
                      aria-label={`查看${row.project.name}銷售表與成交明細`}
                      onClick={() => onOpen(row.project.slug)}
                      className="flex min-w-0 flex-1 items-start gap-1 text-left"
                    >
                      {dot(row.colorIndex, "mt-[4px]")}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[13px] font-bold leading-snug">
                          {row.project.name}
                        </span>
                        {lifeCircleLine(row.project)}
                        {lowCountBadge(row.stats.pairs.length)}
                      </span>
                    </button>
                    <CopyProjectNameButton
                      name={row.project.name}
                      toast={toast}
                      compact
                    />
                  </span>
                  {row.stats.medianPct != null && (
                    <button
                      type="button"
                      aria-expanded={avgExpanded}
                      aria-label={`${avgExpanded ? "收起" : "展開"}${row.project.name}平均獲利率、平均年化與平均價差`}
                      onClick={() => toggleExpandedAvg(row.project.slug)}
                      className="pressable mt-1 ml-[14px] inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
                    >
                      平均 <ChevronIcon dir={avgExpanded ? "up" : "down"} />
                    </button>
                  )}
                </span>
                {row.stats.medianPct != null ? (
                  <>
                    <span className="px-1.5 text-right">
                      <span className="block whitespace-nowrap leading-5">
                        <SignedPill
                          value={row.stats.medianPct}
                          text={signedPct(row.stats.medianPct)}
                          fontSize={metricFontSize(`↑ ${signedPct(row.stats.medianPct)}`, 16, rateColRem * 16 - 26, 12)}
                          ariaLabel={`中位獲利率${row.stats.medianPct > 0 ? "賺" : row.stats.medianPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.medianPct)}`}
                        />
                      </span>
                      {row.stats.medianAnnualPct != null ? (
                        <span
                          className="block whitespace-nowrap font-bold leading-4"
                          style={{
                            color: profitColor(row.stats.medianAnnualPct),
                            fontSize: metricFontSize(`年化 ↑ ${signedPct(row.stats.medianAnnualPct)}`, 11, rateColRem * 16 - 12, 10),
                          }}
                        >
                          年化 {signedArrow(row.stats.medianAnnualPct)}{" "}
                          {signedPct(row.stats.medianAnnualPct)}
                        </span>
                      ) : (
                        <span className="block whitespace-nowrap text-[11px] font-bold leading-4 text-[var(--dim)]">
                          年化 —
                          <br />
                          不足0.5年
                        </span>
                      )}
                    </span>
                    <span className="px-1.5 text-right">
                      {row.stats.medianProfitWan != null && (
                        <span className="block whitespace-nowrap leading-5">
                          <SignedPill
                            value={row.stats.medianProfitWan}
                            text={signedWan(row.stats.medianProfitWan)}
                            fontSize={metricFontSize(`↑ ${signedWan(row.stats.medianProfitWan)}`, 14, diffColRem * 16 - 26, 11)}
                            ariaLabel={`中位價差${row.stats.medianProfitWan > 0 ? "賺" : row.stats.medianProfitWan < 0 ? "賠" : "持平"} ${signedWan(row.stats.medianProfitWan)}`}
                          />
                        </span>
                      )}
                    </span>
                    <span className="pr-1.5">
                      <span className="block whitespace-nowrap text-right font-bold leading-5">
                        {row.stats.pairs.length}
                      </span>
                      <span
                        className="grid justify-end whitespace-nowrap text-[11px] font-bold leading-4"
                        style={{ gridTemplateColumns: pairsSubCols }}
                        aria-label={`賺 ${row.stats.winPairs} 組、賠 ${row.stats.losePairs} 組、持平 ${row.stats.flatPairs} 組`}
                      >
                        <span
                          className="text-right"
                          style={{ color: "var(--rise-frame-text)" }}
                        >
                          ↑{row.stats.winPairs}
                        </span>
                        <span aria-hidden />
                        <span
                          className="rounded-full px-[2px] text-right"
                          style={{
                            background: "var(--down)",
                            color: "var(--down-on)",
                          }}
                        >
                          ↓{row.stats.losePairs}
                        </span>
                        <span aria-hidden />
                        <span className="text-right text-[var(--dim)]">
                          {row.stats.flatPairs}
                        </span>
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="col-span-3 text-right text-xs text-[var(--dim)]">
                    {row.project.importedCount === 0
                      ? "待查證匯入"
                      : conditionActive && row.basePairCount > 0
                        ? "無符合轉手"
                        : "尚無轉手"}
                  </span>
                )}
              </div>
              {avgExpanded && row.stats.medianPct != null && (
                <div className="tnum mb-2 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[13px] leading-relaxed">
                  <span>
                    平均獲利率{" "}
                    {row.stats.avgPct != null ? (
                      <SignedPill
                        value={row.stats.avgPct}
                        text={signedPct(row.stats.avgPct)}
                        fontSize={13}
                        ariaLabel={`平均獲利率${row.stats.avgPct > 0 ? "賺" : row.stats.avgPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.avgPct)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">—</strong>
                    )}
                  </span>
                  <span>
                    平均年化{" "}
                    {row.stats.avgAnnualPct != null ? (
                      <SignedPill
                        value={row.stats.avgAnnualPct}
                        text={signedPct(row.stats.avgAnnualPct)}
                        fontSize={13}
                        ariaLabel={`平均年化${row.stats.avgAnnualPct > 0 ? "賺" : row.stats.avgAnnualPct < 0 ? "賠" : "持平"} ${signedPct(row.stats.avgAnnualPct)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">
                        — 不足0.5年不計
                      </strong>
                    )}
                  </span>
                  <span>
                    平均價差{" "}
                    {row.stats.avgProfitWan != null ? (
                      <SignedPill
                        value={row.stats.avgProfitWan}
                        text={signedWan(row.stats.avgProfitWan)}
                        fontSize={13}
                        ariaLabel={`平均價差${row.stats.avgProfitWan > 0 ? "賺" : row.stats.avgProfitWan < 0 ? "賠" : "持平"} ${signedWan(row.stats.avgProfitWan)}`}
                      />
                    ) : (
                      <strong className="font-extrabold">—</strong>
                    )}
                  </span>
                </div>
              )}
              </Fragment>
              );
            })}
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              主數字為中位，平均點「平均」展開・平＝持平・點表頭排序、再點切換升降
            </p>
          </section>

          {/* 各房型價差矩陣 */}
          {ranked.length > 0 && layoutLabels.length > 0 && (
            <section ref={profitLayoutSectionRef} aria-label="各房型中位數價差" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・各房型價差（${profitScreenshotConditionText}）`}
              />
              {sectionHead(
                "各房型價差",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-各房型價差"
                    toast={toast}
                    sectionRef={profitLayoutSectionRef}
                    label="截圖獲利率比較各房型價差區塊"
                  />
                <InfoPopover label="各房型價差">
                  <InfoBlock
                    title="看這張表"
                    items={[
                      "每格大字為該社區該房型的中位價差（萬元）",
                      "下方為中位獲利率與組數，平均預設收起",
                      "點「顯示平均」才並列平均價差與平均獲利率",
                      "「—」表示該社區沒有這個房型的轉手",
                      "社區為列、房型為欄，往下捲看更多社區，社區欄固定左側",
                    ]}
                  />
                  <InfoBlock
                    title="口徑"
                    items={[
                      "與中位獲利率同一口徑（含時間區間與已選房型，只列已選房型欄）",
                      "排除特殊交易（含透天、店面/一樓、事務所）與解約",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="whitespace-nowrap text-xs text-[var(--dim)]">
                  主數字為中位價差，平均預設收起
                </span>
                <button
                  type="button"
                  aria-pressed={showLayoutAvg}
                  aria-label={`${showLayoutAvg ? "收起" : "顯示"}各房型平均價差與平均獲利率`}
                  onClick={() => setShowLayoutAvg((v) => !v)}
                  className="pressable inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--surface2)] px-3 text-xs font-bold text-[var(--accent)]"
                >
                  {showLayoutAvg ? <>收起平均 <ChevronIcon dir="up" /></> : <>顯示平均 <ChevronIcon dir="down" /></>}
                </button>
              </div>
              {/* 社區列×房型欄（v1.12.31 對換）：社區往下捲、房型欄
                  置頂凍結，社區欄凍結左側；格內三行資訊多，手機保留
                  短距離橫滑看齊房型。共用 LayoutMatrixTable。 */}
              <LayoutMatrixTable
                labels={layoutLabels}
                rows={ranked.map((row) => ({
                  slug: row.project.slug,
                  name: row.project.name,
                  colorIndex: row.colorIndex,
                }))}
                numericColRem={layoutColRem}
                rowHeightRem={showLayoutAvg ? 6.75 : 4.25}
                ariaLabel="各房型價差表，社區列房型欄，可左右捲動"
                toast={toast}
                renderCell={(rowIndex, label) => {
                  const cell = ranked[rowIndex]?.stats.byLayout.find(
                    (l) => l.label === label,
                  );
                  return cell ? (
                    <>
                      <span className="block whitespace-nowrap leading-5">
                        <SignedPill
                          value={cell.medianProfitWan}
                          text={signedWan(cell.medianProfitWan)}
                          fontSize={metricFontSize(`↑ ${signedWan(cell.medianProfitWan)}`, 14, layoutColRem * 16 - 24, 11)}
                          ariaLabel={`中位價差${cell.medianProfitWan > 0 ? "賺" : cell.medianProfitWan < 0 ? "賠" : "持平"} ${signedWan(cell.medianProfitWan)}`}
                        />
                      </span>
                      <span
                        className="block whitespace-nowrap font-bold leading-[15px]"
                        style={{
                          color: profitColor(cell.medianPct),
                          fontSize: metricFontSize(`中位 ↑ ${signedPct(cell.medianPct)}`, 11, layoutColRem * 16 - 10, 10),
                        }}
                      >
                        中位 {signedArrow(cell.medianPct)}{" "}
                        {signedPct(cell.medianPct)}
                      </span>
                      <span className="block whitespace-nowrap text-[11px] leading-[15px] text-[var(--dim)]">
                        {cell.count} 組
                      </span>
                      {showLayoutAvg && (
                        <>
                          <span
                            className="block whitespace-nowrap font-bold leading-4"
                            style={{
                              color: profitColor(cell.avgProfitWan),
                              fontSize: metricFontSize(`平均 ↑ ${signedWan(cell.avgProfitWan)}`, 12, layoutColRem * 16 - 10, 10),
                            }}
                          >
                            平均 {signedArrow(cell.avgProfitWan)}{" "}
                            {signedWan(cell.avgProfitWan)}
                          </span>
                          <span
                            className="block whitespace-nowrap font-bold leading-[15px]"
                            style={{
                              color: profitColor(cell.avgPct),
                              fontSize: metricFontSize(`平均 ↑ ${signedPct(cell.avgPct)}`, 11, layoutColRem * 16 - 10, 9.5),
                            }}
                          >
                            平均 {signedArrow(cell.avgPct)}{" "}
                            {signedPct(cell.avgPct)}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="block text-sm leading-5 text-[var(--dim)]">—</span>
                  );
                }}
              />
              {noDataRows.length > 0 && (
                <p className="tnum mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
                  另有 {noDataRows.length} 個符合篩選且已選社區{conditionActive ? "無符合轉手" : "尚無轉手"}，未列入
                </p>
              )}
            </section>
          )}

          {/* 獲利王／賠售王 */}
          {(kings.length > 0 || lossKings.length > 0) && (
            <section ref={kingsSectionRef} aria-label="各社區獲利王與賠售王" className="rounded-2xl bg-[var(--surface)] px-4 py-4">
              <SectionScreenshotTitle
                title={`獲利率比較・獲利王／賠售王（${profitScreenshotConditionText}・排名基準：${kingBasis === "pct" ? "獲利率" : kingBasis === "annual" ? "年化獲利率" : "金額"}）`}
              />
              {sectionHead(
                "獲利王／賠售王",
                <span className="flex items-center gap-1">
                  <SectionScreenshotButton
                    baseName="獲利率比較-獲利王賠售王"
                    toast={toast}
                    sectionRef={kingsSectionRef}
                    label="截圖獲利率比較獲利王賠售王區塊"
                  />
                <InfoPopover label="獲利王與賠售王">
                  <InfoBlock
                    title="怎麼選"
                    items={[
                      "候選組為符合時間區間與已選房型的轉手組",
                      "排名基準可切金額／獲利率／年化獲利率",
                      "預設金額：獲利王賺最多、賠售王賠最多",
                      "每列顯示持有年數、獲利率與年化獲利率",
                      "點列可進該社區銷售表",
                    ]}
                  />
                  <InfoBlock
                    title="年化排名"
                    items={[
                      "持有不足 1 年者不列入年化排名",
                      "避免短持有把年化灌水",
                      "全組不足 1 年時照列，標示年化僅供參考",
                      "持有不足 0.5 年年化不計，顯示年化 —",
                    ]}
                  />
                </InfoPopover>
                </span>,
              )}
              <div className="mt-3">
                <KingBasisSegmented
                  value={kingBasis}
                  onChange={onKingBasisChange}
                />
                <p className="mt-2 whitespace-nowrap text-xs text-[var(--dim)]">
                  年化排名排除持有不足1年，全不足時照列標示
                </p>
              </div>
              {kings.length > 0 && (
                <div className="mt-1">
                  <p className="pt-2 text-xs font-bold text-[var(--dim)]">獲利王</p>
                  {kings.map((entry) => kingRow(entry, "profit"))}
                </div>
              )}
              {lossKings.length > 0 && (
                <div className="mt-1">
                  <p className="pt-2 text-xs font-bold text-[var(--dim)]">賠售王</p>
                  {lossKings.map((entry) => kingRow(entry, "loss"))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}, homeTabPropsEqual);

/* ---------- 首頁房價比較 tab（v1.10.0） ----------
   上半部條件比照獲利率比較（搜尋、四列多選篩選、社區選擇收合盒、
   時間區間同一版面），語意改成交口徑：全部／有成交／尚無成交、
   成交時間全部／近1／2／3年、成交年份全部年份／該年後成交，
   兩時間條件 AND 套用到走勢圖、排名、比較表、房型單價、
   最高／最低卡與勾選列筆數。預設全部＋全部年份看完整走勢。
   v1.31.0 過濾加總價／單價區間（比照成交明細共用
   PriceRangeFilter）：預設極值為目前範圍（符合搜尋／縣市等
   範圍篩選且已勾選社區）計入成交最低／最高，一律排除特殊
   交易、解約與無單價；與時間條件 AND 同步套用到走勢、排名、
   比較表、房型單價、最高／最低卡、勾選列筆數與成交狀態計數，
   偏好獨立保存、清除篩選一併清除。v1.37.0 上方過濾加房型
   多選（1房／2房／3房／4房以上，格局未顯示有成交才列）：
   與縣市等同款多選面板（搜尋／全選／清除、未選＝全部），
   交易層過濾與時間條件 AND，套用走勢、排名、比較表、房型
   表、最高／最低、符合占比、門檻統計與截圖條件；價格預設
   極值與成交年份筆數同口徑，每戶最新一筆與口徑變更不變。
   v1.36.0 總價／單價區間與
   門檻統計改每戶最新一筆判定：時間區間內先取每戶最新非特殊
   交易再套價格，舊歷次不入選不重複計入，預設極值、符合占比
   與門檻占比同口徑；未套價格區間時走勢／排名維持全部成交。
   偏好存獨立伺服器鍵、與獲利率頁分開記住；第一次進房價頁若無
   偏好，勾選先帶入獲利率頁目前勾選並存為房價頁起始值，之後
   各自獨立不回寫。下半部比照獲利率頁、獲利率改單價：成交單價
   走勢圖（多線、真實時間軸）→單價排名→比較表→各房型單價→
   單價最高／最低成交。資料與社區頁單價走勢／AI分析卡同口徑：
   每筆成交計一次，排除疑重複、解約、特殊交易（含店面/一樓、
   透天、事務所）與無單價紀錄，排除筆數在走勢圖 ⓘ 註明；
   單價萬/坪、兩位小數。顏色照 gi 色序（--bldg-*：藍→深橘→
   深黃→天藍→深藍→亮橘→深黃→藍灰→青藍），與獲利率頁同一社區
   同一色，不用紅綠對照（近期變化漲跌除外：漲亮紅底白字 ↑、
   跌螢光綠底深字 ↓ 膠囊標籤＋漲跌文字，與獲利率比較表同款）。
   v1.38.0 單價與總價同時看（不切換）：走勢上下兩圖（單價
   萬/坪、總價萬，軸單位分清）、排名／比較表／各房型同時列
   中位單價與中位總價（手機寬兩行不截斷）、最高／最低單價
   與總價各一組、門檻統計單價門檻與總價門檻可同時設定
   分別顯示占比（偏好分開保存、清除回預設）。總價不受單價
   口徑變更影響，註記照常說明。 */

