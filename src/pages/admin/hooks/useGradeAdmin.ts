import { useCallback, useEffect, useMemo, useState } from "react";
import {
  calcularPagina,
  chaveDePreferencias,
  lerPreferencias,
  ordenarLinhas,
  proximaOrdem,
  type Ordem,
  type PreferenciasGrade,
  type TamanhoDePagina,
} from "@/lib/gradeAdmin";

export interface ControleGrade {
  pagina: number;
  setPagina: (pagina: number) => void;
  tamanho: TamanhoDePagina;
  setTamanho: (tamanho: TamanhoDePagina) => void;
  ordem: Ordem | null;
  alternarOrdem: (coluna: string) => void;
}

function lerDoNavegador(chave: string, ordemPadrao: Ordem | null): PreferenciasGrade {
  try {
    return lerPreferencias(localStorage.getItem(chaveDePreferencias(chave)), ordemPadrao);
  } catch {
    return lerPreferencias(null, ordemPadrao);
  }
}

/**
 * Estado da grade: página, registros por página e ordenação. O tamanho e a
 * ordenação ficam salvos no navegador, por tabela (`chave`). Qualquer mudança
 * de tamanho, ordem ou filtro (`dependencias`) volta para a primeira página.
 */
export function useControleGrade(chave: string, ordemPadrao: Ordem | null = null, dependencias: unknown[] = []): ControleGrade {
  const [prefs, setPrefs] = useState<PreferenciasGrade>(() => lerDoNavegador(chave, ordemPadrao));
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    try {
      localStorage.setItem(chaveDePreferencias(chave), JSON.stringify(prefs));
    } catch {
      /* navegador sem armazenamento: a grade funciona sem salvar */
    }
  }, [chave, prefs]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPagina(1), [prefs.tamanho, prefs.ordem?.coluna, prefs.ordem?.direcao, ...dependencias]);

  const setTamanho = useCallback((tamanho: TamanhoDePagina) => setPrefs((p) => ({ ...p, tamanho })), []);
  const alternarOrdem = useCallback(
    (coluna: string) => setPrefs((p) => ({ ...p, ordem: proximaOrdem(p.ordem, coluna) })),
    [],
  );

  return { pagina, setPagina, tamanho: prefs.tamanho, setTamanho, ordem: prefs.ordem, alternarOrdem };
}

type Valor = string | number | boolean | Date | null | undefined;

/**
 * Grade com todos os registros já carregados: ordena e pagina no navegador.
 * Para tabelas grandes (livros, autores), use `useControleGrade` e faça a
 * paginação no banco.
 */
export function useGradeLocal<T>(opcoes: {
  chave: string;
  linhas: T[];
  valor: (linha: T, coluna: string) => Valor;
  ordemPadrao?: Ordem | null;
  dependencias?: unknown[];
}) {
  const { chave, linhas, valor, ordemPadrao = null, dependencias = [] } = opcoes;
  const controle = useControleGrade(chave, ordemPadrao, dependencias);
  const ordenadas = useMemo(() => ordenarLinhas(linhas, controle.ordem, valor), [linhas, controle.ordem, valor]);
  const { inicio, fim } = calcularPagina(ordenadas.length, controle.pagina, controle.tamanho);
  return { controle, total: ordenadas.length, visiveis: ordenadas.slice(inicio, fim) };
}
