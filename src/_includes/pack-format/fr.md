## Le fichier

Enregistrez-le sous `quelquechose.mentria.json` et importez-le sur la [page Apprendre]({{ locale.pathPrefix }}/learn/), ou déposez-le dessus. Les packs restent sur l’appareil qui les a importés et ne sont pas mis en ligne.

Un pack peut aussi venir d’un lien, collé sur la page Apprendre ou ouvert sous la forme `https://mentria.ai/learn/?pack=<url>`, mais seulement si ce lien pointe vers mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` ou Hugging Face (`huggingface.co`, `*.hf.co`) en HTTPS. La politique de sécurité du contenu du site bloque tous les autres serveurs : la page Apprendre refuse donc ces liens et vous le dit, au lieu de les télécharger. Un pack conservé ailleurs voyage comme un fichier : téléchargez-le, puis importez-le depuis votre appareil.

```json
{
  "id": "attention-basics",
  "version": 1,
  "title": "L’attention en quatre cartes",
  "subtitle": "Comment un token décide de ce qu’il regarde.",
  "cover": "data:image/webp;base64,…",
  "author": { "name": "vous" },
  "language": "fr",
  "tags": ["ia"],
  "minutes": 5,
  "sections": [
    { "id": "s1", "title": "L’idée", "cards": ["c1", "c2"] },
    { "id": "s2", "title": "Testez-vous", "cards": ["c3", "c4"] }
  ],
  "cards": [
    { "id": "c1", "type": "slide", "caption": "Chaque mot peut regarder tous les autres.", "body": "Un seul geste, appelé **attention**, se cache sous presque tout ce que fait un modèle." },
    { "id": "c2", "type": "image", "image": "data:image/webp;base64,…", "caption": "Touchez les trois parties.",
      "hotspots": [ { "x": 8, "y": 20, "w": 26, "h": 22, "label": "Requête", "body": "Ce que ce token recherche." } ] },
    { "id": "c3", "type": "mcq", "question": "Que représente la **requête** ?",
      "choices": [
        { "text": "Ce que le mot actuel recherche", "correct": true, "why": "La requête est la question qu’un mot pose aux autres." },
        { "text": "La réponse finale affichée par le modèle", "why": "Cela vient bien plus tard." }
      ] },
    { "id": "c4", "type": "checkpoint", "summary": "La requête demande, la clé répond, la valeur transporte." }
  ]
}
```

## Niveau supérieur

| champ | obligatoire | remarques |
|---|---|---|
| `id` | oui | lettres, chiffres, points, tirets et tirets bas ; commence par une lettre ou un chiffre ; 100 caractères au plus. Il reste le même d’une version à l’autre. Importer de nouveau le même id remplace le pack. |
| `version` | non | entier, 1 par défaut. Augmentez-le à chaque modification. |
| `title` | oui | texte |
| `subtitle`, `cover`, `author`, `language`, `tags`, `minutes` | non | `cover` est une URI de données ou l’URL d’une image ; la section Limites indique les serveurs acceptés. `minutes` est une estimation ; s’il manque, il est calculé d’après le nombre de cartes. |
| `modes` | non | un sous-ensemble de `read`, `quiz`, `review`, `budget`. Les quatre par défaut. |
| `sections` | non | groupes ordonnés d’ids de cartes. Chaque carte doit appartenir à une seule section. Sans sections, le pack forme une seule section dans l’ordre des cartes. |
| `cards` | oui | une carte au moins, 2000 au plus |

Tout champ de texte peut être une chaîne ou une table associant des codes de langue à des chaînes, par exemple `{ "en": "Hello", "fr": "Bonjour" }`. Les langues du site sont `en`, `es`, `fr`, `ja` et `pt-BR`. Les champs de texte acceptent le Markdown.

## Cartes

Chaque carte possède un `id` (unique dans le pack) et un `type`. Toute carte peut aussi avoir `title`, `image`, `after` (les ids des cartes qui doivent venir avant) et `guess` (voir plus bas).

| type | champs | ce que fait la personne |
|---|---|---|
| `slide` | `caption`, `body`, `image` | lit |
| `image` | `image`, `caption`, `hotspots[]` de `{x, y, w, h, label, body}` en pourcentage | touche les points ; la carte compte comme faite quand tous ont été touchés |
| `mcq` | `question`, `choices[]` de `{text, correct, why}`, `multi`, `shuffle` | choisit une réponse, ou toutes les bonnes quand `multi` vaut true. `why` s’affiche après la réponse. |
| `cloze` | `text` avec des repères `{% raw %}{{trou}}{% endraw %}`, `answers[]` (une par trou ; un tableau liste les variantes acceptées), `chips[]` pour des distracteurs en plus | remplit les trous avec des jetons si `chips` est fourni, sinon au clavier |
| `order` | `prompt`, `items[]` dans le bon ordre | remet en ordre les éléments mélangés |
| `match` | `prompt`, `pairs[]` de `[gauche, droite]` | associe chaque élément de gauche à celui de droite |
| `canvas` | `html` (un document HTML autonome, 512 Ko au plus) | utilise votre contenu interactif ; voir plus bas |
| `ask` | `prompt`, `model_answer`, `rubric` | rédige une réponse. Le modèle de l’appareil la note s’il est déjà installé ; sinon, la personne compare et se note elle-même. |
| `checkpoint` | `summary` | lit un récapitulatif ; la carte affiche le score de la section |

### Deviner avant de voir

Ajoutez `guess` à n’importe quelle carte pour demander d’abord une prédiction :

```json
"guess": { "prompt": "Combien de tokens la fenêtre peut-elle contenir ?", "kind": "number", "answer": 16384, "unit": "tokens" }
```

`kind` vaut `number`, `range` (ajoutez `min`, `max` et, au besoin, `step`) ou `choice` (ajoutez `choices[]` et mettez dans `answer` l’indice de la bonne réponse). Une prédiction chiffrée à moins de 10 % près compte comme juste.

### Cartes canvas

Le HTML s’exécute dans un cadre isolé, sans accès au site ni à son stockage. Il reçoit un petit objet `window.mentria` :

```js
window.mentria.theme        // { accent, bg, fg, muted, fontMono, fontBody }
window.mentria.lang         // la langue de la page, par exemple "fr"
window.mentria.done(right)  // marque la carte comme répondue ; passez false pour une mauvaise réponse
window.mentria.next()       // passe à la carte suivante
window.mentria.notify(text) // affiche une courte ligne sous le cadre
```

Le cadre hérite de la politique de sécurité du contenu du site : les feuilles de style, scripts et polices externes ne se chargent donc pas, et un lien Google Fonts échoue sans rien dire. Les polices du site sont déjà disponibles par leur nom dans le cadre : `Inter` pour la lecture et `JetBrains Mono` pour le code et les étiquettes ; `body` part avec le fond, la couleur et la police du thème. Les images peuvent être des URI de données ou être hébergées sur cdn.mentria.ai. La page n’existe qu’en sombre et le cadre utilise `color-scheme: dark` ; dans le cadre, `prefers-color-scheme` suit le système du visiteur, pas le site, alors ne vous en servez pas. Lisez les couleurs dans `window.mentria.theme` ou écrivez directement les valeurs sombres. Gardez tout le reste dans le HTML lui-même.

## Modes

La personne choisit sa façon de jouer, et le même pack sert aux quatre modes. **Lire** montre toutes les réponses. **Quiz** note. **Révision** ne rejoue que les cartes manquées. **Aujourd’hui** mélange les révisions prévues et de nouvelles cartes, dans la limite d’un quota quotidien. Les cartes manquées reviennent après 1, 3, 7, 16 et 35 jours.

## Cours

Un programme est un cours : un fichier JSON qui contient plusieurs packs dans l’ordre. Importez-le une fois et la bibliothèque regroupe les packs sous le nom du cours ; la page d’accueil propose le premier pack non terminé, puis le suivant : l’ordre dans lequel vous les avez écrits est celui dans lequel on les apprend.

```json
{
  "kind": "course",
  "id": "signals-101",
  "version": 1,
  "title": "Signaux et systèmes",
  "subtitle": "Douze semaines, un pack par cours.",
  "cover": "data:image/webp;base64,…",
  "packs": [
    { "id": "signals-101-w01", "title": "Semaine 1 : qu’est-ce qu’un signal", "cards": [ ... ] },
    { "id": "signals-101-w02", "title": "Semaine 2 : l’échantillonnage", "cards": [ ... ] },
    "https://huggingface.co/datasets/you/signals-101/resolve/main/signals-101-w03.mentria.json"
  ]
}
```

Chaque entrée de `packs` est un pack complet ou un lien HTTPS vers un pack, sur l’un des serveurs indiqués dans Le fichier. Un cours qui pointe ailleurs est refusé à l’import : placez alors ces packs dans le cours lui-même. Un cours peut contenir jusqu’à 200 packs. Réimporter un cours avec le même id met ses packs à jour et conserve votre progression sur les cartes dont l’id n’a pas changé.

Pour assembler un cours à partir d’un dossier de packs, lancez le script de cours du [dépôt du site](https://github.com/mentria-ai/website) :

```
node scripts/pack-course.mjs ./my-course --id signals-101 --title "Signaux et systèmes"
```

Il valide chaque pack, les classe par nom de fichier (ou selon un champ `order` dans chaque pack) et écrit `signals-101.mentria-course.json`.

## Vérifier un pack

Le même [dépôt](https://github.com/mentria-ai/website) fournit un validateur :

```
node scripts/pack-check.mjs my-pack.mentria.json
```

Il affiche le plan et tous les problèmes trouvés, pour un pack seul comme pour un cours entier. Les mêmes règles s’appliquent dans le navigateur au moment de l’import.

## Limites

Un pack peut peser 25 Mo au plus en JSON. Les images (`cover` et l’`image` des cartes) ne se chargent que depuis mentria.ai, `cdn.mentria.ai`, `mentria-ai.github.io` ou une URI de données ; la politique de sécurité bloque les images de tous les autres serveurs, Hugging Face compris, alors intégrez de petits fichiers WebP sous forme d’URI de données. Une URI de données peut être en PNG, JPEG, GIF, WebP ou AVIF, et celle de `cover` peut faire 512 Ko de texte au plus ; un lien d’image peut compter 4 096 caractères au plus. Les ids de pack, de cours, de section et de carte doivent respecter `[A-Za-z0-9][A-Za-z0-9._-]{0,99}` : lettres, chiffres, points, tirets et tirets bas, en commençant par une lettre ou un chiffre, 100 caractères au plus.

## Partager

Depuis la page Apprendre, un pack se partage comme un fichier ; dans Comms, il s’envoie directement à un contact, qui l’importe d’un seul geste.
