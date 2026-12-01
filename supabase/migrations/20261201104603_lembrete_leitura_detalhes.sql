-- Lembrete de leitura com a lista dos livros no e-mail (docs/notificacoes-email.md).
--
-- Aplicada no remoto em 01/12/2026 (versão 20261201104603).
--
-- 1. notificacoes.detalhes (jsonb): dados extras de uma notificação para o
--    e-mail montar algo mais rico que o texto. Hoje só o lembrete de leitura
--    usa: { "livros": [ { leitura_id, titulo, autor, capa_url, percentual,
--    dias } ], "total": n }.
-- 2. processar_lembretes_leitura passa a preencher detalhes com até 5 livros
--    (os mais parados primeiro), com capa, autor principal e o último
--    percentual registrado. O texto da notificação no app não muda.
-- 3. notificacoes_email_pendentes devolve também detalhes.

ALTER TABLE public.notificacoes ADD COLUMN IF NOT EXISTS detalhes jsonb;

COMMENT ON COLUMN public.notificacoes.detalhes IS
  'Dados extras para o e-mail (hoje só lembrete_leitura: lista de livros com capa, autor, percentual e dias sem registro).';

-- ── Lembrete de leitura parada ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.processar_lembretes_leitura()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_total integer := 0;
BEGIN
  FOR r IN
    WITH periodo AS (
      SELECT ulv.user_id,
             CASE COALESCE(p.lembrete_leitura, 'semanal')
               WHEN 'diario' THEN 1 WHEN 'semanal' THEN 7 WHEN 'quinzenal' THEN 15 WHEN 'mensal' THEN 30
             END AS dias,
             p.lembrete_leitura_em
      FROM public.usuario_livros ulv
      LEFT JOIN public.preferencias_notificacao p ON p.user_id = ulv.user_id
      WHERE COALESCE(p.lembrete_leitura, 'semanal') <> 'desligado'
      GROUP BY ulv.user_id, p.lembrete_leitura, p.lembrete_leitura_em
    ),
    leituras AS (
      SELECT ulv.user_id, ule.id AS leitura_id, COALESCE(o.titulo_original, 'seu livro') AS titulo,
             COALESCE(max(lp.data_registro), ule.data_inicio::timestamptz, ule.created_at) AS ultimo,
             (array_agg(lp.percentual_lido ORDER BY lp.data_registro DESC) FILTER (WHERE lp.percentual_lido IS NOT NULL))[1] AS percentual,
             COALESCE(e.capa_url, o.capa_padrao_url) AS capa_url,
             (SELECT a.nome_completo FROM public.obra_autores oa JOIN public.autores a ON a.id = oa.autor_id
              WHERE oa.obra_id = o.id ORDER BY oa.ordem LIMIT 1) AS autor
      FROM public.usuario_leituras ule
      JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
      LEFT JOIN public.obras o ON o.id = ulv.obra_id
      LEFT JOIN public.edicoes e ON e.id = ulv.edicao_id
      LEFT JOIN public.leituras l ON l.usuario_leitura_id = ule.id
      LEFT JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
      WHERE ule.status = 'lendo'
      GROUP BY ulv.user_id, ule.id, o.id, o.titulo_original, o.capa_padrao_url, e.capa_url, ule.data_inicio, ule.created_at
    ),
    paradas AS (
      SELECT l.*, pe.dias,
             GREATEST(1, (now()::date - l.ultimo::date)) AS dias_parado,
             row_number() OVER (PARTITION BY l.user_id ORDER BY l.ultimo) AS ordem,
             count(*) OVER (PARTITION BY l.user_id) AS quantas
      FROM leituras l
      JOIN periodo pe ON pe.user_id = l.user_id
      WHERE l.ultimo < now() - make_interval(days => pe.dias) + interval '2 hours'
        AND (pe.lembrete_leitura_em IS NULL OR pe.lembrete_leitura_em < now() - make_interval(days => pe.dias) + interval '2 hours')
    )
    SELECT user_id, max(quantas) AS quantas,
           array_agg(titulo ORDER BY ordem) FILTER (WHERE ordem <= 3) AS titulos,
           array_agg(dias_parado ORDER BY ordem) FILTER (WHERE ordem <= 3) AS dias,
           (array_agg(leitura_id ORDER BY ordem))[1] AS primeira,
           jsonb_agg(jsonb_build_object(
             'leitura_id', leitura_id, 'titulo', titulo, 'autor', autor, 'capa_url', capa_url,
             'percentual', round(percentual)::int, 'dias', dias_parado
           ) ORDER BY ordem) FILTER (WHERE ordem <= 5) AS livros
    FROM paradas
    GROUP BY user_id
  LOOP
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, referencia_id, link_url, detalhes)
    VALUES (
      r.user_id,
      'lembrete_leitura',
      CASE WHEN r.quantas = 1 THEN 'Que tal voltar a ler "' || r.titulos[1] || '"?' ELSE 'Seus livros estão esperando' END,
      CASE WHEN r.quantas = 1
        THEN 'Faz ' || r.dias[1] || CASE WHEN r.dias[1] = 1 THEN ' dia' ELSE ' dias' END
             || ' que você não registra essa leitura. Registre por onde está ou, se parou, abandone o livro na página da leitura.'
        ELSE 'Faz um tempo que você não registra: '
             || (SELECT string_agg('"' || r.titulos[i] || '" (' || r.dias[i] || CASE WHEN r.dias[i] = 1 THEN ' dia' ELSE ' dias' END || ')', ', ')
                 FROM generate_subscripts(r.titulos, 1) AS i)
             || CASE WHEN r.quantas > 3 THEN ' e mais ' || (r.quantas - 3) ELSE '' END
             || '. Registre por onde está ou, se parou, abandone o livro na página da leitura.'
      END,
      CASE WHEN r.quantas = 1 THEN r.primeira END,
      CASE WHEN r.quantas = 1 THEN '/leituras/' || r.primeira ELSE '/leituras' END,
      jsonb_build_object('livros', r.livros, 'total', r.quantas)
    );

    INSERT INTO public.preferencias_notificacao (user_id, lembrete_leitura_em)
    VALUES (r.user_id, now())
    ON CONFLICT (user_id) DO UPDATE SET lembrete_leitura_em = now();

    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.processar_lembretes_leitura() FROM PUBLIC, anon, authenticated;

