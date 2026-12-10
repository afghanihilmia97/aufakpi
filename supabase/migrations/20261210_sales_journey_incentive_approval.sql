-- ============================================================================
-- Migrasi Idempotent (100% aman meskipun tabel sudah pernah dibuat sebelumnya):
-- End-to-End Sales Journey, Data Closing + SO, Insentif & Batch Rekap,
-- Approval Berjenjang 3 Tahap (Sales Manager > Regional Head > HRD)
-- ============================================================================

-- 1. ALTER TABLE sales_pipeline (Pipeline Sales)
ALTER TABLE public.sales_pipeline
  ADD COLUMN IF NOT EXISTS database_type TEXT DEFAULT 'INBOUND',
  ADD COLUMN IF NOT EXISTS acquisition_type TEXT DEFAULT 'ORGANIC',
  ADD COLUMN IF NOT EXISTS lead_source TEXT,
  ADD COLUMN IF NOT EXISTS account_name TEXT,
  ADD COLUMN IF NOT EXISTS readiness_score INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_closing_month TEXT,
  ADD COLUMN IF NOT EXISTS blocking_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_followup_date DATE;

CREATE INDEX IF NOT EXISTS idx_sales_pipeline_db_type ON public.sales_pipeline (database_type);
CREATE INDEX IF NOT EXISTS idx_sales_pipeline_readiness ON public.sales_pipeline (readiness_score DESC);
CREATE INDEX IF NOT EXISTS idx_sales_pipeline_next_fu ON public.sales_pipeline (next_followup_date);

-- 2. ALTER TABLE sales_transactions (Data Closing)
ALTER TABLE public.sales_transactions
  ADD COLUMN IF NOT EXISTS jenis_transaksi TEXT,
  ADD COLUMN IF NOT EXISTS nilai_transaksi NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status_pengiriman TEXT NOT NULL DEFAULT 'BELUM_DIKIRIM',
  ADD COLUMN IF NOT EXISTS status_kontrak_sewa TEXT NOT NULL DEFAULT 'BELUM_TERIMA',
  ADD COLUMN IF NOT EXISTS status_pembayaran TEXT NOT NULL DEFAULT 'BELUM_LUNAS',
  ADD COLUMN IF NOT EXISTS so_number TEXT,
  ADD COLUMN IF NOT EXISTS so_approval_status TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  ADD COLUMN IF NOT EXISTS so_revision_notes TEXT;

UPDATE public.sales_transactions
SET jenis_transaksi = CASE WHEN category::text LIKE 'SEWA%' THEN 'SEWA' ELSE 'JUAL' END
WHERE jenis_transaksi IS NULL;

CREATE INDEX IF NOT EXISTS idx_sales_tx_so_status ON public.sales_transactions (so_approval_status);
CREATE INDEX IF NOT EXISTS idx_sales_tx_so_number ON public.sales_transactions (so_number);

-- 3. ALTER TABLE hrd_leave_requests (Cuti HRD 3 Tahap)
ALTER TABLE public.hrd_leave_requests
  ADD COLUMN IF NOT EXISTS approval_stage TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  ADD COLUMN IF NOT EXISTS revision_notes TEXT,
  ADD COLUMN IF NOT EXISTS regional_id INTEGER,
  ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

UPDATE public.hrd_leave_requests
SET approval_stage = CASE
  WHEN status = 'DISETUJUI' THEN 'APPROVED'
  WHEN status = 'DITOLAK' THEN 'REVISION'
  ELSE 'PENDING_MANAGER'
END
WHERE approval_stage = 'PENDING_MANAGER' AND status IN ('DISETUJUI', 'DITOLAK');

