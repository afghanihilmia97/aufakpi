-- ============================================================================
-- LANGKAH 2 (JALANKAN SETELAH LANGKAH 1 SELESAI)
-- 8 Tabel Modul Personal Asisten Owner (/owner-assistant), Index, RLS, & Seed
-- ============================================================================

-- 1. Agenda Owner
CREATE TABLE IF NOT EXISTS public.owner_agendas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal DATE NOT NULL,
  jam TEXT,
  agenda TEXT NOT NULL,
  lokasi TEXT,
  peserta TEXT,
  persiapan TEXT,
  status TEXT NOT NULL DEFAULT 'Belum Dikerjakan'
    CHECK (status IN ('Belum Dikerjakan', 'Sedang Dikerjakan', 'Menunggu', 'Selesai', 'Ditunda')),
  catatan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_agendas_tanggal ON public.owner_agendas (tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_owner_agendas_status ON public.owner_agendas (status);

-- 2. Instruksi Owner
CREATE TABLE IF NOT EXISTS public.owner_instructions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal DATE NOT NULL,
  instruksi TEXT NOT NULL,
  pic TEXT,
  pic_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  deadline DATE,
  prioritas TEXT NOT NULL DEFAULT 'Tinggi'
    CHECK (prioritas IN ('Tinggi', 'Sedang', 'Rendah')),
  status TEXT NOT NULL DEFAULT 'Belum Dikerjakan'
    CHECK (status IN ('Belum Dikerjakan', 'Sedang Dikerjakan', 'Menunggu', 'Selesai', 'Ditunda')),
  update_terakhir DATE DEFAULT CURRENT_DATE,
  catatan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_instructions_deadline ON public.owner_instructions (deadline ASC);
CREATE INDEX IF NOT EXISTS idx_owner_instructions_status ON public.owner_instructions (status);
CREATE INDEX IF NOT EXISTS idx_owner_instructions_prioritas ON public.owner_instructions (prioritas);

-- 3. Follow-up Tugas
CREATE TABLE IF NOT EXISTS public.owner_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tugas TEXT NOT NULL,
  pic TEXT,
  pic_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  deadline DATE,
  followup_terakhir DATE DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Sedang Dikerjakan'
    CHECK (status IN ('Belum Dikerjakan', 'Sedang Dikerjakan', 'Menunggu', 'Selesai', 'Ditunda')),
  progres INTEGER NOT NULL DEFAULT 0 CHECK (progres BETWEEN 0 AND 100),
  tindak_lanjut TEXT,
  catatan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_followups_deadline ON public.owner_followups (deadline ASC);
CREATE INDEX IF NOT EXISTS idx_owner_followups_status ON public.owner_followups (status);

-- 4. Komunikasi Penting
CREATE TABLE IF NOT EXISTS public.owner_communications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal DATE NOT NULL,
  nama TEXT NOT NULL,
  perusahaan TEXT,
  keperluan TEXT NOT NULL,
  prioritas TEXT NOT NULL DEFAULT 'Sedang'
    CHECK (prioritas IN ('Tinggi', 'Sedang', 'Rendah')),
  tindakan TEXT,
  status TEXT NOT NULL DEFAULT 'Menunggu'
    CHECK (status IN ('Belum Dikerjakan', 'Sedang Dikerjakan', 'Menunggu', 'Selesai', 'Ditunda')),
  catatan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_communications_tanggal ON public.owner_communications (tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_owner_communications_status ON public.owner_communications (status);

-- 5. Kontak Penting
CREATE TABLE IF NOT EXISTS public.owner_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  jabatan TEXT,
  perusahaan TEXT,
  nomor_hp TEXT,
  email TEXT,
  kategori TEXT,
  prioritas TEXT NOT NULL DEFAULT 'Tinggi'
    CHECK (prioritas IN ('Tinggi', 'Sedang', 'Rendah')),
  catatan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_contacts_kategori ON public.owner_contacts (kategori);
CREATE INDEX IF NOT EXISTS idx_owner_contacts_prioritas ON public.owner_contacts (prioritas);

-- 6. Dokumen & Arsip
CREATE TABLE IF NOT EXISTS public.owner_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama_dokumen TEXT NOT NULL,
  kategori TEXT,
  tanggal DATE,
  lokasi_file TEXT,
  status TEXT NOT NULL DEFAULT 'Sedang Dikerjakan'
    CHECK (status IN ('Belum Dikerjakan', 'Sedang Dikerjakan', 'Menunggu', 'Selesai', 'Ditunda')),
  keterangan TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_documents_kategori ON public.owner_documents (kategori);
CREATE INDEX IF NOT EXISTS idx_owner_documents_status ON public.owner_documents (status);

-- 7. Laporan Harian & Mingguan
CREATE TABLE IF NOT EXISTS public.owner_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jenis TEXT NOT NULL CHECK (jenis IN ('Harian', 'Mingguan')),
  tanggal DATE,
  periode TEXT,
  isi JSONB NOT NULL DEFAULT '{}'::jsonb,
  ringkasan_wa TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_reports_jenis_tanggal ON public.owner_reports (jenis, tanggal DESC);

-- 8. Checklist Rutin
CREATE TABLE IF NOT EXISTS public.owner_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  waktu TEXT NOT NULL,
  aktivitas TEXT NOT NULL,
  frekuensi TEXT NOT NULL CHECK (frekuensi IN ('Harian', 'Setiap meeting', 'Mingguan', 'Bulanan')),
  status TEXT NOT NULL DEFAULT 'Belum' CHECK (status IN ('Belum', 'Sedang Dikerjakan', 'Selesai')),
  catatan TEXT,
  urutan INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_owner_checklists_urutan ON public.owner_checklists (urutan ASC);

-- Aktifkan RLS pada semua 8 tabel (hanya ADMIN, OWNER, SEKRETARIS_OWNER)
ALTER TABLE public.owner_agendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_instructions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_communications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_checklists ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'owner_agendas',
    'owner_instructions',
    'owner_followups',
    'owner_communications',
    'owner_contacts',
    'owner_documents',
    'owner_reports',
    'owner_checklists'
  ]
  LOOP
    pol := tbl || '_owner_assistant_all';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
         USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN (''ADMIN'', ''OWNER'', ''SEKRETARIS_OWNER'')))
         WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text IN (''ADMIN'', ''OWNER'', ''SEKRETARIS_OWNER'')))',
        pol, tbl
      );
    END IF;
  END LOOP;
