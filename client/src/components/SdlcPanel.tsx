import { useEffect, useState } from "react";
import { BackButton } from "../shared/BackButton";
import { useScrollLock } from "../lib/scroll";
import { ChevronIcon } from "./GlyphIcons";

/* 開發流程面板（v1.0.17 同步主版，v1.0.18 新增虛擬捲動項目）：⋯ 選單入口，內容照 sdlc
   定版（六階段、三閘門、每次必驗、A–K 清單），功能項目清單
   遞迴呈現，md／html 項目可點開看全文，之後新增功能項目
   照 SDLC_ENTRIES 結構往下加，不寫死單頁。內容代稱化：
   不含真實社區名稱與完整版專屬資料。 */

type SdlcEntry = {
  id: string;
  title: string;
  kind: "md" | "html" | "group";
  body?: string;
  children?: SdlcEntry[];
};

const README_MD = `# 開發流程（SDLC 定版）

定版日期：2026-12-28
適用：本 App 與其他小工具開發。

## 六階段，不跳步

1. **需求定版**：確認結果、口徑、邊界；知道更好的做法主動提出取捨；定版規則寫回文件。
2. **計畫盤點**：觸及範圍、同類位置全掃、共用元件沿用；大功能先給計畫，使用者點頭才動程式。
3. **分批實作（builder）**：交辦照閘門模板、腳本先擋；檔案照功能切、單檔逾約 2,000 行警告；圖示自繪 SVG 禁 emoji；每批附行數、截圖、對帳。
4. **獨立驗收（只驗不改）**：驗收 agent 核對宣稱（行數、版號、資料、截圖、清單）；builder 自驗不算驗收；不過退回 builder 修；沙盒驗不到明列待實機。
5. **版號與紀錄**：版號所有出現處一致（腳本檢查）；歷程入 App；交付附最大檔案行數與未過項目。
6. **推送與同步**：調整同步公開版（升版、禁用字眼與真實名稱 0、0 社區、推送）；私人 repo 只在使用者說「上g」時推。

小修可合併階段，但驗收與開發分離永遠不省。

## 大功能三閘門（觸發條件版）

大功能（新工具／新頁面／新 tab／跨工具／多批實作／資料口徑變更）全跑；小修（外觀批次、單點 bug、純資料更新）不強制。

1. **clarify**（需求）：需求有兩種以上解讀且影響口徑／範圍／資料來源／版面結構，或 intent 有未定問題時，最多問五個針對性問題，答案寫回 intent／spec 才進計畫。
2. **analyze**（計畫、實作前）：唯讀對照 intent／spec／plan／分批任務，每條需求有對應批次與驗收標準、無矛盾漏項、同類位置與同步有列入；先修文件再派工，不由 builder 自查。
3. **converge**（驗收）：併入獨立驗收，附需求逐條對照證據表；缺口退回 builder 修完重驗，直到全過或使用者接受明列缺口。

## 每次必驗

- 版號所有出現處一致（腳本檢查）
- 資料對帳（社區列數、成交筆數、銷售格，改前改後一致）
- typecheck＋build 通過、無 console error、手機無橫向溢出
- 最大檔案行數回報
- emoji 圖示全原始碼掃描

## 檢查清單 A–K（52 項）

新功能全組驗；改既有至少 A、B、H、I、K 加觸及組別；每項附證據，不適用寫理由。
A 通用外觀／B 捲動與置頂／C 清單搜尋篩選排序分頁／D 表單與資料／E 動作按鈕與 toast／F Dialog 與面板／G 表格矩陣圖表／H 局部更新與狀態保存／I 共用與跨工具／J 資料正確性／K 驗證證據。`;

const INTENT_MD = `# intent.md — 需求定版（Plan 階段產出）

> 每次新功能開發先寫這份，使用者確認後才進 Design。範例為 2026-12-28 App.tsx 拆分。

## 要解決什麼
App.tsx 三萬多行全塞一檔：每次修改讀寫整檔、容易誤傷無關區塊、builder 成本高、同步要整檔比對。

## 目標結果
照功能拆成約 20 個檔案，App.tsx 只剩路由組裝；畫面、邏輯、資料完全不變。

## 不做什麼
不順手重構 JSX／props、不改 UI、不改資料口徑。

## 成功標準
- 每批純搬移逐行對帳 0 遺失
- typecheck＋build 通過、四 tab 與社區頁截圖正常
- 資料對帳不變
- 同步同結構、0 社區、推送

## 已定版決策
- 分 9 批連續拆完，不逐批問
- 驗收與開發分離：驗收 agent 只驗不改
- 圖示自繪 SVG 禁 emoji（拆分途中追加）`;

