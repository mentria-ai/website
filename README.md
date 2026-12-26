<p align="center">
  <a href="https://mentria.ai">
    <img alt="Mentria — browser-native AI tools that run on your device" src=".github/readme/hero.svg" width="100%">
  </a>
</p>

<p align="center">
  🌐 <a href="https://mentria.ai">mentria.ai</a> &nbsp;·&nbsp;
  🧰 <a href="https://mentria.ai/tools/">Tools</a> &nbsp;·&nbsp;
  📚 <a href="https://mentria.ai/learn/">Learn</a> &nbsp;·&nbsp;
  📊 <a href="benchmarks/">Benchmarks</a>
</p>

<p align="center">
  <b>A from-scratch WebGPU inference engine, and the tools built on it, running entirely in your browser.</b><br>
  <sub>Ternary 2B · 4B · 9B and a natively 1-bit 27B, Bonsai models by PrismML. No server, no API key, no account. Your data stays private.</sub>
</p>

<p align="center">
  <a href="https://github.com/mentria-ai/website/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/mentria-ai/website?style=flat&logo=github&label=star%20the%20repo"></a>
  &nbsp;
  <a href="https://github.com/sponsors/mentria-ai"><img alt="Sponsor" src="https://img.shields.io/badge/sponsor-%E2%99%A5-6ef3c5?style=flat&logo=githubsponsors&logoColor=white"></a>
  &nbsp;
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-8a90a2?style=flat"></a>
</p>

<p align="center">
  <a href="https://mentria.ai/tools/ai-chat/">
    <img alt="AI Chat answering in the browser, with the activity strip showing tokens per second, ms per word, effective bandwidth and context used" src=".github/readme/demo.svg" width="100%">
  </a>
</p>

## What this is

- **One engine, every tool.** The same runtime powers chat with vision, image annotation, search summaries, a console agent, a quote generator and more. A model downloads once and every tool reuses it.
- **Nothing to trust but your browser.** Static site, no third-party scripts, no telemetry, works offline as a PWA in five languages.

## The engine

Written from scratch against raw WebGPU, in WGSL. The code that ships is vendored in `src/assets/mentria/dist/`; every kernel change ships only when its output is byte-identical to the build before it.

```mermaid
flowchart LR
  P[prompt] --> T[tokenizer]
  T --> F["prefill<br/>512-token chunks, progress events"]
  F --> K[(KV cache<br/>+ DeltaNet state)]
  K --> D["decode<br/>1-bit table-driven kernels"]
  D --> S[token stream]
  S --> A["activity strip<br/>tok/s · ms/word · GB/s · ctx"]
  C[(prefix checkpoints<br/>OPFS)] <--> K
  L[LoRA adapter<br/>2–8 MB] -. fused at the matmul .-> D
```

- **1-bit decode.** Four 1-bit weights have sixteen possible partial sums, so the kernel computes them once into on-chip scratch and each row reads its answer from that table. With a bank-conflict skew it runs the 27B at 32 tokens/s on a 6 GB laptop card; the raw runs are in [benchmarks](benchmarks/).
- **Hybrid attention.** Gated DeltaNet recurrent layers alongside grouped-query attention with partial RoPE; only the 16 attention layers keep a cache, at 128 KiB per token.
- **Memory that fits the card.** One snapshot slot, pool trimming and a write-buffer upload path keep the 27B under a 6 GB budget with a 3,072-token window; Apple GPUs get 16,384 with a half-precision cache and a split-cache attention kernel that keeps decode at 26 tokens/s with the window full.
- **Prefix checkpoints.** Long conversations are checkpointed to the origin's private file system, so a side question, a router ask or a page reload restores the processed prefix in under half a second instead of re-reading everything.
- **Hot-swap LoRA.** Adapters of a few megabytes are fused at the matmul and switch in under a second.
- **A vision tower** on WebGPU for image input, and an **activity strip** on every AI page showing the honest numbers for each slow phase: download, upload to GPU, prompt reading, answering.

