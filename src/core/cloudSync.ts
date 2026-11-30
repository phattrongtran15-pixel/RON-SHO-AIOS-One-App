import type { User } from 'firebase/auth';
import type { MediaAsset, Project, Session, WorkspacePage } from './types';

async function authHeaders(user: User): Promise<Record<string, string>> {
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export interface CloudWorkspaceSnapshot {
  projects: Project[];
  pages: WorkspacePage[];
  sessions: Session[];
  mediaAssets: MediaAsset[];
}

export async function fetchCloudWorkspace(user: User): Promise<CloudWorkspaceSnapshot | null> {
  try {
    const headers = await authHeaders(user);
    const res = await fetch('/api/workspace', { headers });
    if (!res.ok) return null;
    return (await res.json()) as CloudWorkspaceSnapshot;
  } catch {
    return null;
  }
}

export async function syncProjectToCloud(user: User | null, project: Project): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch('/api/workspace/projects', {
      method: 'PUT',
      headers,
      body: JSON.stringify(project),
    });
  } catch {
    // Silent background sync — local Dexie retains full state
  }
}

export async function syncPageToCloud(user: User | null, page: WorkspacePage): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch('/api/workspace/pages', {
      method: 'PUT',
      headers,
      body: JSON.stringify(page),
    });
  } catch {
    // Silent background sync
  }
}

export async function deletePageFromCloud(user: User | null, pageId: string): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch(`/api/workspace/pages/${encodeURIComponent(pageId)}`, {
      method: 'DELETE',
      headers,
    });
  } catch {
    // Silent background sync
  }
}

export async function syncSessionToCloud(user: User | null, session: Session): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch('/api/workspace/sessions', {
      method: 'PUT',
      headers,
      body: JSON.stringify(session),
    });
  } catch {
    // Silent background sync
  }
}

export async function saveMediaAssetToCloud(user: User | null, asset: MediaAsset): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch('/api/workspace/media', {
      method: 'POST',
      headers,
      body: JSON.stringify(asset),
    });
  } catch {
    // Silent background sync
  }
}

export async function deleteMediaAssetFromCloud(user: User | null, assetId: string): Promise<void> {
  if (!user) return;
  try {
    const headers = await authHeaders(user);
    await fetch(`/api/workspace/media/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
      headers,
    });
  } catch {
    // Silent background sync
  }
}
