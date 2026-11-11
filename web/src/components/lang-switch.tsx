import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useI18n, type Lang } from "@/lib/i18n"

export function LangSwitch() {
  const { lang, setLang, t } = useI18n()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={lang}
      onValueChange={(v) => v && setLang(v as Lang)}
      aria-label={t("lang.label")}
    >
      <ToggleGroupItem value="vi" className="px-2 text-xs font-semibold">
        VI
      </ToggleGroupItem>
      <ToggleGroupItem value="en" className="px-2 text-xs font-semibold">
        EN
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
