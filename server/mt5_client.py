"""Lớp bọc mỏng quanh thư viện MetaTrader5. Mọi lời gọi đi qua một khoá vì thư viện không an toàn đa luồng."""

import threading
import time
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone

import MetaTrader5 as mt5

from . import config

_lock = threading.RLock()

# Mã của lời gọi hiện tại: mỗi tab trình duyệt gửi mã riêng (?symbol=), bot/backtest dùng mã lúc được bật.
# Không đặt thì dùng mã mặc định config.SYMBOL (lưu trong .env).
_symbol: ContextVar[str | None] = ContextVar("symbol", default=None)


def sym() -> str:
    return _symbol.get() or config.SYMBOL


@contextmanager
def using(symbol: str | None):
    """Chạy khối lệnh với mã `symbol` (None: giữ mã hiện tại)."""
    token = _symbol.set(symbol or sym())
    try:
        yield
    finally:
        _symbol.reset(token)

TIMEFRAMES = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "M30": mt5.TIMEFRAME_M30,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
    "D1": mt5.TIMEFRAME_D1,
}


class MT5Error(Exception):
    pass


class NeedLogin(MT5Error):
    """Chưa có tài khoản nào để dùng -> web hiện màn hình đăng nhập."""


# Thông tin đăng nhập từ .env hoặc từ form web. Không có thì dùng tài khoản đang mở sẵn trong terminal MT5.
_creds = {"login": config.MT5_LOGIN, "password": config.MT5_PASSWORD, "server": config.MT5_SERVER}
_logged_out = False  # bấm Đăng xuất trên web -> không tự kết nối lại cho tới khi đăng nhập


def _has_creds():
    return bool(_creds["login"] and _creds["password"] and _creds["server"])


def saved_identity():
    """Số tài khoản + server đã dùng gần nhất (không có mật khẩu) để điền sẵn form đăng nhập."""
    return {"login": _creds["login"] or None, "server": _creds["server"]}


def _friendly(err):
    code, msg = err
    if "not found" in msg.lower():
        return "Máy này chưa cài MetaTrader 5. Tải tại metatrader5.com, cài xong rồi đăng nhập lại."
    if code == -6 or "authorization" in msg.lower():
        return "Sai số tài khoản, mật khẩu hoặc máy chủ."
    return f"Không kết nối được MT5: {msg} ({code})"


def _reject_live(acc):
    if acc.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO and not config.ALLOW_LIVE:
        mt5.shutdown()
        raise NeedLogin("Đây là tài khoản THẬT. Đặt ALLOW_LIVE=true trong .env nếu bạn chắc chắn muốn dùng.")


def connect():
    global _symbols
    with _lock:
        _symbols = (0.0, ())  # tài khoản/sàn có thể đã đổi -> bỏ danh sách mã đã nhớ
        if _logged_out:
            raise NeedLogin("Đã đăng xuất")
        if _has_creds():
            kwargs = dict(login=_creds["login"], password=_creds["password"], server=_creds["server"], timeout=30000)
        else:
            kwargs = dict(timeout=30000)  # gắn vào tài khoản đang đăng nhập trong terminal
        ok = mt5.initialize(config.MT5_PATH, **kwargs) if config.MT5_PATH else mt5.initialize(**kwargs)
        if not ok:
            msg = _friendly(mt5.last_error())
            raise MT5Error(msg) if _has_creds() else NeedLogin(msg)
        acc = mt5.account_info()
        if acc is None:
            mt5.shutdown()
            raise NeedLogin("Terminal MT5 chưa đăng nhập tài khoản nào")
        _reject_live(acc)
        if mt5.symbol_info(config.SYMBOL) is None:  # sàn đặt tên khác (XAUUSDm, XAUUSD.r, GOLD...) -> tự dò
            found = mt5.symbols_get("XAUUSD*") or mt5.symbols_get("GOLD*") or ()
            if found:
                config.SYMBOL = min((s.name for s in found), key=len)
        for _ in range(20):  # terminal vừa mở còn đang tải danh sách symbol -> chờ tối đa ~10 giây
            if mt5.symbol_select(config.SYMBOL, True):
                break
            time.sleep(0.5)
        else:
            exists = mt5.symbol_info(config.SYMBOL) is not None
            gold = [s.name for s in mt5.symbols_get("*XAU*,*GOLD*") or ()][:6]
            mt5.shutdown()
            if exists:
                raise MT5Error(f"Terminal MT5 chưa sẵn sàng với '{config.SYMBOL}', đang thử lại...")
            hint = ", ".join(gold) if gold else "XAUUSDm, GOLD"
            raise MT5Error(f"Sàn không có symbol '{config.SYMBOL}'. Sửa SYMBOL trong .env (sàn này có: {hint}).")


_retry_at = 0.0
_last_exc = MT5Error("")


