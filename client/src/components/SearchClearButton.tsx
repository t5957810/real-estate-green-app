import { CloseIcon } from "./GlyphIcons";
export function SearchClearButton({
  ariaLabel = "清除搜尋",
  onClear,
  inputRef,
}: {
  ariaLabel?: string;
  onClear: () => void;
  inputRef: { current: HTMLInputElement | null };
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onClear();
        inputRef.current?.focus({ preventScroll: true });
      }}
      className="pressable absolute right-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full"
    >
      <span
        aria-hidden
        className="flex h-[18px] w-[18px] items-center justify-center rounded-full text-[11px] font-bold leading-none text-white"
        style={{ background: "#8e8e93" }}
      >
        <CloseIcon />
      </span>
    </button>
  );
}

/** 步行時間選擇：單一分鐘數，或「全部」三種範圍同時顯示。
 *  偏好存 5／10／15 或 "all"。 */
