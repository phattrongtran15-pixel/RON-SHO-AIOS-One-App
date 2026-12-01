import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

export interface ParsedSheetData {
  name: string;
  rows: string[][];
}

export interface ParsedExcelWorkbook {
  fileName: string;
  sheets: ParsedSheetData[];
}

export interface DocBlock {
  type: 'h1' | 'h2' | 'h3' | 'paragraph' | 'bullet' | 'table';
  text?: string;
  rows?: string[][];
}

export interface SlideSpec {
  title: string;
  bullets: string[];
}

export interface ExtractedGoogleSlide {
  objectId: string;
  index: number;
  title: string;
  bodyLines: string[];
}

/**
 * Safely quote a Google Sheets tab title for A1 notation (handles spaces, quotes, Vietnamese chars).
 */
export function buildSafeSheetRange(sheetTitle: string, cellRange = 'A1:Z100'): string {
  const cleanTitle = (sheetTitle || 'Sheet1').trim();
  const escaped = cleanTitle.replace(/'/g, "''");
  return `'${escaped}'!${cellRange}`;
}

/**
 * Normalize a 2D cell grid so all rows share the same column count.
 */
export function normalizeGrid(rows: string[][], minRows = 1, minCols = 1): string[][] {
  const maxCols = Math.max(
    minCols,
    ...rows.map((r) => (Array.isArray(r) ? r.length : 0)),
  );
  const normalized = rows.map((row) => {
    const out: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const val = row?.[c];
      out.push(val === undefined || val === null ? '' : String(val));
    }
    return out;
  });
  while (normalized.length < minRows) {
    normalized.push(Array.from({ length: maxCols }, () => ''));
  }
  return normalized;
}

/**
 * Convert a 2D cell grid into a clean GitHub-Flavored Markdown table.
 */
export function gridToMarkdownTable(rows: string[][]): string {
  const nonEmpty = rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  if (nonEmpty.length === 0) return '';
  const grid = normalizeGrid(nonEmpty, 1, 1);
  const esc = (cell: string) =>
    String(cell ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ')
      .trim();

  const header = grid[0].map((c, idx) => esc(c) || `Cột ${idx + 1}`);
  const sep = header.map(() => ':---');
  const body = grid.slice(1).map((r) => `| ${r.map(esc).join(' | ')} |`);
  return [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body,
  ].join('\n');
}

/**
 * Extract the first Markdown table from text into a 2D grid.
 */
export function markdownTableToGrid(markdown: string): string[][] {
  const lines = markdown.split(/\r?\n/);
  const rows: string[][] = [];
  let inTable = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('|') && line.endsWith('|') && line.length > 2) {
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      const isSeparator = cells.every((c) => /^:?-{2,}:?$/.test(c));
      if (isSeparator) {
        inTable = true;
        continue;
      }
      rows.push(cells);
      inTable = true;
    } else if (inTable && rows.length > 0) {
      break;
    }
  }
  return rows.length > 0 ? normalizeGrid(rows) : [];
}

/**
 * Parse a binary Excel workbook (.xlsx / .xls / .csv) into sheets with 2D string grids.
 */
export function parseExcelArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = 'workbook.xlsx',
): ParsedExcelWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: ParsedSheetData[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });
    const rows = aoa.map((r) =>
      Array.isArray(r) ? r.map((cell) => (cell === null || cell === undefined ? '' : String(cell))) : [],
    );
    return {
      name,
      rows: rows.length > 0 ? normalizeGrid(rows, 1, 1) : [['']],
    };
  });
  return {
    fileName,
    sheets: sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']] }],
  };
}

/**
 * Serialize one or more sheets into a real .xlsx binary Uint8Array.
 */
