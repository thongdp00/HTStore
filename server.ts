import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import multer from 'multer';
import { StoreDatabase } from './server/storeDb.ts';
import type { AppCategoryId, AppItem } from './src/types/store.ts';
import { sanitizeRestoredApps } from './src/utils/persistenceLogic.ts';
import {
  compareVersions,
  formatDateVN,
  formatFileSize,
  getCategoryLabel,
  validateApkFilename,
  validateExternalApkUrl,
} from './src/utils/storeLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(
  process.env.HTSTORE_DATA_DIR || path.resolve(process.cwd(), 'data')
);

const storeDb = new StoreDatabase(DATA_DIR);
const APKS_DIR = storeDb.apksDir;
const CHUNKS_DIR = storeDb.chunksDir;

interface UploadSession {
  uploadId: string;
  sanitizedFilename: string;
  originalFilename: string;
  totalSize: number;
  totalChunks: number;
  receivedChunks: Set<number>;
  createdAt: number;
}

const uploadSessions = new Map<string, UploadSession>();

function resolveSessionDir(uploadId: string): string | null {
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(uploadId)) return null;
  const resolved = path.resolve(CHUNKS_DIR, uploadId);
  if (!resolved.startsWith(CHUNKS_DIR + path.sep)) return null;
  return resolved;
}

function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const iface of Object.values(interfaces)) {
    if (!iface) continue;
    for (const details of iface) {
      if (details.family === 'IPv4' && !details.internal) {
        ips.push(details.address);
      }
    }
  }
  return ips;
}

const sseClients = new Set<express.Response>();

function broadcastCatalogUpdate(reason: string, appId?: string): void {
  const meta = storeDb.getMeta();
  const payload = JSON.stringify({
    type: 'catalog_updated',
    reason,
    appId,
    meta,
    timestamp: Date.now(),
  });
  for (const res of sseClients) {
    res.write(`data: ${payload}\n\n`);
  }
}

