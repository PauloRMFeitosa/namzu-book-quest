-- Grades do Admin (src/pages/admin/components/GradeAdmin.tsx).
-- Livros e autores passam de mil registros e crescem com a importação diária
-- do acervo, então a grade pagina, ordena e busca no banco. Estas views dão as
-- colunas calculadas (autor principal, número de edições e de obras) para
-- ordenar e filtrar no PostgREST.
--
-- security_invoker: a view respeita o RLS das tabelas de quem consulta.

CREATE OR REPLACE VIEW public.admin_obras
WITH (security_invoker = true) AS
SELECT
  o.id,
  o.titulo_original,
  o.titulo_ordenacao,
  o.ano_primeira_publicacao,
  o.idioma_original,
  o.capa_padrao_url,
  o.metadata_source,
  o.created_at,
  principal.nome_completo AS autor_principal,
  principal.nome_ordenacao AS autor_ordenacao,
  (SELECT count(*) FROM public.edicoes e WHERE e.obra_id = o.id)::integer AS qtd_edicoes
FROM public.obras o
LEFT JOIN LATERAL (
  SELECT a.nome_completo, a.nome_ordenacao
  FROM public.obra_autores oa
  JOIN public.autores a ON a.id = oa.autor_id
  WHERE oa.obra_id = o.id
  ORDER BY oa.ordem NULLS LAST, a.nome_ordenacao
  LIMIT 1
) principal ON true;

CREATE OR REPLACE VIEW public.admin_autores
WITH (security_invoker = true) AS
SELECT
  a.id,
  a.nome_completo,
  a.nome_ordenacao,
  a.nacionalidade,
  a.data_nascimento,
  a.data_falecimento,
  a.foto_url,
  a.descricao,
  a.status_conciliacao,
  (SELECT count(*) FROM public.obra_autores oa WHERE oa.autor_id = a.id)::integer AS qtd_obras
FROM public.autores a;

REVOKE ALL ON public.admin_obras, public.admin_autores FROM anon, PUBLIC;
GRANT SELECT ON public.admin_obras, public.admin_autores TO authenticated;
