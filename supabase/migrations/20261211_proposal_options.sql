-- =====================================================================
-- 20261211_proposal_options.sql
--
-- Opções de pacote na mesma proposta (Básico / Recomendado / Completo).
--   * proposals.options = [{ id, label, items, value, recommended }] (2 a 3) ou NULL
--   * proposals.chosen_option_id = id da opção que o cliente aprovou
--   * Sem options a proposta funciona exatamente como antes.
--   * Com options, items/value guardam a opção recomendada (home, listas,
--     follow-up e admin continuam lendo items/value).
--   * PRO-ONLY no banco: trigger recusa options não nulo (ou alterado) para
--     quem não é Pro ativo -> RAISE 'OPCOES_SO_PRO'.
--   * approve_public_proposal(p_ref, p_option_id DEFAULT NULL): com opção,
--     valida que existe, grava chosen_option_id e troca items/value por ela.
--     Chamada antiga só com p_ref continua funcionando.
-- =====================================================================

-- ---------- 1. Colunas ----------
ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS options jsonb,
  ADD COLUMN IF NOT EXISTS chosen_option_id text;

CREATE OR REPLACE FUNCTION public.proposal_options_valid(p_options jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_options IS NULL
      OR (
        jsonb_typeof(p_options) = 'array'
        AND jsonb_array_length(p_options) BETWEEN 2 AND 3
        AND length(p_options::text) <= 60000
        AND NOT EXISTS (
          SELECT 1
            FROM jsonb_array_elements(p_options) AS e(o)
           WHERE jsonb_typeof(e.o) <> 'object'
              OR COALESCE(e.o ->> 'id', '') !~ '^[A-Za-z0-9_-]{1,40}$'
              OR length(COALESCE(e.o ->> 'label', '')) NOT BETWEEN 1 AND 40
              OR jsonb_typeof(e.o -> 'items') IS DISTINCT FROM 'array'
              OR jsonb_typeof(e.o -> 'value') IS DISTINCT FROM 'number'
              OR jsonb_typeof(e.o -> 'recommended') IS DISTINCT FROM 'boolean'
        )
        -- ids únicos e exatamente uma recomendada
        AND (SELECT count(DISTINCT e.o ->> 'id') FROM jsonb_array_elements(p_options) e(o))
            = jsonb_array_length(p_options)
        AND (SELECT count(*) FROM jsonb_array_elements(p_options) e(o)
              WHERE (e.o ->> 'recommended')::boolean) = 1
      );
$$;

ALTER TABLE public.proposals DROP CONSTRAINT IF EXISTS proposals_options_valid;
ALTER TABLE public.proposals
  ADD CONSTRAINT proposals_options_valid CHECK (public.proposal_options_valid(options));

-- ---------- 2. Pro-only no banco ----------
CREATE OR REPLACE FUNCTION public.enforce_options_pro_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_pro boolean;
BEGIN
  -- service_role / SQL Editor / RPC pública (anon) não são bloqueados aqui.
  IF auth.uid() IS NULL OR NEW.options IS NULL THEN
    RETURN NEW;
  END IF;
  -- Atualizar outros campos de uma proposta que já tinha opções é permitido
  -- (ex.: Pro que venceu ainda consegue arquivar ou editar o texto).
  IF TG_OP = 'UPDATE' AND NEW.options IS NOT DISTINCT FROM OLD.options THEN
    RETURN NEW;
  END IF;

  SELECT f.is_pro INTO v_is_pro FROM public.free_limit_for(NEW.user_id) f;
  IF NOT COALESCE(v_is_pro, false) THEN
    RAISE EXCEPTION 'OPCOES_SO_PRO'
      USING ERRCODE = 'P0001',
            DETAIL  = 'Opções de pacote são do plano Pro.',
            HINT    = 'upgrade';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_options_pro_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_options_pro_only ON public.proposals;
CREATE TRIGGER trg_enforce_options_pro_only
  BEFORE INSERT OR UPDATE OF options ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_options_pro_only();

-- ---------- 3. Aprovação com opção escolhida ----------
DROP FUNCTION IF EXISTS public.approve_public_proposal(uuid);

CREATE OR REPLACE FUNCTION public.approve_public_proposal(p_ref uuid, p_option_id text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id      uuid;
  v_status  text;
  v_options jsonb;
  v_option  jsonb;
BEGIN
  SELECT p.id, p.status, p.options
    INTO v_id, v_status, v_options
    FROM public.proposals p
   WHERE p.share_id = p_ref OR p.id = p_ref
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND OR v_status = 'excluida' THEN
    RAISE EXCEPTION 'Proposta não encontrada';
  END IF;

  IF v_status = 'fechada' THEN
    RETURN 'fechada';
  END IF;

  IF p_option_id IS NOT NULL THEN
    IF v_options IS NULL THEN
      RAISE EXCEPTION 'Esta proposta não tem opções';
    END IF;
    SELECT e.o INTO v_option
      FROM jsonb_array_elements(v_options) AS e(o)
     WHERE e.o ->> 'id' = p_option_id
     LIMIT 1;
    IF v_option IS NULL THEN
      RAISE EXCEPTION 'Opção inválida';
    END IF;
  ELSIF v_options IS NOT NULL THEN
    -- Versão antiga da página (sem escolha): vale a recomendada.
    SELECT e.o INTO v_option
      FROM jsonb_array_elements(v_options) AS e(o)
     WHERE (e.o ->> 'recommended')::boolean
     LIMIT 1;
  END IF;

  UPDATE public.proposals
     SET status = 'fechada',
         viewed_at = COALESCE(viewed_at, now()),
         chosen_option_id = COALESCE(v_option ->> 'id', chosen_option_id),
         items = COALESCE(v_option -> 'items', items),
         value = COALESCE((v_option ->> 'value')::numeric, value)
   WHERE id = v_id
  RETURNING status INTO v_status;

  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_public_proposal(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_public_proposal(uuid, text) TO anon, authenticated, service_role;
