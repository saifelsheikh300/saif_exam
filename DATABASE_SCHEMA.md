# Saif Exam — Normalized Database Schema

All tables live in PostgreSQL 17 with UUID primary keys (`gen_random_uuid()`), consistent `created_at` / `updated_at` timestamps updated by `set_updated_at()` trigger, strict foreign keys, check constraints, indexes, and Row Level Security (`owner_id = auth.uid()`).

## Domain Groups (42 Tables)

### 1. Identity & Settings
| Table | Purpose | Key Columns |
|---|---|---|
| `profiles` | User profile linked 1:1 to `auth.users` | `id (PK/FK)`, `full_name`, `display_name`, `role`, `avatar_url`, `study_level` |
| `user_preferences` | Language, direction, theme, completion rules, notifications | `owner_id (UNIQUE)`, `language ('ar'|'en')`, `direction ('rtl'|'ltr')`, `require_explanation`, `require_assignment`, `require_revision`, `spaced_intervals_days INT[]`, `auto_publish_exams`, `notification_prefs JSONB` |
| `application_settings` | Non-secret app-level key/value configuration per owner | `owner_id`, `setting_key`, `setting_value JSONB`, `description` |

### 2. Academic Structure (`Subject → Chapter → Unit → Lecture`)
| Table | Purpose | Key Columns |
|---|---|---|
| `subjects` | Flexible subjects (initial 5 seeded + unlimited custom) | `id`, `owner_id`, `name_ar`, `name_en`, `code`, `description`, `icon`, `color`, `display_order`, `is_active`, `is_archived` |
| `chapters` | Chapters within a subject | `id`, `owner_id`, `subject_id (FK)`, `title`, `description`, `chapter_number`, `display_order`, `is_archived` |
| `units` | Units within a chapter | `id`, `owner_id`, `chapter_id (FK)`, `subject_id (FK)`, `title`, `description`, `unit_number`, `display_order`, `is_archived` |
| `lectures` | Core lecture record + status tracking | `id`, `owner_id`, `subject_id`, `chapter_id`, `unit_id`, `title`, `lecture_number`, `description`, `work_category ('new'|'backlog')`, `release_date`, `estimated_minutes`, `study_status`, `explanation_done`, `assignment_done`, `revision_done`, `is_exam_ready`, `examined_count`, `last_studied_at`, `notes` |

**Lecture `study_status` enum values:** `not_started`, `in_progress`, `explained`, `assignment_completed`, `reviewed`, `ready_for_exam`, `examined`.
*Note:* A trigger computes `is_exam_ready` automatically from the owner's configurable rules in `user_preferences`.

### 3. Study Management & Scheduler
| Table | Purpose | Key Columns |
|---|---|---|
| `study_sessions` | Immutable historical log of study sessions | `id`, `owner_id`, `lecture_id`, `session_type ('explanation'|'assignment'|'revision'|'exam_prep')`, `duration_minutes`, `started_at`, `completed_at`, `notes` |
| `study_progress` | Snapshot/audit history of lecture status transitions | `id`, `owner_id`, `lecture_id`, `previous_status`, `new_status`, `recorded_at`, `notes` |
| `study_schedule` | Scheduled daily/weekly/monthly activities & exam slots | `id`, `owner_id`, `subject_id`, `lecture_id`, `item_type ('lecture'|'assignment'|'revision'|'exam')`, `work_category ('new'|'backlog')`, `title`, `scheduled_date`, `start_time`, `end_time`, `status ('scheduled'|'completed'|'missed'|'rescheduled'|'cancelled')`, `recurrence_rule`, `linked_exam_id` |
| `assignments` | Lecture assignments & completion tracking | `id`, `owner_id`, `lecture_id`, `title`, `description`, `due_date`, `status ('pending'|'in_progress'|'completed'|'overdue')`, `completed_at`, `score`, `notes` |
| `review_sessions` | Spaced review sessions linked to lectures or mistakes | `id`, `owner_id`, `subject_id`, `lecture_id`, `scheduled_date`, `interval_days`, `status ('pending'|'completed'|'skipped')`, `completed_at`, `notes` |

