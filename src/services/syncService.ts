import yaml from 'js-yaml';
import type { DocPage, MajorInfo, SyncConfig } from '../types/content';
import { saveSyncedDocs, saveSyncState } from './storage';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined';
}

export async function fetchRemoteText(url: string): Promise<string> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('fetch_remote_text', { url });
  }
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`请求失败 (${response.status}): ${url}`);
  }
  return response.text();
}

export function buildRawFileUrl(config: SyncConfig, repoRelativePath: string): string {
  const encoded = repoRelativePath
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
  if (config.preset === 'jsdelivr') {
    return `https://cdn.jsdelivr.net/gh/${config.owner}/${config.repo}@${config.branch}/${encoded}`;
  }
  if (config.preset === 'custom' && config.customMirrorPrefix.trim()) {
    const prefix = config.customMirrorPrefix.replace(/\/+$/, '');
    return `${prefix}/${config.owner}/${config.repo}/${config.branch}/${encoded}`;
  }
  return `https://raw.githubusercontent.com/${config.owner}/${config.repo}/${config.branch}/${encoded}`;
}

export function getSourceLabel(config: SyncConfig): string {
  const repoSlug = `${config.owner}/${config.repo}@${config.branch}`;
  if (config.preset === 'jsdelivr') return `jsDelivr CDN (${repoSlug})`;
  if (config.preset === 'custom') return `自定义镜像 (${repoSlug})`;
  return `GitHub 官方源 (${repoSlug})`;
}

function parseFrontMatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: raw };
  try {
    const parsed = yaml.load(match[1]);
    return {
      data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {},
      body: raw.slice(match[0].length),
    };
  } catch {
    return { data: {}, body: raw };
  }
}

function classifyChannel(relPath: string): string {
  if (relPath.startsWith('课程/')) return '课程攻略';
  if (relPath.startsWith('学院汇总/')) return '学院汇总';
  if (relPath.startsWith('本科生课程/')) return '本科生课程';
  if (relPath.startsWith('新生专区/')) return '新生专区';
  if (relPath.startsWith('竞赛/') || relPath === '简介/竞赛.md') return '竞赛指南';
  if (relPath === '简介/升学.md' || relPath === '简介/工作.md') return '升学与就业';
  if (relPath === '简介/百科.md' || relPath === '简介/住宿信息.md') return '校园生活';
  if (relPath.startsWith('书籍资料/')) return '书籍资料';
  if (relPath.startsWith('课外拓展学习/')) return '课外拓展';
  return '关于与指南';
}

