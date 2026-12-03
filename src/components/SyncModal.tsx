import { useEffect, useMemo, useState } from 'react';
import { CloudDownload, HardDrive, RefreshCw, Trash2, X } from 'lucide-react';
import type {
  AssetManifestItem,
  AssetModuleId,
  OfflineStorageSummary,
  SyncConfig,
  SyncState,
} from '../types/content';
import { DEFAULT_SYNC_CONFIG } from '../services/storage';
import { formatBytes } from '../services/resourceService';

interface SyncModalProps {
  open: boolean;
  config: SyncConfig;
  syncState: SyncState;
  assets: AssetManifestItem[];
  storageSummary: OfflineStorageSummary;
  isBusy: boolean;
  progressPercent: number;
  progressText: string;
  errorMessage: string | null;
  onSaveConfig: (next: SyncConfig) => void;
  onSyncDocs: (config: SyncConfig) => void;
  onDownloadModule: (config: SyncConfig, moduleId: AssetModuleId) => void;
  onDownloadAll: (config: SyncConfig) => void;
  onClearModule: (moduleId: AssetModuleId) => void;
  onClearAllCache: () => void;
  onClose: () => void;
}

const MODULE_META: Array<{ id: AssetModuleId; title: string; desc: string }> = [
  { id: 'course-assets', title: '课程附件包', desc: 'PDF 讲义、实验手册、模板与压缩包' },
  { id: 'guide-assets', title: '新生与指南配图', desc: '校园地图、VPN 指南、文档说明配图' },
  { id: 'extra-images', title: '课外拓展教程配图', desc: 'STM32 原理图与实验步骤截图' },
];

