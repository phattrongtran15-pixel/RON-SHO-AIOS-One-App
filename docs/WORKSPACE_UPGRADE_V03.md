# RON-SHO AIOS — Intelligent Workspace Experience v0.3 Upgrade Report

> **Trạng thái tài liệu:** Hoàn tất triển khai & kiểm chứng nội bộ trên bản dựng hiện hành (không tạo ứng dụng thứ hai; bảo toàn toàn bộ năng lực hiện có).  
> **Lưu ý nguồn tham chiếu:** Kho lưu trữ GitHub bên ngoài (`RON-AIOS/.../01-notion-ai-journey-v0.2`) không được truy cập trực tiếp trong phiên môi trường này; toàn bộ thiết kế và tiêu chí kiểm thử bám sát trực tiếp các yêu cầu kỹ thuật trong đề bài v0.3 và kiến trúc mã nguồn hiện hữu của RON-SHO AIOS.

---

## 1. Danh sách tệp tạo mới / cập nhật & Tóm tắt kiến trúc

### Tệp mới tạo
- `src/core/workspaceV3.ts` — Mô-đun logic thuần (pure TypeScript, tách biệt UI):
  - Lịch sử điều hướng trang breadcrumb (`pushPageHistory`, `getPreviousValidPageId`, `popPreviousValidPage`).
  - Tính toán phần trăm tiến độ đọc theo vị trí cuộn (`computeScrollProgressPct`).
  - 7 chế độ trải nghiệm AI (`AI_EXPERIENCE_MODES`: `ASK`, `RESEARCH`, `CREATE`, `EXECUTE`, `REVIEW`, `AGENT`, `R.O.N`).
  - 7 nhóm năng lực RON-SHO E2E A2A (`01`–`07`) & danh mục kỹ năng hợp đồng 12 mục (`CAPABILITY_GROUPS`, `SKILL_CATALOG`, `resolveSkillCatalog`, `matchSkillsForDemand`).
  - Ma trận sẵn sàng runtime trung thực (`deriveRuntimeCapabilityMatrix`).
  - Máy trạng thái điều phối nhiệm vụ & chủ quyền con người (`createWorkId`, `createMissionRecord`, `recordMissionExecution`, `verifyMissionStage`, `acceptMissionByHuman`, `buildMissionHandoffMarkdown`, `buildWorkspaceV3Directive`).
- `src/core/workspaceV3.test.ts` — Bộ kiểm thử đơn vị bằng `node:test` cho toàn bộ logic v0.3.
- `src/domains/ai-chat/ContextBasket.tsx` — Thành phần **Giỏ ngữ cảnh** có thể mở rộng/thu gọn trong thanh AI Co-Pilot (hiển thị và kiểm soát trang hiện tại, kỹ năng đang bật, tri thức nền với cảnh báo `Bộ nhớ ≠ Thẩm quyền`, nguồn Notebook, tệp đính kèm và Work ID).
- `src/domains/ai-chat/MissionExecutionPanel.tsx` — Bảng **Điều phối Nhiệm vụ & Kiểm chứng** (chế độ `R.O.N` / `EXECUTE` / `AGENT`) với Work ID (`RON-YYYYMMDD-XXXX`), máy trạng thái `PENDING / IN_PROCESS / DONE / VERIFIED / HOLD / BLOCKED / UNKNOWN`, cổng phê duyệt tường minh `Chấp nhận (ACCEPT)` của con người và nút `Xuất bàn giao` (Handoff).
- `src/domains/ai-chat/SkillLibraryView.tsx` — Giao diện toàn khung **Thư viện Kỹ năng và Năng lực Runtime** với 2 tab: `Kỹ năng 01–07` (lọc theo nhóm, tìm kiếm, mở rộng 12 mục hợp đồng, kích hoạt vào Co-Pilot) và `Ma trận Runtime & Tích hợp`.
- `docs/WORKSPACE_UPGRADE_V03.md` — Tài liệu bàn giao nâng cấp v0.3.

