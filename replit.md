# BrowserBridge — Browser Automation Platform

## Overview

A browser automation platform that lets users visually create workflows (drag-and-drop) to connect web apps without APIs. Supports both server-side (headless) and client-side (browser extension) execution modes.

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + shadcn/ui
- **Visual Editor**: @xyflow/react (React Flow) for drag-and-drop workflow builder

## Artifacts

- **browser-bridge** (`/`): Main React frontend — dashboard, workflow list, visual workflow editor, execution history
- **api-server** (`/api`): Express 5 REST API — workflows CRUD, steps CRUD, executions, dashboard stats
- **mockup-sandbox** (`/__mockup`): Canvas component preview server

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## Database Tables

- `workflows` — workflow definitions (name, description, status, execution mode, schedule)
- `workflow_steps` — individual steps in a workflow (type, label, config, position, order)
- `executions` — workflow execution records (status, mode, duration, timestamps)
- `execution_logs` — per-step logs within an execution (status, output, error)

## API Endpoints

- `GET/POST /api/workflows` — list/create workflows
- `GET/PUT/DELETE /api/workflows/:id` — single workflow operations
- `POST /api/workflows/:id/execute` — trigger workflow execution
- `GET/POST/PUT/DELETE /api/workflows/:id/steps` — step management
- `GET /api/executions` — list executions (filterable by status, workflowId)
- `GET /api/executions/:id` — execution detail with step logs
- `GET /api/dashboard/summary` — dashboard stats
- `GET /api/dashboard/recent-activity` — recent execution activity
- `GET /api/dashboard/execution-stats` — execution chart data (daily breakdown)
- `GET /api/messaging/status` — Unipile integration status
- `GET /api/messaging/accounts` — list connected Unipile accounts
- `GET /api/messaging/chats?accountId=X` — list chats for an account
- `POST /api/messaging/send` — send a message via Unipile

## Messaging Integration (Unipile)

- **Provider**: Unipile (unified messaging API)
- **Supported**: WhatsApp, LinkedIn, Google (based on connected accounts)
- **Secrets**: `UNIPILE_API_KEY`, `UNIPILE_DSN`, `UNIPILE_WHATSAPP_ACCOUNT_ID`, `UNIPILE_WHATSAPP_CHAT_ID`
- **Service module**: `artifacts/api-server/src/lib/unipile.ts`
- **Routes**: `artifacts/api-server/src/routes/messaging.ts`
- The `send_message` step type in workflow execution automatically uses Unipile when `platform: "whatsapp"` is set. Falls back to env var defaults for account/chat IDs if not specified in step config.
- The DSN auto-prepends `https://` if no scheme is present.

## Browser Automation Engine

- **Runtime**: Puppeteer-core + system Chromium (headless)
- **Module**: `artifacts/api-server/src/lib/browser.ts`
- **Step types**: `navigate`, `type`, `click`, `wait`, `extract`, `screenshot`, `send_message`, `ai_analyze`
- **Features**:
  - `navigate`: goes to URL, supports `{{ENV_VAR}}` interpolation from context + `process.env`
  - `type`: types text into a selector, supports `{{VAR}}` interpolation
  - `click`: clicks a CSS selector (supports comma-separated fallback selectors)
  - `wait`: waits for a CSS selector (`waitFor`) or URL change (`waitForUrl`), with configurable timeout
  - `extract`: extracts text/HTML from selectors, OR runs custom JS via `script` config (for structured extraction)
  - `screenshot`: captures JPEG screenshot (base64)
  - `send_message`: sends via Unipile (WhatsApp) with `{{variable}}` interpolation in templates
  - `ai_analyze`: sends data to Claude (Anthropic) for AI analysis; config: `prompt`, `inputVariable`, `variable` (output)
- **Variable interpolation**: `{{VAR_NAME}}` resolves from execution context first, then `process.env`

## Pronote Workflows

- **Account**: Parent account (M. HERBE Gregory) with 3 children: Auguste (CM1_D), Charles (5A), Marcel (6F)
- **ADFS selectors**: `#userNameInput`, `#passwordInput`, `#submitButton`
- **Child selector**: `.item-menu_niveau1.is-member-accueil` menu items, clicked via script matching child name
- **Secrets**: `PRONOTE_URL`, `PRONOTE_LOGIN`, `PRONOTE_PASSWORD`, `CHARLES_NUMBER`, `MARCEL_NUMBER`
- **AI module**: `artifacts/api-server/src/lib/anthropic.ts` — Replit AI Integrations proxy
- **WhatsApp group**: "Le conseil" via Unipile (account `BVZgad8ATauFzUfKwCw4SQ`, chat `-oJw00uSXlO607-_1eNPtw`)

### Workflow "Pronote Famille → WhatsApp" (ID 6, 17 steps) — PRIMARY
- **Flow**: Login → Select Marcel → Extract → Select Charles → Extract → 3x AI analysis → 3x Send WhatsApp
- **3 messages**:
  1. **Le Conseil (parents)**: résumé court par enfant — notes, punitions, retards, devoirs importants
  2. **Marcel direct**: ton grand frère, refs PSG/Dembélé+mode, foot lundi/mercredi, aide devoirs
  3. **Charles direct**: ton grand frère mature, refs PSG, foot mardi/vendredi, planning organisation
- **Duration**: ~50 seconds

### Workflow "Pronote Vauban → WhatsApp" (ID 1, 11 steps) — Marcel only
### Workflow "Pronote Charles → WhatsApp" (ID 5, 11 steps) — Charles only

## Send Message Features
- `send_message` step supports `phoneNumber` config for direct WhatsApp messages via `sendNewChat`
- `ai_analyze` step supports comma-separated `inputVariable` for combining multiple data sources

## Important Notes

- The `lib/api-zod/src/index.ts` uses explicit `export type {...}` re-exports to avoid name collisions between Zod schema consts and their inferred types (CreateStepBody, CreateWorkflowBody, UpdateStepBody, UpdateWorkflowBody). This may be overwritten on codegen re-runs.
- The `.replit` file needed a manual port mapping entry for browser-bridge (port 22201 → external 3000) since the artifact system didn't auto-add it.
- Error handling: centralized Express error middleware in `app.ts` catches ZodError (→ 400) and unhandled errors (→ 500). Express 5 auto-forwards async rejections.
- Workflows list uses batched aggregate queries (not N+1) for step/execution counts.
- Unipile env vars are read dynamically (not cached at module load) so secrets added after server start are picked up on restart.
- Pronote is a heavy JS SPA — after ADFS redirect, widgets take ~4s to render. The wait step uses `.widget.travailafaire` selector to ensure full load before extraction.
- The `--single-process` Chromium flag was removed as it prevented JS execution in Pronote's SPA.

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
