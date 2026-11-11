import { registerOverlay, type Chart } from "klinecharts"

import type { Analysis } from "@/lib/api"

export const SMC_LAYERS = ["ob", "fvg", "structure", "swings", "liquidity"] as const
export type SmcLayer = (typeof SMC_LAYERS)[number]

const GROUP = "analysis"
const C = {
  up: "16,185,129",
  down: "244,63,94",
  fvgUp: "56,189,248",
  fvgDown: "168,85,247",
  gold: "232,177,58",
}
const rgba = (rgb: string, a: number) => `rgba(${rgb},${a})`

const labelStyle = (color: string) => ({
  color,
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

// Vùng chữ nhật (Order Block, FVG): từ nến tạo vùng tới mép phải biểu đồ
registerOverlay<{ rgb: string; label: string }>({
  name: "smcZone",
  totalStep: 3,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, bounding, overlay }) => {
    const [a, b] = coordinates
    if (!a || !b) return []
    const { rgb, label } = overlay.extendData
    const top = Math.min(a.y, b.y)
    const height = Math.max(Math.abs(b.y - a.y), 1)
    return [
      {
        type: "rect",
        attrs: { x: a.x, y: top, width: Math.max(bounding.width - a.x, 0), height },
        styles: {
          style: "stroke_fill",
          color: rgba(rgb, 0.12),
          borderColor: rgba(rgb, 0.45),
          borderSize: 1,
          borderStyle: "dashed",
          borderDashedValue: [3, 3],
        },
        ignoreEvent: true,
      },
      {
        type: "text",
        attrs: { x: a.x + 4, y: top + 2, text: label, baseline: "top" },
        styles: labelStyle(rgba(rgb, 0.95)),
        ignoreEvent: true,
      },
    ]
  },
})

// Mức ngang có nhãn ở giữa (BOS / CHoCH / thanh khoản)
registerOverlay<{ rgb: string; label: string; extend: boolean }>({
  name: "smcLevel",
  totalStep: 3,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, bounding, overlay }) => {
    const [a, b] = coordinates
    if (!a || !b) return []
    const { rgb, label, extend } = overlay.extendData
    const x2 = extend ? bounding.width : b.x
    return [
      {
        type: "line",
        attrs: {
          coordinates: [
            { x: a.x, y: a.y },
            { x: x2, y: a.y },
          ],
        },
        styles: { color: rgba(rgb, 0.85), size: 1, style: "dashed", dashedValue: [5, 3] },
        ignoreEvent: true,
      },
      {
        type: "text",
        attrs: { x: (a.x + x2) / 2, y: a.y - 2, text: label, align: "center", baseline: "bottom" },
        styles: labelStyle(rgba(rgb, 1)),
        ignoreEvent: true,
      },
    ]
  },
})

// Nhãn đỉnh/đáy: phía trên đỉnh, phía dưới đáy
registerOverlay<{ rgb: string; label: string; above: boolean }>({
  name: "smcMark",
  totalStep: 2,
  lock: true,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, overlay }) => {
    const p = coordinates[0]
    if (!p) return []
    const { rgb, label, above } = overlay.extendData
    return {
      type: "text",
      attrs: { x: p.x, y: above ? p.y - 6 : p.y + 6, text: label, align: "center", baseline: above ? "bottom" : "top" },
      styles: labelStyle(rgba(rgb, 0.9)),
      ignoreEvent: true,
    }
  },
})

export function clearAnalysis(chart: Chart) {
  chart.removeOverlay({ groupId: GROUP })
}

/** Vẽ kết quả phân tích lên chart. Thời gian từ server là giây, chart dùng mili giây. */
export function drawAnalysis(chart: Chart, data: Analysis, layers: SmcLayer[]) {
  clearAnalysis(chart)
  const lastTs = chart.getDataList().at(-1)?.timestamp
  if (!lastTs) return
  const ms = (s: number) => s * 1000
  const on = (l: SmcLayer) => layers.includes(l)
  const add = (name: string, points: { timestamp: number; value: number }[], extendData: unknown) =>
    chart.createOverlay({ name, groupId: GROUP, lock: true, points, extendData })

  if (on("fvg")) {
    for (const z of data.fvg) {
      add(
        "smcZone",
        [
          { timestamp: ms(z.time), value: z.top },
          { timestamp: lastTs, value: z.bottom },
        ],
        { rgb: z.dir === "bull" ? C.fvgUp : C.fvgDown, label: "FVG" },
      )
    }
  }
  if (on("ob")) {
    for (const z of data.ob) {
      add(
        "smcZone",
        [
          { timestamp: ms(z.time), value: z.top },
          { timestamp: lastTs, value: z.bottom },
        ],
        { rgb: z.dir === "bull" ? C.up : C.down, label: `${z.dir === "bull" ? "Bull" : "Bear"} OB · ${z.strength}%` },
      )
    }
  }
  if (on("structure")) {
    for (const s of data.structure) {
      add(
        "smcLevel",
        [
          { timestamp: ms(s.time), value: s.price },
          { timestamp: s.end ? ms(s.end) : lastTs, value: s.price },
        ],
        { rgb: s.dir === "bull" ? C.up : C.down, label: s.kind, extend: false },
      )
    }
  }
  if (on("liquidity")) {
    for (const l of data.liquidity) {
      add(
        "smcLevel",
        [
          { timestamp: ms(l.time), value: l.price },
          { timestamp: l.end ? ms(l.end) : lastTs, value: l.price },
        ],
        { rgb: C.gold, label: "$$$", extend: true },
      )
    }
  }
  if (on("swings")) {
    for (const s of data.swings) {
      const strong = s.label === "HH" || s.label === "LL"
      add("smcMark", [{ timestamp: ms(s.time), value: s.price }], {
        rgb: s.type === "high" ? (strong ? C.up : "148,148,160") : strong ? C.down : "148,148,160",
        label: s.label,
        above: s.type === "high",
      })
    }
  }
}
