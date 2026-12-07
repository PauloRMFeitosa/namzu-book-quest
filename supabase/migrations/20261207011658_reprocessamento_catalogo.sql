-- Reprocessamento do catálogo (docs/reprocessamento-catalogo.md).
-- O admin escolhe o que falta nas obras (gênero, sinopse, capa, ano, páginas),
-- a faixa de qualidade e as fontes (Google Books, Open Library, Wikipedia, nessa
-- ordem). As obras entram numa fila e a Edge Function reprocessar-catalogo
-- preenche o que falta, registrando o que cada fonte trouxe.

-- ── 0. Idioma original conferido ──
-- Toda obra nasce como pt-BR, inclusive as traduzidas. A Wikipedia (Wikidata)
-- confere o idioma original; a data fica aqui para a obra não ser conferida de novo.
ALTER TABLE public.obras ADD COLUMN IF NOT EXISTS idioma_conferido_em timestamptz;
UPDATE public.obras SET idioma_original = 'pt-BR' WHERE idioma_original IN ('pt', 'pr-BR');

-- ── 1. Qualidade de cada obra (mesma régua da Saúde do catálogo) ──
-- Nota de 0 a 100: título 10, sinopse 25, capa 20, idioma 10, ano 10, gênero 25.
-- security_invoker: a view respeita o RLS das tabelas de quem consulta.
CREATE OR REPLACE VIEW public.admin_obras_qualidade
WITH (security_invoker = true) AS
SELECT
  n.*,
  CASE
    WHEN n.nota >= 90 THEN 'excelente'
    WHEN n.nota >= 70 THEN 'bom'
    WHEN n.nota >= 50 THEN 'regular'
    ELSE 'ruim'
  END AS faixa
FROM (
  SELECT
    b.*,
    (CASE WHEN b.tem_titulo THEN 10 ELSE 0 END
     + CASE WHEN b.tem_sinopse THEN 25 ELSE 0 END
     + CASE WHEN b.tem_capa THEN 20 ELSE 0 END
     + CASE WHEN b.tem_idioma THEN 10 ELSE 0 END
     + CASE WHEN b.tem_ano THEN 10 ELSE 0 END
     + CASE WHEN b.tem_genero THEN 25 ELSE 0 END) AS nota
  FROM (
    SELECT
      o.id,
      o.titulo_original,
      o.capa_padrao_url,
      o.metadata_source,
      o.metadata_checked_at,
      o.created_at,
      (SELECT a.nome_completo
         FROM public.obra_autores oa
         JOIN public.autores a ON a.id = oa.autor_id
        WHERE oa.obra_id = o.id
        ORDER BY oa.ordem NULLS LAST, a.nome_ordenacao
        LIMIT 1) AS autor_principal,
      length(trim(coalesce(o.titulo_original, ''))) > 0 AS tem_titulo,
      length(trim(coalesce(o.sinopse_padrao, ''))) >= 40 AS tem_sinopse,
      length(trim(coalesce(o.capa_padrao_url, ''))) > 0 AS tem_capa,
      length(trim(coalesce(o.idioma_original, ''))) > 0 AS tem_idioma,
      o.ano_primeira_publicacao IS NOT NULL AS tem_ano,
      EXISTS (SELECT 1 FROM public.obra_generos og WHERE og.obra_id = o.id) AS tem_genero,
      EXISTS (SELECT 1 FROM public.edicoes e WHERE e.obra_id = o.id AND e.num_paginas > 0) AS tem_paginas,
      EXISTS (SELECT 1 FROM public.edicoes e WHERE e.obra_id = o.id AND e.isbn_13 ~ '^\d{13}$') AS tem_isbn,
      EXISTS (SELECT 1 FROM public.obra_autores oa WHERE oa.obra_id = o.id) AS tem_autor,
      -- Só o que está como português precisa de conferência.
      (o.idioma_conferido_em IS NOT NULL OR o.idioma_original NOT ILIKE 'pt%') AS idioma_conferido
    FROM public.obras o
  ) b
) n;

