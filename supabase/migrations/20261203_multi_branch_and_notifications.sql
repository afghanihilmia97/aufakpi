-- ============================================================================
-- Migration: Multi-Cabang Wilayah KEPALA_TEKNISI + Service Call Notifications
-- Idempotent (aman dijalankan ulang di Supabase SQL Editor)
-- ============================================================================

-- 1. Tabel relasi Multi-Cabang: public.tech_user_branches
CREATE TABLE IF NOT EXISTS public.tech_user_branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.tech_branches(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_tech_user_branches_user_branch UNIQUE (user_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_tech_user_branches_user_id
  ON public.tech_user_branches (user_id);

CREATE INDEX IF NOT EXISTS idx_tech_user_branches_branch_id
  ON public.tech_user_branches (branch_id);

ALTER TABLE public.tech_user_branches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tech_user_branches_select_self_or_manager" ON public.tech_user_branches;
CREATE POLICY "tech_user_branches_select_self_or_manager"
  ON public.tech_user_branches
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role IN ('ADMIN', 'MANAGER_TEKNISI')
        AND u.is_active = true
    )
  );

DROP POLICY IF EXISTS "tech_user_branches_manage_admin_manager" ON public.tech_user_branches;
CREATE POLICY "tech_user_branches_manage_admin_manager"
  ON public.tech_user_branches
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role IN ('ADMIN', 'MANAGER_TEKNISI')
        AND u.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role IN ('ADMIN', 'MANAGER_TEKNISI')
        AND u.is_active = true
    )
  );

-- Backfill idempotent: pindahkan cabang utama lama dari tech_technicians ke tech_user_branches
INSERT INTO public.tech_user_branches (user_id, branch_id)
SELECT DISTINCT t.user_id, t.branch_id
FROM public.tech_technicians t
INNER JOIN public.users u ON u.id = t.user_id
INNER JOIN public.tech_branches b ON b.id = t.branch_id
WHERE t.user_id IS NOT NULL
  AND t.branch_id IS NOT NULL
ON CONFLICT (user_id, branch_id) DO NOTHING;

-- 2. Tabel Notifikasi Real-Time: public.user_notifications
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'SERVICE_CALL',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  reference_id UUID,
  link_url TEXT DEFAULT '/teknisi/service-call',
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_read_created
  ON public.user_notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notifications_select_own" ON public.user_notifications;
CREATE POLICY "user_notifications_select_own"
  ON public.user_notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_notifications_update_own" ON public.user_notifications;
CREATE POLICY "user_notifications_update_own"
  ON public.user_notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Tambahkan public.user_notifications ke publication supabase_realtime secara idempotent
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'user_notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
    END IF;
  END IF;
END $$;

-- 3. Kolom penugasan & notifikasi pada public.tech_service_calls
ALTER TABLE public.tech_service_calls
  ADD COLUMN IF NOT EXISTS assigned_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.tech_service_calls
  ADD COLUMN IF NOT EXISTS notify_assigned_user BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_tech_service_calls_assigned_user_id
  ON public.tech_service_calls (assigned_user_id);
