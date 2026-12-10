-- ============================================================================
-- SALES VISIT SCHEDULE UPGRADE (MANDIRI SALES + PENUGASAN MANAGER)
-- Menambahkan kolom tujuan_visit, assigned_by_name, assigned_by_role ke sales_visits
-- ============================================================================

ALTER TABLE public.sales_visits ADD COLUMN IF NOT EXISTS tujuan_visit TEXT;
ALTER TABLE public.sales_visits ADD COLUMN IF NOT EXISTS assigned_by_name TEXT;
ALTER TABLE public.sales_visits ADD COLUMN IF NOT EXISTS assigned_by_role TEXT;

CREATE INDEX IF NOT EXISTS idx_sales_visits_assigned_role
  ON public.sales_visits (assigned_by_role);