def _ensure():
    """Kết nối lại khi cần, nhưng sau một lần lỗi thì chờ 3 giây mới thử lại (WebSocket gọi 4 lần/giây)."""
    global _retry_at, _last_exc
    if _logged_out:
        raise NeedLogin("Đã đăng xuất")
    term = mt5.terminal_info()
    acc = mt5.account_info() if term is not None else None
    if acc is not None:
        _reject_live(acc)  # kiểm tra mỗi lần gọi: đổi sang tài khoản thật ngay trong terminal cũng bị chặn
        if not term.connected:
            raise MT5Error("Terminal MT5 mất kết nối tới máy chủ của sàn. Kiểm tra mạng, giá đang hiện có thể đã cũ.")
        return
    if time.monotonic() < _retry_at:
        raise _last_exc
    try:
        connect()
    except MT5Error as e:
        _retry_at = time.monotonic() + 3
        _last_exc = e
        raise


def login(login: int, password: str, server: str, remember: bool):
    """Đăng nhập từ web. Lỗi thì quay về màn hình đăng nhập. remember=True thì lưu mật khẩu vào .env."""
    global _retry_at, _logged_out
    with _lock:
        mt5.shutdown()
        _creds.update(login=login, password=password, server=server)
        _logged_out = False
        _retry_at = 0.0
        try:
            connect()
        except MT5Error as e:
            _creds["password"] = ""
            _logged_out = True
            raise MT5Error(str(e)) from e
        config.save_credentials(login, password if remember else "", server)
        return account()


def logout():
    """Ngắt MT5 và quên mật khẩu (cả trong .env); giữ số tài khoản + server để điền sẵn lần sau."""
    global _logged_out
    with _lock:
        mt5.shutdown()
        _creds["password"] = ""
        _logged_out = True
        config.save_credentials(_creds["login"], "", _creds["server"])


_symbols = (0.0, ())  # (lúc tải, danh sách mã của sàn): nhớ 30 giây để mỗi phím gõ không phải tải lại hàng nghìn mã


def find_symbols(q: str, limit: int = 50):
    """Tìm mã theo tên/mô tả để chọn trên web. q rỗng -> các mã trong Market Watch (mã vàng lên đầu)."""
    global _symbols
    q = q.strip().upper()
    with _lock:
        _ensure()
        if time.monotonic() - _symbols[0] > 30:
            _symbols = (time.monotonic(), mt5.symbols_get() or ())
        rows = _symbols[1]
    if q:
        found = [s for s in rows if q in s.name.upper() or q in s.description.upper()]
        found.sort(key=lambda s: (not s.name.upper().startswith(q), len(s.name), s.name))
    else:
        found = [s for s in rows if s.visible]
        found.sort(key=lambda s: (s.name != sym(), not ("XAU" in s.name or "GOLD" in s.name.upper()), s.name))
    return {"current": sym(), "symbols": [{"name": s.name, "desc": s.description} for s in found[:limit]]}


def set_symbol(name: str):
    """Kiểm tra mã có trên sàn, thêm vào Market Watch và lưu làm mã mặc định cho tab mới / lần mở sau.
    Tab đang mở giữ mã riêng của nó; lệnh đang mở của mã khác vẫn để nguyên."""
    global _symbols
    with _lock:
        _ensure()
        if mt5.symbol_info(name) is None or not mt5.symbol_select(name, True):
            raise MT5Error(f"Sàn không có mã '{name}'")
        _symbols = (0.0, ())  # mã vừa chọn mới được thêm vào Market Watch
        config.SYMBOL = name
        config.save_symbol(name)


def symbol_info():
    with _lock:
        _ensure()
        info = mt5.symbol_info(sym())
        if info is None:
            raise MT5Error(f"Không lấy được thông tin {sym()}")
        return info


def _tick(symbol):
    t = mt5.symbol_info_tick(symbol)
    if t is None:
        raise MT5Error(f"Không lấy được giá {symbol}")
    return t


def algo_trading_on():
    """Nút Algo Trading trên thanh công cụ MT5 có đang bật không (tắt thì sàn từ chối mọi lệnh của bot)."""
    with _lock:
        _ensure()
        return bool(mt5.terminal_info().trade_allowed)


def margin_for(volume: float):
    """Ký quỹ sàn giữ khi mở lệnh `volume` lot ở giá hiện tại."""
    with _lock:
        _ensure()
        t = _tick(sym())
        return mt5.order_calc_margin(mt5.ORDER_TYPE_BUY, sym(), float(volume), t.ask) or 0.0


def money_for_move(volume: float, distance: float):
    """Tiền lời/lỗ khi giá đi `distance` với `volume` lot. Dùng hàm tính của MT5 vì tick_value một số sàn báo sai."""
    with _lock:
        _ensure()
        t = _tick(sym())
        return abs(mt5.order_calc_profit(mt5.ORDER_TYPE_BUY, sym(), float(volume), t.ask, t.ask + distance) or 0.0)


def account():
    with _lock:
        _ensure()
        a = mt5.account_info()
        return {
            "login": a.login,
            "name": a.name,
            "server": a.server,
            "currency": a.currency,
            "leverage": a.leverage,
            "balance": a.balance,
            "equity": a.equity,
            "profit": a.profit,
            "margin": a.margin,
            "margin_free": a.margin_free,
            "margin_level": a.margin_level,
            "is_demo": a.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO,
        }


