-- ============================================================================
-- TAMBAH KOLOM counter_awal & counter_akhir PADA LAPORAN SERVICE (SEWA)
-- Tabel aktual: public.tech_service_reports
-- ============================================================================

ALTER TABLE public.tech_service_reports
  ADD COLUMN IF NOT EXISTS counter_awal INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.tech_service_reports
  ADD COLUMN IF NOT EXISTS counter_akhir INTEGER NOT NULL DEFAULT 0;
