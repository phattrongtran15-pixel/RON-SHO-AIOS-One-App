import React, { useEffect, useMemo, useState } from 'react';
import {
  AI_ERA_SOURCE_ASSET_PATH,
  classifyBudgetTier,
  classifyLocalCapability,
  filterAiEraRecords,
  getRecordLanes,
  getRecordPriceCode,
  getRecordPriceDetail,
  isRecordB05Researched,
  parseAiEraMatrixHtml,
  type AiEraAtlasFilters,
  type AiEraDataset,
  type AiEraRecord,
  type AiEraTabId,
} from '../../core/aiEraMatrix';
import { AiEraTacticalBattleTab } from './AiEraTacticalBattleTab';
import {
  AiEraDispatchTab,
  AiEraResourceTab,
  AiEraStandardTab,
} from './AiEraResourceDispatchTabs';

interface AiEraMatrixViewProps {
  onSendToChat: (title: string, content: string) => void;
  onNotify: (msg: string) => void;
}

const TABS: { id: AiEraTabId; label: string }[] = [
  { id: 'atlas', label: '01 · Kho thẻ AI' },
  { id: 'battle', label: '02 · Bản đồ trận' },
  { id: 'compare', label: '03 · So sánh thẻ' },
  { id: 'guide', label: '04 · Chú giải & dữ liệu' },
  { id: 'standard', label: '05 · Thẻ chuẩn A2A' },
  { id: 'resource', label: '06 · Nguồn lực thật' },
  { id: 'dispatch', label: '07 · Điều phối nguồn lực' },
];

const PAGE_SIZE = 48;

let cachedDataset: AiEraDataset | null = null;

