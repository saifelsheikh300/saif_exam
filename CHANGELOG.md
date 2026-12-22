# Saif Exam — Changelog

## v1.0.0 — 2026-12-22

### Database & Backend (`saif-exam` / `cdcuehzzxsmgjplpyaic`)
- Created isolated Supabase project `saif-exam` (`eu-west-1`, PostgreSQL 17.6), leaving `athar3.eg` completely untouched.
- Applied 9 SQL migrations (`0001`–`0009`):
  - `0001_identity_and_academic`: Profiles, preferences, settings, subjects, chapters, units, lectures, study sessions/progress, schedule, assignments, review sessions.
  - `0002_sources_and_storage`: Lecture sources, immutable versions, full-text searchable chunks, processing jobs, private `study-materials` bucket (25 MB) + prefix-scoped storage RLS.
  - `0003_ai_and_prompts`: AI provider registry, models, routing connections, prompt templates/versions, async jobs, usage logs.
  - `0004_questions_exams_grading`: Normalized questions/options, **answer-key isolated** `question_answer_keys`, source traceability, validation logs, exams, attempts, answers, rubrics, grading results, immutable audit logs.
  - `0005_mistakes_analytics_system`: Mistakes, spaced review logs, performance snapshots, topic performance, notifications, activity logs, system jobs.
  - `0006_security_rpcs_and_triggers`: Readiness trigger, progress logging trigger, exam totals trigger, and 5 secure exam/grading RPCs.
  - `0007_default_seed_templates`: Idempotent workspace initialization seeding 5 core subjects, 6 honest AI providers, and 6 prompt templates (zero fake scores/data).
  - `0008_security_hardening`: Fixed `search_path`, revoked `EXECUTE` on internal/trigger functions from `PUBLIC`/`anon`/`authenticated`, and added self-ownership guard in `initialize_user_workspace()`.
  - `0009_fix_progress_trigger`: Fixed `trg_lectures_progress_log` to fire on `AFTER INSERT OR UPDATE` so automatic trigger upgrades to `ready_for_exam` are always recorded in `study_progress`.

### Edge Functions (Deployed & `ACTIVE` on `cdcuehzzxsmgjplpyaic`, `verify_jwt: true`)
- `_shared/`: `cors.ts`, `response.ts`, `auth.ts`, `providers.ts`.
- `provider-health-check`, `ai-generate-exam` (with personalized weakness context & enum sanitization), `ai-grade-answer`, `ai-analyze-source`, `ai-validate-question`.
- Added `.gitignore` protecting `.env*` and local temp files ahead of GitHub push.

### Frontend (Zero-Build HTML5 / CSS3 / Vanilla ES6+)
- Full Dark Navy RTL/LTR design system (9 CSS modules) with glassmorphism, responsive drawer navigation, subtle reduced-motion-safe animations, and optional light theme.
- 16 modular HTML pages covering Login, Dashboard, Subjects/Chapters/Units, Lectures, Scheduler, Source Library, AI Hub, Prompt Studio, Exam Factory (+ Exam Preview modal), Question Bank, Exam Player, Exam Results, Review Center, Mistake Bank, Analytics, and Settings.
- Pure SVG animated charts and dynamic KaTeX formula rendering.
