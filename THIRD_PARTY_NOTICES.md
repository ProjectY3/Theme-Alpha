# Third-party notices

Theme Alpha is governed by the repository LICENSE. Dependency and upstream licenses remain separate; this does not grant market-data redistribution rights.

- Jawad portfolio-derived components: see `frontend/src/components/homepage-jawad/PROVENANCE.md` and the adjacent `LICENSE-JAWAD-PORTFOLIO-V2.txt`.
- Retained Txemalon-derived styles in `frontend/src/app/globals.css`: MIT notice below, upstream https://github.com/txemalon/3d-portfolio.
- Charts use [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache-2.0). Other dependency licenses are distributed with their packages.

## Txemalon MIT License

Copyright (c) 2026 Jose Maria Albero Belamendia

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## shadcn/ui-generated components

Generated components under `frontend/src/components/ui/` retain this upstream notice:

MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Upstream: https://github.com/shadcn-ui/ui

## GSAP

`gsap` and `@gsap/react` use the GSAP Standard License, not MIT.
Review https://gsap.com/community/standard-license/ before redistribution or use.

## Apache-2.0 dependencies

`lightweight-charts` and `class-variance-authority` are distributed under Apache-2.0.
Their upstream copyright and license metadata remain authoritative.

TradingView Lightweight Charts™
Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/

Pages rendering Lightweight Charts must keep the default TradingView logo and
link visible, or provide prominent attribution and a link to
https://www.tradingview.com/ when default attribution is disabled. Retained legacy
components with an attribution opt-out require this check before reuse.

## Other dependencies and assets

Every direct and transitive npm/Python dependency keeps its own license.
This snapshot includes no local font files, models, audio or textures. Screenshots
are browser captures of the documented synthetic example, not market data.
React Three Fiber / Drei / Troika font rendering may resolve font data at runtime;
any resolved font has its own license. Review and pin appropriately licensed assets
before deployment or redistribution. No market-data rights are granted here.