END $$;

-- Seed awal idempotent 10 aktivitas rutin pada owner_checklists
INSERT INTO public.owner_checklists (waktu, aktivitas, frekuensi, status, urutan)
SELECT v.waktu, v.aktivitas, v.frekuensi, 'Belum', v.urutan
FROM (
  VALUES
    ('Pagi', 'Cek jadwal Owner', 'Harian', 1),
    ('Pagi', 'Cek pesan dan informasi penting', 'Harian', 2),
    ('Pagi', 'Cek deadline dan tugas prioritas', 'Harian', 3),
    ('Sebelum Meeting', 'Siapkan agenda, peserta dan materi', 'Setiap meeting', 4),
    ('Setelah Meeting', 'Catat keputusan dan tugas', 'Setiap meeting', 5),
    ('Siang', 'Follow-up instruksi Owner', 'Harian', 6),
    ('Sore', 'Update progres dan tugas belum selesai', 'Harian', 7),
    ('Sore', 'Siapkan agenda Owner untuk besok', 'Harian', 8),
    ('Akhir Minggu', 'Rekap tugas dan deadline minggu depan', 'Mingguan', 9),
    ('Akhir Bulan', 'Rapikan arsip dan agenda bulan berikutnya', 'Bulanan', 10)
) AS v(waktu, aktivitas, frekuensi, urutan)
WHERE NOT EXISTS (
  SELECT 1 FROM public.owner_checklists c
  WHERE c.waktu = v.waktu AND c.aktivitas = v.aktivitas
);
