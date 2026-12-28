/* App.tsx 拆分第 9 批（v1.0.15）：純搬移，不改邏輯／畫面／props。 */
import { api } from "../api";
import { type HomeData, type ProjectData } from "../types";
import { fillProgressBeforeToast, type CompletingKind, type ToastFn } from "./ActionProgress";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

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
