"""Luật vào lệnh nhiều khung: khung cho hướng chính (H4 + H1, chỉ H1, hoặc M30 + M15), vùng OB/FVG giá phải về (của M30/M15,
của H4/H1 hoặc tắt), chọn riêng cho từng mã; M5 để vào lệnh. Lệnh tay: hiện từng điều kiện và cảnh báo khi chưa đủ. Bot: chỉ vào lệnh khi đủ.
Tính trên nến đã đóng. Chỉ để tham khảo, không phải khuyến nghị đầu tư."""

import json
import threading

import pandas as pd
from smartmoneyconcepts import smc

from . import config, mt5_client as mt
from .analysis import analyze
from .strategy import EMA_FAST, EMA_SLOW, RSI_HIGH, RSI_LOW, RSI_PERIOD, ema, rsi

BARS = 500  # số nến đã đóng mỗi khung, như nút Tự phân tích
TOUCH = 12  # giá chạm vùng trong 12 nến M5 gần nhất (1 giờ) thì tính là đã về vùng

TRENDS = {"H4H1": ("H4", "H1"), "H1": ("H1",), "M30M15": ("M30", "M15")}  # khung hướng chính có thể chọn
ZONES = {"off": (), "M30M15": ("M30", "M15"), "H4H1": ("H4", "H1")}  # khung lấy vùng OB/FVG; off = không cần vùng
DEFAULT = {"trend": "H4H1", "zone": "M30M15"}
SETTINGS_PATH = config.ENV_PATH.parent / "mtf_rules.json"  # {mã: {"trend": ..., "zone": ...}}

# Lý do chặn, ghi vào nhật ký bot
MISSING = {
    "trend": "{tf} chưa cùng hướng",
    "zone": "giá chưa về vùng OB/FVG của {tf}",
    "m5": "M5 chưa phá cấu trúc cùng hướng",
    "ema": "EMA9/21 M5 ngược chiều",
    "rsi": "RSI M5 quá mua/quá bán",
}

_lock = threading.Lock()
_cache: dict[str, tuple[int, dict]] = {}


def _all_settings() -> dict:
    try:
        return json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def settings() -> dict:
    """Cài đặt luật của mã đang chọn (mặc định: hướng H4 + H1, vùng M30/M15)."""
    return {**DEFAULT, **_all_settings().get(mt.sym(), {})}


def save_settings(trend: str, zone: str):
    if trend not in TRENDS or zone not in ZONES:
        raise ValueError("Khung hướng chính hoặc khung vùng không hợp lệ")
    data = _all_settings()
    data[mt.sym()] = {"trend": trend, "zone": zone}
    SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS_PATH.write_text(json.dumps(data, indent=1), encoding="utf-8")


def _closed(tf):
    return mt.candles(tf, BARS + 1)[:-1]


def _fvg_zones(bars):
    """FVG còn hiệu lực: giá có thể đã vào vùng nhưng chưa có nến nào đóng xuyên qua mép bên kia.
    (analyze() bỏ FVG ngay khi giá chạm, nên không dùng được để biết giá đang về vùng.)"""
    ohlc = pd.DataFrame(bars)[["open", "high", "low", "close", "volume"]].astype(float)
    closes = ohlc["close"].to_numpy()
    zones = []
    for i, r in smc.fvg(ohlc, join_consecutive=True).dropna(subset=["FVG"]).iterrows():
        bull, after = r["FVG"] == 1, closes[int(i) + 2:]
        if (after < r["Bottom"]).any() if bull else (after > r["Top"]).any():
            continue
        zones.append({"dir": "bull" if bull else "bear", "top": float(r["Top"]), "bottom": float(r["Bottom"])})
    return zones


def _zones(bars, an=None):
    return [{"dir": z["dir"], "top": z["top"], "bottom": z["bottom"]} for z in (an or analyze)(bars)["ob"]] + _fvg_zones(bars)


def facts(closed, trend_tfs, zone_tfs, an=None, zn=None) -> dict:
    """Số liệu thô để xét luật, từ nến đã đóng của từng khung (closed(tf) -> list nến).
    an/zn: thay analyze/_zones (bộ tìm cài đặt tối ưu truyền bản có bộ nhớ đệm)."""
    an, zn = an or analyze, zn or (lambda b: _zones(b, an))
    m5 = closed("M5")
    recent = m5[-TOUCH:]
    closes = [b["close"] for b in m5]
    touch = {}
    for tf in zone_tfs:  # giá chạm vùng OB/FVG cùng hướng trong TOUCH nến M5 gần nhất
        zs = zn(closed(tf))
        touch[tf] = {side: any(z["dir"] == d and any(b["low"] <= z["top"] and b["high"] >= z["bottom"] for b in recent)
                               for z in zs) for side, d in (("buy", "bull"), ("sell", "bear"))}
    return {
        "trend": {tf: an(closed(tf))["trend"] for tf in trend_tfs},
        "touch": touch,
        "m5": an(m5)["trend"],
        "ema_up": ema(closes, EMA_FAST) > ema(closes, EMA_SLOW),
        "rsi": rsi(closes, RSI_PERIOD),
    }


def rules(f: dict, cfg: dict) -> dict:
    """Từng điều kiện của MUA và BÁN theo cài đặt cfg ({"trend", "zone"})."""
    out = {}
    for side, d in (("buy", "bull"), ("sell", "bear")):
        rs = [{"key": "trend", "tf": tf, "ok": f["trend"][tf] == d} for tf in TRENDS[cfg["trend"]]]
        if ZONES[cfg["zone"]]:
            touched = [tf for tf in ZONES[cfg["zone"]] if f["touch"][tf][side]]
            rs.append({"key": "zone", "tf": "/".join(ZONES[cfg["zone"]]), "ok": bool(touched),
                       "detail": ", ".join(touched)})
        rs += [
            {"key": "m5", "ok": f["m5"] == d},
            {"key": "ema", "ok": f["ema_up"] == (side == "buy")},
            {"key": "rsi", "ok": f["rsi"] < RSI_HIGH if side == "buy" else f["rsi"] > RSI_LOW,
             "detail": f"{f['rsi']:.0f}"},
        ]
        out[side] = {"ok": all(x["ok"] for x in rs), "rules": rs}
    return out


def check() -> dict:
    """Từng điều kiện cho cả MUA lẫn BÁN của mã đang chọn, kèm cài đặt luật. Tính lại khi có nến M5 mới đóng
    hoặc đổi cài đặt."""
    m5_time = _closed("M5")[-1]["time"]
    cfg = settings()
    stamp = (m5_time, cfg["trend"], cfg["zone"])
    with _lock:
        hit = _cache.get(mt.sym())
        if hit and hit[0] == stamp:
            return hit[1]
        result = {"settings": cfg, **rules(facts(_closed, TRENDS[cfg["trend"]], ZONES[cfg["zone"]]), cfg)}
        _cache[mt.sym()] = (stamp, result)
        return result


def missing(side: str) -> str | None:
    """Các điều kiện chưa đạt của lệnh `side` ('buy'/'sell'), hoặc None nếu đủ luật."""
    fails = [MISSING[x["key"]].format(tf=x.get("tf")) for x in check()[side]["rules"] if not x["ok"]]
    return ", ".join(fails) or None
