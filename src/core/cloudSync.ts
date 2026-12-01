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

  try {
    const [projSnap, pageSnap, sessSnap, mediaSnap, autoSnap] = await Promise.all([
      getDocs(query(collection(firestoreDb, projectsPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, pagesPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, sessionsPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, mediaPath), where('ownerId', '==', uid))),
      getDocs(query(collection(firestoreDb, automationsPath), where('ownerId', '==', uid))).catch(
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

    return { projects, pages, sessions, mediaAssets, pipelines, triggers };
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