| Device | Model | Decode | Context |
|---|---|---|---|
| RTX 3060 Laptop, 6 GB, Windows, Chrome | 27B, 1-bit | 25–30 tok/s | 3,072 |
| M4 Pro, 24 GB, macOS, Chrome | 27B, 1-bit | ~30 tok/s | 16,384 |
| M4 Pro, macOS, Chrome | 9B, ternary | 57–58 tok/s | 2,048 |
| M4 Pro, macOS, Chrome | 4B, ternary | 88 tok/s | 2,048 |
| M4 Pro, macOS, Chrome | 2B, ternary | 149 tok/s | 2,048 |
| iPhone, Safari | 2B, ternary | ~24 tok/s | 2,048 |
| Android, Mali-G57, Chrome | 2B, ternary | ~3 tok/s | 2,048 |

> [!NOTE]
> Chrome and Edge on Windows and macOS are the tested paths. Chrome on Android runs the 2B, and the 4B on phones with enough memory. Safari on iPhone and iPad runs the 2B only, at about 24 tokens/s. Firefox works slowly on the small tiers only, because it charges about ten times more per submitted command buffer. The 9B and 27B are offered only on computers whose GPU qualifies. The ternary rows come from the model cards: decode after a 512-token prompt on the Mac, and at a short context on the phones.

## Tools

Built-in tools and games that run in your browser; most work offline.

