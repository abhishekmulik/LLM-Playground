# LLM Playground

Send one prompt to several LLMs at once and compare their responses, token usage, estimated cost and latency side by side. Every run is saved locally, so you can reopen past prompts and track how the models compare over time.

## Features

- **Multi-model runs.** Pick any combination of models and generate responses in parallel.
- **Per-model metrics.** Input and output tokens, estimated cost and latency for every response.
- **Run history.** Every run is saved to a local JSON file. Pick a past prompt from **View previous records** to reload its settings and responses.
- **History charts.** Line charts of estimated cost, latency and output tokens across your last 30 runs, one line per model, with a table view.
- **Settings.** Temperature (0–2) and max output tokens.

Supported out of the box:

| Model | Provider | API key variable |
|---|---|---|
| `gpt-4.1-mini` | OpenAI | `OPENAI_API_KEY` |
| `claude-haiku-5-5` | Anthropic | `ANTHROPIC_API_KEY` |
| `gemini-3.8-flash` | Google | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `nvidia/nemotron-3.5-lightning-30b-a3b` | NVIDIA | `NVIDIA` |

## Prerequisites

- **Node.js 20.9 or later** (required by Next.js 16)
- **npm**
- **An API key for each provider you want to use.** You don't need all four. A model without a key shows an error on its own response card, and the others still work.

## Setup

1. **Clone the repository and install dependencies.**

   ```bash
   git clone https://github.com/abhishekmulik/LLM-Playground.git
   cd LLM-Playground
   npm install
   ```

2. **Add your API keys.** Copy the example file and fill in the keys you have.

   ```bash
   cp .env.example .env
   ```

   | Variable | Where to get it |
   |---|---|
   | `OPENAI_API_KEY` | OpenAI platform dashboard → API keys |
   | `ANTHROPIC_API_KEY` | Claude Console → API keys |
   | `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio → API keys |
   | `NVIDIA` | NVIDIA API catalog (build.nvidia.com) → API key |

   `.env` is gitignored. Never commit it.

3. **Start the development server.**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

> Every **Generate response** click calls each selected model's paid API. Use short prompts and a low max-tokens value while testing.

## Usage

1. Enter a prompt.
2. Select one or more model chips.
3. Adjust temperature and max tokens if needed.
4. Click **Generate response**, or press Cmd/Ctrl + Enter.

Each model's response appears in its own card with token counts, estimated cost and latency. The run is saved and added to the charts and the **View previous records** dropdown.

## Data storage

Runs are stored in `data/records.json`, which is created on the first run. It works as a small local database:

- Writes are queued, so parallel model calls can't overwrite each other.
- Each save writes a temporary file and then renames it, so a crash can't leave a half-written file.
- The `data/` folder is gitignored because it holds your prompts and responses.

This is designed for local use. Serverless hosts such as Vercel have a read-only or temporary file system, so deploying there would need a real database.

### API

| Endpoint | Description |
|---|---|
| `POST /api/chat` | Calls one model and saves the result. Body: `{ prompt, modelId, temperature, maxToken, runId? }`. Send the same `runId` for every model in one run to group them. |
| `GET /api/records` | All runs, newest first, grouped by `runId`. |
| `GET /api/records?runId=<id>` | Every model result for one run. |

## Project structure

```
src/
  app/
    page.tsx              Playground UI (form, history dropdown, response cards)
    run-charts.tsx        History line charts and table view
    globals.css           Global styles and chart colour tokens
    api/chat/route.ts     Calls the selected provider, computes cost and latency, saves the run
    api/records/route.ts  Reads saved runs
  lib/
    models.ts             Model list: IDs, providers, prices, temperature support
    db.ts                 JSON-file storage (data/records.json)
```

## Adding a model

1. Add an entry to `MODELS` in `src/lib/models.ts` with its `id`, `provider`, `label`, prices per million tokens and `supportsTemperature`.
2. If it uses a new provider, add a matching `case` in `src/app/api/chat/route.ts` that returns `{ text, inputTokens, outputTokens }`.
3. Add its key to `.env` and `.env.example`.
4. Chart colours are defined for four models (`--series-1` to `--series-4` in `globals.css`). A fifth model needs a fifth colour.

## Notes

- **Estimated costs** come from the prices in `src/lib/models.ts`, not from the provider's bill. Check them against each provider's current pricing.
- **Claude and temperature.** Claude Haiku 5.5 rejects a custom temperature, so it isn't sent to Claude and is saved as `null`. The page shows "temperature not supported" for Claude.
- **Empty Claude responses.** Claude Haiku 5.5 thinks before answering by default, and thinking counts toward max tokens. With a low max-tokens value it can use the whole budget and return no text. Raise max tokens if this happens.
- **NVIDIA model IDs** must match NVIDIA's own catalog (`https://integrate.api.nvidia.com/v1/models`), not other providers' names for the same model.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm start` | Run the production build |
| `npm run lint` | Run ESLint |
