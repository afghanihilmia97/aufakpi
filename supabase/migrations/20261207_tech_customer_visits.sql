-- ============================================================================
-- Migrasi Idempotent: Visit Customer Existing (Kepala Teknisi, Manager Teknisi, Admin)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tech_customer_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  rental_machine_id UUID REFERENCES public.tech_rental_machines(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  location TEXT,
  machine_type TEXT,
  sn TEXT,
  pic_name TEXT,
  pic_phone TEXT,
  visitor_name TEXT NOT NULL,
  visit_purpose TEXT NOT NULL DEFAULT 'Cek Kepuasan & Relasi',
  satisfaction_level TEXT NOT NULL DEFAULT 'PUAS',
  status TEXT NOT NULL DEFAULT 'TERJADWAL',
  notes TEXT,
  photo_url TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tech_customer_visits_date_branch
  ON public.tech_customer_visits (visit_date DESC, branch_name);

CREATE INDEX IF NOT EXISTS idx_tech_customer_visits_status
  ON public.tech_customer_visits (status);

CREATE INDEX IF NOT EXISTS idx_tech_customer_visits_satisfaction
  ON public.tech_customer_visits (satisfaction_level);

ALTER TABLE public.tech_customer_visits ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_customer_visits' AND policyname = 'tech_customer_visits_select_roles'
  ) THEN
    CREATE POLICY tech_customer_visits_select_roles ON public.tech_customer_visits
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI')
        )
      );
  END IF;
END $$;