const SPEC_MD = `# spec.md — 設計規格（Design 階段產出）

> intent 定版後寫這份：怎麼做、切哪些檔、每批驗什麼。範例為 2026-12-28 App.tsx 拆分。

## 檔案切分
- 型別與計算：types.ts、lib/format、lib/tx、lib/prefs、lib/price、lib/presale、lib/trend、lib/export、lib/scroll、lib/theme
- 元件：BasicInfo、DetailSheet、Matrix、TxList、CommunitySections、ProjectPage、HomeFilter、CompareShared、ProfitCompare、PriceCompare、HomeMapTab、LivingAmenity、Home 等
- App.tsx：路由、偏好、主題、toast 狀態

## 分批順序（相依先行）
1. 型別＋計算打底 2. 共用小元件 3. 截圖引擎 4. 社區子元件（上下半）5. 社區頁與表單 6. 篩選與比較共用 7. 獲利率／房價比較 8. 地圖／生活機能 9. Home 收尾

## 每批驗證
builder：逐行對帳、typecheck、build、截圖、資料對帳、升版。
獨立驗收：行數、版號、資料、宣稱核對，只驗不改，通過才接下一批。
同步：同結構、禁用字眼與真實名稱 0、0 社區、版號全處一致、特例回歸、推送。

## 風險與退路
單例不得複製（scrollLock、PriceDraftStore、ThemeContext）；截圖靠 data-export-* 屬性原樣保留；某批失敗只退該批。`;


const VIRTUAL_INTENT_MD = `# intent.md — 社區列表虛擬捲動（Plan）

定版日期：2026-12-28，使用者選定虛擬捲動（不用分頁）。

## 要解決什麼
社區數量增加時全部卡片同時渲染，渲染與捲動效能下降。

## 目標結果
只渲染可見範圍加緩衝，數量再多也滑得順，體驗維持連續捲動不用翻頁。

## 不做什麼
不改搜尋／篩選／排序／最愛行為；不改卡片外觀；其他 tab 本批不動。

## 成功標準
- 捲動不掉幀、快速滑到底不白屏
- tab 切換捲動位置保留
- 截圖匯出全渲染不漏卡
- ⋯ 選單開關可切回全渲染退路`;

const VIRTUAL_SPEC_MD = `# spec.md — 社區列表虛擬捲動（Design）

## 做法
- 只渲染可見卡片加上下緩衝，高度量測後快取，未量測用估計高度，spacer 撐總高。
- 維持整頁捲動與置頂列，不新增內層捲動區。
- tab 保留掛載與高度快取，切回依既有捲動位置重算可見範圍。
- 截圖匯出前暫時全渲染，匯出後還原。
- ⋯ 選單開關切回全渲染，偏好保存。

## 驗證
typecheck、build、特例回歸、版號全處一致、禁用字眼 0、0 社區；獨立驗收只驗不改，iOS 實機手感待確認。`;

