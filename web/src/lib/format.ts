export const num = (v: number, digits = 2) =>
  v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const money = (v: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2 }).format(v)

export const signed = (v: number, digits = 2) => (v > 0 ? "+" : "") + num(v, digits)

export const pnlClass = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted-foreground")

// Thời gian MT5 là giờ server, mã hoá như UTC -> hiển thị theo UTC để khớp với terminal.
export const serverTime = (sec: number, withDate = true) =>
  new Date(sec * 1000).toLocaleString("vi-VN", {
    timeZone: "UTC",
    ...(withDate ? { day: "2-digit", month: "2-digit" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    second: withDate ? undefined : "2-digit",
  })
