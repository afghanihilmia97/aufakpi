-- ============================================================================
-- Migrasi Idempotent: Divisi Perpajakan / Tax (/tax/*)
-- ============================================================================

-- 0. Tambahan kolom pajak opsional pada tabel AR & Finance (idempotent)
ALTER TABLE public.ar_invoices
  ADD COLUMN IF NOT EXISTS faktur_pajak_file_url TEXT;

ALTER TABLE public.fin_payables
  ADD COLUMN IF NOT EXISTS tax_credit_status TEXT NOT NULL DEFAULT 'BELUM_DIKREDITKAN',
  ADD COLUMN IF NOT EXISTS faktur_pajak_file_url TEXT;

-- 1. Monitoring Bukti Potong PPh 23
CREATE TABLE IF NOT EXISTS public.tax_bupot_pph23 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES public.ar_invoices(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  branch_name TEXT,
  invoice_number TEXT,
  tax_period TEXT NOT NULL,
  dpp_amount BIGINT NOT NULL DEFAULT 0,
  pph23_amount BIGINT NOT NULL DEFAULT 0,
  bupot_number TEXT,
  status TEXT NOT NULL DEFAULT 'BELUM_MASUK',
  file_url TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_bupot_pph23_period ON public.tax_bupot_pph23 (tax_period DESC);
CREATE INDEX IF NOT EXISTS idx_tax_bupot_pph23_status ON public.tax_bupot_pph23 (status);
CREATE INDEX IF NOT EXISTS idx_tax_bupot_pph23_invoice_id ON public.tax_bupot_pph23 (invoice_id);
CREATE INDEX IF NOT EXISTS idx_tax_bupot_pph23_branch ON public.tax_bupot_pph23 (branch_name);

-- 2. Rekap PPh 21, PPN & Arsip BPE / NTPN (SPT Masa & Tahunan)
CREATE TABLE IF NOT EXISTS public.tax_spt_filings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_period TEXT NOT NULL,
  tax_type TEXT NOT NULL,
  tax_amount BIGINT NOT NULL DEFAULT 0,
  ntpn_code TEXT,
  filing_date DATE,
  status TEXT NOT NULL DEFAULT 'TERJADWAL',
  bpe_file_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_spt_filings_period ON public.tax_spt_filings (tax_period DESC);
CREATE INDEX IF NOT EXISTS idx_tax_spt_filings_type ON public.tax_spt_filings (tax_type);
CREATE INDEX IF NOT EXISTS idx_tax_spt_filings_status ON public.tax_spt_filings (status);

-- 3. Enable RLS (seluruh operasi write melalui server API menggunakan service role)
ALTER TABLE public.tax_bupot_pph23 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_spt_filings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tax_bupot_pph23' AND policyname = 'tax_bupot_pph23_select_roles') THEN
    CREATE POLICY tax_bupot_pph23_select_roles ON public.tax_bupot_pph23 FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'TAX')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tax_spt_filings' AND policyname = 'tax_spt_filings_select_roles') THEN
    CREATE POLICY tax_spt_filings_select_roles ON public.tax_spt_filings FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'TAX')));
  END IF;
END $$;