function htmlPage(title: string, sections: [string, string[]][]): string {
  const body = sections
    .map(
      ([h, items]) =>
        `<section><h2>${h}</h2><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`,
    )
    .join("");
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{font-family:-apple-system,"PingFang TC",sans-serif;margin:0;padding:16px;line-height:1.65;color:#1c1c1e;background:#f2f2f7}h1{font-size:20px}section{background:#fff;border-radius:14px;padding:12px 16px;margin:12px 0}h2{font-size:16px;margin:4px 0 8px}ul{margin:0;padding-left:20px}li{margin:4px 0}@media(prefers-color-scheme:dark){body{background:#000;color:#f5f5f7}section{background:#1c1c1e}}</style></head><body><h1>${title}</h1>${body}</body></html>`;
}

const FLOW_HTML = htmlPage("新功能開發流程（SDLC 定版）", [
  ["總覽：六階段，不跳步", ["需求定版 → 計畫盤點 → 分批實作 → 獨立驗收 → 版號紀錄 → 推送", "每階段有檢查點，過了才進下一階段；小修可合併階段，驗收分離不省"]],
  ["階段 1：需求定版", ["確認結果、口徑與邊界，不確定先問", "更好的做法主動提出取捨，使用者選定才定版", "大功能跑 clarify 閘門，答案寫回 intent／spec"]],
  ["階段 2：計畫盤點", ["觸及範圍與同類位置全掃，共用元件沿用", "analyze 閘門唯讀對照文件，無矛盾漏項才派工", "大功能先給計畫，使用者點頭才動程式"]],
  ["階段 3：分批實作（builder）", ["交辦照閘門模板，腳本先擋", "檔案照功能切，圖示自繪 SVG 禁 emoji", "每批附行數、截圖、對帳數字"]],
  ["階段 4：獨立驗收（只驗不改）", ["驗收 agent 核對宣稱，builder 自驗不算驗收", "converge 需求逐條對照證據表", "不過退回 builder 修，沙盒驗不到明列待實機"]],
  ["階段 5：版號與紀錄", ["版號所有出現處一致，腳本檢查擋交付", "交付附最大檔案行數與未過項目"]],
  ["階段 6：推送與同步", ["同步公開版：升版、禁用字眼 0、0 社區、推送 master", "私人 repo 只在使用者說「上g」時推"]],
]);

const VERIFY_HTML = htmlPage("每次修改的驗證項目", [
  ["分工：誰驗什麼", ["builder 自驗附證據，不算驗收", "獨立驗收 agent 只驗不改，通過才交付", "沙盒驗不到明列待實機"]],
  ["每次必驗", ["版號所有出現處一致（腳本檢查）", "資料對帳改前改後一致", "typecheck＋build 通過、無 console error、手機無橫向溢出", "最大檔案行數回報", "emoji 圖示全原始碼掃描"]],
  ["檢查清單 A–K（52 項）", ["A 通用外觀、B 捲動與置頂、C 清單搜尋篩選排序分頁", "D 表單與資料、E 動作按鈕與 toast、F Dialog 與面板", "G 表格矩陣圖表、H 局部更新與狀態保存、I 共用與跨工具", "J 資料正確性、K 驗證證據", "新功能全組驗；改既有至少 A、B、H、I、K 加觸及組別"]],
  ["同步加驗", ["0 社區、禁用字眼與真實名稱（含註解）0 命中", "版號全處一致、特例資料沙盒匯入回歸後清掉"]],
  ["驗收不過怎麼辦", ["退回 builder 修，驗收 agent 不動手", "修完重新驗收同一批，通過才進下一批"]],
]);

const SDLC_ENTRIES: SdlcEntry[] = [
  { id: "readme", title: "README.md — 開發流程總覽", kind: "md", body: README_MD },
  {
    id: "feature-split",
    title: "功能項目：App.tsx 拆分（2026-12-28）",
    kind: "group",
    children: [
      { id: "intent", title: "intent.md — 需求定版", kind: "md", body: INTENT_MD },
      { id: "spec", title: "spec.md — 設計規格", kind: "md", body: SPEC_MD },
    ],
  },
  {
    id: "feature-virtual-scroll",
    title: "功能項目：社區列表虛擬捲動（2026-12-28）",
    kind: "group",
    children: [
      { id: "virtual-intent", title: "intent.md — 需求定版", kind: "md", body: VIRTUAL_INTENT_MD },
      { id: "virtual-spec", title: "spec.md — 設計規格", kind: "md", body: VIRTUAL_SPEC_MD },
    ],
  },
  { id: "flow-html", title: "新功能開發流程.html", kind: "html", body: FLOW_HTML },
  { id: "verify-html", title: "每次修改驗證項目.html", kind: "html", body: VERIFY_HTML },
];

const STAGES = ["需求定版", "計畫盤點", "分批實作", "獨立驗收", "版號紀錄", "推送同步"];
const GATES = [
  ["clarify", "需求有歧義先問清，答案寫回 intent／spec"],
  ["analyze", "實作前唯讀對照文件，無矛盾漏項才派工"],
  ["converge", "驗收附需求逐條對照證據表"],
];
const MUST_VERIFY = ["版號全處一致", "資料對帳不變", "typecheck＋build", "最大檔案行數", "emoji 圖示掃描"];
const CHECKLIST = "A 外觀／B 捲動置頂／C 清單篩選排序分頁／D 表單資料／E 按鈕 toast／F Dialog 面板／G 表格圖表／H 局部更新保存／I 共用跨工具／J 資料正確性／K 驗證證據（52 項）";

function MdBody({ text }: { text: string }) {
  return (
    <div className="text-sm leading-relaxed text-[var(--text)]">
      {text.split("\n").map((line, i) => {
        const t = line.trim();
        if (!t) return <div key={i} className="h-2" />;
        if (t.startsWith("# ")) return <h3 key={i} className="mb-2 text-base font-bold">{t.slice(2)}</h3>;
        if (t.startsWith("## ")) return <h4 key={i} className="mb-1 mt-4 font-bold">{t.slice(3)}</h4>;
        const clean = t.replace(/\*\*/g, "");
        if (clean.startsWith("- ") || /^\d+\. /.test(clean))
          return <p key={i} className="my-1 pl-4 -indent-3">{clean}</p>;
        if (clean.startsWith("> "))
          return <p key={i} className="my-1 text-[var(--dim)]">{clean.slice(2)}</p>;
        return <p key={i} className="my-1">{clean}</p>;
      })}
    </div>
  );
}

function EntryList({
  entries,
  depth,
  onOpen,
}: {
  entries: SdlcEntry[];
  depth: number;
  onOpen: (e: SdlcEntry) => void;
}) {
  return (
    <div className={depth > 0 ? "ml-3 border-l border-[var(--border)] pl-2" : ""}>
      {entries.map((e) =>
        e.kind === "group" ? (
          <div key={e.id} className="mt-2">
            <p className="px-1 py-1 text-sm font-semibold text-[var(--dim)]">{e.title}</p>
            <EntryList entries={e.children ?? []} depth={depth + 1} onOpen={onOpen} />
          </div>
        ) : (
          <button
            key={e.id}
            type="button"
            onClick={() => onOpen(e)}
            className="pressable flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left"
          >
            <span className="shrink-0 rounded-md bg-[var(--surface2)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">
              {e.kind === "md" ? "MD" : "HTML"}
            </span>
            <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text)]">{e.title}</span>
            <span aria-hidden className="shrink-0 text-[var(--dim)]">
              <ChevronIcon dir="right" />
            </span>
          </button>
        ),
      )}
    </div>
  );
}

