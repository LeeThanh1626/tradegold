"""Chạy Trade Desk AI với MetaTrader5 giả ở cổng 8011 để xem/thử giao diện (kể cả đặt lệnh, bật bot) mà không đụng sàn."""

import uvicorn

from server.app import app  # tests/__init__.py đã thay MetaTrader5 bằng bản giả

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8011, log_level="warning")
