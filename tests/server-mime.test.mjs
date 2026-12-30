import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("Apache serves JavaScript modules with a JavaScript MIME type", () => {
  const config = readFileSync(resolve(projectRoot, ".htaccess"), "utf8");

  assert.match(config, /AddType\s+(?:application|text)\/javascript\s+\.mjs/);
});
