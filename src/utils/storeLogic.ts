import type { AppCategoryId, AppItem } from '../types/store';

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function filterApps(
  apps: AppItem[],
  category: AppCategoryId,
  query: string
): AppItem[] {
  const normalizedQuery = normalizeVietnamese(query);

  return apps.filter((app) => {
    const matchesCategory = category === 'all' || app.category === category;
    if (!matchesCategory) return false;

    if (!normalizedQuery) return true;

    const searchable = normalizeVietnamese(
      `${app.name} ${app.categoryLabel} ${app.description} ${app.packageName}`
    );
    return searchable.includes(normalizedQuery);
  });
}

export function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const parts2 = v2.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < maxLen; i++) {
    const a = parts1[i] ?? 0;
    const b = parts2[i] ?? 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${kb} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function formatDateVN(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function validateApkFilename(filename: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const trimmed = filename.trim();
  if (!trimmed) {
    return { valid: false, sanitized: '', error: 'Tên tệp không được để trống.' };
  }
  const lower = trimmed.toLowerCase();
  if (
    !lower.endsWith('.apk') &&
    !lower.endsWith('.apks') &&
    !lower.endsWith('.xapk')
  ) {
    return {
      valid: false,
      sanitized: '',
      error: 'Chỉ chấp nhận tệp cài đặt Android (.apk, .apks, .xapk).',
    };
  }
  const sanitized = trimmed
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_');
  return { valid: true, sanitized };
}

export function calculateNextDpadIndex(
  currentIndex: number,
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
  totalItems: number,
  columns: number = 4
): number {
  if (totalItems <= 0) return -1;
  const safeIndex = Math.max(0, Math.min(currentIndex, totalItems - 1));

  switch (key) {
    case 'ArrowRight':
      return safeIndex + 1 < totalItems ? safeIndex + 1 : safeIndex;
    case 'ArrowLeft':
      return safeIndex - 1 >= 0 ? safeIndex - 1 : safeIndex;
    case 'ArrowDown':
      return safeIndex + columns < totalItems ? safeIndex + columns : safeIndex;
    case 'ArrowUp':
      return safeIndex - columns >= 0 ? safeIndex - columns : safeIndex;
    default:
      return safeIndex;
  }
}

export function getCategoryLabel(category: Exclude<AppCategoryId, 'all'>): string {
  switch (category) {
    case 'vip':
      return 'Tiện Ích';
    case 'youtube':
      return 'YouTube TV Không Quảng Cáo';
    case 'tv':
      return 'Truyền Hình Trực Tuyến';
    case 'sports':
      return 'Thể Thao & Bóng Đá';
    case 'movies':
      return 'Phim & Giải Trí';
    case 'utilities':
      return 'Kho Ứng Dụng';
  }
}

export function validateExternalApkUrl(rawUrl: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'URL tải APK không được để trống.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized: '',
        error: 'URL tải APK phải bắt đầu bằng http:// hoặc https://.',
      };
    }
    if (!parsed.hostname) {
      return {
        valid: false,
        normalized: '',
        error: 'URL tải APK không hợp lệ.',
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Định dạng URL tải APK không hợp lệ.',
    };
  }
}
