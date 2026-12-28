/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { fmt, fmtInt, median, rocToAd, tradeDateMs, tradeSortValue } from "../lib/format";
import { readViewState, savedViewScroll, updateViewState } from "../lib/prefs";
import { computePresaleSales } from "../lib/presale";
import { pageScrollTop, pageScroller, scrollPageTo, useScrollLock } from "../lib/scroll";
import { LAYOUT_ORDER_ALL, basisChangeByTxIdOf, basisChangedLatestHouseholds, buildHistory, buyWindowOptionsOf, compareSellWindowLabel, customSellRangeLabel, dateSelectionPrefsPatch, earliestBuyYearOf, filterResaleStatsByTime, historyTrendKeys, isSpecial, makeCustomSellWindow, matchesTxPriceRange, phantomNote, pickResaleKing, priceRangeActiveFlags, reconcileMatrix, resaleProfitStats, resolveStructure, soldLayoutLabel, txPriceBounds, txUnitKey, unitPriceBasisCounts, unitPriceBasisCountsText } from "../lib/tx";
import { BackButton } from "../shared/BackButton";
import { type Cell, type CommunityDateSelection, type CompareBuyWindow, type CompareKingBasis, type CompareSellWindow, type CustomMonthRange, DEFAULT_COMPARE_BUY_WINDOW, type HomeData, type OpenCellTarget, type Prefs, type ProjInfo, type ProjectData, type Tx, type TxPriceRange } from "../types";
import { ActionProgressBar, HEADER_ROUND_BUTTON_CLASS, StopLabel, fillProgressBeforeToast, phaseOf, type CompletingKind, type ToastFn } from "./ActionProgress";
import { CommunityBasicInfoTemplate, PropertyTypeTag, splitParenthetical, totalUnitsParts } from "./BasicInfo";
import { AiCommunitySummary, KeyStatCard, SourceSummaries, UnitPriceTrendChart } from "./CommunitySections";
import { CopyProjectNameButton, ResaleProfitCard } from "./CompareShared";
import { CustomMonthRangePanel } from "./CustomMonthRangePanel";
import { DetailSheet } from "./DetailSheet";
import { EditAliasesSheet } from "./EditAliasesSheet";
import { ExcludeSpecialToggle } from "./ExcludeSpecialToggle";
import { HeaderActionsMenu } from "./HeaderActionsMenu";
import { LivingAmenityAnalysis } from "./LivingAmenity";
import { Matrix, SalesYearChipList, type SalesYearMode } from "./Matrix";
import { LayoutDistributionCard, PresaleSalesCard } from "./PresaleSalesCard";
import { PriceRangeFilter, createPriceDraftStore, type PriceDraftStore } from "./PriceRangeFilter";
import { StatCard } from "./StatCard";
import { TxList } from "./TxList";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

export function fmtRequestedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/* ---------- 類型標籤（預售屋藍色；未知/待查證不顯示、不猜） ---------- */
export function txDetailExpandVisibility(
  top: number,
  height: number,
  stickyTop: number,
): boolean {
  const rootRect = pageScroller()?.getBoundingClientRect();
  const rootTop = (rootRect?.top ?? 0) + stickyTop;
  const rootBottom = rootRect?.bottom ?? window.innerHeight;
  const visibleH =
    Math.min(top + height, rootBottom) - Math.max(top, rootTop);
  return height > 0 && visibleH / height >= 0.5;
}

/* 明細控制組展開鈕共用 template（v1.12.51 使用者截圖要求）：
   控制組縮上去後，置頂標題列右上與成交明細標題列右側各放一顆
   一模一樣的按鈕，避免只縮到上面沒注意到。兩處共用同一元件、
   同尺寸同圖示同藍點，點任一顆都走同一支展開邏輯；aria-label
   由呼叫端帶位置區分，視覺完全一致。兩顆互斥顯示（v1.12.53
   使用者截圖：下面那顆出現時上面不用了）：明細那顆在畫面內
   可見時置頂那顆隱藏（原位留等寬空槽、版面不跳），明細那顆
   滑出畫面（捲進明細深處或滑回上方）置頂那顆才出現。 */
export function TxControlsExpandButton({
  activeCount,
  ariaLabel,
  onExpand,
  expanded = false,
}: {
  activeCount: number;
  ariaLabel: string;
  onExpand: () => void;
  /** 面板開著時 true（標題列小圖示再點收起，比照銷售表年份鈕）。 */
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-expanded={expanded}
      data-tx-controls-toggle="true"
      onClick={onExpand}
      className={`${HEADER_ROUND_BUTTON_CLASS} gap-0.5 text-base font-bold text-[var(--accent)]`}
    >
      <span aria-hidden className="leading-none">↓</span>
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
        <circle cx="15" cy="7" r="2.2" />
        <circle cx="9" cy="17" r="2.2" />
      </svg>
      {activeCount > 0 && (
        <span
          aria-hidden
          className="absolute right-[5px] top-[5px] h-2 w-2 shrink-0 rounded-full"
          style={{ background: "var(--accent)" }}
        />
      )}
    </button>
  );
}

/* ---------- 可停止的動作（小工具設計 Skill 1.42.0） ----------
   更新查證與重新整理執行中都可停止：再按一次取消，進度凍結、
   跳「已停止」toast、保留原資料，取消後不跳成功 toast。
   更新停止會呼叫 cancelUpdate 清除伺服器查證旗標，背景查證每步
   檢查旗標、取消後不存檔（importData 亦有伺服器守門）。 */

export function useStoppableUpdate(toast: ToastFn) {
  const queryClient = useQueryClient();
  const [completing, setCompleting] = useState<
    Record<string, Exclude<CompletingKind, null>>
  >({});
  const [stopping, setStopping] = useState<Set<string>>(new Set());
  const cancelledSendRef = useRef<Set<string>>(new Set());
  const clearStopping = (slug: string) =>
    setStopping((prev) => {
      const next = new Set(prev);
      next.delete(slug);
      return next;
    });
  const invalidate = async (slug: string) => {
    await queryClient.invalidateQueries({ queryKey: ["home"] });
    await queryClient.invalidateQueries({ queryKey: ["project", slug] });
  };
  /** 通知伺服器取消查證；失敗要明說，不假裝已停止。 */
  const cancelRemote = async (slug: string) => {
    try {
      const r = await api.cancelUpdate({ slug });
      if (!r.ok) throw new Error(r.error ?? "cancel failed");
    } catch {
      toast("error", "停止失敗，查證可能仍在進行，請再按一次停止");
    } finally {
      await invalidate(slug);
      clearStopping(slug);
    }
  };
  const clearCompleting = (slug: string) =>
    setCompleting((m) => {
      const next = { ...m };
      delete next[slug];
      return next;
    });
  const requestUpdate = useMutation({
    mutationFn: async (slug: string) => await api.requestUpdate({ slug }),
    onMutate: (slug: string) => {
      queryClient.setQueryData<HomeData>(["home"], (old) =>
        old
          ? {
              ...old,
              projects: old.projects.map((p) =>
                p.slug === slug
                  ? {
                      ...p,
                      status: "updating",
                      updateRequested: true,
                      updateRequestedAt: new Date().toISOString(),
                      data: { ...p.data, updateRequested: true },
                    }
                  : p,
              ),
            }
          : old,
      );
      queryClient.setQueryData<ProjectData>(["project", slug], (old) =>
        old?.project
          ? {
              ...old,
              project: {
                ...old.project,
                status: "updating",
                updateRequested: true,
                updateRequestedAt: new Date().toISOString(),
                data: { ...old.project.data, updateRequested: true },
              },
            }
          : old,
      );
    },
    onSuccess: async (r) => {
      if (cancelledSendRef.current.has(r.slug)) {
        // 送出途中被停止：撤回剛送出的要求，不跳成功 toast。
        cancelledSendRef.current.delete(r.slug);
        await cancelRemote(r.slug);
        return;
      }
      await invalidate(r.slug);
      await fillProgressBeforeToast(
        (kind) => setCompleting((m) => ({ ...m, [r.slug]: kind })),
        r.ok ? "success" : "error",
      );
      toast(
        r.ok ? "success" : "error",
        r.ok
          ? "已送出更新要求，Muse 查證後會匯入"
          : (r.error ?? "送出更新要求失敗，請稍後再試"),
      );
      clearCompleting(r.slug);
    },
    onError: async (_e, slug) => {
      if (cancelledSendRef.current.has(slug)) {
        cancelledSendRef.current.delete(slug);
        await invalidate(slug);
        clearStopping(slug);
        return;
      }
      await invalidate(slug);
      await fillProgressBeforeToast(
        (kind) => setCompleting((m) => ({ ...m, [slug]: kind })),
        "error",
      );
      toast("error", "送出更新要求失敗，請稍後再試");
      clearCompleting(slug);
    },
  });
  const stopUpdate = (slug: string) => {
    if (stopping.has(slug)) return;
    setStopping((prev) => new Set(prev).add(slug));
    toast("stopped", "已停止更新，保留原資料");
    if (requestUpdate.isPending && requestUpdate.variables === slug) {
      // 要求還在送出途中：等它回來再撤回（onSuccess 處理），
      // 進度先凍結、不跳成功 toast。
      cancelledSendRef.current.add(slug);
    } else {
      void cancelRemote(slug);
    }
  };
  return { requestUpdate, completing, stopping, stopUpdate };
}

export function useStoppableRefresh({
  run,
  queryKeys,
  toast,
  successText,
}: {
  run: () => Promise<void>;
  queryKeys: string[][];
  toast: ToastFn;
  successText: string;
}) {
  const queryClient = useQueryClient();
  const [completing, setCompleting] = useState<CompletingKind>(null);
  const [stopping, setStopping] = useState(false);
  const cancelledRef = useRef(false);
  const mutation = useMutation({
    mutationFn: run,
    onSuccess: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "success");
      toast("success", successText);
      setCompleting(null);
    },
    onError: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "error");
      toast("error", "重新整理失敗，請稍後再試");
      setCompleting(null);
    },
  });
  const start = () => {
    if (mutation.isPending) return;
    cancelledRef.current = false;
    setStopping(false);
    mutation.mutate();
  };
  const stop = () => {
    if (!mutation.isPending || stopping) return;
    cancelledRef.current = true;
    setStopping(true);
    // 取消進行中的查詢：結果不寫回，保留原本資料。
    for (const queryKey of queryKeys)
      void queryClient.cancelQueries({ queryKey });
    toast("stopped", "已停止重新整理，保留原資料");
  };
  return { mutation, completing, stopping, start, stop };
}

