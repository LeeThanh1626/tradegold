import {
  dispose,
  init,
  registerLocale,
  registerOverlay,
  type Chart,
  type DeepPartial,
  type KLineData,
  type Styles,
} from "klinecharts"
import {
  ActivityIcon,
  CheckIcon,
  Loader2Icon,
  RadarIcon,
  SparklesIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { memo, useCallback, useEffect, useRef, useState } from "react"

import { DrawToolbar, type DrawTool } from "@/components/chart-tools"
import { clearForecast, drawForecast } from "@/components/forecast-layer"
import { clearAnalysis, drawAnalysis, SMC_LAYERS, type SmcLayer } from "@/components/smc-layer"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { onTick } from "@/hooks/use-live"
import { usePoll } from "@/hooks/use-poll"
import {
  AI_COLOR,
  AI_MODELS,
  AI_NAME,
  api,
  TF_SECONDS,
  TIMEFRAMES,
  type AiModel,
  type Candle,
  type Position,
} from "@/lib/api"
import { useI18n } from "@/lib/i18n"

const UP = "#10b981"
const DOWN = "#f43f5e"
const GOLD = "#e8b13a"
const FONT = "'Geist Variable', 'Segoe UI', sans-serif"
const MONO = "'Geist Mono Variable', Consolas, monospace"

const MAIN_INDICATORS = ["EMA", "MA", "BOLL", "SAR"] as const
const SUB_INDICATORS = ["VOL", "MACD", "RSI", "KDJ", "CCI", "WR"] as const
type IndicatorName = (typeof MAIN_INDICATORS)[number] | (typeof SUB_INDICATORS)[number]
const isMain = (n: string) => (MAIN_INDICATORS as readonly string[]).includes(n)
const EMA_PERIODS = [9, 21]

const toBar = (c: Candle): KLineData => ({
  timestamp: c.time * 1000,
  open: c.open,
  high: c.high,
  low: c.low,
  close: c.close,
  volume: c.volume,
})

const IND_KEY = "gd:indicators"
const DRAW_KEY = "gd:drawings"
const SMC_KEY = "gd:smc"
const FC_KEY = "gd:forecast" // bản cũ: chỉ bật/tắt Kronos
const AI_KEY = "gd:ai"

const PERIODS: Record<string, { type: "minute" | "hour" | "day"; span: number }> = {
  M1: { type: "minute", span: 1 },
  M5: { type: "minute", span: 5 },
  M15: { type: "minute", span: 15 },
  M30: { type: "minute", span: 30 },
  H1: { type: "hour", span: 1 },
  H4: { type: "hour", span: 4 },
  D1: { type: "day", span: 1 },
}

registerLocale("vi-VN", {
  time: "Thời gian: ",
  open: "Mở: ",
  high: "Cao: ",
  low: "Thấp: ",
  close: "Đóng: ",
  volume: "KL: ",
  change: "Thay đổi: ",
  turnover: "Giá trị: ",
  second: "giây",
  minute: "phút",
  hour: "giờ",
  day: "ngày",
  week: "tuần",
  month: "tháng",
  year: "năm",
})

// Đường giá mở / SL / TP của lệnh đang mở: kẻ ngang hết chiều rộng + nhãn bên trái + giá trên trục
registerOverlay<{ color: string; text: string; digits: number }>({
  name: "positionLine",
  totalStep: 2,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, bounding, overlay }) => {
    const y = coordinates[0]?.y
    if (y === undefined) return []
    const { color, text } = overlay.extendData
    return [
      {
        type: "line",
        attrs: {
          coordinates: [
            { x: 0, y },
            { x: bounding.width, y },
          ],
        },
        styles: { color, style: "dashed", dashedValue: [4, 3], size: 1 },
        ignoreEvent: true,
      },
      {
        type: "text",
        attrs: { x: 6, y, text, baseline: "middle" },
        styles: {
          color: "#ffffff",
          backgroundColor: color,
          size: 10,
          weight: 600,
          family: MONO,
          paddingLeft: 5,
          paddingRight: 5,
          paddingTop: 3,
          paddingBottom: 3,
          borderRadius: 3,
          borderSize: 0,
        },
        ignoreEvent: true,
      },
    ]
  },
  createYAxisFigures: ({ coordinates, overlay }) => {
    const y = coordinates[0]?.y
    const value = overlay.points[0]?.value
    if (y === undefined || value === undefined) return []
    const { color, digits } = overlay.extendData
    return {
      type: "text",
      attrs: { x: 0, y, text: value.toFixed(digits), align: "left", baseline: "middle" },
      styles: {
        color: "#ffffff",
        backgroundColor: color,
        size: 11,
        paddingLeft: 4,
        paddingRight: 4,
        paddingTop: 2,
        paddingBottom: 2,
        borderSize: 0,
      },
      ignoreEvent: true,
    }
  },
})

