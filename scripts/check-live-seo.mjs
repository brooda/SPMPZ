// Read-only production check. Run explicitly after publishing, not in offline unit tests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const origin = "https://spmpz.zamosc.pl";
const root = new URL("../", import.meta.url);
const pairs = JSON.parse(readFileSync(new URL("seo/pages.json", root), "utf8"));
const results = [];
async function check(label, fn) {
  try { await fn(); results.push({ label, pass: true }); }
  catch (error) { results.push({ label, pass: false, error: error.message }); }
}
const request = (url, options = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000), ...options });

for (const file of pairs.flatMap(Object.values)) {
  await check(file, async () => {
    const response = await request(`${origin}/${file === "index.html" ? "" : file}`);
    assert.equal(response.status, 200);
    assert.ok((await response.text()) === readFileSync(new URL(file, root), "utf8"), "Live HTML differs from tested local source");
  });
}
for (const file of ["robots.txt", "sitemap.xml", "favicon.ico", "images/site/favicon-96.png", "images/site/apple-touch-icon.png", ...[640, 960, 1280, 1920].map(size => `images/site/hero-zamosc-${size}.webp`)]) {
  await check(file, async () => {
    const response = await request(`${origin}/${file}`);
    assert.equal(response.status, 200);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(readFileSync(new URL(file, root))), "Live asset differs from local source");
  });
}
for (const [path, target] of [
  ["/", "/"], ["/about_pl.html?source=test", "/about_pl.html?source=test"],
  ["/index.html?source=test", "/?source=test"],
  ["/index_en.html", "/english.html"], ["/index_enn.html", "/english.html"],
  ["/en/index.html", "/english.html"], ["/o_nas.html", "/about_pl.html"],
  ["/Final%20report/file%23one.pdf", "/Final%20report/file%23one.pdf"],
  ["/seo%23test.html?x=1", "/seo%23test.html?x=1"],
  ["/x%2523.html", "/x%2523.html"], ["/x.html?q=%23abc", "/x.html?q=%23abc"],
]) {
  for (const source of ["http://spmpz.zamosc.pl", "http://www.spmpz.zamosc.pl", "https://www.spmpz.zamosc.pl"]) {
    await check(`${source}${path}`, async () => {
      const response = await request(`${source}${path}`);
      assert.equal(response.status, 301);
      assert.equal(response.headers.get("location"), `${origin}${target}`);
    });
  }
}
for (const path of ["/index.html", "/index_en.html", "/index_enn.html", "/en/index.html", "/o_nas.html"]) {
  await check(`canonical alias ${path}`, async () => {
    const response = await request(`${origin}${path}`);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), `${origin}${path === "/index.html" ? "/" : path === "/o_nas.html" ? "/about_pl.html" : "/english.html"}`);
  });
}
for (const [path, type] of [["/", "text/html"], ["/css/modern.css", "text/css"], ["/js/modern-site.mjs", "application/javascript"], ["/sitemap.xml", "application/xml"]]) {
  await check(`gzip and MIME ${path}`, async () => {
    const response = await request(`${origin}${path}`, { headers: { "Accept-Encoding": "gzip" } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-encoding"), "gzip");
    assert.ok(response.headers.get("content-type")?.startsWith(type));
  });
}
await check("real missing page is 404", async () => assert.equal((await request(`${origin}/seo-check-not-existing-20260911.html`)).status, 404));
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), results, passed: results.filter(r => r.pass).length, total: results.length }, null, 2));
if (results.some(r => !r.pass)) process.exitCode = 1;
