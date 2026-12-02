import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type {
  LocalAgentCheckpoint,
  LocalAgentFileDiff,
  LocalAgentPlanStep,
  LocalAgentTask,
  LocalAgentTaskStatus,
  LocalAgentTerminalLine,
  LocalApprovalPolicy,
  LocalSandboxMode,
} from './localPcAgent';
import {
  normalizeBotHandle,
  type BotMemoryEntry,
  type TeamBotCoordinationMode,
  type TeamBotHandoffMeta,
  type TeamBotProfile,
  type TeamBotRoom,
  type TeamBotRoomMessage,
} from './teamBotRooms';
import type {
  ChatMessage,
  MediaAsset,
  PageVersion,
  Pipeline,
  Project,
  Session,
  TriggerItem,
  WorkspacePage,
} from './types';

export interface CloudWorkspaceSnapshot {
  projects: Project[];
  pages: WorkspacePage[];
  sessions: Session[];
  mediaAssets: MediaAsset[];
  pipelines?: Pipeline[];
  triggers?: TriggerItem[];
  teamBots?: TeamBotProfile[];
  teamBotRooms?: TeamBotRoom[];
  localAgentTasks?: LocalAgentTask[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const knownCreatedAt = new Map<string, number>();
const ensuredProfileUids = new Set<string>();

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned && VALID_ID_RE.test(cleaned) ? cleaned : `id_${Date.now()}`;
}

function sanitizeOptionalId(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return VALID_ID_RE.test(cleaned) ? cleaned : '';
}

function sanitizeTags(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.trim().slice(0, 40))
    .slice(0, 12);
}

function sanitizeMessagesForFirestore(messages: ChatMessage[]): Array<{
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  modelUsed: string;
}> {
  return messages.slice(-60).map((m) => ({
    id: sanitizeFirestoreId(m.id),
    role: m.role === 'user' ? 'user' : 'assistant',
    content: (m.content || '').slice(0, 6000),
    createdAt: Number(m.createdAt) || Date.now(),
    modelUsed: (m.modelUsed || '').slice(0, 80),
  }));
}

function sanitizeVersionsForFirestore(versions: PageVersion[] | undefined): Array<{
  version: number;
  title: string;
  content: string;
  note: string;
  createdAt: number;
}> {
  if (!Array.isArray(versions)) return [];
  return versions.slice(-10).map((v, idx) => ({
    version: Number(v.version) || idx + 1,
    title: (v.title || '').slice(0, 200),
    content: (v.content || '').slice(0, 25000),
    note: (v.note || '').slice(0, 160),
    createdAt: Number(v.createdAt) || Date.now(),
  }));
}

