# TokenSave — LLM Token & Cost Savings Tracker

**TokenSave** is a drop-in OpenAI/Anthropic/OpenRouter/DeepSeek/Gemini-compatible Edge API proxy and real-time analytics dashboard that proves how many tokens and dollars your prompt compression, RAG filtering, and context-pruning pipelines save in production.

---

## Key Features

- **Drop-In Edge Proxy (`/api/v1/chat/completions`)**:
  - OpenAI-compatible `POST` endpoint (`runtime = 'edge'`) supporting streaming (`SSE`) and non-streaming (`JSON`) completions.
  - Authenticates requests with `Authorization: Bearer ts_live_...` and forwards upstream keys via `X-Provider-Key` or an AES-256-GCM encrypted project key.
  - Parses `X-Baseline-Tokens` (or body `original_tokens`) and `X-Optimization-Tag` to compute `tokens_saved`, `compression_ratio`, and `usd_saved`.
  - Uses Next.js `after()` for non-blocking background telemetry so database writes add zero blocking latency to LLM responses.
- **Updatable Model Pricing Table (`src/config/model-pricing.json`)**:
  - Pre-configured rates for `gpt-4o`, `gpt-4o-mini`, `gpt-4.1`, `gpt-4.1-mini`, `o3-mini`, `claude-3-7-sonnet-latest`, `claude-3-5-sonnet-latest`, `claude-3-5-haiku-latest`, `claude-opus-4`, `deepseek-chat`, `deepseek-reasoner`, `gemini-2.5-pro`, and `gemini-2.5-flash`.
- **Multi-Project Workspaces (`/dashboard/projects`)**:
  - Organize multiple LLM pipelines (`Production RAG Pipeline`, `Customer Support RAG`, etc.) under one account.
  - Each project gets isolated `request_logs`, hashed `api_keys` (`ts_live_...`), encrypted upstream provider settings, and a top-bar Project Switcher dropdown.
- **Developer Dashboard (`/dashboard`)**:
  - Hero KPI cards (Total Tokens Saved, Total Money Saved, Avg Compression Ratio, Proxied Requests & Monthly Quota).
  - Recharts visualizations comparing *Baseline Cost vs. Actual Cost* and *Cumulative USD Saved*, filterable by `24h`, `7d`, `30d`, and `X-Optimization-Tag`.
  - A/B Optimization Strategy Leaderboard & Live Request Stream.
  - Copy-paste 2-line quickstart snippets (Python, Node.js, cURL) + API key & encrypted provider vault modal + one-click **Send Test Request** simulator.
- **Developer Landing Page (`/`) & Stripe Billing**:
  - Dark-mode landing page with a 2-line code diff preview and interactive ROI savings calculator.
  - Pre-wired Stripe Checkout (`/api/stripe/checkout`) and Webhook handler (`/api/stripe/webhook`) for the **\$19/mo Pro Unlimited** plan (Free tier capped at 10,000 tracked requests/month).

---

## Local Quickstart (Zero-Config)

When `DATABASE_URL` and Supabase credentials are omitted locally, TokenSave automatically initializes and seeds `.tokensave/db.json` with 185 realistic request logs and a working demo key (`ts_live_demo_9f8a7b6c5d4e3f2a1b0c`). (In Vercel/serverless environments without database env vars, fallback storage uses `/tmp` safely so read-only filesystems never fail.)

```bash
# 1. Install dependencies (automatically runs `prisma generate`)
npm install

# 2. (Optional) Re-seed the local demo database
npm run db:seed

# 3. Start the development server
npm run dev
```

Visit:
- **Landing Page:** `http://localhost:3000`
- **Dashboard:** `http://localhost:3000/dashboard`
- **Projects Overview:** `http://localhost:3000/dashboard/projects`

---

## 2-Line SDK Integration

### Python (`openai` SDK)
```python
from openai import OpenAI

client = OpenAI(
    base_url="https://your-domain.vercel.app/api/v1",
    api_key="ts_live_YOUR_PROJECT_KEY",
)

response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": compressed_prompt}],
    extra_headers={
        "X-Provider-Key": "sk-proj-YOUR_OPENAI_KEY",
        "X-Baseline-Tokens": "4200",
        "X-Optimization-Tag": "llmlingua-v2",
    },
)
```

### Node.js / TypeScript
```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://your-domain.vercel.app/api/v1",
  apiKey: "ts_live_YOUR_PROJECT_KEY",
});

const res = await client.chat.completions.create(
  { model: "gpt-4o", messages: [{ role: "user", content: compressedPrompt }] },
  {
    headers: {
      "X-Provider-Key": process.env.OPENAI_API_KEY!,
      "X-Baseline-Tokens": "4200",
      "X-Optimization-Tag": "rag-prune",
    },
  }
);
```

---

## Production Deployment Runbook (GitHub + Supabase + Vercel)

### Step 1: Generate Production Secrets
Generate distinct 256-bit cryptographic secrets for `AUTH_SECRET` (JWT session cookies) and `ENCRYPTION_KEY` (AES-256-GCM upstream provider key vault). In production (`NODE_ENV=production`), TokenSave fails closed if either secret is missing.

