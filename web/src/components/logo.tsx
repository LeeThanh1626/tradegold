import { cn } from "@/lib/utils"

/** Logo Gold Desk: thỏi vàng khắc 3 cây nến đi lên. Cùng hình với public/favicon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="64" height="64" rx="15" fill="#16130c" />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="14.25"
        fill="none"
        stroke="#f3c75a"
        strokeOpacity=".16"
        strokeWidth="1.5"
      />
      <path d="M21 19h22l5 9H16z" fill="#f7d77a" />
      <path d="M16 28h32l6 18H10z" fill="#e2a52c" />
      <path d="M10 46h44l-1.4 3.5H11.4z" fill="#a8741a" />
      <g fill="#16130c">
        <rect x="21" y="36.5" width="5" height="6.5" rx=".8" />
        <rect x="22.75" y="34" width="1.5" height="11" rx=".75" />
        <rect x="29.5" y="33" width="5" height="8" rx=".8" />
        <rect x="31.25" y="30.5" width="1.5" height="13" rx=".75" />
        <rect x="38" y="30.5" width="5" height="7.5" rx=".8" />
        <rect x="39.75" y="29" width="1.5" height="11.5" rx=".75" />
      </g>
    </svg>
  )
}
