import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Chiều cao cột nến giả, cố định để skeleton không đổi hình mỗi lần render
const BARS = Array.from({ length: 56 }, (_, i) => {
  const mid = 50 + Math.sin(i / 6) * 22 + Math.sin(i / 2.3) * 6
  const body = 6 + Math.abs(Math.sin(i * 1.7)) * 14
  return { top: mid - body / 2, body }
})

function StatSkeleton() {
  return (
    <Card size="sm" className="gap-2.5 px-4">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-7 w-36" />
      <Skeleton className="h-3 w-20" />
    </Card>
  )
}

function RowSkeleton() {
  return (
    <div className="flex items-center justify-between">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-3.5 w-16" />
    </div>
  )
}

/** Khung xương của cả dashboard, cùng bố cục với nội dung thật. */
export function DashboardSkeleton() {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatSkeleton key={i} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-4">
          <Card className="gap-3 pb-2">
            <CardHeader>
              <Skeleton className="h-5 w-40" />
              <CardAction className="flex gap-1">
                {Array.from({ length: 7 }).map((_, i) => (
                  <Skeleton key={i} className="h-7 w-9" />
                ))}
              </CardAction>
            </CardHeader>
            <div className="relative flex h-[570px] items-stretch gap-[3px] pr-4 pb-8 pl-14">
              {BARS.map((b, i) => (
                <div key={i} className="relative flex-1">
                  <Skeleton
                    className="absolute inset-x-0 rounded-[2px]"
                    style={{ top: `${b.top}%`, height: `${b.body}%`, animationDelay: `${(i % 14) * 60}ms` }}
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card className="gap-0 pt-2 pb-0">
            <div className="flex h-11 items-center gap-6 border-b px-4">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-14" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="grid gap-4 p-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center gap-6">
                  <Skeleton className="h-4 w-14" />
                  <Skeleton className="h-5 w-11 rounded-full" />
                  <Skeleton className="ml-auto h-4 w-20" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3.5 w-36" />
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-6 w-48" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-[60px] rounded-lg" />
                <Skeleton className="h-[60px] rounded-lg" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-3.5 w-20" />
              <CardAction>
                <Skeleton className="h-5 w-9 rounded-full" />
              </CardAction>
            </CardHeader>
            <CardContent className="grid gap-3.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <RowSkeleton key={i} />
              ))}
              <Skeleton className="mt-1 h-8 w-full" />
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
