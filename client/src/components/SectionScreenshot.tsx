import { useExportScreenshot } from "../lib/export";
import { CameraIcon } from "../shared/CameraIcon";
import { StopIcon } from "../shared/StopIcon";
import { ActionProgressBar, type ToastFn } from "./ActionProgress";
import { CloseIcon } from "./GlyphIcons";

/** 區塊截圖標題行（v1.28.0 使用者要求截圖要加上社區名稱）：
    只在匯出期間顯示（theme.css .export-only-title 平常
    display none、.exporting-page 期間 block），放在區塊
    最上方、標題列之上，截圖圖內看得出是哪個社區／哪份
    清單；畫面本身不顯示，不擠壓標題、截圖膠囊與摘要
    原版面。標題由呼叫端參數化傳入（screenshotTitle：
    單一版社區名稱、清單版如「北投 30 社區生活機能
    分析」），完整顯示自然換行不截斷，深淺色用 --text。 */
export function SectionScreenshotTitle({ title }: { title: string }) {
  return (
    <p
      aria-hidden
      className="export-only-title mb-2 text-[17px] font-extrabold leading-snug text-[var(--text)]"
    >
      {title}
    </p>
  );
}

/** 標準切換（v1.29.0）：步行 15 分鐘／機車 10 分鐘
   segmented control，樣式比照 KingBasisSegmented（左標籤
   ＋膠囊分段），步行藍、機車橘重點色拉開且文字寫明標準；
   清單版與單一版共用，放在理論段下方、摘要上方，不擠壓
   標題／截圖／ⓘ，截圖圖內看得出目前標準。 */
/** 生活機能分析區塊截圖按鈕（v1.27.0，使用者要求按下只截
    生活機能分析那一塊）：標題列右側膠囊（CameraIcon 定版＋
    「截圖」文字，與標題列相機按鈕同玻璃樣式），清單版與
    單一版共用這一顆。走既有 useExportScreenshot 共用路徑
    scope="section" 只截區塊根節點（標題、理論由來短版、
    摘要、明細整塊；清單版含搜尋／排序／分頁當下畫面），
    預覽加系統分享、無下載、執行中變停止態附進度條與浮動
    停止膠囊、完成才 toast、轉圖前移除卡片外陰影，全部與
    整頁截圖同一套。v1.28.0 圖內最上方加截圖標題行
    （SectionScreenshotTitle，社區／清單名稱，匯出
    期間才顯示）。v1.31.0 房價比較單價排名／比較表同用這一顆
    （比照手遊營收單區塊截圖，圖內標題帶目前條件）。按鈕本身
    不入圖（data-export-exclude），
    外層固定寬度空槽留在圖裡，標題列版面與畫面一致不跳位；
    截圖不改變搜尋／排序／分頁／捲動狀態。 */
export function SectionScreenshotButton({
  baseName,
  toast,
  sectionRef,
  label,
}: {
  /** 匯出檔名前綴（社區名或地區＋生活機能分析）。 */
  baseName: string;
  toast: ToastFn;
  /** 要截的區塊根節點（清單版／單一版卡片本身）。 */
  sectionRef: { current: HTMLElement | null };
  /** 閒置 aria-label（區分單一版／清單版）。 */
  label: string;
}) {
  const ctl = useExportScreenshot(baseName, toast, sectionRef, "section");
  const busy = ctl.phase === "pending" || ctl.phase === "completing";
  const pct = Math.round(ctl.progress * 100);
  const ariaLabel = busy
    ? `停止匯出截圖，目前進度 ${pct}%`
    : ctl.phase === "stopping"
      ? "匯出截圖停止中"
      : ctl.phase === "completing-error"
        ? "匯出截圖失敗"
        : label;
  return (
    <>
      <span className="flex h-10 w-[92px] shrink-0 items-center justify-center self-center">
        <button
          type="button"
          data-export-exclude=""
          aria-label={ariaLabel}
          title={busy ? ariaLabel : undefined}
          aria-busy={ctl.phase !== "idle"}
          disabled={ctl.phase === "stopping" || ctl.phase === "completing-error"}
          onClick={() => {
            if (busy) ctl.stop();
            else if (ctl.phase === "idle") void ctl.start();
          }}
          className="glass glass-capsule pressable relative flex h-10 w-full items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 text-sm font-semibold text-[var(--accent)] disabled:opacity-90"
        >
          {busy || ctl.phase === "stopping" ? (
            <span
              aria-hidden
              className="inline-flex"
              style={{ opacity: ctl.phase === "stopping" ? 0.55 : 1 }}
            >
              <StopIcon />
            </span>
          ) : ctl.phase === "completing-error" ? (
            <span aria-hidden className="font-bold" style={{ color: "var(--red)" }}>
              <CloseIcon />
            </span>
          ) : (
            <CameraIcon />
          )}
          <span className="tnum whitespace-nowrap">
            {busy
              ? `停止 ${pct}%`
              : ctl.phase === "stopping"
                ? "停止中…"
                : ctl.phase === "completing-error"
                  ? "失敗"
                  : "截圖"}
          </span>
          <ActionProgressBar phase={ctl.phase} />
        </button>
      </span>
      {ctl.overlays}
    </>
  );
}

