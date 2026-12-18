// Multer ki file metadata par bharosa nahi karte. Sharp actual pixels decode
// karta hai, aur Cloudinary upload se pehle image ko WebP me normalize karta hai.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { startupImageLimits } from '../../../../shared/startup-options.js';
import { MAX_IMAGE_PIXELS } from '../../constants/security.js';
import { AppError } from '../../utils/app-error.js';
import { loadOwnedStartup, lockOwnedStartup, requireEditable } from './startup-ownership.js';
import { imageSelect, startupView } from './startup-views.js';

const formats = new Set(['jpeg', 'png', 'webp']);
const imageSizes = { LOGO: 512, COVER: 1600, SCREENSHOT: 1600 };

async function prepareImage(buffer, kind) {
  if (!buffer) throw new AppError(400, 'MISSING_IMAGE', 'Select an image to upload.');

  // Header se obvious unsupported files early reject hoti hain; Sharp bytes ko bhi verify karta hai.
  const isImage =
    (buffer[0] === 0xff && buffer[1] === 0xd8) ||
    buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
    (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
  if (!isImage) throw new AppError(415, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG or WebP image.');
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS });
    const metadata = await image.metadata();
    if (!formats.has(metadata.format) || metadata.pages > 1) throw new Error('Unsupported image');
    return await image
      .autoOrient()
      .resize(imageSizes[kind], imageSizes[kind], {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer();
  } catch {
    throw new AppError(415, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG or WebP image.');
  }
}

function availableSlot(images, kind) {
  if (kind !== 'SCREENSHOT') return 0;
  const positions = new Set(
    images.filter((image) => image.kind === kind).map(({ position }) => position),
  );
  for (let position = 0; position < startupImageLimits.SCREENSHOT; position += 1) {
    if (!positions.has(position)) return position;
  }
  throw new AppError(409, 'SCREENSHOT_LIMIT', 'Remove a screenshot before uploading another.');
}

export function createStartupImages(database, storage) {
  async function cleanup(publicId) {
    if (!publicId) return;
    try {
      await storage.remove(publicId);
    } catch {
      console.error('Startup image cleanup failed', { publicId });
    }
  }

  return {
    async upload(id, ownerId, kind, buffer) {
      const current = await loadOwnedStartup(database, id, ownerId);
      requireEditable(current);
      availableSlot(current.images, kind);
      const image = await prepareImage(buffer, kind);
      const publicId = `venturebid/startups/${id}/${randomUUID()}`;
      try {
        await storage.upload(image, publicId);
        const result = await database.$transaction(async (tx) => {
          const row = await lockOwnedStartup(tx, id, ownerId);
          requireEditable(row);
          const position = availableSlot(row.images, kind);
          const previous = row.images.find(
            (item) => item.kind === kind && item.position === position,
          );
          const saved = await tx.startupImage.upsert({
            where: { startupId_kind_position: { startupId: id, kind, position } },
            create: { startupId: id, kind, position, publicId },
            update: { publicId },
            select: imageSelect,
          });
          return {
            startup: startupView(
              {
                ...row,
                images: [...row.images.filter((item) => item.id !== saved.id), saved].sort(
                  (a, b) => a.kind.localeCompare(b.kind) || a.position - b.position,
                ),
              },
              storage,
            ),
            previous: previous?.publicId,
          };
        });
        await cleanup(result.previous);
        return result.startup;
      } catch (error) {
        // Commit uncertain ho to referenced asset delete nahi karte, warna published image toot sakti hai.
        try {
          if (!(await database.startupImage.findUnique({ where: { publicId } })))
            await cleanup(publicId);
        } catch {
          console.error('Startup image upload could not be reconciled', { publicId });
        }
        throw error;
      }
    },
    async remove(id, ownerId, imageId) {
      const result = await database.$transaction(async (tx) => {
        const row = await lockOwnedStartup(tx, id, ownerId);
        requireEditable(row);
        const image = row.images.find((item) => item.id === imageId);
        if (!image) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Image not found.');
        await tx.startupImage.delete({ where: { id: imageId } });
        return {
          startup: startupView(
            { ...row, images: row.images.filter((item) => item.id !== imageId) },
            storage,
          ),
          publicId: image.publicId,
        };
      });
      await cleanup(result.publicId);
      return result.startup;
    },
  };
}
