import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const script = new URL("../scripts/build-seo.mjs", import.meta.url);
const source = (language) => `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>Existing ${language} title</title><meta name="description" content="Existing ${language} description"><meta name="google-site-verification" content="preserve-verification"></head><body><h1>Keep this heading</h1><p>Keep all existing copy &amp; links.</p></body></html>`;

function fixture(t) {
  const root = mkdtempSync(resolve(tmpdir(), "spmpz-seo-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(resolve(root, "seo"));
  writeFileSync(resolve(root, "seo/pages.json"), JSON.stringify([
    { pl: "index.html", en: "english.html" },
    { pl: "about_pl.html", en: "about_en.html" },
  ]));
  for (const [language, files] of Object.entries({ pl: ["index.html", "about_pl.html"], en: ["english.html", "about_en.html"] })) {
    for (const file of files) writeFileSync(resolve(root, file), source(language));
  }
  return root;
}

function build(root) {
  return execFileSync(process.execPath, [script.pathname, "--root", root], { encoding: "utf8" });
}

test("build publishes canonical URLs and reciprocal language alternatives without changing approved copy", (t) => {
  const root = fixture(t);
  build(root);
  for (const [file, language, canonical] of [
    ["index.html", "pl", "https://spmpz.zamosc.pl/"],
    ["english.html", "en", "https://spmpz.zamosc.pl/english.html"],
    ["about_pl.html", "pl", "https://spmpz.zamosc.pl/about_pl.html"],
    ["about_en.html", "en", "https://spmpz.zamosc.pl/about_en.html"],
  ]) {
    const html = readFileSync(resolve(root, file), "utf8");
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
    assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1);
    assert.equal((html.match(/rel="alternate" hreflang=/g) ?? []).length, 2);
    assert.ok(html.includes(`<title>Existing ${language} title</title>`));
    assert.ok(html.includes(`content="Existing ${language} description"`));
    assert.ok(html.includes('content="preserve-verification"'));
    assert.equal(html.slice(html.indexOf("<body>")), source(language).slice(source(language).indexOf("<body>")));
    assert.ok(!html.includes("noindex"));
  }
  const about = readFileSync(resolve(root, "about_en.html"), "utf8");
  assert.ok(about.includes('hreflang="pl" href="https://spmpz.zamosc.pl/about_pl.html"'));
  assert.ok(about.includes('hreflang="en" href="https://spmpz.zamosc.pl/about_en.html"'));
});

test("sitemap uses only published canonical pages and robots points to its HTTPS URL", (t) => {
  const root = fixture(t);
  build(root);
  const sitemap = readFileSync(resolve(root, "sitemap.xml"), "utf8");
  assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), [
    "https://spmpz.zamosc.pl/", "https://spmpz.zamosc.pl/english.html",
    "https://spmpz.zamosc.pl/about_pl.html", "https://spmpz.zamosc.pl/about_en.html",
  ]);
  assert.ok(!sitemap.includes("lastmod"), "Do not invent modification dates");
  assert.equal(readFileSync(resolve(root, "robots.txt"), "utf8"), "User-agent: *\nAllow: /\n\nSitemap: https://spmpz.zamosc.pl/sitemap.xml\n");
});

test("metadata generation gives every language page the same local brand icons without duplicating them", (t) => {
  const root = fixture(t);
  build(root);
  build(root);
  for (const file of ["index.html", "english.html", "about_pl.html", "about_en.html"]) {
    const html = readFileSync(resolve(root, file), "utf8");
    const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/)[1];
    const icons = [...head.matchAll(/<link rel="icon"[^>]*>/g)].map(match => match[0]);
    assert.equal(icons.length, 2, file);
    assert.ok(icons.some(tag => tag.includes('href="favicon.ico"') && tag.includes('sizes="16x16 32x32 48x48"')));
    assert.ok(icons.some(tag => tag.includes('href="images/site/favicon-96.png"') && tag.includes('sizes="96x96"') && tag.includes('type="image/png"')));
    assert.ok(head.includes('<link rel="apple-touch-icon" sizes="180x180" href="images/site/apple-touch-icon.png">'));
  }
});

test("regeneration replaces managed metadata exactly once and preserves edits outside its block", (t) => {
  const root = fixture(t);
  build(root);
  const first = readFileSync(resolve(root, "index.html"), "utf8");
  build(root);
  assert.equal(readFileSync(resolve(root, "index.html"), "utf8"), first);
  const edited = first.replace("Existing pl title", "An approved &amp; updated title");
  writeFileSync(resolve(root, "index.html"), edited);
  build(root);
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.equal((html.match(/property="og:title"/g) ?? []).length, 1);
  assert.ok(html.includes('property="og:title" content="An approved &amp; updated title"'));
  const jsonld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(jsonld["@graph"].find((entry) => entry["@type"] === "Organization").url, "https://spmpz.zamosc.pl/");
});

test("preflight rejects missing or duplicate pages before changing existing files", (t) => {
  for (const invalid of [
    [{ pl: "index.html", en: "missing.html" }],
    [{ pl: "index.html", en: "english.html" }, { pl: "index.html", en: "about_en.html" }],
    [{ pl: "../outside.html", en: "english.html" }],
  ]) {
    const root = fixture(t);
    writeFileSync(resolve(root, "seo/pages.json"), JSON.stringify(invalid));
    writeFileSync(resolve(root, "robots.txt"), "KEEP");
    const result = spawnSync(process.execPath, [script.pathname, "--root", root], { encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.equal(readFileSync(resolve(root, "index.html"), "utf8"), source("pl"));
    assert.equal(readFileSync(resolve(root, "robots.txt"), "utf8"), "KEEP");
    assert.equal(existsSync(resolve(root, "sitemap.xml")), false);
  }
});

test("a page accidentally marked noindex cannot enter the production sitemap", (t) => {
  const root = fixture(t);
  writeFileSync(resolve(root, "about_pl.html"), source("pl").replace("</head>", '<meta name="robots" content="noindex, follow"></head>'));
  const result = spawnSync(process.execPath, [script.pathname, "--root", root], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /noindex/);
  assert.equal(existsSync(resolve(root, "sitemap.xml")), false);
});
