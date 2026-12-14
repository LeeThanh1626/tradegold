# Nhật ký thay đổi

Mỗi bản phát hành là một mục `## <phiên bản>`. Nội dung mục này hiện trong popup cập nhật của app.

## 1.3.2

- Sửa lỗi bot không tự vào lệnh, nhật ký báo "Cannot load dependency data, is `kernels` correctly installed?": bộ cài thiếu dữ liệu cần để chạy AI xác nhận Chronos.
- Đổi tên app thành **Trade Desk AI**, kèm biểu tượng mới. Bản cập nhật tự chuyển cấu hình cũ (.env, luật nhiều khung) sang và xoá thư mục cài Gold Desk cũ.

## 1.3.1

- **Luật nhiều khung** trong ô Đặt lệnh: bảng ✓/✗ từng điều kiện cho MUA và BÁN (hướng chính, giá về vùng OB/FVG, M5 phá cấu trúc, EMA9/21, RSI). Chọn hướng chính (H4+H1, chỉ H1 hoặc M30+M15) và khung vùng (M30/M15, H4/H1 hoặc tắt) riêng cho từng mã. Lệnh tay chưa đủ luật thì hộp xác nhận hiện cảnh báo, vẫn cho đặt.
- Nút **Gợi ý**: thử mọi tổ hợp hướng chính + vùng trên khoảng 6000 nến M5 gần nhất và gợi ý tổ hợp tốt nhất; bấm Áp dụng để dùng.
- **Bot** chỉ vào lệnh khi đủ luật nhiều khung của mã đang chạy. Khung mặc định của bot đổi sang M5.
- Bot có thêm lựa chọn: nguồn tín hiệu (Kronos hoặc luật nhiều khung), AI xác nhận (Chronos-Bolt, Chronos-2, cả hai hoặc một trong hai), mức AI phải đoán giá đi tối thiểu (×ATR) và hệ số SL/TP. Mặc định giữ như bản trước.
- **So sánh AI** chấm thêm Kronos-small và Chronos-2. Lần chạy đầu sẽ tải hai mô hình này.

## 1.3.0

- **Mỗi tab một mã**: mở thêm tab trình duyệt và chọn mã khác để xem biểu đồ, đặt lệnh, xem vị thế và lịch sử của nhiều mã song song. Đổi mã ở một tab không ảnh hưởng tab khác; F5 vẫn giữ mã của tab.
- Đổi mã không còn phải tắt bot hay đóng lệnh của mã cũ trước.
- **Bot** giao dịch mã của tab bấm bật bot và giữ mã đó tới khi tắt; các tab khác hiện "Đang chạy trên <mã>".
- Popup cập nhật: ghi chú phát hành không còn hiện dấu * thừa.

## 1.2.0

- **Tự cập nhật**: app kiểm tra bản mới trên GitHub khi mở và mỗi 30 phút; có bản mới thì hiện popup kèm danh sách tính năng mới. Chọn *Cập nhật ngay* (app tự tải bộ cài, cài và mở lại), *Để sau* hoặc *Bỏ qua bản này*.
- **Bot**: nhập % lỗ tối đa mỗi ngày và ô "Bỏ qua giới hạn lỗ" ở khung Bot tự động.
- **Bộ lọc kỹ thuật**: sau khi Kronos và Chronos cùng hướng, EMA9/EMA21, RSI 14 hoặc xu hướng BOS/CHoCH ngược tín hiệu thì bot đứng ngoài; nhật ký ghi rõ lý do.
- **Backtest**: hiện hai kết quả cạnh nhau, có bộ lọc (luật của bot) và không có bộ lọc.
- Sửa lỗi server chậm làm request dồn lại khiến giao diện treo "pending".
- Giao diện: bỏ robot 3D, giữ khung chat nhật ký AI; thêm dải mã số 0/1 chạy ở hai mép màn hình.
