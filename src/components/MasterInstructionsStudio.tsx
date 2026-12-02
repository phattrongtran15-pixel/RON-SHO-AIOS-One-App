import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  FileUp,
  RefreshCw,
  RotateCcw,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { buildAppArchitectureManifest } from '../core/appManifest';
import {
  applyPersonalityPreset,
  buildMasterInstructionsBlock,
  createDefaultMasterInstructions,
  estimateMasterInstructionTokens,
  parseAgentsMdImport,
  PERSONALITY_PRESETS,
  syncManifestIntoSystemKnowledge,
  type CritiqueLevel,
  type MasterInstructionsConfig,
  type ResponseLengthPref,
} from '../core/masterInstructions';

interface MasterInstructionsStudioProps {
  config: MasterInstructionsConfig;
  onChange: (next: MasterInstructionsConfig) => void;
  onNotify?: (msg: string) => void;
}

export const MasterInstructionsStudio: React.FC<MasterInstructionsStudioProps> = ({
  config,
  onChange,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showPreview, setShowPreview] = useState(false);

  const compiledBlock = useMemo(() => buildMasterInstructionsBlock(config), [config]);
  const estimatedTokens = useMemo(
    () => estimateMasterInstructionTokens(compiledBlock),
    [compiledBlock],
  );

  const handleImportAgentsMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAgentsMdImport(text);
      if (!parsed.ok) {
        onNotify?.(parsed.error);
        return;
      }
      onChange({
        ...config,
        systemKnowledgeMd: parsed.content,
        updatedAt: Date.now(),
      });
      onNotify?.(`Đã nhập ${parsed.lineCount} dòng từ tệp "${file.name}" vào Tri thức Hệ thống.`);
    } catch {
      onNotify?.('Không thể đọc tệp AGENTS.md.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSyncFromManifest = () => {
    const manifest = buildAppArchitectureManifest();
    const synced = syncManifestIntoSystemKnowledge(config.systemKnowledgeMd, manifest);
    onChange({
      ...config,
      systemKnowledgeMd: synced,
      updatedAt: Date.now(),
    });
    onNotify?.(`Đã đồng bộ cấu trúc từ AppManifest (${manifest.version}) vào RON-SHO.md.`);
  };

  const handleResetDefaults = () => {
    onChange(createDefaultMasterInstructions());
    onNotify?.('Đã khôi phục Chỉ thị nền RON-SHO.md mặc định.');
  };

  return (
    <div className="space-y-6" data-testid="master-instructions-studio">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Cá nhân hóa &amp; Chỉ thị nền (Master Instructions)
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Trung tâm duy nhất tự động nạp vào System Instruction của mọi phiên Chat, Bot Room và
            Agent · Có nút bật/tắt nhanh trong Context Basket để kiểm soát token.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums"
            data-testid="master-instructions-token-badge"
          >
            ~{estimatedTokens} tokens
          </span>
          <button
            type="button"
            data-testid="master-instructions-enabled-toggle"
            onClick={() => onChange({ ...config, enabled: !config.enabled, updatedAt: Date.now() })}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              config.enabled
                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-400'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {config.enabled ? 'Đang tự động nạp' : 'Đang tắt nạp nền'}
          </button>
        </div>
      </header>

      {/* BLOCK 1: HỒ SƠ CHỦ NHÂN (ABOUT OWNER) */}
      <section className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                1. Hồ sơ Chủ nhân (About Owner)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Thông tin về anh Ron, mục tiêu chiến lược và nguyên tắc ưu tiên cốt lõi
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={config.includeOwnerProfile}
              onChange={(e) =>
                onChange({ ...config, includeOwnerProfile: e.target.checked, updatedAt: Date.now() })
              }
            />
            Nạp khối này
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">Tên Chủ nhân</label>
            <input
              type="text"
              data-testid="owner-name-input"
              value={config.ownerProfile.ownerName}
              onChange={(e) =>
                onChange({
                  ...config,
                  ownerProfile: { ...config.ownerProfile, ownerName: e.target.value },
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
              Vai trò &amp; Bối cảnh
            </label>
            <input
              type="text"
              value={config.ownerProfile.roleAndContext}
              onChange={(e) =>
                onChange({
                  ...config,
                  ownerProfile: { ...config.ownerProfile, roleAndContext: e.target.value },
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
            Mục tiêu chiến lược
          </label>
          <textarea
            rows={2}
            value={config.ownerProfile.strategicGoals}
            onChange={(e) =>
              onChange({
                ...config,
                ownerProfile: { ...config.ownerProfile, strategicGoals: e.target.value },
                updatedAt: Date.now(),
              })
            }
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
            Nguyên tắc ưu tiên (evidence-first, working-first, thẳng thắn)
          </label>
          <textarea
            rows={2}
            value={config.ownerProfile.corePrinciples}
            onChange={(e) =>
              onChange({
                ...config,
                ownerProfile: { ...config.ownerProfile, corePrinciples: e.target.value },
                updatedAt: Date.now(),
              })
            }
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      </section>

      {/* BLOCK 2: TRI THỨC HỆ THỐNG RON-SHO.MD / AGENTS.MD */}
      <section className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                2. Tri thức Hệ thống RON-SHO (RON-SHO.md / AGENTS.md)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Kiến trúc 8+2, 10 Core Blocks, bộ luật GP-02/GP-04/GP-07/GP-09, Bridge PC &amp; Vault
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={config.includeSystemKnowledge}
              onChange={(e) =>
                onChange({
                  ...config,
                  includeSystemKnowledge: e.target.checked,
                  updatedAt: Date.now(),
                })
              }
            />
            Nạp khối này
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt"
            onChange={(e) => void handleImportAgentsMd(e)}
            className="hidden"
          />
          <button
            type="button"
            data-testid="import-agents-md-btn"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <FileUp className="h-3.5 w-3.5" />
            Nhập từ tệp AGENTS.md
          </button>
          <button
            type="button"
            data-testid="sync-manifest-md-btn"
            onClick={handleSyncFromManifest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Đồng bộ từ AppManifest
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Khôi phục mặc định
          </button>
        </div>

        <textarea
          rows={8}
          data-testid="ronsho-md-textarea"
          value={config.systemKnowledgeMd}
          onChange={(e) =>
            onChange({ ...config, systemKnowledgeMd: e.target.value, updatedAt: Date.now() })
          }
          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </section>

      {/* BLOCK 3: SETUP TÍNH CÁCH & PHONG CÁCH AI */}
      <section className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                3. Setup Tính cách &amp; Phong cách AI (Personality &amp; Style Studio)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Chọn Preset tính cách, cách xưng hô, độ gắt phản biện GP-07 và độ dài câu trả lời
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={config.includePersonalityStyle}
              onChange={(e) =>
                onChange({
                  ...config,
                  includePersonalityStyle: e.target.checked,
                  updatedAt: Date.now(),
                })
              }
            />
            Nạp khối này
          </label>
        </div>

        {/* 4 Presets */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PERSONALITY_PRESETS.map((preset) => {
            const active = config.personality.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`personality-preset-${preset.id}`}
                onClick={() => {
                  onChange(applyPersonalityPreset(config, preset.id));
                  onNotify?.(`Đã áp dụng tính cách AI: ${preset.labelVi}.`);
                }}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {preset.labelVi}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" />}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{preset.tagline}</p>
              </button>
            );
          })}
        </div>

        {/* Addressing, Critique, Response Length */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
              Xưng hô (VD: anh Ron / em)
            </label>
            <input
              type="text"
              data-testid="personality-addressing-input"
              value={config.personality.addressingStyle}
              onChange={(e) =>
                onChange({
                  ...config,
                  personality: { ...config.personality, addressingStyle: e.target.value },
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">Mức phản biện</label>
            <select
              data-testid="personality-critique-select"
              value={config.personality.critiqueLevel}
              onChange={(e) =>
                onChange({
                  ...config,
                  personality: {
                    ...config.personality,
                    critiqueLevel: e.target.value as CritiqueLevel,
                  },
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="gentle">Nhẹ nhàng</option>
              <option value="balanced">Cân bằng</option>
              <option value="gp07_strict">Phản biện gắt GP-07</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
              Độ dài câu trả lời
            </label>
            <select
              data-testid="personality-length-select"
              value={config.personality.responseLength}
              onChange={(e) =>
                onChange({
                  ...config,
                  personality: {
                    ...config.personality,
                    responseLength: e.target.value as ResponseLengthPref,
                  },
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="concise">Siêu gọn</option>
              <option value="standard">Chuẩn</option>
              <option value="deep">Chuyên sâu</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
            Ghi chú phong cách bổ sung
          </label>
          <textarea
            rows={2}
            value={config.personality.customToneNote}
            onChange={(e) =>
              onChange({
                ...config,
                personality: { ...config.personality, customToneNote: e.target.value },
                updatedAt: Date.now(),
              })
            }
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </div>
      </section>

      {/* Live Compiled Prompt Preview */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-3">
        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
        >
          {showPreview ? 'Ẩn xem trước System Instruction đã biên dịch' : 'Xem trước khối System Instruction sẽ gửi cho AI'}
        </button>
        {showPreview && (
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-[11px] text-[var(--text-secondary)]">
            {compiledBlock || '(Đang tắt — không nạp thêm token vào System Instruction)'}
          </pre>
        )}
      </div>
    </div>
  );
};
