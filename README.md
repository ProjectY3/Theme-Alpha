# Theme Alpha

**AI Research System for market themes and stock relationships**

Theme Alpha turns a bounded research dataset into a connected visual workflow:

**NOW → WHY → RELATIONSHIP → STOCK WORKSPACE**

Start with the current sample, inspect theme context, explore relationships, then
open a stock workspace to understand the evidence behind its behavior.

## What the product demonstrates

- Theme context and theme switching with explicit dates and sample coverage.
- An interactive relationship graph with explainable factor contributions.
- Stock OHLCV, Position, Activity and Relative Strength views.
- A shared interpretation layer: readable judgments, supporting facts and expandable methodology.
- English/Chinese navigation and responsive desktop/mobile layouts.

## Current screenshots

All screenshots show the included **synthetic example**, not actual securities or market observations.

| NOW | WHY |
| --- | --- |
| ![Homepage Stage 1 — synthetic example](docs/screenshots/stage-1.jpg) | ![Theme Context Stage 2 — synthetic example](docs/screenshots/stage-2.jpg) |

| RELATIONSHIP | STOCK WORKSPACE |
| --- | --- |
| ![Relationship Graph Stage 3 — synthetic example](docs/screenshots/stage-3.jpg) | ![Stock Workspace — synthetic example](docs/screenshots/stock-workspace.jpg) |

## Architecture

`frontend/` contains the Next.js/React interface, read-only gateways, typed contracts
and shared presentation logic. `data/byod/` contains normalization, stock metrics,
relative-strength and relationship calculations. `data/theme_context/` contains
bounded, date-aware context publication and validation.

`demo/` authors deterministic synthetic inputs and runs those existing calculators.
A loopback-only example server feeds the normal validated frontend gateway;
Theme Context uses the normal published-file reader. No browser response interception
or private database is needed. Legacy acquisition/production orchestration is not
part of this runnable example.

## Run the synthetic example locally

Prerequisites: Node.js 22 or later, npm, Python 3.11 or later. Dependency installation
requires network access; the example itself does not call a market-data provider.

```sh
cd frontend
npm ci
cd ..
node demo/run.mjs --build
python -B demo/generate.py
cd frontend
npm run demo
```

Open [the example](http://127.0.0.1:3100/?theme=AI&lang=en).
Choose a theme, continue through the homepage stages and select an invented stock.
The build and launcher enable the provider route explicitly, set only the local synthetic
server/context paths, and clear inherited data-mode settings. Use a fresh public
checkout without frontend `.env` files; the helper refuses those files. Stop with Ctrl+C.

Generated files stay in ignored `.demo/`; the generator refuses to overwrite an
existing example directory. This is a fixed historical sample, not an update service.
Do not configure private data paths for this example. The Python data modules are
also included for source inspection; the demo uses only standard-library Python.

## Checks

From `frontend/`:

```sh
npm run lint
npx tsc --noEmit
npm audit
npx tsc -p tsconfig.unified-product-test.json
node --test tests/c-end-user-layer.test.mjs tests/c-end-disclosure.test.mjs tests/theme-view.test.mjs tests/stock-interpretation.test.mjs tests/metric-interpretation.test.mjs tests/c-end-stage1-navigation.test.mjs tests/homepage-global-locale.test.mjs tests/provider-factor-dock.test.mjs
node --test tests/theme-context.test.mjs tests/packaging-portability.test.mjs
```

Run the build before the standalone type check so Next.js generates route types.
Additional historical regression tests are provided for inspection; the commands
above are the scoped checks for this public snapshot.

## Data boundary and limitations

The included identities, prices, volumes, calendars and classifications are
**invented synthetic examples**. Prototype quality labels remain intact. Missing
business evidence and news stay missing. Synthetic numeric relationships illustrate
the implementation; they are not real research conclusions.

Numeric calculations are visible, but production strength judgments intentionally
remain “Unavailable or insufficient” for prototype inputs or unverified comparisons.
This includes stock/relationship interpretations and the Theme Context summary;
the example does not provide a verified benchmark companion. This is a safety boundary,
not a claim that synthetic values are real market evidence.

This snapshot does **not** provide or claim full-market realtime scanning, realtime
intraday prices, fund flow, live news/sentiment, a complete business/supply-chain
graph, investment advice or trading execution. No private market database, provider
cache, credentials, research evidence or internal reports are included. No commercial
data-redistribution rights are guaranteed.

## Disclaimer and licenses

For portfolio review, education and research-system evaluation only. Outputs are
descriptive, incomplete and not recommendations to buy or sell. Review [LICENSE](LICENSE)
and [third-party notices](THIRD_PARTY_NOTICES.md); dependency licenses and data rights
are separate from the project license.
