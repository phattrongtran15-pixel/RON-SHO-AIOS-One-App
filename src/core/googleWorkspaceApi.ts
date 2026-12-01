import {
  buildSafeSheetRange,
  extractSlidesFromPresentation,
  type ExtractedGoogleSlide,
  type SlideSpec,
} from './officeCodec';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export type DriveFileFilter =
  | 'all'
  | 'sheets'
  | 'slides'
  | 'docs'
  | 'excel'
  | 'word';

export interface GoogleSpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: Array<{ sheetId: number; title: string; rowCount?: number; columnCount?: number }>;
}

export interface GooglePresentationSummary {
  presentationId: string;
  title: string;
  slides: ExtractedGoogleSlide[];
}

export const MIME_TYPES = {
  GOOGLE_SHEET: 'application/vnd.google-apps.spreadsheet',
  GOOGLE_SLIDE: 'application/vnd.google-apps.presentation',
  GOOGLE_DOC: 'application/vnd.google-apps.document',
  EXCEL_XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  EXCEL_XLS: 'application/vnd.ms-excel',
  WORD_DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  WORD_DOC: 'application/msword',
} as const;

export function getDriveFileKindLabel(mimeType: string): string {
  switch (mimeType) {
    case MIME_TYPES.GOOGLE_SHEET:
      return 'Google Sheets';
    case MIME_TYPES.GOOGLE_SLIDE:
      return 'Google Slides';
    case MIME_TYPES.GOOGLE_DOC:
      return 'Google Docs';
    case MIME_TYPES.EXCEL_XLSX:
    case MIME_TYPES.EXCEL_XLS:
      return 'Excel';
    case MIME_TYPES.WORD_DOCX:
    case MIME_TYPES.WORD_DOC:
      return 'Word';
    case 'application/pdf':
      return 'PDF';
    default:
      return mimeType.includes('folder') ? 'Thư mục' : 'Tệp Drive';
  }
}

async function googleApiFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let errDetail = `${res.status} ${res.statusText}`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json?.error?.message) errDetail = json.error.message;
    } catch {
      // keep status text
    }
    if (res.status === 401) {
      throw new Error('Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại bằng Google.');
    }
    throw new Error(`Google Workspace API lỗi: ${errDetail}`);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

export async function listDriveFiles(
  accessToken: string,
  opts: { query?: string; filter?: DriveFileFilter; pageSize?: number } = {},
): Promise<DriveFileItem[]> {
  const conditions: string[] = ['trashed = false'];
  const filter = opts.filter ?? 'all';

  if (filter === 'sheets') {
    conditions.push(`mimeType = '${MIME_TYPES.GOOGLE_SHEET}'`);
  } else if (filter === 'slides') {
    conditions.push(`mimeType = '${MIME_TYPES.GOOGLE_SLIDE}'`);
  } else if (filter === 'docs') {
    conditions.push(`mimeType = '${MIME_TYPES.GOOGLE_DOC}'`);
  } else if (filter === 'excel') {
    conditions.push(
      `(mimeType = '${MIME_TYPES.EXCEL_XLSX}' or mimeType = '${MIME_TYPES.EXCEL_XLS}' or name contains '.xlsx' or name contains '.xls')`,
    );
  } else if (filter === 'word') {
    conditions.push(
      `(mimeType = '${MIME_TYPES.WORD_DOCX}' or mimeType = '${MIME_TYPES.WORD_DOC}' or name contains '.docx')`,
    );
  } else {
    conditions.push(
      `(mimeType = '${MIME_TYPES.GOOGLE_SHEET}' or mimeType = '${MIME_TYPES.GOOGLE_SLIDE}' or mimeType = '${MIME_TYPES.GOOGLE_DOC}' or mimeType = '${MIME_TYPES.EXCEL_XLSX}' or mimeType = '${MIME_TYPES.EXCEL_XLS}' or mimeType = '${MIME_TYPES.WORD_DOCX}' or mimeType = '${MIME_TYPES.WORD_DOC}' or mimeType = 'application/pdf' or mimeType = 'text/plain' or mimeType = 'text/markdown')`,
    );
  }

  const trimmed = (opts.query ?? '').trim();
  if (trimmed) {
    const escaped = trimmed.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    conditions.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: conditions.join(' and '),
    pageSize: String(opts.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,owners(displayName,emailAddress))',
  });

  const data = await googleApiFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
  );
  return data.files ?? [];
}

export async function exportGoogleDocAsText(
  accessToken: string,
  fileId: string,
  exportMime = 'text/plain',
): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exportMime)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Không thể xuất nội dung tệp Google Drive (${res.status}).`);
  }
  return await res.text();
}

export async function downloadDriveFileArrayBuffer(
  accessToken: string,
  fileId: string,
): Promise<ArrayBuffer> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Không thể tải tệp từ Google Drive (${res.status}).`);
  }
  return await res.arrayBuffer();
}

