import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { CalendarRange, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CarregandoCriacao } from "@/components/criacao/CarregandoCriacao";
import { AcoesCriacao, ErroCriacao, PaginaCriacao, SecaoCriacao } from "@/components/criacao/PaginaCriacao";
import { useAcessoGestao } from "@/hooks/clubes/useAcessoGestao";
import { useCriarEdicao, usePainelDeEdicoes } from "@/hooks/clubes/useEdicoes";
import { useRascunho } from "@/hooks/useRascunho";
import { EDICAO_VAZIA, MAXIMO_NOME_EDICAO, periodoDaEdicao, sugestoesDeNome, validarEdicao } from "@/lib/edicoes";

const draftKey = (clubeId: string) => `draft-edicao-${clubeId}`;

// Cria a próxima edição do clube, em preparação. A edição atual continua
// valendo até o organizador iniciar a nova, no painel.
const CriarEdicao = () => {
  const { id: clubeId = "" } = useParams();
  const navigate = useNavigate();
  const voltarPara = `/clubes/${clubeId}/painel?secao=edicoes`;
  const { clube, carregando, liberado } = useAcessoGestao(clubeId);
  const { data: painel, isLoading: carregandoPainel } = usePainelDeEdicoes(clubeId, liberado);
  const { dados, mudar, limpar } = useRascunho(draftKey(clubeId), EDICAO_VAZIA);
  const criar = useCriarEdicao(clubeId);
  const [tentouSalvar, setTentouSalvar] = useState(false);

  if (carregando || (liberado && carregandoPainel)) return <CarregandoCriacao />;
  if (!liberado) return <Navigate to={`/clubes/${clubeId}`} replace />;
  // Plano sem edições, ou já existe uma em preparação: a seção do painel explica.
  const emPreparacao = painel?.edicoes.some((e) => e.status === "preparacao");
  if (painel && (!painel.liberado || emPreparacao)) return <Navigate to={voltarPara} replace />;

  const atual = painel?.edicoes.find((e) => e.status === "andamento");
  const erro = validarEdicao(dados, painel?.edicoes.map((e) => e.nome) ?? []);
  const periodo = periodoDaEdicao({ data_inicio: dados.inicio || null, data_fim: dados.fim || null });

  const salvar = async () => {
    setTentouSalvar(true);
    if (erro) return;
    try {
      await criar.mutateAsync(dados);
    } catch {
      return; // o hook já mostrou o erro; o rascunho continua guardado
    }
    limpar();
    navigate(voltarPara);
  };

  return (
    <PaginaCriacao
      titulo="Nova edição"
      subtitulo={clube?.nome}
      voltarPara={voltarPara}
      rotuloVoltar="Voltar para as edições do painel"
    >
      <SecaoCriacao
        titulo="1. Nome"
        descricao="Como o clube chama este período. Pode ser o ano, o semestre ou o nome que você quiser."
      >
        <div className="grid gap-1.5">
          <Label htmlFor="edicao-nome">Nome da edição</Label>
          <Input
            id="edicao-nome"
            value={dados.nome}
            maxLength={MAXIMO_NOME_EDICAO}
            onChange={(e) => mudar({ nome: e.target.value })}
            placeholder="Ex.: Ano de 2027"
            className="h-11 rounded-xl"
          />
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Sugestões de nome">
          {sugestoesDeNome(dados.inicio).map((sugestao) => (
            <Button
              key={sugestao}
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full h-8"
              onClick={() => mudar({ nome: sugestao })}
            >
              {sugestao}
            </Button>
          ))}
        </div>
      </SecaoCriacao>

      <SecaoCriacao
        titulo="2. Período"
        descricao="Opcional. As datas servem para todos saberem quando a edição começa e termina; quem inicia e encerra é você."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="grid gap-1.5 min-w-0">
            <Label htmlFor="edicao-inicio">Início</Label>
            <Input
              id="edicao-inicio"
              type="date"
              value={dados.inicio}
              onChange={(e) => mudar({ inicio: e.target.value })}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="grid gap-1.5 min-w-0">
            <Label htmlFor="edicao-fim">Fim</Label>
            <Input
              id="edicao-fim"
              type="date"
              value={dados.fim}
              min={dados.inicio || undefined}
              onChange={(e) => mudar({ fim: e.target.value })}
              className="h-11 rounded-xl"
            />
          </div>
        </div>
      </SecaoCriacao>

      <SecaoCriacao titulo="Como vai funcionar">
        <div className="rounded-xl bg-muted/50 p-3 flex flex-col gap-1.5" aria-label="Prévia da edição">
          <p className="text-xs font-medium text-primary">Em preparação</p>
          <p className="font-semibold leading-snug break-words">{dados.nome.trim() || "Nome da edição"}</p>
          <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 shrink-0" /> {periodo || "Sem datas definidas"}
          </p>
        </div>
        <ul className="text-sm text-muted-foreground list-disc pl-5 flex flex-col gap-1">
          <li>
            Nada muda no clube agora. {atual ? `A edição "${atual.nome}" continua` : "A edição atual continua"} até você iniciar a nova.
          </li>
          <li>Depois de criar, você convida os membros de agora para continuar. Cada um aceita ou não.</li>
          <li>Quem entrar no clube a partir de agora já entra para a nova edição.</li>
          <li>
            Ao iniciar, a nova edição começa com a trilha vazia. Encontros futuros e livros com início depois do dia da
            virada passam para ela. Canais, conversas e conteúdos continuam os mesmos.
          </li>
        </ul>
      </SecaoCriacao>

      <ErroCriacao erro={tentouSalvar && erro} />

      <AcoesCriacao cancelarPara={voltarPara}>
        <Button onClick={salvar} disabled={criar.isPending} className="rounded-xl">
          {criar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Criar edição"}
        </Button>
      </AcoesCriacao>
    </PaginaCriacao>
  );
};

export default CriarEdicao;