function parseCloudVersions(raw: unknown): PageVersion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
    .slice(-10)
    .map((v, idx) => ({
      version: Number(v.version) || idx + 1,
      title: String(v.title || ''),
      content: String(v.content || ''),
      note: v.note ? String(v.note) : undefined,
      createdAt: Number(v.createdAt) || Date.now(),
    }));
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  if (ensuredProfileUids.has(uid)) return;

  const profilePath = `users/${uid}`;
  const ref = doc(firestoreDb, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const existingCreated =
      snap.exists() && typeof snap.data()?.createdAt === 'number'
        ? (snap.data().createdAt as number)
        : Date.now();
    await setDoc(ref, {
      uid,
      displayName: (user.displayName || '').slice(0, 120),
      email: (user.email || '').slice(0, 254),
      createdAt: existingCreated,
      updatedAt: Date.now(),
      syncedAt: serverTimestamp(),
    });
    ensuredProfileUids.add(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function fetchCloudWorkspace(user: User): Promise<CloudWorkspaceSnapshot | null> {
  if (!user.emailVerified) return null;
  const uid = sanitizeFirestoreId(user.uid);

  await ensureUserProfile(user);

  const projectsPath = `users/${uid}/projects`;
  const pagesPath = `users/${uid}/pages`;
  const sessionsPath = `users/${uid}/sessions`;
  const mediaPath = `users/${uid}/media_assets`;
  const automationsPath = `users/${uid}/automations`;
  const teamBotsPath = `users/${uid}/team_bots`;
  const teamBotRoomsPath = `users/${uid}/team_bot_rooms`;
  const localAgentTasksPath = `users/${uid}/local_agent_tasks`;

  try {
    const [
      projSnap,
      pageSnap,
      sessSnap,
      mediaSnap,
      autoSnap,
      botsSnap,
      roomsSnap,
      tasksSnap,
    ] = await Promise.all([
      getDocs(query(collection(firestoreDb, projectsPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, pagesPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, sessionsPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, mediaPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, automationsPath), where('ownerId', '==', uid))).catch(
        () => null,
      ),
      getDocs(query(collection(firestoreDb, teamBotsPath), where('ownerId', '==', uid))).catch(
        () => null,
      ),
      getDocs(query(collection(firestoreDb, teamBotRoomsPath), where('ownerId', '==', uid))).catch(
        () => null,
      ),
      getDocs(query(collection(firestoreDb, localAgentTasksPath), where('ownerId', '==', uid))).catch(
        () => null,
      ),
    ]);

    const projects: Project[] = projSnap.docs.map((d) => {
      const data = d.data();
      const createdAt = Number(data.createdAt) || Date.now();
      knownCreatedAt.set(`${projectsPath}/${d.id}`, createdAt);
      return {
        id: String(data.id || d.id),
        name: String(data.name || 'Dự án'),
        description: String(data.description || ''),
        createdAt,
        updatedAt: Number(data.updatedAt) || createdAt,
      };
    });

    const pages: WorkspacePage[] = pageSnap.docs.map((d) => {
      const data = d.data();
      const createdAt = Number(data.createdAt) || Date.now();
      knownCreatedAt.set(`${pagesPath}/${d.id}`, createdAt);
      return {
        id: String(data.id || d.id),
        projectId: data.projectId ? String(data.projectId) : null,
        title: String(data.title || ''),
        content: String(data.content || ''),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
        pinned: Boolean(data.pinned),
        highPriority: Boolean(data.highPriority),
        versions: parseCloudVersions(data.versions),
        createdAt,
        updatedAt: Number(data.updatedAt) || createdAt,
      };
    });

    const sessions: Session[] = sessSnap.docs.map((d) => {
      const data = d.data();
      const createdAt = Number(data.createdAt) || Date.now();
      knownCreatedAt.set(`${sessionsPath}/${d.id}`, createdAt);
      const rawMessages = Array.isArray(data.messages) ? data.messages : [];
      const messages: ChatMessage[] = rawMessages.map((m: Record<string, unknown>) => ({
        id: String(m.id || `msg_${createdAt}`),
        role: m.role === 'user' ? 'user' : 'assistant',
        content: String(m.content || ''),
        createdAt: Number(m.createdAt) || createdAt,
        modelUsed: m.modelUsed ? String(m.modelUsed) : undefined,
      }));
      return {
        id: String(data.id || d.id),
        projectId: data.projectId ? String(data.projectId) : null,
        title: String(data.title || 'Hội thoại Co-Pilot mới'),
        pinned: Boolean(data.pinned),
        messages,
        draft: '',
        model: String(data.model || 'gemini-4-hydrogen'),
        roleId: data.roleId ? String(data.roleId) : null,
        webSearchEnabled: Boolean(data.webSearchEnabled),
        strictSourcesOnly: Boolean(data.strictSourcesOnly),
        activeContextIds: Array.isArray(data.activeContextIds)
          ? data.activeContextIds.map(String)
          : [],
        createdAt,
        updatedAt: Number(data.updatedAt) || createdAt,
      };
    });

    const mediaAssets: MediaAsset[] = mediaSnap.docs
      .filter((d) => d.data().kind === 'transcript')
      .map((d) => {
        const data = d.data();
        const createdAt = Number(data.createdAt) || Date.now();
        knownCreatedAt.set(`${mediaPath}/${d.id}`, createdAt);
        return {
          id: String(data.id || d.id),
          kind: 'transcript' as const,
          prompt: String(data.prompt || ''),
          model: String(data.model || ''),
          aspectRatio: data.aspectRatio ? String(data.aspectRatio) : null,
          mimeType: data.mimeType ? String(data.mimeType) : null,
          contentUrl: String(data.summaryText || ''),
          createdAt,
        };
      });

    const pipelines: Pipeline[] = [];
    const triggers: TriggerItem[] = [];
    if (autoSnap) {
      for (const d of autoSnap.docs) {
        const data = d.data();
        const createdAt = Number(data.createdAt) || Date.now();
        knownCreatedAt.set(`${automationsPath}/${d.id}`, createdAt);
        try {
          const parsed = JSON.parse(String(data.payloadJson || '{}'));
          if (data.kind === 'pipeline' && parsed && typeof parsed === 'object') {
            pipelines.push({ ...parsed, id: String(data.id || d.id) } as Pipeline);
          } else if (data.kind === 'trigger' && parsed && typeof parsed === 'object') {
            triggers.push({ ...parsed, id: String(data.id || d.id) } as TriggerItem);
          }
        } catch {
          // ignore corrupted item
        }
      }
    }

    const teamBots: TeamBotProfile[] = botsSnap
      ? botsSnap.docs.map((d) => {
          const data = d.data();
          const createdAt = Number(data.createdAt) || Date.now();
          knownCreatedAt.set(`${teamBotsPath}/${d.id}`, createdAt);
          return parseCloudTeamBot(d.id, data);
        })
      : [];

    const teamBotRooms: TeamBotRoom[] = roomsSnap
      ? roomsSnap.docs.map((d) => {
          const data = d.data();
          const createdAt = Number(data.createdAt) || Date.now();
          knownCreatedAt.set(`${teamBotRoomsPath}/${d.id}`, createdAt);
          return parseCloudTeamBotRoom(d.id, data);
        })
      : [];

    const localAgentTasks: LocalAgentTask[] = tasksSnap
      ? tasksSnap.docs.map((d) => {
          const data = d.data();
          const createdAt = Number(data.createdAt) || Date.now();
          knownCreatedAt.set(`${localAgentTasksPath}/${d.id}`, createdAt);
          return parseCloudLocalAgentTask(d.id, data);
        })
      : [];

    return {
      projects,
      pages,
      sessions,
      mediaAssets,
      pipelines,
      triggers,
      teamBots,
      teamBotRooms,
      localAgentTasks,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export function subscribeCloudPages(
  user: User,
  onPages: (pages: WorkspacePage[]) => void,
): Unsubscribe {
  if (!user.emailVerified) return () => {};
  const uid = sanitizeFirestoreId(user.uid);
  const pagesPath = `users/${uid}/pages`;
  const q = query(collection(firestoreDb, pagesPath), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const nextPages: WorkspacePage[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = Number(data.createdAt) || Date.now();
        knownCreatedAt.set(`${pagesPath}/${d.id}`, createdAt);
        return {
          id: String(data.id || d.id),
          projectId: data.projectId ? String(data.projectId) : null,
          title: String(data.title || ''),
          content: String(data.content || ''),
          tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
          pinned: Boolean(data.pinned),
          highPriority: Boolean(data.highPriority),
          versions: parseCloudVersions(data.versions),
          createdAt,
          updatedAt: Number(data.updatedAt) || createdAt,
        };
      });
      onPages(nextPages);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, pagesPath);
    },
  );
}

export async function syncProjectToCloud(user: User | null, project: Project): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(project.id);
  const docPath = `users/${uid}/projects/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(project.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'projects', id), {
      id,
      ownerId: uid,
      name: (project.name || 'Dự án').trim().slice(0, 200) || 'Dự án',
      description: (project.description || '').slice(0, 1000),
      createdAt,
      updatedAt: Number(project.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteProjectFromCloud(user: User | null, projectId: string): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(projectId);
  const docPath = `users/${uid}/projects/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'projects', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncPageToCloud(user: User | null, page: WorkspacePage): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(page.id);
  const docPath = `users/${uid}/pages/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(page.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'pages', id), {
      id,
      ownerId: uid,
      projectId: sanitizeOptionalId(page.projectId),
      title: (page.title || '').slice(0, 300),
      content: (page.content || '').slice(0, 200000),
      tags: sanitizeTags(page.tags),
      pinned: Boolean(page.pinned),
      highPriority: Boolean(page.highPriority),
      versions: sanitizeVersionsForFirestore(page.versions),
      createdAt,
      updatedAt: Number(page.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deletePageFromCloud(user: User | null, pageId: string): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(pageId);
  const docPath = `users/${uid}/pages/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'pages', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncSessionToCloud(user: User | null, session: Session): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(session.id);
  const docPath = `users/${uid}/sessions/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(session.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'sessions', id), {
      id,
      ownerId: uid,
      projectId: sanitizeOptionalId(session.projectId),
      title: (session.title || 'Hội thoại Co-Pilot mới').trim().slice(0, 300) || 'Hội thoại Co-Pilot mới',
      pinned: Boolean(session.pinned),
      model: (session.model || 'gemini-4-hydrogen').slice(0, 80),
      roleId: sanitizeOptionalId(session.roleId),
      webSearchEnabled: Boolean(session.webSearchEnabled),
      strictSourcesOnly: Boolean(session.strictSourcesOnly),
      activeContextIds: (session.activeContextIds ?? [])
        .map((cid) => sanitizeOptionalId(cid))
        .filter(Boolean)
        .slice(0, 20),
      messages: sanitizeMessagesForFirestore(session.messages ?? []),
      createdAt,
      updatedAt: Number(session.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function saveMediaAssetToCloud(user: User | null, asset: MediaAsset): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(asset.id);
  const docPath = `users/${uid}/media_assets/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(asset.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  // Never store raw binary data URLs in Firestore documents (1MB limit)
  const summaryText =
    asset.kind === 'transcript' && !asset.contentUrl.startsWith('data:')
      ? asset.contentUrl.slice(0, 50000)
      : '';

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'media_assets', id), {
      id,
      ownerId: uid,
      kind: asset.kind,
      prompt: (asset.prompt || '').slice(0, 2000),
      model: (asset.model || '').slice(0, 120),
      aspectRatio: (asset.aspectRatio || '').slice(0, 20),
      mimeType: (asset.mimeType || '').slice(0, 100),
      summaryText,
      createdAt,
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteMediaAssetFromCloud(user: User | null, assetId: string): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(assetId);
  const docPath = `users/${uid}/media_assets/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'media_assets', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncAutomationToCloud(
  user: User | null,
  kind: 'pipeline' | 'trigger',
  item: Pipeline | TriggerItem,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(item.id);
  const docPath = `users/${uid}/automations/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(item.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  const payloadJson = JSON.stringify(item).slice(0, 50000);
  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'automations', id), {
      id,
      ownerId: uid,
      kind,
      name: (item.name || 'Automation').trim().slice(0, 200) || 'Automation',
      payloadJson,
      createdAt,
      updatedAt: 'updatedAt' in item ? Number(item.updatedAt) || Date.now() : Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteAutomationFromCloud(user: User | null, itemId: string): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(itemId);
  const docPath = `users/${uid}/automations/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'automations', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// =============================================================================
// Team Bots, Multi-Bot Group Chat Rooms & Local PC Agent Cloud Sync (Firestore)
// =============================================================================

function sanitizeStringList(items: string[] | undefined, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

function sanitizeBotMemoriesForFirestore(memories: BotMemoryEntry[] | undefined): Array<{
  id: string;
  content: string;
  source: 'manual' | 'learned';
  pinned: boolean;
  createdAt: number;
}> {
  if (!Array.isArray(memories)) return [];
  return memories.slice(0, 20).map((m) => ({
    id: sanitizeFirestoreId(m.id || `mem_${Date.now()}`),
    content: (m.content || '').trim().slice(0, 320),
    source: m.source === 'learned' ? 'learned' : 'manual',
    pinned: Boolean(m.pinned),
    createdAt: Number(m.createdAt) || Date.now(),
  }));
}

function parseCloudTeamBot(docId: string, data: Record<string, unknown>): TeamBotProfile {
  const createdAt = Number(data.createdAt) || Date.now();
  const rawMemories = Array.isArray(data.memories) ? data.memories : [];
  const memories: BotMemoryEntry[] = rawMemories
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .slice(0, 20)
    .map((m, idx) => ({
      id: String(m.id || `mem_${createdAt}_${idx}`),
      content: String(m.content || ''),
      source: m.source === 'learned' ? 'learned' : 'manual',
      pinned: Boolean(m.pinned),
      createdAt: Number(m.createdAt) || createdAt,
    }));

  return {
    id: String(data.id || docId),
    name: String(data.name || 'Bot Chuyên trách'),
    handle: normalizeBotHandle(String(data.handle || '@bot')),
    specialty: String(data.specialty || ''),
    description: String(data.description || ''),
    isPrimary: Boolean(data.isPrimary),
    systemPrompt: String(data.systemPrompt || ''),
    keywords: Array.isArray(data.keywords) ? data.keywords.map(String) : [],
    allowedTools: Array.isArray(data.allowedTools) ? data.allowedTools.map(String) : [],
    attachedDocIds: Array.isArray(data.attachedDocIds) ? data.attachedDocIds.map(String) : [],
    credentialsScope: String(data.credentialsScope || 'workspace:read'),
    memories,
    createdAt,
    updatedAt: Number(data.updatedAt) || createdAt,
  };
}

function sanitizeRoomMessagesForFirestore(messages: TeamBotRoomMessage[] | undefined): Array<{
  id: string;
  senderType: 'user' | 'bot' | 'system';
  botId: string;
  botHandle: string;
  botName: string;
  botSpecialty: string;
  content: string;
  modeUsed: TeamBotCoordinationMode | '';
  memoryUsedCount: number;
  handoff: TeamBotHandoffMeta | null;
  modelUsed: string;
  error: string;
  createdAt: number;
}> {
  if (!Array.isArray(messages)) return [];
  return messages.slice(-80).map((m) => ({
    id: sanitizeFirestoreId(m.id || `rmsg_${Date.now()}`),
    senderType: m.senderType === 'user' || m.senderType === 'bot' ? m.senderType : 'system',
    botId: sanitizeOptionalId(m.botId),
    botHandle: (m.botHandle || '').slice(0, 64),
    botName: (m.botName || '').slice(0, 120),
    botSpecialty: (m.botSpecialty || '').slice(0, 160),
    content: (m.content || '').slice(0, 4000),
    modeUsed:
      m.modeUsed === 'mention' || m.modeUsed === 'debate' || m.modeUsed === 'handoff'
        ? m.modeUsed
        : '',
    memoryUsedCount: Number(m.memoryUsedCount) || 0,
    handoff: m.handoff
      ? {
          fromHandle: (m.handoff.fromHandle || '').slice(0, 64),
          toHandle: (m.handoff.toHandle || '').slice(0, 64),
          reason: (m.handoff.reason || '').slice(0, 300),
          contextSummary: (m.handoff.contextSummary || '').slice(0, 400),
        }
      : null,
    modelUsed: (m.modelUsed || '').slice(0, 80),
    error: (m.error || '').slice(0, 500),
    createdAt: Number(m.createdAt) || Date.now(),
  }));
}

function parseCloudTeamBotRoom(docId: string, data: Record<string, unknown>): TeamBotRoom {
  const createdAt = Number(data.createdAt) || Date.now();
  const rawMode = String(data.coordinationMode || 'debate');
  const coordinationMode: TeamBotCoordinationMode =
    rawMode === 'mention' || rawMode === 'handoff' ? rawMode : 'debate';
  const rawMsgs = Array.isArray(data.messages) ? data.messages : [];
  const messages: TeamBotRoomMessage[] = rawMsgs
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .slice(-80)
    .map((m, idx) => {
      const rawHandoff = m.handoff && typeof m.handoff === 'object' ? (m.handoff as Record<string, unknown>) : null;
      const modeVal = String(m.modeUsed || '');
      return {
        id: String(m.id || `rmsg_${createdAt}_${idx}`),
        senderType: m.senderType === 'user' || m.senderType === 'bot' ? m.senderType : 'system',
        botId: m.botId ? String(m.botId) : undefined,
        botHandle: m.botHandle ? String(m.botHandle) : undefined,
        botName: m.botName ? String(m.botName) : undefined,
        botSpecialty: m.botSpecialty ? String(m.botSpecialty) : undefined,
        content: String(m.content || ''),
        modeUsed:
          modeVal === 'mention' || modeVal === 'debate' || modeVal === 'handoff'
            ? (modeVal as TeamBotCoordinationMode)
            : undefined,
        memoryUsedCount: typeof m.memoryUsedCount === 'number' ? m.memoryUsedCount : undefined,
        handoff: rawHandoff
          ? {
              fromHandle: String(rawHandoff.fromHandle || ''),
              toHandle: String(rawHandoff.toHandle || ''),
              reason: String(rawHandoff.reason || ''),
              contextSummary: String(rawHandoff.contextSummary || ''),
            }
          : undefined,
        modelUsed: m.modelUsed ? String(m.modelUsed) : undefined,
        error: m.error ? String(m.error) : undefined,
        createdAt: Number(m.createdAt) || createdAt,
      };
    });

  return {
    id: String(data.id || docId),
    name: String(data.name || 'Phòng Chat Đội Bot'),
    topic: String(data.topic || ''),
    projectId: data.projectId ? String(data.projectId) : null,
    botIds: Array.isArray(data.botIds) ? data.botIds.map(String) : [],
    coordinationMode,
    pinned: Boolean(data.pinned),
    messages,
    createdAt,
    updatedAt: Number(data.updatedAt) || createdAt,
  };
}

function sanitizePlanStepsForFirestore(steps: LocalAgentPlanStep[] | undefined) {
  if (!Array.isArray(steps)) return [];
  return steps.slice(0, 40).map((s) => ({
    id: sanitizeFirestoreId(s.id || `step_${Date.now()}`),
    title: (s.title || '').slice(0, 200),
    command: (s.command || '').slice(0, 500),
    status: s.status || 'pending',
    hmacReceiptId: (s.hmacReceiptId || '').slice(0, 64),
  }));
}

function sanitizeFileDiffsForFirestore(diffs: LocalAgentFileDiff[] | undefined) {
  if (!Array.isArray(diffs)) return [];
  return diffs.slice(0, 20).map((d) => ({
    path: (d.path || '').slice(0, 300),
    beforeContent: (d.beforeContent || '').slice(0, 12000),
    afterContent: (d.afterContent || '').slice(0, 12000),
    updatedAt: Number(d.updatedAt) || Date.now(),
  }));
}

function sanitizeTerminalLogForFirestore(lines: LocalAgentTerminalLine[] | undefined) {
  if (!Array.isArray(lines)) return [];
  return lines.slice(-120).map((l) => ({
    id: sanitizeFirestoreId(l.id || `term_${Date.now()}`),
    stream: l.stream || 'system',
    text: (l.text || '').slice(0, 2000),
    timestamp: Number(l.timestamp) || Date.now(),
  }));
}

function sanitizeCheckpointsForFirestore(checkpoints: LocalAgentCheckpoint[] | undefined) {
  if (!Array.isArray(checkpoints)) return [];
  return checkpoints.slice(0, 15).map((cp) => ({
    id: sanitizeFirestoreId(cp.id || `chk_${Date.now()}`),
    label: (cp.label || 'Checkpoint').slice(0, 160),
    status: cp.status || 'planning',
    planSteps: sanitizePlanStepsForFirestore(cp.planSteps).slice(0, 20),
    fileDiffs: sanitizeFileDiffsForFirestore(cp.fileDiffs).slice(0, 8),
    terminalCount: Number(cp.terminalCount) || 0,
    createdAt: Number(cp.createdAt) || Date.now(),
  }));
}

function parseCloudLocalAgentTask(docId: string, data: Record<string, unknown>): LocalAgentTask {
  const createdAt = Number(data.createdAt) || Date.now();
  const rawStatus = String(data.status || 'planning');
  const status: LocalAgentTaskStatus =
    rawStatus === 'awaiting_approval' ||
    rawStatus === 'running' ||
    rawStatus === 'paused' ||
    rawStatus === 'completed' ||
    rawStatus === 'error'
      ? rawStatus
      : 'planning';
  const rawSandbox = String(data.sandboxMode || 'workspace_write');
  const sandboxMode: LocalSandboxMode =
    rawSandbox === 'read_only' || rawSandbox === 'full_access_supervised'
      ? rawSandbox
      : 'workspace_write';
  const rawPolicy = String(data.approvalPolicy || 'auto_read_only');
  const approvalPolicy: LocalApprovalPolicy =
    rawPolicy === 'ask_every_command' || rawPolicy === 'bounded_auto'
      ? rawPolicy
      : 'auto_read_only';

  const parseSteps = (arr: unknown): LocalAgentPlanStep[] =>
    Array.isArray(arr)
      ? arr
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .slice(0, 40)
          .map((s, i) => ({
            id: String(s.id || `step_${i}`),
            title: String(s.title || ''),
            command: String(s.command || ''),
            status: (String(s.status || 'pending') as LocalAgentPlanStep['status']),
            hmacReceiptId: s.hmacReceiptId ? String(s.hmacReceiptId) : undefined,
          }))
      : [];

  const parseDiffs = (arr: unknown): LocalAgentFileDiff[] =>
    Array.isArray(arr)
      ? arr
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .slice(0, 20)
          .map((d) => ({
            path: String(d.path || ''),
            beforeContent: String(d.beforeContent || ''),
            afterContent: String(d.afterContent || ''),
            updatedAt: Number(d.updatedAt) || createdAt,
          }))
      : [];

  const terminalLog: LocalAgentTerminalLine[] = Array.isArray(data.terminalLog)
    ? data.terminalLog
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .slice(-120)
        .map((l, i) => ({
          id: String(l.id || `term_${i}`),
          stream: (String(l.stream || 'system') as LocalAgentTerminalLine['stream']),
          text: String(l.text || ''),
          timestamp: Number(l.timestamp) || createdAt,
        }))
    : [];

  const checkpoints: LocalAgentCheckpoint[] = Array.isArray(data.checkpoints)
    ? data.checkpoints
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .slice(0, 15)
        .map((cp, i) => ({
          id: String(cp.id || `chk_${i}`),
          label: String(cp.label || 'Checkpoint'),
          status: (String(cp.status || 'planning') as LocalAgentTaskStatus),
          planSteps: parseSteps(cp.planSteps),
          fileDiffs: parseDiffs(cp.fileDiffs),
          terminalCount: Number(cp.terminalCount) || 0,
          createdAt: Number(cp.createdAt) || createdAt,
        }))
    : [];

  return {
    id: String(data.id || docId),
    title: String(data.title || 'Tác vụ Local PC Agent'),
    projectId: data.projectId ? String(data.projectId) : null,
    workingDirectory: String(data.workingDirectory || ''),
    status,
    sandboxMode,
    approvalPolicy,
    planSteps: parseSteps(data.planSteps),
    terminalLog,
    fileDiffs: parseDiffs(data.fileDiffs),
    checkpoints,
    lastError: data.lastError ? String(data.lastError) : null,
    createdAt,
    updatedAt: Number(data.updatedAt) || createdAt,
  };
}

export async function syncTeamBotToCloud(
  user: User | null,
  bot: TeamBotProfile,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(bot.id);
  const docPath = `users/${uid}/team_bots/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(bot.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'team_bots', id), {
      id,
      ownerId: uid,
      name: (bot.name || 'Bot Chuyên trách').trim().slice(0, 120) || 'Bot Chuyên trách',
      handle: normalizeBotHandle(bot.handle).slice(0, 64),
      specialty: (bot.specialty || '').slice(0, 160),
      description: (bot.description || '').slice(0, 500),
      isPrimary: Boolean(bot.isPrimary),
      systemPrompt: (bot.systemPrompt || '').slice(0, 4000),
      keywords: sanitizeStringList(bot.keywords, 20, 40),
      allowedTools: sanitizeStringList(bot.allowedTools, 20, 64),
      attachedDocIds: (bot.attachedDocIds ?? [])
        .map((d) => sanitizeOptionalId(d))
        .filter(Boolean)
        .slice(0, 20),
      credentialsScope: (bot.credentialsScope || 'workspace:read').slice(0, 64),
      memories: sanitizeBotMemoriesForFirestore(bot.memories),
      createdAt,
      updatedAt: Number(bot.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteTeamBotFromCloud(
  user: User | null,
  botId: string,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(botId);
  const docPath = `users/${uid}/team_bots/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'team_bots', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncTeamBotRoomToCloud(
  user: User | null,
  room: TeamBotRoom,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(room.id);
  const docPath = `users/${uid}/team_bot_rooms/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(room.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'team_bot_rooms', id), {
      id,
      ownerId: uid,
      projectId: sanitizeOptionalId(room.projectId),
      name: (room.name || 'Phòng Chat Đội Bot').trim().slice(0, 160) || 'Phòng Chat Đội Bot',
      topic: (room.topic || '').slice(0, 500),
      botIds: (room.botIds ?? [])
        .map((bid) => sanitizeOptionalId(bid))
        .filter(Boolean)
        .slice(0, 20),
      coordinationMode:
        room.coordinationMode === 'mention' || room.coordinationMode === 'handoff'
          ? room.coordinationMode
          : 'debate',
      pinned: Boolean(room.pinned),
      messages: sanitizeRoomMessagesForFirestore(room.messages),
      createdAt,
      updatedAt: Number(room.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteTeamBotRoomFromCloud(
  user: User | null,
  roomId: string,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(roomId);
  const docPath = `users/${uid}/team_bot_rooms/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'team_bot_rooms', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncLocalAgentTaskToCloud(
  user: User | null,
  task: LocalAgentTask,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(task.id);
  const docPath = `users/${uid}/local_agent_tasks/${id}`;

  await ensureUserProfile(user);
  const createdAt = knownCreatedAt.get(docPath) ?? (Number(task.createdAt) || Date.now());
  knownCreatedAt.set(docPath, createdAt);

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'local_agent_tasks', id), {
      id,
      ownerId: uid,
      projectId: sanitizeOptionalId(task.projectId),
      title: (task.title || 'Tác vụ PC').trim().slice(0, 200) || 'Tác vụ PC',
      workingDirectory: (task.workingDirectory || '').slice(0, 500),
      status:
        task.status === 'awaiting_approval' ||
        task.status === 'running' ||
        task.status === 'paused' ||
        task.status === 'completed' ||
        task.status === 'error'
          ? task.status
          : 'planning',
      sandboxMode: task.sandboxMode || 'workspace_write',
      approvalPolicy: task.approvalPolicy || 'auto_read_only',
      planSteps: sanitizePlanStepsForFirestore(task.planSteps),
      terminalLog: sanitizeTerminalLogForFirestore(task.terminalLog),
      fileDiffs: sanitizeFileDiffsForFirestore(task.fileDiffs),
      checkpoints: sanitizeCheckpointsForFirestore(task.checkpoints),
      lastError: (task.lastError || '').slice(0, 1000),
      createdAt,
      updatedAt: Number(task.updatedAt) || Date.now(),
      syncedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteLocalAgentTaskFromCloud(
  user: User | null,
  taskId: string,
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const id = sanitizeFirestoreId(taskId);
  const docPath = `users/${uid}/local_agent_tasks/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'local_agent_tasks', id));
    knownCreatedAt.delete(docPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeCloudTeamBotRooms(
  user: User,
  onRooms: (rooms: TeamBotRoom[]) => void,
): Unsubscribe {
  if (!user.emailVerified) return () => {};
  const uid = sanitizeFirestoreId(user.uid);
  const roomsPath = `users/${uid}/team_bot_rooms`;
  const q = query(collection(firestoreDb, roomsPath), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const nextRooms = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = Number(data.createdAt) || Date.now();
        knownCreatedAt.set(`${roomsPath}/${d.id}`, createdAt);
        return parseCloudTeamBotRoom(d.id, data);
      });
      onRooms(nextRooms);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, roomsPath);
    },
  );
}

