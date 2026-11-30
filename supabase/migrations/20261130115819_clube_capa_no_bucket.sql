-- Capa do clube como arquivo no bucket Clubes (docs/pagina-publica.md).
--
-- Aplicada no remoto em 30/11/2026 (versão 20261130115819).
--
-- O envio da capa ia para o bucket Geral, que não aceita envio de quem está
-- logado; quando falhava, o app guardava a imagem inteira como texto (data
-- URL) em clubes.imagem_capa_url, com até 350 KB por clube. Isso pesava toda
-- lista de clubes e a página pública, e a prévia de links (WhatsApp) não
-- consegue mostrar imagem guardada assim.
--
-- As 5 capas que existiam foram passadas para arquivos em Clubes/capas/ em
-- 30/11/2026, já reduzidas para até 1200x750, por uma função temporária
-- (migrar-capas-clubes, desativada depois). A partir daqui o app envia a capa
-- para Clubes/capas/<usuario>/ já no tamanho certo.
--
-- Esta migração:
--   - limita o bucket Clubes a imagens JPEG, PNG ou WEBP de até 2 MB (capas e
--     fotos do feed; o app reduz antes de enviar, e o limite barra envio fora
--     do app);
--   - faz o banco recusar capa guardada como texto.

UPDATE storage.buckets
SET file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'Clubes';

ALTER TABLE public.clubes DROP CONSTRAINT IF EXISTS clubes_capa_sem_data_url;
ALTER TABLE public.clubes
  ADD CONSTRAINT clubes_capa_sem_data_url
  CHECK (imagem_capa_url IS NULL OR imagem_capa_url !~* '^data:');
