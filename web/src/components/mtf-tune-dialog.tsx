import { Loader2Icon } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, type MtfSettings, type MtfTuneStatus } from "@/lib/api"
import { money, num, pnlClass, serverTime } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const pair = (v: string) => (v === "H4H1" ? "H4+H1" : v === "M30M15" ? "M30+M15" : v)
const same = (a: MtfSettings | null | undefined, b: MtfSettings | null | undefined) =>
  !!a && !!b && a.trend === b.trend && a.zone === b.zone

/** Thử cả 6 cách kết hợp hướng chính + vùng trên nến M5 cũ của mã này, gợi ý cách tốt nhất và cho áp dụng. */
export function MtfTuneDialog({
  open,
  onOpenChange,
  symbol,
  current,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  symbol?: string
  current?: MtfSettings
  onApply: (s: MtfSettings) => Promise<void>
}) {
  const { t } = useI18n()
  const [st, setSt] = useState<MtfTuneStatus>()

  // Hỏi tiến độ mỗi giây khi hộp đang mở (chạy nền trên server, đóng hộp vẫn chạy tiếp)
  useEffect(() => {
    if (!open) return
    let alive = true
    const poll = () =>
      api
        .mtfTune()
        .then((s) => alive && setSt(s))
        .catch(() => {})
    poll()
    const id = setInterval(poll, 1000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [open])

  const run = async () => setSt(await api.mtfTuneStart())
  const r = st?.result
  const zoneLabel = (z: string) => (z === "off" ? t("mtf.zoneOff") : pair(z))

  const apply = async (s: MtfSettings) => {
    await onApply(s)
    toast.success(t("mtf.tuneApplied", { s: symbol ?? "" }))
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("mtf.tuneTitle", { s: r?.symbol ?? symbol ?? "" })}</AlertDialogTitle>
          <AlertDialogDescription>{t("mtf.tuneIntro")}</AlertDialogDescription>
        </AlertDialogHeader>

        {st?.running && (
          <div className="grid gap-1.5 text-xs text-muted-foreground">
            <span>{t("mtf.tuneProgress", { done: st.done, total: st.total })}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${st.total ? (100 * st.done) / st.total : 0}%` }}
              />
            </div>
          </div>
        )}
        {st?.error && <p className="text-xs text-destructive">{st.error}</p>}

        {r && !st?.running && (
          <div className="grid gap-2">
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("mtf.tuneTrend")}</TableHead>
                  <TableHead>{t("mtf.tuneZone")}</TableHead>
                  <TableHead className="text-right">{t("mtf.tuneTrades")}</TableHead>
                  <TableHead className="text-right">{t("mtf.tuneTp")}</TableHead>
                  <TableHead className="text-right">{t("mtf.tunePf")}</TableHead>
                  <TableHead className="text-right">{t("mtf.tuneTotal")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.combos.map((c) => {
                  const best = same(c, r.best)
                  return (
                    <TableRow key={c.trend + c.zone} className={cn(best && "bg-primary/10")}>
                      <TableCell className="font-mono">{pair(c.trend)}</TableCell>
                      <TableCell className="font-mono">{zoneLabel(c.zone)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{c.trades}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {c.tp_rate === null ? "—" : `${num(c.tp_rate * 100, 1)}%`}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {c.profit_factor === null ? "—" : num(c.profit_factor)}
                      </TableCell>
                      <TableCell className={cn("text-right font-mono tabular-nums", pnlClass(c.total))}>
                        {money(c.total, r.currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        {same(c, current) ? (
                          <Badge variant="outline">{t("mtf.tuneCurrent")}</Badge>
                        ) : (
                          <Button
                            size="xs"
                            variant={best ? "default" : "ghost"}
                            disabled={r.symbol !== symbol}
                            onClick={() => apply({ trend: c.trend, zone: c.zone })}
                          >
                            {best ? `${t("mtf.tuneBest")} · ${t("mtf.tuneApply")}` : t("mtf.tuneApply")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {!r.best && <p className="text-xs text-muted-foreground">{t("mtf.tuneNone", { n: r.min_trades })}</p>}
            {r.symbol !== symbol && (
              <p className="text-xs text-amber-700 dark:text-amber-400">{t("mtf.tuneOther", { s: r.symbol })}</p>
            )}
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {t("mtf.tuneNote", { n: r.bars, s: r.symbol, from: serverTime(r.from), to: serverTime(r.to) })}
            </p>
          </div>
        )}

        <AlertDialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("mtf.tuneClose")}
          </Button>
          {st?.running ? (
            <Button variant="outline" onClick={() => api.mtfTuneStop().then(setSt)}>
              <Loader2Icon className="animate-spin" />
              {t("mtf.tuneStop")}
            </Button>
          ) : (
            <Button onClick={run} disabled={!st}>
              {r ? t("mtf.tuneRerun") : t("mtf.tuneRun")}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
