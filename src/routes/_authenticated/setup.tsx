import { PremiumPage } from "@/components/PremiumPage";
import { supabase } from "@/integrations/supabase/client";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Check, Search, Upload } from "lucide-react";
import { toast } from "sonner";

import { useAuth, ensureProfile } from "@/hooks/useAuth";
import {
  createPlan,
  fetchSubjects,
  fetchPlanSubjects,
  fetchPlanTopics,
  regeneratePlanSessions,
  resolveSubjectId,
  savePlanSubjects,
  savePlanTopics,
  updatePlanSettings,
  type HolidayPeriod,
  type Intensity,
} from "@/lib/plan";
import { SESSION_LENGTHS, WEEK_DAYS } from "@/lib/subjects";
import { GCSE_SUBJECTS, SUBJECT_GROUPS, isTiered, type Tier } from "@/lib/gcse-subjects";
import { BOARD_INFO, boardsFor, specSource, specUnits } from "@/lib/board-topics";
import { extractTopicsFromDocument } from "@/lib/revision.functions";
import { DatePicker } from "@/components/DatePicker";
import { ExamDatesField } from "@/components/ExamDatesField";
import { ExamDateUpload } from "@/components/ExamDateUpload";
import { ExamBoardTimetable } from "@/components/ExamBoardTimetable";
import { planningDates, timetableBoard, timetableExams, timetableVariants, type TimetableBoard } from "@/lib/exam-timetable";
import { applyTimetableExams, linkSavedExams } from "@/lib/exams";
import { HolidayPlanner } from "@/components/HolidayPlanner";
import { IntensityField } from "@/components/IntensityField";
import { TopicConfidenceList } from "@/components/TopicConfidenceList";
import { AppShell } from "@/components/AppShell";
import { useActivePlan } from "@/hooks/useActivePlan";
import { useLibrary } from "@/hooks/useLibrary";
import { useTopicRatings } from "@/hooks/useTopicRatings";
import { topicLines as libraryTopicLines, withWholeTopicRatings, addSubject as addLibrarySubject, updateSubject as updateLibrarySubject, saveTopics as saveLibraryTopics, newKey } from "@/lib/library";
import { EditableTopicList, SUB_SEP, isSub, subLabel } from "@/components/planner/EditableTopicList";
import { fetchExcludedTopics, saveExcludedTopics } from "@/lib/plan";

import { JourneyProgress, SubjectConfidence, type JourneyStatus } from "@/components/planner/JourneyProgress";
import { daysToNextExam, priorityScore } from "@/lib/scheduling";


/** Longest plan allowed: a full school year. */
const MAX_WEEKS = 52;

