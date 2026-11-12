import time
import unittest
from unittest.mock import patch

import numpy as np

from server import backtest, mt5_client as mt
from server.bot import BotSettings

from . import fake_mt5 as fake

S = BotSettings()  # SL = 1.5 x ATR, TP = 3 x ATR


def bar(t, o, h, lo, c):
    return {"time": t, "open": o, "high": h, "low": lo, "close": c}


class SimulateTest(unittest.TestCase):
    def test_buy_pays_spread_and_takes_profit(self):
        bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 101, 99.5, 101), bar(2, 101, 104, 100.8, 103.5)]
        (t,) = backtest.simulate(bars, {0: ("buy", 1.0), 1: (None, 1.0)}, spread=0.2, s=S)
        self.assertEqual((t["entry"], t["why"]), (100.2, "tp"))  # mua ở giá mở nến kế tiếp + spread
        self.assertAlmostEqual(t["profit"], 3.0)  # TP = 3 x ATR

    def test_bar_touching_both_sl_and_tp_counts_as_loss(self):
        bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 104, 98, 100)]
        (t,) = backtest.simulate(bars, {0: ("buy", 1.0)}, spread=0.0, s=S)
        self.assertEqual(t["why"], "sl")
        self.assertAlmostEqual(t["profit"], -1.5)

    def test_gap_through_stop_fills_at_open(self):
        bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 100.5, 99.5, 100), bar(2, 97, 97.5, 96, 97)]
        (t,) = backtest.simulate(bars, {0: ("buy", 1.0), 1: (None, 1.0)}, spread=0.0, s=S)
        self.assertAlmostEqual(t["profit"], -3.0)  # SL ở 98.5 nhưng nến mở ở 97

    def test_sell_closes_at_ask(self):
        bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 100.2, 96.5, 97)]
        (t,) = backtest.simulate(bars, {0: ("sell", 1.0)}, spread=0.2, s=S)
        self.assertEqual(t["why"], "tp")
        self.assertAlmostEqual(t["profit"], 3.0)  # bán ở 100 (bid), TP 97 chạm khi ask = 96.5 + 0.2 <= 97

    def test_opposite_signal_reverses_and_same_signal_holds(self):
        bars = [bar(i, 100, 100.3, 99.7, 100) for i in range(5)]
        signals = {0: ("buy", 1.0), 1: ("buy", 1.0), 2: ("sell", 1.0), 3: (None, 1.0)}
        first, second = backtest.simulate(bars, signals, spread=0.1, s=S)
        self.assertEqual((first["side"], first["why"], first["close_time"]), ("buy", "reverse", 3))
        self.assertAlmostEqual(first["profit"], -0.1)  # mua 100.1, đóng ở giá mở 100
        self.assertEqual((second["side"], second["why"]), ("sell", "end"))  # hết dữ liệu: tính theo giá đóng cuối

    def test_summary(self):
        s = backtest.summarize([{"profit": p} for p in (30.0, -10.0, -25.0, 20.0)])
        self.assertEqual((s["trades"], s["wins"], s["total"], s["avg"]), (4, 2, 15.0, 3.75))
        self.assertAlmostEqual(s["profit_factor"], 50 / 35)
        self.assertEqual(s["max_drawdown"], 35.0)  # từ đỉnh +30 xuống -5
        self.assertIsNone(backtest.summarize([{"profit": 5.0}])["profit_factor"])


class RunTest(unittest.TestCase):
    def test_runs_in_background_with_same_rules_as_bot(self):
        fake.reset()
        mt._logged_out, mt._retry_at = False, 0.0
        up = patch.multiple(  # hai AI giả: cùng đoán tăng mạnh ở mọi nến; bộ lọc kỹ thuật giả: chặn nến xen kẽ
            "server.backtest",
            ta_block=lambda sig, closed: "chặn" if (closed[-1]["time"] // 900) % 2 else None,
            predicted_moves=lambda bars, tf, idxs, ctx, horizon, samples: {i: 500.0 for i in idxs},
            chronos_quantiles=lambda series, horizon: np.full((len(series), horizon, 3), series[0][-1] + 100),
        )
        with up:
            backtest.start("M15", 0.01, 60)
            while backtest.status()["running"]:
                time.sleep(0.02)
        st = backtest.status()
        self.assertIsNone(st["error"])
        r = st["result"]
        self.assertEqual((st["done"], r["bars"], r["signals"]), (60, 60, {"kronos": 60, "both": 60, "ta": 30}))
        self.assertGreater(r["trades"], 0)
        self.assertTrue(all(t["side"] == "buy" for t in r["list"]))
        self.assertAlmostEqual(r["total"], sum(t["profit"] for t in r["list"]))
        # kết quả so sánh "không có bộ lọc": cùng các chỉ số, tính từ tín hiệu của riêng hai AI
        self.assertEqual(set(r["no_filter"]), set(backtest.summarize([])))
        self.assertGreater(r["no_filter"]["trades"], 0)


if __name__ == "__main__":
    unittest.main()
