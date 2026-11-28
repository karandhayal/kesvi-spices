// Image uploads: size-limited, decoded and re-encoded with sharp (which strips EXIF
// location data and rejects anything that is not really an image).
import path from 'node:path';
import fs from 'node:fs/promises';
import multer from 'multer';
import sharp from 'sharp';
import { randomToken } from './crypto.js';
import { badRequest } from './errors.js';

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || 'storage');
export const MEDIA_DIR = path.join(STORAGE_DIR, 'media'); // public product images (served at /media/u)
export const PRIVATE_DIR = path.join(STORAGE_DIR, 'private'); // customer photos (served only after auth)

export const imageUpload = (maxFiles = 4) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: maxFiles, fields: 20 },
    fileFilter: (_req, file, cb) =>
      /^image\/(jpeg|png|webp|heic|heif|avif)$/.test(file.mimetype) ? cb(null, true) : cb(badRequest('Only photos (JPG, PNG, WebP) can be uploaded.')),
  });

/** Customer evidence photo → private webp, returns relative file name. */
export async function savePrivatePhoto(buffer, folder) {
  const dir = path.join(PRIVATE_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomToken(12)}.webp`;
  try {
    await sharp(buffer).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(dir, name));
  } catch {
    throw badRequest('One of the photos could not be read. Please try a different photo.');
  }
  return `${folder}/${name}`;
}

export const PRODUCT_WIDTHS = [480, 800, 1200];

/** Admin product image → /media/u/<id>-{480,800,1200}.{avif,webp}; returns the base path. */
export async function saveProductImage(buffer) {
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const id = randomToken(9);
  let meta;
  try {
    const base = sharp(buffer).rotate();
    meta = await base.metadata();
    for (const w of PRODUCT_WIDTHS) {
      const pipeline = sharp(buffer).rotate().resize({ width: w, height: w, fit: 'inside', withoutEnlargement: false });
      await pipeline.clone().webp({ quality: 82 }).toFile(path.join(MEDIA_DIR, `${id}-${w}.webp`));
      await pipeline.clone().avif({ quality: 55 }).toFile(path.join(MEDIA_DIR, `${id}-${w}.avif`));
    }
  } catch {
    throw badRequest('That image could not be processed. Upload a JPG, PNG or WebP.');
  }
  const ratio = meta.height && meta.width ? meta.height / meta.width : 1;
  return { path: `/media/u/${id}`, width: 1200, height: Math.round(1200 * ratio) };
}

/** Customer review photo → public webp under /media/u/reviews/<random>.webp (shown once the review is approved). */
export async function saveReviewPhoto(buffer) {
  const dir = path.join(MEDIA_DIR, 'reviews');
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomToken(12)}.webp`;
  try {
    await sharp(buffer).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(dir, name));
  } catch {
    throw badRequest('One of the photos could not be read. Please try a different photo.');
  }
  return `/media/u/reviews/${name}`;
}

/** Remove review photos written by saveReviewPhoto (on rejection). Missing files are ignored. */
export async function deleteReviewPhotos(paths = []) {
  for (const p of paths) {
    const m = /^\/media\/u\/reviews\/([A-Za-z0-9_-]+\.webp)$/.exec(String(p));
    if (m) await fs.rm(path.join(MEDIA_DIR, 'reviews', m[1]), { force: true });
  }
}
