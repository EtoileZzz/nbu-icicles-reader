import type { AssetManifestItem, OfflineStorageSummary, SyncConfig } from '../types/content';
import { buildRawFileUrl, isTauriRuntime } from './syncService';

const BROWSER_CACHE_NAME = 'nbu-icicles-offline-assets-v1';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.txt')) return 'text/plain;charset=utf-8';
  return 'application/octet-stream';
}

function browserAssetCacheKey(relativePath: string): string {
  return `${window.location.origin}/__nbu_offline__/${encodeURIComponent(relativePath)}`;
}

export async function getOfflineStorageSummary(): Promise<OfflineStorageSummary> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<OfflineStorageSummary>('get_offline_storage_summary');
  }

  if (typeof caches === 'undefined') {
    return { totalBytes: 0, fileCount: 0, paths: [], storageDir: '浏览器内存' };
  }

  const cache = await caches.open(BROWSER_CACHE_NAME);
  const keys = await cache.keys();
  const paths: string[] = [];
  let totalBytes = 0;

  for (const req of keys) {
    const marker = '/__nbu_offline__/';
    const idx = req.url.indexOf(marker);
    if (idx === -1) continue;
    const rel = decodeURIComponent(req.url.slice(idx + marker.length));
    paths.push(rel);
    const res = await cache.match(req);
    if (res) {
      const lenHeader = res.headers.get('content-length');
      if (lenHeader) {
        totalBytes += Number(lenHeader) || 0;
      } else {
        const blob = await res.blob();
        totalBytes += blob.size;
      }
    }
  }

  paths.sort();
  return {
    totalBytes,
    fileCount: paths.length,
    paths,
    storageDir: '浏览器离线存储 (Cache Storage)',
  };
}

export async function downloadAssetToLocal(
  config: SyncConfig,
  relativePath: string
): Promise<number> {
  const remoteUrl = buildRawFileUrl(config, `docs/${relativePath}`);

  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<number>('download_resource_to_local', {
      url: remoteUrl,
      relativePath,
    });
  }

  const resp = await fetch(remoteUrl, { cache: 'no-cache' });
  if (!resp.ok) {
    throw new Error(`下载失败 (${resp.status}): ${relativePath}`);
  }
  const blob = await resp.blob();
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(BROWSER_CACHE_NAME);
    const headers = new Headers({
      'content-type': blob.type || guessMimeType(relativePath),
      'content-length': String(blob.size),
    });
    await cache.put(browserAssetCacheKey(relativePath), new Response(blob, { headers }));
  }
  return blob.size;
}

export async function downloadAssetBatch(
  config: SyncConfig,
  assets: AssetManifestItem[],
  onProgress?: (done: number, total: number, currentPath: string) => void
): Promise<{ succeeded: number; totalBytes: number }> {
  let index = 0;
  let succeeded = 0;
  let totalBytes = 0;
  const concurrency = 4;

  async function worker() {
    while (index < assets.length) {
      const item = assets[index++];
      try {
        const size = await downloadAssetToLocal(config, item.path);
        succeeded += 1;
        totalBytes += size;
      } catch {
        // continue other items
      }
      onProgress?.(succeeded, assets.length, item.path);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, assets.length) }, () => worker()));
  return { succeeded, totalBytes };
}

export async function readLocalAssetObjectUrl(relativePath: string): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const b64 = await invoke<string>('read_local_resource_base64', { relativePath });
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], { type: guessMimeType(relativePath) });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }

  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(BROWSER_CACHE_NAME);
  const res = await cache.match(browserAssetCacheKey(relativePath));
  if (!res) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function exportOrShareAsset(
  config: SyncConfig,
  relativePath: string,
  label: string
): Promise<string> {
  const filename = relativePath.split('/').pop() || label || 'attachment';

  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    // Ensure downloaded to local app storage first
    const summary = await getOfflineStorageSummary();
    if (!summary.paths.includes(relativePath)) {
      await downloadAssetToLocal(config, relativePath);
    }
    const exportedPath = await invoke<string>('export_and_open_resource', {
      relativePath,
      filename,
    });
    return `已导出并调起应用打开：${exportedPath}`;
  }

  // Browser / WebView fallback: try Web Share API with File, or trigger direct download
  let blob: Blob | null = null;
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(BROWSER_CACHE_NAME);
    const cached = await cache.match(browserAssetCacheKey(relativePath));
    if (cached) blob = await cached.blob();
  }
  if (!blob) {
    const remoteUrl = buildRawFileUrl(config, `docs/${relativePath}`);
    const resp = await fetch(remoteUrl);
    if (!resp.ok) throw new Error(`获取文件失败 (${resp.status})`);
    blob = await resp.blob();
  }

  const file = new File([blob], filename, { type: guessMimeType(relativePath) });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({ files: [file], title: label || filename });
    return `已调起系统分享：${filename}`;
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  return `已开始下载：${filename}`;
}

export async function clearOfflineAssets(paths?: string[]): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('clear_offline_resources', { prefixes: paths ?? null });
    return;
  }

  if (typeof caches === 'undefined') return;
  if (!paths) {
    await caches.delete(BROWSER_CACHE_NAME);
    return;
  }
  const cache = await caches.open(BROWSER_CACHE_NAME);
  for (const p of paths) {
    await cache.delete(browserAssetCacheKey(p));
  }
}
