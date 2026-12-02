import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  ListChecks,
  RotateCcw,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  downloadRonShoCatalogAndUatExcel,
  loadUatExecutionRecords,
  MODULE_LABELS,
  RONSHO_FEATURE_CATALOG,
  RONSHO_UAT_TEST_CASES,
  saveUatExecutionRecords,
  summarizeUatProgress,
  type FeatureModuleId,
  type UatExecutionRecord,
  type UatPriority,
  type UatResultStatus,
} from '../core/productCatalogUat';
import { fetchBackendCheckpoints } from '../core/aiGateway';
import type { BackendCheckpointsPayload } from '../core/shipCheckpoints';
import type { AppSettings } from '../core/types';

interface ProductCatalogUatPanelProps {
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  authSignedIn: boolean;
  authDisplayName?: string | null;
  onNotify?: (msg: string) => void;
}

type CatalogViewTab = 'uat' | 'features';

const PRIORITY_STYLES: Record<UatPriority, string> = {
  'P0 - Bắt buộc': 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  'P1 - Quan trọng': 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  'P2 - Nâng cao': 'border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-secondary)]',
};

export const ProductCatalogUatPanel: React.FC<ProductCatalogUatPanelProps> = ({
  settings,
  serverGeminiConfigured,
  authSignedIn,
  authDisplayName,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<CatalogViewTab>('uat');
  const [moduleFilter, setModuleFilter] = useState<'all' | FeatureModuleId>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | UatPriority>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UatResultStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [records, setRecords] = useState<Record<string, UatExecutionRecord>>(() =>
    loadUatExecutionRecords(),
  );
  const [backendHealth, setBackendHealth] = useState<BackendCheckpointsPayload | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchBackendCheckpoints().then((payload) => {
      if (active) setBackendHealth(payload);
    });
    return () => {
      active = false;
    };
  }, []);

  const progress = useMemo(() => summarizeUatProgress(records), [records]);

  const updateTestRecord = (
    testId: string,
    patch: Partial<UatExecutionRecord>,
  ) => {
    setRecords((prev) => {
      const current = prev[testId] ?? { status: 'Chưa test' as UatResultStatus, note: '' };
      const nextStatus = patch.status ?? current.status;
      const nextRecord: UatExecutionRecord = {
        ...current,
        ...patch,
        testedAt:
          nextStatus === 'Chưa test'
            ? ''
            : patch.testedAt ?? new Date().toLocaleDateString('vi-VN'),
      };
      const updated = { ...prev, [testId]: nextRecord };
      saveUatExecutionRecords(updated);
      return updated;
    });
  };

  const handleResetUat = () => {
    setRecords({});
    saveUatExecutionRecords({});
    onNotify?.('Đã đặt lại toàn bộ kết quả kiểm thử UAT về trạng thái Chưa test.');
  };

  const handleExportExcel = () => {
    setExporting(true);
    try {
      downloadRonShoCatalogAndUatExcel({
        uatRecords: records,
        settings,
        serverGeminiConfigured,
        authSignedIn,
        authDisplayName,
        backendHealth,
      });
      onNotify?.(
        'Đã xuất file Excel RON-SHO_Danh_Muc_Tinh_Nang_Va_Test_UAT.xlsx (4 sheet có công thức tự tính).',
      );
    } catch (err) {
      onNotify?.(
        `Không thể xuất file Excel: ${err instanceof Error ? err.message : 'Lỗi không xác định'}`,
      );
    } finally {
      window.setTimeout(() => setExporting(false), 300);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredUatTests = useMemo(() => {
    return RONSHO_UAT_TEST_CASES.filter((tc) => {
      if (moduleFilter !== 'all' && tc.moduleId !== moduleFilter) return false;
      if (priorityFilter !== 'all' && tc.priority !== priorityFilter) return false;
      const st = records[tc.id]?.status ?? 'Chưa test';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (normalizedQuery) {
        const hay = `${tc.id} ${tc.featureId} ${tc.moduleName} ${tc.scenario} ${tc.steps} ${tc.expectedResult}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [moduleFilter, priorityFilter, statusFilter, records, normalizedQuery]);

  const filteredFeatures = useMemo(() => {
    return RONSHO_FEATURE_CATALOG.filter((ft) => {
      if (moduleFilter !== 'all' && ft.moduleId !== moduleFilter) return false;
      if (normalizedQuery) {
        const hay = `${ft.id} ${ft.moduleName} ${ft.name} ${ft.capability} ${ft.howToOperate} ${ft.allowedRoles}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [moduleFilter, normalizedQuery]);

  return (
    <div className="space-y-5">
      {/* Summary & Primary Export Action Card */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)]">
              <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Hồ sơ Năng lực Sản phẩm & Nghiệm thu Vận hành Thực tế (UAT)</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              38 Tính Năng Thực Tế · 30 Kịch Bản Kiểm Thử Vận Hành
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Tick trực tiếp Đạt / Chưa đạt &amp; ghi chú khi anh test từng tính năng, sau đó bấm Xuất Excel (.xlsx) để nhận báo cáo 4 sheet có sẵn công thức tự động tính điểm.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="export-uat-excel-btn"
              disabled={exporting}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{exporting ? 'Đang tạo Excel...' : 'Xuất file Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetUat}
              title="Đặt lại toàn bộ kết quả UAT"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Đặt lại</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Tiles */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Danh mục tính năng</div>
            <div
              data-testid="uat-stat-features"
              className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]"
            >
              {progress.totalFeatures}
              <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--text-muted)]">
                trên 9 phân hệ
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Bài test đã ĐẠT</div>
            <div
              data-testid="uat-stat-passed"
              className="mt-1 font-mono text-lg font-semibold text-emerald-400"
            >
              {progress.passed}/{progress.totalTests}
              <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--text-muted)]">
                ({progress.completionPct}%)
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Mức P0 (Bắt buộc)</div>
            <div
              data-testid="uat-stat-p0"
              className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]"
            >
              {progress.p0Passed}/{progress.p0Total}
              <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--text-muted)]">
                đã đạt
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Cần xử lý / Chưa đạt</div>
            <div
              data-testid="uat-stat-failed"
              className={`mt-1 font-mono text-lg font-semibold ${
                progress.failed > 0 ? 'text-rose-400' : 'text-[var(--text-secondary)]'
              }`}
            >
              {progress.failed}
              <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--text-muted)]">
                · {progress.pending} chưa test
              </span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progress.completionPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Controls Bar: Sub-tabs + Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Chế độ xem Danh mục và Kiểm thử"
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'uat'}
            onClick={() => setSubTab('uat')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'uat'
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Bài Test Vận Hành Thực Tế ({RONSHO_UAT_TEST_CASES.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'features'}
            onClick={() => setSubTab('features')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'features'
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Danh Mục Toàn Bộ Tính Năng ({RONSHO_FEATURE_CATALOG.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã, tính năng, bước test..."
              aria-label="Tìm kiếm tính năng hoặc bài test"
              className="h-8 w-52 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <select
            aria-label="Lọc theo phân hệ"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value as 'all' | FeatureModuleId)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="all">Tất cả 9 phân hệ</option>
            {(Object.entries(MODULE_LABELS) as Array<[FeatureModuleId, string]>).map(
              ([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ),
            )}
          </select>

          {subTab === 'uat' && (
            <>
              <select
                aria-label="Lọc theo mức ưu tiên"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | UatPriority)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option value="all">Mọi mức độ</option>
                <option value="P0 - Bắt buộc">P0 - Bắt buộc</option>
                <option value="P1 - Quan trọng">P1 - Quan trọng</option>
                <option value="P2 - Nâng cao">P2 - Nâng cao</option>
              </select>

              <select
                aria-label="Lọc theo kết quả kiểm thử"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | UatResultStatus)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option value="all">Mọi kết quả</option>
                <option value="Chưa test">Chưa test</option>
                <option value="Đạt">Đạt</option>
                <option value="Chưa đạt">Chưa đạt</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* VIEW 1: 30 OPERATIONAL UAT TEST CASES */}
      {subTab === 'uat' ? (
        <div className="space-y-3" data-testid="uat-test-list">
          {filteredUatTests.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-8 text-center text-xs text-[var(--text-muted)]">
              Không tìm thấy kịch bản kiểm thử nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            filteredUatTests.map((tc) => {
              const rec = records[tc.id] ?? { status: 'Chưa test' as UatResultStatus, note: '' };
              return (
                <article
                  key={tc.id}
                  data-testid={`uat-card-${tc.id}`}
                  className={`rounded-xl border bg-[var(--bg-elevated)] p-4 transition-colors ${
                    rec.status === 'Đạt'
                      ? 'border-emerald-500/35'
                      : rec.status === 'Chưa đạt'
                        ? 'border-rose-500/40'
                        : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-[var(--accent-primary)]">
                          {tc.id}
                        </span>
                        <span className="font-mono text-[var(--text-muted)]">
                          {tc.featureId}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${PRIORITY_STYLES[tc.priority]}`}
                        >
                          {tc.priority}
                        </span>
                        <span className="text-[var(--text-muted)]">{tc.moduleName}</span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
                        {tc.scenario}
                      </h3>
                    </div>

                    {/* 3-State Verification Buttons */}
                    <div
                      role="group"
                      aria-label={`Kết quả kiểm thử ${tc.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => updateTestRecord(tc.id, { status: 'Đạt' })}
                        aria-pressed={rec.status === 'Đạt'}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                          rec.status === 'Đạt'
                            ? 'bg-emerald-600 text-white'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Đạt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTestRecord(tc.id, { status: 'Chưa đạt' })}
                        aria-pressed={rec.status === 'Chưa đạt'}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                          rec.status === 'Chưa đạt'
                            ? 'bg-rose-600 text-white'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Chưa đạt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTestRecord(tc.id, { status: 'Chưa test' })}
                        aria-pressed={rec.status === 'Chưa test'}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors ${
                          rec.status === 'Chưa test'
                            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        <span>Chờ</span>
                      </button>
                    </div>
                  </div>

                  {/* Operational Test Details Grid */}
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-3 md:grid-cols-2">
                    <div className="space-y-2 text-xs">
                      <div>
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Điều kiện chuẩn bị
                        </div>
                        <p className="mt-0.5 leading-relaxed text-[var(--text-secondary)]">
                          {tc.preconditions}
                        </p>
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Các bước thao tác thực tế
                        </div>
                        <p className="mt-0.5 whitespace-pre-line leading-relaxed text-[var(--text-primary)]">
                          {tc.steps}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div>
                        <div className="text-[11px] font-medium text-emerald-400">
                          Tiêu chí ĐẠT (Kết quả mong đợi)
                        </div>
                        <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">
                          {tc.expectedResult}
                        </p>
                      </div>
                      <div>
                        <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                          <AlertCircle className="h-3 w-3" />
                          <span>Xử lý nhanh nếu gặp lỗi</span>
                        </div>
                        <p className="mt-0.5 leading-relaxed text-[var(--text-secondary)]">
                          {tc.troubleshooting}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Inline Reviewer Note */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5">
                    <input
                      type="text"
                      value={rec.note}
                      onChange={(e) => updateTestRecord(tc.id, { note: e.target.value })}
                      placeholder="Ghi chú thực tế của người kiểm thử sau khi test (sẽ xuất thẳng ra cột K trong Excel)..."
                      aria-label={`Ghi chú cho ${tc.id}`}
                      className="h-8 min-w-[220px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    {rec.testedAt && (
                      <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                        Test ngày: {rec.testedAt}
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : (
        /* VIEW 2: 38 PRODUCT FEATURES CATALOG */
        <div
          data-testid="feature-catalog-table"
          className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="px-3.5 py-2.5">Mã &amp; Phân hệ</th>
                  <th className="px-3.5 py-2.5">Tên Feature &amp; Chức năng</th>
                  <th className="px-3.5 py-2.5">Cách vận hành thực tế</th>
                  <th className="px-3.5 py-2.5">Vai trò &amp; Runtime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredFeatures.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-xs text-[var(--text-muted)]"
                    >
                      Không tìm thấy tính năng nào phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredFeatures.map((ft) => (
                    <tr
                      key={ft.id}
                      className="align-top transition-colors hover:bg-[var(--bg-hover)]/40"
                    >
                      <td className="w-44 px-3.5 py-3">
                        <div className="font-mono font-semibold text-[var(--accent-primary)]">
                          {ft.id}
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {ft.moduleName}
                        </div>
                        <div className="mt-1.5 inline-block rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          {ft.status}
                        </div>
                      </td>
                      <td className="w-[32%] px-3.5 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{ft.name}</div>
                        <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                          {ft.capability}
                        </p>
                        <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                          {ft.inputsOutputs}
                        </div>
                      </td>
                      <td className="w-[34%] px-3.5 py-3 leading-relaxed text-[var(--text-primary)]">
                        {ft.howToOperate}
                      </td>
                      <td className="w-48 px-3.5 py-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {ft.allowedRoles}
                        </div>
                        <div className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                          {ft.runtimeRequirement}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
