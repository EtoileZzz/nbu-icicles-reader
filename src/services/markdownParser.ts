import { Marked } from 'marked';
import hljs from 'highlight.js';
import katex from 'katex';
import type { SyncConfig, TocHeading } from '../types/content';

export interface RenderedMarkdown {
  html: string;
  headings: TocHeading[];
  attachments: Array<{ label: string; url: string; rawPath: string; ext: string }>;
}

const ATTACHMENT_EXTS = new Set(['.pdf', '.doc', '.docx', '.zip', '.txt', '.mlx', '.ens']);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizePosixPath(baseDocPath: string, relativeTarget: string): string {
  const cleanTarget = decodeURIComponent(relativeTarget.split('#')[0].split('?')[0]).replace(/\\/g, '/');
  if (!cleanTarget) return baseDocPath;
  if (cleanTarget.startsWith('/')) {
    return cleanTarget.replace(/^\/+/, '');
  }
  const baseParts = baseDocPath.split('/');
  baseParts.pop();
  const segments = [...baseParts, ...cleanTarget.split('/')];
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  return resolved.join('/');
}

export function resolveAssetUrl(
  docPath: string,
  href: string,
  localAssetUrls: Map<string, string>,
  syncConfig: SyncConfig
): { url: string; resolvedPath: string; isLocal: boolean } {
  const resolvedPath = normalizePosixPath(docPath, href);
  const localUrl = localAssetUrls.get(resolvedPath);
  if (localUrl && syncConfig.resourceMode === 'offline-first') {
    return { url: localUrl, resolvedPath, isLocal: true };
  }
  const encoded = resolvedPath
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
  if (syncConfig.preset === 'jsdelivr') {
    return {
      url: `https://cdn.jsdelivr.net/gh/${syncConfig.owner}/${syncConfig.repo}@${syncConfig.branch}/docs/${encoded}`,
      resolvedPath,
      isLocal: false,
    };
  }
  if (syncConfig.preset === 'custom' && syncConfig.customMirrorPrefix.trim()) {
    const prefix = syncConfig.customMirrorPrefix.replace(/\/+$/, '');
    return {
      url: `${prefix}/${syncConfig.owner}/${syncConfig.repo}/${syncConfig.branch}/docs/${encoded}`,
      resolvedPath,
      isLocal: false,
    };
  }
  return {
    url: `https://raw.githubusercontent.com/${syncConfig.owner}/${syncConfig.repo}/${syncConfig.branch}/docs/${encoded}`,
    resolvedPath,
    isLocal: false,
  };
}

