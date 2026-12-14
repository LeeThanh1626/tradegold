import threading
import time
import unittest
from unittest.mock import patch

import numpy as np

from server import mt5_client as mt
from server.bot import Bot
from server.forecast import CHRONOS_2, CHRONOS_BOLT

from . import fake_mt5 as fake


def rising(bars, tf, n):
    """Kronos giả: giá tăng mạnh -> tín hiệu BUY."""
    return {"candles": [{"close": bars[-2]["close"] + 500}] * n}


def two_ais(kronos=rising, chronos=+100.0, ta=None, mtf=None, chronos2=None, rule=None):
    """Thay cả hai AI của bot bằng bản giả. chronos / chronos2: mức chênh Chronos-Bolt / Chronos-2 dự đoán so với
    giá đóng cuối (chronos2 None = như Chronos-Bolt).
    ta: lý do bộ lọc kỹ thuật chặn lệnh (None = cho vào). Nến giả chạy theo giờ thật nên không dùng bộ lọc thật.
    mtf: các điều kiện luật nhiều khung chưa đạt (None = đủ luật). rule: chiều luật nhiều khung đủ điều kiện
    ("buy", "sell", "both" hoặc None) khi bot lấy tín hiệu từ luật."""
    moves = {CHRONOS_BOLT: chronos, CHRONOS_2: chronos if chronos2 is None else chronos2}
    sides = {"buy": {"ok": rule in ("buy", "both")}, "sell": {"ok": rule in ("sell", "both")}}
    return patch.multiple("server.bot", forecast=kronos, ta_block=lambda sig, closed: ta, mtf_missing=lambda sig: mtf,
                          mtf_check=lambda: {"settings": {}, **sides},
                          chronos_quantiles=lambda series, horizon, repo: np.full((1, horizon, 3),
                                                                                  series[0][-1] + moves[repo]))


