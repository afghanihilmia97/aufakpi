-- ============================================================================
-- LANGKAH 2 (JALANKAN SETELAH LANGKAH 1 SELESAI)
-- 4 Tabel Inti Divisi HRD & SDM (/hrd/*), Index, dan RLS
-- ============================================================================

-- 1. Master Data Karyawan (hrd_employees)
CREATE TABLE IF NOT EXISTS public.hrd_employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nip TEXT,
  full_name TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'Teknisi',
  position TEXT,
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  employment_type TEXT NOT NULL DEFAULT 'PKWT',
  join_date DATE,
  contract_end_date DATE,
  birth_date DATE,
  phone TEXT,
  base_salary BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'AKTIF',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hrd_employees_branch_name ON public.hrd_employees (branch_name);
CREATE INDEX IF NOT EXISTS idx_hrd_employees_division ON public.hrd_employees (division);
CREATE INDEX IF NOT EXISTS idx_hrd_employees_status ON public.hrd_employees (status);
CREATE INDEX IF NOT EXISTS idx_hrd_employees_contract_end ON public.hrd_employees (contract_end_date);

-- 2. Absensi & Kehadiran (hrd_attendance)
CREATE TABLE IF NOT EXISTS public.hrd_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.hrd_employees(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  division TEXT,
  branch_name TEXT,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in TEXT,
  check_out TEXT,
  status TEXT NOT NULL DEFAULT 'HADIR',
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hrd_attendance_date ON public.hrd_attendance (attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_hrd_attendance_branch ON public.hrd_attendance (branch_name);
CREATE INDEX IF NOT EXISTS idx_hrd_attendance_status ON public.hrd_attendance (status);

-- 3. Pengajuan Cuti & Izin (hrd_leave_requests)
CREATE TABLE IF NOT EXISTS public.hrd_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.hrd_employees(id) ON DELETE SET NULL,
  employee_name TEXT NOT NULL,
  division TEXT,
  branch_name TEXT,
  leave_type TEXT NOT NULL DEFAULT 'CUTI_TAHUNAN',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days INTEGER NOT NULL DEFAULT 1,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'MENUNGGU',
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  attachment_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hrd_leave_requests_start_date ON public.hrd_leave_requests (start_date DESC);
CREATE INDEX IF NOT EXISTS idx_hrd_leave_requests_status ON public.hrd_leave_requests (status);
CREATE INDEX IF NOT EXISTS idx_hrd_leave_requests_branch ON public.hrd_leave_requests (branch_name);

-- 4. Evaluasi KPI Bulanan (hrd_kpi_evaluations)
CREATE TABLE IF NOT EXISTS public.hrd_kpi_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.hrd_employees(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  division TEXT,
  branch_name TEXT,
  eval_period TEXT NOT NULL,
  attendance_score INTEGER NOT NULL DEFAULT 0,
  performance_score INTEGER NOT NULL DEFAULT 0,
  attitude_score INTEGER NOT NULL DEFAULT 0,
  total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT 'B',
  notes TEXT,
  evaluator_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hrd_kpi_eval_period ON public.hrd_kpi_evaluations (eval_period DESC);
CREATE INDEX IF NOT EXISTS idx_hrd_kpi_branch ON public.hrd_kpi_evaluations (branch_name);
CREATE INDEX IF NOT EXISTS idx_hrd_kpi_division ON public.hrd_kpi_evaluations (division);

-- 5. Enable RLS (seluruh operasi write via server API dengan service role)
ALTER TABLE public.hrd_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hrd_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hrd_leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hrd_kpi_evaluations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hrd_employees' AND policyname = 'hrd_employees_select_roles') THEN
    CREATE POLICY hrd_employees_select_roles ON public.hrd_employees FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hrd_attendance' AND policyname = 'hrd_attendance_select_roles') THEN
    CREATE POLICY hrd_attendance_select_roles ON public.hrd_attendance FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hrd_leave_requests' AND policyname = 'hrd_leave_requests_select_roles') THEN
    CREATE POLICY hrd_leave_requests_select_roles ON public.hrd_leave_requests FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hrd_kpi_evaluations' AND policyname = 'hrd_kpi_evaluations_select_roles') THEN
    CREATE POLICY hrd_kpi_evaluations_select_roles ON public.hrd_kpi_evaluations FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')));
  END IF;
END $$;
