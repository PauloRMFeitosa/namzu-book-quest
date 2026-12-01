import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AcoesCriacao, ErroCriacao, PaginaCriacao, SecaoCriacao } from "@/components/criacao/PaginaCriacao";
import { usePrepararCarga, usePreviaDaCarga, type PreviaDaCarga } from "@/hooks/admin/useCargasAcervo";
import { useRascunho } from "@/hooks/useRascunho";
import { CARGA_VAZIA, descricaoDaCarga, mesmosFiltros, validarFiltros, type FiltrosDeCarga } from "@/lib/cargaAcervo";

const VOLTAR = "/admin?secao=importacao";
const CHAVE_DO_RASCUNHO = "draft-carga-acervo";
const GENEROS_SUGERIDOS = [
  "Maçonaria", "Esoterismo", "Espiritismo", "Umbanda", "Espiritualidade", "Religião", "Teologia", "Filosofia",
  "Autoajuda", "Psicologia", "História", "Biografia", "Poesia", "Romance", "Fantasia", "Ficção científica",
  "Suspense", "Terror", "Negócios", "Economia", "Política", "Infantil",
];

const numero = (n: number) => n.toLocaleString("pt-BR");

const Campo = ({ id, rotulo, ajuda, valor, onMudar, lista }: { id: string; rotulo: string; ajuda: string; valor: string; onMudar: (v: string) => void; lista?: string }) => (
  <div className="grid gap-1.5">
    <Label htmlFor={id}>{rotulo}</Label>
    <Input id={id} value={valor} list={lista} onChange={(e) => onMudar(e.target.value)} className="h-11 rounded-xl" maxLength={120} />
    <p className="text-xs text-muted-foreground">{ajuda}</p>
  </div>
);

