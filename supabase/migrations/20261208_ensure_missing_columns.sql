-- Idempotent migration: ensure columns referenced by API routes exist on marketing & sales_pipeline
ALTER TABLE public.marketing
  ADD COLUMN IF NOT EXISTS is_acoid_manager BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS lead_sources TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.sales_pipeline
  ADD COLUMN IF NOT EXISTS sync_key TEXT;

CREATE INDEX IF NOT EXISTS idx_sales_pipeline_sync_key
  ON public.sales_pipeline (sync_key)
  WHERE sync_key IS NOT NULL;
