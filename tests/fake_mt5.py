"""MetaTrader5 giả: đủ các hàm server/mt5_client.py gọi, giá chạy theo hàm sin của thời gian.
Dùng để chạy test và xem giao diện mà không cần terminal thật và không gửi lệnh nào lên sàn."""

import math
import time
from types import SimpleNamespace as NS

# Giá trị không cần giống thư viện thật; khung thời gian = số giây cho tiện sinh nến
TIMEFRAME_M1, TIMEFRAME_M5, TIMEFRAME_M15, TIMEFRAME_M30 = 60, 300, 900, 1800
TIMEFRAME_H1, TIMEFRAME_H4, TIMEFRAME_D1 = 3600, 14400, 86400
ACCOUNT_TRADE_MODE_DEMO, ACCOUNT_TRADE_MODE_REAL = 0, 2
POSITION_TYPE_BUY, POSITION_TYPE_SELL = 0, 1
ORDER_TYPE_BUY, ORDER_TYPE_SELL = 0, 1
DEAL_TYPE_BUY, DEAL_TYPE_SELL = 0, 1
DEAL_ENTRY_IN, DEAL_ENTRY_OUT = 0, 1
TRADE_ACTION_DEAL, ORDER_TIME_GTC = 1, 0
ORDER_FILLING_FOK, ORDER_FILLING_IOC, ORDER_FILLING_RETURN = 0, 1, 2
TRADE_RETCODE_DONE = 10009

SYMBOLS = {  # tên: (mô tả, số chữ số thập phân, giá gốc)
    "XAUUSD": ("Gold vs US Dollar", 2, 4000.0),
    "XAGUSD": ("Silver vs US Dollar", 3, 48.0),
    "EURUSD": ("Euro vs US Dollar", 5, 1.08),
}
CONTRACT = 100  # 1 lot = 100 đơn vị, cho mọi mã

state = NS()


def reset():
    """Về trạng thái ban đầu: terminal chưa mở kết nối, tài khoản demo 10.000 USD, chưa có lệnh."""
    state.ready = False      # đã initialize() chưa
    state.demo = True        # False = terminal đang đăng nhập tài khoản thật
    state.connected = True   # terminal có nối được tới máy chủ sàn không
    state.algo = True        # nút Algo Trading
    state.has_tick = True    # False = sàn không trả giá
    state.reject = 0         # số lệnh kế tiếp bị sàn từ chối (requote)
    state.balance = 10_000.0
    state.positions = []
    state.deals = []
    state.ticket = 1000


reset()


def _price(symbol, t):
    base = SYMBOLS[symbol][2]
    return base * (1 + 0.004 * math.sin(t / 5400) + 0.0012 * math.sin(t / 420) + 0.0003 * math.sin(t / 37))


def _pnl(p, price):
    return (price - p.price_open) * p.volume * CONTRACT * (1 if p.type == POSITION_TYPE_BUY else -1)


def initialize(*args, **kwargs):
    state.ready = True
    return True


def shutdown():
    state.ready = False


def last_error():
    return 1, "Success"


def terminal_info():
    return NS(connected=state.connected, trade_allowed=state.algo) if state.ready else None


def account_info():
    if not state.ready:
        return None
    profit = sum(p.profit for p in positions_get())
    margin = sum(p.price_open * p.volume for p in state.positions)
    equity = state.balance + profit
    return NS(login=12345678, name="Tài khoản giả", server="Fake-Demo", currency="USD", leverage=100,
              balance=state.balance, equity=equity, profit=profit, margin=margin, margin_free=equity - margin,
              margin_level=equity / margin * 100 if margin else 0.0,
              trade_mode=ACCOUNT_TRADE_MODE_DEMO if state.demo else ACCOUNT_TRADE_MODE_REAL)


def symbol_info(name):
    if name not in SYMBOLS:
        return None
    desc, digits, _ = SYMBOLS[name]
    return NS(name=name, description=desc, digits=digits, point=10 ** -digits, visible=True, filling_mode=1,
              volume_min=0.01, volume_max=100.0, volume_step=0.01)


def symbol_info_tick(name):
    if name not in SYMBOLS or not state.has_tick:
        return None
    bid = round(_price(name, time.time()), SYMBOLS[name][1])
    return NS(bid=bid, ask=round(bid + 20 * 10 ** -SYMBOLS[name][1], SYMBOLS[name][1]), time=int(time.time()))


def symbol_select(name, enable=True):
    return name in SYMBOLS


def symbols_get(group=None):
    return tuple(symbol_info(n) for n in SYMBOLS)


def positions_get(symbol=None, ticket=None):
    rows = []
    for p in state.positions:
        if symbol not in (None, p.symbol) or ticket not in (None, p.ticket):
            continue
        price = _price(p.symbol, time.time())
        rows.append(NS(**vars(p), price_current=price, profit=_pnl(p, price), swap=0.0))
    return tuple(rows)


def history_deals_get(date_from, date_to):
    return tuple(state.deals)


def copy_rates_from_pos(symbol, timeframe, start, count):
    now = time.time()
    last = int(now // timeframe) * timeframe
    rates = []
    for i in range(count):
        t = last - (count - 1 - i) * timeframe
        o, c = _price(symbol, t), _price(symbol, min(t + timeframe, now))
        wick = abs(c - o) * 0.4 + SYMBOLS[symbol][2] * 0.0002
        done = min(now - t, timeframe) / timeframe  # nến đang chạy mới có một phần khối lượng
        rates.append({"time": t, "open": o, "high": max(o, c) + wick, "low": min(o, c) - wick, "close": c,
                      "tick_volume": int((300 + 200 * math.sin(t / 900)) * done)})
    return rates


def order_calc_margin(order_type, symbol, volume, price):
    return price * volume * CONTRACT / 100


def order_calc_profit(order_type, symbol, volume, price_open, price_close):
    return (price_close - price_open) * volume * CONTRACT


def order_send(request):
    if state.reject:
        state.reject -= 1
        return NS(retcode=10004, comment="Requote", order=0, price=0.0, volume=0.0)
    state.ticket += 1
    if "position" in request:  # đóng vị thế -> ghi deal vào lịch sử
        p = next(p for p in state.positions if p.ticket == request["position"])
        state.positions.remove(p)
        profit = _pnl(p, request["price"])
        state.balance += profit
        state.deals.append(NS(ticket=state.ticket, position_id=p.ticket, time=int(time.time()), type=request["type"],
                              volume=p.volume, price=request["price"], profit=profit, swap=0.0, commission=0.0,
                              magic=p.magic, comment=request["comment"], symbol=p.symbol, entry=DEAL_ENTRY_OUT))
    else:
        state.positions.append(NS(ticket=state.ticket, symbol=request["symbol"], type=request["type"],
                                  volume=request["volume"], price_open=request["price"], sl=request["sl"],
                                  tp=request["tp"], time=int(time.time()), magic=request["magic"],
                                  comment=request["comment"]))
    return NS(retcode=TRADE_RETCODE_DONE, comment="Done", order=state.ticket, price=request["price"],
              volume=request["volume"])