### Tệp đã cập nhật (tái sử dụng & mở rộng mã nguồn hiện có)
- `index.html` — Nạp phông chữ biên tập `Fraunces` (opsz 9..144) cùng `Plus Jakarta Sans` và `JetBrains Mono`; đồng bộ màu nền Forest-Charcoal (`#111513` / `#F1EFEA`).
- `src/index.css` — Hệ biến CSS **PRECISION IN MOTION** (bảng màu **Forest — Paper — Rust** cho cả giao diện Sáng `#FAF8F3/#F0EDE5/#1B4332/#B4532A` và Tối `#111513/#171C19/#52B788/#D97745`) và tiện ích `.font-editorial`.
- `src/core/types.ts` — Mở rộng kiểu dữ liệu cho `ChatWorkspaceView` (`'skills'`), `AiExperienceMode`, `SkillGroupId`, `ExecutionVerificationState`, `MissionStageRecord`, `MissionRecord` và siêu dữ liệu nguồn gốc/quản trị trên `ArtifactItem`.
- `src/core/logic.ts` — Bổ sung hành động nhanh `open-skills` (`Mở Thư viện Kỹ năng (01–07)`) trong `searchCommandPalette`.
- `src/domains/ai-chat/DocumentCanvas.tsx` — Nâng cấp trực tiếp khung tài liệu:
  - Nút **Quay lại tài liệu trước** (`data-testid="doc-back-btn"`) trên thanh breadcrumb topbar.
  - Cơ chế **tự động lưu debounce (450ms)** có xả ngay (flush) khi blur, đổi chế độ, chuyển trang, chèn khối hoặc unmount, kèm chỉ báo trạng thái gọn (`Đang lưu…` / `Đã lưu`, `data-testid="doc-save-status"`) cạnh tiêu đề `<h1>`.
  - **Thanh tiến độ đọc** (`data-testid="doc-reading-progress"`, `role="progressbar"`) nằm sát dưới topbar, cập nhật `%` theo vị trí cuộn thực tế.
  - Áp dụng kiểu chữ biên tập `.font-editorial` cho tiêu đề `<h1>`.
- `src/domains/ai-chat/ChatComposer.tsx` — Bổ sung bộ chọn **7 chế độ trải nghiệm AI** (`data-testid="experience-mode-selector"`), thanh gợi ý **nạp lười kỹ năng theo nhu cầu** (`data-testid="lazy-skill-suggestion"`) và thẻ kỹ năng đang bật có thể gỡ (`data-testid="active-skill-chip"`).
- `src/domains/ai-chat/ArtifactCanvas.tsx` — Bổ sung thanh nguồn gốc & quản trị (`Work ID`, mô hình nguồn, trạng thái `UNKNOWN → VERIFIED → ACCEPTED`), chế độ **so sánh 2 phiên bản** (`>= 2` phiên bản) và nút `Lưu thành trang`.
- `src/domains/ai-chat/index.tsx` — Tích hợp `SkillLibraryView`, `ContextBasket`, `MissionExecutionPanel` (lưu bền vững trong `localStorage` dưới khóa `ron_sho_missions_v3`), nối `buildWorkspaceV3Directive` vào chỉ thị hệ thống, công tắc tách/gắn trang hiện tại vào ngữ cảnh AI, cập nhật trạng thái thực thi thật vào Mission và kết nối điều hướng breadcrumb quay lại trang trước.
- `src/App.tsx` — Quản lý lịch sử trang (`pageHistory` + `navigateToPage` + `handleNavigatePreviousPage`), thêm mục `Thư viện Kỹ năng` vào cây điều hướng Workspace, hỗ trợ ghim nhanh (Pin) và mở từ Command Palette (`Ctrl+K`), đồng bộ `theme-color` Forest — Paper — Rust.

---

## 2. Ma trận bảo toàn tính năng (Trước / Sau nâng cấp)

