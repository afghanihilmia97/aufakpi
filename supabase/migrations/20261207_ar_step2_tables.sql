-- ============================================================================
-- LANGKAH 2 (JALANKAN SETELAH LANGKAH 1 SELESAI)
-- Tabel, Index, dan RLS untuk Divisi Account Receivable (AR)
-- ============================================================================

-- 1. Tabel Kontrak Klien AR
CREATE TABLE IF NOT EXISTS public.ar_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_machine_id UUID REFERENCES public.tech_rental_machines(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  machine_type TEXT,
  sn TEXT,
  contract_type TEXT NOT NULL DEFAULT 'SEWA',
  monthly_fee BIGINT NOT NULL DEFAULT 0,
  free_copy INTEGER NOT NULL DEFAULT 0,
  over_copy_rate INTEGER NOT NULL DEFAULT 0,
  top_days INTEGER NOT NULL DEFAULT 30,
  pic_finance_name TEXT,
  pic_finance_phone TEXT,
  npwp TEXT,
  status TEXT NOT NULL DEFAULT 'AKTIF',
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_contracts_branch_name ON public.ar_contracts (branch_name);
CREATE INDEX IF NOT EXISTS idx_ar_contracts_status ON public.ar_contracts (status);
CREATE INDEX IF NOT EXISTS idx_ar_contracts_sn ON public.ar_contracts (sn);

-- 2. Tabel Invoice AR
CREATE TABLE IF NOT EXISTS public.ar_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL,
  contract_id UUID REFERENCES public.ar_contracts(id) ON DELETE SET NULL,
  pm_report_id UUID,
  client_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'SEWA',
  billing_period TEXT,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  subtotal BIGINT NOT NULL DEFAULT 0,
  ppn_amount BIGINT NOT NULL DEFAULT 0,
  total_amount BIGINT NOT NULL DEFAULT 0,
  paid_amount BIGINT NOT NULL DEFAULT 0,
  pph23_amount BIGINT NOT NULL DEFAULT 0,
  faktur_pajak_no TEXT,
  status TEXT NOT NULL DEFAULT 'TERKIRIM',
  paid_at DATE,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_invoices_branch_name ON public.ar_invoices (branch_name);
CREATE INDEX IF NOT EXISTS idx_ar_invoices_status ON public.ar_invoices (status);
CREATE INDEX IF NOT EXISTS idx_ar_invoices_due_date ON public.ar_invoices (due_date);
CREATE INDEX IF NOT EXISTS idx_ar_invoices_billing_period ON public.ar_invoices (billing_period);
CREATE INDEX IF NOT EXISTS idx_ar_invoices_contract_id ON public.ar_invoices (contract_id);

-- 3. Tabel Penerimaan Pembayaran (Cash-In)
CREATE TABLE IF NOT EXISTS public.ar_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.ar_invoices(id) ON DELETE CASCADE,
  payment_date DATE NOT NULL,
  amount BIGINT NOT NULL,
  pph23_deducted BIGINT NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'TRANSFER',
  proof_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_payments_invoice_id ON public.ar_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_ar_payments_payment_date ON public.ar_payments (payment_date);

-- 4. Tabel Log Follow-Up Piutang Macet
CREATE TABLE IF NOT EXISTS public.ar_followup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.ar_invoices(id) ON DELETE CASCADE,
  followup_date DATE NOT NULL DEFAULT CURRENT_DATE,
  promise_date DATE,
  note TEXT NOT NULL,
  hold_service_flag BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_followup_logs_invoice_id ON public.ar_followup_logs (invoice_id);

-- 5. Enable Row Level Security (operasi write dilakukan via API server menggunakan service role)
ALTER TABLE public.ar_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ar_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ar_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ar_followup_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ar_contracts' AND policyname = 'ar_contracts_select_ar_roles'
  ) THEN
    CREATE POLICY ar_contracts_select_ar_roles ON public.ar_contracts
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role IN ('ADMIN', 'MANAGER_AR', 'STAFF_AR')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ar_invoices' AND policyname = 'ar_invoices_select_ar_roles'
  ) THEN
    CREATE POLICY ar_invoices_select_ar_roles ON public.ar_invoices
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role IN ('ADMIN', 'MANAGER_AR', 'STAFF_AR')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ar_payments' AND policyname = 'ar_payments_select_ar_roles'
  ) THEN
    CREATE POLICY ar_payments_select_ar_roles ON public.ar_payments
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role IN ('ADMIN', 'MANAGER_AR', 'STAFF_AR')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ar_followup_logs' AND policyname = 'ar_followup_logs_select_ar_roles'
  ) THEN
    CREATE POLICY ar_followup_logs_select_ar_roles ON public.ar_followup_logs
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role IN ('ADMIN', 'MANAGER_AR', 'STAFF_AR')
        )
      );
  END IF;
END $$;
