import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const siteOrigin = "https://spmpz.zamosc.pl";
const start = "<!-- spmpz-seo:start -->";
const end = "<!-- spmpz-seo:end -->";
const canonicalUrl = (file) => `${siteOrigin}/${file === "index.html" ? "" : file}`;
const decode = (text) => text.replace(/&(?:amp|quot|apos|lt|gt);|&#(?:\d+|x[0-9a-f]+);/gi, (entity) => {
  const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
  if (entity.startsWith("&#")) {
    const hex = entity[2].toLowerCase() === "x";
    const number = parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
  }
  return named[entity.toLowerCase()] ?? entity;
});
const escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const attr = (tag, name) => decode(tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i"))?.[2] ?? "");

function cleanHead(html, file) {
  const match = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  if (!match) throw new Error(`${file}: missing head`);
  let head = match[1];
  if (head.includes(start) !== head.includes(end)) throw new Error(`${file}: incomplete SEO markers`);
  head = head.replace(/\s*<!-- spmpz-seo:start -->[\s\S]*?<!-- spmpz-seo:end -->\s*/g, "");
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    if (/^(?:robots|googlebot)$/i.test(attr(tag, "name")) && /\b(?:noindex|none)\b/i.test(attr(tag, "content"))) {
      throw new Error(`${file}: noindex page cannot be published in the sitemap`);
    }
  }
  if (/<link\b[^>]*rel\s*=\s*["']canonical["']/i.test(head)) {
    throw new Error(`${file}: canonical outside the managed SEO block; review it before generating another`);
  }
  return { match, head };
}

function metadata(page, pair, head) {
  const title = decode(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const descriptionTag = (head.match(/<meta\b[^>]*>/gi) ?? []).find((tag) => attr(tag, "name").toLowerCase() === "description");
  const description = attr(descriptionTag ?? "", "content");
  if (!title || !description) throw new Error(`${page.file}: title and description are required; approved copy must already be present`);
  const url = canonicalUrl(page.file);
  const locale = page.language === "pl" ? "pl_PL" : "en_GB";
  const lines = [
    start,
    '<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">',
    '<link rel="icon" type="image/png" sizes="96x96" href="images/site/favicon-96.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="images/site/apple-touch-icon.png">',
    `<link rel="canonical" href="${url}">`,
    `<link rel="alternate" hreflang="pl" href="${canonicalUrl(pair.pl)}">`,
    `<link rel="alternate" hreflang="en" href="${canonicalUrl(pair.en)}">`,
    '<meta name="robots" content="index, follow, max-image-preview:large">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="SPMPZ">',
    `<meta property="og:locale" content="${locale}">`,
    `<meta property="og:locale:alternate" content="${page.language === "pl" ? "en_GB" : "pl_PL"}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:image" content="${siteOrigin}/images/site/hero-zamosc.jpg">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escape(title)}">`,
    `<meta name="twitter:description" content="${escape(description)}">`,
    `<meta name="twitter:image" content="${siteOrigin}/images/site/hero-zamosc.jpg">`,
  ];
  if (page.file === "index.html" || page.file === "english.html") {
    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization", "@id": `${siteOrigin}/#organization`,
          name: "Stowarzyszenie Przyjaciół Miast Partnerskich Zamościa", alternateName: "SPMPZ",
          url: `${siteOrigin}/`, logo: `${siteOrigin}/images/site/spmpz-logo.png`,
        },
        {
          "@type": "WebSite", "@id": `${siteOrigin}/#website`,
          url: `${siteOrigin}/`, name: "SPMPZ", alternateName: "Stowarzyszenie Przyjaciół Miast Partnerskich Zamościa",
          inLanguage: ["pl", "en"], publisher: { "@id": `${siteOrigin}/#organization` },
        },
      ],
    };
    lines.push(`<script type="application/ld+json">${JSON.stringify(graph).replaceAll("<", "\\u003c")}</script>`);
  }
  lines.push(end);
  return lines.join("\n    ");
}

export function buildSeo({ root = projectRoot } = {}) {
  const resolvedRoot = resolve(root);
  const pairs = JSON.parse(readFileSync(resolve(resolvedRoot, "seo/pages.json"), "utf8"));
  if (!Array.isArray(pairs) || pairs.length === 0) throw new Error("SEO page registry must contain language pairs");
  const pages = [];
  const seen = new Set();
  // Validate the complete input before any write, so an invalid pair cannot leave a partial build.
  for (const pair of pairs) {
    for (const language of ["pl", "en"]) {
      const file = pair?.[language];
      if (typeof file !== "string" || !/^[a-z0-9_]+\.html$/.test(file)) throw new Error(`Invalid SEO page path: ${file}`);
      if (seen.has(file)) throw new Error(`Duplicate SEO page: ${file}`);
      seen.add(file);
      const path = resolve(resolvedRoot, file);
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`SEO source must be a regular file: ${file}`);
      const html = readFileSync(path, "utf8");
      const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
      if (attr(htmlTag, "lang") !== language) throw new Error(`${file}: expected language ${language}`);
      const { match, head } = cleanHead(html, file);
      const block = metadata({ file, language }, pair, head);
      const opening = match[0].slice(0, match[0].indexOf(">") + 1);
      const replacement = `${opening}${head.trimEnd()}\n    ${block}\n  </head>`;
      pages.push({ path, file, html: html.replace(match[0], () => replacement) });
    }
  }
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `  <url><loc>${canonicalUrl(page.file)}</loc></url>`).join("\n")}\n</urlset>\n`;
  for (const page of pages) writeFileSync(page.path, page.html);
  writeFileSync(resolve(resolvedRoot, "sitemap.xml"), sitemap);
  writeFileSync(resolve(resolvedRoot, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`);
  return { pages: pages.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootIndex = process.argv.indexOf("--root");
  if (rootIndex >= 0 && !process.argv[rootIndex + 1]) throw new Error("--root requires a directory");
  const result = buildSeo({ root: rootIndex >= 0 ? process.argv[rootIndex + 1] : projectRoot });
  console.log(`Prepared SEO for ${result.pages} existing pages; sitemap.xml and robots.txt generated.`);
}
