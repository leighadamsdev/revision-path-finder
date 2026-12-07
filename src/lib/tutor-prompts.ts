import { supabase } from "@/integrations/supabase/client";

/** The choices behind a tutor prompt, so it can be reopened and changed. */
export type TutorPromptSettings = {
  subject: string;
  board: string;
  tier: string;
  examDate: string;
  chosen: string[];
  own: string[];
  rated: { text: string; rating: number | null }[];
  style: Record<string, unknown>;
  assistant: string;
};

export type SavedTutorPrompt = {
  id: string;
  title: string;
  subject: string;
  prompt: string;
  settings: TutorPromptSettings;
  updated_at: string;
};

/** Every saved prompt is titled after its subject, e.g. "Biology Tutor Prompt". */
export const tutorPromptTitle = (subject: string) => `${subject.trim() || "GCSE"} Tutor Prompt`;

// tutor_prompts is newer than the generated database types, so it's queried untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from("tutor_prompts");

export async function fetchTutorPrompts(): Promise<SavedTutorPrompt[]> {
  const { data, error } = await table()
    .select("id, title, subject, prompt, settings, updated_at")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedTutorPrompt[];
}

/** Saves the prompt as "<Subject> Tutor Prompt", replacing an earlier one with that title. */
export async function saveTutorPrompt(prompt: string, settings: TutorPromptSettings) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Please sign in again.");
  const title = tutorPromptTitle(settings.subject);
  const { error } = await table().upsert(
    {
      user_id: userId,
      title,
      subject: settings.subject,
      prompt,
      settings,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,title" },
  );
  if (error) throw error;
  return title;
}

export async function deleteTutorPrompt(id: string) {
  const { error } = await table().delete().eq("id", id);
  if (error) throw error;
}
