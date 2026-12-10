import { DownloadIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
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
import { Button } from "@/components/ui/button"
import { api, type UpdateStatus } from "@/lib/api"
import { useI18n } from "@/lib/i18n"

const SKIP_KEY = "gd:update-skip" // phiên bản người dùng chọn "Bỏ qua bản này"
const CHECK_MS = 5 * 60_000 // server tự nhớ kết quả GitHub 30 phút, hỏi server thường xuyên hơn cũng không tốn
const BUSY_MS = 1000 // đang tải / cài: cập nhật tiến độ mỗi giây

function skipped() {
  try {
    return localStorage.getItem(SKIP_KEY)
  } catch {
    return null
  }
}

/** Ghi chú phát hành dạng markdown đơn giản: dòng "- " thành mục danh sách, bỏ ký hiệu * in đậm/nghiêng. */
function Notes({ text }: { text: string }) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  return (
    <ul className="grid max-h-64 list-disc gap-1 overflow-y-auto pl-5 text-left text-sm">
      {lines.map((l, i) =>
        /^[-*] /.test(l) ? (
          <li key={i}>{l.slice(2).replaceAll("*", "")}</li>
        ) : (
          <li key={i} className="-ml-5 list-none font-medium">
            {l.replace(/^#+ /, "").replaceAll("*", "")}
          </li>
        ),
      )}
    </ul>
  )
}

/** Hỏi server có bản mới trên GitHub không; có thì hiện popup kèm tính năng mới (Cập nhật ngay / Để sau / Bỏ qua). */
export function UpdateDialog() {
  const { t } = useI18n()
  const [info, setInfo] = useState<UpdateStatus>()
  const [open, setOpen] = useState(false)
  const shownFor = useRef<string | null>(null) // bản đã tự bật popup trong phiên này (Để sau thì không bật lại)
  const startVersion = useRef<string | null>(null)

  const busy = info?.install.state === "downloading" || info?.install.state === "installing"

  const check = useCallback(async () => {
    let s: UpdateStatus
    try {
      s = await api.update()
    } catch {
      return // server đang tắt để cài bản mới, hoặc mất mạng: thử lại lượt sau
    }
    startVersion.current ??= s.current
    if (s.current !== startVersion.current) {
      window.location.reload() // app đã mở lại ở bản mới -> tải giao diện mới
      return
    }
    setInfo(s)
    if (s.available && s.latest && s.latest !== skipped() && shownFor.current !== s.latest) {
      shownFor.current = s.latest
      setOpen(true)
    }
  }, [])

  // Đang tải/cài: hỏi mỗi giây. Lúc server tắt để cài thì giữ trạng thái "đang cài" và hỏi tiếp tới khi bản mới chạy
  useEffect(() => {
    check()
    const id = setInterval(check, busy ? BUSY_MS : CHECK_MS)
    return () => clearInterval(id)
  }, [check, busy])

  const start = async () => {
    if (!info) return
    if (!info.can_install) {
      window.open(info.url, "_blank", "noopener")
      setOpen(false)
      return
    }
    try {
      const install = await api.updateInstall()
      setInfo({ ...info, install })
    } catch (e) {
      toast.error(t("upd.fail"), { description: (e as Error).message })
    }
  }

  if (!info?.available || !info.latest || info.latest === skipped()) return null
  const st = info.install
  const pct = Math.round(st.progress * 100)

  return (
    <>
      {!open && (
        <Button size="sm" className="fixed bottom-5 left-5 z-40 shadow-lg" onClick={() => setOpen(true)}>
          <DownloadIcon />
          {t("upd.button", { v: info.latest })}
        </Button>
      )}
      <AlertDialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-primary/10 text-primary">
              <DownloadIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>{t("upd.title", { v: info.latest })}</AlertDialogTitle>
            <AlertDialogDescription>{t("upd.current", { v: info.current })}</AlertDialogDescription>
          </AlertDialogHeader>
          {info.notes.trim() ? <Notes text={info.notes} /> : <p className="text-sm">{t("upd.noNotes")}</p>}
          {info.can_install && <p className="text-xs text-muted-foreground">{t("upd.botNote")}</p>}
          {busy && (
            <div className="grid gap-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                {st.state === "installing" ? t("upd.installing") : t("upd.downloading", { n: pct })}
              </p>
            </div>
          )}
          {st.state === "error" && st.error && (
            <p className="text-xs text-destructive">
              {t("upd.fail")}: {st.error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel
              variant="ghost"
              disabled={busy}
              onClick={() => {
                try {
                  localStorage.setItem(SKIP_KEY, info.latest!)
                } catch {
                  // trình duyệt chặn lưu trữ: chỉ đóng popup
                }
              }}
            >
              {t("upd.skip")}
            </AlertDialogCancel>
            <AlertDialogCancel disabled={busy}>{t("upd.later")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                start()
              }}
            >
              {info.can_install ? t("upd.now") : t("upd.open")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
