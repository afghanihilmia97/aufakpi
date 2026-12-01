-- Sinkronisasi otomatis Pipeline (nurturing = 'Closing') -> Closing Mesin (sales_transactions).
-- Berlaku untuk semua jalur input: form manual, edit, dan import Excel/CSV, untuk semua Sales.
-- Data Closing Mesin yang dibuat otomatis ditandai dengan pipeline_id.

CREATE OR REPLACE FUNCTION public.sync_pipeline_closing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.transaction_category;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.sales_transactions WHERE pipeline_id = OLD.id;
    RETURN OLD;
  END IF;

  IF NEW.nurturing = 'Closing' THEN
    v_category := COALESCE(
      NEW.closing_category,
      CASE WHEN NEW.minat = 'Sewa' THEN 'SEWA_BW'::public.transaction_category
           ELSE 'JUAL_BARU'::public.transaction_category END
    );

    IF EXISTS (SELECT 1 FROM public.sales_transactions WHERE pipeline_id = NEW.id) THEN
      -- Perbarui data identitas; kategori/unit hanya diubah bila memang diubah di Pipeline,
      -- supaya koreksi yang dilakukan di menu Closing Mesin tidak tertimpa.
      UPDATE public.sales_transactions
      SET sales_id = NEW.sales_id,
          transaction_date = NEW.tanggal_masuk,
          customer_name = NEW.nama,
          instansi = NEW.instansi,
          category = CASE
            WHEN TG_OP = 'UPDATE' AND NEW.closing_category IS NOT NULL
                 AND NEW.closing_category IS DISTINCT FROM OLD.closing_category
            THEN NEW.closing_category ELSE category END,
          unit_count = CASE
            WHEN TG_OP = 'UPDATE' AND NEW.closing_unit > 0
                 AND NEW.closing_unit IS DISTINCT FROM OLD.closing_unit
            THEN NEW.closing_unit ELSE unit_count END,
          updated_at = now()
      WHERE pipeline_id = NEW.id;
    ELSE
      INSERT INTO public.sales_transactions
        (sales_id, transaction_date, category, unit_count, customer_name, instansi, pipeline_id, notes, proof_url, created_by)
      VALUES
        (NEW.sales_id, NEW.tanggal_masuk, v_category, GREATEST(COALESCE(NEW.closing_unit, 0), 1),
         NEW.nama, NEW.instansi, NEW.id, 'Otomatis dari Pipeline', NEW.proof_url, NEW.created_by);
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.nurturing = 'Closing' THEN
    -- Status pipeline tidak lagi Closing: lepas data closing otomatis agar tidak terhitung ganda
    DELETE FROM public.sales_transactions WHERE pipeline_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pipeline_closing_sync ON public.sales_pipeline;
CREATE TRIGGER trg_pipeline_closing_sync
AFTER INSERT OR UPDATE ON public.sales_pipeline
FOR EACH ROW EXECUTE FUNCTION public.sync_pipeline_closing();

DROP TRIGGER IF EXISTS trg_pipeline_closing_sync_del ON public.sales_pipeline;
CREATE TRIGGER trg_pipeline_closing_sync_del
BEFORE DELETE ON public.sales_pipeline
FOR EACH ROW EXECUTE FUNCTION public.sync_pipeline_closing();

REVOKE ALL ON FUNCTION public.sync_pipeline_closing() FROM PUBLIC, anon, authenticated;

-- Backfill: pipeline Closing yang sudah ada tetapi belum masuk Closing Mesin
INSERT INTO public.sales_transactions
  (sales_id, transaction_date, category, unit_count, customer_name, instansi, pipeline_id, notes, proof_url, created_by)
SELECT p.sales_id, p.tanggal_masuk,
       COALESCE(p.closing_category,
         CASE WHEN p.minat = 'Sewa' THEN 'SEWA_BW'::public.transaction_category
              ELSE 'JUAL_BARU'::public.transaction_category END),
       GREATEST(COALESCE(p.closing_unit, 0), 1),
       p.nama, p.instansi, p.id, 'Otomatis dari Pipeline', p.proof_url, p.created_by
FROM public.sales_pipeline p
WHERE p.nurturing = 'Closing'
  AND NOT EXISTS (SELECT 1 FROM public.sales_transactions t WHERE t.pipeline_id = p.id);
