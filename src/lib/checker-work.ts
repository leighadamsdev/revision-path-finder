/** Empty starter bullets are not unfinished work, but any entered content is. */
export function hasCheckerWork(draft: {
  subject: string;
  topic: string;
  date: string;
  rows: { component: string; recall: string; gaps: string }[];
}) {
  const hasText = (value: string) => value.replace(/[•\s]/g, "").length > 0;
  return Boolean(draft.subject.trim() || draft.topic.trim() || draft.date.trim() ||
    draft.rows.some((row) => row.component.trim() || hasText(row.recall) || hasText(row.gaps)));
}