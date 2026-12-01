// Preferências de notificação da pessoa: celular, e-mail e lembretes
// (docs/notificacoes-email.md). Sem linha em preferencias_notificacao, valem
// os padrões abaixo, os mesmos das colunas no banco.

export type FrequenciaLembrete = "desligado" | "diario" | "semanal" | "quinzenal" | "mensal";
export type TipoDeMeta = "registro" | "minutos" | "paginas";

export interface PreferenciasNotificacao {
  email: boolean;
  email_encontros: boolean;
  email_avisos: boolean;
  email_leitura_clube: boolean;
  email_conversas: boolean;
  email_novos_membros: boolean;
  email_lembretes: boolean;
  email_conquistas: boolean;
  push: boolean;
  push_encontros: boolean;
  push_avisos: boolean;
  push_leitura_clube: boolean;
  push_conversas: boolean;
  push_novos_membros: boolean;
  push_lembretes: boolean;
  push_conquistas: boolean;
  lembrete_leitura: FrequenciaLembrete;
  lembrete_diario_push: boolean;
  lembrete_diario_email: boolean;
  lembrete_inteligente: boolean;
  /** "HH:MM" ou "HH:MM:SS", como vem do banco. */
  lembrete_horario: string;
  /** 0 = domingo. */
  lembrete_dias: number[];
  meta_tipo: TipoDeMeta;
  meta_valor: number | null;
  ofensiva_push: boolean;
  resumo_semanal_email: boolean;
}

export const PREFERENCIAS_PADRAO: PreferenciasNotificacao = {
  email: true,
  email_encontros: true,
  email_avisos: true,
  email_leitura_clube: true,
  email_conversas: true,
  email_novos_membros: true,
  email_lembretes: true,
  email_conquistas: false,
  push: true,
  push_encontros: true,
  push_avisos: true,
  push_leitura_clube: true,
  push_conversas: true,
  push_novos_membros: true,
  push_lembretes: true,
  push_conquistas: true,
  lembrete_leitura: "semanal",
  lembrete_diario_push: true,
  lembrete_diario_email: false,
  lembrete_inteligente: true,
  lembrete_horario: "20:00",
  lembrete_dias: [0, 1, 2, 3, 4, 5, 6],
  meta_tipo: "registro",
  meta_valor: null,
  ofensiva_push: true,
  resumo_semanal_email: true,
};

export const COLUNAS_DE_PREFERENCIAS = Object.keys(PREFERENCIAS_PADRAO).join(",");

/** Chaves liga/desliga (as que viram botão de celular ou de e-mail). */
export type ChaveDeCanal = {
  [K in keyof PreferenciasNotificacao]: PreferenciasNotificacao[K] extends boolean ? K : never;
}[keyof PreferenciasNotificacao];

export interface ItemDeNotificacao {
  id: string;
  rotulo: string;
  descricao?: string;
  push?: ChaveDeCanal;
  email?: ChaveDeCanal;
  /** Item com mais opções abre uma página própria. */
  pagina?: string;
}

export const PAGINA_LEMBRETE = "/configuracoes/notificacoes/lembrete";
export const PAGINA_LIVROS_PARADOS = "/configuracoes/notificacoes/livros-parados";

/** A tela de notificações, na ordem. O grupo de cada tipo está em grupo_de_email_da_notificacao, no banco. */
export const SECOES_DE_NOTIFICACAO: { titulo: string; itens: ItemDeNotificacao[] }[] = [
  {
    titulo: "Minha leitura",
    itens: [
      { id: "lembrete", rotulo: "Lembrete para ler", pagina: PAGINA_LEMBRETE },
      {
        id: "ofensiva",
        rotulo: "Ofensiva em perigo",
        descricao: "Às 21h30, se você leu ontem e ainda não leu hoje",
        push: "ofensiva_push",
      },
      { id: "parados", rotulo: "Livros parados", pagina: PAGINA_LIVROS_PARADOS },
      {
        id: "resumo",
        rotulo: "Resumo da semana",
        descricao: "Toda segunda: páginas, minutos e ofensiva",
        email: "resumo_semanal_email",
      },
    ],
  },
  {
    titulo: "Meus clubes",
    itens: [
      { id: "encontros", rotulo: "Encontros", descricao: "Novo encontro, lembrete da véspera e votação de data", push: "push_encontros", email: "email_encontros" },
      { id: "avisos", rotulo: "Avisos do organizador", push: "push_avisos", email: "email_avisos" },
      { id: "leitura_clube", rotulo: "Leitura do clube", descricao: "Novo livro na trilha e meta terminando", push: "push_leitura_clube", email: "email_leitura_clube" },
      { id: "conversas", rotulo: "Conversas", descricao: "Posts no clube e comentários no seu post", push: "push_conversas", email: "email_conversas" },
      { id: "novos_membros", rotulo: "Novos membros", descricao: "Nos clubes que você organiza", push: "push_novos_membros", email: "email_novos_membros" },
    ],
  },
  {
    titulo: "Conquistas",
    itens: [{ id: "conquistas", rotulo: "Conquistas", descricao: "Quando você desbloqueia uma conquista", push: "push_conquistas", email: "email_conquistas" }],
  },
];

