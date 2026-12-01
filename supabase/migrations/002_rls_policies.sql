-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES - ROLE BASED ACCESS CONTROL
-- ============================================================================

-- Helper functions untuk membaca role dan sales_id user saat ini
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS user_role AS $$
  SELECT role FROM public.users WHERE id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.get_my_sales_id()
RETURNS UUID AS $$
  SELECT id FROM public.sales WHERE user_id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Aktifkan RLS di semua tabel
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- USERS: Admin full; Manager & Sales hanya bisa melihat profil sendiri
CREATE POLICY "users_admin_all" ON public.users FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "users_self_read" ON public.users FOR SELECT USING (id = auth.uid());

-- REGIONAL & MARKETING: Semua user login bisa baca; hanya Admin yang bisa ubah
CREATE POLICY "regional_read_all" ON public.regional FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "regional_admin_write" ON public.regional FOR ALL USING (public.get_my_role() = 'ADMIN');

CREATE POLICY "marketing_read_all" ON public.marketing FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "marketing_admin_write" ON public.marketing FOR ALL USING (public.get_my_role() = 'ADMIN');

-- SALES: Admin full; Manager read semua; Sales baca daftar untuk ranking (kolom sensitif dijaga di API) & data sendiri
CREATE POLICY "sales_admin_all" ON public.sales FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "sales_manager_read" ON public.sales FOR SELECT USING (public.get_my_role() = 'MANAGER');
CREATE POLICY "sales_self_read" ON public.sales FOR SELECT USING (user_id = auth.uid());

-- MONTHLY TARGETS: Admin full; Manager read semua; Sales hanya baca target milik sendiri
CREATE POLICY "targets_admin_all" ON public.monthly_targets FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "targets_manager_read" ON public.monthly_targets FOR SELECT USING (public.get_my_role() = 'MANAGER');
CREATE POLICY "targets_sales_self_read" ON public.monthly_targets FOR SELECT USING (sales_id = public.get_my_sales_id());

-- POINT SETTINGS: Semua user login bisa baca untuk kalkulasi; hanya Admin bisa ubah
CREATE POLICY "point_settings_read" ON public.point_settings FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "point_settings_admin_write" ON public.point_settings FOR ALL USING (public.get_my_role() = 'ADMIN');

-- DAILY ACTIVITIES: Admin full; Manager read semua; Sales CRUD hanya milik sendiri
CREATE POLICY "activities_admin_all" ON public.daily_activities FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "activities_manager_read" ON public.daily_activities FOR SELECT USING (public.get_my_role() = 'MANAGER');
CREATE POLICY "activities_sales_self_select" ON public.daily_activities FOR SELECT USING (sales_id = public.get_my_sales_id());
CREATE POLICY "activities_sales_self_insert" ON public.daily_activities FOR INSERT WITH CHECK (sales_id = public.get_my_sales_id());
CREATE POLICY "activities_sales_self_update" ON public.daily_activities FOR UPDATE USING (sales_id = public.get_my_sales_id());

-- SALES TRANSACTIONS: Admin full; Manager read semua; Sales CRUD hanya milik sendiri
CREATE POLICY "transactions_admin_all" ON public.sales_transactions FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "transactions_manager_read" ON public.sales_transactions FOR SELECT USING (public.get_my_role() = 'MANAGER');
CREATE POLICY "transactions_sales_self_select" ON public.sales_transactions FOR SELECT USING (sales_id = public.get_my_sales_id());
CREATE POLICY "transactions_sales_self_insert" ON public.sales_transactions FOR INSERT WITH CHECK (sales_id = public.get_my_sales_id());
CREATE POLICY "transactions_sales_self_update" ON public.sales_transactions FOR UPDATE USING (sales_id = public.get_my_sales_id());

-- AUDIT LOGS: Admin baca & tulis; sistem insert untuk aksi user
CREATE POLICY "audit_admin_read" ON public.audit_logs FOR SELECT USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "audit_authenticated_insert" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- VIEW AMAN UNTUK RANKING SALES (bisa dibaca Sales tanpa membocorkan detail pribadi/catatan Sales lain)
CREATE OR REPLACE VIEW public.v_sales_ranking_summary AS
SELECT
  s.id AS sales_id,
  s.sales_code,
  s.name AS sales_name,
  r.id AS regional_id,
  r.name AS regional_name,
  m.id AS marketing_id,
  m.name AS marketing_name,
  DATE_TRUNC('month', COALESCE(da.activity_date, CURRENT_DATE))::DATE AS period_month,
  COALESCE(SUM(da.call_prospek), 0) AS total_call_prospek,
  COALESCE(SUM(da.call_non_prospek), 0) AS total_call_non_prospek
FROM public.sales s
JOIN public.regional r ON r.id = s.regional_id
LEFT JOIN public.marketing m ON m.id = s.marketing_id
LEFT JOIN public.daily_activities da ON da.sales_id = s.id
WHERE s.is_active = TRUE
GROUP BY s.id, s.sales_code, s.name, r.id, r.name, m.id, m.name, DATE_TRUNC('month', COALESCE(da.activity_date, CURRENT_DATE));
