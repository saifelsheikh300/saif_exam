# Saif Exam — Security Architecture & Audit Report

## 1. Authentication & Data Ownership
- All user data is backed by **Supabase Auth** JWT sessions (`persistSession`, `autoRefreshToken`).
- **Row Level Security (RLS)** is enabled on **100% (43 / 43)** public tables.
- Every domain table enforces `owner_id = auth.uid()` for `SELECT`, `INSERT`, `UPDATE`, and `DELETE` — verified live against two separate test accounts (`User A` vs `User B`).
- `initialize_user_workspace()` enforces `IF auth.uid() IS NOT NULL AND p_user_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;` so signed-in users cannot initialize or touch another user's workspace.

## 2. Answer-Key Isolation (Critical Exam Integrity)
- Student-visible tables (`questions`, `question_options`) contain **no** `is_correct` flag, explanation, or rubric.
- All answer keys, accepted answers, numeric tolerances, explanations, and rubrics live in `public.question_answer_keys`.
- `question_answer_keys` has an explicit **deny-all client `SELECT` policy** (`USING (false)`).
- During active exams (`in_progress`), `get_exam_attempt_questions(attempt_id)` returns strictly stems, options, and metadata — **zero answer data ever reaches the browser**. Verified live in QA test suite.
- Full answer keys and explanations are returned ONLY after submission via `get_attempt_results(attempt_id)`, which raises `ATTEMPT_NOT_SUBMITTED` if called while `in_progress`.

## 3. Server-Authoritative Timer & Grading Integrity
- `exam_attempts` allows client `SELECT` only (direct `INSERT`/`UPDATE`/`DELETE` blocked by RLS).
- Attempt creation/resume runs through `start_exam_attempt(exam_id)` which computes `expires_at = now() + duration` on PostgreSQL.
- `student_answers` write policy checks `status = 'in_progress' AND now() <= expires_at + interval '15 seconds'`.
- `submit_exam_attempt(attempt_id)` locks the row (`FOR UPDATE`), prevents duplicate submissions, grades deterministically on the server, logs `grading_audit_logs`, creates `mistakes`, updates `topic_performance`, and emits in-app `notifications`.
- `grading_audit_logs` is append-only (client `SELECT` only; no client `UPDATE`/`DELETE`).

> **Multi-User Future Note:** In single-user personal mode, `override_grading_result()` allows the owner to manually review/override essay marks with a mandatory immutable audit record. When expanding to multi-user **teacher + student** classrooms, restrict `override_grading_result()` to `profiles.role IN ('teacher', 'admin')`.

## 4. Storage Security
- Bucket `study-materials` is **private** (`public = false`, 25 MB limit, strict MIME allowlist).
- Storage RLS enforces folder prefix isolation: `(storage.foldername(name))[1] = auth.uid()::text`.
- Previews and downloads use short-lived **signed URLs** (300 s default).

## 5. Secrets & Prompt-Injection Protection
- Zero `service_role` keys or AI provider secrets exist in frontend files (`js/config.js` contains strictly the public Supabase URL and public anon key).
- Every AI prompt separates system instructions from uploaded study text by wrapping documents inside `<source_material>...</source_material>` (and `<student_answer>...</student_answer>`) with explicit instructions treating content as untrusted data.
- All user-rendered HTML passes through `escapeHtml()`.
- `vercel.json` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.

## 6. Database Security Advisor Results (`get_advisors`)
After migration `0008_security_hardening`:
- `function_search_path_mutable`: **0 warnings** (fixed on `set_updated_at` and `normalize_answer_text`).
- `anon_security_definer_function_executable`: **0 warnings** (all internal triggers & RPCs revoked from `PUBLIC` and `anon`).
- `authenticated_security_definer_function_executable`: **6 expected warnings** — strictly the 6 intentional owner-scoped client RPCs (`start_exam_attempt`, `get_exam_attempt_questions`, `submit_exam_attempt`, `get_attempt_results`, `override_grading_result`, `initialize_user_workspace`), all enforcing `auth.uid()` ownership.
