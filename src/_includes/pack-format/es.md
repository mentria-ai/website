## El archivo

Guárdalo como `algo.mentria.json` e impórtalo en la [página Aprender]({{ locale.pathPrefix }}/learn/), o suéltalo ahí. Los paquetes se quedan en el dispositivo que los importó y no se suben a ningún sitio.

Un paquete también puede venir de un enlace, pegado en la página Aprender o abierto como `https://mentria.ai/learn/?pack=<url>`, pero solo si el enlace apunta a mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` o Hugging Face (`huggingface.co`, `*.hf.co`) por HTTPS. La política de seguridad de contenido del sitio bloquea cualquier otro servidor, así que la página Aprender rechaza esos enlaces y te lo dice en lugar de descargarlos. Un paquete guardado en otro lugar viaja como archivo: descárgalo y luego impórtalo desde tu dispositivo.

```json
{
  "id": "attention-basics",
  "version": 1,
  "title": "La atención en cuatro tarjetas",
  "subtitle": "Cómo decide un token a qué mirar.",
  "cover": "data:image/webp;base64,…",
  "author": { "name": "tú" },
  "language": "es",
  "tags": ["ia"],
  "minutes": 5,
  "sections": [
    { "id": "s1", "title": "La idea", "cards": ["c1", "c2"] },
    { "id": "s2", "title": "Compruébalo", "cards": ["c3", "c4"] }
  ],
  "cards": [
    { "id": "c1", "type": "slide", "caption": "Cada palabra puede mirar a todas las demás.", "body": "Un solo movimiento, llamado **atención**, está debajo de casi todo lo que hace un modelo." },
    { "id": "c2", "type": "image", "image": "data:image/webp;base64,…", "caption": "Toca las tres partes.",
      "hotspots": [ { "x": 8, "y": 20, "w": 26, "h": 22, "label": "Consulta", "body": "Lo que este token está buscando." } ] },
    { "id": "c3", "type": "mcq", "question": "¿Qué representa la **consulta**?",
      "choices": [
        { "text": "Lo que busca la palabra actual", "correct": true, "why": "La consulta es la pregunta que una palabra les hace a las demás." },
        { "text": "La respuesta final que imprime el modelo", "why": "Eso llega mucho después." }
      ] },
    { "id": "c4", "type": "checkpoint", "summary": "La consulta pregunta, la clave responde, el valor transporta." }
  ]
}
```

## Nivel superior

| campo | obligatorio | notas |
|---|---|---|
| `id` | sí | letras, dígitos, puntos, guiones y guiones bajos; empieza por letra o dígito; hasta 100 caracteres. Se mantiene entre versiones. Importar otra vez el mismo id reemplaza el paquete. |
| `version` | no | entero, 1 por defecto. Súbelo cuando edites. |
| `title` | sí | texto |
| `subtitle`, `cover`, `author`, `language`, `tags`, `minutes` | no | `cover` es una URI de datos o la URL de una imagen; en Límites están los servidores que cargan. `minutes` es una estimación; si falta, se calcula a partir del número de tarjetas. |
| `modes` | no | un subconjunto de `read`, `quiz`, `review`, `budget`. Por defecto, los cuatro. |
| `sections` | no | grupos ordenados de ids de tarjetas. Cada tarjeta debe estar en una sola sección. Sin secciones, el paquete es una única sección en el orden de las tarjetas. |
| `cards` | sí | una tarjeta como mínimo, 2000 como máximo |

Cualquier campo de texto puede ser una cadena o un mapa de códigos de idioma a cadenas, por ejemplo `{ "en": "Hello", "es": "Hola" }`. Los idiomas del sitio son `en`, `es`, `fr`, `ja` y `pt-BR`. Los campos de texto aceptan Markdown.

## Tarjetas

Cada tarjeta tiene `id` (único dentro del paquete) y `type`. Cualquier tarjeta puede llevar además `title`, `image`, `after` (ids de las tarjetas que deben ir antes) y `guess` (ver más abajo).

| tipo | campos | qué hace quien aprende |
|---|---|---|
| `slide` | `caption`, `body`, `image` | lee |
| `image` | `image`, `caption`, `hotspots[]` de `{x, y, w, h, label, body}` en porcentaje | toca los puntos; al tocarlos todos, la tarjeta cuenta como hecha |
| `mcq` | `question`, `choices[]` de `{text, correct, why}`, `multi`, `shuffle` | elige una, o todas las correctas cuando `multi` es true. `why` aparece después de responder. |
| `cloze` | `text` con marcadores `{% raw %}{{hueco}}{% endraw %}`, `answers[]` (una por hueco; un array enumera las alternativas aceptadas), `chips[]` con distractores | rellena los huecos con fichas si hay `chips`; si no, escribiendo |
| `order` | `prompt`, `items[]` en el orden correcto | vuelve a poner en orden los elementos mezclados |
| `match` | `prompt`, `pairs[]` de `[izquierda, derecha]` | empareja cada elemento de la izquierda con el suyo de la derecha |
| `canvas` | `html` (un documento HTML autónomo, hasta 512 KB) | usa tu interactivo; ver más abajo |
| `ask` | `prompt`, `model_answer`, `rubric` | escribe una respuesta. El modelo del dispositivo la evalúa si ya hay uno configurado; si no, quien aprende la compara y se evalúa. |
| `checkpoint` | `summary` | lee un resumen; la tarjeta muestra la puntuación de la sección |

### Adivinar antes de ver

Añade `guess` a cualquier tarjeta para pedir primero una predicción:

```json
"guess": { "prompt": "¿Cuántos tokens caben en la ventana?", "kind": "number", "answer": 16384, "unit": "tokens" }
```

`kind` puede ser `number`, `range` (añade `min`, `max` y, si quieres, `step`) o `choice` (añade `choices[]` y pon en `answer` el índice de la correcta). Las predicciones numéricas con un margen del 10 % cuentan como acertadas.

### Tarjetas canvas

El HTML se ejecuta en un marco aislado, sin acceso al sitio ni a su almacenamiento. Recibe un pequeño objeto `window.mentria`:

```js
window.mentria.theme        // { accent, bg, fg, muted, fontMono, fontBody }
window.mentria.lang         // el idioma de la página, p. ej. "es"
window.mentria.done(right)  // marca la tarjeta como respondida; pasa false si la respuesta es incorrecta
window.mentria.next()       // pasa a la tarjeta siguiente
window.mentria.notify(text) // muestra una línea corta debajo del marco
```

El marco hereda la política de seguridad de contenido del sitio, así que las hojas de estilo, los scripts y las fuentes externas no se cargan; un enlace a Google Fonts falla sin avisar. Las fuentes del sitio ya están disponibles por su nombre dentro del marco: `Inter` para leer y `JetBrains Mono` para código y etiquetas, y `body` empieza con el fondo, el color y la fuente del tema. Las imágenes pueden ser URI de datos o estar alojadas en cdn.mentria.ai. La página solo tiene tema oscuro y el marco usa `color-scheme: dark`; dentro del marco, `prefers-color-scheme` sigue el sistema operativo del visitante, no el sitio, así que no te bases en él. Lee los colores de `window.mentria.theme` o escribe directamente los valores oscuros. Todo lo demás, dentro del propio HTML.

## Modos

Quien aprende elige cómo jugar, y el mismo paquete sirve para los cuatro modos. **Leer** muestra todas las respuestas. **Quiz** puntúa. **Repaso** repite solo las tarjetas falladas. **Hoy** mezcla repasos pendientes con tarjetas nuevas, hasta un límite diario. Las tarjetas falladas vuelven a los 1, 3, 7, 16 y 35 días.

## Cursos

Un temario es un curso: un archivo JSON que lleva varios paquetes en orden. Impórtalo una vez y la biblioteca agrupa los paquetes bajo el nombre del curso; la página de inicio te da el primer paquete sin terminar y luego el siguiente, así que el orden en que los escribiste es el orden en que se aprende.

```json
{
  "kind": "course",
  "id": "signals-101",
  "version": 1,
  "title": "Señales y sistemas",
  "subtitle": "Doce semanas, un paquete por clase.",
  "cover": "data:image/webp;base64,…",
  "packs": [
    { "id": "signals-101-w01", "title": "Semana 1: qué es una señal", "cards": [ ... ] },
    { "id": "signals-101-w02", "title": "Semana 2: muestreo", "cards": [ ... ] },
    "https://huggingface.co/datasets/you/signals-101/resolve/main/signals-101-w03.mentria.json"
  ]
}
```

Cada entrada de `packs` es un paquete completo o un enlace HTTPS a uno en los servidores indicados en El archivo. Un curso que enlace a otro sitio se rechaza al importarlo, así que pon esos paquetes dentro del propio curso. Un curso puede tener hasta 200 paquetes. Volver a importar un curso con el mismo id actualiza sus paquetes y conserva tu progreso en las tarjetas cuyos ids no han cambiado.

Para montar un curso a partir de una carpeta de paquetes, ejecuta el script de cursos del [repositorio del sitio](https://github.com/mentria-ai/website):

```
node scripts/pack-course.mjs ./my-course --id signals-101 --title "Señales y sistemas"
```

Valida cada paquete, los ordena por nombre de archivo (o por un campo `order` dentro de cada paquete) y escribe `signals-101.mentria-course.json`.

## Comprobar un paquete

El mismo [repositorio](https://github.com/mentria-ai/website) incluye un validador:

```
node scripts/pack-check.mjs my-pack.mentria.json
```

Muestra el esquema y todos los problemas que encuentra, tanto en un paquete suelto como en un curso entero. Las mismas reglas se aplican en el navegador al importar.

## Límites

Un paquete puede ocupar como máximo 25 MB en JSON. Las imágenes (`cover` y la `image` de cada tarjeta) solo cargan desde mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` o una URI de datos; la política de seguridad bloquea las imágenes de cualquier otro servidor, incluido Hugging Face, así que incrusta archivos WebP pequeños como URI de datos. Una `cover` en URI de datos puede ser PNG, JPEG, GIF, WebP o AVIF y ocupar hasta 512 KB como texto; un enlace de portada puede tener hasta 4096 caracteres. Los ids de paquete, curso, sección y tarjeta deben cumplir `[A-Za-z0-9][A-Za-z0-9._-]{0,99}`: letras, dígitos, puntos, guiones y guiones bajos, empezando por letra o dígito, con 100 caracteres como máximo.

## Compartir

Desde la página Aprender puedes compartir un paquete como archivo, y en Comms puedes enviarlo directamente a un contacto, que lo importa con un toque.
