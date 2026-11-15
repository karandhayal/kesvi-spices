// Builds web-ready product images from cut-out masters.
//   assets-src/products/<name>.png   (transparent background, from the BiRefNet step)
//   → public/media/products/<name>-{480,800,1200}.{avif,webp}
// Packs are trimmed, centred on a square transparent canvas and bottom-aligned so every
// pack stands on the same baseline in the grid. Usage: npm run images
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('assets-src/products');
const OUT = path.resolve('public/media/products');
const WIDTHS = [480, 800, 1200];

await fs.mkdir(OUT, { recursive: true });
for (const file of (await fs.readdir(SRC)).filter((f) => /\.(png|webp)$/i.test(f))) {
  const name = file.replace(/\.(png|webp)$/i, '');
  const trimmed = await sharp(path.join(SRC, file)).ensureAlpha().trim({ threshold: 8 }).toBuffer({ resolveWithObject: true });
  const { width, height } = trimmed.info;
  const side = Math.round(Math.max(width, height) * 1.04);
  const square = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: trimmed.data, left: Math.round((side - width) / 2), top: side - height }])
    .png()
    .toBuffer();
  for (const w of WIDTHS) {
    const img = sharp(square).resize(w, w);
    await img.clone().webp({ quality: 82, alphaQuality: 90 }).toFile(path.join(OUT, `${name}-${w}.webp`));
    await img.clone().avif({ quality: 55 }).toFile(path.join(OUT, `${name}-${w}.avif`));
  }
  console.log(`${name}: ${width}×${height} → ${WIDTHS.join('/')}`);
}
