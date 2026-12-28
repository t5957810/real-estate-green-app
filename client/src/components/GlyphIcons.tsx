/* 自繪 SVG 圖示（v1.0.14）：UI 圖示禁用 emoji／文字字形（▾⌄✕› 等），
   一律細線 SVG，跟其他排序／chevron 圖示一致。 */
export function ChevronIcon({
  dir = "down",
  size = 12,
  className = "",
}: {
  dir?: "up" | "down" | "left" | "right";
  size?: number;
  className?: string;
}) {
  const rotate = { down: 0, up: 180, right: -90, left: 90 }[dir];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
      style={{ display: "inline-block", verticalAlign: "-0.1em", transform: `rotate(${rotate}deg)`, flexShrink: 0 }}
    >
      <path d="m5 9 7 7 7-7" />
    </svg>
  );
}

export function CloseIcon({ size = 12, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden
      className={className}
      style={{ display: "inline-block", verticalAlign: "-0.1em", flexShrink: 0 }}
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