### 4. Study Material Library (Private Bucket: `study-materials`)
| Table | Purpose | Key Columns |
|---|---|---|
| `lecture_sources` | Master educational source record | `id`, `owner_id`, `subject_id`, `chapter_id`, `unit_id`, `lecture_id`, `title`, `source_type ('pdf'|'docx'|'txt'|'image'|'csv'|'notes'|'other')`, `current_version_id`, `approval_status ('pending'|'approved'|'rejected'|'outdated')`, `processing_status ('uploaded'|'processing'|'extracted'|'needs_ocr'|'failed')`, `is_active` |
| `source_versions` | Immutable version history per source file | `id`, `owner_id`, `source_id`, `version_number`, `storage_path`, `original_filename`, `mime_type`, `file_size_bytes`, `sha256_hash`, `extracted_text`, `page_count`, `extraction_method`, `extraction_notes`, `is_approved`, `approved_at` |
| `source_chunks` | Page/heading-referenced searchable chunks for AI & traceability | `id`, `owner_id`, `source_id`, `version_id`, `chunk_index`, `page_number`, `heading`, `content`, `content_type ('paragraph'|'table'|'formula'|'image_caption'|'mixed')`, `token_estimate` |
| `source_processing_jobs` | Async processing & OCR/extraction job tracking | `id`, `owner_id`, `source_id`, `version_id`, `job_type`, `status`, `error_message`, `started_at`, `completed_at` |

### 5. AI Infrastructure & Prompt Studio
| Table | Purpose | Key Columns |
|---|---|---|
| `ai_providers` | Provider registry (built-in & custom adapters) | `id`, `owner_id`, `provider_key`, `name`, `provider_type ('openai'|'anthropic'|'gemini'|'vercel_gateway'|'openai_compatible'|'anthropic_compatible'|'google_compatible'|'notebooklm_assisted'|'mcp_http'|'custom_http')`, `connection_method ('edge_secret'|'assisted_import'|'mcp_server'|'external_gateway')`, `base_url`, `secret_env_name`, `capabilities JSONB`, `priority`, `is_default`, `is_active`, `connection_status ('unconfigured'|'connected'|'error'|'assisted_only')`, `last_checked_at`, `last_success_at`, `last_error` |
| `ai_models` | Real discovered/configured model identifiers | `id`, `owner_id`, `provider_id`, `model_id`, `display_name`, `capabilities JSONB`, `context_window`, `is_default`, `is_active` |
| `ai_connections` | Task-specific routing rules & MCP connector configs | `id`, `owner_id`, `provider_id`, `task_type`, `fallback_provider_ids UUID[]`, `timeout_ms`, `max_retries`, `config_public JSONB`, `is_active` |
| `ai_jobs` | Asynchronous AI operation tracker with idempotency | `id`, `owner_id`, `job_type`, `provider_id`, `model_id`, `status ('pending'|'processing'|'completed'|'failed'|'cancelled')`, `idempotency_key (UNIQUE per owner)`, `related_exam_id`, `related_source_id`, `request_metadata JSONB`, `result_summary JSONB`, `error_code`, `error_message`, `started_at`, `completed_at` |
| `ai_usage_logs` | Token/latency/error telemetry per AI call | `id`, `owner_id`, `provider_id`, `job_id`, `model_id`, `task_type`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `success`, `error_code` |
| `prompt_templates` | Reusable named prompt templates by category | `id`, `owner_id`, `slug`, `name`, `category`, `description`, `is_system_default`, `is_active`, `active_version_id` |
| `prompt_versions` | Versioned system/user prompt text + variable schema | `id`, `owner_id`, `template_id`, `version_number`, `system_instruction`, `user_template`, `variables TEXT[]`, `output_schema JSONB`, `change_notes`, `is_active` |

