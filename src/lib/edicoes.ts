// Edições do clube: períodos com nome, começo e fim, cada um com seus membros,
// sua trilha e seus encontros (docs/edicoes.md). Aqui ficam os tipos das
// funções do banco, a validação do formulário e os textos. Lógica pura.
//
// "Edição" aqui é sempre a do clube. A edição de um livro é a tabela `edicoes`.

export type StatusDaEdicao = "preparacao" | "andamento" | "encerrada";
export type StatusDoConvite = "pendente" | "aceito" | "recusado";

/** Recurso de plano que libera criar e gerir edições (`RECURSOS` em src/lib/planos.ts). */
export const RECURSO_EDICOES = "edicoes";

export interface EdicaoDoClube {
  id: string;
  nome: string;
  data_inicio: string | null;
  data_fim: string | null;
  status: StatusDaEdicao;
  membros: number;
  livros: number;
  encontros: number;
}

export type MotivoParaFicar = "organizador" | "co_curador" | "aceitou" | "entrou_agora";

export interface MembroNaVirada {
  user_id: string;
  nome: string | null;
  avatar_url: string | null;
  papel: string;
  /** Convite para a edição em preparação. Null quando não foi convidado. */
  convite: StatusDoConvite | null;
  /** Só vem quando há edição em preparação. */
  fica: boolean | null;
  motivo: MotivoParaFicar | null;
}

export interface ExMembro {
  user_id: string;
  nome: string | null;
  avatar_url: string | null;
  convite: StatusDoConvite | null;
}

/** Resposta de `clube_edicoes_painel`. */
export interface PainelDeEdicoes {
  liberado: boolean;
  plano: string | null;
  pode_iniciar: boolean;
  edicoes: EdicaoDoClube[];
  membros: MembroNaVirada[];
  ex_membros: ExMembro[];
}

export interface EdicaoAnterior {
  id: string;
  nome: string;
  data_inicio: string | null;
  data_fim: string | null;
  participou: boolean;
  membros: number;
  livros: { trilha_id: string; obra_id: string; titulo: string; capa_url: string | null; autor: string | null }[];
  encontros: { id: string; titulo: string; inicio_em: string }[];
}

export interface ConviteDeEdicao {
  edicao_id: string;
  nome: string;
  data_inicio: string | null;
  data_fim: string | null;
  edicao_status: StatusDaEdicao;
  status: StatusDoConvite;
}

/** Resposta de `clube_edicoes_do_membro`. */
export interface EdicoesDoMembro {
  clube: { id: string; nome: string; imagem_capa_url: string | null };
  membro: boolean;
  /** Edições que já começaram (em andamento e encerradas). */
  total: number;
  atual: Pick<EdicaoDoClube, "id" | "nome" | "data_inicio" | "data_fim"> | null;
  convite: ConviteDeEdicao | null;
  anteriores: EdicaoAnterior[];
}

/**
 * Filtro das consultas de trilha e de encontros para trazer só o que é da
 * edição em andamento: embute a edição na consulta e filtra pelo status dela.
 * As edições anteriores chegam por `clube_edicoes_do_membro`.
 */
export const DA_EDICAO_ATUAL = {
  embutir: "edicao:clube_edicoes!inner(status)",
  coluna: "edicao.status",
  valor: "andamento",
} as const;

// ---------- Formulário ----------

export interface FormularioDaEdicao {
  nome: string;
  /** "AAAA-MM-DD" ou vazio. */
  inicio: string;
  fim: string;
}

export const EDICAO_VAZIA: FormularioDaEdicao = { nome: "", inicio: "", fim: "" };
export const MAXIMO_NOME_EDICAO = 60;

const ehData = (texto: string) => /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(Date.parse(`${texto}T12:00:00`));

/** Primeiro problema do formulário, ou null se pode salvar. */
export function validarEdicao(form: FormularioDaEdicao, nomesEmUso: string[] = []): string | null {
  const nome = form.nome.trim();
  if (!nome) return "Dê um nome à edição.";
  if (nome.length > MAXIMO_NOME_EDICAO) return `O nome da edição passou de ${MAXIMO_NOME_EDICAO} letras.`;
  if (nomesEmUso.some((n) => n.trim().toLowerCase() === nome.toLowerCase())) {
    return "O clube já tem uma edição com esse nome.";
  }
  if (form.inicio && !ehData(form.inicio)) return "A data de início não é válida.";
  if (form.fim && !ehData(form.fim)) return "A data de fim não é válida.";
  if (form.inicio && form.fim && form.fim < form.inicio) return "O fim da edição não pode ser antes do início.";
  return null;
}

/** Parâmetros das funções `clube_criar_edicao` e `clube_salvar_edicao`. */
export function montarEdicao(form: FormularioDaEdicao) {
  return {
    p_nome: form.nome.trim(),
    p_data_inicio: form.inicio || null,
    p_data_fim: form.fim || null,
  };
}

export function edicaoParaFormulario(edicao: Pick<EdicaoDoClube, "nome" | "data_inicio" | "data_fim">): FormularioDaEdicao {
  return { nome: edicao.nome, inicio: edicao.data_inicio ?? "", fim: edicao.data_fim ?? "" };
}

/** Sugestões de nome a partir do ano que vem (ou do ano do início, se já escolhido). */
export function sugestoesDeNome(inicio: string, hoje = new Date()): string[] {
  const ano = inicio && ehData(inicio) ? Number(inicio.slice(0, 4)) : hoje.getFullYear() + (hoje.getMonth() >= 9 ? 1 : 0);
  return [`Edição ${ano}`, `Ano de ${ano}`, `${ano} · 1º semestre`];
}

