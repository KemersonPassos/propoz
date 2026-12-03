-- ============================================================================
-- PROPOZ — PAINEL ADMINISTRATIVO, CONFIGS DINÂMICAS & OBSERVABILIDADE
-- ============================================================================
-- Como usar:
-- 1) Cole e execute este script inteiro no SQL Editor do Supabase (ele já cria as
--    estruturas necessárias e promove kemersoncardozo@gmail.com via auth.users).
-- 2) Para promover outros administradores depois, execute:
--    INSERT INTO public.profiles (id, email, is_admin)
--    SELECT id, email, true FROM auth.users WHERE lower(email) = lower('OUTRO_EMAIL_AQUI')
--    ON CONFLICT (id) DO UPDATE SET is_admin = true, email = EXCLUDED.email;
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. COLUNAS BASE E ADMINISTRATIVAS EM public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan text DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS company_name text,
  ADD COLUMN IF NOT EXISTS owner_name text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS service_category text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_monthly_limit integer,
  ADD COLUMN IF NOT EXISTS plan_notes text,
  ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS abacate_customer_id text,
  ADD COLUMN IF NOT EXISTS asaas_customer_id text;

-- Backfill de registros e e-mails existentes a partir de auth.users
INSERT INTO public.profiles (id, email)
SELECT u.id, u.email
FROM auth.users u
ON CONFLICT (id) DO UPDATE
  SET email = COALESCE(NULLIF(public.profiles.email, ''), EXCLUDED.email);

-- 2. TRIGGER DE BLINDAGEM DE CAMPOS PRIVILEGIADOS EM profiles
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
BEGIN
  -- Chamadas do SQL Editor ou service_role (v_uid IS NULL) têm permissão total
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(p.is_admin, false)
    INTO v_is_admin
    FROM public.profiles p
   WHERE p.id = v_uid;

  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  -- Usuário comum: impedir auto-promoção ou manipulação de plano/suspensão
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
    NEW.is_suspended := false;
    NEW.plan := 'free';
    NEW.plan_expires_at := NULL;
    NEW.custom_monthly_limit := NULL;
    NEW.plan_notes := NULL;
    IF NEW.email IS NULL OR NEW.email = '' THEN
      SELECT u.email INTO NEW.email FROM auth.users u WHERE u.id = v_uid;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.is_admin := OLD.is_admin;
    NEW.is_suspended := OLD.is_suspended;
    NEW.plan := OLD.plan;
    NEW.plan_expires_at := OLD.plan_expires_at;
    NEW.custom_monthly_limit := OLD.custom_monthly_limit;
    NEW.plan_notes := OLD.plan_notes;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_fields();

-- 3. TABELA DE CONFIGURAÇÕES GLOBAIS DO APP (app_config)
CREATE TABLE IF NOT EXISTS public.app_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  free_monthly_limit integer NOT NULL DEFAULT 5,
  pro_price_brl numeric(10,2) NOT NULL DEFAULT 19.90,
  checkout_url text NOT NULL DEFAULT 'https://abacatepay.com/pay/prod_CHdPy16wq0cf3mZ4K1Py23JG',
  support_whatsapp text NOT NULL DEFAULT '5551992731667',
  categories jsonb NOT NULL DEFAULT '[
    {"id":"CFTV","title":"CFTV","desc":"Câmeras, DVR, NVR, cabeamento","icon":"📷","active":true},
    {"id":"Redes","title":"Redes","desc":"Switch, AP, cabeamento estruturado","icon":"🌐","active":true},
    {"id":"Automação","title":"Automação","desc":"Intelbras, residencial, central","icon":"🏠","active":true},
    {"id":"Elétrica","title":"Elétrica","desc":"Quadros, tomadas, disjuntores","icon":"⚡","active":true},
    {"id":"Outro","title":"Outro","desc":"Interfone, fechadura, personalizado","icon":"➕","active":true}
  ]'::jsonb,
  global_banner_enabled boolean NOT NULL DEFAULT false,
  global_banner_text text NOT NULL DEFAULT '',
  global_banner_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_config_public_read" ON public.app_config;
CREATE POLICY "app_config_public_read"
  ON public.app_config FOR SELECT
  USING (true);

