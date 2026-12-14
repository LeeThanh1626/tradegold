import asyncio
import json
import os
import threading
import time
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, mt5_client as mt, mtf, updater
from .analysis import analyze
from .bot import bot

app = FastAPI(title="Trade Desk AI")

LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


class LocalOnly:
    """Chỉ nhận yêu cầu từ giao diện chạy trên chính máy này. Server không có đăng nhập, nên nếu không chặn thì
    trang web lạ đang mở trong trình duyệt (Origin khác) hoặc tên miền trỏ về 127.0.0.1 (Host khác) có thể
    bật bot, đóng lệnh, đọc số dư."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            headers = dict(scope["headers"])
            host = urlsplit("//" + headers.get(b"host", b"").decode("latin-1")).hostname
            origin = headers.get(b"origin")
            if host not in LOCAL_HOSTS or (origin and urlsplit(origin.decode("latin-1")).hostname not in LOCAL_HOSTS):
                if scope["type"] == "websocket":
                    return await send({"type": "websocket.close", "code": 1008})
                return await JSONResponse({"detail": "Chỉ dùng được từ máy này"}, 403)(scope, receive, send)
        await self.app(scope, receive, send)


class TabSymbol:
    """Mỗi tab trình duyệt xem/giao dịch một mã riêng, gửi kèm ?symbol= trong mọi yêu cầu và WebSocket.
    Không gửi thì dùng mã mặc định (config.SYMBOL)."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        symbol = None
        if scope["type"] in ("http", "websocket"):
            symbol = (parse_qs(scope.get("query_string", b"").decode("latin-1")).get("symbol") or [""])[0].strip()[:64]
        with mt.using(symbol or None):
            await self.app(scope, receive, send)


app.add_middleware(TabSymbol)
app.add_middleware(LocalOnly)


@app.exception_handler(mt.MT5Error)
def _mt5_error(_, exc):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.get("/api/overview")
def overview():
    """Gói dữ liệu cho dashboard. Không ném lỗi để UI luôn hiện được trạng thái."""
    try:
        return {
            "connected": True,
            "need_login": False,
            "error": None,
            "account": mt.account(),
            "tick": mt.tick(),
            "positions": mt.positions(),
            "bot": bot.status(),
            "magic": config.MAGIC,
        }
    except mt.NeedLogin as e:
        return {"connected": False, "need_login": True, "error": str(e), "saved": mt.saved_identity(),
                "bot": bot.status(), "magic": config.MAGIC}
    except mt.MT5Error as e:
        return {"connected": False, "need_login": False, "error": str(e), "saved": mt.saved_identity(),
                "bot": bot.status(), "magic": config.MAGIC}


_live_lock = threading.Lock()
_live: dict[str, tuple[float, str]] = {}  # mã -> (lúc hỏi, overview JSON)


def _live_json():
    """Overview dạng JSON cho WebSocket. Nhiều tab cùng mã thì dùng chung một lần hỏi MT5 mỗi 0.2 giây."""
    with _live_lock:
        at, data = _live.get(mt.sym(), (0.0, ""))
        if time.monotonic() - at >= 0.2:
            at, data = _live[mt.sym()] = (time.monotonic(), json.dumps(overview()))
        return data


@app.websocket("/ws")
async def live(socket: WebSocket):
    """Đẩy overview cho dashboard 4 lần/giây, chỉ gửi khi dữ liệu thay đổi."""
    await socket.accept()
    last = None
    try:
        while True:
            data = await asyncio.to_thread(_live_json)
            if data != last:
                await socket.send_text(data)
                last = data
            await asyncio.sleep(0.25)
    except WebSocketDisconnect:
        pass


@app.get("/api/candles")
def candles(tf: str = "M15", count: int = 300):
    return {"candles": mt.candles(tf, min(max(count, 50), 2000))}


_analysis: dict[tuple, tuple[int, dict]] = {}


@app.get("/api/analysis")
def analysis(tf: str = "M15", swing: int = 10):
    """Tự phân tích SMC trên 500 nến đã đóng gần nhất. Biểu đồ hỏi mỗi 30 giây; chưa có nến mới đóng thì trả kết quả cũ."""
    bars = mt.candles(tf, 501)[:-1]
    swing = min(max(swing, 3), 50)
    key, stamp = (mt.sym(), tf, swing), bars[-1]["time"] if bars else 0
    hit = _analysis.get(key)
    if not hit or hit[0] != stamp:
        hit = _analysis[key] = (stamp, analyze(bars, swing))
    return hit[1]


@app.get("/api/mtf")
def mtf_route():
    """Luật nhiều khung cho ô Đặt lệnh: từng điều kiện của MUA và BÁN."""
    return mtf.check()


class MtfIn(BaseModel):
    trend: str
    zone: str


@app.put("/api/mtf")
def mtf_settings(body: MtfIn):
    """Chọn khung hướng chính và bật/tắt điều kiện vùng cho mã của tab này (bot chạy mã này cũng dùng)."""
    try:
        mtf.save_settings(body.trend, body.zone)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return mtf.check()


@app.post("/api/mtf/tune")
def mtf_tune_start():
    """Tìm cài đặt luật tối ưu cho mã của tab này (chạy nền vài phút). Hỏi tiến độ bằng GET."""
    from . import mtf_tune
    mtf_tune.start()
    return mtf_tune.status()


@app.get("/api/mtf/tune")
def mtf_tune_status():
    from . import mtf_tune
    return mtf_tune.status()


@app.post("/api/mtf/tune/stop")
def mtf_tune_stop():
    from . import mtf_tune
    mtf_tune.stop()
    return mtf_tune.status()


