import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Plus,
  Presentation,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  appendSlidesToPresentation,
  createGooglePresentation,
  createGoogleSpreadsheet,
  downloadDriveFileArrayBuffer,
  exportGoogleDocAsText,
  getDriveFileKindLabel,
  getGooglePresentation,
  getSpreadsheetMeta,
  listDriveFiles,
  MIME_TYPES,
  readSheetValues,
  trashDriveFile,
  updateSheetValues,
  uploadFileToDrive,
  type DriveFileFilter,
  type DriveFileItem,
  type GooglePresentationSummary,
  type GoogleSpreadsheetMeta,
} from '../../core/googleWorkspaceApi';
import {
  buildExcelUint8Array,
  buildWordDocxBlob,
  gridToMarkdownTable,
  markdownTableToGrid,
  normalizeGrid,
  parseExcelArrayBuffer,
  parseMarkdownToDocBlocks,
  parseMarkdownToSlideSpecs,
  parseWordArrayBuffer,
  slidesToMarkdown,
  type ParsedSheetData,
} from '../../core/officeCodec';
import { formatViDateTime, stripAiContentMarkers } from '../../core/logic';
import type { WorkspacePage } from '../../core/types';
import {
  clearWorkspaceAccessToken,
  googleWorkspaceSignIn,
  subscribeWorkspaceAuth,
  workspaceSignOut,
} from '../../lib/firebase';

export type OfficeHubTab = 'drive' | 'sheets' | 'slides' | 'excel' | 'word';

interface WorkspaceOfficeHubProps {
  activePage: WorkspacePage | null;
  projectId: string | null;
  onCreatePage: (
    projectId?: string | null,
    initialTitle?: string,
    initialContent?: string,
  ) => Promise<WorkspacePage>;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onBackToDocument: () => void;
  onNotify: (msg: string) => void;
}

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

const SAMPLE_EXCEL_SHEETS: ParsedSheetData[] = [
  {
    name: 'KeHoachQ1',
    rows: [
      ['Hạng mục', 'Phụ trách', 'Ngân sách (VNĐ)', 'Trạng thái'],
      ['Triển khai Google Workspace', 'Ron', '15.000.000', 'Đang chạy'],
      ['Chuẩn hóa báo cáo Excel', 'Team Ops', '8.500.000', 'Hoàn tất'],
      ['Slide báo cáo Ban lãnh đạo', 'Team Product', '6.000.000', 'Chờ duyệt'],
    ],
  },
];

function slugifyFileName(raw: string, fallback: string): string {
  const slug = (raw || fallback)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return slug || fallback;
}

