import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAppArchitectureManifest,
  CANONICAL_BACKEND_ROUTES,
  CANONICAL_FRONTEND_MODULES,
  formatManifestForAiContext,
} from './appManifest';

test('buildAppArchitectureManifest returns complete frontend, backend, storage, and runtime snapshot', () => {
  const manifest = buildAppArchitectureManifest({
    serverGeminiConfigured: true,
    bridgeConfigured: false,
    ollamaConfigured: true,
    authSignedIn: true,
    authEmail: 'ron@example.com',
    deploymentMode: 'fullstack-server',
    nodeVersion: 'v22.0.0',
    uptimeSec: 120,
  });

  assert.equal(manifest.appName, 'RON-SHO AIOS One-App');
  assert.equal(manifest.sidebarGroups.length, 5);
  assert.equal(manifest.frontendModules.length, CANONICAL_FRONTEND_MODULES.length);
  assert.equal(manifest.backendRoutes.length, CANONICAL_BACKEND_ROUTES.length);
  assert.equal(manifest.storageLayers.length, 3);
  assert.equal(manifest.runtime.serverGeminiConfigured, true);
  assert.equal(manifest.runtime.authEmail, 'ron@example.com');
  assert.ok(manifest.backendRoutes.some((r) => r.path === '/api/system/manifest'));
});

test('buildAppArchitectureManifest prefers live discovered backend routes when provided', () => {
  const manifest = buildAppArchitectureManifest({}, [
    { method: 'GET', path: '/api/system/manifest', category: 'system', status: 'active' },
    { method: 'POST', path: '/api/ai/chat', category: 'ai', status: 'active' },
  ]);

  assert.equal(manifest.backendRoutes.length, 2);
  assert.equal(manifest.backendRoutes[0].path, '/api/system/manifest');
});

test('formatManifestForAiContext outputs concise structured architecture summary for AI Co-Pilot', () => {
  const manifest = buildAppArchitectureManifest({ serverGeminiConfigured: true });
  const text = formatManifestForAiContext(manifest);

  assert.match(text, /Self-Aware Architecture Manifest/);
  assert.match(text, /GET \/api\/system\/manifest/);
  assert.match(text, /IndexedDB \(Dexie\.js\)/);
  assert.match(text, /Kho Artifact/);
});
