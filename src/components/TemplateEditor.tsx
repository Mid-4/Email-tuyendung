import { useRef } from 'react';
import type { Template } from '../types';
import { VARIABLES } from '../lib';

interface Props {
  draft: Template;
  dirty: boolean;
  canDelete: boolean;
  onChange(t: Template): void;
  onSave(): void;
  onDiscard(): void;
  onDelete(): void;
  onResetAll(): void;
}

export default function TemplateEditor({ draft, dirty, canDelete, onChange, onSave, onDiscard, onDelete, onResetAll }: Props) {
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<'subject' | 'body'>('body');

  /** Chèn {{biến}} vào vị trí con trỏ của ô vừa focus (tiêu đề hoặc nội dung). */
  const insertVar = (key: string) => {
    const field = lastField.current;
    const el = field === 'subject' ? subjectRef.current : bodyRef.current;
    const value = draft[field];
    const tag = `{{${key}}}`;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange({ ...draft, [field]: value.slice(0, start) + tag + value.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  const input = 'w-full rounded bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm outline-none focus:border-sky-500';

  return (
    <div className="flex flex-col h-full gap-3 min-h-0">
      <div className="grid grid-cols-[220px_1fr] gap-3">
        <div>
          <label className="block text-xs text-neutral-400 mb-1">Tên bộ phận</label>
          <input className={input} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />
        </div>
        <div>
          <label className="block text-xs text-neutral-400 mb-1">Tiêu đề mail</label>
          <input
            ref={subjectRef}
            className={input}
            value={draft.subject}
            onFocus={() => (lastField.current = 'subject')}
            onChange={(e) => onChange({ ...draft, subject: e.target.value })}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="text-xs text-neutral-500 mr-1">Chèn biến:</span>
        {VARIABLES.map((v) => (
          <button
            key={v.key}
            title={v.label}
            className="text-xs px-2 py-0.5 rounded bg-neutral-800 hover:bg-sky-900 text-sky-300 font-mono"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertVar(v.key)}
          >
            {`{{${v.key}}}`}
          </button>
        ))}
      </div>

      <textarea
        ref={bodyRef}
        className={`${input} flex-1 min-h-0 resize-none font-mono leading-relaxed`}
        value={draft.body}
        onFocus={() => (lastField.current = 'body')}
        onChange={(e) => onChange({ ...draft, body: e.target.value })}
        spellCheck={false}
      />

      <div className="flex items-center gap-2">
        <button
          className="px-4 py-2 rounded text-sm bg-sky-600 hover:bg-sky-500 disabled:opacity-40"
          disabled={!dirty || !draft.name.trim()}
          onClick={onSave}
        >
          Lưu mẫu
        </button>
        <button className="px-4 py-2 rounded text-sm bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40" disabled={!dirty} onClick={onDiscard}>
          Bỏ thay đổi
        </button>
        <div className="flex-1" />
        <button className="px-3 py-2 rounded text-sm text-neutral-400 hover:text-neutral-200" onClick={onResetAll}>
          Khôi phục mẫu mặc định
        </button>
        <button
          className="px-3 py-2 rounded text-sm text-red-400 hover:bg-red-950 disabled:opacity-40"
          disabled={!canDelete}
          onClick={onDelete}
        >
          Xoá bộ phận
        </button>
      </div>
    </div>
  );
}