function slugifyHeading(text: string, seen: Map<string, number>): string {
  const explicit = text.match(/\{#([^}]+)\}\s*$/);
  const base = explicit
    ? explicit[1].trim()
    : text
        .replace(/<[^>]+>/g, '')
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-') || 'section';
  const count = seen.get(base) || 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

function dedentBlock(lines: string[]): string {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return '';
  const minIndent = Math.min(
    ...nonEmpty.map((l) => {
      const m = l.match(/^(\s*)/);
      return m ? m[1].length : 0;
    })
  );
  return lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : l)).join('\n');
}

function preprocessTabsAndAdmonitions(source: string): {
  processed: string;
  blocks: Map<string, string>;
} {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const blocks = new Map<string, string>();
  let inFence = false;
  let blockId = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      out.push(line);
      i += 1;
      continue;
    }

    if (!inFence) {
      // Handle pymdownx.tabbed: === "Title"
      const tabMatch = line.match(/^===\s+"([^"]+)"\s*$/);
      if (tabMatch) {
        const tabs: Array<{ title: string; content: string }> = [];
        while (i < lines.length) {
          const curMatch = lines[i].match(/^===\s+"([^"]+)"\s*$/);
          if (!curMatch) break;
          const tabTitle = curMatch[1];
          i += 1;
          const bodyLines: string[] = [];
          while (i < lines.length) {
            if (lines[i].trim() === '') {
              bodyLines.push('');
              i += 1;
            } else if (/^( {2,}|\t)/.test(lines[i])) {
              bodyLines.push(lines[i]);
              i += 1;
            } else {
              break;
            }
          }
          tabs.push({ title: tabTitle, content: dedentBlock(bodyLines).trim() });
        }

        const groupId = `tab-group-${blockId++}`;
        const token = `<!--NBU_BLOCK_${groupId}-->`;
        const buttons = tabs
          .map(
            (t, idx) =>
              `<button type="button" class="md-tab-btn${idx === 0 ? ' is-active' : ''}" data-tab-group="${groupId}" data-tab-index="${idx}" role="tab" aria-selected="${idx === 0}">${escapeHtml(t.title)}</button>`
          )
          .join('');
        const panels = tabs
          .map(
            (t, idx) =>
              `<div class="md-tab-panel${idx === 0 ? ' is-active' : ''}" data-tab-group="${groupId}" data-tab-index="${idx}" role="tabpanel">${renderNestedMarkdown(t.content)}</div>`
          )
          .join('');

        blocks.set(
          token,
          `<div class="md-tabs" data-tab-container="${groupId}"><div class="md-tab-bar" role="tablist">${buttons}</div><div class="md-tab-panels">${panels}</div></div>`
        );
        out.push('', token, '');
        continue;
      }

      // Handle admonition / details: !!! note "Title" or ??? info "Title"
      const admMatch = line.match(/^(!{3}|\?{3}\+?)\s+([a-zA-Z0-9_-]+)(?:\s+"([^"]*)")?\s*$/);
      if (admMatch) {
        const marker = admMatch[1];
        const kind = admMatch[2].toLowerCase();
        const customTitle = admMatch[3];
        const defaultTitles: Record<string, string> = {
          note: '注记',
          tip: '建议',
          info: '说明',
          warning: '注意',
          danger: '警示',
          abstract: '摘要',
          example: '示例',
          quote: '引文',
        };
        const title = customTitle !== undefined ? customTitle : defaultTitles[kind] || kind.toUpperCase();
        i += 1;
        const bodyLines: string[] = [];
        while (i < lines.length) {
          if (lines[i].trim() === '') {
            bodyLines.push('');
            i += 1;
          } else if (/^( {2,}|\t)/.test(lines[i])) {
            bodyLines.push(lines[i]);
            i += 1;
          } else {
            break;
          }
        }
        const innerHtml = renderNestedMarkdown(dedentBlock(bodyLines).trim());
        const admId = `adm-${blockId++}`;
        const token = `<!--NBU_BLOCK_${admId}-->`;
        if (marker.startsWith('???')) {
          const openAttr = marker.endsWith('+') ? ' open' : '';
          blocks.set(
            token,
            `<details class="md-admonition md-admonition--${escapeHtml(kind)}"${openAttr}><summary class="md-admonition__title">${escapeHtml(title)}</summary><div class="md-admonition__body">${innerHtml}</div></details>`
          );
        } else {
          blocks.set(
            token,
            `<aside class="md-admonition md-admonition--${escapeHtml(kind)}"><div class="md-admonition__title">${escapeHtml(title)}</div><div class="md-admonition__body">${innerHtml}</div></aside>`
          );
        }
        out.push('', token, '');
        continue;
      }
    }

    out.push(line);
    i += 1;
  }

  return { processed: out.join('\n'), blocks };
}

function renderMathInText(source: string): string {
  // Protect fenced code blocks and inline code spans
  const protectedChunks: string[] = [];
  let text = source.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = protectedChunks.length;
    protectedChunks.push(match);
    return `@@CODE_PROTECT_${idx}@@`;
  });

  // Display math $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    try {
      return `<div class="md-math-block">${katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      })}</div>`;
    } catch {
      return `$$${expr}$$`;
    }
  });

  // Inline math $...$
  text = text.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (full, prefix: string, expr: string) => {
    const trimmed = expr.trim();
    if (!trimmed || /^\d+(\.\d+)?$/.test(trimmed)) return full;
    try {
      return `${prefix}${katex.renderToString(trimmed, {
        displayMode: false,
        throwOnError: false,
      })}`;
    } catch {
      return full;
    }
  });

  // pymdownx.mark: ==highlight==
  text = text.replace(/==([^=\n]+)==/g, '<mark class="md-mark">$1</mark>');

  // Restore protected code
  text = text.replace(/@@CODE_PROTECT_(\d+)@@/g, (_, idx) => protectedChunks[Number(idx)] ?? '');
  return text;
}

function renderNestedMarkdown(markdown: string): string {
  if (!markdown) return '';
  const nestedMarked = new Marked({ gfm: true, breaks: false });
  return nestedMarked.parse(renderMathInText(markdown)) as string;
}

