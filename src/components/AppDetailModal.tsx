import React from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  Link2,
  Package,
  Pencil,
  X,
} from 'lucide-react';
import type { AppItem } from '../types/store';
import { AppIcon } from './AppIcon';

interface AppDetailModalProps {
  app: AppItem | null;
  onClose: () => void;
  onDownload: (app: AppItem) => void;
  onUpdateFromPc: (app: AppItem) => void;
  onEdit: (app: AppItem) => void;
}

export const AppDetailModal: React.FC<AppDetailModalProps> = ({
  app,
  onClose,
  onDownload,
  onUpdateFromPc,
  onEdit,
}) => {
  if (!app) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-detail-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-cyan-400/40 bg-[#0b193d] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <AppIcon variant={app.iconVariant} size="lg" accentColor={app.accentColor} />
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="app-detail-title"
                  className="font-display text-xl font-bold text-white"
                >
                  {app.name}
                </h2>
                <button
                  type="button"
                  onClick={() => onEdit(app)}
                  aria-label={`Sửa tên và Pack ID ${app.name}`}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Sửa tên &amp; Pack ID</span>
                </button>
              </div>
              <p className="mt-0.5 text-sm text-cyan-300">{app.categoryLabel}</p>
              <p className="mt-1 font-mono-tabular text-xs text-slate-400">
                {app.packageName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết ứng dụng"
            className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-slate-200">
          {app.description}
        </p>

        <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-xs">
          <div>
            <span className="text-slate-400">Phiên bản</span>
            <p className="mt-1 font-mono-tabular font-semibold text-white">
              v{app.latestVersion || app.version}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Dung lượng APK</span>
            <p className="mt-1 font-mono-tabular font-semibold text-white">
              {app.sizeLabel}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Cập nhật</span>
            <p className="mt-1 font-mono-tabular font-semibold text-white">
              {app.updatedDate}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold text-slate-300">
            Ghi chú phiên bản
          </h3>
          <p className="mt-1.5 rounded-xl border border-white/10 bg-[#07112e] p-3 text-xs leading-relaxed text-slate-300">
            {app.changelog}
          </p>
        </div>

        {app.apkUrl && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="truncate font-mono-tabular">{app.apkUrl}</span>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Đã kiểm duyệt an toàn cho Android TV</span>
          </span>
          <span className="flex items-center gap-1 font-mono-tabular">
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{app.downloadCount} lượt tải</span>
          </span>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={() => onDownload(app)}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-300 to-teal-300 px-4 py-2.5 text-sm font-bold text-[#051629] hover:from-cyan-200 hover:to-teal-200"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Tải Xuống APK Ngay</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateFromPc(app)}
            className="flex items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            <Laptop className="h-4 w-4" aria-hidden="true" />
            <span>Cập nhật APK từ PC</span>
          </button>
        </div>
      </div>
    </div>
  );
};
