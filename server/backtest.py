"""Backtest: chạy lại đúng luật vào/ra lệnh của bot trên nến cũ của mã + khung đang chọn để xem lãi/lỗ.
Cùng cấu hình với bot (Kronos 400 nến x 8 kịch bản, Chronos xác nhận, bộ lọc kỹ thuật) nên chậm: khoảng 2 giây mỗi nến trên CPU,
vì vậy chạy nền và báo tiến độ. Chỉ để tham khảo: kết quả quá khứ không nói trước được tương lai.

Giả định: vào lệnh ở giá mở của nến ngay sau nến ra tín hiệu; chênh lệch mua/bán (spread) cố định bằng spread lúc
bấm chạy; một nến chạm cả SL lẫn TP thì tính là chạm SL; chưa tính phí hoa hồng, phí qua đêm và giới hạn lỗ ngày."""

import threading

from . import mt5_client as mt
from .bot import BotSettings
from .forecast import LOOKBACK, PATHS, chronos_quantiles, predicted_moves
from .strategy import AI_HORIZON, atr, confirmed, signal, ta_block

CHUNK = 16  # số nến mỗi lô Kronos: đủ lớn để nhanh, đủ nhỏ để tiến độ nhích đều

_lock = threading.Lock()
_stop = threading.Event()
_state = {"running": False, "done": 0, "total": 0, "result": None, "error": None}


def simulate(bars: list[dict], signals: dict[int, tuple[str | None, float]], spread: float, s: BotSettings) -> list[dict]:
    """bars: nến đã đóng (giá bid). signals[i] = (tín hiệu sau khi nến i đóng, ATR lúc đó). Trả về các lệnh đã đóng,
    lãi/lỗ tính bằng đơn vị giá. Tối đa 1 lệnh cùng lúc; tín hiệu ngược chiều thì đóng lệnh cũ rồi mở lệnh mới."""
    trades, pos = [], None

    def close(price, time, why):
        nonlocal pos
        gain = (price - pos["entry"]) * (1 if pos["side"] == "buy" else -1)
        trades.append({**pos, "exit": price, "close_time": time, "why": why, "profit": gain})
        pos = None

    for i in sorted(signals):
        sig, a = signals[i]
        bar = bars[i + 1]  # lệnh được gửi ngay sau khi nến i đóng -> khớp ở giá mở nến kế tiếp
        # Giá nến là bid. Mua vào và đóng lệnh bán khớp ở giá ask = bid + spread.
        if sig and pos and pos["side"] != sig:
            close(bar["open"] + (spread if pos["side"] == "sell" else 0), bar["time"], "reverse")
        if sig and not pos:
            d = 1 if sig == "buy" else -1
            entry = bar["open"] + (spread if sig == "buy" else 0)
            pos = {"time": bar["time"], "side": sig, "entry": entry,
                   "sl": entry - d * s.sl_atr * a, "tp": entry + d * s.tp_atr * a}
        if not pos:
            continue
        if pos["side"] == "buy":  # nến mở cửa nhảy qua SL thì khớp ở giá mở (xấu hơn SL)
            if bar["low"] <= pos["sl"]:
                close(min(pos["sl"], bar["open"]), bar["time"], "sl")
            elif bar["high"] >= pos["tp"]:
                close(pos["tp"], bar["time"], "tp")
        elif bar["high"] + spread >= pos["sl"]:
            close(max(pos["sl"], bar["open"] + spread), bar["time"], "sl")
        elif bar["low"] + spread <= pos["tp"]:
            close(pos["tp"], bar["time"], "tp")
    if pos:  # hết dữ liệu: lệnh còn mở tính theo giá đóng nến cuối
        close(bars[-1]["close"] + (spread if pos["side"] == "sell" else 0), bars[-1]["time"], "end")
    return trades


