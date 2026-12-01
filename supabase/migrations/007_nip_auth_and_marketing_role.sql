-- ============================================================================
-- MIGRATION 007: LOGIN BERBASIS NIP + PASSWORD & ROLE MARKETING
-- ============================================================================
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'MARKETING';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS nip VARCHAR(40) UNIQUE;

ALTER TABLE public.marketing
  ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_users_nip ON public.users(nip);
