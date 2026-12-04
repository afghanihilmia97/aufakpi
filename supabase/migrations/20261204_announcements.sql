-- ============================================================================
-- Migration: Tabel Pengumuman / Info Broadcast (public.announcements)
-- Idempotent (aman dijalankan ulang di Supabase SQL Editor)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'INFO' CHECK (category IN ('INFO', 'WARNING', 'URGENT')),
  target_roles TEXT[] NOT NULL DEFAULT ARRAY['SALES', 'MARKETING', 'MANAGER_SALES'],
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcements_active_created
  ON public.announcements (is_active, created_at DESC);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_select_active_authenticated" ON public.announcements;
CREATE POLICY "announcements_select_active_authenticated"
  ON public.announcements
  FOR SELECT
  TO authenticated
  USING (is_active = true);
