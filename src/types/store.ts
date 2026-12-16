export type AppCategoryId =
  | 'all'
  | 'vip'
  | 'youtube'
  | 'tv'
  | 'sports'
  | 'movies'
  | 'utilities';

export type AppIconVariant =
  | 'cinema'
  | 'vip-cinema'
  | 'ht-film'
  | 'netflix'
  | 'hd-film'
  | 'rophim'
  | 'saigon-film'
  | 'netfly-sports'
  | 'sports-plus'
  | 'sportzx'
  | 'aptoide'
  | 'smarttube'
  | 'vtvgo'
  | 'ht-official'
  | 'karaoke'
  | 'downloader'
  | 'file-manager'
  | 'launcher';

export interface AppItem {
  id: string;
  name: string;
  packageName: string;
  category: Exclude<AppCategoryId, 'all'>;
  categoryLabel: string;
  description: string;
  version: string;
  latestVersion?: string;
  hasUpdate: boolean;
  sizeBytes: number;
  sizeLabel: string;
  updatedDate: string;
  verified: boolean;
  iconVariant: AppIconVariant;
  accentColor: string;
  apkFilename?: string;
  apkUrl?: string;
  hasUploadedApk: boolean;
  changelog: string;
  downloadCount: number;
  isCustom?: boolean;
}

export interface CategoryDefinition {
  id: AppCategoryId;
  label: string;
}

export const STORE_CATEGORIES: CategoryDefinition[] = [
  { id: 'all', label: 'Tất Cả' },
  { id: 'vip', label: 'Tiện Ích' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tv', label: 'Truyền Hình' },
  { id: 'sports', label: 'Thể Thao' },
  { id: 'movies', label: 'Kho Phim' },
  { id: 'utilities', label: 'Kho Ứng Dụng' },
];

export interface CatalogMeta {
  hasUserData: boolean;
  updatedAt: number;
  revision: number;
}

