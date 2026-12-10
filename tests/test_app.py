import asyncio
import json
import unittest
from unittest.mock import patch

from server import app as appmod, mt5_client as mt

from . import fake_mt5 as fake

LOCAL = {"host": "127.0.0.1:8000", "origin": "http://127.0.0.1:8000"}


def call(method, path, headers, kind="http", body=None):
    """Gọi thẳng app ASGI (không cần mở cổng). Trả về (mã trạng thái hoặc loại tin đầu tiên, nội dung)."""
    sent = []
    path, _, query = path.partition("?")
    scope = {"type": kind, "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path,
             "raw_path": path.encode(), "query_string": query.encode(), "scheme": "http" if kind == "http" else "ws",
             "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
             "client": ("127.0.0.1", 50000), "server": ("127.0.0.1", 8000), "subprotocols": []}

    async def receive():
        return {"type": "http.request", "body": json.dumps(body).encode() if body else b"", "more_body": False} if kind == "http" else {"type": "websocket.connect"}

    async def send(message):
        if message["type"] == "websocket.send":
            raise OSError("trình duyệt đã đóng kết nối")  # để vòng lặp gửi dữ liệu của /ws dừng lại
        sent.append(message)

    asyncio.run(appmod.app(scope, receive, send))
    if kind != "http":
        return sent[0]["type"], None
    return sent[0]["status"], json.loads(b"".join(m.get("body", b"") for m in sent[1:]) or b"null")


class AppTest(unittest.TestCase):
    def setUp(self):
        fake.reset()
        mt._logged_out, mt._retry_at = False, 0.0

    def test_other_website_cannot_start_bot(self):
        with patch.object(appmod.bot, "start") as start:
            for headers in ({"host": "127.0.0.1:8000", "origin": "https://evil.example"},  # trang web lạ
                            {"host": "evil.example", "origin": "http://evil.example"},     # tên miền trỏ về 127.0.0.1
                            {"host": "127.0.0.1:8000", "origin": "null"}):                 # iframe/tệp cục bộ
                self.assertEqual(call("POST", "/api/bot/start", headers)[0], 403)
            start.assert_not_called()
            self.assertEqual(call("POST", "/api/bot/start", LOCAL)[0], 200)
            start.assert_called_once()

    def test_other_website_cannot_read_live_data(self):
        headers = {"host": "127.0.0.1:8000", "origin": "https://evil.example"}
        self.assertEqual(call("GET", "/ws", headers, kind="websocket")[0], "websocket.close")
        self.assertEqual(call("GET", "/ws", LOCAL, kind="websocket")[0], "websocket.accept")

    def test_local_ui_and_vite_dev_are_allowed(self):
        for headers in (LOCAL, {"host": "localhost:5173", "origin": "http://localhost:5173"}, {"host": "127.0.0.1:8000"}):
            status, body = call("GET", "/api/overview", headers)
            self.assertEqual((status, body["connected"]), (200, True))

    def test_analysis_is_cached_until_a_new_bar_closes(self):
        appmod._analysis.clear()
        with patch.object(appmod, "analyze", wraps=appmod.analyze) as analyze:
            first = call("GET", "/api/analysis", LOCAL)
            self.assertEqual(call("GET", "/api/analysis", LOCAL), first)
            self.assertEqual(analyze.call_count, 1)


    def test_each_tab_trades_its_own_symbol(self):
        """Tab A xem XAUUSD (mã mặc định), tab B gửi ?symbol=EURUSD: giá, lệnh và vị thế tách riêng."""
        a = call("GET", "/api/overview", LOCAL)[1]
        b = call("GET", "/api/overview?symbol=EURUSD", LOCAL)[1]
        self.assertEqual((a["tick"]["symbol"], b["tick"]["symbol"]), ("XAUUSD", "EURUSD"))
        order = {"side": "buy", "volume": 0.1, "sl": 0, "tp": 0}
        self.assertEqual(call("POST", "/api/order?symbol=EURUSD", {**LOCAL, "content-type": "application/json"}, body=order)[0], 200)
        self.assertEqual([p.symbol for p in fake.state.positions], ["EURUSD"])
        self.assertEqual(call("GET", "/api/overview", LOCAL)[1]["positions"], [])
        self.assertEqual(len(call("GET", "/api/overview?symbol=EURUSD", LOCAL)[1]["positions"]), 1)

    def test_bot_keeps_the_symbol_of_the_tab_that_started_it(self):
        with patch.object(appmod.bot, "_loop"):
            try:
                self.assertEqual(call("POST", "/api/bot/start?symbol=XAGUSD", LOCAL)[1]["symbol"], "XAGUSD")
                self.assertEqual(call("GET", "/api/overview?symbol=EURUSD", LOCAL)[1]["bot"]["symbol"], "XAGUSD")
            finally:
                appmod.bot.stop()

    def test_live_data_is_per_symbol(self):
        appmod._live.clear()
        for name in ("XAUUSD", "EURUSD"):
            with mt.using(name):
                self.assertEqual(json.loads(appmod._live_json())["tick"]["symbol"], name)


if __name__ == "__main__":
    unittest.main()
