import { InboxIcon, Loader2Icon, PlayIcon, SquareIcon, XIcon } from "lucide-react"
import { memo, useState } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { usePoll } from "@/hooks/use-poll"
import {
  AI_COLOR,
  AI_NAME,
  api,
  type ScoreModel,
  type AiScore,
  type BacktestSummary,
  type LogEntry,
  type Position,
  type Side,
} from "@/lib/api"
import { money, num, pnlClass, serverTime, signed } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function SideBadge({ side }: { side: Side }) {
  const { t } = useI18n()
  return (
    <Badge className={cn("font-mono", side === "buy" ? "bg-up/15 text-up" : "bg-down/15 text-down")}>
      {side === "buy" ? t("order.buy") : t("order.sell")}
    </Badge>
  )
}

function SourceBadge({ isBot }: { isBot: boolean }) {
  const { t } = useI18n()
  return <Badge variant={isBot ? "secondary" : "outline"}>{isBot ? t("pos.bot") : t("pos.manual")}</Badge>
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-sm text-muted-foreground">
      <InboxIcon className="size-6 opacity-50" />
      {text}
    </div>
  )
}

const num$ = "text-right font-mono tabular-nums"

function PositionsTable({ positions, digits, magic }: { positions: Position[]; digits: number; magic: number }) {
  const [closing, setClosing] = useState<number | null>(null)
  const { t } = useI18n()

  const close = async (ticket: number) => {
    setClosing(ticket)
    try {
      const r = await api.close(ticket)
      toast.success(t("pos.closed", { t: ticket }), { description: t("pos.closedDesc", { price: r.price }) })
    } catch (e) {
      toast.error(t("pos.closeFail", { t: ticket }), { description: (e as Error).message })
    } finally {
      setClosing(null)
    }
  }

  if (!positions.length) return <Empty text={t("pos.empty")} />
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("pos.ticket")}</TableHead>
          <TableHead>{t("pos.type")}</TableHead>
          <TableHead className="text-right">{t("pos.lot")}</TableHead>
          <TableHead className="text-right">{t("pos.open")}</TableHead>
          <TableHead className="text-right">{t("pos.current")}</TableHead>
          <TableHead className="text-right">SL</TableHead>
          <TableHead className="text-right">TP</TableHead>
          <TableHead className="text-right">{t("pos.pnl")}</TableHead>
          <TableHead>{t("pos.source")}</TableHead>
          <TableHead className="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((p) => (
          <TableRow key={p.ticket}>
            <TableCell className="font-mono text-muted-foreground">#{p.ticket}</TableCell>
            <TableCell>
              <SideBadge side={p.side} />
            </TableCell>
            <TableCell className={num$}>{p.volume}</TableCell>
            <TableCell className={num$}>{num(p.price_open, digits)}</TableCell>
            <TableCell className={num$}>{num(p.price_current, digits)}</TableCell>
            <TableCell className={cn(num$, "text-muted-foreground")}>{p.sl ? num(p.sl, digits) : "—"}</TableCell>
            <TableCell className={cn(num$, "text-muted-foreground")}>{p.tp ? num(p.tp, digits) : "—"}</TableCell>
            <TableCell className={cn(num$, "font-semibold", pnlClass(p.profit + p.swap))}>
              {signed(p.profit + p.swap)}
            </TableCell>
            <TableCell>
              <SourceBadge isBot={p.magic === magic} />
            </TableCell>
            <TableCell>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="hover:bg-destructive/15 hover:text-destructive"
                    disabled={closing !== null}
                    onClick={() => close(p.ticket)}
                    aria-label={`${t("pos.close")} #${p.ticket}`}
                  >
                    {closing === p.ticket ? <Loader2Icon className="animate-spin" /> : <XIcon />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("pos.close")}</TooltipContent>
              </Tooltip>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function HistoryTable({ digits, magic }: { digits: number; magic: number }) {
  const [days, setDays] = useState("7")
  const { t } = useI18n()
  const { data, error } = usePoll(() => api.history(Number(days)), 10000, [days])
  const total = data?.reduce((s, d) => s + d.profit, 0) ?? 0
  const wins = data?.filter((d) => d.profit > 0).length ?? 0

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4 px-4 text-sm">
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger size="sm" className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1">{t("hist.today")}</SelectItem>
            <SelectItem value="7">{t("hist.days", { n: 7 })}</SelectItem>
            <SelectItem value="30">{t("hist.days", { n: 30 })}</SelectItem>
            <SelectItem value="90">{t("hist.days", { n: 90 })}</SelectItem>
          </SelectContent>
        </Select>
        {data && data.length > 0 && (
          <>
            <span className="text-muted-foreground">
              {t("hist.total")} <b className={cn("font-mono", pnlClass(total))}>{signed(total)}</b>
            </span>
            <span className="text-muted-foreground">
              {t("hist.wins")}{" "}
              <b className="font-mono text-foreground">
                {wins}/{data.length}
              </b>{" "}
              ({num((wins / data.length) * 100, 0)}%)
            </span>
          </>
        )}
      </div>
      {error && <p className="px-4 text-sm text-destructive">{error}</p>}
      {data && !data.length && <Empty text={t("hist.empty")} />}
      {data && data.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("hist.closeTime")}</TableHead>
              <TableHead>{t("hist.position")}</TableHead>
              <TableHead>{t("pos.type")}</TableHead>
              <TableHead className="text-right">{t("pos.lot")}</TableHead>
              <TableHead className="text-right">{t("hist.closePrice")}</TableHead>
              <TableHead className="text-right">{t("pos.pnl")}</TableHead>
              <TableHead>{t("pos.source")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((d) => (
              <TableRow key={d.ticket}>
                <TableCell className="font-mono text-muted-foreground">{serverTime(d.time)}</TableCell>
                <TableCell className="font-mono text-muted-foreground">#{d.position}</TableCell>
                <TableCell>
                  <SideBadge side={d.side} />
                </TableCell>
                <TableCell className={num$}>{d.volume}</TableCell>
                <TableCell className={num$}>{num(d.price, digits)}</TableCell>
                <TableCell className={cn(num$, "font-semibold", pnlClass(d.profit))}>{signed(d.profit)}</TableCell>
                <TableCell>
                  <SourceBadge isBot={d.magic === magic} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

const LEVEL_STYLE: Record<LogEntry["level"], string> = {
  info: "text-muted-foreground",
  trade: "text-primary",
  warn: "text-amber-400",
  error: "text-destructive",
}

function BotLog() {
  const { data } = usePoll(api.logs, 2000)
  const { t } = useI18n()
  if (!data?.length) return <Empty text={t("log.empty")} />
  return (
    <ScrollArea className="h-72 px-4">
      <ol className="grid gap-1 font-mono text-xs">
        {data.map((l, i) => (
          <li key={`${l.time}-${i}`} className="flex gap-3">
            <span className="shrink-0 text-muted-foreground/70">
              {new Date(l.time * 1000).toLocaleTimeString("vi-VN")}
            </span>
            <span className={cn("w-12 shrink-0 uppercase", LEVEL_STYLE[l.level])}>{l.level}</span>
            <span className="break-all">{l.msg}</span>
          </li>
        ))}
      </ol>
    </ScrollArea>
  )
}

const SCORE_ROWS: (ScoreModel | "naive")[] = ["kronos", "kronos_small", "chronos", "chronos2", "naive"]

function AiCompare({ timeframe, digits }: { timeframe: string; digits: number }) {
  const { t } = useI18n()
  const [data, setData] = useState<AiScore>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const run = async () => {
    setBusy(true)
    setError(undefined)
    try {
      setData(await api.aiScore(timeframe))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const best = data
    ? SCORE_ROWS.reduce((a, b) => (data.models[b].mae < data.models[a].mae ? b : a))
    : undefined
  const pct = (v: number | null) => (v === null ? "—" : `${num(v * 100, 0)}%`)

  return (
    <div className="grid gap-3 px-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Button size="sm" onClick={run} disabled={busy}>
          {busy ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
          {busy ? t("cmp.running") : t("cmp.run", { tf: timeframe })}
        </Button>
        <span className="text-xs text-muted-foreground">{busy ? t("cmp.wait") : t("cmp.intro")}</span>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cmp.model")}</TableHead>
                <TableHead className="text-right">{t("cmp.mae", { h: data.horizon })}</TableHead>
                <TableHead className="text-right">{t("cmp.dir")}</TableHead>
                <TableHead className="text-right">{t("cmp.vsNaive")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SCORE_ROWS.map((m) => {
                const r = data.models[m]
                return (
                  <TableRow key={m}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ background: m === "naive" ? "var(--muted-foreground)" : `rgb(${AI_COLOR[m]})` }}
                        />
                        <span className="font-medium">{m === "naive" ? t("cmp.naive") : AI_NAME[m]}</span>
                        {m === best && <Badge className="bg-primary/15 text-primary">{t("cmp.best")}</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className={num$}>{num(r.mae, digits)}</TableCell>
                    <TableCell className={num$}>{pct(r.dir_acc)}</TableCell>
                    <TableCell className={cn(num$, r.vs_naive !== null && pnlClass(r.vs_naive))}>
                      {r.vs_naive === null ? "—" : `${r.vs_naive > 0 ? "+" : ""}${num(r.vs_naive * 100, 0)}%`}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <p className="pb-1 text-xs leading-relaxed text-muted-foreground">
            {t("cmp.note", {
              n: data.points,
              s: data.symbol,
              tf: data.tf,
              h: data.horizon,
              from: serverTime(data.from),
              to: serverTime(data.to),
            })}
          </p>
        </>
      )}
    </div>
  )
}

const BT_BARS = [100, 300, 600] // số nến cũ để chạy lại; Kronos mất khoảng 2 giây mỗi nến

function BtStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 rounded-lg border px-3 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-base font-semibold tabular-nums">{children}</span>
    </div>
  )
}

/** Một khối kết quả backtest. Hai khối đặt cạnh nhau: luật của bot (có bộ lọc kỹ thuật) và khi bỏ bộ lọc. */
function BtSummary({
  title,
  sum,
  currency,
  primary,
}: {
  title: string
  sum: BacktestSummary
  currency: string
  primary?: boolean
}) {
  const { t } = useI18n()
  const signedMoney = (v: number) => (v > 0 ? "+" : "") + money(v, currency)
  return (
    <div className={cn("grid content-start gap-2 rounded-xl border p-3", primary && "border-primary/40 bg-primary/5")}>
      <p className="text-xs font-medium">{title}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <BtStat label={t("bt.total")}>
          <span className={pnlClass(sum.total)}>{signedMoney(sum.total)}</span>
        </BtStat>
        <BtStat label={t("bt.trades")}>{sum.trades}</BtStat>
        <BtStat label={t("bt.winRate")}>
          {sum.trades ? `${num((sum.wins / sum.trades) * 100, 0)}% (${sum.wins}/${sum.trades})` : "—"}
        </BtStat>
        <BtStat label={t("bt.avg")}>
          <span className={pnlClass(sum.avg)}>{signedMoney(sum.avg)}</span>
        </BtStat>
        <BtStat label={t("bt.pf")}>{sum.profit_factor === null ? "—" : num(sum.profit_factor, 2)}</BtStat>
        <BtStat label={t("bt.dd")}>
          <span className={sum.max_drawdown ? "text-down" : undefined}>{money(-sum.max_drawdown, currency)}</span>
        </BtStat>
      </div>
    </div>
  )
}

/** Chạy lại luật của bot trên nến cũ (chạy nền ở server); tab này chỉ hỏi tiến độ và hiện kết quả. */
function Backtest({ timeframe, digits, lot }: { timeframe: string; digits: number; lot: number }) {
  const { t } = useI18n()
  const [bars, setBars] = useState("300")
  const [failed, setFailed] = useState<string>()
  const { data: st, error, refresh } = usePoll(api.backtest, 1500)
  const r = st?.result

  const run = async () => {
    try {
      await api.backtestStart({ tf: timeframe, volume: lot, bars: Number(bars) })
      setFailed(undefined)
    } catch (e) {
      setFailed((e as Error).message)
    }
    refresh()
  }

  return (
    <div className="grid gap-3 px-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Select value={bars} onValueChange={setBars} disabled={st?.running}>
          <SelectTrigger size="sm" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BT_BARS.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {t("bt.bars", { n, min: Math.round((n * 2) / 60) })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {st?.running ? (
          <Button size="sm" variant="outline" onClick={() => api.backtestStop().then(refresh)}>
            <SquareIcon />
            {t("bt.stop")}
          </Button>
        ) : (
          <Button size="sm" onClick={run}>
            <PlayIcon />
            {t("bt.run", { tf: timeframe, lot })}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {st?.running ? t("bt.progress", { done: st.done, total: st.total }) : t("bt.intro")}
        </span>
      </div>
      {st?.running && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-primary transition-[width] duration-700"
            style={{ width: `${st.total ? (st.done / st.total) * 100 : 0}%` }}
          />
        </div>
      )}
      {(failed ?? st?.error ?? error) && <p className="text-sm text-destructive">{failed ?? st?.error ?? error}</p>}
      {r && (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            <BtSummary title={t("bt.withFilter", { n: r.signals.ta })} sum={r} currency={r.currency} primary />
            <BtSummary title={t("bt.noFilter", { n: r.signals.both })} sum={r.no_filter} currency={r.currency} />
          </div>
          {r.list.length > 0 && (
            <ScrollArea className="h-72">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("bt.time")}</TableHead>
                    <TableHead>{t("pos.type")}</TableHead>
                    <TableHead className="text-right">{t("bt.entry")}</TableHead>
                    <TableHead className="text-right">{t("bt.exit")}</TableHead>
                    <TableHead>{t("bt.reason")}</TableHead>
                    <TableHead className="text-right">{t("pos.pnl")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.list.map((d) => (
                    <TableRow key={d.time}>
                      <TableCell className="font-mono text-muted-foreground">{serverTime(d.time)}</TableCell>
                      <TableCell>
                        <SideBadge side={d.side} />
                      </TableCell>
                      <TableCell className={num$}>{num(d.entry, digits)}</TableCell>
                      <TableCell className={num$}>{num(d.exit, digits)}</TableCell>
                      <TableCell className="text-muted-foreground">{t(`bt.why.${d.why}`)}</TableCell>
                      <TableCell className={cn(num$, "font-semibold", pnlClass(d.profit))}>{signed(d.profit)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
          <p className="pb-1 text-xs leading-relaxed text-muted-foreground">
            {t("bt.note", {
              n: r.bars,
              s: r.symbol,
              tf: r.tf,
              lot: r.volume,
              from: serverTime(r.from),
              to: serverTime(r.to),
              k: r.signals.kronos,
              b: r.signals.both,
              ta: r.signals.ta,
              spread: num(r.spread, digits),
            })}
          </p>
        </>
      )}
    </div>
  )
}

export const ActivityTabs = memo(function ActivityTabs({
  positions,
  digits,
  magic,
  timeframe,
  lot,
}: {
  positions: Position[]
  digits: number
  magic: number
  timeframe: string
  lot: number
}) {
  const [closingAll, setClosingAll] = useState(false)
  const { t } = useI18n()
  const totalPnl = positions.reduce((s, p) => s + p.profit + p.swap, 0)

  const closeAll = async () => {
    setClosingAll(true)
    try {
      const r = await api.closeAll()
      if (r.errors.length)
        toast.error(t("tabs.closedPartial", { ok: r.closed.length, fail: r.errors.length }), {
          description: r.errors.join("\n"),
        })
      else toast.success(t("tabs.closedN", { n: r.closed.length }))
    } catch (e) {
      toast.error(t("tabs.error"), { description: (e as Error).message })
    } finally {
      setClosingAll(false)
    }
  }

  return (
    <Card className="gap-0 pt-2 pb-0">
      <Tabs defaultValue="positions">
        <div className="flex items-center justify-between gap-2 border-b px-4">
          <TabsList variant="line" className="h-11">
            <TabsTrigger value="positions">
              {t("tabs.positions")}
              <Badge variant="secondary" className="h-4.5 min-w-4.5 px-1 font-mono">
                {positions.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="history">{t("tabs.history")}</TabsTrigger>
            <TabsTrigger value="log">{t("tabs.log")}</TabsTrigger>
            <TabsTrigger value="ai">{t("tabs.ai")}</TabsTrigger>
            <TabsTrigger value="bt">{t("tabs.bt")}</TabsTrigger>
          </TabsList>
          {positions.length > 0 && (
            <div className="flex items-center gap-3">
              <span className={cn("hidden font-mono text-sm font-semibold tabular-nums sm:inline", pnlClass(totalPnl))}>
                {signed(totalPnl)}
              </span>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="destructive" disabled={closingAll}>
                    {closingAll && <Loader2Icon className="animate-spin" />}
                    {t("tabs.closeAll")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent size="sm">
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("tabs.closeAllTitle", { n: positions.length })}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("tabs.closeAllDesc")} <b className={pnlClass(totalPnl)}>{signed(totalPnl)}</b>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("tabs.cancel")}</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={closeAll}>
                      {t("tabs.closeAll")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
        <TabsContent value="positions" className="py-2">
          <PositionsTable positions={positions} digits={digits} magic={magic} />
        </TabsContent>
        <TabsContent value="history" className="py-3">
          <HistoryTable digits={digits} magic={magic} />
        </TabsContent>
        <TabsContent value="log" className="py-3">
          <BotLog />
        </TabsContent>
        <TabsContent value="ai" className="py-3">
          <AiCompare timeframe={timeframe} digits={digits} />
        </TabsContent>
        <TabsContent value="bt" className="py-3">
          <Backtest timeframe={timeframe} digits={digits} lot={lot} />
        </TabsContent>
      </Tabs>
    </Card>
  )
})
