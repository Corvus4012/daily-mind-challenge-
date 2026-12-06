Reflect đến ngày 2026-12-06

## Chấm lại
- 17/11 (Gemini, partial): từng câu đồng ý (1, 2, 4 đạt; 3 một phần vì (c) chung chung, (d) ngưỡng "> 0" không tính nhiễu). Gemini gộp sai: 3 đạt + 1 một phần = correct. Đã đưa vào hộp thư để người dùng quyết.
- 24/11 (Gemini, partial): kết quả giữ nguyên, nhưng Gemini sai 3 chỗ: câu 1 tự suy ra tổng 60.000 người học không viết; câu 2 gọi 19,17 phút là sai (thực ra = 57.500/3.000); câu 4 bịa ý "neo ở đường A". Đúng ra: 1 một phần, 2 một phần, 3 đạt, 4 một phần.
- 25/11 (Gemini, incorrect): đồng ý.
- 29/11 (Gemini, correct): đồng ý. Câu 4 đúng ra chỉ "một phần" (so bằng tỉ lệ bỏ sót/nhầm, không nêu phép đổi 180 ↔ 4.851), nhưng 3 đạt + 1 một phần vẫn là correct.
- 04/12 (Gemini, partial): sai. Câu 2 đạt (tiêu chí trong-cùng-xã, kiểm đủ 5 hồ sơ); Gemini bịa "Em bị ảnh hưởng" và gộp sai (2 đạt + 1 một phần đã là correct). Đúng ra correct, 0 gợi ý. Đã đưa vào hộp thư; đã chuyển phần gộp sang code.
- Đã thêm luật 5 (gộp theo rubric) và 6 (đáp số tương đương) vào GRADER_RULES.

## Mẫu
1. Hiểu "chỉ A mới B" thành "A thì B" (25/11 (b)): trộn điều kiện cần với điều kiện đủ.
2. Có sẵn chuỗi suy luận đúng ở câu sau nhưng không dùng ngược lại ở câu trước (25/11: chuỗi R3→R1→R4 ở câu 4, nhưng (e) xếp "chưa chắc").
3. Dựng phản ví dụ cụ thể vẫn yếu: trả lời bằng nhận xét chung thay vì một tình huống (25/11 câu 2; giống 29–30/10).
4. Ngoại tác / tư duy biên: nêu cơ chế bằng lời, thiếu con số (24/11).
5. Thiết kế phép thử đã vững ở phân khối + bốc thăm (17/11); còn thiếu thước đo cụ thể và ngưỡng tính đến nhiễu/chi phí.
6. Đọc "tổng" thành "trung bình mỗi người" (24/11 câu 1–2).
7. Từ khi level nền lên 4: 6/6 bài không đạt trọn, đề dài 275–370 từ, người dùng nản và làm ~1–2 bài/tuần.

## Kiến nghị cho người ra đề
1. Level nền đang quá cao so với kết quả; đề xuất hạ về 3 (chờ người dùng). Trong lúc chờ: viết đề L3 ≤ 220 từ, ≤ 3 câu hỏi.
2. Mỗi đề có dòng "Dữ kiện chốt" ghi rõ điều đã khoá (vd "Phương án: bón 20 thửa gần kho, 20 thửa còn lại không bón").
3. Đề logic có "chỉ… mới…": đó là bẫy hợp lệ, nhưng rubric/feedback phải có ví dụ đời thường cùng cấu trúc.
4. Không đòi công cụ vượt mức (đạo hàm) khi lập luận biên giải được; nếu dùng, nói rõ "có thể dùng lập luận: thêm 1 xe thì…".
5. Chữ "tổng" in đậm và kèm đơn vị kỳ vọng ("tổng số phút của cả 3.000 xe").
6. Câu phản ví dụ: cho một khung mẫu ("Hà được duyệt, nhưng…") để người học điền.
