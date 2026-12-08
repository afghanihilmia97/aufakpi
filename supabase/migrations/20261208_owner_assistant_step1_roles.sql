-- ============================================================================
-- LANGKAH 1 (JALANKAN PERTAMA & TERPISAH DI SUPABASE SQL EDITOR)
-- Tambah nilai enum 'OWNER' dan 'SEKRETARIS_OWNER' pada user_role
-- ============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'OWNER';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'SEKRETARIS_OWNER';
