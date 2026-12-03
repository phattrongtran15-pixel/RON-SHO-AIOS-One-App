import React, { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRightLeft,
  AtSign,
  Bot,
  Brain,
  Check,
  Cloud,
  Loader2,
  MessageSquarePlus,
  Pin,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { streamAiResponse } from '../../core/aiGateway';
import {
  deleteTeamBotRoomFromCloud,
  syncTeamBotRoomToCloud,
  syncTeamBotToCloud,
} from '../../core/cloudSync';
import { createId, db, logAudit } from '../../core/db';
import {
  buildBotTurnSystemPrompt,
  evaluateRoomBotCapacity,
  normalizeBotHandle,
  routeRoomTurn,
  upsertBotMemory,
  type TeamBotCoordinationMode,
  type TeamBotProfile,
  type TeamBotRoom,
  type TeamBotRoomMessage,
} from '../../core/teamBotRooms';
import { evaluateFocusFilter } from '../../core/customAgentsSeries';
import {
  buildMasterInstructionsBlock,
  loadMasterInstructions,
} from '../../core/masterInstructions';
import type { AppSettings, Project, WorkspacePage } from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface BotRoomsProps {
  settings: AppSettings;
  projects: Project[];
  pages: WorkspacePage[];
  activeProjectId: string | null;
  serverGeminiConfigured: boolean;
  authUser?: User | null;
  onNotify: (msg: string) => void;
}

const MODE_OPTIONS: Array<{
  id: TeamBotCoordinationMode;
  label: string;
  desc: string;
}> = [
  { id: 'mention', label: 'Direct (@Mention)', desc: 'Gọi đích danh từng Bot bằng @handle' },
  { id: 'debate', label: 'Debate (Phản biện)', desc: 'Hội đồng các Bot phản biện chéo → Primary Bot tổng hợp' },
  { id: 'handoff', label: 'Handoff (Bàn giao)', desc: 'Primary Bot tự động bàn giao đúng chuyên môn' },
  { id: 'foreman', label: 'Foreman (Điều phối)', desc: 'Bot Điều phối giao việc song song cho Bot chuyên môn rồi tổng hợp 1 báo cáo' },
];

export const BotRooms: React.FC<BotRoomsProps> = ({
  settings,
  projects,
  pages,
  activeProjectId,
  serverGeminiConfigured,
  authUser = null,
  onNotify,
}) => {
  const [syncingCloud, setSyncingCloud] = useState(false);
  const bots =
    useLiveQuery(
      () =>
        db.team_bots
          .toArray()
          .then((list) => [...list].sort((a, b) => a.createdAt - b.createdAt)),
      [],
    ) ?? [];
  const rooms =
    useLiveQuery(
      () =>
        db.team_bot_rooms
          .toArray()
          .then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [rosterOpen, setRosterOpen] = useState(false);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  // Create room form
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomTopic, setNewRoomTopic] = useState('');
  const [newRoomProjectId, setNewRoomProjectId] = useState<string>(activeProjectId ?? '');

  // Create bot / add memory form
  const [creatingBot, setCreatingBot] = useState(false);
  const [newBotName, setNewBotName] = useState('');
  const [newBotHandle, setNewBotHandle] = useState('');
  const [newBotSpecialty, setNewBotSpecialty] = useState('');
  const [newBotPrompt, setNewBotPrompt] = useState('');
  const [newMemoryText, setNewMemoryText] = useState('');

  // Room composer + @mention autocomplete
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [activeRunningHandle, setActiveRunningHandle] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const filteredRooms = useMemo(() => {
    if (projectFilter === 'all') return rooms;
    if (projectFilter === 'none') return rooms.filter((r) => !r.projectId);
    return rooms.filter((r) => r.projectId === projectFilter);
  }, [rooms, projectFilter]);

  const activeRoom: TeamBotRoom | null = useMemo(() => {
    if (selectedRoomId) {
      const hit = rooms.find((r) => r.id === selectedRoomId);
      if (hit) return hit;
    }
    return filteredRooms[0] ?? rooms[0] ?? null;
  }, [rooms, filteredRooms, selectedRoomId]);

  const activeRoomBots = useMemo(() => {
    if (!activeRoom) return [];
    return activeRoom.botIds
      .map((id) => bots.find((b) => b.id === id))
      .filter((b): b is TeamBotProfile => Boolean(b));
  }, [activeRoom, bots]);

  const botCapacity = useMemo(
    () => evaluateRoomBotCapacity(activeRoomBots.length),
    [activeRoomBots.length],
  );

  const focusFilterResult = useMemo(() => {
    if (!input.trim() || !settings.quarterlyGoals?.length) return null;
    const res = evaluateFocusFilter(input, settings.quarterlyGoals);
    return res.aligned ? null : res;
  }, [input, settings.quarterlyGoals]);

  const selectedBot: TeamBotProfile | null = useMemo(() => {
    if (selectedBotId) {
      const hit = bots.find((b) => b.id === selectedBotId);
      if (hit) return hit;
    }
    return bots[0] ?? null;
  }, [bots, selectedBotId]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const pool = activeRoomBots.length > 0 ? activeRoomBots : bots;
    return pool.filter(
      (b) =>
        b.handle.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.specialty.toLowerCase().includes(q),
    );
  }, [mentionQuery, activeRoomBots, bots]);

  const handleInputChange = (val: string) => {
    setInput(val);
    const match = val.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1] ?? '');
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (bot: TeamBotProfile) => {
    const replaced = input.replace(/(?:^|\s)@([^\s@]*)$/, (m) => {
      const leadingSpace = m.startsWith(' ') ? ' ' : '';
      return `${leadingSpace}${bot.handle} `;
    });
    setInput(replaced);
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const persistBot = async (bot: TeamBotProfile) => {
    await db.team_bots.put(bot);
    if (authUser?.emailVerified) {
      void syncTeamBotToCloud(authUser, bot).catch(() => {});
    }
  };

  const persistRoom = async (room: TeamBotRoom) => {
    await db.team_bot_rooms.put(room);
    if (authUser?.emailVerified) {
      void syncTeamBotRoomToCloud(authUser, room).catch(() => {});
    }
  };

  const handleSyncTeamToCloud = async () => {
    if (!authUser?.emailVerified) {
      onNotify('Đăng nhập Google trong Cài đặt để đồng bộ Đội Bot & Phòng Chat lên Cloud.');
      return;
    }
    setSyncingCloud(true);
    try {
      await Promise.all([
        ...bots.map((b) => syncTeamBotToCloud(authUser, b)),
        ...rooms.map((r) => syncTeamBotRoomToCloud(authUser, r)),
      ]);
      onNotify(`Đã đồng bộ ${bots.length} Bot và ${rooms.length} Phòng Chat lên Firestore Cloud.`);
    } catch {
      onNotify('Không thể đồng bộ Cloud lúc này. Dữ liệu vẫn an toàn trong Dexie cục bộ.');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleCreateRoom = async () => {
    const name = newRoomName.trim();
    if (!name) {
      onNotify('Vui lòng nhập tên Phòng Chat.');
      return;
    }
    const now = Date.now();
    const defaultBotIds = bots.slice(0, 4).map((b) => b.id);
    const room: TeamBotRoom = {
      id: createId('room'),
      name,
      topic: newRoomTopic.trim() || 'Thảo luận chuyên môn cùng Đội ngũ Bot',
      projectId: newRoomProjectId || null,
      botIds: defaultBotIds.length > 0 ? defaultBotIds : ['bot_chien_luoc'],
      coordinationMode: 'debate',
      pinned: false,
      messages: [
        {
          id: createId('rmsg'),
          senderType: 'system',
          content: `Đã mở phòng "${name}". Gõ @ để gọi đích danh từng Bot hoặc chuyển chế độ Hội đồng Phản biện / Tự động bàn giao.`,
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await persistRoom(room);
    setSelectedRoomId(room.id);
    setCreatingRoom(false);
    setNewRoomName('');
    setNewRoomTopic('');
    onNotify(`Đã tạo phòng "${room.name}".`);
  };

  const handleDeleteRoom = async (room: TeamBotRoom) => {
    await db.team_bot_rooms.delete(room.id);
    if (authUser?.emailVerified) {
      void deleteTeamBotRoomFromCloud(authUser, room.id).catch(() => {});
    }
    if (selectedRoomId === room.id) setSelectedRoomId(null);
    onNotify(`Đã xóa phòng "${room.name}".`);
  };

  const handleToggleBotInRoom = async (botId: string) => {
    if (!activeRoom) return;
    const exists = activeRoom.botIds.includes(botId);
    if (exists && activeRoom.botIds.length <= 1) {
      onNotify('Phòng cần ít nhất 1 Bot tham gia.');
      return;
    }
    const nextIds = exists
      ? activeRoom.botIds.filter((id) => id !== botId)
      : [...activeRoom.botIds, botId];
    await persistRoom({
      ...activeRoom,
      botIds: nextIds,
      updatedAt: Date.now(),
    });
  };

  const handleChangeMode = async (mode: TeamBotCoordinationMode) => {
    if (!activeRoom) return;
    await persistRoom({
      ...activeRoom,
      coordinationMode: mode,
      updatedAt: Date.now(),
    });
  };

  const handleAddBotMemory = async (bot: TeamBotProfile, text: string, source: 'manual' | 'learned' = 'manual') => {
    const cleaned = text.trim();
    if (!cleaned) return;
    const nextMemories = upsertBotMemory(bot.memories, cleaned, source, Date.now());
    await persistBot({
      ...bot,
      memories: nextMemories,
      updatedAt: Date.now(),
    });
    setNewMemoryText('');
    onNotify(`Đã lưu vào Bộ nhớ riêng của ${bot.handle}.`);
  };

  const handleDeleteBotMemory = async (bot: TeamBotProfile, memId: string) => {
    await persistBot({
      ...bot,
      memories: bot.memories.filter((m) => m.id !== memId),
      updatedAt: Date.now(),
    });
  };

  const handleCreateCustomBot = async () => {
    const name = newBotName.trim();
    const specialty = newBotSpecialty.trim();
    if (!name || !specialty) {
      onNotify('Vui lòng nhập Tên Bot và Chuyên môn.');
      return;
    }
    const handle = normalizeBotHandle(newBotHandle.trim() || name);
    const now = Date.now();
    const bot: TeamBotProfile = {
      id: createId('bot'),
      name,
      handle,
      specialty,
      description: specialty,
      isPrimary: false,
      systemPrompt:
        newBotPrompt.trim() ||
        `Bạn là ${handle} — chuyên gia ${specialty}. Trả lời ngắn gọn, thực chiến theo đúng chuyên môn hẹp của bạn.`,
      keywords: specialty
        .toLowerCase()
        .split(/[\s,&/]+/)
        .filter((w) => w.length >= 2),
      allowedTools: ['search_pages', 'read_page'],
      attachedDocIds: [],
      credentialsScope: 'workspace:read',
      memories: [],
      createdAt: now,
      updatedAt: now,
    };
    await persistBot(bot);
    setSelectedBotId(bot.id);
    setCreatingBot(false);
    setNewBotName('');
    setNewBotHandle('');
    setNewBotSpecialty('');
    setNewBotPrompt('');
    onNotify(`Đã thêm thành viên ${bot.handle} vào Đội ngũ Bot.`);
  };

  const handleSendRoomMessage = async () => {
    if (!activeRoom || isRunning) return;
    const text = input.trim();
    if (!text) return;

    const plannedTurns = routeRoomTurn({
      text,
      mode: activeRoom.coordinationMode,
      room: activeRoom,
      allBots: bots,
    });

    if (plannedTurns.length === 0) {
      onNotify('Phòng chưa có Bot nào. Hãy mời ít nhất 1 Bot vào phòng.');
      return;
    }

    const userMsg: TeamBotRoomMessage = {
      id: createId('rmsg'),
      senderType: 'user',
      content: text,
      modeUsed: activeRoom.coordinationMode,
      createdAt: Date.now(),
    };

    let workingMessages: TeamBotRoomMessage[] = [...activeRoom.messages, userMsg];
    await db.team_bot_rooms.update(activeRoom.id, {
      messages: workingMessages,
      updatedAt: Date.now(),
    });
    setInput('');
    setMentionQuery(null);
    setIsRunning(true);

    const priorTurnSummaries: Array<{ handle: string; content: string }> = [];
    const recentHistory = workingMessages
      .filter((m) => m.senderType !== 'system')
      .slice(-8)
      .map((m) => ({
        id: m.id,
        role: (m.senderType === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.botHandle ? `[${m.botHandle}] ${m.content}` : m.content,
        createdAt: m.createdAt,
      }));

    try {
      for (const turn of plannedTurns) {
        const { bot, roleInTurn, handoffMeta } = turn;
        setActiveRunningHandle(bot.handle);

        const sharedDocExcerpts = bot.attachedDocIds
          .map((pid) => pages.find((p) => p.id === pid))
          .filter((p): p is WorkspacePage => Boolean(p))
          .map((p) => ({ title: p.title, excerpt: p.content.slice(0, 600) }));

        const masterBlock = buildMasterInstructionsBlock(loadMasterInstructions());
        const botTurnPrompt = buildBotTurnSystemPrompt({
          bot,
          room: activeRoom,
          roleInTurn,
          priorTurnSummaries,
          handoffMeta,
          sharedDocExcerpts,
        });
        const systemInstruction = masterBlock
          ? `${masterBlock}\n\n${botTurnPrompt}`
          : botTurnPrompt;

        const botMsgId = createId('rmsg');
        const placeholder: TeamBotRoomMessage = {
          id: botMsgId,
          senderType: 'bot',
          botId: bot.id,
          botHandle: bot.handle,
          botName: bot.name,
          botSpecialty: bot.specialty,
          content: '',
          modeUsed: activeRoom.coordinationMode,
          memoryUsedCount: bot.memories.length,
          handoff: roleInTurn === 'handoff_target' ? handoffMeta : undefined,
          createdAt: Date.now(),
        };

        workingMessages = [...workingMessages, placeholder];
        await db.team_bot_rooms.update(activeRoom.id, {
          messages: workingMessages,
          updatedAt: Date.now(),
        });

        let accumulated = '';
        try {
          const finalReply = await streamAiResponse({
            settings,
            model: settings.defaultModel || 'auto',
            messages: recentHistory,
            systemInstruction,
            enableWebSearch: false,
            enableTools: false,
            serverGeminiConfigured,
            onChunk: (delta) => {
              accumulated += delta;
              workingMessages = workingMessages.map((m) =>
                m.id === botMsgId ? { ...m, content: accumulated } : m,
              );
              void db.team_bot_rooms.update(activeRoom.id, {
                messages: workingMessages,
                updatedAt: Date.now(),
              });
            },
          });

          const resolved = (finalReply || accumulated).trim();
          workingMessages = workingMessages.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  content: resolved || '(Không có nội dung phản hồi)',
                  modelUsed: settings.defaultModel || 'auto',
                }
              : m,
          );
          priorTurnSummaries.push({ handle: bot.handle, content: resolved });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Không thể gọi mô hình AI cho Bot này.';
          workingMessages = workingMessages.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  content: `Không thể chạy ${bot.handle}: ${msg}`,
                  error: msg,
                }
              : m,
          );
        }

        await persistRoom({
          ...activeRoom,
          messages: workingMessages,
          updatedAt: Date.now(),
        });
      }

      await logAudit({
        action: 'team_bot_room_turn',
        target: activeRoom.name,
        decision: 'executed',
        detail: `Chế độ ${activeRoom.coordinationMode} · ${plannedTurns.map((t) => t.bot.handle).join(' → ')}`,
      });
    } finally {
      setIsRunning(false);
      setActiveRunningHandle(null);
    }
  };

  return (
    <div
      data-testid="team-bot-room-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex-row"
    >
      {/* Left Rail: Rooms & Roster Toggle */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] lg:w-[290px] lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-[14px] font-semibold">Phòng Chat Nhóm</h2>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              {rooms.length} phòng · {bots.length} @Bot
            </p>
          </div>
          <button
            type="button"
            data-testid="create-bot-room-btn"
            onClick={() => setCreatingRoom((v) => !v)}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-[var(--accent-primary)] px-2.5 text-[12px] font-medium text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Tạo phòng</span>
          </button>
        </div>

        {/* Project filter + Bot Roster Drawer button */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-3 py-2">
          <select
            aria-label="Lọc phòng theo Dự án"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:outline-none"
          >
            <option value="all">Tất cả Dự án</option>
            <option value="none">Phòng độc lập</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="open-bot-roster-btn"
            onClick={() => setRosterOpen((v) => !v)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors ${
              rosterOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>Đội Bot</span>
          </button>
        </div>

        {/* Inline New Room Form */}
        {creatingRoom && (
          <div className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
            <input
              type="text"
              data-testid="new-room-name-input"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="Tên phòng (VD: Phòng Ra mắt Q1)..."
              className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12.5px] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <input
              type="text"
              value={newRoomTopic}
              onChange={(e) => setNewRoomTopic(e.target.value)}
              placeholder="Chủ đề / mục tiêu chung..."
              className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <select
              value={newRoomProjectId}
              onChange={(e) => setNewRoomProjectId(e.target.value)}
              className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
            >
              <option value="">Độc lập (không gắn Dự án)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Gắn dự án: {p.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingRoom(false)}
                className="rounded-[7px] px-2.5 py-1 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="confirm-create-room-btn"
                onClick={() => void handleCreateRoom()}
                className="rounded-[7px] bg-[var(--accent-primary)] px-3 py-1 text-[12px] font-medium text-white"
              >
                Mở phòng
              </button>
            </div>
          </div>
        )}

        {/* Room List */}
        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {filteredRooms.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-[var(--text-muted)]">
              Chưa có phòng chat nào trong bộ lọc này.
            </div>
          ) : (
            filteredRooms.map((room) => {
              const active = activeRoom?.id === room.id;
              const projName = projects.find((p) => p.id === room.projectId)?.name;
              return (
                <div
                  key={room.id}
                  data-testid={`bot-room-item-${room.id}`}
                  className={`group flex items-start justify-between gap-2 rounded-[9px] px-2.5 py-2 transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRoomId(room.id);
                      setRosterOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-medium">
                      <Users className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{room.name}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span>{room.botIds.length} Bot</span>
                      <span>·</span>
                      <span className="truncate">{projName ?? 'Độc lập'}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteRoom(room)}
                    aria-label={`Xóa phòng ${room.name}`}
                    className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-red-400 group-hover:flex"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content: Either Bot Roster & Per-Bot Memory Manager OR Active Room Chat */}
      {rosterOpen ? (
        <div data-testid="bot-roster-drawer" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3">
            <div>
              <h3 className="text-[15px] font-semibold">Đội ngũ Bot Chuyên môn &amp; Bộ nhớ riêng</h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Mỗi Bot sở hữu chuyên môn hẹp, @handle riêng, ngữ cảnh đính kèm và Per-Bot Memory bền vững.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCreatingBot((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tạo Bot mới</span>
              </button>
              <button
                type="button"
                onClick={() => setRosterOpen(false)}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-[var(--accent-primary)] px-3 text-[12px] font-medium text-white"
              >
                <span>Quay lại Phòng Chat</span>
              </button>
            </div>
          </div>

          {creatingBot && (
            <div className="grid grid-cols-1 gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-3">
              <input
                type="text"
                value={newBotName}
                onChange={(e) => setNewBotName(e.target.value)}
                placeholder="Tên Bot (VD: Bot Nội dung)"
                className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px]"
              />
              <input
                type="text"
                value={newBotHandle}
                onChange={(e) => setNewBotHandle(e.target.value)}
                placeholder="@handle (VD: @noi_dung)"
                className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12.5px]"
              />
              <input
                type="text"
                value={newBotSpecialty}
                onChange={(e) => setNewBotSpecialty(e.target.value)}
                placeholder="Chuyên môn hẹp (VD: Kịch bản YouTube & SEO)"
                className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px]"
              />
              <textarea
                rows={2}
                value={newBotPrompt}
                onChange={(e) => setNewBotPrompt(e.target.value)}
                placeholder="Chỉ dẫn nhập vai hệ thống cho Bot (tùy chọn)..."
                className="sm:col-span-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px]"
              />
              <div className="flex items-end justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingBot(false)}
                  className="rounded-[8px] px-3 py-2 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateCustomBot()}
                  className="rounded-[8px] bg-[var(--accent-primary)] px-4 py-2 text-[12px] font-medium text-white"
                >
                  Lưu Bot
                </button>
              </div>
            </div>
          )}

          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
            {/* Bot selector column */}
            <div className="space-y-1 border-b border-[var(--border-hairline)] p-3 md:col-span-4 md:border-b-0 md:border-r">
              {bots.map((bot) => (
                <button
                  key={bot.id}
                  type="button"
                  data-testid={`roster-bot-${bot.id}`}
                  onClick={() => setSelectedBotId(bot.id)}
                  className={`flex w-full items-start gap-2.5 rounded-[10px] p-2.5 text-left transition-colors ${
                    selectedBot?.id === bot.id
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                    <Bot className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                        {bot.name}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--accent-primary)]">
                        {bot.handle}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-muted)]">
                      {bot.specialty}
                    </p>
                    <p className="mt-1 text-[10.5px] text-[var(--text-muted)] tabular-nums">
                      {bot.memories.length} ký ức · {bot.allowedTools.length} công cụ
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Selected Bot Memory & Context Editor */}
            <div className="space-y-5 p-5 md:col-span-8">
              {selectedBot && (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-[16px] font-semibold">{selectedBot.name}</h4>
                        <span className="font-mono text-[12px] text-[var(--accent-primary)]">
                          {selectedBot.handle}
                        </span>
                        {selectedBot.isPrimary && (
                          <span className="text-[11px] font-medium text-emerald-500">· Primary Bot</span>
                        )}
                      </div>
                      <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                        {selectedBot.description}
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-[var(--text-muted)]">
                      Phạm vi quyền: {selectedBot.credentialsScope || 'workspace:read'}
                    </div>
                  </div>

                  {/* Per-Bot Memory Section */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h5 className="text-[13px] font-semibold">
                        Bộ nhớ riêng (Per-Bot Memory · {selectedBot.memories.length})
                      </h5>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Tự động nạp vào mọi lượt nói của {selectedBot.handle}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        data-testid="bot-memory-input"
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddBotMemory(selectedBot, newMemoryText, 'manual');
                          }
                        }}
                        placeholder={`Dạy quy tắc hoặc bài học mới cho ${selectedBot.handle}...`}
                        className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-[12.5px] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="bot-memory-add-btn"
                        onClick={() => void handleAddBotMemory(selectedBot, newMemoryText, 'manual')}
                        className="rounded-[8px] bg-[var(--accent-primary)] px-3.5 py-2 text-[12px] font-medium text-white hover:opacity-90"
                      >
                        Lưu ký ức
                      </button>
                    </div>
                    <div data-testid="bot-memory-list" className="space-y-1.5">
                      {selectedBot.memories.length === 0 ? (
                        <div className="rounded-[9px] border border-dashed border-[var(--border-hairline)] p-4 text-center text-[12px] text-[var(--text-muted)]">
                          Bot này chưa có ký ức riêng.
                        </div>
                      ) : (
                        selectedBot.memories.map((mem) => (
                          <div
                            key={mem.id}
                            className="flex items-start justify-between gap-3 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed">
                              {mem.content}
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteBotMemory(selectedBot, mem.id)}
                              aria-label="Xóa ký ức Bot"
                              className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* System Prompt & Allowed Tools */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                      <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        Chỉ dẫn chuyên môn
                      </div>
                      <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                        {selectedBot.systemPrompt}
                      </p>
                    </div>
                    <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                      <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        Công cụ &amp; Tài liệu gắn kèm
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {selectedBot.allowedTools.map((t) => (
                          <span
                            key={t}
                            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Active Room Chat Panel */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!activeRoom ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageSquarePlus className="h-8 w-8 text-[var(--text-muted)]" />
              <p className="mt-3 text-[14px] font-medium">Chưa có Phòng Chat Đội ngũ Bot</p>
              <button
                type="button"
                onClick={() => setCreatingRoom(true)}
                className="mt-3 rounded-[8px] bg-[var(--accent-primary)] px-4 py-2 text-[12.5px] font-medium text-white"
              >
                + Tạo Phòng đầu tiên
              </button>
            </div>
          ) : (
            <>
              {/* Room Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-[15px] font-semibold">{activeRoom.name}</h3>
                    {activeRoom.projectId && (
                      <span className="truncate text-[11.5px] text-[var(--text-muted)]">
                        · {projects.find((p) => p.id === activeRoom.projectId)?.name}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {activeRoomBots.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBotId(b.id);
                          setRosterOpen(true);
                        }}
                        title={`${b.name} — ${b.specialty} (Bấm xem Bộ nhớ riêng)`}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                      >
                        <span>{b.handle}</span>
                      </button>
                    ))}
                    <div className="relative">
                      <button
                        type="button"
                        data-testid="room-invite-bots-btn"
                        onClick={() => setInviteOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-dashed border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Mời / Bỏ Bot</span>
                      </button>
                      {inviteOpen && (
                        <div
                          className="absolute left-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                          style={{ boxShadow: 'var(--shadow-popover)' }}
                        >
                          {bots.map((bot) => {
                            const inRoom = activeRoom.botIds.includes(bot.id);
                            return (
                              <button
                                key={bot.id}
                                type="button"
                                onClick={() => void handleToggleBotInRoom(bot.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--bg-hover)]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                                    {bot.handle}
                                  </div>
                                  <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                                    {bot.specialty}
                                  </div>
                                </div>
                                {inRoom && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <span
                      data-testid="room-bot-capacity-note"
                      title={botCapacity.hint}
                      className={`text-[11px] font-medium ${
                        botCapacity.optimal ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    >
                      · {botCapacity.optimal ? `Tối ưu (${activeRoomBots.length}/3 Bot)` : `Đông (${activeRoomBots.length} Bot · nên ≤ 3)`}
                    </span>
                    <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                      · Bộ nhớ riêng từng Bot · Tài liệu chung: {pages.length} trang
                    </span>
                  </div>
                </div>

                {/* 3 Coordination Modes + Cloud Sync */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Chế độ điều phối phòng Bot"
                    className="flex items-center rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5"
                  >
                    {MODE_OPTIONS.map((opt) => {
                      const active = activeRoom.coordinationMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`room-mode-${opt.id}`}
                          title={opt.desc}
                          onClick={() => void handleChangeMode(opt.id)}
                          className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                            active
                              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    data-testid="team-bot-cloud-sync-btn"
                    disabled={syncingCloud}
                    onClick={() => void handleSyncTeamToCloud()}
                    title={
                      authUser?.emailVerified
                        ? 'Đồng bộ Đội Bot, Bộ nhớ riêng & Phòng Chat lên Firestore Cloud'
                        : 'Đang lưu cục bộ trên Dexie (đăng nhập Google để đồng bộ Cloud)'
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    <span>{authUser?.emailVerified ? 'Cloud Sync' : 'Dexie Local'}</span>
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 md:px-8">
                <div className="mx-auto max-w-3xl space-y-4">
                  {activeRoom.messages.map((msg) => {
                    if (msg.senderType === 'system') {
                      return (
                        <div
                          key={msg.id}
                          className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]"
                        >
                          {msg.content}
                        </div>
                      );
                    }
                    if (msg.senderType === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-[85%] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                            {msg.content}
                          </div>
                        </div>
                      );
                    }
                    const sourceBot = bots.find((b) => b.id === msg.botId);
                    return (
                      <div key={msg.id} className="space-y-1.5">
                        {msg.handoff && (
                          <div className="flex items-center gap-2 rounded-[9px] border border-amber-500/30 bg-amber-500/8 px-3 py-1.5 text-[11.5px] text-amber-400">
                            <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Bàn giao từ <strong>{msg.handoff.fromHandle}</strong> →{' '}
                              <strong>{msg.handoff.toHandle}</strong>: {msg.handoff.reason}
                            </span>
                          </div>
                        )}
                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                                {msg.botName || 'Team Bot'}
                              </span>
                              <span className="font-mono text-[11.5px] text-[var(--accent-primary)]">
                                {msg.botHandle}
                              </span>
                              {msg.botSpecialty && (
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  · {msg.botSpecialty}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              {typeof msg.memoryUsedCount === 'number' && msg.memoryUsedCount > 0 && (
                                <span>Nhớ {msg.memoryUsedCount} quy tắc</span>
                              )}
                              {sourceBot && msg.content && !msg.error && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAddBotMemory(
                                      sourceBot,
                                      msg.content.slice(0, 180),
                                      'learned',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                >
                                  <Pin className="h-3 w-3" />
                                  <span>Lưu ký ức</span>
                                </button>
                              )}
                            </div>
                          </div>
                          {msg.error ? (
                            <p className="text-[12.5px] text-red-400">{msg.content}</p>
                          ) : (
                            <MarkdownRenderer content={msg.content || '...'} />
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {isRunning && activeRunningHandle && (
                    <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                      <span>
                        <strong className="font-mono text-[var(--text-primary)]">
                          {activeRunningHandle}
                        </strong>{' '}
                        đang phân tích &amp; phản hồi theo bộ nhớ riêng...
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Room Composer with @mention Autocomplete */}
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 md:px-8">
                <div className="relative mx-auto max-w-3xl">
                  {mentionQuery !== null && mentionCandidates.length > 0 && (
                    <div
                      data-testid="bot-mention-menu"
                      role="listbox"
                      aria-label="Gợi ý gọi Bot theo @handle"
                      className="absolute bottom-full left-0 z-30 mb-2 w-72 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                      style={{ boxShadow: 'var(--shadow-popover)' }}
                    >
                      <div className="px-2 py-1 text-[10.5px] font-medium text-[var(--text-muted)]">
                        Gọi đích danh thành viên Bot
                      </div>
                      {mentionCandidates.map((bot) => (
                        <button
                          key={bot.id}
                          type="button"
                          data-testid={`mention-opt-${bot.id}`}
                          onClick={() => insertMention(bot)}
                          className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[12px] font-medium text-[var(--accent-primary)]">
                              {bot.handle}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {bot.specialty}
                            </div>
                          </div>
                          <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                            {bot.memories.length} mem
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {focusFilterResult && (
                    <div
                      data-testid="bot-room-focus-filter-nudge"
                      className="mb-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11.5px] text-amber-400"
                    >
                      {focusFilterResult.warning}
                    </div>
                  )}

                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 focus-within:border-[var(--accent-primary)]/70">
                    <textarea
                      ref={inputRef}
                      rows={2}
                      data-testid="bot-room-input"
                      value={input}
                      onChange={(e) => handleInputChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendRoomMessage();
                        }
                      }}
                      placeholder={
                        activeRoom.coordinationMode === 'foreman'
                          ? 'Giao 1 mục tiêu để Foreman Bot chia việc cho chuyên gia và chốt báo cáo tổng hợp...'
                          : activeRoom.coordinationMode === 'debate'
                            ? 'Đưa 1 bài toán để cả Hội đồng Bot phản biện chéo và chốt phương án...'
                            : activeRoom.coordinationMode === 'handoff'
                              ? 'Mô tả yêu cầu để Primary Bot tự bàn giao cho Bot đúng chuyên môn...'
                              : 'Gõ @ để gọi đích danh Bot (VD: @tai_chinh @phan_bien_gp07 kiểm tra ngân sách)...'
                      }
                      className="w-full resize-none bg-transparent px-1.5 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
                        <button
                          type="button"
                          onClick={() => {
                            const next = input ? `${input} @` : '@';
                            handleInputChange(next);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 rounded-[7px] px-2 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          <AtSign className="h-3.5 w-3.5" />
                          <span>Gọi @Bot</span>
                        </button>
                        <span className="hidden items-center gap-1 sm:inline-flex">
                          <Sparkles className="h-3 w-3 opacity-70" />
                          <span>
                            {MODE_OPTIONS.find((m) => m.id === activeRoom.coordinationMode)?.desc}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="bot-room-send-btn"
                        disabled={isRunning || !input.trim()}
                        onClick={() => void handleSendRoomMessage()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-[var(--accent-primary)] px-3 text-[12px] font-medium text-white transition-opacity disabled:opacity-40"
                      >
                        {isRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Gửi phòng</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export const TeamBotRoomView = BotRooms;
export default BotRooms;