function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const GoogleSignInButton: React.FC<{
  onClick: () => void;
  loading: boolean;
}> = ({ onClick, loading }) => (
  <button
    type="button"
    data-testid="google-workspace-signin-btn"
    onClick={onClick}
    disabled={loading}
    className="gsi-material-button inline-flex min-h-[42px] items-center gap-3 rounded-lg border border-[#747775]/40 bg-white px-4 py-2 text-[14px] font-medium text-[#1f1f1f] shadow-sm transition-colors hover:bg-[#f8f9fa] disabled:opacity-60"
  >
    <span className="flex h-5 w-5 shrink-0 items-center justify-center">
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-[#4285F4]" />
      ) : (
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="block h-5 w-5"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
    </span>
    <span>Sign in with Google</span>
  </button>
);

export const WorkspaceOfficeHub: React.FC<WorkspaceOfficeHubProps> = ({
  activePage,
  projectId,
  onCreatePage,
  onUpdatePage,
  onBackToDocument,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<OfficeHubTab>('drive');

  // Google Workspace Auth state (token strictly in memory)
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Explicit user confirmation modal for ALL mutating/destructive Google Workspace actions
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Google Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveFilter, setDriveFilter] = useState<DriveFileFilter>('all');
  const [driveQuery, setDriveQuery] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Google Sheets state
  const [sheetIdInput, setSheetIdInput] = useState('');
  const [sheetMeta, setSheetMeta] = useState<GoogleSpreadsheetMeta | null>(null);
  const [selectedSheetTab, setSelectedSheetTab] = useState('');
  const [sheetGrid, setSheetGrid] = useState<string[][]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [newSheetTitle, setNewSheetTitle] = useState('');

  // Google Slides state
  const [slideIdInput, setSlideIdInput] = useState('');
  const [presentation, setPresentation] = useState<GooglePresentationSummary | null>(null);
  const [slideLoading, setSlideLoading] = useState(false);
  const [slideError, setSlideError] = useState<string | null>(null);
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [appendSlideTitle, setAppendSlideTitle] = useState('');
  const [appendSlideBullets, setAppendSlideBullets] = useState('');

  // Local Excel (.xlsx) state — works 100% offline too
  const [excelFileName, setExcelFileName] = useState('ke-hoach-q1.xlsx');
  const [excelSheets, setExcelSheets] = useState<ParsedSheetData[]>(SAMPLE_EXCEL_SHEETS);
  const [activeExcelSheetIdx, setActiveExcelSheetIdx] = useState(0);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Local Word (.docx) state — works 100% offline too
  const [wordFileName, setWordFileName] = useState(
    activePage?.title ? `${slugifyFileName(activePage.title, 'tai-lieu')}.docx` : 'tai-lieu.docx',
  );
  const [wordTitle, setWordTitle] = useState(activePage?.title || 'Tài liệu Word');
  const [wordText, setWordText] = useState(
    activePage?.content ? stripAiContentMarkers(activePage.content) : '',
  );
  const [wordWarnings, setWordWarnings] = useState<string[]>([]);
  const wordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeWorkspaceAuth((token, user) => {
      setAccessToken(token);
      setGoogleUser(user);
    });
  }, []);

  const needsAuth = !accessToken;

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleWorkspaceSignIn();
      setAccessToken(res.accessToken);
      setGoogleUser(res.user);
      onNotify(`Đã kết nối Google Workspace (${res.user.email || 'Google'}).`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không thể đăng nhập Google Workspace.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await workspaceSignOut();
    setDriveFiles([]);
    setSheetMeta(null);
    setSheetGrid([]);
    setPresentation(null);
    onNotify('Đã ngắt kết nối Google Workspace.');
  };

  const handleApiError = (err: unknown, setter?: (msg: string) => void) => {
    const msg = err instanceof Error ? err.message : 'Lỗi kết nối Google Workspace.';
    if (msg.includes('hết hạn') || msg.includes('401')) {
      clearWorkspaceAccessToken();
    }
    setter?.(msg);
    onNotify(msg);
  };

  // ---------- Google Drive handlers ----------
  const fetchDriveFiles = async (
    tokenOverride?: string,
    filterOverride?: DriveFileFilter,
    queryOverride?: string,
  ) => {
    const tok = tokenOverride ?? accessToken;
    if (!tok) return;
    setDriveLoading(true);
    setDriveError(null);
    try {
      const items = await listDriveFiles(tok, {
        filter: filterOverride ?? driveFilter,
        query: queryOverride ?? driveQuery,
        pageSize: 30,
      });
      setDriveFiles(items);
    } catch (err) {
      handleApiError(err, setDriveError);
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken && activeTab === 'drive') {
      void fetchDriveFiles(accessToken, driveFilter, driveQuery);
    }
  }, [accessToken, activeTab, driveFilter]);

  const handleImportDriveFileToDoc = async (file: DriveFileItem) => {
    if (!accessToken) return;
    setDriveLoading(true);
    try {
      let markdownBody = '';
      if (file.mimeType === MIME_TYPES.GOOGLE_SHEET) {
        const meta = await getSpreadsheetMeta(accessToken, file.id);
        const firstTab = meta.sheets[0]?.title;
        if (firstTab) {
          const rows = await readSheetValues(accessToken, file.id, firstTab);
          markdownBody = `> Nguồn: Google Sheets — **${meta.title}** (Trang tính: \`${firstTab}\`)\n\n${gridToMarkdownTable(rows) || '*(Trang tính trống)*'}`;
        }
      } else if (file.mimeType === MIME_TYPES.GOOGLE_SLIDE) {
        const pres = await getGooglePresentation(accessToken, file.id);
        markdownBody = slidesToMarkdown(pres.title, pres.slides);
      } else if (file.mimeType === MIME_TYPES.GOOGLE_DOC) {
        const text = await exportGoogleDocAsText(accessToken, file.id, 'text/plain');
        markdownBody = `> Nguồn: Google Docs — **${file.name}**\n\n${text.trim()}`;
      } else if (
        file.mimeType === MIME_TYPES.EXCEL_XLSX ||
        file.mimeType === MIME_TYPES.EXCEL_XLS ||
        /\.xlsx?$/i.test(file.name)
      ) {
        const buf = await downloadDriveFileArrayBuffer(accessToken, file.id);
        const wb = parseExcelArrayBuffer(buf, file.name);
        markdownBody = wb.sheets
          .map((s) => `## ${s.name}\n\n${gridToMarkdownTable(s.rows)}`)
          .join('\n\n');
      } else if (
        file.mimeType === MIME_TYPES.WORD_DOCX ||
        /\.docx$/i.test(file.name)
      ) {
        const buf = await downloadDriveFileArrayBuffer(accessToken, file.id);
        const parsed = await parseWordArrayBuffer(buf);
        markdownBody = `> Nguồn: Word trên Google Drive — **${file.name}**\n\n${parsed.text}`;
      } else {
        const buf = await downloadDriveFileArrayBuffer(accessToken, file.id);
        markdownBody = new TextDecoder('utf-8').decode(buf).slice(0, 40000);
      }

      await onCreatePage(projectId, file.name.replace(/\.(xlsx|xls|docx|md|txt)$/i, ''), markdownBody);
      onNotify(`Đã nhập “${file.name}” thành trang tài liệu trong RON-SHO.`);
      onBackToDocument();
    } catch (err) {
      handleApiError(err, setDriveError);
    } finally {
      setDriveLoading(false);
    }
  };

  const handleOpenDriveFileInSpecialistTab = async (file: DriveFileItem) => {
    if (!accessToken) return;
    if (file.mimeType === MIME_TYPES.GOOGLE_SHEET) {
      setSheetIdInput(file.id);
      setActiveTab('sheets');
      await loadSpreadsheet(file.id);
    } else if (file.mimeType === MIME_TYPES.GOOGLE_SLIDE) {
      setSlideIdInput(file.id);
      setActiveTab('slides');
      await loadPresentation(file.id);
    } else if (
      file.mimeType === MIME_TYPES.EXCEL_XLSX ||
      file.mimeType === MIME_TYPES.EXCEL_XLS ||
      /\.xlsx?$/i.test(file.name)
    ) {
      setDriveLoading(true);
      try {
        const buf = await downloadDriveFileArrayBuffer(accessToken, file.id);
        const wb = parseExcelArrayBuffer(buf, file.name);
        setExcelFileName(wb.fileName);
        setExcelSheets(wb.sheets);
        setActiveExcelSheetIdx(0);
        setActiveTab('excel');
        onNotify(`Đã mở tệp Excel “${file.name}” từ Google Drive.`);
      } catch (err) {
        handleApiError(err, setDriveError);
      } finally {
        setDriveLoading(false);
      }
    } else if (file.mimeType === MIME_TYPES.WORD_DOCX || /\.docx$/i.test(file.name)) {
      setDriveLoading(true);
      try {
        const buf = await downloadDriveFileArrayBuffer(accessToken, file.id);
        const parsed = await parseWordArrayBuffer(buf);
        setWordFileName(file.name);
        setWordTitle(file.name.replace(/\.docx$/i, ''));
        setWordText(parsed.text);
        setWordWarnings(parsed.warnings);
        setActiveTab('word');
        onNotify(`Đã mở tệp Word “${file.name}” từ Google Drive.`);
      } catch (err) {
        handleApiError(err, setDriveError);
      } finally {
        setDriveLoading(false);
      }
    } else {
      await handleImportDriveFileToDoc(file);
    }
  };

  const requestUploadActiveDocToDrive = (format: 'docx' | 'md') => {
    if (!accessToken || !activePage) return;
    const baseName = slugifyFileName(activePage.title, 'tai-lieu-ron-sho');
    const fileName = format === 'docx' ? `${baseName}.docx` : `${baseName}.md`;
    setPendingConfirm({
      title: `Tải tệp lên Google Drive?`,
      description: `Hệ thống sẽ tạo tệp mới “${fileName}” trên Google Drive của bạn từ trang tài liệu “${activePage.title || 'Trang chưa đặt tên'}”.`,
      confirmLabel: 'Xác nhận tải lên Drive',
      onConfirm: async () => {
        const cleanBody = stripAiContentMarkers(activePage.content);
        if (format === 'docx') {
          const blob = await buildWordDocxBlob(activePage.title || 'Tài liệu', cleanBody);
          await uploadFileToDrive(accessToken, {
            name: fileName,
            mimeType: MIME_TYPES.WORD_DOCX,
            content: blob,
          });
        } else {
          await uploadFileToDrive(accessToken, {
            name: fileName,
            mimeType: 'text/markdown',
            content: `# ${activePage.title || 'Tài liệu'}\n\n${cleanBody}`,
          });
        }
        onNotify(`Đã tải “${fileName}” lên Google Drive thành công.`);
        await fetchDriveFiles();
      },
    });
  };

  const requestTrashDriveFile = (file: DriveFileItem) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: `Chuyển tệp vào thùng rác Google Drive?`,
      description: `Bạn có chắc chắn muốn chuyển tệp “${file.name}” (${getDriveFileKindLabel(file.mimeType)}) vào thùng rác trên Google Drive?`,
      confirmLabel: 'Chuyển vào thùng rác',
      danger: true,
      onConfirm: async () => {
        await trashDriveFile(accessToken, file.id);
        onNotify(`Đã chuyển “${file.name}” vào thùng rác Google Drive.`);
        await fetchDriveFiles();
      },
    });
  };

  // ---------- Google Sheets handlers ----------
  const loadSpreadsheet = async (rawId: string) => {
    if (!accessToken || !rawId.trim()) return;
    const match = rawId.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const id = match ? match[1] : rawId.trim();
    setSheetLoading(true);
    setSheetError(null);
    try {
      const meta = await getSpreadsheetMeta(accessToken, id);
      setSheetMeta(meta);
      const firstTitle = meta.sheets[0]?.title ?? '';
      setSelectedSheetTab(firstTitle);
      if (firstTitle) {
        const values = await readSheetValues(accessToken, id, firstTitle);
        setSheetGrid(values.length > 0 ? normalizeGrid(values, 4, 4) : normalizeGrid([['', '', '', '']], 4, 4));
      } else {
        setSheetGrid(normalizeGrid([['', '', '', '']], 4, 4));
      }
      onNotify(`Đã mở bảng tính “${meta.title}” (${meta.sheets.length} trang tính).`);
    } catch (err) {
      handleApiError(err, setSheetError);
    } finally {
      setSheetLoading(false);
    }
  };

  const handleSwitchGoogleSheetTab = async (tabTitle: string) => {
    if (!accessToken || !sheetMeta) return;
    setSelectedSheetTab(tabTitle);
    setSheetLoading(true);
    setSheetError(null);
    try {
      const values = await readSheetValues(accessToken, sheetMeta.spreadsheetId, tabTitle);
      setSheetGrid(values.length > 0 ? normalizeGrid(values, 4, 4) : normalizeGrid([['', '', '', '']], 4, 4));
    } catch (err) {
      handleApiError(err, setSheetError);
    } finally {
      setSheetLoading(false);
    }
  };

  const requestSaveGoogleSheet = () => {
    if (!accessToken || !sheetMeta || !selectedSheetTab) return;
    const rowCount = sheetGrid.length;
    const colCount = sheetGrid[0]?.length ?? 0;
    setPendingConfirm({
      title: `Cập nhật dữ liệu lên Google Sheets?`,
      description: `Thao tác này sẽ ghi đè vùng dữ liệu bắt đầu từ ô A1 (${rowCount} hàng × ${colCount} cột) trên trang tính “${selectedSheetTab}” thuộc bảng tính “${sheetMeta.title}”.`,
      confirmLabel: 'Xác nhận lưu lên Google Sheets',
      onConfirm: async () => {
        const res = await updateSheetValues(
          accessToken,
          sheetMeta.spreadsheetId,
          selectedSheetTab,
          sheetGrid,
          'A1',
        );
        onNotify(`Đã lưu ${res.updatedCells} ô vào Google Sheets (${res.updatedRange}).`);
      },
    });
  };

  const requestCreateGoogleSheet = () => {
    if (!accessToken) return;
    const title = newSheetTitle.trim() || activePage?.title || 'Bảng tính RON-SHO';
    const currentExcel = excelSheets[activeExcelSheetIdx];
    const seedRows =
      (activePage ? markdownTableToGrid(activePage.content) : []).length > 0
        ? markdownTableToGrid(activePage!.content)
        : currentExcel?.rows ?? SAMPLE_EXCEL_SHEETS[0].rows;

    setPendingConfirm({
      title: `Tạo bảng tính Google Sheets mới?`,
      description: `Hệ thống sẽ tạo bảng tính mới có tên “${title}” trên Google Drive của bạn với ${seedRows.length} hàng dữ liệu khởi tạo.`,
      confirmLabel: 'Tạo Google Sheet mới',
      onConfirm: async () => {
        const created = await createGoogleSpreadsheet(accessToken, title, 'DuLieu', seedRows);
        setSheetMeta(created);
        setSheetIdInput(created.spreadsheetId);
        const firstTab = created.sheets[0]?.title ?? 'DuLieu';
        setSelectedSheetTab(firstTab);
        setSheetGrid(normalizeGrid(seedRows, 4, 4));
        setNewSheetTitle('');
        onNotify(`Đã tạo Google Sheet mới “${created.title}”.`);
      },
    });
  };

  // ---------- Google Slides handlers ----------
  const loadPresentation = async (rawId: string) => {
    if (!accessToken || !rawId.trim()) return;
    const match = rawId.match(/\/presentation\/d\/([a-zA-Z0-9-_]+)/);
    const id = match ? match[1] : rawId.trim();
    setSlideLoading(true);
    setSlideError(null);
    try {
      const pres = await getGooglePresentation(accessToken, id);
      setPresentation(pres);
      onNotify(`Đã mở Google Slides “${pres.title}” (${pres.slides.length} slide).`);
    } catch (err) {
      handleApiError(err, setSlideError);
    } finally {
      setSlideLoading(false);
    }
  };

  const requestCreateDeckFromActiveDoc = () => {
    if (!accessToken) return;
    const title = newDeckTitle.trim() || activePage?.title || 'Trình bày RON-SHO';
    const md = activePage?.content ? stripAiContentMarkers(activePage.content) : '';
    const specs = parseMarkdownToSlideSpecs(title, md);
    setPendingConfirm({
      title: `Tạo bản trình bày Google Slides mới?`,
      description: `Hệ thống sẽ tạo bản trình bày mới “${title}” trên Google Slides với ${specs.length} slide được tổng hợp từ tài liệu hiện tại.`,
      confirmLabel: 'Xác nhận tạo Google Slides',
      onConfirm: async () => {
        const created = await createGooglePresentation(accessToken, title, specs);
        setPresentation(created);
        setSlideIdInput(created.presentationId);
        setNewDeckTitle('');
        onNotify(`Đã tạo Google Slides “${created.title}” (${created.slides.length} slide).`);
      },
    });
  };

  const requestAppendSlide = () => {
    if (!accessToken || !presentation || !appendSlideTitle.trim()) return;
    const bullets = appendSlideBullets
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    setPendingConfirm({
      title: `Thêm slide mới vào “${presentation.title}”?`,
      description: `Hệ thống sẽ chèn thêm 1 slide có tiêu đề “${appendSlideTitle.trim()}” (${bullets.length} gạch đầu dòng) vào bản trình bày Google Slides đang mở.`,
      confirmLabel: 'Xác nhận thêm slide',
      onConfirm: async () => {
        await appendSlidesToPresentation(accessToken, presentation.presentationId, [
          { title: appendSlideTitle.trim(), bullets },
        ]);
        const refreshed = await getGooglePresentation(accessToken, presentation.presentationId);
        setPresentation(refreshed);
        setAppendSlideTitle('');
        setAppendSlideBullets('');
        onNotify(`Đã thêm slide mới vào “${refreshed.title}”.`);
      },
    });
  };

  // ---------- Local Excel (.xlsx) handlers ----------
  const activeExcelSheet = excelSheets[activeExcelSheetIdx] ?? excelSheets[0];

  const handleUploadLocalExcel = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const wb = parseExcelArrayBuffer(buf, file.name);
      setExcelFileName(wb.fileName);
      setExcelSheets(wb.sheets);
      setActiveExcelSheetIdx(0);
      onNotify(`Đã nạp tệp Excel “${file.name}” (${wb.sheets.length} trang tính).`);
    } catch {
      onNotify(`Không thể đọc tệp Excel “${file.name}”.`);
    }
  };

  const handleUpdateExcelCell = (rIdx: number, cIdx: number, val: string) => {
    setExcelSheets((prev) =>
      prev.map((sheet, idx) => {
        if (idx !== activeExcelSheetIdx) return sheet;
        const nextRows = sheet.rows.map((row, ri) =>
          ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row,
        );
        return { ...sheet, rows: nextRows };
      }),
    );
  };

  const handleAddExcelRow = () => {
    setExcelSheets((prev) =>
      prev.map((sheet, idx) => {
        if (idx !== activeExcelSheetIdx) return sheet;
        const cols = Math.max(1, sheet.rows[0]?.length ?? 4);
        return { ...sheet, rows: [...sheet.rows, Array.from({ length: cols }, () => '')] };
      }),
    );
  };

  const handleAddExcelCol = () => {
    setExcelSheets((prev) =>
      prev.map((sheet, idx) => {
        if (idx !== activeExcelSheetIdx) return sheet;
        return {
          ...sheet,
          rows: sheet.rows.map((row, ri) => [...row, ri === 0 ? `Cột ${row.length + 1}` : '']),
        };
      }),
    );
  };

  const handleDownloadExcel = (sheetsToExport: ParsedSheetData[], name: string) => {
    const bytes = buildExcelUint8Array(sheetsToExport);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: MIME_TYPES.EXCEL_XLSX });
    const safe = name.endsWith('.xlsx') ? name : `${slugifyFileName(name, 'bang-tinh')}.xlsx`;
    triggerDownloadBlob(blob, safe);
    onNotify(`Đã xuất tệp Excel “${safe}”.`);
  };

  const requestUploadExcelToDrive = () => {
    if (!accessToken) return;
    const safeName = excelFileName.endsWith('.xlsx')
      ? excelFileName
      : `${slugifyFileName(excelFileName, 'bang-tinh')}.xlsx`;
    setPendingConfirm({
      title: `Tải tệp Excel lên Google Drive?`,
      description: `Hệ thống sẽ tải tệp “${safeName}” (${excelSheets.length} trang tính) lên Google Drive của bạn.`,
      confirmLabel: 'Xác nhận tải lên Drive',
      onConfirm: async () => {
        const bytes = buildExcelUint8Array(excelSheets);
        await uploadFileToDrive(accessToken, {
          name: safeName,
          mimeType: MIME_TYPES.EXCEL_XLSX,
          content: bytes,
        });
        onNotify(`Đã tải tệp Excel “${safeName}” lên Google Drive.`);
      },
    });
  };

  const handleInsertTableIntoActiveDoc = async (title: string, rows: string[][]) => {
    const md = gridToMarkdownTable(rows);
    if (!md) {
      onNotify('Bảng đang trống, chưa có dữ liệu để chèn.');
      return;
    }
    const block = `\n\n### Bảng: ${title}\n\n${md}\n`;
    if (activePage) {
      await onUpdatePage(activePage.id, {
        content: `${activePage.content.trimEnd()}${block}`,
        updatedAt: Date.now(),
      });
      onNotify(`Đã chèn bảng “${title}” vào tài liệu “${activePage.title}”.`);
    } else {
      await onCreatePage(projectId, title, md);
      onNotify(`Đã tạo trang mới từ bảng “${title}”.`);
    }
    onBackToDocument();
  };

  // ---------- Local Word (.docx) handlers ----------
  const handleUploadLocalWord = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseWordArrayBuffer(buf);
      setWordFileName(file.name);
      setWordTitle(file.name.replace(/\.docx$/i, ''));
      setWordText(parsed.text);
      setWordWarnings(parsed.warnings);
      onNotify(`Đã đọc tệp Word “${file.name}” (${parsed.text.length} ký tự).`);
    } catch {
      onNotify(`Không thể đọc tệp Word “${file.name}”. Hãy kiểm tra định dạng .docx.`);
    }
  };

  const handleDownloadWord = async () => {
    try {
      const blob = await buildWordDocxBlob(wordTitle || 'Tài liệu Word', wordText);
      const safe = wordFileName.endsWith('.docx')
        ? wordFileName
        : `${slugifyFileName(wordTitle, 'tai-lieu')}.docx`;
      triggerDownloadBlob(blob, safe);
      onNotify(`Đã xuất tệp Microsoft Word “${safe}”.`);
    } catch {
      onNotify('Không thể tạo tệp Word (.docx).');
    }
  };

  const requestUploadWordToDrive = () => {
    if (!accessToken) return;
    const safeName = wordFileName.endsWith('.docx')
      ? wordFileName
      : `${slugifyFileName(wordTitle, 'tai-lieu')}.docx`;
    setPendingConfirm({
      title: `Tải tệp Word (.docx) lên Google Drive?`,
      description: `Hệ thống sẽ tạo tệp Word “${safeName}” trên Google Drive của bạn từ nội dung hiện tại.`,
      confirmLabel: 'Xác nhận tải lên Drive',
      onConfirm: async () => {
        const blob = await buildWordDocxBlob(wordTitle || 'Tài liệu Word', wordText);
        await uploadFileToDrive(accessToken, {
          name: safeName,
          mimeType: MIME_TYPES.WORD_DOCX,
          content: blob,
        });
        onNotify(`Đã tải tệp Word “${safeName}” lên Google Drive.`);
      },
    });
  };

  const wordPreviewBlocks = useMemo(() => parseMarkdownToDocBlocks(wordText), [wordText]);

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err);
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const driveSheetsList = useMemo(
    () => driveFiles.filter((f) => f.mimeType === MIME_TYPES.GOOGLE_SHEET),
    [driveFiles],
  );
  const driveSlidesList = useMemo(
    () => driveFiles.filter((f) => f.mimeType === MIME_TYPES.GOOGLE_SLIDE),
    [driveFiles],
  );

  const renderAuthGate = (productLabel: string, detail: string) => (
    <div
      data-testid="google-workspace-auth-gate"
      className="mx-auto my-8 max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-7 text-center"
    >
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--accent-primary)]">
        <HardDrive className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <h2 className="font-editorial mt-4 text-xl font-bold text-[var(--text-primary)]">
        Kết nối {productLabel}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{detail}</p>
      <div className="mt-6 flex justify-center">
        <GoogleSignInButton onClick={() => void handleGoogleLogin()} loading={isLoggingIn} />
      </div>
      <p className="mt-4 text-xs text-[var(--text-muted)]">
        Mọi thao tác tạo mới, chỉnh sửa hoặc xóa trên Google Workspace đều yêu cầu xác nhận rõ ràng từ bạn.
      </p>
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToDocument}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Tài liệu</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-editorial truncate text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Google Workspace &amp; Office Suite
            </h1>
            <p className="truncate text-xs text-[var(--text-muted)]">
              Google Drive · Google Sheets · Google Slides · Microsoft Excel (.xlsx) · Word (.docx)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {needsAuth ? (
            <GoogleSignInButton onClick={() => void handleGoogleLogin()} loading={isLoggingIn} />
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="max-w-[180px] truncate font-medium text-[var(--text-primary)]">
                {googleUser?.email || 'Đã kết nối Google'}
              </span>
              <button
                type="button"
                onClick={() => void handleGoogleLogout()}
                aria-label="Ngắt kết nối Google Workspace"
                title="Đăng xuất Google"
                className="ml-1 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 5-Tab Bar */}
      <nav
        aria-label="Công cụ Google Workspace và Office"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 px-4 py-1.5 md:px-6"
      >
        {(
          [
            { id: 'drive', label: 'Google Drive', icon: HardDrive },
            { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
            { id: 'slides', label: 'Google Slides', icon: Presentation },
            { id: 'excel', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
            { id: 'word', label: 'Word (.docx)', icon: FileText },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`office-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
        <div className="mx-auto max-w-6xl">
          {/* TAB 1: GOOGLE DRIVE */}
          {activeTab === 'drive' && (
            needsAuth ? (
              renderAuthGate(
                'Google Drive',
                'Đăng nhập bằng Google để duyệt, tìm kiếm, nhập tệp Drive (Sheets, Slides, Docs, Excel, Word) vào không gian làm việc và tải tài liệu lên Drive.',
              )
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5">
                    <Search className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void fetchDriveFiles();
                      }}
                      placeholder="Tìm kiếm tệp trên Google Drive theo tên…"
                      aria-label="Tìm kiếm tệp trên Google Drive"
                      className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void fetchDriveFiles()}
                      className="rounded-[6px] bg-[var(--bg-hover)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90"
                    >
                      Tìm
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activePage && (
                      <>
                        <button
                          type="button"
                          onClick={() => requestUploadActiveDocToDrive('docx')}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
                        >
                          <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Tải trang lên Drive (.docx)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => requestUploadActiveDocToDrive('md')}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Tải .md</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void fetchDriveFiles()}
                      disabled={driveLoading}
                      aria-label="Làm mới danh sách Google Drive"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Filter row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'sheets', label: 'Google Sheets' },
                      { id: 'slides', label: 'Google Slides' },
                      { id: 'docs', label: 'Google Docs' },
                      { id: 'excel', label: 'Excel (.xlsx)' },
                      { id: 'word', label: 'Word (.docx)' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDriveFilter(f.id)}
                      className={`rounded-[7px] border px-2.5 py-1 text-xs transition-colors ${
                        driveFilter === f.id
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 font-medium text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {driveError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
                    {driveError}
                  </div>
                )}

                {driveLoading ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang tải danh sách tệp từ Google Drive…</span>
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-12 text-center text-xs text-[var(--text-muted)]">
                    Không tìm thấy tệp phù hợp trên Google Drive.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 text-[11px] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Tên tệp</th>
                          <th className="px-3 py-2.5 font-medium">Loại</th>
                          <th className="hidden px-3 py-2.5 font-medium md:table-cell">Cập nhật</th>
                          <th className="px-4 py-2.5 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {driveFiles.map((file) => (
                          <tr key={file.id} className="hover:bg-[var(--bg-hover)]/50">
                            <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">
                              <div className="max-w-[320px] truncate">{file.name}</div>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                              {getDriveFileKindLabel(file.mimeType)}
                            </td>
                            <td className="hidden px-3 py-2.5 text-[var(--text-muted)] md:table-cell">
                              {file.modifiedTime
                                ? formatViDateTime(new Date(file.modifiedTime).getTime())
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenDriveFileInSpecialistTab(file)}
                                  className="rounded-[6px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                                >
                                  Mở
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleImportDriveFileToDoc(file)}
                                  className="rounded-[6px] bg-[var(--accent-primary)]/12 px-2 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20"
                                >
                                  Nhập trang
                                </button>
                                {file.webViewLink && (
                                  <a
                                    href={file.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Mở ${file.name} trên Google Drive`}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => requestTrashDriveFile(file)}
                                  aria-label={`Xóa tệp ${file.name}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          )}

          {/* TAB 2: GOOGLE SHEETS */}
          {activeTab === 'sheets' && (
            needsAuth ? (
              renderAuthGate(
                'Google Sheets',
                'Đăng nhập bằng Google để đọc, chỉnh sửa ô tính trực tiếp, chuyển đổi sang Excel (.xlsx) hoặc chèn bảng vào tài liệu RON-SHO.',
              )
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      Mở Google Sheet theo đường dẫn hoặc ID
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={sheetIdInput}
                        onChange={(e) => setSheetIdInput(e.target.value)}
                        placeholder="Dán link Google Sheets hoặc Spreadsheet ID…"
                        className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void loadSpreadsheet(sheetIdInput)}
                        disabled={sheetLoading || !sheetIdInput.trim()}
                        className="rounded-[8px] bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] disabled:opacity-40"
                      >
                        Mở Sheet
                      </button>
                    </div>
                    {driveSheetsList.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {driveSheetsList.slice(0, 4).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setSheetIdInput(f.id);
                              void loadSpreadsheet(f.id);
                            }}
                            className="max-w-[200px] truncate rounded-[6px] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      Tạo bảng tính Google Sheets mới
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={newSheetTitle}
                        onChange={(e) => setNewSheetTitle(e.target.value)}
                        placeholder="Tên bảng tính mới (mặc định theo tài liệu)…"
                        className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={requestCreateGoogleSheet}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tạo mới</span>
                      </button>
                    </div>
                  </div>
                </div>

                {sheetError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
                    {sheetError}
                  </div>
                )}

                {sheetMeta && (
                  <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                          {sheetMeta.title}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {sheetMeta.sheets.map((s) => (
                            <button
                              key={s.sheetId}
                              type="button"
                              onClick={() => void handleSwitchGoogleSheetTab(s.title)}
                              className={`rounded-[6px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                selectedSheetTab === s.title
                                  ? 'bg-[var(--accent-primary)] text-white'
                                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {s.title}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSheetGrid((prev) => [
                              ...prev,
                              Array.from({ length: Math.max(1, prev[0]?.length ?? 4) }, () => ''),
                            ])
                          }
                          className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          + Hàng
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadExcel(
                              [{ name: selectedSheetTab || 'Sheet1', rows: sheetGrid }],
                              sheetMeta.title,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Xuất .xlsx</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleInsertTableIntoActiveDoc(
                              `${sheetMeta.title} (${selectedSheetTab})`,
                              sheetGrid,
                            )
                          }
                          className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          Chèn vào Tài liệu
                        </button>
                        <button
                          type="button"
                          onClick={requestSaveGoogleSheet}
                          className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--btn-primary-bg)] px-3 py-1 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Lưu lên Google Sheets</span>
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                      <table className="w-full border-collapse text-xs">
                        <tbody>
                          {sheetGrid.map((row, rIdx) => (
                            <tr key={rIdx} className="border-b border-[var(--border-hairline)]">
                              <td className="w-8 border-r border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-center font-mono text-[10px] text-[var(--text-muted)]">
                                {rIdx + 1}
                              </td>
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="min-w-[120px] border-r border-[var(--border-hairline)] p-0"
                                >
                                  <input
                                    type="text"
                                    value={cell}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSheetGrid((prev) =>
                                        prev.map((r, ri) =>
                                          ri === rIdx
                                            ? r.map((c, ci) => (ci === cIdx ? val : c))
                                            : r,
                                        ),
                                      );
                                    }}
                                    aria-label={`Ô hàng ${rIdx + 1} cột ${cIdx + 1}`}
                                    className={`w-full bg-transparent px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:bg-[var(--bg-hover)] focus:outline-none ${
                                      rIdx === 0 ? 'font-semibold' : ''
                                    }`}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* TAB 3: GOOGLE SLIDES */}
          {activeTab === 'slides' && (
            needsAuth ? (
              renderAuthGate(
                'Google Slides',
                'Đăng nhập bằng Google để xem nội dung từng slide, nhập dàn ý về tài liệu RON-SHO, hoặc tạo bộ Google Slides mới ngay từ trang đang soạn.',
              )
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      Mở Google Slides theo đường dẫn hoặc Presentation ID
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={slideIdInput}
                        onChange={(e) => setSlideIdInput(e.target.value)}
                        placeholder="Dán link Google Slides hoặc Presentation ID…"
                        className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void loadPresentation(slideIdInput)}
                        disabled={slideLoading || !slideIdInput.trim()}
                        className="rounded-[8px] bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] disabled:opacity-40"
                      >
                        Mở Slides
                      </button>
                    </div>
                    {driveSlidesList.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {driveSlidesList.slice(0, 4).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setSlideIdInput(f.id);
                              void loadPresentation(f.id);
                            }}
                            className="max-w-[200px] truncate rounded-[6px] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      Tạo Google Slides mới từ tài liệu hiện tại
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={newDeckTitle}
                        onChange={(e) => setNewDeckTitle(e.target.value)}
                        placeholder={activePage?.title || 'Tên bộ slide mới…'}
                        className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={requestCreateDeckFromActiveDoc}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tạo bộ Slide</span>
                      </button>
                    </div>
                  </div>
                </div>

                {slideError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
                    {slideError}
                  </div>
                )}

                {presentation && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
                      <div>
                        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                          {presentation.title}
                        </h2>
                        <p className="text-xs text-[var(--text-muted)]">
                          {presentation.slides.length} slide
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await onCreatePage(
                              projectId,
                              presentation.title,
                              slidesToMarkdown(presentation.title, presentation.slides),
                            );
                            onNotify(`Đã nhập dàn ý Google Slides “${presentation.title}” thành trang tài liệu.`);
                            onBackToDocument();
                          }}
                          className="rounded-[8px] bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)]"
                        >
                          Nhập dàn ý vào Tài liệu
                        </button>
                        <a
                          href={`https://docs.google.com/presentation/d/${presentation.presentationId}/edit`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Mở Google Slides</span>
                        </a>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {presentation.slides.map((slide) => (
                        <div
                          key={slide.objectId}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                        >
                          <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            Slide {slide.index}
                          </div>
                          <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                            {slide.title}
                          </h3>
                          <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
                            {slide.bodyLines.length === 0 ? (
                              <li className="italic text-[var(--text-muted)]">(Không có văn bản phụ)</li>
                            ) : (
                              slide.bodyLines.slice(0, 6).map((line, i) => (
                                <li key={i} className="line-clamp-2">
                                  • {line}
                                </li>
                              ))
                            )}
                          </ul>
                        </div>
                      ))}
                    </div>

                    {/* Append Slide Form */}
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        Thêm slide mới vào “{presentation.title}”
                      </h3>
                      <div className="mt-2.5 grid gap-2.5 md:grid-cols-2">
                        <input
                          type="text"
                          value={appendSlideTitle}
                          onChange={(e) => setAppendSlideTitle(e.target.value)}
                          placeholder="Tiêu đề slide mới…"
                          className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={appendSlideBullets}
                          onChange={(e) => setAppendSlideBullets(e.target.value)}
                          placeholder="Các ý chính (mỗi dòng 1 ý)…"
                          className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                      </div>
                      <div className="mt-2.5 flex justify-end">
                        <button
                          type="button"
                          disabled={!appendSlideTitle.trim()}
                          onClick={requestAppendSlide}
                          className="rounded-[8px] bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] disabled:opacity-40"
                        >
                          + Thêm slide vào Google Slides
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* TAB 4: MICROSOFT EXCEL (.xlsx) — WORKS LOCAL & CLOUD */}
          {activeTab === 'excel' && (
            <div className="space-y-4">
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadLocalExcel(file);
                  e.target.value = '';
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="excel-upload-btn"
                    onClick={() => excelInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Mở tệp Excel (.xlsx / .csv)</span>
                  </button>
                  {activePage && markdownTableToGrid(activePage.content).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const grid = markdownTableToGrid(activePage.content);
                        setExcelFileName(`${slugifyFileName(activePage.title, 'bang')}.xlsx`);
                        setExcelSheets([{ name: 'BangTaiLieu', rows: grid }]);
                        setActiveExcelSheetIdx(0);
                        onNotify('Đã nạp bảng từ tài liệu hiện tại sang trình sửa Excel.');
                      }}
                      className="rounded-[8px] border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      Lấy bảng từ Tài liệu đang mở
                    </button>
                  )}
                  <input
                    type="text"
                    value={excelFileName}
                    onChange={(e) => setExcelFileName(e.target.value)}
                    aria-label="Tên tệp Excel"
                    className="w-44 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-mono text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddExcelRow}
                    className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    + Hàng
                  </button>
                  <button
                    type="button"
                    onClick={handleAddExcelCol}
                    className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    + Cột
                  </button>
                  <button
                    type="button"
                    data-testid="excel-insert-doc-btn"
                    onClick={() =>
                      void handleInsertTableIntoActiveDoc(
                        activeExcelSheet?.name || excelFileName,
                        activeExcelSheet?.rows ?? [],
                      )
                    }
                    className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Chèn vào Tài liệu
                  </button>
                  <button
                    type="button"
                    data-testid="excel-export-btn"
                    onClick={() => handleDownloadExcel(excelSheets, excelFileName)}
                    className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Xuất .xlsx</span>
                  </button>
                  {!needsAuth && (
                    <button
                      type="button"
                      onClick={requestUploadExcelToDrive}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Lưu lên Drive</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Sheet Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {excelSheets.map((s, idx) => (
                  <button
                    key={`${s.name}-${idx}`}
                    type="button"
                    onClick={() => setActiveExcelSheetIdx(idx)}
                    className={`rounded-[7px] border px-3 py-1 text-xs font-medium transition-colors ${
                      idx === activeExcelSheetIdx
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>

              {/* Editable Spreadsheet Grid */}
              {activeExcelSheet && (
                <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                  <table className="w-full border-collapse text-xs">
                    <tbody>
                      {activeExcelSheet.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="border-b border-[var(--border-hairline)]">
                          <td className="w-8 border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-center font-mono text-[10px] text-[var(--text-muted)]">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="min-w-[140px] border-r border-[var(--border-hairline)] p-0"
                            >
                              <input
                                type="text"
                                value={cell}
                                onChange={(e) => handleUpdateExcelCell(rIdx, cIdx, e.target.value)}
                                aria-label={`Excel hàng ${rIdx + 1} cột ${cIdx + 1}`}
                                className={`w-full bg-transparent px-3 py-2 text-xs text-[var(--text-primary)] focus:bg-[var(--bg-hover)] focus:outline-none ${
                                  rIdx === 0 ? 'font-semibold' : ''
                                }`}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: MICROSOFT WORD (.docx) — WORKS LOCAL & CLOUD */}
          {activeTab === 'word' && (
            <div className="space-y-4">
              <input
                ref={wordInputRef}
                type="file"
                accept=".docx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadLocalWord(file);
                  e.target.value = '';
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="word-upload-btn"
                    onClick={() => wordInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Mở tệp Word (.docx)</span>
                  </button>
                  {activePage && (
                    <button
                      type="button"
                      onClick={() => {
                        setWordTitle(activePage.title || 'Tài liệu Word');
                        setWordFileName(`${slugifyFileName(activePage.title, 'tai-lieu')}.docx`);
                        setWordText(stripAiContentMarkers(activePage.content));
                        setWordWarnings([]);
                        onNotify(`Đã nạp trang “${activePage.title}” sang trình xuất Word.`);
                      }}
                      className="rounded-[8px] border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      Nạp từ Tài liệu đang mở
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="word-import-doc-btn"
                    onClick={async () => {
                      await onCreatePage(projectId, wordTitle || 'Tài liệu Word', wordText);
                      onNotify(`Đã nhập tài liệu Word “${wordTitle}” vào RON-SHO.`);
                      onBackToDocument();
                    }}
                    className="rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Tạo trang Tài liệu mới
                  </button>
                  <button
                    type="button"
                    data-testid="word-export-btn"
                    onClick={() => void handleDownloadWord()}
                    className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Xuất Word (.docx)</span>
                  </button>
                  {!needsAuth && (
                    <button
                      type="button"
                      onClick={requestUploadWordToDrive}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Lưu lên Drive</span>
                    </button>
                  )}
                </div>
              </div>

              {wordWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-500">
                  Lưu ý định dạng khi đọc Word: {wordWarnings.slice(0, 2).join(' · ')}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                    Tiêu đề &amp; nội dung Word (hỗ trợ Markdown: # Tiêu đề, - Gạch đầu dòng, | Bảng |)
                  </label>
                  <input
                    type="text"
                    value={wordTitle}
                    onChange={(e) => setWordTitle(e.target.value)}
                    placeholder="Tiêu đề tài liệu Word…"
                    aria-label="Tiêu đề tài liệu Word"
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
                  />
                  <textarea
                    rows={14}
                    value={wordText}
                    onChange={(e) => setWordText(e.target.value)}
                    placeholder="Nhập hoặc mở tệp .docx để chỉnh sửa trước khi xuất Microsoft Word (.docx)…"
                    aria-label="Nội dung tài liệu Word"
                    className="w-full resize-y rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2 text-[11px] text-[var(--text-muted)]">
                    <span>Xem trước cấu trúc tệp Word (.docx)</span>
                    <span className="font-mono">{wordPreviewBlocks.length} khối</span>
                  </div>
                  <div className="max-h-[420px] space-y-2.5 overflow-y-auto text-xs text-[var(--text-primary)]">
                    <h2 className="font-editorial text-xl font-bold">{wordTitle || 'Tài liệu Word'}</h2>
                    {wordPreviewBlocks.length === 0 ? (
                      <p className="italic text-[var(--text-muted)]">
                        Chưa có nội dung. Hãy mở tệp .docx hoặc nạp từ tài liệu RON-SHO đang mở.
                      </p>
                    ) : (
                      wordPreviewBlocks.map((b, i) => {
                        if (b.type === 'h1') return <h3 key={i} className="pt-2 text-base font-bold">{b.text}</h3>;
                        if (b.type === 'h2') return <h4 key={i} className="pt-1.5 text-sm font-semibold">{b.text}</h4>;
                        if (b.type === 'h3') return <h5 key={i} className="pt-1 text-xs font-semibold">{b.text}</h5>;
                        if (b.type === 'bullet') return <div key={i} className="pl-3">• {b.text}</div>;
                        if (b.type === 'table' && b.rows) {
                          return (
                            <div key={i} className="overflow-x-auto py-1">
                              <table className="w-full border border-[var(--border-hairline)] text-[11px]">
                                <tbody>
                                  {b.rows.map((r, ri) => (
                                    <tr key={ri} className="border-b border-[var(--border-hairline)]">
                                      {r.map((c, ci) => (
                                        <td
                                          key={ci}
                                          className={`border-r border-[var(--border-hairline)] px-2 py-1 ${ri === 0 ? 'font-semibold bg-[var(--bg-canvas)]' : ''}`}
                                        >
                                          {c}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        }
                        return <p key={i} className="leading-relaxed text-[var(--text-secondary)]">{b.text}</p>;
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mandatory User Confirmation Dialog for ALL Google Workspace Mutating / Destructive Operations */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    pendingConfirm.danger
                      ? 'bg-red-500/15 text-red-400'
                      : 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  }`}
                >
                  <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div>
                  <h3
                    id="workspace-confirm-title"
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {pendingConfirm.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {pendingConfirm.description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                aria-label="Đóng hộp thoại xác nhận"
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="rounded-[8px] border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void executeConfirmedAction()}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 ${
                  pendingConfirm.danger ? 'bg-red-600' : 'bg-[var(--btn-primary-bg)]'
                }`}
              >
                {confirmBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{pendingConfirm.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
