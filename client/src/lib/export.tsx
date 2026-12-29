import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toCanvas } from "html-to-image";
import { StopIcon } from "../shared/StopIcon";
import { useScrollLock } from "./scroll";
import { fillProgressBeforeToast, type ToastFn } from "../components/ActionProgress";
import { ChevronIcon, CloseIcon } from "../components/GlyphIcons";

/* ---------- 整頁截圖匯出 JPG（共用定版規格，2026-12-20） ----------
   入口是頁面名稱旁相機按鈕（CameraIcon 定版，HeaderActionsMenu
   渲染於標題列右側、… 選單左邊），按下把目前頁面
   從標題到頁尾整頁渲染成一張 JPG（擷圖範圍參數預設全部，
   本工具維持整頁一張、不加多範圍），反映目前展開／篩選／
   時間條件狀態。做法：以 html-to-image 把頁面根節點
   （[data-export-page]）分段（每段約 3600px）轉 canvas 再拼成
   整張，避免單張超長 canvas 在 iOS 超限；總尺寸受面積與邊長
   上限約束時自動降倍率，完成 toast 告知實際尺寸與檔案大小。
   v1.27.0 擷圖範圍參數化：scope="page"（預設）截整頁，
   scope="section" 只截 anchorRef 指向的區塊根節點（生活機能
   分析單一版與清單版標題列截圖膠囊），轉圖／停止／預覽／
   分享／移除外陰影全走同一條路徑，不另寫一套；區塊截圖
   按鈕本身 data-export-exclude 不入圖，ⓘ 面板 fixed 排除。
   浮動元件不入圖：回到頂部／捲軸／toast 在頁面根節點外，
   dialog／下拉／說明 popover 是 fixed，filter 直接排除；
   sticky 置頂列匯出期間改回自然位置，只在原處出現一次、
   不在每段重複。水平／內部捲動區（銷售表、房型價差表、
   社區選擇清單）以目前捲到的位置入圖（凍結欄維持原位），
   捲動區外的欄位不展開；匯出期間捲動容器改 overflow
   hidden＋transform 還原捲動位置（v1.9.91，iOS 轉圖不繪製
   overflow auto 內容，房型價差表身曾整片空白），搜尋框
   placeholder 量測後縮字級完整入圖不截半字。玻璃 backdrop-blur 在轉圖時以
   半透明底色疊頁面底色呈現，不破圖不黑塊。匯出圖不留卡片外陰影
   （共用規格 2026-12-20 定版，v1.26.1）：轉圖前逐元素暫時移除
   所有外陰影 box-shadow／ring／drop-shadow filter／text-shadow
   （stripExportOuterShadow，膠囊等 inset 邊框式陰影保留），
   成功／停止／失敗皆還原，正常畫面樣式不變；iOS 轉圖會把卡片
   陰影畫成硬灰塊且被裁切。首頁四 tab 與社區頁共用本函式，
   所有匯出入口同一條路徑全涵蓋。
   執行中可停止（小工具設計停止規則，v1.12.32 使用者指出按不到
   停止）：相機按鈕變 StopIcon 定版停止圖示附進度環，另有浮動停止
   膠囊（頁面捲到深處標題列不在畫面時也按得到，置於 toast 上方
   不被蓋住、實底大觸控區）；轉圖準備與每段之間讓出主執行緒
   （yieldToInput）讓停止點按與進度先處理，不被整段 clone 佔滿
   到點了沒反應。按下進度凍結、跳「已停止匯出截圖」toast，
   晚到結果丟棄、不跳預覽不分享。
   儲存方式（v1.9.90，v1.9.92 移除下載按鈕）：匯出完成不
   直接觸發下載——iOS App 內瀏覽器（webview）對 blob＋
   a download 多半不處理、也不存進檔案或照片，自動下載會
   靜默丟失。改為彈出預覽 dialog（可捲動看整張、顯示尺寸
   與檔案大小），只留「存到照片／分享」一顆主要按鈕，走
   navigator.share 帶檔案（iOS 系統分享選單可存照片或
   檔案，使用者實機確認可用）；不支援分享檔案的裝置不留
   按了沒用的按鈕，改顯示提示文字請用手機開啟存照片。
   完成 toast 不宣稱已下載；分享被取消不跳失敗 toast；
   dialog 關閉後釋放 blob URL。 */
class ExportCancelledError extends Error {}

/** 匯出檔名：名稱 trim、非法字元換底線、壓掉連續空白，
 *  加本地日期（社區名稱-2026-12-15.jpg）。 */
