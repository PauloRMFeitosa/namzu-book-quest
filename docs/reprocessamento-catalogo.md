# Reprocessamento do catálogo

Em **Admin > Reprocessamento > Livros**, o admin escolhe o que falta nas obras, a faixa de qualidade e as fontes. As obras entram numa fila e cada uma passa pelas fontes em ordem fixa: **Google Books, depois Open Library, depois Wikipedia**. O andamento aparece na tela, obra por obra, e continua com a tela fechada.

## O que dá para escolher

- **O que melhorar:** sem gênero, sem sinopse, sem capa, sem ano de publicação e sem número de páginas. Entra a obra em que falta pelo menos uma das coisas marcadas.
- **Qualidade:** a nota da Saúde do catálogo, de 0 a 100 (título 10, sinopse 25, capa 20, idioma 10, ano 10, gênero 25). Faixas: ruim (menos de 50), regular (50 a 69), bom (70 a 89) e excelente (90 ou mais). Sem faixa marcada, entram todas.
- **Fontes:** qualquer combinação das três. A ordem não muda.
- **Pular obras já tentadas:** não repete, por 30 dias, a obra em que as mesmas fontes não acharam nada para as mesmas faltas.

A nota e as faltas vêm da view `admin_obras_qualidade`; o resumo do catálogo, da view `admin_saude_catalogo`. As duas telas (Saúde do catálogo e Reprocessamento) leem daí, então os números valem para o catálogo inteiro.

## Como cada obra é processada

1. A fonte só é consultada se pode trazer algo que foi pedido e ainda falta. Se o Google Books já resolveu, as outras nem são chamadas.
2. **Só campo vazio é preenchido.** Nada do que já está no catálogo é trocado.
3. O que a consulta trouxe e está em falta é aproveitado, mesmo que não tenha sido pedido (pedi gênero, veio a capa que faltava: entra também).
4. Cada item da fila guarda o que faltava, o que entrou e de qual fonte, as fontes consultadas e a nota antes e depois.

| Fonte | Traz | Como acha a obra |
|---|---|---|
| Google Books | gênero, sinopse, capa, páginas | Pelo ISBN. Sem ISBN, pelo título e pelo autor, só em português |
| Open Library | gênero, sinopse, capa, ano, páginas | Pelo ISBN. Sem ISBN, pelo título e pelo autor |
| Wikipedia | gênero, sinopse, ano | Wikidata acha a obra; a sinopse é o resumo do artigo em português |

Regras de segurança dos dados:

- **Sem ISBN:** a obra só é aceita com o mesmo título (subtítulo de um lado só é tolerado; volumes diferentes de uma série não se confundem) e o mesmo autor.
- **Páginas só pelo ISBN:** o número de páginas é da edição. Busca por título pode cair em outra edição, então não preenche páginas.
- **Ano:** é o da primeira publicação (Open Library ou Wikidata). O ano do Google Books é o da edição e não é usado.
- **Sinopse:** só em português e com pelo menos 80 caracteres. O Open Library guarda muita sinopse em inglês, que é descartada.
- **Gênero:** só entra gênero da lista conhecida (`GENEROS`, em `_shared/reprocessamentoCatalogo.ts`), já com o nome em português, no máximo três por obra. Marcações como "Reading Level-grade 7" e "collectionID:..." são descartadas.
- **Wikipedia:** o candidato do Wikidata precisa de 80 pontos em 100 (título até 55, ser livro 20, autor 15, ano 10). Autor diferente zera. Título igual sozinho não basta.

A lógica pura fica em `supabase/functions/_shared/reprocessamentoCatalogo.ts`, com testes em `src/lib/reprocessamentoCatalogo.test.ts`. A Edge Function é `reprocessar-catalogo`.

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

Todo dia às 6h10 de Brasília (job `reprocessamento-automatico`), se não houver reprocessamento aberto, o banco cria um com até 100 obras que tenham algo faltando, com as três fontes e pulando o que já foi tentado sem resultado nos últimos 30 dias. Ele aparece no histórico como "Automático".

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

- Limpar os gêneros antigos que entraram sem filtro ("Body", "Mind & Spirit", "Reading Level-grade 12").
- Completar autor de obra sem autor e ISBN de obra sem ISBN.
- Corrigir o idioma original de obras traduzidas (hoje todas nascem como pt-BR).
- Reprocessar uma obra só, a partir da página dela no Admin.
