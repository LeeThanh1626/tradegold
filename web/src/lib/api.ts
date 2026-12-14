export type Side = "buy" | "sell"

export interface Account {
  login: number
  name: string
  server: string
  currency: string
  leverage: number
  balance: number
  equity: number
  profit: number
  margin: number
  margin_free: number
  margin_level: number
  is_demo: boolean
}

export interface Tick {
  symbol: string
  bid: number
  ask: number
  time: number
  spread: number
  digits: number
  volume_min: number
  volume_max: number
  volume_step: number
}

export interface Position {
  ticket: number
  side: Side
  volume: number
  price_open: number
  price_current: number
  sl: number
  tp: number
  profit: number
  swap: number
  time: number
  magic: number
  comment: string
}

export interface Deal {
  ticket: number
  position: number
  time: number
  side: Side
  volume: number
  price: number
  profit: number
  magic: number
  comment: string
}

export interface BotSettings {
  timeframe: string
  volume: number
  atr_period: number
  sl_atr: number
  tp_atr: number
  max_positions: number
  max_daily_loss_pct: number
  ignore_daily_loss: boolean
  ai_min_atr: number
  signal: BotSignal
  confirm: BotConfirm
  confirm_min_atr: number
}

export type BotSignal = "kronos" | "rules" // nguồn tín hiệu: Kronos, hoặc luật nhiều khung
export const BOT_SIGNALS: BotSignal[] = ["kronos", "rules"]
export type BotConfirm = "bolt" | "chronos2" | "both" | "either" // AI xác nhận
export const BOT_CONFIRMS: BotConfirm[] = ["bolt", "chronos2", "both", "either"]

export interface BotPlan {
  atr: number
  sl_distance: number
  tp_distance: number
  sl_money: number
  tp_money: number
  sl_pct: number
  margin: number
  margin_free: number
  currency: string
}

export interface BotStatus {
  running: boolean
  symbol: string | null // mã bot đang giao dịch (mã của tab bấm bật bot), null khi tắt
  last_signal: Side | null
  last_bar_time: number | null
  warning: string | null
  settings: BotSettings
}

export interface Overview {
  connected: boolean
  need_login: boolean
  error: string | null
  saved?: { login: number | null; server: string }
  account?: Account
  tick?: Tick
  positions?: Position[]
  bot: BotStatus
  magic: number
}

export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface CandlesResponse {
  candles: Candle[]
}

export interface LogEntry {
  time: number
  level: "info" | "warn" | "error" | "trade"
  msg: string
}

export type Dir = "bull" | "bear"
export interface Analysis {
  swings: { time: number; price: number; type: "high" | "low"; label: string }[]
  fvg: { time: number; top: number; bottom: number; dir: Dir }[]
  structure: { time: number; end: number | null; price: number; kind: "BOS" | "CHoCH"; dir: Dir }[]
  ob: { time: number; top: number; bottom: number; dir: Dir; strength: number }[]
  liquidity: { time: number; end: number | null; price: number; dir: Dir }[]
  trend: Dir | null
}

/** Luật nhiều khung: hai khung hướng chính và khung vùng OB/FVG (chọn theo mã), M5 vào lệnh. */
export type MtfKey = "trend" | "zone" | "m5" | "ema" | "rsi"
export type MtfTrend = "H4H1" | "H1" | "M30M15"
export const MTF_TRENDS: MtfTrend[] = ["H4H1", "H1", "M30M15"]
export type MtfZone = "off" | MtfTrend // khung lấy vùng OB/FVG; off = không cần về vùng
export const MTF_ZONES: MtfZone[] = ["off", "M30M15", "H4H1"]
export interface MtfSettings {
  trend: MtfTrend
  zone: MtfZone
}
export interface MtfSide {
  ok: boolean
  rules: { key: MtfKey; ok: boolean; tf?: string; detail?: string }[]
}
export interface Mtf {
  settings: MtfSettings
  buy: MtfSide
  sell: MtfSide
}
/** Kết quả thử 6 cách kết hợp hướng chính + vùng trên nến M5 cũ (không có AI), lãi/lỗ tính cho 0.01 lot. */
export interface MtfTuneResult {
  symbol: string
  bars: number
  from: number
  to: number
  currency: string
  min_trades: number
  best: MtfSettings | null
  combos: (MtfSettings & {
    trades: number
    tp: number
    tp_rate: number | null
    profit_factor: number | null
    total: number
    max_drawdown: number
  })[]
}
export interface MtfTuneStatus {
  running: boolean
  done: number
  total: number
  result: MtfTuneResult | null
  error: string | null
}

