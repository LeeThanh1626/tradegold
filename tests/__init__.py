"""Chạy test:  .venv\\Scripts\\python -m unittest discover -s tests -t .
Xem giao diện với MT5 giả:  .venv\\Scripts\\python -m tests.run_fake  (mở http://127.0.0.1:8011)

Mọi thứ ở đây dùng MetaTrader5 giả và một file .env tạm: không đụng terminal thật, không gửi lệnh lên sàn,
không đọc/sửa .env của bạn."""

import os
import sys
import tempfile
from pathlib import Path

from . import fake_mt5

sys.modules["MetaTrader5"] = fake_mt5  # phải đặt trước khi import server.*
# load_dotenv không ghi đè biến đã có -> cấu hình trong .env thật không lọt vào test
os.environ.update(MT5_LOGIN="", MT5_PASSWORD="", MT5_PASSWORD_ENC="", MT5_SERVER="", MT5_PATH="",
                  SYMBOL="XAUUSD", ALLOW_LIVE="false")

from server import config  # noqa: E402

config.ENV_PATH = Path(tempfile.mkdtemp(prefix="tradedeskai-test-")) / ".env"
