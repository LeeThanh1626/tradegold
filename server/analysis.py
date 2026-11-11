"""Tự phân tích theo Smart Money Concepts (thư viện smartmoneyconcepts, MIT).
Trả về các vùng/mức đã lọc gọn để vẽ lên biểu đồ. Chỉ để tham khảo, không phải khuyến nghị đầu tư."""

import pandas as pd
from smartmoneyconcepts import smc


def _valid_index(v) -> bool:
    return pd.notna(v) and v > 0


def analyze(bars: list[dict], swing_length: int = 10) -> dict:
    """bars: các nến ĐÃ ĐÓNG (không gồm nến đang chạy), mỗi nến có time/open/high/low/close/volume."""
    if len(bars) < swing_length * 3:
        return {"swings": [], "fvg": [], "structure": [], "ob": [], "liquidity": [], "trend": None}

    times = [int(b["time"]) for b in bars]
    ohlc = pd.DataFrame(bars)[["open", "high", "low", "close", "volume"]].astype(float)

    def t(i):
        return times[int(i)]

    sw = smc.swing_highs_lows(ohlc, swing_length=swing_length)
    fvg = smc.fvg(ohlc, join_consecutive=True)
    bc = smc.bos_choch(ohlc, sw, close_break=True)
    ob = smc.ob(ohlc, sw, close_mitigation=False)
    liq = smc.liquidity(ohlc, sw, range_percent=0.01)

    # Đỉnh/đáy kèm nhãn HH/LH (đỉnh) và HL/LL (đáy) so với đỉnh/đáy trước
    swings, last_hi, last_lo = [], None, None
    for i, row in sw.dropna(subset=["HighLow"]).iterrows():
        price = float(row["Level"])
        if row["HighLow"] == 1:
            label = "HH" if last_hi is None or price > last_hi else "LH"
            last_hi = price
            swings.append({"time": t(i), "price": price, "type": "high", "label": label})
        else:
            label = "LL" if last_lo is None or price < last_lo else "HL"
            last_lo = price
            swings.append({"time": t(i), "price": price, "type": "low", "label": label})

    # Khoảng trống giá chưa bị lấp
    gaps = [
        {"time": t(i), "top": float(r["Top"]), "bottom": float(r["Bottom"]), "dir": "bull" if r["FVG"] == 1 else "bear"}
        for i, r in fvg.dropna(subset=["FVG"]).iterrows()
        if not _valid_index(r["MitigatedIndex"])
    ]

    # Phá cấu trúc: từ điểm swing tạo mức tới nến phá mức đó
    structure = []
    for i, r in bc.dropna(subset=["BOS", "CHOCH"], how="all").iterrows():
        is_bos = pd.notna(r["BOS"])
        d = r["BOS"] if is_bos else r["CHOCH"]
        structure.append({
            "time": t(i),
            "end": t(r["BrokenIndex"]) if _valid_index(r["BrokenIndex"]) else None,
            "price": float(r["Level"]),
            "kind": "BOS" if is_bos else "CHoCH",
            "dir": "bull" if d == 1 else "bear",
        })

    # Order block chưa bị chạm lại
    blocks = [
        {"time": t(i), "top": float(r["Top"]), "bottom": float(r["Bottom"]),
         "dir": "bull" if r["OB"] == 1 else "bear", "strength": round(float(r["Percentage"]), 1)}
        for i, r in ob.dropna(subset=["OB"]).iterrows()
        if not _valid_index(r["MitigatedIndex"])
    ]

    # Vùng thanh khoản (nhiều đỉnh/đáy sát nhau) chưa bị quét
    pools = [
        {"time": t(i), "end": t(r["End"]) if _valid_index(r["End"]) else None,
         "price": float(r["Level"]), "dir": "bull" if r["Liquidity"] == 1 else "bear"}
        for i, r in liq.dropna(subset=["Liquidity"]).iterrows()
        if not _valid_index(r["Swept"])
    ]

    return {
        "swings": swings[-20:],
        "fvg": gaps[-8:],
        "structure": structure[-6:],
        "ob": blocks[-6:],
        "liquidity": pools[-4:],
        "trend": structure[-1]["dir"] if structure else None,
    }
