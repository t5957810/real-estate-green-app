/* App.tsx 拆分第 5–8 批（v1.0.14）：自 App.tsx 純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { useScrollLock } from "../lib/scroll";
import { aliasSourceEntries } from "../lib/tx";
import { BackButton } from "../shared/BackButton";
import { type CommunityAliases } from "../types";
import { ActionProgressBar, StopLabel, fillProgressBeforeToast, phaseOf, type CompletingKind } from "./ActionProgress";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

/** 查詢別名表單值（新增社區與編輯別名共用）：內政部一欄、
 *  自訂來源多列（來源代稱＋該來源上的名稱）、其他別名一欄
 *  多個（逗號或頓號分隔），全部選填。來源代稱是通用鍵
 *  （英文字母開頭、英數字與 - _、最長 20 字），不寫死
 *  特定來源；出廠畫面不預填任何代稱。 */
export interface AliasCustomRow {
  key: string;
  value: string;
}

export interface AliasFormValues {
  moiAlias: string;
  customRows: AliasCustomRow[];
  otherAliases: string;
}

export const emptyAliasForm: AliasFormValues = {
  moiAlias: "",
  customRows: [],
  otherAliases: "",
};

export function aliasFormOf(aliases?: CommunityAliases): AliasFormValues {
  if (!aliases) return { ...emptyAliasForm, customRows: [] };
  const other =
    typeof aliases.other === "string"
      ? aliases.other
      : (aliases.other ?? []).join("、");
  return {
    moiAlias: aliases.moi ?? "",
    customRows: aliasSourceEntries(aliases)
      .filter(([key]) => key !== "moi")
      .map(([key, value]) => ({ key, value })),
    otherAliases: other,
  };
}

export const ALIAS_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;

/** 表單驗證：自訂來源代稱格式、不可重複、不可用保留鍵；
 *  有填別名沒填代稱也擋下。回傳錯誤訊息，null＝通過。 */
export function aliasFormError(v: AliasFormValues): string | null {
  const seen = new Set<string>();
  for (const row of v.customRows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (!key && !value) continue;
    if (!key) return "自訂來源別名要先填來源代稱。";
    if (!ALIAS_KEY_PATTERN.test(key))
      return `來源代稱「${key}」格式不對：英文字母開頭，只能用英數字、- 與 _，最長 20 字。`;
    if (key === "moi" || key === "other" || key === "others")
      return `來源代稱「${key}」是保留字，請換一個代稱。`;
    if (seen.has(key)) return `來源代稱「${key}」重複，請合併成一列。`;
    seen.add(key);
  }
  return null;
}

/** 表單值轉送出物件；全空回 undefined（新增時不帶欄位）。 */
export function aliasPayload(v: AliasFormValues) {
  const payload: Record<string, string | undefined> = {
    moi: v.moiAlias.trim() || undefined,
    other: v.otherAliases.trim() || undefined,
  };
  for (const row of v.customRows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (key && value) payload[key] = value;
  }
  return Object.values(payload).some(Boolean) ? payload : undefined;
}

