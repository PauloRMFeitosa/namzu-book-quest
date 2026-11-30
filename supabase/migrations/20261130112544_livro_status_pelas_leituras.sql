-- Status do livro na estante pelas leituras.
--
-- Aplicada no remoto em 30/11/2026 (versão 20261130112544).
--
-- O status do livro (usuario_livros.status) e o das leituras dele
-- (usuario_leituras.status) eram mantidos à mão por cada tela, e alguns
-- caminhos esqueciam de atualizar o livro. Resultado: livro concluído que
-- continuava "lendo", leitura começada com o livro em "quero ler", e o perfil
-- mostrando uma coisa e a estante outra.
--
-- A partir daqui o banco acerta o status do livro sempre que uma leitura é
-- criada, muda de status ou é apagada (antes o app fazia isso só ao remover
-- ou abandonar uma leitura). Regra:
--   - alguma leitura concluída, ou o livro já 'lido' -> 'lido' (o livro lido
--     não volta para 'lendo' na releitura, para não repetir XP e pedido de
--     avaliação ao concluir de novo);
--   - senão, alguma em andamento -> 'lendo';
--   - senão, alguma abandonada  -> 'abandonado';
--   - sem leituras: o livro que estava 'lendo' ou 'abandonado' volta para
--     'quero_ler'; os demais ficam como estão.
--
-- Na tela, o livro relido aparece em "Lendo" pela regra de
-- src/lib/statusNaEstante.ts, que olha as leituras.
--
-- Também acerta os livros que já estão desencontrados. Nesse acerto, os
-- gatilhos de XP e de pedido de avaliação ficam desligados: as leituras foram
-- concluídas há tempo, e a correção não deve gerar notificação nem pontos.

CREATE OR REPLACE FUNCTION public.status_do_livro_pelas_leituras(p_usuario_livro_id uuid, p_atual text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN bool_or(l.status = 'concluido') OR p_atual = 'lido' THEN 'lido'
    WHEN bool_or(l.status = 'lendo') THEN 'lendo'
    WHEN bool_or(l.status = 'abandonado') THEN 'abandonado'
    WHEN p_atual IN ('lendo', 'abandonado') THEN 'quero_ler'
    ELSE p_atual
  END
  FROM (SELECT status FROM public.usuario_leituras WHERE usuario_livro_id = p_usuario_livro_id
        UNION ALL SELECT NULL) l;
$$;

COMMENT ON FUNCTION public.status_do_livro_pelas_leituras(uuid, text) IS
  'Status que o livro deve ter na estante a partir das leituras dele.';

REVOKE ALL ON FUNCTION public.status_do_livro_pelas_leituras(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_sincronizar_status_do_livro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_livro uuid := COALESCE(NEW.usuario_livro_id, OLD.usuario_livro_id);
  v_atual text;
  v_novo text;
BEGIN
  SELECT status INTO v_atual FROM public.usuario_livros WHERE id = v_livro;
  IF NOT FOUND THEN
    RETURN NULL; -- o livro foi apagado junto (ON DELETE CASCADE)
  END IF;
  v_novo := public.status_do_livro_pelas_leituras(v_livro, v_atual);
  IF v_novo IS DISTINCT FROM v_atual THEN
    UPDATE public.usuario_livros SET status = v_novo WHERE id = v_livro;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_sincronizar_status_do_livro() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sincronizar_status_do_livro ON public.usuario_leituras;
CREATE TRIGGER trg_sincronizar_status_do_livro
  AFTER INSERT OR DELETE OR UPDATE OF status, usuario_livro_id ON public.usuario_leituras
  FOR EACH ROW EXECUTE FUNCTION public.trg_sincronizar_status_do_livro();

-- Acerto dos livros desencontrados, sem XP nem notificação.
ALTER TABLE public.usuario_livros DISABLE TRIGGER trg_gamificacao_livro_concluido;
ALTER TABLE public.usuario_livros DISABLE TRIGGER trg_usuario_livros_criar_avaliacao_update;

UPDATE public.usuario_livros ul
SET status = public.status_do_livro_pelas_leituras(ul.id, ul.status)
WHERE ul.status IS DISTINCT FROM public.status_do_livro_pelas_leituras(ul.id, ul.status);

ALTER TABLE public.usuario_livros ENABLE TRIGGER trg_gamificacao_livro_concluido;
ALTER TABLE public.usuario_livros ENABLE TRIGGER trg_usuario_livros_criar_avaliacao_update;
