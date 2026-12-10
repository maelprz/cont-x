import { useId, useRef, useState } from 'react';
import { escapeHtml, htmlSource, isHtmlContent, MAX_HTML_LENGTH, questionContentText, toHtmlContent, withHtmlContent } from '../../../../../packages/shared/richContent';
import { QuestionContent } from '../shared/questionContent';
import { ExamConfirmDialog, examField } from '../examLibrary/examDialog';

export function QuestionContentEditor({ label, value, onChange, rows = 3, format }: {
  label: string; value: string; onChange: (value: string) => void; rows?: number; format?: 'plain' | 'html';
}) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [confirmPlain, setConfirmPlain] = useState(false);
  const [imageAlt, setImageAlt] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [readingImage, setReadingImage] = useState(false);
  const html = format ? format === 'html' : isHtmlContent(value);
  const source = html ? htmlSource(toHtmlContent(value)) : questionContentText(value);
  const insert = (before: string, after = '') => {
    const field = input.current;
    const start = field?.selectionStart ?? source.length;
    const end = field?.selectionEnd ?? source.length;
    const next = source.slice(0, start) + before + source.slice(start, end) + after + source.slice(end);
    if (next.length > MAX_HTML_LENGTH) { setImageError('Content is too large. Remove a diagram or shorten the HTML.'); return; }
    onChange(withHtmlContent(next));
    requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(start + before.length, end + before.length); });
  };
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
        {!format && <div role="group" aria-label={`${label} format`} className="flex gap-1 rounded-lg bg-stone-100 p-1">
          {['Plain text', 'HTML'].map((format, index) => <button key={format} type="button" aria-pressed={html === Boolean(index)}
            className={`rounded-md px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#465a3b] ${(html === Boolean(index)) ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}
            onClick={() => { if (index && !html) onChange(toHtmlContent(value)); else if (!index && html) setConfirmPlain(true); }}>{format}</button>)}
        </div>}
      </div>
      {html && <div className="flex flex-wrap gap-1" role="group" aria-label={`${label} HTML tools`}>
        {([['Bold', '<strong>', '</strong>'], ['Italic', '<em>', '</em>'], ['Code', '<code>', '</code>'], ['List', '<ul><li>', '</li></ul>'], ['Table', '<table><tr><th>Label</th><th>Value</th></tr><tr><td>Item</td><td>1</td></tr></table>', '']] as const)
          .map(([name, before, after]) => <button type="button" key={name} className="rounded border border-stone-200 bg-white px-2 py-1 text-xs text-stone-700" onMouseDown={event => event.preventDefault()} onClick={() => insert(before, after)}>{name}</button>)}
        <button type="button" className="rounded border border-stone-200 bg-white px-2 py-1 text-xs text-stone-700" onMouseDown={event => event.preventDefault()}
          onClick={() => insert('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="100" viewBox="0 0 360 100"><title>Process diagram</title><rect x="5" y="20" width="120" height="60" rx="8" fill="#eaf0fa" stroke="#173d74"/><text x="65" y="55" text-anchor="middle" fill="#173d74">Input</text><line x1="125" y1="50" x2="225" y2="50" stroke="#173d74" stroke-width="2"/><polygon points="225,50 215,44 215,56" fill="#173d74"/><rect x="230" y="20" width="120" height="60" rx="8" fill="#eaf0fa" stroke="#173d74"/><text x="290" y="55" text-anchor="middle" fill="#173d74">Output</text></svg>')}>Diagram template</button>
      </div>}
      <textarea ref={input} id={id} aria-label={label} aria-describedby={html ? `${id}-help` : undefined}
        rows={rows} value={source} maxLength={MAX_HTML_LENGTH}
        onChange={event => onChange(html ? withHtmlContent(event.target.value) : event.target.value)}
        className={`${examField} resize-y leading-relaxed ${html ? 'font-mono text-xs' : 'text-sm'}`} />
      {html && <>
        <p id={`${id}-help`} className="text-xs text-stone-500">Format with HTML, tables, or static SVG diagrams. Scripts, styles, links and external images are excluded from the preview and student display.</p>
        <details className="text-xs text-stone-600">
          <summary className="cursor-pointer py-1 font-medium">Insert an image diagram</summary>
          <div className="mt-2 space-y-2">
            <label className="block">Diagram description<input aria-label={`${label} diagram description`} value={imageAlt} onChange={event => setImageAlt(event.target.value)} className={`${examField} mt-1`} /></label>
            <input type="file" aria-label={`${label} diagram image`} accept="image/png,image/jpeg,image/gif,image/webp" disabled={readingImage || !imageAlt.trim()}
              onChange={async event => {
                const file = event.target.files?.[0]; event.target.value = '';
                if (!file) return;
                setImageError(null);
                if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type) || file.size > 512_000) { setImageError('Choose a PNG, JPEG, GIF or WebP image up to 500 KB.'); return; }
                setReadingImage(true);
                try {
                  const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read the image. Try again.')); reader.readAsDataURL(file); });
                  // Do not overwrite text typed while the file was being read.
                  const current = input.current;
                  if (!current || current.value !== source) { setImageError('Content changed while reading the image. Select it again.'); return; }
                  insert(`<img src="${data}" alt="${escapeHtml(imageAlt.trim())}">`);
                } catch (error) { setImageError(error instanceof Error ? error.message : 'Could not read the image.'); }
                finally { setReadingImage(false); }
              }} />
            <p>Enter a description first. Embedded images stay available offline. Up to 500 KB per image.</p>
            {readingImage && <p role="status">Reading image…</p>}
          </div>
        </details>
        {imageError && <p role="alert" className="text-xs text-red-700">{imageError}</p>}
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
