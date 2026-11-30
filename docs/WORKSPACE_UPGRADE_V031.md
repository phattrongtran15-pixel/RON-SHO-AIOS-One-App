# RON-SHO ONE-APP — PRODUCT REFINEMENT & CAPABILITY UPLIFT (v0.3.1)

**Ngày hoàn thiện:** 30/11/2026  
**Phạm vi:** Nâng cấp trực tiếp trên mã nguồn v0.3 hiện hữu trong Google AI Studio — không tạo ứng dụng thứ hai, không xóa tính năng đang hoạt động, không thêm dữ liệu giả.

---

## 1. Tóm tắt điều chỉnh sản phẩm (GIỮ — BỎ KHỎI MÀN HÌNH CHÍNH — NÂNG CẤP)

### A. GIỮ NGUYÊN (Zero Regression)
- **Document-first Workspace & Contextual Co-Pilot:** `DocumentCanvas`, `ChatWorkspace`, chỉnh sửa Markdown / bảng / checklist, AI authorship markers (Chấp nhận / Xóa), Quick Edit, Slash Commands (`/`).
- **Artifact Canvas & Version History:** Chỉnh sửa, xem trước HTML cách ly, lưu lịch sử phiên bản, khôi phục phiên bản.
- **Context Basket & Notebook Sources:** Gắn/tách trang đang mở, tài liệu nguồn, khóa nguồn nghiêm ngặt.
- **Command Palette (`Ctrl+K`)** với bộ lọc `#tag`, `High-Priority`, gần đây và điều hướng nhanh.
- **Lazy Skill Discovery (01–07)** & **Honest Runtime Matrix.**
- **Local-first Storage (Dexie.js)**, **Design System Precision in Motion (Forest — Paper — Rust)**, và **Human Sovereignty** (`DONE ≠ VERIFIED ≠ ACCEPTED`, `UNKNOWN ≠ PASS`).
- **Tiện ích đọc & điều hướng tài liệu:** `TableOfContents` + Scroll Spy + kéo kích thước, `ProgressBar` tiến độ cuộn dưới topbar, Debounced Auto-Save + chỉ báo `Đang lưu... / Đã lưu`, nút Breadcrumb `Quay lại tài liệu trước`, `DocumentAnalyticsPanel` trong menu `...` và thanh metadata gọn.

### B. THU GỌN / LOẠI KHỎI GIAO DIỆN CHÍNH (Progressive Disclosure)
- **Sidebar tinh gọn:** Loại bỏ mục placeholder trống `Sites` khỏi thanh điều hướng chính; gom `Studio Media` gọn dưới `Workspace`.
- **System Control trung thực:** Xóa toàn bộ 4 thẻ module placeholder (`RESERVED_MODULES`); chỉ hiển thị 6 thẻ trạng thái runtime, nguồn AI, Bridge PC, Ollama, lưu trữ cục bộ và ranh giới thực thi an toàn thực tế.
- **Chế độ AI mặc định = `AUTO`:** 7 chế độ chuyên sâu (`ASK`, `RESEARCH`, `CREATE`, `EXECUTE`, `REVIEW`, `AGENT`, `R.O.N`) được thu gọn trong nhóm `Chế độ chuyên sâu (Operator · 7 chế độ)` bên trong menu chọn chế độ.
- **Loại bỏ thẻ thống kê lớn chen ngang tài liệu:** Gỡ `DocumentAnalyticsInline` khỏi luồng đọc/viết của `DocumentCanvas` (vẫn mở đầy đủ `DocumentAnalyticsPanel` từ nút `Analytics` trên thanh metadata hoặc menu `...`).
- **Tránh quá tải 4 cột:** Tự động thu gọn `TableOfContents` bên phải khi mở `ArtifactCanvas`.
- **Giảm nhiễu metadata mặc định:** Ẩn mã `Work ID` khỏi thanh `ContextBasket` thu gọn khi đang ở chế độ `AUTO` (chỉ hiển thị trong chế độ Operator/Mission).

### C. NÂNG CẤP 5 NĂNG LỰC CỐT LÕI
1. **Mission Outcome Hub (`MissionExecutionPanel.tsx`):** Nâng cấp thành trung tâm kết quả 3 tab (`Tiến trình` | `Tài sản & Bằng chứng` | `Học hỏi`), liên kết trực tiếp trang tài liệu, Artifact, nguồn tham khảo và biên nhận chạy công cụ thật (`MissionExecutionReceipt`); hỗ trợ `Tiếp nối` (Resume đúng ngữ cảnh trang + kỹ năng + chế độ), `Xác minh`, `Chấp nhận (ACCEPT)` có điều kiện, và `Xuất bàn giao`.
2. **Automatic Intelligence (`AUTO` Mode — `analyzeDemandWorkflow`):** Kết hợp đa tín hiệu (ý định yêu cầu + trang/nguồn/Artifact đang mở + khả năng runtime thực tế), hiển thị lý do chọn quy trình và thông báo giới hạn runtime trung thực.
3. **Human Review Experience:**
   - So sánh dòng thật bằng thuật toán LCS (`computeLineDiff`) trong `ArtifactCanvas` (`So sánh`) và ngăn kéo `Lịch sử phiên bản` của `DocumentCanvas` (`So sánh thay đổi`).
   - Bổ sung hành động **`Yêu cầu làm lại`** kèm ghi chú phản hồi ngay cạnh kiểm chứng / nghiệm thu trong `ArtifactCanvas`.
