-- ============================================================================
-- MENU MEDIA SOSIAL (TASK UPLOAD KONTEN INSTAGRAM, FACEBOOK, TIKTOK PER SALES)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sales_social_media (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sales_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  upload_date DATE NOT NULL DEFAULT CURRENT_DATE,
  platform VARCHAR(20) NOT NULL CHECK (platform IN ('INSTAGRAM', 'FACEBOOK', 'TIKTOK')),
  content_type VARCHAR(40) NOT NULL DEFAULT 'REELS',
  title VARCHAR(200) NOT NULL,
  post_url TEXT,
  proof_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_media_sales_date
  ON public.sales_social_media(sales_id, upload_date DESC);

DROP TRIGGER IF EXISTS trg_social_media_upd ON public.sales_social_media;
CREATE TRIGGER trg_social_media_upd
  BEFORE UPDATE ON public.sales_social_media
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.sales_social_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_media_admin_all" ON public.sales_social_media;
CREATE POLICY "social_media_admin_all" ON public.sales_social_media
  FOR ALL USING (public.get_my_role() = 'ADMIN');

DROP POLICY IF EXISTS "social_media_managers_read" ON public.sales_social_media;
CREATE POLICY "social_media_managers_read" ON public.sales_social_media
  FOR SELECT USING (public.get_my_role() IN ('MANAGER_SALES', 'MANAGER_MARKETING'));

DROP POLICY IF EXISTS "social_media_marketing_read" ON public.sales_social_media;
CREATE POLICY "social_media_marketing_read" ON public.sales_social_media
  FOR SELECT USING (
    public.get_my_role() = 'MARKETING'
    AND sales_id IN (SELECT id FROM public.sales WHERE marketing_id = public.get_my_marketing_id())
  );

DROP POLICY IF EXISTS "social_media_sales_self" ON public.sales_social_media;
CREATE POLICY "social_media_sales_self" ON public.sales_social_media
  FOR ALL USING (sales_id = public.get_my_sales_id())
  WITH CHECK (sales_id = public.get_my_sales_id());

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.sales_social_media TO authenticated, service_role;