export function buildExcelUint8Array(sheets: ParsedSheetData[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']] }];
  safeSheets.forEach((sheet, idx) => {
    const rawName = (sheet.name || `Sheet${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || `Sheet${idx + 1}`;
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, rawName);
  });
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

/**
 * Parse a .docx Word file buffer into clean text and simple HTML preview using mammoth.
 */
export async function parseWordArrayBuffer(
  buffer: ArrayBuffer,
): Promise<{ text: string; html: string; warnings: string[] }> {
  const [textRes, htmlRes] = await Promise.all([
    mammoth.extractRawText({ arrayBuffer: buffer }),
    mammoth.convertToHtml({ arrayBuffer: buffer }),
  ]);
  const warnings = [...textRes.messages, ...htmlRes.messages]
    .map((m) => m.message)
    .filter(Boolean);
  return {
    text: textRes.value.trim(),
    html: htmlRes.value.trim(),
    warnings,
  };
}

/**
 * Parse Markdown into structured document blocks for Word (.docx) export.
 */
export function parseMarkdownToDocBlocks(markdown: string): DocBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Markdown table block
    if (line.startsWith('|') && line.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const grid = markdownTableToGrid(tableLines.join('\n'));
      if (grid.length > 0) {
        blocks.push({ type: 'table', rows: grid });
      }
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push({ type: 'h3', text: stripInlineMarkdown(line.slice(4)) });
    } else if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', text: stripInlineMarkdown(line.slice(3)) });
    } else if (line.startsWith('# ')) {
      blocks.push({ type: 'h1', text: stripInlineMarkdown(line.slice(2)) });
    } else if (/^[-*+]\s+/.test(line)) {
      blocks.push({
        type: 'bullet',
        text: stripInlineMarkdown(line.replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '')),
      });
    } else {
      blocks.push({ type: 'paragraph', text: stripInlineMarkdown(line) });
    }
    i++;
  }
  return blocks;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

/**
 * Generate a real Microsoft Word (.docx) Blob from a title and Markdown content.
 */
export async function buildWordDocxBlob(title: string, markdown: string): Promise<Blob> {
  const blocks = parseMarkdownToDocBlocks(markdown);
  const children: Array<Paragraph | Table> = [];

  if (title.trim()) {
    children.push(
      new Paragraph({
        text: title.trim(),
        heading: HeadingLevel.TITLE,
        spacing: { after: 240 },
      }),
    );
  }

  for (const block of blocks) {
    if (block.type === 'h1') {
      children.push(
        new Paragraph({
          text: block.text ?? '',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 120 },
        }),
      );
    } else if (block.type === 'h2') {
      children.push(
        new Paragraph({
          text: block.text ?? '',
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 },
        }),
      );
    } else if (block.type === 'h3') {
      children.push(
        new Paragraph({
          text: block.text ?? '',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 160, after: 80 },
        }),
      );
    } else if (block.type === 'bullet') {
      children.push(
        new Paragraph({
          text: block.text ?? '',
          bullet: { level: 0 },
          spacing: { after: 60 },
        }),
      );
    } else if (block.type === 'table' && block.rows && block.rows.length > 0) {
      const tableRows = block.rows.map(
        (row, rowIdx) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  width: { size: Math.floor(100 / Math.max(1, row.length)), type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      children: [
                        new TextRun({
                          text: cell,
                          bold: rowIdx === 0,
                        }),
                      ],
                    }),
                  ],
                }),
            ),
          }),
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        }),
      );
      children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else if (block.text) {
      children.push(
        new Paragraph({
          text: block.text,
          spacing: { after: 120 },
        }),
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });
  return await Packer.toBlob(doc);
}

/**
 * Convert a Markdown document into slide specifications for Google Slides creation.
 */
export function parseMarkdownToSlideSpecs(docTitle: string, markdown: string): SlideSpec[] {
  const blocks = parseMarkdownToDocBlocks(markdown);
  const slides: SlideSpec[] = [];
  let current: SlideSpec | null = null;

  for (const b of blocks) {
    if (b.type === 'h1' || b.type === 'h2') {
      if (current) slides.push(current);
      current = { title: b.text || 'Slide', bullets: [] };
    } else if (b.type === 'h3' || b.type === 'bullet' || b.type === 'paragraph') {
      if (!current) {
        current = { title: docTitle.trim() || 'Tổng quan', bullets: [] };
      }
      if (b.text && current.bullets.length < 7) {
        current.bullets.push(b.text.slice(0, 220));
      }
    } else if (b.type === 'table' && b.rows && b.rows.length > 0) {
      if (!current) {
        current = { title: docTitle.trim() || 'Bảng dữ liệu', bullets: [] };
      }
      const preview = b.rows
        .slice(0, 4)
        .map((r) => r.join(' · '))
        .join(' | ');
      if (preview) current.bullets.push(preview.slice(0, 220));
    }
  }

  if (current) slides.push(current);
  if (slides.length === 0) {
    slides.push({
      title: docTitle.trim() || 'Trình bày mới',
      bullets: ['Nội dung được tạo từ RON-SHO Workspace'],
    });
  }
  return slides.slice(0, 15);
}

/**
 * Extract readable slide titles and text elements from a Google Slides API v1 Presentation response.
 */
export function extractSlidesFromPresentation(
  presentation: Record<string, unknown>,
): ExtractedGoogleSlide[] {
  const rawSlides = Array.isArray(presentation?.slides)
    ? (presentation.slides as Array<Record<string, unknown>>)
    : [];

  return rawSlides.map((slide, idx) => {
    const objectId = String(slide.objectId ?? `slide_${idx + 1}`);
    const pageElements = Array.isArray(slide.pageElements)
      ? (slide.pageElements as Array<Record<string, unknown>>)
      : [];

    let title = '';
    const bodyLines: string[] = [];

    for (const el of pageElements) {
      const shape = el.shape as Record<string, unknown> | undefined;
      const textObj = shape?.text as Record<string, unknown> | undefined;
      const textElements = Array.isArray(textObj?.textElements)
        ? (textObj.textElements as Array<Record<string, unknown>>)
        : [];

      const text = textElements
        .map((te) => {
          const run = te.textRun as Record<string, unknown> | undefined;
          return typeof run?.content === 'string' ? run.content : '';
        })
        .join('')
        .replace(/\r/g, '')
        .trim();

      if (!text) continue;

      const placeholder = shape?.placeholder as Record<string, unknown> | undefined;
      const placeholderType = String(placeholder?.type ?? '');

      if (
        !title &&
        (placeholderType === 'TITLE' || placeholderType === 'CENTERED_TITLE')
      ) {
        title = text.replace(/\n+/g, ' ').trim();
      } else {
        for (const line of text.split('\n')) {
          const trimmed = line.trim();
          if (trimmed) bodyLines.push(trimmed);
        }
      }
    }

    if (!title && bodyLines.length > 0) {
      title = bodyLines.shift() ?? `Slide ${idx + 1}`;
    }

    return {
      objectId,
      index: idx + 1,
      title: title || `Slide ${idx + 1}`,
      bodyLines,
    };
  });
}

/**
 * Format extracted Google Slides deck into clean Markdown for RON-SHO Document Canvas.
 */
export function slidesToMarkdown(deckTitle: string, slides: ExtractedGoogleSlide[]): string {
  const sections = slides.map((s) => {
    const bullets =
      s.bodyLines.length > 0
        ? s.bodyLines.map((line) => `- ${line}`).join('\n')
        : '- *(Slide chưa có nội dung văn bản)*';
    return `## Slide ${s.index}: ${s.title}\n\n${bullets}`;
  });
  return `> Nguồn: Google Slides — **${deckTitle}** (${slides.length} slide)\n\n${sections.join('\n\n')}`;
}