export async function uploadFileToDrive(
  accessToken: string,
  params: {
    name: string;
    mimeType: string;
    content: Blob | Uint8Array | string;
    convertToMimeType?: string;
  },
): Promise<DriveFileItem> {
  const metadata: Record<string, string> = {
    name: params.name,
  };
  if (params.convertToMimeType) {
    metadata.mimeType = params.convertToMimeType;
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  const fileBlob =
    params.content instanceof Blob
      ? params.content
      : new Blob(
          [
            params.content instanceof Uint8Array
              ? (params.content.buffer as ArrayBuffer)
              : params.content,
          ],
          { type: params.mimeType },
        );
  form.append('file', fileBlob);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Không thể tải tệp lên Google Drive (${res.status}): ${errText.slice(0, 160)}`);
  }
  return (await res.json()) as DriveFileItem;
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    },
  );
}

// ---------- Google Sheets API v4 ----------

export async function getSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string,
): Promise<GoogleSpreadsheetMeta> {
  const data = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken,
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Bảng tính không tiêu đề',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  cellRange = 'A1:Z100',
): Promise<string[][]> {
  const a1 = buildSafeSheetRange(sheetTitle, cellRange);
  const data = await googleApiFetch<{ values?: unknown[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(a1)}`,
    accessToken,
  );
  const raw = data.values ?? [];
  return raw.map((row) =>
    row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))),
  );
}

export async function updateSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  values: string[][],
  startCell = 'A1',
): Promise<{ updatedCells: number; updatedRange: string }> {
  const a1 = buildSafeSheetRange(sheetTitle, startCell);
  const data = await googleApiFetch<{
    updatedCells?: number;
    updatedRange?: string;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(a1)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: a1,
        majorDimension: 'ROWS',
        values,
      }),
    },
  );
  return {
    updatedCells: data.updatedCells ?? 0,
    updatedRange: data.updatedRange ?? a1,
  };
}

export async function createGoogleSpreadsheet(
  accessToken: string,
  title: string,
  initialSheetTitle: string,
  rows?: string[][],
): Promise<GoogleSpreadsheetMeta> {
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: title.trim() || 'Bảng tính RON-SHO' },
      sheets: [{ properties: { title: initialSheetTitle.trim() || 'DuLieu' } }],
    }),
  });

  const firstSheetTitle = created.sheets?.[0]?.properties?.title || initialSheetTitle || 'DuLieu';
  if (rows && rows.length > 0) {
    await updateSheetValues(accessToken, created.spreadsheetId, firstSheetTitle, rows, 'A1');
  }

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl: created.spreadsheetUrl,
    sheets: (created.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
    })),
  };
}

// ---------- Google Slides API v1 ----------

export async function getGooglePresentation(
  accessToken: string,
  presentationId: string,
): Promise<GooglePresentationSummary> {
  const raw = await googleApiFetch<Record<string, unknown>>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
    accessToken,
  );
  return {
    presentationId: String(raw.presentationId ?? presentationId),
    title: String(raw.title ?? 'Bản trình bày không tiêu đề'),
    slides: extractSlidesFromPresentation(raw),
  };
}

export async function createGooglePresentation(
  accessToken: string,
  title: string,
  slides: SlideSpec[],
): Promise<GooglePresentationSummary> {
  const created = await googleApiFetch<Record<string, unknown>>(
    'https://slides.googleapis.com/v1/presentations',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: title.trim() || 'Bản trình bày RON-SHO' }),
    },
  );

  const presentationId = String(created.presentationId ?? '');
  if (presentationId && slides.length > 0) {
    await appendSlidesToPresentation(accessToken, presentationId, slides);
  }
  return await getGooglePresentation(accessToken, presentationId);
}

export async function appendSlidesToPresentation(
  accessToken: string,
  presentationId: string,
  slides: SlideSpec[],
): Promise<void> {
  const requests: Array<Record<string, unknown>> = [];
  const ts = Date.now().toString(36);

  slides.forEach((slide, idx) => {
    const slideId = `ron_slide_${ts}_${idx}`;
    const titleId = `ron_title_${ts}_${idx}`;
    const bodyId = `ron_body_${ts}_${idx}`;

    requests.push({
      createSlide: {
        objectId: slideId,
        slideLayoutReference: { predefinedLayout: 'TITLE_AND_BODY' },
        placeholderIdMappings: [
          {
            layoutPlaceholder: { type: 'TITLE', index: 0 },
            objectId: titleId,
          },
          {
            layoutPlaceholder: { type: 'BODY', index: 0 },
            objectId: bodyId,
          },
        ],
      },
    });
    if (slide.title.trim()) {
      requests.push({
        insertText: {
          objectId: titleId,
          insertionIndex: 0,
          text: slide.title.trim(),
        },
      });
    }
    if (slide.bullets.length > 0) {
      requests.push({
        insertText: {
          objectId: bodyId,
          insertionIndex: 0,
          text: slide.bullets.join('\n'),
        },
      });
    }
  });

  if (requests.length === 0) return;

  await googleApiFetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    },
  );
}