def summarize(trades: list[dict]) -> dict:
    """Thống kê từ danh sách lệnh (cùng đơn vị với trường profit)."""
    profits = [t["profit"] for t in trades]
    won = sum(p for p in profits if p > 0)
    lost = -sum(p for p in profits if p < 0)
    equity = peak = drawdown = 0.0
    for p in profits:
        equity += p
        peak = max(peak, equity)
        drawdown = max(drawdown, peak - equity)
    return {
        "trades": len(trades),
        "wins": sum(p > 0 for p in profits),
        "total": sum(profits),
        "avg": sum(profits) / len(profits) if profits else 0.0,
        "profit_factor": won / lost if lost else None,  # tổng lãi / tổng lỗ; None khi chưa có lệnh thua
        "max_drawdown": drawdown,
    }


def _run(tf: str, volume: float, n: int) -> dict | None:
    s = BotSettings()
    bars = mt.candles(tf, LOOKBACK + n + 1)[:-1]  # bỏ nến đang chạy
    idxs = list(range(LOOKBACK - 1, len(bars) - 1))  # nến ra tín hiệu; cần thêm nến kế tiếp để vào lệnh
    if len(idxs) < 20:
        raise mt.MT5Error("Chưa đủ nến cũ để backtest")
    _state["total"] = len(idxs)
    tick, account = mt.tick(), mt.account()
    spread = tick["ask"] - tick["bid"]
    money = mt.money_for_move(volume, 1.0)  # tiền lời/lỗ khi giá đi 1.0 với số lot này
    closes = [b["close"] for b in bars]

    chronos = {}
    for k in range(0, len(idxs), 200):  # Chronos nhanh: chạy trước, chia lô cho đỡ tốn RAM
        part = idxs[k:k + 200]
        q = chronos_quantiles([closes[i - LOOKBACK + 1:i + 1] for i in part], AI_HORIZON)
        chronos.update({i: float(q[j, -1, 1]) - closes[i] for j, i in enumerate(part)})

    # signals: đúng luật của bot (có bộ lọc kỹ thuật). unfiltered: chỉ cần hai AI cùng hướng, để so bộ lọc giúp hay hại
    signals, unfiltered, kronos_n = {}, {}, 0
    for k in range(0, len(idxs), CHUNK):
        if _stop.is_set():
            return None
        part = idxs[k:k + CHUNK]
        moves = predicted_moves(bars, tf, part, LOOKBACK, AI_HORIZON, samples=PATHS)
        for i in part:
            a = atr(bars[i - s.atr_period:i + 1], s.atr_period)
            sig = signal(moves[i], a, s.ai_min_atr)
            kronos_n += bool(sig)
            if sig and not confirmed(sig, chronos[i]):
                sig = None
            unfiltered[i] = (sig, a)
            if sig and ta_block(sig, bars[i - LOOKBACK + 1:i + 1]):  # cùng 400 nến đã đóng mà bot xét
                sig = None
            signals[i] = (sig, a)
        _state["done"] = k + len(part)

    def trades_of(sigs):
        trades = simulate(bars, sigs, spread, s)
        for t in trades:
            t["profit"] *= money
        return trades

    def count(sigs):
        return sum(sig is not None for sig, _ in sigs.values())

    trades = trades_of(signals)
    return {
        "symbol": mt.sym(), "tf": tf, "volume": volume, "currency": account["currency"], "spread": spread,
        "bars": len(idxs), "from": bars[idxs[0]]["time"], "to": bars[-1]["time"],
        "signals": {"kronos": kronos_n, "both": count(unfiltered), "ta": count(signals)},
        **summarize(trades),
        "no_filter": summarize(trades_of(unfiltered)),
        "list": trades[::-1][:200],  # mới nhất lên đầu
    }


def _work(symbol, tf, volume, n):
    try:
        with mt.using(symbol):
            _state["result"] = _run(tf, volume, n)
    except Exception as e:  # mất kết nối MT5, thiếu mô hình...: báo lên giao diện thay vì chết lặng
        _state["error"] = str(e)
    finally:
        _state["running"] = False


def start(tf: str, volume: float, n: int):
    with _lock:
        if _state["running"]:
            return
        _stop.clear()
        _state.update(running=True, done=0, total=n, result=None, error=None)
    threading.Thread(target=_work, args=(mt.sym(), tf, volume, n), daemon=True).start()  # mã của tab bấm chạy


def stop():
    _stop.set()


def status() -> dict:
    return dict(_state)
