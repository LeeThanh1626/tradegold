import { XIcon } from "lucide-react"
import { memo, useEffect, useRef, useState } from "react"

import { createRobot, ROBOT_SIZE } from "@/components/ai-robot"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { usePoll } from "@/hooks/use-poll"
import { api, type BotStatus, type LogEntry } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const MARGIN = 12 // px, khoảng cách tối thiểu tới mép màn hình
const SPEED = 130 // px/giây
const SPOT = 100 // px, bán kính vệt sáng đèn rọi trên biểu đồ
const OPEN_KEY = "gd:ai-open" // nhớ khung chat đang mở hay đóng sau F5

// Terminal luôn nền tối (kể cả giao diện sáng) nên dùng màu riêng, không theo theme
const LEVEL_COLOR: Record<LogEntry["level"], string> = {
  info: "text-zinc-400",
  trade: "text-amber-300",
  warn: "text-orange-400",
  error: "text-rose-400",
}

/** Mặt robot phẳng: ảnh đại diện trong khung chat, và thay cho robot 3D trên máy không có WebGL. */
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

/** Robot AI 3D bay quanh màn hình; bấm vào mở khung chat hiện "terminal" nhật ký AI đang làm gì. */
export const AiTerminal = memo(function AiTerminal({ bot }: { bot: BotStatus }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === "1"
    } catch {
      return false
    }
  })
  // máy không có WebGL: dùng mặt phẳng đứng ở góc phải dưới
  const [flat] = useState(() => !document.createElement("canvas").getContext("webgl2"))
  const { data } = usePoll(api.logs, 2000)
  const button = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const beam = useRef<SVGSVGElement>(null) // chùm sáng + vệt sáng của đèn rọi
  const screen = useRef<HTMLDivElement>(null)
  const live = useRef({ open, active: bot.running }) // cho vòng lặp vẽ đọc giá trị mới nhất
  useEffect(() => {
    live.current = { open, active: bot.running }
  }, [open, bot.running])

  // Bay tới một điểm ngẫu nhiên, nghỉ vài giây rồi bay tiếp. Đứng yên khi chuột lại gần (cho dễ bấm),
  // khi khung chat đang mở, và khi máy đặt "giảm chuyển động".
  useEffect(() => {
    if (flat) return
    const el = button.current!
    const robot = createRobot(canvas.current!)
    const svg = beam.current!
    const [grad, cone, spot] = ["linearGradient", "polygon", "circle"].map((tag) => svg.querySelector(tag)!)
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    const maxX = () => innerWidth - ROBOT_SIZE - MARGIN
    const maxY = () => innerHeight - ROBOT_SIZE - MARGIN
    let x = maxX()
    let y = maxY()
    let target = { x, y }
    let vx = 0
    let vy = 0
    let restUntil = 0
    let last = performance.now()
    let frame = 0
    const mouse = { x: -999, y: -999 }
    const onMove = (e: PointerEvent) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
    }
    window.addEventListener("pointermove", onMove)

    const tick = (now: number) => {
      const dt = Math.min(now - last, 50) / 1000
      last = now
      const near = Math.hypot(mouse.x - x - ROBOT_SIZE / 2, mouse.y - y - ROBOT_SIZE / 2) < 110
      if (live.current.open || near || still) {
        target = { x, y }
      } else if (Math.hypot(target.x - x, target.y - y) < 4) {
        if (!restUntil) restUntil = now + 1500 + Math.random() * 2500
        else if (now > restUntil) {
          target = { x: MARGIN + Math.random() * (maxX() - MARGIN), y: MARGIN + Math.random() * (maxY() - MARGIN) }
          restUntil = 0
        }
      }
      const dx = target.x - x
      const dy = target.y - y
      const dist = Math.hypot(dx, dy)
      const speed = Math.min(SPEED, dist * 2.5) // chậm dần khi gần tới nơi
      const ease = Math.min(1, dt * 3) // đổi hướng mượt, không giật
      vx += ((dist ? (dx / dist) * speed : 0) - vx) * ease
      vy += ((dist ? (dy / dist) * speed : 0) - vy) * ease
      x = Math.min(Math.max(x + vx * dt, MARGIN), maxX()) // thu nhỏ cửa sổ thì robot vẫn nằm trong màn hình
      y = Math.min(Math.max(y + vy * dt, MARGIN), maxY())
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`

      // Đèn rọi vào biểu đồ: chùm sáng từ mặt robot tới một vệt tròn quét chậm quanh vùng nến mới nhất;
      // robot quay mặt về đúng vệt sáng đó
      const chart = document.querySelector("[data-ai-focus]")?.getBoundingClientRect()
      const t = now / 1000
      const sx = x + ROBOT_SIZE / 2
      const sy = y + ROBOT_SIZE * 0.4
      const tx = chart ? chart.left + chart.width * (0.62 + 0.26 * Math.sin(t * 0.45)) : 0
      const ty = chart ? chart.top + chart.height * (0.42 + 0.2 * Math.sin(t * 0.8)) : 0
      const len = Math.hypot(tx - sx, ty - sy)
      // tắt đèn khi biểu đồ không nằm trong màn hình hoặc robot đang ở ngay trên vệt sáng
      const lit = !!chart && chart.width > 0 && chart.bottom > 0 && chart.top < innerHeight && len > SPOT
      svg.style.opacity = lit ? (live.current.active ? "1" : "0.6") : "0"
      if (lit) {
        const nx = (-(ty - sy) / len) * SPOT * 0.8 // vuông góc với chùm sáng; đầu xa hẹp hơn vệt tròn một chút
        const ny = ((tx - sx) / len) * SPOT * 0.8
        cone.setAttribute(
          "points",
          `${sx + nx * 0.06},${sy + ny * 0.06} ${tx + nx},${ty + ny} ${tx - nx},${ty - ny} ${sx - nx * 0.06},${sy - ny * 0.06}`,
        )
        grad.setAttribute("x1", `${sx}`)
        grad.setAttribute("y1", `${sy}`)
        grad.setAttribute("x2", `${tx}`)
        grad.setAttribute("y2", `${ty}`)
        spot.setAttribute("cx", `${tx}`)
        spot.setAttribute("cy", `${ty}`)
      }
      const unit = (v: number) => Math.max(-1, Math.min(1, v / 350))
      const look = lit ? { x: unit(tx - sx), y: unit(ty - sy) } : null
      robot.render(t, vx / SPEED, vy / SPEED, look, live.current.active)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", onMove)
      robot.dispose()
    }
  }, [flat])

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
      {!flat && (
        <svg
          ref={beam}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-30 size-full opacity-0 transition-opacity duration-700"
        >
          <defs>
            <linearGradient id="gd-beam" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#f7d77a" stopOpacity="0.3" />
              <stop offset="0.8" stopColor="#f7d77a" stopOpacity="0.07" />
              <stop offset="1" stopColor="#f7d77a" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="gd-spot">
              <stop offset="0" stopColor="#f7d77a" stopOpacity="0.22" />
              <stop offset="0.6" stopColor="#f7d77a" stopOpacity="0.1" />
              <stop offset="1" stopColor="#f7d77a" stopOpacity="0" />
            </radialGradient>
          </defs>
          <polygon fill="url(#gd-beam)" />
          <circle r={SPOT} fill="url(#gd-spot)" />
        </svg>
      )}
      <PopoverTrigger asChild>
        <button
          ref={button}
          aria-label={t("ai.open")}
          style={{ width: ROBOT_SIZE, height: ROBOT_SIZE }}
          className={cn(
            "fixed top-0 left-0 z-40 grid place-items-center rounded-full outline-none will-change-transform focus-visible:ring-3 focus-visible:ring-primary/50",
            flat &&
              "top-auto right-5 bottom-5 left-auto size-14! animate-[gd-float_3.2s_ease-in-out_infinite] border border-primary/40 bg-[#16130c] shadow-lg shadow-primary/20 motion-reduce:animate-none",
          )}
        >
          {flat ? <AiFace active={bot.running} /> : <canvas ref={canvas} className="size-full" />}
          {unread && <span className="absolute top-3 right-3 size-3 rounded-full border-2 border-background bg-up" />}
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
