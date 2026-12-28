import { scrollPageBy } from "../lib/scroll";
import { Toggle as SharedToggle } from "../shared/Toggle";

export function ExcludeSpecialToggle({
  excludeSpecial,
  onExcludeSpecial,
  compact = false,
}: {
  excludeSpecial: boolean;
  onExcludeSpecial: (v: boolean) => void;
  /** 成交明細版：標籤「刪除特殊交易」、靠控制組右上角；銷售表版維持完整標籤不動。 */
  compact?: boolean;
}) {
  return (
    <div
      className={compact ? "shrink-0" : "w-full"}
      onClickCapture={(e) => {
        // 切換剔除會連動基本資料內的格局分布/各棟筆數/圖例高度，瀏覽器捲動錨定
        // 補償時整頁會竄一下（明細閃動主因之一）：記下目前區塊位置，
        // 重繪後把捲動補回來，讓使用者看的區塊不動。
        const section = e.currentTarget.closest("section");
        const beforeTop = section?.getBoundingClientRect().top;
        if (section && beforeTop != null) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const delta = section.getBoundingClientRect().top - beforeTop;
              if (Math.abs(delta) > 0.5) scrollPageBy(delta);
            }),
          );
        }
      }}
    >
      <SharedToggle
        on={excludeSpecial}
        onChange={onExcludeSpecial}
        compact={compact}
        label={
          compact
            ? "刪除特殊交易"
            : "剔除透天、店面/一樓、事務所、特殊交易"
        }
      />
    </div>
  );
}
