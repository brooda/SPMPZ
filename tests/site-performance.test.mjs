import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");

test("hero variants keep aspect ratio and are smaller than the original", async (t) => {
  const fixture = mkdtempSync(resolve(tmpdir(), "spmpz-images-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const directory = resolve(fixture, "images/site");
  mkdirSync(directory, { recursive: true });
  copyFileSync(resolve(root, "images/site/hero-zamosc.jpg"), resolve(directory, "hero-zamosc.jpg"));
  const result = spawnSync(process.execPath, [resolve(root, "scripts/optimize-site-images.mjs"), "--root", fixture], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  for (const width of [640, 960, 1280, 1920]) {
    const file = resolve(directory, `hero-zamosc-${width}.webp`);
    const metadata = await sharp(file).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, width);
    assert.ok(Math.abs(metadata.height - width * 2 / 3) < 1);
    assert.ok(statSync(file).size < statSync(resolve(directory, "hero-zamosc.jpg")).size * 0.7);
  }
});

test("both homepages prioritize responsive hero images without lazy-loading them", () => {
  for (const page of ["index.html", "english.html"]) {
    const html = readFileSync(resolve(root, page), "utf8");
    const hero = html.match(/<img\b[^>]*src="images\/site\/hero-zamosc[^>]*>/)?.[0];
    assert.ok(hero, page);
    assert.match(hero, /srcset="[^"]*hero-zamosc-640\.webp 640w[^"]*hero-zamosc-1920\.webp 1920w"/);
    assert.match(hero, /sizes="[^"]+"/);
    assert.match(hero, /fetchpriority="high"/);
    assert.doesNotMatch(hero, /loading="lazy"/);
  }
});
