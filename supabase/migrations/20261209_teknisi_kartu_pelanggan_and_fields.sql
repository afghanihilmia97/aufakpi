-- ============================================================================
-- Migrasi Idempotent:
-- 1. tech_service_calls: tambah kolom pembayaran_service & keterangan
-- 2. tech_rental_machines: tambah kolom keterangan & no_bukti
-- 3. tech_customer_card_entries: buat / lengkapi kolom tabel Data Kartu Pelanggan
-- ============================================================================

ALTER TABLE public.tech_service_calls
  ADD COLUMN IF NOT EXISTS pembayaran_service TEXT,
  ADD COLUMN IF NOT EXISTS keterangan TEXT;

ALTER TABLE public.tech_rental_machines
  ADD COLUMN IF NOT EXISTS keterangan TEXT,
  ADD COLUMN IF NOT EXISTS no_bukti TEXT;

CREATE TABLE IF NOT EXISTS public.tech_customer_card_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_machine_id UUID REFERENCES public.tech_rental_machines(id) ON DELETE CASCADE,
  sn TEXT NOT NULL DEFAULT '',
  client_pt TEXT,
  branch_name TEXT NOT NULL DEFAULT '',
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  time_in TEXT,
  time_out TEXT,
  kerusakan TEXT,
  perbaikan TEXT,
  suku_cadang TEXT,
  status TEXT NOT NULL DEFAULT 'PM',
  counter_1 INTEGER,
  counter_2 INTEGER,
  technician_name TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pastikan semua kolom tersedia meskipun tabel tech_customer_card_entries sudah pernah dibuat sebelumnya
ALTER TABLE public.tech_customer_card_entries
  ADD COLUMN IF NOT EXISTS rental_machine_id UUID REFERENCES public.tech_rental_machines(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sn TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS client_pt TEXT,
  ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS time_in TEXT,
  ADD COLUMN IF NOT EXISTS time_out TEXT,
  ADD COLUMN IF NOT EXISTS kerusakan TEXT,
  ADD COLUMN IF NOT EXISTS perbaikan TEXT,
  ADD COLUMN IF NOT EXISTS suku_cadang TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PM',
  ADD COLUMN IF NOT EXISTS counter_1 INTEGER,
  ADD COLUMN IF NOT EXISTS counter_2 INTEGER,
  ADD COLUMN IF NOT EXISTS technician_name TEXT,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_tech_card_entries_machine
  ON public.tech_customer_card_entries (rental_machine_id, entry_date DESC);

CREATE INDEX IF NOT EXISTS idx_tech_card_entries_sn
  ON public.tech_customer_card_entries (sn, entry_date DESC);

CREATE INDEX IF NOT EXISTS idx_tech_card_entries_branch
  ON public.tech_customer_card_entries (branch_name);

ALTER TABLE public.tech_customer_card_entries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_customer_card_entries' AND policyname = 'tech_card_entries_all_roles'
  ) THEN
    CREATE POLICY tech_card_entries_all_roles ON public.tech_customer_card_entries
      FOR ALL TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid()
            AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI', 'TEKNISI')
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid()
            AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI', 'TEKNISI')
        )
      );
  END IF;
END $$;
