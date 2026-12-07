import {
  ChoiceGroup,
  Field,
  MultiGroup,
  QuickButton,
  Section,
  select,
} from "@/components/PromptForm";
import { PremiumPage } from "@/components/PremiumPage";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Check, Copy, Download, ExternalLink, FolderOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { GCSE_SUBJECTS, SUBJECT_GROUPS, isTiered } from "@/lib/gcse-subjects";
import { subjectUnits } from "@/lib/gcse-topics";
import { timetableBoard, timetableExams } from "@/lib/exam-timetable";
import { specUnits } from "@/lib/spec-topics";
import {
  ACTIVITIES,
  APPROACHES,
  ASSISTANTS,
  DEFAULT_RULES,
  DIFFICULTIES,
  NEEDS,
  RESPONSE_LENGTHS,
  RULES,
  TONES,
  buildTutorPrompt,
  defaultQuestionTypes,
  questionTypesFor,
  type AssistantValue,
  type Choice,
  type TutorForm,
  type TutorTopic,
} from "@/lib/tutor-prompt";
import { takeTutorHandoff, tutorTier } from "@/lib/tutor-handoff";
import {
  deleteTutorPrompt,
  fetchTutorPrompts,
  saveTutorPrompt,
  tutorPromptTitle,
  type SavedTutorPrompt,
} from "@/lib/tutor-prompts";

