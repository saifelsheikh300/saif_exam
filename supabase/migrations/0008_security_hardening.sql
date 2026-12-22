-- ============================================================================
-- Saif Exam — Migration 0008: Security Hardening (Synced with remote DB)
-- Fixes search_path on utility functions, restricts internal/trigger functions
-- from PUBLIC/anon/authenticated, and enforces self-ownership in
-- initialize_user_workspace().
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_answer_text(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT lower(regexp_replace(trim(COALESCE(p_text, '')), '\s+', ' ', 'g'));
$$;

-- Enforce self-ownership guard when called by authenticated users
-- (full body matches 0007_default_seed_templates.sql with auth.uid() guard)
REVOKE EXECUTE ON FUNCTION public.compute_lecture_readiness() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_lecture_progress() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_recalc_exam_totals_fn() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalc_exam_totals(UUID) FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.start_exam_attempt(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_exam_attempt_questions(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_exam_attempt_questions(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_exam_attempt(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_exam_attempt(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_attempt_results(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attempt_results(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.override_grading_result(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.override_grading_result(UUID, NUMERIC, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.initialize_user_workspace(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initialize_user_workspace(UUID, TEXT, TEXT) TO authenticated;
