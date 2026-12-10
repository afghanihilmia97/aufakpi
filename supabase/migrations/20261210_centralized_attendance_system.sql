-- ============================================================================
-- CENTRALIZED DAILY ATTENDANCE SYSTEM (SELFIE + GPS + WIB SERVER TIME)
-- Tabel utama: public.employee_attendances
-- Storage bucket: attendance-photos (public read for HRD thumbnails)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employee_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.hrd_employees(id) ON DELETE SET NULL,
  employee_name TEXT NOT NULL,
  employee_role TEXT,
  division TEXT,
  branch_name TEXT NOT NULL DEFAULT 'Pusat',
  attendance_date DATE NOT NULL,
  work_mode TEXT NOT NULL DEFAULT 'KANTOR',
  check_in TEXT,
  check_in_at TIMESTAMPTZ,
  check_in_photo_url TEXT,
  check_in_lat DOUBLE PRECISION,
  check_in_lng DOUBLE PRECISION,
  check_out TEXT,
  check_out_at TIMESTAMPTZ,
  check_out_photo_url TEXT,
  check_out_lat DOUBLE PRECISION,
  check_out_lng DOUBLE PRECISION,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  early_leave_minutes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'HADIR',
  source TEXT NOT NULL DEFAULT 'SELFIE_APP',
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pastikan semua kolom tersedia jika tabel sudah ada sebelumnya
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES public.hrd_employees(id) ON DELETE SET NULL;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS employee_name TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS employee_role TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS division TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT 'Pusat';
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS attendance_date DATE;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS work_mode TEXT NOT NULL DEFAULT 'KANTOR';
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_in TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_in_at TIMESTAMPTZ;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_in_photo_url TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_in_lat DOUBLE PRECISION;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_in_lng DOUBLE PRECISION;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_out TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_out_at TIMESTAMPTZ;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_out_photo_url TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_out_lat DOUBLE PRECISION;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS check_out_lng DOUBLE PRECISION;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS late_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS early_leave_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'HADIR';
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'SELFIE_APP';
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.employee_attendances ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_emp_att_user_date
  ON public.employee_attendances (user_id, attendance_date)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_emp_att_date
  ON public.employee_attendances (attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_emp_att_branch
  ON public.employee_attendances (branch_name);

CREATE INDEX IF NOT EXISTS idx_emp_att_status
  ON public.employee_attendances (status);

ALTER TABLE public.employee_attendances ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'employee_attendances' AND policyname = 'emp_att_select_own_or_hrd'
  ) THEN
    CREATE POLICY emp_att_select_own_or_hrd ON public.employee_attendances
      FOR SELECT TO authenticated
      USING (
        user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'employee_attendances' AND policyname = 'emp_att_insert_own_or_hrd'
  ) THEN
    CREATE POLICY emp_att_insert_own_or_hrd ON public.employee_attendances
      FOR INSERT TO authenticated
      WITH CHECK (
        user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'employee_attendances' AND policyname = 'emp_att_update_own_or_hrd'
  ) THEN
    CREATE POLICY emp_att_update_own_or_hrd ON public.employee_attendances
      FOR UPDATE TO authenticated
      USING (
        user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'HRD')
        )
      );
  END IF;
END $$;

-- Buat bucket public 'attendance-photos' jika belum ada
INSERT INTO storage.buckets (id, name, public)
VALUES ('attendance-photos', 'attendance-photos', true)
ON CONFLICT (id) DO NOTHING;
