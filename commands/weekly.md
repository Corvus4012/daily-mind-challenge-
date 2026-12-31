# /weekly

Lần chạy tổng hợp **Lớp 3** mỗi tuần trên **Claude Opus 5.5 (`High` effort)** (dự phòng khi chạy phiên Gemini: Gemini Neon/Carbon `High`/`Extra`).
Hằng ngày: **Lớp 1** (web app `docs/` + Gemini API) chấm nhanh, trả lời `/ask`, đối thoại Socratic và ghi `/discuss`; **Lớp 2** (Gemini Skill `/dmc-judge` trên Gemini App qua nút Handoff/Nhập JSON) thẩm định sâu và lưu `skill_review` vào `state/archive/*.json`. Lần chạy tuần này tổng hợp cả hai lớp, cập nhật hồ sơ và nạp đề cho tuần sau.

1. `git pull origin main`, `python3 engine/dmc.py status`.
2. **Reflect** theo `commands/restock.md` (bước Reflect, subagent độc lập theo cùng phiên hoặc **Gemini Helium `High`/`Extra`**) trên mọi bài trong `state/archive/` kể từ dòng đầu của `state/brief.md`.
   - Đối chiếu cả kết quả Lớp 1 (`feedback` / `grader: gemini:*`), phản biện Lớp 2 (`skill_review` / `gem_review`, nếu có) và mọi `appeal`.
   - Chỗ reflect chấm khác (hoặc Lớp 1 và Lớp 2 mâu thuẫn mà người dùng chưa bấm áp dụng): không tự sửa lịch sử; ghi vào `state/inbox.md` một mục "Chấm lại" để người dùng quyết qua web.
   - Ghi `state/brief.md`.
3. **Hồ sơ người học:** cập nhật mục "Hồ sơ người học" trong `state/lessons.md` từ các mẫu reflect tìm ra.
4. **Notion:** với mỗi bài mới trong archive, thêm một dòng vào "Daily Mind Challenge — Sổ bài học"
   (data source `collection://b8f7bd64-4903-4170-aecf-cae2991330dc`) theo bước 8 của `commands/submit.md` (bỏ qua nếu không kết nối Notion, vì Sổ bài học sống trên web app luôn đồng bộ trực tiếp từ `state/`).
5. **Hộp thư:** đọc `state/inbox.md`. Với mỗi mục chưa có trả lời, xử lý như `commands/discuss.md` và viết trả lời ngay dưới
   mục đó, mở đầu bằng `**Trả lời (Agent, {ngày}):**`. Thay đổi spec nếu đồng ý; quyết định nào cần người dùng thì hỏi trong trả lời.
6. **Restock:** đưa pool lên ít nhất 10 đề, theo `commands/restock.md`. Cơ cấu level quanh level nền B:
   khoảng 20% B − 1, 50% B, 20% B + 1, 10% B + 2 (trong 1–5); bỏ qua slot đã đủ đề cùng level trong pool.
   Web app không sinh đề tại chỗ: hết đề đúng level thì nó lấy đề gần level nhất, nên pool phải đủ trải level.
7. `git add -A state pool logs commands CLAUDE.md && git commit -m "Weekly run {date}" && git push -u origin main`.
8. Báo cáo ngắn: số đề nhận/sửa/loại (1 dòng mỗi đề, không lộ nội dung), kết quả chấm lại, mục hộp thư đã trả lời,
   rồi output của `python3 engine/metrics.py`.
