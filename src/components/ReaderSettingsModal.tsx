import { X } from 'lucide-react';
import type { ReaderSettings } from '../types/content';
import { DEFAULT_READER_SETTINGS } from '../services/storage';

interface ReaderSettingsModalProps {
  open: boolean;
  settings: ReaderSettings;
  onChange: (next: ReaderSettings) => void;
  onClose: () => void;
}

export function ReaderSettingsModal({
  open,
  settings,
  onChange,
  onClose,
}: ReaderSettingsModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">阅读排版设置</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          <div className="setting-group">
            <span className="setting-label">纸面主题（支持跟随系统深浅色）</span>
            <div className="segmented segmented--2">
              {[
                { id: 'system', label: '跟随系统（宣纸/墨夜）' },
                { id: 'paper', label: '宣纸护眼' },
                { id: 'light', label: '素白明亮' },
                { id: 'ink', label: '墨夜深色' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn${settings.theme === item.id ? ' is-active' : ''}`}
                  onClick={() => onChange({ ...settings, theme: item.id as ReaderSettings['theme'] })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-group">
            <span className="setting-label">正文字体</span>
            <div className="segmented segmented--2">
              <button
                type="button"
                className={`segmented-btn${settings.fontFamily === 'serif' ? ' is-active' : ''}`}
                onClick={() => onChange({ ...settings, fontFamily: 'serif' })}
              >
                学术衬线（思源宋体）
              </button>
              <button
                type="button"
                className={`segmented-btn${settings.fontFamily === 'sans' ? ' is-active' : ''}`}
                onClick={() => onChange({ ...settings, fontFamily: 'sans' })}
              >
                现代无衬线（思源黑体）
              </button>
            </div>
          </div>

          <div className="setting-group">
            <span className="setting-label">
              <span>字号</span>
              <span>{settings.fontSize} px</span>
            </span>
            <input
              type="range"
              min={14}
              max={22}
              step={1}
              value={settings.fontSize}
              onChange={(e) => onChange({ ...settings, fontSize: Number(e.target.value) })}
            />
          </div>

          <div className="setting-group">
            <span className="setting-label">
              <span>行距</span>
              <span>{settings.lineHeight.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={1.55}
              max={2.15}
              step={0.05}
              value={settings.lineHeight}
              onChange={(e) => onChange({ ...settings, lineHeight: Number(e.target.value) })}
            />
          </div>

          <div className="setting-group">
            <span className="setting-label">版心宽度</span>
            <div className="segmented">
              {[
                { id: 'narrow', label: '紧凑 (640px)' },
                { id: 'standard', label: '标准 (740px)' },
                { id: 'wide', label: '宽幅 (880px)' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn${settings.contentWidth === item.id ? ' is-active' : ''}`}
                  onClick={() =>
                    onChange({ ...settings, contentWidth: item.id as ReaderSettings['contentWidth'] })
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onChange(DEFAULT_READER_SETTINGS)}
            >
              恢复默认排版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