export const FREQUENCIAS_DE_LEMBRETE: { valor: FrequenciaLembrete; rotulo: string }[] = [
  { valor: "desligado", rotulo: "Desligado" },
  { valor: "diario", rotulo: "Diário" },
  { valor: "semanal", rotulo: "Semanal" },
  { valor: "quinzenal", rotulo: "Quinzenal" },
  { valor: "mensal", rotulo: "Mensal" },
];

export const DIAS_DA_SEMANA: { valor: number; curto: string; nome: string }[] = [
  { valor: 0, curto: "D", nome: "domingo" },
  { valor: 1, curto: "S", nome: "segunda" },
  { valor: 2, curto: "T", nome: "terça" },
  { valor: 3, curto: "Q", nome: "quarta" },
  { valor: 4, curto: "Q", nome: "quinta" },
  { valor: 5, curto: "S", nome: "sexta" },
  { valor: 6, curto: "S", nome: "sábado" },
];

/** Texto curto que explica o lembrete de livros parados escolhido. */
export function explicarLembrete(f: FrequenciaLembrete): string {
  if (f === "desligado") return "Você não recebe lembrete dos livros parados.";
  const periodo = { diario: "1 dia", semanal: "7 dias", quinzenal: "15 dias", mensal: "30 dias" }[f];
  return `Se um livro que você está lendo ficar ${periodo} sem registro, você recebe um lembrete${f === "diario" ? ", no máximo um por dia" : ""}.`;
}

/** "20:00:00" → "20:00". */
export const horaCurta = (h: string) => h.slice(0, 5);

/** Resumo do lembrete para ler, mostrado na lista. */
export function resumoDoLembrete(p: PreferenciasNotificacao, horaHabitual: number | null): string {
  if (!p.lembrete_diario_push && !p.lembrete_diario_email) return "Desligado";
  const quando =
    p.lembrete_inteligente && horaHabitual !== null
      ? `Inteligente · perto das ${horaHabitual}h`
      : p.lembrete_inteligente
        ? `Inteligente · ${horaCurta(p.lembrete_horario)} até aprender seu horário`
        : `Às ${horaCurta(p.lembrete_horario)}`;
  const dias = p.lembrete_dias.length === 7 ? "" : p.lembrete_dias.length === 0 ? " · nenhum dia" : ` · ${p.lembrete_dias.length} dias por semana`;
  return quando + dias;
}

/** Resumo dos livros parados, mostrado na lista. */
export function resumoDosLivrosParados(p: PreferenciasNotificacao): string {
  if (p.lembrete_leitura === "desligado" || (!p.push_lembretes && !p.email_lembretes)) return "Desligado";
  return FREQUENCIAS_DE_LEMBRETE.find((f) => f.valor === p.lembrete_leitura)?.rotulo ?? "Semanal";
}

/** Explica a meta do dia. */
export function explicarMeta(tipo: TipoDeMeta, valor: number | null): string {
  if (tipo === "registro" || !valor) return "O lembrete não sai se você já registrou leitura no dia.";
  return `O lembrete não sai se você já leu ${valor} ${tipo === "minutos" ? (valor === 1 ? "minuto" : "minutos") : valor === 1 ? "página" : "páginas"} no dia.`;
}

/** Junta o que veio do banco com os padrões. */
export function comPadroes(linha: Partial<PreferenciasNotificacao> | null | undefined): PreferenciasNotificacao {
  const r = { ...PREFERENCIAS_PADRAO };
  for (const k of Object.keys(PREFERENCIAS_PADRAO) as (keyof PreferenciasNotificacao)[]) {
    const v = linha?.[k];
    if (v !== undefined && v !== null) (r as any)[k] = v;
  }
  return r;
}
