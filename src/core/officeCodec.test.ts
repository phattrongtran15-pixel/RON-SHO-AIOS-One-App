import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExcelUint8Array,
  buildSafeSheetRange,
  buildWordDocxBlob,
  extractSlidesFromPresentation,
  gridToMarkdownTable,
  markdownTableToGrid,
  parseExcelArrayBuffer,
  parseMarkdownToDocBlocks,
  parseMarkdownToSlideSpecs,
  slidesToMarkdown,
} from './officeCodec';

describe('RON-SHO Office & Google Workspace Codec', () => {
  it('safely quotes Google Sheets tab names with spaces, Vietnamese diacritics, and apostrophes', () => {
    assert.equal(
      buildSafeSheetRange("Báo cáo Q1'26", 'A1:F20'),
      "'Báo cáo Q1''26'!A1:F20",
    );
    assert.equal(buildSafeSheetRange('DoanhThu', 'A1'), "'DoanhThu'!A1");
  });

  it('round-trips 2D grids to Markdown tables and back without losing columns', () => {
    const grid = [
      ['Hạng mục', 'Ngân sách', 'Trạng thái'],
      ['Hạ tầng Cloud', '12.000.000 đ', 'Đã duyệt'],
      ['Thiết kế UI', '8.500.000 đ', 'Đang chạy'],
    ];
    const md = gridToMarkdownTable(grid);
    assert.ok(md.includes('| Hạng mục | Ngân sách | Trạng thái |'));
    assert.ok(md.includes('| :--- | :--- | :--- |'));

    const parsed = markdownTableToGrid(md);
    assert.deepEqual(parsed, grid);
  });

  it('serializes and re-parses real multi-sheet Excel (.xlsx) workbooks cleanly', () => {
    const buffer = buildExcelUint8Array([
      {
        name: 'KeHoachQ1',
        rows: [
          ['Mục tiêu', 'Phụ trách', 'Tiến độ'],
          ['Ra mắt One-App', 'Ron', '95%'],
          ['Tích hợp Drive', 'Team', '100%'],
        ],
      },
      {
        name: 'ChiPhi',
        rows: [
          ['Khoản mục', 'Số tiền'],
          ['Cloud Run', '2500000'],
        ],
      },
    ]);

    assert.ok(buffer.byteLength > 200);
    const decoded = parseExcelArrayBuffer(buffer, 'ke-hoach.xlsx');
    assert.equal(decoded.sheets.length, 2);
    assert.equal(decoded.sheets[0].name, 'KeHoachQ1');
    assert.equal(decoded.sheets[0].rows[1][0], 'Ra mắt One-App');
    assert.equal(decoded.sheets[1].name, 'ChiPhi');
    assert.equal(decoded.sheets[1].rows[1][1], '2500000');
  });

  it('parses Markdown into Word blocks and generates a real non-empty .docx Blob', async () => {
    const md = [
      '# Báo cáo dự án tháng 12',
      'Tóm tắt tình hình triển khai thực tế.',
      '## Kết quả chính',
      '- Hoàn tất tích hợp Google Workspace',
      '- Hỗ trợ nhập xuất Excel và Word',
      '| Hạng mục | Trạng thái |',
      '| :--- | :--- |',
      '| Drive | Xong |',
    ].join('\n');

    const blocks = parseMarkdownToDocBlocks(md);
    assert.equal(blocks[0].type, 'h1');
    assert.ok(blocks.some((b) => b.type === 'bullet'));
    assert.ok(blocks.some((b) => b.type === 'table' && b.rows?.length === 2));

    const blob = await buildWordDocxBlob('Báo cáo dự án', md);
    assert.ok(blob.size > 500);
  });

  it('extracts Google Slides presentations and converts Markdown into slide decks', () => {
    const specs = parseMarkdownToSlideSpecs(
      'Lộ trình 2026',
      '## Mục tiêu Q1\n- Tăng tốc quy trình\n- Chuẩn hóa dữ liệu\n## Mục tiêu Q2\n- Tự động hóa báo cáo',
    );
    assert.equal(specs.length, 2);
    assert.equal(specs[0].title, 'Mục tiêu Q1');
    assert.equal(specs[0].bullets.length, 2);

    const mockPresentation = {
      presentationId: 'pres_123',
      title: 'Pitch Deck Q1',
      slides: [
        {
          objectId: 's1',
          pageElements: [
            {
              shape: {
                placeholder: { type: 'TITLE' },
                text: { textElements: [{ textRun: { content: 'Tổng quan sản phẩm\n' } }] },
              },
            },
            {
              shape: {
                placeholder: { type: 'BODY' },
                text: {
                  textElements: [
                    { textRun: { content: 'Điểm mạnh 1\nĐiểm mạnh 2\n' } },
                  ],
                },
              },
            },
          ],
        },
      ],
    };

    const slides = extractSlidesFromPresentation(mockPresentation);
    assert.equal(slides.length, 1);
    assert.equal(slides[0].title, 'Tổng quan sản phẩm');
    assert.deepEqual(slides[0].bodyLines, ['Điểm mạnh 1', 'Điểm mạnh 2']);

    const md = slidesToMarkdown('Pitch Deck Q1', slides);
    assert.ok(md.includes('## Slide 1: Tổng quan sản phẩm'));
    assert.ok(md.includes('- Điểm mạnh 1'));
  });
});
