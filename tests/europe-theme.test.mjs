import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylesheet = readFileSync(path.join(root, "css", "modern.css"), "utf8");

const contentPages = [
  "index.html",
  "english.html",
  "about_pl.html",
  "about_en.html",
  "contact_pl.html",
  "contact_en.html",
  "migration_project_pl.html",
  "migration_project_en.html",
  "partners_pl.html",
  "partners_en.html",
  "projects_pl.html",
  "projects_en.html",
  "projects_history_pl.html",
  "projects_history_en.html",
  "weaving_pl.html",
  "weaving.html",
];

test("every content page presents Europe without a theme switch", () => {
  for (const filename of contentPages) {
    const html = readFileSync(path.join(root, filename), "utf8");
    assert.match(html, /<html\s+lang="(?:pl|en)"\s+data-variant="d">/, filename);
    assert.match(html, /<meta name="theme-color" content="#f8ecdf">/, filename);
    assert.doesNotMatch(html, /variant-picker|data-variant-choice|id="variant-[a-d]"/, filename);
  }
});

test("Europe layers remain in document flow with a calmer mobile overlap", () => {
  assert.match(stylesheet, /--stage-overlap:\s*clamp\(56px,\s*8vw,\s*110px\)/);
  assert.match(stylesheet, /#main-content\s*\{[^}]*isolation:\s*isolate/s);
  assert.match(
    stylesheet,
    /#main-content\s*>\s*:is\(\.section,[^)]*\.page-section[^)]*\)\s*\{[^}]*position:\s*relative[^}]*margin-top:\s*calc\(var\(--stage-overlap\)\s*\*\s*-1\)[^}]*border-radius:[^}]*box-shadow:/s,
  );
  assert.match(stylesheet, /@media\s*\(max-width:\s*680px\)[\s\S]*?--stage-overlap:\s*32px/);
});

function colorChannels(literal) {
  if (literal.startsWith("#")) {
    return [
      Number.parseInt(literal.slice(1, 3), 16),
      Number.parseInt(literal.slice(3, 5), 16),
      Number.parseInt(literal.slice(5, 7), 16),
    ];
  }

  return literal
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number);
}

function hasGreenHue(literal) {
  const [red, green, blue] = colorChannels(literal).map((channel) => channel / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const chroma = max - min;
  if (chroma < 0.04) return false;

  let hue;
  if (max === red) hue = 60 * (((green - blue) / chroma) % 6);
  else if (max === green) hue = 60 * ((blue - red) / chroma + 2);
  else hue = 60 * ((red - green) / chroma + 4);
  if (hue < 0) hue += 360;

  return hue >= 70 && hue <= 190;
}

test("Europe theme keeps its final cream, gold and burgundy gradients", () => {
  const themeTokens = stylesheet.match(/html\[data-variant="d"\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const visualRules = stylesheet.match(/\/\* Option D — luminous Europe[^]*?\*\/([\s\S]*?)\n\.contact-lead > a/)?.[1] ?? "";
  const gradientDeclarations = [...(themeTokens + visualRules).matchAll(
    /(?:--md-gradient-[\w-]+|background(?:-image)?):([\s\S]*?);/g,
  )]
    .map((match) => match[1])
    .filter((value) => value.includes("gradient("));
  const colors = gradientDeclarations.flatMap(
    (value) => value.match(/#[\da-f]{6}|rgba?\(\s*\d[^)]*\)/gi) ?? [],
  );

  assert.ok(gradientDeclarations.length > 0, "Europe theme gradients are missing");
  assert.deepEqual(colors.filter(hasGreenHue), []);
});

test("all project rows share one Europe theme background", () => {
  const perProjectOverrides = [...stylesheet.matchAll(
    /\[data-variant="d"\] \.project-stream\[data-past-projects\] \.project-chapter:nth-child\(\d+\)\s*\{([\s\S]*?)\}/g,
  )].map((match) => match[1]);

  assert.equal(
    perProjectOverrides.some((rule) => /--project-accent|background(?:-image)?\s*:/.test(rule)),
    false,
  );
});