export const AiEraMatrixView: React.FC<AiEraMatrixViewProps> = ({
  onSendToChat,
  onNotify,
}) => {
  const [dataset, setDataset] = useState<AiEraDataset | null>(cachedDataset);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(!cachedDataset);

  const [activeTab, setActiveTab] = useState<AiEraTabId>('atlas');
  const [filters, setFilters] = useState<AiEraAtlasFilters>({
    query: '',
    lane: 'all',
    researchStatus: 'all',
    priceCode: 'all',
    resourceState: 'all',
    provider: 'all',
    localOnly: false,
  });
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_SIZE);
  const [selectedRecord, setSelectedRecord] = useState<AiEraRecord | null>(null);
  const [compareKeys, setCompareKeys] = useState<string[]>([
    'baseline:openclaw',
    'baseline:kilo',
  ]);
  const [showOriginalDoc, setShowOriginalDoc] = useState<boolean>(false);

  useEffect(() => {
    if (cachedDataset) return;
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    fetch(AI_ERA_SOURCE_ASSET_PATH)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} khi tải tài liệu AI ERA.`);
        return res.text();
      })
      .then((html) => {
        const parsed = parseAiEraMatrixHtml(html);
        cachedDataset = parsed;
        if (!cancelled) {
          setDataset(parsed);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Không thể tải tài liệu AI ERA.');
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const laneLabelMap = useMemo(
    () => new Map((dataset?.meta.lanes || []).map((l) => [l.id, l.label])),
    [dataset],
  );

  const filteredRecords = useMemo(() => {
    if (!dataset) return [];
    return filterAiEraRecords(dataset.records, filters);
  }, [dataset, filters]);

  const compareRecords = useMemo(() => {
    if (!dataset) return [];
    return compareKeys
      .map((k) => dataset.records.find((r) => r.record_key === k))
      .filter((r): r is AiEraRecord => Boolean(r));
  }, [dataset, compareKeys]);

  const toggleCompare = (recordKey: string) => {
    setCompareKeys((prev) => {
      if (prev.includes(recordKey)) {
        return prev.filter((k) => k !== recordKey);
      }
      if (prev.length >= 4) {
        onNotify('Chỉ so sánh tối đa 4 thẻ cùng lúc. Bỏ bớt 1 thẻ trước khi thêm.');
        return prev;
      }
      return [...prev, recordKey];
    });
  };

  const handleResetFilters = () => {
    setFilters({
      query: '',
      lane: 'all',
      researchStatus: 'all',
      priceCode: 'all',
      resourceState: 'all',
      provider: 'all',
      localOnly: false,
    });
    setVisibleLimit(PAGE_SIZE);
  };

  const handleExportFilteredJson = () => {
    const blob = new Blob([JSON.stringify(filteredRecords, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai_era_filtered_${filteredRecords.length}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Đã xuất ${filteredRecords.length} thẻ AI ra JSON.`);
  };

  if (isLoading) {
    return (
      <div
        data-testid="ai-era-loading"
        className="flex h-full items-center justify-center bg-[var(--bg-canvas)] p-8 text-xs text-[var(--text-secondary)]"
      >
        Đang giải mã 406 thẻ AI &amp; Ma trận Nguồn lực B05 từ tài liệu nguồn…
      </div>
    );
  }

  if (loadError || !dataset) {
    return (
      <div
        data-testid="ai-era-error"
        className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] p-8 text-center"
      >
        <p className="text-sm font-medium text-rose-400">
          {loadError || 'Không nạp được dữ liệu AI ERA B05.'}
        </p>
        <p className="font-mono text-xs text-[var(--text-muted)]">{AI_ERA_SOURCE_ASSET_PATH}</p>
      </div>
    );
  }

  const selectedRecordSources = selectedRecord
    ? dataset.research.sources.filter((s) => s.record_key === selectedRecord.record_key)
    : [];
  const selectedRecordMeters = selectedRecord
    ? dataset.research.meters.filter((m) => m.record_key === selectedRecord.record_key)
    : [];

  return (
    <div
      data-testid="ai-era-matrix-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Top Status & Discipline Strip */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              AI ERA — Kho 406 Thẻ AI &amp; Ma trận Nguồn lực {dataset.meta.resource_selection.batch}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
              <span className="font-mono tabular-nums">
                {dataset.records.length} thẻ gốc
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {dataset.meta.resource_selection.research_count}/406 đã nghiên cứu B05
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-amber-400">
                CHỈ ĐỌC / READ-ONLY · CỜ HOLD · KHÔNG TỰ ĐIỀU PHỐI
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="ai-era-toggle-original-doc"
              onClick={() => setShowOriginalDoc((v) => !v)}
              className="min-h-[34px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              {showOriginalDoc ? 'Quay lại giao diện phân tích' : 'Xem tài liệu HTML gốc'}
            </button>
          </div>
        </div>

        {/* 7 Subsystem Navigation Tabs */}
        {!showOriginalDoc && (
          <nav
            aria-label="7 phân hệ AI ERA"
            className="mt-3 flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`ai-era-tab-${tab.id}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[34px] border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                      : 'border-[var(--border-hairline)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'compare' && (
                    <span className="ml-1.5 font-mono tabular-nums">({compareKeys.length}/4)</span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Main Content Area */}
      {showOriginalDoc ? (
        <div className="min-h-0 flex-1 bg-black">
          <iframe
            title="Tài liệu gốc AI ERA Agent Card Resource Matrix B05"
            src={AI_ERA_SOURCE_ASSET_PATH}
            sandbox="allow-scripts allow-same-origin"
            className="h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-24">
          {/* TAB 01: ATLAS (406 CARDS) */}
          {activeTab === 'atlas' && (
            <div data-testid="ai-era-atlas-tab" className="space-y-4">
              {/* Filter Bar */}
              <div className="grid grid-cols-1 gap-2.5 border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/25 p-3.5 md:grid-cols-2 xl:grid-cols-6">
                <input
                  type="search"
                  data-testid="ai-era-search-input"
                  value={filters.query}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, query: e.target.value }));
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  placeholder="Tìm tên AI, hãng, chức năng..."
                  aria-label="Tìm kiếm trong 406 thẻ AI"
                  className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none xl:col-span-2"
                />

                <select
                  aria-label="Lọc dòng chuyên môn"
                  data-testid="ai-era-filter-lane"
                  value={filters.lane}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, lane: e.target.value }));
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">Tất cả dòng chuyên môn (15)</option>
                  {dataset.meta.lanes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc trạng thái Resource B05"
                  data-testid="ai-era-filter-resource"
                  value={filters.resourceState}
                  onChange={(e) => {
                    setFilters((f) => ({
                      ...f,
                      resourceState: e.target.value as AiEraAtlasFilters['resourceState'],
                    }));
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">Resource B05: Tất cả (406)</option>
                  <option value="researched">Đã nghiên cứu B05 (250)</option>
                  <option value="pending">Chờ nghiên cứu B05 (156)</option>
                </select>

                <select
                  aria-label="Lọc chính sách giá"
                  value={filters.priceCode}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, priceCode: e.target.value }));
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">Chính sách giá: Tất cả</option>
                  {Object.entries(dataset.meta.price_labels).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>

                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={filters.localOnly}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, localOnly: e.target.checked }))
                    }
                  />
                  <span className="truncate">Chỉ ứng viên Local/CLI</span>
                </label>
              </div>

              {/* Result Count & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <div data-testid="ai-era-filtered-count" className="font-mono tabular-nums">
                  Hiển thị {Math.min(visibleLimit, filteredRecords.length)} / {filteredRecords.length}{' '}
                  kết quả (tổng {dataset.records.length} thẻ)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Đặt lại bộ lọc
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFilteredJson}
                    className="border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Xuất JSON ({filteredRecords.length})
                  </button>
                </div>
              </div>

              {/* Split Layout: Table + Optional Detail Inspector */}
              <div
                className={`grid grid-cols-1 gap-4 ${
                  selectedRecord ? 'xl:grid-cols-12' : ''
                }`}
              >
                <div className={selectedRecord ? 'xl:col-span-7' : ''}>
                  <div className="overflow-x-auto border border-[var(--border-hairline)]">
                    <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 text-[var(--text-muted)]">
                          <th className="w-12 px-3 py-2 font-mono font-medium">#</th>
                          <th className="px-3 py-2 font-medium">Thẻ AI &amp; Nhà cung cấp</th>
                          <th className="px-3 py-2 font-medium">Chuyên môn</th>
                          <th className="px-3 py-2 font-medium">Hồ sơ B05 / Giá</th>
                          <th className="px-3 py-2 text-right font-medium">Tác vụ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {filteredRecords.slice(0, visibleLimit).map((rec) => {
                          const lanes = getRecordLanes(rec);
                          const isPinned = compareKeys.includes(rec.record_key);
                          const isSelected = selectedRecord?.record_key === rec.record_key;
                          const researched = isRecordB05Researched(rec);
                          return (
                            <tr
                              key={rec.record_key}
                              className={
                                isSelected
                                  ? 'bg-[var(--bg-active)]'
                                  : 'hover:bg-[var(--bg-hover)]/40'
                              }
                            >
                              <td className="px-3 py-2.5 font-mono text-[var(--text-muted)] tabular-nums">
                                {rec.index}
                              </td>
                              <td className="px-3 py-2.5">
                                <button
                                  type="button"
                                  data-testid={`ai-era-card-${rec.index}`}
                                  onClick={() => setSelectedRecord(rec)}
                                  className="text-left font-semibold text-[var(--text-primary)] hover:underline"
                                >
                                  {rec.name}
                                </button>
                                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                  {rec.provider} · {classifyLocalCapability(rec)}
                                </div>
                                <div className="mt-1 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                                  {String(rec.fields?.product_summary?.value || 'Chưa có mô tả')}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-[11px] text-[var(--text-secondary)]">
                                {lanes.map((id) => laneLabelMap.get(id) || id).join(' · ') || 'Khác'}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px]">
                                <div className={researched ? 'text-emerald-400' : 'text-[var(--text-muted)]'}>
                                  {researched ? 'B05_EXTRACTED' : 'PENDING'}
                                </div>
                                <div className="mt-0.5 text-[var(--text-secondary)]">
                                  {classifyBudgetTier(rec)} · HOLD
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => toggleCompare(rec.record_key)}
                                  className={`border px-2.5 py-1 text-[11px] font-medium ${
                                    isPinned
                                      ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {isPinned ? 'Đang so sánh' : '+ So sánh'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredRecords.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                              Không có thẻ AI nào khớp bộ lọc hiện tại.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {visibleLimit < filteredRecords.length && (
                    <div className="mt-3 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((v) => v + PAGE_SIZE)}
                        className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        Tải thêm ({filteredRecords.length - visibleLimit} thẻ còn lại)
                      </button>
                    </div>
                  )}
                </div>

                {/* Record Detail Inspector */}
                {selectedRecord && (
                  <aside
                    data-testid="ai-era-detail-inspector"
                    aria-label={`Chi tiết thẻ ${selectedRecord.name}`}
                    className="space-y-4 border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/25 p-4 xl:col-span-5"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                      <div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          #{selectedRecord.index} · {selectedRecord.record_key}
                        </div>
                        <h3 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                          {selectedRecord.name}
                        </h3>
                        <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {selectedRecord.provider} · {selectedRecord.research_status} · HOLD
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(null)}
                        className="border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Đóng
                      </button>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="font-medium text-[var(--text-muted)]">Tóm tắt sản phẩm</div>
                        <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
                          {String(selectedRecord.fields?.product_summary?.value || 'UNKNOWN')}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 border-y border-[var(--border-hairline)] py-3">
                        <div>
                          <div className="text-[var(--text-muted)]">Phân loại Local/Cloud</div>
                          <div className="mt-0.5 font-mono text-[var(--text-primary)]">
                            {classifyLocalCapability(selectedRecord)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[var(--text-muted)]">Chính sách giá</div>
                          <div className="mt-0.5 font-mono text-[var(--text-primary)]">
                            {getRecordPriceCode(selectedRecord)}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-[var(--text-muted)]">Chi tiết giá &amp; Quota</div>
                          <div className="mt-0.5 text-[var(--text-secondary)]">
                            {getRecordPriceDetail(selectedRecord)}
                          </div>
                        </div>
                      </div>

                      {selectedRecord.resource_selection && (
                        <div className="space-y-2">
                          <div className="font-medium text-[var(--text-primary)]">
                            Resource Capability B05 (R01 – R06)
                          </div>
                          <div className="space-y-1.5 text-[11px] text-[var(--text-secondary)]">
                            <div>
                              <strong className="text-[var(--text-primary)]">R01 Vai trò:</strong>{' '}
                              {selectedRecord.resource_selection.R01_capability?.role_candidate ||
                                'UNKNOWN'}{' '}
                              ({selectedRecord.resource_selection.R01_capability?.eligibility || 'HOLD'})
                            </div>
                            <div>
                              <strong className="text-[var(--text-primary)]">R02 AI Mode L1–L4:</strong>{' '}
                              {selectedRecord.resource_selection.R02_ai_mode?.L1 || 'UNKNOWN'} /{' '}
                              {selectedRecord.resource_selection.R02_ai_mode?.L3 || 'UNKNOWN'}
                            </div>
                            <div>
                              <strong className="text-[var(--text-primary)]">R03 Quota &amp; Live:</strong>{' '}
                              {selectedRecord.resource_selection.R03_resource_policy?.quota_policy ||
                                'UNKNOWN'}{' '}
                              · Live capacity:{' '}
                              <span className="font-mono text-amber-400">
                                {selectedRecord.resource_selection.R03_resource_policy
                                  ?.live_capacity_state || 'UNKNOWN'}
                              </span>
                            </div>
                            <div>
                              <strong className="text-[var(--text-primary)]">R04 Context:</strong>{' '}
                              {selectedRecord.resource_selection.R04_continuity?.context || 'UNKNOWN'}
                            </div>
                            <div>
                              <strong className="text-[var(--text-primary)]">R06 Automation:</strong>{' '}
                              {selectedRecord.resource_selection.R06_automation?.automation || 'UNKNOWN'}{' '}
                              (Runtime test:{' '}
                              {selectedRecord.resource_selection.R06_automation?.runtime_test ||
                                'NOT_RUN'}
                              )
                            </div>
                          </div>
                        </div>
                      )}

                      {selectedRecordMeters.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-3">
                          <div className="font-medium text-[var(--text-primary)]">
                            Quota Meters ({selectedRecordMeters.length})
                          </div>
                          <ul className="mt-1.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
                            {selectedRecordMeters.map((m, i) => (
                              <li key={i} className="font-mono">
                                • {m.plan}: {m.published_amount} {m.unit} ({m.metric}) · Còn lại:{' '}
                                {m.account_remaining}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {selectedRecordSources.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-3">
                          <div className="font-medium text-[var(--text-primary)]">
                            Nguồn đối chiếu B05 ({selectedRecordSources.length})
                          </div>
                          <ul className="mt-1.5 space-y-1 text-[11px] text-[var(--text-muted)]">
                            {selectedRecordSources.slice(0, 5).map((s) => (
                              <li key={s.source_id} className="truncate font-mono">
                                {s.source_id}: {s.url}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </aside>
                )}
              </div>
            </div>
          )}

          {/* TAB 02: BATTLE MAP + AUTO-PLANNER */}
          {activeTab === 'battle' && (
            <AiEraTacticalBattleTab
              dataset={dataset}
              onInspectRecord={(rec) => {
                setSelectedRecord(rec);
                setActiveTab('atlas');
              }}
              onJumpToLane={(laneId) => {
                setFilters((f) => ({ ...f, lane: laneId }));
                setVisibleLimit(PAGE_SIZE);
                setActiveTab('atlas');
              }}
              onSendPlanToChat={onSendToChat}
              onNotify={onNotify}
            />
          )}

          {/* TAB 03: COMPARE */}
          {activeTab === 'compare' && (
            <div data-testid="ai-era-compare-tab" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    03 · So sánh trực diện tối đa 4 thẻ (Không chấm điểm ảo)
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Mọi ô thiếu bằng chứng hiển thị thẳng UNKNOWN / NOT_RUN / HOLD.
                  </p>
                </div>
                {compareKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCompareKeys([])}
                    className="border border-[var(--border-hairline)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Xóa danh sách so sánh
                  </button>
                )}
              </div>

              {compareRecords.length === 0 ? (
                <div className="border border-[var(--border-hairline)] p-8 text-center text-xs text-[var(--text-muted)]">
                  Chưa chọn thẻ nào. Quay lại Tab 01 · Kho thẻ AI và bấm &ldquo;+ So sánh&rdquo; trên tối đa 4 thẻ.
                </div>
              ) : (
                <div className="overflow-x-auto border border-[var(--border-hairline)]">
                  <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40">
                        <th className="w-44 px-3 py-2.5 font-medium text-[var(--text-muted)]">
                          Tiêu chí đối chiếu
                        </th>
                        {compareRecords.map((r) => (
                          <th key={r.record_key} className="px-3 py-2.5 font-semibold text-[var(--text-primary)]">
                            <div className="flex items-center justify-between gap-2">
                              <span>{r.name}</span>
                              <button
                                type="button"
                                onClick={() => toggleCompare(r.record_key)}
                                className="font-mono text-[11px] font-normal text-[var(--text-muted)] hover:text-rose-400"
                              >
                                Gỡ
                              </button>
                            </div>
                            <div className="mt-0.5 font-normal text-[11px] text-[var(--text-muted)]">
                              {r.provider}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {[
                        [
                          'Tóm tắt chức năng',
                          (r: AiEraRecord) => String(r.fields?.product_summary?.value || 'UNKNOWN'),
                        ],
                        [
                          'Chuyên môn',
                          (r: AiEraRecord) =>
                            getRecordLanes(r)
                              .map((id) => laneLabelMap.get(id) || id)
                              .join(' · ') || 'UNKNOWN',
                        ],
                        ['Phân loại Local/Cloud', (r: AiEraRecord) => classifyLocalCapability(r)],
                        ['Chính sách giá', (r: AiEraRecord) => getRecordPriceDetail(r)],
                        [
                          'Trạng thái B05',
                          (r: AiEraRecord) =>
                            r.resource_selection?.R01_capability?.research_state || 'PENDING',
                        ],
                        [
                          'Vai trò ứng viên (R01)',
                          (r: AiEraRecord) =>
                            r.resource_selection?.R01_capability?.role_candidate || 'UNKNOWN',
                        ],
                        [
                          'AI Mode L1 (R02)',
                          (r: AiEraRecord) => r.resource_selection?.R02_ai_mode?.L1 || 'UNKNOWN',
                        ],
                        [
                          'Quota & Live (R03)',
                          (r: AiEraRecord) =>
                            `${r.resource_selection?.R03_resource_policy?.quota_policy || 'UNKNOWN'} · Live: ${
                              r.resource_selection?.R03_resource_policy?.live_capacity_state || 'UNKNOWN'
                            }`,
                        ],
                        [
                          'Kiểm thử Runtime / Dispatch',
                          (r: AiEraRecord) =>
                            `${r.fields?.verified_runtime_state?.state || 'NOT_RUN'} · ${
                              r.standard_card?.dispatch_eligible?.state || 'HOLD'
                            }`,
                        ],
                      ].map(([label, getter]) => (
                        <tr key={label as string}>
                          <td className="px-3 py-2.5 font-medium text-[var(--text-muted)]">
                            {label as string}
                          </td>
                          {compareRecords.map((r) => (
                            <td
                              key={r.record_key}
                              className="px-3 py-2.5 align-top leading-relaxed text-[var(--text-secondary)]"
                            >
                              {(getter as (rec: AiEraRecord) => string)(r)}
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

          {/* TAB 04: GUIDE & DATA COVERAGE */}
          {activeTab === 'guide' && (
            <div data-testid="ai-era-guide-tab" className="space-y-6">
              <div className="grid grid-cols-2 gap-4 border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/25 p-4 md:grid-cols-4">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Tổng thẻ gốc</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {dataset.meta.stats.records}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Nguồn đăng ký (Source Register)</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {dataset.meta.stats.source_register_rows}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Nguồn chính chủ B05</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {dataset.research.sources.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Data QC B05</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                    {dataset.research.data_qc.passed}/{dataset.research.data_qc.total} PASS
                  </div>
                </div>
              </div>

              <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Hệ thống nhãn trạng thái bằng chứng (GP-02 / GP-07)
                </h2>
                <div className="mt-3 divide-y divide-[var(--border-hairline)]">
                  {Object.entries(dataset.meta.states).map(([code, meaning]) => (
                    <div
                      key={code}
                      className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs"
                    >
                      <span className="font-mono font-medium text-[var(--text-primary)]">
                        {code}
                      </span>
                      <span className="text-[var(--text-secondary)]">{meaning}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 05: A2A STANDARD */}
          {activeTab === 'standard' && <AiEraStandardTab dataset={dataset} />}

          {/* TAB 06: REAL RESOURCE VAULT */}
          {activeTab === 'resource' && (
            <AiEraResourceTab
              dataset={dataset}
              onJumpToResourceFilter={(state) => {
                setFilters((f) => ({ ...f, resourceState: state }));
                setVisibleLimit(PAGE_SIZE);
                setActiveTab('atlas');
              }}
            />
          )}

          {/* TAB 07: SAFE DISPATCH */}
          {activeTab === 'dispatch' && (
            <AiEraDispatchTab dataset={dataset} onNotify={onNotify} />
          )}
        </div>
      )}
    </div>
  );
};
