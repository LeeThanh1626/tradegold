import { BotIcon, CheckIcon, Loader2Icon, SparklesIcon, TriangleAlertIcon } from "lucide-react"
import { memo, useEffect, useState } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { usePoll } from "@/hooks/use-poll"
import { api, BOT_CONFIRMS, BOT_SIGNALS, TIMEFRAMES, type BotConfirm, type BotSignal, type BotStatus } from "@/lib/api"
import { money, num, serverTime } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono tabular-nums">{children}</span>
    </div>
  )
}

export const BotPanel = memo(function BotPanel({
  bot,
  symbol,
  isDemo,
  connected,
}: {
  bot: BotStatus
  symbol?: string // mã của tab này: bật bot thì bot giao dịch mã này
  isDemo?: boolean
  connected: boolean
}) {
  const [confirmStart, setConfirmStart] = useState(false)
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const s = bot.settings
  const [tf, setTf] = useState(s.timeframe)
  const [lot, setLot] = useState(String(s.volume))
  const [saving, setSaving] = useState(false)
  const vol = Number(lot)
  const validLot = vol > 0 && Math.abs(Math.round(vol * 100) - vol * 100) < 1e-6
  const [loss, setLoss] = useState(String(s.max_daily_loss_pct))
  const [ignoreLoss, setIgnoreLoss] = useState(s.ignore_daily_loss)
  const lossPct = Number(loss)
  const validLoss = lossPct > 0 && lossPct <= 100
  const [signal, setSignal] = useState<BotSignal>(s.signal)
  const [confirm, setConfirm] = useState<BotConfirm>(s.confirm)
  const [minMove, setMinMove] = useState(String(s.confirm_min_atr))
  const [sl, setSl] = useState(String(s.sl_atr))
  const [tp, setTp] = useState(String(s.tp_atr))
  const minMoveN = Number(minMove)
  const slN = Number(sl)
  const tpN = Number(tp)
  const validMinMove = minMove !== "" && minMoveN >= 0 && minMoveN <= 3
  const validSl = slN >= 0.2 && slN <= 10
  const validTp = tpN >= 0.2 && tpN <= 20
  const dirty =
    tf !== s.timeframe ||
    vol !== s.volume ||
    lossPct !== s.max_daily_loss_pct ||
    ignoreLoss !== s.ignore_daily_loss ||
    signal !== s.signal ||
    confirm !== s.confirm ||
    minMoveN !== s.confirm_min_atr ||
    slN !== s.sl_atr ||
    tpN !== s.tp_atr
  const canApply = dirty && validLot && validLoss && validMinMove && validSl && validTp
  // Số liệu tự tính theo khung + lot + SL/TP đang nhập (chưa cần bấm Áp dụng), làm mới mỗi 5 giây theo ATR mới
  const plan = usePoll(
    () => (validLot && validSl && validTp ? api.botPlan(tf, vol, slN, tpN) : Promise.resolve(undefined)),
    5000,
    [tf, lot, sl, tp],
  )
  const p = plan.data

  // Cài đặt đổi từ nơi khác (tab khác, khởi động lại server) -> đồng bộ lại ô nhập
  useEffect(() => {
    setTf(s.timeframe)
    setLot(String(s.volume))
    setLoss(String(s.max_daily_loss_pct))
    setIgnoreLoss(s.ignore_daily_loss)
    setSignal(s.signal)
    setConfirm(s.confirm)
    setMinMove(String(s.confirm_min_atr))
    setSl(String(s.sl_atr))
    setTp(String(s.tp_atr))
  }, [
    s.timeframe,
    s.volume,
    s.max_daily_loss_pct,
    s.ignore_daily_loss,
    s.signal,
    s.confirm,
    s.confirm_min_atr,
    s.sl_atr,
    s.tp_atr,
  ])

  const apply = async () => {
    setSaving(true)
    try {
      await api.botSettings({
        timeframe: tf,
        volume: vol,
        max_daily_loss_pct: lossPct,
        ignore_daily_loss: ignoreLoss,
        signal,
        confirm,
        confirm_min_atr: minMoveN,
        sl_atr: slN,
        tp_atr: tpN,
      })
      toast.success(t("bot.applied", { tf, lot: vol }))
    } catch (e) {
      toast.error(t("bot.applyFail"), { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (on: boolean) => {
    setBusy(true)
    try {
      await (on ? api.botStart() : api.botStop())
      toast(on ? t("bot.on") : t("bot.off"))
    } catch (e) {
      toast.error(t("bot.error"), { description: (e as Error).message })
    } finally {
      setBusy(false)
      setConfirmStart(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BotIcon className="size-4 text-primary" />
          {t("bot.title")}
        </CardTitle>
        <CardDescription className="flex items-center gap-2">
          <span className="relative flex size-2">
            {bot.running && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-up opacity-70" />
            )}
            <span
              className={cn(
                "relative inline-flex size-2 rounded-full",
                bot.running ? "bg-up" : "bg-muted-foreground/50",
              )}
            />
          </span>
          {bot.running ? t("bot.runningOn", { s: bot.symbol ?? "" }) : t("bot.stopped")}
        </CardDescription>
        <CardAction>
          <Switch
            checked={bot.running}
            disabled={busy || (!connected && !bot.running)}
            onCheckedChange={(on) => (on ? setConfirmStart(true) : toggle(false))}
            aria-label={t("bot.toggle")}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-2.5">
        <Row label={t("bot.lastSignal")}>
          {bot.last_signal ? (
            <Badge className={bot.last_signal === "buy" ? "bg-up/15 text-up" : "bg-down/15 text-down"}>
              {bot.last_signal.toUpperCase()}
            </Badge>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </Row>
        <Row label={t("bot.lastBar")}>{bot.last_bar_time ? serverTime(bot.last_bar_time) : "—"}</Row>
        {bot.warning && (
          <Alert variant="destructive" className="animate-in fade-in">
            <TriangleAlertIcon />
            <AlertDescription>{bot.warning}</AlertDescription>
          </Alert>
        )}
        <Separator className="my-1" />
        <div className="grid gap-1 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed">
          <p className="flex items-center gap-1.5 font-medium text-foreground">
            <SparklesIcon className="size-3.5 text-primary" />
            {t("bot.howTitle")}
          </p>
          <p className="text-muted-foreground">{t("bot.how", { tf: s.timeframe })}</p>
        </div>
        <div className="grid gap-1.5">
          <Label>{t("bot.tf")}</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="w-full"
            value={tf}
            onValueChange={(v) => v && setTf(v)}
          >
            {TIMEFRAMES.map((x) => (
              <ToggleGroupItem key={x} value={x} className="flex-1 px-0 font-mono text-xs">
                {x}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="grid gap-1.5">
          <Label>{t("bot.signal")}</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="w-full"
            value={signal}
            onValueChange={(v) => v && setSignal(v as BotSignal)}
          >
            {BOT_SIGNALS.map((x) => (
              <ToggleGroupItem key={x} value={x} className="flex-1 px-1 text-xs">
                {t(`bot.signal.${x}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="grid gap-1.5">
          <Label>{t("bot.confirm")}</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="w-full"
            value={confirm}
            onValueChange={(v) => v && setConfirm(v as BotConfirm)}
          >
            {BOT_CONFIRMS.map((x) => (
              <ToggleGroupItem key={x} value={x} className="flex-1 px-1 text-xs">
                {t(`bot.confirm.${x}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="grid gap-1.5">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["bot-min-move", "bot.minMove", minMove, setMinMove, validMinMove, 0, 0.25],
                ["bot-sl", "bot.sl", sl, setSl, validSl, 0.2, 0.25],
                ["bot-tp", "bot.tp", tp, setTp, validTp, 0.2, 0.25],
              ] as const
            ).map(([id, label, value, set, valid, min, step]) => (
              <div key={id} className="grid gap-1">
                <Label htmlFor={id} className="text-xs">
                  {t(label)}
                </Label>
                <div className="relative">
                  <Input
                    id={id}
                    type="number"
                    min={min}
                    step={step}
                    inputMode="decimal"
                    className="pr-11 font-mono tabular-nums"
                    aria-invalid={!valid}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && canApply && apply()}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-muted-foreground">
                    ×ATR
                  </span>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("bot.levelsHint")}</p>
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="bot-loss">{t("bot.dailyLoss")}</Label>
            <Label className="text-xs font-normal text-muted-foreground">
              <Checkbox checked={ignoreLoss} onCheckedChange={(v) => setIgnoreLoss(v === true)} />
              {t("bot.ignoreLoss")}
            </Label>
          </div>
          <div className="relative">
            <Input
              id="bot-loss"
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              inputMode="decimal"
              className="pr-8 font-mono tabular-nums"
              aria-invalid={!validLoss}
              disabled={ignoreLoss}
              value={loss}
              onChange={(e) => setLoss(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canApply && apply()}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
              %
            </span>
          </div>
          <p className={cn("text-xs", ignoreLoss ? "text-destructive" : "text-muted-foreground")}>
            {ignoreLoss ? t("bot.ignoreLossWarn") : t("bot.dailyLossHint", { pct: validLoss ? lossPct : "—" })}
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="bot-lot" className="justify-between">
            {t("bot.lot")}
            <span className="text-xs font-normal text-muted-foreground">{t("bot.lotHint")}</span>
          </Label>
          <div className="flex gap-2">
            <Input
              id="bot-lot"
              type="number"
              min={0.01}
              step={0.01}
              inputMode="decimal"
              className="font-mono tabular-nums"
              aria-invalid={!validLot}
              value={lot}
              onChange={(e) => setLot(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canApply && apply()}
            />
            <Button onClick={apply} disabled={!canApply || saving}>
              {saving ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
              {t("bot.apply")}
            </Button>
          </div>
        </div>
        <div className="grid gap-2 rounded-lg border p-3">
          <p className="text-xs font-medium text-muted-foreground">{t("bot.auto")}</p>
          <Row label={t("bot.slAt")}>
            {p ? (
              <span className="text-down">
                −{money(p.sl_money, p.currency)}{" "}
                <span className="text-xs text-muted-foreground">({t("bot.dist", { d: `±${num(p.sl_distance)}` })})</span>
              </span>
            ) : (
              "—"
            )}
          </Row>
          <Row label={t("bot.tpAt")}>
            {p ? (
              <span className="text-up">
                +{money(p.tp_money, p.currency)}{" "}
                <span className="text-xs text-muted-foreground">({t("bot.dist", { d: `±${num(p.tp_distance)}` })})</span>
              </span>
            ) : (
              "—"
            )}
          </Row>
          <Row label={t("bot.margin")}>{p ? money(p.margin, p.currency) : "—"}</Row>
          {p && p.margin > p.margin_free && (
            <p className="flex gap-1.5 text-xs text-destructive">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              {t("bot.noMargin")}
            </p>
          )}
          {p && (
            <p className="text-xs text-muted-foreground">
              {t("bot.planHint", { tf, atr: num(p.atr), sl: validSl ? slN : "—", tp: validTp ? tpN : "—" })}
            </p>
          )}
        </div>
      </CardContent>

      <AlertDialog open={confirmStart} onOpenChange={(o) => !busy && setConfirmStart(o)}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-primary/10 text-primary">
              <BotIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>{t("bot.startTitle")}</AlertDialogTitle>
            <AlertDialogDescription className={cn(!isDemo && "text-destructive")}>
              {t("bot.startDesc", {
                account: isDemo ? t("bot.accDemo") : t("bot.accLive"),
                symbol: symbol ?? "",
                tf: s.timeframe,
                lot: s.volume,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("bot.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                toggle(true)
              }}
            >
              {busy && <Loader2Icon className="animate-spin" />}
              {t("bot.start")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
})
