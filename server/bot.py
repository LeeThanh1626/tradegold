"""Bot AI duy nhất: Kronos ra tín hiệu mua/bán, Chronos xác nhận (hai AI phải cùng hướng), rồi bộ lọc kỹ thuật
(EMA, RSI, cấu trúc thị trường) không ngược tín hiệu thì mới vào lệnh.
Người dùng chỉ chọn khung và số lot, còn lại bot tự tính. Chỉ để minh hoạ, không phải khuyến nghị đầu tư."""

import threading
import time
from collections import deque
from dataclasses import asdict, dataclass, replace

from . import config, mt5_client as mt
from .forecast import LOOKBACK, chronos_quantiles, forecast
from .strategy import AI_HORIZON, ai_signal, atr, confirmed, ta_block


@dataclass(frozen=True)
class BotSettings:
    """Người dùng chỉnh timeframe, volume và giới hạn lỗ ngày. AI quyết định chiều lệnh; các mức còn lại cố định."""
    timeframe: str = "M15"
    volume: float = 0.01  # lot mỗi lệnh; 0.01 lot vàng = 1 ounce
    atr_period: int = 14
    sl_atr: float = 1.5  # SL = 1.5 x ATR
    tp_atr: float = 3.0  # TP = 3 x ATR
    max_positions: int = 1
    max_daily_loss_pct: float = 3.0  # lỗ trong ngày vượt mức này thì bot ngừng vào lệnh
    ignore_daily_loss: bool = False  # True: bỏ qua giới hạn lỗ ngày, lỗ bao nhiêu bot vẫn vào lệnh
    ai_min_atr: float = 0.5  # AI dự đoán giá đi ít nhất 0.5 x ATR sau 10 nến thì vào lệnh