-- Resumo do catálogo inteiro, numa linha (a tela não precisa baixar as obras).
CREATE OR REPLACE VIEW public.admin_saude_catalogo
WITH (security_invoker = true) AS
SELECT
  count(*)::integer AS total,
  count(*) FILTER (WHERE NOT tem_genero)::integer AS sem_genero,
  count(*) FILTER (WHERE NOT tem_sinopse)::integer AS sem_sinopse,
  count(*) FILTER (WHERE NOT tem_capa)::integer AS sem_capa,
  count(*) FILTER (WHERE NOT tem_ano)::integer AS sem_ano,
  count(*) FILTER (WHERE NOT tem_idioma)::integer AS sem_idioma,
  count(*) FILTER (WHERE NOT tem_paginas)::integer AS sem_paginas,
  count(*) FILTER (WHERE NOT tem_isbn)::integer AS sem_isbn,
  count(*) FILTER (WHERE NOT tem_autor)::integer AS sem_autor,
  count(*) FILTER (WHERE NOT idioma_conferido)::integer AS idioma_nao_conferido,
  coalesce(round(avg(nota)), 0)::integer AS nota_media,
  count(*) FILTER (WHERE faixa = 'excelente')::integer AS excelente,
  count(*) FILTER (WHERE faixa = 'bom')::integer AS bom,
  count(*) FILTER (WHERE faixa = 'regular')::integer AS regular,
  count(*) FILTER (WHERE faixa = 'ruim')::integer AS ruim,
  count(*) FILTER (WHERE metadata_source = 'google_books')::integer AS origem_google,
  count(*) FILTER (WHERE metadata_source = 'open_library')::integer AS origem_open_library,
  count(*) FILTER (WHERE metadata_source IN ('wikidata', 'wikipedia'))::integer AS origem_wikipedia,
  count(*) FILTER (WHERE metadata_source IS NULL OR metadata_source = 'manual')::integer AS origem_manual
FROM public.admin_obras_qualidade;

REVOKE ALL ON public.admin_obras_qualidade, public.admin_saude_catalogo FROM anon, PUBLIC;
GRANT SELECT ON public.admin_obras_qualidade, public.admin_saude_catalogo TO authenticated;

-- ── 2. Execuções e fila ──
CREATE TABLE IF NOT EXISTS public.reprocessamento_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 'obra': reprocessamento de uma obra só, pedido na página dela
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'automatica', 'obra')),
  lacunas text[] NOT NULL,
  faixas text[] NOT NULL DEFAULT '{}',
  fontes text[] NOT NULL,
  status text NOT NULL DEFAULT 'em_andamento'
    CHECK (status IN ('em_andamento', 'pausada', 'concluida', 'cancelada')),
  -- 'manual' (o admin pausou) ou 'cota_google' (a cota do dia acabou)
  motivo_pausa text CHECK (motivo_pausa IN ('manual', 'cota_google')),
  total integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  terminado_em timestamptz
);
ALTER TABLE public.reprocessamento_execucoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê os reprocessamentos" ON public.reprocessamento_execucoes;
CREATE POLICY "Admin lê os reprocessamentos" ON public.reprocessamento_execucoes
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE IF NOT EXISTS public.reprocessamento_itens (
  execucao_id uuid NOT NULL REFERENCES public.reprocessamento_execucoes(id) ON DELETE CASCADE,
  obra_id uuid NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'processando', 'melhorou', 'sem_mudanca', 'erro')),
  -- campos que faltavam quando a obra entrou na fila: generos, sinopse, capa, ano,
  -- paginas, autores, isbn, idioma
  faltava text[] NOT NULL DEFAULT '{}',
  -- campo preenchido -> fonte que trouxe, ex.: {"sinopse": "open_library"}
  preencheu jsonb NOT NULL DEFAULT '{}'::jsonb,
  consultou text[] NOT NULL DEFAULT '{}',
  nota_antes integer,
  nota_depois integer,
  observacao text,
  pego_em timestamptz,
  processado_em timestamptz,
  PRIMARY KEY (execucao_id, obra_id)
);
CREATE INDEX IF NOT EXISTS reprocessamento_itens_fila_idx
  ON public.reprocessamento_itens (execucao_id, status);
