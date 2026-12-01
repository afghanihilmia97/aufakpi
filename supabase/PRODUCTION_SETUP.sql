-- ============================================================================
-- PRODUCTION SETUP SQL — SALES & MARKETING MONITORING SYSTEM
-- Jalankan SEKALI di Supabase SQL Editor (100% Bersih, Tanpa Data Dummy)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. ENUM TYPES (Semua role langsung lengkap agar 1x Run pasti sukses)
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('ADMIN', 'MANAGER_SALES', 'MANAGER_MARKETING', 'MARKETING', 'SALES');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE transaction_category AS ENUM ('JUAL_BARU', 'JUAL_REKONDISI', 'EX_KANTOR', 'SEWA_BW', 'SEWA_COLOUR', 'JUAL_HIGHSPEED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_minat AS ENUM ('Beli', 'Sewa');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_prospektif AS ENUM ('Prospek', 'Non Prospek');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_kualifikasi AS ENUM ('COLD', 'WARM', 'HOT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE pipeline_nurturing AS ENUM ('Edukasi', 'Kirim Penawaran', 'Penawaran Final', 'Follow Up', 'Closing');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. TABLES
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nip VARCHAR(40) UNIQUE NOT NULL,
  username VARCHAR(64) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  role user_role NOT NULL DEFAULT 'SALES',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.regional (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(80) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.marketing (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code VARCHAR(20) UNIQUE NOT NULL,
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160),
  phone VARCHAR(30),
  regional_id INT REFERENCES public.regional(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_code VARCHAR(20) UNIQUE NOT NULL,
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  username VARCHAR(64) UNIQUE NOT NULL,
  regional_id INT NOT NULL REFERENCES public.regional(id) ON DELETE RESTRICT,
  marketing_id UUID REFERENCES public.marketing(id) ON DELETE SET NULL,
  default_monthly_target NUMERIC(12, 2) NOT NULL DEFAULT 150,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.monthly_targets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  year INT NOT NULL CHECK (year >= 2020 AND year <= 2100),
  month INT NOT NULL CHECK (month >= 1 AND month <= 12),
  target_call_prospek INT NOT NULL DEFAULT 0 CHECK (target_call_prospek >= 0),
  target_unit NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (target_unit >= 0),
  target_point NUMERIC(12, 2) NOT NULL DEFAULT 150 CHECK (target_point >= 0),
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sales_id, year, month)
);

CREATE TABLE IF NOT EXISTS public.point_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  setting_key VARCHAR(64) UNIQUE NOT NULL,
  label VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL,
  point_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  weight_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  description TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lead_sources (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(120) UNIQUE NOT NULL,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sales_pipeline (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  tanggal_masuk DATE NOT NULL,
  waktu TIME NOT NULL,
  nama VARCHAR(160) NOT NULL,
  instansi VARCHAR(160) NOT NULL DEFAULT 'Pribadi',
  no_wha VARCHAR(40) NOT NULL,
  sumber_lead VARCHAR(120) NOT NULL DEFAULT 'Fotocopy Semarang',
  minat pipeline_minat NOT NULL DEFAULT 'Beli',
  prospektif pipeline_prospektif NOT NULL DEFAULT 'Prospek',
  kualifikasi pipeline_kualifikasi NOT NULL DEFAULT 'COLD',
  nurturing pipeline_nurturing NOT NULL DEFAULT 'Edukasi',
  pain_poin TEXT NOT NULL DEFAULT '',
  closing_category transaction_category,
  closing_unit INT NOT NULL DEFAULT 0 CHECK (closing_unit >= 0),
  proof_url TEXT,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  UNIQUE (sales_id, activity_date)
);

CREATE TABLE IF NOT EXISTS public.sales_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  activity_id UUID REFERENCES public.daily_activities(id) ON DELETE CASCADE,
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  transaction_date DATE NOT NULL,
  category transaction_category NOT NULL,
  unit_count INT NOT NULL DEFAULT 1 CHECK (unit_count > 0),
  customer_name VARCHAR(150),
  instansi VARCHAR(180),
  machine_type VARCHAR(150),
  pipeline_id UUID REFERENCES public.sales_pipeline(id) ON DELETE SET NULL,
  notes TEXT,
  proof_url TEXT,
  is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.marketing_calculations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  year INT NOT NULL CHECK (year >= 2020 AND year <= 2100),
  month INT NOT NULL CHECK (month >= 1 AND month <= 12),
  marketing_id UUID REFERENCES public.marketing(id) ON DELETE SET NULL,
  marketing_name VARCHAR(120) NOT NULL,
  regional_id INT NOT NULL DEFAULT 1,
  sales_names_note TEXT DEFAULT '',
  sales_count INT NOT NULL DEFAULT 1 CHECK (sales_count >= 0),
  call_prospek INT NOT NULL DEFAULT 0 CHECK (call_prospek >= 0),
  avg_call_per_sales NUMERIC(10,2) GENERATED ALWAYS AS (
    CASE WHEN sales_count > 0 THEN ROUND(call_prospek::numeric / sales_count, 2) ELSE 0 END
  ) STORED,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role user_role NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(80),
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. INDEXES & UPDATED_AT TRIGGERS
CREATE INDEX IF NOT EXISTS idx_users_nip ON public.users(nip);
CREATE INDEX IF NOT EXISTS idx_sales_regional ON public.sales(regional_id);
CREATE INDEX IF NOT EXISTS idx_sales_marketing ON public.sales(marketing_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_sales_date ON public.sales_pipeline(sales_id, tanggal_masuk DESC);
CREATE INDEX IF NOT EXISTS idx_activities_sales_date ON public.daily_activities(sales_id, activity_date);
CREATE INDEX IF NOT EXISTS idx_transactions_sales_date ON public.sales_transactions(sales_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_mkt_calc_period ON public.marketing_calculations(year, month);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_upd ON public.users;
CREATE TRIGGER trg_users_upd BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_marketing_upd ON public.marketing;
CREATE TRIGGER trg_marketing_upd BEFORE UPDATE ON public.marketing FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_sales_upd ON public.sales;
CREATE TRIGGER trg_sales_upd BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_pipeline_upd ON public.sales_pipeline;
CREATE TRIGGER trg_pipeline_upd BEFORE UPDATE ON public.sales_pipeline FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_targets_upd ON public.monthly_targets;
CREATE TRIGGER trg_targets_upd BEFORE UPDATE ON public.monthly_targets FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_mkt_calc_upd ON public.marketing_calculations;
CREATE TRIGGER trg_mkt_calc_upd BEFORE UPDATE ON public.marketing_calculations FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 4. RLS HELPER FUNCTIONS & POLICIES
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS user_role AS $$
  SELECT role FROM public.users WHERE id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.get_my_sales_id()
RETURNS UUID AS $$
  SELECT id FROM public.sales WHERE user_id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.get_my_marketing_id()
RETURNS UUID AS $$
  SELECT id FROM public.marketing WHERE user_id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- USERS
CREATE POLICY "users_admin_all" ON public.users FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "users_self_read" ON public.users FOR SELECT USING (id = auth.uid());

-- REGIONAL
CREATE POLICY "regional_read_all" ON public.regional FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "regional_admin_write" ON public.regional FOR ALL USING (public.get_my_role() = 'ADMIN');

-- MARKETING
CREATE POLICY "marketing_read_all" ON public.marketing FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "marketing_admin_mgr_write" ON public.marketing FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING'));

-- SALES
CREATE POLICY "sales_admin_mgr_sales_all" ON public.sales FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
CREATE POLICY "sales_mgr_mkt_read" ON public.sales FOR SELECT USING (public.get_my_role() = 'MANAGER_MARKETING');
CREATE POLICY "sales_mkt_team_read" ON public.sales FOR SELECT USING (public.get_my_role() = 'MARKETING' AND marketing_id = public.get_my_marketing_id());
CREATE POLICY "sales_self_read" ON public.sales FOR SELECT USING (user_id = auth.uid());

-- TARGETS & POINT SETTINGS
CREATE POLICY "targets_admin_mgr_sales" ON public.monthly_targets FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
CREATE POLICY "targets_read_others" ON public.monthly_targets FOR SELECT USING (public.get_my_role() IN ('MANAGER_MARKETING', 'MARKETING') OR sales_id = public.get_my_sales_id());

CREATE POLICY "points_read_all" ON public.point_settings FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "points_admin_mgr_sales_write" ON public.point_settings FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));

-- LEAD SOURCES (Sales & Admin CRUD)
CREATE POLICY "lead_sources_read_all" ON public.lead_sources FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "lead_sources_sales_admin_write" ON public.lead_sources FOR ALL USING (public.get_my_role() IN ('ADMIN', 'SALES'));

-- SALES PIPELINE
CREATE POLICY "pipeline_admin_all" ON public.sales_pipeline FOR ALL USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "pipeline_managers_read" ON public.sales_pipeline FOR SELECT USING (public.get_my_role() IN ('MANAGER_SALES', 'MANAGER_MARKETING'));
CREATE POLICY "pipeline_marketing_team_read" ON public.sales_pipeline FOR SELECT USING (
  public.get_my_role() = 'MARKETING' AND sales_id IN (SELECT id FROM public.sales WHERE marketing_id = public.get_my_marketing_id())
);
CREATE POLICY "pipeline_sales_self" ON public.sales_pipeline FOR ALL USING (sales_id = public.get_my_sales_id()) WITH CHECK (sales_id = public.get_my_sales_id());

-- DAILY ACTIVITIES & TRANSACTIONS
CREATE POLICY "activities_admin_mgr_sales" ON public.daily_activities FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
CREATE POLICY "activities_mgr_mkt_read" ON public.daily_activities FOR SELECT USING (public.get_my_role() IN ('MANAGER_MARKETING', 'MARKETING'));
CREATE POLICY "activities_sales_self" ON public.daily_activities FOR ALL USING (sales_id = public.get_my_sales_id()) WITH CHECK (sales_id = public.get_my_sales_id());

CREATE POLICY "transactions_admin_mgr_sales" ON public.sales_transactions FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_SALES'));
CREATE POLICY "transactions_mgr_mkt_read" ON public.sales_transactions FOR SELECT USING (public.get_my_role() IN ('MANAGER_MARKETING', 'MARKETING'));
CREATE POLICY "transactions_sales_self" ON public.sales_transactions FOR ALL USING (sales_id = public.get_my_sales_id()) WITH CHECK (sales_id = public.get_my_sales_id());

-- MARKETING CALCULATIONS
CREATE POLICY "mkt_calc_read_all" ON public.marketing_calculations FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "mkt_calc_admin_mgr_write" ON public.marketing_calculations FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING'));

-- AUDIT LOGS
CREATE POLICY "audit_admin_read" ON public.audit_logs FOR SELECT USING (public.get_my_role() = 'ADMIN');
CREATE POLICY "audit_auth_insert" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- 5. SUPABASE STORAGE BUCKET UNTUK BUKTI TRANSAKSI
INSERT INTO storage.buckets (id, name, public) VALUES ('transaction-proofs', 'transaction-proofs', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "proofs_auth_upload" ON storage.objects;
CREATE POLICY "proofs_auth_upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'transaction-proofs');
DROP POLICY IF EXISTS "proofs_public_read" ON storage.objects;
CREATE POLICY "proofs_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'transaction-proofs');

-- 6. MASTER AWAL PRODUKSI (TANPA DATA DUMMY)
INSERT INTO public.regional (id, code, name, description) VALUES
  (1, 'REG-1', 'Regional 1', 'Area Operasional Regional 1'),
  (2, 'REG-2', 'Regional 2', 'Area Operasional Regional 2')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.lead_sources (name) VALUES
  ('Fotocopy Semarang'), ('Google Ads'), ('Instagram / FB Ads'), ('Website'), ('Referral'), ('Walk-in / Canvassing')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.point_settings (setting_key, label, category, point_value, weight_percent, description) VALUES
  ('CALL_PROSPEK', 'Call Prospek', 'CALL', 1.0, 15, 'Point per 1 Call Prospek'),
  ('CALL_NON_PROSPEK', 'Call Non Prospek', 'CALL', 0.25, 5, 'Point per 1 Call Non Prospek'),
  ('JUAL_BARU', 'Jual Baru', 'PENJUALAN', 15.0, 25, 'Point per unit Penjualan Mesin Baru'),
  ('JUAL_REKONDISI', 'Jual Rekondisi', 'PENJUALAN', 10.0, 15, 'Point per unit Penjualan Mesin Rekondisi'),
  ('EX_KANTOR', 'Ex Kantor', 'PENJUALAN', 8.0, 10, 'Point per unit Penjualan Ex Kantor'),
  ('SEWA_BW', 'Sewa BW', 'SEWA', 12.0, 10, 'Point per unit Sewa Black & White'),
  ('SEWA_COLOUR', 'Sewa Colour', 'SEWA', 18.0, 10, 'Point per unit Sewa Colour'),
  ('JUAL_HIGHSPEED', 'Jual Highspeed', 'PRODUK', 25.0, 10, 'Point per unit Penjualan Produk Highspeed')
ON CONFLICT (setting_key) DO NOTHING;

-- Safe migration for existing databases: Closing Mesin columns on sales_transactions
ALTER TABLE public.sales_transactions ADD COLUMN IF NOT EXISTS customer_name VARCHAR(150);
ALTER TABLE public.sales_transactions ADD COLUMN IF NOT EXISTS instansi VARCHAR(180);
ALTER TABLE public.sales_transactions ADD COLUMN IF NOT EXISTS machine_type VARCHAR(150);
ALTER TABLE public.sales_transactions ADD COLUMN IF NOT EXISTS pipeline_id UUID REFERENCES public.sales_pipeline(id) ON DELETE SET NULL;


-- ============================================================================
-- WHATSAPP SALES (META CLOUD API OFFICIAL — INBOX LIVE CHAT & AUDIT PIPELINE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.whatsapp_devices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  phone_number_id VARCHAR(80) UNIQUE NOT NULL,
  display_phone VARCHAR(40) NOT NULL,
  label VARCHAR(120),
  provider VARCHAR(40) NOT NULL DEFAULT 'META_CLOUD_API',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  phone_number VARCHAR(40) NOT NULL,
  contact_name VARCHAR(150) NOT NULL,
  interest TEXT,
  lead_status VARCHAR(30) NOT NULL DEFAULT 'Cold',
  non_lead_tag VARCHAR(60),
  custom_label VARCHAR(80),
  needs_reply BOOLEAN NOT NULL DEFAULT TRUE,
  last_message TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(sales_id, phone_number)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contact_id UUID NOT NULL REFERENCES public.whatsapp_contacts(id) ON DELETE CASCADE,
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  wa_message_id VARCHAR(120) UNIQUE,
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('INBOUND', 'OUTBOUND')),
  sender_name VARCHAR(150),
  body TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_contacts_sales_time ON public.whatsapp_contacts(sales_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_wa_messages_contact_time ON public.whatsapp_messages(contact_id, sent_at ASC);

ALTER TABLE public.whatsapp_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wa_devices_read" ON public.whatsapp_devices;
CREATE POLICY "wa_devices_read" ON public.whatsapp_devices FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "wa_devices_write" ON public.whatsapp_devices;
CREATE POLICY "wa_devices_write" ON public.whatsapp_devices FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING'));

DROP POLICY IF EXISTS "wa_contacts_read" ON public.whatsapp_contacts;
CREATE POLICY "wa_contacts_read" ON public.whatsapp_contacts FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "wa_contacts_write" ON public.whatsapp_contacts;
CREATE POLICY "wa_contacts_write" ON public.whatsapp_contacts FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING', 'MARKETING', 'MANAGER_SALES'));

DROP POLICY IF EXISTS "wa_messages_read" ON public.whatsapp_messages;
CREATE POLICY "wa_messages_read" ON public.whatsapp_messages FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "wa_messages_write" ON public.whatsapp_messages;
CREATE POLICY "wa_messages_write" ON public.whatsapp_messages FOR ALL USING (public.get_my_role() IN ('ADMIN', 'MANAGER_MARKETING', 'MARKETING'));

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
