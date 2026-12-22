# Saif Exam — System Architecture

## 1. High-Level Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   Browser Client (HTML5 / CSS3 / ES6+)               │
│  RTL-First (Arabic) + LTR (English) | Dark Navy Glassmorphism Theme  │
├──────────────────────────────────────────────────────────────────────┤
│  Pages (MPA): login, dashboard, subjects, lectures, library,         │
│  ai-hub, prompt-studio, exam-factory, exam-player, exam-results,     │
│  question-bank, mistake-bank, analytics, scheduler, settings         │
├──────────────────────────────────────────────────────────────────────┤
│  Core JS Modules:                                                    │
│  • config.js (public URL + anon key ONLY — zero secrets)             │
│  • api/supabase-client.js (centralized singleton + error handler)    │
│  • auth/auth-service.js (session guard, login/signup/logout)         │
│  • components/ (shell, modal, toast, table, charts, skeleton)        │
│  • services/ (subjects, lectures, library, ai, prompts, exams,       │
│               grading, mistakes, analytics, scheduler, notifications)│
│  • utils/ (dom, format, rtl, math-render, validators, exporters)     │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS (Anon Key + User JWT)
┌───────────────────────────────▼──────────────────────────────────────┐
│                         Supabase Backend                             │
│  ┌──────────────┐  ┌──────────────────┐  ┌────────────────────────┐  │
│  │ Supabase Auth│  │ Supabase Storage │  │ PostgreSQL 17 + RLS    │  │
│  │ (JWT/Session)│  │ (Private Bucket: │  │ • 40+ Normalized Tables│  │
│  │              │  │  study-materials)│  │ • Answer-Key Isolation │  │
│  └──────────────┘  └──────────────────┘  │ • SECURITY DEFINER RPCs│  │
│                                          │ • Triggers & Indexes   │  │
│  ┌────────────────────────────────────┴──────────────────────────┐  │
│  │           Supabase Edge Functions (Deno / TypeScript)          │  │
│  │  • ai-generate-exam       • ai-validate-question               │  │
│  │  • ai-grade-answer        • ai-analyze-source                  │  │
│  │  • provider-health-check  • _shared/ (adapters, auth, response)│  │
│  └───────────────────────────────┬────────────────────────────────┘  │
└──────────────────────────────────┼───────────────────────────────────┘
                                   │ Server-Side Secrets Only
       ┌───────────────────────────┼───────────────────────────┐
       ▼                           ▼                           ▼
┌─────────────┐             ┌─────────────┐             ┌─────────────┐
│   OpenAI    │             │  Anthropic  │             │   Google    │
│ Official API│             │ Claude API  │             │ Gemini API  │
└─────────────┘             └─────────────┘             └─────────────┘
       │                           │                           │
       ▼                           ▼                           ▼
