// Profile mutations access token se nikle user ID tak scoped hain. Sharp
// actual image decode karke safe WebP banata hai aur Prisma sirf successful
// upload ka URL save karta hai. Concurrent replacement ke liye user row lock karte hain.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { AVATAR_SIZE, MAX_IMAGE_PIXELS } from '../../constants/security.js';
import { AppError } from '../../utils/app-error.js';
import { publicUser } from './public-user.js';

const allowedFormats = new Set(['jpeg', 'png', 'webp']);

async function normalizeAvatar(buffer) {
  if (!buffer) throw new AppError(400, 'MISSING_AVATAR', 'Select an image to upload.');
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS });
    const metadata = await image.metadata();
    if (!allowedFormats.has(metadata.format) || metadata.pages > 1)
      throw new Error('Unsupported image');
    return await image
      .autoOrient()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', withoutEnlargement: true })
      .webp()
      .toBuffer();
  } catch {
    throw new AppError(415, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG or WebP image.');
  }
}

export function createProfileService(database, storage) {
  async function removePhoto(publicId) {
    if (!publicId) return;
    try {
      await storage.remove(publicId);
    } catch {
      console.error('Avatar cleanup failed', { publicId });
    }
  }

  return {
    async get(userId) {
      const user = await database.user.findUnique({ where: { id: userId }, select: publicUser });
      if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'This account does not exist.');
      return user;
    },
    update(userId, fields) {
      return database.user.update({ where: { id: userId }, data: fields, select: publicUser });
    },
    async setAvatar(userId, buffer) {
      const image = await normalizeAvatar(buffer);
      const avatarPublicId = `venturebid/avatars/${userId}/${randomUUID()}`;
      const avatarUrl = await storage.upload(image, avatarPublicId);
      let result;
      try {
        result = await database.$transaction(async (transaction) => {
          const [previous] = await transaction.$queryRaw`
            SELECT avatar_public_id AS "avatarPublicId"
            FROM users WHERE id = ${userId}::uuid FOR UPDATE
          `;
          if (!previous) throw new AppError(404, 'USER_NOT_FOUND', 'This account does not exist.');
          const user = await transaction.user.update({
            where: { id: userId },
            data: { avatarPublicId, avatarUrl },
            select: publicUser,
          });
          return { user, previousId: previous.avatarPublicId };
        });
      } catch (error) {
        // Commit ka result unclear ho to pehle current DB reference check karte hain.
        // Database bhi unavailable ho to image retain hoti hai, taaki profile URL na toote.
        try {
          const current = await database.user.findUnique({
            where: { id: userId },
            select: { avatarPublicId: true },
          });
          if (current?.avatarPublicId !== avatarPublicId) await removePhoto(avatarPublicId);
        } catch {
          console.error('Avatar upload could not be reconciled', { avatarPublicId });
        }
        throw error;
      }
      await removePhoto(result.previousId);
      return result.user;
    },
  };
}
