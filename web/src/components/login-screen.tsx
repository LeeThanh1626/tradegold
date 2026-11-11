import { EyeIcon, EyeOffIcon, InfoIcon, Loader2Icon, LockIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"

import { Logo } from "@/components/logo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LangSwitch } from "@/components/lang-switch"
import { ThemeToggle } from "@/components/theme-toggle"
import { api } from "@/lib/api"
import { useI18n } from "@/lib/i18n"

const SERVERS = ["MetaQuotes-Demo", "Exness-MT5Trial", "ICMarketsSC-Demo", "XMGlobal-MT5 2"]

export function LoginScreen({
  saved,
  reason,
}: {
  saved?: { login: number | null; server: string }
  reason?: string | null
}) {
  const [login, setLogin] = useState(saved?.login ? String(saved.login) : "")
  const [password, setPassword] = useState("")
  const [server, setServer] = useState(saved?.server ?? "")
  const [remember, setRemember] = useState(true)
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const { t } = useI18n()

  const canSubmit = /^\d+$/.test(login) && password && server.trim() && !busy

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(undefined)
    try {
      const acc = await api.login({ login: Number(login), password, server: server.trim(), remember })
      toast.success(t("login.ok", { n: acc.login }), { description: acc.server })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-svh place-items-center bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,rgba(245,158,11,0.12),transparent)] p-4">
      <div className="fixed top-4 right-4 flex items-center gap-2">
        <LangSwitch />
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm animate-in duration-500 fade-in zoom-in-95">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo className="size-16" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{t("login.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("login.subtitle")}</p>
          </div>
        </div>

        <Card>
          <CardContent>
            <form onSubmit={submit} className="grid gap-4">
              {reason && reason !== "Đã đăng xuất" && !error && (
                <Alert>
                  <InfoIcon />
                  <AlertDescription>{reason}</AlertDescription>
                </Alert>
              )}
              {error && (
                <Alert variant="destructive" className="animate-in fade-in slide-in-from-top-1">
                  <InfoIcon />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-1.5">
                <Label htmlFor="login">{t("login.account")}</Label>
                <Input
                  id="login"
                  inputMode="numeric"
                  autoComplete="username"
                  placeholder={t("login.accountPh")}
                  className="h-10 font-mono tabular-nums"
                  value={login}
                  onChange={(e) => setLogin(e.target.value.replace(/\D/g, ""))}
                  autoFocus={!login}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="password">{t("login.password")}</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPw ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder={t("login.passwordPh")}
                    className="h-10 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus={!!login}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? t("login.hide") : t("login.show")}
                  >
                    {showPw ? <EyeOffIcon /> : <EyeIcon />}
                  </Button>
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="server">{t("login.server")}</Label>
                <Input
                  id="server"
                  list="mt5-servers"
                  placeholder={t("login.serverPh")}
                  className="h-10"
                  value={server}
                  onChange={(e) => setServer(e.target.value)}
                />
                <datalist id="mt5-servers">
                  {SERVERS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <Label className="font-normal text-muted-foreground">
                <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
                {t("login.remember")}
              </Label>

              <Button type="submit" className="h-10" disabled={!canSubmit}>
                {busy ? (
                  <>
                    <Loader2Icon className="animate-spin" />
                    {t("login.connecting")}
                  </>
                ) : (
                  t("login.submit")
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-4 flex items-start gap-2 px-2 text-xs text-muted-foreground">
          <LockIcon className="mt-0.5 size-3.5 shrink-0" />
          {t("login.note")}
        </p>
      </div>
    </div>
  )
}