export function SdlcPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState<SdlcEntry | null>(null);
  useScrollLock(open);
  useEffect(() => {
    if (!open) {
      setCurrent(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[85]" data-export-exclude="">
      <div className="absolute inset-0 touch-none bg-black/30" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="開發流程"
        className="sheet-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[var(--bg)] shadow-2xl"
      >
        <div className="glass sticky top-0 z-10 flex items-center gap-3 px-4 pb-3 pt-safe-offset-3">
          <BackButton onClick={() => (current ? setCurrent(null) : onClose())} />
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">
            {current ? current.title : "開發流程"}
          </h2>
        </div>
        <div
          data-floating-scroll=""
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe-offset-8 pt-4"
        >
          {current ? (
            current.kind === "html" ? (
              <iframe
                title={current.title}
                srcDoc={current.body}
                sandbox=""
                className="h-full min-h-[70dvh] w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
              />
            ) : (
              <div className="rounded-2xl bg-[var(--surface)] p-4">
                <MdBody text={current.body ?? ""} />
              </div>
            )
          ) : (
            <>
              <div className="rounded-2xl bg-[var(--surface)] p-4">
                <h3 className="font-bold">六階段，不跳步</h3>
                <ol className="mt-2 space-y-1.5">
                  {STAGES.map((s, i) => (
                    <li key={s} className="flex items-center gap-2 text-sm">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-white">
                        {i + 1}
                      </span>
                      {s}
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-sm text-[var(--dim)]">小修可合併階段，驗收與開發分離永遠不省。</p>
              </div>
              <div className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
                <h3 className="font-bold">大功能三閘門</h3>
                {GATES.map(([name, desc]) => (
                  <p key={name} className="mt-1.5 text-sm">
                    <span className="font-semibold text-[var(--accent)]">{name}</span>
                    <span className="text-[var(--dim)]">：{desc}</span>
                  </p>
                ))}
              </div>
              <div className="mt-3 rounded-2xl bg-[var(--surface)] p-4">
                <h3 className="font-bold">每次必驗</h3>
                <p className="mt-1.5 text-sm text-[var(--dim)]">{MUST_VERIFY.join("、")}</p>
                <h3 className="mt-3 font-bold">檢查清單 A–K</h3>
                <p className="mt-1.5 text-sm text-[var(--dim)]">{CHECKLIST}</p>
              </div>
              <div className="mt-3 rounded-2xl bg-[var(--surface)] p-2">
                <h3 className="px-2 pb-1 pt-2 font-bold">文件與功能項目</h3>
                <EntryList entries={SDLC_ENTRIES} depth={0} onOpen={setCurrent} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