class BotTest(unittest.TestCase):
    def setUp(self):
        fake.reset()
        mt._logged_out, mt._retry_at = False, 0.0
        self.bot = Bot()
        self.stop = threading.Event()

    def test_restart_does_not_leave_two_loops(self):
        self.bot._step = lambda stop: time.sleep(0.3)  # một bước đang chạy dở (AI đang dự đoán)
        self.bot.start()
        old = self.bot._thread
        time.sleep(0.1)
        self.bot.stop()
        self.bot.start()
        old.join(2)
        self.assertFalse(old.is_alive(), "luồng cũ phải tự thoát sau khi tắt/bật lại")
        self.assertTrue(self.bot._thread.is_alive())
        self.bot.stop()

    def test_no_order_when_stopped_during_forecast(self):
        def slow_forecast(bars, tf, n):
            self.stop.set()  # người dùng tắt bot đúng lúc AI đang dự đoán
            return rising(bars, tf, n)

        with two_ais(kronos=slow_forecast):
            self.bot._step(self.stop)
        self.assertEqual(fake.state.positions, [])

    def test_opens_buy_with_sl_tp_when_both_ais_agree(self):
        with two_ais():
            self.bot._step(self.stop)
            self.bot._step(self.stop)  # cùng nến đó: không vào thêm
        (p,) = fake.state.positions
        self.assertEqual(p.type, fake.POSITION_TYPE_BUY)
        self.assertLess(p.sl, p.price_open)
        self.assertGreater(p.tp, p.price_open)

    def test_stays_out_when_chronos_disagrees_with_kronos(self):
        for chronos in (-100.0, 0.0):  # Chronos đoán xuống, hoặc đoán đứng yên: đều không xác nhận lệnh BUY
            with two_ais(chronos=chronos):
                self.bot.last_bar_time = None
                self.bot._step(self.stop)
            self.assertEqual(fake.state.positions, [])
            self.assertIsNone(self.bot.last_signal)
        self.assertIn("AI xác nhận chưa đồng ý", self.bot.logs[0]["msg"])

    def test_confirm_strength_and_models(self):
        """ATR nến giả = 1: AI xác nhận phải đoán đi ít nhất confirm_min_atr; both/either với hai mô hình."""
        cases = [  # (confirm, ngưỡng x ATR, Chronos-Bolt, Chronos-2, có vào lệnh)
            ("bolt", 0.5, +0.3, None, False),
            ("bolt", 0.5, +0.8, None, True),
            ("chronos2", 0.0, -1.0, +1.0, True),
            ("both", 0.0, +1.0, -1.0, False),
            ("either", 0.0, +1.0, -1.0, True),
            ("either", 0.5, +0.2, +0.3, False),
        ]
        for confirm, k, bolt, c2, opens in cases:
            fake.reset()
            self.bot.update("M5", 0.01, 3, False, confirm=confirm, confirm_min_atr=k)
            with two_ais(chronos=bolt, chronos2=c2), patch("server.bot.atr", lambda bars, n: 1.0):
                self.bot._step(self.stop)
            self.assertEqual(len(fake.state.positions), int(opens), (confirm, k, bolt, c2))

    def test_rules_signal_skips_kronos_and_uses_sl_tp_multipliers(self):
        def no_kronos(bars, tf, n):
            raise AssertionError("không được chạy Kronos khi lấy tín hiệu từ luật nhiều khung")

        self.bot.update("M5", 0.01, 3, False, signal="rules", sl_atr=2, tp_atr=4)
        with two_ais(kronos=no_kronos, chronos=-5.0, rule="sell"), patch("server.bot.atr", lambda bars, n: 1.0):
            self.bot._step(self.stop)
        (p,) = fake.state.positions
        self.assertEqual(p.type, fake.POSITION_TYPE_SELL)
        self.assertAlmostEqual(p.sl - p.price_open, 2.0)
        self.assertAlmostEqual(p.price_open - p.tp, 4.0)
        for rule in (None, "both"):  # chưa đủ luật, hoặc cả hai chiều cùng đủ: đứng ngoài
            fake.reset()
            self.bot.last_bar_time = None
            with two_ais(kronos=no_kronos, chronos=-5.0, rule=rule):
                self.bot._step(self.stop)
            self.assertEqual(fake.state.positions, [])

    def test_rejects_bad_new_settings(self):
        for kw in ({"signal": "x"}, {"confirm": "x"}, {"confirm_min_atr": -1}, {"sl_atr": 0}, {"tp_atr": 50}):
            with self.assertRaises(ValueError, msg=kw):
                self.bot.update("M5", 0.01, 3, False, **kw)

    def test_stays_out_when_technical_filter_blocks(self):
        with two_ais(ta="RSI 82 đang quá mua"):
            self.bot._step(self.stop)
        self.assertEqual(fake.state.positions, [])
        self.assertIsNone(self.bot.last_signal)
        self.assertIn("bộ lọc kỹ thuật: RSI 82 đang quá mua", self.bot.logs[0]["msg"])

    def test_stays_out_when_multi_timeframe_rule_not_met(self):
        with two_ais(mtf="H4 chưa cùng hướng"):
            self.bot._step(self.stop)
        self.assertEqual(fake.state.positions, [])
        self.assertIsNone(self.bot.last_signal)
        self.assertIn("luật nhiều khung: H4 chưa cùng hướng", self.bot.logs[0]["msg"])

    def test_retries_same_bar_after_broker_reject(self):
        fake.state.reject = 1
        with two_ais():
            with self.assertRaises(mt.MT5Error):
                self.bot._step(self.stop)
            self.assertIsNone(self.bot.last_bar_time)
            self.bot._step(self.stop)
        self.assertEqual(len(fake.state.positions), 1)

    def test_gives_up_bar_after_three_failures(self):
        fake.state.reject = 5
        with two_ais():
            for _ in range(3):
                with self.assertRaises(mt.MT5Error):
                    self.bot._step(self.stop)
            self.bot._step(self.stop)  # lần thứ 4: nến đã bị bỏ, không gửi lệnh nữa
        self.assertEqual(fake.state.reject, 2)

    def test_same_error_logged_once(self):
        class Twice:  # cờ dừng giả: cho vòng lặp chạy đúng 2 lượt, không chờ 5 giây
            left = 2

            def is_set(self):
                self.left -= 1
                return self.left < 0

            def wait(self, seconds):
                pass

        def fail(stop):
            raise mt.MT5Error("mất kết nối")

        self.bot._step = fail
        self.bot._loop(Twice(), "XAUUSD")
        self.assertEqual([entry["msg"] for entry in self.bot.logs], ["Lỗi: mất kết nối"])

    def test_daily_loss_counts_all_symbols_from_server_midnight(self):
        now = int(time.time())
        deal = dict(ticket=1, position_id=1, type=0, volume=1, price=1, swap=0, commission=0, magic=0, comment="",
                    entry=fake.DEAL_ENTRY_OUT)
        fake.state.deals = [
            fake.NS(**deal, symbol="EURUSD", time=now, profit=-400.0),          # mã khác, hôm nay: tính
            fake.NS(**deal, symbol="XAUUSD", time=now - 86400, profit=-900.0),  # hôm qua: không tính
        ]
        fake.state.balance = 9_600.0
        acc = mt.account()
        self.assertTrue(self.bot._daily_loss_hit(acc, now))  # lỗ 400 / số dư đầu ngày 10.000 = 4% > 3%
        fake.state.deals[0].profit = -200.0
        fake.state.balance = 9_800.0
        self.assertFalse(self.bot._daily_loss_hit(mt.account(), now))  # 2% < 3%

    def test_daily_loss_limit_is_adjustable_and_can_be_ignored(self):
        fake.state.deals = [fake.NS(ticket=1, position_id=1, type=0, volume=1, price=1, swap=0, commission=0, magic=0,
                                    comment="", entry=fake.DEAL_ENTRY_OUT, symbol="XAUUSD", time=int(time.time()),
                                    profit=-200.0)]
        fake.state.balance = 9_800.0  # hôm nay lỗ 2% số dư đầu ngày
        self.bot.update("M15", 0.01, 1.5, False)  # hạ giới hạn xuống 1.5% -> đã chạm
        with two_ais():
            self.bot._step(self.stop)
            self.assertEqual(fake.state.positions, [])
            self.bot.update("M15", 0.01, 1.5, True)  # bỏ qua giới hạn -> bot vào lệnh
            self.bot._step(self.stop)
        self.assertEqual(len(fake.state.positions), 1)
        with self.assertRaises(ValueError):
            self.bot.update("M15", 0.01, 0, False)


if __name__ == "__main__":
    unittest.main()
