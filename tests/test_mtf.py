import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from server import mt5_client as mt
from server import mtf


def bars(n=60, start=100.0):
    """Nến M5 đi lên kiểu răng cưa (+0.2, -0.1): EMA9 trên EMA21, RSI khoảng 67 (chưa quá mua)."""
    out, price = [], start
    for i in range(n):
        step = 0.2 if i % 2 == 0 else -0.1
        out.append({"time": i * 300, "open": price, "close": price + step,
                    "high": max(price, price + step) + 0.05, "low": min(price, price + step) - 0.05, "volume": 100})
        price += step
    return out


class MtfTest(unittest.TestCase):
    def setUp(self):
        mtf._cache.clear()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p = patch.object(mtf, "SETTINGS_PATH", Path(tmp.name) / "mtf_rules.json")
        p.start()
        self.addCleanup(p.stop)

    def run_check(self, trend="bull", ob=None, trends=None):
        """trends: xu hướng riêng từng khung, ví dụ {"H4": "bear"}; khung không nêu dùng `trend`."""
        m5 = bars()
        last = m5[-1]["close"]
        ob = ob if ob is not None else [{"dir": "bull", "top": last + 0.1, "bottom": last - 1.0}]
        lists = {tf: list(m5) for tf in ("M5", "M15", "M30", "H1", "H4")}  # mỗi khung một list riêng để biết khung nào
        tf_of = {id(v): k for k, v in lists.items()}
        with patch.multiple(mtf, _closed=lambda tf: lists[tf], _fvg_zones=lambda b: [],
                            analyze=lambda b: {"trend": (trends or {}).get(tf_of[id(b)], trend), "ob": ob}):
            return mtf.check()

    def test_buy_passes_when_all_timeframes_agree(self):
        r = self.run_check()
        self.assertTrue(r["buy"]["ok"], r["buy"])
        self.assertFalse(r["sell"]["ok"])

    def test_zone_fails_when_price_never_touched_it(self):
        r = self.run_check(ob=[{"dir": "bull", "top": 50.0, "bottom": 49.0}])
        zone = next(x for x in r["buy"]["rules"] if x["key"] == "zone")
        self.assertFalse(zone["ok"])
        self.assertFalse(r["buy"]["ok"])

    def test_missing_lists_failed_rules(self):
        m5 = bars()
        with patch.multiple(mtf, _closed=lambda tf: m5, _fvg_zones=lambda b: [],
                            analyze=lambda b: {"trend": "bear", "ob": []}):
            msg = mtf.missing("buy")
        self.assertIn("H4 chưa cùng hướng", msg)
        self.assertIn("giá chưa về vùng OB/FVG của M30/M15", msg)

    def test_default_trend_is_h4_h1(self):
        r = self.run_check(trends={"H4": "bear"})
        self.assertEqual([x["tf"] for x in r["buy"]["rules"] if x["key"] == "trend"], ["H4", "H1"])
        self.assertFalse(r["buy"]["ok"])

    def test_m30_m15_trend_ignores_h4(self):
        mtf.save_settings("M30M15", "M30M15")
        r = self.run_check(trends={"H4": "bear", "H1": "bear"})
        self.assertEqual([x["tf"] for x in r["buy"]["rules"] if x["key"] == "trend"], ["M30", "M15"])
        self.assertTrue(r["buy"]["ok"], r["buy"])

    def test_h1_trend_ignores_h4(self):
        mtf.save_settings("H1", "M30M15")
        r = self.run_check(trends={"H4": "bear"})
        self.assertEqual([x["tf"] for x in r["buy"]["rules"] if x["key"] == "trend"], ["H1"])
        self.assertTrue(r["buy"]["ok"], r["buy"])

    def test_zone_off_drops_the_zone_rule(self):
        mtf.save_settings("H4H1", "off")
        r = self.run_check(ob=[{"dir": "bull", "top": 50.0, "bottom": 49.0}])
        self.assertNotIn("zone", [x["key"] for x in r["buy"]["rules"]])
        self.assertTrue(r["buy"]["ok"], r["buy"])
        self.assertEqual(r["settings"], {"trend": "H4H1", "zone": "off"})

    def test_zone_from_large_timeframes(self):
        mtf.save_settings("H4H1", "H4H1")
        r = self.run_check()
        zone = next(x for x in r["buy"]["rules"] if x["key"] == "zone")
        self.assertEqual((zone["tf"], zone["detail"]), ("H4/H1", "H4, H1"))
        self.assertTrue(zone["ok"])

    def test_settings_are_per_symbol(self):
        with mt.using("BTCUSD"):
            mtf.save_settings("M30M15", "off")
            self.assertEqual(mtf.settings(), {"trend": "M30M15", "zone": "off"})
        with mt.using("XAUUSD"):
            self.assertEqual(mtf.settings(), mtf.DEFAULT)

    def test_rejects_unknown_trend(self):
        with self.assertRaises(ValueError):
            mtf.save_settings("D1", "off")
        with self.assertRaises(ValueError):
            mtf.save_settings("H4H1", "D1")

    def test_fvg_closed_through_is_dropped(self):
        # Nến 0-2 tạo FVG tăng (đáy nến 2 cao hơn đỉnh nến 0), nến 3 đóng thủng đáy vùng
        b = [
            {"open": 100, "high": 101, "low": 99, "close": 100.5, "volume": 1},
            {"open": 100.5, "high": 105, "low": 100.4, "close": 104.8, "volume": 1},
            {"open": 104.8, "high": 106, "low": 103, "close": 105.5, "volume": 1},
            {"open": 105.5, "high": 105.6, "low": 100.2, "close": 100.5, "volume": 1},
        ]
        self.assertEqual([z["dir"] for z in mtf._fvg_zones(b[:3])], ["bull"])
        self.assertEqual(mtf._fvg_zones(b), [])



