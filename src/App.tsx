import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, SearchX } from 'lucide-react';
import { AppCard } from './components/AppCard';
import { AppDetailModal } from './components/AppDetailModal';
import { EditAppModal } from './components/EditAppModal';
import { TopHeader } from './components/TopHeader';
import { SEED_APPS } from './data/seedApps';

const PcAdminView = lazy(() =>
  import('./components/PcAdminView').then((m) => ({ default: m.PcAdminView }))
);
const PcConnectModal = lazy(() =>
  import('./components/PcConnectModal').then((m) => ({ default: m.PcConnectModal }))
);
import type { AppCategoryId, AppItem, CatalogMeta } from './types/store';
import {
  getApkBlobFromCache,
  readLocalCatalog,
  writeLocalCatalog,
} from './utils/clientStorage';
import { reconcileCatalogSync } from './utils/persistenceLogic';
import { calculateNextDpadIndex, filterApps } from './utils/storeLogic';

interface ServerInfo {
  baseUrl: string;
  lanIps: string[];
  port: number;
}

const REUPLOAD_CHUNK_BYTES = 2 * 1024 * 1024;

async function reuploadCachedApk(app: AppItem): Promise<boolean> {
  const cached = await getApkBlobFromCache(app.id);
  if (!cached || !cached.blob) return false;

  const file = cached.blob;
  const totalChunks = Math.max(1, Math.ceil(file.size / REUPLOAD_CHUNK_BYTES));

  const initRes = await fetch('/api/upload/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: cached.fileName || `${app.packageName}.apk`,
      totalSize: file.size,
      totalChunks,
    }),
  });
  if (!initRes.ok) return false;
  const { uploadId } = (await initRes.json()) as { uploadId?: string };
  if (!uploadId) return false;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * REUPLOAD_CHUNK_BYTES;
    const end = Math.min(file.size, start + REUPLOAD_CHUNK_BYTES);
    const chunkRes = await fetch(
      `/api/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${i}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file.slice(start, end),
      }
    );
    if (!chunkRes.ok) return false;
  }

  const completeRes = await fetch('/api/upload/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uploadId,
      mode: 'update',
      appId: app.id,
      version: app.version,
      changelog: app.changelog,
      preserveFilename: app.apkFilename || '',
    }),
  });
  return completeRes.ok;
}

export default function App() {
  const initialMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'pc' ? 'pc' : 'tv';
  }, []);

  const initialLocalCatalog = useMemo(() => readLocalCatalog(), []);

  const [viewMode, setViewMode] = useState<'tv' | 'pc'>(initialMode);
  const [apps, setApps] = useState<AppItem[]>(() =>
    initialLocalCatalog?.hasUserData ? initialLocalCatalog.apps : SEED_APPS
  );
  const [serverInfo, setServerInfo] = useState<ServerInfo>({
    baseUrl: window.location.origin,
    lanIps: [],
    port: 3000,
  });
  const [isLoading, setIsLoading] = useState(!initialLocalCatalog?.hasUserData);

  // TV Filter & D-pad state
  const [activeCategory, setActiveCategory] = useState<AppCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedIndex, setFocusedIndex] = useState<number>(2);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isUpdatingAll, setIsUpdatingAll] = useState(false);

  // Modals & notifications
  const [detailApp, setDetailApp] = useState<AppItem | null>(null);
  const [editingApp, setEditingApp] = useState<AppItem | null>(null);
  const [pcConnectOpen, setPcConnectOpen] = useState(false);
  const [pcPreselectedAppId, setPcPreselectedAppId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const restoreInFlightRef = useRef(false);
  const appsRef = useRef<AppItem[]>(apps);
  appsRef.current = apps;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const syncMissingApks = useCallback(
    async (missingIds: string[], catalogApps: AppItem[]) => {
      if (!missingIds.length) return;
      let restoredAny = false;
      for (const appId of missingIds) {
        const target = catalogApps.find((item) => item.id === appId);
        if (!target) continue;
        try {
          const ok = await reuploadCachedApk(target);
          if (ok) restoredAny = true;
        } catch {
          // Ignore individual APK cache failures
        }
      }
      if (restoredAny) {
        const res = await fetch('/api/apps').catch(() => null);
        if (res && res.ok) {
          const refreshed = (await res.json()) as {
            apps: AppItem[];
            meta: CatalogMeta;
          };
          if (Array.isArray(refreshed.apps) && refreshed.meta) {
            setApps(refreshed.apps);
            writeLocalCatalog(refreshed.apps, refreshed.meta);
          }
        }
      }
    },
    []
  );

  const fetchCatalog = useCallback(async () => {
    const retryDelaysMs = [0, 600, 1400];
    let lastPayload: {
      apps: AppItem[];
      meta?: CatalogMeta;
      missingApkAppIds?: string[];
      serverInfo?: ServerInfo;
    } | null = null;

    try {
      for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
        if (retryDelaysMs[attempt] > 0) {
          await new Promise((r) => window.setTimeout(r, retryDelaysMs[attempt]));
        }
        try {
          const res = await fetch('/api/apps', { cache: 'no-store' });
          const contentType = res.headers.get('content-type') || '';
          if (!res.ok || !contentType.includes('application/json')) {
            continue;
          }
          lastPayload = (await res.json()) as {
            apps: AppItem[];
            meta?: CatalogMeta;
            missingApkAppIds?: string[];
            serverInfo?: ServerInfo;
          };
          break;
        } catch {
          // Retry silently on transient startup or network hiccups
        }
      }

      if (!lastPayload) {
        const localFallback = readLocalCatalog();
        if (localFallback?.apps) {
          setApps(localFallback.apps);
        }
        return;
      }

      const data = lastPayload;
      if (data.serverInfo) {
        setServerInfo(data.serverInfo);
      }

      const serverMeta: CatalogMeta = data.meta || {
        hasUserData: false,
        updatedAt: 0,
        revision: 0,
      };
      const serverApps = Array.isArray(data.apps) ? data.apps : SEED_APPS;
      const localSnapshot = readLocalCatalog();

      const decision = reconcileCatalogSync(
        { ...serverMeta, apps: serverApps },
        localSnapshot
      );

      if (
        decision === 'restore_local_to_server' &&
        localSnapshot &&
        !restoreInFlightRef.current
      ) {
        restoreInFlightRef.current = true;
        try {
          setApps(localSnapshot.apps);
          const restoreRes = await fetch('/api/catalog/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              apps: localSnapshot.apps,
              updatedAt: localSnapshot.updatedAt,
            }),
          });
          if (restoreRes.ok) {
            const restoredData = (await restoreRes.json()) as {
              restored: boolean;
              apps: AppItem[];
              meta: CatalogMeta;
              missingApkAppIds?: string[];
            };
            setApps(restoredData.apps);
            writeLocalCatalog(restoredData.apps, restoredData.meta);
            if (restoredData.missingApkAppIds?.length) {
              void syncMissingApks(restoredData.missingApkAppIds, restoredData.apps);
            }
            if (restoredData.restored) {
              showToast('Đã tự động khôi phục dữ liệu ứng dụng đã lưu.');
            }
          }
        } finally {
          restoreInFlightRef.current = false;
        }
        return;
      }

      setApps(serverApps);
      writeLocalCatalog(serverApps, serverMeta);

      if (data.missingApkAppIds?.length) {
        void syncMissingApks(data.missingApkAppIds, serverApps);
      }
    } finally {
      setIsLoading(false);
    }
  }, [showToast, syncMissingApks]);

  useEffect(() => {
    fetchCatalog();

    const evtSource = new EventSource('/api/events');
    evtSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'catalog_updated') {
          if (restoreInFlightRef.current) return;
          fetchCatalog();
          if (parsed.reason === 'apk_updated') {
            showToast('Phát hiện bản cập nhật APK mới từ máy tính!');
          } else if (parsed.reason === 'app_created') {
            showToast('Ứng dụng mới vừa được đẩy lên từ máy tính.');
          }
        }
      } catch {
        // Ignore keepalive/parse noise
      }
    };

    return () => {
      evtSource.close();
    };
  }, [fetchCatalog, showToast]);

  const filteredApps = useMemo(
    () => filterApps(apps, activeCategory, searchQuery),
    [apps, activeCategory, searchQuery]
  );

  const pendingUpdatesCount = useMemo(
    () => apps.filter((a) => a.hasUpdate).length,
    [apps]
  );

  useEffect(() => {
    if (filteredApps.length === 0) {
      setFocusedIndex(-1);
    } else if (focusedIndex < 0 || focusedIndex >= filteredApps.length) {
      setFocusedIndex(0);
    }
  }, [filteredApps.length, focusedIndex]);

  const handleDownloadApk = useCallback(
    async (app: AppItem) => {
      setDownloadingId(app.id);
      try {
        const link = document.createElement('a');
        link.href = `/api/apps/${app.id}/download`;
        link.download = `${app.packageName}-v${app.latestVersion || app.version}.apk`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        showToast(`Đang tải gói cài đặt ${app.name} (.apk)...`);
        window.setTimeout(() => {
          fetchCatalog();
        }, 500);
      } finally {
        window.setTimeout(() => {
          setDownloadingId((prev) => (prev === app.id ? null : prev));
        }, 900);
      }
    },
    [fetchCatalog, showToast]
  );

  const handleSaveAppEdit = useCallback(
    async (
      appId: string,
      updates: {
        name: string;
        packageName: string;
        category: Exclude<AppCategoryId, 'all'>;
        description: string;
        version: string;
        apkUrl?: string;
      }
    ) => {
      const res = await fetch(`/api/apps/${appId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = (await res.json().catch(() => ({}))) as {
        app?: AppItem;
        meta?: CatalogMeta;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể lưu thay đổi.');
      }
      if (data.app && data.meta) {
        const nextApps = appsRef.current.map((item) =>
          item.id === appId ? data.app! : item
        );
        setApps(nextApps);
        writeLocalCatalog(nextApps, data.meta);
      }
      await fetchCatalog();
      if (detailApp && detailApp.id === appId && data.app) {
        setDetailApp(data.app);
      }
      showToast(`Đã cập nhật "${updates.name}" (${updates.packageName}).`);
    },
    [detailApp, fetchCatalog, showToast]
  );

  const handleUpdateAll = useCallback(async () => {
    setIsUpdatingAll(true);
    try {
      const res = await fetch('/api/apps/update-all', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as {
          updatedCount: number;
          apps: AppItem[];
          meta?: CatalogMeta;
        };
        setApps(data.apps);
        if (data.meta) {
          writeLocalCatalog(data.apps, data.meta);
        }
        showToast(
          data.updatedCount > 0
            ? `Đã cập nhật xong ${data.updatedCount} ứng dụng lên phiên bản mới nhất.`
            : 'Tất cả ứng dụng trên HT Store đã ở phiên bản mới nhất.'
        );
      }
    } finally {
      setIsUpdatingAll(false);
    }
  }, [showToast]);

  // Android TV Remote D-Pad Keyboard Navigation
  useEffect(() => {
    if (viewMode !== 'tv' || detailApp || editingApp || pcConnectOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (
        e.key === 'ArrowRight' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp'
      ) {
        e.preventDefault();
        setFocusedIndex((prev) =>
          calculateNextDpadIndex(
            prev,
            e.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
            filteredApps.length,
            4
          )
        );
      } else if (e.key === 'Enter' && focusedIndex >= 0 && filteredApps[focusedIndex]) {
        const activeEl = document.activeElement;
        if (!activeEl || activeEl === document.body) {
          e.preventDefault();
          setDetailApp(filteredApps[focusedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode, detailApp, editingApp, pcConnectOpen, filteredApps, focusedIndex]);

  const switchMode = (mode: 'tv' | 'pc', appIdForPc?: string) => {
    setViewMode(mode);
    if (appIdForPc) setPcPreselectedAppId(appIdForPc);
    const url = new URL(window.location.href);
    if (mode === 'pc') {
      url.searchParams.set('mode', 'pc');
    } else {
      url.searchParams.delete('mode');
    }
    window.history.replaceState({}, '', url.toString());
  };

  if (viewMode === 'pc') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-[#060d24] text-sm text-cyan-200">
            Đang mở trình quản lý APK...
          </div>
        }
      >
        <PcAdminView
          apps={apps}
          initialSelectedAppId={pcPreselectedAppId}
          onBackToTv={() => switchMode('tv')}
          onCatalogRefresh={fetchCatalog}
          onDownloadApp={handleDownloadApk}
        />
      </Suspense>
    );
  }

  const pcAdminUrl = `${window.location.origin}/?mode=pc`;

  return (
    <div className="min-h-screen flex flex-col">
      <TopHeader
        activeCategory={activeCategory}
        onSelectCategory={(cat) => {
          setActiveCategory(cat);
          setFocusedIndex(0);
        }}
        pendingUpdatesCount={pendingUpdatesCount}
        isUpdatingAll={isUpdatingAll}
        onUpdateAll={handleUpdateAll}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-5 py-5">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-44 animate-pulse rounded-2xl border border-white/10 bg-[#0b1a40]/60"
              />
            ))}
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0b1a40]/60 py-16 text-center">
            <SearchX className="h-10 w-10 text-cyan-300 mb-3" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-white">
              Không tìm thấy ứng dụng phù hợp
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Thử từ khóa khác hoặc chọn lại danh mục Tất Cả.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-bold text-[#051629] hover:bg-cyan-300"
            >
              Hiển thị tất cả ứng dụng
            </button>
          </div>
        ) : (
          <div
            data-testid="tv-app-grid"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {filteredApps.map((app, index) => (
              <AppCard
                key={app.id}
                app={app}
                isFocused={index === focusedIndex}
                isDownloading={downloadingId === app.id}
                onFocus={() => setFocusedIndex(index)}
                onDownload={handleDownloadApk}
                onOpenDetail={setDetailApp}
                onEdit={setEditingApp}
              />
            ))}
          </div>
        )}
      </main>

      {/* Modals */}
      <AppDetailModal
        app={detailApp}
        onClose={() => setDetailApp(null)}
        onDownload={handleDownloadApk}
        onUpdateFromPc={(app) => {
          setDetailApp(null);
          switchMode('pc', app.id);
        }}
        onEdit={(app) => {
          setEditingApp(app);
        }}
      />

      <EditAppModal
        app={editingApp}
        onClose={() => setEditingApp(null)}
        onSave={handleSaveAppEdit}
      />

      {pcConnectOpen && (
        <Suspense fallback={null}>
          <PcConnectModal
            open={pcConnectOpen}
            pcAdminUrl={pcAdminUrl}
            lanIps={serverInfo.lanIps}
            port={serverInfo.port}
            onClose={() => setPcConnectOpen(false)}
            onSwitchToPcView={() => {
              setPcConnectOpen(false);
              switchMode('pc');
            }}
          />
        </Suspense>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-cyan-400/50 bg-[#0b193d]/95 px-4 py-3 text-xs font-semibold text-white shadow-xl backdrop-blur-md"
        >
          <CheckCircle2 className="h-4 w-4 text-cyan-300 shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