```bash
# macOS / Linux / Git Bash
openssl rand -hex 32   # Copy output for AUTH_SECRET
openssl rand -hex 32   # Copy output for ENCRYPTION_KEY
```

```powershell
# Windows PowerShell alternative (uses Node.js crypto)
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

### Step 2: Create Supabase Project & Apply Database Schema
1. Go to [supabase.com](https://supabase.com) and create a new PostgreSQL project.
2. Open **SQL Editor → New Query**, paste the entire contents of [`supabase/migrations/0001_tokensave_schema.sql`](supabase/migrations/0001_tokensave_schema.sql), and click **Run**.
   - This creates `users`, `projects`, `api_keys`, `request_logs`, and `model_pricing` (with indexes, Row Level Security policies, and the 13 built-in model pricing rows).
   - *(Alternative)* If you prefer Prisma push locally against a direct Postgres URL: `npx prisma db push`.
3. In Supabase **Project Settings → Database → Connection string**, copy the **Transaction Pooler** URI (port `6543`) and append `?pgbouncer=true&connection_limit=1` for `DATABASE_URL`.
4. *(Optional, for Edge-native Supabase telemetry without Node hop)* Also copy **Project URL** (`NEXT_PUBLIC_SUPABASE_URL`) and the `service_role` secret (`SUPABASE_SERVICE_ROLE_KEY`) from **Project Settings → API**.

### Step 3: Push Code to GitHub (Safely Excluding Secrets)
Verify `.gitignore` keeps `.env`, `.env.local`, `.tokensave/`, and `node_modules/` untracked while keeping `.env.example` tracked:

```bash
git init
git status
# Confirm `.env`, `.env.local`, `.tokensave/`, and `node_modules/` do NOT appear,
# and `.env.example` IS included.

git add .
git commit -m "feat: initial TokenSave production MVP"
git branch -M main
git remote add origin https://github.com/<your-username>/tokensave.git
git push -u origin main
```

### Step 4: Deploy to Vercel & Run Production Smoke Test
1. Go to [vercel.com/new](https://vercel.com/new) and import your `tokensave` GitHub repository.
2. Under **Environment Variables**, add:
   - **Required:**
     - `DATABASE_URL` — Supabase Transaction Pooler connection string
     - `AUTH_SECRET` — 64-char hex secret from Step 1
     - `ENCRYPTION_KEY` — 64-char hex secret from Step 1
     - `NEXT_PUBLIC_APP_URL` — your Vercel domain (e.g. `https://tokensave.vercel.app`)
   - **Optional (Stripe \$19/mo Pro Tier):**
     - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PRO_PRICE_ID`
     - Point a Stripe webhook to `https://<your-domain>/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`.
3. Click **Deploy** (Vercel automatically runs `npm install` → `prisma generate` and `npm run build` → `prisma generate && next build`).
4. Run a smoke test against your deployed Edge proxy (using the Demo Workspace key or a key created in your new account):

```bash
curl -i -X POST "https://<your-domain>/api/v1/chat/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ts_live_demo_9f8a7b6c5d4e3f2a1b0c" \
  -H "X-Baseline-Tokens: 4800" \
  -H "X-Mock-Prompt-Tokens: 1900" \
  -H "X-Optimization-Tag: llmlingua-v2" \
  -H "X-Mock-Upstream: true" \
  -d '{"model":"gpt-4o","messages":[{"role":"user","content":"Summarize pruned context"}]}'
```

Confirm HTTP `200 OK` with response headers `X-TokenSave-Tag: llmlingua-v2`, `X-TokenSave-Baseline-Tokens: 4800`, `X-TokenSave-Tokens-Saved: 2900`, and `X-TokenSave-USD-Saved`, then verify the request appears in `https://<your-domain>/dashboard` and persists across refreshes.

---

### Zero-Trust Security Architecture
- **One-Time Hashed API Keys:** Only SHA-256 hashes (`keyHash`) and masked previews are stored; raw `ts_live_...` keys are shown once at creation and verified via timing-safe comparison.
- **Strict Project Ownership:** All dashboard, key, settings, and checkout routes verify `project.userId === session.userId` (`403` / `404` on unauthorized access).
- **SSRF Protection:** Upstream forwarding enforces an HTTPS allowlist (`api.openai.com`, `api.anthropic.com`, `openrouter.ai`, `api.deepseek.com`, `generativelanguage.googleapis.com`) and blocks `http://`, `localhost`, and private/loopback IP ranges.
- **Zero-Storage Prompt Privacy:** Raw `messages` payloads and `Authorization` / `X-Provider-Key` headers are never logged or persisted in telemetry.

---

## Verification Scripts

```bash
npm run db:validate   # Validate Prisma PostgreSQL schema
npm test              # Run Vitest unit, auth, security & Edge proxy tests
npm run typecheck     # Run TypeScript compiler check (tsc --noEmit)
npm run build         # Generate Prisma client & build Next.js for production
```