class TuneTest(unittest.TestCase):
    """Bộ tìm cài đặt chạy trên MT5 giả, cửa sổ nến thu nhỏ cho nhanh."""

    def setUp(self):
        from . import fake_mt5 as fake
        fake.reset()
        mt._logged_out, mt._retry_at = False, 0.0

    def test_tries_all_six_settings_and_suggests_one(self):
        from server import mtf_tune
        with patch.object(mtf, "BARS", 60), patch.object(mtf_tune, "MIN_TRADES", 0):
            mtf_tune._stop.clear()
            r = mtf_tune._run(120, procs=1)
        self.assertEqual(r["bars"], 120)
        self.assertEqual({(c["trend"], c["zone"]) for c in r["combos"]},
                         {(t, z) for t in mtf.TRENDS for z in mtf.ZONES})
        self.assertIn((r["best"]["trend"], r["best"]["zone"]), {(c["trend"], c["zone"]) for c in r["combos"]})

    def test_no_look_ahead(self):
        """Nến khung lớn được dùng phải đóng trước lúc nến M5 đang xét đóng."""
        from server import mtf_tune
        m5 = [{"time": t, "open": 1, "high": 1, "low": 1, "close": 1, "volume": 1} for t in range(0, 3600 * 3, 300)]
        h1 = [{"time": t, "open": 1, "high": 1, "low": 1, "close": 1, "volume": 1} for t in range(0, 3600 * 3, 3600)]
        mtf_tune._init({"M5": m5, "H1": h1})
        seen = {}

        def fake_facts(closed, *a, **k):
            seen["h1_last"] = closed("H1")[-1]["time"]
            return {}

        with patch.object(mtf, "facts", fake_facts):
            mtf_tune._facts((22, 23))  # nến M5 bắt đầu 1:50, đóng lúc 1:55 -> nến H1 1:00 chưa đóng
        self.assertEqual(seen["h1_last"], 0)
        with patch.object(mtf, "facts", fake_facts):
            mtf_tune._facts((23, 24))  # nến M5 1:55 đóng lúc 2:00 -> nến H1 1:00 vừa đóng
        self.assertEqual(seen["h1_last"], 3600)


if __name__ == "__main__":
    unittest.main()