export const Route = createFileRoute("/_authenticated/ai-tutor")({
  head: () => ({
    meta: [
      { title: "Build my AI tutor — RevPlan" },
      {
        name: "description",
        content:
          "Fill in a short form to create a prompt that turns ChatGPT, Claude, Gemini or Copilot into your own GCSE tutor.",
      },
      { property: "og:title", content: "Build my AI tutor — RevPlan" },
      {
        property: "og:description",
        content: "Create your own GCSE AI tutor prompt in a few clicks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <PremiumPage feature="Build my AI tutor">
      <AiTutorPage />
    </PremiumPage>
  ),
});

const BOARDS = ["AQA", "Edexcel (Pearson)", "OCR", "WJEC / Eduqas", "CCEA", "Other"];
const GRADES = ["9", "8", "7", "6", "5", "4", "3"];
const MINUTES = ["15", "20", "30", "45", "60"];
const SAVE_KEY = "revplan.aiTutor";

type TopicOption = { key: string; label: string };

const BLANK: Omit<TutorForm, "subject" | "board" | "tier" | "examDate" | "topics"> = {
  targetGrade: "",
  approach: "explain-test",
  tone: "encouraging",
  activities: ["explain", "check", "exam-q", "mark"],
  questionTypes: ["short"],
  difficulty: "build",
  responseLength: "short",
  sessionMinutes: "30",
  needs: [],
  rules: DEFAULT_RULES,
  name: "",
  extra: "",
};

type Style = typeof BLANK;

function loadStyle(): Style {
  try {
    return {
      ...BLANK,
      ...(JSON.parse(window.localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Style>),
    };
  } catch {
    return BLANK;
  }
}

function AiTutorPage() {
  const [subject, setSubject] = useState("");
  const [board, setBoard] = useState("");
  const [tier, setTier] = useState("");
  const [examDate, setExamDate] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [own, setOwn] = useState<string[]>([]);
  /** Topics the student rated red, passed in from Rate my topics. */
  const [rated, setRated] = useState<TutorTopic[]>([]);
  const [ownDraft, setOwnDraft] = useState("");
  const [style, setStyle] = useState<Style>(BLANK);
  const [assistant, setAssistant] = useState<AssistantValue>("chatgpt");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const saved = useQuery({ queryKey: ["tutor-prompts"], queryFn: fetchTutorPrompts });

  useEffect(() => {
    setStyle(loadStyle());
    const h = takeTutorHandoff();
    if (!h || !GCSE_SUBJECTS.some((s) => s.name === h.subject)) return;
    chooseSubject(h.subject);
    const b = h.board && BOARDS.includes(h.board) ? h.board : "";
    const t = isTiered(h.subject) ? tutorTier(h.tier) : "Not tiered";
    setBoard(b);
    setTier(t);
    setExamDate(nextExam(h.subject, b, t));
    setRated(h.topics.filter((x) => x.text.trim()));
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(style));
    } catch {
      /* storage unavailable */
    }
  }, [style]);

  /** Topics to choose from: the exam-board list, otherwise the DfE list. */
  const topicOptions: TopicOption[] = useMemo(() => {
    if (!subject) return [];
    const spec = specUnits(subject);
    const units = spec.length ? spec : subjectUnits(subject);
    return units.flatMap((u) =>
      u.elements.map((e) => ({ key: `${u.unit}|${e.label}`, label: e.label })),
    );
  }, [subject]);

  function chooseSubject(name: string) {
    setSubject(name);
    setChosen(new Set());
    setStyle((s) => ({ ...s, questionTypes: defaultQuestionTypes(name) }));
    setOwn([]);
    setRated([]);
    setBoard("");
    setTier(name && !isTiered(name) ? "Not tiered" : "");
    setExamDate("");
  }

  /** The next exam for a subject from the board's official timetable. */
  function nextExam(name: string, b: string, t: string) {
    const today = new Date().toISOString().slice(0, 10);
    return (
      timetableExams(name, timetableBoard(b), t)
        .map((e) => e.date)
        .find((d) => d >= today) ?? ""
    );
  }

  function addOwn() {
    const text = ownDraft.trim();
    if (!text) return;
    if (!own.some((o) => o.toLowerCase() === text.toLowerCase())) setOwn((prev) => [...prev, text]);
    setOwnDraft("");
  }

  function selectWhere(test: (o: TopicOption) => boolean) {
    setChosen(new Set(topicOptions.filter(test).map((o) => o.key)));
  }

  const form: TutorForm = {
    ...style,
    subject,
    board,
    tier,
    examDate,
    topics: [
      ...rated,
      ...topicOptions
        .filter((o) => chosen.has(o.key))
        .map((o) => ({ text: o.label, rating: null })),
      ...own.map((text) => ({ text, rating: null })),
    ],
  };
  const prompt = buildTutorPrompt(form);
  const assistantInfo = ASSISTANTS.find((a) => a.value === assistant)!;

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      toast.success(`Copied. Now paste it into ${assistantInfo.label}.`);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Couldn't copy automatically. Select the text and copy it instead.");
    }
  }

  async function save() {
    if (!subject) return;
    setSaving(true);
    try {
      const title = await saveTutorPrompt(prompt, {
        subject,
        board,
        tier,
        examDate,
        chosen: [...chosen],
        own,
        rated,
        style: style as unknown as Record<string, unknown>,
        assistant,
      });
      const replaced = (saved.data ?? []).some((p) => p.title === title);
      toast.success(replaced ? `Updated "${title}".` : `Saved as "${title}".`);
      await queryClient.invalidateQueries({ queryKey: ["tutor-prompts"] });
    } catch (e) {
      toast.error((e as Error).message || "Couldn't save your prompt. Try again.");
    } finally {
      setSaving(false);
    }
  }

  /** Puts a saved prompt's choices back into the form so it can be changed. */
  function reopen(p: SavedTutorPrompt) {
    const st = p.settings;
    setSubject(st.subject);
    setBoard(st.board ?? "");
    setTier(st.tier ?? "");
    setExamDate(st.examDate ?? "");
    setChosen(new Set(st.chosen ?? []));
    setOwn(st.own ?? []);
    setRated(st.rated ?? []);
    if (st.style) setStyle({ ...BLANK, ...(st.style as Partial<Style>) });
    if (st.assistant && ASSISTANTS.some((a) => a.value === st.assistant))
      setAssistant(st.assistant as AssistantValue);
    toast.success(`Opened "${p.title}". Change anything, then save again to update it.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function copySaved(p: SavedTutorPrompt) {
    try {
      await navigator.clipboard.writeText(p.prompt);
      toast.success(`Copied "${p.title}".`);
    } catch {
      toast.error("Couldn't copy automatically. Open it and copy from there instead.");
    }
  }

  async function remove(p: SavedTutorPrompt) {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await deleteTutorPrompt(p.id);
      toast.success(`Deleted "${p.title}".`);
      await queryClient.invalidateQueries({ queryKey: ["tutor-prompts"] });
    } catch {
      toast.error("Couldn't delete it. Try again.");
    }
  }

  function download() {
    const blob = new Blob([prompt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(subject || "gcse").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-ai-tutor.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const set = <K extends keyof Style>(key: K, value: Style[K]) =>
    setStyle((s) => ({ ...s, [key]: value }));
  const toggle = (key: "activities" | "questionTypes" | "needs" | "rules", value: string) =>
    setStyle((s) => ({
      ...s,
      [key]: s[key].includes(value) ? s[key].filter((v) => v !== value) : [...s[key], value],
    }));

  return (
    <AppShell>
      <div>
        <div className="mx-auto max-w-6xl">
          <h1 className="text-xl font-extrabold tracking-tight">Build my AI tutor</h1>
          <p className="mt-1 max-w-[70ch] text-[13px] font-medium text-muted-foreground">
            Choose your subject, the topics you want help with and how you like to learn. We'll
            write a prompt you can paste into ChatGPT, Claude, Gemini or Copilot to turn it into
            your own GCSE tutor.
          </p>
          {saved.data?.length ? (
            <section
              aria-labelledby="saved-tutors"
              className="mt-5 rounded-[16px] bg-card p-4 ring-1 ring-border"
            >
              <h2 id="saved-tutors" className="text-[15px] font-bold">
                My saved tutor prompts
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {saved.data.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-col gap-2 rounded-[12px] bg-background p-3 ring-1 ring-border"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-bold">{p.title}</p>
                      <p className="text-[12px] font-medium text-muted-foreground">
                        Saved{" "}
                        {new Date(p.updated_at).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button type="button" size="sm" onClick={() => void copySaved(p)}>
                        <Copy /> Copy
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => reopen(p)}>
                        <FolderOpen /> Open
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground"
                        aria-label={`Delete ${p.title}`}
                        onClick={() => void remove(p)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            <div className="min-w-0 space-y-4">
              <Section n={1} title="Subject and exam">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Subject" htmlFor="tutor-subject">
                    <select
                      id="tutor-subject"
                      value={subject}
                      onChange={(e) => chooseSubject(e.target.value)}
                      className={select}
                    >
                      <option value="">Choose a subject…</option>
                      {SUBJECT_GROUPS.map((g) => (
                        <optgroup key={g} label={g}>
                          {GCSE_SUBJECTS.filter((s) => s.group === g).map((s) => (
                            <option key={s.name} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </Field>
                  <Field label="Exam board" htmlFor="tutor-board">
                    <select
                      id="tutor-board"
                      value={board}
                      onChange={(e) => {
                        setBoard(e.target.value);
                        setExamDate(nextExam(subject, e.target.value, tier));
                      }}
                      className={select}
                    >
                      <option value="">Not sure</option>
                      {BOARDS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tier" htmlFor="tutor-tier">
                    <select
                      id="tutor-tier"
                      value={tier}
                      onChange={(e) => {
                        setTier(e.target.value);
                        setExamDate(nextExam(subject, board, e.target.value));
                      }}
                      className={select}
                    >
                      <option value="">Not sure</option>
                      <option value="Foundation">Foundation</option>
                      <option value="Higher">Higher</option>
                      <option value="Not tiered">Not tiered</option>
                    </select>
                  </Field>
                  <Field label="Target grade" htmlFor="tutor-grade">
                    <select
                      id="tutor-grade"
                      value={style.targetGrade}
                      onChange={(e) => set("targetGrade", e.target.value)}
                      className={select}
                    >
                      <option value="">Not set</option>
                      {GRADES.map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Next exam" htmlFor="tutor-exam">
                    <input
                      id="tutor-exam"
                      type="date"
                      value={examDate}
                      onChange={(e) => setExamDate(e.target.value)}
                      className={select}
                    />
                  </Field>
                </div>
              </Section>

              <Section
                n={2}
                title="Topics to work on"
                hint="Tick topics from the list, add your own, or leave it empty and your tutor will ask."
              >
                {!subject ? (
                  <p className="text-[13px] font-medium text-muted-foreground">
                    Choose a subject first.
                  </p>
                ) : (
                  <>
                    {rated.length ? (
                      <div className="mb-3 rounded-[10px] bg-conf-low/10 p-3 ring-1 ring-conf-low/30">
                        <p className="text-[12px] font-extrabold">
                          Your red topics ({rated.length})
                        </p>
                        <p className="text-[12px] font-medium text-muted-foreground">
                          Your tutor will spend most of its time on these.
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {rated.map((r) => (
                            <span
                              key={r.text}
                              title={r.text}
                              className="inline-flex items-center gap-1 rounded-full bg-conf-low px-3 py-1 text-[12px] font-bold text-background"
                            >
                              {r.text.split(": ")[0]}
                              <button
                                type="button"
                                aria-label={`Remove ${r.text.split(": ")[0]}`}
                                onClick={() =>
                                  setRated((prev) => prev.filter((x) => x.text !== r.text))
                                }
                                className="ml-1 opacity-80 hover:opacity-100"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {topicOptions.length ? (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          <QuickButton onClick={() => selectWhere(() => true)}>
                            All ({topicOptions.length})
                          </QuickButton>
                          <QuickButton onClick={() => setChosen(new Set())}>Clear</QuickButton>
                        </div>
                        <div className="mt-2 max-h-72 space-y-0.5 overflow-y-auto rounded-[10px] p-1 ring-1 ring-border">
                          {topicOptions.map((o) => (
                            <label
                              key={o.key}
                              className="flex cursor-pointer items-start gap-2 rounded-[8px] px-2 py-1.5 text-[13px] font-medium hover:bg-background"
                            >
                              <input
                                type="checkbox"
                                checked={chosen.has(o.key)}
                                onChange={() =>
                                  setChosen((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(o.key)) next.delete(o.key);
                                    else next.add(o.key);
                                    return next;
                                  })
                                }
                                className="mt-0.5 size-4 shrink-0 accent-primary"
                              />
                              <span className="min-w-0 flex-1">{o.label}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    ) : null}
                    <form
                      className="mt-2 flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        addOwn();
                      }}
                    >
                      <input
                        id="tutor-own-topic"
                        value={ownDraft}
                        onChange={(e) => setOwnDraft(e.target.value)}
                        placeholder="Add your own topic, e.g. Macbeth: the witches"
                        aria-label="Add your own topic"
                        maxLength={120}
                        className={`${select} mt-0 min-w-0 flex-1`}
                      />
                      <Button type="submit" variant="outline" disabled={!ownDraft.trim()}>
                        Add
                      </Button>
                    </form>
                    {own.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {own.map((o) => (
                          <span
                            key={o}
                            className="inline-flex items-center gap-1 rounded-full bg-structure px-3 py-1 text-[12px] font-bold text-structure-foreground"
                          >
                            {o}
                            <button
                              type="button"
                              aria-label={`Remove ${o}`}
                              onClick={() => setOwn((prev) => prev.filter((x) => x !== o))}
                              className="ml-1 opacity-80 hover:opacity-100"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-1 text-[12px] font-semibold text-muted-foreground">
                      {rated.length + chosen.size + own.length} chosen
                    </p>
                  </>
                )}
              </Section>

              <Section n={3} title="How should your tutor teach?">
                <ChoiceGroup
                  label="Teaching style"
                  options={APPROACHES}
                  value={style.approach}
                  onChange={(v) => set("approach", v)}
                />
                <ChoiceGroup
                  label="Personality"
                  options={TONES}
                  value={style.tone}
                  onChange={(v) => set("tone", v)}
                />
                <MultiGroup
                  label="What should it help with?"
                  options={ACTIVITIES}
                  values={style.activities}
                  onToggle={(v) => toggle("activities", v)}
                />
                <MultiGroup
                  label={subject ? `Types of ${subject} exam question` : "Types of exam question"}
                  options={questionTypesFor(subject)}
                  values={style.questionTypes}
                  onToggle={(v) => toggle("questionTypes", v)}
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Difficulty" htmlFor="tutor-diff">
                    <select
                      id="tutor-diff"
                      value={style.difficulty}
                      onChange={(e) => set("difficulty", e.target.value)}
                      className={select}
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Reply length" htmlFor="tutor-len">
                    <select
                      id="tutor-len"
                      value={style.responseLength}
                      onChange={(e) => set("responseLength", e.target.value)}
                      className={select}
                    >
                      {RESPONSE_LENGTHS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Session length" htmlFor="tutor-mins">
                    <select
                      id="tutor-mins"
                      value={style.sessionMinutes}
                      onChange={(e) => set("sessionMinutes", e.target.value)}
                      className={select}
                    >
                      {MINUTES.map((m) => (
                        <option key={m} value={m}>
                          {m} minutes
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </Section>

              <Section
                n={4}
                title="About you (optional)"
                hint="Helps your tutor fit how you learn. Don't add personal details like your school or address."
              >
                <MultiGroup
                  label="Anything that helps you learn?"
                  options={NEEDS}
                  values={style.needs}
                  onToggle={(v) => toggle("needs", v)}
                />
                <Field label="What should your tutor call you?" htmlFor="tutor-name">
                  <input
                    id="tutor-name"
                    value={style.name}
                    onChange={(e) => set("name", e.target.value)}
                    placeholder="First name or nickname"
                    className={select}
                    maxLength={30}
                  />
                </Field>
                <Field label="Anything else?" htmlFor="tutor-extra">
                  <textarea
                    id="tutor-extra"
                    value={style.extra}
                    onChange={(e) => set("extra", e.target.value)}
                    rows={3}
                    maxLength={600}
                    placeholder="e.g. I keep losing marks on 6-mark questions. I'm studying An Inspector Calls and Macbeth."
                    className={`${select} h-auto`}
                  />
                </Field>
              </Section>

              <Section
                n={5}
                title="Tutor rules"
                hint="Good habits for an AI tutor. Untick any you don't want."
              >
                <MultiGroup
                  label=""
                  options={RULES}
                  values={style.rules}
                  onToggle={(v) => toggle("rules", v)}
                />
              </Section>
            </div>

            <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
              <div className="rounded-[16px] bg-card p-4 ring-1 ring-border">
                <p className="text-sm font-extrabold">Your tutor prompt</p>
                <Field label="Which AI will you use?" htmlFor="tutor-ai">
                  <select
                    id="tutor-ai"
                    value={assistant}
                    onChange={(e) => setAssistant(e.target.value as AssistantValue)}
                    className={select}
                  >
                    {ASSISTANTS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <pre className="mt-3 max-h-[26rem] overflow-y-auto whitespace-pre-wrap rounded-[10px] bg-background p-3 text-[12px] font-medium leading-relaxed ring-1 ring-border">
                  {prompt}
                </pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void copy()} disabled={!subject}>
                    {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy prompt"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void save()}
                    disabled={!subject || saving}
                  >
                    <Bookmark /> {saving ? "Saving…" : "Save"}
                  </Button>
                  <Button type="button" variant="outline" onClick={download} disabled={!subject}>
                    <Download /> Download
                  </Button>
                  {assistantInfo.url ? (
                    <Button asChild variant="outline">
                      <a href={assistantInfo.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink /> Open {assistantInfo.label}
                      </a>
                    </Button>
                  ) : null}
                </div>
                {subject ? (
                  <p className="mt-2 text-[12px] font-medium text-muted-foreground">
                    Saves as{" "}
                    <strong className="text-foreground">{tutorPromptTitle(subject)}</strong>. Saving
                    again updates it.
                  </p>
                ) : null}
                <ol className="mt-3 list-decimal space-y-1 pl-5 text-[12px] font-medium text-muted-foreground">
                  <li>Copy the prompt.</li>
                  <li>{assistantInfo.howTo}</li>
                  <li>Answer your tutor's first questions and get going.</li>
                </ol>
                <p className="mt-3 text-[11px] font-semibold text-muted-foreground">
                  AI tutors can make mistakes. Check important facts against your notes, textbook or
                  exam board.
                </p>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
