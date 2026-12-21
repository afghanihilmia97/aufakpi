-- Add Color counter columns to tech_pm_reports
ALTER TABLE public.tech_pm_reports
  ADD COLUMN IF NOT EXISTS counter_color_awal BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS counter_color_akhir BIGINT NOT NULL DEFAULT 0;
