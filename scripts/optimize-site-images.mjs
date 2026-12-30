import { lstatSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export async function optimizeSiteImages({ root = resolve(import.meta.dirname, "..") } = {}) {
  const directory = resolve(root, "images/site");
  for (const path of [resolve(root, "images"), directory, resolve(directory, "hero-zamosc.jpg")]) {
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Image source must not contain symbolic links: ${path}`);
  }
  const source = resolve(directory, "hero-zamosc.jpg");
  const outputs = [];
  for (const width of [640, 960, 1280, 1920]) {
    const target = resolve(directory, `hero-zamosc-${width}.webp`);
    try {
      if (!lstatSync(target).isFile() || lstatSync(target).isSymbolicLink()) throw new Error(`Invalid image output: ${target}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    outputs.push({ width, target });
  }
  for (const { width, target } of outputs) {
    await sharp(source).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toFile(target);
  }
  return outputs.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf("--root");
  if (index >= 0 && !process.argv[index + 1]) throw new Error("--root requires a directory");
  console.log(`Prepared ${await optimizeSiteImages(index >= 0 ? { root: process.argv[index + 1] } : {})} responsive hero images.`);
}
