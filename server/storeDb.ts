import fs from 'fs';
import os from 'os';
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { SEED_APPS } from '../src/data/seedApps';
import type { AppItem, CatalogMeta } from '../src/types/store';
import { migrateCatalogItems, sanitizeRestoredApps } from '../src/utils/persistenceLogic';

function writeFileAtomic(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf-8');
  fs.renameSync(tmpPath, targetPath);
}

function readJsonArraySafe(filePath: string): AppItem[] | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return sanitizeRestoredApps(parsed);
  } catch {
    return null;
  }
}

export class StoreDatabase {
  public readonly dataDir: string;
  public readonly apksDir: string;
  public readonly chunksDir: string;
  public readonly dbPath: string;
  public readonly catalogJsonPath: string;
  public readonly catalogBackupJsonPath: string;

  private db: DatabaseSync;
  private catalog: AppItem[] = [];
  private meta: CatalogMeta = {
    hasUserData: false,
    updatedAt: 0,
    revision: 0,
  };

  constructor(dataDir: string, runtimeTempDir?: string) {
    this.dataDir = path.resolve(dataDir);
    const runtimeRoot = path.resolve(
      runtimeTempDir ||
        process.env.HTSTORE_RUNTIME_DIR ||
        path.join(os.tmpdir(), 'htstore-runtime')
    );
    this.apksDir = path.join(runtimeRoot, 'apks');
    this.chunksDir = path.join(runtimeRoot, 'chunks');
    this.dbPath = path.join(this.dataDir, 'htstore.db');
    this.catalogJsonPath = path.join(this.dataDir, 'apps.json');
    this.catalogBackupJsonPath = path.join(this.dataDir, 'apps.backup.json');

    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.apksDir, { recursive: true });
    fs.mkdirSync(this.chunksDir, { recursive: true });

    // Ensure no heavy local APK binaries remain inside project data/ directory
    this.purgeLegacyProjectApks();

