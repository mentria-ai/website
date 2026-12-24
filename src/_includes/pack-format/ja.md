## ファイル

`something.mentria.json` のような名前で保存し、[学ぶページ]({{ locale.pathPrefix }}/learn/)で取り込むか、ページにドロップします。パックは取り込んだデバイスに残り、どこにもアップロードされません。

パックはリンクからも取り込めます。学ぶページに貼り付けるか、`https://mentria.ai/learn/?pack=<url>` の形で開きます。ただし、リンク先が mentria.ai、`cdn.mentria.ai`、`mentria-ai.github.io`、または Hugging Face（`huggingface.co`、`*.hf.co`）で、HTTPS の場合に限ります。サイトのコンテンツセキュリティポリシーがそれ以外のホストをすべてブロックするため、学ぶページはそうしたリンクを読み込まず、その旨を表示します。ほかの場所にあるパックはファイルとして受け渡しします。ダウンロードしてから、デバイスから取り込んでください。

```json
{
  "id": "attention-basics",
  "version": 1,
  "title": "4枚のカードでわかるアテンション",
  "subtitle": "トークンはどこを見るかをどう決めるのか。",
  "cover": "data:image/webp;base64,…",
  "author": { "name": "あなた" },
  "language": "ja",
  "tags": ["ai"],
  "minutes": 5,
  "sections": [
    { "id": "s1", "title": "考え方", "cards": ["c1", "c2"] },
    { "id": "s2", "title": "確認しよう", "cards": ["c3", "c4"] }
  ],
  "cards": [
    { "id": "c1", "type": "slide", "caption": "どの単語も、ほかのすべての単語を見ることができます。", "body": "**アテンション**というたった一つの動きが、モデルのすることのほとんどを支えています。" },
    { "id": "c2", "type": "image", "image": "data:image/webp;base64,…", "caption": "3つの部分をタップしてください。",
      "hotspots": [ { "x": 8, "y": 20, "w": 26, "h": 22, "label": "クエリ", "body": "このトークンが探しているもの。" } ] },
    { "id": "c3", "type": "mcq", "question": "**クエリ**は何を表しますか？",
      "choices": [
        { "text": "今の単語が探しているもの", "correct": true, "why": "クエリは、ある単語がほかの単語に投げかける質問です。" },
        { "text": "モデルが出力する最終的な答え", "why": "それが出てくるのはずっと後です。" }
      ] },
    { "id": "c4", "type": "checkpoint", "summary": "クエリが尋ね、キーが答え、バリューが運びます。" }
  ]
}
```

## トップレベル

| フィールド | 必須 | 説明 |
|---|---|---|
| `id` | はい | 英数字、ドット、ハイフン、アンダースコア。先頭は英字か数字で、100文字まで。バージョンが変わっても同じにします。同じ id をもう一度取り込むと、パックが置き換わります。 |
| `version` | いいえ | 整数。既定値は 1。編集したら上げてください。 |
| `title` | はい | テキスト |
| `subtitle`、`cover`、`author`、`language`、`tags`、`minutes` | いいえ | `cover` はデータ URI か画像の URL です。読み込めるホストは「制限」を見てください。`minutes` は目安で、省略するとカードの枚数から計算されます。 |
| `modes` | いいえ | `read`、`quiz`、`review`、`budget` のうち使うもの。既定では4つすべて。 |
| `sections` | いいえ | カード id を順番に並べたグループ。どのカードも、ちょうど1つのセクションに入れます。セクションがなければ、パック全体がカード順の1つのセクションになります。 |
| `cards` | はい | 1枚以上、2000枚まで |

テキストのフィールドには、文字列か、言語コードと文字列の対応表を書けます。例: `{ "en": "Hello", "ja": "こんにちは" }`。サイトの言語は `en`、`es`、`fr`、`ja`、`pt-BR` です。テキストのフィールドでは Markdown が使えます。

## カード

どのカードにも `id`（パック内で一意）と `type` があります。さらに `title`、`image`、`after`（先に出すカードの id）、`guess`（後述）も付けられます。

| 種類 | フィールド | 学ぶ人がすること |
|---|---|---|
| `slide` | `caption`、`body`、`image` | 読む |
| `image` | `image`、`caption`、`hotspots[]`（`{x, y, w, h, label, body}`、単位はパーセント） | ポイントをタップする。すべてタップすると完了になります |
| `mcq` | `question`、`choices[]`（`{text, correct, why}`）、`multi`、`shuffle` | 1つ選ぶ。`multi` が true なら正解をすべて選ぶ。`why` は答えたあとに表示されます。 |
| `cloze` | `{% raw %}{{空欄}}{% endraw %}` の印を入れた `text`、`answers[]`（空欄ごとに1つ。配列にすると、別の正解も認めます）、`chips[]`（まぎらわしい選択肢） | `chips` があればチップで、なければ入力して空欄を埋める |
| `order` | `prompt`、`items[]`（正しい順番で） | 混ざった項目を正しい順に並べ直す |
| `match` | `prompt`、`pairs[]`（`[左, 右]`） | 左の項目を対応する右の項目と組み合わせる |
| `canvas` | `html`（1つで完結する HTML ドキュメント、512 KB まで） | あなたのインタラクティブを操作する（後述） |
| `ask` | `prompt`、`model_answer`、`rubric` | 答えを書く。デバイス上のモデルが準備済みならモデルが採点し、なければ自分で見比べて採点します。 |
| `checkpoint` | `summary` | まとめを読む。カードにそのセクションの得点が表示されます |

