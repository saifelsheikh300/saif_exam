-- Saif Exam — Migration 0010: RLS performance and workspace initializer hardening
-- The signup trigger invokes initialize_user_workspace as its SECURITY DEFINER owner.
-- Direct authenticated execution is not needed and would allow callers to supply another user UUID.
REVOKE EXECUTE ON FUNCTION public.initialize_user_workspace(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  p RECORD;
  v_qual TEXT;
  v_check TEXT;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        COALESCE(qual, '') ILIKE '%auth.uid()%'
        OR COALESCE(with_check, '') ILIKE '%auth.uid()%'
      )
  LOOP
    v_qual := p.qual;
    v_check := p.with_check;

    IF v_qual IS NOT NULL AND v_qual ILIKE '%auth.uid()%' THEN
      v_qual := replace(v_qual, 'auth.uid()', '(select auth.uid())');
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I USING (%s)',
        p.policyname, p.schemaname, p.tablename, v_qual
      );
    END IF;

    IF v_check IS NOT NULL AND v_check ILIKE '%auth.uid()%' THEN
      v_check := replace(v_check, 'auth.uid()', '(select auth.uid())');
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I WITH CHECK (%s)',
        p.policyname, p.schemaname, p.tablename, v_check
      );
    END IF;
  END LOOP;
END $$;