### 6. Question Management (with Answer-Key Isolation)
| Table | Purpose | Key Columns |
|---|---|---|
| `questions` | Student-safe question stem & metadata (NO answer keys) | `id`, `owner_id`, `subject_id`, `chapter_id`, `unit_id`, `lecture_id`, `question_type`, `question_text`, `question_media JSONB`, `difficulty ('easy'|'medium'|'hard'|'expert')`, `marks NUMERIC(6,2)`, `expected_seconds INT`, `language ('ar'|'en'|'mixed')`, `validation_status ('draft'|'valid'|'needs_review'|'invalid'|'archived')`, `source_verified BOOLEAN`, `ai_provider_id`, `model_id`, `prompt_version_id`, `content_hash` |
| `question_options` | Options for MCQ / Matching / Ordering (no `is_correct` flag!) | `id`, `owner_id`, `question_id`, `option_key`, `option_text`, `option_media JSONB`, `display_order` |
| `question_answer_keys` | **PROTECTED** answer key, explanation & grading rubric | `question_id (PK/FK)`, `owner_id`, `correct_answer JSONB`, `accepted_answers JSONB`, `numeric_tolerance NUMERIC`, `unit TEXT`, `explanation TEXT`, `rubric JSONB`, `source_excerpt TEXT` *(NO direct client SELECT while unsubmitted)* |
| `question_sources` | Multi-source traceability links per question | `id`, `owner_id`, `question_id`, `source_id`, `version_id`, `chunk_id`, `lecture_id`, `page_number`, `heading`, `excerpt`, `attribution_status ('verified'|'unverified'|'manual')` |
| `question_tags` | Normalized tagging for filtering & analytics | `id`, `owner_id`, `question_id`, `tag` |
| `question_validation_logs` | Independent validation results & flags | `id`, `owner_id`, `question_id`, `validator_type ('rule_engine'|'ai'|'manual')`, `passed BOOLEAN`, `issues JSONB`, `confidence NUMERIC(4,3)`, `checked_at` |

### 7. Examinations & Grading
| Table | Purpose | Key Columns |
|---|---|---|
| `exams` | Examination header, scope, mode & generation metadata | `id`, `owner_id`, `title`, `description`, `subject_id`, `chapter_id`, `unit_id`, `category`, `generation_mode ('manual'|'automatic'|'personalized'|'imported')`, `status ('draft'|'ready'|'scheduled'|'in_progress'|'submitted'|'grading'|'graded'|'cancelled')`, `duration_minutes`, `total_marks NUMERIC(8,2)`, `pass_percentage NUMERIC(5,2)`, `scheduled_for`, `published_at`, `include_unstudied BOOLEAN`, `idempotency_key`, `ai_provider_id`, `model_id`, `prompt_version_id`, `generation_params JSONB`, `lecture_ids UUID[]`, `source_ids UUID[]` |
| `exam_questions` | Ordered exam blueprint | `id`, `owner_id`, `exam_id`, `question_id`, `question_order`, `marks NUMERIC(6,2)` |
| `exam_attempts` | Student attempt with server-authoritative timer | `id`, `owner_id`, `exam_id`, `attempt_number`, `status ('in_progress'|'submitted'|'grading'|'graded'|'expired')`, `started_at`, `expires_at`, `submitted_at`, `graded_at`, `total_score NUMERIC(8,2)`, `max_score NUMERIC(8,2)`, `percentage NUMERIC(5,2)`, `correct_count INT`, `incorrect_count INT`, `unanswered_count INT`, `time_spent_seconds INT` |
| `student_answers` | Saved answers per question per attempt | `id`, `owner_id`, `attempt_id`, `question_id`, `answer_value JSONB`, `is_marked_for_review BOOLEAN`, `answered_at`, `updated_at` |
| `grading_results` | Per-question grading result | `id`, `owner_id`, `attempt_id`, `question_id`, `answer_id`, `grading_method ('deterministic'|'numeric_tolerance'|'ai_rubric'|'manual')`, `awarded_marks NUMERIC(6,2)`, `max_marks NUMERIC(6,2)`, `is_correct BOOLEAN`, `is_partial BOOLEAN`, `feedback TEXT`, `rubric_evaluation JSONB`, `confidence NUMERIC(4,3)`, `needs_manual_review BOOLEAN`, `graded_by`, `graded_at` |
| `grading_rubrics` | Reusable essay/short-answer rubrics | `id`, `owner_id`, `subject_id`, `name`, `criteria JSONB`, `max_marks NUMERIC(6,2)`, `is_active` |
| `grading_audit_logs` | Immutable audit trail for every grade change | `id`, `owner_id`, `grading_result_id`, `attempt_id`, `question_id`, `previous_marks NUMERIC(6,2)`, `new_marks NUMERIC(6,2)`, `reason TEXT`, `actor_type ('system'|'ai'|'user')`, `created_at` |

