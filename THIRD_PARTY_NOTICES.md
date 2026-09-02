# Third-party notices

Theme Alpha includes and depends on third-party software. The Theme Alpha
`LICENSE` does not replace the terms that apply to those materials.

## shadcn/ui-generated components

The files under `frontend/src/components/ui/` were generated from shadcn/ui
components and retain the shadcn/ui MIT license:

```text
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
```

Upstream: <https://github.com/shadcn-ui/ui>

## GSAP

`gsap` and `@gsap/react` are used under the GSAP Standard License. They are
not MIT-licensed. Review the current terms before redistributing or using GSAP
in another product: <https://gsap.com/community/standard-license/>

## Apache-2.0 dependencies

- `lightweight-charts` (TradingView)
- `class-variance-authority`

These packages are distributed under the Apache License 2.0. Their upstream
copyright and license metadata remain authoritative.

The upstream Lightweight Charts notice is:

```text
TradingView Lightweight Charts™
Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/
```

Pages that render Lightweight Charts must satisfy the upstream attribution
requirement. Keep the library's default TradingView logo and link visible, or,
if that default attribution is disabled, provide the required prominent page
attribution and link to <https://www.tradingview.com/>.

## Other package dependencies

All other direct and transitive npm and Python dependencies remain governed by
their respective licenses and package manifests. Installing dependencies does
not relicense them under Theme Alpha's license.

## Fonts and visual assets

This source snapshot tracks no local font files, 3D models, audio, or textures.
The two files under `docs/screenshots/` are project-generated browser captures
of this sanitized source running in its documented empty-data mode. The default
Next.js/Vercel image assets and favicon were removed. Text rendering through
React Three Fiber / Drei / Troika may resolve font data from jsDelivr at
runtime; the license for any resolved font continues to apply independently.
Review and pin an appropriately licensed font before production deployment or
redistribution.
