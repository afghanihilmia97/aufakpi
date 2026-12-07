-- Idempotent migration: pastikan kolom created_by dan index tersedia untuk isolasi privasi Role TEKNISI
-- pada Monitoring Lembur (tech_overtime_logs) dan Claim Operasional (tech_operational_claims)

ALTER TABLE public.tech_overtime_logs
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.tech_operational_claims
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tech_overtime_logs_created_by
  ON public.tech_overtime_logs (created_by);

CREATE INDEX IF NOT EXISTS idx_tech_operational_claims_created_by
  ON public.tech_operational_claims (created_by);