CREATE INDEX IF NOT EXISTS reprocessamento_itens_obra_idx
  ON public.reprocessamento_itens (obra_id, processado_em DESC);
ALTER TABLE public.reprocessamento_itens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê os itens do reprocessamento" ON public.reprocessamento_itens;
CREATE POLICY "Admin lê os itens do reprocessamento" ON public.reprocessamento_itens
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Andamento de cada execução, para a lista e a página de acompanhamento.
CREATE OR REPLACE VIEW public.admin_reprocessamento_execucoes
WITH (security_invoker = true) AS
SELECT
  e.id, e.origem, e.lacunas, e.faixas, e.fontes, e.status, e.motivo_pausa, e.total,
  e.criado_em, e.atualizado_em, e.terminado_em,
  count(*) FILTER (WHERE i.status IN ('pendente', 'processando'))::integer AS pendentes,
  count(*) FILTER (WHERE i.status = 'melhorou')::integer AS melhoraram,
  count(*) FILTER (WHERE i.status = 'sem_mudanca')::integer AS sem_mudanca,
  count(*) FILTER (WHERE i.status = 'erro')::integer AS erros,
  count(*) FILTER (WHERE i.preencheu ? 'generos')::integer AS generos_preenchidos,
  count(*) FILTER (WHERE i.preencheu ? 'sinopse')::integer AS sinopses_preenchidas,
  count(*) FILTER (WHERE i.preencheu ? 'capa')::integer AS capas_preenchidas,
  count(*) FILTER (WHERE i.preencheu ? 'ano')::integer AS anos_preenchidos,
  count(*) FILTER (WHERE i.preencheu ? 'paginas')::integer AS paginas_preenchidas,
  count(*) FILTER (WHERE i.preencheu ? 'autores')::integer AS autores_preenchidos,
  count(*) FILTER (WHERE i.preencheu ? 'isbn')::integer AS isbns_preenchidos,
  count(*) FILTER (WHERE i.preencheu ? 'idioma')::integer AS idiomas_corrigidos
FROM public.reprocessamento_execucoes e
LEFT JOIN public.reprocessamento_itens i ON i.execucao_id = e.id
GROUP BY e.id;

REVOKE ALL ON public.admin_reprocessamento_execucoes FROM anon, PUBLIC;
GRANT SELECT ON public.admin_reprocessamento_execucoes TO authenticated;

