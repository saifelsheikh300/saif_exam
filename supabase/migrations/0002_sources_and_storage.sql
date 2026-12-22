-- ============================================================================
-- Saif Exam — Migration 0002: Study Material Library & Private Storage Bucket
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lecture_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  unit_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  source_type TEXT NOT NULL DEFAULT 'pdf' CHECK (source_type IN ('pdf', 'docx', 'txt', 'image', 'csv', 'notes', 'other')),
  current_version_id UUID,
  version_count INT NOT NULL DEFAULT 1,
  processing_status TEXT NOT NULL DEFAULT 'uploaded' CHECK (processing_status IN ('uploaded', 'processing', 'extracted', 'partial', 'needs_ocr', 'failed')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'outdated')),
  approved_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lecture_sources_owner ON public.lecture_sources (owner_id, subject_id, lecture_id, approval_status);

CREATE TABLE IF NOT EXISTS public.source_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.lecture_sources(id) ON DELETE CASCADE,
  version_number INT NOT NULL DEFAULT 1,
  storage_path TEXT,
  original_filename TEXT,
  mime_type TEXT,
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  sha256_hash TEXT,
  extracted_text TEXT,
  extraction_method TEXT NOT NULL DEFAULT 'none' CHECK (extraction_method IN ('none', 'client_text', 'client_csv', 'pdf_text_layer', 'ai_ocr', 'ai_multimodal', 'manual')),
  extraction_status TEXT NOT NULL DEFAULT 'pending' CHECK (extraction_status IN ('pending', 'completed', 'partial', 'needs_ocr', 'failed')),
  extraction_notes TEXT,
  page_count INT,
  is_approved BOOLEAN NOT NULL DEFAULT false,
  approved_at TIMESTAMPTZ,
  change_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_source_versions_source ON public.source_versions (owner_id, source_id, version_number DESC);

-- Safe FK back from lecture_sources.current_version_id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_lecture_sources_current_version'
  ) THEN
    ALTER TABLE public.lecture_sources
      ADD CONSTRAINT fk_lecture_sources_current_version
      FOREIGN KEY (current_version_id) REFERENCES public.source_versions(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.source_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.lecture_sources(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES public.source_versions(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL DEFAULT 0,
  page_number INT,
  heading TEXT,
  content TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'paragraph' CHECK (content_type IN ('paragraph', 'table', 'formula', 'image_caption', 'heading', 'mixed')),
  token_estimate INT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_source_chunks_version ON public.source_chunks (owner_id, version_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_source_chunks_fts ON public.source_chunks USING gin (to_tsvector('simple', content));

CREATE TABLE IF NOT EXISTS public.source_processing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.lecture_sources(id) ON DELETE CASCADE,
  version_id UUID REFERENCES public.source_versions(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('text_extract', 'chunking', 'ocr', 'ai_analysis', 'reprocess')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
  error_message TEXT,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_source_jobs_status ON public.source_processing_jobs (owner_id, status, created_at DESC);

-- Triggers
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['lecture_sources','source_versions','source_processing_jobs'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- RLS
ALTER TABLE public.lecture_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_processing_jobs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['lecture_sources','source_versions','source_chunks','source_processing_jobs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_owner_all ON public.%I FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());', tbl, tbl);
  END LOOP;
END $$;

-- Private Storage Bucket: study-materials (max 25 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'study-materials',
  'study-materials',
  false,
  26214400,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/csv',
    'text/markdown',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: users can only manage files inside their own "{auth.uid()}/..." prefix
DROP POLICY IF EXISTS study_materials_select ON storage.objects;
CREATE POLICY study_materials_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS study_materials_insert ON storage.objects;
CREATE POLICY study_materials_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS study_materials_update ON storage.objects;
CREATE POLICY study_materials_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS study_materials_delete ON storage.objects;
CREATE POLICY study_materials_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text);