export interface ForecastCandle {
  time: number
  open: number
  high: number
  low: number
  close: number
  band_low: number
  band_high: number
}

export interface ForecastPoint {
  time: number
  close: number
  band_low: number
  band_high: number
}

export type AiModel = "kronos" | "chronos"
export const AI_MODELS: AiModel[] = ["kronos", "chronos"]
/** Màu riêng của từng AI (r,g,b): dùng cho nhãn, đường, vùng dao động và chấm màu trong menu / bảng điểm. */
/** Các AI chỉ có trong bảng So sánh AI, không vẽ trên biểu đồ. */
export type ScoreModel = AiModel | "kronos_small" | "chronos2"
export const AI_COLOR: Record<ScoreModel, string> = {
  kronos: "232,177,58",
  kronos_small: "249,115,22",
  chronos: "56,189,248",
  chronos2: "167,139,250",
}
export const AI_NAME: Record<ScoreModel, string> = {
  kronos: "Kronos",
  kronos_small: "Kronos-small",
  chronos: "Chronos-Bolt",
  chronos2: "Chronos-2",
}

export interface ScoreRow {
  mae: number
  dir_acc: number | null
  vs_naive: number | null
}

export interface AiScore {
  symbol: string
  tf: string
  horizon: number
  points: number
  from: number
  to: number
  models: Record<ScoreModel | "naive", ScoreRow>
}

export interface BacktestTrade {
  time: number
  close_time: number
  side: Side
  entry: number
  exit: number
  why: "sl" | "tp" | "reverse" | "end"
  profit: number
}

export interface BacktestSummary {
  trades: number
  wins: number
  total: number
  avg: number
  profit_factor: number | null
  max_drawdown: number
}

export interface BacktestResult extends BacktestSummary {
  symbol: string
  tf: string
  volume: number
  currency: string
  spread: number
  bars: number
  from: number
  to: number
  signals: { kronos: number; both: number; ta: number }
  no_filter: BacktestSummary // cùng đoạn nến nhưng bỏ bộ lọc kỹ thuật (chỉ cần hai AI cùng hướng)
  list: BacktestTrade[]
}

export interface BacktestStatus {
  running: boolean
  done: number
  total: number
  result: BacktestResult | null
  error: string | null
}

export const TF_SECONDS: Record<string, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
}
export const TIMEFRAMES = Object.keys(TF_SECONDS)

// Mỗi tab trình duyệt xem/giao dịch một mã riêng: lưu trong sessionStorage (riêng từng tab, F5 vẫn giữ)
// và gửi kèm ?symbol= trong mọi yêu cầu. null = tab mới, dùng mã mặc định của server.
const SYMBOL_KEY = "gd:symbol"
export const SYMBOL_EVENT = "gd:symbol"
let currentSymbol: string | null = (() => {
  try {
    return sessionStorage.getItem(SYMBOL_KEY)
  } catch {
    return null
  }
})()

export const tabSymbol = () => currentSymbol

/** notify=false: chỉ ghi nhớ mã đang xem (không cần kết nối lại). */
export function setTabSymbol(symbol: string, notify = true) {
  currentSymbol = symbol
  try {
    sessionStorage.setItem(SYMBOL_KEY, symbol)
  } catch {
    // trình duyệt chặn lưu trữ: vẫn đổi được trong phiên này
  }
  if (notify) window.dispatchEvent(new Event(SYMBOL_EVENT))
}

