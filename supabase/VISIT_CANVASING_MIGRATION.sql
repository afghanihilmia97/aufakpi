-- ============================================================================
-- MENU VISIT / CANVASING (PENJADWALAN & LAPORAN KUNJUNGAN LAPANGAN SALES)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sales_visits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  visit_time TIME NOT NULL DEFAULT '09:00',
  visit_type VARCHAR(20) NOT NULL DEFAULT 'VISIT' CHECK (visit_type IN ('VISIT', 'CANVASING')),
  customer_name VARCHAR(160) NOT NULL,
  instansi VARCHAR(160) NOT NULL DEFAULT 'Pribadi',
  phone VARCHAR(40),
  location TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'TERJADWAL' CHECK (status IN ('TERJADWAL', 'SELESAI', 'BATAL')),
  notes TEXT,
  proof_url TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_visits_sales_date
  ON public.sales_visits(sales_id, visit_date DESC, visit_time DESC);

DROP TRIGGER IF EXISTS trg_sales_visits_upd ON public.sales_visits;
CREATE TRIGGER trg_sales_visits_upd
  BEFORE UPDATE ON public.sales_visits
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.sales_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_visits_admin_all" ON public.sales_visits;
CREATE POLICY "sales_visits_admin_all" ON public.sales_visits
  FOR ALL USING (public.get_my_role() = 'ADMIN');

DROP POLICY IF EXISTS "sales_visits_mgr_sales_read" ON public.sales_visits;
CREATE POLICY "sales_visits_mgr_sales_read" ON public.sales_visits
  FOR SELECT USING (public.get_my_role() = 'MANAGER_SALES');

DROP POLICY IF EXISTS "sales_visits_self" ON public.sales_visits;
CREATE POLICY "sales_visits_self" ON public.sales_visits
  FOR ALL USING (sales_id = public.get_my_sales_id())
  WITH CHECK (sales_id = public.get_my_sales_id());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.sales_visits TO authenticated, service_role;
