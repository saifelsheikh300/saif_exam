# Saif Exam — منصة سيف الشخصية للتعلم والامتحانات بالذكاء الاصطناعي

Personal AI-Powered Examination & Learning Management Platform built with **zero-build HTML5 + CSS3 + Vanilla JavaScript (ES6+)** and backed by **Supabase** (PostgreSQL 17, Auth, Private Storage, RLS, and Edge Functions).

- **Primary language:** Arabic (`dir="rtl"`)
- **Secondary language:** English (`dir="ltr"`) toggleable per user
- **Operating model:** Single-user personal platform, **multi-user ready** (`owner_id = auth.uid()` + strict RLS on every table)
- **Supabase Project:** `saif-exam` (`cdcuehzzxsmgjplpyaic`, region `eu-west-1`) — completely isolated from `athar3.eg`

---

## Core Modules & Pages

| Page | Purpose |
|---|---|
| `index.html` | Smart auth redirector |
| `login.html` | Login & signup (auto-provisions user workspace via DB trigger) |
| `dashboard.html` | Real-time KPIs, today's tasks, quick actions, performance charts |
| `subjects.html` | Subjects, Chapters & Units hierarchical CRUD + archive/restore |
| `lectures.html` | Lectures, new vs backlog separation, auto readiness checks, study history |
| `scheduler.html` | Daily/weekly/monthly planner & overdue task tracking |
| `library.html` | Private file upload (25 MB), version history, text extraction review & source approval |
| `ai-hub.html` | Provider registry, health checks, real model sync, async jobs, usage logs, NotebookLM export |
| `prompt-studio.html` | Versioned prompt templates with `{{variables}}` & untrusted-source isolation |
| `exam-factory.html` | AI exam generation, manual builder, NotebookLM JSON importer, preview & publish |
| `question-bank.html` | Paginated normalized question bank & validation center (answer keys hidden) |
| `exam-player.html` | Distraction-free player, server-anchored countdown timer, auto-save & recovery |
| `exam-results.html` | Deterministic/numeric/AI rubric grading breakdown, manual override & audit trail |
| `review-center.html` | Unified spaced review hub (due mistakes + lecture review sessions) |
| `mistake-bank.html` | Personal mistake bank, error classification & spaced review scheduling |
| `analytics.html` | Real score trends, subject bars, error category distribution & weak topics |
| `settings.html` | Profile, language/RTL, dark/light theme, readiness rules & spaced intervals |

---

## Quick Start & Deployment

### 1. Frontend (Static Hosting / Vercel)
Because this project uses pure HTML5/CSS3/Vanilla ES6+ with zero build step, you can deploy the workspace directly to **Vercel**, **Netlify**, or **Cloudflare Pages** (a hardened `vercel.json` is already included).

To preview locally (requires any static server, e.g. VS Code Live Server, Python `python -m http.server 8000`, or Node `npx serve`). Opening HTML files directly over `file://` is blocked by browser ES6 module CORS rules.

### 2. Edge Functions (Already Deployed!)
All 5 Edge Functions are deployed and `ACTIVE` (`verify_jwt: true`) on project `cdcuehzzxsmgjplpyaic`:
`provider-health-check`, `ai-generate-exam`, `ai-grade-answer`, `ai-analyze-source`, `ai-validate-question`.

### 3. Configure AI Secrets (Server-Side Only)
In **Supabase Dashboard → `saif-exam` → Edge Functions → Secrets**, add only the providers you want to activate (NEVER put API keys in `js/config.js` or chat):

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GEMINI_API_KEY`
- `AI_GATEWAY_API_KEY` *(optional Vercel AI Gateway)*
- `CUSTOM_AI_API_KEY` *(optional OpenAI/Anthropic/Google-compatible endpoint)*
- `MCP_SERVER_TOKEN` *(optional authorized external MCP HTTP server)*

After adding secrets and deploying the functions, open **AI Hub** (`ai-hub.html`) and click **فحص الاتصال وجلب الموديلات** to verify real connectivity and populate supported model IDs.

---

## Documentation Index
- [PROJECT_AUDIT.md](./PROJECT_AUDIT.md) — Discovery audit & environment inspection
- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Phase plan & architectural decisions
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System & module architecture
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — Full 43-table PostgreSQL schema
- [API_INTEGRATIONS.md](./API_INTEGRATIONS.md) — Provider adapters, NotebookLM & MCP specs
- [SECURITY.md](./SECURITY.md) — Threat model, RLS, answer-key isolation & advisors
- [TESTING.md](./TESTING.md) — Executed QA test suite & results
- [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md) — Honest completion matrix
- [CHANGELOG.md](./CHANGELOG.md) — Release & migration history
