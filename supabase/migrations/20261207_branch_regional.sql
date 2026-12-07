-- ============================================================================
-- Migrasi Idempotent: Pemetaan Regional 1 & 2 pada Tabel Cabang (tech_branches)
-- ============================================================================

-- 1. Tambah kolom regional pada tech_branches
ALTER TABLE public.tech_branches
  ADD COLUMN IF NOT EXISTS regional TEXT NOT NULL DEFAULT 'Regional 1';

CREATE INDEX IF NOT EXISTS idx_tech_branches_regional
  ON public.tech_branches (regional);

-- 2. Pemetaan awal 12 cabang ke Regional 1 & Regional 2 (dapat diubah lewat menu Data Cabang)
UPDATE public.tech_branches
SET regional = 'Regional 1'
WHERE LOWER(TRIM(name)) IN ('jakarta', 'bekasi', 'cikarang', 'tangerang', 'bogor', 'bandung');

UPDATE public.tech_branches
SET regional = 'Regional 2'
WHERE LOWER(TRIM(name)) IN ('cirebon', 'purwakarta', 'purwokerto', 'semarang', 'solo', 'surabaya');
