## O arquivo

Salve como `algo.mentria.json` e importe na [página Aprender]({{ locale.pathPrefix }}/learn/), ou solte o arquivo lá. Os pacotes ficam no dispositivo que os importou e não são enviados a lugar nenhum.

Um pacote também pode vir de um link, colado na página Aprender ou aberto como `https://mentria.ai/learn/?pack=<url>`, mas só quando o link aponta para mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` ou Hugging Face (`huggingface.co`, `*.hf.co`) por HTTPS. A política de segurança de conteúdo do site bloqueia qualquer outro servidor, então a página Aprender recusa esses links e avisa você em vez de baixá-los. Um pacote guardado em outro lugar viaja como arquivo: baixe e depois importe do seu dispositivo.

```json
{
  "id": "attention-basics",
  "version": 1,
  "title": "Atenção em quatro cartões",
  "subtitle": "Como um token decide para onde olhar.",
  "cover": "data:image/webp;base64,…",
  "author": { "name": "você" },
  "language": "pt-BR",
  "tags": ["ia"],
  "minutes": 5,
  "sections": [
    { "id": "s1", "title": "A ideia", "cards": ["c1", "c2"] },
    { "id": "s2", "title": "Teste-se", "cards": ["c3", "c4"] }
  ],
  "cards": [
    { "id": "c1", "type": "slide", "caption": "Cada palavra pode olhar para todas as outras.", "body": "Um único movimento, chamado **atenção**, está por baixo de quase tudo o que um modelo faz." },
    { "id": "c2", "type": "image", "image": "data:image/webp;base64,…", "caption": "Toque nas três partes.",
      "hotspots": [ { "x": 8, "y": 20, "w": 26, "h": 22, "label": "Consulta", "body": "O que este token está procurando." } ] },
    { "id": "c3", "type": "mcq", "question": "O que a **consulta** representa?",
      "choices": [
        { "text": "O que a palavra atual está procurando", "correct": true, "why": "A consulta é a pergunta que uma palavra faz às outras." },
        { "text": "A resposta final que o modelo mostra", "why": "Isso vem bem depois." }
      ] },
    { "id": "c4", "type": "checkpoint", "summary": "A consulta pergunta, a chave responde, o valor transporta." }
  ]
}
```

## Nível superior

| campo | obrigatório | observações |
|---|---|---|
| `id` | sim | letras, dígitos, pontos, hifens e sublinhados, começando com letra ou dígito, até 100 caracteres. Permanece igual entre versões. Importar o mesmo id de novo substitui o pacote. |
| `version` | não | inteiro, padrão 1. Aumente quando editar. |
| `title` | sim | texto |
| `subtitle`, `cover`, `author`, `language`, `tags`, `minutes` | não | `cover` é uma URI de dados ou a URL de uma imagem; veja em Limites os servidores que carregam. `minutes` é uma estimativa; quando falta, é calculada pelo número de cartões. |
| `modes` | não | um subconjunto de `read`, `quiz`, `review`, `budget`. O padrão são os quatro. |
| `sections` | não | grupos ordenados de ids de cartões. Cada cartão deve estar em exatamente uma seção. Sem seções, o pacote é uma única seção na ordem dos cartões. |
| `cards` | sim | no mínimo um cartão, no máximo 2000 |

Qualquer campo de texto pode ser uma string ou um mapa de códigos de idioma para strings, por exemplo `{ "en": "Hello", "pt-BR": "Olá" }`. Os idiomas do site são `en`, `es`, `fr`, `ja` e `pt-BR`. Os campos de texto aceitam Markdown.

## Cartões

Todo cartão tem `id` (único no pacote) e `type`. Qualquer cartão também pode ter `title`, `image`, `after` (ids dos cartões que devem vir antes) e `guess` (veja abaixo).

| tipo | campos | o que a pessoa faz |
|---|---|---|
| `slide` | `caption`, `body`, `image` | lê |
| `image` | `image`, `caption`, `hotspots[]` de `{x, y, w, h, label, body}` em porcentagem | toca nos pontos; tocar em todos conta como concluído |
| `mcq` | `question`, `choices[]` de `{text, correct, why}`, `multi`, `shuffle` | escolhe uma, ou todas as corretas quando `multi` é true. `why` aparece depois da resposta. |
| `cloze` | `text` com marcadores `{% raw %}{{lacuna}}{% endraw %}`, `answers[]` (uma por lacuna; um array lista as alternativas aceitas), `chips[]` com distratores extras | preenche as lacunas com fichas quando há `chips`; senão, digitando |
| `order` | `prompt`, `items[]` na ordem correta | coloca os itens embaralhados de volta em ordem |
| `match` | `prompt`, `pairs[]` de `[esquerda, direita]` | liga cada item da esquerda ao seu par da direita |
| `canvas` | `html` (um documento HTML independente, até 512 KB) | usa o seu interativo; veja abaixo |
| `ask` | `prompt`, `model_answer`, `rubric` | escreve uma resposta. O modelo do dispositivo avalia quando já existe um configurado; senão, a própria pessoa compara e se avalia. |
| `checkpoint` | `summary` | lê um resumo; o cartão mostra a pontuação da seção |

### Palpite antes de revelar

Adicione `guess` a qualquer cartão para pedir uma previsão primeiro:

```json
"guess": { "prompt": "Quantos tokens cabem na janela?", "kind": "number", "answer": 16384, "unit": "tokens" }
```

`kind` pode ser `number`, `range` (adicione `min`, `max` e, se quiser, `step`) ou `choice` (adicione `choices[]` e coloque em `answer` o índice da correta). Palpites numéricos com até 10% de diferença contam como certos.

### Cartões canvas

O HTML roda em um quadro isolado, sem acesso ao site nem ao armazenamento dele. Ele recebe um pequeno objeto `window.mentria`:

```js
window.mentria.theme        // { accent, bg, fg, muted, fontMono, fontBody }
window.mentria.lang         // o idioma da página, por exemplo "pt-BR"
window.mentria.done(right)  // registra o cartão como respondido; passe false se a resposta estiver errada
window.mentria.next()       // vai para o próximo cartão
window.mentria.notify(text) // mostra uma linha curta abaixo do quadro
```

O quadro herda a política de segurança de conteúdo do site, então folhas de estilo, scripts e fontes externas não carregam; um link do Google Fonts falha sem avisar. As fontes do site já estão disponíveis pelo nome dentro do quadro: `Inter` para leitura e `JetBrains Mono` para código e rótulos, e o `body` começa com o fundo, a cor e a fonte do tema. As imagens podem ser URIs de dados ou estar hospedadas em cdn.mentria.ai. A página só tem tema escuro e o quadro usa `color-scheme: dark`; dentro dele, `prefers-color-scheme` segue o sistema operacional do visitante, não o site, então não se baseie nisso. Leia as cores em `window.mentria.theme` ou escreva os valores escuros diretamente. Deixe todo o resto dentro do próprio HTML.

## Modos

Quem aprende escolhe como jogar, e o mesmo pacote serve aos quatro modos. **Ler** mostra todas as respostas. **Quiz** dá nota. **Revisão** repete só os cartões errados. **Hoje** mistura revisões pendentes com cartões novos, até um limite diário. Os cartões respondidos errado voltam depois de 1, 3, 7, 16 e 35 dias.

## Cursos

Um programa de aulas é um curso: um arquivo JSON que leva vários pacotes em ordem. Importe uma vez e a biblioteca mostra os pacotes agrupados sob o nome do curso; a página inicial entrega o primeiro pacote não concluído e depois o seguinte, então a ordem em que você escreveu é a ordem em que se aprende.

```json
{
  "kind": "course",
  "id": "signals-101",
  "version": 1,
  "title": "Sinais e sistemas",
  "subtitle": "Doze semanas, um pacote por aula.",
  "cover": "data:image/webp;base64,…",
  "packs": [
    { "id": "signals-101-w01", "title": "Semana 1: o que é um sinal", "cards": [ ... ] },
    { "id": "signals-101-w02", "title": "Semana 2: amostragem", "cards": [ ... ] },
    "https://huggingface.co/datasets/you/signals-101/resolve/main/signals-101-w03.mentria.json"
  ]
}
```

Cada item de `packs` é um pacote completo ou um link HTTPS para um deles nos servidores listados em O arquivo. Um curso que aponte para outro lugar é recusado na importação, então coloque esses pacotes dentro do próprio curso. Um curso pode ter até 200 pacotes. Importar de novo um curso com o mesmo id atualiza os pacotes e mantém seu progresso nos cartões cujos ids não mudaram.

Para montar um curso a partir de uma pasta de pacotes, rode o script de cursos do [repositório do site](https://github.com/mentria-ai/website):

```
node scripts/pack-course.mjs ./my-course --id signals-101 --title "Sinais e sistemas"
```

Ele valida cada pacote, ordena pelo nome do arquivo (ou por um campo `order` dentro de cada pacote) e grava `signals-101.mentria-course.json`.

## Verificar um pacote

O mesmo [repositório](https://github.com/mentria-ai/website) traz um validador:

```
node scripts/pack-check.mjs my-pack.mentria.json
```

Ele mostra a estrutura e todos os problemas que encontra, em um pacote avulso ou em um curso inteiro. As mesmas regras rodam no navegador durante a importação.

## Limites

Um pacote pode ter no máximo 25 MB em JSON. As imagens (`cover` e a `image` de cada cartão) só carregam de mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` ou de uma URI de dados; a política de segurança bloqueia imagens de qualquer outro servidor, inclusive Hugging Face, então incorpore arquivos WebP pequenos como URIs de dados. Uma `cover` em URI de dados pode ser PNG, JPEG, GIF, WebP ou AVIF e ter até 512 KB como texto; um link de capa pode ter até 4.096 caracteres. Os ids de pacote, curso, seção e cartão devem seguir `[A-Za-z0-9][A-Za-z0-9._-]{0,99}`: letras, dígitos, pontos, hifens e sublinhados, começando com letra ou dígito, com no máximo 100 caracteres.

## Compartilhar

Na página Aprender, um pacote pode ser compartilhado como arquivo, e no Comms ele pode ser enviado direto a um contato, que o importa com um toque.