@app.get("/api/forecast")
def forecast_route(tf: str = "M15", bars: int = 30, live: bool = False, model: str = "kronos"):
    """Dự đoán tương lai. model=kronos: nến OHLC; model=chronos: đường giá đóng. Lần gọi đầu chậm vì phải tải mô hình.
    live=true: tính cả nến đang chạy, đoán lại mỗi ~30 giây (dùng cho biểu đồ; Chronos luôn như vậy)."""
    from .forecast import LOOKBACK, chronos_forecast, forecast
    n = min(max(bars, 5), 60)
    try:
        data = mt.candles(tf, LOOKBACK + 1)
        return chronos_forecast(data, tf, n) if model == "chronos" else forecast(data, tf, n, live)
    except RuntimeError as e:
        raise HTTPException(503, str(e))


@app.get("/api/forecast/score")
def forecast_score(tf: str = "M15"):
    """Bảng điểm các AI trên 100 nến cũ (Kronos mất khoảng 10–20 giây)."""
    from .compare import score
    try:
        return score(tf)
    except RuntimeError as e:
        raise HTTPException(503, str(e))


class BacktestIn(BaseModel):
    tf: str
    volume: float = Field(gt=0)
    bars: int = Field(ge=50, le=2000)


@app.post("/api/backtest")
def backtest_start(body: BacktestIn):
    """Chạy lại luật của bot trên `bars` nến cũ (chạy nền, khoảng 2 giây mỗi nến). Hỏi tiến độ bằng GET."""
    from . import backtest
    if body.tf not in mt.TIMEFRAMES:
        raise HTTPException(400, "Khung thời gian không hợp lệ")
    backtest.start(body.tf, body.volume, body.bars)
    return backtest.status()


@app.get("/api/backtest")
def backtest_status():
    from . import backtest
    return backtest.status()


@app.post("/api/backtest/stop")
def backtest_stop():
    from . import backtest
    backtest.stop()
    return backtest.status()


@app.get("/api/history")
def history(days: int = 7):
    return mt.history(min(max(days, 1), 90))


@app.get("/api/symbols")
def symbols(q: str = ""):
    return mt.find_symbols(q)


class SymbolIn(BaseModel):
    symbol: str = Field(min_length=1)


@app.put("/api/symbol")
def set_symbol(body: SymbolIn):
    """Tab chọn mã mới: kiểm tra mã trên sàn và lưu làm mặc định cho tab mới. Bot và các tab khác giữ mã của chúng."""
    try:
        mt.set_symbol(body.symbol.strip())
    except mt.MT5Error as e:
        raise HTTPException(400, str(e))
    return {"symbol": body.symbol.strip()}


class LoginIn(BaseModel):
    login: int = Field(gt=0)
    password: str = Field(min_length=1)
    server: str = Field(min_length=1)
    remember: bool = True


@app.post("/api/login")
def login(body: LoginIn):
    try:
        return mt.login(body.login, body.password, body.server.strip(), body.remember)
    except mt.MT5Error as e:
        raise HTTPException(400, str(e))


@app.post("/api/logout")
def logout():
    bot.stop()
    mt.logout()
    return {"ok": True}


class OrderIn(BaseModel):
    side: str = Field(pattern="^(buy|sell)$")
    volume: float = Field(gt=0)
    sl: float = 0
    tp: float = 0


@app.post("/api/order")
def order(o: OrderIn):
    return mt.market_order(o.side, o.volume, o.sl, o.tp)


@app.post("/api/positions/{ticket}/close")
def close(ticket: int):
    return mt.close_position(ticket)


@app.post("/api/positions/close-all")
def close_all():
    closed, errors = [], []
    for p in mt.positions():
        try:
            mt.close_position(p["ticket"])
            closed.append(p["ticket"])
        except mt.MT5Error as e:
            errors.append(f"#{p['ticket']}: {e}")
    return {"closed": closed, "errors": errors}


@app.post("/api/bot/start")
def bot_start():
    bot.start()
    return bot.status()


@app.post("/api/bot/stop")
def bot_stop():
    bot.stop()
    return bot.status()


class BotSettingsIn(BaseModel):
    timeframe: str
    volume: float = Field(gt=0)
    max_daily_loss_pct: float
    ignore_daily_loss: bool
    signal: str = "kronos"
    confirm: str = "bolt"
    confirm_min_atr: float = 0.0
    sl_atr: float = 1.5
    tp_atr: float = 3.0


@app.put("/api/bot/settings")
def bot_settings(body: BotSettingsIn):
    try:
        bot.update(body.timeframe, body.volume, body.max_daily_loss_pct, body.ignore_daily_loss, body.signal,
                   body.confirm, body.confirm_min_atr, body.sl_atr, body.tp_atr)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return bot.status()


@app.get("/api/bot/plan")
def bot_plan(tf: str = "M15", volume: float = 0.01, sl_atr: float | None = None, tp_atr: float | None = None):
    """Tính trước cho khung + số lot + SL/TP đang nhập: SL/TP, tiền lỗ/lời nếu chạm, ký quỹ."""
    if tf not in mt.TIMEFRAMES or volume <= 0 or (sl_atr or 1) <= 0 or (tp_atr or 1) <= 0:
        raise HTTPException(400, "Khung, số lot hoặc SL/TP không hợp lệ")
    return bot.plan(tf, volume, sl_atr, tp_atr)


@app.get("/api/bot/logs")
def bot_logs():
    return list(bot.logs)



@app.get("/api/update")
def update_status():
    return updater.status()


def _exit_for_update():
    bot.stop()  # lệnh đang mở vẫn còn trên sàn với SL/TP
    os._exit(0)


@app.post("/api/update/install")
def update_install():
    try:
        return updater.install(_exit_for_update)
    except ValueError as e:
        raise HTTPException(400, str(e))

dist = config.RESOURCE_DIR / "web" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")