4. **Context Provenance & Smart Budgeting:**
   - Nâng cấp `ContextBasket` với `computeContextProvenance` (hiển thị nguồn gốc `Document Canvas (IndexedDB)` / `Notebook Source` / `Mission Outcome Hub`, phạm vi quyền, thời điểm cập nhật `updatedAt`, ký tự thực gửi / tổng ký tự, và trạng thái cắt lọc).
   - Nâng cấp `buildSystemInstruction` dùng `selectRelevantExcerpt` ưu tiên trích đoạn liên quan đến truy vấn người dùng khi tài liệu vượt ngân sách ký tự.
5. **Capability Learning Loop (`proposeCapabilityCandidate`):**
   - Sau khi có bằng chứng thực thi/kiểm chứng thật, người dùng có thể đúc kết quy trình thành ứng viên lệnh `/command` mới.
   - Hệ thống đối chiếu danh mục kỹ năng (`SKILL_CATALOG`) và danh sách `SlashCommand` sẵn có trước khi đề xuất để chống trùng lặp, và **chỉ lưu ở trạng thái `CANDIDATE`** (không bao giờ tự đánh dấu `VERIFIED` hay `ACCEPTED`).

---

## 2. Kiểm tra bảo vệ & ranh giới thực thi (Đã kiểm chứng thực tế)

| Hạng mục | Thực hiện kỹ thuật | Kết quả kiểm thử thực tế |
| --- | --- | --- |
| Chặn gọi địa chỉ nội bộ qua Webhook ngoài | `validateProxyDestination` (`src/core/securityPolicy.ts`) + `POST /api/proxy/http` (`server.ts`, `redirect: 'error'`) | `POST /api/proxy/http` tới `127.0.0.1` và `169.254.169.254` trả về HTTP **403 `FORBIDDEN_DESTINATION`** |
| Khóa Bridge Token theo đúng gốc máy chủ | `resolveSafeBridgeUrl` (client) + `assertBridgeOriginLock` (server) | Gửi `X-RON-BRIDGE-TOKEN` tới gốc ngoài `allowedBridgeOrigin` bị chặn HTTP **403 `FORBIDDEN_DESTINATION`** |
| Biên nhận phê duyệt ký HMAC dùng 1 lần | `POST /api/approvals/issue` + `verifyAndConsumeApprovalReceipt` (TTL 5 phút, gắn `targetKind + method + url`, chống phát lại) | Không có biên nhận -> **403 `APPROVAL_REQUIRED`**; sai URL -> **403**; dùng lại biên nhận đã tiêu thụ -> **403** (`chỉ dùng một lần`) |
| Khóa `health_ping` chỉ cho phép `GET` | Kiểm tra `kind === 'health_ping' && allowedMethod !== 'GET'` trong `server.ts` | Gửi `POST` vào `health_ping` bị chặn HTTP **403 `FORBIDDEN_METHOD`** |
| Ẩn khóa bí mật khi sao lưu JSON | `sanitizeBackupSettings` / `mergeImportedSettings` trong `src/core/db.ts` | Xuất sao lưu mặc định đặt `credentialsRedacted: true` và giữ nguyên khóa nội bộ khi nhập bản sao lưu đã ẩn khóa |
| Cách ly xem trước HTML Artifact | `buildSandboxedArtifactHtml` tiêm chính sách CSP (`connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`) + `sandbox="allow-scripts"` | Xác nhận qua unit test `securityPolicy.test.ts` |
| Giữ nguyên `tags` & `highPriority` khi gộp Cloud | Bảo toàn thuộc tính cục bộ trong `src/App.tsx` khi đồng bộ danh sách trang | Không còn mất thẻ hoặc đánh dấu ưu tiên cao khi gộp phiên |
| Phân biệt trung thực chế độ triển khai | `GET /api/ai/status` trả `deploymentMode: 'fullstack_runtime'`; `deriveRuntimeCapabilityMatrix` và `SystemControlDomain` nhận diện rõ `Full-Stack Express Runtime` vs `Static Frontend (BYOK)` | Xác nhận HTTP `200` + hiển thị thực tế trên `System Control` |

---

## 3. Bằng chứng kiểm thử (Số liệu thực tế quan sát được)

