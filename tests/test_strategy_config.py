import unittest
from unittest.mock import patch

from server import config
from server.strategy import AI_HORIZON, ai_signal, atr, rsi, ta_block


class StrategyTest(unittest.TestCase):
    def test_signal_looks_ten_bars_after_last_close(self):
        # candles[0] là nến ngay SAU nến đang chạy = nến thứ 2 sau nến đóng cuối -> nến thứ 10 ở vị trí 8
        candles = [{"close": 100.0}] * 30
        candles[AI_HORIZON - 2] = {"close": 110.0}
        self.assertEqual(ai_signal(100.0, candles, atr_value=4.0, min_atr=0.5), ("buy", 10.0))
        candles[AI_HORIZON - 2] = {"close": 99.0}
        self.assertEqual(ai_signal(100.0, candles, atr_value=4.0, min_atr=0.5), (None, -1.0))

    def test_atr_is_mean_true_range(self):
        bars = [{"high": 10, "low": 8, "close": 9}, {"high": 12, "low": 9, "close": 11}, {"high": 11, "low": 6, "close": 7}]
        self.assertEqual(atr(bars, 14), (3 + 5) / 2)

    def test_technical_filter_blocks_trades_against_ema_rsi_or_structure(self):
        def closed(closes):
            return [{"close": c} for c in closes]

        zigzag_up = closed([100 + i * 0.5 + (i % 2) * 2 for i in range(60)])  # tăng dần, có nhịp lùi: RSI dưới 70
        straight_up = closed([100 + i for i in range(60)])                    # tăng thẳng: RSI 100
        with patch("server.strategy.analyze", return_value={"trend": None}):
            self.assertIsNone(ta_block("buy", zigzag_up))
            self.assertEqual(ta_block("sell", zigzag_up), "EMA9 đang trên EMA21")
            self.assertEqual(ta_block("buy", straight_up), "RSI 100 đang quá mua")
        with patch("server.strategy.analyze", return_value={"trend": "bear"}):
            self.assertEqual(ta_block("buy", zigzag_up), "cấu trúc thị trường đang giảm")

    def test_rsi_is_share_of_gains_in_recent_changes(self):
        self.assertEqual(rsi([10, 11, 10, 13], 14), 80.0)  # tăng 1 + 3, giảm 1
        self.assertEqual(rsi([10, 10, 10], 14), 50.0)


class ConfigTest(unittest.TestCase):
    def test_saved_password_is_encrypted_not_plain(self):
        config.save_credentials(12345678, "Bí-mật#1", "Fake-Demo")
        text = config.ENV_PATH.read_text(encoding="utf-8")
        self.assertNotIn("Bí-mật#1", text)
        self.assertIn("MT5_PASSWORD=''", text)
        enc = text.split("MT5_PASSWORD_ENC='")[1].split("'")[0]
        self.assertEqual(config._dpapi(config.base64.b64decode(enc), False).decode(), "Bí-mật#1")

    def test_env_write_is_retried_when_windows_denies_the_rename(self):
        real, calls = config.set_key, []

        def flaky(path, key, value):  # lần đầu Windows từ chối đổi tên file tạm (WinError 5), lần sau được
            calls.append(key)
            if len(calls) == 1:
                raise PermissionError(5, "Access is denied", str(config.ENV_PATH.parent / ".tmp_x"))
            return real(path, key, value)

        with patch.object(config, "set_key", flaky), patch.object(config.time, "sleep"):
            config.save_symbol("XAGUSD")
        self.assertEqual(calls, ["SYMBOL", "SYMBOL"])
        self.assertIn("SYMBOL='XAGUSD'", config.ENV_PATH.read_text(encoding="utf-8"))

    def test_logout_clears_saved_password(self):
        config.save_credentials(12345678, "", "Fake-Demo")
        self.assertIn("MT5_PASSWORD_ENC=''", config.ENV_PATH.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
