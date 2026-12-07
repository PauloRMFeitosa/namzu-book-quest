# Importação diária do acervo

Toda madrugada, o NAMZU usa a cota do Google Books que o app não gastou no dia para trazer ao catálogo os livros mais lidos em português. Só entra livro com todos os dados que o app mostra.

## Como funciona

1. **Quais livros.** O Google Books não tem lista de mais lidos. A lista vem do Open Library: a busca `language:por`, ordenada por `readinglog`, que é quantas pessoas registraram o livro na estante de lá. Do resultado, guardamos só livros com ISBN de editora brasileira (978-85 ou 978-65).
2. **Fila.** Esses livros entram em `acervo_candidatos` com a contagem de leitores. A fila é processada do mais lido para o menos lido. Livro cujo ISBN já está no catálogo nem entra na fila.
3. **Dados completos.** Para cada candidato, a rotina consulta o Google Books pelo ISBN. O livro só entra se tiver título, autor, sinopse com pelo menos 150 caracteres, capa, número de páginas, editora, ano, gênero, idioma português e o mesmo ISBN.
4. **Sem duplicata.** Antes de gravar, a rotina procura obra do mesmo autor com o mesmo título (sem subtítulo, acento e pontuação). Se achar, marca como "já existe" e não cria outra.
5. **Ano certo.** O ano da obra é o da primeira publicação no mundo, vindo do Open Library. O ano do Google Books é o da edição brasileira e fica só na edição. Sem o ano original, o livro não entra.

A lógica pura está em `supabase/functions/_shared/importacaoAcervo.ts`, com testes em `src/lib/importacaoAcervo.test.ts`. A Edge Function é `importar-acervo`.

## Cargas pelo Admin

Em **Admin > Importar livros**, o admin prepara cargas com editora, autor e gênero (todos opcionais, pelo menos um preenchido). A página **Nova carga** (`/admin/importacao/nova`) mostra uma prévia antes de confirmar: quantas obras o Open Library achou, quantas têm edição brasileira, quantas já estão no acervo e uma amostra com capas.

- **Busca:** `language:por` com `publisher:`, `author:` e `subject:` no Open Library, das mais lidas para as menos lidas, até 10 páginas de 100 obras. O gênero também é buscado pelos nomes em inglês que o Open Library usa (ex.: Maçonaria → freemasonry, freemasons), em `assuntosDoGenero`.
- **Edição certa:** a busca pede a edição que bateu com o filtro (`editions.docs`). Numa carga por editora, entra o ISBN e o título em português daquela editora.
- **Fila:** os livros entram em `acervo_candidatos` com `carga_id` e prioridade 10, então a rotina da madrugada processa as cargas antes da lista geral de mais lidos. Livro que já estava pendente na fila passa para a carga; o que já foi consultado fica como está.
- **Mesmas regras:** cada livro ainda passa pelo Google Books e só entra com dados completos e sem duplicar obra já cadastrada.
- **Processar agora:** na lista de cargas, gasta a cota do Google Books que sobrou hoje para processar aquela carga sem esperar a madrugada (uma execução por clique, até `por_execucao` livros).
- **Andamento:** a view `admin_acervo_cargas` soma, por carga, o que entrou, o que já existia, os incompletos e o que falta. As cargas ficam em `acervo_cargas`.

A Edge Function recebe `acao`: `previa` e `preparar` (só admin, com `editora`, `autor` e `genero`) e `processar` (padrão, com `carga_id` opcional).

## Cota do Google Books

- A cota zera à meia-noite do horário do Pacífico (4h ou 5h em Brasília).
- Toda consulta ao Google Books é contada em `google_books_consumo`, por dia da cota. Contam a busca de livros do app (`search-books`), o reprocessamento do catálogo (`reprocessar-catalogo`, ver `docs/reprocessamento-catalogo.md`) e a própria importação.
- A rotina roda a cada 10 minutos, das 2h às 3h50 de Brasília (job `importacao-acervo` do pg_cron), antes de a cota zerar. Cada execução gasta no máximo `por_execucao` consultas e para antes de 110 segundos.
- A rotina só gasta o que sobra: `limite_diario` menos `reserva` menos o que já foi consultado no dia. A reserva protege a busca do app caso alguém procure livros de madrugada.
- Se o Google recusar por cota (429 ou 403), a execução para e o livro volta para a fila.

## Configuração

Fica em `app_settings`, chave `importacao_acervo`:

| Campo | Padrão | O que faz |
|---|---|---|
| `ativa` | `true` | Liga e desliga a rotina agendada |
| `limite_diario` | 1000 | Cota diária do projeto no Google Cloud |
| `reserva` | 150 | Consultas guardadas para o app |
| `por_execucao` | 60 | Máximo de consultas por execução |
| `pagina_open_library` | 1 | Próxima página da lista de mais lidos (a rotina avança sozinha) |

Para desligar:

```sql
update app_settings set value = jsonb_set(value, '{ativa}', 'false') where key = 'importacao_acervo';
```

Se a cota do projeto no Google Cloud for maior, aumente `limite_diario` para usar mais.

## Acompanhamento

- `acervo_importacao_execucoes`: uma linha por execução, com consultas, importados, já existentes, incompletos e o motivo da parada.
- `acervo_candidatos`: a fila, com a situação de cada livro (`pendente`, `importado`, `ja_existe`, `incompleto`, `nao_encontrado`, `erro`) e o motivo.
- `google_books_consumo`: consultas por dia, separando as da importação.

Os livros importados têm `metadata_source = 'google_books'` e o autor entra com conciliação pendente, para o Wikidata completar depois.

## Teste manual

Um admin, ou o próprio banco com o segredo do agendador, pode chamar a função com `{"simular": true, "limite": 10}`. A simulação consulta o Google e mostra o que entraria, mas não grava livros no catálogo. Ela enche a fila de candidatos e gasta cota.
