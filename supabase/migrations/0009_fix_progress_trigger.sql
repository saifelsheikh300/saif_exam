-- ============================================================================
-- Saif Exam — Migration 0009: Fix study_progress Trigger Firing
-- PostgreSQL UPDATE OF <col> ignores mutations made by BEFORE UPDATE triggers;
-- use AFTER INSERT OR UPDATE so auto-upgrades to ready_for_exam are logged.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_lectures_progress_log ON public.lectures;
CREATE TRIGGER trg_lectures_progress_log
  AFTER INSERT OR UPDATE
  ON public.lectures
  FOR EACH ROW EXECUTE FUNCTION public.log_lecture_progress();
