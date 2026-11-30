-- Notificações por e-mail, preferências por grupo, lembrete de leitura
-- parada e aviso de último dia da meta do clube (docs/notificacoes-email.md).
--
-- Aplicada no remoto em 30/11/2026 (versão 20261130125257).
--
-- 1. As notificações do app (tabela notificacoes) passam a ir também por
--    e-mail. A Edge Function enviar-notificacoes-email, chamada pelo pg_cron
--    a cada 10 minutos, junta numa mensagem só o que chegou para cada pessoa.
--    Espera 5 minutos (o que foi lido no app nesse tempo não vai), só envia
--    notificações das últimas 24 horas e só para e-mail confirmado.
-- 2. A pessoa escolhe em Configurações: uma chave geral e uma por grupo
--    (encontros, avisos, leitura do clube, conversas, novos membros e
--    lembretes de leitura). Curtidas, conquistas e pedidos de avaliação não
--    vão por e-mail.
-- 3. Lembrete de leitura parada: livro em andamento sem registro no período
--    escolhido (diário, semanal, quinzenal ou mensal; padrão semanal) gera
--    uma notificação com até 3 livros. Roda todo dia às 10h de Brasília.
-- 4. Meta do clube: além do aviso de 2 dias antes, um aviso no último dia
--    para quem ainda não chegou lá.

-- ── Preferências ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.preferencias_notificacao (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email boolean NOT NULL DEFAULT true,
  email_encontros boolean NOT NULL DEFAULT true,
  email_avisos boolean NOT NULL DEFAULT true,
  email_leitura_clube boolean NOT NULL DEFAULT true,
  email_conversas boolean NOT NULL DEFAULT true,
  email_novos_membros boolean NOT NULL DEFAULT true,
  email_lembretes boolean NOT NULL DEFAULT true,
  lembrete_leitura text NOT NULL DEFAULT 'semanal'
    CHECK (lembrete_leitura IN ('desligado', 'diario', 'semanal', 'quinzenal', 'mensal')),
  lembrete_leitura_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.preferencias_notificacao IS
  'Como a pessoa quer receber as notificações. Sem linha, valem os padrões (tudo ligado, lembrete semanal).';
COMMENT ON COLUMN public.preferencias_notificacao.email IS 'Chave geral do e-mail. Desligada, nenhum e-mail vai.';
COMMENT ON COLUMN public.preferencias_notificacao.lembrete_leitura_em IS 'Último lembrete de leitura parada enviado.';

ALTER TABLE public.preferencias_notificacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "preferencias_notificacao: ler a própria" ON public.preferencias_notificacao;
CREATE POLICY "preferencias_notificacao: ler a própria" ON public.preferencias_notificacao
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "preferencias_notificacao: criar a própria" ON public.preferencias_notificacao;
CREATE POLICY "preferencias_notificacao: criar a própria" ON public.preferencias_notificacao
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "preferencias_notificacao: mudar a própria" ON public.preferencias_notificacao;
CREATE POLICY "preferencias_notificacao: mudar a própria" ON public.preferencias_notificacao
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.preferencias_notificacao TO authenticated;

-- ── Tipo novo de notificação ──────────────────────────────────────────────
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo = ANY (ARRAY[
  'novo_conteudo', 'novo_comentario', 'missao', 'streak_risco', 'conquista', 'ranking',
  'avaliacao_pendente', 'clube_novo_membro', 'clube_curtida_post', 'clube_novo_evento',
  'clube_novo_post', 'clube_novo_comentario', 'clube_novo_livro_trilha', 'clube_novo_conteudo',
  'meta_diaria_lembrete', 'clube_meta_leitura', 'clube_lembrete_evento', 'clube_votacao_data',
  'clube_aviso', 'lembrete_leitura'
]));

-- ── Situação do e-mail de cada notificação ────────────────────────────────
ALTER TABLE public.notificacoes
  ADD COLUMN IF NOT EXISTS email_situacao text,
  ADD COLUMN IF NOT EXISTS email_em timestamptz;

ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_email_situacao_valida;
ALTER TABLE public.notificacoes
  ADD CONSTRAINT notificacoes_email_situacao_valida
  CHECK (email_situacao IS NULL OR email_situacao IN ('enviado', 'ignorado', 'erro', 'anterior'));

COMMENT ON COLUMN public.notificacoes.email_situacao IS
  'E-mail da notificação: null (a decidir), enviado, ignorado (lida no app, grupo sem e-mail ou desligado), erro ou anterior (já existia quando o envio começou).';

-- O que já existia não vai por e-mail.
UPDATE public.notificacoes SET email_situacao = 'anterior' WHERE email_situacao IS NULL;

CREATE INDEX IF NOT EXISTS notificacoes_email_a_decidir
  ON public.notificacoes (created_at) WHERE email_situacao IS NULL;

-- Grupo de e-mail de cada tipo. Null = não vai por e-mail.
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
  END;
$$;