| | |
|---|---|
| **🧠 AI** | [AI Chat](https://mentria.ai/tools/ai-chat/) (text, vision, web search) · [Console](https://mentria.ai/tools/console/) (the 27B operating the site's tools for you) · [Annotate Image](https://mentria.ai/tools/annotate-image/) · [Model Mirror](https://mentria.ai/tools/model-mirror/) · [Motivational Quote](https://mentria.ai/tools/quote/) · [Search](https://mentria.ai/tools/search/) |
| **🎮 Games** | [Daily Puzzles](https://mentria.ai/daily/) · [Chess](https://mentria.ai/tools/chess/) · [Checkers](https://mentria.ai/tools/checkers/) · [Reversi](https://mentria.ai/tools/reversi/) · [Four in a Row](https://mentria.ai/tools/four-in-a-row/) · [Backgammon](https://mentria.ai/tools/backgammon/) · [Dominoes](https://mentria.ai/tools/dominoes/) · [Ludo](https://mentria.ai/tools/ludo/) · [Mahjong Solitaire](https://mentria.ai/tools/mahjong/) · [Solitaire](https://mentria.ai/tools/solitaire/) · [Spider Solitaire](https://mentria.ai/tools/spider-solitaire/) · [FreeCell](https://mentria.ai/tools/freecell/) · [Sudoku](https://mentria.ai/tools/sudoku/) · [Minesweeper](https://mentria.ai/tools/minesweeper/) · [Pivotfall](https://mentria.ai/tools/pivotfall/) · [Ringbreak](https://mentria.ai/tools/ringbreak/) · [Windthread](https://mentria.ai/tools/windthread/) · [PHOSPHOR](https://mentria.ai/tools/phosphor/) |
| **🔧 Utilities** | [Markdown → PDF](https://mentria.ai/tools/markdown-pdf/) · [QR & Barcode](https://mentria.ai/tools/qr-scanner/) · [2FA Authenticator](https://mentria.ai/tools/totp/) · [EXIF Inspector](https://mentria.ai/tools/exif/) · [Quick Notes](https://mentria.ai/tools/quick-notes/) · [Fancy Text](https://mentria.ai/tools/fancy-text/) · [Invoice](https://mentria.ai/tools/invoice/) · [Countdown](https://mentria.ai/tools/countdown-timer/) · [Files](https://mentria.ai/tools/files/) · [Base64](https://mentria.ai/tools/base64-codec/) · [Color Picker](https://mentria.ai/tools/color-picker/) · [Name Picker Wheel](https://mentria.ai/tools/decision-wheel/) · [Coin Flip](https://mentria.ai/tools/coin-flip/) · [Infinite Radio](https://mentria.ai/tools/radio/) |
| **📱 Sensors** | [Bubble Level](https://mentria.ai/tools/bubble-level/) · [Decibel Meter](https://mentria.ai/tools/decibel-meter/) · [Hearing Age Test](https://mentria.ai/tools/hearing-test/) · [Compass](https://mentria.ai/tools/compass/) · [GPS Speedometer](https://mentria.ai/tools/speedometer/) · [Ruler](https://mentria.ai/tools/ruler/) · [Step Counter](https://mentria.ai/tools/step-counter/) · [Controller Test](https://mentria.ai/tools/controller-test/) · [Mic Test](https://mentria.ai/tools/mic-test/) |
| **🔗 Together** | [Comms](https://mentria.ai/comms/) (end-to-end encrypted P2P rooms, files, markdown) · [Extensions](https://mentria.ai/tools/extensions/) (run your own single-file tools) |

## Run it locally

```bash
npm install
npm run start   # dev server with hot reload → http://localhost:8080
npm run build   # production build → ./build
```

[Eleventy 3](https://www.11ty.dev/) + Nunjucks, vanilla JS, one runtime dependency. Pushes to `main` deploy to GitHub Pages. The model weights come from a CDN on first use and stay in the browser's cache.

<details>
<summary><b>Repo layout</b></summary>

- `src/_data/` — site data, the tool catalog, i18n (en · es · pt-BR · fr · ja)
- `src/_includes/` — Nunjucks layouts
- `src/tools/` — each tool is one self-contained `.njk` file
- `src/feed/` — posts
- `src/assets/mentria/dist/` — the vendored WebGPU engine, with `THIRD_PARTY_LICENSES.md`
- `src/assets/js/mentria-tiers.js` — the model ladder and per-GPU policy; `mentria-model.js` — the shared loader and first-run device check; `mentria-activity.js` — the activity strip
- `benchmarks/` — raw exports from the public bench page
</details>

<details>
<summary><b>Model ladder</b></summary>

The site shares one ladder: 2B · 4B · 9B · 27B. The three small tiers are Ternary Bonsai 2 by PrismML, built on Qwen3.5 (Apache-2.0): every weight is −1, 0 or +1, about 2 bits with one scale per group of 128, repacked for this engine and published with their evaluations at [Ternary-Bonsai-2-2B-mentria](https://huggingface.co/mentriaai/Ternary-Bonsai-2-2B-mentria), [4B](https://huggingface.co/mentriaai/Ternary-Bonsai-2-4B-mentria) and [9B](https://huggingface.co/mentriaai/Ternary-Bonsai-2-9B-mentria). The 27B is Bonsai-27B, also by PrismML, natively 1-bit, repacked for this engine and published with its evaluation at [huggingface.co/mentriaai/Bonsai-27B-mentria](https://huggingface.co/mentriaai/Bonsai-27B-mentria). On the first visit a device check loads the best model the hardware qualifies for and runs a real generation to prove the route works, dropping a tier if it does not, then remembers the verdict. Bigger models are an explicit one-time choice, never a surprise download, and the check can be sent to the background or stopped at any point.
</details>

## Who builds this

Mentria is built by one developer who would rather stay anonymous: no investors, no team and no face on it. The aim is technology that keeps your data private, stays open for anyone to read, and reaches as close to the cutting edge as a browser allows: an engine written from scratch that runs some of the best open AI models on your own device, with every tool built around it. Your notes, files and questions, and the AI that answers them, should belong to you.

If Mentria is useful to you, a ⭐ [star](https://github.com/mentria-ai/website/stargazers) helps other people find it, and [sponsoring](https://github.com/sponsors/mentria-ai) helps keep it going.

## License

MIT — see [LICENSE](LICENSE).
