-- ============================================================================
-- SALES & MARKETING MONITORING SYSTEM - DATABASE SCHEMA (PostgreSQL / Supabase)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enum untuk Role Pengguna
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('ADMIN', 'MANAGER', 'SALES');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Enum untuk Kategori Transaksi
DO $$ BEGIN
  CREATE TYPE transaction_category AS ENUM (
    'JUAL_BARU',
    'JUAL_REKONDISI',
    'EX_KANTOR',
    'SEWA_BW',
    'SEWA_COLOUR',
    'JUAL_HIGHSPEED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 1. Tabel Users (terhubung dengan auth.users Supabase)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username VARCHAR(64) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  role user_role NOT NULL DEFAULT 'SALES',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Regional
CREATE TABLE IF NOT EXISTS public.regional (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(80) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Marketing
CREATE TABLE IF NOT EXISTS public.marketing (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160),
  phone VARCHAR(30),
  regional_id INT REFERENCES public.regional(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Sales (19 Sales Master Data)
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_code VARCHAR(20) UNIQUE NOT NULL,
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  username VARCHAR(64) UNIQUE NOT NULL,
  regional_id INT NOT NULL REFERENCES public.regional(id) ON DELETE RESTRICT,
  marketing_id UUID REFERENCES public.marketing(id) ON DELETE SET NULL,
  default_monthly_target NUMERIC(12, 2) NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel Monthly Targets (Target Bulanan per Sales)
CREATE TABLE IF NOT EXISTS public.monthly_targets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  year INT NOT NULL CHECK (year >= 2020 AND year <= 2100),
  month INT NOT NULL CHECK (month >= 1 AND month <= 12),
  target_call_prospek INT NOT NULL DEFAULT 0 CHECK (target_call_prospek >= 0),
  target_unit NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (target_unit >= 0),
  target_point NUMERIC(12, 2) NOT NULL DEFAULT 100 CHECK (target_point >= 0),
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sales_id, year, month)
);

-- 6. Tabel Point Settings (Konfigurasi Rumus & Bobot Penilaian oleh Admin)
CREATE TABLE IF NOT EXISTS public.point_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  setting_key VARCHAR(64) UNIQUE NOT NULL,
  label VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL, -- 'CALL', 'PENJUALAN', 'SEWA', 'PRODUK', 'BOBOT_RANKING'
  point_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  weight_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  description TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Tabel Daily Activities (Aktivitas Telepon Harian Sales)
CREATE TABLE IF NOT EXISTS public.daily_activities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  call_prospek INT NOT NULL DEFAULT 0 CHECK (call_prospek >= 0),
  call_non_prospek INT NOT NULL DEFAULT 0 CHECK (call_non_prospek >= 0),
  notes TEXT,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Validasi anti input ganda per Sales per Tanggal
  UNIQUE (sales_id, activity_date)
);

-- 8. Tabel Sales Transactions (Transaksi Penjualan, Sewa, & Highspeed)
CREATE TABLE IF NOT EXISTS public.sales_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  activity_id UUID REFERENCES public.daily_activities(id) ON DELETE CASCADE,
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  transaction_date DATE NOT NULL,
  category transaction_category NOT NULL,
  unit_count INT NOT NULL DEFAULT 1 CHECK (unit_count > 0),
  notes TEXT,
  proof_url TEXT,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Tabel Audit Logs (Riwayat Perubahan Data & Keamanan)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role user_role NOT NULL,
  action VARCHAR(40) NOT NULL, -- 'CREATE', 'UPDATE', 'DELETE', 'EXPORT', 'LOGIN', 'SETTINGS_CHANGE'
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(80),
  old_data JSONB,
  new_data JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes untuk performa query dashboard, filter, dan laporan
CREATE INDEX IF NOT EXISTS idx_sales_regional ON public.sales(regional_id);
CREATE INDEX IF NOT EXISTS idx_sales_marketing ON public.sales(marketing_id);
CREATE INDEX IF NOT EXISTS idx_daily_activities_date ON public.daily_activities(activity_date);
CREATE INDEX IF NOT EXISTS idx_daily_activities_sales_date ON public.daily_activities(sales_id, activity_date);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON public.sales_transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_sales_date ON public.sales_transactions(sales_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON public.sales_transactions(category);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Trigger otomatis updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_marketing_updated_at BEFORE UPDATE ON public.marketing FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_sales_updated_at BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_monthly_targets_updated_at BEFORE UPDATE ON public.monthly_targets FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_daily_activities_updated_at BEFORE UPDATE ON public.daily_activities FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.sales_transactions FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
