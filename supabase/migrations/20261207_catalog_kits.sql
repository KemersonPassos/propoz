-- =====================================================================
-- 20261207_catalog_kits.sql
--
-- Catálogo do setor com unidades e kits.
--   * catalog_templates ganha: unit, is_kit, components
--   * services ganha: is_kit, components (unit já existia)
--   * components = [{ "name": "...", "qty": 1, "unit": "un" }] (só informativo;
--     o preço do kit é o preço da linha)
--   * admin_upsert_template aceita os campos novos (opcionais; chamadas antigas
--     continuam funcionando e não apagam unidade/kit no UPDATE)
--   * Seed sem duplicar (categoria + nome), nas categorias EXISTENTES.
-- Nenhuma policy muda: catalog_templates segue só leitura pública; services
-- segue "dono gerencia".
-- =====================================================================

-- ---------- 1. Colunas ----------
ALTER TABLE public.catalog_templates
  ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'un',
  ADD COLUMN IF NOT EXISTS is_kit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS components jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS is_kit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS components jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.catalog_templates DROP CONSTRAINT IF EXISTS catalog_templates_components_is_array;
ALTER TABLE public.catalog_templates
  ADD CONSTRAINT catalog_templates_components_is_array CHECK (jsonb_typeof(components) = 'array');

ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_components_is_array;
ALTER TABLE public.services
  ADD CONSTRAINT services_components_is_array CHECK (jsonb_typeof(components) = 'array');

-- ---------- 2. RPC do admin ----------
-- Troca a assinatura (7 -> 10 parâmetros). Precisa DROP: duas versões com
-- defaults deixariam a chamada do admin.tsx ambígua.
DROP FUNCTION IF EXISTS public.admin_upsert_template(uuid, text, text, text, numeric, boolean, integer);

