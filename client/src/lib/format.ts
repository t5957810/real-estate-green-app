
export function compareSemverClient(a: string, b: string): number {
  const parse = (v: string) =>
    v.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1;
  }
  return 0;
}

/** 搜尋框清除叉叉（照共用元件定版規格，全 App
 *  搜尋框共用一份）：有輸入才顯示（呼叫端以值非空控制）、右側
 *  灰圓白叉、觸控範圍 40×40px（視覺圓 18px 置中）、點按只清
 *  搜尋文字（面板不關、已勾選保留由呼叫端狀態分離保證）、
 *  焦點留在搜尋框可繼續輸入（mousedown preventDefault 不搶
 *  焦點，click 再保險 refocus）；呼叫端 input 右側留 pr-10
 *  padding，文字不鑽到叉叉底下；input 一律 type text＋
 *  inputMode search（theme.css 另藏原生 cancel），不與 iOS
 *  原生清除鈕重複兩顆。 */

export function buildingColorIndex(building: string): number {
  const ch = building.trim().toUpperCase().charCodeAt(0);
  if (ch >= 65 && ch <= 90) return (ch - 65) % 9;
  let h = 0;
  for (const c of building) h = (h * 31 + c.charCodeAt(0)) % 9;
  return h;
}
export const buildingColor = (building: string) =>
  building === "店面" ? "var(--special-accent)" : `var(--bldg-${buildingColorIndex(building)})`;
export const buildingBg = (building: string) =>
  building === "店面" ? "var(--special-bg)" : `var(--bldg-${buildingColorIndex(building)}-bg)`;
/** 棟別切換標籤：多棟「A棟」；店面欄位組只寫「店面」，不寫店面棟
 *  （2026-12-15 該社區：S01~S11 是店面欄位、不是棟別）。 */

/** 文字寬度估計（em 單位）：全形字 1、半形英數約 0.55、空白 0.3，
 *  再乘安全係數，避免流體縮字估太樂觀又被擠到換行。 */
export function textWidthUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    if (ch === " ") units += 0.3;
    else if (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch))
      units += ch === "（" || ch === "）" ? 0.62 : 1;
    else units += 0.56;
  }
  return Math.max(units * 1.07, 1);
}

/** 單行標題流體字級：容器寬扣掉 reservePx（王冠／徽章／右欄等固定
 *  佔位）後除以文字寬度單位，字太長自動縮小、完整同一行不拆字；
 *  容器須設 containerType: "inline-size"。 */
export function fluidTitleFontSize(
  text: string,
  reservePx: number,
  maxPx: number,
  minPx: number,
): string {
  const units = textWidthUnits(text);
  const cqw = (100 / units).toFixed(3);
  const sub = (reservePx / units).toFixed(2);
  return `clamp(${minPx}px, calc(${cqw}cqw - ${sub}px), ${maxPx}px)`;
}

/** 指標大數字流體字級（v1.10.3，使用者截圖：中位數 +100.3% 貼近
 *  卡片右緣幾乎被切）：budgetPx＝該欄扣掉左右內距（各約 10–12px）
 *  後可放文字的寬（以手機約 390px 寬估），字串越長字級越小，
 *  clamp 上限為原字級、下限保可讀；vw 項讓更窄螢幕再等比縮，
 *  數字與單位整段不拆行、不截斷、不貼邊。字寬係數同 estTextPx
 *  實測校準（數字/+ 0.556em、% 0.89em、中文 1em），再乘 1.04
 *  安全係數。所有指標格共用同一套：社區頁轉手獲利、獲利率／
 *  房價比較表與排名、首頁灰色指標格、王卡與最高／最低卡。 */
export function metricFontSize(
  text: string,
  maxPx: number,
  budgetPx: number,
  minPx = 11,
): string {
  const em = [...text].reduce((sum, ch) => {
    const w =
      /[0-9+\-−]/.test(ch)
        ? 0.556
        : ch === "%"
          ? 0.89
          : ch === "." || ch === ","
            ? 0.278
            : ch === "(" || ch === ")"
              ? 0.4
              : ch === " "
                ? 0.25
                : ch.charCodeAt(0) > 0x2e7f
                  ? 1
                  : 0.6;
    return sum + w;
  }, 0);
  const fit = budgetPx / Math.max(em * 1.04, 0.1);
  return `clamp(${minPx}px, min(${fit.toFixed(1)}px, ${(fit / 3.9).toFixed(2)}vw), ${maxPx}px)`;
}

