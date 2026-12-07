import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AcoesCriacao, ErroCriacao, PaginaCriacao, SecaoCriacao } from "@/components/criacao/PaginaCriacao";
import { ImagemDaGrade } from "@/pages/admin/components/GradeAdmin";
import { useResumoDaImportacao } from "@/hooks/admin/useCargasAcervo";
import {
  estaAberta,
  useCriarReprocessamento,
  useExecucoesDeReprocessamento,
  usePreviaDoReprocessamento,
  useSaudeDoCatalogo,
} from "@/hooks/admin/useReprocessamento";
import { useRascunho } from "@/hooks/useRascunho";
import {
  FAIXAS,
  FONTES,
  LACUNAS,
  PEDIDO_VAZIO,
  ROTULO_DA_FAIXA,
  ROTULO_DA_FONTE,
  ROTULO_DA_LACUNA,
  alternar,
  lerLacunas,
  oQueAFonteTraz,
  validarPedido,
  type Lacuna,
  type PedidoDeReprocessamento,
} from "@/lib/reprocessamento";

const VOLTAR = "/admin?secao=reprocessamento";
const CHAVE_DO_RASCUNHO = "draft-reprocessamento";
const numero = (n: number) => n.toLocaleString("pt-BR");

const Opcao = ({
  id,
  marcada,
  onMudar,
  titulo,
  detalhe,
  lateral,
}: {
  id: string;
  marcada: boolean;
  onMudar: () => void;
  titulo: ReactNode;
  detalhe?: ReactNode;
  lateral?: ReactNode;
}) => (
  <label
    htmlFor={id}
    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${marcada ? "border-primary/60 bg-primary/5" : "border-border"}`}
  >
    <Checkbox id={id} checked={marcada} onCheckedChange={onMudar} className="mt-0.5" />
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium">{titulo}</span>
      {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
    </span>
    {lateral && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{lateral}</span>}
  </label>
);

const FALTAS_DA_AMOSTRA: [keyof PreviaAmostra, string][] = [
  ["tem_genero", "gênero"],
  ["tem_sinopse", "sinopse"],
  ["tem_capa", "capa"],
  ["tem_ano", "ano"],
  ["tem_paginas", "páginas"],
];
type PreviaAmostra = { tem_genero: boolean; tem_sinopse: boolean; tem_capa: boolean; tem_ano: boolean; tem_paginas: boolean };

// Admin > Reprocessamento > Novo reprocessamento (docs/reprocessamento-catalogo.md).
const NovoReprocessamento = () => {
  const navigate = useNavigate();
  const [busca] = useSearchParams();
  const { dados, mudar, limpar } = useRascunho<PedidoDeReprocessamento>(CHAVE_DO_RASCUNHO, PEDIDO_VAZIO);
  const { data: saude } = useSaudeDoCatalogo();
  const { data: resumo } = useResumoDaImportacao();
  const { data: execucoes = [] } = useExecucoesDeReprocessamento();
  const criar = useCriarReprocessamento();
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    document.title = "Novo reprocessamento · Admin NAMZU";
    return () => {
      document.title = "Namzu";
    };
  }, []);

  // Vindo de "Reprocessar" numa falta específica, ela já chega marcada.
  const lacunaPedida = lerLacunas([busca.get("lacuna")])[0] as Lacuna | undefined;
  useEffect(() => {
    if (lacunaPedida) mudar({ lacunas: [lacunaPedida] });
  }, [lacunaPedida, mudar]);

  const problema = validarPedido(dados);
  const previa = usePreviaDoReprocessamento(dados, !problema);
  const p = !problema ? previa.data : undefined;
  const aberta = execucoes.find(estaAberta);

  const comGoogle = dados.fontes.includes("google_books");
  const cotaLivre = resumo ? Math.max(0, resumo.limiteDiario - resumo.reserva - resumo.consultasHoje) : null;

  const confirmar = () => {
    setTentou(true);
    if (problema || !p?.total) return;
    criar.mutate(dados, {
      onSuccess: (id) => {
        limpar();
        toast.success(`Reprocessamento começou: ${numero(p.total)} obra${p.total === 1 ? "" : "s"} na fila.`);
        navigate(`/admin/reprocessamento/${id}`);
      },
    });
  };

  const erro =
    (tentou && problema) ||
    (criar.error as Error | null)?.message ||
    (!problema && (previa.error as Error | null)?.message) ||
    (tentou && p?.total === 0 ? "Nenhuma obra entra com essa escolha." : null);

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-6 lg:py-10">
      <PaginaCriacao
        titulo="Novo reprocessamento"
        subtitulo="Preenche o que falta nas obras do catálogo"
        voltarPara={VOLTAR}
        rotuloVoltar="Voltar para Reprocessamento"
      >
        {aberta && (
          <p className="text-sm rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-200 p-3">
            Já há um reprocessamento aberto.{" "}
            <Link to={`/admin/reprocessamento/${aberta.id}`} className="underline font-medium">
              Acompanhe ou cancele
            </Link>{" "}
            antes de começar outro.
          </p>
        )}

        <SecaoCriacao titulo="1. O que melhorar" descricao="Entram as obras em que falta pelo menos uma das coisas marcadas.">
          {LACUNAS.map((lacuna) => (
            <Opcao
              key={lacuna}
              id={`lacuna-${lacuna}`}
              marcada={dados.lacunas.includes(lacuna)}
              onMudar={() => mudar({ lacunas: alternar(dados.lacunas, lacuna, LACUNAS) })}
              titulo={ROTULO_DA_LACUNA[lacuna]}
              detalhe={lacuna === "sem_paginas" ? "Só para obras com ISBN: o número de páginas é da edição." : undefined}
              lateral={saude ? numero(saude[lacuna]) : undefined}
            />
          ))}
        </SecaoCriacao>

        <SecaoCriacao titulo="2. Qualidade das obras" descricao="A nota da Saúde do catálogo, de 0 a 100. Sem nada marcado, entram todas as faixas.">
          {FAIXAS.map((faixa) => (
            <Opcao
              key={faixa}
              id={`faixa-${faixa}`}
              marcada={dados.faixas.includes(faixa)}
              onMudar={() => mudar({ faixas: alternar(dados.faixas, faixa, FAIXAS) })}
              titulo={ROTULO_DA_FAIXA[faixa]}
              lateral={saude ? numero(saude[faixa]) : undefined}
            />
          ))}
        </SecaoCriacao>

        <SecaoCriacao
          titulo="3. Onde buscar"
          descricao="A ordem é sempre esta. A fonte seguinte só é consultada se ainda faltar algo, e nada do que já existe é trocado."
        >
          {FONTES.map((fonte, i) => (
            <Opcao
              key={fonte}
              id={`fonte-${fonte}`}
              marcada={dados.fontes.includes(fonte)}
              onMudar={() => mudar({ fontes: alternar(dados.fontes, fonte, FONTES) })}
              titulo={`${i + 1}º ${ROTULO_DA_FONTE[fonte]}`}
              detalhe={
                <>
                  Traz {oQueAFonteTraz(fonte)}.
                  {fonte === "google_books" && cotaLivre !== null && ` Usa a cota do dia: ${numero(cotaLivre)} consultas livres hoje.`}
                  {fonte === "wikipedia" && " Só aceita quando título e autor conferem."}
                </>
              }
            />
          ))}
          <Opcao
            id="pular-recentes"
            marcada={dados.pularRecentes}
            onMudar={() => mudar({ pularRecentes: !dados.pularRecentes })}
            titulo="Pular obras já tentadas sem resultado"
            detalhe="Não repete, por 30 dias, a obra em que essas mesmas fontes não acharam nada."
          />
        </SecaoCriacao>

        <SecaoCriacao titulo="4. Prévia" descricao="As obras entram na fila das piores notas para as melhores.">
          {problema ? (
            <p className="text-sm text-muted-foreground">Marque o que melhorar e pelo menos uma fonte para ver quantas obras entram.</p>
          ) : !p ? (
            <p className="text-sm text-muted-foreground">{previa.isError ? "Não foi possível calcular a prévia." : "Contando as obras…"}</p>
          ) : (
            <div className={`flex flex-col gap-4 ${previa.isFetching ? "opacity-60" : ""}`}>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                {(
                  [
                    ["Obras na fila", p.total],
                    ["Sem ISBN (busca por título)", p.sem_isbn],
                    ...LACUNAS.filter((l) => p[l] > 0).map((l) => [ROTULO_DA_LACUNA[l], p[l]] as [string, number]),
                  ] as [string, number][]
                ).map(([rotulo, valor]) => (
                  <div key={rotulo} className="rounded-xl bg-muted/50 p-3">
                    <dt className="text-xs text-muted-foreground">{rotulo}</dt>
                    <dd className="text-xl font-semibold tabular-nums">{numero(valor)}</dd>
                  </div>
                ))}
              </dl>

              {comGoogle && cotaLivre !== null && p.total > 0 && (
                <p className="text-xs text-muted-foreground">
                  O Google Books gasta até {numero(p.total)} consultas das {numero(cotaLivre)} livres hoje.
                  {p.total > cotaLivre
                    ? " Não cabe tudo hoje: quando a cota acabar, o reprocessamento pausa e volta sozinho amanhã, ou você continua sem o Google."
                    : " O que for gasto aqui deixa de sobrar para a importação da madrugada."}
                </p>
              )}

              {p.amostra.length > 0 ? (
                <ul className="flex flex-col divide-y divide-border">
                  {p.amostra.map((o) => (
                    <li key={o.id} className="flex items-center gap-3 py-2">
                      <ImagemDaGrade url={o.capa_padrao_url} tipo="capa" alt={o.titulo_original} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{o.titulo_original}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {o.autor_principal ?? "Sem autor"} · falta {FALTAS_DA_AMOSTRA.filter(([campo]) => !o[campo]).map(([, nome]) => nome).join(", ")}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">nota {o.nota}</span>
                    </li>
                  ))}
                  {p.total > p.amostra.length && (
                    <li className="pt-2 text-xs text-muted-foreground">e mais {numero(p.total - p.amostra.length)}.</li>
                  )}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma obra entra com essa escolha.</p>
              )}
            </div>
          )}
        </SecaoCriacao>

        <ErroCriacao erro={erro} />
        <AcoesCriacao cancelarPara={VOLTAR}>
          <Button className="rounded-xl gap-2" onClick={confirmar} disabled={criar.isPending || !!aberta || (!problema && p?.total === 0)}>
            {criar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Começar reprocessamento
          </Button>
        </AcoesCriacao>
      </PaginaCriacao>
    </div>
  );
};

export default NovoReprocessamento;
