-- ============================================================================
-- UPDATE PEMETAAN REGIONAL 1 (3 CABANG) & REGIONAL 2 (8 CABANG)
-- Regional 1: Jakarta (JKT), Tangerang (TNG), Bogor (BGR)
-- Regional 2: Bandung (BDG), Cikarang (CKR), Cirebon (CRB), Purwakarta (PWK),
--             Purwokerto (PWT/PWO), Semarang (SMG), Solo (SLO), Surabaya (SBY)
-- ============================================================================

UPDATE public.tech_branches
SET regional = 'Regional 1'
WHERE LOWER(TRIM(name)) IN ('jakarta', 'tangerang', 'bogor')
   OR UPPER(TRIM(COALESCE(code, ''))) IN ('JKT', 'TNG', 'BGR');

UPDATE public.tech_branches
SET regional = 'Regional 2'
WHERE LOWER(TRIM(name)) IN (
    'bandung', 'cikarang', 'cirebon', 'purwakarta',
    'purwokerto', 'semarang', 'solo', 'surabaya'
  )
   OR UPPER(TRIM(COALESCE(code, ''))) IN ('BDG', 'CKR', 'CRB', 'PWK', 'PWT', 'PWO', 'SMG', 'SLO', 'SBY');
