import { cn } from "@/lib/utils"

/** Logo Trade Desk AI: đồng xu vàng có đường giá đi lên. Cùng hình với public/favicon.svg (vẽ bằng packaging/make_icon.py). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <circle cx="32" cy="32" r="29" fill="#b8801f" />
      <circle cx="32" cy="32" r="27" fill="#e8ad33" />
      <path
        d="M9.2 23.7A24.25 24.25 0 0 1 23.7 9.2"
        fill="none"
        stroke="#fbe39a"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="21.5" fill="#f5c95a" stroke="#c48a1f" strokeWidth="1.6" />
      <g fill="none" stroke="#3a2a0b" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20,40.5 27,33.5 32.5,37.5 43,26" />
        <polyline points="36.5,25.6 43.6,25.4 43.4,32.4" />
      </g>
    </svg>
  )
}
