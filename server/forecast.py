"""Dự đoán tương lai bằng AI chạy trên CPU:
- Kronos-mini (github.com/shiyu-coder/Kronos, MIT): đoán cả nến OHLC.
- Chronos-Bolt Small (github.com/amazon-science/chronos-forecasting, Apache-2.0): đoán giá đóng + vùng 10–90%.
- Kronos-small và Chronos-2: chỉ dùng trong bảng So sánh AI, lần đầu tải từ Hugging Face.
Chỉ là phỏng đoán của mô hình để tham khảo, không phải khuyến nghị đầu tư."""

import os
import threading
import time

import numpy as np
import pandas as pd

from . import config, mt5_client as mt
from .config import RESOURCE_DIR

LOOKBACK = 400   # số nến đã đóng đưa vào mô hình
LIVE_REFRESH = 25  # giây, ngắn nhất giữa 2 lần đoán lại cho biểu đồ (biểu đồ hỏi mỗi 30 giây)
PATHS = 8        # số kịch bản lấy mẫu, dùng để tính nến trung bình và vùng dao động
TF_SECONDS = {"M1": 60, "M5": 300, "M15": 900, "M30": 1800, "H1": 3600, "H4": 14400, "D1": 86400}

_lock = threading.Lock()
_predictors: dict[str, object] = {}
_cache: dict[str, tuple[int, dict]] = {}
_chronos_lock = threading.Lock()  # khoá riêng: Chronos không phải chờ Kronos (chậm hơn nhiều)
_chronos: dict[str, object] = {}
# tên -> (mô hình, tokenizer, số nến tối đa mô hình xem được)
KRONOS = {
    "mini": ("NeoQuasar/Kronos-mini", "NeoQuasar/Kronos-Tokenizer-2k", 2048),
    "small": ("NeoQuasar/Kronos-small", "NeoQuasar/Kronos-Tokenizer-base", 512),
}
CHRONOS_BOLT, CHRONOS_2 = "amazon/chronos-bolt-small", "amazon/chronos-2"


def _src(repo):
    """Bản cài .exe có sẵn mô hình trong thư mục models/; chạy từ mã nguồn thì lần đầu tải từ Hugging Face."""
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")  # cảnh báo vô hại trên Windows
    local = RESOURCE_DIR / "models" / repo.split("/")[1]
    if not local.exists() and not config.FROZEN:
        local = RESOURCE_DIR / "packaging" / "models" / repo.split("/")[1]
    return str(local) if local.exists() else repo


def _live_stamp(live_time: int, tf: str):
    """Dấu để biết đã tới lúc đoán lại cho biểu đồ chưa: mỗi 1/10 nến, từ LIVE_REFRESH giây tới 5 phút.
    Khung lớn thì nến đang chạy đổi chậm, đoán lại dày chỉ tốn CPU."""
    return live_time, int(time.time()) // min(max(TF_SECONDS[tf] // 10, LIVE_REFRESH), 300)


def _load(name="mini"):
    if name not in _predictors:
        try:
            from .kronos import Kronos, KronosPredictor, KronosTokenizer
        except ImportError as e:
            raise RuntimeError(f"Chưa cài PyTorch/Kronos ({e.name}). Chạy: pip install -r requirements.txt") from e
        repo, tok_repo, max_context = KRONOS[name]
        tokenizer = KronosTokenizer.from_pretrained(_src(tok_repo))
        model = Kronos.from_pretrained(_src(repo))
        _predictors[name] = KronosPredictor(model, tokenizer, max_context=max_context)
    return _predictors[name]


def predicted_moves(bars: list[dict], tf: str, idxs: list[int], ctx: int, horizon: int, samples: int = 1,
                    model: str = "mini") -> dict[int, float]:
    """Cho từng nến đã đóng bars[i]: giá đóng Kronos dự đoán sau `horizon` nến trừ giá đóng bars[i].
    Dùng ctx nến trước đó và `samples` kịch bản/nến (lấy trung bình). Bảng So sánh AI dùng 256 nến, 1 kịch bản cho nhanh;
    bot và backtest dùng 400 nến, 8 kịch bản."""
    with _lock:
        predictor = _load(model)
    step, out = TF_SECONDS[tf], {}
    for k in range(0, len(idxs), 50):  # chia nhóm cho đỡ tốn RAM
        part = idxs[k:k + 50]
        wins = [bars[i - ctx + 1:i + 1] for i in part]
        preds = predictor.predict_batch(
            [pd.DataFrame(w)[["open", "high", "low", "close", "volume"]].astype(float) for w in wins],
            [pd.Series(pd.to_datetime([b["time"] for b in w], unit="s")) for w in wins],
            [pd.Series(pd.to_datetime([bars[i]["time"] + j * step for j in range(1, horizon + 1)], unit="s")) for i in part],
            pred_len=horizon, T=1.0, top_p=0.9, sample_count=samples, verbose=False,
        )
        for i, p in zip(part, preds):
            out[i] = float(p["close"].iloc[-1]) - bars[i]["close"]
    return out


