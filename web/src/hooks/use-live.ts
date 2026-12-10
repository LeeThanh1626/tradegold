import { useEffect, useState } from "react"

import { SYMBOL_EVENT, setTabSymbol, tabSymbol, withSymbol, type Overview, type Tick } from "@/lib/api"

export type LiveStatus = "connecting" | "live" | "offline"

type TickListener = (tick: Tick | undefined) => void
const tickListeners = new Set<TickListener>()

/** Nhận từng tick ngay khi tới, không qua state của React: biểu đồ cập nhật nến mà không phải render lại. */
export function onTick(fn: TickListener) {
  tickListeners.add(fn)
  return () => {
    tickListeners.delete(fn)
  }
}

/** Giữ lại object cũ ở những nhánh có nội dung không đổi, để React.memo bỏ qua phần giao diện không cần vẽ lại. */
function share<T>(prev: T, next: T): T {
  if (typeof prev !== "object" || typeof next !== "object" || !prev || !next) return next
  if (Array.isArray(prev) !== Array.isArray(next)) return next
  const old = prev as Record<string, unknown>
  const out = (Array.isArray(next) ? [] : {}) as Record<string, unknown>
  let same = Object.keys(old).length === Object.keys(next).length
  for (const [key, value] of Object.entries(next)) {
    out[key] = share(old[key], value)
    if (out[key] !== old[key]) same = false
  }
  return same ? prev : (out as T)
}

/** Nhận overview realtime qua WebSocket, tự kết nối lại khi rớt mạng. */
export function useLiveOverview() {
  const [data, setData] = useState<Overview>()
  const [status, setStatus] = useState<LiveStatus>("connecting")

  useEffect(() => {
    let ws: WebSocket
    let retry: ReturnType<typeof setTimeout>
    let disposed = false

    const connect = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws"
      ws = new WebSocket(`${proto}://${location.host}${withSymbol("/ws")}`)
      ws.onopen = () => setStatus("live")
      ws.onmessage = (e) => {
        const ov = JSON.parse(e.data) as Overview
        // Tab mới chưa chọn mã: giữ mã mặc định lúc mở, để tab khác đổi mã mặc định thì tab này không nhảy theo
        if (!tabSymbol() && ov.tick) setTabSymbol(ov.tick.symbol, false)
        setData((prev) => share(prev, ov))
        tickListeners.forEach((fn) => fn(ov.tick))
      }
      ws.onclose = () => {
        if (disposed) return
        setStatus("offline")
        retry = setTimeout(connect, 1000)
      }
    }
    connect()
    // Tab đổi mã: kết nối lại ngay với mã mới
    const reconnect = () => {
      ws.onclose = null
      ws.close()
      connect()
    }
    window.addEventListener(SYMBOL_EVENT, reconnect)

    return () => {
      window.removeEventListener(SYMBOL_EVENT, reconnect)
      disposed = true
      clearTimeout(retry)
      ws.close()
    }
  }, [])

  return { data, status }
}
