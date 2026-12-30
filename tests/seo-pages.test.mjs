import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pairs = JSON.parse(readFileSync(resolve(root, "seo/pages.json"), "utf8"));
const origin = "https://spmpz.zamosc.pl";
const url = (file) => `${origin}/${file === "index.html" ? "" : file}`;

test("all 16 published pages contain unique canonicals, reciprocal languages and consistent social metadata", () => {
  const urls = new Set();
  for (const pair of pairs) {
    for (const language of ["pl", "en"]) {
      const file = pair[language];
      const html = readFileSync(resolve(root, file), "utf8");
      const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/)[1];
      const canonical = [...head.matchAll(/<link rel="canonical" href="([^"]+)"/g)];
      assert.equal(canonical.length, 1, file);
      assert.equal(canonical[0][1], url(file));
      assert.ok(!urls.has(canonical[0][1]), file);
      urls.add(canonical[0][1]);
      for (const alternate of ["pl", "en"]) {
        assert.ok(head.includes(`<link rel="alternate" hreflang="${alternate}" href="${url(pair[alternate])}">`), file);
      }
      const title = head.match(/<title>([^<]+)<\/title>/)[1];
      assert.ok(head.includes(`<meta property="og:title" content="${title.replaceAll('"', "&quot;")}">`), file);
      assert.ok(head.includes(`<meta property="og:url" content="${url(file)}">`), file);
      assert.doesNotMatch(head, /content="[^"]*\bnoindex\b/);
    }
  }
  assert.equal(urls.size, 16, "No new content pages are included in this scope");
  const sitemap = readFileSync(resolve(root, "sitemap.xml"), "utf8");
  assert.deepEqual(new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])), urls);
  assert.equal([...sitemap.matchAll(/<loc>/g)].length, urls.size);
  assert.ok(readFileSync(resolve(root, "robots.txt"), "utf8").includes(`Sitemap: ${origin}/sitemap.xml`));
});

test("homepages expose valid organisation/site JSON-LD with existing local logo assets", () => {
  for (const file of ["index.html", "english.html"]) {
    const html = readFileSync(resolve(root, file), "utf8");
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    assert.equal(graph["@context"], "https://schema.org");
    const organization = graph["@graph"].find((entry) => entry["@type"] === "Organization");
    const website = graph["@graph"].find((entry) => entry["@type"] === "WebSite");
    assert.equal(organization.url, `${origin}/`);
    assert.equal(website.publisher["@id"], organization["@id"]);
    assert.ok(existsSync(resolve(root, new URL(organization.logo).pathname.slice(1))));
  }
});

test("responsive images are synchronized byte-for-byte to the existing preview", () => {
  for (const width of [640, 960, 1280, 1920]) {
    const file = `images/site/hero-zamosc-${width}.webp`;
    assert.deepEqual(readFileSync(resolve(root, file)), readFileSync(resolve(root, "sites-preview/public/spmpz", file)));
  }
});
