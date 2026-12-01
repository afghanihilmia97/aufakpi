-- ============================================================================
-- DUMMY SEED DATA (KHUSUS TESTING / PENGEMBANGAN - TERPISAH DARI PRODUKSI)
-- Semua record dummy ditandai dengan is_dummy = TRUE agar mudah dibersihkan:
--   DELETE FROM public.sales_transactions WHERE is_dummy = TRUE;
--   DELETE FROM public.daily_activities WHERE is_dummy = TRUE;
-- ============================================================================

-- 1. Master Regional
INSERT INTO public.regional (id, code, name, description) VALUES
  (1, 'REG-1', 'Regional 1', 'Area Operasional Regional 1 (7 Sales)'),
  (2, 'REG-2', 'Regional 2', 'Area Operasional Regional 2 (12 Sales)')
ON CONFLICT (code) DO NOTHING;

-- 2. Master Marketing (dapat diubah & diatur Admin di halaman Master Data)
INSERT INTO public.marketing (code, name, email, regional_id) VALUES
  ('MKT-01', 'Budi Santoso', 'budi.mkt@company.local', 1),
  ('MKT-02', 'Siti Rahmawati', 'siti.mkt@company.local', 1),
  ('MKT-03', 'Dedi Kurniawan', 'dedi.mkt@company.local', 2),
  ('MKT-04', 'Rina Wijaya', 'rina.mkt@company.local', 2),
  ('MKT-05', 'Hendra Pratama', 'hendra.mkt@company.local', 2)
ON CONFLICT (code) DO NOTHING;

-- 3. Default Point Settings (100% dapat dikonfigurasi ulang oleh Admin di Pengaturan Point)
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

-- 4. Master 19 Sales (Regional 1: 7 Sales, Regional 2: 12 Sales)
WITH mkt AS (
  SELECT code, id FROM public.marketing
)
INSERT INTO public.sales (sales_code, name, username, regional_id, marketing_id, default_monthly_target, is_dummy) VALUES
  -- Regional 1 (7 Sales)
  ('SLS-001', 'Ian', 'ian', 1, (SELECT id FROM mkt WHERE code = 'MKT-01'), 150, TRUE),
  ('SLS-002', 'Abe', 'abe', 1, (SELECT id FROM mkt WHERE code = 'MKT-01'), 150, TRUE),
  ('SLS-003', 'Maro', 'maro', 1, (SELECT id FROM mkt WHERE code = 'MKT-01'), 150, TRUE),
  ('SLS-004', 'Sandi', 'sandi', 1, (SELECT id FROM mkt WHERE code = 'MKT-01'), 150, TRUE),
  ('SLS-005', 'Rizkillah', 'rizkillah', 1, (SELECT id FROM mkt WHERE code = 'MKT-02'), 150, TRUE),
  ('SLS-006', 'Aldi', 'aldi', 1, (SELECT id FROM mkt WHERE code = 'MKT-02'), 150, TRUE),
  ('SLS-007', 'Agung', 'agung', 1, (SELECT id FROM mkt WHERE code = 'MKT-02'), 150, TRUE),
  -- Regional 2 (12 Sales)
  ('SLS-008', 'Hasbi', 'hasbi', 2, (SELECT id FROM mkt WHERE code = 'MKT-03'), 150, TRUE),
  ('SLS-009', 'Juniardi', 'juniardi', 2, (SELECT id FROM mkt WHERE code = 'MKT-03'), 150, TRUE),
  ('SLS-010', 'Oki', 'oki', 2, (SELECT id FROM mkt WHERE code = 'MKT-03'), 150, TRUE),
  ('SLS-011', 'Khalifa', 'khalifa', 2, (SELECT id FROM mkt WHERE code = 'MKT-03'), 150, TRUE),
  ('SLS-012', 'Tedhy', 'tedhy', 2, (SELECT id FROM mkt WHERE code = 'MKT-04'), 150, TRUE),
  ('SLS-013', 'Yusuf', 'yusuf', 2, (SELECT id FROM mkt WHERE code = 'MKT-04'), 150, TRUE),
  ('SLS-014', 'Rizal', 'rizal', 2, (SELECT id FROM mkt WHERE code = 'MKT-04'), 150, TRUE),
  ('SLS-015', 'Prima', 'prima', 2, (SELECT id FROM mkt WHERE code = 'MKT-04'), 150, TRUE),
  ('SLS-016', 'Rafi', 'rafi', 2, (SELECT id FROM mkt WHERE code = 'MKT-05'), 150, TRUE),
  ('SLS-017', 'Harry', 'harry', 2, (SELECT id FROM mkt WHERE code = 'MKT-05'), 150, TRUE),
  ('SLS-018', 'Rivaldy', 'rivaldy', 2, (SELECT id FROM mkt WHERE code = 'MKT-05'), 150, TRUE),
  ('SLS-019', 'Hendra', 'hendra', 2, (SELECT id FROM mkt WHERE code = 'MKT-05'), 150, TRUE)
ON CONFLICT (sales_code) DO NOTHING;
