import { XIcon } from "lucide-react"
import { memo, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { usePoll } from "@/hooks/use-poll"
import { api, type BotStatus, type LogEntry } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const OPEN_KEY = "gd:ai-open" // nhớ khung chat đang mở hay đóng sau F5

// Terminal luôn nền tối (kể cả giao diện sáng) nên dùng màu riêng, không theo theme
const LEVEL_COLOR: Record<LogEntry["level"], string> = {
  info: "text-zinc-400",
  trade: "text-amber-300",
  warn: "text-orange-400",
  error: "text-rose-400",
}

/** Mặt robot phẳng: nút mở khung chat ở góc phải dưới và ảnh đại diện trong khung chat. */
function AiFace({ active, className }: { active: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-9", className)} aria-hidden>
      <path d="M24 11V6" stroke="#e2a52c" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="4.5" r="2.5" fill="#f7d77a" className={cn(active && "animate-pulse")} />
      <rect x="4" y="19" width="5" height="9" rx="2.5" fill="#a8741a" />
      <rect x="39" y="19" width="5" height="9" rx="2.5" fill="#a8741a" />
      <rect x="8" y="11" width="32" height="27" rx="10" fill="#16130c" stroke="#e2a52c" strokeWidth="2" />
      <g
        fill="#f7d77a"
        opacity={active ? 1 : 0.55}
        className="origin-center animate-[gd-blink_4.5s_infinite] [transform-box:fill-box] motion-reduce:animate-none"
      >
        <rect x="15.5" y="19" width="5.5" height="8" rx="2.75" />
        <rect x="27" y="19" width="5.5" height="8" rx="2.75" />
      </g>
      <path d="M19.5 31q4.5 3.5 9 0" stroke="#e2a52c" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Nút mặt robot ở góc phải dưới; bấm vào mở khung chat hiện "terminal" nhật ký AI đang làm gì. */
export const AiTerminal = memo(function AiTerminal({ bot }: { bot: BotStatus }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === "1"
    } catch {
      return false
    }
  })
  const { data } = usePoll(api.logs, 2000)
  const screen = useRef<HTMLDivElement>(null)

  // Chấm báo có dòng mới khi khung đang đóng. null = chưa tải lần đầu (dòng có sẵn không tính là mới).
  const top = data?.[0] ? `${data[0].time}|${data[0].msg}` : ""
  const [seen, setSeen] = useState<string | null>(null)
  if (data && seen === null) setSeen(top)
  const unread = !open && seen !== null && top !== seen
  const toggle = (o: boolean) => {
    setOpen(o)
    setSeen(top) // mở ra hay đóng lại đều coi như đã xem tới dòng mới nhất
    try {
      localStorage.setItem(OPEN_KEY, o ? "1" : "0")
    } catch {
      // bỏ qua nếu trình duyệt chặn lưu trữ
    }
  }

  // Dòng mới luôn nằm dưới cùng như cửa sổ chat/terminal
  useEffect(() => {
    if (open && screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [open, top])

  const s = bot.settings
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          aria-label={t("ai.open")}
          className="fixed right-5 bottom-5 z-40 grid size-14 animate-[gd-float_3.2s_ease-in-out_infinite] place-items-center rounded-full border border-primary/40 bg-[#16130c] shadow-lg shadow-primary/20 outline-none focus-visible:ring-3 focus-visible:ring-primary/50 motion-reduce:animate-none"
        >
          <AiFace active={bot.running} />
          {unread && <span className="absolute top-0 right-0 size-3 rounded-full border-2 border-background bg-up" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={4}
        collisionPadding={12}
        className="w-[min(28rem,calc(100vw-2.5rem))] overflow-hidden p-0"
        onInteractOutside={(e) => e.preventDefault()} // vẫn mở khi bấm chỗ khác trên trang, để vừa xem vừa giao dịch
      >
        <div className="flex items-center gap-2.5 border-b px-3 py-2">
          <AiFace active={bot.running} className="size-7" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-sm font-semibold">Kronos AI</div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className={cn("size-1.5 rounded-full", bot.running ? "bg-up" : "bg-muted-foreground/50")} />
              {bot.running ? t("ai.on", { tf: s.timeframe, lot: s.volume }) : t("ai.off")}
            </div>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => toggle(false)} aria-label={t("ai.close")}>
            <XIcon />
          </Button>
        </div>
        <div
          ref={screen}
          className="h-72 overflow-y-auto bg-[#0b0c10] px-3 py-2.5 font-mono text-xs leading-relaxed text-zinc-300"
        >
          <p className="text-zinc-500">
            <span className="text-primary">kronos@gold-desk</span>:~$ tail -f bot.log
          </p>
          {[...(data ?? [])].reverse().map((l, i) => (
            <p key={`${l.time}-${i}`} className="break-words">
              <span className="text-zinc-600">{new Date(l.time * 1000).toLocaleTimeString("vi-VN")}</span>{" "}
              <span className={LEVEL_COLOR[l.level]}>{l.msg}</span>
            </p>
          ))}
          <p className="text-zinc-500">
            <span className="animate-pulse text-primary">▌</span>{" "}
            {bot.running ? t("ai.waiting", { tf: s.timeframe }) : t("ai.idle")}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  )
})
