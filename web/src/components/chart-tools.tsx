import { EyeIcon, EyeOffIcon, Trash2Icon } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

// Icon vẽ tay cùng một nét (lưới 20px, nét 1.5) để thanh công cụ trông đồng bộ
function Ico({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}
const Dot = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="1.8" fill="currentColor" stroke="none" />

export const DRAW_TOOLS = [
  {
    name: "segment",
    icon: (
      <Ico>
        <path d="M4.5 15.5 15.5 4.5" />
        <Dot x={4.5} y={15.5} />
        <Dot x={15.5} y={4.5} />
      </Ico>
    ),
  },
  {
    name: "rayLine",
    icon: (
      <Ico>
        <path d="M4.5 15.5 17.5 2.5" />
        <path d="M13.5 2.5h4v4" />
        <Dot x={4.5} y={15.5} />
      </Ico>
    ),
  },
  {
    name: "horizontalStraightLine",
    icon: (
      <Ico>
        <path d="M2 10h16" />
        <Dot x={10} y={10} />
      </Ico>
    ),
  },
  {
    name: "verticalStraightLine",
    icon: (
      <Ico>
        <path d="M10 2v16" />
        <Dot x={10} y={10} />
      </Ico>
    ),
  },
  {
    name: "parallelStraightLine",
    icon: (
      <Ico>
        <path d="M2.5 12.5 12.5 2.5M7.5 17.5l10-10" />
        <Dot x={7.5} y={7.5} />
      </Ico>
    ),
  },
  {
    name: "priceChannelLine",
    icon: (
      <Ico>
        <path d="M2.5 11 13 4.5M2.5 15.5 17.5 6" />
        <path d="M2.5 13.25 15.25 5.25" strokeDasharray="1.5 2" />
      </Ico>
    ),
  },
  {
    name: "fibonacciLine",
    icon: (
      <Ico>
        <path d="M3 3.5h14M3 7.5h14M3 11h14M3 16.5h14" />
        <path d="M3 3.5v13" strokeOpacity=".45" />
      </Ico>
    ),
  },
  {
    name: "priceLine",
    icon: (
      <Ico>
        <path d="M4 10h8" />
        <rect x="12" y="7" width="6" height="6" rx="1.5" />
        <Dot x={4} y={10} />
      </Ico>
    ),
  },
  {
    name: "brush",
    icon: (
      <Ico>
        <path d="M3 15c1.8-4.5 3.6-6.5 5.4-3.5s3.8 2.2 5.4-1.6c.8-1.9 1.6-3.6 3.2-5.4" />
      </Ico>
    ),
  },
] as const

export type DrawTool = (typeof DRAW_TOOLS)[number]["name"]

const CursorIcon = (
  <Ico>
    <path d="M5 3.5 15 9l-4.6 1.3L8.5 15z" />
  </Ico>
)

const MagnetIcon = (
  <Ico>
    <path d="M5 3v6.5a5 5 0 0 0 10 0V3" />
    <path d="M5 6.5h3M12 6.5h3" />
    <path d="M8 3v6.5a2 2 0 0 0 4 0V3" />
  </Ico>
)

function ToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          className={cn("text-muted-foreground", active && "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary")}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

export function DrawToolbar({
  active,
  magnet,
  hidden,
  onSelect,
  onMagnet,
  onToggleHidden,
  onClear,
}: {
  active: DrawTool | null
  magnet: boolean
  hidden: boolean
  onSelect: (tool: DrawTool | null) => void
  onMagnet: () => void
  onToggleHidden: () => void
  onClear: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="flex w-10 shrink-0 flex-col items-center gap-0.5 border-r py-1.5">
      <ToolButton label={t("chart.tool.cursor")} active={active === null} onClick={() => onSelect(null)}>
        {CursorIcon}
      </ToolButton>
      <Separator className="my-1 w-6!" />
      {DRAW_TOOLS.map((tool) => (
        <ToolButton
          key={tool.name}
          label={t(`chart.tool.${tool.name}`)}
          active={active === tool.name}
          onClick={() => onSelect(active === tool.name ? null : tool.name)}
        >
          {tool.icon}
        </ToolButton>
      ))}
      <Separator className="my-1 w-6!" />
      <ToolButton label={t("chart.magnet")} active={magnet} onClick={onMagnet}>
        {MagnetIcon}
      </ToolButton>
      <ToolButton label={t("chart.toggleDrawings")} active={hidden} onClick={onToggleHidden}>
        {hidden ? <EyeOffIcon /> : <EyeIcon />}
      </ToolButton>
      <ToolButton label={t("chart.clearDrawings")} onClick={onClear}>
        <Trash2Icon />
      </ToolButton>
    </div>
  )
}
