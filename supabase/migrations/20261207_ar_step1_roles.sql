-- ============================================================================
-- LANGKAH 1 (JALANKAN TERPISAH PERTAMA KALI DI SUPABASE SQL EDITOR)
-- Menambahkan enum role MANAGER_AR dan STAFF_AR pada user_role
-- Harus dijalankan dalam transaksi terpisah sebelum tabel/policy yang memakainya
-- ============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'MANAGER_AR';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'STAFF_AR';
