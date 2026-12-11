'use client';

import { useEffect, useRef, useState } from 'react';

const allowedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const maxBytes = 10 * 1024 * 1024;
const maxLength = 10_000;

export default function MarkdownImageEditor({
  value, onChange, onBusyChange, disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onBusyChange: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => {
    controller.current?.abort();
    onBusyChange(false);
  }, [onBusyChange]);

  async function upload(files: File[]) {
    if (disabled || controller.current || !files.length) return;
    setError('');
    setDragging(false);
    const invalid = files.find((file) => !allowedTypes.includes(file.type) || file.size > maxBytes || !file.size);
    if (invalid) {
      setError(`${invalid.name}: PNG, JPEG, GIF, WebP 이미지(최대 10MiB)만 업로드할 수 있습니다.`);
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    onBusyChange(true);
    const start = textarea.current?.selectionStart ?? value.length;
    const end = textarea.current?.selectionEnd ?? start;
    let markdown = '';
    try {
      for (const file of files) {
        const form = new FormData();
        form.set('file', file);
        const response = await fetch('/api/admin/challenge-images', { method: 'POST', body: form, signal: abort.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '이미지 업로드에 실패했습니다.');
        const alt = file.name.replace(/[[\]\\\r\n]/g, '_').slice(0, 80);
        markdown += `\n![${alt}](${result.url})\n`;
      }
    } catch (cause) {
      if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : '이미지 업로드에 실패했습니다.');
    } finally {
      if (!abort.signal.aborted) {
        const next = value.slice(0, start) + markdown + value.slice(end);
        if (markdown && next.length <= maxLength) {
          onChange(next);
          requestAnimationFrame(() => {
            textarea.current?.focus();
            textarea.current?.setSelectionRange(start + markdown.length, start + markdown.length);
          });
        } else if (markdown) setError('설명 길이 제한을 초과합니다. 내용을 줄인 후 다시 첨부해 주세요.');
        setBusy(false);
        onBusyChange(false);
      }
      if (controller.current === abort) controller.current = null;
    }
  }

  return (
    <div className={`wide form-field markdown-image-editor${dragging ? ' is-dragging' : ''}`}>
      <label htmlFor="challenge-description" className="field-label-row">
        <strong>문제 설명 · Markdown</strong>
        <small id="description-help">이미지 첨부 · 드래그 앤 드롭 · 붙여넣기 지원</small>
      </label>
      <textarea
        id="challenge-description" ref={textarea} name="description" autoComplete="off" required
        maxLength={maxLength} rows={8} value={value} readOnly={busy || disabled}
        placeholder="문제 배경, 접속 안내, 힌트 등을 Markdown 형식으로 작성하세요."
        aria-describedby="description-help"
        onChange={(event) => onChange(event.target.value)}
        onPaste={(event) => {
          const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith('image/'));
          if (images.length) { event.preventDefault(); void upload(images); }
        }}
        onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); if (!busy && !disabled) setDragging(true); } }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (event.dataTransfer.files.length) { event.preventDefault(); setDragging(false); void upload(Array.from(event.dataTransfer.files)); }
        }}
      />
      <div className="markdown-image-toolbar">
        <input ref={picker} type="file" accept={allowedTypes.join(',')} multiple hidden
          onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void upload(files); }} />
        <button type="button" disabled={busy || disabled} onClick={() => picker.current?.click()}>{busy ? '이미지 업로드 중…' : '이미지 첨부'}</button>
        <small>PNG · JPEG · GIF · WebP, 이미지당 10MiB</small>
        {error && <small className="admin-notice error" role="alert">{error}</small>}
      </div>
    </div>
  );
}