    this.db = new DatabaseSync(this.dbPath);
    this.initSchema();
    this.loadInitialState();
  }

  private purgeLegacyProjectApks(): void {
    const legacyApks = path.join(this.dataDir, 'apks');
    const legacyChunks = path.join(this.dataDir, 'chunks');
    if (legacyApks !== this.apksDir && fs.existsSync(legacyApks)) {
      fs.rmSync(legacyApks, { recursive: true, force: true });
    }
    if (legacyChunks !== this.chunksDir && fs.existsSync(legacyChunks)) {
      fs.rmSync(legacyChunks, { recursive: true, force: true });
    }
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS apps (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL,
        name TEXT NOT NULL,
        package_name TEXT NOT NULL,
        category TEXT NOT NULL,
        version TEXT NOT NULL,
        apk_filename TEXT,
        has_uploaded_apk INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL DEFAULT 0
      );

      DROP TABLE IF EXISTS apk_blobs;
    `);
  }

  private getMetaValue(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM meta WHERE key = ?');
    const row = stmt.get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  private setMetaValue(key: string, value: string): void {
    const stmt = this.db.prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    stmt.run(key, value);
  }

  private loadInitialState(): void {
    const hasUserDataFlag = this.getMetaValue('has_user_data') === '1';
    const storedUpdatedAt = Number(this.getMetaValue('updated_at') || '0') || 0;
    const storedRevision = Number(this.getMetaValue('revision') || '0') || 0;

    const rows = this.db
      .prepare('SELECT data_json FROM apps ORDER BY sort_order ASC')
      .all() as Array<{ data_json: string }>;

    if (rows.length > 0 || hasUserDataFlag) {
      const parsedFromDb: AppItem[] = [];
      for (const row of rows) {
        try {
          const item = JSON.parse(row.data_json) as AppItem;
          parsedFromDb.push(item);
        } catch {
          // Skip malformed row without resetting catalog
        }
      }

      this.catalog = migrateCatalogItems(parsedFromDb);
      this.meta = {
        hasUserData: hasUserDataFlag,
        updatedAt: storedUpdatedAt,
        revision: storedRevision,
      };
      this.syncJsonMirrors();
      return;
    }

    const jsonCatalog =
      readJsonArraySafe(this.catalogJsonPath) ??
      readJsonArraySafe(this.catalogBackupJsonPath);

    if (jsonCatalog) {
      const differsFromSeed =
        JSON.stringify(jsonCatalog) !== JSON.stringify(SEED_APPS);
      this.catalog = jsonCatalog;
      this.meta = {
        hasUserData: differsFromSeed,
        updatedAt: differsFromSeed ? Date.now() : 0,
        revision: differsFromSeed ? 1 : 0,
      };
      this.persistAll(this.catalog, this.meta);
      return;
    }

    this.catalog = [...SEED_APPS];
    this.meta = {
      hasUserData: false,
      updatedAt: 0,
      revision: 0,
    };
    this.persistAll(this.catalog, this.meta);
  }

  private persistAll(apps: AppItem[], meta: CatalogMeta): void {
    const deleteStmt = this.db.prepare('DELETE FROM apps');
    const insertStmt = this.db.prepare(`
      INSERT INTO apps (
        id, sort_order, name, package_name, category, version,
        apk_filename, has_uploaded_apk, data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      deleteStmt.run();
      apps.forEach((app, idx) => {
        insertStmt.run(
          app.id,
          idx,
          app.name,
          app.packageName,
          app.category,
          app.version,
          app.apkFilename || null,
          app.hasUploadedApk ? 1 : 0,
          JSON.stringify(app),
          meta.updatedAt
        );
      });
      this.setMetaValue('has_user_data', meta.hasUserData ? '1' : '0');
      this.setMetaValue('updated_at', String(meta.updatedAt));
      this.setMetaValue('revision', String(meta.revision));
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.catalog = [...apps];
    this.meta = { ...meta };
    this.syncJsonMirrors();
  }

  private syncJsonMirrors(): void {
    const serialized = JSON.stringify(this.catalog, null, 2);
    writeFileAtomic(this.catalogJsonPath, serialized);
    writeFileAtomic(this.catalogBackupJsonPath, serialized);
  }

  public getApps(): AppItem[] {
    return [...this.catalog];
  }

  public getMeta(): CatalogMeta {
    return { ...this.meta };
  }

  public saveCatalog(
    nextApps: AppItem[],
    options: { markAsUserData?: boolean; updatedAt?: number } = {}
  ): CatalogMeta {
    const markUserData = options.markAsUserData ?? true;
    const now = Date.now();
    const nextUpdatedAt = Math.max(
      options.updatedAt ?? now,
      this.meta.updatedAt + 1
    );
    const nextMeta: CatalogMeta = {
      hasUserData: this.meta.hasUserData || markUserData,
      updatedAt: nextUpdatedAt,
      revision: this.meta.revision + 1,
    };
    this.persistAll(nextApps, nextMeta);
    return this.getMeta();
  }

  public resolveApkPath(apkFilename: string | undefined): string | null {
    if (!apkFilename) return null;
    const safeName = path.basename(apkFilename.trim());
    if (!safeName || safeName === '.' || safeName === '..') return null;
    const resolved = path.resolve(this.apksDir, safeName);
    if (!resolved.startsWith(this.apksDir + path.sep)) {
      return null;
    }
    return resolved;
  }

  public removeApkRecord(apkFilename: string | undefined): void {
    const safePath = this.resolveApkPath(apkFilename);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  }

  public ensureApkOnDisk(apkFilename: string | undefined): string | null {
    const diskPath = this.resolveApkPath(apkFilename);
    if (!diskPath) return null;
    return fs.existsSync(diskPath) ? diskPath : null;
  }

  public getMissingApkAppIds(): string[] {
    const missing: string[] = [];
    for (const app of this.catalog) {
      if (app.apkUrl) continue;
      if (app.hasUploadedApk && app.apkFilename) {
        if (!this.ensureApkOnDisk(app.apkFilename)) {
          missing.push(app.id);
        }
      }
    }
    return missing;
  }

  public close(): void {
    this.db.close();
  }
}