-- ── Pendentes do e-mail, agora com detalhes ───────────────────────────────
-- O tipo de retorno muda, então a função é recriada.
DROP FUNCTION IF EXISTS public.notificacoes_email_pendentes(int);

CREATE FUNCTION public.notificacoes_email_pendentes(p_limite int DEFAULT 300)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  email text,
  nome text,
  tipo text,
  titulo text,
  mensagem text,
  link_url text,
  created_at timestamptz,
  detalhes jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.notificacoes n
  SET email_situacao = 'ignorado', email_em = now()
  WHERE n.email_situacao IS NULL
    AND n.created_at <= now() - interval '5 minutes'
    AND (
      n.lida
      OR n.created_at < now() - interval '24 hours'
      OR NOT public.quer_email_do_grupo(n.user_id, public.grupo_de_email_da_notificacao(n.tipo))
      OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = n.user_id AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL)
    );

  RETURN QUERY
  SELECT n.id, n.user_id, u.email::text, COALESCE(NULLIF(trim(pf.nome_exibicao), ''), pf.username)::text,
         n.tipo, n.titulo, n.mensagem, n.link_url, n.created_at, n.detalhes
  FROM public.notificacoes n
  JOIN auth.users u ON u.id = n.user_id
  LEFT JOIN public.perfis pf ON pf.user_id = n.user_id
  WHERE n.email_situacao IS NULL
    AND n.created_at <= now() - interval '5 minutes'
  ORDER BY n.user_id, n.created_at
  LIMIT p_limite;
END;
$$;

REVOKE ALL ON FUNCTION public.notificacoes_email_pendentes(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notificacoes_email_pendentes(int) TO service_role;
