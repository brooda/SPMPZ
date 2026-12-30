import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const projectRoot = resolve(import.meta.dirname, "..");

// ICO directory followed by three PNG-compressed icon images; no extra dependency needed.
function iconContainer(images) {
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16;
    directory[entry] = size;
    directory[entry + 1] = size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(data.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([directory, ...images.map(image => image.data)]);
}

export async function buildFavicons({ root = projectRoot } = {}) {
  const sourcePath = resolve(root, "images/site/spmpz-logo.png");
  const targets = ["favicon.ico", "images/site/favicon-96.png", "images/site/apple-touch-icon.png"].map(file => resolve(root, file));
  // Validate every source/output before writing; keep the original association logo intact.
  for (const path of [resolve(root, "images"), resolve(root, "images/site"), sourcePath, ...targets]) {
    try {
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw new Error(`Favicon paths must not contain symbolic links: ${path}`);
      if (targets.includes(path) && !stat.isFile()) throw new Error(`Favicon output must be a regular file: ${path}`);
    } catch (error) {
      if (error.code !== "ENOENT" || !targets.includes(path)) throw error;
    }
  }
  const source = readFileSync(sourcePath);
  const square = size => sharp(source).rotate().resize(size, size, {
    fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 },
  }).ensureAlpha().png().toBuffer();
  const small = await Promise.all([16, 32, 48].map(async size => ({ size, data: await square(size) })));
  const contents = [iconContainer(small), await square(96), await square(180)];
  targets.forEach((path, index) => writeFileSync(path, contents[index]));
  return { files: targets.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf("--root");
  if (index >= 0 && !process.argv[index + 1]) throw new Error("--root requires a directory");
  const result = await buildFavicons(index >= 0 ? { root: process.argv[index + 1] } : {});
  console.log(`Prepared ${result.files} favicon files from the existing SPMPZ logo.`);
}
