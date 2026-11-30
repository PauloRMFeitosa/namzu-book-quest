-- Notificações também por e-mail (docs/notificacoes-email.md).
--
-- As notificações do app (tabela notificacoes) passam a ir também para o
-- e-mail da pessoa, a menos que ela desligue em Configurações. O envio é da
-- Edge Function enviar-notificacoes-email, chamada pelo pg_cron a cada 10
-- minutos, que junta numa mensagem só o que chegou para cada pessoa.
--
-- Regras:
--   - espera 5 minutos: o que a pessoa já leu no app nesse tempo não vai;
--   - só notificações das últimas 24 horas (as antigas nunca vão);
--   - só os tipos que valem um e-mail (avisos, encontros, votações, metas e
--     novidades do clube). Curtidas, conquistas e pedidos de avaliação ficam
--     só no app;
--   - só para e-mail confirmado e com a preferência ligada (padrão ligada).

-- Preferência da pessoa. Sem linha, vale ligado.
CREATE TABLE IF NOT EXISTS public.preferencias_notificacao (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.preferencias_notificacao IS
  'Como a pessoa quer receber as notificações. email = também por e-mail. Sem linha, vale o padrão (ligado).';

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

-- Situação do e-mail de cada notificação. Null = ainda não decidido.
ALTER TABLE public.notificacoes
  ADD COLUMN IF NOT EXISTS email_situacao text,
  ADD COLUMN IF NOT EXISTS email_em timestamptz;

ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_email_situacao_valida;
ALTER TABLE public.notificacoes
  ADD CONSTRAINT notificacoes_email_situacao_valida
  CHECK (email_situacao IS NULL OR email_situacao IN ('enviado', 'ignorado', 'erro', 'anterior'));

COMMENT ON COLUMN public.notificacoes.email_situacao IS
  'E-mail da notificação: null (a decidir), enviado, ignorado (lida no app, tipo sem e-mail ou preferência desligada), erro ou anterior (já existia quando o envio começou).';

-- O que já existia não vai por e-mail.
UPDATE public.notificacoes SET email_situacao = 'anterior' WHERE email_situacao IS NULL;

CREATE INDEX IF NOT EXISTS notificacoes_email_a_decidir
  ON public.notificacoes (created_at) WHERE email_situacao IS NULL;

-- Tipos que valem um e-mail.
CREATE OR REPLACE FUNCTION public.notificacao_vai_por_email(p_tipo text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_tipo = ANY (ARRAY[
    'clube_aviso',
    'clube_lembrete_evento',
    'clube_novo_evento',
    'clube_votacao_data',
    'clube_meta_leitura',
    'clube_novo_livro_trilha',
    'clube_novo_post',
    'clube_novo_comentario',
    'clube_novo_membro'
  ]);
$$;

-- Notificações prontas para o e-mail. Antes, marca como ignoradas as que não
-- vão (lida no app, tipo sem e-mail, preferência desligada, sem e-mail
-- confirmado) e as que passaram de 24 horas sem envio. Só a chave de serviço
-- chama (Edge Function enviar-notificacoes-email).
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
      OR NOT public.notificacao_vai_por_email(n.tipo)
      OR EXISTS (SELECT 1 FROM public.preferencias_notificacao p WHERE p.user_id = n.user_id AND NOT p.email)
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

-- Desliga o e-mail de uma pessoa (link "não quero mais receber" do e-mail).
-- Só a chave de serviço chama, depois de conferir a assinatura do link.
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

-- Envio a cada 10 minutos, com o segredo do agendador guardado no Vault
-- (mesmo padrão de lembretes-meta-diaria-email-push).
DO $$
BEGIN
  PERFORM cron.unschedule('notificacoes-email') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'notificacoes-email');
END $$;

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
