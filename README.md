[Español](README.es.md)

# CV AI Generator

AI CV generator that tailors your résumé to each job posting. You keep a master profile, paste the job description, and get a CV in Spanish or English with a preview and PDF download.

Built with **Angular 21**, **Supabase** authentication, and **Gemini** (with OpenRouter as fallback) through an Edge Function that generates and adjusts each section. It includes manual editing, selective regeneration with instructions, and a layout optimized for mobile and US Letter paper.

**Production:** [cv-ai-generator-rho.vercel.app](https://cv-ai-generator-rho.vercel.app)

## Stack

- Angular 21 (standalone, signals, reactive forms)
- Supabase Auth
- Gemini API with OpenRouter fallback (Supabase Edge Function)
- html2canvas + jsPDF (PDF export)
- Playwright (e2e)

## Development

```bash
npm install
npm start
```

Open [http://localhost:4200](http://localhost:4200).

Environment variables live in `src/environments/environment.ts` (not versioned). The Gemini and OpenRouter keys are configured only as Supabase Edge Function secrets and are never exposed in the frontend. Generation tries free Gemini models in this order: `gemini-helium` (Gemini 4), `gemini-4-hydrogen` (Gemini 4), `gemini-3.5-flash-lite`; if all fail it uses the free `openrouter/free` model on OpenRouter (API endpoint: `https://openrouter.ai/api/v1/chat/completions`). The default model chain is `gemini-helium,gemini-4-hydrogen,gemini-3.5-flash-lite`, and the dashboard lets each user pick the model (`auto`, Helium, Hydrogen or Flash-Lite). The app also uses **Gemini Decision 2** (`gemini-decision-2`, free tier, 0 output tokens) through the Decisions API to detect the draft language before localizing. To configure the keys, add them to a local `.env` (copy `.env.example`) and run `npm run secrets:ai`; at least one key is enough. Then publish the updated Edge Function with `npm run deploy:ai` (requires a Supabase CLI session).

## Remote MCP (AI agents)

Any authenticated user can create **their own** MCP key in the app:

1. Sign in to the [dashboard](https://cv-ai-generator-rho.vercel.app/dashboard).
2. Open **MCP key** (`/dashboard/settings`) from the card on the dashboard home.
3. Click **Generate MCP key** (label optional). The full key is shown **only once**; store it in your secrets manager.

**Endpoint (Streamable HTTP):** `https://cv-ai-generator-rho.vercel.app/api/mcp`  
**Authentication:** header `Authorization: Bearer <your_personal_key>` (typical prefix `cvai_…`).

Example for Cursor / an MCP client:

```json
{
  "mcpServers": {
    "cv-ai-generator": {
      "url": "https://cv-ai-generator-rho.vercel.app/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_KEY_HERE"
      }
    }
  }
}
```

### Tools

| Tool | Main input | Output |
|------|------------|--------|
| `generate_cv` | `ofertaTexto` (**full** job posting text), optional `language` (`es` \| `en`), `empresaSlugOverride` | Immediate response `{ runId, status, requestedAt }`; generation runs in the background |
| `list_recent_cvs` | optional `limit` (1–25) | List of CVs from the last 30 days with signed links |
| `get_base_profile` | none | Master profile, experience, and education |

`generate_cv` is asynchronous: it starts a [Vercel Workflow](https://vercel.com/docs/workflows) (`mcp-server/workflows/generate-cv.ts`) whose steps (profile, company, about me, skills, language, HTML, PDF, upload) each run with their own duration budget. To find out when it finished, call `list_recent_cvs`: the finished CV appears with a `createdAt` later than `requestedAt` and includes its `downloadUrl`.

CV history is kept for **30 days** from `created_at`. After that, the CV row, its PDF in Storage and any share links for it are deleted. Cleanup runs when a user opens the history page or calls `list_recent_cvs`, and it only touches that user's rows. Users who never come back keep their expired data until their next visit.

Generations are serialized **one per user**; if the AI service is overloaded, the server retries with backoff.

The MCP server is built with [Nitro](https://nitro.build) (`nitro.config.ts`, `workflow/nitro` module) into `.vercel/output` alongside the Angular app. On Vercel, **Settings → Environment Variables → Enable access to System Environment Variables** must be on; without `VERCEL_DEPLOYMENT_ID` the workflows fall back to the Local World and fail.

### Server environment variables (Vercel)

| Variable | Use |
|----------|-----|
| `SUPABASE_URL` | Supabase project |
| `SUPABASE_ANON_KEY` | Invoke the `gemini-generate` Edge Function |
| `SUPABASE_SERVICE_ROLE_KEY` | Resolve MCP keys, read the profile, and upload PDFs as the user |

To use another free Gemini model, set `GEMINI_MODEL` (for example `gemini-helium,gemini-4-hydrogen,gemini-3.5-flash-lite`) before running `npm run secrets:ai` and `npm run deploy:ai`; `GEMINI_DECISION_MODEL` defaults to `gemini-decision-2`.

Local tests: `npm run test:mcp` and `npm run test:mcp:endpoint` (without a key it must respond **401**).

## Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Development server |
| `npm run build` | Production build (Angular + Nitro → `.vercel/output`) |
| `npm run typecheck` | Typecheck the app and the MCP server |
| `npm test` | Unit tests (Vitest) |
| `npm run test:mcp` | MCP auth tests |
| `npm run test:mcp:endpoint` | HTTP smoke test of the endpoint |
| `npm run test:e2e:layout` | CV layout E2E (Playwright) |
