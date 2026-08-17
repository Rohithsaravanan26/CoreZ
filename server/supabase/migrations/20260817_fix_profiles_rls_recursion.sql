-- Apply this migration once in the Supabase SQL Editor for existing projects.
-- It removes RLS policy recursion caused by querying profiles from a profiles policy.

CREATE OR REPLACE FUNCTION public.is_ops()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_ops = TRUE
  );
$$;

DROP POLICY IF EXISTS "profiles_ops_read" ON public.profiles;
CREATE POLICY "profiles_ops_read" ON public.profiles FOR SELECT USING (public.is_ops());

DROP POLICY IF EXISTS "projects_ops_all" ON public.projects;
CREATE POLICY "projects_ops_all" ON public.projects USING (public.is_ops());

DROP POLICY IF EXISTS "proposals_ops_all" ON public.proposals;
CREATE POLICY "proposals_ops_all" ON public.proposals USING (public.is_ops());

DROP POLICY IF EXISTS "deliverables_ops_all" ON public.deliverables;
CREATE POLICY "deliverables_ops_all" ON public.deliverables USING (public.is_ops());

DROP POLICY IF EXISTS "messages_ops_all" ON public.project_messages;
CREATE POLICY "messages_ops_all" ON public.project_messages USING (public.is_ops());

DROP POLICY IF EXISTS "payouts_ops_all" ON public.payout_requests;
CREATE POLICY "payouts_ops_all" ON public.payout_requests USING (public.is_ops());
