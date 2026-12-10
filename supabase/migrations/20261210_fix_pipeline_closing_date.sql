-- ============================================================================
-- Fix Trigger sync_pipeline_closing:
-- 1. Gunakan tanggal hari ini (Asia/Jakarta) saat lead berubah menjadi Closing
-- 2. Isi jenis_transaksi & so_number otomatis
-- 3. Perbaiki data Closing yang baru dibuat hari ini agar tanggal_closing = hari ini
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_pipeline_closing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.transaction_category;
  v_jenis TEXT;
  v_today DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_so TEXT;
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
    v_jenis := CASE WHEN v_category::text LIKE 'SEWA%' THEN 'SEWA' ELSE 'JUAL' END;
    v_so := 'SO/AJI/' || to_char(v_today, 'YYYY') || '/' || to_char(v_today, 'MM') || '/' || upper(substr(replace(NEW.id::text, '-', ''), 1, 4));

    IF EXISTS (SELECT 1 FROM public.sales_transactions WHERE pipeline_id = NEW.id) THEN
      UPDATE public.sales_transactions
      SET sales_id = NEW.sales_id,
          customer_name = NEW.nama,
          instansi = NEW.instansi,
          jenis_transaksi = COALESCE(jenis_transaksi, v_jenis),
          so_number = COALESCE(so_number, v_so),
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
        (sales_id, transaction_date, category, jenis_transaksi, unit_count, nilai_transaksi,
         status_pengiriman, status_kontrak_sewa, status_pembayaran, so_number, so_approval_status,
         customer_name, instansi, pipeline_id, notes, proof_url, created_by)
      VALUES
        (NEW.sales_id, v_today, v_category, v_jenis, GREATEST(COALESCE(NEW.closing_unit, 0), 1), 0,
         'BELUM_DIKIRIM', 'BELUM_TERIMA', 'BELUM_LUNAS', v_so, 'PENDING_MANAGER',
         NEW.nama, NEW.instansi, NEW.id, 'Otomatis dari Pipeline', NEW.proof_url, NEW.created_by);
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.nurturing = 'Closing' THEN
    DELETE FROM public.sales_transactions WHERE pipeline_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- Sinkronkan data Closing dari Pipeline yang dibuat hari ini (agar muncul di bulan berjalan)
UPDATE public.sales_transactions
SET transaction_date = (created_at AT TIME ZONE 'Asia/Jakarta')::date,
    jenis_transaksi = COALESCE(jenis_transaksi, CASE WHEN category::text LIKE 'SEWA%' THEN 'SEWA' ELSE 'JUAL' END),
    so_number = COALESCE(so_number, 'SO/AJI/' || to_char((created_at AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY') || '/' || to_char((created_at AT TIME ZONE 'Asia/Jakarta')::date, 'MM') || '/' || upper(substr(replace(id::text, '-', ''), 1, 4)))
WHERE pipeline_id IS NOT NULL
  AND (created_at AT TIME ZONE 'Asia/Jakarta')::date >= ((now() AT TIME ZONE 'Asia/Jakarta')::date - INTERVAL '2 days')
  AND transaction_date < date_trunc('month', (now() AT TIME ZONE 'Asia/Jakarta')::date)::date;
