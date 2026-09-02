# Theme Alpha — AI Opportunity Research System

Theme Alpha is an experimental research product for organizing market data,
theme context, stock-level evidence, and follow-up questions into a coherent
research workflow. It is designed to help a user decide **what deserves closer
research and why**; it does not make investment decisions for the user.

## Current public checkpoint

This repository is a source-code checkpoint of the current Theme Alpha V2
application. It includes the Python research pipeline and API, a Next.js
research interface, deterministic scoring/evidence logic, and tests. It does
not include the private research database or captured market-data payloads.

**DATA NOT INCLUDED.** A fresh local database starts empty. The interface will
show its supported empty states until you populate your own legally obtained
data.

## Public checkpoint preview

These captures were produced from this exact public snapshot while connected
to an empty local SQLite database. They show the top-of-page desktop and mobile
compositions in the documented empty-data mode.

![Theme Alpha public checkpoint on desktop](docs/screenshots/homepage-empty-data-desktop.png)

![Theme Alpha public checkpoint on mobile](docs/screenshots/homepage-empty-data-mobile.png)

## What the checkpoint can do

- Read an explicitly configured SQLite research database.
- Build a small configured theme index and deterministic research scores from
  OHLCV data supplied by the operator.
- Serve theme, market, stock, report, assistant, and research-evidence routes
  through FastAPI.
- Present the research overview, stock-detail workspace, interactive price and
  activity chart, evidence breakdowns, and methodology disclosures in Next.js.
- Keep write routes behind a server-side administrator token.
- Generate local research reports and notifications when an operator explicitly
  opts in and supplies their own delivery configuration.

The bundled `themes/AI/` files are a five-company, project-authored example of
the configuration schema. They are not a market-coverage claim.

## Architecture

```text
themes/ + config/          example research configuration
data/                      optional operator-supplied market-data ingestion
scoring/ + engines/        deterministic calculations and research outputs
database/                  SQLite schema and query layer
api/                       FastAPI read surface and protected write routes
frontend/                  Next.js 16 / React 19 research interface
tests/                     backend contracts and regression tests
```

## Prerequisites

- Python 3.11 or newer (this public snapshot was verified with Python 3.11)
- Node.js 20.9 or newer
- npm

The current Python package layout expects the clone directory to be named
`theme_alpha`, and Python commands must be run from its parent directory.

## Install

```bash
git clone https://github.com/ProjectY3/Theme-Alpha.git theme_alpha
cd theme_alpha
python -m venv .venv
```

Activate the virtual environment for your shell, then install dependencies:

```bash
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
cd frontend
npm ci
```

## Configure and run the API

The service intentionally does not auto-load a committed `.env`. Create an
empty SQLite file, then export the four variables shown in `.env.example` in
your shell. Use an absolute database path and replace the example administrator
token with a random printable ASCII value of at least 32 characters.

Run the following from the directory that contains the `theme_alpha` clone:

```bash
python -c "from pathlib import Path; Path('theme_alpha/data/local.db').touch()"
python -m uvicorn theme_alpha.api.app:app --host 127.0.0.1 --port 8000
```

Example POSIX shell variables:

```bash
export THEME_ALPHA_DB_PATH="$(pwd)/theme_alpha/data/local.db"
export THEME_ALPHA_CORS_ORIGINS="http://localhost:3000"
export THEME_ALPHA_ENV="development"
export THEME_ALPHA_ADMIN_TOKEN="replace-this-example-with-random-token"
```

PowerShell uses the equivalent `$env:NAME = "value"` syntax. Set the variables
before starting Uvicorn. In development, API documentation is available at
`http://127.0.0.1:8000/docs`.

## Configure and run the frontend

In a second shell:

```bash
cd theme_alpha/frontend
cp .env.example .env.local
npm run dev
```

On PowerShell, use `Copy-Item .env.example .env.local`. Then open
`http://localhost:3000`.

`NEXT_PUBLIC_API_URL` is required at build time. The committed example points
to the local API and contains no credential.

## Run checks

From the clone's parent directory:

```bash
python -m unittest discover -s theme_alpha/tests -v
python -m compileall -q theme_alpha
```

From `theme_alpha/frontend`:

```bash
npm test
npm run lint
npm run build
npm audit
```

## Experimental boundaries

This checkpoint is research software, not a production trading system. It does
not claim or include:

- fund-flow or capital-flow data;
- integrated news or sentiment coverage;
- a whole-market real-time scanner;
- historically validated directional prediction, target prices, or buy/sell
  recommendations;
- investment advice;
- a Relationship Graph feature.

Network data adapters are experimental and may be affected by provider terms,
rate limits, schema changes, regional access, and licensing. Operators are
responsible for choosing lawful data sources and complying with their terms.

## Project note

Theme Alpha was independently initiated and product-led by Yangyu Yun. The work
covered product definition, system architecture, workflow and feature design,
task decomposition, and acceptance review. Implementation was carried out with
Codex and Claude Code. Yangyu Yun does not present this work as that of a
traditional full-stack engineer.

## Security, data, and delivery

- No private SQLite database, API token, webhook, or captured market dataset is
  included.
- Browser code must never receive `THEME_ALPHA_ADMIN_TOKEN`.
- Notification-capable APIs and command-line flows default to delivery off;
  delivery requires explicit operator opt-in and configuration.
- Treat any locally generated database and reports as private working data.

## License

Original Theme Alpha code is **All Rights Reserved**; see `LICENSE`.
Third-party components and dependencies retain their own licenses; see
`THIRD_PARTY_NOTICES.md` and package metadata.
