import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  Compass,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import snapshotData from './generated/snapshot.json';
import type {
  AssetModuleId,
  DocPage,
  MajorInfo,
  OfflineStorageSummary,
  ReaderSettings,
  ReadingHistoryItem,
  RepoSnapshot,
  SyncConfig,
  SyncState,
  ThemeMode,
} from './types/content';
import {
  clearSyncedOverlay,
  loadBookmarks,
  loadReaderSettings,
  loadReadingHistory,
  loadSyncConfig,
  loadSyncedOverlay,
  loadSyncState,
  saveBookmarks,
  saveReaderSettings,
  saveReadingHistory,
  saveSyncConfig,
} from './services/storage';
import { syncRepository, syncSingleDoc } from './services/syncService';
import {
  clearOfflineAssets,
  downloadAssetBatch,
  downloadAssetToLocal,
  exportOrShareAsset,
  formatBytes,
  getOfflineStorageSummary,
  readLocalAssetObjectUrl,
} from './services/resourceService';
import { CourseCatalog } from './components/CourseCatalog';
import { ChannelDirectory } from './components/ChannelDirectory';
import { DocReader } from './components/DocReader';
import { LibraryView } from './components/LibraryView';
import { SearchModal } from './components/SearchModal';
import { ReaderSettingsModal } from './components/ReaderSettingsModal';
import { SyncModal } from './components/SyncModal';

const BUNDLED_SNAPSHOT = snapshotData as RepoSnapshot;

type ActiveView =
  | { type: 'courses' }
  | { type: 'channels'; channel: string | null }
  | { type: 'library' }
  | { type: 'doc'; path: string };

const SIDEBAR_CHANNELS = [
  '新生专区',
  '学院汇总',
  '本科生课程',
  '竞赛指南',
  '升学与就业',
  '校园生活',
  '书籍资料',
  '课外拓展',
  '关于与指南',
];

const EMPTY_STORAGE: OfflineStorageSummary = {
  totalBytes: 0,
  fileCount: 0,
  paths: [],
  storageDir: '应用数据目录',
};

const THEME_CYCLE: ThemeMode[] = ['system', 'paper', 'ink', 'light'];

