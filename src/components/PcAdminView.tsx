import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileArchive,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import {
  STORE_CATEGORIES,
  type AppCategoryId,
  type AppItem,
} from '../types/store';
import {
  deleteApkBlobFromCache,
  saveApkBlobToCache,
} from '../utils/clientStorage';
import {
  formatFileSize,
  validateApkFilename,
  validateExternalApkUrl,
} from '../utils/storeLogic';
import { AppIcon } from './AppIcon';

interface PcAdminViewProps {
  apps: AppItem[];
  initialSelectedAppId?: string | null;
  onBackToTv: () => void;
  onCatalogRefresh: () => Promise<void>;
  onDownloadApp: (app: AppItem) => void;
}

type UploadTab = 'update' | 'create';

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks (safe under proxy limits)

export const PcAdminView: React.FC<PcAdminViewProps> = ({
  apps,
  initialSelectedAppId,
  onBackToTv,
  onCatalogRefresh,
  onDownloadApp,
}) => {
  const [uploadTab, setUploadTab] = useState<UploadTab>('update');
  const [selectedAppId, setSelectedAppId] = useState<string>(
    initialSelectedAppId || apps[0]?.id || ''
  );

  // Update APK state
  const [updateFile, setUpdateFile] = useState<File | null>(null);
  const [updateApkUrl, setUpdateApkUrl] = useState<string>('');
  const [updateVersion, setUpdateVersion] = useState<string>('');
  const [updateChangelog, setUpdateChangelog] = useState<string>('');

  // Create new app state
  const [newName, setNewName] = useState('');
  const [newPackage, setNewPackage] = useState('');
  const [newCategory, setNewCategory] = useState<Exclude<AppCategoryId, 'all'>>('utilities');
  const [newVersion, setNewVersion] = useState('1.0.0');
  const [newDescription, setNewDescription] = useState('');
  const [newChangelog, setNewChangelog] = useState('Phát hành phiên bản đầu tiên trên HT Store.');
  const [newApkUrl, setNewApkUrl] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);

  // Inline table rename & Pack ID edit state
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingRowName, setEditingRowName] = useState('');
  const [editingRowPackage, setEditingRowPackage] = useState('');
  const [editingFocusField, setEditingFocusField] = useState<'name' | 'package'>('name');
  const [isSavingRename, setIsSavingRename] = useState(false);

  // Upload progress & feedback
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Table search
  const [tableQuery, setTableQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedApp = useMemo(
    () => apps.find((a) => a.id === selectedAppId) || apps[0] || null,
    [apps, selectedAppId]
  );

  const filteredTableApps = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q) ||
        a.categoryLabel.toLowerCase().includes(q)
    );
  }, [apps, tableQuery]);

  const uploadedFromPcCount = useMemo(
    () => apps.filter((a) => a.hasUploadedApk).length,
    [apps]
  );

  const handleSelectFile = (file: File | null) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!file) return;
    const check = validateApkFilename(file.name);
    if (!check.valid) {
      setErrorMsg(check.error || 'Định dạng tệp không hợp lệ.');
      return;
    }
    if (uploadTab === 'update') {
      setUpdateFile(file);
    } else {
      setNewFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleSelectFile(file);
  };

  const uploadFileInChunks = async (
    file: File,
    completePayload: Record<string, string>
  ): Promise<{ ok: boolean; app?: AppItem; error?: string }> => {
    try {
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));

      const initRes = await fetch('/api/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          totalSize: file.size,
          totalChunks,
        }),
      });

      const initData = (await initRes.json().catch(() => ({}))) as {
        uploadId?: string;
        error?: string;
      };

      if (!initRes.ok || !initData.uploadId) {
        return {
          ok: false,
          error: initData.error || 'Không thể khởi tạo phiên tải tệp APK.',
        };
      }

      const uploadId = initData.uploadId;

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE_BYTES;
        const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
        const chunkBlob = file.slice(start, end);

        const chunkRes = await fetch(
          `/api/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${i}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunkBlob,
          }
        );

        if (!chunkRes.ok) {
          const errJson = (await chunkRes.json().catch(() => ({}))) as {
            error?: string;
          };
          return {
            ok: false,
            error:
              errJson.error ||
              `Tải phân mảnh ${i + 1}/${totalChunks} thất bại.`,
          };
        }

        setUploadProgress(Math.round(((i + 1) / totalChunks) * 95));
      }

      const completeRes = await fetch('/api/upload/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId,
          ...completePayload,
        }),
      });

      const completeData = (await completeRes.json().catch(() => ({}))) as {
        app?: AppItem;
        error?: string;
      };

      if (!completeRes.ok) {
        return {
          ok: false,
          error: completeData.error || 'Không thể hoàn tất lưu tệp APK.',
        };
      }

      if (completeData.app) {
        await saveApkBlobToCache({
          appId: completeData.app.id,
          apkFilename: completeData.app.apkFilename || file.name,
          fileName: file.name,
          sizeBytes: file.size,
          blob: file,
        });
      }

      setUploadProgress(100);
      return { ok: true, app: completeData.app };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Lỗi kết nối: ${err.message}`
            : 'Không thể kết nối đến máy chủ HT Store.',
      };
    }
  };

  const handleUpdateExistingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedApp) {
      setErrorMsg('Vui lòng chọn ứng dụng cần cập nhật.');
      return;
    }

    const trimmedUrl = updateApkUrl.trim();
    if (!updateFile && !trimmedUrl) {
      setErrorMsg('Vui lòng chọn tệp .apk hoặc nhập URL tải APK từ máy chủ ngoài.');
      return;
    }

    if (trimmedUrl && !updateFile) {
      const check = validateExternalApkUrl(trimmedUrl);
      if (!check.valid) {
        setErrorMsg(check.error || 'URL tải APK không hợp lệ.');
        return;
      }

      setIsUploading(true);
      setUploadProgress(50);
      try {
        const res = await fetch(`/api/apps/${selectedApp.id}/apk-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            apkUrl: check.normalized,
            version: updateVersion.trim(),
            changelog: updateChangelog.trim(),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setErrorMsg(data.error || 'Không thể cập nhật URL APK.');
          return;
        }
        setUploadProgress(100);
        setUpdateApkUrl('');
        setUpdateVersion('');
        setUpdateChangelog('');
        setSuccessMsg(
          `Đã gắn liên kết tải APK mới cho "${selectedApp.name}" và đồng bộ lên TV.`
        );
        await onCatalogRefresh();
      } catch {
        setErrorMsg('Không thể kết nối đến máy chủ HT Store.');
      } finally {
        setIsUploading(false);
      }
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    const result = await uploadFileInChunks(updateFile!, {
      mode: 'update',
      appId: selectedApp.id,
      version: updateVersion.trim(),
      changelog: updateChangelog.trim(),
    });

    setIsUploading(false);

    if (!result.ok) {
      setErrorMsg(result.error || 'Lỗi cập nhật APK.');
      return;
    }

    setUpdateFile(null);
    setUpdateApkUrl('');
    setUpdateVersion('');
    setUpdateChangelog('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setSuccessMsg(
      `Đã cập nhật APK mới cho "${selectedApp.name}" và đồng bộ lên Android TV.`
    );
    await onCatalogRefresh();
  };

  const handleCreateNewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!newName.trim() || !newPackage.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Tên ứng dụng và Package ID.');
      return;
    }

    const trimmedNewUrl = newApkUrl.trim();
    if (trimmedNewUrl) {
      const check = validateExternalApkUrl(trimmedNewUrl);
      if (!check.valid) {
        setErrorMsg(check.error || 'URL tải APK không hợp lệ.');
        return;
      }
    }

    setIsUploading(true);
    setUploadProgress(0);

    let result: { ok: boolean; error?: string };

    if (newFile) {
      result = await uploadFileInChunks(newFile, {
        mode: 'create',
        name: newName.trim(),
        packageName: newPackage.trim(),
        category: newCategory,
        version: newVersion.trim() || '1.0.0',
        description: newDescription.trim(),
        changelog: newChangelog.trim(),
      });
    } else {
      try {
        const res = await fetch('/api/apps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newName.trim(),
            packageName: newPackage.trim(),
            category: newCategory,
            version: newVersion.trim() || '1.0.0',
            description: newDescription.trim(),
            changelog: newChangelog.trim(),
            apkUrl: trimmedNewUrl || undefined,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        result = res.ok
          ? { ok: true }
          : { ok: false, error: data.error || 'Lỗi thêm ứng dụng mới.' };
      } catch {
        result = { ok: false, error: 'Không thể kết nối đến máy chủ HT Store.' };
      }
    }

    setIsUploading(false);

    if (!result.ok) {
      setErrorMsg(result.error || 'Lỗi thêm ứng dụng mới.');
      return;
    }

    const addedName = newName.trim();
    setNewName('');
    setNewPackage('');
    setNewDescription('');
    setNewApkUrl('');
    setNewVersion('1.0.0');
    setNewFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setSuccessMsg(`Đã thêm "${addedName}" vào kho HT Store và đồng bộ lên TV.`);
    await onCatalogRefresh();
  };

  const handleStartInlineEdit = (
    app: AppItem,
    focusField: 'name' | 'package' = 'name'
  ) => {
    setEditingRowId(app.id);
    setEditingRowName(app.name);
    setEditingRowPackage(app.packageName);
    setEditingFocusField(focusField);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveInlineEdit = async (app: AppItem) => {
    const trimmedName = editingRowName.trim();
    const trimmedPackage = editingRowPackage.trim();
    if (!trimmedName) {
      setErrorMsg('Tên ứng dụng không được để trống.');
      return;
    }
    if (!trimmedPackage) {
      setErrorMsg('Package ID không được để trống.');
      return;
    }
    setIsSavingRename(true);
    try {
      const res = await fetch(`/api/apps/${app.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          packageName: trimmedPackage,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error || 'Không thể lưu thay đổi ứng dụng.');
        return;
      }
      setEditingRowId(null);
      setSuccessMsg(
        `Đã cập nhật "${trimmedName}" (${trimmedPackage}) và đồng bộ lên TV.`
      );
      await onCatalogRefresh();
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleDeleteApp = async (app: AppItem) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await fetch(`/api/apps/${app.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorMsg(`Không thể xóa ứng dụng ${app.name}.`);
      return;
    }
    await deleteApkBlobFromCache(app.id);
    setSuccessMsg(`Đã xóa "${app.name}" khỏi HT Store.`);
    await onCatalogRefresh();
  };

  const activeFile = uploadTab === 'update' ? updateFile : newFile;

  return (
    <div className="min-h-screen bg-[#060d24] text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-white/10 bg-[#07112e]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/HT_STORE_5ba4a69a.webp"
              alt="HT Store Logo"
              className="h-10 w-10 rounded-xl object-cover shadow-md ring-1 ring-cyan-400/50"
            />
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                HT Store — Trình Quản Lý APK Máy Tính
              </h1>
              <p className="text-xs text-slate-400">
                Gắn URL tải APK trực tiếp hoặc đẩy file .apk từ máy tính lên Android TV
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToTv}
            className="flex items-center gap-2 rounded-lg border border-cyan-400/50 bg-cyan-400/15 px-4 py-2 text-xs font-bold text-cyan-200 transition-colors hover:bg-cyan-400/25"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <Tv className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại Giao diện TV</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {/* KPI Summary Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-6">
          <div className="rounded-xl border border-white/10 bg-[#0b193d] px-5 py-4">
            <span className="text-xs text-slate-400">Tổng ứng dụng trên Store</span>
            <p className="mt-1 font-mono-tabular text-2xl font-bold text-white">
              {apps.length}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0b193d] px-5 py-4">
            <span className="text-xs text-slate-400">Đã cập nhật từ PC / URL ngoài</span>
            <p className="mt-1 font-mono-tabular text-2xl font-bold text-cyan-300">
              {uploadedFromPcCount}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0b193d] px-5 py-4">
            <span className="text-xs text-slate-400">Phương thức cập nhật APK</span>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-emerald-400">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Hỗ trợ URL tải ngoài &amp; truyền phân mảnh</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[440px_1fr] items-start">
          {/* Left Panel: Upload / Update APK Form */}
          <section className="rounded-2xl border border-white/10 bg-[#0b193d] p-5">
            <div className="flex gap-1 rounded-xl bg-[#07112e] p-1 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setUploadTab('update');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                  uploadTab === 'update'
                    ? 'bg-cyan-400 text-[#051629]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Cập nhật APK có sẵn
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadTab('create');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                  uploadTab === 'create'
                    ? 'bg-cyan-400 text-[#051629]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thêm App Mới</span>
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}

            <form
              onSubmit={
                uploadTab === 'update'
                  ? handleUpdateExistingSubmit
                  : handleCreateNewSubmit
              }
              className="mt-5 space-y-4"
            >
              {uploadTab === 'update' ? (
                <>
                  <div>
                    <label
                      htmlFor="pc-select-app"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Chọn ứng dụng cần cập nhật
                    </label>
                    <select
                      id="pc-select-app"
                      value={selectedApp?.id || ''}
                      onChange={(e) => setSelectedAppId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      {apps.map((app) => (
                        <option key={app.id} value={app.id}>
                          {app.name} (v{app.version})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pc-update-version"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Phiên bản mới (tùy chọn)
                    </label>
                    <input
                      id="pc-update-version"
                      type="text"
                      value={updateVersion}
                      onChange={(e) => setUpdateVersion(e.target.value)}
                      placeholder={
                        selectedApp
                          ? `Ví dụ: ${selectedApp.latestVersion || selectedApp.version}`
                          : 'Ví dụ: 3.5.0'
                      }
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pc-update-apk-url"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      URL tải APK trực tiếp từ máy chủ ngoài
                    </label>
                    <input
                      id="pc-update-apk-url"
                      type="url"
                      value={updateApkUrl}
                      onChange={(e) => setUpdateApkUrl(e.target.value)}
                      placeholder="https://cdn.example.com/releases/app-tv.apk"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-cyan-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pc-update-changelog"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Ghi chú thay đổi
                    </label>
                    <textarea
                      id="pc-update-changelog"
                      rows={2}
                      value={updateChangelog}
                      onChange={(e) => setUpdateChangelog(e.target.value)}
                      placeholder="Sửa lỗi phát video 4K, tương thích Android TV 14..."
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="pc-new-name"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Tên ứng dụng *
                    </label>
                    <input
                      id="pc-new-name"
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ví dụ: HT Player Pro TV"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="pc-new-package"
                        className="block text-xs font-semibold text-slate-300"
                      >
                        Package ID *
                      </label>
                      <input
                        id="pc-new-package"
                        type="text"
                        value={newPackage}
                        onChange={(e) => setNewPackage(e.target.value)}
                        placeholder="com.htstore.player"
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="pc-new-version"
                        className="block text-xs font-semibold text-slate-300"
                      >
                        Phiên bản
                      </label>
                      <input
                        id="pc-new-version"
                        type="text"
                        value={newVersion}
                        onChange={(e) => setNewVersion(e.target.value)}
                        placeholder="1.0.0"
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pc-new-category"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Danh mục hiển thị trên TV
                    </label>
                    <select
                      id="pc-new-category"
                      value={newCategory}
                      onChange={(e) =>
                        setNewCategory(e.target.value as Exclude<AppCategoryId, 'all'>)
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
                      htmlFor="pc-new-apk-url"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      URL tải APK trực tiếp từ máy chủ ngoài (tùy chọn)
                    </label>
                    <input
                      id="pc-new-apk-url"
                      type="url"
                      value={newApkUrl}
                      onChange={(e) => setNewApkUrl(e.target.value)}
                      placeholder="https://cdn.example.com/releases/app-tv.apk"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2.5 font-mono-tabular text-xs text-cyan-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pc-new-desc"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Mô tả ngắn
                    </label>
                    <textarea
                      id="pc-new-desc"
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="Mô tả tính năng nổi bật trên Android TV..."
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#07112e] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </>
              )}

              {/* APK Dropzone */}
              <div>
                <span className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Hoặc tải tệp cài đặt (.apk / .apks / .xapk) (tùy chọn)
                </span>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                    isDragging
                      ? 'border-cyan-400 bg-cyan-400/10'
                      : 'border-white/15 bg-[#07112e]/80 hover:border-cyan-400/50'
                  }`}
                >
                  <FileArchive
                    className="h-8 w-8 text-cyan-300 mb-2"
                    aria-hidden="true"
                  />
                  {activeFile ? (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-white break-all">
                        {activeFile.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-cyan-300">
                        {formatFileSize(activeFile.size)}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-300">
                      Kéo thả tệp <code className="text-cyan-300">.apk</code> vào đây hoặc chọn từ máy tính
                    </p>
                  )}

                  <input
                    ref={fileInputRef}
                    id="apk-file-input"
                    type="file"
                    accept=".apk,.apks,.xapk,application/vnd.android.package-archive"
                    onChange={(e) =>
                      handleSelectFile(e.target.files?.[0] || null)
                    }
                    className="sr-only"
                  />
                  <label
                    htmlFor="apk-file-input"
                    className="mt-3 cursor-pointer rounded-lg border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    Chọn tệp .apk
                  </label>
                </div>
              </div>

              {isUploading && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono-tabular text-cyan-300">
                    <span>Đang đẩy APK lên HT Store...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isUploading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-300 to-teal-300 px-4 py-2.5 text-xs font-bold text-[#051629] hover:from-cyan-200 hover:to-teal-200 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>
                  {uploadTab === 'update'
                    ? 'Cập Nhật APK Lên Store'
                    : 'Thêm Ứng Dụng Vào HT Store'}
                </span>
              </button>
            </form>
          </section>

          {/* Right Panel: Installed Catalog Table */}
          <section className="rounded-2xl border border-white/10 bg-[#0b193d] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-base font-bold text-white">
                Danh sách gói APK hiện có ({filteredTableApps.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={tableQuery}
                  onChange={(e) => setTableQuery(e.target.value)}
                  placeholder="Lọc tên hoặc Package ID..."
                  aria-label="Lọc danh sách ứng dụng"
                  className="w-full rounded-lg border border-white/15 bg-[#07112e] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-2.5 pr-3 font-semibold">Ứng dụng</th>
                    <th className="py-2.5 px-3 font-semibold">Phiên bản</th>
                    <th className="py-2.5 px-3 font-semibold">Dung lượng</th>
                    <th className="py-2.5 px-3 font-semibold">Nguồn APK</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredTableApps.map((app) => {
                    const isEditingRow = editingRowId === app.id;
                    return (
                      <tr
                        key={app.id}
                        className="transition-colors hover:bg-white/[0.03]"
                      >
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-3">
                            <AppIcon variant={app.iconVariant} size="sm" />
                            <div className="min-w-0">
                              {isEditingRow ? (
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={editingRowName}
                                      onChange={(e) =>
                                        setEditingRowName(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleSaveInlineEdit(app);
                                        } else if (e.key === 'Escape') {
                                          setEditingRowId(null);
                                        }
                                      }}
                                      aria-label={`Tên mới cho ${app.name}`}
                                      placeholder="Tên ứng dụng"
                                      autoFocus={editingFocusField === 'name'}
                                      className="w-48 rounded-lg border border-cyan-400 bg-[#07112e] px-2.5 py-1 text-xs font-semibold text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={isSavingRename}
                                      onClick={() => handleSaveInlineEdit(app)}
                                      aria-label="Lưu thay đổi"
                                      className="rounded-md bg-emerald-500/20 p-1 text-emerald-300 hover:bg-emerald-500/30"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingRowId(null)}
                                      aria-label="Hủy chỉnh sửa"
                                      className="rounded-md bg-white/10 p-1 text-slate-300 hover:bg-white/20"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                  <input
                                    type="text"
                                    value={editingRowPackage}
                                    onChange={(e) =>
                                      setEditingRowPackage(e.target.value)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveInlineEdit(app);
                                      } else if (e.key === 'Escape') {
                                        setEditingRowId(null);
                                      }
                                    }}
                                    aria-label={`Pack ID mới cho ${app.name}`}
                                    placeholder="com.htstore.app"
                                    autoFocus={editingFocusField === 'package'}
                                    className="w-48 rounded-lg border border-cyan-400/70 bg-[#07112e] px-2.5 py-1 font-mono-tabular text-[11px] text-cyan-200 focus:outline-none"
                                  />
                                </div>
                              ) : (
                                <>
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-semibold text-white truncate max-w-[180px]">
                                      {app.name}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStartInlineEdit(app, 'name')
                                      }
                                      aria-label={`Đổi tên ${app.name}`}
                                      title="Đổi tên ứng dụng"
                                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-cyan-300"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <p className="font-mono-tabular text-[11px] text-slate-400 truncate max-w-[180px]">
                                      {app.packageName}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStartInlineEdit(app, 'package')
                                      }
                                      aria-label={`Sửa Pack ID ${app.name}`}
                                      title="Sửa Pack ID"
                                      className="rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-cyan-300"
                                    >
                                      <Pencil className="h-2.5 w-2.5" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono-tabular text-slate-200 whitespace-nowrap">
                          v{app.version}
                        </td>
                        <td className="py-3 px-3 font-mono-tabular text-slate-300 whitespace-nowrap">
                          {app.sizeLabel}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {app.apkUrl ? (
                            <span
                              title={app.apkUrl}
                              className="inline-flex items-center gap-1 text-cyan-300 font-medium"
                            >
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              <span>URL ngoài ({app.updatedDate})</span>
                            </span>
                          ) : app.hasUploadedApk ? (
                            <span className="text-cyan-300 font-medium">
                              APK từ PC ({app.updatedDate})
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              Kho mặc định ({app.updatedDate})
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadTab('update');
                                setSelectedAppId(app.id);
                                setUpdateVersion('');
                              }}
                              className="rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20 whitespace-nowrap"
                            >
                              Đẩy APK mới
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadApp(app)}
                              aria-label={`Tải APK ${app.name}`}
                              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/15 hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteApp(app)}
                              aria-label={`Xóa ${app.name}`}
                              className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
