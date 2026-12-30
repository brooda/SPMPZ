import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../.htaccess", import.meta.url), "utf8");

test("canonical redirects are domain-scoped and preserve escaped request paths", () => {
  assert.match(config, /RewriteCond %\{HTTP_HOST\} \^\(www\\\.\)\?spmpz\\\.zamosc\\\.pl\$/);
  assert.match(config, /RewriteCond %\{HTTPS\} !=on \[OR\]/);
  // Escaping is covered by the real Apache test and scripts/check-live-seo.mjs on LiteSpeed.
});

test("historical aliases have permanent redirects and DirectoryIndex cannot loop", () => {
  assert.match(config, /RewriteRule \^\(\?:index_en\|index_enn\|en\/index\)\\\.html\$ https:\/\/spmpz\.zamosc\.pl\/english\.html \[R=301,L\]/);
  assert.match(config, /RewriteRule \^o_nas\\\.html\$ https:\/\/spmpz\.zamosc\.pl\/about_pl\.html \[R=301,L\]/);
  assert.match(config, /RewriteCond %\{THE_REQUEST\} .*index\\\.html/);
  assert.match(config, /RewriteRule \^index\\\.html\$ https:\/\/spmpz\.zamosc\.pl\/ \[R=301,L\]/);
});

test("text assets support compression without overriding existing PHP or module MIME settings", () => {
  assert.match(config, /AddOutputFilterByType DEFLATE[^\n]*text\/html[^\n]*text\/css[^\n]*application\/javascript/);
  assert.match(config, /AddHandler application\/x-httpd-php55 php/);
  assert.match(config, /AddType application\/javascript \.mjs/);
});
