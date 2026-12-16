import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_APPS } from '../data/seedApps';
import {
  reconcileCatalogSync,
  sanitizeRestoredApps,
  type CatalogSnapshot,
} from './persistenceLogic';

function makeSnapshot(overrides: Partial<CatalogSnapshot>): CatalogSnapshot {
  return {
    hasUserData: false,
    updatedAt: 0,
    revision: 0,
    apps: [...SEED_APPS],
    ...overrides,
  };
}

test('reconcileCatalogSync restores local user data when server restarted clean with seed apps', () => {
  const server = makeSnapshot({ hasUserData: false, updatedAt: 0 });
  const local = makeSnapshot({
    hasUserData: true,
    updatedAt: 1700000005000,
    apps: [{ ...SEED_APPS[0], name: 'HT Renamed App' }],
  });

  assert.equal(reconcileCatalogSync(server, local), 'restore_local_to_server');
});

test('reconcileCatalogSync preserves intentional empty catalog when user deleted all apps', () => {
  const server = makeSnapshot({ hasUserData: false, updatedAt: 0 });
  const local = makeSnapshot({
    hasUserData: true,
    updatedAt: 1700000009000,
    apps: [],
  });

  assert.equal(reconcileCatalogSync(server, local), 'restore_local_to_server');
});

test('reconcileCatalogSync adopts server state when server has newer user edits (e.g. from PC)', () => {
  const server = makeSnapshot({
    hasUserData: true,
    updatedAt: 2000,
    revision: 4,
  });
  const local = makeSnapshot({
    hasUserData: true,
    updatedAt: 1000,
    revision: 2,
  });

  assert.equal(reconcileCatalogSync(server, local), 'adopt_server');
});

test('reconcileCatalogSync restores local state when local has strictly newer edits than server snapshot', () => {
  const server = makeSnapshot({
    hasUserData: true,
    updatedAt: 1000,
    revision: 2,
  });
  const local = makeSnapshot({
    hasUserData: true,
    updatedAt: 3500,
    revision: 5,
  });

  assert.equal(reconcileCatalogSync(server, local), 'restore_local_to_server');
});

test('reconcileCatalogSync uses server seed when neither side has user modifications', () => {
  const server = makeSnapshot({ hasUserData: false, updatedAt: 0 });
  assert.equal(reconcileCatalogSync(server, null), 'use_server_seed');
  assert.equal(
    reconcileCatalogSync(server, makeSnapshot({ hasUserData: false })),
    'use_server_seed'
  );
});

test('sanitizeRestoredApps strips unsafe path traversal from apkFilename and deduplicates IDs', () => {
  const cleaned = sanitizeRestoredApps([
    {
      id: 'custom-1',
      name: '  Custom TV  ',
      packageName: ' com.custom.tv ',
      category: 'vip',
      apkFilename: '../../etc/passwd/my-app.apk',
      hasUploadedApk: true,
      version: '2.0.0',
    },
    {
      id: 'custom-1',
      name: 'Duplicate Should Skip',
      packageName: 'com.dup',
    },
  ]);

  assert.ok(cleaned);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].name, 'Custom TV');
  assert.equal(cleaned[0].packageName, 'com.custom.tv');
  assert.equal(cleaned[0].apkFilename, 'my-app.apk');
  assert.equal(cleaned[0].categoryLabel, 'Tiện Ích');
});
