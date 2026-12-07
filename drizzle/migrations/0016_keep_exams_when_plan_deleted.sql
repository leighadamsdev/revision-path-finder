-- A student's exams (official GCSE papers, mocks and other exams) belong to the student,
-- not to one revision plan. Deleting a plan now keeps its exams, unlinked (plan_id NULL),
-- so they can be linked to the next plan. The national timetable itself lives in the app
-- and in official_exams, and was never affected.

ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
--> statement-breakpoint
UPDATE public.exams e SET user_id = p.profile_id
  FROM public.plans p
  WHERE p.id = e.plan_id AND e.user_id IS NULL;
--> statement-breakpoint
ALTER TABLE public.exams ALTER COLUMN user_id SET DEFAULT auth.uid();
--> statement-breakpoint
ALTER TABLE public.exams ALTER COLUMN user_id SET NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS exams_user_idx ON public.exams (user_id, exam_date);
--> statement-breakpoint
ALTER TABLE public.exams ALTER COLUMN plan_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_plan_id_fkey;
--> statement-breakpoint
ALTER TABLE public.exams ADD CONSTRAINT exams_plan_id_fkey
  FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE SET NULL;
--> statement-breakpoint
-- An exam with no plan covers all its topics: its topic links belonged to the old plan.
CREATE OR REPLACE FUNCTION public.exams_unlinked_cover_all_topics()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.plan_id IS NULL THEN
    NEW.all_topics := true;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS exams_unlinked_cover_all_topics ON public.exams;
--> statement-breakpoint
CREATE TRIGGER exams_unlinked_cover_all_topics
  BEFORE INSERT OR UPDATE OF plan_id ON public.exams
  FOR EACH ROW EXECUTE FUNCTION public.exams_unlinked_cover_all_topics();
--> statement-breakpoint
-- Students own their exams directly; a linked plan must be theirs too.
DROP POLICY IF EXISTS "own exams" ON public.exams;
--> statement-breakpoint
CREATE POLICY "own exams" ON public.exams FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (
      plan_id IS NULL
      OR EXISTS (SELECT 1 FROM public.plans p WHERE p.id = exams.plan_id AND p.profile_id = auth.uid())
    )
  );
