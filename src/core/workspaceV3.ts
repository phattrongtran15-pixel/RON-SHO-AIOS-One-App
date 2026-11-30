import type {
  AiExperienceMode,
  AppSettings,
  ArtifactItem,
  Attachment,
  AuditLog,
  CapabilityCandidate,
  ContextBlock,
  ExecutionVerificationState,
  MissionExecutionReceipt,
  MissionRecord,
  MissionStageRecord,
  PipelineRun,
  Session,
  SkillGroupId,
  SlashCommand,
  SourceDoc,
  WorkspacePage,
} from './types';

/* -------------------------------------------------------------------------- */
/* 1. DocumentCanvas Breadcrumb History & Reading Scroll Progress             */
/* -------------------------------------------------------------------------- */

export function pushPageHistory(
  history: string[],
  leavingPageId: string | null,
  enteringPageId: string | null,
  maxLen = 20,
): string[] {
  if (!leavingPageId || leavingPageId === enteringPageId) return history;
  const filtered = history.filter((id) => id !== leavingPageId);
  const next = [...filtered, leavingPageId];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}

export function getPreviousValidPageId(
  history: string[],
  currentPageId: string | null,
  validPageIds: Set<string>,
): string | null {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const candidate = history[i];
    if (candidate !== currentPageId && validPageIds.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function popPreviousValidPage(
  history: string[],
  currentPageId: string | null,
  validPageIds: Set<string>,
): { targetPageId: string | null; nextHistory: string[] } {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const candidate = history[i];
    if (candidate !== currentPageId && validPageIds.has(candidate)) {
      return {
        targetPageId: candidate,
        nextHistory: history.slice(0, i),
      };
    }
  }
  return { targetPageId: null, nextHistory: [] };
}

export function computeScrollProgressPct(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const maxScroll = scrollHeight - clientHeight;
  if (maxScroll <= 1 || !Number.isFinite(maxScroll)) return 0;
  const raw = (Math.max(0, scrollTop) / maxScroll) * 100;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export interface ReadingScrollMetrics {
  windowScrollY: number;
  bodyScrollHeight: number;
  windowInnerHeight: number;
  containerScrollTop?: number;
  containerScrollHeight?: number;
  containerClientHeight?: number;
}

/**
 * Computes document reading percentage (0–100) using window.scrollY and
 * document.body.scrollHeight when the document scrolls on the window,
 * and seamlessly uses the DocumentCanvas scroll container when nested in
 * a fixed-viewport workspace shell.
 */
export function computeDocumentReadingProgress(metrics: ReadingScrollMetrics): number {
  const containerScrollable =
    metrics.containerScrollHeight != null &&
    metrics.containerClientHeight != null &&
    metrics.containerScrollHeight - metrics.containerClientHeight > 1;
  const windowScrollable = metrics.bodyScrollHeight - metrics.windowInnerHeight > 1;

  if (windowScrollable && (metrics.windowScrollY > 0 || !containerScrollable)) {
    return computeScrollProgressPct(
      metrics.windowScrollY,
      metrics.bodyScrollHeight,
      metrics.windowInnerHeight,
    );
  }

  if (containerScrollable) {
    return computeScrollProgressPct(
      metrics.containerScrollTop ?? 0,
      metrics.containerScrollHeight ?? 0,
      metrics.containerClientHeight ?? 0,
    );
  }

  return 0;
}

/* -------------------------------------------------------------------------- */
/* 2. Seven AI Experience Modes (Smallest Effective Workflow)                 */
/* -------------------------------------------------------------------------- */

export interface AiExperienceModeSpec {
  id: AiExperienceMode;
  code: string;
  label: string;
  shortHint: string;
  workflowDepth: 'minimal' | 'grounded' | 'authoring' | 'controlled' | 'mission';
  systemDirective: string;
}

export const AI_EXPERIENCE_MODES: AiExperienceModeSpec[] = [
  {
    id: 'auto',
    code: 'AUTO',
    label: 'Tự động thông minh',
    shortHint: 'Tự chọn quy trình nhỏ nhất đủ hiệu quả dựa trên ngữ cảnh, tài liệu và công cụ khả dụng',
    workflowDepth: 'minimal',
    systemDirective:
      'Chế độ AUTO: Tự động chọn quy trình tối thiểu đủ hiệu quả theo nhu cầu thực tế. Câu hỏi ngắn trả lời thẳng; có nguồn/tìm kiếm thì đối chiếu trích dẫn; cần chỉnh tài liệu/tạo sản phẩm thì tạo đầu ra rõ ràng; tác vụ ngoài luôn chờ phê duyệt con người. Không bịa bằng chứng.',
  },
  {
    id: 'ask',
    code: 'ASK',
    label: 'Hỏi nhanh',
    shortHint: 'Trả lời trực tiếp, súc tích, không mở quy trình thừa',
    workflowDepth: 'minimal',
    systemDirective:
      'Chế độ ASK: Trả lời trực tiếp, súc tích, rõ ràng. Không tạo kế hoạch nhiệm vụ phức tạp khi người dùng chỉ hỏi thông tin nhanh.',
  },
  {
    id: 'research',
    code: 'RESEARCH',
    label: 'Nghiên cứu',
    shortHint: 'Đối chiếu nguồn, trích dẫn xác thực & nêu rõ độ bất định',
    workflowDepth: 'grounded',
    systemDirective:
      'Chế độ RESEARCH: Ưu tiên trích dẫn từ nguồn tài liệu Notebook hoặc Tìm kiếm Web. Tách bạch rõ dữ kiện đã kiểm chứng, nguồn trích dẫn và phần chưa chắc chắn (UNKNOWN). Không bịa nguồn.',
  },
  {
    id: 'create',
    code: 'CREATE',
    label: 'Sáng tạo',
    shortHint: 'Soạn thảo tài liệu, sơ đồ, bảng biểu và tạo Artifact hoàn chỉnh',
    workflowDepth: 'authoring',
    systemDirective:
      'Chế độ CREATE: Tạo đầu ra hoàn chỉnh (tài liệu Markdown, bảng, sơ đồ Mermaid, mã nguồn hoặc bản mẫu HTML). Khi chỉnh sửa trang đang mở, dùng các công cụ tài liệu phù hợp.',
  },
  {
    id: 'execute',
    code: 'EXECUTE',
    label: 'Thực thi',
    shortHint: 'Thực hiện tác vụ nhiều bước qua công cụ thật có kiểm soát quyền',
    workflowDepth: 'controlled',
    systemDirective:
      'Chế độ EXECUTE: Lập các bước thực thi tối thiểu hiệu quả, chỉ gọi công cụ thật đang khả dụng. Mọi lệnh ra hệ thống bên ngoài (Bridge PC / Webhook) bắt buộc chờ người dùng phê duyệt. Không bao giờ báo thành công nếu công cụ lỗi hoặc bị từ chối.',
  },
  {
    id: 'review',
    code: 'REVIEW',
    label: 'Kiểm định',
    shortHint: 'Soi lỗi, đối chiếu kỳ vọng vs thực tế và đề xuất cải thiện',
    workflowDepth: 'grounded',
    systemDirective:
      'Chế độ REVIEW: Kiểm tra kỹ nội dung/sản phẩm hiện tại, lập danh sách lỗi theo mức độ nghiêm trọng (Cao/Trung bình/Thấp), đối chiếu Kết quả kỳ vọng vs Thực tế, và đề xuất sửa cụ thể.',
  },
  {
    id: 'agent',
    code: 'AGENT',
    label: 'Agent & Pipeline',
    shortHint: 'Gọi quy trình Pipeline / Trigger hiện có khi runtime sẵn sàng',
    workflowDepth: 'controlled',
    systemDirective:
      'Chế độ AGENT: Ưu tiên tái sử dụng Pipeline tự động hóa, Trigger HTTP hoặc Bridge PC đã cấu hình. Nếu runtime chưa kết nối, nêu rõ giới hạn thực tế và hướng dẫn cấu hình thay vì giả lập.',
  },
  {
    id: 'ron',
    code: 'R.O.N',
    label: 'R.O.N Mission',
    shortHint: 'Điều phối nhiệm vụ chuẩn Work ID, kế hoạch, bằng chứng & bàn giao',
    workflowDepth: 'mission',
    systemDirective:
      'Chế độ R.O.N MODE: Làm việc theo chuỗi DEMAND → CONTEXT → CAPABILITY → PLAN → EXECUTION → VERIFICATION → HANDOFF. Tách biệt rạch ròi Thực thi (DONE), Kiểm chứng (VERIFIED) và Chấp nhận bởi con người (ACCEPTED). Trạng thái thiếu bằng chứng luôn là UNKNOWN.',
  },
];

export function getExperienceModeSpec(mode?: AiExperienceMode | null): AiExperienceModeSpec {
  return AI_EXPERIENCE_MODES.find((m) => m.id === mode) ?? AI_EXPERIENCE_MODES[0];
}

/* -------------------------------------------------------------------------- */
/* 3. Seven RON-SHO E2E A2A Capability Groups & Skill Catalog                 */
/* -------------------------------------------------------------------------- */

export interface CapabilityGroupSpec {
  id: SkillGroupId;
  code: string;
  name: string;
  summary: string;
}

export const CAPABILITY_GROUPS: CapabilityGroupSpec[] = [
  {
    id: '01',
    code: '01',
    name: 'Mission E2E',
    summary: 'Khởi tạo Work ID, phân rã nhu cầu, điều phối kế hoạch và cổng duyệt của con người',
  },
  {
    id: '02',
    code: '02',
    name: 'Research & Reuse',
    summary: 'Tra cứu nguồn Notebook/Web, rà soát tài sản sẵn có trước khi tạo mới',
  },
  {
    id: '03',
    code: '03',
    name: 'Product Intelligence',
    summary: 'Phân tích yêu cầu sản phẩm, kiến trúc UX, ưu tiên tác động và tài liệu đặc tả',
  },
  {
    id: '04',
    code: '04',
    name: 'Build & Execution',
    summary: 'Chỉnh sửa tài liệu trực tiếp, tạo Artifact mã/HTML/sơ đồ và thực thi công cụ được cấp quyền',
  },
  {
    id: '05',
    code: '05',
    name: 'QA & Diagnostics',
    summary: 'Phản biện GP-07, đối chiếu kỳ vọng/thực tế, soi lỗi và chẩn đoán sự cố',
  },
  {
    id: '06',
    code: '06',
    name: 'Benchmark & Learning',
    summary: 'Đánh giá tiến độ tài liệu, so sánh phiên bản và đúc kết thành mẫu/lệnh tái sử dụng',
  },
  {
    id: '07',
    code: '07',
    name: 'Handoff & Continuity',
    summary: 'Đóng gói biên bản bàn giao, lưu mốc checkpoint và khôi phục ngữ cảnh xuyên phiên',
  },
];

export interface SkillDefinition {
  id: string;
  groupId: SkillGroupId;
  name: string;
  purpose: string;
  demandAndTrigger: string;
  expectedOutput: string;
  requiredInputs: string[];
  expertMethodology: string;
  toolsAndRuntime: string[];
  runtimeRequirement: 'local_only' | 'ai_provider' | 'web_or_notebook' | 'external_bridge';
  compatibility: string;
  permissions: string;
  limitations: string;
  version: string;
  keywords: string[];
  dependsOn: string[];
  promptDirective: string;
}

export const SKILL_CATALOG: SkillDefinition[] = [
  {
    id: 'skill_mission_orchestrator',
    groupId: '01',
    name: 'Điều phối Nhiệm vụ E2E',
    purpose: 'Biến yêu cầu phức tạp thành Work ID, kế hoạch từng bước và các điểm kiểm soát rõ ràng.',
    demandAndTrigger: 'Khi công việc có nhiều bước phụ thuộc, nhiều đầu ra hoặc cần bàn giao chính thức.',
    expectedOutput: 'Kế hoạch nhiệm vụ theo giai đoạn kèm tiêu chí nghiệm thu và ranh giới thẩm quyền.',
    requiredInputs: ['Mục tiêu cốt lõi', 'Ngữ cảnh trang hoặc dự án hiện tại'],
    expertMethodology: 'Chọn quy trình nhỏ nhất đủ hiệu quả; tách bạch Thực thi → Kiểm chứng → Phê duyệt.',
    toolsAndRuntime: ['Trình quản lý Mission (IndexedDB)', 'Gemini / Ollama / Bridge Chat'],
    runtimeRequirement: 'ai_provider',
    compatibility: 'RON-SHO Workspace v0.3 (Web SPA + Local IndexedDB)',
    permissions: 'Tạo & cập nhật Mission cục bộ; không tự thực thi lệnh ngoài',
    limitations: 'Không tự chạy tác vụ nền ngoài trình duyệt khi tab đã đóng.',
    version: '0.3.0',
    keywords: ['nhiem vu', 'mission', 'ke hoach', 'lo trinh', 'work id', 'dieu phoi', 'roadmap', 'e2e'],
    dependsOn: [],
    promptDirective:
      'Áp dụng kỹ năng [01 · Điều phối Nhiệm vụ E2E]: xác định mục tiêu, phạm vi, các giai đoạn thực thi tối thiểu, tiêu chí kiểm chứng và rủi ro cần con người duyệt.',
  },
  {
    id: 'skill_grounded_research',
    groupId: '02',
    name: 'Tra cứu và Tái sử dụng Nguồn',
    purpose: 'Tìm kiếm thông tin có dẫn chứng từ Notebook cục bộ, tài liệu đã có và Google Search.',
    demandAndTrigger: 'Khi cần kiểm chứng số liệu, tổng hợp tài liệu tham khảo hoặc so sánh phương án.',
    expectedOutput: 'Bản tổng hợp có trích dẫn nguồn, tách rõ dữ kiện xác thực và điểm còn UNKNOWN.',
    requiredInputs: ['Câu hỏi nghiên cứu', 'Nguồn Notebook bật hoặc công tắc Tìm kiếm Web'],
    expertMethodology: 'Kiểm tra tài sản sẵn có trong workspace trước; chỉ bổ sung tìm kiếm Web khi được bật.',
    toolsAndRuntime: ['Notebook Sources (IndexedDB)', 'Google Search Grounding (Gemini 4)'],
    runtimeRequirement: 'web_or_notebook',
    compatibility: 'Gemini Cloud (Search Grounding) & Local Notebook (mọi nhà cung cấp)',
    permissions: 'Đọc nguồn đã bật trong dự án hiện tại; Tìm kiếm Web chỉ chạy khi bật',
    limitations: 'Không truy cập kho nội bộ ngoài danh sách nguồn đã tải lên hoặc Google Search công khai.',
    version: '0.3.0',
    keywords: ['nghien cuu', 'research', 'nguon', 'trich dan', 'tim kiem', 'web', 'so sanh', 'tai lieu', 'notebook'],
    dependsOn: [],
    promptDirective:
      'Áp dụng kỹ năng [02 · Tra cứu & Tái sử dụng Nguồn]: ưu tiên rà soát nguồn đã có trong Workspace/Notebook trước, gắn dẫn chứng rõ ràng và đánh dấu UNKNOWN nếu thiếu dữ kiện.',
  },
  {
    id: 'skill_product_spec',
    groupId: '03',
    name: 'Phân tích Sản phẩm và Đặc tả',
    purpose: 'Chuyển hóa ý tưởng mơ hồ thành đặc tả sản phẩm, luồng người dùng và tiêu chí chấp nhận.',
    demandAndTrigger: 'Khi thiết kế tính năng mới, rà soát trải nghiệm người dùng hoặc viết PRD.',
    expectedOutput: 'Tài liệu đặc tả gồm bối cảnh, hành trình người dùng, ưu tiên P0/P1/P2 và chỉ số kiểm thử.',
    requiredInputs: ['Mô tả bài toán hoặc trang tài liệu hiện tại'],
    expertMethodology: 'Tiết lộ lũy tiến (Progressive Disclosure); ưu tiên giá trị thực thi trước chi tiết trang trí.',
    toolsAndRuntime: ['Document Canvas', 'Công cụ biên tập tài liệu AI'],
    runtimeRequirement: 'ai_provider',
    compatibility: 'Hoạt động đầy đủ trong Document Canvas & Artifact Canvas',
    permissions: 'Đọc trang hiện tại; đề xuất hoặc chèn khối AI có đánh dấu phân biệt',
    limitations: 'Không tự kết nối trực tiếp Figma/Jira nếu chưa cấu hình tích hợp.',
    version: '0.3.0',
    keywords: ['san pham', 'product', 'ux', 'thiet ke', 'prd', 'dac ta', 'tinh nang', 'hanh trinh', 'journey'],
    dependsOn: ['skill_grounded_research'],
    promptDirective:
      'Áp dụng kỹ năng [03 · Phân tích Sản phẩm & Đặc tả]: cấu trúc rõ mục tiêu người dùng, hành trình sử dụng, thứ tự ưu tiên P0/P1/P2 và tiêu chí kiểm chứng.',
  },
  {
    id: 'skill_artifact_builder',
    groupId: '04',
    name: 'Biên tập Tài liệu và Tạo Artifact',
    purpose: 'Tạo, chỉnh sửa tài liệu Markdown, bảng dữ liệu, sơ đồ Mermaid và Artifact mã nguồn có phiên bản.',
    demandAndTrigger: 'Khi cần tạo đầu ra sử dụng được ngay (báo cáo, sơ đồ, HTML preview, code).',
    expectedOutput: 'Nội dung được chèn trực tiếp vào trang hoặc Artifact Canvas kèm lịch sử phiên bản.',
    requiredInputs: ['Yêu cầu đầu ra cụ thể', 'Trang đích hoặc Artifact hiện tại'],
    expertMethodology: 'Tự động lưu mốc phiên bản trước khi thay đổi lớn; đánh dấu rõ phần do AI tạo để con người duyệt.',
    toolsAndRuntime: [
      'update_document_title',
      'append_document_section',
      'patch_document_section',
      'insert_diagram_block',
      'Artifact Canvas',
    ],
    runtimeRequirement: 'ai_provider',
    compatibility: 'Gemini Cloud & Browser BYOK (Function Calling tài liệu cục bộ)',
    permissions: 'Ghi vào trang cục bộ (có hoàn tác Undo 5s & lịch sử phiên bản)',
    limitations: 'Lệnh hệ thống ngoài (Bridge PC / Webhook) tách riêng và luôn cần duyệt tay.',
    version: '0.3.0',
    keywords: ['viet', 'tao', 'soan', 'so do', 'mermaid', 'bang', 'code', 'html', 'artifact', 'chinh sua', 'build'],
    dependsOn: [],
    promptDirective:
      'Áp dụng kỹ năng [04 · Biên tập Tài liệu & Tạo Artifact]: tạo đầu ra có cấu trúc hoàn chỉnh, sẵn sàng đưa vào Document Canvas hoặc Artifact Canvas với phiên bản rõ ràng.',
  },
  {
    id: 'skill_qa_gp07',
    groupId: '05',
    name: 'Kiểm định QA và Phản biện GP-07',
    purpose: 'Soi giả định ẩn, lỗ hổng logic, rủi ro P0 và đối chiếu kỳ vọng với thực tế.',
    demandAndTrigger: 'Trước khi chốt quyết định quan trọng, phát hành sản phẩm hoặc nghiệm thu tài liệu.',
    expectedOutput: 'Báo cáo lỗi phân mức Cao/Trung bình/Thấp, bằng chứng cụ thể và phương án khắc phục.',
    requiredInputs: ['Tài liệu, kế hoạch hoặc kết quả cần kiểm định'],
    expertMethodology: '4 trụ cột GP-07: Giả định ẩn → Điểm đứt gãy → Kịch bản xấu nhất → Biện pháp chặn thực dụng.',
    toolsAndRuntime: ['Document Analytics', 'AI Review Prompting'],
    runtimeRequirement: 'ai_provider',
    compatibility: 'Mọi mô hình AI đã cấu hình',
    permissions: 'Chỉ đọc và đề xuất phản biện; không tự ý xóa dữ liệu gốc',
    limitations: 'Không thay thế kiểm thử chạy thật trên máy đích nếu không có chứng cứ runtime.',
    version: '0.3.0',
    keywords: ['phan bien', 'gp07', 'gp-07', 'qa', 'kiem thu', 'kiem dinh', 'review', 'rui ro', 'loi', 'audit', 'p0'],
    dependsOn: [],
    promptDirective:
      'Áp dụng kỹ năng [05 · Kiểm định QA & Phản biện GP-07]: chỉ rõ lỗ hổng, giả định chưa kiểm chứng, mức độ rủi ro và hành động khắc phục cụ thể.',
  },
  {
    id: 'skill_benchmark_learning',
    groupId: '06',
    name: 'Đo lường Tiến độ và Chuẩn hóa Mẫu',
    purpose: 'Theo dõi độ dài, tiến độ checklist, biến động phiên bản và trích xuất lệnh tắt/quy trình tái sử dụng.',
    demandAndTrigger: 'Khi đánh giá hiệu quả tài liệu hoặc chuyển một quy trình thành công thành lệnh tắt `/command`.',
    expectedOutput: 'Báo cáo chỉ số tài liệu thật + đề xuất mẫu lệnh tắt hoặc Pipeline tái sử dụng.',
    requiredInputs: ['Tài liệu đang mở hoặc lịch sử phiên bản/Pipeline'],
    expertMethodology: 'Chỉ dựa trên số liệu thật từ nội dung & lịch sử lưu trong IndexedDB, không tạo điểm số ảo.',
    toolsAndRuntime: ['Document Analytics Engine', 'Slash Commands & Pipelines (IndexedDB)'],
    runtimeRequirement: 'local_only',
    compatibility: 'Hoạt động cả khi ngoại tuyến (100% cục bộ)',
    permissions: 'Đọc dữ liệu cục bộ; người dùng chủ động nhấn lưu mẫu mới',
    limitations: 'Chỉ phân tích dữ liệu đang lưu trong không gian làm việc hiện tại.',
    version: '0.3.0',
    keywords: ['do luong', 'benchmark', 'hoc', 'mau', 'template', 'lenh tat', 'tien do', 'analytics', 'toi uu'],
    dependsOn: ['skill_qa_gp07'],
    promptDirective:
      'Áp dụng kỹ năng [06 · Đo lường Tiến độ & Chuẩn hóa Mẫu]: đánh giá bằng số liệu thực tế của tài liệu/lịch sử và đề xuất mẫu quy trình hoặc lệnh tắt tái sử dụng được.',
  },
  {
    id: 'skill_handoff_continuity',
    groupId: '07',
    name: 'Bàn giao và Liên tục Ngữ cảnh',
    purpose: 'Tạo bản bàn giao (Handoff), lưu mốc phiên bản và đảm bảo phiên sau tiếp nối không mất ngữ cảnh.',
    demandAndTrigger: 'Khi kết thúc phiên làm việc, chuyển giao công việc hoặc tạm dừng nhiệm vụ dài hơi.',
    expectedOutput: 'Tài liệu Handoff chứa Work ID, kết quả đã kiểm chứng, điểm nghẽn và bước tiếp theo.',
    requiredInputs: ['Mission hiện tại hoặc hội thoại + tài liệu đang mở'],
    expertMethodology: 'Tách biệt hoàn toàn phần đã Xác minh (VERIFIED), phần Đã chấp nhận (ACCEPTED) và việc còn mở.',
    toolsAndRuntime: ['Mission Checkpoint (localStorage/IndexedDB)', 'Document Revision Snapshots'],
    runtimeRequirement: 'local_only',
    compatibility: 'Hoạt động 100% cục bộ, giữ trạng thái qua tải lại trang',
    permissions: 'Lưu mốc phiên bản & tạo trang Handoff theo xác nhận của người dùng',
    limitations: 'Đồng bộ đám mây chỉ chạy khi người dùng đã đăng nhập Google.',
    version: '0.3.0',
    keywords: ['ban giao', 'handoff', 'checkpoint', 'tiep tuc', 'tong ket', 'tom tat', 'hop', 'meeting', 'luu moc'],
    dependsOn: ['skill_mission_orchestrator'],
    promptDirective:
      'Áp dụng kỹ năng [07 · Bàn giao & Liên tục Ngữ cảnh]: tổng hợp rõ những gì đã xong, bằng chứng kiểm chứng, các điểm còn mở/chặn và hành động tiếp theo để phiên sau tiếp nối ngay.',
  },
];

export interface RuntimeProbeSnapshot {
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  bridgeConnected: boolean | null;
  isOnline: boolean;
  enabledSourcesCount: number;
  webSearchEnabled: boolean;
  authSignedIn: boolean;
  isStaticHost?: boolean;
}

export interface ResolvedSkillCard extends SkillDefinition {
  groupName: string;
  readinessStatus: 'ready' | 'needs_config' | 'offline_limited';
  readinessLabel: string;
  evidenceStatus: ExecutionVerificationState;
  lastVerifiedAt: number | null;
}

export function isAiProviderConfigured(
  settings: AppSettings,
  serverGeminiConfigured: boolean,
  bridgeConnected: boolean | null,
): boolean {
  if (settings.activeProvider === 'gemini') {
    return serverGeminiConfigured || Boolean(settings.geminiApiKey.trim());
  }
  if (settings.activeProvider === 'bridge') {
    return bridgeConnected === true || Boolean(settings.bridgeBaseUrl.trim());
  }
  return Boolean(settings.ollamaBaseUrl.trim());
}

export function resolveSkillCatalog(
  runtime: RuntimeProbeSnapshot,
  auditLogs: AuditLog[],
  pipelineRuns: PipelineRun[],
): ResolvedSkillCard[] {
  const aiReady = isAiProviderConfigured(
    runtime.settings,
    runtime.serverGeminiConfigured,
    runtime.bridgeConnected,
  );
  const latestAuditTs = auditLogs.find((a) => a.decision === 'approved' || a.decision === 'executed')?.timestamp ?? null;
  const latestPipelineTs = pipelineRuns.find((r) => r.status === 'completed')?.createdAt ?? null;

  return SKILL_CATALOG.map((skill) => {
    const group = CAPABILITY_GROUPS.find((g) => g.id === skill.groupId);
    let readinessStatus: ResolvedSkillCard['readinessStatus'] = 'ready';
    let readinessLabel = 'Sẵn sàng cục bộ';
    let evidenceStatus: ExecutionVerificationState = 'UNKNOWN';
    let lastVerifiedAt: number | null = null;

    if (skill.runtimeRequirement === 'local_only') {
      readinessStatus = 'ready';
      readinessLabel = 'Sẵn sàng (Cục bộ)';
      evidenceStatus = 'VERIFIED';
      lastVerifiedAt = latestPipelineTs ?? latestAuditTs;
    } else if (skill.runtimeRequirement === 'ai_provider') {
      if (!runtime.isOnline && runtime.settings.activeProvider === 'gemini') {
        readinessStatus = 'offline_limited';
        readinessLabel = 'Ngoại tuyến';
        evidenceStatus = 'BLOCKED';
      } else if (aiReady) {
        readinessStatus = 'ready';
        readinessLabel = 'Sẵn sàng kích hoạt';
        evidenceStatus = latestAuditTs ? 'VERIFIED' : 'UNKNOWN';
        lastVerifiedAt = latestAuditTs;
      } else {
        readinessStatus = 'needs_config';
        readinessLabel = 'Chưa cấu hình AI Key';
        evidenceStatus = 'BLOCKED';
      }
    } else if (skill.runtimeRequirement === 'web_or_notebook') {
      if (runtime.enabledSourcesCount > 0 || (aiReady && runtime.webSearchEnabled)) {
        readinessStatus = 'ready';
        readinessLabel =
          runtime.enabledSourcesCount > 0
            ? `Sẵn sàng (${runtime.enabledSourcesCount} nguồn)`
            : 'Sẵn sàng (Web Search)';
        evidenceStatus = 'VERIFIED';
      } else if (aiReady) {
        readinessStatus = 'ready';
        readinessLabel = 'Sẵn sàng · Nguồn/Web';
        evidenceStatus = 'UNKNOWN';
      } else {
        readinessStatus = 'needs_config';
        readinessLabel = 'Cần Nguồn/AI Key';
        evidenceStatus = 'BLOCKED';
      }
    } else {
      if (runtime.bridgeConnected === true) {
        readinessStatus = 'ready';
        readinessLabel = 'Đã kết nối Bridge PC';
        evidenceStatus = 'VERIFIED';
        lastVerifiedAt = latestAuditTs;
      } else {
        readinessStatus = 'needs_config';
        readinessLabel = 'Chưa kết nối Bridge PC';
        evidenceStatus = 'BLOCKED';
      }
    }

    return {
      ...skill,
      groupName: group ? `${group.code} — ${group.name}` : skill.groupId,
      readinessStatus,
      readinessLabel,
      evidenceStatus,
      lastVerifiedAt,
    };
  });
}

function normalizeViText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export interface DemandSkillRecommendation {
  primarySkill: SkillDefinition;
  secondarySkill: SkillDefinition | null;
  executionSequence: SkillDefinition[];
  matchedKeywords: string[];
}

/**
 * Lazy demand-based skill selector: never loads all 7 skills at once.
 * Returns null for trivial/unmatched queries (smallest effective workflow).
 */
export function matchSkillsForDemand(demandText: string): DemandSkillRecommendation | null {
  const normalized = normalizeViText(demandText).trim();
  if (normalized.length < 4) return null;

  const scored: Array<{ skill: SkillDefinition; score: number; matched: string[] }> = [];

  for (const skill of SKILL_CATALOG) {
    const matched: string[] = [];
    for (const kw of skill.keywords) {
      if (normalized.includes(kw)) {
        matched.push(kw);
      }
    }
    if (matched.length > 0) {
      scored.push({ skill, score: matched.length, matched });
    }
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);

  const primary = scored[0];
  const secondary = scored.length > 1 && scored[1].score >= 1 ? scored[1] : null;

  // Dependency-aware sequence (at most 2–3 skills, ordered prerequisite-first)
  const sequenceMap = new Map<string, SkillDefinition>();
  const addWithDeps = (sk: SkillDefinition) => {
    for (const depId of sk.dependsOn) {
      const dep = SKILL_CATALOG.find((s) => s.id === depId);
      if (dep && !sequenceMap.has(dep.id) && scored.some((x) => x.skill.id === dep.id)) {
        sequenceMap.set(dep.id, dep);
      }
    }
    if (!sequenceMap.has(sk.id)) {
      sequenceMap.set(sk.id, sk);
    }
  };

  addWithDeps(primary.skill);
  if (secondary) addWithDeps(secondary.skill);

  return {
    primarySkill: primary.skill,
    secondarySkill: secondary?.skill ?? null,
    executionSequence: Array.from(sequenceMap.values()),
    matchedKeywords: Array.from(new Set([...primary.matched, ...(secondary?.matched ?? [])])),
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Honest Runtime & Integration Availability Matrix                        */
/* -------------------------------------------------------------------------- */

export interface RuntimeCapabilityItem {
  id: string;
  name: string;
  capability: string;
  status: 'ready' | 'approval_required' | 'unconfigured' | 'offline';
  statusLabel: string;
  supportedActions: string;
  requiredPermission: string;
  executionSurface: 'Cloud' | 'Local' | 'Hybrid';
  limitation: string;
  recoveryAction: string;
}

export function deriveRuntimeCapabilityMatrix(
  runtime: RuntimeProbeSnapshot,
): RuntimeCapabilityItem[] {
  const geminiReady = runtime.serverGeminiConfigured || Boolean(runtime.settings.geminiApiKey.trim());
  const bridgeConfigured = Boolean(runtime.settings.bridgeBaseUrl.trim());
  const ollamaConfigured = Boolean(runtime.settings.ollamaBaseUrl.trim());
  const staticHost = Boolean(runtime.isStaticHost);

  return [
    {
      id: 'cap_deployment_mode',
      name: 'Môi trường vận hành (Runtime Mode)',
      capability: staticHost
        ? 'Triển khai tĩnh (GitHub Pages / Static SPA) — chạy hoàn toàn trên trình duyệt'
        : 'Triển khai Full-Stack (Express Server + Proxy bảo vệ + Local IndexedDB)',
      status: staticHost ? 'approval_required' : 'ready',
      statusLabel: staticHost ? 'Static Frontend (BYOK)' : 'Full-Stack Runtime',
      supportedActions: staticHost
        ? 'IndexedDB cục bộ, Gemini BYOK trực tiếp, chỉnh sửa tài liệu & Artifact'
        : 'Server Gemini Proxy, Biên nhận phê duyệt ký HMAC, Live Voice WebSocket, Bridge/Ollama Proxy',
      requiredPermission: staticHost
        ? 'Cần nhập Gemini API Key cục bộ trong Cài đặt'
        : 'Máy chủ Express nội bộ tự động cung cấp các endpoint /api/*',
      executionSurface: staticHost ? 'Local' : 'Hybrid',
      limitation: staticHost
        ? 'Không có máy chủ /api/* nên Bridge Proxy, Webhook ký duyệt và Gemini Live không chạy trên bản tĩnh.'
        : 'Dữ liệu chính lưu cục bộ trong IndexedDB; đồng bộ đám mây chỉ bật khi đăng nhập Google.',
      recoveryAction: staticHost
        ? 'Dùng Gemini API Key (BYOK) hoặc chạy bản Full-Stack Node/Express để bật proxy bảo vệ.'
        : 'Kiểm tra trạng thái các kết nối AI / Bridge bên dưới.',
    },
    {
      id: 'cap_doc_tools',
      name: 'Công cụ biên tập Tài liệu',
      capability: 'Cập nhật tiêu đề, thêm/sửa mục, chèn sơ đồ Mermaid và tạo trang mới',
      status: geminiReady ? 'ready' : 'unconfigured',
      statusLabel: geminiReady ? 'Sẵn sàng' : 'Cần AI Key',
      supportedActions: 'update_document_title, append/patch/replace, insert_diagram_block',
      requiredPermission: 'Tự động trên trang cục bộ (kèm Undo 5s & lịch sử phiên bản)',
      executionSurface: 'Hybrid',
      limitation: 'Chỉ tác động trong cơ sở dữ liệu cục bộ của không gian làm việc này.',
      recoveryAction: 'Nhập Gemini API Key trong Cài đặt để kích hoạt.',
    },
    {
      id: 'cap_web_search',
      name: 'Google Search Grounding',
      capability: 'Tra cứu thông tin trực tuyến có dẫn chứng URL xác thực',
      status: !runtime.isOnline ? 'offline' : geminiReady ? 'ready' : 'unconfigured',
      statusLabel: !runtime.isOnline
        ? 'Ngoại tuyến'
        : geminiReady
          ? runtime.webSearchEnabled
            ? 'Đang bật'
            : 'Sẵn sàng (Đang tắt)'
          : 'Cần Gemini Key',
      supportedActions: 'Truy vấn tìm kiếm Web + thẻ nguồn xác thực',
      requiredPermission: 'Bật công tắc Tìm kiếm Web trong menu + của khung soạn thảo',
      executionSurface: 'Cloud',
      limitation: 'Chỉ hỗ trợ trên nhà cung cấp Gemini 4 khi có kết nối mạng.',
      recoveryAction: 'Bật Tìm kiếm Web trong khung nhập hoặc kiểm tra kết nối mạng.',
    },
    {
      id: 'cap_notebook',
      name: 'Kho Nguồn Tài liệu (Notebook)',
      capability: 'Trả lời bám sát tài liệu PDF, Markdown, TXT, CSV đã nạp theo dự án',
      status: 'ready',
      statusLabel:
        runtime.enabledSourcesCount > 0
          ? `Đang bật (${runtime.enabledSourcesCount} nguồn)`
          : 'Sẵn sàng (0 nguồn bật)',
      supportedActions: 'Nạp tệp, bật/tắt từng nguồn, chế độ nghiêm ngặt chỉ bám nguồn',
      requiredPermission: 'Người dùng chủ động chọn nguồn cần nạp',
      executionSurface: 'Local',
      limitation: 'Tệp quá dài được cắt ở mức 20.000 ký tự mỗi tệp để bảo toàn ngữ cảnh.',
      recoveryAction: 'Mở Nguồn tài liệu (Notebook) trong menu + để tải tệp lên.',
    },
    {
      id: 'cap_bridge_pc',
      name: 'RON-SHO Bridge PC',
      capability: 'Gửi lệnh tới máy tính Bridge PC cục bộ của chủ nhân',
      status:
        runtime.bridgeConnected === true
          ? 'approval_required'
          : bridgeConfigured
            ? 'unconfigured'
            : 'unconfigured',
      statusLabel:
        runtime.bridgeConnected === true
          ? 'Đã kết nối · Cần phê duyệt'
          : bridgeConfigured
            ? 'Chưa kiểm thử kết nối'
            : 'Chưa cấu hình',
      supportedActions: 'GET / POST tới endpoint Bridge PC có token bảo vệ',
      requiredPermission: 'Bắt buộc con người nhấn "Cho phép" cho từng lệnh',
      executionSurface: 'Local',
      limitation: 'Không chạy nếu máy chủ Bridge PC chưa mở hoặc chưa cấu hình URL/Token.',
      recoveryAction: 'Mở Cài đặt → Nhà cung cấp để nhập Bridge URL và kiểm tra kết nối.',
    },
    {
      id: 'cap_ollama',
      name: 'Ollama Local',
      capability: 'Chạy mô hình ngôn ngữ nội bộ trên máy cá nhân qua proxy cục bộ',
      status: ollamaConfigured ? 'ready' : 'unconfigured',
      statusLabel:
        runtime.settings.activeProvider === 'ollama'
          ? `Đang chọn (${runtime.settings.ollamaModel || 'llama3.2'})`
          : 'Chưa kích hoạt',
      supportedActions: 'Chat văn bản cục bộ không gửi dữ liệu lên đám mây',
      requiredPermission: 'Chọn nhà cung cấp Ollama trong Cài đặt',
      executionSurface: 'Local',
      limitation: 'Không hỗ trợ Google Search Grounding hoặc Gemini Live Audio.',
      recoveryAction: 'Chạy Ollama trên localhost:11434 và kiểm tra kết nối trong Cài đặt.',
    },
    {
      id: 'cap_live_voice',
      name: 'Gemini Live Voice & Vision',
      capability: 'Đàm thoại hai chiều thời gian thực và ghi chép cuộc họp vào lịch sử',
      status: !runtime.isOnline
        ? 'offline'
        : runtime.serverGeminiConfigured
          ? 'ready'
          : 'unconfigured',
      statusLabel: !runtime.isOnline
        ? 'Ngoại tuyến'
        : runtime.serverGeminiConfigured
          ? 'Sẵn sàng'
          : 'Cần khóa máy chủ',
      supportedActions: 'Âm thanh song công, chép lời tự động, lưu vào lịch sử phiên',
      requiredPermission: 'Quyền truy cập Micro / Camera của trình duyệt',
      executionSurface: 'Cloud',
      limitation: 'Yêu cầu WebSocket /api/live đang chạy và quyền micro từ trình duyệt.',
      recoveryAction: 'Nhấn nút Live trong khung soạn thảo và cấp quyền micro.',
    },
    {
      id: 'cap_cloud_sync',
      name: 'Đồng bộ Đám mây (Google Auth)',
      capability: 'Sao lưu dự án, trang tài liệu và hội thoại đa thiết bị',
      status: !runtime.isOnline ? 'offline' : runtime.authSignedIn ? 'ready' : 'unconfigured',
      statusLabel: !runtime.isOnline
        ? 'Ngoại tuyến (Dùng cục bộ)'
        : runtime.authSignedIn
          ? 'Đã đăng nhập'
          : 'Đang dùng lưu cục bộ',
      supportedActions: 'Đồng bộ trang, dự án, hội thoại và sao lưu JSON cục bộ',
      requiredPermission: 'Đăng nhập Google tự nguyện trong Cài đặt',
      executionSurface: 'Hybrid',
      limitation: 'Khi chưa đăng nhập, mọi dữ liệu vẫn lưu an toàn 100% trong IndexedDB trình duyệt.',
      recoveryAction: 'Mở Cài đặt → Sao lưu & Đồng bộ để đăng nhập hoặc xuất JSON.',
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* 5. Mission Execution & Verification State Machine                          */
/* -------------------------------------------------------------------------- */

export function createWorkId(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const suffix = Math.abs(now % 10000)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0')
    .slice(0, 4);
  return `RON-${y}${m}${day}-${suffix}`;
}

export function createMissionRecord(params: {
  sessionId: string;
  title: string;
  mode: AiExperienceMode;
  selectedSkillIds?: string[];
  now?: number;
}): MissionRecord {
  const now = params.now ?? Date.now();
  const stages: MissionStageRecord[] = [
    {
      id: 'stage_context',
      label: 'Ngữ cảnh & Nhu cầu',
      expectedOutcome: 'Xác định mục tiêu, phạm vi và các nguồn ngữ cảnh hợp lệ',
      state: 'DONE',
      evidence: `Khởi tạo phiên chế độ ${getExperienceModeSpec(params.mode).code}`,
      nextAction: 'Thực thi yêu cầu bằng công cụ hoặc mô hình đã chọn',
      updatedAt: now,
    },
    {
      id: 'stage_execute',
      label: 'Thực thi & Tạo đầu ra',
      expectedOutcome: 'Sinh phản hồi, tài liệu hoặc Artifact kèm biên nhận công cụ thật',
      state: 'PENDING',
      nextAction: 'Gửi yêu cầu trong khung lệnh để chạy bước thực thi',
      updatedAt: now,
    },
    {
      id: 'stage_verify',
      label: 'Kiểm chứng & Nghiệm thu',
      expectedOutcome: 'Đối chiếu bằng chứng thực tế; con người quyết định Chấp nhận (ACCEPT)',
      state: 'UNKNOWN',
      nextAction: 'Kiểm tra kết quả thực tế rồi nhấn Xác minh hoặc Chấp nhận',
      updatedAt: now,
    },
  ];

  return {
    workId: createWorkId(now),
    sessionId: params.sessionId,
    title: params.title.trim() || 'Nhiệm vụ RON-SHO',
    mode: params.mode,
    state: 'PENDING',
    acceptedByHuman: false,
    selectedSkillIds: params.selectedSkillIds ?? [],
    stages,
    createdAt: now,
    updatedAt: now,
  };
}

export function recordMissionExecution(
  mission: MissionRecord,
  outcome: {
    status: 'running' | 'completed' | 'blocked' | 'hold';
    executor: string;
    skillId?: string;
    evidence?: string;
    blocker?: string;
    nextAction?: string;
    now?: number;
  },
): MissionRecord {
  const now = outcome.now ?? Date.now();
  const nextStageState: ExecutionVerificationState =
    outcome.status === 'running'
      ? 'IN_PROCESS'
      : outcome.status === 'completed'
        ? 'DONE'
        : outcome.status === 'hold'
          ? 'HOLD'
          : 'BLOCKED';

  const stages = mission.stages.map((st) => {
    if (st.id === 'stage_execute') {
      return {
        ...st,
        state: nextStageState,
        executor: outcome.executor,
        skillId: outcome.skillId ?? st.skillId,
        evidence: outcome.evidence ?? st.evidence,
        blocker: outcome.blocker,
        nextAction:
          outcome.nextAction ??
          (outcome.status === 'completed'
            ? 'Rà soát kết quả và xác minh bằng chứng trước khi chấp nhận'
            : outcome.status === 'blocked'
              ? 'Xử lý điểm nghẽn rồi thử lại'
              : 'Đang chờ hoàn tất bước thực thi'),
        updatedAt: now,
      };
    }
    if (st.id === 'stage_verify' && outcome.status === 'completed' && st.state === 'PENDING') {
      return {
        ...st,
        state: 'UNKNOWN' as ExecutionVerificationState,
        updatedAt: now,
      };
    }
    return st;
  });

  const selectedSkillIds =
    outcome.skillId && !mission.selectedSkillIds.includes(outcome.skillId)
      ? [...mission.selectedSkillIds, outcome.skillId]
      : mission.selectedSkillIds;

  return {
    ...mission,
    state: nextStageState,
    // Re-running execution invalidates any prior human acceptance until re-accepted
    acceptedByHuman: false,
    acceptedAt: undefined,
    selectedSkillIds,
    stages,
    updatedAt: now,
  };
}

export function verifyMissionStage(
  mission: MissionRecord,
  stageId: string,
  evidenceNote: string,
  now = Date.now(),
): MissionRecord {
  const trimmed = evidenceNote.trim();
  if (!trimmed) return mission;

  const stages = mission.stages.map((st) =>
    st.id === stageId
      ? {
          ...st,
          state: 'VERIFIED' as ExecutionVerificationState,
          evidence: trimmed,
          blocker: undefined,
          nextAction: 'Sẵn sàng cho quyết định Chấp nhận (ACCEPT) của con người',
          updatedAt: now,
        }
      : st,
  );

  const hasBlocked = stages.some((s) => s.state === 'BLOCKED');
  const verifyStage = stages.find((s) => s.id === 'stage_verify');

  return {
    ...mission,
    state: hasBlocked ? 'BLOCKED' : verifyStage?.state === 'VERIFIED' ? 'VERIFIED' : mission.state,
    stages,
    updatedAt: now,
  };
}

export function acceptMissionByHuman(
  mission: MissionRecord,
  handoffNote = '',
  now = Date.now(),
): { ok: boolean; mission: MissionRecord; error?: string } {
  const execStage = mission.stages.find((s) => s.id === 'stage_execute');
  if (mission.state === 'BLOCKED' || execStage?.state === 'BLOCKED') {
    return {
      ok: false,
      mission,
      error: 'Không thể chấp nhận nhiệm vụ đang ở trạng thái BLOCKED.',
    };
  }
  const hasRealOutput =
    execStage && (execStage.state === 'DONE' || execStage.state === 'VERIFIED');
  if (!hasRealOutput) {
    return {
      ok: false,
      mission,
      error: 'Cần có kết quả thực thi thật (DONE hoặc VERIFIED) trước khi con người chấp nhận.',
    };
  }

  return {
    ok: true,
    mission: {
      ...mission,
      acceptedByHuman: true,
      acceptedAt: now,
      handoffNote: handoffNote.trim() || mission.handoffNote,
      updatedAt: now,
    },
  };
}

export function buildMissionHandoffMarkdown(
  mission: MissionRecord,
  activePageTitle?: string | null,
): string {
  const modeSpec = getExperienceModeSpec(mission.mode);
  const skillNames = mission.selectedSkillIds
    .map((id) => SKILL_CATALOG.find((s) => s.id === id)?.name ?? id)
    .join(', ');

  const rows = mission.stages
    .map(
      (st) =>
        `| ${st.label} | \`${st.state}\` | ${st.executor || 'Chưa chạy'} | ${(st.evidence || st.blocker || 'Chưa có bằng chứng').replace(/\|/g, '/')} |`,
    )
    .join('\n');

  const lines = [
    `## Biên bản bàn giao nhiệm vụ — ${mission.workId}`,
    '',
    `- **Chế độ điều phối:** ${modeSpec.code} (${modeSpec.label})`,
    `- **Trạng thái hệ thống:** \`${mission.state}\``,
    `- **Phê duyệt con người (Human Sovereignty):** ${mission.acceptedByHuman ? 'ACCEPTED (Đã chấp nhận)' : 'CHƯA CHẤP NHẬN (Chờ quyết định)'}`,
    activePageTitle ? `- **Trang ngữ cảnh:** ${activePageTitle}` : null,
    skillNames ? `- **Kỹ năng đã kích hoạt:** ${skillNames}` : null,
    '',
    '### Tiến trình & Bằng chứng',
    '',
    '| Giai đoạn | Trạng thái | Bộ thực thi | Bằng chứng / Điểm nghẽn |',
    '| :--- | :--- | :--- | :--- |',
    rows,
    '',
    '### Ghi chú bàn giao & Bước tiếp theo',
    '',
    mission.handoffNote?.trim() ||
      '- Tiếp tục kiểm tra các mục chưa xác minh (UNKNOWN) hoặc tạo phiên bản mới nếu cần điều chỉnh.',
  ].filter((l): l is string => l !== null);

  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* 6. Mode + Active Skill System Directive Builder                            */
/* -------------------------------------------------------------------------- */

export function buildWorkspaceV3Directive(params: {
  mode?: AiExperienceMode | null;
  activeSkillId?: string | null;
  workId?: string | null;
}): string {
  const modeSpec = getExperienceModeSpec(params.mode);
  const parts: string[] = [
    `=== CHẾ ĐỘ TRẢI NGHIỆM: ${modeSpec.code} ===`,
    modeSpec.systemDirective,
  ];

  if (params.workId && (params.mode === 'ron' || params.mode === 'auto')) {
    parts.push(`Work ID hiện tại: ${params.workId}. Luôn bám sát nguyên tắc: Thực thi ≠ Kiểm chứng ≠ Chấp nhận; UNKNOWN không phải PASS.`);
  }

  if (params.activeSkillId) {
    const skill = SKILL_CATALOG.find((s) => s.id === params.activeSkillId);
    if (skill) {
      parts.push(`=== KỸ NĂNG ĐƯỢC KÍCH HOẠT (${skill.groupId}) ===\n${skill.promptDirective}`);
    }
  }

  parts.push(
    'Nguyên tắc ngữ cảnh: Tri thức nền / Bộ nhớ lịch sử chỉ mang tính tham khảo, không tự động trở thành chân lý hiện tại hoặc giấy phép hành động khi chưa được con người xác nhận.',
  );

  return parts.join('\n\n');
}

/* -------------------------------------------------------------------------- */
/* 7. v0.3.1 Multi-Signal AUTO Workflow Analyzer                              */
/* -------------------------------------------------------------------------- */

export interface DemandWorkflowAnalysis {
  recommendedMode: Exclude<AiExperienceMode, 'auto'>;
  recommendedModeLabel: string;
  primarySkill: SkillDefinition | null;
  secondarySkill: SkillDefinition | null;
  rationale: string;
  runtimeReadiness: 'ready' | 'approval_required' | 'limited';
  runtimeNotice: string;
  signals: string[];
}

export function analyzeDemandWorkflow(input: {
  demandText: string;
  hasActivePage: boolean;
  enabledSourcesCount: number;
  webSearchEnabled: boolean;
  hasActiveArtifact: boolean;
  runtime: RuntimeProbeSnapshot;
}): DemandWorkflowAnalysis | null {
  const trimmed = input.demandText.trim();
  const normalized = normalizeViText(trimmed);
  if (normalized.length < 4) return null;

  const skillMatch = matchSkillsForDemand(trimmed);
  const signals: string[] = [];
  let recommendedMode: Exclude<AiExperienceMode, 'auto'> = 'ask';

  const hasMissionCue = /\b(nhiem vu|mission|lo trinh|roadmap|ke hoach|e2e|ban giao|handoff)\b/.test(normalized);
  const hasReviewCue = /\b(review|kiem dinh|kiem thu|phan bien|gp07|gp-07|so sanh|diff|audit|rui ro|loi)\b/.test(normalized);
  const hasExecuteCue = /\b(bridge|webhook|pipeline|trigger|chay lenh|thuc thi|gui lenh|tu dong)\b/.test(normalized);
  const hasResearchCue = /\b(nghien cuu|research|tra cuu|trich dan|nguon|web|tai lieu tham khao)\b/.test(normalized);
  const hasCreateCue = /\b(viet|soan|tao|thiet ke|dac ta|prd|so do|mermaid|html|code|artifact|bang|chinh sua)\b/.test(normalized);

  if (hasMissionCue || trimmed.length >= 220) {
    recommendedMode = 'ron';
    signals.push('Yêu cầu đa bước / nhiệm vụ cần theo dõi kết quả');
  } else if (hasExecuteCue) {
    recommendedMode = 'execute';
    signals.push('Có tác vụ thực thi công cụ / tích hợp');
  } else if (hasReviewCue) {
    recommendedMode = 'review';
    signals.push('Cần kiểm định, phản biện hoặc đối chiếu thay đổi');
  } else if (hasResearchCue || input.webSearchEnabled || input.enabledSourcesCount > 0) {
    if (hasResearchCue || (input.enabledSourcesCount > 0 && !hasCreateCue)) {
      recommendedMode = 'research';
      if (input.enabledSourcesCount > 0) signals.push(`${input.enabledSourcesCount} nguồn Notebook đang bật`);
      if (input.webSearchEnabled) signals.push('Tìm kiếm Web đang bật');
    } else if (hasCreateCue) {
      recommendedMode = 'create';
      signals.push('Yêu cầu biên tập tài liệu hoặc tạo Artifact');
    }
  } else if (hasCreateCue) {
    recommendedMode = 'create';
    signals.push('Yêu cầu soạn thảo / dựng đầu ra mới');
  } else {
    recommendedMode = 'ask';
    signals.push('Câu hỏi trực tiếp, ưu tiên quy trình gọn nhẹ nhất');
  }

  if (input.hasActivePage) signals.push('Có ngữ cảnh trang đang mở');
  if (input.hasActiveArtifact) signals.push('Có Artifact đang mở để kiểm định/cập nhật');

  const aiReady = isAiProviderConfigured(
    input.runtime.settings,
    input.runtime.serverGeminiConfigured,
    input.runtime.bridgeConnected,
  );

  let runtimeReadiness: DemandWorkflowAnalysis['runtimeReadiness'] = 'ready';
  let runtimeNotice = 'Runtime sẵn sàng thực thi cục bộ & AI.';

  if (!aiReady) {
    runtimeReadiness = 'limited';
    runtimeNotice = 'Chưa cấu hình nhà cung cấp AI (vẫn dùng được công cụ cục bộ & kiểm chứng thủ công).';
  } else if (recommendedMode === 'execute') {
    runtimeReadiness = input.runtime.isStaticHost ? 'limited' : 'approval_required';
    runtimeNotice = input.runtime.isStaticHost
      ? 'Bản tĩnh không có proxy /api/* cho lệnh Bridge/Webhook.'
      : 'Mọi lệnh ra ngoài (Bridge PC / Webhook) bắt buộc biên nhận phê duyệt từ con người.';
  } else if (recommendedMode === 'research' && !input.runtime.isOnline && input.enabledSourcesCount === 0) {
    runtimeReadiness = 'limited';
    runtimeNotice = 'Đang ngoại tuyến và chưa bật nguồn Notebook cục bộ.';
  }

  const modeSpec = getExperienceModeSpec(recommendedMode);
  const rationale = `${modeSpec.code} (${modeSpec.label}): ${signals.slice(0, 3).join(' · ')}.`;

  return {
    recommendedMode,
    recommendedModeLabel: modeSpec.label,
    primarySkill: skillMatch?.primarySkill ?? null,
    secondarySkill: skillMatch?.secondarySkill ?? null,
    rationale,
    runtimeReadiness,
    runtimeNotice,
    signals,
  };
}

/* -------------------------------------------------------------------------- */
/* 8. v0.3.1 Real Line-by-Line LCS Diff Engine (Artifacts & Page Versions)    */
/* -------------------------------------------------------------------------- */

export interface LineDiffEntry {
  type: 'unchanged' | 'added' | 'removed';
  text: string;
  oldLineNo?: number;
  newLineNo?: number;
}

export interface LineDiffResult {
  entries: LineDiffEntry[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

export function computeLineDiff(beforeText: string, afterText: string): LineDiffResult {
  const a = beforeText.replace(/\r\n/g, '\n').split('\n');
  const b = afterText.replace(/\r\n/g, '\n').split('\n');

  // Guard against extreme pathological inputs while keeping full fidelity for normal docs/code
  const MAX_MATRIX_CELLS = 180_000;
  if (a.length * b.length > MAX_MATRIX_CELLS) {
    const entries: LineDiffEntry[] = [];
    const maxLen = Math.max(a.length, b.length);
    let addedCount = 0;
    let removedCount = 0;
    let unchangedCount = 0;
    for (let i = 0; i < maxLen; i += 1) {
      if (i < a.length && i < b.length && a[i] === b[i]) {
        entries.push({ type: 'unchanged', text: a[i], oldLineNo: i + 1, newLineNo: i + 1 });
        unchangedCount += 1;
      } else {
        if (i < a.length) {
          entries.push({ type: 'removed', text: a[i], oldLineNo: i + 1 });
          removedCount += 1;
        }
        if (i < b.length) {
          entries.push({ type: 'added', text: b[i], newLineNo: i + 1 });
          addedCount += 1;
        }
      }
    }
    return { entries, addedCount, removedCount, unchangedCount };
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const entries: LineDiffEntry[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      entries.push({ type: 'unchanged', text: a[i], oldLineNo: i + 1, newLineNo: j + 1 });
      unchangedCount += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      entries.push({ type: 'removed', text: a[i], oldLineNo: i + 1 });
      removedCount += 1;
      i += 1;
    } else {
      entries.push({ type: 'added', text: b[j], newLineNo: j + 1 });
      addedCount += 1;
      j += 1;
    }
  }

  while (i < m) {
    entries.push({ type: 'removed', text: a[i], oldLineNo: i + 1 });
    removedCount += 1;
    i += 1;
  }
  while (j < n) {
    entries.push({ type: 'added', text: b[j], newLineNo: j + 1 });
    addedCount += 1;
    j += 1;
  }

  return { entries, addedCount, removedCount, unchangedCount };
}

/* -------------------------------------------------------------------------- */
/* 9. v0.3.1 Context Provenance & Budget Inspector                            */
/* -------------------------------------------------------------------------- */

export type ProvenanceConfidenceLevel = 'high' | 'medium' | 'low';

export interface ContextProvenanceEntry {
  id: string;
  label: string;
  sourceKind:
    | 'active_page'
    | 'notebook_source'
    | 'knowledge_block'
    | 'web_search'
    | 'active_skill'
    | 'mission_checkpoint'
    | 'attachment';
  sourceOrigin: string;
  permissionScope: string;
  updatedAt?: number | null;
  lastSyncAt: number | null;
  lastSyncLabel: string;
  confidenceLevel: ProvenanceConfidenceLevel;
  confidenceScore: number;
  confidenceLabel: string;
  confidenceReason: string;
  totalChars: number;
  includedChars: number;
  truncated: boolean;
  budgetNote: string;
}

export interface ContextProvenanceSummary {
  entries: ContextProvenanceEntry[];
  totalIncludedChars: number;
  anyTruncated: boolean;
  overallConfidenceLevel: ProvenanceConfidenceLevel;
  overallConfidenceScore: number;
  overallConfidenceLabel: string;
  highCount: number;
  mediumCount: number;
  lowCount: number;
}

function classifyConfidence(score: number): {
  level: ProvenanceConfidenceLevel;
  label: string;
} {
  if (score >= 85) return { level: 'high', label: 'Cao' };
  if (score >= 65) return { level: 'medium', label: 'Trung bình' };
  return { level: 'low', label: 'Thấp' };
}

function formatClockHHmm(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatProvenanceSyncLabel(ts: number | null | undefined, now: number): string {
  if (!ts || !Number.isFinite(ts)) return 'Theo phiên hiện tại';
  const diffMs = Math.max(0, now - ts);
  const clock = formatClockHHmm(ts);
  if (diffMs < 60_000) return `Vừa đồng bộ (${clock})`;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins} phút trước (${clock})`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước (${clock})`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  const months = Math.floor(days / 30);
  return `${months} tháng trước`;
}

export function computeContextProvenance(params: {
  activePage: WorkspacePage | null;
  includeActivePage: boolean;
  strictSourcesOnly: boolean;
  enabledSources: SourceDoc[];
  activeContexts: ContextBlock[];
  webSearchEnabled: boolean;
  activeSkillId?: string | null;
  mission?: MissionRecord | null;
  attachments?: Attachment[];
  now?: number;
}): ContextProvenanceSummary {
  const now = params.now ?? Date.now();
  const entries: ContextProvenanceEntry[] = [];
  const STALE_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  if (params.activePage && params.includeActivePage && !params.strictSourcesOnly) {
    const total = params.activePage.content.length;
    const included = Math.min(total, 20000);
    const truncated = total > 20000;
    const omittedRatio = total > 0 ? (total - included) / total : 0;
    const isStale = now - params.activePage.updatedAt > STALE_DAYS_MS;
    let score = 96;
    const reasons: string[] = [];
    if (truncated) {
      score -= omittedRatio > 0.7 ? 34 : 18;
      reasons.push(
        omittedRatio > 0.7
          ? 'Bị cắt lọc sâu (>70%) theo ngân sách ngữ cảnh'
          : 'Đang dùng trích đoạn liên quan thay vì toàn văn',
      );
    } else {
      reasons.push('Đọc trực tiếp toàn văn tài liệu đang mở');
    }
    if (isStale) {
      score -= 16;
      reasons.push('Tài liệu đã quá 30 ngày chưa cập nhật');
    }
    score = Math.max(30, Math.min(100, score));
    const conf = classifyConfidence(score);
    entries.push({
      id: `page:${params.activePage.id}`,
      label: params.activePage.title || 'Trang đang mở',
      sourceKind: 'active_page',
      sourceOrigin: 'Document Canvas (IndexedDB)',
      permissionScope: 'Đọc ngữ cảnh + sửa trang cục bộ (Undo 5s)',
      updatedAt: params.activePage.updatedAt,
      lastSyncAt: params.activePage.updatedAt,
      lastSyncLabel: formatProvenanceSyncLabel(params.activePage.updatedAt, now),
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: reasons.join(' · '),
      totalChars: total,
      includedChars: included,
      truncated,
      budgetNote: truncated
        ? `Trích đoạn liên quan (${included.toLocaleString('vi-VN')}/${total.toLocaleString('vi-VN')} ký tự)`
        : 'Đầy đủ',
    });
  }

  for (const src of params.enabledSources) {
    const total = src.content.length;
    const included = Math.min(total, 24000);
    const truncated = total > 24000;
    const omittedRatio = total > 0 ? (total - included) / total : 0;
    const isStale = now - src.createdAt > STALE_DAYS_MS;
    let score = params.strictSourcesOnly ? 96 : 92;
    const reasons: string[] = [
      params.strictSourcesOnly
        ? 'Nguồn đối chiếu nguyên bản (chế độ nghiêm ngặt)'
        : 'Tài liệu nguồn nguyên bản trong Notebook',
    ];
    if (truncated) {
      score -= omittedRatio > 0.7 ? 34 : 18;
      reasons.push('Cắt lọc trích đoạn theo ngân sách');
    }
    if (isStale) {
      score -= 14;
      reasons.push('Nguồn nạp quá 30 ngày');
    }
    score = Math.max(30, Math.min(100, score));
    const conf = classifyConfidence(score);
    entries.push({
      id: `src:${src.id}`,
      label: src.name,
      sourceKind: 'notebook_source',
      sourceOrigin: `Notebook (${src.fileType.toUpperCase()})`,
      permissionScope: params.strictSourcesOnly
        ? 'Chỉ bám nguồn (Strict Read-only)'
        : 'Tham chiếu chỉ đọc',
      updatedAt: src.createdAt,
      lastSyncAt: src.createdAt,
      lastSyncLabel: formatProvenanceSyncLabel(src.createdAt, now),
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: reasons.join(' · '),
      totalChars: total,
      includedChars: included,
      truncated,
      budgetNote: truncated
        ? `Trích đoạn liên quan (${included.toLocaleString('vi-VN')}/${total.toLocaleString('vi-VN')} ký tự)`
        : 'Đầy đủ',
    });
  }

  for (const ctx of params.activeContexts) {
    const total = ctx.content.length;
    const isStale = now - ctx.createdAt > STALE_DAYS_MS;
    const score = isStale ? 60 : 78;
    const conf = classifyConfidence(score);
    entries.push({
      id: `ctx:${ctx.id}`,
      label: ctx.title,
      sourceKind: 'knowledge_block',
      sourceOrigin: 'Tri thức nền cá nhân',
      permissionScope: 'Tham khảo thụ động (không có quyền thực thi)',
      updatedAt: ctx.createdAt,
      lastSyncAt: ctx.createdAt,
      lastSyncLabel: formatProvenanceSyncLabel(ctx.createdAt, now),
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: isStale
        ? 'Bộ nhớ thụ động quá 30 ngày — cần đối chiếu độ mới'
        : 'Bộ nhớ tham khảo thụ động — không thay thế dữ liệu xác thực',
      totalChars: total,
      includedChars: total,
      truncated: false,
      budgetNote: 'Đầy đủ',
    });
  }

  if (params.webSearchEnabled) {
    const score = 72;
    const conf = classifyConfidence(score);
    entries.push({
      id: 'web:search',
      label: 'Google Search Grounding',
      sourceKind: 'web_search',
      sourceOrigin: 'Tìm kiếm trực tuyến (Gemini Cloud)',
      permissionScope: 'Chỉ đọc nguồn công khai theo phiên',
      updatedAt: null,
      lastSyncAt: now,
      lastSyncLabel: 'Trực tuyến theo phiên',
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: 'Nguồn công khai ngoài hệ thống — nên kiểm tra URL trích dẫn',
      totalChars: 0,
      includedChars: 0,
      truncated: false,
      budgetNote: 'Truy vấn theo nhu cầu',
    });
  }

  if (params.activeSkillId) {
    const skill = SKILL_CATALOG.find((s) => s.id === params.activeSkillId);
    if (skill) {
      const score = 95;
      const conf = classifyConfidence(score);
      entries.push({
        id: `skill:${skill.id}`,
        label: `[${skill.groupId}] ${skill.name}`,
        sourceKind: 'active_skill',
        sourceOrigin: 'Thư viện Kỹ năng RON-SHO',
        permissionScope: skill.permissions,
        updatedAt: null,
        lastSyncAt: now,
        lastSyncLabel: `Chuẩn v${skill.version}`,
        confidenceLevel: conf.level,
        confidenceScore: score,
        confidenceLabel: conf.label,
        confidenceReason: 'Chỉ thị kỹ năng chuẩn hóa trong danh mục hệ thống',
        totalChars: skill.promptDirective.length,
        includedChars: skill.promptDirective.length,
        truncated: false,
        budgetNote: 'Chỉ thị ngắn gọn',
      });
    }
  }

  if (params.mission) {
    const m = params.mission;
    const score =
      m.acceptedByHuman || m.state === 'VERIFIED'
        ? 92
        : m.state === 'DONE' || m.state === 'IN_PROCESS'
          ? 76
          : 55;
    const conf = classifyConfidence(score);
    const reason = m.acceptedByHuman
      ? 'Nhiệm vụ đã được con người chấp nhận (ACCEPTED)'
      : m.state === 'VERIFIED'
        ? 'Đã có bằng chứng kiểm chứng (VERIFIED)'
        : m.state === 'DONE' || m.state === 'IN_PROCESS'
          ? 'Đang thực thi/hoàn tất nhưng chưa kiểm chứng độc lập'
          : `Trạng thái ${m.state} — chưa có bằng chứng kiểm chứng`;
    entries.push({
      id: `mission:${m.workId}`,
      label: `${m.workId} · ${m.title}`,
      sourceKind: 'mission_checkpoint',
      sourceOrigin: 'Mission Execution Panel (Local)',
      permissionScope: 'Theo dõi trạng thái & bàn giao',
      updatedAt: m.updatedAt,
      lastSyncAt: m.updatedAt,
      lastSyncLabel: formatProvenanceSyncLabel(m.updatedAt, now),
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: reason,
      totalChars: 0,
      includedChars: 0,
      truncated: false,
      budgetNote: `Trạng thái ${m.state}`,
    });
  }

  for (const att of params.attachments ?? []) {
    const total = att.textContent?.length ?? 0;
    const score = 82;
    const conf = classifyConfidence(score);
    entries.push({
      id: `att:${att.id}`,
      label: att.name,
      sourceKind: 'attachment',
      sourceOrigin: `Tệp đính kèm (${att.mimeType || 'file'})`,
      permissionScope: 'Gửi kèm tin nhắn hiện tại (tạm thời)',
      updatedAt: now,
      lastSyncAt: now,
      lastSyncLabel: `Vừa đính kèm (${formatClockHHmm(now)})`,
      confidenceLevel: conf.level,
      confidenceScore: score,
      confidenceLabel: conf.label,
      confidenceReason: 'Tệp tạm trong khung soạn thảo — chưa lưu cố định vào Notebook',
      totalChars: total,
      includedChars: total,
      truncated: false,
      budgetNote: `${Math.max(1, Math.round(att.size / 1024))} KB`,
    });
  }

  const highCount = entries.filter((e) => e.confidenceLevel === 'high').length;
  const mediumCount = entries.filter((e) => e.confidenceLevel === 'medium').length;
  const lowCount = entries.filter((e) => e.confidenceLevel === 'low').length;
  const overallConfidenceScore =
    entries.length > 0
      ? Math.round(entries.reduce((sum, e) => sum + e.confidenceScore, 0) / entries.length)
      : 0;
  const overall =
    entries.length > 0
      ? classifyConfidence(overallConfidenceScore)
      : { level: 'low' as ProvenanceConfidenceLevel, label: 'Chưa có nguồn' };

  return {
    entries,
    totalIncludedChars: entries.reduce((sum, e) => sum + e.includedChars, 0),
    anyTruncated: entries.some((e) => e.truncated),
    overallConfidenceLevel: overall.level,
    overallConfidenceScore,
    overallConfidenceLabel: overall.label,
    highCount,
    mediumCount,
    lowCount,
  };
}

/* -------------------------------------------------------------------------- */
/* 9B. Mission Execution Panel Workspace Aggregator                           */
/* -------------------------------------------------------------------------- */

export interface AggregatedExecutionLog {
  id: string;
  origin: 'mission_receipt' | 'tool_step' | 'audit_log' | 'pipeline_run';
  originLabel: string;
  action: string;
  executor: string;
  status: string;
  summary: string;
  timestamp: number;
}

export interface AggregatedArtifactState {
  id: string;
  title: string;
  kind: ArtifactItem['kind'];
  language: string;
  currentVersion: number;
  versionCount: number;
  state: 'ACCEPTED' | 'VERIFIED' | 'REWORK' | 'DRAFT';
  stateLabel: string;
  reworkNote?: string;
  updatedAt: number;
}

export interface MissionWorkspaceAggregation {
  chatSummary: {
    sessionId: string | null;
    title: string;
    messageCount: number;
    userCount: number;
    assistantCount: number;
    model: string;
    lastMessageSnippet: string;
    lastUpdatedAt: number | null;
  };
  linkedDocuments: WorkspacePage[];
  suggestedDocuments: WorkspacePage[];
  selectedSkills: SkillDefinition[];
  executionLogs: AggregatedExecutionLog[];
  artifactStates: AggregatedArtifactState[];
}

export function aggregateMissionWorkspace(params: {
  mission: MissionRecord;
  activeSession?: Session | null;
  activePage?: WorkspacePage | null;
  pages: WorkspacePage[];
  artifacts: ArtifactItem[];
  activeSkillId?: string | null;
  auditLogs?: AuditLog[];
  pipelineRuns?: PipelineRun[];
}): MissionWorkspaceAggregation {
  const {
    mission,
    activeSession = null,
    activePage = null,
    pages,
    artifacts,
    activeSkillId = null,
    auditLogs = [],
    pipelineRuns = [],
  } = params;

  // 1. Active Chat Summary
  const msgs = activeSession?.messages ?? [];
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  const rawSnippet = (lastMsg?.content ?? '').replace(/\s+/g, ' ').trim();
  const chatSummary = {
    sessionId: activeSession?.id ?? null,
    title: activeSession?.title || mission.title || 'Hội thoại Co-Pilot',
    messageCount: msgs.length,
    userCount: msgs.filter((m) => m.role === 'user').length,
    assistantCount: msgs.filter((m) => m.role === 'assistant').length,
    model: activeSession?.model || 'auto',
    lastMessageSnippet:
      rawSnippet.length > 120 ? `${rawSnippet.slice(0, 120)}…` : rawSnippet,
    lastUpdatedAt: activeSession?.updatedAt ?? null,
  };

  // 2. Relevant Documents (linked + suggested from same project or keyword overlap)
  const linkedIds = new Set<string>(mission.linkedPageIds ?? []);
  const linkedDocuments = Array.from(linkedIds)
    .map((id) => pages.find((p) => p.id === id))
    .filter((p): p is WorkspacePage => Boolean(p));

  const goalTokens = normalizeViText(mission.title || '')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const suggestedDocuments = pages
    .filter((p) => !linkedIds.has(p.id))
    .map((p) => {
      let score = 0;
      if (activePage && p.id === activePage.id) score += 100;
      if (activeSession?.projectId && p.projectId === activeSession.projectId) score += 20;
      if (p.highPriority) score += 10;
      const haystack = normalizeViText(`${p.title} ${(p.tags ?? []).join(' ')}`);
      for (const tok of goalTokens) {
        if (haystack.includes(tok)) score += 15;
      }
      return { page: p, score };
    })
    .sort((a, b) => b.score - a.score || b.page.updatedAt - a.page.updatedAt)
    .slice(0, 4)
    .map((x) => x.page);

  // 3. Selected Skills
  const skillIdSet = new Set<string>([
    ...mission.selectedSkillIds,
    ...(activeSkillId ? [activeSkillId] : []),
  ]);
  const selectedSkills = Array.from(skillIdSet)
    .map((id) => SKILL_CATALOG.find((s) => s.id === id))
    .filter((s): s is SkillDefinition => Boolean(s));

  // 4. Unified Real Execution Logs (Receipts + Session Tool Steps + Audit Logs + Pipeline Runs)
  const logs: AggregatedExecutionLog[] = [];

  for (const r of mission.executionReceipts ?? []) {
    logs.push({
      id: `rcpt:${r.id}`,
      origin: 'mission_receipt',
      originLabel: 'Biên nhận',
      action: r.action,
      executor: r.executor,
      status: r.status.toUpperCase(),
      summary: r.summary,
      timestamp: r.timestamp,
    });
  }

  for (const msg of msgs) {
    for (const step of msg.toolSteps ?? []) {
      logs.push({
        id: `tool:${msg.id}:${step.id}`,
        origin: 'tool_step',
        originLabel: 'Công cụ',
        action: step.label || step.name,
        executor: step.target || step.name,
        status: step.status.toUpperCase(),
        summary: step.resultSummary || `Gọi công cụ ${step.name}`,
        timestamp: step.timestamp,
      });
    }
  }

  for (const al of auditLogs.slice(0, 12)) {
    logs.push({
      id: `audit:${al.id}`,
      origin: 'audit_log',
      originLabel: 'Kiểm toán',
      action: al.action,
      executor: al.target,
      status: al.decision.toUpperCase(),
      summary: al.detail,
      timestamp: al.timestamp,
    });
  }

  for (const pr of pipelineRuns.slice(0, 8)) {
    logs.push({
      id: `pipe:${pr.id}`,
      origin: 'pipeline_run',
      originLabel: 'Pipeline',
      action: pr.pipelineName,
      executor: `${pr.outputs.length} bước`,
      status: pr.status.toUpperCase(),
      summary: pr.input.slice(0, 100),
      timestamp: pr.createdAt,
    });
  }

  logs.sort((a, b) => b.timestamp - a.timestamp);
  const executionLogs = logs.slice(0, 25);

  // 5. Artifact States (linked to mission OR created in active session)
  const linkedArtIds = new Set<string>(mission.linkedArtifactIds ?? []);
  const relevantArtifacts = artifacts.filter(
    (a) => linkedArtIds.has(a.id) || (activeSession && a.sessionId === activeSession.id),
  );
  const artifactStates: AggregatedArtifactState[] = relevantArtifacts
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((a) => {
      let state: AggregatedArtifactState['state'] = 'DRAFT';
      let stateLabel = 'Bản nháp';
      if (a.acceptedByHuman) {
        state = 'ACCEPTED';
        stateLabel = 'Đã chấp nhận';
      } else if (a.reworkRequestedNote) {
        state = 'REWORK';
        stateLabel = 'Cần làm lại';
      } else if (a.verificationState === 'VERIFIED') {
        state = 'VERIFIED';
        stateLabel = 'Đã xác minh';
      }
      return {
        id: a.id,
        title: a.title,
        kind: a.kind,
        language: a.language,
        currentVersion: a.currentVersion,
        versionCount: a.versions.length,
        state,
        stateLabel,
        reworkNote: a.reworkRequestedNote,
        updatedAt: a.updatedAt,
      };
    });

  return {
    chatSummary,
    linkedDocuments,
    suggestedDocuments,
    selectedSkills,
    executionLogs,
    artifactStates,
  };
}

/* -------------------------------------------------------------------------- */
/* 10. v0.3.1 Mission Outcome Hub Helpers & Capability Learning Loop          */
/* -------------------------------------------------------------------------- */

export function linkMissionAsset(
  mission: MissionRecord,
  update: {
    pageId?: string | null;
    artifactId?: string | null;
    sourceNames?: string[];
    blocker?: string | null;
    nextAction?: string | null;
    now?: number;
  },
): MissionRecord {
  const now = update.now ?? Date.now();
  const linkedPageIds = Array.from(
    new Set([
      ...(mission.linkedPageIds ?? []),
      ...(update.pageId ? [update.pageId] : []),
    ]),
  );
  const linkedArtifactIds = Array.from(
    new Set([
      ...(mission.linkedArtifactIds ?? []),
      ...(update.artifactId ? [update.artifactId] : []),
    ]),
  );
  const linkedSourceNames = Array.from(
    new Set([
      ...(mission.linkedSourceNames ?? []),
      ...(update.sourceNames ?? []),
    ]),
  );

  return {
    ...mission,
    activePageId: update.pageId !== undefined ? update.pageId : mission.activePageId,
    linkedPageIds,
    linkedArtifactIds,
    linkedSourceNames,
    blocker: update.blocker !== undefined ? (update.blocker || undefined) : mission.blocker,
    nextAction: update.nextAction !== undefined ? (update.nextAction || undefined) : mission.nextAction,
    updatedAt: now,
  };
}

export function recordMissionReceipt(
  mission: MissionRecord,
  receipt: Omit<MissionExecutionReceipt, 'id' | 'timestamp'> & { id?: string; timestamp?: number },
): MissionRecord {
  const ts = receipt.timestamp ?? Date.now();
  const entry: MissionExecutionReceipt = {
    id: receipt.id ?? `rcpt_${ts}_${Math.random().toString(36).slice(2, 6)}`,
    action: receipt.action,
    executor: receipt.executor,
    status: receipt.status,
    summary: receipt.summary,
    timestamp: ts,
  };
  const nextReceipts = [entry, ...(mission.executionReceipts ?? [])].slice(0, 25);
  return {
    ...mission,
    executionReceipts: nextReceipts,
    updatedAt: ts,
  };
}

/**
 * Proposes a reusable capability candidate (`/command`) from a completed/verified
 * mission. Always checks existing built-in SKILL_CATALOG and user SlashCommands
 * first to prevent duplicates, and ALWAYS marks the proposal as `CANDIDATE`
 * (never auto-marked VERIFIED or ACCEPTED).
 */
export function proposeCapabilityCandidate(params: {
  mission: MissionRecord;
  existingCommands: SlashCommand[];
  customLabel?: string;
  customTrigger?: string;
  customTemplate?: string;
  now?: number;
}): { ok: boolean; candidate?: CapabilityCandidate; error?: string } {
  const { mission, existingCommands } = params;
  const execStage = mission.stages.find((s) => s.id === 'stage_execute');
  const hasEvidence =
    mission.state === 'VERIFIED' ||
    mission.acceptedByHuman ||
    execStage?.state === 'DONE' ||
    execStage?.state === 'VERIFIED' ||
    (mission.executionReceipts?.length ?? 0) > 0;

  if (!hasEvidence) {
    return {
      ok: false,
      error: 'Cần có ít nhất một kết quả thực thi hoặc kiểm chứng thật trước khi đúc kết năng lực tái sử dụng.',
    };
  }

  const now = params.now ?? Date.now();
  const label = (params.customLabel || mission.title || 'Quy trình tái sử dụng').trim();
  const baseSlug = normalizeViText(label)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22) || 'mission';

  const rawTrigger = (params.customTrigger || `/${baseSlug}`).trim().toLowerCase();
  const trigger = rawTrigger.startsWith('/') ? rawTrigger : `/${rawTrigger}`;

  const matchedCmd = existingCommands.find(
    (c) =>
      c.trigger.toLowerCase() === trigger ||
      normalizeViText(c.label) === normalizeViText(label),
  );
  const matchedSkill = SKILL_CATALOG.find(
    (s) => normalizeViText(s.name) === normalizeViText(label),
  );

  const duplicateOf = matchedCmd
    ? `Lệnh tắt có sẵn: ${matchedCmd.trigger} (${matchedCmd.label})`
    : matchedSkill
      ? `Kỹ năng gốc có sẵn: [${matchedSkill.groupId}] ${matchedSkill.name}`
      : null;

  const skillSummary = mission.selectedSkillIds
    .map((id) => SKILL_CATALOG.find((s) => s.id === id)?.name ?? id)
    .join(', ');

  const defaultTemplate = [
    `Thực hiện quy trình "${label}" theo chuẩn RON-SHO (${getExperienceModeSpec(mission.mode).code}):`,
    skillSummary ? `- Áp dụng kỹ năng: ${skillSummary}` : null,
    '- Kiểm tra tài liệu hiện tại và nguồn Notebook trước khi tạo mới.',
    '- Trình bày rõ kết quả, bằng chứng xác thực và điểm cần con người phê duyệt.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    ok: true,
    candidate: {
      id: `cand_${now}`,
      trigger,
      label,
      description: `[CANDIDATE từ ${mission.workId}] Đề xuất tái sử dụng — chưa kiểm chứng độc lập.`,
      template: (params.customTemplate || defaultTemplate).trim(),
      status: 'CANDIDATE',
      duplicateOf,
      sourceWorkId: mission.workId,
      createdAt: now,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 11. Fork AI Chat Thread While Preserving Context                           */
/* -------------------------------------------------------------------------- */

export function forkSessionFromMessage(params: {
  sourceSession: Session;
  messageId: string;
  newSessionId: string;
  idFactory?: (index: number) => string;
  now?: number;
}): Session | null {
  const { sourceSession, messageId, newSessionId, idFactory } = params;
  const targetIdx = sourceSession.messages.findIndex((m) => m.id === messageId);
  if (targetIdx < 0) return null;

  const now = params.now ?? Date.now();
  const baseTitle = (sourceSession.title || 'Hội thoại Co-Pilot')
    .replace(/^Nhánh\s*·\s*/i, '')
    .trim();
  const rawTitle = `Nhánh · ${baseTitle || 'Hội thoại Co-Pilot'}`;
  const title = rawTitle.length > 64 ? `${rawTitle.slice(0, 63).trimEnd()}…` : rawTitle;

  const clonedMessages = sourceSession.messages.slice(0, targetIdx + 1).map((msg, idx) => ({
    ...msg,
    id: idFactory ? idFactory(idx) : `${newSessionId}_m${idx}`,
    attachments: msg.attachments ? msg.attachments.map((a) => ({ ...a })) : undefined,
    groundingSources: msg.groundingSources
      ? msg.groundingSources.map((g) => ({ ...g }))
      : undefined,
    groundingQueries: msg.groundingQueries ? [...msg.groundingQueries] : undefined,
    followUps: msg.followUps ? [...msg.followUps] : undefined,
    toolSteps: msg.toolSteps
      ? msg.toolSteps.map((s) => ({ ...s, params: { ...s.params } }))
      : undefined,
    artifactIds: msg.artifactIds ? [...msg.artifactIds] : undefined,
  }));

  return {
    id: newSessionId,
    title,
    projectId: sourceSession.projectId,
    pinned: false,
    messages: clonedMessages,
    draft: '',
    model: sourceSession.model,
    roleId: sourceSession.roleId,
    webSearchEnabled: sourceSession.webSearchEnabled,
    strictSourcesOnly: sourceSession.strictSourcesOnly,
    activeContextIds: [...sourceSession.activeContextIds],
    experienceMode: sourceSession.experienceMode,
    activeSkillId: sourceSession.activeSkillId ?? null,
    includeActivePageContext: sourceSession.includeActivePageContext,
    createdAt: now,
    updatedAt: now,
  };
}


