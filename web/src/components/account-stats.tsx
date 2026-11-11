import { ActivityIcon, LandmarkIcon, ShieldIcon, WalletIcon } from "lucide-react"
import { memo, type ReactNode } from "react"

import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { Account } from "@/lib/api"
import { money, num, pnlClass, signed } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function Stat({
  icon,
  label,
  children,
  hint,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <Card size="sm" className="gap-1.5 px-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </div>
      <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums">{children}</div>
      <div className="h-4 text-xs text-muted-foreground">{hint}</div>
    </Card>
  )
}

export const AccountStats = memo(function AccountStats({ account }: { account?: Account }) {
  const { t } = useI18n()
  if (!account) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[106px] rounded-xl" />
        ))}
      </div>
    )
  }
  const cur = account.currency
  const pnlPct = account.balance ? (account.profit / account.balance) * 100 : 0
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat icon={<LandmarkIcon />} label={t("stats.balance")} hint={t("stats.leverage", { n: account.leverage })}>
        {money(account.balance, cur)}
      </Stat>
      <Stat icon={<WalletIcon />} label={t("stats.equity")} hint={account.name}>
        {money(account.equity, cur)}
      </Stat>
      <Stat
        icon={<ActivityIcon />}
        label={t("stats.floating")}
        hint={<span className={pnlClass(account.profit)}>{t("stats.ofBalance", { n: signed(pnlPct) })}</span>}
      >
        <span className={cn(pnlClass(account.profit))}>{signed(account.profit)}</span>
      </Stat>
      <Stat
        icon={<ShieldIcon />}
        label={t("stats.freeMargin")}
        hint={account.margin ? t("stats.marginLevel", { n: num(account.margin_level, 0) }) : t("stats.noMargin")}
      >
        {money(account.margin_free, cur)}
      </Stat>
    </div>
  )
})
