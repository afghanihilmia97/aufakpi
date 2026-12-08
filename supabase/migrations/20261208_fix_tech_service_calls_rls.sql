-- ============================================================================
-- PERBAIKAN POLICY RLS UPDATE UNTUK ROLE TEKNISI PADA SERVICE CALL
-- Memastikan TEKNISI dapat mengedit tiket Service Call yang berada di cabang
-- wilayahnya, ditugaskan kepadanya (assigned_user_id), atau dibuat olehnya.
-- ============================================================================

ALTER TABLE public.tech_service_calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tech_service_calls_update_teknisi" ON public.tech_service_calls;
CREATE POLICY "tech_service_calls_update_teknisi"
ON public.tech_service_calls
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI')
  )
  OR (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role::text = 'TEKNISI'
    )
    AND (
      created_by = auth.uid()
      OR assigned_user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.tech_user_branches ub
        JOIN public.tech_branches b ON b.id = ub.branch_id
        WHERE ub.user_id = auth.uid()
          AND LOWER(TRIM(b.name)) = LOWER(TRIM(COALESCE(tech_service_calls.branch_name, '')))
      )
      OR EXISTS (
        SELECT 1
        FROM public.tech_technicians t
        JOIN public.tech_branches b ON b.id = t.branch_id
        WHERE t.user_id = auth.uid()
          AND LOWER(TRIM(b.name)) = LOWER(TRIM(COALESCE(tech_service_calls.branch_name, '')))
      )
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role::text IN ('ADMIN', 'MANAGER_TEKNISI', 'KEPALA_TEKNISI')
  )
  OR (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role::text = 'TEKNISI'
    )
    AND (
      created_by = auth.uid()
      OR assigned_user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.tech_user_branches ub
        JOIN public.tech_branches b ON b.id = ub.branch_id
        WHERE ub.user_id = auth.uid()
          AND LOWER(TRIM(b.name)) = LOWER(TRIM(COALESCE(tech_service_calls.branch_name, '')))
      )
      OR EXISTS (
        SELECT 1
        FROM public.tech_technicians t
        JOIN public.tech_branches b ON b.id = t.branch_id
        WHERE t.user_id = auth.uid()
          AND LOWER(TRIM(b.name)) = LOWER(TRIM(COALESCE(tech_service_calls.branch_name, '')))
      )
    )
  )
);
