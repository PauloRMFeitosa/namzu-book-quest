-- Cargas do acervo pelo Admin (docs/importacao-acervo.md).
-- O admin escolhe editora, autor e gênero (todos opcionais); a carga põe os
-- livros encontrados no Open Library na fila da importação, com prioridade
-- sobre a lista geral de mais lidos.

CREATE TABLE IF NOT EXISTS public.acervo_cargas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  editora text,
  autor text,
  genero text,
  encontrados integer NOT NULL DEFAULT 0,
  com_edicao_brasileira integer NOT NULL DEFAULT 0,
  ja_no_catalogo integer NOT NULL DEFAULT 0,
  enfileirados integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.acervo_cargas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê as cargas do acervo" ON public.acervo_cargas;
CREATE POLICY "Admin lê as cargas do acervo" ON public.acervo_cargas
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

ALTER TABLE public.acervo_candidatos
  ADD COLUMN IF NOT EXISTS carga_id uuid REFERENCES public.acervo_cargas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS prioridade integer NOT NULL DEFAULT 0;

-- A fila é lida por prioridade (cargas do Admin primeiro) e depois pelos mais lidos.
DROP INDEX IF EXISTS public.acervo_candidatos_pendentes_idx;
CREATE INDEX IF NOT EXISTS acervo_candidatos_pendentes_idx
  ON public.acervo_candidatos (prioridade DESC, leituras DESC) WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS acervo_candidatos_carga_idx ON public.acervo_candidatos (carga_id);

-- Andamento de cada carga, para a lista do Admin.
CREATE OR REPLACE VIEW public.admin_acervo_cargas
WITH (security_invoker = true) AS
SELECT
  c.id, c.editora, c.autor, c.genero, c.encontrados, c.com_edicao_brasileira,
  c.ja_no_catalogo, c.enfileirados, c.criado_em,
  count(*) FILTER (WHERE a.status = 'pendente')::integer AS pendentes,
  count(*) FILTER (WHERE a.status = 'importado')::integer AS importados,
  count(*) FILTER (WHERE a.status = 'ja_existe')::integer AS ja_existentes,
  count(*) FILTER (WHERE a.status IN ('incompleto', 'nao_encontrado'))::integer AS recusados,
  count(*) FILTER (WHERE a.status = 'erro')::integer AS erros
FROM public.acervo_cargas c
LEFT JOIN public.acervo_candidatos a ON a.carga_id = c.id
GROUP BY c.id;

REVOKE ALL ON public.admin_acervo_cargas FROM anon, PUBLIC;
GRANT SELECT ON public.admin_acervo_cargas TO authenticated;