export const fmt = (n: number | null | undefined, digits = 2) =>
  n == null ? "—" : n.toLocaleString("zh-TW", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const fmtInt = (n: number | null | undefined) =>
  n == null ? "—" : Math.round(n).toLocaleString("zh-TW");

/** 交易日期統一西元顯示：來源可能是民國（115/09、115/9/15）或已是西元
 *  （2026/9/23，昌隆內政部匯入），年份 >=1000 視為西元不再加 1911；
 *  只有年月就只顯示年月，不編造日。 */
export function rocToAd(roc: string): string {
  const m = roc.match(/^(\d+)\/(\d+)(?:\/(\d+))?$/);
  if (!m) return roc;
  const rawY = Number(m[1]);
  const y = rawY >= 1000 ? rawY : rawY + 1911;
  return m[3] ? `${y}/${Number(m[2])}/${Number(m[3])}` : `${y}/${Number(m[2])}`;
}

/** 交易日期排序值（西元 yyyymmdd）：民國/西元混存也能正確比先後。 */
export function tradeSortValue(date: string): number {
  const [rawY = 0, m = 0, d = 0] = date.split("/").map(Number);
  const y = rawY >= 1000 ? rawY : rawY + 1911;
  return y * 10000 + m * 100 + d;
}
/** 交易日期轉 UTC 毫秒（民國/西元混存皆可）；只有年月者以該月 15 日計
 *  （持有年數與時間區間篩選共用，不編造實際成交日）。格式不符回 null。 */
export function tradeDateMs(date: string): number | null {
  const m = date.match(/^(\d+)\/(\d+)(?:\/(\d+))?$/);
  if (!m) return null;
  const rawY = Number(m[1]);
  const y = rawY >= 1000 ? rawY : rawY + 1911;
  const mo = Number(m[2]);
  const d = m[3] ? Number(m[3]) : 15;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, mo - 1, d);
}

/** 明細漲跌幅文字（一位小數、取絕對值，方向由 ↑／↓ 與上漲／賠售
 *  文字表達，明細與 dialog 歷次表膠囊同一寫法）；
 *  pct 為 null（第一筆／特殊交易）回空字串。 */
export const changePctText = (pct: number | null | undefined) =>
  pct == null ? "" : ` ${Math.abs(pct).toFixed(1)}%`;

/** 漲跌膠囊（明細列最新交易與 dialog 歷次交易每筆共用同一元件，
 *  明細放戶型列右側固定欄位、跨列右緣同位置；dialog 放歷次表
 *  漲跌欄）：上漲紅底白字「↑ 上漲 %」--up-bg／--up-bg-on、
 *  賠售螢光綠「↓ 賠售 %」
 *  #01FF00 底深綠字 --down／--down-on（螢光綠作文字在白底對比僅約
 *  1.4:1 不可讀，故作填色配深字），兩者同尺寸膠囊對稱，另有
 *  ↑／↓ 與上漲／賠售文字不只靠顏色。％數為最新一筆總價 vs 前一筆
 *  漲跌幅（historyChange 口徑）。
 *  v1.12.13 追加差值金額：「↑ 上漲 47.8%（+1,358萬）」
 *  「↓ 賠售 3.6%（-30萬）」，％後括號差值（總價差、整數萬、
 *  千分位、正負號），明細列與 dialog 歷次表同款。
 *  內部 grid：箭頭欄 7px、文字欄 20px（上漲／賠售同寬）、
 *  ％數與差值欄 auto 右對齊 tabular-nums，跨列箭頭、文字同位置；
 *  數字不截斷。內距緊密（v1.12.11 使用者截圖：dialog 歷次表
 *  右邊膠囊太寬、左邊時間／單價文字重疊）：左右 padding 4px、
 *  欄距 1.5px，字級以 cqw 隨歷次表寬流體縮放（明細列無容器時
 *  cqw 退回視窗寬、上限 10.5px），膠囊加寬的部份由歷次表欄寬
 *  重分吸收，左邊時間／單價／總價不重疊。
 *  銷售表粗框與格子 ↑ icon、明細左色條同步亮紅 --rise-frame，
 *  不在此範圍。 */

