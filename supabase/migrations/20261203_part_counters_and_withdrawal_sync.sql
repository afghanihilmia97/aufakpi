-- ============================================================================
-- Migration: Pergantian Part Counter Awal/Akhir/Lifetime + FK Safety Tarik Mesin
-- Idempotent (aman dijalankan ulang di Supabase SQL Editor)
-- ============================================================================

-- 1. Tambahkan kolom counter_awal, counter_akhir, lifetime_part pada tech_part_replacements
ALTER TABLE public.tech_part_replacements
  ADD COLUMN IF NOT EXISTS counter_awal BIGINT;

ALTER TABLE public.tech_part_replacements
  ADD COLUMN IF NOT EXISTS counter_akhir BIGINT;

ALTER TABLE public.tech_part_replacements
  ADD COLUMN IF NOT EXISTS lifetime_part BIGINT;

-- Backfill idempotent lifetime_part untuk baris lama jika counter_awal & counter_akhir sudah terisi
UPDATE public.tech_part_replacements
SET lifetime_part = counter_akhir - counter_awal
WHERE counter_awal IS NOT NULL
  AND counter_akhir IS NOT NULL
  AND counter_akhir >= counter_awal
  AND lifetime_part IS NULL;

-- 2. Pastikan seluruh Foreign Key yang mengarah ke public.tech_rental_machines
--    menggunakan ON DELETE SET NULL agar penghapusan unit saat Tarik Mesin aman
--    dan histori layanan (Service Call, Laporan Service, Laporan PM, Pergantian Part) tetap terjaga.
DO $$
DECLARE
  rec RECORD;
  col_list TEXT;
BEGIN
  FOR rec IN
    SELECT
      c.conname,
      c.conrelid,
      n.nspname AS table_schema,
      t.relname AS table_name,
      c.conkey,
      c.confdeltype
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.tech_rental_machines'::regclass
      AND c.confdeltype <> 'n' -- bukan SET NULL
  LOOP
    SELECT string_agg(quote_ident(a.attname), ', ')
    INTO col_list
    FROM unnest(rec.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = rec.conrelid AND a.attnum = k.attnum;

    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT IF EXISTS %I',
      rec.table_schema, rec.table_name, rec.conname
    );
    EXECUTE format(
      'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES public.tech_rental_machines(id) ON DELETE SET NULL',
      rec.table_schema, rec.table_name, rec.conname, col_list
    );
  END LOOP;
END $$;
