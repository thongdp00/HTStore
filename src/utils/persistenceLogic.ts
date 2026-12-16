import type { AppCategoryId, AppIconVariant, AppItem } from '../types/store';
import {
  formatDateVN,
  formatFileSize,
  getCategoryLabel,
  validateExternalApkUrl,
} from './storeLogic';

export interface CatalogSnapshot {
  hasUserData: boolean;
  updatedAt: number;
  revision: number;
  apps: AppItem[];
}

export type SyncDecision =
  | 'restore_local_to_server'
  | 'adopt_server'
  | 'use_server_seed';

const VALID_CATEGORIES = new Set<Exclude<AppCategoryId, 'all'>>([
  'vip',
  'youtube',
  'tv',
  'sports',
  'movies',
  'utilities',
]);

const VALID_ICON_VARIANTS = new Set<AppIconVariant>([
  'cinema',
  'vip-cinema',
  'ht-film',
  'netflix',
  'hd-film',
  'rophim',
  'saigon-film',
  'netfly-sports',
  'sports-plus',
  'sportzx',
  'aptoide',
  'smarttube',
  'vtvgo',
  'ht-official',
  'karaoke',
  'downloader',
  'file-manager',
  'launcher',
]);

export function reconcileCatalogSync(
  server: CatalogSnapshot,
  local: CatalogSnapshot | null
): SyncDecision {
  if (local && local.hasUserData) {
    if (!server.hasUserData) {
      return 'restore_local_to_server';
    }
    if (local.updatedAt > server.updatedAt) {
      return 'restore_local_to_server';
    }
    return 'adopt_server';
  }

  return server.hasUserData ? 'adopt_server' : 'use_server_seed';
}

export function migrateCatalogItems(items: AppItem[]): AppItem[] {
  return items.map((item) => {
    if (item.category === 'utilities' && item.categoryLabel === 'Tiện Ích & Tối Ưu') {
      return { ...item, categoryLabel: 'Kho Ứng Dụng' };
    }
    if (
      item.category === 'vip' &&
      (item.categoryLabel === 'Quản lý file, Launcher' ||
        item.categoryLabel.includes('VIP'))
    ) {
      return { ...item, categoryLabel: 'Tiện Ích' };
    }
    return item;
  });
}

function sanitizeBasename(filename: unknown): string | undefined {
  if (typeof filename !== 'string') return undefined;
  const trimmed = filename.trim();
  if (!trimmed) return undefined;
  const parts = trimmed.split(/[\\/]/);
  const last = parts[parts.length - 1]?.replace(/[^a-zA-Z0-9._-]/g, '_');
  return last || undefined;
}

export function sanitizeRestoredApps(rawApps: unknown): AppItem[] | null {
  if (!Array.isArray(rawApps)) return null;

  const result: AppItem[] = [];
  const seenIds = new Set<string>();

  for (const entry of rawApps) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<AppItem>;

    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const packageName =
      typeof item.packageName === 'string' ? item.packageName.trim() : '';

    if (!id || !name || !packageName || seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);

    const category: Exclude<AppCategoryId, 'all'> =
      typeof item.category === 'string' &&
      VALID_CATEGORIES.has(item.category as Exclude<AppCategoryId, 'all'>)
        ? (item.category as Exclude<AppCategoryId, 'all'>)
        : 'utilities';

    const sizeBytes =
      typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0
        ? item.sizeBytes
        : 0;

    const iconVariant: AppIconVariant =
      typeof item.iconVariant === 'string' &&
      VALID_ICON_VARIANTS.has(item.iconVariant as AppIconVariant)
        ? (item.iconVariant as AppIconVariant)
        : 'ht-official';

    const accentColor =
      typeof item.accentColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.accentColor)
        ? item.accentColor
        : '#06b6d4';

    const apkFilename = sanitizeBasename(item.apkFilename);
    const urlCheck =
      typeof item.apkUrl === 'string' && item.apkUrl.trim()
        ? validateExternalApkUrl(item.apkUrl)
        : null;
    const apkUrl = urlCheck?.valid ? urlCheck.normalized : undefined;

    result.push({
      id,
      name,
      packageName,
      category,
      categoryLabel:
        typeof item.categoryLabel === 'string' && item.categoryLabel.trim()
          ? item.categoryLabel.trim()
          : getCategoryLabel(category),
      description:
        typeof item.description === 'string' && item.description.trim()
          ? item.description.trim()
          : `Ứng dụng ${name} dành cho Android TV & Android Box.`,
      version:
        typeof item.version === 'string' && item.version.trim()
          ? item.version.trim()
          : '1.0.0',
      latestVersion:
        typeof item.latestVersion === 'string' && item.latestVersion.trim()
          ? item.latestVersion.trim()
          : undefined,
      hasUpdate: Boolean(item.hasUpdate),
      sizeBytes,
      sizeLabel:
        typeof item.sizeLabel === 'string' && item.sizeLabel.trim()
          ? item.sizeLabel.trim()
          : formatFileSize(sizeBytes),
      updatedDate:
        typeof item.updatedDate === 'string' && item.updatedDate.trim()
          ? item.updatedDate.trim()
          : formatDateVN(new Date()),
      verified: item.verified !== false,
      iconVariant,
      accentColor,
      apkFilename,
      apkUrl,
      hasUploadedApk: Boolean((item.hasUploadedApk && apkFilename) || apkUrl),
      changelog:
        typeof item.changelog === 'string' && item.changelog.trim()
          ? item.changelog.trim()
          : 'Phát hành trên HT Store.',
      downloadCount:
        typeof item.downloadCount === 'number' && Number.isFinite(item.downloadCount)
          ? Math.max(0, Math.floor(item.downloadCount))
          : 0,
      isCustom: Boolean(item.isCustom),
    });
  }

  return migrateCatalogItems(result);
}
