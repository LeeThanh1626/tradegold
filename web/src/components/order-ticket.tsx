import { CheckIcon, Loader2Icon, MinusIcon, PlusIcon, SparklesIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { useState } from "react"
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
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { MtfTuneDialog } from "@/components/mtf-tune-dialog"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { usePoll } from "@/hooks/use-poll"
import { api, MTF_TRENDS, MTF_ZONES, type Mtf, type MtfSettings, type MtfSide, type Side, type Tick } from "@/lib/api"
import { num } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const QUICK_LOTS = [0.01, 0.05, 0.1, 0.5, 1]

// "4000,5" (dấu phẩy thập phân) hiểu là 4000.5. Gõ sai thì ra NaN để báo lỗi, không lặng lẽ coi như bỏ trống.
const parse = (s: string) => (s.trim() ? Number(s.trim().replace(",", ".")) : 0)

function validate(side: Side, tick: Tick, sl: number, tp: number) {
  if (!(sl >= 0) || !(tp >= 0)) return "order.badPrice" as const
  const price = side === "buy" ? tick.ask : tick.bid
  if (side === "buy") {
    if (sl && sl >= price) return "order.buySlErr" as const
    if (tp && tp <= price) return "order.buyTpErr" as const
  } else {
    if (sl && sl <= price) return "order.sellSlErr" as const
    if (tp && tp >= price) return "order.sellTpErr" as const
  }
  return null
}

function PriceField({
  id,
  label,
  value,
  onChange,
  hint,
  placeholder,
}: {
  id: string
  placeholder: string
  label: string
  value: string
  onChange: (v: string) => void
  hint?: string
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{hint}</span>
      </div>
      <Input
        id={id}
        inputMode="decimal"
        placeholder={placeholder}
        className="font-mono tabular-nums"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

type Translate = ReturnType<typeof useI18n>["t"]
const ruleLabel = (t: Translate, r: MtfSide["rules"][number]) =>
  r.key === "trend" || r.key === "zone" ? t(`mtf.${r.key}`, { tf: r.tf ?? "" }) : t(`mtf.${r.key}`)
const tfPair = (v: string) => (v === "H4H1" ? "H4+H1" : v === "M30M15" ? "M30+M15" : v)

/** Luật nhiều khung: mỗi điều kiện một dòng, đạt/chưa đạt cho MUA và BÁN. Chỉ để cảnh báo, không chặn lệnh.
 * Khung hướng chính và điều kiện vùng chọn riêng cho từng mã (bot chạy mã đó cũng dùng). */
function MtfChecklist({
  mtf,
  error,
  onChange,
  onTune,
}: {
  mtf?: Mtf
  error?: string
  onChange: (s: MtfSettings) => void
  onTune: () => void
}) {
  const { t } = useI18n()
  const mark = (ok: boolean) =>
    ok ? <CheckIcon className="size-3.5 text-up" /> : <XIcon className="size-3.5 text-muted-foreground/60" />
  return (
    <div className="grid gap-1 rounded-lg border p-2.5 text-xs">
      <div className="grid grid-cols-[1fr_2.5rem_2.5rem] items-center font-medium">
        <span>{t("mtf.title")}</span>
        <span className="text-center text-up">{t("order.buy")}</span>
        <span className="text-center text-down">{t("order.sell")}</span>
      </div>
      {mtf && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span>{t("mtf.trendPick")}</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={mtf.settings.trend}
              onValueChange={(v) => v && onChange({ ...mtf.settings, trend: v as MtfSettings["trend"] })}
            >
              {MTF_TRENDS.map((v) => (
                <ToggleGroupItem key={v} value={v} className="h-6 px-2 font-mono text-[11px]">
                  {tfPair(v)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="flex items-center gap-1.5">
            <span>{t("mtf.zonePick")}</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={mtf.settings.zone}
              onValueChange={(v) => v && onChange({ ...mtf.settings, zone: v as MtfSettings["zone"] })}
            >
              {MTF_ZONES.map((v) => (
                <ToggleGroupItem key={v} value={v} className="h-6 px-2 font-mono text-[11px]">
                  {v === "off" ? t("mtf.zoneOff") : tfPair(v)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <Button size="xs" variant="outline" onClick={onTune}>
            <SparklesIcon />
            {t("mtf.tune")}
          </Button>
        </div>
      )}
      {!mtf ? (
        <p className="text-muted-foreground">{error ? `${t("mtf.fail")}: ${error}` : t("mtf.loading")}</p>
      ) : (
        mtf.buy.rules.map((r, i) => {
          const sell = mtf.sell.rules[i]
          const detail = r.detail || sell.detail
          return (
            <div key={r.key + (r.tf ?? "")} className="grid grid-cols-[1fr_2.5rem_2.5rem] items-center text-muted-foreground">
              <span>
                {ruleLabel(t, r)}
                {detail && <span className="font-mono"> · {detail}</span>}
              </span>
              <span className="flex justify-center">{mark(r.ok)}</span>
              <span className="flex justify-center">{mark(sell.ok)}</span>
            </div>
          )
        })
      )}
    </div>
  )
}

export function OrderTicket({ tick, enabled }: { tick?: Tick; enabled: boolean }) {
  const { t } = useI18n()
  const sideLabel = (side: Side) => (side === "buy" ? t("order.buy") : t("order.sell"))
  const [volume, setVolume] = useState("0.01")
  const [sl, setSl] = useState("")
  const [tp, setTp] = useState("")
  const [confirm, setConfirm] = useState<Side | null>(null)
  const [busy, setBusy] = useState(false)
  const [tuneOpen, setTuneOpen] = useState(false)
  const mtf = usePoll(api.mtf, 30000, [tick?.symbol]) // server tính lại khi có nến M5 mới đóng
  const mtfMissing = confirm && mtf.data && !mtf.data[confirm].ok
    ? mtf.data[confirm].rules.filter((r) => !r.ok).map((r) => ruleLabel(t, r))
    : []
  const saveMtf = async (s: MtfSettings) => {
    try {
      await api.mtfSettings(s)
      await mtf.refresh()
    } catch (e) {
      toast.error(t("mtf.saveFail"), { description: (e as Error).message })
      throw e
    }
  }

  const step = tick?.volume_step ?? 0.01
  const vol = parse(volume)
  const volError =
    tick && (!(vol >= tick.volume_min) || vol > tick.volume_max)
      ? t("order.volumeRange", { min: tick.volume_min, max: tick.volume_max })
      : null
  const slN = parse(sl)
  const tpN = parse(tp)
  const errorFor = (side: Side) => {
    const key = tick ? validate(side, tick, slN, tpN) : null
    return key ? t(key) : null
  }
  const dist = (v: number) =>
    tick && v ? t("order.away", { n: num(Math.abs(v - (tick.bid + tick.ask) / 2), tick.digits) }) : undefined

  const bump = (dir: 1 | -1) => {
    const next = Math.max(tick?.volume_min ?? step, Math.round((vol + dir * step) / step) * step)
    setVolume(String(Number(next.toFixed(2))))
  }

  const submit = async (side: Side) => {
    setBusy(true)
    try {
      const r = await api.order({ side, volume: vol, sl: slN, tp: tpN })
      toast.success(t("order.filled", { side: sideLabel(side), vol: r.volume }), {
        description: t("order.filledDesc", { price: r.price, order: r.order }),
      })
    } catch (e) {
      toast.error(t("order.failed"), { description: (e as Error).message })
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const disabled = !tick || !enabled || !!volError || busy

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("order.title")}</CardTitle>
        <CardDescription>{t("order.desc", { symbol: tick?.symbol ?? "" })}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="volume">{t("order.volume")}</Label>
          <div className="flex gap-1.5">
            <Button variant="outline" size="icon-lg" onClick={() => bump(-1)} aria-label={t("order.dec")}>
              <MinusIcon />
            </Button>
            <Input
              id="volume"
              inputMode="decimal"
              className="h-9 text-center font-mono text-base tabular-nums"
              value={volume}
              aria-invalid={!!volError}
              onChange={(e) => setVolume(e.target.value)}
            />
            <Button variant="outline" size="icon-lg" onClick={() => bump(1)} aria-label={t("order.inc")}>
              <PlusIcon />
            </Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {QUICK_LOTS.map((l) => (
              <Button
                key={l}
                size="xs"
                variant={vol === l ? "secondary" : "ghost"}
                className="font-mono"
                onClick={() => setVolume(String(l))}
              >
                {l}
              </Button>
            ))}
          </div>
          {volError && <p className="text-xs text-destructive">{volError}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <PriceField
            id="sl"
            label={t("order.sl")}
            placeholder={t("order.none")}
            value={sl}
            onChange={setSl}
            hint={dist(slN)}
          />
          <PriceField
            id="tp"
            label={t("order.tp")}
            placeholder={t("order.none")}
            value={tp}
            onChange={setTp}
            hint={dist(tpN)}
          />
        </div>

        <MtfChecklist
          mtf={mtf.data}
          error={mtf.error}
          onChange={(s) => saveMtf(s).catch(() => {})}
          onTune={() => setTuneOpen(true)}
        />
        <MtfTuneDialog
          open={tuneOpen}
          onOpenChange={setTuneOpen}
          symbol={tick?.symbol}
          current={mtf.data?.settings}
          onApply={saveMtf}
        />

        <div className="grid grid-cols-2 gap-2">
          {(["sell", "buy"] as const).map((side) => {
            const err = errorFor(side)
            return (
              <button
                key={side}
                type="button"
                disabled={disabled || !!err}
                title={err ?? undefined}
                onClick={() => setConfirm(side)}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-lg py-2.5 text-white transition-all outline-none focus-visible:ring-3 active:translate-y-px disabled:pointer-events-none disabled:opacity-40",
                  side === "buy"
                    ? "bg-up hover:bg-up/90 focus-visible:ring-up/40"
                    : "bg-down hover:bg-down/90 focus-visible:ring-down/40",
                )}
              >
                <span className="text-xs font-semibold tracking-widest">{sideLabel(side)}</span>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  {tick ? num(side === "buy" ? tick.ask : tick.bid, tick.digits) : "—"}
                </span>
              </button>
            )
          })}
        </div>
        {tick && (errorFor("buy") || errorFor("sell")) && (
          <p className="-mt-2 text-center text-xs text-muted-foreground">
            {errorFor("buy") && errorFor("sell")
              ? errorFor("buy") === t("order.badPrice")
                ? t("order.badPrice")
                : t("order.bothInvalid")
              : t("order.onlySide", { side: sideLabel(errorFor("buy") ? "sell" : "buy") })}
          </p>
        )}
      </CardContent>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm && t("order.confirm", { side: sideLabel(confirm), vol })}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="grid gap-1 font-mono text-xs tabular-nums">
                <span>
                  {t("order.price", {
                    n: tick && confirm ? num(confirm === "buy" ? tick.ask : tick.bid, tick.digits) : "—",
                  })}
                </span>
                <span>{t("order.slTp", { sl: slN || t("order.no"), tp: tpN || t("order.no") })}</span>
                {(mtfMissing.length > 0 || !mtf.data) && (
                  <div className="mt-2 flex gap-2 rounded-md bg-amber-500/10 p-2 text-left font-sans text-amber-700 dark:text-amber-400">
                    <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                    {mtf.data ? (
                      <div>
                        {t("mtf.warn")}
                        <ul className="list-disc pl-4">
                          {mtfMissing.map((m) => (
                            <li key={m}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <span>{t("mtf.unknown")}</span>
                    )}
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("order.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className={confirm === "buy" ? "bg-up text-white hover:bg-up/90" : "bg-down text-white hover:bg-down/90"}
              onClick={(e) => {
                e.preventDefault()
                if (confirm) submit(confirm)
              }}
            >
              {busy && <Loader2Icon className="animate-spin" />}
              {t("order.place")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
