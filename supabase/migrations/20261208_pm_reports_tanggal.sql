-- ============================================================================
-- TAMBAH KOLOM tanggal PADA public.tech_pm_reports (IDEMPOTENT)
-- + Backfill seluruh data Laporan PM lama dari created_at (zona Asia/Jakarta)
-- ============================================================================

ALTER TABLE public.tech_pm_reports
  ADD COLUMN IF NOT EXISTS tanggal DATE DEFAULT CURRENT_DATE;

UPDATE public.tech_pm_reports
  SET tanggal = (created_at AT TIME ZONE 'Asia/Jakarta')::date
WHERE tanggal IS NULL;

CREATE INDEX IF NOT EXISTS idx_tech_pm_reports_tanggal
  ON public.tech_pm_reports (tanggal DESC);
