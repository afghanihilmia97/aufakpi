-- ============================================================================
-- MIGRATION 004: SPLIT MANAGER ROLE -> MANAGER_SALES & MANAGER_MARKETING
-- ============================================================================
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'MANAGER_SALES';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'MANAGER_MARKETING';

CREATE OR REPLACE FUNCTION public.is_manager()
RETURNS BOOLEAN AS $$
  SELECT public.get_my_role() IN ('MANAGER', 'MANAGER_SALES', 'MANAGER_MARKETING');
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Perbarui RLS read-only agar mencakup MANAGER_SALES dan MANAGER_MARKETING
DROP POLICY IF EXISTS "sales_manager_read" ON public.sales;
CREATE POLICY "sales_manager_read" ON public.sales FOR SELECT USING (public.is_manager());

DROP POLICY IF EXISTS "targets_manager_read" ON public.monthly_targets;
CREATE POLICY "targets_manager_read" ON public.monthly_targets FOR SELECT USING (public.is_manager());

DROP POLICY IF EXISTS "activities_manager_read" ON public.daily_activities;
CREATE POLICY "activities_manager_read" ON public.daily_activities FOR SELECT USING (public.is_manager());

DROP POLICY IF EXISTS "transactions_manager_read" ON public.sales_transactions;
CREATE POLICY "transactions_manager_read" ON public.sales_transactions FOR SELECT USING (public.is_manager());

DROP POLICY IF EXISTS "pipeline_manager_read" ON public.sales_pipeline;
CREATE POLICY "pipeline_manager_read" ON public.sales_pipeline FOR SELECT USING (public.is_manager());

-- Izinkan ADMIN dan MANAGER_MARKETING mengelola (Tambah, Edit, Hapus) data Marketing
DROP POLICY IF EXISTS "marketing_admin_write" ON public.marketing;
CREATE POLICY "marketing_admin_and_mgr_write" ON public.marketing
  FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING'));
