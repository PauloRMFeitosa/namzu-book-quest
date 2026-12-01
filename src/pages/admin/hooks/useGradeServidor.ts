import { useCallback, useEffect, useRef, useState } from "react";
import { intervaloDaPagina, type Ordem } from "@/lib/gradeAdmin";
import { useControleGrade } from "./useGradeAdmin";

export interface PedidoDaGrade {
  de: number;
  ate: number;
  ordem: Ordem | null;
  busca: string;
}

/** Espera a pessoa parar de digitar antes de buscar no banco. */
function useAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}

/**
 * Grade que pagina, ordena e busca no banco, para tabelas grandes (livros,
 * autores). `buscar` recebe o intervalo, a ordem e o termo e devolve só a
 * página e o total com o filtro. Respostas atrasadas são descartadas.
 */
export function useGradeServidor<T>(opcoes: {
  chave: string;
  busca: string;
  ordemPadrao?: Ordem | null;
  buscar: (pedido: PedidoDaGrade) => Promise<{ linhas: T[]; total: number }>;
}) {
  const { chave, busca, ordemPadrao = null, buscar } = opcoes;
  const termo = useAtrasado(busca.trim(), 300);
  const controle = useControleGrade(chave, ordemPadrao, [termo]);
  const [linhas, setLinhas] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const ultimoPedido = useRef(0);
  const buscarRef = useRef(buscar);
  buscarRef.current = buscar;

  useEffect(() => {
    const id = ++ultimoPedido.current;
    setCarregando(true);
    const { de, ate } = intervaloDaPagina(controle.pagina, controle.tamanho);
    buscarRef
      .current({ de, ate, ordem: controle.ordem, busca: termo })
      .then((r) => {
        if (id !== ultimoPedido.current) return;
        setLinhas(r.linhas);
        setTotal(r.total);
        setErro(null);
      })
      .catch((e) => {
        if (id !== ultimoPedido.current) return;
        setErro(e instanceof Error ? e.message : String(e));
        setLinhas([]);
        setTotal(0);
      })
      .finally(() => {
        if (id === ultimoPedido.current) setCarregando(false);
      });
  }, [controle.pagina, controle.tamanho, controle.ordem, termo, versao]);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  return { controle, linhas, total, carregando, erro, recarregar };
}