-- 4. TABELA DE TEMPLATES DE CATÁLOGO DO ONBOARDING (catalog_templates)
CREATE TABLE IF NOT EXISTS public.catalog_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  suggested_price numeric(10,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.catalog_templates (category, name, description, suggested_price, sort_order)
SELECT v.category, v.name, v.description, v.suggested_price, v.sort_order
FROM (
  VALUES
    ('CFTV', 'Câmera IP externa', 'Instalação unitária', 120.00, 1),
    ('CFTV', 'DVR 8 canais', 'Instalação + config', 280.00, 2),
    ('CFTV', 'Cabeamento coaxial', 'Por metro instalado', 8.00, 3),
    ('Redes', 'Ponto de Rede Cat6', 'Passagem + conectorização', 85.00, 4),
    ('Redes', 'Configuração de Roteador', 'Wi-Fi e Segurança', 150.00, 5),
    ('Redes', 'Switch Gerenciável', 'Configuração de VLANs', 300.00, 6),
    ('Automação', 'Interruptor Inteligente', 'Instalação em caixa 4x2', 90.00, 7),
    ('Automação', 'Configuração de Hub/Central', 'Pareamento de dispositivos', 200.00, 8),
    ('Elétrica', 'Ponto Elétrico / Tomada', 'Passagem e acabamento', 95.00, 9),
    ('Outro', 'Instalação de Interfone / Fechadura', 'Instalação completa e testes', 220.00, 10),
    ('Outro', 'Visita Técnica / Diagnóstico', 'Avaliação e orçamento no local', 120.00, 11)
) AS v(category, name, description, suggested_price, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.catalog_templates);

ALTER TABLE public.catalog_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "catalog_templates_public_read" ON public.catalog_templates;
CREATE POLICY "catalog_templates_public_read"
  ON public.catalog_templates FOR SELECT
  USING (true);

-- 5. TABELA DE LOGS DE ERRO DO APP (system_logs)
CREATE TABLE IF NOT EXISTS public.system_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  platform text,
  scope text NOT NULL,
  message text NOT NULL,
  stack text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "system_logs_insert_any" ON public.system_logs;
CREATE POLICY "system_logs_insert_any"
  ON public.system_logs FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- 6. TABELA DE AUDITORIA DE WEBHOOKS (webhook_logs)
CREATE TABLE IF NOT EXISTS public.webhook_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_type text NOT NULL,
  customer_id text,
  customer_email text,
  matched_user_id uuid,
  status text NOT NULL,
  error_message text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.webhook_logs ENABLE ROW LEVEL SECURITY;

-- 7. FUNÇÕES RPC ADMINISTRATIVAS (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.assert_is_admin()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'Acesso restrito ao administrador';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start timestamptz := date_trunc('month', now());
  v_pro_price numeric := 19.90;
  v_free_limit integer := 5;
  v_total_users integer := 0;
  v_pro_active integer := 0;
  v_pro_expiring_5d integer := 0;
  v_pro_expired integer := 0;
  v_free_users integer := 0;
  v_proposals_total integer := 0;
  v_proposals_month integer := 0;
  v_gmv_total numeric := 0;
  v_gmv_approved_total numeric := 0;
  v_gmv_approved_month numeric := 0;
  v_opened_count integer := 0;
  v_approved_count integer := 0;
  v_open_errors integer := 0;
  v_unmatched_webhooks integer := 0;
  v_completed_onboarding integer := 0;
  v_configured_company integer := 0;
  v_created_first_proposal integer := 0;
  v_near_paywall_month integer := 0;
  v_hot_leads jsonb := '[]'::jsonb;
  v_top_categories jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT COALESCE(pro_price_brl, 19.90), COALESCE(free_monthly_limit, 5)
    INTO v_pro_price, v_free_limit
    FROM public.app_config
   WHERE id = 1;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE plan = 'pro' AND (plan_expires_at IS NULL OR plan_expires_at > now())),
    COUNT(*) FILTER (WHERE plan = 'pro' AND plan_expires_at IS NOT NULL AND plan_expires_at > now() AND plan_expires_at <= now() + interval '5 days'),
    COUNT(*) FILTER (WHERE plan = 'pro' AND plan_expires_at IS NOT NULL AND plan_expires_at <= now()),
    COUNT(*) FILTER (WHERE COALESCE(onboarding_completed, false) = true),
    COUNT(*) FILTER (WHERE COALESCE(NULLIF(trim(company_name), ''), NULLIF(trim(owner_name), '')) IS NOT NULL)
  INTO
    v_total_users,
    v_pro_active,
    v_pro_expiring_5d,
    v_pro_expired,
    v_completed_onboarding,
    v_configured_company
  FROM public.profiles;

  v_free_users := GREATEST(0, v_total_users - v_pro_active);

  SELECT
    COUNT(*) FILTER (WHERE COALESCE(status, '') <> 'excluida'),
    COUNT(*) FILTER (WHERE COALESCE(status, '') <> 'excluida' AND created_at >= v_month_start),
    COALESCE(SUM(COALESCE(value, 0)) FILTER (WHERE COALESCE(status, '') <> 'excluida'), 0),
    COALESCE(SUM(COALESCE(value, 0)) FILTER (WHERE status = 'fechada'), 0),
    COALESCE(SUM(COALESCE(value, 0)) FILTER (WHERE status = 'fechada' AND created_at >= v_month_start), 0),
    COUNT(*) FILTER (WHERE status IN ('visualizada', 'fechada')),
    COUNT(*) FILTER (WHERE status = 'fechada')
  INTO
    v_proposals_total,
    v_proposals_month,
    v_gmv_total,
    v_gmv_approved_total,
    v_gmv_approved_month,
    v_opened_count,
    v_approved_count
  FROM public.proposals;

  SELECT COUNT(DISTINCT user_id)
    INTO v_created_first_proposal
    FROM public.proposals
   WHERE COALESCE(status, '') <> 'excluida';

  SELECT COUNT(*) INTO v_open_errors FROM public.system_logs WHERE resolved = false;
  SELECT COUNT(*) INTO v_unmatched_webhooks FROM public.webhook_logs WHERE status = 'unmatched_user';

  WITH monthly_usage AS (
    SELECT
      p.id,
      p.owner_name,
      p.company_name,
      COALESCE(p.email, u.email) AS email,
      p.phone,
      COALESCE(p.custom_monthly_limit, v_free_limit) AS eff_limit,
      COUNT(pr.id) FILTER (WHERE pr.created_at >= v_month_start) AS month_proposals
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    LEFT JOIN public.proposals pr ON pr.user_id = p.id
    WHERE p.plan <> 'pro' OR (p.plan_expires_at IS NOT NULL AND p.plan_expires_at <= now())
    GROUP BY p.id, p.owner_name, p.company_name, p.email, u.email, p.phone, p.custom_monthly_limit
  )
  SELECT
    COUNT(*) FILTER (WHERE month_proposals >= GREATEST(1, eff_limit - 1)),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'owner_name', owner_name,
          'company_name', company_name,
          'email', email,
          'phone', phone,
          'month_proposals', month_proposals,
          'limit', eff_limit
        )
        ORDER BY month_proposals DESC
      ) FILTER (WHERE month_proposals >= GREATEST(1, eff_limit - 1)),
      '[]'::jsonb
    )
  INTO v_near_paywall_month, v_hot_leads
  FROM monthly_usage;

  SELECT COALESCE(jsonb_agg(t), '[]'::jsonb)
    INTO v_top_categories
    FROM (
      SELECT
        COALESCE(NULLIF(trim(split_part(service_type, '·', 1)), ''), 'Serviço') AS category,
        COUNT(*) AS proposals_count,
        COALESCE(SUM(COALESCE(value, 0)) FILTER (WHERE status = 'fechada'), 0) AS approved_value
      FROM public.proposals
      WHERE COALESCE(status, '') <> 'excluida'
      GROUP BY 1
      ORDER BY proposals_count DESC
      LIMIT 6
    ) t;

  RETURN jsonb_build_object(
    'kpis', jsonb_build_object(
      'total_users', v_total_users,
      'pro_active', v_pro_active,
      'pro_expiring_5d', v_pro_expiring_5d,
      'pro_expired', v_pro_expired,
      'free_users', v_free_users,
      'estimated_mrr', ROUND(v_pro_active * v_pro_price, 2),
      'pro_price_brl', v_pro_price,
      'proposals_total', v_proposals_total,
      'proposals_month', v_proposals_month,
      'gmv_total', ROUND(v_gmv_total, 2),
      'gmv_approved_total', ROUND(v_gmv_approved_total, 2),
      'gmv_approved_month', ROUND(v_gmv_approved_month, 2),
      'open_rate_pct', CASE WHEN v_proposals_total > 0 THEN ROUND((v_opened_count::numeric / v_proposals_total) * 100) ELSE 0 END,
      'approval_rate_pct', CASE WHEN v_proposals_total > 0 THEN ROUND((v_approved_count::numeric / v_proposals_total) * 100) ELSE 0 END,
      'open_errors', v_open_errors,
      'unmatched_webhooks', v_unmatched_webhooks
    ),
    'funnel', jsonb_build_object(
      'signed_up', v_total_users,
      'completed_onboarding', v_completed_onboarding,
      'configured_company', v_configured_company,
      'created_first_proposal', v_created_first_proposal,
      'near_paywall_month', v_near_paywall_month,
      'converted_pro', v_pro_active
    ),
    'hot_leads', v_hot_leads,
    'top_categories', v_top_categories
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_search text DEFAULT '',
  p_filter text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start timestamptz := date_trunc('month', now());
  v_free_limit integer := 5;
  v_q text := lower(trim(COALESCE(p_search, '')));
  v_result jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT COALESCE(free_monthly_limit, 5) INTO v_free_limit FROM public.app_config WHERE id = 1;

  WITH rows_data AS (
    SELECT
      p.id,
      COALESCE(p.email, u.email) AS email,
      p.owner_name,
      p.company_name,
      p.phone,
      p.city,
      p.plan,
      p.plan_expires_at,
      p.is_admin,
      p.is_suspended,
      p.onboarding_completed,
      p.custom_monthly_limit,
      p.plan_notes,
      p.service_category,
      COALESCE(u.created_at, p.updated_at) AS created_at,
      u.last_sign_in_at,
      COUNT(pr.id) FILTER (WHERE pr.created_at >= v_month_start) AS month_proposals,
      COUNT(pr.id) FILTER (WHERE COALESCE(pr.status, '') <> 'excluida') AS total_proposals,
      COALESCE(SUM(COALESCE(pr.value, 0)) FILTER (WHERE pr.status = 'fechada'), 0) AS approved_value
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    LEFT JOIN public.proposals pr ON pr.user_id = p.id
    GROUP BY p.id, p.email, u.email, p.owner_name, p.company_name, p.phone, p.city,
             p.plan, p.plan_expires_at, p.is_admin, p.is_suspended, p.onboarding_completed,
             p.custom_monthly_limit, p.plan_notes, p.service_category, u.created_at, p.updated_at, u.last_sign_in_at
  )
  SELECT COALESCE(jsonb_agg(r ORDER BY r.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_result
    FROM rows_data r
   WHERE (
     v_q = '' OR
     lower(COALESCE(r.owner_name, '')) LIKE '%' || v_q || '%' OR
     lower(COALESCE(r.company_name, '')) LIKE '%' || v_q || '%' OR
     lower(COALESCE(r.email, '')) LIKE '%' || v_q || '%' OR
     lower(COALESCE(r.city, '')) LIKE '%' || v_q || '%'
   )
   AND (
     p_filter = 'all'
     OR (p_filter = 'pro' AND r.plan = 'pro' AND (r.plan_expires_at IS NULL OR r.plan_expires_at > now()))
     OR (p_filter = 'near_limit' AND (r.plan <> 'pro' OR (r.plan_expires_at IS NOT NULL AND r.plan_expires_at <= now())) AND r.month_proposals >= GREATEST(1, COALESCE(r.custom_monthly_limit, v_free_limit) - 1))
     OR (p_filter = 'no_onboarding' AND COALESCE(r.onboarding_completed, false) = false)
     OR (p_filter = 'suspended' AND r.is_suspended = true)
   );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_user_id uuid,
  p_plan text DEFAULT NULL,
  p_days integer DEFAULT 30,
  p_is_suspended boolean DEFAULT NULL,
  p_custom_limit integer DEFAULT NULL,
  p_reset_onboarding boolean DEFAULT false,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expires timestamptz;
BEGIN
  PERFORM public.assert_is_admin();

  IF p_plan = 'pro' THEN
    IF p_days IS NOT NULL AND p_days > 0 THEN
      v_expires := now() + make_interval(days => p_days);
    ELSE
      v_expires := NULL; -- Cortesia sem expiração
    END IF;

    UPDATE public.profiles
       SET plan = 'pro',
           plan_expires_at = v_expires,
           updated_at = now()
     WHERE id = p_user_id;
  ELSIF p_plan = 'free' THEN
    UPDATE public.profiles
       SET plan = 'free',
           plan_expires_at = NULL,
           updated_at = now()
     WHERE id = p_user_id;
  END IF;

  UPDATE public.profiles
     SET is_suspended = COALESCE(p_is_suspended, is_suspended),
         custom_monthly_limit = p_custom_limit,
         onboarding_completed = CASE WHEN p_reset_onboarding THEN false ELSE onboarding_completed END,
         plan_notes = COALESCE(p_notes, plan_notes),
         updated_at = now()
   WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_app_config(p_config jsonb)
RETURNS public.app_config
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.app_config;
BEGIN
  PERFORM public.assert_is_admin();

  UPDATE public.app_config
     SET free_monthly_limit = COALESCE((p_config->>'free_monthly_limit')::integer, free_monthly_limit),
         pro_price_brl = COALESCE((p_config->>'pro_price_brl')::numeric, pro_price_brl),
         checkout_url = COALESCE(NULLIF(p_config->>'checkout_url', ''), checkout_url),
         support_whatsapp = COALESCE(NULLIF(p_config->>'support_whatsapp', ''), support_whatsapp),
         categories = COALESCE(p_config->'categories', categories),
         global_banner_enabled = COALESCE((p_config->>'global_banner_enabled')::boolean, global_banner_enabled),
         global_banner_text = COALESCE(p_config->>'global_banner_text', global_banner_text),
         global_banner_url = COALESCE(p_config->>'global_banner_url', global_banner_url),
         updated_at = now()
   WHERE id = 1
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_template(
  p_id uuid DEFAULT NULL,
  p_category text DEFAULT 'Outro',
  p_name text DEFAULT '',
  p_description text DEFAULT '',
  p_price numeric DEFAULT 0,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 0
)
RETURNS public.catalog_templates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.catalog_templates;
BEGIN
  PERFORM public.assert_is_admin();

  IF p_id IS NOT NULL THEN
    UPDATE public.catalog_templates
       SET category = p_category,
           name = p_name,
           description = COALESCE(p_description, ''),
           suggested_price = COALESCE(p_price, 0),
           is_active = COALESCE(p_is_active, true),
           sort_order = COALESCE(p_sort_order, 0)
     WHERE id = p_id
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.catalog_templates (category, name, description, suggested_price, is_active, sort_order)
    VALUES (p_category, p_name, COALESCE(p_description, ''), COALESCE(p_price, 0), COALESCE(p_is_active, true), COALESCE(p_sort_order, 0))
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_template(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_is_admin();
  DELETE FROM public.catalog_templates WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_logs()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_errors jsonb := '[]'::jsonb;
  v_webhooks jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb)
    INTO v_errors
    FROM (
      SELECT s.*, p.owner_name, p.email
        FROM public.system_logs s
        LEFT JOIN public.profiles p ON p.id = s.user_id
       ORDER BY s.created_at DESC
       LIMIT 80
    ) e;

  SELECT COALESCE(jsonb_agg(w), '[]'::jsonb)
    INTO v_webhooks
    FROM (
      SELECT *
        FROM public.webhook_logs
       ORDER BY created_at DESC
       LIMIT 80
    ) w;

  RETURN jsonb_build_object('errors', v_errors, 'webhooks', v_webhooks);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_log(
  p_log_id uuid,
  p_resolved boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_is_admin();
  UPDATE public.system_logs SET resolved = p_resolved WHERE id = p_log_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reconcile_webhook(
  p_webhook_id uuid,
  p_target_user_id uuid,
  p_days integer DEFAULT 30
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id text;
  v_provider text;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT customer_id, provider INTO v_cust_id, v_provider
    FROM public.webhook_logs
   WHERE id = p_webhook_id;

  UPDATE public.profiles
     SET plan = 'pro',
         plan_expires_at = now() + make_interval(days => COALESCE(p_days, 30)),
         abacate_customer_id = CASE WHEN v_provider = 'abacatepay' AND v_cust_id IS NOT NULL THEN v_cust_id ELSE abacate_customer_id END,
         asaas_customer_id = CASE WHEN v_provider = 'asaas' AND v_cust_id IS NOT NULL THEN v_cust_id ELSE asaas_customer_id END,
         updated_at = now()
   WHERE id = p_target_user_id;

  UPDATE public.webhook_logs
     SET matched_user_id = p_target_user_id,
         status = 'reconciled'
   WHERE id = p_webhook_id;
END;
$$;

-- Permissões de execução das RPCs para usuários autenticados (a função valida is_admin internamente)
GRANT EXECUTE ON FUNCTION public.admin_get_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user(uuid, text, integer, boolean, integer, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_app_config(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_template(uuid, text, text, text, numeric, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_template(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_logs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_log(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reconcile_webhook(uuid, uuid, integer) TO authenticated;

-- 8. PROMOVER ADMINISTRADOR PRINCIPAL AUTOMATICAMENTE (via auth.users)
INSERT INTO public.profiles (id, email, is_admin)
SELECT id, email, true
FROM auth.users
WHERE lower(email) = lower('kemersoncardozo@gmail.com')
ON CONFLICT (id) DO UPDATE
  SET is_admin = true,
      email = EXCLUDED.email;