| Nhóm tính năng hiện hữu | Trước v0.3 | Sau v0.3 | Ghi chú kiểm chứng |
| :--- | :---: | :---: | :--- |
| DocumentCanvas (Markdown, Slash `/`, Bảng, CSV, Mermaid, Chèn ảnh, Undo) | Có | **Bảo toàn + Nâng cấp** | Thêm Breadcrumb Back, Debounced Auto-Save + chỉ báo, Reading Progress Bar |
| TableOfContents (H1–H3, Scroll Spy, Kéo giãn rộng/cao, Ẩn/Hiện từ menu `...`) | Có | **Bảo toàn 100%** | Kiểm chứng hiển thị 7 mục lục & highlight mục đang đọc trên trình duyệt |
| Focus Mode, Auto Tags, AI Highlight, High-Priority (sao đỏ), Analytics | Có | **Bảo toàn 100%** | Kiểm chứng hiển thị đầy đủ trên `DocumentCanvas` sau nâng cấp |
| CommandPalette (`Ctrl+K`, bộ lọc Recent, High-Priority, `#tag`, tìm nội dung) | Có | **Bảo toàn + Mở rộng** | Thêm lối tắt `Mở Thư viện Kỹ năng (01–07)` |
| AI Co-Pilot (Streaming, Document Tools, Slash commands, Follow-ups) | Có | **Bảo toàn + Nâng cấp** | Thêm 7 Experience Modes, Context Basket, Lazy Skill Discovery, Mission Panel |
| ArtifactCanvas (HTML Preview, Code, Markdown, Lịch sử phiên bản) | Có | **Bảo toàn + Nâng cấp** | Thêm Governance `UNKNOWN/VERIFIED/ACCEPTED`, so sánh phiên bản, `Lưu thành trang` |
| Notebook (PDF/TXT/MD/CSV, Strict Sources Only) | Có | **Bảo toàn 100%** | Kết nối trực tiếp vào `ContextBasket` và `Ma trận Runtime` |
| Live Voice & Vision (`/api/live`), Studio Media, Pipelines/Triggers, System Control, Sites | Có | **Bảo toàn 100%** | Không thay thế hay xóa bất kỳ tuyến/miền công cụ nào |
| Lưu cục bộ IndexedDB + Đồng bộ Cloud (Firebase Auth / Cloud SQL tùy chọn) | Có | **Bảo toàn 100%** | Kiểm chứng reload trang giữ nguyên tiêu đề & nội dung mới lưu |
| Giao diện Tối / Sáng & Khả năng đáp ứng Mobile | Có | **Nâng cấp** | Áp dụng bảng màu Forest — Paper — Rust nhất quán cả 2 chế độ, Mobile 0px tràn ngang |

---

## 3. Ma trận bao phủ hành trình người dùng (J01–J16)

