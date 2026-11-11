"""Tín hiệu AI (Kronos) + ATR. Chỉ để minh hoạ, không phải khuyến nghị đầu tư."""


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


def confirmed(sig, chronos_move):
    """Chronos có đoán cùng hướng với tín hiệu của Kronos không (đoán đứng yên = không xác nhận)."""
    return chronos_move > 0 if sig == "buy" else chronos_move < 0


def ai_signal(last_close, forecast_candles, atr_value, min_atr):
    """Tín hiệu Kronos sau AI_HORIZON nến, kèm mức chênh dự đoán.
    forecast_candles bắt đầu SAU nến đang chạy, mà nến đang chạy đã là nến thứ 1 sau nến đóng cuối,
    nên nến thứ AI_HORIZON nằm ở vị trí AI_HORIZON - 2 (cùng tầm nhìn với bảng So sánh AI)."""
    move = forecast_candles[AI_HORIZON - 2]["close"] - last_close
    return signal(move, atr_value, min_atr), move

