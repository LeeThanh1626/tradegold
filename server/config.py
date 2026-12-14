import base64
import ctypes
import os
import sys
import time
from ctypes import wintypes
from pathlib import Path

from dotenv import load_dotenv, set_key

# Bản đóng gói .exe: tài nguyên (giao diện, mô hình) nằm trong gói, .env nằm ở %APPDATA%\TradeDeskAI
FROZEN = getattr(sys, "frozen", False)
RESOURCE_DIR = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parent.parent
ENV_PATH = Path(os.environ["APPDATA"]) / "TradeDeskAI" / ".env" if FROZEN else RESOURCE_DIR / ".env"
load_dotenv(ENV_PATH)


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]


def _dpapi(data: bytes, encrypt: bool) -> bytes:
    """Mã hoá/giải mã bằng Windows DPAPI: chỉ đúng người dùng Windows này trên máy này giải được."""
    src, out = _Blob(len(data), ctypes.cast(ctypes.c_char_p(data), ctypes.POINTER(ctypes.c_char))), _Blob()
    fn = ctypes.windll.crypt32.CryptProtectData if encrypt else ctypes.windll.crypt32.CryptUnprotectData
    if not fn(ctypes.byref(src), None, None, None, None, 0, ctypes.byref(out)):
        raise OSError("DPAPI")
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(out.data)


def _saved_password() -> str:
    """Mật khẩu lưu từ form web nằm ở MT5_PASSWORD_ENC (đã mã hoá). MT5_PASSWORD là chữ thường, cho người tự điền tay."""
    plain = os.getenv("MT5_PASSWORD", "")
    try:
        return plain or _dpapi(base64.b64decode(os.getenv("MT5_PASSWORD_ENC", "")), False).decode()
    except (OSError, ValueError):  # .env chép từ máy/người dùng khác -> coi như chưa lưu, hiện màn hình đăng nhập
        return ""


MT5_LOGIN = int(os.getenv("MT5_LOGIN") or 0)
MT5_PASSWORD = _saved_password()
MT5_SERVER = os.getenv("MT5_SERVER", "")
MT5_PATH = os.getenv("MT5_PATH", "")  # đường dẫn terminal64.exe, để trống nếu MT5 cài mặc định
SYMBOL = os.getenv("SYMBOL", "XAUUSD")  # tuỳ sàn: XAUUSD, XAUUSDm, GOLD...
ALLOW_LIVE = os.getenv("ALLOW_LIVE", "false").lower() == "true"  # chặn tài khoản thật nếu false
MAGIC = 20261110  # đánh dấu lệnh do bot mở


def _set(key: str, value: str):
    """Ghi một khoá vào .env. set_key ghi ra file tạm rồi đổi tên đè lên .env; trên Windows bước đổi tên thỉnh thoảng
    bị từ chối (WinError 5) khi trình diệt virus/đánh chỉ mục đang mở file vừa ghi -> dọn file tạm và thử lại."""
    ENV_PATH.parent.mkdir(parents=True, exist_ok=True)
    ENV_PATH.touch(exist_ok=True)
    for attempt in range(6):
        try:
            return set_key(ENV_PATH, key, value)
        except PermissionError as e:
            if e.filename and Path(e.filename).name.startswith(".tmp_"):
                Path(e.filename).unlink(missing_ok=True)
            if attempt == 5:
                raise
            time.sleep(0.05 * (attempt + 1))


def save_credentials(login: int, password: str, server: str):
    """Ghi thông tin đăng nhập vào .env (mật khẩu rỗng = không ghi nhớ). Mật khẩu được mã hoá, không ghi chữ thường."""
    _set("MT5_LOGIN", str(login))
    _set("MT5_PASSWORD", "")
    _set("MT5_PASSWORD_ENC", base64.b64encode(_dpapi(password.encode(), True)).decode() if password else "")
    _set("MT5_SERVER", server)


def save_symbol(symbol: str):
    _set("SYMBOL", symbol)
