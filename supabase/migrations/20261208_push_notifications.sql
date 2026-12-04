-- =====================================================================
-- 20261208_push_notifications.sql
--
-- Push "o cliente abriu" / "o cliente aprovou" com o app fechado.
--
-- Regra de plano (decidida em 2026-12-04): SÓ Pro ativo recebe push (abriu e
-- aprovou). Free não recebe push; continua vendo o status dentro do app.
--
-- Fluxo:
--   cliente abre/aprova (RPC pública) -> status muda em proposals
--   -> trigger AFTER UPDATE OF status -> net.http_post (pg_net, assíncrono,
--      só depois do COMMIT) -> edge function notify-proposal (valida o header
--      secreto, relê tudo com service_role, aplica a regra de plano, envia
--      pela API de push do Expo).
--
-- PASSO MANUAL (uma vez, no SQL Editor; NÃO versionar os valores):
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/notify-proposal', 'notify_proposal_url');
--   select vault.create_secret('<segredo-aleatorio-longo>', 'notify_proposal_secret');
-- e o mesmo segredo na edge function:
--   supabase secrets set NOTIFY_PROPOSAL_SECRET=<segredo-aleatorio-longo>
-- Sem os dois segredos no Vault o trigger simplesmente não chama nada.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ---------- 1. Tokens de push (um por aparelho) ----------
CREATE TABLE IF NOT EXISTS public.push_tokens (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  token      text        NOT NULL UNIQUE,
  platform   text        NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_tokens_token_format CHECK (token ~ '^Expo(nent)?PushToken\[[^\]]+\]$')
);

CREATE INDEX IF NOT EXISTS push_tokens_user_id_idx ON public.push_tokens (user_id);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Dono lê os próprios tokens" ON public.push_tokens;
CREATE POLICY "Dono lê os próprios tokens" ON public.push_tokens
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Dono cadastra os próprios tokens" ON public.push_tokens;
CREATE POLICY "Dono cadastra os próprios tokens" ON public.push_tokens
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Dono atualiza os próprios tokens" ON public.push_tokens;
CREATE POLICY "Dono atualiza os próprios tokens" ON public.push_tokens
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Dono apaga os próprios tokens" ON public.push_tokens;
CREATE POLICY "Dono apaga os próprios tokens" ON public.push_tokens
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON public.push_tokens FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_tokens TO authenticated;

-- Registro pelo app. O token é do APARELHO: se outra conta logou nele antes,
-- o token passa para a conta atual (senão a RLS impediria o upsert e o
-- aparelho continuaria recebendo push da conta antiga).
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text DEFAULT 'android')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[[^\]]+\]$' THEN
    RAISE EXCEPTION 'Token de push inválido';
  END IF;

  INSERT INTO public.push_tokens (user_id, token, platform, updated_at)
  VALUES (v_uid, p_token, CASE WHEN p_platform = 'ios' THEN 'ios' ELSE 'android' END, now())
  ON CONFLICT (token)
    DO UPDATE SET user_id = v_uid, platform = EXCLUDED.platform, updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;

-- ---------- 2. Trigger que chama a edge function ----------
CREATE OR REPLACE FUNCTION public.notify_proposal_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event  text;
  v_url    text;
  v_secret text;
  v_is_pro boolean;
BEGIN
  v_event := CASE NEW.status WHEN 'visualizada' THEN 'viewed' WHEN 'fechada' THEN 'approved' END;
  IF v_event IS NULL THEN
    RETURN NEW;
  END IF;

  -- O próprio dono mudando o status no app não gera push para ele mesmo.
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.user_id THEN
    RETURN NEW;
  END IF;

  -- TUDO daqui para baixo fica protegido: nenhuma falha (Vault, permissão,
  -- pg_net) pode desfazer a abertura/aprovação feita pelo cliente.
  BEGIN
    -- Filtros baratos antes de sair para a rede (a edge function confere de novo).
    SELECT f.is_pro INTO v_is_pro FROM public.free_limit_for(NEW.user_id) f;
    IF NOT COALESCE(v_is_pro, false) THEN
      RETURN NEW;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.push_tokens t WHERE t.user_id = NEW.user_id) THEN
      RETURN NEW;
    END IF;

    SELECT s.decrypted_secret INTO v_url FROM vault.decrypted_secrets s WHERE s.name = 'notify_proposal_url';
    SELECT s.decrypted_secret INTO v_secret FROM vault.decrypted_secrets s WHERE s.name = 'notify_proposal_secret';
    IF v_url IS NULL OR v_secret IS NULL THEN
      RAISE LOG 'notify_proposal_status_change: segredos notify_proposal_url/notify_proposal_secret ausentes no Vault';
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object('proposal_id', NEW.id, 'event', v_event),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-propoz-webhook-secret', v_secret
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      INSERT INTO public.system_logs (user_id, platform, scope, message, metadata)
      VALUES (NEW.user_id, 'db', 'notify_proposal_trigger', SQLERRM,
              jsonb_build_object('proposal_id', NEW.id, 'event', v_event));
    EXCEPTION WHEN OTHERS THEN
      RAISE LOG 'notify_proposal_status_change: %', SQLERRM;
    END;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_proposal_status_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_proposal_status_change ON public.proposals;
CREATE TRIGGER trg_notify_proposal_status_change
  AFTER UPDATE OF status ON public.proposals
  FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('visualizada', 'fechada'))
  EXECUTE FUNCTION public.notify_proposal_status_change();
