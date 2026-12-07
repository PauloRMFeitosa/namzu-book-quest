# Capa do livro enviada pelo leitor

Quando um livro está sem capa, quem está logado pode enviar uma foto da capa. A foto é conferida por IA antes de entrar e fica como capa **provisória**: quando o reprocessamento do catálogo encontra a capa numa fonte (Google Books, Open Library), ela entra no lugar da foto.

## Onde aparece

- **Página do livro** (`/obras/:id`): botão "Enviar capa" abaixo do espaço da capa, quando o livro não tem capa. Vira "Trocar capa" para quem enviou a foto atual e para o admin.
- **Cadastro manual** (`/cadastro-manual`, aba Obra): "Ou envie uma foto da capa", ao lado do campo de URL. A foto é recortada na hora e enviada para a conferência depois que a obra é criada. Se a conferência recusar, a obra fica cadastrada sem capa e a pessoa vê o motivo.

## Quem pode enviar

| Situação do livro | Leitor | Admin |
|---|---|---|
| Sem capa (nem na obra, nem nas edições) | envia | envia |
| Capa é a foto que a própria pessoa enviou | troca | troca |
| Capa é a foto de outro leitor | não | troca |
| Capa veio de uma fonte ou do admin | não | troca |

A capa enviada pelo admin não é provisória: o reprocessamento não a substitui.

A regra vale no servidor (`podeEnviarCapa`, em `supabase/functions/_shared/capaDoLivro.ts`). A tela usa `situacaoDaCapa` (`src/lib/capaDoLivro.ts`) só para decidir se mostra o botão; um teste confere que as duas dizem a mesma coisa.

## O que a foto precisa ter

No app, antes de enviar:

- JPG, PNG, WEBP ou HEIC (foto do iPhone), até 10 MB, com pelo menos 200×300 px.
- Recorte em 2:3 no mesmo editor da capa do clube. O arquivo final é um JPEG de até 600×900.

Na Edge Function `enviar-capa-livro`:

1. Arquivo: JPEG válido, até 700 KB, pelo menos 200×300 px e em pé (largura entre 50% e 84% da altura).
2. Limite: 15 tentativas por pessoa em 24 horas (o admin não tem limite). Cada tentativa gasta uma chamada de IA.
3. Conferência por IA (modelo rápido, com a imagem e o título e autor do livro). A foto só entra se:
   - for a capa da frente de um livro, ocupando quase toda a imagem (lombada, contracapa, página interna, estante, selfie e captura de tela são recusadas);
   - o título na capa corresponder ao livro (tradução, outra edição e subtítulo diferente valem);
   - estiver legível;
   - não tiver conteúdo impróprio nem dado pessoal.
4. Resposta da IA fora do formato, ou IA fora do ar: a foto **não** entra e a pessoa é convidada a tentar de novo. Capa sem conferência não vai para o catálogo.

Quando a foto é recusada, a pessoa lê o motivo na própria janela e pode ajustar o recorte ou escolher outra foto.

A conferência não é infalível. Capa de outra edição do mesmo livro passa, e isso é aceito. Uma foto ruim que passe pode ser trocada pelo admin na página do livro ou em Admin > Livros.

## Onde fica guardado

- Arquivo: bucket `Livros` (público), em `capas/<obra>/<id>.jpg`. Só a Edge Function grava nele; não há regra de envio para quem está logado.
- `obras.capa_padrao_url`: endereço da foto. É o mesmo campo de qualquer capa, então a foto aparece em todo o app.
- `obras.capa_origem = 'leitor'`, `capa_enviada_por` e `capa_enviada_em`: marcam a capa provisória e quem enviou.
- `capa_envios`: uma linha por tentativa (pessoa, livro, aceita ou não, motivo). Serve ao limite diário e ao admin, que é o único que lê.

## Quando a capa oficial chega

O reprocessamento do catálogo (`reprocessar-catalogo`) trata a foto do leitor como capa em falta: ao processar a obra com "capa" entre os campos pedidos, procura nas fontes e, se achar, grava a capa da fonte e limpa `capa_origem`. Se não achar, a foto continua.

Para a nota de qualidade da Saúde do catálogo, a obra com foto do leitor conta como obra com capa. Por isso uma obra que só tem a foto e mais nada em falta não volta sozinha para a fila; o botão de reprocessar uma obra só, em Admin > Livros, faz a troca na hora.

Quando o admin troca a URL da capa em Admin > Livros, a marca de provisória também sai.

## Pendências

- A foto substituída por uma fonte continua no bucket. São arquivos de até 700 KB; vale uma limpeza periódica se o volume crescer.
- Admin ainda não tem uma tela com as tentativas recusadas (`capa_envios`).