### 8. Mistake Bank & Learning Analytics
| Table | Purpose | Key Columns |
|---|---|---|
| `mistakes` | Tracked student mistakes with classification | `id`, `owner_id`, `attempt_id`, `exam_id`, `question_id`, `subject_id`, `lecture_id`, `topic`, `student_answer JSONB`, `correct_answer JSONB`, `category`, `suggested_category`, `classification_confidence NUMERIC(4,3)`, `review_status ('open'|'reviewing'|'mastered')`, `repeat_count INT`, `next_review_at`, `last_reviewed_at`, `notes` |
| `mistake_reviews` | Spaced review history per mistake | `id`, `owner_id`, `mistake_id`, `reviewed_at`, `result ('remembered'|'partial'|'forgot')`, `interval_days`, `next_review_at`, `notes` |
| `performance_snapshots` | Periodic rolled-up performance metrics | `id`, `owner_id`, `period_type ('daily'|'weekly'|'monthly')`, `period_start DATE`, `period_end DATE`, `subject_id`, `exams_count INT`, `avg_percentage NUMERIC(5,2)`, `total_study_minutes INT`, `lectures_completed INT` |
| `topic_performance` | Aggregated accuracy per subject/lecture/topic | `id`, `owner_id`, `subject_id`, `lecture_id`, `topic`, `attempts_count INT`, `correct_count INT`, `accuracy_percentage NUMERIC(5,2)`, `last_practiced_at`, `is_weak BOOLEAN` |

### 9. System Management
| Table | Purpose | Key Columns |
|---|---|---|
| `notifications` | In-app notification center | `id`, `owner_id`, `type`, `title`, `message`, `action_url`, `is_read BOOLEAN`, `metadata JSONB`, `created_at` |
| `activity_logs` | Key audit & user activity trail | `id`, `owner_id`, `entity_type`, `entity_id`, `action`, `summary`, `metadata JSONB`, `created_at` |
| `system_jobs` | Scheduled checks (daily exam eligibility, review reminders) | `id`, `owner_id`, `job_type`, `status`, `scheduled_for`, `executed_at`, `result JSONB`, `error_message` |

---

## Security Highlights
- **RLS Enabled on 100% of tables.**
- `question_answer_keys` has **NO client `SELECT` policy** — only accessible by server-side Edge Functions (`service_role`) or after attempt submission via `get_attempt_results(attempt_id)` `SECURITY DEFINER` RPC.
- `exam_attempts` score columns cannot be modified by direct client `UPDATE`; clients can only create/read attempts and save `student_answers` while `status = 'in_progress' AND now() <= expires_at`.
- `grading_audit_logs` is append-only (no client `UPDATE` or `DELETE`).
- Storage bucket `study-materials` is **private**, scoped by `{owner_id}/...` path prefix policy with signed URL previews.
