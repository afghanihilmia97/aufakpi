-- ============================================================================
-- Migrasi Idempotent: Tambah 2 Role Login Khusus Regional 1 & Regional 2
-- ============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'REGIONAL_1';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'REGIONAL_2';
