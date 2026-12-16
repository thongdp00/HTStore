import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextDpadIndex,
  compareVersions,
  filterApps,
  formatDateVN,
  formatFileSize,
  validateApkFilename,
  validateExternalApkUrl,
} from './storeLogic';
import type { AppItem } from '../types/store';

const sampleApps: AppItem[] = [
  {
    id: '1',
    name: 'HTPhim VIP',
    packageName: 'com.htstore.htphim',
    category: 'vip',
    categoryLabel: 'Kho Phim Tuyển Chọn',
    description: 'Kho phim chiếu rạp 4K thuyết minh và lồng tiếng.',
    version: '3.2.0',
    hasUpdate: false,
    sizeBytes: 29_360_128,
    sizeLabel: '28.0 MB',
    updatedDate: '12/12/2026',
    verified: true,
    iconVariant: 'ht-film',
    accentColor: '#f59e0b',
    hasUploadedApk: false,
    changelog: 'Cập nhật nguồn phim 4K.',
    downloadCount: 120,
  },
  {
    id: '2',
    name: 'Sports Plus TV',
    packageName: 'com.htstore.sportsplus',
    category: 'sports',
    categoryLabel: 'Thể Thao & Bóng Đá',
    description: 'Trực tiếp Ngoại Hạng Anh, C1 bình luận tiếng Việt.',
    version: '2.1.0',
    hasUpdate: true,
    latestVersion: '2.2.0',
    sizeBytes: 16_462_643,
    sizeLabel: '15.7 MB',
    updatedDate: '10/12/2026',
    verified: true,
    iconVariant: 'sports-plus',
    accentColor: '#06b6d4',
    hasUploadedApk: false,
    changelog: 'Tối ưu luồng phát trực tiếp.',
    downloadCount: 85,
  },
  {
    id: '3',
    name: 'SmartTube TV',
    packageName: 'com.teamsmart.videomanager.tv',
    category: 'youtube',
    categoryLabel: 'YouTube TV Không Quảng Cáo',
    description: 'Xem YouTube 4K HDR trên Android TV không quảng cáo.',
    version: '24.15',
    hasUpdate: false,
    sizeBytes: 21_495_808,
    sizeLabel: '20.5 MB',
    updatedDate: '14/12/2026',
    verified: true,
    iconVariant: 'smarttube',
    accentColor: '#ef4444',
    hasUploadedApk: false,
    changelog: 'Hỗ trợ điều khiển giọng nói.',
    downloadCount: 310,
  },
];

test('filterApps filters by category and Vietnamese accent-insensitive query', () => {
  assert.equal(filterApps(sampleApps, 'all', '').length, 3);
  assert.equal(filterApps(sampleApps, 'sports', '').length, 1);
  assert.equal(filterApps(sampleApps, 'all', 'bong da').length, 1);
  assert.equal(filterApps(sampleApps, 'all', 'htphim').length, 1);
  assert.equal(filterApps(sampleApps, 'youtube', 'khong quang cao').length, 1);
  assert.equal(filterApps(sampleApps, 'sports', 'youtube').length, 0);
});

test('compareVersions compares semantic versions accurately', () => {
  assert.equal(compareVersions('2.10.0', '2.2.0'), 1);
  assert.equal(compareVersions('v3.0.1', '3.0.1'), 0);
  assert.equal(compareVersions('1.9.9', '2.0.0'), -1);
});

test('formatFileSize and formatDateVN format values deterministically', () => {
  assert.equal(formatFileSize(15 * 1024 * 1024), '15.0 MB');
  assert.equal(formatFileSize(512 * 1024), '0.5 MB');
  assert.equal(formatFileSize(64 * 1024), '64 KB');
  assert.equal(formatDateVN(new Date(2026, 11, 15)), '15/12/2026');
});

test('validateApkFilename accepts valid .apk/.apks/.xapk and rejects invalid files', () => {
  const ok = validateApkFilename('HT Store v2.1 (TV).apk');
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitized, 'HT_Store_v2.1_TV_.apk');

  const xapk = validateApkFilename('LauncherTV.xapk');
  assert.equal(xapk.valid, true);

  const bad = validateApkFilename('malware.exe');
  assert.equal(bad.valid, false);
  assert.ok(bad.error);
});

test('calculateNextDpadIndex navigates 4-column TV grid safely within bounds', () => {
  assert.equal(calculateNextDpadIndex(0, 'ArrowRight', 10, 4), 1);
  assert.equal(calculateNextDpadIndex(0, 'ArrowLeft', 10, 4), 0);
  assert.equal(calculateNextDpadIndex(1, 'ArrowDown', 10, 4), 5);
  assert.equal(calculateNextDpadIndex(5, 'ArrowUp', 10, 4), 1);
  assert.equal(calculateNextDpadIndex(7, 'ArrowDown', 10, 4), 7);
});

test('validateExternalApkUrl accepts https/http URLs and rejects unsafe or invalid schemes', () => {
  const ok = validateExternalApkUrl(' https://cdn.example.com/apps/htstore.apk ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'https://cdn.example.com/apps/htstore.apk');

  const httpOk = validateExternalApkUrl('http://files.example.org/app.apk');
  assert.equal(httpOk.valid, true);

  assert.equal(validateExternalApkUrl('javascript:alert(1)').valid, false);
  assert.equal(validateExternalApkUrl('file:///etc/passwd').valid, false);
  assert.equal(validateExternalApkUrl('not-a-url').valid, false);
});