### Unit Tests (`node:test` qua `tsx --test`)
- Lệnh chạy: `npx --yes tsx --test src/core/logic.test.ts src/core/workspaceV3.test.ts src/core/securityPolicy.test.ts`
- Kết quả: **43 / 43 PASS (0 fail, 0 skipped)**
  - `src/core/logic.test.ts`: 28 tests PASS (chức năng cốt lõi, phân tích tài liệu, TOC, thẻ, tìm kiếm, lịch sử trang, tiến độ cuộn).
  - `src/core/securityPolicy.test.ts`: 6 tests PASS (bảo vệ đích proxy, khóa token Bridge, biên nhận/sao lưu ẩn khóa, cách ly HTML preview).
  - `src/core/workspaceV3.test.ts`: 9 tests PASS (danh mục kỹ năng 01–07, ma trận runtime trung thực, máy trạng thái Mission, `analyzeDemandWorkflow`, `computeLineDiff`, `computeContextProvenance` + `selectRelevantExcerpt`, Mission Outcome Hub + Learning Loop).

### Kiểm thử API trực tiếp trên `http://localhost:3000`
- **10 / 10 kiểm tra PASS:**
  1. `GET /api/ai/status` -> `200`, `deploymentMode: "fullstack_runtime"`, `serverGeminiConfigured: true`
  2. Webhook tới `127.0.0.1` -> `403 FORBIDDEN_DESTINATION`
  3. Webhook tới `169.254.169.254` -> `403 FORBIDDEN_DESTINATION`
  4. Webhook thiếu biên nhận -> `403 APPROVAL_REQUIRED`
  5. Gửi `X-RON-BRIDGE-TOKEN` sai gốc máy chủ -> `403 FORBIDDEN_DESTINATION`
  6. `POST /api/approvals/issue` -> `200`, cấp biên nhận ký HMAC
  7. Biên nhận lệch URL -> `403 APPROVAL_REQUIRED`
  8. Lần gọi đầu tiên hợp lệ tiêu thụ biên nhận (tới local Bridge `127.0.0.1:8787`, trả trung thực `NETWORK_ERROR` do máy kiểm thử không chạy Bridge cục bộ)
  9. Phát lại biên nhận đã dùng -> `403 APPROVAL_REQUIRED` (`Biên nhận phê duyệt đã được sử dụng (chỉ dùng một lần).`)
  10. `POST` trên `health_ping` -> `403 FORBIDDEN_METHOD`

### Kiểm thử trình duyệt thực tế (`playwright-cli`, Chromium headless 1440×900)
- **Vòng 1:** Xác minh 0 lỗi console, sidebar bỏ `Sites`, `DocumentCanvas` bỏ `DocumentAnalyticsInline`, `ContextBasket` hiển thị đủ provenance (`Document Canvas (IndexedDB)`, quyền, thời điểm cập nhật, ký tự), `AUTO` mặc định + nhóm 7 chế độ Operator ẩn gọn, `analyzeDemandWorkflow` gợi ý quy trình kèm lý do, Mission Outcome Hub 3 tab hoạt động & giữ đúng `VERIFIED ≠ ACCEPTED`, `System Control` hiển thị 6 thẻ trung thực (0 placeholder).
  - *Phát hiện 2 lỗi hiển thị trong ảnh chụp Vòng 1:* (1) Menu chọn chế độ AI bị cắt mép phải trong cột Co-Pilot hẹp; (2) Nhãn `Work ID` và đếm ký tự bị xuống dòng dọc trong thanh tiêu đề `ContextBasket` / `MissionExecutionPanel` khi mở chế độ `R.O.N`.
- **Sửa lỗi & Vòng 2:** Căn chỉnh lại vị trí popover trong `ChatComposer.tsx`, bổ sung `whitespace-nowrap` / bố cục gọn trong `ContextBasket.tsx` và `MissionExecutionPanel.tsx`; chụp kiểm tra lại Vòng 2 xác nhận popover nằm gọn hoàn toàn trong cột Co-Pilot, thanh tiêu đề sắc nét một dòng, **0 lỗi console**.

---

## 4. Ghi chú trung thực về kiến trúc lưu trữ & đồng bộ GitHub

- **Lưu trữ hiện tại:** Ứng dụng vận hành local-first bằng **Dexie.js (IndexedDB)** trên trình duyệt, kèm khả năng sao lưu/khôi phục JSON đã ẩn khóa nhạy cảm. Các route `/api/workspace/*` trên Express server sẵn sàng cho đồng bộ khi cấu hình xác thực & cơ sở dữ liệu cloud, nhưng chế độ mặc định không yêu cầu tài khoản cloud để sử dụng đầy đủ.
- **Đồng bộ lên GitHub:** Bản đánh giá độc lập trước đó đọc commit cũ `e373366` trên GitHub vì quá trình đẩy mã từ Google AI Studio gặp xung đột 1 tệp (`.github/workflows/deploy.yml`). Môi trường build này không trực tiếp chạy `git push` lên repository GitHub của anh. Sau khi kiểm tra bản v0.3.1 tại đây, anh hãy dùng nút **Sync / Push to GitHub** trong Google AI Studio (chọn giữ tệp workflow mong muốn nếu hộp thoại xung đột xuất hiện lại) để toàn bộ mã nguồn v0.3.1, bộ test 43 ca và báo cáo này được cập nhật đầy đủ lên nhánh `main`.
