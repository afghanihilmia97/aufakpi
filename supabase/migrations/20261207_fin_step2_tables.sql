-- ============================================================================
-- LANGKAH 2 (JALANKAN SETELAH LANGKAH 1 SELESAI)
-- Tabel, Index, dan RLS untuk Divisi Finance (/finance/*)
-- ============================================================================

-- 1. Rekening Bank & Kas Kecil Cabang
CREATE TABLE IF NOT EXISTS public.fin_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'BANK',
  account_number TEXT,
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  opening_balance BIGINT NOT NULL DEFAULT 0,
  current_balance BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_accounts_branch_name ON public.fin_accounts (branch_name);

-- 2. Buku Mutasi Transaksi Keuangan (IN / OUT)
CREATE TABLE IF NOT EXISTS public.fin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
  account_id UUID REFERENCES public.fin_accounts(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL,
  category TEXT NOT NULL,
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  description TEXT NOT NULL,
  amount BIGINT NOT NULL DEFAULT 0,
  proof_url TEXT,
  reference_type TEXT,
  reference_id UUID,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_transactions_tx_date ON public.fin_transactions (tx_date DESC);
CREATE INDEX IF NOT EXISTS idx_fin_transactions_account_id ON public.fin_transactions (account_id);
CREATE INDEX IF NOT EXISTS idx_fin_transactions_category ON public.fin_transactions (category);
CREATE INDEX IF NOT EXISTS idx_fin_transactions_branch_name ON public.fin_transactions (branch_name);

-- 3. Hutang Supplier / Account Payable (AP)
CREATE TABLE IF NOT EXISTS public.fin_payables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'SPAREPART_TONER',
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  bill_date DATE NOT NULL,
  due_date DATE NOT NULL,
  subtotal BIGINT NOT NULL DEFAULT 0,
  ppn_amount BIGINT NOT NULL DEFAULT 0,
  total_amount BIGINT NOT NULL DEFAULT 0,
  paid_amount BIGINT NOT NULL DEFAULT 0,
  faktur_pajak_masukan TEXT,
  status TEXT NOT NULL DEFAULT 'BELUM_BAYAR',
  proof_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_payables_due_date ON public.fin_payables (due_date);
CREATE INDEX IF NOT EXISTS idx_fin_payables_status ON public.fin_payables (status);
CREATE INDEX IF NOT EXISTS idx_fin_payables_branch_name ON public.fin_payables (branch_name);

-- 4. Audit Log Keuangan
CREATE TABLE IF NOT EXISTS public.fin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  record_id UUID,
  summary TEXT NOT NULL,
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_audit_logs_created_at ON public.fin_audit_logs (created_at DESC);

-- 5. Enable RLS (seluruh operasi write melalui server API menggunakan service role)
ALTER TABLE public.fin_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fin_accounts' AND policyname = 'fin_accounts_select_roles') THEN
    CREATE POLICY fin_accounts_select_roles ON public.fin_accounts FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'STAFF_FINANCE', 'TAX')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fin_transactions' AND policyname = 'fin_transactions_select_roles') THEN
    CREATE POLICY fin_transactions_select_roles ON public.fin_transactions FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'STAFF_FINANCE', 'TAX')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fin_payables' AND policyname = 'fin_payables_select_roles') THEN
    CREATE POLICY fin_payables_select_roles ON public.fin_payables FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'STAFF_FINANCE', 'TAX')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fin_audit_logs' AND policyname = 'fin_audit_logs_select_roles') THEN
    CREATE POLICY fin_audit_logs_select_roles ON public.fin_audit_logs FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_FINANCE', 'STAFF_FINANCE', 'TAX')));
  END IF;
END $$;
