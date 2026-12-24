-- RLS stays the row-level guard; these are the missing table privileges. anon gets nothing.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
-- Server-only writes (done by SECURITY DEFINER RPCs)
REVOKE INSERT, UPDATE, DELETE ON public.exam_attempts, public.grading_results, public.grading_audit_logs FROM authenticated;
-- Answer keys are write-only for clients
REVOKE SELECT, DELETE ON public.question_answer_keys FROM authenticated;
REVOKE DELETE ON public.student_answers FROM authenticated;
-- Edge Functions use the service role
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
