-- =====================================================================
-- 20261206_enforce_free_limit.sql
--
-- Garante o limite do plano Free NO BANCO (antes só existia no app).
--
-- Como funciona:
--   * Toda proposta criada (pelo app, duplicação ou API direta) passa pelo
--     trigger BEFORE INSERT `trg_enforce_free_proposal_limit`.
--   * O trigger soma +1 num contador mensal (`proposal_monthly_usage`) que o
--     cliente NÃO consegue alterar. Por isso arquivar, marcar como excluída,
--     apagar de verdade (DELETE) ou mexer em `created_at` não "devolve" cota.
--   * Mês = mês civil no fuso America/Sao_Paulo.
--   * Usuário Pro ativo (plan = 'pro' e plan_expires_at nulo ou no futuro) não
--     é bloqueado, mas o uso continua sendo contado.
--   * Limite = profiles.custom_monthly_limit (> 0) ou app_config.free_monthly_limit
--     (> 0) ou 5 — mesma regra de getEffectiveFreeLimit() em lib/appConfig.ts.
--   * Passou do limite: RAISE EXCEPTION 'LIMITE_FREE_ATINGIDO' (errcode P0001).
--     O app reconhece essa mensagem e mostra o alerta de upgrade.
--   * service_role / SQL Editor (auth.uid() nulo) contam uso mas não são bloqueados.
-- =====================================================================

-- ---------- 1. Contador mensal (só o servidor escreve) ----------
CREATE TABLE IF NOT EXISTS public.proposal_monthly_usage (
  user_id       uuid        NOT NULL,
  month         date        NOT NULL, -- primeiro dia do mês (America/Sao_Paulo)
  created_count integer     NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month)
);

ALTER TABLE public.proposal_monthly_usage ENABLE ROW LEVEL SECURITY;

-- Dono só LÊ o próprio uso. Sem policies de INSERT/UPDATE/DELETE: o app não
-- consegue alterar o contador; só o trigger SECURITY DEFINER escreve.
DROP POLICY IF EXISTS "Dono lê o próprio uso" ON public.proposal_monthly_usage;
CREATE POLICY "Dono lê o próprio uso" ON public.proposal_monthly_usage
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON public.proposal_monthly_usage FROM anon, authenticated;
GRANT SELECT ON public.proposal_monthly_usage TO authenticated;

-- Backfill: uso já existente (todas as propostas, inclusive arquivadas/excluídas).
INSERT INTO public.proposal_monthly_usage (user_id, month, created_count)
SELECT user_id,
       date_trunc('month', created_at AT TIME ZONE 'America/Sao_Paulo')::date,
       count(*)
  FROM public.proposals
 GROUP BY 1, 2
ON CONFLICT (user_id, month)
  DO UPDATE SET created_count = GREATEST(public.proposal_monthly_usage.created_count, EXCLUDED.created_count),
                updated_at = now();

-- ---------- 2. Helper: limite efetivo e plano ----------
CREATE OR REPLACE FUNCTION public.free_limit_for(p_user_id uuid)
RETURNS TABLE (is_pro boolean, monthly_limit integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan    text;
  v_expires timestamptz;
  v_custom  integer;
  v_global  integer;
BEGIN
  SELECT p.plan, p.plan_expires_at, p.custom_monthly_limit
    INTO v_plan, v_expires, v_custom
    FROM public.profiles p
   WHERE p.id = p_user_id;

  SELECT c.free_monthly_limit INTO v_global FROM public.app_config c ORDER BY c.id LIMIT 1;

  is_pro := COALESCE(v_plan, '') = 'pro' AND (v_expires IS NULL OR v_expires > now());
  monthly_limit := CASE
    WHEN COALESCE(v_custom, 0) > 0 THEN v_custom
    WHEN COALESCE(v_global, 0) > 0 THEN v_global
    ELSE 5
  END;
  RETURN NEXT;
END;
$$;

-- Só uso interno (trigger e RPC abaixo). Ninguém chama direto pela API.
REVOKE ALL ON FUNCTION public.free_limit_for(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- 3. Trigger BEFORE INSERT ----------
CREATE OR REPLACE FUNCTION public.enforce_free_proposal_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month  date := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_count  integer;
  v_is_pro boolean;
  v_limit  integer;
BEGIN
  -- Chamadas do usuário: data de criação é sempre a do servidor.
  IF auth.uid() IS NOT NULL THEN
    NEW.created_at := now();
  END IF;

  -- Upsert com lock de linha: duas inserções simultâneas do mesmo usuário
  -- esperam uma pela outra, então não dá para "furar" o limite em paralelo.
  INSERT INTO public.proposal_monthly_usage AS u (user_id, month, created_count)
  VALUES (NEW.user_id, v_month, 1)
  ON CONFLICT (user_id, month)
    DO UPDATE SET created_count = u.created_count + 1, updated_at = now()
  RETURNING u.created_count INTO v_count;

  -- service_role / SQL Editor: conta, mas não bloqueia.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT f.is_pro, f.monthly_limit INTO v_is_pro, v_limit
    FROM public.free_limit_for(NEW.user_id) f;

  IF v_is_pro THEN
    RETURN NEW;
  END IF;

  IF v_count > v_limit THEN
    -- O RAISE desfaz o +1 do contador (a transação inteira é revertida).
    RAISE EXCEPTION 'LIMITE_FREE_ATINGIDO'
      USING ERRCODE = 'P0001',
            DETAIL  = format('Limite do plano Free: %s propostas por mês.', v_limit),
            HINT    = 'upgrade';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_free_proposal_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_free_proposal_limit ON public.proposals;
CREATE TRIGGER trg_enforce_free_proposal_limit
  BEFORE INSERT ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_proposal_limit();

-- ---------- 4. RPC para o app mostrar o uso (mesma fonte do bloqueio) ----------
CREATE OR REPLACE FUNCTION public.get_my_proposal_usage()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_used   integer;
  v_is_pro boolean;
  v_limit  integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;

  SELECT u.created_count INTO v_used
    FROM public.proposal_monthly_usage u
   WHERE u.user_id = v_uid
     AND u.month = date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date;

  SELECT f.is_pro, f.monthly_limit INTO v_is_pro, v_limit
    FROM public.free_limit_for(v_uid) f;

  RETURN jsonb_build_object('used', COALESCE(v_used, 0), 'limit', v_limit, 'is_pro', v_is_pro);
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_proposal_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_proposal_usage() TO authenticated;
