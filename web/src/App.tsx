import { PlugZapIcon } from "lucide-react"
import { lazy, Suspense, useCallback, useEffect, useState } from "react"

import { AccountStats } from "@/components/account-stats"
import { ActivityTabs } from "@/components/activity-tabs"
import { AiTerminal } from "@/components/ai-terminal"
import { BotPanel } from "@/components/bot-panel"
import { CodeRain } from "@/components/code-rain"
import { DashboardSkeleton } from "@/components/dashboard-skeleton"
import { LoginScreen } from "@/components/login-screen"
import { OrderTicket } from "@/components/order-ticket"
import { TopBar } from "@/components/top-bar"
import { UpdateDialog } from "@/components/update-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useLiveOverview } from "@/hooks/use-live"
import { useI18n } from "@/lib/i18n"
import { TIMEFRAMES } from "@/lib/api"

// Thư viện biểu đồ chiếm phần lớn dung lượng JS -> tải thành gói riêng, song song với trang
const PriceChart = lazy(() => import("@/components/price-chart").then((m) => ({ default: m.PriceChart })))

const TF_KEY = "gd:timeframe"

export default function App() {
  const { data: ov, status } = useLiveOverview()
  const { t } = useI18n()
  // Nhớ khung thời gian đã chọn sau F5
  const [timeframe, setTimeframe] = useState(() => {
    try {
      const tf = localStorage.getItem(TF_KEY)
      return tf && TIMEFRAMES.includes(tf) ? tf : "M15"
    } catch {
      return "M15"
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(TF_KEY, timeframe)
    } catch {
      // bỏ qua nếu trình duyệt chặn lưu trữ
    }
  }, [timeframe])

  // Skeleton khi mở trang: hiện tối thiểu 400ms, chờ có dữ liệu realtime + nến rồi mờ dần sang nội dung
  const [minDone, setMinDone] = useState(false)
  const [chartLoaded, setChartLoaded] = useState(false)
  const [shown, setShown] = useState(false)
  const [skeletonGone, setSkeletonGone] = useState(false)
  const onChartLoaded = useCallback(() => setChartLoaded(true), [])

  useEffect(() => {
    const t = setTimeout(() => setMinDone(true), 400)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!shown && minDone && ov && (chartLoaded || !ov.connected)) setShown(true)
  }, [shown, minDone, ov, chartLoaded])
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setSkeletonGone(true), 500)
    return () => clearTimeout(t)
  }, [shown])

  const live = status === "live"
  const connected = live && !!ov?.connected
  const problem = status === "offline" ? t("app.noServer") : live && ov && !ov.connected ? ov.error : null
  const positions = ov?.positions ?? []
  const digits = ov?.tick?.digits ?? 2

  return (
    <TooltipProvider>
      {live && ov?.need_login ? (
        <LoginScreen saved={ov.saved} reason={ov.error} />
      ) : (
        <div className="isolate min-h-svh bg-[radial-gradient(ellipse_80%_40%_at_50%_-10%,rgba(245,158,11,0.08),transparent)]">
          <CodeRain />
          <TopBar
            tick={ov?.tick}
            account={ov?.account}
            status={status}
            connected={connected}
            botRunning={!!ov?.bot.running}
          />

          <main className="mx-auto grid max-w-[1600px] gap-4 p-4 xl:max-w-[1696px] xl:px-16">
            {problem && (
              <Alert variant="destructive">
                <PlugZapIcon />
                <AlertTitle>{t("app.noMt5")}</AlertTitle>
                <AlertDescription>
                  <p>{problem}</p>
                  <p className="text-muted-foreground">{t("app.checkHint")}</p>
                </AlertDescription>
              </Alert>
            )}

            <div className="relative">
              <div
                aria-hidden={!shown}
                className={cn(
                  "grid gap-4 transition-opacity duration-500",
                  shown ? "opacity-100" : "pointer-events-none opacity-0",
                )}
              >
                <AccountStats account={ov?.account} />

                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                  <div className="grid min-w-0 content-start gap-4">
                    <Suspense fallback={<Skeleton className="h-[520px] rounded-xl" />}>
                      <PriceChart
                        symbol={ov?.tick?.symbol ?? "XAUUSD"}
                        digits={digits}
                        timeframe={timeframe}
                        onTimeframeChange={setTimeframe}
                        positions={positions}
                        onLoaded={onChartLoaded}
                      />
                    </Suspense>
                    <ActivityTabs
                      positions={positions}
                      digits={digits}
                      magic={ov?.magic ?? 0}
                      timeframe={timeframe}
                      lot={ov?.bot.settings.volume ?? 0.01}
                    />
                  </div>

                  <aside className="grid content-start gap-4">
                    <OrderTicket tick={ov?.tick} enabled={connected} />
                    {ov ? (
                      <BotPanel bot={ov.bot} isDemo={ov.account?.is_demo} connected={connected} />
                    ) : (
                      <Skeleton className="h-[372px] rounded-xl" />
                    )}
                  </aside>
                </div>
              </div>
              {!skeletonGone && (
                <div
                  className={cn(
                    "absolute inset-x-0 top-0 transition-opacity duration-500",
                    shown ? "pointer-events-none opacity-0" : "opacity-100",
                  )}
                >
                  <DashboardSkeleton />
                </div>
              )}
            </div>
          </main>
          {ov && <AiTerminal bot={ov.bot} />}
        </div>
      )}
      <UpdateDialog />
      <Toaster position="bottom-right" richColors />
    </TooltipProvider>
  )
}
