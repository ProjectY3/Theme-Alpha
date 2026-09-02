import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(frontendRoot, "src");

async function sourceFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory)) {
    const fullPath = path.join(directory, entry);
    const info = await stat(fullPath);
    if (info.isDirectory()) files.push(...await sourceFiles(fullPath));
    else if (/\.(?:ts|tsx|js|jsx)$/.test(entry)) files.push(fullPath);
  }
  return files;
}

const sources = await Promise.all(
  (await sourceFiles(sourceRoot)).map(async (file) => [
    path.relative(frontendRoot, file),
    await readFile(file, "utf8"),
  ]),
);

test("public frontend source has no unsafe HTTP methods", () => {
  for (const [file, source] of sources) {
    assert.doesNotMatch(
      source,
      /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i,
      file,
    );
  }
});

test("public frontend source has no administrative credential boundary", () => {
  for (const [file, source] of sources) {
    assert.doesNotMatch(source, /THEME_ALPHA_ADMIN_TOKEN/i, file);
    assert.doesNotMatch(source, /X-Theme-Alpha-Admin-Token/i, file);
  }
});

test("homepage assistant remains read-only", async () => {
  const component = await readFile(
    path.join(sourceRoot, "components", "sections", "assistant-section.tsx"),
    "utf8",
  );
  assert.match(component, /fetchAssistantMessages/);
  assert.match(component, /fetchAssistantSummary/);
  assert.doesNotMatch(component, /generateAssistantMessages/);
  assert.doesNotMatch(component, /runAssistantMessages/);
  assert.doesNotMatch(component, /markAssistantMessageRead/);
});

test("public API helpers expose no write operations", async () => {
  const [api, assistant] = await Promise.all([
    readFile(path.join(sourceRoot, "lib", "api.ts"), "utf8"),
    readFile(path.join(sourceRoot, "lib", "assistant-messages.ts"), "utf8"),
  ]);
  assert.doesNotMatch(api, /refreshTheme/);
  assert.doesNotMatch(assistant, /generateAssistantMessages/);
  assert.doesNotMatch(assistant, /runAssistantMessages/);
  assert.doesNotMatch(assistant, /markAssistantMessageRead/);
});
