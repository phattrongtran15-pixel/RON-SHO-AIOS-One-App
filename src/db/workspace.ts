import { and, desc, eq } from 'drizzle-orm';
import { sqlDb } from './index.ts';
import { chatSessions, mediaAssets, pages, projects } from './schema.ts';

export interface SyncProjectPayload {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface SyncPagePayload {
  id: string;
  projectId: string | null;
  title: string;
  content: string;
  pinned: boolean;
  versions: unknown[];
  createdAt: number;
  updatedAt: number;
}

export interface SyncSessionPayload {
  id: string;
  projectId: string | null;
  title: string;
  pinned: boolean;
  messages: unknown[];
  draft: string;
  model: string;
  roleId: string | null;
  webSearchEnabled: boolean;
  strictSourcesOnly: boolean;
  activeContextIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface MediaAssetPayload {
  id: string;
  kind: 'image' | 'video' | 'transcript';
  prompt: string;
  model: string;
  aspectRatio?: string | null;
  mimeType?: string | null;
  contentUrl: string;
  createdAt: number;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getWorkspaceForUser(userUid: string) {
  try {
    const [projectRows, pageRows, sessionRows, mediaRows] = await Promise.all([
      sqlDb
        .select()
        .from(projects)
        .where(eq(projects.userUid, userUid))
        .orderBy(projects.createdAt),
      sqlDb
        .select()
        .from(pages)
        .where(eq(pages.userUid, userUid))
        .orderBy(desc(pages.updatedAt)),
      sqlDb
        .select()
        .from(chatSessions)
        .where(eq(chatSessions.userUid, userUid))
        .orderBy(desc(chatSessions.updatedAt)),
      sqlDb
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.userUid, userUid))
        .orderBy(desc(mediaAssets.createdAt))
        .limit(40),
    ]);

    return {
      projects: projectRows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      pages: pageRows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        title: r.title,
        content: r.content,
        pinned: r.pinned,
        versions: safeJsonParse(r.versionsJson, []),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      sessions: sessionRows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        title: r.title,
        pinned: r.pinned,
        messages: safeJsonParse(r.messagesJson, []),
        draft: r.draft,
        model: r.model,
        roleId: r.roleId,
        webSearchEnabled: r.webSearchEnabled,
        strictSourcesOnly: r.strictSourcesOnly,
        activeContextIds: safeJsonParse(r.activeContextIdsJson, []),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      mediaAssets: mediaRows.map((r) => ({
        id: r.id,
        kind: r.kind as 'image' | 'video' | 'transcript',
        prompt: r.prompt,
        model: r.model,
        aspectRatio: r.aspectRatio,
        mimeType: r.mimeType,
        contentUrl: r.contentUrl,
        createdAt: r.createdAt,
      })),
    };
  } catch (error) {
    console.error('Database query failed in getWorkspaceForUser:', error);
    throw new Error('Không thể tải dữ liệu không gian làm việc. Vui lòng thử lại sau.', {
      cause: error,
    });
  }
}

export async function upsertProjectForUser(userUid: string, item: SyncProjectPayload) {
  try {
    await sqlDb
      .insert(projects)
      .values({
        id: item.id,
        userUid,
        name: item.name,
        description: item.description,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })
      .onConflictDoUpdate({
        target: projects.id,
        set: {
          name: item.name,
          description: item.description,
          updatedAt: item.updatedAt,
        },
        where: eq(projects.userUid, userUid),
      });
  } catch (error) {
    console.error('Database query failed in upsertProjectForUser:', error);
    throw new Error('Không thể lưu dự án. Vui lòng thử lại sau.', { cause: error });
  }
}

export async function upsertPageForUser(userUid: string, item: SyncPagePayload) {
  try {
    const versionsJson = JSON.stringify(item.versions ?? []);
    await sqlDb
      .insert(pages)
      .values({
        id: item.id,
        userUid,
        projectId: item.projectId,
        title: item.title,
        content: item.content,
        pinned: item.pinned,
        versionsJson,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })
      .onConflictDoUpdate({
        target: pages.id,
        set: {
          projectId: item.projectId,
          title: item.title,
          content: item.content,
          pinned: item.pinned,
          versionsJson,
          updatedAt: item.updatedAt,
        },
        where: eq(pages.userUid, userUid),
      });
  } catch (error) {
    console.error('Database query failed in upsertPageForUser:', error);
    throw new Error('Không thể lưu trang tài liệu. Vui lòng thử lại sau.', { cause: error });
  }
}

export async function deletePageForUser(userUid: string, pageId: string) {
  try {
    await sqlDb
      .delete(pages)
      .where(and(eq(pages.id, pageId), eq(pages.userUid, userUid)));
  } catch (error) {
    console.error('Database query failed in deletePageForUser:', error);
    throw new Error('Không thể xóa trang tài liệu. Vui lòng thử lại sau.', { cause: error });
  }
}

export async function upsertSessionForUser(userUid: string, item: SyncSessionPayload) {
  try {
    const messagesJson = JSON.stringify(item.messages ?? []);
    const activeContextIdsJson = JSON.stringify(item.activeContextIds ?? []);
    await sqlDb
      .insert(chatSessions)
      .values({
        id: item.id,
        userUid,
        projectId: item.projectId,
        title: item.title,
        pinned: item.pinned,
        messagesJson,
        draft: item.draft,
        model: item.model,
        roleId: item.roleId,
        webSearchEnabled: item.webSearchEnabled,
        strictSourcesOnly: item.strictSourcesOnly,
        activeContextIdsJson,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })
      .onConflictDoUpdate({
        target: chatSessions.id,
        set: {
          projectId: item.projectId,
          title: item.title,
          pinned: item.pinned,
          messagesJson,
          draft: item.draft,
          model: item.model,
          roleId: item.roleId,
          webSearchEnabled: item.webSearchEnabled,
          strictSourcesOnly: item.strictSourcesOnly,
          activeContextIdsJson,
          updatedAt: item.updatedAt,
        },
        where: eq(chatSessions.userUid, userUid),
      });
  } catch (error) {
    console.error('Database query failed in upsertSessionForUser:', error);
    throw new Error('Không thể lưu phiên hội thoại. Vui lòng thử lại sau.', { cause: error });
  }
}

export async function saveMediaAssetForUser(userUid: string, item: MediaAssetPayload) {
  try {
    await sqlDb
      .insert(mediaAssets)
      .values({
        id: item.id,
        userUid,
        kind: item.kind,
        prompt: item.prompt,
        model: item.model,
        aspectRatio: item.aspectRatio ?? null,
        mimeType: item.mimeType ?? null,
        contentUrl: item.contentUrl,
        createdAt: item.createdAt,
      })
      .onConflictDoNothing();
  } catch (error) {
    console.error('Database query failed in saveMediaAssetForUser:', error);
    throw new Error('Không thể lưu nội dung media. Vui lòng thử lại sau.', { cause: error });
  }
}

export async function deleteMediaAssetForUser(userUid: string, assetId: string) {
  try {
    await sqlDb
      .delete(mediaAssets)
      .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.userUid, userUid)));
  } catch (error) {
    console.error('Database query failed in deleteMediaAssetForUser:', error);
    throw new Error('Không thể xóa nội dung media. Vui lòng thử lại sau.', { cause: error });
  }
}
