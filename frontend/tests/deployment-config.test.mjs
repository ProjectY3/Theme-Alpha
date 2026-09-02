import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const require = createRequire(import.meta.url);
let apiBaseModule = null;
try {
  apiBaseModule = require("../.test-build-deployment-config/api-base.js");
} catch {
  // A RED run reaches this path before the TypeScript fixture is compiled.
}

function resolver() {
  assert.equal(typeof apiBaseModule?.resolveApiBaseUrl, "function");
  return apiBaseModule.resolveApiBaseUrl;
}

test("frontend API configuration is explicit", () => {
  const previous = process.env.NEXT_PUBLIC_API_URL;
  delete process.env.NEXT_PUBLIC_API_URL;
  try {
    assert.throws(() => resolver()(), /NEXT_PUBLIC_API_URL is required/);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previous;
  }
});

test("frontend API configuration trims whitespace and trailing slashes", () => {
  assert.equal(resolver()("  https://api.example.com///  "), "https://api.example.com");
});

test("public environment examples are portable local-development examples", async () => {
  const [frontendExample, backendExample] = await Promise.all([
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
    readFile(new URL("../../.env.example", import.meta.url), "utf8"),
  ]);

  assert.match(frontendExample, /^NEXT_PUBLIC_API_URL=http:\/\/127\.0\.0\.1:8000$/m);
  assert.match(backendExample, /^THEME_ALPHA_DB_PATH=\/absolute\/path\/to\/theme_alpha\.db$/m);
  assert.match(backendExample, /^THEME_ALPHA_CORS_ORIGINS=http:\/\/localhost:3000$/m);
  assert.match(backendExample, /^THEME_ALPHA_ENV=development$/m);
  assert.match(backendExample, /^THEME_ALPHA_ADMIN_TOKEN=replace-/m);
  assert.doesNotMatch(backendExample, /FEISHU|WEBHOOK/i);
});

test("public config contains no machine-specific address or path", async () => {
  const sources = await Promise.all([
    readFile(new URL("../next.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../../README.md", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
  ]);
  for (const source of sources) {
    assert.doesNotMatch(source, /192\.168\.\d+\.\d+/);
    assert.doesNotMatch(source, /[CE]:\\/i);
  }
});

test("public READMEs disclose the data boundary and required frontend config", async () => {
  const [rootReadme, frontendReadme] = await Promise.all([
    readFile(new URL("../../README.md", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
  ]);
  assert.match(rootReadme, /DATA NOT INCLUDED/);
  assert.match(rootReadme, /Node\.js 20\.9 or newer/);
  assert.match(frontendReadme, /NEXT_PUBLIC_API_URL/);
  assert.match(frontendReadme, /DATA NOT INCLUDED/);
});

test("the npm 11 lockfile explicitly anchors the WASM runtime peer", async () => {
  const [packageSource, lockSource] = await Promise.all([
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../package-lock.json", import.meta.url), "utf8"),
  ]);
  const packageManifest = JSON.parse(packageSource);
  const lockfile = JSON.parse(lockSource);

  assert.equal(packageManifest.devDependencies["@emnapi/runtime"], "1.11.1");
  assert.equal(lockfile.packages[""].devDependencies["@emnapi/runtime"], "1.11.1");
  assert.equal(lockfile.packages["node_modules/@emnapi/runtime"].version, "1.11.1");
});