function extractTitle(body: string, relPath: string, frontMatterTitle: unknown): string {
  if (typeof frontMatterTitle === 'string' && frontMatterTitle.trim()) {
    return frontMatterTitle.trim();
  }
  const h1 = body.match(/^#\s+(.+)$/m);
  if (h1) return h1[1].replace(/\{#[^}]+\}/g, '').trim();
  const base = relPath.split('/').pop()?.replace(/\.md$/i, '') || relPath;
  if (base.toLowerCase() === 'index') {
    const parts = relPath.split('/');
    return parts.length > 1 ? parts[parts.length - 2] : '首页';
  }
  return base;
}

function extractExcerpt(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#+\s+.*$/gm, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[=!?]{3,}.*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/[*_`~>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function parseRemoteDoc(docPath: string, rawMarkdown: string): DocPage {
  const { data, body } = parseFrontMatter(rawMarkdown);
  const offeringsRaw = Array.isArray(data.offerings) ? data.offerings : null;
  const isCourse = docPath.startsWith('课程/') && offeringsRaw !== null;
  return {
    path: docPath,
    title: extractTitle(body, docPath, data.title),
    channel: classifyChannel(docPath),
    isCourse,
    category: isCourse ? String(data.category ?? '') : undefined,
    offerings: isCourse
      ? offeringsRaw.map((item: Record<string, unknown>) => ({
          major: String(item?.major ?? '').trim(),
          semester: String(item?.semester ?? '').trim(),
          credits: String(item?.credits ?? '').trim(),
          requirement: String(item?.requirement ?? '').trim(),
          resources: String(item?.resources ?? '').trim(),
        }))
      : undefined,
    excerpt: extractExcerpt(body),
    body,
    syncedAt: new Date().toISOString(),
  };
}

interface JsDelivrFileNode {
  type: 'file' | 'directory';
  name: string;
  files?: JsDelivrFileNode[];
}

function flattenJsDelivrTree(nodes: JsDelivrFileNode[], prefix = ''): string[] {
  const results: string[] = [];
  for (const node of nodes) {
    const cur = prefix ? `${prefix}/${node.name}` : node.name;
    if (node.type === 'directory' && Array.isArray(node.files)) {
      results.push(...flattenJsDelivrTree(node.files, cur));
    } else if (node.type === 'file') {
      results.push(cur);
    }
  }
  return results;
}

async function listRemoteDocPaths(config: SyncConfig, fallbackPaths: string[]): Promise<string[]> {
  // Prefer jsDelivr package file listing (no GitHub API rate limit, works well in China)
  if (config.preset === 'jsdelivr') {
    try {
      const apiUrl = `https://data.jsdelivr.com/v1/packages/gh/${config.owner}/${config.repo}@${config.branch}`;
      const json = JSON.parse(await fetchRemoteText(apiUrl)) as { files?: JsDelivrFileNode[] };
      const all = flattenJsDelivrTree(json.files || []);
      const mdPaths = all
        .filter((p) => p.startsWith('docs/') && p.endsWith('.md') && !p.includes('/~$'))
        .map((p) => p.slice('docs/'.length));
      if (mdPaths.length > 0) return mdPaths;
    } catch {
      // fall through to GitHub API or fallback list
    }
  }

  try {
    const treeUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/git/trees/${config.branch}?recursive=1`;
    const json = JSON.parse(await fetchRemoteText(treeUrl)) as {
      tree?: Array<{ path: string; type: string }>;
    };
    const mdPaths = (json.tree || [])
      .filter((item) => item.type === 'blob' && item.path.startsWith('docs/') && item.path.endsWith('.md'))
      .map((item) => item.path.slice('docs/'.length));
    if (mdPaths.length > 0) return mdPaths;
  } catch {
    // fall back to known document paths from snapshot
  }

  return fallbackPaths;
}

export async function syncSingleDoc(config: SyncConfig, docPath: string): Promise<DocPage> {
  const raw = await fetchRemoteText(buildRawFileUrl(config, `docs/${docPath}`));
  const parsed = parseRemoteDoc(docPath, raw);
  await saveSyncedDocs([parsed]);
  return parsed;
}

export async function syncRepository(
  config: SyncConfig,
  fallbackPaths: string[],
  onProgress?: (done: number, total: number, currentPath: string) => void
): Promise<{ docs: DocPage[]; majors: Record<string, MajorInfo> | null }> {
  let majors: Record<string, MajorInfo> | null = null;
  try {
    const majorsRaw = await fetchRemoteText(buildRawFileUrl(config, 'config/course-majors.json'));
    majors = JSON.parse(majorsRaw) as Record<string, MajorInfo>;
  } catch {
    majors = null;
  }

  const paths = await listRemoteDocPaths(config, fallbackPaths);
  const docs: DocPage[] = [];
  const concurrency = 6;
  let index = 0;

  async function worker() {
    while (index < paths.length) {
      const current = paths[index++];
      try {
        const raw = await fetchRemoteText(buildRawFileUrl(config, `docs/${current}`));
        docs.push(parseRemoteDoc(current, raw));
      } catch {
        // skip transient individual file failure without aborting full sync
      }
      onProgress?.(docs.length, paths.length, current);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, () => worker()));

  if (docs.length === 0) {
    throw new Error('未能从远程源获取到任何文档，请检查网络或切换镜像源。');
  }

  await saveSyncedDocs(docs, majors);
  saveSyncState({
    lastSyncedAt: new Date().toISOString(),
    syncedCount: docs.length,
    sourceLabel: getSourceLabel(config),
  });

  return { docs, majors };
}
