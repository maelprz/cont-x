import { Plus, X, CircleDot, Circle } from "lucide-react";
import { useState } from "react";
import type { MCQBuilderQuestion } from "../../screens/examBuilder/examBuilderScreen.types";
import { QuestionContentEditor } from "./questionContentEditor";
import { ExamConfirmDialog } from "../examLibrary/examDialog";
import { isHtmlContent, questionContentText, toHtmlContent, withHtmlContent } from '../../../../../packages/shared/richContent';

export function MCQEditorPanel({
  question,
  onChange,
  onPreviewRendered,
}: {
  question: MCQBuilderQuestion;
  onChange: (q: MCQBuilderQuestion) => void;
  onPreviewRendered?: () => void;
}) {
  const [emptyFormat, setEmptyFormat] = useState<{ questionId: string; html: boolean } | null>(null);
  const answersHtml = question.options.length > 0 ? question.options.some(option => isHtmlContent(option.text))
    : emptyFormat?.questionId === question.id && emptyFormat.html;
  const answerFormat = answersHtml ? 'html' : 'plain';
  const [plainConversionFor, setPlainConversionFor] = useState<string | null>(null);
  const changeOptions = (options: MCQBuilderQuestion['options']) => {
    if (options.length === 0) setEmptyFormat({ questionId: question.id, html: answersHtml });
    onChange({ ...question, options: answersHtml ? options.map(option => ({ ...option, text: toHtmlContent(option.text) })) : options });
  };
  // updates the question's title text
  const setTitle = (v: string) => onChange({ ...question, title: v });
  const setPoints = (v: string) => onChange({ ...question, points: Number(v) || 0 });
  const setDescription = (v: string) => onChange({ ...question, description: v });

  const setCorrect = (id: string) =>
    changeOptions(question.options.map((o) => ({ ...o, isCorrect: o.id === id })));

  const setOptionText = (id: string, text: string) =>
    changeOptions(question.options.map((o) => (o.id === id ? { ...o, text } : o)));

  const removeOption = (id: string) =>
    changeOptions(question.options.filter((o) => o.id !== id));

  const addOption = () =>
    changeOptions([...question.options, { id: crypto.randomUUID(), text: answersHtml ? withHtmlContent('') : '', isCorrect: false }]);
  
  return (
    <div className="flex flex-col gap-4">
      {/* Title and Points row */}
        <div className="flex flex-wrap items-end gap-3">
          {/* Editable question title */}
          <div className="min-w-0 flex-[1_1_12rem]">
            <label
              className="block text-[13px] font-medium mb-2"
              style={{ color: "var(--color-base-content)" }}
            >
              Question Title
            </label>
            <input
              type="text"
              aria-label="Question title"
              value={question.title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border text-[14px] outline-none"
              style={{
                backgroundColor: "var(--color-base-100)",
                borderColor: "var(--color-base-300)",
                color: "var(--color-base-content)",
                fontFamily: "inherit",
              }}
            />
          </div>

          {/* Points */}
          <div>
            <label
              className="block text-[13px] font-medium mb-2"
              style={{ color: "var(--color-base-content)" }}
            >
              Points
            </label>
            <input
              type="number"
              aria-label="Points"
              value={question.points}
              onChange={(e) => setPoints(e.target.value)}
              className="w-24 rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--color-base-100)",
                borderColor: "var(--color-base-300)",
                color: "var(--color-base-content)",
                fontFamily: "inherit",
              }}
            />
          </div>
        </div>

      {/* Problem description */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {onPreviewRendered && <button type="button" onClick={onPreviewRendered} className="text-xs font-semibold cursor-pointer border-none bg-transparent" style={{ color: "var(--color-secondary)" }}>
            Preview Rendered
          </button>}
        </div>
        <QuestionContentEditor
          key={`${question.id}:prompt`}
          label="Prompt"
          value={question.description}
          onChange={setDescription}
          rows={3}
        />
      </div>

      {/* Options */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium">Answer options</p>
          <div role="group" aria-label="Answer options format" className="flex gap-1 rounded-lg bg-stone-100 p-1">
            {['Plain text', 'HTML'].map((label, index) => <button key={label} type="button" aria-pressed={answersHtml === Boolean(index)}
              className={`rounded-md px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#465a3b] ${answersHtml === Boolean(index) ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}
              onClick={() => {
                if (index && !answersHtml) { setEmptyFormat({ questionId: question.id, html: true }); onChange({ ...question, options: question.options.map(option => ({ ...option, text: toHtmlContent(option.text) })) }); }
                else if (!index && answersHtml) setPlainConversionFor(question.id);
              }}>{label}</button>)}
          </div>
          <p className="w-full text-xs text-stone-500">One format applies to all answer choices.</p>
        </div>
        <div className="flex flex-col gap-2.5">
          {question.options.map((opt, index) => (
            <div
              key={opt.id}
              className="flex min-w-0 flex-wrap items-start gap-2 rounded-lg border px-3 py-3 sm:flex-nowrap"
              style={{
                backgroundColor: opt.isCorrect ? "var(--color-base-200)" : "var(--color-base-100)",
                borderColor: opt.isCorrect ? "var(--color-secondary)" : "var(--color-base-300)",
              }}
            >
              <button type="button" aria-label={`Mark option ${index + 1} correct`} aria-pressed={opt.isCorrect} onClick={() => setCorrect(opt.id)} className="flex-shrink-0 cursor-pointer border-none bg-transparent p-0">
                {opt.isCorrect
                  ? <CircleDot size={20} style={{ color: "var(--color-secondary)" }} />
                  : <Circle size={20} style={{ color: "var(--color-base-content)", opacity: 0.35 }} />}
              </button>
              <div className="order-1 min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto"><QuestionContentEditor key={answerFormat} format={answerFormat} label={`Answer option ${index + 1}`} value={opt.text} onChange={text => setOptionText(opt.id, text)} rows={2} /></div>
              {opt.isCorrect && (
                <span className="text-xs font-semibold" style={{ color: "var(--color-secondary)" }}>
                  Correct
                </span>
              )}
              <button type="button" aria-label={`Remove option ${index + 1}`} onClick={() => removeOption(opt.id)} className="ml-auto flex-shrink-0 cursor-pointer border-none bg-transparent p-0 transition-opacity hover:opacity-60 sm:ml-0" style={{ color: "var(--color-base-content)", opacity: 0.4 }}>
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={addOption}
          className="flex items-center gap-1.5 mt-3 px-4 py-2 rounded-lg border text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-70"
          style={{ borderColor: "var(--color-secondary)", color: "var(--color-secondary)", backgroundColor: "transparent" }}
        >
          <Plus size={14} />
          Add Option
        </button>
      </div>
      <ExamConfirmDialog isOpen={plainConversionFor === question.id} title="Switch all answers to plain text?"
        message="This removes formatting and diagrams from every answer choice, keeping their text. The question prompt keeps its current format. Cancel to keep the HTML answers."
        confirmLabel="Use plain text for all answers" isProcessing={false} error={null}
        onConfirm={() => { setEmptyFormat({ questionId: question.id, html: false }); onChange({ ...question, options: question.options.map(option => ({ ...option, text: questionContentText(option.text) })) }); setPlainConversionFor(null); }}
        onCancel={() => setPlainConversionFor(null)} />
    </div>
  );
}
