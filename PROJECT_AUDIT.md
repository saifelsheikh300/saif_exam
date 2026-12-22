# Saif Exam — Project Audit & Discovery Report

**Audit Date:** 2026-12-22
**Workspace Path:** `e:\New folder`
**Auditor Role:** Senior Software Architect & Security Engineer

---

## 1. Repository & Filesystem Inspection

| Item | Status | Finding |
|---|---|---|
| Existing frontend files | None | Workspace `e:\New folder` is completely empty. |
| Existing JavaScript modules | None | Clean greenfield repository. |
| Existing CSS / assets | None | Clean greenfield repository. |
| Existing `supabase/` config / migrations | None | No local Supabase CLI project initialized. |
| Existing Edge Functions | None | None in workspace. |
| Existing `.env` / secrets | None | No credentials stored locally. |
| Git repository | Not initialized | `git` is not installed in `PATH` or `C:\Program Files\Git\cmd\git.exe`. |

---

## 2. Local Environment & Tooling Inspection

| Tool | Status | Notes |
|---|---|---|
| Node.js (`node`) | Not in `PATH` | `C:\Program Files\nodejs\node.exe` absent. Note: `agy-node.cmd` exists inside Antigravity bin directory (not a standard project runtime). |
| `npm` / `npx` | Not in `PATH` | Unavailable for local build pipelines — reinforces pure HTML5/CSS3/Vanilla ES6+ requirement (zero build step needed!). |
| Supabase CLI (`supabase`) | Not installed | Remote schema migrations & Edge Function deployments will run through the connected Supabase MCP server. |
| `python` / `python3` | WindowsApps stub | Availability for local static HTTP server verification should be confirmed before running. |
| Browser Subagent | Available | Can verify live UI rendering, console errors, RTL layout, and interactive flows. |

---

## 3. Connected Supabase Account Inspection (Read-Only)

| Resource | Value |
|---|---|
| Organization | **Athar** (`id: ostsmbhznmdrpfampstx`, plan: `free` / `tier_free`) |
| Existing Project | **athar3.eg** (`ref: uujxqzwcqvezsebamnpb`, region: `eu-west-1`, PostgreSQL `17.6.1.155`, status: `ACTIVE_HEALTHY`) |
| Existing Data in `athar3.eg` | **Active production data detected** — 22 tables in `public` (`profiles`: 5, `subjects`: 10, `teachers`: 4, `fixed_schedule`: 48, `exams`: 2, `tasks`: 45, `ai_conversations`: 70, `gemini_api_keys`: 2, `motivation_messages`: 123, `quran_wird_log`: 3, `daily_energy_log`: 2, `push_tokens`: 3). |

> **Critical Safety Decision:** `athar3.eg` contains active user data for a separate application. In strict compliance with non-destructive development principles, **zero modifications** have been made or will be made to `athar3.eg`'s `public` schema.

---

## 4. Missing Information & Blockers

1. **Target Supabase Database:** Awaiting user confirmation to either:
   - Create a brand-new `saif-exam` project in organization `Athar` (`free` tier, `eu-west-1`), OR
   - Use an isolated PostgreSQL schema (`saif_exam`) inside `athar3.eg` without touching `public`, OR
   - Generate local migrations & config template for later manual connection.
2. **AI Provider API Secrets:** None are configured yet in the target project. Per security policy, users must NEVER paste API keys into chat. Server-side secrets (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, optional `AI_GATEWAY_API_KEY`, `CUSTOM_AI_API_KEY`) must be set in Supabase Edge Function secrets (Dashboard → Edge Functions → Secrets) or via Supabase secret tools after provisioning.
3. **NotebookLM Integration Reality Check:** Consumer Google NotebookLM does **not** expose a public third-party REST API for arbitrary apps. Therefore, Saif Exam implements an **Assisted Export / Import Adapter** (export approved sources as a structured package, run externally in NotebookLM, import & validate generated questions) clearly distinguished from native API integrations.
4. **Antigravity / MCP Runtime Reality Check:** Antigravity itself is a development agent IDE, not a hosted runtime exam-generation API. Saif Exam implements an extensible **MCP Connector Registry** allowing connections to authorized external MCP servers that expose compatible examination/content tools, while separating dev-time agent operations from runtime app operations.
5. **Hosting & Deployment:** Deployment to Vercel or static hosting is not yet linked; we will prepare production-ready static files and `vercel.json` configuration without claiming live deployment until verified.

---

## 5. Summary of Existing Errors

No existing application code errors exist because the workspace is a clean greenfield start.

---

## 6. Recommended Safe Defaults

- **Frontend Stack:** Pure HTML5 + CSS3 + Vanilla ES6+ Modules (no build step, instant Vercel/static deployment).
- **Primary Language & Direction:** Arabic (`lang="ar"`, `dir="rtl"`) with instant English/LTR toggle persisted in `user_preferences`.
- **Fonts:** `IBM Plex Sans Arabic` / `Cairo` paired with `Inter` for English & `JetBrains Mono` for code/formulas (loaded cleanly via Google Fonts with system fallbacks).
- **Math/Chemistry Rendering:** KaTeX via official CDN (with graceful plain-text fallback if offline) for formulas and equations.
- **Charting:** Lightweight pure SVG / Canvas chart module written in modular ES6+ (zero heavy charting dependency, instant animations, respects `prefers-reduced-motion`).
- **Database Strategy:** Full normalized PostgreSQL schema with strict RLS, `auth.uid()` ownership policies, protected answer keys (`question_answer_keys` table inaccessible to student client before submission), and server-side Edge Functions for grading, exam generation, source analysis, and AI routing.
