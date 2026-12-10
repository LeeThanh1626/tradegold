import unittest

from server import mt5_client as mt

from . import fake_mt5 as fake


class Mt5ClientTest(unittest.TestCase):
    def setUp(self):
        fake.reset()
        mt._logged_out, mt._retry_at = False, 0.0

    def test_live_account_switched_inside_terminal_is_blocked(self):
        self.assertTrue(mt.account()["is_demo"])
        fake.state.demo = False  # người dùng đổi sang tài khoản thật ngay trong terminal MT5
        with self.assertRaises(mt.NeedLogin):
            mt.account()
        with self.assertRaises(mt.NeedLogin):
            mt.market_order("buy", 0.01)
        self.assertEqual(fake.state.positions, [])

    def test_lost_broker_connection_is_reported(self):
        mt.account()
        fake.state.connected = False
        with self.assertRaisesRegex(mt.MT5Error, "mất kết nối"):
            mt.tick()

    def test_missing_tick_is_a_clear_error(self):
        mt.account()
        fake.state.has_tick = False
        for call in (lambda: mt.market_order("buy", 0.01), lambda: mt.margin_for(0.01),
                     lambda: mt.money_for_move(0.01, 5)):
            with self.assertRaisesRegex(mt.MT5Error, "Không lấy được giá"):
                call()

    def test_order_close_history_roundtrip(self):
        ticket = mt.market_order("sell", 0.05)["order"]
        self.assertEqual([p["side"] for p in mt.positions()], ["sell"])
        mt.close_position(ticket)
        self.assertEqual(mt.positions(), [])
        self.assertEqual([d["side"] for d in mt.history(1)], ["sell"])

    def test_symbol_list_is_refreshed_after_switching_symbol(self):
        self.assertEqual(mt.find_symbols("")["current"], "XAUUSD")
        fake.SYMBOLS["BTCUSD"] = ("Bitcoin", 2, 90000.0)
        try:
            self.assertEqual(mt.find_symbols("BTC")["symbols"], [])  # danh sách đang được nhớ 30 giây
            mt.set_symbol("EURUSD")
            self.assertEqual([s["name"] for s in mt.find_symbols("BTC")["symbols"]], ["BTCUSD"])
        finally:
            del fake.SYMBOLS["BTCUSD"]
            mt.set_symbol("XAUUSD")


    def test_symbol_of_the_caller_is_used(self):
        with mt.using("EURUSD"):
            self.assertEqual(mt.tick()["symbol"], "EURUSD")
            mt.market_order("buy", 0.01)
        self.assertEqual(mt.tick()["symbol"], "XAUUSD")
        self.assertEqual(mt.positions(), [])


if __name__ == "__main__":
    unittest.main()