function exportFileName(baseName: string): string {
  const cleaned =
    baseName
      .trim()
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .replace(/^\.+|\.+$/g, "")
      .trim() || "房地產App";
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${cleaned}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.jpg`;
}

interface PageExportResult {
  blob: Blob;
  width: number;
  height: number;
  /** 實際倍率低於裝置倍率（長頁降倍率）時為 true。 */
  reduced: boolean;
}

/** 讓出主執行緒給輸入與繪製（v1.12.32）：匯出準備與每段轉圖之間
 *  先等一個 macrotask（停止點按的 click 先處理）再等一幀繪製
 *  （進度與停止膠囊先畫出來），rAF 不觸發時 60ms 逾時放行不卡死。
 *  沒有這步，整頁 clone 的同步工作會佔滿主執行緒，使用者點停止
 *  沒反應、看起來像不能停。 */
async function yieldToInput(): Promise<void> {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  await Promise.race([
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    ),
    new Promise<void>((resolve) => window.setTimeout(resolve, 60)),
  ]);
}

/** 匯出前暫時移除單一元素的「外」陰影（v1.26.1，共用截圖匯出規格
 *  「匯出圖不留卡片外陰影」2026-12-20 定版，比照手遊營收排名
 *  v1.13.6）：卡片的 Tailwind shadow／ring 等 box-shadow 在 iOS
 *  foreignObject 轉圖時被畫成實心灰塊並被裁切，正常畫面沒有。
 *  原先 theme.css .exporting-page 只移除徽章／glass／搜尋卡等
 *  特定元件的陰影，漏了一般卡片。改在轉圖前逐元素檢查 computed
 *  box-shadow：含外陰影者暫時覆寫為 none（混有 inset 時只留
 *  inset——膠囊邊框、銷售表漲跌粗框、選取框等 inset 是邊框
 *  不是陰影，移除會消失邊界）；drop-shadow filter 與 text-shadow
 *  一併暫時移除（同屬 iOS 轉圖易畫成灰塊者）。還原函式 push 進
 *  capturePageJpeg 的 restore，成功／停止／失敗 finally 一律
 *  還原 inline style，正常畫面樣式不動。 */
function stripExportOuterShadow(
  node: HTMLElement,
  restore: Array<() => void>,
): CSSStyleDeclaration {
  const cs = getComputedStyle(node);
  const shadow = cs.boxShadow;
  if (shadow && shadow !== "none") {
    /* 依不在括號內的逗號切分多重陰影（rgba() 內含逗號不可切） */
    const parts = shadow
      .split(/,(?![^()]*\))/)
      .map((s) => s.trim())
      .filter(Boolean);
    const insetOnly = parts.filter((s) => /\binset\b/.test(s));
    if (insetOnly.length < parts.length) {
      const prev = node.style.boxShadow;
      const prevPriority = node.style.getPropertyPriority("box-shadow");
      node.style.setProperty(
        "box-shadow",
        insetOnly.length ? insetOnly.join(", ") : "none",
        "important",
      );
      restore.push(() => {
        if (prev) node.style.setProperty("box-shadow", prev, prevPriority);
        else node.style.removeProperty("box-shadow");
      });
    }
  }
  const stripProp = (
    prop: string,
    computed: string,
    bad: (v: string) => boolean,
  ) => {
    if (!computed || computed === "none" || !bad(computed)) return;
    const prev = node.style.getPropertyValue(prop);
    const prevPriority = node.style.getPropertyPriority(prop);
    node.style.setProperty(prop, "none", "important");
    restore.push(() => {
      if (prev) node.style.setProperty(prop, prev, prevPriority);
      else node.style.removeProperty(prop);
    });
  };
  stripProp("filter", cs.filter, (v) => v.includes("drop-shadow"));
  stripProp(
    "-webkit-filter",
    cs.getPropertyValue("-webkit-filter"),
    (v) => v.includes("drop-shadow"),
  );
  stripProp("text-shadow", cs.textShadow, () => true);
  return cs;
}

/** 匯出準備（原 capturePageJpeg 前半）：加 .exporting-page、同步
 *  checkbox、捲動容器 overflow hidden＋transform 還原位置、搜尋框
 *  placeholder 縮字級、圓形徽章固定尺寸、逐元素移除外陰影。
 *  回傳 restore 清單，呼叫端 finally 反序執行；整頁一張與首頁
 *  多張拆圖共用同一份準備，拆圖只準備一次、不逐張重掃全頁。 */
async function prepareExportPage(
  root: HTMLElement,
  isCancelled: () => boolean,
): Promise<Array<() => void>> {
  const throwIfCancelled = () => {
    if (isCancelled()) throw new ExportCancelledError();
  };
  throwIfCancelled();
  await document.fonts?.ready.catch(() => undefined);
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
  throwIfCancelled();

  /* 匯出期間的暫時調整，結束（含停止／失敗）一律還原：
     - root 加 .exporting-page：sticky 改自然位置、隱藏捲軸
     - checkbox／radio 的 checked 屬性與目前狀態同步
       （clone 只複製屬性，React 只設 property）
     - 捲動區：內容先以 transform 移到目前捲到的位置、
       捲動歸零，畫面看起來不變，clone 才會呈現目前位置 */
  const restore: Array<() => void> = [];
  root.classList.add("exporting-page");
  restore.push(() => root.classList.remove("exporting-page"));
  root
    .querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"], input[type="radio"]',
    )
    .forEach((input) => {
      if (isCancelled()) return;
      const had = input.hasAttribute("checked");
      if (input.checked) input.setAttribute("checked", "");
      else input.removeAttribute("checked");
      restore.push(() => {
        if (had) input.setAttribute("checked", "");
        else input.removeAttribute("checked");
      });
    });
  /* 捲動容器（銷售表、房型價差表身、棟別列、社區選擇清單等）：
     html-to-image 以 SVG foreignObject 轉圖，iOS WebKit 不繪製
     overflow auto／scroll 容器的內容——v1.9.90 實機匯出房型價差
     表身整片空白（表頭是 overflow hidden＋transform 同步，所以
     有入圖），捲到最左（scrollLeft=0）也一樣空白。匯出期間把
     捲動容器改 overflow hidden（與表頭同做法），內容先以
     transform 移到目前捲到的位置、捲動歸零，畫面看起來不變，
     clone 才會把目前可視範圍正確入圖、凍結欄與表身對齊；
     結束（含停止／失敗）還原 overflow、transform 與捲動位置。 */
  /* 全頁逐元素掃描是準備階段最重的同步工作：每 300 個讓出主
     執行緒一次，停止點按先處理；已取消就停掃，進 try 後
     throwIfCancelled 由 finally 還原已做的調整。 */
  /* 卡片外陰影移除（v1.26.1）併入下方全頁掃描同一趟：root 本身
     先處理，迴圈內逐元素 stripExportOuterShadow（保留 inset
     邊框式陰影），不另開第二次全頁掃描；中途停止就停掃，
     已移除的由 finally restore 還原。 */
  stripExportOuterShadow(root, restore);
  /* 隱藏子樹集合一次算好，迴圈內查集合不逐節點 closest。 */
  const hiddenEls = new Set<HTMLElement>();
  root.querySelectorAll<HTMLElement>("[hidden]").forEach((h) => {
    hiddenEls.add(h);
    h.querySelectorAll<HTMLElement>("*").forEach((d) => hiddenEls.add(d));
  });
  let scanned = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    if (isCancelled()) break;
    /* 隱藏分頁（首頁四 tab 保留掛載、display none）不入圖，
       跳過其子樹掃描，造訪過越多分頁截圖越慢的問題在此擋下。 */
    if (hiddenEls.has(el)) continue;
    if (++scanned % 300 === 0) await yieldToInput();
    if (isCancelled()) break;
    /* 同一元素只取一次 computed style（原本 strip 與捲動檢查
       各取一次，全頁數千節點時是可觀成本）。 */
    const style = stripExportOuterShadow(el, restore);
    const scrollableX =
      style.overflowX === "auto" || style.overflowX === "scroll";
    const scrollableY =
      style.overflowY === "auto" || style.overflowY === "scroll";
    if (!scrollableX && !scrollableY) continue;
    const expandFull = el.hasAttribute("data-export-expand");
    const left = expandFull ? 0 : scrollableX ? el.scrollLeft : 0;
    const top = expandFull ? 0 : scrollableY ? el.scrollTop : 0;
    if (expandFull) {
      const prevMaxHeight = el.style.maxHeight;
      el.style.maxHeight = "none";
      restore.push(() => {
        el.style.maxHeight = prevMaxHeight;
      });
    }
    const moved: Array<{ child: HTMLElement; transform: string }> = [];
    if (left > 0 || top > 0) {
      Array.from(el.children).forEach((child) => {
        if (!(child instanceof HTMLElement)) return;
        const pos = getComputedStyle(child).position;
        if (pos === "absolute" || pos === "fixed") return;
        moved.push({ child, transform: child.style.transform });
        child.style.transform =
          `translate(${-left}px, ${-top}px) ${child.style.transform}`.trim();
      });
    }
    const prevOverflowX = el.style.overflowX;
    const prevOverflowY = el.style.overflowY;
    if (scrollableX) el.style.overflowX = "hidden";
    if (scrollableY) el.style.overflowY = "hidden";
    el.scrollLeft = 0;
    el.scrollTop = 0;
    restore.push(() => {
      el.style.overflowX = prevOverflowX;
      el.style.overflowY = prevOverflowY;
      moved.forEach(({ child, transform }) => {
        child.style.transform = transform;
      });
      el.scrollLeft = left;
      el.scrollTop = top;
    });
  }
  /* 搜尋框 placeholder／輸入值：轉圖時字寬計算與畫面不同
     （實機匯出字寬約大 4%），placeholder 右邊被截斷還露出
     半個字（v1.9.90 實機匯出「…生活圈、建」後切掉）。
     匯出期間量測顯示文字寬度，目標寬度留 7% 安全邊距給
     轉圖字寬差異：文字寬超過內寬 93% 就等比縮小字級到
     邊距內完整放下（下限 9px，再小就維持原字級不硬縮），
     畫面剛好放得下的也先縮，不等截斷才處理；結束還原。 */
  const measureCanvas = document.createElement("canvas");
  const measureCtx = measureCanvas.getContext("2d");
  if (measureCtx) {
    root
      .querySelectorAll<HTMLInputElement>(
        'input[type="text"], input[type="search"], input:not([type])',
      )
      .forEach((input) => {
        if (isCancelled()) return;
        const text = input.value || input.placeholder;
        if (!text) return;
        const style = getComputedStyle(input);
        const fontPx = parseFloat(style.fontSize) || 14;
        measureCtx.font = `${style.fontStyle} ${style.fontWeight} ${fontPx}px ${style.fontFamily}`;
        const letterSpacing = parseFloat(style.letterSpacing) || 0;
        const textWidth =
          measureCtx.measureText(text).width +
          letterSpacing * Math.max(0, text.length - 1);
        const available =
          input.clientWidth -
          (parseFloat(style.paddingLeft) || 0) -
          (parseFloat(style.paddingRight) || 0);
        /* 安全邊距：轉圖字寬比畫面量測寬，目標只用內寬 93%。 */
        const target = available * 0.93;
        if (available <= 0 || textWidth <= target) return;
        const shrunk = (fontPx * target) / textWidth;
        if (shrunk < 9) return;
        const prevFontSize = input.style.fontSize;
        input.style.fontSize = `${shrunk.toFixed(2)}px`;
        restore.push(() => {
          input.style.fontSize = prevFontSize;
        });
      });
  }
  /* 圓形徽章（.export-badge：獲利王／賠售王皇冠、次數、漲跌
     圓徽章、社區色點、排名圓圈、平均刻度）匯出穩定排版
     （v1.9.92，使用者實機圖皇冠徽章跑位＋右側灰色拖影）：
     theme.css .exporting-page 已移除徽章陰影／ring／filter 與
     內層 transform，這裡再把每個徽章寬高固定為目前量測值
     （含 min／max）、flex 不縮放、陰影 filter 以 inline 再壓
     一次，clone 逐節點複製 computed style 時尺寸與位置不被
     轉圖字寬或 flex 重排推走，皇冠維持在卡片內原位置中；
     絕對定位徽章（銷售表格子王冠、次數）定位不動、只固定
     尺寸。結束（含停止／失敗）還原 inline style。 */
  root.querySelectorAll<HTMLElement>(".export-badge").forEach((badge) => {
    if (isCancelled()) return;
    const w = badge.offsetWidth;
    const h = badge.offsetHeight;
    if (w <= 0 || h <= 0) return;
    const prev = {
      width: badge.style.width,
      height: badge.style.height,
      minWidth: badge.style.minWidth,
      maxWidth: badge.style.maxWidth,
      minHeight: badge.style.minHeight,
      maxHeight: badge.style.maxHeight,
      flexShrink: badge.style.flexShrink,
      boxShadow: badge.style.boxShadow,
      filter: badge.style.filter,
    };
    badge.style.width = `${w}px`;
    badge.style.height = `${h}px`;
    badge.style.minWidth = `${w}px`;
    badge.style.maxWidth = `${w}px`;
    badge.style.minHeight = `${h}px`;
    badge.style.maxHeight = `${h}px`;
    badge.style.flexShrink = "0";
    badge.style.boxShadow = "none";
    badge.style.filter = "none";
    restore.push(() => {
      badge.style.width = prev.width;
      badge.style.height = prev.height;
      badge.style.minWidth = prev.minWidth;
      badge.style.maxWidth = prev.maxWidth;
      badge.style.minHeight = prev.minHeight;
      badge.style.maxHeight = prev.maxHeight;
      badge.style.flexShrink = prev.flexShrink;
      badge.style.boxShadow = prev.boxShadow;
      badge.style.filter = prev.filter;
    });
  });

  return restore;
}

/** 已準備（prepareExportPage）後截 root 的一段或整頁：分段
 *  toCanvas 拼 canvas，皇冠徽章／凍結表身／placeholder 等既有
 *  修正都在準備階段完成，這裡不重做。 */
async function capturePreparedRange(
  root: HTMLElement,
  isCancelled: () => boolean,
  onProgress: (ratio: number) => void,
  range?: {
    startY: number;
    endY: number;
    headerTitle?: string;
    headerSubtitle?: string;
  },
): Promise<PageExportResult> {
  const throwIfCancelled = () => {
    if (isCancelled()) throw new ExportCancelledError();
  };
  /* 準備階段中途被停止：直接進 finally 還原，不開始轉圖。 */
  throwIfCancelled();
  const width = root.clientWidth;
  const paddingBottom =
    parseFloat(getComputedStyle(root).paddingBottom) || 0;
  /* 高度取到內容底再留 16px，不把頁尾下方的大留白一起匯出。
     拆圖時 range 是 root 座標內的 [startY, endY) 區間（區塊邊界
     切分、連續不重疊不缺段），只截該段；headerTitle 為拆圖第
     2 張起在圖頂加的脈絡標題列（分頁名＋第幾張＋區塊名），
     第 1 張本身含標題／分頁／篩選不加。 */
  const fullHeight = Math.max(
    1,
    Math.round(root.offsetHeight - paddingBottom + 16),
  );
  const startY = range ? Math.max(0, Math.min(range.startY, fullHeight - 1)) : 0;
  const endY = range
    ? Math.max(startY + 1, Math.min(range.endY, fullHeight))
    : fullHeight;
  const height = endY - startY;
  const headerH = range?.headerTitle ? 56 : 0;
  const parentBg = root.parentElement
    ? getComputedStyle(root.parentElement).backgroundColor
    : "";
  const background =
    parentBg && parentBg !== "rgba(0, 0, 0, 0)"
      ? parentBg
      : getComputedStyle(document.body).backgroundColor;

  /* 倍率：以裝置倍率（上限 2）為目標，長頁受 iOS canvas
     面積（約 1677 萬像素）與邊長（16384）上限自動降倍率。 */
  const desired = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(
    desired,
    16384 / height,
    4096 / width,
    Math.sqrt(16_000_000 / (width * (height + headerH))),
  );
  const outWidth = Math.max(1, Math.round(width * scale));
  const outHeight = Math.max(1, Math.round(height * scale));
  const headerPx = Math.round(headerH * scale);
  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight + headerPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, outWidth, outHeight + headerPx);
  if (range?.headerTitle) {
    const cs = getComputedStyle(root);
    const padX = Math.round(16 * scale);
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = cs.getPropertyValue("--text").trim() || "#1c1c1e";
    ctx.font = `700 ${Math.round(17 * scale)}px ${cs.fontFamily}`;
    ctx.fillText(range.headerTitle, padX, Math.round(26 * scale), outWidth - padX * 2);
    if (range.headerSubtitle) {
      ctx.fillStyle = cs.getPropertyValue("--dim").trim() || "#6b7280";
      ctx.font = `400 ${Math.round(12 * scale)}px ${cs.fontFamily}`;
      ctx.fillText(range.headerSubtitle, padX, Math.round(46 * scale), outWidth - padX * 2);
    }
  }

  /* 拆圖效能（比照手遊營收排名只 clone 要截的區塊）：toCanvas
     每次 clone 整個 root 是主要耗時（沙盒量測：社區列表 3,358
     節點逐張全 clone 約 75 秒，手遊 927 節點只 clone 區塊約
     2.3 秒）。range 模式排除完全落在區間上方與下方（下方留
     80px 給徽章／陰影溢出）的元素子樹，只 clone 本段節點；
     上方排除造成的版面塌陷以 clone 的 paddingTop 補回 startY
     高度，本段內容回到原座標再 translateY 對齊（只排除上方
     不補高度會變空白，沙盒實測）。整頁一張（range 未帶）不
     啟用，社區頁行為完全不變。 */
  const excluded = new Set<HTMLElement>();
  {
    const rootTop = root.getBoundingClientRect().top;
    root.querySelectorAll<HTMLElement>("*").forEach((el) => {
      /* 隱藏子樹直接排除不 clone（display none 本就不入圖，
         留著只是逐張／逐段重複 clone 數千節點；整頁一張與
         區塊截圖同樣適用，圖面不變）。 */
      if (el.closest("[hidden]")) {
        excluded.add(el);
        return;
      }
      if (!range) return;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) return;
      const top = rect.top - rootTop;
      const bottom = top + rect.height;
      if (bottom < startY - 4 || top > endY + 80) excluded.add(el);
    });
  }
  const sliceHeight = Math.max(
    400,
    Math.min(3600, Math.floor(8192 / scale)),
  );
  const sliceCount = Math.ceil(height / sliceHeight);
  for (let i = 0; i < sliceCount; i++) {
    throwIfCancelled();
    const y = i * sliceHeight;
    const h = Math.min(sliceHeight, height - y);
    const slice = await toCanvas(root, {
      width,
      height: h,
      pixelRatio: scale,
      backgroundColor: background,
      cacheBust: false,
      skipFonts: true,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        if (node.dataset.exportExclude !== undefined) return false;
        if (excluded.has(node)) return false;
        /* fixed 一律是浮層（dialog／下拉／popover），不入圖。 */
        if (node.classList.contains("fixed")) return false;
        return true;
      },
      style: {
        transform: `translateY(${-(startY + y)}px)`,
        transformOrigin: "top left",
        margin: "0",
        animation: "none",
        ...(range && startY > 0 ? { paddingTop: `${startY}px` } : {}),
      },
    });
    throwIfCancelled();
    ctx.drawImage(slice, 0, headerPx + Math.round(y * scale));
    onProgress((i + 1) / sliceCount);
    /* 讓出主執行緒（輸入＋繪製），停止膠囊與進度保持可互動；
       下一段開始前再檢查取消，停止後不續跑剩餘段落。 */
    await yieldToInput();
    throwIfCancelled();
  }
  throwIfCancelled();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  /* 編碼期間被停止：結果丟棄，不跳預覽不分享。 */
  throwIfCancelled();
  if (!blob) throw new Error("jpeg encode failed");
  return {
    blob,
    width: outWidth,
    height: outHeight + headerPx,
    reduced: scale < desired - 0.01,
  };
}

async function capturePageJpeg(
  root: HTMLElement,
  isCancelled: () => boolean,
  onProgress: (ratio: number) => void,
): Promise<PageExportResult> {
  const restore = await prepareExportPage(root, isCancelled);
  try {
    return await capturePreparedRange(root, isCancelled, onProgress);
  } finally {
    restore.reverse().forEach((fn) => fn());
  }
}

/** 拆圖規劃（比照手遊營收排名多張拆圖）：在 .exporting-page
 *  版面下把首頁依區塊邊界切成多張，每張目標不超過約 2000 CSS px
 *  （手機閱讀與分享友善、不再一張超長圖）。作法：由 root 子節點
 *  往下展開過高的容器（清單、比較各區塊），得到一串不重疊的
 *  區塊（卡片／圖表／表格區塊），再貪婪分組；切點一律落在區塊
 *  上緣，區間連續覆蓋整頁，不裁切內容、不重複大段。單一原子
 *  區塊本身過高（地圖、展開的寬表）自成一張、不硬切。 */
interface HomeCapturePart {
  startY: number;
  endY: number;
  label: string;
}
function planHomeCaptureParts(root: HTMLElement): HomeCapturePart[] {
  const MAX_PART = 2000;
  const paddingBottom =
    parseFloat(getComputedStyle(root).paddingBottom) || 0;
  const totalH = Math.max(
    1,
    Math.round(root.offsetHeight - paddingBottom + 16),
  );
  const rootTop = root.getBoundingClientRect().top;
  interface Block { top: number; bottom: number; el: HTMLElement }
  const blocks: Block[] = [];
  const collect = (parent: HTMLElement) => {
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.dataset.exportExclude !== undefined) continue;
      const rect = child.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) continue;
      if (getComputedStyle(child).position === "fixed") continue;
      const top = rect.top - rootTop;
      const bottom = top + rect.height;
      if (bottom <= 0 || top >= totalH) continue;
      /* 過高容器往下展開一層找區塊邊界；表格／地圖／圖表等
         原子內容不展開（切進去會裁切表身或圖面）。 */
      const atomic = child.querySelector(
        ":scope > table, :scope > canvas, :scope > svg",
      );
      if (
        rect.height > MAX_PART &&
        child.children.length >= 1 &&
        !atomic &&
        child.tagName !== "TABLE"
      ) {
        collect(child);
      } else {
        blocks.push({ top, bottom, el: child });
      }
    }
  };
  collect(root);
  blocks.sort((a, b) => a.top - b.top);
  /* 去掉與前一區塊重疊者（絕對定位徽章、置頂列殘影等），
     保留單調遞增的切點序列。 */
  const seq: Block[] = [];
  for (const b of blocks) {
    const prev = seq[seq.length - 1];
    if (prev && b.top < prev.bottom - 4) continue;
    seq.push(b);
  }
  if (seq.length === 0) return [{ startY: 0, endY: totalH, label: "整頁" }];
  const labelOf = (el: HTMLElement, fallback: string): string => {
    const h = el.querySelector<HTMLElement>(
      "[data-capture-label], h1, h2, h3, h4",
    );
    const text = (h?.dataset.captureLabel || h?.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
    return text ? text.slice(0, 24) : fallback;
  };
  const parts: HomeCapturePart[] = [];
  let partStart = 0;
  let partFirst: Block | null = null;
  for (const b of seq) {
    if (
      partFirst &&
      b.bottom - partStart > MAX_PART &&
      b.top > partStart + 320
    ) {
      parts.push({
        startY: Math.round(partStart),
        endY: Math.round(b.top),
        label:
          parts.length === 0
            ? "標題・篩選與基本資訊"
            : labelOf(partFirst.el, `第 ${parts.length + 1} 段`),
      });
      partStart = b.top;
      partFirst = b;
    } else if (!partFirst) {
      partFirst = b;
    }
  }
  parts.push({
    startY: Math.round(partStart),
    endY: totalH,
    label:
      parts.length === 0
        ? "標題・篩選與基本資訊"
        : labelOf(partFirst?.el ?? root, `第 ${parts.length + 1} 段`),
  });
  /* 尾段太短（只剩版號歷程等）併入前一張，避免多一張近空白圖。 */
  if (parts.length > 1) {
    const last = parts[parts.length - 1]!;
    if (last.endY - last.startY < 280) {
      parts[parts.length - 2]!.endY = last.endY;
      parts.pop();
    }
  }
  return parts;
}

/** 首頁多張拆圖：準備一次、依區塊邊界逐張截，進度以張數平均
 *  推進；任一張失敗或停止整批丟棄（不交半成品、原畫面由
 *  restore 還原）。第 2 張起圖頂加脈絡標題（分頁名＋第幾張／
 *  共幾張＋區塊名），單獨分享也看得懂是哪個分頁的哪一段。 */
async function captureHomeParts(
  root: HTMLElement,
  baseName: string,
  isCancelled: () => boolean,
  onProgress: (ratio: number) => void,
): Promise<Array<PageExportResult & { label: string }>> {
  const restore = await prepareExportPage(root, isCancelled);
  try {
    if (isCancelled()) throw new ExportCancelledError();
    const plan = planHomeCaptureParts(root);
    const out: Array<PageExportResult & { label: string }> = [];
    for (let i = 0; i < plan.length; i++) {
      if (isCancelled()) throw new ExportCancelledError();
      const part = plan[i]!;
      const result = await capturePreparedRange(
        root,
        isCancelled,
        (ratio) => onProgress((i + ratio) / plan.length),
        {
          startY: part.startY,
          endY: part.endY,
          headerTitle:
            i === 0
              ? undefined
              : `${baseName}（第 ${i + 1}/${plan.length} 張）`,
          headerSubtitle: i === 0 ? undefined : part.label,
        },
      );
      out.push({ ...result, label: part.label });
      onProgress((i + 1) / plan.length);
      await yieldToInput();
    }
    return out;
  } finally {
    restore.reverse().forEach((fn) => fn());
  }
}

/** 匯出完成後的預覽：blob 與其 object URL 由 dialog 持有，
 *  關閉 dialog 時 revoke 釋放。 */
interface ExportPreview {
  blob: Blob;
  url: string;
  fileName: string;
  width: number;
  height: number;
  reduced: boolean;
  /** 拆圖段落名（首頁多張）；整頁／區塊一張不帶。 */
  label?: string;
}

/** 檔案大小顯示：0.1 MB 以上用 MB 一位小數，否則 KB 整數。 */
function formatExportSize(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** 多張拆圖一次分享全部：canShare 帶全部檔案檢查（比照手遊
 *  營收排名 canShareCaptureFiles）。 */
function canShareExportFiles(images: ExportPreview[]): boolean {
  try {
    return (
      typeof File !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({
        files: images.map(
          (im) => new File([im.blob], im.fileName, { type: "image/jpeg" }),
        ),
      })
    );
  } catch {
    return false;
  }
}

/** 整頁截圖匯出狀態機（共用定版規格）：
 *  入口是頁面名稱旁相機按鈕（HeaderActionsMenu），本 hook 只管
 *  匯出／停止／預覽，overlays 是浮動停止膠囊與預覽 dialog。
 *  anchorRef 是標題列按鈕組位置，用來找 [data-export-page] 根節點。 */
export function useExportScreenshot(
  baseName: string,
  toast: ToastFn,
  anchorRef: { current: HTMLElement | null },
  /** 擷圖範圍（v1.27.0）：page＝anchorRef 所在的整頁根節點
   *  （預設，社區頁標題列相機按鈕，整頁一張不變）；section＝
   *  anchorRef 本身就是要截的區塊根節點（生活機能分析只截該
   *  區塊）；home＝首頁四分頁依區塊邊界拆多張（比照手遊營收
   *  排名多張拆圖，預覽逐張看、一次分享全部）。 */
  scope: "page" | "section" | "home" = "page",
) {
  const [phase, setPhase] = useState<
    "idle" | "pending" | "stopping" | "completing" | "completing-error"
  >("idle");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<ExportPreview[] | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [sharing, setSharing] = useState(false);
  const generationRef = useRef(0);
  const cancelledRef = useRef(false);
  const previewRef = useRef<ExportPreview[] | null>(null);
  previewRef.current = preview;

  /* 關閉預覽 dialog 並釋放 blob URL。 */
  const closePreview = useCallback(() => {
    setPreview((prev) => {
      prev?.forEach((im) => URL.revokeObjectURL(im.url));
      return null;
    });
  }, []);
  /* 元件卸載（換頁）時若預覽還開著，一併釋放。 */
  useEffect(
    () => () => {
      previewRef.current?.forEach((im) => URL.revokeObjectURL(im.url));
    },
    [],
  );
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePreview();
      if (e.key === "ArrowLeft")
        setPreviewIndex((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight")
        setPreviewIndex((i) =>
          Math.min((previewRef.current?.length ?? 1) - 1, i + 1),
        );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, closePreview]);

  /* 存到照片／分享：navigator.share 帶檔案，iOS 系統分享
     選單可存照片或檔案。使用者取消（AbortError）不跳
     失敗 toast，dialog 保留可再按一次。 */
  const sharePreview = async () => {
    if (!preview || sharing) return;
    const files = preview.map(
      (im) => new File([im.blob], im.fileName, { type: "image/jpeg" }),
    );
    const canShareFile =
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files });
    if (!canShareFile) {
      toast("error", "此裝置不支援分享檔案，請用手機開啟存照片");
      return;
    }
    setSharing(true);
    try {
      await navigator.share({ files, title: preview[0]?.fileName });
      toast("success", "已送出分享");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast("error", "分享失敗，請再試一次");
    } finally {
      setSharing(false);
    }
  };

  const stop = () => {
    /* pending 與 completing（補滿進度、預覽將出）都可停止：
       取消後晚到結果丟棄、不跳預覽不分享。 */
    if (phase !== "pending" && phase !== "completing") return;
    cancelledRef.current = true;
    generationRef.current++;
    setPhase("stopping");
    toast("stopped", "已停止匯出截圖");
    window.setTimeout(() => setPhase("idle"), 650);
  };

  const start = async () => {
    if (phase !== "idle") return;
    const root =
      scope === "section"
        ? anchorRef.current
        : anchorRef.current?.closest<HTMLElement>("[data-export-page]");
    if (!root) {
      toast(
        "error",
        scope === "section"
          ? "找不到要截圖的區塊，請重新整理後再試"
          : "找不到要匯出的頁面，請重新整理後再試",
      );
      return;
    }
    const generation = ++generationRef.current;
    cancelledRef.current = false;
    setProgress(0);
    setPhase("pending");
    /* 先讓選單關閉、停止膠囊畫出來，再開始重的轉圖準備；
       這段時間按停止，capturePageJpeg 一進去就丟取消。 */
    await yieldToInput();
    const isCancelled = () =>
      cancelledRef.current || generation !== generationRef.current;
    /* 虛擬捲動列表截圖全渲染（v1.0.18）：擷圖前通知列表暫時
       渲染全部卡片，等兩幀版面穩定再截，結束還原虛擬捲動。 */
    window.dispatchEvent(
      new CustomEvent("export-full-render", { detail: { full: true } }),
    );
    await yieldToInput();
    await yieldToInput();
    try {
      const results =
        scope === "home"
          ? await captureHomeParts(root, baseName, isCancelled, (ratio) => {
              if (!isCancelled()) setProgress(ratio);
            })
          : [
              {
                ...(await capturePageJpeg(root, isCancelled, (ratio) => {
                  if (!isCancelled()) setProgress(ratio);
                })),
                label: undefined as string | undefined,
              },
            ];
      /* 最後一段轉圖期間點的停止，click 可能排隊到現在才送達：
         先讓出主執行緒讓它處理，再檢查取消，不跳預覽。 */
      await yieldToInput();
      if (isCancelled()) return;
      setProgress(1);
      await fillProgressBeforeToast(
        (kind) =>
          setPhase(kind === "success" ? "completing" : "completing-error"),
        "success",
      );
      if (isCancelled()) return;
      /* 不直接下載（iOS webview 會靜默丟失）：彈預覽 dialog，
         只留存到照片／分享；不支援分享檔案的裝置 dialog
         顯示提示文字，toast 同步明說。 */
      const images: ExportPreview[] = results.map((result, i) => ({
        blob: result.blob,
        url: URL.createObjectURL(result.blob),
        fileName:
          results.length > 1
            ? exportFileName(
                `${baseName}-${i + 1}-${result.label ?? `第${i + 1}段`}`,
              )
            : exportFileName(baseName),
        width: result.width,
        height: result.height,
        reduced: result.reduced,
        label: result.label,
      }));
      setPreviewIndex(0);
      setPreview(images);
      toast(
        "success",
        canShareExportFiles(images)
          ? images.length > 1
            ? `截圖完成（共 ${images.length} 張），請選擇儲存方式`
            : "截圖完成，請選擇儲存方式"
          : "截圖完成，此裝置不支援分享檔案，請用手機開啟存照片",
      );
      setPhase("idle");
    } catch (e) {
      if (isCancelled() || e instanceof ExportCancelledError) return;
      await fillProgressBeforeToast(
        (kind) =>
          setPhase(kind === "success" ? "completing" : "completing-error"),
        "error",
      );
      if (isCancelled()) return;
      toast("error", "匯出截圖失敗，請稍後再試");
      setPhase("idle");
    } finally {
      window.dispatchEvent(
        new CustomEvent("export-full-render", { detail: { full: false } }),
      );
    }
  };

  /* 預覽 dialog 是否支援分享檔案：支援才顯示分享按鈕，
     不支援改提示文字請用手機開啟存照片（v1.9.92）。 */
  const shareSupported = preview ? canShareExportFiles(preview) : false;
  const currentPreview = preview
    ? preview[Math.min(previewIndex, preview.length - 1)]!
    : null;
  /* 捲動隔離（v1.29.4）：預覽 dialog 開著鎖背景，圖在
     dialog 內捲、標題與分享鈕固定。 */
  useScrollLock(!!preview);
  /* 浮動停止膠囊＋預覽 dialog（portal 到 body，不入截圖）：
     膠囊 v1.12.32 放大實底、置於 toast 上方（bottom-safe-offset-36、
     z-95 高於 toast z-90）不被提示蓋住，整顆可點停止；
     pending 與 completing 都顯示，按下取消不跳預覽。 */
  const overlays = (
    <>
      {(phase === "pending" || phase === "completing") &&
        createPortal(
          <button
            type="button"
            data-export-exclude=""
            aria-label={`停止匯出截圖，目前進度 ${Math.round(progress * 100)}%`}
            onClick={stop}
            className="glass-panel pressable fixed bottom-safe-offset-36 left-1/2 z-[95] flex min-h-12 -translate-x-1/2 items-center gap-2.5 rounded-full px-5 py-3 text-[15px] font-semibold text-[var(--text)]"
          >
            <span className="tnum whitespace-nowrap">
              匯出截圖中… {Math.round(progress * 100)}%
            </span>
            <span className="inline-flex">
              <StopIcon />
            </span>
            <span className="whitespace-nowrap" style={{ color: "var(--red)" }}>
              停止匯出
            </span>
          </button>,
          document.body,
        )}
      {preview &&
        createPortal(
          <div
            data-export-exclude=""
            className="fixed inset-0 z-[85] flex items-center justify-center px-3 pb-safe-offset-3 pt-safe-offset-3"
          >
            <div
              className="absolute inset-0 touch-none bg-black/40"
              aria-hidden
              onClick={closePreview}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="截圖預覽與儲存"
              className="pop-enter relative flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl"
            >
              <div className="flex items-start gap-3 px-4 pb-2 pt-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-[var(--text)]">
                    {shareSupported
                      ? "截圖完成，請存到照片／分享"
                      : "截圖完成"}
                    {preview.length > 1 && (
                      <span className="tnum ml-1.5 text-sm font-semibold text-[var(--dim)]">
                        共 {preview.length} 張
                      </span>
                    )}
                  </h2>
                  <p className="tnum mt-0.5 break-all text-xs leading-relaxed text-[var(--dim)]">
                    {preview.length > 1 &&
                      `第 ${Math.min(previewIndex, preview.length - 1) + 1}/${preview.length} 張${currentPreview?.label ? `・${currentPreview.label}` : ""}`}
                    {preview.length > 1 && <br />}
                    {currentPreview?.fileName}
                    <br />
                    {currentPreview?.width}×{currentPreview?.height}・
                    {currentPreview
                      ? formatExportSize(currentPreview.blob.size)
                      : ""}
                    {currentPreview?.reduced ? "・已自動降倍率" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="關閉截圖預覽"
                  onClick={closePreview}
                  className="glass pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm text-[var(--text)]"
                >
                  <span aria-hidden><CloseIcon /></span>
                </button>
              </div>
              {preview.length > 1 && (
                <div className="flex items-center gap-2 px-4 pb-2">
                  <button
                    type="button"
                    aria-label="上一張截圖"
                    disabled={previewIndex <= 0}
                    onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                    className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-lg font-bold text-[var(--text)] disabled:opacity-30"
                  >
                    <ChevronIcon dir="left" />
                  </button>
                  <div
                    data-floating-scroll=""
                    className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-none py-0.5"
                    role="group"
                    aria-label="截圖縮圖列"
                  >
                    {preview.map((im, i) => (
                      <button
                        key={im.fileName}
                        type="button"
                        aria-pressed={i === previewIndex}
                        aria-label={`看第 ${i + 1} 張：${im.label ?? im.fileName}`}
                        onClick={() => setPreviewIndex(i)}
                        className="pressable shrink-0 overflow-hidden rounded-lg"
                        style={{
                          boxShadow:
                            i === previewIndex
                              ? "inset 0 0 0 2.5px var(--accent)"
                              : "inset 0 0 0 1px var(--border)",
                        }}
                      >
                        <img
                          src={im.url}
                          alt=""
                          className="block h-14 w-10 object-cover object-top"
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label="下一張截圖"
                    disabled={previewIndex >= preview.length - 1}
                    onClick={() =>
                      setPreviewIndex((i) =>
                        Math.min(preview.length - 1, i + 1),
                      )
                    }
                    className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-lg font-bold text-[var(--text)] disabled:opacity-30"
                  >
                    <ChevronIcon dir="right" />
                  </button>
                </div>
              )}
              <div data-floating-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
                <img
                  src={currentPreview?.url}
                  alt={`${scope === "section" ? "區塊" : scope === "home" ? "拆圖" : "整頁"}截圖預覽：${currentPreview?.fileName ?? ""}`}
                  className="block h-auto w-full rounded-xl border border-[var(--border)]"
                />
                <p className="py-2 text-center text-xs text-[var(--dim)]">
                  可上下捲動查看整張截圖
                </p>
              </div>
              <div className="px-4 pb-4 pt-2">
                {shareSupported ? (
                  <button
                    type="button"
                    aria-label={
                      preview.length > 1
                        ? `存到照片或分享全部 ${preview.length} 張截圖`
                        : "存到照片或分享截圖"
                    }
                    aria-busy={sharing}
                    disabled={sharing}
                    onClick={() => void sharePreview()}
                    className="pressable h-12 w-full rounded-full bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-70"
                  >
                    {sharing
                      ? "開啟分享中…"
                      : preview.length > 1
                        ? `存到照片／分享（全部 ${preview.length} 張）`
                        : "存到照片／分享"}
                  </button>
                ) : (
                  <p
                    role="status"
                    className="py-1 text-center text-sm leading-relaxed text-[var(--dim)]"
                  >
                    此裝置不支援分享檔案，
                    <br />
                    請用手機開啟本頁，匯出後存到照片。
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
  return { phase, progress, start, stop, overlays };
}
