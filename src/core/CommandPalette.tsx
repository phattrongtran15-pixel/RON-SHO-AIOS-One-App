import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  FileText,
  Folder,
  Globe,
  MessageSquare,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { GEMINI_MODELS } from './aiGateway';
import { searchCommandPalette, type PaletteResultItem } from './logic';
import type { DomainId, Project, Session, WorkspacePage } from './types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  pages: WorkspacePage[];
  sessions: Session[];
  projects: Project[];
  onSelectPage: (pageId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onSelectProject: (projectId: string) => void;
  onSelectSettingsCategory: (tab: 'providers' | 'backup' | 'audit') => void;
  onSelectModel: (modelId: string) => void;
  onSelectDomain: (domain: DomainId) => void;
  onRunAction: (actionId: string) => void;
}

const CATEGORY_LABELS: Record<PaletteResultItem['category'], string> = {
  page: 'Trang tài liệu',
  session: 'Phiên Co-Pilot',
  project: 'Dự án',
  settings: 'Cài đặt',
  model: 'Mô hình AI',
  domain: 'Không gian',
  action: 'Thao tác nhanh',
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  pages,
  sessions,
  projects,
  onSelectPage,
  onSelectSession,
  onSelectProject,
  onSelectSettingsCategory,
  onSelectModel,
  onSelectDomain,
  onRunAction,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(
    () =>
      searchCommandPalette({
        query,
        pages,
        sessions,
        projects,
        models: GEMINI_MODELS.map((m) => ({ id: m.id, label: m.label })),
      }),
    [query, pages, sessions, projects],
  );

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length,
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        executeItem(items[selectedIndex]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, items, selectedIndex]);

  if (!open) return null;

  const executeItem = (item: PaletteResultItem) => {
    onClose();
    if (item.category === 'page') onSelectPage(item.payload);
    else if (item.category === 'session') onSelectSession(item.payload);
    else if (item.category === 'project') onSelectProject(item.payload);
    else if (item.category === 'settings')
      onSelectSettingsCategory(item.payload as 'providers' | 'backup' | 'audit');
    else if (item.category === 'model') onSelectModel(item.payload);
    else if (item.category === 'domain') onSelectDomain(item.payload as DomainId);
    else if (item.category === 'action') onRunAction(item.payload);
  };

  const renderIcon = (cat: PaletteResultItem['category']) => {
    switch (cat) {
      case 'page':
        return <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'session':
        return <MessageSquare className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'project':
        return <Folder className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'settings':
        return <Settings className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'model':
        return <Cpu className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'domain':
        return <Globe className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'action':
        return <Sparkles className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[2px] transition-opacity duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-popover)' }}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm trang, hội thoại, dự án, cài đặt hoặc lệnh…"
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">
              Không tìm thấy kết quả phù hợp cho “{query}”.
            </div>
          ) : (
            <div className="space-y-0.5">
              {items.slice(0, 30).map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-100 ${
                      active ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {renderIcon(item.category)}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="truncate text-xs text-[var(--text-muted)]">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span>↑↓ Di chuyển · Enter Chọn</span>
          <span>Esc Đóng</span>
        </div>
      </div>
    </div>
  );
};