/* ---------- 剔除特殊交易 toggle（銷售表與成交明細共用同一狀態、即時同步） ----------
   v1.35.0 開關本體換跨工具共用 Toggle（shared/Toggle.tsx 同步副本，
   iOS 27 綠 64×28、白色長橢圓膠囊旋鈕定版，取代本地藍色舊版）；
   標籤文字與切換時捲動錨定補償保留在這一層。 */
export const TX_CONTROLS_COLLAPSED_KEY = "tx-controls-collapsed-manual";

/* memo：首頁資料背景重抓（別的社區匯入/更新）不連帶重繪目前社區頁，
   使用者在別的社區頁完全不受影響、不閃不跳；本社區資料失效時靠
   自己的 query 原地合併更新。props 參照在 App 端固定（useCallback）。 */
export const ProjectPage = memo(function ProjectPage({
  slug,
  prefs,
  setPrefs,
  savedPrefs,
  savePref,
  kingBasis,
  onKingBasisChange,
  seedSellWindow,
  seedBuyWindow,
  initialTarget,
  onBack,
  toast,
  darkMode,
  onDarkModeChange,
}: {
  slug: string;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  /** 伺服器偏好全表＋保存（生活機能標準選擇，v1.29.0）。 */
  savedPrefs: Record<string, unknown> | null;
  savePref: (key: string, value: unknown, errorText: string) => void;
  /** 獲利王／賠售王排名基準（與獲利率比較頁共用同一伺服器偏好）。 */
  kingBasis: CompareKingBasis;
  onKingBasisChange: (v: CompareKingBasis) => void;
  /** 時間條件起始值：帶入外層獲利率比較頁目前條件，社區內改選
   *  只影響本頁、不回寫外層；離開再進重新帶入。 */
  seedSellWindow: CompareSellWindow;
  seedBuyWindow: CompareBuyWindow;
  /** 從最高／最低卡、王卡點進來時定位銷售表該格＋彈 Dialog。 */
  initialTarget?: OpenCellTarget | null;
  onBack: () => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
  darkMode: boolean;
  onDarkModeChange: (v: boolean) => void;
}) {
  /* 社區頁時間條件本地狀態：起始帶入外層目前條件；外層偏好晚到
     （重載直接還原社區頁）且使用者尚未在社區內改選時跟著更新
     起始值，改選後只影響本頁、不回寫外層偏好與 session。 */
  const timeWindowTouchedRef = useRef(false);
  const [sellWindow, setSellWindowState] =
    useState<CompareSellWindow>(seedSellWindow);
  const [buyWindow, setBuyWindowState] =
    useState<CompareBuyWindow>(seedBuyWindow);
  useEffect(() => {
    if (timeWindowTouchedRef.current) return;
    setSellWindowState(seedSellWindow);
    setBuyWindowState(seedBuyWindow);
  }, [seedSellWindow, seedBuyWindow]);
  const setSellWindow = (v: CompareSellWindow) => {
    timeWindowTouchedRef.current = true;
    setSellWindowState(v);
  };
  const setBuyWindow = (v: CompareBuyWindow) => {
    timeWindowTouchedRef.current = true;
    setBuyWindowState(v);
  };
  const query = useQuery({
    queryKey: ["project", slug],
    queryFn: () => api.getProject({ slug }),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (q) => (q.state.data?.project?.updateRequested ? 15000 : false),
  });
  const [selected, setSelected] = useState<{
    cell: Cell;
    anchor: HTMLElement;
    txId?: number;
    notice?: string;
  } | null>(null);
  const matrixWrapRef = useRef<HTMLDivElement>(null);
  /* dialog 關閉先播收回被點格子的動畫（DetailSheet closing），
     播完才清 selected 卸載；收回中改點另一格直接切換新格進場。 */
  const [sheetClosing, setSheetClosing] = useState(false);
  const [editingAliases, setEditingAliases] = useState(false);
  /* 明細控制組（v1.31.0 使用者定版比照銷售表）：往下滑不自動
     縮合、無縮合動畫，控制組跟頁面捲走，超過明細過濾區後
     標題列直接顯示小圖示（同銷售表年份鈕），點按開浮動面板
     用同一組控制，離開明細區小圖示與面板消失。縮合只靠手動
     箭頭，狀態存獨立偏好保留（session 優先、次伺服器偏好，
     全社區共用一份、重進還原）；浮動面板開關與控制組可見性
     為本頁暫時狀態。條件數由 TxList 回報給藍點提示。 */
  const txControlsTouchedRef = useRef(
    readViewState().txControlsCollapsed != null,
  );
  const [txControlsCollapsed, setTxControlsCollapsedState] =
    useState<boolean>(
      () =>
        readViewState().txControlsCollapsed ??
        (typeof savedPrefs?.[TX_CONTROLS_COLLAPSED_KEY] === "boolean"
          ? (savedPrefs[TX_CONTROLS_COLLAPSED_KEY] as boolean)
          : false),
    );
  useEffect(() => {
    if (txControlsTouchedRef.current) return;
    const raw = savedPrefs?.[TX_CONTROLS_COLLAPSED_KEY];
    if (typeof raw === "boolean") setTxControlsCollapsedState(raw);
  }, [savedPrefs]);
  const [txControlsPanelOpen, setTxControlsPanelOpen] = useState(false);
  const [txControlsInView, setTxControlsInView] = useState(true);
  const [txActiveControlCount, setTxActiveControlCount] = useState(0);
  /* 過濾後筆數（TxList 回報）：標題旁與已匯入總筆數並列，
     未回報前 null 不顯示，避免先閃一個錯數字。 */
  const [txFilteredCount, setTxFilteredCount] = useState<number | null>(null);
  /* 標題列實際高度：名稱／標籤換行時變高，銷售表與明細置頂列
     依此定位在標題列下方（全幅列貼齊頂部 top-0，高度＋8px
     間隔），不重疊、不浮進標題列；ResizeObserver 跟著換行
     即時更新。 */
  const [headerH, setHeaderH] = useState(56);
  const headerRoRef = useRef<ResizeObserver | null>(null);
  const headerRefCallback = useCallback((el: HTMLElement | null) => {
    headerRoRef.current?.disconnect();
    headerRoRef.current = null;
    if (!el) return;
    setHeaderH(el.offsetHeight);
    const ro = new ResizeObserver(() => setHeaderH(el.offsetHeight));
    ro.observe(el);
    headerRoRef.current = ro;
  }, []);
  const stickyTop = headerH + 8;
  /* 兩顆展開鈕互斥（v1.12.53 使用者截圖）：明細標題右側那顆在
     畫面內可見時，置頂標題列右上那顆隱藏；明細那顆滑出畫面
     （捲進明細深處被置頂列蓋住、或滑回上方明細在畫面下方）
     置頂那顆才出現。IntersectionObserver 以置頂列下緣為可見
     上界（rootMargin 上縮 stickyTop），按鈕露出一半以上算
     可見；0.35/0.65 遲滯帶避免邊界慢捲時兩顆閃爍切換。
     置頂那顆隱藏時原位留等寬空槽，名稱寬度與 … 位置不變、
     切換不跳動。 */
  const [txDetailExpandVisible, setTxDetailExpandVisible] = useState(false);
  const txDetailExpandRoRef = useRef<IntersectionObserver | null>(null);
  const txDetailExpandRefCallback = useCallback(
    (el: HTMLElement | null) => {
      txDetailExpandRoRef.current?.disconnect();
      txDetailExpandRoRef.current = null;
      if (!el) {
        setTxDetailExpandVisible(false);
        return;
      }
      /* 掛載當下同步量測（v1.31.1 修收合閃現）：不等觀察器
         非同步回報，paint 前就把可見狀態定版，標題列小圖示
         不短暫出現再消失；之後捲動仍由觀察器遲滯帶接手。
         收合造成頁面變矮、捲動被夾限時，量到的也是夾限後
         的最終位置。 */
      const rect = el.getBoundingClientRect();
      setTxDetailExpandVisible(
        txDetailExpandVisibility(rect.top, rect.height, stickyTop),
      );
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.intersectionRatio >= 0.65)
            setTxDetailExpandVisible(true);
          else if (entry.intersectionRatio <= 0.35)
            setTxDetailExpandVisible(false);
        },
        {
          root: pageScroller(),
          rootMargin: `-${stickyTop}px 0px 0px 0px`,
          threshold: [0, 0.35, 0.65, 1],
        },
      );
      io.observe(el);
      txDetailExpandRoRef.current = io;
    },
    [stickyTop],
  );
  /* 明細展開鈕只在明細區段內（v1.22.1 使用者截圖：離開成交
     明細、滑回上方基本資料／格局分佈，標題列那顆還在）。
     區塊專屬置頂只服務該區塊（小工具設計定版）：以整個成交
     明細 section 與「置頂標題列下方」可見區的交集判定——
     往上滑出（section 掉到畫面下方）或往下滑過（section 底
     滑到標題列下緣之上）都不算在區段內，標題列展開鈕連同
     等寬空槽一起消失、名稱字級回正常；滑回明細區才再出現。
     縮合狀態本身不動（只靠手動、狀態保留），回明細仍是原
     狀態。銷售表年份鈕同原則已由 matrixStuck（置頂組被表底
     推走即消失）把關，明細小圖示比照同一行為。 */
  const [txSectionEl, setTxSectionEl] = useState<HTMLElement | null>(null);
  const [txSectionInView, setTxSectionInView] = useState(false);
  useEffect(() => {
    if (!txSectionEl) {
      setTxSectionInView(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setTxSectionInView(entry.isIntersecting);
      },
      {
        root: pageScroller(),
        rootMargin: `-${stickyTop}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    io.observe(txSectionEl);
    return () => io.disconnect();
  }, [txSectionEl, stickyTop]);
  /* 離開明細區浮動面板一併關（同銷售表置頂結束面板關閉）。 */
  useEffect(() => {
    if (!txSectionInView) setTxControlsPanelOpen(false);
  }, [txSectionInView]);
  /* 手動縮合／展開（v1.31.1 修收合閃現）：收合當下同步判定
     明細標題展開鈕是否可見、與收合狀態同一批更新，標題列
     小圖示一次到位——明細標題那顆可見就直接留等寬空槽、
     不先閃小圖示再消失；標題那顆不可見（浮動面板收起等）
     小圖示照常直接顯示。展開鈕絕對定位在 section top-2
     （8px）、高 40px，收合不移動明細標題列，收合前量
     section 位置即收合後位置；掛載同步量測再兜底捲動
     夾限與還原情境。 */
  const setTxControlsCollapsed = useCallback(
    (next: boolean) => {
      txControlsTouchedRef.current = true;
      if (next && txSectionEl) {
        const rect = txSectionEl.getBoundingClientRect();
        setTxDetailExpandVisible(
          txDetailExpandVisibility(rect.top + 8, 40, stickyTop),
        );
      } else if (!next) {
        setTxDetailExpandVisible(false);
      }
      setTxControlsCollapsedState(next);
      updateViewState({ txControlsCollapsed: next });
      savePref(
        TX_CONTROLS_COLLAPSED_KEY,
        next,
        "明細控制組狀態保存失敗，下次開啟可能未還原",
      );
    },
    [savePref, stickyTop, txSectionEl],
  );
  /* 標題列小圖示（比照銷售表往下滑過濾變小圖示）：人還在明細
     區段內、控制組已捲出可見區（超過明細過濾區）直接顯示，
     無動畫；縮合中明細標題那顆不可見時也顯示。面板開著時
     保留小圖示再點收起。明細標題那顆可見時標題列留等寬空槽
     互斥（版面不跳），離開區段整顆消失不留空槽。 */
  const txHeaderIconVisible =
    txSectionInView &&
    (txControlsPanelOpen ||
      !txControlsInView ||
      (txControlsCollapsed && !txDetailExpandVisible));
  const txHeaderExpandSlot =
    txSectionInView &&
    (txHeaderIconVisible ||
      (txControlsCollapsed && txDetailExpandVisible));
  const selectedKey = selected
    ? `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`
    : null;
  const handleCell = (cell: Cell, anchor: HTMLElement, txId?: number) => {
    const key = `${cell.building}|${cell.unit}|${cell.floor}`;
    if (
      selected &&
      `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}` ===
        key &&
      selected.txId === txId
    ) {
      setSheetClosing(true);
      return;
    }
    setSheetClosing(false);
    setSelected({ cell, anchor, txId });
  };
  /* 定位到銷售表指定格並彈出該筆 Dialog（最高／最低卡、王卡
     點進來，相當於自己點了那一格）：棟別自動切到該戶所在棟、
     銷售表水平捲動把該欄帶入畫面、整頁捲到該格在置頂標題列
     下方可見，格子呈既有選取狀態，Dialog 內容為指定 txId
     （歷次表標「本次查看」）。銷售表無對應格時仍彈 Dialog
     並短註明示，不跳錯戶。 */
  const locateCell = (target: OpenCellTarget) => {
    const cells = query.data?.cells ?? [];
    const cell = cells.find(
      (c) =>
        c.building === target.building &&
        c.unit === target.unit &&
        c.floor === target.floor,
    );
    if (cell && prefs.building !== cell.building)
      setPrefs({ ...prefs, building: cell.building });
    const key = `${target.building}|${target.unit}|${target.floor}`;
    let attempts = 0;
    const tryLocate = () => {
      attempts += 1;
      const el = document.querySelector<HTMLElement>(
        `[data-cell-key="${CSS.escape(key)}"]`,
      );
      if (cell && !el && attempts < 40) {
        window.setTimeout(tryLocate, 60);
        return;
      }
      if (cell && el) {
        const scrollerEl = el.closest<HTMLElement>(".frozen-table-scroll");
        if (scrollerEl) {
          const er = el.getBoundingClientRect();
          const sr = scrollerEl.getBoundingClientRect();
          scrollerEl.scrollLeft += er.left - sr.left - 76;
        }
        const rect = el.getBoundingClientRect();
        scrollPageTo(Math.max(0, pageScrollTop() + rect.top - 168));
        lastScrollRef.current = pageScrollTop();
        window.setTimeout(() => {
          setSheetClosing(false);
          setSelected({ cell, anchor: el, txId: target.txId });
        }, 90);
        return;
      }
      // 銷售表無此格：捲到銷售表區塊，彈該筆 Dialog 並明示。
      const wrap = matrixWrapRef.current;
      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        scrollPageTo(Math.max(0, pageScrollTop() + rect.top - 76));
        lastScrollRef.current = pageScrollTop();
      }
      window.setTimeout(() => {
        setSheetClosing(false);
        setSelected({
          cell: {
            building: target.building,
            unit: target.unit,
            floor: target.floor,
            status: "registered",
          } as Cell,
          anchor: wrap ?? document.body,
          txId: target.txId,
          notice: "銷售表無此格（位置待查證），以下為該筆成交明細。",
        });
      }, 90);
    };
    window.setTimeout(tryLocate, 60);
  };
  const initialTargetDoneRef = useRef(false);
  useEffect(() => {
    if (!initialTarget || initialTargetDoneRef.current) return;
    if (!query.data?.project) return;
    initialTargetDoneRef.current = true;
    locateCell(initialTarget);
    // locateCell 讀當下 prefs/query，進頁只跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTarget, query.data?.project]);
  const refreshCtl = useStoppableRefresh({
    run: async () => {
      const r = await query.refetch();
      if (r.error) throw r.error;
    },
    queryKeys: [["project", slug]],
    toast,
    successText: "資料已重新整理",
  });
  const refresh = refreshCtl.mutation;
  const updateCtl = useStoppableUpdate(toast);
  const requestUpdate = updateCtl.requestUpdate;
  const updateStopping = updateCtl.stopping.has(slug);

  const data = query.data;
  /* 捲動還原與原地合併錨定：整頁重載後資料一到（paint 前）直接捲回
     session 存的位置，不先閃頂部/首頁；之後本社區背景匯入合併新資料
     時，若內容高度變化把捲動拉走，layout effect 在 paint 前補回使用者
     最後捲到的位置，不跳動。主動點進來時 open() 已把存的位置清零。 */
  const scrollRestoredRef = useRef(false);
  const lastScrollRef = useRef(savedViewScroll(slug));
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        lastScrollRef.current = pageScrollTop();
      });
    };
    const scroller = pageScroller();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  useLayoutEffect(() => {
    if (!data?.project) return;
    if (!scrollRestoredRef.current) {
      scrollRestoredRef.current = true;
      const target = savedViewScroll(slug);
      lastScrollRef.current = target;
      if (target > 0) scrollPageTo(target);
      return;
    }
    const target = lastScrollRef.current;
    if (Math.abs(pageScrollTop() - target) > 1) scrollPageTo(target);
  }, [data, slug]);
  /** 同戶歷次交易配對（舊到新，疑重複不列入）與次數，銷售表徽章/明細標記/dialog 共用。 */
  const historyByKey = useMemo(
    () => buildHistory(data?.transactions ?? []),
    [data],
  );
  const historyCounts = useMemo(
    () => new Map([...historyByKey.entries()].map(([k, v]) => [k, v.length])),
    [historyByKey],
  );
  /** 最新交易上漲／下跌的戶（只看最新一筆 vs 前一筆總價）：銷售表
   *  粗框＋左上角 icon＋圖例戶數、明細左粗條與戶型右徽章共用。 */
  const {
    latestDown: latestDownKeys,
    latestUp: latestUpKeys,
  } = useMemo(
    () => historyTrendKeys(historyByKey),
    [historyByKey],
  );
  /** 轉手獲利統計（未套時間條件）：AI 概況卡維持自己的近 2 年口徑，
   *  買入時間下拉選項組數與「無符合」區分也看這份。 */
  const baseProfitStats = useMemo(
    () => resaleProfitStats(historyByKey, slug),
    [historyByKey, slug],
  );
  /* 買入時間實際條件：起始帶入外層；帶入的是預設 2024 年後、
     但本社區最早買入晚於 2024 年（或尚無轉手組）時，2024 年後
     不在動態選項範圍內，起始值改最早買入年份（涵蓋組數與
     2024 年後相同）或全部年份，短註明示實際條件。使用者在
     社區內改選後（touched）一律照選的值，即使落在範圍外也
     保留顯示為目前選項，不自動改掉。 */
  const earliestBuyYear = earliestBuyYearOf(baseProfitStats.pairs);
  const effectiveBuyWindow: CompareBuyWindow =
    !timeWindowTouchedRef.current &&
    buyWindow === DEFAULT_COMPARE_BUY_WINDOW &&
    (earliestBuyYear == null || earliestBuyYear > 2024)
      ? earliestBuyYear == null
        ? "all"
        : `from:${earliestBuyYear}`
      : buyWindow;
  /* 時間條件篩選後的統計（起始帶入外層、社區內可改不回寫）：
     轉手獲利卡組數／賺賠平／中位／房型與獲利王／賠售王同口徑，
     全部／全部時與未過濾數字一致。 */
  const profitStats = useMemo(
    () =>
      filterResaleStatsByTime(baseProfitStats, sellWindow, effectiveBuyWindow),
    [baseProfitStats, sellWindow, effectiveBuyWindow],
  );
  const buyWindowOptions = useMemo(
    () => buyWindowOptionsOf(baseProfitStats.pairs, effectiveBuyWindow),
    [baseProfitStats, effectiveBuyWindow],
  );
  /* 王依目前排名基準從時間條件篩選後的 pairs 選（與比較頁同一支
     pickResaleKing）：轉手獲利卡、銷售表王冠、明細王冠徽章與
     獲利王／賠售王 checkbox 共用同一組王，切換條件或基準一起換，
     不出現卡片與王冠不同戶。 */
  const pickedKing = useMemo(
    () => pickResaleKing(profitStats.pairs, "profit", kingBasis),
    [profitStats, kingBasis],
  );
  const pickedLossKing = useMemo(
    () => pickResaleKing(profitStats.pairs, "loss", kingBasis),
    [profitStats, kingBasis],
  );
  const kingKey = pickedKing ? pickedKing.pair.key : null;
  const lossKingKey = pickedLossKing ? pickedLossKing.pair.key : null;
  /** 銷售表每格固定顯示該戶最新一筆交易（成交日期、單價、總價、
   *  P 標記皆取此筆；特殊交易為最新一筆時維持既有斜紋標示、
   *  剔除 toggle 只影響統計口徑）。只由交易資料依日期排序算出，
   *  不讀 Dialog 查看狀態：Dialog 內切換歷次交易、關閉後，
   *  格子內容永遠是最新一筆。疑重複只在無真實交易時墊底。 */
  const latestTxByKey = useMemo(() => {
    const m = new Map<string, Tx>();
    const sorted = [...(data?.transactions ?? [])].sort(
      (a, b) => tradeSortValue(a.tradeDate) - tradeSortValue(b.tradeDate) || a.id - b.id,
    );
    for (const t of sorted) {
      const key = txUnitKey(t);
      if (t.source.includes("疑重複") && m.has(key)) continue;
      m.set(key, t);
    }
    return m;
  }, [data]);

  /* 共用時間選項（v1.12.53 四處同一狀態）：銷售表上方控制組、
     往下滑置頂面板、成交明細時間區間、單價走勢圖共用
     prefs.dateSelection 一份，任一處改其他三處即時跟上，存
     共用偏好全建案記住。銷售表未置頂時年份列在合併區塊下半部
     （全部／近1/2/3年＋自訂區間＋其他年份逐年多選，Matrix
     內渲染）；滑到棟別置頂組置頂時改標題列圓按鈕開同一組
     面板，滑超過銷售表按鈕即消失。選項與戶數由銷售表每戶
     最新一筆成交日期即時推導；銷售表以最新一筆判定淡化、
     明細逐筆過濾、走勢只畫選定期間，近 N 年基準口徑各
     surface 不同（銷售表資料最新年份、明細今天、走勢最新
     成交月），各處說明註明。 */
  const dateSelection = prefs.dateSelection;
  const setDateSelection = (sel: CommunityDateSelection) =>
    setPrefs({ ...prefs, ...dateSelectionPrefsPatch(sel) });
  const yearMode: SalesYearMode =
    dateSelection.mode === "customYears" ? "custom" : dateSelection.mode;
  const selectedYears = dateSelection.years;
  const yearRange = dateSelection.range;
  /* 自訂區間未套用草稿（v1.12.53）：四處共用同一份，任一處改
     年月其他處即時跟上，捲上捲下草稿不消失；null＝跟隨套用值／
     預設草稿，套用或取消清回 null。 */
  const [yearRangeDraft, setYearRangeDraft] =
    useState<CustomMonthRange | null>(null);
  const [yearPanelOpen, setYearPanelOpen] = useState(false);
  /* 捲動隔離（v1.29.4）：年份／價格面板開著鎖背景、面板自捲。 */
  useScrollLock(yearPanelOpen);
  const [yearPanelRangeOpen, setYearPanelRangeOpen] = useState(false);
  const [matrixStuck, setMatrixStuck] = useState(false);
  /* 置頂結束（捲回上方或滑超過銷售表）標題按鈕消失，面板一併關；
     面板關閉時自訂區間展開區一併收起，下次開啟回到選項列表。 */
  useEffect(() => {
    if (!matrixStuck) setYearPanelOpen(false);
  }, [matrixStuck]);
  useEffect(() => {
    if (!yearPanelOpen) setYearPanelRangeOpen(false);
  }, [yearPanelOpen]);
  const yearCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const tx of latestTxByKey.values()) {
      const y = Number(rocToAd(tx.tradeDate).split("/")[0]);
      if (Number.isFinite(y)) m.set(y, (m.get(y) ?? 0) + 1);
    }
    return m;
  }, [latestTxByKey]);
  const availableYears = useMemo(
    () => [...yearCounts.keys()].sort((a, b) => b - a),
    [yearCounts],
  );
  const maxDataYear = availableYears[0] ?? null;
  const activeYears = useMemo<Set<number> | null>(() => {
    if (yearMode === "all" || yearMode === "range" || maxDataYear == null)
      return null;
    if (yearMode === "custom") {
      const picked = selectedYears.filter((y) => yearCounts.has(y));
      return picked.length ? new Set(picked) : null;
    }
    const span = Number(yearMode[0]);
    return new Set(availableYears.filter((y) => y > maxDataYear - span));
  }, [yearMode, selectedYears, yearCounts, availableYears, maxDataYear]);
  const yearFilterActive =
    activeYears != null || (yearMode === "range" && yearRange != null);
  /* 年份條件判定統一走這支：逐年／近年看最新一筆年份；自訂區間
     看起訖年月（含起訖月整月，日期只到年月者以該月 15 日計，
     與獲利率／房價比較時間區間同口徑）。無法解析日期者區間外。 */
  const matchesSalesYear = useCallback(
    (tx: Tx) => {
      if (yearMode === "range" && yearRange) {
        const ms = tradeDateMs(tx.tradeDate);
        return (
          ms != null &&
          ms >= Date.UTC(yearRange.fromYear, yearRange.fromMonth - 1, 1) &&
          ms < Date.UTC(yearRange.toYear, yearRange.toMonth, 1)
        );
      }
      if (!activeYears) return true;
      return activeYears.has(Number(rocToAd(tx.tradeDate).split("/")[0]));
    },
    [yearMode, yearRange, activeYears],
  );
  const yearMatchCount = useMemo(() => {
    if (!yearFilterActive) return 0;
    let n = 0;
    for (const c of data?.cells ?? []) {
      const tx = latestTxByKey.get(`${c.building}|${c.unit}|${c.floor}`);
      if (tx && matchesSalesYear(tx)) n += 1;
    }
    return n;
  }, [yearFilterActive, matchesSalesYear, data, latestTxByKey]);
  /* 總價／單價區間過濾（v1.12.52）：銷售表控制組、置頂面板與
     成交明細共用同一份狀態（prefs.txPriceRanges[slug]）與
     PriceRangeFilter template；預設本社區明細最低／最高（不含特殊交易），
     銷售表以每戶最新一筆判定區間外淡化，明細逐筆過濾。 */
  const priceBounds = useMemo(
    () => txPriceBounds(data?.transactions ?? []),
    [data],
  );
  /* 價格區間未套用草稿 store（v1.12.53）：銷售表上方、置頂面板、
     成交明細三處共用同一份，任一處打字其他處即時跟上；ProjectPage
     以 slug 為 key 重掛，換社區自動換新 store 不帶舊草稿。 */
  const priceDraftStoreRef = useRef<PriceDraftStore | null>(null);
  if (priceDraftStoreRef.current == null)
    priceDraftStoreRef.current = createPriceDraftStore();
  const priceDraftStore = priceDraftStoreRef.current;
  const appliedPriceRange = prefs.txPriceRanges[slug] ?? null;
  const priceFlags = priceBounds
    ? priceRangeActiveFlags(appliedPriceRange, priceBounds)
    : { total: false, unit: false, any: false };
  const matchesPrice = useCallback(
    (tx: Tx) =>
      !priceBounds || matchesTxPriceRange(tx, appliedPriceRange, priceBounds),
    [priceBounds, appliedPriceRange],
  );
  const priceMatchCount = useMemo(() => {
    if (!priceFlags.any) return 0;
    let n = 0;
    for (const c of data?.cells ?? []) {
      const tx = latestTxByKey.get(`${c.building}|${c.unit}|${c.floor}`);
      if (tx && matchesPrice(tx)) n += 1;
    }
    return n;
  }, [priceFlags.any, matchesPrice, data, latestTxByKey]);
  const applyPriceRange = (range: TxPriceRange | null) => {
    const next = { ...prefs.txPriceRanges };
    if (range) next[slug] = range;
    else delete next[slug];
    setPrefs({ ...prefs, txPriceRanges: next });
  };
  const priceSummary =
    priceBounds && priceFlags.any
      ? [
          priceFlags.total &&
            `總價 ${fmtInt(appliedPriceRange?.totalMin ?? priceBounds.totalMin)}–${fmtInt(appliedPriceRange?.totalMax ?? priceBounds.totalMax)}萬`,
          priceFlags.unit &&
            `單價 ${fmt(appliedPriceRange?.unitMin ?? priceBounds.unitMin)}–${fmt(appliedPriceRange?.unitMax ?? priceBounds.unitMax)}萬/坪`,
        ]
          .filter(Boolean)
          .join("、")
      : null;
  /* 自訂區間預設草稿：資料最新年份往前 3 年整段（最新年-2 年
     1 月到最新年 12 月），與近3年涵蓋範圍一致再微調；起始年
     不早於資料最早年份（v1.12.50：該社區只有 2026 年，
     草稿 2026/1–2026/12，不出現無資料的 2024 年）；合併
     區塊與置頂面板共用同一預設。 */
  const minDataYear = availableYears[availableYears.length - 1] ?? null;
  const defaultYearRange: CustomMonthRange = {
    fromYear: Math.max(
      (maxDataYear ?? new Date().getFullYear()) - 2,
      minDataYear ?? (maxDataYear ?? new Date().getFullYear()) - 2,
    ),
    fromMonth: 1,
    toYear: maxDataYear ?? new Date().getFullYear(),
    toMonth: 12,
  };
  const applyYearRange = (range: CustomMonthRange) => {
    setDateSelection({ ...dateSelection, mode: "range", range });
    setYearRangeDraft(null);
  };
  const chooseYearMode = (mode: SalesYearMode) => {
    if (mode === "custom" || mode === "range") return;
    setDateSelection({
      ...dateSelection,
      mode,
      years: mode === "all" ? [] : dateSelection.years,
    });
  };
  const toggleYear = (y: number) => {
    const years = selectedYears.includes(y)
      ? selectedYears.filter((v) => v !== y)
      : [...selectedYears, y].sort((a, b) => b - a);
    setDateSelection({
      ...dateSelection,
      years,
      mode: years.length ? "customYears" : "all",
    });
  };
  const yearSummary =
    yearMode === "all"
      ? null
      : yearMode === "range"
        ? yearRange
          ? compareSellWindowLabel(makeCustomSellWindow(yearRange))
          : null
        : yearMode === "custom"
          ? selectedYears.length === 1
            ? `${selectedYears[0]}年`
            : selectedYears.length > 1
              ? `${selectedYears.length}個年份`
              : null
          : `近${yearMode[0]}年`;
  const yearRangeFullLabel =
    yearMode === "range" && yearRange
      ? customSellRangeLabel(makeCustomSellWindow(yearRange))
      : null;

  const txsAll = (data?.transactions ?? []).filter(
    (t) =>
      !t.source.includes("疑重複") && !(prefs.excludeSpecial && isSpecial(t)),
  );
  const specialCount = (data?.transactions ?? []).filter((t) => isSpecial(t)).length;
  const roomGroups = useMemo(() => {
    const basisChanges = basisChangeByTxIdOf(data?.transactions ?? []);
    const groups = new Map<string, Tx[]>();
    for (const t of txsAll) {
      const key = soldLayoutLabel(t, slug) ?? "格局未顯示";
      groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    const order = [...LAYOUT_ORDER_ALL, "格局未顯示"];
    return [...groups.entries()]
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([label, list]) => {
        const ups = list.map((t) => t.unitPriceWan).filter((n): n is number => n != null);
        // 單價最高／最低一律排除特殊交易（v1.12.57）；店面／透天／
        // 一般事務所本身就是該類別分組，範圍照該組本身顯示。
        const extremeUps =
          label === "店面" || label === "透天" || label === "一般事務所"
            ? ups
            : list
                .filter((t) => !isSpecial(t))
                .map((t) => t.unitPriceWan)
                .filter((n): n is number => n != null);
        const tps = list.map((t) => t.totalPriceWan);
        return {
          label,
          count: list.length,
          basisCounts: unitPriceBasisCounts(list),
          basisChangedCount: new Set(
            list.filter((t) => basisChanges.has(t.id)).map((t) => txUnitKey(t)),
          ).size,
          unitMin: extremeUps.length ? Math.min(...extremeUps) : null,
          unitMax: extremeUps.length ? Math.max(...extremeUps) : null,
          unitAvg: ups.length ? ups.reduce((a, b) => a + b, 0) / ups.length : null,
          unitMedian: ups.length ? median(ups) : null,
          totalMin: tps.length ? Math.min(...tps) : null,
          totalMax: tps.length ? Math.max(...tps) : null,
          totalMedian: tps.length ? median(tps) : null,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, slug, prefs.excludeSpecial]);

  const byBuilding = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txsAll) m.set(t.building, (m.get(t.building) ?? 0) + 1);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, prefs.excludeSpecial]);

  if (query.isPending)
    return <p className="px-4 py-16 text-center text-sm text-[var(--dim)]">載入社區資料中…</p>;
  // 背景重抓失敗但已有資料：照常顯示原資料原地不動，不閃錯誤頁；
  // 只有完全沒資料（首次載入失敗/社區不存在）才顯示錯誤。
  if (!data?.project)
    return (
      <div className="px-4 py-16 text-center">
        <p className="text-sm text-[var(--dim)]">社區資料載入失敗或尚未匯入。</p>
        <button
          type="button"
          aria-label={
            refreshCtl.stopping
              ? "停止中"
              : refresh.isPending
                ? "停止重新整理"
                : "重試載入"
          }
          aria-busy={refresh.isPending}
          disabled={refreshCtl.stopping}
          onClick={refresh.isPending ? refreshCtl.stop : refreshCtl.start}
          className="pressable relative mt-4 h-10 overflow-hidden rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white disabled:opacity-80"
        >
          {refreshCtl.stopping
            ? <StopLabel label="停止中…" faded />
            : refresh.isPending
              ? <StopLabel label="停止重新整理" />
              : "重試"}
          <ActionProgressBar
            phase={phaseOf(refresh.isPending, refreshCtl.completing, false, refreshCtl.stopping)}
          />
        </button>
      </div>
    );

  const proj = data.project;
  const info = proj.data as unknown as ProjInfo;
  const structure = resolveStructure(info, data.cells, data.transactions);
  const buildingCount =
    info.buildingCount ??
    (structure === "single"
      ? 1
      : structure === "multi"
        ? new Set([...data.cells, ...data.transactions].map((r) => r.building)).size || undefined
        : undefined);
  // 棟數以查證值為準：門牌欄呈現（structure=unknown）但 buildingCount
  // 已知多棟時仍顯示「3棟」，不寫待確認。
  const structureLabel =
    buildingCount != null && buildingCount > 1
      ? `${buildingCount}棟`
      : structure === "single"
        ? "單棟"
        : structure === "multi"
          ? "多棟"
          : "待確認";
  const agg = info.aggregate;
  const imported = data.transactions.length;
  const pending = info.status === "pending" || (imported === 0 && !agg);
  const updating =
    (proj.updateRequested || requestUpdate.isPending) && !updateStopping;
  const txs = data.transactions.filter(
    (t) => !t.source.includes("疑重複") && !(prefs.excludeSpecial && isSpecial(t)),
  );
  const unitPrices = txs.map((t) => t.unitPriceWan).filter((n): n is number => n != null);
  // 單價範圍（最高／最低）一律排除特殊交易（v1.12.57 使用者要求），
  // 不隨刪除特殊交易開關改變；均價與筆數維持開關口徑。
  const rangeTxs = txs.filter((t) => !isSpecial(t));
  /* 單價範圍口徑變更備註（v1.39.0）：最新一筆與前筆口徑不同的
     戶數（與房價比較同口徑），範圍卡副標加註不可直接比。 */
  const basisChangedLatest = basisChangedLatestHouseholds(data.transactions);
  const rangeUnitPrices = rangeTxs
    .map((t) => t.unitPriceWan)
    .filter((n): n is number => n != null);
  const totalPrices = txs.map((t) => t.totalPriceWan);
  const useComputed = specialCount > 0;
  const registeredCount = useComputed ? txs.length : (agg?.registeredCount ?? imported);
  const totalUnitsInfo = totalUnitsParts(info);
  const avgUnit = useComputed
    ? unitPrices.length
      ? unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length
      : null
    : (agg?.avgUnitPriceWan ?? agg?.unitPriceAvgWan ??
      (unitPrices.length ? unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length : null));
  const minUnit = useComputed
    ? rangeUnitPrices.length
      ? Math.min(...rangeUnitPrices)
      : null
    : (agg?.minUnitPriceWan ?? agg?.unitPriceMinWan ?? (rangeUnitPrices.length ? Math.min(...rangeUnitPrices) : null));
  const maxUnit = useComputed
    ? rangeUnitPrices.length
      ? Math.max(...rangeUnitPrices)
      : null
    : (agg?.maxUnitPriceWan ?? agg?.unitPriceMaxWan ?? (rangeUnitPrices.length ? Math.max(...rangeUnitPrices) : null));
  const minTotal = useComputed
    ? totalPrices.length
      ? Math.min(...totalPrices)
      : null
    : (agg?.totalPriceMinWan ?? (totalPrices.length ? Math.min(...totalPrices) : null));
  const maxTotal = useComputed
    ? totalPrices.length
      ? Math.max(...totalPrices)
      : null
    : (agg?.totalPriceMaxWan ?? (totalPrices.length ? Math.max(...totalPrices) : null));
  const medianTotal = useComputed
    ? totalPrices.length
      ? median(totalPrices)
      : null
    : (agg?.totalPriceMedianWan ?? (totalPrices.length ? median(totalPrices) : null));

  const subtitle = [proj.city + proj.district, info.address ? splitParenthetical(info.address).main : ""].filter(Boolean).join("・");
  // 銷售表對帳：未登錄戶數扣除無此戶格；不可見戶另列待查證／分布推估。
  const presaleForReconcile = computePresaleSales(info, data.transactions);
  const reconcile = reconcileMatrix(
    info,
    data.cells,
    presaleForReconcile.kind === "imported" ? presaleForReconcile.counted : null,
    data.transactions,
  );

  return (
    <div data-export-page="" className="page-enter mx-auto w-full max-w-3xl px-4 pb-28">
      {/* 建案名稱完整顯示、不截斷：名稱可自然換行，類型/狀態標籤移到名稱下方，
          不擠壓名稱。標題列一列排：返回、名稱＋複製 icon、明細控制
          展開鈕（收合時才出現）、截圖鈕、更新鈕；圓形按鈕共用
          HEADER_ROUND_BUTTON_CLASS，一律 40×40、同中心線、gap-2
          間距一致（v1.12.6 使用者澄清：原本收合大圓跟右邊截圖鈕
          大小不同、高度錯開沒對齊，位置留在標題列只修對齊）。
          展開鈕收合時直接顯示（無槽位裁切，陰影全圓），收合時名稱字級略縮，不擠壓按鈕。 */}
      {/* 置頂 Title 列全幅延展（v1.12.54 使用者附 iOS 設定截圖）：
          -mx-4 抵銷頁面 px-4，貼齊螢幕左右邊緣、無圓角無邊距、
          底部分隔線（.glass-titlebar）；內距 px-4 讓返回與右上
          按鈕對齊下方卡片邊緣。 */}
      <header
        ref={headerRefCallback}
        className="glass-titlebar sticky top-0 z-50 -mx-4 flex flex-wrap items-center gap-2 px-4 py-1.5"
      >
        <BackButton onClick={onBack} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-0.5">
            <h1
              className="tx-header-name min-w-0 break-words font-bold leading-tight"
              style={{
                fontSize: txHeaderExpandSlot
                  ? proj.name.length >= 14
                    ? 14
                    : 15
                  : proj.name.length >= 14
                    ? 15
                    : 16,
                transition: "font-size 380ms cubic-bezier(0.32,0.72,0.24,1)",
              }}
            >
              {proj.name}
            </h1>
            <CopyProjectNameButton name={proj.name} toast={toast} />
          </div>
          {/* 查核膠囊移入右上 … 選單（v1.12.53），標題列只留
              類型與匯入狀態，高度收緊不擠壓按鈕標籤。 */}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <PropertyTypeTag type={info.propertyType} compact />
            <span
              className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={
                pending || updating
                  ? { background: "var(--orange-bg)", color: "var(--orange)" }
                  : { background: "var(--grass-bg)", color: "var(--grass-text)" }
              }
            >
              {updating ? "查證中…" : pending ? "待查證匯入" : "✓ 已匯入"}
            </span>
          </div>
        </div>
        {/* 銷售表成交年份按鈕（v1.12.31，v1.12.34 面板加自訂
            起訖年月區間）：只在棟別置頂組置頂中出現（合併區塊
            已捲出畫面），滑超過銷售表置頂結束即消失；與明細
            縮合／截圖／更新同 40px 高同中心線，一律圓形日曆
            icon 按鈕、不顯示全部日期（v1.39.1 使用者要求，
            比照成交明細收合小圖示），年份／價格篩選生效時
            右上小藍點提示，完整區間在 aria-label 與面板內。
            面板掛標題列下方、不
            透明白底，不被置頂棟別／樓層列擋住；自訂區間展開
            時面板限高內捲，不超出畫面底。面板頂部同放剔除
            特殊交易開關（與銷售表合併區塊同一支
            ExcludeSpecialToggle、同一 prefs 狀態即時同步），
            置頂中不必捲回銷售表上方切換。 */}
        {matrixStuck && availableYears.length > 0 && data.cells.length > 0 && (
          <button
            type="button"
            aria-expanded={yearPanelOpen}
            aria-label={`銷售表成交年份與價格區間篩選，目前${yearRangeFullLabel ? `自訂區間 ${yearRangeFullLabel}` : (yearSummary ?? "全部年份")}${yearFilterActive ? `，符合 ${yearMatchCount} 戶` : ""}${priceSummary ? `，價格區間 ${priceSummary}，符合 ${priceMatchCount} 戶` : ""}，點按選擇年份與價格區間`}
            onClick={() => setYearPanelOpen((v) => !v)}
            className={`${HEADER_ROUND_BUTTON_CLASS} fade-enter text-[var(--accent)]`}
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
            {(yearFilterActive || priceFlags.any) && (
              <span
                aria-hidden
                className="absolute right-[5px] top-[5px] h-2 w-2 shrink-0 rounded-full"
                style={{ background: "var(--accent)" }}
              />
            )}
          </button>
        )}
        {yearPanelOpen && availableYears.length > 0 && (
          <div
            role="group"
            aria-label="銷售表剔除特殊交易開關、成交年份與價格區間"
            data-floating-panel=""
            data-floating-scroll=""
            className="glass-panel pop-enter absolute right-4 top-full z-[70] mt-2 max-h-[calc(100dvh-7rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl p-3 text-left"
            style={{ background: "var(--surface)" }}
          >
            <ExcludeSpecialToggle
              excludeSpecial={prefs.excludeSpecial}
              onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
            />
            <div className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-[var(--border)] pt-2.5">
              <span className="text-sm font-bold">成交年份</span>
              {yearFilterActive && (
                <span className="tnum text-xs font-semibold text-[var(--dim)]">
                  符合 {yearMatchCount} 戶
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  { value: "all", label: "全部" },
                  { value: "1y", label: "近1年" },
                  { value: "2y", label: "近2年" },
                  { value: "3y", label: "近3年" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={yearMode === opt.value}
                  aria-label={`成交年份${opt.label}${opt.value !== "all" && maxDataYear ? `（以資料最新 ${maxDataYear} 年為基準）` : ""}`}
                  onClick={() => {
                    chooseYearMode(opt.value);
                    setYearPanelOpen(false);
                  }}
                  className="pressable inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-[13px] font-bold leading-none"
                  style={
                    yearMode === opt.value
                      ? { background: "var(--accent)", color: "var(--on-accent)" }
                      : { background: "var(--surface2)", color: "var(--dim)" }
                  }
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                aria-expanded={yearPanelRangeOpen}
                aria-pressed={yearMode === "range"}
                aria-label={
                  yearRangeFullLabel
                    ? `成交年份自訂區間 ${yearRangeFullLabel}，點按修改起訖年月`
                    : "成交年份自訂區間，點按選擇起訖年月"
                }
                onClick={() => setYearPanelRangeOpen((v) => !v)}
                className="pressable inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-[13px] font-bold leading-none"
                style={
                  yearMode === "range"
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { background: "var(--surface2)", color: "var(--text)" }
                }
              >
                自訂
              </button>
            </div>
            {yearRangeFullLabel && !yearPanelRangeOpen && (
              <div className="mt-2">
                <button
                  type="button"
                  aria-expanded={false}
                  aria-label={`成交年份自訂區間：${yearRangeFullLabel}，點按修改起訖年月`}
                  onClick={() => setYearPanelRangeOpen(true)}
                  className="pressable tnum inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold"
                  style={{ background: "var(--blue-bg)", color: "var(--blue-tag)" }}
                >
                  自訂區間：{yearRangeFullLabel}
                  <span aria-hidden className="font-semibold opacity-80">
                    修改 <ChevronIcon dir="right" />
                  </span>
                </button>
              </div>
            )}
            {yearPanelRangeOpen && (
              <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--dim)]">
                    自訂區間
                  </span>
                  <span className="text-xs text-[var(--dim)]">
                    區間外格子淡化降彩度
                  </span>
                </div>
                <div className="mt-1.5">
                  <CustomMonthRangePanel
                    bare
                    label="成交年份"
                    noun="成交"
                    initial={yearRange ?? defaultYearRange}
                    draft={yearRangeDraft ?? yearRange ?? defaultYearRange}
                    onDraftChange={setYearRangeDraft}
                    minYear={availableYears[availableYears.length - 1]}
                    maxYear={maxDataYear ?? undefined}
                    applyAction="淡化區間外格子"
                    onCancel={() => {
                      setYearRangeDraft(null);
                      setYearPanelRangeOpen(false);
                    }}
                    onApply={(range) => {
                      applyYearRange(range);
                      setYearPanelOpen(false);
                    }}
                  />
                </div>
              </div>
            )}
            <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
              <span className="text-xs font-bold text-[var(--dim)]">逐年多選</span>
              <SalesYearChipList
                availableYears={availableYears}
                yearCounts={yearCounts}
                selectedYears={selectedYears}
                active={yearMode === "custom"}
                onToggleYear={toggleYear}
              />
            </div>
            {priceBounds && (
              <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold">價格區間</span>
                  <span className="tnum text-xs font-semibold text-[var(--dim)]">
                    {priceFlags.any
                      ? `符合 ${priceMatchCount} 戶`
                      : "區間外格子淡化降彩度"}
                  </span>
                </div>
                <div className="mt-2">
                  <PriceRangeFilter
                    contextLabel="銷售表置頂"
                    bounds={priceBounds}
                    applied={appliedPriceRange}
                    draftStore={priceDraftStore}
                    onApply={applyPriceRange}
                  />
                </div>
              </div>
            )}
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--dim)]">
                {maxDataYear ? `以資料最新 ${maxDataYear} 年為基準` : ""}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label="清除年份篩選，顯示全部年份"
                  onClick={() => {
                    chooseYearMode("all");
                    setYearPanelOpen(false);
                  }}
                  className="pressable rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--accent)]"
                >
                  全部年份
                </button>
                <button
                  type="button"
                  aria-label="完成年份選擇，關閉面板"
                  onClick={() => setYearPanelOpen(false)}
                  className="pressable rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-[var(--on-accent)]"
                >
                  完成
                </button>
              </span>
            </div>
          </div>
        )}
        {/* 明細控制展開鈕（v1.12.8 根治方形陰影）：與截圖／更新
            完全相同 DOM 結構——button 直接是標題列子元素、共用
            HEADER_ROUND_BUTTON_CLASS，不加任何外層槽位、overflow
            hidden 裁切或 transform 包裹。舊版 72px 槽位仍把玻璃
            box-shadow（blur 28px）與 backdrop-filter 裁出方形邊，
            使用者實機隱約仍見正方形。取消槽位寬度動畫：收合時
            直接顯示、不渲染時名稱 flex-1 吸收寬度（截圖／更新
            靠右不移位），無動畫直接出現（v1.31.0 使用者定版：
            往下滑不用動畫、超過明細過濾區直接顯示小圖示，比照
            銷售表年份鈕開浮動面板）。只在成交明細區段內出現
            （txHeaderExpandSlot，v1.22.1）：離開明細區往上或
            往下滑走，整顆連空槽消失，回明細才再出現。 */}
        {txHeaderExpandSlot &&
          (txDetailExpandVisible && !txControlsPanelOpen ? (
            /* 明細標題那顆在畫面內可見，置頂這顆不用顯示
               （v1.12.53 使用者截圖）；原位留等寬空槽，名稱
               寬度、標籤換行與 … 位置全不變，切換不跳動。 */
            <span aria-hidden className="h-10 w-10 shrink-0 self-center" />
          ) : (
            <TxControlsExpandButton
              activeCount={txActiveControlCount}
              expanded={txControlsPanelOpen}
              ariaLabel={`${txControlsPanelOpen ? "收起" : "展開"}成交明細控制組面板${txActiveControlCount > 0 ? `（目前有 ${txActiveControlCount} 項搜尋、排序或過濾條件套用中）` : ""}`}
              onExpand={() =>
                setTxControlsPanelOpen((open) => !open)
              }
            />
          ))}
        {/* 相機按鈕截圖匯出（共用定版）＋ … 選單更新社區資料；
            查證中選單項變停止查證更新。 */}
        <HeaderActionsMenu
          baseName={proj.name}
          toast={toast}
          darkMode={darkMode}
          onDarkModeChange={onDarkModeChange}
          verification={{
            name: proj.name,
            info,
            updatedAt: proj.updatedAt,
          }}
          second={{
            label: "更新社區資料",
            idleSub: "查證資料來源",
            pendingLabel:
              requestUpdate.isPending && requestUpdate.variables === slug
                ? "停止送出更新要求"
                : "停止查證更新",
            pendingSub:
              requestUpdate.isPending && requestUpdate.variables === slug
                ? "送出中…"
                : "查證中…",
            completingLabel: "更新要求已送出",
            completingErrorLabel: "送出更新要求失敗",
            phase: phaseOf(
              requestUpdate.isPending && requestUpdate.variables === slug,
              updateCtl.completing[slug] ?? null,
              updating,
              updateStopping,
            ),
            onSelect: () => {
              const pendingSend =
                requestUpdate.isPending && requestUpdate.variables === slug;
              if (pendingSend || updating) updateCtl.stopUpdate(slug);
              else requestUpdate.mutate(slug);
            },
          }}
        />
      </header>
      {yearPanelOpen && (
        <button
          type="button"
          aria-label="關閉銷售表篩選面板"
          className="fixed inset-0 z-[45] touch-none bg-transparent hover:bg-transparent active:bg-transparent"
          onClick={() => setYearPanelOpen(false)}
        />
      )}

      {subtitle && <p className="mt-4 text-sm text-[var(--dim)]">{subtitle}</p>}

      {updating ? (
        <p
          className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed"
          style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
          role="status"
        >
          已送出更新要求
          {proj.updateRequestedAt ? `（${fmtRequestedAt(proj.updateRequestedAt)}）` : ""}
          <br />
          查證資料來源後匯入；按右上角 … 選單的「停止查證更新」可停止，保留原資料。
        </p>
      ) : pending ? (
        <p
          className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed"
          style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
          role="status"
        >
          狀態「待查證匯入」。
          <br />
          按右上角 … 選單的「更新社區資料」，Muse 才查證資料來源匯入。
        </p>
      ) : (
        agg &&
        imported < agg.registeredCount && (
          <p
            className="mt-3 rounded-2xl px-4 py-3 text-sm font-medium"
            style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
            role="status"
          >
            明細資料待完整匯入：目前已匯入 {imported}／{agg.registeredCount} 筆。
          </p>
        )
      )}

      {!pending && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <StatCard
            accent
            label="單價範圍"
            value={
              minUnit != null && maxUnit != null ? `${fmt(minUnit)}–${fmt(maxUnit)}` : "—"
            }
            sub={`萬/坪・不含特殊交易・${unitPriceBasisCountsText(unitPriceBasisCounts(rangeTxs))}${basisChangedLatest > 0 ? `・⚠口徑變更 ${basisChangedLatest} 戶（最新一筆與前筆口徑不同，單價不可直接比，總價不受影響）` : ""}`}
          />
          <StatCard
            label="總價範圍"
            value={
              minTotal != null && maxTotal != null
                ? `${fmtInt(minTotal)}–${fmtInt(maxTotal)} 萬`
                : "—"
            }
            sub={medianTotal != null ? `中位數 ${fmtInt(medianTotal)} 萬` : undefined}
          />
        </div>
      )}

      {!pending && (
        <AiCommunitySummary
          key={`ai-${slug}`}
          transactions={data.transactions}
          info={info}
          pairs={baseProfitStats.pairs}
          presale={presaleForReconcile}
        />
      )}

      {!pending && (
        <UnitPriceTrendChart
          key={slug}
          projectName={proj.name}
          toast={toast}
          txs={txs}
          excludeSpecial={prefs.excludeSpecial}
          selection={dateSelection}
          onSelectionChange={setDateSelection}
          availableYears={availableYears}
          draft={yearRangeDraft}
          onDraftChange={setYearRangeDraft}
          defaultRange={defaultYearRange}
        />
      )}

      {!pending && (
        <div className="mt-3">
          <ResaleProfitCard
            projectName={proj.name}
            toast={toast}
            stats={profitStats}
            basePairCount={baseProfitStats.pairs.length}
            structure={structure}
            kingBasis={kingBasis}
            onKingBasisChange={onKingBasisChange}
            sellWindow={sellWindow}
            buyWindow={effectiveBuyWindow}
            onSellWindowChange={setSellWindow}
            onBuyWindowChange={setBuyWindow}
            buyWindowOptions={buyWindowOptions}
            onOpenCell={locateCell}
          />
        </div>
      )}

      {data.cells.length > 0 ? (
        <div className="mt-3" ref={matrixWrapRef}>
          <Matrix
            cells={data.cells}
            latestTxByKey={latestTxByKey}
            historyCounts={historyCounts}
            latestDownKeys={latestDownKeys}
            latestUpKeys={latestUpKeys}
            kingKey={kingKey}
            lossKingKey={lossKingKey}
            kingBasis={kingBasis}
            building={prefs.building}
            onBuilding={(b) => setPrefs({ ...prefs, building: b })}
            onCell={handleCell}
            selectedKey={selectedKey}
            sheetClosing={sheetClosing}
            excludeSpecial={prefs.excludeSpecial}
            onExcludeSpecial={(v) => setPrefs({ ...prefs, excludeSpecial: v })}
            structure={structure}
            info={info}
            reconcile={reconcile}
            stickyTop={stickyTop}
            yearFilterActive={yearFilterActive}
            matchesYear={matchesSalesYear}
            yearMode={yearMode}
            onYearMode={chooseYearMode}
            selectedYears={selectedYears}
            onToggleYear={toggleYear}
            yearRange={yearRange}
            onApplyYearRange={applyYearRange}
            yearRangeDraft={yearRangeDraft}
            onYearRangeDraftChange={setYearRangeDraft}
            defaultYearRange={defaultYearRange}
            availableYears={availableYears}
            yearCounts={yearCounts}
            maxDataYear={maxDataYear}
            yearMatchCount={yearMatchCount}
            priceBounds={priceBounds}
            appliedPriceRange={appliedPriceRange}
            priceDraftStore={priceDraftStore}
            onApplyPriceRange={applyPriceRange}
            priceFilterActive={priceFlags.any}
            matchesPrice={matchesPrice}
            priceMatchCount={priceMatchCount}
            onStuckChange={setMatrixStuck}
          />
        </div>
      ) : (
        !pending && (
          <section aria-label="銷售表" className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
            <h3 className="text-base font-bold">銷售表</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              尚無逐戶銷售表資料，已登錄戶別見下方成交明細。
            </p>
          </section>
        )
      )}

      <PresaleSalesCard
        info={info}
        transactions={data.transactions}
        cells={data.cells}
        slug={slug}
      />

      <section aria-label="基本資料" className="mt-5">
        {/* 基本資料一張卡（v1.12.27 使用者要求）：標題、編輯別名、
            三個重點數字與下方清單同一區塊，不再碎成獨立小卡＋清單卡；
            全社區共用此版面。格局分佈維持下方自己一張卡。 */}
        <div className="rounded-2xl bg-[var(--surface)] py-4">
        <div className="flex items-center justify-between gap-2 px-4">
          <h3 className="text-base font-bold">基本資料</h3>
          <button
            type="button"
            aria-label="編輯別名"
            onClick={() => setEditingAliases(true)}
            className="pressable shrink-0 rounded-full bg-[var(--surface2)] px-3.5 text-sm font-semibold text-[var(--accent)]"
          >
            編輯別名
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 px-4">
          <KeyStatCard
            label="已登錄筆數"
            value={agg || imported > 0 ? `${registeredCount}` : "待查證"}
            unit="筆"
            muted={!agg && imported === 0}
            sub={
              !agg && imported === 0
                ? "查證後顯示"
                : useComputed
                  ? prefs.excludeSpecial
                    ? "已剔除特殊交易"
                    : "含特殊交易"
                  : "實價已登錄"
            }
          />
          <KeyStatCard
            accent
            label="均價"
            value={avgUnit != null ? fmt(avgUnit) : "待查證"}
            unit="萬/坪"
            muted={avgUnit == null}
            sub={
              avgUnit == null
                ? "查證後顯示"
                : useComputed
                  ? `明細簡單平均・${prefs.excludeSpecial ? "已剔除特殊交易" : "含特殊交易"}・${unitPriceBasisCountsText(unitPriceBasisCounts(txs))}`
                  : agg?.avgLabel
                    ? agg.avgLabel
                    : agg
                      ? `一年均價・${agg.source}`
                      : "依已匯入明細計算"
            }
          />
          <KeyStatCard
            label="總戶數"
            value={totalUnitsInfo.cardValue ?? "待查證"}
            unit="戶"
            muted={totalUnitsInfo.cardValue == null}
            sub={
              info.totalUnits == null
                ? "查證後顯示"
                : [
                    (agg || imported > 0) && registeredCount <= info.totalUnits
                      ? `已登錄 ${Math.round((registeredCount / info.totalUnits) * 100)}%`
                      : "全社區",
                    totalUnitsInfo.storefront != null && totalUnitsInfo.storefront > 0
                      ? `含店面 ${totalUnitsInfo.storefront} 戶`
                      : null,
                  ]
                    .filter(Boolean)
                    .join("・")
            }
          />
        </div>
        <CommunityBasicInfoTemplate
          proj={proj}
          info={info}
          structureLabel={structureLabel}
        />
        </div>
        {!pending && roomGroups.length > 0 && (
          <LayoutDistributionCard
            info={info}
            transactions={data.transactions}
            cells={data.cells}
            slug={slug}
            priceGroups={roomGroups}
            byBuilding={byBuilding}
            structure={structure}
          />
        )}
      </section>

      {/* 生活機能分析單一社區版（v1.24.0）：基本資料下方、
          成交明細之前；銷售表在基本資料上方，故不放銷售表
          之前。與捷運地圖清單版同一 template。 */}
      <LivingAmenityAnalysis
        mode="single"
        slug={slug}
        name={proj.name}
        toast={toast}
        screenshotTitle={proj.name}
        savedPrefs={savedPrefs}
        savePref={savePref}
      />

      {!pending && (
        <section
          ref={setTxSectionEl}
          aria-label="成交明細"
          className="relative mt-5 rounded-2xl bg-[var(--surface)] p-4"
        >
          {/* 控制組手動縮合後，明細標題列右側也放一顆與置頂標題列
              一模一樣的展開鈕（v1.12.51 使用者截圖紅框下），
              避免只縮到上面沒注意到；絕對定位對齊標題列、
              不佔版面高度，展開/縮合不推擠下方清單，標題
              右側留白避免長筆數說明被按鈕蓋住。兩顆互斥
              （v1.12.53）：這顆可見時置頂那顆隱藏，滑出畫面
              置頂那顆才出現（txDetailExpandRefCallback 偵測）。 */}
          <h3
            className={`mb-3 text-base font-bold ${txControlsCollapsed && !txControlsPanelOpen ? "pr-12" : ""}`}
          >
            成交明細
            <span className="tnum ml-2 text-sm font-normal text-[var(--dim)]">
              已匯入 {imported} 筆
              {agg && imported > agg.registeredCount
                ? `（含疑重複 ${imported - agg.registeredCount} 筆，不計入彙總）`
                : ""}
              {txFilteredCount != null && (
                <span
                  className="ml-2 font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  過濾後 {txFilteredCount} 筆
                </span>
              )}
            </span>
          </h3>
          {txControlsCollapsed && !txControlsPanelOpen && (
            <div ref={txDetailExpandRefCallback} className="absolute right-4 top-2">
              <TxControlsExpandButton
                activeCount={txActiveControlCount}
                ariaLabel={`展開成交明細控制組（成交明細標題列）${txActiveControlCount > 0 ? `，目前有 ${txActiveControlCount} 項搜尋、排序或過濾條件套用中` : ""}`}
                onExpand={() => setTxControlsCollapsed(false)}
              />
            </div>
          )}
          <TxList
            txs={data.transactions}
            slug={slug}
            prefs={prefs}
            setPrefs={setPrefs}
            priceDraftStore={priceDraftStore}
            availableYears={availableYears}
            defaultYearRange={defaultYearRange}
            yearRangeDraft={yearRangeDraft}
            onYearRangeDraftChange={setYearRangeDraft}
            onCell={handleCell}
            selectedKey={selectedKey}
            sheetClosing={sheetClosing}
            excludeSpecial={prefs.excludeSpecial}
            structure={structure}
            historyCounts={historyCounts}
            latestDownKeys={latestDownKeys}
            latestUpKeys={latestUpKeys}
            kingSellTxId={pickedKing ? pickedKing.pair.sell.id : null}
            lossKingSellTxId={
              pickedLossKing ? pickedLossKing.pair.sell.id : null
            }
            kingBasis={kingBasis}
            controlsCollapsed={txControlsCollapsed}
            onControlsCollapsedChange={setTxControlsCollapsed}
            controlsStickyTop={stickyTop}
            controlsPanelOpen={txControlsPanelOpen}
            onControlsPanelOpenChange={setTxControlsPanelOpen}
            onControlsInViewChange={setTxControlsInView}
            onActiveControlCountChange={setTxActiveControlCount}
            onFilteredCountChange={setTxFilteredCount}
          />
        </section>
      )}

      <SourceSummaries info={info} />

      <section aria-label="來源與差異" className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
        <h3 className="text-base font-bold">來源與差異</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {(info.sourceSummaries ?? []).map((s) => (
            <li key={s.source}>
              {s.source}：
              {s.status === "verified"
                ? `${s.count != null ? `${s.count} 筆` : "已查證"}${s.queriedAt ? `（查詢日期 ${s.queriedAt}）` : ""}`
                : "待查證"}

            </li>
          ))}
          {info.matrixNote &&
            (reconcile.phantomCells > 0 || reconcile.nonexistentCells > 0 ? (
              <li>
                銷售表 {reconcile.cells} 格：已登錄 {reconcile.registeredCells}、未登錄{" "}
                {reconcile.unregisteredUnits} 戶、無此戶{" "}
                {reconcile.nonexistentCells + reconcile.phantomCells} 格
                {reconcile.phantomCells > 0
                  ? `（其中 ${reconcile.phantomCells} 格位置待查證，暫顯示未登錄）`
                  : ""}
                {reconcile.firstFloorNonexistentCells > 0
                  ? `；1樓只計店面 ${reconcile.firstFloorStorefrontTotal} 間，1樓住家欄位格 ${reconcile.firstFloorNonexistentCells} 格為無此戶、不計入戶數與未登錄`
                  : ""}
                。{phantomNote(info, reconcile)}
              </li>
            ) : info.matrixNote.invisibleUnits === 0 &&
              info.matrixNote.registered + info.matrixNote.unregistered ===
                info.matrixNote.totalUnits ? (
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、未登錄{" "}
                {info.matrixNote.unregistered}，與總戶數 {info.matrixNote.totalUnits}{" "}
                對帳吻合。
              </li>
            ) : info.matrixNote.invisibleUnits === 0 ? (
              /* 格數與總戶數對不起來：明寫差幾格、位置待查證，
                 不寫對帳吻合。 */
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、未登錄{" "}
                {info.matrixNote.unregistered}；與總戶數 {info.matrixNote.totalUnits} 戶差{" "}
                {Math.abs(
                  info.matrixNote.registered +
                    info.matrixNote.unregistered -
                    info.matrixNote.totalUnits,
                )}{" "}
                格，差額位置待查證，來源差異見下方說明。
              </li>
            ) : (
              <li>
                銷售表 {info.matrixNote.cells} 格：已登錄 {info.matrixNote.registered}、空白未登錄{" "}
                {info.matrixNote.unregistered}；與總戶數 {info.matrixNote.totalUnits} 差{" "}
                {info.matrixNote.invisibleUnits} 戶，位置未可見
                {info.matrixNote.invisibleEstimate === "distribution"
                  ? `，依已知欄位房型分布推估（${info.matrixNote.invisibleEstimateNote ?? "不可見推估"}），房型待查證`
                  : ""}
                。
              </li>
            ))}
          {info.salesReport && (
            <li>
              {info.salesReport.source} {info.salesReport.date} 報導案場已售約{" "}
              {info.salesReport.soldApprox} 戶、當時實價揭露 {info.salesReport.registeredThen}{" "}
              戶、開價 {info.salesReport.askingPrice}
              {agg ? `；與目前 ${agg.registeredCount} 筆為不同時間點，不混算` : ""}。
            </li>
          )}
          {agg?.note && <li>{agg.note}。</li>}
        </ul>
        {(info.discrepancies?.length ?? 0) > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-[var(--accent)] hover:bg-transparent active:bg-transparent">
              差異與未顯示欄位說明
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
              {(info.discrepancies ?? []).map((d) => (
                <li key={d}>
                  {d}
                  {reconcile.phantomCells > 0 &&
                  d.includes(`未登錄${reconcile.unregisteredCells}`) &&
                  !d.includes(`未登錄 ${reconcile.unregisteredUnits}`)
                    ? `（已對帳修正：未登錄 ${reconcile.unregisteredUnits} 戶、無此戶 ${reconcile.phantomCells} 格位置待查證。）`
                    : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mt-3 space-y-2">
          {(info.sources ?? []).map((s) => (
            <p key={s.url + s.label} className="text-sm">
              {s.url ? (
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[var(--accent)] underline"
                >
                  {s.label}
                </a>
              ) : (
                <span className="font-medium">{s.label}</span>
              )}
              {/* note 選填（部分匯入只寫 label／url）：缺 note 不顯示
                  破折號，對帳修正檢查以空字串處理不拋錯（v1.12.12
                  該社區缺 note＋無此戶位置未知整頁空白）。 */}
              {s.note?.trim() ? (
                <span className="text-[var(--dim)]">
                  {" "}
                  — {s.note}
                  {reconcile.phantomCells > 0 &&
                  s.note.includes(`未登錄${reconcile.unregisteredCells}`) &&
                  !s.note.includes(`未登錄${reconcile.unregisteredUnits}`)
                    ? `（已對帳修正：未登錄${reconcile.unregisteredUnits}、無此戶${reconcile.phantomCells}格位置待查證）`
                    : ""}
                </span>
              ) : null}
            </p>
          ))}
        </div>
      </section>

      {selected && (
        <DetailSheet
          cell={selected.cell}
          entryTx={
            (selected.txId != null
              ? data.transactions.find((t) => t.id === selected.txId)
              : undefined) ??
            latestTxByKey.get(
              `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`,
            )
          }
          history={
            historyByKey.get(
              `${selected.cell.building}|${selected.cell.unit}|${selected.cell.floor}`,
            ) ?? []
          }
          projectName={proj.name}
          slug={slug}
          anchor={selected.anchor}
          notice={selected.notice}
          excludeSpecial={prefs.excludeSpecial}
          structure={structure}
          phantomCells={reconcile.phantomCells}
          closing={sheetClosing}
          onRequestClose={() => setSheetClosing(true)}
          onClose={() => {
            setSelected(null);
            setSheetClosing(false);
          }}
        />
      )}
      {editingAliases && (
        <EditAliasesSheet
          slug={slug}
          projectName={proj.name}
          aliases={info.aliases}
          onClose={() => setEditingAliases(false)}
          toast={toast}
        />
      )}
    </div>
  );
});

/* ---------- 新增社區 ---------- */

