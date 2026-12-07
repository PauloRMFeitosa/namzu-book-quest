# Changelog

Todas as mudanças relevantes do NAMZU são registradas aqui.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto adota [versionamento semântico](https://semver.org/lang/pt-BR/). A política de versões e o plano de fases estão em `docs/roadmap.md`.

## [Não lançado]

### Corrigido

- **Saúde do catálogo e Reprocessamento contavam só 1.000 obras:** as duas telas baixavam as obras para contar no navegador e paravam no limite de 1.000 linhas, então mostravam números errados (222 sem gênero, quando eram 153 em 1.183 obras). Agora os números vêm do banco (views `admin_saude_catalogo` e `admin_obras_qualidade`). A distribuição da qualidade usava a pontuação de conferência do Wikidata no lugar da nota; passa a usar a nota. A lista de obras da Saúde pagina, ordena e busca no banco.
- **Busca de livros volta a buscar enquanto a pessoa digita:** a partir da 3ª letra do título ou do autor, ou com o ISBN completo, a busca dispara sozinha depois de uma pausa na digitação, como era antes da troca para os campos separados. O botão Buscar continua valendo, inclusive para termos curtos. Apagar tudo volta ao acervo. Regra em `src/lib/buscaLivros.ts`.
- **Autor sumido para quem não é admin:** o vínculo entre obra e autor (`obra_autores`) não tinha política de leitura, então só admins viam o autor na página da obra, na trilha do clube e no acervo da Busca. Migração `ler_obra_autores`.

### Adicionado

- **Enviar a capa do livro:** quando um livro está sem capa, quem está logado pode fotografar a capa na página do livro (botão "Enviar capa") ou no cadastro manual. A pessoa recorta a foto no formato de capa e uma conferência por IA só deixa entrar a capa da frente daquele livro, legível: lombada, contracapa, selfie, captura de tela e capa de outro livro são recusadas, com o motivo em texto. A foto vale para todo mundo e é provisória: quando o reprocessamento do catálogo acha a capa numa fonte, ela substitui a foto. Só o admin troca a capa de um livro que já tem. Limite de 15 tentativas por pessoa por dia. Migração `capa_enviada_pelo_leitor`; Edge Function `enviar-capa-livro`. Ver `docs/capa-do-livro.md`.
- **Edições do clube (plano Profissional):** o clube passa a ter edições, períodos com nome, começo e fim definidos por quem organiza ("Ano de 2026", "Edição de lançamento"). Cada edição tem os seus membros, a sua trilha e os seus encontros; canais, conversas e conteúdos continuam. Em Painel > Edições, o organizador cria a próxima edição, convida os membros da atual (notificação no app, no celular e por e-mail, e mensagem pronta para o grupo) e inicia quando quiser. Ficam o organizador, os co-curadores, quem aceitou e quem entrou depois que a edição foi criada; quem sai continua vendo o histórico e pode aceitar o convite depois. O membro vê a edição, o convite e as edições anteriores na página do clube. Os clubes que já existem ganham a "Primeira edição" com tudo o que têm. É o primeiro recurso de plano que bloqueia: só o plano com "Edições do clube" cria e gere edições. Migração `clube_edicoes`. Ver `docs/edicoes.md`.
- **Reprocessamento do catálogo com acompanhamento:** em Admin > Reprocessamento > Livros, o admin escolhe o que falta nas obras (gênero, sinopse, capa, ano, páginas), a faixa de qualidade da Saúde do catálogo e as fontes. Cada obra passa pelo Google Books, depois pelo Open Library e depois pela Wikipedia, e só o que está vazio é preenchido. A página de acompanhamento mostra o andamento e, obra por obra, o que entrou e de qual fonte. O reprocessamento continua com a tela fechada, pausa quando a cota do Google acaba e volta sozinho no dia seguinte. Obras sem ISBN passam a ser buscadas pelo título e pelo autor. Só entram gêneros de uma lista conhecida e sinopse em português. Um reprocessamento automático diário (até 100 obras) substitui o job `reprocessar-generos-6h`. Migração `reprocessamento_catalogo`; Edge Function `reprocessar-catalogo`. Ver `docs/reprocessamento-catalogo.md`.
- **Reprocessamento: autor, ISBN, idioma original, uma obra só e limpeza de gêneros:** o reprocessamento passa a completar o autor (pela ficha do ISBN), o ISBN (edição em português com o mesmo título e autor, recusada se for de outra editora ou se o número já existir no catálogo) e a conferir o idioma original pela Wikipedia, trocando o `pt-BR` das obras traduzidas pelo idioma certo. Um botão em Admin > Livros e na Saúde do catálogo busca na hora o que falta em uma obra só. O cartão "Gêneros fora da lista" troca os gêneros que entraram sem filtro pelo gênero certo e apaga os que não têm equivalente. A busca de livros e a importação do acervo passam a aceitar só os gêneros da lista do catálogo, para a sujeira não voltar.

- **Cargas de livros pelo Admin:** em Admin > Importar livros, o admin escolhe editora, autor e gênero (todos opcionais), vê uma prévia com capas do que o Open Library tem em português e põe os livros na fila da importação com prioridade. Na busca por editora, entra a edição daquela editora, com o título em português. A lista mostra o andamento de cada carga e permite processar na hora com a cota que sobrou. A importação diária também passa a usar o título da edição em português. Migração `acervo_cargas`. Ver `docs/importacao-acervo.md`.
- **Grades padronizadas no Admin:** todas as tabelas e listas de registros (painel, métricas, livros, autores, clubes, usuários, denúncias, erros do app, Wikidata, organizadores dos planos, conquistas, missões, ranking, saúde do catálogo, integrações, mapeamento de gêneros e reprocessamento) usam a mesma grade, com todas as colunas ordenáveis, contagem ("Mostrando 26–50 de 1.039 livros"), navegação entre páginas e escolha de 10, 25, 50 ou 100 por página. O tamanho e a ordenação ficam salvos por tabela. Livros mostram a capa e autores a foto. Detalhes longos (candidatos do Wikidata, pilha de erro, itens de execução) abrem numa linha abaixo do registro. Livros e autores paginam, ordenam e buscam no banco, e passam a mostrar todos os registros (antes, só os 200 livros e os 500 autores mais recentes). Wikidata: autores mostra todos os que estão em revisão manual (antes, só 200 de 316). Migração `admin_grades` (views `admin_obras` e `admin_autores`).
- **Importação diária do acervo:** toda madrugada, das 2h às 3h50, a Edge Function `importar-acervo` usa a cota do Google Books que o app não gastou no dia para trazer os livros mais lidos em português. A lista de mais lidos vem do Open Library; só entra livro de edição brasileira com título, autor, sinopse, capa, páginas, editora, gênero e ano original, e sem duplicar obra já cadastrada. As consultas do app ao Google Books passam a ser contadas por dia. Migração `importacao_acervo` (fila, consumo, execuções, configuração e agendamento). Ver `docs/importacao-acervo.md`.
- **Autor e ano em cada livro da trilha:** na aba Leituras do clube e na trilha do painel do organizador, cada livro mostra o autor e o ano da primeira publicação logo abaixo do título. O nome do autor leva à página dele (`/autores/:id`). Lógica em `autoresDaObra`, em `src/lib/trilha.ts`.
- **Página Sobre** (`/sobre`, aberta sem login): a história do nome (NAMZU, "sabedoria" em sumério: NAM, essência, e ZU, saber), com o nome em cuneiforme desenhado nas cores da marca e animado, a linha do tempo da argila ao clube, o que o NAMZU faz hoje, uma citação sobre leitura por visita, o manifesto, perguntas rápidas, Equipe NAMZU e Instagram @getnamzu. Botões para compartilhar o link e baixar a imagem para stories; o link tem prévia própria no WhatsApp (`public/sobre/previa.html`, regra no `vercel.json`). Links para a página na entrada do site, em Perfil > Conta, na página pública do clube e no rodapé do blog. Conteúdo em `src/lib/sobre.ts`.
- **Notificações no celular e nova tela de notificações:** em Configurações > Notificações, cada grupo (lembrete para ler, ofensiva, livros parados, resumo da semana, encontros, avisos, leitura do clube, conversas, novos membros e conquistas) tem um botão para o celular e outro para o e-mail. "Ligar neste aparelho" ativa as notificações no celular (Web Push; no iPhone, com o NAMZU na Tela de Início), com botão de teste.
- **Lembrete para ler inteligente:** um por dia, no horário em que a pessoa costuma ler, só se a meta do dia (registro, minutos ou páginas) ainda não foi batida, nos dias escolhidos. A mensagem muda conforme o momento: ofensiva, livro perto do fim, meta do clube terminando, citação guardada ou incentivo, sem repetir o assunto.
- **Ofensiva em perigo** (21h30, no celular) e **resumo da semana** (segunda, por e-mail, com páginas, minutos, dias e ofensiva).
- Migração `notificacoes_celular_e_lembretes`; Edge Function `enviar-notificacoes-push`. As chaves do push ficam no Vault, geradas pela própria função.
- **E-mail com a cara do NAMZU:** cabeçalho com a logo e o slogan, faixa com as cores da logo e cada notificação com ícone, grupo colorido e um link direto ("Ver encontro", "Registrar progresso"...). O lembrete de leitura vira uma lista dos livros com capa, autor, último percentual e dias sem registro (até 5 livros). Migração `lembrete_leitura_detalhes` (coluna `notificacoes.detalhes`).
- **Notificações também por e-mail:** avisos, encontros, votações, metas e novidades dos clubes chegam também no e-mail, juntas numa mensagem só a cada 10 minutos, sem o que a pessoa já viu no app. Em Configurações, uma chave geral e uma por grupo (encontros, avisos, leitura do clube, conversas, novos membros e lembretes); o link do e-mail desliga tudo. Envio pelo Resend (funções `enviar-notificacoes-email` e `cancelar-emails`). Ver `docs/notificacoes-email.md`.
- **Lembrete de leitura parada:** livro em andamento sem registro no período escolhido (diário, semanal, quinzenal ou mensal; padrão semanal) gera um lembrete com até 3 livros, todo dia às 10h. Configura em Configurações > Notificações.
- **Último dia da meta do clube:** além do aviso de 2 dias antes, quem ainda não chegou na meta recebe um aviso no último dia.
- Migração `notificacoes_email` com as preferências, o controle de envio, o lembrete e os agendamentos.
- **Prévia do clube com a capa e a marca do NAMZU:** o link da página pública colado no WhatsApp e nas redes mostra uma imagem desenhada com a foto do clube, o nome, o link da página e o NAMZU (o número de membros entra a partir de 10). A imagem é feita na hora por `api/previa-clube-imagem.ts` e muda sozinha quando a capa ou o nome mudam. Ver `docs/pagina-publica.md`.
- **Remover ou abandonar uma leitura:** no fim da página da leitura em andamento, "Remover leitura" quando nada foi registrado (a leitura é apagada e o livro volta para Quero ler, ou sai da estante, se a pessoa escolher) e "Abandonar leitura" quando já há algum registro (progresso, citação, anotação, pré-leitura). A leitura abandonada guarda tudo, mostra a data em que foi abandonada e pode ser retomada. A estante ganhou o filtro "Abandonados". Lógica em `src/lib/encerrarLeitura.ts`.
- **Guia de uso no blog:** post "Como usar o NAMZU: do cadastro ao primeiro encontro do seu clube de leitura", com o passo a passo ilustrado de criar a conta, criar o clube, convidar os membros e acompanhar a leitura. As imagens usam um clube de exemplo com membros fictícios e ficam em `apps/blog/public/img/guia-namzu/`. O blog ganhou a classe `print` para mostrar prints de celular dentro dos posts.
- **Grupo do clube:** o organizador guarda o link do grupo do WhatsApp ou do Telegram em Painel > Comunicação, e os membros ativos veem o botão "Entrar no grupo" na página do clube. O link fica em tabela própria (`clube_grupos`, migração `clube_grupo`) e só quem faz parte do clube lê.
- **Enviar no WhatsApp:** ao lado de cada "Copiar para o grupo" (lembrete do encontro, meta da semana, votação de data e avisos), um botão abre o WhatsApp com a mensagem pronta.
- **Imagens de divulgação:** o encontro e a trilha ganham imagem pronta para o grupo, os stories e o feed, com mensagem editável e o link da página do clube. Ver `docs/divulgacao.md`.
- **Mensagem de divulgação editável:** na página pública (Painel > Página pública) e na janela de convite, o organizador escreve a mensagem que vai com o link no WhatsApp. O texto fica guardado no aparelho, por clube, e o link entra no fim.
- **Limites dos planos:** os limites de clubes por organizador, membros por clube e co-curadores por clube passam a valer. O banco recusa o que passa do limite; a criação de clube avisa antes; Painel > Configurações mostra o plano e o uso; Painel > Membros avisa quando o clube está perto do limite ou lotado. Quem já está acima do limite continua como está. Os recursos de cada plano e o limite de IA ainda não bloqueiam nada. Ver `docs/planos.md`.
- **Plano Lançamento:** plano padrão enquanto a cobrança não é ativada, grátis, com todos os recursos e sem limites (migração `planos_limites`).
- **Prévia do clube no WhatsApp e em outras redes:** o link da página pública colado em uma conversa mostra o nome, a descrição e a capa do clube. Feito por uma função no Vercel (`api/pagina-clube.ts`) que atende só os robôs de prévia.
- **Roteiro "Primeiros passos" do organizador:** depois de criar o clube, o organizador cai no painel com um roteiro de seis passos (primeiro livro, cronograma, primeiro encontro, página pública, convite e, como opcional, o primeiro aviso). Cada passo explica para que serve, leva ao lugar certo e se marca sozinho. Vale também para clubes antigos, que veem só o que falta. Pode ser dispensado e reaberto em Configurações. Ver `docs/primeiros-passos.md`.
- **Endereço da página na criação do clube:** a criação ganhou o bloco "Página do clube", com o endereço sugerido pelo nome, e a página pública já nasce no ar.
- As telas de convite e de página pública explicam a diferença entre as duas e apontam uma para a outra.
- **Página pública do clube:** página aberta, sem login, para o organizador divulgar o clube. Mostra nome, descrição, organizador, número de membros, o livro atual, os livros da trilha e os próximos encontros, com o botão de participar. O organizador escolhe o endereço e liga a página em Painel do organizador > Página pública. Abre em `namzu.com.br/c/<endereco>` e, quando o domínio curinga estiver configurado, em `<endereco>.namzu.com.br` (flag `show_clube_subdominio`, desligada por padrão). Ver `docs/pagina-publica.md`.
- Colunas `endereco` e `pagina_publica` em `clubes` e funções `clube_pagina_publica` e `clube_definir_pagina_publica` (migração `clube_pagina_publica`).
- **Planos do organizador (preparação da Fase 5):** nova seção Admin > Planos para criar e editar planos com preço mensal e anual, dias de teste, limites (membros por clube, clubes, co-curadores e usos de IA) e recursos. Uma tabela mostra os recursos de cada plano e permite marcar na hora; a lista de organizadores mostra o plano de cada um e avisa quando o uso passa do limite. Os planos ainda não bloqueiam nada no app e não há cobrança. Ver `docs/planos.md`.
- Tabelas `planos` e `organizador_planos` e função `admin_planos_organizadores` (migração `planos`), com três planos de partida como rascunho.
- **Visão geral do organizador (Fase 3):** primeira aba do clube para quem organiza. Mostra o próximo encontro com as respostas, o livro atual com quantos concluíram, estão lendo ou não começaram, os pedidos de entrada pendentes e, para cada membro, o progresso no livro, a última atividade no clube e se está parado há 7 dias. Controlada pela flag `show_clube_visao_geral`, ligada por padrão.
- Função `clube_visao_geral` no banco (migração `fase3_clube_visao_geral`), que só responde ao organizador do clube e a admins.
- Testes da lógica da visão geral em `src/lib/visaoGeral.test.ts`.
- **QR code do convite (Fase 3):** a janela "Convidar membros" mostra o QR code do link e permite baixar a imagem, para mostrar no encontro ou imprimir. A biblioteca `qrcode` só é carregada quando a janela abre.
- **Última atividade na aba Membros (Fase 3):** o organizador vê há quantos dias cada membro está ativo no clube e quem está parado há 7 dias. Membros comuns não veem a atividade dos outros.
- **Exportar lista de membros (Fase 3):** o organizador baixa um CSV com nome, usuário, papel, data de entrada, progresso no livro atual, situação da leitura, última atividade, parado e resposta ao próximo encontro. O arquivo abre direto no Excel em português e neutraliza células que começam com sinal de fórmula. Só membros ativos entram na lista.
- Evento de produto `membros_exportados` e canal `qrcode` em `convite_gerado`.
- Testes da geração do CSV em `src/lib/membrosCsv.test.ts`.
- **Cronograma de leitura (Fase 3):** o organizador divide o livro do ciclo em metas com data, uma a uma ou com o atalho "Dividir em semanas". Cada meta pode ter um alvo em % do livro, que o app traduz em página aproximada. A tela fica na Gestão, em cada livro da trilha, e também abre pela Visão geral.
- **Meta atual para o membro (Fase 3):** o cartão do livro na aba Leituras mostra a meta atual, o prazo, onde a pessoa está em relação à meta e o cronograma completo.
- **Meta atual na Visão geral (Fase 3):** quantos membros alcançaram a meta, marca e filtro "Abaixo da meta" e botão "Copiar mensagem para o grupo", com o texto pronto para o WhatsApp.
- **Aviso automático de meta (Fase 3):** todo dia às 9h de Brasília, quem está abaixo da meta recebe uma notificação no app quando faltam 2 dias ou menos para o prazo. Uma vez por meta.
- A trilha da Gestão marca o "Livro do ciclo".
- Tabela `clube_metas_leitura`, funções `clube_salvar_cronograma` e `processar_avisos_meta_clube` e agendamento `avisos-meta-clube` (migração `fase3_cronograma_leitura`).
- Eventos de produto `cronograma_definido` e `mensagem_meta_copiada`.
- Testes da lógica do cronograma em `src/lib/cronograma.test.ts`.
- **Lembrete de encontro (Fase 3):** os membros que não recusaram recebem uma notificação no app 24 h e 1 h antes de cada encontro. O organizador tem o botão "Copiar lembrete para o grupo" no cartão do encontro e na Visão geral, com o texto pronto para o WhatsApp.
- **Lista de presença (Fase 3):** depois que o encontro começa, o organizador marca quem esteve. Quem confirmou já vem marcado. Os membros veem quantas pessoas foram.
- **Ata do encontro (Fase 3):** o organizador registra o que foi conversado e combinado. Só quem faz parte do clube lê.
- Tabelas `evento_presencas` e `evento_atas`, funções `evento_salvar_presenca`, `evento_salvar_ata` e `processar_lembretes_encontro` e agendamento `lembretes-encontro` (migração `fase3_encontros`).
- Eventos de produto `lembrete_encontro_copiado`, `presenca_registrada` e `ata_salva`.
- Testes da lógica dos encontros em `src/lib/encontros.test.ts`.
- **Votação de data (Fase 3):** o organizador propõe de 2 a 6 datas para o próximo encontro, os membros marcam quando podem e o organizador escolhe uma. Ao escolher, o encontro é criado, os membros são avisados e quem votou naquela data já entra como confirmado. A votação aparece na aba Eventos e na Visão geral, com mensagem pronta para o grupo.
- Tabelas `clube_votacoes_data`, `clube_votacao_opcoes` e `clube_votacao_votos` e funções `clube_abrir_votacao_data`, `clube_votar_data`, `clube_encerrar_votacao_data` e `clube_cancelar_votacao_data` (migração `fase3_votacao_data`).
- Eventos de produto `votacao_data_aberta`, `voto_data_registrado` e `votacao_data_encerrada`.
- Testes da lógica da votação em `src/lib/votacaoData.test.ts`.
- **Avisos do organizador (Fase 3):** o organizador escreve um aviso com título e mensagem e todos os membros ativos recebem uma notificação no app. O aviso mais recente aparece em uma faixa no topo do clube, com a lista completa a um toque. O organizador pode copiar o aviso para o grupo e apagar. Limite de 5 avisos por clube a cada 24 horas.
- Tabela `clube_avisos` e função `clube_enviar_aviso` (migração `fase3_avisos`).
- Eventos de produto `aviso_enviado` e `aviso_copiado`.
- Testes da lógica dos avisos em `src/lib/avisos.test.ts`.
- **Co-curador (Fase 3):** o organizador nomeia até 3 membros ativos como co-curadores, na aba Membros. O co-curador faz o dia a dia do clube: visão geral, aprovar e remover membros, livro e cronograma, encontros, presença, ata, votação de data, avisos, canais e conteúdos. Continuam só com o organizador: apagar o clube, mudar nome e visibilidade, nomear ou tirar co-curadores e mexer na própria participação dele.
- Funções `is_clube_dono` e `is_clube_curador` (que passa a incluir o co-curador) e gatilho de exclusão em `clube_membros` (migração `fase3_co_curador`).
- Testes das permissões em `src/lib/papeis.test.ts`.
- **Página "Adicionar obra à trilha":** a inclusão de livro na trilha saiu da janela e virou página própria (`/clubes/:id/trilha/nova`). Mostra a prévia do livro escolhido (capa, autoria, ano, páginas e sinopse), avisa quando o livro já está na trilha e permite já criar as metas semanais do período. O rascunho continua guardado.
- **Capas na inclusão de obra:** a página "Adicionar obra à trilha" mostra o acervo em grade de capas, com título, autoria e ano, como na Busca. O campo de busca filtra por título ou autoria, e os livros que já estão na trilha aparecem marcados.
- **Trilha na própria página:** depois de adicionar um livro, o organizador continua na página, com o formulário limpo, e vê a trilha atual logo abaixo, onde também reordena, remove e monta o cronograma. Assim dá para montar a trilha inteira de uma vez.
- **Criar clube, encontro e conteúdo em página:** as três janelas de criação viraram páginas (`/clubes/novo`, `/clubes/:id/eventos/novo` e `/clubes/:id/conteudos/novo`), com seções numeradas, prévia de como vai aparecer e erro em texto. O encontro passa a recusar data no passado, término antes do início e link sem `https://`; o conteúdo também valida o link. Os rascunhos continuam nas mesmas chaves.
- Peças compartilhadas das páginas de criação em `src/components/criacao/`, hooks `useRascunho` e `useAcessoGestao` e validações em `src/lib/criacao.ts`, com testes.
- **Monitoramento de erros (Fase 0):** o app registra erro não tratado, promessa rejeitada, tela que quebrou e consulta que falhou, de quem está logado. Os registros aparecem agrupados em Admin > Erros do app, com vezes, pessoas, telas, versão e pilha. Falta de rede e outros ruídos são descartados. Sem serviço externo. Detalhes em `docs/monitoramento.md`.
- Tabela `erros_app`, limite de 30 registros por pessoa por hora, função `limpar_erros_app` e agendamento `limpar-erros-app`, que apaga registros com mais de 30 dias (migração `fase0_erros_app`).
- Testes da lógica do monitoramento em `src/lib/monitoramento.test.ts`.
- Regra de projeto no `CLAUDE.md`: fluxo novo de criação é página com rota própria, não janela com formulário.
- Testes da lógica de inclusão em `src/lib/trilha.test.ts`.

### Corrigido

- A página da prévia do clube informava a imagem desenhada como PNG; ela é JPEG.
- **Capa do clube guardada como texto:** o envio ia para um bucket que não aceita envio do app e, ao falhar, a imagem inteira (até 350 KB) ficava gravada no clube. Pesava as listas de clubes e a página pública, e a prévia do WhatsApp não mostrava a capa. Agora a capa vai para o bucket `Clubes` já reduzida para até 1200x750; o bucket aceita só imagem de até 2 MB e o banco recusa capa como texto (migração `clube_capa_no_bucket`). As 5 capas existentes foram convertidas.
- **Data da última atualização na página da leitura:** mostrava a data em que a sessão de leitura começou, e não a do registro mais recente. Um progresso registrado hoje numa sessão aberta em setembro aparecia como "15 de set.". Agora vale a data do último registro de progresso.
- **"Algo deu errado" depois de publicar uma versão nova:** quem estava com o app aberto via a tela de erro por um instante antes da recarga automática. A página agora fica carregando até recarregar (`src/lib/carregarPagina.ts`).
- **Câmera ligada depois de fechar o leitor de código de barras:** se a janela fechava antes de a câmera ligar, ela continuava ligada.
- **Monitoramento:** deixam de ser registrados a atualização em segundo plano de telas que ainda não foram abertas na visita ("Missing queryFn") e a falha interna da câmera do Chrome no Android.
- **Perfil e estante mostravam livros diferentes em "Lendo":** o perfil olhava só o status do livro e a estante, as leituras. Livro relido aparecia em Concluídos no perfil, e livro com leitura concluída continuava em Lendo. As duas telas (e o perfil público) passam a usar a mesma regra (`src/lib/statusNaEstante.ts`), e o perfil atualiza na hora junto com as telas de leitura.
- **Status do livro sempre de acordo com as leituras:** um gatilho no banco acerta o status do livro na estante quando uma leitura é criada, concluída, abandonada ou apagada, e os livros que já estavam desencontrados foram acertados sem gerar XP nem notificação (migração `livro_status_pelas_leituras`). O livro marcado como lido não volta para "lendo" na releitura.
- **Leituras demorando a atualizar:** o que a pessoa registrava (progresso, conclusão, abandono) podia levar minutos para aparecer, no mesmo aparelho e em outro, mesmo recarregando a página, porque o app guardava as consultas por 5 minutos e não buscava de novo ao abrir a tela. Agora as telas de leitura buscam de novo ao abrir, ao voltar para o app e ao reconectar, e o progresso registrado em outro aparelho chega pelo Realtime. O resto do app segue com o padrão de 5 minutos.
- **Lista desatualizada depois de criar:** ao criar um encontro, a lista de encontros (no painel e na página do clube) continuava mostrando a versão antiga por vários minutos, porque a criação passou a acontecer em outra página e a lista não era buscada de novo ao voltar. O mesmo valia para canal, conteúdo, microgrupo e para o clube novo em "Meu clube". Agora a lista é buscada de novo na hora.
- **Acervo pela metade.** A Busca e a página "Adicionar obra à trilha" carregavam só 500 das 1.024 obras do acervo; metade dos livros não aparecia para escolher. O acervo passa a ser buscado inteiro, em páginas.
- **Clube no celular:** na aba Membros, o ranking com nomes compridos passava da borda da tela e levava a liga semanal junto; na aba Microgrupos, o título e os botões não cabiam na mesma linha. Os nomes agora são cortados com reticências e o cabeçalho de Microgrupos quebra em duas linhas.
- **Datas da trilha um dia antes.** O período de cada livro aparecia com um dia a menos no fuso do Brasil, na Gestão e na aba Leituras. As datas passam a ser lidas como dia, sem hora.
- **Criar encontro falhava.** O tipo padrão do formulário, "Encontro", era recusado pelo banco. Só os outros tipos funcionavam.
- **Respostas "Talvez" e "Não" falhavam.** O banco só aceitava "Vou".
- **Aviso de encontro novo em dobro.** Dois gatilhos avisavam o mesmo encontro e cada membro recebia duas notificações. Fica um só.
- No cartão do encontro, "1 confirmados" passa a "1 confirmado".
- **Notificação de conteúdo novo.** O banco recusava os tipos de notificação `clube_novo_conteudo` e `meta_diaria_lembrete`, usados pelo gatilho de conteúdos do clube e pelo lembrete da meta diária. A lista de tipos aceitos foi corrigida na migração `fase3_cronograma_leitura`.

### Alterado

- **Configurações no menu do avatar:** o avatar do topo abre um menu com nome e e-mail, Meu perfil, Configurações, Ajuda e sugestões e Sair. As configurações da conta ficam a um toque, separadas do perfil. No painel do organizador, a seção passa a se chamar "Configurações do clube", para não confundir com as da conta.
- **Blog sem autor e data na tela:** a lista de posts e a página de cada post não mostram mais quem publicou nem a data. As duas informações continuam para o Google nas metas e nos dados estruturados da página (JSON-LD `BlogPosting`, com data de publicação e de atualização). Post sem imagem de capa passa a usar a imagem padrão na prévia, em vez de apontar para a página inicial do blog.
- **Novo slogan: "Leia. Compartilhe. Evolua."** No topo do app, na imagem de compartilhamento de Minhas leituras, na descrição do site e do app instalado e na prévia de links. A imagem da prévia (WhatsApp e redes) foi refeita com o logo atual e passou a ficar no próprio site (`public/og-namzu.jpg`); a página pública do clube sem capa usa a mesma. O blog, que apontava para uma imagem padrão inexistente, ganhou `og-default.jpg`.
- A função da prévia do clube no WhatsApp passa a rodar na borda do Vercel e a servir a cópia guardada enquanto busca uma nova. A primeira resposta levava mais de 2 segundos e o WhatsApp mostrava só o endereço, sem nome nem imagem.
- **Nova identidade visual (opção B):** logo nova, colorida na entrada, no login, no convite e na página pública, e em uma cor só no cabeçalho do app (`LogoNamzu`). Títulos passam da Fraunces para a Manrope. As cores do guia não mudam, mas ganham função: menta no ícone do destaque das telas de clube, azul-céu no destaque da biblioteca e no trilho do progresso de leitura (`PageHero` com `tom`). A logo vem do SVG original e, no tema escuro, o azul do símbolo troca pelo azul claro do guia (`#88B4D8`). No tema escuro o roxo também clareia. Favicon novo em SVG, que acompanha o tema do navegador, com ícones próprios para o app instalado (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`). O blog usa a mesma logo e o mesmo favicon.
- Depois de criar o clube, o organizador vai para o painel com o roteiro, e não mais para a página do clube com a janela de convite aberta.
- A visão geral do organizador passa a conferir os dados sempre que é aberta, para o roteiro e as pendências refletirem na hora o que acabou de ser feito.
- **Página do clube em uma coluna só:** a barra lateral saiu. No computador ela empurrava o conteúdo das abas para fora do alinhamento da capa e dos avisos; no celular virava uma pilha de cartões depois de cada aba. Os blocos foram para a aba onde fazem sentido: "Pulso coletivo", ranking e liga semanal na aba Membros, "Próximo encontro" no topo do Feed (leva à aba Eventos) e "Quem está online" na aba Canais.
- **Menu do clube mais visível:** a barra de abas ganhou ícones, a aba aberta fica em azul e a barra acompanha a rolagem, presa abaixo do cabeçalho. Cabem até seis itens; quando há mais, ficam Visão geral, Feed, Leituras, Eventos e Membros, e as outras (Canais, Conteúdos, Microgrupos e Gestão) vão para o botão "Mais", que mostra o nome da aba aberta. No celular a barra deixa de rolar para o lado.
- **Aviso, votação de data, canal e microgrupo em página:** as quatro janelas de criação que restavam no clube viraram páginas (`/clubes/:id/avisos/novo`, `/votacao/nova`, `/canais/novo` e `/microgrupos/novo`), com prévia e erro em texto. O canal recusa nome repetido e o microgrupo valida o limite de membros. Com isso, todas as criações do clube seguem a regra de criação em página.
- **Faixa de avisos menor:** o cartão "Avisos para os membros" virou uma faixa de uma linha, para o menu e o conteúdo do clube aparecerem mais cedo na tela.
- **Admin com tela própria:** o Admin saiu do layout do app e passou a ocupar a tela inteira, com menu lateral fixo (recolhível, e em gaveta no celular) e a seção aberta guardada no endereço (`/admin?secao=`). O menu foi reorganizado em Operação, Catálogo e Configuração; as quatro seções de recursos desligados no app (gamificação, missões, conquistas e mapeamento de gêneros) ficam em um grupo recolhido.
- **Painel do Admin:** tela inicial com usuários, ativos na semana, clubes, membros, encontros e acervo; ações por dia; lista do que precisa de atenção (erros, denúncias, pedidos pendentes, clubes parados ou sem uso); e a situação de cada clube.
- **Métricas no Admin:** ações de organizadores e membros por dia e por tipo, e o caminho do clube (criado, convite, entrada de membro, cronograma, encontro, progresso). Antes só dava para ver por consulta no banco.
- **Clubes no Admin:** a lista ganhou organizador, situação (em uso, parado, sem uso, desativado), membros, trilha, ações, última ação e próximo encontro, com busca por organizador e link para o clube.
- Função `admin_painel` no banco (migração `admin_painel`), só de leitura e só para admins.
- Testes da lógica do painel em `src/lib/adminPainel.test.ts`.
- **Painel do organizador (Fase 3):** a gestão do clube ganhou área própria em `/clubes/:id/painel`, em tela inteira e com menu lateral, no mesmo formato do Admin. Seis seções: Visão geral, Membros, Leitura, Encontros, Comunicação e Configurações. O organizador entra pelo botão "Painel do organizador" na página do clube; quem organiza mais de um clube troca de clube pelo menu.
- **O que precisa de atenção no clube:** a Visão geral do painel lista o que o organizador tem a resolver (pedidos de entrada, livro sem meta, encontro por marcar, quem não respondeu, quem está abaixo da meta, membros parados, encontro sem ata ou sem presença), e o menu mostra o número de pendências de cada seção.
- **Histórico do clube:** participação por semana nas últimas 8 semanas e os últimos encontros, com presença e ata. Função `clube_painel_historico` no banco (migração `clube_painel_historico`), só de leitura e só para quem organiza.
- **Comunicação e Configurações:** os avisos enviados ficam em uma lista própria, com copiar e apagar, e os dados do clube aparecem em uma tela de leitura com o botão de editar.
- Moldura compartilhada `CascaDoPainel` para o Admin e o painel do organizador, e testes da lógica em `src/lib/painelOrganizador.test.ts`.
- **Provedor de IA:** `clube-ai` e `leitura-copiloto` passam a chamar a API do Google direto quando o segredo `GEMINI_API_KEY` existe, e continuam no gateway do Lovable enquanto ele não existir. Os modelos podem ser trocados por segredo, sem publicar código. As mensagens de erro deixam de citar o Lovable e de repassar o detalhe técnico para a pessoa. Passo a passo em `docs/ia.md`.
- **`.env` fora do repositório:** as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` passam a vir do projeto do Vercel, onde não estavam cadastradas; a produção dependia do arquivo no repositório. O `.env` entrou no `.gitignore` e o CI usa os valores de `.env.example`.
- `docs/backup.md`: o plano gratuito do Supabase não faz backup automático dos dados. O documento traz as opções e a recomendação para antes do piloto.
- Em "Integrações e logs" do Admin, saíram as subabas de moderação e reputação, cujas tabelas nunca receberam registros. O número "Ativos hoje", que vinha da gamificação, deu lugar aos indicadores do Painel.
- **Página do clube só com o que o membro usa:** as abas Visão geral e Gestão saíram e viraram o painel do organizador. O clube abre no Feed para todos. Links antigos com `?tab=visao` ou `?tab=gestao` levam ao painel.
- As páginas de criação do organizador (obra na trilha, encontro, votação de data e aviso) voltam para o painel, e não mais para a página do clube.
- **Deploys só de produção:** o Vercel deixa de gerar preview para branches e PRs e publica apenas a `main`, para não estourar o limite diário do plano gratuito. O teste manual passa a ser feito em produção.

## [0.3.0] - 2026-11-25

Fase 2 do roadmap: foco. O app passa a se apresentar como plataforma para quem organiza clube de leitura. Entrada pelo clube, menu de três destinos, convite por link, segurança dos clubes, carregamento por rota e medição do uso.

### Segurança

- **Entrada em clube:** pela API, qualquer usuário logado conseguia entrar como ativo em clube privado, sem aprovação, e como moderador. Pedido pendente se aprovava sozinho e banido se reativava. Um gatilho em `clube_membros` passa a aplicar as regras de entrada (migração `fase2_seguranca_clubes`).
- **Clubes privados:** nome e descrição ficavam listáveis por qualquer pessoa, inclusive sem login. Agora só aparecem para o organizador, membros ativos e admins. Eventos, tags e métricas seguem a visibilidade do clube.
- **Mensagens dos canais:** quem estava com pedido pendente ou banido conseguia ler. Agora só membro ativo ou organizador.
- Detalhes, testes e reversão em `docs/runbooks/fase2-seguranca-clubes.md`.

### Corrigido

- **Moderador aprova e recusa pedidos de entrada.** A tela já mostrava os botões, mas o banco ignorava a ação e a tela avisava "Membro aprovado" mesmo assim. Agora a ação funciona.
- As ações da aba Membros passam a avisar quando o banco não aplicou a alteração, em vez de mostrar sucesso.
- Alterar papel e remover membro aparecem só para o organizador e o admin, que são quem pode fazer isso.

### Removido

- Código sem uso: páginas sem rota (`Clubes`, `Index`, `Onboarding`), pasta `src/features/`, `services/clubes.ts`, os índices `components/common` e `components/layout`, `NavLink`, `App.css` e as três imagens antigas de onboarding (4 MB).

### Adicionado

- **Menu de três destinos (Fase 2):** Meu clube, Minha leitura e Perfil. Controlado pela flag `show_navegacao_foco`, ligada por padrão. Desligada, volta o menu antigo com a Home.
- **Página "Meu clube"** na rota `/`: com um clube abre direto nele, com vários mostra a lista, sem nenhum convida a criar o primeiro.
- **Abas de "Minha leitura"** (Lendo, Estante, Citações) e botão "Adicionar livro" no topo dessas três páginas.
- **Seção "Conta" no Perfil**, que substitui o menu "Mais": Configurações, Explorar clubes, Metas, Histórico, Termos, Admin e Sair.
- **"Ver como membro"** para admins, na seção Conta: mostra o app respeitando as flags, como um usuário comum vê. Só muda a interface.
- **Flags novas:** `show_leitores` (desligada por padrão), `show_busca`, `show_livros` e `show_citacoes`. As quatro rotas passaram a usar `FeatureRoute`.
- **Preset "Foco no organizador"** no painel admin. O preset "Padrão completo" desfaz a mudança.
- Testes da lógica de navegação em `src/lib/navegacao.test.ts`.
- **Entrada do organizador (Fase 2):** quem abre o NAMZU sem conta vê uma página pública voltada a quem organiza clube, com "Criar meu clube", "Recebi um convite" e "Entrar". Controlada pela flag `show_entrada_organizador`, ligada por padrão. Ligada, o quiz de onboarding e o Código ME deixam de ser paradas obrigatórias.
- **Página de convite** em `/convite/:id`, pública: mostra nome, capa, organizador, número de membros e leitura do clube. Quem não tem conta faz o cadastro curto e cai dentro do clube. O link antigo `/clubes/:id` leva o visitante para o convite.
- **Convidar membros:** ao criar um clube, o link de convite aparece na hora, com copiar e enviar pelo WhatsApp. O botão "Compartilhar" do clube virou "Convidar".
- Função `clube_convite` no banco (migração `fase2_clube_convite`), que entrega só o cartão público do clube para a página de convite.
- Testes do link de convite em `src/lib/convite.test.ts`.
- **Eventos de produto (Fase 2):** tabela `eventos_produto` (migração `fase2_eventos_produto`) e serviço `registrarEvento`. Sete eventos ligados: `clube_criado`, `convite_gerado`, `membro_entrou`, `progresso_registrado`, `encontro_criado`, `rsvp_respondido` e `roteiro_ia_gerado`. Só usuário logado grava, em nome próprio, e só admin lê. Antes disso nada era medido: o funil de onboarding chamava o Google Analytics, que nunca foi instalado.
- `docs/metricas-produto.md`: eventos, propriedades e consultas de acompanhamento, com a métrica norte. Ponto de partida em 25/11/2026: zero clubes ativos na semana.

### Alterado

- `README.md` reescrito para o posicionamento atual: plataforma para quem organiza clube de leitura, com guia de desenvolvimento e mapa da documentação.
- Home do blog voltada ao organizador, com chamada para criar o clube no app.
- **Carregamento por rota (Fase 2):** cada página virou um arquivo próprio, baixado só quando a rota é aberta. O JavaScript baixado na abertura caiu de 749 kB para 199 kB (gzip). O admin fica em arquivo separado.
- Logo reduzido de 1296 px para 256 px de largura: de 653 kB para 54 kB. O maior uso na tela é 80 px.
- Depois de uma publicação nova, a aba que ficou aberta recarrega sozinha ao pedir um arquivo da versão antiga.
- Os contadores de seguidores e seguindo no Perfil deixam de ser links quando a página de leitores está desligada.
- Cadastro e login mostram de onde a pessoa veio (convite de um clube ou criação de clube) e preservam o destino ao alternar entre as duas telas.
- Ao sair da conta, o usuário volta para a página pública em vez do quiz.
- Quem abre um clube privado sem fazer parte é levado para a página de convite, em vez de ver o cabeçalho do clube.
- Ao entrar em um clube, a tela passa a seguir o status que o banco gravou.
- `src/integrations/supabase/types.ts` regenerado a partir do banco. Estava defasado: faltavam `denuncias_conteudo`, `meta_lembretes_log` e funções recentes.
- A aba Visibilidade do admin passa a usar os mesmos padrões de flag que o app, em vez de assumir "ligado" para toda flag sem registro.

## [0.2.0] - 2026-11-24

Fase 0 do roadmap: fundação. Segurança das funções de borda e do banco, repositório igual à produção, e base de processo.

### Removido
- Dependência `lovable-tagger` e os lockfiles do Bun (`bun.lock`, `bun.lockb`). O projeto passa a ter um único lockfile, o `package-lock.json`, que já era o usado no desenvolvimento e no CI.

### Renomeado
- Pacote de `vite_react_shadcn_ts` para `namzu`.

### Segurança
- `rapid-action` passa a exigir usuário autenticado; `ensure-profiles` cria apenas o perfil de quem chama (backfill geral restrito a admin).
- Migração `20261124173944_fase0_seguranca_funcoes`: revoga o acesso pela API a funções internas de gamificação, cron e triggers, restringe três RPCs a usuários autenticados e fixa `search_path` em 32 funções. Aplicada em produção em 24/11/2026; registro em `docs/runbooks/fase0-seguranca-funcoes.md`.

- Migração `20261124175313_fase0_privacidade_rpcs_leitura`: cinco RPCs de estatísticas de leitura passam a respeitar perfil privado. Aplicada em produção em 24/11/2026.

- Segredo do agendador: `reprocessar-generos`, `reprocessar-obras`, `reprocessar-autores` e `enviar-lembretes-meta` passam a aceitar só o `pg_cron`, com segredo guardado no Vault, ou um admin autenticado. Aplicado em produção em 24/11/2026.

### Alterado
- `rapid-action` no repositório passa a ser o código que roda em produção (o repo tinha uma versão antiga).
- `salvar-progresso-leitura` e `reprocessar-generos` no repositório passam a ser o código publicado, que era mais novo.
- Lista de migrações do repositório igualada à do banco: cinco migrações recuperadas do remoto e uma removida.

### Adicionado
- Auditoria das Edge Functions publicadas contra o repositório (`docs/auditoria-edge-functions-2026-11.md`).
- Edge Function `enviar-lembretes-meta`, que só existia em produção.
- Helper compartilhado de autenticação para Edge Functions (`supabase/functions/_shared/auth.ts`).
- Roadmap por fases para reposicionar o produto como plataforma do organizador de clube de leitura (`docs/roadmap.md`).
- Roteiro de entrevista com organizadores (`docs/descoberta/roteiro-entrevista-organizadores.md`).
- Análise técnica do projeto, benchmark de concorrentes e estimativa de tamanho de mercado (`docs/analise-projeto-2026-11.md`, `docs/benchmark-concorrentes-2026-11.md`, `docs/tamanho-mercado-2026-11.md`).
- CI no GitHub Actions com lint, checagem de tipos, testes e build.
- Modelo de pull request com checklist do projeto.
- Script `npm run typecheck`.

## Histórico anterior

Até novembro de 2026 o projeto não tinha versões nem changelog. O histórico desse período está no `git log` e nos pull requests de 1 a 102.
