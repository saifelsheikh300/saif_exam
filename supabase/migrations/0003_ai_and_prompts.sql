-- ============================================================================
-- Saif Exam — Migration 0003: AI Infrastructure & Prompt Studio
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK (
    provider_type IN (
      'openai', 'anthropic', 'gemini', 'vercel_gateway',
      'openai_compatible', 'anthropic_compatible', 'google_compatible',
      'notebooklm_assisted', 'mcp_http', 'custom_http'
    )
  ),
  connection_method TEXT NOT NULL DEFAULT 'edge_secret' CHECK (
    connection_method IN ('edge_secret', 'assisted_import', 'mcp_server', 'external_gateway')
  ),
  base_url TEXT,
  secret_env_name TEXT,
  capabilities JSONB NOT NULL DEFAULT '{"question_generation": false, "essay_grading": false, "source_analysis": false, "question_validation": false, "explanation_generation": false, "mistake_classification": false, "multimodal": false, "export_import": false}'::jsonb,
  priority INT NOT NULL DEFAULT 10,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  connection_status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (
    connection_status IN ('unconfigured', 'connected', 'error', 'assisted_only', 'checking')
  ),
  last_checked_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  setup_instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, provider_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_providers_owner ON public.ai_providers (owner_id, is_active, priority);

CREATE TABLE IF NOT EXISTS public.ai_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  context_window INT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  source TEXT NOT NULL DEFAULT 'user_configured' CHECK (source IN ('user_configured', 'provider_api')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider_id, model_id)
);

CREATE TABLE IF NOT EXISTS public.ai_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL CHECK (
    task_type IN (
      'default', 'question_generation', 'essay_grading', 'source_analysis',
      'question_validation', 'explanation_generation', 'mistake_classification',
      'performance_analysis', 'mcp_connector'
    )
  ),
  fallback_provider_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  preferred_model_id TEXT,
  timeout_ms INT NOT NULL DEFAULT 60000 CHECK (timeout_ms BETWEEN 5000 AND 180000),
  max_retries INT NOT NULL DEFAULT 2 CHECK (max_retries BETWEEN 0 AND 5),
  config_public JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, task_type)
);

CREATE TABLE IF NOT EXISTS public.prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'source_analysis', 'content_extraction', 'question_generation',
      'mcq_generation', 'essay_generation', 'math_generation',
      'answer_key_generation', 'question_validation', 'answer_grading',
      'explanation_generation', 'mistake_classification',
      'performance_analysis', 'personalized_exam_generation'
    )
  ),
  description TEXT,
  is_system_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  active_version_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, slug)
);

CREATE TABLE IF NOT EXISTS public.prompt_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES public.prompt_templates(id) ON DELETE CASCADE,
  version_number INT NOT NULL DEFAULT 1,
  system_instruction TEXT NOT NULL,
  user_template TEXT NOT NULL,
  variables TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  output_schema JSONB,
  change_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (template_id, version_number)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_prompt_templates_active_version') THEN
    ALTER TABLE public.prompt_templates
      ADD CONSTRAINT fk_prompt_templates_active_version
      FOREIGN KEY (active_version_id) REFERENCES public.prompt_versions(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.ai_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (
    job_type IN (
      'exam_generation', 'question_generation', 'question_validation',
      'source_analysis', 'essay_grading', 'mistake_classification',
      'performance_analysis', 'health_check'
    )
  ),
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  model_id TEXT,
  prompt_version_id UUID REFERENCES public.prompt_versions(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
  idempotency_key TEXT,
  related_exam_id UUID,
  related_source_id UUID,
  related_attempt_id UUID,
  request_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_code TEXT,
  error_message TEXT,
  retry_count INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_jobs_owner_status ON public.ai_jobs (owner_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  job_id UUID REFERENCES public.ai_jobs(id) ON DELETE SET NULL,
  model_id TEXT,
  task_type TEXT NOT NULL,
  prompt_tokens INT,
  completion_tokens INT,
  total_tokens INT,
  latency_ms INT,
  success BOOLEAN NOT NULL DEFAULT false,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_owner ON public.ai_usage_logs (owner_id, created_at DESC);

-- Triggers
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ai_providers','ai_models','ai_connections','prompt_templates','ai_jobs'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- RLS
ALTER TABLE public.ai_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prompt_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ai_providers','ai_models','ai_connections','prompt_templates','prompt_versions','ai_jobs','ai_usage_logs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_owner_all ON public.%I FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());', tbl, tbl);
  END LOOP;
END $$;
