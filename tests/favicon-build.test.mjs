import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const script = new URL("../scripts/build-favicons.mjs", import.meta.url);
const outputs = ["favicon.ico", "images/site/favicon-96.png", "images/site/apple-touch-icon.png"];

async function fixture(t) {
  const root = mkdtempSync(resolve(tmpdir(), "spmpz-favicon-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(resolve(root, "images/site"), { recursive: true });
  // A deliberately wide logo reveals accidental stretching or cropping in square icons.
  await sharp({ create: { width: 96, height: 48, channels: 4, background: "#ff0000" } }).png().toFile(resolve(root, "images/site/spmpz-logo.png"));
  return root;
}

function build(root) {
  return spawnSync(process.execPath, [script.pathname, "--root", root], { encoding: "utf8" });
}

test("favicon builder preserves the source logo and fits it into square transparent icons", async (t) => {
  const root = await fixture(t);
  const original = readFileSync(resolve(root, "images/site/spmpz-logo.png"));
  const result = build(root);
  assert.equal(result.status, 0, result.stderr);
  for (const [file, size] of [[outputs[1], 96], [outputs[2], 180]]) {
    const icon = readFileSync(resolve(root, file));
    const metadata = await sharp(icon).metadata();
    assert.equal(metadata.width, size);
    assert.equal(metadata.height, size);
    assert.equal(metadata.format, "png");
    const pixels = await sharp(icon).ensureAlpha().raw().toBuffer();
    const pixel = (x, y) => [...pixels.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
    assert.equal(pixel(size / 2, 0)[3], 0, "Padding must be transparent, not stretched logo pixels");
    assert.deepEqual(pixel(size / 2, size / 2), [255, 0, 0, 255], "Logo must remain visible and retain its colour");
  }
  const ico = readFileSync(resolve(root, outputs[0]));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1, "ICO type, not cursor");
  assert.equal(ico.readUInt16LE(4), 3);
  let end = 6 + 3 * 16;
  for (const [index, size] of [16, 32, 48].entries()) {
    const entry = 6 + index * 16;
    assert.equal(ico[entry], size);
    assert.equal(ico[entry + 1], size);
    const length = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    assert.equal(offset, end, "ICO entries must point to consecutive complete images");
    const image = await sharp(ico.subarray(offset, offset + length)).metadata();
    assert.equal(image.width, size);
    assert.equal(image.height, size);
    end += length;
  }
  assert.equal(end, ico.length);
  assert.deepEqual(readFileSync(resolve(root, "images/site/spmpz-logo.png")), original);
  const firstBuild = outputs.map(file => readFileSync(resolve(root, file)));
  assert.equal(build(root).status, 0);
  outputs.forEach((file, index) => assert.deepEqual(readFileSync(resolve(root, file)), firstBuild[index]));
});

test("favicon builder rejects an unsafe output before changing existing icons", async (t) => {
  const root = await fixture(t);
  writeFileSync(resolve(root, "favicon.ico"), "KEEP");
  const missing = resolve(root, "missing.png");
  symlinkSync(missing, resolve(root, outputs[1]));
  const result = build(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /symbolic link/);
  assert.equal(readFileSync(resolve(root, "favicon.ico"), "utf8"), "KEEP");
  assert.equal(existsSync(missing), false);
});
