/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { useScrollLock } from "../lib/scroll";

import { BackButton } from "../shared/BackButton";
import { ActionProgressBar, StopLabel, fillProgressBeforeToast, phaseOf, type CompletingKind } from "./ActionProgress";
import { AliasFields, type AliasFormValues, aliasFormError, aliasPayload, emptyAliasForm } from "./EditAliasesSheet";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ChevronIcon } from "./GlyphIcons";

/** 台灣 22 縣市與其行政區（區／鄉／鎮／市）：縣市、行政區用連動下拉
 *  選單，不自由輸入（小工具設計 Skill 1.44.0）。縣市由北到南排列，
 *  名稱用「台」與既有社區資料一致（台北市、台中市…）。 */
export const TAIWAN_AREAS: Record<string, string[]> = {
  台北市: "中正區、大同區、中山區、松山區、大安區、萬華區、信義區、士林區、北投區、內湖區、南港區、文山區".split("、"),
  新北市: "板橋區、三重區、中和區、永和區、新莊區、新店區、土城區、蘆洲區、樹林區、汐止區、鶯歌區、三峽區、淡水區、瑞芳區、五股區、泰山區、林口區、深坑區、石碇區、坪林區、三芝區、石門區、八里區、平溪區、雙溪區、貢寮區、金山區、萬里區、烏來區".split("、"),
  基隆市: "仁愛區、信義區、中正區、中山區、安樂區、暖暖區、七堵區".split("、"),
  桃園市: "桃園區、中壢區、平鎮區、八德區、楊梅區、蘆竹區、大溪區、龍潭區、龜山區、大園區、觀音區、新屋區、復興區".split("、"),
  新竹市: "東區、北區、香山區".split("、"),
  新竹縣: "竹北市、竹東鎮、新埔鎮、關西鎮、湖口鄉、新豐鄉、芎林鄉、橫山鄉、北埔鄉、寶山鄉、峨眉鄉、尖石鄉、五峰鄉".split("、"),
  苗栗縣: "苗栗市、通霄鎮、苑裡鎮、竹南鎮、頭份市、後龍鎮、卓蘭鎮、大湖鄉、公館鄉、銅鑼鄉、南庄鄉、頭屋鄉、三義鄉、西湖鄉、造橋鄉、三灣鄉、獅潭鄉、泰安鄉".split("、"),
  台中市: "中區、東區、南區、西區、北區、西屯區、南屯區、北屯區、豐原區、東勢區、大甲區、清水區、沙鹿區、梧棲區、后里區、神岡區、潭子區、大雅區、新社區、石岡區、外埔區、大安區、烏日區、大肚區、龍井區、霧峰區、太平區、大里區、和平區".split("、"),
  彰化縣: "彰化市、員林市、和美鎮、鹿港鎮、溪湖鎮、二林鎮、田中鎮、北斗鎮、花壇鄉、芬園鄉、大村鄉、永靖鄉、伸港鄉、線西鄉、福興鄉、秀水鄉、埔心鄉、埔鹽鄉、大城鄉、芳苑鄉、竹塘鄉、社頭鄉、二水鄉、田尾鄉、埤頭鄉、溪州鄉".split("、"),
  南投縣: "南投市、埔里鎮、草屯鎮、竹山鎮、集集鎮、名間鄉、鹿谷鄉、中寮鄉、魚池鄉、國姓鄉、水里鄉、信義鄉、仁愛鄉".split("、"),
  雲林縣: "斗六市、斗南鎮、虎尾鎮、西螺鎮、土庫鎮、北港鎮、古坑鄉、大埤鄉、莿桐鄉、林內鄉、二崙鄉、崙背鄉、麥寮鄉、東勢鄉、褒忠鄉、台西鄉、元長鄉、四湖鄉、口湖鄉、水林鄉".split("、"),
  嘉義市: "東區、西區".split("、"),
  嘉義縣: "太保市、朴子市、布袋鎮、大林鎮、民雄鄉、溪口鄉、新港鄉、六腳鄉、東石鄉、義竹鄉、鹿草鄉、水上鄉、中埔鄉、竹崎鄉、梅山鄉、番路鄉、大埔鄉、阿里山鄉".split("、"),
  台南市: "中西區、東區、南區、北區、安平區、安南區、永康區、歸仁區、新化區、左鎮區、玉井區、楠西區、南化區、仁德區、關廟區、龍崎區、官田區、麻豆區、佳里區、西港區、七股區、將軍區、學甲區、北門區、新營區、後壁區、白河區、東山區、六甲區、下營區、柳營區、鹽水區、善化區、大內區、山上區、新市區、安定區".split("、"),
  高雄市: "新興區、前金區、苓雅區、鹽埕區、鼓山區、旗津區、前鎮區、三民區、楠梓區、小港區、左營區、仁武區、大社區、岡山區、路竹區、阿蓮區、田寮區、燕巢區、橋頭區、梓官區、彌陀區、永安區、湖內區、鳳山區、大寮區、林園區、鳥松區、大樹區、旗山區、美濃區、六龜區、內門區、杉林區、甲仙區、桃源區、那瑪夏區、茂林區、茄萣區".split("、"),
  屏東縣: "屏東市、潮州鎮、東港鎮、恆春鎮、萬丹鄉、長治鄉、麟洛鄉、九如鄉、里港鄉、鹽埔鄉、高樹鄉、萬巒鄉、內埔鄉、竹田鄉、新埤鄉、枋寮鄉、新園鄉、崁頂鄉、林邊鄉、南州鄉、佳冬鄉、琉球鄉、車城鄉、滿州鄉、枋山鄉、霧台鄉、瑪家鄉、泰武鄉、來義鄉、春日鄉、獅子鄉、牡丹鄉、三地門鄉".split("、"),
  宜蘭縣: "宜蘭市、羅東鎮、蘇澳鎮、頭城鎮、礁溪鄉、壯圍鄉、員山鄉、冬山鄉、五結鄉、三星鄉、大同鄉、南澳鄉".split("、"),
  花蓮縣: "花蓮市、鳳林鎮、玉里鎮、新城鄉、吉安鄉、壽豐鄉、秀林鄉、光復鄉、豐濱鄉、瑞穗鄉、萬榮鄉、富里鄉、卓溪鄉".split("、"),
  台東縣: "台東市、成功鎮、關山鎮、卑南鄉、鹿野鄉、池上鄉、東河鄉、長濱鄉、太麻里鄉、大武鄉、綠島鄉、延平鄉、海端鄉、達仁鄉、金峰鄉、蘭嶼鄉".split("、"),
  澎湖縣: "馬公市、湖西鄉、白沙鄉、西嶼鄉、望安鄉、七美鄉".split("、"),
  金門縣: "金城鎮、金湖鎮、金沙鎮、金寧鄉、烈嶼鄉、烏坵鄉".split("、"),
  連江縣: "南竿鄉、北竿鄉、莒光鄉、東引鄉".split("、"),
};

