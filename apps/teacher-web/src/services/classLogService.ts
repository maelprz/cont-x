import { supabase } from "./supabaseClient";

export interface ClassLogEntry {
  id: string;
  class_id: string;
  class_exam_id: string | null;
  exam_title: string | null;
  occurred_at: string;
  actor_name: string;
  actor_id: string | null;
  target_name: string | null;
  target_user_id: string | null;
  event_type: string;
  outcome: "success" | "denied";
  summary: string;
  old_values: Record<string, unknown>;
  new_values: Record<string, unknown>;
}
export interface ClassLogFilters { search: string; event: string; outcome: string; from: string; to: string; classExamId: string; }
export interface ClassLogExam { id: string; title: string; }
export interface ClassLogPage { rows: ClassLogEntry[]; total: number; exams: ClassLogExam[]; }
export const CLASS_LOG_PAGE_SIZE = 50;

export async function getClassLogs(classId: string, filters: ClassLogFilters, offset = 0, signal?: AbortSignal): Promise<ClassLogPage> {
  let request = supabase.rpc("get_admin_class_logs", {
    p_class_id: classId, p_search: filters.search.trim(), p_event_type: filters.event || null,
    p_outcome: filters.outcome || null, p_from: filters.from ? new Date(filters.from).toISOString() : null,
    p_to: filters.to ? new Date(filters.to).toISOString() : null, p_limit: CLASS_LOG_PAGE_SIZE, p_offset: offset,
    p_class_exam_id: filters.classExamId || null,
  });
  if (signal) request = request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}