-- A pessoa quer este grupo por e-mail? Sem linha de preferência, quer.
CREATE OR REPLACE FUNCTION public.quer_email_do_grupo(p_user_id uuid, p_grupo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_grupo IS NOT NULL AND COALESCE((
    SELECT p.email AND CASE p_grupo
      WHEN 'encontros' THEN p.email_encontros
      WHEN 'avisos' THEN p.email_avisos
      WHEN 'leitura_clube' THEN p.email_leitura_clube
      WHEN 'conversas' THEN p.email_conversas
      WHEN 'novos_membros' THEN p.email_novos_membros
      WHEN 'lembretes' THEN p.email_lembretes
      ELSE false
    END
    FROM public.preferencias_notificacao p WHERE p.user_id = p_user_id
  ), true);
$$;

REVOKE ALL ON FUNCTION public.quer_email_do_grupo(uuid, text) FROM PUBLIC, anon, authenticated;

-- Notificações prontas para o e-mail. Antes, marca como ignoradas as que não
-- vão e as que passaram de 24 horas sem envio. Só a chave de serviço chama.
CREATE OR REPLACE FUNCTION public.notificacoes_email_pendentes(p_limite int DEFAULT 300)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  email text,
  nome text,
  tipo text,
  titulo text,
  mensagem text,
  link_url text,
  created_at timestamptz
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
         n.tipo, n.titulo, n.mensagem, n.link_url, n.created_at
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

-- Desliga todos os e-mails de uma pessoa (link "não quero mais receber").
CREATE OR REPLACE FUNCTION public.desligar_email_de_notificacoes(p_user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.preferencias_notificacao (user_id, email, atualizado_em)
  VALUES (p_user_id, false, now())
  ON CONFLICT (user_id) DO UPDATE SET email = false, atualizado_em = now();
$$;

REVOKE ALL ON FUNCTION public.desligar_email_de_notificacoes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.desligar_email_de_notificacoes(uuid) TO service_role;

-- ── Lembrete de leitura parada ────────────────────────────────────────────
-- Para cada pessoa com o lembrete ligado, junta as leituras em andamento sem
-- registro de progresso no período (o início da leitura conta quando ainda
-- não há registro) e, se não recebeu lembrete no mesmo período, cria uma
-- notificação com até 3 livros, os mais parados primeiro. A folga de 2 horas
-- evita pular um dia por causa do horário do agendamento.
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
             COALESCE(max(lp.data_registro), ule.data_inicio::timestamptz, ule.created_at) AS ultimo
      FROM public.usuario_leituras ule
      JOIN public.usuario_livros ulv ON ulv.id = ule.usuario_livro_id
      LEFT JOIN public.obras o ON o.id = ulv.obra_id
      LEFT JOIN public.leituras l ON l.usuario_leitura_id = ule.id
      LEFT JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
      WHERE ule.status = 'lendo'
      GROUP BY ulv.user_id, ule.id, o.titulo_original, ule.data_inicio, ule.created_at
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
           (array_agg(leitura_id ORDER BY ordem))[1] AS primeira
    FROM paradas
    GROUP BY user_id
  LOOP
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, referencia_id, link_url)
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
      CASE WHEN r.quantas = 1 THEN '/leituras/' || r.primeira ELSE '/leituras' END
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

-- ── Meta do clube: aviso também no último dia ─────────────────────────────
ALTER TABLE public.clube_metas_leitura ADD COLUMN IF NOT EXISTS aviso_final_enviado_em timestamptz;

COMMENT ON COLUMN public.clube_metas_leitura.aviso_final_enviado_em IS
  'Aviso do último dia da meta, para quem ainda não chegou lá. Só sai se o primeiro aviso foi num dia anterior.';

CREATE OR REPLACE FUNCTION public.processar_avisos_meta_clube()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  r record;
  v_prazo text;
  v_enviados integer;
  v_total integer := 0;
BEGIN
  -- Último dia: só para metas já avisadas num dia anterior, para não repetir.
  FOR r IN
    SELECT m.id, m.clube_id, m.titulo, m.percentual_alvo, t.obra_id,
           o.titulo_original AS livro, c.nome AS clube
    FROM public.clube_metas_leitura m
    JOIN public.clube_trilhas t ON t.id = m.trilha_id
    JOIN public.obras o ON o.id = t.obra_id
    JOIN public.clubes c ON c.id = m.clube_id
    WHERE m.aviso_final_enviado_em IS NULL
      AND m.data_limite = v_hoje
      AND m.aviso_enviado_em IS NOT NULL
      AND (m.aviso_enviado_em AT TIME ZONE 'America/Sao_Paulo')::date < v_hoje
      AND c.is_ativo
    FOR UPDATE OF m SKIP LOCKED
  LOOP
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, referencia_id, link_url)
    SELECT cm.user_id,
           'clube_meta_leitura',
           'Último dia da meta do clube',
           'Hoje é o último dia da meta "' || r.titulo || '" de "' || COALESCE(r.livro, 'livro do clube')
             || '" no clube "' || COALESCE(r.clube, 'seu clube') || '". Registre seu progresso.',
           r.clube_id,
           '/clubes/' || r.clube_id || '?tab=leituras'
    FROM public.clube_membros cm
    LEFT JOIN LATERAL (
      SELECT bool_or(ul.status = 'concluido') AS concluiu, max(lp.percentual_lido) AS percentual
      FROM public.usuario_leituras ul
      JOIN public.usuario_livros ulv ON ulv.id = ul.usuario_livro_id
      LEFT JOIN public.leituras l ON l.usuario_leitura_id = ul.id
      LEFT JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
      WHERE ul.clube_id = r.clube_id AND ulv.obra_id = r.obra_id AND ulv.user_id = cm.user_id
    ) p ON true
    WHERE cm.clube_id = r.clube_id
      AND cm.status = 'ativo'
      AND NOT COALESCE(p.concluiu, false)
      AND (r.percentual_alvo IS NULL OR COALESCE(p.percentual, 0) < r.percentual_alvo);

    GET DIAGNOSTICS v_enviados = ROW_COUNT;
    v_total := v_total + v_enviados;
    UPDATE public.clube_metas_leitura SET aviso_final_enviado_em = now() WHERE id = r.id;
  END LOOP;

  -- Primeiro aviso: a meta termina em até 2 dias (como antes).
  FOR r IN
    SELECT m.id, m.clube_id, m.titulo, m.percentual_alvo, m.data_limite,
           t.obra_id, o.titulo_original AS livro, c.nome AS clube
    FROM public.clube_metas_leitura m
    JOIN public.clube_trilhas t ON t.id = m.trilha_id
    JOIN public.obras o ON o.id = t.obra_id
    JOIN public.clubes c ON c.id = m.clube_id
    WHERE m.aviso_enviado_em IS NULL
      AND m.data_limite BETWEEN v_hoje AND v_hoje + 2
      AND c.is_ativo
    ORDER BY m.data_limite, m.created_at
    FOR UPDATE OF m SKIP LOCKED
  LOOP
    v_prazo := CASE r.data_limite - v_hoje
      WHEN 0 THEN 'termina hoje'
      WHEN 1 THEN 'termina amanhã'
      ELSE 'termina em 2 dias'
    END;

    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, referencia_id, link_url)
    SELECT cm.user_id,
           'clube_meta_leitura',
           'Meta de leitura do clube',
           'A meta "' || r.titulo || '" de "' || COALESCE(r.livro, 'livro do clube') || '" '
             || v_prazo || ' no clube "' || COALESCE(r.clube, 'seu clube') || '". Registre seu progresso.',
           r.clube_id,
           '/clubes/' || r.clube_id || '?tab=leituras'
    FROM public.clube_membros cm
    LEFT JOIN LATERAL (
      SELECT bool_or(ul.status = 'concluido') AS concluiu, max(lp.percentual_lido) AS percentual
      FROM public.usuario_leituras ul
      JOIN public.usuario_livros ulv ON ulv.id = ul.usuario_livro_id
      LEFT JOIN public.leituras l ON l.usuario_leitura_id = ul.id
      LEFT JOIN public.leitura_progresso lp ON lp.leitura_id = l.id
      WHERE ul.clube_id = r.clube_id AND ulv.obra_id = r.obra_id AND ulv.user_id = cm.user_id
    ) p ON true
    WHERE cm.clube_id = r.clube_id
      AND cm.status = 'ativo'
      AND NOT COALESCE(p.concluiu, false)
      AND (r.percentual_alvo IS NULL OR COALESCE(p.percentual, 0) < r.percentual_alvo);

    GET DIAGNOSTICS v_enviados = ROW_COUNT;
    v_total := v_total + v_enviados;
    UPDATE public.clube_metas_leitura SET aviso_enviado_em = now() WHERE id = r.id;
  END LOOP;

  RETURN v_total;
END;
$function$;

-- ── Agendamentos ──────────────────────────────────────────────────────────
DO $$
BEGIN
  PERFORM cron.unschedule('notificacoes-email') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'notificacoes-email');
  PERFORM cron.unschedule('lembretes-leitura') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembretes-leitura');
END $$;

-- E-mail a cada 10 minutos, com o segredo do agendador guardado no Vault.
SELECT cron.schedule(
  'notificacoes-email',
  '*/10 * * * *',
  $cron$
  SELECT net.http_post(
    url     := 'https://qiiuvlmauztjitflqcfd.supabase.co/functions/v1/enviar-notificacoes-email',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
               )
  ) AS request_id;
  $cron$
);

-- Lembrete de leitura parada todo dia às 10h07 de Brasília (13h07 UTC).
SELECT cron.schedule('lembretes-leitura', '7 13 * * *', 'SELECT public.processar_lembretes_leitura()');
