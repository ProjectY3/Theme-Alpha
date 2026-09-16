# Theme Alpha frontend

See the [root README](../README.md) for the synthetic example, screenshots, architecture
and local commands. Run `npm ci`, `node ../demo/run.mjs --build`, then prepare
the example as documented before `npm run demo`.

The launcher explicitly enables `THEME_ALPHA_PROVIDER_ENABLED=1` and binds both
services to loopback. Running plain `npm run dev` without that setup does not provide
the synthetic dataset. `.env.example` describes the optional legacy
`NEXT_PUBLIC_API_URL` setting, not the example's data source.
