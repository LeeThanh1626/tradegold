"""Gợi ý cài đặt luật nhiều khung cho mã đang chọn: chạy lại luật trên BARS nến M5 gần nhất với cả 6 cách kết hợp
khung hướng chính (H4 + H1, M30 + M15) và vùng (tắt, M30/M15, H4/H1), vào/ra lệnh như Backtest (SL 1.5×ATR,
TP 3×ATR, tín hiệu ngược thì đảo lệnh), rồi gợi ý cách có tổng lãi / tổng lỗ cao nhất (cần ít nhất MIN_TRADES lệnh).
Ở mỗi nến chỉ dùng nến đã đóng của từng khung (không nhìn trước). Chưa gồm AI (Kronos/Chronos) vì quá chậm.
Chạy nền trên nhiều tiến trình. Kết quả quá khứ không nói trước được tương lai, chỉ để tham khảo."""

import bisect
import os
import threading
from concurrent.futures import ProcessPoolExecutor, as_completed

from . import mt5_client as mt
from . import mtf
from .analysis import analyze
from .backtest import simulate, summarize
from .bot import BotSettings
from .strategy import atr

BARS = 6000  # nến M5 dùng để thử: khoảng 3 tuần với vàng, 3 tuần rưỡi với BTC
MIN_TRADES = 20  # ít lệnh hơn thì kết quả quá may rủi, không gợi ý
CHUNK = 100  # số nến mỗi phần việc giao cho một tiến trình
TF_SECONDS = {"M5": 300, "M15": 900, "M30": 1800, "H1": 3600, "H4": 14400}
LARGE = ("H4", "H1", "M30", "M15")

_lock = threading.Lock()
_stop = threading.Event()
_state = {"running": False, "done": 0, "total": 0, "result": None, "error": None}
_w = {}  # dữ liệu của tiến trình con


def _memo(store, fn):
    """Cùng một cửa sổ nến thì dùng lại kết quả: nến khung lớn chỉ đổi vài lần trong cả trăm nến M5."""
    def f(bars):
        key = (bars[0]["time"], bars[-1]["time"], len(bars))
        if key not in store:
            store[key] = fn(bars)
        return store[key]
    return f


def _init(data):
    _w["data"], _w["times"] = data, {tf: [b["time"] for b in bars] for tf, bars in data.items()}
    _w["an"] = _memo({}, analyze)
    _w["zn"] = _memo({}, lambda b: mtf._zones(b, _w["an"]))


def _facts(rng):
    """Số liệu luật cho các nến M5 trong rng, chỉ từ nến đã đóng trước lúc nến đó đóng."""
    data, times, out = _w["data"], _w["times"], {}
    for i in range(*rng):
        close_time = data["M5"][i]["time"] + TF_SECONDS["M5"]

        def closed(tf, close_time=close_time):
            j = bisect.bisect_right(times[tf], close_time - TF_SECONDS[tf])  # nến có time + độ dài <= lúc đóng
            return data[tf][max(0, j - mtf.BARS):j]

        out[i] = mtf.facts(closed, LARGE, LARGE, _w["an"], _w["zn"])
    return out


def _procs():
    return max(1, min(8, (os.cpu_count() or 2) // 2))  # chừa CPU cho bot và AI


def _run(n: int, procs: int) -> dict | None:
    m5 = mt.candles("M5", n + mtf.BARS + 2)[:-1]  # bỏ nến đang chạy
    data = {"M5": m5, **{tf: mt.candles(tf, n * 300 // TF_SECONDS[tf] + mtf.BARS + 2)[:-1] for tf in LARGE}}
    idxs = range(max(mtf.BARS, len(m5) - n) - 1, len(m5) - 1)  # cần thêm nến kế tiếp để vào lệnh
    if len(idxs) < 100:
        raise mt.MT5Error("Chưa đủ nến cũ để tìm cài đặt")
    _state["total"] = len(idxs)
    tick = mt.tick()
    spread, money, currency = tick["ask"] - tick["bid"], mt.money_for_move(0.01, 1.0), mt.account()["currency"]

    parts = [(a, min(a + CHUNK, idxs.stop)) for a in range(idxs.start, idxs.stop, CHUNK)]
    facts = {}
    if procs > 1:
        with ProcessPoolExecutor(procs, initializer=_init, initargs=(data,)) as pool:
            futures = [pool.submit(_facts, p) for p in parts]
            for fut in as_completed(futures):
                if _stop.is_set():
                    for f in futures:
                        f.cancel()
                    return None
                facts.update(fut.result())
                _state["done"] = len(facts)
    else:
        _init(data)
        for p in parts:
            if _stop.is_set():
                return None
            facts.update(_facts(p))
            _state["done"] = len(facts)

    s = BotSettings()
    combos = []
    for trend in mtf.TRENDS:
        for zone in mtf.ZONES:
            cfg = {"trend": trend, "zone": zone}
            sigs = {}
            for i, f in facts.items():
                r = mtf.rules(f, cfg)
                side = next((sd for sd in ("buy", "sell") if r[sd]["ok"]), None)
                sigs[i] = (side, atr(m5[i - s.atr_period - 1:i + 1], s.atr_period))
            trades = simulate(m5, sigs, spread, s)
            st = summarize(trades)
            tp = sum(t["why"] == "tp" for t in trades)
            combos.append({**cfg, "trades": st["trades"], "tp": tp, "tp_rate": tp / st["trades"] if trades else None,
                           "profit_factor": st["profit_factor"], "total": st["total"] * money,
                           "max_drawdown": st["max_drawdown"] * money})

    def score(c):
        pf = c["profit_factor"]
        return (pf if pf is not None else float("inf"), c["trades"])

    ok = [c for c in combos if c["trades"] >= MIN_TRADES]
    best = max(ok, key=score) if ok else None
    return {
        "symbol": mt.sym(), "bars": len(idxs), "from": m5[idxs.start]["time"], "to": m5[-1]["time"],
        "currency": currency, "volume": 0.01, "min_trades": MIN_TRADES,
        "best": {"trend": best["trend"], "zone": best["zone"]} if best else None,
        "combos": combos,
    }


def _work(symbol, n, procs):
    try:
        with mt.using(symbol):
            _state["result"] = _run(n, procs)
    except Exception as e:  # mất kết nối MT5...: báo lên giao diện thay vì chết lặng
        _state["error"] = str(e)
    finally:
        _state["running"] = False


def start(n: int = BARS, procs: int | None = None):
    with _lock:
        if _state["running"]:
            return
        _stop.clear()
        _state.update(running=True, done=0, total=n, result=None, error=None)
    threading.Thread(target=_work, args=(mt.sym(), n, procs or _procs()), daemon=True).start()  # mã của tab bấm chạy


def stop():
    _stop.set()


def status() -> dict:
    return dict(_state)
