# Reprocessamento do catálogo

Em **Admin > Reprocessamento > Livros**, o admin escolhe o que falta nas obras, a faixa de qualidade e as fontes. As obras entram numa fila e cada uma passa pelas fontes em ordem fixa: **Google Books, depois Open Library, depois Wikipedia**. O andamento aparece na tela, obra por obra, e continua com a tela fechada.

## O que dá para escolher

- **O que melhorar:** sem gênero, sem sinopse, sem capa, sem ano de publicação, sem número de páginas, sem autor, sem ISBN e idioma original não conferido. Entra a obra em que falta pelo menos uma das coisas marcadas.
- **Qualidade:** a nota da Saúde do catálogo, de 0 a 100 (título 10, sinopse 25, capa 20, idioma 10, ano 10, gênero 25). Faixas: ruim (menos de 50), regular (50 a 69), bom (70 a 89) e excelente (90 ou mais). Sem faixa marcada, entram todas.
- **Fontes:** qualquer combinação das três. A ordem não muda.
- **Pular obras já tentadas:** não repete, por 30 dias, a obra em que as mesmas fontes não acharam nada para as mesmas faltas.

A nota e as faltas vêm da view `admin_obras_qualidade`; o resumo do catálogo, da view `admin_saude_catalogo`. As duas telas (Saúde do catálogo e Reprocessamento) leem daí, então os números valem para o catálogo inteiro.

## Como cada obra é processada

1. A fonte só é consultada se pode trazer algo que foi pedido e ainda falta. Se o Google Books já resolveu, as outras nem são chamadas.
2. **Só campo vazio é preenchido.** Nada do que já está no catálogo é trocado. A única exceção é o idioma original, explicada abaixo.
3. O que a consulta trouxe e está em falta é aproveitado, mesmo que não tenha sido pedido (pedi gênero, veio a capa que faltava: entra também).
4. Cada item da fila guarda o que faltava, o que entrou e de qual fonte, as fontes consultadas e a nota antes e depois.

| Fonte | Traz | Como acha a obra |
|---|---|---|
| Google Books | gênero, sinopse, capa, páginas, autor, ISBN | Pelo ISBN. Sem ISBN, pelo título e pelo autor, só em português |
| Open Library | gênero, sinopse, capa, ano, páginas, autor | Pelo ISBN. Sem ISBN, pelo título e pelo autor |
| Wikipedia | gênero, sinopse, ano, idioma original | Wikidata acha a obra; a sinopse é o resumo do artigo em português |

Regras de segurança dos dados:

- **Sem ISBN:** a obra só é aceita com o mesmo título (subtítulo de um lado só é tolerado; volumes diferentes de uma série não se confundem) e o mesmo autor.
- **Páginas só pelo ISBN:** o número de páginas é da edição. Busca por título pode cair em outra edição, então não preenche páginas.
- **Ano:** é o da primeira publicação (Open Library ou Wikidata). O ano do Google Books é o da edição e não é usado.
- **Sinopse:** só em português e com pelo menos 80 caracteres. O Open Library guarda muita sinopse em inglês, que é descartada.
- **Gênero:** só entra gênero da lista conhecida (`GENEROS`, em `_shared/reprocessamentoCatalogo.ts`), já com o nome em português, no máximo três por obra. Marcações como "Reading Level-grade 7" e "collectionID:..." são descartadas.
- **Autor só pelo ISBN:** a ficha da edição diz quem escreveu. Busca por título sem autor pode cair em outro livro com o mesmo nome, então não preenche autor. O nome precisa ter nome e sobrenome ("Dispenza" sozinho é descartado).
- **ISBN só para obra com autor:** o Google Books procura uma edição em português com o mesmo título e o mesmo autor. O número entra na edição que a obra já tem, e é recusado quando o dígito verificador não confere, quando a edição do catálogo é de outra editora ou quando o ISBN já está em outra edição (sinal de obra repetida). O motivo fica na observação do item.
- **Idioma original:** toda obra nasce como `pt-BR`, inclusive as traduzidas. O Wikidata diz o idioma original (P364 e, sem ele, P407). Se for português, a obra só fica marcada como conferida (`obras.idioma_conferido_em`). Se for outro, `idioma_original` é trocado ("en", "fr"). Item de edição ou tradução (P629) e item com idiomas misturados não valem. Obra que o Wikidata não acha continua sem conferência.
- **Wikipedia:** o candidato do Wikidata precisa de 80 pontos em 100 (título até 55, ser livro 20, autor 15, ano 10). Autor diferente zera. Título igual sozinho não basta.

A lógica pura fica em `supabase/functions/_shared/reprocessamentoCatalogo.ts`, com testes em `src/lib/reprocessamentoCatalogo.test.ts`. A Edge Function é `reprocessar-catalogo`.

## Uma obra só

