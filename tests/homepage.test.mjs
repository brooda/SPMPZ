import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const englishHtml = readFileSync(resolve(root, "english.html"), "utf8");
const cssPath = resolve(root, "css/modern.css");

const section = (document, id, nextId) => {
  const match = document.match(
    new RegExp(`<section[^>]+id=["']${id}["'][\\s\\S]*?(?=<section[^>]+id=["']${nextId}["'])`),
  );
  assert.ok(match, `Missing section #${id}`);
  return match[0];
};

test("homepage exposes the agreed sections and current lead story", () => {
  for (const id of [
    "aktualnosci",
    "partnerzy",
    "projekty",
    "o-nas",
    "kontakt",
    "nav-toggle",
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }

  for (const phrase of [
    "Twin Green",
    "24 sierpnia 2026",
    "Polski",
    "Niemiec",
    "Włoch",
    "Wielkiej Brytanii",
    "Belgii",
    "Hiszpanii",
    "Węgier",
  ]) {
    assert.match(html, new RegExp(phrase, "i"));
  }

  for (const source of [
    "https://www.facebook.com/share/p/198Uct8a7r/",
    "https://www.facebook.com/share/p/18qQkk54jS/",
    "https://www.zamojska.pl/artykul/6268%2Czamosc-gospodarzem-miedzynarodowego-spotkania-o-transformacji-energetycznej",
    "https://www.kronikatygodnia.pl/artykul/55329%2Czamosc-gospodarzem-europejskiego-projektu-ekologicznego-twin-green",
  ]) {
    assert.ok(html.includes(source), `Missing source: ${source}`);
  }
});

test("news presents the current meetings and the project summary without mixing in the project archive", () => {
  for (const [document, label] of [
    [html, "Polish"],
    [englishHtml, "English"],
  ]) {
    const news = section(document, "aktualnosci", "partnerzy");
    assert.match(news, /Twin Green/i, `${label} news is missing Twin Green`);
    const articles = [...news.matchAll(/<article\b[^>]*data-news-story="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
    assert.deepEqual(articles.map(match => match[1]), ["twin-green-summary-2026", "twin-green-2026", "youth-for-europe-2026"]);
    assert.deepEqual(articles.map(match => match[2].match(/class="(?:story-|year-summary__)number"[^>]*>(\d\d)</)?.[1]), ["01", "02", "03"]);
    assert.match(articles[1][2], /gallery:twin-green-2026:start/);
    assert.match(articles[2][2], /Youth for Europe/);
    assert.match(articles[2][2], /datetime="2026-08"/);
    assert.match(articles[2][2], /gallery:youth-for-europe-2026:start/);
    assert.doesNotMatch(articles[2][2], /gallery:twin-green|kronikatygodnia|zamojska\.pl/);
    assert.doesNotMatch(
      news,
      /archive-stream|report_22\/report\.pdf|migration_project_|projects_history_/i,
      `${label} news mixes current and earlier work`,
    );
  }
});

test("Twin Green year summary leads the news with logos, statistics and a stable anchor", () => {
  for (const [document, title, facts] of [
    [html, "Projekt Twin Green – podsumowanie roku", ["Partnerschaftsring Braunfels e.V.", "od 11 do 15 czerwca 2026", "od 20 do 24 sierpnia 2026"]],
    [englishHtml, "The Twin Green project – a review of the year", ["Partnerschaftsring Braunfels e.V.", "from 11th to 15th June 2026", "from 20th to 24th August, 2026"]],
  ]) {
    assert.equal([...document.matchAll(/id="twin-green-2026"/g)].length, 1, "The shareable anchor must be unique");
    const article = document.match(/<article\b[^>]*id="twin-green-2026"[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article?.includes(title));
    for (const fact of facts) assert.ok(article.includes(fact), `Missing fact: ${fact}`);
    for (const logo of ["funded-by-the-eu.png", "twin-green-zamosc.webp"]) {
      assert.ok(article.includes(`images/projects/twin-green/${logo}`));
      assert.ok(existsSync(resolve(root, `images/projects/twin-green/${logo}`)));
    }
    const sheets = [...article.matchAll(/<table>([\s\S]*?)<\/table>/g)].map(match => match[1]);
    assert.equal(sheets.length, 2);
    const figures = sheets.map(sheet => [...sheet.match(/<tbody class="event-sheet__participants">([\s\S]*?)<\/tbody>/)[1].matchAll(/<th scope="row">[^<]+<\/th><td>(\d+)<\/td>/g)].map(([, value]) => Number(value)));
    // Published exactly as in the submitted sheets; the figures are not recalculated.
    assert.deepEqual(figures, [[51, 38, 0, 6, 4, 15, 53, 3, 4, 4, 89, 7], [47, 34, 0, 52, 6, 4, 6, 4, 5, 77, 6]]);
    assert.deepEqual(sheets.map(sheet => sheet.match(/<div>([\s\S]*?)<\/div>/)[1].match(/<p>/g).length), [4, 11]);
    for (const sheet of sheets) assert.match(sheet, /<caption>\s*<h4 id="[^"]+">(?:<span lang="en">)?Event Description Sheet/);
    for (const pic of ["948138335", "868552939", "101249598"]) assert.ok(article.includes(pic));
    assert.doesNotMatch(article, /<details|Ref\. Ares|HISTORY OF CHANGES/i);
    assert.match(article, /<a class="year-summary__more" href="https:\/\/www\.twintowns\.eu\/twingreen\/" target="_blank" rel="noopener noreferrer">/);
    assert.doesNotMatch(article, /\.pdf/);
  }
});

test("Youth for Europe preserves the complete supplied account in Polish and English", () => {
  for (const [document, phrases] of [
    [html, ["Youth for Europe w Zamościu", "pierwszym tygodniu sierpnia 2026 roku", "dwudziestu", "siedmiu", "Wieprz", "Paintball Kontra", "Szewni Dolnej", "Zamojskiego Klubu Golfowego", "Skarbiec Wina", "Zamojskiej Akademii Kultury", "Zamojskiego Domu Kultury", "Rafała Zwolaka", "bardzo udane"]],
    [englishHtml, ["Youth for Europe in Zamość", "first week of August 2026", "twenty", "seven", "Wieprz", "Paintball Kontra", "Szewnia Dolna", "Zamość Golf Club", "Skarbiec Wina", "Zamość Academy of Culture", "Zamość Cultural Centre", "Rafał Zwolak", "great success"]],
  ]) {
    const article = document.match(/<article\b[^>]*data-news-story="youth-for-europe-2026"[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article, "Missing current youth meeting article");
    for (const phrase of phrases) assert.ok(article.includes(phrase), `Missing detail: ${phrase}`);
    assert.doesNotMatch(article, /spotkania,,|bieżącego roku/);
    assert.equal([...article.matchAll(/<p(?: class="story-intro")?>/g)].length, 8, "Banner and all seven account paragraphs remain available");
  }
});

test("Youth for Europe lists every partner organisation and links only those with a working site", () => {
  const linked = [
    ["Comité des Jumelages de Bagnols-sur-Cèze", "https://jumelagesbagnols.wixsite.com/jumelages/accueil"],
    ["Partnerschaftsring der Stadt Braunfels", "https://www.partnerschaftsring-braunfels.de/"],
    ["Associació Municipal d’Agermanament de Carcaixent", "https://www.facebook.com/Associaci%C3%B3-Municipal-dAgermanament-de-Carcaixent-115559442115602"],
    ["Comité voor Internationale Samenwerking (CIS Eeklo)", "https://www.facebook.com/CISEeklo/"],
    ["Newbury Twin Town Association", "https://www.facebook.com/p/Newbury-Twin-Town-Association-100067586764467/"],
    ["Comitato comunale per i Gemellaggi di Feltre", "https://www.twintowns.eu/feltre/"],
    ["Testvérvárosi Egyesület Kiskunfélegyháza", "https://www.twintowns.eu/kiskunfelegyhaza/"],
  ];
  const plain = ["Stowarzyszenie Przyjaciół Miast Partnerskich Zamościa"];

  for (const document of [html, englishHtml]) {
    const list = document.match(/<div class="organisation-list" data-partner-organisations>([\s\S]*?)<\/div>/)?.[1];
    assert.ok(list, "Missing partner organisation list");
    const items = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => match[1]);
    assert.equal(items.length, 8);
    for (const [name, url] of linked) {
      const item = items.find(value => value.includes(`>${name}</strong>`));
      assert.ok(item?.includes(`<a href="${url}" target="_blank" rel="noopener noreferrer">`), `Wrong link: ${name}`);
    }
    for (const name of plain) {
      const item = items.find(value => value.includes(`>${name}</strong>`));
      assert.ok(item, `Missing organisation: ${name}`);
      assert.doesNotMatch(item, /<a\b/);
    }
  }
});

test("Twin Green exposes the complete compact gallery in both languages", () => {
  const twinGreen = document => {
    const article = section(document, "aktualnosci", "partnerzy")
      .match(/<article\b[^>]*data-news-story="twin-green-2026"[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article, "Twin Green must retain its own article and gallery");
    return article;
  };
  const polishNews = twinGreen(html);
  const englishNews = twinGreen(englishHtml);

  for (const [news, language] of [[polishNews, "Polish"], [englishNews, "English"]]) {
    assert.equal([...news.matchAll(/data-gallery-item/g)].length, 35, `${language} gallery must contain all 35 distinct photos`);
    assert.match(news, /data-meeting-gallery="twin-green-2026"/);
    assert.match(news, /class="meeting-gallery__teaser"/);
    assert.match(news, /<dialog class="gallery-lightbox" data-gallery-dialog/);
    assert.doesNotMatch(news, /Zdjęcia — wkrótce|Photos — coming soon/);

    for (const id of ["uczestnicy", "program", "geotermia", "pgk", "wystapienie", "dyskusja"]) {
      assert.match(news, new RegExp(`images/meetings/twin-green-2026/${id}-large\\.webp`));
      assert.equal(existsSync(resolve(root, `images/meetings/twin-green-2026/${id}-large.webp`)), true);
    }
    assert.match(news, /images\/meetings\/twin-green-2026\/uczestnicy-thumb\.webp/);
    assert.equal([...news.matchAll(/-thumb\.webp/g)].length, 1, `${language} gallery must show one thumbnail`);
  }

  assert.equal(existsSync(resolve(root, "images/meetings/twin-green-2026/uczestnicy-thumb.webp")), true);
  for (const id of ["program", "geotermia", "pgk", "wystapienie", "dyskusja"]) {
    assert.equal(existsSync(resolve(root, `images/meetings/twin-green-2026/${id}-thumb.webp`)), false);
  }

  assert.match(polishNews, /<h3 id="gallery-twin-green-2026-title">Galeria zdjęć<\/h3>/);
  assert.match(polishNews, /Zobacz galerię/);
  assert.match(englishNews, /<h3 id="gallery-twin-green-2026-title">Photo gallery<\/h3>/);
  assert.match(englishNews, /View gallery/);
});

test("partner map story leads with people rather than organisation counts", () => {
  const polishPartners = section(html, "partnerzy", "projekty");
  const englishPartners = section(englishHtml, "partnerzy", "projekty");

  assert.match(
    polishPartners,
    /<h2 id="partners-title">Na mapie dzielą je kilometry\. Łączą je ludzie\.<\/h2>/,
  );
  assert.doesNotMatch(polishPartners, /<h2 id="partners-title">Miasta nie tylko na mapie<\/h2>/);
  assert.doesNotMatch(polishPartners, /<h3>Na mapie dzielą je kilometry\. Łączą je ludzie\.<\/h3>/);
  assert.doesNotMatch(polishPartners, /Siedem miast\. Osiem organizacji przy wspólnym stole\./);

  assert.match(
    englishPartners,
    /<h2 id="partners-title">Kilometres apart on the map\. Brought together by people\.<\/h2>/,
  );
  assert.doesNotMatch(
    englishPartners,
    /<h3>Kilometres apart on the map\. Brought together by people\.<\/h3>/,
  );
  assert.doesNotMatch(englishPartners, /Seven towns\. Eight organisations around one table\./);
});

test("earlier work is collected once below the projects heading without calling it an archive", () => {
  const polishProjects = section(html, "projekty", "o-nas");
  const englishProjects = section(englishHtml, "projekty", "o-nas");

  assert.match(polishProjects, /data-past-projects/);
  assert.match(polishProjects, /Z wcześniejszych lat/i);
  assert.doesNotMatch(polishProjects, /archiw/i);

  assert.match(englishProjects, /data-past-projects/);
  assert.match(englishProjects, /From earlier years/i);
  assert.doesNotMatch(englishProjects, /archive/i);

  for (const target of [
    "report_22/report.pdf",
    "migration_project_pl.html",
    "projects_history_pl.html",
    "weaving_pl.html",
  ]) {
    assert.ok(polishProjects.includes(target), `Polish earlier work is missing ${target}`);
  }

  for (const target of [
    "report_22/report.pdf",
    "migration_project_en.html",
    "projects_history_en.html",
    "weaving.html",
  ]) {
    assert.ok(englishProjects.includes(target), `English earlier work is missing ${target}`);
  }
});

test("past projects use compact text-only rows", () => {
  const css = readFileSync(cssPath, "utf8");

  for (const [document, label] of [
    [html, "Polish"],
    [englishHtml, "English"],
  ]) {
    const projects = section(document, "projekty", "o-nas");
    assert.doesNotMatch(projects, /project-chapter--image|<img\b/i, `${label} projects still use background photography`);
    assert.equal(
      [...projects.matchAll(/<article class="project-chapter">/g)].length,
      6,
      `${label} projects are not a uniform text list`,
    );
  }

  assert.match(
    css,
    /\.project-stream\[data-past-projects\] \.project-chapter\s*\{[^}]*padding-block:\s*clamp\(14px,\s*1\.6vw,\s*22px\)[^}]*grid-template-columns:\s*3\.25rem\s+minmax\(11rem,\s*0\.7fr\)\s+minmax\(0,\s*1\.3fr\)\s+auto/s,
  );
});

test("homepage uses secure external resources", () => {
  assert.doesNotMatch(html, /(?:src|href)=["']http:\/\//i);
});

test("homepage local links and images point to existing files", () => {
  const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)]
    .map((match) => match[1])
    .filter((value) => !/^(?:https?:|mailto:|#)/i.test(value));

  for (const reference of references) {
    const relativePath = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
    assert.equal(existsSync(resolve(root, relativePath)), true, `Missing local file: ${relativePath}`);
  }
});

test("the top anchor is independent from the sticky header", () => {
  assert.match(html, /<div class="page-top" id="top"/);
  assert.doesNotMatch(html, /<header[^>]+id="top"/);
});

test("only the Polish homepage uses the compact hero title", () => {
  assert.match(html, /<h1[^>]+class="hero-title--compact"[^>]*>Zamość bliżej Europy\./);
  assert.doesNotMatch(englishHtml, /hero-title--compact/);

  const css = readFileSync(cssPath, "utf8");
  const desktopMax = css.match(
    /\.hero__copy h1\.hero-title--compact\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s,
  );
  const mobileMax = css.match(
    /@media\s*\(max-width:\s*680px\)[\s\S]*?\.hero__copy h1\.hero-title--compact\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/,
  );

  assert.ok(desktopMax, "Missing compact homepage title scale");
  assert.ok(mobileMax, "Missing mobile compact homepage title scale");
  assert.ok(Number(desktopMax[1]) <= 3.25, "Compact homepage title is too large on desktop");
  assert.ok(Number(mobileMax[1]) <= 2.8, "Compact homepage title is too large on mobile");
});

test("sitewide headings stay within an editorial scale", () => {
  const css = readFileSync(cssPath, "utf8");
  const headingCaps = [
    [/(?:^|\n)h1\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 3.6, "h1"],
    [/(?:^|\n)h2\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 2.75, "h2"],
    [/(?:^|\n)h3\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 1.7, "h3"],
    [/\.page-hero h1\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 4.75, "page hero"],
    [/\.page-hero__index\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 12, "decorative page number"],
    [/\.social-strip p,\s*\.page-cta h2\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/s, 2.75, "call to action"],
    [/@media\s*\(max-width:\s*680px\)[\s\S]*?\.hero__copy h1\s*\{[^}]*font-size:\s*clamp\([^,]+,[^,]+,\s*([\d.]+)rem\)/, 3.1, "mobile homepage hero"],
  ];

  for (const [pattern, cap, label] of headingCaps) {
    const match = css.match(pattern);
    assert.ok(match, `Missing ${label} scale`);
    assert.ok(Number(match[1]) <= cap, `${label} exceeds ${cap}rem`);
  }
});

test("stylesheet defines the Europe design and accessibility adaptations", () => {
  assert.equal(existsSync(cssPath), true, "Modern stylesheet is missing");
  const css = readFileSync(cssPath, "utf8");

  for (const pattern of [
    /html\[data-variant=["']d["']\]/,
    /@media\s*\([^)]*max-width/,
    /:focus-visible/,
    /prefers-reduced-motion:\s*reduce/,
  ]) {
    assert.match(css, pattern);
  }
});

test("Europe follows the Genesio MD3 token model", () => {
  const css = readFileSync(cssPath, "utf8");

  for (const token of [
    "--md-sys-shape-corner-medium",
    "--md-sys-shape-corner-large",
    "--md-sys-spacing-4",
    "--md-sys-motion-easing-standard",
    "--md-sys-typescale-font-family-headline",
    "--md-sys-color-surface-container",
    "--md-sys-elevation-2",
  ]) {
    assert.ok(css.includes(token), `Missing Genesio token: ${token}`);
  }

  assert.match(css, /html\[data-variant=["']d["']\][\s\S]*--md-sys-color-primary:\s*#9b302d/i);
  assert.match(css, /html\[data-variant=["']d["']\][\s\S]*--md-sys-color-secondary:\s*#966613/i);
  assert.doesNotMatch(css, /#b3312d|#ff6b4a|#c7f36b/i);
  assert.doesNotMatch(html, /variant-picker|data-variant-choice|id="variant-[a-d]"/);
});

test("the Twin Green story keeps its green background in every visual variant", () => {
  const css = readFileSync(cssPath, "utf8");

  assert.match(
    css,
    /--twin-green-background:\s*linear-gradient\([^;]*#0e5c40[^;]*#176b4d[^;]*#2b8262[^;]*\)/i,
  );
  assert.match(
    css,
    /\.lead-story__visual\s*\{[^}]*background:\s*var\(--twin-green-background\)/i,
  );
});