export function renderMarkdownDocument(
  body: string,
  docPath: string,
  localAssetUrls: Map<string, string>,
  syncConfig: SyncConfig
): RenderedMarkdown {
  const headings: TocHeading[] = [];
  const seenSlugs = new Map<string, number>();
  const attachments: Array<{ label: string; url: string; rawPath: string; ext: string }> = [];
  const seenAttachments = new Set<string>();

  // Strip MkDocs auto-generated comments and standalone <style> tags that conflict with reader theme
  const cleaned = body
    .replace(/<!--\s*(BEGIN|END) GENERATED COURSES\s*-->/g, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const { processed, blocks } = preprocessTabsAndAdmonitions(cleaned);
  const withMath = renderMathInText(processed);

  const markedInstance = new Marked({
    gfm: true,
    breaks: false,
  });

  markedInstance.use({
    renderer: {
      heading({ tokens, depth }) {
        const rendered = this.parser.parseInline(tokens);
        const cleanHtml = rendered.replace(/\s*\{#[^}]+\}\s*$/, '');
        const plainText = cleanHtml.replace(/<[^>]+>/g, '').trim();
        const id = slugifyHeading(rendered, seenSlugs);
        if (depth >= 2 && depth <= 4 && plainText) {
          headings.push({ id, text: plainText, level: depth });
        }
        return `<h${depth} id="${escapeHtml(id)}">${cleanHtml}</h${depth}>\n`;
      },
      code({ text, lang }) {
        const language = (lang || '').trim().split(/\s+/)[0];
        let highlighted = escapeHtml(text);
        try {
          if (language && hljs.getLanguage(language)) {
            highlighted = hljs.highlight(text, { language }).value;
          } else {
            highlighted = hljs.highlightAuto(text).value;
          }
        } catch {
          highlighted = escapeHtml(text);
        }
        const label = language || 'text';
        return `<div class="md-code-wrap"><div class="md-code-header"><span class="md-code-lang">${escapeHtml(label)}</span><button type="button" class="md-code-copy" data-copy-code="true">复制</button></div><pre><code class="hljs language-${escapeHtml(label)}">${highlighted}</code></pre></div>\n`;
      },
      table(token) {
        const headerHtml = token.header
          .map((cell, idx) => {
            const align = token.align[idx] ? ` style="text-align:${token.align[idx]}"` : '';
            return `<th${align}>${this.parser.parseInline(cell.tokens)}</th>`;
          })
          .join('');
        const rowsHtml = token.rows
          .map(
            (row) =>
              `<tr>${row
                .map((cell, idx) => {
                  const align = token.align[idx] ? ` style="text-align:${token.align[idx]}"` : '';
                  return `<td${align}>${this.parser.parseInline(cell.tokens)}</td>`;
                })
                .join('')}</tr>`
          )
          .join('');
        return `<div class="md-table-scroll"><table><thead><tr>${headerHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>\n`;
      },
      image({ href, title, text }) {
        let src = href || '';
        if (src && !/^(https?:|data:|\/\/)/i.test(src)) {
          src = resolveAssetUrl(docPath, src, localAssetUrls, syncConfig).url;
        }
        const altAttr = escapeHtml(text || '');
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<figure class="md-figure"><img src="${escapeHtml(src)}" alt="${altAttr}"${titleAttr} loading="lazy" data-lightbox="true" />${altAttr ? `<figcaption>${altAttr}</figcaption>` : ''}</figure>`;
      },
      link({ href, title, tokens }) {
        const labelHtml = this.parser.parseInline(tokens);
        const plainLabel = labelHtml.replace(/<[^>]+>/g, '').trim();
        const rawHref = (href || '').trim();
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';

        if (!rawHref || rawHref.startsWith('#')) {
          return `<a href="${escapeHtml(rawHref)}"${titleAttr}>${labelHtml}</a>`;
        }
        if (/^(https?:|mailto:|tel:)/i.test(rawHref)) {
          return `<a href="${escapeHtml(rawHref)}" target="_blank" rel="noopener noreferrer"${titleAttr} class="md-external-link">${labelHtml}</a>`;
        }

        const [pathPart, hashPart] = rawHref.split('#');
        const extMatch = pathPart.toLowerCase().match(/(\.[a-z0-9]+)$/);
        const ext = extMatch ? extMatch[1] : '';

        if (ext === '.md' || (!ext && !pathPart.endsWith('/'))) {
          const targetPath = normalizePosixPath(docPath, pathPart.endsWith('.md') ? pathPart : `${pathPart}/index.md`);
          const hashAttr = hashPart ? ` data-doc-hash="${escapeHtml(hashPart)}"` : '';
          return `<a href="#doc:${encodeURIComponent(targetPath)}" data-doc-path="${escapeHtml(targetPath)}"${hashAttr}${titleAttr} class="md-internal-link">${labelHtml}</a>`;
        }

        const { url, resolvedPath } = resolveAssetUrl(docPath, pathPart, localAssetUrls, syncConfig);
        if (ATTACHMENT_EXTS.has(ext) && !seenAttachments.has(resolvedPath)) {
          seenAttachments.add(resolvedPath);
          attachments.push({
            label: plainLabel || resolvedPath.split('/').pop() || resolvedPath,
            url,
            rawPath: resolvedPath,
            ext: ext.replace('.', '').toUpperCase(),
          });
        }
        return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" download data-asset-url="${escapeHtml(url)}"${titleAttr} class="md-asset-link">${labelHtml}</a>`;
      },
    },
  });

  let html = markedInstance.parse(withMath) as string;
  for (const [token, blockHtml] of blocks.entries()) {
    html = html.replace(token, blockHtml);
  }

  return { html, headings, attachments };
}
