import { Bookmark, Clock, Trash2 } from 'lucide-react';
import type { DocPage, ReadingHistoryItem } from '../types/content';

interface LibraryViewProps {
  documentsByPath: Map<string, DocPage>;
  bookmarks: string[];
  history: ReadingHistoryItem[];
  onOpenDoc: (path: string) => void;
  onClearHistory: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LibraryView({
  documentsByPath,
  bookmarks,
  history,
  onOpenDoc,
  onClearHistory,
}: LibraryViewProps) {
  const bookmarkedDocs = bookmarks
    .map((p) => documentsByPath.get(p))
    .filter((d): d is DocPage => Boolean(d));

  return (
    <div className="page-container">
      <header className="editorial-header">
        <div className="editorial-kicker">NBU ICICLES · 个人书架</div>
        <h1 className="editorial-title">收藏与阅读记录</h1>
        <p className="editorial-desc">所有收藏夹与最近阅读记录均保存在本地设备，离线状态随时可查阅。</p>
      </header>

      <section className="channel-group">
        <h2 className="channel-group-title">
          <Bookmark size={17} />
          <span>我的收藏</span>
          <span className="nav-count">{bookmarkedDocs.length}</span>
        </h2>
        {bookmarkedDocs.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 0' }}>
            暂无收藏文档。在阅读任意课程或指南时，点击右上角“收藏”即可加入书架。
          </div>
        ) : (
          <div className="doc-row-list">
            {bookmarkedDocs.map((doc) => (
              <button
                key={doc.path}
                type="button"
                className="doc-row-card"
                onClick={() => onOpenDoc(doc.path)}
              >
                <span className="doc-row-title">{doc.title}</span>
                <span className="doc-row-path">
                  {doc.channel} · {doc.path}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="channel-group">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-hairline)',
            paddingBottom: 8,
            marginBottom: 12,
          }}
        >
          <h2 className="channel-group-title" style={{ border: 'none', margin: 0, padding: 0 }}>
            <Clock size={17} />
            <span>最近阅读</span>
            <span className="nav-count">{history.length}</span>
          </h2>
          {history.length > 0 && (
            <button type="button" className="icon-btn" onClick={onClearHistory}>
              <Trash2 size={13} />
              清空记录
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 0' }}>
            暂无阅读记录。
          </div>
        ) : (
          <div className="doc-row-list">
            {history.map((item) => (
              <button
                key={`${item.path}-${item.visitedAt}`}
                type="button"
                className="doc-row-card"
                onClick={() => onOpenDoc(item.path)}
              >
                <span className="doc-row-title">{item.title}</span>
                <span className="doc-row-path">
                  {item.channel} · {formatTime(item.visitedAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
