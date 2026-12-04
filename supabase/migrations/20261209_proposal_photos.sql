-- =====================================================================
-- 20261209_proposal_photos.sql
--
-- Fotos do local na proposta (até 4).
--   * proposals.photos = [{ "path": "{user_id}/{proposal_id}/{uuid}.jpg", "caption": "..." }]
--   * Bucket proposal-photos: leitura pública por URL (o cliente vê na página da
--     proposta), caminho com UUIDs = não adivinhável. Sem policy de SELECT
--     pública: ninguém lista o bucket pela API.
--   * Escrita/remoção só na pasta do próprio usuário E de uma proposta dele.
--   * CHECK garante que proposals.photos só aponta para arquivos da própria
--     proposta (não dá para "pegar emprestada" a foto de outra pessoa).
--   * get_public_proposal já devolve a linha inteira (to_jsonb), então as
--     fotos vão junto sem mudar a função.
-- =====================================================================

-- ---------- 1. Coluna + validação ----------
ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS photos jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.proposal_photos_valid(p_photos jsonb, p_user_id uuid, p_proposal_id uuid)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_photos) = 'array'
     AND jsonb_array_length(p_photos) <= 4
     AND NOT EXISTS (
       SELECT 1
         FROM jsonb_array_elements(p_photos) AS e(item)
        WHERE jsonb_typeof(e.item) <> 'object'
           OR NOT (
                (e.item ->> 'path') ~ ('^' || p_user_id::text || '/' || p_proposal_id::text
                                       || '/[0-9a-f-]{36}\.jpg$')
              )
           OR length(COALESCE(e.item ->> 'caption', '')) > 140
     );
$$;

ALTER TABLE public.proposals DROP CONSTRAINT IF EXISTS proposals_photos_valid;
ALTER TABLE public.proposals
  ADD CONSTRAINT proposals_photos_valid CHECK (public.proposal_photos_valid(photos, user_id, id));

-- ---------- 2. Bucket ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('proposal-photos', 'proposal-photos', true, 3145728, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ---------- 3. Policies de storage ----------
-- Pasta 1 = auth.uid(); pasta 2 = id de uma proposta do próprio usuário.
DROP POLICY IF EXISTS "proposal_photos_owner_select" ON storage.objects;
CREATE POLICY "proposal_photos_owner_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'proposal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "proposal_photos_owner_insert" ON storage.objects;
CREATE POLICY "proposal_photos_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'proposal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.proposals p
       WHERE p.id::text = (storage.foldername(name))[2]
         AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "proposal_photos_owner_update" ON storage.objects;
CREATE POLICY "proposal_photos_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'proposal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'proposal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "proposal_photos_owner_delete" ON storage.objects;
CREATE POLICY "proposal_photos_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'proposal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
