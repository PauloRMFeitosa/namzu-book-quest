# Edições do clube

Uma edição é um período do clube com nome, começo e fim, definidos por quem organiza: "Ano de 2026", "Edição de lançamento", "2027 · 1º semestre". Cada edição tem os seus membros, a sua trilha de livros e os seus encontros. O clube continua o mesmo de uma edição para a outra.

"Edição" neste documento é sempre a do clube. A edição de um livro é outra coisa (tabela `edicoes`).

## Situação atual

- A migração `clube_edicoes` foi aplicada em produção em 07/12/2026 (versão `20261207145311`). Os clubes que existiam ganharam a "Primeira edição".
- Criar e gerir edições é o recurso `edicoes` dos planos. Está no plano **Profissional**; o plano Lançamento não tem. É o primeiro recurso de plano que bloqueia de verdade (os outros ainda não bloqueiam, ver `docs/planos.md`).
- Para liberar para um organizador, atribua o plano Profissional a ele em Admin > Planos, ou marque "Edições do clube" no plano dele.

## Como funciona

**Todo clube tem sempre uma edição em andamento.** Os clubes que já existiam ganharam a "Primeira edição" com tudo o que tinham, e clube novo já nasce com ela. Quem não tem o recurso no plano não vê nada disso: o clube funciona como antes.

**O que é de cada edição e o que continua**

| Recomeça a cada edição | Continua igual |
|---|---|
| Membros | Canais e mensagens |
| Trilha de livros, cronograma e metas | Feed e conteúdos |
| Encontros | Página pública, link do grupo e configurações |
| | Avisos e votações de data |

O ranking do clube já é semanal, então não precisa recomeçar.

**Passo a passo do organizador** (Painel > Edições)

1. **Nova edição** (`/clubes/:id/edicoes/nova`): nome e período. As datas são opcionais e só informam; quem inicia e encerra é o organizador. A edição nasce em preparação e nada muda no clube. Só existe uma em preparação por vez.
2. **Convidar quem continua:** um botão convida todos os membros que ainda não receberam convite; também dá para convidar um a um. Cada pessoa recebe a notificação (app, celular e e-mail, no grupo "Avisos") e responde em `/clubes/:id/edicoes/convite`. Há mensagem pronta para o grupo, com esse link.
3. **Iniciar a edição:** só o organizador (o co-curador prepara e convida, mas não inicia). A tela mostra antes quantos ficam e quantos saem.

**Quem fica no clube quando a edição começa**

- o organizador e os co-curadores;
- quem aceitou o convite;
- quem entrou no clube depois que a nova edição foi criada (já entrou sabendo dela).

Os demais saem do clube (ficam como `removido`, igual a quem sai por conta própria). Quem saiu:

- continua vendo o histórico das edições de que participou (livros e encontros);
- ainda pode aceitar o convite depois e volta a ser membro, se houver vaga no plano;
- pode ser convidado de volta pelo organizador em Painel > Edições > Quem não continuou;
- pode pedir para entrar de novo como qualquer pessoa.

**O que acontece com livros e encontros na virada**

- A edição anterior é encerrada e vira histórico.
- A trilha da nova edição começa vazia.
- Encontros futuros e livros com início depois do dia da virada passam para a nova edição.
- Livro sem data fica na edição anterior. Se era um livro planejado para a nova, o organizador traz com "Trazer para a edição atual", em Painel > Edições > Edições anteriores > Ver livros.

**O membro vê**, na página do clube, uma faixa com o nome da edição, o botão para responder ao convite e as edições anteriores. A faixa só aparece quando o clube usa edições de fato (mais de uma edição, data de fim ou convite).

**Limite de membros do plano:** conta quem está no clube agora, ou seja, os membros da edição em andamento.

## Limitações conhecidas

- O mesmo livro não pode estar em duas edições do mesmo clube (a trilha tem um livro por clube).
- A virada não tem desfazer. Quem saiu volta por convite.
- A página pública e o convite mostram o livro atual da edição em andamento, mas não o nome da edição.
- Não há virada automática na data de início; é sempre o organizador que inicia.

## Banco

Migração `*_clube_edicoes.sql`.

- `clube_edicoes`: as edições (`preparacao`, `andamento`, `encerrada`). Uma em andamento e no máximo uma em preparação por clube.
- `clube_edicao_membros`: quem participou de cada edição. Preenchida por gatilho quando a pessoa fica ativa no clube e na virada.
- `clube_edicao_convites`: convite de cada pessoa para uma edição (`pendente`, `aceito`, `recusado`).
- `clube_trilhas.edicao_id` e `eventos.edicao_id`: preenchidos por gatilho com a edição em andamento. O app não informa a edição ao criar.
- `clube_membros` continua sendo "quem faz parte agora". Por isso nenhuma política de acesso do clube mudou.
- As três tabelas novas só têm política de leitura. Toda a escrita passa pelas funções abaixo.

| Função | Quem chama | O que faz |
|---|---|---|
| `clube_edicoes_painel(clube)` | quem gere | Tudo o que a seção Edições mostra |
| `clube_criar_edicao`, `clube_salvar_edicao`, `clube_cancelar_edicao` | quem gere, com o recurso no plano | Cria, edita e cancela |
| `clube_convidar_para_edicao(edicao, pessoas)` | quem gere, com o recurso | Convida e notifica. Sem lista, todos os membros sem convite |
| `clube_iniciar_edicao(edicao)` | só o organizador, com o recurso | A virada |
| `clube_trazer_livro_para_edicao_atual(trilha)` | quem gere, com o recurso | Move um livro de edição anterior |
| `clube_responder_convite_edicao(edicao, aceita)` | o convidado | Aceita ou recusa |
| `clube_edicoes_do_membro(clube)` | membro ou quem já participou | Edição atual, convite e histórico |

`clube_tem_recurso(clube, recurso)` diz se o plano do organizador inclui o recurso; serve para os próximos recursos que forem bloquear.

`clube_convite`, `clube_pagina_publica` e `clube_visao_geral` passaram a escolher o livro atual só entre os livros da edição em andamento.

## Código

- Lógica, tipos e textos: `src/lib/edicoes.ts` (com testes).
- Consultas: `src/hooks/clubes/useEdicoes.ts`.
- Painel: `src/components/clubes/painel-organizador/EdicoesDoPainel.tsx` e `EditarEdicaoDialog.tsx`.
- Criação: `src/pages/clubes/CriarEdicao.tsx` (rascunho `draft-edicao-{clubeId}`).
- Convite: `src/pages/clubes/ConviteDeEdicao.tsx`.
- Página do clube: `src/components/clubes/shared/EdicaoDoClube.tsx` e `EdicoesAnteriores.tsx`.
- As consultas de trilha e de encontros filtram pela edição em andamento com `DA_EDICAO_ATUAL` (`src/lib/edicoes.ts`). Consulta nova que liste livros da trilha ou encontros do clube deve usar o mesmo filtro.

## Próximos passos possíveis

- Mostrar o nome da edição na página pública e no convite.
- Lembrete automático para quem ainda não respondeu ao convite.
- Relatório da edição encerrada (presença, leitura concluída) para o organizador.
