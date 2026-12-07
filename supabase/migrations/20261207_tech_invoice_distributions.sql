-- ============================================================================
-- Migrasi Idempotent: Distribusi Invoice (Modul Teknisi terhubung ke AR)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tech_invoice_distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES public.ar_invoices(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  client_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  location TEXT,
  billing_period TEXT,
  assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  delivered_date DATE,
  assigned_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  courier_name TEXT,
  recipient_name TEXT,
  status TEXT NOT NULL DEFAULT 'MENUNGGU_ANTAR',
  proof_photo_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tech_inv_dist_branch_status
  ON public.tech_invoice_distributions (branch_name, status);

CREATE INDEX IF NOT EXISTS idx_tech_inv_dist_assigned_user
  ON public.tech_invoice_distributions (assigned_user_id);

CREATE INDEX IF NOT EXISTS idx_tech_inv_dist_assigned_date
  ON public.tech_invoice_distributions (assigned_date DESC);

CREATE INDEX IF NOT EXISTS idx_tech_inv_dist_invoice_id
  ON public.tech_invoice_distributions (invoice_id);

ALTER TABLE public.tech_invoice_distributions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_invoice_distributions' AND policyname = 'tech_inv_dist_select_roles'
  ) THEN
    CREATE POLICY tech_inv_dist_select_roles ON public.tech_invoice_distributions
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid()
            AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI', 'TEKNISI', 'MANAGER_AR', 'STAFF_AR')
        )
      );
  END IF;
END $$;
