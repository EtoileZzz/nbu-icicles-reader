import { useMemo } from 'react';
import type { DocPage } from '../types/content';

interface ChannelDirectoryProps {
  documents: DocPage[];
  selectedChannel: string | null;
  onOpenDoc: (path: string) => void;
}

const CHANNEL_ORDER = [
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

export function ChannelDirectory({
  documents,
  selectedChannel,
  onOpenDoc,
}: ChannelDirectoryProps) {
  const groups = useMemo(() => {
    const nonCourses = documents.filter((d) => !d.isCourse);
    const map = new Map<string, DocPage[]>();
    for (const doc of nonCourses) {
      if (selectedChannel && doc.channel !== selectedChannel) continue;
      const list = map.get(doc.channel) || [];
      list.push(doc);
      map.set(doc.channel, list);
    }
    return Array.from(map.entries()).sort(
      ([a], [b]) =>
        (CHANNEL_ORDER.indexOf(a) === -1 ? 999 : CHANNEL_ORDER.indexOf(a)) -
        (CHANNEL_ORDER.indexOf(b) === -1 ? 999 : CHANNEL_ORDER.indexOf(b))
    );
  }, [documents, selectedChannel]);

  return (
    <div className="page-container">
      <header className="editorial-header">
        <div className="editorial-kicker">NBU ICICLES · 全部专栏</div>
        <h1 className="editorial-title">{selectedChannel || '全部文档与指南'}</h1>
        <p className="editorial-desc">
          覆盖新生入校、学院专业速查、竞赛经验、升学与就业、校园百科、住宿信息、书籍资料与单片机课外拓展教程。
        </p>
      </header>

      {groups.length === 0 ? (
        <div className="empty-state">该频道暂无文档。</div>
      ) : (
        groups.map(([channel, docs]) => (
          <section key={channel} className="channel-group">
            <h2 className="channel-group-title">
              <span>{channel}</span>
              <span className="nav-count">{docs.length}</span>
            </h2>
            <div className="doc-row-list">
              {docs.map((doc) => (
                <button
                  key={doc.path}
                  type="button"
                  className="doc-row-card"
                  onClick={() => onOpenDoc(doc.path)}
                >
                  <span className="doc-row-title">{doc.title}</span>
                  {doc.excerpt && <span className="course-card-excerpt">{doc.excerpt}</span>}
                  <span className="doc-row-path">{doc.path}</span>
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
