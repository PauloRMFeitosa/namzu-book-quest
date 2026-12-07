-- Edições do clube (docs/edicoes.md).
--
-- AINDA NÃO APLICADA no remoto. Aplicar com o OK do Paulo, antes da mescla.
--
-- O clube passa a ter edições: períodos com nome, começo e fim, definidos por
-- quem organiza ("Ano de 2026", "Edição de lançamento"). Cada edição tem os
-- seus membros, a sua trilha de livros e os seus encontros. Canais, mensagens,
-- feed e conteúdos continuam os mesmos de uma edição para a outra.
--
-- Como funciona:
--   - Todo clube tem sempre uma edição em andamento. Os clubes que já existem
--     ganham a "Primeira edição", com tudo o que têm hoje.
--   - `clube_membros` continua sendo "quem faz parte agora", então nenhuma
--     política de acesso muda. `clube_edicao_membros` guarda quem participou
--     de cada edição.
--   - Quem organiza cria a próxima edição (em preparação), convida os membros
--     da atual e, quando quiser, inicia. Ao iniciar, ficam o organizador, os
--     co-curadores, quem aceitou o convite e quem entrou no clube depois que
--     a nova edição foi criada. Os demais saem do clube (status `removido`),
--     mas continuam vendo o histórico das edições de que participaram.
--   - Criar e gerir edições é um recurso de plano (`edicoes`). Entra no plano
--     Profissional; o plano Lançamento não tem.
--
-- Não apaga nem altera dado existente além de preencher as colunas novas.

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------
CREATE TABLE public.clube_edicoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clube_id uuid NOT NULL REFERENCES public.clubes(id) ON DELETE CASCADE,
  nome text NOT NULL,
  data_inicio date,
  data_fim date,
  status text NOT NULL DEFAULT 'preparacao',
  criada_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  iniciada_em timestamptz,
  encerrada_em timestamptz,
  CONSTRAINT clube_edicoes_nome_valido CHECK (char_length(btrim(nome)) BETWEEN 1 AND 60),
  CONSTRAINT clube_edicoes_status_valido CHECK (status IN ('preparacao', 'andamento', 'encerrada')),
  CONSTRAINT clube_edicoes_periodo_valido CHECK (data_inicio IS NULL OR data_fim IS NULL OR data_fim >= data_inicio)
);

COMMENT ON TABLE public.clube_edicoes IS
  'Edições do clube: períodos com membros, trilha e encontros próprios. Escrita só pelas funções clube_*_edicao.';

-- Uma em andamento e, no máximo, uma em preparação por clube.
CREATE UNIQUE INDEX clube_edicoes_uma_em_andamento ON public.clube_edicoes (clube_id) WHERE status = 'andamento';
CREATE UNIQUE INDEX clube_edicoes_uma_em_preparacao ON public.clube_edicoes (clube_id) WHERE status = 'preparacao';
CREATE INDEX clube_edicoes_clube ON public.clube_edicoes (clube_id, created_at);

CREATE TABLE public.clube_edicao_membros (
  edicao_id uuid NOT NULL REFERENCES public.clube_edicoes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clube_id uuid NOT NULL REFERENCES public.clubes(id) ON DELETE CASCADE,
  entrou_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edicao_id, user_id)
);

COMMENT ON TABLE public.clube_edicao_membros IS
  'Quem participou de cada edição do clube. Preenchida por gatilho quando a pessoa fica ativa no clube.';

CREATE INDEX clube_edicao_membros_usuario ON public.clube_edicao_membros (user_id, clube_id);

CREATE TABLE public.clube_edicao_convites (
  edicao_id uuid NOT NULL REFERENCES public.clube_edicoes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clube_id uuid NOT NULL REFERENCES public.clubes(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pendente',
  convidado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  respondido_em timestamptz,
  PRIMARY KEY (edicao_id, user_id),
  CONSTRAINT clube_edicao_convites_status_valido CHECK (status IN ('pendente', 'aceito', 'recusado'))
);

COMMENT ON TABLE public.clube_edicao_convites IS
  'Convite para a pessoa continuar na próxima edição do clube.';

CREATE INDEX clube_edicao_convites_usuario ON public.clube_edicao_convites (user_id, status);

ALTER TABLE public.clube_edicoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clube_edicao_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clube_edicao_convites ENABLE ROW LEVEL SECURITY;

-- Leitura. A escrita é toda pelas funções abaixo, então não há política de
-- INSERT, UPDATE ou DELETE.
CREATE POLICY "ver participacao nas edicoes" ON public.clube_edicao_membros
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_clube_membro(auth.uid(), clube_id)
    OR public.is_clube_curador(auth.uid(), clube_id)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE POLICY "ver convites de edicao" ON public.clube_edicao_convites
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_clube_curador(auth.uid(), clube_id)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- A edição aparece para quem enxerga o clube (a subconsulta respeita a
-- política de `clubes`) e para quem participou dela ou foi convidado.
CREATE POLICY "ver edicoes do clube" ON public.clube_edicoes
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.clubes c WHERE c.id = clube_edicoes.clube_id)
    OR EXISTS (SELECT 1 FROM public.clube_edicao_membros em
               WHERE em.edicao_id = clube_edicoes.id AND em.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.clube_edicao_convites ec
               WHERE ec.edicao_id = clube_edicoes.id AND ec.user_id = auth.uid())
  );