export function SyncModal({
  open,
  config,
  syncState,
  assets,
  storageSummary,
  isBusy,
  progressPercent,
  progressText,
  errorMessage,
  onSaveConfig,
  onSyncDocs,
  onDownloadModule,
  onDownloadAll,
  onClearModule,
  onClearAllCache,
  onClose,
}: SyncModalProps) {
  const [draft, setDraft] = useState<SyncConfig>(config);

  useEffect(() => {
    setDraft(config);
  }, [config, open]);

  const cachedSet = useMemo(() => new Set(storageSummary.paths), [storageSummary.paths]);

  const moduleStats = useMemo(() => {
    return MODULE_META.map((meta) => {
      const items = assets.filter((a) => a.module === meta.id);
      const totalSize = items.reduce((sum, a) => sum + a.size, 0);
      const cachedCount = items.filter((a) => cachedSet.has(a.path)).length;
      return { ...meta, totalCount: items.length, totalSize, cachedCount };
    });
  }, [assets, cachedSet]);

  if (!open) return null;

  function persist(next: SyncConfig) {
    setDraft(next);
    onSaveConfig(next);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">原仓库同步与离线资源</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          <div className="setting-group">
            <span className="setting-label">资源加载方式</span>
            <div className="segmented segmented--2">
              <button
                type="button"
                className={`segmented-btn${draft.resourceMode === 'online' ? ' is-active' : ''}`}
                onClick={() => persist({ ...draft, resourceMode: 'online' })}
              >
                默认直连原仓库在线获取
              </button>
              <button
                type="button"
                className={`segmented-btn${draft.resourceMode === 'offline-first' ? ' is-active' : ''}`}
                onClick={() => persist({ ...draft, resourceMode: 'offline-first' })}
              >
                优先使用本地已下载资源
              </button>
            </div>
          </div>

          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-canvas)',
              fontSize: 12.5,
              lineHeight: 1.65,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <HardDrive size={14} color="var(--accent)" />
                本地离线空间占用：{formatBytes(storageSummary.totalBytes)}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                已离线 {storageSummary.fileCount} / {assets.length} 个资源文件
              </span>
            </div>
            <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
              文档源：{syncState.sourceLabel}
              {syncState.lastSyncedAt
                ? ` · 最近同步 ${new Date(syncState.lastSyncedAt).toLocaleString('zh-CN')}`
                : ' · 内置轻量正文索引'}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 11.5, wordBreak: 'break-all' }}>
              存储位置：{storageSummary.storageDir}
            </div>
          </div>

          <div className="setting-group">
            <div className="setting-label">
              <span>分模块离线下载（可选）</span>
              <button
                type="button"
                className="icon-btn icon-btn--primary"
                disabled={isBusy}
                onClick={() => {
                  onSaveConfig(draft);
                  onDownloadAll(draft);
                }}
              >
                <CloudDownload size={13} />
                全部下载离线
              </button>
            </div>

            <div className="module-list">
              <div className="module-row">
                <div className="module-row-info">
                  <span className="module-row-title">全站 Markdown 正文与课程索引</span>
                  <span className="module-row-meta">
                    从 {draft.owner}/{draft.repo}@{draft.branch} 拉取最新课程与专栏正文
                  </span>
                </div>
                <div className="module-row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={isBusy}
                    onClick={() => {
                      onSaveConfig(draft);
                      onSyncDocs(draft);
                    }}
                  >
                    <RefreshCw size={13} className={isBusy ? 'spin' : ''} />
                    同步正文
                  </button>
                </div>
              </div>

              {moduleStats.map((mod) => (
                <div key={mod.id} className="module-row">
                  <div className="module-row-info">
                    <span className="module-row-title">{mod.title}</span>
                    <span className="module-row-meta">
                      {mod.desc} · 已下载 {mod.cachedCount}/{mod.totalCount}（约 {formatBytes(mod.totalSize)}）
                    </span>
                  </div>
                  <div className="module-row-actions">
                    {mod.cachedCount > 0 && (
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={isBusy}
                        onClick={() => onClearModule(mod.id)}
                        title="清理该模块本地缓存"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={isBusy}
                      onClick={() => {
                        onSaveConfig(draft);
                        onDownloadModule(draft, mod.id);
                      }}
                    >
                      <CloudDownload size={13} />
                      {mod.cachedCount === mod.totalCount && mod.totalCount > 0 ? '重新下载' : '下载'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {(isBusy || progressText) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${Math.max(4, progressPercent)}%` }} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--accent)' }}>{progressText}</div>
            </div>
          )}

          {errorMessage && (
            <div style={{ fontSize: 12.5, color: '#b42318' }}>{errorMessage}</div>
          )}

          <div className="setting-group">
            <span className="setting-label">原仓库与镜像线路</span>
            <div className="segmented">
              {[
                { id: 'jsdelivr', label: 'jsDelivr CDN' },
                { id: 'github', label: 'GitHub 官方' },
                { id: 'custom', label: '自定义镜像' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn${draft.preset === item.id ? ' is-active' : ''}`}
                  onClick={() => persist({ ...draft, preset: item.id as SyncConfig['preset'] })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-grid">
            <div className="setting-group">
              <span className="setting-label">仓库所有者</span>
              <input
                className="text-field"
                value={draft.owner}
                onChange={(e) => setDraft({ ...draft, owner: e.target.value.trim() })}
                onBlur={() => onSaveConfig(draft)}
              />
            </div>
            <div className="setting-group">
              <span className="setting-label">仓库名称 / 分支</span>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 6 }}>
                <input
                  className="text-field"
                  value={draft.repo}
                  onChange={(e) => setDraft({ ...draft, repo: e.target.value.trim() })}
                  onBlur={() => onSaveConfig(draft)}
                />
                <input
                  className="text-field"
                  value={draft.branch}
                  onChange={(e) => setDraft({ ...draft, branch: e.target.value.trim() })}
                  onBlur={() => onSaveConfig(draft)}
                />
              </div>
            </div>
          </div>

          {draft.preset === 'custom' && (
            <div className="setting-group">
              <span className="setting-label">自定义 Raw 镜像前缀</span>
              <input
                className="text-field"
                value={draft.customMirrorPrefix}
                onChange={(e) => setDraft({ ...draft, customMirrorPrefix: e.target.value })}
                onBlur={() => onSaveConfig(draft)}
                placeholder="例如：https://ghfast.top/https://raw.githubusercontent.com"
              />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => persist(DEFAULT_SYNC_CONFIG)}
            >
              恢复默认原仓库
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={isBusy}
              onClick={onClearAllCache}
            >
              <Trash2 size={13} />
              一键清理全部本地缓存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
