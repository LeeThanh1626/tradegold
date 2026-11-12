import { CheckIcon, ChevronDownIcon, LogOutIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { LangSwitch } from "@/components/lang-switch"
import { Logo } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { LiveStatus } from "@/hooks/use-live"
import { api, type Account, type Tick } from "@/lib/api"
import { num } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function LivePrice({ label, value, digits }: { label: string; value?: number; digits: number }) {
  const prev = useRef(value)
  const [dir, setDir] = useState<"up" | "down" | null>(null)

  useEffect(() => {
    if (value === undefined || prev.current === undefined || value === prev.current) {
      prev.current = value
      return
    }
    setDir(value > prev.current ? "up" : "down")
    prev.current = value
    const t = setTimeout(() => setDir(null), 600)
    return () => clearTimeout(t)
  }, [value])

  return (
    <div className="flex flex-col leading-none">
      <span className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">{label}</span>
      <span
        className={cn(
          "font-mono text-base font-semibold tabular-nums transition-colors duration-300",
          dir === "up" && "text-up",
          dir === "down" && "text-down",
        )}
      >
        {value === undefined ? "—" : num(value, digits)}
      </span>
    </div>
  )
}

type SymbolRow = { name: string; desc: string }

function SymbolPicker({ symbol, enabled, botRunning }: { symbol: string; enabled: boolean; botRunning: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [list, setList] = useState<SymbolRow[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let stale = false
    const id = setTimeout(
      () =>
        api
          .symbols(q)
          .then((r) => !stale && setList(r.symbols))
          .catch(() => !stale && setList([])),
      q ? 200 : 0,
    )
    return () => {
      stale = true
      clearTimeout(id)
    }
  }, [open, q])

  async function pick(name: string) {
    if (name === symbol) return setOpen(false)
    if (botRunning) return
    setBusy(true)
    try {
      await api.setSymbol(name)
      toast(t("top.symbolChanged", { s: name }))
      setOpen(false)
      setQ("")
    } catch (e) {
      toast.error(t("top.symbolFail"), { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={!enabled}>
        <button className="-mx-1.5 flex flex-col items-start rounded-md px-1.5 py-1 leading-none transition-colors hover:bg-accent disabled:pointer-events-none">
          <span className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
            {t("top.symbol")}
          </span>
          <span className="flex items-center gap-1 text-base font-semibold">
            {symbol}
            {enabled && <ChevronDownIcon className="size-3.5 text-muted-foreground" />}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        {botRunning && (
          <div className="border-b bg-destructive/10 px-3 py-2 text-xs text-destructive">{t("top.symbolBotOn")}</div>
        )}
        <div className="border-b p-2">
          <Input
            autoFocus
            value={q}
            disabled={busy}
            placeholder={t("top.symbolSearch")}
            className="h-8"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && list?.[0] && pick(list[0].name)}
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {list === null ? (
            <div className="p-3 text-center text-xs text-muted-foreground">…</div>
          ) : list.length === 0 ? (
            <div className="p-3 text-center text-xs text-muted-foreground">{t("top.symbolNone")}</div>
          ) : (
            list.map((s) => (
              <button
                key={s.name}
                disabled={busy || (botRunning && s.name !== symbol)}
                onClick={() => pick(s.name)}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-sm font-medium">{s.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{s.desc}</span>
                </span>
                {s.name === symbol && <CheckIcon className="size-4 text-primary" />}
              </button>
            ))
          )}
        </div>
        {!q && <div className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">{t("top.symbolHint")}</div>}
      </PopoverContent>
    </Popover>
  )
}

export function TopBar({
  tick,
  account,
  status,
  connected,
  botRunning,
}: {
  tick?: Tick
  account?: Account
  status: LiveStatus
  connected: boolean
  botRunning: boolean
}) {
  const { t } = useI18n()
  const digits = tick?.digits ?? 2
  return (
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4 xl:max-w-[1696px] xl:px-16">
        <div className="flex items-center gap-2.5">
          <Logo className="size-8" />
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight">Gold Desk</div>
            <div className="text-[11px] text-muted-foreground">MetaTrader 5</div>
          </div>
        </div>

        <Separator orientation="vertical" className="h-8!" />

        <div className="flex items-center gap-5">
          <SymbolPicker symbol={tick?.symbol ?? "XAUUSD"} enabled={connected} botRunning={botRunning} />
          <LivePrice label={t("top.bid")} value={tick?.bid} digits={digits} />
          <LivePrice label={t("top.ask")} value={tick?.ask} digits={digits} />
          <Badge variant="outline" className="hidden font-mono tabular-nums sm:inline-flex">
            {t("top.spread", { n: tick?.spread ?? "—" })}
          </Badge>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {status !== "live" && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-3 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
              {status === "connecting" ? t("top.connecting") : t("top.reconnecting")}
            </span>
          )}
          <LangSwitch />
          <ThemeToggle />
          {account && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-auto gap-2.5 py-1 pr-1.5 pl-2.5">
                  <div className="hidden text-right leading-tight md:block">
                    <div className="text-sm font-medium">#{account.login}</div>
                    <div className="text-[11px] font-normal text-muted-foreground">{account.server}</div>
                  </div>
                  {account.is_demo ? (
                    <Badge variant="secondary">{t("top.demo")}</Badge>
                  ) : (
                    <Badge variant="destructive">{t("top.live")}</Badge>
                  )}
                  <ChevronDownIcon className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="grid gap-0.5">
                  <span className="text-sm text-foreground">{account.name || `#${account.login}`}</span>
                  <span className="font-mono text-xs font-normal text-muted-foreground">
                    #{account.login} · {account.server}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={async () => {
                    try {
                      await api.logout()
                      toast(t("top.loggedOut"), { description: t("top.loggedOutDesc") })
                    } catch (e) {
                      toast.error(t("top.logoutFail"), { description: (e as Error).message })
                    }
                  }}
                >
                  <LogOutIcon />
                  {t("top.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="relative ml-1 flex size-2.5">
                {connected && (
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-up opacity-60" />
                )}
                <span className={cn("relative inline-flex size-2.5 rounded-full", connected ? "bg-up" : "bg-down")} />
              </span>
            </TooltipTrigger>
            <TooltipContent>{connected ? t("top.mt5On") : t("top.mt5Off")}</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  )
}
