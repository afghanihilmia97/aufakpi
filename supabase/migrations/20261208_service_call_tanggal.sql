-- ============================================================================
-- TAMBAH KOLOM tanggal PADA public.tech_service_calls (IDEMPOTENT)
-- + Backfill data lama dari created_at (zona Asia/Jakarta)
-- ============================================================================

ALTER TABLE public.tech_service_calls
  ADD COLUMN IF NOT EXISTS tanggal DATE DEFAULT CURRENT_DATE;

UPDATE public.tech_service_calls
  SET tanggal = (created_at AT TIME ZONE 'Asia/Jakarta')::date
WHERE tanggal IS NULL;

CREATE INDEX IF NOT EXISTS idx_tech_service_calls_tanggal
  ON public.tech_service_calls (tanggal DESC);