-- ── 3. Quais obras entram ──
-- Obra entra quando falta pelo menos um dos campos pedidos e a nota está numa
-- das faixas (sem faixa escolhida, valem todas). Ficam de fora a obra que já
-- está na fila de outra execução aberta e, com p_pular_recentes, a obra que uma
-- execução igual ou mais ampla tentou nos últimos 30 dias sem achar nada.
CREATE OR REPLACE FUNCTION public.reprocessamento_obras_alvo(
  p_lacunas text[],
  p_faixas text[],
  p_fontes text[],
  p_pular_recentes boolean
)
RETURNS SETOF public.admin_obras_qualidade
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT q.*
  FROM public.admin_obras_qualidade q
  WHERE (
      ('sem_genero' = ANY(p_lacunas) AND NOT q.tem_genero)
      OR ('sem_sinopse' = ANY(p_lacunas) AND NOT q.tem_sinopse)
      OR ('sem_capa' = ANY(p_lacunas) AND NOT q.tem_capa)
      OR ('sem_ano' = ANY(p_lacunas) AND NOT q.tem_ano)
      OR ('sem_paginas' = ANY(p_lacunas) AND NOT q.tem_paginas)
      OR ('sem_autor' = ANY(p_lacunas) AND NOT q.tem_autor)
      OR ('sem_isbn' = ANY(p_lacunas) AND NOT q.tem_isbn)
      OR ('idioma_nao_conferido' = ANY(p_lacunas) AND NOT q.idioma_conferido)
    )
    AND (coalesce(cardinality(p_faixas), 0) = 0 OR q.faixa = ANY(p_faixas))
    AND NOT EXISTS (
      SELECT 1
      FROM public.reprocessamento_itens i
      JOIN public.reprocessamento_execucoes e ON e.id = i.execucao_id
      WHERE i.obra_id = q.id
        AND i.status IN ('pendente', 'processando')
        AND e.status IN ('em_andamento', 'pausada')
    )
    AND NOT (
      p_pular_recentes AND EXISTS (
        SELECT 1
        FROM public.reprocessamento_itens i
        JOIN public.reprocessamento_execucoes e ON e.id = i.execucao_id
        WHERE i.obra_id = q.id
          AND i.status = 'sem_mudanca'
          AND i.processado_em > now() - interval '30 days'
          AND e.fontes @> p_fontes
          AND e.lacunas @> p_lacunas
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.reprocessamento_validar_pedido(p_lacunas text[], p_faixas text[], p_fontes text[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(cardinality(p_lacunas), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha pelo menos uma coisa para melhorar.';
  END IF;
  IF NOT p_lacunas <@ ARRAY['sem_genero', 'sem_sinopse', 'sem_capa', 'sem_ano', 'sem_paginas',
                            'sem_autor', 'sem_isbn', 'idioma_nao_conferido'] THEN
    RAISE EXCEPTION 'Lacuna desconhecida.';
  END IF;
  IF NOT coalesce(p_faixas, '{}') <@ ARRAY['excelente', 'bom', 'regular', 'ruim'] THEN
    RAISE EXCEPTION 'Faixa de qualidade desconhecida.';
  END IF;
  IF coalesce(cardinality(p_fontes), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha pelo menos uma fonte.';
  END IF;
  IF NOT p_fontes <@ ARRAY['google_books', 'open_library', 'wikipedia'] THEN
    RAISE EXCEPTION 'Fonte desconhecida.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.reprocessamento_obras_alvo(text[], text[], text[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reprocessamento_validar_pedido(text[], text[], text[]) FROM PUBLIC, anon, authenticated;

-- Prévia para a página "Novo reprocessamento": quantas obras entram e uma amostra.
CREATE OR REPLACE FUNCTION public.admin_previa_reprocessamento(
  p_lacunas text[],
  p_faixas text[],
  p_fontes text[],
  p_pular_recentes boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  PERFORM public.reprocessamento_validar_pedido(p_lacunas, p_faixas, p_fontes);

  WITH alvo AS (
    SELECT * FROM public.reprocessamento_obras_alvo(p_lacunas, coalesce(p_faixas, '{}'), p_fontes, p_pular_recentes)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM alvo),
    'sem_isbn', (SELECT count(*) FROM alvo WHERE NOT tem_isbn),
    'sem_genero', (SELECT count(*) FROM alvo WHERE NOT tem_genero),
    'sem_sinopse', (SELECT count(*) FROM alvo WHERE NOT tem_sinopse),
    'sem_capa', (SELECT count(*) FROM alvo WHERE NOT tem_capa),
    'sem_ano', (SELECT count(*) FROM alvo WHERE NOT tem_ano),
    'sem_paginas', (SELECT count(*) FROM alvo WHERE NOT tem_paginas),
    'sem_autor', (SELECT count(*) FROM alvo WHERE NOT tem_autor),
    'idioma_nao_conferido', (SELECT count(*) FROM alvo WHERE NOT idioma_conferido),
    'amostra', coalesce((
      SELECT jsonb_agg(to_jsonb(a))
      FROM (
        SELECT id, titulo_original, capa_padrao_url, autor_principal, nota,
               tem_genero, tem_sinopse, tem_capa, tem_ano, tem_paginas
        FROM alvo ORDER BY nota, titulo_original LIMIT 8
      ) a
    ), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END;
$$;

-- O que falta numa obra, com os nomes dos campos usados na fila.
CREATE OR REPLACE FUNCTION public.reprocessamento_faltas(q public.admin_obras_qualidade)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN NOT q.tem_genero THEN 'generos' END,
    CASE WHEN NOT q.tem_sinopse THEN 'sinopse' END,
    CASE WHEN NOT q.tem_capa THEN 'capa' END,
    CASE WHEN NOT q.tem_ano THEN 'ano' END,
    CASE WHEN NOT q.tem_paginas THEN 'paginas' END,
    CASE WHEN NOT q.tem_autor THEN 'autores' END,
    CASE WHEN NOT q.tem_isbn THEN 'isbn' END,
    CASE WHEN NOT q.idioma_conferido THEN 'idioma' END
  ], NULL);
$$;
REVOKE ALL ON FUNCTION public.reprocessamento_faltas(public.admin_obras_qualidade) FROM PUBLIC, anon, authenticated;

-- Cria a execução e põe as obras na fila, das piores notas para as melhores.
CREATE OR REPLACE FUNCTION public.reprocessamento_criar(
  p_lacunas text[],
  p_faixas text[],
  p_fontes text[],
  p_pular_recentes boolean,
  p_limite integer,
  p_origem text,
  p_usuario uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_total integer;
BEGIN
  PERFORM public.reprocessamento_validar_pedido(p_lacunas, p_faixas, p_fontes);

  INSERT INTO public.reprocessamento_execucoes (origem, lacunas, faixas, fontes, criado_por)
  VALUES (p_origem, p_lacunas, coalesce(p_faixas, '{}'), p_fontes, p_usuario)
  RETURNING id INTO v_id;

  INSERT INTO public.reprocessamento_itens (execucao_id, obra_id, titulo, faltava, nota_antes)
  SELECT
    v_id, a.id, a.titulo_original, public.reprocessamento_faltas(a), a.nota
  FROM public.reprocessamento_obras_alvo(p_lacunas, coalesce(p_faixas, '{}'), p_fontes, p_pular_recentes) a
  ORDER BY a.nota, a.titulo_original
  LIMIT p_limite;

  GET DIAGNOSTICS v_total = ROW_COUNT;
  IF v_total = 0 THEN
    DELETE FROM public.reprocessamento_execucoes WHERE id = v_id;
    RETURN NULL;
  END IF;
  UPDATE public.reprocessamento_execucoes SET total = v_total WHERE id = v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.reprocessamento_criar(text[], text[], text[], boolean, integer, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reprocessamento_criar(text[], text[], text[], boolean, integer, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_criar_reprocessamento(
  p_lacunas text[],
  p_faixas text[],
  p_fontes text[],
  p_pular_recentes boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  -- Uma execução aberta por vez: a fila é uma só e a cota do Google também.
  IF EXISTS (SELECT 1 FROM public.reprocessamento_execucoes WHERE status IN ('em_andamento', 'pausada')) THEN
    RAISE EXCEPTION 'Já há um reprocessamento aberto. Espere terminar ou cancele antes de começar outro.';
  END IF;
  v_id := public.reprocessamento_criar(p_lacunas, p_faixas, p_fontes, p_pular_recentes, 5000, 'manual', auth.uid());
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Nenhuma obra para reprocessar com essa escolha.';
  END IF;
  RETURN v_id;
END;
$$;

-- Pausar, continuar, continuar sem o Google e cancelar.
CREATE OR REPLACE FUNCTION public.admin_mudar_reprocessamento(p_id uuid, p_acao text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e public.reprocessamento_execucoes;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  SELECT * INTO e FROM public.reprocessamento_execucoes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reprocessamento não encontrado.';
  END IF;
  IF e.status IN ('concluida', 'cancelada') THEN
    RAISE EXCEPTION 'Esse reprocessamento já terminou.';
  END IF;

  IF p_acao = 'pausar' THEN
    UPDATE public.reprocessamento_execucoes
       SET status = 'pausada', motivo_pausa = 'manual', atualizado_em = now() WHERE id = p_id;
  ELSIF p_acao = 'continuar' THEN
    UPDATE public.reprocessamento_execucoes
       SET status = 'em_andamento', motivo_pausa = NULL, atualizado_em = now() WHERE id = p_id;
  ELSIF p_acao = 'continuar_sem_google' THEN
    IF array_remove(e.fontes, 'google_books') = '{}' THEN
      RAISE EXCEPTION 'O Google Books é a única fonte desse reprocessamento.';
    END IF;
    UPDATE public.reprocessamento_execucoes
       SET fontes = array_remove(fontes, 'google_books'), status = 'em_andamento',
           motivo_pausa = NULL, atualizado_em = now()
     WHERE id = p_id;
  ELSIF p_acao = 'cancelar' THEN
    UPDATE public.reprocessamento_execucoes
       SET status = 'cancelada', motivo_pausa = NULL, atualizado_em = now(), terminado_em = now()
     WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Ação desconhecida.';
  END IF;
  RETURN (SELECT status FROM public.reprocessamento_execucoes WHERE id = p_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_previa_reprocessamento(text[], text[], text[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_criar_reprocessamento(text[], text[], text[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_mudar_reprocessamento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_previa_reprocessamento(text[], text[], text[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_criar_reprocessamento(text[], text[], text[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mudar_reprocessamento(uuid, text) TO authenticated;

-- A Edge Function pega os próximos itens da fila. SKIP LOCKED evita que a tela
-- aberta e o agendador processem a mesma obra; item preso há mais de 5 minutos
-- (execução que caiu no meio) volta para a fila.
CREATE OR REPLACE FUNCTION public.reprocessamento_pegar_itens(p_execucao uuid, p_qtd integer)
RETURNS SETOF public.reprocessamento_itens
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.reprocessamento_itens i
     SET status = 'processando', pego_em = now()
   WHERE (i.execucao_id, i.obra_id) IN (
     SELECT f.execucao_id, f.obra_id
       FROM public.reprocessamento_itens f
      WHERE f.execucao_id = p_execucao
        AND (f.status = 'pendente' OR (f.status = 'processando' AND f.pego_em < now() - interval '5 minutes'))
      ORDER BY f.nota_antes NULLS LAST, f.obra_id
      LIMIT greatest(1, least(p_qtd, 50))
      FOR UPDATE SKIP LOCKED
   )
  RETURNING i.*;
$$;
REVOKE ALL ON FUNCTION public.reprocessamento_pegar_itens(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reprocessamento_pegar_itens(uuid, integer) TO service_role;

-- ── 4. Reprocessamento automático do dia ──
-- Substitui o job reprocessar-generos-6h, que consultava as mesmas obras sem
-- gênero quatro vezes por dia. Uma vez por dia, se não houver execução aberta,
-- cria uma com até 100 obras que tenham algo faltando e que não foram tentadas
-- sem resultado nos últimos 30 dias.
CREATE OR REPLACE FUNCTION public.reprocessamento_automatico()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reprocessamento_execucoes WHERE status IN ('em_andamento', 'pausada')) THEN
    RETURN NULL;
  END IF;
  RETURN public.reprocessamento_criar(
    ARRAY['sem_genero', 'sem_sinopse', 'sem_capa', 'sem_ano', 'sem_paginas',
          'sem_autor', 'sem_isbn', 'idioma_nao_conferido'],
    '{}',
    ARRAY['google_books', 'open_library', 'wikipedia'],
    true, 100, 'automatica', NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION public.reprocessamento_automatico() FROM PUBLIC, anon, authenticated;

-- ── 5. Uma obra só ──
-- A Edge Function registra o pedido e processa a obra na hora. A execução já
-- nasce concluída para não ocupar a vaga do reprocessamento aberto.
CREATE OR REPLACE FUNCTION public.reprocessamento_da_obra(p_obra uuid, p_usuario uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q public.admin_obras_qualidade;
  v_faltas text[];
  v_id uuid;
BEGIN
  SELECT * INTO q FROM public.admin_obras_qualidade WHERE id = p_obra;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Obra não encontrada.';
  END IF;
  v_faltas := public.reprocessamento_faltas(q);
  IF cardinality(v_faltas) = 0 THEN
    RAISE EXCEPTION 'Essa obra já está completa.';
  END IF;

  INSERT INTO public.reprocessamento_execucoes (origem, lacunas, fontes, status, total, criado_por, terminado_em)
  VALUES (
    'obra',
    array_remove(ARRAY[
      CASE WHEN NOT q.tem_genero THEN 'sem_genero' END,
      CASE WHEN NOT q.tem_sinopse THEN 'sem_sinopse' END,
      CASE WHEN NOT q.tem_capa THEN 'sem_capa' END,
      CASE WHEN NOT q.tem_ano THEN 'sem_ano' END,
      CASE WHEN NOT q.tem_paginas THEN 'sem_paginas' END,
      CASE WHEN NOT q.tem_autor THEN 'sem_autor' END,
      CASE WHEN NOT q.tem_isbn THEN 'sem_isbn' END,
      CASE WHEN NOT q.idioma_conferido THEN 'idioma_nao_conferido' END
    ], NULL),
    ARRAY['google_books', 'open_library', 'wikipedia'],
    'concluida', 1, p_usuario, now()
  )
  RETURNING id INTO v_id;

  INSERT INTO public.reprocessamento_itens (execucao_id, obra_id, titulo, status, faltava, nota_antes, pego_em)
  VALUES (v_id, p_obra, q.titulo_original, 'processando', v_faltas, q.nota, now());
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.reprocessamento_da_obra(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reprocessamento_da_obra(uuid, uuid) TO service_role;

-- ── 6. Agendamentos ──
DO $$
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job
   WHERE jobname IN ('reprocessar-generos-6h', 'reprocessamento-catalogo', 'reprocessamento-automatico');

  -- 09:10 UTC (6h10 em Brasília), depois de a cota do Google Books zerar.
  PERFORM cron.schedule('reprocessamento-automatico', '10 9 * * *', $job$SELECT public.reprocessamento_automatico();$job$);

  -- A cada 2 minutos, só chama a função se houver execução em andamento, ou
  -- pausada por cota desde um dia de cota anterior (a cota zera à meia-noite
  -- do Pacífico). Assim o reprocessamento continua com a tela fechada.
  PERFORM cron.schedule('reprocessamento-catalogo', '*/2 * * * *', $job$
  SELECT net.http_post(
    url     := 'https://qiiuvlmauztjitflqcfd.supabase.co/functions/v1/reprocessar-catalogo',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
               ),
    timeout_milliseconds := 150000
  ) AS request_id
  WHERE EXISTS (
    SELECT 1 FROM public.reprocessamento_execucoes
     WHERE status = 'em_andamento'
        OR (status = 'pausada' AND motivo_pausa = 'cota_google'
            AND (now() AT TIME ZONE 'America/Los_Angeles')::date > (atualizado_em AT TIME ZONE 'America/Los_Angeles')::date)
  );
  $job$);
END;
$$;
