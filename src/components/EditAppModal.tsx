import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import {
  STORE_CATEGORIES,
  type AppCategoryId,
  type AppItem,
} from '../types/store';

import { validateExternalApkUrl } from '../utils/storeLogic';

interface EditAppModalProps {
  app: AppItem | null;
  onClose: () => void;
  onSave: (
    appId: string,
    updates: {
      name: string;
      packageName: string;
      category: Exclude<AppCategoryId, 'all'>;
      description: string;
      version: string;
      apkUrl?: string;
    }
  ) => Promise<void>;
}

export const EditAppModal: React.FC<EditAppModalProps> = ({
  app,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [category, setCategory] = useState<Exclude<AppCategoryId, 'all'>>('utilities');
  const [version, setVersion] = useState('');
  const [apkUrl, setApkUrl] = useState('');
  const [description, setDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (app) {
      setName(app.name);
      setPackageName(app.packageName);
      setCategory(app.category);
      setVersion(app.version);
      setApkUrl(app.apkUrl || '');
      setDescription(app.description);
      setError(null);
    }
  }, [app]);

  if (!app) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Tên ứng dụng không được để trống.');
      return;
    }
    if (!packageName.trim()) {
      setError('Package ID không được để trống.');
      return;
    }
    const trimmedUrl = apkUrl.trim();
    if (trimmedUrl) {
      const check = validateExternalApkUrl(trimmedUrl);
      if (!check.valid) {
        setError(check.error || 'URL tải APK không hợp lệ.');
        return;
      }
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSave(app.id, {
        name: name.trim(),
        packageName: packageName.trim(),
        category,
        description: description.trim(),
        version: version.trim() || app.version,
        apkUrl: trimmedUrl,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể lưu thay đổi ứng dụng.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-app-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-cyan-400/40 bg-[#0b193d] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/40">
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="edit-app-title"
                className="font-display text-lg font-bold text-white"
              >
                Sửa thông tin ứng dụng
              </h2>
              <p className="text-[11px] text-slate-400">
                Đổi tên, Package ID và danh mục hiển thị
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại sửa ứng dụng"
            className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="edit-app-name"
              className="block text-xs font-semibold text-slate-300"
            >
              Tên ứng dụng *
            </label>
            <input
              ref={nameInputRef}
              id="edit-app-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="edit-app-package"
              className="block text-xs font-semibold text-slate-300"
            >
              Package ID (Pack ID) *
            </label>
            <input
              id="edit-app-package"
              type="text"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              placeholder="com.htstore.app"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-cyan-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-app-category"
                className="block text-xs font-semibold text-slate-300"
              >
                Danh mục
              </label>
              <select
                id="edit-app-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as Exclude<AppCategoryId, 'all'>)
                }
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
              >
                {STORE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-app-version"
                className="block text-xs font-semibold text-slate-300"
              >
                Phiên bản
              </label>
              <input
                id="edit-app-version"
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-app-apk-url"
              className="block text-xs font-semibold text-slate-300"
            >
              URL tải APK ngoài (tùy chọn)
            </label>
            <input
              id="edit-app-apk-url"
              type="url"
              value={apkUrl}
              onChange={(e) => setApkUrl(e.target.value)}
              placeholder="https://cdn.example.com/app.apk"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2 font-mono-tabular text-xs text-cyan-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="edit-app-desc"
              className="block text-xs font-semibold text-slate-300"
            >
              Mô tả ngắn
            </label>
            <textarea
              id="edit-app-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-300 to-teal-300 px-4 py-2 text-xs font-bold text-[#051629] hover:from-cyan-200 hover:to-teal-200 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
