import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Printer } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { ConfidencePicker } from "@/components/ConfidencePicker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useLibrary } from "@/hooks/useLibrary";
import { printFileName, usePrintTitle } from "@/hooks/usePrintTitle";
import { useTopicRatings } from "@/hooks/useTopicRatings";
import { BOARD_INFO, boardsFor, topicList, type Board, type TopicList } from "@/lib/board-topics";
import { confidenceBand } from "@/lib/confidence";
import { GCSE_SUBJECTS, SUBJECT_GROUPS, isTiered, type Tier } from "@/lib/gcse-subjects";

export const Route = createFileRoute("/_authenticated/topic-checker")({
  head: () => ({ meta: [{ title: "Topic Checker | RevPlan" }] }),
  component: TopicCheckerPage,
});

/** The catalogue's two catch-all language entries are left to the named languages. */
const SUBJECTS = GCSE_SUBJECTS.filter(
  (s) => !["Ancient Languages", "Modern Foreign Languages (MFL)"].includes(s.name),
);

const selectClass =
  "mt-1 h-11 w-full rounded-md bg-card px-2 text-sm font-bold normal-case text-foreground ring-1 ring-border";

function TopicCheckerPage() {
  const library = useLibrary();
  const [subject, setSubject] = useState("");
  const [pickedBoard, setPickedBoard] = useState<Board | null>(null);
  const [pickedTier, setPickedTier] = useState<Tier | null>(null);

  const mine = library.subjects.find((s) => s.name.toLowerCase() === subject.toLowerCase());
  const tiered = isTiered(subject);
  const tier: Tier =
    pickedTier ?? (mine?.qualification_level?.includes("Foundation") ? "Foundation" : "Higher");
  const list = subject
    ? topicList(
        subject,
        pickedBoard ? BOARD_INFO[pickedBoard].value : mine?.exam_board,
        tiered ? tier : null,
      )
    : null;

  function chooseSubject(name: string) {
    setSubject(name);
    setPickedBoard(null);
    setPickedTier(null);
  }

  return (
    <AppShell>
      <div className="topic-checker-print mx-auto max-w-3xl">
        <div className="print:hidden">
          <h1 className="text-xl font-extrabold tracking-tight">Topic checker</h1>
          <p className="mt-1 text-[13px] font-medium text-muted-foreground">
            Choose your subject and exam board, then print. Rate yourself here first, or tick Red,
            Amber or Green on paper.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-extrabold uppercase text-muted-foreground">
              Subject
              <select
                value={subject}
                onChange={(e) => chooseSubject(e.target.value)}
                className={selectClass}
              >
                <option value="">Choose a subject…</option>
                {library.subjects.length ? (
                  <optgroup label="My subjects">
                    {SUBJECTS.filter((s) =>
                      library.subjects.some((l) => l.name.toLowerCase() === s.name.toLowerCase()),
                    ).map((s) => (
                      <option key={`mine-${s.name}`} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {SUBJECT_GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {SUBJECTS.filter((s) => s.group === group).map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {list ? (
              <label className="text-xs font-extrabold uppercase text-muted-foreground">
                Exam board
                <select
                  value={list.board}
                  onChange={(e) => setPickedBoard(e.target.value as Board)}
                  disabled={boardsFor(subject).length === 1}
                  className={selectClass}
                >
                  {boardsFor(subject).map((b) => (
                    <option key={b} value={b}>
                      {BOARD_INFO[b].label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {list && tiered ? (
              <label className="text-xs font-extrabold uppercase text-muted-foreground">
                Tier
                <select
                  value={tier}
                  onChange={(e) => setPickedTier(e.target.value as Tier)}
                  className={selectClass}
                >
                  <option value="Higher">Higher</option>
                  <option value="Foundation">Foundation</option>
                </select>
              </label>
            ) : null}
          </div>
          {list?.fallback ? (
            <p className="mt-2 text-[12px] font-semibold text-muted-foreground">
              There's no list for your saved exam board in this subject, so the{" "}
              {BOARD_INFO[list.board].label} list is shown. Check with your teacher before you use
              it.
            </p>
          ) : null}
        </div>

        {list ? (
          <Checker
            // A new list starts with its own lines ticked.
            key={`${subject}|${list.board}|${tiered ? tier : ""}`}
            subject={subject}
            list={list}
            tier={tiered ? tier : null}
          />
        ) : null}
      </div>
    </AppShell>
  );
}

function Checker({ subject, list, tier }: { subject: string; list: TopicList; tier: Tier | null }) {
  const { ratings, rate } = useTopicRatings();
  const mine = ratings[subject] ?? {};
  // Set texts and options start unticked, so a sheet never lists ones the student doesn't study.
  const [included, setIncluded] = useState<Set<string>>(
    () =>
      new Set(list.units.filter((u) => !u.choose).flatMap((u) => u.elements.map((e) => e.label))),
  );
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(
      new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    );
  }, []);

  function setMany(labels: string[], on: boolean) {
    setIncluded((prev) => {
      const next = new Set(prev);
      for (const label of labels) {
        if (on) next.add(label);
        else next.delete(label);
      }
      return next;
    });
  }

  const sheet = useMemo(
    () =>
      list.units
        .map((u) => ({ ...u, elements: u.elements.filter((e) => included.has(e.label)) }))
        .filter((u) => u.elements.length),
    [list, included],
  );
  const lines = sheet.flatMap((u) => u.elements);
  const count = { red: 0, amber: 0, green: 0, unrated: 0 };
  for (const e of lines) count[confidenceBand(mine[e.label])]++;
  const waiting = list.units.filter(
    (u) => u.choose && !u.elements.some((e) => included.has(e.label)),
  );

  usePrintTitle(printFileName([subject, BOARD_INFO[list.board].label, "Topic Checker", today]));

  const printButton = (
    <Button type="button" disabled={!lines.length} onClick={() => window.print()}>
      <Printer /> Print topic checker ({lines.length})
    </Button>
  );

  return (
    <>
      <div className="mt-4 print:hidden">
        <p className="text-[12px] font-medium text-muted-foreground">{list.exam}</p>
        {waiting.length ? (
          <p className="mt-3 rounded-[8px] bg-secondary px-3 py-2 text-[13px] font-semibold">
            Tick the texts or options you study. Nothing is ticked yet in:{" "}
            {waiting.map((u) => u.unit).join("; ")}.
          </p>
        ) : null}
        <div className="mt-3">{printButton}</div>

        <div className="mt-4 space-y-3">
          {list.units.map((unit) => {
            const labels = unit.elements.map((e) => e.label);
            const all = labels.every((l) => included.has(l));
            const some = labels.some((l) => included.has(l));
            return (
              <section key={unit.unit} className="rounded-[12px] bg-card p-4 ring-1 ring-border">
                <label className="flex cursor-pointer items-start gap-2 text-sm font-extrabold">
                  <Checkbox
                    className="mt-0.5"
                    checked={all ? true : some ? "indeterminate" : false}
                    onCheckedChange={() => setMany(labels, !all)}
                  />
                  {unit.unit}
                </label>
                {unit.note ? (
                  <p className="mt-1 pl-6 text-[12px] font-medium text-muted-foreground">
                    {unit.note}
                  </p>
                ) : null}
                <ul className="mt-2 divide-y divide-border">
                  {unit.elements.map((e) => (
                    <li
                      key={e.label}
                      className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center"
                    >
                      <label className="flex flex-1 cursor-pointer items-start gap-2 text-sm font-medium">
                        <Checkbox
                          className="mt-0.5"
                          checked={included.has(e.label)}
                          onCheckedChange={() => setMany([e.label], !included.has(e.label))}
                        />
                        <span>
                          {e.label}
                          {e.higher ? (
                            <span className="text-muted-foreground"> (Higher)</span>
                          ) : null}
                          {e.detail ? (
                            <span className="block text-[12px] text-muted-foreground">
                              {e.detail}
                            </span>
                          ) : null}
                        </span>
                      </label>
                      <ConfidencePicker
                        size="sm"
                        label={`Confidence: ${e.label}`}
                        value={mine[e.label] ?? null}
                        onChange={(value) => void rate(subject, e.label, value)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="mt-4">{printButton}</div>
      </div>

      <div className="topic-checker-sheet">
        <h1>RevPlan topic checker: {subject}</h1>
        <p>
          <strong>
            {BOARD_INFO[list.board].label}
            {list.code ? ` (${list.code})` : ""}
            {tier ? ` · ${tier} tier` : ""}
          </strong>
        </p>
        <p className="topic-checker-exam">{list.exam}</p>
        <p className="topic-checker-name">
          Name: ______________________________ Date: ______________
        </p>
        <p>Tick one box for each topic. Revise the Reds first, then the Ambers.</p>
        {sheet.map((unit) => (
          <table key={unit.unit}>
            <thead>
              <tr>
                <th>{unit.unit}</th>
                <th>Red</th>
                <th>Amber</th>
                <th>Green</th>
              </tr>
            </thead>
            <tbody>
              {unit.elements.map((e) => (
                <tr key={e.label}>
                  <td>
                    {e.label}
                    {e.higher ? " (Higher)" : ""}
                    {e.detail ? <span className="topic-checker-detail">{e.detail}</span> : null}
                  </td>
                  {(["red", "amber", "green"] as const).map((band) => (
                    <td key={band} className="topic-checker-box">
                      {confidenceBand(mine[e.label]) === band ? "☒" : "☐"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
        <p className="topic-checker-total">
          Totals: Red ____ Amber ____ Green ____
          {count.red + count.amber + count.green
            ? ` (rated on screen: ${count.red} red, ${count.amber} amber, ${count.green} green)`
            : ""}
        </p>
      </div>
    </>
  );
}
