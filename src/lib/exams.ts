import { supabase } from "@/integrations/supabase/client";
import { examDateColumns, MAX_EXAM_DATES } from "@/lib/exam-dates";
import { examLabel, planningDates, type TimetableExam } from "@/lib/exam-timetable";

export type ExamKind = "mock" | "final" | "untagged";

export type Exam = {
  id: string;
  plan_id: string;
  subject_id: string;
  paper_no: number;
  kind: ExamKind;
  label: string;
  exam_date: string;
  official_exam_id: string | null;
  verified: boolean;
  all_topics: boolean;
  topic_ids: string[];
};

export type OfficialExam = {
  id: string;
  subject_id: string;
  exam_board: string;
  tier: string | null;
  paper: string;
  series: string;
  exam_date: string;
};

export { MAX_EXAM_DATES };

/** Papers a subject can have on the exam timetable (AQA Combined Science has six). */
export const MAX_PAPERS = 8;

export async function fetchExams(planId: string): Promise<Exam[]> {
  const { data, error } = await supabase
    .from("exams")
    .select(
      "id, plan_id, subject_id, paper_no, kind, label, exam_date, official_exam_id, verified, all_topics, exam_topics(plan_topic_id)",
    )
    .eq("plan_id", planId)
    .order("exam_date");
  if (error) throw error;
  return (data ?? []).map((row) => {
    const { exam_topics, ...rest } = row as typeof row & {
      exam_topics: Array<{ plan_topic_id: string }> | null;
    };
    return {
      ...(rest as Omit<Exam, "topic_ids">),
      kind: rest.kind as ExamKind,
      topic_ids: (exam_topics ?? []).map((t) => t.plan_topic_id),
    };
  });
}

export async function fetchOfficialExams(): Promise<OfficialExam[]> {
  const { data, error } = await supabase
    .from("official_exams")
    .select("id, subject_id, exam_board, tier, paper, series, exam_date")
    .order("exam_date");
  if (error) throw error;
  return (data ?? []) as OfficialExam[];
}

export type ExamInput = {
  id?: string;
  subject_id: string;
  paper_no: number;
  kind: ExamKind;
  label: string;
  exam_date: string;
  official_exam_id: string | null;
  verified: boolean;
  all_topics: boolean;
  topic_ids: string[];
};

/** Writes the old per-subject date columns so print, share and countdown keep working. */
export async function syncColumns(planId: string, subjectId: string) {
  const { data } = await supabase
    .from("exams")
    .select("exam_date")
    .eq("plan_id", planId)
    .eq("subject_id", subjectId)
    .order("exam_date");
  const dates = (data ?? []).map((row) => row.exam_date as string);
  await supabase
    .from("plan_subjects")
    .update(examDateColumns(planningDates(dates)))
    .eq("plan_id", planId)
    .eq("subject_id", subjectId);
}

/** Replaces one subject's exams (up to MAX_PAPERS papers) and their topic scope. */
export async function saveSubjectExams(planId: string, subjectId: string, exams: ExamInput[]) {
  const { data: current } = await supabase
    .from("exams")
    .select("id")
    .eq("plan_id", planId)
    .eq("subject_id", subjectId);
  const keep = new Set(exams.map((e) => e.id).filter(Boolean));
  const remove = (current ?? []).map((r) => r.id).filter((id) => !keep.has(id));
  if (remove.length) {
    const { error } = await supabase.from("exams").delete().in("id", remove);
    if (error) throw error;
  }

  for (const exam of exams.slice(0, MAX_PAPERS)) {
    if (!exam.exam_date) continue;
    const row = {
      plan_id: planId,
      subject_id: subjectId,
      paper_no: exam.paper_no,
      kind: exam.kind,
      label: exam.label,
      exam_date: exam.exam_date,
      official_exam_id: exam.official_exam_id,
      verified: exam.verified,
      all_topics: exam.all_topics,
    };
    let id = exam.id;
    if (id) {
      const { error } = await supabase.from("exams").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("exams").insert(row).select("id").single();
      if (error) throw error;
      id = data.id;
    }
    await supabase.from("exam_topics").delete().eq("exam_id", id);
    if (!exam.all_topics && exam.topic_ids.length) {
      const { error } = await supabase
        .from("exam_topics")
        .insert(exam.topic_ids.map((plan_topic_id) => ({ exam_id: id!, plan_topic_id })));
      if (error) throw error;
    }
  }
  await syncColumns(planId, subjectId);
}

/**
 * When dates are edited the old way (setup / Edit plan), make the exams list match:
 * new dates arrive untagged, removed dates are dropped.
 */
