-- ============================================================================
-- Migration: Tambah kolom notes pada public.tech_pm_reports
-- Idempotent (aman dijalankan ulang di Supabase SQL Editor)
-- ============================================================================

ALTER TABLE public.tech_pm_reports
  ADD COLUMN IF NOT EXISTS notes TEXT;
