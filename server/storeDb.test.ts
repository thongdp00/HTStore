import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { StoreDatabase } from './storeDb';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'htstore-db-test-'));
}

test('StoreDatabase preserves renamed apps, Pack ID, categories, external APK URLs, and custom apps across restarts without bundling local APKs in dataDir', () => {
  const dir = createTempDir();
  const runtimeDir = createTempDir();
  try {
    const db1 = new StoreDatabase(dir, runtimeDir);
    assert.equal(db1.getApps().length, 16);
    assert.equal(db1.getMeta().hasUserData, false);

    const editedApps = db1.getApps();
    editedApps[0] = {
      ...editedApps[0],
      name: 'X-plore Đã Sửa Tên',
      packageName: 'com.htstore.xplore.custom',
      category: 'movies',
      categoryLabel: 'Kho Phim',
      apkUrl: 'https://cdn.example.com/apps/xplore-tv-v9.apk',
      hasUploadedApk: true,
      version: '9.9.9',
    };

    const customApp = {
      ...editedApps[0],
      id: 'custom-app-999',
      name: 'App Mới Từ PC',
      packageName: 'com.pc.newapp',
      isCustom: true,
    };

    db1.saveCatalog([customApp, ...editedApps], { markAsUserData: true });
    db1.close();

    // Ensure no local APK directories are persisted inside metadata dataDir
    assert.equal(fs.existsSync(path.join(dir, 'apks')), false);

    const db2 = new StoreDatabase(dir, runtimeDir);
    assert.equal(db2.getMeta().hasUserData, true);
    const reloaded = db2.getApps();
    assert.equal(reloaded.length, 17);
    assert.equal(reloaded[0].name, 'App Mới Từ PC');
    assert.equal(reloaded[1].name, 'X-plore Đã Sửa Tên');
    assert.equal(reloaded[1].packageName, 'com.htstore.xplore.custom');
    assert.equal(reloaded[1].category, 'movies');
    assert.equal(
      reloaded[1].apkUrl,
      'https://cdn.example.com/apps/xplore-tv-v9.apk'
    );
    assert.deepEqual(db2.getMissingApkAppIds(), []);
    db2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(runtimeDir, { recursive: true, force: true });
  }
});

test('StoreDatabase never resets to 16 seed apps if user intentionally deleted all apps or JSON mirror got corrupted', () => {
  const dir = createTempDir();
  const runtimeDir = createTempDir();
  try {
    const db1 = new StoreDatabase(dir, runtimeDir);
    db1.saveCatalog([], { markAsUserData: true });
    db1.close();

    fs.writeFileSync(path.join(dir, 'apps.json'), '{broken json', 'utf-8');

    const db2 = new StoreDatabase(dir, runtimeDir);
    assert.equal(db2.getMeta().hasUserData, true);
    assert.equal(db2.getApps().length, 0);
    db2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(runtimeDir, { recursive: true, force: true });
  }
});
