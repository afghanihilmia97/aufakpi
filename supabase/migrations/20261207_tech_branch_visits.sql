-- ============================================================================
-- Migrasi Idempotent: Jadwal Visit Cabang (Manager Teknisi & Admin)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tech_branch_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_date DATE NOT NULL,
  visit_end_date DATE,
  branch_name TEXT NOT NULL,
  visitor_name TEXT NOT NULL,
  agenda TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'TERJADWAL',
  result_notes TEXT,
  photo_url TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tech_branch_visits_date_branch
  ON public.tech_branch_visits (visit_date DESC, branch_name);

CREATE INDEX IF NOT EXISTS idx_tech_branch_visits_status
  ON public.tech_branch_visits (status);

ALTER TABLE public.tech_branch_visits ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_branch_visits' AND policyname = 'tech_branch_visits_select_roles'
  ) THEN
    CREATE POLICY tech_branch_visits_select_roles ON public.tech_branch_visits
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI')
        )
      );
  END IF;
END $$;
