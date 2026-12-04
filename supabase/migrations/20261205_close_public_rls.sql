-- =====================================================================
-- 20261205_close_public_rls.sql
--
-- Aplicar SÓ depois que o app/site com as RPCs (20261204) estiver no ar:
-- a versão antiga da página pública lê `proposals`/`profiles` direto como anônimo.
-- Remove policies abertas que deixavam QUALQUER visitante anônimo
-- listar/alterar TODAS as propostas e ler TODOS os perfis.
-- =====================================================================

-- ---------- 3. Fechar policies abertas ----------
-- Qualquer anônimo podia dar UPDATE em qualquer proposta (qualquer coluna).
DROP POLICY IF EXISTS "Permitir acompanhamento publico de leitura" ON public.proposals;
-- Qualquer anônimo podia listar TODAS as propostas de todos os usuários.
DROP POLICY IF EXISTS "Clientes veem via link" ON public.proposals;
-- Policy duplicada do dono (mantida "Dono gerencia suas propostas"); recria com WITH CHECK.
DROP POLICY IF EXISTS "Dono pode gerenciar suas propostas" ON public.proposals;
DROP POLICY IF EXISTS "Dono gerencia suas propostas" ON public.proposals;
CREATE POLICY "Dono gerencia suas propostas" ON public.proposals
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Perfis (e-mail, telefone, plano) estavam legíveis por qualquer pessoa.
-- A página pública agora recebe só os campos necessários via get_public_proposal.
DROP POLICY IF EXISTS "Perfis são visíveis publicamente" ON public.profiles;
DROP POLICY IF EXISTS "Permite ver perfil" ON public.profiles;

-- Tabelas sem RLS (legado, não usadas pelo app): liga RLS sem policies = sem acesso via API.
ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposal_items ENABLE ROW LEVEL SECURITY;