export const TAIWAN_CITIES = Object.keys(TAIWAN_AREAS);

export function AddCommunitySheet({
  onClose,
  onAdded,
  toast,
}: {
  onClose: () => void;
  onAdded: (slug: string) => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: "",
    city: "",
    district: "",
    lifeCircle: "",
    builder: "",
    moiNote: "",
    note: "",
  });
  const [aliasValuesForm, setAliasValuesForm] =
    useState<AliasFormValues>({ ...emptyAliasForm, customRows: [] });
  const [sourceLinkRows, setSourceLinkRows] = useState<
    { label: string; url: string }[]
  >([]);
  const [error, setError] = useState("");
  const [addCompleting, setAddCompleting] = useState<CompletingKind>(null);
  const [addStopping, setAddStopping] = useState(false);
  const addCancelledRef = useRef(false);
  /* 捲動隔離（v1.29.4）：sheet 開著鎖背景、表單自捲。 */
  useScrollLock(true);
  const add = useMutation({
    mutationFn: async () =>
      await api.addCommunity({
        name: form.name.trim(),
        city: form.city.trim() || undefined,
        district: form.district.trim() || undefined,
        lifeCircle: form.lifeCircle.trim() || undefined,
        builder: form.builder.trim() || undefined,
        sourceLinks: sourceLinkRows
          .map((row) => ({ label: row.label.trim(), url: row.url.trim() }))
          .filter((row) => row.label && row.url),
        moiNote: form.moiNote.trim() || undefined,
        note: form.note.trim() || undefined,
        aliases: aliasPayload(aliasValuesForm),
      }),
    onSuccess: async (r) => {
      if (addCancelledRef.current) {
        // 新增途中被停止：撤回剛建立的待查證社區（伺服器只准刪
        // 無明細/無銷售表的待查證社區），不跳成功 toast、表單保留。
        addCancelledRef.current = false;
        if (r.ok && r.slug) {
          try {
            const del = await api.deleteJustAddedCommunity({ slug: r.slug });
            if (!del.ok) throw new Error(del.error ?? "delete failed");
            // 撤回後三 tab 篩選計數與比較勾選同步回到新增前。
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ["home"] }),
              queryClient.invalidateQueries({ queryKey: ["profit-compare"] }),
            ]);
          } catch {
            toast("error", "新增已送出且無法撤回，社區已出現在清單");
          }
        }
        setAddStopping(false);
        return;
      }
      if (!r.ok) {
        await fillProgressBeforeToast(setAddCompleting, "error");
        setError(r.error ?? "新增失敗，請檢查後再試。");
        toast("error", r.error ?? "新增社區失敗");
        setAddCompleting(null);
        return;
      }
      // 新增成功即同步三 tab：首頁資料（縣市／行政區／生活圈／
      // 建商／類型選項與計數由最新社區即時推導、已選苗栗等
      // 篩選自動納入新社區）＋比較成交資料（轉手／成交計數與
      // 結果），不等輪詢（2026-12-17 使用者要求）。
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["home"] }),
        queryClient.invalidateQueries({ queryKey: ["profit-compare"] }),
      ]);
      await fillProgressBeforeToast(setAddCompleting, "success");
      toast(
        "success",
        `已新增「${form.name.trim()}」，已自動送出查證，不用再按更新${
          r.warnings.length > 0 ? `；提醒：${r.warnings.join("；")}` : ""
        }`,
      );
      setAddCompleting(null);
      onAdded(r.slug);
    },
    onError: async () => {
      if (addCancelledRef.current) {
        addCancelledRef.current = false;
        setAddStopping(false);
        return;
      }
      await fillProgressBeforeToast(setAddCompleting, "error");
      setError("新增失敗，請稍後再試。");
      toast("error", "新增社區失敗，請稍後再試");
      setAddCompleting(null);
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const field = (
    key: keyof typeof form,
    label: string,
    placeholder: string,
    required = false,
  ) => (
    <label className="block">
      <span className={`text-sm ${required ? "font-bold" : "font-medium"}`}>
        {label}
        {required ? (
          <span className="font-bold text-[var(--red)]">（必填）</span>
        ) : (
          <span className="text-[var(--dim)]">（可留空）</span>
        )}
      </span>
      <input
        aria-label={label}
        value={form[key]}
        maxLength={key === "name" ? 60 : key === "note" ? 1000 : 500}
        onChange={(e) => {
          setForm({ ...form, [key]: e.target.value });
          if (key === "name") setError("");
        }}
        placeholder={placeholder}
        className="mt-1 h-11 w-full rounded-xl bg-[var(--surface2)] px-3 text-sm outline-none"
      />
    </label>
  );

  const submit = () => {
    if (add.isPending) return;
    if (!form.name.trim()) {
      setError("請先填社區名稱。");
      return;
    }
    const aliasError = aliasFormError(aliasValuesForm);
    if (aliasError) {
      setError(aliasError);
      return;
    }
    const badLink = sourceLinkRows.find(
      (row) =>
        (row.label.trim() && !row.url.trim()) ||
        (!row.label.trim() && row.url.trim()),
    );
    if (badLink) {
      setError("來源連結要同時填來源名稱與網址，或整列留空。");
      return;
    }
    setError("");
    addCancelledRef.current = false;
    setAddStopping(false);
    add.mutate();
  };
  const stopAdd = () => {
    if (!add.isPending || addStopping) return;
    addCancelledRef.current = true;
    setAddStopping(true);
    toast("stopped", "已停止新增，保留原本清單");
  };
  // 生活圈自由填寫（不寫死對照表）；留空查證匯入時補上。

  return (
    <div className="fixed inset-0 z-[85]">
      <div className="absolute inset-0 touch-none bg-black/30" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-label="新增社區"
        className="sheet-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[var(--bg)] shadow-2xl"
      >
        <div className="glass sticky top-0 z-10 flex items-center gap-3 px-4 pb-3 pt-safe-offset-3">
          <BackButton onClick={onClose} />
          <h2 className="text-lg font-bold">新增社區</h2>
        </div>
        <div data-floating-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe-offset-8 pt-4">
          <div className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed text-[var(--dim)]">
            <p>只有社區名稱必填，建商、縣市、行政區、生活圈、查詢別名、來源連結與備註都可以留空，查證時再補上。</p>
            <p className="mt-1">新增後會自動送出查證（等同按了更新），以「查證中」出現在首頁。</p>
            <p className="mt-1">Muse 預設查證內政部實價登錄後匯入；有提供其他來源連結會一併列入資料來源，不用再按更新按鈕。</p>
          </div>
          <div className="mt-4 space-y-3 rounded-2xl bg-[var(--surface)] p-4">
            {field("name", "社區名稱", "例如：陶朱隱園", true)}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-medium">縣市<span className="text-[var(--dim)]">（可留空）</span></span>
                <span className="relative mt-1 block">
                  <select
                    aria-label="縣市"
                    value={form.city}
                    onChange={(e) =>
                      // 換縣市自動清空行政區與生活圈，避免留下不屬於新縣市的區
                      setForm({ ...form, city: e.target.value, district: "", lifeCircle: "" })
                    }
                    className={`h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-8 text-sm outline-none ${
                      form.city ? "text-[var(--text)]" : "text-[var(--dim)]"
                    }`}
                  >
                    <option value="">請選擇縣市</option>
                    {TAIWAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
                  >
                    <ChevronIcon dir="down" />
                  </span>
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium">行政區<span className="text-[var(--dim)]">（可留空）</span></span>
                <span className="relative mt-1 block">
                  <select
                    aria-label="行政區"
                    value={form.district}
                    disabled={!form.city}
                    onChange={(e) =>
                      // 換行政區自動清空生活圈，選項依新行政區連動
                      setForm({ ...form, district: e.target.value, lifeCircle: "" })
                    }
                    className={`h-11 w-full appearance-none rounded-xl bg-[var(--surface2)] px-3 pr-8 text-sm outline-none disabled:opacity-60 ${
                      form.district ? "text-[var(--text)]" : "text-[var(--dim)]"
                    }`}
                  >
                    <option value="">
                      {form.city ? "請選擇行政區" : "請先選縣市"}
                    </option>
                    {(TAIWAN_AREAS[form.city] ?? []).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--dim)]"
                  >
                    <ChevronIcon dir="down" />
                  </span>
                </span>
              </label>
            </div>
            {field("lifeCircle", "生活圈", "自由填寫，可留空，查證時補上")}
            {field("builder", "建商", "例如：潤泰建設（可留空）")}
            <div className="border-t border-[var(--border)] pt-3">
              <AliasFields
                values={aliasValuesForm}
                onChange={(patch) =>
                  setAliasValuesForm({ ...aliasValuesForm, ...patch })
                }
              />
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-bold">其他來源連結（可留空）</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                  有其他資料來源頁面可貼上，查證時一併列入資料來源；預設只查內政部實價登錄。
                </p>
              </div>
              {sourceLinkRows.map((row, index) => (
                <div key={index} className="space-y-2 rounded-xl bg-[var(--surface2)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">來源連結 {index + 1}</span>
                    <button
                      type="button"
                      aria-label={`移除來源連結 ${index + 1}`}
                      onClick={() =>
                        setSourceLinkRows(sourceLinkRows.filter((_, i) => i !== index))
                      }
                      className="pressable shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
                    >
                      移除
                    </button>
                  </div>
                  <label className="block">
                    <span className="text-xs font-medium text-[var(--dim)]">來源名稱</span>
                    <input
                      aria-label={`來源連結 ${index + 1} 名稱`}
                      value={row.label}
                      maxLength={40}
                      onChange={(e) =>
                        setSourceLinkRows(
                          sourceLinkRows.map((r, i) =>
                            i === index ? { ...r, label: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="來源名稱"
                      className="mt-1 h-11 w-full rounded-xl bg-[var(--surface)] px-3 text-sm outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[var(--dim)]">網址</span>
                    <input
                      aria-label={`來源連結 ${index + 1} 網址`}
                      value={row.url}
                      maxLength={500}
                      onChange={(e) =>
                        setSourceLinkRows(
                          sourceLinkRows.map((r, i) =>
                            i === index ? { ...r, url: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="貼上該來源社區頁網址"
                      className="mt-1 h-11 w-full rounded-xl bg-[var(--surface)] px-3 text-sm outline-none"
                    />
                  </label>
                </div>
              ))}
              <button
                type="button"
                aria-label="新增來源連結"
                onClick={() =>
                  setSourceLinkRows([...sourceLinkRows, { label: "", url: "" }])
                }
                className="pressable h-11 w-full rounded-xl border border-dashed border-[var(--border)] text-sm font-semibold text-[var(--accent)]"
              >
                ＋ 新增來源連結
              </button>
            </div>
            {field("moiNote", "內政部查詢備註", "例如：預售屋、地址或建案名稱（可留空）")}
            {field("note", "備註", "其他想記下的資訊（可留空）")}
            {error && (
              <p role="alert" className="text-sm font-medium text-[var(--red)]">
                {error}
              </p>
            )}
          </div>
          {/* 取消與新增左右同一排各半寬（v1.12.38 使用者指定
              主要動作放右側）：取消白鈕在左、新增社區藍鈕在右，
              同高對齊。 */}
          <div className="mt-4 flex gap-2">
          <button
            type="button"
            aria-label="取消新增社區"
            onClick={() => {
              if (add.isPending) stopAdd();
              onClose();
            }}
            className="pressable h-12 flex-1 rounded-full bg-[var(--surface)] text-sm font-medium"
          >
            取消
          </button>
          <button
            type="button"
            aria-label={
              addStopping ? "停止中" : add.isPending ? "停止新增社區" : "送出新增社區"
            }
            aria-busy={add.isPending}
            disabled={addStopping}
            onClick={add.isPending ? stopAdd : submit}
            className="pressable relative h-12 flex-1 overflow-hidden rounded-full bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-80"
          >
            {addStopping
              ? <StopLabel label="停止中…" faded />
              : addCompleting === "success"
                ? "新增完成"
                : addCompleting === "error"
                  ? "新增失敗"
                  : add.isPending
                    ? <StopLabel label="停止新增" />
                    : "新增社區"}
            <ActionProgressBar
              phase={phaseOf(add.isPending, addCompleting, false, addStopping)}
            />
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- 首頁獲利率比較 tab ----------
   勾選幾個社區，橫向比較轉手獲利率。計算與社區頁「轉手獲利」完全
   同一口徑：共用 resaleProfitStats（同戶交易 2 次以上、相鄰兩次
   一組、同戶總價一律計、排除特殊交易含透天/店面與解約）；
   明細由 getProfitCompare 一次取回全部社區，client 計算，不另寫
   一套算法避免口徑漂移。勾選、搜尋、縣市、行政區、生活圈、建商、轉手過濾
   都存伺服器偏好＋session（離開再回來／重整／重開都記住），
   第一次進來預設全選；清單頂部全選列（半選狀態）勾全部社區，
   另有全選顯示中/清除；勾選清單限高約 8 列、區塊內捲軸捲動，
   全選列與篩選列固定不捲走；搜尋/縣市/行政區/生活圈/建商/轉手過濾同時套勾選
   清單與比較結果（結果＝符合篩選∩已勾選），都不清除已選。
   生活圈比照主頁：勾選列顯示膠囊、長條圖與比較表社區名下方標示
   （不擠壓右側數字欄）；縣市／行政區／生活圈／建商四篩選同款
   多選面板，選項依上層範圍連動縮小，顏色與主頁卡片同一色。
   社區色依首頁順序取藍／橘／黃序列（--bldg-*），
   勾選列、長條、比較表、房型矩陣、獲利王共用同一色點對照；
   獲利率數字賺亮紅、賠螢光綠標籤並帶箭頭與正負號，不只靠顏色。 */