export function App() {
  const [documents, setDocuments] = useState<DocPage[]>(BUNDLED_SNAPSHOT.documents);
  const [majors, setMajors] = useState<Record<string, MajorInfo>>(BUNDLED_SNAPSHOT.majors);
  const [view, setView] = useState<ActiveView>({ type: 'courses' });
  const [previousView, setPreviousView] = useState<ActiveView>({ type: 'courses' });
  const [pendingHash, setPendingHash] = useState<string | null>(null);

  const [settings, setSettings] = useState<ReaderSettings>(loadReaderSettings);
  const [bookmarks, setBookmarks] = useState<string[]>(loadBookmarks);
  const [history, setHistory] = useState<ReadingHistoryItem[]>(loadReadingHistory);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>(loadSyncConfig);
  const [syncState, setSyncState] = useState<SyncState>(loadSyncState);
  const [storageSummary, setStorageSummary] = useState<OfflineStorageSummary>(EMPTY_STORAGE);
  const [localAssetUrls, setLocalAssetUrls] = useState<Map<string, string>>(new Map());

  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [refreshingPath, setRefreshingPath] = useState<string | null>(null);
  const [downloadingAsset, setDownloadingAsset] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [syncProgress, setSyncProgress] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [readProgress, setReadProgress] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const cachedAssetPaths = useMemo(() => new Set(storageSummary.paths), [storageSummary.paths]);
  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const documentsByPath = useMemo(() => {
    const map = new Map<string, DocPage>();
    for (const d of documents) map.set(d.path, d);
    return map;
  }, [documents]);

  const courses = useMemo(
    () => documents.filter((d) => d.isCourse).sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN')),
    [documents]
  );

  const channelCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of documents) {
      if (d.isCourse) continue;
      map.set(d.channel, (map.get(d.channel) || 0) + 1);
    }
    return map;
  }, [documents]);

  const refreshStorageSummary = useCallback(async () => {
    try {
      const summary = await getOfflineStorageSummary();
      setStorageSummary(summary);
    } catch {
      // keep existing summary
    }
  }, []);

  // Apply reader typography & theme tokens (including live prefers-color-scheme listener)
  useEffect(() => {
    const root = document.documentElement;
    const media = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

    const applyTheme = () => {
      const resolved =
        settings.theme === 'system'
          ? media?.matches
            ? 'ink'
            : 'paper'
          : settings.theme;
      root.setAttribute('data-theme', resolved);
    };

    applyTheme();
    root.style.setProperty(
      '--reader-font',
      settings.fontFamily === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)'
    );
    root.style.setProperty('--reader-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--reader-line-height', String(settings.lineHeight));
    const widthMap = { narrow: '640px', standard: '740px', wide: '880px' };
    root.style.setProperty('--reader-max-width', widthMap[settings.contentWidth]);
    saveReaderSettings(settings);

    if (settings.theme === 'system' && media) {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
  }, [settings]);

  // Hydrate cached remote docs & offline asset summary on mount
  useEffect(() => {
    let active = true;
    loadSyncedOverlay().then(({ docs, majors: cachedMajors }) => {
      if (!active) return;
      if (docs.length > 0) {
        const merged = new Map<string, DocPage>();
        for (const d of BUNDLED_SNAPSHOT.documents) merged.set(d.path, d);
        for (const d of docs) merged.set(d.path, d);
        setDocuments(Array.from(merged.values()));
      }
      if (cachedMajors) setMajors(cachedMajors);
    });
    refreshStorageSummary();
    return () => {
      active = false;
    };
  }, [refreshStorageSummary]);

  // Hydrate local object URLs for cached images when in offline-first mode
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];

    async function hydrateImages() {
      if (syncConfig.resourceMode !== 'offline-first' || storageSummary.paths.length === 0) {
        setLocalAssetUrls(new Map());
        return;
      }
      const next = new Map<string, string>();
      const imagePaths = storageSummary.paths.filter((p) => /\.(png|jpe?g|gif|webp|svg)$/i.test(p));
      for (const rel of imagePaths) {
        const url = await readLocalAssetObjectUrl(rel);
        if (url) {
          created.push(url);
          next.set(rel, url);
        }
      }
      if (!cancelled) {
        setLocalAssetUrls(next);
      } else {
        created.forEach((u) => URL.revokeObjectURL(u));
      }
    }

    hydrateImages();
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [syncConfig.resourceMode, storageSummary.paths]);

  // Track reading scroll progress
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || view.type !== 'doc') {
      setReadProgress(0);
      return;
    }
    const updateProgress = () => {
      const maxScroll = el.scrollHeight - el.clientHeight;
      setReadProgress(maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0);
    };
    updateProgress();
    el.addEventListener('scroll', updateProgress, { passive: true });
    return () => el.removeEventListener('scroll', updateProgress);
  }, [view]);

  // Initialize root history state & handle Android/browser back gesture (popstate)
  const [swipeProgress, setSwipeProgress] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  const navigateView = useCallback((nextView: ActiveView) => {
    setView((current) => {
      if (current.type !== 'doc' && nextView.type === 'doc') {
        setPreviousView(current);
      }
      return nextView;
    });
    window.history.pushState({ nbuView: nextView, nbuModal: null }, '');
  }, []);

  const openModalWithHistory = useCallback(
    (modal: 'search' | 'settings' | 'sync') => {
      setSearchOpen(modal === 'search');
      setSettingsOpen(modal === 'settings');
      setSyncOpen(modal === 'sync');
      window.history.pushState({ nbuView: view, nbuModal: modal }, '');
    },
    [view]
  );

  const closeModalWithHistory = useCallback(() => {
    if (window.history.state && window.history.state.nbuModal) {
      window.history.back();
    } else {
      setSearchOpen(false);
      setSettingsOpen(false);
      setSyncOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!window.history.state || !window.history.state.nbuView) {
      window.history.replaceState({ nbuView: { type: 'courses' }, nbuModal: null }, '');
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { nbuView?: ActiveView; nbuModal?: string | null } | null;
      const modal = state?.nbuModal ?? null;
      setSearchOpen(modal === 'search');
      setSettingsOpen(modal === 'settings');
      setSyncOpen(modal === 'sync');
      if (state?.nbuView) {
        setView(state.nbuView);
      } else {
        setView({ type: 'courses' });
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (searchOpen) {
          closeModalWithHistory();
        } else {
          openModalWithHistory('search');
        }
      } else if (e.key === 'Escape') {
        if (searchOpen || settingsOpen || syncOpen) {
          closeModalWithHistory();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeModalWithHistory, openModalWithHistory, searchOpen, settingsOpen, syncOpen]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const canGoBack = view.type !== 'courses' || searchOpen || settingsOpen || syncOpen;
      if (canGoBack && touch.clientX <= 30) {
        swipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
      } else {
        swipeStartRef.current = null;
      }
    },
    [searchOpen, settingsOpen, syncOpen, view.type]
  );

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    if (!start?.active || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = Math.abs(e.touches[0].clientY - start.y);
    if (dy > 48 && dx < dy) {
      swipeStartRef.current = null;
      setSwipeProgress(0);
      return;
    }
    if (dx > 8) {
      setSwipeProgress(Math.min(1, dx / 84));
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (start?.active && swipeProgress >= 0.72) {
      window.history.back();
    }
    setSwipeProgress(0);
  }, [swipeProgress]);

  const openDoc = useCallback(
    (rawPath: string, hash?: string) => {
      const normalized = rawPath.replace(/^\/+/, '');
      const target =
        documentsByPath.get(normalized) ||
        documentsByPath.get(`${normalized}/index.md`) ||
        documentsByPath.get(`${normalized}.md`);
      if (!target) return;

      navigateView({ type: 'doc', path: target.path });
      setPendingHash(hash || null);
      scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });

      setHistory((prev) => {
        const next: ReadingHistoryItem[] = [
          {
            path: target.path,
            title: target.title,
            channel: target.channel,
            visitedAt: new Date().toISOString(),
          },
          ...prev.filter((item) => item.path !== target.path),
        ];
        saveReadingHistory(next);
        return next;
      });
    },
    [documentsByPath, navigateView]
  );

  const toggleBookmark = useCallback((path: string) => {
    setBookmarks((prev) => {
      const next = prev.includes(path) ? prev.filter((p) => p !== path) : [path, ...prev];
      saveBookmarks(next);
      return next;
    });
  }, []);

  const cycleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextMode = THEME_CYCLE[(THEME_CYCLE.indexOf(prev.theme) + 1) % THEME_CYCLE.length];
      const labels: Record<ThemeMode, string> = {
        system: '跟随系统深浅色',
        paper: '宣纸护眼',
        ink: '墨夜深色',
        light: '素白明亮',
      };
      showToast(`主题已切换：${labels[nextMode]}`);
      return { ...prev, theme: nextMode };
    });
  }, [showToast]);

  const handleSaveSyncConfig = useCallback((next: SyncConfig) => {
    setSyncConfig(next);
    saveSyncConfig(next);
  }, []);

  const handleSyncDocs = useCallback(async (config: SyncConfig) => {
    setIsBusy(true);
    setSyncError(null);
    setProgressPercent(5);
    setSyncProgress('正在连接原仓库获取文档目录…');
    try {
      const fallbackPaths = BUNDLED_SNAPSHOT.documents.map((d) => d.path);
      const { docs, majors: nextMajors } = await syncRepository(
        config,
        fallbackPaths,
        (done, total, current) => {
          setProgressPercent(Math.round((done / Math.max(1, total)) * 100));
          setSyncProgress(`正在同步正文 (${done}/${total})：${current}`);
        }
      );
      setDocuments((prev) => {
        const merged = new Map<string, DocPage>();
        for (const d of prev) merged.set(d.path, d);
        for (const d of docs) merged.set(d.path, d);
        return Array.from(merged.values());
      });
      if (nextMajors) setMajors(nextMajors);
      setSyncState(loadSyncState());
      setProgressPercent(100);
      setSyncProgress(`正文同步完成，共更新 ${docs.length} 篇文档。`);
      showToast(`已同步 ${docs.length} 篇原仓库文档`);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '同步失败，请检查网络或更换镜像源。');
      setSyncProgress('');
    } finally {
      setIsBusy(false);
    }
  }, [showToast]);

  const handleDownloadModule = useCallback(
    async (config: SyncConfig, moduleId: AssetModuleId) => {
      const targets = BUNDLED_SNAPSHOT.assets.filter((a) => a.module === moduleId);
      if (targets.length === 0) return;
      setIsBusy(true);
      setSyncError(null);
      setProgressPercent(5);
      setSyncProgress(`准备下载模块资源（共 ${targets.length} 个文件）…`);
      try {
        const { succeeded, totalBytes } = await downloadAssetBatch(
          config,
          targets,
          (done, total, current) => {
            setProgressPercent(Math.round((done / Math.max(1, total)) * 100));
            setSyncProgress(`正在下载 (${done}/${total})：${current}`);
          }
        );
        await refreshStorageSummary();
        setProgressPercent(100);
        setSyncProgress(`模块下载完成：${succeeded}/${targets.length} 个文件（${formatBytes(totalBytes)}）。`);
        showToast(`已下载 ${succeeded} 个离线资源`);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : '模块下载失败');
      } finally {
        setIsBusy(false);
      }
    },
    [refreshStorageSummary, showToast]
  );

  const handleDownloadAll = useCallback(
    async (config: SyncConfig) => {
      await handleSyncDocs(config);
      setIsBusy(true);
      setSyncError(null);
      setProgressPercent(5);
      const targets = BUNDLED_SNAPSHOT.assets;
      try {
        const { succeeded, totalBytes } = await downloadAssetBatch(
          config,
          targets,
          (done, total, current) => {
            setProgressPercent(Math.round((done / Math.max(1, total)) * 100));
            setSyncProgress(`正在下载全部资源 (${done}/${total})：${current}`);
          }
        );
        await refreshStorageSummary();
        const nextCfg: SyncConfig = { ...config, resourceMode: 'offline-first' };
        setSyncConfig(nextCfg);
        saveSyncConfig(nextCfg);
        setProgressPercent(100);
        setSyncProgress(`全部离线包已就绪：${succeeded}/${targets.length} 个资源（${formatBytes(totalBytes)}）。`);
        showToast('全站正文与离线资源已全部下载');
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : '全量下载失败');
      } finally {
        setIsBusy(false);
      }
    },
    [handleSyncDocs, refreshStorageSummary, showToast]
  );

  const handleClearModule = useCallback(
    async (moduleId: AssetModuleId) => {
      const paths = BUNDLED_SNAPSHOT.assets.filter((a) => a.module === moduleId).map((a) => a.path);
      await clearOfflineAssets(paths);
      await refreshStorageSummary();
      showToast('已清理该模块本地缓存');
    },
    [refreshStorageSummary, showToast]
  );

  const handleClearAllCache = useCallback(async () => {
    await clearSyncedOverlay();
    await clearOfflineAssets();
    setDocuments(BUNDLED_SNAPSHOT.documents);
    setMajors(BUNDLED_SNAPSHOT.majors);
    setSyncState(loadSyncState());
    await refreshStorageSummary();
    setSyncProgress('已清空全部本地离线缓存与正文覆盖。');
    setProgressPercent(0);
    setSyncError(null);
    showToast('本地离线缓存已清空');
  }, [refreshStorageSummary, showToast]);

  const handleRefreshSingleDoc = useCallback(
    async (path: string) => {
      setRefreshingPath(path);
      try {
        const updated = await syncSingleDoc(syncConfig, path);
        setDocuments((prev) => prev.map((d) => (d.path === path ? updated : d)));
        showToast(`已从原仓库刷新：${updated.title}`);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : '单页刷新失败');
        setSyncOpen(true);
      } finally {
        setRefreshingPath(null);
      }
    },
    [syncConfig, showToast]
  );

  const handleDownloadSingleAsset = useCallback(
    async (relativePath: string) => {
      setDownloadingAsset(relativePath);
      try {
        const size = await downloadAssetToLocal(syncConfig, relativePath);
        await refreshStorageSummary();
        showToast(`已离线保存（${formatBytes(size)}）`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '资源下载失败');
      } finally {
        setDownloadingAsset(null);
      }
    },
    [refreshStorageSummary, showToast, syncConfig]
  );

  const handleExportAsset = useCallback(
    async (relativePath: string, label: string) => {
      setDownloadingAsset(relativePath);
      try {
        const message = await exportOrShareAsset(syncConfig, relativePath, label);
        await refreshStorageSummary();
        showToast(message);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导出或分享失败');
      } finally {
        setDownloadingAsset(null);
      }
    },
    [refreshStorageSummary, showToast, syncConfig]
  );

  const activeDoc = view.type === 'doc' ? documentsByPath.get(view.path) || null : null;
  const viewKey =
    view.type === 'doc'
      ? `doc:${view.path}`
      : view.type === 'channels'
        ? `ch:${view.channel || 'all'}`
        : view.type;

  const ThemeIcon =
    settings.theme === 'system' ? Monitor : settings.theme === 'ink' ? Moon : Sun;
  const themeShortLabel =
    settings.theme === 'system'
      ? '跟随系统'
      : settings.theme === 'ink'
        ? '墨夜'
        : settings.theme === 'light'
          ? '素白'
          : '宣纸';

  return (
    <div className={`app-shell${settings.focusMode ? ' is-focus' : ''}`}>
      {!settings.focusMode && (
        <aside className="sidebar" aria-label="主导航">
          <div className="brand">
            <div className="brand-mark">宁</div>
            <div>
              <div className="brand-title">宁大课程攻略</div>
              <div className="brand-sub">NBU ICICLES · READER</div>
            </div>
          </div>

          <button
            type="button"
            className="search-trigger"
            onClick={() => openModalWithHistory('search')}
          >
            <span className="search-trigger-left">
              <Search size={14} />
              <span>全文检索…</span>
            </span>
            <span className="kbd-hint">⌘K</span>
          </button>

          <div className="nav-section-label">核心视图</div>
          <nav className="nav-list">
            <button
              type="button"
              className={`nav-item${view.type === 'courses' ? ' is-active' : ''}`}
              onClick={() => navigateView({ type: 'courses' })}
            >
              <span className="nav-item-left">
                <BookOpen size={15} />
                <span className="nav-item-label">课程攻略库</span>
              </span>
              <span className="nav-count">{courses.length}</span>
            </button>

            <button
              type="button"
              className={`nav-item${view.type === 'channels' && view.channel === null ? ' is-active' : ''}`}
              onClick={() => navigateView({ type: 'channels', channel: null })}
            >
              <span className="nav-item-left">
                <Compass size={15} />
                <span className="nav-item-label">全部专栏文档</span>
              </span>
              <span className="nav-count">{documents.length - courses.length}</span>
            </button>

            <button
              type="button"
              className={`nav-item${view.type === 'library' ? ' is-active' : ''}`}
              onClick={() => navigateView({ type: 'library' })}
            >
              <span className="nav-item-left">
                <BookMarked size={15} />
                <span className="nav-item-label">收藏与阅读记录</span>
              </span>
              <span className="nav-count">{bookmarks.length}</span>
            </button>
          </nav>

          <div className="nav-section-label">专栏频道</div>
          <nav className="nav-list">
            {SIDEBAR_CHANNELS.map((ch) => {
              const count = channelCounts.get(ch) || 0;
              if (count === 0) return null;
              const active = view.type === 'channels' && view.channel === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  className={`nav-item${active ? ' is-active' : ''}`}
                  onClick={() => navigateView({ type: 'channels', channel: ch })}
                >
                  <span className="nav-item-left">
                    <span className="nav-item-label">{ch}</span>
                  </span>
                  <span className="nav-count">{count}</span>
                </button>
              );
            })}
          </nav>

          <div className="sidebar-footer">
            <button
              type="button"
              className="sync-status-pill"
              onClick={() => openModalWithHistory('sync')}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <RefreshCw size={13} className={isBusy ? 'spin' : ''} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {syncConfig.resourceMode === 'offline-first'
                    ? `离线优先 · ${formatBytes(storageSummary.totalBytes)}`
                    : '原仓库直连 · 离线管理'}
                </span>
              </span>
              <Sparkles size={12} color="var(--accent)" />
            </button>
          </div>
        </aside>
      )}

      <main
        className="main-area"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <header className="topbar">
          <div className="topbar-left">
            {view.type === 'doc' && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  if (window.history.length > 1) {
                    window.history.back();
                  } else {
                    setView(previousView);
                  }
                }}
                title="返回列表"
              >
                <ArrowLeft size={14} />
                <span className="hide-mobile">返回</span>
              </button>
            )}
            <div className="breadcrumb">
              {view.type === 'courses' && <span className="breadcrumb-current">课程攻略库</span>}
              {view.type === 'channels' && (
                <span className="breadcrumb-current">{view.channel || '全部专栏文档'}</span>
              )}
              {view.type === 'library' && <span className="breadcrumb-current">收藏与阅读记录</span>}
              {view.type === 'doc' && activeDoc && (
                <>
                  <span className="hide-mobile">{activeDoc.channel}</span>
                  <span className="hide-mobile">/</span>
                  <span className="breadcrumb-current">{activeDoc.title}</span>
                </>
              )}
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={cycleTheme}
              title={`切换主题（当前：${themeShortLabel}）`}
            >
              <ThemeIcon size={14} />
              <span className="hide-mobile">{themeShortLabel}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => openModalWithHistory('search')}
              title="全文检索"
            >
              <Search size={14} />
              <span className="hide-mobile">搜索</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => openModalWithHistory('settings')}
              title="阅读排版与主题"
            >
              <SlidersHorizontal size={14} />
              <span className="hide-mobile">排版</span>
            </button>
            <button
              type="button"
              className={`icon-btn hide-mobile${settings.focusMode ? ' is-active' : ''}`}
              onClick={() => setSettings((s) => ({ ...s, focusMode: !s.focusMode }))}
              title={settings.focusMode ? '退出专注阅读' : '专注阅读模式'}
            >
              {settings.focusMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span>{settings.focusMode ? '退出专注' : '专注'}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => openModalWithHistory('sync')}
              title="原仓库同步与离线资源"
            >
              <RefreshCw size={14} className={isBusy ? 'spin' : ''} />
              <span className="hide-mobile">资源</span>
            </button>
          </div>
        </header>

        {view.type === 'doc' && (
          <div className="reading-progress-track" aria-hidden="true">
            <div
              className="reading-progress-fill"
              style={{ transform: `scaleX(${readProgress})` }}
            />
          </div>
        )}

        <div ref={scrollRef} className="workspace-scroll">
          <div key={viewKey} className="view-stage">
            {view.type === 'courses' && (
              <CourseCatalog
                courses={courses}
                majors={majors}
                bookmarks={bookmarkSet}
                onOpenDoc={(path) => openDoc(path)}
              />
            )}

            {view.type === 'channels' && (
              <ChannelDirectory
                documents={documents}
                selectedChannel={view.channel}
                onOpenDoc={(path) => openDoc(path)}
              />
            )}

            {view.type === 'library' && (
              <LibraryView
                documentsByPath={documentsByPath}
                bookmarks={bookmarks}
                history={history}
                onOpenDoc={(path) => openDoc(path)}
                onClearHistory={() => {
                  setHistory([]);
                  saveReadingHistory([]);
                }}
              />
            )}

            {view.type === 'doc' && activeDoc && (
              <DocReader
                doc={activeDoc}
                majors={majors}
                localAssetUrls={localAssetUrls}
                cachedAssetPaths={cachedAssetPaths}
                syncConfig={syncConfig}
                isBookmarked={bookmarkSet.has(activeDoc.path)}
                isRefreshing={refreshingPath === activeDoc.path}
                downloadingAsset={downloadingAsset}
                onToggleBookmark={toggleBookmark}
                onRefreshDoc={handleRefreshSingleDoc}
                onDownloadAsset={handleDownloadSingleAsset}
                onExportAsset={handleExportAsset}
                onOpenDoc={openDoc}
                pendingHash={pendingHash}
                onClearHash={() => setPendingHash(null)}
              />
            )}
          </div>
        </div>
      </main>

      {/* Mobile / Android Bottom Navigation */}
      <nav className="mobile-nav" aria-label="移动端导航">
        <button
          type="button"
          className={`mobile-nav-btn${view.type === 'courses' ? ' is-active' : ''}`}
          onClick={() => navigateView({ type: 'courses' })}
        >
          <BookOpen size={18} />
          <span>课程</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn${view.type === 'channels' ? ' is-active' : ''}`}
          onClick={() => navigateView({ type: 'channels', channel: null })}
        >
          <Compass size={18} />
          <span>专栏</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          onClick={() => openModalWithHistory('search')}
        >
          <Search size={18} />
          <span>搜索</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn${view.type === 'library' ? ' is-active' : ''}`}
          onClick={() => navigateView({ type: 'library' })}
        >
          <BookMarked size={18} />
          <span>书架</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          onClick={() => openModalWithHistory('sync')}
        >
          <RefreshCw size={18} />
          <span>资源</span>
        </button>
      </nav>

      {swipeProgress > 0.05 && (
        <div
          className="swipe-back-indicator"
          style={{
            opacity: Math.min(1, swipeProgress * 1.4),
            transform: `translate(${swipeProgress * 22}px, -50%) scale(${0.85 + swipeProgress * 0.2})`,
          }}
          aria-hidden="true"
        >
          <ArrowLeft size={16} />
        </div>
      )}

      <SearchModal
        open={searchOpen}
        documents={documents}
        onClose={closeModalWithHistory}
        onOpenDoc={(path) => openDoc(path)}
      />

      <ReaderSettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={closeModalWithHistory}
      />

      <SyncModal
        open={syncOpen}
        config={syncConfig}
        syncState={syncState}
        assets={BUNDLED_SNAPSHOT.assets}
        storageSummary={storageSummary}
        isBusy={isBusy}
        progressPercent={progressPercent}
        progressText={syncProgress}
        errorMessage={syncError}
        onSaveConfig={handleSaveSyncConfig}
        onSyncDocs={handleSyncDocs}
        onDownloadModule={handleDownloadModule}
        onDownloadAll={handleDownloadAll}
        onClearModule={handleClearModule}
        onClearAllCache={handleClearAllCache}
        onClose={closeModalWithHistory}
      />

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
