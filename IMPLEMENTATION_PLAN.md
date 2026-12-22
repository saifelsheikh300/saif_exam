# Saif Exam — Master Implementation Plan

## Phase Overview

| Phase | Scope | Deliverable | Status |
|---|---|---|---|
| **Phase 0 — Discovery** | Inspect workspace, tools, Supabase account; write audit, plan, architecture, and schema docs | `PROJECT_AUDIT.md`, `IMPLEMENTATION_PLAN.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md` | Completed |
| **Phase 1 — Foundation** | Project structure, CSS design system (Dark Navy RTL/LTR), shared layout shell, config, centralized Supabase client, auth flow, SQL migrations, RLS policies, initial subjects seed | Authenticated app shell connected to Supabase (or clearly flagged unconfigured state if pending project choice) | Pending |
| **Phase 2 — Academic & Scheduler** | Subjects, Chapters, Units, Lectures CRUD, configurable completion rules, study sessions/history, backlog vs new lecture separation, Daily/Weekly/Monthly scheduler | Working academic & study tracking system | Pending |
| **Phase 3 — Source Library** | Private Supabase Storage bucket, upload validation, metadata, version history, client-side TXT/CSV extraction + server-side `ai-analyze-source` Edge Function, chunking, manual review/edit/approve workflow | Functioning study source library with traceability | Pending |
| **Phase 4 — AI Hub & Prompt Studio** | Provider registry, capability declarations, routing & fallbacks, health check Edge Function, NotebookLM export/import adapter, MCP connector registry, AI job queue, versioned Prompt Studio with variable preview & injection isolation | Modular multi-provider AI infrastructure | Pending |
| **Phase 5 — Exam Factory & Question Bank** | Manual & Automatic generation (with idempotency keys), source-only scoping, unstudied-lecture guard, normalized Question Bank, independent `ai-validate-question` workflow, Examination Preview, NotebookLM import parser | Real generated & validated exams saved in Supabase | Pending |
| **Phase 6 — Exam Player** | Distraction-free RTL/LTR player, server-validated countdown timer, auto-save with offline retry queue, mark for review, refresh recovery, duplicate submission prevention, zero answer-key leakage | Production-grade examination delivery | Pending |
| **Phase 7 — Grading Engine & Results** | Deterministic objective grading, numeric tolerance math grading, rubric-based essay grading via Edge Function, manual review override with immutable grading audit trail, detailed results view | Real server-calculated results & audit logs | Pending |
| **Phase 8 — Analytics, Mistakes & Personalized Engine** | Mistake Bank with classifications & spaced review scheduling, subject/topic/lecture/trend SVG analytics, weak-topic detection, personalized exam generator targeting weak concepts | Personalized learning intelligence system | Pending |
| **Phase 9 — Integration, Security & Hardening** | Full QA testing checklist execution, RLS & answer-key security audit, responsive/mobile & accessibility pass, documentation finalization (`TESTING.md`, `SECURITY.md`, `IMPLEMENTATION_STATUS.md`, `CHANGELOG.md`), Vercel config | Tested, hardened, deployable platform | Pending |

---

## Key Architectural Decisions

1. **Zero-Build Vanilla ES6+ Architecture:** Works cleanly in every browser and static host (Vercel, Netlify, Cloudflare Pages) without requiring Node.js or bundlers.
2. **Multi-Page App (MPA) with Shared ES6 App Shell:** Every major module has its own dedicated semantic HTML page (matching Section 17 of the master prompt) that imports a shared modular shell (`js/components/shell.js`) for sidebar, topbar, breadcrumbs, global search, notifications, language/RTL switcher, and auth guard — eliminating HTML duplication while keeping URLs clean and bookmarkable.
3. **Strict Answer-Key Isolation:** Correct answers, accepted answers, rubrics, and explanations live in a separate protected table (`question_answer_keys`) with **no client SELECT policy** for ungraded/in-progress attempts. Students only receive question stems, options, and media via a safe PostgreSQL RPC (`get_exam_attempt_questions`) before submission.
4. **Server-Authoritative Timing & Grading:** Exam attempts store `started_at` and `expires_at` computed server-side by Postgres RPC (`start_exam_attempt`). Submissions & grading run through trusted Edge Functions / Postgres `SECURITY DEFINER` RPCs with immutable `grading_audit_logs`.
5. **Single-User First, Multi-User Ready:** Every domain table carries `owner_id UUID NOT NULL REFERENCES auth.users(id)` indexed and enforced via Row Level Security (`owner_id = auth.uid()`). No hardcoded user IDs anywhere.
6. **Untrusted Document Isolation:** Prompt Studio & AI Edge Functions wrap uploaded study content inside explicit XML/delimiter boundaries (`<source_material>...</source_material>`) with system instructions forbidding execution of embedded instructions.
7. **Honest Status Reporting:** Every unconfigured AI provider, OCR service, or external integration displays its exact real state (`not_configured`, `assisted_import`, `error`, `connected`) with actionable setup guidance. No fabricated metrics or mock AI results.
