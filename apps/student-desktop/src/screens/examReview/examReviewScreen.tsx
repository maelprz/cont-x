import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, X, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { AppHeader } from "../../components/layout/appHeader";
import { MultipleChoiceOptions } from "../../components/examQuestion/multipleChoiceOptions";
import { QuestionContent } from "../../components/examQuestion/questionContent";
import { useExamResultDetails } from "../../hooks/useExamResultDetails";
import { useSessionReview } from "../../hooks/useSessionReview";
import { useRouterLogic } from "../../router/routerLogic";
import type { ReviewItem } from "../../services/examService";
import { useExamSessionStore } from "../../stores/useExamSessionStore";

const navigationButton = "flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 disabled:opacity-40 disabled:cursor-not-allowed";

function WrittenAnswers({ item }: { item: ReviewItem }) {
  const answerStyle = "rounded-lg border p-4 min-w-0";
  const textStyle = "mt-2 whitespace-pre-wrap wrap-break-word text-sm";
  const isFitb = item.type === "fitb";
  return (
    <div className={`mt-6 grid gap-3 ${item.type === "coding" ? "lg:grid-cols-2" : ""}`}>
      <section className={`${answerStyle} border-stone-200 bg-stone-50`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Your answer</h3>
          {isFitb && <span className="text-xs text-stone-600">{item.score} / {item.maxPoints} points</span>}
        </div>
        <pre className={textStyle}>{item.answerText?.trim() ? item.answerText : "No answer provided"}</pre>
      </section>
      <section className={`${answerStyle} border-[var(--border-primary)] bg-white`}>
        <h3 className="text-sm font-semibold">{item.type === "coding" ? "Reference solution" : "Accepted answers"}</h3>
        {item.correctAnswers.length > 0
          ? item.correctAnswers.map((answer, index) => <pre key={index} className={textStyle}>{answer}</pre>)
          : <p className="mt-2 text-sm">No reference answer provided.</p>}
      </section>
    </div>
  );
}

function VisibleCodingTests({ item }: { item: ReviewItem }) {
  const review = item.codingReview;
  const tests = review?.tests ?? [];
  const recorded = tests.filter((test) => test.passed !== null);
  const passed = recorded.filter((test) => test.passed).length;
  return (
    <section className="mt-6" aria-label="Visible test case results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Visible test cases</h3>
        {recorded.length > 0 && <p className="text-sm">{passed} / {recorded.length} passed</p>}
      </div>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">Results for your final submitted code. Hidden test cases are excluded from this breakdown.</p>
      {review?.status === 'compile_error' && <p className="mt-3 text-sm text-red-700">Your submitted code did not compile. Test cases could not run.</p>}
      {review?.status === 'unanswered' && <p className="mt-3 text-sm">No code was submitted.</p>}
      {(!review || review.status === 'not_recorded') && <p className="mt-3 text-sm">Final test results were not recorded for this submission.</p>}
      {review && tests.length === 0 && <p className="mt-3 text-sm">No visible test cases are available.</p>}
      <div className="mt-3 grid gap-3">
        {tests.map((test, index) => (
          <article key={test.id} className={`rounded-lg border p-4 ${test.passed === true ? 'border-green-600 bg-green-50' : test.passed === false ? 'border-red-500 bg-red-50' : 'border-stone-200 bg-white'}`}>
            <div className="flex items-center justify-between gap-3 text-sm font-semibold">
              <h4>Test case {index + 1}</h4>
              <span className={`flex items-center gap-1 ${test.passed === true ? 'text-green-700' : test.passed === false ? 'text-red-700' : 'text-stone-600'}`}>
                {test.passed === true ? <Check size={16} /> : test.passed === false ? <X size={16} /> : null}
                {test.passed === true ? 'Passed' : test.passed === false ? test.timedOut ? 'Failed · Time limit exceeded' : 'Failed' : review?.status === 'compile_error' || review?.status === 'unanswered' ? 'Not run' : 'Not recorded'}
              </span>
            </div>
            <dl className="mt-4 grid gap-4 md:grid-cols-3 text-sm">
              {([['Input', test.input], ['Expected output', test.expectedOutput], ['Your output', test.actualOutput]] as const).map(([label, value]) => (
                <div key={label} className="min-w-0"><dt className="font-semibold">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words font-mono">{value === null ? 'Not recorded' : value === '' ? '(empty)' : value}</dd></div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ExamReviewScreen() {
  const sessionId = useExamSessionStore((state) => state.sessionId);
  return <SessionAnswerReview key={sessionId ?? "none"} sessionId={sessionId} />;
}

function SessionAnswerReview({ sessionId }: { sessionId: string | null }) {
  const reviewOrigin = useRouterLogic((state) => state.reviewOrigin);
  const navigateTo = useRouterLogic((state) => state.navigateTo);
  const { details, isLoading: loadingDetails, error: detailsError, retry: retryDetails } = useExamResultDetails(sessionId);
  const allowed = !loadingDetails && !detailsError && details?.allowReview === true;
  const { review, error: reviewError, retry } = useSessionReview(sessionId, allowed);
  const [questionIndex, setQuestionIndex] = useState(0);

  const items = allowed && review?.keysRevealed ? review.items : [];
  const index = Math.min(questionIndex, Math.max(0, items.length - 1));
  const item = items[index];
  const sections: { title: string; start: number; questions: { question: ReviewItem; position: number }[] }[] = [];
  items.forEach((question, position) => {
    const title = question.sectionTitle?.trim() || "Other questions";
    let section = sections[sections.length - 1];
    if (!section || section.title !== title) {
      section = { title, start: position, questions: [] };
      sections.push(section);
    }
    section.questions.push({ question, position });
  });
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const detailPane = useRef<HTMLElement>(null);
  const focusQuestion = useRef(false);
  const selectQuestion = (next: number) => {
    focusQuestion.current = true;
    setQuestionIndex(next);
  };
  useEffect(() => {
    if (!focusQuestion.current) return;
    focusQuestion.current = false;
    questionHeading.current?.focus({ preventScroll: true });
    detailPane.current?.scrollTo({ top: 0 });
  }, [item?.key]);

  let message = "No answers to show.";
  if (loadingDetails || (allowed && !review && !reviewError)) message = "Loading your answers...";
  else if (detailsError || reviewError) message = detailsError ?? reviewError ?? message;
  else if (!sessionId) message = "Choose an exam from Dashboard or Archive.";
  else if (!allowed) message = "Your teacher has not allowed answer review for this exam.";

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[var(--bg-app)] text-stone-900">
      <AppHeader showSessionBadge={false} />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <header className="mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => navigateTo(reviewOrigin)} className={navigationButton}><ArrowLeft size={16} aria-hidden="true" />{reviewOrigin === "archive" ? "Archive" : "Dashboard"}</button>
            <h1 className="text-lg font-semibold">Answer review</h1>
          </div>
          {details && <div className="flex w-full flex-wrap items-baseline justify-between gap-2 text-sm">
            <p className="min-w-0 break-words font-medium">{details.examTitle}</p>
            <p className="shrink-0 text-stone-500">{details.finalScore} / {details.maxScore} points · Read only</p>
          </div>}
        </header>
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pb-5 sm:px-6 md:min-h-0 md:flex-row">
        {items.length > 0 && <aside aria-label="Review questions" className="w-full shrink-0 rounded-xl border border-stone-200 bg-white p-3 md:w-60 md:overflow-y-auto">
          <h2 className="mb-3 px-2 text-sm font-semibold">Questions</h2>
          <nav aria-label="Choose a question" className="flex max-h-48 flex-col gap-3 overflow-y-auto md:max-h-none md:overflow-visible">
            {sections.map(section => <details open key={section.start} aria-label={section.title} className="group border-t border-stone-200 pt-3 first:border-0 first:pt-0">
              <summary className="mb-2 flex cursor-pointer list-none items-center justify-between gap-2 rounded px-2 py-1 text-xs font-semibold text-stone-600 focus-visible:outline-2 focus-visible:outline-blue-800 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 break-words">{section.title}</span>
                <ChevronDown size={14} aria-hidden="true" className="shrink-0 -rotate-90 group-open:rotate-0" />
              </summary>
              <div className="flex flex-col gap-1">
              {section.questions.map(({ question, position }) => <button key={question.key} type="button"
              aria-current={position === index ? "true" : undefined} onClick={() => selectQuestion(position)}
              className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-3 text-left text-xs focus-visible:outline-2 focus-visible:outline-blue-800 ${position === index ? "bg-blue-50 font-semibold text-blue-900" : "text-stone-600 hover:bg-stone-50"}`}>
              <span className="min-w-0 break-words">{position + 1}. {question.title || "Untitled question"}</span>
              <span className="shrink-0 tabular-nums">{question.score} / {question.maxPoints}</span>
              </button>)}
              </div>
            </details>)}
          </nav>
        </aside>}
        <main ref={detailPane} aria-label="Answer details" className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white p-4 sm:p-6 md:overflow-y-auto">
          {item ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                <p>{item.type === "mcq" ? "Multiple choice" : item.type === "coding" ? "Coding" : "Fill in the blank"} · Question {index + 1} of {items.length}</p>
                <p className="rounded-md bg-stone-100 px-2 py-1 font-semibold text-stone-700">{item.score} / {item.maxPoints} points</p>
              </div>
              {item.sectionTitle && <p className="mb-1 text-xs font-medium text-stone-500">{item.sectionTitle}</p>}
              <h2 ref={questionHeading} tabIndex={-1} className="break-words text-xl font-semibold leading-snug focus:outline-none">{item.title}</h2>
              {item.type === 'mcq' || item.type === 'coding' ? <QuestionContent value={item.prompt} className="mt-3 text-stone-600" /> : <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-600">{item.prompt}</p>}
              {item.type === "mcq" && item.options?.length ? (
                <>
                  <MultipleChoiceOptions options={item.options} selectedId={item.selectedOptionId} />
                  {!item.selectedOptionId && <p className="mt-3 text-sm text-[var(--text-secondary)]">No answer provided</p>}
                  {item.selectedOptionId && !item.options.some((option) => option.id === item.selectedOptionId) && (
                    <div className="mt-3 text-sm text-stone-600">Your answer:<QuestionContent value={item.answerText ?? ''} /></div>
                  )}
                </>
              ) : <WrittenAnswers item={item} />}
              {item.type === 'coding' && <VisibleCodingTests item={item} />}
              {item.pointDeduction > 0 && <p className="mt-4 text-sm text-stone-600">Question deductions: {item.pointDeduction} points (included in the score above).</p>}
            </>
          ) : (
            <div role={detailsError || reviewError ? "alert" : "status"} className="text-sm text-[var(--text-secondary)]">
              <p>{message}</p>
              {detailsError && <button type="button" onClick={retryDetails} className="mt-3 rounded-lg border border-stone-300 px-4 py-2">Retry result</button>}
              {reviewError && <button type="button" onClick={retry} className="mt-2 underline cursor-pointer">Retry review</button>}
            </div>
          )}
        </main>
        </div>
      </div>

      {items.length > 0 && (
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-stone-200 bg-[var(--bg-app)] px-4 py-3 sm:px-6">
          <button type="button" disabled={index === 0} onClick={() => selectQuestion(index - 1)} className={navigationButton}><ChevronLeft size={16} aria-hidden="true" />Previous</button>
          <span className="text-xs text-stone-500" aria-live="polite">Question {index + 1} of {items.length}</span>
          {index === items.length - 1 ? (
            <button type="button" onClick={() => navigateTo("examResult")} className={navigationButton}>View result</button>
          ) : (
            <button type="button" onClick={() => selectQuestion(index + 1)} className={navigationButton}>Next<ChevronRight size={16} aria-hidden="true" /></button>
          )}
        </footer>
      )}
    </div>
  );
}
