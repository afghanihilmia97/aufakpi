-- ============================================================================
-- MIGRATION 003: SALES PIPELINE / PROSPEK CRM TABLE & RLS
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE pipeline_minat AS ENUM ('Beli', 'Sewa');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_prospektif AS ENUM ('Prospek', 'Non Prospek');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_kualifikasi AS ENUM ('COLD', 'WARM', 'HOT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_nurturing AS ENUM ('Edukasi', 'Kirim Penawaran', 'Penawaran Final', 'Follow Up', 'Closing');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.sales_pipeline (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  tanggal_masuk DATE NOT NULL,
  waktu TIME NOT NULL,
  nama VARCHAR(160) NOT NULL,
  instansi VARCHAR(160) NOT NULL DEFAULT 'Pribadi',
  no_wha VARCHAR(40) NOT NULL,
  sumber_lead VARCHAR(120) NOT NULL DEFAULT 'Fotocopy Semarang',
  minat pipeline_minat NOT NULL DEFAULT 'Beli',
  prospektif pipeline_prospektif NOT NULL DEFAULT 'Prospek',
  kualifikasi pipeline_kualifikasi NOT NULL DEFAULT 'COLD',
  nurturing pipeline_nurturing NOT NULL DEFAULT 'Edukasi',
  pain_poin TEXT NOT NULL DEFAULT '',
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pipeline_sales ON public.sales_pipeline(sales_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_tanggal ON public.sales_pipeline(tanggal_masuk DESC);
CREATE INDEX IF NOT EXISTS idx_pipeline_kualifikasi ON public.sales_pipeline(kualifikasi);
CREATE INDEX IF NOT EXISTS idx_pipeline_nurturing ON public.sales_pipeline(nurturing);

CREATE TRIGGER trg_pipeline_updated_at BEFORE UPDATE ON public.sales_pipeline
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Row Level Security (RLS)
ALTER TABLE public.sales_pipeline ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pipeline_admin_all" ON public.sales_pipeline FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "pipeline_manager_read" ON public.sales_pipeline FOR SELECT USING (public.get_my_role() = 'MANAGER');
CREATE POLICY "pipeline_sales_self_select" ON public.sales_pipeline FOR SELECT USING (sales_id = public.get_my_sales_id());
CREATE POLICY "pipeline_sales_self_insert" ON public.sales_pipeline FOR INSERT WITH CHECK (sales_id = public.get_my_sales_id());
CREATE POLICY "pipeline_sales_self_update" ON public.sales_pipeline FOR UPDATE USING (sales_id = public.get_my_sales_id());


-- Tabel Master Sumber Lead (Sales & Admin bisa menambahkan sumber lead baru sendiri)
CREATE TABLE IF NOT EXISTS public.lead_sources (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(120) UNIQUE NOT NULL,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lead_sources_read_all" ON public.lead_sources FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "lead_sources_sales_admin_insert" ON public.lead_sources FOR INSERT WITH CHECK (public.get_my_role() IN ('ADMIN', 'SALES'));

INSERT INTO public.lead_sources (name) VALUES
  ('Fotocopy Semarang'),
  ('Google Ads'),
  ('Instagram / FB Ads'),
  ('Website'),
  ('Referral'),
  ('Walk-in / Canvassing')
ON CONFLICT (name) DO NOTHING;

CREATE POLICY "lead_sources_sales_admin_update" ON public.lead_sources FOR UPDATE USING (public.get_my_role() IN ('ADMIN', 'SALES'));
CREATE POLICY "lead_sources_sales_admin_delete" ON public.lead_sources FOR DELETE USING (public.get_my_role() IN ('ADMIN', 'SALES'));
