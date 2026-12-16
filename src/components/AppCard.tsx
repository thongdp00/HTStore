import React from 'react';
import {
  CheckCircle2,
  Download,
  Info,
  Laptop,
  Link2,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import type { AppItem } from '../types/store';
import { AppIcon } from './AppIcon';

interface AppCardProps {
  app: AppItem;
  isFocused: boolean;
  isDownloading: boolean;
  onFocus: () => void;
  onDownload: (app: AppItem) => void;
  onOpenDetail: (app: AppItem) => void;
  onEdit: (app: AppItem) => void;
}

export const AppCard: React.FC<AppCardProps> = ({
  app,
  isFocused,
  isDownloading,
  onFocus,
  onDownload,
  onOpenDetail,
  onEdit,
}) => {
  return (
    <article
      onMouseEnter={onFocus}
      data-testid={`app-card-${app.id}`}
      data-focused={isFocused ? 'true' : 'false'}
      className={`group relative flex flex-col justify-between rounded-2xl p-4 transition-all duration-150 ${
        isFocused
          ? 'bg-[#11265c]/95 border-2 border-cyan-400 shadow-[0_0_28px_rgba(34,211,238,0.28)] -translate-y-0.5'
          : 'bg-[#0b1a40]/85 border border-white/10 hover:border-cyan-400/60 hover:bg-[#0e214f]/95'
      }`}
    >
      {/* Top: Icon + App Name + Category */}
      <div>
        <div className="flex items-start gap-3">
          <AppIcon variant={app.iconVariant} accentColor={app.accentColor} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-[15px] font-bold leading-snug text-white">
              {app.name}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-300/90">
              {app.categoryLabel}
            </p>
          </div>
        </div>

        {/* Description */}
        <p className="mt-3 line-clamp-2 min-h-[2.4rem] text-xs leading-relaxed text-slate-300">
          {app.description}
        </p>
      </div>

      {/* Bottom Action & Metadata */}
      <div className="mt-3.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onDownload(app)}
            disabled={isDownloading}
            aria-label={
              app.hasUpdate
                ? `Cập nhật APK ${app.name}`
                : `Tải xuống APK ${app.name}`
            }
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              app.hasUpdate
                ? 'bg-gradient-to-r from-amber-300 to-amber-400 text-[#07112e] hover:from-amber-200 hover:to-amber-300 shadow-sm'
                : 'bg-gradient-to-r from-cyan-300 to-teal-300 text-[#051629] hover:from-cyan-200 hover:to-teal-200 shadow-sm'
            } disabled:opacity-75`}
          >
            {isDownloading ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Đang tải APK...</span>
              </>
            ) : app.hasUpdate ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cập Nhật APK</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tải Xuống APK</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onEdit(app)}
            aria-label={`Sửa tên ${app.name}`}
            title="Sửa tên ứng dụng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 transition-colors hover:border-cyan-400/60 hover:bg-cyan-400/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenDetail(app)}
            aria-label={`Chi tiết ${app.name}`}
            title="Chi tiết ứng dụng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 transition-colors hover:border-cyan-400/60 hover:bg-cyan-400/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5 font-mono-tabular truncate">
            {app.hasUpdate && app.latestVersion ? (
              <span className="text-amber-300 font-semibold">
                v{app.version}→{app.latestVersion}
              </span>
            ) : (
              <span>v{app.version}</span>
            )}
            <span aria-hidden="true">·</span>
            <span>{app.sizeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{app.updatedDate}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {app.apkUrl ? (
              <span
                title="Tải APK trực tiếp từ URL ngoài"
                className="flex items-center gap-1 text-cyan-300 font-medium"
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                <span>URL</span>
              </span>
            ) : (
              app.hasUploadedApk && (
                <span
                  title="APK đã cập nhật từ máy tính"
                  className="flex items-center gap-1 text-cyan-300 font-medium"
                >
                  <Laptop className="h-3 w-3" aria-hidden="true" />
                  <span>PC</span>
                </span>
              )
            )}
            {app.verified && (
              <span className="flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Verified</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