export function AliasFields({
  values,
  onChange,
}: {
  values: AliasFormValues;
  onChange: (patch: Partial<AliasFormValues>) => void;
}) {
  const inputClass =
    "mt-1 h-11 w-full rounded-xl bg-[var(--surface2)] px-3 text-sm outline-none";
  const setRow = (index: number, patch: Partial<AliasCustomRow>) =>
    onChange({
      customRows: values.customRows.map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    });
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-bold">查詢別名（可留空）</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
          各來源名稱不一致時填，查證時優先用該來源別名查詢；不填就用社區名稱查。搜尋社區時全部別名都能找到。
        </p>
      </div>
      <label className="block">
        <span className="text-sm font-medium">內政部查詢別名</span>
        <input
          aria-label="內政部查詢別名"
          value={values.moiAlias}
          maxLength={60}
          onChange={(e) => onChange({ moiAlias: e.target.value })}
          placeholder="內政部建案名稱（可留空）"
          className={inputClass}
        />
      </label>
      {values.customRows.map((row, index) => (
        <div key={index} className="space-y-2 rounded-xl bg-[var(--surface2)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">自訂來源別名 {index + 1}</span>
            <button
              type="button"
              aria-label={`移除自訂來源別名 ${index + 1}`}
              onClick={() =>
                onChange({
                  customRows: values.customRows.filter((_, i) => i !== index),
                })
              }
              className="pressable shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
            >
              移除
            </button>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-[var(--dim)]">來源代稱</span>
            <input
              aria-label={`自訂來源別名 ${index + 1} 來源代稱`}
              value={row.key}
              maxLength={20}
              onChange={(e) => setRow(index, { key: e.target.value })}
              placeholder="英文字母開頭的代稱"
              className={inputClass.replace("bg-[var(--surface2)]", "bg-[var(--surface)]")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[var(--dim)]">該來源上的名稱</span>
            <input
              aria-label={`自訂來源別名 ${index + 1} 名稱`}
              value={row.value}
              maxLength={60}
              onChange={(e) => setRow(index, { value: e.target.value })}
              placeholder="該來源上的社區名稱（可留空）"
              className={inputClass.replace("bg-[var(--surface2)]", "bg-[var(--surface)]")}
            />
          </label>
        </div>
      ))}
      <button
        type="button"
        aria-label="新增自訂來源別名"
        onClick={() =>
          onChange({ customRows: [...values.customRows, { key: "", value: "" }] })
        }
        className="pressable h-11 w-full rounded-xl border border-dashed border-[var(--border)] text-sm font-semibold text-[var(--accent)]"
      >
        ＋ 新增自訂來源別名
      </button>
      <label className="block">
        <span className="text-sm font-medium">其他別名</span>
        <input
          aria-label="其他別名"
          value={values.otherAliases}
          maxLength={500}
          onChange={(e) => onChange({ otherAliases: e.target.value })}
          placeholder="多個以逗號或頓號分隔（可留空）"
          className={inputClass}
        />
      </label>
    </div>
  );
}

/** 已匯入社區補填／修改別名（社區頁基本資料右上「編輯別名」）：
 *  存檔後搜尋與下次更新查證即生效；全部清空即移除別名。別名與
 *  其他社區同名只提示不擋下，提示留在表單裡看完再關。儲存中
 *  可停止：停止後若已送出成功，自動把原別名寫回還原。 */
