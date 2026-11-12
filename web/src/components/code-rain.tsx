import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

const FONT = 14 // px, cỡ chữ = bề rộng một cột
const STEP = 70 // ms giữa hai lần vẽ (~14 hình/giây: đủ mượt, gần như không tốn CPU)

/** Hai dải mã số 0/1 rơi ở mép trái và mép phải màn hình kiểu "hacker". Chỉ để trang trí: nằm sau nội dung,
 *  không bắt chuột, ẩn trên màn hình hẹp và đứng yên khi máy đặt "giảm chuyển động". */
export function CodeRain() {
  const left = useRef<HTMLCanvasElement>(null)
  const right = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    // drops[i]: dòng mà đầu vệt của cột i đang rơi tới
    const strips = [left.current!, right.current!].map((canvas) => ({
      canvas,
      ctx: canvas.getContext("2d")!,
      drops: [] as number[],
    }))
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick) // trình duyệt tự ngừng gọi khi tab bị ẩn
      if (now - last < STEP) return
      last = now
      for (const s of strips) {
        const { canvas, ctx } = s
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        if (!w) continue // màn hình hẹp: dải đang ẩn
        const dpr = devicePixelRatio
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr) // đổi kích thước là xoá sạch khung vẽ và đặt lại tỉ lệ
          canvas.height = Math.round(h * dpr)
          ctx.scale(dpr, dpr)
          s.drops = Array.from({ length: Math.ceil(w / FONT) }, () => -Math.random() * 40)
        }
        // Xoá bớt độ đậm của những gì đã vẽ để tạo vệt đuôi mờ dần, nền vẫn trong suốt (dùng được cả giao diện sáng)
        ctx.globalCompositeOperation = "destination-out"
        ctx.fillStyle = "rgba(0,0,0,0.12)"
        ctx.fillRect(0, 0, w, h)
        ctx.globalCompositeOperation = "source-over"
        ctx.font = `${FONT}px 'Geist Mono Variable', Consolas, monospace`
        ctx.fillStyle = "#10b981"
        s.drops.forEach((row, i) => {
          if (row > 0) ctx.fillText(Math.random() < 0.5 ? "0" : "1", i * FONT, row * FONT)
          // rơi quá đáy thì chờ ngẫu nhiên rồi rơi lại từ trên, để các cột lệch nhịp nhau
          s.drops[i] = row * FONT > h && Math.random() > 0.95 ? 0 : row + 1
        })
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  // Rộng tối thiểu 56px; màn hình rộng hơn khung nội dung (1696px) thì phủ hết phần lề trống
  const strip =
    "pointer-events-none fixed top-0 -z-10 hidden h-full w-[max(3.5rem,calc(50vw-792px))] opacity-80 xl:block"
  return (
    <>
      <canvas
        ref={left}
        aria-hidden
        className={cn(strip, "left-0 [mask-image:linear-gradient(to_right,black_65%,transparent)]")}
      />
      <canvas
        ref={right}
        aria-hidden
        className={cn(strip, "right-0 [mask-image:linear-gradient(to_left,black_65%,transparent)]")}
      />
    </>
  )
}
