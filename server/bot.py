"""Bot AI duy nhất: Kronos (hoặc luật nhiều khung) ra tín hiệu mua/bán, AI xác nhận (Chronos-Bolt, Chronos-2,
cả hai hoặc một trong hai, có thể đòi đoán giá đi đủ xa), rồi bộ lọc kỹ thuật (EMA, RSI, cấu trúc thị trường)
không ngược tín hiệu, rồi luật nhiều khung (hướng chính, vùng OB/FVG, M5 vào lệnh; chọn riêng cho từng mã ở ô
Đặt lệnh) đủ điều kiện thì mới vào lệnh. SL/TP theo bội số ATR chỉnh được.
Chỉ để minh hoạ, không phải khuyến nghị đầu tư."""

import threading
import time
from collections import deque
from dataclasses import asdict, dataclass, replace

from . import config, mt5_client as mt
from .forecast import CHRONOS_2, CHRONOS_BOLT, LOOKBACK, chronos_quantiles, forecast
from .mtf import check as mtf_check, missing as mtf_missing
from .strategy import AI_HORIZON, ai_signal, atr, confirmed, ta_block


SIGNALS = ("kronos", "rules")  # nguồn tín hiệu: Kronos, hoặc luật nhiều khung (không chạy Kronos)
CONFIRMS = {"bolt": (CHRONOS_BOLT,), "chronos2": (CHRONOS_2,),  # AI xác nhận -> các mô hình phải hỏi
            "both": (CHRONOS_BOLT, CHRONOS_2), "either": (CHRONOS_BOLT, CHRONOS_2)}
AI_NAMES = {CHRONOS_BOLT: "Chronos", CHRONOS_2: "Chronos-2"}