def tick():
    with _lock:
        _ensure()
        t = mt5.symbol_info_tick(sym())
        info = mt5.symbol_info(sym())
        if t is None or info is None:
            raise MT5Error("Không lấy được giá")
        return {
            "symbol": sym(),
            "bid": t.bid,
            "ask": t.ask,
            "time": t.time,
            "spread": round((t.ask - t.bid) / info.point),
            "digits": info.digits,
            "volume_min": info.volume_min,
            "volume_max": info.volume_max,
            "volume_step": info.volume_step,
        }


def candles(timeframe: str, count: int):
    if timeframe not in TIMEFRAMES:
        raise MT5Error(f"Khung thời gian không hợp lệ: {timeframe}")
    with _lock:
        _ensure()
        rates = mt5.copy_rates_from_pos(sym(), TIMEFRAMES[timeframe], 0, count)
        if rates is None:
            raise MT5Error(f"Không lấy được nến: {mt5.last_error()}")
        return [
            {"time": int(r["time"]), "open": float(r["open"]), "high": float(r["high"]),
             "low": float(r["low"]), "close": float(r["close"]), "volume": int(r["tick_volume"])}
            for r in rates
        ]


def positions():
    with _lock:
        _ensure()
        rows = mt5.positions_get(symbol=sym()) or ()
        return [
            {
                "ticket": p.ticket,
                "side": "buy" if p.type == mt5.POSITION_TYPE_BUY else "sell",
                "volume": p.volume,
                "price_open": p.price_open,
                "price_current": p.price_current,
                "sl": p.sl,
                "tp": p.tp,
                "profit": p.profit,
                "swap": p.swap,
                "time": p.time,
                "magic": p.magic,
                "comment": p.comment,
            }
            for p in rows
        ]


def history(days: int, all_symbols: bool = False):
    with _lock:
        _ensure()
        now = datetime.now(timezone.utc)
        deals = mt5.history_deals_get(now - timedelta(days=days), now + timedelta(days=1)) or ()
        return [
            {
                "ticket": d.ticket,
                "position": d.position_id,
                "time": d.time,
                # deal đóng lệnh BUY là SELL và ngược lại -> đảo lại để hiện chiều của vị thế
                "side": "sell" if d.type == mt5.DEAL_TYPE_BUY else "buy",
                "volume": d.volume,
                "price": d.price,
                "profit": d.profit + d.swap + d.commission,
                "magic": d.magic,
                "comment": d.comment,
            }
            for d in reversed(deals)
            if (all_symbols or d.symbol == sym()) and d.entry == mt5.DEAL_ENTRY_OUT
        ]


def _filling_mode(info):
    # bit 1 = FOK, bit 2 = IOC (SYMBOL_FILLING_*)
    if info.filling_mode & 1:
        return mt5.ORDER_FILLING_FOK
    if info.filling_mode & 2:
        return mt5.ORDER_FILLING_IOC
    return mt5.ORDER_FILLING_RETURN


def _send(request):
    result = mt5.order_send(request)
    if result is None:
        raise MT5Error(f"Gửi lệnh thất bại: {mt5.last_error()}")
    if result.retcode != mt5.TRADE_RETCODE_DONE:
        raise MT5Error(f"Sàn từ chối lệnh ({result.retcode}): {result.comment}")
    return {"order": result.order, "price": result.price, "volume": result.volume}


def market_order(side: str, volume: float, sl: float = 0.0, tp: float = 0.0,
                 magic: int = 0, comment: str = "manual"):
    if side not in ("buy", "sell"):
        raise MT5Error("side phải là buy hoặc sell")
    with _lock:
        _ensure()
        info = symbol_info()
        t = _tick(sym())
        is_buy = side == "buy"
        return _send({
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": sym(),
            "volume": float(volume),
            "type": mt5.ORDER_TYPE_BUY if is_buy else mt5.ORDER_TYPE_SELL,
            "price": t.ask if is_buy else t.bid,
            "sl": round(float(sl or 0), info.digits),
            "tp": round(float(tp or 0), info.digits),
            "deviation": 30,
            "magic": magic,
            "comment": comment,
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": _filling_mode(info),
        })


def close_position(ticket: int):
    with _lock:
        _ensure()
        found = mt5.positions_get(ticket=ticket)
        if not found:
            raise MT5Error(f"Không tìm thấy vị thế #{ticket}")
        p = found[0]
        info = mt5.symbol_info(p.symbol)
        t = _tick(p.symbol)
        is_buy = p.type == mt5.POSITION_TYPE_BUY
        return _send({
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": p.symbol,
            "volume": p.volume,
            "type": mt5.ORDER_TYPE_SELL if is_buy else mt5.ORDER_TYPE_BUY,
            "position": p.ticket,
            "price": t.bid if is_buy else t.ask,
            "deviation": 30,
            "magic": p.magic,
            "comment": "close",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": _filling_mode(info),
        })
