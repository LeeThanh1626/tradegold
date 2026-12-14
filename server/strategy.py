"""Tín hiệu AI (Kronos) + ATR + bộ lọc kỹ thuật (EMA, RSI, cấu trúc thị trường).
Chỉ để minh hoạ, không phải khuyến nghị đầu tư."""

from .analysis import analyze


def atr(candles, period):
    trs = []
    for prev, c in zip(candles, candles[1:]):
        trs.append(max(c["high"] - c["low"], abs(c["high"] - prev["close"]), abs(c["low"] - prev["close"])))
    recent = trs[-period:]
    return sum(recent) / len(recent) if recent else 0.0


AI_HORIZON = 10  # so giá đóng Kronos dự đoán sau 10 nến với giá đóng nến cuối


def signal(move, atr_value, min_atr):
    """'buy'/'sell' nếu mức chênh Kronos dự đoán đi được ít nhất min_atr x ATR, còn lại None. Bot và backtest dùng chung."""
    if atr_value > 0 and move >= min_atr * atr_value:
        return "buy"
    if atr_value > 0 and move <= -min_atr * atr_value:
        return "sell"
    return None


def confirmed(sig, chronos_move, min_move=0.0):
    """Chronos có đoán cùng hướng với tín hiệu không (đoán đứng yên = không xác nhận),
    và đoán giá đi ít nhất min_move theo hướng đó."""
    d = chronos_move if sig == "buy" else -chronos_move
    return d > 0 and d >= min_move


def ai_signal(last_close, forecast_candles, atr_value, min_atr):
    """Tín hiệu Kronos sau AI_HORIZON nến, kèm mức chênh dự đoán.
    forecast_candles bắt đầu SAU nến đang chạy, mà nến đang chạy đã là nến thứ 1 sau nến đóng cuối,
    nên nến thứ AI_HORIZON nằm ở vị trí AI_HORIZON - 2 (cùng tầm nhìn với bảng So sánh AI)."""
    move = forecast_candles[AI_HORIZON - 2]["close"] - last_close
    return signal(move, atr_value, min_atr), move


EMA_FAST, EMA_SLOW = 9, 21  # cùng hai đường EMA vẽ trên biểu đồ
RSI_PERIOD, RSI_HIGH, RSI_LOW = 14, 70, 30


def ema(values, period):
    k, out = 2 / (period + 1), values[0]
    for v in values[1:]:
        out += (v - out) * k
    return out


def rsi(closes, period):
    """RSI tính bằng trung bình đơn của `period` lần đổi giá gần nhất (0–100; 50 khi giá đứng yên)."""
    changes = [b - a for a, b in zip(closes, closes[1:])][-period:]
    up, down = sum(c for c in changes if c > 0), -sum(c for c in changes if c < 0)
    return 100 * up / (up + down) if up + down else 50.0


def ta_block(sig, closed):
    """Bộ lọc kỹ thuật sau khi hai AI đã cùng hướng: trả về lý do KHÔNG vào lệnh `sig`, hoặc None nếu được vào.
    closed: các nến đã đóng. Bot và backtest dùng chung. Chặn khi một trong ba thứ sau ngược tín hiệu:
    EMA nhanh/chậm (xu hướng ngắn), RSI (không mua lúc quá mua, không bán lúc quá bán) và xu hướng theo lần phá
    cấu trúc BOS/CHoCH gần nhất (cùng nhãn xu hướng của nút Tự phân tích; chưa có xu hướng thì không chặn)."""
    buy = sig == "buy"
    closes = [b["close"] for b in closed]
    if (ema(closes, EMA_FAST) > ema(closes, EMA_SLOW)) != buy:
        return f"EMA{EMA_FAST} đang {'dưới' if buy else 'trên'} EMA{EMA_SLOW}"
    r = rsi(closes, RSI_PERIOD)
    if (r >= RSI_HIGH) if buy else (r <= RSI_LOW):
        return f"RSI {r:.0f} đang {'quá mua' if buy else 'quá bán'}"
    if analyze(closed)["trend"] == ("bear" if buy else "bull"):
        return f"cấu trúc thị trường đang {'giảm' if buy else 'tăng'}"
    return None

