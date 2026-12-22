# Saif Exam — API & AI Integrations Documentation

## 1. Security Boundary
The browser frontend **never** calls OpenAI, Anthropic, Gemini, or any external AI API with secret keys. All sensitive provider calls execute inside server-side **Supabase Edge Functions** (`supabase/functions/`), reading secrets exclusively from `Deno.env.get(...)`.

Every Edge Function enforces the unified JSON contract:
```json
{
  "success": true,
  "data": {},
  "error": null,
  "request_id": "uuid"
}
```

Typed error codes: `AUTH_REQUIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `UNSTUDIED_CONTENT_BLOCKED`, `NO_APPROVED_SOURCES`, `NO_EXTRACTED_TEXT`, `PROVIDER_NOT_CONFIGURED`, `MODEL_REQUIRED`, `PROVIDER_AUTH_FAILED`, `RATE_LIMITED`, `INSUFFICIENT_CREDITS`, `PROVIDER_OUTAGE`, `INVALID_AI_RESPONSE`, `UNSUPPORTED_CAPABILITY`, `TIMEOUT`, `INTERNAL_ERROR`.

---

## 2. Supported Provider Adapters (`_shared/providers.ts`)

| Provider Key | Type | Base URL | Secret Env Name | Capabilities | Status |
|---|---|---|---|---|---|
| `openai` | `openai` | `https://api.openai.com/v1` | `OPENAI_API_KEY` | Generation, grading, analysis, validation | Code ready (needs secret + deploy) |
| `anthropic` | `anthropic` | `https://api.anthropic.com/v1` | `ANTHROPIC_API_KEY` | Generation, grading, analysis, validation | Code ready (needs secret + deploy) |
| `gemini` | `gemini` | `https://generativelanguage.googleapis.com/v1beta` | `GEMINI_API_KEY` | Generation, grading, analysis, validation | Code ready (needs secret + deploy) |
| `vercel_gateway` | `vercel_gateway` | `https://ai-gateway.vercel.sh/v1` | `AI_GATEWAY_API_KEY` | Unified OpenAI-compatible gateway | Code ready (needs secret + deploy) |
| `notebooklm_assisted` | `notebooklm_assisted` | *None (no public API)* | *None* | Export approved sources (`.md`) + JSON exam import | **Working now** (assisted workflow) |
| `mcp_connector` | `mcp_http` | User-configured HTTPS URL | `MCP_SERVER_TOKEN` | Extensible registry for authorized MCP servers | Registry ready; runtime execution requires custom endpoint wiring |
| Custom adapters | `openai_compatible`, `anthropic_compatible`, `google_compatible` | User-configured HTTPS URL | Custom env name | Declared per provider | Adapter ready |

No model names are hardcoded or invented: `provider-health-check` fetches real supported model identifiers from each provider's official `/models` endpoint (or users may manually enter an official model ID in AI Hub).

---

## 3. NotebookLM Integration Honesty Statement
Consumer Google NotebookLM does **not** publish a public REST API for arbitrary third-party apps. Saif Exam does **not** use undocumented endpoints, scraping, or browser automation. Instead it provides a safe **Assisted Export / Import Workflow**:
1. In `ai-hub.html` → **مسار NotebookLM المُساعد**, export approved study sources as a structured Markdown package containing the exact JSON schema contract.
2. Run your prompt externally inside NotebookLM.
3. Paste the returned JSON into `exam-factory.html?mode=import` to validate, save questions, isolate protected answer keys, and publish.

---

## 4. Antigravity & MCP Separation
Antigravity is a development-time IDE agent, not a hosted runtime exam-generation API. Runtime MCP connectivity is cleanly modeled in `ai_providers` (`provider_type = 'mcp_http'`) and `ai_connections` (`task_type = 'mcp_connector'`) for authorized external MCP servers only.

---

## 5. Edge Function Endpoints

| Function | JWT Required | Purpose |
|---|---|---|
| `provider-health-check` | `true` | Verifies secret presence, calls provider `/models`, updates `connection_status`, syncs real models |
| `ai-generate-exam` | `true` | Enforces unstudied-lecture guard, approved-source scoping, idempotency key, untrusted XML delimiters (`<source_material>`), inserts normalized questions + protected answer keys + audit/usage logs |
| `ai-grade-answer` | `true` | Grades post-submission essay/short-answer items with rubric, confidence score, and immutable `grading_audit_logs` |
| `ai-analyze-source` | `true` | Extracts summary, headings, concepts, formulas from extracted source text and logs `source_processing_jobs` |
| `ai-validate-question` | `true` | Runs deterministic rule checks + optional independent AI validation and logs `question_validation_logs` |
