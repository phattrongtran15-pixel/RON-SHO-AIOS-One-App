import {
  gridToMarkdownTable,
  parseExcelArrayBuffer,
  parseWordArrayBuffer,
} from './officeCodec';

export async function extractTextFromFile(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'pdf' || file.type === 'application/pdf') {
    return extractPdfText(file);
  }

  if (
    ext === 'xlsx' ||
    ext === 'xls' ||
    file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    file.type === 'application/vnd.ms-excel'
  ) {
    const buffer = await file.arrayBuffer();
    const workbook = parseExcelArrayBuffer(buffer, file.name);
    return workbook.sheets
      .map((sheet) => {
        const tableMd = gridToMarkdownTable(sheet.rows);
        return `### Trang tính: ${sheet.name}\n\n${tableMd || '*(Trang tính trống)*'}`;
      })
      .join('\n\n');
  }

  if (
    ext === 'docx' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const buffer = await file.arrayBuffer();
    const parsed = await parseWordArrayBuffer(buffer);
    return parsed.text || '(Tệp Word không có nội dung văn bản có thể trích xuất.)';
  }

  return await file.text();
}

async function extractPdfText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();

    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageStr = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageStr) {
        pages.push(`[Trang ${i}]\n${pageStr}`);
      }
    }

    if (pages.length > 0) {
      return pages.join('\n\n');
    }
    return '(Không tìm thấy lớp văn bản có thể trích xuất trong tệp PDF này — có thể là PDF dạng ảnh quét.)';
  } catch {
    // Fallback lightweight printable text extraction if PDF worker is restricted
    const raw = new TextDecoder('latin1').decode(buffer);
    const matches = raw.match(/\(([^()]{3,200})\)/g);
    if (matches && matches.length > 0) {
      return matches
        .map((m) => m.slice(1, -1))
        .join(' ')
        .replace(/\s+/g, ' ')
        .slice(0, 30000);
    }
    throw new Error('Không thể trích xuất văn bản từ tệp PDF này trên trình duyệt.');
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp đính kèm.'));
    reader.readAsDataURL(file);
  });
}