export function withSymbol(path: string) {
  return currentSymbol ? `${path}${path.includes("?") ? "&" : "?"}symbol=${encodeURIComponent(currentSymbol)}` : path
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(withSymbol(path), { headers: { "Content-Type": "application/json" }, ...init })
  } catch {
    throw new Error("Không kết nối được server Python (đã chạy run.bat chưa?)")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `Lỗi ${res.status}`)
  }
  return data as T
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) })

export interface UpdateStatus {
  current: string
  latest: string | null
  available: boolean
  notes: string // ghi chú phát hành (markdown) của bản mới nhất trên GitHub
  url: string
  can_install: boolean // chỉ bản cài .exe mới tự cài được; chạy bằng run.bat thì mở trang GitHub
  install: { state: "idle" | "downloading" | "installing" | "error"; progress: number; error: string | null }
}

export const api = {
  candles: (tf: string, count = 400) => request<CandlesResponse>(`/api/candles?tf=${tf}&count=${count}`),
  analysis: (tf: string) => request<Analysis>(`/api/analysis?tf=${tf}`),
  mtf: () => request<Mtf>("/api/mtf"),
  mtfTune: () => request<MtfTuneStatus>("/api/mtf/tune"),
  mtfTuneStart: () => post<MtfTuneStatus>("/api/mtf/tune"),
  mtfTuneStop: () => post<MtfTuneStatus>("/api/mtf/tune/stop"),
  mtfSettings: (body: MtfSettings) => request<Mtf>("/api/mtf", { method: "PUT", body: JSON.stringify(body) }),
  forecast: (tf: string) => request<{ candles: ForecastCandle[] }>(`/api/forecast?tf=${tf}&bars=30&live=true`),
  forecastLine: (tf: string) => request<{ line: ForecastPoint[] }>(`/api/forecast?tf=${tf}&bars=30&model=chronos`),
  aiScore: (tf: string) => request<AiScore>(`/api/forecast/score?tf=${tf}`),
  backtest: () => request<BacktestStatus>("/api/backtest"),
  backtestStart: (body: { tf: string; volume: number; bars: number }) => post<BacktestStatus>("/api/backtest", body),
  backtestStop: () => post<BacktestStatus>("/api/backtest/stop"),
  symbols: (q: string) =>
    request<{ current: string; symbols: { name: string; desc: string }[] }>(`/api/symbols?q=${encodeURIComponent(q)}`),
  setSymbol: (symbol: string) =>
    request<{ symbol: string }>("/api/symbol", { method: "PUT", body: JSON.stringify({ symbol }) }),
  history: (days: number) => request<Deal[]>(`/api/history?days=${days}`),
  logs: () => request<LogEntry[]>("/api/bot/logs"),
  order: (body: { side: Side; volume: number; sl: number; tp: number }) =>
    post<{ order: number; price: number; volume: number }>("/api/order", body),
  close: (ticket: number) => post<{ price: number }>(`/api/positions/${ticket}/close`),
  closeAll: () => post<{ closed: number[]; errors: string[] }>("/api/positions/close-all"),
  login: (body: { login: number; password: string; server: string; remember: boolean }) =>
    post<Account>("/api/login", body),
  logout: () => post<{ ok: boolean }>("/api/logout"),
  botStart: () => post<BotStatus>("/api/bot/start"),
  botStop: () => post<BotStatus>("/api/bot/stop"),
  botSettings: (body: {
    timeframe: string
    volume: number
    max_daily_loss_pct: number
    ignore_daily_loss: boolean
    signal: BotSignal
    confirm: BotConfirm
    confirm_min_atr: number
    sl_atr: number
    tp_atr: number
  }) => request<BotStatus>("/api/bot/settings", { method: "PUT", body: JSON.stringify(body) }),
  botPlan: (tf: string, volume: number, sl: number, tp: number) =>
    request<BotPlan>(`/api/bot/plan?tf=${tf}&volume=${volume}&sl_atr=${sl}&tp_atr=${tp}`),
  update: () => request<UpdateStatus>("/api/update"),
  updateInstall: () => post<UpdateStatus["install"]>("/api/update/install"),
}
