import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Play, Plus, Trash2, Users } from 'lucide-react';
import { GEMINI_MODELS, streamAiResponse } from '../../core/aiGateway';
import { createId, db } from '../../core/db';
import type {
  AiRole,
  AppSettings,
  ContextBlock,
  Project,
  SlashCommand,
  WorkspacePage,
} from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { BotRooms } from './BotRooms';
import { WorkforceRosterPanel } from './WorkforceRosterPanel';

interface WorkbenchCustomizeProps {
  roles: AiRole[];
  contexts: ContextBlock[];
  commands: SlashCommand[];
  settings: AppSettings;
  projects?: Project[];
  pages?: WorkspacePage[];
  activeProjectId?: string | null;
  authUser?: User | null;
  serverGeminiConfigured?: boolean;
  bridgeConnected?: boolean | null;
  openWorkforceNonce?: number;
  onNotify: (msg: string) => void;
}

export const WorkbenchCustomize: React.FC<WorkbenchCustomizeProps> = ({
  roles,
  contexts,
  commands,
  settings,
  projects = [],
  pages = [],
  activeProjectId = null,
  authUser = null,
  serverGeminiConfigured = false,
  bridgeConnected = null,
  openWorkforceNonce = 0,
  onNotify,
}) => {
  const [tab, setTab] = useState<'roles' | 'workforce' | 'contexts' | 'commands' | 'arena'>('roles');
  const [workforceSubView, setWorkforceSubView] = useState<'rooms' | 'roster'>('rooms');

  useEffect(() => {
    if (openWorkforceNonce > 0) {
      setTab('workforce');
    }
  }, [openWorkforceNonce]);

  // Arena state
  const [arenaPrompt, setArenaPrompt] = useState('');
  const [leftModel, setLeftModel] = useState<string>(GEMINI_MODELS[0].id);
  const [rightModel, setRightModel] = useState<string>(GEMINI_MODELS[1].id);
  const [leftRoleId, setLeftRoleId] = useState<string>(roles[0]?.id ?? '');
  const [rightRoleId, setRightRoleId] = useState<string>(roles[1]?.id ?? roles[0]?.id ?? '');
  const [leftOut, setLeftOut] = useState('');
  const [rightOut, setRightOut] = useState('');
  const [leftErr, setLeftErr] = useState('');
  const [rightErr, setRightErr] = useState('');
  const [arenaRunning, setArenaRunning] = useState(false);

  // Roles CRUD
  const addRole = async () => {
    await db.roles.put({
      id: createId('role'),
      name: 'Vai trò mới',
      description: 'Mô tả ngắn về góc nhìn chuyên môn',
      systemPrompt: 'Trả lời rõ ràng, ngắn gọn bằng tiếng Việt.',
      isDefault: false,
      createdAt: Date.now(),
    });
    onNotify('Đã thêm Vai trò AI mới.');
  };

  const addContext = async () => {
    await db.contexts.put({
      id: createId('ctx'),
      title: 'Tri thức nền mới',
      content: 'Ghi chú bối cảnh hoặc nguyên tắc cố định mà AI cần tuân theo.',
      enabledByDefault: false,
      createdAt: Date.now(),
    });
    onNotify('Đã thêm khối Tri thức nền.');
  };

  const addCommand = async () => {
    await db.commands.put({
      id: createId('cmd'),
      trigger: `/lenh${commands.length + 1}`,
      label: 'Lệnh tắt mới',
      description: 'Mẫu câu lệnh dùng nhanh trong khung chat',
      template: 'Hãy thực hiện yêu cầu sau:\n\n',
      createdAt: Date.now(),
    });
    onNotify('Đã thêm Lệnh tắt mới.');
  };

  const runArena = async () => {
    if (!arenaPrompt.trim()) {
      onNotify('Nhập nội dung cần so sánh trước khi chạy Arena.');
      return;
    }

    setArenaRunning(true);
    setLeftOut('');
    setRightOut('');
    setLeftErr('');
    setRightErr('');

    const leftRole = roles.find((r) => r.id === leftRoleId);
    const rightRole = roles.find((r) => r.id === rightRoleId);

    const runSide = async (
      model: string,
      systemPrompt: string,
      onDelta: (t: string) => void,
      onErr: (e: string) => void,
    ) => {
      try {
        await streamAiResponse({
          settings,
          model,
          messages: [
            {
              id: createId('arena'),
              role: 'user',
              content: arenaPrompt.trim(),
              createdAt: Date.now(),
            },
          ],
          systemInstruction: systemPrompt,
          enableWebSearch: false,
          enableTools: false,
          onChunk: onDelta,
        });
      } catch (err: unknown) {
        onErr(err instanceof Error ? err.message : 'Lỗi khi chạy mô hình.');
      }
    };

    await Promise.all([
      runSide(
        leftModel,
        leftRole?.systemPrompt ?? '',
        (d) => setLeftOut((p) => p + d),
        (e) => setLeftErr(e),
      ),
      runSide(
        rightModel,
        rightRole?.systemPrompt ?? '',
        (d) => setRightOut((p) => p + d),
        (e) => setRightErr(e),
      ),
    ]);

    setArenaRunning(false);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Tùy chỉnh
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Quản lý Vai trò AI, Tri thức nền cố định, Lệnh tắt (/) và so sánh trực tiếp trong Arena.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
          {[
            { id: 'roles', label: 'Vai trò AI' },
            { id: 'workforce', label: 'Đội AI (Workforce)' },
            { id: 'contexts', label: 'Tri thức nền cố định' },
            { id: 'commands', label: 'Lệnh tắt (/)' },
            { id: 'arena', label: 'Arena' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`customize-tab-${item.id}`}
              onClick={() => setTab(item.id as typeof tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {/* Tab 1: Vai trò AI */}
        {tab === 'roles' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)]">
                {roles.length} vai trò đã cấu hình
              </span>
              <button
                type="button"
                onClick={addRole}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Thêm vai trò</span>
              </button>
            </div>

            <div className="space-y-3">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) => db.roles.update(r.id, { name: e.target.value })}
                      aria-label="Tên vai trò AI"
                      className="min-w-[180px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={r.description}
                      onChange={(e) => db.roles.update(r.id, { description: e.target.value })}
                      aria-label="Mô tả vai trò AI"
                      className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-secondary)] focus:outline-none"
                    />
                    {!r.isDefault && (
                      <button
                        type="button"
                        onClick={() => db.roles.delete(r.id)}
                        aria-label={`Xóa vai trò ${r.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={r.systemPrompt}
                    onChange={(e) => db.roles.update(r.id, { systemPrompt: e.target.value })}
                    aria-label={`Hướng dẫn hệ thống cho ${r.name}`}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] focus:outline-none"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      data-testid={`role-multilayer-toggle-${r.id}`}
                      checked={Boolean(r.multiLayerDefault)}
                      onChange={(e) =>
                        void db.roles.update(r.id, { multiLayerDefault: e.target.checked })
                      }
                      className="h-3.5 w-3.5 rounded border-[var(--border-hairline)] accent-[var(--accent-primary)]"
                    />
                    <span>
                      Bật mặc định <strong>Tư duy đa lớp GP-07</strong> (tự phản biện 3 bước trước khi chốt kết luận)
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 1.5: Đội AI (Workforce upgraded to Team Bot & Multi-Bot Group Chat Room + Roster) */}
        {tab === 'workforce' && (
          <div className="flex h-full min-h-[620px] flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Users className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <span className="font-semibold text-[var(--text-primary)]">
                  Hệ thống Team Bot &amp; Multi-Bot Group Chat Room
                </span>
                <span className="hidden text-[var(--text-muted)] sm:inline">
                  · Bộ nhớ riêng từng Bot · @mention / Hội đồng Phản biện / Handoff · Dexie + Cloud
                </span>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
                <button
                  type="button"
                  data-testid="workforce-subtab-rooms"
                  onClick={() => setWorkforceSubView('rooms')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    workforceSubView === 'rooms'
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Phòng Chat Nhóm
                </button>
                <button
                  type="button"
                  data-testid="workforce-subtab-roster"
                  onClick={() => setWorkforceSubView('roster')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    workforceSubView === 'roster'
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Điều phối &amp; Tuyển dụng
                </button>
              </div>
            </div>

            {workforceSubView === 'rooms' ? (
              <div className="min-h-[540px] flex-1 overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                <BotRooms
                  settings={settings}
                  projects={projects}
                  pages={pages}
                  activeProjectId={activeProjectId}
                  serverGeminiConfigured={serverGeminiConfigured}
                  authUser={authUser}
                  onNotify={onNotify}
                />
              </div>
            ) : (
              <WorkforceRosterPanel
                roles={roles}
                settings={settings}
                serverGeminiConfigured={serverGeminiConfigured}
                bridgeConnected={bridgeConnected}
                authUser={authUser}
                onOpenBotRoom={() => setWorkforceSubView('rooms')}
                onOpenArenaWithComparison={({ prompt, leftRoleId: lId, rightRoleId: rId }) => {
                  setArenaPrompt(prompt);
                  setLeftRoleId(lId);
                  setRightRoleId(rId);
                  setTab('arena');
                }}
                onNotify={onNotify}
              />
            )}
          </div>
        )}

        {/* Tab 2: Tri thức nền cố định */}
        {tab === 'contexts' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)]">
                Đính kèm nhanh vào cuộc trò chuyện qua nút “+” trong khung nhập.
              </span>
              <button
                type="button"
                onClick={addContext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Thêm tri thức nền</span>
              </button>
            </div>

            <div className="space-y-3">
              {contexts.map((c) => (
                <div
                  key={c.id}
                  className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={c.title}
                      onChange={(e) => db.contexts.update(c.id, { title: e.target.value })}
                      aria-label="Tiêu đề tri thức nền"
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] focus:outline-none"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={c.enabledByDefault}
                        onChange={(e) =>
                          db.contexts.update(c.id, { enabledByDefault: e.target.checked })
                        }
                        className="h-4 w-4 accent-[var(--text-primary)]"
                      />
                      <span>Bật sẵn</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => db.contexts.delete(c.id)}
                      aria-label={`Xóa tri thức nền ${c.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={c.content}
                    onChange={(e) => db.contexts.update(c.id, { content: e.target.value })}
                    aria-label={`Nội dung ${c.title}`}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: Lệnh tắt (/) */}
        {tab === 'commands' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)]">
                Gõ dấu <code className="font-mono">/</code> trong khung chat để chèn nhanh mẫu câu lệnh.
              </span>
              <button
                type="button"
                onClick={addCommand}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Thêm lệnh tắt</span>
              </button>
            </div>

            <div className="space-y-3">
              {commands.map((cmd) => (
                <div
                  key={cmd.id}
                  className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={cmd.trigger}
                      onChange={(e) => db.commands.update(cmd.id, { trigger: e.target.value })}
                      aria-label="Từ khóa lệnh tắt"
                      className="w-36 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={cmd.label}
                      onChange={(e) => db.commands.update(cmd.id, { label: e.target.value })}
                      aria-label="Nhãn lệnh tắt"
                      className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={cmd.description}
                      onChange={(e) => db.commands.update(cmd.id, { description: e.target.value })}
                      aria-label="Mô tả lệnh tắt"
                      className="min-w-[180px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-secondary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => db.commands.delete(cmd.id)}
                      aria-label={`Xóa lệnh ${cmd.trigger}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={cmd.template}
                    onChange={(e) => db.commands.update(cmd.id, { template: e.target.value })}
                    aria-label={`Mẫu nội dung cho ${cmd.trigger}`}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Arena (2-column side-by-side comparison) */}
        {tab === 'arena' && (
          <div className="mx-auto max-w-6xl space-y-5">
            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <textarea
                rows={3}
                value={arenaPrompt}
                onChange={(e) => setArenaPrompt(e.target.value)}
                placeholder="Nhập câu hỏi để so sánh song song 2 mô hình hoặc 2 vai trò AI…"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={arenaRunning}
                  onClick={runArena}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{arenaRunning ? 'Đang đối chiếu…' : 'Chạy so sánh 2 cột'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Column A */}
              <div className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] p-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Cột A</span>
                  <select
                    aria-label="Chọn mô hình Cột A"
                    value={leftModel}
                    onChange={(e) => setLeftModel(e.target.value)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Chọn vai trò Cột A"
                    value={leftRoleId}
                    onChange={(e) => setLeftRoleId(e.target.value)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-h-[260px] flex-1 p-4">
                  {leftErr ? (
                    <p className="text-xs text-red-400">{leftErr}</p>
                  ) : leftOut ? (
                    <MarkdownRenderer content={leftOut} />
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      Phản hồi Cột A sẽ hiển thị tại đây.
                    </p>
                  )}
                </div>
              </div>

              {/* Column B */}
              <div className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] p-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Cột B</span>
                  <select
                    aria-label="Chọn mô hình Cột B"
                    value={rightModel}
                    onChange={(e) => setRightModel(e.target.value)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Chọn vai trò Cột B"
                    value={rightRoleId}
                    onChange={(e) => setRightRoleId(e.target.value)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-h-[260px] flex-1 p-4">
                  {rightErr ? (
                    <p className="text-xs text-red-400">{rightErr}</p>
                  ) : rightOut ? (
                    <MarkdownRenderer content={rightOut} />
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      Phản hồi Cột B sẽ hiển thị tại đây.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