O botão com o ícone de brilho, em Admin > Livros e na lista "Obras por nota" da Saúde do catálogo, busca na hora tudo o que falta naquela obra, nas três fontes. Não entra na fila nem ocupa a vaga do reprocessamento aberto, e fica no histórico como "Uma obra". Se a cota do Google Books acabou, usa só as outras fontes e avisa.

No banco, `reprocessamento_da_obra` registra o pedido (execução com `origem = 'obra'`, já concluída) e a Edge Function processa, chamada com `{ "obra_id": "..." }`.

## Limpeza de gêneros

O processo antigo criou gêneros sem filtro: em inglês ("Family & Relationships"), soltos ("Body") e marcações das fontes ("Reading Level-grade 12", "collectionID:..."). O cartão **Gêneros fora da lista**, em Admin > Reprocessamento > Livros, mostra quantos são e o que a limpeza faz:

- gênero com equivalente na lista (`GENEROS`) é **trocado**: as obras passam para o gênero certo;
- gênero sem equivalente é **apagado**;
- gênero da lista e gênero que algum leitor marcou como interesse (`interesses_generos`) ficam como estão.

As obras que ficam sem gênero aparecem em "Sem gênero" e entram no próximo reprocessamento. A limpeza não tem volta. A Edge Function faz a conta (`{ "acao": "limpar_generos" }`) e aplica (`"aplicar": true`); a regra é `planoDeLimpezaDeGeneros`.

Para a sujeira não voltar, `_shared/generos.ts` (`normalizeGenres`), usado pela busca de livros (`search-books`) e pela importação do acervo, passou a aceitar só os gêneros da mesma lista. Gênero novo entra em `GENEROS`.

## Fila e andamento

- `reprocessamento_execucoes`: uma linha por reprocessamento (faltas, faixas, fontes, situação).
- `reprocessamento_itens`: uma linha por obra, das piores notas para as melhores.
- `admin_reprocessamento_execucoes`: view com as contagens (melhoraram, nada encontrado, erros, faltam e o que foi preenchido por campo).
- Só existe **um reprocessamento aberto por vez**.

Quem processa:

- **Tela aberta:** chama a função em lotes de 20 segundos, um atrás do outro.
- **Tela fechada:** o job `reprocessamento-catalogo` do pg_cron chama a função a cada 2 minutos, só quando há reprocessamento em andamento.
- Os dois nunca pegam a mesma obra (`reprocessamento_pegar_itens` usa `SKIP LOCKED`). Item preso há mais de 5 minutos volta para a fila.

O admin pode pausar, continuar e cancelar. Cancelar tira da fila o que falta; o que já foi preenchido fica.

## Cota do Google Books

Cada obra gasta no máximo uma consulta ao Google Books, contada em `google_books_consumo` como as demais. O reprocessamento respeita o mesmo limite e a mesma reserva da importação do acervo (`app_settings`, chave `importacao_acervo`).

Quando a cota do dia acaba, o reprocessamento **pausa** e volta sozinho depois que a cota zera (meia-noite do Pacífico, por volta das 5h de Brasília). Para não esperar, o botão **Continuar sem o Google** segue só com as outras fontes.

O que o reprocessamento gasta durante o dia deixa de sobrar para a importação da madrugada.

## Reprocessamento automático

Todo dia às 6h10 de Brasília (job `reprocessamento-automatico`), se não houver reprocessamento aberto, o banco cria um com até 100 obras que tenham algo faltando (todas as faltas, inclusive autor, ISBN e idioma), com as três fontes e pulando o que já foi tentado sem resultado nos últimos 30 dias. Ele aparece no histórico como "Automático".

Esse job substitui o `reprocessar-generos-6h`, que consultava as mesmas obras sem gênero quatro vezes por dia. A Edge Function `reprocessar-generos` continua no repositório, mas nada mais a chama.

Para desligar o automático:

```sql
select cron.unschedule('reprocessamento-automatico');
```

## Telas

- `src/pages/admin/tabs/reprocessamento/LivrosReprocessamento.tsx`: o que falta no catálogo, o reprocessamento aberto e o histórico.
- `src/pages/admin/NovoReprocessamento.tsx` (`/admin/reprocessamento/novo`): página de criação, com prévia e rascunho (`draft-reprocessamento`). Aceita `?lacuna=sem_genero` para chegar com a falta marcada.
- `src/pages/admin/DetalheReprocessamento.tsx` (`/admin/reprocessamento/:id`): andamento e resultado obra por obra.
- Regras de tela em `src/lib/reprocessamento.ts`; hooks em `src/hooks/admin/useReprocessamento.ts`.

## O que fica para depois

- Autor de obra sem ISBN e ISBN de obra sem autor (hoje ficam de fora por segurança).
- Criar a edição de obra que não tem nenhuma (2 obras).
- Idioma original de obra que o Wikidata não acha pelo título em português.
- Juntar obras repetidas que a busca de ISBN denuncia.