def forecast(bars: list[dict], tf: str, pred_len: int, live: bool = False) -> dict:
    """bars: nến từ MT5, nến cuối là nến đang chạy. Dự đoán pred_len nến TIẾP SAU nến đang chạy.
    live=False (bot): chỉ dùng nến đã đóng, đoán lại khi có nến mới đóng.
    live=True (biểu đồ): tính cả nến đang chạy dở, đoán lại theo _live_stamp."""
    live_time = int(bars[-1]["time"])
    hist = bars[-LOOKBACK:] if live else bars[:-1][-LOOKBACK:]
    tf_seconds = TF_SECONDS[tf]
    key = f"{mt.sym()}:{tf}:{pred_len}:{live}"  # đổi mã thì không dùng lại kết quả của mã cũ
    stamp = _live_stamp(live_time, tf) if live else live_time
    with _lock:
        hit = _cache.get(key)
        if hit and hit[0] == stamp:  # chưa tới lúc đoán lại -> dùng kết quả cũ
            return hit[1]

        predictor = _load()
        df = pd.DataFrame(hist)[["open", "high", "low", "close", "volume"]].astype(float)
        x_ts = pd.Series(pd.to_datetime([b["time"] for b in hist], unit="s"))
        # live: nến đang chạy đã nằm trong dữ liệu vào, đoán từ nến kế tiếp;
        # không live: bước 0 là nến đang chạy (bỏ đi khi trả về), các bước sau là tương lai
        skip = 0 if live else 1
        times = [live_time + i * tf_seconds for i in range(1 - skip, pred_len + 1)]
        y_ts = pd.Series(pd.to_datetime(times, unit="s"))

        paths = predictor.predict_batch(
            [df] * PATHS, [x_ts] * PATHS, [y_ts] * PATHS,
            pred_len=len(times), T=1.0, top_p=0.9, sample_count=1, verbose=False,
        )
        o, h, l, c = (np.stack([p[col].to_numpy() for p in paths]) for col in ("open", "high", "low", "close"))
        o, h, l, c = o.mean(0), h.mean(0), l.mean(0), c.mean(0)
        lo, hi = np.percentile(np.stack([p["close"].to_numpy() for p in paths]), [10, 90], axis=0)

        candles = [
            {"time": times[i], "open": float(o[i]), "close": float(c[i]),
             "high": float(max(h[i], o[i], c[i])), "low": float(min(l[i], o[i], c[i])),
             "band_low": float(lo[i]), "band_high": float(hi[i])}
            for i in range(skip, len(times))
        ]
        result = {"candles": candles}
        _cache[key] = (stamp, result)
        return result


def _load_chronos(repo):
    if repo not in _chronos:
        try:
            import torch
            from chronos import BaseChronosPipeline
        except ImportError as e:
            raise RuntimeError(f"Chưa cài Chronos ({e.name}). Chạy: pip install -r requirements.txt") from e
        _chronos[repo] = BaseChronosPipeline.from_pretrained(_src(repo), device_map="cpu", dtype=torch.float32)
    return _chronos[repo]


def chronos_quantiles(series: list[list[float]], horizon: int, repo: str = CHRONOS_BOLT) -> np.ndarray:
    """Mảng (số chuỗi, horizon, 3): giá đóng dự đoán ở mức 10%, 50%, 90%."""
    import torch
    with _chronos_lock:
        pipe = _load_chronos(repo)
        q, _ = pipe.predict_quantiles([torch.tensor(s, dtype=torch.float32) for s in series],
                                      prediction_length=horizon, quantile_levels=[0.1, 0.5, 0.9])
    if isinstance(q, list):  # Chronos-2 trả mỗi chuỗi một mảng (1, horizon, 3)
        q = torch.cat(q)
    return q.numpy()


def chronos_forecast(bars: list[dict], tf: str, pred_len: int) -> dict:
    """Đường giá đóng dự đoán bằng Chronos cho biểu đồ: tính cả nến đang chạy, đoán lại theo _live_stamp."""
    live_time = int(bars[-1]["time"])
    key = f"chronos:{mt.sym()}:{tf}:{pred_len}"
    stamp = _live_stamp(live_time, tf)
    hit = _cache.get(key)
    if hit and hit[0] == stamp:
        return hit[1]
    q = chronos_quantiles([[b["close"] for b in bars[-LOOKBACK:]]], pred_len)[0]
    line = [{"time": live_time + (i + 1) * TF_SECONDS[tf], "close": float(q[i, 1]),
             "band_low": float(q[i, 0]), "band_high": float(q[i, 2])} for i in range(pred_len)]
    result = {"line": line}
    _cache[key] = (stamp, result)
    return result
