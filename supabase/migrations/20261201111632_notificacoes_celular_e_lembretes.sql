-- Notificações no celular, lembrete diário inteligente, ofensiva em perigo e
-- resumo semanal (docs/notificacoes-email.md).
--
-- Aplicada no remoto em 01/12/2026 (versão 20261201111632).
--
-- 1. Preferências por grupo para o celular (push) e novos lembretes em
--    preferencias_notificacao.
-- 2. notificacoes ganha push_situacao/push_em e os tipos lembrete_diario e
--    resumo_semanal. Conquistas, ofensiva, lembrete diário e resumo entram
--    nos grupos de notificação.
-- 3. Chaves VAPID geradas pela própria Edge Function de envio e guardadas no
--    Vault (ninguém precisa copiar chave). O app lê só a pública.
-- 4. processar_lembretes_diarios (a cada 15 min): no horário em que a pessoa
--    costuma ler (inteligente) ou no horário escolhido, se a meta do dia não
--    foi batida, cria um lembrete com a mensagem que mais combina com o
--    momento (ofensiva, perto do fim do livro, meta do clube, citação
--    guardada, meta do dia ou frase de incentivo), sem repetir o tipo do dia
--    anterior.
-- 5. processar_ofensiva_em_perigo (21h30 de Brasília) e
--    processar_resumo_semanal (segunda, 9h07).
-- 6. Os agendamentos antigos da meta diária (sem tela e sem uso) saem.

-- ── 1. Preferências ───────────────────────────────────────────────────────
ALTER TABLE public.preferencias_notificacao
  ADD COLUMN IF NOT EXISTS push boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_encontros boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_avisos boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_leitura_clube boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_conversas boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_novos_membros boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_lembretes boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_conquistas boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS email_conquistas boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lembrete_diario_push boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS lembrete_diario_email boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lembrete_inteligente boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS lembrete_horario time NOT NULL DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS lembrete_dias smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  ADD COLUMN IF NOT EXISTS meta_tipo text NOT NULL DEFAULT 'registro',
  ADD COLUMN IF NOT EXISTS meta_valor integer,
  ADD COLUMN IF NOT EXISTS ofensiva_push boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS resumo_semanal_email boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS lembrete_diario_em timestamptz,
  ADD COLUMN IF NOT EXISTS lembrete_diario_tipo text,
  ADD COLUMN IF NOT EXISTS ofensiva_em timestamptz,
  ADD COLUMN IF NOT EXISTS resumo_semanal_em timestamptz;

ALTER TABLE public.preferencias_notificacao DROP CONSTRAINT IF EXISTS preferencias_meta_valida;
ALTER TABLE public.preferencias_notificacao ADD CONSTRAINT preferencias_meta_valida CHECK (
  meta_tipo IN ('registro', 'minutos', 'paginas')
  AND (meta_tipo = 'registro' OR meta_valor BETWEEN 1 AND 1000)
);

ALTER TABLE public.preferencias_notificacao DROP CONSTRAINT IF EXISTS preferencias_dias_validos;
ALTER TABLE public.preferencias_notificacao ADD CONSTRAINT preferencias_dias_validos CHECK (
  lembrete_dias <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
);

COMMENT ON COLUMN public.preferencias_notificacao.push IS 'Chave geral das notificações no celular.';
COMMENT ON COLUMN public.preferencias_notificacao.lembrete_inteligente IS
  'Lembrete diário no horário em que a pessoa costuma registrar leitura (sem histórico, vale lembrete_horario).';
COMMENT ON COLUMN public.preferencias_notificacao.lembrete_dias IS 'Dias do lembrete diário (0 = domingo).';
COMMENT ON COLUMN public.preferencias_notificacao.meta_tipo IS
  'Meta do dia: registro (qualquer registro), minutos ou paginas. Batida a meta, o lembrete diário não sai.';
COMMENT ON COLUMN public.preferencias_notificacao.lembrete_diario_tipo IS 'Tipo da última mensagem do lembrete diário, para não repetir.';

-- ── 2. Notificações ───────────────────────────────────────────────────────
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo = ANY (ARRAY[
  'novo_conteudo', 'novo_comentario', 'missao', 'streak_risco', 'conquista', 'ranking',
  'avaliacao_pendente', 'clube_novo_membro', 'clube_curtida_post', 'clube_novo_evento',
  'clube_novo_post', 'clube_novo_comentario', 'clube_novo_livro_trilha', 'clube_novo_conteudo',
  'meta_diaria_lembrete', 'clube_meta_leitura', 'clube_lembrete_evento', 'clube_votacao_data',
  'clube_aviso', 'lembrete_leitura', 'lembrete_diario', 'resumo_semanal'
]));

