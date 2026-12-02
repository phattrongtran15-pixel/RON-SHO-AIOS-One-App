export interface MultiLayerTrace {
  enabled: boolean;
  layer1Analysis: string;
  layer2Critique: string;
  layer3Conclusion: string;
  confidencePct: number | null;
  confidenceLabel: 'Cao' | 'Trung bình' | 'Cần kiểm chứng';
  hasStructuredLayers: boolean;
}

const LAYER1_MARKER = '[TẦNG 1: NHẬP VAI PHÂN TÍCH]';
const LAYER2_MARKER = '[TẦNG 2: TỰ PHẢN BIỆN GP-07]';
const LAYER3_MARKER = '[TẦNG 3: KẾT LUẬN CHỐT]';

export function buildMultiLayerCognitiveInstruction(roleName?: string | null): string {
  const persona = (roleName || 'Trợ lý RON-SHO').trim();
  return [
    '=== CHẾ ĐỘ TƯ DUY ĐA LỚP (MULTI-LAYER COGNITIVE LOOP · GP-07) ===',
    `Bạn đang kích hoạt quy trình phản biện nội bộ 3 tầng với vai trò "${persona}".`,
    'BẮT BUỘC trình bày câu trả lời theo đúng 3 thẻ đánh dấu sau (giữ nguyên tên thẻ):',
    '',
    LAYER1_MARKER,
    '- Nhập vai chuyên môn, phân tích bài toán và đưa đề xuất ban đầu.',
    '',
    LAYER2_MARKER,
    '- Tự phản biện bản thân như chuyên gia GP-07: chỉ rõ giả định ẩn chưa kiểm chứng, lỗ hổng logic, điểm nghẽn vận hành hoặc kịch bản thất bại lớn nhất.',
    '',
    LAYER3_MARKER,
    '- Tổng hợp câu trả lời chốt cuối cùng đã vá các lỗ hổng ở Tầng 2, rõ ràng, thực thi được ngay.',
    '- Kết thúc bằng đúng 1 dòng: "Mức độ tin cậy: XX% — <lý do ngắn gọn>".',
  ].join('\n');
}

function extractConfidence(text: string): {
  pct: number | null;
  label: 'Cao' | 'Trung bình' | 'Cần kiểm chứng';
} {
  const match = text.match(/Mức độ tin cậy\s*[:：]\s*(\d{1,3})\s*%/i);
  if (!match) {
    return { pct: null, label: 'Trung bình' };
  }
  const raw = Number(match[1]);
  const pct = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : null;
  if (pct == null) return { pct: null, label: 'Trung bình' };
  if (pct >= 80) return { pct, label: 'Cao' };
  if (pct >= 55) return { pct, label: 'Trung bình' };
  return { pct, label: 'Cần kiểm chứng' };
}

export function parseMultiLayerResponse(rawContent: string): {
  displayContent: string;
  trace: MultiLayerTrace;
} {
  const normalized = (rawContent || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      displayContent: '',
      trace: {
        enabled: true,
        layer1Analysis: '',
        layer2Critique: '',
        layer3Conclusion: '',
        confidencePct: null,
        confidenceLabel: 'Cần kiểm chứng',
        hasStructuredLayers: false,
      },
    };
  }

  const i1 = normalized.indexOf(LAYER1_MARKER);
  const i2 = normalized.indexOf(LAYER2_MARKER);
  const i3 = normalized.indexOf(LAYER3_MARKER);

  if (i1 !== -1 && i2 !== -1 && i3 !== -1 && i1 < i2 && i2 < i3) {
    const layer1Analysis = normalized.slice(i1 + LAYER1_MARKER.length, i2).trim();
    const layer2Critique = normalized.slice(i2 + LAYER2_MARKER.length, i3).trim();
    const layer3Conclusion = normalized.slice(i3 + LAYER3_MARKER.length).trim();
    const conf = extractConfidence(layer3Conclusion || normalized);

    return {
      displayContent: layer3Conclusion || normalized,
      trace: {
        enabled: true,
        layer1Analysis,
        layer2Critique,
        layer3Conclusion,
        confidencePct: conf.pct,
        confidenceLabel: conf.label,
        hasStructuredLayers: true,
      },
    };
  }

  // Fallback when streaming or model skipped explicit markers
  const conf = extractConfidence(normalized);
  return {
    displayContent: normalized,
    trace: {
      enabled: true,
      layer1Analysis: '',
      layer2Critique: '',
      layer3Conclusion: normalized,
      confidencePct: conf.pct,
      confidenceLabel: conf.label,
      hasStructuredLayers: false,
    },
  };
}