| Mã | Hành trình đại diện | Mức bao phủ trong RON-SHO v0.3 | Thành phần thực hiện |
| :--- | :--- | :--- | :--- |
| **J01** | Hỏi đáp nhanh không thừa quy trình | Đầy đủ | Chế độ `ASK` mặc định, không tự mở panel nhiệm vụ hay nạp kỹ năng khi hỏi đơn giản |
| **J02** | Hỏi đáp có ngữ cảnh tài liệu đang mở | Đầy đủ | `ContextBasket` hiển thị trang đang mở & cho phép tách/gắn (`Đọc trang` / `Bỏ trang`) |
| **J03** | Nghiên cứu bám nguồn & trích dẫn xác thực | Đầy đủ (phụ thuộc nguồn/web) | Chế độ `RESEARCH` + kỹ năng `02` + Notebook Sources + Google Search Grounding |
| **J04** | Soạn thảo & biên tập tài liệu trực tiếp | Đầy đủ | `DocumentCanvas` + công cụ biên tập AI + đánh dấu đoạn AI + Undo & lịch sử phiên bản |
| **J05** | Tạo Artifact (mã nguồn, HTML preview, sơ đồ) | Đầy đủ | Chế độ `CREATE` + `ArtifactCanvas` có phiên bản, so sánh 2 bản và `Lưu thành trang` |
| **J06** | Tìm kiếm toàn cục, lọc theo thẻ/ưu tiên/gần đây | Đầy đủ | `CommandPalette` (`Ctrl+K`) + Auto Tags + High-Priority + Recent |
| **J07** | Điều hướng tài liệu dài & quay lại ngữ cảnh | Đầy đủ | `TableOfContents` (Scroll Spy) + Reading Progress Bar + Breadcrumb `Quay lại tài liệu trước` |
| **J08** | Làm việc tập trung không nhiễu | Đầy đủ | `Focus Mode` + ẩn/hiện Co-Pilot & Mục lục linh hoạt |
| **J09** | Chọn kỹ năng chuyên sâu theo đúng nhu cầu | Đầy đủ | `matchSkillsForDemand` (nạp lười tối đa 1–2 kỹ năng theo phụ thuộc) + `SkillLibraryView` |
| **J10** | Thực thi nhiều bước có kiểm soát quyền | Đầy đủ | Chế độ `EXECUTE` / `AGENT` + cổng duyệt tay cho Bridge PC / hành động ngoài |
| **J11** | Kiểm định chất lượng, soi rủi ro & phản biện | Đầy đủ | Chế độ `REVIEW` + kỹ năng `05` (GP-07) + đối chiếu kỳ vọng/thực tế |
| **J12** | Điều phối nhiệm vụ chuẩn Work ID & bằng chứng | Đầy đủ | Chế độ `R.O.N` + `MissionExecutionPanel` (`RON-YYYYMMDD-XXXX`) |
| **J13** | Tách biệt Thực thi, Kiểm chứng & Chấp nhận | Đầy đủ | Máy trạng thái `DONE ≠ VERIFIED ≠ ACCEPTED`, chặn `ACCEPT` khi chưa có thực thi thật |
| **J14** | Hiểu rõ giới hạn runtime & công cụ khả dụng | Đầy đủ | Tab `Ma trận Runtime & Tích hợp` hiển thị trung thực 7 năng lực + hướng khắc phục |
| **J15** | Đánh giá tiến độ & tái sử dụng mẫu/quy trình | Một phần (cục bộ) | `Document Analytics` + Slash Commands/Pipelines (chưa có bộ benchmark tự động đa mô hình) |
| **J16** | Bàn giao (Handoff) & tiếp nối xuyên phiên | Đầy đủ | Nút `Xuất bàn giao` tạo trang Markdown thật + lưu Mission & tài liệu qua reload |

---

## 4. Hệ thống thiết kế & Hợp đồng thành phần (PRECISION IN MOTION)

### Bảng màu & Typography
- **Khái niệm:** *PRECISION IN MOTION* — bảng màu **Forest — Paper — Rust**, không dùng gradient thừa hay thẻ trang trí rườm rà.
- **Light Mode (Paper):** Nền giấy ấm `#FAF8F3`, khung điều hướng `#F0EDE5`, nhấn Forest `#1B4332`, nhấn Rust `#B4532A`.
- **Dark Mode (Forest Charcoal):** Nền `#111513`, bề mặt nâng `#171C19` / `#1F2622`, nhấn Forest sáng `#52B788`, nhấn Rust `#D97745`.
- **Hệ chữ:** `Fraunces` (`.font-editorial`) cho tiêu đề quan trọng (`H1` trang tài liệu & Thư viện Kỹ năng), `Plus Jakarta Sans` cho giao diện làm việc, `JetBrains Mono` (`tabular-nums`) cho Work ID, phiên bản, trạng thái và số liệu kiểm chứng.

### Hợp đồng 4 thành phần cốt lõi
1. **`DocumentCanvas` (Nâng cấp Part A):**
   - `previousPage` / `onNavigatePreviousPage`: hiển thị nút `← <Tiêu đề trang trước>` (`data-testid="doc-back-btn"`) trên breadcrumb khi có lịch sử hợp lệ; tự bỏ qua trang đã bị xóa.
   - `scheduleDebouncedSave` (450ms) + `flushPendingSave`: hiển thị `Đang lưu…` khi đang chờ ghi và `Đã lưu` sau khi ghi hoàn tất vào IndexedDB (`data-testid="doc-save-status"`).
   - `scrollProgressPct`: thanh tiến độ mảnh (`data-testid="doc-reading-progress"`, `role="progressbar"`, `aria-valuenow` 0–100) đồng bộ thời gian thực khi cuộn tài liệu.