ALTER TABLE public.notificacoes
  ADD COLUMN IF NOT EXISTS push_situacao text,
  ADD COLUMN IF NOT EXISTS push_em timestamptz;

ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_push_situacao_valida;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_push_situacao_valida
  CHECK (push_situacao IS NULL OR push_situacao IN ('enviado', 'ignorado', 'erro', 'anterior'));

COMMENT ON COLUMN public.notificacoes.push_situacao IS
  'Notificação no celular: null (a decidir), enviado, ignorado, erro ou anterior (já existia quando o envio começou).';

UPDATE public.notificacoes SET push_situacao = 'anterior' WHERE push_situacao IS NULL;

CREATE INDEX IF NOT EXISTS notificacoes_push_a_decidir
  ON public.notificacoes (created_at) WHERE push_situacao IS NULL;

-- Grupo de cada tipo (vale para e-mail e celular). Null = só no app.
CREATE OR REPLACE FUNCTION public.grupo_de_email_da_notificacao(p_tipo text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_tipo IN ('clube_novo_evento', 'clube_lembrete_evento', 'clube_votacao_data') THEN 'encontros'
    WHEN p_tipo = 'clube_aviso' THEN 'avisos'
    WHEN p_tipo IN ('clube_novo_livro_trilha', 'clube_meta_leitura') THEN 'leitura_clube'
    WHEN p_tipo IN ('clube_novo_post', 'clube_novo_comentario') THEN 'conversas'
    WHEN p_tipo = 'clube_novo_membro' THEN 'novos_membros'
    WHEN p_tipo = 'lembrete_leitura' THEN 'lembretes'
    WHEN p_tipo = 'lembrete_diario' THEN 'lembrete_diario'
    WHEN p_tipo = 'streak_risco' THEN 'ofensiva'
    WHEN p_tipo = 'resumo_semanal' THEN 'resumo'
    WHEN p_tipo IN ('conquista', 'ranking') THEN 'conquistas'
  END;
$$;

-- A pessoa quer este grupo por e-mail? Sem linha de preferência, valem os
-- padrões das colunas.
CREATE OR REPLACE FUNCTION public.quer_email_do_grupo(p_user_id uuid, p_grupo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_grupo IS NOT NULL AND COALESCE(p.email, true) AND CASE p_grupo
    WHEN 'encontros' THEN COALESCE(p.email_encontros, true)
    WHEN 'avisos' THEN COALESCE(p.email_avisos, true)
    WHEN 'leitura_clube' THEN COALESCE(p.email_leitura_clube, true)
    WHEN 'conversas' THEN COALESCE(p.email_conversas, true)
    WHEN 'novos_membros' THEN COALESCE(p.email_novos_membros, true)
    WHEN 'lembretes' THEN COALESCE(p.email_lembretes, true)
    WHEN 'lembrete_diario' THEN COALESCE(p.lembrete_diario_email, false)
    WHEN 'resumo' THEN COALESCE(p.resumo_semanal_email, true)
    WHEN 'conquistas' THEN COALESCE(p.email_conquistas, false)
    ELSE false
  END
  FROM (SELECT 1) AS um
  LEFT JOIN public.preferencias_notificacao p ON p.user_id = p_user_id;
$$;

REVOKE ALL ON FUNCTION public.quer_email_do_grupo(uuid, text) FROM PUBLIC, anon, authenticated;

-- E no celular?
CREATE OR REPLACE FUNCTION public.quer_push_do_grupo(p_user_id uuid, p_grupo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_grupo IS NOT NULL AND COALESCE(p.push, true) AND CASE p_grupo
    WHEN 'encontros' THEN COALESCE(p.push_encontros, true)
    WHEN 'avisos' THEN COALESCE(p.push_avisos, true)
    WHEN 'leitura_clube' THEN COALESCE(p.push_leitura_clube, true)
    WHEN 'conversas' THEN COALESCE(p.push_conversas, true)
    WHEN 'novos_membros' THEN COALESCE(p.push_novos_membros, true)
    WHEN 'lembretes' THEN COALESCE(p.push_lembretes, true)
    WHEN 'lembrete_diario' THEN COALESCE(p.lembrete_diario_push, true)
    WHEN 'ofensiva' THEN COALESCE(p.ofensiva_push, true)
    WHEN 'conquistas' THEN COALESCE(p.push_conquistas, true)
    ELSE false
  END
  FROM (SELECT 1) AS um
  LEFT JOIN public.preferencias_notificacao p ON p.user_id = p_user_id;
$$;

REVOKE ALL ON FUNCTION public.quer_push_do_grupo(uuid, text) FROM PUBLIC, anon, authenticated;

-- ── 3. Inscrições e chaves do celular ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.registrar_push_inscricao(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado'; END IF;
  IF p_endpoint !~ '^https://' OR length(p_endpoint) > 1000 THEN RAISE EXCEPTION 'endereço inválido'; END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = auth.uid(), p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent, created_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_push_inscricao(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_push_inscricao(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remover_push_inscricao(p_endpoint text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.remover_push_inscricao(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remover_push_inscricao(text) TO authenticated;

-- Chave pública (o app usa para inscrever o aparelho).
CREATE OR REPLACE FUNCTION public.chave_publica_push()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_vapid_publica' LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.chave_publica_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chave_publica_push() TO authenticated;

-- Par de chaves, só para a Edge Function de envio.
CREATE OR REPLACE FUNCTION public.chaves_push()
RETURNS TABLE (publica text, privada text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_vapid_publica' LIMIT 1),
         (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_vapid_privada' LIMIT 1);
$$;

REVOKE ALL ON FUNCTION public.chaves_push() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chaves_push() TO service_role;

-- Guarda o par gerado pela Edge Function. Nunca troca um par existente.
CREATE OR REPLACE FUNCTION public.guardar_chaves_push(p_publica text, p_privada text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('guardar_chaves_push'));
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name IN ('push_vapid_publica', 'push_vapid_privada')) THEN
    RETURN false;
  END IF;
  PERFORM vault.create_secret(p_publica, 'push_vapid_publica', 'Chave VAPID pública das notificações no celular');
  PERFORM vault.create_secret(p_privada, 'push_vapid_privada', 'Chave VAPID privada das notificações no celular');
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.guardar_chaves_push(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_chaves_push(text, text) TO service_role;

-- Notificações prontas para o celular, com os aparelhos de cada pessoa.
-- Antes, marca como ignoradas as que não vão: lidas, com mais de 1 hora,
-- grupo desligado ou pessoa sem aparelho inscrito.
CREATE OR REPLACE FUNCTION public.notificacoes_push_pendentes(p_limite int DEFAULT 200)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  tipo text,
  titulo text,
  mensagem text,
  link_url text,
  aparelhos jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.notificacoes n
  SET push_situacao = 'ignorado', push_em = now()
  WHERE n.push_situacao IS NULL
    AND (
      n.lida
      OR n.created_at < now() - interval '1 hour'
      OR NOT public.quer_push_do_grupo(n.user_id, public.grupo_de_email_da_notificacao(n.tipo))
      OR NOT EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = n.user_id)
    );

  RETURN QUERY
  SELECT n.id, n.user_id, n.tipo, n.titulo, n.mensagem, n.link_url,
         (SELECT jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
          FROM public.push_subscriptions s WHERE s.user_id = n.user_id)
  FROM public.notificacoes n
  WHERE n.push_situacao IS NULL
  ORDER BY n.created_at
  LIMIT p_limite;
END;
$$;

REVOKE ALL ON FUNCTION public.notificacoes_push_pendentes(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notificacoes_push_pendentes(int) TO service_role;

-- ── 4. Lembrete diário ────────────────────────────────────────────────────

-- Dias seguidos com registro de leitura (horário de Brasília). Conta até hoje
-- se já leu hoje; senão, até ontem.
CREATE OR REPLACE FUNCTION public.ofensiva_de_leitura(p_user_id uuid, p_hoje date)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH dias AS (
    SELECT DISTINCT (lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::date AS dia
    FROM public.leitura_progresso lp
    WHERE lp.user_id = p_user_id AND lp.data_registro > now() - interval '400 days'
  ),
  fim AS (
    SELECT CASE WHEN EXISTS (SELECT 1 FROM dias WHERE dia = p_hoje) THEN p_hoje ELSE p_hoje - 1 END AS d
  ),
  ilhas AS (
    SELECT dia, dia - (row_number() OVER (ORDER BY dia))::int AS grupo FROM dias WHERE dia <= (SELECT d FROM fim)
  )
  SELECT COALESCE((
    SELECT count(*)::int FROM ilhas
    WHERE grupo = (SELECT grupo FROM ilhas WHERE dia = (SELECT d FROM fim))
  ), 0);
$$;

REVOKE ALL ON FUNCTION public.ofensiva_de_leitura(uuid, date) FROM PUBLIC, anon, authenticated;

-- Quanto a pessoa leu no dia: registros, minutos e páginas (as páginas são a
-- diferença da última página registrada no dia para a anterior, por leitura).
CREATE OR REPLACE FUNCTION public.leitura_do_dia(p_user_id uuid, p_dia date)
RETURNS TABLE (registros integer, minutos integer, paginas integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH r AS (
    SELECT lp.leitura_id, lp.paginas_lidas, lp.tempo_leitura_minutos,
           (lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::date AS dia
    FROM public.leitura_progresso lp
    WHERE lp.user_id = p_user_id AND lp.data_registro > (p_dia - 400)::timestamp
  ),
  por_leitura AS (
    SELECT max(paginas_lidas) FILTER (WHERE dia = p_dia) AS ate_hoje,
           max(paginas_lidas) FILTER (WHERE dia < p_dia) AS antes
    FROM r WHERE leitura_id IS NOT NULL GROUP BY leitura_id
  )
  SELECT (SELECT count(*)::int FROM r WHERE dia = p_dia),
         (SELECT COALESCE(sum(tempo_leitura_minutos), 0)::int FROM r WHERE dia = p_dia),
         (SELECT COALESCE(sum(GREATEST(ate_hoje - COALESCE(antes, 0), 0)), 0)::int FROM por_leitura WHERE ate_hoje IS NOT NULL)
           + (SELECT COALESCE(sum(paginas_lidas), 0)::int FROM r WHERE dia = p_dia AND leitura_id IS NULL);
$$;

REVOKE ALL ON FUNCTION public.leitura_do_dia(uuid, date) FROM PUBLIC, anon, authenticated;

-- Hora em que a pessoa costuma registrar leitura (últimos 60 dias, pelo menos
-- 3 registros). Null quando não há histórico suficiente.
CREATE OR REPLACE FUNCTION public.hora_habitual_de_leitura(p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH h AS (
    SELECT extract(hour FROM lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::int AS hora
    FROM public.leitura_progresso lp
    WHERE lp.user_id = p_user_id AND lp.data_registro > now() - interval '60 days'
  )
  SELECT CASE WHEN (SELECT count(*) FROM h) >= 3 THEN
    (SELECT hora FROM h GROUP BY hora ORDER BY count(*) DESC, hora DESC LIMIT 1)
  END;
$$;

REVOKE ALL ON FUNCTION public.hora_habitual_de_leitura(uuid) FROM PUBLIC, anon, authenticated;

-- Para a tela: a hora habitual de quem está logado.
CREATE OR REPLACE FUNCTION public.minha_hora_de_leitura()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.hora_habitual_de_leitura(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.minha_hora_de_leitura() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minha_hora_de_leitura() TO authenticated;

-- Botão "Enviar um teste" da tela: cria uma notificação para a própria
-- pessoa, que o envio leva ao celular no minuto seguinte. Uma por minuto.
CREATE OR REPLACE FUNCTION public.testar_notificacao_no_celular()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado'; END IF;
  IF EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = auth.uid() AND tipo = 'lembrete_diario'
             AND detalhes->>'motivo' = 'teste' AND created_at > now() - interval '1 minute') THEN
    RETURN;
  END IF;
  INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, link_url, detalhes, email_situacao)
  VALUES (auth.uid(), 'lembrete_diario', '🔔 Notificações ligadas',
          'Tudo certo! Os lembretes e as novidades dos seus clubes vão chegar aqui.',
          '/configuracoes/notificacoes', jsonb_build_object('motivo', 'teste'), 'ignorado');
END;
$$;

REVOKE ALL ON FUNCTION public.testar_notificacao_no_celular() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.testar_notificacao_no_celular() TO authenticated;

-- Escolhe a mensagem do lembrete diário. Candidatas em ordem de prioridade;
-- vale a primeira de tipo diferente do último lembrete.
CREATE OR REPLACE FUNCTION public.mensagem_do_lembrete_diario(p_user_id uuid, p_hoje date, p_tipo_anterior text)
RETURNS TABLE (tipo text, titulo text, mensagem text, link_url text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefs record;
  v_ofensiva int;
  v_livro record;
  v_fim record;
  v_meta record;
  v_cit record;
  v_dia record;
  v_frases text[];
  c_tipo text[] := '{}';
  c_titulo text[] := '{}';
  c_msg text[] := '{}';
  c_link text[] := '{}';
  i int;
BEGIN
  SELECT COALESCE(p.meta_tipo, 'registro') AS meta_tipo, p.meta_valor INTO v_prefs
  FROM (SELECT 1) um LEFT JOIN public.preferencias_notificacao p ON p.user_id = p_user_id;

  -- Livro em andamento com registro mais recente.
  SELECT ule.id, COALESCE(o.titulo_original, 'seu livro') AS titulo INTO v_livro
  FROM public.usuario_leituras ule
  JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
  LEFT JOIN public.obras o ON o.id = ulv.obra_id
  WHERE ulv.user_id = p_user_id AND ule.status = 'lendo'
  ORDER BY (SELECT max(lp.data_registro) FROM public.leituras l JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
            WHERE l.usuario_leitura_id = ule.id) DESC NULLS LAST, ule.created_at DESC
  LIMIT 1;

  -- a) Ofensiva de 2 dias ou mais, ainda sem leitura hoje.
  v_ofensiva := public.ofensiva_de_leitura(p_user_id, p_hoje);
  IF v_ofensiva >= 2 THEN
    c_tipo := c_tipo || 'ofensiva'::text;
    c_titulo := c_titulo || ('🔥 ' || v_ofensiva || ' dias seguidos!');
    c_msg := c_msg || ('Não deixe a ofensiva acabar hoje: alguns minutos de "'
                       || COALESCE(v_livro.titulo, 'um livro') || '" já contam.');
    c_link := c_link || COALESCE('/leituras/' || v_livro.id, '/leituras');
  END IF;

  -- b) Perto do fim de um livro (até 50 páginas).
  SELECT ule.id, COALESCE(o.titulo_original, 'seu livro') AS titulo,
         COALESCE(e.num_paginas, round(u.paginas / NULLIF(u.pct, 0) * 100)::int) - u.paginas AS faltam
  INTO v_fim
  FROM public.usuario_leituras ule
  JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
  LEFT JOIN public.obras o ON o.id = ulv.obra_id
  LEFT JOIN public.edicoes e ON e.id = ulv.edicao_id
  JOIN LATERAL (
    SELECT lp.paginas_lidas AS paginas, lp.percentual_lido AS pct
    FROM public.leituras l JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
    WHERE l.usuario_leitura_id = ule.id AND lp.paginas_lidas IS NOT NULL
    ORDER BY lp.data_registro DESC LIMIT 1
  ) u ON true
  WHERE ulv.user_id = p_user_id AND ule.status = 'lendo'
    AND COALESCE(e.num_paginas, round(u.paginas / NULLIF(u.pct, 0) * 100)::int) - u.paginas BETWEEN 1 AND 50
  ORDER BY 3
  LIMIT 1;
  IF v_fim.id IS NOT NULL THEN
    c_tipo := c_tipo || 'fim'::text;
    c_titulo := c_titulo || '📖 Falta pouco!'::text;
    c_msg := c_msg || ('Faltam só ' || v_fim.faltam || CASE WHEN v_fim.faltam = 1 THEN ' página' ELSE ' páginas' END
                       || ' para terminar "' || v_fim.titulo || '". Hoje é o dia?');
    c_link := c_link || ('/leituras/' || v_fim.id);
  END IF;

  -- c) Meta do clube terminando em até 3 dias, ainda não atingida.
  SELECT m.titulo, m.percentual_alvo, m.data_limite, m.clube_id, c.nome AS clube,
         COALESCE(round(x.percentual), 0)::int AS pct
  INTO v_meta
  FROM public.clube_metas_leitura m
  JOIN public.clube_trilhas t ON t.id = m.trilha_id
  JOIN public.clubes c ON c.id = m.clube_id AND c.is_ativo
  JOIN public.clube_membros cm ON cm.clube_id = m.clube_id AND cm.user_id = p_user_id AND cm.status = 'ativo'
  LEFT JOIN LATERAL (
    SELECT bool_or(ul.status = 'concluido') AS concluiu, max(lp.percentual_lido) AS percentual
    FROM public.usuario_leituras ul
    JOIN public.usuario_livros ulv ON ulv.id = ul.usuario_livro_id
    LEFT JOIN public.leituras l ON l.usuario_leitura_id = ul.id
    LEFT JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
    WHERE ul.clube_id = m.clube_id AND ulv.obra_id = t.obra_id AND ulv.user_id = p_user_id
  ) x ON true
  WHERE m.data_limite BETWEEN p_hoje AND p_hoje + 3
    AND NOT COALESCE(x.concluiu, false)
    AND COALESCE(x.percentual, 0) < m.percentual_alvo
  ORDER BY m.data_limite
  LIMIT 1;
  IF v_meta.clube_id IS NOT NULL THEN
    c_tipo := c_tipo || 'meta_clube'::text;
    c_titulo := c_titulo || '🎯 Meta do clube'::text;
    c_msg := c_msg || ('A meta "' || v_meta.titulo || '" do clube "' || v_meta.clube || '" termina '
                       || CASE v_meta.data_limite - p_hoje WHEN 0 THEN 'hoje' WHEN 1 THEN 'amanhã'
                               ELSE 'em ' || (v_meta.data_limite - p_hoje) || ' dias' END
                       || '. Você está em ' || v_meta.pct || '% e a meta é ' || v_meta.percentual_alvo || '%.');
    c_link := c_link || ('/clubes/' || v_meta.clube_id || '?tab=leituras');
  END IF;

  -- d) Uma citação que a pessoa guardou.
  SELECT lc.texto, COALESCE(o.titulo_original, 'seu livro') AS livro, ule.id AS leitura_id INTO v_cit
  FROM public.leitura_citacoes lc
  JOIN public.leituras l ON l.id = lc.leitura_id
  JOIN public.usuario_leituras ule ON ule.id = l.usuario_leitura_id
  JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
  LEFT JOIN public.obras o ON o.id = ulv.obra_id
  WHERE ulv.user_id = p_user_id AND length(trim(lc.texto)) BETWEEN 20 AND 180
  ORDER BY md5(lc.id::text || p_hoje::text)
  LIMIT 1;
  IF v_cit.texto IS NOT NULL THEN
    c_tipo := c_tipo || 'citacao'::text;
    c_titulo := c_titulo || '✨ Uma frase que você guardou'::text;
    c_msg := c_msg || ('"' || trim(v_cit.texto) || '" (' || v_cit.livro || '). Que tal ler mais um pouco hoje?');
    c_link := c_link || COALESCE('/leituras/' || v_livro.id, '/leituras/' || v_cit.leitura_id);
  END IF;

  -- e) Meta do dia começada mas não batida.
  IF v_prefs.meta_tipo IN ('minutos', 'paginas') THEN
    SELECT * INTO v_dia FROM public.leitura_do_dia(p_user_id, p_hoje);
    IF (CASE v_prefs.meta_tipo WHEN 'minutos' THEN v_dia.minutos ELSE v_dia.paginas END) > 0 THEN
      c_tipo := c_tipo || 'meta_dia'::text;
      c_titulo := c_titulo || '💪 Quase lá'::text;
      c_msg := c_msg || ('Faltam ' || (v_prefs.meta_valor - CASE v_prefs.meta_tipo WHEN 'minutos' THEN v_dia.minutos ELSE v_dia.paginas END)
                         || CASE v_prefs.meta_tipo WHEN 'minutos' THEN ' minutos' ELSE ' páginas' END
                         || ' para bater sua meta de hoje.');
      c_link := c_link || COALESCE('/leituras/' || v_livro.id, '/leituras');
    END IF;
  END IF;

  -- f) Frase de incentivo (sempre existe; muda a cada dia).
  v_frases := ARRAY[
    'Seu livro "%s" está esperando. Uma página já é um começo!',
    'Pequenos hábitos, grandes histórias. Que tal alguns minutos de "%s" agora?',
    'Ler um pouco todo dia faz diferença. "%s" está a um toque.',
    'Que tal fechar o dia com algumas páginas de "%s"?',
    'Dez minutos de leitura agora valem mais que uma hora amanhã. Bora de "%s"?'
  ];
  c_tipo := c_tipo || 'incentivo'::text;
  c_titulo := c_titulo || '📚 Hora da leitura'::text;
  c_msg := c_msg || format(v_frases[1 + (extract(doy FROM p_hoje)::int % array_length(v_frases, 1))], COALESCE(v_livro.titulo, 'um bom livro'));
  c_link := c_link || COALESCE('/leituras/' || v_livro.id, '/leituras');

  FOR i IN 1 .. array_length(c_tipo, 1) LOOP
    IF c_tipo[i] IS DISTINCT FROM p_tipo_anterior OR i = array_length(c_tipo, 1) THEN
      tipo := c_tipo[i]; titulo := c_titulo[i]; mensagem := c_msg[i]; link_url := c_link[i];
      RETURN NEXT;
      RETURN;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.mensagem_do_lembrete_diario(uuid, date, text) FROM PUBLIC, anon, authenticated;

-- Cria os lembretes diários da hora. Vai para quem tem livro em andamento,
-- o dia marcado, a meta do dia não batida e algum canal ligado (celular com
-- aparelho inscrito ou e-mail). Janela de 2 horas a partir do horário, um
-- por dia.
CREATE OR REPLACE FUNCTION public.processar_lembretes_diarios()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agora timestamp := now() AT TIME ZONE 'America/Sao_Paulo';
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  r record;
  v_alvo timestamp;
  v_dia record;
  v_msg record;
  v_total int := 0;
BEGIN
  FOR r IN
    SELECT u.user_id,
           COALESCE(p.lembrete_inteligente, true) AS inteligente,
           COALESCE(p.lembrete_horario, '20:00'::time) AS horario,
           COALESCE(p.lembrete_dias, '{0,1,2,3,4,5,6}'::smallint[]) AS dias,
           COALESCE(p.meta_tipo, 'registro') AS meta_tipo, p.meta_valor,
           p.lembrete_diario_em, p.lembrete_diario_tipo
    FROM (
      SELECT DISTINCT ulv.user_id
      FROM public.usuario_leituras ule
      JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
      WHERE ule.status = 'lendo'
    ) u
    LEFT JOIN public.preferencias_notificacao p ON p.user_id = u.user_id
    WHERE extract(dow FROM v_hoje)::smallint = ANY (COALESCE(p.lembrete_dias, '{0,1,2,3,4,5,6}'::smallint[]))
      AND (p.lembrete_diario_em IS NULL OR (p.lembrete_diario_em AT TIME ZONE 'America/Sao_Paulo')::date < v_hoje)
      AND (
        (public.quer_push_do_grupo(u.user_id, 'lembrete_diario')
          AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = u.user_id))
        OR public.quer_email_do_grupo(u.user_id, 'lembrete_diario')
      )
  LOOP
    v_alvo := v_hoje + CASE
      WHEN r.inteligente AND public.hora_habitual_de_leitura(r.user_id) IS NOT NULL
        THEN make_time(public.hora_habitual_de_leitura(r.user_id), 0, 0)
      ELSE r.horario
    END;
    CONTINUE WHEN v_agora < v_alvo OR v_agora >= v_alvo + interval '2 hours';

    SELECT * INTO v_dia FROM public.leitura_do_dia(r.user_id, v_hoje);
    CONTINUE WHEN CASE r.meta_tipo
      WHEN 'minutos' THEN v_dia.minutos >= r.meta_valor
      WHEN 'paginas' THEN v_dia.paginas >= r.meta_valor
      ELSE v_dia.registros > 0
    END;

    SELECT * INTO v_msg FROM public.mensagem_do_lembrete_diario(r.user_id, v_hoje, r.lembrete_diario_tipo);

    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, link_url, detalhes)
    VALUES (r.user_id, 'lembrete_diario', v_msg.titulo, v_msg.mensagem, v_msg.link_url,
            jsonb_build_object('motivo', v_msg.tipo));

    INSERT INTO public.preferencias_notificacao (user_id, lembrete_diario_em, lembrete_diario_tipo)
    VALUES (r.user_id, now(), v_msg.tipo)
    ON CONFLICT (user_id) DO UPDATE SET lembrete_diario_em = now(), lembrete_diario_tipo = v_msg.tipo;

    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.processar_lembretes_diarios() FROM PUBLIC, anon, authenticated;

-- ── 5. Ofensiva em perigo e resumo semanal ────────────────────────────────

-- 21h30: quem leu ontem, ainda não leu hoje e tem o aviso ligado no celular.
-- Não sai se o lembrete diário de hoje já falou da ofensiva.
CREATE OR REPLACE FUNCTION public.processar_ofensiva_em_perigo()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  r record;
  v_total int := 0;
BEGIN
  FOR r IN
    SELECT s.user_id, public.ofensiva_de_leitura(s.user_id, v_hoje) AS dias
    FROM (SELECT DISTINCT user_id FROM public.push_subscriptions) s
    LEFT JOIN public.preferencias_notificacao p ON p.user_id = s.user_id
    WHERE public.quer_push_do_grupo(s.user_id, 'ofensiva')
      AND (p.ofensiva_em IS NULL OR (p.ofensiva_em AT TIME ZONE 'America/Sao_Paulo')::date < v_hoje)
      AND NOT (COALESCE(p.lembrete_diario_tipo, '') = 'ofensiva'
               AND (p.lembrete_diario_em AT TIME ZONE 'America/Sao_Paulo')::date = v_hoje)
      AND NOT EXISTS (
        SELECT 1 FROM public.leitura_progresso lp
        WHERE lp.user_id = s.user_id AND (lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::date = v_hoje
      )
  LOOP
    CONTINUE WHEN r.dias < 1;
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, link_url)
    VALUES (r.user_id, 'streak_risco', '🔥 Sua ofensiva está em perigo',
            'Você leu ' || r.dias || CASE WHEN r.dias = 1 THEN ' dia seguido' ELSE ' dias seguidos' END
              || '. Registre uma leitura até a meia-noite para não perder.',
            '/leituras');
    INSERT INTO public.preferencias_notificacao (user_id, ofensiva_em) VALUES (r.user_id, now())
    ON CONFLICT (user_id) DO UPDATE SET ofensiva_em = now();
    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.processar_ofensiva_em_perigo() FROM PUBLIC, anon, authenticated;

-- Segunda de manhã: resumo da semana anterior (segunda a domingo) para quem
-- registrou leitura nas duas últimas semanas e quer o resumo por e-mail.
CREATE OR REPLACE FUNCTION public.processar_resumo_semanal()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_ini date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date - 7;
  v_fim date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date - 1;
  r record;
  v_variacao int;
  v_msg text;
  v_total int := 0;
BEGIN
  FOR r IN
    WITH pessoas AS (
      SELECT DISTINCT lp.user_id
      FROM public.leitura_progresso lp
      LEFT JOIN public.preferencias_notificacao p ON p.user_id = lp.user_id
      WHERE (lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini - 7 AND v_fim
        AND public.quer_email_do_grupo(lp.user_id, 'resumo')
        AND (p.resumo_semanal_em IS NULL OR (p.resumo_semanal_em AT TIME ZONE 'America/Sao_Paulo')::date < v_hoje)
    ),
    reg AS (
      SELECT lp.user_id, lp.leitura_id, lp.paginas_lidas, lp.tempo_leitura_minutos,
             (lp.data_registro AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      FROM public.leitura_progresso lp JOIN pessoas USING (user_id)
      WHERE lp.data_registro > (v_ini - 400)::timestamp
    ),
    paginas AS (
      SELECT user_id,
             sum(GREATEST(COALESCE(max_sem, 0) - COALESCE(max_antes, 0), 0)) FILTER (WHERE max_sem IS NOT NULL) AS sem,
             sum(GREATEST(COALESCE(max_ant, 0) - COALESCE(max_antes_ant, 0), 0)) FILTER (WHERE max_ant IS NOT NULL) AS ant
      FROM (
        SELECT user_id, leitura_id,
               max(paginas_lidas) FILTER (WHERE dia BETWEEN v_ini AND v_fim) AS max_sem,
               max(paginas_lidas) FILTER (WHERE dia < v_ini) AS max_antes,
               max(paginas_lidas) FILTER (WHERE dia BETWEEN v_ini - 7 AND v_ini - 1) AS max_ant,
               max(paginas_lidas) FILTER (WHERE dia < v_ini - 7) AS max_antes_ant
        FROM reg WHERE leitura_id IS NOT NULL GROUP BY user_id, leitura_id
      ) x
      GROUP BY user_id
    )
    SELECT pe.user_id,
           COALESCE(pg.sem, 0)::int AS paginas,
           COALESCE(pg.ant, 0)::int AS paginas_ant,
           (SELECT COALESCE(sum(tempo_leitura_minutos), 0)::int FROM reg WHERE reg.user_id = pe.user_id AND dia BETWEEN v_ini AND v_fim) AS minutos,
           (SELECT count(DISTINCT dia)::int FROM reg WHERE reg.user_id = pe.user_id AND dia BETWEEN v_ini AND v_fim) AS dias,
           (SELECT count(*)::int FROM public.usuario_leituras ule JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
             WHERE ulv.user_id = pe.user_id AND ule.status = 'concluido' AND ule.data_fim BETWEEN v_ini AND v_fim) AS concluidos,
           public.ofensiva_de_leitura(pe.user_id, v_hoje) AS ofensiva
    FROM pessoas pe LEFT JOIN paginas pg ON pg.user_id = pe.user_id
  LOOP
    v_variacao := CASE WHEN r.paginas_ant > 0 THEN round((r.paginas - r.paginas_ant) * 100.0 / r.paginas_ant)::int END;
    v_msg := CASE
      WHEN r.dias = 0 THEN 'Semana passada não teve registro de leitura. Esta é uma nova chance: que tal começar hoje?'
      ELSE 'Você leu em ' || r.dias || CASE WHEN r.dias = 1 THEN ' dia' ELSE ' dias' END
        || CASE WHEN r.paginas > 0 THEN ', ' || r.paginas || CASE WHEN r.paginas = 1 THEN ' página' ELSE ' páginas' END ELSE '' END
        || CASE WHEN r.minutos > 0 THEN ' e ' || r.minutos || ' minutos' ELSE '' END
        || CASE
             WHEN v_variacao > 0 THEN '. São ' || v_variacao || '% a mais que na semana anterior. Continue assim!'
             WHEN v_variacao < 0 THEN '. Um pouco menos que na semana anterior, bora retomar o ritmo?'
             ELSE '. Continue assim!'
           END
    END;

    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, link_url, detalhes)
    VALUES (r.user_id, 'resumo_semanal', 'Seu resumo da semana', v_msg, '/leituras',
            jsonb_build_object('paginas', r.paginas, 'paginas_anterior', r.paginas_ant, 'minutos', r.minutos,
                               'dias', r.dias, 'concluidos', r.concluidos, 'ofensiva', r.ofensiva,
                               'variacao', v_variacao, 'inicio', v_ini, 'fim', v_fim));
    INSERT INTO public.preferencias_notificacao (user_id, resumo_semanal_em) VALUES (r.user_id, now())
    ON CONFLICT (user_id) DO UPDATE SET resumo_semanal_em = now();
    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.processar_resumo_semanal() FROM PUBLIC, anon, authenticated;

-- ── 6. Agendamentos ───────────────────────────────────────────────────────
DO $$
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job
  WHERE jobname IN ('lembretes-meta-diaria-inapp', 'lembretes-meta-diaria-email-push',
                    'lembretes-diarios', 'ofensiva-em-perigo', 'resumo-semanal', 'notificacoes-push');

  PERFORM cron.schedule('lembretes-diarios', '*/15 * * * *', 'SELECT public.processar_lembretes_diarios();');
  PERFORM cron.schedule('ofensiva-em-perigo', '30 0 * * *', 'SELECT public.processar_ofensiva_em_perigo();');
  PERFORM cron.schedule('resumo-semanal', '7 12 * * 1', 'SELECT public.processar_resumo_semanal();');
  PERFORM cron.schedule('notificacoes-push', '* * * * *', $job$
  SELECT net.http_post(
    url     := 'https://qiiuvlmauztjitflqcfd.supabase.co/functions/v1/enviar-notificacoes-push',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
               )
  ) AS request_id;
  $job$);
END;
$$;
