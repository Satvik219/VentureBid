// Validated WebP bytes profile service se Cloudinary ko jaate hain. Signed
// SDK upload timeout ke saath chalta hai; frontend ko sirf HTTPS delivery URL milta hai.
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../../utils/app-error.js';

const UPLOAD_TIMEOUT_MS = 10_000;
const STARTUP_IMAGE_SECONDS = 15 * 60;

function createImageStorage(env, { type, unavailable, failed }) {
  const configured = Boolean(env.CLOUDINARY_CLOUD_NAME);
  const credentials = {
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    timeout: UPLOAD_TIMEOUT_MS,
  };

  return {
    async upload(buffer, publicId) {
      if (!configured) {
        throw new AppError(503, unavailable, 'Photo uploads are unavailable.');
      }
      try {
        return await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...credentials,
              public_id: publicId,
              type,
              resource_type: 'image',
              format: 'webp',
              overwrite: false,
              unique_filename: false,
            },
            (error, result) => {
              if (error) return reject(error);
              if (!result?.secure_url?.startsWith('https://'))
                return reject(new Error('Missing photo URL'));
              resolve(result.secure_url);
            },
          );
          stream.on('error', reject);
          stream.end(buffer);
        });
      } catch {
        throw new AppError(502, failed, 'The photo could not be uploaded. Try again.');
      }
    },
    async remove(publicId) {
      if (configured) {
        await cloudinary.uploader.destroy(publicId, {
          ...credentials,
          type,
          resource_type: 'image',
          invalidate: true,
        });
      }
    },
    url(publicId) {
      if (!configured) return null;
      // Sirf allowed listing response me signed URL banate hain. Link khud expire hota hai.
      return cloudinary.utils.private_download_url(publicId, 'webp', {
        ...credentials,
        resource_type: 'image',
        type,
        attachment: false,
        expires_at: Math.floor(Date.now() / 1000) + STARTUP_IMAGE_SECONDS,
      });
    },
  };
}

export function createAvatarStorage(env) {
  return createImageStorage(env, {
    type: 'upload',
    unavailable: 'AVATAR_UNAVAILABLE',
    failed: 'AVATAR_UPLOAD_FAILED',
  });
}

export function createStartupStorage(env) {
  return createImageStorage(env, {
    type: 'authenticated',
    unavailable: 'IMAGE_UPLOAD_UNAVAILABLE',
    failed: 'IMAGE_UPLOAD_FAILED',
  });
}