2. **`ContextBasket` (`src/domains/ai-chat/ContextBasket.tsx`):**
   - Thu gọn mặc định để giữ giao diện gọn; khi mở có giới hạn chiều cao cuộn (`max-h-44 overflow-y-auto`).
   - Cho phép người dùng kiểm soát trực tiếp trang hiện tại (`Đọc trang` / `Bỏ trang`), gỡ kỹ năng đang bật, gỡ tệp đính kèm/tri thức nền và luôn nhắc rõ `Bộ nhớ ≠ Thẩm quyền`.
3. **`MissionExecutionPanel` (`src/domains/ai-chat/MissionExecutionPanel.tsx`):**
   - Chỉ hiển thị ở chế độ `R.O.N`, `EXECUTE` hoặc `AGENT` (tiết lộ lũy tiến).
   - Giới hạn chiều cao cuộn (`max-h-56 overflow-y-auto`) để không bóp nghẹt khung hội thoại khi mở song song cùng `ContextBasket`.
   - Khóa cứng nút `Chấp nhận (ACCEPT)` cho đến khi bước thực thi có trạng thái `DONE` hoặc `VERIFIED` và không bị `BLOCKED`.
4. **`SkillLibraryView` (`src/domains/ai-chat/SkillLibraryView.tsx`):**
   - Trình bày đủ 7 nhóm kỹ năng `01`–`07` với đầy đủ 12 trường hợp đồng (tên, mục đích, nhu cầu/điểm kích hoạt, đầu ra kỳ vọng, đầu vào bắt buộc, phương pháp chuyên gia, công cụ & runtime, mức sẵn sàng thật, tương thích môi trường, quyền hạn, giới hạn trung thực, phiên bản + trạng thái bằng chứng).

---

## 5. Ma trận sẵn sàng Runtime & Tích hợp (Quan sát thực tế trên container)

Kết quả thăm dò trực tiếp endpoint `GET /api/ai/status` tại thời điểm kiểm thử (`2026-11-30T19:49:30.863Z`): `{"serverGeminiConfigured": true}`.

| Năng lực / Tích hợp | Trạng thái thực tế | Bề mặt chạy | Giới hạn & Hướng khắc phục |
| :--- | :--- | :--- | :--- |
| Công cụ biên tập Tài liệu | **Sẵn sàng** (qua cấu hình máy chủ) | Hybrid | Chỉ ghi vào IndexedDB cục bộ; luôn có Undo 5s & bản lưu phiên bản |
| Google Search Grounding | **Sẵn sàng (mặc định tắt)** | Cloud | Người dùng chủ động bật công tắc Tìm kiếm Web trong menu `+` |
| Kho Nguồn Tài liệu (Notebook) | **Sẵn sàng (0 nguồn bật mặc định)** | Local | Cắt ngưỡng 20.000 ký tự/tệp; tải tệp trong menu `+` → Notebook |
| RON-SHO Bridge PC | **Chưa cấu hình** | Local | Cần nhập Bridge URL/Token trong Cài đặt; mọi lệnh bắt buộc con người nhấn `Cho phép` |
| Ollama Local | **Chưa kích hoạt** | Local | Cần chạy Ollama trên máy cá nhân (`localhost:11434`) và chọn nhà cung cấp trong Cài đặt |
| Gemini Live Voice & Vision | **Sẵn sàng (phụ thuộc quyền Micro)** | Cloud | Yêu cầu trình duyệt cấp quyền Micro/Camera và kết nối `/api/live` |
| Đồng bộ Đám mây (Google Auth) | **Đang dùng lưu cục bộ** | Hybrid | Dữ liệu lưu 100% cục bộ trong IndexedDB; đăng nhập Google trong Cài đặt để đồng bộ |

