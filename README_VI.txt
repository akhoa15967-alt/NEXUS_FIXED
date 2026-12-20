NEXUS — FLOATING AUDIO VISUALIZER  (bản 1.1.1 — đã sửa lỗi đường dẫn thư viện)
=======================================================================
Chrome Extension Manifest V3. Yêu cầu: Google Chrome 116 trở lên (Windows).

CÀI ĐẶT (BẢN MỚI)
1. Giải nén NEXUS_FIXED.zip vào một thư mục cố định (ví dụ D:\NEXUS). Sau khi giải nén phải thấy manifest.json, three.min.js, visualizer.js và các tệp còn lại nằm cùng cấp trong thư mục NEXUS_FIXED. Đừng xóa thư mục này sau khi cài.
2. Nếu đã cài bản cũ: vào chrome://extensions/ và bấm "Remove" bản cũ (hoặc bấm nút tải lại ⟳ sau khi ghi đè file).
3. Mở chrome://extensions/ → bật "Developer mode" → "Load unpacked" → chọn thư mục NEXUS (thư mục chứa manifest.json).
4. Ghim biểu tượng NEXUS lên thanh công cụ (tùy chọn).
5. Tải lại (F5) các tab YouTube đang mở trước khi dùng lần đầu.

SỬ DỤNG
1. Mở YouTube / YouTube Music và bật nhạc.
2. Bấm biểu tượng NEXUS ngay trên tab đó → START VISUALIZER.
3. Hologram 4 thành phần (Central Core, Frequency Spectrum, Particle System, Energy Rings) nổi trên video. Âm thanh vẫn ra loa bình thường.
4. Thanh nhỏ phía trên overlay:  kéo "⠿ NEXUS" để di chuyển (nhấp đúp = đặt lại vị trí);  "–" thu nhỏ thành biểu tượng tròn (bấm để mở lại);
   "×" ẩn overlay (vẫn đang phân tích, hiện lại bằng SHOW trong popup).
5. Popup:
   - START: bắt đầu phiên (luôn hiện overlay).      - STOP: dừng capture, giải phóng toàn bộ tài nguyên và gỡ overlay.
   - SHOW / HIDE: hiện / ẩn overlay (HIDE không dừng capture).   - MINIMIZE: thu nhỏ thành orb.   - RESET POSITION: đặt lại vị trí giữa video.

LƯU Ý KỸ THUẬT
- Chỉ capture được 1 tab tại một thời điểm; START ở tab khác sẽ dừng phiên cũ sạch sẽ trước khi tạo phiên mới.
- Khi capture, Chrome tắt tiếng gốc của tab; NEXUS phát lại âm thanh qua AudioContext. Có thể có độ trễ âm thanh rất nhỏ so với hình.
- Fullscreen: overlay được chuyển vào phần tử fullscreen của trang (top layer) nên vẫn hiển thị. Nếu YouTube đưa chính thẻ <video> vào fullscreen
  (hiếm gặp, một số chế độ nhúng) thì trình duyệt không cho phần tử nào khác hiển thị đè lên và overlay sẽ không thấy được.
- Bloom được mô phỏng bằng sprite phát sáng + additive blending (không dùng post-processing để nhẹ GPU).
- Three.js r149 đóng gói sẵn trong thư mục gốc cùng manifest.json (Manifest V3 cấm tải mã từ CDN).
- Tự giảm chất lượng (độ phân giải → vệt sáng → số hạt) chỉ khi FPS < 35 kéo dài; cấu hình mặc định luôn là chất lượng cao (600 hạt).

NHỮNG GÌ ĐÃ SỬA TRONG BẢN 1.1.1
- Sửa đường dẫn Three.js trong manifest.json và background.js cho khớp vị trí three.min.js ở thư mục gốc.
- Phiên capture: hàng đợi tuần tự cho START/STOP, mã phiên (sid) để sự kiện/khung dữ liệu cũ không ảnh hưởng phiên mới, đồng bộ lại khi
  service worker khởi động lại, tạo offscreen trước khi xin stream ID.
- Âm thanh: không gọi resume() liên tục (tối đa 1 lần/2 giây), xử lý AudioContext suspended/closed, giải phóng track khi kết thúc.
- Overlay: sửa lỗi HIDE/× không ẩn được (layout ghi đè display:none), loại bỏ cơ chế stoppedAt (nay dùng sid), tự gắn lại khi bị gỡ khỏi DOM,
  dọn bản content script cũ khi nạp lại extension, không rò listener/timer.
- Visualizer: không tích tụ sự kiện khi ẩn, bỏ cấp phát mỗi khung, kiểm tra NaN đầu vào, đo FPS chính xác hơn.
- Audio engine: AGC theo thời gian thực, đổi sample rate, ngưỡng transient hợp lý hơn, không cấp phát trong vòng lặp.
- Popup: khóa nút khi đang xử lý, timeout 20 giây, tự cập nhật trạng thái, không báo thành công khi thất bại.

XỬ LÝ LỖI THƯỜNG GẶP
- "Chưa có quyền capture": bấm biểu tượng NEXUS ngay trên tab YouTube rồi START lại.
- "Tab đang được capture bởi phiên khác": bấm STOP rồi START; hoặc tắt tiện ích khác đang capture tab.
- Overlay không hiện sau khi cài: tải lại (F5) tab YouTube.
- Không thấy chuyển động: kiểm tra video đang phát, không bị mute bằng nút của YouTube.
- Trạng thái "AudioContext tạm dừng": bấm STOP rồi START lại.
- Sửa code: vào chrome://extensions/ và bấm nút tải lại (⟳) trên thẻ NEXUS.