export function EditAliasesSheet({
  slug,
  projectName,
  aliases,
  onClose,
  toast,
}: {
  slug: string;
  projectName: string;
  aliases?: CommunityAliases;
  onClose: () => void;
  toast: (kind: "success" | "error" | "stopped", text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<AliasFormValues>(() =>
    aliasFormOf(aliases),
  );
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [completing, setCompleting] = useState<CompletingKind>(null);
  const [stopping, setStopping] = useState(false);
  const cancelledRef = useRef(false);
  const originalRef = useRef(aliasFormOf(aliases));
  /* 捲動隔離（v1.29.4）：sheet 開著鎖背景、表單自捲。 */
  useScrollLock(true);
  const save = useMutation({
    mutationFn: async () =>
      await api.updateAliases({
        slug,
        aliases: aliasPayload(values) ?? {},
      }),
    onSuccess: async (r) => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        if (r.ok) {
          try {
            await api.updateAliases({
              slug,
              aliases: aliasPayload(originalRef.current) ?? {},
            });
            await queryClient.invalidateQueries({ queryKey: ["home"] });
            await queryClient.invalidateQueries({
              queryKey: ["project", slug],
            });
          } catch {
            toast("error", "別名已儲存且無法還原，請重新編輯");
          }
        }
        setStopping(false);
        return;
      }
      if (!r.ok) {
        await fillProgressBeforeToast(setCompleting, "error");
        setError(r.error ?? "別名儲存失敗，請檢查後再試。");
        toast("error", r.error ?? "別名儲存失敗");
        setCompleting(null);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["home"] });
      await queryClient.invalidateQueries({ queryKey: ["project", slug] });
      await fillProgressBeforeToast(setCompleting, "success");
      setCompleting(null);
      if (r.warnings.length > 0) {
        setWarnings(r.warnings);
        setSaved(true);
        toast("success", "別名已儲存，請看下方提醒");
        return;
      }
      toast("success", `「${projectName}」別名已儲存，搜尋與下次查證即生效`);
      onClose();
    },
    onError: async () => {
      if (cancelledRef.current) {
        cancelledRef.current = false;
        setStopping(false);
        return;
      }
      await fillProgressBeforeToast(setCompleting, "error");
      setError("別名儲存失敗，請稍後再試。");
      toast("error", "別名儲存失敗，請稍後再試");
      setCompleting(null);
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const submit = () => {
    if (save.isPending) return;
    const aliasError = aliasFormError(values);
    if (aliasError) {
      setError(aliasError);
      return;
    }
    setError("");
    setWarnings([]);
    setSaved(false);
    cancelledRef.current = false;
    setStopping(false);
    save.mutate();
  };
  const stopSave = () => {
    if (!save.isPending || stopping) return;
    cancelledRef.current = true;
    setStopping(true);
    toast("stopped", "已停止儲存，保留原別名");
  };
  return (
    <div className="fixed inset-0 z-[85]">
      <div className="absolute inset-0 touch-none bg-black/30" aria-hidden onClick={onClose} />
      <div
        role="dialog"
        aria-label="編輯別名"
        className="sheet-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[var(--bg)] shadow-2xl"
      >
        <div className="glass sticky top-0 z-10 flex items-center gap-3 px-4 pb-3 pt-safe-offset-3">
          <BackButton onClick={onClose} />
          <h2 className="text-lg font-bold">編輯別名</h2>
        </div>
        <div data-floating-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe-offset-8 pt-4">
          <div className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed text-[var(--dim)]">
            <p>
              「{projectName}」在各來源名稱不一致時，在這裡補填查詢別名。
            </p>
            <p className="mt-1">
              存檔後搜尋與下次更新查證即生效；全部清空即移除別名。
            </p>
          </div>
          <div className="mt-4 rounded-2xl bg-[var(--surface)] p-4">
            <AliasFields
              values={values}
              onChange={(patch) => {
                setValues({ ...values, ...patch });
                setSaved(false);
              }}
            />
            {warnings.length > 0 && (
              <div
                role="alert"
                className="mt-3 rounded-xl px-3.5 py-3 text-sm font-medium leading-relaxed"
                style={{ background: "var(--orange-bg)", color: "var(--orange)" }}
              >
                {warnings.map((w) => (
                  <p key={w}>提醒：{w}。</p>
                ))}
              </div>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-[var(--red)]">
                {error}
              </p>
            )}
          </div>
          {/* 取消與儲存左右同一排各半寬（v1.12.38 使用者指定
              主要動作放右側）：取消白鈕在左、儲存別名藍鈕在右，
              同高對齊。 */}
          <div className="mt-4 flex gap-2">
          <button
            type="button"
            aria-label="取消編輯別名"
            onClick={() => {
              if (save.isPending) stopSave();
              onClose();
            }}
            className="pressable h-12 flex-1 rounded-full bg-[var(--surface)] text-sm font-medium"
          >
            取消
          </button>
          <button
            type="button"
            aria-label={
              stopping
                ? "停止中"
                : save.isPending
                  ? "停止儲存別名"
                  : saved
                    ? "完成編輯別名"
                    : "儲存別名"
            }
            aria-busy={save.isPending}
            disabled={stopping}
            onClick={
              save.isPending ? stopSave : saved ? onClose : submit
            }
            className="pressable relative h-12 flex-1 overflow-hidden rounded-full bg-[var(--accent)] text-sm font-semibold text-white disabled:opacity-80"
          >
            {stopping ? (
              <StopLabel label="停止中…" faded />
            ) : completing === "success" ? (
              "儲存完成"
            ) : completing === "error" ? (
              "儲存失敗"
            ) : save.isPending ? (
              <StopLabel label="停止儲存" />
            ) : saved ? (
              "完成"
            ) : (
              "儲存別名"
            )}
            <ActionProgressBar
              phase={phaseOf(save.isPending, completing, false, stopping)}
            />
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}

