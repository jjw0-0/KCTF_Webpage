'use client';

import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState } from 'react';
import ChallengeDescription from '@/components/ChallengeDescription';
const Editor = dynamic(() => import('@uiw/react-md-editor/nohighlight'), { ssr: false,
  loading: () => <p role="status">에디터를 불러오고 있습니다.</p> });

export type DraftImages = Map<string, File>;
export default function MarkdownEditor({ value, onChange, drafts, onDraftsChange, maxImageBytes, disabled = false }: {
  value: string; onChange: (value: string) => void; drafts: DraftImages; onDraftsChange: (files: DraftImages) => void;
  maxImageBytes: number; disabled?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const liveUrls = useRef<Record<string, string>>({});
  useEffect(() => () => { Object.values(liveUrls.current).forEach((url) => URL.revokeObjectURL(url)); }, []);
  const rememberCursor = () => {
    const textarea = root.current?.querySelector('textarea');
    if (textarea) selection.current = { start: textarea.selectionStart, end: textarea.selectionEnd };
  };
  const attach = (files: File[]) => {
    if (disabled || !files.length) return;
    if (files.some((file) => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > maxImageBytes)) {
      setError(`PNG, JPG, WEBP 이미지를 ${maxImageBytes / 1024 ** 2}MB 이하로 첨부해 주세요.`); return;
    }
    const next = new Map(drafts);
    const additions: Record<string, string> = {};
    const markdown = files.map((file) => {
      const key = crypto.randomUUID(); next.set(key, file);
      additions[`draft-image:${key}`] = URL.createObjectURL(file);
      return `![${file.name.replace(/[\[\]\\\r\n]/g, '_')}](draft-image:${key})`;
    }).join('\n');
    const { start, end } = selection.current;
    const updated = `${value.slice(0, start)}${markdown}${value.slice(end)}`;
    if (updated.length > 10000) { Object.values(additions).forEach((url) => URL.revokeObjectURL(url)); setError('문제 설명은 10,000자 이내로 작성해 주세요.'); return; }
    liveUrls.current = { ...liveUrls.current, ...additions };
    setPreviewUrls(liveUrls.current);
    onDraftsChange(next); onChange(updated); setError('');
    requestAnimationFrame(() => {
      const textarea = root.current?.querySelector('textarea');
      textarea?.focus(); textarea?.setSelectionRange(start + markdown.length, start + markdown.length);
    });
  };
  return <div ref={root} className="markdown-editor"
    onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDrop={(event) => {
      const files = Array.from(event.dataTransfer.files);
      if (files.length) { event.preventDefault(); rememberCursor(); attach(files); }
    }}
    onPaste={(event) => {
      const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith('image/'));
      if (images.length) { event.preventDefault(); rememberCursor(); attach(images); }
    }}>
    <div className="markdown-editor-help">
      <button type="button" disabled={disabled} onClick={() => picker.current?.click()}>이미지 첨부</button>
      <span id={`${id}-help`}>드래그 또는 붙여넣기 · 이미지당 최대 {maxImageBytes / 1024 ** 2}MB</span>
      <input ref={picker} className="visually-hidden" id={`${id}-image`} aria-label="첨부 이미지 선택" type="file" multiple
        accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={(event) => {
          attach(Array.from(event.target.files ?? [])); event.target.value = '';
        }} />
    </div>
    <Editor value={value} onChange={(next) => { onChange(next ?? ''); setError(''); }} preview="live" height={400} highlightEnable={false}
      name="description" required disabled={disabled} visibleDragbar={false} extraCommands={[]} overflow={false} defaultTabEnable
      textareaProps={{ id: 'challenge-description-input', required: true, maxLength: 10000, 'aria-label': '문제 설명',
        onSelect: rememberCursor, onKeyUp: rememberCursor, onClick: rememberCursor, onBlur: rememberCursor,
        'aria-describedby': `${id}-help ${id}-error`, 'aria-invalid': !!error }}
      components={{ preview: (source) => <ChallengeDescription content={source} draftImages={previewUrls} /> }} />
    <p id={`${id}-error`} className="markdown-editor-error" role="status">{error}</p>
  </div>;
}