// ---------- Textos ----------

export const ROTULO_DO_STATUS: Record<StatusDaEdicao, string> = {
  preparacao: "Em preparação",
  andamento: "Em andamento",
  encerrada: "Encerrada",
};

const dataCurta = (iso: string) => {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
};

/** "01/01/2027 a 31/12/2027", "a partir de 01/01/2027", "até 31/12/2027" ou "" sem datas. */
export function periodoDaEdicao(edicao: { data_inicio: string | null; data_fim: string | null }): string {
  const { data_inicio: inicio, data_fim: fim } = edicao;
  if (inicio && fim) return `${dataCurta(inicio)} a ${dataCurta(fim)}`;
  if (inicio) return `a partir de ${dataCurta(inicio)}`;
  if (fim) return `até ${dataCurta(fim)}`;
  return "";
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** "12 membros · 6 livros · 8 encontros". */
export function resumoDaEdicao(edicao: Pick<EdicaoDoClube, "membros" | "livros" | "encontros" | "status">): string {
  const partes = [plural(edicao.livros, "livro", "livros"), plural(edicao.encontros, "encontro", "encontros")];
  if (edicao.status !== "preparacao") partes.unshift(plural(edicao.membros, "membro", "membros"));
  return partes.join(" · ");
}

export const ROTULO_DO_MOTIVO: Record<MotivoParaFicar, string> = {
  organizador: "Organizador",
  co_curador: "Co-curador",
  aceitou: "Aceitou o convite",
  entrou_agora: "Entrou depois que a edição foi criada",
};

/** Situação de cada membro diante da próxima edição, para a lista do painel. */
export function situacaoNaVirada(membro: Pick<MembroNaVirada, "convite" | "fica" | "motivo">): {
  texto: string;
  tom: "fica" | "espera" | "sai";
} {
  if (membro.fica && membro.motivo) return { texto: ROTULO_DO_MOTIVO[membro.motivo], tom: "fica" };
  if (membro.convite === "pendente") return { texto: "Convidado, ainda não respondeu", tom: "espera" };
  if (membro.convite === "recusado") return { texto: "Não vai continuar", tom: "sai" };
  return { texto: "Sem convite", tom: "sai" };
}

export interface ContagemDaVirada {
  ficam: number;
  saem: number;
  /** Dos que saem: convidados que ainda não responderam. */
  semResposta: number;
  /** Dos que saem: quem nem foi convidado. */
  semConvite: number;
  recusaram: number;
}

export function contagemDaVirada(membros: MembroNaVirada[]): ContagemDaVirada {
  const saem = membros.filter((m) => !m.fica);
  return {
    ficam: membros.length - saem.length,
    saem: saem.length,
    semResposta: saem.filter((m) => m.convite === "pendente").length,
    semConvite: saem.filter((m) => !m.convite).length,
    recusaram: saem.filter((m) => m.convite === "recusado").length,
  };
}

/** Texto da confirmação de "Iniciar edição". */
export function avisoDaVirada(c: ContagemDaVirada): string {
  const ficam = `${plural(c.ficam, "pessoa continua", "pessoas continuam")} no clube`;
  if (!c.saem) return `${ficam}. Ninguém sai.`;
  const detalhes = [
    c.semResposta ? plural(c.semResposta, "não respondeu ao convite", "não responderam ao convite") : null,
    c.semConvite ? plural(c.semConvite, "não foi convidada", "não foram convidadas") : null,
    c.recusaram ? plural(c.recusaram, "preferiu não continuar", "preferiram não continuar") : null,
  ].filter(Boolean);
  return `${ficam} e ${plural(c.saem, "sai", "saem")} (${detalhes.join(", ")}). Quem sai continua vendo o histórico das edições de que participou e ainda pode aceitar o convite depois.`;
}

/** Quem ainda pode receber convite para a próxima edição (não é da organização e não foi convidado). */
export function semConvite(membros: MembroNaVirada[]): MembroNaVirada[] {
  return membros.filter((m) => !m.convite && m.motivo !== "organizador" && m.motivo !== "co_curador" && m.motivo !== "entrou_agora");
}

/** O plano do clube inclui as edições? Sem plano, nada é barrado. */
export function planoTemEdicoes(recursos: string[] | null | undefined): boolean {
  return !recursos || recursos.includes(RECURSO_EDICOES);
}

/** Vale mostrar o nome da edição ao membro? Só quando o clube já usa edições de fato. */
export function mostrarEdicaoAoMembro(dados: Pick<EdicoesDoMembro, "total" | "atual" | "convite"> | null | undefined): boolean {
  if (!dados?.atual) return false;
  return dados.total > 1 || !!dados.convite || !!dados.atual.data_fim;
}

/** Mensagem pronta para o grupo, chamando os membros a confirmar a próxima edição. */
export function mensagemDoConviteDeEdicao(dados: { nomeClube: string; nomeEdicao: string; periodo: string; link: string }): string {
  const quando = dados.periodo ? ` (${dados.periodo})` : "";
  return `📚 ${dados.nomeClube}\n\nVem aí a edição "${dados.nomeEdicao}"${quando}. Quem quer continuar no clube precisa confirmar pelo link:\n${dados.link}`;
}