### 見る前に予想する

どのカードでも、`guess` を加えると先に予想を尋ねられます。

```json
"guess": { "prompt": "ウィンドウには何トークン入る？", "kind": "number", "answer": 16384, "unit": "トークン" }
```

`kind` は `number`、`range`（`min`、`max`、必要なら `step` を加える）、`choice`（`choices[]` を加え、`answer` に正解の番号を書く）のいずれかです。数値の予想は、誤差10%以内なら正解になります。

### canvas カード

HTML は、サイトにもそのストレージにもアクセスできない、隔離されたフレームの中で動きます。フレームには小さな `window.mentria` オブジェクトが渡されます。

```js
window.mentria.theme        // { accent, bg, fg, muted, fontMono, fontBody }
window.mentria.lang         // ページの言語。例: "ja"
window.mentria.done(right)  // カードを解答済みにする。不正解なら false を渡す
window.mentria.next()       // 次のカードへ進む
window.mentria.notify(text) // フレームの下に短い一行を表示する
```

フレームはサイトのコンテンツセキュリティポリシーを引き継ぐので、外部のスタイルシート、スクリプト、フォントは読み込まれません。Google Fonts へのリンクも、何も表示せずに失敗します。サイトのフォントは、フレームの中でも名前で使えます。本文用は `Inter`、コードとラベル用は `JetBrains Mono` です。`body` には最初からテーマの背景、文字色、フォントが設定されています。画像はデータ URI か、cdn.mentria.ai に置いたものが使えます。ページはダークのみで、フレームには `color-scheme: dark` が設定されています。フレームの中の `prefers-color-scheme` はサイトではなく訪問者の OS に従うので、これで分岐しないでください。色は `window.mentria.theme` から読むか、暗い色の値を直接書きます。そのほかはすべて HTML の中に入れてください。

## モード

遊び方は学ぶ人が選び、同じパックが4つのモードすべてに使えます。**読む**はすべての答えを見せます。**クイズ**は採点します。**復習**は間違えたカードだけをもう一度出します。**今日**は、復習の時期が来たカードと新しいカードを、1日の上限まで混ぜて出します。間違えたカードは1、3、7、16、35日後に戻ってきます。

## コース

授業の計画はコースになります。複数のパックを順番に収めた1つの JSON ファイルです。一度取り込めば、ライブラリではコース名の下にパックがまとまって表示されます。ホームには、まだ終えていない最初のパック、次にその次のパックが出るので、書いた順番がそのまま学ぶ順番になります。

```json
{
  "kind": "course",
  "id": "signals-101",
  "version": 1,
  "title": "信号とシステム",
  "subtitle": "12週間、講義1回につき1パック。",
  "cover": "data:image/webp;base64,…",
  "packs": [
    { "id": "signals-101-w01", "title": "第1週: 信号とは何か", "cards": [ ... ] },
    { "id": "signals-101-w02", "title": "第2週: サンプリング", "cards": [ ... ] },
    "https://huggingface.co/datasets/you/signals-101/resolve/main/signals-101-w03.mentria.json"
  ]
}
```

`packs` の各項目は、完全なパックか、「ファイル」で挙げたホストにあるパックへの HTTPS リンクです。ほかの場所へのリンクがあるコースは取り込めないので、そのパックはコースの中に直接入れてください。1つのコースには200パックまで入ります。同じ id のコースをもう一度取り込むと、中のパックが更新され、id の変わらないカードの進み具合はそのまま残ります。

パックのファイルをまとめたフォルダーからコースを作るには、[サイトのリポジトリ](https://github.com/mentria-ai/website)にあるコース用スクリプトを実行します。

```
node scripts/pack-course.mjs ./my-course --id signals-101 --title "信号とシステム"
```

すべてのパックを検証し、ファイル名の順（または各パックの `order` フィールドの順）に並べて、`signals-101.mentria-course.json` を書き出します。

## パックを確かめる

同じ[リポジトリ](https://github.com/mentria-ai/website)に検証ツールが入っています。

```
node scripts/pack-check.mjs my-pack.mentria.json
```

パック1つでもコース全体でも、構成と見つかった問題をすべて表示します。取り込むときには、ブラウザでも同じ規則で確認されます。

## 制限

パックは JSON で25 MB までです。画像（`cover` とカードの `image`）は、mentria.ai、`cdn.mentria.ai`、`mentria-ai.github.io`、データ URI からだけ読み込まれます。Hugging Face を含むほかのホストの画像はセキュリティポリシーがブロックするので、小さな WebP ファイルをデータ URI として埋め込んでください。データ URI の `cover` は PNG、JPEG、GIF、WebP、AVIF のいずれかで、テキストとして512 KB まで。表紙のリンクは4,096文字までです。パック、コース、セクション、カードの id は `[A-Za-z0-9][A-Za-z0-9._-]{0,99}` に合う必要があります。つまり、英数字、ドット、ハイフン、アンダースコアで、先頭は英字か数字、100文字までです。

## 共有

学ぶページからはパックをファイルとして共有でき、Comms では連絡先に直接送れます。受け取った人は、ワンタップで取り込めます。
