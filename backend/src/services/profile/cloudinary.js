// Validated WebP bytes profile service se Cloudinary ko jaate hain. Signed
// SDK upload timeout ke saath chalta hai; frontend ko sirf HTTPS delivery URL milta hai.
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../../utils/app-error.js';

const UPLOAD_TIMEOUT_MS = 10_000;

export function createAvatarStorage(env) {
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
        throw new AppError(503, 'AVATAR_UNAVAILABLE', 'Photo uploads are unavailable.');
      }
      try {
        return await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...credentials,
              public_id: publicId,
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
        throw new AppError(
          502,
          'AVATAR_UPLOAD_FAILED',
          'The photo could not be uploaded. Try again.',
        );
      }
    },
    async remove(publicId) {
      if (configured) {
        await cloudinary.uploader.destroy(publicId, {
          ...credentials,
          resource_type: 'image',
          invalidate: true,
        });
      }
    },
  };
}