-- 4. TABEL: sales_lead_activities
CREATE TABLE IF NOT EXISTS public.sales_lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id UUID REFERENCES public.sales_pipeline(id) ON DELETE CASCADE,
  sales_id UUID REFERENCES public.sales(id) ON DELETE CASCADE,
  activity_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  activity_type TEXT NOT NULL DEFAULT 'Call',
  notes TEXT NOT NULL DEFAULT '',
  blocking_reason TEXT,
  next_followup_date DATE,
  readiness_checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  readiness_score INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_lead_activities
  ADD COLUMN IF NOT EXISTS pipeline_id UUID REFERENCES public.sales_pipeline(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sales_id UUID REFERENCES public.sales(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS activity_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS activity_type TEXT NOT NULL DEFAULT 'Call',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS blocking_reason TEXT,
  ADD COLUMN IF NOT EXISTS next_followup_date DATE,
  ADD COLUMN IF NOT EXISTS readiness_checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS readiness_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_lead_activities_pipeline ON public.sales_lead_activities (pipeline_id, activity_date DESC);

-- 5. TABEL: sales_incentive_batches
CREATE TABLE IF NOT EXISTS public.sales_incentive_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_number TEXT,
  period_month TEXT,
  regional_id INTEGER,
  total_items INTEGER NOT NULL DEFAULT 0,
  total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING_REGIONAL',
  revision_notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_incentive_batches
  ADD COLUMN IF NOT EXISTS batch_number TEXT,
  ADD COLUMN IF NOT EXISTS period_month TEXT,
  ADD COLUMN IF NOT EXISTS regional_id INTEGER,
  ADD COLUMN IF NOT EXISTS total_items INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDING_REGIONAL',
  ADD COLUMN IF NOT EXISTS revision_notes TEXT,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_incentive_batches_status ON public.sales_incentive_batches (status);

-- 6. TABEL: sales_incentive_requests
CREATE TABLE IF NOT EXISTS public.sales_incentive_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES public.sales_transactions(id) ON DELETE CASCADE,
  sales_id UUID REFERENCES public.sales(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.sales_incentive_batches(id) ON DELETE SET NULL,
  so_number TEXT,
  customer_name TEXT,
  instansi TEXT,
  jenis_transaksi TEXT NOT NULL DEFAULT 'JUAL',
  machine_type TEXT,
  unit_count INTEGER NOT NULL DEFAULT 1,
  nilai_transaksi NUMERIC(15,2) NOT NULL DEFAULT 0,
  incentive_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  revision_notes TEXT,
  submitted_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_incentive_requests
  ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.sales_transactions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sales_id UUID REFERENCES public.sales(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.sales_incentive_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS so_number TEXT,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS instansi TEXT,
  ADD COLUMN IF NOT EXISTS jenis_transaksi TEXT NOT NULL DEFAULT 'JUAL',
  ADD COLUMN IF NOT EXISTS machine_type TEXT,
  ADD COLUMN IF NOT EXISTS unit_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS nilai_transaksi NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS incentive_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  ADD COLUMN IF NOT EXISTS revision_notes TEXT,
  ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_incentive_req_tx ON public.sales_incentive_requests (transaction_id);
CREATE INDEX IF NOT EXISTS idx_incentive_req_batch ON public.sales_incentive_requests (batch_id);
CREATE INDEX IF NOT EXISTS idx_incentive_req_status ON public.sales_incentive_requests (status);

-- 7. TABEL: sales_approval_logs
CREATE TABLE IF NOT EXISTS public.sales_approval_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL DEFAULT 'SALES_ORDER',
  entity_id UUID,
  stage TEXT NOT NULL DEFAULT 'MANAGER',
  action TEXT NOT NULL DEFAULT 'APPROVE',
  notes TEXT,
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_approval_logs
  ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'SALES_ORDER',
  ADD COLUMN IF NOT EXISTS entity_id UUID,
  ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'MANAGER',
  ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'APPROVE',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_sales_approval_logs_entity ON public.sales_approval_logs (entity_type, entity_id, created_at ASC);

-- 8. RLS POLICIES
ALTER TABLE public.sales_lead_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_incentive_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_incentive_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_approval_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sales_lead_activities' AND policyname='sla_auth_all') THEN
    CREATE POLICY sla_auth_all ON public.sales_lead_activities FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sales_incentive_batches' AND policyname='sib_auth_all') THEN
    CREATE POLICY sib_auth_all ON public.sales_incentive_batches FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sales_incentive_requests' AND policyname='sir_auth_all') THEN
    CREATE POLICY sir_auth_all ON public.sales_incentive_requests FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sales_approval_logs' AND policyname='sal_auth_all') THEN
    CREATE POLICY sal_auth_all ON public.sales_approval_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
