import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, UserPlus } from "lucide-react";
import { examPrimary, examSecondary } from "../../components/examLibrary/examDialog";
import { TeacherHeader } from "../../components/layout/teacherHeader";
import { TeacherSidebar } from "../../components/layout/teacherSidebar";
import { Pagination } from "../../components/shared/pagination";
import { StudentSearchInput } from "../../components/shared/studentSearchInput";
import type { StudentSortBy } from "../../components/shared/studentSearchInput";
import { EnrollStudentModal } from "../../components/subjectsClasses/enrollStudentModal";
import { usePagination } from "../../hooks/usePagination";
import { useToast } from "../../hooks/useToast";
import {
  enrollTeacherClassStudent,
  getTeacherClasses,
  getTeacherClassRoster,
  searchTeacherEnrollmentStudents,
  type TeacherClass,
} from "../../services/myClassesService";
import type { StudentOption } from "../../services/subjectsClassesService";
import { useAuthStore } from "../../store/useAuthStore";

const panel = "overflow-hidden rounded-xl border border-[var(--color-base-300)] bg-[var(--color-base-100)]";
const row = "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-base-300)] px-4 py-3 last:border-b-0";

type LoadResult<T> = { data: T; error?: never } | { error: string; data?: never };

function ClassRoster({ classInfo, onBack }: { classInfo: TeacherClass; onBack: () => void }) {
  const [result, setResult] = useState<LoadResult<StudentOption[]> | null>(null);
  const [revision, setRevision] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterSortBy, setRosterSortBy] = useState<StudentSortBy>("name");
  const { showToast } = useToast();
  const classId = classInfo.id;
  const normalizedSearch = rosterSearch.trim().toLowerCase();
  const matchingStudents = (result?.data ?? [])
    .filter((student) => student.fullName.toLowerCase().includes(normalizedSearch) || student.idNumber.toLowerCase().includes(normalizedSearch))
    .sort((a, b) => rosterSortBy === "name"
      ? a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" })
      : a.idNumber.localeCompare(b.idNumber, undefined, { numeric: true, sensitivity: "base" }));
  const roster = usePagination(matchingStudents, 10, `${normalizedSearch}:${rosterSortBy}`);

  useEffect(() => {
    let cancelled = false;
    getTeacherClassRoster(classId).then(
      (data) => { if (!cancelled) setResult({ data }); },
      (error: Error) => { if (!cancelled) setResult({ error: error.message }); },
    );
    return () => { cancelled = true; };
  }, [classId, revision]);

  const searchStudents = useCallback(
    (term: string) => searchTeacherEnrollmentStudents(classId, term),
    [classId],
  );

  function reloadRoster() {
    setResult(null);
    setRevision((current) => current + 1);
  }

  async function enroll(student: StudentOption) {
    setIsSaving(true);
    setEnrollError(null);
    try {
      await enrollTeacherClassStudent(classId, student.id);
      setIsOpen(false);
      reloadRoster();
      showToast(`${student.fullName} enrolled in ${classInfo.name}.`);
    } catch (error) {
      setEnrollError(error instanceof Error ? error.message : "Could not enroll the student.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 -mt-5 bg-[var(--color-base-200)] px-4 py-3 sm:-mx-8 sm:px-8">
        <button type="button" className={examSecondary} onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to My Classes
        </button>
      </div>
      <div>
        <h2 className="mt-4 text-lg font-semibold wrap-anywhere">{classInfo.name}</h2>
        <p className="mt-0.5 text-sm text-stone-600 wrap-anywhere">
          {[classInfo.subjectName, classInfo.code, classInfo.archived ? "Archived" : null].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-4">
          <StudentSearchInput value={rosterSearch} onChange={setRosterSearch} sortBy={rosterSortBy} onSortByChange={setRosterSortBy} />
        </div>
      </div>
      <section className={panel} aria-labelledby="my-class-roster-heading">
        <div className={`${row} items-end`}>
          <div>
            <h3 id="my-class-roster-heading" className="text-sm font-semibold">Class roster</h3>
            {result?.data && <p className="text-xs text-stone-600">{result.data.length} enrolled</p>}
          </div>
          {!classInfo.archived && (
            <button type="button" className={examPrimary} onClick={() => {
              setEnrollError(null);
              setIsOpen(true);
            }}>
              <UserPlus size={15} aria-hidden="true" /> Enroll student
            </button>
          )}
        </div>
        {!result && <p role="status" className="px-4 py-3 text-sm">Loading students…</p>}
        {result?.error && (
          <div className={row}>
            <p role="alert" className="text-sm text-red-700">{result.error}</p>
            <button type="button" className={examSecondary} onClick={reloadRoster}>Retry</button>
          </div>
        )}
        {result?.data && result.data.length === 0 && (
          <p className="px-4 py-3 text-sm">No students are enrolled in this class yet.</p>
        )}
        {result?.data && result.data.length > 0 && matchingStudents.length === 0 && (
          <p className="px-4 py-3 text-sm">No students match “{rosterSearch.trim()}”.</p>
        )}
        {roster.items.length > 0 && (
          <ul aria-label="Enrolled students">
            {roster.items.map((student) => (
              <li key={student.id} className={row}>
                <span className="text-sm font-medium wrap-anywhere">{student.fullName}</span>
                <span className="text-xs text-stone-600 tabular-nums">{student.idNumber}</span>
              </li>
            ))}
          </ul>
        )}
        {roster.pageCount > 1 && <Pagination label="Class roster pages" {...roster} />}
      </section>
      <EnrollStudentModal
        isOpen={isOpen}
        classTitle={classInfo.name}
        classCode={classInfo.code}
        isSaving={isSaving}
        error={enrollError}
        onClose={() => setIsOpen(false)}
        onSearch={searchStudents}
        onSubmit={(student) => void enroll(student)}
      />
    </>
  );
}

function MyClassesContent({ teacherId }: { teacherId: string }) {
  const [result, setResult] = useState<LoadResult<TeacherClass[]> | null>(null);
  const [revision, setRevision] = useState(0);
  const [selectedClass, setSelectedClass] = useState<TeacherClass | null>(null);
  const groupedClasses = (result?.data ?? []).reduce<Array<{ subject: string; classes: TeacherClass[] }>>((groups, classInfo) => {
    const subject = classInfo.subjectName ?? "Other classes";
    const existing = groups.find((group) => group.subject === subject);
    if (existing) existing.classes.push(classInfo);
    else groups.push({ subject, classes: [classInfo] });
    return groups;
  }, []).sort((a, b) => a.subject.localeCompare(b.subject, undefined, { sensitivity: "base" }));

  useEffect(() => {
    let cancelled = false;
    getTeacherClasses(teacherId).then(
      (data) => { if (!cancelled) setResult({ data }); },
      (error: Error) => { if (!cancelled) setResult({ error: error.message }); },
    );
    return () => { cancelled = true; };
  }, [teacherId, revision]);

  if (selectedClass) {
    return <ClassRoster key={selectedClass.id} classInfo={selectedClass} onBack={() => setSelectedClass(null)} />;
  }

  return (
    <section aria-label="Assigned classes">
      {!result && <p role="status" className="px-4 py-3 text-sm">Loading classes…</p>}
      {result?.error && (
        <div className={`${panel} ${row}`}>
          <p role="alert" className="text-sm text-red-700">{result.error}</p>
          <button type="button" className={examSecondary} onClick={() => {
            setResult(null);
            setRevision((current) => current + 1);
          }}>Retry</button>
        </div>
      )}
      {result?.data && result.data.length === 0 && (
        <p className={`${panel} px-4 py-5 text-sm`}>You have no assigned classes yet.</p>
      )}
      {groupedClasses.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {groupedClasses.map(({ subject, classes: subjectClasses }) => (
            <article key={subject} className="overflow-hidden rounded-xl border border-[var(--color-base-300)] bg-[var(--color-base-100)]">
              <header className="flex items-center justify-between gap-3 border-b border-[var(--color-base-300)] px-4 py-4">
                <h2 className="text-sm font-semibold wrap-anywhere">{subject}</h2>
                <span className="shrink-0 text-xs text-stone-600">{subjectClasses.length} {subjectClasses.length === 1 ? "class" : "classes"}</span>
              </header>
              <ul aria-label={`${subject} classes`} className="space-y-2 p-3">
                {subjectClasses.map((classInfo) => (
                  <li key={classInfo.id}>
                    <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-[var(--color-base-300)] bg-[var(--color-base-200)] px-3 py-2 text-left transition-colors hover:border-[#465a3b] hover:bg-[var(--color-base-100)] focus-visible:outline-2 focus-visible:outline-[#465a3b]"
                      aria-label={`View roster for ${classInfo.name} (${classInfo.code})`}
                      onClick={() => setSelectedClass(classInfo)}>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium wrap-anywhere">{classInfo.name}</span>
                        <span className="block text-xs text-stone-600 wrap-anywhere">{classInfo.code}{classInfo.archived ? " · Archived" : ""}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-stone-600" />
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function MyClassesScreen() {
  const user = useAuthStore((state) => state.user);
  if (user?.role !== "teacher") return null;

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--color-base-200)] text-[var(--color-base-content)]">
      <TeacherSidebar activeItem="myClasses" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TeacherHeader title="My Classes" />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-8 sm:py-6">
            <MyClassesContent key={user.id} teacherId={user.id} />
          </div>
        </main>
      </div>
    </div>
  );
}
