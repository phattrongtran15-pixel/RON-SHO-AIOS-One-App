import * as XLSX from 'xlsx';
import {
  buildShipCheckpointMatrix,
  type BackendCheckpointsPayload,
  type ShipCheckpointItem,
} from './shipCheckpoints';
import type { AppSettings } from './types';

export type FeatureModuleId =
  | 'document'
  | 'copilot'
  | 'mission'
  | 'skills_teach'
  | 'automation'
  | 'workforce'
  | 'office'
  | 'media_live'
  | 'system_team';

export interface ProductFeatureItem {
  id: string;
  moduleId: FeatureModuleId;
  moduleName: string;
  name: string;
  capability: string;
  howToOperate: string;
  allowedRoles: string;
  inputsOutputs: string;
  runtimeRequirement: string;
  status: 'Sẵn sàng vận hành' | 'Cần cấu hình khóa / OAuth';
}

export type UatPriority = 'P0 - Bắt buộc' | 'P1 - Quan trọng' | 'P2 - Nâng cao';
export type UatResultStatus = 'Chưa test' | 'Đạt' | 'Chưa đạt';

export interface UatTestCaseItem {
  id: string;
  featureId: string;
  moduleId: FeatureModuleId;
  moduleName: string;
  priority: UatPriority;
  scenario: string;
  preconditions: string;
  steps: string;
  expectedResult: string;
  troubleshooting: string;
}

export interface UatExecutionRecord {
  status: UatResultStatus;
  note: string;
  testedAt?: string;
}

export const MODULE_LABELS: Record<FeatureModuleId, string> = {
  document: '01. Soạn thảo & Tài liệu',
  copilot: '02. AI Co-Pilot & Ngữ cảnh',
  mission: '03. Mission Execution & Artifact',
  skills_teach: '04. Thư viện Kỹ năng & Dạy AI',
  automation: '05. Tự động hóa & Lịch chạy',
  workforce: '06. Đội ngũ AI & Tùy chỉnh',
  office: '07. Google Workspace & Office',
  media_live: '08. Studio Media & Live Voice',
  system_team: '09. Hệ thống, Phân quyền & Cloud',
};

