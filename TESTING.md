# Saif Exam — Testing & Quality Assurance Report

**Test Date:** 2026-12-22
**Target Database:** `saif-exam` (`cdcuehzzxsmgjplpyaic`, PostgreSQL 17.6, `eu-west-1`)

---

## 1. Executed & Passed Tests

### A. Live PostgreSQL Integration & Security Suite (`execute_sql`)
All assertions executed against real database tables, triggers, RLS policies, and RPCs using two temporary `auth.users` accounts (`qa_a@saifexam.local`, `qa_b@saifexam.local`), then cleanly deleted via cascade so **zero test data remains**.

| Test Case | Result | Details |
|---|---|---|
| Signup trigger & workspace seeding | **PASS** | Auto-created `profiles`, `user_preferences`, **5** initial subjects, **6** AI providers (`unconfigured` / `assisted_only`), and **6** prompt templates. |
| Configurable lecture readiness trigger | **PASS** | `explanation_done=true` alone kept `is_exam_ready=false`; adding `assignment_done=true` auto-promoted to `is_exam_ready=true` and `study_status='ready_for_exam'`. |
| Study progress history preservation | **PASS** | **Fixed during QA** — caught PG `UPDATE OF col` quirk in `trg_lectures_progress_log`, applied migration `0009_fix_progress_trigger`, re-verified 2 exact history rows logged. |
| Exam totals trigger (`recalc_exam_totals`) | **PASS** | Adding 2 questions (2 marks + 3 marks) auto-computed `question_count=2, total_marks=5`. |
| Direct answer-key SELECT denial (RLS) | **PASS** | As `authenticated` User A, `SELECT` on `public.question_answer_keys` returned **0 rows**. |
| Server-authoritative attempt creation & resume | **PASS** | `start_exam_attempt()` issued server `expires_at`; calling again returned the **same attempt ID** (no duplicate attempts). |
| Pre-submission question payload safety | **PASS** | `get_exam_attempt_questions()` contained **zero** `correct_answer` fields. |
| Deterministic MCQ + numeric tolerance grading | **PASS** | Wrong MCQ (`B` vs `A`) = 0/2; numeric answer `"5.02 A"` vs `5 ± 0.1` = 3/3. Total = `3/5` (`60%`), status = `graded`. |
| Duplicate submission prevention | **PASS** | Calling `submit_exam_attempt()` a second time returned the locked result unchanged (`total_score=3`). |
| Post-submission results & answer key reveal | **PASS** | `get_attempt_results()` returned `correct_answer="A"` and explanation after submission. |
| Automatic mistake bank creation | **PASS** | Wrong answer Q1 auto-inserted into `mistakes` (`1` row); correct answer Q2 did not. |
| Topic performance aggregation | **PASS** | `قانون أوم` computed `accuracy_percentage = 100%`. |
| In-app notification generation | **PASS** | `submit_exam_attempt()` created 1 notification linking to `exam-results.html?attempt=...`. |
| Manual grade override & immutable audit trail | **PASS** | `override_grading_result()` updated marks to `1` and logged 3 total rows in `grading_audit_logs`. |
| Cross-user RLS isolation (User B → User A) | **PASS** | User B saw **0 rows** of User A's `subjects`, `exams`, and `mistakes`; `get_attempt_results(userA_attempt)` raised an exception. |
| Anonymous RPC denial (`anon` role) | **PASS** | `anon` execution of `start_exam_attempt()` raised permission denied. |

### B. Supabase Security Advisor Audit (`get_advisors`)
| Check | Result |
|---|---|
| RLS enabled on all `public` tables | **PASS** (43 / 43 tables `rls_enabled: true`) |
| `function_search_path_mutable` | **PASS** (0 warnings after `0008_security_hardening`) |
| `anon_security_definer_function_executable` | **PASS** (0 warnings after `0008_security_hardening`) |
| `authenticated_security_definer_function_executable` | **EXPECTED** (6 intentional owner-scoped RPCs enforcing `auth.uid()`) |

### C. Static Frontend Integrity Scan (PowerShell)
| Check | Result |
|---|---|
| HTML files verified | **17** (`index`, `login`, `dashboard`, `subjects`, `lectures`, `scheduler`, `library`, `ai-hub`, `prompt-studio`, `exam-factory`, `question-bank`, `exam-player`, `exam-results`, `review-center`, `mistake-bank`, `analytics`, `settings`) |
| ES6 JavaScript modules verified | **30** |
| CSS stylesheets verified | **9** |
| Broken HTML `<link>` / `<script>` references | **0** |
| Broken relative JS `import` paths | **0** |
| Leaked API keys / `service_role` tokens in frontend | **0** *(only hit was the warning comment in `js/config.js` line 3)* |

---

## 2. Not Yet Executed (Blocked by Environment / Missing Secrets)
Honest status — these tests were **NOT** run and are **NOT** claimed as passed:
1. **Browser UI E2E rendering test** — Workspace lacks a local HTTP server (`node`/`python` not installed in `PATH`), and `file://` blocks ES6 module imports. Run via VS Code Live Server or after deploying to Vercel to inspect live pages, console logs, and mobile breakpoints.
2. **Supabase Storage live file upload/signed-URL test** — Requires an authenticated browser session or Edge/REST client token. Bucket `study-materials` and prefix-scoped RLS policies are verified created.
3. **Live Edge Function execution tests** (`ai-generate-exam`, `ai-grade-answer`, `ai-analyze-source`, `ai-validate-question`, `provider-health-check`) — Functions are written locally in `supabase/functions/` but **not yet deployed** (MCP `deploy_edge_function` tool rejected array-of-objects serialization and local `supabase` CLI is unavailable).
4. **Live third-party AI provider tests** (OpenAI, Anthropic, Gemini, Vercel AI Gateway) — Require user-configured API keys stored in Supabase Edge Function Secrets.
