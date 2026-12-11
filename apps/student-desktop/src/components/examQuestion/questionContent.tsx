import { htmlSource, isHtmlContent, sanitizeQuestionHtml } from '../../../../../packages/shared/richContent';
import { useMemo } from 'react';

export function QuestionContent({ value, className = '' }: { value: string; className?: string }) {
  const html = useMemo(() => isHtmlContent(value) ? sanitizeQuestionHtml(htmlSource(value)) : null, [value]);
  const contentClass = 'isolate flow-root overflow-auto min-w-0 break-words text-sm leading-relaxed [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:whitespace-pre-wrap [&_pre]:rounded [&_pre]:bg-stone-100 [&_pre]:p-3 [&_img]:max-w-full [&_img]:h-auto [&_svg]:max-w-full [&_svg]:h-auto [&_table]:w-full [&_table]:table-fixed [&_th]:border [&_th]:border-stone-300 [&_th]:p-2 [&_td]:border [&_td]:border-stone-300 [&_td]:p-2';
  return html !== null
    ? <div className={`${contentClass} ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
    : <div className={`whitespace-pre-wrap ${contentClass} ${className}`}>{value}</div>;
}
