-- ============================================================================
-- MIGRATION 006: HAK AKSES CRUD SALES & PERHITUNGAN POINT UNTUK MANAGER_SALES
-- ============================================================================
DROP POLICY IF EXISTS "sales_manager_read" ON public.sales;
CREATE POLICY "sales_manager_sales_crud" ON public.sales
  FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
CREATE POLICY "sales_manager_mkt_read" ON public.sales
  FOR SELECT USING (public.get_my_role() = 'MANAGER_MARKETING');

DROP POLICY IF EXISTS "point_settings_admin_write" ON public.point_settings;
CREATE POLICY "point_settings_admin_mgr_sales_write" ON public.point_settings
  FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));

DROP POLICY IF EXISTS "targets_admin_all" ON public.monthly_targets;
CREATE POLICY "targets_admin_mgr_sales_all" ON public.monthly_targets
  FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
