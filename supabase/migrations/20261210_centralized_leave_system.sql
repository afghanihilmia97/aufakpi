-- ============================================================================
-- Migrasi Idempotent: Sistem Pengajuan Cuti Terpusat Seluruh Divisi
-- Alur 3 Tahap: Karyawan -> 1. Manager Divisi -> 2. Regional Head -> 3. HRD
-- ============================================================================

-- 1. Kuota Cuti Tahunan per User per Tahun (Default 12 Hari/Tahun)
CREATE TABLE IF NOT EXISTS public.employee_leave_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER,
  annual_quota INTEGER NOT NULL DEFAULT 12,
  used_days INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, year)
);

ALTER TABLE public.employee_leave_quotas
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER,
  ADD COLUMN IF NOT EXISTS annual_quota INTEGER NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS used_days INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_emp_leave_quotas_user_year
  ON public.employee_leave_quotas (user_id, year);

-- 2. Tabel Pengajuan Cuti Terpusat Seluruh Divisi
CREATE TABLE IF NOT EXISTS public.employee_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  employee_role TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'UMUM',
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  regional TEXT NOT NULL DEFAULT 'PUSAT',
  leave_type TEXT NOT NULL DEFAULT 'Cuti Tahunan',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  pic_pengganti TEXT,
  attachment_url TEXT,
  target_manager_role TEXT,
  approval_status TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  manager_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  manager_approved_name TEXT,
  manager_approved_at TIMESTAMPTZ,
  regional_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  regional_approved_name TEXT,
  regional_approved_at TIMESTAMPTZ,
  hrd_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  hrd_approved_name TEXT,
  hrd_approved_at TIMESTAMPTZ,
  revision_notes TEXT,
  rejected_by_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.employee_leave_requests
  ADD COLUMN IF NOT EXISTS request_number TEXT,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS employee_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS employee_role TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS division TEXT NOT NULL DEFAULT 'UMUM',
  ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT 'Pusat',
  ADD COLUMN IF NOT EXISTS regional TEXT NOT NULL DEFAULT 'PUSAT',
  ADD COLUMN IF NOT EXISTS leave_type TEXT NOT NULL DEFAULT 'Cuti Tahunan',
  ADD COLUMN IF NOT EXISTS start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS total_days INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pic_pengganti TEXT,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS target_manager_role TEXT,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'PENDING_MANAGER',
  ADD COLUMN IF NOT EXISTS manager_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS manager_approved_name TEXT,
  ADD COLUMN IF NOT EXISTS manager_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS regional_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS regional_approved_name TEXT,
  ADD COLUMN IF NOT EXISTS regional_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hrd_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hrd_approved_name TEXT,
  ADD COLUMN IF NOT EXISTS hrd_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revision_notes TEXT,
  ADD COLUMN IF NOT EXISTS rejected_by_role TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_emp_leave_req_user ON public.employee_leave_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emp_leave_req_status ON public.employee_leave_requests (approval_status);
CREATE INDEX IF NOT EXISTS idx_emp_leave_req_mgr ON public.employee_leave_requests (target_manager_role, approval_status);
CREATE INDEX IF NOT EXISTS idx_emp_leave_req_reg ON public.employee_leave_requests (regional, approval_status);

-- Pastikan sales_approval_logs juga memiliki kolom document_type
ALTER TABLE public.sales_approval_logs
  ADD COLUMN IF NOT EXISTS document_type TEXT;

-- RLS Policies
ALTER TABLE public.employee_leave_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_leave_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='employee_leave_quotas' AND policyname='elq_auth_all') THEN
    CREATE POLICY elq_auth_all ON public.employee_leave_quotas FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='employee_leave_requests' AND policyname='elr_auth_all') THEN
    CREATE POLICY elr_auth_all ON public.employee_leave_requests FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
