import { useId, useRef, useState } from 'react';
import { htmlSource, isHtmlContent, MAX_HTML_LENGTH, questionContentText, toHtmlContent, withHtmlContent } from '../../../../../packages/shared/richContent';
import { QuestionContent } from '../shared/questionContent';
import { ExamConfirmDialog, examField } from '../examLibrary/examDialog';
import { CodeEditor } from './codeEditor';
import { ContentFormatToggle } from './contentFormatToggle';
import type { editor } from 'monaco-editor/editor/editor.api.js';

export function QuestionContentEditor({ label, value, onChange, rows = 3, format }: {
  label: string; value: string; onChange: (value: string) => void; rows?: number; format?: 'plain' | 'html';
}) {
  const id = useId();
  const htmlEditor = useRef<editor.IStandaloneCodeEditor | null>(null);
  const [confirmPlain, setConfirmPlain] = useState(false);
  const html = format ? format === 'html' : isHtmlContent(value);
  const source = html ? htmlSource(toHtmlContent(value)) : questionContentText(value);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={html ? undefined : id} onClick={() => { if (html) htmlEditor.current?.focus(); }} className="text-[13px] font-medium">{label}</label>
        {!format && <ContentFormatToggle label={`${label} format`} value={html ? 'html' : 'plain'}
          onChange={next => { if (next === 'html' && !html) onChange(toHtmlContent(value)); else if (next === 'plain' && html) setConfirmPlain(true); }} />}
      </div>
      {html ? <div className="min-w-0 overflow-hidden rounded-lg border border-stone-300" aria-describedby={`${id}-help`}>
        <CodeEditor value={source} language="html" ariaLabel={label} height={Math.max(200, rows * 24)}
          onMount={field => { htmlEditor.current = field; field.onDidDispose(() => { if (htmlEditor.current === field) htmlEditor.current = null; }); }}
          onChange={next => onChange(withHtmlContent(next))} />
      </div> : <textarea id={id} aria-label={label}
        rows={rows} value={source} maxLength={MAX_HTML_LENGTH}
        onChange={event => onChange(event.target.value)}
        className={`${examField} resize-y leading-relaxed text-sm`} />}
      {html && <>
        <p id={`${id}-help`} className="text-xs text-stone-500">Use HTML, inline styles and embedded diagrams. Scripts and external resources are blocked.</p>
        <details open className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <summary className="cursor-pointer text-xs font-medium text-stone-600">Preview</summary>
          <QuestionContent value={withHtmlContent(source)} className="mt-2" />
        </details>
      </>}
      <ExamConfirmDialog isOpen={confirmPlain} title="Switch to plain text?" message="This removes formatting and diagrams from this field, keeping its text. Cancel to keep the HTML version."
        confirmLabel="Use plain text" isProcessing={false} error={null}
        onConfirm={() => { onChange(questionContentText(value)); setConfirmPlain(false); }} onCancel={() => setConfirmPlain(false)} />
    </div>
  );
}
