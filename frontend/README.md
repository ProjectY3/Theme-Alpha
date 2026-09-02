# Theme Alpha frontend

This Next.js 16 / React 19 application is the public interface for the
experimental Theme Alpha AI Opportunity Research System. It expects a separate
FastAPI service and contains no bundled research database.

## Prerequisites

- Node.js 20.9 or newer
- npm
- A configured Theme Alpha API

## Local development

```bash
npm ci
cp .env.example .env.local
npm run dev
```

On PowerShell, use `Copy-Item .env.example .env.local`. The example configures:

```text
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

The API URL is required and is resolved at build time; there is no hidden
fallback. Never place the backend administrator token in a `NEXT_PUBLIC_*`
variable.

## Checks

```bash
npm test
npm run lint
npm run build
npm audit
```

## Data behavior

**DATA NOT INCLUDED.** With a new empty backend database, the frontend displays
the application's empty and unavailable states. It does not fabricate research
coverage, scores, evidence, or market observations.

See the repository root `README.md`, `LICENSE`, and
`THIRD_PARTY_NOTICES.md` for the complete run, data, and licensing boundaries.