// Admin > Importar livros > Nova carga (docs/importacao-acervo.md).
const NovaCargaAcervo = () => {
  const navigate = useNavigate();
  const { dados, mudar, limpar } = useRascunho<FiltrosDeCarga>(CHAVE_DO_RASCUNHO, CARGA_VAZIA);
  const previa = usePreviaDaCarga();
  const preparar = usePrepararCarga();
  const [previaDe, setPreviaDe] = useState<FiltrosDeCarga | null>(null);
  const [resultado, setResultado] = useState<PreviaDaCarga | null>(null);
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    document.title = "Nova carga · Admin NAMZU";
    return () => {
      document.title = "Namzu";
    };
  }, []);

  const problema = validarFiltros(dados);
  const previaAtual = resultado && mesmosFiltros(previaDe, dados) ? resultado : null;
  const ocupado = previa.isPending || preparar.isPending;

  const verPrevia = () => {
    setTentou(true);
    if (problema) return;
    const filtros = { ...dados };
    previa.mutate(filtros, {
      onSuccess: (r) => {
        setResultado(r);
        setPreviaDe(filtros);
      },
    });
  };

  const confirmar = () => {
    setTentou(true);
    if (problema || !previaAtual) return;
    preparar.mutate(dados, {
      onSuccess: (r) => {
        limpar();
        toast.success(`Carga preparada: ${numero(r.enfileirados)} livro${r.enfileirados === 1 ? "" : "s"} na fila.`);
        navigate(VOLTAR);
      },
    });
  };

  const erro =
    (tentou && problema) ||
    (previa.error as Error | null)?.message ||
    (preparar.error as Error | null)?.message ||
    (tentou && !problema && !previaAtual && !previa.isPending ? "Veja a prévia antes de preparar a carga." : null);

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-6 lg:py-10">
      <PaginaCriacao titulo="Nova carga de livros" subtitulo="Traz ao acervo os livros de uma editora, de um autor ou de um gênero" voltarPara={VOLTAR} rotuloVoltar="Voltar para Importar livros">
        <SecaoCriacao titulo="1. O que buscar" descricao="Todos os campos são opcionais, mas preencha pelo menos um. Quanto mais campos, mais estreita a busca.">
          <Campo id="carga-editora" rotulo="Editora" ajuda="Ex.: Madras. Busca a edição dessa editora." valor={dados.editora} onMudar={(v) => mudar({ editora: v })} />
          <Campo id="carga-autor" rotulo="Autor" ajuda="Ex.: Rizzardo da Camino." valor={dados.autor} onMudar={(v) => mudar({ autor: v })} />
          <Campo id="carga-genero" rotulo="Gênero ou assunto" ajuda="Ex.: Maçonaria. Os gêneros conhecidos também são buscados em inglês, como o Open Library marca." valor={dados.genero} onMudar={(v) => mudar({ genero: v })} lista="carga-generos" />
          <datalist id="carga-generos">
            {GENEROS_SUGERIDOS.map((g) => <option key={g} value={g} />)}
          </datalist>
          <div>
            <Button type="button" variant="outline" className="rounded-xl gap-2" onClick={verPrevia} disabled={ocupado}>
              {previa.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Ver prévia
            </Button>
          </div>
        </SecaoCriacao>

        <SecaoCriacao titulo="2. Prévia" descricao="O que o Open Library encontrou, em português, dos mais lidos para os menos lidos (até 1.000 obras por carga).">
          {previa.isPending ? (
            <p className="text-sm text-muted-foreground">Buscando no Open Library…</p>
          ) : !previaAtual ? (
            <p className="text-sm text-muted-foreground">{resultado ? "Os filtros mudaram. Veja a prévia de novo." : "Preencha os filtros e clique em Ver prévia."}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm">
                <span className="font-medium">{descricaoDaCarga(previaDe!)}</span>
              </p>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {[
                  ["No Open Library", previaAtual.encontrados],
                  ["Com edição brasileira", previaAtual.com_edicao_brasileira],
                  ["Já no acervo", previaAtual.ja_no_catalogo],
                  ["Vão para a fila", previaAtual.novos],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo as string} className="rounded-xl bg-muted/50 p-3">
                    <dt className="text-xs text-muted-foreground">{rotulo}</dt>
                    <dd className="text-xl font-semibold tabular-nums">{numero(valor as number)}</dd>
                  </div>
                ))}
              </dl>
              {previaAtual.amostra.length > 0 ? (
                <div>
                  <p className="text-xs text-muted-foreground mb-2">Amostra dos que vão para a fila:</p>
                  <ul className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {previaAtual.amostra.map((l) => (
                      <li key={l.isbn13} className="flex flex-col gap-1 min-w-0">
                        <CapaDaPrevia url={l.capa} titulo={l.titulo} />
                        <p className="text-xs font-medium leading-tight line-clamp-2">{l.titulo}</p>
                        {l.autor && <p className="text-[11px] text-muted-foreground truncate">{l.autor}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum livro novo para trazer com esses filtros.</p>
              )}
              <p className="text-xs text-muted-foreground">
                Na fila, cada livro ainda passa pelo Google Books: só entra no acervo com título, autor, sinopse, capa, páginas, editora, gênero e ano. Os incompletos ficam de fora.
              </p>
            </div>
          )}
        </SecaoCriacao>

        <ErroCriacao erro={erro} />
        <AcoesCriacao cancelarPara={VOLTAR}>
          <Button className="rounded-xl gap-2" onClick={confirmar} disabled={ocupado || (!!previaAtual && previaAtual.novos === 0)}>
            {preparar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Preparar carga
          </Button>
        </AcoesCriacao>
      </PaginaCriacao>
    </div>
  );
};

const CapaDaPrevia = ({ url, titulo }: { url: string; titulo: string }) => {
  const [falhou, setFalhou] = useState(false);
  return falhou ? (
    <div className="aspect-[2/3] w-full rounded-md bg-muted flex items-center justify-center">
      <BookOpen className="h-5 w-5 text-muted-foreground" />
    </div>
  ) : (
    <img src={url} alt={`Capa de ${titulo}`} loading="lazy" onError={() => setFalhou(true)} className="aspect-[2/3] w-full rounded-md bg-muted object-cover" />
  );
};

export default NovaCargaAcervo;
