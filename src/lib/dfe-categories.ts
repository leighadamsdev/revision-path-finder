import { specUnits } from "./board-topics";

const STOP = new Set(["and", "the", "of", "in", "to", "a", "an", "for", "with", "on", "by", "or", "its", "their", "how", "what", "paper", "section", "topic", "unit"]);

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.replace(/(ies|es|s)$/, "")),
  );
}

export const OTHER_CATEGORY = "Other topics";

/** Groups a subject's topics under the DfE checklist categories, in DfE order; unmatched topics go last under "Other topics". A topic with a stored category always sits under that heading. */
export function groupByDfeCategory<T extends { title: string; items: { title: string }[]; category?: string | null }>(
  subjectName: string,
  topics: T[],
  board?: string | null,
): { category: string; topics: T[] }[] {
  // Headings drop the trailing paper or component tag, e.g. "Marketing (P2)".
  const units = specUnits(subjectName, board).map((u) => ({ ...u, unit: u.unit.replace(/ \([^()]*\)$/, "") }));
  if (!units.length) return topics.length ? [{ category: OTHER_CATEGORY, topics }] : [];
  const unitWords = units.map((u) => ({
    title: words(u.unit),
    all: words([u.unit, ...u.elements.map((e) => e.label)].join(" ")),
  }));
  const buckets = new Map<number, T[]>();
  const own = new Map<string, T[]>();
  for (const t of topics) {
    // A heading the student chose beats the automatic wording match.
    const stored = t.category?.trim().toLowerCase();
    if (stored) {
      const i = units.findIndex((u) => u.unit.trim().toLowerCase() === stored);
      // A heading from another board or an earlier list is the student's own: keep it.
      if (i < 0) own.set(t.category!.trim(), [...(own.get(t.category!.trim()) ?? []), t]);
      else buckets.set(i, [...(buckets.get(i) ?? []), t]);
      continue;
    }
    const tw = words([t.title, ...t.items.map((i) => i.title)].join(" "));
    let best = -1;
    let bestScore = 0;
    unitWords.forEach((u, i) => {
      if (units[i]?.unit.toLowerCase() === t.title.trim().toLowerCase()) { best = i; bestScore = Infinity; return; }
      let score = 0;
      for (const w of tw) { if (u.title.has(w)) score += 3; else if (u.all.has(w)) score += 1; }
      if (score > bestScore) { bestScore = score; best = i; }
    });
    const k = bestScore >= 2 ? best : -1;
    buckets.set(k, [...(buckets.get(k) ?? []), t]);
  }
  const out = units.flatMap((u, i) => (buckets.get(i) ? [{ category: u.unit, topics: buckets.get(i)! }] : []));
  for (const [category, list] of own) out.push({ category, topics: list });
  if (buckets.get(-1)) out.push({ category: OTHER_CATEGORY, topics: buckets.get(-1)! });
  return out;
}