GRANT SELECT ON public.clube_edicoes TO anon, authenticated;
GRANT SELECT ON public.clube_edicao_membros, public.clube_edicao_convites TO authenticated;
GRANT ALL ON public.clube_edicoes, public.clube_edicao_membros, public.clube_edicao_convites TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Trilha e encontros passam a ser de uma edição
-- ---------------------------------------------------------------------------
ALTER TABLE public.clube_trilhas ADD COLUMN edicao_id uuid REFERENCES public.clube_edicoes(id) ON DELETE RESTRICT;
ALTER TABLE public.eventos ADD COLUMN edicao_id uuid REFERENCES public.clube_edicoes(id) ON DELETE SET NULL;

-- Primeira edição de cada clube, com o que ele tem hoje.
INSERT INTO public.clube_edicoes (clube_id, nome, data_inicio, status, criada_por, created_at, iniciada_em)
SELECT c.id, 'Primeira edição', c.created_at::date, 'andamento', c.curador_id, c.created_at, c.created_at
FROM public.clubes c;

INSERT INTO public.clube_edicao_membros (edicao_id, user_id, clube_id, entrou_em)
SELECT e.id, m.user_id, m.clube_id, COALESCE(m.data_entrada, now())
FROM public.clube_membros m
JOIN public.clube_edicoes e ON e.clube_id = m.clube_id AND e.status = 'andamento'
WHERE m.status = 'ativo';

UPDATE public.clube_trilhas t SET edicao_id = e.id
FROM public.clube_edicoes e WHERE e.clube_id = t.clube_id AND e.status = 'andamento';

UPDATE public.eventos ev SET edicao_id = e.id
FROM public.clube_edicoes e WHERE e.clube_id = ev.clube_id AND e.status = 'andamento';

ALTER TABLE public.clube_trilhas ALTER COLUMN edicao_id SET NOT NULL;
CREATE INDEX clube_trilhas_edicao ON public.clube_trilhas (edicao_id);
CREATE INDEX eventos_edicao ON public.eventos (edicao_id);