export const signedPct = (pct: number) =>
  `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toFixed(1)}%`;
export const signedWan = (wan: number) =>
  `${wan > 0 ? "+" : wan < 0 ? "−" : ""}${fmtInt(Math.abs(wan))} 萬`;
/* 賺／賠文字色與其他漲跌一致（v1.12.34 使用者要求）：賺亮紅系
   文字 --rise-frame-text（銷售表上漲亮紅框的文字版，白底可讀）、
   賠深綠 --down-text（螢光綠 #01FF00 作文字在白底對比僅約
   1.4:1，螢光綠只作標籤底色，見 SignedPill）；一律另有正負號、
   箭頭或賺／賠文字，不只靠顏色。 */
export const profitColor = (n: number) =>
  n > 0 ? "var(--rise-frame-text)" : n < 0 ? "var(--down-text)" : "var(--dim)";
export const signedArrow = (n: number) => (n > 0 ? "↑" : n < 0 ? "↓" : "");

/** 賺／賠主數字膠囊標籤（比較表共用）：賺亮紅底白字 ↑、賠螢光綠
 *  底深綠字 ↓，與銷售表漲跌框／明細漲跌膠囊同色同款；持平不加
 *  底、灰字。text 為已格式化數字（帶正負號），箭頭另加不重複。 */

export function taipeiDateOf(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** 萬元換算億：288536萬 →「28億8,536萬元」；未滿1億只寫萬元。 */
export function fmtYiWan(wan: number): string {
  const rounded = Math.round(wan * 100) / 100;
  const fmtWan = (n: number) =>
    n.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
  if (rounded < 10000) return `${fmtWan(rounded)}萬元`;
  const yi = Math.floor(rounded / 10000);
  const rest = Math.round((rounded - yi * 10000) * 100) / 100;
  return rest > 0 ? `${yi}億${fmtWan(rest)}萬元` : `${yi}億元`;
}

/** ⓘ 浮動小卡：卡面只留數字與一行短註，詳細口徑/假設/待查證收進來；
 *  右上叉叉、點外面或 Esc 關閉，不整頁遮罩、不灰底。內容長時小卡內捲動。 */

export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const a = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? (a[mid] ?? 0) : ((a[mid - 1] ?? 0) + (a[mid] ?? 0)) / 2;
}

/* ---------- 成交單價走勢（月彙總互動 SVG，區間可選） ----------
   資料吃 ProjectPage 已過濾的 txs（剔除疑重複；特殊交易依開關），
   開關切換圖表同步重算。區間預設近一年（最新成交月往前 12 個月），
   可用快捷（近一年/近兩年/全部）或下拉選起始與結束年月自訂
   （CustomMonthRangePanel，與其他日期區間共用同一格式）；區間存共用
   偏好、全建案套用同一份。每月平均單價（簡單平均，萬/坪，
   口徑依各筆、ⓘ 附混含筆數）；
   x 軸只列有成交的月份、等距排列，曲線連續不斷線，無成交月份不佔
   位置（月份標籤顯示實際年月，期間與筆數說明收進卡片右上方 ⓘ）；區間內無資料
   顯示空狀態。點按/滑過/聚焦月份點，下方固定高度資訊列顯示該月
   均價與筆數（不浮動、不遮圖）。 */
export const monthIdxOf = (y: number, m: number) => y * 12 + (m - 1);
export const monthLabel = (idx: number) => `${Math.floor(idx / 12)}/${(idx % 12) + 1}`;
/** 月份區間標籤：同年省略後段年份（2026/5–10），跨年完整寫。 */
export const monthRangeLabel = (from: number, to: number) =>
  Math.floor(from / 12) === Math.floor(to / 12)
    ? `${monthLabel(from)}–${(to % 12) + 1}`
    : `${monthLabel(from)}–${monthLabel(to)}`;
/** 走勢圖自訂區間最長月數（20 年），避免誤選超長區間把圖擠爆。 */
