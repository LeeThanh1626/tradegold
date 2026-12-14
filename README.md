# Trade Desk AI — app trade vàng (XAUUSD) qua MetaTrader 5

Dashboard web (React + shadcn/ui) + bot tự động (Python) điều khiển tài khoản MT5 trên máy Windows của bạn.

## Tải về

⬇️ **[Tải Trade Desk AI cho Windows (x64)](https://github.com/LeeThanh1626/tradegold/releases/latest/download/TradeDeskAI-Setup.exe)**

Mọi phiên bản và ghi chú phát hành: [Releases](https://github.com/LeeThanh1626/tradegold/releases) · [CHANGELOG.md](CHANGELOG.md).

Chạy bộ cài (không cần quyền admin, cài cho người dùng hiện tại). Máy cần có **terminal MetaTrader 5** (xem *Cài đặt lần đầu* bên dưới); không cần Python hay Node.

**Cập nhật:** khi có bản mới trên GitHub, app đang mở sẽ hiện popup kèm danh sách tính năng mới (kiểm tra lúc mở app và mỗi 30 phút):
- **Cập nhật ngay**: app tự tải bộ cài, tắt (bot dừng, lệnh đang mở vẫn còn trên sàn với SL/TP), cài im lặng rồi tự mở lại; tab trình duyệt đang mở tự tải lại giao diện mới.
- **Để sau**: đóng popup, nút **Cập nhật vX.Y.Z** ở góc trái dưới để mở lại.
- **Bỏ qua bản này**: không nhắc bản đó nữa (bản mới hơn vẫn nhắc).

Chạy bằng `run.bat` (mã nguồn) thì popup chỉ có nút mở trang GitHub. Bản 1.1.0 trở về trước chưa có tự cập nhật: cài đè bản mới một lần bằng link trên.

## Cài đặt lần đầu

1. **Cài terminal MetaTrader 5** (bắt buộc — thư viện Python nói chuyện với terminal, không gọi thẳng lên sàn):
   tải tại https://www.metatrader5.com/en/download, cài mặc định.
2. Đăng nhập tài khoản: **cách 1** đăng nhập ngay trong MT5 (**File → Login to Trade Account**, tick *Save password*) — app tự dùng tài khoản đó; **cách 2** mở app rồi nhập số tài khoản / mật khẩu / máy chủ ở màn hình đăng nhập trên web.
3. Bật giao dịch tự động: **Tools → Options → Expert Advisors → Allow algorithmic trading**, và nút **Algo Trading** trên thanh công cụ phải xanh.
4. Mã giao dịch: mặc định là vàng. Sàn không có `XAUUSD` thì app tự dò tên khác (`XAUUSDm`, `XAUUSD.r`, `GOLD`…). Muốn đổi mã (bất kỳ mã nào sàn có): bấm vào tên mã trên thanh trên, gõ để tìm, chọn.
   **Mỗi tab trình duyệt một mã riêng**: mở thêm tab (Ctrl+T rồi vào `http://127.0.0.1:8000`, hoặc nhân bản tab) và chọn mã khác để xem biểu đồ, đặt lệnh, xem vị thế/lịch sử của mã đó song song. Đổi mã ở một tab không ảnh hưởng tab khác và bot; lệnh đang mở của mã cũ vẫn giữ nguyên. F5 vẫn giữ mã của tab. Mã chọn gần nhất được lưu vào `SYMBOL` trong `.env` làm mã mặc định cho tab mới và lần mở app sau.
5. (Tuỳ chọn) Điền sẵn `MT5_LOGIN` / `MT5_PASSWORD` / `MT5_SERVER` trong `.env` (mật khẩu điền tay là chữ thường). Đăng nhập trên web có tick "Ghi nhớ" thì app lưu mật khẩu **đã mã hoá** (Windows DPAPI, chỉ người dùng Windows này trên máy này giải được) vào `MT5_PASSWORD_ENC` và xoá `MT5_PASSWORD`; bấm Đăng xuất sẽ xoá mật khẩu khỏi file.

## Chạy

Nhấp đúp **`run.bat`** → trình duyệt mở `http://127.0.0.1:8000`.

Lần đầu `run.bat` tự build giao diện. Sau khi sửa code giao diện, chạy lại `npm run build` trong thư mục `web` (hoặc xoá `web\dist`).

## Có gì trong app

Dữ liệu realtime qua WebSocket (~4 lần/giây), nến cuối trên biểu đồ chạy theo từng tick. Khi mở/F5 trang hiện skeleton rồi mờ dần sang dữ liệu thật; mất kết nối thì tự kết nối lại.

| Khu vực | Chức năng |
|---|---|
| Thanh trên | Giá Bid/Ask nháy màu khi đổi, spread, nút VI/EN, nút Sáng/Tối/Theo hệ thống, menu tài khoản (đăng xuất), trạng thái kết nối |
| 4 thẻ | Số dư, Equity, Lãi/lỗ đang mở, Ký quỹ khả dụng |
| Biểu đồ | [KLineChart](https://github.com/klinecharts/KLineChart) (Apache-2.0): nến M1→D1; chỉ báo EMA, MA, Bollinger, SAR (trên nến) và VOL, MACD, RSI, KDJ, CCI, Williams %R (khung riêng); công cụ vẽ: đường xu hướng, tia, đường ngang/dọc, kênh song song, kênh giá, Fibonacci, mức giá, bút vẽ, nam châm OHLC, ẩn/hiện, xoá. Hình vẽ và chỉ báo được nhớ sau F5. Đường giá mở/SL/TP của lệnh đang mở |
| Tự phân tích | Nút **Tự phân tích** trên biểu đồ (thư viện [smart-money-concepts](https://github.com/joshyattridge/smart-money-concepts), MIT): tự vẽ Order Block, FVG chưa lấp, BOS/CHoCH, đỉnh/đáy HH-HL-LH-LL, vùng thanh khoản $$$ và nhãn xu hướng cấu trúc. Làm mới mỗi 30 giây và khi đổi khung. Chỉ để tham khảo, không phải khuyến nghị |
| Dự đoán AI | Nút **Dự đoán AI** trên biểu đồ, bật/tắt từng mô hình (đều chạy bằng CPU): [Kronos](https://github.com/shiyu-coder/Kronos)-mini (MIT) vẽ 30 nến tương lai dạng mờ kèm vùng dao động 10–90% của 8 kịch bản; [Chronos-Bolt](https://github.com/amazon-science/chronos-forecasting) Small (Apache-2.0) vẽ đường giá đóng + vùng 10–90%. Tính cả nến đang chạy; đoán lại mỗi 1/10 nến (từ 25 giây ở M1 tới tối đa 5 phút ở H1 trở lên), mỗi lần Kronos tốn khoảng 5 giây CPU. Bot thì chỉ chạy Kronos khi có nến mới đóng. Chỉ để tham khảo, không phải khuyến nghị |
| So sánh AI | Tab **So sánh AI** ở bảng dưới: cho Kronos, Kronos-small, Chronos-Bolt và Chronos-2 đoán lại 100 nến cũ của mã + khung đang chọn (mỗi điểm chỉ xem 256 nến trước đó, đoán giá đóng sau 10 nến) rồi so với giá thật và với mốc "giá đứng yên". Đo độ sát của dự đoán, không phải lãi/lỗ của bot |
| Backtest | Tab **Backtest** ở bảng dưới: chạy lại đúng luật của bot (Kronos 400 nến × 8 kịch bản, Chronos xác nhận, bộ lọc kỹ thuật, SL/TP theo ATR, đảo chiều) trên 100/300/600 nến cũ của mã + khung đang chọn, với số lot của bot. Chạy nền ở server (khoảng 2 giây mỗi nến), có thanh tiến độ và nút Dừng; F5 hay sang tab khác vẫn chạy tiếp. Kết quả: tổng lãi/lỗ, số lệnh, tỷ lệ thắng, trung bình mỗi lệnh, tổng lãi / tổng lỗ, sụt giảm lớn nhất và danh sách lệnh; hiện hai khối cạnh nhau: có bộ lọc kỹ thuật (luật bot đang dùng) và không có bộ lọc (chỉ cần hai AI cùng hướng) để so sánh. Giả định: vào ở giá mở nến kế tiếp, spread cố định bằng spread lúc bấm chạy, một nến chạm cả SL lẫn TP tính là SL; chưa tính phí hoa hồng, phí qua đêm và giới hạn lỗ ngày. Kết quả quá khứ không nói trước được tương lai |
| Terminal AI | Nút mặt robot ở góc phải dưới: bấm vào mở khung chat hiện "terminal" nhật ký AI theo thời gian thực (dự đoán, mở/đóng lệnh, cảnh báo); có chấm xanh khi có dòng mới; khung đang mở thì F5 vẫn mở. Hai mép màn hình (từ 1280px trở lên) có dải mã số 0/1 chạy kiểu "hacker" |
| Đặt lệnh | Khối lượng (+/−, chọn nhanh), SL/TP tuỳ chọn có kiểm tra hợp lệ, hộp xác nhận trước khi gửi |
| Bot | 1 bot AI duy nhất, giao dịch mã của tab bấm bật bot (tab khác thấy "Đang chạy trên <mã>"): bật/tắt (có xác nhận), chọn khung + số lot, tự tính tiền lỗ/lời ở SL/TP và ký quỹ, cảnh báo khi MT5 chặn lệnh |
| Bảng dưới | Vị thế (đóng từng lệnh / đóng tất cả), Lịch sử (tổng lãi/lỗ, tỷ lệ thắng), Nhật ký bot |

## Bot làm gì

Một bot AI duy nhất (chỉ để minh hoạ, không phải khuyến nghị đầu tư), giao dịch **mã của tab bấm bật bot** và giữ mã đó tới khi tắt, kể cả khi tab đổi sang mã khác. Bạn chỉ chọn **khung** (M1 → D1) và nhập **số lot mỗi lệnh** (0.01 lot vàng = 1 ounce) rồi bấm **Áp dụng**. Bot tự tính và hiện ngay: chạm SL mất bao nhiêu tiền, chạm TP lời bao nhiêu, ký quỹ cần (tính bằng hàm của MT5, cảnh báo nếu không đủ ký quỹ). Cài đặt mất khi tắt app.

- Kiểm tra mỗi 5 giây, chỉ hành động khi có nến mới đóng ở khung đã chọn. Hai AI cùng đoán giá đóng sau 10 nến:
  - **Kronos** ra tín hiệu: giá dự đoán cao hơn giá đóng hiện tại ≥ 0.5 × ATR → BUY, thấp hơn ≥ 0.5 × ATR → SELL, còn lại đứng ngoài.
  - **Chronos** xác nhận: chỉ vào lệnh khi Chronos cũng đoán cùng hướng. Hai AI ngược hướng → đứng ngoài (lệnh đang có giữ nguyên). Kronos lấy mẫu ngẫu nhiên nên tín hiệu nhiễu; Chronos cho kết quả cố định nên dùng làm bộ lọc.
  - **Bộ lọc kỹ thuật** (sau khi hai AI đã cùng hướng, tính trên 400 nến đã đóng): chỉ BUY khi EMA9 nằm trên EMA21, RSI 14 dưới 70 và xu hướng của Tự phân tích (lần phá cấu trúc BOS/CHoCH gần nhất) không phải giảm; SELL thì ngược lại (EMA9 dưới EMA21, RSI trên 30, xu hướng không phải tăng). Có thứ nào ngược tín hiệu → đứng ngoài (lệnh đang có giữ nguyên), nhật ký ghi rõ lý do.
- Lệnh ngược chiều của bot bị đóng khi AI đảo chiều. Tối đa 1 lệnh cùng lúc (không vào chồng lệnh).
- SL = 1.5 × ATR, TP = 3 × ATR của khung đã chọn.
- Sàn từ chối lệnh hoặc rớt mạng (lỗi tạm thời) → 5 giây sau thử lại đúng nến đó, tối đa 3 lần rồi mới bỏ nến.
- Lỗ trong ngày (tính trên cả tài khoản, mọi mã, theo ngày của giờ server) vượt mức đã nhập (mặc định 3% số dư đầu ngày, chỉnh ở khung Bot tự động) → ngừng vào lệnh mới. Tích "Bỏ qua giới hạn lỗ" thì bot không dừng vì lỗ ngày nữa.
- Tắt bot lúc AI đang dự đoán dở thì bước đó không gửi lệnh nữa.
- Nút **Algo Trading** trong MT5 tắt → bot không gửi lệnh, hiện cảnh báo đỏ trong bảng Bot; bật lại là bot vào lệnh ngay ở nến hiện tại.
- Bot chỉ quản lý lệnh có magic `20261110`; lệnh bạn đặt tay không bị bot đụng tới.

Các mức cố định nằm trong `BotSettings` ở `server/bot.py`.

## An toàn

- `ALLOW_LIVE=false` (mặc định): app **từ chối chạy** nếu terminal đang đăng nhập tài khoản thật. Kiểm tra ở mọi lời gọi, nên đổi sang tài khoản thật ngay trong terminal lúc app đang chạy cũng bị chặn.
- Server chỉ nghe ở `127.0.0.1` (không có đăng nhập) — đừng đổi sang `0.0.0.0` hay mở port ra internet. Server từ chối (403) mọi yêu cầu có `Origin`/`Host` không phải máy này, nên trang web lạ đang mở trong trình duyệt không bật bot, đóng lệnh hay đọc số dư được.
- File `.env` chứa mật khẩu (bản lưu từ web đã mã hoá), đã nằm trong `.gitignore`.
- Bot chạy trong tiến trình Python: tắt cửa sổ `run.bat` là bot dừng (lệnh đang mở vẫn còn trên sàn với SL/TP).

## Đóng gói bộ cài để chia sẻ

Nhấp đúp **`packaging\build.bat`** → ra `packaging\Output\TradeDeskAI-Setup.exe` (cần .venv đã cài `requirements.txt`, Node, [Inno Setup 6](https://jrsoftware.org/isinfo.php)).

- Bộ cài kèm sẵn Python, PyTorch và các mô hình Kronos + Chronos: máy nhận **không cần cài Python/Node**, chỉ cần terminal MT5.
- Cài cho người dùng hiện tại (không cần quyền admin) vào `%LOCALAPPDATA%\Programs\Trade Desk AI`, có shortcut Start menu / Desktop và mục gỡ cài đặt.
- Bản cài **không có cửa sổ console**: mở app thì hiện icon đồng xu vàng dưới khay hệ thống (góc phải taskbar) và tự mở trình duyệt. Bấm vào icon: **Mở Trade Desk AI** · **Bot tự động** (bật có hỏi xác nhận / tắt) · **Thoát Trade Desk AI** (tắt app, bot dừng; lệnh đang mở vẫn còn trên sàn với SL/TP). Mở app lần nữa khi đang chạy thì chỉ mở trình duyệt. Log ghi ở `%APPDATA%\TradeDeskAI\tradedeskai.log`.
- Cấu hình nằm ở `%APPDATA%\TradeDeskAI\.env` (shortcut **Sửa cấu hình Trade Desk AI** trong Start menu). Bộ cài **không** mang theo `.env` của máy build, nên mật khẩu MT5 của bạn không bị chia sẻ.
- App trước đây tên **Gold Desk**. Bộ cài mới (kể cả khi tự cập nhật từ bản cũ) xoá thư mục cài và shortcut cũ, chép cấu hình từ `%APPDATA%\GoldDesk` sang `%APPDATA%\TradeDeskAI` nếu chưa có. Release vẫn kèm bản sao `GoldDesk-Setup.exe` để app bản cũ tìm thấy bản cập nhật.
- Phiên bản lấy từ `VERSION` trong `server/updater.py` (app so số này với release trên GitHub).

### Phát hành bản mới lên GitHub

1. Tăng `VERSION` trong `server/updater.py` (vd `1.3.0`) và thêm mục `## 1.3.0` vào đầu `CHANGELOG.md` (nội dung này hiện trong popup cập nhật).
2. Commit, rồi đẩy tag cùng số: `git tag v1.3.0` và `git push origin main v1.3.0`.
3. GitHub Actions (`.github/workflows/release.yml`) build bộ cài trên Windows (khoảng 20–40 phút) và tạo Release kèm `TradeDeskAI-Setup.exe`. Tag khác `VERSION` hoặc CHANGELOG thiếu mục thì workflow báo lỗi, không phát hành.
- Windows SmartScreen có thể cảnh báo "unknown publisher" vì bộ cài chưa ký số; người nhận bấm **More info → Run anyway**.

## Cấu trúc

```
server/            Backend Python (FastAPI)
  config.py        Đọc .env
  mt5_client.py    Kết nối MT5, lấy giá/nến/vị thế, gửi lệnh
  strategy.py      Tín hiệu AI, ATR, bộ lọc kỹ thuật (EMA, RSI, xu hướng)
  bot.py           Vòng lặp bot + giới hạn rủi ro
  forecast.py      Dự đoán bằng Kronos-mini (nến) và Chronos-Bolt (đường giá đóng); Kronos-small và Chronos-2 chỉ dùng trong So sánh AI
  compare.py       Bảng điểm So sánh AI trên nến cũ
  backtest.py      Backtest: chạy lại luật của bot trên nến cũ, tính lãi/lỗ
  analysis.py      Tự phân tích Smart Money Concepts
  updater.py       Phiên bản app, kiểm tra release mới trên GitHub, tải và cài bản cập nhật
  kronos/          Mã mô hình Kronos chép từ github.com/shiyu-coder/Kronos (MIT, giữ LICENSE)
  app.py           API /api/* và phục vụ giao diện
launcher.py        Điểm vào của TradeDeskAI.exe (server + icon khay + mở trình duyệt); chạy thử: .venv\Scripts\python launcher.py
packaging/         build.bat, TradeDeskAI.iss (Inno Setup), icon.ico (vẽ bằng make_icon.py)
tests/             Test tự động + MetaTrader5 giả (fake_mt5.py)
web/               Frontend Vite + React + Tailwind + shadcn/ui (Radix)
  src/components/  top-bar, account-stats, price-chart, order-ticket, bot-panel, activity-tabs, ai-terminal (khung chat nhật ký AI), code-rain (mã số chạy hai bên)
```

Phát triển giao diện có hot-reload: chạy backend bằng `run.bat`, rồi trong `web` chạy `npm run dev` và mở `http://localhost:5173`.

## Test và chạy thử không cần MT5

Tất cả dùng MetaTrader5 giả (`tests/fake_mt5.py`) và một file `.env` tạm: không đụng terminal thật, không gửi lệnh lên sàn, không sửa `.env` của bạn.

- Chạy test: `.venv\Scripts\python -m unittest discover -s tests -t .`
- Xem/thử giao diện (đặt lệnh, bật bot, đổi mã… trên dữ liệu giả): `.venv\Scripts\python -m tests.run_fake` rồi mở `http://127.0.0.1:8011`.