-- Edição em andamento do clube.
CREATE OR REPLACE FUNCTION public.clube_edicao_atual(p_clube_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status = 'andamento';
$$;

REVOKE ALL ON FUNCTION public.clube_edicao_atual(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_edicao_atual(uuid) TO authenticated, service_role;

-- Livro e encontro novos entram na edição em andamento. O app não precisa
-- informar a edição.
CREATE OR REPLACE FUNCTION public.trg_preenche_edicao_do_clube()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.edicao_id IS NULL AND NEW.clube_id IS NOT NULL THEN
    NEW.edicao_id := public.clube_edicao_atual(NEW.clube_id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_preenche_edicao_do_clube() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_clube_trilhas_edicao
  BEFORE INSERT ON public.clube_trilhas
  FOR EACH ROW EXECUTE FUNCTION public.trg_preenche_edicao_do_clube();

CREATE TRIGGER trg_eventos_edicao
  BEFORE INSERT ON public.eventos
  FOR EACH ROW EXECUTE FUNCTION public.trg_preenche_edicao_do_clube();

-- Clube novo já nasce com a primeira edição.
CREATE OR REPLACE FUNCTION public.trg_clubes_primeira_edicao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.clube_edicoes (clube_id, nome, data_inicio, status, criada_por, iniciada_em)
  VALUES (NEW.id, 'Primeira edição', current_date, 'andamento', NEW.curador_id, now());
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_clubes_primeira_edicao() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_clubes_primeira_edicao
  AFTER INSERT ON public.clubes
  FOR EACH ROW EXECUTE FUNCTION public.trg_clubes_primeira_edicao();

-- Quem fica ativo no clube entra na lista da edição em andamento.
CREATE OR REPLACE FUNCTION public.trg_clube_membros_edicao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_edicao uuid;
BEGIN
  IF NEW.status = 'ativo' THEN
    v_edicao := public.clube_edicao_atual(NEW.clube_id);
    IF v_edicao IS NOT NULL THEN
      INSERT INTO public.clube_edicao_membros (edicao_id, user_id, clube_id)
      VALUES (v_edicao, NEW.user_id, NEW.clube_id)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_clube_membros_edicao() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_clube_membros_edicao
  AFTER INSERT OR UPDATE OF status ON public.clube_membros
  FOR EACH ROW EXECUTE FUNCTION public.trg_clube_membros_edicao();

-- Quem participou de uma edição continua vendo os livros dela, mesmo depois
-- de sair do clube.
CREATE POLICY "ver trilha das edicoes de que participou" ON public.clube_trilhas
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.clube_edicao_membros em
            WHERE em.edicao_id = clube_trilhas.edicao_id AND em.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 3. "Livro atual" olha só a edição em andamento
-- ---------------------------------------------------------------------------
-- O convite, a página pública e a visão geral escolhem o livro atual entre os
-- livros da trilha. Com edições, a escolha fica entre os da edição em
-- andamento. As três funções são alteradas no lugar, trocando só o filtro; se
-- o trecho esperado não existir, a migração para.
DO $$
DECLARE
  v_def text;
  v_novo text;
BEGIN
  v_def := pg_get_functiondef('public.clube_convite(uuid)'::regprocedure);
  v_novo := replace(v_def, 'WHERE t.clube_id = c.id',
                    'WHERE t.clube_id = c.id AND t.edicao_id = public.clube_edicao_atual(c.id)');
  IF v_novo = v_def THEN RAISE EXCEPTION 'clube_convite: trecho da trilha não encontrado'; END IF;
  EXECUTE v_novo;

  v_def := pg_get_functiondef('public.clube_pagina_publica(text)'::regprocedure);
  v_novo := replace(v_def, 'WHERE t.clube_id = (SELECT id FROM clube)',
                    'WHERE t.edicao_id = public.clube_edicao_atual((SELECT id FROM clube))');
  IF v_novo = v_def THEN RAISE EXCEPTION 'clube_pagina_publica: trecho da trilha não encontrado'; END IF;
  EXECUTE v_novo;

  v_def := pg_get_functiondef('public.clube_visao_geral(uuid)'::regprocedure);
  v_novo := replace(v_def, 'WHERE t.clube_id = p_clube_id',
                    'WHERE t.clube_id = p_clube_id AND t.edicao_id = public.clube_edicao_atual(p_clube_id)');
  IF v_novo = v_def THEN RAISE EXCEPTION 'clube_visao_geral: trecho da trilha não encontrado'; END IF;
  EXECUTE v_novo;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Recurso de plano e notificação
-- ---------------------------------------------------------------------------
-- O plano do organizador inclui o recurso? Sem plano nenhum, nada é barrado,
-- como nos limites.
CREATE OR REPLACE FUNCTION public.clube_tem_recurso(p_clube_id uuid, p_recurso text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plano public.planos;
BEGIN
  v_plano := public.plano_do_organizador((SELECT c.curador_id FROM public.clubes c WHERE c.id = p_clube_id));
  RETURN v_plano.id IS NULL OR p_recurso = ANY (v_plano.recursos);
END;
$$;

REVOKE ALL ON FUNCTION public.clube_tem_recurso(uuid, text) FROM PUBLIC, anon, authenticated;

UPDATE public.planos SET recursos = array_append(recursos, 'edicoes')
WHERE chave = 'profissional' AND NOT ('edicoes' = ANY (recursos));

-- Tipo novo de notificação: convite para a próxima edição. Vai no grupo dos
-- avisos do clube (celular e e-mail).
ALTER TABLE public.notificacoes DROP CONSTRAINT notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo = ANY (ARRAY[
  'novo_conteudo', 'novo_comentario', 'missao', 'streak_risco', 'conquista', 'ranking', 'avaliacao_pendente',
  'clube_novo_membro', 'clube_curtida_post', 'clube_novo_evento', 'clube_novo_post', 'clube_novo_comentario',
  'clube_novo_livro_trilha', 'clube_novo_conteudo', 'meta_diaria_lembrete', 'clube_meta_leitura',
  'clube_lembrete_evento', 'clube_votacao_data', 'clube_aviso', 'lembrete_leitura', 'lembrete_diario',
  'resumo_semanal', 'clube_edicao_convite'
]));

CREATE OR REPLACE FUNCTION public.grupo_de_email_da_notificacao(p_tipo text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_tipo IN ('clube_novo_evento', 'clube_lembrete_evento', 'clube_votacao_data') THEN 'encontros'
    WHEN p_tipo IN ('clube_aviso', 'clube_edicao_convite') THEN 'avisos'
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

-- ---------------------------------------------------------------------------
-- 5. Funções de gestão (quem organiza)
-- ---------------------------------------------------------------------------
-- Confere quem chama e o plano. `p_so_dono` é para o que só o organizador faz.
CREATE OR REPLACE FUNCTION public.clube_edicoes_confere(p_clube_id uuid, p_so_dono boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_admin boolean;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.clubes c WHERE c.id = p_clube_id) THEN
    RAISE EXCEPTION 'Só quem organiza o clube gere as edições.' USING ERRCODE = '42501';
  END IF;
  v_admin := public.has_role(v_uid, 'admin'::public.app_role);
  IF p_so_dono AND NOT (public.is_clube_dono(v_uid, p_clube_id) OR v_admin) THEN
    RAISE EXCEPTION 'Só o organizador do clube inicia uma edição.' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_clube_curador(v_uid, p_clube_id) OR v_admin) THEN
    RAISE EXCEPTION 'Só quem organiza o clube gere as edições.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.clube_tem_recurso(p_clube_id, 'edicoes') THEN
    RAISE EXCEPTION 'As edições do clube fazem parte do plano Profissional.'
      USING ERRCODE = 'P0001', HINT = 'recurso_edicoes';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_edicoes_confere(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Nome e período já conferidos e limpos.
CREATE OR REPLACE FUNCTION public.clube_edicao_nome_valido(p_nome text, p_inicio date, p_fim date)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_nome text := btrim(COALESCE(p_nome, ''));
BEGIN
  IF v_nome = '' OR char_length(v_nome) > 60 THEN
    RAISE EXCEPTION 'Dê um nome de até 60 letras para a edição.' USING ERRCODE = '22023';
  END IF;
  IF p_inicio IS NOT NULL AND p_fim IS NOT NULL AND p_fim < p_inicio THEN
    RAISE EXCEPTION 'O fim da edição não pode ser antes do início.' USING ERRCODE = '22023';
  END IF;
  RETURN v_nome;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_edicao_nome_valido(text, date, date) FROM PUBLIC, anon, authenticated;

-- Cria a próxima edição, em preparação.
CREATE OR REPLACE FUNCTION public.clube_criar_edicao(p_clube_id uuid, p_nome text, p_data_inicio date, p_data_fim date)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text;
  v_id uuid;
BEGIN
  PERFORM public.clube_edicoes_confere(p_clube_id);
  v_nome := public.clube_edicao_nome_valido(p_nome, p_data_inicio, p_data_fim);

  IF EXISTS (SELECT 1 FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status = 'preparacao') THEN
    RAISE EXCEPTION 'O clube já tem uma edição em preparação. Inicie ou cancele essa antes de criar outra.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND lower(e.nome) = lower(v_nome)) THEN
    RAISE EXCEPTION 'O clube já tem uma edição com esse nome.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.clube_edicoes (clube_id, nome, data_inicio, data_fim, status, criada_por)
  VALUES (p_clube_id, v_nome, p_data_inicio, p_data_fim, 'preparacao', auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_criar_edicao(uuid, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_criar_edicao(uuid, text, date, date) TO authenticated, service_role;

-- Muda o nome e o período de uma edição (qualquer situação).
CREATE OR REPLACE FUNCTION public.clube_salvar_edicao(p_edicao_id uuid, p_nome text, p_data_inicio date, p_data_fim date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clube uuid;
  v_nome text;
BEGIN
  SELECT e.clube_id INTO v_clube FROM public.clube_edicoes e WHERE e.id = p_edicao_id;
  PERFORM public.clube_edicoes_confere(v_clube);
  v_nome := public.clube_edicao_nome_valido(p_nome, p_data_inicio, p_data_fim);

  IF EXISTS (SELECT 1 FROM public.clube_edicoes e
             WHERE e.clube_id = v_clube AND e.id <> p_edicao_id AND lower(e.nome) = lower(v_nome)) THEN
    RAISE EXCEPTION 'O clube já tem uma edição com esse nome.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.clube_edicoes
  SET nome = v_nome, data_inicio = p_data_inicio, data_fim = p_data_fim
  WHERE id = p_edicao_id;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_salvar_edicao(uuid, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_salvar_edicao(uuid, text, date, date) TO authenticated, service_role;

-- Cancela a edição em preparação. Os convites dela somem junto.
CREATE OR REPLACE FUNCTION public.clube_cancelar_edicao(p_edicao_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_edicao public.clube_edicoes;
BEGIN
  SELECT * INTO v_edicao FROM public.clube_edicoes e WHERE e.id = p_edicao_id;
  PERFORM public.clube_edicoes_confere(v_edicao.clube_id);
  IF v_edicao.status <> 'preparacao' THEN
    RAISE EXCEPTION 'Só a edição em preparação pode ser cancelada.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.notificacoes n WHERE n.tipo = 'clube_edicao_convite' AND n.referencia_id = p_edicao_id AND n.lida IS NOT TRUE;
  DELETE FROM public.clube_edicoes WHERE id = p_edicao_id;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_cancelar_edicao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_cancelar_edicao(uuid) TO authenticated, service_role;

-- Convida para a edição. Sem lista, convida todos os membros ativos que ainda
-- não foram convidados. Com lista, convida só quem é membro ativo ou já
-- participou de alguma edição do clube. Organizador e co-curadores não
-- precisam de convite. Devolve quantos convites saíram.
CREATE OR REPLACE FUNCTION public.clube_convidar_para_edicao(p_edicao_id uuid, p_user_ids uuid[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_edicao public.clube_edicoes;
  v_clube public.clubes;
  v_total integer;
BEGIN
  SELECT * INTO v_edicao FROM public.clube_edicoes e WHERE e.id = p_edicao_id;
  PERFORM public.clube_edicoes_confere(v_edicao.clube_id);
  IF v_edicao.status = 'encerrada' THEN
    RAISE EXCEPTION 'Esta edição já foi encerrada.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_clube FROM public.clubes c WHERE c.id = v_edicao.clube_id;

  WITH alvo AS (
    SELECT p.user_id
    FROM (
      SELECT m.user_id FROM public.clube_membros m
      WHERE m.clube_id = v_edicao.clube_id AND m.status = 'ativo'
      UNION
      SELECT em.user_id FROM public.clube_edicao_membros em WHERE em.clube_id = v_edicao.clube_id
    ) p
    WHERE (p_user_ids IS NULL OR p.user_id = ANY (p_user_ids))
      AND p.user_id <> v_clube.curador_id
      -- banido não volta por convite
      AND NOT EXISTS (SELECT 1 FROM public.clube_membros b
                      WHERE b.clube_id = v_edicao.clube_id AND b.user_id = p.user_id AND b.status = 'banido')
      -- sem lista, só quem está no clube agora
      AND (p_user_ids IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.clube_membros a
            WHERE a.clube_id = v_edicao.clube_id AND a.user_id = p.user_id AND a.status = 'ativo' AND a.papel <> 'co_curador'))
      -- edição em andamento: quem já está nela não precisa de convite
      AND NOT (v_edicao.status = 'andamento' AND EXISTS (
            SELECT 1 FROM public.clube_membros a
            WHERE a.clube_id = v_edicao.clube_id AND a.user_id = p.user_id AND a.status = 'ativo'))
  ),
  novos AS (
    INSERT INTO public.clube_edicao_convites (edicao_id, user_id, clube_id, convidado_por)
    SELECT p_edicao_id, a.user_id, v_edicao.clube_id, v_uid FROM alvo a
    ON CONFLICT (edicao_id, user_id) DO NOTHING
    RETURNING user_id
  ),
  avisados AS (
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, referencia_id, link_url)
    SELECT n.user_id,
           'clube_edicao_convite',
           'Convite: ' || v_edicao.nome,
           'O clube "' || v_clube.nome || '" vai começar a edição "' || v_edicao.nome
             || '". Confirme se você continua.',
           p_edicao_id,
           '/clubes/' || v_edicao.clube_id || '/edicoes/convite'
    FROM novos n
    RETURNING 1
  )
  SELECT count(*) INTO v_total FROM avisados;

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_convidar_para_edicao(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_convidar_para_edicao(uuid, uuid[]) TO authenticated, service_role;

-- Quem continua no clube quando a edição em preparação começar.
CREATE OR REPLACE FUNCTION public.clube_edicao_quem_fica(p_edicao_id uuid)
RETURNS TABLE (user_id uuid, fica boolean, motivo text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.user_id,
         x.motivo IS NOT NULL AS fica,
         x.motivo
  FROM public.clube_edicoes e
  JOIN public.clubes c ON c.id = e.clube_id
  JOIN public.clube_membros m ON m.clube_id = e.clube_id AND m.status = 'ativo'
  LEFT JOIN public.clube_edicao_convites ec ON ec.edicao_id = e.id AND ec.user_id = m.user_id
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN m.user_id = c.curador_id THEN 'organizador'
      WHEN m.papel = 'co_curador' THEN 'co_curador'
      WHEN ec.status = 'aceito' THEN 'aceitou'
      WHEN ec.status IS NULL AND m.data_entrada >= e.created_at THEN 'entrou_agora'
    END AS motivo
  ) x
  WHERE e.id = p_edicao_id;
$$;

REVOKE ALL ON FUNCTION public.clube_edicao_quem_fica(uuid) FROM PUBLIC, anon, authenticated;

-- Inicia a edição em preparação: encerra a atual, mantém no clube só quem
-- fica e leva para a nova edição os encontros futuros e os livros que ainda
-- não começaram. Só o organizador.
CREATE OR REPLACE FUNCTION public.clube_iniciar_edicao(p_edicao_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_edicao public.clube_edicoes;
  v_anterior uuid;
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_sairam integer;
  v_ficaram integer;
BEGIN
  SELECT * INTO v_edicao FROM public.clube_edicoes e WHERE e.id = p_edicao_id FOR UPDATE;
  PERFORM public.clube_edicoes_confere(v_edicao.clube_id, true);
  IF v_edicao.status <> 'preparacao' THEN
    RAISE EXCEPTION 'Só a edição em preparação pode ser iniciada.' USING ERRCODE = '22023';
  END IF;

  v_anterior := public.clube_edicao_atual(v_edicao.clube_id);

  -- Quem não fica sai do clube. O histórico da pessoa continua em
  -- clube_edicao_membros.
  WITH saem AS (
    UPDATE public.clube_membros m
    SET status = 'removido', papel = 'membro'
    FROM public.clube_edicao_quem_fica(p_edicao_id) q
    WHERE m.clube_id = v_edicao.clube_id AND m.user_id = q.user_id AND NOT q.fica
    RETURNING 1
  )
  SELECT count(*) INTO v_sairam FROM saem;

  UPDATE public.clube_edicoes
  SET status = 'encerrada', encerrada_em = now(), data_fim = COALESCE(data_fim, v_hoje)
  WHERE id = v_anterior;

  UPDATE public.clube_edicoes
  SET status = 'andamento', iniciada_em = now(), data_inicio = COALESCE(data_inicio, v_hoje)
  WHERE id = p_edicao_id;

  INSERT INTO public.clube_edicao_membros (edicao_id, user_id, clube_id)
  SELECT p_edicao_id, m.user_id, m.clube_id
  FROM public.clube_membros m
  WHERE m.clube_id = v_edicao.clube_id AND m.status = 'ativo'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_ficaram = ROW_COUNT;

  -- O que ainda não aconteceu vai para a nova edição.
  UPDATE public.eventos SET edicao_id = p_edicao_id
  WHERE clube_id = v_edicao.clube_id AND edicao_id = v_anterior AND inicio_em >= now();

  UPDATE public.clube_trilhas SET edicao_id = p_edicao_id
  WHERE clube_id = v_edicao.clube_id AND edicao_id = v_anterior AND data_inicio_sugerida > v_hoje;

  -- Convite sem resposta continua valendo: a pessoa ainda pode aceitar e voltar.
  RETURN jsonb_build_object('ficaram', v_ficaram, 'sairam', v_sairam);
END;
$$;

REVOKE ALL ON FUNCTION public.clube_iniciar_edicao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_iniciar_edicao(uuid) TO authenticated, service_role;

-- Traz um livro de uma edição anterior para a edição em andamento (para o
-- livro planejado sem data, que ficou na edição encerrada).
CREATE OR REPLACE FUNCTION public.clube_trazer_livro_para_edicao_atual(p_trilha_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clube uuid;
  v_atual uuid;
BEGIN
  SELECT t.clube_id INTO v_clube FROM public.clube_trilhas t WHERE t.id = p_trilha_id;
  PERFORM public.clube_edicoes_confere(v_clube);
  v_atual := public.clube_edicao_atual(v_clube);
  UPDATE public.clube_trilhas t
  SET edicao_id = v_atual,
      ordem = (SELECT COALESCE(max(o.ordem), 0) + 1 FROM public.clube_trilhas o WHERE o.clube_id = v_clube)
  WHERE t.id = p_trilha_id AND t.edicao_id <> v_atual;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_trazer_livro_para_edicao_atual(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_trazer_livro_para_edicao_atual(uuid) TO authenticated, service_role;

-- Tudo o que a seção Edições do painel mostra.
CREATE OR REPLACE FUNCTION public.clube_edicoes_painel(p_clube_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_curador uuid;
  v_plano public.planos;
  v_proxima uuid;
BEGIN
  SELECT c.curador_id INTO v_curador FROM public.clubes c WHERE c.id = p_clube_id;
  IF v_uid IS NULL OR v_curador IS NULL
     OR NOT (public.is_clube_curador(v_uid, p_clube_id) OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'Só quem organiza o clube vê as edições.' USING ERRCODE = '42501';
  END IF;

  v_plano := public.plano_do_organizador(v_curador);
  SELECT e.id INTO v_proxima FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status = 'preparacao';

  RETURN jsonb_build_object(
    'liberado', public.clube_tem_recurso(p_clube_id, 'edicoes'),
    'plano', v_plano.nome,
    'pode_iniciar', v_uid = v_curador OR public.has_role(v_uid, 'admin'::public.app_role),
    'edicoes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nome', e.nome,
        'data_inicio', e.data_inicio,
        'data_fim', e.data_fim,
        'status', e.status,
        'membros', CASE WHEN e.status = 'preparacao' THEN 0
                        ELSE (SELECT count(*) FROM public.clube_edicao_membros em WHERE em.edicao_id = e.id) END,
        'livros', (SELECT count(*) FROM public.clube_trilhas t WHERE t.edicao_id = e.id),
        'encontros', (SELECT count(*) FROM public.eventos ev WHERE ev.edicao_id = e.id)
      ) ORDER BY e.created_at DESC)
      FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id
    ), '[]'::jsonb),
    -- Membros de agora, com o convite para a próxima edição e se ficam.
    'membros', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'nome', COALESCE(p.nome_exibicao, p.username),
        'avatar_url', p.avatar_url,
        'papel', CASE WHEN m.user_id = v_curador THEN 'organizador' ELSE m.papel END,
        'convite', ec.status,
        'fica', q.fica,
        'motivo', q.motivo
      ) ORDER BY COALESCE(p.nome_exibicao, p.username))
      FROM public.clube_membros m
      LEFT JOIN public.perfis p ON p.user_id = m.user_id
      LEFT JOIN public.clube_edicao_convites ec ON ec.edicao_id = v_proxima AND ec.user_id = m.user_id
      LEFT JOIN public.clube_edicao_quem_fica(v_proxima) q ON q.user_id = m.user_id
      WHERE m.clube_id = p_clube_id AND m.status = 'ativo'
    ), '[]'::jsonb),
    -- Quem participou de alguma edição e não está mais no clube.
    'ex_membros', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', x.user_id,
        'nome', COALESCE(p.nome_exibicao, p.username),
        'avatar_url', p.avatar_url,
        'convite', (SELECT ec.status FROM public.clube_edicao_convites ec
                    JOIN public.clube_edicoes e ON e.id = ec.edicao_id
                    WHERE ec.user_id = x.user_id AND e.clube_id = p_clube_id AND e.status <> 'encerrada'
                    ORDER BY ec.created_at DESC LIMIT 1)
      ) ORDER BY COALESCE(p.nome_exibicao, p.username))
      FROM (SELECT DISTINCT em.user_id FROM public.clube_edicao_membros em WHERE em.clube_id = p_clube_id) x
      LEFT JOIN public.perfis p ON p.user_id = x.user_id
      WHERE NOT EXISTS (SELECT 1 FROM public.clube_membros m
                        WHERE m.clube_id = p_clube_id AND m.user_id = x.user_id AND m.status IN ('ativo', 'banido'))
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clube_edicoes_painel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_edicoes_painel(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Funções do membro
-- ---------------------------------------------------------------------------
-- Responde ao convite. Se a edição já começou e a pessoa aceita, ela volta a
-- ser membro ativo (o limite de membros do plano continua valendo).
CREATE OR REPLACE FUNCTION public.clube_responder_convite_edicao(p_edicao_id uuid, p_aceita boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_edicao public.clube_edicoes;
  v_status text;
BEGIN
  SELECT * INTO v_edicao FROM public.clube_edicoes e WHERE e.id = p_edicao_id;
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.clube_edicao_convites ec
                                  WHERE ec.edicao_id = p_edicao_id AND ec.user_id = v_uid) THEN
    RAISE EXCEPTION 'Não há convite para você nesta edição.' USING ERRCODE = '42501';
  END IF;
  IF v_edicao.status = 'encerrada' THEN
    RAISE EXCEPTION 'Esta edição já foi encerrada.' USING ERRCODE = '22023';
  END IF;

  IF v_edicao.status = 'andamento' THEN
    SELECT m.status INTO v_status FROM public.clube_membros m
    WHERE m.clube_id = v_edicao.clube_id AND m.user_id = v_uid;
    IF v_status = 'banido' THEN
      RAISE EXCEPTION 'Você foi removido deste clube pelo organizador.' USING ERRCODE = '42501';
    END IF;
    IF p_aceita AND v_status IS DISTINCT FROM 'ativo' THEN
      INSERT INTO public.clube_membros (clube_id, user_id, status, papel, data_entrada)
      VALUES (v_edicao.clube_id, v_uid, 'ativo', 'membro', now())
      ON CONFLICT (clube_id, user_id) DO UPDATE SET status = 'ativo', data_entrada = now();
    END IF;
  END IF;

  UPDATE public.clube_edicao_convites
  SET status = CASE WHEN p_aceita THEN 'aceito' ELSE 'recusado' END, respondido_em = now()
  WHERE edicao_id = p_edicao_id AND user_id = v_uid;

  UPDATE public.notificacoes SET lida = true
  WHERE user_id = v_uid AND tipo = 'clube_edicao_convite' AND referencia_id = p_edicao_id;

  RETURN CASE WHEN p_aceita THEN 'aceito' ELSE 'recusado' END;
END;
$$;

REVOKE ALL ON FUNCTION public.clube_responder_convite_edicao(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_responder_convite_edicao(uuid, boolean) TO authenticated, service_role;

-- O que o membro (ou ex-membro) vê das edições de um clube: a atual, o
-- convite dele para a próxima e as anteriores com livros e encontros. Quem
-- está no clube vê todas as anteriores; quem saiu vê as de que participou.
-- Também é o que a página do convite usa, então funciona para clube privado
-- e para quem já não é membro.
CREATE OR REPLACE FUNCTION public.clube_edicoes_do_membro(p_clube_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clube public.clubes;
  v_ve_tudo boolean;
BEGIN
  SELECT * INTO v_clube FROM public.clubes c WHERE c.id = p_clube_id AND c.is_ativo = true;
  IF v_uid IS NULL OR v_clube.id IS NULL THEN
    RAISE EXCEPTION 'Clube não encontrado.' USING ERRCODE = '42501';
  END IF;

  v_ve_tudo := public.is_clube_membro(v_uid, p_clube_id)
               OR public.is_clube_curador(v_uid, p_clube_id)
               OR public.has_role(v_uid, 'admin'::public.app_role);

  IF NOT v_ve_tudo
     AND NOT EXISTS (SELECT 1 FROM public.clube_edicao_membros em WHERE em.clube_id = p_clube_id AND em.user_id = v_uid)
     AND NOT EXISTS (SELECT 1 FROM public.clube_edicao_convites ec WHERE ec.clube_id = p_clube_id AND ec.user_id = v_uid) THEN
    -- Quem nunca fez parte só sabe o nome da edição atual, e só de clube que ele enxerga.
    IF v_clube.visibilidade = 'privado' THEN
      RAISE EXCEPTION 'Clube não encontrado.' USING ERRCODE = '42501';
    END IF;
    RETURN jsonb_build_object(
      'clube', jsonb_build_object('id', v_clube.id, 'nome', v_clube.nome, 'imagem_capa_url', v_clube.imagem_capa_url),
      'membro', false,
      'total', (SELECT count(*) FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status <> 'preparacao'),
      'atual', (SELECT jsonb_build_object('id', e.id, 'nome', e.nome, 'data_inicio', e.data_inicio, 'data_fim', e.data_fim)
                FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status = 'andamento'),
      'convite', NULL,
      'anteriores', '[]'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'clube', jsonb_build_object('id', v_clube.id, 'nome', v_clube.nome, 'imagem_capa_url', v_clube.imagem_capa_url),
    'membro', public.is_clube_membro(v_uid, p_clube_id),
    'total', (SELECT count(*) FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status <> 'preparacao'),
    'atual', (SELECT jsonb_build_object('id', e.id, 'nome', e.nome, 'data_inicio', e.data_inicio, 'data_fim', e.data_fim)
              FROM public.clube_edicoes e WHERE e.clube_id = p_clube_id AND e.status = 'andamento'),
    -- Convite mais recente da pessoa para uma edição que ainda não acabou.
    'convite', (
      SELECT jsonb_build_object(
        'edicao_id', e.id, 'nome', e.nome, 'data_inicio', e.data_inicio, 'data_fim', e.data_fim,
        'edicao_status', e.status, 'status', ec.status
      )
      FROM public.clube_edicao_convites ec
      JOIN public.clube_edicoes e ON e.id = ec.edicao_id
      WHERE ec.clube_id = p_clube_id AND ec.user_id = v_uid AND e.status <> 'encerrada'
      ORDER BY ec.created_at DESC
      LIMIT 1
    ),
    'anteriores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nome', e.nome,
        'data_inicio', e.data_inicio,
        'data_fim', e.data_fim,
        'participou', EXISTS (SELECT 1 FROM public.clube_edicao_membros em WHERE em.edicao_id = e.id AND em.user_id = v_uid),
        'membros', (SELECT count(*) FROM public.clube_edicao_membros em WHERE em.edicao_id = e.id),
        'livros', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'trilha_id', t.id, 'obra_id', o.id, 'titulo', o.titulo_original, 'capa_url', o.capa_padrao_url,
            'autor', (SELECT string_agg(a.nome_completo, ', ' ORDER BY oa.ordem)
                      FROM public.obra_autores oa JOIN public.autores a ON a.id = oa.autor_id
                      WHERE oa.obra_id = o.id)
          ) ORDER BY t.ordem)
          FROM public.clube_trilhas t JOIN public.obras o ON o.id = t.obra_id
          WHERE t.edicao_id = e.id
        ), '[]'::jsonb),
        'encontros', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id', ev.id, 'titulo', ev.titulo, 'inicio_em', ev.inicio_em) ORDER BY ev.inicio_em)
          FROM public.eventos ev WHERE ev.edicao_id = e.id
        ), '[]'::jsonb)
      ) ORDER BY e.encerrada_em DESC NULLS LAST)
      FROM public.clube_edicoes e
      WHERE e.clube_id = p_clube_id AND e.status = 'encerrada'
        AND (v_ve_tudo OR EXISTS (SELECT 1 FROM public.clube_edicao_membros em
                                  WHERE em.edicao_id = e.id AND em.user_id = v_uid))
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clube_edicoes_do_membro(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clube_edicoes_do_membro(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
