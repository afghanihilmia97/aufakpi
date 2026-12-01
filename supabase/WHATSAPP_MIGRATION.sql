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