function decodeOriginalFilename(rawName: string): string {
  try {
    const decoded = Buffer.from(rawName, 'latin1').toString('utf8');
    return decoded || rawName;
  } catch {
    return rawName;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(APKS_DIR, { recursive: true });
    cb(null, APKS_DIR);
  },
  filename: (_req, file, cb) => {
    const decoded = decodeOriginalFilename(file.originalname);
    const check = validateApkFilename(decoded);
    const baseName = check.valid
      ? check.sanitized
      : `${decoded.replace(/[^a-zA-Z0-9._-]/g, '_')}.apk`;
    cb(null, `${Date.now()}-${baseName}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 500 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const decoded = decodeOriginalFilename(file.originalname);
    const check = validateApkFilename(decoded);
    if (!check.valid) {
      cb(
        new Error(
          check.error || 'Tệp tải lên phải có định dạng .apk, .apks hoặc .xapk'
        )
      );
      return;
    }
    cb(null, true);
  },
});

function applyUploadedApkToExistingApp(
  appId: string,
  apkFilename: string,
  originalFilename: string,
  sizeBytes: number,
  version?: string,
  changelog?: string
): { status: number; app?: AppItem; error?: string } {
  const catalog = storeDb.getApps();
  const index = catalog.findIndex((item) => item.id === appId);
  if (index === -1) {
    return { status: 404, error: 'Không tìm thấy ứng dụng.' };
  }

  const current = catalog[index];
  const nextVersion = version?.trim() || current.latestVersion || current.version;

  if (current.apkFilename && current.apkFilename !== apkFilename) {
    storeDb.removeApkRecord(current.apkFilename);
  }

  const updated: AppItem = {
    ...current,
    version: nextVersion,
    latestVersion: undefined,
    hasUpdate: compareVersions(nextVersion, current.version) > 0,
    sizeBytes,
    sizeLabel: formatFileSize(sizeBytes),
    updatedDate: formatDateVN(new Date()),
    apkFilename,
    apkUrl: undefined,
    hasUploadedApk: true,
    changelog:
      changelog?.trim() ||
      `Cập nhật tệp APK (${originalFilename}) từ máy tính.`,
  };

  const nextCatalog = [...catalog];
  nextCatalog[index] = updated;
  storeDb.saveCatalog(nextCatalog, { markAsUserData: true });
  broadcastCatalogUpdate('apk_updated', updated.id);
  return { status: 200, app: updated };
}

function createNewAppEntry(params: {
  name?: string;
  packageName?: string;
  category?: string;
  description?: string;
  version?: string;
  changelog?: string;
  accentColor?: string;
  apkFilename?: string;
  apkUrl?: string;
  originalFilename?: string;
  sizeBytes?: number;
}): { status: number; app?: AppItem; error?: string } {
  const {
    name,
    packageName,
    category = 'utilities',
    description,
    version = '1.0.0',
    changelog = 'Phát hành phiên bản mới qua HT Store PC Manager.',
    accentColor = '#06b6d4',
    apkFilename,
    apkUrl,
    sizeBytes,
  } = params;

  if (!name?.trim() || !packageName?.trim()) {
    return { status: 400, error: 'Vui lòng nhập tên ứng dụng và Package ID.' };
  }

  let normalizedUrl: string | undefined;
  if (apkUrl?.trim()) {
    const check = validateExternalApkUrl(apkUrl);
    if (!check.valid) {
      return { status: 400, error: check.error || 'URL tải APK không hợp lệ.' };
    }
    normalizedUrl = check.normalized;
  }

  const allowedCategory = (
    ['vip', 'youtube', 'tv', 'sports', 'movies', 'utilities'].includes(category)
      ? category
      : 'utilities'
  ) as Exclude<AppCategoryId, 'all'>;

  const finalSize =
    typeof sizeBytes === 'number' && sizeBytes > 0 ? sizeBytes : 12 * 1024 * 1024;
  const newApp: AppItem = {
    id: `${packageName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
    name: name.trim(),
    packageName: packageName.trim(),
    category: allowedCategory,
    categoryLabel: getCategoryLabel(allowedCategory),
    description:
      description?.trim() ||
      `Ứng dụng ${name.trim()} phiên bản mới nhất tối ưu cho Android TV & Android Box.`,
    version: version.trim() || '1.0.0',
    hasUpdate: false,
    sizeBytes: finalSize,
    sizeLabel: formatFileSize(finalSize),
    updatedDate: formatDateVN(new Date()),
    verified: true,
    iconVariant:
      allowedCategory === 'vip'
        ? 'launcher'
        : allowedCategory === 'movies'
          ? 'cinema'
          : 'ht-official',
    accentColor,
    apkFilename,
    apkUrl: normalizedUrl,
    hasUploadedApk: Boolean(apkFilename || normalizedUrl),
    changelog: changelog.trim(),
    downloadCount: 0,
    isCustom: true,
  };

  const nextCatalog = [newApp, ...storeDb.getApps()];
  storeDb.saveCatalog(nextCatalog, { markAsUserData: true });
  broadcastCatalogUpdate('app_created', newApp.id);
  return { status: 201, app: newApp };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(
      `data: ${JSON.stringify({ type: 'connected', meta: storeDb.getMeta() })}\n\n`
    );

    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.get('/api/apps', (req, res) => {
    const hostHeader = req.get('host') || `localhost:${PORT}`;
    const protocol =
      req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const baseUrl = process.env.APP_URL || `${protocol}://${hostHeader}`;
    res.json({
      apps: storeDb.getApps(),
      meta: storeDb.getMeta(),
      missingApkAppIds: storeDb.getMissingApkAppIds(),
      serverInfo: {
        baseUrl,
        lanIps: getLanAddresses(),
        port: PORT,
      },
    });
  });

  // Restore saved user catalog from browser localStorage when server restarts clean
  app.post('/api/catalog/restore', (req, res) => {
    const { apps: rawApps, updatedAt } = req.body as {
      apps?: unknown;
      updatedAt?: number;
    };

    const sanitized = sanitizeRestoredApps(rawApps);
    if (!sanitized) {
      res.status(400).json({ error: 'Dữ liệu danh sách ứng dụng khôi phục không hợp lệ.' });
      return;
    }

    const currentMeta = storeDb.getMeta();
    const incomingUpdatedAt =
      typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? updatedAt : 0;

    if (currentMeta.hasUserData && incomingUpdatedAt <= currentMeta.updatedAt) {
      res.json({
        restored: false,
        apps: storeDb.getApps(),
        meta: currentMeta,
        missingApkAppIds: storeDb.getMissingApkAppIds(),
      });
      return;
    }

    const nextMeta = storeDb.saveCatalog(sanitized, {
      markAsUserData: true,
      updatedAt: Math.max(incomingUpdatedAt, Date.now()),
    });
    broadcastCatalogUpdate('catalog_restored');
    res.json({
      restored: true,
      apps: storeDb.getApps(),
      meta: nextMeta,
      missingApkAppIds: storeDb.getMissingApkAppIds(),
    });
  });

  // --- Chunked APK Upload API ---
  app.post('/api/upload/init', (req, res) => {
    const { filename, totalSize, totalChunks } = req.body as {
      filename?: string;
      totalSize?: number;
      totalChunks?: number;
    };

    const check = validateApkFilename(filename || '');
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Tệp tải lên không hợp lệ.' });
      return;
    }

    if (!totalChunks || totalChunks < 1 || totalChunks > 500) {
      res.status(400).json({ error: 'Số lượng phân mảnh tệp không hợp lệ.' });
      return;
    }

    const uploadId = crypto.randomUUID();
    const sessionDir = resolveSessionDir(uploadId);
    if (!sessionDir) {
      res.status(400).json({ error: 'Không thể tạo thư mục tải tệp tạm.' });
      return;
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    uploadSessions.set(uploadId, {
      uploadId,
      sanitizedFilename: check.sanitized,
      originalFilename: (filename || check.sanitized).trim(),
      totalSize: Number(totalSize) || 0,
      totalChunks,
      receivedChunks: new Set<number>(),
      createdAt: Date.now(),
    });

    res.json({ uploadId });
  });

  app.post(
    '/api/upload/chunk',
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    (req, res) => {
      const uploadId = String(req.query.uploadId || '');
      const chunkIndex = Number(req.query.index);

      const session = uploadSessions.get(uploadId);
      const sessionDir = resolveSessionDir(uploadId);
      if (!session || !sessionDir) {
        res.status(404).json({ error: 'Phiên tải lên không tồn tại hoặc đã hết hạn.' });
        return;
      }

      if (
        !Number.isInteger(chunkIndex) ||
        chunkIndex < 0 ||
        chunkIndex >= session.totalChunks
      ) {
        res.status(400).json({ error: 'Chỉ số phân mảnh APK không hợp lệ.' });
        return;
      }

      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Dữ liệu phân mảnh bị rỗng.' });
        return;
      }

      const chunkPath = path.resolve(sessionDir, `chunk-${chunkIndex}`);
      if (!chunkPath.startsWith(sessionDir + path.sep)) {
        res.status(400).json({ error: 'Đường dẫn phân mảnh không hợp lệ.' });
        return;
      }
      fs.writeFileSync(chunkPath, req.body);
      session.receivedChunks.add(chunkIndex);

      res.json({
        received: session.receivedChunks.size,
        totalChunks: session.totalChunks,
      });
    }
  );

  app.post('/api/upload/complete', async (req, res) => {
    const {
      uploadId,
      mode,
      appId,
      version,
      changelog,
      name,
      packageName,
      category,
      description,
      preserveFilename,
    } = req.body as Record<string, string>;

    const session = uploadSessions.get(uploadId);
    const sessionDir = resolveSessionDir(uploadId);
    if (!session || !sessionDir) {
      res.status(404).json({ error: 'Phiên tải lên không tồn tại hoặc đã hết hạn.' });
      return;
    }

    if (session.receivedChunks.size !== session.totalChunks) {
      res.status(400).json({
        error: `Thiếu dữ liệu tải lên (${session.receivedChunks.size}/${session.totalChunks} phần). Vui lòng thử lại.`,
      });
      return;
    }

    const safePreserve = preserveFilename
      ? path.basename(preserveFilename.replace(/[^a-zA-Z0-9._-]/g, '_'))
      : '';
    const finalFilename =
      safePreserve || `${Date.now()}-${session.sanitizedFilename}`;
    const finalPath = storeDb.resolveApkPath(finalFilename);
    if (!finalPath) {
      res.status(400).json({ error: 'Tên tệp APK không hợp lệ.' });
      return;
    }

    try {
      fs.mkdirSync(APKS_DIR, { recursive: true });
      const writeStream = fs.createWriteStream(finalPath);

      for (let i = 0; i < session.totalChunks; i++) {
        const chunkPath = path.resolve(sessionDir, `chunk-${i}`);
        const data = fs.readFileSync(chunkPath);
        writeStream.write(data);
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
        writeStream.end();
      });

      const stats = fs.statSync(finalPath);
      fs.rmSync(sessionDir, { recursive: true, force: true });
      uploadSessions.delete(uploadId);

      if (mode === 'create') {
        const result = createNewAppEntry({
          name,
          packageName,
          category,
          description,
          version,
          changelog,
          apkFilename: finalFilename,
          originalFilename: session.originalFilename,
          sizeBytes: stats.size,
        });
        if (result.status >= 400 && fs.existsSync(finalPath)) {
          fs.unlinkSync(finalPath);
        }
        res.status(result.status).json(
          result.app
            ? { app: result.app, meta: storeDb.getMeta() }
            : { error: result.error }
        );
        return;
      }

      const result = applyUploadedApkToExistingApp(
        appId,
        finalFilename,
        session.originalFilename,
        stats.size,
        version,
        changelog
      );
      if (result.status >= 400 && fs.existsSync(finalPath)) {
        fs.unlinkSync(finalPath);
      }
      res.status(result.status).json(
        result.app
          ? { app: result.app, meta: storeDb.getMeta() }
          : { error: result.error }
      );
    } catch (err) {
      console.error('Failed to assemble uploaded APK:', err);
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
      fs.rmSync(sessionDir, { recursive: true, force: true });
      uploadSessions.delete(uploadId);
      res.status(500).json({ error: 'Không thể ghép nối tệp APK trên máy chủ.' });
    }
  });

  app.post('/api/apps', (req, res) => {
    if (req.is('application/json')) {
      const result = createNewAppEntry(req.body as Record<string, string>);
      res.status(result.status).json(
        result.app
          ? { app: result.app, meta: storeDb.getMeta() }
          : { error: result.error }
      );
      return;
    }

    upload.single('apk')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Lỗi tải tệp APK.' });
        return;
      }
      const body = req.body as Record<string, string>;
      const result = createNewAppEntry({
        ...body,
        apkFilename: req.file?.filename,
        originalFilename: req.file
          ? decodeOriginalFilename(req.file.originalname)
          : undefined,
        sizeBytes: req.file?.size,
      });
      if (result.status >= 400 && req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      res.status(result.status).json(
        result.app
          ? { app: result.app, meta: storeDb.getMeta() }
          : { error: result.error }
      );
    });
  });

  app.post('/api/apps/:id/apk', (req, res) => {
    upload.single('apk')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Lỗi tải tệp APK.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Vui lòng chọn tệp .apk để cập nhật.' });
        return;
      }
      const { version, changelog } = req.body as Record<string, string>;
      const original = decodeOriginalFilename(req.file.originalname);
      const result = applyUploadedApkToExistingApp(
        req.params.id,
        req.file.filename,
        original,
        req.file.size,
        version,
        changelog
      );
      if (result.status >= 400 && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      res.status(result.status).json(
        result.app
          ? { app: result.app, meta: storeDb.getMeta() }
          : { error: result.error }
      );
    });
  });

  app.post('/api/apps/:id/apk-url', (req, res) => {
    const appId = req.params.id;
    const catalog = storeDb.getApps();
    const index = catalog.findIndex((item) => item.id === appId);
    if (index === -1) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    const { apkUrl, version, changelog } = req.body as {
      apkUrl?: string;
      version?: string;
      changelog?: string;
    };
    const check = validateExternalApkUrl(apkUrl || '');
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'URL tải APK không hợp lệ.' });
      return;
    }

    const current = catalog[index];
    if (current.apkFilename) {
      storeDb.removeApkRecord(current.apkFilename);
    }

    const nextVersion = version?.trim() || current.latestVersion || current.version;
    const updated: AppItem = {
      ...current,
      version: nextVersion,
      latestVersion: undefined,
      hasUpdate: compareVersions(nextVersion, current.version) > 0,
      updatedDate: formatDateVN(new Date()),
      apkFilename: undefined,
      apkUrl: check.normalized,
      hasUploadedApk: true,
      changelog:
        changelog?.trim() ||
        'Cập nhật liên kết tải APK trực tiếp từ máy chủ lưu trữ ngoài.',
    };

    const nextCatalog = [...catalog];
    nextCatalog[index] = updated;
    const meta = storeDb.saveCatalog(nextCatalog, { markAsUserData: true });
    broadcastCatalogUpdate('apk_updated', updated.id);
    res.json({ app: updated, meta });
  });

  app.patch('/api/apps/:id', (req, res) => {
    const appId = req.params.id;
    const catalog = storeDb.getApps();
    const index = catalog.findIndex((item) => item.id === appId);
    if (index === -1) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    const current = catalog[index];
    const { name, packageName, category, description, version, apkUrl } =
      req.body as Partial<
        Record<
          'name' | 'packageName' | 'category' | 'description' | 'version' | 'apkUrl',
          string
        >
      >;

    if (name !== undefined && !name.trim()) {
      res.status(400).json({ error: 'Tên ứng dụng không được để trống.' });
      return;
    }

    if (packageName !== undefined && !packageName.trim()) {
      res.status(400).json({ error: 'Package ID không được để trống.' });
      return;
    }

    let nextApkUrl = current.apkUrl;
    if (apkUrl !== undefined) {
      const trimmedUrl = apkUrl.trim();
      if (!trimmedUrl) {
        nextApkUrl = undefined;
      } else {
        const urlCheck = validateExternalApkUrl(trimmedUrl);
        if (!urlCheck.valid) {
          res.status(400).json({ error: urlCheck.error || 'URL tải APK không hợp lệ.' });
          return;
        }
        nextApkUrl = urlCheck.normalized;
      }
    }

    const nextCategory =
      category &&
      ['vip', 'youtube', 'tv', 'sports', 'movies', 'utilities'].includes(category)
        ? (category as Exclude<AppCategoryId, 'all'>)
        : current.category;

    const updated: AppItem = {
      ...current,
      name: name !== undefined ? name.trim() : current.name,
      packageName:
        packageName !== undefined ? packageName.trim() : current.packageName,
      category: nextCategory,
      categoryLabel:
        nextCategory !== current.category
          ? getCategoryLabel(nextCategory)
          : current.categoryLabel,
      description:
        description !== undefined && description.trim()
          ? description.trim()
          : current.description,
      version:
        version !== undefined && version.trim()
          ? version.trim()
          : current.version,
      apkUrl: nextApkUrl,
      hasUploadedApk: Boolean(current.apkFilename || nextApkUrl),
    };

    const nextCatalog = [...catalog];
    nextCatalog[index] = updated;
    const meta = storeDb.saveCatalog(nextCatalog, { markAsUserData: true });
    broadcastCatalogUpdate('app_edited', updated.id);
    res.json({ app: updated, meta });
  });

  app.post('/api/apps/update-all', (_req, res) => {
    let updatedCount = 0;
    const catalog = storeDb.getApps();
    const nextCatalog = catalog.map((item) => {
      if (item.hasUpdate) {
        updatedCount += 1;
        return {
          ...item,
          version: item.latestVersion || item.version,
          latestVersion: undefined,
          hasUpdate: false,
          updatedDate: formatDateVN(new Date()),
          downloadCount: item.downloadCount + 1,
        };
      }
      return item;
    });
    const meta = storeDb.saveCatalog(nextCatalog, {
      markAsUserData: updatedCount > 0 || storeDb.getMeta().hasUserData,
    });
    broadcastCatalogUpdate('update_all');
    res.json({ updatedCount, apps: storeDb.getApps(), meta });
  });

  app.delete('/api/apps/:id', (req, res) => {
    const appId = req.params.id;
    const catalog = storeDb.getApps();
    const target = catalog.find((item) => item.id === appId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    if (target.apkFilename) {
      storeDb.removeApkRecord(target.apkFilename);
    }

    const nextCatalog = catalog.filter((item) => item.id !== appId);
    const meta = storeDb.saveCatalog(nextCatalog, { markAsUserData: true });
    broadcastCatalogUpdate('app_deleted', appId);
    res.json({ deletedId: appId, meta });
  });

  app.get('/api/apps/:id/download', (req, res) => {
    const appId = req.params.id;
    const catalog = storeDb.getApps();
    const index = catalog.findIndex((item) => item.id === appId);
    if (index === -1) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    const target = catalog[index];
    const updatedItem: AppItem = {
      ...target,
      hasUpdate: false,
      version: target.latestVersion || target.version,
      latestVersion: undefined,
      downloadCount: target.downloadCount + 1,
    };
    const nextCatalog = [...catalog];
    nextCatalog[index] = updatedItem;
    storeDb.saveCatalog(nextCatalog, {
      markAsUserData: target.hasUpdate || storeDb.getMeta().hasUserData,
    });
    broadcastCatalogUpdate('app_downloaded', target.id);

    const downloadName = `${target.packageName}-v${updatedItem.version}.apk`;

    if (target.apkUrl) {
      const urlCheck = validateExternalApkUrl(target.apkUrl);
      if (urlCheck.valid) {
        res.redirect(302, urlCheck.normalized);
        return;
      }
    }

    if (target.apkFilename) {
      const fullPath = storeDb.ensureApkOnDisk(target.apkFilename);
      if (fullPath && fs.existsSync(fullPath)) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${downloadName}"`
        );
        res.sendFile(fullPath);
        return;
      }
    }

    const manifestPayload = JSON.stringify(
      {
        store: 'HT Store Android TV',
        name: target.name,
        packageName: target.packageName,
        version: updatedItem.version,
        updatedDate: target.updatedDate,
        note: 'Gói cài đặt mẫu từ HT Store. Bạn có thể tải file .apk thật qua mục Cập Nhật Từ PC.',
      },
      null,
      2
    );
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.send(Buffer.from(manifestPayload, 'utf-8'));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy endpoint API.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HT Store server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
