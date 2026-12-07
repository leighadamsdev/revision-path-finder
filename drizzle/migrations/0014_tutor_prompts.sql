-- Saved AI tutor prompts, titled "<Subject> Tutor Prompt". Each keeps the prompt text and
-- the choices that made it, so a student can copy it again or reopen it to change it.
-- Students see only their own; adding or changing needs Premium.
CREATE TABLE IF NOT EXISTS public.tutor_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  prompt text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
-- One prompt per title: saving "Biology Tutor Prompt" again updates it.
CREATE UNIQUE INDEX IF NOT EXISTS tutor_prompts_user_title_idx ON public.tutor_prompts (user_id, title);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tutor_prompts TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.tutor_prompts TO service_role;
--> statement-breakpoint
ALTER TABLE public.tutor_prompts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "Own tutor prompts" ON public.tutor_prompts;
--> statement-breakpoint
CREATE POLICY "Own tutor prompts" ON public.tutor_prompts FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "Premium to add" ON public.tutor_prompts;
--> statement-breakpoint
DROP POLICY IF EXISTS "Premium to change" ON public.tutor_prompts;
--> statement-breakpoint
CREATE POLICY "Premium to add" ON public.tutor_prompts AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.has_premium(auth.uid()));
--> statement-breakpoint
CREATE POLICY "Premium to change" ON public.tutor_prompts AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.has_premium(auth.uid())) WITH CHECK (public.has_premium(auth.uid()));