export const Route = createFileRoute("/_authenticated/setup")({
  head: () => ({
    meta: [
      { title: "Set up your plan — RevPlan" },
      {
        name: "description",
        content:
          "Choose your GCSE subjects and tier, select topics, and set when and how often you can study.",
      },
      { property: "og:title", content: "Set up your plan — RevPlan" },
      {
        property: "og:description",
        content: "Pick subjects and tiers, choose topics, and generate your dated revision timetable.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (raw: Record<string, unknown>): { step?: number; from?: string; mode?: "edit" | "copy" } => ({
    ...(typeof raw["step"] === "number" ? { step: raw["step"] } : {}),
    ...(typeof raw["from"] === "string" ? { from: raw["from"] } : {}),
    ...(raw["mode"] === "edit" || raw["mode"] === "copy" ? { mode: raw["mode"] } : {}),
  }),
  component: () => (
    <PremiumPage feature="Your revision plan">
      <SetupPage />
    </PremiumPage>
  ),
});

type PlanKind = "quick" | "topic" | "personalised";
type RankedTopic = { key: string; subject: string; topic: string; rating: number | null; score: number; reason: string };
const DRAFT_KEY = "revplan.setupDraft.";

type Pick = { name: string; tier: Tier | null };
type DayConfig = { sessions: number; minutes: number };

const DEFAULT_DAY: DayConfig = { sessions: 3, minutes: 30 };
const FIRST_STAGE = [
  { step: 1, label: "Subjects and Exams" },
  { step: 4, label: "Exam dates" },
  { step: 3, label: "Study time" },
  { step: 8, label: "Confidence" },
  { step: 7, label: "Review" },
] as const;

type TopicSource = "spec" | "manual" | "upload" | "library" | "edited";

const OTHER_BOARD = "Other board";
/** Exam boards offered when picking a subject; the first three fill exam dates automatically. */
const BOARD_CHOICES: Array<{ value: string; label: string }> = [
  { value: "AQA", label: "AQA" },
  { value: "Edexcel (Pearson)", label: "Edexcel" },
  { value: "WJEC / Eduqas", label: "Eduqas" },
  { value: "OCR", label: "OCR" },
  { value: OTHER_BOARD, label: "Other" },
];

/** New subjects start on the exam-board list when there is one, otherwise they're typed in. */
function defaultSource(subjectName: string): TopicSource {
  return specUnits(subjectName).length ? "spec" : "manual";
}

/** Drafts saved before the DfE list was retired point at it; they now use the exam-board list. */
function savedSource(source: Record<string, TopicSource>, subjectName: string): TopicSource {
  const mode = source[subjectName];
  if (mode && (mode as string) !== "dfe") return mode;
  return defaultSource(subjectName);
}

function lengthLabel(n: number) {
  return n < 60 ? `${n} min` : n === 60 ? "1 hr" : `${n / 60} hr`;
}

/** A knowledge-checker sheet with gaps, left on this device by the standalone Knowledge Checker. */
type CheckerHandoff = { subject: string; topic: string; gaps: number };

function readCheckerHandoff(): CheckerHandoff | null {
  try {
    const raw = window.localStorage.getItem("revplan.knowledgeChecker");
    if (!raw) return null;
    const d = JSON.parse(raw) as { subject?: unknown; topic?: unknown; rows?: unknown };
    if (typeof d.subject !== "string" || typeof d.topic !== "string" || !Array.isArray(d.rows)) return null;
    const subject = d.subject.trim();
    const topic = d.topic.trim();
    if (!subject || !topic) return null;
    let gaps = 0;
    for (const row of d.rows as Array<{ gaps?: unknown }>) {
      if (typeof row?.gaps === "string") gaps += row.gaps.split("\n").filter((line) => line.replace(/^[•\s]+/, "").trim()).length;
    }
    return gaps > 0 ? { subject, topic, gaps } : null;
  } catch {
    return null;
  }
}

function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { plans } = useActivePlan();
  const subjectsQuery = useQuery({ queryKey: ["subjects"], queryFn: fetchSubjects });
  const subjects = subjectsQuery.data ?? [];
  const library = useLibrary();
  function librarySubject(subjectName: string) {
    return library.subjects.find((x) => x.name.trim().toLowerCase() === subjectName.trim().toLowerCase());
  }
  /** Library topics for a subject name, one line per sub-topic ("Number › Standard form"). */
  function libraryOptions(subjectName: string): string[] {
    return (librarySubject(subjectName)?.topics ?? []).flatMap(libraryTopicLines);
  }

  const routeSearch = Route.useSearch();
  /** First stage: 1 subjects, 4 exam dates, 3 study time, 8 confidence, 7 review. */
  const [step, setStepRaw] = useState(routeSearch.step === 2 ? 2 : 1);
  function setStep(n: number) {
    setStepRaw(n);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
      window.setTimeout(() => document.getElementById("step-card")?.focus(), 50);
    }
  }
  const [checkState, setCheckState] = useState<"todo" | "skipped" | "done">("todo");
  const [topicsVisited, setTopicsVisited] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  /** Subjects ticked off for this plan in Step 3 (kept in the list, not scheduled). */
  const [excludedSubjects, setExcludedSubjects] = useState<string[]>([]);
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [restored, setRestored] = useState(false);
  const [original, setOriginal] = useState<{ subjects: string[]; name: string; startDate: string; weeks: number; days: string; kind: PlanKind } | null>(null);
  const [preview, setPreview] = useState<{ kind: PlanKind; changes: string[]; completed: number } | null>(null);
  /** Quick plan: skip topics and confidence ratings. */
  const [picks, setPicks] = useState<Pick[]>([]);
  const [search, setSearch] = useState("");
  /** Ticked topics, keyed by subject name. */
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  /** Up to three selected topics per subject to schedule first. */
  const [priorities, setPriorities] = useState<Record<string, string[]>>({});
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  /** How each subject's topics come in: DfE list, typed by hand, or from a document. */
  const [source, setSource] = useState<Record<string, TopicSource>>({});
  const [manualText, setManualText] = useState<Record<string, string>>({});
  const [uploaded, setUploaded] = useState<Record<string, string[]>>({});
  const [parsing, setParsing] = useState<string | null>(null);

  const [customName, setCustomName] = useState("");
  /** Up to three optional exam dates per subject name. */
  const [examDates, setExamDates] = useState<Record<string, string[]>>({});
  /** Exam board and specification per subject name; known boards fill exam dates from the timetable. */
  const [boards, setBoards] = useState<Record<string, string>>({});
  const [variants, setVariants] = useState<Record<string, string>>({});

  /** Optional 1–5 confidence per subject name — only used when no topics are chosen. */
  const [confidences, setConfidences] = useState<Record<string, number | null>>({});
  /** Optional 1–5 confidence per topic, keyed by subject name then topic. */
  /** Ratings saved on "Rate my topics"; ones given here take priority. */
  const savedRatings = useTopicRatings();
  const ratingsFor = (subjectName: string): Record<string, number | null> => ({
    ...withWholeTopicRatings<number | null>(
      savedRatings.ratings[subjectName] ?? {},
      librarySubject(subjectName)?.topics ?? [],
    ),
    ...(topicRatings[subjectName] ?? {}),
  });
  const [topicRatings, setTopicRatings] = useState<Record<string, Record<string, number | null>>>(
    {},
  );
  const [intensity, setIntensity] = useState<Intensity | null>(null);
  const [holidays, setHolidays] = useState<HolidayPeriod[]>([]);


  const [name, setName] = useState("");
  const trimmedName = name.trim();
  const fromId = routeSearch.from;
  const editing = Boolean(fromId) && routeSearch.mode === "edit";
  const copying = Boolean(fromId) && routeSearch.mode === "copy";
  const sourcePlan = plans.find((p) => p.id === fromId) ?? null;
  const nameTaken = plans.some((p) => p.name.trim().toLowerCase() === trimmedName.toLowerCase() && !(editing && p.id === fromId));
  const nameError = !trimmedName ? "Give this plan a name so you can tell your plans apart." : nameTaken ? "You already have a plan with this name — choose a different one." : null;
  const [startDate, setStartDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [weeks, setWeeks] = useState(6);
  /** True until the student moves the slider: weeks then follow their exam dates. */
  const [weeksAuto, setWeeksAuto] = useState(true);
  const [dayConfigs, setDayConfigs] = useState<Record<string, DayConfig>>({
    Monday: { ...DEFAULT_DAY },
    Tuesday: { ...DEFAULT_DAY },
    Wednesday: { ...DEFAULT_DAY },
    Thursday: { ...DEFAULT_DAY },
  });
  const [generating, setGenerating] = useState(false);

  // Autosave the in-progress journey so refreshes and later visits resume.
  // Editing or copying an existing plan: load it into the journey from Step 1.
  useEffect(() => {
    if (!user || restored || !fromId) return;
    const p = plans.find((x) => x.id === fromId);
    if (!p) return;
    setRestored(true);
    void (async () => {
      try {
        const [subs, tops] = await Promise.all([fetchPlanSubjects(p.id), fetchPlanTopics(p.id)]);
        setPicks(subs.map((s) => ({ name: s.name, tier: (s.tier as Tier | null) ?? null })));
        setExamDates(Object.fromEntries(subs.map((s) => [s.name, s.exam_dates])));
        setConfidences(Object.fromEntries(subs.map((s) => [s.name, s.confidence])));
        const nameOf = (id: string) => subs.find((s) => s.id === id)?.name ?? "";
        const byName: Record<string, string[]> = {};
        const ratings: Record<string, Record<string, number | null>> = {};
        const prios: Record<string, string[]> = {};
        for (const t of tops) {
          const n = nameOf(t.subject_id);
          if (!n) continue;
          (byName[n] ??= []).push(t.topic);
          (ratings[n] ??= {})[t.topic] = t.confidence;
          if (t.is_priority) (prios[n] ??= []).push(t.topic);
        }
        setChosen(byName);
        setSource(Object.fromEntries(Object.keys(byName).map((n) => [n, "upload" as TopicSource])));
        setTopicRatings(ratings);
        setPriorities(prios);
        if (Object.keys(byName).length) setTopicsVisited(true);
        const left = await fetchExcludedTopics(p.id);
        for (const t of left) {
          const n = nameOf(t.subject_id);
          if (!n) continue;
          (byName[n] ??= []).push(t.topic);
          (ratings[n] ??= {})[t.topic] = t.confidence;
        }
        setExcluded(left.map((t) => `${nameOf(t.subject_id)}|||${t.topic}`));
        setSource(Object.fromEntries(Object.keys(byName).map((n) => [n, "edited" as TopicSource])));
        setOrder([...tops, ...left].map((t) => `${nameOf(t.subject_id)}|||${t.topic}`));
        setName(routeSearch.mode === "copy" ? `Copy of ${p.name}` : p.name);
        setStartDate(p.start_date);
        setWeeks(p.weeks);
        setWeeksAuto(false);
        const dp = p.day_plan?.length ? p.day_plan : p.study_days.map((day) => ({ day, sessions: p.sessions_per_day, minutes: p.session_length_minutes }));
        setDayConfigs(Object.fromEntries(dp.map((d) => [d.day, { sessions: d.sessions, minutes: d.minutes }])));
        setHolidays(p.holiday_periods ?? []);
        setIntensity(p.intensity_weeks && p.intensity_sessions_per_day ? { weeks: p.intensity_weeks, sessions: p.intensity_sessions_per_day } : null);
        setStepRaw(1);
        setOriginal({
          subjects: subs.map((s) => s.name),
          name: p.name,
          startDate: p.start_date,
          weeks: p.weeks,
          days: dp.map((d) => `${d.day}:${d.sessions}x${d.minutes}`).join(","),
          kind: ((p as { plan_type?: string }).plan_type ?? "quick") as PlanKind,
        });
      } catch {
        toast.error("We couldn't load that plan — try again.");
      }
    })();
  }, [user, restored, fromId, plans, routeSearch.mode]);

  useEffect(() => {
    if (!user || restored || fromId) return;
    setRestored(true);
    void (async () => {
    try {
      const { data: row } = await supabase.from("setup_drafts").select("data").eq("user_id", user.id).maybeSingle();
      const raw = window.localStorage.getItem(DRAFT_KEY + user.id);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d: any = row?.data && Object.keys(row.data as object).length ? row.data : raw ? JSON.parse(raw) : null;
      if (!d) return;
      if (d.picks?.length) setPicks(d.picks);
      if (d.chosen) setChosen(d.chosen);
      if (d.source) setSource(d.source);
      if (d.manualText) setManualText(d.manualText);
      if (d.uploaded) setUploaded(d.uploaded);
      if (d.examDates) setExamDates(d.examDates);
      if (d.boards) setBoards(d.boards);
      if (d.variants) setVariants(d.variants);
      if (d.confidences) setConfidences(d.confidences);
      if (d.topicRatings) setTopicRatings(d.topicRatings);
      if (d.priorities) setPriorities(d.priorities);
      if (d.dayConfigs) setDayConfigs(d.dayConfigs);
       if (d.startDate) setStartDate(d.startDate);
      if (d.weeks) setWeeks(d.weeks);
      if (d.weeksAuto === false) setWeeksAuto(false);
      if (d.name) setName(d.name);
      if (d.holidays) setHolidays(d.holidays);
      if (d.intensity !== undefined) setIntensity(d.intensity);
      if (d.checkState) setCheckState(d.checkState);
      if (d.topicsVisited) setTopicsVisited(true);
      if (d.order) setOrder(d.order);
      if (d.excluded) setExcluded(d.excluded);
      if (d.excludedSubjects) setExcludedSubjects(d.excludedSubjects);
      if (routeSearch.step !== 2 && d.step) setStepRaw(d.step === 5 ? 2 : d.step);
      toast.message("We've restored your unfinished plan setup.");
    } catch {
      /* ignore a broken draft */
    }
    })();
  }, [user, restored, routeSearch.step]);

  useEffect(() => {
    if (!user || !restored || fromId) return;
    const d = { picks, chosen, source, manualText, uploaded, examDates, boards, variants, confidences, topicRatings, priorities, dayConfigs, startDate, weeks, weeksAuto, name, holidays, intensity, checkState, topicsVisited, order, excluded, excludedSubjects, step };
    window.localStorage.setItem(DRAFT_KEY + user.id, JSON.stringify(d));
    // Also save to the student's account (debounced) so it resumes on any device.
    const t = setTimeout(() => {
      void supabase.from("setup_drafts").upsert({ user_id: user.id, data: d as never, updated_at: new Date().toISOString() });
    }, 1200);
    return () => clearTimeout(t);
  }, [user, restored, picks, chosen, source, manualText, uploaded, examDates, boards, variants, confidences, topicRatings, priorities, dayConfigs, startDate, weeks, weeksAuto, name, holidays, intensity, checkState, topicsVisited, order, excluded, excludedSubjects, step]);

  const studyDays = useMemo(
    () => WEEK_DAYS.filter((d) => dayConfigs[d]).map((d) => d as string),
    [dayConfigs],
  );

  /** Subjects from the student's other plans (newest first), with their last tier and exam dates. */
  const pastSubjects = useQuery({
    queryKey: ["past-plan-subjects", plans.map((p) => p.id).join(",")],
    enabled: plans.length > 0,
    queryFn: async () => {
      const sorted = [...plans].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const lists = await Promise.all(sorted.map((p) => fetchPlanSubjects(p.id)));
      const map: Record<string, { name: string; tier: Tier | null; examDates: string[] }> = {};
      for (const list of lists) for (const s of list) {
        const key = s.name.trim().toLowerCase();
        if (!map[key]) map[key] = { name: s.name, tier: (s.tier as Tier | null) ?? null, examDates: s.exam_dates ?? [] };
      }
      return map;
    },
  });
  const past = pastSubjects.data ?? {};

  // Use the exam board saved in My Subjects, so exams appear without asking again.
  useEffect(() => {
    for (const pick of picks) {
      if (boards[pick.name] !== undefined) continue;
      const lib = library.subjects.find((s) => s.name.trim().toLowerCase() === pick.name.trim().toLowerCase());
      const known = timetableBoard(lib?.exam_board);
      if (known) applyBoard(pick.name, known, timetableVariants(pick.name, known)[0] ?? "");
      else if (lib?.exam_board) setBoards((prev) => ({ ...prev, [pick.name]: lib.exam_board! }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks, library.subjects]);

  /** The student's own subjects first, then the rest of the GCSE catalogue. */
  const myNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const s of [...library.subjects, ...Object.values(past)]) {
      const subjectName = s.name.trim();
      if (!subjectName) continue;
      const key = subjectName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(subjectName);
    }
    return names.sort((a, b) => a.localeCompare(b));
  }, [library.subjects, past]);

  /** Subjects chosen before (in the library) start ticked — students can untick them. */
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    if (prefilled || library.subjects.length === 0) return;
    setPrefilled(true);
    setPicks((prev) => {
      if (prev.length) return prev;
      const seen = new Set<string>();
      return library.subjects.flatMap((s) => {
        const n = s.name.trim();
        if (!n || seen.has(n.toLowerCase())) return [];
        seen.add(n.toLowerCase());
        const lvl = s.qualification_level ?? "";
        const tier: Tier | null = /higher/i.test(lvl) ? "Higher" : /foundation/i.test(lvl) ? "Foundation" : null;
        return [{ name: n, tier }];
      });
    });
  }, [library.subjects, prefilled]);

  /** Grouped like the subject drop-downs: your subjects, then the GCSE catalogue by category. */
  const listedGroups = useMemo(() => {
    const seen = new Set(myNames.map((n) => n.toLowerCase()));
    const groups: { label: string; names: string[] }[] = [];
    if (myNames.length) groups.push({ label: "Your saved subjects — tick to include in this plan", names: myNames });
    for (const g of SUBJECT_GROUPS) {
      const names = GCSE_SUBJECTS.filter((s) => s.group === g && !seen.has(s.name.toLowerCase())).map((s) => s.name);
      if (names.length) groups.push({ label: g, names });
    }
    return groups;
  }, [myNames]);

  const visibleGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return listedGroups;
    return listedGroups
      .map((g) => ({ ...g, names: g.names.filter((n) => n.toLowerCase().includes(q)) }))
      .filter((g) => g.names.length > 0);
  }, [listedGroups, search]);

  function toggleName(subjectName: string) {
    setPicks((prev) => {
      if (prev.some((p) => p.name === subjectName)) {
        return prev.filter((p) => p.name !== subjectName);
      }
      const before = past[subjectName.trim().toLowerCase()];
      if (before?.examDates.length) setExamDates((d) => (d[subjectName]?.length ? d : { ...d, [subjectName]: before.examDates }));
      return [...prev, { name: subjectName, tier: before?.tier ?? null }];
    });
  }

  /** The official papers for a subject, if its board's timetable lists them. */
  function officialExams(subjectName: string) {
    const tier = picks.find((p) => p.name === subjectName)?.tier ?? null;
    return timetableExams(subjectName, timetableBoard(boards[subjectName]), tier, variants[subjectName] ?? "");
  }

  function applyBoard(subjectName: string, board: string, variant: string) {
    setBoards((prev) => ({ ...prev, [subjectName]: board }));
    setVariants((prev) => ({ ...prev, [subjectName]: variant }));
    const tier = picks.find((p) => p.name === subjectName)?.tier ?? null;
    const exams = timetableExams(subjectName, timetableBoard(board), tier, variant);
    if (exams.length) setExamDates((prev) => ({ ...prev, [subjectName]: planningDates(exams.map((e) => e.date)) }));
  }

  function setTier(subjectName: string, tier: Tier) {
    setPicks((prev) =>
      prev.map((p) => (p.name === subjectName ? { ...p, tier: p.tier === tier ? null : tier } : p)),
    );
  }

  function addCustomName() {
    const trimmed = customName.trim();
    if (!trimmed) return;
    if (picks.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("That subject is already on your list.");
      return;
    }
    setPicks((prev) => [...prev, { name: trimmed, tier: null }]);
    setCustomName("");
  }

  /**
   * Subjects with topics already in My Topics start on that list with every topic ticked,
   * so a student who chose their topics earlier doesn't have to pick them again here.
   */
  useEffect(() => {
    if (library.isLoading) return;
    const fresh = picks.filter(
      (p) => source[p.name] === undefined && chosen[p.name] === undefined && libraryOptions(p.name).length > 0,
    );
    if (!fresh.length) return;
    setSource((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((p) => [p.name, "library" as TopicSource])) }));
    setChosen((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((p) => [p.name, libraryOptions(p.name)])) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks, library.isLoading, library.subjects, source, chosen]);

  function toggleTopic(subjectName: string, label: string) {
    setChosen((prev) => {
      const list = prev[subjectName] ?? [];
      return {
        ...prev,
        [subjectName]: list.includes(label) ? list.filter((l) => l !== label) : [...list, label],
      };
    });
  }

  function toggleAllTopics(subjectName: string, labels: string[]) {
    setChosen((prev) => {
      const list = prev[subjectName] ?? [];
      const allOn = labels.length > 0 && labels.every((l) => list.includes(l));
      return { ...prev, [subjectName]: allOn ? [] : labels };
    });
  }

  /** The final topic list for a subject, whatever source the student chose. */
  function topicsFor(subjectName: string): string[] {
    const mode = savedSource(source, subjectName);
    if (mode === "manual") return manualLines(manualText[subjectName]);
    if (mode === "edited") return chosen[subjectName] ?? [];
    const topics = chosen[subjectName] ?? [];
    if (mode !== "spec") return topics;
    // Lines ticked from another board's list are dropped after a change of board.
    const labelsOf = (board?: string) =>
      specUnits(subjectName, board).flatMap((u) => u.elements.map((e) => e.label));
    const current = new Set(labelsOf(boards[subjectName]));
    const other = new Set(boardsFor(subjectName).flatMap((b) => labelsOf(BOARD_INFO[b].value)));
    return topics.filter((t) => current.has(t) || !other.has(t));
  }

  /** Knowledge Checker gaps found on this device, offered once the student reaches the topic step. */
  const [checkerHandoff, setCheckerHandoff] = useState<CheckerHandoff | null>(null);
  useEffect(() => {
    if (step === 2) setCheckerHandoff(readCheckerHandoff());
  }, [step]);
  const checkerPick = checkerHandoff
    ? picks.find((p) => p.name.trim().toLowerCase() === checkerHandoff.subject.toLowerCase())
    : undefined;

  /** Marks the checker's topic red (1) in the plan, adding it to the subject's list if it isn't there yet. */
  function applyCheckerGaps() {
    if (!checkerHandoff || !checkerPick) return;
    const name = checkerPick.name;
    const wanted = checkerHandoff.topic.toLowerCase();
    const existing = topicsFor(name);
    const matches = existing.filter((topic) => topic.toLowerCase().includes(wanted));
    const targets = matches.length ? matches : [checkerHandoff.topic];
    if (!matches.length) {
      setSource((prev) => ({ ...prev, [name]: "edited" }));
      setChosen((prev) => ({ ...prev, [name]: [...existing, checkerHandoff.topic] }));
    }
    setTopicRatings((prev) => {
      const next = { ...(prev[name] ?? {}) };
      for (const topic of targets) next[topic] = 1;
      return { ...prev, [name]: next };
    });
    setOpenSubject(name);
    setCheckerHandoff(null);
    toast.success(`${targets.length === 1 ? targets[0] : `${targets.length} topics`} marked red so ${name} gets more time on it.`);
  }

  function prioritiesFor(subjectName: string): string[] {
    const topics = topicsFor(subjectName);
    return (priorities[subjectName] ?? []).filter((topic) => topics.includes(topic)).slice(0, 3);
  }

  function togglePriority(subjectName: string, topic: string) {
    setPriorities((prev) => {
      const current = (prev[subjectName] ?? []).filter((item) =>
        topicsFor(subjectName).includes(item),
      );
      if (current.includes(topic)) {
        return { ...prev, [subjectName]: current.filter((item) => item !== topic) };
      }
      if (current.length >= 3) {
        toast.error("Choose up to 3 priority topics for each subject.");
        return prev;
      }
      return { ...prev, [subjectName]: [...current, topic] };
    });
  }

  async function readTopicsFiles(subjectName: string, files: File[]) {
    setParsing(subjectName);
    const found: string[] = [];
    try {
      for (const file of files) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read that file."));
          reader.readAsDataURL(file);
        });
        const { topics } = await extractTopicsFromDocument({
          data: { subject: subjectName, fileName: file.name, mimeType: file.type || "application/pdf", dataUrl },
        });
        found.push(...topics);
      }
      if (!found.length) {
        toast.error("We couldn't find topics in those pages — try typing them instead.");
        return;
      }
      const merge = (prev: string[] | undefined) => [...new Set([...(prev ?? []), ...found])];
      setUploaded((prev) => ({ ...prev, [subjectName]: merge(prev[subjectName]) }));
      setChosen((prev) => ({ ...prev, [subjectName]: merge(prev[subjectName]) }));
      toast.success(`Found ${found.length} topics — untick anything you don't need.`);
    } catch (error) {
      console.error(error);
      toast.error("We couldn't read that document. Try a clearer file or type your topics.");
    } finally {
      setParsing(null);
    }
  }

  /** Remembers each subject's exam board in My Subjects so the exam timetable can use it too. */
  async function saveBoardsToLibrary(list: Pick[]) {
    try {
      // Read My Subjects afresh: saving topics may have just added some of these subjects.
      const { data: current } = await supabase.from("library_subjects").select("id, name, exam_board");
      for (const pick of list) {
        const board = boards[pick.name];
        if (!board) continue;
        const lib = (current ?? []).find((x) => x.name.trim().toLowerCase() === pick.name.trim().toLowerCase());
        if (lib) {
          if (lib.exam_board !== board) await updateLibrarySubject(lib.id, { exam_board: board });
        } else {
          await addLibrarySubject({ name: pick.name, exam_board: board, qualification_level: pick.tier ? `GCSE ${pick.tier}` : "GCSE" });
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (error) {
      console.error(error);
    }
  }

  /** Adds any new topics/sub-topics the student typed or edited to their Topic Library. */
  async function writeBackToLibrary(list: Pick[]) {
    if (!saveToLibrary) return;
    try {
      for (const pick of list) {
        const mode = savedSource(source, pick.name);
        if (mode === "spec" || mode === "library") continue;
        const topics = topicsFor(pick.name);
        if (!topics.length) continue;
        const lib = library.subjects.find((x) => x.name.trim().toLowerCase() === pick.name.trim().toLowerCase());
        const known = new Set((lib?.topics ?? []).map((t) => t.title.trim().toLowerCase()));
        const groups = new Map<string, string[]>();
        for (const t of topics) {
          const parent = isSub(t) ? t.split(SUB_SEP)[0]! : t;
          if (known.has(parent.trim().toLowerCase())) continue;
          if (!groups.has(parent)) groups.set(parent, []);
          if (isSub(t)) groups.get(parent)!.push(subLabel(t));
        }
        if (!groups.size) continue;
        const subjectId = lib?.id ?? (await addLibrarySubject({ name: pick.name, exam_board: boards[pick.name] || null, qualification_level: pick.tier ? `GCSE ${pick.tier}` : "GCSE" }));
        await saveLibraryTopics(
          subjectId,
          [...groups].map(([title, items]) => ({ key: newKey(), title, items: items.map((i) => ({ key: newKey(), title: i, uncertain: false })) })),
          { type: "manual", path: null },
          lib?.topics.length ?? 0,
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (error) {
      console.error(error);
      toast.error("Your plan is saved, but we couldn't add the new topics to your Topic Library.");
    }
  }

  async function generate(kind: PlanKind) {
    if (!(editing && fromId && original)) return runGenerate(kind);
    const changes: string[] = [];
    const now = picks.filter((p) => !excludedSubjects.includes(p.name)).map((p) => p.name);
    const added = now.filter((n) => !original.subjects.includes(n));
    const removed = original.subjects.filter((n) => !now.includes(n));
    if (added.length) changes.push(`Adding ${added.join(", ")}`);
    if (removed.length) changes.push(`Removing ${removed.join(", ")} (their upcoming sessions go)`);
    if (original.name !== trimmedName) changes.push(`Renaming to “${trimmedName}”`);
    if (original.startDate !== startDate) changes.push(`Start date moves to ${startDate}`);
    if (original.weeks !== weeks) changes.push(`Length changes from ${original.weeks} to ${weeks} weeks`);
    const daysNow = studyDays.map((d) => `${d}:${dayConfigs[d]?.sessions ?? DEFAULT_DAY.sessions}x${dayConfigs[d]?.minutes ?? DEFAULT_DAY.minutes}`).join(",");
    if (original.days !== daysNow) changes.push("Your study days or session times change");
    if (original.kind !== kind) changes.push(`Plan type becomes ${kind === "quick" ? "Quick" : kind === "topic" ? "Topic" : "Personalised"} Plan`);
    const { count } = await supabase.from("sessions").select("id", { count: "exact", head: true }).eq("plan_id", fromId).not("completed_at", "is", null);
    setPreview({ kind, changes, completed: count ?? 0 });
  }

  async function runGenerate(kind: PlanKind) {
    if (!user) return;
    if (nameError) {
      setStep(1);
      toast.error(nameError);
      return;
    }
    setGenerating(true);
    try {
      await ensureProfile(user);
      const subjectIds: string[] = [];
      const tiers: Record<string, string | null> = {};
      const examDateMap: Record<string, string[]> = {};
      const confidenceMap: Record<string, number | null> = {};
      const chosenTopics: Record<string, string[]> = {};
      const priorityTopics: Record<string, string[]> = {};
      const topicConfidence: Record<string, Record<string, number | null>> = {};
      const leftOut: Array<{ subjectId: string; topic: string; confidence: number | null }> = [];
      const planPicks = picks.filter((p) => !excludedSubjects.includes(p.name));
      if (!planPicks.length) throw new Error("Include at least one subject in this plan.");
      for (const pick of planPicks) {
        const id = await resolveSubjectId(pick.name, user.id, subjects);
        subjectIds.push(id);
        tiers[id] = pick.tier;
        const official = officialExams(pick.name);
        examDateMap[id] = official.length
          ? planningDates(official.map((e) => e.date))
          : [...new Set((examDates[pick.name] ?? []).filter(Boolean))].sort();
        // Quick plans are subject-level; personalised plans drop excluded topics.
        const all = kind === "quick" ? [] : topicsFor(pick.name);
        // Personalised plans keep the student's reviewed order (saved as topic position).
        const rank = (t: string) => {
          const i = order.indexOf(`${pick.name}|||${t}`);
          return i < 0 ? Number.MAX_SAFE_INTEGER : i;
        };
        const topics = kind === "personalised"
          ? all.filter((t) => !excluded.includes(`${pick.name}|||${t}`)).sort((a, b) => rank(a) - rank(b))
          : all;
        if (kind === "personalised") {
          for (const t of all) if (excluded.includes(`${pick.name}|||${t}`)) leftOut.push({ subjectId: id, topic: t, confidence: ratingsFor(pick.name)[t] ?? null });
        }
        confidenceMap[id] = confidences[pick.name] ?? null;
        if (topics.length) {
          chosenTopics[id] = topics;
          const ratings = ratingsFor(pick.name);
          topicConfidence[id] = Object.fromEntries(
            topics.map((topic) => [topic, ratings[topic] ?? null]),
          );
        }
        const priority = kind === "personalised"
          ? order.filter((k) => k.startsWith(`${pick.name}|||`) && !excluded.includes(k)).map((k) => k.split("|||")[1]!).filter((t) => topics.includes(t)).slice(0, 3)
          : kind === "topic" ? prioritiesFor(pick.name) : [];
        if (priority.length) priorityTopics[id] = priority;
      }
      await queryClient.invalidateQueries({ queryKey: ["subjects"] });

      if (editing && fromId) {
        // Update the existing plan in place so completed sessions and notes are kept.
        const daySettings = studyDays.map((day) => ({
          day,
          sessions: dayConfigs[day]?.sessions ?? DEFAULT_DAY.sessions,
          minutes: dayConfigs[day]?.minutes ?? DEFAULT_DAY.minutes,
        }));
        const cleanHolidays = holidays.filter((h) => h.start && h.end);
        await savePlanSubjects(fromId, subjectIds.map((id) => ({ subjectId: id, tier: tiers[id] ?? null, examDates: examDateMap[id] ?? [], confidence: confidenceMap[id] ?? null })));
        for (const [i, pick] of planPicks.entries()) await applyTimetableExams(fromId, subjectIds[i]!, officialExams(pick.name));
        const topicRows = subjectIds.flatMap((id) => (chosenTopics[id] ?? []).map((topic) => ({ subjectId: id, topic, confidence: topicConfidence[id]?.[topic] ?? null, isPriority: (priorityTopics[id] ?? []).includes(topic) })));
        await savePlanTopics(fromId, topicRows);
        await updatePlanSettings(fromId, { name: trimmedName, startDate, weeks, days: daySettings, intensity, holidays: cleanHolidays });
        await supabase.from("plans").update({ plan_type: kind }).eq("id", fromId);
        await saveExcludedTopics(fromId, leftOut);
        await writeBackToLibrary(planPicks);
        await saveBoardsToLibrary(planPicks);
        await regeneratePlanSessions(fromId, {
          startDate, weeks, days: daySettings, intensity, holidays: cleanHolidays,
          subjects: planPicks.map((pick, i) => {
            const id = subjectIds[i]!;
            return {
              subjectId: id, name: pick.name, examDates: examDateMap[id] ?? [], confidence: confidenceMap[id] ?? null,
              topics: topicRows.filter((t) => t.subjectId === id).map((t) => ({ topic: t.topic, confidence: t.confidence, isPriority: t.isPriority })),
            };
          }),
        });
        window.localStorage.setItem("revisionpath.activePlan", fromId);
        await queryClient.invalidateQueries();
        toast.success("Plan updated — your timetable has been rebuilt.");
        navigate({ to: "/plan" });
        return;
      }

      const planId = await createPlan(user.id, {
        name: trimmedName,
        startDate,
        weeks,
        days: studyDays.map((day) => ({
          day,
          sessions: dayConfigs[day]?.sessions ?? DEFAULT_DAY.sessions,
          minutes: dayConfigs[day]?.minutes ?? DEFAULT_DAY.minutes,
        })),
        // Subjects left blank get their topics written for them.
        contentMode: kind === "quick" ? "manual" : "ai",
        planType: kind,
        subjectIds,
        tiers,
        examDates: examDateMap,
        confidence: confidenceMap,
        chosenTopics,
        priorityTopics,
        topicConfidence,
        intensity,
        holidays: holidays.filter((holiday) => holiday.start && holiday.end),
      });

      for (const [i, pick] of planPicks.entries()) await applyTimetableExams(planId, subjectIds[i]!, officialExams(pick.name));
      // Mocks and other exams kept from earlier plans join this one.
      const carried = await linkSavedExams(planId).catch(() => 0);
      if (carried) toast.success(`Added ${carried} saved exam${carried === 1 ? "" : "s"} (mocks and other exams) to your new plan.`);
      await saveExcludedTopics(planId, leftOut);
      await writeBackToLibrary(planPicks);
      await saveBoardsToLibrary(planPicks);
      window.localStorage.setItem("revisionpath.activePlan", planId);
      if (!copying) {
        window.localStorage.removeItem(DRAFT_KEY + user.id);
        await supabase.from("setup_drafts").delete().eq("user_id", user.id);
      }
      await queryClient.invalidateQueries();
      navigate({ to: "/plan" });
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : "Something went wrong building your plan.",
      );
    } finally {
      setGenerating(false);
    }
  }

  const missingTiers = picks.filter((p) => isTiered(p.name) && !p.tier).length;
  const holidayError = holidays.some((holiday) => holiday.start && holiday.end && holiday.end < holiday.start);
  const missingConfidence = picks.filter((p) => confidences[p.name] == null).map((p) => p.name);
  /** Weeks from the start date to the student's last exam, so the plan covers every paper. */
  const weeksToLastExam = useMemo(() => {
    const last = picks
      .flatMap((p) => examDates[p.name] ?? [])
      .filter(Boolean)
      .sort()
      .pop();
    if (!last || !startDate) return 0;
    const days = differenceInCalendarDays(parseISO(last), parseISO(startDate));
    return days > 0 ? Math.ceil(days / 7) : 0;
  }, [picks, examDates, startDate]);
  useEffect(() => {
    if (weeksAuto && weeksToLastExam > 0) setWeeks(Math.min(weeksToLastExam, MAX_WEEKS));
  }, [weeksAuto, weeksToLastExam]);

  const readyForPlan = !nameError && picks.length > 0 && missingTiers === 0 && studyDays.length > 0 && weeks > 0 && Boolean(startDate) && !holidayError && missingConfidence.length === 0;
  const totalSessions =
    weeks * studyDays.reduce((sum, day) => sum + (dayConfigs[day]?.sessions ?? 0), 0);

  const totalChosen = picks.reduce((sum, p) => sum + topicsFor(p.name).length, 0);

  const canContinue =
    step === 1 ? !nameError && picks.length > 0 && missingTiers === 0
      : step === 3 ? studyDays.length > 0 && weeks > 0 && Boolean(startDate) && !holidayError
        : step === 8 ? missingConfidence.length === 0
          : step === 7 ? readyForPlan
          : true;
  const missingTierNames = picks.filter((pick) => isTiered(pick.name) && !pick.tier).map((pick) => pick.name);

  const ranked: RankedTopic[] = useMemo(() => {
    const today = new Date();
    const out: RankedTopic[] = [];
    for (const p of picks) {
      const days = daysToNextExam(examDates[p.name] ?? [], today);
      for (const topic of topicsFor(p.name)) {
        const rating = ratingsFor(p.name)[topic] ?? null;
        const score = priorityScore(rating, days);
        const conf = rating == null ? "not rated" : rating <= 2 ? "low confidence" : rating <= 4 ? "partly understood" : "confident";
        out.push({
          key: `${p.name}|||${topic}`,
          subject: p.name,
          topic,
          rating,
          score,
          reason: `${conf[0]!.toUpperCase()}${conf.slice(1)}${days != null ? ` · exam in ${days} day${days === 1 ? "" : "s"}` : ""}`,
        });
      }
    }
    return out.sort((a, b) => b.score - a.score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks, examDates, topicRatings, savedRatings.ratings, library.subjects, chosen, source, manualText]);

  function openPriorities() {
    setCheckState(ranked.some((r) => r.rating != null) ? "done" : "skipped");
    const keys = ranked.map((r) => r.key);
    setOrder((prev) => [...prev.filter((k) => keys.includes(k)), ...keys.filter((k) => !prev.includes(k))].length && prev.length ? [...prev.filter((k) => keys.includes(k)), ...keys.filter((k) => !prev.includes(k))] : keys);
    setStep(6);
  }
  function move(key: string, dir: -1 | 1) {
    setOrder((prev) => {
      const i = prev.indexOf(key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }
  const rankedByKey = new Map(ranked.map((r) => [r.key, r]));
  const orderedRanked = order.map((k) => rankedByKey.get(k)).filter((r): r is RankedTopic => Boolean(r));
  const anyTopics = ranked.length > 0;
  const includedSubjects = picks.map((p) => p.name).filter((n) => !excludedSubjects.includes(n));

  const journey: Record<number, JourneyStatus> = {
    1: FIRST_STAGE.some((screen) => screen.step === step) ? "current" : "done",
    2: step === 2 ? "current" : topicsVisited ? "done" : "optional",
    3: step === 6 ? "current" : readyForPlan && topicsVisited ? "optional" : "todo",
  };
  function selectJourney(n: number) {
    if (n === 1) setStep(1);
    else if (n === 2) { setTopicsVisited(true); setStep(2); }
    else if (n === 3 && readyForPlan) openPriorities();
  }
  function saveAndExit() {
    toast.success("Saved — come back any time to carry on.");
    navigate({ to: plans.length ? "/plan" : "/" });
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        {editing || copying ? (
          <p className="mb-3 rounded-[12px] bg-secondary px-3 py-2 text-[13px] font-bold">
            {editing
              ? `Editing “${sourcePlan?.name ?? "your plan"}” from the start — your completed sessions and notes are kept when you rebuild.`
              : `Copying “${sourcePlan?.name ?? "a plan"}” — change anything you like, then build it as a new plan.`}
          </p>
        ) : null}
        <JourneyProgress statuses={journey} onSelect={selectJourney} />
        <p className="mb-3 text-[12px] font-extrabold text-muted-foreground" aria-live="polite">
          {FIRST_STAGE.some((screen) => screen.step === step)
            ? `Step 1 of 3 · Part ${FIRST_STAGE.findIndex((screen) => screen.step === step) + 1} of 5 — ${FIRST_STAGE.find((screen) => screen.step === step)?.label}`
            : step === 2
              ? "Step 2 of 3 · Optional — skip any time"
              : "Step 3 of 3 · Choose what goes in this plan"}
          {checkState === "skipped" && step === 6 ? " · Knowledge check skipped — you can complete it later." : ""}
        </p>

        {FIRST_STAGE.some((screen) => screen.step === step) ? (
          <nav aria-label="Exams and availability screens" className="mb-4">
            <ol className="grid grid-cols-5 gap-1 text-center">
              {FIRST_STAGE.map((screen, index) => {
                const current = FIRST_STAGE.findIndex((item) => item.step === step);
                return (
                  <li key={screen.step}>
                  <button type="button" onClick={() => setStep(screen.step)} disabled={index > current || (index > 0 && (!picks.length || Boolean(nameError) || missingTiers > 0))} aria-current={screen.step === step ? "step" : undefined} className={`w-full border-t-2 pt-2 text-[11px] font-bold leading-tight disabled:cursor-default ${index <= current ? "border-primary text-foreground" : "border-border text-muted-foreground"}`}>
                      {index + 1}. {screen.label}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}

        <div id="step-card" tabIndex={-1} className="rounded-[18px] bg-card p-4 ring-1 ring-border outline-none sm:p-5">
          {step === 1 ? (
            <>
              <p className="text-lg font-extrabold tracking-tight">
                Which subjects are you revising?
              </p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                Your own subjects are listed first, then every other GCSE subject. Tick everything
                you're sitting, then choose the exam board for each (and Foundation or Higher where
                it applies) so we can add your exam dates for you. You can change these at any time.
              </p>

              <label className="mt-4 block">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  First, name your plan
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Summer GCSE revision"
                  className="mt-1 w-full rounded-[12px] bg-background px-3 py-2.5 text-sm font-medium ring-1 ring-border focus:outline-none"
                />
                {nameError && trimmedName ? <span className="mt-1 block text-[12px] font-bold text-destructive">{nameError}</span> : null}
              </label>

              <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-background px-3 py-2.5 ring-1 ring-border">
                <Search className="size-4 text-muted-foreground" strokeWidth={2.5} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search subjects…"
                  className="w-full bg-transparent text-sm font-medium placeholder:text-muted-foreground/60 focus:outline-none"
                />
              </div>

              <div className="mt-3 max-h-[26rem] space-y-3 overflow-y-auto pr-1">
                {visibleGroups.map((group) => (
                  <div key={group.label}>
                    <p className="px-2.5 pb-1 text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                      {group.label}
                    </p>
                    <div className="space-y-1">
                      {group.names.map((subjectName) => {
                        const pick = picks.find((p) => p.name === subjectName);
                        const isOn = Boolean(pick);
                        return (
                          <div key={subjectName} className="rounded-[10px] hover:bg-background">
                            <button
                              onClick={() => toggleName(subjectName)}
                              className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left"
                            >
                              <span
                                className={`grid size-5 shrink-0 place-items-center rounded-[6px] ${
                                  isOn ? "bg-selected" : "ring-1 ring-border"
                                }`}
                              >
                                {isOn ? (
                                  <Check className="size-3 text-selected-foreground" strokeWidth={3} />
                                ) : null}
                              </span>
                              <span className="text-sm font-bold">{subjectName}</span>
                            </button>
                            {isOn && isTiered(subjectName) ? (
                              <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2 pl-10">
                                <span className="mr-1 text-[11px] font-bold text-muted-foreground">
                                  Tier
                                </span>
                                {(["Foundation", "Higher"] as const).map((tier) => (
                                  <button
                                    key={tier}
                                    onClick={() => setTier(subjectName, tier)}
                                    className={`rounded-full px-3 py-1 text-[12px] font-bold ${
                                      pick?.tier === tier
                                        ? "bg-selected text-selected-foreground"
                                        : "bg-card text-muted-foreground ring-1 ring-border"
                                    }`}
                                  >
                                    {tier}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                            {isOn ? (
                              <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2 pl-10">
                                <span className="mr-1 text-[11px] font-bold text-muted-foreground">
                                  Exam board
                                </span>
                                {BOARD_CHOICES.map(({ value, label }) => {
                                  const current = boards[subjectName] ?? "";
                                  const on = value === OTHER_BOARD ? Boolean(current) && !timetableBoard(current) : timetableBoard(current) === value;
                                  return (
                                    <button
                                      key={value}
                                      type="button"
                                      onClick={() =>
                                        applyBoard(
                                          subjectName,
                                          on ? "" : value,
                                          on || value === OTHER_BOARD ? "" : (timetableVariants(subjectName, value as TimetableBoard)[0] ?? ""),
                                        )
                                      }
                                      className={`rounded-full px-3 py-1 text-[12px] font-bold ${
                                        on ? "bg-selected text-selected-foreground" : "bg-card text-muted-foreground ring-1 ring-border"
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {visibleGroups.length === 0 ? (
                  <p className="text-[12px] font-bold text-muted-foreground">
                    Nothing matched — add it as a custom subject below.
                  </p>
                ) : null}
              </div>

              <div className="mt-4 rounded-[12px] bg-background p-3 ring-1 ring-border">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                  Not listed?
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Subject name"
                    className="min-w-0 flex-1 rounded-[10px] bg-card px-3 py-2 text-[13px] font-medium ring-1 ring-border focus:outline-none"
                  />
                  <button
                    onClick={addCustomName}
                    className="rounded-full bg-primary px-4 py-2 text-[13px] font-bold text-primary-foreground"
                  >
                    Add
                  </button>
                </div>
              </div>

              {picks.length ? (
                <div className="mt-5">
                  <p className="text-[11px] font-extrabold uppercase text-muted-foreground">Your subjects</p>
                  <div className="mt-2 space-y-2">
                    {picks.map((pick) => (
                      <div key={pick.name} className="flex flex-wrap items-center gap-2 rounded-[12px] bg-background px-3 py-2.5 ring-1 ring-border">
                        <span className="min-w-0 flex-1 text-sm font-bold">{pick.name}</span>
                        {isTiered(pick.name) && !pick.tier ? <span className="text-xs font-bold text-destructive">Choose a tier</span> : pick.tier ? <span className="text-xs font-bold text-muted-foreground">{pick.tier}</span> : null}
                        {boards[pick.name] ? (
                          <span className="text-xs font-bold text-muted-foreground">{boards[pick.name]}</span>
                        ) : (
                          <span className="text-xs font-bold text-muted-foreground/70">No exam board yet</span>
                        )}
                        <button type="button" onClick={() => setPicks((prev) => prev.filter((p) => p.name !== pick.name))} className="text-xs font-bold text-muted-foreground underline">Remove</button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : <p className="mt-3 text-[12px] font-bold text-muted-foreground">No subjects picked yet.</p>}
            </>
          ) : null}

          {step === 4 ? (
            <>
              <p className="text-lg font-extrabold">When are your exams?</p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">Your summer 2027 exams are added from the official timetable for the exam boards you chose with your subjects. You can change a board here, or add dates yourself; closer exams get more attention.</p>
              <div className="mt-4">
                <ExamDateUpload subjects={picks.map((p) => p.name)} onApply={(dates) => setExamDates((prev) => {
                  const next = { ...prev };
                  for (const [subject, list] of Object.entries(dates)) next[subject] = [...new Set([...(next[subject] ?? []).filter(Boolean), ...list])].sort().slice(0, 3);
                  return next;
                })} />
              </div>
              <div className="mt-4 space-y-3">
                {picks.map((pick) => (
                  <div key={pick.name} className="rounded-[12px] bg-background px-3 py-3 ring-1 ring-border">
                    <p className="mb-2 text-sm font-bold">{pick.name}</p>
                    <ExamBoardTimetable
                      subject={pick.name}
                      tier={pick.tier}
                      board={boards[pick.name] ?? ""}
                      variant={variants[pick.name] ?? ""}
                      onChange={(board, variant) => applyBoard(pick.name, board, variant)}
                    />
                    {officialExams(pick.name).length ? null : (
                      <div className="mt-2">
                        <ExamDatesField dates={examDates[pick.name] ?? []} onChange={(dates) => setExamDates((prev) => ({ ...prev, [pick.name]: dates }))} label="Not sure yet" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {step === 8 ? (
            <>
              <p className="text-lg font-extrabold">How confident do you feel?</p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">Rate each subject. Subjects you find harder get more revision sessions.</p>
              <div className="mt-4 space-y-3">
                {picks.map((pick) => (
                  <div key={pick.name} className="rounded-[12px] bg-background px-3 py-3 ring-1 ring-border">
                    <p className="mb-2 text-sm font-bold">{pick.name} <span className="text-xs font-medium text-muted-foreground">(required)</span></p>
                    <SubjectConfidence subject={pick.name} value={confidences[pick.name]} onChange={(v) => setConfidences((prev) => ({ ...prev, [pick.name]: v }))} />
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <p className="text-lg font-extrabold tracking-tight">
                Check what you know
              </p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                Open a subject, pick where its topics come from, then rate how well you know each
                one. Red and amber ratings get more revision time. This step is optional — skip it and we'll
                fill in the topics for you.
              </p>
              <label className="mt-3 flex items-center gap-2 text-[12px] font-bold">
                <input type="checkbox" checked={saveToLibrary} onChange={(e) => setSaveToLibrary(e.target.checked)} className="size-4 accent-primary" />
                Save new or edited topics to my Topic Library for next time
              </label>
              {checkerHandoff ? (
                <div className="mt-3 rounded-[10px] bg-secondary p-3 text-[12px] font-semibold" role="status">
                  {checkerPick ? (
                    <>
                      <p>
                        Your Knowledge Checker found {checkerHandoff.gaps} {checkerHandoff.gaps === 1 ? "gap" : "gaps"} in {checkerHandoff.topic} ({checkerPick.name}). Add them to this plan?
                      </p>
                      <button type="button" onClick={applyCheckerGaps} className="mt-2 rounded-full bg-primary px-4 py-2 text-[12px] font-bold text-primary-foreground">
                        Mark {checkerHandoff.topic} red in my plan
                      </button>
                    </>
                  ) : (
                    <p>
                      Your Knowledge Checker has gaps in {checkerHandoff.topic} ({checkerHandoff.subject}), but {checkerHandoff.subject} isn't one of this plan's subjects. Add that subject in step 1 to use them.
                    </p>
                  )}
                </div>
              ) : null}

              <div className="mt-4 space-y-2">
                {picks.map((pick) => {
                  const mode = savedSource(source, pick.name);
                  const units = specUnits(pick.name, boards[pick.name], pick.tier);
                  const hasSpec = units.length > 0;
                  const ticked = chosen[pick.name] ?? [];
                  const open = openSubject === pick.name;
                  const options =
                    mode === "edited"
                      ? []
                      : mode === "upload"
                      ? (uploaded[pick.name] ?? [])
                      : mode === "library"
                        ? libraryOptions(pick.name)
                        : units.flatMap((u) => u.elements.map((e) => e.label));
                  const picked =
                    mode === "manual" ? manualLines(manualText[pick.name]).length : ticked.length;
                   const finalTopics = topicsFor(pick.name);
                   const subjectPriorities = prioritiesFor(pick.name);
                  return (
                    <div
                      key={pick.name}
                      className="rounded-[14px] bg-background ring-1 ring-border"
                    >
                      <button
                        onClick={() => setOpenSubject(open ? null : pick.name)}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                      >
                        <span className="text-sm font-extrabold">{pick.name}</span>
                        <span className="ml-auto text-[12px] font-bold text-muted-foreground">
                          {picked ? `${picked} topic${picked === 1 ? "" : "s"}` : "Not set"}
                        </span>
                      </button>

                      {open ? (
                        <div className="border-t border-border px-3 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                ...(hasSpec ? [["spec", "Exam board list"] as const] : []),
                                ["library", "My Topic Library"],
                                ["manual", "Type my own"],
                                ["upload", "Upload a list or photo"],
                                ...(mode === "edited" ? [["edited", "My edited list"] as const] : []),
                              ] as const
                            ).map(([key, label]) => (
                              <button
                                key={key}
                                onClick={() => setSource((prev) => ({ ...prev, [pick.name]: key }))}
                                className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${
                                  mode === key
                                    ? "bg-selected text-selected-foreground"
                                    : "bg-card text-muted-foreground ring-1 ring-border"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          {mode === "spec" ? (
                            <p className="mt-3 text-[12px] font-medium text-muted-foreground">
                              {specSource(pick.name, boards[pick.name])} Change the board in the exams step. Tick the topics you study, then rate each one below.
                            </p>
                          ) : null}

                          {mode === "manual" ? (
                            <textarea
                              value={manualText[pick.name] ?? ""}
                              onChange={(e) =>
                                setManualText((prev) => ({ ...prev, [pick.name]: e.target.value }))
                              }
                              rows={6}
                              placeholder={
                                "One topic per line, e.g.\nQuadratic graphs\nCircle theorems"
                              }
                              className="mt-3 w-full rounded-[12px] bg-card p-3 text-[13px] font-medium ring-1 ring-border focus:outline-none"
                            />
                          ) : null}

                          {mode === "library" && options.length === 0 ? (
                            <p className="mt-3 text-[12px] font-bold text-muted-foreground">
                              Your Topic Library has no Topics for a subject called “{pick.name}” yet. Add them in My Topic Library, or pick another source.
                            </p>
                          ) : null}

                          {mode === "upload" ? (
                            <div className="mt-3">
                              <label className="flex cursor-pointer flex-col items-center gap-1 rounded-[14px] border-2 border-dashed border-primary/40 bg-card px-4 py-5 text-center hover:bg-secondary">
                                <Upload className="size-6 text-primary" />
                                <span className="text-sm font-extrabold">Upload your topic list</span>
                                <span className="text-[12px] font-medium text-muted-foreground">
                                  A topic list from school, a scan, or a photo of your revision guide's contents page. PDF, JPG or PNG — you can choose several pages at once.
                                </span>
                                <input
                                  type="file"
                                  multiple
                                  accept="application/pdf,image/*"
                                  onChange={(e) => {
                                    const files = Array.from(e.target.files ?? []);
                                    if (files.length) void readTopicsFiles(pick.name, files);
                                    e.target.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>
                              <p className="mt-1 text-[12px] font-medium text-muted-foreground">
                                {parsing === pick.name
                                  ? "Reading your pages…"
                                  : options.length
                                    ? "Tick the topics you want to keep. Upload more pages to add to the list."
                                    : "Topics are grouped under their section titles."}
                              </p>
                            </div>
                          ) : null}

                          {mode !== "manual" && options.length ? (
                            <>
                              <button
                                onClick={() => toggleAllTopics(pick.name, options)}
                                className={`mt-3 rounded-full px-3 py-1.5 text-[12px] font-bold ${
                                  ticked.length === options.length
                                    ? "bg-selected text-selected-foreground"
                                    : "bg-card text-muted-foreground ring-1 ring-border"
                                }`}
                              >
                                {ticked.length === options.length ? "Clear all" : "Select all"}
                              </button>

                              {mode === "spec" ? (
                                <div className="mt-3 space-y-3">
                                  {units.map((unit) => (
                                    <div key={unit.unit}>
                                      <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                                        {unit.unit}
                                      </p>
                                      <div className="mt-1 space-y-1">
                                        {unit.elements.map((element) => (
                                          <TopicRow
                                            key={element.label}
                                            label={element.label}
                                            detail={element.detail}
                                            on={ticked.includes(element.label)}
                                            onClick={() => toggleTopic(pick.name, element.label)}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="mt-3 space-y-1">
                                  {options.map((topic) => (
                                    <TopicRow
                                      key={topic}
                                      label={topic}
                                      detail=""
                                      on={ticked.includes(topic)}
                                      onClick={() => toggleTopic(pick.name, topic)}
                                    />
                                  ))}
                                </div>
                              )}
                            </>
                          ) : null}


                          <div className="mt-4 border-t border-border pt-3">
                            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                              Your topic list — edit and rate
                            </p>
                            <p className="mt-1 text-[12px] font-medium text-muted-foreground">
                              Click a topic to rename it, add sub-topics, or delete anything you don't need. Rate each one: red means you need it most, green means you're confident.
                            </p>
                            <div className="mt-2">
                              <EditableTopicList
                                subject={pick.name}
                                topics={finalTopics}
                                ratings={ratingsFor(pick.name)}
                                onChange={(next, rename) => {
                                  setSource((prev) => ({ ...prev, [pick.name]: "edited" }));
                                  setChosen((prev) => ({ ...prev, [pick.name]: next }));
                                  if (rename) {
                                    setTopicRatings((prev) => {
                                      const r = { ...(prev[pick.name] ?? {}) };
                                      for (const k of Object.keys(r)) {
                                        if (k === rename.from || k.startsWith(rename.from + SUB_SEP)) {
                                          r[rename.to + k.slice(rename.from.length)] = r[k] ?? null;
                                          delete r[k];
                                        }
                                      }
                                      return { ...prev, [pick.name]: r };
                                    });
                                  }
                                }}
                                onRate={(topic, value) => {
                                  setTopicRatings((prev) => ({
                                    ...prev,
                                    [pick.name]: { ...(prev[pick.name] ?? {}), [topic]: value },
                                  }));
                                  // Keep "Rate my topics" up to date; the plan gets the rating when it's built.
                                  void savedRatings.rate(pick.name, topic, value, { updatePlans: false }).catch(() => undefined);
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <p className="mt-3 text-[12px] font-bold text-muted-foreground">
                {totalChosen
                  ? `${totalChosen} topic${totalChosen === 1 ? "" : "s"} chosen.`
                  : "Nothing chosen yet — that's fine, topics will be filled in for you."}
              </p>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <p className="text-lg font-extrabold tracking-tight">How much time have you got?</p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                Be realistic — a plan you can keep up beats a perfect one you abandon. Each day can
                have its own number of sessions and length.
              </p>


              <div className="mt-4">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  Plan start date
                </span>
                <div className="mt-1">
                  <DatePicker value={startDate} onChange={setStartDate} label="Choose a start date" />
                </div>
                <p className="mt-1.5 text-[12px] font-medium text-muted-foreground">
                  Every study session will be dated from here automatically.
                </p>
              </div>

              <label className="mt-4 block">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  Weeks until exams: {weeks}
                </span>
                <input
                  type="range"
                  min={1}
                  max={MAX_WEEKS}
                  value={weeks}
                  onChange={(e) => {
                    setWeeks(Number(e.target.value));
                    setWeeksAuto(false);
                  }}
                  className="mt-2 w-full accent-maths"
                />
                {weeksToLastExam > 0 ? (
                  <span className="mt-1 block text-[12px] font-medium text-muted-foreground">
                    {weeksAuto || weeks === Math.min(weeksToLastExam, MAX_WEEKS)
                      ? `Set from your exam dates: your last exam is ${weeksToLastExam} week${weeksToLastExam === 1 ? "" : "s"} away.`
                      : `Your last exam is ${weeksToLastExam} week${weeksToLastExam === 1 ? "" : "s"} away. `}
                    {!weeksAuto && weeks !== Math.min(weeksToLastExam, MAX_WEEKS) ? (
                      <button
                        type="button"
                        className="font-bold underline"
                        onClick={() => setWeeksAuto(true)}
                      >
                        Match my exams
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </label>

              <div className="mt-4">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  Study days
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {WEEK_DAYS.map((day) => {
                    const on = Boolean(dayConfigs[day]);
                    return (
                      <button
                        key={day}
                        onClick={() =>
                          setDayConfigs((prev) => {
                            const next = { ...prev };
                            if (next[day]) delete next[day];
                            else next[day] = { ...DEFAULT_DAY };
                            return next;
                          })
                        }
                        className={`rounded-full px-3 py-2 text-[13px] font-bold ${
                          on
                            ? "bg-selected text-selected-foreground"
                            : "bg-background text-muted-foreground ring-1 ring-border"
                        }`}
                      >
                        {day.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 space-y-1.5">
                {studyDays.map((day) => {
                  const config = dayConfigs[day]!;
                  return (
                    <div
                      key={day}
                      className="flex flex-wrap items-center gap-2 rounded-[12px] bg-background px-3 py-2 ring-1 ring-border"
                    >
                      <span className="text-sm font-bold">{day}</span>
                      <select
                        value={config.sessions}
                        onChange={(e) =>
                          setDayConfigs((prev) => ({
                            ...prev,
                            [day]: { ...config, sessions: Number(e.target.value) },
                          }))
                        }
                        className="ml-auto rounded-[10px] bg-card px-3 py-2 text-[13px] font-semibold ring-1 ring-border focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n} session{n === 1 ? "" : "s"}
                          </option>
                        ))}
                      </select>
                      <select
                        value={config.minutes}
                        onChange={(e) =>
                          setDayConfigs((prev) => ({
                            ...prev,
                            [day]: { ...config, minutes: Number(e.target.value) },
                          }))
                        }
                        className="rounded-[10px] bg-card px-3 py-2 text-[13px] font-semibold ring-1 ring-border focus:outline-none"
                      >
                        {SESSION_LENGTHS.map((n) => (
                          <option key={n} value={n}>
                            {lengthLabel(n)} each
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
                {studyDays.length === 0 ? (
                  <p className="text-[12px] font-bold text-muted-foreground">
                    Pick at least one study day.
                  </p>
                ) : null}
              </div>

              <div className="mt-4 space-y-2">
                <IntensityField value={intensity} onChange={setIntensity} />
                <HolidayPlanner holidays={holidays} onChange={setHolidays} />
              </div>
            </>
          ) : null}

          {step === 6 ? (
            <>
              <p className="text-lg font-extrabold tracking-tight">Choose what goes in this plan</p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                Everything is ticked to start. Untick any subject or topic you don't want in this plan — it's kept for later, not deleted. Use the arrows to change the order topics come up.
              </p>
              <div className="mt-4 space-y-3">
                {picks.map((p) => {
                  const subjectOn = !excludedSubjects.includes(p.name);
                  const rows = orderedRanked.filter((r) => r.subject === p.name);
                  const live = orderedRanked.filter((x) => !excluded.includes(x.key));
                  const allOn = rows.every((r) => !excluded.includes(r.key));
                  return (
                    <div key={p.name} className="rounded-[14px] bg-background p-3 ring-1 ring-border">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={subjectOn}
                          onClick={() => setExcludedSubjects((prev) => (subjectOn ? [...prev, p.name] : prev.filter((n) => n !== p.name)))}
                          className="flex items-center gap-2.5 text-left"
                        >
                          <span className={`grid size-5 shrink-0 place-items-center rounded-[6px] ${subjectOn ? "bg-selected" : "ring-1 ring-border"}`}>
                            {subjectOn ? <Check className="size-3 text-selected-foreground" strokeWidth={3} /> : null}
                          </span>
                          <span className="text-sm font-extrabold">{p.name}{p.tier ? ` (${p.tier})` : ""}</span>
                        </button>
                        <span className="ml-auto text-[11px] font-bold text-muted-foreground">
                          {!subjectOn ? "Not in this plan" : rows.length ? `${rows.filter((r) => !excluded.includes(r.key)).length}/${rows.length} topics` : "Subject-level sessions"}
                        </span>
                        {subjectOn && rows.length ? (
                          <button
                            type="button"
                            onClick={() => {
                              const keys = rows.map((r) => r.key);
                              setExcluded((prev) => (allOn ? [...new Set([...prev, ...keys])] : prev.filter((k) => !keys.includes(k))));
                            }}
                            className="rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-border"
                          >
                            {allOn ? "Select none" : "Select all"}
                          </button>
                        ) : null}
                      </div>
                      {subjectOn && rows.length ? (
                        <ol className="mt-2 space-y-1.5">
                          {rows.map((r) => {
                            const out = excluded.includes(r.key);
                            const pos = live.indexOf(r);
                            const band = out ? "Left out" : pos < Math.ceil(live.length / 3) ? "High priority" : pos < Math.ceil((live.length * 2) / 3) ? "Medium priority" : "Maintain confidence";
                            const tone = r.rating == null ? "bg-muted" : r.rating <= 2 ? "bg-conf-low" : r.rating <= 4 ? "bg-conf-mid" : "bg-conf-high";
                            return (
                              <li key={r.key} className={`flex items-center gap-2 rounded-[10px] bg-card px-2.5 py-2 ring-1 ring-border ${isSub(r.topic) ? "ml-6" : ""} ${out ? "opacity-60" : ""}`}>
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={!out}
                                  aria-label={`Include ${subLabel(r.topic)}`}
                                  onClick={() => setExcluded((prev) => (out ? prev.filter((k) => k !== r.key) : [...prev, r.key]))}
                                  className={`grid size-5 shrink-0 place-items-center rounded-[6px] ${!out ? "bg-selected" : "ring-1 ring-border"}`}
                                >
                                  {!out ? <Check className="size-3 text-selected-foreground" strokeWidth={3} /> : null}
                                </button>
                                <span className={`size-2.5 shrink-0 rounded-full ${tone}`} aria-hidden="true" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-[13px] font-extrabold">{subLabel(r.topic)}</p>
                                  <p className="text-[11px] font-bold text-muted-foreground">{band} · {r.reason}</p>
                                </div>
                                <button type="button" onClick={() => move(r.key, -1)} aria-label={`Move ${r.topic} up`} className="rounded-full px-2 py-1 text-sm font-bold ring-1 ring-border">↑</button>
                                <button type="button" onClick={() => move(r.key, 1)} aria-label={`Move ${r.topic} down`} className="rounded-full px-2 py-1 text-sm font-bold ring-1 ring-border">↓</button>
                              </li>
                            );
                          })}
                        </ol>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 rounded-[10px] bg-secondary px-3 py-2 text-[12px] font-bold">
                {includedSubjects.length} subject{includedSubjects.length === 1 ? "" : "s"} · {orderedRanked.filter((r) => !excluded.includes(r.key) && includedSubjects.includes(r.subject)).length} topics · {totalSessions} sessions over {weeks} week{weeks === 1 ? "" : "s"}
              </p>
              <div className="mt-3 flex flex-wrap gap-3 text-[12px] font-bold">
                <button type="button" className="underline" onClick={() => setStep(2)}>Edit topics and ratings</button>
                <button type="button" className="underline" onClick={() => setStep(3)}>Edit availability</button>
              </div>
            </>
          ) : null}

          {step === 7 ? (
            <>
              <p className="text-lg font-extrabold tracking-tight">You're ready to create your timetable.</p>
              <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                Check your details below. Nothing is created until you choose an option.
              </p>
              <div className="mt-4 space-y-1.5 text-[13px]">
                {picks.map((p) => (
                  <Row
                    key={p.name}
                    label={`${p.name}${p.tier ? ` (${p.tier})` : ""}`}
                    value={`${confidences[p.name] == null ? "Confidence not set" : (confidences[p.name] ?? 0) <= 2 ? "Red confidence" : (confidences[p.name] ?? 0) <= 4 ? "Amber confidence" : "Green confidence"} · ${(examDates[p.name] ?? []).filter(Boolean).length ? `${(examDates[p.name] ?? []).filter(Boolean).length} exam date${(examDates[p.name] ?? []).filter(Boolean).length === 1 ? "" : "s"}` : "No exam date yet"}`}
                  />
                ))}
                <Row label="Study days" value={studyDays.length ? studyDays.join(", ") : "None"} />
                <Row label="Weeks" value={String(weeks)} />
                <Row label="Total sessions" value={String(totalSessions)} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-[12px] font-bold">
                <button type="button" className="underline" onClick={() => setStep(1)}>Change subjects</button>
                <button type="button" className="underline" onClick={() => setStep(4)}>Change exam dates</button>
                <button type="button" className="underline" onClick={() => setStep(3)}>Change revision time</button>
                <button type="button" className="underline" onClick={() => setStep(8)}>Change confidence</button>
              </div>
              <p className="mt-4 text-[13px] font-extrabold">What would you like to do next?</p>
              <p className="text-[12px] font-medium text-muted-foreground">
                A Quick Plan is ready in seconds — you can personalise it later. Or add topics now for a more tailored timetable.
              </p>
            </>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {step !== 1 ? (
              <button
                onClick={() => setStep(step === 4 ? 1 : step === 3 ? 4 : step === 8 ? 3 : step === 7 ? 8 : step === 2 ? 7 : 2)}
                className="rounded-full px-4 py-3 text-sm font-bold text-muted-foreground hover:bg-background"
              >
                Back
              </button>
            ) : null}
            {step === 1 ? (
              <button onClick={() => setStep(4)} disabled={!canContinue} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">
                Continue to exam dates
              </button>
            ) : null}
            {step === 4 ? (
              <button onClick={() => setStep(3)} className="flex-1 rounded-full py-3 text-sm font-extrabold bg-primary text-primary-foreground">Continue to study time</button>
            ) : null}
            {step === 3 ? (
              <button onClick={() => setStep(8)} disabled={!canContinue} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">
                Continue to confidence
              </button>
            ) : null}
            {step === 8 ? (
              <button onClick={() => setStep(7)} disabled={!canContinue} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">Review my details</button>
            ) : null}
            {step === 7 ? (
              <>
                <button onClick={() => void generate("quick")} disabled={generating || !readyForPlan} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">
                  {generating ? "Building your timetable…" : "Create my Quick Plan"}
                </button>
                <button
                  onClick={() => { setTopicsVisited(true); setOpenSubject(picks[0]?.name ?? null); setStep(2); }}
                  disabled={!readyForPlan}
                  className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-foreground text-background"
                >
                  Check what I know (Step 2)
                </button>
              </>
            ) : null}
            {step === 2 ? (
              <>
                <button onClick={openPriorities} disabled={!readyForPlan} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">
                  Next: choose what to include
                </button>
                <button onClick={() => { setCheckState("skipped"); void generate("quick"); }} disabled={generating || !readyForPlan} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-card text-foreground ring-1 ring-border">
                  {generating ? "Building…" : "Skip — build a Quick Plan"}
                </button>
              </>
            ) : null}
            {step === 6 ? (
              <button onClick={() => void generate("personalised")} disabled={generating || !readyForPlan || includedSubjects.length === 0} className="flex-1 rounded-full py-3 text-sm font-extrabold disabled:opacity-50 bg-primary text-primary-foreground">
                {generating ? "Building your timetable…" : "Build my timetable"}
              </button>
            ) : null}
            <button onClick={saveAndExit} className="w-full rounded-full py-2 text-[12px] font-bold text-muted-foreground underline">
              Save and exit
            </button>
          </div>
          {!canContinue ? (
            <div className="mt-2 rounded-[10px] bg-destructive/10 p-3 text-[12px] font-bold text-destructive" role="alert">
              <p>Before you continue:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {(step === 1
                  ? [
                      nameError,
                      picks.length === 0 ? "Choose at least one subject." : null,
                      missingTierNames.length ? `Choose a tier for ${missingTierNames.join(", ")}.` : null,
                    ]
                  : step === 8 ? [missingConfidence.length ? `Choose how confident you feel in ${missingConfidence.join(", ")}.` : null]
                  : step === 7 ? [nameError, picks.length === 0 ? "Choose at least one subject." : null, missingTierNames.length ? `Choose a tier for ${missingTierNames.join(", ")}.` : null, !startDate ? "Choose a plan start date." : null, studyDays.length === 0 ? "Choose at least one study day." : null, holidayError ? "Fix the holiday dates." : null, missingConfidence.length ? `Choose how confident you feel in ${missingConfidence.join(", ")}.` : null]
                  : [
                      !startDate ? "Choose a plan start date." : null,
                      studyDays.length === 0 ? "Choose at least one study day." : null,
                      holidayError ? "Fix the holiday dates." : null,
                    ]
                )
                  .filter(Boolean)
                  .map((msg) => <li key={msg}>{msg}</li>)}
              </ul>
            </div>
          ) : null}
          {holidayError ? <p className="mt-2 text-[12px] font-bold text-destructive">Fix the holiday dates before generating your timetable.</p> : null}
        </div>
      </div>
      {preview ? (
        <div role="dialog" aria-modal="true" aria-labelledby="rebuild-title" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/50 p-4">
          <div className="w-full max-w-md rounded-[16px] bg-card p-5 shadow-xl">
            <h2 id="rebuild-title" className="text-lg font-extrabold">Before we rebuild your timetable</h2>
            <p className="mt-1 text-[13px] font-medium text-muted-foreground">Here is what will change:</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] font-medium">
              {preview.changes.length ? preview.changes.map((c) => <li key={c}>{c}</li>) : <li>No changes to subjects or time — sessions will be re-spread using your latest ratings.</li>}
            </ul>
            <p className="mt-3 rounded-[10px] bg-secondary px-3 py-2 text-[12px] font-bold">
              {preview.completed} completed session{preview.completed === 1 ? "" : "s"} and your notes will be kept. Sessions not yet done will be replaced.
            </p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setPreview(null)} className="flex-1 rounded-full py-3 text-sm font-bold ring-1 ring-border">Go back</button>
              <button
                onClick={() => { const k = preview.kind; setPreview(null); void runGenerate(k); }}
                className="flex-1 rounded-full py-3 text-sm font-extrabold bg-primary text-primary-foreground"
              >
                Rebuild timetable
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[10px] bg-background px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-extrabold">{value}</span>
    </div>
  );
}

function manualLines(text: string | undefined) {
  return (text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function TopicRow({
  label,
  detail,
  on,
  onClick,
}: {
  label: string;
  detail: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-card"
    >
      <span
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px] ${
          on ? "bg-selected" : "ring-1 ring-border"
        }`}
      >
        {on ? <Check className="size-3 text-background" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-bold">{label}</span>
        {detail ? (
          <span className="block text-[12px] font-medium leading-relaxed text-muted-foreground">
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}
