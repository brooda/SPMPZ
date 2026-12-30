import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { setTimeout as delay } from "node:timers/promises";

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}

// Exercise the real Apache modules on macOS; portable static checks also run on other platforms.
test("real Apache serves canonical HTTPS and redirects aliases without loops or broken escaping", {
  skip: !existsSync("/usr/sbin/httpd") || !existsSync("/usr/libexec/apache2/mod_ssl.so"),
  timeout: 15000,
}, async (t) => {
  const root = mkdtempSync(resolve(tmpdir(), "spmpz-apache-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const docroot = resolve(root, "public");
  mkdirSync(docroot);
  const source = readFileSync(new URL("../.htaccess", import.meta.url), "utf8");
  // This test server has no PHP module. All production SEO/MIME/compression rules remain verbatim.
  writeFileSync(resolve(docroot, ".htaccess"), source.replace(/^php_value .+\n/gm, ""));
  writeFileSync(resolve(docroot, "index.html"), "<!doctype html><title>Fixture</title>" + "fixture ".repeat(1000));
  writeFileSync(resolve(docroot, "about_pl.html"), "About fixture");
  writeFileSync(resolve(docroot, "english.html"), "English fixture");
  writeFileSync(resolve(docroot, "module.mjs"), "export const fixture = true;");
  const certificate = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", resolve(root, "key.pem"), "-out", resolve(root, "cert.pem"), "-days", "1", "-subj", "/CN=localhost"], { encoding: "utf8" });
  assert.equal(certificate.status, 0, certificate.stderr);
  const plainPort = await freePort();
  let securePort = await freePort();
  while (securePort === plainPort) securePort = await freePort();
  const modules = ["mpm_event", "unixd", "authz_core", "mime", "dir", "rewrite", "ssl", "socache_shmcb", "filter", "deflate"];
  const config = [
    `ServerRoot "${root}"`, `PidFile "${root}/httpd.pid"`, `ErrorLog "${root}/error.log"`,
    ...modules.map((name) => `LoadModule ${name}_module /usr/libexec/apache2/mod_${name}.so`),
    `Listen 127.0.0.1:${plainPort}`, `Listen 127.0.0.1:${securePort}`, "ServerName spmpz.zamosc.pl",
    "TypesConfig /dev/null", "AddType text/html .html", "DirectoryIndex index.html",
    `DocumentRoot "${docroot}"`, `<Directory "${docroot}">`, "AllowOverride All", "Require all granted", "</Directory>",
    `<VirtualHost 127.0.0.1:${securePort}>`, "SSLEngine on",
    `SSLCertificateFile "${root}/cert.pem"`, `SSLCertificateKeyFile "${root}/key.pem"`, "</VirtualHost>",
  ].join("\n");
  const configPath = resolve(root, "httpd.conf");
  writeFileSync(configPath, config);
  const syntax = spawnSync("/usr/sbin/httpd", ["-t", "-f", configPath], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  const server = spawn("/usr/sbin/httpd", ["-f", configPath, "-DFOREGROUND"], { stdio: "ignore" });
  t.after(async () => {
    if (server.exitCode === null) {
      const closed = once(server, "exit");
      server.kill("SIGTERM");
      await closed;
    }
  });
  function request(path, { secure = true, host = "spmpz.zamosc.pl", compressed = false } = {}) {
    return new Promise((done, reject) => {
      const client = secure ? https : http;
      const req = client.get({
        host: "127.0.0.1", port: secure ? securePort : plainPort, path, agent: false,
        // Only this ephemeral loopback fixture uses its own self-signed test certificate.
        ...(secure ? { rejectUnauthorized: false } : {}),
        headers: { Host: host, ...(compressed ? { "Accept-Encoding": "gzip" } : {}) },
      }, (res) => {
        res.resume();
        res.on("end", () => done({ status: res.statusCode, headers: res.headers }));
      });
      req.on("error", reject);
      req.setTimeout(2000, () => req.destroy(new Error("Local Apache test timed out")));
    });
  }
  let ready = false;
  for (let attempt = 0; attempt < 60 && !ready; attempt++) {
    try { await request("/", { secure: false }); ready = true; }
    catch { await delay(25); }
  }
  assert.ok(ready, existsSync(resolve(root, "error.log")) ? readFileSync(resolve(root, "error.log"), "utf8") : "Apache did not start");
  assert.equal((await request("/")).status, 200, "DirectoryIndex must not redirect canonical /");
  assert.equal((await request("/about_pl.html")).status, 200);
  assert.equal((await request("/missing-page.html")).status, 404);
  assert.equal((await request("/", { secure: false, host: "localhost" })).status, 200, "Local preview must remain local");
  assert.match((await request("/module.mjs")).headers["content-type"], /application\/javascript/);
  assert.equal((await request("/", { compressed: true })).headers["content-encoding"], "gzip");
  for (const [path, target] of [
    ["/", "/"], ["/about_pl.html?source=test", "/about_pl.html?source=test"],
    ["/Final%20report/file%23one.pdf", "/Final%20report/file%23one.pdf"],
    ["/seo%23test.html?x=1", "/seo%23test.html?x=1"],
    ["/x%2523.html", "/x%2523.html"], ["/x.html?q=%23abc", "/x.html?q=%23abc"],
    ["/index.html?source=test", "/?source=test"],
    ["/index_en.html", "/english.html"], ["/index_enn.html", "/english.html"],
    ["/en/index.html", "/english.html"], ["/o_nas.html", "/about_pl.html"],
  ]) {
    for (const options of [{ secure: false }, { secure: false, host: "www.spmpz.zamosc.pl" }, { host: "www.spmpz.zamosc.pl" }]) {
      const result = await request(path, options);
      assert.equal(result.status, 301, JSON.stringify({ path, options, result }));
      assert.equal(result.headers.location, `https://spmpz.zamosc.pl${target}`);
    }
  }
});
