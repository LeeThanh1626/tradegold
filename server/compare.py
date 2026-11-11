"""Bảng điểm so sánh các AI dự đoán trên nến cũ của mã + khung đang chọn.
Tại mỗi điểm thử, mô hình chỉ thấy CTX nến trước đó rồi đoán giá đóng sau HORIZON nến; so với giá thật."""

import threading

from . import config, mt5_client as mt
from .forecast import chronos_quantiles, predicted_moves

HORIZON = 10  # cùng tầm nhìn với tín hiệu AI của bot
POINTS = 100  # số điểm thử (100 nến đã đóng gần nhất có đủ 10 nến sau đó)
CTX = 256     # số nến mỗi mô hình được xem, như nhau cho công bằng

_lock = threading.Lock()
_cache: dict[tuple, dict] = {}


def _stats(pred: dict[int, float], actual: dict[int, float], baseline_mae: float | None, direction=True) -> dict:
    idxs = list(actual)
    mae = sum(abs(pred[i] - actual[i]) for i in idxs) / len(idxs)
    moves = [i for i in idxs if actual[i] != 0 and pred[i] != 0]
    hits = sum((pred[i] > 0) == (actual[i] > 0) for i in moves)
    return {
        "mae": mae,
        "dir_acc": hits / len(moves) if direction and moves else None,
        "vs_naive": 1 - mae / baseline_mae if baseline_mae else None,
    }


def score(tf: str) -> dict:
    bars = mt.candles(tf, CTX + POINTS + HORIZON)[:-1]  # bỏ nến đang chạy; điểm thử đầu là nến cuối của CTX nến đầu
    if len(bars) < CTX + HORIZON + 20:
        raise mt.MT5Error("Chưa đủ nến cũ để so sánh")
    key = (config.SYMBOL, tf, bars[-1]["time"])
    with _lock:  # bấm nhiều lần thì chờ lượt trước, dùng lại kết quả
        if key in _cache:
            return _cache[key]
        closes = [b["close"] for b in bars]
        idxs = list(range(CTX - 1, len(bars) - HORIZON))
        actual = {i: closes[i + HORIZON] - closes[i] for i in idxs}

        q = chronos_quantiles([closes[i - CTX + 1:i + 1] for i in idxs], HORIZON)
        chronos = {i: float(q[k, -1, 1]) - closes[i] for k, i in enumerate(idxs)}
        kronos = predicted_moves(bars, tf, idxs, CTX, HORIZON)
        naive = {i: 0.0 for i in idxs}

        base = _stats(naive, actual, None, direction=False)["mae"]
        result = {
            "symbol": config.SYMBOL,
            "tf": tf,
            "horizon": HORIZON,
            "points": len(idxs),
            "from": bars[idxs[0]]["time"],
            "to": bars[idxs[-1]]["time"],
            "models": {
                "kronos": _stats(kronos, actual, base),
                "chronos": _stats(chronos, actual, base),
                "naive": _stats(naive, actual, None, direction=False),
            },
        }
        _cache[key] = result
        return result
