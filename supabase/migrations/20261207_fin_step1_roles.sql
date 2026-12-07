-- ============================================================================
-- LANGKAH 1 (JALANKAN TERPISAH PERTAMA KALI DI SUPABASE SQL EDITOR)
-- Menambahkan 4 enum role baru: MANAGER_FINANCE, STAFF_FINANCE, ADMINISTRASI, TAX
-- ============================================================================

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'MANAGER_FINANCE';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'STAFF_FINANCE';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'ADMINISTRASI';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'TAX';
