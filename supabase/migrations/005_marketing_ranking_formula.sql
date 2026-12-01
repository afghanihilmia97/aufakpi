-- ============================================================================
-- MIGRATION 005: TABEL PERHITUNGAN RANKING MARKETING (FULL CRUD + RLS)
-- Rumus: Jumlah Call Prospek / Jumlah Sales yang Dipegang
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.marketing_calculations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  year INT NOT NULL CHECK (year >= 2020 AND year <= 2100),
  month INT NOT NULL CHECK (month >= 1 AND month <= 12),
  marketing_id UUID REFERENCES public.marketing(id) ON DELETE SET NULL,
  marketing_name VARCHAR(120) NOT NULL,
  regional_id INT NOT NULL DEFAULT 1,
  sales_names_note TEXT DEFAULT '',
  sales_count INT NOT NULL DEFAULT 1 CHECK (sales_count >= 0),
  call_prospek INT NOT NULL DEFAULT 0 CHECK (call_prospek >= 0),
  avg_call_per_sales NUMERIC(10,2) GENERATED ALWAYS AS (
    CASE WHEN sales_count > 0 THEN ROUND(call_prospek::numeric / sales_count, 2) ELSE 0 END
  ) STORED,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mkt_calc_period ON public.marketing_calculations(year, month);
CREATE TRIGGER trg_mkt_calc_updated_at BEFORE UPDATE ON public.marketing_calculations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.marketing_calculations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mkt_calc_read_all" ON public.marketing_calculations FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "mkt_calc_admin_mgr_write" ON public.marketing_calculations FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING'));
