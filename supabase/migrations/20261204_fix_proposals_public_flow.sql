-- =====================================================================
-- 20261204_fix_proposals_public_flow.sql
--
-- 1) Colunas que o app já usa mas não existiam em `proposals`:
--    - updated_at  (o "Aprovar Proposta" e o "visualizada" mandavam esse campo
--                   e o PostgREST rejeitava o update inteiro -> PGRST204)
--    - validity    (o app tentava gravar e caía no fallback sem validade)
-- 2) Página pública do cliente passa a usar funções RPC com escopo mínimo
--    (ler 1 proposta pelo link, marcar como visualizada, aprovar).
-- 3) Fechamento das policies abertas fica em 20261205_close_public_rls.sql.
-- =====================================================================

-- ---------- 1. Colunas ----------
ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS validity text;

UPDATE public.proposals
   SET validity = COALESCE(validity, COALESCE(validity_days, 7)::text || ' dias');

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proposals_updated_at ON public.proposals;
CREATE TRIGGER trg_proposals_updated_at
  BEFORE UPDATE ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- 2. RPCs públicas ----------
-- Busca uma proposta pelo share_id (ou id, para links antigos) + dados públicos do prestador.
CREATE OR REPLACE FUNCTION public.get_public_proposal(p_ref uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prop public.proposals;
  v_vendor jsonb;
BEGIN
  SELECT * INTO v_prop
    FROM public.proposals
   WHERE (share_id = p_ref OR id = p_ref)
     AND COALESCE(status, '') <> 'excluida'
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
           'id', p.id,
           'company_name', p.company_name,
           'owner_name', p.owner_name,
           'phone', p.phone,
           'city', p.city,
           'logo_url', p.logo_url
         )
    INTO v_vendor
    FROM public.profiles p
   WHERE p.id = v_prop.user_id;

  RETURN jsonb_build_object(
    'proposal', to_jsonb(v_prop),
    'vendor', COALESCE(v_vendor, '{}'::jsonb),
    'is_owner', (auth.uid() IS NOT NULL AND auth.uid() = v_prop.user_id)
  );
END;
$$;

-- Marca como visualizada (só se ainda estava enviada/aguardando e quem abriu não é o dono).
CREATE OR REPLACE FUNCTION public.mark_proposal_viewed(p_ref uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  UPDATE public.proposals
     SET status = 'visualizada',
         viewed_at = COALESCE(viewed_at, now())
   WHERE (share_id = p_ref OR id = p_ref)
     AND status IN ('enviada', 'aguardando')
     AND (auth.uid() IS NULL OR auth.uid() <> user_id)
  RETURNING status INTO v_status;

  RETURN v_status;
END;
$$;

-- Cliente aprova a proposta pelo link.
CREATE OR REPLACE FUNCTION public.approve_public_proposal(p_ref uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status
    FROM public.proposals
   WHERE share_id = p_ref OR id = p_ref
   LIMIT 1;

  IF NOT FOUND OR v_status = 'excluida' THEN
    RAISE EXCEPTION 'Proposta não encontrada';
  END IF;

  IF v_status = 'fechada' THEN
    RETURN 'fechada';
  END IF;

  UPDATE public.proposals
     SET status = 'fechada',
         viewed_at = COALESCE(viewed_at, now())
   WHERE share_id = p_ref OR id = p_ref
  RETURNING status INTO v_status;

  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_proposal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_proposal_viewed(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_public_proposal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_proposal(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_proposal_viewed(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_public_proposal(uuid) TO anon, authenticated;
