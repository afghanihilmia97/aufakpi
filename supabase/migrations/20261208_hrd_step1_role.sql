-- ============================================================================
-- LANGKAH 1 (JALANKAN PERTAMA & TERPISAH DI SUPABASE SQL EDITOR)
-- Tambah nilai enum 'HRD' pada user_role
-- ============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'HRD';
