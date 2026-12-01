// Conteúdo da página Sobre (src/pages/Sobre.tsx). Fica aqui para os textos
// mudarem sem mexer no layout e para os testes conferirem o significado do
// nome, que já saiu errado num post ("NAM = tábua de argila").

export const INSTAGRAM = "getnamzu";
export const LINK_INSTAGRAM = `https://www.instagram.com/${INSTAGRAM}/`;
export const LINK_SOBRE = "https://www.namzu.com.br/sobre";
export const IMAGEM_STORIES = "/sobre/historia-namzu-stories.jpg";
export const FOTO_ABERTURA = { src: "/sobre/escriba.webp", alt: "Escriba sumério marcando uma tábua de argila com um estilete" };

/** As duas partes do nome em sumério. NAM não é "tábua de argila". */
export const PARTES_DO_NOME = [
  {
    id: "nam",
    sumerio: "NAM",
    sentido: "essência, o que algo é",
    detalhe: "Como prefixo, transforma a palavra seguinte num conceito, como o nosso \"-ência\" ou \"-dade\".",
  },
  {
    id: "zu",
    sumerio: "ZU",
    sentido: "saber, conhecer",
    detalhe: "O verbo de quem aprendeu e compreende.",
  },
] as const;

export const SIGNIFICADO = "sabedoria";

export const PASSOS_DA_HISTORIA = [
  { titulo: "A argila", ano: "c. 3200 a.C.", imagem: "/sobre/argila.webp", alt: "Tábua de argila com escrita cuneiforme", texto: "Com a escrita cuneiforme, o conhecimento deixou de depender da memória." },
  { titulo: "O livro", ano: "séculos depois", imagem: "/sobre/livro.webp", alt: "Livro antigo aberto numa biblioteca, ao lado de uma tábua de argila", texto: "Ideias atravessaram gerações e transformaram sociedades." },
  { titulo: "O digital", ano: "hoje", imagem: "/sobre/digital.webp", alt: "Mãos segurando o celular sobre um livro aberto, com notificações se espalhando no ar", texto: "Nunca foi tão fácil ler. E nunca foi tão fácil esquecer: o que se conversa sobre um livro some no grupo de mensagens." },
  { titulo: "O clube", ano: "NAMZU", imagem: "/sobre/clube.webp", alt: "Clube de leitura reunido numa sala, conversando com livros nas mãos", texto: "Ler junto é como o conhecimento sempre se espalhou. O NAMZU dá a esse encontro um lugar para ficar." },
] as const;

export const PILARES = [
  { verbo: "Leia.", texto: "Cada membro registra onde parou e recebe um lembrete na hora certa.", cor: "#0B4A6F" },
  { verbo: "Compartilhe.", texto: "Encontros, avisos, citações e a conversa do clube guardados junto do livro.", cor: "#D97400" },
  { verbo: "Evolua.", texto: "Metas, ofensiva de dias seguidos e o resumo da semana para manter o ritmo.", cor: "#00875F" },
] as const;

export const MANIFESTO = [
  "Todo clube de leitura começa com entusiasmo.",
  "Depois vêm a planilha, as mensagens perdidas e a pergunta \"quem já terminou?\".",
  "O NAMZU cuida dessa parte, para sobrar tempo para o livro e para a conversa.",
  "Porque ler sozinho é bom. Ler junto é melhor.",
];

export const CITACOES = [
  { texto: "Um leitor vive mil vidas antes de morrer. Quem nunca lê vive apenas uma.", autor: "George R. R. Martin" },
  { texto: "Os livros não mudam o mundo, quem muda o mundo são as pessoas. Os livros só mudam as pessoas.", autor: "Mario Quintana" },
  { texto: "Ler é sonhar pela mão de outrem.", autor: "Fernando Pessoa" },
  { texto: "Quem mal lê, mal ouve, mal fala, mal vê.", autor: "Monteiro Lobato" },
  { texto: "A leitura do mundo precede a leitura da palavra.", autor: "Paulo Freire" },
  { texto: "Sempre imaginei que o paraíso fosse uma espécie de biblioteca.", autor: "Jorge Luis Borges" },
] as const;

/** Uma citação por visita. `aleatorio` entra como parâmetro para o teste. */
export const citacaoDaVisita = (aleatorio: number = Math.random()) =>
  CITACOES[Math.min(CITACOES.length - 1, Math.floor(aleatorio * CITACOES.length))];

export const PERGUNTAS = [
  { pergunta: "O NAMZU é grátis?", resposta: "Sim. Criar o clube, convidar os membros e usar o app não custa nada enquanto o NAMZU está em lançamento." },
  { pergunta: "Precisa instalar alguma coisa?", resposta: "Não. O NAMZU abre no navegador do celular ou do computador. Se quiser, dá para adicionar à tela de início como um app." },
  { pergunta: "Funciona junto com o grupo do WhatsApp?", resposta: "Funciona. O grupo continua sendo o lugar da conversa rápida. O NAMZU guarda o livro, o cronograma, os encontros e o progresso de cada um, e prepara mensagens prontas para mandar no grupo." },
  { pergunta: "Quem vê o que eu leio?", resposta: "Você escolhe se o seu perfil é público ou privado. No clube, quem organiza vê o progresso dos membros no livro do clube para acompanhar a leitura." },
  { pergunta: "Quem cuida dos meus dados?", resposta: "A Equipe NAMZU. Os dados ficam guardados com segurança e não são vendidos. Os detalhes estão nos Termos de Uso e na Política de Privacidade." },
] as const;
