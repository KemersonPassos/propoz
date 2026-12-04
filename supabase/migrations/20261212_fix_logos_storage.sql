-- =====================================================================
-- 20261212_fix_logos_storage.sql
--
-- Corrige o bucket `logos`: as policies antigas deixavam QUALQUER usuário
-- logado enviar, trocar ou apagar o logo de QUALQUER empresa (só checavam
-- bucket_id). O nome do arquivo é previsível ({user_id}-logo.jpg).
--
-- Agora: cada usuário só mexe no próprio arquivo {auth.uid()}-logo.jpg.
-- Leitura continua pública pela URL (bucket público), que é o que a página
-- do cliente e o PDF usam. A listagem do bucket pela API deixa de ser pública
-- (antes qualquer pessoa listava todos os arquivos = todos os user_id).
-- =====================================================================

-- ---------- 1. Remove as policies abertas ----------
DROP POLICY IF EXISTS "Authenticated users can update logos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload logos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir delete no bucket logos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir update no bucket logos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir upload aos logados" ON storage.objects;
DROP POLICY IF EXISTS "Permitir upload no bucket logos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir alteracao pro dono" ON storage.objects;
DROP POLICY IF EXISTS "Permitir deletar pro dono" ON storage.objects;
DROP POLICY IF EXISTS "Permitir visualizacao publica" ON storage.objects;
DROP POLICY IF EXISTS "Public can read logos" ON storage.objects;

-- ---------- 2. Só o próprio arquivo ----------
DROP POLICY IF EXISTS "logos_owner_select" ON storage.objects;
CREATE POLICY "logos_owner_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'logos' AND name = auth.uid()::text || '-logo.jpg');

DROP POLICY IF EXISTS "logos_owner_insert" ON storage.objects;
CREATE POLICY "logos_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'logos' AND name = auth.uid()::text || '-logo.jpg');

DROP POLICY IF EXISTS "logos_owner_update" ON storage.objects;
CREATE POLICY "logos_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'logos' AND name = auth.uid()::text || '-logo.jpg')
  WITH CHECK (bucket_id = 'logos' AND name = auth.uid()::text || '-logo.jpg');

DROP POLICY IF EXISTS "logos_owner_delete" ON storage.objects;
CREATE POLICY "logos_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'logos' AND name = auth.uid()::text || '-logo.jpg');