---

## 6. Kết quả kiểm thử chấp nhận (T01–T10 — Báo cáo trung thực)

> **Kiểm thử đơn vị (`npx --yes tsx --test src/core/logic.test.ts src/core/workspaceV3.test.ts`):** **33 / 33 PASS** (0 fail).  
> **Trình duyệt thật (`playwright-cli`, Chromium headless, 2 vòng kiểm chứng):** **0 lỗi console, 0 cảnh báo console**.

| Mã | Kịch bản kiểm thử | Kết quả | Bằng chứng quan sát thực tế |
| :--- | :--- | :---: | :--- |
| **T01** | Hỏi đáp nhanh (`ASK`) + Chế độ trải nghiệm tối thiểu | **PARTIAL / PASS (UI & Logic)** | Đã kiểm chứng chuyển đổi `ASK → RESEARCH → R.O.N` trên trình duyệt, `ASK` không mở panel nhiệm vụ, không nạp kỹ năng thừa; unit test kiểm chứng `matchSkillsForDemand('xin chao') === null`. Chưa chạy cuộc gọi sinh văn bản trực tiếp tới mô hình Gemini bên ngoài trong script tự động để tránh lệ thuộc mạng/hạn mức. |
| **T02** | Nâng cấp `DocumentCanvas`: Debounced Auto-Save, Progress Bar & Breadcrumb Back | **PASS** | Quan sát trực tiếp trạng thái `Đang lưu… → Đã lưu` khi sửa tiêu đề `Kế hoạch Tháng 12 (v0.3 Verified)`, reload trang giữ nguyên tiêu đề & 30 dòng mới thêm (`736 từ · 4 phút đọc`), cuộn trang cập nhật thanh tiến độ đọc, xuất trang Handoff hiện nút `← Kế hoạch Tháng 12 (v...` và bấm quay lại đúng trang trước. |
| **T03** | Giỏ ngữ cảnh (`ContextBasket`) & kiểm soát ngữ cảnh trang | **PASS** | Mở rộng `Giỏ ngữ cảnh (3)` hiển thị trang hiện tại, kỹ năng đang bật và Work ID; bật/tắt `Đọc trang` / `Bỏ trang` hoạt động tức thời; hiển thị nhãn `Bộ nhớ ≠ Thẩm quyền`. |
| **T04** | Nạp lười kỹ năng (Lazy Skill Discovery 01–07) & thứ tự phụ thuộc | **PASS** | Nhập yêu cầu phản biện GP-07 làm xuất hiện thanh gợi ý đúng kỹ năng `05 Kiểm định QA và Phản biện GP-07` (không nạp cả 7), bấm kích hoạt gắn chip vào khung nhập; unit test kiểm chứng chuỗi phụ thuộc `02 → 03`. |
| **T05** | Chủ quyền con người (`DONE ≠ VERIFIED ≠ ACCEPTED`, `UNKNOWN ≠ PASS`) | **PASS** | Trên trình duyệt (`v03-r2-ron.png`), sau khi bấm `Xác minh` chuyển giai đoạn 3 sang `VERIFIED` nhưng giai đoạn 2 vẫn `PENDING`, nút `Chấp nhận (ACCEPT)` vẫn bị khóa (`disabled`, `Chờ duyệt`). Unit test xác nhận đầy đủ chuyển trạng thái `PENDING → DONE → VERIFIED → ACCEPTED`. |
| **T06** | Xuất biên bản bàn giao (Handoff) & liên tục phiên | **PASS** | Nhấn `Xuất bàn giao` tạo thành công trang tài liệu thật `Handoff RON-20261130-00VP` dưới dự án `Vận hành Tháng 12`, chứa đủ Work ID, chế độ `R.O.N`, bảng 3 giai đoạn và trạng thái `CHƯA CHẤP NHẬN (Chờ quyết định)`. |
| **T07** | Thư viện Kỹ năng 01–07 & Ma trận Runtime trung thực | **PASS** | Mở `Thư viện Kỹ năng` hiển thị đủ 7 thẻ nhóm `01`–`07`, 0 thẻ tràn ngang (`scrollWidth <= clientWidth`), phông biên tập Fraunces rõ nét; tab `Ma trận Runtime & Tích hợp` hiển thị đúng 7 dòng trạng thái thật không giả lập Bridge PC / Ollama. |
| **T08** | Thực thi hành động ngoài (Bridge PC / Webhook) với cổng phê duyệt | **BLOCKED (Môi trường không có Bridge PC)** | Bridge PC chưa được cấu hình/kết nối trong container kiểm thử; ma trận runtime hiển thị trung thực `Chưa cấu hình` và không mô phỏng kết quả thành công giả. |
| **T09** | Giao diện Forest — Paper — Rust (Dark & Light) + Responsive Mobile | **PASS** | Xác minh ảnh chụp cả chế độ Tối (`v03-r2-ron.png`, `v03-r2-skills.png`) và chế độ Sáng (`v03-r2-doc-light.png`); kiểm thử viewport `390×844` không tràn ngang (`overflowPx === 0`). |
| **T10** | Bảo toàn toàn bộ tính năng cũ & Độ sạch biên dịch/lint | **PASS** | `compile_applet` và `lint_applet` vượt qua không lỗi; Mục lục (7 mục), High-Priority, Auto Tags, AI Highlight, Analytics hoạt động nguyên vẹn sau nâng cấp. |

