-- Importação diária do acervo (docs/importacao-acervo.md).
-- Usa a cota do Google Books que o app não gastou no dia para trazer os
-- livros mais lidos em português, só com dados completos.

-- ── 1. Consumo do Google Books por dia (dia da cota, no horário do Pacífico) ──
CREATE TABLE IF NOT EXISTS public.google_books_consumo (
  dia date PRIMARY KEY,
  consultas integer NOT NULL DEFAULT 0,
  consultas_importacao integer NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.google_books_consumo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê o consumo do Google Books" ON public.google_books_consumo;
CREATE POLICY "Admin lê o consumo do Google Books" ON public.google_books_consumo
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.registrar_consulta_google_books(p_qtd integer DEFAULT 1, p_importacao boolean DEFAULT false)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.google_books_consumo AS c (dia, consultas, consultas_importacao)
  VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date, p_qtd, CASE WHEN p_importacao THEN p_qtd ELSE 0 END)
  ON CONFLICT (dia) DO UPDATE
    SET consultas = c.consultas + EXCLUDED.consultas,
        consultas_importacao = c.consultas_importacao + EXCLUDED.consultas_importacao,
        atualizado_em = now()
  RETURNING consultas;
$$;
REVOKE ALL ON FUNCTION public.registrar_consulta_google_books(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_consulta_google_books(integer, boolean) TO service_role;

-- ── 2. Fila de livros candidatos (mais lidos do Open Library com edição brasileira) ──
CREATE TABLE IF NOT EXISTS public.acervo_candidatos (
  isbn13 text PRIMARY KEY,
  ol_work text,
  titulo text NOT NULL,
  autor text,
  ano_original integer,
  leituras integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'importado', 'ja_existe', 'incompleto', 'nao_encontrado', 'erro')),
  motivo text,
  obra_id uuid REFERENCES public.obras(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  consultado_em timestamptz
);
CREATE INDEX IF NOT EXISTS acervo_candidatos_pendentes_idx
  ON public.acervo_candidatos (leituras DESC) WHERE status = 'pendente';
ALTER TABLE public.acervo_candidatos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê os candidatos do acervo" ON public.acervo_candidatos;
CREATE POLICY "Admin lê os candidatos do acervo" ON public.acervo_candidatos
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- ── 3. Histórico das execuções ──
CREATE TABLE IF NOT EXISTS public.acervo_importacao_execucoes (
  id bigserial PRIMARY KEY,
  dia date NOT NULL,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  terminado_em timestamptz,
  orcamento integer NOT NULL DEFAULT 0,
  consultas integer NOT NULL DEFAULT 0,
  importados integer NOT NULL DEFAULT 0,
  ja_existentes integer NOT NULL DEFAULT 0,
  incompletos integer NOT NULL DEFAULT 0,
  nao_encontrados integer NOT NULL DEFAULT 0,
  erros integer NOT NULL DEFAULT 0,
  candidatos_novos integer NOT NULL DEFAULT 0,
  parou_por text
);
ALTER TABLE public.acervo_importacao_execucoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lê as execuções da importação" ON public.acervo_importacao_execucoes;
CREATE POLICY "Admin lê as execuções da importação" ON public.acervo_importacao_execucoes
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- ── 4. Configuração (Admin pode mudar em app_settings) ──
INSERT INTO public.app_settings (key, value)
VALUES ('importacao_acervo', '{"ativa": true, "limite_diario": 1000, "reserva": 150, "por_execucao": 60, "pagina_open_library": 1}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ── 5. Agendamento: a cada 10 minutos, de 05:00 a 06:50 UTC (02:00 a 03:50 em
-- Brasília), antes da cota do Google zerar à meia-noite do Pacífico. ──
DO $$
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = 'importacao-acervo';
  PERFORM cron.schedule('importacao-acervo', '*/10 5-6 * * *', $job$
  SELECT net.http_post(
    url     := 'https://qiiuvlmauztjitflqcfd.supabase.co/functions/v1/importar-acervo',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
               ),
    timeout_milliseconds := 150000
  ) AS request_id;
  $job$);
END;
$$;
