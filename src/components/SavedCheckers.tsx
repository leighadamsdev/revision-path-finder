import { useCallback, useEffect, useMemo, useState } from "react";
import { Eraser, FolderOpen, Printer, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useBlocker } from "@tanstack/react-router";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkerPrintSelection } from "@/lib/checker-print-selection";

type Saved = { id: string; subject: string; topic: string; rows: string[]; updated_at: string };
export type CheckerToPrint = { subject: string; topic: string; components: string[] };

function savedDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

/** Library of reusable Knowledge Checkers, grouped by subject. Loading gives a fresh, blank copy. */
export function SavedCheckers({
  subject,
  topic,
  components,
  onLoad,
  onSaved,
  onPrint,
  subjectNames,
  onSelectSubject,
  onCreate,
  dirty,
}: {
  subject: string;
  topic: string;
  components: string[];
  onLoad: (c: CheckerToPrint) => void;
  /** Runs once a save lands, so the page can be cleared ready for the next checker. */
  onSaved: () => void;
  /** Prints blank saved checkers, with every topic area or paper on a fresh page. */
  onPrint: (checkers: CheckerToPrint[]) => void;
  subjectNames: string[];
  onSelectSubject: (subject: string) => void;
  onCreate: (subject: string) => void;
  dirty: boolean;
}) {
  const [items, setItems] = useState<Saved[]>([]);
  const [busy, setBusy] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedCheckerId, setSelectedCheckerId] = useState("");
  const blocker = useBlocker({ shouldBlockFn: () => dirty, enableBeforeUnload: dirty, withResolver: true });

  const refresh = useCallback(async () => {
    const { data } = await supabase.from("knowledge_checkers").select("id,subject,topic,rows,updated_at").order("subject").order("topic");
    setItems((data ?? []).map((d) => ({ ...d, rows: Array.isArray(d.rows) ? (d.rows as string[]) : [] })));
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const groups = useMemo(() => {
    const m = new Map<string, Saved[]>();
    for (const i of items) {
      const k = i.subject.trim() || "No subject";
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()];
  }, [items]);

  const names = [...new Set([...subjectNames, ...groups.map(([name]) => name)])];
  const activeGroup = groups.find(([name]) => name === selectedSubject);
  const subjectCheckers = activeGroup?.[1] ?? [];
  const activeChecker = subjectCheckers.find((checker) => checker.id === selectedCheckerId) ?? subjectCheckers[0];

  const printable = (checkers: Saved[]): CheckerToPrint[] =>
    checkers.map((checker) => ({ subject: checker.subject, topic: checker.topic, components: checker.rows }));

  async function save() {
    const rows = components.map((c) => c.trim()).filter(Boolean);
    if (!subject.trim() || !topic.trim()) { toast.error("Add a subject and topic title first."); return false; }
    if (!rows.length) { toast.error("Add at least one key component first."); return false; }
    setBusy(true);
    const existing = items.find((i) => i.subject.trim().toLowerCase() === subject.trim().toLowerCase() && i.topic.trim().toLowerCase() === topic.trim().toLowerCase());
    const { data: saved, error } = existing
      ? await supabase.from("knowledge_checkers").update({ rows }).eq("id", existing.id).select("id").single()
      : await supabase.from("knowledge_checkers").insert({ subject: subject.trim(), topic: topic.trim(), rows }).select("id").single();
    setBusy(false);
    if (error) { toast.error("Couldn't save — try again."); return false; }
    toast.success(existing ? "Saved checker updated. Blank sheet ready." : "Saved to your checker library. Blank sheet ready.");
    setSelectedSubject(existing?.subject.trim() || subject.trim());
    setSelectedCheckerId(saved.id);
    await refresh();
    onSaved();
    return true;
  }

  /** Empties the whole library — the recovery option when a checker was saved or named wrong. */
  async function clearAll() {
    if (!items.length) return;
    setBusy(true);
    const { error } = await supabase.from("knowledge_checkers").delete().in("id", items.map((i) => i.id));
    setBusy(false);
    if (error) return void toast.error("Couldn't clear the library — try again.");
    toast.success(`Cleared ${items.length} saved ${items.length === 1 ? "checker" : "checkers"}.`);
    void refresh();
  }

  return (
    <section className="mt-8 rounded-[8px] border border-border bg-card p-5 shadow-sm print:hidden">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-extrabold uppercase text-muted-foreground">My checker library</p>
          <h2 className="mt-1 text-2xl font-extrabold">Saved Knowledge Checkers</h2>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">Save the key components once, then open or print a fresh copy whenever you revise that topic again. Each saved topic area or paper prints on a separate page.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => void save()}><Save /> Save this checker</Button>
          {items.length > 0 ? (
            <Button type="button" variant="outline" disabled={!activeChecker} onClick={() => onPrint(printable(checkerPrintSelection(activeChecker)))}><Printer /> Print this checker</Button>
          ) : null}
          {groups.length > 0 ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" disabled={busy} className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"><Eraser /> Clear all saved</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear every saved checker?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This deletes all {items.length} saved {items.length === 1 ? "checker" : "checkers"} from your library. The sheet you are working on stays as it is.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep my library</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void clearAll()}>Yes, clear all</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {names.map((name) => <Button key={name} type="button" variant="outline" aria-pressed={selectedSubject === name} onClick={() => { setSelectedSubject(name); setSelectedCheckerId(""); onSelectSubject(name); }} className={`h-auto min-h-12 whitespace-normal ${selectedSubject === name ? "border-selected bg-selected text-selected-foreground" : ""}`}>{name}</Button>)}
      </div>
      {(items.length === 0 || (selectedSubject && !subjectCheckers.length)) ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold text-muted-foreground">You don’t have any knowledge checkers saved{items.length ? ` for ${selectedSubject}` : ""}. Do you want to create one?</p>
          <Button type="button" variant="outline" onClick={() => onCreate(selectedSubject)}>Create a knowledge checker</Button>
        </div>
      ) : !selectedSubject ? <p className="mt-4 text-sm text-muted-foreground">Click a subject to see your saved knowledge checkers.</p> : (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm font-bold">
              Select a saved knowledge checker
              <select className="mt-1 w-full min-w-0 rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground" value={activeChecker?.id ?? ""} onChange={(event) => setSelectedCheckerId(event.target.value)}>
                {subjectCheckers.map((checker) => <option key={checker.id} value={checker.id}>{checker.topic} · {savedDate(checker.updated_at)} · RevPlan</option>)}
              </select>
            </label>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={() => onPrint(printable(subjectCheckers))}><Printer /> Print this subject</Button>
          {activeChecker ? (() => {
            const c = activeChecker;
            return (
                  <div className="flex flex-wrap items-center gap-2 rounded-[8px] bg-background px-3 py-2 ring-1 ring-border">
                    <span className="min-w-0 flex-1 text-sm font-bold">
                      <span className="block">{c.subject.trim() || "No subject"} · {savedDate(c.updated_at)} · RevPlan</span>
                      <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{c.topic} · {c.rows.length} components</span>
                    </span>
                    <Button type="button" size="sm" variant="outline" onClick={() => { onLoad({ subject: c.subject, topic: c.topic, components: c.rows }); window.scrollTo({ top: 0, behavior: "smooth" }); toast.success("Fresh copy opened."); }}><FolderOpen /> Open</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => onPrint(printable([c]))}><Printer /> Print</Button>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${c.topic}`} onClick={async () => { if (!window.confirm(`Delete saved checker “${c.topic}”?`)) return; await supabase.from("knowledge_checkers").delete().eq("id", c.id); void refresh(); }}><Trash2 /></Button>
                  </div>
            );
          })() : null}
        </div>
      )}
      <AlertDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save your knowledge checker before leaving?</AlertDialogTitle>
            <AlertDialogDescription>Save the subject, topic and key components to your library for reuse. Unsaved work will be cleared when you leave.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep working</AlertDialogCancel>
            <Button variant="outline" disabled={busy} onClick={() => blocker.proceed?.()}>Leave without saving</Button>
            <Button disabled={busy} onClick={async () => { if (await save()) blocker.proceed?.(); }}>Save and leave</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
