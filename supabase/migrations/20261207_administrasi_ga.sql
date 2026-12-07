-- ============================================================================
-- Migrasi Idempotent: Divisi Administrasi & GA (/administrasi/*)
-- ============================================================================

-- 1. PO, Surat Jalan & BAST
CREATE TABLE IF NOT EXISTS public.adm_delivery_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_number TEXT NOT NULL,
  closing_id UUID,
  client_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  machine_type TEXT,
  sn TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  doc_type TEXT NOT NULL DEFAULT 'SURAT_JALAN',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'PROSES',
  bast_file_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adm_delivery_orders_issue_date ON public.adm_delivery_orders (issue_date DESC);
CREATE INDEX IF NOT EXISTS idx_adm_delivery_orders_status ON public.adm_delivery_orders (status);
CREATE INDEX IF NOT EXISTS idx_adm_delivery_orders_branch ON public.adm_delivery_orders (branch_name);

-- 2. Penomoran Surat Resmi & Arsip Kontrak
CREATE TABLE IF NOT EXISTS public.adm_letters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_number TEXT NOT NULL,
  letter_type TEXT NOT NULL DEFAULT 'KONTRAK_SEWA',
  subject TEXT NOT NULL,
  client_or_target TEXT,
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  file_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adm_letters_issue_date ON public.adm_letters (issue_date DESC);
CREATE INDEX IF NOT EXISTS idx_adm_letters_expiry_date ON public.adm_letters (expiry_date);
CREATE INDEX IF NOT EXISTS idx_adm_letters_type ON public.adm_letters (letter_type);

-- 3. Aset Kantor, Kendaraan & Sewa Ruko 12 Cabang (GA)
CREATE TABLE IF NOT EXISTS public.adm_ga_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'KENDARAAN',
  branch_name TEXT NOT NULL,
  plate_or_code TEXT,
  pic_name TEXT,
  expiry_date DATE,
  status TEXT NOT NULL DEFAULT 'AKTIF',
  notes TEXT,
  file_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adm_ga_assets_branch ON public.adm_ga_assets (branch_name);
CREATE INDEX IF NOT EXISTS idx_adm_ga_assets_expiry ON public.adm_ga_assets (expiry_date);
CREATE INDEX IF NOT EXISTS idx_adm_ga_assets_category ON public.adm_ga_assets (category);

-- 4. Enable RLS (seluruh operasi write via server API dengan service role)
ALTER TABLE public.adm_delivery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adm_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adm_ga_assets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'adm_delivery_orders' AND policyname = 'adm_delivery_orders_select_roles') THEN
    CREATE POLICY adm_delivery_orders_select_roles ON public.adm_delivery_orders FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'ADMINISTRASI')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'adm_letters' AND policyname = 'adm_letters_select_roles') THEN
    CREATE POLICY adm_letters_select_roles ON public.adm_letters FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'ADMINISTRASI')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'adm_ga_assets' AND policyname = 'adm_ga_assets_select_roles') THEN
    CREATE POLICY adm_ga_assets_select_roles ON public.adm_ga_assets FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'ADMINISTRASI')));
  END IF;
END $$;
