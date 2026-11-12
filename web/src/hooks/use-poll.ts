import { useCallback, useEffect, useRef, useState } from "react"

/** Gọi fn ngay và lặp lại mỗi `ms` (bỏ lượt nếu lượt trước chưa trả lời). Chạy lại từ đầu khi deps đổi. */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const fnRef = useRef(fn)
  fnRef.current = fn
  const gen = useRef(0) // tăng mỗi khi deps đổi: kết quả của lượt gọi trước đó (khung/mã cũ) về muộn thì bỏ

  // Lượt (gen) đang chờ server trả lời. Server chậm hoặc MT5 treo mà cứ gọi tiếp thì yêu cầu dồn lại không giới hạn:
  // trình duyệt chỉ mở 6 kết nối tới một máy chủ nên mọi yêu cầu khác nằm "pending", bộ nhớ tăng dần.
  const busy = useRef(0)

  const refresh = useCallback(async () => {
    const g = gen.current
    if (busy.current === g) return
    busy.current = g
    try {
      const value = await fnRef.current()
      if (g !== gen.current) return
      setData(value)
      setError(undefined)
    } catch (e) {
      if (g === gen.current) setError((e as Error).message)
    } finally {
      if (busy.current === g) busy.current = 0
    }
  }, [])

  useEffect(() => {
    gen.current++
    setData(undefined)
    refresh()
    const id = setInterval(refresh, ms)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, ms, ...deps])

  return { data, error, refresh }
}
