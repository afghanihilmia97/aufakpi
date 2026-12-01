-- ============================================================================
-- MENU DATABASE SALES (PRIVAT PER SALES, HANYA BISA DILIHAT MANAGER SALES,
-- MANAGER MARKETING, DAN ADMIN; TIDAK BISA DILIHAT SALES LAIN / MARKETING)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sales_databases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  input_date DATE NOT NULL DEFAULT CURRENT_DATE,
  contact_name VARCHAR(150) NOT NULL,
  company_name VARCHAR(200) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  address VARCHAR(250),
  source_category VARCHAR(80) NOT NULL DEFAULT 'Kunjungan / Canvassing',
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_databases_sales_date
  ON public.sales_databases(sales_id, input_date DESC);

CREATE INDEX IF NOT EXISTS idx_sales_databases_source
  ON public.sales_databases(source_category);

DROP TRIGGER IF EXISTS trg_sales_databases_upd ON public.sales_databases;
CREATE TRIGGER trg_sales_databases_upd
  BEFORE UPDATE ON public.sales_databases
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.sales_databases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_databases_admin_all" ON public.sales_databases;
CREATE POLICY "sales_databases_admin_all" ON public.sales_databases
  FOR ALL USING (public.get_my_role() = 'ADMIN');

DROP POLICY IF EXISTS "sales_databases_managers_read" ON public.sales_databases;
CREATE POLICY "sales_databases_managers_read" ON public.sales_databases
  FOR SELECT USING (public.get_my_role() IN ('MANAGER_SALES', 'MANAGER_MARKETING'));

DROP POLICY IF EXISTS "sales_databases_sales_self" ON public.sales_databases;
CREATE POLICY "sales_databases_sales_self" ON public.sales_databases
  FOR ALL USING (
    public.get_my_role() = 'SALES'
    AND sales_id = public.get_my_sales_id()
  )
  WITH CHECK (
    public.get_my_role() = 'SALES'
    AND sales_id = public.get_my_sales_id()
  );

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.sales_databases TO authenticated, service_role;
