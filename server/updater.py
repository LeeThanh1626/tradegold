"""Cập nhật app qua GitHub Releases: so phiên bản đang chạy với release mới nhất, tải bộ cài về và cài đè.
Chỉ bản đóng gói (.exe) mới tự cài được; chạy bằng run.bat thì chỉ báo có bản mới kèm link."""

import json
import os
import subprocess
import tempfile
import threading
import time
import urllib.request

from . import config

VERSION = "1.3.2"  # đổi ở đây khi ra bản mới; build.bat lấy số này đặt cho bộ cài
REPO = "LeeThanh1626/tradegold"
ASSET = "TradeDeskAI-Setup.exe"
CHECK_EVERY = 30 * 60  # GitHub cho 60 lần gọi/giờ khi không đăng nhập -> nhớ kết quả 30 phút

_cache: dict = {"at": 0.0, "release": None}
_install = {"state": "idle", "progress": 0.0, "error": None}  # idle | downloading | installing | error
_lock = threading.Lock()


def parse(v: str) -> tuple[int, ...]:
    """'v1.2.0' -> (1, 2, 0); phần không phải số bị bỏ qua."""
    return tuple(int(p) for p in v.lstrip("vV").split(".") if p.isdigit())


def _latest_release() -> dict | None:
    if time.time() - _cache["at"] < CHECK_EVERY:
        return _cache["release"]
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/releases/latest",
                                 headers={"Accept": "application/vnd.github+json", "User-Agent": "TradeDeskAI"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            release = json.load(r)
    except (OSError, ValueError):  # mất mạng / chưa có release / GitHub giới hạn -> thử lại lần kiểm tra sau
        release = None
    _cache.update(at=time.time(), release=release)
    return release


def status() -> dict:
    rel = _latest_release()
    latest = rel["tag_name"].lstrip("vV") if rel else None
    asset = next((a for a in (rel or {}).get("assets", []) if a["name"] == ASSET), None)
    return {
        "current": VERSION,
        "latest": latest,
        "available": bool(latest) and parse(latest) > parse(VERSION),
        "notes": (rel or {}).get("body") or "",
        "url": (rel or {}).get("html_url") or f"https://github.com/{REPO}/releases",
        "can_install": config.FROZEN and asset is not None,
        "install": dict(_install),
    }


def install(on_exit) -> dict:
    """Tải bộ cài ở luồng nền rồi chạy cài im lặng; on_exit() tắt app để bộ cài ghi đè được file.
    Bộ cài cài xong tự mở lại app (xem [Run] trong TradeDeskAI.iss)."""
    s = status()
    if not (s["available"] and s["can_install"]):
        raise ValueError("Không có bản cập nhật để cài")
    with _lock:
        if _install["state"] in ("downloading", "installing"):
            return dict(_install)
        _install.update(state="downloading", progress=0.0, error=None)
    url = next(a["browser_download_url"] for a in _cache["release"]["assets"] if a["name"] == ASSET)
    threading.Thread(target=_run, args=(url, s["latest"], on_exit), daemon=True).start()
    return dict(_install)


def _run(url: str, version: str, on_exit):
    path = os.path.join(tempfile.gettempdir(), f"TradeDeskAI-Setup-{version}.exe")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "TradeDeskAI"})
        with urllib.request.urlopen(req, timeout=30) as r, open(path, "wb") as f:
            total, done = int(r.headers.get("Content-Length") or 0), 0
            while chunk := r.read(1 << 20):
                f.write(chunk)
                done += len(chunk)
                if total:
                    _install["progress"] = done / total
        _install.update(state="installing", progress=1.0)
        subprocess.Popen([path, "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS"],
                         creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
    except OSError as e:
        _install.update(state="error", error=str(e))
        return
    time.sleep(2)  # để giao diện kịp thấy trạng thái "đang cài"
    on_exit()
