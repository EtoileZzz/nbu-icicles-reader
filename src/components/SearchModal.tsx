import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { DocPage } from '../types/content';

interface SearchModalProps {
  open: boolean;
  documents: DocPage[];
  onClose: () => void;
  onOpenDoc: (path: string) => void;
}

function buildSnippet(body: string, query: string): string {
  const clean = body.replace(/\s+/g, ' ').trim();
  const idx = clean.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return clean.slice(0, 110);
  const start = Math.max(0, idx - 32);
  const end = Math.min(clean.length, idx + query.length + 72);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export function SearchModal({ open, documents, onClose, onOpenDoc }: SearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents.slice(0, 12);

    const scored: Array<{ doc: DocPage; score: number }> = [];
    for (const doc of documents) {
      const titleLower = doc.title.toLowerCase();
      const bodyLower = doc.body.toLowerCase();
      const offeringsText = (doc.offerings || [])
        .map((o) => `${o.major} ${o.semester} ${o.requirement}`)
        .join(' ')
        .toLowerCase();

      let score = 0;
      if (titleLower === q) score += 100;
      else if (titleLower.includes(q)) score += 50;
      if (offeringsText.includes(q)) score += 25;
      if (doc.channel.toLowerCase().includes(q)) score += 15;
      if (bodyLower.includes(q)) score += 10;

      if (score > 0) {
        scored.push({ doc, score });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 24)
      .map((item) => item.doc);
  }, [documents, query]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="filter-input-wrap" style={{ flex: 1 }}>
            <Search size={15} className="filter-input-icon" />
            <input
              ref={inputRef}
              type="search"
              className="filter-input"
              placeholder="全文检索课程名、授课教师、考试题型、选课攻略…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button type="button" className="icon-btn" style={{ marginLeft: 10 }} onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          {results.length === 0 ? (
            <div className="empty-state">未找到包含“{query}”的内容。</div>
          ) : (
            <div className="search-result-list">
              {results.map((doc) => (
                <button
                  key={doc.path}
                  type="button"
                  className="search-result-item"
                  onClick={() => {
                    onOpenDoc(doc.path);
                    onClose();
                  }}
                >
                  <div className="search-result-head">
                    <span className="search-result-title">{doc.title}</span>
                    <span className="search-result-channel">{doc.channel}</span>
                  </div>
                  <span className="search-result-snippet">
                    {query.trim() ? buildSnippet(doc.body, query.trim()) : doc.excerpt}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
