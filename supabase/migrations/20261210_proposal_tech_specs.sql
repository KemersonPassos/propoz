-- =====================================================================
-- 20261210_proposal_tech_specs.sql
--
-- Detalhes técnicos opcionais na proposta: [{ "label": "...", "value": "..." }].
-- Sem mudança de RLS: segue "dono gerencia" e sai na página pública junto com
-- a proposta (get_public_proposal devolve a linha inteira).
-- =====================================================================

ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS tech_specs jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.proposals DROP CONSTRAINT IF EXISTS proposals_tech_specs_valid;
ALTER TABLE public.proposals
  ADD CONSTRAINT proposals_tech_specs_valid CHECK (
    jsonb_typeof(tech_specs) = 'array'
    AND jsonb_array_length(tech_specs) <= 20
    AND length(tech_specs::text) <= 8000
  );