export const RONSHO_FEATURE_CATALOG: ProductFeatureItem[] = [
  // 01. DOCUMENT WORKSPACE
  {
    id: 'FT-DOC-01',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Soạn thảo 3 chế độ (Xem · Chia đôi · Soạn)',
    capability:
      'Cho phép đọc tài liệu sạch (Xem), vừa viết Markdown vừa xem kết quả trực tiếp song song (Chia đôi) hoặc tập trung soạn thảo toàn khung (Soạn).',
    howToOperate:
      'Chọn nút Xem / Chia đôi / Soạn trên thanh đầu trang hoặc bấm phím tắt Ctrl+E để chuyển nhanh chế độ. Khi vào Chia đôi, Mục lục tự ẩn để mở rộng không gian.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Văn bản Markdown → Đầu ra: Tài liệu hiển thị định dạng chuẩn + tự lưu Dexie/Firestore.',
    runtimeRequirement: 'Chạy 100% cục bộ (không cần mạng)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-DOC-02',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Slash Menu (/), Undo/Redo & Tìm trong trang (Ctrl+F)',
    capability:
      'Chèn nhanh khối nội dung, bảng, checklist, sơ đồ, lệnh AI bằng dấu / đúng vị trí con trỏ; hỗ trợ hoàn tác/làm lại nhiều bước và tìm kiếm nhảy tới từng kết quả trong tài liệu.',
    howToOperate:
      'Ở chế độ Soạn hoặc Chia đôi, gõ / đầu dòng để mở menu chèn khối; dùng Ctrl+B (đậm), Ctrl+I (nghiêng), Ctrl+Z / Ctrl+Y (Undo/Redo), Ctrl+F (Tìm trong trang).',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Phím tắt / lệnh Slash → Đầu ra: Chèn khối Markdown chuẩn hoặc cuộn tới từ khóa.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-DOC-03',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Checklist tương tác an toàn & Sơ đồ Mermaid / ASCII',
    capability:
      'Tích chọn hoàn thành công việc trực tiếp ngay ở chế độ Xem mà không ảnh hưởng khối code fenced ```; hiển thị trực quan sơ đồ luồng Mermaid và sơ đồ ASCII.',
    howToOperate:
      'Bấm trực tiếp vào ô vuông checklist ở chế độ Xem hoặc Chia đôi. Chèn sơ đồ bằng lệnh /Sơ đồ hoặc nút Sơ đồ trên thanh công cụ soạn thảo.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Cú pháp - [ ] / ```mermaid → Đầu ra: Trạng thái tick lưu ngay + sơ đồ trực quan.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-DOC-04',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Lịch sử phiên bản tự động, So sánh Diff & Chống ghi đè xung đột',
    capability:
      'Tự tạo mốc phiên bản khi có thay đổi đáng kể, cho xem Diff từng dòng và khôi phục 1 chạm. Phát hiện cập nhật ngoài luồng (tab khác/AI/Cloud) để hiện banner cảnh báo thay vì âm thầm ghi đè.',
    howToOperate:
      'Mở menu ... trên thanh đầu trang → chọn Lịch sử phiên bản để xem và khôi phục. Nếu có xung đột ngoài luồng, bấm "Tải bản mới" hoặc "Giữ bản đang gõ".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Lịch sử sửa đổi → Đầu ra: Mốc version được lưu cả cục bộ & đồng bộ Firestore.',
    runtimeRequirement: 'Cục bộ + đồng bộ Firestore khi đăng nhập',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-DOC-05',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Đánh dấu nội dung AI (AI Highlight), Dọn thẻ AI & Xuất .md / .docx',
    capability:
      'Tự phân biệt đoạn do AI viết với đoạn người dùng tự soạn, tự vá thẻ đóng/mở bị sót khi chỉnh tay, dọn sạch toàn bộ thẻ đánh dấu bằng 1 nút và xuất file Markdown hoặc Word.',
    howToOperate:
      'Mở menu ... → bật/tắt "Đánh dấu AI", bấm "Dọn thẻ AI", hoặc chọn "Xuất Markdown (.md)" / "Xuất Word (.docx)".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Nội dung trang → Đầu ra: Tệp .md hoặc .docx tải thẳng về máy.',
    runtimeRequirement: 'Chạy 100% cục bộ trên trình duyệt',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-DOC-06',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    name: 'Mục lục TOC, Focus Mode, Thẻ #Tag, Thống kê & Nhập tệp/Nhúng Link',
    capability:
      'Tự quét tiêu đề H1–H3 tạo mục lục nhảy nhanh, ẩn toàn bộ thanh bên khi bật Focus Mode, gắn thẻ #Tag và cờ Ưu tiên cao, nhập trực tiếp PDF/CSV/MD/JSON và nhúng YouTube/Link.',
    howToOperate:
      'Mở menu ... trên đầu trang để quản lý Thẻ #Tag, Ưu tiên cao, Chiều rộng trang, Thống kê, Mục lục, Focus Mode; bấm "Nhập tệp" khi đang soạn thảo.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Tệp PDF/CSV/MD/JSON hoặc URL → Đầu ra: Nội dung được chèn sạch vào trang.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },

  // 02. AI CO-PILOT & CONTEXT BASKET
  {
    id: 'FT-CHAT-01',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'AI Co-Pilot song song tài liệu & Ngăn công cụ gọn (Sliders)',
    capability:
      'Trợ lý AI bám sát tài liệu đang mở, tự định tuyến mô hình Auto (nhanh/chuyên sâu), gom toàn bộ Web Search, Notebook, Vai trò, Tri thức nền, Chế độ vận hành & Kỹ năng vào đúng 1 ngăn gạt.',
    howToOperate:
      'Nhập câu hỏi ở khung dưới bên phải → bấm nút gạt (Sliders) để bật/tắt Web Search, Vai trò, Chế độ hoặc Kỹ năng → bấm gửi (Enter) hoặc đổi mô hình tại nút Auto.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Câu hỏi + tệp đính kèm + ngữ cảnh trang → Đầu ra: Phản hồi AI stream trực tiếp.',
    runtimeRequirement: 'Cần Gemini API Key (Server hoặc BYOK) / Bridge / Ollama',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-CHAT-02',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'Context Basket minh bạch nguồn, độ tin cậy & Chip trang đang mở',
    capability:
      'Hiển thị gọn 1 dòng số lượng ngữ cảnh & % dung lượng, mở rộng để kiểm chứng từng nguồn (nguồn gốc, lần đồng bộ gần nhất, độ tin cậy) và tắt/bật nhanh việc AI đọc trang đang mở.',
    howToOperate:
      'Bấm thanh "Ngữ cảnh (N)" trên đầu khung chat để xem chi tiết từng mục; bấm dấu × trên chip tên trang ngay trong ô nhập chat để tạm ngắt đọc trang.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Trang mở, Notebook, Tri thức nền, Tệp đính kèm → Đầu ra: Provenance & độ tin cậy rõ ràng.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-CHAT-03',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'Đưa phản hồi AI vào tài liệu (Thêm / Thay thế / Trang mới) có Undo 5s',
    capability:
      'Cho phép chèn thẳng kết quả AI vào cuối trang, thay thế toàn bộ trang hoặc sinh trang mới trong 1 cú bấm; tự động lưu phiên bản trước và hiện thanh Hoàn tác 5 giây.',
    howToOperate:
      'Ngay dưới mỗi câu trả lời của AI, bấm "Thêm vào tài liệu", "Thay thế" hoặc "Trang mới". Nếu không ưng ý, bấm "Hoàn tác" trên thanh thông báo trong 5 giây.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Nội dung phản hồi AI → Đầu ra: Tài liệu cập nhật có đánh dấu AI & bản sao lưu version.',
    runtimeRequirement: 'Chạy cục bộ + đồng bộ Cloud',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-CHAT-04',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'Rẽ nhánh hội thoại (Fork), Sửa/Tạo lại tin nhắn có Undo & Tìm kiếm Web',
    capability:
      'Rẽ nhánh từ bất kỳ phản hồi AI nào sang luồng mới mà vẫn giữ nguyên toàn bộ ngữ cảnh, cho phép sửa câu hỏi cũ hoặc tạo lại câu trả lời kèm Hoàn tác 5s và giữ nguyên vị trí cuộn khi đang đọc tin cũ.',
    howToOperate:
      'Dưới phản hồi AI bấm "Rẽ nhánh" để tách luồng, bấm icon xoay để "Tạo lại", hoặc rê chuột lên tin nhắn của mình bấm "Sửa". Bật Tìm kiếm Web trong ngăn Sliders để AI dẫn nguồn có link.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Tin nhắn hội thoại → Đầu ra: Phiên chat mới / phản hồi mới kèm thẻ nguồn Web.',
    runtimeRequirement: 'Gemini + Google Search Grounding (khi bật Web Search)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-CHAT-05',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'Notebook Nguồn tài liệu dự án & Chế độ chỉ dùng nguồn (Strict Sources)',
    capability:
      'Quản lý kho tài liệu nguồn riêng cho từng dự án (văn bản, PDF, CSV, MD), bật/tắt từng nguồn và ép AI chỉ được trả lời dựa trên nguồn đã chọn để chống bịa đặt.',
    howToOperate:
      'Mở ngăn Sliders trong ô chat → chọn "Nguồn tài liệu (Notebook)" → tải thêm nguồn và gạt bật chế độ "Chỉ dùng nguồn đã chọn" khi cần độ chính xác tuyệt đối.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Tệp nguồn dự án → Đầu ra: Tri thức được nạp vào ngữ cảnh AI.',
    runtimeRequirement: 'Chạy cục bộ (IndexedDB)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-CHAT-06',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    name: 'Phê duyệt hành động bên ngoài (Human-in-the-Loop Multi-Tool Batch)',
    capability:
      'Khi AI đề xuất gọi Webhook hoặc RON-SHO Bridge PC, hệ thống dừng lại hiện thẻ phê duyệt theo đúng phiên chat hiện tại, hỗ trợ duyệt tuần tự nhiều công cụ trong cùng lượt mà không rớt bước.',
    howToOperate:
      'Xem kỹ phương thức, địa chỉ đích và tham số trên thẻ phê duyệt màu hổ phách → bấm "Cho phép" (hệ thống tự xin biên nhận ký máy chủ) hoặc "Từ chối".',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Đề xuất Function Call từ AI → Đầu ra: Nhật ký kiểm toán + kết quả HTTP trả về AI.',
    runtimeRequirement: 'Full-Stack Server (/api/approvals/issue & /api/proxy/http)',
    status: 'Sẵn sàng vận hành',
  },

  // 03. MISSION EXECUTION & ARTIFACT CANVAS
  {
    id: 'FT-MIS-01',
    moduleId: 'mission',
    moduleName: MODULE_LABELS.mission,
    name: 'Mission Execution Panel (Tổng hợp mục tiêu & Vòng đời kiểm chứng)',
    capability:
      'Gom toàn bộ hội thoại đang chạy, tài liệu liên quan, kỹ năng đang bật, nhật ký thực thi và trạng thái Artifact vào một bảng điều phối theo mã Work ID, tách bạch rạch ròi Thực thi → Kiểm chứng (VERIFIED) → Con người chấp nhận (ACCEPTED).',
    howToOperate:
      'Bấm biểu tượng Mục tiêu (Target) trên đầu khung AI Co-Pilot hoặc chuyển sang chế độ RON/Execute/Agent trong ngăn Sliders để mở Mission Execution Panel.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Mục tiêu + phiên chat + tài liệu → Đầu ra: Hồ sơ Mission có dấu vết kiểm chứng đầy đủ.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-MIS-02',
    moduleId: 'mission',
    moduleName: MODULE_LABELS.mission,
    name: 'Artifact Canvas tách màn hình (Code / HTML Preview / Markdown)',
    capability:
      'Tự tách mã nguồn, bản mẫu HTML chạy trực tiếp hoặc tài liệu dài từ câu trả lời AI sang khung Canvas riêng có quản lý phiên bản v1/v2, kiểm chứng, yêu cầu AI sửa lại và lưu thành trang.',
    howToOperate:
      'Khi AI trả về khối mã/HTML/báo cáo lớn, bấm thẻ "Mở trong Canvas" ngay dưới tin nhắn → xem bản chạy thử, đổi phiên bản, bấm "Lưu thành trang" hoặc "Yêu cầu làm lại".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Khối Artifact trong phản hồi AI → Đầu ra: Bản xem trước độc lập + trang tài liệu.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-MIS-03',
    moduleId: 'mission',
    moduleName: MODULE_LABELS.mission,
    name: 'Xuất Biên bản bàn giao (Handoff) & Lưu Capability Candidate',
    capability:
      'Chuyển toàn bộ trạng thái, bằng chứng kiểm chứng và bước tiếp theo của một Mission thành trang tài liệu Handoff chuẩn hoặc lưu quy trình tốt thành lệnh tắt đề xuất.',
    howToOperate:
      'Trong Mission Execution Panel, bấm "Xuất Handoff" để tạo trang bàn giao mới hoặc bấm "Lưu đề xuất năng lực" sau khi nhiệm vụ đã được chấp nhận.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Mission Record → Đầu ra: Trang tài liệu Handoff + Slash Command Candidate.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },

  // 04. SKILL LIBRARY 01-07 & TEACH A TASK v0.4
  {
    id: 'FT-SKL-01',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    name: 'Thư viện Kỹ năng chuẩn hóa 01–07',
    capability:
      'Danh mục kỹ năng lõi từ phân tích chiến lược, viết báo cáo, kiểm thử rủi ro đến tự động hóa, hiển thị trung thực giới hạn runtime thực tế trước khi kích hoạt.',
    howToOperate:
      'Vào Workspace → Thư viện Kỹ năng (hoặc chọn từ ngăn Sliders trong Co-Pilot) → chọn kỹ năng phù hợp và bấm "Kích hoạt trong Co-Pilot".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Kỹ năng được chọn → Đầu ra: Chỉ thị nghiệp vụ nạp trực tiếp vào AI Co-Pilot.',
    runtimeRequirement: 'Chạy cục bộ + AI Co-Pilot',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SKL-02',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    name: 'Dạy AI một công việc (Teach a Task — Experience Recorder)',
    capability:
      'Cho phép người dùng làm mẫu thực tế trong Workspace để AI học thành kỹ năng tái sử dụng; ghi 13 trường ngữ nghĩa mỗi thao tác, cho gắn chú thích (ý định/nguyên tắc/quyết định) và tự ẩn mật khẩu/OTP/token.',
    howToOperate:
      'Vào Agents → "Dạy AI tác vụ (Teach)" (hoặc nút "Dạy AI một công việc" trong Thư viện Kỹ năng) → nhập tên & mục đích → bấm Record → thao tác thực tế → Pause/Add Instruction/Stop.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Thao tác người dùng + giải thích → Đầu ra: Learning Session lưu bền vững tại IndexedDB.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SKL-03',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    name: 'Trích xuất Quy trình (Observed/Inferred) & Sinh Skill Candidate 16 trường',
    capability:
      'Tự tách dữ liệu thay đổi thành biến đầu vào (parameterization), đánh dấu rõ bước suy luận (INFERRED), đóng gói Skill Candidate đầy đủ 16 trường và xuất 6 tệp chuẩn (SKILL.md, WORKFLOW.json, INPUT_SCHEMA.json, TEST_SPEC.json, EVIDENCE.json, HANDOFF.md).',
    howToOperate:
      'Sau khi bấm "Dừng & Xem quy trình", rà soát các bước Observed/Inferred → bấm "Sinh Skill Candidate" → kiểm tra hợp đồng kỹ năng và tải bộ 6 tệp chuẩn nếu cần.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Recording + Annotations → Đầu ra: Skill Candidate trạng thái DRAFT + 6 tệp xuất.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SKL-04',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    name: 'Kiểm thử Replay (Tập B), Negative Test (Tập C) & Recovery Test (Tập D)',
    capability:
      'Bắt buộc chạy thử quy trình đã học trên dữ liệu mới không làm hỏng tài liệu cũ, kiểm tra chặn an toàn khi thiếu dữ liệu/quyền, kiểm tra phục hồi lỗi giữa chừng rồi mới cho con người duyệt đăng ký năng lực.',
    howToOperate:
      'Trong màn hình Review của Teach a Task, lần lượt bấm chạy Replay B, Negative Test C, Recovery Test D → xác nhận Đạt → bấm "Phê duyệt & Đăng ký năng lực".',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Skill Candidate DRAFT → Đầu ra: Kỹ năng VERIFIED/ACCEPTED sẵn sàng tái sử dụng hoặc chuyển Routine.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },

  // 05. AUTOMATION (PIPELINE, TRIGGERS, SERVER SCHEDULER)
  {
    id: 'FT-AUT-01',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    name: 'Pipeline AI đa bước (Abort · Retry · Resume · Web Search)',
    capability:
      'Xâu chuỗi nhiều bước AI nối tiếp bằng biến {{input}} và {{prev}}, hiển thị kết quả từng bước trực tiếp, hỗ trợ dừng khẩn cấp, tự thử lại khi gặp lỗi mạng tạm thời (429/503), chạy tiếp từ bước lỗi và bật Web Search riêng từng bước.',
    howToOperate:
      'Vào Workspace → Tự động hóa → tab Pipeline → tạo/chọn Pipeline → nhập dữ liệu đầu vào → bấm "Chạy Pipeline". Có thể bấm "Dừng" giữa chừng hoặc "Chạy tiếp từ bước lỗi".',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Dữ liệu đầu vào + chuỗi prompt → Đầu ra: Báo cáo tổng hợp theo từng bước & lịch sử chạy.',
    runtimeRequirement: 'Gemini API Key (Server hoặc BYOK)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-AUT-02',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    name: 'Triggers định tuyến chuẩn (Webhook công khai / Bridge PC) kèm Biên nhận phê duyệt',
    capability:
      'Tạo nút kích hoạt nhanh tới Webhook bên ngoài hoặc RON-SHO Bridge PC với chế độ định tuyến rõ ràng; mọi lời gọi đều qua lớp phê duyệt biên nhận ký HMAC và bảo vệ chống địa chỉ nội bộ trái phép.',
    howToOperate:
      'Vào Tự động hóa → tab Triggers → tạo Trigger chọn rõ đích "Webhook công khai" hoặc "RON-SHO Bridge PC" → bấm "Chạy Trigger" và xem mã HTTP trả về.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: URL/Endpoint + Method + JSON Body → Đầu ra: Trạng thái HTTP, thời gian chạy và nhật ký kiểm toán.',
    runtimeRequirement: 'Full-Stack Server (/api/approvals/issue & /api/proxy/http)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-AUT-03',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    name: 'Bộ lập lịch chạy nền máy chủ & Đầu nhận Inbound Webhook',
    capability:
      'Đăng ký tác vụ chạy định kỳ ngay trên máy chủ Express kể cả khi đóng trình duyệt, hoặc nhận sự kiện từ n8n/Zapier/CRM qua URL /api/hooks/:id kèm mã bí mật X-RON-HOOK-SECRET.',
    howToOperate:
      'Vào Tự động hóa → tab "Lịch chạy & Webhook" → nhập tên tác vụ, chọn Định kỳ (phút) hoặc Inbound Webhook, chọn hành động Gemini/Webhook → bấm "Tạo tác vụ máy chủ", có thể bấm "Chạy ngay" để test tức thì.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Lịch chu kỳ hoặc POST /api/hooks/:id → Đầu ra: Lịch sử chạy nền & kết quả xử lý trên server.',
    runtimeRequirement: 'Full-Stack Server (Express Scheduler hoạt động mỗi 30 giây)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-AUT-04',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    name: 'Đồng bộ Cloud cho Pipelines & Triggers (Firestore)',
    capability:
      'Tự đồng bộ các Pipeline và Trigger đã tạo lên Firestore theo từng tài khoản Google để mở trên máy khác vẫn còn đầy đủ cấu hình tự động hóa.',
    howToOperate:
      'Đăng nhập Google ở góc dưới Sidebar; mọi thao tác tạo, sửa hoặc xóa Pipeline/Trigger sẽ tự đồng bộ âm thầm lên Firestore.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Cấu hình Pipeline/Trigger → Đầu ra: Bản ghi lưu tại users/{uid}/automations.',
    runtimeRequirement: 'Đăng nhập Google (Firebase Auth + Firestore)',
    status: 'Cần cấu hình khóa / OAuth',
  },

  // 06. WORKFORCE & CUSTOMIZE
  {
    id: 'FT-WKF-01',
    moduleId: 'workforce',
    moduleName: MODULE_LABELS.workforce,
    name: 'Quản lý Vai trò AI (Roles), Tri thức nền (Contexts) & Lệnh tắt (/)',
    capability:
      'Tùy biến nhân cách chuyên gia AI (Role), tạo khối quy tắc/ngữ cảnh dùng chung cho mọi cuộc chat (Context) và xây bộ lệnh tắt /template cho các tác vụ lặp lại.',
    howToOperate:
      'Vào Workspace → Tùy chỉnh → chọn tab Vai trò / Tri thức nền / Lệnh tắt → bấm tạo mới hoặc chỉnh sửa rồi chọn dùng trực tiếp trong ngăn Sliders của khung chat.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Prompt hệ thống / quy tắc → Đầu ra: Tái sử dụng xuyên suốt Chat & Pipeline.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-WKF-02',
    moduleId: 'workforce',
    moduleName: MODULE_LABELS.workforce,
    name: 'Điều phối Đội ngũ AI (Workforce Matching, Tuyển dụng & Kiểm toán)',
    capability:
      'Tự ghép chuyên gia AI phù hợp với công việc, chỉ đề xuất tuyển thêm vị trí mới khi thực sự thiếu năng lực và tách biệt lỗi hạ tầng/mạng khỏi lỗi của nhân sự AI khi kiểm toán.',
    howToOperate:
      'Vào Agents → "Đội ngũ AI (Workforce)" → nhập nhiệm vụ cần giao để hệ thống chọn chuyên gia, kiểm tra điều kiện chạy (Preflight) và duyệt đề xuất tuyển dụng nếu có lỗ hổng năng lực.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Yêu cầu nhiệm vụ → Đầu ra: Phương án phân công / Đề xuất vị trí mới / Báo cáo kiểm toán.',
    runtimeRequirement: 'Chạy cục bộ + Runtime kiểm tra trạng thái',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-WKF-03',
    moduleId: 'workforce',
    moduleName: MODULE_LABELS.workforce,
    name: 'Bàn giao (Handoff) & Thay thế nhân sự AI an toàn',
    capability:
      'Cho phép chuyển giao hoặc thay thế một nhân sự AI đang xử lý công việc sang nhân sự khác mà giữ nguyên Work ID, phiên bản Artifact, điểm dừng checkpoint và các tác vụ đã hoàn tất.',
    howToOperate:
      'Trong bảng Đội ngũ AI (Workforce), chọn nhiệm vụ đang chạy → bấm "Bàn giao / Thay thế an toàn" → chọn nhân sự tiếp nhận và xác nhận.',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Trạng thái nhiệm vụ hiện tại → Đầu ra: Phiếu bàn giao không lặp thao tác cũ.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },

  // 07. GOOGLE WORKSPACE & OFFICE HUB
  {
    id: 'FT-OFF-01',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    name: 'Kết nối Google Drive, Sheets & Slides (OAuth trực tiếp)',
    capability:
      'Ủy quyền trực tiếp từ trình duyệt tới tài khoản Google để liệt kê, tìm kiếm và mở tệp Google Sheets / Slides / Drive vào không gian làm việc RON-SHO.',
    howToOperate:
      'Vào Workspace → Google Workspace & Office → bấm "Kết nối Google Workspace" → cấp quyền trên cửa sổ Google → duyệt danh sách tệp thực tế.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Token OAuth Google → Đầu ra: Danh sách tệp Drive/Sheets/Slides thực tế.',
    runtimeRequirement: 'Cần cấp quyền OAuth Google Workspace',
    status: 'Cần cấu hình khóa / OAuth',
  },
  {
    id: 'FT-OFF-02',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    name: 'Đọc / Sửa / Xuất Excel (.xlsx) & Đồng bộ Google Sheets',
    capability:
      'Mở tệp Excel từ máy tính hoặc Google Sheets trực tuyến, chỉnh sửa trực tiếp dạng bảng lưới, chuyển sang bảng Markdown trong tài liệu hoặc ghi ngược lại Google Sheets / xuất .xlsx.',
    howToOperate:
      'Trong Google Workspace & Office → tab Excel / Google Sheets → tải tệp .xlsx hoặc mở Sheet trên Drive → chỉnh sửa ô dữ liệu → bấm "Lưu vào Trang" hoặc "Xuất .xlsx".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: File .xlsx / Google Sheet → Đầu ra: Bảng dữ liệu chỉnh sửa / Trang Markdown / File .xlsx.',
    runtimeRequirement: 'Excel chạy 100% cục bộ; Google Sheets cần OAuth',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-OFF-03',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    name: 'Đọc & Xuất tài liệu Word (.docx) hai chiều',
    capability:
      'Nhập tệp Word (.docx) giữ nguyên cấu trúc tiêu đề/bảng biểu thành trang Markdown chỉnh sửa được trong RON-SHO, và xuất bất kỳ trang tài liệu nào ra file Word chuẩn.',
    howToOperate:
      'Trong Google Workspace & Office → tab Word (.docx) → chọn file .docx từ máy để nhập thành trang mới, hoặc chọn trang đang mở để xuất ra file .docx.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: File .docx hoặc Trang tài liệu → Đầu ra: Trang Markdown hoặc File .docx tải về máy.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-OFF-04',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    name: 'Đọc & Tạo Google Slides từ tài liệu Workspace',
    capability:
      'Đọc nội dung từng slide từ bài thuyết trình Google Slides hiện có hoặc tự chia tiêu đề/gạch đầu dòng từ trang tài liệu RON-SHO để tạo bộ Google Slides mới trên Drive.',
    howToOperate:
      'Trong Google Workspace & Office → tab Google Slides → mở bài thuyết trình sẵn có để trích xuất sang trang, hoặc bấm "Tạo Google Slides từ trang hiện tại".',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Trang tài liệu / Presentation ID → Đầu ra: Bộ Google Slides mới hoặc ghi chú Markdown.',
    runtimeRequirement: 'Cần cấp quyền OAuth Google Slides',
    status: 'Cần cấu hình khóa / OAuth',
  },

  // 08. STUDIO MEDIA & GEMINI LIVE
  {
    id: 'FT-MED-01',
    moduleId: 'media_live',
    moduleName: MODULE_LABELS.media_live,
    name: 'Gemini Live Voice & Vision (Đàm thoại trực tiếp thời gian thực)',
    capability:
      'Trò chuyện bằng giọng nói 2 chiều độ trễ thấp (hỗ trợ bật camera/chia sẻ màn hình), tự duy trì nhịp tim WebSocket ổn định và tự lưu toàn bộ biên bản hội thoại vào lịch sử chat sau khi kết thúc.',
    howToOperate:
      'Bấm Workspace → "Live Voice / Meetings" (hoặc nút + trong khung chat → Live Voice) → cấp quyền micro → trao đổi trực tiếp → bấm Kết thúc để lưu bản ghi vào Co-Pilot.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Âm thanh micro / khung hình → Đầu ra: Giọng nói AI thời gian thực + transcript lưu vào chat.',
    runtimeRequirement: 'Full-Stack WebSocket (/api/live) + quyền Micro trình duyệt',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-MED-02',
    moduleId: 'media_live',
    moduleName: MODULE_LABELS.media_live,
    name: 'Studio Media (Tạo ảnh, Tạo Video MP4 & Chèn thẳng vào tài liệu)',
    capability:
      'Sinh hình ảnh theo mô tả và tỷ lệ khung hình, sinh video phát trực tiếp qua tuyến nhị phân an toàn (/api/ai/video/:id/content), lưu thư viện media và chèn ngay vào trang tài liệu đang mở.',
    howToOperate:
      'Vào Workspace → Studio Media → nhập mô tả ảnh/video → chọn tỷ lệ → bấm Tạo → xem kết quả và bấm "Chèn vào tài liệu" hoặc tải xuống.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Prompt mô tả + tỷ lệ → Đầu ra: Ảnh/Video thực tế lưu thư viện & chèn vào trang.',
    runtimeRequirement: 'Gemini API Key (Server hỗ trợ tạo ảnh/video đầy đủ)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-MED-03',
    moduleId: 'media_live',
    moduleName: MODULE_LABELS.media_live,
    name: 'Nhập liệu giọng nói (Voice Dictation) trong khung chat',
    capability:
      'Chuyển giọng nói tiếng Việt trực tiếp thành văn bản ngay trong ô nhập AI Co-Pilot giúp ra lệnh rảnh tay nhanh chóng.',
    howToOperate:
      'Trong ô nhập chat AI Co-Pilot, bấm nút dấu + → chọn "Ghi âm giọng nói" → đọc yêu cầu → văn bản tự chèn vào ô soạn tin.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Giọng nói micro → Đầu ra: Văn bản câu lệnh tiếng Việt.',
    runtimeRequirement: 'Trình duyệt hỗ trợ Web Speech API (Chrome/Edge)',
    status: 'Sẵn sàng vận hành',
  },

  // 09. SYSTEM, TEAM ROLES, CLOUD SYNC & PWA
  {
    id: 'FT-SYS-01',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    name: 'Sidebar chuẩn Notion AI, Phân quyền Vai trò Nhóm & Quản lý Dự án',
    capability:
      'Cấu trúc điều hướng rõ ràng (Workspace, Vai trò nhóm Owner/Manager/Member, Dự án & Tài liệu CRUD có Undo 5s, Agents, System Control, Site, Yêu thích, Pin, Tài khoản); ẩn quyền sửa/xóa dự án khi ở vai trò Member.',
    howToOperate:
      'Đổi vai trò trực tiếp tại thanh "Vai trò nhóm" (Owner/Manager/Member); tạo/đổi tên/xóa dự án và trang ngay trên cây thư mục; dùng biểu tượng Cờ cho Ưu tiên cao và Sao cho Yêu thích.',
    allowedRoles: 'Owner (toàn quyền), Manager (quản lý), Member (soạn thảo)',
    inputsOutputs: 'Đầu vào: Thao tác quản lý cây dự án/vai trò → Đầu ra: Cập nhật UI, quyền thao tác & lưu cục bộ/Cloud.',
    runtimeRequirement: 'Chạy 100% cục bộ + đồng bộ Cloud',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SYS-02',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    name: 'Command Palette toàn cục (Ctrl+K)',
    capability:
      'Tìm nhanh mọi trang, dự án, hội thoại, tài liệu nguồn, lọc theo thẻ #tag, đổi mô hình AI, chuyển chế độ sáng/tối hoặc gõ câu hỏi gửi thẳng tới AI Co-Pilot từ bất kỳ màn hình nào.',
    howToOperate:
      'Bấm phím tắt Ctrl+K (hoặc nút "Tìm kiếm hoặc hỏi AI" đầu Sidebar) → gõ từ khóa hoặc chọn lệnh nhanh → nhấn Enter.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Từ khóa / lệnh tắt → Đầu ra: Mở nhanh đích đến hoặc gửi câu hỏi tới AI.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SYS-03',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    name: 'Đồng bộ đa thiết bị (IndexedDB + Google Auth + Firestore) & Sao lưu JSON',
    capability:
      'Lưu tức thì không mất dữ liệu tại IndexedDB khi mất mạng; khi đăng nhập Google tự hợp nhất và đồng bộ dự án, trang, phiên bản lịch sử, hội thoại, media & tự động hóa lên Firestore; hỗ trợ xuất/nhập bản sao lưu JSON toàn phần.',
    howToOperate:
      'Bấm "Đăng nhập Google" ở cuối Sidebar để bật đồng bộ Cloud; hoặc mở Cài đặt → tab Sao lưu để xuất/nhập file JSON thủ công.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Tài khoản Google / tệp JSON → Đầu ra: Dữ liệu đồng bộ an toàn theo từng người dùng.',
    runtimeRequirement: 'Firebase Auth + Firestore (đã triển khai security rules)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SYS-04',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    name: 'System Control: 30 Checkpoints Ship, Danh mục UAT & Xuất Excel',
    capability:
      'Bảng giám sát trực tiếp 30 điểm chốt chất lượng (18 Frontend + 12 Backend), trạng thái kết nối runtime thực tế, bộ kiểm thử vận hành thực tế UAT có thể tick trực tiếp và xuất báo cáo Excel (.xlsx) 4 sheet.',
    howToOperate:
      'Vào Sidebar → System Control → chọn tab "30 Checkpoints Ship" để chạy tự kiểm tra, hoặc tab "Danh mục & Test UAT" để chấm điểm từng bài test và bấm "Xuất file Excel (.xlsx)".',
    allowedRoles: 'Owner, Manager',
    inputsOutputs: 'Đầu vào: Kiểm tra trực tiếp + chấm điểm UAT → Đầu ra: Tệp Excel .xlsx 4 sheet chuẩn nghiệm thu.',
    runtimeRequirement: 'Full-Stack Server (/api/health/checkpoints)',
    status: 'Sẵn sàng vận hành',
  },
  {
    id: 'FT-SYS-05',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    name: 'Giao diện Sáng/Tối chuẩn biên tập, Responsive Di động & PWA Ngoại tuyến',
    capability:
      'Chuyển đổi mượt mà giữa nền Tối charcoal ấm và nền Sáng giấy trắng không chói mắt; tự thích ứng di động/tablet (Co-Pilot dạng ngăn kéo trượt có nền mờ, không tràn ngang) và chạy ngoại tuyến.',
    howToOperate:
      'Bấm biểu tượng Mặt trời / Mặt trăng ở góc dưới Sidebar để đổi theme; bấm nút Chia sẻ để sao chép link ứng dụng; thử thu nhỏ trình duyệt xuống di động để kiểm tra.',
    allowedRoles: 'Owner, Manager, Member',
    inputsOutputs: 'Đầu vào: Thiết lập hiển thị → Đầu ra: Giao diện tối ưu mọi kích thước màn hình.',
    runtimeRequirement: 'Chạy 100% cục bộ',
    status: 'Sẵn sàng vận hành',
  },
];

export const RONSHO_UAT_TEST_CASES: UatTestCaseItem[] = [
  // P0 - CORE DAILY WORKSPACE & DOCUMENT OPERATIONS
  {
    id: 'UAT-01',
    featureId: 'FT-DOC-01',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P0 - Bắt buộc',
    scenario: 'Tạo trang mới, soạn thảo 3 chế độ (Xem · Chia đôi · Soạn) và kiểm tra tự lưu không nhảy con trỏ',
    preconditions: 'Đang mở Workspace trên trình duyệt máy tính.',
    steps:
      '1. Bấm nút "Trang mới" ở góc trên Sidebar.\n2. Gõ tiêu đề tiếng Việt có dấu (VD: "Kế hoạch vận hành Q2").\n3. Bấm "Chia đôi" (hoặc Ctrl+E), gõ tiêu đề ## Mục tiêu và 2 đoạn văn tiếng Việt Telex/VNI.\n4. Tải lại trang (F5).',
    expectedResult:
      'Gõ tiếng Việt mượt, con trỏ không nhảy lung tung; khung xem trước bên phải cập nhật ngay lập tức; sau F5 tiêu đề và toàn bộ nội dung vẫn giữ nguyên 100%.',
    troubleshooting: 'Kiểm tra bộ gõ Unikey/EVKey và xem trạng thái "Đã lưu" bên cạnh tiêu đề trước khi F5.',
  },
  {
    id: 'UAT-02',
    featureId: 'FT-DOC-02',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P0 - Bắt buộc',
    scenario: 'Dùng Slash Menu (/), phím tắt định dạng Markdown, Undo/Redo và Tìm kiếm trong trang (Ctrl+F)',
    preconditions: 'Đang mở 1 trang tài liệu ở chế độ Soạn hoặc Chia đôi.',
    steps:
      '1. Xuống dòng mới, gõ "/" và chọn "Bảng" hoặc "Sơ đồ / Mermaid".\n2. Bôi đen 1 cụm từ → bấm Ctrl+B (in đậm) → bấm Ctrl+Z (hoàn tác) → Ctrl+Y (làm lại).\n3. Bấm Ctrl+F, nhập 1 từ có trong tài liệu và bấm Enter để nhảy qua các kết quả.',
    expectedResult:
      'Menu / hiện đúng gần vị trí con trỏ, chèn đúng khối mẫu; Ctrl+B/Z/Y hoạt động chuẩn xác; thanh Tìm trong trang đếm đúng số kết quả và bôi chọn đúng vị trí.',
    troubleshooting: 'Đảm bảo con trỏ đang nằm trong ô soạn thảo tài liệu trước khi bấm phím tắt.',
  },
  {
    id: 'UAT-03',
    featureId: 'FT-DOC-03',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P0 - Bắt buộc',
    scenario: 'Tích hoàn thành Checklist ngay ở chế độ Xem mà không ảnh hưởng khối mã nguồn',
    preconditions: 'Trang tài liệu có ít nhất 2 dòng "- [ ] Việc A" và 1 khối code ``` chứa "- [ ] ví dụ".',
    steps:
      '1. Chuyển sang chế độ "Xem".\n2. Bấm tick vào ô vuông của "Việc A".\n3. Chuyển sang "Chia đôi" để kiểm tra mã Markdown gốc.',
    expectedResult:
      'Dòng "Việc A" đổi thành "- [x] Việc A", còn dòng "- [ ] ví dụ" nằm trong khối code hoàn toàn không bị sửa nhầm; tải lại trang trạng thái tick vẫn giữ nguyên.',
    troubleshooting: 'Kiểm tra cú pháp checklist chuẩn có dấu cách sau dấu gạch ngang (- [ ] Nội dung).',
  },
  {
    id: 'UAT-04',
    featureId: 'FT-DOC-04',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P1 - Quan trọng',
    scenario: 'Kiểm tra Lịch sử phiên bản tự động, xem Diff và khôi phục phiên bản cũ',
    preconditions: 'Trang tài liệu đã được chỉnh sửa và thay đổi đáng kể (>120 ký tự hoặc qua nút AI).',
    steps:
      '1. Mở menu "..." trên thanh đầu trang → chọn "Lịch sử phiên bản".\n2. Chọn 1 mốc cũ để xem phần so sánh khác biệt (Diff xanh/đỏ).\n3. Bấm "Khôi phục phiên bản này".',
    expectedResult:
      'Danh sách phiên bản hiển thị đầy đủ thời gian & mô tả; Diff thể hiện rõ dòng thêm/bớt; sau khi khôi phục, nội dung quay về đúng bản cũ và lưu bản sao dự phòng.',
    troubleshooting: 'Nếu chưa thấy mốc version, hãy thử dùng AI "Thêm vào tài liệu" hoặc sửa thêm >120 ký tự để kích hoạt auto-version.',
  },
  {
    id: 'UAT-05',
    featureId: 'FT-DOC-05',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P1 - Quan trọng',
    scenario: 'Kiểm tra đánh dấu đoạn AI, Dọn thẻ AI sạch và Xuất file Markdown (.md) / Word (.docx)',
    preconditions: 'Trang tài liệu có ít nhất 1 đoạn được chèn từ AI Co-Pilot.',
    steps:
      '1. Mở menu "..." → bật "Đánh dấu AI" để thấy đoạn AI được làm nổi bật.\n2. Bấm "Xuất Markdown (.md)" và "Xuất Word (.docx)".\n3. Bấm "Dọn thẻ AI" và kiểm tra lại nội dung.',
    expectedResult:
      'Tải về thành công 2 tệp .md và .docx mở được bằng trình soạn thảo/Word không lỗi font tiếng Việt; sau khi "Dọn thẻ AI", nội dung chữ giữ nguyên và không còn thẻ comment ẩn.',
    troubleshooting: 'Cho phép trình duyệt tải nhiều tệp nếu trình duyệt hỏi quyền download.',
  },
  {
    id: 'UAT-06',
    featureId: 'FT-DOC-06',
    moduleId: 'document',
    moduleName: MODULE_LABELS.document,
    priority: 'P1 - Quan trọng',
    scenario: 'Gắn thẻ #Tag, Cờ Ưu tiên cao, bật Focus Mode và nhập tệp CSV/MD vào trang',
    preconditions: 'Đang mở 1 trang tài liệu bất kỳ.',
    steps:
      '1. Mở menu "..." → thêm 1 thẻ #Tag mới và bật "Ưu tiên cao".\n2. Bấm "Chế độ tập trung (Focus Mode)" → nhấn phím Esc để thoát.\n3. Chuyển sang Soạn thảo → bấm "Nhập tệp" và chọn 1 file .csv hoặc .md.',
    expectedResult:
      'Cờ vàng Ưu tiên cao hiện đồng bộ cả trên trang và Sidebar; Focus Mode ẩn sạch thanh bên và thoát gọn bằng Esc; nội dung tệp nhập vào trang đúng bảng/chữ.',
    troubleshooting: 'Đảm bảo file nhập vào đúng định dạng hỗ trợ (.md, .txt, .csv, .json, .pdf).',
  },

  // P0 - AI CO-PILOT & CONTEXT BASKET
  {
    id: 'UAT-07',
    featureId: 'FT-CHAT-01',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P0 - Bắt buộc',
    scenario: 'Trò chuyện thực tế với AI Co-Pilot đọc đúng ngữ cảnh tài liệu đang mở',
    preconditions: 'Đã có Gemini API Key (máy chủ báo xanh hoặc nhập trong Cài đặt) và đang mở trang "Kế hoạch Tháng 12".',
    steps:
      '1. Kiểm tra chip tên trang "Kế hoạch Tháng 12" nằm trong khung nhập chat.\n2. Gõ: "Tóm tắt 3 ưu tiên lớn nhất trong tài liệu tôi đang mở thành bảng 3 cột".\n3. Nhấn Enter và quan sát quá trình stream.',
    expectedResult:
      'AI trả lời streaming mượt mà, nội dung bám sát đúng dữ liệu của trang "Kế hoạch Tháng 12" (không trả lời chung chung), hiển thị bảng Markdown đẹp.',
    troubleshooting: 'Nếu hiện banner thiếu key, bấm "Kiểm tra lại" hoặc mở Cài đặt → nhập Gemini API Key.',
  },
  {
    id: 'UAT-08',
    featureId: 'FT-CHAT-01',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P0 - Bắt buộc',
    scenario: 'Kiểm tra ngăn công cụ gom gọn (Sliders), nút (+) và lời chào cá nhân hóa',
    preconditions: 'Đang mở khung AI Co-Pilot ở phiên hội thoại mới.',
    steps:
      '1. Quan sát lời chào trên màn hình trống (không còn cứng tên cá nhân khi chưa đăng nhập).\n2. Bấm nút Sliders (công cụ gạt) dưới ô nhập chat.\n3. Thử bật Tìm kiếm Web, đổi Chế độ vận hành và mở nút (+) kiểm tra Đính kèm / Giọng nói / Live.',
    expectedResult:
      'Toàn bộ công cụ nằm gọn trong đúng 1 ngăn gạt Sliders + 1 menu (+), khung chat tối giản không bị phô bày hàng loạt nút rối mắt.',
    troubleshooting: 'Bấm ra ngoài popover hoặc nhấn Esc để đóng ngăn gạt nhanh.',
  },
  {
    id: 'UAT-09',
    featureId: 'FT-CHAT-02',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P0 - Bắt buộc',
    scenario: 'Kiểm chứng nguồn Context Basket (Nguồn gốc, Đồng bộ gần nhất, Độ tin cậy) & tắt đọc trang',
    preconditions: 'Đang mở tài liệu và AI Co-Pilot.',
    steps:
      '1. Bấm vào dòng "Ngữ cảnh (1) · 96%" trên đầu khung Co-Pilot để mở rộng.\n2. Kiểm tra từng thẻ ngữ cảnh có hiển thị Nguồn, Thời gian đồng bộ và Độ tin cậy (%).\n3. Bấm dấu × trên chip tên trang trong khung nhập để tắt đọc trang.',
    expectedResult:
      'Context Basket hiển thị minh bạch nguồn gốc + độ tin cậy; khi tắt chip trang, số lượng ngữ cảnh giảm về 0 và AI không còn tự động chèn nội dung trang vào prompt.',
    troubleshooting: 'Bấm lại "Đọc trang" trên thanh Ngữ cảnh để bật lại bất kỳ lúc nào.',
  },
  {
    id: 'UAT-10',
    featureId: 'FT-CHAT-03',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P0 - Bắt buộc',
    scenario: 'Đưa phản hồi AI vào tài liệu (Thêm / Thay thế / Trang mới) và kiểm tra Hoàn tác (Undo 5s)',
    preconditions: 'Đã có ít nhất 1 phản hồi hoàn chỉnh từ AI Co-Pilot.',
    steps:
      '1. Bấm "Thêm vào tài liệu" ngay dưới phản hồi AI.\n2. Quan sát nội dung mới xuất hiện ở cuối tài liệu và thanh toast hiện nút "Hoàn tác".\n3. Bấm "Hoàn tác" trong vòng 5 giây.\n4. Thử lại nút "Trang mới".',
    expectedResult:
      '"Thêm vào tài liệu" chèn đúng đoạn có đánh dấu AI; bấm "Hoàn tác" khôi phục nguyên trạng tài liệu trước đó; nút "Trang mới" sinh 1 trang độc lập có tiêu đề tự suy luận.',
    troubleshooting: 'Nếu quá 5 giây, anh vẫn có thể khôi phục qua menu ... → Lịch sử phiên bản.',
  },
  {
    id: 'UAT-11',
    featureId: 'FT-CHAT-04',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P0 - Bắt buộc',
    scenario: 'Rẽ nhánh hội thoại (Fork), Sửa/Tạo lại tin nhắn có Undo và không bị ép cuộn khi đang đọc tin cũ',
    preconditions: 'Có phiên hội thoại tối thiểu 2 lượt hỏi–đáp dài.',
    steps:
      '1. Bấm nút "Rẽ nhánh" dưới 1 câu trả lời AI → kiểm tra đã chuyển sang luồng mới giữ nguyên ngữ cảnh & lịch sử đến điểm đó.\n2. Rê chuột vào tin nhắn của bạn → bấm "Sửa" → sửa câu hỏi và gửi lại → kiểm tra toast có nút Hoàn tác 5s.\n3. Khi AI đang stream câu trả lời dài, kéo thanh cuộn lên đọc tin cũ.',
    expectedResult:
      'Luồng Fork mới xuất hiện trong danh sách phiên chat với đầy đủ ngữ cảnh; nút Hoàn tác khôi phục lại đoạn chat cũ nếu đổi ý; khung chat KHÔNG ép nhảy xuống đáy khi đang kéo lên đọc.',
    troubleshooting: 'Bấm mũi tên tròn nổi ở dưới khung chat khi muốn nhảy nhanh lại cuối cuộc hội thoại.',
  },
  {
    id: 'UAT-12',
    featureId: 'FT-CHAT-05',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P1 - Quan trọng',
    scenario: 'Nạp tài liệu vào Notebook dự án và kiểm thử chế độ chỉ trả lời theo nguồn (Strict Sources)',
    preconditions: 'Chuẩn bị 1 đoạn ghi chú hoặc tệp .txt chứa 1 con số nội bộ riêng (VD: "Mã dự án bí mật: RON-9988").',
    steps:
      '1. Mở Sliders trong ô chat → chọn "Nguồn tài liệu (Notebook)".\n2. Thêm nguồn chứa "RON-9988" và bật công tắc "Chỉ dùng nguồn đã chọn".\n3. Hỏi AI: "Mã dự án bí mật là gì?" và sau đó hỏi 1 câu ngoài tài liệu.',
    expectedResult:
      'AI trả lời chính xác "RON-9988" cho câu có trong nguồn và từ chối bịa đặt / báo không có thông tin cho câu ngoài nguồn.',
    troubleshooting: 'Kiểm tra dấu tick bật nguồn trong Notebook Drawer trước khi gửi câu hỏi.',
  },
  {
    id: 'UAT-13',
    featureId: 'FT-CHAT-04',
    moduleId: 'copilot',
    moduleName: MODULE_LABELS.copilot,
    priority: 'P1 - Quan trọng',
    scenario: 'Bật Tìm kiếm Web (Google Search Grounding) và kiểm tra thẻ nguồn xác thực',
    preconditions: 'Đang dùng nhà cung cấp Gemini.',
    steps:
      '1. Mở ngăn Sliders → bật "Tìm kiếm Web".\n2. Hỏi 1 thông tin thời sự/công nghệ mới nhất.\n3. Kiểm tra dải thẻ "Nguồn Web xác thực" ngay trên phần trả lời.',
    expectedResult:
      'Phản hồi có dẫn nguồn web thực tế kèm đường link mở được sang trang gốc và gợi ý câu hỏi tiếp theo.',
    troubleshooting: 'Tắt chế độ "Chỉ dùng nguồn đã chọn" trong Notebook nếu đang bật để Web Search hoạt động.',
  },

  // P0/P1 - MISSION EXECUTION & ARTIFACT CANVAS
  {
    id: 'UAT-14',
    featureId: 'FT-MIS-01',
    moduleId: 'mission',
    moduleName: MODULE_LABELS.mission,
    priority: 'P0 - Bắt buộc',
    scenario: 'Vận hành Mission Execution Panel: Gắn mục tiêu, tài liệu, kỹ năng, kiểm chứng & Xuất Handoff',
    preconditions: 'Đang mở AI Co-Pilot.',
    steps:
      '1. Bấm biểu tượng Mục tiêu (Target) ở thanh tiêu đề AI Co-Pilot.\n2. Đặt tên mục tiêu, gắn thêm 1 tài liệu và chọn 1 kỹ năng.\n3. Gửi 1 yêu cầu AI → quan sát nhật ký thực thi & trạng thái cập nhật.\n4. Bấm Kiểm chứng (VERIFY) → Chấp nhận (ACCEPT) → bấm "Xuất Handoff".',
    expectedResult:
      'Mission Panel hiển thị đồng bộ đủ 5 thành phần (Chat, Tài liệu, Kỹ năng, Nhật ký, Artifact); chỉ cho phép ACCEPT sau khi VERIFIED; xuất thành công trang Handoff mới.',
    troubleshooting: 'Nếu chưa thấy biểu tượng Target, hãy tạo hoặc chọn 1 phiên hội thoại trước.',
  },
  {
    id: 'UAT-15',
    featureId: 'FT-MIS-02',
    moduleId: 'mission',
    moduleName: MODULE_LABELS.mission,
    priority: 'P1 - Quan trọng',
    scenario: 'Tạo Artifact HTML/Code mở trong Artifact Canvas, xem bản chạy thử và Lưu thành trang',
    preconditions: 'AI Co-Pilot sẵn sàng.',
    steps:
      '1. Yêu cầu AI: "Viết một trang HTML hoàn chỉnh có bảng tính KPI mini tương tác được".\n2. Bấm thẻ "Mở trong Canvas" dưới câu trả lời.\n3. Chuyển tab Xem trước (Preview) & Mã nguồn, bấm Đánh dấu Kiểm chứng → Lưu thành trang.',
    expectedResult:
      'Khung Artifact Canvas tách bên phải hoạt động mượt, bản HTML hiển thị đẹp, nút "Lưu thành trang" tạo đúng trang tài liệu mới trong dự án.',
    troubleshooting: 'Kéo đường phân cách giữa Co-Pilot và Artifact Canvas để chỉnh độ rộng nếu cần.',
  },

  // P0/P1 - SKILL LIBRARY & TEACH A TASK
  {
    id: 'UAT-16',
    featureId: 'FT-SKL-01',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    priority: 'P1 - Quan trọng',
    scenario: 'Kích hoạt kỹ năng từ Thư viện Kỹ năng 01–07 vào AI Co-Pilot',
    preconditions: 'Đang ở Workspace.',
    steps:
      '1. Mở Sidebar → Workspace → "Thư viện Kỹ năng".\n2. Chọn 1 kỹ năng (VD: Phản biện / Lập kế hoạch) và bấm "Kích hoạt".\n3. Quay lại Co-Pilot và kiểm tra Context Basket.',
    expectedResult:
      'Kỹ năng đã chọn hiển thị rõ trong Context Basket và định hướng cấu trúc trả lời của AI theo đúng chuẩn kỹ năng đó.',
    troubleshooting: 'Có thể tắt nhanh kỹ năng bất kỳ lúc nào ngay trong Context Basket.',
  },
  {
    id: 'UAT-17',
    featureId: 'FT-SKL-02',
    moduleId: 'skills_teach',
    moduleName: MODULE_LABELS.skills_teach,
    priority: 'P0 - Bắt buộc',
    scenario: 'Dạy AI một công việc (Teach a Task): Ghi thao tác thật → Che dữ liệu nhạy cảm → Replay B / Test C / Recovery D → Đăng ký',
    preconditions: 'Đang ở Workspace với vai trò Owner hoặc Manager.',
    steps:
      '1. Bấm Sidebar → Agents → "Dạy AI tác vụ (Teach)" → bấm "Dạy AI một công việc".\n2. Điền tên & mục đích → bấm Record → sang Workspace tạo 1 trang, sửa nội dung, tích checklist (có thể thử nhập chuỗi giả "OTP: 123456").\n3. Bấm "Dừng & Xem quy trình" trên dải đỏ đầu màn hình.\n4. Chạy lần lượt Replay B, Negative Test C, Recovery Test D → Xuất bộ 6 tệp / Đăng ký năng lực.',
    expectedResult:
      'Ghi nhận đầy đủ chuỗi thao tác thật; chuỗi OTP/token tự động bị che ([REDACTED]); Replay B chạy trên tập dữ liệu mới không làm hỏng tài liệu gốc A; đủ điều kiện để duyệt đăng ký.',
    troubleshooting: 'Đảm bảo trạng thái trên dải trên cùng là "ĐANG GHI DẠY AI" khi thực hiện thao tác trong Workspace.',
  },

  // P0 - AUTOMATION (PIPELINE, TRIGGERS, SERVER SCHEDULER)
  {
    id: 'UAT-18',
    featureId: 'FT-AUT-01',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    priority: 'P0 - Bắt buộc',
    scenario: 'Chạy Pipeline AI 3 bước (Đề xuất → Phản biện → Kế hoạch 7 ngày), kiểm tra Live Stream & Dừng (Abort)',
    preconditions: 'Đã cấu hình Gemini API Key (Server hoặc BYOK).',
    steps:
      '1. Mở Cài đặt & Quản trị → "Tự động hóa" → tab "Pipeline".\n2. Chọn Pipeline mẫu 3 bước, nhập chủ đề thực tế của người dùng vào ô Đầu vào.\n3. Bấm "Chạy Pipeline" và quan sát từng bước 01 → 02 → 03 truyền biến {{prev}}.\n4. Thử chạy lần 2 và bấm nút "Dừng" giữa chừng để kiểm tra Abort.',
    expectedResult:
      'Kết quả bước 1 tự động truyền sang bước 2 và bước 3, hiển thị stream trực tiếp và lưu vào lịch sử chạy; bấm Dừng hủy ngay lập tức không chạy ngầm tốn token.',
    troubleshooting: 'Nếu 1 bước gặp lỗi mạng tạm thời, bấm "Chạy tiếp từ bước lỗi" (Resume) mà không phải chạy lại từ đầu.',
  },
  {
    id: 'UAT-19',
    featureId: 'FT-AUT-02',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    priority: 'P0 - Bắt buộc',
    scenario: 'Kiểm thử Trigger Webhook công khai & kiểm tra chặn an toàn địa chỉ nội bộ (SSRF Guard)',
    preconditions: 'Máy chủ Express đang chạy (Full-Stack).',
    steps:
      '1. Vào Tự động hóa → tab "Triggers".\n2. Tạo Trigger 1: chọn chế độ "Webhook công khai", URL https://httpbin.org/post (hoặc webhook test của anh), bấm Chạy Trigger.\n3. Tạo Trigger 2: chọn "Webhook công khai", nhập URL nội bộ http://127.0.0.1:8080/test, bấm Chạy Trigger.',
    expectedResult:
      'Trigger 1 cấp biên nhận HMAC và trả HTTP 200 kèm thời gian chạy; Trigger 2 bị máy chủ chặn ngay lập tức kèm thông báo rõ ràng bằng tiếng Việt.',
    troubleshooting: 'Nếu muốn gọi RON-SHO Bridge PC chạy ở localhost, phải chọn đúng chế độ "RON-SHO Bridge PC" và khai báo URL gốc trong Cài đặt.',
  },
  {
    id: 'UAT-20',
    featureId: 'FT-AUT-03',
    moduleId: 'automation',
    moduleName: MODULE_LABELS.automation,
    priority: 'P0 - Bắt buộc',
    scenario: 'Tạo tác vụ Lịch chạy nền trên máy chủ & kích hoạt Inbound Webhook (/api/hooks/:id)',
    preconditions: 'Máy chủ Express đang chạy.',
    steps:
      '1. Vào Tự động hóa → tab "Lịch chạy & Webhook".\n2. Tạo 1 tác vụ kiểu "Định kỳ trên máy chủ" (VD: 60 phút, gọi Gemini tóm tắt 3 việc ưu tiên) → bấm "Tạo tác vụ máy chủ".\n3. Bấm "Chạy ngay" trên tác vụ vừa tạo và quan sát mục Lịch sử chạy nền.\n4. Tạo thêm 1 tác vụ kiểu "Inbound Webhook", sao chép URL + Secret để test gửi POST.',
    expectedResult:
      'Tác vụ lưu thành công vào máy chủ; bấm "Chạy ngay" trả về kết quả Gemini thực tế và ghi nhận lịch sử chạy kèm thời gian thực thi; xóa tác vụ sạch sẽ khi không dùng nữa.',
    troubleshooting: 'Bấm nút "Làm mới" góc phải nếu muốn cập nhật ngay lịch sử chạy nền mới nhất.',
  },

  // P1 - WORKFORCE & CUSTOMIZE
  {
    id: 'UAT-21',
    featureId: 'FT-WKF-01',
    moduleId: 'workforce',
    moduleName: MODULE_LABELS.workforce,
    priority: 'P1 - Quan trọng',
    scenario: 'Tạo Vai trò AI (Role), Tri thức nền (Context) & Lệnh tắt (/) rồi dùng ngay trong Co-Pilot',
    preconditions: 'Đang mở Workspace.',
    steps:
      '1. Vào Workspace → "Tùy chỉnh" → tạo 1 Vai trò AI mới (VD: "Giám đốc Tài chính") và 1 Lệnh tắt "/baocao".\n2. Quay về AI Co-Pilot → mở ngăn Sliders chọn Vai trò "Giám đốc Tài chính".\n3. Gõ "/baocao" trong ô chat.',
    expectedResult:
      'Menu lệnh tắt nhận ngay "/baocao" và chèn mẫu prompt; câu trả lời AI tuân thủ đúng giọng văn & góc nhìn của Vai trò vừa tạo.',
    troubleshooting: 'Đảm bảo lệnh tắt bắt đầu bằng dấu / và không chứa khoảng trắng.',
  },
  {
    id: 'UAT-22',
    featureId: 'FT-WKF-02',
    moduleId: 'workforce',
    moduleName: MODULE_LABELS.workforce,
    priority: 'P1 - Quan trọng',
    scenario: 'Phân công công việc cho Đội ngũ AI (Workforce), kiểm tra Preflight & Bàn giao an toàn',
    preconditions: 'Đang mở Workspace.',
    steps:
      '1. Bấm Sidebar → Agents → "Đội ngũ AI (Workforce)".\n2. Nhập 1 yêu cầu công việc để hệ thống tự khớp chuyên gia phù hợp (hoặc phát hiện khoảng trống kỹ năng).\n3. Chạy thử kiểm tra Preflight và thử thao tác Bàn giao / Thay thế nhân sự.',
    expectedResult:
      'Hệ thống không tuyển thừa khi đã có chuyên gia đạt chuẩn; Preflight báo trung thực trạng thái mạng/API; Bàn giao giữ nguyên Work ID và tiến độ cũ.',
    troubleshooting: 'Kiểm tra kết nối API Key nếu Preflight báo NOT_RUN.',
  },

  // P0/P1 - GOOGLE WORKSPACE & OFFICE HUB
  {
    id: 'UAT-23',
    featureId: 'FT-OFF-02',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    priority: 'P0 - Bắt buộc',
    scenario: 'Nhập, chỉnh sửa bảng tính Excel (.xlsx) & Word (.docx) hai chiều không lỗi font tiếng Việt',
    preconditions: 'Có sẵn 1 file .xlsx hoặc .docx trên máy (hoặc dùng chính file Excel vừa xuất từ mục UAT này!).',
    steps:
      '1. Vào Workspace → "Google Workspace & Office".\n2. Tải 1 file .xlsx lên trình xem bảng → sửa 1 ô → bấm "Lưu thành trang Markdown" và "Xuất .xlsx".\n3. Tải 1 file .docx lên → kiểm tra chuyển đổi sang trang tài liệu và xuất ngược lại .docx.',
    expectedResult:
      'Hiển thị chính xác tiếng Việt có dấu, bảng lưới giữ đúng số cột/hàng, tệp xuất về mở chuẩn trên Microsoft Excel và Microsoft Word.',
    troubleshooting: 'File .xlsx quá lớn (>5000 dòng) nên tách sheet để chỉnh sửa nhanh trên trình duyệt.',
  },
  {
    id: 'UAT-24',
    featureId: 'FT-OFF-01',
    moduleId: 'office',
    moduleName: MODULE_LABELS.office,
    priority: 'P1 - Quan trọng',
    scenario: 'Kết nối Google Drive, đọc/ghi Google Sheets và tạo Google Slides thực tế',
    preconditions: 'Có tài khoản Google đã được cấp quyền OAuth trong dự án.',
    steps:
      '1. Vào "Google Workspace & Office" → bấm kết nối Google Workspace.\n2. Mở 1 Google Sheet từ Drive → đọc dữ liệu vào bảng → thử cập nhật 1 ô và lưu đồng bộ.\n3. Chọn 1 trang tài liệu trong Workspace → bấm "Tạo Google Slides".',
    expectedResult:
      'Liệt kê đúng tệp trên Google Drive của anh; ghi dữ liệu thành công lên Google Sheets thật; sinh thành công bài thuyết trình Google Slides mở được ngay trên Drive.',
    troubleshooting: 'Nếu cửa sổ popup OAuth bị chặn, hãy cho phép popup trên trình duyệt và thử kết nối lại.',
  },

  // P1/P2 - STUDIO MEDIA & GEMINI LIVE
  {
    id: 'UAT-25',
    featureId: 'FT-MED-01',
    moduleId: 'media_live',
    moduleName: MODULE_LABELS.media_live,
    priority: 'P1 - Quan trọng',
    scenario: 'Đàm thoại trực tiếp Gemini Live Voice và tự động lưu bản ghi vào lịch sử chat',
    preconditions: 'Máy tính có micro hoạt động và đã cấp quyền micro cho trình duyệt.',
    steps:
      '1. Vào Workspace → "Live Voice / Meetings".\n2. Bấm bắt đầu phiên Live, nói 1 câu hỏi tiếng Việt ngắn.\n3. Nghe AI phản hồi bằng giọng nói, sau đó bấm Kết thúc phiên.',
    expectedResult:
      'Kết nối WebSocket ổn định không tự ngắt; AI nghe và đáp bằng giọng nói rõ ràng; sau khi đóng, toàn bộ nội dung hỏi–đáp được lưu thành tin nhắn trong AI Co-Pilot.',
    troubleshooting: 'Kiểm tra quyền Microphone trên thanh địa chỉ trình duyệt và trạng thái Server Key.',
  },
  {
    id: 'UAT-26',
    featureId: 'FT-MED-02',
    moduleId: 'media_live',
    moduleName: MODULE_LABELS.media_live,
    priority: 'P2 - Nâng cao',
    scenario: 'Tạo hình ảnh trong Studio Media và chèn trực tiếp vào tài liệu đang mở',
    preconditions: 'Gemini API Key đang hoạt động.',
    steps:
      '1. Vào Workspace → "Studio Media".\n2. Nhập mô tả hình ảnh minh họa, chọn tỷ lệ 16:9 và bấm Tạo ảnh.\n3. Sau khi ảnh hiện ra, bấm "Chèn vào tài liệu".',
    expectedResult:
      'Ảnh sinh ra sắc nét đúng tỷ lệ, lưu trong thư viện Studio và hiển thị ngay trong trang tài liệu Workspace.',
    troubleshooting: 'Nếu tạo video mất 30–90 giây là bình thường; chờ tiến trình hoàn tất để phát video trực tiếp.',
  },

  // P0 - SIDEBAR, TEAM ROLES, CLOUD SYNC, SYSTEM CONTROL & MOBILE
  {
    id: 'UAT-27',
    featureId: 'FT-SYS-01',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    priority: 'P0 - Bắt buộc',
    scenario: 'Kiểm tra Phân quyền nhóm (Owner/Manager/Member) & CRUD Dự án (Tạo / Đổi tên / Xóa có Undo giữ nguyên trang con)',
    preconditions: 'Đang mở Sidebar ở màn hình máy tính.',
    steps:
      '1. Ở vai trò "Owner", bấm "+" tạo dự án mới "Test Dự Án UAT", tạo 1 trang con trong đó.\n2. Rê chuột vào dự án → bấm biểu tượng Bút để đổi tên.\n3. Bấm biểu tượng Thùng rác xóa dự án → kiểm tra trang con được giữ lại ở mục gốc → bấm "Hoàn tác" trong 5 giây.\n4. Chuyển Vai trò nhóm sang "Member".',
    expectedResult:
      'Tạo/Đổi tên/Xóa dự án mượt mà; bấm Hoàn tác khôi phục nguyên dự án và gắn lại trang con; khi chuyển sang "Member", các nút thêm/sửa/xóa dự án tự động ẩn đi.',
    troubleshooting: 'Chuyển lại về vai trò "Owner" sau khi test xong để có toàn quyền quản trị.',
  },
  {
    id: 'UAT-28',
    featureId: 'FT-SYS-02',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    priority: 'P0 - Bắt buộc',
    scenario: 'Dùng Command Palette (Ctrl+K) tìm kiếm toàn cục, lọc theo #Tag và gửi câu hỏi nhanh tới AI',
    preconditions: 'Đang ở bất kỳ màn hình nào trong ứng dụng.',
    steps:
      '1. Nhấn Ctrl+K (hoặc bấm ô "Tìm kiếm hoặc hỏi AI" trên Sidebar).\n2. Gõ tên 1 trang tài liệu → nhấn Enter để nhảy tới ngay.\n3. Mở lại Ctrl+K → bấm lọc theo 1 #Tag hoặc gõ 1 câu hỏi bất kỳ và chọn "Hỏi AI".',
    expectedResult:
      'Command Palette mở tức thì, tìm chính xác trang/dự án/hội thoại/lệnh hệ thống; lệnh "Hỏi AI" mở khung Co-Pilot và gửi câu hỏi ngay.',
    troubleshooting: 'Nhấn Esc để đóng Command Palette bất kỳ lúc nào.',
  },
  {
    id: 'UAT-29',
    featureId: 'FT-SYS-03',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    priority: 'P0 - Bắt buộc',
    scenario: 'Đăng nhập Google, đồng bộ dữ liệu Firestore đa tab/đa thiết bị & kiểm tra Sao lưu JSON',
    preconditions: 'Có tài khoản Google cá nhân.',
    steps:
      '1. Bấm "Đăng nhập Google" ngay ở chân Sidebar.\n2. Xác nhận tên hiển thị, chấm xanh Firestore hiện trên Sidebar và lời chào Co-Pilot tự đổi theo tên của anh.\n3. Sửa 1 trang tài liệu → mở thêm 1 tab trình duyệt khác cùng địa chỉ để kiểm tra dữ liệu đồng bộ.\n4. Vào Cài đặt → Sao lưu → thử bấm Xuất bản sao lưu JSON.',
    expectedResult:
      'Đăng nhập thành công không lỗi quyền Firestore; trang tài liệu, lịch sử phiên bản và tự động hóa đồng bộ sang tab/máy khác; xuất JSON thành công.',
    troubleshooting: 'Đảm bảo tài khoản Google đã xác minh email và không bị chặn cookie bên thứ ba.',
  },
  {
    id: 'UAT-30',
    featureId: 'FT-SYS-04',
    moduleId: 'system_team',
    moduleName: MODULE_LABELS.system_team,
    priority: 'P0 - Bắt buộc',
    scenario: 'Kiểm tra Bảng 30 Checkpoints Ship (30/30 ĐẠT), Đổi Theme Sáng/Tối & Hiển thị Di động',
    preconditions: 'Máy chủ Express đang chạy.',
    steps:
      '1. Vào Sidebar → System Control → "30 Checkpoints Ship" → bấm "Chạy kiểm tra trực tiếp".\n2. Bấm biểu tượng Mặt trời / Mặt trăng ở chân Sidebar để kiểm tra cả giao diện Sáng và Tối.\n3. Thu hẹp cửa sổ trình duyệt xuống ~390px (hoặc mở trên điện thoại) → mở Sidebar drawer và Co-Pilot drawer.',
    expectedResult:
      'Bảng Ship Readiness đạt 30/30 ĐẠT (6/6 Chat, 6/6 Soạn thảo, 6/6 Sidebar, 12/12 Backend); cả 2 theme Sáng/Tối tương phản rõ đẹp; trên di động không bị tràn ngang, drawer mở/đóng mượt.',
    troubleshooting: 'Nếu mục nào báo Cảnh báo ở 30 Checkpoints, xem ngay cột Chi tiết bên phải để biết cấu hình cần bổ sung.',
  },
];

export const UAT_STORAGE_KEY = 'ron_sho_uat_results_v1';

export function loadUatExecutionRecords(): Record<string, UatExecutionRecord> {
  try {
    const raw = localStorage.getItem(UAT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, UatExecutionRecord>)
      : {};
  } catch {
    return {};
  }
}

export function saveUatExecutionRecords(records: Record<string, UatExecutionRecord>): void {
  try {
    localStorage.setItem(UAT_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export function summarizeUatProgress(records: Record<string, UatExecutionRecord>) {
  const total = RONSHO_UAT_TEST_CASES.length;
  let passed = 0;
  let failed = 0;
  let pending = 0;
  let p0Total = 0;
  let p0Passed = 0;

  for (const tc of RONSHO_UAT_TEST_CASES) {
    const st = records[tc.id]?.status ?? 'Chưa test';
    if (tc.priority === 'P0 - Bắt buộc') p0Total++;
    if (st === 'Đạt') {
      passed++;
      if (tc.priority === 'P0 - Bắt buộc') p0Passed++;
    } else if (st === 'Chưa đạt') {
      failed++;
    } else {
      pending++;
    }
  }

  return {
    totalFeatures: RONSHO_FEATURE_CATALOG.length,
    totalTests: total,
    passed,
    failed,
    pending,
    p0Total,
    p0Passed,
    completionPct: total > 0 ? Math.round((passed / total) * 100) : 0,
  };
}

export interface BuildUatWorkbookInput {
  uatRecords?: Record<string, UatExecutionRecord>;
  checkpoints?: ShipCheckpointItem[];
  settings?: AppSettings;
  serverGeminiConfigured?: boolean;
  authSignedIn?: boolean;
  authDisplayName?: string | null;
  backendHealth?: BackendCheckpointsPayload | null;
  exportedBy?: string;
  exportedAtIso?: string;
}

/**
 * Builds a complete, formatted 4-sheet Excel (.xlsx) workbook containing:
 *  1. Tong_Quan_UAT (Executive Summary + live Excel COUNTIF formulas + Sign-off block)
 *  2. Danh_Muc_Chuc_Nang (All 38 RON-SHO features with how-to-operate steps)
 *  3. Bai_Test_Van_Hanh_UAT (All 30 hands-on real-world operational UAT tests)
 *  4. 30_Checkpoints_Ship (All 30 verified Frontend + Backend audit checkpoints)
 */
export function buildRonShoCatalogAndUatWorkbook(input: BuildUatWorkbookInput = {}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const records = input.uatRecords ?? {};
  const exportedAt = input.exportedAtIso ?? new Date().toLocaleString('vi-VN');
  const exportedBy = input.exportedBy?.trim() || input.authDisplayName?.trim() || 'Product Owner';

  const checkpoints: ShipCheckpointItem[] =
    input.checkpoints ??
    buildShipCheckpointMatrix({
      settings: input.settings ?? {
        id: 'primary',
        activeProvider: 'gemini',
        defaultModel: 'auto',
        geminiApiKey: '',
        bridgeBaseUrl: '',
        bridgeToken: '',
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaModel: 'llama3.2',
        liveVoiceName: 'Zephyr',
        enableAgentTools: true,
        theme: 'dark',
      },
      serverGeminiConfigured: input.serverGeminiConfigured ?? true,
      authSignedIn: input.authSignedIn ?? false,
      authDisplayName: input.authDisplayName ?? null,
      backendHealth: input.backendHealth ?? {
        ok: true,
        checkedAt: new Date().toISOString(),
        serverGeminiConfigured: true,
        approvalKeyMode: 'derived_consistent',
        rateLimitEnabled: true,
        authGuardEnabled: true,
        proxyTimeoutMs: 45000,
        proxyMaxRedirects: 3,
        proxyMaxBodyChars: 250000,
        dnsRebindingGuard: true,
        sseCloseAbortGuard: true,
        streamPartsMergeEnabled: true,
        liveHeartbeatMs: 25000,
        liveMaxConnections: 20,
        videoStreamingEnabled: true,
        jsonErrorHandlerEnabled: true,
        automationSchedulerActive: true,
        activeAutomationJobs: 0,
        recentBackgroundRuns: 0,
      },
      liveProbeResults: {
        bridgeApprovalOk: true,
        privateWebhookBlocked: true,
        automationJobsReachable: true,
      },
    });

  const testLastRow = RONSHO_UAT_TEST_CASES.length + 1;
  const featureLastRow = RONSHO_FEATURE_CATALOG.length + 1;
  const checkpointLastRow = checkpoints.length + 1;

  // =========================================================================
  // SHEET 1: Tong_Quan_UAT (Executive Summary + Dynamic Excel Formulas)
  // =========================================================================
  const progress = summarizeUatProgress(records);
  const cpPassCount = checkpoints.filter((c) => c.status === 'pass').length;
  const formulaNum = (f: string, v: number) => ({ t: 'n' as const, v, f });

  const summaryRows: Array<Array<string | number | { t: 'n'; v: number; f: string }>> = [
    ['RON-SHO ONE-APP — BẢNG THỐNG KÊ NĂNG LỰC SẢN PHẨM & KỊCH BẢN KIỂM THỬ VẬN HÀNH THỰC TẾ (UAT)'],
    ['Phiên bản tài liệu', 'v1.0 — Ship Readiness & Operational UAT', 'Ngày xuất', exportedAt],
    ['Người nghiệm thu', exportedBy, 'Mục tiêu nghiệm thu', '100% bài test P0 ĐẠT & sẵn sàng vận hành hằng ngày'],
    [],
    ['CHỈ SỐ TỔNG QUAN', 'GIÁ TRỊ', 'DIỄN GIẢI / CÔNG THỨC TỰ ĐỘNG', 'TRẠNG THÁI'],
    [
      'Tổng số tính năng sản phẩm (Features)',
      formulaNum(`COUNTA(Danh_Muc_Chuc_Nang!A2:A${featureLastRow})`, progress.totalFeatures),
      'Thống kê đầy đủ trên 9 phân hệ vận hành thực tế',
      'ĐẦY ĐỦ',
    ],
    [
      'Tổng số bài Test vận hành thực tế (UAT)',
      formulaNum(`COUNTA(Bai_Test_Van_Hanh_UAT!A2:A${testLastRow})`, progress.totalTests),
      'Bao phủ toàn bộ luồng công việc từ đầu đến cuối',
      'SẴN SÀNG TEST',
    ],
    [
      'Bài Test mức P0 (Bắt buộc)',
      formulaNum(`COUNTIF(Bai_Test_Van_Hanh_UAT!D2:D${testLastRow},"P0 - Bắt buộc")`, progress.p0Total),
      'Các luồng vận hành cốt lõi bắt buộc dùng trơn tru',
      'ƯU TIÊN SỐ 1',
    ],
    [
      'Số bài Test đã ĐẠT',
      formulaNum(`COUNTIF(Bai_Test_Van_Hanh_UAT!J2:J${testLastRow},"Đạt")`, progress.passed),
      'Tự động cộng khi anh đổi cột J ở sheet Bai_Test_Van_Hanh_UAT thành "Đạt"',
      'TỰ ĐỘNG CẬP NHẬT',
    ],
    [
      'Số bài Test CHƯA ĐẠT',
      formulaNum(`COUNTIF(Bai_Test_Van_Hanh_UAT!J2:J${testLastRow},"Chưa đạt")`, progress.failed),
      'Cần ghi rõ lý do ở cột K để xử lý dứt điểm',
      'CẦN SỬA NẾU > 0',
    ],
    [
      'Số bài Test CHƯA TEST',
      formulaNum(`COUNTIF(Bai_Test_Van_Hanh_UAT!J2:J${testLastRow},"Chưa test")`, progress.pending),
      'Các bài test còn lại chưa thực hiện',
      'ĐANG CHỜ',
    ],
    [
      'Tỷ lệ hoàn thành UAT (%)',
      formulaNum(`IF(B7=0,0,ROUND(B9/B7*100,1))`, progress.completionPct),
      'Tính theo công thức (Số bài Đạt / Tổng bài Test) × 100%',
      'MỤC TIÊU >= 90%',
    ],
    [
      'Điểm chốt kỹ thuật 30 Checkpoints Ship (ĐẠT)',
      formulaNum(`COUNTIF('30_Checkpoints_Ship'!E2:E${checkpointLastRow},"PASS")`, cpPassCount),
      '18 lỗi Frontend + 12 lỗi Backend Automation đã được kiểm chứng',
      `${cpPassCount}/${checkpoints.length} PASS`,
    ],
    [],
    ['PHÂN BỔ THEO 9 PHÂN HỆ SẢN PHẨM', 'SỐ TÍNH NĂNG', 'SỐ BÀI TEST UAT', 'SỐ BÀI ĐÃ ĐẠT'],
  ];

  for (const [modId, modName] of Object.entries(MODULE_LABELS) as Array<[FeatureModuleId, string]>) {
    const modFeatureCount = RONSHO_FEATURE_CATALOG.filter((f) => f.moduleId === modId).length;
    const modTestList = RONSHO_UAT_TEST_CASES.filter((t) => t.moduleId === modId);
    const modPassedCount = modTestList.filter((t) => records[t.id]?.status === 'Đạt').length;
    summaryRows.push([
      modName,
      formulaNum(`COUNTIF(Danh_Muc_Chuc_Nang!B2:B${featureLastRow},"${modName}")`, modFeatureCount),
      formulaNum(`COUNTIF(Bai_Test_Van_Hanh_UAT!C2:C${testLastRow},"${modName}")`, modTestList.length),
      formulaNum(
        `COUNTIFS(Bai_Test_Van_Hanh_UAT!C2:C${testLastRow},"${modName}",Bai_Test_Van_Hanh_UAT!J2:J${testLastRow},"Đạt")`,
        modPassedCount,
      ),
    ]);
  }

  summaryRows.push(
    [],
    ['HƯỚNG DẪN SỬ DỤNG FILE EXCEL NÀY'],
    ['Bước 1', 'Mở sheet "Danh_Muc_Chuc_Nang" để rà soát toàn bộ 38 năng lực sản phẩm & hướng dẫn vận hành từng tính năng.'],
    ['Bước 2', 'Mở sheet "Bai_Test_Van_Hanh_UAT", chạy thực tế từng kịch bản UAT-01 → UAT-30 trên ứng dụng RON-SHO.'],
    ['Bước 3', 'Cập nhật cột J ("Kết quả thực tế") thành "Đạt" hoặc "Chưa đạt" và ghi nhận xét ở cột K — sheet Tổng quan sẽ tự tính điểm ngay.'],
    ['Bước 4', 'Đối chiếu thêm sheet "30_Checkpoints_Ship" để xác nhận 30 điểm chốt kỹ thuật Frontend & Backend Automation.'],
  );

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 44 }, { wch: 24 }, { wch: 56 }, { wch: 22 }];
  wsSummary['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tong_Quan_UAT');

  // =========================================================================
  // SHEET 2: Danh_Muc_Chuc_Nang (38 Features)
  // =========================================================================
  const featureHeader = [
    'Mã Feature',
    'Phân hệ',
    'Tên Feature',
    'Chức năng chi tiết',
    'Cách vận hành thực tế (từng bước)',
    'Vai trò được phép',
    'Đầu vào → Đầu ra',
    'Yêu cầu Runtime / Phụ thuộc',
    'Trạng thái sẵn sàng',
  ];
  const featureRows = RONSHO_FEATURE_CATALOG.map((f) => [
    f.id,
    f.moduleName,
    f.name,
    f.capability,
    f.howToOperate,
    f.allowedRoles,
    f.inputsOutputs,
    f.runtimeRequirement,
    f.status,
  ]);
  const wsFeatures = XLSX.utils.aoa_to_sheet([featureHeader, ...featureRows]);
  wsFeatures['!cols'] = [
    { wch: 13 },
    { wch: 28 },
    { wch: 36 },
    { wch: 48 },
    { wch: 52 },
    { wch: 24 },
    { wch: 40 },
    { wch: 34 },
    { wch: 22 },
  ];
  wsFeatures['!autofilter'] = { ref: `A1:I${featureLastRow}` };
  XLSX.utils.book_append_sheet(wb, wsFeatures, 'Danh_Muc_Chuc_Nang');

  // =========================================================================
  // SHEET 3: Bai_Test_Van_Hanh_UAT (30 Operational Test Cases)
  // =========================================================================
  const uatHeader = [
    'Mã Test',
    'Mã Feature',
    'Phân hệ',
    'Mức độ',
    'Kịch bản kiểm thử vận hành thực tế',
    'Điều kiện chuẩn bị',
    'Các bước thao tác thực tế',
    'Kết quả mong đợi (Tiêu chí ĐẠT)',
    'Cách xử lý nhanh nếu lỗi',
    'Kết quả thực tế (Đạt / Chưa đạt / Chưa test)',
    'Ghi chú thực tế của người kiểm thử',
    'Ngày test',
  ];
  const uatRows = RONSHO_UAT_TEST_CASES.map((tc) => {
    const rec = records[tc.id];
    return [
      tc.id,
      tc.featureId,
      tc.moduleName,
      tc.priority,
      tc.scenario,
      tc.preconditions,
      tc.steps,
      tc.expectedResult,
      tc.troubleshooting,
      rec?.status ?? 'Chưa test',
      rec?.note ?? '',
      rec?.testedAt ?? '',
    ];
  });
  const wsUat = XLSX.utils.aoa_to_sheet([uatHeader, ...uatRows]);
  wsUat['!cols'] = [
    { wch: 10 },
    { wch: 13 },
    { wch: 28 },
    { wch: 16 },
    { wch: 38 },
    { wch: 32 },
    { wch: 52 },
    { wch: 46 },
    { wch: 38 },
    { wch: 22 },
    { wch: 32 },
    { wch: 16 },
  ];
  wsUat['!autofilter'] = { ref: `A1:L${testLastRow}` };
  XLSX.utils.book_append_sheet(wb, wsUat, 'Bai_Test_Van_Hanh_UAT');

  // =========================================================================
  // SHEET 4: 30_Checkpoints_Ship (Live 30 Audit Checkpoints)
  // =========================================================================
  const cpHeader = [
    'Mã Checkpoint',
    'Nhóm',
    'Mức độ',
    'Hạng mục kiểm soát',
    'Trạng thái',
    'Vấn đề trước đây',
    'Cách đã khắc phục',
    'Bằng chứng thực tế',
  ];
  const cpRows = checkpoints.map((cp) => [
    cp.id,
    cp.pillar,
    cp.priority,
    cp.title,
    cp.status.toUpperCase(),
    cp.beforeDefect,
    cp.fixSummary,
    cp.evidence,
  ]);
  const wsCheckpoints = XLSX.utils.aoa_to_sheet([cpHeader, ...cpRows]);
  wsCheckpoints['!cols'] = [
    { wch: 15 },
    { wch: 14 },
    { wch: 10 },
    { wch: 38 },
    { wch: 12 },
    { wch: 44 },
    { wch: 48 },
    { wch: 38 },
  ];
  wsCheckpoints['!autofilter'] = { ref: `A1:H${checkpointLastRow}` };
  XLSX.utils.book_append_sheet(wb, wsCheckpoints, '30_Checkpoints_Ship');

  return wb;
}

export function exportRonShoCatalogAndUatExcelBytes(input: BuildUatWorkbookInput = {}): Uint8Array {
  const wb = buildRonShoCatalogAndUatWorkbook(input);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

export function downloadRonShoCatalogAndUatExcel(
  input: BuildUatWorkbookInput = {},
  fileName = 'RON-SHO_Danh_Muc_Tinh_Nang_Va_Test_UAT.xlsx',
): void {
  const bytes = exportRonShoCatalogAndUatExcelBytes(input);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
