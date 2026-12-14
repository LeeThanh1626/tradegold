"""Điểm vào của bản đóng gói TradeDeskAI.exe: chạy server, mở trình duyệt và đặt icon dưới khay hệ thống.
Menu khay: Mở Trade Desk AI · Bật/tắt bot · Thoát (tắt app, bot dừng; lệnh đang mở vẫn còn trên sàn với SL/TP).
`TradeDeskAI.exe --check`: chỉ kiểm tra mô hình Kronos và Chronos trong gói chạy được, không mở server.
`TradeDeskAI.exe --no-browser`: chạy mà không mở trình duyệt (bộ cài dùng khi mở lại app sau khi tự cập nhật)."""

import ctypes
import multiprocessing
import os
import socket
import sys
import threading
import webbrowser

HOST, PORT = "127.0.0.1", 8000
URL = f"http://{HOST}:{PORT}"


def check():
    import math, time
    from server.forecast import chronos_forecast, forecast
    bars = [{"time": 1_762_000_200 + i * 900, "open": 4000 + math.sin(i / 9) * 5, "close": 4000 + math.sin((i + 1) / 9) * 5,
             "high": 4006 + math.sin(i / 9) * 5, "low": 3994 + math.sin(i / 9) * 5, "volume": 500} for i in range(401)]
    s = time.time()
    r = forecast(bars, "M15", 30)
    print(f"Kronos OK: {len(r['candles'])} nến dự đoán trong {time.time() - s:.1f}s")
    s = time.time()
    r = chronos_forecast(bars, "M15", 30)
    print(f"Chronos OK: {len(r['line'])} điểm dự đoán trong {time.time() - s:.1f}s")


def is_this_app() -> bool:
    """Cổng 8000 đang có đúng Trade Desk AI trả lời, chứ không phải một chương trình khác?"""
    import urllib.request
    try:
        with urllib.request.urlopen(URL, timeout=3) as r:
            return b"Trade Desk AI" in r.read()
    except OSError:
        return False


def ask(text: str) -> bool:
    """Hộp thoại Có/Không của Windows, luôn nổi trên cùng."""
    MB_YESNO, MB_ICONWARNING, MB_TOPMOST, IDYES = 0x4, 0x30, 0x40000, 6
    return ctypes.windll.user32.MessageBoxW(None, text, "Trade Desk AI", MB_YESNO | MB_ICONWARNING | MB_TOPMOST) == IDYES


def tray(server):
    import pystray
    from PIL import Image

    from server import config, mt5_client as mt
    from server.bot import bot

    def toggle_bot(icon, _):
        if bot.running:
            bot.stop()
            return
        try:
            acc = mt.account()
        except mt.MT5Error as e:
            icon.notify(f"Chưa bật được bot: {e}", "Trade Desk AI")
            return
        s = bot.settings
        kind = "DEMO" if acc["is_demo"] else "THẬT"
        if ask(f"Bật bot tự động trên tài khoản {kind} #{acc['login']}?\n\n"
               f"AI (Kronos + Chronos) tự quyết mua/bán · khung {s.timeframe} · {s.volume} lot mỗi lệnh.\n"
               "Bot sẽ tự mở/đóng lệnh."):
            bot.start()

    def quit_app(icon, _):
        bot.stop()
        server.should_exit = True
        icon.stop()

    image = Image.open(config.RESOURCE_DIR / ("icon.ico" if config.FROZEN else "packaging/icon.ico"))
    icon = pystray.Icon("TradeDeskAI", image, "Trade Desk AI", pystray.Menu(
        pystray.MenuItem("Mở Trade Desk AI", lambda: webbrowser.open(URL), default=True),
        pystray.MenuItem("Bot tự động", toggle_bot, checked=lambda _: bot.running),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Thoát Trade Desk AI", quit_app),
    ))

    def ready(i):
        i.visible = True
        i.notify("Trade Desk AI đang chạy dưới khay hệ thống. Bấm vào icon để mở hoặc thoát.", "Trade Desk AI")

    icon.run(setup=ready)


def main():
    if "--check" not in sys.argv:
        with socket.socket() as s:
            if s.connect_ex((HOST, PORT)) == 0:
                if is_this_app():  # đã có Trade Desk AI đang chạy -> chỉ mở trình duyệt
                    webbrowser.open(URL)
                else:
                    ctypes.windll.user32.MessageBoxW(
                        None, f"Cổng {PORT} đang bị một chương trình khác dùng nên Trade Desk AI không chạy được.\n"
                              "Tắt chương trình đó rồi mở lại Trade Desk AI.", "Trade Desk AI", 0x10 | 0x40000)
                return
    if sys.stdout is None:  # bản .exe không có cửa sổ console -> ghi log ra file
        from server.config import ENV_PATH
        ENV_PATH.parent.mkdir(parents=True, exist_ok=True)
        sys.stdout = sys.stderr = open(ENV_PATH.parent / "tradedeskai.log", "w", encoding="utf-8", buffering=1)
    else:  # thư viện in emoji, console tiếng Việt không được làm sập app
        for s in (sys.stdout, sys.stderr):
            s.reconfigure(encoding="utf-8", errors="replace")
    if "--check" in sys.argv:
        return check()

    import uvicorn
    from server.app import app
    server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=PORT, log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    if "--no-browser" not in sys.argv:  # mở lại sau khi tự cập nhật: tab cũ của trình duyệt tự tải lại
        threading.Timer(1.5, webbrowser.open, [URL]).start()
    print(f"Trade Desk AI đang chạy tại {URL}")
    tray(server)
    os._exit(0)  # thoát hẳn kể cả luồng bot/server còn đang chờ


if __name__ == "__main__":
    multiprocessing.freeze_support()  # bản .exe: tiến trình con của bộ tìm cài đặt luật không chạy lại cả app
    main()