function themeStyles(dark: boolean): DeepPartial<Styles> {
  const line = dark ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.06)"
  const bar = {
    upColor: UP,
    downColor: DOWN,
    noChangeColor: "#8b8b94",
    upBorderColor: UP,
    downBorderColor: DOWN,
    noChangeBorderColor: "#8b8b94",
    upWickColor: UP,
    downWickColor: DOWN,
    noChangeWickColor: "#8b8b94",
  }
  // font mặc định của KLineChart không có trên Windows (ra chữ có chân) -> dùng font của app
  const family = FONT
  const tooltip = { title: { family }, legend: { family } }
  return {
    grid: { horizontal: { color: line }, vertical: { color: line } },
    candle: {
      bar,
      priceMark: {
        last: { upColor: UP, downColor: DOWN, text: { family: MONO } },
        high: { textFamily: MONO },
        low: { textFamily: MONO },
      },
      tooltip,
    },
    indicator: { tooltip, lastValueMark: { text: { family: MONO } } },
    xAxis: { tickText: { family: MONO } },
    yAxis: { tickText: { family: MONO } },
    crosshair: { horizontal: { text: { family: MONO } }, vertical: { text: { family: MONO } } },
    separator: { color: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)" },
    overlay: {
      line: { color: GOLD },
      point: {
        color: GOLD,
        borderColor: "rgba(232,177,58,0.35)",
        activeColor: GOLD,
        activeBorderColor: "rgba(232,177,58,0.35)",
      },
      // nhãn mức Fibonacci / nhãn trục của hình vẽ: nền vàng thay cho xanh dương mặc định
      text: { color: "#16130c", backgroundColor: GOLD, borderColor: GOLD, family: MONO },
      rectText: { color: "#16130c", backgroundColor: GOLD, borderColor: GOLD, family: MONO },
    },
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key)
    return s ? (JSON.parse(s) as T) : fallback
  } catch {
    return fallback
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // bỏ qua nếu trình duyệt chặn lưu trữ
  }
}

interface SavedDrawing {
  name: string
  points: { timestamp?: number; value?: number }[]
}

interface Props {
  symbol: string
  digits: number
  timeframe: string
  onTimeframeChange: (tf: string) => void
  positions: Position[]
  onLoaded?: () => void
}

// Những gì biểu đồ dùng từ lệnh đang mở (lãi/lỗ và giá hiện tại đổi mỗi tick thì không cần)
const linesKeyOf = (positions: Position[]) =>
  positions.map((p) => [p.ticket, p.side, p.volume, p.price_open, p.sl, p.tp].join(":")).join("|")

