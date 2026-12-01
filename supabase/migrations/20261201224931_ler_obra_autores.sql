-- Devolve a leitura do vínculo entre obra e autor para todos.
--
-- obras, autores, edicoes, generos e obra_generos têm a política "ler ..."
-- (SELECT para todos), mas obra_autores ficou só com a de admin. Com o RLS
-- ligado, quem não é admin lia zero vínculos: o autor sumia da página da obra,
-- da trilha do clube, do acervo da Busca e de todo lugar que junta obra e autor.

DROP POLICY IF EXISTS "ler obra_autores" ON public.obra_autores;
CREATE POLICY "ler obra_autores" ON public.obra_autores
  FOR SELECT USING (true);
