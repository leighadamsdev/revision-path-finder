CREATE TABLE public.premium_signup_promotion (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.premium_signup_promotion TO service_role;
ALTER TABLE public.premium_signup_promotion ENABLE ROW LEVEL SECURITY;
INSERT INTO public.premium_signup_promotion (id, enabled) VALUES (true, true);

CREATE OR REPLACE FUNCTION public.grant_signup_premium()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.premium_signup_promotion p
    JOIN auth.users u ON u.id = NEW.id
    WHERE p.id AND p.enabled AND u.created_at >= p.starts_at
  ) THEN
    INSERT INTO public.subscribers (user_id, complimentary, subscribed, plan)
    VALUES (NEW.id, true, false, 'premium')
    ON CONFLICT (user_id) DO UPDATE SET complimentary = true;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_signup_premium() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER grant_new_profile_premium AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.grant_signup_premium();

CREATE OR REPLACE FUNCTION public.create_signup_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_signup_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER create_new_account_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_signup_profile();