function PriceChartView({ symbol, digits, timeframe, onTimeframeChange, positions, onLoaded }: Props) {
  const { t, lang } = useI18n()
  const { resolvedTheme } = useTheme()
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<Chart>(null)
  const tfRef = useRef(timeframe)
  const barCallback = useRef<((bar: KLineData) => void) | null>(null)
  const syncing = useRef(false) // đang lấy nến thật từ MT5 về để đồng bộ
  const syncedAt = useRef(0)
  const drawingId = useRef<string | null>(null)
  const switching = useRef(false) // đang gỡ hình của mã cũ: không được ghi đè bản đã lưu của mã đó
  const created = useRef(new Set<string>())

  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string>()
  const [indicators, setIndicators] = useState<IndicatorName[]>(() => readJson(IND_KEY, ["EMA", "VOL"]))
  const [activeTool, setActiveTool] = useState<DrawTool | null>(null)
  const [magnet, setMagnet] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [smc, setSmc] = useState(() =>
    readJson<{ on: boolean; layers: SmcLayer[] }>(SMC_KEY, { on: false, layers: [...SMC_LAYERS] }),
  )
  const { data: analysis } = usePoll(() => (smc.on ? api.analysis(timeframe) : Promise.resolve(undefined)), 30000, [
    timeframe,
    smc.on,
    symbol,
  ])
  const [ai, setAi] = useState<Record<AiModel, boolean>>(() =>
    readJson(AI_KEY, { kronos: readJson(FC_KEY, false), chronos: false }),
  )
  const kronos = usePoll(
    () => (ai.kronos ? api.forecast(timeframe) : Promise.resolve(undefined)),
    30000,
    [timeframe, ai.kronos, symbol],
  )
  const chronos = usePoll(
    () => (ai.chronos ? api.forecastLine(timeframe) : Promise.resolve(undefined)),
    30000,
    [timeframe, ai.chronos, symbol],
  )
  const fcOn = ai.kronos || ai.chronos
  const aiState = { kronos, chronos }
  const fcLoading = AI_MODELS.some((m) => ai[m] && !aiState[m].data && !aiState[m].error)
  const fcErrors = AI_MODELS.filter((m) => ai[m] && aiState[m].error).map((m) => `${AI_NAME[m]}: ${aiState[m].error}`)

  // removedId: hình vừa bị xoá. Chart gọi onRemoved TRƯỚC khi gỡ hình khỏi danh sách nên phải tự loại nó ra.
  const saveDrawings = useCallback(
    (removedId?: string) => {
      const chart = chartRef.current
      if (!chart || switching.current) return
      const list: SavedDrawing[] = chart
        .getOverlays({ groupId: "drawings" })
        .filter((o) => o.id !== drawingId.current && o.id !== removedId)
        .map((o) => ({ name: o.name, points: o.points.map((p) => ({ timestamp: p.timestamp, value: p.value })) }))
      writeJson(`${DRAW_KEY}:${symbol}`, list)
    },
    [symbol],
  )

  // Khởi tạo chart một lần
  useEffect(() => {
    const el = container.current!
    const chart = init(el, { timezone: "UTC" })
    if (!chart) return
    chartRef.current = chart
    let retry: ReturnType<typeof setTimeout>
    chart.setDataLoader({
      getBars: async ({ type, callback }) => {
        if (type !== "init") return callback([], false)
        clearTimeout(retry)
        const tf = tfRef.current
        try {
          const r = await api.candles(tf)
          if (tf !== tfRef.current) return
          callback(r.candles.map(toBar), false)
          syncedAt.current = Date.now()
          setError(undefined)
          setLoaded(true)
        } catch (e) {
          if (tf !== tfRef.current) return
          setError((e as Error).message)
          callback([], false)
          // MT5 chưa sẵn sàng lúc mở trang hoặc vừa mất kết nối: tự tải lại sau 3 giây, không bắt người dùng F5
          retry = setTimeout(() => chart.resetData(), 3000)
        }
      },
      subscribeBar: ({ callback }) => {
        barCallback.current = callback
      },
      unsubscribeBar: () => {
        barCallback.current = null
      },
    })
    return () => {
      clearTimeout(retry)
      dispose(el)
      chartRef.current = null
      created.current.clear()
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setSymbol({ ticker: symbol, pricePrecision: digits, volumePrecision: 0 })
  }, [symbol, digits])

  useEffect(() => {
    tfRef.current = timeframe
    chartRef.current?.setPeriod(PERIODS[timeframe])
  }, [timeframe])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const dark = resolvedTheme !== "light"
    chart.setStyles(dark ? "dark" : "light")
    chart.setStyles(themeStyles(dark))
  }, [resolvedTheme])

  useEffect(() => {
    chartRef.current?.setLocale(lang === "vi" ? "vi-VN" : "en-US")
  }, [lang])

  // Tải lỗi cũng báo, để trang thôi hiện skeleton và lộ ra thông báo lỗi của biểu đồ
  useEffect(() => {
    if (loaded || error) onLoaded?.()
  }, [loaded, error, onLoaded])

  // Nến cuối chạy theo từng tick. Khi sang nến mới (và mỗi 15 giây) lấy nến thật từ MT5 về: nến vừa đóng nhận
  // đúng giá + khối lượng, chỗ hổng sau khi mất kết nối hay máy ngủ được lấp lại.
  useEffect(
    () =>
      onTick((tick) => {
        const chart = chartRef.current
        const push = barCallback.current
        if (!chart || !push || !tick || syncing.current) return
        const last = chart.getDataList().at(-1)
        if (!last) return
        const step = TF_SECONDS[timeframe] * 1000
        const bucket = Math.floor((tick.time * 1000) / step) * step
        if (bucket < last.timestamp) return
        const since = Date.now() - syncedAt.current
        if (bucket === last.timestamp && since < 15000) {
          const price = tick.bid
          push({ ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) })
          return
        }
        if (since < 2000) return // nến mới chưa kịp có trên server: chờ lượt đồng bộ kế tiếp
        syncing.current = true
        syncedAt.current = Date.now()
        api
          .candles(timeframe, 50)
          .then((r) => {
            if (barCallback.current !== push) return // đã đổi khung/mã trong lúc chờ
            const bars = r.candles.map(toBar)
            // hổng hơn 50 nến: tải lại cả biểu đồ
            if (!bars.length || bars[0].timestamp > last.timestamp) return chart.resetData()
            for (const bar of bars) if (bar.timestamp >= last.timestamp) push(bar)
          })
          .catch(() => {}) // mất kết nối: tick kế tiếp thử lại
          .finally(() => {
            syncing.current = false
          })
      }),
    [timeframe],
  )

  // Đồng bộ chỉ báo đang bật với chart
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    writeJson(IND_KEY, indicators)
    for (const name of indicators) {
      if (created.current.has(name)) continue
      if (isMain(name)) {
        chart.createIndicator(
          name === "EMA"
            ? { name, paneId: "candle_pane", calcParams: EMA_PERIODS }
            : { name, paneId: "candle_pane" },
          true,
        )
      } else {
        chart.createIndicator({ name, paneId: `pane_${name}` })
      }
      created.current.add(name)
    }
    for (const name of [...created.current]) {
      if ((indicators as string[]).includes(name)) continue
      chart.removeIndicator({ name, paneId: isMain(name) ? "candle_pane" : `pane_${name}` })
      created.current.delete(name)
    }
  }, [indicators, loaded])

  // Hình vẽ lưu riêng theo mã: khi có nến và mỗi lần đổi mã, gỡ hình của mã cũ rồi nạp hình đã lưu của mã mới
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    switching.current = true
    chart.removeOverlay({ groupId: "drawings" })
    switching.current = false
    drawingId.current = null
    setActiveTool(null)
    for (const d of readJson<SavedDrawing[]>(`${DRAW_KEY}:${symbol}`, [])) {
      chart.createOverlay({
        name: d.name,
        groupId: "drawings",
        points: d.points,
        onPressedMoveEnd: () => saveDrawings(),
        onRemoved: (e) => saveDrawings(e.overlay.id),
      })
    }
  }, [loaded, symbol, saveDrawings])

  // Lệnh đang mở: chỉ vẽ lại khi lệnh/SL/TP đổi, không phải mỗi tick
  const linesKey = linesKeyOf(positions)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    chart.removeOverlay({ groupId: "positions" })
    const ts = chart.getDataList().at(-1)?.timestamp
    const line = (value: number, color: string, text: string) =>
      chart.createOverlay({
        name: "positionLine",
        groupId: "positions",
        lock: true,
        points: [{ timestamp: ts, value }],
        extendData: { color, text, digits },
      })
    for (const p of positions) {
      line(
        p.price_open,
        p.side === "buy" ? UP : DOWN,
        `${p.side === "buy" ? t("order.buy") : t("order.sell")} ${p.volume}`,
      )
      if (p.sl) line(p.sl, DOWN, "SL")
      if (p.tp) line(p.tp, UP, "TP")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey, loaded, digits, lang])

  // Tự phân tích: vẽ lại khi có kết quả mới hoặc đổi lớp hiển thị
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    writeJson(SMC_KEY, smc)
    if (smc.on && analysis) drawAnalysis(chart, analysis, smc.layers)
    else clearAnalysis(chart)
  }, [analysis, smc, loaded])

  // Dự đoán AI: vẽ lại khi có kết quả mới
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    if (fcOn)
      drawForecast(chart, {
        kronos: ai.kronos ? kronos.data?.candles : undefined,
        chronos: ai.chronos ? chronos.data?.line : undefined,
      })
    else clearForecast(chart)
  }, [kronos.data, chronos.data, ai, fcOn, loaded])

  // Bật dự đoán thì chừa chỗ bên phải cho 30 nến tương lai, tắt thì trả lại mặc định (80px)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    writeJson(AI_KEY, ai)
    chart.setOffsetRightDistance(fcOn ? 33 * chart.getBarSpace().bar : 80)
  }, [ai, fcOn, loaded, timeframe])

  const toggleLayer = (layer: SmcLayer, on: boolean) =>
    setSmc((v) => ({ ...v, layers: on ? [...v.layers, layer] : v.layers.filter((l) => l !== layer) }))

  const selectTool = (tool: DrawTool | null) => {
    const chart = chartRef.current
    if (!chart) return
    if (drawingId.current) chart.removeOverlay({ id: drawingId.current })
    drawingId.current = null
    setActiveTool(tool)
    if (!tool) return
    if (hidden) {
      chart.overrideOverlay({ groupId: "drawings", visible: true })
      setHidden(false)
    }
    const id = chart.createOverlay({
      name: tool,
      groupId: "drawings",
      mode: magnet ? "weak_magnet" : "normal",
      onDrawEnd: () => {
        drawingId.current = null
        setActiveTool(null)
        saveDrawings()
      },
      onPressedMoveEnd: () => saveDrawings(),
      onRemoved: (e) => saveDrawings(e.overlay.id),
    })
    drawingId.current = typeof id === "string" ? id : null
  }

  // Esc huỷ nét đang vẽ
  useEffect(() => {
    if (!activeTool) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (drawingId.current) chartRef.current?.removeOverlay({ id: drawingId.current })
      drawingId.current = null
      setActiveTool(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [activeTool])

  const toggleIndicator = (name: IndicatorName, on: boolean) =>
    setIndicators((list) => (on ? [...list, name] : list.filter((n) => n !== name)))

  const subCount = indicators.filter((n) => !isMain(n)).length

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-2.5!">
        <CardTitle className="flex items-center gap-2">
          {t("chart.title", { symbol, tf: timeframe })}
          {indicators.length > 0 && (
            <span className="hidden text-xs font-normal text-muted-foreground 2xl:inline">
              · {indicators.join(" · ")}
            </span>
          )}
          {smc.on && analysis?.trend && (
            <Badge
              className={
                analysis.trend === "bull"
                  ? "animate-in bg-up/15 text-up fade-in"
                  : "animate-in bg-down/15 text-down fade-in"
              }
            >
              {analysis.trend === "bull" ? <TrendingUpIcon /> : <TrendingDownIcon />}
              {analysis.trend === "bull" ? t("smc.trendUp") : t("smc.trendDown")}
            </Badge>
          )}
          {fcErrors.length > 0 && (
            <Badge variant="destructive" className="animate-in fade-in" title={fcErrors.join("\n")}>
              {t("fc.fail")}
            </Badge>
          )}
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={
                  fcOn ? "border-primary/50 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary" : ""
                }
              >
                {fcLoading ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
                {fcLoading ? t("fc.loading") : t("fc.title")}
                {AI_MODELS.filter((m) => ai[m]).map((m) => (
                  <span key={m} className="size-2 rounded-full" style={{ background: `rgb(${AI_COLOR[m]})` }} />
                ))}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("fc.pick")}</DropdownMenuLabel>
              {AI_MODELS.map((m) => (
                <DropdownMenuCheckboxItem
                  key={m}
                  checked={ai[m]}
                  onCheckedChange={(v) => setAi((s) => ({ ...s, [m]: v === true }))}
                  onSelect={(e) => e.preventDefault()}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: `rgb(${AI_COLOR[m]})` }} />
                  <span className="grid gap-0.5">
                    <span className="font-medium">{AI_NAME[m]}</span>
                    <span className="text-xs text-muted-foreground">
                      {ai[m] && aiState[m].error ? aiState[m].error : t(`fc.${m}`)}
                    </span>
                  </span>
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">{t("fc.hint")}</p>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={
                  smc.on ? "border-primary/50 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary" : ""
                }
              >
                <RadarIcon />
                {t("smc.title")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuCheckboxItem
                checked={smc.on}
                onCheckedChange={(v) => setSmc((s) => ({ ...s, on: v === true }))}
                onSelect={(e) => e.preventDefault()}
                className="font-medium"
              >
                {t("smc.enable")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("smc.layers")}</DropdownMenuLabel>
              {SMC_LAYERS.map((l) => (
                <DropdownMenuCheckboxItem
                  key={l}
                  disabled={!smc.on}
                  checked={smc.layers.includes(l)}
                  onCheckedChange={(v) => toggleLayer(l, v === true)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {t(`smc.${l}`)}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">{t("smc.note")}</p>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <ActivityIcon />
                {t("chart.indicators")}
                {indicators.length > 0 && (
                  <span className="rounded bg-primary/15 px-1 font-mono text-[11px] text-primary">
                    {indicators.length}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("chart.onChart")}</DropdownMenuLabel>
              {MAIN_INDICATORS.map((n) => (
                <DropdownMenuCheckboxItem
                  key={n}
                  checked={indicators.includes(n)}
                  onCheckedChange={(v) => toggleIndicator(n, v === true)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {t(`ind.${n}`)}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("chart.belowChart")}</DropdownMenuLabel>
              {SUB_INDICATORS.map((n) => (
                <DropdownMenuCheckboxItem
                  key={n}
                  checked={indicators.includes(n)}
                  onCheckedChange={(v) => toggleIndicator(n, v === true)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {t(`ind.${n}`)}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={timeframe}
            onValueChange={(v) => v && onTimeframeChange(v)}
          >
            {TIMEFRAMES.map((tf) => (
              <ToggleGroupItem key={tf} value={tf} className="px-2.5 font-mono text-xs">
                {tf}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardAction>
      </CardHeader>

      <div className="flex">
        <DrawToolbar
          active={activeTool}
          magnet={magnet}
          hidden={hidden}
          onSelect={selectTool}
          onMagnet={() => {
            const next = !magnet
            setMagnet(next)
            chartRef.current?.overrideOverlay({ groupId: "drawings", mode: next ? "weak_magnet" : "normal" })
          }}
          onToggleHidden={() => {
            const next = !hidden
            setHidden(next)
            chartRef.current?.overrideOverlay({ groupId: "drawings", visible: !next })
          }}
          onClear={() => {
            chartRef.current?.removeOverlay({ groupId: "drawings" })
            drawingId.current = null
            setActiveTool(null)
            writeJson(`${DRAW_KEY}:${symbol}`, [])
          }}
        />
        <div
          className="relative min-w-0 flex-1 transition-[height] duration-300"
          style={{ height: 460 + subCount * 110 }}
        >
          <div ref={container} data-ai-focus className="size-full" />
          {activeTool && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 animate-in rounded-full border bg-popover/90 px-3 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur fade-in">
              <CheckIcon className="mr-1 inline size-3 text-primary" />
              {t(`chart.tool.${activeTool}`)} · {t("chart.drawHint")}
            </div>
          )}
          {!loaded && !error && <Skeleton className="absolute inset-3 rounded-lg" />}
          {error && (
            <div className="absolute inset-0 grid place-items-center p-6">
              <Alert className="max-w-md">
                <AlertDescription>
                  {t("chart.loadFail")}: {error}
                </AlertDescription>
              </Alert>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

// Giá mới tới qua onTick chứ không qua props, nên biểu đồ chỉ render lại khi mã/khung/lệnh thật sự đổi
export const PriceChart = memo(
  PriceChartView,
  (a, b) =>
    a.symbol === b.symbol &&
    a.digits === b.digits &&
    a.timeframe === b.timeframe &&
    a.onTimeframeChange === b.onTimeframeChange &&
    a.onLoaded === b.onLoaded &&
    linesKeyOf(a.positions) === linesKeyOf(b.positions),
)
