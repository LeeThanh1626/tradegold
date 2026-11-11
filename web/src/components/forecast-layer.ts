import { registerOverlay, type Chart, type OverlayFigure } from "klinecharts"

import { AI_COLOR, type ForecastCandle, type ForecastPoint } from "@/lib/api"

const GROUP = "forecast"

const labelStyle = (rgb: string) => ({
  color: `rgba(${rgb},0.95)`,
  size: 10,
  weight: 600,
  family: "'Geist Mono Variable', Consolas, monospace",
  backgroundColor: "transparent",
  borderSize: 0,
  paddingLeft: 0,
  paddingRight: 0,
  paddingTop: 0,
  paddingBottom: 0,
})

function band(points: ForecastPoint[], xs: { x: number }[], y: (v: number) => number, rgb: string): OverlayFigure {
  return {
    type: "polygon",
    attrs: {
      coordinates: [
        ...points.map((c, i) => ({ x: xs[i].x, y: y(c.band_high) })),
        ...points.map((c, i) => ({ x: xs[i].x, y: y(c.band_low) })).reverse(),
      ],
    },
    styles: { style: "fill", color: `rgba(${rgb},0.08)` },
    ignoreEvent: true,
  }
}

// Kronos: nến mờ + vùng dao động 10–90% của các kịch bản, vẽ ở vùng tương lai bên phải nến cuối
registerOverlay<{ candles: ForecastCandle[] }>({
  name: "forecastCandles",
  totalStep: 2,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ chart, coordinates, overlay, yAxis }) => {
    const { candles } = overlay.extendData
    if (!yAxis || coordinates.length !== candles.length) return []
    const y = (v: number) => yAxis.convertToPixel(v)
    const w = Math.max(chart.getBarSpace().gapBar, 1)
    const figures: OverlayFigure[] = [band(candles, coordinates, y, AI_COLOR.kronos)]
    candles.forEach((c, i) => {
      const x = coordinates[i].x
      const rgb = c.close >= c.open ? "16,185,129" : "244,63,94"
      const top = y(Math.max(c.open, c.close))
      figures.push(
        {
          type: "line",
          attrs: { coordinates: [{ x, y: y(c.high) }, { x, y: y(c.low) }] },
          styles: { color: `rgba(${rgb},0.55)`, size: 1 },
          ignoreEvent: true,
        },
        {
          type: "rect",
          attrs: { x: x - w / 2, y: top, width: w, height: Math.max(y(Math.min(c.open, c.close)) - top, 1) },
          styles: {
            style: "stroke_fill",
            color: `rgba(${rgb},0.22)`,
            borderColor: `rgba(${rgb},0.7)`,
            borderSize: 1,
            borderStyle: "dashed",
            borderDashedValue: [2, 2],
          },
          ignoreEvent: true,
        },
      )
    })
    figures.push({
      type: "text",
      attrs: { x: coordinates[0].x - w / 2, y: y(candles[0].band_high) - 6, text: "Kronos AI", baseline: "bottom" },
      styles: labelStyle(AI_COLOR.kronos),
      ignoreEvent: true,
    })
    return figures
  },
})

// Chronos (và các AI chỉ đoán giá đóng): đường nét đứt + vùng 10–90%, nối từ giá đóng nến hiện tại
registerOverlay<{ points: ForecastPoint[]; rgb: string; label: string }>({
  name: "forecastLine",
  totalStep: 2,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, overlay, yAxis }) => {
    const { points, rgb, label } = overlay.extendData
    if (!yAxis || coordinates.length !== points.length) return []
    const y = (v: number) => yAxis.convertToPixel(v)
    return [
      band(points, coordinates, y, rgb),
      {
        type: "line",
        attrs: { coordinates: points.map((p, i) => ({ x: coordinates[i].x, y: y(p.close) })) },
        styles: { color: `rgba(${rgb},0.95)`, size: 2, style: "dashed", dashedValue: [4, 3] },
        ignoreEvent: true,
      },
      {
        type: "text",
        attrs: { x: coordinates[0].x, y: y(points[0].band_low) + 6, text: label, baseline: "top" },
        styles: labelStyle(rgb),
        ignoreEvent: true,
      },
    ]
  },
})

export function clearForecast(chart: Chart) {
  chart.removeOverlay({ groupId: GROUP })
}

/** Vẽ dự đoán của các AI đang bật (thiếu thì bỏ qua). Thời gian từ server là giây. */
export function drawForecast(chart: Chart, data: { kronos?: ForecastCandle[]; chronos?: ForecastPoint[] }) {
  clearForecast(chart)
  if (data.kronos?.length) {
    const candles = data.kronos
    chart.createOverlay({
      name: "forecastCandles",
      groupId: GROUP,
      lock: true,
      points: candles.map((c) => ({ timestamp: c.time * 1000, value: c.close })),
      extendData: { candles },
    })
  }
  if (data.chronos?.length) {
    const points = data.chronos
    chart.createOverlay({
      name: "forecastLine",
      groupId: GROUP,
      lock: true,
      points: points.map((p) => ({ timestamp: p.time * 1000, value: p.close })),
      extendData: { points, rgb: AI_COLOR.chronos, label: "Chronos AI" },
    })
  }
}