┌─────────────┐             ┌─────────────┐             ┌─────────────┐
│ Vercel AI   │             │ Custom /    │             │ NotebookLM  │
│ Gateway     │             │ OpenAI-Comp │             │ (Assisted   │
│ (Optional)  │             │ & MCP HTTP  │             │ Export/Imp) │
└─────────────┘             └─────────────┘             └─────────────┘
```

---

## 2. Directory Structure

```text
/
├── index.html                  # Smart entrypoint (redirects to dashboard or login)
├── login.html                  # Auth (login / create account / session recovery)
├── dashboard.html              # Module 01: Executive learning dashboard
├── subjects.html               # Module 02: Subjects, chapters & units manager (+ detail views)
├── lectures.html               # Module 03: Lectures, completion rules & study history
├── library.html                # Module 04: Study materials, upload, versions, preview & approval
├── scheduler.html              # Daily/weekly/monthly planner, backlog vs new lectures
├── ai-hub.html                 # AI Provider Registry, routing, health checks, NotebookLM, MCP, jobs
├── prompt-studio.html          # Versioned prompt templates, variable editor, injection guard
├── exam-factory.html           # Manual/automatic/personalized exam generation & preview
├── question-bank.html          # Paginated normalized question bank & validation center
├── exam-player.html            # Distraction-free exam player with server-validated timer
├── exam-results.html           # Detailed grading breakdown, rubric review & audit trail
├── mistake-bank.html           # Personal mistakes, classification & spaced review
├── analytics.html              # Performance trends, weak topics & accuracy analytics
├── settings.html               # Preferences, language/RTL, completion rules, notifications
├── vercel.json                 # Clean static hosting & security headers
├── .env.example                # Public config + server secret names (NO real secrets)
├── css/
│   ├── reset.css
│   ├── variables.css           # Design tokens (Deep Navy, Electric Blue, Purple)
│   ├── typography.css          # Arabic/English font pairing & RTL/LTR rules
│   ├── layout.css              # Collapsible sidebar, topbar, breadcrumbs, grid
│   ├── components.css          # Cards, glass panels, buttons, forms, tables, modals, badges
│   ├── animations.css          # Subtle GPU-composited transitions & skeletons
│   ├── dashboard.css           # KPI cards, progress rings, activity timelines
│   ├── examination.css         # Focus-mode exam player & math/chem formula styling
│   └── responsive.css          # Tablet & mobile drawer navigation
├── js/
│   ├── config.js               # Runtime public configuration loader (no secrets)
│   ├── app.js                  # Page bootstrapper helper
│   ├── auth/auth-service.js
│   ├── api/supabase-client.js  # Centralized client + response normalizer
│   ├── components/
│   │   ├── shell.js            # Shared sidebar, topbar, search, notifications, lang toggle
│   │   ├── ui.js               # Toast, modal, confirm dialog, empty/error/skeleton states
│   │   ├── charts.js           # Pure SVG animated charts (bar, line/trend, donut, radial)
│   │   └── math-render.js      # Safe KaTeX rendering helper
│   ├── utils/
│   │   ├── dom.js              # Safe DOM escaping (`escapeHtml`) & helpers
│   │   ├── format.js           # Date/duration/number formatting (ar-EG / en-US)
│   │   ├── i18n.js             # Arabic/English dictionary & dir switcher
│   │   └── validators.js       # Client-side UX validators (never security boundary)
│   ├── services/               # Data access & domain logic per module
│   │   ├── academic-service.js
│   │   ├── scheduler-service.js
│   │   ├── library-service.js
│   │   ├── ai-service.js
│   │   ├── prompt-service.js
│   │   ├── exam-service.js
│   │   ├── grading-service.js
│   │   ├── mistake-service.js
│   │   ├── analytics-service.js
│   │   └── notification-service.js
│   └── modules/                # Page controllers (one module per HTML page)
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 0001_identity_and_academic.sql
│   │   ├── 0002_sources_and_storage.sql
│   │   ├── 0003_ai_and_prompts.sql
│   │   ├── 0004_questions_exams_grading.sql
│   │   ├── 0005_mistakes_analytics_system.sql
│   │   ├── 0006_security_rpcs_and_triggers.sql
│   │   └── 0007_default_seed_templates.sql
│   └── functions/
│       ├── _shared/
│       │   ├── cors.ts
│       │   ├── auth.ts
│       │   ├── response.ts
│       │   ├── providers.ts
│       │   └── grading.ts
│       ├── ai-generate-exam/index.ts
│       ├── ai-grade-answer/index.ts
│       ├── ai-analyze-source/index.ts
│       ├── ai-validate-question/index.ts
│       └── provider-health-check/index.ts
└── docs/ (plus root-level mandatory markdown docs)
```

---

## 3. Core Architectural Flows

### 3.1 Answer-Key Security Flow
1. Question creation stores visible prompt/options in `questions` & `question_options` and stores `correct_answer`, `accepted_answers`, `explanation`, and `rubric` in `question_answer_keys`.
2. Direct `SELECT` on `question_answer_keys` by client roles is **restricted**: only allowed via a `SECURITY DEFINER` RPC or after an `exam_attempts` row reaches `graded` (or `submitted` review phase if configured).
3. During an active exam (`in_progress`), `get_exam_attempt_questions(attempt_id)` returns strictly question text, type, media, marks, and shuffled/ordered options — zero answer data ever leaves the database.
4. When the student clicks Submit, `submit_exam_attempt(attempt_id)` locks the attempt (`submitted_at = now()`, rejects duplicate submissions), runs deterministic SQL grading for objective questions, and queues `ai-grade-answer` for essay/short-answer/step-by-step math items.

### 3.2 Standardized Edge Function Response Contract
Every Edge Function returns:
```json
{
  "success": true,
  "data": {},
  "error": null,
  "request_id": "uuid"
}
```
Errors use typed codes: `AUTH_REQUIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `PROVIDER_NOT_CONFIGURED`, `PROVIDER_AUTH_FAILED`, `RATE_LIMITED`, `INSUFFICIENT_CREDITS`, `PROVIDER_OUTAGE`, `INVALID_AI_RESPONSE`, `UNSUPPORTED_CAPABILITY`, `TIMEOUT`, `INTERNAL_ERROR`.

### 3.3 Provider-Independent AI Orchestration
- Server-side adapter interface in `supabase/functions/_shared/providers.ts`:
  - `openai` — Official OpenAI Chat Completions / Responses API (`https://api.openai.com/v1`)
  - `anthropic` — Official Anthropic Messages API (`https://api.anthropic.com/v1/messages`)
  - `gemini` — Official Google Gemini Generative Language API (`https://generativelanguage.googleapis.com/v1beta`)
  - `vercel_gateway` — Optional Vercel AI Gateway OpenAI-compatible layer
  - `openai_compatible` / `custom_http` — Configurable HTTPS base URL with declared capabilities
  - `notebooklm_assisted` — Explicit assisted export/import workflow (never calls undocumented endpoints)
  - `mcp_http` — Extensible authorized MCP Streamable HTTP / JSON-RPC connector
- Supports primary provider selection, task-specific routing, ordered fallback chain, timeouts via `AbortController`, structured usage logging in `ai_usage_logs`, and honest error reporting.

### 3.4 Multi-User Readiness
- Every table uses `owner_id UUID NOT NULL` referencing `auth.users(id)`.
- New user signup automatically provisions `profiles`, `user_preferences`, default subjects (Chemistry, Physics, Mathematics, Arabic, English), and default prompt templates via idempotent database trigger / RPC (`initialize_user_workspace`).
