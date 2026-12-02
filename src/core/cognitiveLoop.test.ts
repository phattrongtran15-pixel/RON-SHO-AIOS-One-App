import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultiLayerCognitiveInstruction,
  parseMultiLayerResponse,
} from './cognitiveLoop';

test('buildMultiLayerCognitiveInstruction includes all 3 GP-07 layers and persona', () => {
  const prompt = buildMultiLayerCognitiveInstruction('Cố vấn Vận hành');
  assert.match(prompt, /Cố vấn Vận hành/);
  assert.match(prompt, /\[TẦNG 1: NHẬP VAI PHÂN TÍCH\]/);
  assert.match(prompt, /\[TẦNG 2: TỰ PHẢN BIỆN GP-07\]/);
  assert.match(prompt, /\[TẦNG 3: KẾT LUẬN CHỐT\]/);
});

test('parseMultiLayerResponse extracts 3 structured layers and confidence score', () => {
  const raw = `[TẦNG 1: NHẬP VAI PHÂN TÍCH]
Đề xuất tăng ngân sách marketing lên gấp đôi.

[TẦNG 2: TỰ PHẢN BIỆN GP-07]
Giả định ẩn chưa kiểm chứng: CAC có thể tăng mạnh khi mở rộng quá nhanh.

[TẦNG 3: KẾT LUẬN CHỐT]
Thử nghiệm tăng 25% ngân sách trong 7 ngày và đo CAC trước khi mở rộng tiếp.
Mức độ tin cậy: 86% — Có bước kiểm chứng định lượng 7 ngày.`;

  const parsed = parseMultiLayerResponse(raw);
  assert.equal(parsed.trace.hasStructuredLayers, true);
  assert.match(parsed.trace.layer1Analysis, /tăng ngân sách marketing/);
  assert.match(parsed.trace.layer2Critique, /CAC có thể tăng mạnh/);
  assert.match(parsed.displayContent, /Thử nghiệm tăng 25%/);
  assert.equal(parsed.trace.confidencePct, 86);
  assert.equal(parsed.trace.confidenceLabel, 'Cao');
});

test('parseMultiLayerResponse gracefully handles unstructured output without losing text', () => {
  const raw = 'Câu trả lời ngắn gọn không có thẻ tầng. Mức độ tin cậy: 45% — Thiếu dữ liệu gốc.';
  const parsed = parseMultiLayerResponse(raw);
  assert.equal(parsed.trace.hasStructuredLayers, false);
  assert.equal(parsed.displayContent, raw);
  assert.equal(parsed.trace.confidencePct, 45);
  assert.equal(parsed.trace.confidenceLabel, 'Cần kiểm chứng');
});
