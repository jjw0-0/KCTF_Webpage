// Checked
'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdminChallenge } from '@/lib/challenges';

export default function PrerequisiteModal({
  open,
  challenges,
  selectedIds,
  onApply,
  onClose,
}: {
  open: boolean;
  challenges: AdminChallenge[];
  selectedIds: string[];
  onApply: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<string[]>(selectedIds);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? challenges.filter((c) => c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
      : challenges;
    const map = new Map<string, AdminChallenge[]>();
    for (const item of filtered) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()];
  }, [challenges, query]);

  if (!open || typeof document === 'undefined') return null;

  const toggle = (id: string) => {
    setDraft((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };

  return createPortal(
    <div className="prereq-modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="prereq-modal" role="dialog" aria-modal="true" aria-labelledby="prereq-modal-title">
        <header className="prereq-modal-head">
          <div>
            <h3 id="prereq-modal-title">선행 문제 선택</h3>
            <p>선택한 문제를 모두 해결해야 이 문제가 열립니다.</p>
          </div>
          <button type="button" className="prereq-modal-close" aria-label="닫기" onClick={onClose}>×</button>
        </header>
        <div className="prereq-modal-search">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="문제 이름 또는 카테고리 검색…"
            autoFocus
          />
        </div>
        <div className="prereq-modal-body">
          {grouped.length === 0 ? (
            <p className="prereq-modal-empty">선택 가능한 문제가 없습니다.</p>
          ) : (
            grouped.map(([category, items]) => (
              <div key={category} className="prereq-group">
                <div className="prereq-group-label">{category}</div>
                {items.map((item) => {
                  const checked = draft.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={checked ? 'prereq-option is-selected' : 'prereq-option'}
                      onClick={() => toggle(item.id)}
                    >
                      <span className="prereq-option-title">{item.title}</span>
                      <span className="prereq-option-meta">
                        <span>{item.points} pts</span>
                        <span className="prereq-option-mark">{checked ? '선택됨' : '선택'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
        <footer className="prereq-modal-foot">
          <span className="prereq-modal-count">{draft.length}개 선택됨</span>
          <div className="prereq-modal-actions">
            <button type="button" className="button button-ghost" onClick={onClose}>취소</button>
            <button type="button" className="button button-primary" onClick={() => { onApply(draft); onClose(); }}>적용</button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
