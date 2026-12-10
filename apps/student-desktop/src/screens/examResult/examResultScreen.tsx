import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Lock, XCircle } from "lucide-react";
import { AppHeader } from "../../components/layout/appHeader";
import { useExamResultDetails } from "../../hooks/useExamResultDetails";
import { useRouterLogic } from "../../router/routerLogic";
import { useExamSessionStore } from "../../stores/useExamSessionStore";
import type { ExamResultScreenProps, ResultMetric } from "./examResultScreen.types";

function formatDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  return [Math.floor(value / 3600), Math.floor(value % 3600 / 60), value % 60]
    .map(part => String(part).padStart(2, "0")).join(":");
}

export function ExamResultScreen({ examTitle, courseCode, completedDate, sessionId, passed,
  finalScore, maxScore, metrics, onReturnToDashboard }: ExamResultScreenProps) {
  const navigateTo = useRouterLogic(state => state.navigateTo);
  const origin = useRouterLogic(state => state.reviewOrigin);
  const storedSessionId = useExamSessionStore(state => state.sessionId);
  const id = sessionId ?? storedSessionId;
  const { details, isLoading, error, retry } = useExamResultDetails(id);
  const returnToHistory = () => {
    if (origin === "dashboard") onReturnToDashboard?.();
    navigateTo(origin);
  };
  const returnButton = <button type="button" onClick={returnToHistory} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-stone-700 hover:bg-stone-200 focus-visible:outline-2 focus-visible:outline-blue-800">
    <ArrowLeft size={16} aria-hidden="true" />{origin === "archive" ? "Archive" : "Dashboard"}
  </button>;

  if (isLoading || error || !details) return (
    <div className="flex h-screen flex-col bg-[var(--bg-app)] text-stone-900 [&>header]:shrink-0">
      <AppHeader showSessionBadge={false} />
      <main className="mx-auto w-full max-w-3xl p-5 sm:p-8">
        {returnButton}
        <div className="mt-8 rounded-xl border border-stone-200 bg-white p-6" role={error ? "alert" : "status"}>
          <p>{isLoading ? "Loading exam result…" : error ?? "Choose a completed exam from Dashboard or Archive."}</p>
          {error && <button type="button" onClick={retry} className="mt-4 rounded-lg border border-stone-300 px-4 py-2 text-sm">Retry result</button>}
        </div>
      </main>
    </div>
  );

  const score = finalScore ?? details.finalScore;
  const maximum = maxScore ?? details.maxScore;
  const percentage = maximum > 0 ? score / maximum * 100 : 0;
  const hasPassMark = details.passMark > 0;
  const didPass = passed ?? (maximum > 0 && percentage >= details.passMark);
  const completed = details.submittedAt ? new Date(details.submittedAt) : null;
  const dateLabel = completedDate ?? (completed && Number.isFinite(completed.getTime())
    ? completed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Submission time unavailable");
  const elapsed = details.submittedAt ? (Date.parse(details.submittedAt) - Date.parse(details.joinedAt)) / 1000 : 0;
  const timeTaken = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const displayMetrics: ResultMetric[] = metrics ?? [
    { label: "Questions earning points", value: `${details.correctCount} of ${details.totalQuestions}`, subtext: "Includes questions with partial credit" },
    { label: "Time taken", value: formatDuration(timeTaken), subtext: `${details.durationMinutes} minutes allotted${details.overtimeSeconds > 0 ? ` · ${formatDuration(details.overtimeSeconds)} overtime` : ""}` },
  ];

  return (
    <div className="flex h-screen flex-col overflow-y-auto bg-[var(--bg-app)] text-stone-900 [&>header]:shrink-0">
      <AppHeader showSessionBadge={false} />
      <main className="mx-auto w-full max-w-3xl px-4 pb-10 pt-4 sm:px-8 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-widest text-stone-500">Completed assessment</p>
          {returnButton}
        </div>
        <div className="mt-6 text-center">
          <span className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${!hasPassMark || didPass ? "bg-[#e9eee3] text-[#36542b]" : "bg-red-50 text-red-800"}`}>
            {!hasPassMark || didPass ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
            {!hasPassMark ? "Completed" : didPass ? "Passed" : "Not passed"}
          </span>
          <h1 className="mt-3 break-words text-2xl font-semibold">{examTitle ?? details.examTitle}</h1>
          <p className="mt-2 break-words text-sm text-stone-500">{courseCode ?? details.examCode} · {dateLabel}</p>
        </div>
        <section aria-label="Final score" className="mx-auto mt-6 max-w-lg rounded-xl border border-stone-200 bg-white p-6 text-center sm:p-8">
          <h2 className="text-xs font-medium uppercase tracking-widest text-stone-500">Final score</h2>
          <p className="mt-3"><strong className="text-5xl font-semibold tracking-tight">{score}</strong><span className="ml-2 text-base text-stone-500">/ {maximum} points</span></p>
          <p className="mt-3 text-sm text-stone-600">{Math.round(percentage)}% · {hasPassMark ? `Pass mark ${details.passMark}%` : "No minimum pass mark"}</p>
          <div role="meter" aria-label="Final score percentage" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.min(100, percentage))} aria-valuetext={`${score} of ${maximum} points`}
            className="mt-5 h-2 overflow-hidden rounded-full bg-stone-100">
            <div className={`h-full rounded-full ${!hasPassMark || didPass ? "bg-[#465a3b]" : "bg-red-700"}`} style={{ width: `${Math.max(0, Math.min(100, percentage))}%` }} />
          </div>
        </section>
        <dl className="mx-auto my-7 grid max-w-lg grid-cols-1 gap-6 text-center sm:grid-cols-2">
          {displayMetrics.map(metric => <div key={metric.label} className="min-w-0">
            <dt className="text-xs text-stone-500">{metric.label}</dt>
            <dd className="mt-1 break-words text-lg font-semibold">{metric.value}</dd>
            <dd className="mt-1 whitespace-pre-line text-xs text-stone-500">{metric.subtext}</dd>
          </div>)}
        </dl>
        <details className="border-y border-stone-200 py-1">
          <summary className="cursor-pointer py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-800">Score details</summary>
          <dl className="space-y-3 pb-4 text-sm">
            <div className="flex justify-between gap-4"><dt>Graded score after deductions</dt><dd className="shrink-0 tabular-nums">{details.totalScore} pts</dd></div>
            <div className="flex justify-between gap-4"><dt>Teacher adjustment</dt><dd className="shrink-0 tabular-nums">{details.scoreAdjustment > 0 ? "+" : ""}{details.scoreAdjustment} pts</dd></div>
            {details.adjustmentReason && <div><dt className="text-xs font-medium text-stone-500">Adjustment reason</dt><dd className="mt-1 whitespace-pre-wrap break-words">{details.adjustmentReason}</dd></div>}
            {details.overtimeSeconds > 0 && <div className="flex justify-between gap-4"><dt className="flex items-start gap-2"><Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Overtime deduction (included in graded score)</dt><dd className="shrink-0 tabular-nums">{details.overtimeDeduction} pts</dd></div>}
            <div className="flex justify-between gap-4 border-t border-stone-200 pt-3 font-semibold"><dt>Final score</dt><dd className="shrink-0 tabular-nums">{score} / {maximum}</dd></div>
          </dl>
        </details>
        <div className="mt-7 flex flex-col items-center gap-3 text-center">
          {details.allowReview ? <button type="button" onClick={() => {
            if (id && id !== useExamSessionStore.getState().sessionId) useExamSessionStore.getState().setSessionId(id);
            navigateTo("examReview");
          }} className="flex items-center justify-center gap-2 rounded-lg bg-[#101828] px-5 py-3 text-sm font-semibold text-white hover:bg-[#25334a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
            Start answer review <ArrowRight size={16} aria-hidden="true" />
          </button> : <p className="flex items-start justify-center gap-2 text-sm text-stone-600"><Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Your teacher has not enabled answer review for this exam.</p>}
        </div>
      </main>
    </div>
  );
}
