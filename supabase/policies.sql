-- Row Level Security Policies
-- Run this in Supabase SQL Editor after creating tables.
-- Safe to run again: it replaces every policy on the tables below.
--
-- Signed-in users can read and change only their own rows, except in users and
-- user_rate_limits, which they can only read. Signed-out visitors have no table
-- access. Server code that needs more uses the service role key, which bypasses
-- these policies and must never reach the browser.

-- Remove existing policies on these tables
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename IN (
      'users',
      'research_tasks',
      'user_rate_limits'
    )
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_rate_limits ENABLE ROW LEVEL SECURITY;

-- Signed-out visitors have no table access
REVOKE ALL ON public.users FROM anon;
REVOKE ALL ON public.research_tasks FROM anon;
REVOKE ALL ON public.user_rate_limits FROM anon;

-- Only the server writes to these tables
REVOKE INSERT, UPDATE, DELETE ON public.users FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_rate_limits FROM authenticated;

-- Users
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);

-- Research tasks
CREATE POLICY "research_tasks_select_own" ON public.research_tasks
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "research_tasks_insert_own" ON public.research_tasks
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "research_tasks_update_own" ON public.research_tasks
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "research_tasks_delete_own" ON public.research_tasks
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- User rate limits
CREATE POLICY "user_rate_limits_select_own" ON public.user_rate_limits
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