class Bot:
    def __init__(self):
        self.settings = BotSettings()
        self.symbol = None  # mã bot đang giao dịch: mã của tab bấm bật bot
        self.running = False
        self.last_signal = None
        self.last_bar_time = None
        self.warning = None  # lý do bot đang không vào lệnh được, hiện trên giao diện
        self.logs = deque(maxlen=300)
        self._stop = threading.Event()
        self._thread = None
        self._try_bar = None  # nến đang thử vào lệnh và số lần đã thử
        self._tries = 0

    def log(self, msg, level="info"):
        self.logs.appendleft({"time": int(time.time()), "level": level, "msg": msg})

    def status(self):
        return {
            "running": self.running,
            "symbol": self.symbol if self.running else None,
            "last_signal": self.last_signal,
            "last_bar_time": self.last_bar_time,
            "warning": self.warning if self.running else None,
            "settings": asdict(self.settings),
        }

    def update(self, timeframe: str, volume: float, max_daily_loss_pct: float, ignore_daily_loss: bool):
        if timeframe not in mt.TIMEFRAMES:
            raise ValueError("Khung thời gian không hợp lệ")
        if not 0 < max_daily_loss_pct <= 100:
            raise ValueError("Lỗ tối đa mỗi ngày phải lớn hơn 0 và không quá 100%")
        with self._symbol():
            info = mt.symbol_info()
        steps = round(volume / info.volume_step)
        if not info.volume_min <= volume <= info.volume_max or abs(steps * info.volume_step - volume) > 1e-9:
            raise ValueError(f"Số lot phải từ {info.volume_min} tới {info.volume_max}, bước {info.volume_step}")
        self.settings = replace(self.settings, timeframe=timeframe, volume=round(volume, 2),
                                max_daily_loss_pct=max_daily_loss_pct, ignore_daily_loss=ignore_daily_loss)
        self.last_bar_time = None  # đổi khung -> xét lại ngay nến đã đóng gần nhất
        loss = "bỏ qua giới hạn lỗ ngày" if ignore_daily_loss else f"lỗ tối đa {max_daily_loss_pct:g}%/ngày"
        self.log(f"Cài đặt: khung {timeframe}, {self.settings.volume} lot mỗi lệnh, {loss}")

    def plan(self, timeframe: str, volume: float):
        """Tự tính từ khung + số lot: khoảng SL/TP theo ATR, tiền lỗ/lời nếu chạm, ký quỹ."""
        with self._symbol():
            return self._plan(timeframe, volume)

    def _symbol(self):
        """Đang chạy: tính theo mã của bot (tab đang xem mã khác vẫn thấy đúng số của bot). Đang tắt: mã của tab."""
        return mt.using(self.symbol if self.running else None)

    def _plan(self, timeframe, volume):
        s = self.settings
        closed = mt.candles(timeframe, s.atr_period + 2)[:-1]
        a = atr(closed, s.atr_period)
        acc = mt.account()
        sl_money = mt.money_for_move(volume, s.sl_atr * a)
        return {
            "atr": a,
            "sl_distance": s.sl_atr * a,
            "tp_distance": s.tp_atr * a,
            "sl_money": sl_money,
            "tp_money": mt.money_for_move(volume, s.tp_atr * a),
            "sl_pct": sl_money / acc["equity"] * 100 if acc["equity"] else 0,
            "margin": mt.margin_for(volume),
            "margin_free": acc["margin_free"],
            "currency": acc["currency"],
        }

    def start(self):
        if self.running:
            return
        # Mỗi lần bật một cờ dừng riêng: luồng cũ còn đang dở bước vẫn thấy cờ của nó đã bật và tự thoát,
        # không chạy song song với luồng mới (2 luồng sẽ vào lệnh trùng)
        self._stop = threading.Event()
        self.symbol = mt.sym()
        self.running = True
        self.last_bar_time = None
        self.warning = None
        self._thread = threading.Thread(target=self._loop, args=(self._stop, self.symbol), daemon=True)
        self._thread.start()
        self.log(f"Bot AI đã BẬT trên {self.symbol}")

    def stop(self):
        if not self.running:
            return
        self.running = False
        self._stop.set()
        self.log("Bot AI đã TẮT")

    def _loop(self, stop, symbol):
        with mt.using(symbol):
            self._run(stop)

    def _run(self, stop):
        while not stop.is_set():
            try:
                self._step(stop)
            except Exception as e:  # lỗi mạng/sàn không được làm chết bot
                msg = f"Lỗi: {e}"
                if not self.logs or self.logs[0]["msg"] != msg:  # mất kết nối: cùng một lỗi mỗi 5 giây -> ghi một lần
                    self.log(msg, "error")
            stop.wait(5)

    def _warn(self, msg):
        if msg != self.warning:  # chỉ ghi nhật ký khi lý do thay đổi, tránh lặp mỗi 5 giây
            self.log(msg, "warn")
        self.warning = msg

    def _daily_loss_hit(self, acc, now):
        """now: giờ server của tick mới nhất, cùng hệ giờ với thời gian deal. Tính trên cả tài khoản (mọi mã)."""
        start_of_day = now - now % 86400
        realized = sum(d["profit"] for d in mt.history(1, all_symbols=True) if d["time"] >= start_of_day)
        pnl = realized + acc["profit"]
        limit = (acc["balance"] - realized) * self.settings.max_daily_loss_pct / 100  # % của số dư đầu ngày
        return pnl <= -limit

    def _step(self, stop):
        # Kiểm tra trước khi "dùng" nến: bật lại Algo Trading là bot vào lệnh ngay, không phải chờ nến sau
        if not mt.algo_trading_on():
            self._warn("Nút Algo Trading trong MT5 đang TẮT — sàn sẽ từ chối lệnh. Bấm nút Algo Trading trên thanh công cụ MT5 cho xanh.")
            return
        if self.warning:
            self.log("Algo Trading đã bật, bot tiếp tục")
            self.warning = None

        s = self.settings
        bars = mt.candles(s.timeframe, LOOKBACK + 1)
        closed = bars[:-1]  # bỏ nến đang chạy
        bar_time = closed[-1]["time"]
        if bar_time == self.last_bar_time:
            return
        # Lỗi tạm thời (requote, rớt mạng) thì 5 giây sau thử lại nến này; lỗi tới lần thứ 3 mới bỏ nến
        self._tries = self._tries + 1 if bar_time == self._try_bar else 1
        self._try_bar = bar_time
        if self._tries >= 3:
            self.last_bar_time = bar_time

        a = atr(closed, s.atr_period)
        last_close = closed[-1]["close"]
        candles = forecast(bars, s.timeframe, 30)["candles"]
        # Chronos: giá đóng dự đoán (mức giữa 50%) sau AI_HORIZON nến, cùng tầm nhìn với tín hiệu Kronos
        chronos = float(chronos_quantiles([[b["close"] for b in closed]], AI_HORIZON)[0, -1, 1]) - last_close
        if stop.is_set():  # bot bị tắt trong lúc AI đang dự đoán (mất vài giây) -> không gửi lệnh nữa
            return
        self._trade(s, closed, candles, chronos, a)
        self.last_bar_time = bar_time

    def _trade(self, s, closed, candles, chronos, a):
        sig, move = ai_signal(closed[-1]["close"], candles, a, s.ai_min_atr)
        verdict = sig.upper() if sig else "đứng ngoài"
        # Kronos lấy mẫu ngẫu nhiên nên tín hiệu nhiễu; chỉ vào lệnh khi Chronos (không ngẫu nhiên) đoán cùng hướng
        if sig and not confirmed(sig, chronos):
            sig, verdict = None, "đứng ngoài (hai AI ngược hướng)"
        blocked = sig and ta_block(sig, closed)
        if blocked:
            sig, verdict = None, f"đứng ngoài (bộ lọc kỹ thuật: {blocked})"
        self.log(f"Kronos {move:+.2f} ({move / a if a else 0:+.1f}×ATR), Chronos {chronos:+.2f} sau {AI_HORIZON} nến -> {verdict}")
        self.last_signal = sig
        if sig is None:
            return

        mine = [p for p in mt.positions() if p["magic"] == config.MAGIC]
        for p in mine:
            if p["side"] != sig:
                mt.close_position(p["ticket"])
                self.log(f"Đóng #{p['ticket']} ({p['side']}) do AI đảo chiều, P/L {p['profit']:.2f}")
        if sum(p["side"] == sig for p in mine) >= s.max_positions:
            self.log("Đã có lệnh cùng chiều, giữ nguyên")
            return

        acc = mt.account()
        t = mt.tick()
        if not s.ignore_daily_loss and self._daily_loss_hit(acc, t["time"]):
            self.log(f"Đã chạm giới hạn lỗ ngày {s.max_daily_loss_pct:g}%, không vào lệnh mới", "warn")
            return

        price = t["ask"] if sig == "buy" else t["bid"]
        direction = 1 if sig == "buy" else -1
        sl = price - direction * s.sl_atr * a
        tp = price + direction * s.tp_atr * a
        res = mt.market_order(sig, s.volume, sl, tp, magic=config.MAGIC, comment=f"bot-ai-{s.timeframe}")
        self.log(f"Mở {sig.upper()} {s.volume} lot @ {res['price']} | SL {sl:.2f} TP {tp:.2f}", "trade")


bot = Bot()