@dataclass(frozen=True)
class BotSettings:
    """Người dùng chỉnh khung, lot, giới hạn lỗ ngày, nguồn tín hiệu, AI xác nhận và SL/TP; còn lại cố định."""
    timeframe: str = "M5"  # luật nhiều khung vào lệnh ở M5
    volume: float = 0.01  # lot mỗi lệnh; 0.01 lot vàng = 1 ounce
    atr_period: int = 14
    sl_atr: float = 1.5  # SL = sl_atr x ATR
    tp_atr: float = 3.0  # TP = tp_atr x ATR
    max_positions: int = 1
    max_daily_loss_pct: float = 3.0  # lỗ trong ngày vượt mức này thì bot ngừng vào lệnh
    ignore_daily_loss: bool = False  # True: bỏ qua giới hạn lỗ ngày, lỗ bao nhiêu bot vẫn vào lệnh
    ai_min_atr: float = 0.5  # Kronos dự đoán giá đi ít nhất 0.5 x ATR sau 10 nến thì ra tín hiệu
    signal: str = "kronos"  # một trong SIGNALS
    confirm: str = "bolt"  # một trong CONFIRMS: "both" = mọi mô hình phải đồng ý, "either" = một mô hình là đủ
    confirm_min_atr: float = 0.0  # AI xác nhận phải đoán giá đi ít nhất bấy nhiêu x ATR; 0 = chỉ cần cùng hướng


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

    def update(self, timeframe: str, volume: float, max_daily_loss_pct: float, ignore_daily_loss: bool,
               signal: str = "kronos", confirm: str = "bolt", confirm_min_atr: float = 0.0,
               sl_atr: float = 1.5, tp_atr: float = 3.0):
        if timeframe not in mt.TIMEFRAMES:
            raise ValueError("Khung thời gian không hợp lệ")
        if not 0 < max_daily_loss_pct <= 100:
            raise ValueError("Lỗ tối đa mỗi ngày phải lớn hơn 0 và không quá 100%")
        if signal not in SIGNALS or confirm not in CONFIRMS:
            raise ValueError("Nguồn tín hiệu hoặc AI xác nhận không hợp lệ")
        if not 0 <= confirm_min_atr <= 3:
            raise ValueError("Mức AI xác nhận phải từ 0 tới 3 x ATR")
        if not (0.2 <= sl_atr <= 10 and 0.2 <= tp_atr <= 20):
            raise ValueError("SL phải từ 0.2 tới 10 x ATR, TP từ 0.2 tới 20 x ATR")
        with self._symbol():
            info = mt.symbol_info()
        steps = round(volume / info.volume_step)
        if not info.volume_min <= volume <= info.volume_max or abs(steps * info.volume_step - volume) > 1e-9:
            raise ValueError(f"Số lot phải từ {info.volume_min} tới {info.volume_max}, bước {info.volume_step}")
        self.settings = replace(self.settings, timeframe=timeframe, volume=round(volume, 2),
                                max_daily_loss_pct=max_daily_loss_pct, ignore_daily_loss=ignore_daily_loss,
                                signal=signal, confirm=confirm, confirm_min_atr=confirm_min_atr,
                                sl_atr=sl_atr, tp_atr=tp_atr)
        self.last_bar_time = None  # đổi khung -> xét lại ngay nến đã đóng gần nhất
        loss = "bỏ qua giới hạn lỗ ngày" if ignore_daily_loss else f"lỗ tối đa {max_daily_loss_pct:g}%/ngày"
        src = "Kronos" if signal == "kronos" else "luật nhiều khung"
        self.log(f"Cài đặt: khung {timeframe}, {self.settings.volume} lot mỗi lệnh, {loss}, tín hiệu {src}, "
                 f"AI xác nhận {confirm} ≥{confirm_min_atr:g}×ATR, SL {sl_atr:g}×ATR, TP {tp_atr:g}×ATR")

    def plan(self, timeframe: str, volume: float, sl_atr: float | None = None, tp_atr: float | None = None):
        """Tự tính từ khung + số lot (+ SL/TP đang nhập, mặc định theo cài đặt): khoảng SL/TP theo ATR,
        tiền lỗ/lời nếu chạm, ký quỹ."""
        with self._symbol():
            return self._plan(timeframe, volume, sl_atr or self.settings.sl_atr, tp_atr or self.settings.tp_atr)

    def _symbol(self):
        """Đang chạy: tính theo mã của bot (tab đang xem mã khác vẫn thấy đúng số của bot). Đang tắt: mã của tab."""
        return mt.using(self.symbol if self.running else None)

    def _plan(self, timeframe, volume, sl_atr, tp_atr):
        s = self.settings
        closed = mt.candles(timeframe, s.atr_period + 2)[:-1]
        a = atr(closed, s.atr_period)
        acc = mt.account()
        sl_money = mt.money_for_move(volume, sl_atr * a)
        return {
            "atr": a,
            "sl_distance": sl_atr * a,
            "tp_distance": tp_atr * a,
            "sl_money": sl_money,
            "tp_money": mt.money_for_move(volume, tp_atr * a),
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
        candles = forecast(bars, s.timeframe, 30)["candles"] if s.signal == "kronos" else None
        # AI xác nhận: giá đóng dự đoán (mức giữa 50%) sau AI_HORIZON nến, cùng tầm nhìn với tín hiệu Kronos
        closes = [b["close"] for b in closed]
        moves = {repo: float(chronos_quantiles([closes], AI_HORIZON, repo=repo)[0, -1, 1]) - last_close
                 for repo in CONFIRMS[s.confirm]}
        if stop.is_set():  # bot bị tắt trong lúc AI đang dự đoán (mất vài giây) -> không gửi lệnh nữa
            return
        self._trade(s, closed, candles, moves, a)
        self.last_bar_time = bar_time

    def _trade(self, s, closed, candles, moves, a):
        if s.signal == "kronos":
            sig, move = ai_signal(closed[-1]["close"], candles, a, s.ai_min_atr)
            source = f"Kronos {move:+.2f} ({move / a if a else 0:+.1f}×ATR)"
        else:  # luật nhiều khung ra tín hiệu: chiều nào đủ mọi điều kiện (chỉ một chiều) thì theo chiều đó
            rule = mtf_check()
            ok = [side for side in ("buy", "sell") if rule[side]["ok"]]
            sig = ok[0] if len(ok) == 1 else None
            source = "Luật nhiều khung " + (sig.upper() if sig else "chưa đủ")
        verdict = sig.upper() if sig else "đứng ngoài"
        # Kronos lấy mẫu ngẫu nhiên nên tín hiệu nhiễu; chỉ vào lệnh khi AI xác nhận (không ngẫu nhiên) đồng ý
        agree = [confirmed(sig, m, s.confirm_min_atr * a) for m in moves.values()] if sig else []
        if sig and not (any(agree) if s.confirm == "either" else all(agree)):
            sig, verdict = None, "đứng ngoài (AI xác nhận chưa đồng ý)"
        blocked = sig and ta_block(sig, closed)
        if blocked:
            sig, verdict = None, f"đứng ngoài (bộ lọc kỹ thuật: {blocked})"
        miss = sig and mtf_missing(sig)
        if miss:
            sig, verdict = None, f"đứng ngoài (luật nhiều khung: {miss})"
        ais = ", ".join(f"{AI_NAMES[r]} {m:+.2f}" for r, m in moves.items())
        self.log(f"{source}, {ais} sau {AI_HORIZON} nến -> {verdict}")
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
