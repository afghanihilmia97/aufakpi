-- ============================================================================
-- Migrasi Idempotent: Update Artikel Web & Performa Iklan Google Ads (Divisi Marketing)
-- ============================================================================

-- 1. Tabel Update Artikel Web
CREATE TABLE IF NOT EXISTS public.marketing_web_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publish_date DATE NOT NULL DEFAULT CURRENT_DATE,
  website_name TEXT NOT NULL DEFAULT 'Web Acoid',
  title TEXT NOT NULL,
  article_url TEXT,
  target_keyword TEXT,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  notes TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_web_articles_publish_date
  ON public.marketing_web_articles (publish_date DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_web_articles_created_by
  ON public.marketing_web_articles (created_by);

-- 2. Tabel Performa Iklan Google Ads
CREATE TABLE IF NOT EXISTS public.marketing_google_ads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_date DATE NOT NULL DEFAULT CURRENT_DATE,
  campaign_name TEXT NOT NULL DEFAULT 'Kampanye Utama',
  sales_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  marketing_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  daily_budget BIGINT NOT NULL DEFAULT 0,
  remaining_budget BIGINT NOT NULL DEFAULT 0,
  ad_locations TEXT,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  cost BIGINT NOT NULL DEFAULT 0,
  cpc BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'AKTIF',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_google_ads_ad_date
  ON public.marketing_google_ads (ad_date DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_google_ads_sales_id
  ON public.marketing_google_ads (sales_id);

CREATE INDEX IF NOT EXISTS idx_marketing_google_ads_marketing_user_id
  ON public.marketing_google_ads (marketing_user_id);

-- 3. Enable RLS (seluruh operasi write melalui API server dengan service role)
ALTER TABLE public.marketing_web_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_google_ads ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'marketing_web_articles' AND policyname = 'marketing_web_articles_select_roles'
  ) THEN
    CREATE POLICY marketing_web_articles_select_roles ON public.marketing_web_articles
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_MARKETING', 'MARKETING')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'marketing_google_ads' AND policyname = 'marketing_google_ads_select_roles'
  ) THEN
    CREATE POLICY marketing_google_ads_select_roles ON public.marketing_google_ads
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role::text IN ('ADMIN', 'MANAGER_MARKETING', 'MARKETING', 'SALES')
        )
      );
  END IF;
END $$;
