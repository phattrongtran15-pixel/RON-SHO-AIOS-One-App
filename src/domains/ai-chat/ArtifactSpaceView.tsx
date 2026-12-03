import React, { useMemo, useState } from 'react';
import {
  Box,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { createId, db } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import { requiresPermissionReconsent } from '../../core/artifactIntelligence';
import { evaluateArtifactAuthorityGate } from '../../core/v5ConvergenceAuthority';
import type { ArtifactCategory, ArtifactItem, Project } from '../../core/types';
import { ArtifactCanvas } from './ArtifactCanvas';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';

interface ArtifactSpaceViewProps {
  artifacts: ArtifactItem[];
  projects: Project[];
  selectedArtifactId?: string | null;
  onSelectArtifactId?: (id: string | null) => void;
  onSaveAsPage?: (artifact: ArtifactItem, content: string) => void;
  onRequestAiEdit?: (artifact: ArtifactItem, content: string) => void;
  onSyncArtifact?: (artifact: ArtifactItem) => void;
  onDeleteArtifact?: (artifactId: string) => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_OPTIONS: Array<{ id: 'all' | ArtifactCategory; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'document', label: 'Tài liệu' },
  { id: 'table', label: 'Bảng / Sheet' },
  { id: 'slide', label: 'Slide' },
  { id: 'mini_app', label: 'Mini-App' },
  { id: 'code', label: 'Mã nguồn' },
];

export const ArtifactSpaceView: React.FC<ArtifactSpaceViewProps> = ({
  artifacts,
  projects,
  selectedArtifactId,
  onSelectArtifactId,
  onSaveAsPage,
  onRequestAiEdit,
  onSyncArtifact,
  onDeleteArtifact,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ArtifactCategory>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    selectedArtifactId ?? artifacts[0]?.id ?? null,
  );

  const activeId = selectedArtifactId !== undefined ? selectedArtifactId : internalSelectedId;
  const setActiveId = (id: string | null) => {
    setInternalSelectedId(id);
    onSelectArtifactId?.(id);
  };

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) map.set(p.id, p.name);
    return map;
  }, [projects]);

  const filteredArtifacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...artifacts]
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)
      .filter((art) => {
        if (categoryFilter !== 'all') {
          const cat = art.artifactCategory ?? (art.kind === 'html' ? 'dashboard' : art.kind === 'markdown' ? 'document' : 'code');
          if (cat !== categoryFilter) return false;
        }
        if (projectFilter !== 'all') {
          if (projectFilter === 'none' && art.projectId) return false;
          if (projectFilter !== 'none' && art.projectId !== projectFilter) return false;
        }
        if (q) {
          const inTitle = art.title.toLowerCase().includes(q);
          const inPrompt = (art.evidence?.prompt ?? '').toLowerCase().includes(q);
          if (!inTitle && !inPrompt) return false;
        }
        return true;
      });
  }, [artifacts, categoryFilter, projectFilter, search]);

  const selectedArtifact = useMemo(
    () =>
      filteredArtifacts.find((a) => a.id === activeId) ??
      artifacts.find((a) => a.id === activeId) ??
      filteredArtifacts[0] ??
      null,
    [filteredArtifacts, artifacts, activeId],
  );

  const handleCreateInteractiveArtifact = async () => {
    const now = Date.now();
    const id = createId('art');
    const html = `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"/><style>
body{margin:0;padding:20px;font-family:Inter,system-ui,sans-serif;background:#18181b;color:#f4f4f5}
table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}
th,td{border:1px solid #2e2e34;padding:8px 10px;text-align:left}
th{background:#242429;color:#a1a1aa}
</style></head>
<body>
  <h2 style="margin:0;font-size:16px">Bảng phân bổ Ngân sách &amp; Hạng mục mới</h2>
  <p style="margin:4px 0 12px;font-size:12px;color:#a1a1aa">Artifact tương tác lưu trực tiếp trong Kho Artifact</p>
  <table>
    <thead><tr><th>Hạng mục</th><th>Phụ trách</th><th>Ưu tiên</th><th>Tiến độ</th></tr></thead>
    <tbody>
      <tr><td>Khởi tạo kiến trúc lõi</td><td>RON-SHO</td><td>Cao</td><td>100%</td></tr>
      <tr><td>Kiểm thử UAT vận hành</td><td>Team QA</td><td>Cao</td><td>85%</td></tr>
    </tbody>
  </table>
</body>
</html>`;

    const item: ArtifactItem = {
      id,
      sessionId: 'artifact_space',
      messageId: createId('msg'),
      projectId: projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : projects[0]?.id ?? null,
      title: `Bảng theo dõi mới (${new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})`,
      kind: 'html',
      artifactCategory: 'table',
      language: 'html',
      pinned: false,
      versions: [{ version: 1, content: html, note: 'Khởi tạo từ Kho Artifact', createdAt: now }],
      currentVersion: 1,
      evidence: {
        prompt: 'Tạo bảng theo dõi hạng mục tương tác trong Kho Artifact',
        model: 'manual-artifact',
      },
      requiredPermissions: [],
      consentedVersion: null,
      verificationState: 'DONE',
      createdAt: now,
      updatedAt: now,
    };

    await db.artifacts.put(item);
    onSyncArtifact?.(item);
    setActiveId(id);
    onNotify('Đã tạo Artifact mới trong Kho Artifact.');
  };

  const handleTogglePin = async (art: ArtifactItem) => {
    const next = { ...art, pinned: !art.pinned, updatedAt: Date.now() };
    await db.artifacts.put(next);
    onSyncArtifact?.(next);
  };

  const handleDelete = async (art: ArtifactItem) => {
    await db.artifacts.delete(art.id);
    onDeleteArtifact?.(art.id);
    if (selectedArtifact?.id === art.id) {
      setActiveId(null);
    }
    onNotify(`Đã xóa Artifact "${art.title}".`);
  };

  const handleSelectVersion = async (artifactId: string, version: number) => {
    const target = artifacts.find((a) => a.id === artifactId);
    if (!target) return;
    const next = { ...target, currentVersion: version, updatedAt: Date.now() };
    await db.artifacts.put(next);
    onSyncArtifact?.(next);
  };

  const handleVerifyArtifact = async (artifactId: string) => {
    const target = artifacts.find((a) => a.id === artifactId);
    if (!target) return;
    const activeVer =
      target.versions.find((v) => v.version === target.currentVersion) ??
      target.versions[target.versions.length - 1];
    const gate = await evaluateArtifactAuthorityGate({
      workId: target.authorityReceipt?.workId || target.sessionId || `work_${target.id}`,
      artifactId: target.id,
      currentVersion: target.currentVersion,
      currentContent: activeVer?.content ?? '',
      receipt: target.authorityReceipt ?? null,
      acceptedByHuman: false,
      staleSourceDetected: Boolean(target.staleNeedsRecheck),
    });
    if (!gate.canVerify || !gate.receiptValid) {
      onNotify(`GP-07 Chặn xác minh: ${gate.reason}`);
      return;
    }
    const next: ArtifactItem = { ...target, verificationState: 'VERIFIED', updatedAt: Date.now() };
    await db.artifacts.put(next);
    onSyncArtifact?.(next);
    onNotify('Đã xác nhận Artifact đạt chuẩn VERIFIED kèm receipt độc lập.');
  };

  const handleAcceptArtifact = async (artifactId: string) => {
    const target = artifacts.find((a) => a.id === artifactId);
    if (!target) return;
    const activeVer =
      target.versions.find((v) => v.version === target.currentVersion) ??
      target.versions[target.versions.length - 1];
    const gate = await evaluateArtifactAuthorityGate({
      workId: target.authorityReceipt?.workId || target.sessionId || `work_${target.id}`,
      artifactId: target.id,
      currentVersion: target.currentVersion,
      currentContent: activeVer?.content ?? '',
      receipt: target.authorityReceipt ?? null,
      acceptedByHuman: false,
      staleSourceDetected: Boolean(target.staleNeedsRecheck),
    });
    if (!gate.canAccept || !gate.receiptValid) {
      onNotify(`GP-07 Chặn nghiệm thu: ${gate.reason}`);
      return;
    }
    const next: ArtifactItem = {
      ...target,
      acceptedByHuman: true,
      verificationState: 'VERIFIED',
      updatedAt: Date.now(),
    };
    await db.artifacts.put(next);
    onSyncArtifact?.(next);
    onNotify('Đã nghiệm thu Artifact (ACCEPTED · có receipt độc lập).');
  };

  return (
    <div data-testid="artifact-space-view" className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Sticky Top Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Box className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.8} />
            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Kho Artifact (Sản phẩm)
            </h1>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {artifacts.length} sản phẩm
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Tự động lưu Tài liệu, Bảng, Slide, HTML Dashboard &amp; Mini-App kèm Bằng chứng, Diff phiên bản và Re-consent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FeatureExplainerButton featureId="artifact_canvas" compact />
          <button
            type="button"
            data-testid="create-artifact-btn"
            onClick={() => void handleCreateInteractiveArtifact()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo Artifact mới</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left List & Filters */}
        <section className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/45 lg:w-[340px] lg:border-r lg:border-b-0">
          <div className="space-y-2.5 border-b border-[var(--border-hairline)] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm sản phẩm theo tên hoặc prompt…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | ArtifactCategory)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    Loại: {c.label}
                  </option>
                ))}
              </select>
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              >
                <option value="all">Mọi dự án</option>
                <option value="none">Chưa gắn dự án</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="max-h-60 divide-y divide-[var(--border-hairline)] overflow-y-auto lg:max-h-none lg:flex-1">
            {filteredArtifacts.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                Chưa có Artifact nào khớp bộ lọc.
              </div>
            ) : (
              filteredArtifacts.map((art) => {
                const isActive = selectedArtifact?.id === art.id;
                const needsConsent = requiresPermissionReconsent(art);
                const projName = art.projectId ? projectNameById.get(art.projectId) : null;
                return (
                  <div
                    key={art.id}
                    data-testid={`artifact-list-item-${art.id}`}
                    onClick={() => setActiveId(art.id)}
                    className={`group cursor-pointer px-3.5 py-3 transition-colors ${
                      isActive ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {art.title}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                          {(art.artifactCategory || art.kind).toUpperCase()} · v{art.currentVersion}
                          {projName ? ` · ${projName}` : ''} · {formatViDateTime(art.updatedAt)}
                        </div>
                        {needsConsent && (
                          <div className="mt-1 text-[11px] font-medium text-amber-500">
                            Cần cấp phép lại cho v{art.currentVersion}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleTogglePin(art);
                          }}
                          title={art.pinned ? 'Bỏ ghim' : 'Ghim lên Sidebar'}
                          className={`flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--bg-hover)] ${
                            art.pinned ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(art);
                          }}
                          title="Xóa Artifact"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Interactive Runner & Intelligence Canvas */}
        <section className="min-h-0 flex-1 overflow-hidden">
          {selectedArtifact ? (
            <ArtifactCanvas
              key={selectedArtifact.id}
              artifact={selectedArtifact}
              fullWidth
              onSelectVersion={(id, ver) => void handleSelectVersion(id, ver)}
              onUpdateArtifact={(updated) => onSyncArtifact?.(updated)}
              onVerifyArtifact={(id) => void handleVerifyArtifact(id)}
              onAcceptArtifact={(id) => void handleAcceptArtifact(id)}
              onSaveAsPage={onSaveAsPage}
              onRequestAiEdit={(art, content) => {
                if (onRequestAiEdit) onRequestAiEdit(art, content);
                else onNotify('Đã chuyển Artifact sang AI Chat để tiếp tục tinh chỉnh.');
              }}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <Box className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.5} />
              <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                Chọn một Artifact để xem &amp; chạy trực tiếp
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Hoặc yêu cầu AI Chat tạo Dashboard, Bảng biểu, Slide hoặc Tài liệu mới.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