---

## 7. Giới hạn đã biết & Lộ trình khắc phục

1. **Tích hợp cục bộ (Bridge PC & Ollama):** Không hoạt động trên trình duyệt đám mây thuần nếu chưa chạy dịch vụ đích và nhập URL/Token trong `Cài đặt → Nhà cung cấp`.
2. **Đồng bộ đa thiết bị:** Mặc định hoạt động 100% cục bộ qua IndexedDB; cần đăng nhập Google trong `Cài đặt` để bật đồng bộ đám mây.
3. **So sánh phiên bản Artifact:** Hỗ trợ đối chiếu trực quan 2 phiên bản song song trong `ArtifactCanvas` khi Artifact có từ 2 phiên bản trở lên; chưa bao gồm bộ diff cú pháp dòng-theo-dòng (Myers diff).
4. **Nguồn tham chiếu GitHub bên ngoài:** Không truy cập trực tiếp kho GitHub ngoài môi trường; khi cần đối chiếu từng mục chi tiết từ `JOURNEY_MAP.json`, có thể dán nội dung tệp vào Notebook Sources để rà soát tiếp.

---

## 8. Hướng dẫn chạy, kiểm thử và đóng gói

```bash
# 1. Chạy kiểm thử đơn vị (logic lõi + Workspace v0.3)
npx --yes tsx --test src/core/logic.test.ts src/core/workspaceV3.test.ts

# 2. Kiểm tra kiểu TypeScript & lỗi cú pháp
npm run lint

# 3. Biên dịch bản sản xuất
npm run build

# 4. Chạy máy chủ phát triển cục bộ (cổng 3000)
npm run dev
```

---

## 9. Checkpoint & Đề xuất bước tiếp theo

- **Checkpoint hiện tại:** Hoàn tất trọn gói **Part A** (Breadcrumb Back, Debounced Auto-Save + Status Indicator, Reading Progress Bar) và **Part B** (Intelligent Workspace Experience v0.3: Forest — Paper — Rust, 7 Experience Modes, Context Basket, Lazy Skill Library 01–07, Honest Runtime Matrix, R.O.N Mission Panel với Human Sovereignty Gate & Handoff Export, Artifact Governance & Version Compare).
- **Bước tiếp theo đề xuất (v0.4):** Bổ sung danh sách **Nhiệm vụ đang mở (Active Missions)** ngay trên thanh bên trái để chuyển nhanh giữa nhiều `Work ID`, thêm diff theo từng dòng cho phiên bản tài liệu/Artifact, và hỗ trợ lưu trực tiếp quy trình thành công từ Mission thành mẫu Slash Command tái sử dụng.