export async function syncExamsFromColumns(planId: string) {
  const [{ data: subjects }, { data: exams }] = await Promise.all([
    supabase
      .from("plan_subjects")
      .select("subject_id, exam_date, exam_date_2, exam_date_3")
      .eq("plan_id", planId),
    supabase.from("exams").select("id, subject_id, exam_date, kind, verified").eq("plan_id", planId),
  ]);
  const existing = exams ?? [];
  const inserts: Array<{ plan_id: string; subject_id: string; paper_no: number; exam_date: string }> = [];
  const keepIds = new Set<string>();
  for (const row of subjects ?? []) {
    const dates = [row.exam_date, row.exam_date_2, row.exam_date_3].filter(Boolean) as string[];
    dates.forEach((date, i) => {
      const match = existing.find((e) => e.subject_id === row.subject_id && e.exam_date === date);
      if (match) keepIds.add(match.id);
      else inserts.push({ plan_id: planId, subject_id: row.subject_id, paper_no: i + 1, exam_date: date });
    });
  }
  // Confirmed final papers (e.g. added from the official timetable) stay while their subject
  // still has dates: the plan only keeps three dates, but a subject can have more papers.
  const withDates = new Set(
    (subjects ?? [])
      .filter((row) => row.exam_date || row.exam_date_2 || row.exam_date_3)
      .map((row) => row.subject_id),
  );
  for (const e of existing) {
    if (e.kind === "final" && e.verified && withDates.has(e.subject_id)) keepIds.add(e.id);
  }
  const remove = existing.filter((e) => !keepIds.has(e.id)).map((e) => e.id);
  if (remove.length) await supabase.from("exams").delete().in("id", remove);
  if (inserts.length) await supabase.from("exams").insert(inserts);
}

/** Official timetable papers as confirmed final exams, ready for saveSubjectExams. */
export function timetableExamInputs(subjectId: string, exams: TimetableExam[]): ExamInput[] {
  return exams.slice(0, MAX_PAPERS).map((exam, i) => ({
    subject_id: subjectId,
    paper_no: i + 1,
    kind: "final" as ExamKind,
    label: examLabel(exam),
    exam_date: exam.date,
    official_exam_id: null,
    verified: true,
    all_topics: true,
    topic_ids: [],
  }));
}

/**
 * Puts a subject's official timetable papers into a plan as confirmed finals. Mocks the
 * student added stay; any earlier finals and undated/untagged entries are replaced.
 */
export async function applyTimetableExams(planId: string, subjectId: string, exams: TimetableExam[]) {
  if (!exams.length) return;
  const mocks = (await fetchExams(planId)).filter((e) => e.subject_id === subjectId && e.kind === "mock");
  const finals = timetableExamInputs(subjectId, exams);
  const list: ExamInput[] = [...mocks, ...finals]
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
    .map((e, i) => ({ ...e, paper_no: i + 1 }));
  await saveSubjectExams(planId, subjectId, list);
}

/**
 * Links the student's saved exams to a new plan. Exams are kept when a plan is deleted
 * (they're the student's, not the plan's), so mocks and other exams carry on into the next
 * plan. Subjects are matched by id, or by name if the subject was re-added. Finals are only
 * linked where the plan has no official papers for that subject yet, so nothing doubles up.
 * Returns how many exams were linked.
 */
export async function linkSavedExams(planId: string): Promise<number> {
  // exams.plan_id is nullable since migration 0016; older generated types don't know that.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [{ data: planSubjects }, { data: saved }, { data: current }] = await Promise.all([
    supabase.from("plan_subjects").select("subject_id, subjects(name)").eq("plan_id", planId),
    db.from("exams").select("id, subject_id, kind, exam_date, subjects(name)").is("plan_id", null),
    supabase.from("exams").select("subject_id, kind, exam_date").eq("plan_id", planId),
  ]);
  type Row = { id: string; subject_id: string; kind: string; exam_date: string; subjects: { name: string } | null };
  const subjects = (planSubjects ?? []) as Array<{ subject_id: string; subjects: { name: string } | null }>;
  if (!subjects.length || !saved?.length) return 0;
  const byName = new Map(subjects.map((s) => [(s.subjects?.name ?? "").toLowerCase(), s.subject_id]));
  const ids = new Set(subjects.map((s) => s.subject_id));
  const existing = [...(current ?? [])] as Array<{ subject_id: string; kind: string; exam_date: string }>;
  const touched = new Set<string>();
  let linked = 0;
  for (const exam of saved as Row[]) {
    const target = ids.has(exam.subject_id)
      ? exam.subject_id
      : byName.get((exam.subjects?.name ?? "").toLowerCase());
    if (!target) continue;
    const mine = existing.filter((e) => e.subject_id === target);
    if (mine.some((e) => e.exam_date === exam.exam_date)) continue;
    if (exam.kind === "final" && mine.some((e) => e.kind === "final")) continue;
    const { error } = await db
      .from("exams")
      .update({ plan_id: planId, subject_id: target, all_topics: true })
      .eq("id", exam.id);
    if (error) continue;
    existing.push({ subject_id: target, kind: exam.kind, exam_date: exam.exam_date });
    touched.add(target);
    linked++;
  }
  for (const subjectId of touched) await syncColumns(planId, subjectId);
  return linked;
}

export function examKindLabel(kind: ExamKind) {
  if (kind === "mock") return "Mock";
  if (kind === "final") return "Final";
  return "Untagged";
}