CREATE OR REPLACE FUNCTION public.admin_upsert_template(
  p_id uuid DEFAULT NULL,
  p_category text DEFAULT 'Outro',
  p_name text DEFAULT '',
  p_description text DEFAULT '',
  p_price numeric DEFAULT 0,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 0,
  p_unit text DEFAULT NULL,
  p_is_kit boolean DEFAULT NULL,
  p_components jsonb DEFAULT NULL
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

  IF p_components IS NOT NULL AND jsonb_typeof(p_components) <> 'array' THEN
    RAISE EXCEPTION 'components precisa ser uma lista';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.catalog_templates
       SET category = p_category,
           name = p_name,
           description = COALESCE(p_description, ''),
           suggested_price = COALESCE(p_price, 0),
           is_active = COALESCE(p_is_active, true),
           sort_order = COALESCE(p_sort_order, 0),
           unit = COALESCE(NULLIF(trim(p_unit), ''), unit),
           is_kit = COALESCE(p_is_kit, is_kit),
           components = COALESCE(p_components, components)
     WHERE id = p_id
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.catalog_templates
      (category, name, description, suggested_price, is_active, sort_order, unit, is_kit, components)
    VALUES
      (p_category, p_name, COALESCE(p_description, ''), COALESCE(p_price, 0),
       COALESCE(p_is_active, true), COALESCE(p_sort_order, 0),
       COALESCE(NULLIF(trim(p_unit), ''), 'un'), COALESCE(p_is_kit, false),
       COALESCE(p_components, '[]'::jsonb))
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_template(uuid, text, text, text, numeric, boolean, integer, text, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_template(uuid, text, text, text, numeric, boolean, integer, text, boolean, jsonb) TO authenticated;

-- ---------- 3. Unidades dos 11 itens que já existem ----------
UPDATE public.catalog_templates SET unit = 'm'
 WHERE category = 'CFTV' AND name = 'Cabeamento coaxial' AND unit = 'un';
UPDATE public.catalog_templates SET unit = 'ponto'
 WHERE category = 'Redes' AND name = 'Ponto de Rede Cat6' AND unit = 'un';
UPDATE public.catalog_templates SET unit = 'ponto'
 WHERE category = 'Elétrica' AND name = 'Ponto Elétrico / Tomada' AND unit = 'un';

-- ---------- 4. Seed novo (sem duplicar por categoria + nome) ----------
INSERT INTO public.catalog_templates
  (category, name, description, suggested_price, sort_order, unit, is_kit, components)
SELECT v.category, v.name, v.description, v.price, v.sort_order, v.unit, v.is_kit, v.components::jsonb
  FROM (VALUES
    -- CFTV
    ('CFTV', 'Kit 4 câmeras instalado', 'Câmeras, DVR, HD, fontes, conectores e mão de obra', 1890, 12, 'kit', true,
     '[{"name":"Câmera HD 1080p","qty":4,"unit":"un"},{"name":"DVR 4 canais","qty":1,"unit":"un"},{"name":"HD 1TB para gravação","qty":1,"unit":"un"},{"name":"Fonte 12V","qty":4,"unit":"un"},{"name":"Conectores BNC/P4","qty":8,"unit":"un"},{"name":"Mão de obra de instalação","qty":1,"unit":"serviço"}]'),
    ('CFTV', 'Kit 8 câmeras instalado', 'Câmeras, DVR, HD, fontes, conectores e mão de obra', 3490, 13, 'kit', true,
     '[{"name":"Câmera HD 1080p","qty":8,"unit":"un"},{"name":"DVR 8 canais","qty":1,"unit":"un"},{"name":"HD 2TB para gravação","qty":1,"unit":"un"},{"name":"Fonte 12V","qty":8,"unit":"un"},{"name":"Conectores BNC/P4","qty":16,"unit":"un"},{"name":"Mão de obra de instalação","qty":1,"unit":"serviço"}]'),
    ('CFTV', 'Câmera adicional instalada', 'Câmera, fixação, conectores e configuração', 290, 14, 'un', false, '[]'),
    ('CFTV', 'Cabo coaxial/UTP', 'Passagem de cabo por metro', 6, 15, 'm', false, '[]'),
    ('CFTV', 'HD para gravação', 'Instalação e formatação no DVR/NVR', 450, 16, 'un', false, '[]'),
    ('CFTV', 'Configuração de acesso remoto no celular', 'App no celular do cliente com acesso às câmeras', 80, 17, 'un', false, '[]'),
    -- Redes
    ('Redes', 'Kit rack 6U organizado', 'Rack, patch panel, organizador e mão de obra', 1290, 18, 'kit', true,
     '[{"name":"Rack 6U","qty":1,"unit":"un"},{"name":"Patch panel 24 portas","qty":1,"unit":"un"},{"name":"Organizador de cabos","qty":1,"unit":"un"},{"name":"Mão de obra de montagem e organização","qty":1,"unit":"serviço"}]'),
    ('Redes', 'Access point instalado e configurado', 'Fixação, cabeamento e configuração do Wi-Fi', 250, 19, 'un', false, '[]'),
    ('Redes', 'Certificação/teste de ponto', 'Teste com relatório por ponto de rede', 25, 20, 'ponto', false, '[]'),
    -- Automação
    ('Automação', 'Kit casa inteligente básico', 'Hub, 3 interruptores e configuração no app', 1190, 21, 'kit', true,
     '[{"name":"Hub/central de automação","qty":1,"unit":"un"},{"name":"Interruptor inteligente","qty":3,"unit":"un"},{"name":"Configuração no app","qty":1,"unit":"serviço"}]'),
    ('Automação', 'Fechadura digital instalada', 'Instalação, ajuste da porta e cadastro de acessos', 350, 22, 'un', false, '[]'),
    ('Automação', 'Configuração de cenas/rotinas', 'Cenas e rotinas no app do cliente', 150, 23, 'un', false, '[]'),
    -- Elétrica
    ('Elétrica', 'Ponto de tomada/interruptor', 'Instalação com acabamento', 90, 24, 'ponto', false, '[]'),
    ('Elétrica', 'Troca de disjuntor', 'Substituição e teste do circuito', 80, 25, 'un', false, '[]'),
    ('Elétrica', 'Instalação de quadro de distribuição', 'Montagem, identificação dos circuitos e testes', 650, 26, 'un', false, '[]'),
    ('Elétrica', 'Visita técnica', 'Avaliação no local e orçamento', 100, 27, 'un', false, '[]')
  ) AS v(category, name, description, price, sort_order, unit, is_kit, components)
 WHERE NOT EXISTS (
   SELECT 1 FROM public.catalog_templates t
    WHERE lower(t.category) = lower(v.category)
      AND lower(t.name) = lower(v.name)
 );
